/* Налаштований стандартний інтерфейс.
 *
 * Стандартний інтерфейс лишається як є (той самий вигляд і поведінка), а це —
 * шар поверх нього з налаштувань конструктора (layout.std):
 *   menu:  { <page>: { label, icon, order, hideFor:[ролі] } }   — бічне меню
 *   rules: [{ sel, name, hideFor:[ролі], text, style }]          — будь-яка кнопка/елемент
 *   theme: { bg, surface, surface2, border, accent, accent2, text, muted, green, red, yellow, blue, sans, radius }
 *   brand, startPage
 * плюс свої сторінки з блоків (layout.pages) — пунктами в тому ж меню.
 * Адмін бачить усе; сховане від інших у нього — напівпрозоре.
 *
 * window.STD_APPLY(layout) — застосувати (конструктор кличе це наживо в iframe).
 */
(function () {
  'use strict';
  let L = null, role = null, obs = null, applying = false;
  const W = window;

  const css = (id, text) => {
    let s = document.getElementById(id);
    if (!s) { s = document.createElement('style'); s.id = id; document.head.appendChild(s); }
    s.textContent = text || '';
  };
  const hideCss = (sel, hideFor) => {
    const roles = (hideFor || []).filter(r => r !== 'admin');
    if (!roles.length || !sel) return '';
    return roles.map(r => `body.std-role-${r} ${sel}`).join(',\n') + '{display:none!important}\n' +
      `body.std-role-admin ${sel}{opacity:.45!important;outline:1px dashed #f87171!important;outline-offset:2px}\n`;
  };

  function themeCss(t) {
    if (!t) return '';
    const map = { bg: '--bg', surface: '--surface', surface2: '--surface2', border: '--border', accent: '--accent', accent2: '--accent2',
      text: '--text', muted: '--muted', green: '--green', red: '--red', yellow: '--yellow', blue: '--blue', sans: '--sans', mono: '--mono' };
    const v = Object.entries(map).filter(([k]) => t[k]).map(([k, n]) => `${n}:${t[k]}`).join(';');
    let out = v ? `:root{${v}}\n` : '';
    if (+t.radius >= 0 && t.radius !== '' && t.radius != null) out += `.card,.btn,.nav-item,input,select,textarea,.tag-chip,.modal,.gallery-img-box{border-radius:${+t.radius}px!important}\n`;
    if (t.fontSize) out += `body{font-size:${+t.fontSize}px}\n`;
    return out;
  }

  // ── меню ──
  function applyMenu() {
    const nav = document.querySelector('#sidebar nav');
    if (!nav || !L) return;
    const M = (L.std && L.std.menu) || {};
    applying = true;
    // свої сторінки — пункти меню (крім «не показувати в меню»: це, напр., вміст вкладок)
    (L.pages || []).forEach(pg => {
      if (pg.hidden) { ensurePage(pg); return; }
      const pid = 'cp-' + pg.id;
      let it = nav.querySelector(`.nav-item[data-page="${pid}"]`);
      if (!it) {
        it = document.createElement('div');
        it.className = 'nav-item';
        it.dataset.page = pid;
        it.dataset.custom = '1';
        it.onclick = () => {
          document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
          it.classList.add('active');
          if (typeof W.showPage === 'function') W.showPage(pid);
          if (typeof W.closeSidebar === 'function') W.closeSidebar();
        };
        nav.appendChild(it);
      }
      it.innerHTML = `<span class="nav-icon">${esc(pg.icon || '▫')}</span> <span>${esc(pg.title)}</span>${W.UIRT && pg.badge ? W.UIRT.badgeHtml(pg.badge) : ''}`;
      ensurePage(pg);
    });
    nav.querySelectorAll('.nav-item[data-custom]').forEach(it => {
      if (!(L.pages || []).some(pg => !pg.hidden && 'cp-' + pg.id === it.dataset.page)) it.remove();
    });
    // назви, значки, порядок, кому сховати
    const items = [...nav.querySelectorAll('.nav-item')];
    items.forEach((it, i) => {
      const c = M[it.dataset.page] || {};
      if (!it.dataset.origOrder) it.dataset.origOrder = i;
      const ic = it.querySelector('.nav-icon');
      if (c.icon && ic && ic.textContent !== c.icon) ic.textContent = c.icon;
      const lab = it.querySelector('[data-i18n]') || it.querySelectorAll('span')[1];
      if (c.label && lab) { lab.removeAttribute('data-i18n'); if (lab.textContent !== c.label) lab.textContent = c.label; }
      // цифра біля пункту стандартного меню
      if (!it.dataset.custom && W.UIRT) {
        let bd = it.querySelector('.uirt-badge[data-std]');
        if (c.badge && !bd) { it.insertAdjacentHTML('beforeend', W.UIRT.badgeHtml(c.badge).replace('<span ', '<span data-std="1" ')); }
        else if (bd && bd.dataset.badge !== c.badge) { bd.remove(); if (c.badge) it.insertAdjacentHTML('beforeend', W.UIRT.badgeHtml(c.badge).replace('<span ', '<span data-std="1" ')); }
      }
      const pg = it.dataset.custom && (L.pages || []).find(p => 'cp-' + p.id === it.dataset.page);
      const hideFor = c.hideFor || (pg && pg.roles && pg.roles.length ? ['user', 'moderator'].filter(r => !pg.roles.includes(r)) : []);
      const hidden = role !== 'admin' && hideFor.includes(role);
      it.classList.toggle('std-hidden', hidden);
      it.style.opacity = role === 'admin' && hideFor.length ? '.5' : '';
      it.title = role === 'admin' && hideFor.length ? 'Сховано від: ' + hideFor.join(', ') : it.title;
    });
    const ord = it => { const c = M[it.dataset.page]; return c && c.order != null ? +c.order : +it.dataset.origOrder; };
    const sorted = items.slice().sort((a, b) => ord(a) - ord(b));
    if (sorted.some((it, i) => it !== items[i])) sorted.forEach(it => nav.appendChild(it));
    applying = false;
  }

  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ── свої сторінки з блоків ──
  function ensurePage(pg) {
    const host = document.getElementById('page-overview') && document.getElementById('page-overview').parentElement;
    if (!host) return;
    let el = document.getElementById('page-cp-' + pg.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'page';
      el.id = 'page-cp-' + pg.id;
      host.appendChild(el);
    }
  }
  async function renderCustom(pid) {
    const RT = W.UIRT;
    const pg = (L.pages || []).find(p => 'cp-' + p.id === pid);
    const el = document.getElementById('page-' + pid);
    if (!RT || !pg || !el) return;
    await RT.loadAppBlocks(); if (!RT._permsLoaded) { RT._permsLoaded = true; await RT.loadPerms(); }
    RT.injectCss('uirt-base', RT.baseCss);
    el.innerHTML = '<div class="uirt-root uirt-in-std"><div class="uirt-page"></div></div>';
    const page = el.querySelector('.uirt-page');
    let me = W.__stdMe || {};
    const ctx = RT.makeCtx({ user: me, role, pages: L.pages || [], page: pg, layout: L,
      go: id => { const it = document.querySelector(`.nav-item[data-page="cp-${id}"], .nav-item[data-page="${id}"]`); if (it) it.click(); } });
    RT.ctx = ctx;
    pg.blocks.filter(b => RT.canSee(b, role)).forEach(b => { const d = document.createElement('div'); page.appendChild(d); RT.renderBlock(d, b, ctx); });
  }

  // ── правила для кнопок та елементів ──
  function applyRules() {
    const R = (L.std && L.std.rules) || [];
    let out = themeCss(L.std && L.std.theme) + `.nav-item.std-hidden{display:none!important}
      .uirt-in-std{background:transparent!important;min-height:0!important;--u-bg:var(--bg);--u-panel:var(--surface);--u-text:var(--text);--u-muted:var(--muted);--u-accent:var(--accent);--u-border:var(--border);--u-font:var(--sans);--u-radius:10px;--u-gap:14px;--u-tile:180px;--u-fs:14px;--u-max:none}
      .uirt-in-std .uirt-page{padding:0}\n`;
    R.forEach(r => {
      out += hideCss(r.sel, r.hideFor);
      if (r.style && r.sel) out += `${r.sel}{${r.style}}\n`;
    });
    out += (L.css || '');
    css('std-custom-css', out);
    // перейменування — текст на місці (і після кожного перемальовування сторінки)
    R.filter(r => r.text && r.sel).forEach(r => {
      try { document.querySelectorAll(r.sel).forEach(e => { if (e.textContent !== r.text) { e.removeAttribute('data-i18n'); e.textContent = r.text; } }); } catch (e) { /* поганий селектор */ }
    });
    const b = L.std && L.std.brand;
    if (b) document.querySelectorAll('[data-brand]').forEach(e => { if (e.textContent !== b) e.textContent = b; });
  }

  // свої кнопки в шапці стандартного (std.topbar) — ліворуч після назви або праворуч
  function applyTopbar() {
    const RT = W.UIRT, bar = document.querySelector('.topbar');
    if (!RT || !bar) return;
    const items = ((L.std && L.std.topbar) || []).filter(it => role === 'admin' || RT.canSee(it, role));
    const sig = JSON.stringify(items) + role;
    let lw = bar.querySelector('#std-tb-left'), rw2 = bar.querySelector('#std-tb-right');
    if (lw && lw.dataset.sig === sig) return;
    if (!lw) {
      lw = document.createElement('div'); lw.id = 'std-tb-left'; lw.style.cssText = 'display:flex;gap:6px;align-items:center;margin-left:12px;flex-wrap:wrap';
      const t = bar.querySelector('#topbar-title'); t ? t.after(lw) : bar.prepend(lw);
      rw2 = document.createElement('div'); rw2.id = 'std-tb-right'; rw2.style.cssText = 'display:flex;gap:6px;align-items:center';
      const r = bar.querySelector('.topbar-right'); r ? r.prepend(rw2) : bar.appendChild(rw2);
    }
    lw.dataset.sig = sig;
    const ctx = RT.makeCtx({ user: W.__stdMe || {}, role, pages: L.pages || [], page: {}, layout: L,
      go: id => { const it = document.querySelector(`.nav-item[data-page="cp-${id}"], .nav-item[data-page="${id}"]`); if (it) it.click(); } });
    const cls = s => s === 'primary' ? 'btn btn-primary' : s === 'danger' ? 'btn btn-danger' : 'btn btn-ghost';
    const html = side => items.map((it, i) => (it.side || 'right') === side
      ? `<button class="${cls(it.style)}" data-stb="${i}" style="${role === 'admin' && !RT.canSee(it, 'user') ? 'opacity:.5' : ''}">${esc(it.label)}${RT.badgeHtml(it.badge)}</button>` : '').join('');
    lw.innerHTML = html('left');
    rw2.innerHTML = html('right');
    bar.querySelectorAll('[data-stb]').forEach(b => b.onclick = () => { const it = items[+b.dataset.stb]; RT.runAction(it.act, ctx, b, it.confirm); });
    RT.paintBadges && RT.paintBadges();
  }

  function applyAll() {
    if (!L) return;
    document.body.classList.remove('std-role-user', 'std-role-moderator', 'std-role-admin');
    if (role) document.body.classList.add('std-role-' + role);
    applyMenu();
    applyRules();
    applyTopbar();
  }

  W.STD_APPLY = function (layout) {
    L = layout || L || {};
    if (W.i18nAdd && L.i18n) W.i18nAdd(L.i18n);
    applyAll();
    const cur = document.querySelector('.page.active');
    if (cur && cur.id.startsWith('page-cp-')) renderCustom(cur.id.slice(5));
  };

  async function init() {
    L = W.__STD_LAYOUT__ || L || {};
    if (W.i18nAdd && L.i18n) W.i18nAdd(L.i18n);   // свої переклади (назви, кнопки, пункти меню)
    try { const r = await fetch('/api/auth/me', { credentials: 'same-origin' }); W.__stdMe = await r.json(); role = W.__stdMe.role || null; } catch (e) { /* */ }
    // showPage: свої сторінки малюємо самі; заголовок — з налаштувань
    const orig = W.showPage;
    if (typeof orig === 'function' && !orig.__std) {
      const wrapped = function (name) {
        orig(name);
        const t = document.getElementById('topbar-title');
        if (name.startsWith('cp-')) {
          const pg = (L.pages || []).find(p => 'cp-' + p.id === name);
          if (t && pg) t.textContent = pg.title;
          renderCustom(name);
        } else {
          const c = (L.std && L.std.menu || {})[name];
          if (t && c && c.label) t.textContent = c.label;
        }
        applyRules();
      };
      wrapped.__std = true;
      W.showPage = wrapped;
    }
    applyAll();
    if (W.UIRT) { W.UIRT.injectCss('uirt-badge-css', '.uirt-badge{display:inline-block;min-width:18px;padding:0 6px;margin-left:6px;border-radius:99px;background:#ef4444;color:#fff;font-size:10px;font-weight:700;line-height:18px;text-align:center}'); W.UIRT.loadAppBlocks().then(() => W.UIRT.startBadges()); }
    // стандартний інтерфейс домальовує меню (застосунки) і сторінки — підхоплюємо
    obs = new MutationObserver(() => { if (!applying) { clearTimeout(obs._t); obs._t = setTimeout(applyAll, 80); } });
    obs.observe(document.body, { childList: true, subtree: true });
    const start = L.std && L.std.startPage;
    if (start && role) setTimeout(() => {
      const it = document.querySelector(`.nav-item[data-page="${start}"]:not(.std-hidden)`);
      if (it) it.click();
    }, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
