// __partials/widgets/themarketbtccreated/js/fetch.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXTheMarketBTCCreatedFetch?.__version>=5)return;

  function url(path){
    return W.ZZXAPI?.url?W.ZZXAPI.url(path):path;
  }

  async function json(path,force=false){
    return W.ZZXWidgetSessionV1.request(path,"json",{force,timeoutMs:W.ZZXTheMarketBTCCreatedSources.timeoutMs});
  }

  function save(value){
    try{
      localStorage.setItem(
        W.ZZXTheMarketBTCCreatedSources.cacheKey,
        JSON.stringify({
          at:Date.now(),
          value
        })
      );
    }catch(_){}
  }

  function load(){
    try{
      const raw=localStorage.getItem(
        W.ZZXTheMarketBTCCreatedSources.cacheKey
      );
      if(!raw)return null;

      const parsed=JSON.parse(raw);
      if(!parsed?.value)return null;

      const age=Date.now()-Number(parsed.at||0);
      if(!Number.isFinite(Number(parsed.at))||age<0||age>W.ZZXTheMarketBTCCreatedSources.cacheMaxAgeMs)return null;

      return {
        value:parsed.value,
        at:Number(parsed.at||0)
      };
    }catch(_){
      return null;
    }
  }

  W.ZZXTheMarketBTCCreatedFetch=Object.freeze({
    __version:5,
    json,
    save,
    load
  });
})();
