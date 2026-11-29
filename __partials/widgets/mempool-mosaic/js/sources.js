(function(){
  "use strict";
  const W=window;
  if(W.ZZXMempoolMosaicSources?.__version>=6)return;

  const normalize=value=>String(value||"").trim().replace(/\/+$/g,"");
  const join=(base,path)=>normalize(base)+"/"+String(path||"").replace(/^\/+/,"");
  const unique=rows=>[...new Set(rows.map(normalize).filter(Boolean))];

  function apiBases(core){return ["https://mempool.space/api"];}

  function websocketUrl(base){
    const raw=normalize(base);
    try{
      const u=new URL(raw,W.location.href);
      u.protocol=u.protocol==="https:"?"wss:":u.protocol==="http:"?"ws:":u.protocol;
      let path=u.pathname.replace(/\/+$/g,"");
      if(/\/api\/v1$/i.test(path))path+="/ws";
      else if(/\/api$/i.test(path))path+="/v1/ws";
      else if(!/\/v1\/ws$/i.test(path))path+="/api/v1/ws";
      u.pathname=path;u.search="";u.hash="";
      return u.toString();
    }catch(_){return raw.replace(/^http/i,"ws")+"/v1/ws"}
  }

  function websocketUrls(core){return ["wss://mempool.space/api/v1/ws"];}

  function fullFeedUrls(core){return [];}

  function configForBase(core,base){
    const apiBase=normalize(base||apiBases(core)[0]||"https://mempool.space/api");
    return Object.freeze({
      apiBase,
      apiBases:apiBases(core),
      websocketUrls:websocketUrls(core),
      refreshMs:30000,
      reconnectMaxMs:30000,
      animationMs:560,
      shuffleMs:7200,
      renderDebounceMs:90,
      targetVbytes:1_000_000,
      maxTiles:6000,
      endpoints:{
        mempool:join(apiBase,"mempool"),
        blocks:join(apiBase,"v1/fees/mempool-blocks"),
        recommended:join(apiBase,"v1/fees/recommended"),
        tipHeight:join(apiBase,"blocks/tip/height"),
        recent:join(apiBase,"mempool/recent"),
        tx:join(apiBase,"tx/{txid}"),
        txHex:join(apiBase,"tx/{txid}/hex"),
        block:join(apiBase,"block/{hash}")
      },
      fullFeedUrls:fullFeedUrls(core),
      price:"https://mempool.space/api/v1/prices"
    });
  }

  function get(core,baseOverride=""){
    return configForBase(core,baseOverride||apiBases(core)[0]||"https://mempool.space/api");
  }

  W.ZZXMempoolMosaicSources=Object.freeze({__version:6,get,apiBases,configForBase,websocketUrl,websocketUrls,fullFeedUrls});
})();
