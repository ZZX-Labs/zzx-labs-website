import {bindRotary,paintRotary} from '../../../music/modules/hardware.js';
import {sources,historyURL,parseSummary,parseHistory,fetchJSON,normalizeArchive,archive,safeURL,MAX_FILE} from './engines/data.js';
const VIEWS=['Overview','Components','Active incidents','Maintenance','Incident history'];
const FILTERS=['All statuses','Operational','Disrupted','Open / scheduled','Resolved / completed'];
const PAGE=15, INTERVAL=60000, HISTORY_TTL=300000;
export function mountGitee(panel,base){
 const q=k=>panel.querySelector(`[data-gt="${k}"]`), mk=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e;};
 const configs=sources.map(s=>({...s}));const cache=new Map();let source=0,view=0,filter=0,selected=0,page=0,auto=true,visible=true,disposed=false,busy=false,abort=null,serial=0,lastAttempt=0,configChecked=false,statusMessage='Waiting for status data',state='READY',problem=false;
 const current=()=>cache.get(configs[source].id), sourceId=()=>configs[source].id;
 const active=()=>panel.isConnected&&!document.hidden&&visible&&!panel.closest('[hidden]')&&panel.getClientRects().length>0;
 const controls={};
 function createControl(id,label,commit){
  const labelEl=mk('label',label);labelEl.className='gt-control';const dial=mk('span');dial.className='mp-dial';const face=mk('span');face.className='mp-dial-face';face.append(mk('i'));const input=mk('input');input.type='range';input.min='0';input.max='1';input.step='1';input.value='0';input.dataset.knob=id;input.setAttribute('aria-label',label);dial.append(face,input);const out=mk('output');labelEl.append(dial,out);q('dials').append(labelEl);
  const direct=mk('label',label),select=mk('select');select.dataset.gt=id;direct.append(select);q('selects').append(direct);
  let opts=[];bindRotary(input);const paint=()=>{const text=opts[Number(input.value)]??'—';out.textContent=text;paintRotary(input,text);};input.addEventListener('input',paint);input.addEventListener('change',()=>commit(Number(input.value)));select.addEventListener('change',()=>commit(Number(select.value)));
  controls[id]=(values,index)=>{opts=values;const n=Math.max(0,Math.min(values.length-1,index));input.max=String(Math.max(0,values.length-1));input.value=String(n);input.disabled=values.length<2;select.replaceChildren(...values.map((v,i)=>{const o=mk('option',v);o.value=String(i);return o;}));select.value=String(n);select.disabled=values.length<2;paint();};
 }
 function cancel(){serial++;abort?.abort();abort=null;busy=false;}
 function reset(){page=0;selected=0;}
 function changeSource(n){if(n===source)return;cancel();source=n;lastAttempt=0;reset();const c=current();message(c?.offline?'Imported snapshot — offline, not live':c?'Cached snapshot — refresh to update':'No snapshot acquired',c?.offline?'ARCHIVE':c?'CACHED':'READY');render();if(sourceId()!=='local')refresh();}
 function changeView(n){view=n;reset();render();if(view===4&&sourceId()!=='local'&&(!current()?.history||Date.now()-Date.parse(current().historyObserved||0)>HISTORY_TTL))refresh();}
 createControl('source','REGION / SOURCE',changeSource);createControl('view','READOUT',changeView);createControl('filter','STATUS FILTER',n=>{filter=n;reset();render();});createControl('record','RECORD / MACRO',n=>{selected=n;render();});
 function rows(){const c=current();if(!c||view===0)return [];let all=view===1?c.summary.components:view===2?c.summary.incidents:view===3?c.summary.maintenance:c.history||[];const needle=q('search').value.trim().toLowerCase();return all.filter(r=>{const st=r.status.toLowerCase();const ok=filter===0||filter===1&&st==='operational'||filter===2&&['degraded_performance','partial_outage','major_outage','under_maintenance','investigating','identified','monitoring'].includes(st)||filter===3&&!['operational','resolved','completed','postmortem'].includes(st)||filter===4&&['resolved','completed','postmortem'].includes(st);return ok&&(!needle||[r.name,r.status,r.impact,r.description].join(' ').toLowerCase().includes(needle));});}
 function message(text,code,bad=false){statusMessage=text;state=code;problem=bad;}
 function render(){
  if(disposed)return;const c=current(),s=c?.summary,all=rows();page=Math.max(0,Math.min(page,Math.ceil(all.length/PAGE)-1));const items=all.slice(page*PAGE,(page+1)*PAGE);selected=Math.max(0,Math.min(items.length-1,selected));const r=items[selected];
  q('state').textContent=state;q('state').dataset.level=problem?'problem':'normal';q('status').textContent=statusMessage;
  q('stamp').textContent=c?`${s.page.name} · ${c.offline?'Archive acquired':'Acquired'}: ${c.observed||'Not reported'} · Provider: ${s.page.updated_at||'Not reported'}${view===4?' · History: '+(c.historyObserved||'Not acquired'):''}`:'No snapshot acquired';
  for(const [k,v] of [['components',s?.components.length],['incidents',s?.incidents.length],['maintenance',s?.maintenance.length]])q(k).textContent=v??'—';
  q('view-label').textContent=VIEWS[view].toUpperCase();q('name').textContent=view===0?(s?.page.name||'No snapshot selected'):(r?.name||'No matching record');q('value').textContent=view===0?(s?.status.description||'Awaiting provider response'):r?`${r.status.replaceAll('_',' ')}${r.impact?' · Impact: '+r.impact:''}`:view===4&&!c?.history?'History not acquired':'No matching records';
  q('context').textContent=view===0?(s?`Indicator: ${s.status.indicator} · Provider page: ${s.page.id}`:''):r?[r.created_at&&`Created: ${r.created_at}`,r.updated_at&&`Updated: ${r.updated_at}`,r.resolved_at&&`Resolved: ${r.resolved_at}`,r.scheduled_for&&`Scheduled: ${r.scheduled_for}`,r.scheduled_until&&`Until: ${r.scheduled_until}`,r.description].filter(Boolean).join('\n'):'';
  const href=view===0?s?.page.url:r?.url;q('link').hidden=!href;if(href)q('link').href=href;else q('link').removeAttribute('href');
  q('list').replaceChildren(...items.map((item,i)=>{const b=mk('button');b.type='button';b.className='gt-row';b.setAttribute('aria-pressed',String(i===selected));b.append(mk('span',item.name),mk('small',item.status.replaceAll('_',' ')));b.addEventListener('click',()=>{selected=i;render();});return b;}));
  q('updates').replaceChildren(...(r?.updates||[]).map(u=>{const el=mk('div');el.className='gt-update';el.append(mk('time',`${u.at||'Time not reported'} · ${u.status||'Update'}`),mk('span',u.body));return el;}));if(!q('updates').children.length)q('updates').append(mk('small','No incident updates in selected record'));
  q('page').textContent=all.length?`${page*PAGE+1}–${page*PAGE+items.length} / ${all.length}`:'0 records';q('back').disabled=page===0;q('more').disabled=(page+1)*PAGE>=all.length;q('prev').disabled=!all.length||page===0&&selected===0;q('next').disabled=!all.length||page*PAGE+selected>=all.length-1;
  q('export').disabled=!c;q('forget').disabled=!cache.has('local');q('refresh').disabled=busy||sourceId()==='local';q('auto').disabled=sourceId()==='local';q('auto').setAttribute('aria-pressed',String(auto));q('auto').textContent=auto?'Auto 60s: ON':'Auto 60s: OFF';
  controls.source(configs.map(v=>v.label),source);controls.view(VIEWS,view);controls.filter(FILTERS,filter);controls.record(items.map(v=>v.name),selected);
 }
 async function refresh(forceHistory=false){
  if(disposed||busy||sourceId()==='local')return;const id=sourceId(),cfg=configs[source],token=++serial;busy=true;lastAttempt=Date.now();abort=new AbortController();const request=abort;const signal=request.signal;const timeout=setTimeout(()=>request.abort(),15000);message('Acquiring provider status…','LOADING');render();
  try{
   if(!configChecked){configChecked=true;try{const shared=await fetchJSON(new URL('../_shared/widget-sources.json',base),signal);const override=shared?.feeds?.gitee;if(typeof override==='string'){const url=safeURL(override,base);if(url)configs[0].url=url;}for(const c of configs.slice(1,-1)){const candidate=shared?.giteeRegions?.[c.id];if(typeof candidate==='string'){const url=safeURL(candidate,base);if(url){c.url=url;c.label=c.id.toUpperCase()+' (configured)';}}}}catch{/* optional configuration; built-in global endpoint remains */}}
   if(token!==serial)return;if(!cfg.url)throw Error('Configure a verified regional summary endpoint');const raw=await fetchJSON(cfg.url,signal);const summary=parseSummary(raw);if(token!==serial)return;const previous=cache.get(id);const same=previous?.summary.page.id===summary.page.id;
   const snap={summary,rawSummary:raw,observed:new Date().toISOString(),origin:cfg.url,history:same?previous.history:null,rawHistory:same?previous.rawHistory:null,historyObserved:same?previous.historyObserved:null,offline:false};cache.set(id,snap);
   if(same&&previous.summary.status.indicator!==summary.status.indicator){try{window.ZZXAudioAlert?.notify({widget:'gitee',category:'notification',key:`${id}:${summary.status.indicator}`,message:`GitHub ${cfg.label}: ${summary.status.description}`});}catch{/* optional audio */}}
   message('Provider snapshot acquired','CURRENT',summary.status.indicator!=='none');render();
   if(view===4&&(forceHistory||!snap.history||Date.now()-Date.parse(snap.historyObserved||0)>HISTORY_TTL)){
    const url=historyURL(cfg.url);if(!url){message('Summary acquired; history endpoint not configured','PARTIAL',true);return;}
    try{const history=await fetchJSON(url,signal);const parsed=parseHistory(history,summary.page.id);if(token!==serial)return;snap.history=parsed;snap.rawHistory=history;snap.historyObserved=new Date().toISOString();message('Provider summary and recent history acquired','CURRENT',summary.status.indicator!=='none');}catch(e){if(token===serial)message('Summary acquired; history unavailable: '+e.message,'PARTIAL',true);}
   }
  }catch(e){if(token===serial)message(`${current()?'Refresh failed; retained snapshot':'Provider unavailable'}: ${e.message}`,'UNAVAILABLE',true);}
  finally{clearTimeout(timeout);if(token===serial){busy=false;abort=null;render();}}
 }
 q('refresh').addEventListener('click',()=>refresh(true));q('auto').addEventListener('click',()=>{auto=!auto;render();if(auto&&active()&&Date.now()-lastAttempt>=INTERVAL)refresh();});
 q('search').addEventListener('input',()=>{reset();render();});q('clear').addEventListener('click',()=>{q('search').value='';reset();render();});q('back').addEventListener('click',()=>{page--;selected=0;render();});q('more').addEventListener('click',()=>{page++;selected=0;render();});q('prev').addEventListener('click',()=>{if(selected>0)selected--;else{page--;selected=PAGE-1;}render();});q('next').addEventListener('click',()=>{if(selected===PAGE-1){page++;selected=0;}else selected++;render();});
 q('file').addEventListener('change',async()=>{const f=q('file').files[0];if(!f)return;try{if(f.size>MAX_FILE)throw Error('Archive too large');const snap=normalizeArchive(JSON.parse(await f.text()));cancel();cache.set('local',snap);source=configs.length-1;reset();message('Imported snapshot — offline, not live','ARCHIVE');render();}catch(e){message('Import rejected: '+e.message,'ERROR',true);render();}finally{q('file').value='';}});
 q('forget').addEventListener('click',()=>{cache.delete('local');if(sourceId()==='local'){reset();message('Local archive cleared','READY');}render();});
 q('export').addEventListener('click',()=>{const c=current();if(!c)return;const url=URL.createObjectURL(new Blob([JSON.stringify(archive(c),null,2)],{type:'application/json'}));const a=mk('a');a.href=url;a.download='gitee-snapshot.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 const tick=()=>{if(disposed)return;if(!panel.isConnected){destroy();return;}if(auto&&active()&&sourceId()!=='local'&&Date.now()-lastAttempt>=INTERVAL)refresh();};
 const observer=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);if(visible)tick();});observer.observe(panel);document.addEventListener('visibilitychange',tick);const timer=setInterval(tick,5000);
 function destroy(){disposed=true;cancel();observer.disconnect();clearInterval(timer);document.removeEventListener('visibilitychange',tick);}
 render();return {destroy,refresh};
}
