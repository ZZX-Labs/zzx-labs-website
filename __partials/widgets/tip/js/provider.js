(function(){
 "use strict";const W=window;if(W.ZZXTipProvider?.__version>=5)return;
 async function load(core,force=false){return W.ZZXWidgetSessionV1.tip(force,core);}
 W.ZZXTipProvider=Object.freeze({__version:5,load});
})();
