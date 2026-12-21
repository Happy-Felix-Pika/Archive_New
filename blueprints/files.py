"""Операції над окремим файлом (видалення, мета, теги, улюблене)"""

import os

from flask import Blueprint, jsonify, request as flask_request


from core.auth import admin_required, moderator_required, current_user_id, login_required
from core import modlog
from core.db import get_db, q, qq, table_exists
from core.storage_api import StorageError, get_storage, is_service_path
from core.files_api import TrashError, trash_file, get_file, local_path
from core.storage import get_storage_mode, local_file_path

bp = Blueprint("files", __name__)


@bp.route("/api/download/<int:download_id>/favorite", methods=["POST"])
def api_download_toggle_favorite(download_id):
    """Перемикає позначку '★ улюблене' для файлу — персонально для кожного
    юзера, а не спільно на всіх (раніше було одне поле на всю бібліотеку)."""
    user_id = current_user_id()
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT id FROM user_favorites WHERE user_id=%s AND download_id=%s", (user_id, download_id))
            existing = cur.fetchone()
            if existing:
                cur.execute("DELETE FROM user_favorites WHERE id=%s", (existing["id"],))
                new_val = False
            else:
                cur.execute("INSERT INTO user_favorites (user_id, download_id) VALUES (%s,%s)", (user_id, download_id))
                new_val = True
        db.commit(); db.close()
        return jsonify({"is_favorite": new_val})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>", methods=["DELETE"])
