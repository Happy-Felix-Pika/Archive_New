"""Справжній браузер: усі сторінки відкриваються без помилок JS і без 500."""
import json
from pathlib import Path

import pytest

from conftest import BASE, PW, ROOT, picture

pw = pytest.importorskip("playwright.sync_api")
TEMPLATE = json.loads((Path(ROOT) / "apps/installed/ui-builder/templates/standard.json").read_text(encoding="utf-8"))["layout"]
# джерела поза архівом: без ключів і мережі вони чесно відповідають помилкою
EXTERNAL = ("/api/live/", "/api/version/check")


@pytest.fixture(scope="module")
def browser(server):
    with pw.sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


def _open(browser, email, lang="uk"):
    page = browser.new_page(viewport={"width": 1300, "height": 850})
    problems, where = [], {"at": "вхід"}
    page.on("pageerror", lambda e: problems.append(f"{where['at']}: JS {e}"))
    page.on("response", lambda r: problems.append(f"{where['at']}: {r.status} {r.url}")
            if r.status >= 500 and not any(x in r.url for x in EXTERNAL) else None)
    page.goto(BASE + "/ui-select")
    page.evaluate("""async ([email, password, lang]) => { localStorage.setItem('lang', lang);
        await fetch('/api/auth/login', {method:'POST', headers:{'Content-Type':'application/json'},
                                        body: JSON.stringify({email, password})}); }""", [email, PW, lang])
    return page, problems, where


@pytest.mark.parametrize("role,lang", [("admin", "uk"), ("moderator", "ru"), ("user", "en")])
def test_builder_pages(browser, library, admin, make_user, role, lang):
    who = admin if role == "admin" else make_user(role)
    page, problems, where = _open(browser, who.email, lang)
    page.goto(BASE + "/apps/ui-builder/editor/preview.html")
    page.evaluate("l => localStorage.setItem('uib-preview', JSON.stringify(l))", TEMPLATE)
    page.reload()
    page.wait_for_selector(".uirt-block")
    for pg in TEMPLATE["pages"]:
        where["at"] = f"конструктор/{pg['id']}"
        page.evaluate("id => { location.hash = '#/' + id }", pg["id"])
        page.wait_for_timeout(600)
        assert page.evaluate("document.body.innerText.length") > 0
    page.close()
    assert not problems, "\n".join(problems)


@pytest.mark.parametrize("role", ["admin", "user"])
def test_standard_pages(browser, library, admin, make_user, role):
    who = admin if role == "admin" else make_user(role)
    page, problems, where = _open(browser, who.email)
    page.goto(BASE + "/apps/ui-standard/ui/index.html")
    page.wait_for_function("[...document.querySelectorAll('.nav-item[data-page]')].filter(n => n.offsetParent).length >= 4")
    page.wait_for_timeout(1500)
    names = page.evaluate("""[...document.querySelectorAll('.nav-item[data-page]')]
        .filter(n => n.offsetParent).map(n => n.dataset.page)""")
    assert len(names) >= 4, names
    for n in names:
        where["at"] = f"стандартний/{n}"
        page.evaluate("n => document.querySelector(`.nav-item[data-page=\"${n}\"]`).click()", n)
        page.wait_for_timeout(600)
    page.close()
    assert not problems, "\n".join(problems)


def test_editor_opens(browser, admin):
    page, problems, _ = _open(browser, admin.email)
    page.goto(BASE + "/apps/ui-builder/editor/index.html")
    page.wait_for_selector("[data-new]", state="attached")
    page.wait_for_timeout(1000)
    for block in ("feed", "header", "chat", "pool-editor", "telegram-account", "ui-list", "permissions"):
        assert page.locator(f"[data-new='{block}']").count() == 1, block
    page.close()
    assert not problems, "\n".join(problems)


