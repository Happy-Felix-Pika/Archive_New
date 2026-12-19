/* Блок конструктора від «Пошуку джерел»: сумнівні збіги, які треба підтвердити. */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc;
  const SITE = { e621: 'e621', inkbunny: 'Inkbunny', furaffinity: 'FurAffinity', weasyl: 'Weasyl', twitter: 'Twitter', deviantart: 'DeviantArt' };
  RT.blocks['source-review'] = {
    label: 'Джерела на підтвердження', icon: '🔎', group: 'data',
    props: [
      { k: 'thumb', label: 'Розмір мініатюри, px', type: 'number', def: 110 },
      { k: 'path', label: 'Показувати шлях файлу', type: 'bool', def: true },
      { k: 'empty', label: 'Текст, коли нічого немає', type: 'text', def: 'Сумнівних збігів немає' },
    ],
    async render(el, p, ctx) {
      if (!['moderator', 'admin'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      el.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
      let rows;
      try { rows = await RT.api('/api/apps/sourcefind/review'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      if (!rows.length) { el.innerHTML = `<div class="uirt-muted" style="padding:30px;text-align:center">✓ ${esc(p.empty)}</div>`; return; }
      const t = +p.thumb || 110;
      el.innerHTML = rows.map(r => `<div class="uirt-card" data-f="${r.file_id}" style="display:flex;gap:14px;margin-bottom:10px">
        <img src="/api/gallery/thumb/${r.file_id}" loading="lazy" data-v="${r.file_id}" style="width:${t}px;height:${t}px;object-fit:cover;border-radius:8px;cursor:zoom-in;flex-shrink:0">
        <div style="flex:1;min-width:0"><div>${esc(r.name)}</div>${p.path ? `<div class="uirt-muted" style="font-size:.8em;margin-bottom:8px;overflow-wrap:anywhere">${esc(r.rel_path)}</div>` : ''}
        ${(r.candidates || []).map((c, i) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:5px">
          <span class="uirt-chip">${esc(SITE[c.site] || c.site)}</span><a href="${esc(c.url || '#')}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(c.url || '')}</a>
          <span class="uirt-muted" style="font-size:.8em">${c.method === 'iqdb' ? 'схожість ' + Math.round(c.score) + '%' : c.method === 'fuzzy' ? 'відмінність ' + c.score : c.method === 'fluffle' ? 'Fluffle: імовірно' : 'той самий файл'}</span>
          <button class="uirt-btn" data-ok="${i}">✓ Це воно</button></div>`).join('')}
        <button class="uirt-btn ghost" data-no>✕ Нічого з цього</button></div></div>`).join('');
      el.querySelectorAll('[data-v]').forEach(i => i.onclick = () => RT.viewer.open([{ gallery: i.dataset.v }]));
      el.querySelectorAll('[data-f]').forEach(card => {
        const id = card.dataset.f;
        const done = () => { card.remove(); if (!el.querySelector('[data-f]')) el.innerHTML = `<div class="uirt-muted" style="padding:30px;text-align:center">✓ ${esc(p.empty)}</div>`; };
        card.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => {
          b.disabled = true;
          try { await RT.api(`/api/apps/sourcefind/review/${id}/apply`, { method: 'POST', body: { idx: +b.dataset.ok } }); done(); }
          catch (e) { b.disabled = false; card.insertAdjacentHTML('beforeend', `<div class="uirt-err">${esc(e.message)}</div>`); }
        });
        card.querySelector('[data-no]').onclick = async () => { await RT.api(`/api/apps/sourcefind/review/${id}/reject`, { method: 'POST' }).catch(() => {}); done(); };
      });
    },
  };
})();
