(function(){"use strict";const W=window;if(W.ZZXMempoolMosaicProvider?.__version>=7)return;
 function marketPrice(){const s=W.ZZXMempoolPublic.current().snapshot;return Number.isFinite(s.priceUsd)?{value:s.priceUsd,source:s.priceSource}:null;}
 async function load(core,{force=false,signal}={}){
  if(signal?.aborted)throw new DOMException("Aborted","AbortError");
  const v=await W.ZZXMempoolPublic.load(core,force),s=v.snapshot,rows=s.transactions;
  return {cfg:W.ZZXMempoolMosaicSources.get(core),mempool:s.mempool,blocks:s.blocks,feeRecommendations:s.feeRecommendations,
   tipHeight:s.tipHeight,txids:rows.map(r=>r.txid),recent:rows,fullFeed:s.projectedComplete?rows:null,
   fullFeedSource:s.projectedComplete?"mempool.space projected block 0":"",priceUsd:s.priceUsd,priceSource:s.priceSource,
   source:v.source,fetchedAt:s.fetchedAt,stale:v.stale,projectedComplete:s.projectedComplete};
 }
 W.ZZXMempoolMosaicProvider=Object.freeze({__version:7,load,marketPrice,marketStatePrice:marketPrice,sharedFallback:()=>null});})();
