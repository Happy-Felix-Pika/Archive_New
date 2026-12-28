"""Основне працює: кошик, теги, конфіг, застосунки."""
import json
import os
import subprocess
import sys

from conftest import ROOT, picture


def test_all_apps_start(server, admin):
    apps = {a["id"]: a for a in admin.get("/api/apps").json()}
    for aid in ("furry", "duplicates", "chat", "online", "e621", "inkbunny", "telegram", "sourcefind",
                "ui-standard", "ui-builder"):
        assert apps[aid]["status"] == "enabled", (aid, apps[aid])
    assert "Traceback" not in server["log"]()


def test_every_app_block_file_is_served(admin):
    scripts = admin.get("/api/ui/blocks").json()["scripts"]
    assert len(scripts) >= 9
    for s in scripts:
        assert admin.get(s["url"]).ok, s["url"]


def test_trash_returns_file_with_tags(server, admin):
    r = admin.post("/api/upload", files={"file": ("trashme.png", picture("trash"), "image/png")},
                   data={"artist_name": "trashfox"})
    assert r.ok, r.text
    fid = max(int(x) for x in admin.get("/api/gallery/ids").json()["ids"])
    meta = admin.get(f"/api/gallery/meta/{fid}").json()
    assert admin.post(f"/api/download/{fid}/tags/add", json={"name": "ci-tag"}).ok
    tid = admin.delete(f"/api/download/{fid}").json()["trash_id"]
    assert not (server["lib"] / meta["rel_path"]).exists()
    assert admin.get(f"/api/gallery/meta/{fid}").status_code == 404
    assert admin.post(f"/api/trash/{tid}/restore").ok
    assert (server["lib"] / meta["rel_path"]).exists()
    assert "ci-tag" in admin.get(f"/api/gallery/meta/{fid}").text


def test_bad_parameters_are_not_a_crash(admin):
    for p in ("/api/recent?limit=abc", "/api/jobs?limit=abc", "/api/gallery/ids?artist_id=abc", "/api/gallery/ids?tag_id=abc"):
        assert admin.get(p).status_code < 500, p


def test_config_survives_full_disk(tmp_path):
    """Не вистачило місця посеред запису — старі налаштування лишаються цілими."""
    code = """
import os, json, core.config as c
c.save_config({"a": 1})
def full(fd): raise OSError(28, "No space left on device")
os.fsync = full
try: c.save_config({"a": 2})
except OSError: pass
print(json.dumps([json.load(open(c.CONFIG_FILE)), c.load_config()]))
"""
    r = subprocess.run([sys.executable, "-c", code], cwd=ROOT, capture_output=True, text=True,
                       env={**os.environ, "CONFIG_DIR": str(tmp_path), "PYTHONPATH": ROOT})
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout) == [{"a": 1}, {"a": 1}]


def test_log_every_page_reads_its_own_place():
    sys.path.insert(0, ROOT)
    from core import logs
    logs.clear_log()
    for i in range(6000):
        logs._push_log(f"рядок {i}")
    got = logs.log_wait(logs.log_start("", 500), 0)
    assert len(got) == 500 and got[-1][1] == "рядок 5999"          # історія обмежена
    mark = logs.log_mark(got[-1][0])
    logs._push_log("новий")
    # дві сторінки: рядок бачать обидві, а не хто перший
    assert [x[1] for x in logs.log_wait(got[-1][0], 0)] == ["новий"]
    assert [x[1] for x in logs.log_wait(got[-1][0], 0)] == ["новий"]
    # після обриву — лише пропущене; мітка з минулого запуску сервера нічого не ховає
    assert [x[1] for x in logs.log_wait(logs.log_start(mark, 500), 0)] == ["новий"]
    assert len(logs.log_wait(logs.log_start("0-999999", 500), 0)) == 500
    logs.clear_log()
    assert logs.log_wait(logs.log_start("", 500), 0) == []


def test_log_stream_two_listeners(admin):
    a, b = (admin.get("/api/logs/stream?tail=0", stream=True, timeout=30) for _ in range(2))
    assert admin.post("/api/run", json={"dry_run": True, "artist": "ci_nobody"}).ok
    for s in (a, b):
        for raw in s.iter_lines():
            if raw.startswith(b"data: ") and "старт" in json.loads(raw[6:]):
                break
        else:
            raise AssertionError("рядок не дійшов")
        s.close()
    admin.post("/api/stop")


