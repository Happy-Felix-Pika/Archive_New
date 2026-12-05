// ── Правила доступу (адмін): хто які теки бачить ─────────────────────
// Логіка на сервері — core/access.py. Тут лише редактор.

const ACC_FIELDS = {
  // тека
  name:        { cat: 'Тека',  label: 'Назва теки',                  cmps: ['contains','starts','ends','equals','glob'], input: 'text' },
  folders:     { cat: 'Тека',  label: 'Конкретні теки',              input: 'folders' },
  kind:        { cat: 'Тека',  label: 'Тип теки',                    input: 'select', opts: [['artist','тека автора'],['other','звичайна тека']] },
  files:       { cat: 'Тека',  label: 'Файлів у теці',               cmps: ['gt','lt'], input: 'number' },
  recent_days: { cat: 'Тека',  label: 'Оновлювалась за останні (днів)', input: 'number' },
  // автор
  artist_name: { cat: 'Автор', label: 'Нік автора (і інші його назви)', cmps: ['contains','equals'], input: 'text' },
  tag:         { cat: 'Автор', label: 'Тег у роботах автора',        input: 'tag' },
  source:      { cat: 'Автор', label: 'Джерело робіт',               input: 'select', opts: [['e621','лише e621'],['inkbunny','лише Inkbunny'],['manual','додано вручну'],['mixed','кілька джерел']] },
  works:       { cat: 'Автор', label: 'Робіт у автора',              cmps: ['gt','lt'], input: 'number' },
  auto_update: { cat: 'Автор', label: 'Автооновлення автора',        input: 'select', opts: [[true,'увімкнене'],[false,'вимкнене']] },
  has_pools:   { cat: 'Автор', label: 'Є пули / серії',              input: 'select', opts: [[true,'так'],[false,'ні']] },
  fav_artist:  { cat: 'Автор', label: 'Автор у ♥ того, хто дивиться', input: 'select', opts: [[true,'так'],[false,'ні']] },
  // вміст
  content:     { cat: 'Вміст', label: 'Вміст теки',                  input: 'select', opts: [['video','є відео'],['flash','є флеш'],['images_only','лише картинки']] },
  // хто дивиться
  user:        { cat: 'Хто',   label: 'Користувач',                  input: 'users' },
  group:       { cat: 'Хто',   label: 'Група',                       input: 'groups' },
  role:        { cat: 'Хто',   label: 'Роль',                        input: 'select', opts: [['user','користувач'],['moderator','модератор']] },
  newbie_days: { cat: 'Хто',   label: 'Зареєструвався не раніше ніж (днів тому)', input: 'number' },
  key:         { cat: 'Хто',   label: 'Ключ друга (федерація)',      input: 'keys' },
};
const ACC_CMP = { contains: 'містить', starts: 'починається з', ends: 'закінчується на', equals: 'дорівнює',
                  glob: 'шаблон (*, кома)', gt: 'більше ніж', lt: 'менше ніж' };
const ACC_TAGCAT = [['any','будь-який'],['species','вид'],['character','персонаж'],['general','загальний']];

let _acc = { state: null, tab: 'rules', edit: null, previewTimer: null };

function _accEl(id) { return document.getElementById(id); }

async function accessOpen(tab) {
  let m = _accEl('access-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'access-modal';
    m.className = 'acc-modal';
    m.innerHTML = `
      <div class="acc-box">
        <div class="acc-head">
          <div style="font-weight:600;font-size:15px">🛡 Правила доступу</div>
          <div class="acc-tabs">
            <button data-tab="rules" onclick="accessTab('rules')">Правила</button>
            <button data-tab="groups" onclick="accessTab('groups')">Групи</button>
            <button data-tab="view" onclick="accessTab('view')">👁 Очима користувача</button>
          </div>
          <button class="btn btn-ghost btn-sm" onclick="accessClose()">✕</button>
        </div>
        <div id="acc-body" class="acc-body"></div>
      </div>`;
    m.addEventListener('click', e => { if (e.target === m) accessClose(); });
    document.body.appendChild(m);
  }
  m.style.display = 'flex';
  _accEl('acc-body').innerHTML = `<div class="acc-muted">${t('common.loading')}</div>`;
  await accessReload();
  accessTab(tab || _acc.tab);
}

