(function(){
 "use strict";const W=window;if(W.ZZXSppDeps?.__version>=5)return;
 async function ensureShared(){
  const S=W.ZZXWidgetSessionV1,C=W.ZZXSppConstants;
  await Promise.all([
   W.ZZXChain?.tipHeight?Promise.resolve():S.script(C.sharedChainPath,"ZZXChain",1),
   W.ZZXPopulation?.load&&W.ZZXPopulation?.estimateFromModel?Promise.resolve():S.script(C.sharedPopulationPath,"ZZXPopulation",1)
  ]);
  if(!W.ZZXChain?.tipHeight||!W.ZZXPopulation?.load||!W.ZZXPopulation?.estimateFromModel)throw new Error("Shared chain/population dependencies unavailable");
 }
 W.ZZXSppDeps=Object.freeze({__version:5,ensureShared});
})();
