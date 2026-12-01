// /static/script.js — ZZX shared site bootstrapper
// sitewide core owns frame/HUD.
(function () {
  'use strict';
  const W = window, D = document;
  const owner = D.currentScript;
  if (!owner || !owner.src) {
    console.error('[ZZX bootstrap] Load this file as an external classic script.');
    return;
  }
  const ownURL = new URL(owner.src, D.baseURI);
  const root = new URL('../', ownURL);
  const prefix = root.pathname.replace(/\/$/, '');
  // The script's actual location is authoritative, even on deep pages or with <base href="/">.
  W.ZZX_BASE = W.ZZX_BASE || root.href;
  const ownKey = '__ZZX_STATIC_READY';
  if (W[ownKey]) return;

  const delay = ms => new Promise(resolve => W.setTimeout(resolve, ms));
  function assetURL(source) {
    let value = String(source);
    if (prefix && value.startsWith('/') && !value.startsWith('//') &&
        value !== prefix && !value.startsWith(prefix + '/')) {
      value = prefix + value;
    }
    return new URL(value, root);
  }
  const identity = url => url.origin + url.pathname;
  function versioned(url) {
    const version = D.querySelector('meta[name="asset-version"]')?.content.trim();
    if (version && !url.searchParams.has('v')) url.searchParams.set('v', version);
    return url;
  }
  function knownReady(url) {
    if (url.origin !== root.origin) return false;
    const path = url.pathname;
    if (path === new URL('static/script.js', root).pathname) return Boolean(W.__ZZX_STATIC_READY);
    if (path === new URL('script.js', root).pathname) return Boolean(W.__ZZX_ROOT_READY);
    if (path === new URL('static/js/script.js', root).pathname) return Boolean(W.ZZXSite?.ready);
    return false;
  }

  // Do not replace an active registry installed by the other entry point.
  // Both wrappers may be present as deferred scripts on the same page.
  if (typeof W.ZZXAssets?.loadScript !== 'function') {
    const jobs = new Map();
    const loaded = new WeakSet();
    D.addEventListener('load', event => {
      const el = event.target;
      if (el?.tagName !== 'SCRIPT') return;
      loaded.add(el);
      el.dataset.zzxLoaded = '1';
      el.dataset.zzxFailed = '0';
    }, true);
    D.addEventListener('error', event => {
      const el = event.target;
      if (el?.tagName !== 'SCRIPT') return;
      el.dataset.zzxLoaded = '0';
      el.dataset.zzxFailed = '1';
    }, true);

    function loadScript(source, attributes = {}) {
      let url;
      try {
        url = versioned(assetURL(source));
        if (!['http:', 'https:', 'file:'].includes(url.protocol)) throw Error('Unsupported script protocol');
      } catch (error) {
        console.error('[ZZX assets] Invalid script URL:', source, error);
        return Promise.resolve(false);
      }
      const key = identity(url);
      if (jobs.has(key)) return jobs.get(key);
      if (knownReady(url)) return Promise.resolve(true);
      let script = Array.from(D.scripts).find(el => {
        if (!el.src) return false;
        try { return identity(new URL(el.src, D.baseURI)) === key; }
        catch (_) { return false; }
      });
      if (script?.dataset.zzxFailed === '1') {
        script.remove();
        script = null;
      }
      if (script && (loaded.has(script) || script.dataset.zzxLoaded === '1')) return Promise.resolve(true);
      const existing = Boolean(script);
      script = script || D.createElement('script');
      // Register before inserting; concurrent callers share the exact same promise.
      let complete;
      const job = new Promise(resolve => { complete = resolve; });
      jobs.set(key, job);
      let timer, settled = false;
      const finish = (ok, reason) => {
        if (settled) return;
        settled = true;
        W.clearTimeout(timer);
        script.removeEventListener('load', onLoad);
        script.removeEventListener('error', onError);
        if (ok) {
          loaded.add(script);
          script.dataset.zzxLoaded = '1';
          script.dataset.zzxFailed = '0';
        } else {
          // A timeout is not proof of a failed request. Do not remove or duplicate
          // a script which may still execute. Actual network errors are retryable.
          if (reason !== 'timeout') script.dataset.zzxFailed = '1';
          jobs.delete(key);
          console.warn('[ZZX assets]', reason, url.href);
        }
        complete(ok);
      };
      const onLoad = () => finish(true, 'loaded');
      const onError = () => finish(false, 'load failed');
      script.addEventListener('load', onLoad, {once:true});
      script.addEventListener('error', onError, {once:true});
      timer = W.setTimeout(() => finish(knownReady(url), 'timeout'), 15000);
      if (!existing) {
        try {
          // Preserve legitimate CSP/SRI/module attributes, but never allow URL or event-handler overrides.
          for (const [name, value] of Object.entries(attributes || {})) {
            if (!/^(?:type|integrity|crossorigin|referrerpolicy|fetchpriority|nomodule|defer|data-[\w-]+)$/i.test(name)) continue;
            if (value === false || value == null) continue;
            script.setAttribute(name, value === true ? '' : String(value));
          }
          const nonce = owner.nonce || D.querySelector('meta[name="csp-nonce"]')?.content;
          if (nonce) script.nonce = nonce;
          script.async = false;
          script.src = url.href;
          (D.head || D.documentElement).appendChild(script);
        } catch (error) {
          console.error('[ZZX assets] Script insertion failed:', error);
          finish(false, 'insertion failed');
        }
      }
      return job;
    }
    W.ZZXAssets = Object.assign(W.ZZXAssets || {}, {loadScript});
  }

  // The core owns frame injection, themes, includes and canonical HUD ordering.
  // Never load those modules independently from this wrapper.
  const next = new URL('static/js/script.js', root);
  const status = W.ZZXBootstrap = W.ZZXBootstrap || {};
  function report(stage, error) {
    status.static = {stage, url: next.href, ok: stage === 'ready',
      message: error ? String(error.message || error) : ''};
    if (error) {
      console.warn('[ZZX static bootstrap]', error);
      W.dispatchEvent(new CustomEvent('zzx:bootstrap:error', {
        detail: {entry: ownURL.href, stage, message: status.static.message}
      }));
    }
  }
  async function loadCore() {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (W.ZZXSite?.ready) return W.ZZXSite.ready;
      report('loading-core');
      const ok = await W.ZZXAssets.loadScript(next);
      if (W.ZZXSite?.ready) return W.ZZXSite.ready;
      if (ok) break; // Script executed without publishing readiness; do not execute twice.
      if (attempt === 0) await delay(250);
    }
    throw Error('Sitewide core did not initialize: ' + next.href);
  }
  async function initialize() {
    await loadCore();
    const site = W.ZZXSite;
    if (!site) throw Error('ZZXSite missing after core readiness');
    // The root entry performs its own final autoInit when present. On subpages
    // this wrapper is responsible for the equivalent final, idempotent call.
    if (!W.__ZZX_ROOT_READY && typeof site.autoInit === 'function') {
      for (const ms of [0, 100, 300]) {
        if (ms) await delay(ms);
        try { await site.autoInit(); break; }
        catch (error) {
          if (ms === 300) {
            // The core may already have mounted useful content. Do not remount.
            report('auto-init-degraded', error);
            return site;
          }
        }
      }
    }
    report('ready');
    return site;
  }
  // Publish readiness synchronously, before any network activity, so both
  // wrappers can coexist without triggering another core request.
  const ready = Promise.resolve().then(initialize);
  W[ownKey] = ready;
  ready.catch(error => {
    report('core-failed', error);
    // Keep the page and existing DOM intact. Reject readiness so the root
    // wrapper cannot mistakenly report a failed core as initialized.
  });
})();
