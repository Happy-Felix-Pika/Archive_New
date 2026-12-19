/* Блок конструктора від «Telegram»: підключення свого акаунта (для каналів в «Онлайн»). */
(function () {
  'use strict';
  const RT = window.UIRT, esc = RT.esc, A = '/api/apps/telegram';
  RT.blocks['telegram-account'] = {
    label: 'Telegram-акаунт', icon: '✈', group: 'admin',
    props: [{ k: 'qr', label: 'Вхід через QR-код', type: 'bool', def: true }, { k: 'phone', label: 'Вхід за номером телефону', type: 'bool', def: true }],
    async render(el, p, ctx) {
      const draw = async () => {
        let s;
        try { s = await RT.api(A + '/account'); } catch (e) { el.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        if (s.connected) {
          el.innerHTML = `<div style="display:flex;gap:10px;align-items:center">✈ Підключено: <b>${esc(s.tg_name || s.phone || '')}</b>
            <button class="uirt-btn ghost" data-out style="margin-left:auto">Відключити</button></div>`;
          el.querySelector('[data-out]').onclick = async () => { if (confirm('Відключити Telegram-акаунт?')) { await RT.api(A + '/account', { method: 'DELETE' }).catch(x => alert(x.message)); draw(); } };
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
})();
