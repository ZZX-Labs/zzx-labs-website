(function(){
 "use strict";const W=window;if(W.ZZXTipDriftProvider?.__version>=5)return;
 async function load(core,force=false,limit=8){
  const snapshot=await W.ZZXWidgetSessionV1.recent(force,core);
  const model=W.ZZXTipDriftModel.build(undefined,snapshot.blocks,Date.now()/1000,limit);
  return {model,blocks:snapshot.blocks,source:snapshot.source,transport:snapshot.transport||"shared",stale:snapshot.stale===true};
 }
 W.ZZXTipDriftProvider=Object.freeze({__version:5,load});
})();
