/* /bitcoin/ticker/ticker.js — standalone legacy ticker, v2.
 * One same-origin ZZX BPI request at a time. No canonical HUD ownership,
 * remote exchange polling, duplicate intervals, or fictional zero prices.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const script = D.currentScript;
  const markLoaded = () => { if (script) { script.dataset.tickerCoreLoaded = '1'; script.dataset.tickerCoreFailed = '0'; } };
  if (W.ZZXStandaloneTicker?.__version >= 2) { markLoaded(); W.ZZXStandaloneTicker.reconcile(); return; }
  const INTERVAL = 5000, TIMEOUT = 12000, MAX_DELAY = 60000;
  const SELECTOR = '.ticker-shell[data-zzx-legacy-ticker], .ticker-shell';
  const CANONICAL = '[data-hud-root], .btc-rail, [data-widget-root], .zzx-widget';
  const values = [['btc', 'btc-value', 1, 2], ['mbtc', 'mbtc-value', 1e-3, 2], ['ubtc', 'ubtc-value', 1e-6, 4], ['sat', 'sats-value', 1e-8, 6]];
  const pageURL = new URL(W.location.href);
  const source = script?.src ? new URL(script.src, pageURL) : null;
  const nonce = script?.nonce;
  const pathSuffix = '/bitcoin/ticker/ticker.js';
  let prefix = '';
  if (source?.origin === pageURL.origin && source.pathname.endsWith(pathSuffix)) {
    prefix = source.pathname.slice(0, -pathSuffix.length);
  } else {
    const raw = String(W.ZZX?.PREFIX || D.documentElement?.getAttribute('data-zzx-prefix') || '').trim();
    if (raw && !['.', './', '/'].includes(raw)) {
      if (!/^\/?[\w./~-]+\/?$/.test(raw) || raw.startsWith('//') || raw.split('/').some(s => s === '.' || s === '..')) {
        console.error('[Legacy ticker] Invalid site prefix'); return;
      }
      prefix = '/' + raw.replace(/^\/+|\/+$/g, '');
    } else if (/\/bitcoin\/ticker\/(?:index\.html)?$/.test(pageURL.pathname)) {
      prefix = pageURL.pathname.replace(/\/bitcoin\/ticker\/(?:index\.html)?$/, '');
    }
  }
  const endpoint = new URL(prefix + '/bitcoin/bpi/api/latest.json', pageURL).href;
  function asset(path) {
    const u = new URL(prefix + path, pageURL);
    const version = D.querySelector('meta[name="asset-version"]')?.content?.trim();
    if (version) u.searchParams.set('v', version);
    return u;
  }
  function identity(url) {
    try { const u = new URL(url, pageURL); return u.origin + u.pathname; } catch (_) { return ''; }
  }
  function ensureStyles() {
    const links = [...D.querySelectorAll('link[rel="stylesheet"][href]')];
    const master = identity(asset('/static/styles.css'));
    for (const path of ['/static/fonts/fonts.css', '/bitcoin/ticker/ticker.css']) {
      const url = asset(path), id = identity(url);
      if (links.some(l => !l.disabled && l.dataset.zzxFailed !== '1' && (identity(l.href) === id || (path.endsWith('/fonts.css') && identity(l.href) === master)))) continue;
      for (const link of links) if (identity(link.href) === id && link.dataset.zzxFailed === '1') link.remove();
      const link = D.createElement('link'); link.rel = 'stylesheet'; link.href = url.href;
      if (nonce) link.nonce = nonce;
      link.addEventListener('error', () => { link.dataset.zzxFailed = '1'; }, {once:true});
      (D.head || D.documentElement).appendChild(link);
    }
  }
  function roots() {
    return [...D.querySelectorAll(SELECTOR)].filter(root => !root.closest(CANONICAL) && values.every(([key,id]) => root.querySelector(`[data-ticker-value="${key}"], [id="${id}"]`)));
  }
  function eligible(root) {
    if (!root.isConnected || root.closest('[hidden], [data-widget-enabled="0"], [data-ticker-visible="false"]')) return false;
    return root.getClientRects().length > 0;
  }
  let timer = null, inflight = null, aborter = null, last = null, failed = false, failures = 0, nextDue = 0, suspended = false, queued = false;
  const clearTimer = () => { if (timer !== null) W.clearTimeout(timer); timer = null; };
  const active = () => !suspended && !D.hidden && roots().some(eligible);
  function setText(node, text) { if (node && node.textContent !== text) node.textContent = text; }
  // Accept explicit USD fields; generic price/amount requires USD currency metadata.
  // Do not guess the currency of a bare number or take the first exchange quote.
  function numeric(value) {
    if (typeof value === 'string') {
      const s = value.trim();
      if (!/^(?:\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/.test(s)) return null;
      value = Number(s.replace(/,/g, ''));
    }
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1e15 ? value : null;
  }
  function parsePrice(payload) {
    const nodes = [payload, payload?.data, payload?.result, payload?.quote].filter(x => x && typeof x === 'object' && !Array.isArray(x));
    for (const x of nodes) {
      const usd = x.USD ?? x.usd;
      const currency = String(x.currency ?? x.quote_currency ?? x.quoteCurrency ?? '').toUpperCase();
      const candidates = [x.price_usd, x.priceUSD, x.btc_usd, x.btcUSD, x.usd_price, x.bpi?.USD?.rate_float, x.bpi?.USD?.rate, x.prices?.USD?.price, x.prices?.USD, x.rates?.USD, x.price?.USD, x.price?.usd, usd?.price, usd?.rate, usd?.rate_float, usd];
      if (currency === 'USD') candidates.push(x.price, x.amount, x.rate, x.value);
      for (const candidate of candidates) { const n = numeric(candidate); if (n !== null) return n; }
    }
    throw new Error('BPI response has no valid explicit USD quote');
  }
  function render() {
    for (const root of roots()) {
      if (last) for (const [key,id,factor,decimals] of values) {
        setText(root.querySelector(`[data-ticker-value="${key}"], [id="${id}"]`), (last.price * factor).toFixed(decimals));
      }
      const status = root.querySelector('[data-ticker-status]');
      const state = failed ? (last ? 'stale' : 'error') : (last ? 'ready' : 'loading');
      if (status && status.dataset.status !== state) status.dataset.status = state;
      setText(status, failed ? (last ? 'ZZX BPI unavailable · last received quote' : 'ZZX BPI unavailable') : (last ? 'ZZX BPI · quote received' : 'Awaiting ZZX BPI'));
      const time = root.querySelector('[data-ticker-received]');
      if (time && last) {
        const iso = new Date(last.received).toISOString();
        if (time.dateTime !== iso) time.dateTime = iso;
        setText(time, new Date(last.received).toLocaleTimeString());
        if (time.hidden) time.hidden = false;
        time.title = 'Local retrieval time, not the source quote timestamp';
      }
    }
  }
  function schedule() {
    clearTimer();
    if (!active() || inflight) return;
    timer = W.setTimeout(() => { timer = null; updateTicker(); }, Math.max(0, nextDue - Date.now()));
  }
  function updateTicker() {
    if (inflight) return inflight;
    if (!active()) return Promise.resolve(false);
    clearTimer();
    const controller = new AbortController(); aborter = controller;
    const deadline = W.setTimeout(() => controller.abort(), TIMEOUT);
    const job = (async () => {
      try {
        const response = await W.fetch(endpoint, {cache:'no-store', credentials:'same-origin', signal:controller.signal});
        if (!response.ok) throw Error('BPI HTTP ' + response.status);
        if (response.url && new URL(response.url).origin !== pageURL.origin) throw Error('Unexpected BPI origin');
        const price = parsePrice(await response.json());
        if (controller.signal.aborted || !active()) return false;
        last = {price, received:Date.now()}; failures = 0; failed = false;
        return true;
      } catch (error) {
        if (!active()) return false;
        failed = true; failures++;
        console.warn('[Legacy ticker] Price request failed:', error.message || error);
        return false;
      } finally {
        W.clearTimeout(deadline);
        if (aborter === controller) aborter = null;
        nextDue = Date.now() + Math.min(MAX_DELAY, INTERVAL * 2 ** Math.min(failures, 4));
        render();
      }
    })();
    inflight = job;
    const done = () => { if (inflight === job) { inflight = null; schedule(); } };
    job.then(done, done);
    return job;
  }
  function reconcile() {
    if (!roots().length) { clearTimer(); aborter?.abort(); return; }
    ensureStyles(); render();
    if (!active()) { clearTimer(); aborter?.abort(); return; }
    if (!inflight && (!last && failures === 0 || Date.now() >= nextDue)) updateTicker();
    else schedule();
  }
  function queue() {
    if (queued) return;
    queued = true; W.setTimeout(() => { queued = false; reconcile(); }, 0);
  }
  D.addEventListener('click', event => {
    const button = event.target?.closest?.('[data-ticker-refresh]');
    if (button && !button.disabled && roots().some(root => root.contains(button) && eligible(root))) updateTicker();
  });
  D.addEventListener('visibilitychange', queue);
  W.addEventListener('pagehide', () => { suspended = true; clearTimer(); aborter?.abort(); });
  W.addEventListener('pageshow', () => { suspended = false; queue(); });
  for (const name of ['zzx:legacy-ticker:ready','zzx:partials-ready','zzx:partials:ready']) W.addEventListener(name, queue);
  // Observe relevant roots, not every price-rendered text node on the page.
  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === 'attributes'
      ? !!(record.target.closest?.(SELECTOR) || record.target.querySelector?.(SELECTOR))
      : [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && (node.matches?.(SELECTOR) || node.querySelector?.(SELECTOR))))) queue();
  });
  observer.observe(D.documentElement, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden','data-widget-enabled','data-ticker-visible','style','class']});
  W.ZZXStandaloneTicker = Object.freeze({__version:2, updateTicker, reconcile, read:() => ({price:last?.price ?? null, received:last?.received ?? null, stale:failed, endpoint})});
  if (typeof W.updateTicker !== 'function') W.updateTicker = updateTicker;
  markLoaded();
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded',reconcile,{once:true}); else reconcile();
})();
