/* Lazy, validated JSON design tokens. Theme content never becomes HTML or executable CSS. */
(()=>{
 'use strict';const W=window,D=document;if(W.ZZXWidgetThemes)return;
 const base=new URL('../themes/',D.currentScript.src),cache=new Map(),pending=new Map(),revisions=new WeakMap();
 const colors=['accent','accent-alt','bg','bg-deep','bg-soft','text','muted','dim','error','border','border-soft','border-strong','up','down'];
 const defaults={accent:'#c0d674','accent-alt':'#e6a42b',bg:'#171717','bg-deep':'#080808','bg-soft':'#222222',text:'#e5e7de',muted:'#b7bf9a',dim:'#999999',error:'#d67474',border:'#414141','border-soft':'#303030','border-strong':'#414141',up:'#74c69d',down:'#e08080','font-mono':'"IBMPlexMono",ui-monospace,monospace','font-display':'"AdultSwimFont",sans-serif',radius:'10px',padding:'.7rem',gap:'.6rem','control-height':'34px',columns:2,density:'comfortable'};
 const fonts={plex:'"IBMPlexMono",ui-monospace,monospace',system:'ui-monospace,"Courier New",monospace',serif:'Georgia,"Times New Roman",serif',display:'"AdultSwimFont",sans-serif'};
 const aliases={'font-title':'font-display',pad:'padding','line-2':'border-soft',surf:'bg-soft','c-title':'accent-alt','c-price':'accent','c-flow':'accent-alt','c-label':'muted','c-muted':'dim','c-up':'up','c-down':'down','surf-1':'bg','surf-2':'bg-deep',line:'border',r:'radius','r-sm':'radius',green:'accent',ochre:'accent-alt'};
 const managed=[...Object.keys(defaults).filter(k=>!['columns','density'].includes(k)),...Object.keys(aliases)];let catalogPromise,resizePending=false;
 function resized(){if(resizePending)return;resizePending=true;requestAnimationFrame(()=>{resizePending=false;W.dispatchEvent(new Event('resize'));});}
 async function json(url){const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);try{const r=await fetch(url,{signal:c.signal,credentials:'same-origin',cache:'no-cache'});if(!r.ok)throw Error('Theme HTTP '+r.status);const text=await r.text();if(text.length>262144)throw Error('Theme file too large');return JSON.parse(text);}finally{clearTimeout(timer);}}
 function catalog(){if(!catalogPromise)catalogPromise=json(new URL('manifest.json',base)).then(data=>{if(!Array.isArray(data.themes)||data.themes.length!==256)throw Error('Expected 256 theme catalog entries');const ids=new Set();return data.themes.map(x=>{if(!x||!/^\d{3}-[a-z0-9-]+$/.test(x.id)||x.file!==x.id+'.theme.json'||ids.has(x.id))throw Error('Invalid theme catalog');ids.add(x.id);return Object.freeze({id:x.id,name:String(x.name).slice(0,120),file:x.file});});}).catch(e=>{catalogPromise=null;throw e;});return catalogPromise;}
 function validate(raw){
  if(!raw||raw.schema!==1||!raw.colors||typeof raw.colors!=='object')throw Error('Unsupported theme schema');const t={...defaults};
  for(const key of colors){const v=raw.colors[key];if(v===undefined)continue;if(typeof v!=='string'||!/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(v))throw Error('Invalid color: '+key);t[key]=v;}
  for(const [key,dest] of [['body','font-mono'],['title','font-display']]){const v=raw.fonts?.[key];if(v===undefined)continue;if(!Object.hasOwn(fonts,v))throw Error('Invalid font');t[dest]=fonts[v];}
  for(const [key,min,max,unit] of [['radius',0,24,'px'],['padding',.35,1.5,'rem'],['gap',.25,1.5,'rem'],['control-height',30,48,'px']]){const v=raw.style?.[key];if(v===undefined)continue;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid style: '+key);t[key]=v+unit;}
  if(raw.layout?.columns!==undefined){if(![1,2,3].includes(raw.layout.columns))throw Error('Invalid columns');t.columns=raw.layout.columns;}
  if(raw.layout?.density!==undefined){if(!['compact','comfortable'].includes(raw.layout.density))throw Error('Invalid density');t.density=raw.layout.density;}return Object.freeze(t);
 }
 async function load(id='default'){if(id==='default')return defaults;if(cache.has(id))return cache.get(id);if(pending.has(id))return pending.get(id);const task=(async()=>{const row=(await catalog()).find(x=>x.id===id);if(!row)throw Error('Unknown theme');const theme=validate(await json(new URL(row.file,base)));cache.set(id,theme);return theme;})().finally(()=>pending.delete(id));pending.set(id,task);return task;}
 function clear(target){for(const key of managed)target.style.removeProperty('--zzx-'+key);for(const key of ['--zzx-columns','--zzx-detail-columns','--zzx-theme-font-body','--zzx-theme-font-title'])target.style.removeProperty(key);target.removeAttribute('data-widget-theme');target.removeAttribute('data-widget-density');}
 async function apply(target,id='default'){
  if(!target)return false;const revision=(revisions.get(target)||0)+1;revisions.set(target,revision);const theme=id==='inherit'?null:await load(id);if(revisions.get(target)!==revision||!target.isConnected)return false;
  if(!theme)clear(target);else{for(const [key,value] of Object.entries(theme))if(!['columns','density'].includes(key))target.style.setProperty('--zzx-'+key,value);for(const [alias,key] of Object.entries(aliases))target.style.setProperty('--zzx-'+alias,theme[key]);target.style.setProperty('--zzx-detail-columns',theme.columns);if(target.matches('[data-hud-root]'))target.style.setProperty('--zzx-columns',theme.columns);target.dataset.widgetTheme=id;target.dataset.widgetDensity=theme.density;}
  if(theme){target.style.setProperty('--zzx-theme-font-body',theme['font-mono']);target.style.setProperty('--zzx-theme-font-title',theme['font-display']);}
  W.dispatchEvent(new CustomEvent('zzx:widget-theme',{detail:{id,target}}));resized();return true;
 }
 async function select(select,id='default',inherit=false){const rows=await catalog();select.replaceChildren();const option=(value,name)=>{const o=D.createElement('option');o.value=value;o.textContent=name;select.append(o);};if(inherit)option('inherit','Follow dashboard');option('default','ZZX default');for(const row of rows)option(row.id,row.name);select.value=id;if(!select.value)select.value=inherit?'inherit':'default';}
 W.ZZXWidgetThemes=Object.freeze({catalog,load,apply,select,validate,defaults:Object.freeze(defaults)});
})();
