/* __partials/widgets/_core/widget-core.js
 * ZZX Widgets Core — manifest mounter, not HUD orchestrator.
 * No runtime.js injection; IDs, provider paths and existing slots are additive.
 * Controllers may return a cleanup function (sync or async) from mount hooks.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const warn = (...args) => console.warn('[HUD]', ...args);
  if (W.ZZXWidgetsCore?.__zzx_core_installed) {
    Promise.resolve().then(() => W.ZZXWidgetsCore.boot()).catch(warn);
    return;
  }
  const ownScript = D.currentScript;
  const SLOT = '[data-widget-slot], .btc-slot[data-widget], .btc-slot[data-widget-id]';
  const validId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);
  const qs = (selector, scope = D) => (scope || D).querySelector(selector);
  const qsa = (selector, scope = D) => Array.from((scope || D).querySelectorAll(selector));
  function getPrefix() {
    let p = W.ZZX?.PREFIX || D.documentElement.getAttribute('data-zzx-prefix') || '';
    if (!p && ownScript?.src) {
      const path = new URL(ownScript.src, W.location.href).pathname;
      const index = path.indexOf('/__partials/widgets/');
      if (index >= 0) p = path.slice(0, index);
    }
    p = String(p).trim().replace(/\/+$/, '');
    if (p === '.' || p === '/') p = '';
    if (p && (!/^\/(?!\/)[a-z0-9_./%~-]+$/i.test(p) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(p))) p = '';
    W.ZZX ||= {};
    W.ZZX.PREFIX = p;
    return p;
  }
  function url(value) {
    const s = String(value || '');
    const p = getPrefix();
    return p && s.startsWith('/') && !s.startsWith('//') && s !== p && !s.startsWith(p + '/') ? p + s : s;
  }
  function versioned(value) {
    const target = new URL(url(value), W.location.href);
    const v = qs('meta[name="asset-version"]')?.content?.trim();
    if (v && !target.searchParams.has('v')) target.searchParams.set('v', v);
    return target.href;
  }
  function widgetBase(id) {
    if (!validId(id)) throw new Error('Invalid widget ID');
    return '/__partials/widgets/' + id;
  }
  function manifestURL() { return versioned(W.__ZZX_WIDGETS_MANIFEST_URL || '/__partials/widgets/manifest.json'); }
  async function fetchRaw(target, json, cache = 'no-store') {
    const abort = new AbortController();
    const timer = W.setTimeout(() => abort.abort(), 15000);
    try {
      const response = await W.fetch(target, {cache, signal: abort.signal});
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} for ${target}`);
        error.status = response.status;
        throw error;
      }
      return await (json ? response.json() : response.text());
    } finally { W.clearTimeout(timer); }
  }
  const fetchText = value => fetchRaw(url(value), false);
  const fetchJSON = value => fetchRaw(url(value), true);
  const slotId = el => el.getAttribute('data-widget-slot') || el.getAttribute('data-widget') || el.getAttribute('data-widget-id');
  function slots() { return qsa(SLOT).filter(el => !el.parentElement?.closest(SLOT)); }
  function slotEl(id) { return validId(id) ? slots().find(el => slotId(el) === id) || null : null; }
  function existingRoot(slot, id) {
    return Array.from(slot.children).find(el => el.getAttribute('data-widget-root') === id || (el.classList.contains('zzx-widget') && el.getAttribute('data-widget-id') === id));
  }
  function getWidgetRoot(id) { const s = slotEl(id); return s ? existingRoot(s, id) || s : null; }
  function ensureRoot(slot, id) {
    slot.setAttribute('data-widget', id);
    slot.setAttribute('data-widget-id', id);
    let root = existingRoot(slot, id);
    if (!root) {
      root = D.createElement('div');
      root.className = 'zzx-widget zzx-widget--' + id;
      root.dataset.widgetRoot = id;
      root.dataset.widgetId = id;
      // Keep preexisting slot contents visible until CSS and replacement HTML are ready.
      root.append(...Array.from(slot.childNodes));
      slot.appendChild(root);
    }
    return root;
  }
  // One request per canonical URL and type. Cache-busting changes take effect on reload.
  const assetRequests = new Map(), assetCompletions = new WeakMap();
  function assetIdentity(value) {
    const u = new URL(value, W.location.href);
    u.searchParams.delete('v'); u.hash = '';
    return u.href;
  }
  function cssReady(node) { try { return !!node.sheet; } catch (_) { return false; } }
  function ensureAsset(key, value, css) {
    const source = new URL(value, W.location.href);
    if (!/^https?:$/.test(source.protocol)) return Promise.resolve(false);
    const identity = assetIdentity(source.href), mapKey = (css ? 'css:' : 'js:') + identity;
    if (assetRequests.has(mapKey)) return assetRequests.get(mapKey);
    const candidates = css ? qsa('link[rel="stylesheet"]') : Array.from(D.scripts);
    let node = candidates.find(el => (css ? el.href : el.src) && assetIdentity(css ? el.href : el.src) === identity && el.dataset.zzxFailed !== '1');
    if (node && (node.dataset.zzxLoaded === '1' || (css && cssReady(node)))) return Promise.resolve(true);
    // Only confirmed failures may be replaced. A timed-out script can still execute.
    for (const el of candidates) if ((css ? el.href : el.src) && assetIdentity(css ? el.href : el.src) === identity && el.dataset.zzxFailed === '1') el.remove();
    const created = !node;
    if (created) {
      node = D.createElement(css ? 'link' : 'script');
      if (css) { node.rel = 'stylesheet'; node.href = source.href; }
      else { node.src = source.href; node.async = true; if (ownScript?.nonce) node.nonce = ownScript.nonce; }
      node.setAttribute(css ? 'data-zzx-css' : 'data-zzx-js', String(key).replace(/[^a-z0-9_-]/gi, '_'));
    }
    // Permanent event listeners survive a caller timeout and record late completion.
    let completion = assetCompletions.get(node);
    if (!completion) {
      completion = new Promise(resolve => {
        function finish(ok) {
        node.removeEventListener('load', loaded); node.removeEventListener('error', failed);
        node.dataset.zzxLoaded = ok ? '1' : '0'; node.dataset.zzxFailed = ok ? '0' : '1';
        resolve(ok);
      }
      const loaded = () => finish(true), failed = () => finish(false);
      node.addEventListener('load', loaded, {once:true}); node.addEventListener('error', failed, {once:true});
      if (created) (D.head || D.documentElement).appendChild(node);
    });
      assetCompletions.set(node, completion);
    }
    // Keep unresolved completion shared, even when a caller times out.
    const timeout = css ? 8000 : 15000;
    let timer;
    const request = Promise.race([completion, new Promise(resolve => { timer = W.setTimeout(() => resolve(css && cssReady(node)), timeout); })]);
    assetRequests.set(mapKey, request);
    request.finally(() => { W.clearTimeout(timer); if (assetRequests.get(mapKey) === request) assetRequests.delete(mapKey); });
    return request;
  }
  const ensureCSSOnce = (key, href) => ensureAsset(key, href, true);
  const ensureScriptOnce = (key, src) => ensureAsset(key, src, false);
  const DEFAULT_API = {
    ZZX_BPI_LATEST:'/bitcoin/bpi/api/latest.json', COINBASE_SPOT:'/bitcoin/bpi/api/latest.json',
    MEMPOOL:'https://mempool.space/api', MEMPOOL_API:'https://mempool.space/api',
    ZZX_BITNODES_LATEST:'/bitcoin/bitnodes/api/zzxbitnodes/latest.json',
    ZZX_BITNODES_AGGREGATE:'/bitcoin/bitnodes/api/aggregate/zzxbitnodes/latest.json'
  };
  const ctx = {urlFor:url, url, fetchJSON, fetchText, api:{}};
  function refreshContext() {
    for (const key of Object.keys(ctx.api)) delete ctx.api[key];
    Object.assign(ctx.api, DEFAULT_API, W.ZZX?.api || W.ZZX?.API || {});
    ctx.audio = W.ZZXAudioAlert || null;
    ctx.providers = {api:W.ZZXAPI || null, price:W.ZZXPrice || null, fx:W.ZZXFX || null, bitnodes:W.ZZXBitnodesData || null, chain:W.ZZXChain || null, population:W.ZZXPopulation || null};
    return ctx;
  }
  const providerGroups = [
    ['zzx-api','zzx-audio-alert'], ['zzx-price','zzx-bitnodes','zzx-chain','zzx-population'],
    ['zzx-fx','zzx-mempool-live','zzx-widget-sync'], ['zzx-expanded'], ['zzx-widget-themes'], ['zzx-widget-layout'], ['zzx-widget-config'], ['zzx-widget-ui']
  ];
  const providerKey = name => ['zzx-api','zzx-price','zzx-bitnodes','zzx-chain','zzx-population','zzx-fx','zzx-mempool-live'].includes(name) ? name.replace('zzx-', 'zzx-shared-') : name;
  let providerPending, audioStarted = false;
  function ensureSharedProviders() {
    if (providerPending) return providerPending;
    const work = (async () => {
      const results = {};
      for (const group of providerGroups) await Promise.all(group.map(async name => {
        const key = providerKey(name);
        try { results[key] = await ensureScriptOnce(key, versioned('/__partials/widgets/_shared/' + name + '.js')); }
        catch (error) { results[key] = false; warn(error); }
        if (!results[key]) warn('Shared provider failed:', name);
      }));
      if (!audioStarted && typeof W.ZZXAudioAlert?.start === 'function') {
        try { audioStarted = (await W.ZZXAudioAlert.start()) !== false; } catch (error) { warn('Audio start failed', error); }
      }
      refreshContext(); return results;
    })();
    providerPending = work;
    work.finally(() => { if (providerPending === work) providerPending = null; });
    return work;
  }
  const mountHooks = [], legacyDefs = new Map(), states = new WeakMap(), tracked = new Set();
  function onMount(id, fn) {
    if (typeof id === 'function') { fn = id; id = null; }
    if ((id === null || validId(id)) && typeof fn === 'function' && !mountHooks.some(h => h.id === id && h.fn === fn)) mountHooks.push({id, fn});
  }
  function legacyRegister(id, def) {
    if (!validId(id) || !def) return false;
    legacyDefs.set(id, def); return true;
  }
  function stateFor(root) {
    if (!states.has(root)) states.set(root, {done:new Set(), cleanups:[], attempts:0, pending:null, timer:null, legacy:null, html:false});
    tracked.add(root); return states.get(root);
  }
  function assertCurrent(root, id) {
    if (!root.isConnected || getWidgetRoot(id) !== root) throw new Error('Widget mount replaced');
  }
  async function invoke(root, id, state, key, fn) {
    if (state.done.has(key)) return;
    assertCurrent(root, id);
    const result = await fn();
    if (typeof result === 'function') {
      if (!root.isConnected || getWidgetRoot(id) !== root) { await result(); throw new Error('Widget mount replaced'); }
      state.cleanups.push(result);
    }
    assertCurrent(root, id);
    if (result === false) throw new Error('Controller initialization failed: ' + id);
    state.done.add(key);
  }
  function legacyBootOne(id) {
    const def = legacyDefs.get(id), root = getWidgetRoot(id);
    if (!def || !root) return Promise.resolve(false);
    const s = stateFor(root);
    if (s.legacy) return s.legacy;
    if (root.dataset.zzxLegacyBoot === '1') return Promise.resolve(true);
    const work = (async () => {
      root.dataset.zzxLegacyBooting = '1';
      try {
        if (typeof def === 'function') await invoke(root,id,s,def,() => def(root,core));
        else {
          if (typeof def.stop === 'function' && !s.stopRegistered) { s.stopRegistered = true; s.cleanups.push(() => def.stop(root,core)); }
          if (typeof def.mount === 'function') await invoke(root,id,s,'legacy:mount',() => def.mount(root,core));
          if (typeof def.start === 'function') await invoke(root,id,s,'legacy:start',() => def.start(ctx,core));
          else if (typeof def.boot === 'function') await invoke(root,id,s,'legacy:boot',() => def.boot(root,core));
          else if (typeof def.init === 'function') await invoke(root,id,s,'legacy:init',() => def.init(root,core));
        }
        root.dataset.zzxLegacyBoot = '1'; return true;
      } catch (error) { root.dataset.zzxLegacyBoot = '0'; warn('Legacy boot failed:', id,error); return false; }
      finally { root.dataset.zzxLegacyBooting = '0'; }
    })();
    s.legacy = work; work.finally(() => { if (s.legacy === work) s.legacy = null; }); return work;
  }
  async function legacyStartAll() {
    const ids = [...legacyDefs.keys()].filter(id => { const root = getWidgetRoot(id); return root?.dataset.zzxMounted === '1' && slotEl(id)?.dataset.widgetEnabled !== '0'; });
    return (await Promise.all(ids.map(legacyBootOne))).every(Boolean);
  }
  for (const name of ['ZZXWidgets','ZZXWidgetRegistry','__ZZX_WIDGETS']) {
    W[name] ||= {};
    if (typeof W[name].register !== 'function') W[name].register = legacyRegister;
    if (typeof W[name].start !== 'function') W[name].start = legacyStartAll;
  }
  function status(id, state, error) { W.dispatchEvent(new CustomEvent('zzx:widget-status',{detail:{id,state,...(error ? {error:String(error.message || error)} : {})}})); }
  function safeCall(fn) { try { return fn(); } catch (error) { warn(error); } }
  function reconcile() { safeCall(() => W.ZZXWidgetLayout?.reconcile?.()); }
  function reconcileHUDState() {
    safeCall(() => { const hud = W.ZZXHUD, mode = hud?.read?.()?.mode || 'full'; if (hud?.apply) hud.apply(mode); else hud?.write?.(mode); });
  }
  function mountRuntimeBuiltIn(root) {
    root.dataset.zzxRuntimeBuiltIn = '1';
    const card = D.createElement('div'); card.className = 'btc-card';
    const title = D.createElement('div'); title.className = 'btc-card__title'; title.textContent = 'HUD'; card.append(title);
    const actions = D.createElement('div'); actions.className = 'btc-card__actions'; card.append(actions);
    for (const [mode,label] of [['full','Full'],['ticker-only','Ticker'],['hidden','Hide'],['reset','Reset']]) {
      const b = D.createElement('button'); b.type='button'; b.className='zzx-widgets__btn'; b.textContent=label; b.dataset.zzxHud=mode;
      if (mode === 'reset') b.dataset.hudReset='1'; else b.dataset.hudMode=mode;
      b.addEventListener('click', e => { const hud=W.ZZXHUD; if (mode==='reset' && hud?.reset) { e.stopPropagation(); hud.reset(); } else if (mode!=='reset' && hud?.write) { e.stopPropagation(); hud.write(mode); } }); actions.append(b);
    }
    root.replaceChildren(card);
  }
  function errorUI(root, id, error, s) {
    if (s.html || (root.childNodes.length && !root.querySelector('[data-zzx-core-error]'))) return; // preserve existing markup
    const card = D.createElement('div'); card.className='btc-card'; card.dataset.zzxCoreError='1';
    const title=D.createElement('div'); title.className='btc-card__title'; title.textContent=id;
    const msg=D.createElement('div'); msg.className='btc-card__sub btc-card__error'; msg.textContent=String(error.message || error);
    card.append(title,msg); root.replaceChildren(card);
  }
  function clearRetry(s) { if (s.timer !== null) W.clearTimeout(s.timer); s.timer=null; }
  function scheduleRetry(root,id,s) {
    if (s.timer !== null || s.attempts >= 6 || !root.isConnected) return;
    const delay = Math.min(30000, 1000 * 2 ** s.attempts++);
    root.dataset.zzxRetryAttempts=String(s.attempts);
    s.timer=W.setTimeout(() => { s.timer=null; if (root.isConnected && getWidgetRoot(id)===root && slotEl(id)?.dataset.widgetEnabled !== '0') mountWidget(id).catch(warn); }, delay);
  }
  function mountWidget(id) {
    const slot=slotEl(id);
    if (!slot || slot.dataset.widgetEnabled==='0') return Promise.resolve(false);
    const root=ensureRoot(slot,id), s=stateFor(root);
    if (s.pending) return s.pending;
    if (root.dataset.zzxMounted==='1' && root.childNodes.length) return Promise.resolve(true);
    clearRetry(s);
    const work=(async () => {
      root.dataset.zzxMounting='1'; root.dataset.zzxMountFailed='0'; slot.dataset.mountReady='0'; slot.dataset.widgetInit='loading';
      try {
        const base=widgetBase(id);
        if (!s.html) {
          const css=ensureCSSOnce('wcss:'+id,versioned(base+'/widget.css'));
          let markup;
          try { markup=await fetchRaw(versioned(base+'/widget.html'),false,'default'); }
          catch(error) {
            if (id!=='runtime' || ![404,410].includes(error.status)) throw error;
            assertCurrent(root,id); mountRuntimeBuiltIn(root); s.html=true; s.fallback=true;
          }
          if (!s.fallback) {
            const ok=await css; slot.dataset.widgetCss=ok?'1':'0'; if (!ok) throw new Error('Stylesheet load failed: '+id);
            assertCurrent(root,id); root.innerHTML=markup; s.html=true;
          }
        }
        if (!s.fallback) {
          const ok=await ensureScriptOnce('wjs:'+id,versioned(base+'/widget.js'));
          slot.dataset.widgetJs=ok?'1':'0'; if (!ok) throw new Error('JavaScript load failed: '+id);
          assertCurrent(root,id);
          const hooks=mountHooks.filter(h=>!h.id || h.id===id);
          if (!hooks.length && !legacyDefs.has(id)) throw new Error('Widget loaded without a lifecycle registration: '+id);
          for (const hook of hooks) await invoke(root,id,s,hook,()=>hook.fn(root,core));
          if (legacyDefs.has(id) && !(await legacyBootOne(id))) throw new Error('Legacy initialization failed: '+id);
        }
        assertCurrent(root,id);
        root.dataset.zzxMounted='1'; root.dataset.zzxMountFailed='0'; slot.dataset.mountReady='1'; slot.dataset.widgetInit='ready'; delete slot.dataset.widgetError;
        s.attempts=0; root.dataset.zzxRetryAttempts='0'; reconcile(); status(id,'mounted'); return true;
      } catch(error) {
        root.dataset.zzxMounted='0'; root.dataset.zzxMountFailed='1';
        if (root.isConnected && getWidgetRoot(id)===root) { slot.dataset.mountReady='0'; slot.dataset.widgetInit='error'; slot.dataset.widgetError=String(error.message || error); errorUI(root,id,error,s); scheduleRetry(root,id,s); reconcile(); status(id,'error',error); }
        warn('Widget mount failed:',id,error); return false;
      } finally { root.dataset.zzxMounting='0'; }
    })();
    s.pending=work; work.finally(()=>{ if(s.pending===work) s.pending=null; }); return work;
  }
  function validateManifest(manifest) {
    if (!manifest || !Array.isArray(manifest.widgets)) throw new Error('Manifest widgets must be an array');
    const seen=new Set();
    for (const item of manifest.widgets) { if (!validId(item?.id) || seen.has(item.id)) throw new Error('Invalid or duplicate manifest widget ID: '+item?.id); seen.add(item.id); }
    return manifest;
  }
  async function mountAllFromManifest(manifest) {
    validateManifest(manifest);
    safeCall(()=>W.ZZXWidgetLayout?.configure?.(manifest));
    const priority = item => Number.isFinite(Number(item.priority)) && item.priority != null ? Number(item.priority) : 9999;
    const list=manifest.widgets.slice().sort((a,b)=>priority(a)-priority(b));
    const result={total:list.length,enabled:0,disabled:0,mounted:0,failed:0,missing:0}; const queue=[];
    for (const item of list) {
      const slot=slotEl(item.id); if (!slot) { result.missing++; warn('Missing slot:',item.id); continue; }
      if (['full','compact'].includes(item.span)) slot.dataset.widgetSpan=item.span;
      if (typeof item.rowStart==='boolean') { if(item.rowStart) slot.dataset.widgetRowStart='true'; else delete slot.dataset.widgetRowStart; }
      const enabled=item.enabled!==false;
      const wasDisabled=slot.dataset.widgetEnabled==='0';
      slot.dataset.widgetEnabled=enabled?'1':'0';
      if (enabled && wasDisabled && slot.style.display==='none' && slot.dataset.tickerVisible!=='false') slot.style.removeProperty('display');
      if (!enabled) { result.disabled++; const root=existingRoot(slot,item.id); if(root && states.has(root)) clearRetry(states.get(root)); continue; }
      result.enabled++; queue.push(item.id);
    }
    let next=0;
    const limit=Math.max(1,Math.min(12,Math.floor(Number(manifest.layout?.mountConcurrency)||8)));
    async function worker() { while(next<queue.length) { const id=queue[next++]; if(await mountWidget(id)) result.mounted++; else result.failed++; } }
    await Promise.all(Array.from({length:Math.min(limit,queue.length)},worker)); reconcile(); return result;
  }
  let bootPending=null, bootTimer=null, bootAgain=false, manifestCache=null;
  function scheduleBoot(delay=0) {
    if (bootPending) { bootAgain=true; return; }
    if (bootTimer!==null) return;
    bootTimer=W.setTimeout(()=>{bootTimer=null; boot().catch(warn);},delay);
  }
  async function waitForHudShell(timeout=8000) {
    const until=Date.now()+timeout;
    while (!slots().length && Date.now()<until) await new Promise(resolve=>W.setTimeout(resolve,100));
    return slots().length>0;
  }
  function boot() {
    if (bootPending) return bootPending;
    const work=(async()=>{
      if (!(await waitForHudShell())) return false;
      refreshContext();
      const [shellCSS,coreCSS,providers]=await Promise.all([
        ensureCSSOnce('btc-wrapper',versioned('/__partials/bitcoin-ticker-widget.css')),
        ensureCSSOnce('zzx-core-css',versioned('/__partials/widgets/_core/widget-core.css')),
        ensureSharedProviders()
      ]);
      if (!shellCSS || !coreCSS) { warn('Required HUD CSS unavailable'); return false; }
      let manifest, fallback=false;
      try { manifest=validateManifest(await fetchRaw(manifestURL(),true,'default')); manifestCache=manifest; }
      catch(error) {
        warn('Manifest unavailable or invalid:',error);
        fallback=true;
        manifest=manifestCache || {version:1,defaultMode:'full',widgets:slots().map(slot=>({id:slotId(slot),enabled:slot.dataset.widgetEnabled!=='0'})).filter(item=>validId(item.id)).filter((item,i,arr)=>arr.findIndex(x=>x.id===item.id)===i)};
      }
      const result=await mountAllFromManifest(manifest);
      result.manifestFallback=fallback; result.providers=providers;
      const starters=new Set();
      for (const name of ['__ZZX_WIDGETS','ZZXWidgets','ZZXWidgetRegistry']) {
        const registry=W[name]; if (typeof registry?.start!=='function' || starters.has(registry.start)) continue;
        starters.add(registry.start); try { await registry.start(); } catch(error) { warn('Registry start failed',error); }
      }
      reconcileHUDState(); core.lastManifest=manifest; core.lastResults=result;
      W.dispatchEvent(new CustomEvent('zzx:widgets:ready',{detail:result}));
      return result;
    })().catch(error=>{warn('Widget core boot failed',error);return false;});
    bootPending=work;
    work.finally(()=>{ if(bootPending===work) bootPending=null; if(bootAgain){bootAgain=false;scheduleBoot();} });
    return work;
  }
  function cleanupDetached() {
    for (const root of tracked) if (!root.isConnected) {
      const s=states.get(root); tracked.delete(root); clearRetry(s);
      for (const dispose of s.cleanups.splice(0).reverse()) Promise.resolve().then(dispose).catch(warn);
    }
  }
  function observeHudSlots() {
    if (D.__zzxWidgetCoreObserver || typeof MutationObserver!=='function') return;
    const observer=new MutationObserver(records=>{
      cleanupDetached();
      for(const record of records) {
        const target=record.target;
        if(target.matches?.(SLOT) && !existingRoot(target,slotId(target)) && target.dataset.widgetEnabled!=='0') {scheduleBoot();return;}
        for(const node of record.addedNodes) if(node.nodeType===1) {
          const found=node.matches(SLOT)?[node]:qsa(SLOT,node);
          if(found.some(slot=>slot.dataset.widgetEnabled!=='0' && !existingRoot(slot,slotId(slot)))) {scheduleBoot();return;}
        }
      }
    });
    observer.observe(D.documentElement,{childList:true,subtree:true}); D.__zzxWidgetCoreObserver=observer;
  }
  const core=W.ZZXWidgetsCore={__zzx_ok:true,__zzx_core_installed:true,__zzx_core_mounting:true,__version:'core-manifest-mounter-1.3.0',getPrefix,url,versioned,widgetBase,manifestURL,ctx,fetchText,fetchJSON,qs,qsa,slotEl,getWidgetRoot,onMount,legacyRegister,legacyBootOne,legacyStartAll,ensureCSSOnce,ensureScriptOnce,ensureSharedProviders,mountWidget,mountAllFromManifest,boot,scheduleBoot,lastManifest:null,lastResults:null};
  refreshContext();
  const initialize=()=>{observeHudSlots();boot().catch(warn);};
  if(D.readyState==='loading') D.addEventListener('DOMContentLoaded',initialize,{once:true}); else initialize();
})();
