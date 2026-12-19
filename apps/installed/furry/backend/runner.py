"""Запуск архіватора та логи"""

import json, os, queue, subprocess, sys, threading, time
from datetime import datetime, timedelta

from flask import Blueprint, Response, jsonify, request as flask_request


from core.auth import admin_required, current_role, get_user_settings, moderator_required
from core.auth import current_user_id, login_required
from core.jobs import (cancel_job, create_job, fail_job, finish_job, get_job,
                       list_jobs, queue_position, register_handler, update_progress)
from core.logs import _log_history, _log_lock, _log_queue, _push_log

from core.storage import get_storage_mode


# Скрипт архіватора — частина furry, не ядра
ARCHIVER_SCRIPT = "furry_archiver.py"

bp = Blueprint("runner", __name__)


_active_process: subprocess.Popen | None = None
_modlog_entry = {}          # job_id -> запис у журналі модераторів (щоб дописати кінець)
_process_lock:   threading.Lock        = threading.Lock()


def get_auto_update_hour() -> int:
    """Година доби (0-23), о якій запускається щоденне авто-оновлення.
    Зберігається в тому самому спільному конфізі, що й решта налаштувань."""
    try:
        h = int(get_user_settings().get("scheduler", {}).get("auto_update_hour", 4))
        return h if 0 <= h <= 23 else 4
    except Exception:
        return 4


def _auto_update_scheduler_loop():
    """Раз на добу, о обраній годині, запускає перевірку на нове для
    авторів з увімкненим авто-оновленням (галочка в 'Автори') — той самий
    підпроцес і той самий лог, що й для ручного запуску, просто по розкладу.
    Годину перечитує щоразу заново — щоб зміна в налаштуваннях підхопилась
    з наступного циклу, без перезапуску сервера."""
    global _active_process
    while True:
        target_hour = get_auto_update_hour()
        now = datetime.now()
        next_run = now.replace(hour=target_hour, minute=0, second=0, microsecond=0)
        if next_run <= now:
            next_run += timedelta(days=1)
        time.sleep((next_run - now).total_seconds())
        # Щось уже йде — не пропускаємо, а стаємо в чергу після нього
        try:
            job_id = create_job("furry.auto-update", {"flags": ["--user-id", "1", "--auto-update"]})
            ahead = queue_position(job_id)
            _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ⏰ Щоденне авто-оновлення"
                      + (f" — у черзі, перед ним ще {ahead}" if ahead else " почалось"))
        except Exception as e:
            _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ✗ Не вдалося поставити авто-оновлення: {e}")


ARCHIVER_LANE = "furry.archiver"
_current_job = {"id": None}


def _run_archiver_job(job, params):
    """
    Виконавець задач furry.run / furry.auto-update. Усі вони в одній смузі
    черги ядра — тож архіватор іде строго по одному, а наступні запуски
    чекають своєї черги (раніше їх просто відкидало «вже запущено»).
    """
    global _active_process
    flags = params.get("flags") or ["--user-id", "1"]
    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"   # форсуємо UTF-8 на Windows
    with _process_lock:
        proc = subprocess.Popen(
            [sys.executable, "-u", ARCHIVER_SCRIPT] + flags,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            bufsize=1, encoding="utf-8", errors="replace", env=env,
        )
        _active_process = proc
        _current_job["id"] = job.id
    update_progress(job.id, message=f"Запущено (pid {proc.pid})")
    _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ▶ {params.get('what') or 'Архіватор'}: старт")
    entry = params.get("modlog_entry")
    if entry:
        # запуск модератора: справжній час старту (міг довго чекати в черзі)
        try:
            from core import modlog
            from core.db import _connect
            c = _connect()
            with c.cursor() as cur:
                cur.execute("SELECT NOW() AS t")
                t = cur.fetchone()["t"]
            c.close()
            modlog.patch_payload(entry, started_at=t.isoformat(sep=" "))
            _modlog_entry[job.id] = entry
        except Exception as e:
            _push_log(f"  ⚠ журнал модераторів: {e}")
    rc, last = _stream_process(proc, job, own_job=False)
    if job.cancelled():
        return {"код": rc, "скасовано": True}
    if rc != 0:
        raise RuntimeError(f"Архіватор завершився з кодом {rc}. {last[:300]}")
    return {"код": rc, "останній рядок": last[:300]}


