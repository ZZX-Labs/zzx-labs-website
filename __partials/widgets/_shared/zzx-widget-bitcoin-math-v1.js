/* Strict inputs and Bitcoin header/subsidy calculations for the nine-widget repair. */
(function () {
  "use strict";
  const W = window;
  if (W.ZZXWidgetBitcoinMath?.__version >= 1) return;
  function finite(value) {
    if (typeof value === "string") {
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return NaN;
      value = Number(value);
    }
    return typeof value === "number" && Number.isFinite(value) ? value : NaN;
  }
  function height(value) {
    if (typeof value === "bigint") {
      if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid block height");
      return Number(value);
    }
    const n = finite(value);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Invalid block height");
    return n;
  }
  function timestamp(value) {
    let n = finite(value);
    if (n >= 1e11) n /= 1000;
    return Number.isInteger(n) && n > 0 && n <= 0xffffffff ? n : NaN;
  }
  function median(values) {
    if (!values.length) return NaN;
    const sorted = values.slice().sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  function headers(input, limit = 10) {
    if (!Array.isArray(input)) throw new Error("Block provider returned no block list");
    if (limit !== "all" && (!Number.isInteger(limit) || limit < 2)) throw new Error("Invalid sample window");
    const seen = new Map();
    let invalid = 0, duplicates = 0, highest = -1;
    for (const row of input) {
      let h;
      try { h = height(row?.height); } catch (_) { invalid++; continue; }
      highest = Math.max(highest, h);
      const ts = timestamp(row?.timestamp);
      if (!Number.isFinite(ts)) { invalid++; continue; }
      const old = seen.get(h), hash = String(row.id || row.hash || "");
      if (old) {
        const oldHash = String(old.id || old.hash || "");
        if (old.timestamp !== ts || (oldHash && hash && oldHash !== hash)) throw new Error("Conflicting headers at height " + h);
        duplicates++; continue;
      }
      seen.set(h, { ...row, height: h, timestamp: ts });
    }
    const sorted = Array.from(seen.values()).sort((a, b) => b.height - a.height);
    if (!sorted.length) throw new Error("No valid Bitcoin block headers");
    if (sorted[0].height < highest) throw new Error("Latest block header has an invalid timestamp");
    const rows = limit === "all" ? sorted : sorted.slice(0, limit);
    const intervals = [];
    let gaps = 0, last = NaN;
    for (let i = 0; i < rows.length - 1; i++) {
      const newer = rows[i], older = rows[i + 1];
      if (newer.height - older.height !== 1) { gaps++; continue; }
      const previousHash = newer.previousblockhash || newer.previous_block_hash;
      const olderHash = older.id || older.hash;
      if (previousHash && olderHash && previousHash !== olderHash) throw new Error("Block headers do not form a consistent chain");
      const delta = newer.timestamp - older.timestamp;
      intervals.push(delta);
      if (i === 0) last = delta;
    }
    const count = intervals.length;
    const actual = count ? intervals.reduce((a, b) => a + b, 0) : NaN;
    const mean = count ? actual / count : NaN;
    const variance = count ? intervals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count : NaN;
    return {
      rows, intervals, tip: rows[0], newest: rows[0], oldest: rows[rows.length - 1],
      count, sampleCount: rows.length, invalid, duplicates, gaps, last, actual,
      ideal: count ? count * 600 : NaN, drift: count ? actual - count * 600 : NaN,
      mean, median: median(intervals), std: Math.sqrt(variance),
      blocksPerDay: mean > 0 ? 86400 / mean : NaN,
      deltaPct: count ? (mean / 600 - 1) * 100 : NaN,
      fast: intervals.filter(n => n < 600).length,
      slow: intervals.filter(n => n > 600).length,
      exact: intervals.filter(n => n === 600).length,
      negative: intervals.filter(n => n < 0).length,
      long: intervals.filter(n => n >= 7200).length
    };
  }
  const HALVING = 210000n, INITIAL = 5000000000n, SATS = 100000000n;
  let terminal = 0n;
  for (let era = 0n; era < 33n; era++) terminal += (INITIAL >> era) * HALVING;
  function subsidy(h) {
    const era = BigInt(height(h)) / HALVING;
    return era >= 33n ? 0n : INITIAL >> era;
  }
  function issued(h) {
    let blocks = BigInt(height(h)) + 1n, total = 0n;
    for (let era = 0n; blocks > 0n && era < 33n; era++) {
      const take = blocks > HALVING ? HALVING : blocks;
      total += take * (INITIAL >> era); blocks -= take;
    }
    return total;
  }
  function btc(sats) {
    const n = BigInt(sats), abs = n < 0n ? -n : n;
    return (n < 0n ? "−" : "") + (abs / SATS) + "." + (abs % SATS).toString().padStart(8, "0");
  }
  W.ZZXWidgetBitcoinMath = Object.freeze({ __version: 1, finite, height, timestamp, headers, median,
    subsidy, issued, btc, TERMINAL_SATS: terminal, SATS_PER_BTC: SATS, ZERO_SUBSIDY_HEIGHT: 6930000 });
})();
