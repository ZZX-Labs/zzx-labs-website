(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('diceware-gen-widget', async root => {
    const panel = root.querySelector('.zzx-diceware');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountDiceware} = await import(new URL('controller.js', base).href);
      mountDiceware(panel);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-dw=status]').textContent = 'Initialization failed: '+error.message; throw error; }
  });
})();
