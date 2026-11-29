// __partials/widgets/mempool-tiles/js/live.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXMempoolTilesLive?.__version>=4)return;

  const finite=v=>{const n=Number(v);return Number.isFinite(n)?n:NaN};

  function txidOf(row){
    if(typeof row==="string"){
      return /^[0-9a-f]{64}$/i.test(row)?row:"";
    }

    const id=String(row?.txid??row?.id??row?.hash??"").trim();
    return /^[0-9a-f]{64}$/i.test(id)?id:"";
  }

  function normalize(row,index=0){
    if(!row)return null;

    if(Array.isArray(row)){
      row={
        txid:row[0],
        fee:row[1],
        vsize:row[2],
        value:row[3],
        feeRate:row[4]
      };
    }

    if(typeof row!=="object")return null;

    const txid=txidOf(row);
    if(!txid)return null;

    const vsize=finite(
      row.vsize ??
      row.vbytes ??
      row.virtualSize ??
      (Number.isFinite(finite(row.weight))?finite(row.weight)/4:NaN)
    );

    const fee=finite(
      row.fee ??
      row.fees ??
      row.feeSats
    );

    const rate=finite(
      row.rate ??
      row.feeRate ??
      row.fee_rate ??
      row.effectiveFeeRate ??
      (
        Number.isFinite(fee)&&
        Number.isFinite(vsize)&&
        vsize>0
          ? fee/vsize
          : NaN
      )
    );

    return {
      ...row,
      txid,
      id:txid,
      vsize,
      vbytes:vsize,
      fee,
      value:
        finite(
          row.value ??
          row.valueSats ??
          row.outputValue ??
          row.output_value
        ),
      feeRate:rate,
      packageFeeRate:finite(
        row.packageFeeRate ??
        row.effectiveFeeRate ??
        rate
      ),
      projectedBlockIndex:0,
      projectedRank:index,
      __zzxTilesLive:true
    };
  }

  function normalizeRows(rows){
    const out=[];
    const seen=new Set();

    for(const row of Array.isArray(rows)?rows:[]){
      const tx=normalize(row,out.length);
      if(!tx||seen.has(tx.txid))continue;
      seen.add(tx.txid);
      out.push(tx);
    }

    return out;
  }

  function blockPayload(message){
    const payload=
      message?.["projected-block-transactions"] ?? message?.["mempool-block-transactions"] ??
      message?.mempoolBlockTransactions ??
      message?.mempool_block_transactions;

    if(payload==null)return null;

    if(Array.isArray(payload)){
      return {
        replace:true,
        rows:payload,
        removed:[],
        changed:[],
        index:0
      };
    }

    if(typeof payload!=="object")return null;

    const index=finite(
      payload.index ??
      payload.blockIndex ??
      payload.block_index ??
      payload.projectedBlockIndex ??
      0
    );

    const full=
      payload.blockTransactions ??
      payload.transactions ??
      payload.txs ??
      payload.items ??
      payload.block?.transactions;

    if(Array.isArray(full)){
      return {
        replace:true,
        rows:full,
        removed:[],
        changed:[],
        index:Number.isFinite(index)?index:0
      };
    }

    const delta=
      payload.delta&&typeof payload.delta==="object"
        ? payload.delta
        : {};

    const added=
      payload.added ??
      payload.add ??
      delta.added ??
      delta.add ??
      [];

    const removed=
      payload.removed ??
      payload.remove ??
      delta.removed ??
      delta.remove ??
      [];

    const changed=
      payload.changed ??
      delta.changed ??
      [];

    if(
      Array.isArray(added) ||
      Array.isArray(removed) ||
      Array.isArray(changed)
    ){
      return {
        replace:false,
        rows:Array.isArray(added)?added:[],
        removed:Array.isArray(removed)?removed:[],
        changed:Array.isArray(changed)?changed:[],
        index:Number.isFinite(index)?index:0
      };
    }

    return null;
  }

  function blocksPayload(message){
    const blocks=
      message?.["mempool-blocks"] ??
      message?.mempoolBlocks ??
      message?.mempool_blocks;

    return Array.isArray(blocks)?blocks:null;
  }

  class LiveNextBlock{
    constructor(opts={}){this.opts=opts;this.url="wss://mempool.space/api/v1/ws";this.client=null;}
    start(){this.stop();this.client=new W.ZZXMempoolPublic.LiveNextBlock(this.opts);return this.client.start();}
    stop(){this.client?.stop();this.client=null;}
  }

  W.ZZXMempoolTilesLive=Object.freeze({
    __version:4,
    txidOf,
    normalize,
    normalizeRows,
    blockPayload,
    blocksPayload,
    LiveNextBlock
  });
})();
