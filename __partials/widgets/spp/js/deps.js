(function(){"use strict";const W=window;if(W.ZZXSppDeps?.__version>=7)return;
 const available=()=>W.ZZXPopulation?.load&&W.ZZXPopulation?.estimateFromModel?W.ZZXPopulation:W.ZZXSppPopulation;
 async function ensureShared(){if(!available()?.load)await W.ZZXMempoolSessionV1.script(W.ZZXSppConstants.sharedPopulationPath,"ZZXSppPopulation",1);if(!available()?.estimateFromModel)throw Error("Population model unavailable");}
 W.ZZXSppDeps=Object.freeze({__version:7,ensureShared,population:available});
})();
