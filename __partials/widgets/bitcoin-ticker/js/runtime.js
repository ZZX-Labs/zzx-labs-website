(function(){
 "use strict";const W=window,D=document;if(W.ZZXBitcoinTickerRuntime?.__version>=1)return;
 const scripts=new Map(),owners=new Map();let observer=null,timer=0;
 const finite=v=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&v.trim()&&Number.isFinite(Number(v))?Number(v):NaN;
 const positive=v=>{const n=finite(v);return n>0?n:NaN;};
 function time(v){if(typeof v==="number"||typeof v==="string"&&/^\d+(?:\.\d+)?$/.test(v.trim())){const n=finite(v);return n>0?(n<1e11?n*1000:n):NaN;}return typeof v==="string"?Date.parse(v):NaN;}
 const alive=(root,state)=>!!root?.isConnected&&!state?.disposed;
 const visible=root=>!!root?.isConnected&&!D.hidden&&!root.closest('[hidden],[aria-hidden="true"]')&&root.getClientRects().length>0&&W.getComputedStyle(root).visibility!=="hidden";
 function destroy(root){for(const s of [...(owners.get(root)?.values()||[])])s.destroy();}
 function check(){timer=0;for(const [root,map] of [...owners])if(!root.isConnected)destroy(root);else for(const s of [...map.values()])s.sync?.();}
 function queue(){if(!timer)timer=W.setTimeout(check,80);}
 function watch(){if(observer)return;observer=new MutationObserver(queue);observer.observe(D.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','aria-hidden','class','style']});D.addEventListener('visibilitychange',queue);W.addEventListener('resize',queue);}
 function scope(root,key){owners.get(root)?.get(key)?.destroy();const map=owners.get(root)||new Map(),abort=new AbortController(),cleanups=[];let dead=false;owners.set(root,map);const s={signal:abort.signal,get disposed(){return dead;},listen(target,event,fn){target?.addEventListener(event,fn,{signal:abort.signal});},add(fn){if(typeof fn==='function')cleanups.push(fn);return fn;},destroy(){if(dead)return;dead=true;abort.abort();for(const fn of cleanups.splice(0))try{fn();}catch(e){W.console?.error?.(e);}map.delete(key);if(!map.size)owners.delete(root);if(!owners.size&&observer){observer.disconnect();observer=null;D.removeEventListener('visibilitychange',queue);W.removeEventListener('resize',queue);W.clearTimeout(timer);timer=0;}}};map.set(key,s);watch();return s;}
 function guard(root,owner,fn){let old;owner.sync=()=>{const now=visible(root);if(!owner.disposed&&old!==now){old=now;fn(now);}};owner.sync();}
 const version=name=>Number(String(name).split('.').reduce((v,k)=>v?.[k],W)?.__version||0);
 function script(path,name,min=1){if(version(name)>=min)return Promise.resolve();const u=new URL(W.ZZXAPI?.url?W.ZZXAPI.url(path):path,D.baseURI);u.searchParams.set('zzxdep',String(min));u.searchParams.set('zzxrepair','ticker-js-20261129-1');const key=u.href+'::'+name;if(scripts.has(key))return scripts.get(key);const task=new Promise((resolve,reject)=>{const s=D.createElement('script');let timeout,done=false;const finish=e=>{if(done)return;done=true;W.clearTimeout(timeout);s.onload=s.onerror=null;if(e){s.remove();reject(e);}else resolve();};s.src=u.href;s.async=true;s.onload=()=>finish(version(name)>=min?null:Error(name+' did not initialize'));s.onerror=()=>finish(Error('Could not load '+name));timeout=W.setTimeout(()=>finish(Error('Loading timed out: '+name)),12000);D.head.append(s);});scripts.set(key,task);task.catch(()=>{if(scripts.get(key)===task)scripts.delete(key);});return task;}
 function text(root,selector,value){const n=root?.querySelector(selector),s=String(value??'—');if(n&&n.textContent!==s)n.textContent=s;}
 function stored(key,fallback={}){try{const v=JSON.parse(W.localStorage.getItem(key));return v&&typeof v==='object'&&!Array.isArray(v)?v:fallback;}catch(_){return fallback;}}
 W.ZZXBitcoinTickerRuntime=Object.freeze({__version:1,finite,positive,time,alive,visible,scope,guard,destroy,script,text,stored});
})();
