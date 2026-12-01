// __partials/widgets/_shared/zzx-price.js
// Canonical BTC/USD quote selection. No fetching, polling or independent weighting.
// BitAvg owns the three-price calculation; this module distributes its results.
(function () {
  "use strict";
  const W = window;
  if (W.ZZXPrice?.__version >= 3) return;

  const MODE_KEY = "zzx.bpi.weighting.mode.v2";
  const MODES = new Set(["off", "bpi", "global-bpi"]);
  const FIELDS = Object.freeze({
    off: "raw_price_usd",
    bpi: "bpi_weighted_price_usd",
    "global-bpi": "global_bpi_weighted_price_usd"
  });
  let authoritative = null;
  let fallback = null;
  let current = null;
  let published = false;
  let notifying = false;
  let queued = null;
  const imported = new WeakSet();

  // Reject boolean/object coercion, blank strings and non-positive prices.
  function positive(value) {
    if (typeof value !== "number" && typeof value !== "string") return NaN;
    if (typeof value === "string" && !/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return NaN;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : NaN;
  }
  function firstPrice(...values) {
    for (const value of values) {
      const n = positive(value);
      if (Number.isFinite(n)) return n;
    }
    return NaN;
  }
  function mode() {
    try {
      const controlled = W.ZZXBPIWeightingController?.getMode?.();
      if (MODES.has(controlled)) return controlled;
    } catch (_) { /* An unavailable controller must not block stored preferences. */ }
    const value = W.ZZXBPIWeighting?.mode;
    if (MODES.has(value)) return value;
    try {
      const stored = W.localStorage.getItem(MODE_KEY);
      if (MODES.has(stored)) return stored;
    } catch (_) {}
    return "off";
  }
  function labelFor(value) {
    if (value === "bpi") return "BPI Weighted";
    if (value === "global-bpi") return "Global BPI Weighted";
    return "Unweighted";
  }
  function regionOf(value) {
    const region = typeof value === "string" ? value.trim().toUpperCase() : "";
    return /^[A-Z]{2,8}$/.test(region) ? region : "US";
  }
  function timestamp(value) {
    if (typeof value === "number" && Number.isFinite(epochMs(value))) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(epochMs(value))) return value;
    return null;
  }
  function epochMs(value) {
    if (value == null || value === "") return NaN;
    if (typeof value === "number" || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) {
      const n = Number(value);
      const ms = n < 1e12 ? n * 1000 : n;
      return Number.isFinite(ms) && ms >= 0 && ms <= 8.64e15 ? ms : NaN;
    }
    return typeof value === "string" ? Date.parse(value) : NaN;
  }
  function firstTime(...values) {
    for (const value of values) {
      const t = timestamp(value);
      if (t !== null) return t;
    }
    return null;
  }
  function normalizeSet(input, defaultAuthority = true) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const raw = firstPrice(input.raw_price_usd, input.unweighted_price_usd, input.rawUsd, input.unweightedUsd);
    const bpi = firstPrice(input.bpi_weighted_price_usd, input.bpiWeightedUsd);
    const global = firstPrice(input.global_bpi_weighted_price_usd, input.globalBpiWeightedUsd, input.weighted_price_usd);
    if (![raw, bpi, global].some(Number.isFinite)) return null;
    return Object.freeze({
      raw_price_usd: raw,
      unweighted_price_usd: raw,
      bpi_weighted_price_usd: bpi,
      global_bpi_weighted_price_usd: global,
      observed_at: firstTime(input.observed_at, input.updated_at),
      source_updated_at: firstTime(input.source_updated_at),
      provider: String(input.provider || "bitavg"),
      transport: String(input.transport || ""),
      stale: input.stale === true,
      authoritative: typeof input.authoritative === "boolean" ? input.authoritative : defaultAuthority,
      region: regionOf(input.region || input.native_region || "US")
    });
  }
  function fromLatest(latest) {
    if (!latest || typeof latest !== "object" || Array.isArray(latest)) return null;
    const region = regionOf(latest.native_region ?? latest.bpi_country ?? latest.default_country ?? "US");
    const native = latest.national_bpi?.[region] || {};
    const global = latest.global_bpi || {};
    const weighted = latest.weighted_average || {};
    const declaredMode = latest.weighting_mode ?? latest.weightingMode ?? latest.mode;
    const generic = firstPrice(latest.price_usd, latest.bpi_usd);
    // Generic prices have no weighting provenance unless explicitly declared.
    // Never copy a single generic quote into all three distinct price fields.
    return normalizeSet({
      raw_price_usd: firstPrice(global.unweighted_price_usd, weighted.unweighted_price_usd, latest.unweighted_price_usd, latest.raw_price_usd, declaredMode === "off" ? generic : NaN),
      bpi_weighted_price_usd: firstPrice(native.weighted_price_usd, latest.bpi_weighted_price_usd, weighted.price_usd, weighted.vwap_usd, declaredMode === "bpi" ? generic : NaN),
      global_bpi_weighted_price_usd: firstPrice(global.weighted_price_usd, global.price_usd, latest.global_bpi_weighted_price_usd, latest.global_bpi_usd, declaredMode === "global-bpi" ? generic : NaN),
      observed_at: firstTime(latest.observed_at, latest.updated_at, latest.generated_at),
      source_updated_at: firstTime(latest.source_updated_at, latest.updated_at),
      stale: latest.stale === true,
      provider: "latest-fallback",
      transport: String(latest.transport || ""),
      authoritative: false,
      region
    }, false);
  }
  function activate(set, selectedMode = mode()) {
    if (!set) return null;
    const m = MODES.has(selectedMode) ? selectedMode : "off";
    const price = set[FIELDS[m]];
    const available = Number.isFinite(price);
    return Object.freeze({
      ...set,
      mode: m,
      label: labelFor(m),
      price_usd: available ? price : NaN,
      priceUsd: available ? price : NaN,
      available,
      unavailable_reason: available ? null : "selected-price-unavailable"
    });
  }
  function sameQuote(a, b) {
    return a === b || (!!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.is(a[k], b[k])));
  }
  function olderThan(next, previous) {
    if (!previous) return false;
    // Observation ordering is preferred. Compare source times as a fallback
    // only when neither observation can be ordered against the other.
    const a = epochMs(next.observed_at), b = epochMs(previous.observed_at);
    if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a < b;
    const c = epochMs(next.source_updated_at), d = epochMs(previous.source_updated_at);
    return Number.isFinite(c) && Number.isFinite(d) && c < d;
  }
  function notify(active) {
    // Reentrant listeners may read or publish. Finish the current pair of
    // legacy events before delivering the newest queued observation.
    if (notifying) { queued = active; return; }
    notifying = true;
    try {
      let next = active;
      while (next) {
        queued = null;
        for (const name of ["zzx:canonical-bitcoin-price", "zzx:bitavg-price"]) {
          try { W.dispatchEvent(new CustomEvent(name, {detail: next})); } catch (_) {}
        }
        next = queued;
      }
    } finally { notifying = false; queued = null; }
  }
  function expose(active) {
    if (!active) return null;
    const changed = !sameQuote(current, active);
    if (changed) current = active;
    // Compatibility globals always reflect the selected mode, including
    // explicit unavailability. No previous-mode numeric value is retained.
    if (!published || W.ZZXCanonicalBitcoinPrice !== current) W.ZZXCanonicalBitcoinPrice = current;
    if (!published || W.ZZXBitAvgPrice !== current) W.ZZXBitAvgPrice = current;
    W.ZZXSelectedPriceUsd = current.price_usd;
    published = true;
    if (changed) notify(current);
    return current;
  }
  function accept(set) {
    if (!set) return false;
    if (set.authoritative) {
      if (olderThan(set, authoritative)) return false;
      authoritative = set;
      return true;
    }
    if (authoritative || olderThan(set, fallback)) return false;
    fallback = set;
    return true;
  }
  function setPriceSet(input) {
    const set = normalizeSet(input);
    if (!set) return null;
    accept(set);
    return expose(activate(authoritative || fallback));
  }
  function importLegacyGlobals() {
    // Never promote our own published fallback into BitAvg authority.
    for (const value of [W.ZZXCanonicalBitcoinPrice, W.ZZXBitAvgPrice]) {
      if (!value || typeof value !== "object" || value === current || imported.has(value)) continue;
      const set = normalizeSet(value, false);
      if (set) {
        imported.add(value);
        accept(set);
        if (authoritative) break;
      }
    }
  }
  function fromSelection() {
    const selected = W.ZZXBPISelection || W.ZZXSelectedBPI;
    if (!selected || typeof selected !== "object") return null;
    const m = selected.weightingMode ?? selected.weighting_mode ?? "off";
    if (!MODES.has(m) || m !== mode()) return null;
    // The global numeric alias may be our own previously selected value;
    // only adopt it before our first publication for historical callers.
    const price = firstPrice(selected.priceUsd, selected.price_usd, published ? NaN : W.ZZXSelectedPriceUsd);
    if (!Number.isFinite(price)) return null;
    return normalizeSet({
      [FIELDS[m]]: price,
      provider: "ticker-selection",
      observed_at: firstTime(selected.timestamp, selected.observed_at),
      source_updated_at: firstTime(selected.sourceTimestamp, selected.source_updated_at),
      transport: "selection",
      stale: selected.stale === true,
      authoritative: false,
      region: regionOf(selected.region)
    }, false);
  }
  function currentQuote(latest) {
    if (!authoritative) {
      importLegacyGlobals();
      if (!authoritative) {
        const candidate = fromLatest(latest);
        if (candidate) accept(candidate);
        else if (!fallback || fallback.provider === "ticker-selection") accept(fromSelection());
      }
    }
    return expose(activate(authoritative || fallback));
  }
  function priceUsd(latest) { return currentQuote(latest)?.price_usd ?? NaN; }
  function priceSet() { return authoritative; }
  function freshness(now = Date.now()) {
    const quote = currentQuote();
    const age = value => {
      const t = epochMs(value);
      return Number.isFinite(t) && Number.isFinite(now) ? Math.max(0, now - t) : null;
    };
    return Object.freeze({
      available: quote?.available === true,
      authoritative: quote?.authoritative === true,
      stale: quote?.stale ?? null,
      observedAgeMs: age(quote?.observed_at),
      sourceAgeMs: age(quote?.source_updated_at)
    });
  }
  W.ZZXPrice = Object.freeze({__version: 3, mode, labelFor, fromLatest, setPriceSet, current: currentQuote, priceUsd, priceSet, freshness});
  W.addEventListener("zzx:bpi-weighting", () => currentQuote());
  W.addEventListener("storage", event => {
    if (event.key !== MODE_KEY && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== W.localStorage) return; } catch (_) {}
    currentQuote();
  });
})();
