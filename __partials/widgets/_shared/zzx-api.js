// __partials/widgets/_shared/zzx-api.js
// ZZX shared API v6 — dependency-free, prefix-safe, lifecycle-aware.
// Existing fetch helpers retain their signatures and uncached defaults.
// Opt-in cacheTTL (ms) / dedupe apply to plain parsed GETs only.
// timeoutMs applies per attempt, including body parsing for strict helpers.
(() => {
  'use strict';
  const W = window, D = document;
  if (Number(W.ZZXAPI?.__version || 0) >= 6) return;
  const source = D.currentScript?.src || '';
  const warn = (...args) => console.warn('[ZZXAPI]', ...args);
  const finite = (v, fallback, min, max) => {
    const x = Number(v);
    return v != null && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fallback;
  };
  function prefix() {
    let p = W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? D.documentElement?.getAttribute('data-zzx-prefix');
    if (p == null && source) {
      const path = new URL(source, W.location.href).pathname;
      const index = path.lastIndexOf('/__partials/widgets/_shared/zzx-api.js');
      p = index >= 0 ? path.slice(0,index) : '';
    }
    p = String(p || '').trim().replace(/\/+$/, '');
    if (!/^\/(?!\/)[a-zA-Z0-9._~%/-]+$/.test(p) || /(?:^|\/)(?:\.{1,2})(?:\/|$)|%2e|%2f|%5c/i.test(p)) p = '';
    W.ZZX ||= {};
    W.ZZX.PREFIX = p;
    return p;
  }
  function url(path) {
    const s = String(path ?? '');
    if (!s.startsWith('/') || s.startsWith('//')) return s;
    const p = prefix();
    return p && s !== p && !s.startsWith(p + '/') && !s.startsWith(p + '?') && !s.startsWith(p + '#') ? p + s : s;
  }
  function bust(path) {
    const s = url(path);
    if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:/i.test(s)) return s;
    const index = s.indexOf('#'), base = index < 0 ? s : s.slice(0,index), hash = index < 0 ? '' : s.slice(index);
    const stamp = 't=' + Date.now();
    return (/[?&]t=[^&]*/.test(base) ? base.replace(/([?&])t=[^&]*/, '$1' + stamp) : base + (base.includes('?') ? '&' : '?') + stamp) + hash;
  }
  function abortError(signal) { return signal?.reason ?? new DOMException('Request aborted','AbortError'); }
  function checkAbort(signal) { if (signal?.aborted) throw abortError(signal); }
  function sleep(ms, signal) {
    return new Promise((resolve,reject) => {
      if (signal?.aborted) { reject(abortError(signal)); return; }
      const done = () => { signal?.removeEventListener('abort',cancel); resolve(); };
      const cancel = () => { W.clearTimeout(timer); signal.removeEventListener('abort',cancel); reject(abortError(signal)); };
      const timer = W.setTimeout(done, finite(ms,0,0,2147483647));
      signal?.addEventListener('abort',cancel,{once:true});
    });
  }
  const retryStatuses = new Set([408,425,429,500,502,503,504]);
  function retryAfter(response) {
    const raw = response?.headers?.get('Retry-After');
    if (raw == null || raw.trim() === '') return 0;
    const sec = Number(raw);
    return Math.max(0,Number.isFinite(sec) ? sec*1000 : (Date.parse(raw)-Date.now()) || 0);
  }
  function abortContext(signal, timeout) {
    if (!timeout) return {signal, cleanup() {}};
    // Native composition preserves cancellation after fetchRaw returns headers.
    if (typeof AbortSignal.timeout === 'function' && typeof AbortSignal.any === 'function') {
      const deadline = AbortSignal.timeout(timeout);
      return {signal:signal ? AbortSignal.any([signal,deadline]) : deadline,cleanup(){}};
    }
    const controller = new AbortController();
    const forward = () => controller.abort(abortError(signal));
    if (signal?.aborted) forward(); else signal?.addEventListener('abort',forward,{once:true});
    const timer = W.setTimeout(() => controller.abort(new DOMException('Request timed out','TimeoutError')),timeout);
    return {signal:controller.signal,cleanup(){W.clearTimeout(timer);signal?.removeEventListener('abort',forward);}};
  }
  async function request(path, opts, parse) {
    const options = {...opts};
    const cacheBust = options.cacheBust !== false;
    const timeout = Math.floor(finite(options.timeoutMs,0,0,120000));
    const retries = Math.floor(finite(options.retries,0,0,5));
    const delay = finite(options.retryDelayMs,500,0,30000);
    for (const key of ['cacheBust','timeoutMs','retries','retryDelayMs','cacheTTL','dedupe']) delete options[key];
    options.cache ??= 'no-store'; options.credentials ??= 'same-origin'; options.method ||= 'GET';
    const userSignal = options.signal;
    const method = String(options.method).toUpperCase(), retryable = method === 'GET' || method === 'HEAD';
    const target = cacheBust && retryable ? bust(path) : url(path);
    for (let attempt=0;;attempt++) {
      checkAbort(userSignal);
      const ctx = abortContext(userSignal,timeout);
      let response, failure, stage = 'fetch';
      try {
        response = await W.fetch(target,{...options,signal:ctx.signal});
        if (!response.ok) {
          const err = new Error('HTTP ' + response.status + ' ' + target);
          err.status = response.status; err.response = response; throw err;
        }
        stage = 'body';
        return parse ? await response[parse]() : response;
      } catch (error) { failure = error; }
      finally { ctx.cleanup(); }
      checkAbort(userSignal);
      const timedOut = ctx.signal?.aborted && ctx.signal.reason?.name === 'TimeoutError';
      const canRetry = retryable && attempt < retries && (response && !response.ok ? retryStatuses.has(response.status) : timedOut || stage === 'fetch' && failure?.name !== 'AbortError' || stage === 'body' && failure instanceof TypeError);
      if (!canRetry) throw failure;
      const wait = Math.max(Math.min(30000,delay*2**attempt),retryAfter(response));
      // Do not retry sooner than a server's Retry-After; return failure if beyond budget.
      if (wait > 120000) throw failure;
      try { const cancellation = response?.body?.cancel(); cancellation?.catch(()=>{}); } catch (_) {}
      await sleep(wait,userSignal);
    }
  }
  const fetchRaw = (path,opts) => request(path,opts,null);
  // Only identical, simple parsed GETs are shareable. Never share a caller's
  // signal, custom headers, authentication options, or non-GET requests.
  const cached = new Map(), pending = new Map();
  const cacheOptions = new Set(['cacheTTL','dedupe','cacheBust','timeoutMs','retries','retryDelayMs','method','cache']);
  let cacheEpoch = 0;
  function clone(value) { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); }
  function cacheKey(path,kind,opts) {
    const resolved = new URL(url(path),D.baseURI || W.location.href); resolved.hash='';
    return JSON.stringify([kind,resolved.href,opts.cacheBust !== false,opts.cache ?? 'no-store',opts.timeoutMs ?? 0,opts.retries ?? 0,opts.retryDelayMs ?? 500]);
  }
  async function parsed(path,opts,kind) {
    const o = {...opts}, ttl = finite(o.cacheTTL,0,0,300000);
    const share = (ttl > 0 || o.dedupe === true) && String(o.method || 'GET').toUpperCase() === 'GET' && Object.keys(o).every(k=>cacheOptions.has(k));
    if (!share) return request(path,o,kind);
    const key = cacheKey(path,kind,o), entry = cached.get(key), now = Date.now();
    if (ttl && entry && entry.expires > now && now-entry.time < ttl) return clone(entry.value);
    if (entry && entry.expires <= now) cached.delete(key);
    let work = pending.get(key);
    if (!work) {
      work = request(path,o,kind); pending.set(key,work);
      const clear = () => { if (pending.get(key) === work) pending.delete(key); };
      work.then(clear,clear);
    }
    const epoch = cacheEpoch, value = await work;
    if (ttl && epoch === cacheEpoch) {
      const time = Date.now(); cached.delete(key); cached.set(key,{value:clone(value),time,expires:time+ttl});
      while (cached.size > 128) cached.delete(cached.keys().next().value);
    }
    return clone(value);
  }
  function clearCache() { cacheEpoch++; cached.clear(); pending.clear(); }
  const jsonStrict = (p,o) => parsed(p,o,'json');
  const textStrict = (p,o) => parsed(p,o,'text');
  async function json(p,f,o) { try { return await jsonStrict(p,o); } catch (e) { if (!o?.signal?.aborted) warn('json',p,e); return f; } }
  async function text(p,f,o) { try { return await textStrict(p,o); } catch (e) { if (!o?.signal?.aborted) warn('text',p,e); return f ?? ''; } }
  // Numeric formatting remains compatible with the original helpers.
  function n(v,d) { const x = Number(v); return Number.isFinite(x) ? x : d ?? 0; }
  const has = v => v != null && !(typeof v === 'number' && Number.isNaN(v));
  const clamp = (v,min,max) => Math.min(max,Math.max(min,n(v)));
  const digits = (d,f) => Math.floor(finite(d,f,0,20));
  const int = v => Math.round(n(v)).toLocaleString();
  function fixed(v,d) { d=digits(d,2); return n(v).toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}); }
  function money(v,c,d) { c=String(c || 'USD').toUpperCase(); d=digits(d,2); try { return n(v).toLocaleString(undefined,{style:'currency',currency:c,minimumFractionDigits:d,maximumFractionDigits:d}); } catch (_) { return fixed(v,d)+' '+c; } }
  const pct = (v,d) => fixed(v,d)+'%';
  const btc = (v,d) => n(v).toLocaleString(undefined,{maximumFractionDigits:digits(d,8)})+' BTC';
  const sats = v => int(v)+' sat';
  function ago(ts) { try { const d=new Date(ts); return ts && Number.isFinite(d.getTime()) ? d.toLocaleString() : '—'; } catch (_) { return '—'; } }
  function relative(ts) {
    try { if (!ts) return '—'; const t=new Date(ts).getTime(); if (!Number.isFinite(t)) return '—'; const s=Math.round((Date.now()-t)/1000), a=Math.abs(s); const [div,unit]=a<60?[1,'s']:a<3600?[60,'m']:a<86400?[3600,'h']:[86400,'d']; const value=Math.floor(a/div)+unit; return s<0?'in '+value:value+' ago'; } catch (_) { return '—'; }
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[m]);
  function set(root,sel,val) { const e=root?.querySelector(sel); if(e)e.textContent=has(val)?String(val):'—'; }
  // TRUSTED markup only. DOMParser is not a sanitizer. Escape external data.
  function html(root,sel,val) { const e=root?.querySelector(sel); if(!e)return; if(val==null||val===''){e.replaceChildren();return;} const parsed=new DOMParser().parseFromString(String(val),'text/html'); const frag=D.createDocumentFragment(); for(const node of parsed.body.childNodes)frag.appendChild(D.importNode(node,true)); e.replaceChildren(frag); }
  const kv = rows => '<div class="btc-kv">'+(rows||[]).map(r=>'<div class="btc-kv__row"><span class="k">'+esc(r[0])+'</span><span class="v">'+esc(r[1])+'</span></div>').join('')+'</div>';
  const table = (items,cols) => '<div class="zzx-mini-table">'+(items||[]).map((it,i)=>'<div class="zzx-mini-row">'+(cols||[]).map(fn=>{let v='';try{v=fn(it,i);}catch(_){}return '<span>'+esc(v)+'</span>';}).join('')+'</div>').join('')+'</div>';
  // body is trusted markup, other fields are escaped.
  const card = (title,value,sub,body) => '<div class="btc-card"><div class="btc-card__title">'+esc(title)+'</div><div class="btc-card__value">'+esc(value)+'</div><div class="btc-card__sub">'+esc(sub||'')+'</div>'+(body||'')+'</div>';
  const validId = id => /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id);
  function rootFor(ID) { const id=String(ID||'').trim(); if(!validId(id))return null; return D.querySelector(`[data-widget-root="${id}"]`) || D.querySelector(`[data-widget-slot="${id}"]`) || D.querySelector(`.btc-slot[data-widget="${id}"]`) || D.querySelector(`.btc-slot[data-widget-id="${id}"]`); }
  // One controller per ID, one in-flight initialization per root. Preserve cleanup.
  const registrations = new Map(), standalone = new Map();
  function showError(root) { let e=root.querySelector('[data-zzx-boot-error]'); if(!e){e=D.createElement('p');e.setAttribute('data-zzx-boot-error','');e.setAttribute('role','status');e.dataset.status='error';e.className='btc-card__status';root.appendChild(e);} e.textContent='widget render error'; }
  function register(ID,boot) {
    const id=String(ID||'').trim(); if(!validId(id)||typeof boot!=='function')return false;
    if(registrations.has(id)) return true;
    const states=new WeakMap();
    const wrapped=(root,core)=>{
      const r=root||rootFor(id); if(!r?.isConnected)return false;
      const existing=states.get(r); if(existing)return existing;
      r.__zzxApiBootState='booting';
      const work=Promise.resolve().then(()=>boot(r,core||W.ZZXWidgetsCore||W.ZZXAPI)).then(value=>{
        if(value===false){states.delete(r);r.__zzxApiBootState=null;stop(r);showError(r);return false;}
        r.__zzxApiBootState='booted';r.querySelector('[data-zzx-boot-error]')?.remove();
        let disposed=false;
        return async()=>{if(disposed)return;disposed=true;states.delete(r);r.__zzxApiBootState=null;stop(r);if(typeof value==='function')await value();};
      }).catch(e=>{states.delete(r);r.__zzxApiBootState=null;stop(r);warn('widget',id,e);if(r.isConnected)showError(r);return false;}).finally(()=>{r.__zzxApiBootPromise=null;});
      states.set(r,work);r.__zzxApiBootPromise=work;return work;
    };
    const core=W.ZZXWidgetsCore;
    if(typeof core?.onMount==='function')core.onMount(id,wrapped);
    else {
      const registry=[W.ZZXWidgets,W.ZZXWidgetRegistry,W.__ZZX_WIDGETS].find(x=>typeof x?.register==='function');
      if(registry)registry.register(id,wrapped);
      standalone.set(id,{wrapped,root:null,cleanup:null});
    }
    registrations.set(id,wrapped); installObserver(); queueReconcile();return true;
  }
  // One poller per root; replacing it waits for a prior in-flight callback.
  const timers=new WeakMap(), flights=new WeakMap(), active=new Set();
  function stop(root) {
    if(!root)return;
    const state=timers.get(root); if(!state){if(root.__zzxInterval != null){W.clearTimeout(root.__zzxInterval);W.clearInterval(root.__zzxInterval);root.__zzxInterval=null;}return;}
    state.stopped=true; if(state.timer!==null)W.clearTimeout(state.timer);state.timer=null;
    state.controller?.abort(); timers.delete(root);active.delete(root);root.__zzxInterval=null;
  }
  function repeat(root,fn,ms,options) {
    if(!root||typeof fn!=='function')return null;
    stop(root);
    const opts={pauseWhenHidden:false,runImmediately:true,pauseWhenInactive:false,passSignal:false,...options};
    const state={timer:null,running:false,stopped:false,fn,ms:finite(Number(ms)||60000,60000,250,2147483647),options:opts,controller:typeof AbortController==='function'?new AbortController():null};
    timers.set(root,state);active.add(root);installObserver();
    const current=()=>!state.stopped&&timers.get(root)===state;
    function schedule(){if(!current())return;if(state.timer!==null)W.clearTimeout(state.timer);state.timer=W.setTimeout(tick,state.ms);root.__zzxInterval=state.timer;}
    async function tick(){
      if(!current())return;state.timer=null;root.__zzxInterval=null;
      if(!root.isConnected){stop(root);return;}
      if(opts.pauseWhenHidden&&D.visibilityState==='hidden'||opts.pauseWhenInactive&&W.ZZXWidgetRuntime?.isActive?.(root)===false){schedule();return;}
      const prior=flights.get(root);if(prior){await prior;if(!current())return;if(!root.isConnected){stop(root);return;} if(opts.pauseWhenHidden&&D.visibilityState==='hidden'||opts.pauseWhenInactive&&W.ZZXWidgetRuntime?.isActive?.(root)===false){schedule();return;}}
      state.running=true;
      const work=Promise.resolve().then(()=>{if(current())return opts.passSignal?state.fn(state.controller?.signal):state.fn();}).catch(e=>{if(!state.stopped)warn('repeat',e);});
      flights.set(root,work);await work;if(flights.get(root)===work)flights.delete(root);state.running=false;schedule();
    }
    if(opts.runImmediately)Promise.resolve().then(tick);else schedule();return state;
  }
  let observer, queued=false;
  function queueReconcile(){if(queued)return;queued=true;Promise.resolve().then(()=>{
    queued=false;for(const root of active)if(!root.isConnected)stop(root);
    for(const [id,s] of standalone){
      if(s.root&&!s.root.isConnected){const cleanup=s.cleanup;s.root=null;s.cleanup=null;Promise.resolve().then(()=>cleanup?.()).catch(warn);}
      if(W.ZZXWidgetsCore?.__zzx_core_mounting||s.root)continue;
      const root=rootFor(id);if(!root?.isConnected)continue;s.root=root;
      Promise.resolve(s.wrapped(root,W.ZZXWidgetsCore||W.ZZXAPI)).then(async result=>{if(result===false)return;if(s.root!==root||!root.isConnected){if(typeof result==='function')await result();}else s.cleanup=typeof result==='function'?result:null;}).catch(warn);
    }
  }).catch(warn);}
  function installObserver(){if(observer||typeof MutationObserver!=='function'||!D.documentElement)return;observer=new MutationObserver(records=>{if(records.some(r=>r.removedNodes.length||standalone.size&&r.addedNodes.length))queueReconcile();});observer.observe(D.documentElement,{childList:true,subtree:true});}
  for(const event of ['zzx:partials-ready','zzx:partials:ready'])W.addEventListener(event,queueReconcile);
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',()=>{installObserver();queueReconcile();},{once:true});
  W.ZZXAPI={__version:6,prefix,url,bust,json,text,jsonStrict,textStrict,fetchRaw,n,has,clamp,money,int,fixed,pct,btc,sats,ago,relative,set,html,esc,kv,table,card,register,repeat,stop,rootFor,sleep,clearCache};
})();
