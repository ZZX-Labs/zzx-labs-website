// Public, defensive advisory data. No active scanning, HTML rendering or execution.
export const MAX_ARCHIVE=24*1024*1024, MAX_RECORDS=20000;
const CVE=/\bCVE-\d{4}-\d{4,}\b/gi;
const ID=/\b(?:CIAD|CIVN)-\d{4}-\d+\b/i;
const text=(v,n=4000)=>typeof v==='string'?v.trim().slice(0,n):'';
const list=(v,n=200)=>[...new Set((Array.isArray(v)?v:typeof v==='string'?[v]:[]).filter(x=>typeof x==='string').map(x=>text(x,1000)).filter(Boolean))].slice(0,n);
export function safeURL(v,base){if(typeof v!=='string'||!v)return '';try{const u=new URL(v,base);return (u.protocol==='https:'||(base&&u.origin===new URL(base).origin&&u.protocol==='http:'))&&!u.username&&!u.password?u.href:'';}catch{return '';}}
export function sourceURL(v,base){const u=safeURL(v,base);if(!u)throw Error('Unsafe advisory feed URL');return u;}
function date(v){const s=text(v,80);if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(s)||!Number.isFinite(Date.parse(s)))return '';const [y,m,d]=s.slice(0,10).split('-').map(Number);const check=new Date(Date.UTC(y,m-1,d));return check.getUTCFullYear()===y&&check.getUTCMonth()===m-1&&check.getUTCDate()===d?s:'';}
export function severity(v){const s=text(v,80);return ['critical','high','medium','low','informational','none'].includes(s.toLowerCase())?s[0].toUpperCase()+s.slice(1).toLowerCase():s||'Not reported';}
function cvss(v){if(!v||typeof v!=='object'||Array.isArray(v))return null;const score=v.score;if(typeof score!=='number'||!Number.isFinite(score)||score<0||score>10)return null;return {score,version:text(v.version,30),vector:text(v.vector,300),source:text(v.source,300)};}
function record(x){
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid advisory record');
 const title=text(x.title||x.name,500), url=safeURL(x.url||x.source_url,'https://www.cert-in.org.in/');
 const declared=text(x.advisoryId||x.advisory_id||x.id,200);const id=(declared.match(ID)?.[0]||title.match(ID)?.[0]||declared||url||title).trim();
 if(!id||!title)throw Error('Advisory requires title and identity');
 const advisoryId=(id.match(ID)?.[0]||'').toUpperCase(), publishedRaw=text(x.published||x.published_at||x.date,100),updatedRaw=text(x.updated||x.updated_at,100);
 const published=date(publishedRaw),updated=date(updatedRaw);
 const summary=text(x.summary||x.description,50000), body=text(x.body||x.document,300000);
 const cves=[...new Set((list(x.cves||x.cve_ids||x.cve,1000).join(' ')+' '+title+' '+summary+' '+body).match(CVE)?.map(v=>v.toUpperCase())||[])].sort();
 const timeline=(Array.isArray(x.timeline)?x.timeline:[]).slice(0,200).map(v=>({date:text(v?.date,100),event:text(v?.event||v?.description,8000)})).filter(v=>v.event);
 return {id:advisoryId||id,advisoryId,title,url,source:text(x.source,300)||'Not reported',publishedRaw,updatedRaw,published,updated,year:published?published.slice(0,4):'Not reported',severity:severity(x.severity),cvss:cvss(x.cvss),cves,category:text(x.category,150),vendors:list(x.vendors||x.vendor),products:list(x.products||x.product),affected:list(x.affected||x.affected_products||x.affected_versions),summary,body,remediation:text(x.remediation||x.solution||x.mitigation,50000),timeline};
}
export function normalizeArchive(x){const source=Array.isArray(x)?x:x?.items;if(!Array.isArray(source)||source.length>MAX_RECORDS||(x?.schema!==undefined&&x.schema!==1))throw Error('Expected schema 1 items array (maximum 20,000)');const seen=new Set();const items=source.map(record);for(const r of items){if(seen.has(r.id))throw Error('Duplicate advisory identity: '+r.id);seen.add(r.id);}items.sort((a,b)=>b.published.localeCompare(a.published)||a.id.localeCompare(b.id));return {schema:1,generated:text(x.generated||x.observed_at,100),revision:text(x.revision,200),source:text(x.source,300),items};}
// Keep source strings (including non-ISO dates) intact during round-trip export.
export function exportArchive(c){return {schema:1,source:c.source,generated:c.generated,revision:c.revision,items:c.items.map(r=>({...r,published:r.publishedRaw,updated:r.updatedRaw}))};}
export async function fetchJSON(url,signal,max=MAX_ARCHIVE){const res=await fetch(url,{signal,credentials:'omit',cache:'no-cache',redirect:'error',headers:{Accept:'application/json'}});if(!res.ok)throw Error('HTTP '+res.status);if(Number(res.headers.get('content-length'))>max||!res.body)throw Error('Response exceeds limit or is empty');const reader=res.body.getReader(),chunks=[];let total=0;try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>max)throw Error('Response exceeds limit');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
export function cvssText(r){const c=r.cvss;return c?`${c.score.toFixed(1)} / 10 · ${c.version||'Version not reported'}\n${c.vector||'Vector not reported'}\nScore source: ${c.source||'Not reported'}`:'CVSS score not reported';}
