(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('bitmonreadout', async root => {
    const panel = root.querySelector('.zzx-bitmon');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBitmon} = await import(new URL('controller.js', base).href);
      mountBitmon(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bm=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
