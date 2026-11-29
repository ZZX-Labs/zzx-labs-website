/* Validated model; shared math is loaded by the widget before this file. */
(function(){
 "use strict";
 const W=window;
 if(W.ZZXTipDriftModel?.__version>=5)return;
 const M=W.ZZXWidgetBitcoinMath;
 
 function normalizeBlocks(rows,limit=8){return M.headers(rows,limit).rows;}
 function build(height,blocks,nowSec=Date.now()/1000,limit=8){
  const stats=M.headers(blocks,limit), tip=stats.tip;
  if(height!==undefined&&height!==null&&M.height(height)!==tip.height)throw new Error("Tip height and header sample disagree; refresh the snapshot");
  const at=M.finite(nowSec);if(!Number.isFinite(at))throw new Error("Invalid readout time");
  return {height:tip.height,tipTimestamp:tip.timestamp,ageSec:at-tip.timestamp,sampleBlocks:stats.sampleCount,
   sampleIntervals:stats.count,avgSec:stats.mean,lastSec:stats.last,avgDriftSec:stats.mean-600,lastDriftSec:stats.last-600,
   gaps:stats.gaps,invalid:stats.invalid,negative:stats.negative,long:stats.long,duplicates:stats.duplicates};
 }
 function driftState(seconds){const n=M.finite(seconds);return !Number.isFinite(n)?"unknown":n>15?"slow":n< -15?"fast":"target";}
 
 W.ZZXTipDriftModel=Object.freeze({__version:5,normalizeBlocks,build,driftState});
})();
