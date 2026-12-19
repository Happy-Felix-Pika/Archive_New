"""Права: хто (крім адміна) що може бачити й робити.

Адмін може все завжди. Для решти — налаштування адміна в конфігу
(`permissions: {<право>: ["moderator", "user"]}`); чого там немає — береться
типове з CAPS. Захисти всередині ендпоінтів лишаються: адмінів призначає й
знімає, видаляє й міняє їм пароль лише Творець — хоч би кому відкрили права.
"""
from functools import wraps

from flask import jsonify, session

from core.config import load_config, save_config

# (ключ, група, що дозволяє, типово кому крім адміна)
CAPS = [
    ("users.view",     "👥 Користувачі", "Бачити список користувачів (пошта, ролі, останній вхід)", []),
    ("users.role",     "👥 Користувачі", "Міняти роль: користувач ↔ модератор (адмінів — лише Творець)", []),
    ("users.password", "👥 Користувачі", "Задавати пароль і розбирати запити на скидання (не адмінам)", []),
    ("users.delete",   "👥 Користувачі", "Видаляти користувачів (не адмінів)", []),
    ("codes.view",     "🎟 Коди запрошення", "Бачити коди запрошення", []),
    ("codes.manage",   "🎟 Коди запрошення", "Створювати й відкликати коди", []),
    ("keys.view",      "🔑 Ключі для інших архівів", "Бачити ключі доступу й що кожен бачить", []),
    ("keys.manage",    "🔑 Ключі для інших архівів", "Створювати, вимикати, видаляти ключі; міняти, що вони бачать", []),
    ("archives.manage", "🔗 Підключені архіви", "Підключати й відключати чужі архіви, давати до них доступ", []),
    ("orphans.view",   "🧩 Кошик — файли без запису", "Бачити файли без запису в .trash", []),
    ("orphans.manage", "🧩 Кошик — файли без запису", "Повертати їх на місце й видаляти назавжди", []),
    ("trash.purge",    "🗑 Кошик", "Видаляти з кошика назавжди й очищати кошик", []),
    ("modlog.view",    "📜 Журнал модераторів", "Бачити журнал дій модераторів", []),
    ("modlog.undo",    "📜 Журнал модераторів", "Відміняти дії з журналу", []),
]
CAP_KEYS = {c[0] for c in CAPS}
ROLES_OPEN = ("moderator", "user")


def settings() -> dict:
    saved = (load_config().get("permissions") or {})
    return {k: [r for r in (saved.get(k, d) or []) if r in ROLES_OPEN] for k, _g, _l, d in CAPS}


def save(new: dict):
    cfg = load_config()
    cur = settings()
    for k, v in (new or {}).items():
        if k in CAP_KEYS and isinstance(v, list):
            cur[k] = [r for r in v if r in ROLES_OPEN]
    cfg["permissions"] = cur
    save_config(cfg)
    return cur


def can(cap: str, role: str | None = None) -> bool:
    from core.auth import current_role
    role = role or current_role()
    if role == "admin":
        return True
    return role in settings().get(cap, [])


def my_caps() -> list:
    from core.auth import current_role
    role = current_role()
    return [k for k in CAP_KEYS if can(k, role)] if session.get("user_id") else []


def perm_required(cap: str):
    """Декоратор: адмін — завжди; інші — якщо адмін відкрив їм це право."""
    def deco(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            if not session.get("user_id"):
                return jsonify({"error": "Потрібна авторизація"}), 401
            if not can(cap):
                return jsonify({"error": "Немає прав на це — їх відкриває адмін у «Права доступу»"}), 403
            return f(*args, **kwargs)
        return wrapper
    return deco
