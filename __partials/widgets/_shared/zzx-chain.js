// __partials/widgets/_shared/zzx-chain.js
// ZZXChain v6 — local-first blockchain reads and exact scheduled subsidy math.
// No polling, no independent price selection, no production dependencies.
(function () {
  "use strict";
  const W = window, D = document;
  if (Number(W.ZZXChain?.__version || 0) >= 6) return;

  const SATS = 100000000n;
  const INTERVAL = 210000n;
  const INITIAL = 5000000000n;
  const TIP = "/bitcoin/mempool.space/api/blocks/tip/height";
  const BLOCKS = "/bitcoin/mempool.space/api/blocks";
  const HISTORY = "/bitcoin/bpi/api/history.json";
  const UPSTREAM = "https://mempool.space/api";
  const CHAIN_TTL = 5000;
  const HISTORY_TTL = 300000;
  const TIMEOUT = 7000;
  const scriptSrc = D.currentScript?.src || "";
  const localSource = "ZZX local mempool mirror";
  const upstreamSource = "mempool.space";

  function localURL(path) {
    if (typeof W.ZZXAPI?.url === "function") return W.ZZXAPI.url(path);
    let p = W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? D.documentElement?.getAttribute("data-zzx-prefix");
    if (p == null && scriptSrc) {
      const pathname = new URL(scriptSrc, W.location.href).pathname;
      const index = pathname.lastIndexOf("/__partials/widgets/_shared/zzx-chain.js");
      p = index >= 0 ? pathname.slice(0, index) : "";
    }
    p = String(p || "").trim().replace(/\/+$/, "");
    if (!/^\/(?!\/)[a-zA-Z0-9._~%/-]+$/.test(p) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(p)) p = "";
    return p && !path.startsWith(p + "/") ? p + path : path;
  }

  // Use the shared API's body-aware timeout and idempotent retry policy.
  // An outer deadline also bounds Retry-After waits. The standalone branch
  // uses the same credentials policy and a body-aware AbortController.
  async function request(path, kind, local) {
    const target = local ? localURL(path) : path;
    const helper = kind === "json" ? W.ZZXAPI?.jsonStrict : W.ZZXAPI?.textStrict;
    const controller = new AbortController();
    const timer = W.setTimeout(() => controller.abort(), typeof helper === "function" ? 18000 : TIMEOUT);
    try {
      if (typeof helper === "function") {
        return await helper.call(W.ZZXAPI, target, {
          cacheBust: local, cache: "no-store", credentials: local ? "same-origin" : "omit",
          timeoutMs: TIMEOUT, retries: 1, signal: controller.signal
        });
      }
      const response = await W.fetch(target, {
        cache: "no-store", credentials: local ? "same-origin" : "omit", signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} ${target}`);
        error.status = response.status;
        throw error;
      }
      return await response[kind]();
    } finally { W.clearTimeout(timer); }
  }

  // Per-dataset cache; force refresh bypasses TTL but shares pending work.
  // Never silently serve expired data. Preserve legacy mutable result shapes
  // by returning independent clones instead of exposing the internal cache.
  const cache = new Map(), pending = new Map();
  let epoch = 0;
  const copy = value => typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  function shared(key, ttl, force, load) {
    if (pending.has(key)) return pending.get(key);
    const previous = cache.get(key), age = previous ? Date.now() - previous.at : Infinity;
    if (!force && previous && age >= 0 && age < ttl) return Promise.resolve(previous.value);
    const generation = epoch;
    const work = Promise.resolve().then(load).then(value => {
      if (generation === epoch) cache.set(key, {value, at: Date.now()});
      return value;
    });
    pending.set(key, work);
    const clear = () => { if (pending.get(key) === work) pending.delete(key); };
    work.then(clear, clear);
    return work;
  }
  function clearCache() {
    // Existing requests are not aborted; their results cannot refill the cache.
    epoch++;
    cache.clear();
    pending.clear();
  }

  async function localFirst(path, upstreamPath, kind, validate) {
    let localError;
    try {
      const value = validate(await request(path, kind, true));
      return {value, source: localSource, transport: "local-mirror", fetchedAt: Date.now()};
    } catch (error) { localError = error; }
    try {
      const value = validate(await request(UPSTREAM + upstreamPath, kind, false));
      return {value, source: upstreamSource, transport: "upstream", fetchedAt: Date.now()};
    } catch (error) {
      const failure = new Error(`Chain data unavailable (${path}): ${error?.message || error}`);
      failure.cause = error;
      failure.localError = localError;
      throw failure;
    }
  }

  function safeHeight(value) {
    if (typeof value === "string") {
      const s = value.trim();
      if (!/^\d+$/.test(s)) return null;
      value = Number(s);
    }
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  function validateTip(raw) {
    const height = safeHeight(raw);
    if (height === null) throw new Error("Invalid chain tip height");
    return height;
  }
  function validateBlocks(payload) {
    if (!Array.isArray(payload) || !payload.length) throw new Error("Invalid recent blocks response");
    const heights = new Set();
    for (const row of payload) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Invalid block record");
      const height = safeHeight(row.height);
      if (height === null || heights.has(height)) throw new Error("Invalid or duplicate block height");
      heights.add(height);
      if (row.timestamp != null && (typeof row.timestamp !== "number" || !Number.isSafeInteger(row.timestamp) || row.timestamp < 0)) {
        throw new Error("Invalid block timestamp");
      }
    }
    // Keep original order and all mempool API fields for legacy consumers.
    return payload;
  }
  async function tipHeight(force = false) {
    const result = await shared("tip", CHAIN_TTL, force, () => localFirst(TIP, "/blocks/tip/height", "text", validateTip));
    return {height: result.value, source: result.source, transport: result.transport, fetchedAt: result.fetchedAt};
  }
  async function recentBlocks(force = false) {
    const result = await shared("blocks", CHAIN_TTL, force, () => localFirst(BLOCKS, "/blocks", "json", validateBlocks));
    return copy(result.value);
  }
  // Optional provenance-aware API; recentBlocks() retains its array return type.
  async function recentBlocksDetailed(force = false) {
    const result = await shared("blocks", CHAIN_TTL, force, () => localFirst(BLOCKS, "/blocks", "json", validateBlocks));
    return {blocks: copy(result.value), source: result.source, transport: result.transport, fetchedAt: result.fetchedAt};
  }

  // The original issuance API accepts numeric heights (including fractional
  // inputs rounded down). Reject unsafe numeric integers rather than computing
  // an apparently exact BigInt from an already rounded JS number.
  function heightBigInt(value) {
    if (typeof value === "bigint") return value >= 0n ? value : null;
    if (typeof value === "string" && /^\d+$/.test(value.trim())) return BigInt(value.trim());
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && !value.trim()) return null;
    const h = Math.floor(Number(value));
    return Number.isSafeInteger(h) && h >= 0 ? BigInt(h) : null;
  }
  function blockSubsidySatsAtHeight(height) {
    const h = heightBigInt(height);
    if (h === null) return 0n;
    const era = h / INTERVAL;
    return era >= 33n ? 0n : INITIAL >> era;
  }
  // Inclusive of genesis and all scheduled subsidies through height h.
  // This is a theoretical issuance upper bound, not circulating/spendable
  // supply: it includes genesis and does not subtract unclaimed rewards.
  function issuedSatsAtHeight(height) {
    const h = heightBigInt(height);
    if (h === null) return 0n;
    let blocks = h + 1n, total = 0n;
    for (let era = 0n; blocks > 0n && era < 33n; era++) {
      const subsidy = INITIAL >> era;
      const take = blocks > INTERVAL ? INTERVAL : blocks;
      total += take * subsidy;
      blocks -= take;
    }
    return total;
  }
  function issuedBtcAtHeight(height) { return Number(issuedSatsAtHeight(height)) / Number(SATS); }
  function halvingInfo(height) {
    const h = heightBigInt(height);
    if (h === null) return null;
    const era = h / INTERVAL;
    // All satoshi amounts and block heights in this helper are BigInts.
    // Once subsidy is zero, there is no further effective subsidy halving.
    const next = era < 33n ? (era + 1n) * INTERVAL : null;
    return Object.freeze({height:h, era, subsidySats:blockSubsidySatsAtHeight(h), nextHalvingHeight:next,
      blocksUntilHalving: next === null ? null : next - h,
      nextSubsidySats: next === null ? null : blockSubsidySatsAtHeight(next)});
  }

  function calendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value ? value : null;
  }
  function positive(value) {
    if (typeof value !== "number" && typeof value !== "string" || typeof value === "string" && !value.trim()) return NaN;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : NaN;
  }
  function historyIndex(payload) {
    const rows = Array.isArray(payload) ? payload : payload?.rows ?? payload?.history;
    if (!Array.isArray(rows)) throw new Error("Invalid BPI history response");
    const index = new Map();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const date = calendarDate(String(row.date ?? row.day ?? "").slice(0,10));
      const currency = row.currency ?? row.quote_currency;
      if (currency != null && String(currency).toUpperCase() !== "USD") continue;
      const price = positive(row.price_usd ?? row.price ?? row.bpi_usd);
      if (date && Number.isFinite(price) && !index.has(date)) index.set(date, price);
    }
    if (!index.size) throw new Error("BPI history contains no valid USD observations");
    return index;
  }
  async function historicalPriceUsd(date, force = false) {
    const target = calendarDate(date);
    if (!target) throw new Error("Invalid historical date; use YYYY-MM-DD");
    const index = await shared("history", HISTORY_TTL, force, async () => historyIndex(await request(HISTORY, "json", true)));
    const price = index.get(target);
    if (!Number.isFinite(price)) throw new Error(`historical BTC/USD unavailable for ${target}`);
    return {price, source:"ZZX local BPI history"};
  }

  W.ZZXChain = Object.freeze({
    __version: 6,
    tipHeight, recentBlocks, historicalPriceUsd, issuedSatsAtHeight, issuedBtcAtHeight,
    recentBlocksDetailed, blockSubsidySatsAtHeight, halvingInfo, clearCache
  });
})();
