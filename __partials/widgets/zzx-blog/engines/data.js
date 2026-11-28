export const LIMIT=12*1024*1024;
export const CATEGORIES=['Reports','Briefs','Advisories','Disclosures','Journal','Editorials','Analyses','OpEd Blog Posts'];
export const STREAMS=['Editorial','Cyber Intel','Bitcoin Intel','OSINT Intel'];
const str=(v,n=1000)=>typeof v==='string'?v.trim().slice(0,n):'';
const key=v=>str(v).toLowerCase().replace(/[^a-z0-9]/g,'');
export function articleURL(raw,site){
 try {const u=new URL(raw,typeof raw==='string'&&!raw.startsWith('/')&&!raw.startsWith('blog/')&&!/^[a-z][a-z0-9+.-]*:/i.test(raw)?new URL('blog/',site):site);if(u.origin!==site.origin||u.username||u.password||!['https:','http:'].includes(u.protocol)||!u.pathname.startsWith(new URL('blog/',site).pathname)||/\.(?:js|svg|html?\.js)$/i.test(u.pathname))return null;return u.href;}catch{return null;}
}
function date(v){if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d(?:$|T)/.test(v))return null;const t=Date.parse(v.length>10&&!/(?:Z|[+-]\d\d:\d\d)$/i.test(v)?v+'Z':v);if(!Number.isFinite(t))return null;const d=new Date(v.slice(0,10)+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v.slice(0,10)?new Date(t).toISOString():null;}
function category(v){const k=key(v);return CATEGORIES.find(c=>key(c)===k||key(c).replace(/s$/,'')===k)||str(v,100)||'Uncategorized';}
function stream(v){const k=key(v);return STREAMS.find(s=>key(s)===k)||({'editorialreview':'Editorial','cyberintelligence':'Cyber Intel','bitcoinintelligence':'Bitcoin Intel','osintintelligence':'OSINT Intel'}[k])||str(v,100)||'Unclassified';}
export function normalize(raw,site,{trusted=false,now=Date.now(),source='Public catalog'}={}){
 const rows=Array.isArray(raw)?raw:raw?.posts??raw?.items??raw?.articles;if(!Array.isArray(rows)||rows.length>20000)throw Error('Expected a public posts/items/articles array (max 20,000)');
 const items=[],seen=new Set();let excluded=0;
 for(const r of rows){if(!r||typeof r!=='object'||Array.isArray(r)){excluded++;continue;}
  const statuses=[r.status,r.publication_status,r.state].map(key).filter(Boolean);const explicit=r.published===true||statuses.includes('published');
  const publishedAt=date(r.published_at??r.publishedAt??r.date??r.published??r.publication_date);
  if(statuses.some(s=>s!=='published')||r.published===false||r.approved===false||r.public===false||r.draft===true||r.is_draft===true||r.scheduled===true||r.is_published===false||r.visibility&&key(r.visibility)!=='public'||(!explicit&&!trusted)||!publishedAt||Date.parse(publishedAt)>now){excluded++;continue;}
  const title=str(r.title??r.name,500),url=articleURL(r.url??r.href??r.path??r.permalink,site);if(!title||!url){excluded++;continue;}
  const id=str(r.id??r.slug,200)||url;if(seen.has(url)){excluded++;continue;}seen.add(url);
  const cat=category(r.category??r.type??r.kind),s=stream(r.stream??r.channel??r.series??r.intel_category??(STREAMS.some(x=>key(x)===key(r.category))?r.category:''));
  items.push({id,title,url,published_at:publishedAt,status:'published',category:cat,stream:s,author:str(Array.isArray(r.authors)?r.authors.join(', '):r.author??r.byline,400),summary:str(r.summary??r.description??r.excerpt,12000),body:str(r.body_text??r.text,100000),source:str(r.source,300)||source,tags:Array.isArray(r.tags)?r.tags.filter(x=>typeof x==='string').slice(0,50).map(x=>str(x,100)):[]});
 }
 items.sort((a,b)=>b.published_at.localeCompare(a.published_at)||a.title.localeCompare(b.title));return {schema:1,source,items,excluded,observed:new Date(now).toISOString()};
}
export async function readJSON(url,signal,limit=LIMIT){const r=await fetch(url,{signal,credentials:'omit',cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);if(Number(r.headers.get('content-length'))>limit)throw Error('Catalog exceeds size limit');if(!r.body){const t=await r.text();if(new TextEncoder().encode(t).length>limit)throw Error('Catalog exceeds size limit');return JSON.parse(t);}const reader=r.body.getReader(),dec=new TextDecoder();let text='',n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit)throw Error('Catalog exceeds size limit');text+=dec.decode(value,{stream:true});}return JSON.parse(text+dec.decode());}finally{await reader.cancel().catch(()=>{});}}
export async function loadCatalog(base,signal){const site=new URL('../../../',base);let config;try{config=await readJSON(new URL('../_shared/widget-sources.json',base),signal,65536);}catch(e){if(signal.aborted)throw e;}const override=config?.feeds?.['zzx-blog'];const url=new URL(typeof override==='string'&&override?override:'blog/zzxblog-posts.json',site);if(url.origin!==site.origin)throw Error('Blog catalog must be same-origin');const raw=await readJSON(url,signal);return normalize(raw,site,{trusted:url.href===new URL('blog/zzxblog-posts.json',site).href,source:url.href});}
