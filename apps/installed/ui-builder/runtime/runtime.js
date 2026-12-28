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
  // мова — та сама, що в стандартному (localStorage 'lang'); переклад робить /static/i18n.js
  RT.lang = (() => { try { return localStorage.getItem('lang') || 'uk'; } catch (e) { return 'uk'; } })();
  RT.LANGS = { uk: 'Українська', en: 'English', ru: 'Русский' };
  RT.langs = () => Object.keys(RT.LANGS).filter(k => k === 'uk' || !window.I18N_BUNDLE || window.I18N_BUNDLE[k]);
  RT.setLang = l => {
    if (l === 'toggle') { const ls = RT.langs(); l = ls[(ls.indexOf(RT.lang) + 1) % ls.length]; }
    if (!l || l === RT.lang) return;
    try { localStorage.setItem('lang', l); } catch (e) { /* */ }
    location.reload();   // автопереклад не вміє повертати текст назад — як у стандартному
  };
  RT.langSwitch = (cls = 'uirt-btn') => `<span class="uirt-lang" style="display:inline-flex;gap:4px">${RT.langs().map(l =>
    `<button type="button" class="${cls} ${l === RT.lang ? '' : 'ghost'}" data-lang="${l}" data-no-i18n title="${esc(RT.LANGS[l] || l)}" style="padding:4px 10px">${l.toUpperCase()}</button>`).join('')}</span>`;
  RT.bindLang = el => el.querySelectorAll('[data-lang]').forEach(b => b.onclick = e => { e.preventDefault(); RT.setLang(b.dataset.lang); });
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
  const tagsApi = async url => {
    for (let i = 0; i < 20; i++) {
      const t = await RT.api(url);
      if (Array.isArray(t)) return t;
      await new Promise(r => setTimeout(r, 3000));  // 202 «ще рахую»
    }
    return [];
  };
  // увесь список — лише там, де справді треба весь: на великому архіві це мегабайти
  RT.tags = () => RT.cached('tags', () => tagsApi('/api/tags'));
  RT._tagNames = {};     // назви тегів, які вже бачили
  const seenTags = list => { list.forEach(t => { RT._tagNames[t.id] = t.name; }); return list; };
  RT.tagSearch = async (q, limit, offset) => seenTags(await tagsApi(`/api/tags?q=${encodeURIComponent(q || '')}&limit=${limit || 60}&offset=${offset || 0}`));
  RT.tagByName = async n => seenTags(await tagsApi('/api/tags?name=' + encodeURIComponent(n)))[0];

  // Flash: програвач — /static/flash.js (спільний зі стандартним інтерфейсом)
  RT.flash = (box, url) => {
    const go = () => window.playFlash(box, url);
    if (window.playFlash) return go();
    const sc = document.createElement('script');
    sc.src = '/static/flash.js?v=1';
    sc.onload = go;
    document.head.appendChild(sc);
  };

  // ── тема ──────────────────────────────────────────────────────────
  RT.themes = {
    dark:   { bg: '#0f1115', panel: '#181b22', text: '#e8e8ec', muted: '#8b90a0', accent: '#7c5cff', border: '#262a35' },
    light:  { bg: '#f4f5f8', panel: '#ffffff', text: '#1b1d24', muted: '#6a7080', accent: '#5b47e0', border: '#e1e3ea' },
    forest: { bg: '#0e1512', panel: '#16211c', text: '#e3efe8', muted: '#86a093', accent: '#3ccf8e', border: '#22332b' },
    warm:   { bg: '#18120e', panel: '#231a14', text: '#f3e9e0', muted: '#a8968a', accent: '#ff8a3d', border: '#36281e' },
    ocean:  { bg: '#0b1220', panel: '#121c2e', text: '#e4ecf8', muted: '#8696b0', accent: '#3fa7ff', border: '#1e2a40' },
  };
  RT.defaultTheme = { ...RT.themes.dark, radius: 12, font: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: 15, gap: 14, maxWidth: 0, tile: 180 };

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
.uirt-inner-center{text-align:center}
.uirt-inner-center>*{margin-left:auto;margin-right:auto}
.uirt-inner-center .uirt-nav,.uirt-inner-center .uirt-chips,.uirt-inner-center .uirt-header,.uirt-inner-center .uirt-gin[data-flex],.uirt-inner-center [style*="display:flex"]{justify-content:center}
.uirt-inner-center [style*="text-align:left"]{text-align:center!important}
.uirt-inner-center .uirt-header .t{margin-right:0}
.uirt-badge{display:inline-block;min-width:18px;padding:0 6px;margin-left:6px;border-radius:99px;background:#ef4444;color:#fff;font-size:.72em;font-weight:700;line-height:18px;text-align:center;vertical-align:middle}
.uirt-badge:empty{display:none}
.uirt-foldbtn{display:none}
.uirt-tile .nothumb{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:2em;opacity:.5}
.uirt-tile .cap{position:absolute;left:0;right:0;bottom:0;padding:4px 7px;font-size:.78em;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.75));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.uirt-tile .vid{position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);color:#fff;border-radius:6px;padding:1px 6px;font-size:.75em}
.uirt-folder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;aspect-ratio:1;border-radius:calc(var(--u-radius)*.7);background:var(--u-panel);border:1px solid var(--u-border);cursor:pointer;padding:8px;text-align:center;word-break:break-word}
.uirt-folder .i{font-size:2.4em}
.uirt-folder:hover{border-color:var(--u-accent)}
.uirt-more{display:flex;justify-content:center;padding:12px}
.uirt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.uirt-chip{display:inline-flex;align-items:center;gap:6px;background:var(--u-border);border-radius:99px;padding:4px 11px;font-size:.88em;cursor:pointer;border:0;color:var(--u-text);font-family:inherit}
.uirt-chip.on{background:var(--u-accent);color:#fff}
.uirt-chip.t-inc{background:var(--u-accent)!important;color:#fff!important;border-color:var(--u-accent)!important}
.uirt-chip.t-exc{background:#c0392b!important;color:#fff!important;border-color:#c0392b!important;text-decoration:line-through}
.uirt-tagstrip{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:-4px 0 12px}
.uirt-chip b{opacity:.6;font-weight:400}
.uirt-list{display:flex;flex-direction:column;gap:2px;max-height:var(--h,none);overflow:auto}
.uirt-list .row{display:flex;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:8px;cursor:pointer}
.uirt-list .row{text-align:left;align-items:flex-start}
.uirt-list .row>span:first-child{flex:1;min-width:0}
.uirt-list .row>b,.uirt-list .row>span:last-child:not(:first-child){flex:none;white-space:nowrap}
.uirt-list .row:hover{background:var(--u-border)}
.uirt-list .row.on{background:var(--u-accent);color:#fff}
.uirt-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:var(--u-gap)}
.uirt-stat .v{font-size:1.8em;font-weight:700}
.uirt-stat .l{color:var(--u-muted);font-size:.88em}
.uirt-crumbs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px;align-items:center}
.uirt-crumbs a{cursor:pointer;text-decoration:none}
.uirt-err{color:#ff6b6b;font-size:.9em}
.uirt-viewer{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:var(--u-font);overflow:hidden}
.uirt-viewer .stage{position:relative;z-index:1;flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;padding:14px 70px 6px}
.uirt-viewer .bar,.uirt-viewer .nav,.uirt-viewer .x{z-index:2}
.uirt-viewer .media{max-width:100%;max-height:100%;object-fit:contain}
.uirt-viewer .bar{position:relative;width:100%;display:flex;gap:12px;align-items:center;padding:10px 16px;background:linear-gradient(transparent,rgba(0,0,0,.6));flex-wrap:wrap;max-height:46vh;overflow:auto;flex-shrink:0}
.uirt-viewer .bar a{color:#fff}
.uirt-viewer .nav{position:absolute;top:40%;transform:translateY(-50%);background:rgba(255,255,255,.1);border:0;color:#fff;font-size:28px;width:52px;height:80px;cursor:pointer;border-radius:10px}
.uirt-viewer .nav:hover{background:rgba(255,255,255,.2)}
.uirt-viewer .prev{left:10px}.uirt-viewer .next{right:10px}
.uirt-viewer .x{position:absolute;top:10px;right:14px;background:none;border:0;color:#fff;font-size:30px;cursor:pointer}
.uirt-login{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.uirt-login form{width:min(360px,100%);display:flex;flex-direction:column;gap:10px}
@media (max-width:700px){.uirt-burger{display:inline-flex!important;margin-bottom:6px}.uirt-collapsible{display:none!important}.uirt-collapsible.open{display:flex!important;flex-direction:column}
.uirt-header{gap:8px}.uirt-header .t{font-size:1.1em}}
@media (max-width:700px){.uirt-gin>.uirt-block{grid-column:1/-1!important;flex:1 1 100%!important}.uirt-single .st1{padding:8px 44px!important}.uirt-single .nav{width:36px!important;height:60px!important}.uirt-viewer .stage{padding:8px 44px 4px}.uirt-grid{grid-template-columns:repeat(auto-fill,minmax(min(var(--tile,var(--u-tile)),46vw),1fr))}
.uirt-page>.uirt-block{grid-column:1/-1!important}.uirt-block.hide-m{display:none}
.uirt-gin.fold{display:flex!important;flex-flow:row wrap!important;align-items:center!important;justify-content:space-between!important}
.uirt-gin.fold>.uirt-foldbtn{display:inline-flex;margin-left:auto}
.uirt-gin.fold>.uirt-block.keep{flex:1 1 0!important;min-width:0}
.uirt-gin.fold:not(.open)>.uirt-block:not(.keep){display:none!important}
.uirt-gin.fold.open.stick{max-height:calc(100vh - 40px);overflow:auto}}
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

  const AsyncFn = Object.getPrototypeOf(async function () { /* */ }).constructor;
  RT.fmtSize = n => { n = +n || 0; return n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' ГБ' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : n >= 1024 ? Math.round(n / 1024) + ' КБ' : n + ' Б'; };
  RT.fmtDate = v => { try { return new Date(v).toLocaleString([], { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return v || ''; } };
  RT.myCaps = RT.myCaps || [];
  RT.permSettings = RT.permSettings || null;   // у адміна — повні налаштування (щоб «Дивитись як» у редакторі був чесним)
  RT.loadPerms = async () => {
    try { const r = await RT.api('/api/permissions/me'); RT.myCaps = r.caps || []; RT.myRole = r.role; } catch (e) { /* */ }
    if (RT.myRole === 'admin') { try { RT.permSettings = (await RT.api('/api/permissions')).settings; } catch (e) { /* */ } }
  };
  RT.can = (cap, role) => {
    role = role || RT.myRole;
    if (role === 'admin') return true;
    if (RT.permSettings) return (RT.permSettings[cap] || []).includes(role);
    return RT.myCaps.includes(cap);
  };
  RT.canSee = (item, role) => !(item.roles && item.roles.length) || item.roles.includes(role);

  // ── переглядач ─────────────────────────────────────────────────────
  // items: [{gallery:id}] або [{path:'rel/path'}]
  RT.viewer = {
    open(items, idx = 0, hooks = null) {
      this.close();
      this.hooks = hooks;
      const v = document.createElement('div');
      v.className = 'uirt-viewer';
      v.innerHTML = `<div class="bdv" style="position:absolute;inset:-60px;background-size:cover;background-position:center;filter:blur(30px) brightness(.35) saturate(1.1);opacity:0;transition:opacity .35s;pointer-events:none"></div>
        <button class="x" title="Закрити">×</button><button class="nav prev">‹</button>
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
      stage.innerHTML = ""; bar.style.flexDirection = ""; bar.style.alignItems = ""; bar.innerHTML = `<span>${this.idx + 1} / ${this.items.length}</span>`;
      if (it.gallery) {
        let m = {};
        try { m = await RT.api(RT.galUrl(it, 'meta')); } catch (e) { /* без опису */ }
        if (this.items[this.idx] !== it) return;
        const src = RT.galUrl(it, 'stream');
        const bdv = v.querySelector('.bdv'), bsrc = m.is_video ? RT.galUrl(it, 'thumb') : src;
        if (bdv) { bdv.style.opacity = '0'; const bi = new Image(); bi.onload = () => { bdv.style.backgroundImage = `url("${bsrc}")`; bdv.style.opacity = '1'; }; bi.src = bsrc; }
        stage.innerHTML = m.is_video ? `<video class="media" src="${src}" controls autoplay loop></video>`
          : m.file_ext === 'swf' ? '<div class="swf" style="width:min(92vw,1100px);height:72vh"></div>'
          : `<img class="media" src="${src}" alt="">`;
        if (stage.querySelector('.swf')) RT.flash(stage.querySelector('.swf'), src);
        const self = this, ctx0 = RT.ctx || {};
        RT.galInfo(bar, it, m, src, {
          counter: `${this.idx + 1} / ${this.items.length}`,
          refresh: () => self.show(),
          // блок, що відкрив переглядач, може сам вирішити, що робити (напр. стрічка — увійти в пул)
          artist: m2 => { const k = self.hooks; self.close(); if (k && k.artist) k.artist(m2); else if (ctx0.setFilter) ctx0.setFilter({ artist_id: m2.artist_id, artist: m2.artist }); },
          pool: (name, m2) => { const k = self.hooks; self.close(); if (k && k.pool) k.pool(name, { ...m2, id: it.gallery }); else if (ctx0.setFilter) ctx0.setFilter({ artist_id: m2.artist_id, artist: m2.artist, pool: name }); },
          tag: (id, name) => { const k = self.hooks; self.close(); if (k && k.tag) k.tag(id, name); else if (ctx0.setFilter) ctx0.setFilter({ tag_id: id, tag: name }); },
          deleted: () => {
            self.items.splice(self.idx, 1);
            if (ctx0.emit) ctx0.emit('filter', RT.state.filter || {});
            if (!self.items.length) self.close(); else { self.idx = self.idx % self.items.length; self.show(); }
          },
        });
      } else if (it.url) {
        // адреса без розширення (напр. файл з черги) — пробуємо як картинку, не вийшло — як відео
        stage.innerHTML = `<img class="media" src="${esc(it.url)}" alt="">`;
        stage.querySelector('img').onerror = () => { stage.innerHTML = `<video class="media" src="${esc(it.url)}" controls autoplay loop></video>`; };
        bar.innerHTML += (it.post ? ` <a href="${esc(it.post)}" target="_blank" rel="noopener">↗ пост</a>` : '') + ` <a href="${esc(it.url)}" download style="margin-left:auto">⬇ завантажити</a>`;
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

  // Інформація про роботу (переглядач і стрічка «по одній»): ★, автор, пули,
  // теги, дії. h — що робити на кліки: {counter, refresh, artist, pool, tag, deleted}
  const TAG_CAT = { character: ['Персонажі', '#a78bfa'], species: ['Види', '#34d399'], general: ['Загальні', '#60a5fa'], other: ['Інше', '#94a3b8'] };
  RT.galInfo = function (bar, it, m, src, h) {
        const links = (m.source_links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">↗ ${esc(l.label || l.site)}</a>`);
        if (!links.length && m.post_url) links.push(`<a href="${esc(m.post_url)}" target="_blank" rel="noopener">↗ оригінал</a>`);
        const local = !it.ext || it.ext === 'local';
        const ctx = RT.ctx || {}, role = ctx.role || 'user', mod = ['moderator', 'admin'].includes(role);
        const tags = m.tags || [], sugg = m.tag_suggestions || [];
        const pools = (m.pools || []).length ? m.pools : (m.subfolder ? [{ name: m.subfolder, order: m.pool_order, total: m.pool_total }] : []);
        bar.style.flexDirection = 'column'; bar.style.alignItems = 'stretch';
        bar.innerHTML = `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <span>${h.counter || ''}</span>
            ${local ? `<b data-v="fav" style="cursor:pointer;font-size:1.3em" title="Улюблене">${m.is_favorite ? '★' : '☆'}</b>` : ''}
            ${m.artist ? `<a data-v="artist" style="cursor:pointer;color:#fff;text-decoration:underline" title="Усі роботи автора">${esc(m.artist)}</a>` : ''}
            ${local && m.artist_id && RT.hasApp('furry') ? `<b data-v="afav" style="cursor:pointer" title="Улюблений автор">${m.artist_fav ? '💜' : '🤍'}</b>` : ''}
            <span style="opacity:.6;font-size:.85em">${esc(m.filename || '')}${m.width ? ` · ${m.width}×${m.height}` : ''}</span>
            <span style="margin-left:auto;display:flex;gap:10px;align-items:center;flex-wrap:wrap">${links.join(' ')}
              ${local ? '<a data-v="share" style="cursor:pointer" title="Публічне посилання">🔗 поділитися</a>' : ''}
              ${local && mod ? '<a data-v="edit" style="cursor:pointer">✎ правити</a><a data-v="del" style="cursor:pointer;color:#ff8080">🗑 видалити</a>' : ''}
              <a href="${src}" download>⬇ завантажити</a></span></div>
          ${pools.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${pools.map(pl => {
            const o = pl.order || pl.page, tt = pl.total;
            return `<div data-pool="${esc(pl.name || pl)}" title="Відкрити весь пул (P)" style="cursor:pointer;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:6px 12px;min-width:220px">
              <span>${pl.linked ? '🔗' : '📖'}</span><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px">${esc(pl.name || pl)}</b>
              <div style="flex:1;height:4px;background:rgba(255,255,255,.15);border-radius:2px;min-width:50px"><div style="height:100%;border-radius:2px;background:var(--u-accent);width:${tt ? Math.min(100, Math.round(((o || 1) / tt) * 100)) : 0}%"></div></div>
              <span style="font-size:.8em;opacity:.75;white-space:nowrap">стор. ${o || '?'}${tt && (o || 0) <= tt ? ' з ' + tt : ''}</span>
              ${h.poolEdit && local && mod && RT.openPoolEditor && m.artist_id ? `<b data-pe="${esc(pl.name || pl)}" title="Редагувати цей пул" style="cursor:pointer;opacity:.8">✎</b>` : ''}</div>`;
          }).join('')}</div>` : ''}
          ${tags.length || local ? `<div data-v="tgl" style="cursor:pointer;font-size:.85em;opacity:.8;user-select:none">🏷 ${tags.length} тегів <span>${RT._tagsOpen ? '▴' : '▾'}</span></div>
            <div data-v="tags" style="display:${RT._tagsOpen ? 'flex' : 'none'};flex-direction:column;gap:8px;max-height:34vh;overflow:auto">
            ${['character', 'species', 'general', 'other'].map(cat => {
              const xs = tags.filter(t => (TAG_CAT[t.category] ? t.category : 'other') === cat);
              return xs.length ? `<div style="text-align:center"><div style="font-size:.68em;letter-spacing:.08em;text-transform:uppercase;color:${TAG_CAT[cat][1]};margin-bottom:4px">${TAG_CAT[cat][0]}</div>
                <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">${xs.map(t => `<span class="uirt-chip ${h.tagState ? ({ inc: 't-inc', exc: 't-exc' }[h.tagState(t.id)] || '') : ''}" data-tag="${t.id}" data-tn="${esc(t.name)}" title="${h.tagState ? 'Клік: шукати з тегом → без тегу → прибрати' : 'Показати з цим тегом'}" style="background:rgba(255,255,255,.1);color:#fff;font-size:.78em;border:1px solid ${TAG_CAT[cat][1]}55">${esc(t.name)}${local && mod ? ` <b data-rm="${t.id}" style="cursor:pointer;opacity:.7">×</b>` : ''}</span>`).join('')}</div></div>` : '';
            }).join('')}
            <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center;align-items:center">
            ${sugg.map(sg => `<span class="uirt-chip" style="background:#fff1;color:#fffa;font-size:.78em;border:1px dashed #fff5">${sg.action === 'remove' ? '−' : '+'} ${esc(sg.tag_name)} (чекає)</span>`).join('')}
            ${local ? `<form data-v="addtag" style="display:inline-flex;gap:4px"><input class="uirt-input" placeholder="${mod ? '+ тег' : '+ запропонувати тег'}" style="width:150px;padding:3px 8px;font-size:.8em;background:#0006;color:#fff;border-color:#fff3"></form>` : ''}</div></div>` : ''}`;
        const tgl = bar.querySelector('[data-v="tgl"]');
        if (tgl) tgl.onclick = () => { RT._tagsOpen = !RT._tagsOpen; bar.querySelector('[data-v="tags"]').style.display = RT._tagsOpen ? 'flex' : 'none'; tgl.querySelector('span').textContent = RT._tagsOpen ? '▴' : '▾'; };
        const on = (k, fn) => { const x = bar.querySelector(`[data-v="${k}"]`); if (x) x.onclick = fn; };
        const refresh = h.refresh;
        on('fav', async () => { try { const r = await RT.api('/api/download/' + it.gallery + '/favorite', { method: 'POST' }); bar.querySelector('[data-v="fav"]').textContent = r.is_favorite ? '★' : '☆'; } catch (e) { RT.toast(e.message, true); } });
        on('afav', async () => { try { const r = await RT.api(`/api/artists/${m.artist_id}/favorite`, { method: 'POST' }); bar.querySelector('[data-v="afav"]').textContent = (r.fav ?? !m.artist_fav) ? '💜' : '🤍'; m.artist_fav = r.fav; delete _cache.artists; } catch (e) { RT.toast(e.message, true); } });
        on('artist', () => { if (m.artist_id) h.artist(m); });
        bar.querySelectorAll('[data-pool]').forEach(a => a.onclick = e => { if (e.target.closest('[data-pe]')) return; h.pool(a.dataset.pool, m); });
        bar.querySelectorAll('[data-pe]').forEach(x => x.onclick = e => { e.stopPropagation(); RT.openPoolEditor({ artistId: m.artist_id, pool: x.dataset.pe, lockArtist: true, onClose: refresh }); });
        bar.querySelectorAll('[data-tag]').forEach(c => c.onclick = e => {
          if (e.target.dataset.rm) return;
          h.tag(+c.dataset.tag, c.dataset.tn);
          if (h.tagState) { const st = h.tagState(+c.dataset.tag); c.classList.toggle('t-inc', st === 'inc'); c.classList.toggle('t-exc', st === 'exc'); }
        });
        bar.querySelectorAll('[data-rm]').forEach(x => x.onclick = async () => {
          try { await RT.api(`/api/download/${it.gallery}/tags/${x.dataset.rm}`, { method: 'DELETE' }); delete _cache.tags; refresh(); } catch (e) { RT.toast(e.message, true); }
        });
        const fm = bar.querySelector('[data-v="addtag"]');
        if (fm) fm.onsubmit = async e => {
          e.preventDefault();
          const name = fm.querySelector('input').value.trim();
          if (!name) return;
          try { const r = await RT.api(`/api/download/${it.gallery}/tags/add`, { method: 'POST', body: { name } }); RT.toast(r.suggested ? '✓ Запропоновано — модератор вирішить' : '✓ Тег додано'); delete _cache.tags; refresh(); }
          catch (x) { RT.toast(x.message, true); }
        };
        on('share', async () => {
          try {
            const r = await RT.api('/api/shares', { method: 'POST', body: { file_id: it.gallery } });
            try { await navigator.clipboard.writeText(r.url); RT.toast('🔗 Посилання скопійовано'); } catch (e) { prompt('Публічне посилання:', r.url); }
          } catch (e) { RT.toast(e.message, true); }
        });
        on('edit', async () => {
          const artist = prompt('Автор:', m.artist || ''); if (artist === null) return;
          const source = prompt('Джерело (e621, inkbunny, …):', m.source || ''); if (source === null) return;
          const post_url = prompt('Посилання на пост:', m.post_url || ''); if (post_url === null) return;
          try { await RT.api(`/api/download/${it.gallery}/meta`, { method: 'POST', body: { artist_name: artist, source, post_url } }); delete _cache.artists; RT.toast('✓ Збережено'); refresh(); }
          catch (e) { RT.toast(e.message, true); }
        });
        on('del', async () => {
          if (!confirm(`Видалити «${m.filename}»? Файл піде в кошик.`)) return;
          try {
            await RT.api('/api/download/' + it.gallery, { method: 'DELETE' });
            RT.toast('🗑 У кошику');
            h.deleted();
          } catch (e) { RT.toast(e.message, true); }
        });
  };

  // ── поля, спільні для всіх блоків (конструктор показує їх першими) ───
  RT.commonProps = [
    { k: 'cols', label: 'Ширина (з 12)', type: 'range', min: 1, max: 12, def: 12 },
    { k: 'place', label: 'Де стоїть', type: 'select', options: [['', 'Як іде (зліва направо)'], ['center', 'По центру екрана'], ['right', 'Праворуч']], def: '' },
    { k: 'inner', label: 'Вміст усередині — по центру', type: 'bool' },
    { k: 'maxw', label: 'Макс. ширина, px (0 — без обмеження)', type: 'number', def: 0 },
    { k: 'roles', label: 'Кому видно', type: 'roles' },
    { k: 'hideMobile', label: 'Ховати на телефоні', type: 'bool' },
    { k: 'card', label: 'Підкладка (картка)', type: 'bool' },
    { k: 'uid', label: 'Свій ID блоку', type: 'text', hint: 'дай ID — і цей самий блок можна поставити на інші сторінки блоком «🔗 Блок за ID». Міняєш оригінал — міняється всюди' },
    { k: 'cls', label: 'CSS-клас', type: 'text', hint: 'для свого CSS у вкладці «Код»' },
    { k: 'style', label: 'Свій стиль блоку', type: 'code', hint: 'напр.: padding:24px; background:#222' },
  ];

  // ── блоки ──────────────────────────────────────────────────────────
  const sizeProp = { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 };

  // ── дії (що вміють кнопки) ─────────────────────────────────────
  // Дія — запис у UIRT.actions: { label, icon, group, roles, params:[поля], run(args, ctx) }.
  // run повертає текст (покажеться внизу) або нічого. Застосунки додають свої
  // дії так само, як блоки (у своєму ui/blocks.js). Значення параметра «?» —
  // спитати людину при натисканні.
  const actions = RT.actions = RT.actions || {};

  RT.toast = function (msg, err) {
    if (!msg) return;
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = `position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100000;max-width:90vw;
      background:${err ? '#c0392b' : 'var(--u-accent, #7c5cff)'};color:#fff;padding:10px 16px;border-radius:10px;
      font:14px var(--u-font, system-ui);box-shadow:0 8px 30px #0008`;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), err ? 6000 : 3500);
  };

  // «?» у параметрі — спитати при натисканні
  function askArgs(def, args) {
    const out = { ...(args || {}) };
    for (const f of def.params || []) {
      if (out[f.k] === '?') {
        const v = prompt(f.label + ':', '');
        if (v === null) return null;
        out[f.k] = v;
      }
      if (out[f.k] === undefined && f.def !== undefined) out[f.k] = f.def;
    }
    return out;
  }

  RT.runAction = async function (act, ctx, btn, confirmText) {
    if (!act || !act.id) return;
    const def = actions[act.id];
    if (!def) { RT.toast(`Дія «${act.id}» недоступна — її застосунок вимкнений`, true); return; }
    if (def.roles && !def.roles.includes(ctx.role)) { RT.toast('Ця дія не для твоєї ролі', true); return; }
    if (ctx.editing) { RT.toast(`У готовому інтерфейсі тут виконається: ${def.label}`); return; }
    if (confirmText && !confirm(confirmText)) return;
    const args = askArgs(def, act.args);
    if (!args) return;
    const old = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳ ' + old; }
    try { RT.toast(await def.run(args, ctx)); }
    catch (e) { RT.toast(e.message, true); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
  };

  const ADMIN = ['admin'], MODS = ['moderator', 'admin'];
  Object.assign(actions, {
    'page.go': { label: 'Відкрити сторінку', icon: '📄', group: 'Перехід', params: [{ k: 'page', label: 'id сторінки', type: 'page' }],
      run: (a, ctx) => { ctx.go(a.page); } },
    'url.open': { label: 'Відкрити адресу', icon: '🔗', group: 'Перехід', params: [{ k: 'url', label: 'Адреса', type: 'text' }, { k: 'newtab', label: 'У новій вкладці', type: 'bool' }],
      run: a => { a.newtab ? window.open(a.url, '_blank', 'noopener') : (location.href = a.url); } },
    'ui.standard': { label: 'Відкрити стандартний інтерфейс', icon: '⚙', group: 'Перехід', roles: ADMIN, params: [],
      run: () => { window.open('/ui/ui-standard', '_blank'); } },
    'ui.select': { label: 'Вибір інтерфейсу', icon: '🖥', group: 'Перехід', roles: ADMIN, params: [], run: () => { location.href = '/ui-select'; } },
    'ui.reload': { label: 'Оновити сторінку', icon: '⟳', group: 'Перехід', params: [], run: () => { location.reload(); } },
    'filter.set': { label: 'Показати в стрічці (фільтр)', icon: '🔍', group: 'Стрічка',
      params: [{ k: 'artist', label: 'Автор (ім’я)', type: 'text' }, { k: 'tag', label: 'Тег', type: 'text' }, { k: 'pool', label: 'Пул (назва)', type: 'text' },
        { k: 'page', label: 'Потім відкрити сторінку (id)', type: 'page' }],
      async run(a, ctx) {
        const f = {};
        if (a.artist) {
          const x = (await RT.artists().catch(() => [])).find(y => (y.artist_name || '').toLowerCase() === a.artist.toLowerCase().replace(/^@/, ''));
          if (!x) throw new Error('Немає автора «' + a.artist + '»');
          f.artist_id = x.id; f.artist = x.artist_name;
        }
        if (a.tag) {
          const t = await RT.tagByName(a.tag).catch(() => null);
          if (!t) throw new Error('Немає тегу «' + a.tag + '»');
          f.tag_id = t.id; f.tag = t.name;
        }
        if (a.pool) f.pool = a.pool;
        ctx.setFilter(f);
        if (a.page) ctx.go(a.page);
      } },
    'filter.reset': { label: 'Скинути фільтри стрічки', icon: '✕', group: 'Стрічка', params: [], run: (a, ctx) => { ctx.setFilter({}); } },
    'viewer.random': { label: 'Випадковий арт', icon: '🎲', group: 'Стрічка',
      params: [{ k: 'kind', label: 'Що', type: 'select', options: [['image', 'Картинка'], ['video', 'Відео'], ['all', 'Будь-що']], def: 'image' }, { k: 'fav', label: 'З улюбленого', type: 'bool' }],
      async run(a) {
        const r = await RT.api(`/api/gallery/ids?filter=${a.kind || 'image'}${a.fav ? '&favorites=1' : ''}`);
        const ids = (r && r.ids) || [];
        if (!ids.length) return 'Нічого немає';
        const list = ids.map(id => ({ gallery: id }));
        RT.viewer.open(list, Math.floor(Math.random() * list.length));
      } },
    'lang.set': { label: 'Змінити мову', icon: '🌐', group: 'Обліковий запис',
      params: [{ k: 'lang', label: 'Мова', type: 'select', options: [['toggle', 'Наступна (перемикати)'], ['uk', 'Українська'], ['en', 'English'], ['ru', 'Русский']], def: 'toggle' }],
      run: a => RT.setLang(a.lang || 'toggle') },
    'auth.logout': { label: 'Вийти', icon: '🚪', group: 'Обліковий запис', params: [], run: (a, ctx) => ctx.logout() },
    'auth.password': { label: 'Змінити свій пароль', icon: '🔑', group: 'Обліковий запис', params: [],
      async run() {
        const old_password = prompt('Поточний пароль:'); if (!old_password) return;
        const new_password = prompt('Новий пароль (мінімум 8 символів):'); if (!new_password) return;
        if (prompt('Ще раз новий пароль:') !== new_password) throw new Error('Паролі не збігаються');
        await RT.api('/api/auth/change-password', { method: 'POST', body: { old_password, new_password } });
        return '✓ Пароль змінено';
      } },
    'tag.create': { label: 'Створити тег', icon: '🏷', group: 'Архів', roles: MODS,
      params: [{ k: 'name', label: 'Назва тегу («?» — спитати)', type: 'text', def: '?' },
        { k: 'category', label: 'Категорія', type: 'select', options: [['other', 'Інше'], ['general', 'Загальний'], ['character', 'Персонаж'], ['species', 'Вид']], def: 'other' }],
      async run(a) { await RT.api('/api/tags', { method: 'POST', body: { name: a.name, category: a.category } }); delete _cache.tags; return `✓ Тег «${a.name}» створено`; } },
    'trash.empty': { label: 'Очистити кошик', icon: '🗑', group: 'Архів', roles: ADMIN, params: [],
      async run() { await RT.api('/api/trash/empty', { method: 'POST' }); return '✓ Кошик очищено'; } },
    'jobs.cancelAll': { label: 'Скасувати всі задачі в черзі', icon: '⊘', group: 'Архів', roles: MODS, params: [],
      async run() {
        const rows = await RT.api('/api/jobs?limit=200');
        const q = (rows || []).filter(j => j.status === 'pending');
        for (const j of q) await RT.api(`/api/jobs/${j.id}/cancel`, { method: 'POST' }).catch(() => {});
        return `✓ Скасовано: ${q.length}`;
      } },
    'notify.enable': { label: 'Увімкнути сповіщення браузера', icon: '🔔', group: 'Обліковий запис', params: [],
      async run() { if (!('Notification' in window)) throw new Error('Браузер не вміє сповіщення'); const r = await Notification.requestPermission(); return r === 'granted' ? '✓ Сповіщення увімкнено' : 'Браузер не дозволив сповіщення'; } },
    'api.call': { label: 'Свій запит до API', icon: '⚡', group: 'Для досвідчених', roles: ADMIN,
      params: [{ k: 'method', label: 'Метод', type: 'select', options: [['POST', 'POST'], ['GET', 'GET'], ['DELETE', 'DELETE']], def: 'POST' },
        { k: 'url', label: 'Адреса (напр. /api/duplicate-scan/global)', type: 'text' }, { k: 'body', label: 'Тіло JSON (необов’язково)', type: 'code' }],
      async run(a) {
        let body;
        if (a.body && a.method !== 'GET') { try { body = JSON.parse(a.body); } catch (e) { throw new Error('Тіло — не JSON: ' + e.message); } }
        const r = await RT.api(a.url, { method: a.method || 'POST', ...(body ? { body } : {}) });
        return '✓ ' + (r && (r.message || r.note) ? (r.message || r.note) : 'Готово');
      } },
    'js.run': { label: 'Свій JavaScript', icon: '</>', group: 'Для досвідчених', params: [{ k: 'code', label: 'Код (змінні: ctx, UIRT)', type: 'code' }],
      run: (a, ctx) => new AsyncFn('ctx', 'UIRT', a.code || '')(ctx, RT) },
  });

  RT.actionGroups = () => {
    const g = {};
    Object.entries(actions).forEach(([id, d]) => (g[d.appName || d.group || 'Інше'] = g[d.appName || d.group || 'Інше'] || []).push([id, d]));
    return g;
  };

  blocks.buttons = {
    label: 'Кнопки / меню', icon: '🎛', group: 'elem',
    props: [
      { k: 'items', label: 'Кнопки', type: 'items', fields: [
        { k: 'label', label: 'Напис', type: 'text', def: 'Кнопка' },
        { k: 'act', label: 'Що робить', type: 'action' },
        { k: 'style', label: 'Вигляд', type: 'select', options: [['primary', 'Залита'], ['ghost', 'Контурна'], ['danger', 'Червона'], ['link', 'Як посилання']], def: 'primary' },
        { k: 'confirm', label: 'Спитати перед виконанням (текст; порожньо — ні)', type: 'text' },
        { k: 'badge', label: 'Цифра на кнопці', type: 'counter' },
        { k: 'roles', label: 'Кому видно', type: 'roles' },
      ], def: [{ label: '📄 Головна', act: { id: 'page.go', args: { page: '' } }, style: 'primary' }] },
      { k: 'layout', label: 'Розкладка', type: 'select', options: [['row', 'В ряд'], ['column', 'Стовпчиком'], ['menu', 'Випадне меню (одна кнопка)'], ['select', 'Випадний список']], def: 'row' },
      { k: 'menuLabel', label: 'Напис меню / списку', type: 'text', def: '☰ Дії' },
      { k: 'align', label: 'Вирівнювання', type: 'select', options: [['flex-start', 'Ліворуч'], ['center', 'По центру'], ['flex-end', 'Праворуч'], ['stretch', 'На всю ширину']], def: 'flex-start' },
    ],
    render(el, p, ctx) {
      const items = (p.items || []).filter(it => RT.canSee(it, ctx.role) && (!it.act || !actions[it.act.id] || !actions[it.act.id].roles || actions[it.act.id].roles.includes(ctx.role)));
      const cls = s => s === 'ghost' ? 'uirt-btn ghost' : s === 'danger' ? 'uirt-btn" style="background:#c0392b' : s === 'link' ? 'uirt-btn ghost" style="border:0;text-decoration:underline' : 'uirt-btn';
      const st = p.align === 'stretch' ? 'flex:1;justify-content:center' : '';
      if (!items.length) { el.innerHTML = ctx.editing ? '<span class="uirt-muted">Додай кнопки в налаштуваннях блоку</span>' : ''; return; }
      if (p.layout === 'select') {
        el.innerHTML = `<select class="uirt-input" style="width:auto;max-width:100%"><option value="">${esc(p.menuLabel || '☰ Дії')}</option>${items.map((it, i) => `<option value="${i}">${esc(it.label)}</option>`).join('')}</select>`;
        const s = el.querySelector('select');
        s.onchange = () => { const it = items[+s.value]; s.value = ''; if (it) RT.runAction(it.act, ctx, null, it.confirm); };
        return;
      }
      if (p.layout === 'menu') {
        el.innerHTML = `<div style="position:relative;display:flex;justify-content:${p.align === 'stretch' ? 'stretch' : p.align}"><button class="uirt-btn" data-m style="${st}">${esc(p.menuLabel || '☰ Дії')} ▾</button>
          <div class="uirt-card" data-list style="display:none;position:absolute;top:100%;z-index:60;margin-top:4px;padding:6px;min-width:220px;box-shadow:0 10px 30px #0008">
          ${items.map((it, i) => `<div class="uirt-list"><div class="row" data-i="${i}"><span>${esc(it.label)}</span>${RT.badgeHtml(it.badge)}</div></div>`).join('')}</div></div>`;
        const m = el.querySelector('[data-m]'), list = el.querySelector('[data-list]');
        m.onclick = e => { e.stopPropagation(); list.style.display = list.style.display === 'none' ? '' : 'none'; };
        document.addEventListener('click', () => { list.style.display = 'none'; });
        list.querySelectorAll('[data-i]').forEach(r => r.onclick = () => { list.style.display = 'none'; const it = items[+r.dataset.i]; RT.runAction(it.act, ctx, m, it.confirm); });
        return;
      }
      el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;flex-direction:${p.layout === 'column' ? 'column' : 'row'};justify-content:${p.align === 'stretch' ? 'stretch' : p.align};align-items:${p.layout === 'column' ? (p.align === 'stretch' ? 'stretch' : p.align) : 'center'}">
        ${items.map((it, i) => `<button class="${cls(it.style)}" data-i="${i}" ${st ? `style="${st}"` : ''}>${esc(it.label)}${RT.badgeHtml(it.badge)}</button>`).join('')}</div>`;
      el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const it = items[+b.dataset.i]; RT.runAction(it.act, ctx, b, it.confirm); });
    },
  };

  // ── лічильники-індикатори (цифра на кнопці, пункті меню, вкладці) ──
  // RT.counters[id] = { label, app, get: async () => число }. Застосунки додають свої.
  RT.counters = RT.counters || {};
  Object.assign(RT.counters, {
    chat: { label: 'Чат: непрочитані', app: 'chat', src: 'GET /api/chat/unread-count → count', get: async () => ((await RT.api('/api/chat/unread-count')) || {}).count || 0 },
    pending: { label: 'На перевірку: файли', app: 'duplicates', src: 'GET /api/pending?limit=1 → total', get: async () => ((await RT.api('/api/pending?limit=1')) || {}).total || 0 },
    dups: { label: 'Дублікати в архіві', app: 'duplicates', src: 'GET /api/duplicate-scan → кількість у списку', get: async () => { const r = await RT.api('/api/duplicate-scan'); return (Array.isArray(r) ? r : (r.items || [])).length; } },
    tagsugg: { label: 'Запропоновані теги', src: 'GET /api/tag-suggestions → items, кількість', get: async () => ((await RT.api('/api/tag-suggestions')).items || []).length },
    sources: { label: 'Джерела на підтвердження', app: 'sourcefind', src: 'GET /api/apps/sourcefind/review → кількість у списку', get: async () => (await RT.api('/api/apps/sourcefind/review')).length },
    reviewAll: { label: 'Усе «на перевірку» разом', src: 'сума pending + dups + tagsugg + sources', get: async () => {
      const ks = ['pending', 'dups', 'tagsugg', 'sources'].filter(k => !RT.counters[k].app || RT.hasApp(RT.counters[k].app));
      return (await Promise.all(ks.map(k => RT.counters[k].get().catch(() => 0)))).reduce((a, b) => a + b, 0);
    } },
    jobs: { label: 'Фонові задачі, що йдуть', src: 'GET /api/jobs?limit=50 → status = running або pending', get: async () => (await RT.api('/api/jobs?limit=50')).filter(j => ['running', 'pending'].includes(j.status)).length },
    pwreq: { label: 'Запити на скидання пароля', src: 'GET /api/password-requests → кількість у списку', get: async () => (await RT.api('/api/password-requests')).length },
  });
  // Свій лічильник: ключ «api:<адреса>#<що взяти>», напр. «api:/api/pending?limit=1#total».
  //   порожньо   — саме число; список → його довжина; об'єкт → count / total / items
  //   a.b.c      — поле за шляхом (якщо там список — його довжина)
  //   поле=знач  — скільки записів у списку мають таке значення (кілька: a|b), напр. status=running|pending
  //   шлях:поле=знач — те саме для списку всередині, напр. items:status=new
  //   sum:поле   — сума поля по списку (sum:items.cnt — у списку items)
  RT.parseApiCounter = key => {
    const m = /^api:([^#]*)(?:#(.*))?$/.exec(key || '');
    return m ? { path: m[1].trim(), field: (m[2] || '').trim() } : null;
  };
  const dig = (o, path) => path.split('.').filter(Boolean).reduce((a, k) => (a == null ? a : a[k]), o);
  const toNum = v => {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' && v.trim() !== '' && !isNaN(+v)) return +v;
    if (Array.isArray(v)) return v.length;
    if (v && typeof v === 'object') {
      for (const k of ['count', 'total', 'unread', 'length']) if (typeof v[k] === 'number') return v[k];
      if (Array.isArray(v.items)) return v.items.length;
      return Object.keys(v).length;
    }
    return 0;
  };
  RT.apiCounterValue = (data, field) => {
    field = field || '';
    let m = /^sum:(.+)$/.exec(field);
    if (m) {
      const parts = m[1].split('.'), last = parts.pop();
      const list = parts.length ? dig(data, parts.join('.')) : data;
      return (Array.isArray(list) ? list : []).reduce((a, x) => a + (+dig(x, last) || 0), 0);
    }
    m = /^(?:([^:=]+):)?([^=]+)=(.*)$/.exec(field);
    if (m) {
      const list = m[1] ? dig(data, m[1].trim()) : (Array.isArray(data) ? data : (data && data.items));
      const vals = m[3].split('|').map(x => x.trim());
      return (Array.isArray(list) ? list : []).filter(x => vals.includes(String(dig(x, m[2].trim())))).length;
    }
    return toNum(field ? dig(data, field) : data);
  };
  RT.counterGet = async key => {
    const a = RT.parseApiCounter(key);
    if (a) { if (!a.path.startsWith('/')) return 0; return RT.apiCounterValue(await RT.api(a.path), a.field); }
    const c = RT.counters[key];
    if (!c || (c.app && !RT.hasApp(c.app))) return 0;
    return c.get();
  };
  RT.counterOptions = (cur) => {
    const o = [['', '— без цифри —'], ...Object.entries(RT.counters).filter(([, c]) => !c.app || !RT.enabledApps.length || RT.hasApp(c.app)).map(([k, c]) => [k, c.label])];
    const a = RT.parseApiCounter(cur);
    if (a) o.push([cur, '🔧 API: ' + a.path + (a.field ? ' → ' + a.field : '')]);
    o.push(['__api__', '🔧 Свій запит до API…']);
    return o;
  };
  // значок з цифрою: <span data-badge="chat"></span> — заповнюється сам і оновлюється
  RT.badgeHtml = key => key ? `<span class="uirt-badge" data-badge="${esc(key)}"></span>` : '';
  const _bVal = {}, _bAsked = new Set();
  async function refreshBadges() {
    const keys = [...new Set([...document.querySelectorAll('[data-badge]')].map(e => e.dataset.badge))];
    await Promise.all(keys.map(async k => {
      if (!RT.parseApiCounter(k)) { const c = RT.counters[k]; if (!c || (c.app && !RT.hasApp(c.app))) return; }
      try { _bVal[k] = await RT.counterGet(k); } catch (e) { /* немає доступу — без цифри */ }
    }));
    paintBadges();
  }
  function paintBadges() {
    // лише якщо змінилось — інакше спостерігач нижче ганяв би сам себе по колу
    document.querySelectorAll('[data-badge]').forEach(e => {
      const k = e.dataset.badge;
      if (!(k in _bVal) && !_bAsked.has(k)) {   // нова цифра (щойно обрали) — дізнатись одразу, не чекаючи 20 с
        _bAsked.add(k);
        RT.counterGet(k).then(v => { _bVal[k] = v; paintBadges(); }).catch(() => { /* */ });
      }
      const n = _bVal[k];
      const t = n ? String(n > 999 ? '999+' : n) : '';
      if (e.textContent !== t) e.textContent = t;
      const d = n ? '' : 'none';
      if (e.style.display !== d) e.style.display = d;
    });
  }
  RT.refreshBadges = refreshBadges;
  RT.paintBadges = paintBadges;
  let _bTimer = null;
  RT.startBadges = () => {
    if (_bTimer) return;
    refreshBadges();
    _bTimer = setInterval(refreshBadges, 20000);
    let t = null;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(paintBadges, 50); }).observe(document.body, { childList: true, subtree: true });
  };

  // Кнопка на дії з цифрою — спільне для шапки й інших блоків
  RT.btnHtml = (it, i, attr = 'data-hb') => {
    const st = it.style === 'ghost' ? 'uirt-btn ghost' : it.style === 'danger' ? 'uirt-btn" style="background:#c0392b' : it.style === 'link' ? 'uirt-btn ghost" style="border:0' : 'uirt-btn';
    return `<button class="${st}" ${attr}="${i}">${esc(it.label)}${RT.badgeHtml(it.badge)}</button>`;
  };
  const BTN_FIELDS = [
    { k: 'label', label: 'Напис', type: 'text', def: 'Кнопка' },
    { k: 'act', label: 'Що робить', type: 'action' },
    { k: 'side', label: 'Де в шапці', type: 'select', options: [['right', 'Праворуч'], ['left', 'Ліворуч, біля назви'], ['center', 'Посередині']], def: 'right' },
    { k: 'style', label: 'Вигляд', type: 'select', options: [['ghost', 'Контурна'], ['primary', 'Залита'], ['danger', 'Червона'], ['link', 'Як посилання']], def: 'ghost' },
    { k: 'badge', label: 'Цифра на кнопці', type: 'counter' },
    { k: 'confirm', label: 'Спитати перед виконанням (текст; порожньо — ні)', type: 'text' },
    { k: 'roles', label: 'Кому видно', type: 'roles' },
  ];
  RT.BTN_FIELDS = BTN_FIELDS;

  blocks.header = {
    label: 'Шапка', icon: '🏠', group: 'layout',
    props: [
      { k: 'title', label: 'Заголовок (порожньо — назва архіву)', type: 'text' },
      { k: 'logo', label: 'Логотип (адреса картинки)', type: 'text' },
      { k: 'logoH', label: 'Висота логотипа, px', type: 'number', def: 36 },
      { k: 'layout', label: 'Розкладка', type: 'select', options: [['row', 'В один рядок: назва ліворуч, решта праворуч'], ['center', 'Назва по центру, кнопки й меню під нею'], ['split', 'Назва по центру, кнопки з боків']], def: 'row' },
      { k: 'titleSize', label: 'Розмір назви, px (0 — звичайний)', type: 'number', def: 0 },
      { k: 'titleLink', label: 'Клік по назві — на першу сторінку', type: 'bool', def: true },
      { k: 'items', label: 'Свої кнопки в шапці', type: 'items', fields: BTN_FIELDS, def: [] },
      { k: 'nav', label: 'Меню сторінок', type: 'bool', def: true },
      { k: 'user', label: 'Ім’я користувача', type: 'bool', def: true },
      { k: 'logout', label: 'Кнопка «Вийти»', type: 'bool', def: true },
      { k: 'admin', label: 'Кнопка адміна ⚙ (стандартний інтерфейс)', type: 'bool', def: true },
      { k: 'lang', label: 'Перемикач мови UK / EN', type: 'bool', def: false },
    ],
    async render(el, p, ctx) {
      const title = p.title || await RT.siteName();
      const own = (p.items || []).filter(it => RT.canSee(it, ctx.role) && (!it.act || !RT.actions[it.act.id] || !RT.actions[it.act.id].roles || RT.actions[it.act.id].roles.includes(ctx.role)));
      const side = s => own.map((it, i) => (it.side || 'right') === s ? RT.btnHtml(it, i) : '').join('');
      const ts = +p.titleSize ? `font-size:${+p.titleSize}px;` : '';
      const brand = `${p.logo ? `<img src="${esc(p.logo)}" alt="" style="height:${+p.logoH || 36}px">` : ''}<span class="t" ${p.titleLink ? 'data-home style="cursor:pointer;' + ts + '"' : `style="${ts}"`}>${esc(title)}</span>`;
      const nav = p.nav ? `<nav class="uirt-nav">${navLinks(ctx)}</nav>` : '';
      const right = `${side('right')}${p.lang ? RT.langSwitch('uirt-btn') : ''}${p.admin && ctx.role === 'admin' ? '<a class="uirt-btn ghost" href="/ui/ui-standard" title="Налаштування, застосунки, користувачі — у стандартному інтерфейсі">⚙</a>' : ''}
        ${p.user && ctx.user ? `<span class="uirt-muted">${esc(ctx.user.display_name || ctx.user.email)}</span>` : ''}
        ${p.logout && ctx.user ? '<button class="uirt-btn ghost" data-act="logout">Вийти</button>' : ''}`;
      const row = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
      if (p.layout === 'center') {
        el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center">
          <div style="${row};justify-content:center">${brand}</div>
          <div style="${row};justify-content:center">${side('left')}${nav}${side('center')}${right}</div></div>`;
      } else if (p.layout === 'split') {
        el.innerHTML = `<div style="display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center">
          <div style="${row}">${side('left')}${nav}</div>
          <div style="${row};justify-content:center">${brand}${side('center')}</div>
          <div style="${row};justify-content:flex-end">${right}</div></div>`;
      } else {
        el.innerHTML = `<div class="uirt-header">${brand}${side('left')}<span style="flex:1"></span>${side('center')}${nav}${right}</div>`;
        const t = el.querySelector('.t');
        if (t) t.style.marginRight = '0';
      }
      bindNav(el, ctx);
      RT.bindLang(el);
      el.querySelectorAll('[data-hb]').forEach(b => b.onclick = () => { const it = own[+b.dataset.hb]; RT.runAction(it.act, ctx, b, it.confirm); });
      const home = el.querySelector('[data-home]');
      if (home) home.onclick = () => ctx.pages[0] && ctx.go(ctx.pages[0].id);
      RT.paintBadges && RT.paintBadges();
    },
  };

  function navLinks(ctx) {
    return ctx.pages.filter(pg => !pg.hidden).map(pg =>
      `<a href="#/${esc(pg.id)}" data-page="${esc(pg.id)}" class="${pg.id === ctx.page.id ? 'on' : ''}">${pg.icon ? esc(pg.icon) + ' ' : ''}${esc(pg.title)}${RT.badgeHtml(pg.badge)}</a>`).join('');
  }
  function bindNav(el, ctx) {
    el.querySelectorAll('[data-page]').forEach(a => a.onclick = e => { e.preventDefault(); ctx.go(a.dataset.page); });
    el.querySelectorAll('[data-act=logout]').forEach(b => b.onclick = () => ctx.logout());
  }

  // Меню: пункти — сторінки цього інтерфейсу (кожна з власною цифрою, якщо
  // задати її у вкладці «Сторінки») плюс свої пункти з будь-якою дією.
  blocks.menu = {
    label: 'Меню', icon: '☰', group: 'layout',
    props: [
      { k: 'vertical', label: 'Вертикальне', type: 'bool' },
      { k: 'pages', label: 'Показувати сторінки інтерфейсу', type: 'bool', def: true, hint: 'Цифру біля сторінки задаєш у вкладці «Сторінки» → «Цифра біля назви»' },
      { k: 'items', label: 'Свої пункти', type: 'items', fields: [
        { k: 'label', label: 'Напис', type: 'text', def: 'Пункт' },
        { k: 'act', label: 'Що робить', type: 'action' },
        { k: 'badge', label: 'Цифра біля напису', type: 'counter' },
        { k: 'roles', label: 'Кому видно', type: 'roles' },
      ], def: [] },
      { k: 'mobile', label: 'На телефоні — згортати в кнопку ☰', type: 'bool', def: true },
    ],
    render(el, p, ctx) {
      const own = (p.items || []).filter(it => RT.canSee(it, ctx.role));
      const html = (p.pages ? navLinks(ctx) : '') + own.map((it, i) => `<a href="#" data-own="${i}">${esc(it.label)}${RT.badgeHtml(it.badge)}</a>`).join('');
      el.innerHTML = `${p.mobile ? '<button class="uirt-btn ghost uirt-burger" style="display:none">☰ Меню</button>' : ''}<nav class="uirt-nav ${p.vertical ? 'v' : ''} ${p.mobile ? 'uirt-collapsible' : ''}">${html}</nav>`;
      bindNav(el, ctx);
      el.querySelectorAll('[data-own]').forEach(a => a.onclick = e => { e.preventDefault(); const it = own[+a.dataset.own]; RT.runAction(it.act, ctx, null, it.confirm); });
      const bg = el.querySelector('.uirt-burger');
      if (bg) bg.onclick = () => el.querySelector('nav').classList.toggle('open');
      RT.paintBadges();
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
      { k: 'act', label: 'Що робить', type: 'action' },
      { k: 'confirm', label: 'Спитати перед виконанням (текст; порожньо — ні)', type: 'text' },
      { k: 'ghost', label: 'Контурна', type: 'bool' },
      { k: 'badge', label: 'Цифра на кнопці', type: 'counter' },
      { k: 'align', label: 'Вирівнювання', type: 'select', options: [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']], def: 'left' },
    ],
    render(el, p, ctx) {
      // старі збірки: action/target замість act
      let act = p.act;
      if (!act || !act.id) act = p.action === 'url' ? { id: 'url.open', args: { url: p.target, newtab: p.newtab } }
        : p.action === 'filter' ? { id: 'filter.reset' } : p.action === 'logout' ? { id: 'auth.logout' } : { id: 'page.go', args: { page: p.target } };
      el.innerHTML = `<div style="text-align:${esc(p.align)}"><button class="uirt-btn ${p.ghost ? 'ghost' : ''}">${esc(p.label)}${RT.badgeHtml(p.badge)}</button></div>`;
      const b = el.querySelector('button');
      b.onclick = () => RT.runAction(act, ctx, b, p.confirm);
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

  // ── один блок на кількох сторінках: блок зі «Своїм ID» ───────────────
  RT.allUids = layout => {
    const out = [];
    const walk = (list, pg) => (list || []).forEach(b => { if (b.uid && b.type !== 'ref') out.push({ uid: b.uid, b, page: pg }); walk(b.children, pg); });
    ((layout && layout.pages) || []).forEach(pg => walk(pg.blocks, pg));
    return out;
  };
  RT.findUid = (layout, uid) => (RT.allUids(layout).find(x => x.uid === uid) || {}).b || null;
  blocks.ref = {
    label: 'Блок за ID', icon: '🔗', group: 'layout',
    desc: 'Показує блок з іншої сторінки за його «Своїм ID» — той самий, змінюється разом з оригіналом',
    props: [{ k: 'ref', label: 'Який блок (за «Своїм ID»)', type: 'uid', def: '' }],
    render(el, p, ctx) {
      const src = p.ref && RT.findUid(ctx.layout, p.ref);
      if (!src || (ctx._refDepth || 0) > 3) {
        if (ctx.editing) el.innerHTML = `<div class="uirt-muted" style="padding:14px;border:1px dashed var(--u-line,#333);border-radius:8px">🔗 ${p.ref ? `Блоку з ID «${esc(p.ref)}» немає` : 'Обери блок: спершу дай якомусь блоку «Свій ID» (поле внизу його налаштувань)'}</div>`;
        return;
      }
      const ctx2 = Object.create(ctx);
      ctx2._refDepth = (ctx._refDepth || 0) + 1;
      ctx2.editChildren = null;
      const inner = document.createElement('div');
      el.appendChild(inner);
      RT.renderBlock(inner, { ...src, cols: 12, place: '', maxw: 0, roles: [], hideMobile: false }, ctx2);
      inner.style.gridColumn = '';
      return () => { if (inner._cleanup) try { inner._cleanup(); } catch (e) { /* */ } };
    },
  };

  // Вкладки: кожна показує блоки іншої сторінки (сховай її з меню). Лічильник
  // біля назви — скільки чекає (як «Файли / Дублікати / Теги / Джерела»).
  const TAB_COUNT = new Proxy({}, { get: (_, k) => (RT.counters[k] || RT.parseApiCounter(k)) && (() => RT.counterGet(k)) });
  blocks.tabs = {
    label: 'Вкладки', icon: '🗂', group: 'layout',
    props: [
      { k: 'items', label: 'Вкладки', type: 'items', fields: [
        { k: 'label', label: 'Назва', type: 'text', def: 'Вкладка' },
        { k: 'page', label: 'Що показати — сторінка з блоками (сховай її з меню)', type: 'page' },
        { k: 'count', label: 'Лічильник біля назви', type: 'counter' },
        { k: 'roles', label: 'Кому видно', type: 'roles' },
      ], def: [] },
      { k: 'look', label: 'Вигляд', type: 'select', options: [['pills', 'Кнопки'], ['line', 'Підкреслення']], def: 'line' },
      { k: 'collapse', label: 'Можна закрити: ще клік по відкритій вкладці — ховає її', type: 'bool', def: false },
      { k: 'startClosed', label: 'Спочатку всі закриті (з «можна закрити»)', type: 'bool', def: false },
    ],
    render(el, p, ctx) {
      const tabs = (p.items || []).filter(t => RT.canSee(t, ctx.role));
      if (!tabs.length) { el.innerHTML = ctx.editing ? '<span class="uirt-muted">Додай вкладки в налаштуваннях: кожна показує блоки іншої сторінки</span>' : ''; return; }
      RT.state.tabs = RT.state.tabs || {};
      const key = ((ctx.page && ctx.page.id) || '') + ':' + el.dataset.bid;   // вибір вкладки — свій для кожної сторінки
      const saved = RT.state.tabs[key];
      let cur = saved === -1 && p.collapse ? -1 : saved === undefined && p.collapse && p.startClosed ? -1 : Math.min(saved > 0 ? saved : 0, tabs.length - 1);
      const line = p.look !== 'pills';
      el.innerHTML = `<div class="tb" style="display:flex;gap:${line ? 0 : 6}px;flex-wrap:wrap;${line ? 'border-bottom:1px solid var(--u-border)' : ''}"></div><div class="tc uirt-page" style="padding:0"></div>`;
      const tb = el.querySelector('.tb'), tc = el.querySelector('.tc');
      const draw = () => {
        tb.innerHTML = tabs.map((t, i) => `<button data-i="${i}" style="font:inherit;cursor:pointer;display:flex;gap:6px;align-items:center;${line
          ? `background:none;border:0;border-bottom:2px solid ${i === cur ? 'var(--u-accent)' : 'transparent'};color:${i === cur ? 'var(--u-text)' : 'var(--u-muted)'};padding:10px 16px;margin-bottom:-1px`
          : `border:1px solid var(--u-border);border-radius:calc(var(--u-radius)*.7);padding:7px 14px;background:${i === cur ? 'var(--u-accent)' : 'transparent'};color:${i === cur ? '#fff' : 'var(--u-text)'}`}" ${p.collapse ? `title="${i === cur ? 'Клік — закрити' : 'Клік — відкрити'}"` : ''}>${esc(t.label)}${p.collapse ? `<span style="opacity:.6;font-size:.8em">${i === cur ? '▴' : '▾'}</span>` : ''}<span class="n" data-n="${i}"></span></button>`).join('');
        tb.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const i = +b.dataset.i; cur = p.collapse && i === cur ? -1 : i; RT.state.tabs[key] = cur; draw(); });
        tc.style.marginTop = cur < 0 ? '0' : '14px';
        tabs.forEach((t, i) => {
          if (!t.count || !TAB_COUNT[t.count]) return;
          TAB_COUNT[t.count]().then(n => {
            const s = tb.querySelector(`[data-n="${i}"]`);
            if (s && n) s.innerHTML = `<span style="background:${i === cur && !line ? '#fff3' : 'var(--u-accent)'};color:#fff;border-radius:99px;padding:0 7px;font-size:.78em">${n}</span>`;
          }).catch(() => {});
        });
        // вміст — блоки вибраної сторінки
        tc.querySelectorAll('.uirt-block').forEach(b => { if (b._cleanup) try { b._cleanup(); } catch (e) { /* */ } });
        tc.innerHTML = '';
        if (cur < 0) return;   // усі закриті
        const pg = (ctx.layout && ctx.layout.pages || []).find(x => x.id === tabs[cur].page);
        if (!pg) { tc.innerHTML = '<div class="uirt-block uirt-muted" style="grid-column:1/-1">Обери сторінку для цієї вкладки</div>'; return; }
        if (ctx.page && pg.id === ctx.page.id) { tc.innerHTML = '<div class="uirt-block uirt-err" style="grid-column:1/-1">Вкладка показує ту саму сторінку, на якій стоїть — обери іншу (сховану з меню)</div>'; return; }
        if ((ctx._tabDepth || 0) > 2 || pg.blocks.some(b => b.type === 'tabs' && (b.props.items || []).some(x => x.page === pg.id))) return;   // без нескінченного вкладення
        // вміст вкладки — блоки іншої сторінки: у конструкторі їх не правлять тут (лише на тій сторінці)
        const c2 = Object.create(ctx);
        c2.editChildren = null; c2._tabDepth = (ctx._tabDepth || 0) + 1;
        if (ctx.editing) tc.insertAdjacentHTML('beforeend', `<div class="uirt-muted" style="grid-column:1/-1;font-size:.8em">Вміст вкладки — сторінка «${esc(pg.title)}». Змінюй блоки на ній (вкладка «Сторінки»).</div>`);
        pg.blocks.filter(b => RT.canSee(b, ctx.role)).forEach(b => { const d = document.createElement('div'); tc.appendChild(d); RT.renderBlock(d, b, c2); });
      };
      draw();
    },
  };

  // Підкладка: рамка з фоном, усередину кладеш будь-які блоки (і інші підкладки)
  blocks.group = {
    label: 'Підкладка (група блоків)', icon: '▣', group: 'layout',
    props: [
      { k: 'title', label: 'Заголовок зверху (необов’язково)', type: 'text' },
      { k: 'layout', label: 'Як класти блоки всередині', type: 'select', options: [['grid', 'Сіткою з 12 колонок (як сторінка)'], ['row', 'В ряд'], ['column', 'Стовпчиком']], def: 'grid' },
      { k: 'align', label: 'Вирівнювання (в ряд / стовпчиком)', type: 'select', options: [['flex-start', 'На початку'], ['center', 'По центру'], ['flex-end', 'В кінці'], ['space-between', 'Розподілити']], def: 'flex-start' },
      { k: 'gap', label: 'Відступ між блоками, px', type: 'number', def: 12 },
      { k: 'pad', label: 'Внутрішній відступ, px', type: 'number', def: 16 },
      { k: 'bg', label: 'Колір фону (порожньо — як картка теми; «none» — без фону)', type: 'text' },
      { k: 'sticky', label: 'Прилипає згори при прокрутці', type: 'bool' },
      { k: 'fold', label: 'На телефоні — згортати в кнопку ☰', type: 'bool', hint: 'Щоб прибрати підкладку з телефону зовсім — «Ховати на телефоні» нижче' },
      { k: 'foldLabel', label: 'Напис на кнопці згортання', type: 'text', def: '☰ Меню' },
      { k: 'foldKeep', label: 'Скільки перших блоків лишати на виду (напр. 1 — назва сайту)', type: 'number', def: 0 },
    ],
    render(el, p, ctx, b) {
      const kids = (b && b.children) || [];
      const bg = p.bg === 'none' ? 'transparent' : (p.bg || 'var(--u-panel)');
      el.style.background = bg;
      el.style.borderRadius = 'var(--u-radius)';
      el.style.padding = (+p.pad || 0) + 'px';
      if (p.bg !== 'none') el.style.border = '1px solid var(--u-border)';
      if (p.sticky) { el.style.position = 'sticky'; el.style.top = '0'; el.style.zIndex = '20'; }
      el.innerHTML = (p.title ? `<div style="font-weight:700;margin-bottom:10px">${esc(p.title)}</div>` : '') + '<div class="uirt-gin"></div>';
      const box = el.querySelector('.uirt-gin');
      const gap = (+p.gap || 0) + 'px';
      if (p.layout === 'row' || p.layout === 'column') box.style.cssText = `display:flex;flex-wrap:wrap;gap:${gap};flex-direction:${p.layout};justify-content:${p.align};align-items:${p.layout === 'row' ? 'center' : 'stretch'}`;
      else box.style.cssText = `display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:${gap};align-items:start`;
      box.dataset.flex = p.layout === 'row' || p.layout === 'column' ? '1' : '';
      if (ctx.editing && ctx.editChildren) { ctx.editChildren(box, b); return; }
      const shown = kids.filter(k => RT.canSee(k, ctx.role)), keep = Math.max(0, +p.foldKeep || 0);
      const fold = p.fold && shown.length > keep;
      const foldBtn = () => {
        const x = document.createElement('button');
        x.className = 'uirt-btn ghost uirt-foldbtn';
        x.textContent = p.foldLabel || '☰';
        x.setAttribute('aria-expanded', 'false');
        x.onclick = () => x.setAttribute('aria-expanded', String(box.classList.toggle('open')));
        box.appendChild(x);
      };
      if (fold) box.classList.add('fold', ...(p.sticky ? ['stick'] : []));
      shown.forEach((k, i) => {
        if (fold && i === keep) foldBtn();
        const d = document.createElement('div');
        box.appendChild(d);
        RT.renderBlock(d, k, ctx);
        if (fold && i < keep) d.classList.add('keep');
        if (box.dataset.flex) { d.style.gridColumn = ''; if (p.layout === 'row' && +k.cols < 12) d.style.flex = `0 1 calc(${(+k.cols / 12) * 100}% - ${gap})`; }
      });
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
      Promise.all([RT.tagSearch('', 2000).catch(() => []), RT.artists().catch(() => [])]).then(([tags, arts]) => {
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
        if (a && (q.startsWith('@') || !(await RT.tagByName(name)))) {
          ctx.setFilter({ artist_id: a.id, artist: a.artist_name });
        } else {
          const t = await RT.tagByName(name).catch(() => null);
          if (!t) { err.textContent = 'Не знайдено такого тегу чи автора'; return; }
          ctx.setFilter({ tag_id: t.id, tag: t.name });
        }
        if (p.target) ctx.go(p.target);
      };
    },
  };

  // адреси файлу з будь-якого джерела: свій архів або підключений (ext = id архіву)
  RT.galUrl = (it, kind) => it.ext && it.ext !== 'local'
    ? `/api/external-archives/${encodeURIComponent(it.ext)}/gallery/${kind}/${it.gallery}`
    : `/api/gallery/${kind}/${it.gallery}`;

  // Мініатюри — не всі 60 разом, а по кілька: на великому архіві сервер робить
  // прев'ю вперше, і шквал запитів лишав плитки сірими.
  const _thumbQ = [];
  let _thumbBusy = 0;
  const THUMB_PAR = 6;
  RT.thumb = (img, src) => {
    img.dataset.src = src;
    const io = RT._thumbIO = RT._thumbIO || ('IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { RT._thumbIO.unobserve(e.target); _thumbQ.push(e.target); pump(); }
    }), { rootMargin: '400px' }) : null);
    if (io) io.observe(img); else { _thumbQ.push(img); pump(); }
  };
  function pump() {
    while (_thumbBusy < THUMB_PAR && _thumbQ.length) {
      const img = _thumbQ.shift();
      if (!img.isConnected) continue;
      _thumbBusy++;
      const done = ok => {
        _thumbBusy--;
        if (!ok && img.isConnected) img.replaceWith(Object.assign(document.createElement('span'), { className: 'nothumb', textContent: '🎞' }));
        pump();
      };
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = img.dataset.src;
    }
  }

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
      { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 },
      { k: 'fit', label: 'Плитка', type: 'select', options: [['cover', 'Обрізати до квадрата'], ['contain', 'Цілком']], def: 'cover' },
      { k: 'listen', label: 'Слухати пошук / вибір автора з інших блоків', type: 'bool', def: true },
      { k: 'chips', label: 'Показувати активні фільтри', type: 'bool', def: true },
      { k: 'click', label: 'Клік по плитці', type: 'select', options: [['viewer', 'Відкрити переглядач'], ['none', 'Нічого']], def: 'viewer' },
      { k: 'tbSource', label: 'Панель: вибір бібліотеки (своя / підключені / усі разом)', type: 'bool', def: false },
      { k: 'tbKind', label: 'Панель: Все / Фото / Відео / Флеш', type: 'bool', def: false },
      { k: 'tbArtist', label: 'Панель: вибір автора', type: 'bool', def: false },
      { k: 'tbPool', label: 'Панель: вибір пулу', type: 'bool', def: false },
      { k: 'tbTags', label: 'Панель: теги (показати / сховати)', type: 'bool', def: false },
      { k: 'poolEdit', label: '✎ «Редагувати пул» прямо на пулі (модераторам)', type: 'bool', def: true },
      { k: 'tbShuffle', label: 'Панель: «Перемішати»', type: 'bool', def: false },
      { k: 'tbFav', label: 'Панель: ★ лише улюблене', type: 'bool', def: false },
      { k: 'tbSize', label: 'Панель: ▦ перемкнути «по одній» / плитки', type: 'bool', def: false },
      { k: 'view', label: 'Вигляд', type: 'select', options: [['grid', 'Плитки'], ['single', 'По одній роботі (як у стандартних «Артах»)']], def: 'grid' },
      { k: 'height', label: '«По одній»: висота роботи, % висоти екрана', type: 'number', def: 70 },
    ],
    async render(el, p, ctx) {
      const hasBar = ['tbSource', 'tbKind', 'tbArtist', 'tbPool', 'tbTags', 'tbShuffle', 'tbFav', 'tbSize'].some(k => p[k]);
      el.innerHTML = `${hasBar ? '<div class="uirt-bar" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px"></div><div class="uirt-tagstrip" style="display:none"></div>' : ''}
        <div class="uirt-chips"></div><div class="uirt-single"></div><div class="uirt-grid"></div><div class="uirt-more"></div>`;
      const bar = el.querySelector('.uirt-bar'), grid = el.querySelector('.uirt-grid'), more = el.querySelector('.uirt-more'), chips = el.querySelector('.uirt-chips'), one = el.querySelector('.uirt-single');
      const SIZES = [0, 120, 180, 260];
      // стан панелі (живе в блоці)
      const S = { source: 'local', kind: p.kind || 'all', fav: !!p.favorites, artist: null, pool: '', tags: [], hide: [], shuffle: p.order === 'random', size: SIZES.indexOf(+p.tile) >= 0 ? SIZES.indexOf(+p.tile) : 0, grid: p.view !== 'single' };
      const hist = [];   // для «← Назад» (вийти з пулу тощо)
      let oneIdx = 0, keyH = null;
      const applySize = () => { const t = SIZES[S.size] || +p.tile; if (t) grid.style.setProperty('--tile', t + 'px'); else grid.style.removeProperty('--tile'); };
      applySize();
      grid.style.setProperty('--fit', p.fit || 'cover');
      let items = [], shown = 0, io = null, gen = 0;

      const pop = (btn, html, bind) => {
        el.querySelectorAll('.uirt-pop').forEach(x => x.remove());
        const d = document.createElement('div');
        d.className = 'uirt-pop uirt-card';
        d.style.cssText = 'position:absolute;z-index:50;min-width:260px;max-width:360px;max-height:380px;overflow:auto;margin-top:4px;box-shadow:0 10px 30px #0008';
        d.innerHTML = html;
        btn.parentElement.style.position = 'relative';
        btn.parentElement.appendChild(d);
        const close = e => { if (!d.contains(e.target) && e.target !== btn) { d.remove(); document.removeEventListener('mousedown', close); } };
        setTimeout(() => document.addEventListener('mousedown', close), 0);
        bind(d, () => { d.remove(); document.removeEventListener('mousedown', close); });
      };

      // Список із пошуком: відкривається одразу, рядки підвантажуються частинами
      // при прокрутці — тисячі авторів і пулів не малюються й не качаються разом.
      const listPop = (btn, o) => pop(btn, `<input class="uirt-input" placeholder="${esc(o.hint)}" style="margin-bottom:6px">
          <div class="uirt-list">${o.head.map((h, i) => `<div class="row" data-h="${i}">${esc(h[1])}</div>`).join('')}</div>
          <div class="uirt-list ls"></div><div class="uirt-muted st" style="padding:6px;font-size:.85em"></div>`, (d, close) => {
        const N = 100, inp = d.querySelector('input'), ls = d.querySelector('.ls'), st = d.querySelector('.st');
        let rows = [], my = 0, busy = false, end = false, t = null;
        const more = async fresh => {
          if (!fresh && (busy || end)) return;
          const g = fresh ? ++my : my;
          if (fresh) { end = false; rows = []; }
          busy = true;
          st.textContent = 'Завантаження…';
          try {
            const got = await o.fetch(inp.value.trim().toLowerCase(), rows.length, N);
            if (g !== my) return;
            if (fresh) ls.innerHTML = '';
            const at = rows.length;
            rows = rows.concat(got);
            end = got.length < N;
            ls.insertAdjacentHTML('beforeend', got.map((x, i) => `<div class="row" data-n="${at + i}">${o.row(x)}</div>`).join(''));
            st.textContent = rows.length ? '' : 'Нічого не знайдено';
          } catch (e) {
            if (g !== my) return;
            end = true;
            st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`;
          }
          busy = false;
        };
        inp.oninput = () => { clearTimeout(t); t = setTimeout(() => more(true), 150); };
        d.onscroll = () => { if (d.scrollTop + d.clientHeight > d.scrollHeight - 300) more(false); };
        d.onclick = e => {
          const r = e.target.closest('[data-n],[data-h]');
          if (!r) return;
          close();
          o.pick(r.dataset.h !== undefined ? o.head[+r.dataset.h][0] : rows[+r.dataset.n]);
        };
        inp.focus();
        more(true);
      });

      const drawBar = async () => {
        if (!bar) return;
        const local = S.source === 'local';
        let archives = [];
        if (p.tbSource) archives = await RT.cached('ext-archives', () => RT.api('/api/external-archives')).catch(() => []);
        const btn = (k, label, on) => `<button class="uirt-btn ${on ? '' : 'ghost'}" data-tb="${k}">${label}</button>`;
        bar.innerHTML =
          (p.tbSource ? `<select class="uirt-input" data-src style="width:auto"><option value="local">📁 Моя бібліотека</option>${archives.map(a => `<option value="${esc(a.id)}">🔗 ${esc(a.label)}</option>`).join('')}${archives.length ? '<option value="combined">🌐 Усі разом</option>' : ''}</select>` : '') +
          (p.tbKind ? `<span style="display:inline-flex;border:1px solid var(--u-border);border-radius:calc(var(--u-radius)*.7);overflow:hidden">${[['all', 'Все'], ['image', '🖼 Фото'], ['video', '▶ Відео'], ['flash', '🕹 Флеш']].map(([v, l]) =>
            `<button data-kind="${v}" style="border:0;padding:8px 13px;font:inherit;cursor:pointer;background:${S.kind === v ? 'var(--u-accent)' : 'transparent'};color:${S.kind === v ? '#fff' : 'var(--u-muted)'}">${l}</button>`).join('')}</span>` : '') +
          (p.tbArtist && S.source !== 'combined' ? `<span>${btn('artist', '👤 ' + esc(S.artist ? S.artist.name : 'Всі автори'), !!S.artist)}</span>` : '') +
          (p.tbPool && S.source !== 'combined' ? `<span>${btn('pool', '📦 ' + esc(S.pool || 'Всі пули'), !!S.pool)}</span>` : '') +
          (p.tbTags ? `<span>${btn('tags', '🏷 Теги' + (S.tags.length + S.hide.length ? ` (${S.tags.length + S.hide.length})` : ''), S.tags.length + S.hide.length > 0)}</span>` : '') +
          (p.tbShuffle ? '<button class="uirt-btn" data-tb="shuffle">↺ Перемішати</button>' : '') +
          (p.tbFav && local ? btn('fav', S.fav ? '★' : '☆', S.fav) : '') +
          (p.tbSize ? btn('size', '▦', S.grid) : '') +
          (p.poolEdit !== false && S.pool && S.source === 'local' && RT.openPoolEditor && ['moderator', 'admin'].includes(ctx.role) && S.artist && S.artist.id !== 'fav' ? '<button class="uirt-btn ghost" data-tb="pooledit" title="Редагувати цей пул">✎ Редагувати пул</button>' : '') +
          (hist.length ? '<button class="uirt-btn ghost" data-tb="back" title="Назад (Backspace)">← Назад</button>' : '');
        const src = bar.querySelector('[data-src]');
        if (src) { src.value = S.source; src.onchange = () => { S.source = src.value; S.artist = null; S.pool = ''; drawBar(); load(); }; }
        bar.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { S.kind = b.dataset.kind; drawBar(); load(); });
        bar.querySelectorAll('[data-tb]').forEach(b => b.onclick = () => tb(b.dataset.tb, b));
        drawStrip();
      };

      // що вибрано / що заборонено — завжди видно під панеллю
      const cycleTag = id => {
        if (S.tags.includes(id)) { S.tags = S.tags.filter(x => x !== id); S.hide.push(id); }
        else if (S.hide.includes(id)) S.hide = S.hide.filter(x => x !== id);
        else S.tags.push(id);
      };
      const tagSig = () => JSON.stringify([S.tags, S.hide]);
      let loadedSig = tagSig();
      async function drawStrip() {
        const st = el.querySelector('.uirt-tagstrip');
        if (!st) return;
        if (!S.tags.length && !S.hide.length) { st.style.display = 'none'; st.innerHTML = ''; return; }
        if ([...S.tags, ...S.hide].some(id => !RT._tagNames[id])) seenTags(await RT.tags().catch(() => []));
        const name = id => RT._tagNames[id] || id;
        const dirty = tagSig() !== loadedSig;
        st.style.display = '';
        st.innerHTML = `<span class="uirt-muted" style="font-size:.85em">Теги:</span>` +
          S.tags.map(id => `<span class="uirt-chip t-inc" data-st="${id}" title="Є в пошуку — клік, щоб заборонити">+ ${esc(name(id))}</span>`).join('') +
          S.hide.map(id => `<span class="uirt-chip t-exc" data-st="${id}" title="Заборонено — клік, щоб прибрати">− ${esc(name(id))}</span>`).join('') +
          (dirty ? '<button class="uirt-btn" data-sa style="padding:4px 12px">▶ Застосувати</button>' : '') +
          '<button class="uirt-btn ghost" data-sc style="padding:4px 10px" title="Прибрати всі теги">✕</button>';
        st.querySelectorAll('[data-st]').forEach(c => c.onclick = () => { cycleTag(+c.dataset.st); drawBar(); });
        const a = st.querySelector('[data-sa]');
        if (a) a.onclick = () => load();
        st.querySelector('[data-sc]').onclick = () => { S.tags = []; S.hide = []; drawBar(); load(); };
      }

      const tb = async (k, b) => {
        const local = S.source === 'local';
        if (k === 'shuffle') { S.shuffle = true; load(); return; }
        if (k === 'fav') { S.fav = !S.fav; drawBar(); load(); return; }
        if (k === 'size') { S.grid = !S.grid; drawBar(); render(); return; }
        if (k === 'back') { goBack(); return; }
        if (k === 'pooledit') { RT.openPoolEditor({ artistId: S.artist.id, pool: S.pool, lockArtist: true, onClose: () => load() }); return; }
        const ext = `/api/external-archives/${encodeURIComponent(S.source)}/`;
        const whole = async (url, key) => {      // список підключеного архіву: {artists: […]} / {pools: […]}
          const r = await RT.api(url);
          if (r && r.error) throw new Error(r.error);
          return Array.isArray(r) ? r : (r && (r[key] || r.items)) || [];
        };
        if (k === 'artist') {
          const all = (local ? RT.api('/api/artists/brief') : whole(ext + 'artists', 'artists'))
            .then(l => { const c = new Intl.Collator(); return l.slice().sort((x, y) => c.compare(x.artist_name, y.artist_name)); });
          listPop(b, {
            hint: 'Автор…',
            head: [['', 'Всі автори']].concat(local ? [['fav', '★ Улюблені автори']] : []),
            fetch: async (q, off, n) => (await all).filter(x => !q || String(x.artist_name).toLowerCase().includes(q)).slice(off, off + n),
            row: x => `<span data-no-i18n>${esc(x.artist_name)}</span><b>${x.total_files ?? ''}</b>`,
            pick: x => {
              S.artist = x === '' ? null : x === 'fav' ? { id: 'fav', name: '★ Улюблені' } : { id: String(x.id), name: x.artist_name };
              S.pool = '';
              drawBar(); load();
            },
          });
        }
        if (k === 'pool') {
          const aid = S.artist && S.artist.id !== 'fav' ? S.artist.id : '';
          const all = local ? null : whole(ext + 'pools' + (aid ? '?artist_id=' + aid : ''), 'pools');
          listPop(b, {
            hint: 'Пул…',
            head: [['', 'Всі пули']],
            fetch: async (q, off, n) => all ? (await all).filter(x => !q || String(x.name).toLowerCase().includes(q)).slice(off, off + n)
              : RT.api(`/api/pools?limit=${n}&offset=${off}&q=${encodeURIComponent(q)}${aid ? '&artist_id=' + aid : ''}`),
            row: x => `<span data-no-i18n>📦 ${esc(x.name)}${S.artist ? '' : ` <span class="uirt-muted">· ${esc(x.artist_name || '')}</span>`}</span><b>${x.cnt || ''}</b>`,
            pick: x => {
              S.pool = x ? x.name : '';
              if (x && x.artist_id && !S.artist) S.artist = { id: String(x.artist_id), name: x.artist_name };
              drawBar(); load();
            },
          });
        }
        if (k === 'tags') {
          const name = id => RT._tagNames[id] || id;
          let my = 0, deb = null;
          const draw = (d, close) => {
            d.innerHTML = `<div class="uirt-muted" style="font-size:.82em;margin-bottom:6px">Клік — показати лише з тегом, ще клік — сховати з тегом, ще — прибрати</div>
              <input class="uirt-input" placeholder="Тег…" style="margin-bottom:6px" value="${esc(d._q || '')}">
              <div class="uirt-chips sel">${S.tags.map(id => `<span class="uirt-chip t-inc" data-t="${id}" title="Є в пошуку">+ ${esc(name(id))}</span>`).join('')}${S.hide.map(id => `<span class="uirt-chip t-exc" data-t="${id}" title="Заборонено">− ${esc(name(id))}</span>`).join('')}</div>
              <div class="uirt-chips all"></div><div style="display:flex;gap:6px;margin-top:6px"><button class="uirt-btn" data-ok>Готово</button><button class="uirt-btn ghost" data-clr>Скинути</button></div>`;
            const inp = d.querySelector('input'), all = d.querySelector('.all');
            const fill = async () => {
              const g = ++my;
              if (d._chips) all.innerHTML = d._chips; else all.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
              bindT();
              try {
                const got = await RT.tagSearch(inp.value.trim(), 60 + S.tags.length + S.hide.length);
                if (g !== my || !d.isConnected) return;
                const xs = got.filter(t => !S.tags.includes(t.id) && !S.hide.includes(t.id)).slice(0, 60);
                d._chips = xs.map(t => `<span class="uirt-chip" data-t="${t.id}">${esc(t.name)} <b>${t.usage_count || ''}</b></span>`).join('');
                all.innerHTML = d._chips || '<span class="uirt-muted">Нічого не знайдено</span>';
              } catch (e) { if (g === my) all.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
              bindT();
            };
            const bindT = () => d.querySelectorAll('[data-t]').forEach(c => c.onclick = () => {
              cycleTag(+c.dataset.t);
              d._q = inp.value;
              draw(d, close);
              const i2 = d.querySelector('input'); i2.focus(); i2.setSelectionRange(i2.value.length, i2.value.length);
              drawStrip();
            });
            inp.oninput = () => { clearTimeout(deb); deb = setTimeout(fill, 150); };
            fill();
            d.querySelector('[data-ok]').onclick = () => { close(); drawBar(); load(); };
            d.querySelector('[data-clr]').onclick = () => { S.tags = []; S.hide = []; close(); drawBar(); load(); };
          };
          pop(b, '', draw);
        }
      };

      async function load() {
        const my = ++gen;
        loadedSig = tagSig(); drawStrip();
        grid.innerHTML = ''; more.innerHTML = '<span class="uirt-muted">Завантаження…</span>'; shown = 0;
        const f = p.listen ? (RT.state.filter || {}) : {};
        try {
          if ([...S.tags, ...S.hide].some(id => !RT._tagNames[id])) seenTags(await RT.tags().catch(() => []));
          const tagIds = [...S.tags], hideIds = [...S.hide];
          if (f.tag_id) tagIds.push(f.tag_id);
          if (p.tag) {
            const t = await RT.tagByName(p.tag);
            if (!t) throw new Error('Немає тегу «' + p.tag + '»');
            tagIds.push(t.id);
          }
          const tname = id => RT._tagNames[id];
          if (S.source === 'combined') {
            const qs = new URLSearchParams();
            tagIds.forEach(t => qs.append('tag_id', t));
            hideIds.forEach(t => qs.append('hide_tag_id', t));
            const tn = tagIds.map(tname).filter(Boolean).join(','), hn = hideIds.map(tname).filter(Boolean).join(',');
            if (tn) qs.set('tag_names', tn);
            if (hn) qs.set('hide_tag_names', hn);
            const r = await RT.api('/api/gallery/ids-combined?' + qs);
            items = (r.items || []).map(x => ({ gallery: x.id, ext: x.source }));
          } else if (S.source !== 'local') {
            const qs = new URLSearchParams({ filter: S.kind });
            const tn = tagIds.map(tname).filter(Boolean).join(','), hn = hideIds.map(tname).filter(Boolean).join(',');
            if (tn) qs.set('tag_names', tn);
            if (hn) qs.set('hide_tag_names', hn);
            if (S.pool) qs.set('subfolder', S.pool);
            if (S.artist && S.artist.id !== 'fav') qs.set('artist_id', S.artist.id);
            const r = await RT.api(`/api/external-archives/${encodeURIComponent(S.source)}/gallery/ids?${qs}`);
            if (r.error) throw new Error(r.error);
            items = (r.ids || []).map(id => ({ gallery: id, ext: S.source }));
          } else {
            const qs = new URLSearchParams({ filter: S.kind });
            if (S.fav) qs.set('favorites', '1');
            let artistId = S.artist ? S.artist.id : f.artist_id;
            if (!artistId && p.artist) {
              const a = (await RT.artists()).find(x => (x.artist_name || '').toLowerCase() === p.artist.toLowerCase().replace(/^@/, ''));
              if (!a) throw new Error('Немає автора «' + p.artist + '»');
              artistId = a.id;
            }
            if (artistId === 'fav') {
              const favs = (await RT.artists()).filter(a => a.is_fav).map(a => a.id);
              const all = (await RT.api('/api/gallery/ids?' + qs)).ids || [];
              items = [];
              for (const id of favs) items.push(...((await RT.api('/api/gallery/ids?' + qs + '&artist_id=' + id)).ids || []));
              const keep = new Set(items); items = all.filter(x => keep.has(x));
            } else {
              if (artistId) qs.set('artist_id', artistId);
              const pool = S.pool || f.pool;
              if (pool) qs.set('subfolder', pool);
              tagIds.forEach(t => qs.append('tag_id', t));
              hideIds.forEach(t => qs.append('hide_tag_id', t));
              items = ((await RT.api('/api/gallery/ids?' + qs)).ids || []);
            }
            items = items.map(id => ({ gallery: id }));
          }
          if (my !== gen) return;
          if (S.shuffle && !S.pool) items = items.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
          else if (p.order === 'old') items = items.slice().reverse();
          if (+p.limit > 0) items = items.slice(0, +p.limit);
        } catch (e) {
          more.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`;
          return;
        }
        drawChips(f);
        if (!items.length) { one.innerHTML = ''; more.innerHTML = '<span class="uirt-muted">Нічого не знайдено</span>'; return; }
        render(S._startId);
        S._startId = null;
      }

      function drawChips(f) {
        if (!p.chips || !p.listen) { chips.innerHTML = ''; return; }
        const c = [];
        if (f.artist) c.push(`<button class="uirt-chip on" data-x="1">@${esc(f.artist)} ×</button>`);
        if (f.pool) c.push(`<button class="uirt-chip on" data-x="1">📚 ${esc(f.pool)} ×</button>`);
        if (f.tag) c.push(`<button class="uirt-chip on" data-x="1">${esc(f.tag)} ×</button>`);
        chips.innerHTML = c.join('') + (c.length || hasBar ? ` <span class="uirt-muted" style="align-self:center">${items.length}</span>` : '');
        chips.querySelectorAll('[data-x]').forEach(b => b.onclick = () => ctx.setFilter({}));
      }

      function showMore() {
        const n = Math.max(1, +p.pageSize || 60);
        const part = items.slice(shown, shown + n);
        const frag = document.createDocumentFragment();
        part.forEach((it, i) => {
          const a = document.createElement('a');
          a.className = 'uirt-tile';
          const img = document.createElement('img');
          img.alt = '';
          a.appendChild(img);
          RT.thumb(img, RT.galUrl(it, 'thumb'));
          const idx = shown + i;
          if (p.click !== 'none') a.onclick = () => RT.viewer.open(items, idx, feedHooks);
          frag.appendChild(a);
        });
        grid.appendChild(frag);
        shown += part.length;
        more.innerHTML = shown < items.length ? `<button class="uirt-btn ghost">Ще (${items.length - shown})</button>` : '';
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


      // ── «по одній роботі», як у стандартних «Артах» ──
      const feedHooks = {
        artist: m2 => { hist.push(snapshot()); S.artist = { id: String(m2.artist_id), name: m2.artist }; S.pool = ''; drawBar(); load(); },
        pool: (name, m2) => enterPool(name, m2),
        tag: (id, tn) => {
          if (!bar) { hist.push(snapshot()); S.tags = [id]; S.hide = []; S.pool = ''; load(); return; }   // без панелі — як раніше: одразу шукати
          if (tn) RT._tagNames[id] = tn;
          cycleTag(id);
          drawBar();
          RT.toast(`${tn || id}: ${S.tags.includes(id) ? '+ у пошуку' : S.hide.includes(id) ? '− заборонено' : 'прибрано'} · «▶ Застосувати» під панеллю`);
        },
        poolEdit: p.poolEdit !== false,
        tagState: bar ? (id => S.tags.includes(id) ? 'inc' : S.hide.includes(id) ? 'exc' : '') : null,
      };
      function render(startId) {
        grid.innerHTML = ''; more.innerHTML = ''; shown = 0;
        if (S.grid) { one.innerHTML = ''; one.style.display = 'none'; grid.style.display = ''; showMore(); return; }
        grid.style.display = 'none'; one.style.display = '';
        const i = startId ? items.findIndex(x => String(x.gallery) === String(startId)) : 0;
        showOne(i >= 0 ? i : 0);
      }
      function snapshot() { return { S: JSON.parse(JSON.stringify(S)), items: items.slice(), idx: oneIdx }; }
      function goBack() {
        const h = hist.pop();
        if (!h) return;
        Object.assign(S, h.S);
        items = h.items;
        drawBar();
        if (S.grid) render(); else { grid.style.display = 'none'; one.style.display = ''; showOne(h.idx); }
      }
      function enterPool(name, m) {
        hist.push(snapshot());
        S.pool = name;
        if (m && m.artist_id) S.artist = { id: String(m.artist_id), name: m.artist };
        S.tags = []; S.hide = [];   // у пулі — усе, що в ньому є (як у стандартному)
        S._startId = null;   // пул — завжди з першої сторінки
        drawBar();
        load();
      }
      async function showOne(i) {
        if (!items.length) return;
        oneIdx = ((i % items.length) + items.length) % items.length;
        const it = items[oneIdx], H = Math.max(30, Math.min(95, +p.height || 70));
        one.innerHTML = `<div style="position:relative;background:#07080b;border-radius:16px;overflow:hidden;color:#fff;isolation:isolate;display:flex;flex-direction:column;height:${H}vh;min-height:320px">
          <div class="bd1" style="position:absolute;inset:-40px;background-size:cover;background-position:center;filter:blur(28px) brightness(.45) saturate(1.1);opacity:0;transition:opacity .35s;z-index:-1;pointer-events:none"></div>
          <div style="position:absolute;top:10px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.5);padding:2px 10px;border-radius:99px;font-size:.8em;z-index:2">${oneIdx + 1} / ${items.length.toLocaleString('uk-UA')}${S.pool ? ' · 📖 ' + esc(S.pool) : ''}</div>
          <div class="st1" style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;position:relative;padding:14px 64px"><span class="uirt-muted">Завантаження…</span></div>
          <button class="nav" data-d="-1" style="position:absolute;left:8px;top:calc(40% - 40px);z-index:3;background:rgba(255,255,255,.12);border:0;color:#fff;font-size:28px;width:48px;height:80px;border-radius:10px;cursor:pointer">‹</button>
          <button class="nav" data-d="1" style="position:absolute;right:8px;top:calc(40% - 40px);z-index:3;background:rgba(255,255,255,.12);border:0;color:#fff;font-size:28px;width:48px;height:80px;border-radius:10px;cursor:pointer">›</button>
          <div class="bar1" style="padding:10px 14px;display:flex;gap:6px;flex-shrink:0;max-height:48%;overflow:auto"></div></div>`;
        one.querySelectorAll('[data-d]').forEach(b => b.onclick = () => showOne(oneIdx + +b.dataset.d));
        const stage = one.querySelector('.st1'), info = one.querySelector('.bar1');
        let m = {};
        try { m = await RT.api(RT.galUrl(it, 'meta')); } catch (e) {
          items.splice(oneIdx, 1);          // недоступний файл — просто пропускаємо
          if (items.length) showOne(oneIdx); else one.innerHTML = '<span class="uirt-muted">Нічого не знайдено</span>';
          return;
        }
        if (items[oneIdx] !== it) return;
        m.id = it.gallery;
        const src = RT.galUrl(it, 'stream');
        stage.innerHTML = m.is_video ? `<video src="${src}" controls autoplay loop style="max-width:100%;max-height:100%"></video>`
          : m.file_ext === 'swf' ? '<div class="swf" style="width:100%;height:100%"></div>'
          : `<img src="${src}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;cursor:zoom-in">`;
        const swf = stage.querySelector('.swf');
        if (swf) RT.flash(swf, src);
        const img = stage.querySelector('img');
        if (img) {
          img.style.borderRadius = '8px';
          img.style.boxShadow = '0 10px 40px rgba(0,0,0,.5)';
          img.onclick = () => RT.viewer.open(items, oneIdx, feedHooks);
        }
        const bd = one.querySelector('.bd1');
        const bdSrc = m.is_video ? RT.galUrl(it, 'thumb') : src;
        const bi = new Image();
        bi.onload = () => { bd.style.backgroundImage = `url("${bdSrc}")`; bd.style.opacity = '1'; };
        bi.src = bdSrc;
        const vid = stage.querySelector('video');
        if (vid) { try { vid.volume = +(localStorage.getItem('gal_vol') ?? 1); vid.muted = localStorage.getItem('gal_muted') === 'true'; } catch (e) { /* */ } vid.onvolumechange = () => { try { localStorage.setItem('gal_vol', vid.volume); localStorage.setItem('gal_muted', vid.muted); } catch (e) { /* */ } }; }
        RT.galInfo(info, it, m, src, {
          counter: '',
          refresh: () => showOne(oneIdx),
          ...feedHooks,
          deleted: () => { items.splice(oneIdx, 1); if (items.length) showOne(oneIdx); else one.innerHTML = ''; },
        });
        S._meta = m;
        // наступна — наперед, щоб гортання було миттєвим
        const nx = items[(oneIdx + 1) % items.length];
        if (nx && nx !== it) { const pre = new Image(); pre.src = RT.galUrl(nx, 'thumb'); }
      }
      // клавіші як у стандартному: ← →, P — у пул (ще раз — наступний), Backspace — назад, відео: ↑↓ [ ] M пробіл
      keyH = e => {
        if (S.grid || ctx.editing || !one.isConnected || !one.offsetParent) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || document.querySelector('.uirt-viewer')) return;
        const vid = one.querySelector('video');
        if (e.key === 'ArrowRight') { e.preventDefault(); showOne(oneIdx + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); showOne(oneIdx - 1); }
        else if (e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          const m = S._meta || {};
          const pools = (m.pools || []).length ? m.pools : (m.subfolder ? [{ name: m.subfolder }] : []);
          if (!pools.length) { RT.toast(m.artist ? 'Ця робота не входить у жоден пул' : 'Цей файл не прив’язаний до автора — пулу немає', true); return; }
          const i = pools.findIndex(x => x.name === S.pool);
          enterPool(pools[(i + 1) % pools.length].name, m);
        }
        else if (e.key === 'Backspace' && hist.length) { e.preventDefault(); goBack(); }
        else if (vid) {
          if (e.key === 'ArrowUp') { e.preventDefault(); vid.volume = Math.min(1, vid.volume + .1); vid.muted = false; }
          else if (e.key === 'ArrowDown') { e.preventDefault(); vid.volume = Math.max(0, vid.volume - .1); }
          else if (e.key === '[' || e.key === 'j') vid.currentTime = Math.max(0, vid.currentTime - 10);
          else if (e.key === ']' || e.key === 'l') vid.currentTime = Math.min(vid.duration || 0, vid.currentTime + 10);
          else if (e.key === 'm' || e.key === 'M') vid.muted = !vid.muted;
          else if (e.key === ' ') { e.preventDefault(); vid.paused ? vid.play() : vid.pause(); }
        }
      };
      document.addEventListener('keydown', keyH);
      // свайп на телефоні
      let tx = 0, ty = 0;
      one.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
      one.addEventListener('touchend', e => {
        const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) showOne(oneIdx + (dx < 0 ? 1 : -1));
      }, { passive: true });

      if (p.listen) ctx.on('filter', () => { S.artist = null; S.pool = ''; drawBar(); load(); });
      drawBar();
      load();
      return () => { if (io) io.disconnect(); document.removeEventListener('keydown', keyH); };
    },
  };

  blocks['tag-suggestions'] = {
    label: 'Запропоновані теги', icon: '🏷', group: 'data',
    props: [
      { k: 'thumb', label: 'Розмір мініатюри, px', type: 'number', def: 56 },
      { k: 'by', label: 'Показувати, хто запропонував', type: 'bool', def: true },
      { k: 'empty', label: 'Текст, коли нічого немає', type: 'text', def: 'Нових пропозицій тегів немає' },
    ],
    async render(el, p, ctx) {
      if (!['moderator', 'admin'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let items;
      try { items = (await RT.api('/api/tag-suggestions')).items || []; } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const empty = () => `<div class="uirt-muted" style="padding:30px;text-align:center">✓ ${esc(p.empty)}</div>`;
      if (!items.length) { el.innerHTML = empty(); return; }
      const t = +p.thumb || 56;
      const what = s => s.action === 'remove' ? 'прибрати тег' : s.action === 'delete_tag' ? 'видалити тег з архіву' : 'додати тег';
      el.innerHTML = '<div style="display:flex;flex-direction:column;gap:6px">' + items.map(s => `<div class="uirt-card" data-s="${s.id}" style="display:flex;gap:12px;align-items:center;padding:8px 12px">
        ${s.file_id ? `<img src="/api/gallery/thumb/${s.file_id}" loading="lazy" data-v="${s.file_id}" style="width:${t}px;height:${t}px;object-fit:cover;border-radius:6px;cursor:zoom-in">` : ''}
        <div style="flex:1;min-width:0">${esc(what(s))} <b>${esc(s.tag_name)}</b> ${s.tag_usage != null ? `<span class="uirt-muted">(${s.tag_usage})</span>` : ''}
          ${p.by && s.by ? `<div class="uirt-muted" style="font-size:.8em">від ${esc(s.by)}${s.file_name ? ' · ' + esc(s.file_name) : ''}</div>` : ''}</div>
        ${s.can_decide === false ? '<span class="uirt-muted" style="font-size:.85em">чекає адміна</span>' :
          '<button class="uirt-btn" data-d="accept">✓</button><button class="uirt-btn ghost" data-d="reject">✕</button>'}</div>`).join('') + '</div>';
      el.querySelectorAll('[data-v]').forEach(i => i.onclick = () => RT.viewer.open([{ gallery: i.dataset.v }]));
      el.querySelectorAll('[data-s]').forEach(c => c.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => {
        c.querySelectorAll('button').forEach(x => x.disabled = true);
        try {
          await RT.api(`/api/tag-suggestions/${c.dataset.s}/${b.dataset.d}`, { method: 'POST' });
          c.remove();
          delete _cache.tags;
          if (!el.querySelector('[data-s]')) el.innerHTML = empty();
        } catch (e) { c.querySelectorAll('button').forEach(x => x.disabled = false); c.insertAdjacentHTML('beforeend', `<span class="uirt-err">${esc(e.message)}</span>`); }
      }));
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
      { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 },
      { k: 'tbSource', label: 'Панель: вибір бібліотеки (своя / підключені)', type: 'bool', def: false },
      { k: 'tbView', label: 'Панель: плитки / список, сортування, пошук', type: 'bool', def: false },
      { k: 'tbFavs', label: 'Панель: улюблене (★ теки, ♥ автори)', type: 'bool', def: false },
      { k: 'tbManage', label: 'Керування (модератори): нова тека, виділення, перенести, видалити, завантажити сюди', type: 'bool', def: false },
      { k: 'tbShare', label: 'Поділитися текою / мої посилання', type: 'bool', def: false },
      { k: 'tbExclude', label: 'Виключати теки зі сканування (адмін)', type: 'bool', def: false },
    ],
    render(el, p, ctx) {
      const root = String(p.root || '').replace(/^\/+|\/+$/g, '');
      const mod = ['moderator', 'admin'].includes(ctx.role), adm = ctx.role === 'admin';
      const S = { path: root, source: 'local', view: 'grid', sort: 'name', q: '', sel: new Set(), last: -1, excluded: new Set() };
      const api = (kind, path) => S.source === 'local' ? `/api/catalog/${kind}?path=${encodeURIComponent(path)}`
        : `/api/external-archives/${encodeURIComponent(S.source)}/catalog/${kind}?path=${encodeURIComponent(path)}`;
      const join = n => (S.path ? S.path + '/' : '') + n;
      let files = [], folders = [];

      const load = async () => {
        el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        let r;
        try {
          r = await RT.api(api('list', S.path));
          if (p.tbExclude && adm && S.source === 'local' && !S.path) {
            const ex = await RT.api('/api/catalog/excluded-folders').catch(() => []);
            S.excluded = new Set((Array.isArray(ex) ? ex : (ex.folders || [])).map(x => x.folder || x.name || x));
          }
        } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        files = r.files || []; folders = r.folders || [];
        S.sel.clear(); S.last = -1;
        draw();
      };

      const sorted = () => {
        const f = files.slice(), d = folders.slice();
        const by = { name: (a, b) => a.name.localeCompare(b.name), date: (a, b) => (b.mtime || 0) - (a.mtime || 0), size: (a, b) => (b.size || 0) - (a.size || 0) }[S.sort];
        return { f: f.sort(by), d: d.sort((a, b) => a.name.localeCompare(b.name)) };
      };

      const draw = async () => {
        const { f, d } = sorted();
        const local = S.source === 'local';
        let archives = [];
        if (p.tbSource) archives = await RT.cached('ext-archives', () => RT.api('/api/external-archives')).catch(() => []);
        // улюблене — те саме, що в стандартному: ★ теки + ♥ автори (їхні теки в корені своєї бібліотеки)
        let favs = [], favErr = '';
        const hearts = new Set();
        if (p.tbFavs) {
          const [ff, fa] = await Promise.all([
            RT.api('/api/fav-folders').catch(e => { favErr = e.message; return []; }),
            RT.hasApp('furry') ? RT.api('/api/favorite-artists').catch(e => { favErr = e.message; return []; }) : [],
          ]);
          (Array.isArray(fa) ? fa : []).forEach(a => { if (a.folder_name) hearts.add(a.folder_name); });
          favs = Array.isArray(ff) ? ff : [];
          const starred = new Set(favs.filter(x => (x.source || 'local') === 'local').map(x => x.rel_path));
          favs = favs.concat([...hearts].filter(h => !starred.has(h)).map(h => ({ source: 'local', rel_path: h, heart: true })));
        }
        const rel = S.path.slice(root.length).replace(/^\//, ''), parts = rel ? rel.split('/') : [];
        let acc = root;
        const crumbs = p.crumbs ? `<div class="uirt-crumbs"><a data-go="${esc(root)}">🏠 ${esc(root || 'Архів')}</a>` +
          parts.map(x => { acc = (acc ? acc + '/' : '') + x; return ` / <a data-go="${esc(acc)}">${esc(x)}</a>`; }).join('') + '</div>' : '';
        const favKey = x => (x.source || 'local') + ':' + (x.rel_path || x.path || '');
        const favSet = new Set(favs.filter(x => !x.heart).map(favKey));
        const heartAt = n => local && !S.path && hearts.has(n);
        const isFavDir = n => heartAt(n) || favSet.has(S.source + ':' + join(n));
        if (p.tbFavs) d.sort((a, b) => isFavDir(b.name) - isFavDir(a.name));   // улюблені першими; решта — за назвою
        const favMarks = n => !p.tbFavs ? '' : (local && !S.path && n.startsWith('@') && RT.hasApp('furry')
          ? `<b data-fh="${esc(n)}" title="${heartAt(n) ? 'Улюблений автор — клік, щоб прибрати' : 'Зробити улюбленим автором'}" style="cursor:pointer">${heartAt(n) ? '♥' : '♡'}</b> ` : '')
          + `<b data-ff="${esc(n)}" title="${favSet.has(S.source + ':' + join(n)) ? 'Улюблена тека — клік, щоб прибрати' : 'Додати теку в улюблені'}" style="cursor:pointer">${favSet.has(S.source + ':' + join(n)) ? '★' : '☆'}</b>`;
        const isFav = favSet.has(S.source + ':' + S.path);
        const tile = +p.tile ? `style="--tile:${+p.tile}px"` : '';
        const selMode = S.sel.size > 0;
        el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
            ${p.tbSource ? `<select class="uirt-input" data-src style="width:auto"><option value="local">📁 Моя бібліотека</option>${archives.map(a => `<option value="${esc(a.id)}">🔗 ${esc(a.label)}</option>`).join('')}</select>` : ''}
            ${p.tbView ? `<input class="uirt-input" data-q placeholder="Пошук у теці…" value="${esc(S.q)}" style="width:180px">
              <select class="uirt-input" data-sort style="width:auto"><option value="name">За назвою</option><option value="date">Нові спершу</option><option value="size">Більші спершу</option></select>
              <button class="uirt-btn ghost" data-view title="Плитки / список">${S.view === 'grid' ? '☰' : '▦'}</button>` : ''}
            ${p.tbFavs && S.path ? `<button class="uirt-btn ghost" data-favthis title="Додати цю теку в улюблені / прибрати">${isFav ? '★ В улюблених' : '☆ В улюблені'}</button>` : ''}
            ${p.tbFavs ? `<button class="uirt-btn ${S.showFavs ? '' : 'ghost'}" data-favs title="Показати улюблені теки">★ Улюблені${favs.length ? ' (' + favs.length + ')' : ''}</button>` : ''}
            ${p.tbShare && local && S.path ? '<button class="uirt-btn ghost" data-share>🔗 Поділитися текою</button>' : ''}
            ${p.tbShare && local ? '<button class="uirt-btn ghost" data-shares>Мої посилання</button>' : ''}
            ${p.tbManage && mod && local ? `<button class="uirt-btn ghost" data-mk>＋ Тека</button><label class="uirt-btn ghost" style="cursor:pointer">⬆ Завантажити сюди<input type="file" multiple hidden data-up></label>
              <button class="uirt-btn ghost" data-all>Виділити все</button>` : ''}</div>
          ${p.tbFavs && S.showFavs ? `<div class="uirt-card" style="margin-bottom:10px"><b>★ Улюблені теки</b>
            ${favs.length ? `<div class="uirt-grid" style="margin-top:8px">${favs.map((x, i) => `<div class="uirt-folder" data-fv="${i}"><span class="i">${x.heart ? '♥' : '⭐'}</span>${esc((x.rel_path || '').split('/').pop() || x.rel_path)}
              <span class="uirt-muted" style="font-size:.75em">${esc(x.source === 'local' || !x.source ? '' : '🔗 ' + (x.label || x.source))}${esc((x.rel_path || '').includes('/') ? ' ' + x.rel_path : '')}</span></div>`).join('')}</div>`
              : favErr ? '' : '<div class="uirt-muted" style="margin-top:6px">Поки порожньо — натисни ☆ на теці</div>'}
            ${favErr ? `<div class="uirt-err">Не вдалося отримати улюблене: ${esc(favErr)}</div>` : ''}</div>` : ''}
          ${selMode ? `<div class="uirt-card" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 12px;margin-bottom:8px;border-color:var(--u-accent)">
            <b>Виділено: ${S.sel.size}</b><button class="uirt-btn" data-mv>↪ Перенести…</button><button class="uirt-btn" data-del style="background:#c0392b">🗑 Видалити</button>
            <button class="uirt-btn ghost" data-clr>Зняти виділення</button><span class="uirt-muted" style="font-size:.82em">Shift — виділити підряд</span></div>` : ''}
          ${crumbs}
          ${S.view === 'list' ? '<div class="uirt-list">' : `<div class="uirt-grid" ${tile}>`}
          ${S.path !== root ? (S.view === 'list' ? `<div class="row" data-go="${esc(S.path.split('/').slice(0, -1).join('/'))}">⬑ Назад</div>` : `<div class="uirt-folder" data-go="${esc(S.path.split('/').slice(0, -1).join('/'))}"><span class="i">⬑</span>Назад</div>`) : ''}
          ${d.map((x, i) => {
            const key = 'd:' + join(x.name), on = S.sel.has(key), ex = S.excluded.has(x.name);
            const extra = (p.tbExclude && adm && local && !S.path ? `<b data-ex="${esc(x.name)}" title="${ex ? 'Повернути в сканування' : 'Виключити зі сканування'}" style="cursor:pointer">${ex ? '🚫' : '👁'}</b>` : '');
            return S.view === 'list'
              ? `<div class="row ${on ? 'on' : ''}" data-dir="${esc(x.name)}" data-k="${esc(key)}" data-n="${i}"><span>📁 ${esc(x.name)}${ex ? ' <span class="uirt-muted">(не сканується)</span>' : ''}</span><span style="white-space:nowrap">${favMarks(x.name)}${extra}</span></div>`
              : `<div class="uirt-folder" data-dir="${esc(x.name)}" data-k="${esc(key)}" data-n="${i}" style="position:relative;${on ? 'outline:3px solid var(--u-accent)' : ''}${ex ? ';opacity:.5' : ''}">${p.tbFavs ? `<span style="position:absolute;top:6px;right:8px;font-size:1.1em">${favMarks(x.name)}</span>` : ''}<span class="i">📁</span>${esc(x.name)}${extra}</div>`;
          }).join('')}
          ${f.map((x, i) => {
            const key = 'f:' + join(x.name), on = S.sel.has(key), n = d.length + i;
            const vid = VIDEO.test(x.name);
            return S.view === 'list'
              ? `<div class="row ${on ? 'on' : ''}" data-file="${i}" data-k="${esc(key)}" data-n="${n}"><span style="overflow:hidden;text-overflow:ellipsis">${vid ? '🎞' : '🖼'} ${esc(x.name)}</span><span class="uirt-muted" style="white-space:nowrap">${x.size ? Math.round(x.size / 1024) + ' КБ' : ''}</span></div>`
              : `<a class="uirt-tile" data-file="${i}" data-k="${esc(key)}" data-n="${n}" style="${on ? 'outline:3px solid var(--u-accent)' : ''}"><img data-th="${esc(api('thumb', join(x.name)))}" alt="">
                ${vid ? '<span class="vid">▶</span>' : ''}${x.is_favorite ? '<span class="vid" style="left:6px;right:auto">★</span>' : ''}${p.names ? `<span class="cap">${esc(x.name)}</span>` : ''}</a>`;
          }).join('')}</div>
          ${!f.length && !d.length ? '<div class="uirt-muted">Тека порожня</div>' : ''}`;
        el.querySelectorAll('img[data-th]').forEach(i => RT.thumb(i, i.dataset.th));
        const srcSel = el.querySelector('[data-src]');
        if (srcSel) { srcSel.value = S.source; srcSel.onchange = () => { S.source = srcSel.value; S.path = ''; load(); }; }
        const sortSel = el.querySelector('[data-sort]');
        if (sortSel) { sortSel.value = S.sort; sortSel.onchange = () => { S.sort = sortSel.value; draw(); }; }
        // пошук у теці — одразу, без Enter; не перемальовує (фокус лишається)
        const q = el.querySelector('[data-q]');
        if (q) {
          q.oninput = () => {
            S.q = q.value;
            const s = S.q.toLowerCase();
            el.querySelectorAll('[data-dir], [data-file]').forEach(n => {
              const name = n.dataset.dir || (f[+n.dataset.file] || {}).name || '';
              n.style.display = !s || name.toLowerCase().includes(s) ? '' : 'none';
            });
          };
          if (S.q) q.oninput();
        }
        el.querySelectorAll('[data-ff]').forEach(b => b.onclick = async e => {
          e.stopPropagation();
          try { await RT.api('/api/fav-folders', { method: 'POST', body: { path: join(b.dataset.ff), source: S.source } }); draw(); } catch (x) { RT.toast(x.message, true); }
        });
        el.querySelectorAll('[data-fh]').forEach(b => b.onclick = async e => {
          e.stopPropagation();
          try { await RT.api('/api/favorite-artists', { method: 'POST', body: { folder: b.dataset.fh, fav: !hearts.has(b.dataset.fh) } }); draw(); } catch (x) { RT.toast(x.message, true); }
        });
        el.querySelectorAll('[data-fv]').forEach(n => n.onclick = () => {
          const x = favs[+n.dataset.fv];
          S.source = x.source || 'local'; S.path = x.rel_path || ''; S.showFavs = false; S.q = ''; load();
        });
        const fvb = el.querySelector('[data-favs]');
        if (fvb) fvb.onclick = () => { S.showFavs = !S.showFavs; draw(); };
        const on = (sel, fn) => { const b = el.querySelector(sel); if (b) b.onclick = fn; };
        on('[data-view]', () => { S.view = S.view === 'grid' ? 'list' : 'grid'; draw(); });
        el.querySelectorAll('[data-go]').forEach(a => a.onclick = () => { S.path = a.dataset.go; S.q = ''; load(); });
        // клік: відкрити / з виділенням — виділити (Shift — підряд)
        const items = [...el.querySelectorAll('[data-n]')];
        const toggle = (node, e) => {
          const n = +node.dataset.n;
          if (e.shiftKey && S.last >= 0) {
            const [a, b] = [Math.min(S.last, n), Math.max(S.last, n)];
            items.filter(x => +x.dataset.n >= a && +x.dataset.n <= b).forEach(x => S.sel.add(x.dataset.k));
          } else if (S.sel.has(node.dataset.k)) S.sel.delete(node.dataset.k); else S.sel.add(node.dataset.k);
          S.last = n;
          draw();
        };
        el.querySelectorAll('[data-dir]').forEach(a => a.onclick = e => {
          if (e.target.dataset.ex) return;
          if (p.tbManage && mod && local && (S.sel.size || e.shiftKey || e.ctrlKey || e.metaKey)) { toggle(a, e); return; }
          S.path = join(a.dataset.dir); S.q = ''; load();
        });
        const viewItems = f.map(x => (x.id && local ? { gallery: x.id } : { path: join(x.name), ...(local ? {} : { url: api('file', join(x.name)) }) }));
        el.querySelectorAll('[data-file]').forEach(a => a.onclick = e => {
          if (p.tbManage && mod && local && (S.sel.size || e.shiftKey || e.ctrlKey || e.metaKey)) { toggle(a, e); return; }
          const it = viewItems[+a.dataset.file];
          RT.viewer.open(viewItems.map(v => v.url ? { url: v.url } : v), +a.dataset.file);
        });
        el.querySelectorAll('[data-ex]').forEach(b => b.onclick = async e => {
          e.stopPropagation();
          const name = b.dataset.ex, exclude = !S.excluded.has(name);
          if (exclude && !confirm(`Виключити «${name}» зі сканування? Файли лишаються на диску, просто архів їх не індексує.`)) return;
          try { await RT.api('/api/catalog/toggle-exclude', { method: 'POST', body: { folder: name, exclude } }); load(); } catch (x) { RT.toast(x.message, true); }
        });
        on('[data-favthis]', async () => { try { await RT.api('/api/fav-folders', { method: 'POST', body: { path: S.path, source: S.source } }); draw(); } catch (e) { RT.toast(e.message, true); } });
        on('[data-share]', async () => {
          try { const r = await RT.api('/api/shares', { method: 'POST', body: { folder: S.path } }); try { await navigator.clipboard.writeText(r.url); RT.toast('🔗 Посилання на теку скопійовано'); } catch (e) { prompt('Публічне посилання:', r.url); } }
          catch (e) { RT.toast(e.message, true); }
        });
        on('[data-shares]', async () => {
          let rows = [];
          try { rows = await RT.api('/api/shares'); } catch (e) { RT.toast(e.message, true); return; }
          const m = document.createElement('div');
          m.className = 'uirt-viewer'; m.style.background = 'rgba(0,0,0,.6)';
          m.innerHTML = `<div class="uirt-card" style="width:min(620px,94vw);max-height:80vh;overflow:auto;color:var(--u-text)"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>🔗 Мої посилання</b><button class="uirt-btn ghost" data-x>✕</button></div>
            ${rows.map(r => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--u-border)" data-s="${r.id}"><div style="flex:1;min-width:0;overflow-wrap:anywhere"><b>${r.kind === 'folder' ? '📁' : '🖼'} ${esc(r.path || '')}</b><div class="uirt-muted" style="font-size:.8em">${esc(r.url)} · переглядів ${r.views}</div></div>
              <button class="uirt-btn ghost" data-c="${esc(r.url)}">Копіювати</button><button class="uirt-btn ghost" data-r>✕</button></div>`).join('') || '<div class="uirt-muted">Посилань ще немає</div>'}</div>`;
          document.body.appendChild(m);
          m.onclick = e => { if (e.target === m) m.remove(); };
          m.querySelector('[data-x]').onclick = () => m.remove();
          m.querySelectorAll('[data-c]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.c).then(() => RT.toast('Скопійовано')).catch(() => prompt('Посилання:', b.dataset.c)));
          m.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => { const row = b.closest('[data-s]'); await RT.api('/api/shares/' + row.dataset.s, { method: 'DELETE' }).catch(e => RT.toast(e.message, true)); row.remove(); });
        });
        on('[data-mk]', async () => {
          const name = prompt('Назва нової теки:');
          if (!name) return;
          try { await RT.api('/api/catalog/mkdir', { method: 'POST', body: { path: join(name.trim()) } }); load(); } catch (e) { RT.toast(e.message, true); }
        });
        const up = el.querySelector('[data-up]');
        if (up) up.onchange = async () => {
          let ok = 0;
          for (const file of up.files) {
            const fd = new FormData(); fd.append('file', file); fd.append('folder', S.path);
            const r = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
            if (r.ok) ok++; else RT.toast(file.name + ': ' + ((await r.json().catch(() => ({}))).error || r.status), true);
          }
          RT.toast(`⬆ Завантажено: ${ok}`);
          load();
        };
        on('[data-all]', () => { items.forEach(x => S.sel.add(x.dataset.k)); draw(); });
        on('[data-clr]', () => { S.sel.clear(); draw(); });
        const selected = () => [...S.sel].map(k => ({ dir: k.startsWith('d:'), path: k.slice(2) }));
        on('[data-del]', async () => {
          const sel = selected();
          if (!confirm(`Видалити ${sel.length} (тек: ${sel.filter(x => x.dir).length})? Файли підуть у кошик.`)) return;
          try {
            const fl = sel.filter(x => !x.dir).map(x => x.path);
            for (let i = 0; i < fl.length; i += 25) { RT.toast(`Видаляю ${i} з ${fl.length}…`); await RT.api('/api/catalog/delete', { method: 'POST', body: { paths: fl.slice(i, i + 25) } }); }
            for (const x of sel.filter(y => y.dir)) await RT.api('/api/catalog/delete-folder', { method: 'POST', body: { path: x.path } });
            RT.toast('🗑 Готово'); load();
          } catch (e) { RT.toast(e.message, true); load(); }
        });
        on('[data-mv]', async () => {
          const dest = prompt('Куди перенести? Шлях теки від кореня архіву (напр. @wolf/Серія). Порожньо — у корінь.', S.path);
          if (dest === null) return;
          const paths = selected().map(x => x.path);
          try {
            for (let i = 0; i < paths.length; i += 25) { RT.toast(`Переношу ${i} з ${paths.length}…`); await RT.api('/api/catalog/move', { method: 'POST', body: { paths: paths.slice(i, i + 25), dest: dest.trim() } }); }
            RT.toast('↪ Перенесено'); load();
          } catch (e) { RT.toast(e.message, true); load(); }
        });
      };
      load();
    },
  };

  blocks.lang = {
    label: 'Мова', icon: '🌐', group: 'elem',
    desc: 'Перемикач мови інтерфейсу (той самий, що в стандартному)',
    props: [{ k: 'look', label: 'Вигляд', type: 'select', options: [['buttons', 'Кнопки UK / EN'], ['select', 'Випадний список']], def: 'buttons' },
      { k: 'label', label: 'Підпис перед (порожньо — без)', type: 'text', def: '' }],
    render(el, p) {
      const lab = p.label ? `<span class="uirt-muted" style="margin-right:6px">${esc(p.label)}</span>` : '';
      if (p.look === 'select') {
        el.innerHTML = `${lab}<select class="uirt-input" data-no-i18n style="width:auto">${RT.langs().map(l => `<option value="${l}" ${l === RT.lang ? 'selected' : ''}>${esc(RT.LANGS[l] || l)}</option>`).join('')}</select>`;
        el.querySelector('select').onchange = e => RT.setLang(e.target.value);
      } else { el.innerHTML = lab + RT.langSwitch(); RT.bindLang(el); }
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
        // асинхронна функція: у коді можна писати await (напр. await UIRT.api('/api/...'))
        const err = e => el.insertAdjacentHTML('beforeend', `<div class="uirt-err">JS: ${esc(e.message)}</div>`);
        try { new AsyncFn('el', 'ctx', 'UIRT', p.js)(el, ctx, RT).catch(err); }
        catch (e) { err(e); }
      } else if (p.js) {
        el.insertAdjacentHTML('beforeend', '<div class="uirt-muted" style="font-size:.8em">JS виконується в попередньому перегляді й готовому інтерфейсі</div>');
      }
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
        ${p.artist || !RT.hasApp('furry') ? '' : '<input class="uirt-input" data-k="artist" placeholder="Автор (порожньо — у корінь архіву)">'}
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
  // Застарілий: усе тепер є окремими блоками. Лишається, щоб не зламати вже
  // зібрані інтерфейси, але в палітрі його немає.
  blocks.standard = {
    label: 'Сторінка стандартного інтерфейсу', icon: '🧩', group: 'data', hidden: true,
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

  // ── адміністрування (ядро) ──────────────────────────────────────
  const ADM = ['admin'], MODR = ['moderator', 'admin'];
  const only = (el, ctx, roles) => {
    if (roles.includes(ctx.role)) return false;
    // «Кому видно» блоку тут не допоможе: самі дані сервер віддає лише цим ролям
    el.innerHTML = `<span class="uirt-muted">🔒 Ці дані архів показує лише ${roles.length === 1 ? 'адміну' : 'модераторам і адміну'}${ctx.editing ? ' — «Кому видно» блоку цього не змінює' : ''}</span>`;
    return true;
  };
  // права (core/permissions.py): адмін — усе; іншим — що відкрив адмін у «🛡 Права доступу»
  const needCap = (el, ctx, cap) => {
    if (RT.can(cap, ctx.role)) return false;
    el.innerHTML = `<span class="uirt-muted">🔒 Немає прав${ctx.editing ? ' — для цієї ролі їх відкриває адмін у блоці «🛡 Права доступу»' : ''}</span>`;
    return true;
  };
  const dt = s => { try { return new Date(s).toLocaleString(); } catch (e) { return s || ''; } };
  const sz = n => n > 1073741824 ? (n / 1073741824).toFixed(2) + ' ГБ' : n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.round((n || 0) / 1024) + ' КБ';
  const busy = async (btn, fn) => {
    btn.disabled = true;
    const t = btn.textContent;
    btn.textContent = '⏳';
    try { return await fn(); } catch (e) { alert(e.message); } finally { btn.disabled = false; btn.textContent = t; }
  };

  blocks.recent = {
    label: 'Останні файли', icon: '◎', group: 'admin',
    props: [
      { k: 'limit', label: 'Скільки', type: 'number', def: 50 },
      { k: 'view', label: 'Вигляд', type: 'select', options: [['list', 'Список'], ['tiles', 'Плитки']], def: 'list' },
      { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 },
    ],
    async render(el, p, ctx) {
      /* «Останні файли» — для всіх, хто увійшов */
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let rows;
      try { rows = await RT.api('/api/recent'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      rows = (rows || []).slice(0, Math.max(1, +p.limit || 50));
      const ids = rows.map(r => ({ gallery: r.id }));
      el.innerHTML = !rows.length ? '<span class="uirt-muted">Поки нічого</span>' : p.view === 'tiles'
        ? `<div class="uirt-grid" ${+p.tile ? `style="--tile:${+p.tile}px"` : ''}>${rows.map((r, i) => `<a class="uirt-tile" data-i="${i}"><img loading="lazy" src="/api/gallery/thumb/${r.id}" alt=""><span class="cap">@${esc(r.artist_name)}</span></a>`).join('')}</div>`
        : `<div class="uirt-list">${rows.map((r, i) => `<div class="row" data-i="${i}"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>@${esc(r.artist_name)}</b> ${esc(r.filename)}</span><span class="uirt-muted" style="white-space:nowrap">${esc(r.source || '')} · ${dt(r.downloaded_at)}</span></div>`).join('')}</div>`;
      el.querySelectorAll('[data-i]').forEach(x => x.onclick = () => RT.viewer.open(ids, +x.dataset.i));
    },
  };

  blocks.jobs = {
    label: 'Фонові задачі', icon: '⚙', group: 'admin',
    props: [
      { k: 'limit', label: 'Скільки останніх', type: 'number', def: 15 },
      { k: 'poll', label: 'Оновлювати, сек', type: 'number', def: 3 },
      { k: 'cancel', label: 'Кнопка «Скасувати»', type: 'bool', def: true },
    ],
    render(el, p, ctx) {
      if (only(el, ctx, MODR)) return;
      const ICON = { running: '⏳', pending: '🕒', done: '✓', failed: '✕', error: '✕', cancelled: '⊘' };
      const draw = async () => {
        let rows = [];
        try { rows = await RT.api('/api/jobs?limit=' + Math.max(1, +p.limit || 15)); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        el.innerHTML = rows.length ? '<div style="display:flex;flex-direction:column;gap:6px">' + rows.map(j => `<div class="uirt-card" style="padding:9px 12px">
          <div style="display:flex;gap:8px;align-items:center"><b>${ICON[j.status] || '•'} ${esc(j.title || j.type || 'задача')}</b>
            <span class="uirt-muted" style="font-size:.82em">${dt(j.created_at)}</span><span style="margin-left:auto">${j.progress != null ? j.progress + '%' : ''}</span>
            ${p.cancel && ['running', 'pending'].includes(j.status) ? `<button class="uirt-btn ghost" data-c="${j.id}">Скасувати</button>` : ''}</div>
          ${['running', 'pending'].includes(j.status) ? `<div style="height:4px;background:var(--u-border);border-radius:3px;margin-top:6px"><div style="height:100%;width:${+j.progress || 0}%;background:var(--u-accent);border-radius:3px"></div></div>` : ''}
          ${j.message || j.error ? `<div class="${j.error ? 'uirt-err' : 'uirt-muted'}" style="font-size:.85em;margin-top:4px">${esc(j.error || j.message)}</div>` : ''}</div>`).join('') + '</div>'
          : '<span class="uirt-muted">Задач ще не було</span>';
        el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => busy(b, async () => { await RT.api(`/api/jobs/${b.dataset.c}/cancel`, { method: 'POST' }); draw(); }));
      };
      draw();
      const t = !ctx.editing && +p.poll > 0 ? setInterval(draw, Math.max(1, +p.poll) * 1000) : null;
      return () => clearInterval(t);
    },
  };

  blocks.trash = {
    label: 'Кошик', icon: '🗑', group: 'admin',
    props: [
      { k: 'thumb', label: 'Мініатюри', type: 'bool', def: true },
      { k: 'empty', label: 'Кнопка «Очистити кошик» (адмін)', type: 'bool', def: true },
      { k: 'remove', label: 'Кнопка «Видалити назавжди» (адмін)', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (only(el, ctx, MODR)) return;
      const load = async () => {
        el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        let rows;
        try { rows = await RT.api('/api/trash'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const adm = RT.can('trash.purge', ctx.role);   // назавжди — адмін або кому відкрито
        // видалена тека — одним рядком
        const items = [], batches = {};
        rows.forEach(r => {
          if (r.folder_batch) {
            if (!batches[r.folder_batch]) { batches[r.folder_batch] = { batch: r.folder_batch, folder: r.folder_rel, n: 0, size: 0, at: r.deleted_at }; items.push(batches[r.folder_batch]); }
            batches[r.folder_batch].n++; batches[r.folder_batch].size += r.size_bytes || 0;
          } else items.push(r);
        });
        // скільки місця звільниться: лише файли, що справді лежать на диску
        let free = rows.filter(r => !r.missing).reduce((a, r) => a + (+r.size_bytes || 0), 0);
        el.innerHTML = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;flex-wrap:wrap"><b>${rows.length ? rows.length + ' у кошику' : ''}</b>
            ${rows.length ? `<span class="uirt-chip" data-free title="Стільки місця на диску звільнить очищення кошика">💾 звільнить ${sz(free)}</span>` : ''}
            ${p.empty && adm && rows.length ? '<button class="uirt-btn ghost" data-empty style="margin-left:auto">🗑 Очистити кошик</button>' : ''}</div>` +
          (items.length ? '<div style="display:flex;flex-direction:column;gap:6px">' + items.map((r, i) => `<div class="uirt-card" data-i="${i}" style="display:flex;gap:12px;align-items:center;padding:8px 12px">
            ${r.batch ? '<span style="font-size:1.8em">📁</span>' : p.thumb ? `<img src="/api/trash/${r.id}/thumb" loading="lazy" style="width:52px;height:52px;object-fit:cover;border-radius:6px;background:var(--u-border)">` : ''}
            <div style="flex:1;min-width:0"><div style="overflow-wrap:anywhere">${r.batch ? `<b>${esc(r.folder)}</b> · ${r.n} файлів` : esc(r.original_rel_path || r.name)}</div>
              <div class="uirt-muted" style="font-size:.8em">${sz(r.size || r.size_bytes)} · ${dt(r.at || r.deleted_at)}${r.missing ? ' · файлу вже немає на диску' : ''}</div></div>
            <button class="uirt-btn" data-a="restore">↩ Відновити</button>
            ${p.remove && adm ? '<button class="uirt-btn ghost" data-a="delete">✕</button>' : ''}</div>`).join('') + '</div>'
            : '<div class="uirt-muted" style="padding:30px;text-align:center">Кошик порожній</div>');
        el.querySelectorAll('[data-i]').forEach(c => c.querySelectorAll('[data-a]').forEach(b => b.onclick = () => busy(b, async () => {
          const r = items[+c.dataset.i], del = b.dataset.a === 'delete';
          if (del && !confirm('Видалити назавжди? Відновити вже не вийде.')) return;
          const base = r.batch ? `/api/trash/folder/${encodeURIComponent(r.batch)}` : `/api/trash/${r.id}`;
          await RT.api(del ? base : base + '/restore', { method: del ? 'DELETE' : 'POST' });
          c.remove();
          free -= r.batch ? r.size : (r.missing ? 0 : (+r.size_bytes || 0));
          const fe = el.querySelector('[data-free]');
          if (fe) fe.textContent = '💾 звільнить ' + sz(Math.max(0, free));
        })));
        const e = el.querySelector('[data-empty]');
        if (e) e.onclick = () => { if (confirm(`Очистити кошик? Усе в ньому буде видалено назавжди — звільниться ${sz(free)}.`)) busy(e, async () => { await RT.api('/api/trash/empty', { method: 'POST' }); load(); }); };
      };
      load();
    },
  };

  blocks.modlog = {
    label: 'Журнал модераторів', icon: '📜', group: 'admin',
    props: [
      { k: 'limit', label: 'Записів за раз', type: 'number', def: 50 },
      { k: 'active', label: 'Лише ті, що можна скасувати', type: 'bool', def: false },
      { k: 'undo', label: 'Кнопка «Скасувати дію»', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'modlog.view')) return;
      let offset = 0, user = '';
      el.innerHTML = '<div class="hd" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"></div><div class="ls" style="display:flex;flex-direction:column;gap:6px"></div><div class="uirt-more"></div>';
      const hd = el.querySelector('.hd'), ls = el.querySelector('.ls'), more = el.querySelector('.uirt-more');
      const load = async reset => {
        if (reset) { offset = 0; ls.innerHTML = ''; }
        let r;
        try { r = await RT.api(`/api/modlog?limit=${Math.max(1, +p.limit || 50)}&offset=${offset}${p.active ? '&active=1' : ''}${user ? '&user_id=' + user : ''}`); }
        catch (e) { more.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (reset) hd.innerHTML = `<b>${r.total} записів</b>` + ((r.moderators || []).length ? `<select class="uirt-input" style="width:auto;margin-left:auto"><option value="">Усі модератори</option>${r.moderators.map(m => `<option value="${m.id}" ${String(m.id) === user ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>` : '');
        const sel = hd.querySelector('select');
        if (sel) sel.onchange = () => { user = sel.value; load(true); };
        (r.items || []).forEach(e => {
          const c = document.createElement('div');
          c.className = 'uirt-card';
          c.style.cssText = 'padding:9px 12px;display:flex;gap:10px;align-items:center';
          c.innerHTML = `<div style="flex:1;min-width:0"><div><b>${esc(e.display_name || e.email || '')}</b> · ${esc(e.label || e.action || '')} ${esc(e.summary || '')}</div>
            <div class="uirt-muted" style="font-size:.8em">${dt(e.created_at)}${e.undone_at ? ` · скасовано ${esc(e.undone_by_name || '')}` : ''}${e.undo_error ? ' · ' + esc(e.undo_error) : ''}</div></div>
            ${p.undo && RT.can('modlog.undo', ctx.role) && e.undoable && !e.undone_at ? '<button class="uirt-btn ghost">↩ Скасувати</button>' : ''}`;
          const b = c.querySelector('button');
          if (b) b.onclick = () => { if (confirm('Скасувати цю дію модератора?')) busy(b, async () => { await RT.api(`/api/modlog/${e.id}/undo`, { method: 'POST' }); b.remove(); }); };
          ls.appendChild(c);
        });
        offset += (r.items || []).length;
        if (!r.total) more.innerHTML = '<div class="uirt-muted" style="padding:30px;text-align:center">Журнал порожній</div>';
        else more.innerHTML = offset < r.total ? `<button class="uirt-btn ghost">Ще (${r.total - offset})</button>` : '';
        const mb = more.querySelector('button');
        if (mb) mb.onclick = () => load(false);
      };
      load(true);
    },
  };

  blocks.permissions = {
    label: 'Права доступу', icon: '🛡', group: 'admin',
    desc: 'Хто (крім адміна) що може бачити й робити: користувачі, коди, ключі, кошик, журнал',
    props: [{ k: 'hint', label: 'Пояснення', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (ctx.role !== 'admin') { el.innerHTML = '<span class="uirt-muted">🔒 Права роздає лише адмін</span>'; return; }
      let d;
      try { d = await RT.api('/api/permissions'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const S = d.settings || {}, R = [['moderator', 'Модератори'], ['user', 'Користувачі']];
      const groups = [];
      d.caps.forEach(c => { let g = groups.find(x => x.name === c.group); if (!g) groups.push(g = { name: c.group, caps: [] }); g.caps.push(c); });
      el.innerHTML = (p.hint ? `<div class="uirt-muted" style="font-size:.85em;margin-bottom:10px">Адмін може все завжди. Тут — що відкрити модераторам і звичайним користувачам.
          Захист лишається: призначати адмінів, видаляти їх і міняти їм пароль може лише Творець. Блок у інтерфейсі все одно треба показати цій ролі («Кому видно»).</div>` : '') +
        `<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:.92em">
          <tr><th style="text-align:left;padding:6px"></th>${R.map(([, l]) => `<th style="padding:6px;white-space:nowrap">${l}</th>`).join('')}</tr>
          ${groups.map(g => `<tr><td colspan="${R.length + 1}" style="padding:12px 6px 4px;font-weight:700">${esc(g.name)}</td></tr>` +
            g.caps.map(c => `<tr style="border-top:1px solid var(--u-border)"><td style="padding:6px">${esc(c.label)}</td>${R.map(([r]) =>
              `<td style="text-align:center;padding:6px"><input type="checkbox" data-c="${esc(c.key)}" data-r="${r}" ${(S[c.key] || []).includes(r) ? 'checked' : ''}></td>`).join('')}</tr>`).join('')).join('')}
        </table></div>`;
      el.querySelectorAll('[data-c]').forEach(cb => cb.onchange = async () => {
        const k = cb.dataset.c;
        const roles = [...el.querySelectorAll(`[data-c="${k}"]`)].filter(x => x.checked).map(x => x.dataset.r);
        try { const r = await RT.api('/api/permissions', { method: 'POST', body: { [k]: roles } }); RT.permSettings = r.settings; RT.toast('✓ Збережено'); }
        catch (e) { cb.checked = !cb.checked; RT.toast(e.message, true); }
      });
    },
  };

  blocks.users = {
    label: 'Користувачі', icon: '👥', group: 'admin',
    props: [
      { k: 'showUser', label: 'Показувати звичайних користувачів', type: 'bool', def: true },
      { k: 'showModerator', label: 'Показувати модераторів', type: 'bool', def: true },
      { k: 'showAdmin', label: 'Показувати адмінів', type: 'bool', def: true },
      { k: 'search', label: 'Поле пошуку за іменем / поштою', type: 'bool', def: false },
      { k: 'count', label: 'Показувати, скільки їх', type: 'bool', def: false },
      { k: 'roles', label: 'Зміна ролі', type: 'bool', def: true },
      { k: 'password', label: 'Скидання пароля', type: 'bool', def: true },
      { k: 'remove', label: 'Видалення користувача', type: 'bool', def: true },
      { k: 'lastLogin', label: 'Останній вхід', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'users.view')) return;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/users/list-full'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const me = (ctx.user || {}).user_id;
        const show = { user: p.showUser !== false, moderator: p.showModerator !== false, admin: p.showAdmin !== false };
        rows = rows.filter(u => show[u.role] !== false);
        const q = (el._q || '').toLowerCase();
        const total = rows.length;
        if (q) rows = rows.filter(u => `${u.display_name || ''} ${u.email}`.toLowerCase().includes(q));
        el.innerHTML = (p.search || p.count ? `<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px">
            ${p.search ? `<input class="uirt-input" data-q placeholder="Пошук: ім'я або пошта" value="${esc(el._q || '')}" style="max-width:320px">` : ''}
            ${p.count ? `<span class="uirt-muted">${q ? rows.length + ' з ' : ''}${total}</span>` : ''}</div>` : '') +
          (rows.length ? '' : '<div class="uirt-muted">Нікого</div>') +
          '<div style="display:flex;flex-direction:column;gap:6px">' + rows.map(u => `<div class="uirt-card" data-u="${u.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:9px 12px">
          <div style="flex:1;min-width:180px"><b>${esc(u.display_name || u.email)}</b> ${u.is_owner ? '<span class="uirt-chip">творець</span>' : ''}
            <div class="uirt-muted" style="font-size:.8em">${esc(u.email)}${p.lastLogin && u.last_login_at ? ' · вхід ' + dt(u.last_login_at) : ''}</div></div>
          ${p.roles && RT.can('users.role', ctx.role) && !u.is_owner && u.id !== me && (ctx.role === 'admin' || u.role !== 'admin') ? `<select class="uirt-input" data-role style="width:auto">${[['user', 'користувач'], ['moderator', 'модератор'], ...(ctx.role === 'admin' ? [['admin', 'адмін']] : [])].map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`
            : `<span class="uirt-muted">${esc({ user: 'користувач', moderator: 'модератор', admin: 'адмін' }[u.role] || u.role)}</span>`}
          ${p.password && RT.can('users.password', ctx.role) && u.id !== me && (ctx.role === 'admin' || u.role !== 'admin') ? '<button class="uirt-btn ghost" data-pw>🔑 Пароль</button>' : ''}
          ${p.remove && RT.can('users.delete', ctx.role) && !u.is_owner && u.id !== me && (ctx.role === 'admin' || u.role !== 'admin') ? '<button class="uirt-btn ghost" data-del>✕</button>' : ''}</div>`).join('') + '</div>';
        el.querySelectorAll('[data-u]').forEach(c => {
          const id = c.dataset.u, u = rows.find(x => String(x.id) === id);
          const r = c.querySelector('[data-role]');
          if (r) r.onchange = async () => {
            try { await RT.api(`/api/users/${id}/role`, { method: 'POST', body: { role: r.value } }); if (show[r.value] === false) load(); } catch (e) { alert(e.message); r.value = u.role; }
          };
          const pw = c.querySelector('[data-pw]');
          if (pw) pw.onclick = () => {
            const v = prompt(`Новий пароль для ${u.email} (мінімум 8 символів):`);
            if (v) busy(pw, async () => { await RT.api(`/api/users/${id}/password`, { method: 'POST', body: { password: v } }); alert('Пароль змінено'); });
          };
          const d = c.querySelector('[data-del]');
          if (d) d.onclick = () => { if (confirm(`Видалити користувача ${u.email}?`)) busy(d, async () => { await RT.api(`/api/users/${id}`, { method: 'DELETE' }); c.remove(); }); };
        });
      };
      el._usersLoad = load;
      if (!el._usersInput) el.addEventListener('input', el._usersInput = e => {
        if (!e.target.matches('[data-q]')) return;
        el._q = e.target.value;
        clearTimeout(el._qt);
        el._qt = setTimeout(async () => { await el._usersLoad(); const i = el.querySelector('[data-q]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
      });
      load();
    },
  };

  blocks.apps = {
    label: 'Застосунки', icon: '🧩', group: 'admin',
    props: [
      { k: 'showUi', label: 'Показувати інтерфейси', type: 'bool', def: true },
      { k: 'desc', label: 'Описи', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      const adm = ctx.role === 'admin';   // список бачать усі, вмикати/вимикати — лише адмін
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/apps'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (!p.showUi) rows = rows.filter(a => a.type !== 'ui');
        el.innerHTML = (adm ? '<div class="uirt-muted" style="font-size:.85em;margin-bottom:8px">Увімкнення й вимкнення звичайних застосунків діє після перезапуску сервера; інтерфейсів — одразу.</div>' : '') + '<div style="display:flex;flex-direction:column;gap:6px">' +
          rows.map(a => `<div class="uirt-card" data-a="${esc(a.id)}" style="display:flex;gap:10px;align-items:center;padding:9px 12px">
          <div style="flex:1;min-width:0"><b>${esc(a.name)}</b> <span class="uirt-muted" style="font-size:.8em">v${esc(a.version)}${a.type === 'ui' ? ' · 🖥 інтерфейс' : ''}${a.active_ui ? ' · активний' : ''}</span>
            ${p.desc ? `<div class="uirt-muted" style="font-size:.82em">${esc(a.description)}</div>` : ''}${a.error ? `<div class="uirt-err">${esc(a.error)}</div>` : ''}</div>
          ${adm && a.type === 'ui' && a.status === 'enabled' && !a.active_ui ? '<button class="uirt-btn ghost" data-act>Зробити активним</button>' : ''}
          ${adm ? `<button class="uirt-btn ${a.status === 'enabled' ? 'ghost' : ''}" data-t>${a.status === 'enabled' ? 'Вимкнути' : 'Увімкнути'}</button>` : `<span class="uirt-muted" style="font-size:.85em">${a.status === 'enabled' ? '✓ увімкнено' : 'вимкнено'}</span>`}</div>`).join('') + '</div>';
        el.querySelectorAll('[data-a]').forEach(c => {
          const a = rows.find(x => x.id === c.dataset.a);
          const tg = c.querySelector('[data-t]');
          if (tg) tg.onclick = e => {
            if (a.status === 'enabled' && a.active_ui && !confirm('Це активний інтерфейс. Вимкнути? Архів покаже вибір інтерфейсу.')) return;
            busy(e.target, async () => {
              const r = await RT.api(`/api/apps/${a.id}/${a.status === 'enabled' ? 'disable' : 'enable'}`, { method: 'POST' });
              if (r && r.message) alert(r.message);
              load();
            });
          };
          const act = c.querySelector('[data-act]');
          if (act) act.onclick = () => busy(act, async () => { await RT.api('/api/ui/activate', { method: 'POST', body: { id: a.id } }); location.reload(); });
        });
      };
      load();
    },
  };

  blocks.settings = {
    label: 'Налаштування архіву', icon: '⚙', group: 'admin',
    props: [
      { k: 'title', label: 'Назва архіву', type: 'bool', def: true },
      { k: 'storage', label: 'Тека сховища', type: 'bool', def: false },
      { k: 'database', label: 'Підключення до бази', type: 'bool', def: false },
    ],
    async render(el, p, ctx) {
      if (only(el, ctx, ADM)) return;
      let c;
      try { c = await RT.api('/api/config'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const db = c.database || {};
      const f = (k, l, v, t = 'text') => `<div style="margin-bottom:8px"><div class="uirt-muted" style="font-size:.82em;margin-bottom:3px">${l}</div><input class="uirt-input" data-k="${k}" type="${t}" value="${esc(v ?? '')}"></div>`;
      el.innerHTML = '<form>' +
        (p.title ? f('title', 'Назва архіву (видно в шапці, вкладці, на телефоні)', (c.ui || {}).title) : '') +
        (p.storage ? f('path', 'Тека сховища (усередині контейнера)', (c.local || {}).path) : '') +
        (p.database ? `<div class="uirt-muted" style="margin:10px 0 6px">База даних — неправильні дані зупинять архів</div>
          ${f('host', 'Хост', db.host)}${f('port', 'Порт', db.port, 'number')}${f('user', 'Користувач', db.user)}${f('dbname', 'База', db.database)}${f('password', 'Пароль (порожньо — без змін)', '', 'password')}` : '') +
        '<button class="uirt-btn">💾 Зберегти</button> <span class="ok uirt-muted"></span></form>';
      const fm = el.querySelector('form'), ok = el.querySelector('.ok');
      const v = k => (fm.querySelector(`[data-k=${k}]`) || {}).value;
      fm.onsubmit = async e => {
        e.preventDefault();
        ok.textContent = '';
        try {
          if (p.title) await RT.api('/api/config', { method: 'POST', body: { ui: { title: v('title') } } });
          if (p.storage && v('path') !== (c.local || {}).path) {
            if (!confirm('Змінити теку сховища? Архів шукатиме файли в новому місці.')) return;
            await RT.api('/api/config', { method: 'POST', body: { storage_mode: 'local', local: { path: v('path') } } });
          }
          if (p.database && (v('host') !== db.host || +v('port') !== +db.port || v('user') !== db.user || v('dbname') !== db.database || v('password'))) {
            if (!confirm('Змінити підключення до бази? Якщо дані хибні, архів не запуститься.')) return;
            await RT.api('/api/config', { method: 'POST', body: { database: { host: v('host'), port: +v('port') || 3306, user: v('user'), database: v('dbname'), password: v('password') || '••••••••' } } });
          }
          ok.textContent = '✓ Збережено';
        } catch (x) { ok.innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      };
    },
  };

  blocks['access-keys'] = {
    label: 'Ключі доступу для інших архівів', icon: '🔑', group: 'admin',
    props: [
      { k: 'folders', label: 'Вибір тек для кожного ключа', type: 'bool', def: true },
      { k: 'usage', label: 'Коли й звідки користувались', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'keys.view')) return;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/external-access/keys'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const man = RT.can('keys.manage', ctx.role);
        el.innerHTML = `${man ? '<form style="display:flex;gap:6px;margin-bottom:10px"><input class="uirt-input" placeholder="Для кого ключ (напр. «Друг Вася»)"><button class="uirt-btn">＋ Створити ключ</button></form>' : ''}
          <div class="nk"></div><div style="display:flex;flex-direction:column;gap:6px">` + (rows.map(k => `<div class="uirt-card" data-k="${k.id}" style="padding:9px 12px">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>${esc(k.label)}</b>
            <span class="uirt-muted" style="font-size:.82em">створено ${dt(k.created_at)}${p.usage && k.last_used_at ? ` · востаннє ${dt(k.last_used_at)}${k.last_used_from ? ' з ' + esc(k.last_used_from) : ''}` : ''}</span>
            <span style="margin-left:auto;display:flex;gap:6px;align-items:center">
            <label style="display:flex;gap:4px;align-items:center;font-size:.85em"><input type="checkbox" data-on ${k.is_active ? 'checked' : ''} ${man ? '' : 'disabled'}> діє</label>
            ${p.folders ? '<button class="uirt-btn ghost" data-f>📁 Теки</button>' : ''}${man ? '<button class="uirt-btn ghost" data-del>✕</button>' : ''}</span></div>
          <div class="fl" style="display:none;margin-top:8px"></div></div>`).join('') || '<span class="uirt-muted">Ключів ще немає</span>') + '</div>';
        const fm = el.querySelector('form');
        if (fm) fm.onsubmit = async e => {
          e.preventDefault();
          try {
            const r = await RT.api('/api/external-access/keys', { method: 'POST', body: { label: fm.querySelector('input').value } });
            await load();
            el.querySelector('.nk').innerHTML = `<div class="uirt-card" style="margin-bottom:10px;border-color:var(--u-accent)">Новий ключ — скопіюй зараз, більше його не покажуть:
              <input class="uirt-input" readonly value="${esc(r.key)}" style="margin-top:6px;font-family:monospace" onclick="this.select()"></div>`;
          } catch (x) { alert(x.message); }
        };
        el.querySelectorAll('[data-k]').forEach(c => {
          const id = c.dataset.k;
          c.querySelector('[data-on]').onchange = e => RT.api(`/api/external-access/keys/${id}/toggle`, { method: 'POST', body: { enabled: e.target.checked } }).catch(x => alert(x.message));
          const kd = c.querySelector('[data-del]');
          if (kd) kd.onclick = async () => { if (confirm('Видалити ключ? Архів, що ним користувався, втратить доступ.')) { await RT.api(`/api/external-access/keys/${id}`, { method: 'DELETE' }).catch(x => alert(x.message)); load(); } };
          const fb = c.querySelector('[data-f]');
          if (fb) fb.onclick = async () => {
            const box = c.querySelector('.fl');
            if (box.style.display !== 'none') { box.style.display = 'none'; return; }
            box.style.display = '';
            const draw = async () => {
              let fs = [];
              try { fs = await RT.api(`/api/external-access/keys/${id}/folders`); } catch (x) { box.innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; return; }
              box.innerHTML = `${man ? '<div style="display:flex;gap:6px;margin-bottom:6px"><button class="uirt-btn ghost" data-all="show_all">Усі видно</button><button class="uirt-btn ghost" data-all="hide_all">Усі сховати</button></div>' : ''}
                <div class="uirt-chips">${fs.map(f => `<label class="uirt-chip ${f.hidden ? '' : 'on'}" style="cursor:pointer"><input type="checkbox" hidden data-fn="${esc(f.folder_name)}" ${f.hidden ? '' : 'checked'} ${man ? '' : 'disabled'}>${esc(f.folder_name)}</label>`).join('')}</div>
                <div class="uirt-muted" style="font-size:.8em">Підсвічені — видно за цим ключем</div>`;
              box.querySelectorAll('[data-fn]').forEach(i => i.onchange = async () => {
                i.parentElement.classList.toggle('on', i.checked);
                await RT.api(`/api/external-access/keys/${id}/folders/toggle`, { method: 'POST', body: { folder_name: i.dataset.fn, hide: !i.checked } }).catch(x => alert(x.message));
              });
              box.querySelectorAll('[data-all]').forEach(b => b.onclick = async () => { await RT.api(`/api/external-access/keys/${id}/folders/bulk`, { method: 'POST', body: { action: b.dataset.all } }).catch(x => alert(x.message)); draw(); });
            };
            draw();
          };
        });
      };
      load();
    },
  };

  blocks['connected-archives'] = {
    label: 'Підключені архіви', icon: '🔗', group: 'admin',
    props: [
      { k: 'add', label: 'Форма «Підключити архів»', type: 'bool', def: true },
      { k: 'status', label: 'Перевіряти, чи на зв’язку', type: 'bool', def: true },
      { k: 'access', label: 'Кнопка 🔑 «Хто бачить цей архів»', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      const isAdm = RT.can('archives.manage', ctx.role);   // список — усім (бачать ті архіви, до яких їм дали доступ); підключати — адмін
      const me = (ctx.user || {}).user_id;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/external-archives'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        el.innerHTML = (p.add && isAdm ? `<form class="uirt-card" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
            <input class="uirt-input" data-f="label" placeholder="Назва" style="width:160px"><input class="uirt-input" data-f="base_url" placeholder="https://адреса-архіву" style="flex:1;min-width:200px">
            <input class="uirt-input" data-f="access_key" placeholder="Ключ доступу від того архіву" style="flex:1;min-width:200px"><input class="uirt-input" data-f="my_identity" placeholder="Твій нік для чату (необов’язково)" style="width:200px">
            <button class="uirt-btn">＋ Підключити</button></form>` : '') +
          '<div style="display:flex;flex-direction:column;gap:6px">' + (rows.map(a => `<div class="uirt-card" data-a="${esc(a.id)}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:9px 12px">
            <div style="flex:1;min-width:0"><b>${esc(a.label)}</b>${a.added_by_user_id !== me ? ' <span class="uirt-muted" style="font-size:.8em">(дав доступ хтось інший)</span>' : ''} <span class="sts"></span><div class="uirt-muted" style="font-size:.82em">${esc(a.base_url)}${a.my_identity ? ' · ти: ' + esc(a.my_identity) : ''}</div></div>
            <label style="display:flex;gap:4px;align-items:center;font-size:.85em" title="Показувати його арти разом зі своїми"><input type="checkbox" data-comb ${a.include_in_combined ? 'checked' : ''}> у спільній стрічці</label>
            ${p.access !== false && a.added_by_user_id === me ? '<button class="uirt-btn ghost" data-acc title="Хто бачить цей архів">🔑 Хто бачить</button>' : ''}
            ${a.added_by_user_id === me ? '<button class="uirt-btn ghost" data-del>✕</button>' : ''}
            <div data-accbox style="display:none;flex-basis:100%"></div></div>`).join('') || '<span class="uirt-muted">Жодного архіву не підключено</span>') + '</div>';
        const fm = el.querySelector('form');
        if (fm) fm.onsubmit = async e => {
          e.preventDefault();
          const body = {};
          fm.querySelectorAll('[data-f]').forEach(i => body[i.dataset.f] = i.value.trim());
          try { await RT.api('/api/external-archives', { method: 'POST', body }); load(); } catch (x) { alert(x.message); }
        };
        el.querySelectorAll('[data-a]').forEach(c => {
          const id = c.dataset.a;
          c.querySelector('[data-comb]').onchange = e => RT.api(`/api/external-archives/${id}/toggle-combined`, { method: 'POST', body: { enabled: e.target.checked } }).catch(x => alert(x.message));
          const acc = c.querySelector('[data-acc]'), box = c.querySelector('[data-accbox]');
          if (acc) acc.onclick = async () => {
            if (box.style.display !== 'none') { box.style.display = 'none'; return; }
            box.style.display = ''; box.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
            try {
              const [users, ac] = await Promise.all([RT.api('/api/users/list'), RT.api(`/api/external-archives/${id}/access`)]);
              const granted = new Set(ac.granted_user_ids || []);
              box.innerHTML = `<div class="uirt-muted" style="font-size:.82em;margin:6px 0">Хто бачить цей архів (галочка — бачить):</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px">${users.map(u => `<label class="uirt-chip" style="cursor:pointer;gap:6px"><input type="checkbox" data-uid="${u.id}" ${granted.has(u.id) ? 'checked' : ''} ${u.id === me ? 'disabled' : ''}> ${esc(u.display_name || u.email)}${u.id === me ? ' (ти)' : ''}</label>`).join('')}</div>`;
              box.querySelectorAll('[data-uid]').forEach(cb => cb.onchange = async () => {
                const uid = +cb.dataset.uid;
                try {
                  if (cb.checked) await RT.api(`/api/external-archives/${id}/access`, { method: 'POST', body: { user_id: uid } });
                  else await RT.api(`/api/external-archives/${id}/access/${uid}`, { method: 'DELETE' });
                  RT.toast(cb.checked ? 'Доступ надано' : 'Доступ забрано');
                } catch (x) { cb.checked = !cb.checked; RT.toast(x.message, true); }
              });
            } catch (x) { box.innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
          };
          const dl = c.querySelector('[data-del]');
          if (dl) dl.onclick = async () => { if (confirm('Відключити цей архів?')) { await RT.api(`/api/external-archives/${id}`, { method: 'DELETE' }).catch(x => alert(x.message)); load(); } };
          if (p.status && !ctx.editing) RT.api(`/api/external-archives/${id}/status`).then(s => {
            c.querySelector('.sts').innerHTML = s && (s.active || s.ok) ? '<span style="color:#3ccf8e">● на зв’язку</span>' : `<span class="uirt-err">● ${esc((s && s.error) || 'недоступний')}</span>`;
          }).catch(x => { c.querySelector('.sts').innerHTML = `<span class="uirt-err">● ${esc(x.message)}</span>`; });
        });
      };
      load();
    },
  };

  blocks['tags-manage'] = {
    label: 'Теги — керування', icon: '🏷', group: 'admin',
    props: [
      { k: 'create', label: 'Створювати теги', type: 'bool', def: true },
      { k: 'remove', label: 'Видаляти теги з архіву (адмін; модератор — пропонує)', type: 'bool', def: true },
      { k: 'target', label: 'Клік по тегу — фільтр і перехід на сторінку (id)', type: 'text' },
      { k: 'pageSize', label: 'Тегів за раз', type: 'number', def: 200 },
    ],
    async render(el, p, ctx) {
      if (only(el, ctx, MODR)) return;
      const CAT = { character: 'Персонаж', species: 'Вид', general: 'Загальний', other: 'Інше' };
      const load = async () => {
        delete _cache.tags;
        let tags;
        try { tags = await RT.tags(); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <input class="uirt-input" data-q placeholder="Пошук тегу…" style="flex:1;min-width:180px">
            <select class="uirt-input" data-c style="width:auto"><option value="">Усі категорії</option>${Object.entries(CAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
            ${p.create ? `<form data-new style="display:flex;gap:6px"><input class="uirt-input" placeholder="Новий тег" style="width:160px"><select class="uirt-input" style="width:auto">${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${k === 'other' ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="uirt-btn">＋</button></form>` : ''}</div>
          <div class="uirt-muted st" style="font-size:.85em;margin-bottom:6px"></div><div class="ls" style="display:flex;flex-wrap:wrap;gap:6px"></div>`;
        const ls = el.querySelector('.ls'), q = el.querySelector('[data-q]'), c = el.querySelector('[data-c]');
        const draw = () => {
          const s = q.value.toLowerCase();
          const xs = tags.filter(t => (!c.value || t.category === c.value) && (!s || t.name.toLowerCase().includes(s)));
          el.querySelector('.st').textContent = `${xs.length} тегів`;
          ls.innerHTML = xs.slice(0, +p.pageSize || 200).map(t => `<span class="uirt-chip" data-t="${t.id}" title="${esc(CAT[t.category] || t.category)}">${esc(t.name)} <b>${t.usage_count || 0}</b>${p.remove ? ` <b data-x="${t.id}" style="cursor:pointer;color:#ff8080">×</b>` : ''}</span>`).join('');
          ls.querySelectorAll('[data-t]').forEach(x => x.onclick = e => {
            if (e.target.dataset.x) return;
            const t = tags.find(y => String(y.id) === x.dataset.t);
            ctx.setFilter({ tag_id: t.id, tag: t.name });
            if (p.target) ctx.go(p.target);
          });
          ls.querySelectorAll('[data-x]').forEach(x => x.onclick = async () => {
            const t = tags.find(y => String(y.id) === x.dataset.x);
            if (!confirm(ctx.role === 'admin' ? `Видалити тег «${t.name}» з усіх файлів (${t.usage_count || 0})?` : `Запропонувати адміну видалити тег «${t.name}»?`)) return;
            try { const r = await RT.api('/api/tags/' + t.id, { method: 'DELETE' }); RT.toast(r && r.suggested ? '✓ Запропоновано адміну' : '✓ Тег видалено'); load(); }
            catch (e) { RT.toast(e.message, true); }
          });
        };
        q.oninput = draw; c.onchange = draw;
        const fm = el.querySelector('[data-new]');
        if (fm) fm.onsubmit = async e => {
          e.preventDefault();
          const name = fm.querySelector('input').value.trim();
          if (!name) return;
          try { await RT.api('/api/tags', { method: 'POST', body: { name, category: fm.querySelector('select').value } }); RT.toast(`✓ «${name}» створено`); load(); }
          catch (x) { RT.toast(x.message, true); }
        };
        draw();
      };
      load();
    },
  };

  blocks['access-codes'] = {
    label: 'Коди запрошення (реєстрація)', icon: '🎟', group: 'admin',
    props: [{ k: 'used', label: 'Показувати використані й відкликані', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'codes.view')) return;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/access-codes'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (!p.used) rows = rows.filter(r => !r.used_at && !r.is_revoked);
        const man = RT.can('codes.manage', ctx.role);
        el.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px">${man ? '<button class="uirt-btn" data-gen>＋ Новий код</button>' : ''}
          <span class="uirt-muted" style="font-size:.85em">Код дає змогу зареєструватись один раз</span></div>` +
          (rows.map(r => `<div class="uirt-card" style="display:flex;gap:10px;align-items:center;padding:8px 12px;margin-bottom:6px;${r.used_at || r.is_revoked ? 'opacity:.55' : ''}">
            <code style="font-size:1.05em;flex:1">${esc(r.code)}</code>
            <span class="uirt-muted" style="font-size:.82em">${r.is_revoked ? 'відкликано' : r.used_at ? 'використав ' + esc(r.used_by_email || '') : 'вільний · ' + dt(r.created_at)}</span>
            ${!r.used_at && !r.is_revoked ? `<button class="uirt-btn ghost" data-cp="${esc(r.code)}">Копіювати</button>${man ? `<button class="uirt-btn ghost" data-rv="${r.id}">✕</button>` : ''}` : ''}</div>`).join('') || '<span class="uirt-muted">Кодів ще немає</span>');
        const gen = el.querySelector('[data-gen]');
        if (gen) gen.onclick = async () => { try { const r = await RT.api('/api/access-codes', { method: 'POST' }); navigator.clipboard?.writeText(r.code).catch(() => {}); RT.toast('✓ Код ' + r.code + ' (скопійовано)'); load(); } catch (e) { RT.toast(e.message, true); } };
        el.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.cp).then(() => RT.toast('Скопійовано')).catch(() => prompt('Код:', b.dataset.cp)));
        el.querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => { if (confirm('Відкликати код?')) { await RT.api('/api/access-codes/' + b.dataset.rv, { method: 'DELETE' }).catch(e => RT.toast(e.message, true)); load(); } });
      };
      load();
    },
  };

  blocks['password-requests'] = {
    label: 'Запити на скидання пароля', icon: '🔐', group: 'admin',
    props: [{ k: 'empty', label: 'Текст, коли запитів немає', type: 'text', def: 'Запитів немає' }],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'users.password')) return;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/password-requests'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        el.innerHTML = rows.map(r => `<div class="uirt-card" data-r="${r.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 12px;margin-bottom:6px">
          <div style="flex:1"><b>${esc(r.display_name || r.email)}</b> <span class="uirt-muted">${esc(r.email)}</span><div class="uirt-muted" style="font-size:.8em">${dt(r.created_at)}${r.ip ? ' · ' + esc(r.ip) : ''}</div></div>
          <button class="uirt-btn" data-set>🔑 Задати новий пароль</button><button class="uirt-btn ghost" data-no>Відхилити</button></div>`).join('') || `<span class="uirt-muted">${esc(p.empty)}</span>`;
        el.querySelectorAll('[data-r]').forEach(c => {
          const id = c.dataset.r;
          c.querySelector('[data-set]').onclick = async () => {
            const pw = prompt('Новий пароль (мінімум 8 символів) — передай його людині:');
            if (!pw) return;
            try { await RT.api(`/api/password-requests/${id}`, { method: 'POST', body: { action: 'set', password: pw } }); RT.toast('✓ Пароль задано'); load(); } catch (e) { RT.toast(e.message, true); }
          };
          c.querySelector('[data-no]').onclick = async () => { await RT.api(`/api/password-requests/${id}`, { method: 'POST', body: { action: 'reject' } }).catch(e => RT.toast(e.message, true)); load(); };
        });
      };
      load();
    },
  };

  blocks['trash-orphans'] = {
    label: 'Кошик — файли без запису', icon: '🧩', group: 'admin',
    props: [{ k: 'hint', label: 'Пояснення', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (needCap(el, ctx, 'orphans.view')) return;
      const load = async () => {
        let rows;
        try { rows = await RT.api('/api/trash/orphans'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        el.innerHTML = (p.hint ? '<div class="uirt-muted" style="font-size:.85em;margin-bottom:8px">Файли в кошику, про які база вже нічого не пам’ятає (напр. після збою). Їх можна повернути в архів або стерти.</div>' : '') +
          (rows.length && RT.can('orphans.manage', ctx.role) ? `<button class="uirt-btn" data-all style="margin-bottom:8px">↩ Повернути всі (${rows.length})</button>` : '') +
          (rows.map(r => {
            const name = r.name || r;
            return `<div class="uirt-card" data-n="${esc(name)}" style="display:flex;gap:10px;align-items:center;padding:8px 12px;margin-bottom:6px">
            <img src="/api/trash/orphans/thumb?name=${encodeURIComponent(name)}" loading="lazy" style="width:48px;height:48px;object-fit:cover;border-radius:6px;background:var(--u-border)">
            <div style="flex:1;overflow-wrap:anywhere">${esc(name)}${r.size ? ` <span class="uirt-muted">${sz(r.size)}</span>` : ''}</div>
            ${RT.can('orphans.manage', ctx.role) ? '<button class="uirt-btn ghost" data-rs>↩</button><button class="uirt-btn ghost" data-pg>✕</button>' : ''}</div>`;
          }).join('') || '<span class="uirt-muted">Таких файлів немає</span>');
        el.querySelectorAll('[data-n]').forEach(c => {
          const n = encodeURIComponent(c.dataset.n);
          if (!c.querySelector('[data-rs]')) return;
          c.querySelector('[data-rs]').onclick = async () => { try { await RT.api('/api/trash/orphans/restore?name=' + n, { method: 'POST' }); c.remove(); } catch (e) { RT.toast(e.message, true); } };
          c.querySelector('[data-pg]').onclick = async () => { if (confirm('Стерти назавжди?')) { try { await RT.api('/api/trash/orphans?name=' + n, { method: 'DELETE' }); c.remove(); } catch (e) { RT.toast(e.message, true); } } };
        });
        const all = el.querySelector('[data-all]');
        if (all) all.onclick = () => busy(all, async () => {
          for (const r of rows) await RT.api('/api/trash/orphans/restore?name=' + encodeURIComponent(r.name || r), { method: 'POST' }).catch(() => {});
          load();
        });
      };
      load();
    },
  };

  blocks.version = {
    label: 'Версія архіву', icon: 'ℹ', group: 'admin',
    props: [{ k: 'check', label: 'Перевіряти, чи є новіша', type: 'bool', def: true }],
    async render(el, p, ctx) {
      /* версія — усім; перевірка оновлень — лише адміну */
      const draw = async force => {
        el.innerHTML = '<span class="uirt-muted">Перевіряю…</span>';
        let v;
        const adm = ctx.role === 'admin';
        try { v = adm ? await RT.api('/api/version/check' + (force ? '?force=1' : '')) : await RT.api('/api/version'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const l = v.latest || {};
        if (!adm) p = { ...p, check: false };
        el.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>Збірка ${esc(v.build || '?')}</b> <span class="uirt-muted">${esc(v.short || '')}${v.date ? ' · ' + dt(v.date) : ''}</span>
          ${p.check ? (l.status === 'current' ? '<span style="color:#3ccf8e">✓ Актуальна</span>' : l.status === 'outdated' ? `<span style="color:#f0b429">⬆ Є новіша від ${dt(l.latest_date)} — онови контейнер</span>` : `<span class="uirt-muted">${esc(l.reason || 'Не вдалося перевірити')}</span>`) : ''}
          ${p.check ? '<button class="uirt-btn ghost" data-r>⟳ Перевірити</button>' : ''}</div>`;
        const r = el.querySelector('[data-r]');
        if (r) r.onclick = () => draw(true);
      };
      draw(false);
    },
  };

  blocks['mail-settings'] = {
    label: 'Пошта (листи для скидання пароля)', icon: '✉', group: 'admin',
    props: [{ k: 'hint', label: 'Пояснення', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (only(el, ctx, ADM)) return;
      let c;
      try { c = await RT.api('/api/config'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const m = c.mail || {};
      const f = (k, l, v, t = 'text') => `<div style="flex:1;min-width:180px"><div class="uirt-muted" style="font-size:.82em;margin-bottom:3px">${l}</div><input class="uirt-input" data-k="${k}" type="${t}" value="${esc(v ?? '')}"></div>`;
      el.innerHTML = (p.hint ? '<div class="uirt-muted" style="font-size:.85em;margin-bottom:8px">Без пошти людина, що забула пароль, надсилає запит адміну. З поштою — отримує лист з посиланням.</div>' : '') +
        `<form><div style="display:flex;gap:8px;flex-wrap:wrap">${f('host', 'SMTP-сервер', m.host)}${f('port', 'Порт', m.port, 'number')}
          <div style="min-width:140px"><div class="uirt-muted" style="font-size:.82em;margin-bottom:3px">Шифрування</div><select class="uirt-input" data-k="security">${['starttls', 'ssl', 'none'].map(x => `<option ${m.security === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${f('user', 'Логін', m.user)}${f('password', 'Пароль (порожньо — без змін)', '', 'password')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${f('from_addr', 'Від кого (адреса)', m.from_addr)}${f('base_url', 'Адреса архіву для посилань у листі', m.base_url)}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="uirt-btn">💾 Зберегти</button><button type="button" class="uirt-btn ghost" data-test>✉ Надіслати пробний лист</button><span class="ok uirt-muted"></span></div></form>`;
      const fm = el.querySelector('form');
      const collect = () => {
        const o = {};
        fm.querySelectorAll('[data-k]').forEach(i => { o[i.dataset.k] = i.value.trim(); });
        if (!o.password) o.password = null;
        return o;
      };
      fm.onsubmit = async e => {
        e.preventDefault();
        try { await RT.api('/api/config', { method: 'POST', body: { mail: collect() } }); fm.querySelector('.ok').textContent = '✓ Збережено'; } catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      };
      fm.querySelector('[data-test]').onclick = async () => {
        try { const r = await RT.api('/api/mail/test', { method: 'POST', body: { mail: collect() } }); fm.querySelector('.ok').textContent = '✓ ' + (r.message || 'Лист надіслано'); } catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      };
    },
  };

  // ── правила доступу: хто які теки бачить (логіка — core/access.py) ──
  const ACC_F = {
    name: ['Тека', 'Назва теки', ['contains', 'starts', 'ends', 'equals', 'glob'], 'text'],
    folders: ['Тека', 'Конкретні теки', null, 'folders'],
    kind: ['Тека', 'Тип теки', null, 'select', [['artist', 'тека автора'], ['other', 'звичайна тека']]],
    files: ['Тека', 'Файлів у теці', ['gt', 'lt'], 'number'],
    recent_days: ['Тека', 'Оновлювалась за останні (днів)', null, 'number'],
    artist_name: ['Автор', 'Нік автора (і інші назви)', ['contains', 'equals'], 'text'],
    tag: ['Автор', 'Тег у роботах автора', null, 'tag'],
    source: ['Автор', 'Джерело робіт', null, 'select', [['e621', 'лише e621'], ['inkbunny', 'лише Inkbunny'], ['manual', 'додано вручну'], ['mixed', 'кілька джерел']]],
    works: ['Автор', 'Робіт у автора', ['gt', 'lt'], 'number'],
    auto_update: ['Автор', 'Автооновлення автора', null, 'select', [[true, 'увімкнене'], [false, 'вимкнене']]],
    has_pools: ['Автор', 'Є пули / серії', null, 'select', [[true, 'так'], [false, 'ні']]],
    fav_artist: ['Автор', 'Автор у ♥ того, хто дивиться', null, 'select', [[true, 'так'], [false, 'ні']]],
    content: ['Вміст', 'Вміст теки', null, 'select', [['video', 'є відео'], ['flash', 'є флеш'], ['images_only', 'лише картинки']]],
    user: ['Хто', 'Користувач', null, 'users'],
    group: ['Хто', 'Група', null, 'groups'],
    role: ['Хто', 'Роль', null, 'select', [['user', 'користувач'], ['moderator', 'модератор']]],
    newbie_days: ['Хто', 'Зареєструвався не раніше ніж (днів тому)', null, 'number'],
    key: ['Хто', 'Ключ друга (федерація)', null, 'keys'],
  };
  const ACC_CMP = { contains: 'містить', starts: 'починається з', ends: 'закінчується на', equals: 'дорівнює', glob: 'шаблон (*, кома)', gt: 'більше ніж', lt: 'менше ніж' };
  const accDefault = field => {
    const [, , cmps, input, opts] = ACC_F[field];
    const c = { field };
    if (cmps) c.cmp = cmps[0];
    if (input === 'select') c.value = opts[0][0];
    else if (['folders', 'users', 'groups', 'keys'].includes(input)) c.value = [];
    else if (input === 'number') c.value = /days/.test(field) ? 30 : 10;
    else if (input === 'tag') { c.value = ''; c.pct = 10; c.category = 'any'; }
    else c.value = '';
    return c;
  };

  blocks['access-rules'] = {
    label: 'Правила доступу до тек', icon: '🛡', group: 'admin',
    props: [
      { k: 'groups', label: 'Вкладка «Групи»', type: 'bool', def: true },
      { k: 'view', label: 'Вкладка «Очима користувача»', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (only(el, ctx, ADM)) return;
      let st = null, tab = 'rules', edit = null, prevT = null;
      const reload = async () => { st = await RT.api('/api/access/state'); };
      const multi = (list, sel, key, onch) => {
        const s = new Set((sel || []).map(String));
        const w = document.createElement('select');
        w.multiple = true; w.className = 'uirt-input'; w.style.cssText = 'min-width:200px;height:90px';
        w.innerHTML = list.map(x => `<option value="${esc(String(x.id))}" ${s.has(String(x.id)) ? 'selected' : ''}>${esc(x[key] || x.name || x.id)}</option>`).join('');
        w.onchange = () => onch([...w.selectedOptions].map(o => isNaN(+o.value) ? o.value : +o.value));
        return w;
      };
      const leaf = (c, onDel) => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:6px;border:1px solid var(--u-border);border-radius:8px;margin-bottom:6px';
        const f = ACC_F[c.field] || ACC_F.name;
        row.innerHTML = `<label style="display:flex;gap:3px;align-items:center;font-size:.85em"><input type="checkbox" data-not ${c.not ? 'checked' : ''}> НЕ</label>
          <select class="uirt-input" data-field style="width:auto">${Object.entries(ACC_F).map(([k, x]) => `<option value="${k}" ${c.field === k ? 'selected' : ''}>${x[0]}: ${x[1]}</option>`).join('')}</select>
          ${f[2] ? `<select class="uirt-input" data-cmp style="width:auto">${f[2].map(k => `<option value="${k}" ${c.cmp === k ? 'selected' : ''}>${ACC_CMP[k]}</option>`).join('')}</select>` : ''}
          <span class="val" style="display:contents"></span><button class="uirt-btn ghost" data-del style="margin-left:auto">✕</button>`;
        const val = row.querySelector('.val');
        if (f[3] === 'text') val.innerHTML = `<input class="uirt-input" data-v value="${esc(c.value ?? '')}" style="flex:1;min-width:140px" placeholder="${c.cmp === 'glob' ? '*rabbit*, *bunny*' : 'текст'}">`;
        else if (f[3] === 'number') val.innerHTML = `<input class="uirt-input" type="number" data-v value="${esc(c.value ?? '')}" style="width:100px">`;
        else if (f[3] === 'select') val.innerHTML = `<select class="uirt-input" data-vs style="width:auto">${f[4].map(([v, l]) => `<option value='${JSON.stringify(v)}' ${String(c.value) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
        else if (f[3] === 'tag') val.innerHTML = `<input class="uirt-input" data-v value="${esc(c.value ?? '')}" style="width:140px" placeholder="тег"> у ≥ <input class="uirt-input" type="number" data-pct value="${c.pct ?? 10}" style="width:70px">% робіт,
          <select class="uirt-input" data-cat style="width:auto">${[['any', 'будь-який'], ['species', 'вид'], ['character', 'персонаж'], ['general', 'загальний']].map(([v, l]) => `<option value="${v}" ${(c.category || 'any') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
        else {
          const src = { folders: (st.folders || []).map(n => ({ id: n, name: n })), users: (st.users || []).filter(u => u.role !== 'admin'), groups: st.groups || [], keys: st.keys || [] }[f[3]];
          val.appendChild(multi(src, c.value, f[3] === 'keys' ? 'label' : 'name', v => { c.value = v; preview(); }));
        }
        row.querySelector('[data-not]').onchange = e => { c.not = e.target.checked; preview(); };
        row.querySelector('[data-field]').onchange = e => { const n = accDefault(e.target.value); Object.keys(c).forEach(k => delete c[k]); Object.assign(c, n); drawEdit(); };
        const cmp = row.querySelector('[data-cmp]');
        if (cmp) cmp.onchange = () => { c.cmp = cmp.value; preview(); };
        const v = row.querySelector('[data-v]');
        if (v) v.oninput = () => { c.value = v.type === 'number' ? (v.value === '' ? '' : +v.value) : v.value; preview(); };
        const vs = row.querySelector('[data-vs]');
        if (vs) vs.onchange = () => { c.value = JSON.parse(vs.value); preview(); };
        const pct = row.querySelector('[data-pct]');
        if (pct) pct.oninput = () => { c.pct = +pct.value || 1; preview(); };
        const cat = row.querySelector('[data-cat]');
        if (cat) cat.onchange = () => { c.category = cat.value; preview(); };
        row.querySelector('[data-del]').onclick = onDel;
        return row;
      };
      const groupBox = (g, depth, onDel) => {
        const box = document.createElement('div');
        box.style.cssText = depth ? 'border-left:3px solid var(--u-accent);padding-left:8px;margin:6px 0' : '';
        box.innerHTML = `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;flex-wrap:wrap">
          <label style="display:flex;gap:3px;align-items:center;font-size:.85em"><input type="checkbox" data-gnot ${g.not ? 'checked' : ''}> НЕ</label>
          <select class="uirt-input" data-op style="width:auto"><option value="and" ${g.op !== 'or' ? 'selected' : ''}>усі умови (І)</option><option value="or" ${g.op === 'or' ? 'selected' : ''}>будь-яка умова (АБО)</option></select>
          <button class="uirt-btn ghost" data-add>＋ умова</button>${depth < 2 ? '<button class="uirt-btn ghost" data-addg>＋ група умов</button>' : ''}
          ${onDel ? '<button class="uirt-btn ghost" data-delg>✕ група</button>' : ''}</div><div class="its"></div>`;
        const its = box.querySelector('.its');
        g.items = g.items || [];
        g.items.forEach((c, i) => its.appendChild(c.items ? groupBox(c, depth + 1, () => { g.items.splice(i, 1); drawEdit(); }) : leaf(c, () => { g.items.splice(i, 1); drawEdit(); })));
        if (!g.items.length) its.innerHTML = '<div class="uirt-muted" style="font-size:.85em">Без умов — правило стосується всіх тек і всіх людей</div>';
        box.querySelector('[data-op]').onchange = e => { g.op = e.target.value; preview(); };
        box.querySelector('[data-gnot]').onchange = e => { g.not = e.target.checked; preview(); };
        box.querySelector('[data-add]').onclick = () => { g.items.push(accDefault('name')); drawEdit(); };
        const ag = box.querySelector('[data-addg]');
        if (ag) ag.onclick = () => { g.items.push({ op: 'or', items: [accDefault('name')] }); drawEdit(); };
        const dg = box.querySelector('[data-delg]');
        if (dg) dg.onclick = onDel;
        return box;
      };
      const preview = () => {
        clearTimeout(prevT);
        prevT = setTimeout(async () => {
          const out = el.querySelector('.pv');
          if (!out || !edit) return;
          try { const r = await RT.api('/api/access/preview-rule', { method: 'POST', body: { cond: edit.cond } }); out.textContent = `Під умову підпадає тек: ${r.count}` + (r.folders.length ? ' — ' + r.folders.slice(0, 12).join(', ') + (r.count > 12 ? '…' : '') : ''); }
          catch (e) { out.textContent = e.message; }
        }, 400);
      };
      const drawEdit = () => {
        const body = el.querySelector('.body');
        body.innerHTML = `<div class="uirt-card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
            <input class="uirt-input" data-name value="${esc(edit.name || '')}" placeholder="Назва правила" style="flex:1;min-width:200px">
            <select class="uirt-input" data-act style="width:auto"><option value="show" ${edit.action !== 'hide' ? 'selected' : ''}>✓ ПОКАЗАТИ</option><option value="hide" ${edit.action === 'hide' ? 'selected' : ''}>✕ СХОВАТИ</option></select>
            <span>теки, де:</span></div><div class="tree"></div>
          <div class="pv uirt-muted" style="font-size:.85em;margin:8px 0"></div>
          <div style="display:flex;gap:8px"><button class="uirt-btn" data-save>💾 Зберегти правило</button><button class="uirt-btn ghost" data-cancel>Скасувати</button></div></div>`;
        body.querySelector('.tree').appendChild(groupBox(edit.cond, 0, null));
        body.querySelector('[data-name]').oninput = e => { edit.name = e.target.value; };
        body.querySelector('[data-act]').onchange = e => { edit.action = e.target.value; };
        body.querySelector('[data-cancel]').onclick = () => { edit = null; draw(); };
        body.querySelector('[data-save]').onclick = async () => {
          try { await RT.api('/api/access/rules', { method: 'POST', body: edit }); edit = null; await reload(); RT.toast('✓ Правило збережено'); draw(); }
          catch (e) { RT.toast(e.message, true); }
        };
        preview();
      };
      const draw = () => {
        el.innerHTML = `<div style="display:flex;gap:6px;margin-bottom:10px">${[['rules', 'Правила'], ...(p.groups ? [['groups', 'Групи']] : []), ...(p.view ? [['view', '👁 Очима користувача']] : [])]
          .map(([k, l]) => `<button class="uirt-btn ${tab === k ? '' : 'ghost'}" data-tab="${k}">${l}</button>`).join('')}
          <button class="uirt-btn ghost" data-ref style="margin-left:auto" title="Перерахувати, хто що бачить">⟳</button></div><div class="body"></div>`;
        el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; edit = null; draw(); });
        el.querySelector('[data-ref]').onclick = async () => { await RT.api('/api/access/refresh', { method: 'POST' }).catch(() => {}); RT.toast('⟳ Перераховано'); };
        const body = el.querySelector('.body');
        if (tab === 'rules') {
          if (edit) { drawEdit(); return; }
          const rules = st.rules || [];
          body.innerHTML = `<div class="uirt-muted" style="font-size:.85em;margin-bottom:8px">Правила йдуть згори вниз — нижче перекриває вище. Адмін бачить усе завжди.${st.overrides ? ` Ручних винятків на теках: ${st.overrides}.` : ''}</div>` +
            rules.map((r, i) => `<div class="uirt-card" data-r="${r.id}" style="display:flex;gap:8px;align-items:center;padding:8px 12px;margin-bottom:6px;${r.enabled ? '' : 'opacity:.5'}">
              <b style="color:${r.action === 'hide' ? '#ff8080' : '#3ccf8e'}">${r.action === 'hide' ? '✕' : '✓'}</b><span style="flex:1">${esc(r.name || 'Без назви')}</span>
              <label style="display:flex;gap:4px;align-items:center;font-size:.85em"><input type="checkbox" data-en ${r.enabled ? 'checked' : ''}> діє</label>
              <button class="uirt-btn ghost" data-up ${i ? '' : 'disabled'}>↑</button><button class="uirt-btn ghost" data-dn ${i < rules.length - 1 ? '' : 'disabled'}>↓</button>
              <button class="uirt-btn ghost" data-ed>✎</button><button class="uirt-btn ghost" data-x>✕</button></div>`).join('') +
            '<button class="uirt-btn" data-new>＋ Нове правило</button>';
          body.querySelector('[data-new]').onclick = () => { edit = { name: '', action: 'hide', enabled: true, cond: { op: 'and', items: [accDefault('name')] } }; drawEdit(); };
          const order = async ids => { await RT.api('/api/access/rules/order', { method: 'POST', body: { ids } }).catch(e => RT.toast(e.message, true)); await reload(); draw(); };
          body.querySelectorAll('[data-r]').forEach((c, i) => {
            const r = rules[i];
            c.querySelector('[data-ed]').onclick = () => { edit = JSON.parse(JSON.stringify(r)); edit.cond = edit.cond || { op: 'and', items: [] }; drawEdit(); };
            c.querySelector('[data-x]').onclick = async () => { if (confirm(`Видалити правило «${r.name}»?`)) { await RT.api('/api/access/rules/' + r.id, { method: 'DELETE' }).catch(e => RT.toast(e.message, true)); await reload(); draw(); } };
            c.querySelector('[data-en]').onchange = async e => { await RT.api('/api/access/rules', { method: 'POST', body: { ...r, enabled: e.target.checked } }).catch(x => RT.toast(x.message, true)); await reload(); draw(); };
            c.querySelector('[data-up]').onclick = () => { const ids = rules.map(x => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; order(ids); };
            c.querySelector('[data-dn]').onclick = () => { const ids = rules.map(x => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; order(ids); };
          });
        } else if (tab === 'groups') {
          const users = (st.users || []).filter(u => u.role !== 'admin');
          body.innerHTML = (st.groups || []).map(g => `<div class="uirt-card" data-g="${g.id}" style="margin-bottom:8px"><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
              <input class="uirt-input" data-gn value="${esc(g.name)}" style="flex:1"><button class="uirt-btn" data-gs>💾</button><button class="uirt-btn ghost" data-gx>✕</button></div><div class="mm"></div></div>`).join('') +
            '<button class="uirt-btn" data-gnew>＋ Нова група</button>';
          body.querySelectorAll('[data-g]').forEach(c => {
            const g = st.groups.find(x => String(x.id) === c.dataset.g);
            let members = g.members || [];
            c.querySelector('.mm').appendChild(multi(users, members, 'name', v => { members = v; }));
            c.querySelector('[data-gs]').onclick = async () => { try { await RT.api('/api/access/groups', { method: 'POST', body: { id: g.id, name: c.querySelector('[data-gn]').value, members } }); await reload(); RT.toast('✓ Збережено'); } catch (e) { RT.toast(e.message, true); } };
            c.querySelector('[data-gx]').onclick = async () => { if (confirm(`Видалити групу «${g.name}»?`)) { await RT.api('/api/access/groups/' + g.id, { method: 'DELETE' }).catch(e => RT.toast(e.message, true)); await reload(); draw(); } };
          });
          body.querySelector('[data-gnew]').onclick = async () => { const n = prompt('Назва групи:'); if (!n) return; await RT.api('/api/access/groups', { method: 'POST', body: { name: n, members: [] } }).catch(e => RT.toast(e.message, true)); await reload(); draw(); };
        } else {
          body.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:10px"><select class="uirt-input" data-who style="width:auto"><option value="">— кого перевірити —</option>
            ${(st.users || []).map(u => `<option value="u${u.id}">👤 ${esc(u.name)} (${esc(u.role)})</option>`).join('')}${(st.keys || []).map(k => `<option value="k${k.id}">🔑 ${esc(k.label)}</option>`).join('')}</select></div><div class="vw"></div>`;
          body.querySelector('[data-who]').onchange = async e => {
            const v = e.target.value, vw = body.querySelector('.vw');
            if (!v) { vw.innerHTML = ''; return; }
            try {
              const r = await RT.api(`/api/access/view?${v[0] === 'u' ? 'user_id' : 'key_id'}=${v.slice(1)}`);
              vw.innerHTML = `<div style="margin-bottom:6px">Бачить <b>${r.visible}</b> з ${r.total} тек</div>` + r.items.map(x => `<div style="display:flex;gap:8px;padding:3px 0"><b style="color:${x.visible ? '#3ccf8e' : '#ff8080'}">${x.visible ? '✓' : '✕'}</b> ${esc(x.folder)} <span class="uirt-muted" style="font-size:.82em">— ${esc(x.reason || '')}</span></div>`).join('');
            } catch (x) { vw.innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
          };
        }
      };
      try { await reload(); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      draw();
    },
  };

  // ── блоки застосунків ───────────────────────────────────────────
  // Кожен застосунок сам приносить свої блоки (manifest: "ui_blocks": ["ui/blocks.js"]).
  // Вимкнений застосунок — немає й його блоків: ні в палітрі, ні в готовому інтерфейсі.
  RT.enabledApps = [];
  RT.hasApp = id => RT.enabledApps.includes(id);
  RT.loadAppBlocks = () => RT.cached('appblocks', async () => {
    let r = { apps: [], scripts: [] };
    try { r = await RT.api('/api/ui/blocks'); } catch (e) { console.warn('Блоки застосунків:', e); }
    RT.enabledApps = r.apps || [];
    for (const sc of r.scripts || []) {
      const before = new Set(Object.keys(blocks)), beforeA = new Set(Object.keys(actions));
      await new Promise(res => {
        const el = document.createElement('script');
        el.src = sc.url;
        el.onload = el.onerror = res;
        document.head.appendChild(el);
      });
      Object.keys(blocks).filter(k => !before.has(k)).forEach(k => { blocks[k].app = blocks[k].app || sc.app; blocks[k].appName = sc.name; });
      Object.keys(actions).filter(k => !beforeA.has(k)).forEach(k => { actions[k].app = actions[k].app || sc.app; actions[k].appName = sc.name; });
    }
    return r;
  });

  // ── розкладка ──────────────────────────────────────────────────────
  let _seq = 0;
  RT.uid = (pre = 'b') => pre + Date.now().toString(36) + (_seq++).toString(36);

  RT.normalize = function (l) {
    l = (l && typeof l === 'object') ? JSON.parse(JSON.stringify(l)) : {};
    _seenIds.clear();
    l.theme = { ...RT.defaultTheme, ...(l.theme || {}) };
    l.css = l.css || ''; l.js = l.js || '';
    if (!Array.isArray(l.pages)) l.pages = [];
    if (!l.pages.length && l.base !== 'standard') l.pages = [{ id: 'home', title: 'Головна', blocks: [] }];
    l.pages.forEach((pg, i) => {
      pg.id = pg.id || ('p' + i); pg.title = pg.title || pg.id;
      pg.blocks = (pg.blocks || []).filter(b => b && b.type);
      fix(pg.blocks);
    });
    return l;
  };
  // однакові id блоків (зі старих копій сторінок/шаблонів) плутали сторінки й вкладки — робимо унікальними
  const _seenIds = new Set();
  function fix(list) {
    list.forEach(b => {
      if (!b.id || _seenIds.has(b.id)) b.id = RT.uid();
      _seenIds.add(b.id);
      b.props = b.props || {}; b.cols = b.cols || 12;
      if (b.children) fix(b.children = b.children.filter(x => x && x.type));
    });
  }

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
  // де стоїть блок у сітці з 12 колонок: «по центру» — однаково місця зліва й справа
  RT.gridColumn = b => {
    const n = Math.min(12, Math.max(1, +b.cols || 12));
    if (b.place === 'center' && n < 12) return `${Math.floor((12 - n) / 2) + 1} / span ${n}`;
    if (b.place === 'right' && n < 12) return `${13 - n} / span ${n}`;
    return `span ${n}`;
  };
  RT.renderBlock = function (el, b, ctx) {
    if (el._cleanup) { try { el._cleanup(); } catch (e) { /* */ } el._cleanup = null; }
    const d = blocks[b.type];
    el.innerHTML = '';
    el.className = 'uirt-block' + (b.card ? ' uirt-card' : '') + (b.hideMobile ? ' hide-m' : '') + (b.inner ? ' uirt-inner-center' : '') + (b.cls ? ' ' + b.cls : '');
    el.style.cssText = `grid-column:${RT.gridColumn(b)};` + (+b.maxw > 0 ? `max-width:${+b.maxw}px;width:100%;justify-self:${b.place === 'center' ? 'center' : b.place === 'right' ? 'end' : 'start'};` : '') + (b.style || '');
    el.dataset.bid = b.id;
    if (!d) {
      // блок вимкненого (або видаленого) застосунку: у готовому інтерфейсі — нічого
      if (ctx && ctx.editing) el.innerHTML = `<div class="uirt-muted">Блок «${esc(b.type)}» — його застосунок вимкнений або видалений</div>`;
      else el.style.display = 'none';
      return;
    }
    try {
      const r = d.render(el, RT.blockProps(b), ctx, b);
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

  // Вхід / реєстрація (за кодом допуску) / забули пароль / нове посилання для скидання — як у стандартному
  RT.renderLogin = async function (root, layout) {
    const name = await RT.siteName();
    let me = {};
    try { me = await RT.api('/api/auth/me'); } catch (e) { /* */ }
    const first = me && me.any_users_exist === false;
    const resetToken = new URLSearchParams(location.search).get('reset');
    let tab = resetToken ? 'reset' : first ? 'register' : 'login';
    const draw = () => {
      const T = (k, l) => `<button type="button" data-tab="${k}" class="uirt-btn ${tab === k ? '' : 'ghost'}" style="flex:1">${l}</button>`;
      root.innerHTML = `<div class="uirt-login"><form class="uirt-card" autocomplete="on">
        <div style="font-size:1.4em;font-weight:700;margin-bottom:6px">${esc(name)}</div>
        ${tab === 'reset' ? '' : `<div style="display:flex;gap:6px;margin-bottom:4px">${T('login', 'Вхід')}${T('register', 'Реєстрація')}</div>`}
        ${tab === 'login' ? `
          <input class="uirt-input" type="email" name="email" placeholder="Email" required autocomplete="username">
          <input class="uirt-input" type="password" name="password" placeholder="Пароль" required autocomplete="current-password">
          <button class="uirt-btn">Увійти</button>
          <a href="#" data-tab="forgot" style="font-size:.85em;text-align:center">Забули пароль?</a>` : ''}
        ${tab === 'register' ? `
          ${first ? '<div class="uirt-muted" style="font-size:.85em">Ти перший — станеш адміністратором, код не потрібен.</div>' : ''}
          <input class="uirt-input" name="display_name" placeholder="Ім’я (як тебе показувати)" autocomplete="nickname">
          <input class="uirt-input" type="email" name="email" placeholder="Email" required autocomplete="username">
          <input class="uirt-input" type="password" name="password" placeholder="Пароль (мінімум 8 символів)" required minlength="8" autocomplete="new-password">
          <input class="uirt-input" name="access_code" placeholder="Код допуску${first ? ' (не потрібен)' : ''}" ${first ? '' : 'required'} autocomplete="off">
          <button class="uirt-btn">Зареєструватися</button>
          ${first ? '' : '<div class="uirt-muted" style="font-size:.8em">Код допуску дає адміністратор архіву.</div>'}` : ''}
        ${tab === 'forgot' ? `
          <div class="uirt-muted" style="font-size:.85em">Впиши свою пошту — прийде посилання для нового пароля (або запит піде адміністратору).</div>
          <input class="uirt-input" type="email" name="email" placeholder="Email" required autocomplete="username">
          <button class="uirt-btn">Надіслати</button>
          <a href="#" data-tab="login" style="font-size:.85em;text-align:center">← Назад до входу</a>` : ''}
        ${tab === 'reset' ? `
          <div class="uirt-muted" style="font-size:.85em">Новий пароль</div>
          <input class="uirt-input" type="password" name="password" placeholder="Новий пароль (мінімум 8 символів)" required minlength="8" autocomplete="new-password">
          <input class="uirt-input" type="password" name="password2" placeholder="Ще раз" required minlength="8" autocomplete="new-password">
          <button class="uirt-btn">Зберегти пароль</button>` : ''}
        <div class="uirt-err"></div><div class="uirt-ok" style="color:#3ccf8e;font-size:.9em"></div>
        <div style="display:flex;justify-content:center;margin-top:4px">${RT.langSwitch('uirt-btn')}</div></form></div>`;
      const f = root.querySelector('form');
      RT.bindLang(f);
      f.querySelectorAll('[data-tab]').forEach(b => b.onclick = e => { e.preventDefault(); tab = b.dataset.tab; draw(); });
      f.onsubmit = async e => {
        e.preventDefault();
        const err = f.querySelector('.uirt-err'), ok = f.querySelector('.uirt-ok'), btn = f.querySelector('button:not([data-tab])');
        err.textContent = ''; ok.textContent = '';
        const v = k => (f.elements[k] ? f.elements[k].value.trim() : '');
        btn.disabled = true;
        try {
          if (tab === 'login') {
            await RT.api('/api/auth/login', { method: 'POST', body: { email: v('email'), password: f.elements.password.value } });
            location.reload();
          } else if (tab === 'register') {
            await RT.api('/api/auth/register', { method: 'POST', body: { email: v('email'), password: f.elements.password.value, display_name: v('display_name'), access_code: v('access_code') } });
            location.reload();
          } else if (tab === 'forgot') {
            const r = await RT.api('/api/auth/forgot', { method: 'POST', body: { email: v('email') } });
            ok.textContent = (r && r.message) || 'Готово';
          } else if (tab === 'reset') {
            if (f.elements.password.value !== f.elements.password2.value) throw new Error('Паролі не однакові');
            await RT.api('/api/auth/reset', { method: 'POST', body: { token: resetToken, password: f.elements.password.value } });
            history.replaceState(null, '', location.pathname);
            tab = 'login'; draw();
            root.querySelector('.uirt-ok').textContent = '✓ Пароль змінено — увійди з новим';
            return;
          }
        } catch (x) { err.textContent = x.message; }
        btn.disabled = false;
      };
      const firstInput = f.querySelector('input');
      if (firstInput) firstInput.focus();
    };
    draw();
  };

  RT.mount = async function (root, layout) {
    layout = RT.normalize(layout);
    if (window.i18nAdd && layout.i18n) window.i18nAdd(layout.i18n);   // свої переклади (назви, кнопки)
    root.classList.add('uirt-root');
    RT.applyTheme(root, layout.theme);
    RT.applyTheme(document.documentElement, layout.theme);  // переглядач і вікна — поза root
    document.body.style.margin = '0';
    document.body.style.background = layout.theme.bg;
    injectCss('uirt-base', RT.baseCss);
    injectCss('uirt-user', layout.css);
    let me = {};
    try { me = await RT.api('/api/auth/me'); } catch (e) { /* */ }
    if (!me || !me.authenticated) { await RT.renderLogin(root, layout); return; }
    RT.onUnauthorized = () => location.reload();
    await Promise.all([RT.loadAppBlocks(), RT.loadPerms()]);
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
    RT.startBadges();
  };
})();
