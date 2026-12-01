// __partials/operations-center/script.js — plain JavaScript, no dependencies.
(function () {
  "use strict";
  const W = window;
  const D = document;
  const SELECTOR = "[data-zzx-operations]";
  const STORAGE_KEY = "zzx.operations-center.v1";

  if (W.ZZXOperationsCenter) {
    W.ZZXOperationsCenter.init();
    return;
  }

  const owner = D.currentScript || Array.from(D.scripts).find(script => {
    try { return new URL(script.src).pathname.endsWith("/__partials/operations-center/script.js"); }
    catch (_) { return false; }
  });
  const moduleURL = new URL(owner?.src || "__partials/operations-center/script.js", new URL(W.ZZX_BASE || "/", D.baseURI));
  const styleURL = new URL("style.css", moduleURL);
  const version = D.querySelector('meta[name="asset-version"]')?.content.trim() || moduleURL.searchParams.get("v");
  if (version) styleURL.searchParams.set("v", version);

  function sameAsset(a, b) {
    try {
      const x = new URL(a, D.baseURI), y = new URL(b, D.baseURI);
      return x.origin === y.origin && x.pathname === y.pathname;
    } catch (_) { return false; }
  }

  function cssPresent() {
    if (D.querySelector("style[data-zzx-operations-style]")) return true;
    if (Array.from(D.querySelectorAll('link[rel="stylesheet"]')).some(link => sameAsset(link.href, styleURL.href))) return true;
    const visited = new Set();
    function visit(sheet) {
      if (!sheet || visited.has(sheet)) return false;
      visited.add(sheet);
      if (sheet.href && sameAsset(sheet.href, styleURL.href)) return true;
      try { return Array.from(sheet.cssRules).some(rule => rule.styleSheet && visit(rule.styleSheet)); }
      catch (_) { return false; }
    }
    return Array.from(D.styleSheets).some(visit);
  }

  if (!cssPresent()) {
    const link = D.createElement("link");
    link.rel = "stylesheet";
    link.href = styleURL.href;
    link.dataset.zzxOperationsStyle = "1";
    const nonce = owner?.nonce || D.querySelector('meta[name="csp-nonce"]')?.content;
    if (nonce) link.nonce = nonce;
    D.head.appendChild(link);
  }

  const instances = new WeakMap();
  let sequence = 0;
  const fold = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();

  function readPreference(keys) {
    const fallback = { view: "grid", collection: "all", collapsed: [] };
    try {
      const value = JSON.parse(W.sessionStorage.getItem(STORAGE_KEY) || "null");
      if (!value || typeof value !== "object") return fallback;
      return {
        view: value.view === "list" ? "list" : "grid",
        collection: keys.has(value.collection) ? value.collection : "all",
        collapsed: Array.isArray(value.collapsed) ? value.collapsed.filter(key => keys.has(key) && key !== "all") : []
      };
    } catch (_) { return fallback; }
  }

  function mount(root, force = false) {
    const search = root.querySelector("[data-ops-search]");
    if (!search) return null;
    const prior = instances.get(root);
    if (prior && prior.search === search && !force) return prior;
    const abort = new AbortController();
    const signal = abort.signal;
    const sections = Array.from(root.querySelectorAll("[data-ops-section]")).map(section => ({
      node: section,
      key: section.dataset.opsSection,
      label: section.dataset.opsLabel,
      grid: section.querySelector("[data-ops-grid]"),
      toggle: section.querySelector('[data-ops-action="toggle"]'),
      count: section.querySelector("[data-ops-section-count]"),
      cards: Array.from(section.querySelectorAll("[data-ops-card]")).map(card => ({
        node: card,
        text: fold(card.textContent + " " + section.dataset.opsLabel + " " + (card.getAttribute("href") || "").replace(/[-_/]+/g, " "))
      }))
    }));
    if (!sections.length || sections.some(section => !section.grid || !section.toggle || !section.count)) return null;
    const keys = new Set(["all", ...sections.map(section => section.key)]);
    const preference = prior ? prior.preference() : readPreference(keys);
    prior?.destroy();
    const state = { view: preference.view, collection: keys.has(preference.collection) ? preference.collection : "all", collapsed: new Set(preference.collapsed.filter(key => keys.has(key))), frame: 0 };
    const total = sections.reduce((sum, section) => sum + section.cards.length, 0);
    const results = root.querySelector("[data-ops-results]");
    const empty = root.querySelector("[data-ops-empty]");
    const directory = root.querySelector("[data-ops-directory]");
    const collectionButtons = Array.from(root.querySelectorAll('[data-ops-action="collection"]'));
    const viewButtons = Array.from(root.querySelectorAll('[data-ops-action="view"]'));

    let instanceID;
    do { instanceID = "zzx-ops-" + (++sequence); } while (D.getElementById(instanceID));
    if (!root.id || D.getElementById(root.id) !== root) root.id = instanceID;
    if (directory) directory.id = root.id + "-directory";

    sections.forEach(section => {
      section.grid.id = root.id + "-" + section.key + "-cards";
      section.toggle.setAttribute("aria-controls", section.grid.id);
      root.querySelectorAll('[data-ops-nav-count="' + section.key + '"]').forEach(node => { node.textContent = String(section.cards.length); });
    });
    root.querySelectorAll('[data-ops-total],[data-ops-nav-count="all"]').forEach(node => { node.textContent = String(total); });
    root.querySelectorAll("[data-ops-collection-total]").forEach(node => { node.textContent = String(sections.length); });
    collectionButtons.forEach(button => { if (directory) button.setAttribute("aria-controls", directory.id); });
    root.querySelectorAll("[data-ops-enhanced]").forEach(node => { node.hidden = false; });
    root.dataset.opsReady = "1";

    function save() {
      try {
        W.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
          view: state.view,
          collection: state.collection,
          collapsed: Array.from(state.collapsed)
        }));
      } catch (_) { /* Storage may be unavailable; all controls still work. */ }
    }

    function render() {
      state.frame = 0;
      const query = fold(search.value);
      let queryTotal = 0;
      const counts = new Map();
      const terms = query ? query.split(" ") : [];
      let matches = 0, collections = 0;
      root.dataset.opsView = state.view;
      sections.forEach(section => {
        const selected = state.collection === "all" || state.collection === section.key;
        let count = 0;
        section.cards.forEach(card => {
          const queryMatch = terms.every(term => card.text.includes(term));
          if (queryMatch) counts.set(section.key, (counts.get(section.key) || 0) + 1);
          const match = selected && queryMatch;
          card.node.hidden = !match;
          if (match) count += 1;
        });
        section.node.hidden = count === 0;
        if (count) collections += 1;
        matches += count;
        section.count.textContent = count === section.cards.length ? String(count) : count + "/" + section.cards.length;
        const expanded = Boolean(query) || !state.collapsed.has(section.key);
        section.grid.hidden = !expanded;
        section.toggle.disabled = Boolean(query);
        section.toggle.setAttribute("aria-expanded", String(expanded));
        section.toggle.setAttribute("aria-label", (expanded ? "Collapse " : "Expand ") + section.label + " collection");
        section.toggle.title = query ? "Search results are expanded" : "";
      });
      queryTotal = Array.from(counts.values()).reduce((sum, count) => sum + count, 0);
      collectionButtons.forEach(button => {
        const key = button.dataset.opsValue;
        button.setAttribute("aria-pressed", String(key === state.collection));
        const counter = button.querySelector("[data-ops-nav-count]");
        if (counter) { const value = String(key === "all" ? queryTotal : (counts.get(key) || 0)); if (counter.textContent !== value) counter.textContent = value; }
      });
      viewButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.opsValue === state.view)));
      if (results) results.textContent = matches + " of " + total + " directory entries across " + collections + " " + (collections === 1 ? "collection" : "collections");
      if (empty) empty.hidden = matches !== 0;
      root.querySelectorAll('[data-ops-action="clear"]').forEach(button => { button.disabled = !query && state.collection === "all"; });
      root.querySelectorAll('[data-ops-action="collapse-all"]').forEach(button => { button.disabled = Boolean(query) || sections.every(section => state.collapsed.has(section.key)); });
      root.querySelectorAll('[data-ops-action="expand-all"]').forEach(button => { button.disabled = Boolean(query) || state.collapsed.size === 0; });
    }

    function queue() {
      if (!state.frame) state.frame = W.requestAnimationFrame(render);
    }

    root.addEventListener("input", event => {
      if (event.target === search && !event.isComposing) queue();
    }, { signal });
    search.addEventListener("compositionend", queue, { signal });
    search.addEventListener("search", queue, { signal });
    search.addEventListener("keydown", event => {
      if (event.key === "Escape" && search.value && !event.isComposing) { event.preventDefault(); search.value = ""; queue(); }
    }, { signal });
    root.addEventListener("click", event => {
      const button = event.target.closest("button[data-ops-action]");
      if (!button || !root.contains(button) || button.disabled) return;
      const action = button.dataset.opsAction, value = button.dataset.opsValue;
      if (action === "collection" && keys.has(value)) state.collection = value;
      else if (action === "view" && (value === "grid" || value === "list")) state.view = value;
      else if (action === "toggle" && keys.has(value)) {
        if (state.collapsed.has(value)) state.collapsed.delete(value); else state.collapsed.add(value);
      } else if (action === "expand-all") state.collapsed.clear();
      else if (action === "collapse-all") sections.forEach(section => state.collapsed.add(section.key));
      else if (action === "clear") { search.value = ""; state.collection = "all"; search.focus(); }
      else return;
      save();
      queue();
    }, { signal });

    const instance = {
      root, search,
      preference: () => ({ view: state.view, collection: state.collection, collapsed: Array.from(state.collapsed) }),
      refresh: () => mount(root, true),
      destroy() {
        abort.abort();
        if (state.frame) W.cancelAnimationFrame(state.frame);
        root.querySelectorAll("[data-ops-enhanced]").forEach(node => { node.hidden = true; });
        root.querySelectorAll("[data-ops-section],[data-ops-grid],[data-ops-card]").forEach(node => { node.hidden = false; });
        if (empty) empty.hidden = true;
        delete root.dataset.opsReady;
        root.dataset.opsView = "grid";
        instances.delete(root);
      }
    };
    instances.set(root, instance);
    render();
    return instance;
  }

  function rootsWithin(scope) {
    const roots = [];
    if (scope?.nodeType === 1 && scope.matches(SELECTOR)) roots.push(scope);
    if (scope?.querySelectorAll) roots.push(...scope.querySelectorAll(SELECTOR));
    return roots;
  }
  function init(scope = D) { return rootsWithin(scope).map(root => mount(root)).filter(Boolean); }
  function refresh(scope = D) { return rootsWithin(scope).map(root => mount(root, true)).filter(Boolean); }
  function destroy(scope = D) { rootsWithin(scope).forEach(root => instances.get(root)?.destroy()); }
  W.ZZXOperationsCenter = { init, refresh, destroy, version: "1.1.0" };

  const structure = "[data-ops-search],[data-ops-section],[data-ops-grid],[data-ops-card],[data-ops-enhanced],[data-ops-directory]";
  const observe = new MutationObserver(records => {
    const changed = new Set();
    records.forEach(record => {
      const root = record.target.nodeType === 1 && record.target.closest(SELECTOR);
      const nodes = [...record.addedNodes, ...record.removedNodes];
      if (root && root.isConnected && nodes.some(node => node.nodeType === 1 && (node.matches(structure) || node.querySelector(structure)))) changed.add(root);
      record.addedNodes.forEach(node => { if (node.nodeType === 1) init(node); });
      record.removedNodes.forEach(node => { if (node.nodeType === 1 && !node.isConnected) destroy(node); });
    });
    changed.forEach(root => { if (root.querySelector("[data-ops-search]")) mount(root, true); else instances.get(root)?.destroy(); });
  });
  observe.observe(D.documentElement, { childList: true, subtree: true });
  ["zzx:include:ready", "zzx:partials:ready", "zzx:partials-ready"].forEach(name => {
    W.addEventListener(name, event => init(event.detail?.host?.nodeType === 1 ? event.detail.host : D));
  });
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", () => init(), { once: true });
  else init();
})();
