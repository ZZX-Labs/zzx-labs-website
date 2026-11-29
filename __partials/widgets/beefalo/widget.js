(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('beefalo', async root => {
    const panel = root.querySelector('.zzx-beefalo');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBeefalo} = await import(new URL('controller.js', base).href);
      mountBeefalo(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bf=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
