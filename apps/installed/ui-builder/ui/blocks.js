/* Блоки конструктора від самого «Конструктора інтерфейсу»: зібрані інтерфейси
 * (відкрити, редагувати, зробити основним, видалити) і кнопки на редактор. */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc, A = '/api/apps/ui-builder', ADM = ['admin'];

  RT.blocks['ui-list'] = {
    label: 'Мої інтерфейси', icon: '🛠', group: 'admin',
    desc: 'Зібрані в конструкторі інтерфейси: відкрити, редагувати, зробити основним, видалити',
    props: [
      { k: 'std', label: 'Показувати і стандартний інтерфейс', type: 'bool', def: true },
      { k: 'btnNew', label: 'Кнопка «＋ Новий інтерфейс»', type: 'bool', def: true },
      { k: 'btnEdit', label: 'Кнопка «✎ Редагувати»', type: 'bool', def: true },
      { k: 'btnActivate', label: 'Кнопка «Зробити основним»', type: 'bool', def: true },
      { k: 'btnDelete', label: 'Кнопка «Видалити»', type: 'bool', def: true },
    ],
    async render(el, p, ctx) {
      if (!ADM.includes(ctx.role)) { el.innerHTML = '<span class="uirt-muted">Лише для адміна</span>'; return; }
      const load = async () => {
        let r;
        try { r = await RT.api(A + '/list'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const items = (r.items || []).slice();
        const stdActive = !r.active || r.active === 'ui-standard';
        const rows = (p.std ? [{ id: 'ui-standard', name: 'Стандартний інтерфейс', description: 'Вбудований, оновлюється разом з архівом', std: true, active: stdActive, status: 'enabled' }] : []).concat(items);
        el.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><b>Інтерфейси</b>
            ${p.btnNew ? '<a class="uirt-btn" href="/apps/ui-builder/editor/index.html" target="_blank" style="margin-left:auto;text-decoration:none">＋ Новий інтерфейс</a>' : ''}</div>
          <div style="display:flex;flex-direction:column;gap:6px">${rows.map((u, i) => `<div class="uirt-card" data-i="${i}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:9px 12px">
            <div style="flex:1;min-width:200px"><b>${esc(u.name)}</b> ${u.active ? '<span class="uirt-chip on" style="font-size:.75em">основний</span>' : ''}${u.status !== 'enabled' && !u.std ? ' <span class="uirt-muted" style="font-size:.8em">вимкнений</span>' : ''}
              <div class="uirt-muted" style="font-size:.8em">${esc(u.description || u.id)}</div></div>
            <a class="uirt-btn ghost" href="/ui/${esc(u.id)}" target="_blank" style="text-decoration:none" title="Відкрити, не роблячи основним">👁 Відкрити</a>
            ${p.btnEdit && !u.std ? `<a class="uirt-btn ghost" href="/apps/ui-builder/editor/index.html?id=${encodeURIComponent(u.id)}" target="_blank" style="text-decoration:none">✎ Редагувати</a>` : ''}
            ${p.btnActivate && !u.active ? '<button class="uirt-btn ghost" data-act>✓ Зробити основним</button>' : ''}
            ${p.btnDelete && !u.std ? '<button class="uirt-btn ghost" data-del style="color:#ff8080" title="Видалити">🗑</button>' : ''}</div>`).join('')}
          ${items.length ? '' : '<div class="uirt-muted" style="padding:10px">Зібраних інтерфейсів ще немає — «＋ Новий інтерфейс»</div>'}</div>`;
        el.querySelectorAll('[data-i]').forEach(c => {
          const u = rows[+c.dataset.i];
          const a = c.querySelector('[data-act]');
          if (a) a.onclick = async () => {
            if (!confirm(`Зробити «${u.name}» основним інтерфейсом для всіх?`)) return;
            try {
              if (u.std) await RT.api('/api/ui/activate', { method: 'POST', body: { id: 'ui-standard' } });
              else await RT.api(`${A}/activate/${encodeURIComponent(u.id)}`, { method: 'POST' });
              RT.toast('✓ Основний: ' + u.name); load();
            } catch (x) { RT.toast(x.message, true); }
          };
          const d = c.querySelector('[data-del]');
          if (d) d.onclick = async () => {
            if (!confirm(`Видалити інтерфейс «${u.name}»? Це не можна скасувати.`)) return;
            try { await RT.api(`${A}/delete/${encodeURIComponent(u.id)}`, { method: 'POST' }); RT.toast('Видалено'); load(); } catch (x) { RT.toast(x.message, true); }
          };
        });
      };
      load();
    },
  };

  // дії для кнопок
  RT.actions['builder.open'] = { label: 'Відкрити конструктор інтерфейсу', icon: '🛠', group: 'Перехід', roles: ADM,
    params: [{ k: 'newtab', label: 'У новій вкладці', type: 'bool', def: true }],
    run: a => { const u = '/apps/ui-builder/editor/index.html'; a.newtab === false ? (location.href = u) : window.open(u, '_blank'); } };
  RT.actions['builder.editThis'] = { label: 'Редагувати цей інтерфейс у конструкторі', icon: '✎', group: 'Перехід', roles: ADM, params: [],
    run: () => {
      const m = location.pathname.match(/^\/ui\/([^/]+)/);
      const id = m ? m[1] : ((window.__UIB_APP_ID__) || '');
      window.open('/apps/ui-builder/editor/index.html' + (id && id !== 'ui-standard' ? '?id=' + encodeURIComponent(id) : ''), '_blank');
    } };
})();
