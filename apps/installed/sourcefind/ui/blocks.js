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

  RT.blocks['sourcefind-panel'] = {
    label: 'Пошук джерел — запуск і налаштування', icon: '🔎', group: 'admin',
    props: [
      { k: 'settings', label: 'Налаштування (ключ FuzzySearch, IQDB, Fluffle)', type: 'bool', def: true },
      { k: 'folder', label: 'Поле «лише ця тека»', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (!['moderator', 'admin'].includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>'; return; }
      const draw = async () => {
        let s;
        try { s = await RT.api('/api/apps/sourcefind/status'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const c = s.counts || {}, j = s.job;
        const running = j && ['pending', 'running'].includes(j.status);
        el.innerHTML = `<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px">
            <span>Без джерела: <b>${s.todo ?? '…'}</b></span>${Object.entries(c).map(([k, v]) => `<span class="uirt-muted">${esc(k)}: ${v}</span>`).join('')}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${p.folder ? '<input class="uirt-input" data-folder placeholder="Лише ця тека (необов’язково)" style="width:240px">' : ''}
            <label style="display:flex;gap:4px;align-items:center;font-size:.88em"><input type="checkbox" data-re> перевірити й оброблені</label>
            <button class="uirt-btn" data-run ${running ? 'disabled' : ''}>🔎 Шукати джерела</button>
            <span class="uirt-muted">${j ? esc((j.message || j.status) + (j.progress != null ? ' · ' + j.progress + '%' : '')) : ''}</span></div>
          ${p.settings ? `<form style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input class="uirt-input" data-fz type="password" placeholder="Ключ FuzzySearch${s.has_fuzzy_key ? ' (збережено)' : ''}" style="width:260px">
            <label style="display:flex;gap:4px;align-items:center"><input type="checkbox" data-iq ${s.use_iqdb ? 'checked' : ''}> IQDB</label>
            <label style="display:flex;gap:4px;align-items:center"><input type="checkbox" data-fl ${s.use_fluffle ? 'checked' : ''}> Fluffle</label>
            <button class="uirt-btn ghost">💾 Зберегти</button><span class="ok uirt-muted"></span></form>` : ''}`;
        el.querySelector('[data-run]').onclick = async () => {
          try { await RT.api('/api/apps/sourcefind/run', { method: 'POST', body: { folder: (el.querySelector('[data-folder]') || {}).value || '', recheck: el.querySelector('[data-re]').checked } }); draw(); }
          catch (e) { alert(e.message); }
        };
        const fm = el.querySelector('form');
        if (fm) fm.onsubmit = async e => {
          e.preventDefault();
          const body = { use_iqdb: fm.querySelector('[data-iq]').checked, use_fluffle: fm.querySelector('[data-fl]').checked };
          const fz = fm.querySelector('[data-fz]').value.trim();
          if (fz) body.fuzzy_key = fz;
          try { await RT.api('/api/apps/sourcefind/settings', { method: 'POST', body }); fm.querySelector('.ok').textContent = '✓'; } catch (x) { alert(x.message); }
        };
      };
      draw();
      const t = !ctx.editing ? setInterval(() => { if (!el.querySelector('input:focus')) draw(); }, 5000) : null;
      return () => clearInterval(t);
    },
  };

  RT.actions['sourcefind.run'] = { label: 'Шукати джерела для файлів', icon: '🔎', roles: ['moderator', 'admin'],
    params: [{ k: 'folder', label: 'Лише тека (порожньо — усі; «?» — спитати)', type: 'text' }, { k: 'recheck', label: 'Перевірити й оброблені', type: 'bool' }],
    async run(a) { await RT.api('/api/apps/sourcefind/run', { method: 'POST', body: { folder: a.folder || '', recheck: !!a.recheck } }); return '🔎 Пошук запущено'; } };
})();