function accessClose() {
  const m = _accEl('access-modal');
  if (m) m.style.display = 'none';
  _acc.edit = null;
}

async function accessReload() {
  try {
    const r = await fetch(`${API}/api/access/state`).then(x => x.json());
    if (r.error) throw new Error(r.error);
    _acc.state = r;
  } catch (e) {
    _accEl('acc-body').innerHTML = `<div style="color:var(--red)">${esc(e.message || 'Помилка мережі')}</div>`;
  }
}

function accessTab(tab) {
  _acc.tab = tab;
  _acc.edit = null;
  document.querySelectorAll('#access-modal .acc-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (!_acc.state) return;
  if (tab === 'groups') accRenderGroups();
  else if (tab === 'view') accRenderView();
  else accRenderRules();
}

// ── опис умови словами ────────────────────────────────────────────────

function _accName(list, id, key = 'name') {
  const x = (list || []).find(i => String(i.id) === String(id));
  return x ? (x[key] || x.label || x.email || ('#' + id)) : ('#' + id);
}

function accDescribe(c) {
  if (!c) return '';
  if (c.items) {
    if (!c.items.length) return 'завжди';
    const joiner = c.op === 'or' ? ' АБО ' : ' І ';
    const s = c.items.map(i => i.items ? `(${accDescribe(i)})` : accDescribe(i)).join(joiner);
    return c.not ? `НЕ (${s})` : s;
  }
  const f = ACC_FIELDS[c.field] || { label: c.field };
  const st = _acc.state || {};
  let v = c.value;
  if (f.input === 'users')  v = (v || []).map(id => _accName(st.users, id)).join(', ');
  if (f.input === 'groups') v = (v || []).map(id => _accName(st.groups, id)).join(', ');
  if (f.input === 'keys')   v = (v || []).map(id => _accName(st.keys, id, 'label')).join(', ');
  if (f.input === 'folders') v = (v || []).join(', ');
  if (f.input === 'select') { const o = (f.opts || []).find(o => String(o[0]) === String(v)); v = o ? o[1] : v; }
  let s;
  if (c.field === 'tag') {
    const cat = c.category && c.category !== 'any' ? ` (${(ACC_TAGCAT.find(x => x[0] === c.category) || [])[1]})` : '';
    s = `тег «${v || ''}»${cat} ≥ ${c.pct || 1}% робіт`;
  } else if (f.cmps) {
    s = `${f.label} ${ACC_CMP[c.cmp] || ''} «${v ?? ''}»`;
  } else {
    s = `${f.label}: ${v ?? ''}`;
  }
  return (c.not ? 'НЕ ' : '') + s;
}

// ── список правил ─────────────────────────────────────────────────────

function accRenderRules() {
  const st = _acc.state;
  const rules = st.rules || [];
  _accEl('acc-body').innerHTML = `
    <div class="acc-muted" style="margin-bottom:10px">
      Правила перевіряються <b>згори вниз</b>: спрацьовує перше, що підійшло. Якщо жодне не підійшло — тека
      <b>схована</b> (модератору — <b>видна</b>). Адмін бачить усе. Ручні винятки на окремій теці (🔑 у Каталозі) важливіші за правила.
      ${st.overrides ? `Зараз ручних винятків: <b>${st.overrides}</b>.` : ''}
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <button class="btn btn-primary btn-sm" onclick="accEditRule(null)">+ Нове правило</button>
      <button class="btn btn-ghost btn-sm" onclick="accRefreshFacts()" title="Перечитати теги, кількість файлів тощо (рахується раз на 10 хв)">↻ Перерахувати теки</button>
    </div>
    <div id="acc-rules" style="display:flex;flex-direction:column;gap:8px">
      ${rules.length ? rules.map((r, i) => `
        <div class="acc-rule ${r.enabled ? '' : 'off'}">
          <div class="acc-rule-n">${i + 1}</div>
          <div style="flex:1;min-width:0">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="acc-act ${r.action}">${r.action === 'hide' ? '🚫 Сховати' : '👁 Показати'}</span>
              <b>${esc(r.name || 'Без назви')}</b>
              ${r.enabled ? '' : '<span class="acc-muted">(вимкнено)</span>'}
            </div>
            <div class="acc-muted" style="margin-top:4px">якщо ${esc(accDescribe(r.cond))}</div>
          </div>
          <div class="acc-rule-btns">
            <button class="btn btn-ghost btn-sm" ${i ? '' : 'disabled'} onclick="accMoveRule(${i},-1)" title="Вище">↑</button>
            <button class="btn btn-ghost btn-sm" ${i < rules.length - 1 ? '' : 'disabled'} onclick="accMoveRule(${i},1)" title="Нижче">↓</button>
            <button class="btn btn-ghost btn-sm" onclick="accToggleRule(${r.id})" title="${r.enabled ? 'Вимкнути' : 'Увімкнути'}">${r.enabled ? '⏸' : '▶'}</button>
            <button class="btn btn-ghost btn-sm" onclick="accEditRule(${r.id})" title="Змінити">✎</button>
            <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="accDeleteRule(${r.id})" title="Видалити">🗑</button>
          </div>
        </div>`).join('') : '<div class="acc-muted">Правил ще немає — звичайні користувачі не бачать жодної теки.</div>'}
    </div>`;
}

async function accMoveRule(i, d) {
  const ids = _acc.state.rules.map(r => r.id);
  const j = i + d;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await fetch(`${API}/api/access/rules/order`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ ids }) });
  await accessReload(); accRenderRules();
}

