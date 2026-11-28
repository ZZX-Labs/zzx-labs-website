import {presets} from './catalog.js';
import {DEFAULT,validate} from './config.js';
import {visualRandom} from './entropy.js';
export {presets,DEFAULT};
const loaders={
 'nebula':()=>import('./nebula.js'),
 'flow-field':()=>import('./flow-field.js'),
 'orbitals':()=>import('./orbitals.js'),
 'kaleidoscope':()=>import('./kaleidoscope.js'),
 'starfield':()=>import('./starfield.js'),
 'ribbons':()=>import('./ribbons.js'),
 'voronoi':()=>import('./voronoi.js'),
 'plasma':()=>import('./plasma.js'),
 'lissajous':()=>import('./lissajous.js'),
 'tessellation':()=>import('./tessellation.js'),
 'reaction-diffusion':()=>import('./reaction-diffusion.js'),
 'lightning':()=>import('./lightning.js'),
 'fireflies':()=>import('./fireflies.js'),
 'rain':()=>import('./rain.js'),
 'terrain':()=>import('./terrain.js'),
 'wave-interference':()=>import('./wave-interference.js')
};
const cache=new Map();
export async function loadPreset(id){const entry=presets.find(p=>p.id===id);if(!entry)throw Error('Unknown preset');if(!cache.has(id)){const task=(async()=>{const res=await fetch(new URL(id+'.json',import.meta.url),{cache:'default',signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error('Preset unavailable');const p=validate(await res.json(),entry.engine);if(p.id!==id)throw Error('Preset ID mismatch');return p;})();cache.set(id,task);task.catch(()=>cache.delete(id));}return cache.get(id);}
export async function createEngine(p,bytes){const load=loaders[p.engine];if(!load)throw Error('Unknown visual engine');const {create}=await load();return create(visualRandom(bytes),p);}
