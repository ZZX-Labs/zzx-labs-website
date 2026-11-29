(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('aipdabe', async root => {
    const panel = root.querySelector('.zzx-aipdabe');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountAipdabe} = await import(new URL('controller.js', base).href);
      mountAipdabe(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-aipdabe=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
