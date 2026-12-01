/* /static/js/modules/ticker-loader.js — canonical HUD orchestrator v3.
 * Font registry -> shell/core CSS -> additive shell -> HUD state -> lifecycle
 * runtime -> manifest core. Widget IDs and mounting belong to widget-core.
 * The standalone runtime.js is a lifecycle service, NOT a runtime widget.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const VERSION = 3, TIMEOUT = 12000;
  const warn = (...args) => console.warn('[ticker-loader]', ...args);
  if (typeof W.ZZXTickerLoader?.boot === 'function') {
    Promise.resolve().then(() => W.ZZXTickerLoader.boot()).catch(warn);
    return;
  }
  const owner = D.currentScript, source = owner?.src, nonce = owner?.nonce || D.querySelector('script[nonce]')?.nonce;
  const clean = v => typeof v === 'string' ? v.trim() : '';
  const PATH = Object.freeze({
    master: '/static/styles.css', fonts: '/static/fonts/fonts.css',
    html: '/__partials/bitcoin-ticker-widget.html', shell: '/__partials/bitcoin-ticker-widget.css',
    css: '/__partials/widgets/_core/widget-core.css', hud: '/__partials/widgets/hud-state.js',
    runtime: '/__partials/widgets/runtime.js', core: '/__partials/widgets/_core/widget-core.js',
    manifest: '/__partials/widgets/manifest.json'
  });
  function prefix() {
    for (const value of [W.ZZX?.PREFIX, D.documentElement?.getAttribute('data-zzx-prefix')]) {
      const p = clean(value);
      if (!p || ['.','./','/'].includes(p)) continue;
      if (/^\/\//.test(p) || /[:?#\\%]/.test(p) || p.split('/').some(part => part === '.' || part === '..') || !/^\/?[\w./~-]+\/?$/.test(p)) throw Error('Invalid HUD site prefix');
      return '/' + p.replace(/^\/+|\/+$/g, '');
    }
    if (source) {
      const u = new URL(source, W.location.href), suffix = '/static/js/modules/ticker-loader.js';
      if (u.origin === W.location.origin && u.pathname.endsWith(suffix)) return u.pathname.slice(0, -suffix.length);
    }
    return '';
  }
  function site() {
    const p = prefix();
    W.ZZX ||= {}; W.ZZX.PREFIX = p;
    W.__ZZX_WIDGETS_MANIFEST_URL = p + PATH.manifest;
    return p;
  }
  function target(path, p) {
    const u = new URL(p + path, W.location.href);
    const v = clean(D.querySelector('meta[name="asset-version"]')?.content);
    if (v && !u.searchParams.has('v')) u.searchParams.set('v', v);
    return u.href;
  }
  function identity(value) {
    if (!value) return '';
    try { const u = new URL(value, W.location.href); u.hash = ''; u.searchParams.delete('v'); u.searchParams.sort(); return u.href; }
    catch (_) { return ''; }
  }
  function matching(url, css) {
    return Array.from(D.querySelectorAll(css ? 'link[rel="stylesheet"]' : 'script[src]')).filter(node => identity(css ? node.href : node.src) === identity(url));
  }
  function cssReady(node) { try { return !!node?.sheet && !node.disabled; } catch (_) { return false; } }
  const exports = {
    [PATH.hud]: () => typeof W.ZZXHUD?.read === 'function' && typeof W.ZZXHUD?.write === 'function' && typeof W.ZZXHUD?.apply === 'function',
    [PATH.runtime]: () => typeof W.ZZXWidgetRuntime?.start === 'function' && typeof W.ZZXWidgetRuntime?.register === 'function',
    [PATH.core]: () => typeof W.ZZXWidgetsCore?.boot === 'function'
  };
  const observations = new WeakMap();
  function observe(node, ready, url) {
    if (observations.has(node)) return observations.get(node);
    const job = new Promise((resolve, reject) => {
      const finish = (ok, message) => {
        node.removeEventListener('load', loaded); node.removeEventListener('error', failed);
        node.dataset.zzxLoaded = ok ? '1' : '0'; node.dataset.zzxFailed = ok ? '0' : '1';
        if (ok) resolve(true); else reject(Error(message + ': ' + url));
      };
      const loaded = () => finish(ready(), 'Asset loaded without required stylesheet/export');
      const failed = () => finish(false, 'Asset request failed');
      node.addEventListener('load', loaded, {once:true}); node.addEventListener('error', failed, {once:true});
      if (ready() || node.dataset.zzxLoaded === '1') loaded();
    });
    observations.set(node, job); job.catch(() => {});
    return job;
  }
  function deadline(job, url) {
    return new Promise((resolve, reject) => {
      const timer = W.setTimeout(() => reject(Error('Asset still pending after ' + TIMEOUT + 'ms: ' + url)), TIMEOUT);
      job.then(value => { W.clearTimeout(timer); resolve(value); }, error => { W.clearTimeout(timer); reject(error); });
    });
  }
  function load(path, p, css = false) {
    const url = target(path,p), check = exports[path];
    if (!css && check?.()) return Promise.resolve(true);
    const candidates = matching(url,css);
    let node = candidates.find(n => n.dataset.zzxFailed !== '1' && css && cssReady(n)) || candidates.find(n => n.dataset.zzxFailed !== '1');
    if (!node) {
      candidates.filter(n => n.dataset.zzxFailed === '1').forEach(n => n.remove());
      node = D.createElement(css ? 'link' : 'script');
      if (css) { node.rel = 'stylesheet'; node.href = url; }
      else { node.src = url; node.async = false; if (nonce) node.nonce = nonce; }
      node.setAttribute(css ? 'data-zzx-css' : 'data-zzx-js', 'ticker:' + path);
      const job = observe(node, css ? () => cssReady(node) : check, url);
      (D.head || D.documentElement).appendChild(node);
      return deadline(job,url);
    }
    return deadline(observe(node, css ? () => cssReady(node) : check, url),url);
  }
  async function fonts(p) {
    // The master already imports fonts/fonts.css. Never duplicate physical faces.
    const master = matching(target(PATH.master,p),true).find(n => n.dataset.zzxFailed !== '1' && !n.disabled);
    try {
      if (master) await deadline(observe(master,()=>cssReady(master),master.href),master.href);
      else if (!D.getElementById('zzx-local-fonts')) await load(PATH.fonts,p,true);
    } catch (error) { warn('Local font registry unavailable; CSS fallback fonts remain usable',error); }
  }
  async function fetchShell(p) {
    const url = target(PATH.html,p), abort = new AbortController();
    const timer = W.setTimeout(()=>abort.abort(),TIMEOUT);
    try {
      const response = await W.fetch(url,{cache:'default',credentials:'same-origin',signal:abort.signal});
      if (!response.ok) throw Error('HUD HTML HTTP ' + response.status);
      if (response.url && new URL(response.url).origin !== W.location.origin) throw Error('Unexpected HUD HTML origin');
      const tpl = D.createElement('template'); tpl.innerHTML = await response.text();
      const rails = tpl.content.querySelectorAll('[data-hud-root], .btc-rail');
      if (rails.length !== 1 || !rails[0].querySelector('[data-widget-slot], .btc-slot[data-widget], .btc-slot[data-widget-id]')) throw Error('HUD response is missing a valid widget rail');
      return tpl.content;
    } finally { W.clearTimeout(timer); }
  }
  const getMount = () => D.getElementById('ticker-container') || D.querySelector('[data-hud-root], .btc-rail');
  const rail = mount => mount?.matches('[data-hud-root], .btc-rail') ? mount : mount?.querySelector('[data-hud-root], .btc-rail') || null;
  let pending = null, completed = null, observer = null, observedHost = null, observedRail = null;
  let lastResult = null, retryTimer = null, retryHost = null, retryCount = 0, scheduled = false;
  function mark(host,state) { if (host?.isConnected) host.dataset.tickerLoaderState = state; }
  function clearRetry() { if (retryTimer !== null) W.clearTimeout(retryTimer); retryTimer = null; }
  function retry(host) {
    if (!host?.isConnected || host !== getMount()) return;
    if (retryHost !== host) { clearRetry(); retryHost = host; retryCount = 0; }
    if (retryTimer !== null || retryCount >= 4) return;
    retryTimer = W.setTimeout(()=>{ retryTimer = null; if (getMount() === host) run(); },1000 * 2 ** retryCount++);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    W.setTimeout(()=>{scheduled = false; run();},0);
  }
  function bindObserver() {
    if (observer || typeof MutationObserver !== 'function' || !D.documentElement) return;
    observedHost = getMount(); observedRail = rail(observedHost);
    observer = new MutationObserver(()=>{
      const host = getMount(), root = rail(host);
      if (host === observedHost && root === observedRail) return;
      observedHost = host; observedRail = root;
      if (!pending && host) schedule();
    });
    observer.observe(D.documentElement,{childList:true,subtree:true});
    D.__zzxTickerLoaderObserver = observer;
  }
  async function orchestrate() {
    // If a partial replaces the mount while assets are in flight, finish on the
    // new mount. Never label a different, uninitialized rail as loaded.
    for (let pass=0; pass<8; pass++) {
      const host = getMount();
      if (!host) return false;
      const root = rail(host);
      if (completed?.host === host && completed.root === root && root && exports[PATH.hud]() && exports[PATH.runtime]() && exports[PATH.core]()) return true;
      mark(host,'loading');
      const p = site();
      const fontJob = fonts(p);
      const shellJob = Promise.all([load(PATH.shell,p,true),load(PATH.css,p,true)]);
      const htmlJob = root ? Promise.resolve(null) : fetchShell(p);
      const [, , fragment] = await Promise.all([fontJob,shellJob,htmlJob]);
      if (host !== getMount()) continue;
      if (fragment && !rail(host)) host.appendChild(fragment); // retain legacy content
      const mountedRail = rail(host);
      if (!mountedRail) continue;
      await load(PATH.hud,p);
      await load(PATH.runtime,p);
      await W.ZZXWidgetRuntime.start();
      await load(PATH.core,p);
      if (host !== getMount() || mountedRail !== rail(host)) continue;
      const result = await W.ZZXWidgetsCore.boot();
      if (host !== getMount() || mountedRail !== rail(host)) continue;
      if (result === false || result?.ok === false) throw Error('Widget core reported initialization failure');
      lastResult = result ?? null;
      W.ZZXHUD.reconcile?.(); W.ZZXWidgetRuntime.reconcile?.();
      const degraded = !!(result?.failed || result?.missing || result?.manifestFallback || Object.values(result?.providers || {}).some(v=>v===false));
      // "loaded" preserves the existing consumer contract; degraded is separate.
      host.dataset.tickerLoaderDegraded = degraded ? '1' : '0';
      mark(host,'loaded'); completed = {host,root:mountedRail};
      clearRetry(); retryHost = host; retryCount = 0;
      W.dispatchEvent(new CustomEvent('zzx:ticker:ready',{detail:{degraded,result:lastResult}}));
      return true;
    }
    throw Error('HUD mount changed repeatedly during initialization');
  }
  function boot() {
    if (pending) return pending;
    bindObserver();
    const host = getMount();
    if (!host) return Promise.resolve(false);
    clearRetry();
    const work = orchestrate().catch(error=>{
      warn('HUD initialization failed',error); completed = null;
      const active = getMount(); mark(active,'error'); retry(active); return false;
    });
    pending = work;
    work.then(()=>{
      if (pending === work) pending = null;
      const active = getMount();
      if (active && completed && (completed.host !== active || completed.root !== rail(active))) schedule();
    });
    return work;
  }
  function run() { boot().catch(warn); }
  const api = Object.freeze({__version:VERSION,boot,get lastResult(){return lastResult;}});
  W.ZZXTickerLoader = api; W.__ZZX_TICKER_LOADER_BOOTED = true;
  // Publish early for a separately included widget core; resolve again at boot.
  try { site(); } catch (error) { warn(error); }
  for (const event of ['zzx:partials:ready','zzx:partials-ready']) W.addEventListener(event,run);
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded',run,{once:true}); else run();
  bindObserver();
})();
