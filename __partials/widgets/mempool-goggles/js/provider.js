(function(){
  "use strict";
  const W=window;
  if(W.ZZXMempoolGogglesProvider?.__version>=3)return;

  async function load(core,force=false){
    if(!W.ZZXMempoolPublic?.load)throw new Error("ZZXMempoolPublic v1 unavailable");
    const view=await W.ZZXMempoolPublic.load(core,force);
    if(!view?.snapshot)throw new Error("mempool live snapshot unavailable");
    return Object.freeze({...view.snapshot,transport:view.transport,liveConnected:view.connected&&view.snapshot.projectedComplete,wsUrl:view.wsUrl});
  }

  function subscribe(core,fn,{immediate=true}={}){
    if(!W.ZZXMempoolPublic?.subscribe)throw new Error("ZZXMempoolPublic v1 unavailable");
    return W.ZZXMempoolPublic.subscribe(core,view=>{
      if(!view?.snapshot)return;
      fn(Object.freeze({...view.snapshot,transport:view.transport,liveConnected:view.connected&&view.snapshot.projectedComplete,wsUrl:view.wsUrl}));
    },{immediate,projected:true});
  }

  function reconnect(core){W.ZZXMempoolPublic?.reconnect?.(core);}

  W.ZZXMempoolGogglesProvider=Object.freeze({__version:3,load,subscribe,reconnect});
})();