def test_tags_go_from_frequent_to_rare(admin):
    import time
    ids = []
    for i in range(3):
        assert admin.post("/api/upload", files={"file": (f"ts{i}.png", picture(f"ts{i}"), "image/png")}, data={"artist_name": "tagsort"}).ok
        ids.append(max(int(x) for x in admin.get("/api/gallery/ids").json()["ids"]))
    # рідкісний персонаж не має стояти вище частого загального тегу
    admin.post("/api/tags", json={"name": "aa_rare", "category": "character"})
    admin.post("/api/tags", json={"name": "zz_often", "category": "general"})
    for i in ids:
        assert admin.post(f"/api/download/{i}/tags/add", json={"name": "zz_often"}).ok
    assert admin.post(f"/api/download/{ids[0]}/tags/add", json={"name": "aa_rare"}).ok
    for _ in range(40):
        tags = admin.get("/api/tags").json()
        counts = {t["name"]: t["usage_count"] for t in tags} if isinstance(tags, list) else {}
        if counts.get("zz_often") == 3 and counts.get("aa_rare") == 1:
            break
        time.sleep(0.5)
    n = [t["usage_count"] for t in tags]
    assert n == sorted(n, reverse=True)
    names = [t["name"] for t in admin.get(f"/api/gallery/meta/{ids[0]}").json()["tags"]]
    assert names.index("zz_often") < names.index("aa_rare")


def test_lists_come_in_parts(admin):
    full = admin.get("/api/tags").json()
    assert admin.get("/api/tags?limit=2").json() == full[:2]
    assert admin.get("/api/tags?limit=2&offset=1").json() == full[1:3]
    assert [t["name"] for t in admin.get("/api/tags?name=" + full[0]["name"].upper()).json()] == [full[0]["name"]]
    assert all(full[0]["name"] in t["name"] for t in admin.get("/api/tags?q=" + full[0]["name"]).json())
    names = {a["artist_name"] for a in admin.get("/api/artists").json()}
    assert names <= {a["artist_name"] for a in admin.get("/api/artists/brief").json()}


def test_saved_artists_survive_restart():
    sys.path.insert(0, ROOT)
    from array import array
    from apps.installed.furry.backend.artists import _pack_artists, _unpack_artists
    d = {"views": {"all": [{"id": 1}]}, "file_artist": array("i", [0, 5, 7])}
    assert _unpack_artists(json.loads(json.dumps(_pack_artists(d)))) == d


def test_queue_says_what_is_running(admin):
    """Видно, що саме йде і що чекає; скасування звільняє чергу, навіть якщо процес мовчить."""
    import time
    runs = [admin.post("/api/run", json={"dry_run": True, "artist": f"queue_{i}"}).json()["job_id"] for i in range(3)]
    st = admin.get("/api/status").json()
    names = [(st["current"] or {}).get("what")] + [q["what"] for q in st["queue"]]
    assert any("queue_2" in (n or "") for n in names), st
    act = admin.get("/api/jobs?active=1").json()
    assert act and all(j["status"] in ("running", "pending") and j["title"] for j in act)
    for r in reversed(runs):
        admin.post(f"/api/jobs/{r}/cancel")
    for _ in range(60):
        st = admin.get("/api/status").json()
        if not st["running"] and not st["current"] and not st["queue"]:
            break
        time.sleep(0.5)
    assert not st["running"] and st["current"] is None and st["queue"] == []


def test_silent_process_stops_on_cancel(monkeypatch):
    sys.path.insert(0, ROOT)
    import subprocess, time
    from apps.installed.furry.backend import runner

    class Job:
        def cancelled(self):
            return True
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    t = time.time()
    runner._watch_cancel(p, Job())
    assert p.poll() is not None and time.time() - t < 10


def test_new_tag_is_found_at_once(admin):
    admin.get("/api/tags")
    assert admin.post("/api/tags", json={"name": "brand_new_tag", "category": "general"}).ok
    assert [t["name"] for t in admin.get("/api/tags?name=brand_new_tag").json()] == ["brand_new_tag"]


def test_silent_site_does_not_hang_archiver(monkeypatch):
    """Сайт прийняв з'єднання й мовчить: запит має здатись, а не чекати вічно."""
    sys.path.insert(0, ROOT)
    import socket, time
    import pytest
    import requests
    import furry_archiver as fa
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(5)
    monkeypatch.setattr(fa.NetSession, "TIMEOUT", (1, 1))
    monkeypatch.setattr(fa.NetSession, "RETRY_PAUSE", 0)
    s = fa.NetSession()
    s.trust_env = False
    t = time.time()
    with pytest.raises(requests.exceptions.RequestException):
        s.get(f"http://127.0.0.1:{srv.getsockname()[1]}/x")
    assert time.time() - t < 6
    srv.close()
    src = open(os.path.join(ROOT, "furry_archiver.py"), encoding="utf-8").read()
    assert "= requests.Session()" not in src
