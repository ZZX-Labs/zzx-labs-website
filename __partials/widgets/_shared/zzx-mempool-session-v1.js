/* Lifecycle and transport support, scoped to widgets that explicitly opt in. */
(function () {
  "use strict";
  const W = window, D = document;
  if (W.ZZXMempoolSessionV1?.__version >= 1) return;
  const scripts = new Map(), requests = new Map(), cache = new Map();
  const now = () => W.performance?.now?.() ?? Date.now();
  function text(root, selector, value) {
    const node = root.querySelector(selector), s = String(value ?? "—");
    if (node && node.textContent !== s) node.textContent = s;
  }
  function timeout(promise, ms, message) {
    let timer;
    return Promise.race([promise, new Promise((resolve, reject) => {
      timer = W.setTimeout(() => reject(new Error(message)), ms);
    })]).finally(() => W.clearTimeout(timer));
  }
  function script(path, name, version = 1) {
    if (W[name]?.__version >= version) return Promise.resolve();
    const url = new URL(path, D.baseURI); url.searchParams.set("zzx-repair", "20261129-mempool-1");url.searchParams.set("zzxmod",String(version));
    const key = url.href;
    if (scripts.has(key)) return scripts.get(key);
    const task = new Promise((resolve, reject) => {
      const node = D.createElement("script"); let timer;
      function finish(error) {
        W.clearTimeout(timer); node.onload = node.onerror = null;
        if (error) { node.remove(); reject(error); } else resolve();
      }
      node.src = key; node.async = true;
      node.onload = () => finish(W[name]?.__version >= version ? null : new Error(name + " did not initialize"));
      node.onerror = () => finish(new Error("Could not load " + name));
      timer = W.setTimeout(() => finish(new Error("Loading timed out: " + name)), 10000);
      (D.head || D.documentElement).appendChild(node);
    });
    scripts.set(key, task);
    task.catch(() => { if (scripts.get(key) === task) scripts.delete(key); });
    return task;
  }
  async function mount(root, config) {
    if (!root?.querySelector) return;
    const old = root[config.stateKey];
    if (old?.destroy) old.destroy();
    else if (old) for (const name of ["timer", "tick", "refreshTimer", "renderTimer"]) W.clearTimeout(old[name]);
    const state = { ...config.initial, root, core: config.core || W.ZZXWidgetsCore, result: null,
      busy: false, disposed: false, active: false, error: "", readAt: 0, readClock: 0,
      pollMs: 5000, auto: true, timer: null, tick: null, pageSuspended: false, forced: false, queuedForce: false };
    root[config.stateKey] = state;
    const cleanups = [], refreshButton = root.querySelector(config.refresh);
    const statusNode = root.querySelector(config.status), storageKey = "zzx:widget-repair:" + config.id;
    const listen = (target, event, fn) => { if (target) { target.addEventListener(event, fn); cleanups.push(() => target.removeEventListener(event, fn)); } };
    state.listen = listen;
    try {
      const saved = JSON.parse(W.localStorage.getItem(storageKey));
      if ([5000, 15000, 30000, 60000, 120000].includes(saved?.pollMs)) state.pollMs = saved.pollMs;
      if (typeof saved?.auto === "boolean") state.auto = saved.auto;
    } catch (_) { /* Persistence is optional. */ }
    function persist() { try { W.localStorage.setItem(storageKey, JSON.stringify({ pollMs: state.pollMs, auto: state.auto })); } catch (_) {} }
    function clear() { W.clearTimeout(state.timer); W.clearTimeout(state.tick); state.timer = state.tick = null; }
    function controls() { root.setAttribute("aria-busy", String(state.busy)); if (refreshButton) refreshButton.disabled = state.busy; }
    function draw() {
      if (state.disposed || !state.active) return;
      let health = { label: "live", status: "ok" };
      if (state.result) {
        try { config.render(root, state); if (config.health) health = config.health(state); }
        catch (e) { state.error = String(e?.message || e); }
      }
      const stale = !!state.error || state.result?.stale || (state.readAt && now() - state.readClock > Math.max(45000, state.pollMs * 3));
      if (stale) health = { label: state.result ? "stale" : "offline", status: state.result ? "warn" : "error" };
      else if (!state.result) health = { label: state.busy ? "loading" : "offline", status: state.busy ? "warn" : "error" };
      else if (!state.auto) health = { label: "paused", status: "warn" };
      else if (state.busy && state.forced) health = { label: "refreshing", status: "warn" };
      if (statusNode) { if (statusNode.textContent !== health.label) statusNode.textContent = health.label; statusNode.dataset.status = health.status; }
      if (state.error) {
        const message = "Last refresh failed: " + state.error;
        const node = root.querySelector(config.meta);
        if (node) {
          const base = state.result ? node.textContent.replace(/^Last refresh failed:.*? \| /, "") : "";
          text(root, config.meta, message + (base && base !== message ? " | " + base : ""));
        }
      }
      config.afterDraw?.(state);
    }
    function schedule(delay = state.pollMs) {
      W.clearTimeout(state.timer); state.timer = null;
      if (!state.disposed && state.active && state.auto) state.timer = W.setTimeout(() => refresh(false), delay);
    }
    async function refresh(force = false) {
      if (state.disposed) return;
      if (!root.isConnected) { state.destroy(); return; }
      if (!state.active) return;
      if (state.busy) { state.queuedForce ||= force; return; }
      W.clearTimeout(state.timer); state.timer = null;
      state.busy = true; state.forced = force; controls(); draw();
      try {
        await config.prepare(state);
        if (state.disposed) return;
        const result = await timeout(Promise.resolve().then(() => config.load(force, state)), 60000, "Widget refresh timed out");
        if (state.disposed) return;
        if (result == null) throw new Error("Provider returned no result");
        config.accept?.(result, state);
        state.result = result; state.readAt = Date.now(); state.readClock = now(); state.error = "";
      } catch (e) { if (!state.disposed) state.error = String(e?.message || e); }
      finally {
        if (!state.disposed) {
          state.busy = false; state.forced = false; controls(); draw();
          if (state.queuedForce && state.active) { state.queuedForce = false; refresh(true); } else schedule();
        }
      }
    }
    function tick() {
      if (state.disposed || !state.active) return;
      draw(); state.tick = W.setTimeout(tick, config.tickMs || 1000);
    }
    const observer = new W.MutationObserver(sync);
    let ancestry = [];
    function ancestors() { const list = []; for (let node = root; node; node = node.parentElement) list.push(node); return list; }
    function watch(list) {
      observer.disconnect(); ancestry = list;
      for (const node of list) observer.observe(node, { childList: true, attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "class", "style", "data-collapsed", "data-enabled"] });
      observer.observe(D, { childList: true });
    }
    function sync() {
      if (state.disposed) return;
      if (!root.isConnected) { state.destroy(); return; }
      const list = ancestors();
      if (list.length !== ancestry.length || list.some((node, i) => node !== ancestry[i])) watch(list);
      const active = !D.hidden && !state.pageSuspended && !root.closest('[hidden], [aria-hidden="true"]') &&
        root.getClientRects().length > 0 && W.getComputedStyle(root).visibility !== "hidden";
      if (active === state.active) return;
      state.active = active; clear();
      if (active) {
        if (config.tickMs) tick(); else draw();
        if (!state.busy && (!state.result || (state.auto && now() - state.readClock >= state.pollMs))) return refresh(false);
        if (!state.busy) schedule(Math.max(0, state.pollMs - (now() - state.readClock)));
      }
    }
    state.destroy = () => {
      if (state.disposed) return;
      state.disposed = true; state.active = false; clear(); observer.disconnect();
      cleanups.splice(0).forEach(fn => fn()); state.busy = false; controls();
    };
    state.refresh = refresh; state.draw = draw; state.syncVisibility = sync;
    watch(ancestors());
    const poll = root.querySelector("[data-zzx-refresh-ms]"), auto = root.querySelector("[data-zzx-auto]");
    if (poll) poll.value = String(state.pollMs);
    if (auto) auto.checked = state.auto;
    listen(poll, "change", () => { const ms = Number(poll.value); if ([5000, 15000, 30000, 60000, 120000].includes(ms)) { state.pollMs = ms; persist(); schedule(); } });
    listen(auto, "change", () => { state.auto = auto.checked; persist(); draw(); schedule(); });
    listen(refreshButton, "click", () => refresh(true));
    listen(D, "visibilitychange", sync); listen(W, "resize", sync);
    listen(W, "pagehide", () => { state.pageSuspended = true; sync(); });
    listen(W, "pageshow", () => { state.pageSuspended = false; sync(); });
    config.setup?.(state);
    await sync();
    return state.destroy;
  }
  W.ZZXMempoolSessionV1 = Object.freeze({ __version: 1, text, timeout, script, mount });
})();
