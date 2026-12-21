"""
Ядро: хто які теки бачить — правила доступу.

Модель
------
• Діє на теки ВЕРХНЬОГО рівня (теки авторів «@нік» і звичайні). Підтеки
  (пули, «Commissions/…») — так само, як їхня коренева тека.
• Адмін бачить усе. Модератор — за правилами й винятками, але якщо жодне
  правило не підійшло, теку йому видно.
• Для решти: спершу ручні винятки (🔑 на теці: «завжди показувати» /
  «завжди ховати» конкретній людині), далі правила згори вниз — спрацьовує
  перше, що підійшло (показати / сховати). Нічого не підійшло — сховано.
• Ключі друзів (федерація): якщо жодне правило не згадує ключ — як раніше
  (видно все, крім «прихованих тек» ключа). Якщо згадує — для нього теж
  «за правилами, інакше сховано».

Умова правила — дерево:
    {"op": "and"|"or", "items": [ <умова>, {"op": ..., "items": [...]}, ... ]}
    умова: {"field": "...", "cmp": "...", "value": ..., "not": bool, ...}

Поля (field):
  тека:     name (cmp contains|starts|ends|equals|glob), folders (value: [назви]),
            kind ('artist'|'other'), files (cmp gt|lt, value), recent_days (value)
  автор:    artist_name (contains|equals; і всі його інші назви), tag (value, pct, category
            any|species|character|general), source ('e621'|'inkbunny'|'manual'|'mixed'),
            works (gt|lt), auto_update (bool), fav_artist (bool), has_pools (bool)
  вміст:    content ('video'|'flash'|'images_only')
  хто:      user (value: [id]), group (value: [id]), role ('user'|'moderator'),
            newbie_days (value), key (value: [id ключа])

Обчислення дорогих фактів (теги, типи файлів) — ліниве: лише коли правило
їх справді використовує, і з кешем.
"""

import fnmatch
import json
import os
import threading
import time
from datetime import datetime, timedelta

from core.db import get_db, q, qq

_lock = threading.Lock()
_version = {"rules": 0}
_view_cache: dict = {}          # (viewer, rules_ver) -> (set hidden, ts, reasons)
_extra: dict = {}               # назва групи фактів -> (дані, ts)
_folders = {"at": 0.0, "list": []}
_boot = {"done": False}
_sync_lock = threading.Lock()
_locks: dict = {}

VIEW_TTL = 60
FACTS_TTL = 600
VIDEO_EXT = ("mp4", "webm", "mov", "m4v", "mkv", "avi")
IMAGE_EXT = ("jpg", "jpeg", "png", "gif", "webp", "bmp", "avif", "svg")

USER_FIELDS = {"user", "group", "role", "newbie_days", "fav_artist"}


def bump():
    """Правила/групи/винятки змінились — забути пораховане."""
    with _lock:
        _version["rules"] += 1
        _view_cache.clear()


def _cached(key: str, compute, ttl: int = None):
    """Кеш «порахуй один раз»: поки рахується, інші запити не запускають той
    самий важкий підрахунок паралельно (раніше сотня мініатюр одночасно
    запускала сотню однакових запитів до бази). Застаріле віддається одразу,
    а свіже рахується у фоні."""
    ttl = ttl or FACTS_TTL
    with _lock:
        lk = _locks.setdefault(key, threading.Lock())
    hit = _extra.get(key)
    if hit is not None:
        if time.time() - hit[1] >= ttl and not lk.locked():
            threading.Thread(target=_recompute, args=(key, compute, lk), daemon=True).start()
        return hit[0]
    with lk:
        hit = _extra.get(key)
        if hit is not None:
            return hit[0]
        return _run(key, compute)


def _run(key, compute):
    t0 = time.monotonic()
    data = compute()
    _extra[key] = (data, time.time())
    took = time.monotonic() - t0
    if took >= 3:
        print(f"  ⏱ Правила доступу: «{key}» пораховано за {took:.1f} с")
    return data


def _recompute(key, compute, lk):
    if not lk.acquire(blocking=False):
        return
    try:
        _run(key, compute)
        with _lock:
            _view_cache.clear()
    except Exception as e:
        print(f"  ⚠ Правила доступу: «{key}» не перераховано ({e})")
    finally:
        lk.release()


