(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('zira-ai', async root => {
    const panel = root.querySelector('.zzx-zira-ai');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountZira} = await import(new URL('controller.js', base).href);
      mountZira(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-zira-ai=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
