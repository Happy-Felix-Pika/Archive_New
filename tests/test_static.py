"""Без запуску: синтаксис коду, словники, маніфести."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SKIP = {"node_modules", ".git", ".venv"}


def files(pattern):
    return [p for p in ROOT.rglob(pattern) if not SKIP & set(p.parts)]


def test_python_has_no_broken_code():
    # синтаксис і невідомі імена (забутий import тощо)
    r = subprocess.run(["ruff", "check", "--select", "E9,F821,F823", "--output-format", "concise", str(ROOT)],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_js_syntax():
    node = shutil.which("node")
    if not node:
        pytest.skip("немає node")
    bad = []
    for f in files("*.js"):
        r = subprocess.run([node, "--check", str(f)], capture_output=True, text=True)
        if r.returncode:
            bad.append(f"{f.relative_to(ROOT)}: {r.stderr[:300]}")
    assert not bad, "\n".join(bad)


def test_json_files_are_valid():
    for f in files("*.json"):
        json.loads(f.read_text(encoding="utf-8"))


def test_translations_keep_placeholders():
    """{0}, {1}… у перекладі ті самі, що в оригіналі — інакше губиться назва чи число."""
    bad = []
    ph = lambda s: sorted(set(re.findall(r"\{\d+\}", s)))
    for f in files("ru.json") + files("en.json"):
        for k, v in json.loads(f.read_text(encoding="utf-8")).items():
            if not k.startswith("_") and re.search("[А-Яа-яІіЇїЄєҐґ]", k) and ph(k) != ph(v):
                bad.append(f"{f.relative_to(ROOT)}: {k!r} → {v!r}")
    assert not bad, "\n".join(bad)
