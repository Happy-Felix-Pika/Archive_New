/* Блоки конструктора від застосунку «Пошук дублікатів»: черга «На перевірку»
 * (нові файли, схожі на наявні) і пари дублікатів усередині архіву.
 */
(function () {
  'use strict';
  const RT = window.UIRT, blocks = RT.blocks, esc = RT.esc;
  const MOD = ['moderator', 'admin'];
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.round((n || 0) / 1024) + ' КБ';
  const noAccess = (el, ctx) => {
    if (MOD.includes(ctx.role)) return false;
    el.innerHTML = '<span class="uirt-muted">Лише для модераторів і адміна</span>';
    return true;
  };

  // спільна картка «два файли поруч»
  // повнорозмірна картинка (як у стандартному) — мініатюри на великому полі виходили мильні;
  // відео — з плеєром. Клік — на весь екран, ← → перемикають між A і B.
  const VID = /\.(mp4|webm|mov|m4v|mkv)$/i;
  function pairHtml(a, b, p) {
    const H = +p.thumb || 340, full = p.quality !== 'thumb';
    const side = (x, tag, i) => {
      const src = full && x.full ? x.full : (x.thumb || x.full);
      const vid = x.full && VID.test(x.name || x.full || '');
      const media = vid && x.full
        ? `<video controls preload="metadata" src="${esc(x.full)}" style="max-width:100%;max-height:${H}px;display:block;margin:auto"></video>`
        : src ? `<img loading="lazy" src="${esc(src)}" ${x.thumb && src !== x.thumb ? `data-fb="${esc(x.thumb)}"` : ''} alt="" style="max-width:100%;max-height:${H}px;object-fit:contain;display:block;margin:auto;cursor:zoom-in">` : '<span class="uirt-muted">немає прев’ю</span>';
      return `<div style="flex:1;min-width:0">
      <div class="uirt-muted" style="font-size:.8em;margin-bottom:4px">${tag}</div>
      <div data-view="${i}" style="height:${H}px;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);border-radius:calc(var(--u-radius)*.7);overflow:hidden">${media}</div>
      ${p.info ? `<div style="font-size:.82em;margin-top:4px;overflow-wrap:anywhere">${esc(x.name || '')}<br><span class="uirt-muted">${esc(x.meta || '')}</span></div>` : ''}
    </div>`;
    };
    return `<div style="display:flex;gap:12px">${side(a, a.tag, 0)}${side(b, b.tag, 1)}</div>`;
  }
  const viewItem = v => !v ? null : v.startsWith('g:') ? { gallery: v.slice(2) } : v.startsWith('u:') ? { url: v.slice(2) } : { path: v };
  function bindViews(card, a, b) {
    const items = [viewItem(a.view), viewItem(b.view)];
    card.querySelectorAll('img[data-fb]').forEach(im => im.onerror = () => { im.onerror = null; im.src = im.dataset.fb; });
    card.querySelectorAll('[data-view]').forEach(t => t.onclick = e => {
      if (e.target.tagName === 'VIDEO') return;   // у відео — свій плеєр
      const i = +t.dataset.view;
      const list = items.filter(Boolean);
      if (!items[i]) return;
      RT.viewer.open(list, list.indexOf(items[i]));
    });
  }
  async function act(btn, fn) {
    const card = btn.closest('[data-card]');
    card.querySelectorAll('button').forEach(b => b.disabled = true);
    const old = btn.textContent;
    btn.textContent = '⏳ ' + old;
    try { await fn(); card.style.transition = 'opacity .25s'; card.style.opacity = '0'; setTimeout(() => card.remove(), 250); return true; }
    catch (e) {
      card.querySelectorAll('button').forEach(b => b.disabled = false);
      btn.textContent = old;
      card.insertAdjacentHTML('beforeend', `<div class="uirt-err">${esc(e.message)}</div>`);
      return false;
    }
  }

  blocks['pending-files'] = {
    label: 'Файли на перевірку', icon: '⏳', group: 'data',
    props: [
      { k: 'pageSize', label: 'Карток за раз', type: 'number', def: 20 },
      { k: 'thumb', label: 'Висота картинок, px', type: 'number', def: 340 },
      { k: 'quality', label: 'Якість картинок', type: 'select', options: [['full', 'Повний розмір (чітко)'], ['thumb', 'Мініатюри (швидше)']], def: 'full' },
      { k: 'info', label: 'Назви й розміри файлів', type: 'bool', def: true },
      { k: 'btnApprove', label: 'Кнопка «Зберегти новий»', type: 'bool', def: true },
      { k: 'btnReplace', label: 'Кнопка «Замінити старий»', type: 'bool', def: true },
      { k: 'btnReject', label: 'Кнопка «Відхилити»', type: 'bool', def: true },
      { k: 'bulk', label: 'Кнопки «Зберегти всі» / «Відхилити всі»', type: 'bool', def: true },
      { k: 'empty', label: 'Текст, коли черга порожня', type: 'text', def: 'Все чисто — нічого перевіряти' },
    ],
    async render(el, p, ctx) {
      if (noAccess(el, ctx)) return;
      el.innerHTML = `<div class="uirt-row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
          <b class="cnt">…</b>
          ${p.bulk ? '<button class="uirt-btn" data-all="approve">✓ Зберегти всі</button><button class="uirt-btn ghost" data-all="reject">✕ Відхилити всі</button>' : ''}
          <button class="uirt-btn ghost" data-reload title="Оновити">⟳</button></div>
        <div class="list" style="display:flex;flex-direction:column;gap:12px"></div><div class="uirt-more"></div>`;
      const list = el.querySelector('.list'), more = el.querySelector('.uirt-more'), cnt = el.querySelector('.cnt');
      let offset = 0, total = 0;
      const page = async (reset) => {
        if (reset) { offset = 0; list.innerHTML = ''; }
        more.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        let r;
        try { r = await RT.api(`/api/pending?limit=${Math.max(1, +p.pageSize || 20)}&offset=${offset}`); }
        catch (e) { more.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        total = r.total || 0;
        cnt.textContent = total ? `${total} на перевірку` : '';
        el.querySelectorAll('[data-all]').forEach(x => x.style.display = total ? '' : 'none');
        offset += r.items.length;
        if (!total) { more.innerHTML = `<div class="uirt-muted" style="padding:30px;text-align:center">✓ ${esc(p.empty)}</div>`; return; }
        for (const it of r.items) list.appendChild(card(it));
        more.innerHTML = offset < total ? `<button class="uirt-btn ghost">Ще (${total - offset})</button>` : '';
        const b = more.querySelector('button');
        if (b) b.onclick = () => page(false);
      };
      const card = it => {
        const c = document.createElement('div');
        c.className = 'uirt-card';
        c.dataset.card = it.id;
        const pool = it.subfolder || it.pool_name;
        c.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;font-size:.9em">
            <b>@${esc(it.artist_name)}</b>${pool ? `<span class="uirt-chip">📚 ${esc(pool)}${it.page_num ? ' · стор. ' + it.page_num : ''}</span>` : ''}
            <span class="uirt-muted">відмінність ${esc(it.hamming_distance)}</span>
            ${it.post_url ? `<a href="${esc(it.post_url)}" target="_blank" rel="noopener">↗ ${esc(it.source || 'пост')}</a>` : ''}</div>
          <div class="pair uirt-muted">Завантаження…</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            ${p.btnApprove ? '<button class="uirt-btn" data-a="approve">✓ Зберегти новий</button>' : ''}
            ${p.btnReplace ? '<button class="uirt-btn ghost" data-a="replace">⇄ Замінити старий</button>' : ''}
            ${p.btnReject ? '<button class="uirt-btn ghost" data-a="reject">✕ Відхилити (дублікат)</button>' : ''}</div>`;
        Promise.all(['new', 'matched'].map(w => RT.api(`/api/pending/${it.id}/preview/${w}`).catch(e => ({ error: e.message }))))
          .then(([n, m]) => {
            const A1 = { tag: 'Новий', thumb: n.thumb_url, full: n.url, view: n.url ? 'u:' + n.url : '', name: n.filename || it.filename, meta: n.error || kb(n.file_size) };
            const B1 = { tag: 'Уже в архіві', thumb: m.thumb_url, full: m.url, view: m.url ? 'u:' + m.url : '', name: m.filename || it.matched_filename, meta: m.error || ((m.folder ? m.folder + ' · ' : '') + kb(m.file_size)) };
            c.querySelector('.pair').outerHTML = pairHtml(A1, B1, p);
            bindViews(c, A1, B1);
          });
        c.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b, () =>
          RT.api(`/api/pending/${it.id}/${b.dataset.a}`, { method: 'POST' }).catch(e => { if (/not found|404/.test(e.message)) return; throw e; }))
          .then(ok => { if (ok) { total--; cnt.textContent = total > 0 ? `${total} на перевірку` : ''; } }));
        return c;
      };
      el.querySelector('[data-reload]').onclick = () => page(true);
      el.querySelectorAll('[data-all]').forEach(b => b.onclick = async () => {
        const ap = b.dataset.all === 'approve';
        if (!confirm(ap ? `Зберегти всі ${total} файлів як нові?` : `Відхилити всі ${total} файлів як дублікати? Їх буде видалено.`)) return;
        b.disabled = true; b.textContent = '⏳ ' + b.textContent;
        try {
          const r = await RT.api(ap ? '/api/pending/approve-all' : '/api/pending/reject-all', { method: 'POST' });
          if (r.job_id) {
            for (let i = 0; i < 1200; i++) {
              await new Promise(res => setTimeout(res, 1500));
              const jobs = await RT.api('/api/jobs?limit=10').catch(() => []);
              const j = (Array.isArray(jobs) ? jobs : []).find(x => x.id === r.job_id);
              if (j) cnt.textContent = j.message || (j.progress + '%');
              if (j && ['done', 'failed', 'cancelled', 'error'].includes(j.status)) break;
            }
          }
        } catch (e) { alert(e.message); }
        page(true);
      });
      page(true);
    },
  };

  blocks['dup-pairs'] = {
    label: 'Дублікати в архіві', icon: '🔍', group: 'data',
    props: [
      { k: 'pageSize', label: 'Пар за раз', type: 'number', def: 20 },
      { k: 'thumb', label: 'Висота картинок, px', type: 'number', def: 340 },
      { k: 'quality', label: 'Якість картинок', type: 'select', options: [['full', 'Повний розмір (чітко)'], ['thumb', 'Мініатюри (швидше)']], def: 'full' },
      { k: 'info', label: 'Назви, розміри, джерела', type: 'bool', def: true },
      { k: 'btnKeep', label: 'Кнопки «Лишити A / Лишити B»', type: 'bool', def: true },
      { k: 'btnDismiss', label: 'Кнопка «Не дублікат»', type: 'bool', def: true },
      { k: 'followArtist', label: 'Лише вибраного автора (з блоку «Автори»)', type: 'bool', def: false },
      { k: 'empty', label: 'Текст, коли пар немає', type: 'text', def: 'Дублікатів не знайдено' },
    ],
    async render(el, p, ctx) {
      if (noAccess(el, ctx)) return;
      el.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><b class="cnt">…</b>
        <button class="uirt-btn ghost" data-reload title="Оновити">⟳</button></div>
        <div class="list" style="display:flex;flex-direction:column;gap:12px"></div><div class="uirt-more"></div>`;
      const list = el.querySelector('.list'), more = el.querySelector('.uirt-more'), cnt = el.querySelector('.cnt');
      let rows = [], shown = 0;
      const load = async () => {
        list.innerHTML = ''; shown = 0;
        more.innerHTML = '<span class="uirt-muted">Завантаження…</span>';
        try {
          const f = RT.state.filter || {};
          rows = p.followArtist && f.artist_id ? await RT.api(`/api/artists/${f.artist_id}/duplicate-scan`) : await RT.api('/api/duplicate-scan');
          rows = Array.isArray(rows) ? rows : (rows.items || []);
        } catch (e) { more.innerHTML = `<span class="uirt-err">${esc(e.message)}</span>`; return; }
        cnt.textContent = rows.length ? `${rows.length} пар` : '';
        if (!rows.length) { more.innerHTML = `<div class="uirt-muted" style="padding:30px;text-align:center">✓ ${esc(p.empty)}</div>`; return; }
        next();
      };
      const meta = (r, s) => [r['width_' + s] && `${r['width_' + s]}×${r['height_' + s]}`, kb(r['size_' + s]), r['source_' + s], r['subfolder_' + s] && '📚 ' + r['subfolder_' + s]].filter(Boolean).join(' · ');
      const next = () => {
        const part = rows.slice(shown, shown + Math.max(1, +p.pageSize || 20));
        part.forEach(r => {
          const c = document.createElement('div');
          c.className = 'uirt-card'; c.dataset.card = r.id;
          c.innerHTML = `<div style="font-size:.9em;margin-bottom:8px">${r.artist_name ? `<b>@${esc(r.artist_name)}</b> · ` : ''}<span class="uirt-muted">відмінність ${esc(r.hamming_distance)}</span></div>` +
            pairHtml(r._A = { tag: 'A', thumb: '/api/gallery/thumb/' + r.download_id_a, full: '/api/gallery/stream/' + r.download_id_a, view: 'g:' + r.download_id_a, name: r.filename_a, meta: meta(r, 'a') },
                     r._B = { tag: 'B', thumb: '/api/gallery/thumb/' + r.download_id_b, full: '/api/gallery/stream/' + r.download_id_b, view: 'g:' + r.download_id_b, name: r.filename_b, meta: meta(r, 'b') }, p) +
            `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
              ${p.btnKeep ? '<button class="uirt-btn" data-a="delete_b">Лишити A</button><button class="uirt-btn" data-a="delete_a">Лишити B</button>' : ''}
              ${p.btnDismiss ? '<button class="uirt-btn ghost" data-a="dismiss">Не дублікат</button>' : ''}</div>`;
          bindViews(c, r._A, r._B);
          c.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b, async () => {
            const res = await RT.api(`/api/duplicate-scan/${r.id}/resolve`, { method: 'POST', body: { action: b.dataset.a } });
            // файл пішов у кошик — разом з ним зникають і інші пари з ним
            if (res && res.removed_file_id) list.querySelectorAll('[data-card]').forEach(x => {
              const o = rows.find(y => String(y.id) === x.dataset.card);
              if (o && o !== r && (o.download_id_a === res.removed_file_id || o.download_id_b === res.removed_file_id)) x.remove();
            });
          }));
          list.appendChild(c);
        });
        shown += part.length;
        more.innerHTML = shown < rows.length ? `<button class="uirt-btn ghost">Ще (${rows.length - shown})</button>` : '';
        const b = more.querySelector('button');
        if (b) b.onclick = next;
      };
      el.querySelector('[data-reload]').onclick = load;
      if (p.followArtist) ctx.on('filter', load);
      load();
    },
  };

  // ── дії для кнопок ──
  const A = RT.actions, M = ['moderator', 'admin'];
  A['pending.approveAll'] = { label: 'Зберегти всі файли з черги «На перевірку»', icon: '✓', roles: M, params: [],
    async run() { const r = await RT.api('/api/pending/approve-all', { method: 'POST' }); return r.total ? `✓ Зберігаю ${r.total} — хід у «Фонових задачах»` : 'Черга порожня'; } };
  A['pending.rejectAll'] = { label: 'Відхилити всі файли з черги', icon: '✕', roles: M, params: [],
    async run() { const r = await RT.api('/api/pending/reject-all', { method: 'POST' }); return `✓ Відхилено: ${r.deleted || 0}`; } };
  A['pending.rejectNear'] = { label: 'Відхилити майже однакові', icon: '≈', roles: M,
    params: [{ k: 'max', label: 'Відмінність до (0–20; «?» — спитати)', type: 'number', def: 2 }],
    async run(a) {
      const max = parseInt(a.max) || 0;
      const dry = await RT.api('/api/pending/reject-below', { method: 'POST', body: { max_distance: max, dry_run: true } });
      const n = dry.count ?? dry.would_reject ?? dry.total ?? 0;
      if (!n) return 'Таких немає';
      if (!confirm(`Відхилити ${n} файлів з відмінністю до ${max}?`)) return;
      const r = await RT.api('/api/pending/reject-below', { method: 'POST', body: { max_distance: max } });
      return `✓ Відхилено: ${r.deleted ?? n}`;
    } };
  A['dup.scanAll'] = { label: 'Шукати дублікати по всьому архіву', icon: '🔍', roles: M,
    params: [{ k: 'threshold', label: 'Поріг схожості (0–20)', type: 'number', def: 8 }],
    async run(a) { await RT.api('/api/duplicate-scan/global', { method: 'POST', body: { threshold: parseInt(a.threshold) || 8 } }); return '🔍 Пошук запущено — хід у «Фонових задачах»'; } };
  A['dup.autoResolve'] = { label: 'Автоматично прибрати очевидні дублікати', icon: '⚡', roles: M,
    params: [{ k: 'max', label: 'Відмінність до (0–20)', type: 'number', def: 2 }, { k: 'dry', label: 'Лише показати, скільки', type: 'bool' }],
    async run(a) {
      const r = await RT.api('/api/duplicate-scan/auto-resolve', { method: 'POST', body: { max_distance: parseInt(a.max) || 0, dry_run: !!a.dry } });
      return r.job_id ? '⚡ Запущено — хід у «Фонових задачах»' : ('✓ ' + (r.message || JSON.stringify(r)));
    } };
  A['dup.clear'] = { label: 'Очистити список дублікатів', icon: '🧹', roles: M, params: [],
    async run() { await RT.api('/api/duplicate-scan/clear-all', { method: 'POST' }); return '✓ Список очищено'; } };
})();