@moderator_required
def api_download_delete(download_id):
    """
    Видалення файлу. Файл НЕ зникає одразу — він іде в кошик, звідки його
    можна відновити з тегами, автором і всім іншим або прибрати назавжди.
    """
    try:
        f = get_file(download_id)
        trash_id = trash_file(download_id, current_user_id())
        if f:
            modlog.record("file.trash", f"«{f['name']}»", {"items": [{"path": f["rel_path"], "trash_id": trash_id}]})
        return jsonify({"ok": True, "trash_id": trash_id})
    except TrashError as e:
        return jsonify({"error": str(e)}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>/meta", methods=["POST"])
@moderator_required
def api_download_meta_update(download_id):
    """
    Ручне редагування файлу адміном: джерело (e621/inkbunny/невідоме),
    посилання на оригінал, і автор (перейменовує автора-папку цього файлу —
    вплине на всі файли цієї ж папки, бо автор у нас прив'язаний до папки).
    Порожнє значення source/post_url — означає "невідомо", зберігається як NULL.
    """
    body = flask_request.get_json(silent=True) or {}
    try:
        db  = get_db()
        row = q(db, """SELECT fp.artist_id, fp.source, fp.post_url, a.artist_name, f.name
                       FROM furry_posts fp JOIN artists a ON a.id = fp.artist_id
                       JOIN files f ON f.id = fp.file_id WHERE fp.file_id=%s""", (download_id,))
        if not row:
            db.close()
            return jsonify({"error": "not found"}), 404
        # як було — для журналу модераторів (відміна повертає ці значення)
        before = {"file_id": download_id}
        changed = []
        if "source" in body:
            before["source"] = row["source"]; changed.append("джерело")
        if "post_url" in body:
            before["post_url"] = row["post_url"]; changed.append("посилання")
        if (body.get("artist_name") or "").strip() and body["artist_name"].strip() != row["artist_name"]:
            before["artist_id"] = row["artist_id"]; before["artist_name"] = row["artist_name"]
            changed.append(f"автор «{row['artist_name']}» → «{body['artist_name'].strip()}»")

        with db.cursor() as cur:
            if "source" in body:
                src = (body.get("source") or "").strip() or None
                if src not in (None, "e621", "inkbunny", "telegram"):
                    db.close()
                    return jsonify({"error": "Джерело може бути тільки e621, inkbunny, telegram або порожнім"}), 400
                cur.execute("UPDATE furry_posts SET source=%s WHERE file_id=%s", (src, download_id))

            if "post_url" in body:
                url = (body.get("post_url") or "").strip() or None
                cur.execute("UPDATE furry_posts SET post_url=%s WHERE file_id=%s", (url, download_id))

            if "artist_name" in body:
                name = (body.get("artist_name") or "").strip()
                if name:
                    cur.execute("UPDATE artists SET artist_name=%s WHERE id=%s",
                                (name, row["artist_id"]))
        db.commit()
        db.close()
        if changed:
            modlog.record("file.meta", f"«{row['name']}»: {', '.join(changed)}", before)
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>/tags")
def api_download_tags_get(download_id):
    """Теги конкретного файлу."""
    try:
        db   = get_db()
        from core.access import path_hidden
        f = get_file(download_id, db)
        if not f or path_hidden(f["rel_path"]):
            return jsonify({"error": "not found"}), 404
        rows = qq(db, """
            SELECT t.id, t.name, t.category
            FROM tags t
            JOIN download_tags dt ON dt.tag_id = t.id
            WHERE dt.download_id = %s
            ORDER BY t.name
        """, (download_id,))
        db.close()
        return jsonify(rows)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>/tags", methods=["POST"])
@moderator_required
def api_download_tags_set(download_id):
    """Замінити теги файлу (приймає список tag_id) — модератор/адмін."""
    from core.tagops import set_tags
    body = flask_request.get_json(silent=True) or {}
    try:
        set_tags(download_id, [int(t) for t in body.get("tag_ids", [])])
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>/tags/add", methods=["POST"])
def api_download_tag_add(download_id):
    """
    Додати тег. Модератор/адмін — одразу; користувач — пропозиція, яку
    вирішить модератор.
    """
    from core.auth import current_role
    from core.tagops import TagError, add_tag, suggest
    body     = flask_request.get_json(silent=True) or {}
    name     = body.get("name")
    category = body.get("category") or "other"
    try:
        if current_role() == "user":
            s = suggest("add", current_user_id(), file_id=download_id, name=name, category=category)
            return jsonify({"suggested": True, "suggestion": s})
        tag, _created = add_tag(download_id, name, category)
        return jsonify(tag)
    except TagError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/download/<int:download_id>/tags/<int:tag_id>", methods=["DELETE"])
def api_download_tag_remove(download_id, tag_id):
    """Прибрати тег з файлу: модератор/адмін — одразу, користувач — пропозиція."""
    from core.auth import current_role
    from core.tagops import TagError, remove_tag, suggest
    try:
        if current_role() == "user":
            s = suggest("remove", current_user_id(), file_id=download_id, tag_id=tag_id)
            return jsonify({"suggested": True, "suggestion": s})
        remove_tag(download_id, tag_id)
        return jsonify({"ok": True})
    except TagError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/recent")
@login_required
def api_recent():
    """
    Останні файли архіву.

    Це універсальна річ — просто нещодавно додані файли. Якщо встановлено
    застосунок furry, додаємо до кожного рядка автора й посилання на пост;
    якщо ні — таблиці немає, і в полях буде None. Саме тому приєднання
    умовне: ядро мусить працювати без застосунку.
    """
    limit = max(1, min(flask_request.args.get("limit", 50, type=int), 500))
    from core.access import path_hidden, viewer_hidden
    hidden = viewer_hidden()
    # сховані теки відсіюємо після вибірки: беремо із запасом, щоб список не спорожнів
    fetch = limit if not hidden else 5000
    db = get_db()
    try:
        if table_exists(db, "furry_posts"):
            rows = qq(db, """
                SELECT f.id, f.rel_path, f.name AS filename, f.ext AS file_ext, f.size_bytes,
                       f.created_at AS downloaded_at,
                       fp.post_id, fp.source, fp.post_url, fp.page_num,
                       a.artist_name
                FROM files f
                LEFT JOIN furry_posts fp ON fp.file_id = f.id
                LEFT JOIN artists a      ON a.id       = fp.artist_id
                ORDER BY f.created_at DESC, f.id DESC
                LIMIT %s
            """, (fetch,))
        else:
            rows = qq(db, """
                SELECT f.id, f.rel_path, f.name AS filename, f.ext AS file_ext, f.size_bytes,
                       f.created_at AS downloaded_at,
                       NULL AS post_id, NULL AS source, NULL AS post_url,
                       NULL AS page_num, NULL AS artist_name
                FROM files f
                ORDER BY f.created_at DESC, f.id DESC
                LIMIT %s
            """, (fetch,))
        rows = [r for r in rows if not is_service_path(r["rel_path"]) and not path_hidden(r["rel_path"], hidden)][:limit]
        for r in rows:
            r.pop("rel_path", None)
            if r.get("downloaded_at"):
                r["downloaded_at"] = r["downloaded_at"].isoformat()
        return jsonify(rows)
    finally:
        db.close()
