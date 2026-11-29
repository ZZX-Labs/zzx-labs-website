(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('bean', async root => {
    const panel = root.querySelector('.zzx-bean');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBean} = await import(new URL('controller.js', base).href);
      mountBean(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bean=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
