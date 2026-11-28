import local from './local.js';
import {validateEngine,execute} from './registry.js';
let engine=validateEngine(local);
self.onmessage=async({data:m})=>{try{if(m.type==='load'){// Fixed, site-local bridge, resolved relative to this file.
 const mod=await import(new URL('../../../../cyberchef/hud-engine.js',import.meta.url).href);engine=validateEngine(mod.default);self.postMessage({type:'catalog',name:engine.name||'Page engine',operations:engine.operations,presets:engine.presets||[]});
 }else if(m.type==='run'){const result=await execute(engine,m.steps,new Uint8Array(m.input));const buffer=result.slice().buffer;self.postMessage({type:'result',buffer},[buffer]);}}catch(e){self.postMessage({type:'error',message:String(e.message||e)});}};
