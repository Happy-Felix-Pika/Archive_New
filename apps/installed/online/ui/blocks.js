/* Блоки конструктора від застосунку «Онлайн»: пошук прямо на джерелах
 * (e621, Inkbunny, власні…) і улюблене звідти.
 */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc;
  const media = u => !u ? '' : (u.startsWith('/') ? u : '/api/live/proxy?url=' + encodeURIComponent(u));
  const sources = () => RT.cached('live-sources', () => RT.api('/api/live/sources'));

  RT.blocks['online-search'] = {
    label: 'Онлайн-пошук на джерелах', icon: '🌐', group: 'data',
    props: [
      { k: 'source', label: 'Джерело за замовчуванням (id: e621, inkbunny…; порожньо — перше налаштоване)', type: 'text' },
      { k: 'pickSource', label: 'Дозволити вибір джерела', type: 'bool', def: true },
      { k: 'tags', label: 'Початковий пошук (теги)', type: 'text' },
      { k: 'auto', label: 'Шукати одразу при відкритті', type: 'bool', def: true },
      { k: 'limit', label: 'Результатів на сторінку', type: 'number', def: 60 },
      { k: 'tile', label: 'Розмір плитки, px (0 — з теми)', type: 'number', def: 0 },
      { k: 'favorites', label: 'Кнопка «★ Улюблене»', type: 'bool', def: true },
      { k: 'download', label: 'Кнопка «⬇ Завантажити автора» (модератори)', type: 'bool', def: true },
      { k: 'marks', label: 'Позначати те, що вже є в архіві', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let srcs;
      try { srcs = await sources(); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      if (!srcs.length) { el.innerHTML = '<span class="uirt-muted">Немає жодного джерела</span>'; return; }
      let src = srcs.find(s => s.id === p.source) || srcs.find(s => s.configured) || srcs[0];
      let page = 1, mode = 'search', results = [], totalPages = 1;
      const mod = ['moderator', 'admin'].includes(ctx.role);
      el.innerHTML = `<form class="bar" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"></form>
        <div class="st uirt-muted" style="font-size:.9em;margin-bottom:8px"></div>
        <div class="uirt-grid" ${+p.tile ? `style="--tile:${+p.tile}px"` : ''}></div>
        <div class="pg" style="display:flex;gap:8px;justify-content:center;align-items:center;padding:12px"></div>`;
      const bar = el.querySelector('.bar'), grid = el.querySelector('.uirt-grid'), st = el.querySelector('.st'), pg = el.querySelector('.pg');
      const drawBar = () => {
        const fields = src.search_fields || [];
        bar.innerHTML = (p.pickSource && srcs.length > 1 ? `<select class="uirt-input" data-src style="width:auto">${srcs.map(s => `<option value="${esc(s.id)}" ${s.id === src.id ? 'selected' : ''}>${esc(s.label)}${s.configured ? '' : ' (не налаштовано)'}</option>`).join('')}</select>` : '') +
          fields.map(f => f.type === 'select'
            ? `<select class="uirt-input" data-f="${esc(f.id)}" style="width:auto">${(f.options || []).map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>`
            : `<input class="uirt-input" data-f="${esc(f.id)}" placeholder="${esc(f.placeholder || f.id)}" style="width:${+f.width || 200}px" value="${f.id === 'tags' ? esc(p.tags || '') : ''}">`).join('') +
          '<button class="uirt-btn">🔍 Шукати</button>' +
          (p.favorites ? '<button type="button" class="uirt-btn ghost" data-favs>★ Улюблене</button>' : '') +
          (p.download && mod && fields.some(f => f.id === 'artist') ? '<button type="button" class="uirt-btn ghost" data-dl>⬇ Завантажити автора</button>' : '');
        const s = bar.querySelector('[data-src]');
        if (s) s.onchange = () => { src = srcs.find(x => x.id === s.value); drawBar(); };
        const fv = bar.querySelector('[data-favs]');
        if (fv) fv.onclick = () => { mode = 'favs'; page = 1; run(); };
        const dl = bar.querySelector('[data-dl]');
        if (dl) dl.onclick = () => downloadArtist((bar.querySelector('[data-f=artist]') || {}).value || '');
      };
      const params = () => {
        const qs = new URLSearchParams({ source: src.id, page, limit: Math.min(320, Math.max(1, +p.limit || 60)) });
        bar.querySelectorAll('[data-f]').forEach(i => { if (i.value.trim()) qs.set(i.dataset.f, i.value.trim()); });
        return qs;
      };
      const run = async () => {
        if (!src.configured) { st.innerHTML = `Для ${esc(src.label)} потрібні твої дані — вкажи їх у стандартному інтерфейсі («Онлайн» → налаштування джерела).`; grid.innerHTML = ''; pg.innerHTML = ''; return; }
        st.textContent = 'Шукаю…'; grid.innerHTML = ''; pg.innerHTML = '';
        let r;
        try { r = await RT.api((mode === 'favs' ? '/api/live/favorites?' : '/api/live/search?') + params()); }
        catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (r.error) { st.innerHTML = `<span class="uirt-err">${esc(r.error)}</span>`; }
        results = r.results || r.items || [];
        const t = r.total || {};
        totalPages = t.pages || (results.length >= (+p.limit || 60) ? page + 1 : page);
        if (!r.error) st.textContent = (mode === 'favs' ? '★ Улюблене · ' : '') + (r.pool_name ? '📚 ' + r.pool_name + ' · ' : '') + (t.count != null ? `знайдено ${t.count}` : `${results.length} на сторінці`);
        grid.innerHTML = results.map((x, i) => `<a class="uirt-tile" data-i="${i}">
          <img loading="lazy" src="${esc(media(x.thumb_url || x.preview_url))}" alt="">
          ${x.is_video ? '<span class="vid">▶</span>' : ''}
          ${p.marks && x.in_library ? '<span class="vid" style="left:6px;right:auto;background:#2e9e6a">✓ в архіві</span>' : ''}
          ${p.favorites ? `<span class="cap" style="display:flex;justify-content:space-between"><span>${esc((x.artists || []).join(', '))}</span><b data-fav="${i}" style="cursor:pointer">${x.is_favorite ? '★' : '☆'}</b></span>` : ''}</a>`).join('') ||
          (!r.error ? '<div class="uirt-muted">Нічого не знайдено</div>' : '');
        grid.querySelectorAll('[data-i]').forEach(a => a.onclick = e => {
          if (e.target.dataset.fav) { e.stopPropagation(); toggleFav(+e.target.dataset.fav, e.target); return; }
          RT.viewer.open(results.map(x => ({ url: media(x.file_url || x.sample_url), post: x.post_url })), +a.dataset.i);
        });
        pg.innerHTML = page > 1 || page < totalPages ? `<button class="uirt-btn ghost" data-p="-1" ${page <= 1 ? 'disabled' : ''}>‹</button>
          <span>Сторінка ${page}${t.pages ? ' з ' + t.pages : ''}</span><button class="uirt-btn ghost" data-p="1" ${page >= totalPages ? 'disabled' : ''}>›</button>` : '';
        pg.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { page += +b.dataset.p; run(); el.scrollIntoView({ block: 'start' }); });
      };
      const toggleFav = async (i, star) => {
        const x = results[i];
        try {
          const r = await RT.api('/api/live/favorite', { method: 'POST', body: { source: x.source || src.id, id: x.id, artist: (x.artists || [])[0] || '',
            thumb_url: x.thumb_url, file_url: x.file_url, post_url: x.post_url, is_video: x.is_video, ext: x.ext } });
          x.is_favorite = r.is_favorite;
          star.textContent = r.is_favorite ? '★' : '☆';
        } catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
      };
      const downloadArtist = async name => {
        name = name.trim();
        if (!name) { st.textContent = 'Впиши автора в поле пошуку'; return; }
        try {
          const c = await RT.api('/api/artists/check-name?name=' + encodeURIComponent(name)).catch(() => ({}));
          const target = c.exists ? c.artist_name : name;
          if (!confirm(c.exists ? `«${name}» — це «${c.artist_name}» в архіві. Докачати нове?` : `Завантажити все автора «${name}» в архів?`)) return;
          const r = await RT.api('/api/run', { method: 'POST', body: { artist: target } });
          st.textContent = r.queued ? `🕒 «${target}» — у черзі (перед ним ще ${r.queued})` : `⬇ Завантаження «${target}» запущено — прогрес у «Запуску»`;
        } catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
      };
      bar.onsubmit = e => { e.preventDefault(); mode = 'search'; page = 1; run(); };
      drawBar();
      if (p.auto && !ctx.editing) run();
      else st.textContent = 'Введи запит і натисни «Шукати»';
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
          }).join('')}<button class="uirt-btn">💾</button></div><span class="ok uirt-muted" style="font-size:.85em"></span></form>`).join('');
      el.querySelectorAll('[data-s]').forEach(fm => fm.onsubmit = async e => {
        e.preventDefault();
        const vals = {};
        fm.querySelectorAll('[data-k]').forEach(i => { if (i.value.trim()) vals[i.dataset.k] = i.value.trim(); });
        try { await RT.api('/api/live/credentials', { method: 'POST', body: { [fm.dataset.s]: vals } }); fm.querySelector('.ok').textContent = '✓ Збережено'; delete RT._liveSrcCache; }
        catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      });
    },
  };
})();
