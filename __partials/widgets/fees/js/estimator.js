// __partials/widgets/fees/js/estimator.js
(function(){
  "use strict";

  const W=window;
  if(W.ZZXFeesEstimator?.__version>=5)return;

  const QUANTUM=null; // Kept for API compatibility; upstream recommendations are never quantized.
  const BLOCK_MINUTES=10;

  const ORDER=Object.freeze([
    "min",
    "economy",
    "low",
    "mid",
    "high",
    "fast",
    "instant"
  ]);

  const SOURCE_ORDER=Object.freeze([
    "min",
    "economy",
    "low",
    "fast",
    "instant"
  ]);

  const FIRST_CONFIRMATION_MINUTES=Object.freeze({
    instant:10,
    fast:30,
    high:40,
    mid:50,
    low:60,
    economy:180,
    min:1440
  });

  function finite(v){
    if(v==null||typeof v==="boolean"||(typeof v==="string"&&!v.trim()))return NaN;
    const n=Number(v);
    return Number.isFinite(n)?n:NaN;
  }

  function positiveOrZero(v){
    const n=finite(v);
    return Number.isFinite(n)&&n>=0?n:NaN;
  }

  function sourceBase(rec){
    return {
      instant:positiveOrZero(rec?.fastestFee),
      fast:positiveOrZero(rec?.halfHourFee),
      low:positiveOrZero(rec?.hourFee),
      economy:positiveOrZero(rec?.economyFee),
      min:positiveOrZero(rec?.minimumFee)
    };
  }

  function finiteValues(obj){
    return Object.values(obj).filter(Number.isFinite);
  }

  function buildRanges(tiers){
    const ranges={};

    ORDER.forEach((key,index)=>{
      ranges[key]={
        lo:index>0?tiers[ORDER[index-1]]:tiers[key],
        hi:index<ORDER.length-1?tiers[ORDER[index+1]]:tiers[key]
      };
    });

    return ranges;
  }

  function build(rec){
    const raw=sourceBase(rec),sourceValues=SOURCE_ORDER.map(key=>raw[key]).filter(Number.isFinite);
    if(!sourceValues.length)throw new Error("No usable public fee recommendations");
    const tiers={...raw},origins=Object.fromEntries(SOURCE_ORDER.map(key=>[key,Number.isFinite(raw[key])?"source":"unavailable"]));
    // Keep all five upstream rates exactly, including ties and fractional values.
    // High/Mid are explicitly labeled local estimates between 30-minute and 1-hour recommendations.
    const fast=raw.fast,low=raw.low;
    tiers.high=Number.isFinite(fast)&&Number.isFinite(low)?fast+(low-fast)/3:NaN;
    tiers.mid=Number.isFinite(fast)&&Number.isFinite(low)?fast+2*(low-fast)/3:NaN;
    origins.high=origins.mid="derived";
    return {raw,base:{...raw},tiers,origins,ranges:buildRanges(tiers),
      mean:sourceValues.reduce((a,b)=>a+b,0)/sourceValues.length,sourceValues,
      normalizedSourceValues:sourceValues.slice(),order:[...ORDER],quantumSatVB:null,
      sourceBounds:{min:Math.min(...sourceValues),max:Math.max(...sourceValues)}};
  }

  function convertSatVB(value,unit){
    const n=finite(value);
    if(!Number.isFinite(n))return NaN;

    if(unit==="btc")return n/1e8;
    if(unit==="msat")return n*1000;
    if(unit==="usat")return n*1e6;
    return n;
  }

  function roundedRate(value){
    const n=finite(value);
    return Number.isFinite(n)?Math.ceil(n-1e-12):NaN;
  }

  function transaction(vbytes,satVB,priceUsd){
    const rawSize=finite(vbytes);
    const rate=finite(satVB);

    if(!Number.isFinite(rawSize)||rawSize<=0||!Number.isFinite(rate)||rate<0){
      return null;
    }

    const size=Math.max(1,Math.ceil(rawSize));
    const sats=Math.ceil((size*rate)-1e-12);
    const btc=sats/1e8;
    const usd=Number.isFinite(finite(priceUsd))?btc*finite(priceUsd):NaN;

    return {
      vbytes:size,
      satVB:rate,
      roundedSatVB:roundedRate(rate),
      sats,
      btc,
      usd,
      effectiveSatVB:sats/size
    };
  }

  function interpolateRate(tiers,targetMinutes){
    const target=Math.max(BLOCK_MINUTES,finite(targetMinutes));
    if(!Number.isFinite(target))return {rateSatVB:NaN};

    const points=[
      ["instant",FIRST_CONFIRMATION_MINUTES.instant],
      ["fast",FIRST_CONFIRMATION_MINUTES.fast],
      ["high",FIRST_CONFIRMATION_MINUTES.high],
      ["mid",FIRST_CONFIRMATION_MINUTES.mid],
      ["low",FIRST_CONFIRMATION_MINUTES.low],
      ["economy",FIRST_CONFIRMATION_MINUTES.economy],
      ["min",FIRST_CONFIRMATION_MINUTES.min]
    ].filter(([key])=>Number.isFinite(tiers[key]));
    if(!points.length)return {rateSatVB:NaN};

    if(target<=points[0][1]){
      return {
        rateSatVB:tiers[points[0][0]],
        lowerKey:points[0][0],
        upperKey:points[0][0]
      };
    }

    for(let i=1;i<points.length;i++){
      const [slowKey,slowMinutes]=points[i];
      const [fastKey,fastMinutes]=points[i-1];

      if(target<=slowMinutes){
        const fastRate=tiers[fastKey];
        const slowRate=tiers[slowKey];
        const fraction=(target-fastMinutes)/(slowMinutes-fastMinutes);
        const interpolated=fastRate+((slowRate-fastRate)*fraction);

        return {
          rateSatVB:interpolated,
          lowerKey:slowKey,
          upperKey:fastKey
        };
      }
    }

    return {
      rateSatVB:tiers[points.at(-1)[0]],
      lowerKey:"min",
      upperKey:"min"
    };
  }

  function plan(model,totalMinutes,confirmations,policy="auto"){
    if(!model?.tiers)return null;

    const requested=Math.max(
      BLOCK_MINUTES,
      Math.round(finite(totalMinutes)||30)
    );

    const conf=Math.min(
      144,
      Math.max(1,Math.round(finite(confirmations)||1))
    );

    const minimumPracticalMinutes=conf*BLOCK_MINUTES;
    const depthMinutes=Math.max(0,(conf-1)*BLOCK_MINUTES);
    const constrained=requested<minimumPracticalMinutes;

    const firstConfirmationTargetMinutes=Math.max(
      BLOCK_MINUTES,
      requested-depthMinutes
    );

    if(policy!=="auto"&&Number.isFinite(model.tiers[policy])){
      return {
        policy,
        rateSatVB:model.tiers[policy],
        roundedSatVB:roundedRate(model.tiers[policy]),
        bandLabel:policy,
        confirmations:conf,
        requestedTotalMinutes:requested,
        minimumPracticalMinutes,
        depthMinutes,
        firstConfirmationTargetMinutes,
        constrained
      };
    }

    const interpolation=interpolateRate(
      model.tiers,
      firstConfirmationTargetMinutes
    );

    if(!Number.isFinite(interpolation.rateSatVB))return null;
    const bandLabel=interpolation.lowerKey===interpolation.upperKey
      ? interpolation.upperKey
      : `${interpolation.upperKey}→${interpolation.lowerKey}`;

    return {
      policy:"auto",
      rateSatVB:interpolation.rateSatVB,
      roundedSatVB:roundedRate(interpolation.rateSatVB),
      bandLabel,
      confirmations:conf,
      requestedTotalMinutes:requested,
      minimumPracticalMinutes,
      depthMinutes,
      firstConfirmationTargetMinutes,
      constrained,
      upperKey:interpolation.upperKey,
      lowerKey:interpolation.lowerKey
    };
  }

  W.ZZXFeesEstimator=Object.freeze({
    __version:5,
    QUANTUM,
    BLOCK_MINUTES,
    ORDER,
    SOURCE_ORDER,
    FIRST_CONFIRMATION_MINUTES,
    build,
    convertSatVB,
    roundedRate,
    transaction,
    plan,
    interpolateRate
  });
})();
