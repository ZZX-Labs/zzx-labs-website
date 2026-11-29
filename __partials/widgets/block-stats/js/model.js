(function(){
  "use strict";
  const W=window;if(W.ZZXBlockStatsModel?.__version>=3)return;
  const TARGET_SECONDS=600,MAX_BLOCK_WEIGHT=4_000_000,MAX_MONEY=2_100_000_000_000_000;
  function num(v){return (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))?Number(v):NaN;}
  const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>{const n=num(v);return Number.isSafeInteger(n)&&n>=min&&n<=max?n:NaN;};
  const positive=(v)=>{const n=num(v);return n>=0?n:NaN;};
  const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/i.test(v)?v.toLowerCase():'';
  function mean(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:NaN;}
  function median(a){a=[...a].sort((x,y)=>x-y);const m=Math.floor(a.length/2);return !a.length?NaN:a.length%2?a[m]:(a[m-1]+a[m])/2;}
  function timestampMs(v){const n=integer(v,1);if(!Number.isFinite(n))return NaN;const ms=n<1e11?n*1000:n;return ms<=4294967295*1000?ms:NaN;}
  function subsidySat(height){const h=integer(height);if(!Number.isFinite(h))return NaN;const era=Math.floor(h/210000);return era>=33?0:Number(5000000000n>>BigInt(era));}
  function normalizeBlock(raw){
    const e=raw?.extras||{},height=integer(raw?.height),weight=integer(raw?.weight,1,MAX_BLOCK_WEIGHT),size=integer(raw?.size,1,MAX_BLOCK_WEIGHT),totalFees=integer(e.totalFees??raw?.total_fees??raw?.totalFees,0,MAX_MONEY),subsidy=subsidySat(height);
    const pool=e.pool?.name??e.pool?.slug??e.miner?.name??e.miner??raw?.pool?.name??raw?.pool;
    const reward=integer(e.reward??raw?.reward,0,MAX_MONEY),rewardLimit=Number.isFinite(totalFees)&&Number.isFinite(subsidy)&&totalFees+subsidy<=MAX_MONEY?totalFees+subsidy:NaN;
    return {id:hash(raw?.id??raw?.hash),height,timestampMs:timestampMs(raw?.timestamp??raw?.time),medianTimeMs:timestampMs(raw?.mediantime??raw?.median_time),txCount:integer(raw?.tx_count??raw?.txCount,1),size,weight,vsize:Number.isFinite(weight)?Math.ceil(weight/4):NaN,totalFees,reward:reward>rewardLimit?NaN:reward,rewardLimit,subsidy,avgFeeRate:positive(e.avgFeeRate??raw?.avg_fee_rate??raw?.avgFeeRate),medianFeeRate:positive(e.medianFee??e.medianFeeRate??raw?.median_fee_rate),feeRange:Array.isArray(e.feeRange)?e.feeRange.slice(0,100).map(positive).filter(Number.isFinite):[],avgFee:positive(e.avgFee??raw?.avg_fee),expectedFees:integer(e.expectedFees,0,MAX_MONEY),expectedWeight:integer(e.expectedWeight,0,MAX_BLOCK_WEIGHT),difficulty:positive(raw?.difficulty),version:integer(raw?.version,-2147483648,4294967295),bits:integer(raw?.bits,0,4294967295),nonce:integer(raw?.nonce,0,4294967295),previousblockhash:hash(raw?.previousblockhash??raw?.previous_block_hash),merkleRoot:hash(raw?.merkle_root??raw?.merkleRoot),pool:typeof pool==='string'?pool.trim().slice(0,160)||'Unknown':'Unknown'};
  }
  function connected(a,b){return !!(a&&b&&a.height===b.height+1&&a.previousblockhash&&a.previousblockhash===b.id);}
  function interval(a,b){return connected(a,b)&&Number.isFinite(a.timestampMs)&&Number.isFinite(b.timestampMs)?(a.timestampMs-b.timestampMs)/1000:NaN;}
  function summarizeWindow(blocks,count){
    const rows=blocks.slice(0,count),coverage={};
    function collect(key){const a=rows.map(b=>b[key]).filter(Number.isFinite);coverage[key]=a.length;const s=a.reduce((x,y)=>x+y,0);return {sum:a.length===rows.length&&a.length&&Number.isSafeInteger(s)?s:NaN,avg:mean(a)};}
    const tx=collect('txCount'),weight=collect('weight'),vs=collect('vsize'),fees=collect('totalFees'),reward=collect('reward');
    return {requested:count,count:rows.length,coverage,totalTx:tx.sum,avgTx:tx.avg,totalWeight:weight.sum,meanUtilization:weight.avg/MAX_BLOCK_WEIGHT*100,totalFees:fees.sum,avgFees:fees.avg,realizedFeeDensity:vs.sum>0?fees.sum/vs.sum:NaN,totalReward:reward.sum};
  }
  function blockStats(b){return {utilization:b.weight/MAX_BLOCK_WEIGHT*100,txPerVmb:b.vsize>0?b.txCount/(b.vsize/1e6):NaN,realizedFeeDensity:b.vsize>0?b.totalFees/b.vsize:NaN,avgFeePerTx:b.txCount>1?b.totalFees/(b.txCount-1):NaN,feeShare:b.reward>0&&b.totalFees<=b.reward?100*b.totalFees/b.reward:NaN};}
  function build(rawBlocks){
    const unique=new Map(),heights=new Map();for(const r of Array.isArray(rawBlocks)?rawBlocks.slice(0,100):[]){const b=normalizeBlock(r);if(!b.id||!Number.isFinite(b.height)||!Number.isFinite(b.timestampMs))continue;if(heights.has(b.height)&&heights.get(b.height)!==b.id)throw Error('conflicting block hashes at height '+b.height);if(unique.has(b.id)&&unique.get(b.id).height!==b.height)throw Error('block hash reused at different height');heights.set(b.height,b.id);if(!unique.has(b.id))unique.set(b.id,b);}
    const sorted=[...unique.values()].sort((a,b)=>b.height-a.height);if(!sorted.length)throw Error('empty valid recent block list');const blocks=[sorted[0]];for(const b of sorted.slice(1)){if(!connected(blocks.at(-1),b))break;blocks.push(b);if(blocks.length>=25)break;}
    const intervals=blocks.slice(0,-1).map((b,i)=>interval(b,blocks[i+1]));const intervals6=intervals.slice(0,6),intervals12=intervals.slice(0,12),intervals24=intervals.slice(0,24);const mean6=mean(intervals6),mean12=mean(intervals12),mean24=mean(intervals24);
    const cadence={mean6,mean12,mean24,median12:median(intervals12),stddev12:intervals12.length?Math.sqrt(mean(intervals12.map(v=>(v-mean12)**2))):NaN,fastest12:intervals12.length?Math.min(...intervals12):NaN,slowest12:intervals12.length?Math.max(...intervals12):NaN,blocksPerHour:mean12>0?3600/mean12:NaN,delta6Pct:(mean6-600)/6,delta12Pct:(mean12-600)/6,intervals6,intervals12,intervals24};
    return {schema:'zzx-block-stats-model-v3',builtAt:Date.now(),blocks,tip:blocks[0],cadence,tipStats:blockStats(blocks[0]),window6:summarizeWindow(blocks,6),window12:summarizeWindow(blocks,12),window24:summarizeWindow(blocks,24),excluded:sorted.length-blocks.length};
  }
  W.ZZXBlockStatsModel=Object.freeze({__version:3,TARGET_SECONDS,MAX_BLOCK_WEIGHT,timestampMs,subsidySat,normalizeBlock,connected,interval,blockStats,summarizeWindow,build});
})();
