(() => {
  "use strict";
  const script = document.currentScript;
  const site = new URL("../../../", script.src);
  window.ZZXWidgetsCore.onMount("musicplayer", async root => {
    const player = root.querySelector("[data-mp-hud]"), status = root.querySelector("[data-mp-status]");
    if (!player || player.dataset.adapterMounted) return;
    player.dataset.adapterMounted = "1";
    const page = root.querySelector("[data-mp-page]");
    page.href = new URL("music/", site).href;
    const native = document.querySelector(".page-music [data-mp]:not([data-mp-hud]), .zzx-music [data-mp]:not([data-mp-hud])");
    if (native) { player.hidden = true; status.textContent = "Full MusicPlayer active on this page."; page.href = "#zzx-native-musicplayer"; native.id ||= "zzx-native-musicplayer"; page.href = "#" + native.id; return; }
    player.dataset.manifestUrl = new URL("static/audio/music/playlists/manifest.json", site).href;
    player.dataset.audioBase = new URL("static/audio/music/", site).href;
    try {
      const { mountMusicPlayer } = await import(new URL("music/script.js", site).href);
      await mountMusicPlayer(player);
      status.textContent = player.dataset.mediaStatus === "offline" ? "Music library unavailable" : "Music library loaded";
    } catch (error) { status.textContent = "MusicPlayer unavailable: " + error.message; delete player.dataset.adapterMounted; }
  });
})();
