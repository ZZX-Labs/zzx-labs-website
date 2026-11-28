export const MAX_INPUT=4000, MAX_REPLY=24000, MAX_TURNS=40;
export function normalizeConfig(raw, base) {
  if (typeof raw==='string') raw={endpoint:raw};
  if (!raw || typeof raw.endpoint!=='string') throw Error('AIPDABE backend not configured');
  const u=new URL(raw.endpoint,base), page=new URL(base), origin=page.origin;
  const loopback=x=>['127.0.0.1','localhost','[::1]'].includes(x.hostname);
  const localDev=u.protocol==='http:'&&page.protocol==='http:'&&loopback(u)&&loopback(page);
  if(u.username||u.password||u.hash||u.search||!(u.protocol==='https:'||(u.protocol==='http:'&&(u.origin===origin||localDev))))throw Error('Invalid inference endpoint');
  const models=Array.isArray(raw.models)?[...new Set(raw.models.filter(x=>typeof x==='string'&&/^[\w.\-:/]{1,100}$/.test(x)))].slice(0,64):[];
  return {endpoint:u.href,models};
}
export async function boundedJSON(response,limit=262144){
  if(!response.ok)throw Error('HTTP '+response.status);
  if(Number(response.headers.get('content-length'))>limit)throw Error('Response too large');
  const reader=response.body?.getReader(); if(!reader)throw Error('Response body unavailable');
  const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Response too large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function sendMessage(config,history,prompt,context,model,signal,fetcher=fetch){
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>MAX_INPUT)throw Error('Invalid message length');
  const messages=[...history.slice(-context*2).map(({role,content})=>({role,content})),{role:'user',content:prompt}];
  const payload={agent:'aipdabe',messages};if(model){if(!config.models.includes(model))throw Error('Model not configured');payload.model=model;}
  const r=await fetcher(config.endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
  const data=await boundedJSON(r);if(typeof data.reply!=='string'||!data.reply.trim()||data.reply.length>MAX_REPLY)throw Error('Invalid reply');return {content:data.reply,sources:normalizeSources(data.sources ?? data.citations)};
}

// Optional backend-supplied references, never independent verification.
export function normalizeSources(raw){
  if(!Array.isArray(raw))return [];
  const seen=new Set(),out=[];
  for(const item of raw.slice(0,100)){
    if(!item||typeof item!=='object'||typeof item.url!=='string'||item.url.length>2048)continue;
    let url;try{url=new URL(item.url);}catch(_){continue;}
    if(url.protocol!=='https:'||url.username||url.password||seen.has(url.href))continue;
    seen.add(url.href);
    const text=(x,n)=>typeof x==='string'?x.slice(0,n):'';
    out.push({url:url.href,title:text(item.title,300)||url.hostname,publisher:text(item.publisher,200),excerpt:text(item.excerpt,1000)});
    if(out.length===20)break;
  }
  return out;
}
