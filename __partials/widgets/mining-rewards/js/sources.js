// __partials/widgets/mining-rewards/js/sources.js
(function () {
  "use strict";

  const W = window;
  if (W.ZZXMiningRewardSources?.__version >= 3) return;

  function normalizeBase(value) {
    return String(value || "").trim().replace(/\/+$/g,"");
  }

  function mempoolBase(core) {
    return normalizeBase(
      core?.ctx?.api?.MEMPOOL ||
      core?.ctx?.api?.MEMPOOL_API ||
      W.ZZX?.api?.MEMPOOL ||
      W.ZZX?.API?.MEMPOOL ||
      "https://mempool.space/api"
    );
  }

  function list(core) {
    const bases=W.ZZXWidgetSessionV1.bases(core);
    const base=bases[0];
    const candidates=bases.map(value=>`${value}/v1/mining/pools/24h`);

    return {
      price:"/bitcoin/bpi/api/latest.json",
      pools24h:candidates,
      blockFees:`${base}/v1/mining/blocks/fees/24h`
    };
  }

  W.ZZXMiningRewardSources = Object.freeze({
    __version:3,
    list
  });
})();