async function accToggleRule(id) {
  const r = _acc.state.rules.find(x => x.id === id);
  if (!r) return;
  await fetch(`${API}/api/access/rules`, { method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ id, name: r.name, action: r.action, cond: r.cond, enabled: !r.enabled }) });
  await accessReload(); accRenderRules();
}

async function accDeleteRule(id) {
  const r = _acc.state.rules.find(x => x.id === id);
  if (!confirm(`Видалити правило «${r?.name || ''}»?`)) return;
  await fetch(`${API}/api/access/rules/${id}`, { method: 'DELETE' });
  await accessReload(); accRenderRules();
  toast('Правило видалено', 'ok');
}

async function accRefreshFacts() {
  await fetch(`${API}/api/access/refresh`, { method: 'POST' });
  await accessReload(); accessTab(_acc.tab);
  toast('Теки перераховано', 'ok');
}

// ── редактор правила ──────────────────────────────────────────────────

function accEditRule(id) {
  const r = id ? _acc.state.rules.find(x => x.id === id) : null;
  _acc.edit = r ? JSON.parse(JSON.stringify(r))
                : { id: null, name: '', action: 'show', enabled: true, cond: { op: 'and', items: [{ field: 'group', value: [] }] } };
  if (!_acc.edit.cond || !_acc.edit.cond.items) _acc.edit.cond = { op: 'and', items: [] };
  accRenderEditor();
}

