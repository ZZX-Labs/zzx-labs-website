/* Optional local fallback. UN WPP 2024 world totals for 1 July 2024 and 2025.
   https://population.un.org/dataportal/data/indicators/49/locations/900/start/2024/end/2025/table
   Beyond the anchor this is our constant-growth extrapolation, not a live count or a UN forecast. */
(function(){"use strict";const W=window;if(W.ZZXSppPopulation?.__version>=1)return;
 const model=Object.freeze({source:"UN WPP 2024 · 2025 anchor · local growth extrapolation",anchorYear:2025,anchorTime:Date.UTC(2025,6,1),anchorPopulation:8231613070,annualGrowth:8231613070/8161972573-1,liveAnchor:false,sourceURL:"https://population.un.org/dataportal/data/indicators/49/locations/900/start/2024/end/2025/table"});
 function estimateFromModel(m,at=Date.now()){
  const years=(at-m.anchorTime)/(365.2425*86400000),population=m.anchorPopulation*Math.pow(1+m.annualGrowth,years);
  if(!Number.isFinite(population)||population<=0)throw Error("Population model outside supported range");
  return {population,annualGrowth:m.annualGrowth,anchorYear:m.anchorYear,anchorPopulation:m.anchorPopulation,model:"constant-growth extrapolation"};
 }
 W.ZZXSppPopulation=Object.freeze({__version:1,load:async()=>model,estimateFromModel});
})();
