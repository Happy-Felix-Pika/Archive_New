"""config"""
from core.paths import CONFIG_FILE


import json, os, threading



# ── Config ────────────────────────────────────────────────────────────────

# Файл налаштувань читався з диска на КОЖНЕ підключення до бази, а він
# лежить на змонтованому томі. Тримаємо в пам'яті й перечитуємо лише
# коли змінився час його зміни — правки з інтерфейсу підхоплюються так
# само миттєво.
_cache = {"mtime": None, "data": {}}
_lock = threading.RLock()


def load_config() -> dict:
    try:
        mtime = os.path.getmtime(CONFIG_FILE)
    except OSError:
        return {}
    if _cache["mtime"] != mtime:
        with _lock:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                _cache["data"] = json.load(f)
            _cache["mtime"] = mtime
    return _cache["data"]


def save_config(data: dict):
    """Спершу поруч, потім підміна одним махом. Запис прямо у файл при
    скінченому місці на диску або вимкненні світла лишав його обрізаним —
    і архів більше не бачив ні бази, ні налаштувань."""
    with _lock:
        text = json.dumps(data, indent=4, ensure_ascii=False)
        tmp = f"{CONFIG_FILE}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(text)
                f.flush()
                os.fsync(f.fileno())
            try:
                os.chmod(tmp, os.stat(CONFIG_FILE).st_mode & 0o777)
            except OSError:
                pass
            try:
                os.replace(tmp, CONFIG_FILE)
            except OSError:
                # файл змонтовано в контейнер окремо (не текою) — підмінити його
                # не можна, лишається писати на місці
                with open(CONFIG_FILE, "w", encoding="utf-8") as f:
                    f.write(text)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
            _cache["mtime"] = None      # наступне читання візьме свіже
