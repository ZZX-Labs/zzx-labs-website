/* ZZX AudioAlert v2 — site-wide notification audio, independent of HUD visibility.
 * The preference schema, sound IDs, event inputs and public methods are preserved.
 * Playback requires explicit user enable/test; no automatic audio on page load.
 */
(()=>{
  'use strict';
  const W=window,D=document;
  if(W.ZZXAudioAlert)return;
  const KEY='zzx.audio-alert.v1', CATS=Object.freeze(['update','notification','alert','alarm','fx']);
  const priority=Object.freeze({fx:0,update:1,notification:2,alert:3,alarm:4});
  const defaults={enabled:false,volume:.45,categories:{update:false,notification:true,alert:true,alarm:true,fx:false},
    sounds:Object.fromEntries(CATS.map(k=>[k,'local:zzx-'+k+'.wav'])),mutedWidgets:[],threshold:1,source:'auto'};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const validID=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(x);
  const number=(v,d,min,max)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
  const record=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
  const soundID=v=>typeof v==='string'&&v.length<=512&&/^(local|server):[^\x00-\x1f\x7f]+$/.test(v);
  function normalize(x){
    x=record(x);
    return {enabled:x.enabled===true,volume:number(x.volume,defaults.volume,0,1),
      categories:Object.fromEntries(CATS.map(k=>[k,typeof x.categories?.[k]==='boolean'?x.categories[k]:defaults.categories[k]])),
      sounds:Object.fromEntries(CATS.map(k=>[k,soundID(x.sounds?.[k])?x.sounds[k]:defaults.sounds[k]])),
      mutedWidgets:[...new Set(Array.isArray(x.mutedWidgets)?x.mutedWidgets.filter(validID):[])].slice(0,512),
      threshold:number(x.threshold,1,.01,100),source:['auto','local','server'].includes(x.source)?x.source:'auto'};
  }
  let storageOK=true;
  function read(){try{const value=W.localStorage.getItem(KEY);storageOK=true;return normalize(JSON.parse(value));}catch(_){storageOK=false;return null;}}
  let prefs=read()||normalize(),unlocked=false,status=prefs.enabled?'Click Enable / test sound':'Muted';
  let lastEvent=null,localState='Not loaded',serverState='Not configured',local=[],remote=[],loading=null;
  let lastCatalog=0,lastAttempt=null,playing=null,lastAuto=null,pricePrevious=null,priceText='Awaiting canonical BTC price',localError='';
  const listeners=new Set(),seen=new Map(),baseline=new Map(),feedRecords=new Map();
  const ownScript=D.currentScript?.src||'';
  function rootURL(path){
    if(typeof W.ZZXAPI?.url==='function')return W.ZZXAPI.url(path);
    if(typeof W.ZZXWidgetsCore?.url==='function')return W.ZZXWidgetsCore.url(path);
    let p=W.ZZX?.PREFIX??D.documentElement?.getAttribute('data-zzx-prefix');
    if(p==null&&ownScript){try{const s=new URL(ownScript,W.location.href).pathname,i=s.lastIndexOf('/__partials/widgets/_shared/zzx-audio-alert.js');if(i>=0)p=s.slice(0,i);}catch(_){}}
    p=String(p||'').trim().replace(/\/+$/,'');
    if(!/^\/(?!\/)[a-z0-9._~%/-]+$/i.test(p)||/(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(p))p='';
    return p&&path!==p&&!path.startsWith(p+'/')?p+path:path;
  }
  function safeURL(raw,base=W.location.href){
    if(typeof raw!=='string'||!raw.trim())throw Error('Media URL required');
    const u=new URL(raw,base);
    if(u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&W.location.protocol==='http:'&&u.origin===W.location.origin)))throw Error('Unsafe media URL');
    return u.href;
  }
  function state(){return clone({prefs,unlocked,status,lastEvent,localState,serverState,localError,storageOK,priceText,
    playing:playing?.category||null,sounds:[...local,...remote].map(({id,title,source})=>({id,title,source}))});}
  function call(l,s){if(l.root&&!l.root.isConnected){listeners.delete(l);return;}try{l.fn(clone(s));}catch(e){console.warn('[AudioAlert]',e);}}
  function emit(){const s=state();for(const l of [...listeners])if(listeners.has(l))call(l,s);}
  function subscribe(root,fn){
    if(typeof fn!=='function'||(root&&!root.isConnected))return ()=>{};
    for(const l of listeners)if(l.root===root&&l.fn===fn)return ()=>listeners.delete(l);
    const l={root,fn};listeners.add(l);call(l,state());return ()=>listeners.delete(l);
  }
  const ready=()=>prefs.enabled?(prefs.volume===0?'Volume muted':unlocked?'Ready':'Click Enable / test sound'):'Muted';
  function release(a){if(!a)return;try{a.onended=a.onerror=null;a.pause();a.removeAttribute('src');a.load();}catch(_){}}
  function stop(message='Stopped',notify=true){
    const old=playing;playing=null;
    if(old){old.cancel?.();release(old.audio);}
    status=message;if(notify)emit();
  }
  function applyPrefs(next){
    const previous=prefs;prefs=next;
    if(playing&&(!prefs.enabled||prefs.volume===0||(!playing.test&&(!prefs.categories[playing.category]||prefs.mutedWidgets.includes(playing.widget)))||
      prefs.source!==previous.source||prefs.sounds[playing.category]!==previous.sounds[playing.category]))stop(ready(),false);
    if(playing?.audio)playing.audio.volume=prefs.volume;
    if(!playing)status=ready();emit();return state();
  }
  function configure(change){
    change=record(change);
    const next=normalize({...prefs,...change,categories:{...prefs.categories,...record(change.categories)},sounds:{...prefs.sounds,...record(change.sounds)}});
    try{W.localStorage.setItem(KEY,JSON.stringify(next));storageOK=true;}catch(_){storageOK=false;}
    return applyPrefs(next);
  }
  W.addEventListener('storage',e=>{
    if(e.key!==KEY&&e.key!==null)return;
    try{if(e.storageArea&&e.storageArea!==W.localStorage)return;}catch(_){return;}
    // Do not let a failed storage read erase in-memory preferences.
    const next=read();if(next)applyPrefs(next);else emit();
  });
  const ext=/\.(wav|mp3|ogg|oga|opus|m4a|aac|flac)$/i;
  const fileOK=(url,bytes)=>ext.test(new URL(url).pathname)&&(bytes==null||(Number.isFinite(Number(bytes))&&Number(bytes)>1));
  function localItems(data,url){
    if(data?.schema!==1||!Array.isArray(data.items))throw Error('Invalid alert catalog');
    const base=new URL('.',url),items=new Map();
    for(const x of data.items.slice(0,10000))try{
      if(typeof x?.path!=='string'||x.path.length>400||x.path.split('/').some(p=>!p||p.startsWith('.')||/[\\\x00-\x1f\x7f]/.test(p)))continue;
      const href=safeURL(x.path.split('/').map(encodeURIComponent).join('/'),base);
      if(!href.startsWith(base.href)||!fileOK(href,x.bytes))continue;
      const id='local:'+x.path;
      items.set(id,{id,title:String(x.title||x.path).slice(0,512),url:href,source:'Local',name:x.path.split('/').pop()});
    }catch(_){}
    return [...items.values()];
  }
  function remoteItems(value){
    const out=new Map();
    for(const s of (Array.isArray(value?.sources)?value.sources:[]).slice(0,128)){
      if(s?.status!=='online')continue;
      for(const x of (Array.isArray(s.items)?s.items:[]).slice(0,10000))try{
        if(out.size>=10000)return [...out.values()];
        if(x?.collection!=='alerts')continue;
        const u=safeURL(x.url);if(!fileOK(u,x.bytes))continue;
        const name=decodeURIComponent(new URL(u).pathname.split('/').pop());
        const id='server:'+String(s.name).slice(0,80)+':'+String(x.id||name).slice(0,180)+':'+encodeURIComponent(name).slice(0,200);
        if(!soundID(id))continue;
        out.set(id,{id,title:String(x.title||name).slice(0,512),name,url:u,source:String(s.name||'Media server').slice(0,128)});
      }catch(_){}
    }
    return [...out.values()];
  }
  function refresh(force=false){
    if(loading)return loading;
    const now=Date.now();
    if(!force&&((localState==='Online'||localState==='Empty catalog')&&now-lastCatalog<86400000||lastAttempt!==null&&now-lastAttempt<60000))return Promise.resolve(state());
    lastAttempt=now;localState='Checking';
    loading=Promise.resolve().then(async()=>{
      const ctrl=new AbortController(),timer=W.setTimeout(()=>ctrl.abort(),8000);
      try{
        const url=safeURL(rootURL('/static/audio/alerts/manifest.json'));
        if(new URL(url).origin!==W.location.origin)throw Error('Local catalog must be same-origin');
        const r=await W.fetch(url,{signal:ctrl.signal,cache:'no-cache',credentials:'same-origin',redirect:'error'});
        if(!r.ok)throw Error('HTTP '+r.status);
        local=localItems(await r.json(),url);localState=local.length?'Online':'Empty catalog';localError='';lastCatalog=Date.now();
      }catch(e){localState=local.length?'Stale / unreachable':'Unavailable';localError=String(e?.message||e);}
      finally{W.clearTimeout(timer);}
    }).finally(()=>{loading=null;emit();});
    emit();return loading;
  }
  function decodeName(s){try{return decodeURIComponent(s);}catch(_){return null;}}
  function uniqueMatch(rows,name){const hits=rows.filter(x=>x.name===name);return hits.length===1?hits[0]:null;}
  function findSound(category){
    const id=prefs.sounds[category],chosen=[...local,...remote].find(x=>x.id===id);
    const name=chosen?.name||(id.startsWith('local:')?id.slice(6).split('/').pop():decodeName(id.split(':').pop()));
    const l=local.find(x=>x.id===id)||uniqueMatch(local,name),r=remote.find(x=>x.id===id)||uniqueMatch(remote,name);
    return (prefs.source==='local'?[l]:prefs.source==='server'?[r]:[chosen,l,r]).filter((x,i,a)=>x&&a.findIndex(y=>y?.url===x.url)===i);
  }
  const foreground=()=>!D.hidden&&(typeof D.hasFocus!=='function'||D.hasFocus());
  const allowed=(category,widget)=>prefs.enabled&&prefs.categories[category]&&!prefs.mutedWidgets.includes(widget)&&prefs.volume>0;
  function canPlay(category,widget,test){
    return test?prefs.enabled&&prefs.volume>0:allowed(category,widget)&&unlocked&&foreground()&&(!playing||priority[category]>priority[playing.category]);
  }
  // Each attempt owns its Audio instance. A late play() settlement or media event
  // cannot affect a replacement instance. Cancellation also settles pending callers.
  async function play(category,widget,message,test=false){
    if(!canPlay(category,widget,test))return false;
    const options=findSound(category);
    if(!options.length){if(!playing){status='Selected sound unavailable for '+prefs.source+' source';emit();}return false;}
    if(playing)stop('Replacing sound',false);
    const session={category,widget,test,audio:null,cancel:null,started:false,item:null};playing=session;
    for(const item of options){
      if(playing!==session)return false;
      let a,timer;
      try{
        a=new W.Audio();session.audio=a;session.item=item;session.started=false;
        a.preload='none';a.volume=prefs.volume;
        // External media uses anonymous CORS (no cross-origin credentials).
        // Set before assigning src so the initial request uses this mode.
        if(new URL(item.url).origin!==W.location.origin)a.crossOrigin='anonymous';
        a.src=item.url;
        const pending=new Promise((_,reject)=>{
          session.cancel=()=>reject(Error('Playback cancelled'));
          timer=W.setTimeout(()=>reject(Error('Media start timeout')),8000);
          a.onerror=()=>{if(playing!==session||session.audio!==a)return;if(session.started)stop('Sound unavailable');else reject(Error('Media load failed'));};
          a.onended=()=>{if(playing===session&&session.audio===a)stop(ready());};
        });
        status='Starting · '+item.title;
        // Call play synchronously in the gesture's call stack, before notifying UI.
        let started;try{started=Promise.resolve(a.play());}catch(e){started=Promise.reject(e);}
        started.then(()=>{if(playing!==session||session.audio!==a)release(a);},()=>{});
        emit();await Promise.race([started,pending]);
        if(playing!==session||session.audio!==a){release(a);return false;}
        session.started=true;session.cancel=null;unlocked=true;
        lastEvent={category,widget,message:String(message||category).slice(0,200),at:Date.now(),test};
        status='Playing · '+item.title;emit();return playing===session;
      }catch(e){
        release(a);if(playing!==session)return false;
        session.audio=null;session.cancel=null;
        if(e?.name==='NotAllowedError'){unlocked=false;stop('Browser blocked audio — click Enable / test');return false;}
      }finally{if(timer!==undefined)W.clearTimeout(timer);}
    }
    if(playing===session)stop('Sound unavailable — check media server / file');return false;
  }
  function remember(map,key,value,limit){map.delete(key);map.set(key,value);while(map.size>limit)map.delete(map.keys().next().value);}
  function notify(event={}){
    event=record(event);const category=event.category||'notification',widget=event.widget;
    if(!CATS.includes(category)||!validID(widget)||!canPlay(category,widget,false)||!findSound(category).length)return Promise.resolve(false);
    const now=Date.now(),key=JSON.stringify([widget,category,String(event.key||event.message||category).slice(0,180)]);
    if(seen.has(key)&&now-seen.get(key)<10000)return Promise.resolve(false);
    if(lastAuto!==null&&now-lastAuto<(category==='alarm'?500:1500)&&!(playing&&priority[category]>priority[playing.category]))return Promise.resolve(false);
    remember(seen,key,now,1024);lastAuto=now;return play(category,widget,event.message);
  }
  function test(category='notification'){return CATS.includes(category)?play(category,'audio-alert','Sound preview',true):Promise.resolve(false);}
  function enable(category='notification'){if(!CATS.includes(category))return Promise.resolve(false);configure({enabled:true});return test(category);}
  function observe(widget,key,value,category='update',message='Data updated'){
    if(!validID(widget)||!CATS.includes(category)||value==null)return;
    const k=JSON.stringify([widget,String(key).slice(0,180)]),old=baseline.get(k),had=baseline.has(k);
    remember(baseline,k,value,2048);if(had&&!Object.is(old,value))void notify({widget,category,key,message});
  }
  function price(q){
    const p=Number(q?.price_usd??q?.priceUsd),mode=String(q?.mode||'')+':'+String(q?.provider||'');
    if(q?.stale||q?.available===false||!Number.isFinite(p)||p<=0){pricePrevious=null;priceText=q?.stale?'Canonical BTC price stale':'Awaiting canonical BTC price';return;}
    const prev=pricePrevious;pricePrevious={p,mode};priceText='BTC/USD '+p.toLocaleString(undefined,{maximumFractionDigits:2});
    if(prev&&prev.mode===mode&&prev.p!==p){const delta=(p/prev.p-1)*100;if(Math.abs(delta)>=prefs.threshold)void notify({widget:'bitcoin-ticker',category:'alert',key:'price-threshold',message:'BTC price '+delta.toFixed(2)+'% since previous quote'});else void notify({widget:'bitcoin-ticker',category:'update',key:'price',message:'Bitcoin price updated'});}
  }
  // Ignore retrieval bookkeeping; key order changes do not constitute data changes.
  const ignored=new Set(['fetchedAt','fetched_at','observed_at','timestamp','at','checked_at','attemptedAt','sourceUpdatedAt']);
  function digest(value){
    try{
      const s=JSON.stringify(value,(k,v)=>{
        if(ignored.has(k))return undefined;
        if(typeof v==='bigint')return {'$bigint':String(v)};
        if(v&&typeof v==='object'&&!Array.isArray(v))return Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]]));
        return v;
      });
      if(!s||s.length>2000000)return null;
      let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
      return s.length+':'+(h>>>0);
    }catch(_){return null;}
  }
  let mediaSig='',mediaRecord=null;
  function tick(s){
    price(s?.price);void refresh();
    for(const [id,a] of Object.entries(s?.data||{})){
      if(!a||typeof a!=='object')continue;
      if(id==='media'){
        if(a===mediaRecord)continue;mediaRecord=a;
        const v=a.value,rs=a.status==='online'?remoteItems(v):[],sources=Array.isArray(v?.sources)?v.sources:[];
        const next=JSON.stringify([a.status,a.error,sources.map(x=>[x?.name,x?.status]),rs]);
        if(next!==mediaSig){mediaSig=next;remote=rs;
          serverState=sources.length?(sources.some(x=>x?.status==='online')&&a.status==='online'?(rs.length?'Online':'Online / no alerts'):'Offline'):(a.status==='offline'?(a.error==='No media sources configured'?'Not configured':'Offline'):'Checking');
          if(playing?.item?.id.startsWith('server:')&&!remote.some(x=>x.id===playing.item.id&&x.url===playing.item.url))stop('Media server offline or sound removed',false);
        }continue;
      }
      if(!validID(id)||id==='audio-alert'||feedRecords.get(id)===a)continue;
      remember(feedRecords,id,a,512);
      if(a.status==='online'&&a.value!=null){observe(id,'data',digest(a.value));observe(id,'availability','online','notification','Source recovered');}
      else if(a.status==='offline'||a.status==='stale')observe(id,'availability','offline','alert','Source unavailable');
    }
    emit();
  }
  W.addEventListener('zzx:widgets:tick',e=>tick(e.detail));
  W.addEventListener('zzx:audio:notify',e=>{void notify(e.detail);});
  W.addEventListener('zzx:mempool-live:update',e=>{const v=e.detail,s=v?.snapshot;if(s?.mempool&&!v.stale&&!v.fieldStatus?.mempool?.stale)observe('mempool','stats',digest(s.mempool));});
  W.addEventListener('zzx:bitnodes:update',e=>{const s=e.detail?.snapshot;if(s&&!e.detail?.stale)observe('nodes','count',s.reachableNodes??s.totalNodes??s.nodeCount);});
  function suspendAuto(){if(playing&&!playing.test&&!foreground())stop(ready());}
  D.addEventListener('visibilitychange',suspendAuto);W.addEventListener('blur',suspendAuto);
  W.addEventListener('pagehide',()=>{if(playing)stop(ready());});
  function start(){void refresh();W.ZZXWidgetSync?.media();}
  function refreshAll(){W.ZZXWidgetSync?.media();W.ZZXWidgetSync?.refresh('media');return refresh(true);}
  W.ZZXAudioAlert=Object.freeze({__version:2,state,subscribe,configure,notify,observe,test,enable,stop:()=>stop(),refresh:refreshAll,start,categories:CATS});
})();
