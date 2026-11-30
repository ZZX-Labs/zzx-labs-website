(function(){
  "use strict";
  const W=window,D=document;
  if(W.ZZXBitcoinTickerNationalBalances?.__version>=4)return;

  const cache={data:null,at:0,attemptAt:0};
  const finite=W.ZZXBitcoinTickerRuntime.finite;
  const positive=v=>{const n=finite(v);return n>=0?n:NaN};
  const q=(root,selector)=>root?.querySelector?.(selector)||null;
  const set=(root,selector,value)=>{
    const el=q(root,selector);
    if(el)el.textContent=value==null?"—":String(value);
  };

  function normalizeCountries(data){
    const rows=Array.isArray(data?.countries)?data.countries:[];

    return rows
      .filter(row=>row&&typeof row==="object")
      .map(row=>({
        code:String(row.code??row.iso2??"").toUpperCase(),
        iso3:String(row.iso3??"").toUpperCase(),
        name:String(row.name??row.country??row.code??"Unknown")
      }))
      .filter(row=>row.code)
      .sort((a,b)=>a.name.localeCompare(b.name));
  }

  function balanceMap(data){
    const rows=Array.isArray(data?.countries)?data.countries:[];
    const map=new Map();

    for(const row of rows){
      if(!row||typeof row!=="object")continue;

      const code=String(row.code??row.iso2??"").toUpperCase();
      if(!code)continue;

      const total=positive(
        row.balance_assets_usd??
        row.reserve_assets_usd??
        row.assets_usd
      );

      const exGold=positive(
        row.reserve_assets_ex_gold_usd
      );

      let gold=positive(
        row.implied_gold_component_usd
      );

      if(
        !Number.isFinite(gold) &&
        Number.isFinite(total) &&
        Number.isFinite(exGold)
      ){
        gold=Math.max(0,total-exGold);
      }

      map.set(code,{
        code,
        iso3:String(row.iso3??"").toUpperCase(),
        name:String(row.name??row.country??code),
        available:Number.isFinite(total)&&row.available!==false,
        assetsUsd:Number.isFinite(total)?total:NaN,
        reservesExGoldUsd:Number.isFinite(exGold)?exGold:NaN,
        impliedGoldUsd:Number.isFinite(gold)?gold:NaN,
        source:String(
          row.source??data?.source??"local sovereign balance mirror"
        ),
        method:String(row.method??""),
        recordYear:row.record_year??null,
        recordDate:String(
          row.record_date??row.updated_at??data?.updated_at??""
        )
      });
    }

    return map;
  }

  function tradeMap(data){
    const rows=Array.isArray(data?.countries)?data.countries:[];
    const map=new Map();
    for(const row of rows){
      if(!row||typeof row!=="object")continue;
      const code=String(row.code??row.iso2??"").toUpperCase();
      if(!code)continue;
      const exportsUsd=finite(row.exports_usd);
      const importsUsd=finite(row.imports_usd);
      const reported=finite(row.trade_balance_usd);
      const tradeBalanceUsd=Number.isFinite(reported)?reported:Number.isFinite(exportsUsd)&&Number.isFinite(importsUsd)?exportsUsd-importsUsd:NaN;
      map.set(code,{
        tradeAvailable:row.available!==false &&
          exportsUsd>=0 &&
          importsUsd>=0,
        exportsUsd:exportsUsd>=0?exportsUsd:NaN,
        importsUsd:importsUsd>=0?importsUsd:NaN,
        tradeBalanceUsd,
        tradeStatus:String(row.trade_status||"unavailable"),
        tradeSource:String(row.source||data?.source||"World Bank WDI"),
        tradeMethod:String(row.method||""),
        tradeRecordYear:row.record_year??null,
        tradeRecordDate:String(row.record_date??data?.updated_at??"")
      });
    }
    return map;
  }

  async function load(force=false){
    const now=Date.now();
    if(!force&&cache.data&&now-cache.attemptAt<30000)return cache.data;

    if(
      !force &&
      cache.data &&
      now-cache.at<(cache.data.some(r=>r.available||r.tradeAvailable)?W.ZZXBitcoinTickerConstants.sovereignTtlMs:30000)
    ){
      return cache.data;
    }

    cache.attemptAt=now;
    const [registry,balanceData,tradeData]=await Promise.all([
      W.ZZXBitcoinTickerFetch.json(
        W.ZZXBitcoinTickerConstants.endpoints.sovereignCountries,
        {optional:true,force}
      ),
      W.ZZXBitcoinTickerFetch.json(
        W.ZZXBitcoinTickerConstants.endpoints.balances,
        {optional:true,force}
      ),
      W.ZZXBitcoinTickerFetch.json(
        W.ZZXBitcoinTickerConstants.endpoints.trade,
        {optional:true,force}
      )
    ]);

    const balances=balanceData?balanceMap(balanceData):new Map((cache.data||[]).map(r=>[r.code,{...r,stale:true}]));
    const trades=tradeData?tradeMap(tradeData):new Map((cache.data||[]).map(r=>[r.code,{tradeAvailable:r.tradeAvailable,exportsUsd:r.exportsUsd,importsUsd:r.importsUsd,tradeBalanceUsd:r.tradeBalanceUsd,tradeStatus:r.tradeStatus,tradeSource:r.tradeSource,tradeMethod:r.tradeMethod,tradeRecordYear:r.tradeRecordYear,tradeRecordDate:r.tradeRecordDate,stale:true}]));
    const countries=[...new Map([
      ...normalizeCountries(balanceData),...normalizeCountries(tradeData),
      ...normalizeCountries(registry)
    ].map(row=>[row.code,row])).values()].sort((a,b)=>a.name.localeCompare(b.name));

    const rows=countries.map(country=>{
      const balance=balances.get(country.code);
      const trade=trades.get(country.code)||{
        tradeAvailable:false,
        exportsUsd:NaN,
        importsUsd:NaN,
        tradeBalanceUsd:NaN,
        tradeStatus:"unavailable",
        tradeSource:"No matching public imports/exports estimate in local mirror",
        tradeMethod:"",
        tradeRecordYear:null,
        tradeRecordDate:""
      };

      return balance
        ? {...country,...balance,...trade,name:country.name}
        : {
            ...country,
            available:false,
            assetsUsd:NaN,
            reservesExGoldUsd:NaN,
            impliedGoldUsd:NaN,
            source:"No public reserve-assets estimate in local mirror",
            method:"",
            recordYear:null,
            recordDate:"",
            ...trade
          };
    });

    if(!rows.length){
      for(const row of balances.values())rows.push(row);
      rows.sort((a,b)=>a.name.localeCompare(b.name));
    }

    cache.data=rows;
    cache.at=now;
    return rows;
  }

  function populate(root,rows){
    const select=q(root,"[data-balance-country]");
    if(!select)return;

    const stored=(()=>{
      try{
        return localStorage.getItem(
          W.ZZXBitcoinTickerConstants.storage.balanceCountry
        );
      }catch(_){
        return null;
      }
    })();

    const current=stored||select.value||"US";
    select.replaceChildren();

    for(const row of rows){
      const option=D.createElement("option");
      option.value=row.code||row.name;
      option.textContent=row.name;
      option.dataset.available=row.available?"true":"false";
      select.appendChild(option);
    }

    if(!select.options.length){
      const option=D.createElement("option");
      option.value="";
      option.textContent="sovereign balance country registry unavailable";
      select.appendChild(option);
      return;
    }

    select.value=[...select.options].some(
      option=>option.value===current
    )
      ? current
      : ([...select.options].some(option=>option.value==="US")
          ? "US"
          : select.options[0].value);
  }

  function fmtUsd(value){
    const n=finite(value);
    if(!Number.isFinite(n))return "—";

    return n.toLocaleString(undefined,{
      style:"currency",
      currency:"USD",
      notation:Math.abs(n)>=1e9?"compact":"standard",
      maximumFractionDigits:2
    });
  }

  function render(root,rows,height,issuedSats){
    const select=q(root,"[data-balance-country]");
    const row=rows.find(
      item=>(item.code||item.name)===(select?.value||"")
    )||rows[0];

    const issuedBtc=
      typeof issuedSats==="bigint"
        ? Number(issuedSats)/1e8
        : NaN;

    const terminal=
      W.ZZXBitcoinTickerConstants.terminalSupplyBtc;

    if(!row){
      set(root,"[data-balance-total]","—");
      set(
        root,
        "[data-balance-source]",
        "sovereign reserve-assets data unavailable"
      );
      return;
    }

    if(!row.available||!Number.isFinite(row.assetsUsd)){
      set(
        root,
        "[data-balance-total]",
        `${row.name}: data unavailable`
      );
      set(root,"[data-balance-ex-gold]","—");
      set(root,"[data-balance-gold]","—");
      set(root,"[data-balance-per-issued]","—");
      set(root,"[data-balance-per-terminal]","—");
      set(root,"[data-issued-per-balance-dollar]","—");
      set(root,"[data-terminal-per-balance-dollar]","—");
      set(
        root,
        "[data-balance-source]",
        `${row.source||"No public reserve-assets estimate"}`+
        (row.recordYear?` · ${row.recordYear}`:"")
      );
      set(root,"[data-balance-exports]",fmtUsd(row.exportsUsd));
      set(root,"[data-balance-imports]",fmtUsd(row.importsUsd));
      set(root,"[data-balance-trade]",Number.isFinite(row.tradeBalanceUsd)?fmtUsd(row.tradeBalanceUsd):"—");
      set(root,"[data-balance-trade-status]",row.tradeAvailable?`${row.tradeStatus} · ${row.tradeRecordYear||""}`:"trade data unavailable");
      return;
    }

    const perIssued=
      issuedBtc>0?row.assetsUsd/issuedBtc:NaN;

    const perTerminal=
      row.assetsUsd/terminal;

    const issuedPerDollar=
      issuedBtc>0?issuedBtc/row.assetsUsd:NaN;

    const terminalPerDollar=
      terminal/row.assetsUsd;

    set(
      root,
      "[data-balance-total]",
      `${row.name}: ${fmtUsd(row.assetsUsd)} reserve assets`
    );

    set(
      root,
      "[data-balance-ex-gold]",
      fmtUsd(row.reservesExGoldUsd)
    );

    set(
      root,
      "[data-balance-gold]",
      fmtUsd(row.impliedGoldUsd)
    );

    set(root,"[data-balance-exports]",fmtUsd(row.exportsUsd));
    set(root,"[data-balance-imports]",fmtUsd(row.importsUsd));
    set(
      root,
      "[data-balance-trade]",
      Number.isFinite(row.tradeBalanceUsd)
        ? fmtUsd(row.tradeBalanceUsd)
        : "—"
    );
    set(
      root,
      "[data-balance-trade-status]",
      row.tradeAvailable
        ? `${row.tradeStatus} · ${row.tradeRecordYear||row.tradeRecordDate||"year unavailable"}`
        : "trade data unavailable"
    );

    set(
      root,
      "[data-balance-per-issued]",
      fmtUsd(perIssued)
    );

    set(
      root,
      "[data-balance-per-terminal]",
      fmtUsd(perTerminal)
    );

    set(
      root,
      "[data-issued-per-balance-dollar]",
      Number.isFinite(issuedPerDollar)
        ? `${issuedPerDollar.toExponential(8)} BTC / $1`
        : "—"
    );

    set(
      root,
      "[data-terminal-per-balance-dollar]",
      Number.isFinite(terminalPerDollar)
        ? `${terminalPerDollar.toExponential(8)} BTC / $1`
        : "—"
    );

    const methodology=[
      row.source,
      row.stale?"retained data · refresh unavailable":"",
      row.method,
      row.recordDate||row.recordYear
    ].filter(Boolean).join(" · ");

    set(
      root,
      "[data-balance-source]",
      methodology||
      "sovereign reserve-assets data unavailable"
    );

    set(
      root,
      "[data-balance-proxy-note]",
      "Reserve-assets proxy only; not total sovereign wealth or private-sector assets"
    );

    set(
      root,
      "[data-balance-chain-height]",
      Number.isFinite(Number(height))
        ? `height ${Number(height).toLocaleString()}`
        : "height unavailable"
    );
  }

  function mount(root,state){const owner=W.ZZXBitcoinTickerRuntime.scope(root,"national-balances");owner.listen(root.querySelector("[data-balance-country]"),"change",event=>{try{W.localStorage.setItem(W.ZZXBitcoinTickerConstants.storage.balanceCountry,event.currentTarget.value);}catch(_){}if(state.balances)render(root,state.balances,state.chainHeight,state.issuedSats);});return owner.destroy;}

  async function update(root,state,height,issued,force=false){
    const rows=await load(force);
    if(state.disposed||!root.isConnected)return rows;
    if(rows!==state.balances){
      state.balances=rows;
      populate(root,state.balances);
    }
    render(root,state.balances,height,issued);
    return state.balances;
  }

  const api=Object.freeze({
    __version:4,load,populate,render,mount,update
  });
  W.ZZXBitcoinTickerNationalBalances=api;
  W.ZZXBitcoinTickerBalances=api;
})();
