/* __partials/widgets/runtime.js
 * ZZX widget runtime v1.0.0 — opt-in render lifecycle, not a widget mounter.
 * Load once from ticker-loader.js, before widget controllers are mounted.
 * ZZXWidgetsCore owns mounting/cleanup; ZZXHUD owns mode/storage;
 * layout/config modules own preferences. No provider polling or slot creation.
 */
(() => {
  'use strict';
  const W = window, D = document;
  const VERSION = '1.0.0';
  const ROOT = '[data-hud-root]';
  const SLOT = '[data-widget-slot], .btc-slot[data-widget], .btc-slot[data-widget-id]';
  const MODES = new Set(['full', 'ticker-only', 'hidden']);
  const records = new Map();
  const warn = (error) => console.warn('[ZZX widget runtime]', error);
  if (W.ZZXWidgetRuntime?.__zzxRuntimeVersion) {
    W.ZZXWidgetRuntime.start();
    return;
  }
  // Never replace a foreign runtime or its listeners.
  if (W.ZZXWidgetRuntime) { warn('Existing runtime retained'); return; }

  let installed = false, queued = false, pageInactive = false;
  const slotId = slot => slot?.getAttribute('data-widget-slot') ||
    slot?.getAttribute('data-widget') || slot?.getAttribute('data-widget-id') || null;
  const idFor = root => slotId(root.closest(SLOT)) || root.getAttribute('data-widget-root') || root.getAttribute('data-widget-id') || null;
  function modeFor(root) {
    let mode;
    try { mode = W.ZZXHUD?.read?.()?.mode; } catch (error) { warn(error); }
    if (MODES.has(mode)) return mode;
    mode = root.closest(ROOT)?.getAttribute('data-hud-state');
    return MODES.has(mode) ? mode : 'full';
  }
  function snapshot(root) {
    const id = idFor(root), mode = modeFor(root), slot = root.closest(SLOT);
    let reason = 'visible';
    if (!root.isConnected) reason = 'detached';
    else if (pageInactive || D.hidden) reason = 'page-hidden';
    else if (mode === 'hidden') reason = 'hud-hidden';
    else if (mode === 'ticker-only' && id !== 'bitcoin-ticker' && id !== 'runtime') reason = 'ticker-only';
    else if (slot?.dataset.widgetEnabled === '0') reason = 'disabled';
    else if (slot?.dataset.tickerVisible === 'false') reason = 'switched-off';
    else {
      // Explicit presentation flags on root/ancestors; no layout-forcing reads.
      for (let node = root; node; node = node.parentElement) {
        if (node.hidden || node.style?.display === 'none' || node.style?.visibility === 'hidden') {
          reason = 'element-hidden'; break;
        }
      }
    }
    return Object.freeze({id, mode, active: reason === 'visible', reason});
  }
  function resolveRoot(value) {
    if (value?.nodeType === 1) return value;
    if (typeof value !== 'string') return null;
    // Prefer the core's current root, not a detached previous instance.
    const current = W.ZZXWidgetsCore?.getWidgetRoot?.(value);
    if (current?.isConnected && records.has(current)) return current;
    for (const root of records.keys()) if (root.isConnected && idFor(root) === value) return root;
    if (current?.isConnected) return current;
    for (const slot of D.querySelectorAll(SLOT)) if (slotId(slot) === value) {
      return Array.from(slot.children).find(el => el.getAttribute('data-widget-root') === value || (el.classList.contains('zzx-widget') && el.getAttribute('data-widget-id') === value)) || slot;
    }
    return null;
  }
  // Serialize callbacks on each root, without blocking other widgets.
  function enqueue(record, fn) {
    const work = record.tail.then(fn);
    record.tail = work.catch(warn);
    return work;
  }
  async function deliver(record) {
    if (record.disposed) return false;
    const state = snapshot(record.root);
    if (state.reason === 'detached') { disposeRecord(record); return false; }
    if (record.delivered === state.active) return record.transitionOK;
    // Record the attempted transition even on failure; do not create a hot retry loop.
    record.delivered = state.active;
    record.transitionOK = false;
    const fn = state.active ? record.callbacks.resume : record.callbacks.pause;
    try {
      if (fn && await fn(state, record.root) === false) throw new Error('Lifecycle callback declined: ' + state.id);
      record.error = null;
      record.transitionOK = true;
      return true;
    } catch (error) {
      record.error = String(error?.message || error);
      warn(error);
      return false;
    }
  }
  function reconcileRecord(record) {
    if (record.disposed) return;
    if (!record.root.isConnected) { disposeRecord(record); return; }
    if (record.queued) return;
    if (record.delivered === snapshot(record.root).active) return;
    record.queued = true;
    enqueue(record, async () => {
      record.queued = false;
      await deliver(record);
      // A transition during an async callback must be delivered after it settles.
      reconcileRecord(record);
    });
  }
  function reconcile() {
    for (const record of records.values()) reconcileRecord(record);
  }
  function schedule() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; reconcile(); }).catch(warn);
  }
  function disposeRecord(record) {
    if (record.disposal) return record.disposal;
    record.disposed = true;
    record.disposal = enqueue(record, async () => {
      const state = Object.freeze({...snapshot(record.root), active:false, reason:'disposed'});
      try {
        if (record.delivered === true) {
          record.delivered = false;
          try { await record.callbacks.pause?.(state, record.root); } catch (error) { warn(error); }
        }
        await record.callbacks.dispose?.(state, record.root);
      } catch (error) { warn(error); }
      finally { if (records.get(record.root) === record) records.delete(record.root); }
    });
    return record.disposal;
  }
  /** register(root, {resume, pause, dispose, refresh}) => idempotent cleanup.
   * Call in a core onMount hook; return cleanup to the core. Callbacks receive
   * (state, root), may be async, and should control only widget-local work.
   * resume/pause are for render loops; shared providers remain untouched.
   */
  function register(root, callbacks = {}) {
    if (!root || root.nodeType !== 1 || !root.isConnected) throw new TypeError('A connected widget root is required');
    if (!callbacks || typeof callbacks !== 'object') throw new TypeError('Lifecycle callbacks must be an object');
    for (const name of ['resume', 'pause', 'dispose', 'refresh']) if (callbacks[name] != null && typeof callbacks[name] !== 'function') throw new TypeError(name + ' must be a function');
    const prior = records.get(root);
    if (prior) {
      if (!prior.disposed && prior.source === callbacks) return prior.cleanup;
      throw new Error('Widget root already registered or disposing: ' + idFor(root));
    }
    const record = {root, source:callbacks, callbacks:{...callbacks}, tail:Promise.resolve(), delivered:null, transitionOK:false, queued:false, disposed:false, disposal:null, refreshPending:null, error:null};
    // Preserve callbacks even if defined on the prototype.
    for (const name of ['resume','pause','dispose','refresh']) if (callbacks[name]) record.callbacks[name] = callbacks[name].bind(callbacks);
    record.cleanup = () => disposeRecord(record);
    records.set(root,record);
    start();
    reconcileRecord(record);
    return record.cleanup;
  }
  function read(value) {
    const root = resolveRoot(value);
    if (!root) return null;
    const record = records.get(root);
    const state = snapshot(root);
    return Object.freeze({...state, active:state.active && !record?.disposed, registered:!!record && !record.disposed, error:record?.error || null});
  }
  function isActive(value) { return read(value)?.active === true; }
  // Explicit local refresh; no automatic polling, no shared-provider fetches.
  // Refreshes are coalesced and serialized with pause/resume/dispose.
  function refresh(value) {
    const root = resolveRoot(value), record = records.get(root);
    if (!record || record.disposed || !record.callbacks.refresh) return Promise.resolve(false);
    if (record.refreshPending) return record.refreshPending;
    const work = enqueue(record, async () => {
      if (record.disposed || !snapshot(root).active) return false;
      if (!(await deliver(record))) return false;
      if (record.disposed || !snapshot(root).active) return false;
      try {
        const ok = (await record.callbacks.refresh(snapshot(root),root)) !== false;
        if (ok) record.error = null;
        return ok;
      }
      catch (error) { record.error = String(error?.message || error); warn(error); return false; }
    });
    record.refreshPending = work;
    const clear = () => { if (record.refreshPending === work) record.refreshPending = null; };
    work.then(clear,clear);
    return work;
  }
  function relevant(recordsOfMutation) {
    if (!records.size) return false;
    for (const mutation of recordsOfMutation) {
      if (mutation.type === 'attributes') {
        // Only changes on a registered root or one of its ancestors matter.
        for (const root of records.keys()) if (mutation.target === root || mutation.target.contains(root)) return true;
      } else if (mutation.type === 'childList' && mutation.removedNodes.length) {
        for (const root of records.keys()) if (!root.isConnected || Array.from(mutation.removedNodes).some(node => node === root || node.contains?.(root))) return true;
      }
    }
    return false;
  }
  function start() {
    if (installed) { schedule(); return api; }
    installed = true;
    for (const event of ['zzx:hud-render-state','zzx:hud-state','zzx:hud:state','zzx:widgets:ready','zzx:widget-status','zzx:partials-ready','zzx:partials:ready']) W.addEventListener(event,schedule);
    D.addEventListener('visibilitychange',schedule);
    W.addEventListener('pagehide',() => { pageInactive = true; reconcile(); });
    W.addEventListener('pageshow',() => { pageInactive = false; schedule(); });
    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver(changes => { if (relevant(changes)) schedule(); });
      const observe = () => observer.observe(D.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-hud-state','data-widget-enabled','data-ticker-visible','hidden','style']});
      if (D.documentElement) observe(); else D.addEventListener('DOMContentLoaded',observe,{once:true});
    }
    schedule();
    return api;
  }
  const api = Object.freeze({__zzxRuntimeVersion:VERSION, start, register, read, isActive, refresh, reconcile});
  W.ZZXWidgetRuntime = api;
  if (!W.ZZXWidgetsRuntime) W.ZZXWidgetsRuntime = api;
  start();
})();