def _stream_process(proc, job=None, own_job=True):
    """
    Читає вивід архіватора і пише його в лог.

    job_id — запис у таблиці jobs, якщо запуск зареєстровано. Лог живе
    в пам'яті й зникає при перезапуску, а запис у jobs лишається: саме
    по ньому потім видно, чи спрацювало нічне авто-оновлення і чим
    воно скінчилось.
    """
    global _active_process
    job_id = job.id if job is not None and hasattr(job, "id") else job
    last_line = ""
    for line in iter(proc.stdout.readline, ""):
        stripped = line.rstrip()
        if stripped:
            last_line = stripped
            _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] {stripped}")
            if job_id:
                update_progress(job_id, message=stripped)
        if job is not None and hasattr(job, "cancelled") and job.cancelled() and proc.poll() is None:
            _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ⊘ Скасовано — зупиняю")
            proc.terminate()
    proc.wait()
    _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ── Завершено (код {proc.returncode}) ──")
    # запуск модератора: час кінця — щоб відміна знала, що саме він скачав
    entry = _modlog_entry.pop(job_id, None) if job_id else None
    if entry:
        try:
            from core import modlog
            from core.db import _connect
            c = _connect()
            with c.cursor() as cur:
                cur.execute("SELECT NOW() AS t")
                t = cur.fetchone()["t"]
            c.close()
            modlog.patch_payload(entry, finished_at=t.isoformat(sep=" "))
        except Exception as e:
            _push_log(f"  ⚠ журнал модераторів: {e}")
    if job_id and own_job:
        if proc.returncode == 0:
            finish_job(job_id, {"код": proc.returncode, "останній рядок": last_line[:300]})
        else:
            fail_job(job_id, f"Архіватор завершився з кодом {proc.returncode}. {last_line[:300]}")
    with _process_lock:
        _active_process = None
        _current_job["id"] = None
    # Інші застосунки можуть доробити своє по завершенні (дублікати:
    # автоматична заміна файлів, які поступились сторінці pool).
    try:
        from core import events
        events.emit("furry.archiver.finished", {"returncode": proc.returncode, "job_id": job_id})
    except Exception as e:
        _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] ⚠ Обробка після архіватора: {e}")
    return proc.returncode, last_line

# Що модератор може запускати: лише одного автора — скачати, знайти його
# дублікати, перевірити пули. Повні проходи, синхронізація, очищення,
# міграції — лише адмін.
_MOD_FLAGS = {"artist", "find_duplicates", "recheck_pools", "subfolder", "dry_run", "single_post"}
_ADMIN_FLAGS = {"migrate_tags", "sync_all", "cleanup", "cleanup_dry", "backfill_sizes"}


