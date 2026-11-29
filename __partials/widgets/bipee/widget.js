(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('bipee', async root => {
    const panel = root.querySelector('.zzx-bipee');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBipee} = await import(new URL('controller.js', base).href);
      mountBipee(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bp=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
