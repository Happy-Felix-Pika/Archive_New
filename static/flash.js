// Flash-програвач (Ruffle) для обох інтерфейсів: playFlash(елемент, адреса_swf).
// В образі Docker Ruffle лежить поруч (/static/ruffle). У встановленні без Docker
// теки немає — береться з CDN, але саме ТА версія, з якою перевірено: «остання»
// одного дня змінила спосіб запуску, і флеш перестав грати.
(function () {
  const VER = '0.8.0';
  const FROM = ['/static/ruffle/ruffle.js',
    `https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@${VER}/ruffle.js`,
    `https://unpkg.com/@ruffle-rs/ruffle@${VER}/ruffle.js`];
  let ready = null;
  const add = src => new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => { s.remove(); bad(new Error(src)); };
    document.head.appendChild(s);
  });
  const load = () => ready = ready || (async () => {
    window.RufflePlayer = window.RufflePlayer || {};
    window.RufflePlayer.config = { autoplay: 'on', unmuteOverlay: 'visible', polyfills: false, ...(window.RufflePlayer.config || {}) };
    for (const src of FROM) {
      try { await add(src); if (window.RufflePlayer.newest && window.RufflePlayer.newest()) return; } catch (e) { /* наступне джерело */ }
    }
    ready = null;
    throw new Error('не вдалося завантажити програвач');
  })();

  window.playFlash = async function (box, url) {
    try {
      box.textContent = 'Завантаження…';
      await load();
      if (!box.isConnected) return;       // поки вантажилось, перейшли далі
      const player = window.RufflePlayer.newest().createPlayer();
      player.style.cssText = 'width:100%;height:100%;min-height:320px;display:block';
      box.textContent = '';
      box.appendChild(player);
      await (player.ruffle ? player.ruffle() : player).load({ url });   // до 0.8 — прямо в елемента
    } catch (e) {
      if (!box.isConnected) return;
      box.innerHTML = '<div style="padding:30px;text-align:center">🕹 <span></span> — <a download style="color:inherit;text-decoration:underline">завантажити файл</a></div>';
      box.querySelector('span').textContent = 'Flash не запустився: ' + (e.message || e);
      box.querySelector('a').href = url;
    }
  };
})();
