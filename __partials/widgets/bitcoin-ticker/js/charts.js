(function(){
 'use strict';const W=window,D=document;if(W.ZZXBitcoinTickerCharts?.__version>=5)return;
 const R=()=>W.ZZXBitcoinTickerRuntime,q=(root,s)=>root.querySelector(s),key=root=>['source','timeframe','resolution','recipe'].map(n=>q(root,`[data-chart-${n}]`)?.value||'').join('|');
 function visible(root){return R().visible(root)&&!q(root,'[data-panel="charts"]')?.hidden;}
 function themed(root,recipe){const css=W.getComputedStyle(q(root,'[data-bitcoin-ticker]')||root);return {...recipe,stroke:recipe.stroke||css.getPropertyValue('--zzx-accent').trim()||'#c0d674',accent:recipe.accent||css.getPropertyValue('--zzx-accent-alt').trim()||'#e6a42b'};}
 function recipeFor(root,state){return state.recipes.find(r=>r.id===q(root,'[data-chart-recipe]')?.value)||state.recipes[0];}
 function range(root,state){const p=state.chart?.points||[];R().text(root,'[data-chart-range]',p.length?new Date(p[0].t).toLocaleString()+' → '+new Date(p.at(-1).t).toLocaleString():'—');}
 async function ensure(){const client=W.ZZXHistoryClient,engine=W.ZZXChartEngine;
  if(!client?.series||!client?.sources)await R().script('/__partials/widgets/_shared/zzx-history-client.js','ZZXHistoryClient',6);
  if(!engine?.Chart?.prototype?.setData||!engine?.Chart?.prototype?.append||!engine?.Chart?.prototype?.destroy)await R().script('/__partials/widgets/_shared/zzx-chart-engine.js','ZZXChartEngine',4);
 }
 function option(select,id,label){const o=D.createElement('option');o.value=id;o.textContent=label;select.append(o);}
 async function initialize(root,state){if(state.chart)return;if(state.initializing)return state.initializing;
  state.initializing=(async()=>{await ensure();if(state.owner.disposed)return;const data=await W.ZZXBitcoinTickerFetch.json('/__partials/widgets/bitcoin-ticker/chart-presets.json',{ttlMs:300000});if(state.owner.disposed)return;const recipes=(Array.isArray(data.recipes)?data.recipes:[]).filter(r=>r&&typeof r.id==='string'&&r.id.length<200);if(!recipes.length)throw Error('Chart preset registry unavailable');state.recipes=recipes;
   const select=q(root,'[data-chart-recipe]'),prior=select?.value;if(select){select.replaceChildren();for(const r of recipes)option(select,r.id,String(r.label||r.id));select.value=recipes.some(r=>r.id===prior)?prior:recipes.find(r=>r.id==='price__raw__line')?.id||recipes[0].id;}
   const source=q(root,'[data-chart-source]');if(source){const prior=source.value,values=new Map([['bpi','BPI'],['global-bpi','Global BPI']]);try{const result=await W.ZZXHistoryClient.sources();for(const r of result?.sources||[]){const id=String(r?.source||r?.id||'');if(id)values.set(id,String(r.label||id));}}catch(_){}if(state.owner.disposed)return;source.replaceChildren();for(const [id,label] of values)option(source,id,label);source.value=values.has(prior)?prior:W.ZZXBPISelection?.sourceType==='global-bpi'?'global-bpi':'bpi';}
   if(state.owner.disposed)return;const canvas=q(root,'[data-chart-canvas]');if(!canvas)throw Error('Chart canvas missing');state.chart=new W.ZZXChartEngine.Chart(canvas,q(root,'[data-chart-tooltip]'),{fontFamily:W.getComputedStyle(root).fontFamily});
  })().finally(()=>{state.initializing=null;});return state.initializing;
 }
 async function refresh(root,state){if(state.owner.disposed||!visible(root))return;if(state.busy){state.queued=true;return state.refreshing;}state.busy=true;const button=q(root,'[data-chart-refresh]');if(button)button.disabled=true;R().text(root,'[data-chart-status]','Loading history');let requested;
  state.refreshing=(async()=>{try{await initialize(root,state);if(state.owner.disposed||!visible(root))return;requested=key(root);const source=q(root,'[data-chart-source]')?.value||'bpi',timeframe=q(root,'[data-chart-timeframe]')?.value||'24h',resolution=q(root,'[data-chart-resolution]')?.value||'auto',recipe=recipeFor(root,state);
    const data=await W.ZZXHistoryClient.series({source,timeframe,resolution,maxPoints:6000});if(state.owner.disposed||!visible(root))return;if(requested!==key(root)){state.queued=true;return;}
    const points=(Array.isArray(data?.points)?data.points:[]).map(p=>({...p,t:R().time(p?.t)})).filter(p=>Number.isFinite(p.t)).slice(-6000);if(!points.length)throw Error('No valid history samples for selected source/timeframe');
    const preserve=state.appliedKey===requested;if(state.source!==source)state.lastLiveAt=0;state.source=source;state.recipe=recipe;state.resolution=data.resolution||resolution;state.appliedKey=requested;state.chart.setData(points,themed(root,recipe),{preserveView:preserve,followRight:true});W.requestAnimationFrame(()=>{if(!state.owner.disposed)state.chart?.resize?.();});
    R().text(root,'[data-chart-status]',`${points.length} points · ${state.resolution} · ${recipe.label||recipe.id} · ${data.transport||'history'}`);range(root,state);
   }catch(error){if(!state.owner.disposed&&(!requested||requested===key(root)))R().text(root,'[data-chart-status]','History unavailable · '+(state.chart?.points?.length?'previous series retained · ':'')+error.message);
   }finally{state.busy=false;if(button&&!state.owner.disposed)button.disabled=false;if(state.queued&&!state.owner.disposed&&visible(root)){state.queued=false;W.setTimeout(()=>refresh(root,state),0);}}})();return state.refreshing;
 }
 function appendLive(root,state,s){if(state.owner.disposed||!visible(root)||!state.chart||state.appliedKey!==key(root)||s?.stale)return;
  const incoming=s?.historySource||(s?.sourceType==='exchange'?s.exchangeId:['bpi','global-bpi'].includes(s?.sourceId)?s.sourceId:null);if(incoming!==state.source)return;
  const price=R().positive(s.priceUsd),t=R().time(s.sourceTimestamp||s.timestamp);if(!(price>0)||!Number.isFinite(t)||t<Date.now()-W.ZZXBitcoinTickerConstants.staleAfterMs||t>Date.now()+5000||t<=state.lastLiveAt)return;
  const recipe=recipeFor(root,state);if(recipe.metric==='weight')return;const resolution=String(state.resolution),m=/^(\d+)(s|m|h|d)$/.exec(resolution),bucket=m?Number(m[1])*({s:1000,m:60000,h:3600000,d:86400000}[m[2]]):['raw','tick'].includes(resolution)?0:null;if(bucket===null)return;
  const at=bucket?Math.floor(t/bucket)*bucket:t,last=state.chart.points?.at(-1);if(last&&at<last.t)return;const same=last?.t===at,volume=R().finite(s.volumeBtc),point={...(same?last:{}),t:at,open:same?last.open??last.price:price,high:same?Math.max(R().finite(last.high)||price,price):price,low:same?Math.min(R().positive(last.low)||price,price):price,close:price,price,volume_24h_btc:volume>=0?volume:null,high_24h:R().finite(s.highUsd),low_24h:R().finite(s.lowUsd)};
  state.chart.append(point,themed(root,recipe),{maxPoints:6000,followRight:true});state.lastLiveAt=t;R().text(root,'[data-chart-status]',state.chart.points.length+' points · live edge · '+recipe.label);range(root,state);
 }
 async function mount(root){root.__zzxTickerChartState?.destroy?.();const owner=R().scope(root,'charts'),state={owner,chart:null,recipes:[],busy:false,queued:false,timer:0,lastLiveAt:0,initializing:null};root.__zzxTickerChartState=state;state.destroy=owner.destroy;
  owner.add(()=>{W.clearTimeout(state.timer);state.chart?.destroy();if(root.__zzxTickerChartState===state)delete root.__zzxTickerChartState;});
  for(const selector of ['[data-chart-source]','[data-chart-timeframe]','[data-chart-resolution]','[data-chart-recipe]'])owner.listen(q(root,selector),'change',()=>{state.lastLiveAt=0;refresh(root,state);});owner.listen(q(root,'[data-chart-refresh]'),'click',()=>refresh(root,state));owner.listen(q(root,'[data-chart-reset]'),'click',()=>state.chart?.resetZoom());
  owner.listen(W,'zzx:bpi-selection',e=>appendLive(root,state,e.detail));owner.listen(W,'zzx:bitcoin-ticker-panel',e=>{if(e.detail?.root===root&&e.detail?.panel==='charts'&&e.detail.open)owner.sync?.();});
  const repaint=()=>{if(!owner.disposed&&state.chart){const r=recipeFor(root,state);if(state.chart.setRecipe)state.chart.setRecipe(themed(root,r),{preserveView:true});else state.chart.setData(state.chart.points,themed(root,r),{preserveView:true,followRight:false});}};
  const themeObserver=new MutationObserver(repaint);for(let n=root;n;n=n.parentElement)themeObserver.observe(n,{attributes:true,attributeFilter:['style','class','data-theme']});owner.add(()=>themeObserver.disconnect());
  async function loop(){if(owner.disposed||!visible(root))return;await refresh(root,state);if(!owner.disposed&&visible(root))state.timer=W.setTimeout(loop,15000);}
  let active;owner.sync=()=>{const now=visible(root);if(now===active||owner.disposed)return;active=now;W.clearTimeout(state.timer);if(now){refresh(root,state);state.timer=W.setTimeout(loop,15000);}};owner.sync();return state;
 }
 W.ZZXBitcoinTickerCharts=Object.freeze({__version:5,mount,refresh});
})();
