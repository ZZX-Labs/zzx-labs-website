// ZZX theme registry. Local JSON only, no injected stylesheets or remote fonts.
(function () {
  'use strict';
  const W = window, D = document, T = W.ZZXTheme = W.ZZXTheme || {};
  if (T.__registryReady) return;
  T.__registryReady = true;
  const owner = D.currentScript;
  const root = owner?.src ? new URL('../../',owner.src) : new URL('/',location.href);
  const directory = new URL('static/colors/themes/',root);
  const BRAND = {bg0:'#000000',bg1:'#0b0b0b',panel:'#111111',line:'#2a2a2a',green:'#c0d674',ochre:'#e6a42b',muted:'#b7bf9a'};
  T.brand = T.brand || {...BRAND}; T.widgets = T.widgets || {};
  T.widgets.mempoolGoggles = T.widgets.mempoolGoggles || {canvasBg:BRAND.bg0,frameBorder:BRAND.ochre,gridLine:'rgba(255,255,255,0.06)',tileGap:1,tileSize:4,cornerRadius:8,tiers:['#0b3d2e','#0f5a3f','#12724f','#168a61','#1aa374','#6aa92a','#b6a11c']};
  const initialBrand = {...T.brand}, initialGoggles = {...T.widgets.mempoolGoggles};
  const KEY = 'zzx.theme.selected', catalog = new Map(), cache = new Map(), applied = new Map();
  const colorNames = {background:'bg0',bg:'bg0',surface:'panel',border:'line',accent:'ochre',amber:'ochre',gold:'ochre',primary:'green',secondary:'ochre',foreground:'text',fg:'text',textMuted:'muted','text-muted':'muted'};
  const brandKeys = new Set(['bg0','bg1','panel','line','green','ochre','muted','text']);
  const aliases = {'bg0':['--bg0'],'bg1':['--bg1'],'panel':['--panel'],'line':['--line'],'green':['--brand-green'],'ochre':['--brand-amber'],'muted':['--muted'],'text':['--text'],'font-mono':['--zzx-font-mono'],'font-display':['--zzx-font-display']};
  let listJob, revision = 0;
  function safeName(input) { const name = String(input || '').trim(); if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name) || name.includes('..')) throw Error('Invalid theme filename'); return name.endsWith('.theme.json') ? name : name + '.theme.json'; }
  function themeURL(file) { return new URL(safeName(file),directory); }
  function readStorage() { try { return W.localStorage.getItem(KEY); } catch (_) { return null; } }
  function store(value) { try { if (value) W.localStorage.setItem(KEY,value); else W.localStorage.removeItem(KEY); } catch (_) {} }
  async function fetchJSON(url) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(),7000);
    try { const r = await fetch(url,{cache:'no-cache',signal:ac.signal}); if (!r.ok) throw Error('Theme HTTP ' + r.status); return await r.json(); } finally { clearTimeout(timer); }
  }
  function register(entry,id) {
    const raw = typeof entry === 'string' ? entry : entry?.file || entry?.filename || entry?.path || entry?.src || entry?.id || id;
    if (!raw) return;
    let file; try { file = safeName(String(raw).replace(/^(?:\.\/|\/?static\/colors\/themes\/)/,'')); } catch (_) { return; }
    const key = typeof entry === 'object' && entry?.id ? String(entry.id) : id || file.slice(0,-11);
    catalog.set(key,{id:key,file,name:typeof entry === 'object' && entry?.name ? String(entry.name) : key});
  }
  function ingest(data) {
    const entries = Array.isArray(data) ? data : data?.themes || data?.files || data?.entries || data?.items || data;
    if (Array.isArray(entries)) entries.forEach(e => register(e));
    else if (entries && typeof entries === 'object') Object.entries(entries).forEach(([id,e]) => { if (typeof e === 'string' || (e && typeof e === 'object')) register(e,id); });
  }
  async function listThemes({refresh = false} = {}) {
    if (listJob && !refresh) return listJob;
    listJob = (async () => {
      // No assumed numbering convention. Discover existing manifests, or register explicit filenames.
      for (const name of ['manifest.json','index.json','themes.json','theme-index.json']) {
        try { ingest(await fetchJSON(new URL(name,directory))); if (catalog.size) break; } catch (_) {}
      }
      return [...catalog.values()];
    })();
    return listJob;
  }
  function cssValue(value,kind) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const v = String(value).trim();
    if (!v || v.length > 256 || /[;{}<>\\]|url\s*\(|@import|expression\s*\(|!important/i.test(v)) return null;
    const property = kind === 'color' ? 'color' : kind === 'font' ? 'font-family' : 'border-radius';
    return W.CSS?.supports(property,v) ? v : null;
  }
  function tokens(data) {
    const result = new Map(), colors = {...(data.palette || {}),...(data.colors || {}),...(data.brand || {})};
    for (const key of brandKeys) if (data[key] !== undefined) colors[key] = data[key];
    for (const [raw,value] of Object.entries(colors)) {
      const key = colorNames[raw] || raw;
      if (!/^[a-z][a-z0-9-]{0,60}$/i.test(key)) continue;
      const v = cssValue(value,'color'); if (v) result.set(key,v);
    }
    const fonts = {...(data.typography || {}),...(data.fonts || {})};
    for (const [key,value] of Object.entries({mono:fonts.mono || fonts.monospace || fonts.fontMono || fonts['font-mono'],display:fonts.display || fonts.heading || fonts.fontDisplay || fonts['font-display'],body:fonts.body || fonts.sans || fonts.fontFamily})) {
      const v = cssValue(value,'font'); if (v) result.set('font-' + key,v);
    }
    const style = {...(data.style || {}),...(data.styles || {}),...(data.layout || {})};
    for (const [key,property] of Object.entries({radius:'border-radius',gap:'gap',padding:'padding','header-rail':'max-width','font-size':'font-size'})) {
      const raw = style[key] ?? (key === 'radius' ? style.borderRadius : undefined);
      if (raw === undefined) continue;
      const v = typeof raw === 'number' ? raw + 'px' : String(raw).trim();
      if (/^(?:\d+(?:\.\d+)?(?:px|rem|em|%)|0)(?:\s+\d+(?:\.\d+)?(?:px|rem|em|%)){0,3}$/.test(v) && W.CSS?.supports(property,v)) result.set(key,v);
    }
    // Support explicit CSS custom-property maps without accepting arbitrary CSS rules.
    for (const [raw,value] of Object.entries({...data.variables,...data.tokens})) {
      const key = raw.replace(/^--(?:zzx-theme-)?/,'');
      if (!/^[a-z][a-z0-9-]{0,60}$/i.test(key)) continue;
      const v = cssValue(value,key.startsWith('font-') ? 'font' : 'color'); if (v) result.set(key,v);
    }
    return result;
  }
  function restore() {
    const s = D.documentElement.style;
    for (const [key,old] of applied) { if (old.value) s.setProperty(key,old.value,old.priority); else s.removeProperty(key); }
    applied.clear();
    for (const key of brandKeys) if (!(key in initialBrand)) delete T.brand[key];
    Object.assign(T.brand,initialBrand); Object.assign(T.widgets.mempoolGoggles,initialGoggles);
  }
  function setVar(key,value) { const s = D.documentElement.style; if (!applied.has(key)) applied.set(key,{value:s.getPropertyValue(key),priority:s.getPropertyPriority(key)}); s.setProperty(key,value); }
  function emit(detail) { W.dispatchEvent(new CustomEvent('zzx:theme:change',{detail})); W.dispatchEvent(new CustomEvent('zzx:theme-change',{detail})); }
  async function loadTheme(id) {
    const found = catalog.get(String(id)); const file = found?.file || safeName(id);
    if (!cache.has(file)) { const pending = fetchJSON(themeURL(file)).then(data => { if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Invalid theme JSON'); return data; }); cache.set(file,pending); pending.catch(() => cache.delete(file)); }
    return cache.get(file);
  }
  async function applyTheme(id,{persist = true} = {}) {
    const ticket = ++revision, data = await loadTheme(id), values = tokens(data);
    if (!values.size) throw Error('Theme has no supported tokens: ' + id);
    if (ticket !== revision) return false;
    restore();
    for (const [key,value] of values) {
      setVar('--zzx-theme-' + key,value);
      for (const alias of aliases[key] || []) setVar(alias,value);
      if (key === 'header-rail') setVar('--header-rail',value);
      if (brandKeys.has(key)) T.brand[key] = value;
    }
    T.widgets.mempoolGoggles.canvasBg = T.brand.bg0; T.widgets.mempoolGoggles.frameBorder = T.brand.ochre;
    const g = data.widgets?.mempoolGoggles;
    if (g && typeof g === 'object') {
      for (const key of ['canvasBg','frameBorder','gridLine']) { const v = cssValue(g[key],'color'); if (v) T.widgets.mempoolGoggles[key] = v; }
      for (const key of ['tileGap','tileSize','cornerRadius']) if (Number.isFinite(g[key]) && g[key] >= 0 && g[key] <= 128) T.widgets.mempoolGoggles[key] = g[key];
      if (Array.isArray(g.tiers) && g.tiers.length && g.tiers.every(v => cssValue(v,'color'))) T.widgets.mempoolGoggles.tiers = g.tiers.slice();
    }
    T.current = String(id); D.documentElement.dataset.zzxTheme = T.current; if (persist) store(T.current); emit({id:T.current,theme:data,tokens:Object.fromEntries(values)}); return true;
  }
  function resetTheme({persist = true} = {}) { ++revision; restore(); T.current = null; delete D.documentElement.dataset.zzxTheme; if (persist) store(null); emit({id:null,theme:null}); }
  Object.assign(T,{directory:directory.href,registerThemes:ingest,listThemes,loadTheme,applyTheme,resetTheme});
  T.ready = (async () => { const saved = readStorage(); if (saved) { try { await applyTheme(saved,{persist:false}); } catch (_) { await listThemes(); try { await applyTheme(saved,{persist:false}); } catch (error) { console.warn('[ZZX theme]',error); } } } return T; })();
  W.addEventListener('storage',e => { if (e.key === KEY) { if (!e.newValue) resetTheme({persist:false}); else applyTheme(e.newValue,{persist:false}).catch(error => console.warn('[ZZX theme]',error)); } });
})();
