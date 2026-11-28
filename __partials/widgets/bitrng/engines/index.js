import {engineRaw,engineDirect} from './raw.js';
import {engineHashSHA256} from './hash-sha256.js';
import {engineHashSHA384} from './hash-sha384.js';
import {engineHashSHA512} from './hash-sha512.js';
import {engineHMAC} from './hmac.js';
import {enginePolyhedra} from './polyhedra.js';
const ENGINES=new Map([engineRaw,engineDirect,engineHashSHA256,engineHashSHA384,engineHashSHA512,engineHMAC,enginePolyhedra].map(e=>[e.id,e]));
export function listEngines(){return Array.from(ENGINES.values(),e=>({id:e.id,title:e.title,modes:[...e.modes]}));}
export function getEngine(id){return ENGINES.get(String(id||''))||null;}
