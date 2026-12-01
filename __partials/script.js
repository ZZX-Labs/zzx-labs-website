/* __partials/script.js — compatibility entry point.
 * The shim owns CSS-first compatibility; ticker-loader.js owns HUD lifecycle.
 * No mounting, polling, visibility or storage logic belongs in this entry.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const VERSION = 3, TIMEOUT = 12000;
  const report = error => console.error('[ticker entry]', error);
  if (W.ZZXTickerMount?.__version >= VERSION) {
    Promise.resolve().then(() => W.ZZXTickerMount()).catch(report);
    return;
  }
  const owner = D.currentScript;
  const source = owner?.src;
  const path = 'static/js/modules/ticker-loader.js';
  const observations = new WeakMap();
  let pending = null, completed = null;
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const canonical = () => typeof W.ZZXTickerLoader?.boot === 'function' ? W.ZZXTickerLoader : null;
  const shim = () => typeof W.ZZXTickerShim?.start === 'function' ? W.ZZXTickerShim : null;
  const rail = () => D.querySelector('[data-hud-root], .btc-rail');
  const mount = () => rail() || D.getElementById('ticker-container') || D.getElementById('btc-ticker');

  function siteRoot() {
    for (const value of [W.ZZX?.PREFIX, D.documentElement?.getAttribute('data-zzx-prefix')]) {
      const p = clean(value);
      if (!p || ['.', './', '/'].includes(p)) continue;
      if (/^\/\//.test(p) || /[:?#\\%]/.test(p) || p.split('/').some(part => part === '..' || part === '.')) {
        throw new Error('Invalid HUD site prefix');
      }
      return new URL('/' + p.replace(/^\/+|\/+$/g, '') + '/', W.location.origin);
    }
    if (source) {
      const u = new URL(source, D.baseURI);
      if (u.origin === W.location.origin && u.pathname.endsWith('/__partials/script.js')) return new URL('../', u);
    }
    if (W.ZZX_BASE) {
      const u = new URL(W.ZZX_BASE, W.location.href);
      if (u.origin !== W.location.origin) throw new Error('Invalid HUD site base');
      return new URL(u.pathname.replace(/\/+$/, '') + '/', u.origin);
    }
    return new URL('/', W.location.origin);
  }
  function loaderURL() {
    const u = new URL(path, siteRoot());
    const version = clean(D.querySelector('meta[name="asset-version"]')?.content);
    if (version) u.searchParams.set('v', version);
    return u.href;
  }
  function key(value) {
    if (!value) return '';
    try {
      const u = new URL(value, D.baseURI);
      u.hash = ''; u.searchParams.delete('v'); u.searchParams.sort();
      return u.href;
    } catch (_) { return ''; }
  }
  function matching(target) {
    return Array.from(D.scripts).filter(el => key(el.src) === key(target));
  }
  function deadline(job, target) {
    return new Promise((resolve, reject) => {
      const timer = W.setTimeout(() => reject(new Error('HUD loader not ready within ' + TIMEOUT + 'ms: ' + target)), TIMEOUT);
      job.then(value => { W.clearTimeout(timer); resolve(value); }, error => { W.clearTimeout(timer); reject(error); });
    });
  }
  function observe(node, target) {
    if (observations.has(node)) return observations.get(node);
    const job = new Promise((resolve, reject) => {
      const finish = (ok, reason) => {
        node.removeEventListener('load', loaded);
        node.removeEventListener('error', failed);
        node.dataset.zzxLoaded = ok ? '1' : '0';
        node.dataset.zzxFailed = ok ? '0' : '1';
        if (ok) resolve(canonical());
        else reject(new Error(reason + ': ' + target));
      };
      const loaded = () => finish(!!canonical(), 'Ticker loader did not export boot()');
      const failed = () => finish(false, 'Ticker loader request failed');
      node.addEventListener('load', loaded, {once: true});
      node.addEventListener('error', failed, {once: true});
      if (canonical() || node.dataset.zzxLoaded === '1') loaded();
    });
    observations.set(node, job);
    job.catch(() => {}); // A late network error may arrive after the caller timed out.
    return job;
  }
  async function ensureLoader() {
    if (canonical()) return canonical();
    const target = loaderURL();
    const matches = matching(target);
    const healthy = matches.filter(node => node.dataset.zzxFailed !== '1');
    const existing = healthy.find(node => node.src === target) || healthy[0];
    if (existing) return deadline(observe(existing, target), target);
    if (!matches.length && typeof W.ZZXAssets?.loadScript === 'function') {
      const ok = await W.ZZXAssets.loadScript(target, {'data-zzx-ticker-loader': '1'});
      if (canonical()) return canonical();
      if (ok) matching(target).forEach(node => { if (node.dataset.zzxLoaded === '1') node.dataset.zzxFailed = '1'; });
      throw new Error('Shared asset loader did not initialize the HUD orchestrator: ' + target);
    }
    // Only a confirmed error is retryable by replacement; a timeout is not.
    matches.filter(node => node.dataset.zzxFailed === '1').forEach(node => node.remove());
    const node = D.createElement('script');
    node.src = target; node.async = false;
    node.dataset.zzxTickerLoader = '1';
    const nonce = owner?.nonce || D.querySelector('meta[name="csp-nonce"]')?.content;
    if (nonce) node.nonce = nonce;
    const job = observe(node, target);
    try { (D.head || D.documentElement).appendChild(node); }
    catch (error) { node.dataset.zzxFailed = '1'; node.remove(); throw error; }
    return deadline(job, target);
  }
  function boot() {
    if (pending) return pending;
    const operation = Promise.resolve().then(async () => {
      const host = mount();
      if (!host) return false;
      // Do not resurrect a second HUD beside the intentional legacy fallback.
      if (W.__ZZX_TICKER_LOADED && !canonical() && !rail()) return false;
      const compat = shim();
      // Share the shim's CSS readiness barrier and its boot promise, if installed.
      if (compat) return compat.start();
      if (completed && completed.host === host && completed.api === canonical()) return completed.result;
      const api = await ensureLoader();
      // A shim can be installed while the loader is in flight.
      if (shim()) return shim().start();
      if (!mount()) return false;
      const result = await api.boot();
      if (result !== false && result?.ok !== false && mount()) completed = {host: mount(), api, result};
      return result;
    });
    pending = operation;
    const clear = () => { if (pending === operation) pending = null; };
    operation.then(clear, clear);
    return operation;
  }
  Object.defineProperty(boot, '__version', {value: VERSION});
  W.ZZXTickerMount = boot;
  const run = () => boot().catch(report);
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', run, {once: true});
  else run();
  W.addEventListener('zzx:partials-ready', run);
  W.addEventListener('zzx:partials:ready', run);
})();
