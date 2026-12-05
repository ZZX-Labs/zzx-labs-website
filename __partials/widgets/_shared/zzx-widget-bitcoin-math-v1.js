/* ZZX Bitcoin Math v2 — pure, strict-input header statistics and exact subsidy math.
 * Header consistency checks are not proof-of-work or consensus validation.
 * Scheduled issuance includes genesis; it is not measured circulating supply.
 */
(function () {
  "use strict";
  const W = window;
  if (W.ZZXWidgetBitcoinMath?.__version >= 2) return;

  const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const INTEGER = /^[+-]?\d+$/;
  const MAX_HEIGHT = BigInt(Number.MAX_SAFE_INTEGER);
  const MAX_TIMESTAMP = 0xffffffff;
  const TARGET_SECONDS = 600;
  const HALVING = 210000n, INITIAL = 5000000000n, SATS = 100000000n;
  const ERA_COUNT = 33n;
  const ZERO_HEIGHT = Number(HALVING * ERA_COUNT);

  function finite(value) {
    if (typeof value === "string") {
      const s = value.trim();
      if (!DECIMAL.test(s)) return NaN;
      value = Number(s);
    }
    return typeof value === "number" && Number.isFinite(value) ? value : NaN;
  }

  // Preserve decimal/scientific notation without rounding a fractional or
  // out-of-range string into an apparently valid integer.
  function exactHeightString(value) {
    const s = value.trim();
    const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(s);
    if (!match || s.length > 256) throw new Error("Invalid block height");
    const fraction = match[3] ?? match[4] ?? "";
    let digits = ((match[2] || "") + fraction).replace(/^0+/, "");
    if (!digits) return 0n;
    const exponent = Number(match[5] || 0), shift = exponent - fraction.length;
    if (match[1] === "-" || !Number.isSafeInteger(shift)) throw new Error("Invalid block height");
    if (shift < 0) {
      const cut = digits.length + shift;
      if (cut <= 0 || /[1-9]/.test(digits.slice(cut))) throw new Error("Invalid block height");
      digits = digits.slice(0, cut);
    } else {
      if (digits.length + shift > 16) throw new Error("Invalid block height");
      digits += "0".repeat(shift);
    }
    if (digits.length > 16) throw new Error("Invalid block height");
    return BigInt(digits);
  }

  function height(value) {
    if (typeof value === "string") value = exactHeightString(value);
    if (typeof value === "bigint") {
      if (value < 0n || value > MAX_HEIGHT) throw new Error("Invalid block height");
      return Number(value);
    }
    const n = finite(value);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Invalid block height");
    return n === 0 ? 0 : n;
  }

  // Accept the legacy seconds/milliseconds convention. Bitcoin header time
  // is an unsigned 32-bit integer in seconds, not an ISO date or fractional time.
  function timestamp(value) {
    let n;
    try { n = typeof value === "bigint" ? NaN : height(value); } catch (_) { return NaN; }
    if (n >= 1e11) n /= 1000;
    return Number.isInteger(n) && n > 0 && n <= MAX_TIMESTAMP ? n : NaN;
  }

  function middle(a, b) {
    const sum = a + b;
    return Number.isFinite(sum) ? sum / 2 : a / 2 + b / 2;
  }

  function median(values) {
    if (!Array.isArray(values)) return NaN;
    const sorted = values.map(finite).filter(Number.isFinite).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return !sorted.length ? NaN : sorted.length % 2 ? sorted[mid] : middle(sorted[mid - 1], sorted[mid]);
  }

  // Full hashes compare case-insensitively. Opaque legacy identifiers remain
  // accepted for compatibility with historical/local providers and fixtures.
  function identifier(value) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.length > 256 || /\s|[\x00-\x1f\x7f]/.test(value)) {
      throw new Error("Invalid block identifier");
    }
    return /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : value;
  }

  function aliases(row, a, b) {
    const first = identifier(row[a]), second = identifier(row[b]);
    if (first && second && first !== second) throw new Error("Conflicting block identifiers: " + a + " / " + b);
    return first || second;
  }

  function headers(input, limit = 10) {
    if (!Array.isArray(input)) throw new Error("Block provider returned no block list");
    if (limit !== "all" && (!Number.isSafeInteger(limit) || limit < 2)) throw new Error("Invalid sample window");
    const seen = new Map();
    let invalid = 0, duplicates = 0, highest = -1;
    for (const row of input) {
      let h;
      if (!row || typeof row !== "object" || Array.isArray(row)) { invalid++; continue; }
      try { h = height(row.height); } catch (_) { invalid++; continue; }
      highest = Math.max(highest, h);
      const ts = timestamp(row.timestamp);
      if (!Number.isFinite(ts)) { invalid++; continue; }
      const hash = aliases(row, "id", "hash");
      const previous = aliases(row, "previousblockhash", "previous_block_hash");
      const old = seen.get(h);
      if (old) {
        if (old.row.timestamp !== ts || (old.hash && hash && old.hash !== hash) ||
            (old.previous && previous && old.previous !== previous)) {
          throw new Error("Conflicting headers at height " + h);
        }
        // Do not let an earlier incomplete duplicate mask later chain links.
        // First observation owns other metadata, missing fields may be filled.
        for (const [key, value] of Object.entries(row)) {
          if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
          if (old.row[key] == null || old.row[key] === "") old.row[key] = value;
        }
        old.hash ||= hash;
        old.previous ||= previous;
        duplicates++;
        continue;
      }
      seen.set(h, { row: { ...row, height: h, timestamp: ts }, hash, previous });
    }
    const sorted = [...seen.values()].sort((a, b) => b.row.height - a.row.height);
    if (!sorted.length) throw new Error("No valid Bitcoin block headers");
    if (sorted[0].row.height < highest) throw new Error("Latest block header has an invalid timestamp");
    const sample = limit === "all" ? sorted : sorted.slice(0, limit);
    const rows = sample.map(entry => entry.row);
    const intervals = [];
    let gaps = 0, missingBlocks = 0, last = NaN;
    let linked = 0, unlinked = 0, sum = 0, mean = 0, m2 = 0;
    let fast = 0, slow = 0, exact = 0, negative = 0, long = 0;
    for (let i = 0; i < sample.length - 1; i++) {
      const newer = sample[i], older = sample[i + 1];
      const distance = newer.row.height - older.row.height;
      if (distance !== 1) { gaps++; missingBlocks += distance - 1; continue; }
      if (newer.previous && older.hash) {
        if (newer.previous !== older.hash) throw new Error("Block headers do not form a consistent chain");
        linked++;
      } else unlinked++;
      // Miner-declared timestamps need not increase between consecutive blocks.
      // Keep zero and negative intervals; never fabricate missing intervals.
      const delta = newer.row.timestamp - older.row.timestamp;
      intervals.push(delta);
      if (i === 0) last = delta;
      sum += delta;
      const d = delta - mean;
      mean += d / intervals.length;
      m2 += d * (delta - mean);
      if (delta < TARGET_SECONDS) fast++;
      else if (delta > TARGET_SECONDS) slow++;
      else exact++;
      if (delta < 0) negative++;
      if (delta >= 7200) long++;
    }
    const count = intervals.length;
    const actual = count ? sum : NaN;
    // Preserve the arithmetic mean used by existing consumers. Welford's
    // centered accumulator avoids cancellation in population variance.
    const average = count ? sum / count : NaN;
    const ideal = count ? count * TARGET_SECONDS : NaN;
    const spanBlocks = rows[0].height - rows[rows.length - 1].height;
    return {
      rows, intervals, tip: rows[0], newest: rows[0], oldest: rows[rows.length - 1],
      count, sampleCount: rows.length, invalid, duplicates, gaps, last, actual,
      ideal, drift: count ? actual - ideal : NaN,
      mean: average, median: median(intervals), std: count ? Math.sqrt(Math.max(0, m2 / count)) : NaN,
      blocksPerDay: average > 0 ? 86400 / average : NaN,
      deltaPct: count ? (average / TARGET_SECONDS - 1) * 100 : NaN,
      fast, slow, exact, negative, long,
      // Additive diagnostics: gaps count discontinuities, not missing heights.
      spanBlocks, missingBlocks, contiguous: gaps === 0,
      linkedIntervals: linked, unlinkedIntervals: unlinked,
      intervalCoverage: spanBlocks > 0 ? count / spanBlocks : NaN
    };
  }

  // Precompute the 33 nonzero subsidy eras using integer right shifts.
  const rewards = [], cumulative = [0n];
  for (let era = 0n; era < ERA_COUNT; era++) {
    const reward = INITIAL >> era;
    rewards.push(reward);
    cumulative.push(cumulative[cumulative.length - 1] + reward * HALVING);
  }
  const terminal = cumulative[cumulative.length - 1];

  function subsidy(h) {
    const era = BigInt(height(h)) / HALVING;
    return era >= ERA_COUNT ? 0n : rewards[Number(era)];
  }

  // Inclusive through height h, including block zero. O(1), exact satoshis.
  function issued(h) {
    const n = BigInt(height(h)), era = n / HALVING;
    if (era >= ERA_COUNT) return terminal;
    const i = Number(era);
    return cumulative[i] + (n % HALVING + 1n) * rewards[i];
  }

  function btc(sats) {
    let n;
    if (typeof sats === "bigint") n = sats;
    else if (typeof sats === "number" && Number.isSafeInteger(sats)) n = BigInt(sats);
    else if (typeof sats === "string" && INTEGER.test(sats.trim())) n = BigInt(sats.trim());
    else throw new Error("Invalid satoshi amount: expected an exact integer");
    const abs = n < 0n ? -n : n;
    return (n < 0n ? "−" : "") + (abs / SATS) + "." + (abs % SATS).toString().padStart(8, "0");
  }

  W.ZZXWidgetBitcoinMath = Object.freeze({ __version: 2, finite, height, timestamp, headers, median,
    subsidy, issued, btc, TERMINAL_SATS: terminal, SATS_PER_BTC: SATS, ZERO_SUBSIDY_HEIGHT: ZERO_HEIGHT });
})();
