// __partials/widgets/hud-state.js
// ZZX HUD state authority v2.0.0 — no widget/provider lifecycle ownership.
// Storage key and public API are backward-compatible. All modes are global.
(() => {
  "use strict";
  const W = window, D = document;
  const KEY = "zzx.hud.mode";
  const VERSION = "2.0.0";
  const ROOT = "[data-hud-root]";
  const HANDLE = "[data-hud-handle], .zzx-hud-handle";
  const CONTROL = "[data-hud-show], [data-hud-mode], [data-hud-reset], [data-zzx-hud]";
  const RELEVANT = `${ROOT}, ${HANDLE}, ${CONTROL}, [data-hud-bar]`;

  // Re-injection must reuse the original closure, API and listeners.
  if (W.ZZXHUD?.__zzxHudStateVersion === VERSION) {
    W.ZZXHUD.reconcile();
    return;
  }

  const valid = new Set(["full", "ticker-only", "hidden"]);
  const aliases = new Map([
    ["ticker", "ticker-only"], ["ticker_only", "ticker-only"],
    ["tickeronly", "ticker-only"], ["visible", "full"], ["show", "full"],
    ["shown", "full"], ["open", "full"], ["hide", "hidden"], ["closed", "hidden"]
  ]);
  function parse(value) {
    if (value && typeof value === "object") value = value.mode;
    const text = String(value ?? "").trim().toLowerCase();
    const mode = aliases.get(text) || text;
    return valid.has(mode) ? mode : null;
  }
  function normalize(value) { return parse(value) || "full"; }

  // Read storage once. A failed write must not be undone by reading a stale
  // stored value. Cross-tab storage events are the external update channel.
  let mode = null;
  let lastRendered = null;
  let observedRoots = new WeakSet();
  let observer = null;
  let queued = false;
  function storage() { try { return W.localStorage; } catch (_) { return null; } }
  function persist(value) {
    try { storage()?.setItem(KEY, value); } catch (_) { /* memory remains authoritative */ }
  }
  try {
    const saved = storage()?.getItem(KEY);
    if (saved != null) {
      mode = normalize(saved);
      if (saved !== mode) persist(mode);
    }
  } catch (_) {}
  function read() { return {mode: mode || "full"}; }
  function all(selector, scope = D) { return Array.from(scope.querySelectorAll(selector)); }
  function attr(node, name, value) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  function event(name, detail) { W.dispatchEvent(new CustomEvent(name, {detail})); }
  function emit(value) {
    event("zzx:hud-state", {mode: value});
    event("zzx:hud:state", {mode: value});
  }
  function emitRender(value) {
    // Preserve the historical boolean; ticker/runtime rendering remains
    // independently available in ticker-only mode.
    event("zzx:hud-render-state", {mode: value, renderWidgets: value === "full", renderTicker: value !== "hidden"});
  }

  function makeModeButton(label, value, aria) {
    const button = D.createElement("button");
    button.type = "button";
    button.className = "zzx-widgets__btn";
    button.setAttribute("data-hud-mode", value);
    button.setAttribute("aria-label", aria);
    button.setAttribute("aria-pressed", "false");
    button.textContent = label;
    return button;
  }
  function ensureHudBar(root) {
    const existing = Array.from(root.children).find(el => el.matches(".zzx-widgets__bar[data-hud-bar]"));
    if (existing) return existing;
    const bar = D.createElement("div");
    bar.className = "zzx-widgets__bar";
    bar.setAttribute("data-hud-bar", "1");
    // A group retains normal Tab navigation without imposing a roving-tabindex toolbar.
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Bitcoin HUD controls");
    const spacer = D.createElement("span");
    spacer.className = "zzx-widgets__spacer";
    spacer.setAttribute("aria-hidden", "true");
    const reset = D.createElement("button");
    reset.type = "button";
    reset.className = "zzx-widgets__btn";
    reset.setAttribute("data-hud-reset", "1");
    reset.setAttribute("aria-label", "Reset HUD mode");
    reset.textContent = "Reset";
    bar.append(makeModeButton("Full", "full", "HUD mode: Full"),
      makeModeButton("Ticker", "ticker-only", "HUD mode: Ticker only"),
      makeModeButton("Hide", "hidden", "HUD mode: Hidden"), spacer, reset);
    if (root.id) for (const button of all("button", bar)) button.setAttribute("aria-controls", root.id);
    root.insertBefore(bar, root.firstChild);
    return bar;
  }
  function ensureBars() { for (const root of all(ROOT)) ensureHudBar(root); }
  function ensureRecovery(roots) {
    let handles = all(HANDLE);
    if (roots.length && !handles.length) {
      // Recovery must remain possible even in a legacy shell without a handle.
      const handle = D.createElement("div");
      handle.className = "zzx-hud-handle";
      handle.setAttribute("data-hud-handle", "");
      const button = D.createElement("button");
      button.type = "button";
      button.className = "zzx-hud-show";
      button.setAttribute("data-hud-show", "");
      button.setAttribute("aria-label", "Show Bitcoin HUD");
      if (roots[0].id) button.setAttribute("aria-controls", roots[0].id);
      button.textContent = "HUD";
      handle.append(button);
      roots[0].before(handle);
      handles = [handle];
    }
    return handles;
  }
  function controlAction(button) {
    if (button.matches("[data-hud-show]")) return "full";
    if (button.matches("[data-hud-reset]")) return "reset";
    const legacy = button.getAttribute("data-zzx-hud");
    if (legacy === "reset") return "reset";
    return parse(button.getAttribute("data-hud-mode") || legacy);
  }
  function syncControls(value) {
    for (const button of all("[data-hud-mode], [data-zzx-hud]")) {
      const action = controlAction(button);
      if (!valid.has(action) || button.matches("[data-hud-show]")) continue;
      const active = action === value;
      attr(button, "aria-pressed", String(active));
      if (active) attr(button, "data-hud-active", "1");
      else button.removeAttribute("data-hud-active");
    }
    for (const button of all("[data-hud-show]")) attr(button, "aria-expanded", String(value !== "hidden"));
  }
  function focus(node) {
    if (!node) return;
    try { node.focus({preventScroll: true}); } catch (_) { node.focus?.(); }
  }
  function render(value, forceRender = false) {
    const roots = all(ROOT);
    const active = D.activeElement;
    const activeRoot = active?.closest?.(ROOT);
    const activeHandle = active?.closest?.(HANDLE);
    let addedRoot = false;
    for (const root of roots) {
      if (!observedRoots.has(root)) { observedRoots.add(root); addedRoot = true; }
      ensureHudBar(root);
    }
    const handles = ensureRecovery(roots);
    // Show the recovery control before hiding a focused HUD.
    const showRecovery = value === "hidden" && roots.length > 0;
    if (showRecovery) for (const handle of handles) {
      handle.hidden = false;
      handle.style.display = "flex";
      attr(handle, "aria-hidden", "false");
    }
    if (showRecovery && activeRoot) focus(handles.map(h => h.querySelector("[data-hud-show]:not(:disabled):not([aria-disabled='true'])")).find(Boolean));
    for (const root of roots) {
      attr(root, "data-hud-state", value);
      attr(root, "aria-hidden", String(value === "hidden" || root.hidden));
    }
    syncControls(value);
    if (!showRecovery) {
      if (activeHandle && roots.length) focus(roots.find(r => !r.hidden)?.querySelector(`[data-hud-bar] [data-hud-mode="${value}"]`));
      for (const handle of handles) {
        handle.hidden = true;
        handle.style.display = "none";
        attr(handle, "aria-hidden", "true");
      }
    }
    if (value === "ticker-only" && activeRoot && active?.closest?.(".btc-slot") && active.getClientRects().length === 0) {
      focus(activeRoot.querySelector('[data-hud-bar] [data-hud-mode="ticker-only"]'));
    }
    if (roots.length && (lastRendered !== value || addedRoot || forceRender)) {
      lastRendered = value;
      emitRender(value);
    }
    return value;
  }
  function commit(value, save, notify, forceRender = false) {
    const next = normalize(value);
    const changed = read().mode !== next;
    mode = next;
    if (save) persist(next);
    render(next, forceRender);
    if (notify && changed) emit(next);
    return {mode: next};
  }
  function write(value) { return commit(value, true, true); }
  function reset() { return commit("full", true, true); }
  // Legacy API returns the mode string and does not write storage. It also
  // updates the in-memory authority so read() and the displayed mode agree.
  function apply(value) { return commit(value, false, false, true).mode; }
  function reconcile() {
    if (mode === null) {
      const root = D.querySelector(ROOT);
      if (!root) return read(); // Do not persist a default before HTML arrives.
      mode = normalize(root.getAttribute("data-hud-state"));
      persist(mode);
    }
    render(mode);
    return read();
  }
  function scheduleReconcile() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; reconcile(); });
  }
  function relevant(node) {
    return node?.nodeType === 1 && (node.matches(RELEVANT) || !!node.querySelector(RELEVANT));
  }
  function installObserver() {
    if (observer || !D.documentElement || typeof MutationObserver !== "function") return;
    observer = new MutationObserver(records => {
      if (records.some(record => Array.from(record.addedNodes).some(relevant) || Array.from(record.removedNodes).some(relevant))) scheduleReconcile();
    });
    observer.observe(D.documentElement, {childList: true, subtree: true});
    D.__zzxHudStateObserver = observer;
  }
  function onClick(e) {
    if (e.defaultPrevented) return;
    const button = e.target?.closest?.(CONTROL);
    if (!button || button.matches(":disabled, [aria-disabled='true']") || button.closest("[hidden], [inert]")) return;
    const action = controlAction(button);
    if (!action) return;
    e.preventDefault();
    if (action === "reset") reset();
    else write(action);
  }
  function onStorage(e) {
    if (e.key !== KEY && e.key !== null) return;
    const local = storage();
    if (!local || (e.storageArea && e.storageArea !== local)) return;
    // A clear() notification has a null key. Do not write the received value
    // back to storage, which would introduce cross-tab feedback loops.
    commit(e.key === null ? "full" : e.newValue, false, true);
  }

  // Maintain identity for consumers retaining a reference to the API object.
  W.ZZXHUD = Object.assign(W.ZZXHUD || {}, {
    __zzxHudStateVersion: VERSION, read, write, reset, normalize, apply, ensureBars, reconcile
  });
  D.addEventListener("click", onClick);
  W.__ZZX_HUD_DELEGATED_CONTROLS = true;
  W.__ZZX_HUD_STATE_DOM_BOOTED = true;
  W.addEventListener("storage", onStorage);
  W.addEventListener("zzx:partials-ready", scheduleReconcile);
  W.addEventListener("zzx:partials:ready", scheduleReconcile);
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", () => { installObserver(); reconcile(); }, {once: true});
  else { installObserver(); reconcile(); }
})();
