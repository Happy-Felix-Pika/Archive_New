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