def reset_facts():
    """Забути пораховані факти (кнопка «↻ Перерахувати теки»)."""
    _extra.clear()
    _folders.update(at=0, list=[])
    bump()


def warm_up():
    """Порахувати факти у фоні одразу після запуску, щоб перший відкритий
    Каталог/Арти не чекали."""
    def go():
        try:
            facts()
        except Exception as e:
            print(f"  ⚠ Правила доступу: прогрів не вдався ({e})")
    threading.Thread(target=go, name="access-warmup", daemon=True).start()


# ── теки верхнього рівня ──────────────────────────────────────────────

def top_folders() -> list:
    if time.time() - _folders["at"] < 60 and _folders["list"]:
        return _folders["list"]
    from core.storage import get_local_root
    from core.storage_api import is_service_path
    root = get_local_root()
    names = []
    try:
        for e in os.scandir(root):
            if e.is_dir() and not is_service_path(e.name + "/x"):
                names.append(e.name)
    except OSError:
        pass
    names.sort(key=str.lower)
    _folders.update(at=time.time(), list=names)
    return names


def _sync_folders():
    """З'явилась нова тека (архіватор, завантаження, вручну) — врахувати одразу.

    Факти живуть 10 хв, і тека, якої в них ще немає, не потрапляла до
    схованих: щойно доданого автора якийсь час бачили всі. Нова тека змінює
    час кореня сховища — один дешевий stat на запит, а перерахунок лише коли
    справді є щось нове."""
    from core.storage import get_local_root
    try:
        mtime = os.stat(get_local_root()).st_mtime_ns
    except OSError:
        return
    if _folders.get("mtime") == mtime:
        return
    with _sync_lock:
        if _folders.get("mtime") == mtime:
            return
        _folders["at"] = 0
        names = set(top_folders())
        hit = _extra.get("facts")
        if hit is not None and names - set(hit[0]):
            _run("facts", _compute_facts)
            with _lock:
                _view_cache.clear()
        _folders["mtime"] = mtime


# ── факти про теки ────────────────────────────────────────────────────

def _base_facts(db) -> dict:
    """Дешеві факти: автор, назви, кількість робіт, джерела, пули, свіжість."""
    out = {}
    try:
        arts = qq(db, "SELECT id, folder_name, artist_name, auto_update, created_at FROM artists")
    except Exception:
        arts = []
    by_id = {}
    for a in arts:
        f = {"kind": "artist", "artist_id": a["id"], "artist_name": a["artist_name"] or "",
             "aliases": [], "auto_update": bool(a.get("auto_update")), "works": 0,
             "sources": set(), "last_dl": a.get("created_at"), "has_pools": False}
        out[a["folder_name"]] = f
        by_id[a["id"]] = f
    if by_id:
        try:
            for r in qq(db, "SELECT artist_id, alias_name FROM artist_aliases"):
                if r["artist_id"] in by_id:
                    by_id[r["artist_id"]]["aliases"].append(r["alias_name"])
        except Exception:
            pass
        try:
            for r in qq(db, """SELECT artist_id, source, COUNT(*) AS n, MAX(downloaded_at) AS last
                               FROM furry_posts GROUP BY artist_id, source"""):
                f = by_id.get(r["artist_id"])
                if not f:
                    continue
                f["works"] += int(r["n"] or 0)
                f["sources"].add(r["source"] or "manual")
                if r["last"] and (not f["last_dl"] or r["last"] > f["last_dl"]):
                    f["last_dl"] = r["last"]
        except Exception:
            pass
        try:
            for r in qq(db, "SELECT DISTINCT artist_id FROM furry_pools WHERE cnt > 0"):
                if r["artist_id"] in by_id:
                    by_id[r["artist_id"]]["has_pools"] = True
        except Exception:
            pass
    return out


def facts() -> dict:
    """{тека: факти} для всіх тек верхнього рівня. Кеш 10 хв, рахується один раз."""
    return _cached("facts", _compute_facts)


