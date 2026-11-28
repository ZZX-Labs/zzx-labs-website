export const LIMIT=12*1024*1024;
export const STREAMS=['Editorial Review','Cyber Intel','Bitcoin Intel','OSINT Intel'];
const str=(v,n=1000)=>typeof v==='string'?v.trim().slice(0,n):'';
const key=v=>str(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases=[['editorial','editorialreview','editorialreviewbrief','editorialreviewbriefing'],['cyber','cyberintel','cyberintelligence','cyberintelreport','cyberintelligencereport'],['bitcoin','bitcoinintel','bitcoinintelligence','bitcoinintelreport','bitcoinintelligencereport'],['osint','osintintel','osintintelligence','osintintelreport','osintintelligencereport']];
function stream(v){const i=aliases.findIndex(a=>a.includes(key(v)));return STREAMS[i]||'';}
export function date(v,instant=false){if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d(?:$|T)/.test(v)||instant&&!/T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(v))return null;if(v.length>10&&!/(?:Z|[+-]\d\d:\d\d)$/.test(v))return null;const t=Date.parse(v),d=new Date(v.slice(0,10)+'T00:00:00Z');return Number.isFinite(t)&&Number.isFinite(+d)&&d.toISOString().slice(0,10)===v.slice(0,10)?new Date(t).toISOString():null;}
export function publicURL(raw,site,pdf=false){if(typeof raw!=='string'||!raw.trim())return null;try{const u=new URL(raw,site);const allowed=['blog/','brief/','briefs/','zzx-brief/'].map(p=>new URL(p,site).pathname);if(u.origin!==site.origin||u.username||u.password||!['https:','http:'].includes(u.protocol)||!allowed.some(p=>u.pathname.startsWith(p))||/%(?:2f|5c|2e)/i.test(u.pathname))return null;if(pdf?!/\.pdf$/i.test(u.pathname):/\.(?:js|svg|json|tank|exe|zip|html?\.js)$/i.test(u.pathname))return null;return u.href;}catch{return null;}}
const eastern=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function easternParts(v){const p=Object.fromEntries(eastern.formatToParts(new Date(v)).map(x=>[x.type,x.value]));return {day:`${p.year}-${p.month}-${p.day}`,clock:`${p.hour}:${p.minute}`};}
export function normalize(raw,site,{trusted=false,blog=false,now=Date.now(),source='Public briefing archive'}={}){
 const rows=Array.isArray(raw)?raw:raw?.reports??raw?.items??raw?.posts;if(!Array.isArray(rows)||rows.length>20000)throw Error('Expected reports/items/posts array (max 20,000)');
 const items=[],seen=new Set();let excluded=0;
 for(const r of rows){if(!r||typeof r!=='object'||Array.isArray(r)){excluded++;continue;}
 const states=[r.status,r.publication_status,r.state].map(key).filter(Boolean),explicit=r.published===true||states.includes('published');
 const published_at=date(r.published_at??r.publishedAt??r.date??r.publication_date);
 const s=stream(r.stream??r.channel??r.series??r.intel_category??r.brief_type);
 const cat=key(r.category??r.type??r.kind);const isBrief=['brief','briefs','briefing','dailybrief','dailybriefing'].includes(cat)||r.daily_brief===true;
 if(states.some(x=>x!=='published')||r.published===false||r.approved===false||r.public===false||r.draft===true||r.is_draft===true||r.scheduled===true||r.is_published===false||r.visibility&&key(r.visibility)!=='public'||(!trusted&&!explicit)||!published_at||Date.parse(published_at)>now||!s||(blog&&!isBrief)){excluded++;continue;}
 const title=str(r.title??r.name,500),article=publicURL(r.article_url??r.url??r.href??r.path,site),pdf=publicURL(r.pdf_url??r.pdf??r.report_pdf??(article&&/\.pdf$/i.test(new URL(article).pathname)?article:null),site,true),url=article||pdf;
 if(!title||!url){excluded++;continue;}
 const w=r.observation_window??r.window??{};const start=date(r.window_start??r.observation_start??w.start,true),end=date(r.window_end??r.observation_end??w.end,true);
 // Never infer observation dates from publication time. Partial/invalid windows remain unknown.
 const valid=start&&end&&Date.parse(end)>Date.parse(start)&&Date.parse(end)<=Date.parse(published_at)&&Date.parse(end)<=now;
 const window_start=valid?start:null,window_end=valid?end:null;
 const category=valid?easternParts(end).day:'Window not reported';
 const elapsed_hours=valid?(Date.parse(end)-Date.parse(start))/3600000:null;
 const canonical_window=valid&&elapsed_hours===24&&easternParts(end).clock==='08:00'&&new Date(end).getUTCSeconds()===0&&new Date(end).getUTCMilliseconds()===0;
 const id=str(r.id??r.slug,200)||url; if(seen.has(url)){excluded++;continue;}seen.add(url);
 items.push({id,title,url,pdf_url:pdf,published_at,status:'published',category,stream:s,window_start,window_end,elapsed_hours,canonical_window:!!canonical_window,author:str(r.author??r.byline,400),summary:str(r.summary??r.description??r.excerpt,12000),body:str(r.body_text??r.text??r.body,100000),source:str(r.source,300)||source,tags:Array.isArray(r.tags)?r.tags.filter(x=>typeof x==='string').slice(0,50).map(x=>str(x,100)):[]});
 }
 items.sort((a,b)=>(b.window_end||'').localeCompare(a.window_end||'')||b.published_at.localeCompare(a.published_at)||a.title.localeCompare(b.title));return {schema:1,source,items,excluded,observed:new Date(now).toISOString()};
}
export async function readJSON(url,signal,limit=LIMIT){const r=await fetch(url,{signal,credentials:'omit',cache:'no-cache',redirect:'error'});if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e;}if(Number(r.headers.get('content-length'))>limit)throw Error('Catalog exceeds size limit');if(!r.body){const t=await r.text();if(new TextEncoder().encode(t).length>limit)throw Error('Catalog exceeds size limit');return JSON.parse(t);}const reader=r.body.getReader(),dec=new TextDecoder();let text='',n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit)throw Error('Catalog exceeds size limit');text+=dec.decode(value,{stream:true});}return JSON.parse(text+dec.decode());}finally{await reader.cancel().catch(()=>{});}}
export async function loadCatalog(base,signal){const site=new URL('../../../',base);let config;try{config=await readJSON(new URL('../_shared/widget-sources.json',base),signal,65536);}catch(e){if(signal.aborted)throw e;}const override=config?.feeds?.['zzx-brief'];const url=new URL(typeof override==='string'&&override?override:'blog/zzxbrief-reports.json',site);if(url.origin!==site.origin||url.username||url.password)throw Error('Brief catalog must be same-origin');const blogURL=new URL('blog/zzxblog-posts.json',site);try{return normalize(await readJSON(url,signal),site,{trusted:url.href===blogURL.href,blog:url.href===blogURL.href,source:url.href});}catch(e){if(override||e.status!==404||signal.aborted)throw e;return normalize(await readJSON(blogURL,signal),site,{trusted:true,blog:true,source:blogURL.href+' (briefs only; fallback)'});}}
