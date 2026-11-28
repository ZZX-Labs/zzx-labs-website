/* __partials/script.js — mount the HUD shell, then hand startup to ticker-loader.js. */
(() => {
  'use strict';
  const W = window, D = document;
  if (W.ZZXTickerMount) { W.ZZXTickerMount(); return; }
  const mounts = new WeakMap(), assets = new Map();
  const HTML = '/__partials/bitcoin-ticker-widget.html';
  const CSS = '/__partials/bitcoin-ticker-widget.css';
  const LOADER = '/static/js/modules/ticker-loader.js';

  function asset(path, css = false) {
    const url = new URL(path, W.location.href);
    const version = D.querySelector('meta[name="asset-version"]')?.content?.trim();
    if (version) url.searchParams.set('v', version);
    const key = url.href;
    if (assets.has(key)) return assets.get(key);
    const promise = new Promise((resolve, reject) => {
      const list = css ? D.querySelectorAll('link[rel="stylesheet"]') : D.scripts;
      let el = [...list].find(node => (css ? node.href : node.src) === key);
      if (el?.dataset.zzxMountAsset === 'loaded' || (css && el?.sheet)) {
        resolve(); return;
      }
      // An existing orchestrator owns startup; the core also observes new slots.
      if (el && !css && W.ZZXWidgetsCore?.boot) { resolve(); return; }
      const created = !el;
      el ||= D.createElement(css ? 'link' : 'script');
      const cleanup = () => {
        W.clearTimeout(timer);
        el.removeEventListener('load', loaded);
        el.removeEventListener('error', failed);
      };
      const loaded = () => { cleanup(); el.dataset.zzxMountAsset = 'loaded'; resolve(); };
      const failed = () => {
        cleanup(); if (created) el.remove();
        reject(new Error(`Unable to load ${path}`));
      };
      const timer = W.setTimeout(failed, 12000);
      el.addEventListener('load', loaded, { once: true });
      el.addEventListener('error', failed, { once: true });
      if (created) {
        if (css) { el.rel = 'stylesheet'; el.href = key; }
        else { el.src = key; el.async = false; el.dataset.zzxTickerLoader = '1'; }
        D.head.appendChild(el);
      }
    });
    assets.set(key, promise);
    promise.catch(() => { if (assets.get(key) === promise) assets.delete(key); });
    return promise;
  }

  function boot() {
    const mount = D.getElementById('ticker-container');
    if (!mount) return Promise.resolve();
    if (mounts.has(mount)) return mounts.get(mount);
    const pending = (async () => {
      mount.dataset.tickerMountState = 'loading';
      await asset(CSS, true);
      if (!mount.querySelector('[data-hud-root]')) {
        const controller = new AbortController();
        const timer = W.setTimeout(() => controller.abort(), 12000);
        let html;
        try {
          const res = await fetch(HTML, { cache: 'no-store', signal: controller.signal });
          if (!res.ok) throw new Error(`${HTML} HTTP ${res.status}`);
          html = await res.text();
        } finally { W.clearTimeout(timer); }
        // Validate before replacing any existing content.
        const template = D.createElement('template');
        template.innerHTML = html;
        if (!template.content.querySelector('[data-hud-root]')) {
          throw new Error('Ticker response does not contain the HUD shell');
        }
        if (!mount.isConnected) throw new Error('Ticker container was removed');
        mount.replaceChildren(template.content.cloneNode(true));
      }
      await asset(LOADER);
      if (!mount.isConnected) throw new Error('Ticker container was removed');
      await W.ZZXWidgetsCore?.boot?.();
      mount.dataset.tickerMountState = 'loaded';
    })();
    mounts.set(mount, pending);
    pending.catch(error => {
      mounts.delete(mount);
      mount.dataset.tickerMountState = 'error';
      console.error('Error loading Bitcoin HUD:', error);
      mount.dispatchEvent(new CustomEvent('zzx:ticker-mount-error', { detail: { message: String(error.message || error) } }));
    });
    return pending;
  }
  W.ZZXTickerMount = boot;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
  W.addEventListener('zzx:partials-ready', boot);
  W.addEventListener('zzx:partials:ready', boot);
})();
