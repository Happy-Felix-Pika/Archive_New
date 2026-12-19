// Сторінка «Конструктор інтерфейсу» у стандартному інтерфейсі: список зібраних і вхід у редактор.
async function uiBuilderPageInit(root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ED = '/apps/ui-builder/editor/index.html';
  root.innerHTML = '<div class="muted">Завантаження…</div>';
  let r;
  try {
    const res = await fetch('/api/apps/ui-builder/list', { credentials: 'same-origin' });
    r = await res.json();
    if (!res.ok) throw new Error(r.error || res.status);
  } catch (e) { root.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
  let tpl = { items: [] };
  try { tpl = await (await fetch('/api/apps/ui-builder/templates', { credentials: 'same-origin' })).json(); } catch (e) { /* */ }
  root.innerHTML = `
    <div class="card" style="padding:18px;margin-bottom:14px">
      <h3 style="margin:0 0 6px">🛠 Конструктор інтерфейсу</h3>
      <div class="muted" style="margin-bottom:12px">Збери свій вигляд архіву з блоків — стрічка артів, каталог, автори, теги, пошук,
        лічильники, свій HTML/JS — налаштуй тему й сторінки. Готовий інтерфейс зберігається як окремий застосунок;
        стандартний лишається, і повернутись до нього можна будь-коли (<code>/ui-select</code>).</div>
      <a class="btn btn-primary" href="${ED}" target="_blank">＋ Новий інтерфейс</a>
    </div>
    ${(tpl.items || []).length ? `<div class="card" style="padding:18px;margin-bottom:14px">
      <h4 style="margin:0 0 4px">Шаблони</h4>
      <div class="muted" style="font-size:12px;margin-bottom:8px">Відкриваються в конструкторі як новий інтерфейс — оригінал не змінюється. Можна подивитись, як що налаштовано, і зберегти як свій.</div>
      ${tpl.items.map(t => `
        <div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--border,#333)">
          <div style="flex:1"><b>📦 ${esc(t.name)}</b><div class="muted" style="font-size:12px">${esc(t.description)}</div></div>
          <a class="btn btn-ghost btn-sm" href="${ED}?template=${encodeURIComponent(t.id)}" target="_blank">Відкрити в конструкторі</a>
        </div>`).join('')}
    </div>` : ''}
    <div class="card" style="padding:18px">
      <h4 style="margin:0 0 10px">Зібрані</h4>
      ${r.items.length ? r.items.map(it => `
        <div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--border,#333)">
          <div style="flex:1"><b>${esc(it.name)}</b> ${it.active ? '<span style="color:var(--green,#3c8)">● активний</span>' : ''}
            <div class="muted" style="font-size:12px">${esc(it.id)} · v${esc(it.version)} · ${esc(it.description)}</div></div>
          <a class="btn btn-ghost btn-sm" href="/ui/${esc(it.id)}" target="_blank" title="Подивитись, не роблячи активним">👁</a>
          <a class="btn btn-ghost btn-sm" href="${ED}?id=${encodeURIComponent(it.id)}" target="_blank">Редагувати</a>
          ${it.active ? '' : `<button class="btn btn-ghost btn-sm" data-act="${esc(it.id)}">Зробити активним</button>`}
          <button class="btn btn-ghost btn-sm" data-del="${esc(it.id)}" data-name="${esc(it.name)}" title="Видалити цю збірку">🗑 Видалити</button>
        </div>`).join('') : '<div class="muted">Поки жодного.</div>'}
    </div>`;
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm(`Видалити інтерфейс «${b.dataset.name}» назавжди?` + (b.closest('div').textContent.includes('активний') ? '\nВін зараз активний — після видалення архів покаже вибір інтерфейсу.' : ''))) return;
    b.disabled = true;
    const res = await fetch('/api/apps/ui-builder/delete/' + encodeURIComponent(b.dataset.del), { method: 'POST', credentials: 'same-origin' });
    if (res.ok) uiBuilderPageInit(root); else { b.disabled = false; alert((await res.json()).error); }
  });
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    if (!confirm('Зробити цей інтерфейс активним для всіх? Стандартний лишиться — його можна повернути в «Застосунках» або на /ui-select.')) return;
    const res = await fetch('/api/apps/ui-builder/activate/' + b.dataset.act, { method: 'POST', credentials: 'same-origin' });
    if (res.ok) location.reload(); else alert((await res.json()).error);
  });
}
