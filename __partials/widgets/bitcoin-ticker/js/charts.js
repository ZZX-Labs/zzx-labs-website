(function(){
  'use strict';
  const W=window,D=document;
  if(W.ZZXBitcoinTickerCharts?.__version>=6)return;
  const R=()=>W.ZZXBitcoinTickerRuntime;
  const q=(root,s)=>root.querySelector(s);
  const dataKey=root=>['source','timeframe','resolution'].map(n=>q(root,`[data-chart-${n}]`)?.value||'').join('|');
  const key=root=>dataKey(root)+'|'+(q(root,'[data-chart-recipe]')?.value||'');
  const stored=()=>{try{return localStorage.getItem('zzx:ticker:chart-preset:v2')||'';}catch(_){return '';}};
  const store=id=>{try{localStorage.setItem('zzx:ticker:chart-preset:v2',id);}catch(_){}};
  function visible(root){return R().visible(root)&&!q(root,'[data-panel="charts"]')?.hidden;}
  function themed(root,recipe){
    const css=W.getComputedStyle(q(root,'[data-bitcoin-ticker]')||root),get=(keys,fallback)=>{for(const k of keys){const v=css.getPropertyValue(k).trim();if(v)return v;}return fallback;};
    return {...recipe,stroke:recipe.stroke||get(['--zzx-accent'],'#c0d674'),accent:recipe.accent||get(['--zzx-accent-alt'],'#e6a42b'),negative:get(['--zzx-error'],'#d67474'),muted:get(['--zzx-muted'],'#929c87'),text:get(['--zzx-text'],'#dfe7cc'),grid:get(['--zzx-border-soft'],'rgba(150,160,140,.16)'),background:get(['--zzx-bg-deep'],'#0b0d0a')};
  }
  function recipeFor(root,state){return state.recipes.find(r=>r.id===q(root,'[data-chart-recipe]')?.value)||state.recipes[0];}
  function range(root,state){const p=state.chart?.points||[];R().text(root,'[data-chart-range]',p.length?new Date(p[0].t).toLocaleString()+' — '+new Date(p.at(-1).t).toLocaleString():'—');}
  async function ensure(){
    if(Number(W.ZZXHistoryClient?.__version||0)<8)await R().script('/__partials/widgets/_shared/zzx-history-client.js','ZZXHistoryClient',8);
    if(Number(W.ZZXChartEngine?.__version||0)<5)await R().script('/__partials/widgets/_shared/zzx-chart-engine.js','ZZXChartEngine',5);
    if(!W.ZZXBitcoinTickerChartEngine?.Chart)await R().script('/__partials/widgets/bitcoin-ticker/js/chart-engine.js','ZZXBitcoinTickerChartEngine',1);
  }
  function option(select,id,label){const o=D.createElement('option');o.value=id;o.textContent=label;select.append(o);return o;}
  function curation(root,state){
    const controls=q(root,'.bitcoin-ticker__chart-controls'),stage=q(root,'.bitcoin-ticker__chart-stage');if(!controls||!stage||state.curationMounted)return;state.curationMounted=true;
    const bar=D.createElement('div');bar.className='bitcoin-ticker__chart-curation';
    const label=D.createElement('label'),caption=D.createElement('span');caption.textContent='Analytical family';
    const select=D.createElement('select');select.dataset.chartFamily='';select.setAttribute('aria-label','Chart analytical family');option(select,'all','All analytical families');
    for(const group of [...new Set(state.recipes.filter(r=>r.collection!=='advanced').map(r=>r.group))])option(select,group,group);
    label.append(caption,select);
    const toggleLabel=D.createElement('label');toggleLabel.className='bitcoin-ticker__chart-advanced';
    const toggle=D.createElement('input');toggle.type='checkbox';toggle.dataset.chartAdvanced='';
    const toggleText=D.createElement('span');toggleText.textContent=`Show ${state.recipes.filter(r=>r.collection==='advanced').length} advanced presets`;toggleLabel.append(toggle,toggleText);
    bar.append(label,toggleLabel);controls.before(bar);
    const story=D.createElement('section');story.className='bitcoin-ticker__chart-story';story.dataset.chartStory='';
    const title=D.createElement('strong');title.dataset.chartPurpose='';
    const description=D.createElement('p');description.dataset.chartDescription='';
    const legend=D.createElement('div');legend.className='bitcoin-ticker__chart-legend';legend.dataset.chartLegend='';
    const notes=D.createElement('p');notes.className='bitcoin-ticker__chart-notes';notes.dataset.chartNotes='';notes.setAttribute('role','status');
    story.append(title,description,legend,notes);stage.before(story);
    state.owner.add(()=>{bar.remove();story.remove();});
    state.owner.listen(select,'change',()=>{if(select.value!=='all')toggle.checked=false;populateRecipes(root,state);applyRecipe(root,state);});
    state.owner.listen(toggle,'change',()=>{if(toggle.checked)select.value='all';populateRecipes(root,state);applyRecipe(root,state);});
  }
  function populateRecipes(root,state,preferred){
    const select=q(root,'[data-chart-recipe]');if(!select)return;
    const prior=preferred||select.value,advanced=q(root,'[data-chart-advanced]')?.checked===true,family=q(root,'[data-chart-family]')?.value||'all';
    const rows=state.recipes.filter(r=>(advanced||r.collection!=='advanced')&&(family==='all'||r.collection!=='advanced'&&r.group===family));
    select.replaceChildren();const groups=new Map();
    for(const r of rows){const name=(r.collection==='advanced'?'Advanced · ':'')+(r.group||'Other');if(!groups.has(name)){const g=D.createElement('optgroup');g.label=name;groups.set(name,g);select.append(g);}option(groups.get(name),r.id,String(r.label||r.id));}
    select.value=rows.some(r=>r.id===prior)?prior:rows.find(r=>r.id===state.defaultRecipe)?.id||rows[0]?.id||'';
  }
  function describe(root,state){
    const recipe=recipeFor(root,state);if(!recipe)return;
    R().text(root,'[data-chart-purpose]',recipe.purpose||recipe.label);
    R().text(root,'[data-chart-description]',recipe.description||'Source-reported data with the selected mathematical transform.');
    const canvas=q(root,'[data-chart-canvas]');canvas?.setAttribute('aria-label',`${recipe.label}. ${recipe.description||''} Interactive chart; use plus/minus to zoom, arrows to pan, zero to reset.`);
    const stage=q(root,'.bitcoin-ticker__chart-stage');if(stage)stage.dataset.chartLayout=recipe.panel_count>1?'multi':'single';
    const distribution=['histogram_returns','ecdf_returns','scatter_volume'].includes(recipe.view)||recipe.renderer==='histogram';
    const help=recipe.view==='heatmap'?'UTC date × hour calendar · hover for observed mean and sample count · up to 21 recent days · choose the time range above.':distribution?'Wheel and +/−: zoom the value axis · horizontal wheel, drag or arrow keys: pan that axis · hover: sample statistics · double-click or 0: reset. The sample comes from the time window retained from the previous time chart.':'Wheel and +/−: zoom the time window · horizontal wheel, drag or arrow keys: pan time · hover: view-specific values · double-click or 0: reset.';
    R().text(root,'.bitcoin-ticker__chart-help',help);
  }
  function onRender(root,info){
    const legend=q(root,'[data-chart-legend]');if(legend){legend.replaceChildren();const seen=new Set();for(const row of info.legends||[]){const key=row.label+'|'+row.unit;if(seen.has(key))continue;seen.add(key);const chip=D.createElement('span');chip.dataset.chartRole=row.role||'primary';chip.textContent=row.label;legend.append(chip);}}
    R().text(root,'[data-chart-notes]',[...new Set(info.notes||[])].join(' '));
  }
  function applyRecipe(root,state){
    const recipe=recipeFor(root,state);if(!recipe)return;
    store(recipe.id);describe(root,state);
    if(state.chart){state.chart.setRecipe(themed(root,recipe),{preserveView:true});if(state.historyKey===dataKey(root))state.appliedKey=key(root);W.requestAnimationFrame(()=>{if(!state.owner.disposed)state.chart?.resize?.();});R().text(root,'[data-chart-status]',state.historyKey!==dataKey(root)?'Loading selected history · previous series shown':`${state.chart.points.length} observations · ${state.resolution||'history'} · ${recipe.label} · ${state.transport||'history'}`);}
  }
  async function initialize(root,state){
    if(state.chart)return;if(state.initializing)return state.initializing;
    state.initializing=(async()=>{
      await ensure();if(state.owner.disposed)return;
      const data=await W.ZZXBitcoinTickerFetch.json('/__partials/widgets/bitcoin-ticker/chart-presets.json?zzxpresets=2',{ttlMs:300000});if(state.owner.disposed)return;
      state.recipes=(Array.isArray(data.recipes)?data.recipes:[]).filter(r=>r&&typeof r.id==='string'&&r.id.length<200);
      if(!state.recipes.length)throw Error('Chart preset registry unavailable');state.defaultRecipe=data.default_recipe||'price__raw__line';
      const select=q(root,'[data-chart-recipe]'),prior=select?.value||stored();curation(root,state);
      if(state.recipes.some(r=>r.id===prior&&r.collection==='advanced')){const toggle=q(root,'[data-chart-advanced]');if(toggle)toggle.checked=true;}
      populateRecipes(root,state,prior);
      const source=q(root,'[data-chart-source]');if(source){const prior=source.value,values=new Map([['bpi','BPI'],['global-bpi','Global BPI']]);try{const result=await W.ZZXHistoryClient.sources();for(const r of result?.sources||[]){const id=String(r?.source||r?.id||'');if(id)values.set(id,String(r.label||id));}}catch(_){}if(state.owner.disposed)return;source.replaceChildren();for(const [id,label] of values)option(source,id,label);source.value=values.has(prior)?prior:W.ZZXBPISelection?.sourceType==='global-bpi'?'global-bpi':'bpi';}
      if(state.owner.disposed)return;
      const canvas=q(root,'[data-chart-canvas]');if(!canvas)throw Error('Chart canvas missing');
      state.chart=new W.ZZXBitcoinTickerChartEngine.Chart(canvas,q(root,'[data-chart-tooltip]'),{fontFamily:W.getComputedStyle(root).fontFamily,onRender:info=>onRender(root,info)});
      describe(root,state);
    })().finally(()=>{state.initializing=null;});return state.initializing;
  }
  async function refresh(root,state){
    if(state.owner.disposed||!visible(root))return;
    if(state.busy){state.queued=true;return state.refreshing;}
    state.busy=true;const button=q(root,'[data-chart-refresh]');if(button)button.disabled=true;R().text(root,'[data-chart-status]','Loading history');let requested;
    state.refreshing=(async()=>{try{
      await initialize(root,state);if(state.owner.disposed||!visible(root))return;
      requested=dataKey(root);const source=q(root,'[data-chart-source]')?.value||'bpi',timeframe=q(root,'[data-chart-timeframe]')?.value||'24h',resolution=q(root,'[data-chart-resolution]')?.value||'auto';
      const data=await W.ZZXHistoryClient.series({source,timeframe,resolution,maxPoints:6000});if(state.owner.disposed||!visible(root))return;
      if(requested!==dataKey(root)){state.queued=true;return;}
      const points=(Array.isArray(data?.points)?data.points:[]).map(p=>({...p,t:R().time(p?.t)})).filter(p=>Number.isFinite(p.t)).slice(-6000);
      if(!points.length)throw Error('No valid history samples for selected source/timeframe');
      const preserve=state.historyKey===requested;if(state.source!==source)state.lastLiveAt=0;
      state.source=source;state.resolution=data.resolution||resolution;state.transport=data.transport||'history';state.historyKey=requested;state.appliedKey=key(root);
      const recipe=recipeFor(root,state);state.chart.setData(points,themed(root,recipe),{preserveView:preserve,followRight:true});describe(root,state);
      W.requestAnimationFrame(()=>{if(!state.owner.disposed)state.chart?.resize?.();});
      R().text(root,'[data-chart-status]',`${points.length} observations · ${state.resolution} · ${recipe.label||recipe.id} · ${state.transport}`);range(root,state);
    }catch(error){if(!state.owner.disposed&&(!requested||requested===dataKey(root)))R().text(root,'[data-chart-status]','History unavailable · '+(state.chart?.points?.length?'previous series retained · ':'')+error.message);
    }finally{state.busy=false;if(button&&!state.owner.disposed)button.disabled=false;if(state.queued&&!state.owner.disposed&&visible(root)){state.queued=false;W.setTimeout(()=>refresh(root,state),0);}}})();return state.refreshing;
  }
  function appendLive(root,state,s){
    if(state.owner.disposed||!visible(root)||!state.chart||state.appliedKey!==key(root)||state.historyKey!==dataKey(root)||s?.stale)return;
    const incoming=s?.historySource||(s?.sourceType==='exchange'?s.exchangeId:['bpi','global-bpi'].includes(s?.sourceId)?s.sourceId:null);if(incoming!==state.source)return;
    const price=R().positive(s.priceUsd),t=R().time(s.sourceTimestamp||s.timestamp);
    if(!(price>0)||!Number.isFinite(t)||t<Date.now()-W.ZZXBitcoinTickerConstants.staleAfterMs||t>Date.now()+5000||t<=state.lastLiveAt)return;
    const recipe=recipeFor(root,state);if(recipe.metric==='weight'||recipe.view==='weight')return;
    const resolution=String(state.resolution),m=/^(\d+)(s|m|h|d|w)$/.exec(resolution),bucket=m?Number(m[1])*({s:1000,m:60000,h:3600000,d:86400000,w:604800000}[m[2]]):['raw','tick','raw-fallback'].includes(resolution)?0:null;if(bucket===null)return;
    const at=bucket?Math.floor(t/bucket)*bucket:t,last=state.chart.points?.at(-1);if(last&&at<last.t)return;
    const same=last?.t===at,volume=R().finite(s.volumeBtc),point={...(same?last:{}),t:at,open:same?last.open??last.price:price,high:same?Math.max(R().finite(last.high)||price,price):price,low:same?Math.min(R().positive(last.low)||price,price):price,close:price,price,ohlc_valid:same&&last.ohlc_valid===true,interval_volume_btc:same?last.interval_volume_btc??null:null,volume_24h_btc:volume>=0?volume:null,high_24h:R().finite(s.highUsd),low_24h:R().finite(s.lowUsd)};
    state.chart.append(point,themed(root,recipe),{maxPoints:6000,followRight:true});state.lastLiveAt=t;R().text(root,'[data-chart-status]',state.chart.points.length+' observations · live price edge · '+recipe.label);range(root,state);
  }
  async function mount(root){
    root.__zzxTickerChartState?.destroy?.();const owner=R().scope(root,'charts'),state={owner,chart:null,recipes:[],busy:false,queued:false,timer:0,lastLiveAt:0,initializing:null};root.__zzxTickerChartState=state;state.destroy=owner.destroy;
    owner.add(()=>{W.clearTimeout(state.timer);state.chart?.destroy();if(root.__zzxTickerChartState===state)delete root.__zzxTickerChartState;});
    for(const selector of ['[data-chart-source]','[data-chart-timeframe]','[data-chart-resolution]'])owner.listen(q(root,selector),'change',()=>{state.lastLiveAt=0;refresh(root,state);});
    owner.listen(q(root,'[data-chart-recipe]'),'change',()=>applyRecipe(root,state));
    owner.listen(q(root,'[data-chart-refresh]'),'click',()=>refresh(root,state));owner.listen(q(root,'[data-chart-reset]'),'click',()=>state.chart?.resetZoom());
    owner.listen(W,'zzx:bpi-selection',e=>appendLive(root,state,e.detail));owner.listen(W,'zzx:bitcoin-ticker-panel',e=>{if(e.detail?.root===root&&e.detail?.panel==='charts'&&e.detail.open)owner.sync?.();});
    const repaint=()=>{if(!owner.disposed&&state.chart){const recipe=recipeFor(root,state);state.chart.setRecipe(themed(root,recipe),{preserveView:true});}};
    const themeObserver=new MutationObserver(repaint);for(let n=root;n;n=n.parentElement)themeObserver.observe(n,{attributes:true,attributeFilter:['style','class','data-theme']});owner.add(()=>themeObserver.disconnect());
    async function loop(){if(owner.disposed||!visible(root))return;await refresh(root,state);if(!owner.disposed&&visible(root))state.timer=W.setTimeout(loop,15000);}
    let active;owner.sync=()=>{const now=visible(root);if(now===active||owner.disposed)return;active=now;W.clearTimeout(state.timer);if(now){refresh(root,state);state.timer=W.setTimeout(loop,15000);}};owner.sync();return state;
  }
  W.ZZXBitcoinTickerCharts=Object.freeze({__version:6,mount,refresh});
})();
