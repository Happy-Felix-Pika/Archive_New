/* Налаштування архіватора для джерела (спільний шматок e621 / Inkbunny). */
window.UIRT_sourceSettings = function (RT, id, title, fields) {
  const esc = RT.esc;
  RT.blocks[id + '-archiver'] = {
    label: title + ' — налаштування скачування', icon: '⚙', group: 'admin',
    props: [{ k: 'hint', label: 'Пояснення під заголовком', type: 'bool', def: true }],
    async render(el, p, ctx) {
      if (ctx.role !== 'admin') { el.innerHTML = '<span class="uirt-muted">Лише для адміна</span>'; return; }
      let c;
      try { c = await RT.api('/api/config'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      const cur = c[fields.section] || {};
      el.innerHTML = `<form><b>${esc(title)}</b>${p.hint ? `<div class="uirt-muted" style="font-size:.85em;margin:2px 0 10px">Обліковий запис, з яким архіватор скачує нове в авторів.</div>` : ''}
        <label style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><input type="checkbox" data-k="enabled" ${cur.enabled !== false ? 'checked' : ''}> Скачувати з ${esc(title)}</label>
        ${fields.list.map(f => `<div style="margin-bottom:8px"><div class="uirt-muted" style="font-size:.82em;margin-bottom:3px">${esc(f.label)}</div>
          <input class="uirt-input" data-k="${f.k}" type="${f.type || 'text'}" value="${f.secret ? '' : esc(cur[f.k] ?? '')}" placeholder="${f.secret ? (cur[f.k] ? 'збережено — порожньо, щоб не змінювати' : '') : esc(f.ph || '')}"></div>`).join('')}
        <button class="uirt-btn">💾 Зберегти</button> <span class="ok uirt-muted"></span></form>`;
      const fm = el.querySelector('form');
      fm.onsubmit = async e => {
        e.preventDefault();
        const out = { enabled: fm.querySelector('[data-k=enabled]').checked };
        fields.list.forEach(f => {
          const v = fm.querySelector(`[data-k=${f.k}]`).value.trim();
          if (f.secret) { if (v) out[f.k] = v; }
          else out[f.k] = f.type === 'number' ? (parseInt(v) || 0) : v;
        });
        try { await RT.api('/api/config', { method: 'POST', body: { [fields.section]: out } }); fm.querySelector('.ok').textContent = '✓ Збережено'; }
        catch (x) { fm.querySelector('.ok').innerHTML = `<span class="uirt-err">${esc(x.message)}</span>`; }
      };
    },
  };
};
UIRT_sourceSettings(window.UIRT, 'inkbunny', 'Inkbunny', { section: 'inkbunny', list: [
  { k: 'username', label: 'Логін Inkbunny' },
  { k: 'password', label: 'Пароль', type: 'password', secret: true },
  { k: 'max_submissions_per_artist', label: 'Макс. робіт на автора (0 — без ліміту)', type: 'number' }] });
