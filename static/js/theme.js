/* /static/js/theme.js — ZZX sitewide theme registry, Pass 07.
 * Local JSON only: static/colors/themes/*.theme.json. No remote CSS or fonts.
 * Public API and legacy event spellings retained. No HUD or DOM remounts.
 */
(function () {
  'use strict';
  const W = window, D = document, T = W.ZZXTheme = W.ZZXTheme || {};
  if (T.__registryReady) return;
  T.__registryReady = true;
  const owner = D.currentScript;
  const root = owner?.src ? new URL('../../', owner.src) : new URL(W.ZZX_BASE || '/', location.href);
  const directory = new URL('static/colors/themes/', root);
  const KEY = 'zzx.theme.selected';
  const BRAND = {bg0:'#000000',bg1:'#0b0b0b',panel:'#111111',line:'#2a2a2a',green:'#c0d674',ochre:'#e6a42b',muted:'#b7bf9a',text:'#e8e8e8'};
  const GOGGLES = {canvasBg:BRAND.bg0,frameBorder:BRAND.ochre,gridLine:'rgba(255,255,255,0.06)',tileGap:1,tileSize:4,cornerRadius:8,tiers:['#0b3d2e','#0f5a3f','#12724f','#168a61','#1aa374','#6aa92a','#b6a11c']};
  T.brand = T.brand || {...BRAND};
  T.widgets = T.widgets || {};
  T.widgets.mempoolGoggles = T.widgets.mempoolGoggles || {...GOGGLES,tiers:GOGGLES.tiers.slice()};
  const initialBrand = {...T.brand};
  const initialGoggles = {...T.widgets.mempoolGoggles};
  if (Array.isArray(initialGoggles.tiers)) initialGoggles.tiers = initialGoggles.tiers.slice();
  const brandKeys = new Set(Object.keys(BRAND));
  const catalog = new Map(), manual = new Map(), cache = new Map(), applied = new Map();
  const state = T.status = {catalog:'idle',selection:'idle',count:0,error:null};
  let listJob = null, revision = 0, catalogRevision = 0;
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const record = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const colorNames = Object.freeze({background:'bg0',bg:'bg0',surface:'panel',border:'line',accent:'ochre',amber:'ochre',gold:'ochre',primary:'green',secondary:'ochre',foreground:'text',fg:'text','text-muted':'muted','brand-green':'green','brand-amber':'ochre','brand-ochre':'ochre','accent-alt':'ochre'});
  const aliases = {
    bg0:['--bg0','--zzx-bg-deep','--zzx-surf-2'], bg1:['--bg1','--zzx-bg','--zzx-surf-1'],
    panel:['--panel','--zzx-bg-soft','--zzx-surf'], line:['--line','--zzx-line','--zzx-border','--zzx-border-strong'],
    green:['--brand-green','--zzx-accent','--zzx-c-price'], ochre:['--brand-amber','--accent-alt','--zzx-accent-alt','--zzx-c-title','--zzx-c-flow'],
    muted:['--muted','--zzx-muted','--zzx-c-muted'], text:['--text','--zzx-text'],
    'text-weak':['--text-weak','--zzx-dim','--zzx-c-label'], 'line-soft':['--line-soft','--zzx-line-2','--zzx-border-soft'],
    danger:['--danger','--zzx-error'], up:['--zzx-up','--zzx-c-up'], down:['--zzx-down','--zzx-c-down'],
    radius:['--zzx-radius','--zzx-r','--zzx-r-sm'], padding:['--zzx-padding','--zzx-pad'], gap:['--zzx-gap'],
    'font-mono':['--zzx-font-mono'], 'font-display':['--zzx-font-display'],
    'font-body':['--zzx-font-sans'], 'font-math':['--zzx-font-math'], 'header-rail':['--header-rail']
  };
  const styleProperties = {radius:'border-radius',gap:'gap',padding:'padding','header-rail':'max-width','font-size':'font-size','line-height':'line-height','font-weight':'font-weight','letter-spacing':'letter-spacing'};
  const styleNames = {'border-radius':'radius','spacing':'gap','max-width':'header-rail'};
  const fontNames = {mono:'font-mono',monospace:'font-mono','font-mono':'font-mono','mono-font':'font-mono',display:'font-display',heading:'font-display','font-display':'font-display',body:'font-body',sans:'font-body',ui:'font-body','font-family':'font-body','font-body':'font-body','font-sans':'font-body',math:'font-math','font-math':'font-math'};
  const keyName = key => String(key).replace(/([a-z0-9])([A-Z])/g,'$1-$2').toLowerCase();
  const validKey = key => /^[a-z][a-z0-9-]{0,60}$/.test(key) && !['constructor','prototype'].includes(key);
  function safeName(input) {
    const name = String(input ?? '').trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name) || name.includes('..')) throw Error('Invalid theme filename');
    const file = name.endsWith('.theme.json') ? name : name + '.theme.json';
    if (file.length > 128) throw Error('Theme filename too long');
    return file;
  }
  function readStorage() { try { return W.localStorage.getItem(KEY); } catch (_) { return null; } }
  function store(value) { try { if (value) W.localStorage.setItem(KEY,value); else W.localStorage.removeItem(KEY); } catch (_) {} }
  async function fetchJSON(url, refresh = false) {
    if (url.origin !== root.origin || !url.pathname.startsWith(directory.pathname)) throw Error('Non-local theme URL');
    const ac = new AbortController(), timer = W.setTimeout(() => ac.abort(),7000);
    try {
      const request = new URL(url);
      const version = D.querySelector('meta[name="asset-version"]')?.content.trim();
      if (version) request.searchParams.set('v',version);
      const response = await fetch(request,{cache:refresh?'reload':'no-cache',signal:ac.signal,credentials:'same-origin',redirect:'error'});
      if (!response.ok) throw Error('Theme HTTP ' + response.status);
      const data = await response.text();
      if (data.length > 2_000_000) throw Error('Theme JSON exceeds size limit');
      return JSON.parse(data);
    } finally { W.clearTimeout(timer); }
  }
  function register(target, entry, fallbackId) {
    const obj = record(entry);
    const raw = typeof entry === 'string' ? entry : obj.file || obj.filename || obj.path || obj.src || obj.id || fallbackId;
    if (!raw) return;
    let file;
    try { file = safeName(String(raw).replace(/^(?:\.\/|\/?static\/colors\/themes\/)/,'')); } catch (_) { return; }
    const id = String(obj.id || fallbackId || file.slice(0,-11));
    if (!id || id.length > 128 || /[\x00-\x1f\x7f]/.test(id)) return;
    const name = String(obj.name || obj.label || obj.title || id).slice(0,256);
    target.set(id,{id,file,name});
  }
  function ingest(data,target) {
    const entries = Array.isArray(data) ? data : data?.themes ?? data?.files ?? data?.entries ?? data?.items ?? data;
    if (Array.isArray(entries)) entries.forEach(e => register(target,e));
    else for (const [id,e] of Object.entries(record(entries))) {
      if (typeof e === 'string' || (e && typeof e === 'object' && !Array.isArray(e))) register(target,e,id);
    }
  }
  function snapshot() { return [...catalog.values()].map(e => ({...e})); }
  function registerThemes(data) {
    ingest(data,manual); for (const [id,e] of manual) catalog.set(id,e);
    state.count = catalog.size; return snapshot();
  }
  function listThemes({refresh = false} = {}) {
    if (listJob && !refresh) return listJob.then(() => snapshot());
    const ticket = ++catalogRevision;
    state.catalog = 'loading';
    const job = (async () => {
      const discovered = new Map();
      // Try conventional static manifests in priority order. Never guess 256 filenames.
      for (const name of ['manifest.json','index.json','themes.json','theme-index.json']) {
        try { ingest(await fetchJSON(new URL(name,directory),refresh),discovered); if (discovered.size) break; } catch (_) {}
      }
      if (ticket === catalogRevision) {
        if (discovered.size) { catalog.clear(); for (const [id,e] of discovered) catalog.set(id,e); }
        for (const [id,e] of manual) catalog.set(id,e);
        state.count = catalog.size;
        state.catalog = discovered.size ? 'ready' : catalog.size ? 'cached' : 'unavailable';
        // Refresh invalidates file cache only after successful discovery.
        if (refresh && discovered.size) cache.clear();
      }
      return snapshot();
    })();
    listJob = job;
    job.then(() => { if (listJob === job && state.catalog === 'unavailable') listJob = null; }, () => { if (listJob === job) listJob = null; });
    return job;
  }
  function cssValue(value,property) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const v = String(value).trim();
    // Block CSS rule injection, escaped function names, network references and CSS-wide keywords.
    if (!v || v.length > 256 || /[;{}<>\\\x00-\x1f]|\/\*|url\s*\(|@|expression\s*\(|!important|\b(?:var|env|attr)\s*\(/i.test(v) || /^(inherit|initial|unset|revert|revert-layer)$/i.test(v)) return null;
    return W.CSS?.supports(property,v) ? v : null;
  }
  function styleValue(value,key) {
    const property = styleProperties[key];
    if (!property) return null;
    const unitless = key === 'line-height' || key === 'font-weight';
    const v = typeof value === 'number' && !unitless ? value+'px' : value;
    // Limit layout tokens to scalar/short length lists, not arbitrary CSS expressions.
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    if (!/^(?:-?\d+(?:\.\d+)?(?:px|rem|em|%|ch|vw)?)(?:\s+-?\d+(?:\.\d+)?(?:px|rem|em|%|ch|vw)?){0,3}$/.test(String(v).trim())) return null;
    return cssValue(v,property);
  }
  function tokens(data) {
    const result = new Map();
    function addColor(raw,value) {
      const normalized = keyName(raw), key = own(colorNames,normalized) ? colorNames[normalized] : normalized;
      // Unknown color keys remain namespaced and cannot override layout/font tokens.
      if (!validKey(key) || own(styleProperties,key) || key.startsWith('font-')) return;
      const v = cssValue(value,'color'); if (v) result.set(key,v);
    }
    function addFont(raw,value) {
      const normalized = keyName(raw), key = own(fontNames,normalized) ? fontNames[normalized] : null;
      const v = key && cssValue(value,'font-family'); if (v) result.set(key,v);
    }
    function addStyle(raw,value) {
      const normalized = keyName(raw), key = own(styleNames,normalized) ? styleNames[normalized] : normalized;
      if (!own(styleProperties,key)) return;
      const v = styleValue(value,key); if (v) result.set(key,v);
    }
    for (const group of [data.palette,data.colors,data.brand]) for (const [k,v] of Object.entries(record(group))) addColor(k,v);
    for (const key of brandKeys) if (own(data,key)) addColor(key,data[key]);
    for (const group of [data.typography,data.fonts]) for (const [k,v] of Object.entries(record(group))) { addFont(k,v); addStyle(k,v); }
    for (const group of [data.style,data.styles,data.layout]) for (const [k,v] of Object.entries(record(group))) addStyle(k,v);
    for (const group of [data.variables,data.tokens]) for (const [raw,v] of Object.entries(record(group))) {
      let key = keyName(raw.replace(/^--(?:zzx-theme-)?/,''));
      if (key.startsWith('zzx-font-')) key = key.slice(4);
      if (!validKey(key)) continue;
      if (own(fontNames,key)) addFont(key,v);
      else if (own(styleProperties,key) || own(styleNames,key)) addStyle(key,v);
      else addColor(key,v);
    }
    return result;
  }
  function widgetValues(data) {
    const g = record(data.widgets?.mempoolGoggles), out = {};
    for (const key of ['canvasBg','frameBorder','gridLine']) { const v = cssValue(g[key],'color'); if (v) out[key] = v; }
    for (const key of ['tileGap','tileSize','cornerRadius']) if (Number.isFinite(g[key]) && g[key] >= (key === 'tileSize' ? 1 : 0) && g[key] <= 128) out[key] = g[key];
    if (Array.isArray(g.tiers) && g.tiers.length && g.tiers.length <= 256 && g.tiers.every(v => cssValue(v,'color'))) out.tiers = g.tiers.slice();
    return out;
  }
  function restore() {
    const s = D.documentElement.style;
    for (const [key,old] of applied) { if (old.value) s.setProperty(key,old.value,old.priority); else s.removeProperty(key); }
    applied.clear();
    for (const key of brandKeys) if (!own(initialBrand,key)) delete T.brand[key];
    Object.assign(T.brand,initialBrand);
    Object.assign(T.widgets.mempoolGoggles,initialGoggles);
    if (Array.isArray(initialGoggles.tiers)) T.widgets.mempoolGoggles.tiers = initialGoggles.tiers.slice();
  }
  function setVar(key,value) {
    const s = D.documentElement.style;
    if (!applied.has(key)) applied.set(key,{value:s.getPropertyValue(key),priority:s.getPropertyPriority(key)});
    s.setProperty(key,value);
  }
  function emit(detail) {
    for (const name of ['zzx:theme:change','zzx:theme-change']) W.dispatchEvent(new CustomEvent(name,{detail}));
  }
  async function resolveFile(id) {
    const key = String(id);
    if (catalog.has(key)) return catalog.get(key).file;
    // Known explicit filenames take the direct route; named IDs can use manifests.
    let file; try { file = safeName(key); } catch (_) {}
    if (key.endsWith('.theme.json') && file) return file;
    await listThemes();
    return catalog.get(key)?.file || file || safeName(key);
  }
  async function loadTheme(id,{refresh = false} = {}) {
    const file = await resolveFile(id);
    if (refresh) cache.delete(file);
    if (!cache.has(file)) {
      const p = fetchJSON(new URL(file,directory),refresh).then(data => {
        if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Invalid theme JSON');
        return data;
      });
      cache.set(file,p); p.catch(() => { if (cache.get(file) === p) cache.delete(file); });
    }
    // Never give callers a mutable reference into the cache.
    return JSON.parse(JSON.stringify(await cache.get(file)));
  }
  async function applyTheme(id,{persist = true,refresh = false} = {}) {
    const ticket = ++revision;
    state.selection = 'loading'; state.error = null;
    try {
      const data = await loadTheme(id,{refresh}), values = tokens(data), goggles = widgetValues(data);
      if (ticket !== revision) return false;
      if (!values.size && !Object.keys(goggles).length) throw Error('Theme has no supported tokens: ' + id);
      restore();
      for (const [key,value] of values) {
        setVar('--zzx-theme-'+key,value);
        for (const alias of aliases[key] || []) setVar(alias,value);
        if (brandKeys.has(key)) T.brand[key] = value;
      }
      const widget = T.widgets.mempoolGoggles;
      widget.canvasBg = T.brand.bg0 || BRAND.bg0;
      widget.frameBorder = T.brand.ochre || BRAND.ochre;
      Object.assign(widget,goggles);
      T.current = String(id); T.currentTheme = data;
      D.documentElement.dataset.zzxTheme = T.current;
      if (persist) store(T.current);
      state.selection = 'ready';
      emit({id:T.current,theme:data,tokens:Object.fromEntries(values)});
      return true;
    } catch (error) {
      if (ticket !== revision) return false;
      state.selection = 'error'; state.error = String(error?.message || error);
      throw error;
    }
  }
  function resetTheme({persist = true} = {}) {
    ++revision; restore(); T.current = null; T.currentTheme = null;
    delete D.documentElement.dataset.zzxTheme;
    if (persist) store(null);
    state.selection = 'idle'; state.error = null;
    emit({id:null,theme:null,tokens:{}});
  }
  Object.assign(T,{directory:directory.href,registerThemes,listThemes,loadTheme,applyTheme,resetTheme});
  T.ready = (async () => {
    const saved = readStorage();
    if (saved) try { await applyTheme(saved,{persist:false}); } catch (error) { console.warn('[ZZX theme] Saved theme unavailable:',error); }
    return T;
  })();
  W.addEventListener('storage',e => {
    if (e.key !== KEY && e.key !== null) return;
    try { if (e.storageArea && e.storageArea !== W.localStorage) return; } catch (_) { return; }
    if (!e.newValue) resetTheme({persist:false});
    else applyTheme(e.newValue,{persist:false}).catch(error => console.warn('[ZZX theme]',error));
  });
})();
