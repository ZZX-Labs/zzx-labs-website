(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('zzx-brief', async root => {
    const panel = root.querySelector('.zzx-brief');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBrief} = await import(new URL('controller.js', base).href);
      mountBrief(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-br=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
