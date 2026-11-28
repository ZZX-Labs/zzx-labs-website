// __partials/bitcoin-ticker-widget.js
// CSS-first compatibility shim. ticker-loader.js remains the HUD orchestrator.
(function () {
  'use strict';
  const W=window,D=document;
  const report=error=>console.error('[ticker shim]',error);
  if(W.ZZXTickerShim?.__version>=2){W.ZZXTickerShim.start().catch(report);return;}

  const assets=new Map();
  let pending=null;

  function getPrefix(){
    const clean=value=>typeof value==='string'?value.trim():'';
    let p=clean(W.ZZX?.PREFIX);
    if(!p||['.','./','/'].includes(p))p=clean(D.documentElement?.getAttribute('data-zzx-prefix'));
    if(['.','./','/'].includes(p))p='';
    p=p.replace(/\/+$/,'');
    W.ZZX=Object.assign({},W.ZZX||{},{PREFIX:p});
    return p;
  }
  function url(path,prefix){
    const target=new URL(prefix+path,W.location.href);
    const version=D.querySelector('meta[name="asset-version"]')?.getAttribute('content')?.trim();
    if(version&&!target.searchParams.has('v'))target.searchParams.set('v',version);
    return target.href;
  }
  function controller(){
    if(typeof W.ZZXTickerLoader?.boot==='function')return W.ZZXTickerLoader;
    if(typeof W.ZZXWidgetsCore?.boot==='function')return W.ZZXWidgetsCore;
    return null;
  }
  function stylesheetReady(node){
    if(node?.dataset.zzxLoaded==='1')return true;
    try{return !!node?.sheet;}catch(_){return false;}
  }
  function loadAsset(target,css){
    if(!css&&controller())return Promise.resolve();
    if(assets.has(target))return assets.get(target);
    const candidates=css?D.querySelectorAll('link[rel="stylesheet"]'):D.scripts;
    let node=[...candidates].find(el=>(css?el.href:el.src)===target);
    if(node?.dataset.zzxFailed==='1'){node.remove();node=null;}
    if(css&&stylesheetReady(node))return Promise.resolve();
    const request=new Promise((resolve,reject)=>{
      const created=!node;
      node ||=D.createElement(css?'link':'script');
      let timer,settled=false;
      const finish=ok=>{
        if(settled)return;
        settled=true;W.clearTimeout(timer);
        node.removeEventListener('load',loaded);
        node.removeEventListener('error',failed);
        node.dataset.zzxLoaded=ok?'1':'0';
        node.dataset.zzxFailed=ok?'0':'1';
        if(ok){resolve();return;}
        if(created)node.remove();
        reject(new Error(`Unable to initialize ${target}`));
      };
      const loaded=()=>finish(css?stylesheetReady(node):!!controller());
      const failed=()=>finish(false);
      node.addEventListener('load',loaded,{once:true});
      node.addEventListener('error',failed,{once:true});
      timer=W.setTimeout(()=>finish(css?stylesheetReady(node):!!controller()),12000);
      if(created){
        if(css){node.rel='stylesheet';node.href=target;}
        else{node.src=target;node.async=false;node.dataset.zzxTickerLoader='1';}
        (D.head||D.documentElement).appendChild(node);
      }
    });
    assets.set(target,request);
    const clear=()=>{if(assets.get(target)===request)assets.delete(target);};
    request.then(clear,clear);
    return request;
  }
  function start(){
    if(pending)return pending;
    const operation=(async()=>{
      const prefix=getPrefix();
      // Start both CSS requests together, then wait before injecting the loader.
      await Promise.all([
        loadAsset(url('/__partials/bitcoin-ticker-widget.css',prefix),true),
        loadAsset(url('/__partials/widgets/bitcoin-ticker/widget.css',prefix),true)
      ]);
      await loadAsset(url('/static/js/modules/ticker-loader.js',prefix),false);
      return await controller().boot();
    })();
    pending=operation;
    const clear=()=>{if(pending===operation)pending=null;};
    operation.then(clear,clear);
    return operation;
  }
  function run(){start().catch(report);}
  W.ZZXTickerShim=Object.freeze({__version:2,start});
  // Preserve the old installation marker without treating it as load success.
  W.__ZZX_PARTIAL_TICKER_SHIM_BOOTED=true;
  getPrefix();
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',run,{once:true});
  else run();
  W.addEventListener('zzx:partials-ready',run);
  W.addEventListener('zzx:partials:ready',run);
})();
