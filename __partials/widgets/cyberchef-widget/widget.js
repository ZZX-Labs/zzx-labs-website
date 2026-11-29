(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  window.ZZXWidgetsCore.onMount('cyberchef-widget', async root => {
    const panel=root.querySelector('.zzx-chef'); if(!panel || panel.dataset.mounted) return;
    try { const {mountChef}=await import(new URL('controller.js',base).href); mountChef(panel,base); panel.dataset.mounted='1'; }
    catch(e){panel.querySelector('[data-cc=status]').textContent='ENGINE ERROR: '+e.message;throw e;}
  });
})();
