// Normalized archive rows and GBIF name-usage metadata. No inferred taxonomy.
export const RANKS=['','KINGDOM','PHYLUM','CLASS','ORDER','FAMILY','GENUS','SPECIES','SUBSPECIES','VARIETY','FORM','UNRANKED'];
export const LINEAGE=['kingdom','phylum','class','order','family','genus','species'];
export const LIMIT=8*1024*1024, PAGE=30;
const text=(v,max=4000)=>typeof v==='string'?v.slice(0,max):typeof v==='number'&&Number.isFinite(v)?String(v):'';
export function safeURL(v,base){try{const u=new URL(v,base);if(u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))return null;return u.href;}catch{return null;}}
export function normalize(raw,source='Local archive'){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid taxon record');
  const name=text(raw.scientificName??raw.scientific_name??raw.name??raw.title,600).trim();
  if(!name)throw Error('Taxon lacks a name');
  const id=text(raw.id??raw.key??raw.taxonID??raw.taxonId,200)||name;
  const classification={};for(const rank of LINEAGE){const v=text(raw.classification?.[rank]??raw[rank],600);if(v)classification[rank]=v;}
  const common=raw.commonNames??raw.vernacularName??raw.common_name??raw.commonName;
  const commonNames=(Array.isArray(common)?common:[common]).map(v=>text(typeof v==='object'&&v?v.vernacularName??v.name:v,400)).filter(Boolean).slice(0,100);
  const fields={};if(raw.fields&&typeof raw.fields==='object'&&!Array.isArray(raw.fields))for(const [k,v] of Object.entries(raw.fields).slice(0,100)){if(['__proto__','constructor','prototype'].includes(k))continue;if(v===null||['string','number','boolean'].includes(typeof v))fields[k.slice(0,120)]=typeof v==='string'?v.slice(0,12000):v;}
  return {id,name,canonicalName:text(raw.canonicalName,600),rank:text(raw.rank??raw.taxonRank,100).toUpperCase(),status:text(raw.taxonomicStatus??raw.status,300),authorship:text(raw.authorship,600),commonNames,classification,description:text(raw.description??raw.summary,12000),source:text(raw.source,500)||source,sourceURL:safeURL(raw.sourceURL??raw.source_url??raw.url),edition:text(raw.edition??raw.updated_at??raw.date,200),datasetKey:text(raw.datasetKey,200),acceptedKey:text(raw.acceptedKey,200),fields};
}
export function catalog(raw,source){const rows=Array.isArray(raw)?raw:raw?.items??raw?.taxa;if(!Array.isArray(rows)||rows.length>25000)throw Error('Expected up to 25,000 catalog records');const found=new Set();return rows.map(r=>{const v=normalize(r,source);if(found.has(v.id))throw Error('Duplicate taxon identifier: '+v.id);found.add(v.id);return v;});}
export function filter(rows,query,rank){const needle=query.trim().toLocaleLowerCase();return rows.filter(r=>(!rank||r.rank===rank)&&(!needle||[r.name,r.canonicalName,r.id,...r.commonNames,...Object.values(r.classification)].some(v=>v.toLocaleLowerCase().includes(needle))));}
export function gbifPage(raw){if(!raw||!Array.isArray(raw.results)||raw.results.length>PAGE||typeof raw.endOfRecords!=='boolean')throw Error('Invalid GBIF response');return {rows:raw.results.map(r=>{if(!Number.isSafeInteger(r.key)||r.key<=0)throw Error('Invalid GBIF name-usage key');return normalize({...r,id:r.key,source:'GBIF name usage',sourceURL:`https://www.gbif.org/species/${r.key}`},'GBIF');}),end:raw.endOfRecords,count:Number.isSafeInteger(raw.count)&&raw.count>=0?raw.count:null};}
export function fields(row){if(!row)return [];return [['name','Scientific name',row.name],['canonical','Canonical name',row.canonicalName],['rank','Taxonomic rank',row.rank],['status','Taxonomic status',row.status],['author','Authorship',row.authorship],['common','Common names',row.commonNames.join('; ')],...LINEAGE.map(k=>['rank-'+k,k[0].toUpperCase()+k.slice(1),row.classification[k]]),['description','Description / summary',row.description],...Object.entries(row.fields).map(([k,v])=>['extra-'+k,k,v])].map(([id,label,value])=>({id,label,value}));}
export function display(v){return v===null||v===undefined||v===''?'Not reported':String(v);}
export async function readJSON(url,{signal,refresh=false,limit=LIMIT}={}){
  const ac=new AbortController();const abort=()=>ac.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,15000);
  try{const r=await fetch(url,{signal:ac.signal,cache:refresh?'reload':'default',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('HTTP '+r.status);if(Number(r.headers.get('content-length'))>limit)throw Error('Response exceeds size limit');const reader=r.body?.getReader();if(!reader)throw Error('No response body');let size=0;const decoder=new TextDecoder(),parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Response exceeds size limit');parts.push(decoder.decode(value,{stream:true}));}parts.push(decoder.decode());}finally{await reader.cancel().catch(()=>{});}return JSON.parse(parts.join(''));}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
