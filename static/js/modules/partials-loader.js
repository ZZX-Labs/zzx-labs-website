// ZZX frame loader + single navigation controller — Pass 11.
// Frame DOM first; runtime fragment mounted before readiness notifies HUD consumers.
// No widget/runtime JS replacement. All historic readiness aliases retained.
(function () {
  'use strict';
  const W = window, D = document;
  if (W.__ZZX_PARTIALS_LOADER_BOOTED) return;
  W.__ZZX_PARTIALS_LOADER_BOOTED = true;
  const owner = D.currentScript;
  const scriptRoot = owner && owner.src ? new URL('../../../', owner.src) : new URL(W.ZZX_BASE || '/', location.href);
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
  // Normalize only the primary navigation. No project or page files are removed.
  const projectCategories = [
    ['software','Software'], ['hardware','Hardware'], ['firmware','Firmware'],
    ['web','Web'], ['apps','Apps'], ['bitcoin','Bitcoin'], ['ai','Artificial Intelligence'],
    ['ml','Machine Learning'], ['cyber-security','Cyber Security'], ['osint','OSINT'],
    ['data','Data'], ['engineering','Engineering'], ['mapping','Mapping'],
    ['media','Media'], ['research','Research'], ['adult','Adult']
  ];
  const labelFor = li => li.querySelector(':scope > .zzx-nav-row > a, :scope > a');
  function projectMenu(links) {
    for (const li of links.querySelectorAll(':scope > li')) {
      const a = li.querySelector('a[href]');
      if (!a || a.closest('li') !== li) continue;
      let url; try { url = new URL(a.href,D.baseURI); } catch (_) { continue; }
      if (url.origin !== scriptRoot.origin || !/\/projects(?:\/index\.html?)?\/?$/i.test(url.pathname)) continue;
      const root = new URL(url.href); root.pathname = root.pathname.replace(/(?:\/index\.html?)?\/?$/i,'/'); root.search = ''; root.hash = '';
      let sub = [...li.querySelectorAll('.submenu,ul,ol')].find(el => el.closest('li') === li);
      if (!sub) { sub = D.createElement('ul'); li.append(sub); }
      sub.classList.add('submenu');
      const known = new Map();
      const categories = new Map(projectCategories);
      for (const link of sub.querySelectorAll('a[href]')) {
        let u; try { u = new URL(link.href,D.baseURI); } catch (_) { continue; }
        if (u.origin !== root.origin || !u.pathname.startsWith(root.pathname)) continue;
        const parts = u.pathname.slice(root.pathname.length).replace(/\/index\.html?$/i,'').split('/').filter(Boolean);
        const slug = parts[0];
        if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) continue;
        if (parts.length > 1 && !categories.has(slug)) categories.set(slug,slug.replace(/-/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase()));
        if (parts.length === 1 && categories.has(slug)) known.set(slug,link.getAttribute('href'));
      }
      if (known.size === categories.size && sub.querySelectorAll('a[href]').length === categories.size) {
        sub.dataset.zzxProjectCategories = '1'; continue;
      }
      const items = [...categories].map(([slug,label]) => {
        const item = D.createElement('li'), link = D.createElement('a');
        link.href = known.get(slug) || new URL(slug+'/',root).href;
        link.textContent = label; item.append(link); return item;
      });
      sub.replaceChildren(...items);
      sub.dataset.zzxProjectCategories = '1';
    }
  }
  function markActive(links) {
    const here = pathKey(new URL(location.href));
    let best = '', candidates = [];
    links.querySelectorAll('a[href]').forEach(a => {
      a.classList.remove('active'); a.removeAttribute('aria-current'); a.removeAttribute('data-zzx-current-section');
      const raw = a.getAttribute('href'); if (!raw || /^[#?]/.test(raw)) return;
      let url; try { url = new URL(raw,D.baseURI); } catch (_) { return; }
      if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
      const key = pathKey(url);
      if (key === here) { a.classList.add('active'); a.setAttribute('aria-current','page'); }
      else if (key !== '/' && key !== scriptRoot.pathname.replace(/\/$/,'') && here.startsWith(key+'/')) {
        if (key.length > best.length) { best = key; candidates = []; }
        if (key === best) candidates.push(a);
      }
    });
    if (!links.querySelector('[aria-current="page"]')) candidates.forEach(a => a.setAttribute('data-zzx-current-section',''));
    links.querySelectorAll('[aria-current="page"],[data-zzx-current-section]').forEach(a => {
      for (let sub = a.closest('.submenu'); sub; sub = sub.parentElement.closest('.submenu')) {
        labelFor(sub.parentElement)?.setAttribute('data-zzx-current-section','');
      }
    });
  }
  function syncLock() { if (D.body) D.body.classList.toggle('zzx-nav-scroll-lock', !mq.matches && [...controllers.values()].some(c => c.links.classList.contains('open') && c.nav.isConnected)); }
  function makeNav(nav,toggle,links) {
    const ac = new AbortController(), signal = ac.signal;
    const on = (el,event,fn,opts={}) => el.addEventListener(event,fn,{...opts,signal});
    const records = [], timers = new Map();
    let drawer = false, raf = 0;
    toggle.classList.add('menu-button'); links.classList.add('nav-links');
    if (toggle.tagName === 'BUTTON') toggle.type = 'button';
    toggle.setAttribute('aria-controls',assignId(links,'nav-links'));
    toggle.setAttribute('aria-label','Open navigation');
    projectMenu(links);
    // A submenu may be a direct child, or nested inside a legacy row wrapper.
    // Identify it by ownership rather than adjacency to the old arrow button.
    for (const parent of [...links.querySelectorAll('li')]) {
      const sub = [...parent.querySelectorAll('.submenu,ul,ol')].find(el => el.closest('li') === parent);
      if (!sub) continue;
      const owned = sel => [...parent.querySelectorAll(sel)].filter(el => el.closest('li') === parent && !sub.contains(el));
      const anchor = owned('a[href]')[0];
      let button = owned('.submenu-toggle')[0];
      if (!button || button.tagName !== 'BUTTON') {
        const old = button; button = D.createElement('button'); if (old && old !== anchor) old.remove();
      }
      button.type = 'button'; button.classList.add('submenu-toggle');
      button.removeAttribute('hidden'); button.removeAttribute('style'); button.removeAttribute('onclick');
      button.replaceChildren();
      const title = anchor?.textContent.trim() || parent.getAttribute('aria-label') || 'submenu';
      button.setAttribute('aria-label','Toggle '+title+' submenu');
      button.setAttribute('aria-controls',assignId(sub,'submenu'));
      const row = parent.querySelector(':scope > .zzx-nav-row') || D.createElement('div');
      row.className = 'zzx-nav-row';
      if (anchor) { anchor.removeAttribute('onclick'); anchor.removeAttribute('aria-expanded'); anchor.removeAttribute('aria-haspopup'); if (anchor.classList.contains('submenu-toggle')) anchor.classList.remove('submenu-toggle'); row.append(anchor); }
      else { const label = D.createElement('span'); label.className = 'zzx-nav-label'; label.textContent = title; row.append(label); }
      row.append(button); parent.prepend(row); parent.append(sub);
      // Remove redundant arrows and empty legacy wrappers, never other links.
      owned('.submenu-toggle').filter(el => el !== button).forEach(el => el.remove());
      for (const child of [...parent.children]) if (child !== row && child !== sub && !child.textContent.trim() && !child.querySelector('a,button,img,svg,input')) child.remove();
      sub.classList.add('submenu'); sub.removeAttribute('style');
      sub.setAttribute('data-zzx-submenu-controlled',''); parent.setAttribute('data-zzx-submenu-parent','');
      records.push({button,parent,sub,hover:false});
    }
    // A native manual popover puts the drawer above HUD/ancestor clipping without moving DOM.
    const topLayer = typeof links.showPopover === 'function' && typeof links.hidePopover === 'function';
    function clearTimer(r) { clearTimeout(timers.get(r)); timers.delete(r); }
    function visible(el,yes) { el.hidden = !yes; el.setAttribute('aria-hidden',String(!yes)); if ('inert' in el) el.inert = !yes; }
    function place(r) {
      if (!mq.matches || r.parent.parentElement !== links || !r.sub.classList.contains('open')) return;
      const rect = r.parent.getBoundingClientRect(), width = r.sub.getBoundingClientRect().width;
      const vw = D.documentElement.clientWidth, vh = W.innerHeight;
      const below = Math.max(0,vh-rect.bottom-8), above = Math.max(0,rect.top-8);
      const natural = r.sub.scrollHeight+2, up = below < Math.min(natural,180) && above > below;
      r.sub.style.setProperty('--zzx-drop-height',Math.max(0,up?above:below)+'px');
      const height = r.sub.getBoundingClientRect().height;
      r.sub.style.setProperty('--zzx-drop-top',Math.max(8,up?rect.top-height+1:rect.bottom-1)+'px');
      r.sub.style.setProperty('--zzx-drop-left',Math.max(8,Math.min(rect.left,vw-width-8))+'px');
    }
    function setSub(r,open,mode='') {
      clearTimer(r);
      if (!open && r.sub.contains(D.activeElement) && r.button.isConnected && !r.button.closest('[hidden]')) r.button.focus({preventScroll:true});
      if (open) records.filter(o => o!==r && o.parent.parentElement===r.parent.parentElement).forEach(o=>setSub(o,false));
      else records.filter(o => o!==r && r.sub.contains(o.parent) && o.sub.classList.contains('open')).forEach(o=>setSub(o,false));
      const floating = topLayer && mq.matches && r.parent.parentElement === links;
      if (topLayer && r.sub.matches(':popover-open') && (!open || !floating)) r.sub.hidePopover();
      if (floating && open) r.sub.setAttribute('popover','manual'); else r.sub.removeAttribute('popover');
      r.hover = open && mode==='hover';
      r.sub.classList.toggle('open',open); r.button.classList.toggle('open',open);
      r.button.setAttribute('aria-expanded',String(open)); visible(r.sub,open);
      if (open) {
        if (floating && !r.sub.matches(':popover-open')) { try { r.sub.showPopover(); } catch (_) { r.sub.removeAttribute('popover'); } }
        place(r);
      }
    }
    function positionDrawer() {
      if (mq.matches || !drawer) return;
      const vp = W.visualViewport, bottom = vp ? vp.offsetTop+vp.height : W.innerHeight;
      const top = Math.max(vp?.offsetTop || 0, Math.min(bottom-80,toggle.getBoundingClientRect().bottom+6));
      nav.style.setProperty('--zzx-nav-top',top+'px');
      nav.style.setProperty('--zzx-nav-height',Math.max(0,bottom-top-8)+'px');
    }
    function setDrawer(open,focus=false) {
      drawer = !mq.matches && open;
      if (!drawer && topLayer && links.matches(':popover-open')) links.hidePopover();
      if (topLayer) { if (drawer) links.setAttribute('popover','manual'); else links.removeAttribute('popover'); }
      links.classList.toggle('open',drawer); nav.classList.toggle('zzx-drawer-open',drawer);
      toggle.setAttribute('aria-expanded',String(drawer)); toggle.setAttribute('aria-label',drawer?'Close navigation':'Open navigation');
      visible(links,mq.matches || drawer);
      if (!drawer) records.forEach(r=>setSub(r,false));
      if (drawer) { positionDrawer(); if (topLayer && !links.matches(':popover-open')) { try { links.showPopover(); } catch (_) { links.removeAttribute('popover'); } } links.scrollTop=0; }
      syncLock();
      if (focus && !mq.matches && toggle.isConnected) toggle.focus();
    }
    function reposition() { if (raf) return; raf=W.requestAnimationFrame(()=>{raf=0;positionDrawer();records.forEach(place);}); }
    function reset() { const focused=D.activeElement, restore=!mq.matches && links.contains(focused), sub=records.find(r=>r.sub.contains(focused)); setDrawer(false,restore); if (mq.matches && sub) sub.button.focus(); else if (mq.matches && focused===toggle) links.querySelector('a[href]')?.focus(); }
    // Capture only the owned controls; prevents historical per-button click listeners
    // from toggling them a second time. All normal links and other widgets are untouched.
    on(nav,'click',e=>{
      if (toggle.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); setDrawer(!drawer); return; }
      const r=records.find(o=>o.button.contains(e.target));
      if (r) { e.preventDefault(); e.stopImmediatePropagation(); const open=r.sub.classList.contains('open'); setSub(r,!open || r.hover,'click'); }
    },{capture:true});
    records.forEach(r=>{
      on(r.button,'keydown',e=>{ if (e.key==='ArrowDown'||e.key==='ArrowUp') { e.preventDefault();setSub(r,true); const items=[...r.sub.querySelectorAll('a[href],button:not([disabled])')].filter(el=>!el.closest('[hidden]'));items[e.key==='ArrowUp'?items.length-1:0]?.focus(); } });
      on(r.parent,'pointerenter',e=>{if(mq.matches && e.pointerType==='mouse' && r.parent.parentElement===links){clearTimer(r);if(!r.sub.classList.contains('open'))setSub(r,true,'hover');}});
      on(r.sub,'pointerenter',e=>{if(mq.matches && e.pointerType==='mouse')clearTimer(r);});
      on(r.parent,'pointerleave',e=>{if(mq.matches && e.pointerType==='mouse' && r.hover){clearTimer(r);timers.set(r,setTimeout(()=>{if(!r.parent.contains(D.activeElement))setSub(r,false);},180));}});
    });
    on(nav,'keydown',e=>{if(e.key!=='Escape')return;const open=records.filter(r=>r.sub.classList.contains('open'));const relevant=open.reverse().find(r=>r.parent.contains(e.target))||open[0];if(relevant){e.preventDefault();setSub(relevant,false);relevant.button.focus();}else if(drawer){e.preventDefault();setDrawer(false,true);}});
    on(D,'pointerdown',e=>{if(!nav.contains(e.target))setDrawer(false);});
    on(nav,'focusout',e=>{if(e.relatedTarget && !nav.contains(e.relatedTarget))setDrawer(false);});
    on(links,'click',e=>{const a=e.target.closest('a[href]');if(a && links.contains(a) && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey)setDrawer(false);});
    on(mq,'change',reset);on(W,'resize',reposition,{passive:true});on(W,'scroll',reposition,{passive:true});
    if(W.visualViewport){on(W.visualViewport,'resize',reposition,{passive:true});on(W.visualViewport,'scroll',reposition,{passive:true});}
    on(W,'pageshow',()=>{reset();markActive(links);});on(W,'popstate',()=>markActive(links));
    nav.setAttribute('data-zzx-nav-ready',''); toggle.hidden=false; toggle.__bound_click=true; records.forEach(r=>{r.button.__bound_click=true;});
    setDrawer(false);markActive(links);
    return {nav,links,toggle,destroy(){setDrawer(false);ac.abort();timers.forEach(timer=>clearTimeout(timer));if(raf)W.cancelAnimationFrame(raf);nav.removeAttribute('data-zzx-nav-ready');}};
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
  W.ZZXNav = Object.assign(W.ZZXNav || {}, {init: initNav});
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
  async function loadHTML(url, timeout = 8000) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(),timeout);
    try {
      const request = new URL(url);
      const version = D.querySelector('meta[name="asset-version"]')?.content.trim();
      if (version && !request.searchParams.has('v')) request.searchParams.set('v',version);
      const response = await fetch(request,{cache:'no-cache',signal:ac.signal});
      if (!response.ok) throw Error('HTTP ' + response.status + ': ' + url);
      const html = await response.text();
      if (!html.trim() || /^(?:\s|<!--[\s\S]*?-->)*(?:<!doctype\s+html|<html[\s>])/i.test(html)) throw Error('Expected fragment: ' + url);
      return html;
    } finally { clearTimeout(timer); }
  }
  function fragment(html, root) { const t = D.createElement('template'); t.innerHTML = html; rewrite(t.content,root); return t.content; }
  function host(id, first = false) { let el = D.getElementById(id); if (!el) { el = D.createElement('div'); el.id = id; D.body[first ? 'prepend' : 'append'](el); } return el; }
  function compose(header, nav, root) {
    if (header.includes('<!-- navbar Here -->')) return fragment(header.replace('<!-- navbar Here -->', () => nav),root);
    const f = fragment(header,root), existing = f.querySelector('.navbar');
    if (existing) { const n = fragment(nav,root); const inner = n.querySelector('.navbar'); if (inner) existing.replaceWith(inner); return f; }
    const dest = f.querySelector('.header .container,header .container') || f.querySelector('header,.header') || f;
    dest.append(fragment(nav,root)); return f;
  }
  const scriptJobs = new Map();
  function loadScriptOnce(src, attr) {
    const url = new URL(src, location.href);
    const key = url.origin + url.pathname;
    if (scriptJobs.has(key)) return scriptJobs.get(key);
    const job = Promise.resolve().then(async () => {
      if (W.ZZXAssets?.loadScript) {
        const ok = await W.ZZXAssets.loadScript(url, attr ? {[attr]:'1'} : {});
        return {ok:!!ok, reason:ok?'loaded':'load_failed'};
      }
      const version = D.querySelector('meta[name="asset-version"]')?.content.trim();
      if (version && !url.searchParams.has('v')) url.searchParams.set('v',version);
      return new Promise(resolve => {
        let el = [...D.scripts].find(s => s.src && new URL(s.src).origin + new URL(s.src).pathname === key);
        if (el?.dataset.zzxFailed === '1') { el.remove(); el = null; }
        if (el?.dataset.zzxLoaded === '1') { resolve({ok:true,deduped:true}); return; }
        const existing = !!el;
        if (!el) {
          el = D.createElement('script'); el.src = url.href; el.async = false;
          if (attr) el.setAttribute(attr,'1');
          const nonce = owner?.nonce || D.querySelector('meta[name="csp-nonce"]')?.content;
          if (nonce) el.nonce = nonce;
        }
        let settled = false, timer;
        const finish = (ok, reason) => {
          if (settled) return; settled = true; clearTimeout(timer);
          el.removeEventListener('load',loaded); el.removeEventListener('error',failed);
          if (ok) el.dataset.zzxLoaded = '1';
          else if (reason === 'error') el.dataset.zzxFailed = '1';
          // A timeout is not evidence that the script cannot execute later.
          resolve({ok,deduped:existing,reason});
        };
        const loaded = () => finish(true,'loaded'), failed = () => finish(false,'error');
        el.addEventListener('load',loaded,{once:true}); el.addEventListener('error',failed,{once:true});
        timer = setTimeout(() => finish(false,'unconfirmed'),8000);
        if (!existing) D.head.append(el);
      });
    }).catch(error => ({ok:false,reason:'load_failed',error}));
    scriptJobs.set(key,job); job.then(r => { if (!r.ok && scriptJobs.get(key) === job) scriptJobs.delete(key); });
    return job;
  }
  async function loadRuntime(root) {
    const el = host('zzx-runtime');
    if (el.dataset.runtimeSource && el.childNodes.length) return {ok:true,url:el.dataset.runtimeSource,deduped:true};
    if (el.childNodes.length && el.querySelector('[data-hud-root],.btc-rail')) return {ok:true,deduped:true};
    const deadline = performance.now() + 5000;
    for (const path of ['__partials/runtime/runtime.html','__partials/runtime.html','runtime.html']) {
      const url = siteURL(path,root);
      const remaining = deadline - performance.now(); if (remaining <= 0) break;
      try {
        const content = fragment(await loadHTML(url,Math.min(remaining,2500)),root);
        if (el.querySelector('[data-hud-root],.btc-rail')) return {ok:true,deduped:true};
        el.replaceChildren(content); el.dataset.runtimeSource = url; return {ok:true,url};
      } catch (_) {}
    }
    return {ok:false,reason:'fetch_failed'};
  }
  function claimed(el) { return !!el?.querySelector('[data-hud-root],.btc-rail'); }
  function canonicalHUDPresent() {
    if (W.__ZZX_TICKER_LOADER_BOOTED || W.ZZXWidgetsCore || W.ZZXSite?.tickerRequested) return true;
    if (W.ZZXSite?.tickerLoadResult === false) return false;
    return [...D.scripts].some(s => (s.hasAttribute('data-zzx-ticker-loader') || s.src.includes('/static/js/modules/ticker-loader.js')) && s.dataset.zzxFailed !== '1');
  }
  // A canonical reservation is not a failure. Wait for a result, and retry
  // after sitewide readiness if the request is still pending at the deadline.
  let fallbackJob = null, deferredFallback = false;
  function maybeLoadTickerFallback(root) {
    if (fallbackJob) return fallbackJob;
    fallbackJob = runFallback(root).finally(() => { fallbackJob = null; });
    return fallbackJob;
  }
  async function runFallback(root) {
    const el = D.getElementById('ticker-container');
    if (!el) return {ok:false,skipped:true,reason:'no_mount'};
    if (W.ZZXSite?.tickerRequested && W.ZZXSite.tickerLoadResult === undefined && !claimed(el)) {
      const until = performance.now() + 1800;
      while (W.ZZXSite.tickerRequested && W.ZZXSite.tickerLoadResult === undefined && !claimed(el) && performance.now() < until) await new Promise(resolve => setTimeout(resolve,60));
      if (W.ZZXSite.tickerRequested && W.ZZXSite.tickerLoadResult === undefined && !claimed(el)) {
        if (!deferredFallback && W.ZZXSite.ready) {
          deferredFallback = true;
          Promise.resolve(W.ZZXSite.ready).catch(()=>{}).then(async () => {
            if (fallbackJob) await fallbackJob;
            if (W.ZZXSite?.tickerLoadResult === false) {
              const result = await maybeLoadTickerFallback(root);
              if (P.lastResults) P.lastResults.ticker = result;
            }
          });
        }
        return {ok:true,skipped:true,reason:'canonical_pending'};
      }
    }
    if (claimed(el) || canonicalHUDPresent()) return {ok:true,skipped:true,reason:'canonical_hud'};
    if (W.__ZZX_TICKER_LOADED || el.dataset.tickerLoaded === '1' || D.querySelector('script[data-zzx-ticker="1"]:not([data-zzx-failed="1"])')) return {ok:true,skipped:true,reason:'legacy_deduped'};
    // The homepage intentionally ships an empty #btc-ticker placeholder.
    // Do not treat that placeholder as an already functioning ticker.
    const placeholder = el.querySelector(':scope > #btc-ticker');
    const empty = node => !node.children.length && !node.textContent.trim();
    const available = () => el.isConnected && [...el.children].every(child => child === placeholder && empty(child)) && ![...el.childNodes].some(n=>n.nodeType===3 && n.textContent.trim());
    if (!available()) return {ok:true,skipped:true,reason:'existing_mount'};
    let inserted = [], replaced = false;
    function rollback() {
      if (claimed(el) || canonicalHUDPresent()) return;
      inserted.forEach(node => { if (node.parentNode === el || node.parentNode === placeholder) node.remove(); });
      if (replaced && !el.querySelector('#btc-ticker')) el.append(placeholder);
    }
    try {
      const html = await loadHTML(siteURL('bitcoin/ticker/ticker.html',root));
      if (claimed(el) || canonicalHUDPresent() || !available()) return {ok:true,skipped:true,reason:'claimed_during_fetch'};
      const content = fragment(html,root); inserted = [...content.childNodes];
      if (placeholder && content.querySelector('#btc-ticker')) { placeholder.replaceWith(content); replaced = true; }
      else (placeholder || el).append(content);
      const r = await loadScriptOnce(siteURL('bitcoin/ticker/ticker.js',root),'data-zzx-ticker');
      if (!r.ok) { rollback(); return r; }
      W.__ZZX_TICKER_LOADED = true; el.dataset.tickerLoaded = '1'; return {ok:true,fallback:true};
    } catch (e) { rollback(); console.warn('[ZZX legacy ticker]',e); return {ok:false,reason:'fetch_failed'}; }
  }
  function dispatch(name,detail) { W.dispatchEvent(new CustomEvent(name,{detail})); }
  let job = null, completed = false;
  const mounted = {header:false,nav:false,footer:false};
  const hasNav = el => !!el.querySelector('.navbar .nav-links,.navbar #navbar-links');
  async function loadNav(root) {
    const home = pathKey(new URL(location.href)) === pathKey(root);
    const files = home ? ['index-nav.html','nav.html'] : ['nav.html','index-nav.html'];
    let last;
    for (const file of files) {
      try {
        const html = await loadHTML(siteURL('__partials/nav/'+file,root),6000);
        if (!hasNav(fragment(html,root))) throw Error('Navigation fragment missing list');
        return html;
      } catch (error) { last = error; }
    }
    throw last;
  }
  async function run(options) {
    const root = scriptRoot, prefix = basePath, probePrefix = prefix || '/';
    W.ZZX = W.ZZX || {}; W.ZZX.PREFIX = prefix;
    W.ZZX_BASE = root.href; D.documentElement.setAttribute('data-zzx-prefix',prefix);
    try { W.sessionStorage.setItem('zzx.partials.prefix',probePrefix); } catch (_) {}
    const header = host('zzx-header',true), footer = host('zzx-footer');
    const refreshHeader = options.force || !mounted.header || !mounted.nav || !hasNav(header);
    const refreshFooter = options.force || !mounted.footer || !footer.childNodes.length;
    const [h,n,f] = await Promise.allSettled([
      refreshHeader ? loadHTML(siteURL('__partials/header/header.html',root)) : Promise.resolve(null),
      refreshHeader ? loadNav(root) : Promise.resolve(null),
      refreshFooter ? loadHTML(siteURL('__partials/footer/footer.html',root)) : Promise.resolve(null)
    ]);
    const hOK = h.status === 'fulfilled' && h.value !== null;
    const nOK = n.status === 'fulfilled' && n.value !== null;
    if (hOK && nOK) {
      const content = compose(h.value,n.value,root);
      if (hasNav(content)) { header.replaceChildren(content); mounted.header = mounted.nav = true; }
    } else if (hOK && !hasNav(header)) {
      header.replaceChildren(fragment(h.value,root)); mounted.header = true; mounted.nav = hasNav(header);
    } else if (nOK && !hasNav(header)) {
      header.append(fragment(n.value,root)); mounted.nav = hasNav(header);
    }
    if (f.status === 'fulfilled' && f.value !== null) { footer.replaceChildren(fragment(f.value,root)); mounted.footer = true; }
    const frame = {header:mounted.header,nav:hasNav(header),footer:mounted.footer};
    initNav(header);
    try { W.ZZXSite?.autoInit?.(); } catch (error) { console.warn('[ZZX autoInit]',error); }
    // Runtime markup follows the frame DOM. Pass 06 starts the HUD on the
    // frame event, so settle runtime before publishing readiness to consumers.
    // Credits are optional and run concurrently rather than blocking the HUD.
    const creditsJob = loadScriptOnce(siteURL('__partials/credits/credits.js',root),'data-zzx-credits');
    const runtime = await loadRuntime(root);
    const detail = {prefix,probePrefix,credits:{ok:null,pending:true},frame};
    W.__zzx_frame_ready = true; P.frameDetail = detail;
    dispatch('zzx:frame:ready',detail); dispatch('zzx:frame-ready',detail);
    const partial = {...detail,runtime}; P.partialDetail = partial; W.__zzx_partials_ready = true;
    dispatch('zzx:partials:ready',partial); dispatch('zzx:partials-ready',partial);
    const [credits,ticker] = await Promise.all([creditsJob,maybeLoadTickerFallback(root)]);
    detail.credits = partial.credits = credits;
    P.lastResults = {...partial,ticker}; P.prefix = prefix; P.probePrefix = probePrefix;
    completed = frame.header && frame.nav && frame.footer && runtime.ok && (ticker.ok || ticker.skipped);
    return P.lastResults;
  }
  function boot(options = {}) {
    if (job) return job;
    if (completed && !options.force) return Promise.resolve(P.lastResults);
    job = Promise.resolve().then(()=>run(options)).catch(error => { console.warn('[ZZX partials]',error); return {ok:false,error}; }).finally(() => { job = null; });
    return job;
  }
  P.boot = boot;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => boot(),{once:true}); else boot();
})();
