/* Блоки конструктора інтерфейсу від застосунку «Furry»: автори й пули.
 * Вантажаться рушієм (UIRT), лише коли застосунок увімкнений.
 */
(function () {
  'use strict';
  const RT = window.UIRT, blocks = RT.blocks, esc = RT.esc;
  const sizeProp = { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 };

  blocks.artists = {
    label: 'Автори', icon: '👤', group: 'data',
    props: [
      { k: 'view', label: 'Вигляд', type: 'select', options: [['list', 'Список'], ['chips', 'Хмаринка'], ['tiles', 'Плитки з артом']], def: 'list' },
      { k: 'sort', label: 'Сортування', type: 'select', options: [['name', 'За іменем'], ['files', 'За кількістю'], ['recent', 'Нещодавно оновлені']], def: 'name' },
      { k: 'limit', label: 'Скільки (0 — всі)', type: 'number', def: 0 },
      { k: 'filter', label: 'Поле пошуку', type: 'bool', def: true },
      { k: 'favOnly', label: 'Лише улюблені автори', type: 'bool' },
      { k: 'count', label: 'Показувати кількість', type: 'bool', def: true },
      { k: 'size', label: 'Показувати, скільки важить', type: 'bool', def: false },
      { k: 'dupCheck', label: 'Коли востаннє перевірявся на дублікати', type: 'bool', def: false },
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
        const extra = a => [p.size ? '💾 ' + RT.fmtSize(a.total_size) : '', p.dupCheck ? '🔍 ' + (a.last_dup_check ? RT.fmtDate(a.last_dup_check) : 'ще ні') : ''].filter(Boolean).join(' · ');
        const n = a => (extra(a) ? `<span class="uirt-muted" style="font-size:.8em;margin-left:auto;margin-right:8px">${extra(a)}</span>` : '') + (p.count ? `<b>${a.total_files || 0}</b>` : '');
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

  blocks.pools = {
    label: 'Пули', icon: '📚', group: 'data',
    props: [
      { k: 'artist', label: 'Лише цього автора (ім’я; порожньо — за вибраним або всі)', type: 'text' },
      { k: 'follow', label: 'Показувати пули вибраного автора', type: 'bool', def: true },
      { k: 'limit', label: 'Скільки (0 — всі)', type: 'number', def: 0 },
      { k: 'height', label: 'Висота списку, px (0 — без прокрутки)', type: 'number', def: 400 },
      { k: 'target', label: 'Після вибору перейти на сторінку (id)', type: 'text' },
      { k: 'edit', label: 'Кнопка ✎ «Редагувати пул» (модераторам)', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      const draw = async () => {
        const f = RT.state.filter || {};
        const ed = p.edit !== false && RT.canEditPools(ctx.role);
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
          `<div class="row ${f.pool === r.name && String(f.artist_id) === String(r.artist_id) ? 'on' : ''}" data-i="${i}"><span>📚 ${esc(r.name)}${artistId ? '' : ` <span class="uirt-muted">· ${esc(r.artist_name)}</span>`}</span><span style="display:flex;gap:8px;align-items:center"><b>${r.cnt || 0}</b>${ed ? `<a href="#" data-ed="${i}" title="Редагувати пул" style="text-decoration:none">✎</a>` : ''}</span></div>`).join('') + '</div>'
          : '<span class="uirt-muted">Пулів немає</span>';
        el.querySelectorAll('[data-ed]').forEach(x => x.onclick = e => {
          e.preventDefault(); e.stopPropagation();
          const r = rows[+x.dataset.ed];
          RT.openPoolEditor({ artistId: r.artist_id, pool: r.name, lockArtist: true, onClose: draw });
        });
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


  blocks.runner = {
    label: 'Запуск архіватора', icon: '▶', group: 'admin',
    props: [
      { k: 'artistField', label: 'Поле «лише цей автор»', type: 'bool', def: true },
      { k: 'btnRun', label: '▶ Запустити (скачати нове)', type: 'bool', def: true },
      { k: 'btnDry', label: 'Пробний запуск', type: 'bool', def: true },
      { k: 'btnDup', label: 'Пошук дублікатів', type: 'bool', def: true },
      { k: 'btnPools', label: 'Перевірити пули', type: 'bool', def: true },
      { k: 'btnSync', label: 'Синхронізація (адмін)', type: 'bool', def: true },
      { k: 'btnTags', label: 'Міграція тегів (адмін)', type: 'bool', def: false },
      { k: 'btnSizes', label: 'Дописати розміри файлів (адмін)', type: 'bool', def: false },
      { k: 'btnCleanup', label: 'Очищення (адмін)', type: 'bool', def: false },
      { k: 'log', label: 'Журнал виконання', type: 'bool', def: true },
      { k: 'logHeight', label: 'Висота журналу, px', type: 'number', def: 360 },
      { k: 'logLines', label: 'Скільки останніх рядків показувати', type: 'number', def: 500, hint: 'До 5000. Старіші рядки самі зникають зверху' },
    ],
    render(el, p, ctx) {
      if (!['moderator', 'admin'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      const adm = ctx.role === 'admin';
      const B = [['btnRun', 'run', '▶ Запустити', {}], ['btnDry', 'dry', 'Пробний запуск', { dry_run: true }],
        ['btnDup', 'dup', '🔍 Пошук дублікатів', { find_duplicates: true }], ['btnPools', 'pools', '📚 Перевірити пули', { recheck_pools: true }],
        ['btnSync', 'sync', '⟳ Синхронізація', { sync_all: true }, 1], ['btnTags', 'tags', 'Міграція тегів', { migrate_tags: true }, 1],
        ['btnSizes', 'sizes', 'Дописати розміри', { backfill_sizes: true }, 1], ['btnCleanup', 'clean', '🧹 Очищення', { cleanup: true }, 1]]
        .filter(b => p[b[0]] && (adm || !b[4]));
      el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          ${p.artistField ? `<input class="uirt-input" data-artist placeholder="${adm ? 'Лише цей автор (порожньо — усі)' : 'Автор (обов’язково)'}" style="width:240px">` : ''}
          ${B.map(b => `<button class="uirt-btn ${b[1] === 'run' ? '' : 'ghost'}" data-b="${b[1]}">${b[2]}</button>`).join('')}
          <button class="uirt-btn ghost" data-stop>■ Зупинити</button><span class="st uirt-muted"></span></div>
        <div class="now"></div>
        ${p.log ? `<pre class="lg" style="margin:0;height:${+p.logHeight || 360}px;overflow:auto;background:#0008;color:#cfd3dc;border-radius:var(--u-radius);padding:10px;font:12px ui-monospace,Consolas,monospace;white-space:pre-wrap"></pre>` : ''}`;
      const st = el.querySelector('.st'), lg = el.querySelector('.lg'), now = el.querySelector('.now');
      now.onclick = async e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        b.disabled = true;
        try { await RT.api(`/api/jobs/${b.dataset.x}/cancel`, { method: 'POST' }); } catch (x) { RT.toast(x.message, true); }
        setTimeout(status, 400);
      };
      const status = async () => {
        try {
          const s = await RT.api('/api/status');
          const q = s.queue || [], c = s.current;
          st.textContent = s.running || c ? '⏳ працює' : '● зупинено';
          // що саме йде, скільки вже, останній рядок; далі — черга, кожну можна прибрати
          const ago = n => n < 60 ? n + ' с' : n < 3600 ? Math.floor(n / 60) + ' хв' : Math.floor(n / 3600) + ' год ' + Math.floor(n % 3600 / 60) + ' хв';
          const x = id => `<button class="uirt-btn ghost" data-x="${id}" title="Скасувати" style="padding:2px 9px;margin-left:auto">✕</button>`;
          const html = (c ? `<div class="uirt-card" style="padding:9px 12px;margin-bottom:6px"><div style="display:flex;gap:8px;align-items:center">
                <b>⏳ ${esc(c.what)}</b><span class="uirt-muted">${ago(c.seconds)}</span>${c.phase === 'after' ? '' : x(c.id)}</div>
              <div class="uirt-muted" style="font-size:.85em;margin-top:3px;overflow-wrap:anywhere">${c.phase === 'after' ? 'Завершується: заміна файлів на сторінки пулів' : esc(c.message || '')}</div>
              ${c.phase !== 'after' && c.silent > 120 ? `<div style="font-size:.85em;margin-top:3px;color:#e0a030">Немає нових рядків уже ${ago(c.silent)}</div>` : ''}</div>` : '') +
            q.map((r, i) => `<div class="uirt-card" style="padding:6px 12px;margin-bottom:6px;display:flex;gap:8px;align-items:center"><span class="uirt-muted">🕒 ${i + 1}.</span><span>${esc(r.what)}</span>${x(r.id)}</div>`).join('');
          if (now._h !== html) { now._h = html; now.innerHTML = html; }
        } catch (e) { st.textContent = ''; }
      };
      el.querySelectorAll('[data-b]').forEach(btn => btn.onclick = async () => {
        const b = B.find(x => x[1] === btn.dataset.b), artist = ((el.querySelector('[data-artist]') || {}).value || '').trim();
        if (b[1] === 'clean' && !confirm('Очищення видаляє з бази записи без файлів. Продовжити?')) return;
        try {
          const r = await RT.api('/api/run', { method: 'POST', body: { ...b[3], ...(artist ? { artist } : {}) } });
          st.textContent = r.queued ? `🕒 у черзі, перед ним ще ${r.queued}` : '⏳ запущено';
          setTimeout(status, 1500);
        }
        catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
      });
      el.querySelector('[data-stop]').onclick = async () => {
        try { await RT.api('/api/stop', { method: 'POST' }); } catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
        status();
      };
      let es = null, flushT = null;
      if (lg && !ctx.editing && window.EventSource) {
        // Рядки збираються пачкою й додаються окремими вузлами. Переписувати весь
        // текст на кожен рядок не можна: на довгій історії сторінка зависала.
        const max = Math.min(5000, Math.max(50, +p.logLines || 500));
        let buf = [];
        const flush = () => {
          flushT = null;
          const stick = lg.scrollHeight - lg.scrollTop - lg.clientHeight < 40;
          const f = document.createDocumentFragment();
          buf.slice(-max).forEach(t => { const d = document.createElement('div'); d.textContent = t; f.appendChild(d); });
          buf = [];
          lg.appendChild(f);
          const extra = lg.childElementCount - max;
          if (extra > 0) { const r = document.createRange(); r.setStart(lg, 0); r.setEnd(lg, extra); r.deleteContents(); }
          if (stick) lg.scrollTop = lg.scrollHeight;
        };
        es = new EventSource('/api/logs/stream?tail=' + max);
        es.onmessage = e => {
          let line = e.data;
          try { line = JSON.parse(e.data); } catch (x) { /* текст */ }
          buf.push(typeof line === 'string' ? line : (line.text || line.msg || line.line || JSON.stringify(line)));
          if (buf.length > max * 2) buf = buf.slice(-max);
          if (!flushT) flushT = setTimeout(flush, 150);
        };
      } else if (lg) lg.textContent = 'Журнал з’явиться в готовому інтерфейсі';
      status();
      const t = !ctx.editing ? setInterval(status, 4000) : null;
      return () => { clearInterval(t); clearTimeout(flushT); if (es) es.close(); };
    },
  };

  blocks['artists-manage'] = {
    label: 'Автори — керування', icon: '🗂', group: 'admin',
    props: [
      { k: 'add', label: 'Додати автора (завантажити)', type: 'bool', def: true },
      { k: 'stats', label: 'Кількість файлів, дати', type: 'bool', def: true },
      { k: 'fav', label: '★ улюблений автор', type: 'bool', def: true },
      { k: 'auto', label: 'Перемикач «оновлювати автоматично»', type: 'bool', def: true },
      { k: 'actions', label: 'Дії: оновити, дублікати, пули', type: 'bool', def: true },
      { k: 'aliases', label: 'Інші назви автора', type: 'bool', def: true },
      { k: 'forget', label: 'Прибрати автора з бази (адмін)', type: 'bool', def: false },
      { k: 'pageSize', label: 'Авторів за раз', type: 'number', def: 50 },
      { k: 'target', label: 'Клік по імені — фільтр і перехід на сторінку (id)', type: 'text' },
    ],
    async render(el, p, ctx) {
      if (!['moderator', 'admin'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      const adm = ctx.role === 'admin';
      const dt = v => v ? new Date(v).toLocaleDateString() : '—';
      el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <input class="uirt-input" data-q placeholder="Пошук автора…" style="flex:1;min-width:180px">
          ${p.add ? '<input class="uirt-input" data-new placeholder="Новий автор (нік на джерелі)" style="width:240px"><button class="uirt-btn" data-addbtn>⬇ Додати</button>' : ''}</div>
        <div class="st uirt-muted" style="font-size:.9em;margin-bottom:6px"></div><div class="ls" style="display:flex;flex-direction:column;gap:6px"></div><div class="uirt-more"></div>`;
      const ls = el.querySelector('.ls'), st = el.querySelector('.st'), more = el.querySelector('.uirt-more'), q = el.querySelector('[data-q]');
      let all = [], shown = 0;
      const run = async (body, what) => {
        try { const r = await RT.api('/api/run', { method: 'POST', body }); st.textContent = r.queued ? `🕒 ${what} — у черзі (перед ним ще ${r.queued})` : `⏳ ${what} — прогрес у «Запуску»`; }
        catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
      };
      const row = a => {
        const c = document.createElement('div');
        c.className = 'uirt-card';
        c.style.cssText = 'padding:9px 12px';
        c.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          ${p.fav ? `<b data-fav style="cursor:pointer;font-size:1.15em" title="Улюблений">${a.is_fav ? '★' : '☆'}</b>` : ''}
          <b data-name style="cursor:pointer">${esc(a.artist_name)}</b>
          ${p.stats ? `<span class="uirt-muted" style="font-size:.85em">${a.total_files || 0} файлів · 💾 ${RT.fmtSize(a.total_size)} · ⬇ оновлено ${dt(a.last_download)} · <span title="Остання особиста перевірка на дублікати (кнопка 🔍)">🔍 дублікати перевірено: ${a.last_dup_check ? RT.fmtDate(a.last_dup_check) : 'ще ні'}</span>${a.pending_count ? ` · ⏳ на перевірку ${a.pending_count}` : ''}</span>` : ''}
          <span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${p.auto ? `<label style="display:flex;gap:4px;align-items:center;font-size:.85em"><input type="checkbox" data-auto ${a.auto_update ? 'checked' : ''}> авто</label>` : ''}
          ${p.actions ? '<button class="uirt-btn ghost" data-run title="Докачати нове">⬇</button><button class="uirt-btn ghost" data-dup title="Пошук дублікатів">🔍</button><button class="uirt-btn ghost" data-pools title="Перевірити пули">📚</button>' : ''}
          ${p.aliases ? '<button class="uirt-btn ghost" data-al title="Інші назви">🏷</button>' : ''}
          ${p.forget && adm ? '<button class="uirt-btn ghost" data-forget title="Прибрати з бази (файли лишаються)">✕</button>' : ''}</span></div>
          <div class="al" style="display:none;margin-top:8px"></div>`;
        const $ = s => c.querySelector(s);
        if ($('[data-fav]')) $('[data-fav]').onclick = async () => {
          try { const r = await RT.api(`/api/artists/${a.id}/favorite`, { method: 'POST' }); a.is_fav = r.fav ?? r.is_fav ?? !a.is_fav; $('[data-fav]').textContent = a.is_fav ? '★' : '☆'; } catch (e) { st.textContent = e.message; }
        };
        $('[data-name]').onclick = () => { ctx.setFilter({ artist_id: a.id, artist: a.artist_name }); if (p.target) ctx.go(p.target); };
        if ($('[data-auto]')) $('[data-auto]').onchange = async e => {
          try { await RT.api(`/api/artists/${a.id}/auto-update`, { method: 'POST', body: { enabled: e.target.checked } }); } catch (x) { e.target.checked = !e.target.checked; st.textContent = x.message; }
        };
        if ($('[data-run]')) {
          $('[data-run]').onclick = () => run({ artist: a.artist_name }, `Оновлення «${a.artist_name}»`);
          $('[data-dup]').onclick = () => run({ artist: a.artist_name, find_duplicates: true }, `Пошук дублікатів у «${a.artist_name}»`);
          $('[data-pools]').onclick = () => run({ artist: a.artist_name, recheck_pools: true }, `Перевірка пулів «${a.artist_name}»`);
        }
        if ($('[data-forget]')) $('[data-forget]').onclick = async () => {
          if (!confirm(`Прибрати «${a.artist_name}» з бази? Файли на диску лишаться.`)) return;
          try { await RT.api(`/api/artists/${a.id}/forget`, { method: 'DELETE' }); c.remove(); } catch (e) { st.textContent = e.message; }
        };
        if ($('[data-al]')) $('[data-al]').onclick = async () => {
          const box = $('.al');
          if (box.style.display !== 'none') { box.style.display = 'none'; return; }
          box.style.display = '';
          const draw = async () => {
            let r = [];
            try { r = await RT.api(`/api/artists/${a.id}/aliases`); r = Array.isArray(r) ? r : (r.items || r.aliases || []); } catch (e) { box.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
            box.innerHTML = `<div class="uirt-chips">${r.map(x => `<span class="uirt-chip">${esc(x.alias_name || x.name || x.alias)} <b data-x="${x.id}" style="cursor:pointer">×</b></span>`).join('') || '<span class="uirt-muted">Інших назв немає</span>'}</div>
              <form style="display:flex;gap:6px"><input class="uirt-input" placeholder="Ще одна назва (нік на іншому сайті)"><button class="uirt-btn">＋</button></form>`;
            box.querySelectorAll('[data-x]').forEach(x => x.onclick = async () => { await RT.api(`/api/artists/${a.id}/aliases/${x.dataset.x}`, { method: 'DELETE' }).catch(e => alert(e.message)); draw(); });
            box.querySelector('form').onsubmit = async e => {
              e.preventDefault();
              const v = box.querySelector('input').value.trim();
              if (v) { await RT.api(`/api/artists/${a.id}/aliases`, { method: 'POST', body: { name: v } }).catch(x => alert(x.message)); draw(); }
            };
          };
          draw();
        };
        return c;
      };
      const draw = () => {
        const s = (q.value || '').toLowerCase();
        const items = all.filter(a => !s || String(a.artist_name).toLowerCase().includes(s) || (a.aliases || []).some(x => String(x.alias_name || x.name || x).toLowerCase().includes(s)));
        ls.innerHTML = ''; shown = 0;
        const next = () => {
          items.slice(shown, shown + Math.max(1, +p.pageSize || 50)).forEach(a => ls.appendChild(row(a)));
          shown = Math.min(items.length, shown + Math.max(1, +p.pageSize || 50));
          more.innerHTML = shown < items.length ? `<button class="uirt-btn ghost">Ще (${items.length - shown})</button>` : '';
          const b = more.querySelector('button');
          if (b) b.onclick = next;
        };
        st.textContent = `${items.length} авторів`;
        next();
      };
      const load = async () => {
        try { all = (await RT.api('/api/artists')).slice().sort((x, y) => String(x.artist_name).localeCompare(String(y.artist_name))); }
        catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        draw();
      };
      q.oninput = draw;
      const ab = el.querySelector('[data-addbtn]');
      if (ab) ab.onclick = async () => {
        const name = el.querySelector('[data-new]').value.trim();
        if (!name) return;
        const c = await RT.api('/api/artists/check-name?name=' + encodeURIComponent(name)).catch(() => ({}));
        if (c.exists && !confirm(`«${name}» — це «${c.artist_name}» в архіві. Докачати нове?`)) return;
        run({ artist: c.exists ? c.artist_name : name }, `Завантаження «${c.exists ? c.artist_name : name}»`);
      };
      load();
    },
  };

  blocks['download-settings'] = {
    label: 'Налаштування скачування', icon: '⚙', group: 'admin',
    props: [{ k: 'schedule', label: 'Година автооновлення', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (ctx.role !== 'admin') { el.innerHTML = '<span class="uirt-muted">Лише для адміна</span>'; return; }
      let c;
      try { c = await RT.api('/api/config'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const d = c.download || {}, sc = c.scheduler || {};
      const f = (k, l, v, t = 'text') => `<div style="margin-bottom:8px"><div class="uirt-muted" style="font-size:.82em;margin-bottom:3px">${l}</div><input class="uirt-input" data-k="${k}" type="${t}" value="${esc(v ?? '')}"></div>`;
      el.innerHTML = `<form>${f('tmp', 'Тимчасова тека', d.local_temp_dir)}${f('phash', 'Поріг схожості pHash (0–20; більше — суворіше вважати дублікатом)', d.phash_threshold ?? 8, 'number')}
        ${f('cross', 'Поріг для копії з іншого джерела (0–20)', d.cross_source_threshold ?? 4, 'number')}
        <label style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><input type="checkbox" data-k="dup" ${d.check_duplicates === false ? '' : 'checked'}> Перевіряти нове на дублікати</label>
        ${p.schedule ? f('hour', 'Година автооновлення авторів (0–23)', sc.auto_update_hour ?? 4, 'number') : ''}
        <button class="uirt-btn">💾 Зберегти</button> <span class="ok uirt-muted"></span></form>`;
      const fm = el.querySelector('form'), v = k => fm.querySelector(`[data-k=${k}]`);
      fm.onsubmit = async e => {
        e.preventDefault();
        const body = { download: { local_temp_dir: v('tmp').value.trim(), phash_threshold: parseInt(v('phash').value) || 0,
          cross_source_threshold: parseInt(v('cross').value) || 0, check_duplicates: v('dup').checked } };
        if (p.schedule) body.scheduler = { auto_update_hour: parseInt(v('hour').value) || 0 };
        try { await RT.api('/api/config', { method: 'POST', body }); fm.querySelector('.ok').textContent = '✓ Збережено'; }
        catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      };
    },
  };

  // ── дії для кнопок ──
  const A = RT.actions, MOD = ['moderator', 'admin'], ADM = ['admin'];
  const runQ = async body => {
    const r = await RT.api('/api/run', { method: 'POST', body });
    return r.queued ? `🕒 У черзі — перед ним ще ${r.queued}` : '▶ Запущено — хід у «Запуску»';
  };
  A['archiver.run'] = { label: 'Запустити архіватор', icon: '▶', roles: MOD,
    params: [{ k: 'mode', label: 'Що робити', type: 'select', def: 'download', options: [['download', 'Скачати нове'], ['dry', 'Пробний запуск'],
      ['dup', 'Пошук дублікатів'], ['pools', 'Перевірити пули'], ['sync', 'Синхронізація (адмін)'], ['tags', 'Міграція тегів (адмін)'],
      ['sizes', 'Дописати розміри (адмін)'], ['cleanup', 'Очищення (адмін)'], ['cleanup_dry', 'Очищення — лише показати (адмін)']] },
      { k: 'artist', label: 'Лише автор («?» — спитати, порожньо — усі)', type: 'text' }],
    run: a => runQ({ ...{ download: {}, dry: { dry_run: true }, dup: { find_duplicates: true }, pools: { recheck_pools: true }, sync: { sync_all: true },
      tags: { migrate_tags: true }, sizes: { backfill_sizes: true }, cleanup: { cleanup: true }, cleanup_dry: { cleanup_dry: true } }[a.mode || 'download'],
      ...(a.artist ? { artist: a.artist } : {}) }) };
  A['archiver.stop'] = { label: 'Зупинити архіватор', icon: '■', roles: ADM, params: [],
    async run() { const r = await RT.api('/api/stop', { method: 'POST' }); return '■ ' + (r.note || 'Зупинено'); } };
  A['archiver.clearlog'] = { label: 'Очистити журнал запуску', icon: '🧹', roles: ADM, params: [],
    async run() { await RT.api('/api/logs/clear', { method: 'POST' }); return '✓ Журнал очищено'; } };
  A['artists.autoAll'] = { label: 'Автооновлення для всіх авторів', icon: '⟳', roles: MOD,
    params: [{ k: 'enabled', label: 'Увімкнути (зняти — вимкнути)', type: 'bool', def: true }],
    async run(a) { await RT.api('/api/artists/auto-update-bulk', { method: 'POST', body: { enabled: !!a.enabled } }); delete RT._c; return a.enabled ? '✓ Автооновлення увімкнено всім' : '✓ Автооновлення вимкнено всім'; } };

  // ── редактор пулу: у блоці, а також вікном прямо з пулу (стрічка, переглядач, «Пули») ──
  function poolEditor(el, o, ctx) {
    const S = { artist: null, pool: o.pool || '', sel: new Set() };
    let arts = [];
    let t = +o.thumb || 90;
    const find = v => { v = String(v || '').trim().replace(/^@/, '').toLowerCase(); return arts.find(a => a.artist_name.toLowerCase() === v || (a.folder_name || '').toLowerCase() === '@' + v) || null; };
    const pick = () => {
      if (o.artistId) S.artist = arts.find(a => String(a.id) === String(o.artistId)) || S.artist;
      else if (o.artist) S.artist = find(o.artist);
      else if (!S.artist) { const f = RT.state.filter || {}; if (f.artist_id) S.artist = arts.find(a => a.id === f.artist_id) || null; }
    };
    const artistField = () => `Автор: <input class="uirt-input" data-a list="pe-arts" placeholder="почни писати ім’я…" value="${esc(S.artist ? S.artist.artist_name : '')}" style="width:220px">
      <datalist id="pe-arts">${arts.map(a => `<option value="${esc(a.artist_name)}">`).join('')}</datalist>`;
    const bindA = () => {
      const a = el.querySelector('[data-a]');
      if (!a) return;
      const apply = () => { const x = find(a.value); if (x && (!S.artist || x.id !== S.artist.id)) { S.artist = x; o.artistId = x.id; S.pool = ''; S.sel.clear(); draw(); } };
      a.oninput = apply; a.onchange = () => { apply(); if (!find(a.value)) RT.toast('Немає автора «' + a.value + '»', true); };
    };
    const draw = async () => {
      pick();
      if (!S.artist) { el.innerHTML = `<div style="display:flex;gap:8px;align-items:center">${artistField()}</div>`; bindA(); el.querySelector('[data-a]').focus(); return; }
      let names = [], files = [];
      try {
        names = await RT.api(`/api/artists/${S.artist.id}/pool-names`);
        files = await RT.api(`/api/artists/${S.artist.id}/pool-editor?subfolder=${encodeURIComponent(S.pool)}`);
      } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      names = (Array.isArray(names) ? names : (names.items || [])).map(n => typeof n === 'string' ? n : n.name);
      el.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          ${o.lockArtist ? `<b>@${esc(S.artist.artist_name)}</b>` : artistField()}
          Пул: <select class="uirt-input" data-p style="width:auto"><option value="">— файли поза пулами —</option>${names.map(n => `<option value="${esc(n)}" ${n === S.pool ? 'selected' : ''}>📚 ${esc(n)}</option>`).join('')}</select>
          ${S.pool ? '<button class="uirt-btn ghost" data-del style="color:#ff8080">🗑 Видалити пул</button>' : ''}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          <b>Виділено: <span class="n">${S.sel.size}</span></b>
          <button class="uirt-btn" data-mv>↪ У пул…</button><button class="uirt-btn ghost" data-all>Виділити все</button><button class="uirt-btn ghost" data-none>Зняти</button>
          <span class="uirt-muted" style="font-size:.82em">Номер — сторінка в пулі · клік по картинці — відкрити</span>
          <label class="uirt-muted" style="margin-left:auto;font-size:.85em;display:flex;gap:6px;align-items:center">🔍 <input type="range" data-z min="70" max="320" value="${t}"></label></div>
        <div data-grid style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${t + 20}px,1fr));gap:8px">${files.map(f => `<div class="uirt-card" style="padding:6px;text-align:center">
          <label style="cursor:pointer;display:block"><input type="checkbox" data-s="${f.id}" ${S.sel.has(f.id) ? 'checked' : ''}></label>
          <img src="/api/gallery/thumb/${f.id}" data-v="${f.id}" loading="lazy" title="Відкрити на весь екран" style="width:100%;aspect-ratio:1;object-fit:contain;background:rgba(0,0,0,.25);border-radius:6px;display:block;margin:4px auto;cursor:zoom-in">
          ${S.pool ? `<input class="uirt-input" type="number" data-pg="${f.id}" value="${f.pool_order ?? ''}" placeholder="стор." style="padding:3px 6px;font-size:.85em;width:100%;box-sizing:border-box">` : ''}
          <div class="uirt-muted" style="font-size:.72em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.filename)}</div></div>`).join('') || '<div class="uirt-muted">Файлів немає</div>'}</div>`;
      bindA();
      el.querySelector('[data-p]').onchange = e => { S.pool = e.target.value; S.sel.clear(); draw(); };
      // картинку — на весь екран, ← → гортають усі файли редактора
      const list = files.map(f => ({ gallery: f.id }));
      el.querySelectorAll('[data-v]').forEach((im, i) => im.onclick = () => RT.viewer.open(list, i));
      el.querySelector('[data-z]').oninput = e => { t = +e.target.value; o.thumb = t; el.querySelector('[data-grid]').style.gridTemplateColumns = `repeat(auto-fill,minmax(${t + 20}px,1fr))`; };
      el.querySelectorAll('[data-s]').forEach(c => c.onchange = () => { c.checked ? S.sel.add(+c.dataset.s) : S.sel.delete(+c.dataset.s); el.querySelector('.n').textContent = S.sel.size; });
      el.querySelector('[data-all]').onclick = () => { files.forEach(f => S.sel.add(f.id)); draw(); };
      el.querySelector('[data-none]').onclick = () => { S.sel.clear(); draw(); };
      el.querySelectorAll('[data-pg]').forEach(i => i.onchange = async () => {
        try { await RT.api(`/api/downloads/${i.dataset.pg}/set-page`, { method: 'POST', body: { pool_order: i.value ? parseInt(i.value) : null, pool: S.pool } }); o.changed = true; }
        catch (e) { RT.toast(e.message, true); }
      });
      el.querySelector('[data-mv]').onclick = async () => {
        if (!S.sel.size) { RT.toast('Спершу виділи файли', true); return; }
        const name = prompt(`У який пул? Існуючі: ${names.join(', ') || '—'}\nНова назва — створить новий. Порожньо — прибрати з пулів.`, S.pool);
        if (name === null) return;
        try { await RT.api(`/api/artists/${S.artist.id}/pool-assign`, { method: 'POST', body: { download_ids: [...S.sel], pool_name: name.trim() } }); S.sel.clear(); o.changed = true; RT.toast('✓ Готово'); draw(); }
        catch (e) { RT.toast(e.message, true); }
      };
      const del = el.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        if (!confirm(`Видалити пул «${S.pool}»? Роботи лишаться в автора, пул зникне.`)) return;
        try { await RT.api(`/api/artists/${S.artist.id}/pool-delete`, { method: 'POST', body: { pool_name: S.pool } }); S.pool = ''; o.changed = true; draw(); }
        catch (e) { RT.toast(e.message, true); }
      };
    };
    RT.artists().catch(() => []).then(a => { arts = a.slice().sort((x, y) => String(x.artist_name).localeCompare(String(y.artist_name))); draw(); });
    return { redraw: draw, follow: () => { if (!o.artist && !o.lockArtist) { S.artist = null; S.pool = ''; draw(); } } };
  }

  // вікно редактора пулу — кнопкою «✎» прямо з пулу
  RT.openPoolEditor = (o = {}) => {
    const m = document.createElement('div');
    m.className = 'uirt-root';
    m.style.cssText = 'position:fixed;inset:0;background:#000b;display:flex;align-items:center;justify-content:center;padding:16px;min-height:0;z-index:9990;font-family:var(--u-font,system-ui,sans-serif);color:var(--u-text,#eee)';
    m.innerHTML = `<div class="uirt-card" style="width:min(1100px,100%);max-height:92vh;overflow:auto">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><b style="flex:1">📚 Редактор пулу</b><button class="uirt-btn ghost" data-x>✕</button></div><div data-b></div></div>`;
    document.body.appendChild(m);
    const st = { ...o, thumb: o.thumb || 110 };
    const close = () => { m.remove(); document.removeEventListener('keydown', esc_); if (st.changed && o.onClose) o.onClose(); };
    const esc_ = e => { if (e.key === 'Escape' && !document.querySelector('.uirt-viewer')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', esc_, true);
    m.onclick = e => { if (e.target === m) close(); };
    m.querySelector('[data-x]').onclick = close;
    poolEditor(m.querySelector('[data-b]'), st, RT.ctx || {});
  };
  RT.canEditPools = role => ['moderator', 'admin'].includes(role || (RT.ctx || {}).role);

  blocks['pool-editor'] = {
    label: 'Редактор пулів', icon: '📚', group: 'admin',
    props: [
      { k: 'artist', label: 'Автор (порожньо — вибраний у інших блоках або впиши в полі)', type: 'text' },
      { k: 'thumb', label: 'Розмір мініатюр, px', type: 'number', def: 90 },
    ],
    async render(el, p, ctx) {
      if (!RT.canEditPools(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      const ed = poolEditor(el, { artist: p.artist, thumb: p.thumb }, ctx);
      ctx.on('filter', () => ed.follow());
    },
  };

  RT.actions['artists.merge'] = { label: 'Злити двох авторів в одного', icon: '⇢', roles: ['admin'],
    params: [{ k: 'from', label: 'Кого (ім’я; «?» — спитати)', type: 'text', def: '?' }, { k: 'to', label: 'У кого (ім’я; «?» — спитати)', type: 'text', def: '?' },
      { k: 'asPool', label: 'Як пул з назвою (необов’язково)', type: 'text' }],
    async run(a) {
      const arts = await RT.artists();
      const f = n => arts.find(x => x.artist_name.toLowerCase() === String(n).toLowerCase().replace(/^@/, ''));
      const src = f(a.from), dst = f(a.to);
      if (!src || !dst) throw new Error('Не знайдено автора: ' + (!src ? a.from : a.to));
      if (!confirm(`Злити «${src.artist_name}» у «${dst.artist_name}»? Файли переїдуть, «${src.artist_name}» стане іншою назвою.`)) return;
      await RT.api(`/api/artists/${src.id}/merge`, { method: 'POST', body: { target_artist_id: dst.id, target_subfolder: a.asPool || undefined } });
      return `✓ «${src.artist_name}» злито в «${dst.artist_name}»`;
    } };
})();
