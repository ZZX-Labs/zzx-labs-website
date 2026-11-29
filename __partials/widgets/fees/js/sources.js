// __partials/widgets/fees/js/sources.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXFeesSources?.__version>=3)return;

  function normalizeBase(value){
    return String(value||"").trim().replace(/\/+$/g,"");
  }

  function mempoolBases(core){return ["https://mempool.space/api"];}

  const units=Object.freeze([
    {id:"sat",label:"sat/vB"},
    {id:"btc",label:"BTC/vB"},
    {id:"msat",label:"msat/vB"},
    {id:"usat",label:"μsat/vB"}
  ]);

  W.ZZXFeesSources=Object.freeze({
    __version:3,
    mempoolBases,
    units,
    price:"https://mempool.space/api/v1/prices",
    refreshMs:60000
  });
})();
