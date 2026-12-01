// ZZX sitewide bootstrap. Frame loader owns navigation; this owns includes and modules.
(function () {
  'use strict';
  const W = window, D = document, Z = W.ZZXSite = W.ZZXSite || {};
  if (Z.ready) return;
  const owner = D.currentScript;
  const base = owner?.src ? new URL('./',owner.src) : new URL('/static/js/',location.href);
  const root = new URL('../../',base), prefix = root.pathname.replace(/\/$/,'');
  W.ZZX_BASE = W.ZZX_BASE || root.href;
  const includeJobs = new WeakMap(), includeSources = new WeakMap(), htmlCache = new Map(), observed = new WeakSet();
  function siteURL(source) {
    let value = String(source || '').trim();
    if (prefix && value.startsWith('/') && !value.startsWith('//') && value !== prefix && !value.startsWith(prefix + '/')) value = prefix + value;
    return new URL(value,root);
  }
  async function fetchFragment(url) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(),8000);
    try {
      const request = new URL(url), version = D.querySelector('meta[name="asset-version"]')?.content.trim();
      if (version && !request.searchParams.has('v')) request.searchParams.set('v',version);
      const response = await fetch(request,{cache:'no-cache',signal:controller.signal});
      if (!response.ok) throw Error('Include failed: ' + url.pathname + ' (' + response.status + ')');
      const html = await response.text();
      if (/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(html)) throw Error('Expected fragment: ' + url.pathname);
      return html;
    } finally { clearTimeout(timer); }
  }
  function rewriteURLs(scope) {
    scope.querySelectorAll('[href^="/"],[src^="/"]').forEach(el => {
      for (const attr of ['href','src']) { const value = el.getAttribute(attr); if (value?.startsWith('/') && !value.startsWith('//')) el.setAttribute(attr,siteURL(value).href); }
    });
  }
  function frameOwned(host) { return ['zzx-header','zzx-footer','zzx-runtime'].includes(host.id); }
  function mountInclude(host,chain = []) {
    const source = host.getAttribute('data-include');
    if (!source || frameOwned(host)) return Promise.resolve(true);
    let url; try { url = siteURL(source); } catch (_) { return Promise.resolve(false); }
    if (url.origin !== root.origin || chain.includes(url.href) || chain.length >= 8) { host.dataset.includeState = 'error'; return Promise.resolve(false); }
    if (includeSources.get(host) === url.href) return Promise.resolve(true);
    if (includeJobs.has(host)) return includeJobs.get(host);
    const pending = (async () => {
      host.dataset.includeState = 'loading'; host.setAttribute('aria-busy','true');
      try {
        if (!htmlCache.has(url.href)) { const p = fetchFragment(url); htmlCache.set(url.href,p); p.catch(() => htmlCache.delete(url.href)); }
        const t = D.createElement('template'); t.innerHTML = await htmlCache.get(url.href); rewriteURLs(t.content);
        if (host.getAttribute('data-include') !== source) return false;
        host.replaceChildren(t.content);
        const children = await loadIncludes(host,chain.concat(url.href));
        if (children.some(ok => !ok)) throw Error('Nested include failed: ' + source);
        includeSources.set(host,url.href); host.dataset.includeState = 'ready';
        W.dispatchEvent(new CustomEvent('zzx:include:ready',{detail:{host,url:url.href}}));
        autoInit(); return true;
      } catch (error) {
        host.dataset.includeState = 'error'; console.warn('[ZZX include]',error);
        if (!host.textContent.trim() || host.querySelector('noscript')) {
          const p = D.createElement('p'), b = D.createElement('button'); p.textContent = 'This section could not load. '; b.type = 'button'; b.className = 'btn'; b.textContent = 'Retry'; b.addEventListener('click',() => mountInclude(host,chain)); p.append(b); host.replaceChildren(p);
        }
        return false;
      } finally { host.removeAttribute('aria-busy'); }
    })();
    includeJobs.set(host,pending); pending.finally(() => includeJobs.delete(host)); return pending;
  }
  function loadIncludes(scope = D,chain = []) {
    const hosts = [...scope.querySelectorAll('[data-include]')].filter(el => {
      if (frameOwned(el)) return false;
      const parent = el.parentElement?.closest('[data-include]'); return !parent || parent === scope || frameOwned(parent);
    });
    return Promise.all(hosts.map(el => mountInclude(el,chain)));
  }
  function initNav(scope = D) { W.ZZXNav?.init(scope); }
  const observer = 'IntersectionObserver' in W ? new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle('in-view',e.isIntersecting))) : null;
  const scripts = new Map();
  function loadScript(path,options = {}) {
    const url = new URL(path,base);
    if (scripts.has(url.href)) return scripts.get(url.href);
    const p = Promise.resolve().then(async () => {
      if (W.ZZXAssets?.loadScript) return !!(await W.ZZXAssets.loadScript(url,options));
      // Direct-entry fallback: preserve site navigation if the entry asset loader is missing.
      return new Promise(resolve => {
        const existing = [...D.scripts].find(s => s.src === url.href);
        if (existing?.dataset.zzxLoaded === '1') { resolve(true); return; }
        const el = existing || D.createElement('script'); let done = false;
        const finish = ok => { if (done) return; done = true; clearTimeout(timer); el.removeEventListener('load',loaded); el.removeEventListener('error',failed); if (ok) el.dataset.zzxLoaded = '1'; else if (!existing) el.remove(); resolve(ok); };
        const loaded = () => finish(true), failed = () => finish(false);
        const timer = setTimeout(failed,8000);
        el.addEventListener('load',loaded,{once:true}); el.addEventListener('error',failed,{once:true});
        if (!existing) { el.src = url.href; if (options.type) el.type = options.type; el.async = false; D.head.append(el); }
      });
    }).catch(e => { console.warn('[ZZX script]',e); return false; });
    scripts.set(url.href,p); p.then(ok => { if (!ok) scripts.delete(url.href); }); return p;
  }
  let mediaPending = null;
  function autoInit() {
    if (!D.body) return;
    initNav(D);
    D.querySelectorAll('.scroll-animation').forEach(el => { if (observed.has(el)) return; observed.add(el); el.classList.add('in-view'); observer?.observe(el); });
    if (D.querySelector('[data-mp]') && !W.MusicPlayer?.mount && !mediaPending) {
      mediaPending = loadScript('modules/music-player/index.js',{type:'module'}); mediaPending.then(ok => { if (!ok) mediaPending = null; });
    }
  }
  function waitForFrame() {
    if (W.__zzx_frame_ready || W.__zzx_partials_ready) return Promise.resolve(true);
    return new Promise(resolve => {
      let timer; const ready = () => finish(true);
      function finish(ok) { clearTimeout(timer); W.removeEventListener('zzx:frame:ready',ready); W.removeEventListener('zzx:frame-ready',ready); resolve(ok); }
      W.addEventListener('zzx:frame:ready',ready); W.addEventListener('zzx:frame-ready',ready); timer = setTimeout(() => finish(false),20000);
    });
  }
  Z.initNav = initNav; Z.autoInit = autoInit; Z.loadIncludes = loadIncludes;
  W.addEventListener('zzx:frame:ready',() => { autoInit(); loadIncludes(); });
  W.addEventListener('zzx:partials:ready',() => { autoInit(); loadIncludes(); });
  W.addEventListener('zzx:include:ready',autoInit);
  Z.ready = (async () => {
    if (D.readyState === 'loading') await new Promise(resolve => D.addEventListener('DOMContentLoaded',resolve,{once:true}));
    // Announce canonical ownership before the frame loader can consider legacy fallback.
    Z.tickerRequested = true;
    const frame = waitForFrame(), includes = loadIncludes(), theme = loadScript('theme.js');
    const loader = await loadScript('modules/partials-loader.js');
    const frameOK = loader && await frame;
    if (!frameOK) console.warn('[ZZX] Frame readiness not confirmed; preserving existing DOM.');
    const ticker = (frameOK ? loadScript('modules/ticker-loader.js') : Promise.resolve(false)).then(ok => { Z.tickerLoadResult = ok; if (!ok) Z.tickerRequested = false; return ok; });
    Z.bootResults = await Promise.allSettled([Promise.resolve(frameOK),includes,theme,ticker]);
    autoInit(); return Z;
  })();
  Z.ready.catch(e => console.warn('[ZZX initialization]',e));
})();
