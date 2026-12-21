"""Хто що може: сесії, коди, ролі, сховані теки, ключі друзів."""
import threading

import pytest
import requests

from conftest import BASE, PW, Client, picture


def test_api_needs_login(server):
    for p in ("/api/gallery/ids", "/api/artists", "/api/users/list", "/api/recent", "/api/jobs"):
        assert requests.get(BASE + p, timeout=20).status_code == 401, p


def test_foreign_sites_get_no_cors(server):
    r = requests.get(BASE + "/api/auth/me", headers={"Origin": "https://evil.example"}, timeout=20)
    assert "Access-Control-Allow-Origin" not in r.headers


def test_code_works_once(admin):
    code = admin.post("/api/access-codes", json={}).json()["code"]
    got = []

    def reg(i):
        got.append(requests.post(BASE + "/api/auth/register", timeout=30, json={
            "email": f"race{i}@test.local", "password": PW, "access_code": code}).status_code)
    ts = [threading.Thread(target=reg, args=(i,)) for i in range(8)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert sorted(got) == [200] + [403] * 7


def test_deleted_user_is_out(admin, make_user):
    u = make_user()
    assert u.get("/api/users/list").ok
    assert admin.delete(f"/api/users/{u.uid}").ok
    assert u.get("/api/users/list").status_code == 401


def test_password_change_closes_other_sessions(make_user):
    u = make_user()
    other = Client()
    assert other.post("/api/auth/login", json={"email": u.email, "password": PW}).ok
    assert u.post("/api/auth/change-password", json={"old_password": PW, "new_password": PW + "x"}).ok
    assert u.get("/api/users/list").ok
    assert other.get("/api/users/list").status_code == 401


def test_password_guessing_is_paused(make_user):
    u = make_user()
    codes = [requests.post(BASE + "/api/auth/login", timeout=20,
                           json={"email": u.email, "password": f"wrong-{i}"}).status_code for i in range(32)]
    assert codes[0] == 401 and codes[-1] == 429


@pytest.mark.parametrize("path", ["/api/recent", "/api/artists", "/api/pools", "/api/stats", "/api/duplicate-scan",
                                  "/api/jobs", "/api/apps/telegram/artists", "/api/chat/files?mode=recent",
                                  "/api/artists/{artist_id}/pool-names", "/api/artists/{artist_id}/pool-editor?subfolder=SecretPool",
                                  "/api/artists/check-name?name=secretfox", "/api/gallery/ids", "/api/catalog/list?path="])
def test_hidden_folder_does_not_leak(library, make_user, path):
    body = make_user().get(path.format(**library)).text.lower()
    assert "secret" not in body


def test_hidden_file_is_closed(library, make_user):
    u, i = make_user(), library["ids"][0]
    for p in (f"/api/gallery/meta/{i}", f"/api/gallery/stream/{i}", f"/api/gallery/thumb/{i}", f"/api/download/{i}/tags"):
        assert u.get(p).status_code == 404, p
    assert u.get("/api/catalog/file", params={"path": library["path"]}).status_code == 403
    assert not u.post("/api/shares", json={"file_id": i}).ok
    assert not u.post("/api/shares", json={"pool_id": library["pool_id"]}).ok


def test_admin_sees_everything(library, admin):
    i = library["ids"][0]
    assert admin.get(f"/api/gallery/stream/{i}").ok
    assert admin.get(f"/api/gallery/thumb/{i}").ok
    assert "secretfox" in admin.get("/api/recent").text


def test_friend_key_respects_hidden_folder(library, admin):
    key = admin.post("/api/external-access/keys", json={"label": "ci"}).json()["key"]
    kid = max(k["id"] for k in admin.get("/api/external-access/keys").json())
    get = lambda p: requests.get(BASE + "/api/external-access/catalog/file", params={"key": key, "path": p}, timeout=20)
    assert get(library["path"]).status_code == 200
    assert admin.post(f"/api/external-access/keys/{kid}/folders/toggle",
                      json={"folder_name": library["folder"], "hide": True}).ok
    for prefix in ("", "/", "//", "./"):
        assert get(prefix + library["path"]).status_code == 403, prefix


def test_roles(admin, make_user):
    user, mod = make_user(), make_user("moderator")
    for c in (user, mod):
        assert c.get("/api/users/list-full").status_code == 403
        assert c.get("/api/user-settings").status_code == 403
        assert c.post("/api/permissions", json={"users.view": ["user"]}).status_code == 403
    assert user.post("/api/jobs/1/cancel").status_code == 403
    assert user.post("/api/upload").status_code == 403
    # адмін відкриває право — і модератор його отримує, але адміном нікого не зробить
    assert admin.post("/api/permissions", json={"users.view": ["moderator"], "users.role": ["moderator"]}).ok
    try:
        assert mod.get("/api/users/list-full").ok
        assert mod.post(f"/api/users/{user.uid}/role", json={"role": "admin"}).status_code == 403
        assert user.get("/api/users/list-full").status_code == 403
    finally:
        admin.post("/api/permissions", json={"users.view": [], "users.role": []})


def test_html_from_archive_cannot_run_scripts(server, admin):
    (server["lib"] / "page.html").write_text("<script>alert(1)</script>")
    r = admin.get("/api/catalog/file", params={"path": "page.html"})
    assert r.ok and r.headers.get("Content-Security-Policy") == "sandbox"


def test_server_code_is_not_served(server):
    assert requests.get(BASE + "/apps/ui-builder/backend/__init__.py", timeout=20).status_code == 404
    assert requests.get(BASE + "/apps/ui-builder/runtime/runtime.js", timeout=20).status_code == 200


def test_brand_new_folder_is_hidden_at_once(library, server, admin, make_user):
    """Щойно створена тека схована відразу, а не коли оновиться кеш правил."""
    u = make_user()
    u.get("/api/gallery/ids")               # правила вже пораховані й закешовані
    r = admin.post("/api/upload", files={"file": ("fresh.png", picture("fresh"), "image/png")},
                   data={"artist_name": "freshsecret"})
    assert r.ok, r.text
    for p in ("/api/recent", "/api/artists", "/api/catalog/list?path="):
        assert "freshsecret" not in u.get(p).text, p
    assert u.get("/api/gallery/ids").json()["ids"] == []
