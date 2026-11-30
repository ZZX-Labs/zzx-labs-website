/* Portable UI preferences. Files contain data, never selectors, scripts or HTML. */
(function () {
  'use strict';
  const W = window, D = document;
  if (W.ZZXWidgetConfig) return;
  const SCHEMA = 'zzx.widgets.config', VERSION = 1, MAX_BYTES = 2 * 1024 * 1024;
  const prefix = String(W.ZZX?.PREFIX || '').replace(/\/+$/, '');
  const KEY = 'zzx.widgets.config.v1:' + prefix;
  const slots = () => [...D.querySelectorAll('[data-hud-root] .btc-slot[data-widget]')];
  const rootOf = slot => [...slot.children].find(e => e.hasAttribute('data-widget-root'));
  const idOK = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(id);
  const themeOK = id => id === 'default' || id === 'inherit' || /^\d{3}-[a-z0-9-]+$/.test(id);
  const FONTS = Object.freeze({plex:'"IBMPlexMono",ui-monospace,monospace',system:'ui-monospace,"Courier New",monospace',serif:'Georgia,"Times New Roman",serif',display:'"AdultSwimFont",sans-serif'});
  const adapters = new Map(), applied = new WeakMap(), toolbarHosts = new WeakSet(), fontPickers = new Set();
  let profile = empty(), saving = null, queued = false, applying = 0, storageOK = true, importRevision = 0;
  function empty() { return {schema:SCHEMA, version:VERSION, layout:{}, fonts:{dashboard:{}, widgets:{}}, modules:{}}; }
  function object(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function safeTree(value, depth = 0) {
    if (depth > 16) throw Error('Configuration nesting is too deep');
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'string') { if (value.length > 32768) throw Error('Configuration value is too long'); return; }
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw Error('Invalid configuration number'); return; }
    if (!object(value) && !Array.isArray(value)) throw Error('Invalid configuration value');
    if (Object.keys(value).length > 4096) throw Error('Configuration contains too many entries');
    for (const [k,v] of Object.entries(value)) {
      if (['__proto__','prototype','constructor'].includes(k)) throw Error('Unsafe configuration property');
      safeTree(v, depth + 1);
    }
  }
  function validate(raw) {
    if (typeof raw === 'string') {
      if (new TextEncoder().encode(raw).length > MAX_BYTES) throw Error('Configuration exceeds 2 MiB');
      raw = JSON.parse(raw);
    }
    safeTree(raw);
    if (!object(raw) || raw.schema !== SCHEMA || raw.version !== VERSION) throw Error('Unsupported widget configuration');
    if (new TextEncoder().encode(JSON.stringify(raw)).length > MAX_BYTES) throw Error('Configuration exceeds 2 MiB');
    const out = empty(), layout = raw.layout;
    if (!object(layout)) throw Error('Layout is missing');
    if (!Array.isArray(layout.order) || layout.order.length > 512 || layout.order.some(id => !idOK(id)) || new Set(layout.order).size !== layout.order.length) throw Error('Invalid widget order');
    out.layout = {version:1, order:[...layout.order], theme:layout.theme || 'default'};
    if (!themeOK(out.layout.theme) || out.layout.theme === 'inherit') throw Error('Invalid dashboard theme');
    for (const k of ['visible','collapsed','macros','visualOnly','themes']) {
      if (layout[k] !== undefined && !object(layout[k])) throw Error('Invalid layout ' + k);
      out.layout[k] = {};
      for (const [id,v] of Object.entries(layout[k] || {})) {
        if (!idOK(id) || (k === 'themes' ? typeof v !== 'string' || !themeOK(v) : typeof v !== 'boolean')) throw Error('Invalid widget ' + k);
        out.layout[k][id] = v;
      }
    }
    // The manager itself must remain reachable after an imported preset.
    out.layout.visible['bitcoin-ticker'] = true;
    function fonts(value) {
      if (!object(value)) throw Error('Invalid font settings');
      const f = {};
      for (const [k,v] of Object.entries(value)) {
        if (!['body','title'].includes(k) || !Object.hasOwn(FONTS,v)) throw Error('Unknown font choice');
        f[k] = v;
      }
      return f;
    }
    if (raw.fonts !== undefined) {
      if (!object(raw.fonts)) throw Error('Invalid fonts');
      out.fonts.dashboard = fonts(raw.fonts.dashboard || {});
      if (!object(raw.fonts.widgets || {})) throw Error('Invalid widget fonts');
      for (const [id,v] of Object.entries(raw.fonts.widgets || {})) {
        if (!idOK(id)) throw Error('Invalid font widget');
        out.fonts.widgets[id] = fonts(v);
      }
    }
    if (!object(raw.modules) || Object.keys(raw.modules).length > 512) throw Error('Invalid widget settings');
    for (const [id,settings] of Object.entries(raw.modules)) {
      if (!idOK(id) || !object(settings)) throw Error('Invalid widget settings');
      const m = {controls:[], sections:{}};
      if (!Array.isArray(settings.controls || []) || (settings.controls || []).length > 512) throw Error('Too many widget controls');
      const seen = new Set();
      for (const row of settings.controls || []) {
        if (!object(row) || typeof row.key !== 'string' || !row.key || row.key.length > 512 || seen.has(row.key)) throw Error('Invalid control identity');
        if (!['select','range','number','color','checkbox','radio','search','setting'].includes(row.kind)) throw Error('Unsupported control type');
        if (['checkbox','radio'].includes(row.kind) ? typeof row.value !== 'boolean' : typeof row.value !== 'string' || row.value.length > 8192) throw Error('Invalid control value');
        if (['range','number'].includes(row.kind) && (row.value.trim() || row.kind === 'range') && (!row.value.trim() || !Number.isFinite(Number(row.value)))) throw Error('Invalid numeric control value');
        if (row.kind === 'color' && !/^#[a-f0-9]{6}$/i.test(row.value)) throw Error('Invalid color control value');
        seen.add(row.key); m.controls.push({key:row.key, kind:row.kind, value:row.value});
      }
      if (!object(settings.sections || {})) throw Error('Invalid section settings');
      for (const [key,v] of Object.entries(settings.sections || {})) {
        if (!key || key.length > 512 || typeof v !== 'boolean') throw Error('Invalid section state');
        m.sections[key] = v;
      }
      if (settings.custom !== undefined) m.custom = JSON.parse(JSON.stringify(settings.custom));
      out.modules[id] = m;
    }
    return out;
  }
  function identity(node) {
    const explicit = node.getAttribute('data-widget-setting');
    if (explicit) return 'setting:' + explicit;
    const attrs = [...node.attributes].filter(a => a.name.startsWith('data-') && !/^data-(?:adjusting|widget-(?:ui|macro|setting)|zzx-mounted)/.test(a.name));
    const stable = attrs.sort((a,b) => a.name.localeCompare(b.name)).map(a => a.name + '=' + a.value).join('|');
    return node.tagName.toLowerCase() + ':' + (stable || node.getAttribute('name') || node.getAttribute('aria-label') || node.id || 'anonymous');
  }
  function entries(root, selector) {
    const counts = new Map(), map = new Map();
    for (const node of root.querySelectorAll(selector)) {
      const base = identity(node), count = counts.get(base) || 0;
      counts.set(base,count + 1); map.set(base + ':' + count,node);
    }
    return map;
  }
  function kind(node) {
    if (node.matches('select')) return 'select';
    if (node.matches('input') && ['range','number','color','checkbox','radio','search'].includes(node.type)) return node.type;
    if (node.hasAttribute('data-widget-setting') && node.matches('input:not([type=password],[type=file],[type=hidden]),textarea')) return 'setting';
    return null;
  }
  const controlMap = root => entries(root,'input,select,textarea');
  function captureModule(id, root) {
    const settings = {controls:[], sections:{}};
    for (const [key,node] of controlMap(root)) {
      const type = kind(node);
      if (!type || node.closest('[data-widget-config-toolbar]')) continue;
      const pending = profile.modules[id]?.controls?.find(row => row.key === key);
      if (pending && !applied.get(root)?.has(key)) { settings.controls.push(pending); continue; }
      settings.controls.push({key, kind:type, value:['checkbox','radio'].includes(type) ? node.checked : node.value});
    }
    for (const row of profile.modules[id]?.controls || []) if (!settings.controls.some(x => x.key === row.key)) settings.controls.push(row);
    for (const [key,node] of entries(root,'details')) settings.sections[key] = node.open;
    const adapter = adapters.get(id);
    if (adapter) settings.custom = adapter.capture();
    else if (profile.modules[id]?.custom !== undefined) settings.custom = profile.modules[id].custom;
    return settings;
  }
  function capture() {
    const out = JSON.parse(JSON.stringify(profile));
    out.layout = W.ZZXWidgetLayout?.state() || out.layout;
    for (const item of W.ZZXWidgetLayout?.items() || []) out.modules[item.id] ||= {controls:[],sections:{}};
    for (const slot of slots()) {
      const id = slot.dataset.widget, root = rootOf(slot);
      if (root && (slot.dataset.widgetInit === 'ready' || root.dataset.zzxMounted === '1')) out.modules[id] = captureModule(id,root);
    }
    return out;
  }
  function persist() {
    try { W.localStorage.setItem(KEY,JSON.stringify(profile)); storageOK = true; }
    catch (_) { storageOK = false; }
  }
  function remember() {
    if (applying) return;
    W.clearTimeout(saving);
    saving = W.setTimeout(() => { profile = capture(); persist(); },250);
  }
  function applyFonts() {
    for (const picker of fontPickers) if (!picker.select.isConnected) fontPickers.delete(picker);
    function set(target,fonts) {
      for (const [field,key] of [['body','--zzx-user-font-body'],['title','--zzx-user-font-title']]) {
        if (fonts?.[field]) target.style.setProperty(key,FONTS[fonts[field]]);
        else target.style.removeProperty(key);
      }
    }
    for (const rail of D.querySelectorAll('[data-hud-root]')) set(rail,profile.fonts.dashboard);
    for (const slot of slots()) set(slot,profile.fonts.widgets[slot.dataset.widget]);
  }
  function applyModule(slot) {
    const id = slot.dataset.widget, root = rootOf(slot), settings = profile.modules[id];
    if (!root || !settings || (slot.dataset.widgetInit !== 'ready' && root.dataset.zzxMounted !== '1')) return;
    let done = applied.get(root); if (!done) applied.set(root,done = new Set());
    applying++;
    try {
      for (const row of settings.controls) {
        if (done.has(row.key)) continue;
        // Rebuild after every setting: dependent controls may have been replaced.
        const node = controlMap(root).get(row.key);
        if (!node || node.disabled || kind(node) !== row.kind) continue;
        if (row.kind === 'select' && ![...node.options].some(o => o.value === row.value && !o.disabled)) continue;
        if (['range','number'].includes(row.kind) && !(row.kind === 'number' && row.value === '')) {
          const value = Number(row.value);
          if (!row.value.trim() || !Number.isFinite(value) || (node.min !== '' && value < Number(node.min)) || (node.max !== '' && value > Number(node.max))) { done.add(row.key); continue; }
        }
        done.add(row.key);
        const boolean = ['checkbox','radio'].includes(row.kind), before = boolean ? node.checked : node.value;
        if (boolean) node.checked = row.value; else node.value = row.value;
        if (before !== (boolean ? node.checked : node.value)) {
          node.dispatchEvent(new Event('input',{bubbles:true}));
          node.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
      for (const [key,node] of entries(root,'details')) if (!done.has('@section:' + key) && Object.hasOwn(settings.sections,key)) { done.add('@section:' + key); if (node.open !== settings.sections[key]) node.open = settings.sections[key]; }
      const adapter = adapters.get(id);
      if (adapter && settings.custom !== undefined && !done.has('@custom')) { done.add('@custom'); adapter.apply(adapter.validate(settings.custom)); }
    } catch (error) {
      W.dispatchEvent(new CustomEvent('zzx:widget-config-error',{detail:{id,message:String(error.message || error)}}));
    } finally { applying--; }
  }
  function restoreMounted() {
    queued = false; applyFonts(); for (const slot of slots()) applyModule(slot);
  }
  function scheduleRestore() { if (!queued) { queued = true; W.requestAnimationFrame(restoreMounted); } }
  async function importConfig(raw) {
    const revision = ++importRevision;
    const next = validate(raw);
    // Validate every selected theme and adapter before changing preferences.
    const themes = new Set([next.layout.theme,...Object.values(next.layout.themes)].filter(x => x !== 'inherit'));
    if (W.ZZXWidgetThemes) await Promise.all([...themes].map(id => W.ZZXWidgetThemes.load(id)));
    if (revision !== importRevision) throw Error('Superseded by a newer configuration');
    for (const [id,adapter] of adapters) if (next.modules[id]?.custom !== undefined) adapter.validate(next.modules[id].custom);
    applying++;
    try {
      W.clearTimeout(saving); profile = next;
      for (const slot of slots()) { const root = rootOf(slot); if (root) applied.delete(root); }
      W.ZZXWidgetLayout?.restore(next.layout);
      persist(); restoreMounted();
    } finally { applying--; }
    W.dispatchEvent(new CustomEvent('zzx:widget-config-loaded',{detail:{storageOK,widgets:Object.keys(profile.modules).length}}));
    return {storageOK, widgets:Object.keys(profile.modules).length};
  }
  function exportConfig() {
    profile = capture(); persist();
    return JSON.stringify({...profile,exportedAt:new Date().toISOString()},null,2) + '\n';
  }
  function download() {
    const blob = new Blob([exportConfig()],{type:'application/json'}), url = URL.createObjectURL(blob), a = D.createElement('a');
    a.href = url; a.download = 'zzx-widgets.config.json'; D.body.append(a); a.click(); a.remove();
    W.setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function fontControls(host, widgetId = null) {
    for (const [field,label] of [['body','Body font'],['title','Title font']]) {
      const wrap = D.createElement('label'), select = D.createElement('select'); wrap.textContent = label;
      select.setAttribute('aria-label',(widgetId || 'Dashboard') + ' ' + label.toLowerCase());
      select.append(new Option('Follow theme',''));
      for (const name of Object.keys(FONTS)) select.append(new Option({plex:'IBM Plex Mono',system:'System mono',serif:'Serif',display:'Adult Swim'}[name],name));
      const fonts = widgetId ? profile.fonts.widgets[widgetId] || {} : profile.fonts.dashboard;
      select.value = fonts[field] || '';
      select.addEventListener('change',() => {
        const f = widgetId ? profile.fonts.widgets[widgetId] ||= {} : profile.fonts.dashboard;
        if (select.value) f[field] = select.value; else delete f[field];
        applyFonts(); remember();
      });
      fontPickers.add({select,widgetId,field});
      wrap.append(select); host.append(wrap);
    }
  }
  function mountToolbar(host) {
    if (toolbarHosts.has(host)) return; toolbarHosts.add(host);
    const area = D.createElement('details'), summary = D.createElement('summary'), tray = D.createElement('div'), status = D.createElement('span');
    area.dataset.widgetConfigToolbar = ''; area.className = 'zzx-config'; summary.textContent = 'Session presets'; tray.className = 'zzx-module__tray';
    status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    const save = D.createElement('button'); save.type = 'button'; save.textContent = 'Export .config.json'; save.addEventListener('click',download);
    const label = D.createElement('label'), file = D.createElement('input'); label.textContent = 'Import .config.json'; file.type = 'file'; file.accept = '.config.json,application/json';
    let pick = 0;
    file.addEventListener('change',async () => { const selected = file.files?.[0], token = ++pick; file.value = ''; if (!selected) return; try { if (selected.size > MAX_BYTES) throw Error('Configuration exceeds 2 MiB'); status.textContent = 'Loading configuration…'; const content = await selected.text(); if (token !== pick) return; const result = await importConfig(content); if (token === pick) status.textContent = 'Loaded ' + result.widgets + ' widget configurations' + (result.storageOK ? '' : ' · active in this session; local storage is unavailable'); } catch (error) { if (token === pick) status.textContent = 'Configuration rejected: ' + error.message; } });
    label.append(file); tray.append(save,label); fontControls(tray); tray.append(status); area.append(summary,tray); host.prepend(area);
  }
  function register(id, adapter) {
    if (!idOK(id) || !adapter || !['capture','validate','apply'].every(k => typeof adapter[k] === 'function')) throw Error('Invalid configuration adapter');
    adapters.set(id,adapter); scheduleRestore();
    return () => { if (adapters.get(id) === adapter) adapters.delete(id); };
  }
  try { const saved = W.localStorage.getItem(KEY); if (saved) profile = validate(saved); } catch (_) { /* A corrupt saved preset never blocks startup. */ }
  W.ZZXWidgetConfig = Object.freeze({version:VERSION, schema:SCHEMA, validate, capture, importConfig, exportConfig, download, mountToolbar, fontControls, register, restoreMounted:scheduleRestore, remember, key:KEY});
  for (const event of ['input','change']) D.addEventListener(event,e => {
    const slot = e.target.closest?.('.btc-slot[data-widget]'), root = slot && rootOf(slot);
    if (!root || !kind(e.target)) return;
    if (!applying) { let done = applied.get(root); if (!done) applied.set(root,done = new Set()); for (const [key,node] of controlMap(root)) if (node === e.target) done.add(key); }
    remember();
  });
  D.addEventListener('toggle',e => { if (e.target.matches?.('details') && e.target.closest('[data-widget-root]')) remember(); },true);
  W.addEventListener('zzx:widget-layout',remember);
  W.addEventListener('zzx:widget-status',scheduleRestore);
  W.addEventListener('zzx:widget-config-loaded',() => { for (const picker of fontPickers) { if (!picker.select.isConnected) { fontPickers.delete(picker); continue; } picker.select.value = (picker.widgetId ? profile.fonts.widgets[picker.widgetId] : profile.fonts.dashboard)?.[picker.field] || ''; } });
  W.addEventListener('pagehide',() => { W.clearTimeout(saving); profile = capture(); persist(); });
  const observer = new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('select,option,input,details,[data-widget-root]') || n.querySelector?.('select,input,[data-widget-root]'))) || [...r.removedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-widget-root]') || n.querySelector?.('[data-widget-root]'))))) scheduleRestore();
  });
  observer.observe(D.documentElement,{childList:true,subtree:true}); scheduleRestore();
})();
