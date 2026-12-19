/* Рушій інтерфейсів, зібраних у конструкторі.
 *
 * Розкладка (layout.json):
 *   { theme:{...}, css:"", js:"", pages:[{ id, title, icon, roles:[], blocks:[
 *       { id, type, cols:1..12, roles:[], hideMobile, cls, style, props:{...} } ]}] }
 *
 * Блок — запис у UIRT.blocks: { label, icon, group, props:[поля], render(el, p, ctx) }.
 * Той самий опис бачить конструктор: звідти й палітра, й панель властивостей.
 * Свій блок можна додати з «Свій JS»:  UIRT.blocks.myblock = {...}
 */
(function () {
  'use strict';
  const RT = window.UIRT = window.UIRT || {};
  RT.version = '1.0';
  const blocks = RT.blocks = RT.blocks || {};
  RT.state = RT.state || { filter: {} };

  const esc = RT.esc = s => String(s ?? '').replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  RT.lang = (document.documentElement.lang || navigator.language || 'uk').slice(0, 2);
  RT.T = v => (v && typeof v === 'object') ? (v[RT.lang] || v.uk || v.en || Object.values(v)[0] || '') : (v ?? '');
  const VIDEO = /\.(mp4|webm|mov|m4v|mkv|avi)$/i;

  RT.api = async function (url, opt = {}) {
    const o = { credentials: 'same-origin', ...opt };
    if (o.body && typeof o.body !== 'string') {
      o.headers = { 'Content-Type': 'application/json', ...(o.headers || {}) };
      o.body = JSON.stringify(o.body);
    }
    const r = await fetch(url, o);
    if (r.status === 401 && RT.onUnauthorized) RT.onUnauthorized();
    let data = null;
    try { data = await r.json(); } catch (e) { /* не JSON */ }
    if (!r.ok && r.status !== 202) throw new Error((data && data.error) || ('HTTP ' + r.status));
    return data;
  };

  // кеш спільних довідників (один запит на всю сторінку)
  const _cache = {};
  RT.cached = (key, fn) => (_cache[key] = _cache[key] || fn().catch(e => { delete _cache[key]; throw e; }));
  RT.artists = () => RT.cached('artists', () => RT.api('/api/artists'));
  RT.tags = () => RT.cached('tags', async () => {
    for (let i = 0; i < 20; i++) {
      const t = await RT.api('/api/tags');
      if (Array.isArray(t)) return t;
      await new Promise(r => setTimeout(r, 3000));  // 202 «ще рахую»
    }
    return [];
  });

  // ── тема ──────────────────────────────────────────────────────────
  RT.themes = {
    dark:   { bg: '#0f1115', panel: '#181b22', text: '#e8e8ec', muted: '#8b90a0', accent: '#7c5cff', border: '#262a35' },
    light:  { bg: '#f4f5f8', panel: '#ffffff', text: '#1b1d24', muted: '#6a7080', accent: '#5b47e0', border: '#e1e3ea' },
    forest: { bg: '#0e1512', panel: '#16211c', text: '#e3efe8', muted: '#86a093', accent: '#3ccf8e', border: '#22332b' },
    warm:   { bg: '#18120e', panel: '#231a14', text: '#f3e9e0', muted: '#a8968a', accent: '#ff8a3d', border: '#36281e' },
    ocean:  { bg: '#0b1220', panel: '#121c2e', text: '#e4ecf8', muted: '#8696b0', accent: '#3fa7ff', border: '#1e2a40' },
  };
  RT.defaultTheme = { ...RT.themes.dark, radius: 12, font: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: 15, gap: 14, maxWidth: 1400, tile: 180 };

  RT.applyTheme = function (el, theme) {
    const t = { ...RT.defaultTheme, ...(theme || {}) };
    const s = el.style;
    s.setProperty('--u-bg', t.bg); s.setProperty('--u-panel', t.panel);
    s.setProperty('--u-text', t.text); s.setProperty('--u-muted', t.muted);
    s.setProperty('--u-accent', t.accent); s.setProperty('--u-border', t.border);
    s.setProperty('--u-radius', (+t.radius || 0) + 'px'); s.setProperty('--u-font', t.font);
    s.setProperty('--u-fs', (+t.fontSize || 15) + 'px'); s.setProperty('--u-gap', (+t.gap || 0) + 'px');
    s.setProperty('--u-max', (+t.maxWidth ? t.maxWidth + 'px' : 'none'));
    s.setProperty('--u-tile', (+t.tile || 180) + 'px');
  };

  RT.baseCss = `
.uirt-root{background:var(--u-bg);color:var(--u-text);font-family:var(--u-font);font-size:var(--u-fs);min-height:100vh;box-sizing:border-box}
.uirt-root *,.uirt-root *::before,.uirt-root *::after{box-sizing:border-box}
.uirt-root a{color:var(--u-accent)}
.uirt-page{max-width:var(--u-max);margin:0 auto;padding:var(--u-gap);display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:var(--u-gap);align-items:start}
.uirt-block{min-width:0}
.uirt-card{background:var(--u-panel);border:1px solid var(--u-border);border-radius:var(--u-radius);padding:14px}
.uirt-muted{color:var(--u-muted)}
.uirt-btn{display:inline-flex;align-items:center;gap:6px;background:var(--u-accent);color:#fff;border:0;border-radius:calc(var(--u-radius)*.7);padding:8px 14px;font:inherit;cursor:pointer;text-decoration:none}
.uirt-btn.ghost{background:transparent;color:var(--u-text);border:1px solid var(--u-border)}
.uirt-btn:hover{filter:brightness(1.1)}
.uirt-input{width:100%;background:var(--u-bg);color:var(--u-text);border:1px solid var(--u-border);border-radius:calc(var(--u-radius)*.7);padding:9px 12px;font:inherit}
.uirt-input:focus{outline:2px solid var(--u-accent);outline-offset:-1px}
.uirt-header{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.uirt-header .t{font-size:1.35em;font-weight:700;margin-right:auto}
.uirt-nav{display:flex;gap:4px;flex-wrap:wrap}
.uirt-nav.v{flex-direction:column}
.uirt-nav a{padding:7px 12px;border-radius:calc(var(--u-radius)*.7);color:var(--u-text);text-decoration:none;opacity:.8}
.uirt-nav a:hover{background:var(--u-border);opacity:1}
.uirt-nav a.on{background:var(--u-accent);color:#fff;opacity:1}
.uirt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--tile,var(--u-tile)),1fr));gap:8px}
.uirt-tile{position:relative;display:block;aspect-ratio:1;border-radius:calc(var(--u-radius)*.7);overflow:hidden;background:var(--u-border);cursor:pointer}
.uirt-tile img{width:100%;height:100%;object-fit:var(--fit,cover);display:block;transition:transform .2s}
.uirt-tile:hover img{transform:scale(1.04)}
.uirt-tile .cap{position:absolute;left:0;right:0;bottom:0;padding:4px 7px;font-size:.78em;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.75));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.uirt-tile .vid{position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);color:#fff;border-radius:6px;padding:1px 6px;font-size:.75em}
.uirt-folder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;aspect-ratio:1;border-radius:calc(var(--u-radius)*.7);background:var(--u-panel);border:1px solid var(--u-border);cursor:pointer;padding:8px;text-align:center;word-break:break-word}
.uirt-folder .i{font-size:2.4em}
.uirt-folder:hover{border-color:var(--u-accent)}
.uirt-more{display:flex;justify-content:center;padding:12px}
.uirt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.uirt-chip{display:inline-flex;align-items:center;gap:6px;background:var(--u-border);border-radius:99px;padding:4px 11px;font-size:.88em;cursor:pointer;border:0;color:var(--u-text);font-family:inherit}
.uirt-chip.on{background:var(--u-accent);color:#fff}
.uirt-chip b{opacity:.6;font-weight:400}
.uirt-list{display:flex;flex-direction:column;gap:2px;max-height:var(--h,none);overflow:auto}
.uirt-list .row{display:flex;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:8px;cursor:pointer}
.uirt-list .row:hover{background:var(--u-border)}
.uirt-list .row.on{background:var(--u-accent);color:#fff}
.uirt-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:var(--u-gap)}
.uirt-stat .v{font-size:1.8em;font-weight:700}
.uirt-stat .l{color:var(--u-muted);font-size:.88em}
.uirt-crumbs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px;align-items:center}
.uirt-crumbs a{cursor:pointer;text-decoration:none}
.uirt-err{color:#ff6b6b;font-size:.9em}
.uirt-viewer{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;color:#fff;font-family:var(--u-font)}
.uirt-viewer .media{max-width:96vw;max-height:88vh;object-fit:contain}
.uirt-viewer .bar{position:absolute;left:0;right:0;bottom:0;display:flex;gap:12px;align-items:center;padding:10px 16px;background:linear-gradient(transparent,rgba(0,0,0,.8));flex-wrap:wrap}
.uirt-viewer .bar a{color:#fff}
.uirt-viewer .nav{position:absolute;top:50%;transform:translateY(-50%);background:rgba(255,255,255,.1);border:0;color:#fff;font-size:28px;width:52px;height:80px;cursor:pointer;border-radius:10px}
.uirt-viewer .nav:hover{background:rgba(255,255,255,.2)}
.uirt-viewer .prev{left:10px}.uirt-viewer .next{right:10px}
.uirt-viewer .x{position:absolute;top:10px;right:14px;background:none;border:0;color:#fff;font-size:30px;cursor:pointer}
.uirt-login{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.uirt-login form{width:min(360px,100%);display:flex;flex-direction:column;gap:10px}
@media (max-width:700px){.uirt-page>.uirt-block{grid-column:1/-1!important}.uirt-block.hide-m{display:none}}
`;

  function injectCss(id, css) {
    let st = document.getElementById(id);
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css || '';
  }
  RT.injectCss = injectCss;

  RT.siteName = () => RT.cached('site', async () => {
    try { const r = await fetch('/manifest.webmanifest'); return (await r.json()).name || 'Archive'; }
    catch (e) { return 'Archive'; }
  });

  RT.canSee = (item, role) => !(item.roles && item.roles.length) || item.roles.includes(role);

  // ── переглядач ─────────────────────────────────────────────────────
  // items: [{gallery:id}] або [{path:'rel/path'}]
  RT.viewer = {
    open(items, idx = 0) {
      this.close();
      const v = document.createElement('div');
      v.className = 'uirt-viewer';
      v.innerHTML = `<button class="x" title="Закрити">×</button><button class="nav prev">‹</button>
        <div class="stage"></div><button class="nav next">›</button><div class="bar"></div>`;
      document.body.appendChild(v);
      this.el = v; this.items = items; this.idx = idx;
      v.querySelector('.x').onclick = () => this.close();
      v.querySelector('.prev').onclick = () => this.step(-1);
      v.querySelector('.next').onclick = () => this.step(1);
      v.addEventListener('click', e => { if (e.target === v) this.close(); });
      this._key = e => {
        if (e.key === 'Escape') this.close();
        else if (e.key === 'ArrowLeft') this.step(-1);
        else if (e.key === 'ArrowRight') this.step(1);
      };
      document.addEventListener('keydown', this._key);
      this.show();
    },
    step(d) {
      if (!this.items) return;
      this.idx = (this.idx + d + this.items.length) % this.items.length;
      this.show();
    },
    async show() {
      const it = this.items[this.idx], v = this.el;
      if (!it || !v) return;
      const stage = v.querySelector('.stage'), bar = v.querySelector('.bar');
      stage.innerHTML = ''; bar.innerHTML = `<span>${this.idx + 1} / ${this.items.length}</span>`;
      if (it.gallery) {
        let m = {};
        try { m = await RT.api('/api/gallery/meta/' + it.gallery); } catch (e) { /* без опису */ }
        if (this.items[this.idx] !== it) return;
        const src = '/api/gallery/stream/' + it.gallery;
        stage.innerHTML = m.is_video ? `<video class="media" src="${src}" controls autoplay loop></video>`
          : `<img class="media" src="${src}" alt="">`;
        const links = (m.source_links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">↗ ${esc(l.label || l.site)}</a>`);
        if (!links.length && m.post_url) links.push(`<a href="${esc(m.post_url)}" target="_blank" rel="noopener">↗ оригінал</a>`);
        bar.innerHTML += ` <button class="uirt-btn ghost" data-fav style="color:#fff;padding:4px 10px">${m.is_favorite ? '★' : '☆'}</button>`
          + (m.artist ? ` <b>${esc(m.artist)}</b>` : '') + ` <span style="opacity:.7">${esc(m.filename || '')}</span> `
          + links.join(' ') + ` <a href="${src}" download style="margin-left:auto">⬇ завантажити</a>`;
        const fb = bar.querySelector('[data-fav]');
        fb.onclick = async () => {
          try {
            const r = await RT.api('/api/download/' + it.gallery + '/favorite', { method: 'POST' });
            fb.textContent = r.is_favorite ? '★' : '☆';
          } catch (e) { fb.title = e.message; }
        };
      } else if (it.path) {
        const src = '/api/catalog/file?path=' + encodeURIComponent(it.path);
        stage.innerHTML = VIDEO.test(it.path) ? `<video class="media" src="${src}" controls autoplay loop></video>`
          : `<img class="media" src="${src}" alt="">`;
        bar.innerHTML += ` <span style="opacity:.8">${esc(it.path)}</span> <a href="${src}" download style="margin-left:auto">⬇ завантажити</a>`;
      }
    },
    close() {
      if (this.el) this.el.remove();
      if (this._key) document.removeEventListener('keydown', this._key);
      this.el = null; this.items = null;
    },
  };

  // ── поля, спільні для всіх блоків (конструктор показує їх першими) ───
  RT.commonProps = [
    { k: 'cols', label: 'Ширина (з 12)', type: 'range', min: 1, max: 12, def: 12 },
    { k: 'roles', label: 'Кому видно', type: 'roles' },
    { k: 'hideMobile', label: 'Ховати на телефоні', type: 'bool' },
    { k: 'card', label: 'Підкладка (картка)', type: 'bool' },
    { k: 'cls', label: 'CSS-клас', type: 'text', hint: 'для свого CSS у вкладці «Код»' },
    { k: 'style', label: 'Свій стиль блоку', type: 'code', hint: 'напр.: padding:24px; background:#222' },
  ];

  // ── блоки ──────────────────────────────────────────────────────────
  const sizeProp = { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 };

  blocks.header = {
    label: 'Шапка', icon: '🏠', group: 'layout',
    props: [
      { k: 'title', label: 'Заголовок (порожньо — назва архіву)', type: 'text' },
      { k: 'logo', label: 'Логотип (адреса картинки)', type: 'text' },
      { k: 'nav', label: 'Меню сторінок', type: 'bool', def: true },
      { k: 'user', label: 'Користувач і «Вийти»', type: 'bool', def: true },
      { k: 'admin', label: 'Посилання адміна на стандартний інтерфейс', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      const title = p.title || await RT.siteName();
      el.innerHTML = `<div class="uirt-header">
        ${p.logo ? `<img src="${esc(p.logo)}" alt="" style="height:36px">` : ''}
        <span class="t">${esc(title)}</span>
        ${p.nav ? `<nav class="uirt-nav">${navLinks(ctx)}</nav>` : ''}
        ${p.admin && ctx.role === 'admin' ? '<a class="uirt-btn ghost" href="/ui/ui-standard" title="Налаштування, застосунки, користувачі — у стандартному інтерфейсі">⚙</a>' : ''}
        ${p.user && ctx.user ? `<span class="uirt-muted">${esc(ctx.user.display_name || ctx.user.email)}</span>
          <button class="uirt-btn ghost" data-act="logout">Вийти</button>` : ''}
      </div>`;
      bindNav(el, ctx);
    },
  };

  function navLinks(ctx) {
    return ctx.pages.filter(pg => !pg.hidden).map(pg =>
      `<a href="#/${esc(pg.id)}" data-page="${esc(pg.id)}" class="${pg.id === ctx.page.id ? 'on' : ''}">${pg.icon ? esc(pg.icon) + ' ' : ''}${esc(pg.title)}</a>`).join('');
  }
  function bindNav(el, ctx) {
    el.querySelectorAll('[data-page]').forEach(a => a.onclick = e => { e.preventDefault(); ctx.go(a.dataset.page); });
    el.querySelectorAll('[data-act=logout]').forEach(b => b.onclick = () => ctx.logout());
  }

  blocks.menu = {
    label: 'Меню', icon: '☰', group: 'layout',
    props: [{ k: 'vertical', label: 'Вертикальне', type: 'bool' }],
    render(el, p, ctx) {
      el.innerHTML = `<nav class="uirt-nav ${p.vertical ? 'v' : ''}">${navLinks(ctx)}</nav>`;
      bindNav(el, ctx);
    },
  };

  blocks.heading = {
    label: 'Заголовок', icon: 'H', group: 'elem',
    props: [
      { k: 'text', label: 'Текст', type: 'text', def: 'Заголовок' },
      { k: 'size', label: 'Розмір', type: 'select', options: [['1', 'Великий'], ['2', 'Середній'], ['3', 'Малий']], def: '2' },
      { k: 'align', label: 'Вирівнювання', type: 'select', options: [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']], def: 'left' },
    ],
    render(el, p) {
      const fs = { 1: '2.2em', 2: '1.6em', 3: '1.2em' }[p.size] || '1.6em';
      el.innerHTML = `<div style="font-size:${fs};font-weight:700;text-align:${esc(p.align)}">${esc(p.text)}</div>`;
    },
  };

  blocks.text = {
    label: 'Текст', icon: '¶', group: 'elem',
    props: [
      { k: 'text', label: 'Текст (**жирний**, *курсив*, [посилання](адреса))', type: 'textarea', def: 'Ваш текст' },
      { k: 'align', label: 'Вирівнювання', type: 'select', options: [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']], def: 'left' },
      { k: 'muted', label: 'Приглушений колір', type: 'bool' },
    ],
    render(el, p) {
      const html = esc(p.text)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>')
        .replace(/\[(.+?)\]\(((?:https?:\/\/|\/|#)[^)\s]*)\)/g, '<a href="$2">$1</a>').replace(/\n/g, '<br>');
      el.innerHTML = `<div class="${p.muted ? 'uirt-muted' : ''}" style="text-align:${esc(p.align)};line-height:1.55">${html}</div>`;
    },
  };

  blocks.button = {
    label: 'Кнопка', icon: '🔘', group: 'elem',
    props: [
      { k: 'label', label: 'Напис', type: 'text', def: 'Кнопка' },
      { k: 'action', label: 'Дія', type: 'select', options: [['page', 'Відкрити сторінку'], ['url', 'Відкрити адресу'], ['filter', 'Скинути фільтри стрічки'], ['logout', 'Вийти']], def: 'page' },
      { k: 'target', label: 'Сторінка (id) або адреса', type: 'text' },
      { k: 'newtab', label: 'Адресу — у новій вкладці', type: 'bool' },
      { k: 'ghost', label: 'Контурна', type: 'bool' },
      { k: 'align', label: 'Вирівнювання', type: 'select', options: [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']], def: 'left' },
    ],
    render(el, p, ctx) {
      el.innerHTML = `<div style="text-align:${esc(p.align)}"><button class="uirt-btn ${p.ghost ? 'ghost' : ''}">${esc(p.label)}</button></div>`;
      el.querySelector('button').onclick = () => {
        if (p.action === 'page') ctx.go(p.target);
        else if (p.action === 'url' && p.target) p.newtab ? window.open(p.target, '_blank', 'noopener') : (location.href = p.target);
        else if (p.action === 'filter') ctx.setFilter({});
        else if (p.action === 'logout') ctx.logout();
      };
    },
  };

  blocks.image = {
    label: 'Картинка', icon: '🖼', group: 'elem',
    props: [
      { k: 'src', label: 'Адреса картинки', type: 'text' },
      { k: 'height', label: 'Висота, px (0 — авто)', type: 'number', def: 0 },
      { k: 'fit', label: 'Вписати', type: 'select', options: [['cover', 'Заповнити'], ['contain', 'Цілком']], def: 'cover' },
      { k: 'link', label: 'Посилання', type: 'text' },
    ],
    render(el, p) {
      if (!p.src) { el.innerHTML = '<div class="uirt-muted">Вкажи адресу картинки</div>'; return; }
      const img = `<img src="${esc(p.src)}" alt="" style="width:100%;display:block;border-radius:var(--u-radius);${+p.height ? `height:${+p.height}px;object-fit:${esc(p.fit)}` : ''}">`;
      el.innerHTML = p.link ? `<a href="${esc(p.link)}">${img}</a>` : img;
    },
  };

  blocks.spacer = {
    label: 'Відступ', icon: '↕', group: 'layout',
    props: [{ k: 'height', label: 'Висота, px', type: 'number', def: 24 }, { k: 'line', label: 'З лінією', type: 'bool' }],
    render(el, p) {
      el.innerHTML = `<div style="height:${+p.height || 0}px;display:flex;align-items:center">${p.line ? '<hr style="width:100%;border:0;border-top:1px solid var(--u-border)">' : ''}</div>`;
    },
  };

  blocks.search = {
    label: 'Пошук за тегом / автором', icon: '🔍', group: 'data',
    props: [
      { k: 'placeholder', label: 'Підказка в полі', type: 'text', def: 'Тег або автор…' },
      { k: 'target', label: 'Після пошуку перейти на сторінку (id, порожньо — лишитись)', type: 'text' },
    ],
    async render(el, p, ctx) {
      const lid = 'uirt-dl-' + Math.random().toString(36).slice(2);
      el.innerHTML = `<form style="display:flex;gap:8px"><input class="uirt-input" list="${lid}" placeholder="${esc(p.placeholder)}">
        <button class="uirt-btn">Знайти</button></form><datalist id="${lid}"></datalist><div class="uirt-err"></div>`;
      const inp = el.querySelector('input'), err = el.querySelector('.uirt-err');
      Promise.all([RT.tags().catch(() => []), RT.artists().catch(() => [])]).then(([tags, arts]) => {
        el.querySelector('datalist').innerHTML =
          arts.slice(0, 500).map(a => `<option value="@${esc(a.artist_name)}">`).join('') +
          tags.slice(0, 2000).map(t => `<option value="${esc(t.name)}">`).join('');
      });
      el.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        err.textContent = '';
        const q = inp.value.trim();
        if (!q) { ctx.setFilter({}); return; }
        const name = q.replace(/^@/, '').toLowerCase();
        const arts = await RT.artists().catch(() => []);
        const a = arts.find(x => (x.artist_name || '').toLowerCase() === name);
        if (a && (q.startsWith('@') || !(await RT.tags()).some(t => t.name.toLowerCase() === name))) {
          ctx.setFilter({ artist_id: a.id, artist: a.artist_name });
        } else {
          const t = (await RT.tags().catch(() => [])).find(x => x.name.toLowerCase() === name);
          if (!t) { err.textContent = 'Не знайдено такого тегу чи автора'; return; }
          ctx.setFilter({ tag_id: t.id, tag: t.name });
        }
        if (p.target) ctx.go(p.target);
      };
    },
  };

  blocks.feed = {
    label: 'Стрічка артів', icon: '🎨', group: 'data',
    props: [
      { k: 'kind', label: 'Що показувати', type: 'select', options: [['all', 'Усе'], ['image', 'Лише картинки'], ['video', 'Лише відео'], ['flash', 'Flash']], def: 'all' },
      { k: 'favorites', label: 'Лише улюблене', type: 'bool' },
      { k: 'artist', label: 'Автор (ім’я; порожньо — всі)', type: 'text' },
      { k: 'tag', label: 'Тег (порожньо — всі)', type: 'text' },
      { k: 'order', label: 'Порядок', type: 'select', options: [['new', 'Нові спершу'], ['old', 'Старі спершу'], ['random', 'Випадково']], def: 'new' },
      { k: 'limit', label: 'Скільки всього (0 — без обмеження)', type: 'number', def: 0 },
      { k: 'pageSize', label: 'Підвантажувати по', type: 'number', def: 60 },
      { k: 'infinite', label: 'Підвантажувати при прокрутці', type: 'bool', def: true },
      sizeProp,
      { k: 'fit', label: 'Плитка', type: 'select', options: [['cover', 'Обрізати до квадрата'], ['contain', 'Цілком']], def: 'cover' },
      { k: 'listen', label: 'Слухати пошук / вибір автора', type: 'bool', def: true },
      { k: 'chips', label: 'Показувати активні фільтри', type: 'bool', def: true },
      { k: 'click', label: 'Клік по плитці', type: 'select', options: [['viewer', 'Відкрити переглядач'], ['none', 'Нічого']], def: 'viewer' },
    ],
    async render(el, p, ctx) {
      el.innerHTML = `<div class="uirt-chips"></div><div class="uirt-grid"></div><div class="uirt-more"></div>`;
      const grid = el.querySelector('.uirt-grid'), more = el.querySelector('.uirt-more'), chips = el.querySelector('.uirt-chips');
      if (+p.tile) grid.style.setProperty('--tile', +p.tile + 'px');
      grid.style.setProperty('--fit', p.fit || 'cover');
      let ids = [], shown = 0, io = null, gen = 0;

      async function load() {
        const my = ++gen;
        grid.innerHTML = ''; more.innerHTML = '<span class="uirt-muted">Завантаження…</span>'; shown = 0;
        const f = p.listen ? (RT.state.filter || {}) : {};
        const qs = new URLSearchParams({ filter: p.kind || 'all' });
        if (p.favorites) qs.set('favorites', '1');
        try {
          let artistId = f.artist_id;
          if (!artistId && p.artist) {
            const a = (await RT.artists()).find(x => (x.artist_name || '').toLowerCase() === p.artist.toLowerCase().replace(/^@/, ''));
            if (!a) throw new Error('Немає автора «' + p.artist + '»');
            artistId = a.id;
          }
          if (artistId) qs.set('artist_id', artistId);
          if (f.pool) qs.set('subfolder', f.pool);
          const tagIds = [];
          if (f.tag_id) tagIds.push(f.tag_id);
          if (p.tag) {
            const t = (await RT.tags()).find(x => x.name.toLowerCase() === p.tag.toLowerCase());
            if (!t) throw new Error('Немає тегу «' + p.tag + '»');
            tagIds.push(t.id);
          }
          tagIds.forEach(t => qs.append('tag_id', t));
          const r = await RT.api('/api/gallery/ids?' + qs);
          if (my !== gen) return;
          ids = (r && r.ids) || [];
          if (p.order === 'old') ids = ids.slice().reverse();
          else if (p.order === 'random') ids = ids.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
          if (+p.limit > 0) ids = ids.slice(0, +p.limit);
        } catch (e) {
          more.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`;
          return;
        }
        drawChips(f);
        if (!ids.length) { more.innerHTML = '<span class="uirt-muted">Нічого не знайдено</span>'; return; }
        showMore();
      }

      function drawChips(f) {
        if (!p.chips || !p.listen) { chips.innerHTML = ''; return; }
        const c = [];
        if (f.artist) c.push(`<button class="uirt-chip on" data-x="1">@${esc(f.artist)} ×</button>`);
        if (f.pool) c.push(`<button class="uirt-chip on" data-x="1">📚 ${esc(f.pool)} ×</button>`);
        if (f.tag) c.push(`<button class="uirt-chip on" data-x="1">${esc(f.tag)} ×</button>`);
        chips.innerHTML = c.join('') + (c.length ? ` <span class="uirt-muted" style="align-self:center">${ids.length}</span>` : '');
        chips.querySelectorAll('[data-x]').forEach(b => b.onclick = () => ctx.setFilter({}));
      }

      function showMore() {
        const n = Math.max(1, +p.pageSize || 60);
        const part = ids.slice(shown, shown + n);
        const frag = document.createDocumentFragment();
        part.forEach((id, i) => {
          const a = document.createElement('a');
          a.className = 'uirt-tile';
          a.innerHTML = `<img loading="lazy" src="/api/gallery/thumb/${id}" alt="">`;
          const idx = shown + i;
          if (p.click !== 'none') a.onclick = () => RT.viewer.open(ids.map(x => ({ gallery: x })), idx);
          frag.appendChild(a);
        });
        grid.appendChild(frag);
        shown += part.length;
        more.innerHTML = shown < ids.length ? `<button class="uirt-btn ghost">Ще (${ids.length - shown})</button>` : '';
        const b = more.querySelector('button');
        if (b) {
          b.onclick = showMore;
          if (p.infinite && 'IntersectionObserver' in window) {
            io && io.disconnect();
            io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); showMore(); } }, { rootMargin: '600px' });
            io.observe(b);
          }
        }
      }

      if (p.listen) ctx.on('filter', load);
      load();
      return () => io && io.disconnect();
    },
  };

  blocks.artists = {
    label: 'Автори', icon: '👤', group: 'data',
    props: [
      { k: 'view', label: 'Вигляд', type: 'select', options: [['list', 'Список'], ['chips', 'Хмаринка'], ['tiles', 'Плитки з артом']], def: 'list' },
      { k: 'sort', label: 'Сортування', type: 'select', options: [['name', 'За іменем'], ['files', 'За кількістю'], ['recent', 'Нещодавно оновлені']], def: 'name' },
      { k: 'limit', label: 'Скільки (0 — всі)', type: 'number', def: 0 },
      { k: 'filter', label: 'Поле пошуку', type: 'bool', def: true },
      { k: 'favOnly', label: 'Лише улюблені автори', type: 'bool' },
      { k: 'count', label: 'Показувати кількість', type: 'bool', def: true },
      { k: 'height', label: 'Висота списку, px (0 — без прокрутки)', type: 'number', def: 600 },
      { k: 'target', label: 'Після вибору перейти на сторінку (id)', type: 'text' },
      sizeProp,
    ],
    async render(el, p, ctx) {
      el.innerHTML = `${p.filter ? '<input class="uirt-input" placeholder="Автор…" style="margin-bottom:8px">' : ''}<div class="body uirt-muted">Завантаження…</div>`;
      const body = el.querySelector('.body');
      let list;
      try { list = await RT.artists(); } catch (e) { body.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      list = list.slice();
      if (p.favOnly) list = list.filter(a => a.is_fav);
      if (p.sort === 'files') list.sort((a, b) => (b.total_files || 0) - (a.total_files || 0));
      else if (p.sort === 'recent') list.sort((a, b) => String(b.last_download || '').localeCompare(String(a.last_download || '')));
      else list.sort((a, b) => String(a.artist_name).localeCompare(String(b.artist_name)));
      if (+p.limit > 0) list = list.slice(0, +p.limit);
      const pick = a => {
        const cur = RT.state.filter || {};
        ctx.setFilter(cur.artist_id === a.id ? {} : { artist_id: a.id, artist: a.artist_name });
        if (p.target) ctx.go(p.target);
      };
      const draw = () => {
        const q = (el.querySelector('input') || {}).value?.toLowerCase() || '';
        const cur = (RT.state.filter || {}).artist_id;
        const items = list.filter(a => !q || String(a.artist_name).toLowerCase().includes(q));
        const n = a => p.count ? `<b>${a.total_files || 0}</b>` : '';
        body.className = 'body';
        if (p.view === 'chips') {
          body.innerHTML = `<div class="uirt-chips">${items.map(a => `<button class="uirt-chip ${a.id === cur ? 'on' : ''}" data-id="${a.id}">${esc(a.artist_name)} ${n(a)}</button>`).join('')}</div>`;
        } else if (p.view === 'tiles') {
          body.innerHTML = `<div class="uirt-grid" ${+p.tile ? `style="--tile:${+p.tile}px"` : ''}>${items.map(a => `<a class="uirt-tile" data-id="${a.id}" data-th="${a.id}"><span class="cap">${esc(a.artist_name)} ${p.count ? '· ' + (a.total_files || 0) : ''}</span></a>`).join('')}</div>`;
          body.querySelectorAll('[data-th]').forEach(t => coverOf(t.dataset.th).then(id => {
            if (id) t.insertAdjacentHTML('afterbegin', `<img loading="lazy" src="/api/gallery/thumb/${id}" alt="">`);
          }));
        } else {
          body.innerHTML = `<div class="uirt-list" ${+p.height ? `style="--h:${+p.height}px"` : ''}>${items.map(a => `<div class="row ${a.id === cur ? 'on' : ''}" data-id="${a.id}"><span>${esc(a.artist_name)}</span>${n(a)}</div>`).join('')}</div>`;
        }
        if (!items.length) body.innerHTML = '<span class="uirt-muted">Немає авторів</span>';
        body.querySelectorAll('[data-id]').forEach(x => x.onclick = () => pick(list.find(a => String(a.id) === x.dataset.id)));
      };
      const inp = el.querySelector('input');
      if (inp) inp.oninput = draw;
      ctx.on('filter', draw);
      draw();
    },
  };

  const _covers = {};
  function coverOf(artistId) {
    return (_covers[artistId] = _covers[artistId] || RT.api('/api/gallery/ids?filter=image&artist_id=' + artistId)
      .then(r => (r && r.ids && r.ids[0]) || null).catch(() => null));
  }

  blocks.tags = {
    label: 'Теги', icon: '🏷', group: 'data',
    props: [
      { k: 'category', label: 'Категорія', type: 'select', options: [['', 'Усі'], ['character', 'Персонажі'], ['species', 'Види'], ['general', 'Загальні'], ['other', 'Інші']], def: '' },
      { k: 'limit', label: 'Скільки найчастіших', type: 'number', def: 40 },
      { k: 'count', label: 'Показувати кількість', type: 'bool', def: true },
      { k: 'target', label: 'Після вибору перейти на сторінку (id)', type: 'text' },
    ],
    async render(el, p, ctx) {
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let tags;
      try { tags = await RT.tags(); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const draw = () => {
        let t = tags.filter(x => !p.category || x.category === p.category).slice();
        t.sort((a, b) => (b.usage_count || 0) - (a.usage_count || 0));
        if (+p.limit > 0) t = t.slice(0, +p.limit);
        const cur = (RT.state.filter || {}).tag_id;
        el.innerHTML = t.length ? `<div class="uirt-chips">${t.map(x => `<button class="uirt-chip ${x.id === cur ? 'on' : ''}" data-id="${x.id}">${esc(x.name)} ${p.count ? `<b>${x.usage_count || 0}</b>` : ''}</button>`).join('')}</div>`
          : '<span class="uirt-muted">Тегів поки немає</span>';
        el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => {
          const x = tags.find(y => String(y.id) === b.dataset.id);
          ctx.setFilter(cur === x.id ? {} : { tag_id: x.id, tag: x.name });
          if (p.target) ctx.go(p.target);
        });
      };
      ctx.on('filter', draw);
      draw();
    },
  };

  blocks.stats = {
    label: 'Лічильники', icon: '📊', group: 'data',
    props: [
      { k: 'total', label: 'Файлів усього', type: 'bool', def: true },
      { k: 'day', label: 'За добу', type: 'bool', def: true },
      { k: 'cards', label: 'Картки застосунків (id через кому; * — усі; порожньо — жодної)', type: 'text', def: '*' },
    ],
    async render(el, p) {
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let s;
      try { s = await RT.cached('stats', () => RT.api('/api/stats')); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      s = s || {};
      const tiles = [];
      if (p.total) tiles.push(['Файлів усього', s.db_total]);
      if (p.day) tiles.push(['За добу', s.db_last24h]);
      const want = String(p.cards || '').split(',').map(x => x.trim()).filter(Boolean);
      (s.cards || []).filter(c => want.includes('*') || want.includes(c.id))
        .forEach(c => tiles.push([RT.T(c.label), c.value]));
      el.innerHTML = `<div class="uirt-stats">${tiles.map(([l, v]) => `<div class="uirt-card uirt-stat"><div class="v">${esc(v ?? '—')}</div><div class="l">${esc(l)}</div></div>`).join('')}</div>`;
    },
  };

  blocks.catalog = {
    label: 'Каталог (теки)', icon: '📁', group: 'data',
    props: [
      { k: 'root', label: 'Коренева тека (порожньо — весь архів)', type: 'text' },
      { k: 'crumbs', label: 'Шлях угорі', type: 'bool', def: true },
      { k: 'names', label: 'Підписи файлів', type: 'bool', def: false },
      sizeProp,
    ],
    render(el, p) {
      const root = String(p.root || '').replace(/^\/+|\/+$/g, '');
      let path = root;
      const go = async to => {
        path = to;
        el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        let r;
        try { r = await RT.api('/api/catalog/list?path=' + encodeURIComponent(path)); }
        catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const files = (r.files || []), folders = (r.folders || []);
        const join = n => (path ? path + '/' : '') + n;
        let crumbs = '';
        if (p.crumbs) {
          const rel = path.slice(root.length).replace(/^\//, '');
          const parts = rel ? rel.split('/') : [];
          let acc = root;
          crumbs = `<div class="uirt-crumbs"><a data-go="${esc(root)}">🏠 ${esc(root || 'Архів')}</a>` +
            parts.map(x => { acc = (acc ? acc + '/' : '') + x; return ` / <a data-go="${esc(acc)}">${esc(x)}</a>`; }).join('') + '</div>';
        }
        el.innerHTML = crumbs + `<div class="uirt-grid" ${+p.tile ? `style="--tile:${+p.tile}px"` : ''}>` +
          (path !== root ? `<div class="uirt-folder" data-go="${esc(path.split('/').slice(0, -1).join('/'))}"><span class="i">⬑</span>Назад</div>` : '') +
          folders.map(f => `<div class="uirt-folder" data-go="${esc(join(f.name))}"><span class="i">📁</span>${esc(f.name)}</div>`).join('') +
          files.map((f, i) => `<a class="uirt-tile" data-i="${i}"><img loading="lazy" src="/api/catalog/thumb?path=${encodeURIComponent(join(f.name))}" alt="">
            ${VIDEO.test(f.name) ? '<span class="vid">▶</span>' : ''}${p.names ? `<span class="cap">${esc(f.name)}</span>` : ''}</a>`).join('') +
          '</div>' + (!files.length && !folders.length ? '<div class="uirt-muted">Тека порожня</div>' : '');
        el.querySelectorAll('[data-go]').forEach(a => a.onclick = () => go(a.dataset.go));
        const items = files.map(f => ({ path: join(f.name) }));
        el.querySelectorAll('[data-i]').forEach(a => a.onclick = () => RT.viewer.open(items, +a.dataset.i));
      };
      go(path);
    },
  };

  blocks.user = {
    label: 'Користувач', icon: '🙂', group: 'elem',
    props: [{ k: 'logout', label: 'Кнопка «Вийти»', type: 'bool', def: true }],
    render(el, p, ctx) {
      const u = ctx.user || {};
      el.innerHTML = `<div style="display:flex;gap:10px;align-items:center"><b>${esc(u.display_name || u.email || '')}</b>
        <span class="uirt-muted">${esc({ admin: 'адмін', moderator: 'модератор', user: 'користувач' }[ctx.role] || '')}</span>
        ${p.logout ? '<button class="uirt-btn ghost" data-act="logout" style="margin-left:auto">Вийти</button>' : ''}</div>`;
      bindNav(el, ctx);
    },
  };

  blocks.html = {
    label: 'Свій HTML / JS', icon: '</>', group: 'elem',
    props: [
      { k: 'html', label: 'HTML', type: 'code', def: '<div>Свій вміст</div>' },
      { k: 'js', label: 'JS (змінні: el — блок, ctx, UIRT)', type: 'code', hint: 'напр.: el.querySelector("div").onclick = () => ctx.go("home")' },
    ],
    render(el, p, ctx) {
      el.innerHTML = p.html || '';
      if (p.js && !ctx.editing) {
        try { new Function('el', 'ctx', 'UIRT', p.js)(el, ctx, RT); }
        catch (e) { el.insertAdjacentHTML('beforeend', `<div class="uirt-err">JS: ${esc(e.message)}</div>`); }
      } else if (p.js) {
        el.insertAdjacentHTML('beforeend', '<div class="uirt-muted" style="font-size:.8em">JS виконується в попередньому перегляді й готовому інтерфейсі</div>');
      }
    },
  };

  blocks.pools = {
    label: 'Пули', icon: '📚', group: 'data',
    props: [
      { k: 'artist', label: 'Лише цього автора (ім’я; порожньо — за вибраним або всі)', type: 'text' },
      { k: 'follow', label: 'Показувати пули вибраного автора', type: 'bool', def: true },
      { k: 'limit', label: 'Скільки (0 — всі)', type: 'number', def: 0 },
      { k: 'height', label: 'Висота списку, px (0 — без прокрутки)', type: 'number', def: 400 },
      { k: 'target', label: 'Після вибору перейти на сторінку (id)', type: 'text' },
    ],
    async render(el, p, ctx) {
      const draw = async () => {
        const f = RT.state.filter || {};
        let artistId = '';
        if (p.artist) {
          const a = (await RT.artists().catch(() => [])).find(x => (x.artist_name || '').toLowerCase() === p.artist.toLowerCase().replace(/^@/, ''));
          if (!a) { el.innerHTML = `<span class="uirt-err">Немає автора «${esc(p.artist)}»</span>`; return; }
          artistId = a.id;
        } else if (p.follow && f.artist_id) artistId = f.artist_id;
        el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        let rows;
        try { rows = await RT.api('/api/pools' + (artistId ? '?artist_id=' + artistId : '')); }
        catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        rows = Array.isArray(rows) ? rows : [];
        if (+p.limit > 0) rows = rows.slice(0, +p.limit);
        el.innerHTML = rows.length ? `<div class="uirt-list" ${+p.height ? `style="--h:${+p.height}px"` : ''}>` + rows.map((r, i) =>
          `<div class="row ${f.pool === r.name && String(f.artist_id) === String(r.artist_id) ? 'on' : ''}" data-i="${i}"><span>📚 ${esc(r.name)}${artistId ? '' : ` <span class="uirt-muted">· ${esc(r.artist_name)}</span>`}</span><b>${r.cnt || 0}</b></div>`).join('') + '</div>'
          : '<span class="uirt-muted">Пулів немає</span>';
        el.querySelectorAll('[data-i]').forEach(x => x.onclick = () => {
          const r = rows[+x.dataset.i];
          const on = f.pool === r.name && String(f.artist_id) === String(r.artist_id);
          ctx.setFilter(on ? { artist_id: r.artist_id, artist: r.artist_name } : { artist_id: r.artist_id, artist: r.artist_name, pool: r.name });
          if (p.target) ctx.go(p.target);
        });
      };
      ctx.on('filter', draw);
      draw();
    },
  };

  blocks.upload = {
    label: 'Завантаження файлів', icon: '⬆', group: 'data',
    props: [
      { k: 'artist', label: 'Автор (порожньо — поле для вводу)', type: 'text' },
      { k: 'askFolder', label: 'Поле «тека / серія»', type: 'bool', def: true },
      { k: 'askTags', label: 'Поле «теги»', type: 'bool', def: true },
      { k: 'text', label: 'Напис у зоні', type: 'text', def: 'Перетягни файли сюди або натисни' },
    ],
    render(el, p, ctx) {
      if (!['admin', 'moderator'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Завантажувати можуть модератори й адмін</span>'; return; }
      el.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px">
        ${p.artist ? '' : '<input class="uirt-input" data-k="artist" placeholder="Автор (порожньо — у корінь архіву)">'}
        ${p.askFolder ? '<input class="uirt-input" data-k="folder" placeholder="Тека / серія (необов’язково)">' : ''}
        ${p.askTags ? '<input class="uirt-input" data-k="tags" placeholder="Теги через кому (необов’язково)">' : ''}
        <label class="uirt-drop" style="border:2px dashed var(--u-border);border-radius:var(--u-radius);padding:28px;text-align:center;cursor:pointer">
          <input type="file" multiple hidden>${esc(p.text)}</label>
        <div class="uirt-log uirt-muted" style="font-size:.9em;max-height:220px;overflow:auto"></div></div>`;
      const drop = el.querySelector('.uirt-drop'), log = el.querySelector('.uirt-log');
      const val = k => (el.querySelector(`[data-k=${k}]`) || {}).value?.trim() || '';
      const send = async files => {
        const artist = p.artist || val('artist');
        let ok = 0;
        for (const f of files) {
          const line = document.createElement('div');
          line.textContent = '⏳ ' + f.name;
          log.prepend(line);
          const fd = new FormData();
          fd.append('file', f);
          if (artist) fd.append('artist_name', artist);
          if (val('folder')) fd.append('folder', val('folder'));
          if (val('tags')) fd.append('tags', val('tags'));
          try {
            const r = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
            line.textContent = '✓ ' + f.name; ok++;
          } catch (e) { line.textContent = '✕ ' + f.name + ' — ' + e.message; line.className = 'uirt-err'; }
        }
        if (ok) { delete _cache.artists; ctx.emit('filter', RT.state.filter || {}); }
      };
      const inp = drop.querySelector('input');
      inp.onchange = () => { send([...inp.files]); inp.value = ''; };
      drop.ondragover = e => { e.preventDefault(); drop.style.borderColor = 'var(--u-accent)'; };
      drop.ondragleave = () => { drop.style.borderColor = ''; };
      drop.ondrop = e => { e.preventDefault(); drop.style.borderColor = ''; send([...e.dataTransfer.files]); };
    },
  };

  // Будь-яка сторінка стандартного інтерфейсу (на перевірку, дублікати, чат,
  // онлайн, журнал, кошик, налаштування, сторінки застосунків…) — вбудована.
  RT.standardPages = [
    ['gallery', 'Арти'], ['catalog', 'Каталог'], ['artists', 'Автори'], ['recent', 'Нещодавні'],
    ['pending', 'На перевірку / дублікати'], ['chat', 'Чат'], ['live', 'Онлайн'], ['runner', 'Запуск'],
    ['overview', 'Огляд'], ['modlog', 'Журнал модераторів'], ['trash', 'Кошик'], ['config', 'Конфіг'],
    ['access-codes', 'Користувачі й доступ'], ['apps', 'Застосунки'],
  ];
  blocks.standard = {
    label: 'Сторінка стандартного інтерфейсу', icon: '🧩', group: 'data',
    props: [
      { k: 'page', label: 'Сторінка', type: 'select', options: RT.standardPages, def: 'pending' },
      { k: 'custom', label: 'Або id сторінки застосунку (напр. app-sourcefind-main)', type: 'text' },
      { k: 'height', label: 'Висота, px (0 — до кінця екрана)', type: 'number', def: 0 },
    ],
    render(el, p, ctx) {
      const page = (p.custom || p.page || 'pending').trim();
      // у конструкторі — нижче, щоб сторінку було видно цілком і її легко обійти
      const h = +p.height ? p.height + 'px' : (ctx.editing ? '420px' : 'calc(100vh - 120px)');
      el.innerHTML = `<iframe src="/ui/ui-standard?embed=${encodeURIComponent(page)}" style="width:100%;height:${h};border:0;border-radius:var(--u-radius);background:var(--u-panel);display:block" loading="lazy"></iframe>`;
      if (ctx.editing) el.insertAdjacentHTML('beforeend', '<div class="uirt-muted" style="font-size:.8em;margin-top:4px">Стандартний інтерфейс має бути увімкнений у «Застосунках».</div>');
    },
  };

  // ── розкладка ──────────────────────────────────────────────────────
  let _seq = 0;
  RT.uid = (pre = 'b') => pre + Date.now().toString(36) + (_seq++).toString(36);

  RT.normalize = function (l) {
    l = (l && typeof l === 'object') ? JSON.parse(JSON.stringify(l)) : {};
    l.theme = { ...RT.defaultTheme, ...(l.theme || {}) };
    l.css = l.css || ''; l.js = l.js || '';
    if (!Array.isArray(l.pages) || !l.pages.length) l.pages = [{ id: 'home', title: 'Головна', blocks: [] }];
    l.pages.forEach((pg, i) => {
      pg.id = pg.id || ('p' + i); pg.title = pg.title || pg.id;
      pg.blocks = (pg.blocks || []).filter(b => b && b.type);
      pg.blocks.forEach(b => { b.id = b.id || RT.uid(); b.props = b.props || {}; b.cols = b.cols || 12; });
    });
    return l;
  };

  RT.defaults = function (type) {
    const d = blocks[type], props = {};
    (d && d.props || []).forEach(f => { if (f.def !== undefined) props[f.k] = f.def; });
    return props;
  };

  RT.blockProps = function (b) {
    const d = blocks[b.type];
    const props = {};
    (d && d.props || []).forEach(f => { if (f.def !== undefined) props[f.k] = f.def; });
    return { ...props, ...(b.props || {}) };
  };

  // Намалювати один блок у el (конструктор теж кличе це)
  RT.renderBlock = function (el, b, ctx) {
    if (el._cleanup) { try { el._cleanup(); } catch (e) { /* */ } el._cleanup = null; }
    const d = blocks[b.type];
    el.innerHTML = '';
    el.className = 'uirt-block' + (b.card ? ' uirt-card' : '') + (b.hideMobile ? ' hide-m' : '') + (b.cls ? ' ' + b.cls : '');
    el.style.cssText = `grid-column:span ${Math.min(12, Math.max(1, +b.cols || 12))};` + (b.style || '');
    el.dataset.bid = b.id;
    if (!d) { el.innerHTML = `<div class="uirt-err">Невідомий блок «${esc(b.type)}»</div>`; return; }
    try {
      const r = d.render(el, RT.blockProps(b), ctx);
      if (r && typeof r.then === 'function') {
        r.then(c => { if (typeof c === 'function') el._cleanup = c; })
          .catch(e => el.insertAdjacentHTML('beforeend', `<div class="uirt-err">${esc(e.message)}</div>`));
      } else if (typeof r === 'function') el._cleanup = r;
    } catch (e) {
      el.innerHTML = `<div class="uirt-err">Блок «${esc(d.label)}» зламався: ${esc(e.message)}</div>`;
    }
  };

  RT.makeCtx = function (opts) {
    const bus = new EventTarget();
    const handlers = [];
    const ctx = {
      user: opts.user, role: opts.role, pages: opts.pages, page: opts.page, editing: !!opts.editing,
      layout: opts.layout, bus,
      go: id => opts.go(id),
      on(ev, fn) { const h = e => fn(e.detail); bus.addEventListener(ev, h); handlers.push([ev, h]); },
      emit(ev, detail) { bus.dispatchEvent(new CustomEvent(ev, { detail })); },
      setFilter(f) { RT.state.filter = f || {}; ctx.emit('filter', RT.state.filter); },
      logout: async () => { try { await RT.api('/api/auth/logout', { method: 'POST' }); } catch (e) { /* */ } location.reload(); },
      viewer: RT.viewer, api: RT.api,
      _off() { handlers.forEach(([ev, h]) => bus.removeEventListener(ev, h)); handlers.length = 0; },
    };
    return ctx;
  };

  RT.renderLogin = async function (root, layout) {
    const name = await RT.siteName();
    root.innerHTML = `<div class="uirt-login"><form class="uirt-card">
      <div style="font-size:1.4em;font-weight:700;margin-bottom:6px">${esc(name)}</div>
      <input class="uirt-input" type="email" name="email" placeholder="Email" required autocomplete="username">
      <input class="uirt-input" type="password" name="password" placeholder="Пароль" required autocomplete="current-password">
      <button class="uirt-btn">Увійти</button><div class="uirt-err"></div></form></div>`;
    const f = root.querySelector('form');
    f.onsubmit = async e => {
      e.preventDefault();
      const err = f.querySelector('.uirt-err');
      err.textContent = '';
      try {
        await RT.api('/api/auth/login', { method: 'POST', body: { email: f.email.value, password: f.password.value } });
        location.reload();
      } catch (x) { err.textContent = x.message; }
    };
  };

  RT.mount = async function (root, layout) {
    layout = RT.normalize(layout);
    root.classList.add('uirt-root');
    RT.applyTheme(root, layout.theme);
    document.body.style.margin = '0';
    document.body.style.background = layout.theme.bg;
    injectCss('uirt-base', RT.baseCss);
    injectCss('uirt-user', layout.css);
    let me = {};
    try { me = await RT.api('/api/auth/me'); } catch (e) { /* */ }
    if (!me || !me.authenticated) { await RT.renderLogin(root, layout); return; }
    RT.onUnauthorized = () => location.reload();
    const role = me.role || (me.is_admin ? 'admin' : 'user');
    const pages = layout.pages.filter(pg => RT.canSee(pg, role));
    if (!pages.length) { root.innerHTML = '<div class="uirt-page"><div class="uirt-block uirt-muted">Для твоєї ролі тут немає сторінок.</div></div>'; return; }
    let ctx = null;
    const route = () => {
      const want = decodeURIComponent((location.hash.match(/^#\/([^?]*)/) || [])[1] || '');
      const page = pages.find(pg => pg.id === want) || pages[0];
      if (ctx) ctx._off();
      root.querySelectorAll('.uirt-block').forEach(b => { if (b._cleanup) try { b._cleanup(); } catch (e) { /* */ } });
      ctx = RT.makeCtx({ user: me, role, pages, page, layout, go: id => { location.hash = '#/' + id; } });
      RT.ctx = ctx;
      root.innerHTML = '';
      const pageEl = document.createElement('div');
      pageEl.className = 'uirt-page';
      pageEl.dataset.page = page.id;
      root.appendChild(pageEl);
      page.blocks.filter(b => RT.canSee(b, role)).forEach(b => {
        const el = document.createElement('div');
        pageEl.appendChild(el);
        RT.renderBlock(el, b, ctx);
      });
      document.title = page.title + ' · ' + (document.title.split(' · ').pop());
      window.scrollTo(0, 0);
    };
    // свій JS — до першого малювання: у ньому можуть бути власні блоки
    if (layout.js) {
      try { new Function('UIRT', 'user', layout.js)(RT, me); }
      catch (e) { console.error('Свій JS інтерфейсу:', e); }
    }
    window.addEventListener('hashchange', route);
    route();
  };
})();
