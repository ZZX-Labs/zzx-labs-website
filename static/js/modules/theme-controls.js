/* ZZX-Labs R&D — site appearance controls (Pass 09).
 * Registry: /static/js/theme.js. No independent theme storage or network fetches.
 * Existing Pass 01 data-ztc-* markup; safe for late-mounted/replaced partials.
 */
(function () {
  'use strict';
  const W = window, D = document;
  const selector = '[data-zzx-theme-controls]';
  if (W.ZZXThemeControls?.init) { W.ZZXThemeControls.init(); return; }
  const panels = new WeakMap();
  const live = new Set();
  const required = ['select','search','file','reset','refresh','load','status','current','form'];
  let catalog = [], catalogJob = null, registryJob = null;
  const validAPI = api => api && ['listThemes','applyTheme','resetTheme'].every(k => typeof api[k] === 'function');
  function registry() {
    if (registryJob) return registryJob;
    const job = (async () => {
      const deadline = Date.now() + 15000;
      while (!validAPI(W.ZZXTheme)) {
        if (Date.now() >= deadline) throw Error('Theme registry unavailable.');
        await new Promise(resolve => W.setTimeout(resolve, 100));
      }
      const api = W.ZZXTheme;
      try { await api.ready; } catch (_) { /* allow retry through the controls */ }
      return api;
    })();
    registryJob = job;
    job.catch(() => { if (registryJob === job) registryJob = null; });
    return job;
  }
  function entries(data) {
    const unique = new Map();
    for (const entry of Array.isArray(data) ? data : []) {
      if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || unique.has(entry.id)) continue;
      unique.set(entry.id, {id:entry.id, name:String(entry.name || entry.label || entry.id), file:String(entry.file || '')});
    }
    return [...unique.values()];
  }
  function discover(api, force = false) {
    if (catalogJob) return catalogJob;
    const job = Promise.resolve().then(() => api.listThemes({refresh:force})).then(data => {
      const next = entries(data);
      if (next.length || !catalog.length || api.status?.catalog === 'ready') catalog = next;
      return catalog;
    });
    catalogJob = job;
    job.then(() => { if (catalogJob === job) catalogJob = null; }, () => { if (catalogJob === job) catalogJob = null; });
    return job;
  }
  function mount(root) {
    if (panels.has(root)) return;
    const els = Object.fromEntries(required.map(key => [key,root.querySelector('[data-ztc-'+key+']')]));
    if (required.some(key => !els[key])) return;
    const {select,search,file,reset,refresh,load,status,current,form} = els;
    const interactive = [select,search,file,reset,refresh,load];
    let api = null, busy = false, initialized = false;
    const panel = {root, sync};
    panels.set(root,panel); live.add(panel); root.dataset.ztcBound = '1';
    function report(message,error = false) {
      status.textContent = message; status.dataset.error = String(error);
    }
    function setBusy(value) {
      busy = value;
      for (const element of interactive) element.disabled = value || !initialized;
      // Refresh also serves as a retry when the engine is unavailable.
      refresh.disabled = value;
      root.setAttribute('aria-busy',String(value));
    }
    function active() { return api?.current == null ? '' : String(api.current); }
    function render() {
      const id = active(), term = search.value.trim().toLowerCase();
      const matched = catalog.filter(e => !term || [e.id,e.name,e.file].some(s => s.toLowerCase().includes(term)));
      const opts = [new Option('ZZX-Labs default','')];
      for (const e of matched) opts.push(new Option(e.name,e.id));
      const chosen = catalog.find(e => e.id === id || e.file === id);
      if (id && !matched.some(e => e.id === id)) opts.push(new Option((chosen?.name || id)+' (current)',id));
      select.replaceChildren(...opts); select.value = id;
      current.textContent = chosen?.name || id || 'Default branding';
      return matched.length;
    }
    function counts(n) {
      if (!catalog.length) return 'Theme catalog unavailable. Enter a known local filename or refresh.';
      const stale = api?.status?.catalog === 'cached';
      return `${n} of ${catalog.length} custom themes available.${stale ? ' Using cached catalog.' : ''}`;
    }
    function sync() { if (api) { render(); if (!busy) report('Active theme: '+current.textContent+'.'); } }
    async function refreshCatalog(force = false) {
      if (busy) return;
      setBusy(true); report('Loading theme catalog…');
      try {
        api = await registry(); initialized = true;
        await discover(api,force);
        report(counts(render()), !catalog.length);
        for (const other of live) if (other !== panel && other.root.isConnected) other.sync();
      } catch (error) {
        render(); report((api ? 'Could not refresh themes. ' : 'Theme registry unavailable. ')+ 'Use Refresh to retry.',true);
      } finally { setBusy(false); }
    }
    async function apply(id) {
      if (busy || !api) return;
      setBusy(true); report(id ? 'Applying theme…' : 'Restoring default appearance…');
      try {
        if (id) {
          const ok = await api.applyTheme(id);
          if (ok === false) { render(); report('Selection superseded.'); return; }
        } else await api.resetTheme();
        render(); report('Active theme: '+current.textContent+'.');
      } catch (error) {
        render(); report('Could not apply theme. '+String(error?.message || 'Check the theme file.'),true);
      } finally { setBusy(false); }
    }
    select.addEventListener('change', () => apply(select.value));
    search.addEventListener('input', () => report(counts(render())));
    reset.addEventListener('click', () => apply(''));
    refresh.addEventListener('click', () => refreshCatalog(true));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = file.value.trim();
      const full = name.endsWith('.theme.json') ? name : name+'.theme.json';
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name) || name.includes('..') || full.length > 128) {
        report('Enter a local theme filename, without folders or URLs.',true); return;
      }
      apply(name);
    });
    render(); refreshCatalog();
  }
  function init(scope = D) {
    for (const panel of live) if (!panel.root.isConnected) live.delete(panel);
    if (scope.matches?.(selector)) mount(scope);
    scope.querySelectorAll?.(selector).forEach(mount);
  }
  W.ZZXThemeControls = {init, refresh: () => {
    for (const panel of live) if (panel.root.isConnected) panel.root.querySelector('[data-ztc-refresh]')?.click();
  }};
  W.addEventListener('zzx:theme:change', () => { for (const panel of live) if (panel.root.isConnected) panel.sync(); });
  for (const event of ['zzx:frame:ready','zzx:partials:ready','zzx:include:ready']) W.addEventListener(event, () => init());
  function start() {
    init();
    if (!W.MutationObserver || !D.body) return;
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches(selector) || node.querySelector(selector)) { init(node); }
          else { const root = node.closest(selector); if (root && !panels.has(root)) mount(root); }
        }
      }
      for (const panel of live) if (!panel.root.isConnected) live.delete(panel);
    }).observe(D.body,{childList:true,subtree:true});
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded',start,{once:true}); else start();
})();
