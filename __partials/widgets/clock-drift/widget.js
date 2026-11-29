/* __partials/widgets/clock-drift/widget.js */
(function () {
  "use strict";
  const W = window, D = document, ID = "clock-drift", TARGET = 600;
  const POLL_MS = 15000, REQUEST_MS = 20000, STALE_MS = 45000;
  const scriptURL = D.currentScript?.src;
  const q = (root, selector) => root?.querySelector(selector);
  const finite = value => typeof value === "number" && Number.isFinite(value);
  const clock = () => W.performance?.now?.() ?? Date.now();
  const mins = value => finite(value) ? (value < 0 ? "−" : "") + Math.abs(value / 60).toFixed(2) + " min" : "—";
  function signed(value) {
    if (!finite(value)) return "—";
    const rounded = Math.round(Math.abs(value / 60) * 100) / 100;
    return (rounded === 0 ? "±" : value < 0 ? "−" : "+") + rounded.toFixed(2) + " min";
  }
  function text(root, selector, value) {
    const element = q(root, selector);
    if (element && element.textContent !== value) element.textContent = value;
  }
  function status(root, label, value) {
    const element = q(root, "[data-clock-drift-status]");
    if (!element) return;
    if (element.textContent !== label) element.textContent = label;
    if (element.dataset.status !== value) element.dataset.status = value;
  }
  function deadline(promise, delay, message) {
    let timer;
    return Promise.race([
      promise,
      new Promise((resolve, reject) => { timer = W.setTimeout(() => reject(new Error(message)), delay); })
    ]).finally(() => W.clearTimeout(timer));
  }

  function ensure(core) {
    if (W.ZZXClockDriftModel?.__version >= 2 && W.ZZXClockDriftModel.build) return Promise.resolve();
    if (W.__zzxClockDriftModelLoad) return W.__zzxClockDriftModelLoad;
    const task = new Promise((resolve, reject) => {
      let src;
      try {
        if (core?.widgetBase) {
          const base = String(core.widgetBase(ID)).replace(/\/+$/, "");
          src = `${base}/js/model.js`;
          if (W.ZZXAPI?.url) src = W.ZZXAPI.url(src);
        } else if (scriptURL) src = new URL("./js/model.js", scriptURL).href;
        else src = W.ZZXAPI?.url?.("/__partials/widgets/clock-drift/js/model.js") || "/__partials/widgets/clock-drift/js/model.js";
        const url = new URL(src, D.baseURI);
        url.searchParams.set("v", "2");
        const script = D.createElement("script");
        let timer;
        function finish(error) {
          W.clearTimeout(timer);
          script.onload = script.onerror = null;
          if (error) { script.remove(); reject(error); } else resolve();
        }
        script.src = url.href;
        script.async = true;
        script.onload = () => finish(W.ZZXClockDriftModel?.__version >= 2 && W.ZZXClockDriftModel.build
          ? null : new Error("Clock Drift model did not initialize; install all four patch files"));
        script.onerror = () => finish(new Error("Could not load the Clock Drift model"));
        timer = W.setTimeout(() => finish(new Error("Clock Drift model loading timed out")), 10000);
        (D.head || D.documentElement).appendChild(script);
      } catch (error) { reject(error); }
    });
    W.__zzxClockDriftModelLoad = task;
    task.catch(() => { if (W.__zzxClockDriftModelLoad === task) W.__zzxClockDriftModelLoad = null; });
    return task;
  }

  function render(root, state) {
    if (state.disposed || !state.active) return;
    const model = state.model;
    if (!model) {
      status(root, state.busy ? "loading" : "offline", state.busy ? "warn" : "error");
      text(root, "[data-clock-drift-meta]", state.error || "Waiting for recent Bitcoin block headers");
      return;
    }
    const age = Date.now() / 1000 - model.tipTs, drift = age - TARGET;
    text(root, "[data-clock-drift-value]", signed(drift));
    text(root, "[data-clock-drift-age]", mins(age));
    text(root, "[data-clock-drift-sub]", age < 0
      ? "Tip header is ahead of this device’s clock"
      : drift >= 0 ? "At or past the nominal target; tip header age − 10 minutes" : "Before the nominal target; tip header age − 10 minutes");
    const hero = q(root, "[data-clock-drift-value]");
    if (hero) hero.dataset.tone = age < 0 ? "warn" : "up";
    for (const key of ["last", "mean", "median"]) {
      const value = model[key];
      text(root, `[data-clock-drift-${key}]`, mins(value));
      text(root, `[data-clock-drift-${key}-delta]`, finite(value)
        ? signed(value - TARGET) + " vs target"
        : key === "last" ? "Preceding block header unavailable" : "No consecutive header pairs");
      const element = q(root, `[data-clock-drift-${key}]`);
      if (element) element.dataset.tone = finite(value) && value < 0 ? "warn" : "up";
    }
    const details = [
      `${model.count} consecutive interval${model.count === 1 ? "" : "s"} / ${model.sampleCount} headers`,
      `tip ${model.tip.height.toLocaleString()}`
    ];
    if (state.readAt) details.push("read " + new Date(state.readAt).toLocaleTimeString());
    if (model.gaps) details.push(`${model.gaps} height gap${model.gaps === 1 ? "" : "s"} excluded`);
    if (model.invalid) details.push(`${model.invalid} invalid record${model.invalid === 1 ? "" : "s"} skipped`);
    if (model.duplicates) details.push(`${model.duplicates} duplicate${model.duplicates === 1 ? "" : "s"} removed`);
    if (model.negative) details.push(`${model.negative} negative interval${model.negative === 1 ? "" : "s"} retained`);
    if (model.long) details.push(`${model.long} interval${model.long === 1 ? "" : "s"} ≥ 2 hours retained`);
    const stale = state.error || state.upstreamStale || clock() - state.readClock > STALE_MS;
    if (state.error) details.unshift("Last refresh failed: " + state.error);
    else if (stale) details.unshift("Last available snapshot; awaiting a successful refresh");
    text(root, "[data-clock-drift-meta]", details.join(" · "));
    const partial = model.gaps || model.invalid || !model.count;
    status(root, state.busy && state.forced ? "refreshing" : stale ? "stale" : partial ? "partial" : "live",
      stale || partial || (state.busy && state.forced) ? "warn" : "ok");
  }

  async function boot(root, core) {
    if (!root?.querySelector) return;
    const old = root.__zzxClockDriftState;
    if (typeof old?.destroy === "function") old.destroy();
    else if (old) { W.clearTimeout(old.timer); W.clearTimeout(old.tick); }
    core = core || W.ZZXWidgetsCore;
    const state = {
      model: null, blocks: null, busy: false, forced: false, disposed: false, active: false,
      timer: null, tick: null, readAt: 0, readClock: 0, error: "", upstreamStale: false,
      windowBlocks: 10, pageSuspended: false, queuedForce: false
    };
    root.__zzxClockDriftState = state;
    const listeners = [];
    function listen(target, event, handler) {
      target?.addEventListener(event, handler);
      listeners.push(() => target?.removeEventListener(event, handler));
    }
    function clearTimers() {
      W.clearTimeout(state.timer); W.clearTimeout(state.tick);
      state.timer = state.tick = null;
    }
    function schedule(delay = POLL_MS) {
      W.clearTimeout(state.timer);
      if (state.active && !state.disposed) state.timer = W.setTimeout(() => refresh(false), delay);
    }
    function controls() {
      root.setAttribute("aria-busy", String(state.busy));
      const button = q(root, "[data-clock-drift-refresh]");
      if (button) button.disabled = state.busy;
    }
    async function refresh(force = false) {
      if (state.disposed || !root.isConnected) { state.destroy(); return; }
      if (!state.active) return;
      if (state.busy) { state.queuedForce ||= force; return; }
      W.clearTimeout(state.timer);
      state.timer = null; state.busy = true; state.forced = force;
      controls(); render(root, state);
      try {
        await ensure(core);
        if (state.disposed) return;
        if (!W.ZZXChain?.recentBlocks) throw new Error("Shared chain provider is unavailable; install the shared widget files");
        // Do not abort a provider request: other widgets may share that promise.
        const response = await deadline(Promise.resolve().then(() => W.ZZXChain.recentBlocks(force)), REQUEST_MS, "Block refresh timed out");
        if (state.disposed) return;
        const blocks = Array.isArray(response) ? response : response?.blocks;
        const model = W.ZZXClockDriftModel.build(blocks, { windowBlocks: state.windowBlocks });
        state.blocks = blocks; state.model = model;
        state.readAt = Date.now(); state.readClock = clock();
        state.upstreamStale = response?.stale === true;
        state.error = "";
      } catch (error) {
        if (!state.disposed) state.error = String(error?.message || error);
      } finally {
        if (!state.disposed) {
          state.busy = false; state.forced = false;
          controls(); render(root, state);
          if (state.queuedForce && state.active) { state.queuedForce = false; refresh(true); }
          else schedule();
        }
      }
    }
    function tick() {
      if (!root.isConnected) { state.destroy(); return; }
      if (!state.active || state.disposed) return;
      render(root, state);
      state.tick = W.setTimeout(tick, 1000);
    }
    function visible() {
      return !D.hidden && !state.pageSuspended && root.isConnected &&
        !root.closest('[hidden], [aria-hidden="true"]') && root.getClientRects().length > 0 &&
        W.getComputedStyle(root).visibility !== "hidden";
    }
    let observedParent = root.parentElement;
    function observeAncestors() {
      observer.disconnect();
      for (let element = root; element; element = element.parentElement) {
        observer.observe(element, { attributes: true, childList: true,
          attributeFilter: ["hidden", "aria-hidden", "class", "style", "data-collapsed", "data-enabled"] });
      }
      observer.observe(D, { childList: true });
      observedParent = root.parentElement;
    }
    function sync() {
      if (state.disposed) return;
      if (!root.isConnected) { state.destroy(); return; }
      if (observedParent !== root.parentElement) observeAncestors();
      const active = visible();
      if (active === state.active) return;
      state.active = active; clearTimers();
      if (active) {
        tick();
        if (!state.busy && (!state.model || clock() - state.readClock >= POLL_MS)) return refresh(false);
        else if (!state.busy) schedule(Math.max(0, POLL_MS - (clock() - state.readClock)));
      }
    }
    const observer = new W.MutationObserver(sync);
    // Observe ancestors, rather than every update in the dashboard subtree.
    observeAncestors();
    state.destroy = function () {
      if (state.disposed) return;
      state.disposed = true; state.active = false; clearTimers();
      observer.disconnect(); listeners.splice(0).forEach(remove => remove());
      state.busy = false; controls();
    };
    state.refresh = refresh;
    state.syncVisibility = sync;
    const select = q(root, "[data-clock-drift-window]");
    try {
      const saved = W.localStorage.getItem("zzx:clock-drift:window");
      if (["2", "5", "10", "all"].includes(saved)) state.windowBlocks = saved === "all" ? saved : Number(saved);
    } catch (_) { /* Storage may be disabled. */ }
    if (select) select.value = String(state.windowBlocks);
    listen(select, "change", () => {
      const value = select.value;
      if (!["2", "5", "10", "all"].includes(value)) return;
      state.windowBlocks = value === "all" ? value : Number(value);
      try { W.localStorage.setItem("zzx:clock-drift:window", value); } catch (_) { /* Optional persistence. */ }
      if (state.blocks) {
        try { state.model = W.ZZXClockDriftModel.build(state.blocks, { windowBlocks: state.windowBlocks }); }
        catch (error) { state.error = String(error?.message || error); }
        render(root, state);
      }
    });
    listen(q(root, "[data-clock-drift-refresh]"), "click", () => refresh(true));
    listen(D, "visibilitychange", sync);
    listen(W, "resize", sync);
    listen(W, "pagehide", () => { state.pageSuspended = true; sync(); });
    listen(W, "pageshow", () => { state.pageSuspended = false; sync(); });
    await sync();
    return state.destroy;
  }
  if (W.ZZXAPI?.register) W.ZZXAPI.register(ID, boot);
  else W.ZZXWidgetsCore?.onMount?.(ID, boot);
})();
