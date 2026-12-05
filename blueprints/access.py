"""
Правила доступу — API для адміна (редактор у Каталозі: «🛡 Правила доступу»).
Сама логіка — core/access.py.
"""

import json

from flask import Blueprint, jsonify, request as flask_request

from core import access
from core.auth import admin_required
from core.db import get_db, qq

bp = Blueprint("access", __name__)

_FIELDS = {"name", "folders", "kind", "files", "recent_days", "artist_name", "tag", "source", "works",
           "auto_update", "fav_artist", "has_pools", "content", "user", "group", "role", "newbie_days", "key"}


def _clean_cond(c, depth=0):
    """Перевірити й підчистити дерево умов (не глибше 3 рівнів)."""
    if not isinstance(c, dict):
        return None
    if "items" in c:
        if depth > 2:
            return None
        items = [x for x in (_clean_cond(i, depth + 1) for i in c.get("items") or []) if x]
        return {"op": "or" if c.get("op") == "or" else "and", "items": items, "not": bool(c.get("not"))}
    if c.get("field") not in _FIELDS:
        return None
    out = {"field": c["field"], "cmp": str(c.get("cmp") or ""), "value": c.get("value"), "not": bool(c.get("not"))}
    for k in ("pct", "category"):
        if k in c:
            out[k] = c[k]
    return out


@bp.route("/api/access/state")
@admin_required
def api_access_state():
    access.bootstrap()
    db = get_db()
    try:
        groups = qq(db, "SELECT id, name FROM access_groups ORDER BY name")
        members = qq(db, "SELECT group_id, user_id FROM access_group_members")
        users = qq(db, "SELECT id, email, display_name, is_admin, role, created_at FROM users ORDER BY id")
        keys = qq(db, "SELECT id, label, is_active FROM external_access_keys ORDER BY id")
        rules = access.load_rules(db)
        n_ov = qq(db, "SELECT COUNT(*) AS n FROM access_overrides")[0]["n"]
    finally:
        db.close()
    for g in groups:
        g["members"] = [m["user_id"] for m in members if m["group_id"] == g["id"]]
    for u in users:
        u["role"] = "admin" if u["is_admin"] else (u.get("role") or "user")
        u["name"] = u.get("display_name") or u["email"]
        u["created_at"] = u["created_at"].isoformat() if u.get("created_at") else None
    return jsonify({"groups": groups, "users": users, "keys": keys, "rules": rules,
                    "folders": access.top_folders(), "overrides": n_ov})


# ── групи ─────────────────────────────────────────────────────────────

@bp.route("/api/access/groups", methods=["POST"])
@admin_required
def api_access_group_save():
    """{id?, name, members:[user_id]} — створити або змінити групу."""
    b = flask_request.get_json(silent=True) or {}
    name = (b.get("name") or "").strip()[:120]
    if not name:
        return jsonify({"error": "Назва групи порожня"}), 400
    members = [int(x) for x in b.get("members") or [] if str(x).isdigit()]
    db = get_db()
    with db.cursor() as cur:
        if b.get("id"):
            gid = int(b["id"])
            cur.execute("UPDATE access_groups SET name=%s WHERE id=%s", (name, gid))
            cur.execute("DELETE FROM access_group_members WHERE group_id=%s", (gid,))
        else:
            cur.execute("INSERT INTO access_groups (name) VALUES (%s)", (name,))
            gid = cur.lastrowid
        for uid in set(members):
            cur.execute("INSERT IGNORE INTO access_group_members (group_id, user_id) VALUES (%s,%s)", (gid, uid))
    db.commit(); db.close()
    access.bump()
    return jsonify({"ok": True, "id": gid})


@bp.route("/api/access/groups/<int:gid>", methods=["DELETE"])
@admin_required
def api_access_group_delete(gid):
    db = get_db()
    with db.cursor() as cur:
        cur.execute("DELETE FROM access_groups WHERE id=%s", (gid,))
    db.commit(); db.close()
    access.bump()
    return jsonify({"ok": True})