def _preview(page, layout):
    page.goto(BASE + "/apps/ui-builder/editor/preview.html")
    page.evaluate("l => localStorage.setItem('uib-preview', JSON.stringify(l))", layout)
    page.reload()
    page.wait_for_selector(".uirt-block")


def _long_log(page, n=5000):
    body = "retry: 600000\n\n" + "".join(f"id: 1-{i}\ndata: {json.dumps(f'⊘ MD5 дублікат {i}')}\n\n" for i in range(n))
    page.route("**/api/logs/stream*", lambda r: r.fulfill(status=200, headers={"Content-Type": "text/event-stream"}, body=body))


def test_long_log_does_not_hang(browser, admin):
    page, problems, _ = _open(browser, admin.email, "ru")
    _long_log(page)
    _preview(page, {"pages": [{"id": "h", "title": "Г", "blocks": [{"id": "r", "type": "runner", "cols": 12, "props": {"logLines": 300}}]}]})
    page.wait_for_function("document.querySelector('.lg').textContent.endsWith('дублікат 4999')", timeout=10000)
    assert page.evaluate("document.querySelectorAll('.lg > div').length") == 300
    page.goto(BASE + "/apps/ui-standard/ui/index.html")
    page.wait_for_function("document.getElementById('log-terminal').textContent.trim().endsWith('4999')", timeout=15000)
    assert page.evaluate("document.getElementById('log-terminal').childElementCount") == 1000
    page.close()
    assert not problems, "\n".join(problems)


def test_group_folds_on_phone(browser, admin):
    page, problems, _ = _open(browser, admin.email)
    btn = lambda i, t: {"id": i, "type": "button", "cols": 2, "props": {"label": t}}
    _preview(page, {"pages": [{"id": "h", "title": "Г", "blocks": [{
        "id": "g", "type": "group", "cols": 12, "props": {"layout": "row", "fold": True, "foldKeep": 1, "sticky": True},
        "children": [{"id": "n", "type": "heading", "cols": 3, "props": {"text": "Мій архів"}}, btn("a", "Арти"), btn("b", "Чат")]}]}]})
    seen = lambda: page.evaluate("['n','a','b'].map(i => !!document.querySelector(`[data-bid=${i}]`).offsetParent)")
    burger = page.locator(".uirt-foldbtn")
    assert seen() == [True, True, True] and not burger.is_visible()      # комп'ютер — як було
    page.set_viewport_size({"width": 390, "height": 800})
    assert seen() == [True, False, False] and burger.is_visible()
    burger.click()
    assert seen() == [True, True, True]
    burger.click()
    assert seen() == [True, False, False]
    page.close()
    assert not problems, "\n".join(problems)


def test_catalog_shows_the_same_favorites(browser, server, admin):
    """♥ автори й ★ теки зі стандартного видно і в каталозі конструктора."""
    for who in ("zz_heart", "zz_star"):
        assert admin.post("/api/upload", files={"file": (who + ".png", picture(who), "image/png")}, data={"artist_name": who}).ok
    row = {a["artist_name"]: a["folder_name"] for a in admin.get("/api/artists").json() if a["artist_name"].startswith("zz_")}
    assert admin.post("/api/favorite-artists", json={"folder": row["zz_heart"], "fav": True}).ok
    assert admin.post("/api/fav-folders", json={"path": row["zz_star"], "source": "local", "fav": True}).ok
    page, problems, _ = _open(browser, admin.email)
    _preview(page, {"pages": [{"id": "h", "title": "Г", "blocks": [{"id": "c", "type": "catalog", "cols": 12, "props": {"tbFavs": True}}]}]})
    page.wait_for_selector("[data-dir]")
    first = page.evaluate("[...document.querySelectorAll('[data-dir]')].slice(0, 2).map(n => n.dataset.dir)")
    assert sorted(first) == sorted([row["zz_heart"], row["zz_star"]])
    page.click("[data-favs]")
    page.wait_for_selector("[data-fv]")
    assert page.locator("[data-fv]").count() == 2
    page.click(f"[data-fh='{row['zz_heart']}']")          # зняли ♥ — зі списку зникло
    page.wait_for_function("document.querySelectorAll('[data-fv]').length === 1")
    assert admin.get("/api/favorite-artists").json() == []
    page.close()
    assert not problems, "\n".join(problems)


