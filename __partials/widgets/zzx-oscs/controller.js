import {bindRotary,paintRotary} from '../_shared/hardware.js';
import {defaults,presets,preset,sanitize} from './engines/config.js';
import {waves,frequencies,timebases,gains,ratios,acquire,acCouple} from './engines/signal.js';
import {measure,triggerIndex} from './engines/measure.js';
import {spectrum} from './engines/fft.js';
import {scope,spectrumView,meterView} from './engines/display.js';
import {AudioIO} from './engines/audio.js';
const KEY='zzx.oscs.v1';
export function mountOSCS(root){
 const r=root.matches('.zzx-oscs')?root:root.querySelector('.zzx-oscs');if(!r||r.dataset.oscsMounted)return;
 const q=k=>r.querySelector(`[data-os="${k}"]`),read=(k,v)=>{const e=r.querySelector(`[data-read="${k}"]`);if(e.textContent!==String(v))e.textContent=v;},canvas=q('canvas'),ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Canvas unavailable');
 r.dataset.oscsMounted='1';const audio=new AudioIO(),motion=matchMedia('(prefers-reduced-motion: reduce)');let saved;try{saved=JSON.parse(localStorage.getItem(KEY));}catch{}let s=sanitize(saved||defaults);let releaseConfig=()=>{};if(motion.matches)s.paused=true;
 let source='sim',pending=false,visible=false,disposed=false,raf=0,last=0,armed=s.trigger==='single',capture=null,elapsed=0,revision=0;
 const knobs=Object.fromEntries([...r.querySelectorAll('[data-knob]')].map(e=>[e.dataset.knob,e]));const options=[...r.querySelectorAll('[data-setting]')];const library=q('presetSelect');library.replaceChildren(...presets.map(([n],i)=>new Option(String(i).padStart(2,'0')+' · '+n,String(i))));
 const message=t=>{q('message').textContent=t;},status=(t,state='')=>{if(q('status').textContent!==t)q('status').textContent=t;if(q('status').dataset.state!==state)q('status').dataset.state=state;};
 const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}window.ZZXWidgetConfig?.remember();};
 const format=(k,v)=>({preset:String(v).padStart(2,'0'),wave:waves[v],frequency:frequencies[v]+' Hz',amplitude:v+' Vpp',offset:v+' V',duty:v+'%',ratio:ratios[v]+'×',phase:v+'°',timebase:(timebases[v]*1000)+' ms',gain:gains[v]+(source==='sim'?' V/div':' FS/div'),gainB:gains[v]+' V/div',level:v+(source==='sim'?' V':' FS'),resistance:v+' Ω'})[k];
 function paint(k){const el=knobs[k],v=+el.value,label=format(k,v);paintRotary(el,k==='preset'?presets[v][0]:label);r.querySelector(`[data-value="${k}"]`).textContent=label;}
 function sync(){for(const [k,e] of Object.entries(knobs)){e.value=s[k];e.disabled=source==='mic'&&['wave','frequency','amplitude','offset','duty','ratio','phase','gainB','resistance'].includes(k);paint(k);}for(const e of options){e.value=e.dataset.setting==='channel'&&source==='mic'?'a':s[e.dataset.setting];e.disabled=source==='mic'&&e.dataset.setting==='channel';}library.value=s.preset;q('presetName').textContent=String(s.preset).padStart(2,'0')+' · '+presets[s.preset][0];for(const b of r.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode));q('run').textContent=s.paused?'RESUME':'PAUSE';q('run').setAttribute('aria-pressed',String(!s.paused));q('arm').disabled=!['scope','oscillator','generator'].includes(s.mode);q('mic').setAttribute('aria-pressed',String(source==='mic'));q('sim').setAttribute('aria-pressed',String(source==='sim'));q('tone').setAttribute('aria-pressed',String(!!audio.output));q('tone').disabled=source==='mic'||pending;q('mic').disabled=pending;q('stop').disabled=!pending&&!audio.output&&source!=='mic';read('source',source==='sim'?'SIM · V':'MIC · FS');}
 function stopAudio(){revision++;audio.stop();pending=false;if(source!=='sim')capture=null;source='sim';sync();}
 const onScreen=()=>visible&&!document.hidden&&r.isConnected&&r.getClientRects().length>0;
 function schedule(){if(disposed)return;if(!r.isConnected){destroy();return;}if(!onScreen()){if(raf)cancelAnimationFrame(raf);raf=0;last=0;if(audio.output||audio.stream||pending){stopAudio();message('Audio stopped: instrument is not visible.');}status('STANDBY');return;}if(s.paused){if(raf)cancelAnimationFrame(raf);raf=0;last=0;status('PAUSED');return;}status(source==='mic'?'MIC LIVE':'SIM LIVE','live');if(!raf)raf=requestAnimationFrame(tick);}
 function tick(now){raf=0;if(!onScreen()||s.paused){schedule();return;}if(!last||now-last>=80){elapsed+=last?Math.min((now-last)/1000,.2):0;last=now;try{draw();}catch(e){s.paused=true;sync();message(e.message);status('ERROR','error');return;}}schedule();}
 function draw(){
  let a,b=null,rate,duration,triggered=false,m,fft=null,unit=source==='sim'?'V':'FS',trig='FREE';const f=frequencies[s.frequency],mic=source==='mic'?audio.capture():null;
  if(source==='mic'&&!mic)return;
  if(s.mode==='spectrum'||s.mode==='meter'){
   rate=mic?.rate||(s.mode==='spectrum'?48000:Math.max(4096,f*32*ratios[s.ratio]));
   const n=mic?(s.mode==='spectrum'?4096:mic.data.length):(s.mode==='spectrum'?4096:Math.min(262144,Math.max(4096,Math.ceil(rate*4/Math.min(f,f*ratios[s.ratio])))));
   a=mic?mic.data.slice(-n):acquire(s,s.channel==='b'?1:0,elapsed,rate,n);duration=a.length/rate;
   m=measure(a,rate);if(s.wave===5&&source==='sim')m.hz=null;
   if(s.mode==='spectrum'){if(s.coupling==='ac')a=acCouple(a);fft=spectrum(a,rate,s.window);spectrumView(ctx,canvas.width,canvas.height,fft,rate,source==='sim'?'dB re 1 V peak':'dBFS');}
   else meterView(ctx,canvas.width,canvas.height,m,unit,s,source==='sim');trig='N/A';
  }else{
   const desired=timebases[s.timebase]*10;rate=mic?.rate||Math.max(48000,Math.min(262144,Math.ceil(1024/desired)),f*32*ratios[s.ratio]);
   const n=mic?Math.max(2,Math.min(Math.floor(mic.data.length*.8),Math.round(desired*rate))):Math.min(32768,Math.max(2,Math.round(desired*rate)));duration=(n-1)/rate;
   let raw=mic?mic.data:acquire(s,s.channel==='b'?1:0,elapsed,rate,Math.ceil(n*1.5)+Math.min(Math.ceil(rate/Math.max(1,f*(s.channel==='b'?ratios[s.ratio]:1))),65536));
   let rawB=!mic&&s.channel==='both'?acquire(s,1,elapsed,rate,raw.length):null;
   if(s.coupling==='ac'){raw=acCouple(raw);if(rawB)rawB=acCouple(rawB);}
   const pre=Math.floor(n*.2),idx=triggerIndex(raw,s.level,s.slope,pre,raw.length-n+pre+1);triggered=idx>=0;trig=triggered?'TRIG':'AUTO';
   if(!triggered&&s.trigger!=='auto'){read('trigger','WAITING');return;}
   if(s.trigger==='single'&&!armed)return;
   const start=triggered?idx-pre:Math.max(0,raw.length-n);a=raw.slice(start,start+n);if(rawB)b=rawB.slice(start,start+n);
   m=measure(a,rate);if(s.wave===5&&source==='sim')m.hz=null;
   const title=(s.mode==='generator'?'FUNCTION GENERATOR':s.mode==='oscillator'?'OSCILLATOR':'DUAL CHANNEL SCOPE')+' / '+(source==='sim'?'SIMULATED':'MIC AUDIO');
   const shownB=source==='sim'&&s.channel==='b'?a:b;scope(ctx,canvas.width,canvas.height,source==='sim'&&s.channel==='b'?null:a,shownB,{gain:gains[s.gain],gainB:gains[s.gainB],duration,unit,triggered,title});
   if(s.trigger==='single'){armed=false;s.paused=true;sync();persist();trig='CAPTURED';}
  }
  capture={a,b,rate,source,mode:s.mode,channel:s.channel};const fmt=(v)=>v.toFixed(4)+' '+unit;
  read('freq',fft?(source==='sim'&&s.wave===6?'DC · no AC tone':fft.peakHz.toFixed(1)+' Hz (bin)'):m.hz===null?'—':m.hz.toFixed(2)+' Hz');read('rms',fmt(m.rms));read('pp',fmt(m.pp));read('dc',fmt(m.mean));read('ac',fmt(m.acRms));read('rate',(rate/1000).toFixed(2)+' kS/s');read('trigger',trig);
 }
 function redraw(){if(!disposed){try{draw();}catch(e){message(e.message);}}schedule();}
 function choose(i){if(audio.output||pending)stopAudio();s=preset(i);if(motion.matches)s.paused=true;armed=s.trigger==='single';sync();persist();redraw();}
 for(const [k,e] of Object.entries(knobs)){bindRotary(e);e.addEventListener('input',()=>{paint(k);if(k==='preset'){q('presetName').textContent=presets[+e.value][0]+' (preview)';return;}s[k]=+e.value;if((audio.output||pending)&&source==='sim'&&['wave','frequency','amplitude','duty'].includes(k)){stopAudio();message('Signal changed. Restart audible test tone to apply.');}if(s.paused)redraw();});e.addEventListener('change',()=>{if(k==='preset')choose(+e.value);else{persist();redraw();}});}
 for(const e of options)e.addEventListener('change',()=>{s[e.dataset.setting]=e.value;if(e.dataset.setting==='trigger'){armed=s.trigger==='single';if(armed)s.paused=false;}sync();persist();redraw();});
 for(const b of r.querySelectorAll('[data-mode]'))b.onclick=()=>{s.mode=b.dataset.mode;sync();persist();redraw();};
 library.onchange=()=>choose(+library.value);q('reset').onclick=()=>choose(s.preset);
 q('run').onclick=()=>{s.paused=!s.paused;if(!s.paused&&s.trigger==='single')armed=true;sync();persist();redraw();};q('arm').onclick=()=>{s.trigger='single';armed=true;s.paused=false;sync();persist();redraw();};
 q('mic').onclick=async()=>{stopAudio();const id=++revision;pending=true;sync();message('Requesting microphone permission…');try{const ok=await audio.microphone();if(id!==revision||!ok)return;source='mic';capture=null;s.paused=false;pending=false;message('Microphone active. Digital full-scale values only.');sync();redraw();}catch(e){if(id!==revision)return;stopAudio();message('Microphone unavailable: '+e.message);redraw();}};
 q('sim').onclick=()=>{stopAudio();message('Ideal simulated signal model.');redraw();};
 q('tone').onclick=async()=>{stopAudio();const id=++revision;pending=true;sync();try{const ok=await audio.tone(s);if(id!==revision||!ok)return;pending=false;sync();message('Audible test tone active; digital amplitude limited to 0.2; no DC offset.');}catch(e){if(id!==revision)return;stopAudio();message(e.message);}};
 q('stop').onclick=()=>{stopAudio();message('Audio stopped. Simulation selected.');redraw();};
 q('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await q('screen').requestFullscreen();}catch(e){message('Fullscreen unavailable: '+e.message);}};
 q('save').onclick=()=>{if(!capture){message('No capture to export');return;}const {a,b,rate,source,mode,channel}=capture;const unit=source==='sim'?'V_sim':'FS';let rows=[`time_s,${channel==='b'&&source==='sim'?'B':'A'}_${unit}${b?',B_'+unit:''}`];for(let i=0;i<a.length;i++)rows.push(`${i/rate},${a[i]}${b?','+b[i]:''}`);const url=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv'})),link=document.createElement('a');link.href=url;link.download=`zzx-oscs-${source}-${mode}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;schedule();},{threshold:.01});observer.observe(q('screen'));
 const visibility=()=>schedule();document.addEventListener('visibilitychange',visibility);const motionChange=()=>{if(motion.matches){s.paused=true;sync();schedule();}};motion.addEventListener('change',motionChange);
 const removal=new MutationObserver(()=>{if(!r.isConnected)destroy();});removal.observe(document.body,{childList:true,subtree:true});
 function destroy(){if(disposed)return;disposed=true;releaseConfig();revision++;if(raf)cancelAnimationFrame(raf);observer.disconnect();removal.disconnect();document.removeEventListener('visibilitychange',visibility);motion.removeEventListener('change',motionChange);audio.destroy();capture=null;delete r.dataset.oscsMounted;}
 releaseConfig=window.ZZXWidgetConfig?.register('zzx-oscs',{capture:()=>({...s}),validate:value=>sanitize(value),apply:value=>{stopAudio();s=value;if(motion.matches)s.paused=true;armed=s.trigger==='single';sync();persist();redraw();}})||(()=>{});
 sync();draw();schedule();return {destroy};
}