def _compute_facts() -> dict:
    db = get_db()
    try:
        base = _base_facts(db)
    finally:
        db.close()
    from core.storage import get_local_root
    root = get_local_root()
    data = {}
    for name in top_folders():
        f = dict(base.get(name) or {"kind": "other", "artist_id": None, "artist_name": "", "aliases": [],
                                    "auto_update": False, "works": 0, "sources": set(), "last_dl": None,
                                    "has_pools": False})
        if f["kind"] == "other" and name.startswith("@"):
            f.update(kind="artist", artist_name=name[1:])   # теку вже створено, запис автора — ось-ось
        f["name"] = name
        if f["kind"] == "other" or not f.get("last_dl"):
            try:
                f["last_dl"] = datetime.fromtimestamp(os.stat(os.path.join(root, name)).st_mtime)
            except OSError:
                pass
        data[name] = f
    return data


def _content_facts() -> dict:
    """{тека: {files, video, flash, images}} — повний прохід по files, тому лише на вимогу."""
    return _cached("content", _compute_content)


def _compute_content() -> dict:
    db = get_db()
    try:
        rows = qq(db, f"""SELECT SUBSTRING_INDEX(rel_path, '/', 1) AS top, COUNT(*) AS n,
                                 SUM(LOWER(ext) IN ({",".join(["%s"] * len(VIDEO_EXT))})) AS v,
                                 SUM(LOWER(ext) = 'swf') AS fl,
                                 SUM(LOWER(ext) IN ({",".join(["%s"] * len(IMAGE_EXT))})) AS im
                          FROM files WHERE rel_path LIKE %s GROUP BY top""",
                  list(VIDEO_EXT) + list(IMAGE_EXT) + ["%/%"])
    finally:
        db.close()
    return {r["top"]: {"files": int(r["n"] or 0), "video": int(r["v"] or 0),
                       "flash": int(r["fl"] or 0), "images": int(r["im"] or 0)} for r in rows}


def _tag_share(tag: str, category: str) -> dict:
    """{artist_id: частка робіт (0..1) з цим тегом}."""
    tag = tag.strip()
    if not tag:
        return {}
    return _cached(f"tag:{category}:{tag.lower()}", lambda: _compute_tag_share(tag, category))


def _compute_tag_share(tag: str, category: str) -> dict:
    # t.name=%s (а не LOWER(t.name)) — щоб працював індекс; порівняння в базі
    # і так без урахування регістру
    cat_sql, args = "", [tag]
    if category in ("species", "character", "general"):
        cat_sql, args = " AND t.category=%s", args + [category]
    db = get_db()
    try:
        rows = qq(db, f"""SELECT fp.artist_id, COUNT(DISTINCT fp.file_id) AS n FROM tags t
                          JOIN download_tags dt ON dt.tag_id = t.id
                          JOIN furry_posts fp ON fp.file_id = dt.download_id
                          WHERE t.name=%s{cat_sql} GROUP BY fp.artist_id""", args)
    except Exception:
        rows = []
    finally:
        db.close()
    works = {f["artist_id"]: f["works"] for f in facts().values() if f.get("artist_id")}
    return {r["artist_id"]: (int(r["n"]) / works[r["artist_id"]]) for r in rows if works.get(r["artist_id"])}


# ── хто дивиться ──────────────────────────────────────────────────────

def _viewer_user(uid: int) -> dict:
    db = get_db()
    try:
        u = q(db, "SELECT id, role, is_admin, created_at FROM users WHERE id=%s", (uid,)) or {}
        groups = {r["group_id"] for r in qq(db, "SELECT group_id FROM access_group_members WHERE user_id=%s", (uid,))}
        try:
            favs = {r["artist_id"] for r in qq(db, "SELECT artist_id FROM furry_favorite_artists WHERE user_id=%s", (uid,))}
        except Exception:
            favs = set()
        ov = {r["folder_name"]: r["mode"] for r in qq(db, "SELECT folder_name, mode FROM access_overrides WHERE user_id=%s", (uid,))}
    finally:
        db.close()
    role = "admin" if u.get("is_admin") else (u.get("role") or "user")
    return {"type": "user", "id": uid, "role": role, "groups": groups, "favs": favs,
            "created_at": u.get("created_at"), "overrides": ov}


