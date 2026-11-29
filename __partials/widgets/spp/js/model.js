/* Validated model; shared math is loaded by the widget before this file. */
(function(){
 "use strict";
 const W=window;
 if(W.ZZXSppModel?.__version>=6)return;
 const M=W.ZZXWidgetBitcoinMath;
 
 const C=()=>W.ZZXSppConstants;
 function issuedSatsAtHeight(height){return M.issued(height);}
 function build({height,issuedSats,populationModel,at=Date.now()}){
  const h=M.height(height), time=M.finite(at);
  if(!Number.isFinite(time)||!populationModel)throw new Error("Population model or observation time unavailable");
  const expected=M.issued(h), issued=issuedSats===undefined?expected:issuedSats;
  if(typeof issued!=="bigint"||issued!==expected||issued<0n||issued>C().terminalSupplySats)throw new Error("Invalid or inconsistent scheduled issuance");
  const est=W.ZZXSppDeps.population().estimateFromModel(populationModel,time), pop=M.finite(est?.population);
  if(!(pop>0))throw new Error("Invalid population estimate");
  const issuedN=Number(issued), issuedBtc=issuedN/1e8, remainingSats=C().terminalSupplySats-issued;
  return {height:h,at:time,issuedSats:issued,issuedBtc,remainingSats,remainingBtc:Number(remainingSats)/1e8,
   progress:issuedN/Number(C().terminalSupplySats),population:pop,populationEstimate:est,
   issuedSatsPerPerson:issuedN/pop,issuedBtcPerPerson:issuedBtc/pop,
   nominalSatsPerPerson:Number(C().nominalCapSats)/pop,terminalSatsPerPerson:Number(C().terminalSupplySats)/pop,
   remainingSatsPerPerson:Number(remainingSats)/pop,peoplePerIssuedBtc:pop/issuedBtc,
   peoplePerNominalBtc:pop/C().nominalCapBtc,peoplePerTerminalBtc:pop/C().terminalSupplyBtc,
   oneSatPopulationShare:100/pop};
 }
 
 W.ZZXSppModel=Object.freeze({__version:6,issuedSatsAtHeight,build});
})();
