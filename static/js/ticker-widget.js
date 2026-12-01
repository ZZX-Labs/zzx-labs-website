/* /static/js/ticker-widget.js — standalone legacy ticker compatibility v3.
 * The canonical manifest HUD always owns its ticker, even while loading or
 * recovering. This file never mounts a canonical widget or loads its core.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const ID = 'bitcoin-ticker';
  const HTML = '/bitcoin/ticker/ticker.html', JS = '/bitcoin/ticker/ticker.js';
  const TIMEOUT = 12000, RETRIES = [1500, 3000, 6000, 12000];
  const SLOT = '.btc-slot[data-widget="bitcoin-ticker"], [data-widget-slot="bitcoin-ticker"], [data-widget-id="bitcoin-ticker"], [data-w="bitcoin-ticker"]';
  const ROOT = '[data-widget-root], .zzx-widget';
  const HUD = '[data-hud-root], .btc-rail';
  const warn = (...args) => console.warn('[Ticker legacy]', ...args);
  if (typeof W.ZZXLegacyTickerWidget?.start === 'function') {
    W.ZZXLegacyTickerWidget.start().catch(warn); return;
  }
  const owner = D.currentScript, source = owner?.src;
  const nonce = owner?.nonce || D.querySelector('script[nonce]')?.nonce;
  const clean = value => typeof value === 'string' ? value.trim() : '';
  function prefix() {
    for (const value of [W.ZZX?.PREFIX, D.documentElement?.getAttribute('data-zzx-prefix')]) {
      const p = clean(value);
      if (!p || ['.', './', '/'].includes(p)) continue;
      if (/^\/\//.test(p) || /[:?#\\%]/.test(p) || p.split('/').some(x => x === '.' || x === '..') || !/^\/?[\w./~-]+\/?$/.test(p)) throw Error('Invalid ticker site prefix');
      return '/' + p.replace(/^\/+|\/+$/g, '');
    }
    if (source) {
      const u = new URL(source, W.location.href), suffix = '/static/js/ticker-widget.js';
      if (u.origin === W.location.origin && u.pathname.endsWith(suffix)) return u.pathname.slice(0, -suffix.length);
    }
    return '';
  }
  function target(path) {
    const p = prefix(); W.ZZX ||= {}; W.ZZX.PREFIX = p;
    const u = new URL(p + path, W.location.href);
    const v = clean(D.querySelector('meta[name="asset-version"]')?.content);
    if (v && !u.searchParams.has('v')) u.searchParams.set('v', v);
    return u.href;
  }
  function identity(value) {
    try { const u = new URL(value, W.location.href); u.hash = ''; u.searchParams.delete('v'); u.searchParams.sort(); return u.href; }
    catch (_) { return ''; }
  }
  function findSlot() {
    // Never mistake a canonical wrapper or a nested widget for a mount slot.
    const slots = [...D.querySelectorAll(SLOT)].filter(el => !el.matches(ROOT) && !el.parentElement?.closest(ROOT + ', ' + SLOT));
    return slots.find(el => el.closest(HUD)) || slots.find(el => el.matches('.btc-slot[data-widget]')) || slots.find(el => el.hasAttribute('data-widget-slot')) || slots[0] || null;
  }
  const getMount = slot => slot?.querySelector('[data-ticker-mount]') || slot;
  function canonicalExpected(slot) {
    return !!(slot?.closest(HUD) || slot?.querySelector('[data-widget-root="bitcoin-ticker"], .zzx-widget[data-widget-id="bitcoin-ticker"]') ||
      W.ZZXWidgetsCore || W.ZZXTickerLoader || W.ZZXTickerShim || W.__ZZX_TICKER_LOADER_BOOTED ||
      D.querySelector('script[data-zzx-ticker-loader], script[src*="/static/js/modules/ticker-loader.js"], script[src*="/widgets/_core/widget-core.js"], script[src*="/widgets/core/widget-core.js"], script[src*="/__partials/bitcoin-ticker-widget.js"]'));
  }
  function eligible(slot) {
    return !!(slot?.isConnected && !slot.hidden && slot.dataset.widgetEnabled !== '0' && slot.dataset.tickerVisible !== 'false');
  }
  // A timeout does not prove a download failed. Keep its listeners alive so
  // late execution can be adopted rather than executing a second copy.
  const scriptJobs = new WeakMap();
  function watchScript(node) {
    if (scriptJobs.has(node)) return scriptJobs.get(node);
    const job = new Promise((resolve, reject) => {
      function finish(ok) {
        node.removeEventListener('load', loaded); node.removeEventListener('error', failed);
        node.dataset.tickerCoreLoaded = ok ? '1' : '0'; node.dataset.tickerCoreFailed = ok ? '0' : '1';
        if (ok) resolve(node); else reject(Error('ticker.js failed to load'));
      }
      const loaded = () => finish(true), failed = () => finish(false);
      node.addEventListener('load', loaded, {once:true}); node.addEventListener('error', failed, {once:true});
      if (node.dataset.tickerCoreLoaded === '1' || node.dataset.zzxLoaded === '1') loaded();
    });
    scriptJobs.set(node, job); job.catch(() => {}); return job;
  }
  function deadline(job) {
    return new Promise((resolve,reject) => {
      const timer = W.setTimeout(() => reject(Error('ticker.js still pending')), TIMEOUT);
      job.then(value => {W.clearTimeout(timer); resolve(value);}, error => {W.clearTimeout(timer); reject(error);});
    });
  }
  function ensureTickerCore() {
    const src = target(JS);
    const matches = [...D.querySelectorAll('script[src]')].filter(el => identity(el.src) === identity(src));
    const failed = node => node.dataset.tickerCoreFailed === '1' || node.dataset.zzxFailed === '1';
    let node = matches.find(n => !failed(n) && (n.dataset.tickerCoreLoaded === '1' || n.dataset.zzxLoaded === '1')) || matches.find(n => !failed(n));
    if (node) return deadline(watchScript(node));
    matches.filter(failed).forEach(n => n.remove());
    node = D.createElement('script'); node.src = src; node.async = false; node.dataset.tickerCore = '1';
    if (nonce) node.nonce = nonce;
    const job = watchScript(node);
    (D.head || D.documentElement).appendChild(node);
    return deadline(job);
  }
  async function fetchFragment(state) {
    const src = target(HTML), abort = new AbortController(); state.abort = abort;
    const timer = W.setTimeout(() => abort.abort(), TIMEOUT);
    try {
      const response = await W.fetch(src,{cache:'default',credentials:'same-origin',signal:abort.signal});
      if (!response.ok) throw Error('ticker.html HTTP ' + response.status);
      if (response.url && new URL(response.url).origin !== W.location.origin) throw Error('Unexpected ticker.html origin');
      const text = await response.text();
      if (/<!doctype\s+html|<(?:html|head|body)(?:\s|>)/i.test(text)) throw Error('Expected ticker fragment, not a full HTML page');
      const tpl = D.createElement('template'); tpl.innerHTML = text;
      if (!tpl.content.querySelector('*') || tpl.content.querySelector('html, body, [data-hud-root]')) throw Error('Invalid legacy ticker fragment');
      // Legacy controller is loaded separately; do not duplicate embedded scripts.
      tpl.content.querySelectorAll('script').forEach(n => n.remove());
      if (!tpl.content.querySelector('*')) throw Error('Empty legacy ticker fragment');
      return tpl.content;
    } finally { W.clearTimeout(timer); if (state.abort === abort) state.abort = null; }
  }
  let current = null, observer = null, queued = false;
  function clearRetry(s) { if (s.timer !== null) W.clearTimeout(s.timer); s.timer = null; }
  function relinquish(s) {
    if (!s) return;
    clearRetry(s); s.abort?.abort();
    s.slot.dataset.tickerLoading = '0';
    // Only discard nodes created by this loader, never canonical/host markup.
    if (s.owned?.parentElement === s.mount && !s.owned.closest(ROOT)) s.owned.remove();
    if (current === s) current = null;
  }
  function valid(s) { return current === s && s.slot === findSlot() && getMount(s.slot) === s.mount && eligible(s.slot) && !canonicalExpected(s.slot); }
  function ensureOwned(s) {
    if (!s.owned) {
      s.owned = D.createElement('div'); s.owned.dataset.tickerLegacyRoot = '1';
      s.owned.style.width = '100%'; s.owned.style.minWidth = '0';
      s.mount.appendChild(s.owned);
    }
    return s.owned;
  }
  function showFailure(s, error) {
    if (!valid(s) || (s.owned && s.fragmentReady)) return;
    if (!s.owned && s.mount.childElementCount) return;
    ensureOwned(s);
    const card = D.createElement('div'); card.className = 'btc-card';
    for (const [cls, value] of [['btc-card__title','[BTC]'],['btc-card__value','$—'],['btc-card__sub btc-card__error',String(error.message || error)]]) {
      const el = D.createElement('div'); el.className = cls; el.textContent = value; card.appendChild(el);
    }
    s.owned.replaceChildren(card);
  }
  function retry(s) {
    if (!valid(s) || s.timer !== null || s.attempts >= RETRIES.length) return;
    s.timer = W.setTimeout(() => { s.timer = null; if (valid(s)) mount(s).catch(warn); }, RETRIES[s.attempts++]);
  }
  function mount(s) {
    if (s.pending) return s.pending;
    if (!valid(s) || s.ready) return Promise.resolve(s.ready);
    clearRetry(s);
    const work = (async () => {
      s.slot.dataset.tickerLoading = '1'; s.slot.dataset.tickerLoadFailed = '0';
      try {
        if (!s.fragmentReady) {
          const fragment = await fetchFragment(s);
          if (!valid(s)) return false;
          // Preserve pre-existing host content, including markup inserted during fetch.
          if (!s.owned && (s.mount.childElementCount || s.mount.textContent.trim())) return false;
          ensureOwned(s);
          s.owned.replaceChildren(fragment); s.fragmentReady = true;
        }
        if (!valid(s)) return false;
        await ensureTickerCore();
        if (!valid(s)) return false;
        s.ready = true; s.attempts = 0; s.slot.dataset.tickerLoaded = '1'; s.slot.dataset.tickerLoadFailed = '0';
        // Asset readiness, not proof of legacy controller initialization. A
        // remount-aware ticker.js may subscribe to this event to bind its UI.
        W.dispatchEvent(new CustomEvent('zzx:legacy-ticker:ready',{detail:{id:ID,slot:s.slot,root:s.owned}}));
        return true;
      } catch (error) {
        if (!valid(s)) return false;
        s.slot.dataset.tickerLoaded = '0'; s.slot.dataset.tickerLoadFailed = '1';
        warn(error); showFailure(s,error); retry(s); return false;
      } finally { if (current === s) s.slot.dataset.tickerLoading = '0'; }
    })();
    s.pending = work; work.then(()=>{if(s.pending===work)s.pending=null;},()=>{if(s.pending===work)s.pending=null;}); return work;
  }
  function reconcile(manual = false) {
    const slot = findSlot(), host = getMount(slot);
    if (current && (current.slot !== slot || current.mount !== host || canonicalExpected(slot))) relinquish(current);
    if (!slot) return Promise.resolve(false);
    if (canonicalExpected(slot)) { slot.dataset.tickerLegacySuppressed = '1'; return Promise.resolve(false); }
    delete slot.dataset.tickerLegacySuppressed;
    if (!eligible(slot) || !host) {
      if (current) { clearRetry(current); current.suspended = true; }
      return Promise.resolve(false);
    }
    if (current?.owned && current.owned.parentElement !== host) { relinquish(current); }
    if (!current) {
      if (host.childElementCount || host.textContent.trim()) return Promise.resolve(false);
      current = {slot,mount:host,owned:null,fragmentReady:false,ready:false,pending:null,timer:null,attempts:0,abort:null};
      slot.dataset.tickerLoaded = '0';
      return mount(current);
    }
    if (current.suspended) {
      current.suspended = false;
      if (!current.ready) {
        if (current.pending) { const s = current; return s.pending.then(ok => ok || (valid(s) ? mount(s) : false)); }
        return mount(current);
      }
    }
    if (current.ready || current.pending) return current.pending || Promise.resolve(true);
    if (manual) { current.attempts = 0; return mount(current); }
    return Promise.resolve(false); // observer activity cannot bypass backoff
  }
  function queue() {
    if (queued) return; queued = true;
    W.setTimeout(()=>{queued=false;reconcile().catch(warn);},0);
  }
  function start() {
    if (!observer && typeof MutationObserver === 'function' && D.documentElement) {
      observer = new MutationObserver(queue);
      observer.observe(D.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-widget-enabled','data-ticker-visible','data-widget-root','data-widget','data-widget-id','data-widget-slot','data-w','src']});
    }
    return reconcile(true);
  }
  W.ZZXLegacyTickerWidget = Object.freeze({__version:3,start,reconcile:()=>reconcile()});
  W.__ZZX_LEGACY_TICKER_WIDGET_BOOTED = true;
  const run = () => start().catch(warn);
  for (const event of ['zzx:partials-ready','zzx:partials:ready','zzx:ticker:ready','zzx:widgets:ready']) W.addEventListener(event,queue);
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded',run,{once:true}); else run();
})();
