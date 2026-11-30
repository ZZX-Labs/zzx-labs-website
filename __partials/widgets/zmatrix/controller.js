import {bindRotary,paintRotary} from '../_shared/hardware.js';
import {presets,loadPreset,createRenderer} from './engines/index.js';
import {defaults,sanitize} from './engines/config.js';
const STORAGE='zzx.zmatrix.v3';
const num=(n)=>String(n).padStart(3,'0');
export function mountZMatrix(root){
 const r=root.matches('.zzx-zmatrix')?root:root.querySelector('.zzx-zmatrix');
 if(!r||r.dataset.zmatrixMounted)return; r.dataset.zmatrixMounted='1';
 const q=k=>r.querySelector(`[data-zm="${k}"]`),canvas=q('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx){q('status').textContent='NO CANVAS';delete r.dataset.zmatrixMounted;return;}
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 let stored=null;try{stored=JSON.parse(localStorage.getItem(STORAGE));}catch{}
 let settings=sanitize(stored||defaults);let releaseConfig=()=>{};if(motion.matches)settings.paused=true;
 const inputs=Object.fromEntries([...r.querySelectorAll('[data-knob]')].map(i=>[i.dataset.knob,i]));
 let renderer=null,active=null,requested=settings.preset,revision=0,loading=false,visible=false,disposed=false,raf=0,last=0,elapsed=0,seedAt=0,cycleAt=0,frames=0,measureAt=0;
 const select=q('select');select.replaceChildren(...presets.map((p,i)=>new Option(num(i)+' · '+p.name,String(i))));
 const status=(text,state='')=>{const el=q('status');if(el.textContent!==text)el.textContent=text;if(el.dataset.state!==state)el.dataset.state=state;};
 const message=text=>{q('message').textContent=text;};
 const persist=()=>{try{localStorage.setItem(STORAGE,JSON.stringify(settings));}catch{}window.ZZXWidgetConfig?.remember();};
 const format=(k,v)=>k==='preset'?num(v):k==='speed'?Number(v).toFixed(2)+'×':k==='depth'?Number(v).toFixed(2):k==='scale'?Number(v).toFixed(2)+'×':k==='fps'?v+' FPS':k==='reseed'?(+v===0?'MANUAL':v+' s'):String(v);
 function paint(k){const i=inputs[k];const v=i.value;const label=format(k,v);paintRotary(i,k==='preset'?presets[+v].name:label);r.querySelector(`[data-value="${k}"]`).textContent=label;}
 function sync(){for(const [k,i] of Object.entries(inputs)){i.value=String(k==='preset'?requested:settings[k]);paint(k);}select.value=String(requested);q('run').textContent=settings.paused?'RESUME':'PAUSE';q('run').setAttribute('aria-pressed',String(!settings.paused));q('cycle').setAttribute('aria-pressed',String(settings.cycle));q('bold').setAttribute('aria-pressed',String(settings.bold));q('head').setAttribute('aria-pressed',String(settings.head));}
 const isVisible=()=>visible&&!document.hidden&&r.isConnected&&r.getClientRects().length>0;
 const running=()=>isVisible()&&!settings.paused&&!!renderer;
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;last=0;frames=0;measureAt=0;}
 function draw(){if(!renderer)return;renderer.draw(ctx,canvas.width,canvas.height,elapsed,settings);}
 function schedule(){if(disposed)return;if(!r.isConnected){destroy();return;}if(running()){if(!loading)status('LIVE','live');if(!raf)raf=requestAnimationFrame(tick);}else{stop();q('fpsActual').textContent='— FPS';if(!loading&&renderer)status(settings.paused?'PAUSED':'STANDBY');}}
 function tick(now){raf=0;if(!running()){schedule();return;}if(!last){last=now;measureAt=now;}const delta=now-last;if(delta>=1000/settings.fps-1){elapsed+=Math.min(delta,250)/1000;last=now;try{draw();}catch(e){settings.paused=true;sync();status('ERROR','error');message(e.message);return;}frames++;if(now-measureAt>=1000){q('fpsActual').textContent=Math.round(frames*1000/(now-measureAt))+' FPS';frames=0;measureAt=now;}}
  if(!loading&&settings.cycle&&elapsed-cycleAt>=30){choose((settings.preset+1)%256);}
  else if(!loading&&settings.reseed&&elapsed-seedAt>=settings.reseed){reseed();}
  schedule();
 }
 async function choose(index,{restore=false}={}){index=(index+256)%256;requested=index;const token=++revision;loading=true;sync();status('LOADING');message('Loading '+presets[index].name+'…');
  try{const p=await loadPreset(index),next=await createRenderer(p);if(disposed||token!==revision)return;renderer=next;active=p;settings={...settings,preset:index,...(!restore?Object.fromEntries(['speed','density','scale','fps','reseed','depth','trail'].map(k=>[k,p[k]])): {})};elapsed=0;seedAt=cycleAt=0;last=0;loading=false;sync();q('name').textContent=num(index)+' · '+p.name;q('screenPreset').textContent=num(index)+' / '+p.name.split(' / ')[0].toUpperCase();q('detail').textContent=p.engine.toUpperCase()+' · 512-bit independent visual seed';message('Spatial renderer ready');persist();draw();schedule();}
  catch(e){if(disposed||token!==revision)return;loading=false;requested=settings.preset;sync();q('name').textContent=active?num(settings.preset)+' · '+active.name:'No preset loaded';message('Preset unavailable: '+e.message+' · select again to retry');schedule();status('ERROR','error');}
 }
 async function reseed(){if(!active){choose(requested);return;}const token=++revision;loading=true;try{const next=await createRenderer(active);if(disposed||token!==revision)return;renderer=next;seedAt=elapsed;loading=false;draw();message('Fresh independent visual seed');schedule();}catch(e){if(token===revision){loading=false;message(e.message);status('ERROR','error');}}}
 for(const [k,i] of Object.entries(inputs)){bindRotary(i);i.addEventListener('input',()=>{paint(k);if(k==='preset'){q('name').textContent=num(+i.value)+' · '+presets[+i.value].name+(+i.value===requested?'':' (preview)');return;}settings[k]=+i.value;if(!running()&&renderer)draw();});i.addEventListener('change',()=>{if(k==='preset')choose(+i.value);else{persist();if(k==='reseed')seedAt=elapsed;}});}
 select.addEventListener('change',()=>choose(+select.value));
 q('prev').onclick=()=>choose(requested-1);q('next').onclick=()=>choose(requested+1);
 q('random').onclick=()=>choose((requested+1+crypto.getRandomValues(new Uint32Array(1))[0]%255)%256);
 q('seed').onclick=()=>{if(!loading)reseed();};q('reset').onclick=()=>choose(requested);
 q('run').onclick=()=>{settings.paused=!settings.paused;sync();persist();schedule();};
 for(const key of ['bold','head'])q(key).onclick=()=>{settings[key]=!settings[key];sync();persist();if(renderer)draw();};
 q('cycle').onclick=()=>{settings.cycle=!settings.cycle;cycleAt=elapsed;sync();persist();};
 q('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await q('screen').requestFullscreen();}catch(e){message('Fullscreen unavailable: '+e.message);}};
 if(!q('screen').requestFullscreen)q('full').disabled=true;
 q('save').onclick=()=>{if(!renderer)return;canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zmatrix-'+num(settings.preset)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);},'image/png');};
 const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;schedule();},{threshold:0.01});observer.observe(q('screen'));
 const onVisibility=()=>schedule();document.addEventListener('visibilitychange',onVisibility);
 const onMotion=()=>{if(motion.matches){settings.paused=true;sync();schedule();}};motion.addEventListener('change',onMotion);
 // The existing HUD leaves hidden modules mounted. A removed slot releases observers.
 const removal=new MutationObserver(()=>{if(!r.isConnected)destroy();});removal.observe(document.body,{childList:true,subtree:true});
 function destroy(){if(disposed)return;disposed=true;releaseConfig();delete r.dataset.zmatrixMounted;revision++;stop();observer.disconnect();removal.disconnect();document.removeEventListener('visibilitychange',onVisibility);motion.removeEventListener('change',onMotion);renderer=null;}
 releaseConfig=window.ZZXWidgetConfig?.register('zmatrix',{capture:()=>({...settings}),validate:value=>sanitize(value),apply:value=>{settings=value;if(motion.matches)settings.paused=true;requested=settings.preset;sync();void choose(settings.preset,{restore:true});}})||(()=>{});
 sync();choose(settings.preset,{restore:!!stored});return {destroy};
}
