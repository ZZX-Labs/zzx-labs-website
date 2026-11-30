(function(){
 "use strict";const W=window;if(W.ZZXBitcoinTickerDeps?.__version>=13)return;
 const C=()=>W.ZZXBitcoinTickerConstants,loadScript=(path,name,min=1)=>W.ZZXBitcoinTickerRuntime.script(path,name,min);
 async function ensureShared(){await loadScript(C().sharedPricePath,'ZZXPrice',2);if(!W.ZZXPrice?.current)throw Error('Price authority unavailable');return W.ZZXPrice;}
 async function ensureLive(){await loadScript(C().sharedLiveBpiPath,'ZZXLiveBPI',11);if(!W.ZZXLiveBPI?.start||!W.ZZXLiveBPI?.snapshot)throw Error('Live BPI unavailable');return W.ZZXLiveBPI;}
 const ensureAuxiliary=()=>Promise.allSettled([loadScript(C().sharedFxPath,'ZZXFX'),loadScript(C().sharedChainPath,'ZZXChain')]);
 W.ZZXBitcoinTickerDeps=Object.freeze({__version:13,ensureShared,ensureLive,ensureAuxiliary,loadScript});
})();
