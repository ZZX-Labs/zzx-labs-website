(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('zmatrix', async root => {
    const status = root.querySelector('[data-zm="status"]');
    const message = root.querySelector('[data-zm="message"]');
    async function start() {
      try {
        const {mountZMatrix} = await import(new URL('controller.js',base).href);
        mountZMatrix(root);
      } catch (error) {
        if (status) status.textContent = 'ENGINE ERROR';
        if (message) {
          message.textContent = error.message + ' — check shared dependencies. ';
          const retry = document.createElement('button');
          retry.type = 'button'; retry.textContent = 'Retry';
          retry.onclick = () => { retry.disabled = true; start(); };
          message.append(retry);
        }
      }
    }
    await start();
  });
})();
