// __partials/widgets/mempool-tiles/js/txfetcher.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXMempoolTilesTxFetcher?.__version>=3)return;

  const txCache=new Map();
  const hexCache=new Map();
  const blockCache=new Map();

  function configs(core){
    const S=W.ZZXMempoolTilesSources;
    return (S?.apiBases?.(core)||[]).map(base=>S.get(core,base));
  }

  async function firstJSON(core,build,{signal,ttlMs}){
    let lastError=null;

    for(const cfg of configs(core)){
      try{
        return await W.ZZXMempoolTilesFetch.json(
          build(cfg),
          {signal,ttlMs}
        );
      }catch(error){
        lastError=error;
      }
    }

    throw lastError||new Error("transaction JSON unavailable");
  }

  async function firstText(core,build,{signal,ttlMs}){
    let lastError=null;

    for(const cfg of configs(core)){
      try{
        return await W.ZZXMempoolTilesFetch.text(
          build(cfg),
          {signal,ttlMs}
        );
      }catch(error){
        lastError=error;
      }
    }

    throw lastError||new Error("transaction text unavailable");
  }

  async function tx(core,txid,{signal,force=false}={}){
    const saved=txCache.get(txid);if(!force&&saved&&Date.now()-saved.at<60000)return saved.value;

    const encoded=encodeURIComponent(txid);
    const data=await firstJSON(
      core,
      cfg=>cfg.endpoints.tx.replace("{txid}",encoded),
      {signal,ttlMs:force?0:30000}
    );

    txCache.set(txid,{value:data,at:Date.now()});if(txCache.size>512)txCache.delete(txCache.keys().next().value);
    return data;
  }

  async function hex(core,txid,{signal,force=false}={}){
    const saved=hexCache.get(txid);if(!force&&saved&&Date.now()-saved.at<600000)return saved.value;

    const encoded=encodeURIComponent(txid);
    const data=await firstText(
      core,
      cfg=>cfg.endpoints.txHex.replace("{txid}",encoded),
      {signal,ttlMs:force?0:30000}
    );

    hexCache.set(txid,{value:data,at:Date.now()});if(hexCache.size>512)hexCache.delete(hexCache.keys().next().value);
    return data;
  }

  async function block(core,hash,{signal,force=false}={}){
    if(!hash)return null;
    const saved=blockCache.get(hash);if(!force&&saved&&Date.now()-saved.at<600000)return saved.value;

    const encoded=encodeURIComponent(hash);
    const data=await firstJSON(
      core,
      cfg=>cfg.endpoints.block.replace("{hash}",encoded),
      {signal,ttlMs:force?0:60000}
    );

    blockCache.set(hash,{value:data,at:Date.now()});if(blockCache.size>512)blockCache.delete(blockCache.keys().next().value);
    return data;
  }

  async function full(core,txid,{signal,tipHeight=NaN,priceUsd=NaN}={}){
    const transaction=await tx(core,txid,{signal});

    const [rawHex,blockData]=await Promise.all([
      hex(core,txid,{signal}).catch(()=>""),
      transaction?.status?.confirmed&&transaction?.status?.block_hash
        ? block(core,transaction.status.block_hash,{signal}).catch(()=>null)
        : Promise.resolve(null)
    ]);

    return W.ZZXMempoolTilesAnalyzer.analyze(
      transaction,
      {
        rawHex,
        block:blockData,
        tipHeight,
        priceUsd
      }
    );
  }

  async function batch(core,txids,{signal,concurrency=6,onItem}={}){
    const ids=[...new Set(txids||[])];
    const results=[];
    let cursor=0;

    async function worker(){
      while(cursor<ids.length){
        const index=cursor++;
        const id=ids[index];

        try{
          const data=await tx(core,id,{signal});
          results.push(data);
          onItem?.(data,index);
        }catch(_){}
      }
    }

    await Promise.all(
      Array.from(
        {length:Math.max(1,Math.min(concurrency,ids.length||1))},
        worker
      )
    );

    return results;
  }

  W.ZZXMempoolTilesTxFetcher=Object.freeze({
    __version:3,
    tx,
    hex,
    block,
    full,
    batch
  });
})();