# ── умови ─────────────────────────────────────────────────────────────

def _num(v, default=0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def _ids(v) -> set:
    if not isinstance(v, list):
        v = [v]
    out = set()
    for x in v:
        try:
            out.add(int(x))
        except (TypeError, ValueError):
            pass
    return out


def _match_name(cmp, value, s) -> bool:
    s, value = (s or "").lower(), str(value or "").lower().strip()
    if not value:
        return False
    if cmp == "starts":
        return s.startswith(value)
    if cmp == "ends":
        return s.endswith(value)
    if cmp == "equals":
        return s == value
    if cmp == "glob":
        pats = [p.strip() for p in value.split(",") if p.strip()]
        return any(fnmatch.fnmatch(s, p if any(ch in p for ch in "*?[") else f"*{p}*") for p in pats)
    return value in s


def _leaf(c: dict, f: dict, v: dict) -> bool:
    fld, cmp, val = c.get("field"), c.get("cmp"), c.get("value")
    if v["type"] == "key" and fld in USER_FIELDS:
        return False
    if v["type"] == "user" and fld == "key":
        return False
    if v["type"] == "any" and (fld in USER_FIELDS or fld == "key"):
        return True                                   # прев'ю правила: про людину не знаємо
    if fld == "name":
        return _match_name(cmp, val, f["name"])
    if fld == "folders":
        return f["name"] in set(val if isinstance(val, list) else [val])
    if fld == "kind":
        return f["kind"] == val
    if fld == "recent_days":
        return bool(f.get("last_dl")) and f["last_dl"] >= datetime.now() - timedelta(days=_num(val, 0))
    if fld == "files":
        n = _content_facts().get(f["name"], {}).get("files", 0)
        return n > _num(val) if cmp == "gt" else n < _num(val)
    if fld == "content":
        cf = _content_facts().get(f["name"], {})
        if val == "video":
            return cf.get("video", 0) > 0
        if val == "flash":
            return cf.get("flash", 0) > 0
        if val == "images_only":
            return cf.get("files", 0) > 0 and cf.get("images", 0) == cf.get("files", 0)
        return False
    # — автор —
    if fld in ("artist_name", "tag", "source", "works", "auto_update", "fav_artist", "has_pools") \
            and f["kind"] != "artist":
        return False
    if fld == "artist_name":
        return any(_match_name(cmp or "contains", val, n) for n in [f["artist_name"], *f.get("aliases", [])])
    if fld == "tag":
        share = _tag_share(str(val or ""), c.get("category") or "any").get(f["artist_id"], 0)
        return share * 100 >= _num(c.get("pct"), 1) and share > 0
    if fld == "source":
        src = f.get("sources") or {"manual"}
        if val == "mixed":
            return len(src) > 1
        return src == {val}
    if fld == "works":
        return f["works"] > _num(val) if cmp == "gt" else f["works"] < _num(val)
    if fld == "auto_update":
        return f["auto_update"] == bool(val)
    if fld == "has_pools":
        return f["has_pools"] == bool(val if val is not None else True)
    if fld == "fav_artist":
        return (f["artist_id"] in v["favs"]) == bool(val if val is not None else True)
    # — хто дивиться —
    if fld == "user":
        return v["type"] == "user" and v["id"] in _ids(val)
    if fld == "group":
        return v["type"] == "user" and bool(v["groups"] & _ids(val))
    if fld == "role":
        return v["type"] == "user" and v["role"] == val
    if fld == "newbie_days":
        return v["type"] == "user" and bool(v.get("created_at")) and \
            v["created_at"] >= datetime.now() - timedelta(days=_num(val, 0))
    if fld == "key":
        return v["type"] == "key" and v["id"] in _ids(val)
    return False


def matches(cond, f: dict, v: dict) -> bool:
    if not cond:
        return True
    if "items" in cond:
        items = cond.get("items") or []
        if not items:
            res = True
        elif (cond.get("op") or "and") == "or":
            res = any(matches(i, f, v) for i in items)
        else:
            res = all(matches(i, f, v) for i in items)
    else:
        res = _leaf(cond, f, v)
    return (not res) if cond.get("not") else res


def _mentions_key(cond, key_id) -> bool:
    if not isinstance(cond, dict):
        return False
    if cond.get("field") == "key":
        return key_id in _ids(cond.get("value"))
    return any(_mentions_key(i, key_id) for i in cond.get("items") or [])


# ── правила ───────────────────────────────────────────────────────────

def load_rules(db=None) -> list:
    own = db is None
    db = db or get_db()
    try:
        rows = qq(db, "SELECT * FROM access_rules ORDER BY position, id")
    finally:
        if own:
            db.close()
    for r in rows:
        try:
            r["cond"] = json.loads(r.get("cond_json") or "{}")
        except ValueError:
            r["cond"] = {}
        r.pop("cond_json", None)
        r["enabled"] = bool(r.get("enabled"))
        if r.get("created_at"):
            r["created_at"] = r["created_at"].isoformat()
    return rows


def evaluate(viewer: dict, rules: list | None = None) -> dict:
    """{тека: (видно?, причина)}. Модератору, якщо жодне правило не підійшло,
    тека видна (він довірений), звичайному користувачу — схована."""
    default = (True, "модератор: жодне правило не підійшло — видно") if viewer.get("role") == "moderator" \
        else (False, "жодне правило не підійшло")
    rules = [r for r in (rules if rules is not None else load_rules()) if r["enabled"]]
    out = {}
    for name, f in facts().items():
        ov = (viewer.get("overrides") or {}).get(name)
        if ov in ("show", "hide"):
            out[name] = (ov == "show", "🔑 вручну: " + ("показати" if ov == "show" else "сховати"))
            continue
        hit = None
        for i, r in enumerate(rules, 1):
            try:
                if matches(r["cond"], f, viewer):
                    hit = (r["action"] == "show", f"правило {i} · {r.get('name') or ''}".strip(" ·"))
                    break
            except Exception as e:
                print(f"  ⚠ Правило доступу «{r.get('name')}»: {e}")
        out[name] = hit or default
    return out


def bootstrap():
    """Перший запуск: наявним користувачам лишаємо все видимим (група + правило),
    старі «приховані теки» стають ручними винятками. Нові — бачать лише за правилами."""
    if _boot["done"]:
        return
    _boot["done"] = True
    try:
        db = get_db()
        with db.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS n FROM access_meta WHERE k='bootstrapped'")
            if cur.fetchone()["n"]:
                db.close()
                return
            cur.execute("INSERT INTO access_groups (name) VALUES (%s)", ("Наявні користувачі",))
            gid = cur.lastrowid
            cur.execute("""INSERT IGNORE INTO access_group_members (group_id, user_id)
                           SELECT %s, id FROM users WHERE COALESCE(is_admin,0)=0""", (gid,))
            cond = {"op": "and", "items": [{"field": "group", "value": [gid]}]}
            cur.execute("""INSERT INTO access_rules (position, name, action, cond_json, enabled)
                           VALUES (1, %s, 'show', %s, 1)""",
                        ("Наявні користувачі бачать усе (як було)", json.dumps(cond, ensure_ascii=False)))
            try:
                cur.execute("""INSERT IGNORE INTO access_overrides (folder_name, user_id, mode)
                               SELECT folder_name, user_id, 'hide' FROM catalog_folder_hidden""")
            except Exception:
                pass
            cur.execute("INSERT INTO access_meta (k, v) VALUES ('bootstrapped', %s)", (datetime.now().isoformat(),))
        db.commit()
        db.close()
        print("  ✓ Правила доступу: наявним користувачам лишено все видимим, нові — за правилами")
    except Exception as e:
        _boot["done"] = False
        print(f"  ⚠ Правила доступу: не вдалося підготувати ({e})")


def _privileged(uid) -> bool:
    """Лише адмін бачить усе без правил. Модератор підкоряється правилам
    (і ручним виняткам), але за замовчуванням бачить теку."""
    db = get_db()
    try:
        u = q(db, "SELECT is_admin, role FROM users WHERE id=%s", (uid,))
    finally:
        db.close()
    return bool(u) and (bool(u.get("is_admin")) or u.get("role") == "admin")


def hidden_for_user(uid) -> set:
    """Головний вхід: теки верхнього рівня, яких цей користувач НЕ бачить."""
    if not uid:
        return set(top_folders())
    bootstrap()
    _sync_folders()
    key = ("u", int(uid), _version["rules"])
    hit = _view_cache.get(key)
    if hit and time.time() - hit[1] < VIEW_TTL:
        return hit[0]
    with _lock:
        lk = _locks.setdefault(("view", int(uid)), threading.Lock())
    with lk:                         # десятки мініатюр одночасно — рахуємо один раз
        hit = _view_cache.get(key)
        if hit and time.time() - hit[1] < VIEW_TTL:
            return hit[0]
        if _privileged(uid):
            hidden = set()
        else:
            res = evaluate(_viewer_user(int(uid)))
            hidden = {n for n, (vis, _) in res.items() if not vis}
        _view_cache[key] = (hidden, time.time())
    return hidden


def hidden_for_key(key_id, legacy_hidden: set) -> set:
    """Ключ друга: без згадки в правилах — як раніше; зі згадкою — за правилами."""
    rules = [r for r in load_rules() if r["enabled"] and _mentions_key(r["cond"], int(key_id))]
    if not rules:
        return legacy_hidden
    _sync_folders()
    key = ("k", int(key_id), _version["rules"])
    hit = _view_cache.get(key)
    if hit and time.time() - hit[1] < VIEW_TTL:
        return hit[0] | legacy_hidden
    res = evaluate({"type": "key", "id": int(key_id)}, rules)
    hidden = {n for n, (vis, _) in res.items() if not vis}
    _view_cache[key] = (hidden, time.time())
    return hidden | legacy_hidden


def preview_rule(cond) -> list:
    """Які теки підходять під умову (умови про людину вважаються виконаними)."""
    v = {"type": "any", "favs": set(), "groups": set()}
    return [n for n, f in facts().items() if matches(cond, f, v)]


def view_as_user(uid) -> list:
    if _privileged(uid):
        return [{"folder": n, "visible": True, "reason": "адмін бачить усе"} for n in top_folders()]
    res = evaluate(_viewer_user(int(uid)))
    return [{"folder": n, "visible": vis, "reason": why} for n, (vis, why) in res.items()]


def view_as_key(key_id, legacy_hidden: set) -> list:
    hidden = hidden_for_key(key_id, legacy_hidden)
    mentions = any(_mentions_key(r["cond"], int(key_id)) for r in load_rules() if r["enabled"])
    res = evaluate({"type": "key", "id": int(key_id)}) if mentions else {}
    out = []
    for n in top_folders():
        if n in legacy_hidden:
            out.append({"folder": n, "visible": False, "reason": "приховано в налаштуваннях ключа"})
        elif mentions:
            vis, why = res.get(n, (False, "жодне правило не підійшло"))
            out.append({"folder": n, "visible": n not in hidden, "reason": why})
        else:
            out.append({"folder": n, "visible": True, "reason": "жодне правило не згадує цей ключ — видно все"})
    return out


# ── для ендпоінтів, що віддають щось про файли й авторів ─────────────────

def viewer_hidden() -> set:
    """Теки, яких не бачить той, хто зараз звертається. Помилка — ховаємо все."""
    from flask import session
    uid = session.get("user_id")
    if not uid:
        return set(top_folders())
    try:
        return hidden_for_user(uid)
    except Exception as e:
        print(f"  ⚠ Правила доступу: {e}")
        return set(top_folders())


def path_hidden(rel_path, hidden: set | None = None) -> bool:
    rel = rel_path or ""
    hidden = viewer_hidden() if hidden is None else hidden
    return "/" in rel and rel.split("/", 1)[0] in hidden


def artist_hidden(artist_id, db=None) -> bool:
    """Чи схована від того, хто звертається, тека цього автора."""
    hidden = viewer_hidden()
    if not hidden:
        return False
    db = db or get_db()
    row = q(db, "SELECT folder_name FROM artists WHERE id=%s", (artist_id,))
    return bool(row and row["folder_name"] in hidden)
