(() => {
 'use strict';
 const base=new URL('.',document.currentScript.src);
 window.ZZXWidgetsCore.onMount('zzx-oscs',async root=>{
  const status=root.querySelector('[data-os=status]'),message=root.querySelector('[data-os=message]');
  async function start(){try{const {mountOSCS}=await import(new URL('controller.js',base).href);mountOSCS(root);}catch(e){status.textContent='ENGINE ERROR';message.textContent=e.message+' ';const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=start;message.append(retry);}}
  await start();
 });
})();
