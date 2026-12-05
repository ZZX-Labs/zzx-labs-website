/* ZZX shared canvas chart engine v6. Native canvas; observations are not trades. */
(function () {
  "use strict";
  const W = window, D = document;
  if (W.ZZXChartEngine?.__version >= 6) return;
  const finite = v => (typeof v === "number" || typeof v === "string" && v.trim() !== "") && Number.isFinite(Number(v)) ? Number(v) : NaN;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const validPeriod = p => Number.isSafeInteger(p) && p > 0;
  const missing = a => Array.from(a, () => NaN);
  function movingAverage(values, period) {
    if (!validPeriod(period)) return missing(values);
    const a = Array.from(values, finite), out = missing(a);
    let sum = 0, count = 0;
    for (let i = 0; i < a.length; i++) {
      if (Number.isFinite(a[i])) { sum += a[i]; count++; }
      if (i >= period && Number.isFinite(a[i-period])) { sum -= a[i-period]; count--; }
      if (i >= period-1 && count === period) out[i] = finite(sum/period);
      // Periodic rebasing limits accumulated cancellation error.
      if ((i+1)%4096 === 0 || !Number.isFinite(sum)) {
        sum = 0; count = 0;
        for (let j = Math.max(0,i-period+1); j <= i; j++) if (Number.isFinite(a[j])) { sum += a[j]; count++; }
      }
    }
    return out;
  }
  function ema(values, period) {
    if (!validPeriod(period)) return missing(values);
    const alpha = 2/(period+1); let previous = NaN;
    return Array.from(values, v => {
      const n = finite(v); if (!Number.isFinite(n)) return NaN;
      previous = Number.isFinite(previous) ? n*alpha+previous*(1-alpha) : n;
      return finite(previous);
    });
  }
  // Sliding population variance using removable Welford moments.
  function stddev(values, period) {
    if (!validPeriod(period)) return missing(values);
    const a = Array.from(values, finite), out = missing(a);
    let n = 0, mean = 0, m2 = 0;
    function add(x) { if (!Number.isFinite(x)) return; n++; const d=x-mean; mean+=d/n; m2+=d*(x-mean); }
    function remove(x) {
      if (!Number.isFinite(x)) return;
      if (n<=1) { n=0; mean=0; m2=0; return; }
      const next=mean-(x-mean)/(n-1); m2-=(x-mean)*(x-next); mean=next; n--;
    }
    for (let i=0;i<a.length;i++) {
      if (i>=period) remove(a[i-period]); add(a[i]);
      if ((i+1)%1024===0 || m2<0 || !Number.isFinite(m2)) {
        n=0; mean=0; m2=0;
        for(let j=Math.max(0,i-period+1);j<=i;j++) add(a[j]);
      }
      if (n===period) out[i]=finite(Math.sqrt(Math.max(0,m2)/n));
    }
    return out;
  }
  function zscore(values, period) {
    const a=Array.from(values,finite), m=movingAverage(a,period), s=stddev(a,period);
    return a.map((v,i)=>Number.isFinite(v)&&Number.isFinite(m[i])&&s[i]>0?finite((v-m[i])/s[i]):NaN);
  }
  function transform(values,name) {
    const a=Array.from(values,finite);
    switch(name) {
      case "sma_5": return movingAverage(a,5);
      case "sma_20": return movingAverage(a,20);
      case "ema_10": return ema(a,10);
      case "ema_50": return ema(a,50);
      case "zscore_20": return zscore(a,20);
      case "volatility_20": return stddev(a.map((v,i)=>i&&a[i-1]>0&&v>0?Math.log(v)-Math.log(a[i-1]):NaN),20);
      case "delta": return a.map((v,i)=>i?finite(v-a[i-1]):NaN);
      case "pct_change": return a.map((v,i)=>i&&a[i-1]!==0?finite((v/a[i-1]-1)*100):NaN);
      case "cumulative_return": {
        let first=NaN;
        return a.map(v=>{if(!Number.isFinite(first)&&Number.isFinite(v)&&v!==0)first=v;return finite((v/first-1)*100);});
      }
      case "drawdown": {
        let peak=-Infinity;
        return a.map(v=>{if(!Number.isFinite(v))return NaN;peak=Math.max(peak,v);return peak>0?finite((v/peak-1)*100):NaN;});
      }
      default: return a;
    }
  }
  function nice(v) {
    const n=finite(v); if(!Number.isFinite(n))return "—";
    if(n===0)return "0";
    const a=Math.abs(n);
    for(const [scale,suffix] of [[1e12,"T"],[1e9,"B"],[1e6,"M"],[1e3,"K"]])if(a>=scale)return (n/scale).toFixed(2)+suffix;
    return a>=1?n.toFixed(2):a>=1e-4?n.toFixed(6):n.toExponential(3);
  }
  const normalized=new WeakSet();
  function timestamp(p) {
    if(normalized.has(p))return p.t;
    const raw=p.t??p.ts_ms??p.timestamp??p.updated_at;
    if(raw==null)return NaN;
    const n=finite(raw);
    // Explicit millisecond fields always stay in milliseconds; preserve legacy
    // seconds inference for t/timestamp, including numeric strings.
    const ms=Number.isFinite(n)?(p.t==null&&p.ts_ms!=null?n:Math.abs(n)<1e11?n*1000:n):typeof raw==="string"?Date.parse(raw):NaN;
    return Number.isFinite(ms)&&Math.abs(ms)<=8640000000000000?ms:NaN;
  }
  function normalizePoint(p) {
    if(!p||typeof p!=="object"||Array.isArray(p))return null;
    const t=timestamp(p); if(!Number.isFinite(t))return null;
    const row={...p,t}; normalized.add(row); return row;
  }
  function normalizePoints(points) {
    const map=new Map();
    for(const p of Array.isArray(points)?points:[]) {const row=normalizePoint(p);if(row)map.set(row.t,row);}
    return [...map.values()].sort((a,b)=>a.t-b.t);
  }
  function lower(a,t,upper=false) {
    let l=0,r=a.length;while(l<r){const m=l+Math.floor((r-l)/2);if(a[m].t<t||(upper&&a[m].t===t))l=m+1;else r=m;}return l;
  }
  function valuesFor(points,metric,name) {
    const raw=points.map(p=>finite(metric==="ohlc"?p.close??p.price:p[metric]));
    if(!name||name==="raw")return raw;
    // Explicit acquisition gaps reset segment-local rolling statistics. Do not
    // restart long-horizon returns/drawdown merely because a sample is absent.
    if(name==="cumulative_return"||name==="drawdown")return transform(raw,name);
    const out=[];let start=0;
    for(let i=1;i<=points.length;i++)if(i===points.length||points[i].gap_before===true){
      for(const v of transform(raw.slice(start,i),name))out.push(v);start=i;
    }
    return out;
  }
  function recipeCopy(recipe) {
    const r={metric:"price",transform:"raw",renderer:"line",...recipe};
    r.metric=r.metric||"price";r.transform=r.transform||"raw";r.renderer=r.renderer||"line";
    r.overlays=Array.isArray(r.overlays)?r.overlays.filter(x=>x&&typeof x==="object").map(x=>({...x,dash:Array.isArray(x.dash)?x.dash.slice():[]})):[];
    r.referenceLines=Array.isArray(r.referenceLines)?r.referenceLines.filter(x=>x&&typeof x==="object").map(x=>({...x,dash:Array.isArray(x.dash)?x.dash.slice():undefined})):[];return r;
  }
  function ohlc(p,range=false) {
    const high=finite(p.high),low=finite(p.low),open=finite(p.open),close=finite(p.close);
    if(!Number.isFinite(high)||!Number.isFinite(low)||high<low)return null;
    if(!range&&(!Number.isFinite(open)||!Number.isFinite(close)||Math.min(open,close)<low||Math.max(open,close)>high))return null;
    return {high,low,open,close};
  }
  const instances=new WeakMap();
  class Chart {
    constructor(canvas,tooltip,options={}) {
      if(!canvas?.getContext)throw Error("chart canvas unavailable");
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("2D canvas unavailable");
      instances.get(canvas)?.destroy();instances.set(canvas,this);
      this.canvas=canvas;this.ctx=ctx;this.tooltip=tooltip||null;this.options={...options};this.points=[];
      this.recipe=recipeCopy({});this.viewStart=0;this.viewEnd=1;this.hoverIndex=-1;this.drag=null;
      this.dpr=1;this.width=0;this.height=0;this._destroyed=false;this._resizeObserver=null;this._frame=null;this._resizePending=false;
      this._sizeOverrides=new Map();this._originalSize={width:canvas.getAttribute("width"),height:canvas.getAttribute("height")};this._backingSize=null;this._life=new AbortController();this._tabAdded=!canvas.hasAttribute("tabindex");this._ariaAdded=!canvas.hasAttribute("aria-label");
      this.prepare();this.bind();this.resize();
    }
    bind() {
      const c=this.canvas,s=this._life.signal,on=(target,event,fn,opts={})=>target.addEventListener(event,fn,{...opts,signal:s});
      on(W,"resize",()=>this.requestDraw(true));on(W,"zzx:widget-theme",()=>this.requestDraw());
      on(c,"pointermove",e=>this.pointerMove(e));on(c,"pointerleave",()=>{if(!this.drag)this.clearHover();});
      on(c,"pointerdown",e=>{if(this.drag||e.button!==0||e.isPrimary===false)return;this.drag={id:e.pointerId,x:e.clientX,start:this.viewStart,end:this.viewEnd};this.clearHover();try{c.setPointerCapture(e.pointerId);}catch(_){} });
      const finish=e=>{if(this.drag?.id!==e.pointerId)return;this.drag=null;try{if(c.hasPointerCapture?.(e.pointerId))c.releasePointerCapture(e.pointerId);}catch(_){} };
      for(const ev of ["pointerup","pointercancel","lostpointercapture"])on(c,ev,finish);
      on(W,"pointerup",finish);on(W,"pointercancel",finish);on(W,"blur",()=>{const id=this.drag?.id;this.drag=null;try{if(id!=null&&c.hasPointerCapture?.(id))c.releasePointerCapture(id);}catch(_){}this.clearHover();});
      on(c,"wheel",e=>this.wheel(e),{passive:false});on(c,"dblclick",()=>this.resetZoom());on(c,"keydown",e=>this.keyDown(e));on(c,"blur",()=>this.clearHover());
      if(this._tabAdded)c.tabIndex=0;
      if(this._ariaAdded)c.setAttribute("aria-label","Interactive chart. Left and right arrows pan, plus and minus zoom, Escape resets.");
      if(typeof W.ResizeObserver==="function") {this._resizeObserver=new W.ResizeObserver(()=>this.requestDraw(true));this._resizeObserver.observe(c);}
    }
    destroy() {
      if(this._destroyed)return;this._destroyed=true;this._life.abort();this._resizeObserver?.disconnect();
      if(this._frame!==null)W.cancelAnimationFrame(this._frame);this._frame=null;
      const id=this.drag?.id;this.drag=null;try{if(id!=null&&this.canvas.hasPointerCapture?.(id))this.canvas.releasePointerCapture(id);}catch(_){}
      if(this.tooltip)this.tooltip.hidden=true;
      if(this._tabAdded)this.canvas.removeAttribute("tabindex");if(this._ariaAdded)this.canvas.removeAttribute("aria-label");
      for(const [key,old] of this._sizeOverrides){if(this.canvas.style.getPropertyValue(key)===old.applied){if(old.value)this.canvas.style.setProperty(key,old.value,old.priority);else this.canvas.style.removeProperty(key);if(this._backingSize&&this.canvas[key]===this._backingSize[key]){const original=this._originalSize[key];if(original===null)this.canvas.removeAttribute(key);else this.canvas.setAttribute(key,original);}}}
      if(instances.get(this.canvas)===this)instances.delete(this.canvas);
    }
    requestDraw(resize=false) {
      if(this._destroyed)return;this._resizePending||=resize;if(this._frame!==null)return;
      this._frame=W.requestAnimationFrame(()=>{this._frame=null;const r=this._resizePending;this._resizePending=false;if(r)this.resize();else this.draw();});
    }
    resize() {
      if(this._destroyed)return;
      const rect=this.canvas.getBoundingClientRect();if(!(rect.width>0&&rect.height>0))return;
      const width=rect.width,height=rect.height;
      // Bound backing store to 16M pixels and 8192px per dimension.
      const dpr=Math.min(Math.max(1,finite(W.devicePixelRatio)||1),3,8192/width,8192/height,Math.sqrt(16e6/(width*height)));
      const bw=Math.max(1,Math.floor(width*dpr)),bh=Math.max(1,Math.floor(height*dpr));
      if(this.canvas.width!==bw)this.canvas.width=bw;if(this.canvas.height!==bh)this.canvas.height=bh;
      // An unstyled canvas uses its backing dimensions as CSS intrinsic size.
      // Stabilize only axes whose layout actually changed after resizing.
      const after=this.canvas.getBoundingClientRect();
      for(const [key,original,actual] of [["width",width,after.width],["height",height,after.height]]){
        if(Math.abs(original-actual)>0.5){const st=this.canvas.style;const old=this._sizeOverrides.get(key)||{value:st.getPropertyValue(key),priority:st.getPropertyPriority(key)};old.applied=original+"px";st.setProperty(key,old.applied);this._sizeOverrides.set(key,old);}
      }
      this._backingSize={width:bw,height:bh};this.width=width;this.height=height;this.dpr=dpr;this.ctx.setTransform(bw/width,0,0,bh/height,0,0);this.draw();
    }
    prepare() {
      const r=this.recipe;this._renderer=r.renderer||"line";
      // Price OHLC cannot share an axis with a transformed series by default.
      if(["candles","ohlc","range"].includes(this._renderer)&&r.transform!=="raw")this._renderer="line";
      this._ohlc=["candles","ohlc","range"].includes(this._renderer)?this.points.map(p=>ohlc(p,this._renderer==="range")):null;
      this._values=this._ohlc?this._ohlc.map(p=>p?(Number.isFinite(p.close)&&p.close>=p.low&&p.close<=p.high?p.close:p.low/2+p.high/2):NaN):valuesFor(this.points,r.metric||"price",r.transform||"raw");
      this._overlays=r.overlays.map(o=>({...o,values:valuesFor(this.points,o.metric||r.metric||"price",o.transform||"raw")}));
    }
    range() {
      const a=this.points;if(!a.length)return [0,0];
      const first=a[0].t,last=a.at(-1).t,total=last-first;
      if(!total)return [0,a.length];
      const from=first+total*this.viewStart,to=first+total*this.viewEnd;
      const l=lower(a,from),r=lower(a,to,true);
      if(l<r)return [l,r];
      // A zoom window in an acquisition gap stays empty instead of inventing observations.
      return [l,l];
    }
    viewBounds() {
      if(!this.points.length)return null;
      const first=this.points[0].t,total=this.points.at(-1).t-first;
      return {from:first+total*this.viewStart,to:first+total*this.viewEnd,full:this.viewStart<=1e-6&&this.viewEnd>=1-1e-6,right:this.viewEnd>=1-1e-6};
    }
    restoreView(b,{followRight=false}={}) {
      if(!b||b.full||this.points.length<2||!Number.isFinite(b.from)||!Number.isFinite(b.to)){this.viewStart=0;this.viewEnd=1;return;}
      const first=this.points[0].t,total=this.points.at(-1).t-first;
      const span=clamp((b.to-b.from)/total,0.002,1);
      this.viewStart=followRight&&b.right?1-span:clamp((b.from-first)/total,0,1-span);this.viewEnd=this.viewStart+span;
    }
    setData(points,recipe,options={}) {
      if(this._destroyed)return;const b=options.preserveView===true?this.viewBounds():null;
      this.points=normalizePoints(points);if(recipe)this.recipe=recipeCopy(recipe);this.prepare();
      this.restoreView(b,{followRight:options.followRight===true});this.hoverIndex=-1;if(this.tooltip)this.tooltip.hidden=true;this.draw();
    }
    setRecipe(recipe,{preserveView=true}={}) {
      if(this._destroyed)return;if(recipe)this.recipe=recipeCopy(recipe);if(!preserveView){this.viewStart=0;this.viewEnd=1;}this.prepare();this.clearHover();this.draw();
    }
    append(point,recipe=null,{maxPoints=20000,followRight=true}={}) {
      if(this._destroyed)return;const row=normalizePoint(point);if(!row)return;const b=this.viewBounds();
      const i=lower(this.points,row.t);if(this.points[i]?.t===row.t)this.points.splice(i,1,row);else this.points.splice(i,0,row);
      const cap=Number.isSafeInteger(maxPoints)&&maxPoints>0?maxPoints:20000;if(this.points.length>cap)this.points.splice(0,this.points.length-cap);
      if(recipe)this.recipe=recipeCopy(recipe);this.prepare();this.restoreView(b,{followRight});this.hoverIndex=-1;if(this.tooltip)this.tooltip.hidden=true;this.draw();
    }
    visible(){const [l,r]=this.range();return this.points.slice(l,r).map((p,i)=>{const row={...p,__index:l+i};normalized.add(row);return row;});}
    resetZoom(){this.viewStart=0;this.viewEnd=1;this.clearHover();this.draw();}
    plot(){const w=this.width,h=this.height,l=Math.min(66,w*.30),r=Math.min(18,w*.08),t=Math.min(16,h*.12),b=Math.min(38,h*.25);return {l,r,t,b,w:Math.max(1,w-l-r),h:Math.max(1,h-t-b)};}
    wheel(e){
      if(this.points.length<3)return;const rect=this.canvas.getBoundingClientRect(),p=this.plot();
      const scale=e.deltaMode===1?16:e.deltaMode===2?Math.max(1,rect.height):1,dx=(Number(e.deltaX)||0)*scale,dy=(Number(e.deltaY)||0)*scale;
      if(e.shiftKey||Math.abs(dx)>Math.abs(dy)*.65){if(this.viewEnd-this.viewStart>=1)return;e.preventDefault();this.panBy((e.shiftKey&&Math.abs(dx)<1?dy:dx)/p.w*1.35);return;}
      if(!dy)return;e.preventDefault();this.zoomAround(clamp((e.clientX-rect.left-p.l)/p.w,0,1),Math.pow(dy>0?1.16:.84,clamp(Math.abs(dy)/100,.35,4)));
    }
    panBy(f){const span=this.viewEnd-this.viewStart;if(span>=1||!Number.isFinite(f))return;this.viewStart=clamp(this.viewStart+span*f,0,1-span);this.viewEnd=this.viewStart+span;this.clearHover();}
    zoomAround(cursor,factor){if(this.points.length<2||!Number.isFinite(factor)||factor<=0||!Number.isFinite(cursor))return;const span=this.viewEnd-this.viewStart,next=clamp(span*factor,.002,1);this.viewStart=clamp(this.viewStart+(span-next)*clamp(cursor,0,1),0,1-next);this.viewEnd=this.viewStart+next;this.clearHover();}
    keyDown(e){if(e.altKey||e.ctrlKey||e.metaKey)return;const k=e.key;const action={Escape:()=>this.resetZoom(),"0":()=>this.resetZoom(),ArrowLeft:()=>this.panBy(-.12),ArrowRight:()=>this.panBy(.12),"+":()=>this.zoomAround(.5,.82),"=":()=>this.zoomAround(.5,.82),"-":()=>this.zoomAround(.5,1.18),"_":()=>this.zoomAround(.5,1.18)}[k];if(Object.hasOwn({Escape:1,"0":1,ArrowLeft:1,ArrowRight:1,"+":1,"=":1,"-":1,"_":1},k)&&action){e.preventDefault();action();}}
    pointerMove(e){
      const rect=this.canvas.getBoundingClientRect(),p=this.plot();
      if(this.drag){if(e.pointerId!==this.drag.id)return;const span=this.drag.end-this.drag.start;this.viewStart=clamp(this.drag.start-(e.clientX-this.drag.x)/p.w*span,0,1-span);this.viewEnd=this.viewStart+span;this.requestDraw();return;}
      const [l,r]=this.range();if(l===r){this.clearHover();return;}
      const bounds=this.viewBounds(),t=bounds.from+(bounds.to-bounds.from)*clamp((e.clientX-rect.left-p.l)/p.w,0,1);
      let i=clamp(lower(this.points,t),l,r-1);if(i>l&&Math.abs(this.points[i-1].t-t)<=Math.abs(this.points[i].t-t))i--;
      this.hoverIndex=i;this.requestDraw();this.showTooltip(e,{...this.points[i],__index:i});
    }
    clearHover(){this.hoverIndex=-1;if(this.tooltip)this.tooltip.hidden=true;this.requestDraw();}
    showTooltip(e,point){
      if(!this.tooltip||!point)return;let rows;
      try{rows=this.options.tooltipFormatter?.(point,this.recipe);}catch(_){}
      if(!Array.isArray(rows))rows=[new Date(point.t).toLocaleString(),`price ${nice(point.price??point.close)}`,`open ${nice(point.open)} · high ${nice(point.high)} · low ${nice(point.low)} · close ${nice(point.close)}`,`volume ${nice(point.volume_24h_btc)} BTC (rolling 24h)`,`change ${nice(point.change)} · ${nice(point.change_pct)}%`,...(point.sample_kind==="point"?["Price observation · not trade OHLC"]:[])];
      const tip=this.tooltip;tip.replaceChildren();for(const row of rows){const el=D.createElement("div");el.textContent=String(row);tip.append(el);}tip.hidden=false;
      const host=(tip.offsetParent||this.canvas.parentElement||this.canvas).getBoundingClientRect();tip.style.left=clamp(e.clientX-host.left+12,0,Math.max(0,host.width-tip.offsetWidth))+"px";tip.style.top=clamp(e.clientY-host.top-tip.offsetHeight-8,0,Math.max(0,host.height-tip.offsetHeight))+"px";
    }
    exportPNG(filename="chart.png") {
      return new Promise((resolve,reject)=>{if(this._destroyed||!this.canvas.toBlob){reject(Error("canvas export unavailable"));return;}this.draw();try{this.canvas.toBlob(blob=>{if(!blob){reject(Error("canvas export failed"));return;}const href=URL.createObjectURL(blob),link=D.createElement("a");link.href=href;link.download=String(filename);try{D.body.append(link);link.click();resolve(blob);}catch(e){reject(e);}finally{link.remove();W.setTimeout(()=>URL.revokeObjectURL(href),1000);}},"image/png");}catch(e){reject(e);}});
    }
    draw(){
      if(this._destroyed||!this.width||!this.height||!this.canvas.isConnected||!this.canvas.getClientRects().length)return;
      const c=this.ctx,w=this.width,h=this.height,p=this.plot(),r=this.recipe,renderer=this._renderer;
      const style=W.getComputedStyle(this.canvas),token=(key,fallback)=>style.getPropertyValue("--zzx-"+key).trim()||fallback;
      const font=token("user-font-body",token("font-mono",'"IBM Plex Mono", monospace'));
      const primary=r.stroke&&r.stroke!=="#c0d674"?r.stroke:token("accent","#c0d674"),accent=r.accent&&r.accent!=="#e6a42b"?r.accent:token("accent-alt","#e6a42b"),up=token("up",primary),down=token("down","#d67474"),muted=token("muted","#777"),grid=token("border-soft","#303030");
      const [l,end]=this.range(),a=this.points,values=this._values,overlays=this._overlays;
      c.save();try{
        c.clearRect(0,0,w,h);c.globalAlpha=1;c.setLineDash([]);c.textAlign="left";c.font=`12px ${font}`;c.fillStyle=muted;
        if(l===end){c.fillText("history unavailable in view",8,Math.min(22,h-2));return;}
        let min=Infinity,max=-Infinity;const include=v=>{if(Number.isFinite(v)){min=Math.min(min,v);max=Math.max(max,v);}};
        for(let i=l;i<end;i++){if(!this._ohlc)include(values[i]);else{const q=this._ohlc[i];if(q){include(q.high);include(q.low);}}for(const o of overlays)include(o.values[i]);}
        for(const line of r.referenceLines)include(finite(line.value));
        if(min===Infinity){c.fillText("metric unavailable in view",8,Math.min(22,h-2));return;}
        if(["baseline","bars","histogram"].includes(renderer))include(0);
        if(min===max){const pad=Math.max(Math.abs(min)*.01,Math.abs(min)<1?1e-9:1);min-=pad;max+=pad;}
        let span=max-min;if(!Number.isFinite(span)||span<=0){c.fillText("metric range unsupported",8,Math.min(22,h-2));return;}
        const margin=span*.06;min-=margin;max+=margin;span=max-min;
        const bounds=this.viewBounds(),timeSpan=bounds.to-bounds.from;
        const x=i=>p.l+(timeSpan>0?(a[i].t-bounds.from)/timeSpan:.5)*p.w,y=v=>p.t+(max-v)/span*p.h;
        c.font=`10px ${font}`;c.textBaseline="alphabetic";c.lineWidth=1;c.strokeStyle=grid;
        for(let k=0;k<=4;k++){const yy=p.t+k/4*p.h;c.beginPath();c.moveTo(p.l,yy);c.lineTo(w-p.r,yy);c.stroke();c.fillStyle=muted;c.fillText(nice(max-span*k/4),2,yy+3,Math.max(1,p.l-4));}
        const tickCount=Math.max(1,Math.min(4,Math.floor(p.w/75))),multiDay=new Date(bounds.from).toDateString()!==new Date(bounds.to).toDateString();
        const format=new Intl.DateTimeFormat(undefined,multiDay?{month:"short",day:"numeric",...(timeSpan<3*86400000?{hour:"2-digit",minute:"2-digit"}:{year:timeSpan>31536000000?"2-digit":undefined})}:{hour:"2-digit",minute:"2-digit",...(timeSpan<120000?{second:"2-digit"}:{})});
        for(let k=0;k<=tickCount;k++){const fraction=k/tickCount,xx=p.l+fraction*p.w,label=format.format(new Date(bounds.from+timeSpan*fraction)),tw=Math.min(c.measureText(label).width,p.w);c.strokeStyle=grid;c.beginPath();c.moveTo(xx,p.t);c.lineTo(xx,p.t+p.h);c.stroke();c.fillStyle=muted;c.fillText(label,clamp(xx-tw/2,p.l,p.l+p.w-tw),h-Math.min(10,p.b*.25),Math.max(1,p.w));if(!timeSpan)break;}
        c.save();try{c.beginPath();c.rect(p.l,p.t,p.w,p.h);c.clip();
        const dash=v=>Array.isArray(v)?v.filter(n=>Number.isFinite(n)&&n>=0).slice(0,32):[];
        // Pixel-column envelope reduction retains first, last, min and max in
        // temporal order. Never combine across missing values or explicit gaps.
        function segments(series,reduce,visit){let segment=[],bucket=[],col=null;function flush(){if(!bucket.length)return;let lo=bucket[0],hi=lo;for(const i of bucket){if(series[i]<series[lo])lo=i;if(series[i]>series[hi])hi=i;}for(const i of [...new Set([bucket[0],lo,hi,bucket.at(-1)])].sort((a,b)=>a-b))segment.push(i);bucket=[];}
          function endSegment(){flush();if(segment.length)visit(segment);segment=[];col=null;}
          for(let i=l;i<end;i++){if(a[i].gap_before===true)endSegment();if(!Number.isFinite(series[i])){endSegment();continue;}if(!reduce){segment.push(i);continue;}const next=Math.floor(x(i));if(next!==col){flush();col=next;}bucket.push(i);}endSegment();}
        function path(series,stroke=primary,width=1.5,dashes=[],mode="line"){
          c.strokeStyle=stroke;c.lineWidth=clamp(finite(width)||1,0.25,12);c.setLineDash(dash(dashes));
          segments(series,mode!=="step"&&end-l>p.w*4,indices=>{
            c.beginPath();let previous=null;for(const i of indices){const xx=x(i),yy=y(series[i]);if(previous===null)c.moveTo(xx,yy);else{if(mode==="step")c.lineTo(xx,previous);c.lineTo(xx,yy);}previous=yy;}
            if(indices.length===1){c.fillStyle=stroke;c.beginPath();c.arc(x(indices[0]),y(series[indices[0]]),1.8,0,Math.PI*2);c.fill();return;}
            if(mode==="area"){c.save();c.lineTo(x(indices.at(-1)),p.t+p.h);c.lineTo(x(indices[0]),p.t+p.h);c.closePath();c.globalAlpha=.16;c.fillStyle=stroke;c.fill();c.restore();c.beginPath();indices.forEach((i,j)=>j?c.lineTo(x(i),y(series[i])):c.moveTo(x(i),y(series[i])));}
            c.stroke();
          });c.setLineDash([]);
        }
        const barWidth=i=>{const prev=i>l?x(i)-x(i-1):Infinity,next=i+1<end?x(i+1)-x(i):Infinity;const distance=Math.min(prev,next,p.w/Math.max(1,end-l)*2);return Math.max(.65,Math.min(32,distance*.65));};
        if(renderer==="area"||renderer==="step")path(values,primary,1.5,[],renderer);
        else if(renderer==="bars"||renderer==="histogram"){const zero=y(0);for(let i=l;i<end;i++){const v=values[i];if(!Number.isFinite(v)||v===0)continue;const bw=barWidth(i);c.fillStyle=v>=0?up:down;c.globalAlpha=.68;c.fillRect(x(i)-bw/2,Math.min(zero,y(v)),bw,Math.max(1,Math.abs(zero-y(v))));}c.globalAlpha=1;}
        else if(renderer==="scatter"){c.fillStyle=primary;for(let i=l;i<end;i++)if(Number.isFinite(values[i])){c.beginPath();c.arc(x(i),y(values[i]),2,0,Math.PI*2);c.fill();}}
        else if(renderer==="baseline"){c.strokeStyle=accent;c.beginPath();c.moveTo(p.l,y(0));c.lineTo(p.l+p.w,y(0));c.stroke();path(values);}
        else if(this._ohlc){for(let i=l;i<end;i++){const q=this._ohlc[i];if(!q)continue;const xx=x(i),bw=barWidth(i),color=renderer==="range"?primary:q.close>=q.open?up:down;c.strokeStyle=color;c.fillStyle=color;c.lineWidth=1;c.beginPath();c.moveTo(xx,y(q.high));c.lineTo(xx,y(q.low));c.stroke();if(renderer==="ohlc"){c.beginPath();c.moveTo(xx-bw/2,y(q.open));c.lineTo(xx,y(q.open));c.moveTo(xx,y(q.close));c.lineTo(xx+bw/2,y(q.close));c.stroke();}else{const top=renderer==="range"?y(q.high):Math.min(y(q.open),y(q.close)),bottom=renderer==="range"?y(q.low):Math.max(y(q.open),y(q.close));c.globalAlpha=.65;c.fillRect(xx-bw/2,top,bw,Math.max(1,bottom-top));c.globalAlpha=1;}}
          if(renderer==="candles"&&r.showCloseLine!==false)path(values,r.closeLineStroke||primary,1.15);
        }else path(values);
        for(const o of overlays)path(o.values,o.stroke||accent,o.width||1,o.dash);
        for(const line of r.referenceLines){const v=finite(line.value);if(!Number.isFinite(v))continue;c.strokeStyle=line.stroke||accent;c.lineWidth=1;c.setLineDash(dash(line.dash??[4,4]));c.beginPath();c.moveTo(p.l,y(v));c.lineTo(p.l+p.w,y(v));c.stroke();c.setLineDash([]);if(line.label){c.fillStyle=line.stroke||accent;c.textAlign="right";c.fillText(String(line.label),p.l+p.w-2,Math.max(p.t+10,y(v)-3),p.w-4>0?p.w-4:1);c.textAlign="left";}}
        if(this.hoverIndex>=l&&this.hoverIndex<end){const i=this.hoverIndex,v=values[i],xx=x(i);c.strokeStyle=accent;c.lineWidth=1;c.beginPath();c.moveTo(xx,p.t);c.lineTo(xx,p.t+p.h);if(Number.isFinite(v)&&v>=min&&v<=max){c.moveTo(p.l,y(v));c.lineTo(p.l+p.w,y(v));}c.stroke();if(Number.isFinite(v)){c.fillStyle=accent;c.beginPath();c.arc(xx,y(v),3,0,Math.PI*2);c.fill();}}
        }finally{c.restore();}
      }finally{c.restore();}
    }
  }
  W.ZZXChartEngine=Object.freeze({__version:6,Chart,transform,movingAverage,ema,stddev,zscore,nice,normalizePoints});
})();
