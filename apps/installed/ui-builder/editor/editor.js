/* Конструктор інтерфейсу: палітра блоків → полотно → властивості.
 * Блоки, їх поля й малювання беруться з рушія (UIRT), тож полотно показує
 * справжні дані архіву — так само, як буде в готовому інтерфейсі.
 */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc;
  const clean = l => JSON.parse(JSON.stringify(l, (k, v) => (k.startsWith('_') ? undefined : v)));
  const API = '/api/apps/ui-builder';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const E = {
    id: null, name: 'Мій інтерфейс', description: '', layout: null,
    page: 0, sel: null, tab: 'blocks', interact: false, mobile: false, viewRole: 'admin',
    hist: [], fut: [], lastPush: 0, dirty: false, me: null,
  };

  const GROUPS = [['layout', 'Розкладка'], ['data', 'Дані архіву'], ['elem', 'Елементи'], ['admin', 'Адміністрування']];
  const FONTS = [['system-ui, -apple-system, "Segoe UI", sans-serif', 'Системний'], ['Georgia, "Times New Roman", serif', 'З засічками'],
    ['ui-monospace, Consolas, monospace', 'Моноширинний'], ['"Trebuchet MS", "Segoe UI", sans-serif', 'Trebuchet'],
    ['"Comic Sans MS", "Comic Neue", cursive', 'Comic']];
  const ROLES = [['user', 'Користувачі'], ['moderator', 'Модератори'], ['admin', 'Адмін']];

  // ── стартовий шаблон: щоб одразу було видно, як це працює ─────────
  function starter() {
    const B = (type, cols, props = {}, extra = {}) => ({ id: RT.uid(), type, cols, props: { ...RT.defaults(type), ...props }, ...extra });
    return RT.normalize({
      theme: { ...RT.defaultTheme },
      pages: [
        { id: 'home', title: 'Арти', icon: '🎨', blocks: [
          B('header', 12, {}, { card: true }),
          B('search', 12, { placeholder: 'Тег або @автор…' }),
          B('artists', 3, { height: 700 }, { card: true, hideMobile: true }),
          B('feed', 9),
        ] },
        { id: 'catalog', title: 'Каталог', icon: '📁', blocks: [
          B('header', 12, {}, { card: true }),
          B('catalog', 12),
        ] },
        { id: 'moderation', title: 'На перевірку', icon: '🛡', roles: ['moderator', 'admin'], blocks: [
          B('header', 12, {}, { card: true }),
          B('pending-files', 12),
          B('dup-pairs', 12),
        ] },
        { id: 'stats', title: 'Статистика', icon: '📊', blocks: [
          B('header', 12, {}, { card: true }),
          B('heading', 12, { text: 'Що в архіві' }),
          B('stats', 12),
          B('tags', 12, { limit: 60, target: 'home' }, { card: true }),
        ] },
      ],
    });
  }

  // ── історія (↶ ↷) ─────────────────────────────────────────────────
  function push(force) {
    const now = Date.now();
    if (!force && now - E.lastPush < 900) { E.dirty = true; status(); return; }
    E.lastPush = now;
    E.hist.push(JSON.stringify(E.layout));
    if (E.hist.length > 80) E.hist.shift();
    E.fut = [];
    E.dirty = true;
    status();
  }
  function undo() {
    if (!E.hist.length) return;
    E.fut.push(JSON.stringify(E.layout));
    E.layout = JSON.parse(E.hist.pop());
    E.page = Math.min(E.page, E.layout.pages.length - 1);
    E.lastPush = 0;
    renderAll();
  }
  function redo() {
    if (!E.fut.length) return;
    E.hist.push(JSON.stringify(E.layout));
    E.layout = JSON.parse(E.fut.pop());
    E.lastPush = 0;
    renderAll();
  }

  const curPage = () => E.layout.pages[E.page] || { id: '', title: '', blocks: [] };
  // де лежить блок: сторінка або всередині підкладки
  function locate(id, list = curPage().blocks, parent = null) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return { list, i, b: list[i], parent };
      if (list[i].children) { const r = locate(id, list[i].children, list[i]); if (r) return r; }
    }
    return null;
  }
  const findBlock = id => (locate(id) || {}).b;
  const isInside = (id, ancestor) => !!(ancestor.children && locate(id, ancestor.children));

  function toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'uib-toast' + (err ? ' err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), err ? 5000 : 2600);
  }

  async function api(url, opt) {
    return RT.api(API + url, opt);
  }

  // ── каркас ─────────────────────────────────────────────────────────
  function shell() {
    $('#uib').innerHTML = `
    <header class="uib-top">
      <span class="logo">🛠 Конструктор</span>
      <input class="uib-in name" id="uib-name" title="Назва інтерфейсу">
      <button class="uib-btn" id="uib-open" title="Зібрані інтерфейси й шаблони (зокрема стандартний)">📂 Відкрити / шаблони</button>
      <button class="uib-btn" id="uib-new">＋ Новий</button>
      <button class="uib-btn" id="uib-undo" title="Скасувати (Ctrl+Z)">↶</button>
      <button class="uib-btn" id="uib-redo" title="Повторити (Ctrl+Y)">↷</button>
      <span class="sp"></span>
      <span class="st" id="uib-st"></span>
      <button class="uib-btn" id="uib-export" title="Зберегти розкладку у файл .json">⬇ Експорт</button>
      <button class="uib-btn" id="uib-import" title="Завантажити розкладку з файлу .json">⬆ Імпорт</button>
      <button class="uib-btn" id="uib-preview">👁 Перегляд</button>
      <button class="uib-btn pri" id="uib-save">💾 Зберегти як застосунок</button>
      <a class="uib-btn" href="/ui-select" title="Вибір інтерфейсу">✕</a>
    </header>
    <main class="uib-main">
      <aside class="uib-left">
        <div class="uib-tabs">
          <button data-tab="std" style="display:none">🖥</button><button data-tab="blocks">Блоки</button><button data-tab="pages">Сторінки</button>
          <button data-tab="theme">Тема</button><button data-tab="code">Код</button><button data-tab="langs" title="Переклади своїх написів">🌐</button>
        </div>
        <div class="uib-pane" id="uib-left"></div>
      </aside>
      <section class="uib-center">
        <div class="uib-bar" id="uib-bar"></div>
        <div class="uib-stage" id="uib-stage"><div class="uib-canvas" id="uib-canvas"></div></div>
      </section>
      <aside class="uib-right" id="uib-right"></aside>
    </main>`;
    const nm = $('#uib-name');
    nm.value = E.name;
    nm.oninput = () => { E.name = nm.value; E.dirty = true; status(); };
    $$('.uib-tabs button').forEach(b => b.onclick = () => { E.tab = b.dataset.tab; renderLeft(); });
    $('#uib-undo').onclick = undo;
    $('#uib-redo').onclick = redo;
    $('#uib-new').onclick = () => {
      if (E.dirty && !confirm('Незбережені зміни пропадуть. Почати новий?')) return;
      const m = modal(`<h3>З чого почати?</h3>
        <div class="uib-list-item" style="cursor:pointer" data-b="std"><div style="flex:1"><b>🖥 Налаштувати стандартний</b> <span class="st" style="color:#3ccf8e">рекомендую</span>
          <div class="d">Твій стандартний інтерфейс як є — той самий вигляд і всі кнопки. Міняєш меню, ховаєш чи перейменовуєш кнопки, кольори, додаєш свої сторінки з блоків.</div></div></div>
        <div class="uib-list-item" style="cursor:pointer" data-b="blocks"><div style="flex:1"><b>🧱 З нуля, з блоків</b><div class="d">Порожній інтерфейс зі стартовими сторінками — усе збираєш сам.</div></div></div>
        <div class="uib-row" style="justify-content:flex-end;margin-top:10px"><button class="uib-btn" data-x>Скасувати</button></div>`);
      $('[data-x]', m).onclick = () => m.remove();
      $$('[data-b]', m).forEach(b => b.onclick = () => {
        m.remove();
        const lay = b.dataset.b === 'std' ? RT.normalize({ base: 'standard', std: { menu: {}, rules: [], theme: {} }, pages: [] }) : starter();
        Object.assign(E, { id: null, name: b.dataset.b === 'std' ? 'Мій стандартний' : 'Мій інтерфейс', description: '', layout: lay,
          page: b.dataset.b === 'std' ? -1 : 0, tab: b.dataset.b === 'std' ? 'std' : 'blocks', sel: null, pick: null, hist: [], fut: [], dirty: true });
        history.replaceState(null, '', location.pathname);
        $('#uib-name').value = E.name;
        stdFrame = null;
        renderAll();
      });
    };
    $('#uib-open').onclick = openDialog;
    $('#uib-save').onclick = saveDialog;
    $('#uib-preview').onclick = () => {
      if (isStd()) {
        const w = window.open('/apps/ui-standard/ui/index.html?preview=1', 'uib-preview');
        const inject = () => {
          try {
            const d = w.document;
            if (d.readyState !== 'complete' || !d.getElementById('sidebar')) { setTimeout(inject, 300); return; }
            w.__STD_LAYOUT__ = clean(E.layout);
            const add = src => new Promise(r => { const sc = d.createElement('script'); sc.src = src; sc.onload = sc.onerror = r; d.body.appendChild(sc); });
            add('/apps/ui-builder/runtime/runtime.js?v=' + Date.now()).then(() => add('/apps/ui-builder/runtime/std-custom.js?v=' + Date.now()));
          } catch (e) { setTimeout(inject, 300); }
        };
        setTimeout(inject, 500);
        return;
      }
      localStorage.setItem('uib-preview', JSON.stringify(clean(E.layout)));
      window.open('/apps/ui-builder/editor/preview.html', 'uib-preview');
    };
    $('#uib-export').onclick = () => {
      const blob = new Blob([JSON.stringify({ name: E.name, description: E.description, layout: clean(E.layout) }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (E.id || 'interface') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#uib-import').onclick = () => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => {
        try {
          const d = JSON.parse(await inp.files[0].text());
          const layout = d.layout || d;
          if (!Array.isArray(layout.pages)) throw new Error('у файлі немає сторінок');
          push(true);
          E.layout = RT.normalize(layout);
          if (d.name) { E.name = d.name; $('#uib-name').value = d.name; }
          if (d.description) E.description = d.description;
          E.page = 0; E.sel = null;
          renderAll();
          toast('Розкладку завантажено — збережи, щоб застосувати');
        } catch (e) { toast('Не вдалося прочитати файл: ' + e.message, true); }
      };
      inp.click();
    };
    document.addEventListener('keydown', e => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDialog(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && E.sel) { e.preventDefault(); removeBlock(E.sel); }
      else if (e.key === 'Escape' && !typing && E.sel) { E.sel = null; renderCanvas(); renderRight(); }
    });
    window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });
    window.addEventListener('beforeunload', e => { if (E.dirty) { e.preventDefault(); e.returnValue = ''; } });
  }

  function status() {
    const st = $('#uib-st');
    if (st) st.textContent = (E.id ? `id: ${E.id}` : 'новий, ще не збережений') + (E.dirty ? ' · є зміни' : ' · збережено');
    const u = $('#uib-undo'), r = $('#uib-redo');
    if (u) u.disabled = !E.hist.length;
    if (r) r.disabled = !E.fut.length;
  }

  function renderAll() {
    renderLeft(); renderBar(); renderCanvas(); renderRight(); status();
  }

  // ── основа «Стандартний» (налаштувати стандартний інтерфейс) ───────────
  const isStd = () => E.layout && E.layout.base === 'standard';
  const STD_THEME = [['bg', 'Фон'], ['surface', 'Панелі'], ['surface2', 'Панелі 2'], ['border', 'Рамки'], ['accent', 'Акцент'], ['accent2', 'Акцент 2'],
    ['text', 'Текст'], ['muted', 'Приглушений'], ['green', 'Зелений'], ['red', 'Червоний'], ['yellow', 'Жовтий'], ['blue', 'Синій']];
  const STD_DEF = { bg: '#0d0f14', surface: '#13161e', surface2: '#1a1e2a', border: '#252a38', accent: '#7c6af7', accent2: '#a78bfa',
    text: '#e2e8f0', muted: '#64748b', green: '#34d399', red: '#f87171', yellow: '#fbbf24', blue: '#60a5fa' };
  const HIDE_ROLES = [['user', 'користувачів'], ['moderator', 'модераторів']];
  let stdFrame = null, picking = false;
  const std = () => { const s = E.layout.std = E.layout.std || {}; s.menu = s.menu || {}; s.rules = s.rules || []; s.theme = s.theme || {}; return s; };
  const stdDoc = () => stdFrame && stdFrame.contentDocument;
  const stdApply = () => { try { stdFrame.contentWindow.STD_APPLY(clean(E.layout)); } catch (e) { /* ще вантажиться */ } };

  function renderStdCanvas() {
    const C = $('#uib-canvas');
    C.className = 'uib-canvas' + (E.mobile ? ' mobile' : '');
    if (stdFrame && C.contains(stdFrame)) { stdApply(); return; }
    C.innerHTML = '<iframe id="uib-std" src="/apps/ui-standard/ui/index.html?builder=1" style="width:100%;height:calc(100vh - 150px);border:0;display:block;background:#0d0f14"></iframe>';
    stdFrame = $('#uib-std');
    stdFrame.onload = () => {
      const d = stdDoc(), w = stdFrame.contentWindow;
      w.__STD_LAYOUT__ = clean(E.layout);
      const add = src => new Promise(r => { const s = d.createElement('script'); s.src = src; s.onload = s.onerror = r; d.body.appendChild(s); });
      add('/apps/ui-builder/runtime/runtime.js?v=' + Date.now()).then(() => add('/apps/ui-builder/runtime/std-custom.js?v=' + Date.now()))
        .then(() => setTimeout(() => { stdApply(); if (E.tab === 'std') renderLeft(); }, 900));
      bindPick();
    };
  }

  // 🎯 вибрати кнопку / елемент на сторінці стандартного
  function selOf(el) {
    const d = el.ownerDocument, parts = [];
    while (el && el.nodeType === 1 && el.tagName !== 'BODY' && el.tagName !== 'HTML') {
      if (el.id && !/^\d/.test(el.id)) { parts.unshift('#' + CSS.escape(el.id)); break; }
      let s = el.tagName.toLowerCase();
      for (const a of ['data-page', 'data-ptab', 'data-tab', 'data-cftab', 'onclick', 'data-i18n']) {
        const v = el.getAttribute(a);
        if (v && v.length < 140) { s += `[${a}="${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`; break; }
      }
      if (!s.includes('[') && el.parentElement) {
        const sib = [...el.parentElement.children].filter(x => x.tagName === el.tagName);
        if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(el) + 1})`;
      }
      parts.unshift(s);
      try { if (d.querySelectorAll(parts.join(' > ')).length === 1 && s.includes('[')) break; } catch (e) { /* */ }
      el = el.parentElement;
    }
    return parts.join(' > ');
  }
  function bindPick() {
    const d = stdDoc();
    if (!d) return;
    let hl = null;
    const mark = e => {
      if (!picking) return;
      if (hl) hl.style.outline = hl._o || '';
      hl = e.target; hl._o = hl.style.outline; hl.style.outline = '2px solid #7c5cff';
    };
    d.addEventListener('mouseover', mark, true);
    d.addEventListener('click', e => {
      if (!picking) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (hl) hl.style.outline = hl._o || '';
      let el = e.target;
      // клік по значку чи тексту всередині кнопки — беремо саму кнопку
      const up = el.closest('button, a, .nav-item, .btn, [onclick], select, input, label, .tag-chip, .card');
      if (up) el = up;
      picking = false;
      $('#uib-pick') && $('#uib-pick').classList.remove('pri');
      const text = (el.textContent || el.title || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      E.pick = { sel: selOf(el), name: text || el.tagName.toLowerCase(), hideFor: [], text: '', style: '' };
      renderRight();
    }, true);
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && picking) { picking = false; if (hl) hl.style.outline = hl._o || ''; renderLeft(); } }, true);
  }

  function renderStdLeft(L) {
    const S = std(), d = stdDoc();
    const nav = d ? [...d.querySelectorAll('#sidebar nav .nav-item')] : [];
    const pagesOpt = nav.map(n => [n.dataset.page, (n.textContent || '').trim()]);
    L.innerHTML = `<div class="uib-grp">Загальне</div>
      <div class="uib-f"><label>Назва архіву (угорі зліва)</label><input class="uib-in" data-brand value="${esc(S.brand || '')}" placeholder="ARCHIVE"></div>
      <div class="uib-f"><label>Відкривати першою</label><select class="uib-in" data-start><option value="">— як у стандартному —</option>${pagesOpt.map(([v, l]) => `<option value="${esc(v)}" ${S.startPage === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="uib-grp">Свої кнопки в шапці</div>
      <div id="uib-std-tb"></div>
      <div class="uib-grp">Кнопки й елементи</div>
      <button class="uib-btn ${picking ? 'pri' : ''}" id="uib-pick" style="width:100%">🎯 Вибрати на сторінці…</button>
      <div class="uib-hint">Натисни, потім клікни будь-яку кнопку, вкладку чи блок у стандартному інтерфейсі праворуч — і обери: сховати від когось, перейменувати, свій стиль. Адмін завжди бачить усе (сховане — напівпрозоре).</div>
      ${S.rules.map((r, i) => `<div class="uib-page" data-r="${i}" style="cursor:pointer"><div class="uib-row"><span style="flex:1"><b>${esc(r.name || r.sel)}</b>
        <div class="h">${[r.hideFor && r.hideFor.length ? 'сховано від ' + r.hideFor.map(x => ({ user: 'користувачів', moderator: 'модераторів' }[x])).join(', ') : '', r.text ? '«' + esc(r.text) + '»' : '', r.style ? 'свій стиль' : ''].filter(Boolean).join(' · ')}</div></span>
        <button class="uib-btn danger" data-x="${i}">✕</button></div></div>`).join('')}
      <div class="uib-grp">Меню</div>
      <div class="uib-hint" style="margin-top:0">Порядок, назва, значок і кому сховати. Свої сторінки з блоків — вкладка «Сторінки».</div>
      ${!nav.length ? '<div class="uib-hint">Стандартний ще вантажиться…</div>' : ''}
      ${nav.map((n, i) => {
        const p = n.dataset.page, c = S.menu[p] || {};
        const ic = (n.querySelector('.nav-icon') || {}).textContent || '';
        const lab = ((n.querySelectorAll('span')[1] || n).textContent || '').trim();
        return `<div class="uib-page" data-m="${esc(p)}"><div class="uib-row" style="margin-bottom:6px">
          <input class="uib-in" data-k="icon" value="${esc(c.icon || ic)}" style="width:44px">
          <input class="uib-in" data-k="label" value="${esc(c.label || lab)}">
          <button class="uib-btn" data-u ${i ? '' : 'disabled'}>↑</button><button class="uib-btn" data-d ${i < nav.length - 1 ? '' : 'disabled'}>↓</button></div>
          <div class="uib-roles"><span class="h">Сховати від:</span>${HIDE_ROLES.map(([r, l]) => `<label><input type="checkbox" data-h="${r}" ${(c.hideFor || []).includes(r) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
          <select class="uib-in" data-k="badge" style="margin-top:6px" title="Цифра біля пункту">${RT.counterOptions(c.badge).map(([v, l]) => `<option value="${esc(v)}" ${(c.badge || '') === v ? 'selected' : ''}>${v ? '🔴 ' : ''}${esc(l)}</option>`).join('')}</select></div>`;
      }).join('')}
      <button class="uib-btn" id="uib-std-reset" style="width:100%;margin-top:8px">↺ Скинути меню як у стандартному</button>`;
    S.topbar = S.topbar || [];
    formInto($('#uib-std-tb', L), [{ k: 'topbar', label: 'Кнопки поруч із назвою сторінки / біля «Оновити»', type: 'items', fields: [
      { k: 'label', label: 'Напис', type: 'text', def: 'Кнопка' },
      { k: 'act', label: 'Що робить', type: 'action' },
      { k: 'side', label: 'Де', type: 'select', options: [['right', 'Праворуч, біля «Оновити»'], ['left', 'Ліворуч, після назви сторінки']], def: 'right' },
      { k: 'style', label: 'Вигляд', type: 'select', options: [['ghost', 'Контурна'], ['primary', 'Залита'], ['danger', 'Червона']], def: 'ghost' },
      { k: 'badge', label: 'Цифра на кнопці', type: 'counter' },
      { k: 'confirm', label: 'Спитати перед виконанням (текст)', type: 'text' },
      { k: 'roles', label: 'Кому видно (адмін бачить завжди, напівпрозорою)', type: 'roles' },
    ] }], S, () => { push(); stdApply(); });
    $('[data-brand]', L).oninput = e => { push(); S.brand = e.target.value; stdApply(); };
    $('[data-start]', L).onchange = e => { push(true); S.startPage = e.target.value; };
    $('#uib-pick').onclick = () => { picking = !picking; renderLeft(); if (picking) RT.toast && toast('Клікни елемент у стандартному інтерфейсі праворуч (Esc — скасувати)'); };
    $$('[data-r]', L).forEach(c => c.onclick = e => {
      if (e.target.dataset.x) { push(true); S.rules.splice(+e.target.dataset.x, 1); E.pick = null; stdApply(); renderLeft(); renderRight(); return; }
      E.pick = { ...S.rules[+c.dataset.r], _i: +c.dataset.r }; renderRight();
    });
    const order = () => nav.map(n => n.dataset.page);
    $$('[data-m]', L).forEach(c => {
      const p = c.dataset.m, m = () => (S.menu[p] = S.menu[p] || {});
      $$('[data-k]', c).forEach(i => i.oninput = i.onchange = () => { push(); m()[i.dataset.k] = i.value; stdApply(); });
      $$('[data-h]', c).forEach(cb => cb.onchange = () => { push(true); m().hideFor = $$('[data-h]', c).filter(x => x.checked).map(x => x.dataset.h); stdApply(); });
      const move = dlt => {
        push(true);
        const o = order(), i = o.indexOf(p), j = i + dlt;
        if (j < 0 || j >= o.length) return;
        [o[i], o[j]] = [o[j], o[i]];
        o.forEach((pg, k) => { (S.menu[pg] = S.menu[pg] || {}).order = k; });
        stdApply(); setTimeout(renderLeft, 150);
      };
      $('[data-u]', c).onclick = () => move(-1);
      $('[data-d]', c).onclick = () => move(1);
    });
    $('#uib-std-reset').onclick = () => { if (confirm('Скинути назви, значки, порядок і сховане в меню?')) { push(true); S.menu = {}; stdFrame = null; renderCanvas(); } };
  }

  function renderStdTheme(L) {
    const t = std().theme;
    L.innerHTML = `<div class="uib-grp">Кольори стандартного інтерфейсу</div><div class="uib-colors">` +
      STD_THEME.map(([k, l]) => `<label><input type="color" data-t="${k}" value="${esc(t[k] || STD_DEF[k])}">${l}</label>`).join('') + `</div>
      <div class="uib-grp">Форма й шрифт</div>
      <div class="uib-f"><label>Заокруглення, px (порожньо — як є)</label><input class="uib-in" type="number" data-t="radius" value="${esc(t.radius ?? '')}"></div>
      <div class="uib-f"><label>Розмір тексту, px (порожньо — як є)</label><input class="uib-in" type="number" data-t="fontSize" value="${esc(t.fontSize ?? '')}"></div>
      <div class="uib-f"><label>Шрифт</label><select class="uib-in" data-t="sans"><option value="">Inter (як є)</option>${FONTS.map(([v, l]) => `<option value='${esc(v)}' ${t.sans === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <button class="uib-btn" id="uib-std-tr" style="width:100%">↺ Кольори як у стандартному</button>`;
    $$('[data-t]', L).forEach(i => i.oninput = i.onchange = () => { push(); t[i.dataset.t] = i.value; stdApply(); });
    $('#uib-std-tr').onclick = () => { push(true); E.layout.std.theme = {}; stdApply(); renderLeft(); };
  }

  function renderStdRight(R) {
    const P = E.pick;
    if (!P) {
      R.innerHTML = `<div class="uib-rt">🖥 Стандартний інтерфейс</div><div class="uib-hint" style="margin-top:0">
        Це твій стандартний інтерфейс як він є — з усіма кнопками, вкладками й переходами. Його можна налаштувати:<br><br>
        • <b>🎯 Вибрати на сторінці</b> (ліворуч) — клікни будь-яку кнопку чи блок і сховай від когось / перейменуй / зміни стиль.<br>
        • <b>Меню</b> — порядок, назви, значки, кому сховати.<br>
        • <b>Тема</b> — кольори, шрифт, заокруглення.<br>
        • <b>Сторінки</b> — свої сторінки з блоків, вони з’являться в цьому ж меню.<br>
        • <b>Код</b> — свій CSS і JS поверх усього.<br><br>
        По сторінках стандартного переходь прямо тут, у меню праворуч.</div>`;
      return;
    }
    R.innerHTML = `<div class="uib-rt">🎯 ${esc(P.name || 'Елемент')}</div>
      <div class="uib-f"><label>Назва правила (для себе)</label><input class="uib-in" data-p="name" value="${esc(P.name || '')}"></div>
      <div class="uib-f"><label>Сховати від</label><div class="uib-roles">${HIDE_ROLES.map(([r, l]) => `<label><input type="checkbox" data-h="${r}" ${(P.hideFor || []).includes(r) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
        <div class="h">Адмін бачить завжди. Сховати від усіх — постав обидві.</div></div>
      <div class="uib-f"><label>Перейменувати на (порожньо — як є)</label><input class="uib-in" data-p="text" value="${esc(P.text || '')}"></div>
      <div class="uib-f"><label>Свій стиль (CSS)</label><textarea class="uib-in code" data-p="style" placeholder="напр.: background:#2e9e6a; font-size:18px">${esc(P.style || '')}</textarea></div>
      <div class="uib-f"><label>Селектор (що саме)</label><textarea class="uib-in code" data-p="sel" style="min-height:60px">${esc(P.sel)}</textarea>
        <div class="h">Знайдено на сторінці: <b class="cnt">…</b></div></div>
      <div class="uib-row"><button class="uib-btn pri" data-save>💾 ${P._i != null ? 'Зберегти' : 'Додати правило'}</button><button class="uib-btn" data-cancel>Скасувати</button></div>`;
    const cnt = () => { try { $('.cnt', R).textContent = stdDoc().querySelectorAll(P.sel).length; } catch (e) { $('.cnt', R).textContent = 'помилка в селекторі'; } };
    cnt();
    $$('[data-p]', R).forEach(i => i.oninput = () => { P[i.dataset.p] = i.value; if (i.dataset.p === 'sel') cnt(); });
    $$('[data-h]', R).forEach(cb => cb.onchange = () => { P.hideFor = $$('[data-h]', R).filter(x => x.checked).map(x => x.dataset.h); });
    $('[data-cancel]', R).onclick = () => { E.pick = null; renderRight(); };
    $('[data-save]', R).onclick = () => {
      push(true);
      const r = { sel: P.sel, name: P.name, hideFor: P.hideFor || [], text: P.text || '', style: P.style || '' };
      if (P._i != null) std().rules[P._i] = r; else std().rules.push(r);
      E.pick = null; stdApply(); renderLeft(); renderRight();
    };
  }

  // ── ліва панель ────────────────────────────────────────────────────
  function renderLeft() {
    $$('.uib-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === E.tab));
    const stab = $('.uib-tabs [data-tab=std]');
    if (stab) stab.style.display = isStd() ? '' : 'none';
    if (!isStd() && E.tab === 'std') E.tab = 'blocks';
    const L = $('#uib-left');
    if (E.tab === 'std') { renderStdLeft(L); return; }
    if (E.tab === 'theme' && isStd()) { renderStdTheme(L); return; }
    if (E.tab === 'langs') { renderLangs(L); return; }
    if (E.tab === 'blocks') {
      const item = ([k, d]) => `<div draggable="true" data-new="${esc(k)}" title="${d.appName ? 'Від застосунку «' + esc(d.appName) + '». ' : ''}Перетягни на полотно або клікни"><i>${esc(d.icon || '▫')}</i>${esc(d.label || k)}</div>`;
      const all = Object.entries(RT.blocks).filter(([, d]) => !d.hidden);
      const core = GROUPS.map(([g, title]) => {
        const xs = all.filter(([, d]) => !d.app && (d.group || 'elem') === g);
        return xs.length ? `<div class="uib-grp">${title}</div><div class="uib-pal">${xs.map(item).join('')}</div>` : '';
      }).join('');
      const byApp = {};
      all.filter(([, d]) => d.app).forEach(e => (byApp[e[1].appName || e[1].app] = byApp[e[1].appName || e[1].app] || []).push(e));
      L.innerHTML = core + Object.entries(byApp).map(([name, xs]) =>
        `<div class="uib-grp">🧩 ${esc(name)}</div><div class="uib-pal">${xs.map(item).join('')}</div>`).join('') +
        `<div class="uib-hint">Перетягни блок на полотно (або клікни — додасться після виділеного). Блок можна перетягувати по сторінці,
        ширина — з 12 колонок: кілька вузьких блоків стають у ряд. На телефоні все стає в одну колонку.</div>`;
      $$('[data-new]', L).forEach(d => {
        d.ondragstart = e => { e.dataTransfer.setData('text/uib-new', d.dataset.new); e.dataTransfer.effectAllowed = 'copy'; };
        d.onclick = () => addBlock(d.dataset.new);
      });
    } else if (E.tab === 'pages') {
      L.innerHTML = E.layout.pages.map((pg, i) => `<div class="uib-page ${i === E.page ? 'on' : ''}" data-i="${i}">
        <div class="uib-row" style="margin-bottom:6px"><input class="uib-in" data-k="icon" value="${esc(pg.icon || '')}" style="width:44px" placeholder="🙂">
          <input class="uib-in" data-k="title" value="${esc(pg.title)}" placeholder="Назва"></div>
        <div class="uib-f"><label>id (для посилань і кнопок)</label><input class="uib-in" data-k="id" value="${esc(pg.id)}"></div>
        <div class="uib-f"><label>Кому видно</label>${rolesHtml(pg.roles)}</div>
        <div class="uib-f ck"><label><input type="checkbox" data-k="hidden" ${pg.hidden ? 'checked' : ''}> Не показувати в меню</label></div>
        <div class="uib-f"><label>Цифра біля назви в меню</label><select class="uib-in" data-k="badge">${RT.counterOptions(pg.badge).map(([v, l]) => `<option value="${esc(v)}" ${(pg.badge || '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="uib-row"><button class="uib-btn" data-a="open">Відкрити</button><button class="uib-btn" data-a="up" title="Вище">↑</button>
          <button class="uib-btn" data-a="down" title="Нижче">↓</button><button class="uib-btn" data-a="dup" title="Копія">⧉</button>
          <button class="uib-btn danger" data-a="del" title="Видалити">🗑</button></div></div>`).join('') +
        `<button class="uib-btn pri" id="uib-addpage" style="width:100%">＋ Сторінка</button>
        <div class="uib-hint">Перша сторінка відкривається за замовчуванням. Адреса сторінки — <code>/#/id</code>.</div>`;
      $$('.uib-page', L).forEach(card => {
        const i = +card.dataset.i, pg = E.layout.pages[i];
        $$('[data-k]', card).forEach(inp => {
          inp.oninput = inp.onchange = () => {
            push();
            if (inp.type === 'checkbox') pg[inp.dataset.k] = inp.checked;
            else if (inp.dataset.k === 'id') pg.id = inp.value.trim().replace(/[^\w-]+/g, '-') || ('p' + i);
            else pg[inp.dataset.k] = inp.value;
            renderBar();
            if (i === E.page) renderCanvas();
          };
        });
        bindRoles(card, pg, () => { renderBar(); renderCanvas(); });
        $$('[data-a]', card).forEach(b => b.onclick = () => {
          const a = b.dataset.a, P = E.layout.pages;
          if (a === 'open') { E.page = i; E.sel = null; renderAll(); return; }
          push(true);
          if (a === 'up' && i > 0) { [P[i - 1], P[i]] = [P[i], P[i - 1]]; E.page = i - 1; }
          else if (a === 'down' && i < P.length - 1) { [P[i + 1], P[i]] = [P[i], P[i + 1]]; E.page = i + 1; }
          else if (a === 'dup') {
            const c = JSON.parse(JSON.stringify(pg));
            c.id = pg.id + '-2'; c.title = pg.title + ' (копія)';
            const reidP = x => { x.id = RT.uid(); delete x.uid; (x.children || []).forEach(reidP); };
            c.blocks.forEach(reidP);
            P.splice(i + 1, 0, c); E.page = i + 1;
          } else if (a === 'del') {
            if (P.length === 1 && !isStd()) { toast('Хоча б одна сторінка має лишитись', true); E.hist.pop(); return; }
            if (!confirm(`Видалити сторінку «${pg.title}» з усіма блоками?`)) { E.hist.pop(); return; }
            P.splice(i, 1); E.page = P.length ? Math.min(E.page, P.length - 1) : -1;
          }
          E.sel = null;
          renderAll();
        });
      });
      $('#uib-addpage').onclick = () => {
        push(true);
        const n = E.layout.pages.length + 1;
        // у налаштованому стандартному шапка й меню вже є — сторінка порожня
        E.layout.pages.push({ id: 'page' + n, title: 'Сторінка ' + n, icon: '▫', blocks: isStd() ? [] : [
          { id: RT.uid(), type: 'header', cols: 12, card: true, props: RT.defaults('header') }] });
        E.page = E.layout.pages.length - 1; E.sel = null;
        renderAll();
      };
    } else if (E.tab === 'theme') {
      const t = E.layout.theme;
      const color = (k, l) => `<label><input type="color" data-t="${k}" value="${esc(t[k])}">${l}</label>`;
      const num = (k, l, h) => `<div class="uib-f"><label>${l}</label><input class="uib-in" type="number" data-t="${k}" value="${esc(t[k])}">${h ? `<div class="h">${h}</div>` : ''}</div>`;
      L.innerHTML = `<div class="uib-grp">Готові теми</div><div class="uib-presets">` +
        Object.entries(RT.themes).map(([k, v]) => `<button class="uib-btn" data-preset="${k}"><i style="background:${v.bg};border:1px solid ${v.border}"></i><i style="background:${v.accent}"></i>${{ dark: 'Темна', light: 'Світла', forest: 'Ліс', warm: 'Тепла', ocean: 'Океан' }[k] || k}</button>`).join('') +
        `</div><div class="uib-grp">Кольори</div><div class="uib-colors">
          ${color('bg', 'Фон')}${color('panel', 'Картки')}${color('text', 'Текст')}${color('muted', 'Приглушений')}${color('accent', 'Акцент')}${color('border', 'Рамки')}</div>
        <div class="uib-grp">Форма й розміри</div>
        ${num('radius', 'Заокруглення, px')}${num('fontSize', 'Розмір тексту, px')}${num('gap', 'Відступи між блоками, px')}
        ${num('maxWidth', 'Макс. ширина сторінки, px', '0 — на всю ширину екрана')}${num('tile', 'Плитка артів за замовчуванням, px')}
        <div class="uib-f"><label>Шрифт</label><select class="uib-in" data-font>
          ${FONTS.map(([v, l]) => `<option value='${esc(v)}' ${t.font === v ? 'selected' : ''}>${l}</option>`).join('')}
          <option value="" ${FONTS.some(([v]) => v === t.font) ? '' : 'selected'}>Свій…</option></select>
          <input class="uib-in" data-t="font" value="${esc(t.font)}" style="margin-top:6px" placeholder="CSS font-family"></div>`;
      $$('[data-preset]', L).forEach(b => b.onclick = () => {
        push(true); Object.assign(t, RT.themes[b.dataset.preset]); renderLeft(); applyCanvasTheme();
      });
      $$('[data-t]', L).forEach(inp => inp.oninput = () => {
        push();
        t[inp.dataset.t] = inp.type === 'number' ? (+inp.value || 0) : inp.value;
        applyCanvasTheme();
        if (inp.dataset.t === 'tile') renderCanvas();
      });
      $('[data-font]', L).onchange = e => {
        if (!e.target.value) { $('[data-t=font]', L).focus(); return; }
        push(true); t.font = e.target.value; $('[data-t=font]', L).value = t.font; applyCanvasTheme();
      };
    } else {
      L.innerHTML = `<div class="uib-f"><label>Свій CSS (для всього інтерфейсу)</label>
          <textarea class="uib-in code" id="uib-css" spellcheck="false" style="min-height:220px">${esc(E.layout.css)}</textarea>
          <div class="h">Класи рушія: <code>.uirt-page</code>, <code>.uirt-block</code>, <code>.uirt-card</code>, <code>.uirt-btn</code>, <code>.uirt-tile</code>, <code>.uirt-nav</code>…
          Блоку можна дати свій клас у його властивостях. Змінні теми: <code>var(--u-accent)</code>, <code>--u-bg</code>, <code>--u-panel</code>, <code>--u-radius</code>.</div></div>
        <div class="uib-f"><label>Свій JS (виконується до першого малювання)</label>
          <textarea class="uib-in code" id="uib-js" spellcheck="false" style="min-height:220px">${esc(E.layout.js)}</textarea>
          <div class="h">Тут можна оголосити свій блок — він з’явиться в палітрі після «Застосувати»:<br>
          <code>UIRT.blocks.hello = {label:'Привіт', icon:'👋', group:'elem', props:[{k:'who', label:'Кому', type:'text', def:'світ'}], render(el, p, ctx){ el.textContent = 'Привіт, ' + p.who; }}</code></div>
          <button class="uib-btn" id="uib-js-apply">Застосувати JS у конструкторі</button></div>`;
      $('#uib-css').oninput = e => { push(); E.layout.css = e.target.value; RT.injectCss('uib-user-css', E.layout.css); };
      $('#uib-js').oninput = e => { push(); E.layout.js = e.target.value; };
      $('#uib-js-apply').onclick = () => { runUserJs(true); renderAll(); };
    }
  }

  function runUserJs(loud) {
    if (!E.layout.js) return;
    try { new Function('UIRT', 'user', E.layout.js)(RT, E.me); if (loud) toast('JS застосовано'); }
    catch (e) { toast('Помилка у своєму JS: ' + e.message, true); }
  }

  function rolesHtml(roles) {
    roles = roles || [];
    return `<div class="uib-roles"><label><input type="checkbox" data-role="" ${!roles.length ? 'checked' : ''}> Усім</label>` +
      ROLES.map(([r, l]) => `<label><input type="checkbox" data-role="${r}" ${roles.includes(r) ? 'checked' : ''}> ${l}</label>`).join('') + '</div>';
  }
  function bindRoles(box, obj, after) {
    $$('[data-role]', box).forEach(cb => cb.onchange = () => {
      push(true);
      if (cb.dataset.role === '') obj.roles = [];
      else {
        const on = $$('[data-role]', box).filter(x => x.dataset.role && x.checked).map(x => x.dataset.role);
        obj.roles = on.length === ROLES.length ? [] : on;
      }
      $$('[data-role]', box).forEach(x => { x.checked = x.dataset.role === '' ? !obj.roles.length : obj.roles.includes(x.dataset.role); });
      after && after();
    });
  }

  // ── смуга над полотном ─────────────────────────────────────────────
  function renderBar() {
    const B = $('#uib-bar');
    B.innerHTML = (isStd() ? `<button class="uib-ptab ${E.page === -1 ? 'on' : ''}" data-i="-1" title="Стандартний інтерфейс — налаштувати">🖥 Стандартний</button>` : '') + E.layout.pages.map((pg, i) => `<button class="uib-ptab ${i === E.page ? 'on' : ''}" data-i="${i}">${esc(pg.icon || '')} ${esc(pg.title)}</button>`).join('') +
      `<button class="uib-ptab" id="uib-bar-add" title="Нова сторінка">＋</button><span style="flex:1"></span>
      <label class="st" style="display:flex;gap:6px;align-items:center;color:var(--e-muted)">Дивитись як
        <select class="uib-in" id="uib-role" style="width:auto;padding:3px 6px">${[['admin', 'адмін'], ['moderator', 'модератор'], ['user', 'користувач']].map(([v, l]) => `<option value="${v}" ${E.viewRole === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="uib-btn ${E.mobile ? 'pri' : ''}" id="uib-mob" title="Як на телефоні">📱</button>
      <button class="uib-btn ${E.interact ? 'pri' : ''}" id="uib-int" title="Увімкни, щоб клікати всередині блоків (гортати каталог, відкривати арти)">🖱 ${E.interact ? 'Взаємодія' : 'Редагування'}</button>`;
    $$('[data-i]', B).forEach(b => b.onclick = () => {
      E.page = +b.dataset.i; E.sel = null; E.pick = null;
      if (E.page === -1) E.tab = 'std'; else if (E.tab === 'std') E.tab = 'blocks';
      renderAll();
    });
    $('#uib-bar-add').onclick = () => { E.tab = 'pages'; renderLeft(); $('#uib-addpage').click(); };
    $('#uib-role').onchange = e => { E.viewRole = e.target.value; renderCanvas(); };
    $('#uib-mob').onclick = () => { E.mobile = !E.mobile; renderBar(); renderCanvas(); };
    $('#uib-int').onclick = () => { E.interact = !E.interact; renderBar(); $('#uib-canvas').classList.toggle('interact', E.interact); };
  }

  // ── полотно ────────────────────────────────────────────────────────
  let ctx = null;
  function applyCanvasTheme() {
    const root = $('#uib-canvas .uirt-root');
    if (root) RT.applyTheme(root, E.layout.theme);
  }

  function renderCanvas() {
    if (isStd() && E.page === -1) { renderStdCanvas(); return; }
    stdFrame = null;
    const C = $('#uib-canvas');
    C.className = 'uib-canvas' + (E.mobile ? ' mobile' : '') + (E.interact ? ' interact' : '');
    if (ctx) ctx._off();
    C.querySelectorAll('.uirt-block').forEach(b => { if (b._cleanup) try { b._cleanup(); } catch (e) { /* */ } });
    const pg = curPage();
    const pages = E.layout.pages;
    ctx = RT.makeCtx({
      user: E.me, role: E.viewRole, pages, page: pg, layout: E.layout, editing: true,
      go: id => { const i = pages.findIndex(p => p.id === id); if (i >= 0) { E.page = i; E.sel = null; renderAll(); } },
    });
    ctx.editChildren = editChildren;
    RT.ctx = ctx;
    C.innerHTML = `<div class="uirt-root"><div class="uirt-page" id="uib-page"></div></div>`;
    applyCanvasTheme();
    const P = $('#uib-page');
    if (!pg.blocks.length) P.innerHTML = '<div class="uib-empty">Порожня сторінка.<br>Перетягни сюди блок з панелі ліворуч.</div>';
    pg.blocks.forEach(b => P.appendChild(itemEl(b)));
    P.ondragover = e => { e.preventDefault(); P.classList.add('uib-page-drop'); };
    P.ondragleave = e => { if (e.target === P) P.classList.remove('uib-page-drop'); };
    P.ondrop = e => {
      P.classList.remove('uib-page-drop');
      if (e.defaultPrevented) return;
      e.preventDefault();
      dropAt(e, pg.blocks.length);
    };
  }

  function itemEl(b) {
    const w = document.createElement('div');
    const d = RT.blocks[b.type] || {};
    w.className = 'uib-item' + (E.sel === b.id ? ' sel' : '') + (RT.canSee(b, E.viewRole) ? '' : ' hidden-role') + (E.mobile && b.hideMobile ? ' mob-hidden' : '');
    w.style.gridColumn = RT.gridColumn(b);
    if (+b.maxw > 0) { w.style.maxWidth = b.maxw + 'px'; w.style.width = '100%'; w.style.justifySelf = b.place === 'center' ? 'center' : b.place === 'right' ? 'end' : 'start'; }
    // grid-row / grid-column-start зі «свого стилю» — на обгортку, щоб полотно
    // розкладалось так само, як готовий інтерфейс
    String(b.style || '').split(';').forEach(d => {
      const [k, ...v] = d.split(':');
      if (/^\s*grid-(row|column-start|column-end|row-start|row-end)\s*$/.test(k || '')) w.style.setProperty(k.trim(), v.join(':').trim());
    });
    w.draggable = !E.interact;
    w.dataset.id = b.id;
    w.innerHTML = `<div class="uib-tool"><span>${esc(d.icon || '')} ${esc(d.label || b.type)} · ${b.cols}/12</span>
      <button data-a="narrow" title="Вужче">◂</button><button data-a="wide" title="Ширше">▸</button>
      <button data-a="up" title="Раніше">↑</button><button data-a="down" title="Пізніше">↓</button>
      <button data-a="dup" title="Копія">⧉</button><button data-a="del" title="Видалити">✕</button></div><div class="uib-content"><div></div></div>`;
    const content = $('.uib-content > div', w);
    RT.renderBlock(content, b, ctx);
    content.style.gridColumn = '';
    w.addEventListener('click', e => {
      if (e.target.closest('.uib-item') !== w) return;   // клік по блоку всередині підкладки — його
      if (E.interact && !e.target.closest('.uib-tool')) return;
      e.preventDefault();
      e.stopPropagation();
      const a = e.target.closest('[data-a]');
      if (a) { blockAction(b.id, a.dataset.a); return; }
      if (E.sel !== b.id) { E.sel = b.id; $$('.uib-item').forEach(x => x.classList.toggle('sel', x.dataset.id === b.id)); renderRight(); }
    }, true);
    w.ondragstart = e => {
      e.stopPropagation();
      if (E.interact) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/uib-move', b.id);
      e.dataTransfer.effectAllowed = 'move';
    };
    w.ondragover = e => {
      e.preventDefault(); e.stopPropagation();
      const r = w.getBoundingClientRect();
      const after = (+b.cols >= 12) ? (e.clientY > r.top + r.height / 2) : (e.clientX > r.left + r.width / 2);
      w.classList.toggle('drop-after', after);
      w.classList.toggle('drop-before', !after);
    };
    w.ondragleave = () => w.classList.remove('drop-after', 'drop-before');
    w.ondrop = e => {
      e.preventDefault(); e.stopPropagation();
      const after = w.classList.contains('drop-after');
      w.classList.remove('drop-after', 'drop-before');
      const loc = locate(b.id);
      if (loc) dropAt(e, loc.i + (after ? 1 : 0), loc.list, loc.parent);
    };
    return w;
  }

  function dropAt(e, idx, list = curPage().blocks, parent = null) {
    const nt = e.dataTransfer.getData('text/uib-new');
    const mv = e.dataTransfer.getData('text/uib-move');
    if (nt) { addBlock(nt, idx, list); return; }
    if (mv) {
      const src = locate(mv);
      if (!src) return;
      if (parent && (parent.id === mv || isInside(parent.id, src.b))) { toast('Підкладку не можна покласти саму в себе', true); return; }
      push(true);
      src.list.splice(src.i, 1);
      const at = src.list === list && src.i < idx ? idx - 1 : idx;
      list.splice(Math.min(at, list.length), 0, src.b);
      E.sel = src.b.id;
      renderCanvas(); renderRight();
    }
  }

  // блоки всередині підкладки на полотні: свої рамки, перетягування, кидання всередину
  function editChildren(box, g) {
    g.children = g.children || [];
    box.classList.add('uib-gbox');
    if (!g.children.length) box.innerHTML = '<div class="uib-empty" style="padding:22px 10px">Перетягни сюди блоки<br><span style="font-size:.85em">або виділи підкладку й клікни блок у палітрі</span></div>';
    g.children.forEach(k => {
      const it = itemEl(k);
      if (box.dataset.flex) { it.style.gridColumn = ''; if (+k.cols < 12) it.style.flex = `0 1 calc(${(+k.cols / 12) * 100}% - 12px)`; }
      box.appendChild(it);
    });
    box.ondragover = e => { e.preventDefault(); e.stopPropagation(); box.classList.add('uib-page-drop'); };
    box.ondragleave = e => { if (e.target === box) box.classList.remove('uib-page-drop'); };
    box.ondrop = e => { e.preventDefault(); e.stopPropagation(); box.classList.remove('uib-page-drop'); dropAt(e, g.children.length, g.children, g); };
  }

  function addBlock(type, idx, list) {
    if (E.page === -1 || !E.layout.pages[E.page]) { toast('Блоки ставляться на свої сторінки — відкрий або створи сторінку (вкладка «Сторінки»)', true); return; }
    let blocks = list || curPage().blocks;
    if (idx === undefined) {
      const loc = E.sel && locate(E.sel);
      if (loc && loc.b.type === 'group') { blocks = loc.b.children = loc.b.children || []; idx = blocks.length; }   // у виділену підкладку
      else if (loc) { blocks = loc.list; idx = loc.i + 1; }
      else idx = blocks.length;
    }
    push(true);
    const wide = ['header', 'feed', 'catalog', 'stats', 'search', 'spacer', 'menu'].includes(type);
    const b = { id: RT.uid(), type, cols: wide ? 12 : 6, props: RT.defaults(type) };
    if (type === 'header') b.card = true;
    if (type === 'group') { b.children = []; b.cols = 12; }
    if (blocks !== curPage().blocks) b.cols = ['buttons', 'button', 'text', 'heading', 'image', 'user', 'chat-unread'].includes(type) ? 3 : 12;
    blocks.splice(idx, 0, b);
    E.sel = b.id;
    renderCanvas(); renderRight();
    // прокручуємо лише полотно (scrollIntoView зсував би всю сторінку редактора)
    const el = $(`.uib-item[data-id="${b.id}"]`), st = $('#uib-stage');
    if (el && st) {
      const r = el.getBoundingClientRect(), sr = st.getBoundingClientRect();
      if (r.top < sr.top || r.bottom > sr.bottom) st.scrollBy({ top: r.top - sr.top - 40, behavior: 'smooth' });
    }
  }

  function removeBlock(id) {
    const loc = locate(id);
    if (!loc) return;
    push(true);
    loc.list.splice(loc.i, 1);
    E.sel = null;
    renderCanvas(); renderRight();
  }

  function blockAction(id, a) {
    const loc = locate(id);
    if (!loc) return;
    const blocks = loc.list, i = loc.i, b = loc.b;
    if (a === 'del') { removeBlock(id); return; }
    push(true);
    if (a === 'narrow') b.cols = Math.max(1, (+b.cols || 12) - 1);
    else if (a === 'wide') b.cols = Math.min(12, (+b.cols || 12) + 1);
    else if (a === 'up' && i > 0) [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
    else if (a === 'down' && i < blocks.length - 1) [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
    else if (a === 'dup') {
      const c = JSON.parse(JSON.stringify(b));
      const reid = x => { x.id = RT.uid(); delete x.uid; (x.children || []).forEach(reid); };
      reid(c); blocks.splice(i + 1, 0, c); E.sel = c.id;
    }
    E.sel = E.sel || id;
    renderCanvas(); renderRight();
  }

  function rerenderBlock(b) {
    const w = $(`.uib-item[data-id="${b.id}"]`);
    if (!w) { renderCanvas(); return; }
    w.replaceWith(itemEl(b));
    // копії цього блоку («🔗 Блок за ID») на цій же сторінці — теж оновити
    if (b.uid) $$('.uib-item').forEach(x => { const r = findBlock(x.dataset.id); if (r && r.type === 'ref' && r.props && r.props.ref === b.uid && r !== b) x.replaceWith(itemEl(r)); });
  }

  // ── переклади своїх написів (layout.i18n = {en:{фраза:переклад}, ru:{…}}) ──
  const TR_LANGS = [['en', 'EN'], ['ru', 'RU']];
  const TR_SKIP = new Set(['css', 'js', 'code', 'style', 'cls', 'id', 'uid', 'html', 'sel', 'badge', 'count', 'page', 'ref', 'url', 'src', 'logo', 'link', 'i18n', 'act', 'theme', 'target', 'startPage', 'base']);
  const CYR = /[А-Яа-яІіЇїЄєҐґ]/;
  function layoutTexts() {
    const out = new Map();
    const walk = (v, k) => {
      if (TR_SKIP.has(k)) return;
      if (typeof v === 'string') { const t = v.trim(); if (t && CYR.test(t) && t.length < 400) out.set(t, (out.get(t) || 0) + 1); }
      else if (Array.isArray(v)) v.forEach(x => walk(x, ''));
      else if (v && typeof v === 'object') Object.entries(v).forEach(([kk, x]) => walk(x, kk));
    };
    walk(E.layout, '');
    return [...out.keys()];
  }
  const trGet = (lang, text) => ((E.layout.i18n || {})[lang] || {})[text] || '';
  function trSet(lang, text, val) {
    E.layout.i18n = E.layout.i18n || {};
    const d = E.layout.i18n[lang] = E.layout.i18n[lang] || {};
    if (val && val.trim()) d[text] = val.trim(); else delete d[text];
    E.dirty = true; status();
    if (isStd() && typeof stdApply === 'function') stdApply();
  }
  function renderLangs(L) {
    const texts = layoutTexts();
    const miss = t => TR_LANGS.some(([l]) => !trGet(l, t));
    const only = E._trMiss;
    const rows = texts.filter(t => !only || miss(t));
    L.innerHTML = `<div class="uib-grp">Переклади своїх написів</div>
      <div class="uib-hint" style="margin-top:0">Назви сторінок, кнопок, заголовки, тексти — усе, що ти написав українською.
        Переклад показується, коли людина вмикає EN або RU. Стандартні написи архіву перекладаються самі.</div>
      <label class="uib-f ck"><input type="checkbox" data-miss ${only ? 'checked' : ''}> лише неперекладені (${texts.filter(miss).length} з ${texts.length})</label>
      ${rows.map((t, i) => `<div class="uib-page" style="padding:8px"><div style="font-size:12px;margin-bottom:4px;overflow-wrap:anywhere"><b>${esc(t)}</b></div>
        ${TR_LANGS.map(([l, lab]) => `<div class="uib-row" style="margin-bottom:4px"><span style="width:26px;font-size:11px;opacity:.7">${lab}</span><input class="uib-in" data-tr="${i}" data-l="${l}" value="${esc(trGet(l, t))}" placeholder="${lab === 'EN' ? 'переклад англійською' : 'перевод на русский'}"></div>`).join('')}
      </div>`).join('') || '<div class="uib-hint">Немає написів українською</div>'}`;
    $('[data-miss]', L).onchange = e => { E._trMiss = e.target.checked; renderLangs(L); };
    $$('[data-tr]', L).forEach(inp => inp.oninput = () => trSet(inp.dataset.l, rows[+inp.dataset.tr], inp.value));
  }
  // кнопка 🌐 біля поля з текстом — переклад саме цього напису
  function trDialog(text) {
    text = String(text || '').trim();
    if (!CYR.test(text)) { toast('Спершу впиши напис українською', true); return; }
    const m = modal(`<h3>🌐 Переклад</h3><div class="uib-hint" style="margin-top:0"><b>${esc(text)}</b></div>
      ${TR_LANGS.map(([l, lab]) => `<div class="uib-f"><label>${lab === 'EN' ? 'English' : 'Русский'}</label><input class="uib-in" data-l="${l}" value="${esc(trGet(l, text))}"></div>`).join('')}
      <div class="uib-hint">Той самий напис будь-де в інтерфейсі перекладеться однаково. Усі переклади — у вкладці 🌐 ліворуч.</div>
      <div class="uib-row" style="justify-content:flex-end;margin-top:10px"><button class="uib-btn primary" data-ok>Готово</button></div>`);
    $$('[data-l]', m).forEach(i => i.oninput = () => trSet(i.dataset.l, text, i.value));
    $('[data-ok]', m).onclick = () => m.remove();
    const f = $('[data-l]', m); if (f) f.focus();
  }
  // додати 🌐 до текстових полів у панелі
  function addTrButtons(box) {
    $$('input.uib-in[type=text], input.uib-in:not([type]), textarea.uib-in:not(.code)', box).forEach(inp => {
      if (inp.dataset.trb || inp.closest('.uib-modal')) return;
      const k = inp.dataset.f || inp.dataset.k || '';
      if (TR_SKIP.has(k) || /^(f-)?(cls|uid|url|src|logo|sel)$/.test(inp.id || '')) return;
      inp.dataset.trb = '1';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'uib-trb'; b.textContent = '🌐'; b.title = 'Переклад цього напису (EN / RU)';
      b.onclick = e => { e.preventDefault(); trDialog(inp.value); };
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;gap:4px;align-items:flex-start';
      inp.replaceWith(wrap); wrap.appendChild(inp); wrap.appendChild(b);
      inp.style.flex = '1';
    });
  }

  // ── права панель: властивості ──────────────────────────────────────
  // ── складні поля: «що робить» (дія), список кнопок, вибір сторінки ──
  // Маленький будівник форм: поле → елемент, зміни — у obj, після — onChange().
  function formInto(box, fields, obj, onChange) {
    box.innerHTML = '';
    fields.forEach(f => {
      const w = document.createElement('div');
      w.className = 'uib-f' + (f.type === 'bool' ? ' ck' : '');
      const v = obj[f.k] ?? (typeof f.def === 'object' ? JSON.parse(JSON.stringify(f.def)) : f.def);
      const lab = `<label>${esc(f.label)}</label>`;
      const h = f.hint ? `<div class="h">${esc(f.hint)}</div>` : '';
      if (f.type === 'action') { w.innerHTML = lab + '<div class="cx"></div>'; obj[f.k] = v && v.id ? v : { id: '', args: {} }; mountAction(w.querySelector('.cx'), obj[f.k], onChange); }
      else if (f.type === 'items') { w.innerHTML = lab + '<div class="cx"></div>'; obj[f.k] = Array.isArray(v) ? v : []; mountItems(w.querySelector('.cx'), obj[f.k], f.fields || [], onChange); }
      else if (f.type === 'roles') {
        const roles = Array.isArray(v) ? v : [];
        w.innerHTML = lab + `<div class="uib-roles">` + [['', 'Усім'], ...ROLES].map(([r, l]) => `<label><input type="checkbox" data-r="${r}" ${r === '' ? (!roles.length ? 'checked' : '') : (roles.includes(r) ? 'checked' : '')}> ${l}</label>`).join('') + '</div>';
        w.querySelectorAll('[data-r]').forEach(cb => cb.onchange = () => {
          if (cb.dataset.r === '') obj[f.k] = [];
          else { const on = [...w.querySelectorAll('[data-r]')].filter(x => x.dataset.r && x.checked).map(x => x.dataset.r); obj[f.k] = on.length === ROLES.length ? [] : on; }
          w.querySelectorAll('[data-r]').forEach(x => { x.checked = x.dataset.r === '' ? !obj[f.k].length : obj[f.k].includes(x.dataset.r); });
          onChange();
        });
      } else if (f.type === 'uid') {
        const all = RT.allUids(E.layout);
        w.innerHTML = lab + `<select class="uib-in"><option value="">— обери —</option>${all.map(x => { const d = RT.blocks[x.b.type] || {}; return `<option value="${esc(x.uid)}" ${x.uid === v ? 'selected' : ''}>${esc(x.uid)} — ${esc(d.icon || '')} ${esc(d.label || x.b.type)} (${esc(x.page.title)})</option>`; }).join('')}</select>
          ${all.length ? '' : '<div class="h">Поки жоден блок не має «Свого ID». Відкрий потрібний блок і впиши ID внизу його налаштувань.</div>'}
          <button class="uib-btn" style="margin-top:6px" data-jump>✎ Редагувати оригінал</button>`;
        w.querySelector('select').onchange = e => { obj[f.k] = e.target.value; onChange(); };
        w.querySelector('[data-jump]').onclick = () => {
          const x = all.find(y => y.uid === obj[f.k]);
          if (!x) { toast('Спершу обери блок', true); return; }
          E.page = E.layout.pages.indexOf(x.page); E.sel = x.b.id; renderAll();
        };
      } else if (f.type === 'page') {
        w.innerHTML = lab + `<select class="uib-in"><option value="">—</option>${E.layout.pages.map(pg => `<option value="${esc(pg.id)}" ${pg.id === v ? 'selected' : ''}>${esc(pg.icon || '')} ${esc(pg.title)}</option>`).join('')}<option value="?" ${v === '?' ? 'selected' : ''}>❓ спитати при натисканні</option></select>` + h;
        w.querySelector('select').onchange = e => { obj[f.k] = e.target.value; onChange(); };
      } else {
        w.innerHTML = fieldHtml({ ...f, k: '_x' }, v).replace(/^<div class="uib-f[^"]*">/, '').replace(/<\/div>$/, '');
        const inp = w.querySelector('[data-f]');
        inp.removeAttribute('data-f');
        const set = () => {
          let x = inp.type === 'checkbox' ? inp.checked : inp.value;
          if (inp.type === 'number' || inp.type === 'range') x = +x || 0;
          obj[f.k] = x;
          onChange(inp.tagName === 'TEXTAREA' || inp.type === 'text');
        };
        inp.oninput = set;
        if (inp.type === 'checkbox' || inp.tagName === 'SELECT') inp.onchange = set;
      }
      box.appendChild(w);
    });
  }

  function mountAction(box, act, onChange) {
    const groups = RT.actionGroups();
    const def = RT.actions[act.id];
    box.innerHTML = `<select class="uib-in" style="margin-bottom:6px"><option value="">— нічого —</option>${Object.entries(groups).map(([g, xs]) =>
      `<optgroup label="${esc(g)}">${xs.map(([id, d]) => `<option value="${esc(id)}" ${id === act.id ? 'selected' : ''}>${esc(d.icon || '')} ${esc(d.label)}${d.roles ? ' (' + d.roles.join('/') + ')' : ''}</option>`).join('')}</optgroup>`).join('')}
      ${act.id && !def ? `<option value="${esc(act.id)}" selected>⚠ ${esc(act.id)} — застосунок вимкнений</option>` : ''}</select>
      <div class="args" style="padding-left:8px;border-left:2px solid var(--e-border)"></div>
      <div class="h">Значення «?» у полі — спитати людину при натисканні.</div>`;
    const sel = box.querySelector('select'), args = box.querySelector('.args');
    const drawArgs = () => {
      const d = RT.actions[act.id];
      act.args = act.args || {};
      if (d && (d.params || []).length) formInto(args, d.params, act.args, onChange); else args.innerHTML = '';
    };
    sel.onchange = () => { act.id = sel.value; act.args = {}; drawArgs(); onChange(); };
    drawArgs();
  }

  function mountItems(box, list, fields, onChange) {
    const draw = () => {
      box.innerHTML = '';
      list.forEach((it, i) => {
        const c = document.createElement('div');
        c.className = 'uib-page';
        const d = it.act && RT.actions[it.act.id];
        c.innerHTML = `<div class="uib-row"><b style="flex:1;cursor:pointer" data-t>${esc(it.label || 'Кнопка')} <span class="h" style="font-weight:400">${d ? '· ' + esc(d.label) : ''}</span></b>
          <button class="uib-btn" data-u title="Вище">↑</button><button class="uib-btn" data-d title="Нижче">↓</button><button class="uib-btn danger" data-x title="Прибрати">✕</button></div>
          <div class="body" style="display:${it._open ? '' : 'none'};margin-top:8px"></div>`;
        const body = c.querySelector('.body');
        if (it._open) formInto(body, fields, it, soft => { c.querySelector('[data-t]').firstChild.textContent = (it.label || 'Кнопка') + ' '; onChange(soft); });
        c.querySelector('[data-t]').onclick = () => { it._open = !it._open; draw(); };
        c.querySelector('[data-u]').onclick = () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); onChange(); } };
        c.querySelector('[data-d]').onclick = () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); onChange(); } };
        c.querySelector('[data-x]').onclick = () => { list.splice(i, 1); draw(); onChange(); };
        box.appendChild(c);
      });
      const add = document.createElement('button');
      add.className = 'uib-btn pri';
      add.textContent = '＋ Додати';
      add.onclick = () => {
        const it = { _open: true };
        fields.forEach(f => { if (f.def !== undefined) it[f.k] = typeof f.def === 'object' ? JSON.parse(JSON.stringify(f.def)) : f.def; });
        list.forEach(x => { x._open = false; });
        list.push(it); draw(); onChange();
      };
      box.appendChild(add);
    };
    draw();
  }

  function fieldHtml(f, v) {
    const h = f.hint ? `<div class="h">${esc(f.hint)}</div>` : '';
    const id = 'f-' + f.k;
    switch (f.type) {
      case 'action': case 'items': case 'page': return `<div class="uib-f" data-cx="${f.k}"></div>`;
      case 'counter': return fieldHtml({ ...f, type: 'select', options: RT.counterOptions(v), hint: f.hint || '🔧 «Свій запит до API…» — цифра з будь-якої адреси API · 📖 довідник у тому ж вікні' }, v ?? '');
      case 'uid': return `<div class="uib-f" data-cx="${f.k}"></div>`;
      case 'bool': return `<div class="uib-f ck"><label><input type="checkbox" data-f="${f.k}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>${h}</div>`;
      case 'select': return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><select class="uib-in" id="${id}" data-f="${f.k}">${f.options.map(([o, l]) => `<option value="${esc(o)}" ${String(v) === String(o) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${h}</div>`;
      case 'textarea': return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><textarea class="uib-in" id="${id}" data-f="${f.k}">${esc(v)}</textarea>${h}</div>`;
      case 'code': return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><textarea class="uib-in code" spellcheck="false" id="${id}" data-f="${f.k}">${esc(v)}</textarea>${h}</div>`;
      case 'number': return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><input class="uib-in" type="number" id="${id}" data-f="${f.k}" value="${esc(v ?? '')}">${h}</div>`;
      case 'color': return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><input type="color" id="${id}" data-f="${f.k}" value="${esc(v || '#7c5cff')}">${h}</div>`;
      case 'range': return `<div class="uib-f"><label for="${id}">${esc(f.label)}: <b data-rv="${f.k}">${esc(v)}</b></label><input type="range" style="width:100%" id="${id}" min="${f.min}" max="${f.max}" data-f="${f.k}" value="${esc(v)}">${h}</div>`;
      case 'roles': return `<div class="uib-f" data-rolebox><label>${esc(f.label)}</label>${rolesHtml(v)}${h}</div>`;
      default: return `<div class="uib-f"><label for="${id}">${esc(f.label)}</label><input class="uib-in" id="${id}" data-f="${f.k}" value="${esc(v ?? '')}">${h}</div>`;
    }
  }

  function renderRight() {
    const R = $('#uib-right');
    if (isStd() && E.page === -1) { renderStdRight(R); return; }
    const b = E.sel && findBlock(E.sel);
    if (!b) {
      const pg = curPage();
      R.innerHTML = `<div class="uib-rt">📄 ${esc(pg.title)}</div>
        <div class="uib-hint" style="margin-top:0">Клікни блок на полотні, щоб налаштувати його. Тут — увесь інтерфейс:</div>
        <hr class="uib-sep">
        <div class="uib-f"><label>Опис (видно в «Застосунках»)</label><textarea class="uib-in" id="uib-desc">${esc(E.description)}</textarea></div>
        <div class="uib-hint">Блоків на сторінці: ${pg.blocks.length} · сторінок: ${E.layout.pages.length}<br><br>
        <b>Підказки</b><br>• Delete — видалити виділений блок, Ctrl+Z — скасувати, Ctrl+S — зберегти.<br>
        • «🖱 Взаємодія» — щоб гортати каталог чи відкривати арти прямо на полотні.<br>
        • «Дивитись як» — що побачать модератор і звичайний користувач.<br>
        • Якщо щось зламається — <code>/ui-select</code> завжди дасть обрати інший інтерфейс.</div>`;
      $('#uib-desc').oninput = e => { E.description = e.target.value; E.dirty = true; status(); };
      return;
    }
    const d = RT.blocks[b.type] || { props: [] };
    const props = RT.blockProps(b);
    R.innerHTML = `<div class="uib-rt">${esc(d.icon || '')} ${esc(d.label || b.type)}</div>` +
      (d.props || []).map(f => fieldHtml(f, props[f.k])).join('') +
      '<hr class="uib-sep"><div class="uib-grp">Загальне</div>' +
      RT.commonProps.map(f => fieldHtml(f, b[f.k] ?? f.def)).join('') +
      `<div class="uib-row"><button class="uib-btn" data-a="dup">⧉ Копія</button><button class="uib-btn danger" data-a="del">🗑 Видалити</button></div>`;
    const common = new Set(RT.commonProps.map(f => f.k));
    let timer = null;
    $$('[data-f]', R).forEach(inp => {
      const k = inp.dataset.f;
      const apply = () => {
        push();
        let v = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (inp.type === 'number' || inp.type === 'range') v = +v || 0;
        if (k === 'uid') {
          v = String(v).trim();
          const clash = v && RT.allUids(E.layout).find(x => x.uid === v && x.b !== b);
          inp.style.outline = clash ? '2px solid #ef4444' : '';
          inp.title = clash ? 'Такий ID уже має інший блок' : '';
          if (clash) return;
        }
        if (common.has(k)) b[k] = v; else b.props[k] = v;
        const rv = $(`[data-rv="${k}"]`, R);
        if (rv) rv.textContent = v;
        clearTimeout(timer);
        timer = setTimeout(() => rerenderBlock(b), inp.tagName === 'TEXTAREA' || inp.type === 'text' ? 350 : 0);
      };
      inp.oninput = apply;
      if (inp.type === 'checkbox' || inp.tagName === 'SELECT') inp.onchange = apply;
    });
    const rb = $('[data-rolebox]', R);
    if (rb) bindRoles(rb, b, () => rerenderBlock(b));
    // складні поля (дія, список кнопок, сторінка)
    $$('[data-cx]', R).forEach(w => {
      const f = (d.props || []).find(x => x.k === w.dataset.cx);
      if (!f) return;
      if (b.props[f.k] === undefined && props[f.k] !== undefined) b.props[f.k] = JSON.parse(JSON.stringify(props[f.k]));
      const holder = document.createElement('div');
      w.replaceWith(holder);
      formInto(holder, [f], b.props, soft => {
        push();
        clearTimeout(timer);
        timer = setTimeout(() => rerenderBlock(b), soft ? 400 : 0);
      });
    });
    $$('[data-a]', R).forEach(x => x.onclick = () => blockAction(b.id, x.dataset.a));
    addTrButtons(R);
    // кнопки в списках (items) домальовуються пізніше
    if (!R._trObs) { R._trObs = new MutationObserver(() => addTrButtons(R)); R._trObs.observe(R, { childList: true, subtree: true }); }
  }

  // ── відкрити / зберегти ────────────────────────────────────────────
  // ── свій лічильник з API: будь-який <select> лічильника, вибрали «🔧 Свій запит…» ──
  const API_EXAMPLES = [
    ['/api/pending?limit=1', 'total', 'Файли на перевірку'],
    ['/api/tag-suggestions/count', 'count', 'Запропоновані теги'],
    ['/api/chat/unread-count', 'count', 'Непрочитані в чаті'],
    ['/api/duplicate-scan', '', 'Пари дублікатів'],
    ['/api/trash', '', 'Файлів у кошику'],
    ['/api/trash/orphans', '', 'Файли-сироти'],
    ['/api/artists', '', 'Авторів в архіві'],
    ['/api/artists', 'sum:total_files', 'Файлів у всіх авторів разом'],
    ['/api/artists', 'is_fav=true', 'Улюблених авторів'],
    ['/api/artists', 'sum:pending_count', 'Чекають перевірки по всіх авторах'],
    ['/api/favorite-artists', '', 'Мої улюблені автори'],
    ['/api/fav-folders', '', 'Улюблені папки'],
    ['/api/pools', '', 'Пулів'],
    ['/api/pools', 'sum:cnt', 'Файлів у пулах'],
    ['/api/tags', '', 'Тегів'],
    ['/api/gallery/ids', 'ids', 'Артів у стрічці (що бачу я)'],
    ['/api/recent', '', 'Останні завантажені (до ліміту списку)'],
    ['/api/jobs?limit=50', 'status=running|pending', 'Фонові задачі, що йдуть'],
    ['/api/jobs?limit=50', 'status=failed', 'Задачі з помилкою (з останніх 50)'],
    ['/api/status', 'running', 'Архіватор працює (1/0)'],
    ['/api/status', 'queue', 'Черга архіватора'],
    ['/api/users/list', '', 'Користувачів (admin)'],
    ['/api/password-requests', '', 'Запити на скидання пароля (admin)'],
    ['/api/access-codes', 'used_at=null', 'Невикористані коди доступу (admin)'],
    ['/api/modlog', 'total', 'Записів у журналі модерації'],
    ['/api/shares', '', 'Мої поширення'],
    ['/api/external-archives', '', 'Підключені чужі архіви'],
  ];
  function counterHelpHtml() {
    return `<div class="uib-grp">Готові лічильники (у списку)</div>
      <table class="uib-tbl">${Object.entries(RT.counters).map(([k, c]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(c.label)}</td><td class="h">${esc(c.src || 'від застосунку ' + (c.app || ''))}</td></tr>`).join('')}</table>
      <div class="uib-grp">Як писати «що взяти»</div>
      <div class="uib-hint" style="margin-top:0">
        <b>порожньо</b> — саме число; якщо прийшов список — скільки в ньому; якщо об'єкт — його count / total / items<br>
        <b>total</b>, <b>a.b.c</b> — поле (якщо там список — його довжина)<br>
        <b>status=running|pending</b> — скільки записів у списку з таким значенням (<code>null</code>, <code>true</code> теж можна)<br>
        <b>items:status=new</b> — те саме для списку всередині поля items<br>
        <b>sum:cnt</b> — сума поля по списку (<b>sum:items.cnt</b> — у полі items)<br>
        Запит іде від імені того, хто дивиться: кому API не дає доступу — той цифри не бачить. Оновлюється раз на 20 с.</div>`;
  }
  function apiCounterDialog(cur, done) {
    const a = RT.parseApiCounter(cur) || { path: '', field: '' };
    const m = modal(`<h3>🔧 Цифра з API</h3>
      <div class="uib-f"><label>Адреса (GET)</label><input class="uib-in" data-p placeholder="/api/pending?limit=1" value="${esc(a.path)}"></div>
      <div class="uib-f"><label>Що взяти з відповіді (порожньо — само)</label><input class="uib-in" data-fl placeholder="total" value="${esc(a.field)}"></div>
      <div class="uib-row"><button class="uib-btn" data-t>▶ Перевірити</button><span data-res class="uib-hint" style="margin:0"></span></div>
      <pre data-raw style="max-height:140px;overflow:auto;font-size:11px;background:#0005;padding:8px;border-radius:8px;display:none;white-space:pre-wrap"></pre>
      <div class="uib-grp">Приклади — клікни</div>
      <div class="uib-list">${API_EXAMPLES.map(([p, f, l], i) => `<div class="uib-list-item" style="cursor:pointer;padding:6px 10px" data-ex="${i}"><div style="flex:1">${esc(l)}<div class="d"><code>${esc(p)}</code>${f ? ' → <code>' + esc(f) + '</code>' : ''}</div></div></div>`).join('')}</div>
      <details style="margin-top:10px"><summary>📖 Довідник: усі цифри і як вони рахуються</summary>${counterHelpHtml()}</details>
      <div class="uib-row" style="justify-content:flex-end;margin-top:12px"><button class="uib-btn" data-x>Скасувати</button><button class="uib-btn primary" data-ok>Готово</button></div>`);
    const P = $('[data-p]', m), F = $('[data-fl]', m);
    const test = async () => {
      const r = $('[data-res]', m), raw = $('[data-raw]', m);
      if (!P.value.trim().startsWith('/')) { r.textContent = 'Адреса має починатись з /api/…'; return; }
      r.textContent = '…';
      try {
        const data = await RT.api(P.value.trim());
        r.innerHTML = 'Буде: <b style="font-size:16px">' + esc(String(RT.apiCounterValue(data, F.value.trim()))) + '</b>';
        raw.style.display = ''; raw.textContent = JSON.stringify(data, null, 1).slice(0, 3000);
      } catch (e) { r.textContent = '✕ ' + e.message; raw.style.display = 'none'; }
    };
    $('[data-t]', m).onclick = test;
    $$('[data-ex]', m).forEach(x => x.onclick = () => { const [p, f] = API_EXAMPLES[+x.dataset.ex]; P.value = p; F.value = f; test(); });
    $('[data-x]', m).onclick = () => { m.remove(); done(null); };
    $('[data-ok]', m).onclick = () => {
      if (!P.value.trim().startsWith('/')) { toast('Адреса має починатись з /api/…', true); return; }
      m.remove(); done('api:' + P.value.trim() + (F.value.trim() ? '#' + F.value.trim() : ''));
    };
  }
  document.addEventListener('input', e => { if (e.target.tagName === 'SELECT' && e.target.value === '__api__') e.stopImmediatePropagation(); }, true);
  document.addEventListener('focusin', e => { if (e.target.tagName === 'SELECT') e.target.dataset.prev = e.target.value; }, true);
  document.addEventListener('change', e => {
    const sel = e.target;
    if (sel.tagName !== 'SELECT' || sel.value !== '__api__') return;
    e.stopImmediatePropagation();
    const prev = sel.dataset.prev && sel.dataset.prev !== '__api__' ? sel.dataset.prev : '';
    apiCounterDialog(prev, key => {
      if (!key) { sel.value = prev; return; }
      let o = [...sel.options].find(x => x.value === key);
      if (!o) { const a = RT.parseApiCounter(key); o = new Option('🔧 API: ' + a.path + (a.field ? ' → ' + a.field : ''), key); sel.add(o, sel.options[sel.options.length - 1]); }
      sel.value = key; sel.dataset.prev = key;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sel.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }, true);

  function modal(html) {
    const m = document.createElement('div');
    m.className = 'uib-modal';
    m.innerHTML = `<div>${html}</div>`;
    m.onclick = e => { if (e.target === m) m.remove(); };
    document.body.appendChild(m);
    return m;
  }

  async function openDialog() {
    const m = modal('<h3>Зібрані інтерфейси</h3><div id="uib-ol">Завантаження…</div><div class="uib-row" style="justify-content:flex-end;margin-top:10px"><button class="uib-btn" data-x>Закрити</button></div>');
    $('[data-x]', m).onclick = () => m.remove();
    let r;
    try { r = await api('/list'); } catch (e) { $('#uib-ol', m).textContent = e.message; return; }
    const box = $('#uib-ol', m);
    let tpl = { items: [] };
    try { tpl = await api('/templates'); } catch (e) { /* без шаблонів */ }
    const tplHtml = tpl.items.length ? '<div class="uib-grp">Шаблони — відкриваються як новий, оригінал не змінюється</div>' + tpl.items.map((t, i) =>
      `<div class="uib-list-item"><div style="flex:1"><b>📦 ${esc(t.name)}</b><div class="d">${esc(t.description)}</div></div>
       <button class="uib-btn" data-tpl="${i}">Відкрити як новий</button></div>`).join('') + '<div class="uib-grp">Зібрані</div>' : '';
    const bindTpl = () => $$('[data-tpl]', box).forEach(b => b.onclick = () => {
      if (E.dirty && !confirm('Незбережені зміни пропадуть. Відкрити шаблон?')) return;
      const t = tpl.items[+b.dataset.tpl];
      Object.assign(E, { id: null, name: t.name.replace(/\s*\(шаблон\)\s*/i, '') + ' (мій)', description: t.description,
        layout: RT.normalize(t.layout), page: 0, sel: null, hist: [], fut: [], dirty: true });
      $('#uib-name').value = E.name;
      history.replaceState(null, '', location.pathname);
      m.remove(); runUserJs(false); RT.injectCss('uib-user-css', E.layout.css); renderAll();
      toast('Шаблон відкрито. Зміни — і збережи як свій застосунок');
    });
    if (!r.items.length) { box.innerHTML = tplHtml + '<div class="uib-hint">Ще жодного — збери перший і натисни «Зберегти як застосунок».</div>'; bindTpl(); return; }
    box.innerHTML = tplHtml + r.items.map(it => `<div class="uib-list-item"><div style="flex:1"><b>${esc(it.name)}</b> ${it.active ? '<span class="st" style="color:#3ccf8e">● активний</span>' : ''}
      <div class="d">${esc(it.id)} · v${esc(it.version)} · ${it.status === 'enabled' ? 'увімкнений' : 'вимкнений'}</div></div>
      <button class="uib-btn" data-o="${esc(it.id)}">Відкрити</button>
      ${it.active ? '' : `<button class="uib-btn" data-act="${esc(it.id)}" title="Показувати всім замість поточного">Зробити активним</button>`}
      <button class="uib-btn danger" data-del="${esc(it.id)}" title="Видалити">🗑</button></div>`).join('');
    bindTpl();
    $$('[data-o]', box).forEach(b => b.onclick = async () => {
      if (E.dirty && !confirm('Незбережені зміни пропадуть. Відкрити інший?')) return;
      m.remove(); await loadUi(b.dataset.o);
    });
    $$('[data-act]', box).forEach(b => b.onclick = async () => {
      try { await api('/activate/' + b.dataset.act, { method: 'POST' }); toast('Тепер цей інтерфейс бачать усі'); m.remove(); openDialog(); }
      catch (e) { toast(e.message, true); }
    });
    $$('[data-del]', box).forEach(b => b.onclick = async () => {
      if (!confirm(`Видалити інтерфейс «${b.dataset.del}» назавжди? (Можна спершу зробити ⬇ Експорт.)`)) return;
      try {
        const res = await api('/delete/' + b.dataset.del, { method: 'POST' });
        if (E.id === b.dataset.del) { E.id = null; E.dirty = true; status(); }
        toast(res.active ? 'Видалено' : 'Видалено. Жоден інтерфейс зараз не активний — архів покаже вибір інтерфейсу.');
        m.remove(); openDialog();
      } catch (e) { toast(e.message, true); }
    });
  }

  async function loadUi(id) {
    try {
      const r = await api('/load/' + encodeURIComponent(id));
      Object.assign(E, { id, name: r.manifest.name, description: r.manifest.description || '', layout: RT.normalize(r.layout),
        page: 0, sel: null, pick: null, hist: [], fut: [], dirty: false });
      if (isStd()) { E.page = -1; E.tab = 'std'; stdFrame = null; }
      $('#uib-name').value = E.name;
      history.replaceState(null, '', '?id=' + encodeURIComponent(id));
      runUserJs(false);
      RT.injectCss('uib-user-css', E.layout.css);
      renderAll();
    } catch (e) { toast('Не вдалося відкрити: ' + e.message, true); }
  }

  function saveDialog() {
    const isNew = !E.id;
    const m = modal(`<h3>${isNew ? 'Зберегти як новий застосунок' : 'Зберегти зміни'}</h3>
      <div class="uib-f"><label>Назва</label><input class="uib-in" id="sv-name" value="${esc(E.name)}"></div>
      <div class="uib-f"><label>id застосунку</label><input class="uib-in" id="sv-id" value="${esc(E.id || '')}" ${isNew ? '' : 'disabled'} placeholder="порожньо — з назви (ui-…)">
        <div class="h">Лише a-z, 0-9, - і _. Після збереження не змінюється.</div></div>
      <div class="uib-f"><label>Опис</label><textarea class="uib-in" id="sv-desc">${esc(E.description)}</textarea></div>
      <div class="uib-f ck"><label><input type="checkbox" id="sv-act"> Одразу зробити активним (його побачать усі)</label></div>
      <div class="uib-hint">Інтерфейс зберігається як окремий застосунок поруч із налаштуваннями архіву — оновлення образу його не зітре.
        Він з’явиться в «Застосунках» з позначкою 🖥 інтерфейс.</div>
      ${isNew ? '' : '<div class="uib-row" style="margin-top:8px"><button class="uib-btn" id="sv-copy">Зберегти як копію…</button></div>'}
      <div class="uib-row" style="justify-content:flex-end;margin-top:14px"><button class="uib-btn" data-x>Скасувати</button><button class="uib-btn pri" id="sv-go">💾 Зберегти</button></div>`);
    $('[data-x]', m).onclick = () => m.remove();
    const copy = $('#sv-copy', m);
    if (copy) copy.onclick = () => { E.id = null; m.remove(); E.name = E.name + ' (копія)'; $('#uib-name').value = E.name; saveDialog(); };
    $('#sv-go', m).onclick = async () => {
      const btn = $('#sv-go', m);
      btn.disabled = true; btn.textContent = 'Зберігаю…';
      try {
        const r = await api('/save', { method: 'POST', body: {
          id: $('#sv-id', m).value.trim() || null, new: isNew, name: $('#sv-name', m).value.trim(),
          description: $('#sv-desc', m).value.trim(), layout: clean(E.layout), activate: $('#sv-act', m).checked } });
        E.id = r.id; E.name = $('#sv-name', m).value.trim(); E.description = $('#sv-desc', m).value.trim();
        $('#uib-name').value = E.name;
        E.dirty = false; status();
        history.replaceState(null, '', '?id=' + encodeURIComponent(r.id));
        m.remove();
        toast(r.active ? `Збережено (v${r.version}) і зроблено активним — відкрий архів` : `Збережено як застосунок «${r.id}» (v${r.version})`);
      } catch (e) {
        btn.disabled = false; btn.textContent = '💾 Зберегти';
        toast(e.message, true);
      }
    };
  }

  // ── старт ──────────────────────────────────────────────────────────
  async function init() {
    RT.injectCss('uirt-base', RT.baseCss);
    let me = {};
    try { me = await RT.api('/api/auth/me'); } catch (e) { /* */ }
    if (!me.authenticated || me.role !== 'admin') {
      $('#uib').innerHTML = `<div class="uib-deny"><h2>🛠 Конструктор інтерфейсу</h2>
        <p>Збирати інтерфейс може лише адміністратор архіву.</p>
        <p><a class="uib-btn pri" href="/ui-select">${me.authenticated ? 'Назад' : 'Увійти'}</a></p></div>`;
      return;
    }
    E.me = me;
    await Promise.all([RT.loadAppBlocks(), RT.loadPerms()]);
    RT.startBadges();
    shell();
    const qs = new URLSearchParams(location.search);
    const id = qs.get('id'), tplId = qs.get('template');
    if (id) { E.layout = starter(); await loadUi(id); }
    else if (tplId) {
      E.layout = starter();
      try {
        const t = ((await api('/templates')).items || []).find(x => x.id === tplId);
        if (!t) throw new Error('немає шаблону «' + tplId + '»');
        Object.assign(E, { name: t.name.replace(/\s*\(шаблон\)\s*/i, '') + ' (мій)', description: t.description,
          layout: RT.normalize(t.layout), dirty: true });
        $('#uib-name').value = E.name;
        history.replaceState(null, '', location.pathname);
        runUserJs(false);
      } catch (e) { toast('Не вдалося відкрити шаблон: ' + e.message, true); }
      renderAll();
    }
    else { E.layout = starter(); renderAll(); }
    RT.injectCss('uib-user-css', E.layout.css);
  }

  init();
})();
