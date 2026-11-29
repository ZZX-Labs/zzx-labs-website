(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('worldfactbook-widget', async root => {
    const panel = root.querySelector('.zzx-factbook');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountFactbook} = await import(new URL('controller.js', base).href);
      mountFactbook(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-wf=status]').textContent = 'Widget initialization failed: ' + error.message; throw error; }
  });
})();
