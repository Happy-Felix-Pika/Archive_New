"""Справжній браузер: усі сторінки відкриваються без помилок JS і без 500."""
import json
from pathlib import Path

import pytest

from conftest import BASE, PW, ROOT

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
