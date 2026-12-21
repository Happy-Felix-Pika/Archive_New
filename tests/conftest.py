"""Спільне для перевірок: чиста база, тимчасова тека і справжній запущений архів.

Локально (потрібен MariaDB, порт 5000 вільний; базу TEST_DB_NAME буде СТЕРТО):
    pip install -r requirements.txt -r tests/requirements.txt
    TEST_DB_USER=root TEST_DB_PASSWORD=... pytest tests
"""
import io
import json
import os
import random
import secrets
import subprocess
import sys
import time

import pymysql
import pytest
import requests
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "http://127.0.0.1:5000"
PW = "test-password-1"
DB = {"host": os.environ.get("TEST_DB_HOST", "127.0.0.1"), "port": int(os.environ.get("TEST_DB_PORT", 3306)),
      "user": os.environ.get("TEST_DB_USER", "root"), "password": os.environ.get("TEST_DB_PASSWORD", "")}
DB_NAME = os.environ.get("TEST_DB_NAME", "archive_ci_test")


class Client(requests.Session):
    """Сесія з адресою архіву: c.get('/api/...')."""
    uid = None
    email = None

    def request(self, method, url, **kw):
        kw.setdefault("timeout", 30)
        return super().request(method, BASE + url if url.startswith("/") else url, **kw)


def picture(seed) -> bytes:
    rnd = random.Random(seed)
    im = Image.new("RGB", (64, 64))
    im.putdata([(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256)) for _ in range(64 * 64)])
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture(scope="session")
def server(tmp_path_factory):
    assert "test" in DB_NAME, "TEST_DB_NAME мусить містити «test» — цю базу буде стерто"
    try:
        requests.get(BASE, timeout=2)
        pytest.exit("Порт 5000 зайнятий — зупини архів перед перевірками", 1)
    except requests.ConnectionError:
        pass
    con = pymysql.connect(**DB)
    with con.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS `{DB_NAME}`")
        cur.execute(f"CREATE DATABASE `{DB_NAME}` CHARACTER SET utf8mb4")
    con.close()
    tmp = tmp_path_factory.mktemp("archive")
    (tmp / "lib").mkdir()
    (tmp / "cfg").mkdir()
    (tmp / "cfg" / "archiver_config.json").write_text(json.dumps(
        {"database": {**DB, "database": DB_NAME}, "local": {"path": str(tmp / "lib")}}), encoding="utf-8")
    log = open(tmp / "server.log", "w+", encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if not k.startswith("DB_")}
    proc = subprocess.Popen([sys.executable, "-u", "main.py"], cwd=ROOT, stdout=log, stderr=subprocess.STDOUT,
                            env={**env, "CONFIG_DIR": str(tmp / "cfg"), "DB_WAIT_SECONDS": "20"})

    def text():
        log.flush()
        return (tmp / "server.log").read_text(encoding="utf-8", errors="replace")
    for _ in range(90):
        if proc.poll() is not None:
            pytest.exit("Архів не запустився:\n" + text()[-4000:], 1)
        try:
            if requests.get(BASE + "/api/db/status", timeout=2).json().get("configured"):
                break
        except (requests.RequestException, ValueError):
            pass
        time.sleep(1)
    else:
        proc.kill()
        pytest.exit("Архів не відповів за 90 с:\n" + text()[-4000:], 1)
    yield {"tmp": tmp, "lib": tmp / "lib", "log": text}
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()


@pytest.fixture(scope="session")
def admin(server):
    c = Client()
    c.email = "admin@test.local"
    r = c.post("/api/auth/register", json={"email": c.email, "password": PW, "display_name": "Admin"})
    assert r.ok and r.json()["is_admin"], r.text
    c.uid = r.json()["user_id"]
    assert c.post("/api/auth/complete-setup", json={}).ok      # інакше поверх меню — вікно першого запуску
    return c


@pytest.fixture(scope="session")
def make_user(admin):
    def make(role="user"):
        code = admin.post("/api/access-codes", json={}).json()["code"]
        c = Client()
        c.email = f"{role}-{secrets.token_hex(4)}@test.local"
        r = c.post("/api/auth/register", json={"email": c.email, "password": PW, "access_code": code,
                                               "display_name": c.email.split("@")[0]})
        assert r.ok, r.text
        c.uid = r.json()["user_id"]
        if role != "user":
            r = admin.post(f"/api/users/{c.uid}/role", json={"role": role})
            assert r.ok, r.text
        return c
    return make


@pytest.fixture(scope="session")
def library(admin):
    """Автор secretfox із трьома артами й пулом SecretPool. Правил для нього немає —
    новому користувачу ця тека схована."""
    ids = []
    for i in range(3):
        r = admin.post("/api/upload", files={"file": (f"secret_{i}.png", picture(i), "image/png")},
                       data={"artist_name": "secretfox"})
        assert r.ok, r.text
    ids = [int(x) for x in admin.get("/api/gallery/ids").json()["ids"]]
    assert len(ids) == 3
    artist = next(a for a in admin.get("/api/artists").json() if a["artist_name"] == "secretfox")
    r = admin.post(f"/api/artists/{artist['id']}/pool-assign", json={"download_ids": ids, "pool_name": "SecretPool"})
    assert r.ok, r.text
    con = pymysql.connect(**DB, database=DB_NAME)
    with con.cursor() as cur:
        cur.execute("SELECT id FROM furry_pools WHERE name LIKE %s", ("%SecretPool",))
        pool_id = cur.fetchone()[0]
    con.close()
    path = admin.get(f"/api/gallery/meta/{ids[0]}").json()["rel_path"]
    return {"ids": ids, "artist_id": artist["id"], "folder": artist["folder_name"], "pool_id": pool_id, "path": path}
