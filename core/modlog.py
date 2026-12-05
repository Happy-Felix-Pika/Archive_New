"""
Ядро: журнал дій модераторів з відміною.

Кожна дія модератора (завантаження, переміщення, видалення в кошик, теги,
черга «На перевірку», пули, запуск архіватора…) записується сюди разом із
тим, що потрібно, щоб її відмінити (payload). Адмін бачить журнал і
відміняє будь-який запис однією кнопкою.

Хто що вміє відміняти — реєструє той, хто цю дію виконує:

    modlog.register("file.upload", undo_fn, "Завантажив файл")

а в місці самої дії:

    modlog.record("file.upload", f"«{name}» → {folder}", {"file_id": fid})

record() пише лише дії МОДЕРАТОРА: адмін — власник архіву, його дії не
журналюються; звичайний користувач нічого, що треба відміняти, не робить
(теги він лише пропонує).
"""

import json
from datetime import date, datetime

from core.db import _connect


class UndoError(Exception):
    """Чому відміна не вийшла (показується адміну)."""


_handlers = {}      # action -> {"undo": fn | None, "label": str}


def register(action: str, undo=None, label: str | None = None):
    _handlers[action] = {"undo": undo, "label": label or action}


def label_of(action: str) -> str:
    return (_handlers.get(action) or {}).get("label") or action


def _json(v):
    def conv(o):
        if isinstance(o, (datetime, date)):
            return o.isoformat()
        if isinstance(o, (bytes, bytearray)):
            return None
        raise TypeError(type(o).__name__)
    return json.dumps(v or {}, ensure_ascii=False, default=conv)


def record(action: str, summary: str, payload: dict | None = None, *,
           undoable: bool | None = None, user_id: int | None = None, role: str | None = None):
    """
    Записати дію модератора. Повертає id запису або None (дію робив не
    модератор). Окреме зʼєднання з базою: запис не має залежати від того,
    що відбувається з транзакцією самої дії.
    """
    try:
        from core.auth import current_role, current_user_id
        role = role or current_role()
        if role != "moderator":
            return None
        user_id = user_id or current_user_id()
        if undoable is None:
            undoable = bool((_handlers.get(action) or {}).get("undo"))
        db = _connect()
        try:
            with db.cursor() as cur:
                cur.execute("""INSERT INTO mod_actions (user_id, action, summary, payload, undoable)
                               VALUES (%s,%s,%s,%s,%s)""",
                            (user_id, action, (summary or "")[:500], _json(payload), 1 if undoable else 0))
                new_id = cur.lastrowid
            db.commit()
            return new_id
        finally:
            db.close()
    except Exception as e:
        print(f"  ⚠ Журнал модераторів: не вдалося записати «{action}»: {e}")
        return None


def patch_payload(entry_id: int, **values):
    """Дописати в payload (напр. коли архіватор закінчив — час завершення)."""
    if not entry_id:
        return
    db = _connect()
    try:
        with db.cursor() as cur:
            cur.execute("SELECT payload FROM mod_actions WHERE id=%s", (entry_id,))
            row = cur.fetchone()
            if not row:
                return
            data = json.loads(row["payload"] or "{}")
            data.update(values)
            cur.execute("UPDATE mod_actions SET payload=%s WHERE id=%s", (_json(data), entry_id))
        db.commit()
    finally:
        db.close()


_FILE_KEYS = ("file_id", "download_id", "download_id_a", "download_id_b", "new_file_id", "kept_file_id")
MAX_PREVIEWS = 6


def _preview_refs(payload: dict) -> list:
    """Які картинки стосуються запису: файли архіву, речі в кошику, черга «На перевірку».
    Шукаємо за знайомими ключами по всьому payload — дії бувають різні."""
    refs, seen = [], set()

    def add(kind, val):
        k = (kind, val)
        if val in (None, "") or k in seen:
            return
        seen.add(k)
        refs.append({"kind": kind, "id": val})

    def walk(o, parent_key=None):
        if isinstance(o, dict):
            if parent_key == "pending" and isinstance(o.get("id"), int):
                add("pending", o["id"])
            for k, v in o.items():
                if k in _FILE_KEYS and isinstance(v, int):
                    add("file", v)
                elif k == "trash_id" and isinstance(v, int):
                    add("trash", v)
                elif k == "path" and isinstance(v, str) and "." in v.rsplit("/", 1)[-1]:
                    add("path", v)
                elif isinstance(v, (dict, list)):
                    walk(v, k)
        elif isinstance(o, list):
            for v in o:
                walk(v, parent_key)

    walk(payload or {})
    # відхилене з черги «На перевірку» лежить у теці для відміни — теж покажемо
    if isinstance((payload or {}).get("kept"), str):
        add("kept", 1)
    return refs


