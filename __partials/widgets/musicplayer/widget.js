/* Mount the original engine once; both native and HUD views remain functional. */
(() => {
  'use strict';
  const site = new URL('../../../', document.currentScript.src);
  const fallbackURL = new URL('__partials/widgets/musicplayer/player.js',site).href;
  const engineURL = new URL('music/script.js', site).href;
  window.ZZXWidgetsCore.onMount('musicplayer', async root => {
    const player = root.querySelector('[data-mp-hud]');
    const status = root.querySelector('[data-mp-boot], [data-mp-status]');
    if (!player || player.dataset.adapterMounted) return;
    const page = root.querySelector('[data-mp-page]');
    const native = document.querySelector('.page-music [data-mp]:not([data-mp-hud]), .zzx-music [data-mp]:not([data-mp-hud])');
    if (page) {
      if (native) { native.id ||= 'zzx-native-musicplayer'; page.href = '#' + native.id; }
      else page.href = new URL('music/', site).href;
    }
    player.hidden = false;
    player.dataset.manifestUrl = new URL('static/audio/music/playlists/manifest.json', site).href;
    player.dataset.audioBase = new URL('static/audio/music/', site).href;
    async function load() {
      if (player.dataset.adapterMounted) return;
      player.dataset.adapterMounted = 'loading';
      if (status) { status.hidden = false; status.textContent = 'Loading music library…'; }
      try {
        let engine;
        try {
          engine = await import(engineURL);
          const skin = new URL('music/music-player.zzx-skin.css',site).href;
          if (!await window.ZZXWidgetsCore.ensureCSSOnce('music-player-canonical-skin',skin)) engine = await import(fallbackURL);
        } catch (_) { engine = await import(fallbackURL); }
        if (typeof engine.mountMusicPlayer !== 'function') engine = await import(fallbackURL);
        await engine.mountMusicPlayer(player);
        player.dataset.adapterMounted = '1';
        if (status) status.hidden = true; // canonical engine displays live source status
      } catch (error) {
        delete player.dataset.adapterMounted;
        if (!status) return;
        status.textContent = 'MusicPlayer unavailable: ' + error.message + ' ';
        const retry = document.createElement('button');
        retry.type = 'button'; retry.textContent = 'Retry'; retry.onclick = load;
        status.append(retry);
      }
    }
    await load();
  });
})();
