// Provider-reported telemetry, not consensus verification. No network access.
const number=(v,integer=false)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&(!integer||Number.isSafeInteger(v))?v:null;
const text=v=>typeof v==='string'?v.slice(0,512):null;
const time=v=>number(v,true)!==null&&v>0&&v<=8640000000000000?v:null;
export const BLOCK_VB=1000000;
export const WINDOWS=[5,15,30,60];
export const METRICS=[['count','Transactions','tx'],['vsize','Virtual size','vB'],['fees','Total fees','sat'],['mean','Aggregate fee rate','sat/vB']];
export function normalize(envelope){
 const s=envelope?.snapshot;if(!s||typeof s!=='object')throw Error('No provider snapshot');
 const m=s.mempool;const summary=m&&typeof m==='object'&&!Array.isArray(m)?{count:number(m.count,true),vsize:number(m.vsize,true),fees:number(m.total_fee,true)}:null;
 const raw=m?.fee_histogram;let histogram=null;
 if(Array.isArray(raw)&&raw.length<=10000){
  const bins=new Map();let valid=true,total=0;
  for(const row of raw){const r=number(row?.[0]),v=number(row?.[1],true);if(!Array.isArray(row)||r===null||v===null){valid=false;break;}total+=v;if(!Number.isSafeInteger(total)){valid=false;break;}bins.set(r,(bins.get(r)||0)+v);}
  if(valid)histogram=[...bins].sort((a,b)=>a[0]-b[0]).map(([rate,vbytes])=>({rate,vbytes}));
 }
 const histTotal=histogram===null?null:histogram.reduce((a,b)=>a+b.vbytes,0);let median=null;
 if(histTotal>0){let cumulative=0;for(const b of histogram){cumulative+=b.vbytes;if(cumulative>=histTotal/2){median=b.rate;break;}}}
 const blocks=Array.isArray(s.blocks)&&s.blocks.length<=1000?s.blocks.map((b,i)=>({index:i+1,vsize:number(b?.blockVSize??b?.block_vsize,true),size:number(b?.blockSize??b?.block_size,true),count:number(b?.nTx??b?.n_tx??b?.tx_count,true),fees:number(b?.totalFees??b?.total_fees,true),median:number(b?.medianFee??b?.median_fee),range:Array.isArray(b?.feeRange)&&b.feeRange.length<=100&&b.feeRange.every(x=>number(x)!==null)?b.feeRange.slice():null})):null;
 return {stale:envelope.stale===true||s.stale===true,source:text(envelope.source)||'Source not supplied',transport:text(envelope.transport),receivedAt:time(envelope.fetchedAt??s.fetchedAt),observedAt:time(s.observedAt),sourceUpdatedAt:time(s.sourceUpdatedAt),connected:envelope.connected===true,tip:number(s.tipHeight,true),summary,mean:summary?.fees!=null&&summary?.vsize>0?summary.fees/summary.vsize:null,equivalents:summary?.vsize!=null?summary.vsize/BLOCK_VB:null,histogram,histTotal,median,blocks};
}
export function freshness(model,now=Date.now()){
 if(!model)return 'WAITING';if(model.stale)return 'STALE';if(model.receivedAt===null||model.receivedAt>now+5000)return 'AGE UNKNOWN';return now-model.receivedAt>30000?'STALE':'RECEIVED';
}
export function sample(history,model,at=Date.now()){
 if(!model?.summary||!Number.isSafeInteger(at)||at<=0)return history;
 const last=history.at(-1);if(last&&at<=last.at)return history;
 return [...history.filter(r=>r.at>=at-3600000),{at,...model.summary,mean:model.mean}].slice(-721);
}
export function histogramBands(bins){
 if(bins===null)return null;
 const thresholds=[0,1,2,5,10,20,50,100];const bands=thresholds.map((min,i)=>({label:i===thresholds.length-1?'≥100':`${min}–<${thresholds[i+1]}`,vbytes:0}));
 for(const b of bins){let i=thresholds.findLastIndex(t=>b.rate>=t);bands[i].vbytes+=b.vbytes;}return bands;
}
