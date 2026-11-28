const MAX_BYTES=4*1024*1024;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max=500)=>typeof v==='string'?v.slice(0,max):'';
const required=(v,field)=>{if(typeof v!=='string'||!v.trim()||v.length>500)throw Error('Invalid '+field);return v;};
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export function safeURL(value,base){
  try {const u=new URL(value,base);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export const sources=[
 {id:'global',label:'Global',url:'https://www.githubstatus.com/api/v2/summary.json'},
 {id:'us',label:'US (candidate)',url:'https://us.githubstatus.com/api/v2/summary.json'},
 {id:'eu',label:'EU (candidate)',url:'https://eu.githubstatus.com/api/v2/summary.json'},
 {id:'au',label:'AU (candidate)',url:'https://au.githubstatus.com/api/v2/summary.json'},
 {id:'jp',label:'JP (configure)',url:null},
 {id:'local',label:'Local archive',url:null}
];
export function historyURL(url){const u=new URL(url);if(!u.pathname.endsWith('/summary.json'))return null;u.pathname=u.pathname.replace(/summary\.json$/,'incidents.json');return u.href;}
function array(v,label,max=5000){if(!Array.isArray(v)||v.length>max)throw Error('Invalid '+label);return v;}
function unique(rows){const ids=new Set();for(const r of rows){if(ids.has(r.id))throw Error('Duplicate provider identifier');ids.add(r.id);}return rows;}
function normalizeRecord(v,kind){
 if(!object(v))throw Error('Invalid '+kind+' record');
 const r={id:required(v.id,'id'),name:required(v.name,'name'),status:required(v.status,'status'),kind,impact:str(v.impact),created_at:date(v.created_at),updated_at:date(v.updated_at),resolved_at:date(v.resolved_at),scheduled_for:date(v.scheduled_for),scheduled_until:date(v.scheduled_until),description:str(v.description,4000),url:safeURL(v.shortlink||v.url),updates:[]};
 if(v.incident_updates!==undefined)r.updates=array(v.incident_updates,'updates',1000).map(u=>{if(!object(u))throw Error('Invalid update');return {status:str(u.status),body:str(u.body,16000),at:date(u.display_at||u.created_at||u.updated_at)};}).sort((a,b)=>(b.at||'').localeCompare(a.at||''));
 return r;
}
export function parseSummary(v){
 if(!object(v)||!object(v.page)||!object(v.status))throw Error('Expected Statuspage summary');
 return {page:{id:required(v.page.id,'page id'),name:required(v.page.name,'page name'),updated_at:date(v.page.updated_at),url:safeURL(v.page.url)},status:{indicator:required(v.status.indicator,'indicator'),description:required(v.status.description,'description')},components:unique(array(v.components,'components').map(x=>normalizeRecord(x,'component'))),incidents:unique(array(v.incidents,'incidents').map(x=>normalizeRecord(x,'incident'))),maintenance:unique(array(v.scheduled_maintenances,'scheduled_maintenances').map(x=>normalizeRecord(x,'maintenance')))};
}
export function parseHistory(v,pageId){if(!object(v)||!object(v.page)||v.page.id!==pageId)throw Error('History page identity mismatch');return unique(array(v.incidents,'history').map(x=>normalizeRecord(x,'incident')));}
export async function fetchJSON(url,signal){
 const r=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'});
 if(!r.ok)throw Error('HTTP '+r.status);const len=Number(r.headers.get('content-length'));if(len>MAX_BYTES)throw Error('Response too large');
 if(!r.body)throw Error('Response has no body');const reader=r.body.getReader();const parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error('Response too large');}parts.push(value);}}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let off=0;for(const p of parts){all.set(p,off);off+=p.byteLength;}
 return JSON.parse(new TextDecoder().decode(all));
}
export function normalizeArchive(v){
 if(!object(v)||v.schema!==1||v.kind!=='zzx-gitee-snapshot')throw Error('Unsupported archive format');
 const summary=parseSummary(v.summary), history=v.history==null?null:parseHistory(v.history,summary.page.id);
 return {summary,history,rawSummary:v.summary,rawHistory:v.history??null,observed:date(v.observed_at),historyObserved:date(v.history_observed_at),origin:str(v.source,500),offline:true};
}
export function archive(snapshot){return {schema:1,kind:'zzx-gitee-snapshot',source:snapshot.origin,observed_at:snapshot.observed,history_observed_at:snapshot.historyObserved??null,summary:snapshot.rawSummary,history:snapshot.rawHistory??null};}
export const MAX_FILE=8*1024*1024;
