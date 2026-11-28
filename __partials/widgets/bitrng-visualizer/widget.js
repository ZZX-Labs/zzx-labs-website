// Visualizer uses the canonical BitRNG service. Never publishes a private seed.
(() => {
  'use strict';
  const script=document.currentScript, W=window, D=document;
  function mount(root,core){
    if(root.__bitrngVizMounted)return;
    root.__bitrngVizMounted=true;
    const q=k=>root.querySelector(`[data-brv="${k}"]`), text=(k,v)=>{q(k).textContent=v;};
    const canvas=q('canvas'), ctx=canvas.getContext('2d');
    let service, sample=null, paused=false, revealed=false, busy=false, revision=0, timer=null, detach=null, disposed=false;
    let observer, intersection, onscreen=true;
    const visible=()=>root.isConnected&&!D.hidden&&root.getClientRects().length>0;
    function wipe(){if(sample?.raw instanceof Uint8Array)sample.raw.fill(0);else if(sample?.raw?.rolls)sample.raw.rolls.fill(0);sample=null;}
    function render(){
      if(!ctx)return;
      if(!sample){ctx.clearRect(0,0,canvas.width,canvas.height);}
      if(!visible())return;
      const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
      const dpr=Math.min(W.devicePixelRatio||1,2),w=rect.width,h=rect.height;
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
      const style=getComputedStyle(canvas), accent=style.getPropertyValue('--brv-accent').trim()||'#c0d674', alt=style.getPropertyValue('--brv-alt').trim()||'#e6a42b';
      ctx.fillStyle='#080808';ctx.fillRect(0,0,w,h);ctx.font='12px monospace';
      if(!sample){ctx.fillStyle=accent;ctx.fillText('No sample',12,22);return;}
      const dice=!(sample.raw instanceof Uint8Array),values=dice?sample.raw.rolls:Array.from(sample.raw),view=q('view').value;
      const margin=20, ww=w-2*margin,hh=h-2*margin;
      if(dice||view==='dice'){
        if(!dice){ctx.fillStyle=accent;ctx.fillText('Select the Polyhedra engine for dice samples.',12,22);return;}
        const bw=ww/values.length;values.forEach((v,i)=>{const x=margin+i*bw,bar=v/sample.raw.sides*(hh-20);ctx.fillStyle=accent;ctx.fillRect(x+2,h-margin-bar,Math.max(1,bw-4),bar);ctx.fillStyle=alt;ctx.textAlign='center';ctx.fillText(String(v),x+bw/2,h-margin-bar-5);});ctx.textAlign='left';
      }else if(view==='matrix'){
        const cols= Math.max(8,Math.min(64,Math.floor(ww/9))), n=values.length*8,rows=Math.ceil(n/cols),size=Math.min(ww/cols,hh/rows),x0=(w-cols*size)/2,y0=(h-rows*size)/2;
        for(let i=0;i<n;i++){ctx.fillStyle=(values[i>>3]>>(7-(i%8)))&1?accent:'#26301d';ctx.fillRect(x0+(i%cols)*size,y0+Math.floor(i/cols)*size,Math.max(1,size-2),Math.max(1,size-2));}
      }else if(view==='histogram'){
        const bins=new Array(256).fill(0);values.forEach(v=>bins[v]++);const peak=Math.max(1,...bins),bw=ww/256;ctx.fillStyle=accent;bins.forEach((v,i)=>{if(v)ctx.fillRect(margin+i*bw,h-margin-v/peak*hh,Math.max(1,bw),v/peak*hh);});ctx.fillStyle=alt;ctx.fillText('0',margin,h-4);ctx.fillText('255',w-margin-22,h-4);
      }else{
        ctx.strokeStyle=accent;ctx.lineWidth=1.5;ctx.beginPath();values.forEach((v,i)=>{const x=margin+i/Math.max(1,values.length-1)*ww,y=margin+(1-v/255)*hh;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
      }
    }
    function describe(){
      if(!sample){for(const k of ['engine','size','ones','distinct','shannon','time'])text(k,'—');render();return;}
      const dice=!(sample.raw instanceof Uint8Array),v=dice?sample.raw.rolls:Array.from(sample.raw),counts=new Map();let ones=0;
      for(const n of v){counts.set(n,(counts.get(n)||0)+1);if(!dice)for(let x=n;x;x>>=1)ones+=x&1;}
      let entropy=0;for(const count of counts.values()){const p=count/v.length;entropy-=p*Math.log2(p);}
      text('engine',sample.engine+' / '+sample.mode);text('size',dice?v.length+' rolls':v.length+' bytes');text('ones',dice?'N/A':`${ones}/${v.length*8} (${(ones/(v.length*8)*100).toFixed(1)}%)`);text('distinct',counts.size);text('shannon',entropy.toFixed(3)+' bits/'+(dice?'roll':'byte'));text('time',new Date(sample.at).toLocaleTimeString());
      canvas.setAttribute('aria-label',`${revealed?'Revealed':'Demonstration'} ${q('view').value} sample, ${v.length} ${dice?'rolls':'bytes'}`);render();
    }
    function status(){text('status',revealed?'REVEALED OUTPUT':paused?'Paused':'Demo sample');q('pause').textContent=paused?'Resume':'Pause';q('pause').setAttribute('aria-pressed',String(paused));text('note',revealed?'Actual output is visible. Do not share this screen. Clear or resume to discard.':'Independent demonstration samples; descriptive statistics only, not proof of cryptographic randomness.');}
    async function demo(){
      if(busy||!service||disposed)return;
      const token=++revision;busy=true;q('sample').disabled=true;
      try{const r=await service.generate(service.configuration());if(token!==revision||disposed){if(r.raw instanceof Uint8Array)r.raw.fill(0);return;}wipe();sample={...r,at:r.metadata.generatedAt};revealed=false;status();describe();}
      catch(e){if(token===revision){wipe();describe();text('status','Unavailable: '+e.message);}}
      finally{busy=false;q('sample').disabled=false;}
    }
    function schedule(){clearTimeout(timer);if(disposed)return;const delay=Number(q('interval').value);if(!delay||paused)return;timer=setTimeout(()=>{if(!root.isConnected){dispose();return;}if(visible()&&onscreen)void demo();schedule();},delay-Date.now()%delay);}
    function dispose(){if(disposed)return;disposed=true;revision++;clearTimeout(timer);wipe();detach?.();observer?.disconnect();intersection?.disconnect();D.removeEventListener('visibilitychange',visibility);}
    function visibility(){if(!visible()&&revealed){revision++;wipe();revealed=false;status();describe();}else if(visible())render();}
    q('view').onchange=()=>{service?.save('viz.view',q('view').value);describe();};
    q('interval').onchange=()=>{service?.save('viz.interval',q('interval').value);schedule();};
    q('sample').onclick=()=>{if(busy)return;revision++;wipe();revealed=false;status();describe();void demo();};
    q('pause').onclick=()=>{paused=!paused;revision++;if(!paused){wipe();revealed=false;describe();if(!busy)void demo();}status();schedule();};
    q('clear').onclick=()=>{revision++;paused=true;revealed=false;wipe();status();describe();schedule();};
    const url=script?.src?new URL('../bitrng/service.js',script.src).href:(core?.url?.('/__partials/widgets/bitrng/service.js')||'/__partials/widgets/bitrng/service.js');
    async function init(){try{
      service=await import(url);if(!root.isConnected)return;
      const view=service.preference('viz.view','matrix'), interval=service.preference('viz.interval','5000');
      q('view').value=['matrix','histogram','waveform','dice'].includes(view)?view:'matrix';q('interval').value=['0','5000','30000','60000'].includes(interval)?interval:'5000';
      detach=service.attachVisualizer(r=>{if(!r){if(revealed){revision++;wipe();revealed=false;status();describe();}return false;}if(!visible()){if(r.raw instanceof Uint8Array)r.raw.fill(0);return false;}revision++;paused=true;revealed=true;wipe();sample=r;status();describe();schedule();return true;});
      observer=new ResizeObserver(()=>{if(!root.isConnected){dispose();return;}visibility();});observer.observe(canvas);
      if(W.IntersectionObserver){intersection=new IntersectionObserver(e=>{onscreen=e[0].isIntersecting;});intersection.observe(canvas);}
      D.addEventListener('visibilitychange',visibility);root.__zzxBitrngVizStop=dispose;await demo();schedule();
    }catch(e){text('status','Module unavailable: '+e.message);q('sample').textContent='Retry';q('sample').onclick=()=>{q('sample').textContent='New demo sample';init();};}}
    void init();
  }
  W.ZZXWidgetsCore.onMount('bitrng-visualizer',mount);
})();
