(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('gitee', async root => {
    const panel = root.querySelector('.zzx-gitee');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountGitee} = await import(new URL('controller.js', base).href);
      mountGitee(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-gt=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
