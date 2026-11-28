// One mounted canvas; lazy-load only the selected visualization engine and preset.
(() => {
  'use strict';
  const script=document.currentScript, W=window, D=document;
  function mount(root,core){
    if(root.__bitrngVizMounted)return;root.__bitrngVizMounted=true;
    const q=k=>root.querySelector(`[data-brv="${k}"]`), text=(k,v)=>{q(k).textContent=v;};
    const canvas=q('canvas'), ctx=canvas.getContext('2d');
    let service,viz,analysis,entropy,preset,draw,sample,paused=false,revealed=false,busy=false,revision=0,raf=0,timer=0,detach,disposed=false,observer,intersection,onscreen=true,start=0,last=0,w=0,h=0;
    let presetRevision=0,ready=false,preRevealView="live";
    const reduced=W.matchMedia('(prefers-reduced-motion: reduce)');
    const visible=()=>root.isConnected&&!D.hidden&&root.getClientRects().length>0&&onscreen;
    const wipeRaw=raw=>{if(raw instanceof Uint8Array)raw.fill(0);else raw?.rolls?.fill(0);};
    function wipe(){wipeRaw(sample?.raw);sample=null;draw=null;ctx.clearRect(0,0,canvas.width,canvas.height);}
    function dimensions(){const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return false;const dpr=Math.min(W.devicePixelRatio||1,1.5,1280/rect.width,720/rect.height);const width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr));if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}w=width;h=height;return true;}
    function paint(t=0){if(!visible()||!dimensions()||!preset)return;ctx.save();try{if(q('view').value==='live'&&!revealed&&draw)draw(ctx,w,h,t);else if(sample)analysis.drawAnalysis(ctx,w,h,q('view').value,sample.raw,preset);else{ctx.fillStyle=preset.background;ctx.fillRect(0,0,w,h);}}finally{ctx.restore();}}
    function stopFrame(){if(raf)cancelAnimationFrame(raf);raf=0;last=0;}
    function frame(now){raf=0;if(disposed||paused||revealed||!visible()||q('view').value!=='live'||!draw||reduced.matches)return;const fps=Number(q('fps').value)||preset.fps;if(!last||now-last>=1000/fps-.8){paint((now-start)/1000);last=now;}raf=requestAnimationFrame(frame);}
    function animate(){stopFrame();if(!paused&&!revealed&&visible()&&q('view').value==='live'&&draw&&!reduced.matches){if(!start)start=performance.now();raf=requestAnimationFrame(frame);}}
    function describe(){
      if(!sample){for(const k of ['engine','size','ones','distinct','shannon','time'])text(k,'—');return;}
      const dice=!(sample.raw instanceof Uint8Array),values=dice?sample.raw.rolls:sample.raw,counts=new Map();let ones=0,shannon=0;
      for(const n of values){counts.set(n,(counts.get(n)||0)+1);if(!dice)for(let x=n;x;x>>=1)ones+=x&1;}
      for(const n of counts.values()){const p=n/values.length;shannon-=p*Math.log2(p);}
      text('engine',sample.engine+' / '+sample.mode);text('size',dice?values.length+' rolls':values.length+' bytes');text('ones',dice?'N/A':`${ones}/${values.length*8}`);text('distinct',counts.size);text('shannon',shannon.toFixed(3)+' bits/'+(dice?'roll':'byte'));text('time',new Date(sample.at).toLocaleTimeString());
    }
    function status(){const live=q('view').value==='live';text('status',revealed?'REVEALED OUTPUT':paused?'Paused':live?(reduced.matches?'Reduced motion':'LIVE ENTROPY'):'Demo sample');q('pause').textContent=paused?'Resume':'Pause';q('pause').setAttribute('aria-pressed',String(paused));q('preset-field').hidden=!live;q('random').disabled=!live||!ready||revealed;text('note',revealed?'Actual output is visible. Do not share this screen. Clear or resume to discard.':live?'Fresh independent CSPRNG seeds drive visual-only animation; no private BitRNG output is used.':'Independent demonstration samples; descriptive statistics only, not proof of randomness.');}
    async function demo(){
      if(busy||!ready||disposed||revealed||!visible())return;busy=true;const token=++revision;
      let raw,newDraw,r;
      try{const live=q('view').value==='live';if(live){raw=entropy.freshSeed();newDraw=await viz.createEngine(preset,raw);r={raw,engine:'visual CSPRNG',mode:preset.name,at:Date.now()};}else{const result=await service.generate(service.configuration());raw=result.raw;r={...result,at:result.metadata.generatedAt};}
        if(token!==revision||disposed){wipeRaw(raw);return;}
        wipe();sample=r;draw=newDraw;start=performance.now();describe();status();paint();animate();
      }catch(e){wipeRaw(raw);if(token===revision){text('status','Unavailable: '+e.message);stopFrame();}}
      finally{busy=false;if(token!==revision&&!disposed&&!paused&&!revealed&&ready&&visible())queueMicrotask(demo);}
    }
    function schedule(){clearTimeout(timer);if(disposed||paused||revealed||!ready)return;const delay=Number(q('interval').value);if(!delay)return;timer=setTimeout(()=>{if(!root.isConnected){dispose();return;}if(visible())void demo();schedule();},delay-Date.now()%delay);}
    async function choose(id){const token=++presetRevision;revision++;stopFrame();clearTimeout(timer);ready=false;try{const next=await viz.loadPreset(id);if(token!==presetRevision||disposed)return;preset=next;service.save('viz.preset',id);ready=true;if(!revealed){wipe();describe();if(!paused)void demo();else paint();}status();schedule();}catch(e){if(token!==presetRevision)return;ready=true;q('preset').value=preset.id;text('status','Preset unavailable; using previous configuration: '+e.message);if(!sample&&!paused&&!revealed)void demo();schedule();animate();}}
    function visibility(){if(!visible()){stopFrame();if(revealed){revision++;wipe();revealed=false;q('view').value=preRevealView;describe();status();}}else{if(!sample&&!paused&&!busy&&ready)void demo();else{paint((performance.now()-start)/1000);animate();}}}
    function dispose(){if(disposed)return;disposed=true;revision++;presetRevision++;clearTimeout(timer);stopFrame();wipe();detach?.();observer?.disconnect();intersection?.disconnect();D.removeEventListener('visibilitychange',visibility);reduced.removeEventListener?.('change',visibility);}
    q('view').onchange=()=>{revision++;stopFrame();wipe();revealed=false;paused=false;service?.save('viz.view.v2',q('view').value);status();describe();void demo();schedule();};
    q('interval').onchange=()=>{service?.save('viz.interval',q('interval').value);schedule();};
    q('fps').onchange=()=>{service?.save('viz.fps',q('fps').value);animate();};
    q('preset').onchange=()=>void choose(q('preset').value);
    q('random').onclick=()=>{if(!viz)return;const n=crypto.getRandomValues(new Uint8Array(1))[0];q('preset').value=viz.presets[n].id;void choose(q('preset').value);};
    q('sample').onclick=()=>{if(!ready)return;revision++;paused=false;revealed=false;stopFrame();wipe();status();void demo();schedule();};
    q('pause').onclick=()=>{paused=!paused;revision++;stopFrame();if(!paused&&revealed){wipe();revealed=false;q('view').value=preRevealView;describe();}if(!paused){if(!sample)void demo();else animate();}status();schedule();};
    q('clear').onclick=()=>{revision++;paused=true;revealed=false;stopFrame();wipe();describe();status();schedule();};
    const local=path=>script?.src?new URL(path,script.src).href:core?.url?.('/__partials/widgets/bitrng-visualizer/'+path)||'/__partials/widgets/bitrng-visualizer/'+path;
    async function init(){try{
      [service,viz,analysis,entropy]=await Promise.all([import(local('../bitrng/service.js')),import(local('engines/index.js')),import(local('engines/analysis.js')),import(local('engines/entropy.js'))]);
      if(!root.isConnected||disposed)return;
      const select=q('preset');select.replaceChildren();for(const p of viz.presets){const o=D.createElement('option');o.value=p.id;o.textContent=p.name;select.append(o);}
      const saved=service.preference('viz.preset',viz.DEFAULT.id);select.value=viz.presets.some(p=>p.id===saved)?saved:viz.DEFAULT.id;
      const view=service.preference('viz.view.v2','live'), interval=service.preference('viz.interval','5000'),fps=service.preference('viz.fps','30');
      q('view').value=['live','matrix','histogram','waveform','dice'].includes(view)?view:'live';q('interval').value=['0','1000','5000','30000','60000'].includes(interval)?interval:'5000';q('fps').value=['15','30','60'].includes(fps)?fps:'30';
      preset=viz.DEFAULT;ready=true;paused=reduced.matches;
      detach=service.attachVisualizer(r=>{if(!r){if(revealed){revision++;wipe();revealed=false;q('view').value=preRevealView;describe();status();}return false;}if(!visible()){wipeRaw(r.raw);return false;}revision++;stopFrame();clearTimeout(timer);wipe();sample=r;paused=true;if(!revealed)preRevealView=q('view').value;revealed=true;q('view').value=r.raw instanceof Uint8Array?'matrix':'dice';describe();status();paint();return true;});
      observer=new ResizeObserver(()=>{if(!root.isConnected)dispose();else visibility();});observer.observe(canvas);
      if(W.IntersectionObserver){intersection=new IntersectionObserver(e=>{onscreen=e[0].isIntersecting;visibility();});intersection.observe(canvas);}
      D.addEventListener('visibilitychange',visibility);reduced.addEventListener?.('change',visibility);root.__zzxBitrngVizStop=dispose;
      status();await choose(select.value);
    }catch(e){text('status','Module unavailable: '+e.message);q('sample').textContent='Retry';q('sample').onclick=()=>{q('sample').textContent='Reseed';init();};}}
    void init();
  }
  W.ZZXWidgetsCore.onMount('bitrng-visualizer',mount);
})();
