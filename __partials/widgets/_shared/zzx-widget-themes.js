/* ZZX Widget Themes v2 — validated, lazy, scoped JSON design tokens.
 * Persistence and slot ordering belong to widget-config/layout, not this service.
 * Theme files cannot supply arbitrary CSS, markup, selectors or executable code.
 */
(() => {
  'use strict';
  const W = window, D = document;
  if (W.ZZXWidgetThemes) return;
  const script = D.currentScript;
  const cache = new Map(), pending = new Map();
  const revisions = new WeakMap(), selections = new WeakMap(), ownership = new WeakMap();
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const validId = v => typeof v === 'string' && /^\d{3}-[a-z0-9-]{1,120}$/.test(v);
  const colors = ['accent','accent-alt','bg','bg-deep','bg-soft','text','muted','dim','error','border','border-soft','border-strong','up','down'];
  const defaults = Object.freeze({
    accent:'#c0d674','accent-alt':'#e6a42b',bg:'#171717','bg-deep':'#080808','bg-soft':'#222222',
    text:'#e5e7de',muted:'#b7bf9a',dim:'#999999',error:'#d67474',border:'#414141',
    'border-soft':'#303030','border-strong':'#414141',up:'#74c69d',down:'#e08080',
    'font-mono':'"IBMPlexMono",ui-monospace,monospace','font-display':'"AdultSwimFont",sans-serif',
    radius:'10px',padding:'.7rem',gap:'.6rem','control-height':'34px',columns:2,density:'comfortable'
  });
  const fonts = Object.freeze({plex:'"IBMPlexMono",ui-monospace,monospace',system:'ui-monospace,"Courier New",monospace',serif:'Georgia,"Times New Roman",serif',display:'"AdultSwimFont",sans-serif'});
  const aliases = Object.freeze({'font-title':'font-display',pad:'padding','line-2':'border-soft',surf:'bg-soft','c-title':'accent-alt','c-price':'accent','c-flow':'accent-alt','c-label':'muted','c-muted':'dim','c-up':'up','c-down':'down','surf-1':'bg','surf-2':'bg-deep',line:'border',r:'radius','r-sm':'radius',green:'accent',ochre:'accent-alt'});
  // Bridge the legacy widget tokens to the current shared stylesheet vocabulary.
  // These aliases are applied ONLY on the explicitly requested theme target.
  const bridges = Object.freeze({
    '--zzx-theme-green':'accent','--zzx-theme-ochre':'accent-alt',
    '--zzx-theme-bg0':'bg-deep','--zzx-theme-bg1':'bg','--zzx-theme-text':'text',
    '--zzx-theme-line':'border-strong','--zzx-theme-line-soft':'border-soft',
    '--zzx-theme-danger':'error','--zzx-theme-success':'up','--zzx-theme-text-weak':'dim',
    '--zzx-theme-font-body':'font-mono','--zzx-theme-font-title':'font-display',
    '--zzx-theme-font-mono':'font-mono','--zzx-theme-font-display':'font-display',
    '--zzx-theme-radius':'radius','--zzx-theme-padding':'padding','--zzx-theme-gap':'gap',
    '--zzx-theme-control-height':'control-height','--zzx-theme-panel':'bg-soft','--zzx-theme-muted':'muted',
    '--brand-green':'accent','--brand-amber':'accent-alt','--text':'text','--text-mute':'dim',
    '--text-muted':'muted','--text-weak':'muted','--muted':'muted','--surface':'bg-soft',
    '--surface-2':'bg','--surface-3':'bg-deep','--panel':'bg-soft','--line':'border-strong',
    '--line-soft':'border-soft','--focus':'accent-alt','--danger':'error'
  });
  let catalogPromise = null, resizePending = false;
  function directory() {
    const page = new URL(W.location.href);
    let dir;
    if (script?.src) dir = new URL('../themes/', script.src);
    else {
      const path = '/__partials/widgets/themes/';
      const helper = W.ZZXWidgetsCore?.url || W.ZZXAPI?.url;
      let resolved;
      if (helper) resolved = helper(path);
      else {
        const p = String(W.ZZX?.PREFIX || D.documentElement.getAttribute('data-zzx-prefix') || '').trim().replace(/\/+$/, '');
        if (p && (!/^\/(?!\/)[a-z0-9_./%~-]+$/i.test(p) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(p))) throw Error('Invalid theme repository prefix');
        resolved = p + path;
      }
      dir = new URL(resolved, page);
    }
    if (!/^https?:$/.test(dir.protocol) || dir.origin !== page.origin || dir.username || dir.password || !dir.pathname.endsWith('/themes/')) throw Error('Invalid local theme directory');
    return dir;
  }
  function themeURL(file) {
    const base = directory(), u = new URL(file, base);
    if (u.origin !== base.origin || u.pathname !== base.pathname + file || u.username || u.password) throw Error('Invalid theme URL');
    const version = D.querySelector('meta[name="asset-version"]')?.content?.trim();
    if (version) u.searchParams.set('v', version);
    return u;
  }
  async function json(file) {
    const u = themeURL(file), controller = new AbortController();
    const timer = W.setTimeout(() => controller.abort(), 10000);
    const limit = 262144;
    try {
      const r = await W.fetch(u.href, {signal:controller.signal,credentials:'same-origin',cache:'no-cache',redirect:'error'});
      if (!r.ok) throw Error('Theme HTTP ' + r.status);
      if (Number(r.headers?.get('content-length')) > limit) throw Error('Theme file too large');
      let body = '';
      if (r.body?.getReader && typeof TextDecoder === 'function') {
        const reader = r.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
        let bytes = 0;
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > limit) throw Error('Theme file too large');
            body += decoder.decode(chunk.value, {stream:true});
          }
          body += decoder.decode();
        } catch (e) { controller.abort(); throw e; }
        finally { reader.releaseLock(); }
      } else {
        body = await r.text();
        if (new TextEncoder().encode(body).byteLength > limit) throw Error('Theme file too large');
      }
      return JSON.parse(body);
    } finally { W.clearTimeout(timer); }
  }
  function catalog() {
    if (!catalogPromise) {
      catalogPromise = json('manifest.json').then(data => {
        if (!Array.isArray(data?.themes) || data.themes.length !== 256) throw Error('Expected 256 theme catalog entries');
        const ids = new Set();
        return Object.freeze(data.themes.map(x => {
          if (!record(x) || !validId(x.id) || x.file !== x.id + '.theme.json' || ids.has(x.id)) throw Error('Invalid theme catalog');
          ids.add(x.id);
          return Object.freeze({id:x.id,name:String(x.name ?? x.id).slice(0,120),file:x.file});
        }));
      }).catch(e => { catalogPromise = null; throw e; });
    }
    return catalogPromise;
  }
  function validate(raw) {
    if (!record(raw) || raw.schema !== 1 || !record(raw.colors)) throw Error('Unsupported theme schema');
    for (const key of ['fonts','style','layout']) if (raw[key] !== undefined && !record(raw[key])) throw Error('Invalid theme ' + key);
    const t = {...defaults};
    for (const key of colors) {
      if (!own(raw.colors,key)) continue;
      const v = raw.colors[key];
      if (typeof v !== 'string' || !/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(v)) throw Error('Invalid color: ' + key);
      t[key] = v;
    }
    for (const [key,dest] of [['body','font-mono'],['title','font-display']]) {
      const v = raw.fonts?.[key];
      if (v === undefined) continue;
      if (typeof v !== 'string' || !own(fonts,v)) throw Error('Invalid font: ' + key);
      t[dest] = fonts[v];
    }
    for (const [key,min,max,unit] of [['radius',0,24,'px'],['padding',.35,1.5,'rem'],['gap',.25,1.5,'rem'],['control-height',30,48,'px']]) {
      const v = raw.style?.[key];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw Error('Invalid style: ' + key);
      t[key] = v + unit;
    }
    if (raw.layout?.columns !== undefined) {
      if (![1,2,3].includes(raw.layout.columns)) throw Error('Invalid columns');
      t.columns = raw.layout.columns;
    }
    if (raw.layout?.density !== undefined) {
      if (!['compact','comfortable'].includes(raw.layout.density)) throw Error('Invalid density');
      t.density = raw.layout.density;
    }
    return Object.freeze(t);
  }
  function load(id = 'default') {
    if (id === 'default') return Promise.resolve(defaults);
    if (!validId(id)) return Promise.reject(Error('Unknown theme'));
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (pending.has(id)) return pending.get(id);
    const job = (async () => {
      const row = (await catalog()).find(x => x.id === id);
      if (!row) throw Error('Unknown theme');
      const theme = validate(await json(row.file));
      cache.set(id, theme);
      return theme;
    })().finally(() => { if (pending.get(id) === job) pending.delete(id); });
    pending.set(id,job);
    return job;
  }
  function resized() {
    if (resizePending) return;
    resizePending = true;
    const done = () => {resizePending = false; W.dispatchEvent(new Event('resize'));};
    if (typeof W.requestAnimationFrame === 'function') W.requestAnimationFrame(done);
    else W.setTimeout(done,0);
  }
  const readStyle = (target,key) => [target.style.getPropertyValue(key),target.style.getPropertyPriority(key)];
  const equal = (a,b) => a[0] === b[0] && a[1] === b[1];
  function restore(target) {
    const saved = ownership.get(target);
    if (!saved) return;
    for (const [key,row] of saved.styles) {
      if (!equal(readStyle(target,key),row.applied)) continue;
      if (row.before[0]) target.style.setProperty(key,...row.before);
      else target.style.removeProperty(key);
    }
    for (const [key,row] of saved.attrs) {
      if (target.getAttribute(key) !== row.applied) continue;
      if (row.before === null) target.removeAttribute(key);
      else target.setAttribute(key,row.before);
    }
    ownership.delete(target);
  }
  function write(target,id,theme) {
    // Restore only values still owned by this service; external edits survive.
    restore(target);
    const saved = {styles:new Map(),attrs:new Map()};
    ownership.set(target,saved);
    const tokens = new Map();
    for (const [key,value] of Object.entries(theme)) if (key !== 'columns' && key !== 'density') tokens.set('--zzx-'+key,value);
    for (const [alias,key] of Object.entries(aliases)) tokens.set('--zzx-'+alias,theme[key]);
    for (const [alias,key] of Object.entries(bridges)) tokens.set(alias,theme[key]);
    tokens.set('--zzx-detail-columns',String(theme.columns));
    if (target.matches('[data-hud-root]')) tokens.set('--zzx-columns',String(theme.columns));
    for (const [key,value] of tokens) {
      const before = readStyle(target,key);
      target.style.setProperty(key,value);
      saved.styles.set(key,{before,applied:readStyle(target,key)});
    }
    for (const [key,value] of [['data-widget-theme',id],['data-widget-density',theme.density]]) {
      const before = target.getAttribute(key);
      target.setAttribute(key,value);
      saved.attrs.set(key,{before,applied:value});
    }
  }
  async function apply(target,id = 'default') {
    if (!target?.style || !target.isConnected) return false;
    const revision = (revisions.get(target)||0)+1;
    revisions.set(target,revision);
    let theme;
    // A dashboard's default follows the site. Individual widgets retain a
    // separate explicit ZZX-default option as well as Follow dashboard.
    const followSite = id === 'default' && target.matches?.('[data-hud-root]');
    try { theme = id === 'inherit' || followSite ? null : await load(id); }
    catch (e) { if (revisions.get(target) !== revision || !target.isConnected) return false; throw e; }
    if (revisions.get(target) !== revision || !target.isConnected) return false;
    if (theme) write(target,id,theme);
    else restore(target);
    W.dispatchEvent(new CustomEvent('zzx:widget-theme',{detail:{id,target}}));
    resized();
    return true;
  }
  async function select(target,id = 'default',inherit = false) {
    if (!target || target.tagName !== 'SELECT') return false;
    const revision = (selections.get(target)||0)+1;
    selections.set(target,revision);
    let rows;
    try { rows = await catalog(); }
    catch (e) { if (selections.get(target) !== revision) return false; throw e; }
    if (selections.get(target) !== revision) return false;
    const fragment = D.createDocumentFragment();
    const option = (value,name) => {const o = D.createElement('option');o.value=value;o.textContent=name;fragment.append(o);};
    if (inherit) option('inherit','Follow dashboard');
    option('default',inherit ? 'ZZX default' : 'Follow site theme');
    for (const row of rows) option(row.id,row.name);
    target.replaceChildren(fragment);
    target.value = id;
    if (!target.value) target.value = inherit ? 'inherit' : 'default';
    return true;
  }
  W.ZZXWidgetThemes = Object.freeze({__version:2,catalog,load,apply,select,validate,defaults});
})();
