/* ZZX-Labs R&D — site appearance controls (Update 03A).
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
  const presetPickers = new WeakMap();
  let presetSequence = 0;
  let catalog = [], catalogJob = null, registryJob = null;
  function formatLabel(value, fallback = 'DEFAULT') {
    let text=String(value || fallback).trim();
    const branded=text.match(/^ZZX-\(:(.*):\)$/i);
    if(branded)return 'ZZX-(:'+branded[1].trim().toUpperCase()+':)';
    text=text.replace(/\.theme\.json$/i,'').replace(/^\d+\s*[·-]\s*/,'').replace(/^ZZX[\s_-]*/i,'');
    return 'ZZX-(:'+text.replace(/[_-]+/g,' ').trim().toUpperCase()+':)';
  }
  function enhancePreset(select) {
    if (!select || select.tagName !== 'SELECT' || !select.parentNode) return null;
    if (presetPickers.has(select)) return presetPickers.get(select);
    const id = 'zzx-theme-preset-'+(++presetSequence);
    const wrapper = D.createElement('div'), trigger = D.createElement('button');
    const caption = D.createElement('span'), popup = D.createElement('div');
    wrapper.className = 'ztc-preset'; trigger.className = 'ztc-preset-trigger';
    caption.className = 'ztc-preset-caption'; popup.className = 'ztc-preset-list';
    trigger.type = 'button'; trigger.id = id+'-trigger'; popup.id = id+'-list';
    trigger.setAttribute('role','combobox'); trigger.setAttribute('aria-haspopup','listbox');
    trigger.setAttribute('aria-controls',popup.id); trigger.setAttribute('aria-expanded','false');
    trigger.setAttribute('aria-label',select.getAttribute('aria-label') || 'Theme preset');
    popup.setAttribute('role','listbox'); popup.setAttribute('aria-label','Theme presets');
    popup.hidden = true; trigger.append(caption);
    select.parentNode.insertBefore(wrapper,select); wrapper.append(select,trigger,popup);
    select.hidden = true; select.tabIndex = -1; select.setAttribute('aria-hidden','true');
    for (const label of Array.from(select.labels || [])) {
      label.addEventListener('click',event=>{event.preventDefault();trigger.focus();});
    }
    const accessibleName = select.getAttribute('aria-label') || 'Theme preset';
    let opened = false, active = -1, options = [], typeahead = '', typedAt = 0, restoreFocus = false;
    function place() {
      if (!opened || typeof wrapper.getBoundingClientRect!=='function') return;
      const viewport=W.visualViewport, top=viewport?.offsetTop || 0;
      const bottom=top+(viewport?.height || W.innerHeight || 0);
      if(!bottom)return;
      const rect=wrapper.getBoundingClientRect();
      const below=Math.max(0,bottom-rect.bottom-8), above=Math.max(0,rect.top-top-8);
      const upward=below<180 && above>below;
      popup.classList.toggle('opens-above',upward);
      popup.style.setProperty('--ztc-preset-height',Math.floor(Math.min(384,upward?above:below))+'px');
    }
    function close() {
      opened = false; popup.hidden = true; trigger.setAttribute('aria-expanded','false');
      trigger.removeAttribute('aria-activedescendant');
    }
    function highlight(index) {
      if (!options.length) return;
      active = Math.max(0,Math.min(index,options.length-1));
      for (let i=0;i<popup.children.length;i++) popup.children[i].classList.toggle('is-active',i===active);
      const option = popup.children[active];
      if (opened && option) {
        trigger.setAttribute('aria-activedescendant',option.id);
        option.scrollIntoView?.({block:'nearest'});
      }
    }
    function choose(index) {
      if (select.disabled || !options[index] || options[index].disabled) return;
      select.value = options[index].value; close();
      select.dispatchEvent(new Event('change',{bubbles:true})); sync(); trigger.focus();
    }
    function sync() {
      options = Array.from(select.options).filter(option=>!option.hidden);
      const selected = options.findIndex(option=>option.value===select.value);
      caption.textContent = options[selected]?.textContent || 'ZZX-(:DEFAULT:)';
      trigger.setAttribute('aria-label',accessibleName+': '+caption.textContent);
      if (select.disabled && D.activeElement === trigger) restoreFocus = true;
      trigger.disabled = select.disabled; trigger.setAttribute('aria-disabled',String(select.disabled));
      const items = options.map((option,index)=>{
        const item=D.createElement('div'); item.className='ztc-preset-option';
        item.id=id+'-option-'+index; item.textContent=option.textContent;
        item.setAttribute('role','option');
        item.setAttribute('aria-selected',String(option.value===select.value));
        item.setAttribute('aria-disabled',String(option.disabled));
        item.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch')event.preventDefault();});
        item.addEventListener('pointerenter',event=>{if(opened&&event.pointerType==='mouse')highlight(index);});
        item.addEventListener('click',()=>choose(index)); return item;
      });
      popup.replaceChildren(...items); active=selected<0?0:selected;
      if (select.disabled) close(); else if (opened) highlight(active);
      if (!select.disabled && restoreFocus) {
        if (!D.activeElement || D.activeElement===D.body || D.activeElement===trigger) trigger.focus({preventScroll:true});
        restoreFocus=false;
      }
    }
    function open(index) {
      if (select.disabled) return;
      sync(); opened=true; popup.hidden=false; trigger.setAttribute('aria-expanded','true');
      place();
      highlight(index == null ? active : index);
    }
    trigger.addEventListener('click',()=>{if(opened)close();else open();});
    trigger.addEventListener('keydown',event=>{
      const key=event.key;
      if (key==='Tab') {close();return;}
      if (key==='Escape') {if(opened){event.preventDefault();close();}return;}
      if (key==='ArrowDown'||key==='ArrowUp') {
        event.preventDefault(); if(!opened)open();else highlight(active+(key==='ArrowDown'?1:-1)); return;
      }
      if (key==='Home'||key==='End') {event.preventDefault();open(key==='Home'?0:options.length-1);return;}
      if (key==='Enter'||key===' ') {event.preventDefault();if(opened)choose(active);else open();return;}
      if (key.length===1&&!event.ctrlKey&&!event.metaKey&&!event.altKey) {
        event.preventDefault();const now=Date.now();typeahead=now-typedAt>700?key:typeahead+key;typedAt=now;
        const needle=typeahead.toLowerCase();
        const found=options.findIndex(option=>option.textContent.replace(/^ZZX-\(:/,'').replace(/:\)$/,'').trim().toLowerCase().startsWith(needle));
        if(found>=0)open(found);
      }
    });
    D.addEventListener('pointerdown',event=>{if(opened&&!wrapper.contains(event.target))close();});
    W.addEventListener('resize',place,{passive:true});W.addEventListener('scroll',place,{passive:true});
    W.visualViewport?.addEventListener('resize',place,{passive:true});
    wrapper.addEventListener('focusout',event=>{if(event.relatedTarget&&!wrapper.contains(event.relatedTarget))close();});
    select.addEventListener('change',sync);
    const picker={sync,close,button:trigger,popup};presetPickers.set(select,picker);sync();return picker;
  }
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
      unique.set(entry.id, {id:entry.id, name:formatLabel(entry.name || entry.label || entry.id), file:String(entry.file || '')});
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
    const picker = enhancePreset(select);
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
      picker?.sync();
    }
    function active() { return api?.current == null ? '' : String(api.current); }
    function render() {
      const id = active(), term = search.value.trim().toLowerCase();
      const matched = catalog.filter(e => !term || [e.id,e.name,e.file].some(s => s.toLowerCase().includes(term)));
      const opts = [new Option('ZZX-(:DEFAULT:)','')];
      for (const e of matched) opts.push(new Option(e.name,e.id));
      const chosen = catalog.find(e => e.id === id || e.file === id);
      if (id && !matched.some(e => e.id === id)) opts.push(new Option(formatLabel(chosen?.name || api?.currentTheme?.name || id),id));
      select.replaceChildren(...opts); select.value = id;
      current.textContent = formatLabel(chosen?.name || api?.currentTheme?.name || id);
      picker?.sync();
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
  W.ZZXThemeControls = {init, enhancePreset, formatLabel, refresh: () => {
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
