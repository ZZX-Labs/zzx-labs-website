(function(){
  "use strict";
  const W=window,D=document;
  if(W.ZZXBitcoinTickerPurchasingPower?.__version>=4)return;

  const C=()=>W.ZZXBitcoinTickerConstants;
  const cache={catalog:null,pages:null,prices:null,at:0};
  const finite=W.ZZXBitcoinTickerRuntime.finite;
  const positive=v=>{const n=finite(v);return n>0?n:NaN};
  const q=(root,selector)=>root?.querySelector?.(selector)||null;
  const set=(root,selector,value)=>{
    const el=q(root,selector);
    if(el)el.textContent=value==null?"—":String(value);
  };

  function hasPrice(ref){
    return !!ref&&(positive(ref.usd)>0||positive(ref.usdMin)>0||positive(ref.usdMax)>0);
  }

  function safeSourceUrl(value){
    try{
      const url=new URL(String(value||""));
      return url.protocol==="https:"&&!url.username&&!url.password?url.href:null;
    }catch(_){return null;}
  }

  function normalizePrices(data){
    const out=new Map();
    const source=data?.prices??data?.references??data;
    if(!source||typeof source!=="object"||Array.isArray(source))return out;
    for(const [id,value] of Object.entries(source)){
      const row=typeof value==="number"?{usd:value}:value;
      if(!row||typeof row!=="object"||Array.isArray(row))continue;
      const denomination=String(row.reference_currency||data?.reference_currency||"USD").toUpperCase();
      // Explicit *_usd fields are already denominated in USD. A generic price
      // and generic bounds are accepted only when their denomination is USD.
      const usd=positive(row.usd??row.price_usd??row.value_usd??(denomination==="USD"?row.price:NaN));
      const low=positive(denomination==="USD"?row.usd_min:NaN);
      const high=positive(denomination==="USD"?row.usd_max:NaN);
      const invalidRange=Number.isFinite(low)&&Number.isFinite(high)&&low>high;
      const explicitlyUnavailable=row.status==="unavailable";
      const provider=data?.sources?.[row.source_id]||{};
      out.set(id,{
        usd:explicitlyUnavailable||invalidRange?NaN:usd,
        usdMin:explicitlyUnavailable||invalidRange?NaN:low,
        usdMax:explicitlyUnavailable||invalidRange?NaN:high,
        minInclusive:row.usd_min_inclusive!==false,
        maxInclusive:row.usd_max_inclusive!==false,
        estimated:row.estimated===true,
        source:String(row.source||row.provider||provider.name||data?.source||"local reference feed"),
        sourceUrl:safeSourceUrl(row.source_url||provider.url),
        updatedAt:row.updated_at||null,
        observationPeriod:row.observation_period||null,
        publishedAt:row.published_at||provider.published_at||null,
        checkedAt:row.checked_at||data?.as_of||null,
        referenceGeography:String(row.reference_geography||data?.reference_geography||"unspecified"),
        referenceCurrency:"USD",
        basis:String(row.reference_basis||""),
        kind:String(row.price_kind||"reference"),
        unavailableReason:invalidRange?"Invalid published price range":String(row.unavailable_reason||"No verified matching price available"),
        derived:row.derived===true,
        derivedFrom:row.derived_from||null,
        derivedFactor:positive(row.derived_factor)
      });
    }
    return out;
  }

  function mergeLegacy(map,data){
    if(!data||typeof data!=="object")return;
    const p=data.prices??data.commodities??data;

    const aliases={
      gold:["gold_usd_oz","gold","XAU"],
      silver:["silver_usd_oz","silver","XAG"],
      platinum:["platinum_usd_oz","platinum","XPT"],
      palladium:["palladium_usd_oz","palladium","XPD"],
      copper:["copper_usd_lb","copper"],
      oil:["oil_usd_barrel","crude_usd_barrel","wti_usd_barrel","oil"],
      cannabis:["cannabis_usd_oz","cannabis"]
    };

    for(const [id,keys] of Object.entries(aliases)){
      if(map.has(id))continue;

      for(const key of keys){
        const usd=positive(p?.[key]);

        if(Number.isFinite(usd)){
          map.set(id,{
            usd,
            source:String(
              data.provider||
              data.source||
              "legacy commodities"
            ),
            updatedAt:data.updated_at||null
          });
          break;
        }
      }
    }
  }

  async function load(force=false){
    const now=Date.now();

    if(
      !force &&
      cache.catalog &&
      cache.pages &&
      cache.prices &&
      now-cache.at<C().referenceTtlMs
    ){
      return {
        catalog:cache.catalog,
        pages:cache.pages,
        prices:cache.prices,
        updatedAt:cache.updatedAt||null
      };
    }

    const [catalogData,priceData,legacy]=await Promise.all([
      W.ZZXBitcoinTickerFetch.json(
        C().endpoints.referenceCatalog,{force}
      ),
      W.ZZXBitcoinTickerFetch.json(
        C().endpoints.references,
        {optional:true,force}
      ),
      W.ZZXBitcoinTickerFetch.json(
        C().endpoints.legacyCommodities,
        {optional:true,force}
      )
    ]);

    const catalog=Array.isArray(catalogData?.items)
      ? catalogData.items.filter(r=>r&&typeof r.id==="string"&&typeof r.page==="string")
      : [];

    const pages=Array.isArray(catalogData?.pages)
      ? catalogData.pages.filter(r=>r&&typeof r.id==="string").slice().sort(
          (a,b)=>Number(a.order||0)-Number(b.order||0)
        )
      : [];

    const prices=normalizePrices(priceData);
    mergeLegacy(prices,legacy);

    cache.catalog=catalog;
    cache.pages=pages;
    cache.prices=prices;
    cache.updatedAt=
      priceData?.updated_at||
      legacy?.updated_at||
      null;
    cache.at=now;

    return {
      catalog,
      pages,
      prices,
      updatedAt:cache.updatedAt
    };
  }

  function fmt(v,d=2){
    const n=finite(v);
    if(!Number.isFinite(n))return "—";
    return n.toLocaleString(undefined,{maximumFractionDigits:d});
  }

  function fmtUsd(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          style:"currency",
          currency:"USD",
          maximumFractionDigits:Math.abs(n)<1?6:Math.abs(n)<10?4:2
        })
      : "—";
  }

  function renderCard(item,ref,btcUsd){
    const card=D.createElement("article");
    card.className="bitcoin-ticker__comparative";
    card.dataset.comparative=item.id;
    if(item.restricted_reference===true)card.dataset.referencePolicy="informational-only";
    const name=D.createElement("span");
    name.className="bitcoin-ticker__comparative-name";
    name.textContent=item.name;
    const qty=D.createElement("strong");
    const detail=D.createElement("small");
    const metadata=D.createElement("small");
    const available=hasPrice(ref);
    const quote=positive(btcUsd);
    const amount=v=>fmt(v,v>=1000?0:v>=10?2:4);
    const boundAmount=(v,side)=>{
      const digits=v>=1000?0:v>=10?2:4;
      const scale=10**digits;
      return amount((side==="low"?Math.floor(v*scale):Math.ceil(v*scale))/scale);
    };
    const low=positive(ref?.usdMin),high=positive(ref?.usdMax);
    const point=positive(ref?.usd);
    card.dataset.priceStatus=available?(ref.estimated?"estimated":"reference"):"unavailable";
    if(available){
      const dollars=point>0?fmtUsd(point):low>0&&high>0
        ?`${fmtUsd(low)}–${fmtUsd(high)}`
        :high>0?`${ref.maxInclusive?"≤":"<"} ${fmtUsd(high)}`
        :`${ref.minInclusive?"≥":">"} ${fmtUsd(low)}`;
      if(quote>0){
        if(point>0){
          qty.textContent=`${ref.estimated?"≈ ":""}${amount(quote/point)} ${item.unit} / BTC`;
          const best=W.ZZXBitcoinTickerUnits.bestBtcUnit(point/quote);
          detail.textContent=`1 ${item.unit} = ${ref.estimated?"≈ ":""}${dollars} = ${fmt(best?.value,4)} ${best?.label||"BTC"}`;
        }else{
          // Price and quantity have inverse bounds; never invent a midpoint.
          const quantity=low>0&&high>0?`${boundAmount(quote/high,"low")}–${boundAmount(quote/low,"high")}`
            :high>0?`${ref.maxInclusive?"≥":">"} ${boundAmount(quote/high,"low")}`
            :`${ref.minInclusive?"≤":"<"} ${boundAmount(quote/low,"high")}`;
          qty.textContent=`${ref.estimated?"≈ ":""}${quantity} ${item.unit} / BTC`;
          detail.textContent=`1 ${item.unit}: ${dollars}${ref.estimated?" · reported estimate":""}`;
        }
      }else{
        qty.textContent="BTC quote unavailable";
        detail.textContent=`1 ${item.unit}: ${dollars}${ref.estimated?" · estimate":""}`;
      }
      metadata.dataset.referenceMetadata="";
      metadata.textContent=[ref.referenceGeography,ref.observationPeriod||ref.updatedAt||"observation date unavailable",ref.basis||item.reference_basis||ref.kind,ref.derived?"calculated equivalent":""].filter(Boolean).join(" · ");
      card.title=[item.name,ref.source,ref.publishedAt?`published ${ref.publishedAt}`:"",ref.checkedAt?`checked ${ref.checkedAt}`:"",metadata.textContent].filter(Boolean).join(" · ");
    }else{
      qty.textContent="—";
      detail.textContent=`${item.unit} · ${ref?.unavailableReason||"No verified matching price available"}`;
      metadata.textContent=item.use_evidence||item.reference_basis||"";
      card.title=[item.name,detail.textContent,item.identity_as_of?`identity evidence ${item.identity_as_of}`:"",metadata.textContent].filter(Boolean).join(" · ");
    }
    card.append(name,qty,detail,metadata);
    if(available&&ref.sourceUrl){
      const link=D.createElement("a");
      link.className="bitcoin-ticker__reference-source";
      link.href=ref.sourceUrl;link.target="_blank";link.rel="noopener noreferrer";
      link.textContent=ref.source;link.setAttribute("aria-label",`${item.name}: source, opens in a new tab`);
      card.appendChild(link);
    }
    return card;
  }

  function pageById(data,id){
    return data?.pages?.find(page=>page.id===id)||
      data?.pages?.[0]||
      null;
  }

  function activePageId(root,state,data){
    const select=q(root,"[data-reference-page-select]");
    const stored=(()=>{
      try{
        return localStorage.getItem(
          C().storage.referencePage
        );
      }catch(_){
        return null;
      }
    })();

    const candidate=
      state.referenceType||
      select?.value||
      stored||
      data?.pages?.[0]?.id||
      "";

    return pageById(data,candidate)?.id||
      data?.pages?.[0]?.id||
      "";
  }

  function renderPageNav(root,state,data,btcUsd){
    const nav=q(root,"[data-reference-page-nav]");
    if(!nav)return;

    const active=activePageId(root,state,data);
    nav.replaceChildren();

    for(const page of data.pages||[]){
      const button=D.createElement("button");
      button.type="button";
      button.className="bitcoin-ticker__reference-page-button";
      button.textContent=page.label;
      button.dataset.referencePageId=page.id;
      button.setAttribute(
        "aria-pressed",
        page.id===active?"true":"false"
      );

      button.addEventListener("click",()=>{
        setPage(root,state,page.id,state.selection?.priceUsd??btcUsd);
      });

      nav.appendChild(button);
    }
  }

  function populatePages(root,state,data,btcUsd){
    const select=q(root,"[data-reference-page-select]");
    if(!select)return;

    const active=activePageId(root,state,data);
    select.replaceChildren();

    for(const page of data.pages||[]){
      const option=D.createElement("option");
      option.value=page.id;
      option.textContent=page.label;
      select.appendChild(option);
    }

    if(select.options.length){
      select.value=[...select.options].some(
        option=>option.value===active
      )
        ? active
        : select.options[0].value;

      state.referenceType=select.value;
    }

    renderPageNav(root,state,data,btcUsd);
  }

  function setPage(root,state,pageId,btcUsd){
    const data=state.references;
    if(!data)return;

    const page=pageById(data,pageId);
    if(!page)return;

    state.referenceType=page.id;

    const select=q(root,"[data-reference-page-select]");
    if(select&&select.value!==page.id){
      select.value=page.id;
    }

    try{
      localStorage.setItem(
        C().storage.referencePage,
        page.id
      );
    }catch(_){}

    render(root,state,btcUsd);
  }

  function render(root,state,btcUsd){
    const data=state.references;
    if(!data)return;

    const grid=q(root,"[data-comparative-grid]");
    if(!grid)return;

    const pageId=activePageId(root,state,data);
    const page=pageById(data,pageId);
    if(!page)return;

    state.referenceType=page.id;

    const search=String(
      q(root,"[data-reference-search]")?.value||""
    ).trim().toLowerCase();

    const pageItems=data.catalog.filter(
      item=>item.page===page.id
    );

    const filtered=pageItems.filter(item=>{
      if(!search)return true;

      const haystack=[
        item.name,
        item.unit,
        item.page,
        ...(Array.isArray(item.tags)?item.tags:[])
      ].join(" ").toLowerCase();

      return haystack.includes(search);
    });

    grid.replaceChildren();

    let groupKey=null;
    for(const item of filtered){
      const nextGroup=String(item.group||"General");
      if(nextGroup!==groupKey){
        groupKey=nextGroup;
        const heading=D.createElement("div");
        heading.className="bitcoin-ticker__reference-group";
        heading.textContent=nextGroup;
        grid.appendChild(heading);
      }
      grid.appendChild(
        renderCard(
          item,
          data.prices.get(item.id),
          btcUsd
        )
      );
    }

    const pricedOnPage=pageItems.filter(
      item=>hasPrice(data.prices.get(item.id))
    ).length;

    const totalPriced=data.catalog.filter(
      item=>hasPrice(data.prices.get(item.id))
    ).length;

    set(root,"[data-reference-title]",page.label);
    set(
      root,
      "[data-reference-description]",
      page.description||""
    );
    set(
      root,
      "[data-reference-page-status]",
      `${page.label} · ${filtered.length}/${pageItems.length} items · USD references; geography per item`
    );
    set(
      root,
      "[data-comparatives-state]",
      `${pricedOnPage}/${pageItems.length} with price references on page · `+
      `${totalPriced}/${data.catalog.length} total`
    );

    set(
      root,
      "[data-commodity-source]",
      pricedOnPage
        ? `${pricedOnPage} dated references on this page · averages, bounds and estimates are labeled`
        : "Verified price references unavailable for this page"
    );

    set(
      root,
      "[data-commodity-updated]",
      data.updatedAt&&Number.isFinite(Date.parse(data.updatedAt))
        ? `snapshot assembled ${new Date(data.updatedAt).toISOString().slice(0,10)} · observation periods shown per item`
        : "reference timestamp unavailable"
    );

    renderPageNav(root,state,data,btcUsd);
  }

  function navigation(sourcePages){
    const pages=(Array.isArray(sourcePages)&&sourcePages.length
      ? sourcePages
      : cache.pages||[]
    ).slice().sort((a,b)=>Number(a.order||0)-Number(b.order||0));
    return [
      {id:"reference-markets",label:"Conversions",panel:"references",referencePage:pages[0]?.id||"tobacco"},
      ...pages.map(page=>({
        id:`ref-${page.id}`,
        label:page.label,
        panel:"references",
        referencePage:page.id
      }))
    ];
  }

  function mount(root,state){const owner=W.ZZXBitcoinTickerRuntime.scope(root,"purchasing-power");let timer;owner.listen(q(root,"[data-reference-search]"),"input",()=>{W.clearTimeout(timer);timer=W.setTimeout(()=>{if(!owner.disposed&&state.references&&state.selection)render(root,state,state.selection.priceUsd);},120);});owner.add(()=>W.clearTimeout(timer));owner.listen(q(root,"[data-reference-page-select]"),"change",event=>{if(state.references&&state.selection)setPage(root,state,event.currentTarget.value,state.selection.priceUsd);});return owner.destroy;}

  async function update(root,state,btcUsd,force=false){
    const next=await load(force);if(state.disposed||!root.isConnected)return next;
    if(next.catalog!==state.references?.catalog||next.pages!==state.references?.pages){
      state.references=next;
      populatePages(root,state,state.references,btcUsd);
    }
    state.references=next;render(root,state,btcUsd);
    return state.references;
  }

  const api=Object.freeze({
    __version:4,
    load,render,populatePages,setPage,navigation,mount,update
  });
  W.ZZXBitcoinTickerPurchasingPower=api;
  W.ZZXBitcoinTickerReferences=api;
})();