@bp.route("/api/run", methods=["POST"])
@moderator_required
def api_run():
    """Поставити запуск архіватора в чергу. Вільно — почнеться одразу;
    уже щось іде — стане в чергу й почнеться саме, коли дійде."""
    body  = flask_request.get_json(silent=True) or {}
    role  = current_role()
    if role != "admin":
        if not (body.get("artist") or "").strip():
            return jsonify({"error": "Модератор запускає архіватор лише для одного автора"}), 403
        if any(body.get(k) for k in _ADMIN_FLAGS):
            return jsonify({"error": "Синхронізація, очищення й міграції — лише для адміна"}), 403
    flags = ["--user-id", "1"]
    if body.get("dry_run"):      flags.append("--dry-run")
    if body.get("migrate_tags"): flags.append("--migrate-tags")
    if body.get("sync_all"):     flags.append("--sync-all")
    if body.get("artist"):       flags.extend(["--artist", str(body.get("artist"))])
    if body.get("single_post"):  flags.extend(["--single-post", str(body.get("single_post"))])
    if body.get("cleanup_dry"):  flags.append("--cleanup-dry")
    elif body.get("cleanup"):    flags.append("--cleanup")
    if body.get("find_duplicates"): flags.append("--find-duplicates")
    if body.get("recheck_pools"):   flags.append("--recheck-pools")
    if body.get("backfill_sizes"):  flags.append("--backfill-sizes")
    if body.get("subfolder"):    flags.extend(["--subfolder", str(body.get("subfolder"))])
    what = ("перевірка пулів" if body.get("recheck_pools") else
            "пошук дублікатів" if body.get("find_duplicates") else
            "синхронізація" if body.get("sync_all") else
            "очищення" if body.get("cleanup") or body.get("cleanup_dry") else "скачування")
    who = str(body.get("artist") or "").strip()
    params = {"flags": flags, "what": f"{what}{' «' + who + '»' if who else ''}"}
    try:
        if role == "moderator":
            from core import modlog
            from core.db import get_db, q
            started = q(get_db(), "SELECT NOW() AS t")["t"]
            entry = modlog.record("archiver.run", f"{what}: «{body['artist']}»",
                                  {"artist": who.lstrip("@"), "started_at": started.isoformat(sep=" "),
                                   "kind": what},
                                  undoable=not body.get("dry_run") and not body.get("find_duplicates"))
            if entry:
                params["modlog_entry"] = entry
        job_id = create_job("furry.run", params, user_id=current_user_id())
        if params.get("modlog_entry"):
            from core import modlog
            modlog.patch_payload(params["modlog_entry"], job_id=job_id)
        ahead = queue_position(job_id)
        if ahead:
            _push_log(f"[{datetime.now().strftime('%H:%M:%S')}] 🕒 У черзі: {params['what']} (перед ним ще {ahead})")
        return jsonify({"ok": True, "job_id": job_id, "queued": ahead})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@bp.route("/api/stop", methods=["POST"])
@admin_required
def api_stop():
    global _active_process
    with _process_lock:
        if not _active_process or _active_process.poll() is not None:
            return jsonify({"error": "Процес не запущено"}), 409
        if _current_job["id"]:
            cancel_job(_current_job["id"])
        _active_process.terminate()
        return jsonify({"ok": True, "note": "Зупинено поточний запуск; наступний у черзі почнеться сам"})

@bp.route("/api/status")
@moderator_required
def api_status():
    with _process_lock:
        running = bool(_active_process and _active_process.poll() is None)
        pid     = _active_process.pid if running else None
    queued = []
    try:
        from core.db import get_db, qq
        db = get_db()
        queued = qq(db, """SELECT id, params, created_at FROM jobs WHERE status='pending'
                           AND type IN ('furry.run','furry.auto-update') ORDER BY id""")
        db.close()
        for r in queued:
            try:
                r["what"] = json.loads(r.pop("params") or "{}").get("what") or "авто-оновлення"
            except ValueError:
                r["what"] = "запуск"
            if r.get("created_at"):
                r["created_at"] = r["created_at"].isoformat()
    except Exception:
        pass
    return jsonify({"running": running, "pid": pid, "storage_mode": get_storage_mode(),
                    "queue": queued, "current_job": _current_job["id"]})

@bp.route("/api/logs/clear", methods=["POST"])
@admin_required
def api_logs_clear():
    with _log_lock:
        _log_history.clear()
    # очищаємо чергу
    while not _log_queue.empty():
        try: _log_queue.get_nowait()
        except: break
    return jsonify({"ok": True})

@bp.route("/api/logs/stream")
@moderator_required
def api_logs_stream():
    def generate():
        try:
            yield "retry: 1000\n\n"
            # Відправляємо збережену історію при підключенні
            with _log_lock:
                history_snapshot = list(_log_history)
            for line in history_snapshot:
                yield f"data: {json.dumps(line)}\n\n"
            # Слухаємо нові повідомлення
            while True:
                try:
                    msg = _log_queue.get(timeout=20)
                    yield f"data: {json.dumps(msg)}\n\n"
                except queue.Empty:
                    yield ": ping\n\n"
        except GeneratorExit:
            pass  # клієнт відключився — виходимо чисто
    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})


# Ручний запуск і нічне авто-оновлення — одна смуга черги: архіватор іде по одному
register_handler("furry.run", _run_archiver_job, lane=ARCHIVER_LANE)
register_handler("furry.auto-update", _run_archiver_job, lane=ARCHIVER_LANE)