# ── правила ───────────────────────────────────────────────────────────

@bp.route("/api/access/rules", methods=["POST"])
@admin_required
def api_access_rule_save():
    """{id?, name, action, cond, enabled} — створити (в кінець списку) або змінити."""
    b = flask_request.get_json(silent=True) or {}
    action = "hide" if b.get("action") == "hide" else "show"
    cond = _clean_cond(b.get("cond") or {"op": "and", "items": []}) or {"op": "and", "items": []}
    name = (b.get("name") or "").strip()[:200]
    enabled = 1 if b.get("enabled", True) else 0
    db = get_db()
    with db.cursor() as cur:
        if b.get("id"):
            rid = int(b["id"])
            cur.execute("UPDATE access_rules SET name=%s, action=%s, cond_json=%s, enabled=%s WHERE id=%s",
                        (name, action, json.dumps(cond, ensure_ascii=False), enabled, rid))
        else:
            cur.execute("SELECT COALESCE(MAX(position),0)+1 AS p FROM access_rules")
            pos = cur.fetchone()["p"]
            cur.execute("""INSERT INTO access_rules (position, name, action, cond_json, enabled)
                           VALUES (%s,%s,%s,%s,%s)""", (pos, name, action, json.dumps(cond, ensure_ascii=False), enabled))
            rid = cur.lastrowid
    db.commit(); db.close()
    access.bump()
    return jsonify({"ok": True, "id": rid})


@bp.route("/api/access/rules/<int:rid>", methods=["DELETE"])
@admin_required
def api_access_rule_delete(rid):
    db = get_db()
    with db.cursor() as cur:
        cur.execute("DELETE FROM access_rules WHERE id=%s", (rid,))
    db.commit(); db.close()
    access.bump()
    return jsonify({"ok": True})


@bp.route("/api/access/rules/order", methods=["POST"])
@admin_required
def api_access_rules_order():
    """{ids:[...]} — новий порядок (згори вниз)."""
    ids = [int(x) for x in (flask_request.get_json(silent=True) or {}).get("ids") or [] if str(x).isdigit()]
    db = get_db()
    with db.cursor() as cur:
        for pos, rid in enumerate(ids, 1):
            cur.execute("UPDATE access_rules SET position=%s WHERE id=%s", (pos, rid))
    db.commit(); db.close()
    access.bump()
    return jsonify({"ok": True})


@bp.route("/api/access/preview-rule", methods=["POST"])
@admin_required
def api_access_preview_rule():
    """Скільки й які теки підходять під умову (умови «хто дивиться» не враховуються)."""
    cond = _clean_cond((flask_request.get_json(silent=True) or {}).get("cond") or {}) or {}
    try:
        names = access.preview_rule(cond)
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    return jsonify({"count": len(names), "folders": names[:60]})


@bp.route("/api/access/view")
@admin_required
def api_access_view():
    """«Глазами»: що бачить цей користувач / ключ і чому."""
    uid, kid = flask_request.args.get("user_id"), flask_request.args.get("key_id")
    if uid and uid.isdigit():
        rows = access.view_as_user(int(uid))
    elif kid and kid.isdigit():
        from blueprints.federation import get_legacy_hidden_for_key
        rows = access.view_as_key(int(kid), get_legacy_hidden_for_key(int(kid)))
    else:
        return jsonify({"error": "user_id або key_id"}), 400
    return jsonify({"items": rows, "visible": sum(1 for r in rows if r["visible"]), "total": len(rows)})


@bp.route("/api/access/refresh", methods=["POST"])
@admin_required
def api_access_refresh():
    """Перечитати факти про теки (після великих змін в архіві)."""
    access._facts.update(at=0, data=None)
    access._extra.clear()
    access._folders.update(at=0, list=[])
    access.bump()
    return jsonify({"ok": True})
