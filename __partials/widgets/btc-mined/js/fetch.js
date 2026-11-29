(function(){
 "use strict";const W=window;if(W.ZZXBitcoinSupplyFetch?.__version>=2)return;
 async function tipHeight(force=false,core){return W.ZZXWidgetSessionV1.tip(force,core);}
 W.ZZXBitcoinSupplyFetch=Object.freeze({__version:2,tipHeight});
})();
