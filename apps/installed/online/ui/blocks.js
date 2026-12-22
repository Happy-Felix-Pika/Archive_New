/* Блоки конструктора від застосунку «Онлайн»: пошук прямо на джерелах
 * (e621, Inkbunny, Telegram, власні…), переглядач з діями, закладки,
 * улюблене, власні джерела. Повторює сторінку «Онлайн» стандартного інтерфейсу.
 */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc;
  const media = u => !u ? '' : (u.startsWith('/') ? u : '/api/live/proxy?url=' + encodeURIComponent(u));
  const sources = () => RT.cached('live-sources', () => RT.api('/api/live/sources'));
  const MOD = ['moderator', 'admin'];

  function modal(html) {
    const m = document.createElement('div');
    m.className = 'uirt-viewer';
    m.style.background = 'rgba(0,0,0,.6)';
    m.innerHTML = `<div class="uirt-card" style="width:min(640px,94vw);max-height:86vh;overflow:auto;color:var(--u-text);background:var(--u-panel)">${html}</div>`;
    m.onclick = e => { if (e.target === m) m.remove(); };
    document.body.appendChild(m);
    return m;
  }

  RT.blocks['online-search'] = {
    label: 'Онлайн-пошук на джерелах', icon: '🌐', group: 'data',
    props: [
      { k: 'source', label: 'Джерело за замовчуванням (id: e621, inkbunny…; порожньо — перше налаштоване)', type: 'text' },
      { k: 'pickSource', label: 'Дозволити вибір джерела', type: 'bool', def: true },
      { k: 'tags', label: 'Початковий пошук (теги)', type: 'text' },
      { k: 'auto', label: 'Шукати одразу при відкритті', type: 'bool', def: true },
      { k: 'limit', label: 'Результатів на сторінку', type: 'number', def: 60 },
      { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 },
      { k: 'favorites', label: 'Кнопка «★ Улюблене» і ★ на плитках', type: 'bool', def: true },
      { k: 'bookmarks', label: 'Закладки (🔖 зберегти місце, список закладок)', type: 'bool', def: true },
      { k: 'download', label: 'Кнопки скачування в архів (модератори)', type: 'bool', def: true },
      { k: 'attach', label: '«🔗 Приєднати до автора» (модератори)', type: 'bool', def: true },
      { k: 'marks', label: 'Позначати те, що вже є в архіві', type: 'bool', def: true },
      { k: 'sourcesBtn', label: 'Кнопка «Джерела» (власні джерела, адмін)', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let srcs;
      try { srcs = await sources(); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      if (!srcs.length) { el.innerHTML = '<span class="uirt-muted">Немає жодного джерела</span>'; return; }
      let src = srcs.find(s => s.id === p.source) || srcs.find(s => s.configured) || srcs[0];
      // mode: search | favs | pool | artist
      let S = { page: 1, mode: 'search', pool: null, artist: '' }, results = [], totalPages = 1, history = [], idx = -1;
      const mod = MOD.includes(ctx.role);
      el.innerHTML = `<form class="bar" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px"></form>
        <div class="st uirt-muted" style="font-size:.9em;margin-bottom:8px;display:flex;gap:10px;flex-wrap:wrap;align-items:center"></div>
        <div class="uirt-grid" ${+p.tile ? `style="--tile:${+p.tile}px"` : ''}></div>
        <div class="pg" style="display:flex;gap:8px;justify-content:center;align-items:center;padding:12px"></div>`;
      const bar = el.querySelector('.bar'), grid = el.querySelector('.uirt-grid'), st = el.querySelector('.st'), pg = el.querySelector('.pg');
      const field = id => bar.querySelector(`[data-f="${id}"]`);
      const setField = (id, v) => { const f = field(id); if (f) f.value = v ?? ''; };
      const snapshot = () => ({ S: { ...S }, src: src.id, fields: Object.fromEntries([...bar.querySelectorAll('[data-f]')].map(i => [i.dataset.f, i.value])) });
      const restore = s => { src = srcs.find(x => x.id === s.src) || src; drawBar(); Object.entries(s.fields).forEach(([k, v]) => setField(k, v)); S = { ...s.S }; run(false); };
      const status = html => { st.innerHTML = html; };

      const drawBar = () => {
        const fields = src.search_fields || [];
        bar.innerHTML = (p.pickSource && srcs.length > 1 ? `<select class="uirt-input" data-src style="width:auto">${srcs.map(s => `<option value="${esc(s.id)}" ${s.id === src.id ? 'selected' : ''}>${esc(s.label)}${s.configured ? '' : ' (не налаштовано)'}</option>`).join('')}</select>` : '') +
          fields.map(f => f.type === 'select'
            ? `<select class="uirt-input" data-f="${esc(f.id)}" style="width:auto">${(f.options || []).map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>`
            : `<input class="uirt-input" data-f="${esc(f.id)}" placeholder="${esc(f.placeholder || f.id)}" style="width:${+f.width || 200}px" value="${f.id === 'tags' ? esc(p.tags || '') : ''}" ${f.autocomplete === 'tags' ? 'list="ol-ac"' : ''}>`).join('') +
          '<datalist id="ol-ac"></datalist><button class="uirt-btn">🔍 Шукати</button>' +
          (p.favorites ? '<button type="button" class="uirt-btn ghost" data-favs>★ Улюблене</button>' : '') +
          (p.bookmarks ? '<button type="button" class="uirt-btn ghost" data-bms>🔖 Закладки</button>' : '') +
          (p.download && mod && fields.some(f => f.id === 'artist' || f.id === 'tags') ? '<button type="button" class="uirt-btn ghost" data-dl title="Усе автора — в архів">⬇ Завантажити автора</button>' : '') +
          (p.attach && mod ? '<button type="button" class="uirt-btn ghost" data-at title="Той самий автор уже є в архіві під іншою назвою">🔗 Приєднати…</button>' : '') +
          (p.sourcesBtn && ctx.role === 'admin' ? '<button type="button" class="uirt-btn ghost" data-srcs>⚙ Джерела</button>' : '');
        const s = bar.querySelector('[data-src]');
        if (s) s.onchange = () => { src = srcs.find(x => x.id === s.value); history = []; drawBar(); if (p.auto) fresh(); };
        const on = (sel, fn) => { const b = bar.querySelector(sel); if (b) b.onclick = fn; };
        on('[data-favs]', () => { history.push(snapshot()); S = { page: 1, mode: 'favs' }; run(); });
        on('[data-bms]', showBookmarks);
        on('[data-dl]', () => downloadArtist(currentArtist()));
        on('[data-at]', () => attachArtist(currentArtist()));
        on('[data-srcs]', customSources);
        // підказки тегів
        const tg = field('tags');
        if (tg) {
          let t = null;
          tg.oninput = () => {
            clearTimeout(t);
            const w = tg.value.split(/\s+/).pop();
            if (!w || w.length < 2) return;
            t = setTimeout(async () => {
              const r = await RT.api(`/api/live/tag-autocomplete?source=${encodeURIComponent(src.id)}&q=${encodeURIComponent(w)}`).catch(() => []);
              const base = tg.value.slice(0, tg.value.length - w.length);
              bar.querySelector('#ol-ac').innerHTML = (Array.isArray(r) ? r : (r.items || [])).slice(0, 15).map(x => `<option value="${esc(base + (x.name || x))}">`).join('');
            }, 250);
          };
        }
      };
      const currentArtist = () => S.artist || (field('artist') || {}).value || '';

      const params = () => {
        const qs = new URLSearchParams({ source: src.id, page: S.page, limit: Math.min(320, Math.max(1, +p.limit || 60)) });
        bar.querySelectorAll('[data-f]').forEach(i => { if (i.value.trim()) qs.set(i.dataset.f, i.value.trim()); });
        if (S.mode === 'pool' && S.pool) { qs.set('pool_id', S.pool.id); qs.delete('tags'); qs.delete('artist'); }
        return qs;
      };
      const fresh = () => { history = []; S = { page: 1, mode: 'search' }; run(); };
      const run = async (scroll = true) => {
        if (!src.configured) { status(`Для ${esc(src.label)} потрібні твої дані — блок «Мої дані для джерел».`); grid.innerHTML = ''; pg.innerHTML = ''; return; }
        // вписано чийсь юзернейм в «чиєсь улюблене» — показуємо його улюблене
        const fu = (field('favs_username') || {}).value?.trim();
        const isFavs = S.mode === 'favs' || (S.mode === 'search' && fu);
        status('Шукаю…'); grid.innerHTML = ''; pg.innerHTML = '';
        let r;
        try {
          const qs = params();
          if (isFavs && fu) qs.set('username', fu);
          r = await RT.api((isFavs ? '/api/live/favorites?' : '/api/live/search?') + qs);
        } catch (e) { status(`<span class="uirt-err">${esc(e.message)}</span>`); return; }
        results = r.results || r.items || [];
        const t = r.total || {};
        totalPages = t.pages || (results.length >= (+p.limit || 60) ? S.page + 1 : S.page);
        status((history.length ? '<button class="uirt-btn ghost" data-back>← Назад</button>' : '') +
          (r.error ? `<span class="uirt-err">${esc(r.error)}</span>` :
            (isFavs ? `★ Улюблене${fu ? ' ' + esc(fu) : ''} · ` : '') + (S.mode === 'pool' || r.pool_name ? `📖 ${esc(r.pool_name || (S.pool || {}).name || '')} · ` : '') +
            (S.artist ? `👤 ${esc(S.artist)} · ` : '') + (t.count != null ? `знайдено ${t.count}` : `${results.length} на сторінці`)));
        const back = st.querySelector('[data-back]');
        if (back) back.onclick = () => restore(history.pop());
        grid.innerHTML = results.map((x, i) => `<a class="uirt-tile" data-i="${i}">
          <img loading="lazy" src="${esc(media(x.thumb_url || x.preview_url))}" alt="">
          ${x.is_video ? '<span class="vid">▶</span>' : x.is_flash ? '<span class="vid">🕹</span>' : ''}
          ${p.marks && x.in_library ? '<span class="vid" style="left:6px;right:auto;background:#2e9e6a">✓ в архіві</span>' : ''}
          <span class="cap" style="display:flex;justify-content:space-between;gap:4px"><span style="overflow:hidden;text-overflow:ellipsis">${esc((x.artists || []).join(', '))}</span>${x.pool_id && S.mode !== 'pool' ? `<b data-tpool="${i}" title="Усі роботи серії «${esc(x.pool_name || '')}»" style="cursor:pointer">📦</b>` : ''}${p.favorites ? `<b data-fav="${i}" style="cursor:pointer">${x.is_favorite ? '★' : '☆'}</b>` : ''}</span></a>`).join('') ||
          (!r.error ? '<div class="uirt-muted">Нічого не знайдено</div>' : '');
        grid.querySelectorAll('[data-i]').forEach(a => a.onclick = e => {
          if (e.target.dataset.fav) { e.stopPropagation(); toggleFav(+e.target.dataset.fav, e.target); return; }
          if (e.target.dataset.tpool) { e.stopPropagation(); const x = results[+e.target.dataset.tpool]; searchPool(x.pool_id, x.pool_name); return; }
          show(+a.dataset.i);
        });
        pg.innerHTML = S.page > 1 || S.page < totalPages ? `<button class="uirt-btn ghost" data-p="first" ${S.page <= 1 ? 'disabled' : ''}>«</button><button class="uirt-btn ghost" data-p="-1" ${S.page <= 1 ? 'disabled' : ''}>‹</button>
          <span>Сторінка <input class="uirt-input" data-go value="${S.page}" style="width:60px;text-align:center;padding:4px">${t.pages ? ' з ' + t.pages : ''}</span>
          <button class="uirt-btn ghost" data-p="1" ${S.page >= totalPages ? 'disabled' : ''}>›</button>${t.pages ? `<button class="uirt-btn ghost" data-p="last" ${S.page >= t.pages ? 'disabled' : ''}>»</button>` : ''}` : '';
        pg.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
          const v = b.dataset.p;
          S.page = v === 'first' ? 1 : v === 'last' ? t.pages : S.page + +v;
          run();
        });
        const go = pg.querySelector('[data-go]');
        if (go) go.onchange = () => { S.page = Math.max(1, parseInt(go.value) || 1); run(); };
        if (scroll && !ctx.editing) el.scrollIntoView({ block: 'nearest' });
        if (S.openFirst) { S.openFirst = false; if (results.length) show(0); }   // у серію з перегляду — одразу перша сторінка
      };

      const toggleFav = async (i, star) => {
        const x = results[i];
        try {
          const r = await RT.api('/api/live/favorite', { method: 'POST', body: { source: x.source || src.id, id: x.id, artist: (x.artists || [])[0] || '',
            thumb_url: x.thumb_url, file_url: x.file_url, post_url: x.post_url, is_video: x.is_video, ext: x.ext } });
          x.is_favorite = r.is_favorite;
          if (star) star.textContent = r.is_favorite ? '★' : '☆';
          return r.is_favorite;
        } catch (e) { RT.toast(e.message, true); }
      };

      const searchArtist = name => {
        history.push(snapshot());
        setField('favs_username', '');
        if (src.id === 'inkbunny' && field('artist')) { setField('artist', name); setField('tags', ''); }
        else { setField('artist', ''); setField('tags', name); }
        S = { page: 1, mode: 'search', artist: name };
        run();
      };
      const searchPool = (id, name, open) => { history.push(snapshot()); S = { page: 1, mode: 'pool', pool: { id, name }, openFirst: !!open }; run(); };

      const downloadArtist = async name => {
        name = (name || '').trim();
        if (!name) { RT.toast('Впиши автора або відкрий його роботу', true); return; }
        const c = await RT.api('/api/artists/check-name?name=' + encodeURIComponent(name)).catch(() => ({}));
        const target = c.exists ? c.artist_name : name;
        if (!confirm(c.exists ? `«${name}» — це «${c.artist_name}» в архіві. Докачати нове? Шукатиме за всіма його назвами.` : `Завантажити все автора «${name}» в архів?`)) return;
        try {
          const r = await RT.api('/api/run', { method: 'POST', body: { artist: target } });
          RT.toast(r.queued ? `🕒 «${target}» — у черзі (перед ним ще ${r.queued})` : `⬇ Завантажую «${target}» — хід у «Запуску»`);
        } catch (e) { RT.toast(e.message, true); }
      };
      const downloadOne = async x => {
        const names = (x.artists || []).filter(Boolean), known = x.artists_in_archive || {};
        let name = names.find(n => known[n]) ? known[names.find(n => known[n])] : names[0];
        if (names.length > 1 && !names.some(n => known[n])) name = prompt(`У роботи кілька авторів: ${names.join(', ')}\nУ чию теку покласти?`, names[0]);
        if (!name) name = prompt('У яку теку автора покласти?', '');
        if (!name) return;
        try {
          const r = await RT.api('/api/run', { method: 'POST', body: { artist: name.trim(), single_post: `${x.source || src.id}:${x.id}` } });
          RT.toast(r.queued ? `🕒 У черзі (перед ним ще ${r.queued})` : `⬇ Качаю цей арт у «${name}»`);
        } catch (e) { RT.toast(e.message, true); }
      };
      const attachArtist = async name => {
        name = (name || '').trim() || prompt('Який нік приєднати до автора в архіві?', '');
        if (!name) return;
        const list = (await RT.artists().catch(() => [])).slice().sort((a, b) => String(a.artist_name).localeCompare(String(b.artist_name)));
        const m = modal(`<b>🔗 «${esc(name)}» — це той самий автор, що…</b><input class="uirt-input" placeholder="Пошук автора…" style="margin:10px 0">
          <div class="uirt-list" style="--h:50vh">${list.map(a => `<div class="row" data-id="${a.id}" data-n="${esc(a.artist_name)}"><span>${esc(a.artist_name)}</span><b>${a.total_files || 0}</b></div>`).join('')}</div>`);
        const inp = m.querySelector('input');
        inp.focus();
        inp.oninput = () => m.querySelectorAll('[data-n]').forEach(r => r.style.display = r.dataset.n.toLowerCase().includes(inp.value.toLowerCase()) ? '' : 'none');
        m.querySelectorAll('[data-id]').forEach(r => r.onclick = async () => {
          try { await RT.api(`/api/artists/${r.dataset.id}/aliases`, { method: 'POST', body: { name } }); m.remove(); RT.toast(`✓ «${name}» тепер — інша назва «${r.dataset.n}»`); }
          catch (e) { RT.toast(e.message, true); }
        });
      };

      // ── закладки ──
      const saveBookmark = async x => {
        const name = prompt('Назва закладки:', (x.artists || []).join(', ') || src.label);
        if (!name) return;
        const fields = Object.fromEntries([...bar.querySelectorAll('[data-f]')].map(i => [i.dataset.f, i.value]));
        try {
          await RT.api('/api/live/bookmarks', { method: 'POST', body: { name, source: src.id, fields, tags: fields.tags || '', exclude: fields.exclude || '', sort: fields.sort || '',
            mode: S.mode === 'pool' ? 'pool' : S.mode === 'favs' ? 'favorites' : S.artist ? 'artist' : 'search', artist: S.artist || '',
            favsUsername: fields.favs_username || '', poolId: (S.pool || {}).id || x.pool_id || null, poolName: (S.pool || {}).name || x.pool_name || null,
            page: S.page, item_id: x.id, item_source: x.source || src.id, thumb_url: x.thumb_url, artists_label: (x.artists || []).join(', ') || src.label } });
          RT.toast('🔖 Закладку збережено');
        } catch (e) { RT.toast(e.message, true); }
      };
      const showBookmarks = async () => {
        let list = [];
        try { list = await RT.api('/api/live/bookmarks'); } catch (e) { RT.toast(e.message, true); return; }
        const m = modal(`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b>🔖 Закладки</b><button class="uirt-btn ghost" data-x>✕</button></div>` +
          (list.length ? list.map(b => `<div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--u-border)" data-b="${esc(b.id)}">
            ${b.thumb_url ? `<img src="${esc(media(b.thumb_url))}" style="width:56px;height:56px;object-fit:cover;border-radius:6px">` : ''}
            <div style="flex:1;min-width:0;cursor:pointer" data-go><b>${esc(b.name)}</b><div class="uirt-muted" style="font-size:.82em">${esc(b.source || '')} · ${esc(b.artists_label || '')} · стор. ${b.page || 1}</div></div>
            <button class="uirt-btn ghost" data-del>✕</button></div>`).join('') : '<div class="uirt-muted">Закладок ще немає — 🔖 у переглядачі зберігає місце</div>'));
        m.querySelector('[data-x]').onclick = () => m.remove();
        m.querySelectorAll('[data-b]').forEach(row => {
          const b = list.find(x => String(x.id) === row.dataset.b);
          row.querySelector('[data-go]').onclick = async () => {
            m.remove();
            if (b.source && b.source !== src.id) { src = srcs.find(x => x.id === b.source) || src; drawBar(); }
            Object.entries(b.fields || { tags: b.tags, exclude: b.exclude, sort: b.sort }).forEach(([k, v]) => setField(k, v || ''));
            history = [];
            S = b.mode === 'pool' && b.poolId ? { page: 1, mode: 'pool', pool: { id: b.poolId, name: b.poolName } }
              : b.mode === 'favorites' ? { page: b.page || 1, mode: 'favs' } : { page: b.page || 1, mode: 'search', artist: b.mode === 'artist' ? b.artist : '' };
            if (b.mode === 'favorites') setField('favs_username', b.favsUsername || '');
            await run();
            const i = results.findIndex(r => String(r.id) === String(b.item_id));
            if (i >= 0) show(i); else RT.toast('Роботу з закладки вже не знайдено — показано сторінку');
          };
          row.querySelector('[data-del]').onclick = async () => { await RT.api('/api/live/bookmarks/' + encodeURIComponent(b.id), { method: 'DELETE' }).catch(() => {}); row.remove(); };
        });
      };

      // ── власні джерела (адмін) ──
      const customSources = async () => {
        let d;
        try { d = await RT.api('/api/live/custom-sources'); } catch (e) { RT.toast(e.message, true); return; }
        const kinds = d.kinds || {}, list = d.sources || d.items || [];
        const m = modal(`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b>⚙ Власні джерела</b><button class="uirt-btn ghost" data-x>✕</button></div>
          ${list.map(s => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--u-border)"><div style="flex:1"><b>${esc(s.label)}</b> <span class="uirt-muted">${esc(s.id)} · ${esc(s.kind)}</span></div><button class="uirt-btn ghost" data-del="${esc(s.id)}">✕</button></div>`).join('') || '<div class="uirt-muted">Власних джерел ще немає</div>'}
          <div style="margin-top:12px;display:flex;flex-direction:column;gap:6px"><b>＋ Додати</b>
            <select class="uirt-input" data-kind>${Object.entries(kinds).map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)}</option>`).join('')}</select>
            <div class="uirt-muted hint" style="font-size:.85em"></div>
            <input class="uirt-input" data-id placeholder="id (латиницею, напр. myboard)"><input class="uirt-input" data-label placeholder="Назва">
            <div class="cfg" style="display:flex;flex-direction:column;gap:6px"></div>
            <div style="display:flex;gap:6px"><input class="uirt-input" data-q placeholder="Пробний запит (необов’язково)"><button class="uirt-btn ghost" data-probe>Перевірити</button><button class="uirt-btn" data-save>Зберегти</button></div>
            <div class="out"></div></div>`);
        m.querySelector('[data-x]').onclick = () => m.remove();
        const kindSel = m.querySelector('[data-kind]');
        const drawKind = () => {
          const k = kinds[kindSel.value] || { fields: [] };
          m.querySelector('.hint').textContent = k.hint || '';
          m.querySelector('.cfg').innerHTML = (k.fields || []).map(f => `<input class="uirt-input" data-cfg="${esc(f.key)}" type="${f.type === 'password' ? 'password' : 'text'}" placeholder="${esc(f.label)}${f.required ? ' *' : ''}${f.placeholder ? ' — ' + esc(f.placeholder) : ''}">`).join('');
        };
        kindSel.onchange = drawKind; drawKind();
        const collect = () => {
          const config = {};
          m.querySelectorAll('[data-cfg]').forEach(i => { if (i.value.trim()) config[i.dataset.cfg] = i.value.trim(); });
          return { id: m.querySelector('[data-id]').value.trim().toLowerCase(), label: m.querySelector('[data-label]').value.trim(), kind: kindSel.value, config };
        };
        const out = m.querySelector('.out');
        m.querySelector('[data-probe]').onclick = async () => {
          out.textContent = 'Перевіряю…';
          try {
            const r = await RT.api('/api/live/custom-sources/probe', { method: 'POST', body: { ...collect(), query: m.querySelector('[data-q]').value.trim() } });
            out.innerHTML = r.ok ? `✓ Працює, знайдено ${r.found} ` + (r.sample || []).map(u => `<img src="${esc(u)}" style="height:40px;border-radius:4px;margin-left:4px">`).join('') : `<span class="uirt-err">✗ ${esc(r.error || 'не вдалося')}</span>`;
          } catch (e) { out.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
        };
        m.querySelector('[data-save]').onclick = async () => {
          try { await RT.api('/api/live/custom-sources', { method: 'POST', body: collect() }); m.remove(); RT.toast('✓ Джерело додано — онови сторінку'); }
          catch (e) { out.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
        };
        m.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
          if (!confirm('Видалити джерело?')) return;
          await RT.api('/api/live/custom-sources/' + encodeURIComponent(b.dataset.del), { method: 'DELETE' }).catch(e => RT.toast(e.message, true));
          m.remove(); customSources();
        });
      };

      // ── переглядач роботи ──
      const show = i => {
        if (!results.length) return;
        idx = (i + results.length) % results.length;
        const x = results[idx];
        document.querySelectorAll('.ol-view').forEach(v => v.remove());
        const url = x.in_library && x.download_id ? '/api/gallery/stream/' + x.download_id : media(x.file_url || x.sample_url);
        const v = document.createElement('div');
        v.className = 'uirt-viewer ol-view';
        const known = x.artists_in_archive || {};
        v.innerHTML = `<button class="x">×</button><button class="nav prev">‹</button>
          <div style="display:flex;flex-direction:column;align-items:center;max-width:96vw">
            ${x.is_video ? `<video class="media" src="${esc(url)}" controls autoplay loop style="max-height:72vh"></video>`
              : x.is_flash ? '<div class="swf" style="width:min(92vw,1100px);height:72vh"></div>'
              : `<img class="media" src="${esc(url)}" style="max-height:72vh">`}
          </div><button class="nav next">›</button>
          <div class="bar" style="flex-direction:column;align-items:stretch;gap:6px">
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
              <span>${idx + 1} / ${results.length}</span>
              ${p.favorites ? `<b data-v="fav" style="cursor:pointer;font-size:1.3em">${x.is_favorite ? '★' : '☆'}</b>` : ''}
              ${(x.artists || []).filter(Boolean).map(a => `<a data-artist="${esc(a)}" style="cursor:pointer;color:#fff;text-decoration:underline">${esc(a)}${known[a] ? ' ✓' : ''}</a>`).join(', ')}
              <span class="uirt-chip" style="background:#fff2;color:#fff">${esc(x.source || src.id)}</span>
              ${x.in_library ? `<span style="color:#3ccf8e">✓ уже в архіві${x.library_copy ? ' (копія з іншого сайту)' : ''}</span>` : ''}
              ${x.pool_id ? (() => { const inP = S.mode === 'pool' && S.pool && String(S.pool.id) === String(x.pool_id), pc = Math.round(((idx + 1) / results.length) * 100);
                return `<span data-pool class="uirt-chip" style="background:#fff2;color:#fff;cursor:${inP ? 'default' : 'pointer'};gap:8px" title="${inP ? 'Ти в цій серії' : 'Усі роботи серії (клавіша P)'}">📦 ${esc(x.pool_name || 'серія')}
                  ${inP ? `<span style="display:inline-block;width:60px;height:4px;background:#fff3;border-radius:2px;overflow:hidden"><span style="display:block;height:100%;width:${pc}%;background:var(--u-accent,#7c5cff)"></span></span><span style="font-size:.85em;opacity:.8">стор. ${idx + 1} з ${results.length}</span>` : '<span style="font-size:.8em;opacity:.7">(P)</span>'}</span>`; })() : ''}
              <span style="margin-left:auto;display:flex;gap:8px;align-items:center">
                ${p.bookmarks ? '<b data-v="bm" style="cursor:pointer" title="Закладка — продовжити звідси">🔖</b>' : ''}
                ${x.post_url ? `<a href="${esc(x.post_url)}" target="_blank" rel="noopener">↗ оригінал</a>` : ''}</span></div>
            ${(x.tags || []).length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;max-height:70px;overflow:auto">${x.tags.slice(0, 60).map(t => `<span class="uirt-chip" data-tag="${esc(t.name ?? t)}" style="background:#fff2;color:#fff;font-size:.78em">${esc(t.name ?? t)}</span>`).join('')}</div>` : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${p.download && mod && !x.in_library && ['e621', 'inkbunny'].includes(x.source || src.id) ? '<button class="uirt-btn" data-v="one">⬇ Лише цей арт</button>' : ''}
              ${p.download && mod ? '<button class="uirt-btn ghost" data-v="dl" style="color:#fff">⬇ Завантажити автора</button>' : ''}
              ${p.attach && mod ? '<button class="uirt-btn ghost" data-v="at" style="color:#fff">🔗 Приєднати до автора…</button>' : ''}</div></div>`;
        document.body.appendChild(v);
        const close = () => { v.remove(); document.removeEventListener('keydown', key); };
        const inPool = () => S.mode === 'pool' && S.pool && String(S.pool.id) === String(x.pool_id);
        const key = e => {
          if (e.target.closest && e.target.closest('input,textarea,select')) return;
          if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') { close(); show(idx - 1); } else if (e.key === 'ArrowRight') { close(); show(idx + 1); }
          else if (['p', 'P', 'з', 'З'].includes(e.key) && x.pool_id && !inPool()) { close(); searchPool(x.pool_id, x.pool_name, true); }   // P — у серію (як у стандартному)
        };
        document.addEventListener('keydown', key);
        v.querySelector('.x').onclick = close;
        if (x.is_flash) requestAnimationFrame(() => RT.flash(v.querySelector('.swf'), url));
        v.querySelector('.prev').onclick = () => { close(); show(idx - 1); };
        v.querySelector('.next').onclick = () => { close(); show(idx + 1); };
        v.addEventListener('click', e => { if (e.target === v) close(); });
        const pickName = () => { const n = (x.artists || []).filter(Boolean); return n.length > 1 ? prompt(`Який автор? ${n.join(', ')}`, n[0]) : n[0]; };
        v.querySelectorAll('[data-artist]').forEach(a => a.onclick = () => { close(); searchArtist(a.dataset.artist); });
        v.querySelectorAll('[data-tag]').forEach(c => c.onclick = () => {
          close();
          const tg = field('tags');
          if (tg) { history.push(snapshot()); tg.value = (tg.value.trim() + ' ' + c.dataset.tag).trim(); S = { page: 1, mode: 'search' }; run(); }
        });
        const pl = v.querySelector('[data-pool]');
        if (pl) pl.onclick = () => { if (inPool()) return; close(); searchPool(x.pool_id, x.pool_name, true); };
        const act = (k, fn) => { const b = v.querySelector(`[data-v="${k}"]`); if (b) b.onclick = fn; };
        act('fav', async () => { const r = await toggleFav(idx); v.querySelector('[data-v="fav"]').textContent = r ? '★' : '☆'; const s = grid.querySelector(`[data-fav="${idx}"]`); if (s) s.textContent = r ? '★' : '☆'; });
        act('bm', () => saveBookmark(x));
        act('one', () => downloadOne(x));
        act('dl', () => { const n = pickName(); if (n) downloadArtist(n); });
        act('at', () => { const n = pickName(); if (n) attachArtist(n); });
      };

      bar.onsubmit = e => { e.preventDefault(); history = []; S = { page: 1, mode: 'search' }; run(); };
      drawBar();
      if (p.auto) run(false);
      else status('Введи запит і натисни «Шукати»');
    },
  };

  RT.blocks['online-credentials'] = {
    label: 'Мої дані для джерел', icon: '🔐', group: 'data',
    props: [{ k: 'hint', label: 'Пояснення', type: 'bool', def: true }],
    async render(el, p) {
      let srcs, creds;
      try { [srcs, creds] = await Promise.all([RT.api('/api/live/sources'), RT.api('/api/live/credentials')]); }
      catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      srcs = srcs.filter(s => (s.credential_fields || []).length);
      if (!srcs.length) { el.innerHTML = '<span class="uirt-muted">Жодне джерело не потребує даних</span>'; return; }
      el.innerHTML = (p.hint ? '<div class="uirt-muted" style="font-size:.88em;margin-bottom:8px">Твої власні логіни й ключі для «Онлайн» — у кожного користувача свої.</div>' : '') +
        srcs.map(s => `<form class="uirt-card" data-s="${esc(s.id)}" style="margin-bottom:8px"><b>${esc(s.label)}</b> ${s.configured ? '<span style="color:#3ccf8e">● налаштовано</span>' : ''}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${s.credential_fields.map(f => {
            const cur = (creds[s.id] || {});
            const secret = /key|pass|token|secret/i.test(f.key) || f.type === 'password';
            return `<input class="uirt-input" data-k="${esc(f.key)}" type="${secret ? 'password' : 'text'}" style="flex:1;min-width:160px"
              placeholder="${esc(f.label)}${secret && (f.filled || cur['has_' + f.key]) ? ' (збережено)' : ''}" value="${secret ? '' : esc(cur[f.key] || '')}">`;
          }).join('')}<button class="uirt-btn">💾</button></div><span class="ok uirt-muted" style="font-size:.85em"></span></form>`).join('') +
        '<button class="uirt-btn ghost" data-copy title="Взяти логіни, вказані в налаштуваннях скачування">⇩ Взяти з налаштувань архіватора</button>';
      el.querySelectorAll('[data-s]').forEach(fm => fm.onsubmit = async e => {
        e.preventDefault();
        const vals = {};
        fm.querySelectorAll('[data-k]').forEach(i => { if (i.value.trim()) vals[i.dataset.k] = i.value.trim(); });
        try { await RT.api('/api/live/credentials', { method: 'POST', body: { [fm.dataset.s]: vals } }); fm.querySelector('.ok').textContent = '✓ Збережено'; }
        catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      });
      el.querySelector('[data-copy]').onclick = async () => {
        try { const r = await RT.api('/api/live/credentials/copy-from-config', { method: 'POST' }); RT.toast(r.message || '✓ Скопійовано — онови сторінку'); }
        catch (e) { RT.toast(e.message, true); }
      };
    },
  };
})();
