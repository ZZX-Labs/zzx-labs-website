/* Validated model; shared math is loaded by the widget before this file. */
(function(){
 "use strict";
 const W=window;
 if(W.ZZXDriftModel?.__version>=3)return;
 const M=W.ZZXWidgetBitcoinMath;
 const TARGET=600; function build(blocks,limit=10){return M.headers(blocks,limit);}
 W.ZZXDriftModel=Object.freeze({__version:3,TARGET,build});
})();
