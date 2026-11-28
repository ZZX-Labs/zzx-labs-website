export const LIMIT=16*1024*1024, MAX_RECORDS=10000;
export const STATES=['queued','collecting','analyzing','review','completed','published','failed','cancelled','unknown'];
export const VIEWS=['Overview','Workflow','Sources','Shared references','Timeline','Publication','Provenance'];
const str=(x,n=500)=>typeof x==='string'?x.trim().slice(0,n):'';
const list=(x,n=100)=>Array.isArray(x)?x.slice(0,n):[];
const date=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x)||!/(Z|[+-]\d{2}:\d{2})$/.test(x))return null;const t=Date.parse(x);return Number.isFinite(t)?new Date(t).toISOString():null;};
export function safeURL(value,site,same=false){try{if(!str(value,2000))return null;const u=new URL(value,site);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||(same&&u.origin!==site.origin))return null;return u.href;}catch{return null;}}
export function normalize(raw,site,{source='Public ARTY catalog',legacy=false,now=Date.now()}={}){
 const rows=Array.isArray(raw)?raw:raw?.items??raw?.reports;if(!Array.isArray(rows)||rows.length>MAX_RECORDS)throw Error('Expected public items array, maximum 10,000 records');
 const items=[],seen=new Set();let excluded=0;
 for(const r of rows){if(!r||typeof r!=='object'||Array.isArray(r)){excluded++;continue;}
  const visibility=str(r.visibility).toLowerCase(),state=str(r.status||r.state).toLowerCase(),pub=date(r.published_at),url=safeURL(r.url||r.link,site,true),pdf=safeURL(r.pdf_url,site,true), title=str(r.title||r.name,240),id=str(r.id||r.report_id||url,240);
  // Legacy configured feed is a public *published* feed only. Explicit unpublished/private signals always win.
  const published=state==='published'||(legacy&&!state&&!!url);
  if(!title||!id||seen.has(id)||r.private===true||r.public===false||r.approved===false||['private','internal','restricted'].includes(visibility)||['draft','scheduled','unapproved'].includes(state)||(!published&&visibility!=='public')||(published&&((r.published_at&&!pub)||(pub&&Date.parse(pub)>now)))||(published&&!url&&!pdf)){excluded++;continue;}
  const status=published?'published':STATES.includes(state)?state:'unknown';
  const evidence=[],es=new Set();for(const e of list(r.evidence||r.sources)){if(!e||typeof e!=='object')continue;const link=safeURL(e.url,site),name=str(e.title||e.name||e.source,240);if(!link||!name||es.has(link))continue;es.add(link);evidence.push({title:name,url:link,observed_at:date(e.observed_at),claim:str(e.claim,1500)});}
  const timeline=list(r.timeline).filter(e=>e&&typeof e==='object').map(e=>({at:date(e.at||e.timestamp),label:str(e.label||e.status,120),note:str(e.note,1000)})).filter(e=>e.at&&e.label).sort((a,b)=>a.at.localeCompare(b.at));
  const progress=typeof r.progress==='number'&&Number.isFinite(r.progress)&&r.progress>=0&&r.progress<=100?r.progress:null;
  seen.add(id);items.push({id,title,visibility:'public',status,stream:str(r.stream||r.category,80)||'Unclassified',summary:str(r.summary||r.description,4000),source:str(r.source,240)||source,updated_at:date(r.updated_at||r.observed_at||r.date),published_at:pub,url:published?url:null,pdf_url:published?pdf:null,progress,stage:str(r.stage,160),evidence,timeline,brief_id:str(r.brief_id,160),blog_id:str(r.blog_id,160),revision:str(r.revision,160)});
 }
 items.sort((a,b)=>(b.updated_at||b.published_at||'').localeCompare(a.updated_at||a.published_at||'')||a.id.localeCompare(b.id));
 return {schema:1,source,observed:new Date(now).toISOString(),excluded,items};
}
export function sharedReferences(record,items){if(!record)return [];const index=new Map(record.evidence.map(x=>[x.url,{url:x.url,title:x.title,records:[]}]));for(const r of items){if(r.id===record.id)continue;for(const e of r.evidence){const x=index.get(e.url);if(x)x.records.push({id:r.id,title:r.title});}}return [...index.values()].filter(x=>x.records.length);}
async function json(url,signal,max=LIMIT){const res=await fetch(url,{signal,cache:'no-store',credentials:'omit',redirect:'error'});if(!res.ok)throw Error('HTTP '+res.status+' / '+new URL(url).pathname);const len=Number(res.headers.get('content-length'));if(len>max)throw Error('Catalog too large');if(!res.body)throw Error('Response stream unavailable');const reader=res.body.getReader(),chunks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error('Catalog too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}return JSON.parse(await new Blob(chunks).text());}
export async function loadCatalog(base,signal){const site=new URL('../../../',base);let configured=null;try{const config=await json(new URL('../_shared/widget-sources.json',base),signal,256*1024);configured=config.feeds?.['zzx-arty'];}catch(e){if(signal.aborted)throw e;}
 const url=configured?safeURL(configured,site,true):new URL('arty/api/hud-catalog.json',site).href;if(!url)throw Error('Invalid same-origin public catalog endpoint');return normalize(await json(url,signal),site,{source:configured?'Configured public ARTY feed':'Public ARTY catalog',legacy:!!configured});}