function accRenderEditor() {
  const e = _acc.edit;
  _accEl('acc-body').innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" onclick="accessTab('rules')">← До списку</button>
      <input class="acc-in" style="flex:1;min-width:200px" placeholder="Назва правила, напр. «Кролики для друзів»"
             value="${esc(e.name)}" oninput="_acc.edit.name=this.value">
      <select class="acc-in" onchange="_acc.edit.action=this.value">
        <option value="show" ${e.action === 'show' ? 'selected' : ''}>👁 Показати теки</option>
        <option value="hide" ${e.action === 'hide' ? 'selected' : ''}>🚫 Сховати теки</option>
      </select>
    </div>
    <div class="acc-muted" style="margin-bottom:6px">…якщо виконуються умови:</div>
    <div id="acc-tree">${accGroupHtml(e.cond, [], 0)}</div>
    <div id="acc-preview" class="acc-preview"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
      <button class="btn btn-ghost" onclick="accessTab('rules')">Скасувати</button>
      <button class="btn btn-primary" onclick="accSaveRule()">💾 Зберегти правило</button>
    </div>`;
  accPreviewSoon();
}

function _accNode(path) {
  let n = _acc.edit.cond;
  for (const i of path) n = n.items[i];
  return n;
}

function accGroupHtml(g, path, depth) {
  const p = JSON.stringify(path);
  return `
    <div class="acc-group ${depth ? 'nested' : ''}">
      <div class="acc-group-head">
        ${depth ? `<label class="acc-not"><input type="checkbox" ${g.not ? 'checked' : ''} onchange='accSet(${p},"not",this.checked)'> НЕ</label>` : ''}
        <span class="acc-muted">${depth ? 'група:' : ''}</span>
        <div class="acc-seg">
          <button class="${g.op !== 'or' ? 'on' : ''}" onclick='accSet(${p},"op","and",true)'>усі умови (І)</button>
          <button class="${g.op === 'or' ? 'on' : ''}" onclick='accSet(${p},"op","or",true)'>будь-яка (АБО)</button>
        </div>
        ${depth ? `<button class="btn btn-ghost btn-sm" style="margin-left:auto;color:var(--red)" onclick='accRemove(${p})'>✕ група</button>` : ''}
      </div>
      ${(g.items || []).map((c, i) => c.items ? accGroupHtml(c, [...path, i], depth + 1) : accLeafHtml(c, [...path, i])).join('')
        || '<div class="acc-muted" style="padding:4px 2px">Без умов — підходить усе.</div>'}
      <div style="display:flex;gap:6px;margin-top:6px">
        <button class="btn btn-ghost btn-sm" onclick='accAdd(${p},false)'>+ умова</button>
        ${depth < 2 ? `<button class="btn btn-ghost btn-sm" onclick='accAdd(${p},true)'>+ група умов</button>` : ''}
      </div>
    </div>`;
}

function _accFieldSelect(c, p) {
  const cats = {};
  Object.entries(ACC_FIELDS).forEach(([k, f]) => (cats[f.cat] = cats[f.cat] || []).push([k, f.label]));
  const catNames = { 'Тека': '📁 Тека', 'Автор': '🎨 Автор', 'Вміст': '🎞 Вміст', 'Хто': '👤 Хто дивиться' };
  return `<select class="acc-in" onchange='accChangeField(${p},this.value)'>
    ${Object.entries(cats).map(([cat, list]) => `<optgroup label="${catNames[cat] || cat}">
      ${list.map(([k, l]) => `<option value="${k}" ${c.field === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>`).join('')}
  </select>`;
}

function _accMulti(p, items, selected, labelKey, numeric = true) {
  const sel = new Set((selected || []).map(String));
  return `<select class="acc-in acc-multi" multiple size="${Math.min(5, Math.max(2, items.length))}"
            onchange='accSet(${p},"value",[...this.selectedOptions].map(o=>${numeric ? '+o.value' : 'o.value'}),false)'>
    ${items.map(it => `<option value="${esc(String(it.id))}" ${sel.has(String(it.id)) ? 'selected' : ''}>${esc(it[labelKey] || it.name || it.label || it.id)}</option>`).join('')}
  </select>`;
}

function accLeafHtml(c, path) {
  const p = JSON.stringify(path);
  const f = ACC_FIELDS[c.field] || ACC_FIELDS.name;
  const st = _acc.state;
  let val = '';
  if (f.cmps) {
    val += `<select class="acc-in" onchange='accSet(${p},"cmp",this.value)'>
      ${f.cmps.map(k => `<option value="${k}" ${c.cmp === k ? 'selected' : ''}>${ACC_CMP[k]}</option>`).join('')}</select>`;
  }
  if (f.input === 'text') {
    val += `<input class="acc-in" style="flex:1;min-width:140px" value="${esc(c.value ?? '')}"
              placeholder="${c.cmp === 'glob' ? 'напр. *rabbit*, *bunny*' : 'текст'}" oninput='accSet(${p},"value",this.value,false)'>`;
  } else if (f.input === 'number') {
    val += `<input class="acc-in" type="number" min="0" style="width:110px" value="${esc(c.value ?? '')}" oninput='accSet(${p},"value",this.value===""?"":+this.value,false)'>`;
  } else if (f.input === 'select') {
    val += `<select class="acc-in" onchange='accSet(${p},"value",JSON.parse(this.value))'>
      ${f.opts.map(([v, l]) => `<option value='${JSON.stringify(v)}' ${String(c.value) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  } else if (f.input === 'tag') {
    val += `<input class="acc-in" style="width:150px" value="${esc(c.value ?? '')}" placeholder="напр. rabbit" oninput='accSet(${p},"value",this.value,false)'>
      <span class="acc-muted">у ≥</span>
      <input class="acc-in" type="number" min="1" max="100" style="width:70px" value="${esc(c.pct ?? 10)}" oninput='accSet(${p},"pct",+this.value||1,false)'>
      <span class="acc-muted">% робіт, категорія</span>
      <select class="acc-in" onchange='accSet(${p},"category",this.value,false)'>
        ${ACC_TAGCAT.map(([v, l]) => `<option value="${v}" ${(c.category || 'any') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  } else if (f.input === 'folders') {
    val += _accMulti(p, (st.folders || []).map(n => ({ id: n, name: n })), c.value, 'name', false);
  } else if (f.input === 'users') {
    val += _accMulti(p, (st.users || []).filter(u => u.role !== 'admin'), c.value, 'name');
  } else if (f.input === 'groups') {
    val += st.groups.length ? _accMulti(p, st.groups, c.value, 'name')
                            : `<span class="acc-muted">Груп ще немає — створи на вкладці «Групи».</span>`;
  } else if (f.input === 'keys') {
    val += _accMulti(p, st.keys || [], c.value, 'label');
  }
  return `
    <div class="acc-leaf">
      <label class="acc-not" title="Заперечення: умова навпаки"><input type="checkbox" ${c.not ? 'checked' : ''} onchange='accSet(${p},"not",this.checked)'> НЕ</label>
      ${_accFieldSelect(c, p)}
      ${val}
      <button class="btn btn-ghost btn-sm" style="margin-left:auto;color:var(--red)" onclick='accRemove(${p})' title="Прибрати умову">✕</button>
    </div>`;
}

function _accDefaults(field) {
  const f = ACC_FIELDS[field];
  const c = { field };
  if (f.cmps) c.cmp = f.cmps[0];
  if (f.input === 'select') c.value = f.opts[0][0];
  else if (['folders', 'users', 'groups', 'keys'].includes(f.input)) c.value = [];
  else if (f.input === 'number') c.value = field === 'newbie_days' || field === 'recent_days' ? 30 : 10;
  else if (f.input === 'tag') { c.value = ''; c.pct = 10; c.category = 'any'; }
  else c.value = '';
  return c;
}

function accChangeField(path, field) {
  const parent = _accNode(path.slice(0, -1));
  const old = parent.items[path[path.length - 1]];
  parent.items[path[path.length - 1]] = Object.assign(_accDefaults(field), { not: old.not });
  accRenderEditor();
}

function accSet(path, key, value, rerender = true) {
  _accNode(path)[key] = value;
  if (rerender) accRenderEditor(); else accPreviewSoon();
}

function accAdd(path, group) {
  const g = _accNode(path);
  g.items = g.items || [];
  g.items.push(group ? { op: 'or', items: [_accDefaults('tag')] } : _accDefaults('name'));
  accRenderEditor();
}

function accRemove(path) {
  const parent = _accNode(path.slice(0, -1));
  parent.items.splice(path[path.length - 1], 1);
  accRenderEditor();
}

function accPreviewSoon() {
  clearTimeout(_acc.previewTimer);
  _acc.previewTimer = setTimeout(accPreview, 350);
}

async function accPreview() {
  const box = _accEl('acc-preview');
  if (!box || !_acc.edit) return;
  box.innerHTML = `<span class="acc-muted">рахую…</span>`;
  try {
    const r = await fetch(`${API}/api/access/preview-rule`, { method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ cond: _acc.edit.cond }) }).then(x => x.json());
    if (r.error) throw new Error(r.error);
    const total = (_acc.state.folders || []).length;
    box.innerHTML = `<div><b>Підходить ${r.count} з ${total} тек</b>
        <span class="acc-muted">(умови «хто дивиться» тут вважаються виконаними)</span></div>
      <div class="acc-chips">${r.folders.map(n => `<span>${esc(n)}</span>`).join('')}${r.count > r.folders.length ? `<span>… ще ${r.count - r.folders.length}</span>` : ''}</div>`;
  } catch (e) {
    box.innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`;
  }
}

async function accSaveRule() {
  const e = _acc.edit;
  if (!e.name.trim()) e.name = accDescribe(e.cond).slice(0, 120) || 'Правило';
  const r = await fetch(`${API}/api/access/rules`, { method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(e) }).then(x => x.json()).catch(() => ({ error: 'Помилка мережі' }));
  if (r.error) { toast(r.error, 'err'); return; }
  toast('Правило збережено', 'ok');
  await accessReload();
  accessTab('rules');
}

// ── групи ─────────────────────────────────────────────────────────────

function accRenderGroups() {
  const st = _acc.state;
  const users = (st.users || []).filter(u => u.role !== 'admin');
  const card = g => `
    <div class="acc-rule" style="flex-direction:column;align-items:stretch" data-gid="${g.id || ''}">
      <div style="display:flex;gap:8px;align-items:center">
        <input class="acc-in acc-gname" style="flex:1" value="${esc(g.name || '')}" placeholder="Назва групи, напр. «Друзі-кролики»">
        <button class="btn btn-primary btn-sm" onclick="accSaveGroup(this)">💾</button>
        ${g.id ? `<button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="accDeleteGroup(${g.id})">🗑</button>` : ''}
      </div>
      <div class="acc-members">
        ${users.map(u => `<label><input type="checkbox" value="${u.id}" ${(g.members || []).includes(u.id) ? 'checked' : ''}>
          ${esc(u.name)}${u.role === 'moderator' ? ' <span class="acc-muted">(мод.)</span>' : ''}</label>`).join('') || '<span class="acc-muted">Користувачів ще немає.</span>'}
      </div>
    </div>`;
  _accEl('acc-body').innerHTML = `
    <div class="acc-muted" style="margin-bottom:10px">Група — це просто список людей. У правилі вибираєш «Хто дивиться → Група», і правило діє на всіх її учасників.</div>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${(st.groups || []).map(card).join('')}
      ${card({ id: null, name: '', members: [] })}
    </div>`;
}

async function accSaveGroup(btn) {
  const box = btn.closest('[data-gid]');
  const name = box.querySelector('.acc-gname').value.trim();
  if (!name) { toast('Назва групи порожня', 'err'); return; }
  const members = [...box.querySelectorAll('.acc-members input:checked')].map(i => +i.value);
  const r = await fetch(`${API}/api/access/groups`, { method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ id: box.dataset.gid ? +box.dataset.gid : null, name, members }) }).then(x => x.json());
  if (r.error) { toast(r.error, 'err'); return; }
  toast('Групу збережено', 'ok');
  await accessReload(); accRenderGroups();
}

async function accDeleteGroup(id) {
  if (!confirm('Видалити групу? Правила, що на неї посилаються, перестануть на когось діяти.')) return;
  await fetch(`${API}/api/access/groups/${id}`, { method: 'DELETE' });
  await accessReload(); accRenderGroups();
}

// ── очима користувача ─────────────────────────────────────────────────

function accRenderView() {
  const st = _acc.state;
  const users = (st.users || []).filter(u => u.role !== 'admin');
  _accEl('acc-body').innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap">
      <span class="acc-muted">Що бачить:</span>
      <select class="acc-in" id="acc-view-who" onchange="accLoadView()">
        <optgroup label="👤 Користувачі">${users.map(u => `<option value="u:${u.id}">${esc(u.name)}</option>`).join('')}</optgroup>
        <optgroup label="🔑 Ключі друзів">${(st.keys || []).map(k => `<option value="k:${k.id}">${esc(k.label || ('#' + k.id))}</option>`).join('')}</optgroup>
      </select>
      <label class="acc-not"><input type="checkbox" id="acc-view-only" onchange="accLoadView()"> лише видимі</label>
    </div>
    <div id="acc-view-list"></div>`;
  accLoadView();
}

async function accLoadView() {
  const who = _accEl('acc-view-who')?.value;
  const list = _accEl('acc-view-list');
  if (!who) { list.innerHTML = '<div class="acc-muted">Немає кого показати.</div>'; return; }
  list.innerHTML = `<div class="acc-muted">${t('common.loading')}</div>`;
  const [kind, id] = who.split(':');
  const r = await fetch(`${API}/api/access/view?${kind === 'u' ? 'user_id' : 'key_id'}=${id}`).then(x => x.json()).catch(() => ({ error: 'Помилка мережі' }));
  if (r.error) { list.innerHTML = `<div style="color:var(--red)">${esc(r.error)}</div>`; return; }
  const only = _accEl('acc-view-only')?.checked;
  const items = only ? r.items.filter(i => i.visible) : r.items;
  list.innerHTML = `<div style="margin-bottom:8px"><b>Видно ${r.visible} з ${r.total} тек</b></div>
    <div class="acc-view">${items.map(i => `
      <div class="${i.visible ? 'vis' : 'hid'}"><span>${i.visible ? '✓' : '✕'}</span><b>${esc(i.folder)}</b><span class="acc-muted">${esc(i.reason)}</span></div>`).join('')}</div>`;
}

// ── 🔑 на теці: ручні винятки (заміняє старе вікно «Кому видно цю папку») ──

async function showCatalogFolderAccessModal(folderName) {
  _catalogAccessFolder = folderName;
  const list = document.getElementById('catalog-access-list');
  const modal = document.getElementById('catalog-access-modal');
  list.innerHTML = `<div style="color:var(--muted);font-size:12px">${t('common.loading')}</div>`;
  modal.style.display = 'flex';
  const box = modal.firstElementChild;
  if (box) box.style.width = '460px';
  const hint = box?.querySelector('div[style*="11.5px"]');
  if (hint) hint.innerHTML = `Тека <b>${esc(folderName)}</b>. «За правилами» — як вирішують правила доступу; «Показати» / «Сховати» — виняток саме для цієї людини.
    <a href="#" onclick="event.preventDefault();document.getElementById('catalog-access-modal').style.display='none';accessOpen('rules')">🛡 Правила доступу</a>`;
  try {
    const r = await fetch(`${API}/api/catalog/folder-access?folder=${encodeURIComponent(folderName)}`).then(x => x.json());
    if (r.error) { list.innerHTML = `<div style="color:var(--red);font-size:12px">${esc(r.error)}</div>`; return; }
    list.innerHTML = (r.users || []).map(u => `
      <div class="acc-ovr">
        <span class="${u.visible ? 'vis' : 'hid'}" title="${esc(u.reason)}">${u.visible ? '👁' : '🚫'}</span>
        <div style="flex:1;min-width:0">
          <div>${esc(u.name)}${u.role === 'moderator' ? ' <span class="acc-muted">(мод.)</span>' : ''}</div>
          <div class="acc-muted" style="font-size:10.5px">${esc(u.reason)}</div>
        </div>
        <div class="acc-seg">
          ${['rules', 'show', 'hide'].map(m => `<button class="${u.mode === m ? 'on' : ''}" onclick="accSetOverride(${u.id},'${m}')">${{ rules: 'За правилами', show: 'Показати', hide: 'Сховати' }[m]}</button>`).join('')}
        </div>
      </div>`).join('') || `<div style="color:var(--muted);font-size:12px">Немає інших юзерів (окрім адмінів — вони завжди все бачать)</div>`;
  } catch {
    list.innerHTML = `<div style="color:var(--red);font-size:12px">${t('catalog.error')}</div>`;
  }
}

async function accSetOverride(userId, mode) {
  try {
    await fetch(`${API}/api/catalog/folder-access`, { method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ folder: _catalogAccessFolder, user_id: userId, mode }) });
    showCatalogFolderAccessModal(_catalogAccessFolder);
  } catch {
    toast('Помилка мережі', 'err');
  }
}
