/* Ticker-only analytical renderer. The shared chart engine and other widgets retain their renderer. */
(function(){
  'use strict';
  const W=window,D=document;
  if(W.ZZXBitcoinTickerChartEngine?.__version>=1)return;
  const Base=W.ZZXChartEngine?.Chart;
  if(!Base)throw new Error('Ticker analytical charts require the shared chart lifecycle');
  const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))?Number(v):NaN;
  const valid=Number.isFinite,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const quantile=(a,q)=>{if(!a.length)return NaN;const at=(a.length-1)*q,i=Math.floor(at);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(at-i);};
  const metric=(p,k)=>k==='price'?finite(p.price??p.close):p.ohlc_valid===false&&['open','high','low','close','ohlc'].includes(k)?NaN:k==='ohlc'?finite(p.close):finite(p[k]);
  const isOhlc=p=>p.ohlc_valid!==false&&[p.open,p.high,p.low,p.close].every(v=>valid(finite(v)))&&p.high>=Math.max(p.open,p.close,p.low)&&p.low<=Math.min(p.open,p.close,p.high)&&p.low>0;
  function rolling(a,n,mode='mean'){
    const out=Array(a.length).fill(NaN);let sum=0;
    for(let i=0;i<a.length;i++){
      sum+=valid(a[i])?a[i]:0;if(i>=n)sum-=valid(a[i-n])?a[i-n]:0;
      if(i<n-1)continue;const b=a.slice(i-n+1,i+1);if(!b.every(valid))continue;
      const m=sum/n;out[i]=mode==='std'?Math.sqrt(b.reduce((s,x)=>s+(x-m)**2,0)/n):m;
    }return out;
  }
  function ema(a,n){
    const out=Array(a.length).fill(NaN);let seed=[],last=NaN;const alpha=2/(n+1);
    for(let i=0;i<a.length;i++){
      const v=a[i];if(!valid(v)){seed=[];last=NaN;continue;}
      if(!valid(last)){seed.push(v);if(seed.length<n)continue;last=avg(seed);}else last=alpha*v+(1-alpha)*last;
      out[i]=last;
    }return out;
  }
  function rsi(a,n=14){
    const out=Array(a.length).fill(NaN);let gains=[],losses=[],g=NaN,l=NaN;
    for(let i=1;i<a.length;i++){
      if(!valid(a[i])||!valid(a[i-1])){gains=[];losses=[];g=l=NaN;continue;}
      const d=a[i]-a[i-1],up=Math.max(0,d),down=Math.max(0,-d);
      if(!valid(g)){gains.push(up);losses.push(down);if(gains.length<n)continue;g=avg(gains);l=avg(losses);}else{g=(g*(n-1)+up)/n;l=(l*(n-1)+down)/n;}
      out[i]=g===0&&l===0?50:l===0?100:100-100/(1+g/l);
    }return out;
  }
  function returns(a,log=false){return a.map((x,i)=>i&&a[i-1]>0&&x>0?(log?Math.log(x/a[i-1]):(x/a[i-1]-1)*100):NaN);}
  function transformed(a,name){
    if(name==='sma_5')return rolling(a,5);if(name==='sma_20')return rolling(a,20);
    if(name==='ema_10')return ema(a,10);if(name==='ema_50')return ema(a,50);
    if(name==='zscore_20'){const m=rolling(a,20),s=rolling(a,20,'std');return a.map((x,i)=>s[i]>0?(x-m[i])/s[i]:NaN);}
    if(name==='volatility_20')return rolling(returns(a,true),20,'std');
    if(name==='delta')return a.map((x,i)=>i&&valid(x)&&valid(a[i-1])?x-a[i-1]:NaN);
    if(name==='pct_change')return a.map((x,i)=>i&&valid(x)&&valid(a[i-1])&&a[i-1]!==0?(x-a[i-1])/a[i-1]*100:NaN);
    if(name==='cumulative_return'){const anchor=a.find(x=>valid(x)&&x>0);return a.map(x=>anchor>0&&valid(x)?(x/anchor-1)*100:NaN);}
    if(name==='drawdown'){let peak=-Infinity;return a.map(x=>{if(!valid(x)||x<=0)return NaN;peak=Math.max(peak,x);return (x/peak-1)*100;});}
    return a.slice();
  }
  function withGaps(points,a,fn){
    const out=[];let start=0;
    for(let i=1;i<=points.length;i++)if(i===points.length||points[i].gap_before===true){out.push(...fn(a.slice(start,i)));start=i;}
    return out;
  }
  function histogram(values){
    const a=values.filter(valid).sort((x,y)=>x-y);if(!a.length)return [];
    let lo=a[0],hi=a.at(-1);if(lo===hi){const e=Math.max(Math.abs(lo)*.01,.000001);lo-=e;hi+=e;}
    const iqr=quantile(a,.75)-quantile(a,.25),width=2*iqr/Math.cbrt(a.length);
    const n=clamp(width>0?Math.ceil((hi-lo)/width):Math.ceil(Math.log2(a.length)+1),Math.min(4,a.length),48);
    const step=(hi-lo)/n,bins=Array.from({length:n},(_,i)=>({lo:lo+i*step,hi:lo+(i+1)*step,count:0}));
    for(const v of a)bins[Math.min(n-1,Math.floor((v-lo)/step))].count++;
    return bins;
  }
  function ecdf(values){
    const a=values.filter(valid).sort((x,y)=>x-y),out=[];
    for(let i=0;i<a.length;i++){if(i+1<a.length&&a[i]===a[i+1])continue;out.push({value:a[i],percent:(i+1)/a.length*100,count:i+1,total:a.length});}return out;
  }
  function heatmap(points){
    const cells=new Map();
    for(const p of points){const v=finite(p.volume_24h_btc);if(!valid(v)||v<0)continue;const d=new Date(p.t),date=d.toISOString().slice(0,10),hour=d.getUTCHours(),key=date+'|'+hour;const c=cells.get(key)||{date,hour,sum:0,count:0};c.sum+=v;c.count++;cells.set(key,c);}
    return [...cells.values()].map(c=>({...c,value:c.sum/c.count}));
  }
  function unitFor(metricName,transform='raw'){
    if(['pct_change','cumulative_return','drawdown'].includes(transform))return '%';
    if(transform==='delta'&&metricName==='change_pct')return 'percentage points';
    if(transform==='zscore_20')return 'z';if(transform==='volatility_20')return 'log-return σ';
    if(metricName.includes('volume'))return 'BTC';if(metricName==='change_pct')return '%';if(metricName==='weight')return 'reported weight';return 'USD';
  }
  function prepare(points,recipe){
    const price=points.map(p=>metric(p,'price')),groupFn=fn=>withGaps(points,price,fn);
    const ret=groupFn(a=>returns(a)),vol=groupFn(a=>rolling(returns(a,true),20,'std')).map(x=>x*100);
    const line=(name,values,role='primary',style='line',extra={})=>({name,values,role,style,...extra});
    const pane=(name,unit,series,extra={})=>({name,unit,series,...extra});
    const emaN=n=>groupFn(a=>ema(a,n));
    const rollingVol=points.map(p=>{const n=metric(p,'volume_24h_btc');return n>=0?n:NaN;});
    const intervalVol=points.map(p=>{const n=metric(p,'interval_volume_btc');return n>=0?n:NaN;});
    const drawdown=transformed(price,'drawdown'),anchored=transformed(price,'cumulative_return');
    const oh=points.map(p=>isOhlc(p)?p:null),rsi14=groupFn(a=>rsi(a,14));
    const fast=emaN(12),slow=emaN(26),macd=fast.map((v,i)=>valid(v)&&valid(slow[i])?v-slow[i]:NaN),signal=withGaps(points,macd,a=>ema(a,9));
    const macdPane=()=>pane('MACD · 12 / 26 / 9','USD',[line('MACD − signal',macd.map((v,i)=>v-signal[i]),'primary','bars',{signed:true}),line('MACD',macd,'primary'),line('Signal',signal,'accent')],{zero:true});
    const pricePane=()=>pane('Price and trend','USD',[line('Price',price,'muted'),line('EMA 10',emaN(10)),line('EMA 50',emaN(50),'accent')]);
    const rsiPane=()=>pane('Wilder RSI · 14','RSI',[line('RSI 14',rsi14)],{domain:[0,100],referenceLines:[30,50,70]});
    const model={mode:'time',panels:[],notes:[],recipe,points};let panels=model.panels;
    switch(recipe.view){
      case 'overview':panels.push(pane('Price observatory','USD',[line('Price',price),line('EMA 20',emaN(20),'accent')]),pane('Adjacent-observation return','%',[line('Return',ret,'primary','bars',{signed:true})],{zero:true}),pane('Reported rolling 24h volume','BTC',[line('Rolling 24h BTC',rollingVol,'accent','area')],{zero:true}));break;
      case 'candles_volume':panels.push(pane('Genuine OHLC','USD',[line('OHLC',oh,'primary','candles')]),pane('Reported interval volume','BTC',[line('Interval BTC',intervalVol,'accent','bars')],{zero:true}));break;
      case 'ribbon':panels.push(pane('Observed high / low range','USD',[line('Observed range',oh.map(p=>p?[p.low,p.high]:null),'primary','band'),line('Close',oh.map(p=>p?p.close:NaN),'accent')]));break;
      case 'trend':{const m=groupFn(a=>rolling(a,20)),s=groupFn(a=>rolling(a,20,'std'));panels.push(pane('Descriptive trend envelope','USD',[line('SMA 20 ± 2σ',m.map((v,i)=>valid(v)&&valid(s[i])?[v-2*s[i],v+2*s[i]]:null),'primary','band'),line('Price',price,'muted'),line('EMA 10',emaN(10)),line('EMA 50',emaN(50),'accent')]));break;}
      case 'anchored':panels.push(pane('Return from loaded-history start','%',[line('Anchored return',anchored,'primary','baseline')],{zero:true}));break;
      case 'drawdown':panels.push(pane('Below observed loaded-history peak','%',[line('Drawdown',drawdown,'negative','area')],{zero:true,max:0}));break;
      case 'returns':panels.push(pane('Adjacent-observation returns','%',[line('Return',ret,'primary','lollipop',{signed:true})],{zero:true}));break;
      case 'histogram_returns':model.mode='histogram';model.values=ret;model.unit='% return';break;
      case 'ecdf_returns':model.mode='ecdf';model.values=ret;model.unit='% return';break;
      case 'volatility':panels.push(pane('20-observation log-return dispersion','% / observation',[line('Rolling σ × 100',vol,'accent','area')],{zero:true}),pane('Underlying return shocks','%',[line('Absolute return',ret.map(Math.abs),'primary','bars')],{zero:true}));break;
      case 'rsi':panels.push(rsiPane());break;
      case 'macd':panels.push(macdPane());break;
      case 'position':panels.push(pane('Close position inside reported range','% of range',[line('Close position',oh.map(p=>p&&p.high>p.low?(p.close-p.low)/(p.high-p.low)*100:NaN),'primary','lollipop')],{domain:[0,100],referenceLines:[50]}));break;
      case 'rolling_volume':panels.push(pane('Reported rolling 24h volume','BTC',[line('Rolling 24h BTC',rollingVol,'primary','area')],{zero:true}));break;
      case 'volume_delta':panels.push(pane('Change in rolling total, not interval volume','BTC change',[line('Rolling-total difference',withGaps(points,rollingVol,a=>transformed(a,'delta')),'primary','bars',{signed:true})],{zero:true}));break;
      case 'interval_volume':panels.push(pane('Reported interval-traded volume','BTC',[line('Interval BTC',intervalVol,'accent','bars')],{zero:true}));break;
      case 'scatter_volume':model.mode='scatter';model.values=ret;model.xValues=rollingVol;model.unit='% absolute return';break;
      case 'heatmap':model.mode='heatmap';break;
      case 'reported_change':panels.push(pane('Provider-reported change','USD',[line('Reported change',points.map(p=>metric(p,'change')),'primary','bars',{signed:true})],{zero:true}));break;
      case 'reported_pct':panels.push(pane('Provider-reported percentage change','%',[line('Reported % change',points.map(p=>metric(p,'change_pct')),'primary','baseline')],{zero:true}));break;
      case 'weight':panels.push(pane('Reported numeric weight · unit retained','reported weight',[line('Source weight',points.map(p=>metric(p,'weight')),'primary','step')]));break;
      case 'ohlc_ladder':panels.push(pane('Open / high / low / close ladder','USD',[line('OHLC',oh,'primary','ohlc')]));break;
      case 'body_ratio':panels.push(pane('Body size within total bar range','% of range',[line('Body / range',oh.map(p=>p&&p.high>p.low?Math.abs(p.close-p.open)/(p.high-p.low)*100:NaN),'primary','bars',{directions:oh.map(p=>p?p.close-p.open:NaN)})],{domain:[0,100],referenceLines:[50]}));break;
      case 'risk_dashboard':panels.push(pane('Price','USD',[line('Price',price)]),pane('Observed-peak drawdown','%',[line('Drawdown',drawdown,'negative','area')],{zero:true,max:0}),pane('20-observation return dispersion','% / observation',[line('Log-return σ × 100',vol,'accent','area')],{zero:true}));break;
      case 'trend_dashboard':panels.push(pricePane(),rsiPane(),macdPane());break;
      default:{
        const raw=points.map(p=>metric(p,recipe.metric||'price'));
        const values=['drawdown','cumulative_return'].includes(recipe.transform)?transformed(raw,recipe.transform):withGaps(points,raw,a=>transformed(a,recipe.transform));
        if(recipe.renderer==='histogram'){model.mode='histogram';model.values=values;model.unit=unitFor(recipe.metric,recipe.transform);break;}
        const shape=['candles','ohlc','range'].includes(recipe.renderer)?recipe.renderer:recipe.renderer||'line';
        const plotted=['candles','ohlc','range'].includes(shape)?oh:values;
        const series=[line(recipe.label||'Series',plotted,'primary',shape,{signed:['delta','pct_change','cumulative_return','zscore_20'].includes(recipe.transform)})];
        for(const overlay of Array.isArray(recipe.overlays)?recipe.overlays:[]){const a=points.map(p=>metric(p,overlay.metric||recipe.metric||'price'));series.push(line(overlay.label||overlay.transform||'Overlay',withGaps(points,a,b=>transformed(b,overlay.transform||'raw')),'accent'));}
        const anchoredBaseline=shape==='baseline'&&['raw','sma_5','sma_20','ema_10','ema_50'].includes(recipe.transform)?values.find(valid):0;
        panels.push(pane(recipe.label||'Advanced view',unitFor(recipe.metric,recipe.transform),series,{baselineValue:anchoredBaseline,max:recipe.transform==='drawdown'?0:undefined,zero:shape==='bars'||shape==='baseline'&&!anchoredBaseline||['delta','pct_change','drawdown','cumulative_return','zscore_20'].includes(recipe.transform),referenceLines:(recipe.referenceLines||[]).map(x=>finite(x?.value)).filter(valid)}));
      }
    }
    const gaps=points.filter(p=>p.gap_before===true).length;if(gaps)model.notes.push(`${gaps} marked history gap${gaps===1?'':'s'}; no line bridges or cross-gap one-step returns.`);
    const dt=points.slice(1).map((p,i)=>p.t-points[i].t).filter(x=>x>0).sort((a,b)=>a-b),nominal=quantile(dt,.5);
    if(dt.some(x=>Math.abs(x-nominal)>nominal*.05))model.notes.push('Unequal sample intervals: return/volatility calculations are per observation, not annualized.');
    if(['price','volume_24h_btc','weight'].includes(recipe.metric)&&recipe.transform==='volatility_20')model.notes.push('Advanced σ uses log returns in raw decimal units; it is not multiplied by 100.');
    return model;
  }
  function number(n,unit=''){
    if(!valid(n))return '—';const a=Math.abs(n);let s;
    if(a>=1e9)s=(n/1e9).toFixed(2)+'B';else if(a>=1e6)s=(n/1e6).toFixed(2)+'M';else if(a>=1000)s=n.toLocaleString(undefined,{maximumFractionDigits:1});else if(a>=1)s=n.toFixed(2);else if(a===0)s='0';else if(a>=.001)s=n.toFixed(4);else s=n.toExponential(2);
    return unit==='USD'?'$'+s:unit.startsWith('%')?s+'%':s;
  }
  function domain(values,config={}){
    if(config.domain)return config.domain;
    const v=values.filter(valid);if(!v.length)return [0,1];let lo=Math.min(...v),hi=Math.max(...v);
    if(config.zero){lo=Math.min(0,lo);hi=Math.max(0,hi);}
    if(lo===hi){const e=Math.max(Math.abs(lo)*.01,lo===0?1:.000001);lo-=e;hi+=e;}
    const m=(hi-lo)*.08;
    return [config.zero&&lo===0?0:lo-m,config.max===0?0:config.zero&&hi===0?0:hi+m];
  }
  class Chart extends Base{
    setData(points,recipe,options={}){
      this._analysisCache=null;this._hover=null;if(!options.preserveView)this._numericView={start:0,end:1};
      const cleaned=(Array.isArray(points)?points:[]).filter(p=>p&&p.t!=null&&!(typeof p.t==='string'&&!p.t.trim()));
      super.setData(cleaned,recipe,options);
    }
    setRecipe(recipe,options={}){if(recipe?.id!==this.recipe?.id)this._numericView={start:0,end:1};this._analysisCache=null;this._hover=null;super.setRecipe(recipe,options);}
    analysis(){
      const key=JSON.stringify([this.recipe?.id,this.recipe?.view,this.recipe?.metric,this.recipe?.transform,this.recipe?.renderer,this.recipe?.overlays,this.recipe?.referenceLines]);
      if(!this._analysisCache||this._analysisCache.points!==this.points||this._analysisCache.key!==key)this._analysisCache={points:this.points,key,model:prepare(this.points,this.recipe||{})};
      return this._analysisCache.model;
    }
    colors(){return {primary:this.recipe.stroke||'#c0d674',accent:this.recipe.accent||'#e6a42b',negative:this.recipe.negative||'#d67474',muted:this.recipe.muted||'#929c87',text:this.recipe.text||'#dfe7cc',grid:this.recipe.grid||'rgba(150,160,140,.16)',background:this.recipe.background||'#0b0d0a'};}
    stroke(x1,y1,x2,y2,color,width=1,dash=[]){const c=this.ctx;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
    label(text,x,y,color,align='left',size=11){const c=this.ctx;c.fillStyle=color;c.font=`${size}px ${this.options.fontFamily||'ui-monospace,monospace'}`;c.textAlign=align;c.textBaseline='middle';c.fillText(text,x,y);c.textAlign='left';}
    message(text){this.label(text,this.width/2,this.height/2,this.colors().muted,'center',12);}
    draw(){
      if(this._destroyed||!this.ctx)return;
      const c=this.ctx,w=this.width||800,h=this.height||360,p=this.colors();c.clearRect(0,0,w,h);c.fillStyle=p.background;c.fillRect(0,0,w,h);this._hits=[];
      if(!this.points?.length){this.message('History unavailable');this.notify({notes:['History unavailable'],legends:[],panels:1});return;}
      const model=this.analysis(),first=this.points[0].t,last=this.points.at(-1).t,span=Math.max(1,last-first),from=first+span*this.viewStart,to=first+span*this.viewEnd;
      const indices=[];this.points.forEach((v,i)=>{if(v.t>=from&&v.t<=to)indices.push(i);});
      this._indices=indices;this._timeBounds={from,to};
      const notes=[...model.notes],legends=[];
      if(!indices.length){this.message('No observations in this time window');return;}
      if(model.mode!=='time')this.drawSpecial(model,indices,notes,legends);
      else{
        const count=model.panels.length,gap=18,top=12,bottom=28,available=h-top-bottom-gap*(count-1);
        model.panels.forEach((pane,i)=>{
          const rect={l:w<400?58:76,r:w-18,t:top+i*(available/count+gap)+22,b:top+(i+1)*available/count+i*gap};
          this.drawPane(pane,rect,indices,i===count-1,notes,legends,i);
        });
      }
      this.notify({notes,legends,panels:model.panels.length||1,mode:model.mode,points:indices.length});
    }
    notify(info){
      this.lastInfo=info;const key=JSON.stringify(info);if(key===this._infoKey)return;this._infoKey=key;
      if(typeof this.options.onRender==='function')this.options.onRender(info);
    }
    drawPane(pane,r,indices,timeLabels,notes,legends,panelIndex){
      const c=this.ctx,p=this.colors(),all=[];const add=v=>{if(valid(v))all.push(v);};
      for(const s of pane.series)for(const i of indices){const v=s.values[i];if(s.style==='band'&&v)v.forEach(add);else if(['candles','ohlc','range'].includes(s.style)&&v){add(v.low);add(v.high);}else add(v);}
      this.label(pane.name,r.l,r.t-12,p.text,'left',this.width<400?10:11);
      if(!all.length){this.label('Fields / warm-up unavailable',r.l,(r.t+r.b)/2,p.muted,'left',10);notes.push(pane.name+': required fields or complete warm-up unavailable.');return;}
      const [lo,hi]=domain(all,pane),y=v=>r.b-(v-lo)/(hi-lo)*(r.b-r.t),x=i=>r.l+(this.points[i].t-this._timeBounds.from)/Math.max(1,this._timeBounds.to-this._timeBounds.from)*(r.r-r.l);
      const ticks=(r.b-r.t)<110?2:4;
      for(let k=0;k<=ticks;k++){const value=lo+(hi-lo)*k/ticks,at=y(value);this.stroke(r.l,at,r.r,at,p.grid);this.label(this.axisNumber(value,pane.unit),r.l-8,at,p.muted,'right',10);}
      if(valid(pane.baselineValue)&&pane.baselineValue>=lo&&pane.baselineValue<=hi)this.stroke(r.l,y(pane.baselineValue),r.r,y(pane.baselineValue),p.accent,.8,[4,4]);
      if(pane.zero&&lo<=0&&hi>=0)this.stroke(r.l,y(0),r.r,y(0),p.muted,.8,[3,4]);
      for(const value of pane.referenceLines||[])if(value>=lo&&value<=hi){this.stroke(r.l,y(value),r.r,y(value),p.accent,.8,[4,5]);this.label(String(value),r.r-3,y(value)-7,p.accent,'right',9);}
      c.save();c.beginPath();c.rect(r.l,r.t,r.r-r.l,r.b-r.t);c.clip();
      for(const s of pane.series){
        const color=p[s.role]||p.primary;legends.push({label:s.name,role:s.role,unit:pane.unit});
        const step=(r.r-r.l)/Math.max(1,indices.length),bw=clamp(step*.65,.7,14);
        const segments=[];let run=[];
        for(const i of indices){const v=s.values[i],ok=s.style==='band'?Array.isArray(v)&&v.every(valid):['candles','ohlc','range'].includes(s.style)?v!=null:valid(v);if(!ok||this.points[i].gap_before){if(run.length)segments.push(run);run=[];}if(ok)run.push(i);}
        if(run.length)segments.push(run);
        const path=(seg,access=v=>v,style=s.style)=>{c.beginPath();seg.forEach((i,k)=>{const at=x(i),v=y(access(s.values[i]));if(k===0)c.moveTo(at,v);else if(style==='step'){c.lineTo(at,y(access(s.values[seg[k-1]])));c.lineTo(at,v);}else c.lineTo(at,v);});};
        if(s.style==='band'){
          for(const seg of segments){path(seg,v=>v[1]);for(let k=seg.length-1;k>=0;k--)c.lineTo(x(seg[k]),y(s.values[seg[k]][0]));c.closePath();c.fillStyle=color;c.globalAlpha=.12;c.fill();c.globalAlpha=1;for(const edge of [0,1]){path(seg,v=>v[edge]);c.strokeStyle=color;c.lineWidth=.7;c.globalAlpha=.45;c.stroke();c.globalAlpha=1;}}
        }else if(['candles','ohlc','range'].includes(s.style)){
          for(const i of indices){const v=s.values[i];if(!v)continue;const at=x(i),up=v.close>=v.open,col=up?p.primary:p.negative;this.stroke(at,y(v.high),at,y(v.low),col,1);c.fillStyle=col;
            if(s.style==='candles'){const y1=y(v.open),y2=y(v.close);c.globalAlpha=up?.7:.9;c.fillRect(at-bw/2,Math.min(y1,y2),bw,Math.max(1,Math.abs(y1-y2)));c.globalAlpha=1;}
            else if(s.style==='ohlc'){this.stroke(at-bw/2,y(v.open),at,y(v.open),col,1.5);this.stroke(at,y(v.close),at+bw/2,y(v.close),col,1.5);}
            else{c.globalAlpha=.3;c.fillRect(at-bw/2,y(v.high),bw,Math.max(1,y(v.low)-y(v.high)));c.globalAlpha=1;}
            this._hits.push({x:at,y:y(v.close),index:i,panel:panelIndex,rows:[new Date(this.points[i].t).toLocaleString(),...['open','high','low','close'].map(k=>k+' '+number(v[k],'USD'))]});
          }
        }else if(['bars','lollipop','scatter'].includes(s.style)){
          for(const i of indices){const v=s.values[i];if(!valid(v))continue;const at=x(i),yy=y(v),zero=y(clamp(0,lo,hi)),direction=s.directions?s.directions[i]:v;const col=s.signed||s.directions?(direction<0?p.negative:p.primary):color;
            if(s.style==='bars'){const g=c.createLinearGradient(0,Math.min(yy,zero),0,Math.max(yy,zero)+1);g.addColorStop(0,col);g.addColorStop(1,p.background);c.fillStyle=g;c.globalAlpha=.85;c.fillRect(at-bw/2,Math.min(yy,zero),bw,Math.max(1,Math.abs(yy-zero)));c.globalAlpha=1;}
            else if(s.style==='lollipop'){this.stroke(at,zero,at,yy,col,1);c.fillStyle=col;c.beginPath();c.arc(at,yy,clamp(bw*.3,1.3,3),0,Math.PI*2);c.fill();}
            else{c.fillStyle=col;c.globalAlpha=.75;c.beginPath();c.arc(at,yy,clamp(bw*.3,1.3,2.8),0,Math.PI*2);c.fill();c.globalAlpha=1;}
            this._hits.push({x:at,y:yy,index:i,panel:panelIndex,rows:[new Date(this.points[i].t).toLocaleString(),s.name+': '+number(v,pane.unit)+' '+pane.unit]});
          }
        }else{
          for(const seg of segments){
            if(s.style==='area'||s.style==='baseline'){
              const zero=y(clamp(pane.baselineValue||0,lo,hi));path(seg);c.lineTo(x(seg.at(-1)),zero);c.lineTo(x(seg[0]),zero);c.closePath();const g=c.createLinearGradient(0,r.t,0,r.b);g.addColorStop(0,color);g.addColorStop(1,p.background);c.fillStyle=g;c.globalAlpha=.17;c.fill();c.globalAlpha=1;
            }
            if(s.style==='baseline'){
              for(let k=1;k<seg.length;k++){const i=seg[k],prev=seg[k-1];this.stroke(x(prev),y(s.values[prev]),x(i),y(s.values[i]),s.values[i]>=(pane.baselineValue||0)?p.primary:p.negative,1.7);}
            }else{path(seg);c.strokeStyle=color;c.lineWidth=s.role==='muted'?1:1.8;c.stroke();}
            if(seg.length===1){c.fillStyle=color;c.beginPath();c.arc(x(seg[0]),y(s.values[seg[0]]),2,0,Math.PI*2);c.fill();}
          }
          for(const i of indices)if(valid(s.values[i]))this._hits.push({x:x(i),y:y(s.values[i]),index:i,panel:panelIndex,rows:[new Date(this.points[i].t).toLocaleString(),...pane.series.filter(a=>valid(a.values[i])).map(a=>a.name+': '+number(a.values[i],pane.unit)+' '+pane.unit)]});
        }
      }
      c.restore();
      if(this._hover&&this._hover.panel===panelIndex){this.stroke(this._hover.x,r.t,this._hover.x,r.b,p.accent,1,[3,3]);}
      if(timeLabels)this.timeAxis(r,indices);
      const primary=pane.series.find(s=>s.style!=='band'&&!['candles','ohlc','range'].includes(s.style));
      if(primary&&this.width>=500){const i=[...indices].reverse().find(i=>valid(primary.values[i]));if(i!=null)this.label((pane.series.length>1?primary.name+': ':'')+number(primary.values[i],pane.unit),r.r,r.t-12,p[primary.role]||p.primary,'right',10);}
    }
    timeAxis(r,indices){
      const p=this.colors(),n=this.width<400?2:4,span=this._timeBounds.to-this._timeBounds.from;
      for(let k=0;k<=n;k++){const t=this._timeBounds.from+span*k/n,d=new Date(t),label=span>2*864e5?d.toLocaleDateString(undefined,{month:'short',day:'numeric'}):d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});this.label(label,r.l+(r.r-r.l)*k/n,r.b+17,p.muted,k===0?'left':k===n?'right':'center',10);}
    }
    drawSpecial(model,indices,notes,legends){
      const c=this.ctx,p=this.colors(),r={l:this.width<400?58:76,r:this.width-24,t:40,b:this.height-54};
      const values=indices.map(i=>model.values?.[i]);let xDom,yDom,unit=model.unit||'BTC';
      this.label(model.recipe.label||'Distribution',r.l,19,p.text,'left',12);
      if(model.mode==='heatmap'){
        const cells=heatmap(indices.map(i=>this.points[i]));if(!cells.length){this.message('Reported rolling volume unavailable');notes.push('Requires reported rolling 24h volume.');return;}
        const firstDay=Math.floor(this.points[indices[0]].t/864e5),lastDay=Math.floor(this.points[indices.at(-1)].t/864e5),dayCount=lastDay-firstDay+1;
        const dates=Array.from({length:Math.min(21,dayCount)},(_,i)=>new Date((Math.max(firstDay,lastDay-20)+i)*864e5).toISOString().slice(0,10));if(dayCount>21)notes.push('Calendar shows the most recent 21 observed UTC dates in this view.');
        const chosen=cells.filter(v=>dates.includes(v.date)),[low,high]=domain(chosen.map(v=>v.value));
        const cw=(r.r-r.l)/24,ch=(r.b-r.t)/Math.max(1,dates.length);
        for(let row=0;row<dates.length;row++){if(row%Math.max(1,Math.ceil(dates.length/10))===0)this.label(dates[row].slice(5),r.l-7,r.t+(row+.5)*ch,p.muted,'right',10);for(let h=0;h<24;h++){c.strokeStyle=p.grid;c.strokeRect(r.l+h*cw,r.t+row*ch,cw,ch);}}
        for(const cell of chosen){const row=dates.indexOf(cell.date),x=r.l+cell.hour*cw,y=r.t+row*ch,v=clamp((cell.value-low)/(high-low),0,1);c.fillStyle=p.primary;c.globalAlpha=.15+.8*v;c.fillRect(x+1,y+1,Math.max(1,cw-2),Math.max(1,ch-2));c.globalAlpha=1;this._hits.push({x:x+cw/2,y:y+ch/2,panel:0,rows:[cell.date+' · '+String(cell.hour).padStart(2,'0')+':00 UTC',number(cell.value)+' BTC rolling-total mean',cell.count+' observed snapshots'],rect:{x,y,w:cw,h:ch}});}
        for(let h=0;h<24;h+=4)this.label(String(h).padStart(2,'0'),r.l+(h+.5)*cw,r.b+17,p.muted,'center',10);
        this.label('UTC hour · blank cells have no observations',r.l,r.b+36,p.muted,'left',10);legends.push({label:`Cell mean: ${number(low)}–${number(high)} BTC`,role:'primary',unit:'BTC'});return;
      }
      if(model.mode==='scatter'){
        const samples=indices.filter(i=>valid(model.xValues[i])&&valid(model.values[i]));if(!samples.length){this.message('Paired return and rolling-volume samples unavailable');notes.push('Requires paired price returns and rolling 24h volume.');return;}
        xDom=this.numericDomain(domain(samples.map(i=>model.xValues[i])));yDom=domain(samples.map(i=>Math.abs(model.values[i])),{zero:true});
        const x=v=>r.l+(v-xDom[0])/(xDom[1]-xDom[0])*(r.r-r.l),y=v=>r.b-(v-yDom[0])/(yDom[1]-yDom[0])*(r.b-r.t);this.numericAxes(r,xDom,yDom,'BTC rolling 24h','% return');
        for(const i of samples){const xx=x(model.xValues[i]),yy=y(Math.abs(model.values[i]));if(xx<r.l||xx>r.r)continue;c.fillStyle=model.values[i]<0?p.negative:p.primary;c.globalAlpha=.5;c.beginPath();c.arc(xx,yy,this.width<400?2:2.7,0,Math.PI*2);c.fill();c.globalAlpha=1;this._hits.push({x:xx,y:yy,index:i,panel:0,rows:[new Date(this.points[i].t).toLocaleString(),number(model.xValues[i])+' BTC rolling volume',number(model.values[i],'%')+' adjacent-observation return']});}
        legends.push({label:'Positive price return',role:'primary'},{label:'Negative price return',role:'negative'});return;
      }
      const nums=values.filter(valid);
      if(!nums.length){this.message('No valid transformed observations');notes.push('Requires valid transformed observations after warm-up.');return;}
      if(model.mode==='histogram'){
        const bins=histogram(nums);xDom=this.numericDomain([bins[0].lo,bins.at(-1).hi]);yDom=[0,Math.max(...bins.map(b=>b.count))*1.12];this.numericAxes(r,xDom,yDom,unit,'observations');
        const x=v=>r.l+(v-xDom[0])/(xDom[1]-xDom[0])*(r.r-r.l),y=v=>r.b-v/yDom[1]*(r.b-r.t);
        for(const b of bins){const left=Math.max(r.l,x(b.lo)),right=Math.min(r.r,x(b.hi));if(right<=left)continue;const xx=left+1,yy=y(b.count),width=Math.max(.5,right-left-2);c.fillStyle=(b.lo+b.hi)/2<0?p.negative:p.primary;c.globalAlpha=.65;c.fillRect(xx,yy,width,r.b-yy);c.globalAlpha=1;this.stroke(xx,yy,xx+width,yy,p.accent,1);this._hits.push({x:xx+width/2,y:yy,panel:0,rows:[number(b.lo,unit)+' to '+number(b.hi,unit),b.count+' / '+nums.length+' observations',number(b.count/nums.length*100,'%')+' of visible sample'],rect:{x:xx,y:r.t,w:width,h:r.b-r.t}});}
        const sorted=nums.slice().sort((a,b)=>a-b),median=quantile(sorted,.5);if(x(median)>=r.l&&x(median)<=r.r)this.stroke(x(median),r.t,x(median),r.b,p.accent,1,[4,4]);this.label('median '+number(median,unit),r.r,19,p.accent,'right',10);legends.push({label:`${nums.length} observations · ${bins.length} adaptive bins`,role:'primary'});
      }else{
        const samples=ecdf(nums);xDom=this.numericDomain(domain(nums));yDom=[0,100];this.numericAxes(r,xDom,yDom,unit,'% at or below');const x=v=>r.l+(v-xDom[0])/(xDom[1]-xDom[0])*(r.r-r.l),y=v=>r.b-v/100*(r.b-r.t);c.save();c.beginPath();c.rect(r.l,r.t,r.r-r.l,r.b-r.t);c.clip();c.beginPath();c.moveTo(x(xDom[0]),r.b);let prev=0;
        for(const row of samples){c.lineTo(x(row.value),y(prev));c.lineTo(x(row.value),y(row.percent));prev=row.percent;if(x(row.value)>=r.l&&x(row.value)<=r.r)this._hits.push({x:x(row.value),y:y(row.percent),panel:0,rows:[number(row.value,unit),number(row.percent,'%')+' at or below',row.count+' / '+row.total+' observations']});}
        c.lineTo(r.r,y(100));c.strokeStyle=p.primary;c.lineWidth=1.8;c.stroke();
        for(const q of [.25,.5,.75]){const v=quantile(nums.slice().sort((a,b)=>a-b),q);this.stroke(x(v),r.t,x(v),r.b,p.accent,.7,[3,5]);}
        c.restore();legends.push({label:'Empirical cumulative frequency',role:'primary'},{label:'25th / 50th / 75th percentiles',role:'accent'});
      }
    }
    axisNumber(value,unit){
      if(this.width<500&&Math.abs(value)>=1000){const divisor=Math.abs(value)>=1e6?1e6:1000,suffix=divisor===1e6?'M':'K';return (unit==='USD'?'$':'')+(value/divisor).toFixed(1)+suffix;}
      return number(value,unit);
    }
    numericAxes(r,xDomain,yDomain,xUnit,yUnit){
      this._numericRect=r;const p=this.colors(),ticks=this.width<400?2:4;
      for(let k=0;k<=ticks;k++){const x=r.l+(r.r-r.l)*k/ticks,y=r.b-(r.b-r.t)*k/ticks;this.stroke(r.l,y,r.r,y,p.grid);this.label(this.axisNumber(yDomain[0]+(yDomain[1]-yDomain[0])*k/ticks,yUnit),r.l-7,y,p.muted,'right',10);this.label(number(xDomain[0]+(xDomain[1]-xDomain[0])*k/ticks,xUnit),x,r.b+17,p.muted,k===0?'left':k===ticks?'right':'center',10);}
      this.label(xUnit,r.l,r.b+36,p.muted,'left',10);this.label(yUnit,r.l,r.t-12,p.muted,'left',10);
    }
    numericDomain(raw){
      const view=this._numericView||{start:0,end:1},span=raw[1]-raw[0];
      return [raw[0]+span*view.start,raw[0]+span*view.end];
    }
    numericAdjust(cursor,factor,pan=0){
      const view=this._numericView||{start:0,end:1},span=view.end-view.start,next=clamp(span*factor,.002,1);
      const start=clamp(view.start+(span-next)*cursor+pan*span,0,1-next);
      this._numericView={start,end:start+next};this._hover=null;if(this.tooltip)this.tooltip.hidden=true;this.draw();
    }
    wheel(event){
      const mode=this.analysis().mode;if(mode==='time'){super.wheel(event);return;}if(mode==='heatmap')return;
      const dx=Number(event.deltaX)||0,dy=Number(event.deltaY)||0;if(!dx&&!dy)return;event.preventDefault();
      if(event.shiftKey||Math.abs(dx)>Math.abs(dy)*.65){this.numericAdjust(.5,1,(event.shiftKey?dy:dx)/Math.max(1,this.width));return;}
      const rect=this.canvas.getBoundingClientRect(),plot=this._numericRect||{l:58,r:this.width-24},at=clamp((event.clientX-rect.left-plot.l)/(plot.r-plot.l),0,1);
      this.numericAdjust(at,dy>0?1.18:.82);
    }
    keyDown(event){
      const mode=this.analysis().mode;if(mode==='time'){super.keyDown(event);return;}
      if(['0','Escape'].includes(event.key)){event.preventDefault();this.resetZoom();return;}
      if(mode==='heatmap')return;
      if(['+','=','-','_','ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();this.numericAdjust(.5,['+','='].includes(event.key)?.82:['-','_'].includes(event.key)?1.18:1,event.key==='ArrowLeft'?-.12:event.key==='ArrowRight'?.12:0);}
    }
    resetZoom(){this._numericView={start:0,end:1};super.resetZoom();}
    pointerMove(event){
      if(this.drag){
        const mode=this.analysis().mode;if(mode==='time'){super.pointerMove(event);return;}if(mode==='heatmap')return;
        const view=this._numericView||{start:0,end:1};if(!this.drag.numeric)this.drag.numeric={...view};
        if(this.tooltip)this.tooltip.hidden=true;const initial=this.drag.numeric,span=initial.end-initial.start,delta=(event.clientX-this.drag.x)/Math.max(1,this.width);
        const start=clamp(initial.start-delta*span,0,1-span);this._numericView={start,end:start+span};this._hover=null;this.draw();return;
      }
      const rect=this.canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;let best=null,dist=Infinity;const mode=this.analysis().mode;
      for(const hit of this._hits||[]){
        if(hit.rect){const b=hit.rect;if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h){best=hit;break;}continue;}
        const d=mode==='time'?Math.abs(hit.x-x)+Math.abs(hit.y-y)*.03:Math.hypot(hit.x-x,hit.y-y);if(d<dist){dist=d;best=hit;}
      }
      this._hover=best;this.hoverIndex=best?.index??-1;this.draw();this.showTooltip(event,best);
    }
    clearHover(){this._hover=null;super.clearHover();}
    showTooltip(event,hit){
      if(!this.tooltip||!hit){if(this.tooltip)this.tooltip.hidden=true;return;}
      this.tooltip.replaceChildren();for(const text of hit.rows||[]){const row=D.createElement('div');row.textContent=text;this.tooltip.appendChild(row);}
      this.tooltip.hidden=false;const host=this.canvas.parentElement.getBoundingClientRect(),w=this.tooltip.offsetWidth||220,h=this.tooltip.offsetHeight||70;
      this.tooltip.style.left=clamp(event.clientX-host.left+14,6,Math.max(6,host.width-w-6))+'px';this.tooltip.style.top=clamp(event.clientY-host.top-h-12,6,Math.max(6,host.height-h-6))+'px';
    }
  }
  W.ZZXBitcoinTickerChartEngine=Object.freeze({__version:1,Chart,prepare,finite,rolling,ema,rsi,transformed,histogram,ecdf,heatmap,domain,isOhlc,number});
})();
