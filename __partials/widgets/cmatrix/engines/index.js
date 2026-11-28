import {presets} from './catalog.js';
import {validate} from './config.js';
import {freshSeed,visualRandom} from '../../bitrng-visualizer/engines/entropy.js';
export {presets};
const engines={classic:()=>import('./classic.js'),async:()=>import('./async.js'),reverse:()=>import('./reverse.js'),binary:()=>import('./binary.js'),hex:()=>import('./hex.js'),kana:()=>import('./kana.js'),crossflow:()=>import('./crossflow.js'),scanner:()=>import('./scanner.js')};
const cache=new Map();
export async function loadPreset(index){const entry=presets[index];if(!entry)throw Error('Invalid preset');if(!cache.has(index)){const promise=(async()=>{const r=await fetch(new URL(entry.id+'.json',import.meta.url),{cache:'default',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Preset HTTP '+r.status);return validate(await r.json(),entry);})();cache.set(index,promise);promise.catch(()=>cache.delete(index));}return cache.get(index);}
export async function createRenderer(p){const load=engines[p.engine];if(!load)throw Error('Unknown renderer');const {create}=await load();return create(p,visualRandom(freshSeed()));}
