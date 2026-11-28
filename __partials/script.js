/* __partials/script.js — entry point; ticker-loader.js owns the entire HUD. */
(() => {
  'use strict';
  const W=window,D=document;
  let pending=null;

  function boot() {
    if(!D.getElementById('ticker-container'))return Promise.resolve(false);
    if(W.ZZXTickerLoader?.boot)return W.ZZXTickerLoader.boot();
    if(pending)return pending;
    let prefix=String(W.ZZX?.PREFIX || D.documentElement.getAttribute('data-zzx-prefix') || '').trim();
    if(['.','./','/'].includes(prefix))prefix='';
    prefix=prefix.replace(/\/+$/,'');
    const url=new URL(prefix+'/static/js/modules/ticker-loader.js',W.location.href);
    const version=D.querySelector('meta[name="asset-version"]')?.getAttribute('content')?.trim();
    if(version)url.searchParams.set('v',version);
    pending=new Promise((resolve,reject)=>{
      let script=[...D.scripts].find(el=>el.src===url.href);
      if(script?.dataset.zzxFailed==='1'){script.remove();script=null;}
      const created=!script;
      script ||=D.createElement('script');
      const finish=ok=>{
        W.clearTimeout(timer);
        script.removeEventListener('load',loaded);
        script.removeEventListener('error',failed);
        if(ok && W.ZZXTickerLoader?.boot){resolve();return;}
        script.dataset.zzxFailed='1';
        if(created)script.remove();
        reject(new Error('Bitcoin HUD orchestrator failed to initialize'));
      };
      const loaded=()=>finish(true),failed=()=>finish(false);
      const timer=W.setTimeout(failed,12000);
      script.addEventListener('load',loaded,{once:true});
      script.addEventListener('error',failed,{once:true});
      if(created){
        script.src=url.href;script.async=false;
        script.dataset.zzxTickerLoader='1';
        (D.head||D.documentElement).appendChild(script);
      }
    }).then(()=>W.ZZXTickerLoader.boot());
    const request=pending;
    request.then(()=>{if(pending===request)pending=null;},()=>{if(pending===request)pending=null;});
    return request;
  }

  function run(){boot().catch(error=>console.error('[ticker entry]',error));}
  W.ZZXTickerMount=boot;
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',run,{once:true});
  else run();
  // The orchestrator handles subsequent remounts and partial-ready events.
  W.addEventListener('zzx:partials-ready',()=>{if(!W.ZZXTickerLoader)run();});
  W.addEventListener('zzx:partials:ready',()=>{if(!W.ZZXTickerLoader)run();});
})();
