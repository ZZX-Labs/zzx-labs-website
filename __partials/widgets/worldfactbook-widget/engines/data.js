export const COLLECTIONS = [{id:'registry',label:'Country registry'},{id:'electricity',label:'Electricity archive'},{id:'dossier',label:'Full archive dossier'}];
const iso = /^[A-Z]{2}$/;
const validYear = v => Number.isInteger(v) && v >= 1900 && v <= 2200;
const str = v => typeof v === 'string' ? v : '';
const numeric = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
export function registry(data) {
  if (!Array.isArray(data?.countries)) throw Error('Invalid country registry');
  const seen = new Set();
  return data.countries.filter(c => iso.test(c.country) && str(c.countryName) && !seen.has(c.country) && seen.add(c.country)).map(c=>({...c, timezones:Array.isArray(c.timezones)?c.timezones.filter(x=>typeof x==='string'):[]})).sort((a,b)=>a.countryName.localeCompare(b.countryName));
}
export function searchCountries(items, query) {
  const q = query.trim().toLocaleLowerCase();
  return items.filter(c => [c.country,c.countryName,c.officialName,c.numeric].some(s=>String(s??'').toLocaleLowerCase().includes(q)));
}
export function electricity(data) {
  if (!Array.isArray(data?.records)) throw Error('Invalid electricity archive');
  const groups = new Map();
  for (const row of data.records) {
    if (!iso.test(row.country) || !validYear(row.edition_year)) continue;
    const list = groups.get(row.country) || [];
    list.push(row); groups.set(row.country,list);
  }
  for (const rows of groups.values()) rows.sort((a,b)=>b.edition_year-a.edition_year);
  return {groups,meta:data};
}
export const REGISTRY_FIELDS = [{id:'countryName',label:'Registry name'},{id:'officialName',label:'Registry official name'},{id:'country',label:'ISO alpha-2'},{id:'numeric',label:'ISO numeric'},{id:'timezones',label:'Time zone identifiers'}];
const POWER_FIELDS = [{id:'electricity_consumption_kwh',label:'Electricity consumption',unit:'kWh'},{id:'electricity_generation_kwh',label:'Electricity generation',unit:'kWh'},{id:'installed_capacity_kw',label:'Installed generating capacity',unit:'kW'},{id:'generation_by_source_pct',label:'Reported generation mix',unit:'%'}];
export function powerFields(){return POWER_FIELDS;}
export function powerRecord(row, field) {
  if (!row) return null;
  const mix=field.id==='generation_by_source_pct';
  const value=mix ? Object.fromEntries(Object.entries(row[field.id]||{}).filter(([,v])=>numeric(v)!==null)) : numeric(row[field.id]);
  return {country:row.country,edition_year:row.edition_year,category:'Electricity',field:field.label,value:mix&&!Object.keys(value).length?null:value,unit:field.unit,
    observation_year:validYear(row.field_observation_years?.[field.id])?row.field_observation_years[field.id]:null,
    record_observation_year:validYear(row.observation_year)?row.observation_year:null,
    provenance:row.field_provenance?.[field.id]||null,quality:row.quality?.status||'Not specified',source:row.source||null,source_provider:row.source_provider||null,source_identifier:row.source_identifier||null,source_url:row.source_url||null};
}
export function dossierIndex(data){
  if(data?.schema!=='zzx-worldfactbook-hud-index-v1'||!Array.isArray(data.countries)) throw Error('Incompatible dossier index');
  return new Set(data.countries.filter(c=>typeof c==='string'&&iso.test(c)));
}
export function dossier(data,country){
  if(data?.schema!=='zzx-worldfactbook-hud-country-v1'||data.country!==country||!Array.isArray(data.records)) throw Error('Incompatible country dossier');
  const seen=new Set();
  return data.records.map(r=>{
    if(r.country!==country||!validYear(r.edition_year)||!str(r.category)||!str(r.field)||r.value===undefined) throw Error('Invalid dossier record');
    const key=JSON.stringify([r.edition_year,r.category,r.field]);if(seen.has(key))throw Error('Duplicate dossier field');seen.add(key);
    return {...r,observation_year:validYear(r.observation_year)?r.observation_year:null,quality:str(r.quality)||'Not specified'};
  }).sort((a,b)=>b.edition_year-a.edition_year);
}
export function fieldKey(r){return JSON.stringify([r.category,r.field]);}
export function dossierFields(records){return [...new Map(records.map(r=>[fieldKey(r),{id:fieldKey(r),label:r.category+' / '+r.field}])).values()].sort((a,b)=>a.label.localeCompare(b.label));}
export function editions(records){return [...new Set(records.map(r=>r.edition_year))].sort((a,b)=>b-a);}
export function display(value,unit=''){
  if(value===null||value===undefined)return 'Not reported';
  if(typeof value==='number')return new Intl.NumberFormat('en-US',{maximumSignificantDigits:12}).format(value)+(unit?' '+unit:'');
  if(Array.isArray(value))return value.length?value.map(v=>display(v)).join('\n'):'Not reported';
  if(typeof value==='object')return Object.entries(value).map(([k,v])=>k+': '+display(v,unit)).join('\n')||'Not reported';
  return String(value)+(unit?' '+unit:'');
}
export function safeSource(raw){try{const u=new URL(raw);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function csv(records){
  // Neutralize formulas when opened in spreadsheet applications.
  const cell=v=>{let s=v==null?'':typeof v==='object'?JSON.stringify(v):String(v);if(typeof v==='string'&&/^[\s\uFEFF]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const keys=['country','edition_year','observation_year','field','value','unit','quality','source_url'];return [keys.join(','),...records.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n');
}
