// Public proposal records only. No HTML interpretation, no wallet or node access.
export const ROOT='https://api.github.com/repos/bitcoin/bips/';
export const MAX_ARCHIVE=24*1024*1024, MAX_DOC=2*1024*1024;
const FILE=/^bip-(\d{4,8})\.(mediawiki|md|txt)$/i;
const SHA=/^[a-f0-9]{40}$/i;
const clean=(v,n=400)=>typeof v==='string'?v.trim().slice(0,n):'';
export function numberOf(path){const m=FILE.exec(path);return m?Number(m[1]):null;}
export function parseHeader(body){
 const text=body.replace(/^\uFEFF/,''); const pre=text.match(/^\s*<pre[^>]*>([\s\S]*?)<\/pre>/i); const yaml=text.match(/^\s*---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
 const header=(pre?.[1]??yaml?.[1]??text.split(/\r?\n\s*\r?\n/,1)[0]).slice(0,24000);
 const fields={}; let key='';
 for(const line of header.split(/\r?\n/)){const m=line.match(/^\s*([A-Za-z][A-Za-z0-9 -]{0,39}):\s*(.*)$/);if(m){key=m[1].toLowerCase().trim();if(!Object.hasOwn(fields,key))Object.defineProperty(fields,key,{value:clean(m[2],3000),writable:true,enumerable:true});}else if(key&&/^\s+\S/.test(line)){fields[key]=clean(fields[key]+' '+line.trim(),3000);}else if(line.trim())key='';}
 return fields;
}
function record(x){
 if(!x||typeof x!=='object')throw Error('Invalid record');
 const path=clean(x.path,100), n=numberOf(path); if(n===null||n<0||!Number.isSafeInteger(n))throw Error('Invalid BIP filename');
 if(x.number!=null&&x.number!==n)throw Error('BIP number mismatch');
 const sha=clean(x.sha,40);if(!SHA.test(sha))throw Error('Missing Git blob SHA');
 const body=typeof x.body==='string'?x.body:null;if(body!==null&&new TextEncoder().encode(body).length>MAX_DOC)throw Error('Document too large');
 const f=body!==null?parseHeader(body):{};const h=clean(f.bip,20);if(h&&/^\d+$/.test(h)&&Number(h)!==n)throw Error('Header number mismatch');
 const title=clean(f.title||x.title), status=clean(f.status||x.status,100), type=clean(f.type||x.type,100);
 return {id:'bip:'+n,number:n,path,sha,title,status,type,layer:clean(f.layer||x.layer,150),authors:clean(f.authors||f.author||x.authors,3000),created:clean(f.created||x.created,100),requires:clean(f.requires||x.requires,3000),replaces:clean(f.replaces||x.replaces,3000),supersededBy:clean(f['superseded-by']||f['superseded by']||x.supersededBy,3000),body,kind:'bip'};
}
export function normalizeArchive(x){if(x?.schema!==1||!Array.isArray(x.items)||x.items.length>5000)throw Error('Invalid Bipee schema');const items=x.items.map(record).sort((a,b)=>a.number-b.number);const ids=new Set();for(const r of items){if(ids.has(r.id))throw Error('Duplicate proposal '+r.number);ids.add(r.id);}return {schema:1,revision:clean(x.revision,100),generated:clean(x.generated,100),items};}
export function normalizeIndex(x){if(!Array.isArray(x)||x.length>=1000)throw Error('Incomplete or invalid GitHub directory listing; use local archive');return normalizeArchive({schema:1,revision:'Unpinned directory snapshot; documents pinned by blob SHA',items:x.filter(r=>r?.type==='file'&&numberOf(r.path)!==null).map(r=>({path:r.path,sha:r.sha}))});}
export function normalizePRs(x){if(!Array.isArray(x)||x.length>100)throw Error('Invalid PR response');const seen=new Set();return x.map(p=>{if(!Number.isSafeInteger(p.number)||p.number<1||seen.has(p.number))throw Error('Invalid or duplicate PR');seen.add(p.number);return {kind:'pr',id:'pr:'+p.number,number:p.number,title:clean(p.title),status:p.draft?'Draft PR':'Open PR',type:'Pull request',authors:clean(p.user?.login),created:clean(p.created_at),updated:clean(p.updated_at),body:clean(p.body,100000),layer:'',requires:'',replaces:'',supersededBy:''};});}
export function sourceLink(r){return r.kind==='pr'?`https://github.com/bitcoin/bips/pull/${r.number}`:`https://github.com/bitcoin/bips/blob/HEAD/${r.path}`;}
export function relationNumbers(value){return [...new Set((value.match(/\b\d{1,8}\b/g)||[]).map(Number))].slice(0,50);}
export async function fetchJSON(url,signal,max=MAX_ARCHIVE){
 const response=await fetch(url,{signal,credentials:'omit',cache:'no-cache',redirect:'error',headers:{Accept:'application/json'}});
 if(!response.ok)throw Error(`HTTP ${response.status}${response.status===403||response.status===429?' (possible rate limit)':''}`);
 const length=Number(response.headers.get('content-length'));if(length>max)throw Error('Response too large');
 if(!response.body)throw Error('Empty response');const reader=response.body.getReader();const chunks=[];let total=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>max)throw Error('Response too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function loadBlob(r,signal){const x=await fetchJSON(ROOT+'git/blobs/'+r.sha,signal,4*1024*1024);if(x.sha!==r.sha||x.encoding!=='base64'||typeof x.content!=='string')throw Error('Unexpected blob identity or encoding');const binary=atob(x.content.replace(/\s/g,''));if(binary.length>MAX_DOC||x.size!==binary.length)throw Error('Invalid blob length');const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 // Git object ID verifies the pinned raw bytes, not trust in the repository publisher.
 if(!globalThis.crypto?.subtle)throw Error('Secure-origin Web Crypto required for Git blob verification');const prefix=new TextEncoder().encode(`blob ${bytes.length}\0`);const framed=new Uint8Array(prefix.length+bytes.length);framed.set(prefix);framed.set(bytes,prefix.length);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',framed)),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==r.sha)throw Error('Git blob integrity mismatch');return record({...r,body:new TextDecoder('utf-8',{fatal:true}).decode(bytes)});
}
