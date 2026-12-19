/* Блок конструктора від «Telegram»: підключення свого акаунта (для каналів в «Онлайн»). */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc, A = '/api/apps/telegram';
  RT.blocks['telegram-account'] = {
    label: 'Telegram-акаунт', icon: '✈', group: 'admin',
    props: [{ k: 'qr', label: 'Вхід через QR-код', type: 'bool', def: true }, { k: 'phone', label: 'Вхід за номером телефону', type: 'bool', def: true },
      { k: 'channels', label: 'Показувати канали (додати / налаштувати / видалити)', type: 'bool', def: true }],
    async render(el, p, ctx) {
      const draw = async () => {
        let s;
        try { s = await RT.api(A + '/account'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (s.connected) {
          el.innerHTML = `<div style="display:flex;gap:10px;align-items:center">✈ Підключено: <b>${esc(s.tg_name || s.phone || '')}</b>
            <button class="uirt-btn ghost" data-out style="margin-left:auto">Відключити</button></div>`;
          el.querySelector('[data-out]').onclick = async () => { if (confirm('Відключити Telegram-акаунт?')) { await RT.api(A + '/account', { method: 'DELETE' }).catch(x => alert(x.message)); draw(); } };
          if (p.channels !== false) { const box = document.createElement('div'); box.style.marginTop = '14px'; el.appendChild(box); channels(box, {}, ctx); }
          return;
        }
        el.innerHTML = `<b>✈ Telegram</b><div class="uirt-muted" style="font-size:.88em;margin-bottom:8px">Свої api_id і api_hash бери на my.telegram.org → API development tools.</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><input class="uirt-input" data-k="api_id" placeholder="api_id" style="width:140px">
          <input class="uirt-input" data-k="api_hash" placeholder="api_hash" style="flex:1;min-width:200px"></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${p.qr ? '<button class="uirt-btn" data-qr>Увійти через QR</button>' : ''}
          ${p.phone ? '<input class="uirt-input" data-k="phone" placeholder="+380…" style="width:170px"><button class="uirt-btn ghost" data-ph>Надіслати код</button>' : ''}</div>
          <div class="st" style="margin-top:10px"></div>`;
        const v = k => (el.querySelector(`[data-k=${k}]`) || {}).value?.trim() || '';
        const st = el.querySelector('.st');
        const qr = el.querySelector('[data-qr]');
        if (qr) qr.onclick = async () => {
          try { await RT.api(A + '/account/qr/start', { method: 'POST', body: { api_id: v('api_id'), api_hash: v('api_hash') } }); } catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
          for (let i = 0; i < 200; i++) {
            const q = await RT.api(A + '/account/qr/status').catch(() => ({}));
            if (q.state === 'done') { draw(); return; }
            if (q.error) { st.innerHTML = `<span class="uirt-err">${esc(q.error)}</span>`; return; }
            if (q.state === 'password') {
              const pw = prompt('Пароль двоетапної перевірки Telegram:');
              if (!pw) return;
              await RT.api(A + '/account/qr/password', { method: 'POST', body: { password: pw } }).catch(x => alert(x.message));
              draw(); return;
            }
            if (q.has_qr) st.innerHTML = `Відскануй у Telegram (Налаштування → Пристрої → Під’єднати):<br><img src="${A}/account/qr.png?t=${Date.now()}" style="width:220px;background:#fff;padding:8px;border-radius:8px;margin-top:6px">`;
            await new Promise(r => setTimeout(r, 3000));
          }
        };
        const ph = el.querySelector('[data-ph]');
        if (ph) ph.onclick = async () => {
          try { await RT.api(A + '/account/start', { method: 'POST', body: { api_id: v('api_id'), api_hash: v('api_hash'), phone: v('phone') } }); }
          catch (e) { st.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
          st.innerHTML = '<form style="display:flex;gap:6px;flex-wrap:wrap"><input class="uirt-input" data-c placeholder="Код з Telegram" style="width:160px"><input class="uirt-input" data-pw type="password" placeholder="Пароль 2FA (якщо є)" style="width:200px"><button class="uirt-btn">Увійти</button></form>';
          st.querySelector('form').onsubmit = async e => {
            e.preventDefault();
            try { await RT.api(A + '/account/verify', { method: 'POST', body: { code: st.querySelector('[data-c]').value, password: st.querySelector('[data-pw]').value || null } }); draw(); }
            catch (x) { st.insertAdjacentHTML('beforeend', `<div class="uirt-err">${esc(x.message)}</div>`); }
          };
        };
      };
      draw();
    },
  };

  // ── канали: додати / налаштувати / видалити / перевірити зараз ──
  function channels(el, p, ctx) {
    const box = el;
    let artists = [], list = [], canRun = false, edit = null;
    const artistBody = name => {
      name = (name || '').trim().replace(/^@/, '');
      if (!name) throw new Error('Впиши автора (наявного або нового)');
      const a = artists.find(x => x.artist_name.toLowerCase() === name.toLowerCase() || (x.folder_name || '').toLowerCase() === '@' + name.toLowerCase());
      return a ? { artist_id: a.id } : { artist_name: name };
    };
    const dt = s => s ? new Date(s).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'ще ні';
    const draw = () => {
      box.innerHTML = `<b>Канали</b>
        <form data-add class="uirt-card" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0 10px;padding:10px">
          <input class="uirt-input" name="ref" placeholder="@назва, t.me/назва або t.me/+запрошення" style="flex:2;min-width:220px" required>
          <input class="uirt-input" name="artist" list="tg-art-dl" placeholder="Автор в архіві (наявний або новий)" style="flex:1;min-width:200px" required>
          <datalist id="tg-art-dl">${artists.map(a => `<option value="${esc(a.artist_name)}">`).join('')}</datalist>
          <label style="font-size:.85em" title="Не шукати цього автора на e621 та Inkbunny — лише канал"><input type="checkbox" name="only"> тільки Telegram</label>
          <label style="font-size:.85em" title="Щоденна перевірка на нове"><input type="checkbox" name="auto" checked> автооновлення</label>
          <button class="uirt-btn">＋ Додати канал</button>
          <div class="st uirt-muted" style="flex-basis:100%;font-size:.82em">Закритий канал — посилання-запрошення; ти маєш бути в ньому. Нового автора буде створено з текою @ім’я.</div>
        </form>
        <div style="display:flex;flex-direction:column;gap:6px">${list.length ? list.map(c => `<div class="uirt-card" data-c="${c.id}" style="padding:9px 12px;${c.enabled ? '' : 'opacity:.55'}">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <div style="flex:1;min-width:200px"><b>${esc(c.title || c.channel_ref)}</b>
              <div class="uirt-muted" style="font-size:.8em">${c.username ? `<a href="https://t.me/${esc(c.username)}" target="_blank" rel="noopener">@${esc(c.username)}</a>` : '🔒 закритий'}
                → ${esc(c.artist_name)}${c.auto_update ? ' ⟳' : ''}${c.only_telegram ? ' · тільки Telegram' : ''}${!c.mine ? ' · чужий акаунт' : ''} · файлів: ${c.files} · перевірено: ${dt(c.last_checked_at)}${c.enabled ? '' : ' · вимкнено'}</div>
              ${c.last_error ? `<div class="uirt-err" style="font-size:.8em">${esc(c.last_error)}</div>` : ''}</div>
            ${canRun ? '<button class="uirt-btn ghost" data-run title="Скачати нове зараз">▶</button>' : ''}
            <button class="uirt-btn ghost" data-ed title="Налаштування">✎</button>
            <button class="uirt-btn ghost" data-del title="Відв’язати" style="color:#ff8080">🗑</button></div>
          ${edit === c.id ? `<form data-edf style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;border-top:1px solid var(--u-border);padding-top:10px">
            <input class="uirt-input" name="artist" list="tg-art-dl" value="${esc(c.artist_name)}" style="flex:1;min-width:200px" title="Автор в архіві">
            <label style="font-size:.85em"><input type="checkbox" name="enabled" ${c.enabled ? 'checked' : ''}> увімкнено</label>
            <label style="font-size:.85em"><input type="checkbox" name="only" ${c.only_telegram ? 'checked' : ''}> тільки Telegram</label>
            <label style="font-size:.85em"><input type="checkbox" name="auto" ${c.auto_update ? 'checked' : ''}> автооновлення</label>
            <label style="font-size:.85em" title="Наступна перевірка перегляне канал від першого повідомлення; уже скачане пропуститься"><input type="checkbox" name="rescan"> переглянути з початку</label>
            <button class="uirt-btn">Зберегти</button><button type="button" class="uirt-btn ghost" data-cancel>Скасувати</button></form>` : ''}
        </div>`).join('') : '<span class="uirt-muted">Каналів ще немає</span>'}</div>`;
      const fa = box.querySelector('[data-add]');
      fa.onsubmit = async e => {
        e.preventDefault();
        const st = fa.querySelector('.st'), b = fa.querySelector('button');
        b.disabled = true; st.className = 'st uirt-muted'; st.textContent = 'Шукаю канал…';
        try {
          const r = await RT.api(A + '/channels', { method: 'POST', body: { ref: fa.ref.value, ...artistBody(fa.artist.value), only_telegram: fa.only.checked, auto_update: fa.auto.checked } });
          RT.toast(`Канал «${r.channel.title}» → ${r.channel.artist_name}`);
          load();
        } catch (x) { st.className = 'st uirt-err'; st.textContent = x.message; b.disabled = false; }
      };
      box.querySelectorAll('[data-c]').forEach(row => {
        const id = +row.dataset.c, c = list.find(x => x.id === id);
        const on = (sel, fn) => { const x = row.querySelector(sel); if (x) x.onclick = fn; };
        on('[data-ed]', () => { edit = edit === id ? null : id; draw(); });
        on('[data-cancel]', () => { edit = null; draw(); });
        on('[data-del]', async () => {
          if (!confirm(`Відв’язати канал «${c.title || c.channel_ref}»? Уже скачані файли лишаються в автора.`)) return;
          try { await RT.api(`${A}/channels/${id}`, { method: 'DELETE' }); RT.toast('Канал відв’язано'); load(); } catch (x) { RT.toast(x.message, true); }
        });
        on('[data-run]', async () => {
          const artist = (c.folder_name || '').startsWith('@') ? c.folder_name.slice(1) : c.artist_name;
          try { await RT.api('/api/run', { method: 'POST', body: { artist } }); RT.toast(`Перевірка «${c.artist_name}» запущена`); } catch (x) { RT.toast(x.message, true); }
        });
        const fe = row.querySelector('[data-edf]');
        if (fe) fe.onsubmit = async e => {
          e.preventDefault();
          try {
            const body = { enabled: fe.enabled.checked, only_telegram: fe.only.checked, auto_update: fe.auto.checked, rescan: fe.rescan.checked };
            const ab = artistBody(fe.artist.value);
            if ((ab.artist_id && ab.artist_id !== c.artist_id) || ab.artist_name) Object.assign(body, ab);
            await RT.api(`${A}/channels/${id}`, { method: 'PATCH', body });
            RT.toast('Збережено'); edit = null; load();
          } catch (x) { RT.toast(x.message, true); }
        };
      });
    };
    const load = async () => {
      try {
        const [d, a] = await Promise.all([RT.api(A + '/channels'), RT.api(A + '/artists').catch(() => [])]);
        list = d.items || []; canRun = !!d.can_run; artists = Array.isArray(a) ? a : (a.items || []);
      } catch (e) { box.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
      draw();
    };
    load();
  }

  RT.blocks['telegram-channels'] = {
    label: 'Telegram-канали', icon: '📣', group: 'admin',
    desc: 'Канали, з яких архів качає арти: додати, змінити автора, вимкнути, відв’язати',
    props: [],
    async render(el, p, ctx) {
      let s = {};
      try { s = await RT.api(A + '/account'); } catch (e) { /* */ }
      if (!s.connected) { el.innerHTML = '<span class="uirt-muted">Спершу підключи Telegram-акаунт (блок «Telegram-акаунт»)</span>'; return; }
      channels(el, p, ctx);
    },
  };
})();
