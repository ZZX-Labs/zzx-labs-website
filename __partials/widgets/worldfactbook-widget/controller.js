import {bindRotary,paintRotary} from '../../../music/modules/hardware.js';
import {COLLECTIONS,registry,searchCountries,electricity,REGISTRY_FIELDS,powerFields,powerRecord,dossierIndex,dossier,dossierFields,editions,fieldKey,display,safeSource,csv} from './engines/data.js';

const STORAGE='zzx.worldfactbook.widget.v1';
const LIMIT=12*1024*1024;
const inflight=new Map();
function json(url,refresh=false){
  const key=url.href;
  if(!refresh&&inflight.has(key))return inflight.get(key);
  const promise=readJSON(url,refresh);inflight.set(key,promise);
  const clear=()=>{if(inflight.get(key)===promise)inflight.delete(key);};promise.then(clear,clear);return promise;
}
async function readJSON(url,refresh=false){
  const ac=new AbortController(), timeout=setTimeout(()=>ac.abort(),15000);
  try{
    const r=await fetch(url,{signal:ac.signal,cache:refresh?'reload':'default',credentials:'same-origin',redirect:'error'});
    if(!r.ok)throw Error('HTTP '+r.status);
    if(Number(r.headers.get('content-length'))>LIMIT)throw Error('Archive exceeds size limit');
    const reader=r.body?.getReader();
    if(!reader)throw Error('No archive response body');
    const decoder=new TextDecoder(), parts=[];let size=0;
    try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT)throw Error('Archive exceeds size limit');parts.push(decoder.decode(value,{stream:true}));}parts.push(decoder.decode());}
    finally{await reader.cancel().catch(()=>{});}
    return JSON.parse(parts.join(''));
  }finally{clearTimeout(timeout);}
}
function download(name,text,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function mountFactbook(root,base){
  const q=k=>root.querySelector('[data-wf="'+k+'"]');
  const site=new URL('../../../',base), powerBase=new URL('../global-power-grid/data/',base);
  q('page').href=new URL('worldfactbook/',site).href;
  const urls={registry:new URL('countries.json',powerBase),power:new URL('factbook-history.json',powerBase),index:new URL('worldfactbook/api/hud-index.json',site)};
  let pref={};try{pref=JSON.parse(localStorage.getItem(STORAGE)||'{}')||{};}catch{}
  const state={country:typeof pref.country==='string'?pref.country:'US',category:COLLECTIONS.some(c=>c.id===pref.category)?pref.category:'registry',edition:typeof pref.edition==='number'?pref.edition:null,field:typeof pref.field==='string'?pref.field:'countryName'};
  let countries=[], filtered=[], power=null, index=null, dossiers=new Map(), current=null, history=[], request=0, pending=false;
  const knobs={};
  for(const [key,label] of [['country','COUNTRY'],['category','COLLECTION'],['edition','EDITION'],['field','FIELD / MACRO']]){
    const wrap=document.createElement('label');wrap.className='wf-control';wrap.append(document.createTextNode(label));
    const dial=document.createElement('span');dial.className='mp-dial';const face=document.createElement('span');face.className='mp-dial-face';face.append(document.createElement('i'));face.setAttribute('aria-hidden','true');
    const inp=document.createElement('input');inp.type='range';inp.min=0;inp.max=0;inp.step=1;inp.disabled=true;inp.dataset.knob=key;inp.setAttribute('aria-label',label);dial.append(face,inp);wrap.append(dial);
    const out=document.createElement('output');wrap.append(out);q('dials').append(wrap);bindRotary(inp);knobs[key]={inp,out,options:[]};
    const preview=()=>{const opt=knobs[key].options[Number(inp.value)];out.textContent=opt?.label||'—';paintRotary(inp,out.textContent);};
    inp.addEventListener('input',()=>{preview();if(!inp.dataset.adjusting)choose(key,knobs[key].options[Number(inp.value)]?.id);});
    inp.addEventListener('change',()=>choose(key,knobs[key].options[Number(inp.value)]?.id));
    q(key).addEventListener('change',()=>choose(key,knobs[key].options[Number(q(key).value)]?.id));
  }
  function setControl(key,options,selected){
    const {inp,out}=knobs[key];knobs[key].options=options;
    const at=Math.max(0,options.findIndex(o=>o.id===selected));
    q(key).replaceChildren(...options.map((o,i)=>{const el=document.createElement('option');el.value=String(i);el.textContent=o.label;return el;}));
    q(key).disabled=!options.length;q(key).value=String(at);inp.max=String(Math.max(0,options.length-1));inp.value=String(at);inp.disabled=options.length<2;out.textContent=options[at]?.label||'—';paintRotary(inp,out.textContent);
    return options[at]?.id??null;
  }
  function persist(){try{localStorage.setItem(STORAGE,JSON.stringify(state));}catch{}}
  function choose(key,id){
    if(id==null||state[key]===id)return;
    state[key]=id;if(key==='category'){state.edition=null;state.field=null;}
    if(key==='country'){state.edition=null;}
    if(key==='category'||key==='country')loadCollection();else render();
  }
  function status(message,details=''){q('status').textContent=message;q('sourceStatus').textContent=details;}
  function filter(){filtered=searchCountries(countries,q('search').value);if(!filtered.some(c=>c.country===state.country))state.country=filtered[0]?.country||null;}
  function render(){
    state.country=setControl('country',filtered.map(c=>({id:c.country,label:c.countryName+' / '+c.country})),state.country);
    state.category=setControl('category',COLLECTIONS,state.category);
    const country=countries.find(c=>c.country===state.country);
    q('name').textContent=country?.countryName||'No matching country';
    let records=[],fields=[],selected=null;history=[];current=null;
    if(country&&state.category==='registry'){
      fields=REGISTRY_FIELDS;state.edition=setControl('edition',[],null);state.field=setControl('field',fields,state.field);
      selected=fields.find(f=>f.id===state.field);
      if(selected)current={country:country.country,edition_year:null,observation_year:null,category:'Country registry',field:selected.label,value:country[selected.id]??null,quality:'Registry metadata; not a Factbook edition',source:'Shared ZZX country registry (pycountry + pytz metadata)'};
    }else if(country&&state.category==='electricity'){
      records=power?.groups.get(country.country)||[];fields=powerFields();{const e=setControl('edition',editions(records).map(y=>({id:y,label:String(y)})),state.edition);if(e!==null||!pending)state.edition=e;const f=setControl('field',fields,state.field);if(f!==null||!pending)state.field=f;}selected=fields.find(f=>f.id===state.field);
      if(selected){history=records.map(r=>powerRecord(r,selected));current=history.find(r=>r.edition_year===state.edition)||null;}
    }else if(country&&state.category==='dossier'){
      records=dossiers.get(country.country)||[];fields=dossierFields(records);{const e=setControl('edition',editions(records).map(y=>({id:y,label:String(y)})),state.edition);if(e!==null||!pending)state.edition=e;const f=setControl('field',fields,state.field);if(f!==null||!pending)state.field=f;}selected=fields.find(f=>f.id===state.field);
      if(selected){history=records.filter(r=>fieldKey(r)===selected.id);current=history.find(r=>r.edition_year===state.edition)||null;}
    }else{setControl('edition',[],null);setControl('field',[],null);}
    q('heading').textContent=selected?.label||'COUNTRY / TERRITORY';
    q('value').textContent=pending&&state.category!=='registry'?'Loading archive…':current?display(current.value,current.unit):'Not reported in available source';
    q('context').textContent=current?`${country.country} · Edition label: ${current.edition_year??'Not applicable'}\nField observation year: ${current.observation_year??'Not reported'}\nSource flag: ${current.quality} (as supplied)`:country?'No matching field record for this selection.':'';
    const dl=q('provenance');dl.replaceChildren();
    if(current){for(const [k,v] of Object.entries({'Source':current.source,'Provider':current.source_provider,'Identifier':current.source_identifier,'Edition label':current.edition_year==null?null:String(current.edition_year),'Field observation year':current.observation_year==null?null:String(current.observation_year),'Record-level observation year':current.record_observation_year==null?null:String(current.record_observation_year),'Source quality (as supplied)':current.quality,'Original field excerpt':current.provenance,'Snapshot generated':state.category==='electricity'?power?.meta.generated_at:null})){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=display(v);dl.append(dt,dd);}}
    const source=safeSource(current?.source_url);q('citation').hidden=!source;if(source)q('citation').href=source;else q('citation').removeAttribute('href');
    q('history').replaceChildren(...history.map(r=>{const tr=document.createElement('tr');for(const v of [r.edition_year,r.observation_year??'Unknown',display(r.value,r.unit),r.quality]){const td=document.createElement('td');td.textContent=String(v);tr.append(td);}return tr;}));
    q('export').disabled=!current||pending;q('csv').disabled=!history.length||pending;q('prev').disabled=q('next').disabled=filtered.length<2;
    if(country)persist();
  }
  async function loadCollection(refresh=false){
    const token=++request, category=state.category,country=state.country;pending=false;
    if(!country){status('No country matches filter');render();return;}
    if(category==='registry'){status('Local registry ready',countries.length+' countries and territories · metadata only');render();return;}
    pending=true;status('Loading local archive…');render();
    try{
      if(category==='electricity'){
        if(!power||refresh){const data=electricity(await json(urls.power,refresh));if(token!==request)return;power=data;}
        if(token!==request)return;
        const n=power.groups.get(country)?.length||0;
        status(n?'Local electricity archive ready':'No electricity records for this country',`${power.meta.record_count??'Unknown'} source records · ${n} for ${country} · historical snapshot, not live`);
      }else{
        if(!index||refresh){const data=dossierIndex(await json(urls.index,refresh));if(token!==request)return;index=data;}
        if(!index.has(country)){dossiers.delete(country);status('No full dossier indexed for '+country,'No substitute country facts are generated.');}
        else{if(!dossiers.has(country)||refresh){const data=dossier(await json(new URL('worldfactbook/api/hud/'+country+'.json',site),refresh),country);if(token!==request)return;dossiers.set(country,data);}
          status('Local dossier ready',`${dossiers.get(country).length} source fields · archived data`);}
      }
    }catch(error){if(token!==request)return;const cached=category==='electricity'?!!power:dossiers.has(country);status(cached?'Refresh failed — retained previous snapshot':'Archive unavailable',error.message+(category==='dossier'?' · Install canonical HUD dossier index.':''));}
    finally{if(token===request){pending=false;render();}}
  }
  async function start(refresh=false){
    const token=++request;status('Loading country registry…');
    try{const data=registry(await json(urls.registry,refresh));if(token!==request)return;if(!data.length)throw Error('Empty country registry');countries=data;filter();await loadCollection(refresh);}
    catch(error){if(token!==request)return;status(countries.length?'Registry refresh failed — retained snapshot':'Country registry unavailable',error.message);if(countries.length){filter();render();}}
  }
  q('search').addEventListener('input',()=>{if(!countries.length)return;filter();loadCollection();});
  for(const [key,dir] of [['prev',-1],['next',1]])q(key).addEventListener('click',()=>{const i=filtered.findIndex(c=>c.country===state.country);choose('country',filtered[(i+dir+filtered.length)%filtered.length]?.country);});
  q('refresh').addEventListener('click',()=>start(true));
  q('export').addEventListener('click',()=>{if(current&&!pending)download('factbook-'+current.country+'-'+(current.edition_year??'registry')+'.json',JSON.stringify(current,null,2),'application/json');});
  q('csv').addEventListener('click',()=>{if(history.length&&!pending)download('factbook-'+state.country+'-history.csv',csv(history),'text/csv;charset=utf-8');});
  for(const key of ['country','category','edition','field','prev','next'])q(key).disabled=true;
  start();
}
