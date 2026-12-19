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

})();
