/* Validated model; shared math is loaded by the widget before this file. */
(function(){
 "use strict";
 const W=window;
 if(W.ZZXBitAgeModel?.__version>=2)return;
 const M=W.ZZXWidgetBitcoinMath;
 function build(blocks,limit=10){return M.headers(blocks,limit);}
 W.ZZXBitAgeModel=Object.freeze({__version:2,build});
})();
