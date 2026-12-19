/* Блоки конструктора від застосунку «Чат»: розмови, листування, нотатки,
 * лічильник непрочитаних.
 */
(function () {
  'use strict';
  const RT = window.UIRT, blocks = RT.blocks, esc = RT.esc;
  const IMG = /^(jpe?g|png|gif|webp|bmp|avif)$/i, VID = /^(mp4|webm|mov|m4v)$/i, AUD = /^(mp3|ogg|wav|flac|m4a)$/i;

  function attHtml(a) {
    if (!a || !a.url) return '';
    const ext = (a.ext || '').toLowerCase();
    if (IMG.test(ext)) return `<img src="${esc(a.url)}" loading="lazy" data-zoom="${esc(a.url)}" style="display:block;max-width:260px;max-height:260px;border-radius:6px;margin-top:4px;cursor:zoom-in">`;
    if (VID.test(ext)) return `<video src="${esc(a.url)}" controls preload="metadata" style="display:block;max-width:300px;border-radius:6px;margin-top:4px"></video>`;
    if (AUD.test(ext)) return `<audio src="${esc(a.url)}" controls preload="none" style="display:block;margin-top:4px"></audio>`;
    return `<a href="${esc(a.url)}" target="_blank" rel="noopener" style="color:inherit">📎 ${esc(a.name || 'файл')}</a>`;
  }
  const when = s => { try { return new Date(s).toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  const peerQs = c => new URLSearchParams(Object.fromEntries(['peer_local_user_id', 'peer_identity', 'peer_url']
    .filter(k => c[k] != null && c[k] !== '').map(k => [k, c[k]])));

  async function uploadFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const r = await fetch('/api/chat/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d.upload_id;
  }

  blocks.chat = {
    label: 'Чат', icon: '💬', group: 'data',
    props: [
      { k: 'height', label: 'Висота, px', type: 'number', def: 600 },
      { k: 'list', label: 'Список розмов ліворуч', type: 'bool', def: true },
      { k: 'notes', label: 'Розмова «📝 Нотатки»', type: 'bool', def: true },
      { k: 'newChat', label: 'Кнопка «Нове повідомлення»', type: 'bool', def: true },
      { k: 'files', label: 'Надсилати файли', type: 'bool', def: true },
      { k: 'poll', label: 'Перевіряти нові, сек', type: 'number', def: 5 },
      { k: 'manage', label: 'Кнопки «видалити розмову» і «блокувати»', type: 'bool', def: true },
      { k: 'mine', label: 'Колір моїх повідомлень (порожньо — акцент)', type: 'text' },
      { k: 'placeholder', label: 'Підказка в полі вводу', type: 'text', def: 'Повідомлення…' },
    ],
    render(el, p, ctx) {
      const h = +p.height || 600;
      el.innerHTML = `<div style="display:flex;gap:10px;height:${h}px;min-height:0">
        ${p.list ? `<div class="cl" style="width:260px;flex-shrink:0;display:flex;flex-direction:column;gap:6px;overflow:auto"></div>` : ''}
        <div class="th uirt-card" style="flex:1;display:flex;flex-direction:column;min-width:0;padding:0;overflow:hidden">
          <div style="display:flex;align-items:center;border-bottom:1px solid var(--u-border)"><div class="hd" style="padding:10px 14px;font-weight:600;flex:1">Обери розмову</div>
            <span class="ops" style="display:none;gap:6px;padding-right:10px">${p.manage ? '<button class="uirt-btn ghost" data-blk title="Блокувати / розблокувати цей архів">⛔</button><button class="uirt-btn ghost" data-delc title="Видалити розмову">🗑</button>' : ''}</span></div>
          <div class="ms" style="flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:6px"></div>
          <form class="fm" style="display:none;gap:6px;padding:10px;border-top:1px solid var(--u-border)">
            ${p.files ? '<label class="uirt-btn ghost" title="Файл" style="cursor:pointer">📎<input type="file" hidden></label>' : ''}
            <input class="uirt-input" placeholder="${esc(p.placeholder)}"><button class="uirt-btn">➤</button></form>
          <div class="fn uirt-muted" style="font-size:.8em;padding:0 12px 6px"></div>
        </div></div>`;
      const cl = el.querySelector('.cl'), ms = el.querySelector('.ms'), hd = el.querySelector('.hd'), fm = el.querySelector('.fm'), fn = el.querySelector('.fn');
      const inp = fm.querySelector('input:not([type=file])'), fileInp = fm.querySelector('input[type=file]');
      const mine = p.mine || 'var(--u-accent)';
      let cur = null, sig = '', timer = null, file = null;

      const drawMsgs = (rows, notes) => {
        const s = rows.length + ':' + (rows.at(-1) || {}).id + ':' + rows.filter(m => m.read_at).length;
        if (s === sig) return;
        sig = s;
        const stick = ms.scrollHeight - ms.scrollTop - ms.clientHeight < 80;
        ms.innerHTML = rows.length ? rows.map(m => {
          const out = notes || m.direction === 'out';
          return `<div style="align-self:${out ? 'flex-end' : 'flex-start'};max-width:75%;background:${out ? mine : 'var(--u-border)'};color:${out ? '#fff' : 'var(--u-text)'};border-radius:10px;padding:8px 12px">
            ${m.body ? `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.body)}</span>` : ''}${attHtml(m.attachment)}
            <div style="font-size:.72em;opacity:.7;margin-top:2px;text-align:right">${when(m.created_at)}${!notes && out ? (m.read_at ? ' ✓✓' : ' ✓') : ''}${notes && m.peer_label ? ' · ' + esc(m.peer_label) : ''}</div></div>`;
        }).join('') : '<div class="uirt-muted" style="margin:auto">Повідомлень ще немає</div>';
        ms.querySelectorAll('[data-zoom]').forEach(i => i.onclick = () => RT.viewer.open([{ url: i.dataset.zoom }]));
        if (stick) ms.scrollTop = ms.scrollHeight;
      };
      const loadThread = async () => {
        if (!cur) return;
        try {
          if (cur.notes) drawMsgs(await RT.api('/api/chat/notes'), true);
          else drawMsgs(await RT.api('/api/chat/messages?' + peerQs(cur)), false);
        } catch (e) { ms.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; }
      };
      const ops = el.querySelector('.ops');
      const open = c => {
        cur = c; sig = '';
        ops.style.display = c.notes ? 'none' : 'flex';
        const blk = ops.querySelector('[data-blk]');
        if (blk) blk.style.display = c.peer_url ? '' : 'none';
        hd.textContent = c.notes ? '📝 Нотатки' : (c.peer_label || c.peer_url || 'Розмова');
        fm.style.display = 'flex';
        ms.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        loadThread().then(() => { ms.scrollTop = ms.scrollHeight; loadList(); });
        inp.focus();
      };
      const loadList = async () => {
        if (!cl) return;
        let rows = [];
        try { rows = await RT.api('/api/chat/conversations'); } catch (e) { cl.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        const key = c => [c.peer_local_user_id, c.peer_identity, c.peer_url].join('|');
        cl.innerHTML = (p.newChat ? '<button class="uirt-btn" data-new>✎ Нове повідомлення</button>' : '') +
          (p.notes ? `<div class="uirt-card" data-notes style="cursor:pointer;padding:9px 12px;${cur && cur.notes ? 'border-color:var(--u-accent)' : ''}"><b>📝 Нотатки</b><div class="uirt-muted" style="font-size:.8em">лише для тебе</div></div>` : '') +
          rows.map((c, i) => `<div class="uirt-card" data-i="${i}" style="cursor:pointer;padding:9px 12px;${cur && !cur.notes && key(cur) === key(c) ? 'border-color:var(--u-accent)' : ''}">
            <div style="display:flex;justify-content:space-between;gap:6px"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.peer_label || c.peer_url)}</b>
            ${c.unread ? `<span class="uirt-chip on" style="padding:0 8px">${c.unread}</span>` : ''}</div>
            <div class="uirt-muted" style="font-size:.82em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.last_body || '')}</div></div>`).join('') +
          (!rows.length ? '<div class="uirt-muted" style="font-size:.9em">Розмов ще немає</div>' : '');
        cl.querySelectorAll('[data-i]').forEach(x => x.onclick = () => open(rows[+x.dataset.i]));
        const n = cl.querySelector('[data-notes]');
        if (n) n.onclick = () => open({ notes: true });
        const nb = cl.querySelector('[data-new]');
        if (nb) nb.onclick = newChat;
      };
      const newChat = async () => {
        let users = [];
        try { users = (await RT.api('/api/users/list')).filter(u => u.id !== (ctx.user || {}).user_id); } catch (e) { /* лише за адресою */ }
        cur = null;
        hd.innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">Кому:
          <select class="uirt-input" data-u style="width:auto"><option value="">— користувач цього архіву —</option>
          ${users.map(u => `<option value="${u.id}" data-l="${esc(u.display_name || u.email)}">${esc(u.display_name || u.email)}</option>`).join('')}</select>
          <span class="uirt-muted">або</span><input class="uirt-input" data-url placeholder="https://адреса-архіву#логін" style="width:260px"></div>`;
        ms.innerHTML = '<div class="uirt-muted" style="margin:auto">Обери, кому написати, і надішли перше повідомлення</div>';
        fm.style.display = 'flex';
        const pick = () => {
          const sel = hd.querySelector('[data-u]'), url = hd.querySelector('[data-url]').value.trim();
          if (sel.value) cur = { peer_local_user_id: sel.value, peer_label: sel.selectedOptions[0].dataset.l, fresh: true };
          else if (url) cur = { peer_url: url, peer_label: url, fresh: true };
          else cur = null;
        };
        hd.querySelector('[data-u]').onchange = pick;
        hd.querySelector('[data-url]').oninput = pick;
      };
      if (fileInp) fileInp.onchange = () => { file = fileInp.files[0] || null; fn.textContent = file ? '📎 ' + file.name + ' (натисни ➤)' : ''; };
      fm.onsubmit = async e => {
        e.preventDefault();
        if (!cur) { fn.textContent = 'Спершу обери, кому написати'; return; }
        const text = inp.value.trim();
        if (!text && !file) return;
        const btn = fm.querySelector('button');
        btn.disabled = true;
        try {
          const body = { body: text };
          if (file) body.upload_id = await uploadFile(file);
          if (cur.notes) await RT.api('/api/chat/notes', { method: 'POST', body });
          else {
            ['peer_local_user_id', 'peer_identity', 'peer_url'].forEach(k => { if (cur[k]) body[k] = cur[k]; });
            const r = await RT.api('/api/chat/send', { method: 'POST', body });
            if (r.peer_url) cur.peer_url = r.peer_url;
            if (r.peer_identity) cur.peer_identity = r.peer_identity;
            if (r.warning) fn.textContent = '⚠ ' + r.warning;
            if (cur.fresh) { cur.fresh = false; open(cur); }
          }
          inp.value = ''; file = null; if (fileInp) fileInp.value = '';
          if (!fn.textContent.startsWith('⚠')) fn.textContent = '';
          sig = '';
          await loadThread();
          ms.scrollTop = ms.scrollHeight;
          loadList();
        } catch (x) { fn.textContent = x.message; }
        btn.disabled = false;
        inp.focus();
      };
      const delc = el.querySelector('[data-delc]');
      if (delc) delc.onclick = async () => {
        if (!cur || cur.notes || !confirm('Видалити всю розмову? Лише в тебе — у співрозмовника лишиться.')) return;
        try { await RT.api('/api/chat/conversation?' + peerQs(cur), { method: 'DELETE' }); cur = null; ms.innerHTML = ''; hd.textContent = 'Обери розмову'; fm.style.display = 'none'; ops.style.display = 'none'; loadList(); }
        catch (e) { RT.toast(e.message, true); }
      };
      const blk = el.querySelector('[data-blk]');
      if (blk) blk.onclick = async () => {
        if (!cur || !cur.peer_url) return;
        const block = !cur.blocked;
        if (block && !confirm('Заблокувати повідомлення з цього архіву?')) return;
        try { await RT.api('/api/chat/block', { method: 'POST', body: { peer_url: cur.peer_url, block } }); cur.blocked = block; RT.toast(block ? '⛔ Заблоковано' : '✓ Розблоковано'); loadList(); }
        catch (e) { RT.toast(e.message, true); }
      };
      loadList();
      if (!p.list && p.notes) open({ notes: true });
      if (!ctx.editing && +p.poll > 0) timer = setInterval(() => { loadThread(); loadList(); }, Math.max(2, +p.poll) * 1000);
      return () => clearInterval(timer);
    },
  };

  blocks['chat-unread'] = {
    label: 'Непрочитані в чаті', icon: '🔔', group: 'elem',
    props: [
      { k: 'label', label: 'Напис', type: 'text', def: '💬 Чат' },
      { k: 'target', label: 'Клік — відкрити сторінку (id)', type: 'text' },
      { k: 'hideZero', label: 'Ховати, коли непрочитаних немає', type: 'bool', def: false },
      { k: 'poll', label: 'Оновлювати, сек', type: 'number', def: 20 },
    ],
    render(el, p, ctx) {
      const draw = async () => {
        let n = 0;
        try { n = (await RT.api('/api/chat/unread-count')).count || 0; } catch (e) { /* */ }
        el.innerHTML = n || !p.hideZero || ctx.editing
          ? `<button class="uirt-btn ${n ? '' : 'ghost'}">${esc(p.label)}${n ? ` <span class="uirt-chip" style="padding:0 7px;background:#fff;color:var(--u-accent)">${n}</span>` : ''}</button>` : '';
        const b = el.querySelector('button');
        if (b && p.target) b.onclick = () => ctx.go(p.target);
      };
      draw();
      const t = !ctx.editing && +p.poll > 0 ? setInterval(draw, Math.max(5, +p.poll) * 1000) : null;
      return () => clearInterval(t);
    },
  };
})();
