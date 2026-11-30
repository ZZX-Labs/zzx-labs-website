(function(){
  "use strict";
  const W=window;
  if(W.ZZXBitcoinTickerUnits?.__version>=9)return;

  /*
   * Canonical Bitcoin denomination ladder.
   * btc = number of BTC represented by one displayed unit.
   *
   * 1 Ksat = 1,000 sat = 0.00001 BTC = 10 μBTC.
   * 1 msat = 0.001 sat.
   * 1 μsat = 0.000001 sat (display/accounting only; not an on-chain unit).
   */
  const units=Object.freeze([
    {id:"kbtc",label:"1 KBTC",code:"KBTC",btc:1e3},
    {id:"btc", label:"1 BTC", code:"BTC", btc:1},
    {id:"mbtc",label:"1 mBTC",code:"mBTC",btc:1e-3},
    {id:"ksat",label:"1 Ksat",code:"Ksat",btc:1e-5},
    {id:"ubtc",label:"1 μBTC",code:"μBTC",btc:1e-6},
    {id:"sat", label:"1 sat", code:"sat", btc:1e-8},
    {id:"msat",label:"1 msat",code:"msat",btc:1e-11},
    {id:"usat",label:"1 μsat",code:"μsat",btc:1e-14,displayOnly:true}
  ]);

  const finite=W.ZZXBitcoinTickerRuntime.finite;

  function value(pricePerBtc,unit){
    const p=finite(pricePerBtc);
    const factor=finite(unit?.btc);return Number.isFinite(p)&&factor>0?p*factor:NaN;
  }

  function bestBtcUnit(btcAmount){
    const amount=finite(btcAmount);
    const a=Math.abs(amount);
    if(!Number.isFinite(a))return null;
    if(a===0)return {label:"BTC",value:0};

    const candidates=[
      {label:"KBTC",factor:1e-3},
      {label:"BTC",factor:1},
      {label:"mBTC",factor:1e3},
      {label:"Ksat",factor:1e5},
      {label:"μBTC",factor:1e6},
      {label:"sat",factor:1e8},
      {label:"msat",factor:1e11},
      {label:"μsat",factor:1e14}
    ];

    for(const c of candidates){
      const v=a*c.factor;
      if(v>=1&&v<1000000)return {label:c.label,value:amount*c.factor};
    }

    const last=candidates[candidates.length-1];
    return {label:last.label,value:amount*last.factor};
  }

  W.ZZXBitcoinTickerUnits=Object.freeze({
    __version:9,
    units,
    value,
    bestBtcUnit
  });
})();
