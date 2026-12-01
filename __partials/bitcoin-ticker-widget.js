/* __partials/bitcoin-ticker-widget.js
 * CSS-first compatibility shim. ticker-loader.js owns HUD orchestration.
 * No widget mounting, polling, visibility, or storage logic belongs here.
 */
(function () {
  'use strict';
  const W = window, D = document;
  const VERSION = 3, TIMEOUT = 12000;
  const report = error => console.error('[ticker shim]', error);
  if (W.ZZXTickerShim?.__version >= VERSION) {
    Promise.resolve().then(() => W.ZZXTickerShim.start()).catch(report);
    return;
  }
  const source = D.currentScript?.src;
  const paths = Object.freeze({
    shell: '__partials/bitcoin-ticker-widget.css',
    ticker: '__partials/widgets/bitcoin-ticker/widget.css',
    loader: 'static/js/modules/ticker-loader.js'
  });
  const observations = new WeakMap();
  let pending = null, completed = null;
  const clean = value => typeof value === 'string' ? value.trim() : '';

  function siteRoot() {
    // Explicit repository prefix takes priority; infer from the shim URL
    // for early loading, before the partials controller publishes its base.
    for (const value of [W.ZZX?.PREFIX, D.documentElement?.getAttribute('data-zzx-prefix')]) {
      const p = clean(value);
      if (!p || ['.', './', '/'].includes(p)) continue;
      if (!/^\/?[^/]/.test(p) || /[:?#\\]/.test(p) || p.split('/').some(x => x === '..')) {
        throw new Error('Invalid HUD site prefix');
      }
      return new URL('/' + p.replace(/^\/+|\/+$/g, '') + '/', W.location.origin);
    }
    if (source) {
      const u = new URL(source, D.baseURI);
      if (u.origin === W.location.origin && u.pathname.endsWith('/__partials/bitcoin-ticker-widget.js')) {
        return new URL('../', u);
      }
    }
    if (W.ZZX_BASE) {
      const u = new URL(W.ZZX_BASE, W.location.href);
      if (u.origin !== W.location.origin) throw new Error('Invalid HUD site base');
      return new URL(u.pathname.replace(/\/+$/, '') + '/', u.origin);
    }
    return new URL('/', W.location.origin);
  }
  function assetURL(path, root) {
    const u = new URL(path, root);
    const v = clean(D.querySelector('meta[name="asset-version"]')?.content);
    if (v) u.searchParams.set('v', v);
    return u.href;
  }
  function key(value) {
    try {
      const u = new URL(value, D.baseURI);
      u.hash = ''; u.searchParams.delete('v'); u.searchParams.sort();
      return u.href;
    } catch (_) { return ''; }
  }
  function candidates(target, css) {
    const nodes = css ? D.querySelectorAll('link[rel~="stylesheet"]') : D.scripts;
    return Array.from(nodes).filter(el => {
      if (css && (el.disabled || el.relList.contains('alternate'))) return false;
      return key(css ? el.href : el.src) === key(target);
    });
  }
  function canonical() {
    return typeof W.ZZXTickerLoader?.boot === 'function' ? W.ZZXTickerLoader : null;
  }
  function legacy() {
    return typeof W.ZZXWidgetsCore?.boot === 'function' ? W.ZZXWidgetsCore : null;
  }
  function cssReady(node) {
    try { return !!node.sheet && !node.disabled && !node.sheet.disabled; }
    catch (_) { return false; }
  }
  function ready(node, css) { return css ? cssReady(node) : !!canonical(); }
  function withDeadline(job, target) {
    // Timeout is not a proven network failure. Keep the original request
    // and its observers alive; a later start may adopt a late completion.
    return new Promise((resolve, reject) => {
      const timer = W.setTimeout(() => reject(new Error('HUD asset not ready within ' + TIMEOUT + 'ms: ' + target)), TIMEOUT);
      job.then(value => { W.clearTimeout(timer); resolve(value); }, error => { W.clearTimeout(timer); reject(error); });
    });
  }
  function observe(node, target, css) {
    if (observations.has(node)) return observations.get(node);
    const job = new Promise((resolve, reject) => {
      const finish = (ok, reason) => {
        node.removeEventListener('load', onLoad);
        node.removeEventListener('error', onError);
        node.dataset.zzxLoaded = ok ? '1' : '0';
        node.dataset.zzxFailed = ok ? '0' : '1';
        if (ok) resolve(node);
        else reject(new Error(reason + ': ' + target));
      };
      const onLoad = () => finish(ready(node, css), css ? 'Stylesheet unavailable after load' : 'Ticker loader did not export boot()');
      const onError = () => finish(false, 'Asset load failed');
      node.addEventListener('load', onLoad, {once: true});
      node.addEventListener('error', onError, {once: true});
      if (ready(node, css)) finish(true);
      else if (node.dataset.zzxLoaded === '1' && !css) finish(false, 'Ticker loader did not export boot()');
    });
    observations.set(node, job);
    // Consume a late rejection even if every caller has already timed out.
    job.catch(() => {});
    return job;
  }
  function loadAsset(target, css) {
    if (!css && canonical()) return Promise.resolve();
    const matches = candidates(target, css);
    const healthy = matches.filter(node => node.dataset.zzxFailed !== '1');
    const usable = healthy.find(node => ready(node, css));
    if (usable) return Promise.resolve(usable);
    let node = healthy.find(el => (css ? el.href : el.src) === target) || healthy[0];
    if (node) return withDeadline(observe(node, target, css), target);
    // Retry only a confirmed failure. Never remove a pending script merely
    // because a deadline expired: it could still execute later.
    matches.filter(el => el.dataset.zzxFailed === '1').forEach(el => el.remove());
    node = D.createElement(css ? 'link' : 'script');
    if (css) {
      node.rel = 'stylesheet'; node.href = target;
    } else {
      node.src = target; node.async = false;
      node.dataset.zzxTickerLoader = '1';
    }
    node.dataset.zzxTickerShim = '1';
    const job = observe(node, target, css);
    (D.head || D.documentElement).appendChild(node);
    return withDeadline(job, target);
  }
  function mount() {
    return D.querySelector('[data-hud-root], .btc-rail') || D.getElementById('ticker-container') || D.getElementById('btc-ticker');
  }
  function start() {
    if (pending) return pending;
    const operation = Promise.resolve().then(async () => {
      const host = mount();
      if (!host) return false; // The partials-ready events may supply it later.
      if (W.__ZZX_TICKER_LOADED && !canonical() && !D.querySelector('[data-hud-root], .btc-rail')) return false;
      if (completed && completed.host === host && completed.controller === (canonical() || legacy())) return completed.result;
      const root = siteRoot();
      W.ZZX = W.ZZX || {};
      W.ZZX.PREFIX = root.pathname.replace(/\/$/, '');
      const loaderURL = assetURL(paths.loader, root);
      await Promise.all([
        loadAsset(assetURL(paths.shell, root), true),
        loadAsset(assetURL(paths.ticker, root), true)
      ]);
      // Prefer the canonical loader, including one already requested by
      // the site controller. Retain the installed legacy core fallback.
      let api = canonical();
      if (!api && legacy() && !candidates(loaderURL, false).some(el => el.dataset.zzxFailed !== '1') && !W.ZZXSite?.tickerRequested) {
        api = legacy();
      }
      if (!api) { await loadAsset(loaderURL, false); api = canonical(); }
      if (!api) throw new Error('HUD controller unavailable');
      if (!mount()) return false;
      const result = await api.boot();
      // A controller returning false or {ok:false} has not confirmed success.
      if (result !== false && result?.ok !== false && mount()) completed = {host: mount(), controller: api, result};
      return result;
    });
    pending = operation;
    const clear = () => { if (pending === operation) pending = null; };
    operation.then(clear, clear);
    return operation;
  }
  const run = () => start().catch(report);
  W.ZZXTickerShim = Object.freeze({__version: VERSION, start});
  // Installation marker only; not proof that any asset or HUD is ready.
  W.__ZZX_PARTIAL_TICKER_SHIM_BOOTED = true;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', run, {once: true});
  else run();
  W.addEventListener('zzx:partials-ready', run);
  W.addEventListener('zzx:partials:ready', run);
})();