def _resolve_previews(entries_refs: list, db) -> None:
    """Шляхи → id файлів (одним запитом); лишаємо не більше MAX_PREVIEWS на запис."""
    paths = sorted({r["id"] for refs in entries_refs for r in refs if r["kind"] == "path"})
    by_path = {}
    if paths:
        with db.cursor() as cur:
            cur.execute(f"""SELECT id, rel_path FROM files WHERE storage_id='default'
                            AND path_hash IN ({",".join(["MD5(%s)"] * len(paths))})""", paths)
            by_path = {r["rel_path"]: r["id"] for r in cur.fetchall()}
    for refs in entries_refs:
        out = []
        for r in refs:
            if r["kind"] == "path":
                if r["id"] in by_path:
                    out.append({"kind": "file", "id": by_path[r["id"]]})
            elif r["kind"] != "kept":
                out.append(r)
            else:
                out.append({"kind": "kept", "id": None})
        # файл міг бути й за id, і за шляхом — без повторів
        uniq, seen = [], set()
        for r in out:
            if (r["kind"], r["id"]) not in seen:
                seen.add((r["kind"], r["id"]))
                uniq.append(r)
        refs[:] = uniq[:MAX_PREVIEWS]


def list_entries(limit=100, offset=0, user_id=None, only_active=False):
    db = _connect()
    try:
        where, args = [], []
        if user_id:
            where.append("m.user_id=%s"); args.append(int(user_id))
        if only_active:
            where.append("m.undone_at IS NULL")
        sql = """SELECT m.*, u.display_name, u.email, ub.display_name AS undone_by_name
                 FROM mod_actions m
                 LEFT JOIN users u  ON u.id = m.user_id
                 LEFT JOIN users ub ON ub.id = m.undone_by"""
        if where:
            sql += " WHERE " + " AND ".join(where)
        with db.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) AS n FROM mod_actions m" + (" WHERE " + " AND ".join(where) if where else ""), args)
            total = int(cur.fetchone()["n"])
            cur.execute(sql + " ORDER BY m.id DESC LIMIT %s OFFSET %s", args + [int(limit), int(offset)])
            rows = cur.fetchall()
        all_refs = []
        for r in rows:
            try:
                all_refs.append(_preview_refs(json.loads(r["payload"] or "{}")))
            except (ValueError, TypeError):
                all_refs.append([])
        try:
            _resolve_previews(all_refs, db)
        except Exception:
            all_refs = [[x for x in refs if x["kind"] != "path"][:MAX_PREVIEWS] for refs in all_refs]
    finally:
        db.close()
    out = []
    for r, refs in zip(rows, all_refs):
        for p in refs:
            if p["kind"] == "kept":
                p["id"] = r["id"]               # картинку віддає /api/modlog/<id>/kept
        out.append({
            "id": r["id"], "user_id": r["user_id"],
            "user": r["display_name"] or r["email"] or f"#{r['user_id']}",
            "action": r["action"], "label": label_of(r["action"]), "summary": r["summary"],
            "undoable": bool(r["undoable"]) and bool((_handlers.get(r["action"]) or {}).get("undo")),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
            "undone_at": r["undone_at"].isoformat() if r["undone_at"] else None,
            "undone_by": r["undone_by_name"],
            "undo_error": r["undo_error"],
            "previews": refs,
        })
    return out, total


def undo(entry_id: int, by_user: int) -> dict:
    """Відмінити запис. UndoError — якщо не можна (з поясненням)."""
    db = _connect()
    try:
        with db.cursor() as cur:
            cur.execute("SELECT * FROM mod_actions WHERE id=%s", (entry_id,))
            row = cur.fetchone()
    finally:
        db.close()
    if not row:
        raise UndoError("Запису немає")
    if row["undone_at"]:
        raise UndoError("Уже відмінено")
    h = _handlers.get(row["action"]) or {}
    if not row["undoable"] or not h.get("undo"):
        raise UndoError("Цю дію відмінити не можна — вона лише записана в журнал")
    payload = json.loads(row["payload"] or "{}")
    try:
        note = h["undo"](payload)
    except UndoError as e:
        _mark(entry_id, error=str(e))
        raise
    except Exception as e:
        _mark(entry_id, error=f"{type(e).__name__}: {e}")
        raise UndoError(f"Не вдалося відмінити: {e}")
    _mark(entry_id, by_user=by_user)
    return {"ok": True, "note": note}


def _mark(entry_id, by_user=None, error=None):
    db = _connect()
    try:
        with db.cursor() as cur:
            if error is not None:
                cur.execute("UPDATE mod_actions SET undo_error=%s WHERE id=%s", (error[:500], entry_id))
            else:
                cur.execute("""UPDATE mod_actions SET undone_at=NOW(), undone_by=%s, undo_error=NULL
                               WHERE id=%s""", (by_user, entry_id))
        db.commit()
    finally:
        db.close()
