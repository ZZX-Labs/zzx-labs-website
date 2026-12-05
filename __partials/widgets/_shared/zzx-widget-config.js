/* ZZX Widget Config v2 — portable, validated UI preferences; schema v1 retained. */
(function () {
  'use strict';
  const W = window, D = document;
  if (W.ZZXWidgetConfig) return;
  const SCHEMA = 'zzx.widgets.config', VERSION = 1, MAX_BYTES = 2 * 1024 * 1024;
  const KEY = 'zzx.widgets.config.v1:' + String(W.ZZX?.PREFIX || D.documentElement.dataset.zzxPrefix || '').replace(/\/+$/, '');
  const SLOT = '.btc-slot[data-widget], [data-widget-slot]';
  const FONTS = Object.freeze({plex:'"IBMPlexMono",ui-monospace,monospace',system:'ui-monospace,"Courier New",monospace',serif:'Georgia,"Times New Roman",serif',display:'"AdultSwimFont",sans-serif'});
  const unsafe = new Set(['__proto__','prototype','constructor']);
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
  const idOK = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(id) && !unsafe.has(id);
  const themeOK = id => typeof id === 'string' && (id === 'default' || id === 'inherit' || /^\d{3}-[a-z0-9-]{1,120}$/.test(id));
  const clone = v => JSON.parse(JSON.stringify(v));
  const layoutDefault = () => ({version:1,order:[],visible:{'bitcoin-ticker':true,runtime:true},collapsed:{},macros:{},visualOnly:{},themes:{},theme:'default'});
  const empty = () => ({schema:SCHEMA,version:VERSION,layout:layoutDefault(),fonts:{dashboard:{},widgets:{}},modules:{}});
  const idOf = s => s?.getAttribute('data-widget') || s?.getAttribute('data-widget-slot');
  const slots = () => [...D.querySelectorAll('[data-hud-root]')].flatMap(r => [...r.children].filter(s => s.matches(SLOT) && idOK(idOf(s))));
  const rootOf = s => s && [...s.children].find(e => e.matches('[data-widget-root],.zzx-widget[data-widget-id]'));
  const ready = (s,r) => r && (s.dataset.widgetInit === 'ready' || r.dataset.zzxMounted === '1');
  const sensitiveModules = new Set(['randpassphrase-gen-widget','diceware-gen-widget','cyberchef-widget','bean','sprout','zira-ai','aipdabe','bittrackit']);
  const sensitive = /(?:password|passphrase|secret|private[-_ ]?key|mnemonic|seed[-_ ]?phrase|api[-_ ]?key|access[-_ ]?token|auth[-_ ]?token|credential|prompt|transcript|clipboard|wallet[-_ ]?address|(?:^|[:_\-])result(?:$|[:_\-]))/i;
  const privateSelector = '[data-widget-config-ignore],[data-widget-private],[data-widget-config-toolbar],[data-widget-chrome],[data-module-row]';
  const adapters = new Map(), toolbars = new Map(), widgetFontHosts = new Map(), fontPickers = new Set(), fontOwners = new WeakMap();
  let profile = empty(), applied = new WeakMap(), saving = null, queued = false, applying = 0, storageOK = true, revision = 0, dirty = false, importWarnings = null;

  function safeTree(value) {
    const seen = new WeakSet(); let nodes = 0, bytes = 0;
    function visit(v, depth) {
      if (++nodes > 200000 || depth > 16) throw Error('Configuration is too complex');
      if (v === null || typeof v === 'boolean') return;
      if (typeof v === 'string') { if (v.length > 32768 || (bytes += v.length) > MAX_BYTES) throw Error('Configuration value is too long'); return; }
      if (typeof v === 'number') { if (!Number.isFinite(v)) throw Error('Invalid configuration number'); return; }
      if (!object(v) && !Array.isArray(v)) throw Error('Invalid configuration value');
      if (seen.has(v)) throw Error('Repeated or cyclic configuration object'); seen.add(v);
      const keys = Object.keys(v); if (keys.length > 4096) throw Error('Too many configuration entries');
      for (const k of keys) { if (unsafe.has(k)) throw Error('Unsafe configuration property'); if ((bytes += k.length) > MAX_BYTES) throw Error('Configuration exceeds 2 MiB'); const desc = Object.getOwnPropertyDescriptor(v,k); if (!desc || !own(desc,'value')) throw Error('Configuration must contain plain data'); visit(desc.value,depth+1); }
    }
    visit(value,0);
  }
  function sizeCheck(value) { if (new TextEncoder().encode(value).length > MAX_BYTES) throw Error('Configuration exceeds 2 MiB'); }
  function portable(id,row) {
    if (sensitive.test(row.key)) return false;
    // Old automatic search/text capture could include private data. Only explicit, non-sensitive settings are portable.
    if (row.kind === 'search' || row.kind === 'setting') return !sensitiveModules.has(id) && row.key.startsWith('setting:');
    return true;
  }
  function validate(raw) {
    if (typeof raw === 'string') { sizeCheck(raw); raw = JSON.parse(raw); }
    safeTree(raw);
    if (!object(raw) || raw.schema !== SCHEMA || raw.version !== VERSION) throw Error('Unsupported widget configuration');
    sizeCheck(JSON.stringify(raw));
    const out = empty(), l = raw.layout;
    if (!object(l) || !Array.isArray(l.order) || l.order.length > 512 || l.order.some(id => !idOK(id)) || new Set(l.order).size !== l.order.length) throw Error('Invalid widget order');
    out.layout.order = [...l.order]; out.layout.theme = l.theme ?? 'default';
    if (!themeOK(out.layout.theme) || out.layout.theme === 'inherit') throw Error('Invalid dashboard theme');
    for (const k of ['visible','collapsed','macros','visualOnly','themes']) {
      const map = l[k] ?? {}; if (!object(map) || Object.keys(map).length > 512) throw Error('Invalid layout '+k);
      for (const [id,v] of Object.entries(map)) { if (!idOK(id) || (k === 'themes' ? !themeOK(v) : typeof v !== 'boolean')) throw Error('Invalid widget '+k); out.layout[k][id] = v; }
    }
    for (const id of ['bitcoin-ticker','runtime']) { out.layout.visible[id] = true; out.layout.collapsed[id] = false; }
    function fonts(v) { if (!object(v)) throw Error('Invalid font settings'); const f = {}; for (const [k,x] of Object.entries(v)) { if (!['body','title'].includes(k) || typeof x !== 'string' || !own(FONTS,x)) throw Error('Unknown font choice'); f[k]=x; } return f; }
    if (raw.fonts !== undefined) {
      if (!object(raw.fonts)) throw Error('Invalid fonts'); out.fonts.dashboard = fonts(raw.fonts.dashboard ?? {});
      const ws = raw.fonts.widgets ?? {}; if (!object(ws) || Object.keys(ws).length > 512) throw Error('Invalid widget fonts');
      for (const [id,v] of Object.entries(ws)) { if (!idOK(id)) throw Error('Invalid font widget'); out.fonts.widgets[id] = fonts(v); }
    }
    if (!object(raw.modules) || Object.keys(raw.modules).length > 512) throw Error('Invalid widget settings');
    for (const [id,s] of Object.entries(raw.modules)) {
      if (!idOK(id) || !object(s)) throw Error('Invalid widget settings'); const m = {controls:[],sections:{}};
      const rows = s.controls ?? []; if (!Array.isArray(rows) || rows.length > 512) throw Error('Too many widget controls'); const seen = new Set();
      for (const row of rows) {
        if (!object(row) || typeof row.key !== 'string' || !row.key || row.key.length > 512 || seen.has(row.key)) throw Error('Invalid control identity'); seen.add(row.key);
        if (!['select','range','number','color','checkbox','radio','search','setting'].includes(row.kind)) throw Error('Unsupported control type');
        const bool = ['checkbox','radio'].includes(row.kind); if (bool ? typeof row.value !== 'boolean' : typeof row.value !== 'string' || row.value.length > 8192) throw Error('Invalid control value');
        if (['range','number'].includes(row.kind) && !(row.kind === 'number' && row.value === '') && (!row.value.trim() || !Number.isFinite(Number(row.value)))) throw Error('Invalid numeric control value');
        if (row.kind === 'color' && !/^#[a-f0-9]{6}$/i.test(row.value)) throw Error('Invalid color control value');
        if (portable(id,row)) m.controls.push({key:row.key,kind:row.kind,value:row.value});
      }
      const sections = s.sections ?? {}; if (!object(sections) || Object.keys(sections).length > 512) throw Error('Invalid sections');
      for (const [key,v] of Object.entries(sections)) { if (!key || key.length > 512 || typeof v !== 'boolean') throw Error('Invalid section state'); m.sections[key]=v; }
      if (s.custom !== undefined) m.custom=clone(s.custom); out.modules[id]=m;
    }
    return out;
  }

  // Retain the v1 key format for existing controls. Explicit settings should use stable, non-secret identifiers.
  function identity(node) {
    const explicit = node.getAttribute('data-widget-setting'); if (explicit) return 'setting:'+explicit;
    const attrs = [...node.attributes].filter(a => a.name.startsWith('data-') && !/^data-(?:adjusting|widget-(?:ui|macro|setting)|zzx-mounted)/.test(a.name));
    const stable = attrs.sort((a,b)=>a.name.localeCompare(b.name)).map(a=>a.name+'='+a.value).join('|');
    return node.tagName.toLowerCase()+':'+(stable || node.getAttribute('name') || node.getAttribute('aria-label') || node.id || 'anonymous');
  }
  function entries(root,selector) { const counts=new Map(), map=new Map(); for(const node of root.querySelectorAll(selector)) { const base=identity(node), count=counts.get(base)||0; counts.set(base,count+1); map.set(base+':'+count,node); } return map; }
  function kind(node,id) {
    if (!node || node.closest(privateSelector) || node.readOnly || sensitive.test([node.name,node.id,node.getAttribute('aria-label'),node.getAttribute('data-widget-setting'),node.getAttribute('autocomplete')].filter(Boolean).join(':'))) return null;
    if (node.matches('input[type=password],input[type=file],input[type=hidden],input[type=email],input[type=tel]')) return null;
    if (node.matches('select')) return 'select';
    if (node.matches('input') && ['range','number','color','checkbox','radio'].includes(node.type)) return node.type;
    if (node.hasAttribute('data-widget-setting') && !sensitiveModules.has(id)) {
      if (node.matches('input[type=search]')) return 'search';
      if (node.matches('input[type=text],input:not([type]),textarea')) return 'setting';
    }
    return null;
  }
  const controlMap = r => entries(r,'input,select,textarea');
  const moduleFor = id => profile.modules[id] ||= {controls:[],sections:{}};
  const doneFor = root => { let m=applied.get(root); if (!m) applied.set(root,m=new Map()); return m; };
  function report(id,error) { const detail={id,message:String(error?.message||error)};if(importWarnings)importWarnings.push(detail);try { W.dispatchEvent(new CustomEvent('zzx:widget-config-error',{detail})); } catch (_) {} }
  function syncResult(value) { if (value && typeof value.then === 'function') { Promise.resolve(value).catch(()=>{}); throw Error('Configuration adapters must be synchronous'); } return value; }
  function captureModule(id,root,previous) {
    const controls = new Map((previous?.controls||[]).map(row=>[row.key,row])); const sections={...previous?.sections}; const done=doneFor(root);
    for (const [key,node] of controlMap(root)) {
      const type=kind(node,id); if (!type || !portable(id,{key,kind:type})) { controls.delete(key); continue; }
      if (controls.has(key) && done.get(key)!==node) continue;
      const value=['checkbox','radio'].includes(type)?node.checked:node.value;
      if (typeof value==='string' && value.length>8192) continue;
      controls.set(key,{key,kind:type,value});
    }
    for (const [key,node] of entries(root,'details')) if (!node.closest(privateSelector) && (!own(sections,key) || done.get('@section:'+key)===node)) sections[key]=node.open;
    const out={controls:[...controls.values()],sections}; const adapter=adapters.get(id);
    if (previous?.custom!==undefined) out.custom=clone(previous.custom);
    if (adapter && (out.custom===undefined || done.get('@custom')===adapter)) {
      try { const value=syncResult(adapter.capture()); if(value!==undefined){safeTree(value);out.custom=clone(value);} } catch(e){report(id,e);}
    }
    return out;
  }
  function capture() {
    const out=clone(profile); out.layout=W.ZZXWidgetLayout?.state()||out.layout;
    for(const item of W.ZZXWidgetLayout?.items()||[]) if(idOK(item.id)) out.modules[item.id] ||= {controls:[],sections:{}};
    const seen=new Set(); for(const slot of slots()){const id=idOf(slot),root=rootOf(slot);if(!seen.has(id)&&ready(slot,root)){seen.add(id);out.modules[id]=captureModule(id,root,out.modules[id]);}}
    return validate(out);
  }
  function persist() { try{W.localStorage.setItem(KEY,JSON.stringify(profile));storageOK=true;dirty=false;}catch(_){storageOK=false;dirty=true;} }
  function flush() { W.clearTimeout(saving); saving=null; if(applying)return false;try{profile=capture();persist();return true;}catch(e){report(null,e);return false;} }
  function remember() { if(applying)return;dirty=true;W.clearTimeout(saving);saving=W.setTimeout(flush,250); }

  // Apply font bridges on mounted roots, not on the slot/rail tokens owned by ZZXWidgetThemes.
  const bodyTokens=['--zzx-theme-font-mono','--zzx-theme-font-body','--zzx-font-mono','--font-mono','--font-body'];
  const titleTokens=['--zzx-theme-font-display','--zzx-theme-font-title','--zzx-font-display','--zzx-font-title','--font-display'];
  function ownFonts(target,wanted) {
    let map=fontOwners.get(target);if(!map)fontOwners.set(target,map=new Map());
    for(const [key,row] of map){if(wanted.has(key))continue;if(target.style.getPropertyValue(key)===row.last && target.style.getPropertyPriority(key)===''){if(row.before)target.style.setProperty(key,row.before,row.priority);else target.style.removeProperty(key);}map.delete(key);}
    for(const [key,value] of wanted){const current=target.style.getPropertyValue(key),priority=target.style.getPropertyPriority(key);let row=map.get(key);if(!row||current!==row.last||priority){row={before:current,priority,last:value};map.set(key,row);}if(current!==value||priority)target.style.setProperty(key,value);row.last=value;}
  }
  function syncPickers(){for(const p of fontPickers){if(!p.select.isConnected){fontPickers.delete(p);continue;}const value=(p.widgetId?profile.fonts.widgets[p.widgetId]:profile.fonts.dashboard)?.[p.field]||'';if(p.select.value!==value)p.select.value=value;}}
  function applyFonts(){
    const dash=profile.fonts.dashboard;
    const tokens=f=>new Map([['body','--zzx-user-font-body'],['title','--zzx-user-font-title']].filter(([k])=>f?.[k]).map(([k,t])=>[t,FONTS[f[k]]]));
    for(const rail of D.querySelectorAll('[data-hud-root]'))ownFonts(rail,tokens(dash));
    for(const slot of slots()){const f=profile.fonts.widgets[idOf(slot)]||{};ownFonts(slot,tokens(f));const root=rootOf(slot);if(!root)continue;const wanted=new Map();for(const [field,keys] of [['body',bodyTokens],['title',titleTokens]]){const preset=f[field]||dash[field];if(preset)for(const key of keys)wanted.set(key,FONTS[preset]);}ownFonts(root,wanted);}
    syncPickers();
  }
  function allowedValue(node,row){
    if(node.disabled)return false;
    if(row.kind==='select')return [...node.options].some(o=>o.value===row.value&&!o.disabled&&!o.closest('optgroup[disabled]'));
    if(['range','number'].includes(row.kind)&&!(row.kind==='number'&&row.value==='')){const n=Number(row.value);return Number.isFinite(n)&&!(node.min!==''&&n<Number(node.min))&&!(node.max!==''&&n>Number(node.max));}
    return true;
  }
  function applyModule(slot){
    const id=idOf(slot),root=rootOf(slot),settings=profile.modules[id];if(!ready(slot,root)||!settings)return;
    const done=doneFor(root);applying++;
    try{
      // Two passes allow a later selection to create an earlier dependent control.
      for(let pass=0;pass<2;pass++){let map=controlMap(root);for(const row of settings.controls){const node=map.get(row.key);if(!node||done.get(row.key)===node||kind(node,id)!==row.kind||!allowedValue(node,row))continue;
        const bool=['checkbox','radio'].includes(row.kind),before=bool?node.checked:node.value;
        if(bool)node.checked=row.value;else node.value=row.value;
        // Do not dispatch redundant input/change for unchanged settings.
        done.set(row.key,node);if(before!==(bool?node.checked:node.value)){node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}));map=controlMap(root);}
      }}
      for(const [key,node] of entries(root,'details'))if(!node.closest(privateSelector)&&own(settings.sections,key)&&done.get('@section:'+key)!==node){done.set('@section:'+key,node);if(node.open!==settings.sections[key])node.open=settings.sections[key];}
      const adapter=adapters.get(id);if(adapter&&settings.custom!==undefined&&done.get('@custom')!==adapter&&done.get('@custom-failed')!==adapter){try{const value=syncResult(adapter.validate(clone(settings.custom)));syncResult(adapter.apply(value));done.set('@custom',adapter);}catch(e){done.set('@custom-failed',adapter);report(id,e);}}
    }catch(e){report(id,e);}finally{applying--;}
  }
  function restoreMounted(){
    queued=false;
    for(const s of slots()){
      const tray=s.querySelector(':scope > [data-widget-chrome] [data-widget-tools] .zzx-module__tray');
      if(tray&&!widgetFontHosts.has(tray)){const host=D.createElement('div');host.dataset.widgetConfigToolbar='';host.className='zzx-module__tray';tray.append(host);const cleanup=fontControls(host,idOf(s));widgetFontHosts.set(tray,()=>{cleanup();host.remove();widgetFontHosts.delete(tray);});}
    }
    for(const [tray,cleanup] of widgetFontHosts)if(!tray.isConnected)cleanup();
    applyFonts();for(const s of slots())applyModule(s);for(const [host,t] of toolbars)if(!host.isConnected)t.dispose();
  }
  function scheduleRestore(){if(!queued){queued=true;W.requestAnimationFrame(restoreMounted);}}
  async function importConfig(raw){
    const token=++revision,next=validate(raw);
    if(!W.ZZXWidgetLayout?.restore)throw Error('Widget layout controller unavailable');
    const themes=new Set([next.layout.theme,...Object.values(next.layout.themes)].filter(x=>x!=='inherit'&&x!=='default'));
    if(themes.size&&!W.ZZXWidgetThemes?.load)throw Error('Widget theme controller unavailable');
    const queue=[...themes];await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{while(queue.length){if(token!==revision)throw Error('Superseded by a newer configuration');await W.ZZXWidgetThemes.load(queue.shift());}}));
    if(token!==revision)throw Error('Superseded by a newer configuration');
    for(const [id,a] of adapters)if(next.modules[id]?.custom!==undefined)syncResult(a.validate(clone(next.modules[id].custom)));
    if(token!==revision)throw Error('Superseded by a newer configuration');
    const warnings=[];importWarnings=warnings;applying++;try{W.clearTimeout(saving);saving=null;profile=next;applied=new WeakMap();W.ZZXWidgetLayout.restore(next.layout);restoreMounted();persist();}finally{applying--;importWarnings=null;}
    // Deferred controls are retained for later mounting/option population, not counted as restored.
    const mounted=new Map();for(const s of slots()){const r=rootOf(s);if(ready(s,r)&&!mounted.has(idOf(s)))mounted.set(idOf(s),r);}
    let pendingControls=0;for(const [id,m] of Object.entries(profile.modules)){const r=mounted.get(id),map=r?controlMap(r):null,d=r?applied.get(r):null;for(const row of m.controls)if(!map?.has(row.key)||d?.get(row.key)!==map.get(row.key))pendingControls++;}
    const detail={storageOK,widgets:Object.keys(profile.modules).length,pendingControls,warnings};W.dispatchEvent(new CustomEvent('zzx:widget-config-loaded',{detail}));return detail;
  }
  function exportConfig(){const next=capture(),result=JSON.stringify({...next,exportedAt:new Date().toISOString()},null,2)+'\n';sizeCheck(result);profile=next;persist();return result;}
  function download(){const blob=new Blob([exportConfig()],{type:'application/json'}),url=URL.createObjectURL(blob),a=D.createElement('a');a.href=url;a.download='zzx-widgets.config.json';try{D.body.append(a);a.click();}finally{a.remove();W.setTimeout(()=>URL.revokeObjectURL(url),1000);}}
  function fontControls(host,widgetId=null){
    if(!host?.append||widgetId!==null&&!idOK(widgetId))return()=>{};
    const added=[];for(const [field,label] of [['body','Body font'],['title','Title font']]){const wrap=D.createElement('label'),select=D.createElement('select');wrap.dataset.widgetConfigToolbar='';wrap.textContent=label;select.setAttribute('aria-label',(widgetId||'Dashboard')+' '+label.toLowerCase());select.append(new Option('Follow theme',''));for(const name of Object.keys(FONTS))select.append(new Option({plex:'IBM Plex Mono',system:'System mono',serif:'Serif',display:'Adult Swim'}[name],name));select.value=(widgetId?profile.fonts.widgets[widgetId]:profile.fonts.dashboard)?.[field]||'';
      const change=()=>{const f=widgetId?(profile.fonts.widgets[widgetId]||={}):profile.fonts.dashboard;if(own(FONTS,select.value))f[field]=select.value;else delete f[field];applyFonts();remember();};select.addEventListener('change',change);const p={select,widgetId,field};fontPickers.add(p);wrap.append(select);host.append(wrap);added.push(()=>{select.removeEventListener('change',change);fontPickers.delete(p);wrap.remove();});}
    return()=>added.forEach(fn=>fn());
  }
  function mountToolbar(host){
    if(!host?.append)return()=>{};const old=toolbars.get(host);if(old?.area.parentNode===host)return old.dispose;old?.dispose();
    const area=D.createElement('details'),summary=D.createElement('summary'),tray=D.createElement('div'),status=D.createElement('span');area.dataset.widgetConfigToolbar='';area.className='zzx-config';summary.textContent='Session presets';tray.className='zzx-module__tray';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const save=D.createElement('button');save.type='button';save.textContent='Export .config.json';save.addEventListener('click',()=>{try{download();status.textContent='Configuration exported';}catch(e){status.textContent='Export failed: '+e.message;}});
    const label=D.createElement('label'),file=D.createElement('input');label.textContent='Import .config.json';file.type='file';file.accept='.config.json,application/json';let pick=0,disposed=false;
    file.addEventListener('change',async()=>{const selected=file.files?.[0],token=++pick;file.value='';if(!selected)return;const intent=++revision;try{if(selected.size>MAX_BYTES)throw Error('Configuration exceeds 2 MiB');status.textContent='Loading configuration…';const content=await selected.text();if(disposed||token!==pick||intent!==revision)return;const result=await importConfig(content);if(!disposed&&token===pick)status.textContent='Loaded '+result.widgets+' widget configurations'+(result.pendingControls?' · '+result.pendingControls+' deferred controls':'')+(result.warnings.length?' · '+result.warnings.length+' restore warnings':'')+(result.storageOK?'':' · active in this session; storage unavailable');}catch(e){if(!disposed&&token===pick)status.textContent='Configuration rejected: '+e.message;}});
    label.append(file);tray.append(save,label);const disposeFonts=fontControls(tray);tray.append(status);area.append(summary,tray);host.prepend(area);
    const row={area,dispose(){if(disposed)return;disposed=true;pick++;disposeFonts();area.remove();if(toolbars.get(host)===row)toolbars.delete(host);}};toolbars.set(host,row);return row.dispose;
  }
  function register(id,adapter){if(!idOK(id)||!adapter||!['capture','validate','apply'].every(k=>typeof adapter[k]==='function'))throw Error('Invalid configuration adapter');adapters.set(id,adapter);for(const s of slots())if(idOf(s)===id&&rootOf(s)){const d=doneFor(rootOf(s));d.delete('@custom');d.delete('@custom-failed');}scheduleRestore();return()=>{if(adapters.get(id)===adapter)adapters.delete(id);};}
  try{const saved=W.localStorage.getItem(KEY);if(saved)profile=validate(saved);}catch(_){storageOK=false;}
  W.ZZXWidgetConfig=Object.freeze({__version:2,version:VERSION,schema:SCHEMA,validate,capture,importConfig,exportConfig,download,mountToolbar,fontControls,register,restoreMounted:scheduleRestore,remember,key:KEY,status:()=>({storageOK,dirty})});
  // Keep the layout controller authoritative on startup and during cross-tab updates.
  function edit(e){
    if(applying)return;const node=e.target,slot=node.closest?.(SLOT),root=rootOf(slot),id=idOf(slot);if(!root||!root.contains(node)||!ready(slot,root)||!kind(node,id))return;
    const map=controlMap(root),m=moduleFor(id),changed=[];
    for(const [key,n] of map){if(n!==node&&!(node.type==='radio'&&node.name&&n.type==='radio'&&n.name===node.name&&n.form===node.form))continue;const type=kind(n,id);if(!type||!portable(id,{key,kind:type}))continue;const value=['checkbox','radio'].includes(type)?n.checked:n.value;if(typeof value==='string'&&value.length>8192)continue;const i=m.controls.findIndex(x=>x.key===key),row={key,kind:type,value};if(i<0)m.controls.push(row);else m.controls[i]=row;doneFor(root).set(key,n);changed.push(key);}
    for(const s of slots())if(idOf(s)===id&&rootOf(s)&&rootOf(s)!==root)for(const key of changed)doneFor(rootOf(s)).delete(key);
    if(changed.length){scheduleRestore();remember();}
  }
  for(const event of ['input','change'])D.addEventListener(event,edit);
  D.addEventListener('toggle',e=>{if(applying)return;const node=e.target,s=node.closest?.(SLOT),r=rootOf(s);if(!node.matches?.('details')||!r?.contains(node)||node.closest(privateSelector))return;for(const [key,n] of entries(r,'details'))if(n===node){moduleFor(idOf(s)).sections[key]=node.open;doneFor(r).set('@section:'+key,node);for(const other of slots())if(idOf(other)===idOf(s)&&rootOf(other)&&rootOf(other)!==r)doneFor(rootOf(other)).delete('@section:'+key);break;}scheduleRestore();remember();},true);
  W.addEventListener('zzx:widget-layout',remember);W.addEventListener('zzx:widget-theme',scheduleRestore);W.addEventListener('zzx:widget-status',scheduleRestore);for(const event of ['zzx:widgets:ready','zzx:partials-ready','zzx:partials:ready'])W.addEventListener(event,scheduleRestore);
  W.addEventListener('pagehide',()=>{if(dirty||saving!==null)flush();});
  W.addEventListener('storage',e=>{if(e.key!==KEY&&e.key!==null)return;try{if(e.storageArea&&e.storageArea!==W.localStorage)return;const next=e.key===KEY&&e.newValue?validate(e.newValue):empty();revision++;W.clearTimeout(saving);saving=null;dirty=false;profile=next;applied=new WeakMap();storageOK=true;scheduleRestore();}catch(err){report(null,err);}});
  const relevant='select,option,optgroup,input,textarea,details,[data-widget-root],'+SLOT;
  const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(relevant)||n.querySelector(relevant))))||[...toolbars.keys()].some(h=>!h.isConnected)||[...widgetFontHosts.keys()].some(h=>!h.isConnected))scheduleRestore();});
  observer.observe(D.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','data-zzx-mounted','data-widget-init']});scheduleRestore();
})();
