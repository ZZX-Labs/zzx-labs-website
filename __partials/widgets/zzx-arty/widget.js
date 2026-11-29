(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('zzx-arty', async root => {
    const panel = root.querySelector('.zzx-arty');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountArty} = await import(new URL('controller.js', base).href);
      mountArty(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-arty=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
