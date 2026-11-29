(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('brahma', async root => {
    const panel = root.querySelector('.zzx-brahma');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBrahma} = await import(new URL('controller.js', base).href);
      mountBrahma(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bh=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
