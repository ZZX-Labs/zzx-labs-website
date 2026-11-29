// __partials/widgets/tip-drift/js/sources.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXTipDriftSources?.__version>=5)return;

  function normalizeBase(value){
    return String(value||"").trim().replace(/\/+$/g,"");
  }

  function bases(core){
    return [...new Set([
      core?.ctx?.api?.MEMPOOL,
      core?.ctx?.api?.MEMPOOL_API,
      W.ZZX?.api?.MEMPOOL,
      W.ZZX?.api?.MEMPOOL_API,
      W.ZZX?.API?.MEMPOOL,
      W.ZZX?.API?.MEMPOOL_API,
      "/bitcoin/mempool.space/api",
      "https://mempool.space/api"
    ].map(normalizeBase).filter(Boolean))];
  }

  W.ZZXTipDriftSources=Object.freeze({
    __version:5,
    bases,
    refreshMs:5000,
    timeoutMs:12000,
    sampleBlocks:8,
    targetSeconds:600
  });
})();
