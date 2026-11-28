(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('lava-rng', async root => {
    const status = root.querySelector('[data-lr="status"]');
    const message = root.querySelector('[data-lr="message"]');
    async function start() {
      try {
        const {mountLava} = await import(new URL('controller.js',base).href);
        mountLava(root);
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
