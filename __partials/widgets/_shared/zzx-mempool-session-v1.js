/* ZZX Mempool Session v2. Opt-in widget lifecycle; shared transports remain provider-owned. */
(function () {
  "use strict";
  const W = window, D = document;
  if (W.ZZXMempoolSessionV1?.__version >= 2) return;
  const VERSION = 2, POLLS = [5000, 15000, 30000, 60000, 120000];
  const scripts = new Map(), ownNonce = D.currentScript?.nonce || '';
  const now = () => W.performance?.now?.() ?? Date.now();
  const errorText = e => String(e?.message || e).slice(0, 1000);
  const report = e => W.console?.warn?.('[ZZX mempool session]', e);
  const validMs = (v, fallback, min, max) => typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  const find = (root, selector) => typeof selector === 'string' && selector ? root.querySelector(selector) : null;
  function text(root, selector, value) {
    const node = find(root, selector), s = String(value ?? '—');
    if (node && node.textContent !== s) node.textContent = s;
  }
  function timeout(promise, ms, message = 'Operation timed out') {
    let timer;
    return Promise.race([Promise.resolve(promise), new Promise((_, reject) => {
      timer = W.setTimeout(() => reject(new Error(message)), validMs(ms, 60000, 0, 2147483647));
    })]).finally(() => W.clearTimeout(timer));
  }
  function script(path, name, version = 1) {
    if (typeof name !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(name) || ['constructor','prototype','__proto__'].includes(name) || !Number.isSafeInteger(version) || version < 1) return Promise.reject(Error('Invalid provider identity'));
    if (Number(W[name]?.__version) >= version) return Promise.resolve();
    let url;
    try {
      url = new URL(path, D.baseURI);
      if (url.origin !== W.location.origin || url.username || url.password || !['http:', 'https:'].includes(url.protocol)) throw Error('Provider script must be same-origin HTTP(S)');
      url.hash = '';
      url.searchParams.set('zzx-repair', '20261201-mempool-2');
      url.searchParams.set('zzxmod', String(version));
    } catch (e) { return Promise.reject(e); }
    const key = url.href + '\n' + name;
    if (scripts.has(key)) return scripts.get(key);
    const task = new Promise((resolve, reject) => {
      const node = D.createElement('script'); let timer, finished = false;
      function finish(error) {
        if (finished) return;
        finished = true; W.clearTimeout(timer); node.onload = node.onerror = null;
        if (error) { node.remove(); reject(error); } else resolve();
      }
      node.src = url.href; node.async = true;
      const nonce = ownNonce || D.querySelector('script[nonce]')?.nonce;
      if (nonce) node.nonce = nonce;
      node.onload = () => finish(Number(W[name]?.__version) >= version ? null : Error(name + ' did not initialize'));
      node.onerror = () => finish(Error('Could not load ' + name));
      timer = W.setTimeout(() => finish(Error('Loading timed out: ' + name)), 10000);
      try { (D.head || D.documentElement).appendChild(node); } catch (e) { finish(e); }
    });
    scripts.set(key, task);
    const release = () => { if (scripts.get(key) === task) scripts.delete(key); };
    task.then(release, release);
    return task;
  }

  async function mount(root, config) {
    if (!root?.querySelector) return;
    if (!config || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(config.id || '') || typeof config.stateKey !== 'string' || !config.stateKey || ['__proto__','constructor','prototype'].includes(config.stateKey) || typeof config.load !== 'function' || typeof config.render !== 'function') throw Error('Invalid mempool session configuration');
    // Validate selectors before destroying a working instance.
    for (const sel of [config.refresh,config.status,config.meta]) find(root,sel);
    const old = root[config.stateKey];
    if (old?.destroy) old.destroy();
    else if (old) for (const name of ['timer','tick','refreshTimer','renderTimer']) W.clearTimeout(old[name]);
    const state = { ...config.initial, root, core: config.core || W.ZZXWidgetsCore, result:null,
      busy:false, disposed:false, active:false, error:'', readAt:0, readClock:0,
      pollMs:5000, auto:true, timer:null, tick:null, pageSuspended:false, forced:false, queuedForce:false,
      signal:null, timedOut:false };
    root[config.stateKey] = state;
    const cleanups = [], storageKey = 'zzx:widget-repair:' + config.id;
    const deadline = validMs(config.timeoutMs,60000,100,120000);
    const tickMs = config.tickMs ? validMs(config.tickMs,1000,100,120000) : 0;
    let operation = null, observer, ancestry = [], pendingSync = false, initializing = true, resumeRefresh = false;
    let lastMeta = null, lastMetaText = '', disabled = new Map();
    const originalBusy = root.getAttribute('aria-busy');
    function listen(target, event, fn, options) {
      if (!target?.addEventListener || state.disposed) return () => {};
      target.addEventListener(event, fn, options);
      const off = () => target.removeEventListener(event, fn, options);
      cleanups.push(off); return off;
    }
    state.listen = listen;
    function readPrefs() {
      try {
        const saved = JSON.parse(W.localStorage.getItem(storageKey));
        if (POLLS.includes(saved?.pollMs)) state.pollMs = saved.pollMs;
        if (typeof saved?.auto === 'boolean') state.auto = saved.auto;
      } catch (_) { /* Optional persistence. */ }
    }
    readPrefs();
    function persist() { try { W.localStorage.setItem(storageKey, JSON.stringify({pollMs:state.pollMs,auto:state.auto})); } catch (_) {} }
    function syncControls() {
      const poll = find(root,'[data-zzx-refresh-ms]'), auto = find(root,'[data-zzx-auto]');
      if (poll && poll.value !== String(state.pollMs) && [...(poll.options || [])].some(o=>o.value===String(state.pollMs))) poll.value=String(state.pollMs);
      if (poll && !poll.options && poll.value !== String(state.pollMs)) poll.value=String(state.pollMs);
      if (auto && auto.checked !== state.auto) auto.checked=state.auto;
      const busy = String(state.busy);
      if (root.getAttribute('aria-busy') !== busy) root.setAttribute('aria-busy', busy);
      const button = find(root, config.refresh);
      // Restore only a disabled state owned by this controller.
      for (const [node, previous] of disabled) if (!state.busy || node !== button) { node.disabled = previous; disabled.delete(node); }
      if (button && state.busy && !disabled.has(button)) { disabled.set(button, button.disabled); button.disabled = true; }
    }
    function clear() { W.clearTimeout(state.timer); W.clearTimeout(state.tick); state.timer=state.tick=null; }
    function draw() {
      if (state.disposed || !state.active) return;
      let health = {label:'live',status:'ok'}, renderError = '';
      if (state.result != null) {
        try { config.render(root,state); if (config.health) health = config.health(state) || health; }
        catch (e) { renderError=errorText(e); }
      }
      try { config.afterDraw?.(state); } catch (e) { renderError ||= errorText(e); }
      const problem = state.error || renderError;
      const stale = !!problem || state.result?.stale || (state.readAt && now()-state.readClock > Math.max(45000,state.pollMs*3));
      if (stale) health={label:state.result!=null?'stale':'offline',status:state.result!=null?'warn':'error'};
      else if (state.result==null) health={label:state.busy?'loading':'offline',status:state.busy?'warn':'error'};
      else if (!state.auto) health={label:'paused',status:'warn'};
      else if (state.busy && state.forced) health={label:'refreshing',status:'warn'};
      const status = find(root,config.status);
      if (status) {
        const label=String(health.label??'unknown'), value=String(health.status??'warn');
        if(status.textContent!==label)status.textContent=label;
        if(status.dataset.status!==value)status.dataset.status=value;
      }
      const meta=find(root,config.meta);
      if (meta) {
        const base=lastMeta===meta && meta.textContent===lastMetaText ? (meta.__zzxSessionBase ?? '') : meta.textContent;
        if (problem) {
          const message='Last refresh failed: '+problem+(base?' | '+base:'');
          meta.__zzxSessionBase=base; lastMeta=meta; lastMetaText=message;
          if(meta.textContent!==message)meta.textContent=message;
        } else if(lastMeta===meta) {
          if(meta.textContent===lastMetaText)meta.textContent=base;
          delete meta.__zzxSessionBase; lastMeta=null;lastMetaText='';
        }
      }
    }
    function safeDraw(){try{draw();}catch(e){report(e);}}
    function schedule(delay=state.pollMs) {
      W.clearTimeout(state.timer); state.timer=null;
      if(!state.disposed && state.active && state.auto && !state.busy) state.timer=W.setTimeout(()=>{state.timer=null;void refresh(false);},Math.max(0,delay));
    }
    function tick() {
      W.clearTimeout(state.tick);state.tick=null;
      if(state.disposed||!state.active||!tickMs)return;
      safeDraw();state.tick=W.setTimeout(tick,tickMs);
    }
    function invalidate() {
      if (operation) { operation.invalid=true; operation.controller.abort(); operation.wake?.(false); }
    }
    function current(op){return !state.disposed && state.active && operation===op && !op.invalid && root.isConnected;}
    function finish(op) {
      W.clearTimeout(op.timer);
      if (operation!==op) return;
      operation=null;state.signal=null;state.busy=false;state.forced=false;
      if(state.disposed)return;
      syncControls();safeDraw();
      if(!state.active)return;
      const forced=state.queuedForce, again=resumeRefresh;
      state.queuedForce=false;resumeRefresh=false;
      if(forced || again) void refresh(forced);
      else schedule();
    }
    function refresh(force=false) {
      if(state.disposed)return Promise.resolve(false);
      if(!root.isConnected){state.destroy();return Promise.resolve(false);}
      if(!state.active)return Promise.resolve(false);
      if(state.busy){state.queuedForce ||= !!force;return operation?.visible || Promise.resolve(false);}
      W.clearTimeout(state.timer);state.timer=null;
      const controller=new AbortController(),op={controller,invalid:false,timer:null,wake:null,visible:null};
      operation=op;state.signal=controller.signal;state.busy=true;state.forced=!!force;state.timedOut=false;
      op.visible=new Promise(resolve=>{op.wake=resolve;});
      syncControls();safeDraw();
      op.timer=W.setTimeout(()=>{
        if(!current(op))return;
        state.timedOut=true;state.error='Widget refresh timed out';op.invalid=true;
        controller.abort();safeDraw();op.wake(false);
        // Do not start another loader until this one actually settles. An
        // uncooperative legacy callback cannot be forcibly cancelled by JS.
      },deadline);
      Promise.resolve().then(async()=>{
        if(!current(op))return false;
        await config.prepare?.(state,controller.signal);
        if(!current(op))return false;
        const result=await config.load(!!force,state,controller.signal);
        if(!current(op))return false;
        if(result==null)throw Error('Provider returned no result');
        await config.accept?.(result,state,controller.signal);
        if(!current(op))return false;
        state.result=result;state.readAt=Date.now();state.readClock=now();state.error='';state.timedOut=false;
        return true;
      }).then(ok=>{finish(op);op.wake(ok);},e=>{if(current(op))state.error=errorText(e);finish(op);op.wake(false);})
        .catch(e=>{report(e);op.wake(false);});
      return op.visible;
    }
    function ancestors(){const list=[];for(let node=root;node;node=node.parentElement)list.push(node);return list;}
    function watch(list){
      observer.disconnect();ancestry=list;
      for(const node of list)observer.observe(node,{childList:true,attributes:true,attributeFilter:['hidden','aria-hidden','class','style','data-collapsed','data-enabled','data-widget-collapsed','data-widget-enabled','data-ticker-visible','data-hud-state']});
      observer.observe(D,{childList:true});
    }
    function visible(){
      if(D.hidden||state.pageSuspended||!root.isConnected||root.closest('[hidden],[aria-hidden="true"],[data-widget-enabled="0"],[data-ticker-visible="false"]'))return false;
      const rail=root.closest('[data-hud-root]'),slot=root.closest('.btc-slot[data-widget],[data-widget-slot]');
      const id=slot?.dataset.widget||slot?.dataset.widgetSlot||config.id;
      if(rail?.dataset.hudState==='hidden'||(rail?.dataset.hudState==='ticker-only'&&!['bitcoin-ticker','runtime'].includes(id)))return false;
      if(slot?.dataset.widgetCollapsed==='true')return false;
      const css=W.getComputedStyle(root);
      return root.getClientRects().length>0 && !['hidden','collapse'].includes(css.visibility) && css.display!=='none';
    }
    function sync(){
      if(state.disposed||initializing)return;
      if(!root.isConnected){state.destroy();return;}
      const list=ancestors();if(list.length!==ancestry.length||list.some((node,i)=>node!==ancestry[i]))watch(list);
      const active=visible();
      if(active===state.active){syncControls();return;}
      state.active=active;clear();
      if(!active){resumeRefresh=!!operation;invalidate();return;}
      if(tickMs)tick();else safeDraw();
      if(state.busy){resumeRefresh=true;return;}
      const queued=state.queuedForce, again=resumeRefresh;state.queuedForce=false;resumeRefresh=false;
      if(queued||again||state.result==null||(state.auto&&now()-state.readClock>=state.pollMs))return refresh(queued);
      schedule(Math.max(0,state.pollMs-(now()-state.readClock)));
    }
    function scheduleSync(){if(!pendingSync){pendingSync=true;queueMicrotask(()=>{pendingSync=false;sync();});}}
    observer=new W.MutationObserver(scheduleSync);
    state.destroy=()=>{
      if(state.disposed)return;
      state.disposed=true;state.active=false;clear();invalidate();observer.disconnect();
      for(const fn of cleanups.splice(0))try{fn();}catch(e){report(e);}
      state.busy=false;state.forced=false;state.queuedForce=false;state.signal=null;
      for(const [node,previous] of disabled)node.disabled=previous;disabled.clear();
      if(originalBusy===null)root.removeAttribute('aria-busy');else root.setAttribute('aria-busy',originalBusy);
      if(lastMeta){if(lastMeta.textContent===lastMetaText)lastMeta.textContent=lastMeta.__zzxSessionBase??'';delete lastMeta.__zzxSessionBase;}
      if(root[config.stateKey]===state)delete root[config.stateKey];
    };
    state.refresh=refresh;state.draw=safeDraw;state.syncVisibility=sync;
    watch(ancestors());syncControls();
    listen(root,'change',e=>{
      if(e.target===find(root,'[data-zzx-refresh-ms]')){const ms=Number(e.target.value);if(POLLS.includes(ms)){state.pollMs=ms;persist();schedule();}}
      else if(e.target===find(root,'[data-zzx-auto]')){state.auto=!!e.target.checked;persist();safeDraw();schedule();}
    });
    listen(root,'click',e=>{const button=find(root,config.refresh);if(button&&(e.target===button||button.contains(e.target)))void refresh(true);});
    listen(D,'visibilitychange',sync);listen(W,'resize',scheduleSync);
    listen(W,'zzx:widget-layout',scheduleSync);listen(W,'zzx:hud-state',scheduleSync);listen(W,'zzx:hud-render-state',scheduleSync);
    listen(W,'pagehide',()=>{state.pageSuspended=true;sync();});listen(W,'pageshow',()=>{state.pageSuspended=false;sync();});
    listen(W,'storage',e=>{if(e.key!==storageKey&&e.key!==null)return;state.pollMs=5000;state.auto=true;readPrefs();syncControls();safeDraw();schedule();});
    try {
      const cleanup=await config.setup?.(state);
      if(typeof cleanup==='function'){if(state.disposed)cleanup();else cleanups.push(cleanup);}
      initializing=false;
      if(!state.disposed)await sync();
    } catch(e){state.destroy();throw e;}
    return state.destroy;
  }
  W.ZZXMempoolSessionV1=Object.freeze({__version:VERSION,text,timeout,script,mount});
})();
