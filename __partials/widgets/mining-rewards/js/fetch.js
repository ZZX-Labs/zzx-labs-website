// __partials/widgets/mining-rewards/js/fetch.js
(function () {
  "use strict";

  const W = window;
  if (W.ZZXMiningRewardsFetch?.__version >= 4) return;

  const finite=value=>W.ZZXWidgetBitcoinMath.finite(value);
  async function rawJSON(url,allowProxy=true,force=false){
    return W.ZZXWidgetSessionV1.request(url,"json",{force,ttl:5000,timeoutMs:10000,allowProxy});
  }

  function poolName(item) {
    const pool = item?.pool && typeof item.pool === "object" ? item.pool : null;

    return String(
      item?.name ??
      item?.poolName ??
      pool?.name ??
      item?.slug ??
      pool?.slug ??
      item?.tag ??
      item?.id ??
      "Unknown"
    ).trim() || "Unknown";
  }

  function parseBTCReward(item) {
    const direct = finite(
      item?.btc ??
      item?.rewardBtc ??
      item?.totalBtc ??
      item?.total_reward_btc
    );
    if (direct>=0) return {btc:direct, mode:"reported"};

    const sats = finite(
      item?.sats ??
      item?.rewardSats ??
      item?.totalSats ??
      item?.total_reward_sats ??
      item?.total_reward ??
      item?.totalReward
    );
    if (Number.isSafeInteger(sats)&&sats>=0) return {btc:sats/1e8, mode:"reported"};

    const subSats = finite(
      item?.subsidySats ??
      item?.subsidy_sats ??
      item?.subsidy ??
      item?.blockSubsidy
    );
    const feeSats = finite(
      item?.feesSats ??
      item?.fees_sats ??
      item?.fees ??
      item?.totalFees
    );

    if (subSats>=0) {
      return {
        btc:(
          (Number.isFinite(subSats) ? subSats : 0) +
          (feeSats>=0 ? feeSats : 0)
        )/1e8,
        mode:feeSats>=0?"reported":"subsidy-only reported"
      };
    }

    return {btc:NaN,mode:"estimate"};
  }

  function normalizePools(payload) {
    let arr = payload;

    if (!Array.isArray(arr) && payload && typeof payload === "object") {
      arr =
        (Array.isArray(payload.pools) && payload.pools) ||
        (Array.isArray(payload.data) && payload.data) ||
        (Array.isArray(payload.items) && payload.items) ||
        (Array.isArray(payload.results) && payload.results) ||
        [];
    }

    if (!Array.isArray(arr)) return [];

    return arr.map(item => {
      const blocks = finite(
        item?.blocks ??
        item?.blockCount ??
        item?.count ??
        item?.nBlocks ??
        item?.blocksMined ??
        item?.block_count ??
        item?.totalBlocks
      );

      const reward = parseBTCReward(item);

      return {
        name:poolName(item),
        blocks:Number.isFinite(blocks) ? blocks : NaN,
        btc:reward.btc,
        mode:reward.mode
      };
    }).filter(row => Number.isSafeInteger(row.blocks) && row.blocks >= 0);
  }

  async function fetchPools(candidates,force=false) {
    let lastError=null;

    for (const url of candidates || []) {
      try {
        const payload = await rawJSON(url,true,force);
        const rows = normalizePools(payload);
        if (rows.length) return {rows,source:url};
      } catch (error) {
        lastError=error;
      }
    }

    throw lastError || new Error("no usable mining-pool source");
  }

  async function fetchPrice(url,force=false) {
    const canonical=W.ZZXPrice?.current?.();
    const selected=finite(canonical?.price_usd??canonical?.priceUsd);
    if(Number.isFinite(selected)&&selected>0){
      return {price:selected,source:String(canonical?.label||"BitAvg")};
    }

    const data = await rawJSON(url,false,force);

    const price = finite(
      data?.price_usd ??
      data?.bpi_usd ??
      data?.vwap_usd ??
      data?.price
    );

    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("local BPI price unavailable");
    }

    return {
      price,
      source:data?.source || "ZZX Global BPI"
    };
  }

  async function fetchFeeSummary(url,force=false) {
    try {
      const data = await rawJSON(url,true,force);

      const direct = finite(
        data?.avgFeesPerBlockSats ??
        data?.meanFeesPerBlockSats ??
        data?.avg_fees_per_block_sats
      );

      if (Number.isFinite(direct) && direct >= 0) {
        return {avgFeeSats:direct,source:url};
      }

      if (Array.isArray(data)) {
        const values = data
          .map(row=>finite(
            row?.avgFees ??
            row?.avgFee ??
            row?.fees ??
            row?.totalFees ??
            row?.feesSats
          ))
          .filter(v=>Number.isFinite(v) && v>=0);

        if (values.length) {
          return {
            avgFeeSats:values.reduce((a,b)=>a+b,0)/values.length,
            source:url
          };
        }
      }
    } catch (_) {}

    return {avgFeeSats:NaN,source:""};
  }

  W.ZZXMiningRewardsFetch = Object.freeze({
    __version:4,
    rawJSON,
    normalizePools,
    fetchPools,
    fetchPrice,
    fetchFeeSummary
  });
})();
