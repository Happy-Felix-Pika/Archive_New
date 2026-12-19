"""Конструктор інтерфейсу: зберігає зібрані інтерфейси як застосунки type: "ui".

Зібране живе в <тека налаштувань>/ui-apps/<id>/ (у Docker — /data), а не
в apps/installed: тека образу переписується при кожному оновленні.

Кожен збережений інтерфейс — звичайний UI-застосунок:
    manifest.json      type: "ui", entry ui/index.html
    ui/index.html      сторінка, що вантажить рушій і розкладку
    ui/layout.json     що зібрано: сторінки, блоки, тема, свій CSS/JS
    ui/runtime.js      рушій блоків (копія; оновлюється на кожному старті)

Адреси: /api/apps/ui-builder/...
"""

import json
import os
import re
import shutil

from flask import Blueprint, jsonify, request

bp = Blueprint("ui_builder", __name__)
core = None

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUNTIME = os.path.join(HERE, "runtime", "runtime.js")
STD_CUSTOM = os.path.join(HERE, "runtime", "std-custom.js")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,40}$")


def _mgr():
    from core.app_manager import manager
    return manager


def _udir():
    from core.app_manager import user_ui_dir
    return user_ui_dir()


def _require_admin():
    from core.auth import current_role
    if current_role() != "admin":
        return jsonify({"error": "Лише для адміністратора"}), 403
    return None


def _runtime_ver() -> str:
    try:
        return str(int(os.path.getmtime(RUNTIME)))
    except OSError:
        return "0"


def _index_html(app_id, name) -> str:
    v = _runtime_ver()
    t = (name or "Archive").replace("&", "&amp;").replace("<", "&lt;")
    return f"""<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title>
<link rel="manifest" href="/manifest.webmanifest">
</head>
<body>
<div id="uirt-root"></div>
<script>window.__UIB_APP_ID__ = {json.dumps(app_id)};</script>
<script src="/i18n.js"></script>
<script src="/static/i18n.js?v=3"></script>
<script src="/apps/{app_id}/ui/runtime.js?v={v}"></script>
<script>
fetch('/apps/{app_id}/ui/layout.json?t=' + Date.now(), {{cache: 'no-store'}})
  .then(r => r.json())
  .then(l => UIRT.mount(document.getElementById('uirt-root'), l))
  .catch(e => document.body.innerHTML = '<p style="font-family:sans-serif;padding:20px">Не вдалося завантажити інтерфейс: ' + e +
    '. <a href="/ui-select">Обрати інший</a></p>');
</script>
</body>
</html>
"""


def _std_index(app_id, layout) -> str | None:
    """Налаштований стандартний: сторінка стандартного інтерфейсу як є + шар
    налаштувань. Береться з образу на кожному старті — оновлення стандартного
    приходять самі."""
    try:
        base = os.path.join(_mgr().app_dir("ui-standard"), "ui", "index.html")
        with open(base, encoding="utf-8") as f:
            html = f.read()
    except OSError:
        return None
    v = _runtime_ver()
    data = json.dumps(layout, ensure_ascii=False).replace("</", "<\\/")
    inject = (f'<script>window.__STD_LAYOUT__ = {data}; window.__UIB_APP_ID__ = {json.dumps(app_id)};</script>\n'
              f'<script src="/apps/{app_id}/ui/runtime.js?v={v}"></script>\n'
              f'<script src="/apps/{app_id}/ui/std-custom.js?v={v}"></script>\n')
    if layout.get("js"):
        inject += "<script>try{" + str(layout["js"]).replace("</", "<\\/") + "}catch(e){console.error(e)}</script>\n"
    i = html.rfind("</body>")
    return html[:i] + inject + html[i:] if i >= 0 else html + inject


def _write_index(app_id, manifest, layout):
    ui = os.path.join(_udir(), app_id, "ui")
    html = _std_index(app_id, layout) if layout.get("base") == "standard" else None
    with open(os.path.join(ui, "index.html"), "w", encoding="utf-8") as f:
        f.write(html or _index_html(app_id, manifest.get("name")))


