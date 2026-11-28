// Shared BitRNG service: never persist or globally broadcast random output.
import {getEntropySnapshot} from './entropy.js';
import {getEngine, listEngines} from './engines/index.js';
import {render} from './format.js';
export {listEngines, getEngine, render};

export function networkContext(now = Date.now()) {
  const v = globalThis.ZZXMempoolLive?.current?.() || globalThis.ZZXMempoolLiveLatest;
  const s = v?.snapshot;
  if (!s || !Number.isFinite(v.fetchedAt) || now - v.fetchedAt > 30000 || v.fetchedAt > now + 5000) return null;
  const m = s.mempool || {};
  return {tipHeight:s.tipHeight, tipHash:s.tipHash, mempoolCount:m.count, mempoolVsize:m.vsize, mempoolFee:m.total_fee};
}
const key = 'zzx.bitrng.';
export function preference(name, fallback) { try {return localStorage.getItem(key+name) ?? fallback;} catch {return fallback;} }
export function save(name, value) {try {localStorage.setItem(key+name,String(value));} catch {}}
export function configuration() {
  const id=preference('engine','raw'), engine=getEngine(id)||getEngine('raw');
  const mode=preference('mode',engine.modes[0]);
  return {engine:engine.id,mode:engine.modes.includes(mode)?mode:engine.modes[0],includeNetwork:preference('context','1')==='1',count:Number(preference('count','8')),sides:Number(preference('sides','20'))};
}
export async function generate({engine='raw',mode,includeNetwork=true,count=8,sides=20}={}) {
  const e=getEngine(engine);
  if(!e || !e.modes.includes(mode)) throw Error('Unsupported engine or mode');
  if(engine==='raw-direct'){
    const raw=await e.run({mode});
    return {raw,engine,mode,metadata:{source:'Web Crypto API · direct',health:'CSPRNG available',rate:'on-demand',bits:raw.length*8,network:{available:false},generatedAt:Date.now(),meta:{networkContextMixed:false,securityDependsOnNetwork:false}}};
  }
  const snapshot=await getEntropySnapshot({networkContext:includeNetwork?networkContext():null,includeNetwork});
  try {
    const raw=await e.run({mode,entropyBytes:snapshot.entropyBytes,snapshot,count,sides});
    // The seed is not returned or stored. JS cannot guarantee complete zeroization.
    const {entropyBytes,...metadata}=snapshot;
    return {raw,metadata,engine,mode};
  } finally {snapshot.entropyBytes.fill(0);}
}
// The explicit reveal action sends one result to an attached visualizer only.
// No history, replay, global CustomEvent, persistence or network transport.
const recipients=new Set();
export function attachVisualizer(fn) {recipients.add(fn);return ()=>recipients.delete(fn);}
export function clearRevealed() {for(const fn of recipients)fn(null);}
export function revealToVisualizer(result) {
  let n=0;
  for(const fn of recipients) {
    if(fn({engine:result.engine,mode:result.mode,raw:result.raw instanceof Uint8Array?result.raw.slice():{...result.raw,rolls:[...result.raw.rolls]},at:result.metadata.generatedAt})) n++;
  }
  return n;
}
