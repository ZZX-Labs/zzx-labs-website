// __partials/widgets/_shared/zzx-population.js
// ZZX-Labs shared world population model — v3
// Local mirror -> World Bank -> AllOrigins -> last known model / bundled estimate.
// Population is an annual-growth projection, never a real-time census.
(function () {
  "use strict";
  const W = window;
  if (Number(W.ZZXPopulation?.__version || 0) >= 3) return;

  const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const FAILURE_TTL_MS = 5 * 60 * 1000;
  const MAX_STALE_MS = 7 * 24 * 60 * 60 * 1000;
  const YEAR_MS = 365.2425 * 86400000;
  const ENDPOINTS = Object.freeze({
    local: "/bitcoin/bpi/api/population.json",
    worldBank: "https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=8",
    allOrigins: "https://api.allorigins.win/raw?url="
  });
  const FALLBACK = Object.freeze({
    anchorYear: 2022,
    anchorAt: Date.UTC(2022, 10, 15, 12),
    anchorPopulation: 8000000000,
    annualGrowth: 0.008,
    source: "Bundled population fallback model",
    liveAnchor: false,
    observations: Object.freeze([]),
    growthSource: "bundled-assumption",
    anchorTimeBasis: "bundled-milestone",
    transport: "bundled"
  });
  let model = null, expiresAt = 0, pending = null, controller = null, generation = 0;

  function finite(v) {
    if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  function positive(v) { const n = finite(v); return n > 0 ? n : NaN; }
  function yearOf(v) {
    const n = finite(v);
    return Number.isInteger(n) && n >= 1000 && n <= 9999 ? n : NaN;
  }
  function timestamp(v) {
    if (v == null || typeof v === "boolean" || (typeof v === "string" && !v.trim())) return NaN;
    if (v instanceof Date) return v.getTime();
    const n = finite(v);
    if (Number.isFinite(n)) {
      // Unix seconds or milliseconds; zero is valid. Estimate times use ms separately.
      const ms = n !== 0 && Math.abs(n) < 1e11 ? n * 1000 : n;
      return Number.isFinite(new Date(ms).getTime()) ? ms : NaN;
    }
    if (typeof v !== "string") return NaN;
    // Reject normalized-away invalid calendar dates such as February 30.
    const match = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
    if (match) {
      const [y,m,d] = match.slice(1).map(Number);
      const check = new Date(Date.UTC(y,m-1,d));
      if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m-1 || check.getUTCDate() !== d) return NaN;
    }
    return Date.parse(v);
  }
  function validGrowth(n) { return Number.isFinite(n) && n > -0.05 && n < 0.10 ? n : NaN; }
  function normalizeGrowth(value, unit) {
    const n = finite(value);
    if (!Number.isFinite(n)) return NaN;
    const u = String(unit ?? "").trim().toLowerCase();
    if (["percent", "percentage", "%", "pct"].includes(u)) return validGrowth(n / 100);
    if (["decimal", "fraction", "ratio"].includes(u)) return validGrowth(n);
    if (u) return NaN;
    // Preserve v2's historical interpretation for unlabelled growth values.
    return validGrowth(Math.abs(n) > 0.2 ? n / 100 : n);
  }
  function observationsOf(rows, worldBank = false) {
    const byYear = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      const year = yearOf(worldBank ? row?.date : row?.year);
      const population = positive(worldBank ? row?.value : row?.population ?? row?.value);
      if (Number.isFinite(year) && Number.isFinite(population) && !byYear.has(year)) {
        byYear.set(year, Object.freeze({year, population}));
      }
    }
    return Object.freeze([...byYear.values()].sort((a,b) => b.year-a.year));
  }
  function growthFromObservations(rows, anchorYear) {
    const eligible = rows.filter(row => row.year <= anchorYear);
    const a = eligible[0], b = eligible[1];
    return a && b ? validGrowth(Math.pow(a.population / b.population, 1 / (a.year-b.year)) - 1) : NaN;
  }
  function finalize(row) {
    return Object.freeze({...row, observations: Object.freeze([...row.observations]),
      growthUnit: "decimal", estimated: true, stale: !!row.stale});
  }
  function normalizeLocal(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const observations = observationsOf(data.observations);
    const explicitPopulation = data.anchor_population ?? data.anchorPopulation ?? data.population ?? data.value;
    const rawYear = data.anchor_year ?? data.anchorYear ?? data.year;
    const rawAt = data.anchor_at ?? data.anchorAt;
    let anchorYear = yearOf(rawYear), anchorAt = timestamp(rawAt), anchorTimeBasis = "explicit-anchor";
    if (rawYear != null && !Number.isFinite(anchorYear)) return null;
    if (rawAt != null && !Number.isFinite(anchorAt)) return null;
    if (Number.isFinite(anchorAt)) {
      const dateYear = new Date(anchorAt).getUTCFullYear();
      if (!Number.isFinite(yearOf(dateYear)) || (Number.isFinite(anchorYear) && anchorYear !== dateYear)) return null;
      anchorYear = dateYear;
    } else {
      if (!Number.isFinite(anchorYear) && explicitPopulation == null) anchorYear = observations[0]?.year;
      if (Number.isFinite(anchorYear)) {
        anchorAt = Date.UTC(anchorYear, 6, 1, 12);
        anchorTimeBasis = "annual-midyear";
      } else {
        // Legacy mirrors without an anchor date may supply updated_at as a proxy.
        anchorAt = timestamp(data.updated_at ?? data.updatedAt);
        if (!Number.isFinite(anchorAt)) return null;
        anchorYear = yearOf(new Date(anchorAt).getUTCFullYear());
        anchorTimeBasis = "legacy-update-proxy";
      }
    }
    if (!Number.isFinite(anchorYear) || !Number.isFinite(anchorAt)) return null;
    const population = positive(explicitPopulation ?? observations.find(row => row.year === anchorYear)?.population);
    if (!Number.isFinite(population)) return null;
    const percent = data.annual_growth_percent ?? data.annualGrowthPercent;
    let growth = normalizeGrowth(percent ?? data.annual_growth ?? data.annualGrowth ?? data.growth_rate ?? data.growthRate,
      percent != null ? "percent" : data.annual_growth_unit ?? data.annualGrowthUnit ?? data.growth_unit ?? data.growthUnit);
    let growthSource = "local-reported";
    if (!Number.isFinite(growth)) { growth = growthFromObservations(observations,anchorYear); growthSource = "observation-cagr"; }
    if (!Number.isFinite(growth)) { growth = FALLBACK.annualGrowth; growthSource = "bundled-assumption"; }
    return finalize({anchorYear,anchorAt,anchorPopulation:population,annualGrowth:growth,
      source:String(data.source || data.provider || "ZZX local population mirror"),
      liveAnchor:data.live_anchor !== false && data.liveAnchor !== false,
      observations,fetchedAt:Date.now(),growthSource,anchorTimeBasis,transport:"local-mirror",
      sourceUpdatedAt: Number.isFinite(timestamp(data.updated_at ?? data.updatedAt)) ? timestamp(data.updated_at ?? data.updatedAt) : null});
  }
  function normalizeWorldBank(payload) {
    if (!Array.isArray(payload) || !Array.isArray(payload[1])) return null;
    const rows = payload[1].filter(row =>
      (!row?.countryiso3code || row.countryiso3code === "WLD") &&
      (!row?.indicator?.id || row.indicator.id === "SP.POP.TOTL"));
    const observations = observationsOf(rows,true), latest = observations[0];
    if (!latest) return null;
    const growth = growthFromObservations(observations,latest.year);
    return finalize({anchorYear:latest.year,anchorAt:Date.UTC(latest.year,6,1,12),
      anchorPopulation:latest.population,annualGrowth:Number.isFinite(growth) ? growth : FALLBACK.annualGrowth,
      source:"World Bank · WLD/SP.POP.TOTL",liveAnchor:true,observations,fetchedAt:Date.now(),
      growthSource:Number.isFinite(growth) ? "observation-cagr" : "bundled-assumption",
      anchorTimeBasis:"annual-midyear",transport:"world-bank",sourceUpdatedAt:null});
  }
  function estimateFromModel(input, at) {
    if (!input) throw new Error("population model unavailable");
    const anchorPopulation = positive(input.anchorPopulation);
    const growth = normalizeGrowth(input.annualGrowth,input.growthUnit);
    const anchorAt = finite(input.anchorAt), when = at == null ? Date.now() : at instanceof Date ? at.getTime() : finite(at);
    if (!Number.isFinite(anchorPopulation)) throw new Error("invalid population anchor");
    if (!Number.isFinite(growth)) throw new Error("invalid population growth");
    if (!Number.isFinite(anchorAt) || !Number.isFinite(new Date(anchorAt).getTime())) throw new Error("invalid population anchor time");
    if (!Number.isFinite(when) || !Number.isFinite(new Date(when).getTime())) throw new Error("invalid estimate time");
    const years = (when-anchorAt)/YEAR_MS;
    const population = anchorPopulation * Math.pow(1+growth,years);
    if (!(Number.isFinite(population) && population > 0)) throw new Error("invalid population estimate");
    return {population,at:when,yearsFromAnchor:years,annualGrowth:growth,anchorYear:Number(input.anchorYear),
      anchorAt,anchorPopulation,source:String(input.source || "ZZXPopulation"),liveAnchor:!!input.liveAnchor,
      estimated:true,stale:!!input.stale,growthSource:input.growthSource || "unspecified",anchorTimeBasis:input.anchorTimeBasis || "unspecified",
      transport:input.transport || null,fetchedAt:input.fetchedAt ?? null,sourceUpdatedAt:input.sourceUpdatedAt ?? null};
  }
  function resolve(path) {
    if (W.ZZXAPI?.url) return W.ZZXAPI.url(path);
    if (!path.startsWith("/") || path.startsWith("//")) return path;
    const p = String(W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? W.document?.documentElement?.getAttribute("data-zzx-prefix") ?? "").trim().replace(/\/+$/, "");
    return /^\/(?!\/)[\w./~-]+$/.test(p) && !p.split("/").some(s=>s===".."||s===".") && path!==p && !path.startsWith(p+"/") ? p+path : path;
  }
  async function fetchJSON(path, signal) {
    const remote = /^https:\/\//i.test(path);
    if (W.ZZXAPI?.jsonStrict) return W.ZZXAPI.jsonStrict(path, {
      timeoutMs:9000,retries:1,retryDelayMs:350,cacheBust:!remote,
      credentials:remote ? "omit" : "same-origin",signal
    });
    const abort = new AbortController();
    const forward = () => abort.abort(signal.reason);
    if (signal.aborted) forward(); else signal.addEventListener("abort",forward,{once:true});
    const timer = W.setTimeout(()=>abort.abort(),9000);
    try {
      const r = await W.fetch(resolve(path),{cache:"no-store",credentials:remote?"omit":"same-origin",signal:abort.signal});
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } finally { W.clearTimeout(timer); signal.removeEventListener("abort",forward); }
  }
  function load(force = false) {
    if (pending) return pending;
    if (!force && model && Date.now() < expiresAt) return Promise.resolve(model);
    const epoch = generation, abort = new AbortController();
    controller = abort;
    const previous = model;
    const work = (async()=> {
      let next = null;
      const candidates = [
        [ENDPOINTS.local,normalizeLocal],
        [ENDPOINTS.worldBank,normalizeWorldBank],
        [ENDPOINTS.allOrigins+encodeURIComponent(ENDPOINTS.worldBank),p=>{
          const row = normalizeWorldBank(p);
          return row && finalize({...row,source:row.source+" · AllOrigins",transport:"allorigins"});
        }]
      ];
      for (const [path,parse] of candidates) {
        if (abort.signal.aborted) throw abort.signal.reason;
        try { next = parse(await fetchJSON(path,abort.signal)); } catch (_) {}
        if (abort.signal.aborted) throw abort.signal.reason;
        // Do not replace a source-backed model with an older anchor or a bundled mirror estimate.
        if (next && previous?.liveAnchor && (!next.liveAnchor || next.anchorAt < previous.anchorAt) && Date.now()-previous.fetchedAt <= MAX_STALE_MS) next = null;
        if (next) break;
      }
      if (epoch !== generation || abort.signal.aborted) throw abort.signal.reason ?? new Error("population cache cleared");
      const now = Date.now();
      let ttl = CACHE_TTL_MS;
      if (!next) {
        ttl = FAILURE_TTL_MS;
        next = previous?.liveAnchor && now-previous.fetchedAt <= MAX_STALE_MS
          ? finalize({...previous,stale:true})
          : finalize({...FALLBACK,fetchedAt:now,stale:false});
      } else if (!next.liveAnchor) ttl = FAILURE_TTL_MS;
      model = next; expiresAt = now+ttl;
      return model;
    })();
    const tracked = work.finally(()=>{ if (pending === tracked) { pending=null; controller=null; } });
    pending = tracked;
    return tracked;
  }
  async function estimate(at, force = false) { return estimateFromModel(await load(force),at); }
  function clear() {
    generation++; model=null; expiresAt=0;
    const abort = controller; pending=null; controller=null;
    abort?.abort(new DOMException("Population cache cleared","AbortError"));
  }
  W.ZZXPopulation = Object.freeze({__version:3,endpoints:ENDPOINTS,load,estimate,estimateFromModel,normalizeLocal,normalizeWorldBank,clear});
})();
