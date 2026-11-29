(function(){"use strict";const W=window;if(W.ZZXMempoolProvider?.__version>=6)return;
 async function load(core,force=false){const v=await W.ZZXMempoolPublic.load(core,force),s=v.snapshot;return {summary:s.mempool||{},feeRecommendations:s.feeRecommendations,candidateBlocks:s.blocks,candidateSource:v.source,
 priceUsd:s.priceUsd,priceSource:s.priceSource,priceMode:"public",source:v.source,fetchedAt:s.fieldTimes.mempool||s.fetchedAt,observedAt:s.fieldTimes.mempool||s.fetchedAt,sourceUpdatedAt:s.fieldTimes.mempool||s.fetchedAt,transport:v.transport,stale:v.stale};}
 W.ZZXMempoolProvider=Object.freeze({__version:6,load,bases:()=>["https://mempool.space/api"],marketStatePrice:()=>null,legacySharedPrice:async()=>null});})();
