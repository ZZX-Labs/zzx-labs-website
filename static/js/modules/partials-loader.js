// ZZX frame loader + single navigation controller. No widget/runtime JS replacement.
(function () {
  'use strict';
  const W = window, D = document;
  if (W.__ZZX_PARTIALS_LOADER_BOOTED) return;
  W.__ZZX_PARTIALS_LOADER_BOOTED = true;
  const owner = D.currentScript;
  const scriptRoot = owner && owner.src ? new URL('../../../', owner.src) : new URL('/', location.href);
  const P = W.ZZXPartials = W.ZZXPartials || {};
  const mq = W.matchMedia('(min-width: 769px)');
  const controllers = new Map();
  let uid = 0;
  function assignId(el, stem) {
    if (el.id && D.getElementById(el.id) === el) return el.id;
    do { el.id = 'zzx-' + stem + '-' + (++uid); } while (D.getElementById(el.id) !== el);
    return el.id;
  }
  function pathKey(url) { return url.pathname.replace(/\/index\.html?$/i, '/').replace(/\/+$/, '') || '/'; }
  function markActive(links) {
    const here = pathKey(new URL(location.href));
    let best = '', candidates = [];
    links.querySelectorAll('a[href]').forEach(a => {
      a.classList.remove('active'); a.removeAttribute('aria-current'); a.removeAttribute('data-zzx-current-section');
      const raw = a.getAttribute('href');
      if (!raw || /^[#?]/.test(raw)) return;
      let url; try { url = new URL(raw, D.baseURI); } catch (_) { return; }
      if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
      const key = pathKey(url);
      if (key === here) { a.classList.add('active'); a.setAttribute('aria-current','page'); }
      else if (key !== '/' && key !== scriptRoot.pathname.replace(/\/$/, '') && here.startsWith(key + '/')) {
        if (key.length > best.length) { best = key; candidates = []; }
        if (key === best) candidates.push(a);
      }
    });
    if (!links.querySelector('[aria-current="page"]')) candidates.forEach(a => a.setAttribute('data-zzx-current-section',''));
    links.querySelectorAll('[aria-current="page"],[data-zzx-current-section]').forEach(a => {
      const sub = a.closest('.submenu');
      if (sub) { const parent = sub.parentElement.querySelector(':scope > a'); if (parent) parent.setAttribute('data-zzx-current-section',''); }
    });
  }
  function syncLock() { if (D.body) D.body.classList.toggle('zzx-nav-scroll-lock', !mq.matches && [...controllers.values()].some(c => c.links.classList.contains('open') && c.nav.isConnected)); }
  function makeNav(nav, toggle, links) {
    const ac = new AbortController(), signal = ac.signal;
    const on = (el, event, fn, opts = {}) => el.addEventListener(event, fn, {...opts, signal});
    const records = [], timers = new Map();
    let drawer = false, raf = 0;
    if (toggle.tagName === 'BUTTON') toggle.type = 'button';
    toggle.setAttribute('aria-controls', assignId(links, 'nav-links'));
    if (!toggle.getAttribute('aria-label') && !toggle.textContent.trim()) toggle.setAttribute('aria-label','Toggle navigation');
    links.querySelectorAll('.submenu-toggle').forEach(button => {
      const parent = button.closest('li'); if (!parent) return;
      const sibling = button.nextElementSibling;
      const sub = sibling?.classList.contains('submenu') ? sibling : parent.querySelector(':scope > .submenu');
      if (!sub || records.some(r => r.sub === sub)) return;
      sub.setAttribute('data-zzx-submenu-controlled','');
      parent.setAttribute('data-zzx-submenu-parent','');
      if (button.tagName === 'BUTTON') button.type = 'button';
      button.setAttribute('aria-controls', assignId(sub, 'submenu'));
      if (!button.getAttribute('aria-label')) button.setAttribute('aria-label', 'Toggle ' + (parent.querySelector(':scope > a')?.textContent.trim() || 'submenu') + ' submenu');
      records.push({button, parent, sub, hover: false});
    });
    function clearTimer(r) { clearTimeout(timers.get(r)); timers.delete(r); }
    function visible(el, yes) { el.hidden = !yes; el.setAttribute('aria-hidden', String(!yes)); if ('inert' in el) el.inert = !yes; }
    function place(r) {
      if (!mq.matches || r.parent.parentElement !== links || !r.sub.classList.contains('open')) return;
      const rect = r.parent.getBoundingClientRect(), width = r.sub.getBoundingClientRect().width;
      const vw = D.documentElement.clientWidth, vh = W.innerHeight;
      const below = Math.max(0, vh - rect.bottom - 8), above = Math.max(0, rect.top - 8);
      const natural = r.sub.scrollHeight + 2, up = below < Math.min(natural, 180) && above > below;
      const max = Math.max(0, up ? above : below);
      r.sub.style.setProperty('--zzx-drop-height', max + 'px');
      const height = r.sub.getBoundingClientRect().height;
      r.sub.style.setProperty('--zzx-drop-top', Math.max(8, up ? rect.top - height + 1 : rect.bottom - 1) + 'px');
      r.sub.style.setProperty('--zzx-drop-left', Math.max(8, Math.min(rect.left, vw - width - 8)) + 'px');
    }
    function setSub(r, open, mode = '') {
      clearTimer(r);
      if (open) records.filter(other => other !== r && other.parent.parentElement === r.parent.parentElement).forEach(other => setSub(other, false));
      else records.filter(other => other !== r && r.sub.contains(other.parent) && other.sub.classList.contains('open')).forEach(other => setSub(other, false));
      r.hover = open && mode === 'hover';
      r.sub.classList.toggle('open', open); r.button.classList.toggle('open', open);
      r.button.setAttribute('aria-expanded', String(open)); visible(r.sub, open);
      if (open) place(r);
    }
    function positionDrawer() { if (!mq.matches && drawer) nav.style.setProperty('--zzx-nav-top', Math.max(0, Math.min(W.innerHeight - 60, toggle.getBoundingClientRect().bottom + 6)) + 'px'); }
    function setDrawer(open, focus = false) {
      drawer = !mq.matches && open;
      links.classList.toggle('open', drawer);
      toggle.setAttribute('aria-expanded', String(drawer));
      visible(links, mq.matches || drawer);
      if (!drawer) records.forEach(r => setSub(r,false));
      if (drawer) positionDrawer();
      syncLock();
      if (focus && !mq.matches && toggle.isConnected) toggle.focus();
    }
    function reposition() { if (raf) return; raf = W.requestAnimationFrame(() => { raf = 0; positionDrawer(); records.forEach(place); }); }
    function reset() { const focused = D.activeElement; const restore = !mq.matches && links.contains(focused); const sub = records.find(r => r.sub.contains(focused)); setDrawer(false, restore); if (mq.matches && sub) sub.button.focus(); else if (mq.matches && focused === toggle) links.querySelector('a[href]')?.focus(); }
    on(toggle,'click', e => { e.preventDefault(); setDrawer(!drawer); });
    records.forEach(r => {
      on(r.button,'click', e => { e.preventDefault(); const open = r.sub.classList.contains('open'); setSub(r, !open || r.hover, 'click'); });
      on(r.button,'keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSub(r,true); const items = [...r.sub.querySelectorAll('a[href],button:not([disabled])')].filter(el => !el.closest('[hidden]')); items[e.key === 'ArrowUp' ? items.length - 1 : 0]?.focus(); } });
      on(r.parent,'pointerenter', e => { if (mq.matches && e.pointerType === 'mouse' && r.parent.parentElement === links) { clearTimer(r); if (!r.sub.classList.contains('open')) setSub(r,true,'hover'); } });
      on(r.parent,'pointerleave', e => { if (mq.matches && e.pointerType === 'mouse' && r.hover) { clearTimer(r); timers.set(r, setTimeout(() => { if (!r.parent.contains(D.activeElement)) setSub(r,false); }, 180)); } });
    });
    on(nav,'keydown', e => {
      if (e.key !== 'Escape') return;
      const open = records.filter(r => r.sub.classList.contains('open'));
      const relevant = open.reverse().find(r => r.parent.contains(e.target)) || open[0];
      if (relevant) { e.preventDefault(); setSub(relevant,false); relevant.button.focus(); }
      else if (drawer) { e.preventDefault(); setDrawer(false,true); }
    });
    on(D,'pointerdown', e => { if (!nav.contains(e.target)) setDrawer(false); });
    on(nav,'focusout', e => { if (e.relatedTarget && !nav.contains(e.relatedTarget)) setDrawer(false); });
    on(links,'click', e => { const a = e.target.closest('a[href]'); if (a && links.contains(a) && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) setDrawer(false); });
    on(mq,'change',reset); on(W,'resize',reposition,{passive:true}); on(W,'scroll',reposition,{passive:true});
    if (W.visualViewport) on(W.visualViewport,'resize',reposition,{passive:true});
    on(W,'pageshow', () => { reset(); markActive(links); });
    on(W,'popstate', () => markActive(links));
    nav.setAttribute('data-zzx-nav-ready','');
    toggle.hidden = false; toggle.__bound_click = true; records.forEach(r => { r.button.__bound_click = true; });
    setDrawer(false); markActive(links);
    return {nav, links, toggle, destroy() { ac.abort(); timers.forEach(clearTimeout); if (raf) W.cancelAnimationFrame(raf); nav.removeAttribute('data-zzx-nav-ready'); }};
  }
  function initNav(scope = D) {
    for (const [nav,c] of controllers) if (!nav.isConnected || !nav.contains(c.links) || !nav.contains(c.toggle)) { c.destroy(); controllers.delete(nav); }
    const navs = [...scope.querySelectorAll('.navbar')]; if (scope.matches?.('.navbar')) navs.unshift(scope);
    for (const nav of navs) {
      if (controllers.has(nav)) continue;
      const toggle = nav.querySelector('#navbar-toggle,.menu-button'), links = nav.querySelector('#navbar-links,.nav-links');
      if (!toggle || !links) continue;
      controllers.set(nav, makeNav(nav,toggle,links));
    }
    syncLock();
  }
  W.ZZXNav = {init: initNav};
  // Actual site root is resolved from this module, not the current page depth.
  const basePath = scriptRoot.pathname.replace(/\/$/, '');
  function siteURL(path, root = scriptRoot) { return new URL(String(path).replace(/^\/+/, ''), root).href; }
  function rewrite(root, siteRoot) {
    const prefix = siteRoot.pathname.replace(/\/$/, '');
    root.querySelectorAll('[href^="/"],[src^="/"]').forEach(el => {
      for (const attr of ['href','src']) {
        const value = el.getAttribute(attr);
        if (!value || !value.startsWith('/') || value.startsWith('//')) continue;
        if (prefix && (value === prefix || value.startsWith(prefix + '/'))) continue;
        el.setAttribute(attr, prefix + value);
      }
    });
  }
  async function loadHTML(url) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(),8000);
    try {
      const response = await fetch(url,{cache:'no-cache',signal:ac.signal});
      if (!response.ok) throw Error('HTTP ' + response.status + ': ' + url);
      const html = await response.text();
      if (/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(html)) throw Error('Expected fragment: ' + url);
      return html;
    } finally { clearTimeout(timer); }
  }
  function fragment(html, root) { const t = D.createElement('template'); t.innerHTML = html; rewrite(t.content,root); return t.content; }
  function host(id, first = false) { let el = D.getElementById(id); if (!el) { el = D.createElement('div'); el.id = id; D.body[first ? 'prepend' : 'append'](el); } return el; }
  function compose(header, nav, root) {
    if (header.includes('<!-- navbar Here -->')) return fragment(header.replace('<!-- navbar Here -->', () => nav),root);
    const f = fragment(header,root), existing = f.querySelector('.navbar');
    if (existing) { if (!existing.querySelector('.nav-links,#navbar-links')) { const n = fragment(nav,root); const inner = n.querySelector('.navbar'); existing.replaceWith(inner || n); } return f; }
    const dest = f.querySelector('.header .container,header .container') || f.querySelector('header,.header') || f;
    dest.append(fragment(nav,root)); return f;
  }
  const scriptJobs = new Map();
  function loadScriptOnce(src, attr) {
    const url = new URL(src,location.href).href;
    if (scriptJobs.has(url)) return scriptJobs.get(url);
    const job = new Promise(resolve => {
      let el = [...D.scripts].find(s => s.src === url || (attr && s.getAttribute(attr) === '1'));
      if (el?.dataset.zzxFailed === '1') { el.remove(); el = null; }
      if (el?.dataset.zzxLoaded === '1') { resolve({ok:true,deduped:true}); return; }
      const existing = !!el;
      if (!el) { el = D.createElement('script'); el.src = url; el.async = false; if (attr) el.setAttribute(attr,'1'); }
      let settled = false, timer;
      const finish = (ok, reason) => { if (settled) return; settled = true; clearTimeout(timer); el.removeEventListener('load',loaded); el.removeEventListener('error',failed); if (ok) el.dataset.zzxLoaded = '1'; else if (!existing || reason === 'error') el.dataset.zzxFailed = '1'; resolve({ok,deduped:existing,reason}); };
      const loaded = () => finish(true,'loaded'), failed = () => finish(false,'error');
      el.addEventListener('load',loaded,{once:true}); el.addEventListener('error',failed,{once:true});
      timer = setTimeout(() => finish(false,existing ? 'existing_unconfirmed' : 'timeout'), existing ? 1500 : 8000);
      if (!existing) D.head.append(el);
    });
    scriptJobs.set(url,job); job.then(r => { if (!r.ok) scriptJobs.delete(url); }); return job;
  }
  async function loadRuntime(root) {
    const el = host('zzx-runtime');
    if (el.dataset.runtimeSource && el.childNodes.length) return {ok:true,url:el.dataset.runtimeSource,deduped:true};
    if (el.childNodes.length && el.querySelector('[data-hud-root],.btc-rail')) return {ok:true,deduped:true};
    for (const path of ['__partials/runtime/runtime.html','__partials/runtime.html','runtime.html']) {
      const url = siteURL(path,root);
      try { el.replaceChildren(fragment(await loadHTML(url),root)); el.dataset.runtimeSource = url; return {ok:true,url}; } catch (_) {}
    }
    return {ok:false,reason:'fetch_failed'};
  }
  function claimed(el) { return !!el?.querySelector('[data-hud-root],.btc-rail'); }
  function canonicalHUDPresent() {
    if (W.__ZZX_TICKER_LOADER_BOOTED || W.ZZXWidgetsCore || W.ZZXSite?.tickerRequested) return true;
    if (W.ZZXSite?.tickerLoadResult === false) return false;
    return !!D.querySelector('script[data-zzx-ticker-loader="1"],script[src*="/static/js/modules/ticker-loader.js"]');
  }
  async function maybeLoadTickerFallback(root) {
    const el = D.getElementById('ticker-container');
    if (!el) return {ok:false,skipped:true,reason:'no_mount'};
    // Allow an explicitly failed canonical load to fall back, never preempt a pending one.
    if (W.ZZXSite?.tickerRequested && W.ZZXSite.tickerLoadResult === undefined && !claimed(el)) {
      const until = performance.now() + 1800;
      while (W.ZZXSite.tickerLoadResult === undefined && !claimed(el) && performance.now() < until) await new Promise(resolve => setTimeout(resolve,60));
    }
    if (claimed(el) || canonicalHUDPresent()) return {ok:true,skipped:true,reason:'canonical_hud'};
    if (W.__ZZX_TICKER_LOADED || el.dataset.tickerLoaded === '1' || D.querySelector('script[data-zzx-ticker="1"]')) return {ok:true,skipped:true,reason:'legacy_deduped'};
    try {
      const html = await loadHTML(siteURL('bitcoin/ticker/ticker.html',root));
      if (claimed(el) || canonicalHUDPresent()) return {ok:true,skipped:true,reason:'canonical_claimed_during_fetch'};
      if (el.children.length) return {ok:true,skipped:true,reason:'existing_mount'};
      el.append(fragment(html,root));
      const r = await loadScriptOnce(siteURL('bitcoin/ticker/ticker.js',root),'data-zzx-ticker');
      if (!r.ok) return r;
      W.__ZZX_TICKER_LOADED = true; el.dataset.tickerLoaded = '1'; return {ok:true,fallback:true};
    } catch (e) { console.warn('[ZZX legacy ticker]',e); return {ok:false,reason:'fetch_failed'}; }
  }
  function dispatch(name,detail) { W.dispatchEvent(new CustomEvent(name,{detail})); }
  let job = null, completed = false;
  async function run() {
    const root = scriptRoot, prefix = basePath, probePrefix = prefix || '/';
    W.ZZX = W.ZZX || {}; W.ZZX.PREFIX = prefix;
    W.ZZX_BASE = root.href; D.documentElement.setAttribute('data-zzx-prefix',prefix);
    try { W.sessionStorage.setItem('zzx.partials.prefix',probePrefix); } catch (_) {}
    const header = host('zzx-header',true), footer = host('zzx-footer');
    const [h,n,f] = await Promise.allSettled(['__partials/header/header.html','__partials/nav/nav.html','__partials/footer/footer.html'].map(path => loadHTML(siteURL(path,root))));
    const frame = {header:false,nav:false,footer:false};
    if (h.status === 'fulfilled' && n.status === 'fulfilled') { header.replaceChildren(compose(h.value,n.value,root)); frame.header = true; frame.nav = true; }
    else if (h.status === 'fulfilled') { if (!header.querySelector('.navbar')) header.replaceChildren(fragment(h.value,root)); frame.header = true; frame.nav = !!header.querySelector('.navbar .nav-links'); }
    else if (n.status === 'fulfilled' && !header.querySelector('.navbar')) { header.append(fragment(n.value,root)); frame.nav = true; }
    if (f.status === 'fulfilled') { footer.replaceChildren(fragment(f.value,root)); frame.footer = true; }
    initNav(header); W.ZZXSite?.autoInit?.();
    const credits = await loadScriptOnce(siteURL('__partials/credits/credits.js',root),'data-zzx-credits');
    const detail = {prefix,probePrefix,credits,frame};
    W.__zzx_frame_ready = true; P.frameDetail = detail;
    dispatch('zzx:frame:ready',detail); dispatch('zzx:frame-ready',detail);
    const runtime = await loadRuntime(root);
    const partial = {...detail,runtime}; P.partialDetail = partial; W.__zzx_partials_ready = true;
    dispatch('zzx:partials:ready',partial); dispatch('zzx:partials-ready',partial);
    const ticker = await maybeLoadTickerFallback(root);
    P.lastResults = {...partial,ticker}; P.prefix = prefix; P.probePrefix = probePrefix;
    completed = frame.header && frame.nav && frame.footer && runtime.ok;
    return P.lastResults;
  }
  function boot(options = {}) {
    if (job) return job;
    if (completed && !options.force) return Promise.resolve(P.lastResults);
    job = run().catch(error => { console.warn('[ZZX partials]',error); return {ok:false,error}; }).finally(() => { job = null; });
    return job;
  }
  P.boot = boot;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => boot(),{once:true}); else boot();
})();
