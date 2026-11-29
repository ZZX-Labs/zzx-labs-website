(function(){
  "use strict";
  const W=window;
  if(W.ZZXMempoolGogglesSources?.__version>=3)return;

  function bases(core){
    if(W.ZZXMempoolPublic?.apiBases)return W.ZZXMempoolPublic.apiBases(core);
    return ["https://mempool.space/api"];
  }

  W.ZZXMempoolGogglesSources=Object.freeze({
    __version:3,
    bases,
    refreshMs:10000,
    candidateVbytes:1_000_000,
    maxTiles:6000,
    animationMs:420,
    trackedBlockIndex:0,
    price:"https://mempool.space/api/v1/prices"
  });
})();
