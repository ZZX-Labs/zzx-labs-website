(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('randpassphrase-gen-widget', async root => {
    const panel = root.querySelector('.zzx-passgen');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountPassgen} = await import(new URL('controller.js', base).href);
      mountPassgen(panel);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-rp=status]').textContent = 'Initialization failed: '+error.message; throw error; }
  });
})();
