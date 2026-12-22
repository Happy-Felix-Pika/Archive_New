"""
Журнал архіватора в пам'яті.

Кожен рядок має свій номер, а кожен відкритий журнал читає з власного місця.
Раніше всі сторінки розбирали одну спільну чергу: дві відкриті вкладки ділили
нові рядки між собою, а після перепідключення історія приходила ще раз.
"""

import threading, time
from collections import deque

HISTORY_MAX = 5000      # скільки рядків пам'ятає сервер
TAIL_DEFAULT = 500      # скільки з них отримує сторінка при відкритті

_boot = format(int(time.time()), "x")   # номери рядків після перезапуску починаються знову
_history: deque = deque(maxlen=HISTORY_MAX)     # (номер, рядок)
_seq = 0
_cond = threading.Condition()


def _push_log(line: str):
    """Додає рядок у журнал і будить усіх, хто його читає."""
    global _seq
    with _cond:
        _seq += 1
        _history.append((_seq, line))
        _cond.notify_all()


def clear_log():
    with _cond:
        _history.clear()


def log_start(after: str = "", tail: int = TAIL_DEFAULT) -> int:
    """З якого номера читати: `after` — мітка останнього отриманого рядка («boot-номер»)."""
    with _cond:
        start = _seq
        if _history:
            tail = max(0, min(int(tail), HISTORY_MAX))
            start = max(_history[0][0] - 1, _seq - tail)
        boot, _, num = (after or "").partition("-")
        if boot == _boot and num.isdigit():
            start = max(start, min(int(num), _seq))
        return start


def log_wait(cursor: int, timeout: float = 20) -> list:
    """Рядки з номером > cursor; якщо їх нема — чекає. Порожній список — час вийшов."""
    with _cond:
        # не «_seq <= cursor»: після очищення журналу номер іде далі, а рядків немає
        if not _history or _history[-1][0] <= cursor:
            _cond.wait(timeout)
        out = []
        for item in reversed(_history):
            if item[0] <= cursor:
                break
            out.append(item)
        return out[::-1]


def log_mark(num: int) -> str:
    return f"{_boot}-{num}"
