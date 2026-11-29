(function () {
  "use strict";
  const W = window;
  if (W.ZZXMiningRewardsModel?.__version >= 2) return;
  const finite = value => W.ZZXWidgetBitcoinMath.finite(value);
  function build(rows, context = {}) {
    const input = (Array.isArray(rows) ? rows : []).filter(row => Number.isSafeInteger(finite(row.blocks)) && finite(row.blocks) >= 0);
    if (!input.length) throw new Error("No valid mining-pool block counts");
    const totalBlocks = input.reduce((sum, row) => sum + finite(row.blocks), 0);
    const subsidyBTC = finite(context.subsidyBTC), fee = finite(context.avgFeeSats), price = finite(context.priceUsd);
    const avgFeeSats = fee >= 0 ? fee : NaN, priceUsd = price > 0 ? price : NaN;
    const avgFeeBTC = avgFeeSats / 1e8;
    const estimatedPerBlock = subsidyBTC >= 0 ? subsidyBTC + (Number.isFinite(avgFeeBTC) ? avgFeeBTC : 0) : NaN;
    const out = input.map(row => {
      let btc = finite(row.btc), mode = row.mode || "reported";
      const blocks = finite(row.blocks);
      if (!(btc >= 0)) btc = NaN;
      if (!Number.isFinite(btc) && Number.isFinite(estimatedPerBlock)) {
        btc = blocks * estimatedPerBlock;
        mode = Number.isFinite(avgFeeBTC) ? "subsidy+fee estimate" : "subsidy-only estimate";
      }
      return { name: String(row.name || "Unknown"), blocks, share: totalBlocks > 0 ? blocks / totalBlocks : NaN,
        btc, usd: Number.isFinite(btc) && Number.isFinite(priceUsd) ? btc * priceUsd : NaN, mode };
    }).sort((a, b) => b.blocks - a.blocks || a.name.localeCompare(b.name));
    const known = out.filter(row => Number.isFinite(row.btc));
    const totalBTC = known.length ? known.reduce((sum, row) => sum + row.btc, 0) : NaN;
    return { rows: out, totalBlocks, totalBTC,
      totalUSD: Number.isFinite(totalBTC) && Number.isFinite(priceUsd) ? totalBTC * priceUsd : NaN,
      partial: known.length < out.length, unknownRewardPools: out.length - known.length,
      subsidyBTC: subsidyBTC >= 0 ? subsidyBTC : NaN, avgFeeSats, priceUsd };
  }
  W.ZZXMiningRewardsModel = Object.freeze({ __version: 2, build });
})();
