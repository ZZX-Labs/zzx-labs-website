(function(){
  "use strict";
  const W=window;
  if(W.ZZXMempoolMosaicLive?.__version>=4)return;

  const finite=v=>{const n=Number(v);return Number.isFinite(n)?n:NaN};
  const txidOf=row=>{const id=String(row?.txid??row?.id??row?.hash??"").trim();return /^[0-9a-f]{64}$/i.test(id)?id:""};

  function normalizeTx(row,index=0){
    if(!row||typeof row!=="object")return null;const txid=txidOf(row);if(!txid)return null;
    const weight=finite(row.weight);let vsize=finite(row.vsize??row.vbytes??row.virtualSize??row.virtual_size);if(!(vsize>0)&&weight>0)vsize=weight/4;if(!(vsize>0))vsize=finite(row.size);
    const fee=finite(row.fee??row.fees??row.totalFee??row.total_fee);const feeRate=finite(row.feeRate??row.fee_rate??row.rate??row.effectiveFeePerVsize??(fee>0&&vsize>0?fee/vsize:NaN));
    const packageFeeRate=finite(row.packageFeeRate??row.effectiveFeeRate??row.ancestorFeeRate??feeRate);const value=finite(row.value??row.valueSats??row.outputValue??row.output_value);
    return {...row,txid,id:txid,vsize,vbytes:vsize,fee,feeRate,packageFeeRate,value,valueSats:value,projectedBlockIndex:0,projectedRank:index,__zzxLive:true};
  }
  function normalizeRows(rows){const out=[],seen=new Set();for(const raw of Array.isArray(rows)?rows:[]){const tx=normalizeTx(raw,out.length);if(!tx||seen.has(tx.txid))continue;seen.add(tx.txid);out.push(tx)}return out}

  function blockTxPayload(message){
    const payload=message?.["projected-block-transactions"] ?? message?.["mempool-block-transactions"]??message?.mempoolBlockTransactions??message?.mempool_block_transactions;if(payload==null)return null;
    if(Array.isArray(payload))return {replace:true,rows:payload,removed:[],index:0};if(typeof payload!=="object")return null;
    const index=finite(payload.index??payload.blockIndex??payload.block_index??payload.projectedBlockIndex??0);
    const full=payload.blockTransactions??payload.transactions??payload.txs??payload.items??payload.block?.transactions;
    if(Array.isArray(full))return {replace:true,rows:full,removed:[],index:Number.isFinite(index)?index:0};
    const added=payload.added??payload.add??payload.delta?.added??payload.delta?.add;const removed=payload.removed??payload.remove??payload.delta?.removed??payload.delta?.remove??[];
    if(Array.isArray(added)||Array.isArray(removed))return {replace:false,rows:Array.isArray(added)?added:[],removed:Array.isArray(removed)?removed:[],index:Number.isFinite(index)?index:0};
    return null;
  }
  function candidatePayload(message){const blocks=message?.["mempool-blocks"]??message?.mempoolBlocks??message?.mempool_blocks;return Array.isArray(blocks)?blocks:null}

  class LiveNextBlock{
    constructor(opts={}){this.opts=opts;this.url="wss://mempool.space/api/v1/ws";this.client=null;}
    start(){this.stop();this.client=new W.ZZXMempoolPublic.LiveNextBlock(this.opts);return this.client.start();}
    stop(){this.client?.stop();this.client=null;}
  }

  W.ZZXMempoolMosaicLive=Object.freeze({__version:4,normalizeTx,normalizeRows,blockTxPayload,candidatePayload,LiveNextBlock});
})();
