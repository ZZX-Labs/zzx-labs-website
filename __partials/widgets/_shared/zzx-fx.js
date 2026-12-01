// __partials/widgets/_shared/zzx-fx.js
// ZZX FX v7 — USD-base FX snapshots and canonical BitAvg quote consumption.
// Preserve the v6 API and catalog schema. No independent polling or weighting.
(function () {
  "use strict";
  const W = window, D = document;
  if (W.ZZXFX?.__version >= 7) return;

  const TTL = 30000;
  const FAILURE_COOLDOWN = 5000;
  const MAX_STALE = 300000; // Transport-cache age, not a source timestamp SLA.
  const PATHS = Object.freeze({
    rates: "/bitcoin/bpi/api/exchange_rates.json",
    currencies: "/bitcoin/bpi/api/currencies.json",
    latest: "/bitcoin/bpi/api/latest.json"
  });
  const source = D.currentScript?.src || "";
  const records = new Map();
  let generation = 0;
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);
  const object = value => !!value && typeof value === "object" && !Array.isArray(value);
  function finite(value) {
    if (typeof value !== "number" && typeof value !== "string") return NaN;
    if (typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return NaN;
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
  }
  function positive(value) { const n = finite(value); return n > 0 ? n : NaN; }
  function firstPrice(...values) {
    for (const v of values) { const n = positive(v); if (Number.isFinite(n)) return n; }
    return NaN;
  }
  function codeOf(value) {
    const code = String(value || "USD").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) throw new Error(`Invalid currency code: ${code}`);
    return code;
  }
  const isBTC = code => code === "BTC" || code === "XBT";
  function epoch(value) {
    if (typeof value === "number" || typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) {
      const n = Number(value), ms = n < 1e12 ? n * 1000 : n;
      return Number.isFinite(ms) && ms >= 0 && ms <= 8.64e15 ? ms : NaN;
    }
    return typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
  }
  function timestamp(...values) { return values.find(v => Number.isFinite(epoch(v))) ?? null; }
  function freeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  }
  function url(path) {
    if (typeof W.ZZXAPI?.url === "function") return W.ZZXAPI.url(path);
    let prefix = W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? D.documentElement?.getAttribute("data-zzx-prefix");
    if (prefix == null && source) {
      const pathname = new URL(source, W.location.href).pathname;
      const i = pathname.lastIndexOf("/__partials/widgets/_shared/zzx-fx.js");
      prefix = i >= 0 ? pathname.slice(0, i) : "";
    }
    prefix = String(prefix || "").trim().replace(/\/+$/, "");
    if (!/^\/(?!\/)[a-zA-Z0-9._~%/-]+$/.test(prefix) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(prefix)) prefix = "";
    return prefix + path;
  }
  async function json(path) {
    if (typeof W.ZZXAPI?.jsonStrict === "function") {
      return W.ZZXAPI.jsonStrict(path, {cacheBust: false, timeoutMs: 8000, retries: 1, dedupe: true});
    }
    const controller = new AbortController();
    const timer = W.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await W.fetch(url(path), {cache: "no-store", credentials: "same-origin", signal: controller.signal});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally { W.clearTimeout(timer); }
  }
  function validate(kind, data) {
    if (!object(data)) throw new Error(`Invalid ${kind} dataset`);
    if (kind === "rates") {
      if (!object(data.rates)) throw new Error("FX rates missing");
      for (const key of ["base", "base_currency", "baseCurrency", "base_code"]) {
        if (data[key] != null && String(data[key]).trim().toUpperCase() !== "USD") throw new Error("FX dataset must use USD as base");
      }
      // The documented contract is units of currency per USD, not its inverse.
      if (own(data.rates, "USD") && positive(data.rates.USD) !== 1) throw new Error("Invalid USD base rate");
      if (!Object.entries(data.rates).some(([k,v]) => /^[A-Z]{3}$/.test(k) && k !== "USD" && !isBTC(k) && positive(v) > 0)) throw new Error("No usable fiat rates");
    } else if (kind === "currencies" && !Array.isArray(data.currencies) && !Array.isArray(data.order)) {
      throw new Error("Invalid currency catalog");
    } else if (kind === "latest") {
      const valid = typeof W.ZZXPrice?.fromLatest === "function" ? W.ZZXPrice.fromLatest(data) : [...MODES].some(m=>latestQuote(data,m));
      if (!valid) throw new Error("BTC/USD unavailable: no usable price in dataset");
    }
    return freeze(data);
  }
  // Independent caches: a catalog or BTC failure cannot poison fiat rates.
  // A force refresh bypasses TTL but shares already in-flight work.
  async function dataset(kind, force = false) {
    const key = `${kind}:${url(PATHS[kind])}`;
    let entry = records.get(key);
    if (!entry) { entry = {value:null, at:0, pending:null, failed:false, failedAt:0, error:null}; records.set(key,entry); }
    const snapshot = stale => Object.freeze({value:entry.value, at:entry.at, stale:stale || entry.value?.stale === true});
    if (entry.pending) return entry.pending;
    if (!force && entry.value && !entry.failed && Date.now()-entry.at < TTL) return snapshot(false);
    if (!force && entry.failed && Date.now()-entry.failedAt < FAILURE_COOLDOWN) {
      if (entry.value && Date.now()-entry.at <= MAX_STALE) return snapshot(true);
      throw entry.error;
    }
    const started = generation;
    const pending = (async () => {
      try {
        const value = validate(kind, await json(PATHS[kind]));
        entry.value = value; entry.at = Date.now(); entry.failed = false;
        return snapshot(false);
      } catch (error) {
        entry.failed = true; entry.failedAt = Date.now(); entry.error = error;
        if (entry.value && Date.now()-entry.at <= MAX_STALE) return snapshot(true);
        throw error;
      } finally {
        if (started === generation && records.get(key) === entry) entry.pending = null;
      }
    })();
    entry.pending = pending;
    return pending;
  }
  function clearCache() { generation++; records.clear(); }
  function cachedLatest() {
    const entry = records.get(`latest:${url(PATHS.latest)}`);
    return entry?.value ? {value:entry.value, at:entry.at, stale:entry.failed || Date.now()-entry.at >= TTL || entry.value.stale === true} : null;
  }
  async function load(force = false) {
    const [rates,currencies,latest] = await Promise.all(Object.keys(PATHS).map(k => dataset(k,force)));
    return Object.freeze({rates:rates.value, currencies:currencies.value, latest:latest.value,
      at:Math.min(rates.at,currencies.at,latest.at), stale:rates.stale || currencies.stale || latest.stale,
      freshness:Object.freeze({rates:rates.at,currencies:currencies.at,latest:latest.at})});
  }

  const MODES = new Set(["off","bpi","global-bpi"]);
  function selectedMode() {
    let mode;
    try { mode = W.ZZXBPIWeightingController?.getMode?.(); } catch (_) {}
    if (MODES.has(mode)) return mode;
    if (MODES.has(W.ZZXBPIWeighting?.mode)) return W.ZZXBPIWeighting.mode;
    try { mode = W.localStorage.getItem("zzx.bpi.weighting.mode.v2"); } catch (_) {}
    return MODES.has(mode) ? mode : "off";
  }
  const labelFor = m => m === "bpi" ? "BPI Weighted" : m === "global-bpi" ? "Global BPI Weighted" : "Unweighted";
  function quoteOf(q, stale = false) {
    const price = positive(q?.price_usd ?? q?.priceUsd);
    if (q?.available === false || !Number.isFinite(price)) return null;
    return Object.freeze({priceUsd:price, label:String(q.label || labelFor(q.mode)),
      sourceId:String(q.sourceId || `bitavg:${q.mode || "off"}`), timestamp:timestamp(q.observed_at,q.timestamp),
      source_updated_at:timestamp(q.source_updated_at), mode:q.mode || "off",
      authoritative:q.authoritative === true, stale:q.stale === true || stale});
  }
  // Only used when ZZXPrice is not installed. Legacy sources must declare
  // compatible weighting provenance; a generic price cannot fill all modes.
  function legacyQuote(latest) {
    const m = selectedMode();
    const field = {off:"raw_price_usd",bpi:"bpi_weighted_price_usd","global-bpi":"global_bpi_weighted_price_usd"}[m];
    const global = W.ZZXCanonicalBitcoinPrice || W.ZZXBitAvgPrice;
    if (global?.authoritative === true || global?.mode === m) {
      const p = firstPrice(global[field], global.mode === m && global.available !== false ? global.price_usd : NaN);
      if (global.authoritative === true || Number.isFinite(p)) return quoteOf({...global,mode:m,price_usd:p,available:Number.isFinite(p),label:labelFor(m)});
    }
    const selection = W.ZZXBPISelection || W.ZZXSelectedBPI;
    if (selection && (selection.weightingMode ?? selection.weighting_mode ?? "off") === m) {
      const p = firstPrice(selection.priceUsd,selection.price_usd);
      if (Number.isFinite(p)) return quoteOf({mode:m,price_usd:p,label:selection.label,sourceId:selection.sourceId||selection.source_id||"ticker-selection",observed_at:selection.timestamp,source_updated_at:selection.sourceTimestamp,stale:selection.stale});
    }
    // Historical live/global sources are valid only for their declared mode.
    const live = W.ZZXLiveBPISnapshot;
    if (live && (live.weightingMode ?? live.weighting_mode ?? live.mode) === m) {
      const q = quoteOf({mode:m,price_usd:firstPrice(live.price_usd,live.bpi_usd),label:"Live BPI",sourceId:"browser-live-bpi",observed_at:live.updated_at,stale:live.stale});
      if (q) return q;
    }
    if (m === "global-bpi" && W.ZZXGlobalBPI) {
      const g = W.ZZXGlobalBPI;
      const q = quoteOf({mode:m,price_usd:firstPrice(g.price_usd,g.priceUsd),label:"Global BPI",sourceId:"global-bpi",observed_at:g.updated_at,stale:g.stale});
      if (q) return q;
    }
    return latestQuote(latest,m);
  }
  function latestQuote(latest,m) {
    if (!latest) return null;
    const region = String(latest.native_region ?? latest.bpi_country ?? latest.default_country ?? "US").toUpperCase();
    const native = latest.national_bpi?.[region], g = latest.global_bpi, avg = latest.weighted_average;
    const declared = latest.weighting_mode ?? latest.weightingMode ?? latest.mode;
    const generic = declared === m ? firstPrice(latest.price_usd,latest.bpi_usd) : NaN;
    const p = m === "off" ? firstPrice(latest.raw_price_usd,latest.unweighted_price_usd,g?.unweighted_price_usd,avg?.unweighted_price_usd,generic)
      : m === "bpi" ? firstPrice(native?.weighted_price_usd,latest.bpi_weighted_price_usd,avg?.price_usd,avg?.vwap_usd,generic)
      : firstPrice(g?.weighted_price_usd,g?.price_usd,latest.global_bpi_weighted_price_usd,latest.global_bpi_usd,generic);
    return quoteOf({mode:m,price_usd:p,observed_at:timestamp(latest.observed_at,latest.updated_at,latest.generated_at),source_updated_at:timestamp(latest.source_updated_at,latest.updated_at),stale:latest.stale});
  }
  async function btcQuote(force = false) {
    const service = W.ZZXPrice;
    if (typeof service?.current === "function") {
      let q = service.current();
      // Authoritative unavailability is terminal; never substitute another mode.
      if (q?.authoritative === true || service.priceSet?.()?.authoritative === true) {
        const result = quoteOf(q); if (result) return result;
        throw new Error("BTC/USD unavailable for selected weighting mode");
      }
      const previous = cachedLatest();
      if (!force && previous && Date.now()-previous.at < TTL && !previous.stale) {
        q = service.current(previous.value);
        const result = quoteOf(q); if (result) return result;
      }
      // A live provisional selection need not trigger an independent request.
      if (!force && !previous && q?.provider === "ticker-selection") {
        const result = quoteOf(q); if (result) return result;
      }
      const fresh = await dataset("latest",force);
      q = service.current(fresh.value);
      const result = quoteOf(q, q?.authoritative !== true && fresh.stale);
      if (result) return result;
    } else {
      const previous = cachedLatest();
      const live = legacyQuote(null);
      if (live && (!force || live.authoritative)) return live;
      if (W.ZZXCanonicalBitcoinPrice?.authoritative === true || W.ZZXBitAvgPrice?.authoritative === true) throw new Error("BTC/USD unavailable for selected weighting mode");
      if (!force && previous && !previous.stale) { const q = legacyQuote(previous.value); if (q) return q; }
      const fresh = await dataset("latest",force);
      const q = legacyQuote(fresh.value);
      if (q) return Object.freeze({...q,stale:q.stale || fresh.stale});
    }
    throw new Error("BTC/USD unavailable for selected weighting mode");
  }
  function providerLabel(rates) {
    const providers = rates?.providers;
    const label = (v,k) => typeof v === "string" ? v : object(v) ? String(v.name || v.id || k || "") : k || "";
    let list = [];
    if (Array.isArray(providers)) list = providers.filter(v=>typeof v === "string" || object(v)).map(v=>label(v));
    else if (object(providers)) list = Object.entries(providers).filter(([,v])=>v !== false && v != null).map(([k,v])=>label(v,k));
    return [...new Set(list.filter(Boolean))].join(" + ") || String(rates?.provider || rates?.source || "");
  }
  function normalizeCatalog(currencies,rates) {
    const rows = new Map(), order = [], seen = new Set();
    const add = value => {
      if (typeof value !== "string") return;
      const code = value.trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code) && !seen.has(code)) { seen.add(code); order.push(code); }
    };
    for (const row of Array.isArray(currencies.currencies) ? currencies.currencies : []) {
      const code = String(row?.code || "").trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code)) rows.set(code,row);
    }
    if (Array.isArray(currencies.order)) currencies.order.forEach(add);
    rows.forEach((_,code)=>add(code));
    const names = {}, symbols = {};
    for (const [map,target,field] of [[currencies.names,names,"name"],[currencies.symbols,symbols,"symbol"]]) {
      for (const [k,v] of Object.entries(object(map)?map:{})) {
        const code = k.trim().toUpperCase();
        if (/^[A-Z]{3}$/.test(code) && typeof v === "string") target[code] = v;
      }
      rows.forEach((row,code)=>{if (!target[code] && typeof row[field] === "string") target[code] = row[field];});
    }
    const available = order.filter(code => code === "USD" || !isBTC(code) && own(rates.rates,code) && positive(rates.rates[code]) > 0);
    const defaultCode = String(currencies.default || "USD").trim().toUpperCase();
    return {schema:"zzx-fx-catalog-v6",order,names,symbols,count:order.length,available,availableCount:available.length,
      default:seen.has(defaultCode) ? defaultCode : seen.has("USD") ? "USD" : order[0] || "USD"};
  }
  async function catalog(force = false) {
    const [currencies,rates] = await Promise.all([dataset("currencies",force),dataset("rates",force)]);
    const result = normalizeCatalog(currencies.value,rates.value);
    // BTC/XBT availability is determined by the canonical quote, not FX rows.
    let quote = null;
    if (result.order.some(isBTC)) {
      try { quote = await btcQuote(force); } catch (_) { /* Fiat catalog remains usable. */ }
    }
    if (quote) result.available = result.order.filter(code=>result.available.includes(code)||isBTC(code));
    result.availableCount = result.available.length;
    return freeze({...result,stale:currencies.stale || rates.stale,updated_at:timestamp(rates.value.updated_at)});
  }
  function fiatRate(code, snapshot) {
    if (code === "USD") return {rate:1,provider:"USD base",updated_at:null,convention:"1 USD = 1 USD",stale:false};
    const data = snapshot?.value;
    const value = own(data?.rates,code) ? positive(data.rates[code]) : NaN;
    if (!Number.isFinite(value)) throw new Error(`FX rate unavailable for ${code}`);
    return {rate:value,provider:providerLabel(data)||"ZZX local FX mirror",updated_at:timestamp(data.updated_at),
      convention:data.convention||"1 USD = rates[CODE] CODE",stale:snapshot.stale};
  }
  function bitcoinRate(q) {
    const value = 1/q.priceUsd;
    if (!Number.isFinite(value) || value <= 0) throw new Error("Invalid BTC rate");
    return {rate:value,provider:q.label,updated_at:q.timestamp,source_updated_at:q.source_updated_at,convention:"1 USD = rate BTC",stale:q.stale,mode:q.mode,authoritative:q.authoritative};
  }
  async function rate(code, force = false) {
    const currency = codeOf(code);
    return Object.freeze(isBTC(currency) ? bitcoinRate(await btcQuote(force)) : fiatRate(currency,currency === "USD" ? null : await dataset("rates",force)));
  }
  const liveRate = code => rate(code,false);
  async function convertDetailed(value,from,to) {
    const amount = finite(value);
    if (!Number.isFinite(amount)) throw new Error("Invalid conversion amount");
    const a = codeOf(from), b = codeOf(to);
    const needFiat = [a,b].some(code=>code !== "USD" && !isBTC(code));
    // Capture one fiat snapshot, then one canonical BTC quote for both legs.
    const fx = needFiat ? await dataset("rates") : null;
    const q = isBTC(a) || isBTC(b) ? await btcQuote() : null;
    const basis = code => {
      if (isBTC(code)) return {...bitcoinRate(q),usdPerUnit:q.priceUsd,sourceTime:q.source_updated_at ?? q.timestamp};
      const r = fiatRate(code,fx); return {...r,usdPerUnit:1/r.rate,sourceTime:r.updated_at};
    };
    const f = basis(a), t = basis(b);
    const unitRate = f.usdPerUnit / t.usdPerUnit;
    const usdValue = amount * f.usdPerUnit;
    const output = amount * unitRate;
    if (![unitRate,usdValue,output].every(Number.isFinite) || unitRate <= 0 || f.usdPerUnit <= 0 || t.usdPerUnit <= 0) throw new Error("Non-finite conversion result");
    const times = [f.updated_at,t.updated_at].filter(v=>Number.isFinite(epoch(v))).sort((x,y)=>epoch(x)-epoch(y));
    const sourceTimes = [f.sourceTime,t.sourceTime].filter(v=>Number.isFinite(epoch(v))).sort((x,y)=>epoch(x)-epoch(y));
    return Object.freeze({value:output,usdValue,from:a,to:b,amount,unitRate,
      providers:Object.freeze([f.provider,t.provider].filter(Boolean)),updated_at:times[0]??null,newest_updated_at:times.at(-1)??null,
      source_updated_at:sourceTimes[0]??null,stale:f.stale || t.stale,
      from_updated_at:f.updated_at,to_updated_at:t.updated_at,weightingMode:q?.mode??null,authoritative:q?.authoritative??null});
  }
  async function convert(value,from,to) { return (await convertDetailed(value,from,to)).value; }
  async function btcPriceUsd() { return (await btcQuote()).priceUsd; }
  W.ZZXFX = Object.freeze({__version:7,load,rate,liveRate,convert,convertDetailed,catalog,btcPriceUsd,btcQuote,providerLabel,clearCache});
})();