def _write_files(app_id, manifest, layout):
    base = os.path.join(_udir(), app_id)
    os.makedirs(os.path.join(base, "ui"), exist_ok=True)
    tmp = os.path.join(base, "ui", "layout.json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(layout, f, ensure_ascii=False, indent=1)
    os.replace(tmp, os.path.join(base, "ui", "layout.json"))
    shutil.copyfile(RUNTIME, os.path.join(base, "ui", "runtime.js"))
    shutil.copyfile(STD_CUSTOM, os.path.join(base, "ui", "std-custom.js"))
    _write_index(app_id, manifest, layout)
    with open(os.path.join(base, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)


def _user_ids():
    d = _udir()
    if not os.path.isdir(d):
        return []
    return sorted(n for n in os.listdir(d) if os.path.isfile(os.path.join(d, n, "manifest.json")))


def _read_manifest(app_id):
    try:
        with open(os.path.join(_udir(), app_id, "manifest.json"), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _bump(v):
    parts = [int(x) for x in re.findall(r"\d+", str(v or "1.0.0"))][:3] or [1, 0, 0]
    while len(parts) < 3:
        parts.append(0)
    parts[2] += 1
    return ".".join(map(str, parts))


def _set_active(app_id):
    from core.config import load_config, save_config
    m = _mgr()
    if m.apps.get(app_id, {}).get("status") != "enabled":
        m.set_enabled(app_id, True)
    cfg = load_config()
    cfg.setdefault("ui", {})["active_app"] = app_id
    save_config(cfg)


def _slug(name):
    tr = str.maketrans({"а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ie",
                        "ж": "zh", "з": "z", "и": "y", "і": "i", "ї": "i", "й": "i", "к": "k", "л": "l",
                        "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
                        "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch", "ь": "",
                        "ю": "iu", "я": "ia", "ы": "y", "э": "e", "ё": "e", "ъ": ""})
    s = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower().translate(tr)).strip("-")[:30]
    return "ui-" + (s or "custom")


# ── API ──────────────────────────────────────────────────────────────

@bp.route("/list")
def api_list():
    err = _require_admin()
    if err:
        return err
    m = _mgr()
    active = m.active_ui()
    out = []
    for aid in _user_ids():
        man = _read_manifest(aid) or {}
        out.append({"id": aid, "name": man.get("name", aid), "description": man.get("description", ""),
                    "version": man.get("version"), "status": m.apps.get(aid, {}).get("status", "disabled"),
                    "active": aid == active})
    return jsonify({"items": out, "active": active})


TEMPLATES = os.path.join(HERE, "templates")


@bp.route("/templates")
def api_templates():
    """Готові шаблони для старту (зокрема «Стандартний», зібраний з блоків)."""
    err = _require_admin()
    if err:
        return err
    out = []
    if os.path.isdir(TEMPLATES):
        for n in sorted(os.listdir(TEMPLATES)):
            if n.endswith(".json"):
                try:
                    with open(os.path.join(TEMPLATES, n), encoding="utf-8") as f:
                        d = json.load(f)
                    out.append({"id": n[:-5], "name": d.get("name", n), "description": d.get("description", ""),
                                "layout": d.get("layout")})
                except Exception as e:
                    print(f"  ⚠ ui-builder: шаблон {n}: {e}")
    return jsonify({"items": out})


@bp.route("/load/<app_id>")
def api_load(app_id):
    err = _require_admin()
    if err:
        return err
    if app_id not in _user_ids():
        return jsonify({"error": "Такого інтерфейсу немає"}), 404
    try:
        with open(os.path.join(_udir(), app_id, "ui", "layout.json"), encoding="utf-8") as f:
            layout = json.load(f)
    except Exception as e:
        return jsonify({"error": f"Не вдалося прочитати розкладку: {e}"}), 500
    return jsonify({"manifest": _read_manifest(app_id), "layout": layout})


@bp.route("/save", methods=["POST"])
def api_save():
    err = _require_admin()
    if err:
        return err
    body = request.get_json(silent=True) or {}
    layout = body.get("layout")
    name = str(body.get("name") or "").strip()[:80]
    if not isinstance(layout, dict) or not isinstance(layout.get("pages"), list) or \
            (not layout["pages"] and layout.get("base") != "standard"):
        return jsonify({"error": "Порожня розкладка: потрібна хоча б одна сторінка"}), 400
    if not name:
        return jsonify({"error": "Дай інтерфейсу назву"}), 400
    app_id = str(body.get("id") or "").strip() or _slug(name)
    if not ID_RE.match(app_id):
        return jsonify({"error": "id: лише a-z, 0-9, - і _ (2–41 символ)"}), 400
    m = _mgr()
    mine = app_id in _user_ids()
    if app_id in m.apps and not mine:
        return jsonify({"error": f"id «{app_id}» уже зайнятий іншим застосунком — обери інший"}), 409
    if body.get("new") and mine:
        return jsonify({"error": f"Інтерфейс з id «{app_id}» уже є — обери інший id або відкрий його"}), 409
    old = _read_manifest(app_id) if mine else None
    manifest = {
        "id": app_id, "name": name,
        "version": _bump(old.get("version")) if old else "1.0.0",
        "description": str(body.get("description") or "").strip()[:300] or "Зібрано в конструкторі інтерфейсу",
        "author": (old or {}).get("author") or str(body.get("author") or "").strip()[:60] or "Конструктор",
        "type": "ui", "ui": {"entry": "ui/index.html"}, "builder": True,
        "core_api_version": 1, "min_core_version": "1.0.0", "dependencies": {}, "permissions": [],
    }
    try:
        _write_files(app_id, manifest, layout)
    except Exception as e:
        return jsonify({"error": f"Не вдалося записати файли: {e}"}), 500
    m.register_user_ui(app_id)
    if body.get("activate"):
        _set_active(app_id)
    return jsonify({"ok": True, "id": app_id, "version": manifest["version"],
                    "active": m.active_ui() == app_id})


@bp.route("/activate/<app_id>", methods=["POST"])
def api_activate(app_id):
    err = _require_admin()
    if err:
        return err
    if app_id not in _user_ids():
        return jsonify({"error": "Такого інтерфейсу немає"}), 404
    _set_active(app_id)
    return jsonify({"ok": True})


@bp.route("/delete/<app_id>", methods=["POST"])
def api_delete(app_id):
    err = _require_admin()
    if err:
        return err
    if app_id not in _user_ids():
        return jsonify({"error": "Такого інтерфейсу немає"}), 404
    from core.config import load_config, save_config
    cfg = load_config()
    if (cfg.get("ui") or {}).get("active_app") == app_id:
        cfg["ui"].pop("active_app", None)
        save_config(cfg)
    m = _mgr()
    m.set_enabled(app_id, False)
    m.forget_user_ui(app_id)
    shutil.rmtree(os.path.join(_udir(), app_id), ignore_errors=True)
    return jsonify({"ok": True, "active": m.active_ui()})


def _refresh_runtimes():
    """Нова версія рушія (оновили образ) — підкладаємо її в усі зібрані інтерфейси."""
    for aid in _user_ids():
        man = _read_manifest(aid) or {}
        if not man.get("builder"):
            continue  # зроблений руками (напр. копія стандартного) — не чіпаємо
        ui = os.path.join(_udir(), aid, "ui")
        try:
            shutil.copyfile(RUNTIME, os.path.join(ui, "runtime.js"))
            shutil.copyfile(STD_CUSTOM, os.path.join(ui, "std-custom.js"))
            with open(os.path.join(ui, "layout.json"), encoding="utf-8") as f:
                layout = json.load(f)
            _write_index(aid, man, layout)
        except Exception as e:
            print(f"  ⚠ ui-builder: не вдалося оновити рушій у '{aid}': {e}")


def register(c):
    global core
    core = c
    core.api.add_routes(bp)
    _refresh_runtimes()
