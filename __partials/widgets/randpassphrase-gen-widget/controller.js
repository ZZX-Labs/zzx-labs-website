import {bindRotary,paintRotary} from '../../../music/modules/hardware.js';
import {BUILTIN,BUILTIN_NAME} from './engines/wordlist.js';
import {MAX_FILE,SEPARATORS,CASES,parseWordlist,prepare,entropy,generate} from './engines/generator.js';
export function mountPassgen(panel){
 const q=k=>panel.querySelector(`[data-rp="${k}"]`),dials=q('dials'),direct=q('direct');
 const controls={},state={source:0,count:8,separator:0,lettercase:0};
 let imported=null,effective=[],secret='',revealed=false,expiry=0,timer=null,loadID=0,version=0;
 const events=new AbortController();
 function status(s,error=false){q('status').textContent=s;q('status').dataset.error=error?'1':'0';}
 function clear(message='Output cleared'){
   version++;secret='';revealed=false;expiry=0;clearTimeout(timer);timer=null;
   q('result').value='';q('result').hidden=true;q('mask').hidden=false;q('mask').textContent='Ready to generate';q('visibility').textContent='EMPTY';q('life').textContent='No output retained';q('reveal').textContent='Reveal';q('reveal').setAttribute('aria-pressed','false');q('reveal').disabled=true;q('copy').disabled=true;if(message)status(message);
 }
 function renderSecret(){
   q('result').value=revealed?secret:'';q('result').hidden=!revealed;q('mask').hidden=revealed;
   q('mask').textContent='••••  ••••  ••••  ••••';q('visibility').textContent=revealed?'REVEALED':'MASKED';q('reveal').textContent=revealed?'Hide':'Reveal';q('reveal').setAttribute('aria-pressed',String(revealed));q('reveal').disabled=false;q('copy').disabled=false;q('life').textContent='Clears within 120 seconds or when hidden';
 }
 const defs=[['source','WORDLIST',()=>[BUILTIN_NAME,imported?'Imported list':'Import required']],['count','WORDS',()=>Array.from({length:21},(_,i)=>String(i+4))],['separator','SEPARATOR',()=>SEPARATORS.map(x=>x.name)],['lettercase','CASE',()=>CASES]];
 function valIndex(k){return k==='count'?state[k]-4:state[k];}
 function sync(){for(const [k,,options] of defs){const c=controls[k],opts=options();c.input.max=String(opts.length-1);c.input.value=String(valIndex(k));c.out.textContent=opts[valIndex(k)];paintRotary(c.input,c.out.textContent);c.select.replaceChildren(...opts.map((v,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=v;return o;}));c.select.value=String(valIndex(k));}}
 function update(){
   sync();effective=[];const chosen=state.source===0?BUILTIN:imported?.words;
   q('source').textContent=state.source===0?BUILTIN_NAME:imported?'Local imported wordlist':'Import a wordlist';
   q('sourceMeta').textContent=state.source===0?'4,096 compound tokens · 64 × 64 vocabulary':imported?`${imported.words.length.toLocaleString()} unique entries · ${imported.duplicates} duplicates removed · ${imported.numbered?'numbered':'plain'}`:'No imported list loaded';
   q('forget').disabled=!imported;q('run').disabled=true;q('size').textContent='—';q('entropy').textContent='—';
   if(!chosen){status('Import a trusted wordlist first');return;}
   try{effective=prepare(chosen,state.lettercase,SEPARATORS[state.separator].value);const bits=entropy(effective.length,state.count);q('size').textContent=effective.length.toLocaleString();q('entropy').textContent=bits.toFixed(2)+' bits';q('run').disabled=!globalThis.crypto?.getRandomValues;status(q('run').disabled?'Cryptographic RNG unavailable':bits<64?'Low estimated entropy: increase word count or use a larger list':'Ready · independent random selection',bits<64||q('run').disabled);}
   catch(e){status(e.message,true);}
 }
 function commit(k,v){const n=Number(v);if(!Number.isInteger(n)||n<0||n>=defs.find(x=>x[0]===k)[2]().length)return;const next=k==='count'?n+4:n;if(state[k]!==next){clear('');if(k==='source')++loadID;state[k]=next;}update();}
 for(const [k,label,options] of defs){
   const wrap=document.createElement('label');wrap.className='rp-control';const title=document.createElement('span');title.textContent=label;
   const dial=document.createElement('span');dial.className='mp-dial';const face=document.createElement('span');face.className='mp-dial-face';face.append(document.createElement('i'));face.setAttribute('aria-hidden','true');
   const input=document.createElement('input');input.type='range';input.min='0';input.step='1';input.dataset.knob=k;input.setAttribute('aria-label',label);dial.append(face,input);const out=document.createElement('output');wrap.append(title,dial,out);dials.append(wrap);
   const directLabel=document.createElement('label');directLabel.textContent=label;const select=document.createElement('select');select.setAttribute('aria-label',label+' direct selection');select.dataset.select=k;directLabel.append(select);direct.append(directLabel);controls[k]={input,out,select};
   bindRotary(input);input.addEventListener('input',()=>{out.textContent=options()[Number(input.value)];paintRotary(input,out.textContent);if(!input.dataset.adjusting)commit(k,input.value);});input.addEventListener('change',()=>commit(k,input.value));select.addEventListener('change',()=>commit(k,select.value));
 }
 q('file').addEventListener('change',async()=>{
   const file=q('file').files?.[0];if(!file)return;const id=++loadID;clear('');imported=null;state.source=1;update();status('Reading local wordlist…');
   try{if(file.size>MAX_FILE)throw Error('Select a wordlist under 4 MB');const bytes=await file.arrayBuffer();let text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);new Uint8Array(bytes).fill(0);const parsed=parseWordlist(text);text='';if(id!==loadID)return;imported=parsed;state.source=1;update();}
   catch(e){if(id===loadID){update();status(e.message,true);}}finally{if(id===loadID)q('file').value='';}
 });
 q('forget').addEventListener('click',()=>{++loadID;clear('');imported=null;q('file').value='';state.source=0;update();});
 q('run').addEventListener('click',()=>{clear('');try{secret=generate(effective,state.count,SEPARATORS[state.separator].value);expiry=Date.now()+120000;timer=setTimeout(()=>clear('Output expired'),120000);renderSecret();status('Generated locally · masked');}catch(e){clear('');status(e.message,true);}});
 q('reveal').addEventListener('click',()=>{if(!secret||Date.now()>=expiry){clear('Output expired');return;}revealed=!revealed;renderSecret();status(revealed?'Revealed · protect your screen':'Output masked');});
 q('copy').addEventListener('click',async()=>{if(!secret||Date.now()>=expiry){clear('Output expired');return;}const current=version;try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable; reveal and copy manually');await navigator.clipboard.writeText(secret);if(current===version)status('Copied · clipboard may retain the secret');}catch(e){if(current===version)status(e.message,true);}});
 q('clear').addEventListener('click',()=>clear());
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear('Output cleared when tab hidden');},{signal:events.signal});
 window.addEventListener('pagehide',()=>clear('Output cleared on navigation'),{signal:events.signal});
 // React to the core hiding/removing the widget, without polling or animation.
 const observer=new MutationObserver(()=>{if(!panel.isConnected){clear('');++loadID;imported=null;effective=[];events.abort();observer.disconnect();return;}if(secret&&(!panel.getClientRects().length||getComputedStyle(panel).visibility==='hidden'))clear('Output cleared when widget hidden');});
 for(let e=panel;e;e=e.parentElement)observer.observe(e,{attributes:true,attributeFilter:['hidden','style','class'],childList:true});
 clear('');update();
}
