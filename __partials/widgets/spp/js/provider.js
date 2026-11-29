(function(){
 "use strict";const W=window;if(W.ZZXSppProvider?.__version>=7)return;
 async function load(force=false,core){
  await W.ZZXSppDeps.ensureShared();
  const [tip,populationModel]=await Promise.all([W.ZZXMempoolPublic.tip(force),W.ZZXSppDeps.population().load(force)]);
  const height=W.ZZXWidgetBitcoinMath.height(tip.height),issued=W.ZZXSppModel.issuedSatsAtHeight(height);
  const checked=typeof W.ZZXChain?.issuedSatsAtHeight==="function";
  if(checked&&W.ZZXChain.issuedSatsAtHeight(height)!==issued)throw new Error("Shared/local scheduled issuance mismatch");
  W.ZZXSppModel.build({height,issuedSats:issued,populationModel});
  return {height,issued,populationModel,tipSource:tip.source,populationSource:String(populationModel?.source||"ZZXPopulation"),
   populationLiveAnchor:!!populationModel?.liveAnchor,issuanceCrossChecked:checked,stale:tip.stale===true||populationModel?.stale===true,fetchedAt:Date.now()};
 }
 W.ZZXSppProvider=Object.freeze({__version:7,load});
})();
