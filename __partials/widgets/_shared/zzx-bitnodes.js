// __partials/widgets/_shared/zzx-bitnodes.js
// Shared local-first Bitcoin node telemetry. Provider v10; snapshot schema v9.
// Source timestamps are not retrieval timestamps. Unknown values remain null.
(function () {
  "use strict";
  const W = window;
  if (W.ZZXBitnodes?.__version >= 10) {
    W.ZZXBitnodesData ||= W.ZZXBitnodes;
    return;
  }
  const DEFAULT_REFRESH_MS = 5000, DEFAULT_STALE_MS = 86400000;
  const CONFIG_URL = "/bitcoin/bitnodes/api/sources.json";
  const HISTORY_URL = "/bitcoin/bitnodes/api/history.json";
  const EVENT = "zzx:bitnodes:update";
  const CACHE_KEY = "zzx.bitnodes.shared.snapshot.v8";
  const HISTORY_KEY = "zzx.bitnodes.shared.history.v4";
  const HISTORY_MAX = 1440, GEO_TTL = 60000, CONFIG_TTL = 300000;
  const FUTURE_TOLERANCE = 300000, CACHE_MAX_CHARS = 1500000;
  const LOCAL = [
    "/bitcoin/bitnodes/api/snapshots/latest.json",
    "/bitcoin/bitnodes/api/zzxbitnodes/latest.json",
    "/bitcoin/bitnodes/api/btcnodes/normalized/latest.json",
    "/bitcoin/bitnodes/api/aggregate/canonical/latest.json"
  ];
  const GEOGRAPHY_CANDIDATES = [
    "/bitcoin/bitnodes/maps/data/nodes.geojson",
    "/bitcoin/bitnodes/live-map/data/nodes.geojson",
    "/bitcoin/bitnodes/maps/zzxbitnodes/data/nodes.geojson",
    "/bitcoin/bitnodes/live-map/zzxbitnodes/data/nodes.geojson",
    "/bitcoin/bitnodes/maps/data/map-points.geojson",
    "/bitcoin/bitnodes/live-map/data/map-points.geojson",
    "/bitcoin/bitnodes/maps/data/map-nodes.json",
    "/bitcoin/bitnodes/live-map/data/map-nodes.json"
  ];
  const state = {snapshot:null, raw:null, source:null, transport:null,
    stale:false, updatedAt:0, fetchedAt:0, attemptedAt:0, lastError:null,
    inflight:null, config:null, configAt:0, configInflight:null,
    history:null, historyAt:0, historyInflight:null, geography:null,
    geographyAt:0, geographyInflight:null, subscribers:new Set(),
    timer:null, running:false, generation:0};
  const text = v => String(v ?? "").trim();
  function finite(v) {
    if ((typeof v !== "number" && typeof v !== "string") || !text(v)) return NaN;
    const n = Number(v); return Number.isFinite(n) ? n : NaN;
  }
  const number = v => Number.isFinite(finite(v)) ? finite(v) : null;
  const nonnegative = v => finite(v) >= 0 ? finite(v) : null;
  const count = v => Number.isSafeInteger(finite(v)) && finite(v) >= 0 ? finite(v) : null;
  const bounded = (v, fallback, min, max) => Number.isFinite(finite(v)) ? Math.min(max, Math.max(min, finite(v))) : fallback;
  const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const first = (...values) => values.find(v => v !== null && v !== undefined && text(v) !== "");
  function freeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      for (const v of Object.values(value)) freeze(v);
      Object.freeze(value);
    }
    return value;
  }
  function parseTime(v) {
    if (v == null || !text(v)) return null;
    const n = finite(v);
    const ms = Number.isFinite(n) ? (n > 0 && n < 1e11 ? n * 1000 : n) : Date.parse(text(v));
    return Number.isFinite(ms) && ms > 0 && ms <= 8.64e15 ? ms : null;
  }
  const addressKey = v => text(v).toLowerCase();
  function normalizeCountryCode(v) {
    const code = text(v).toUpperCase();
    return /^[A-Z]{2}$/.test(code) && !["XX","ZZ","EU","AP","UN"].includes(code) ? code : "";
  }
  function countryFlag(v) {
    const iso = normalizeCountryCode(v);
    return iso ? String.fromCodePoint(...Array.from(iso, c => 127397 + c.charCodeAt(0))) : "\u{1F3F4}";
  }
  let displayNames;
  try { displayNames = new Intl.DisplayNames(["en"], {type:"region", fallback:"none"}); } catch (_) {}
  const countryNames = new Map();
  function countryName(v, hint="") {
    const iso = normalizeCountryCode(v), supplied = text(hint);
    if (!iso) return "Unlocated";
    if (supplied && !/^(unknown|n\/?a|null|none|--|unlocated)$/i.test(supplied)) return supplied;
    if (iso === "XK") return "Kosovo";
    if (!countryNames.has(iso)) {
      let label; try { label = displayNames?.of(iso); } catch (_) {}
      countryNames.set(iso, label || iso);
    }
    return countryNames.get(iso);
  }
  function countryMeta(code, nameHint="", flagHint="") {
    const iso = normalizeCountryCode(code), name = countryName(iso,nameHint);
    const flag = iso ? text(flagHint) || countryFlag(iso) : countryFlag("");
    return Object.freeze({code:iso||"--",name,flag,located:!!iso,label:`${flag} ${name} · ${iso||"--"}`});
  }
  function localURL(path) {
    if (W.ZZXAPI?.url) return W.ZZXAPI.url(path);
    const p = text(W.ZZX?.PREFIX || document.documentElement?.getAttribute("data-zzx-prefix")).replace(/\/+$/, "");
    return /^\/(?!\/)[^?#\\]*$/.test(p) && path.startsWith("/") && !path.startsWith(p+"/") ? p+path : path;
  }
  async function fetchJSON(path,{local=false,timeoutMs=12000}={}) {
    const target = local ? localURL(path) : path;
    const options = {cacheBust:false,cache:"no-store",credentials:local?"same-origin":"omit",timeoutMs,retries:1};
    if (W.ZZXAPI?.jsonStrict) return W.ZZXAPI.jsonStrict(target,options);
    const controller = new AbortController();
    const timer = W.setTimeout(()=>controller.abort(),timeoutMs);
    try {
      const r = await W.fetch(target,{cache:options.cache,credentials:options.credentials,signal:controller.signal});
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} ${path}`),{status:r.status});
      return await r.json();
    } finally { W.clearTimeout(timer); }
  }
  function localPath(v) {
    const p = text(v);
    return /^\/bitcoin\/bitnodes\/[a-zA-Z0-9_./-]+$/.test(p) && !p.split("/").includes("..") ? p : "";
  }
  function normalizeMirrorBase(v) {
    try {
      const u = new URL(text(v));
      if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return "";
      const base = u.href.replace(/\/+$/, "");
      return /\/api\/v1$/i.test(base) ? base : base+"/api/v1";
    } catch (_) { return ""; }
  }
  function config(force=false) {
    if (state.configInflight) return state.configInflight;
    if (!force && state.config && Date.now()-state.configAt<CONFIG_TTL) return Promise.resolve(state.config);
    const task = (async()=>{
      let p; try { p = obj(await fetchJSON(CONFIG_URL,{local:true})); }
      catch (_) { if (state.config) { state.configAt=Date.now(); return state.config; } p={}; }
      const upstreams = [{id:"btcnodes.io",base:"https://btcnodes.io/api/v1",enabled:true,priority:0}];
      for (const row of Array.isArray(p.mirrors)?p.mirrors:[]) {
        if (row?.enabled===false) continue;
        const base=normalizeMirrorBase(row?.base||row?.url);
        if (!base || upstreams.some(x=>x.base===base)) continue;
        upstreams.push({id:text(row.id)||base,base,enabled:true,priority:bounded(row.priority,100,-10000,10000)});
      }
      upstreams.sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id));
      const localCandidates=Array.isArray(p.local_candidates)?[...new Set(p.local_candidates.map(localPath).filter(Boolean))]:LOCAL.slice();
      state.config=freeze({refreshMs:bounded(p.refresh_ms,DEFAULT_REFRESH_MS,5000,3600000),
        staleMs:bounded(p.stale_ms,DEFAULT_STALE_MS,60000,604800000),
        localFreshMs:bounded(p.local_fresh_ms,900000,15000,86400000),
        browserDirectUpstream:p.browser_direct_upstream===true,localCandidates,upstreams});
      state.configAt=Date.now(); return state.config;
    })();
    state.configInflight=task; task.finally(()=>{if(state.configInflight===task)state.configInflight=null;}).catch(()=>{});
    return task;
  }
  function unwrap(payload) {
    let cur=payload; const meta={};
    for(let i=0;i<10;i++) {
      if(Array.isArray(cur)) return {...meta,nodes:cur};
      if(!cur||typeof cur!=="object") return meta;
      for(const key of ["generated_at","updated_at","timestamp","ts","snapshot_timestamp","created_at","total_nodes","reachable_nodes","latest_height"]) if(cur[key]!=null)meta[key]=cur[key];
      if (["nodes","node_map","peers","entries"].some(k=>cur[k]!=null)) return {...meta,...cur};
      const next=cur.data??cur.result??cur.results??cur.snapshot??cur.latest;
      if(!next||next===cur||typeof next!=="object") return {...meta,...cur};
      cur=next;
    }
    return {...meta,...obj(cur)};
  }
  function networkFromAddress(address) {
    const s=addressKey(address);
    if(/\.onion(?::\d+)?$/.test(s))return "tor";
    if(/\.i2p(?::\d+)?$/.test(s))return "i2p";
    if(/\.cjdns(?::\d+)?$/.test(s))return "cjdns";
    const bracket=s.match(/^\[([^\]]+)\](?::\d+)?$/);
    if(bracket || (s.match(/:/g)||[]).length>1) return /^\[?fc[0-9a-f]{2}:/i.test(s)?"cjdns":"ipv6";
    const host=s.replace(/:\d+$/, "");
    if(/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)&&host.split(".").every(x=>Number(x)<=255))return "ipv4";
    return "other";
  }
  function syntheticGeography(p) {
    return [p.synthetic,p.geo_synthetic,p.geoSynthetic,p.geo_contract?.synthetic,p.geo?.synthetic].includes(true) ||
      /synthetic|deterministic-fallback|workflow-map-ready-fallback/i.test([p.coordinate_source,p.geo_source,p.geoSource,p.geoip_source,p.geo_confidence,p.geoip_confidence,p.geo?.source,p.geo_contract?.source,p.geo_contract?.confidence].map(text).join(" "));
  }
  function coord(v,max) {const n=finite(v);return Number.isFinite(n)&&Math.abs(n)<=max?n:null;}
  function normalizeNode(address,value) {
    const o=obj(value), g=obj(o.geo), c=obj(o.geo_contract), a=i=>Array.isArray(value)?value[i]:undefined;
    const synthetic=syntheticGeography(o);
    const meta=countryMeta(first(o.country_code,o.countryCode,o.country,g.country_code,g.country,c.country_code,a(7)),first(o.country_name,o.countryName,g.country_name,c.country_name),first(o.country_flag,o.countryFlag,g.country_flag,c.country_flag));
    let network=text(o.network).toLowerCase(); if(network==="onion")network="tor";
    if(!["ipv4","ipv6","tor","i2p","cjdns","other"].includes(network)) network=networkFromAddress(address);
    const str=(...v)=>text(first(...v))||null;
    const lat=coord(first(o.latitude,o.lat,g.latitude,g.lat,a(8)),90),lon=coord(first(o.longitude,o.lon,o.lng,g.longitude,g.lon,g.lng,a(9)),180);
    const bool=v=>typeof v==="boolean"?v:null;
    return freeze({address:text(address),network,protocolVersion:count(first(o.protocol_version,o.protocolVersion,o.version,a(0))),
      userAgent:str(o.user_agent,o.userAgent,o.subversion,a(1)),connectedSince:nonnegative(first(o.connected_since,o.connectedSince,a(2))),
      services:first(o.services,a(3))??null,height:count(first(o.height,o.block_height,o.latest_height,a(4))),hostname:str(o.hostname,o.host,a(5)),
      city:str(o.city,g.city,a(6)),county:str(o.county,o.admin2,g.county,g.admin2),region:str(o.region,o.state,o.admin1,g.region,g.state,g.admin1),
      country:meta.located?meta.code:null,countryName:meta.located?meta.name:null,countryFlag:meta.located?meta.flag:null,
      admin1Code:str(o.admin1_code,o.admin1Code,o.region_code,g.admin1_code,c.admin1_code)?.toUpperCase()||null,
      admin2Code:str(o.admin2_code,o.admin2Code,o.county_code,g.admin2_code,c.admin2_code)?.toUpperCase()||null,
      ip:str(o.ip,c.ip),geoSource:str(o.geo_source,o.geoSource,g.source,c.source),geoSynthetic:synthetic,
      latitude:!synthetic&&lat!==null&&lon!==null?lat:null,longitude:!synthetic&&lat!==null&&lon!==null?lon:null,
      timezone:str(o.timezone,g.timezone,a(10)),asn:str(o.asn,o.as_number,g.asn,a(11)),organization:str(o.organization,o.org,o.isp,g.organization,a(12)),
      latencyMs:nonnegative(first(o.latency_ms,o.latencyMs,o.ping_ms,o.pingMs)),
      reachableNow:bool(o.reachable_now??o.reachableNow??o.reachable),reachable24h:bool(o.reachable_24h??o.reachable24h),duplicateCount:Math.max(1,count(first(o.duplicate_count,o.duplicateCount))??1)});
  }
  function normalizeNodes(raw) {
    const index=new Map();
    function add(address,value) {
      const key=addressKey(address);if(!key)return;
      const node=normalizeNode(address,value),old=index.get(key);
      if(!old)index.set(key,node);
      else index.set(key,freeze({...old,duplicateCount:old.duplicateCount+node.duplicateCount}));
    }
    if(Array.isArray(raw))for(const row of raw){
      if(Array.isArray(row))add(row[0],row.length===2&&typeof row[1]==="object"?row[1]:row.slice(1));
      else if(row&&typeof row==="object")add(first(row.address,row.addr,row.endpoint,row.host,row.node),row);
    } else for(const [address,value] of Object.entries(obj(raw)))add(address,value);
    return [...index.values()];
  }
  function declaredCount(o,names){for(const k of names){const n=count(o?.[k]);if(n!==null)return n;}return null;}
  function percentile(sorted,p){if(!sorted.length)return null;const rank=(sorted.length-1)*p,lo=Math.floor(rank),hi=Math.ceil(rank);return sorted[lo]+(sorted[hi]-sorted[lo])*(rank-lo);}
  function aggregate(nodes){
    const byNetwork=Object.create(null),byVersion=Object.create(null),byNation=Object.create(null),byCity=Object.create(null),byCounty=Object.create(null),byAsn=Object.create(null);
    const inc=(m,k)=>{k=text(k)||"Unknown";m[k]=(m[k]||0)+1;};
    const latencies=[];let latestHeight=null,reachableNow=0,reachable24h=0,knownNow=0,known24h=0,duplicateExtra=0;
    for(const n of nodes){
      inc(byNetwork,n.network||"other");inc(byVersion,n.userAgent||"Unknown");
      const located=!!normalizeCountryCode(n.country)&&!n.geoSynthetic;
      if(located){inc(byNation,n.country);if(n.city)inc(byCity,`${n.city}, ${n.country}`);if(n.county&&(n.admin2Code||/^maphost-/i.test(n.geoSource||"")))inc(byCounty,[n.county,n.region,n.country].filter(Boolean).join(", "));}
      if(n.asn)inc(byAsn,`${n.asn}|${n.organization||"Unknown organization"}|${located?n.country:"--"}`);
      if(n.height!==null)latestHeight=Math.max(latestHeight??0,n.height);
      if(n.latencyMs!==null)latencies.push(n.latencyMs);
      if(typeof n.reachableNow==="boolean"){knownNow++;if(n.reachableNow)reachableNow++;}
      if(typeof n.reachable24h==="boolean"){known24h++;if(n.reachable24h)reachable24h++;}
      duplicateExtra+=n.duplicateCount-1;
    }
    latencies.sort((a,b)=>a-b);const len=latencies.length;
    return {byNetwork,byVersion,byNation,byCity,byCounty,byAsn,latestHeight,
      latency:{count:len,avg:len?latencies.reduce((a,b)=>a+b,0)/len:null,p50:percentile(latencies,.5),p90:percentile(latencies,.9),p95:percentile(latencies,.95),p99:percentile(latencies,.99)},
      health:{reachableNow:knownNow?reachableNow:null,reachable24h:known24h?reachable24h:null,duplicateExtra,knownNow,known24h}};
  }
  function normalize(payload,source="unknown"){
    const root=unwrap(payload),raw=root.nodes??root.node_map??root.peers??root.entries;
    const nodes=normalizeNodes(raw),a=aggregate(nodes);
    const declaredReachable=declaredCount(root,["reachable_nodes","reachableNodes","reachable"]),declaredTotal=declaredCount(root,["total_nodes","totalNodes","total","count"]);
    const reachable=declaredReachable??(nodes.length? (a.health.knownNow===nodes.length?a.health.reachableNow:null):declaredTotal);
    const total=declaredTotal??(raw!=null?nodes.length:declaredReachable);
    // Historical snapshots without individual reachability flags describe reachable peers.
    const effectiveReachable=reachable??(!a.health.knownNow&&nodes.length?nodes.length:null);
    const byNetwork={...a.byNetwork};
    const counts=root.counts??root.network_counts??root.network??root.byNetwork??{};
    for(const [key,aliases] of Object.entries({ipv4:["ipv4","ipv4_nodes"],ipv6:["ipv6","ipv6_nodes"],tor:["tor","onion","tor_nodes","onion_nodes"],i2p:["i2p","i2p_nodes"],cjdns:["cjdns","cjdns_nodes"],other:["other","other_nodes"]})){
      const n=declaredCount(counts,aliases);if(n!==null)byNetwork[key]=n;
    }
    const maps={};for(const k of ["byVersion","byNation","byCity","byCounty","byAsn"]){maps[k]=a[k];if(!nodes.length){for(const [key,v] of Object.entries(obj(root[k]))){const n=count(v);if(n!==null)maps[k][key]=n;}}}
    return freeze({schema:"zzx-bitnodes-normalized-v9",source,reachableNodes:effectiveReachable,totalNodes:total,latestHeight:declaredCount(root,["latest_height","latestHeight","block_height","height"])??a.latestHeight,
      updatedMs:parseTime(first(root.generated_at,root.updated_at,root.timestamp,root.ts,root.snapshot_timestamp,root.created_at,root.updatedMs)),nodeCount:nodes.length,nodes,byNetwork,...maps,latency:a.latency,health:a.health});
  }
  function geographyRows(payload){
    const rows=[];
    if(Array.isArray(payload?.features)){
      for(const feature of payload.features){
        const props=obj(feature?.properties),address=text(first(props.address,props.id,feature?.id));
        if(!address)continue;
        const xy=feature?.geometry?.type==="Point"?feature.geometry.coordinates:null;
        rows.push({address,props:{...props,longitude:first(props.longitude,props.lon,xy?.[0]),latitude:first(props.latitude,props.lat,xy?.[1])}});
      }
    }else{
      const nodes=payload?.nodes??(Array.isArray(payload)?payload:null);
      for(const [key,value] of Object.entries(nodes||{})){
        if(!value||typeof value!=="object")continue;
        const address=text(first(value.address,value.id,Array.isArray(nodes)?null:key));
        if(address)rows.push({address,props:value});
      }
    }
    return rows;
  }
  function geographyMeta(p){return countryMeta(first(p.country_code,p.countryCode,p.country),first(p.country_name,p.countryName),first(p.country_flag,p.countryFlag));}
  function geographyUsable(payload){return geographyRows(payload).some(({props})=>!syntheticGeography(props)&&geographyMeta(props).located);}
  function hydrateGeography(snapshot,payload,source="maphost-local"){
    if(!snapshot?.nodes?.length)return snapshot;
    const index=new Map();
    for(const {address,props} of geographyRows(payload)){
      if(syntheticGeography(props))continue;
      const meta=geographyMeta(props);if(meta.located)index.set(addressKey(address),{props,meta});
    }
    let joined=0,located=0,city=0,county=0;
    const nodes=snapshot.nodes.map(n=>{
      const match=index.get(addressKey(n.address));
      let next=n;
      if(match){
        const {props:p,meta}=match;
        // Never inherit synthetic or contradictory old location fields.
        const keep=!n.geoSynthetic&&(!n.country||n.country===meta.code);
        const field=(old,...values)=>text(first(...values,keep?old:null))||null;
        const lat=coord(first(p.latitude,p.lat),90),lon=coord(first(p.longitude,p.lon,p.lng),180);
        const validPair=lat!==null&&lon!==null;
        next=freeze({...n,country:meta.code,countryName:meta.name,countryFlag:meta.flag,
          city:field(n.city,p.city),county:field(n.county,p.county,p.admin2),region:field(n.region,p.region,p.state,p.admin1),
          admin1Code:field(n.admin1Code,p.admin1_code,p.admin1Code,p.region_code)?.toUpperCase()||null,
          admin2Code:field(n.admin2Code,p.admin2_code,p.admin2Code,p.county_code)?.toUpperCase()||null,
          latitude:validPair?lat:keep?n.latitude:null,longitude:validPair?lon:keep?n.longitude:null,
          timezone:field(n.timezone,p.timezone),asn:n.asn||field(null,p.asn,p.as_number),organization:n.organization||field(null,p.organization,p.org,p.isp),
          geoSource:`maphost-${source}`,geoSynthetic:false});
        joined++;
      }
      if(!next.geoSynthetic&&normalizeCountryCode(next.country)){located++;if(next.city)city++;if(next.county)county++;}
      return next;
    });
    const a=aggregate(nodes);
    return freeze({...snapshot,nodes,byVersion:a.byVersion,byNation:a.byNation,byCity:a.byCity,byCounty:a.byCounty,byAsn:a.byAsn,latency:a.latency,health:a.health,
      geography:{source:text(source)||"maphost-local",indexed:index.size,joined,located,city,county}});
  }
  function loadGeography(force=false){
    if(state.geographyInflight)return state.geographyInflight;
    // A snapshot force-refresh does not force another large geography download.
    if(!force&&state.geographyAt&&Date.now()-state.geographyAt<GEO_TTL)return Promise.resolve(state.geography);
    const task=(async()=>{
      const preferred=state.geography?.source;
      const paths=[...new Set([preferred,...GEOGRAPHY_CANDIDATES].filter(Boolean))];
      for(const path of paths){
        try{const payload=await fetchJSON(path,{local:true});if(!geographyUsable(payload))continue;
          state.geography={payload,source:path};state.geographyAt=Date.now();return state.geography;
        }catch(_){}
      }
      state.geography=null;state.geographyAt=Date.now();return null;
    })();
    state.geographyInflight=task;task.finally(()=>{if(state.geographyInflight===task)state.geographyInflight=null;}).catch(()=>{});return task;
  }
  function usable(s){return !!s&&[s.reachableNodes,s.totalNodes,s.nodeCount].some(v=>finite(v)>0);}
  function validStamp(s,now=Date.now()){const t=number(s?.updatedMs);return t!==null&&t>0&&t<=now+FUTURE_TOLERANCE?t:null;}
  function age(s,now=Date.now()){const t=validStamp(s,now);return t===null?null:Math.max(0,now-t);}
  function freshness(s,cfg,local=true){const a=age(s);if(a===null)return "unknown";return a<=Math.min(cfg.staleMs,cfg.localFreshMs)?"fresh":a<=cfg.staleMs?"stale":"expired";}
  function cacheRead(){
    try{
      const str=W.localStorage.getItem(CACHE_KEY);if(!str||str.length>CACHE_MAX_CHARS)return null;
      const row=JSON.parse(str),s=row?.snapshot;
      if(s?.schema!=="zzx-bitnodes-normalized-v9"||!Array.isArray(s.nodes)||!usable(s))return null;
      // Old persisted v9 snapshots may have fabricated null->zero measurements.
      // Only consume snapshots written by the corrected normalizer.
      if(row.providerVersion!==10)return null;
      return {...row,snapshot:freeze(s)};
    }catch(_){return null;}
  }
  function cacheWrite(){
    try{
      const raw=JSON.stringify({providerVersion:10,snapshot:state.snapshot,source:state.source,transport:state.transport,stale:state.stale,updatedAt:state.updatedAt,fetchedAt:state.fetchedAt});
      if(raw.length<=CACHE_MAX_CHARS)W.localStorage.setItem(CACHE_KEY,raw);
    }catch(_){}
  }
  function historyReadLocal(){try{const rows=JSON.parse(W.localStorage.getItem(HISTORY_KEY)||"[]");return Array.isArray(rows)?rows:[];}catch(_){return [];}}
  function cleanHistory(rows){
    const byTime=new Map();
    for(const r of rows){
      const t=parseTime(first(r?.t,r?.timestamp,r?.updated_at,r?.generated_at));
      const total=count(first(r?.reachable_nodes,r?.reachableNodes,r?.total_nodes,r?.totalNodes,r?.total));
      if(t!==null&&t<=Date.now()+FUTURE_TOLERANCE&&total!==null)byTime.set(t,{t,total});
    }
    return freeze([...byTime.values()].sort((a,b)=>a.t-b.t).slice(-HISTORY_MAX));
  }
  function addHistoryPoint(s){
    const t=validStamp(s),total=count(s?.reachableNodes??s?.totalNodes);if(t===null||total===null)return;
    const rows=cleanHistory([...historyReadLocal(),{t,total}]);
    try{W.localStorage.setItem(HISTORY_KEY,JSON.stringify(rows));}catch(_){}
    state.history=cleanHistory([...(state.history||[]),...rows]);
  }
  function history(force=false){
    if(state.historyInflight)return state.historyInflight;
    if(!force&&state.history&&state.historyAt&&Date.now()-state.historyAt<GEO_TTL)return Promise.resolve(state.history);
    const task=(async()=>{
      let remote=[];
      try{const p=await fetchJSON(HISTORY_URL,{local:true});const rows=Array.isArray(p)?p:p?.history??p?.rows??p?.snapshots; if(Array.isArray(rows))remote=rows;}catch(_){}
      state.history=cleanHistory([...(state.history||[]),...remote,...historyReadLocal()]);state.historyAt=Date.now();return state.history;
    })();
    state.historyInflight=task;task.finally(()=>{if(state.historyInflight===task)state.historyInflight=null;}).catch(()=>{});return task;
  }
  function stateView(){
    const cfg=state.config||{localFreshMs:900000,staleMs:DEFAULT_STALE_MS};
    const f=state.snapshot?freshness(state.snapshot,cfg,state.transport!=="upstream"):"unavailable";
    return Object.freeze({snapshot:state.snapshot,raw:state.raw,source:state.source,transport:state.transport,
      stale:!!state.snapshot&&(state.stale||f!=="fresh"),updatedAt:state.updatedAt,fetchedAt:state.fetchedAt,
      geographySource:state.snapshot?.geography?.source||null,geographyJoined:state.snapshot?.geography?.joined||0,
      freshness:f,ageMs:age(state.snapshot),attemptedAt:state.attemptedAt,error:state.lastError});
  }
  function publish(){
    const detail=stateView();W.ZZXBitnodesLatest=state.snapshot;W.ZZXNodesLatest=state.snapshot;
    try{W.dispatchEvent(new CustomEvent(EVENT,{detail}));}catch(_){}
    for(const fn of [...state.subscribers]){try{fn(detail);}catch(_){}}
  }
  function commit(row,stale=false,transport=row.candidate.transport){
    const previous=state.snapshot;
    state.snapshot=row.snapshot;state.raw=row.payload??null;state.source=row.candidate.id;state.transport=transport;
    state.stale=stale;state.updatedAt=validStamp(row.snapshot)??0;state.fetchedAt=row.fetchedAt??Date.now();
    if(!stale){state.lastError=null;if(!previous||previous.updatedMs!==row.snapshot.updatedMs||previous.reachableNodes!==row.snapshot.reachableNodes||previous.totalNodes!==row.snapshot.totalNodes||previous.source!==row.snapshot.source){addHistoryPoint(row.snapshot);cacheWrite();}}
    publish();return stateView();
  }
  function load(force=false){
    if(state.inflight)return state.inflight;
    const task=(async()=>{
      const cfg=await config(),now=Date.now();
      if(!force&&now-state.attemptedAt<cfg.refreshMs){if(usable(state.snapshot))return stateView();if(state.lastError)throw new Error(state.lastError);}
      state.attemptedAt=now;
      const candidates=cfg.localCandidates.map(path=>({id:path,url:path,local:true,transport:"local-mirror"}));
      if(cfg.browserDirectUpstream)for(const u of cfg.upstreams)candidates.push({id:u.id,url:`${u.base}/snapshots/latest/`,local:false,transport:"upstream"});
      let best=null,lastError=null;
      function consider(row){
        const stamp=validStamp(row.snapshot);
        // Prefer timestamped data and never regress to an older known observation.
        if(!best||(stamp??-1)>(validStamp(best.snapshot)??-1))best=row;
      }
      if(usable(state.snapshot)&&freshness(state.snapshot,cfg,state.transport!=="upstream")!=="expired"&&(validStamp(state.snapshot)!==null||now-state.fetchedAt<=cfg.staleMs))consider({snapshot:state.snapshot,payload:state.raw,candidate:{id:state.source,transport:state.transport,local:state.transport!=="upstream"},fetchedAt:state.fetchedAt});
      for(const candidate of candidates){
        try{
          const payload=await fetchJSON(candidate.url,{local:candidate.local});
          const snapshot=normalize(payload,candidate.id);
          if(!usable(snapshot))throw new Error(`${candidate.id} contained no usable node snapshot`);
          if(snapshot.updatedMs!==null&&validStamp(snapshot)===null)throw new Error(`${candidate.id} has an invalid or future snapshot timestamp`);
          const row={snapshot,payload,candidate,fetchedAt:Date.now()},f=freshness(snapshot,cfg,candidate.local);
          if(f!=="expired")consider(row);
          if(f==="fresh"&&(!best||validStamp(snapshot)>=(validStamp(best.snapshot)??0))){
            // Enrich only the chosen snapshot, not every failed or stale candidate.
            if(snapshot.nodes.length){const geo=await loadGeography();if(geo)row.snapshot=hydrateGeography(snapshot,geo.payload,geo.source);}
            return commit(row);
          }
          lastError=new Error(`${candidate.id}: ${f==="fresh"?"older observation":f} snapshot`);
        }catch(e){lastError=e;}
      }
      const cached=cacheRead();
      if(cached&&validStamp(cached.snapshot)!==null&&freshness(cached.snapshot,cfg)!=="expired")consider({snapshot:cached.snapshot,payload:null,candidate:{id:cached.source||"localStorage",transport:"stale-cache",local:true},fetchedAt:cached.fetchedAt});
      state.lastError=text(lastError?.message)||"all Bitnodes sources unavailable";
      if(best){
        if(best.snapshot!==state.snapshot&&best.snapshot.nodes.length&&best.candidate.transport!=="stale-cache"){
          const geo=await loadGeography();if(geo)best.snapshot=hydrateGeography(best.snapshot,geo.payload,geo.source);
        }
        return commit(best,true,best.candidate.transport==="local-mirror"?"local-mirror-stale":best.candidate.transport);
      }
      // Do not expose expired data as a usable current snapshot.
      state.snapshot=null;state.raw=null;state.source=null;state.transport=null;state.updatedAt=0;state.fetchedAt=0;state.stale=false;publish();
      if(!cfg.browserDirectUpstream)throw new Error("Local Bitnodes mirror unavailable or expired. Run ZZX Data Mirror Master to seed /bitcoin/bitnodes/api/zzxbitnodes/latest.json.");
      throw lastError||new Error(state.lastError);
    })();
    state.inflight=task;task.finally(()=>{state.inflight===task&&(state.inflight=null);}).catch(()=>{});return task;
  }
  function clearTimer(){if(state.timer!==null){W.clearTimeout(state.timer);state.timer=null;}}
  async function schedule(generation){
    const cfg=await config().catch(()=>({refreshMs:DEFAULT_REFRESH_MS}));
    if(!state.running||generation!==state.generation||!state.subscribers.size)return;
    clearTimer();state.timer=W.setTimeout(async()=>{
      state.timer=null;if(!state.running||generation!==state.generation||!state.subscribers.size)return;
      try{await load(false);}catch(_){}
      schedule(generation).catch(()=>{});
    },cfg.refreshMs);
  }
  function start(){
    if(state.running)return;state.running=true;const generation=++state.generation;
    load(false).catch(()=>{}).finally(()=>{schedule(generation).catch(()=>{});});
  }
  function stop(){state.running=false;state.generation++;clearTimer();}
  function subscribe(fn,{immediate=true}={}){
    if(typeof fn!=="function")return ()=>{};
    // Individual subscription identity: the same function can be subscribed twice.
    const listener=detail=>fn(detail);state.subscribers.add(listener);
    if(immediate&&state.snapshot){try{listener(stateView());}catch(_){}}
    if(!state.running)start();else if(state.timer===null&&!state.inflight)schedule(state.generation).catch(()=>{});
    let done=false;return ()=>{if(done)return;done=true;state.subscribers.delete(listener);if(!state.subscribers.size)stop();};
  }
  const api=Object.freeze({__version:10,EVENT,load,current:stateView,history,normalize,hydrateGeography,geographyRows,geographyUsable,countryMeta,normalizeCountryCode,countryFlag,countryName,config,subscribe,start,stop});
  W.ZZXBitnodes=api;W.ZZXBitnodesData=api;
})();
