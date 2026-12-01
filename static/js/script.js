/* /static/js/script.js — ZZX sitewide coordinator, pass 06.
 * Frame loader owns header/navigation/footer/runtime and legacy HUD fallback.
 * This controller owns generic includes, module sequencing and enhancement.
 */
(function () {
  'use strict';
  const W = window, D = document, Z = W.ZZXSite = W.ZZXSite || {};
  if (Z.ready) return;
  const owner = D.currentScript;
  const base = owner?.src ? new URL('./', owner.src) : new URL('static/js/', W.ZZX_BASE || D.baseURI);
  const root = new URL('../../', base), prefix = root.pathname.replace(/\/$/, '');
  W.ZZX_BASE = W.ZZX_BASE || root.href;
  const states = new WeakMap(), htmlCache = new Map(), scripts = new Map(), observed = new WeakSet();
  const frameIDs = new Set(['zzx-header', 'zzx-footer', 'zzx-runtime', 'ticker-container', 'btc-ticker']);
  const status = Z.status = {frame: 'pending', includes: 'pending', theme: 'pending', ticker: 'pending'};
  const version = () => D.querySelector('meta[name="asset-version"]')?.content.trim();
  function emit(name, detail) { W.dispatchEvent(new CustomEvent(name, {detail})); }
  function siteURL(source) {
    let value = String(source || '').trim();
    if (!value) throw Error('Empty include URL');
    if (prefix && value.startsWith('/') && !value.startsWith('//') && value !== prefix && !value.startsWith(prefix + '/')) value = prefix + value;
    return new URL(value, root);
  }
  function versioned(url) {
    const request = new URL(url);
    if (version() && !request.searchParams.has('v')) request.searchParams.set('v', version());
    return request;
  }
  function local(url) { return url.origin === root.origin && url.pathname.startsWith(root.pathname) && /^https?:$/.test(url.protocol); }
  async function fetchFragment(url) {
    const controller = new AbortController(), timer = W.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(versioned(url), {cache: 'no-cache', signal: controller.signal, credentials: 'same-origin'});
      if (!response.ok) throw Error('Include failed: ' + url.pathname + ' (' + response.status + ')');
      if (response.url && !local(new URL(response.url))) throw Error('Include redirected outside site');
      const html = await response.text();
      if (/<(?:!doctype\s+html|html|head|body)(?:\s|>)/i.test(html.replace(/<!--[\s\S]*?-->/g, ''))) throw Error('Expected HTML fragment: ' + url.pathname);
      return html;
    } finally { W.clearTimeout(timer); }
  }
  function cachedFragment(url) {
    const key = versioned(url).href;
    if (!htmlCache.has(key)) {
      const job = fetchFragment(url);
      htmlCache.set(key, job);
      job.catch(() => { if (htmlCache.get(key) === job) htmlCache.delete(key); });
    }
    return htmlCache.get(key);
  }
  function rewriteURLs(scope) {
    scope.querySelectorAll('[href^="/"],[src^="/"],[action^="/"],[poster^="/"]').forEach(el => {
      for (const attr of ['href', 'src', 'action', 'poster']) {
        const value = el.getAttribute(attr);
        if (value?.startsWith('/') && !value.startsWith('//')) el.setAttribute(attr, siteURL(value).href);
      }
    });
  }
  function frameOwned(host) { return frameIDs.has(host.id); }
  function retryNotice(host, chain, state) {
    // Preserve valid existing or partially rendered content. Only replace a
    // placeholder, never a live component or a successfully loaded parent.
    if (state.rendered || (host.textContent.trim() && !host.querySelector('noscript,[data-zzx-include-error]'))) return;
    const p = D.createElement('p'), b = D.createElement('button');
    p.dataset.zzxIncludeError = '1'; p.setAttribute('role', 'status');
    p.textContent = 'This section could not load. ';
    b.type = 'button'; b.className = 'btn'; b.textContent = 'Retry';
    b.addEventListener('click', async () => { if (await mountInclude(host, chain)) await loadIncludes(); });
    p.append(b); host.replaceChildren(p);
  }
  function mountInclude(host, chain = []) {
    const source = host.getAttribute('data-include');
    if (!source || frameOwned(host)) return Promise.resolve(true);
    let url;
    try { url = siteURL(source); url.hash = ''; } catch (_) { host.dataset.includeState = 'error'; return Promise.resolve(false); }
    if (!local(url) || chain.includes(url.href) || chain.length >= 8) {
      host.dataset.includeState = 'error';
      console.warn('[ZZX include] Invalid or circular include:', source);
      return Promise.resolve(false);
    }
    let state = states.get(host);
    if (!state) { state = {url: null, rendered: false, ready: false, job: null}; states.set(host, state); }
    if (state.job) {
      if (state.url === url.href) return state.job;
      return state.job.then(() => mountInclude(host, chain));
    }
    if (state.url !== url.href) { state.url = url.href; state.rendered = false; state.ready = false; }
    if (state.ready) return Promise.resolve(true);
    const pending = Promise.resolve().then(async () => {
      host.dataset.includeState = 'loading'; host.setAttribute('aria-busy', 'true');
      try {
        if (!state.rendered) {
          const template = D.createElement('template');
          template.innerHTML = await cachedFragment(url);
          if (!host.isConnected || host.getAttribute('data-include') !== source) return false;
          rewriteURLs(template.content);
          host.replaceChildren(template.content);
          state.rendered = true;
        }
        const children = await loadIncludes(host, chain.concat(url.href));
        if (!host.isConnected || host.getAttribute('data-include') !== source) return false;
        if (children.some(ok => !ok)) throw Error('Nested include failed: ' + source);
        state.ready = true; host.dataset.includeState = 'ready';
        emit('zzx:include:ready', {host, url: url.href});
        return true;
      } catch (error) {
        host.dataset.includeState = 'error'; console.warn('[ZZX include]', error);
        retryNotice(host, chain, state);
        return false;
      } finally {
        host.removeAttribute('aria-busy');
        if (host.dataset.includeState === 'loading') host.dataset.includeState = 'idle';
      }
    });
    state.job = pending;
    pending.then(() => { if (state.job === pending) state.job = null; }, () => { if (state.job === pending) state.job = null; });
    return pending;
  }
  function loadIncludes(scope = D, chain = []) {
    const hosts = [...scope.querySelectorAll('[data-include]')].filter(el => {
      if (frameOwned(el)) return false;
      const parent = el.parentElement?.closest('[data-include]');
      return !parent || parent === scope || frameOwned(parent);
    });
    return Promise.all(hosts.map(el => mountInclude(el, chain))).then(results => {
      if (scope === D) status.includes = results.every(Boolean) ? 'ready' : 'degraded';
      return results;
    });
  }
  function initNav(scope = D) { return W.ZZXNav?.init(scope); }
  function scriptKey(url) { return url.origin + url.pathname; }
  // Direct entry fallback only. Normal pages use the shared Pass 03/05 asset registry.
  function directScript(url, options) {
    return new Promise(resolve => {
      let el = [...D.scripts].find(s => s.src && scriptKey(new URL(s.src)) === scriptKey(url));
      if (el?.dataset.zzxFailed === '1') { el.remove(); el = null; }
      if (el?.dataset.zzxLoaded === '1') { resolve(true); return; }
      const existing = !!el;
      el = el || D.createElement('script');
      let done = false, timer;
      function finish(ok, confirmedFailure = false) {
        if (done) return; done = true; W.clearTimeout(timer);
        el.removeEventListener('load', loaded); el.removeEventListener('error', failed);
        if (ok) { el.dataset.zzxLoaded = '1'; el.dataset.zzxFailed = '0'; }
        else if (confirmedFailure) el.dataset.zzxFailed = '1';
        resolve(ok);
      }
      function loaded() { finish(true); } function failed() { finish(false, true); }
      el.addEventListener('load', loaded, {once:true}); el.addEventListener('error', failed, {once:true});
      timer = W.setTimeout(() => finish(false), 15000);
      if (!existing) {
        try {
          for (const [k,v] of Object.entries(options)) if (/^(?:type|integrity|crossorigin|referrerpolicy|data-[\w-]+)$/i.test(k) && v != null && v !== false) el.setAttribute(k, String(v));
          const nonce = owner?.nonce || D.querySelector('meta[name="csp-nonce"]')?.content;
          if (nonce) el.nonce = nonce;
          el.async = false; el.src = versioned(url).href; (D.head || D.documentElement).append(el);
        } catch (_) { failed(); }
      }
    });
  }
  function loadScript(path, options = {}) {
    const url = new URL(path, base), key = scriptKey(url);
    if (scripts.has(key)) return scripts.get(key);
    const job = Promise.resolve().then(async () => {
      if (W.ZZXAssets?.loadScript) return !!(await W.ZZXAssets.loadScript(url, options));
      return directScript(url, options);
    }).catch(error => { console.warn('[ZZX script]', error); return false; });
    scripts.set(key, job);
    job.then(ok => { if (!ok && scripts.get(key) === job) scripts.delete(key); });
    return job;
  }
  let mediaPending = null, themePending = null, controlsPending = null;
  function ensureTheme() {
    if (!themePending) {
      status.theme = 'loading';
      themePending = Promise.resolve().then(async () => {
        const ok = !!W.ZZXTheme?.applyTheme || await loadScript('theme.js');
        const available = ok && !!W.ZZXTheme;
        status.theme = available ? (W.ZZXTheme.applyTheme ? 'ready' : 'legacy') : 'error'; return available;
      }).catch(() => { status.theme = 'error'; return false; });
      themePending.then(ok => { if (!ok) themePending = null; });
    }
    return themePending;
  }
  function ensureThemeControls() {
    const el = D.querySelector('[data-zzx-theme-controls]');
    if (!el || el.dataset.ztcBound || controlsPending) return;
    controlsPending = ensureTheme().then(ok => {
      if (!ok || !W.ZZXTheme?.listThemes || !W.ZZXTheme?.applyTheme) return false;
      if (el.dataset.ztcBound) return true;
      return loadScript('modules/theme-controls.js');
    });
    controlsPending.then(ok => { if (!ok) controlsPending = null; });
  }
  const observer = 'IntersectionObserver' in W ? new IntersectionObserver(entries => {
    // Reveal once, never hide page content during scrolling or layout changes.
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in-view'); observer.unobserve(e.target); } });
  }) : null;
  function autoInit() {
    if (!D.body) return;
    try { initNav(D); } catch (error) { console.warn('[ZZX nav]', error); }
    D.querySelectorAll('.scroll-animation').forEach(el => {
      if (observed.has(el)) return; observed.add(el); el.classList.add('in-view'); observer?.observe(el);
    });
    ensureThemeControls();
    if (D.querySelector('[data-mp]') && !W.MusicPlayer?.mount && !mediaPending) {
      mediaPending = loadScript('modules/music-player/index.js', {type:'module'});
      mediaPending.then(ok => { if (!ok) mediaPending = null; });
    }
  }
  // Reserve canonical ownership before the frame loader starts; release on
  // reported load failure, not merely because frame readiness is delayed.
  let tickerJob = null;
  function startTicker() {
    if (tickerJob) return tickerJob;
    if (!D.getElementById('ticker-container')) { status.ticker = 'no-mount'; Z.tickerRequested = false; return Promise.resolve(false); }
    if (W.__ZZX_TICKER_LOADED) { status.ticker = 'legacy-active'; Z.tickerRequested = false; return Promise.resolve(false); }
    Z.tickerRequested = true; status.ticker = 'loading';
    tickerJob = Promise.resolve().then(async () => {
      const ok = !!W.__ZZX_TICKER_LOADER_BOOTED || await loadScript('modules/ticker-loader.js');
      Z.tickerLoadResult = ok; Z.tickerRequested = ok; status.ticker = ok ? 'loaded' : 'error';
      return ok;
    });
    return tickerJob;
  }
  let frameSeen = false;
  function onFrame(event) {
    frameSeen = true;
    const detail = event?.detail || W.ZZXPartials?.frameDetail;
    const frame = detail?.frame;
    status.frame = frame && (!frame.header || !frame.nav || !frame.footer) ? 'degraded' : 'ready';
    startTicker(); autoInit(); loadIncludes();
  }
  function waitForFrame() {
    if (frameSeen || W.__zzx_frame_ready || W.__zzx_partials_ready) return Promise.resolve(true);
    return new Promise(resolve => {
      let timer;
      const events = ['zzx:frame:ready','zzx:frame-ready','zzx:partials:ready','zzx:partials-ready'];
      function finish(ok) { W.clearTimeout(timer); events.forEach(name => W.removeEventListener(name, ready)); resolve(ok); }
      function ready() { finish(true); }
      events.forEach(name => W.addEventListener(name, ready));
      timer = W.setTimeout(() => finish(false), 20000);
    });
  }
  Z.initNav = initNav; Z.autoInit = autoInit; Z.loadIncludes = loadIncludes; Z.mountInclude = mountInclude;
  // Both historic event spellings supported. Duplicate notifications cannot
  // duplicate script jobs or mounted includes.
  for (const name of ['zzx:frame:ready','zzx:frame-ready','zzx:partials:ready','zzx:partials-ready']) W.addEventListener(name, onFrame);
  W.addEventListener('zzx:include:ready', autoInit);
  Z.ready = Promise.resolve().then(async () => {
    if (D.readyState === 'loading') await new Promise(resolve => D.addEventListener('DOMContentLoaded', resolve, {once:true}));
    if (!tickerJob) Z.tickerRequested = !!D.getElementById('ticker-container');
    const frame = waitForFrame();
    const includes = loadIncludes().then(results => { status.includes = results.every(Boolean) ? 'ready' : 'degraded'; return results; });
    const theme = ensureTheme();
    if (W.__zzx_frame_ready || W.__zzx_partials_ready) onFrame();
    const loader = !!W.ZZXPartials?.boot || await loadScript('modules/partials-loader.js');
    const frameOK = (loader || frameSeen) && await frame;
    if (frameOK && !frameSeen) onFrame();
    if (!frameOK && !frameSeen) {
      status.frame = loader ? 'timeout' : 'error';
      // Keep the reservation for a late frame event if the loader exists.
      if (!loader) { Z.tickerRequested = false; Z.tickerLoadResult = false; }
      console.warn('[ZZX] Frame readiness not confirmed; existing DOM preserved.');
    }
    Z.bootResults = await Promise.allSettled([Promise.resolve(frameOK), includes, theme, tickerJob || Promise.resolve(false)]);
    autoInit(); emit('zzx:site:ready', {status, results: Z.bootResults}); return Z;
  });
  Z.ready.catch(error => { console.warn('[ZZX initialization]', error); emit('zzx:bootstrap:error', {stage:'sitewide', message:String(error.message || error)}); });
})();
