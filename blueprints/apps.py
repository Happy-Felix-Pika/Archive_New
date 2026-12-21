"""Розділ «Застосунки»: список, вмикання/вимикання, статика застосунків."""

import os

from flask import Blueprint, jsonify, request as flask_request, send_from_directory

from core.app_manager import APPS_DIR, manager
from core.auth import admin_required, is_current_user_admin, login_required

bp = Blueprint("apps", __name__)


@bp.route("/api/apps")
@login_required
def api_apps_list():
    return jsonify(manager.listing())


@bp.route("/api/apps/<app_id>/enable", methods=["POST"])
@admin_required
def api_app_enable(app_id):
    ok, msg = manager.set_enabled(app_id, True)
    return jsonify({"ok": ok, "message": msg}), (200 if ok else 400)


@bp.route("/api/apps/<app_id>/disable", methods=["POST"])
@admin_required
def api_app_disable(app_id):
    ok, msg = manager.set_enabled(app_id, False)
    return jsonify({"ok": ok, "message": msg}), (200 if ok else 400)


@bp.route("/api/apps/ui")
@login_required
def api_apps_ui():
    """Меню й сторінки для фронтенду — інтерфейс будується з цього."""
    lang = (flask_request.args.get("lang") or "uk")[:5]
    from core.auth import current_role
    return jsonify(manager.ui(lang=lang, is_admin=is_current_user_admin(), role=current_role()))


@bp.route("/apps/<app_id>/<path:filename>")
def app_static(app_id, filename):
    """
    Статика застосунку (js/css/іконки).

    send_from_directory сам не випускає за межі вказаної теки, тож
    вийти з теки застосунку через '..' у filename не вийде.
    """
    if app_id not in manager.apps:
        return jsonify({"error": "Немає такого застосунку"}), 404
    # серверний код назовні не віддаємо — браузеру він не потрібен
    if filename.endswith((".py", ".pyc", ".sql")) or filename.replace("\\", "/").startswith("backend/"):
        return jsonify({"error": "not found"}), 404
    return send_from_directory(manager.app_dir(app_id), filename)


# ── Інтерфейси (застосунки type: "ui") ──────────────────────────────────

@bp.route("/api/ui/state")
def api_ui_state():
    """Для сторінки «інтерфейсу немає» / вибору інтерфейсу: що встановлено й що активне."""
    from flask import session
    from core.db import get_db, q
    uid = session.get("user_id")
    is_admin = False
    if uid:
        try:
            db = get_db()
            u = q(db, "SELECT is_admin FROM users WHERE id=%s", (uid,))
            db.close()
            is_admin = bool(u and u.get("is_admin"))
        except Exception:
            pass
    b = manager.apps.get("ui-builder")
    out = {"logged_in": bool(uid), "is_admin": is_admin, "active": manager.active_ui(),
           "builder": bool(b and b["status"] == "enabled")}
    if is_admin:
        out["apps"] = [{"id": a, "name": manager.apps[a]["manifest"].get("name", a),
                        "description": manager.apps[a]["manifest"].get("description", ""),
                        "status": manager.apps[a]["status"]} for a in manager.ui_apps()]
    return jsonify(out)


@bp.route("/api/ui/blocks")
def api_ui_blocks():
    """Блоки конструктора від увімкнених застосунків.

    Знаходяться самі: ui/blocks.js і всі *.js у теці ui/blocks/ застосунку.
    Додатково (або в іншому місці) — список у manifest: "ui_blocks": ["шлях.js"].
    """
    apps, scripts = [], []
    for aid in sorted(manager.apps):
        a = manager.apps[aid]
        if a["status"] != "enabled":
            continue
        apps.append(aid)
        base = manager.app_dir(aid)
        rels = list(a["manifest"].get("ui_blocks") or [])
        if os.path.isfile(os.path.join(base, "ui", "blocks.js")):
            rels.append("ui/blocks.js")
        bdir = os.path.join(base, "ui", "blocks")
        if os.path.isdir(bdir):
            rels += [f"ui/blocks/{f}" for f in sorted(os.listdir(bdir)) if f.endswith(".js")]
        seen = set()
        for rel in rels:
            rel = rel.replace("\\", "/").lstrip("/")
            if rel in seen or ".." in rel.split("/"):
                continue
            seen.add(rel)
            path = os.path.join(manager.app_dir(aid), rel)
            try:
                v = int(os.path.getmtime(path))
            except OSError:
                continue
            scripts.append({"app": aid, "name": a["manifest"].get("name", aid),
                            "url": f"/apps/{aid}/{rel}?v={v}"})
    return jsonify({"apps": apps, "scripts": scripts})


@bp.route("/api/ui/activate", methods=["POST"])
def api_ui_activate():
    """Зробити інтерфейс активним (і увімкнути, якщо був вимкнений). Лише адмін."""
    from flask import session, request as flask_request
    from core.db import get_db, q
    from core.config import load_config, save_config
    uid = session.get("user_id")
    db = get_db()
    u = q(db, "SELECT is_admin FROM users WHERE id=%s", (uid,)) if uid else None
    db.close()
    if not (u and u.get("is_admin")):
        return jsonify({"error": "Лише адміністратор"}), 403
    aid = (flask_request.get_json(silent=True) or {}).get("id")
    if aid not in manager.ui_apps():
        return jsonify({"error": "Такого інтерфейсу немає"}), 404
    if manager.apps[aid]["status"] != "enabled":
        manager.set_enabled(aid, True)
    cfg = load_config()
    cfg.setdefault("ui", {})["active_app"] = aid
    save_config(cfg)
    return jsonify({"ok": True, "active": manager.active_ui()})