def _swf() -> bytes:
    """Найменший справжній swf: 100×100, червоний фон, один кадр."""
    import struct
    rect = int("01100" + "".join(f"{v:012b}" for v in (0, 2000, 0, 2000)) + "000", 2).to_bytes(7, "big")
    body = rect + struct.pack("<HH", 24 << 8, 1)
    body += struct.pack("<H", (9 << 6) | 3) + b"\xff\x00\x00" + struct.pack("<H", 1 << 6) + struct.pack("<H", 0)
    return b"FWS\x08" + struct.pack("<I", 8 + len(body)) + body


FEED = {"pages": [{"id": "h", "title": "Г", "blocks": [{"id": "f", "type": "feed", "cols": 12, "props": {
    "toolbar": True, "tbSource": True, "tbKind": True, "tbArtist": True, "tbPool": True, "tbTags": True, "view": "single"}}]}]}


def test_flash_plays(browser, admin):
    r = admin.post("/api/upload", files={"file": ("movie.swf", _swf(), "application/x-shockwave-flash")}, data={"artist_name": "flashfox"})
    assert r.ok, r.text
    page, problems, _ = _open(browser, admin.email)
    playing = "(() => { const p = document.querySelector('ruffle-player, ruffle-player-1, .swf > *, #ruffle-container > *'); return !!(p && p.ruffle && p.ruffle().metadata && p.ruffle().metadata.width === 100); })()"
    _preview(page, FEED)
    page.click("[data-kind=flash]")
    page.wait_for_function(playing, timeout=40000)
    page.goto(BASE + "/apps/ui-standard/ui/index.html")
    page.wait_for_function("[...document.querySelectorAll('.nav-item[data-page]')].filter(n => n.offsetParent).length >= 4")
    page.evaluate("() => { document.querySelector('.nav-item[data-page=gallery]').click(); galSetFilter('flash'); }")
    page.wait_for_function(playing, timeout=40000)
    page.close()
    assert not problems, "\n".join(problems)


def test_pickers_open_at_once(browser, library, admin):
    """Список відкривається одразу, навіть якщо сервер відповідає повільно; рядки — частинами."""
    page, problems, _ = _open(browser, admin.email)
    many = [{"id": i, "artist_name": f"artist{i:04}", "total_files": 1} for i in range(1000)]
    slow = []
    page.route("**/api/artists/brief", lambda r: slow.append(r))
    _preview(page, FEED)
    page.click("[data-tb=artist]")
    page.wait_for_selector(".uirt-pop input", timeout=1500)          # відповіді ще немає
    page.wait_for_timeout(200)
    slow[0].fulfill(json=many)
    page.wait_for_selector(".uirt-pop [data-n]")
    assert page.locator(".uirt-pop [data-n]").count() == 100
    page.evaluate("(p => { p.scrollTop = p.scrollHeight })(document.querySelector('.uirt-pop'))")
    page.wait_for_function("document.querySelectorAll('.uirt-pop [data-n]').length === 200")
    page.fill(".uirt-pop input", "artist0999")
    page.wait_for_function("document.querySelectorAll('.uirt-pop [data-n]').length === 1")
    page.mouse.click(1290, 840)
    page.click("[data-tb=pool]")
    page.fill(".uirt-pop input", "secretpool")
    page.wait_for_function("document.querySelectorAll('.uirt-pop [data-n]').length === 1")
    page.click(".uirt-pop [data-n]")
    page.wait_for_function("document.querySelector('[data-tb=pool]').textContent.includes('SecretPool')")
    page.close()
    assert not problems, "\n".join(problems)
