(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('zzx-blog', async root => {
    const panel = root.querySelector('.zzx-blog');
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = 'loading';
    try {
      const {mountBlog} = await import(new URL('controller.js', base).href);
      mountBlog(panel, base);
      panel.dataset.mounted = '1';
    } catch (error) {
      delete panel.dataset.mounted;
      panel.querySelector('[data-bl=status]').textContent = 'Initialization failed: ' + error.message; throw error; }
  });
})();
