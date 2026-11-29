// __partials/widgets/themarketbtccreated/js/model.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXTheMarketBTCCreatedModel?.__version>=5)return;

  const HALVING=210000;
  const TARGET_SECONDS=600;
  const SUPPLY_LIMIT=21000000;

  const M=W.ZZXWidgetBitcoinMath;
  const finite=M.finite;

  function positive(v,label){
    const n=finite(v);
    if(!(n>0))throw new Error(`${label} must be positive`);
    return n;
  }

  function nonnegative(v,label){
    const n=finite(v);
    if(!(n>=0))throw new Error(`${label} must be non-negative`);
    return n;
  }

  function networkFromHeight(height,supply,now=Date.now()){
    let h;try{h=M.height(height);}catch(_){return null;}
    const era=Math.floor(h/HALVING),reward=Number(M.subsidy(h))/1e8;
    const nextHalving=reward>0?Math.min((era+1)*HALVING,M.ZERO_SUBSIDY_HEIGHT):null;
    const blocksRemaining=nextHalving===null?0:Math.max(0,nextHalving-h);
    const countdown=nextHalving===null?NaN:blocksRemaining*TARGET_SECONDS;
    const remaining=Number(M.TERMINAL_SATS-M.issued(h))/1e8;
    const terminal=Number(M.TERMINAL_SATS)/1e8;
    const estimatedAt=now+countdown*1000;
    return {height:h,remaining,remainingPct:remaining/terminal*100,
      minedYear:365.2425*86400/TARGET_SECONDS*reward,reward,
      nextReward:nextHalving===null?0:Number(M.subsidy(nextHalving))/1e8,
      nextHalving,blocksRemaining,countdown,
      halvingAt:Number.isFinite(estimatedAt)&&Math.abs(estimatedAt)<=8640000000000000?new Date(estimatedAt).toISOString():""};
  }

  function normalize(data){
    if(!data||typeof data!=="object"){
      throw new Error("invalid TheMarketBTCCreated payload");
    }

    const source=String(data.source||"");
    const isV3=source==="zzx_themarketbtccreated_deadopop_v3";
    const isV2=source==="zzx_themarketbtccreated_deadopop_v2";

    if(!isV3&&!isV2){
      throw new Error(
        `unsupported TheMarketBTCCreated schema: ${source||"missing source"}`
      );
    }

    const i=data.inputs||{};
    const o=data.outputs||{};
    const net=data.network||{};

    const globalCap=positive(
      i.current_global_crypto_market_cap_usd,
      "global market cap"
    );

    const btcCap=positive(
      i.current_bitcoin_market_cap_usd,
      "BTC market cap"
    );

    const spot=positive(
      i.spot_btc_price_usd,
      "BTC spot"
    );

    const supply=positive(
      i.btc_circulating_supply,
      "BTC circulating supply"
    );

    const deadLoss=nonnegative(
      i.deadopop_cumulative_estimated_value_lost_usd,
      "DeadOPop cumulative loss"
    );

    if(btcCap>globalCap)throw new Error("BTC market cap exceeds global market cap");
    if(supply>21000000)throw new Error("Circulating supply exceeds nominal Bitcoin cap");

    const shitcoinCap=Number.isFinite(finite(
      i.current_non_bitcoin_market_cap_usd
    ))
      ? finite(i.current_non_bitcoin_market_cap_usd)
      : Math.max(0,globalCap-btcCap);

    if(shitcoinCap<0||shitcoinCap>globalCap)throw new Error("Invalid non-BTC market cap");

    const theoretical=globalCap/supply;
    const adjusted=(globalCap+deadLoss)/supply;

    const deltaUSD=theoretical-spot;
    const deltaPct=(deltaUSD/spot)*100;
    const totalDeltaUSD=adjusted-spot;
    const totalDeltaPct=(totalDeltaUSD/spot)*100;

    const capturePct=(btcCap/(globalCap+deadLoss))*100;
    const inverseCapturePct=100-capturePct;

    const deadTotal=finite(i.deadopop_total_dead_coins);
    const deadValued=finite(i.deadopop_valued_dead_coins);
    const deadUnvalued=finite(i.deadopop_unvalued_dead_coins);

    let deadCoverage=finite(i.deadopop_valuation_coverage_percent);

    if(
      !Number.isFinite(deadCoverage) &&
      Number.isFinite(deadTotal) &&
      deadTotal>0 &&
      Number.isFinite(deadValued)
    ){
      deadCoverage=(deadValued/deadTotal)*100;
    }

    for(const count of [deadTotal,deadValued,deadUnvalued]){
      if(Number.isFinite(count)&&(!Number.isInteger(count)||count<0))throw new Error("Invalid DeadOPop coin count");
    }
    if(Number.isFinite(deadTotal)&&Number.isFinite(deadValued)&&deadValued>deadTotal)throw new Error("DeadOPop valued count exceeds total");
    if(Number.isFinite(deadCoverage)&&(deadCoverage<0||deadCoverage>100))throw new Error("Invalid DeadOPop coverage");
    const network=networkFromHeight(net.block_height,supply)||{
      height:NaN,remaining:NaN,remainingPct:NaN,minedYear:NaN,reward:NaN,nextReward:NaN,
      nextHalving:NaN,blocksRemaining:NaN,halvingAt:"",countdown:NaN
    };

    return {
      schemaVersion:isV3?"v3":"v2-compat",
      updatedAt:String(data.updated_at||""),
      modelName:String(data.model?.name||"TheMarketBTCCreated + DeadOPop"),
      warning:String(
        data.model?.warning||
        "Appraisal/accounting model, not a prediction of spot price."
      ),
      marketSource:String(data.market_data_source||"unknown"),
      blockSource:String(data.block_data_source||"unknown"),

      globalCap,
      btcCap,
      shitcoinCap,
      deadLoss,
      deadTotal,
      deadValued,
      deadUnvalued,
      deadCoverage,

      spot,
      supply,
      theoretical,adjusted,deltaUSD,deltaPct,invDeltaPct:-deltaPct,
      totalDeltaUSD,totalDeltaPct,invTotalDeltaPct:-totalDeltaPct,
      capturePct,inverseCapturePct,multiple:adjusted/spot,

      network
    };
  }

  W.ZZXTheMarketBTCCreatedModel=Object.freeze({
    __version:5,
    normalize,
    networkFromHeight
  });
})();
