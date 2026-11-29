(function(){"use strict";const W=window;if(W.ZZXFeesFetch?.__version>=4)return;
 async function getJSON(url){return W.ZZXMempoolPublic.json(url);}
 async function recommended(core,force=false){const data=await W.ZZXMempoolPublic.json("https://mempool.space/api/v1/fees/recommended",{force,priority:2});return {data,source:"mempool.space"};}
 async function price(){const s=W.ZZXMempoolPublic.current().snapshot;if(!(s.priceUsd>0))W.ZZXMempoolPublic.json("https://mempool.space/api/v1/prices",{priority:20}).catch(()=>{});return {value:s.priceUsd,source:s.priceSource};}

 W.ZZXFeesFetch=Object.freeze({__version:4,getJSON,recommended,price});})();
