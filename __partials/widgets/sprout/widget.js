(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('sprout', async root => {
    const panel = root.querySelector('.zzx-sprout');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountSprout} = await import(new URL('controller.js', base).href);
      mountSprout(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-sprout=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
