/* __partials/widgets/clock-drift/js/model.js */
(function () {
  "use strict";
  const W = window;
  if (W.ZZXClockDriftModel?.__version >= 2) return;

  function numeric(value) {
    if (typeof value === "string") {
      if (!/^\d+(?:\.\d+)?$/.test(value.trim())) return NaN;
      value = Number(value);
    }
    return typeof value === "number" && Number.isFinite(value) ? value : NaN;
  }

  function timestamp(value) {
    let n = numeric(value);
    if (n >= 1e11) n /= 1000; // Also accept epoch milliseconds from adapters.
    return Number.isInteger(n) && n > 0 && n <= 0xffffffff ? n : NaN;
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function build(blocks, options) {
    if (!Array.isArray(blocks)) throw new Error("Block provider returned no block list");
    const requested = options?.windowBlocks ?? 10;
    if (requested !== "all" && (!Number.isInteger(requested) || requested < 2)) {
      throw new Error("Sample window must contain at least two blocks");
    }
    const byHeight = new Map();
    let invalid = 0, duplicates = 0, highestHeight = -1;
    for (const block of blocks) {
      const height = numeric(block?.height);
      if (!Number.isSafeInteger(height) || height < 0) { invalid++; continue; }
      highestHeight = Math.max(highestHeight, height);
      const ts = timestamp(block?.timestamp);
      if (!Number.isFinite(ts)) { invalid++; continue; }
      const normalized = { ...block, height, timestamp: ts };
      const previous = byHeight.get(height);
      if (previous) {
        const oldHash = previous.id || previous.hash;
        const newHash = block.id || block.hash;
        if (previous.timestamp !== ts || (oldHash && newHash && oldHash !== newHash)) {
          throw new Error("Conflicting block records at height " + height + "; refresh the chain snapshot");
        }
        duplicates++;
        continue;
      }
      byHeight.set(height, normalized);
    }
    const sorted = Array.from(byHeight.values()).sort((a, b) => b.height - a.height);
    if (!sorted.length) throw new Error("No valid block heights and header timestamps");
    if (sorted[0].height < highestHeight) throw new Error("Latest block has an invalid header timestamp");
    const sample = requested === "all" ? sorted : sorted.slice(0, requested);
    const intervals = [];
    let last = null, gaps = 0;
    for (let i = 0; i < sample.length - 1; i++) {
      const newer = sample[i], older = sample[i + 1];
      if (newer.height - older.height !== 1) { gaps++; continue; }
      // Header times are miner-reported. Negative and long deltas are valid observations.
      const delta = newer.timestamp - older.timestamp;
      intervals.push(delta);
      if (i === 0) last = delta;
    }
    return {
      tip: sample[0], tipTs: sample[0].timestamp, last,
      mean: intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : null,
      median: median(intervals), count: intervals.length,
      sampleCount: sample.length, available: sorted.length, gaps, invalid, duplicates,
      negative: intervals.filter(value => value < 0).length,
      long: intervals.filter(value => value >= 7200).length
    };
  }

  W.ZZXClockDriftModel = Object.freeze({ __version: 2, build });
})();
