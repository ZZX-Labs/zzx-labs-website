/* ZZX Widget Layout v2 — persistent order and presentation, not a widget mounter. */
(() => {
  'use strict';
  const W=window,D=document;
  if(W.ZZXWidgetLayout){W.ZZXWidgetLayout.reconcile?.();return;}
  const prefix=String(W.ZZX?.PREFIX||D.documentElement.dataset.zzxPrefix||'').replace(/\/+$/,'');
  const KEY='zzx.widgets.layout.v1:'+prefix, OLD='zzx.widget.bitcoin-ticker.widget-visibility.v4';
  const SLOT='.btc-slot[data-widget], [data-widget-slot]', ROOT='[data-hud-root]';
  const protectedIds=new Set(['bitcoin-ticker','runtime']);
  const validId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,127}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
  const validTheme=(id,inherit=true)=>typeof id==='string'&&(id==='default'||(inherit&&id==='inherit')||/^\d{3}-[a-z0-9-]{1,120}$/.test(id));
  const clone=x=>JSON.parse(JSON.stringify(x));
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const idOf=e=>e?.getAttribute('data-widget')||e?.getAttribute('data-widget-slot');
  const attr=(e,k,v)=>{v=String(v);if(e.getAttribute(k)!==v)e.setAttribute(k,v);};
  const txt=(e,v)=>{if(e&&e.textContent!==String(v))e.textContent=String(v);};
  const hidden=(e,v)=>{if(e&&e.hidden!==v)e.hidden=v;};
  const listeners=new Set(), panels=new Map(), themed=new WeakMap(), chrome=new WeakMap(), ownedHidden=new WeakMap(), macroOwners=new WeakMap(), slotDisplay=new WeakMap();
  let registry=[],state=read(),queued=false,resizePending=false,statusTimer=null,drag=null,storageOK=true;
  function normalize(v){
    v=v&&typeof v==='object'&&!Array.isArray(v)?v:{};
    const map=k=>Object.fromEntries(Object.entries(v[k]&&typeof v[k]==='object'&&!Array.isArray(v[k])?v[k]:{}).filter(([id,value])=>validId(id)&&(k==='themes'?validTheme(value):typeof value==='boolean')));
    const visible=map('visible');for(const id of protectedIds)visible[id]=true;
    return {version:1,order:[...new Set((Array.isArray(v.order)?v.order:[]).filter(validId))],visible,collapsed:map('collapsed'),macros:map('macros'),visualOnly:map('visualOnly'),themes:map('themes'),theme:validTheme(v.theme,false)?v.theme:'default'};
  }
  function read(){try{const saved=W.localStorage.getItem(KEY);return saved?normalize(JSON.parse(saved)):normalize({visible:JSON.parse(W.localStorage.getItem(OLD)||'{}')});}catch(_){return normalize({});}}
  function save(){try{W.localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;}catch(_){storageOK=false;}}
  function rails(){return [...D.querySelectorAll(ROOT)];}
  function children(rail){return [...rail.children].filter(e=>e.matches(SLOT)&&validId(idOf(e)));}
  function slots(){return rails().flatMap(children);}
  function slot(id){return slots().find(e=>idOf(e)===id)||null;}
  function content(e){return [...e.children].find(x=>x.matches('[data-widget-root],.zzx-widget[data-widget-id]'))||null;}
  function items(){const rows=new Map(registry.map(x=>[x.id,x]));for(const e of slots()){const id=idOf(e);if(!rows.has(id))rows.set(id,{id,title:id,enabled:true});}return [...new Set([...state.order.filter(id=>rows.has(id)),...rows.keys()])].map(id=>({...rows.get(id)}));}
  const visible=id=>protectedIds.has(id)||state.visible[id]!==false, collapsed=id=>state.collapsed[id]===true;
  const enabled=(item,e)=>item?.enabled!==false&&e?.dataset.widgetEnabled!=='0';
  function runtimeState(id,e=slot(id)){
    if(!e)return {state:'unknown',slot:null,label:'Slot missing'};
    if(!visible(id)||!enabled(registry.find(x=>x.id===id),e))return {state:'off',slot:e,label:'Off'};
    const init=e.dataset.widgetInit;if(init==='error')return {state:'error',slot:e,label:e.dataset.widgetError||'Initialization failed'};
    if(init==='loading')return {state:'loading',slot:e,label:'Initializing'};
    const root=content(e),raw=String(e.dataset.status||root?.dataset.status||root?.querySelector('[data-status]')?.dataset.status||root?.querySelector('[data-widget-status]')?.dataset.widgetStatus||'').toLowerCase();
    const health=/^(ok|live|online|healthy|connected|success)$/.test(raw)?'on':/error|offline|failed|failure|unavailable|broken|disconnected/.test(raw)?'error':/stale|warn/.test(raw)?'stale':/loading|pending|refresh|connect|sync|starting|initializ/.test(raw)?'loading':'unknown';
    return {state:health,slot:e,label:raw||(init==='ready'?'Mounted; source status not reported':'Source status not reported')};
  }
  function emit(id){const detail={id,state:clone(state),storageOK};W.dispatchEvent(new CustomEvent('zzx:widget-layout',{detail}));for(const fn of [...listeners])try{fn({id,state:clone(state),storageOK});}catch(e){console.warn('[Widget layout]',e);}if(!resizePending){resizePending=true;W.requestAnimationFrame(()=>{resizePending=false;W.dispatchEvent(new Event('resize'));});}}
  function button(label,description,fn){const b=D.createElement('button');b.type='button';b.textContent=label;b.title=description;b.setAttribute('aria-label',description);if(fn)b.addEventListener('click',fn);return b;}
  function themeError(host,error){let e=host.querySelector('[data-theme-error]');if(!e){e=D.createElement('span');e.dataset.themeError='';e.setAttribute('role','status');host.append(e);}txt(e,'Theme unavailable: '+String(error?.message||error));}
  function clearThemeError(host){host?.querySelector('[data-theme-error]')?.remove();}
  function applyTheme(target,id){
    const api=W.ZZXWidgetThemes;if(!api)return;
    const previous=themed.get(target);if(previous?.id===id&&(previous.pending||previous.ok||Date.now()<previous.retryAt))return;
    const record={id,pending:true,ok:false,retryAt:0};themed.set(target,record);
    Promise.resolve().then(()=>api.apply(target,id)).then(ok=>{if(themed.get(target)!==record)return;record.pending=false;record.ok=ok===true;record.retryAt=Date.now()+5000;if(record.ok)clearThemeError(target.querySelector('[data-widget-tools]')||target);}).catch(error=>{if(themed.get(target)!==record)return;record.pending=false;record.retryAt=Date.now()+5000;if(target.isConnected)themeError(target.querySelector('[data-widget-tools]')||target,error);});
  }
  // Only release hidden flags that this controller actually set.
  function hideOwned(e,hide,owners=ownedHidden){if(hide){if(!owners.has(e)){owners.set(e,e.hidden);hidden(e,true);}}else if(owners.has(e)){if(e.hidden)hidden(e,owners.get(e));owners.delete(e);}}
  function showSlot(e,show){attr(e,'data-ticker-visible',show);hidden(e,!show);attr(e,'aria-hidden',!show);if(!show){if(!slotDisplay.has(e))slotDisplay.set(e,[e.style.getPropertyValue('display'),e.style.getPropertyPriority('display')]);if(e.style.getPropertyValue('display')!=='none'||e.style.getPropertyPriority('display')!=='important')e.style.setProperty('display','none','important');}else if(slotDisplay.has(e)){const [value,priority]=slotDisplay.get(e);if(e.style.display==='none'){if(value&&value!=='none')e.style.setProperty('display',value,priority);else e.style.removeProperty('display');}slotDisplay.delete(e);} }
  function makeThemePicker(select,host,getValue,setValue,inherit){let pending=null,ready=false,revision=0;
    const sync=()=>{if(ready&&select.value!==getValue())select.value=getValue();};
    const populate=()=>{if(ready){sync();return Promise.resolve(true);}if(pending)return pending;select.disabled=true;pending=Promise.resolve().then(()=>{if(!W.ZZXWidgetThemes)throw Error('Theme provider not ready');return W.ZZXWidgetThemes.select(select,getValue(),inherit);}).then(()=>{if(!select.isConnected)return false;ready=true;select.disabled=false;clearThemeError(host);sync();return true;}).catch(e=>{if(select.isConnected)themeError(host,e);return false;}).finally(()=>{pending=null;});return pending;};
    select.addEventListener('change',async()=>{const value=select.value,token=++revision,prior=getValue();if(!validTheme(value,inherit))return sync();try{if(value!=='inherit')await W.ZZXWidgetThemes.load(value);if(token!==revision||!select.isConnected||getValue()!==prior){sync();return;}clearThemeError(host);setValue(value);}catch(e){if(token===revision&&select.isConnected){themeError(host,e);sync();}}});return {populate,sync};
  }
  function visualControl(root){return root.querySelector('[data-zx="visualizer-only"], [data-widget-visual-toggle]');}
  const syncingVisual=new WeakSet();
  function syncVisual(e,root,id){const value=state.visualOnly[id]===true;attr(e,'data-widget-visual-only',value);const b=visualControl(root);if(!b||!own(state.visualOnly,id)||b.disabled)return;const pressed=b.getAttribute('aria-pressed');const current=pressed==='true'||pressed==='false'?pressed:(b.closest('[data-expanded-mounted="1"]')?'false':null);if(current!==null&&(current==='true')!==value){syncingVisual.add(b);try{b.click();}finally{syncingVisual.delete(b);}}}
  function decorate(e,item){
    const id=item.id,root=content(e);if(!root)return;
    let rec=chrome.get(e),bar=rec?.bar;
    if(!bar||bar.parentNode!==e){
      // Adopt the slot, never replace or move the mounted controller's root.
      e.classList.add('zzx-module');if(!e.style.flexDirection)e.style.flexDirection='column';
      bar=D.createElement('div');bar.className='zzx-module__bar';bar.dataset.widgetChrome='';
      const handle=button('Move','Drag '+(item.title||id)+'; arrow keys reorder');handle.className='zzx-module__drag';handle.dataset.widgetDrag=id;bindDrag(handle,id);
      const title=D.createElement('strong');title.className='zzx-module__title';
      const collapseButton=button('Collapse','Collapse '+id,()=>setCollapsed(id,!collapsed(id)));collapseButton.dataset.widgetCollapse=id;
      const tools=D.createElement('details');tools.dataset.widgetTools='';tools.className='zzx-module__tools';const summary=D.createElement('summary');summary.textContent='Controls';const tray=D.createElement('div');tray.className='zzx-module__tray';
      for(const [label,action] of [['First','first'],['Up','up'],['Down','down'],['End','last']])tray.append(button(label,label+' position: '+id,()=>move(id,action)));
      const macros=button('Hide macros','Show or hide macro knobs and faders',()=>{state.macros[id]=state.macros[id]===false;commit(id);});macros.dataset.widgetMacros=id;tray.append(macros);
      const label=D.createElement('label');label.textContent='Widget theme';const theme=D.createElement('select');theme.setAttribute('aria-label',id+' theme');theme.disabled=true;label.append(theme);tray.append(label);
      const picker=makeThemePicker(theme,tray,()=>state.themes[id]||'inherit',v=>{if(v==='inherit')delete state.themes[id];else state.themes[id]=v;commit(id);},true);
      tools.addEventListener('toggle',()=>{if(tools.open)void picker.populate();});
      tools.append(summary,tray);bar.append(handle,title,collapseButton,tools);e.insertBefore(bar,e.firstChild);rec={bar,title,collapseButton,tools,macros,picker,groups:new Set()};chrome.set(e,rec);
    }
    txt(rec.title,item.title||id);rec.picker.sync();
    if(!root.id){const base='zzx-widget-content-'+id;let candidate=base,i=1;while(D.getElementById(candidate))candidate=base+'-'+(++i);root.id=candidate;}
    const folded=collapsed(id);if(folded&&root.contains(D.activeElement))rec.collapseButton.focus({preventScroll:true});hideOwned(root,folded);attr(e,'data-widget-collapsed',folded);txt(rec.collapseButton,folded?'Expand':'Collapse');attr(rec.collapseButton,'aria-expanded',!folded);attr(rec.collapseButton,'aria-controls',root.id);attr(rec.collapseButton,'aria-label',(folded?'Expand ':'Collapse ')+(item.title||id));
    const groups=new Set(root.querySelectorAll('[data-macro-controls], [class$="-dials"], [class$="__dials"], [class$="-knobs"], [class$="__knobs"], [class$="-hardware"], [class$="__hardware"], .aa-volume'));
    for(const group of rec.groups)if(!groups.has(group))hideOwned(group,false,macroOwners);
    const macros=state.macros[id]!==false;for(const group of groups){attr(group,'data-widget-macro-group','');hideOwned(group,!macros,macroOwners);}rec.groups=groups;attr(e,'data-widget-macros',macros);hidden(rec.macros,!groups.size);txt(rec.macros,macros?'Hide macros':'Show macros');attr(rec.macros,'aria-pressed',macros);
    let error=bar.querySelector('[data-widget-init-error]');if(e.dataset.widgetInit==='error'){if(!error){error=D.createElement('div');error.dataset.widgetInitError='';error.className='zzx-module__error';const message=D.createElement('span');message.setAttribute('role','status');const retry=button('Retry','Retry initializing '+id,async()=>{retry.disabled=true;try{await W.ZZXWidgetsCore?.mountWidget(id);}catch(err){txt(message,String(err?.message||err));}finally{retry.disabled=false;}});error.append(message,retry);bar.append(error);}txt(error.firstElementChild,'Initialization failed: '+(e.dataset.widgetError||'Unknown error'));}else error?.remove();
    applyTheme(e,state.themes[id]||'inherit');syncVisual(e,root,id);
  }
  function reconcile(){
    queued=false;const ordered=items(),byId=new Map(ordered.map(x=>[x.id,x]));
    for(const rail of rails()){
      applyTheme(rail,state.theme);const current=children(rail),rank=new Map(ordered.map((x,i)=>[x.id,i]));const desired=current.slice().sort((a,b)=>rank.get(idOf(a))-rank.get(idOf(b)));
      // Keep non-slot siblings (HUD toolbar, handles, etc.) intact.
      for(let i=0;i<desired.length;i++)if(current[i]!==desired[i]){rail.insertBefore(desired[i],current[i]);current.splice(current.indexOf(desired[i]),1);current.splice(i,0,desired[i]);}
      for(const e of desired){const item=byId.get(idOf(e));if(!item)continue;showSlot(e,visible(item.id)&&enabled(item,e));decorate(e,item);}
    }
    for(const p of [...panels.values()]){if(!p.host.isConnected){p.dispose();continue;}syncPanel(p);}
  }
  function schedule(){if(queued)return;queued=true;queueMicrotask(reconcile);}
  function commit(id){save();reconcile();emit(id);}
  function known(id){return validId(id)&&items().some(x=>x.id===id);}
  function toggleEvent(id,value){W.dispatchEvent(new CustomEvent('zzx:ticker-widget-toggle',{detail:{id,visible:value}}));}
  function setVisible(id,value){if(!known(id))return false;value=protectedIds.has(id)||!!value;state.visible[id]=value;commit(id);toggleEvent(id,value);return !!slot(id);}
  function setCollapsed(id,value){if(!known(id))return false;state.collapsed[id]=!!value;commit(id);return !!slot(id);}
  function setVisualOnly(id,value){if(!known(id))return false;state.visualOnly[id]=!!value;commit(id);return !!slot(id);}
  function move(id,position,targetId){const order=items().map(x=>x.id),from=order.indexOf(id);if(from<0)return false;let to;if(targetId){const target=order.indexOf(targetId);if(target<0||target===from||!['before','after'].includes(position))return false;to=target-(from<target?1:0)+(position==='after'?1:0);}else if(typeof position==='number'&&Number.isFinite(position))to=Math.trunc(position);else if(own({first:1,last:1,up:1,down:1},position))to={first:0,last:order.length-1,up:from-1,down:from+1}[position];else return false;to=Math.max(0,Math.min(order.length-1,to));if(to===from)return true;order.splice(from,1);order.splice(to,0,id);state.order=order;const focused=D.activeElement;commit(id);if(focused?.isConnected&&D.activeElement!==focused)focused.focus?.({preventScroll:true});for(const p of panels.values())txt(p.live,(registry.find(x=>x.id===id)?.title||id)+' moved to position '+(to+1));return true;}
  function targetOf(node){const row=node?.closest?.('[data-module-row]'),e=row||node?.closest?.(SLOT);return e&&e.isConnected&&(row?Array.from(panels.values()).some(p=>p.list.contains(row)):e.closest(ROOT))?{e,id:row?row.dataset.moduleRow:idOf(e)}:null;}
  function clearDrag(){if(drag?.target)drag.target.removeAttribute('data-widget-drop');drag=null;}
  function setDrop(node,x,y){if(!drag)return;const target=targetOf(node);if(!target||target.id===drag.id||!validId(target.id)){if(drag.target)drag.target.removeAttribute('data-widget-drop');drag.target=null;drag.targetId=null;return;}if(drag.target!==target.e){drag.target?.removeAttribute('data-widget-drop');drag.target=target.e;attr(target.e,'data-widget-drop','true');}const rect=target.e.getBoundingClientRect();drag.targetId=target.id;drag.position=y>rect.top+rect.height/2?'after':'before';}
  function finishDrag(){const d=drag;clearDrag();if(d?.targetId)move(d.id,d.position,d.targetId);}
  function bindDrag(handle,id){handle.draggable=true;handle.style.touchAction='none';handle.addEventListener('keydown',e=>{const action={ArrowUp:'up',ArrowLeft:'up',ArrowDown:'down',ArrowRight:'down',Home:'first',End:'last'}[e.key];if(!action)return;e.preventDefault();move(id,action);handle.focus({preventScroll:true});});handle.addEventListener('dragstart',e=>{if(!e.dataTransfer)return;clearDrag();drag={id,kind:'mouse'};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);});handle.addEventListener('dragend',clearDrag);
    handle.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||e.button!==0||!e.isPrimary)return;clearDrag();drag={id,kind:'touch',pointer:e.pointerId,handle};try{handle.setPointerCapture(e.pointerId);}catch(_){};});
    handle.addEventListener('pointermove',e=>{if(drag?.handle!==handle||drag.pointer!==e.pointerId)return;const node=D.elementFromPoint(e.clientX,e.clientY);setDrop(node,e.clientX,e.clientY);const scroller=node?.closest('.zzx-module-list');if(scroller){const r=scroller.getBoundingClientRect();if(e.clientY<r.top+40)scroller.scrollBy(0,-24);else if(e.clientY>r.bottom-40)scroller.scrollBy(0,24);}else if(e.clientY<60)W.scrollBy(0,-24);else if(e.clientY>W.innerHeight-60)W.scrollBy(0,24);});
    handle.addEventListener('pointerup',e=>{if(drag?.handle===handle&&drag.pointer===e.pointerId)finishDrag();});for(const name of ['pointercancel','lostpointercapture'])handle.addEventListener(name,()=>{if(drag?.handle===handle)clearDrag();});}
  D.addEventListener('dragover',e=>{if(drag?.kind!=='mouse')return;setDrop(e.target,e.clientX,e.clientY);if(drag.targetId){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';}});
  D.addEventListener('drop',e=>{if(drag?.kind!=='mouse')return;setDrop(e.target,e.clientX,e.clientY);if(drag.targetId){e.preventDefault();finishDrag();}else clearDrag();});
  D.addEventListener('click',e=>{const b=e.target.closest?.('[data-zx="visualizer-only"], [data-widget-visual-toggle]');if(!b||syncingVisual.has(b))return;const s=b.closest(SLOT),id=idOf(s);if(!s?.closest(ROOT)||!known(id))return;const value=b.getAttribute('aria-pressed');if(value==='true'||value==='false'){state.visualOnly[id]=value==='true';save();attr(s,'data-widget-visual-only',state.visualOnly[id]);emit(id);}});
  function syncPanel(p){
    const ordered=items().filter(x=>!protectedIds.has(x.id)),search=p.search.value.trim().toLowerCase(),ids=new Set(ordered.map(x=>x.id)),byId=new Map(slots().map(e=>[idOf(e),e]));
    for(const [id,row] of p.rows)if(!ids.has(id)){row.remove();p.rows.delete(id);}
    for(const [index,item] of ordered.entries()){
      const id=item.id;let row=p.rows.get(id);if(!row){row=D.createElement('div');row.className='zzx-module-row';row.dataset.moduleRow=id;row.setAttribute('role','listitem');const handle=button('Move','Drag '+id+'; arrow keys reorder');handle.dataset.widgetDrag=id;bindDrag(handle,id);const name=D.createElement('span');name.className='zzx-module-row__name';const toggle=button('On','Toggle '+id,()=>setVisible(id,!visible(id)));toggle.dataset.moduleVisible=id;toggle.setAttribute('role','switch');const collapse=button('Collapse','Collapse '+id,()=>setCollapsed(id,!collapsed(id)));collapse.dataset.moduleCollapse=id;const health=D.createElement('span');health.dataset.moduleHealth=id;health.className='zzx-module-row__health';row.append(handle,name,health,toggle,collapse);for(const [label,action] of [['First','first'],['Up','up'],['Down','down'],['End','last']])row.append(button(label,label+': '+id,()=>move(id,action)));p.rows.set(id,row);}
      txt(row.querySelector('.zzx-module-row__name'),item.title||id);const e=byId.get(id),reported=runtimeState(id,e||null),health=row.querySelector('[data-module-health]');attr(health,'data-module-state',reported.state);attr(health,'title',reported.label);txt(health,reported.state==='on'?'Live':reported.state==='unknown'?'Unreported':reported.state);hidden(row,!String((item.title||id)+' '+id).toLowerCase().includes(search));const toggle=row.querySelector('[data-module-visible]'),on=visible(id)&&enabled(item,e);toggle.disabled=!enabled(item,e);txt(toggle,on?'On':'Off');attr(toggle,'aria-checked',on);const collapse=row.querySelector('[data-module-collapse]');txt(collapse,collapsed(id)?'Expand':'Collapse');attr(collapse,'aria-expanded',!collapsed(id));if(p.list.children[index]!==row)p.list.insertBefore(row,p.list.children[index]||null);
    }
    p.picker.sync();txt(p.count,ordered.filter(x=>visible(x.id)&&enabled(x,byId.get(x.id))).length+' / '+ordered.length+' modules on');
  }
  function mountPanel(host){if(!host||host.nodeType!==1)return false;const existing=panels.get(host);if(existing){syncPanel(existing);return existing.dispose;}
    host.replaceChildren();const toolbar=D.createElement('div');toolbar.className='zzx-module-manager__toolbar';const search=D.createElement('input');search.type='search';search.placeholder='Find a widget';search.setAttribute('aria-label','Find a widget');const count=D.createElement('span'),live=D.createElement('span');live.setAttribute('role','status');live.setAttribute('aria-live','polite');
    const all=(field,value)=>{const ids=items().filter(x=>!protectedIds.has(x.id)).map(x=>x.id);for(const id of ids)state[field][id]=value;commit();if(field==='visible')for(const id of ids)toggleEvent(id,value);};
    toolbar.append(search,button('All on','Show all module widgets',()=>all('visible',true)),button('All off','Hide all module widgets',()=>all('visible',false)),button('Collapse all','Collapse all module widgets',()=>all('collapsed',true)),button('Expand all','Expand all module widgets',()=>all('collapsed',false)),button('Reset order','Restore manifest order',()=>{state.order=[];commit();}),count);
    const label=D.createElement('label');label.textContent='Dashboard theme';const theme=D.createElement('select');theme.disabled=true;theme.setAttribute('aria-label','Dashboard theme');label.append(theme);toolbar.append(label);const picker=makeThemePicker(theme,toolbar,()=>state.theme,v=>{state.theme=v;commit();},false);const retry=button('Retry themes','Retry loading themes',()=>void populate());retry.hidden=true;toolbar.append(retry);async function populate(){hidden(retry,await picker.populate());}
    const list=D.createElement('div');list.className='zzx-module-list';list.setAttribute('role','list');const help=D.createElement('p');help.textContent='Drag Move before or after another widget. Arrow keys, Home and End reorder with the keyboard. First, Up, Down and End provide precise positioning. Controls contains widget theme and macro visibility.';
    host.append(toolbar,help,list,live);let configCleanup;const p={host,search,list,count,live,theme,picker,rows:new Map(),dispose:()=>{if(panels.get(host)!==p)return;panels.delete(host);search.removeEventListener('input',onSearch);if(typeof configCleanup==='function')configCleanup();}};const onSearch=()=>syncPanel(p);panels.set(host,p);search.addEventListener('input',onSearch);syncPanel(p);void populate();try{configCleanup=W.ZZXWidgetConfig?.mountToolbar(host);}catch(e){console.warn('[Widget layout config]',e);}return p.dispose;
  }
  function configure(manifest){if(!Array.isArray(manifest?.widgets))return false;const seen=new Set();registry=manifest.widgets.filter(x=>x&&validId(x.id)&&!seen.has(x.id)&&seen.add(x.id)).map(x=>({...x})).sort((a,b)=>(Number.isFinite(a.priority)?a.priority:9999)-(Number.isFinite(b.priority)?b.priority:9999));reconcile();return true;}
  function scheduleStatus(){if(statusTimer!==null)return;statusTimer=W.setTimeout(()=>{statusTimer=null;for(const p of panels.values())if(p.host.isConnected)syncPanel(p);},100);}
  const relevant=ROOT+', '+SLOT+', [data-widget-root], [data-macro-controls], [data-zx="visualizer-only"], [data-widget-visual-toggle]';
  const observer=new MutationObserver(records=>{for(const m of records){if(m.type==='attributes'){if(['data-widget-enabled','data-widget-init','data-widget-error','data-zzx-mounted'].includes(m.attributeName)){schedule();scheduleStatus();}else scheduleStatus();continue;}if(m.target.matches?.(SLOT)||m.target.matches?.('[data-widget-root]'))schedule();for(const n of [...m.addedNodes,...m.removedNodes])if(n.nodeType===1&&(n.matches(relevant)||n.querySelector(relevant))){schedule();break;}}if(drag?.target&&!drag.target.isConnected)clearDrag();if([...panels.keys()].some(h=>!h.isConnected))schedule();});
  observer.observe(D.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-status','data-widget-status','data-widget-init','data-widget-error','data-widget-enabled','data-zzx-mounted']});
  W.addEventListener('zzx:widget-status',()=>{schedule();scheduleStatus();});for(const name of ['zzx:partials-ready','zzx:partials:ready','zzx:widgets:ready'])W.addEventListener(name,schedule);
  W.addEventListener('storage',e=>{if(e.key!==KEY&&e.key!==null)return;try{if(e.storageArea&&e.storageArea!==W.localStorage)return;state=e.key===KEY&&e.newValue?normalize(JSON.parse(e.newValue)):read();storageOK=true;reconcile();emit();}catch(_){};});
  W.ZZXWidgetLayout=Object.freeze({__version:2,configure,reconcile,mountPanel,items,visible,collapsed,runtimeState,setVisible,setCollapsed,setVisualOnly,move,restore:raw=>{state=normalize(raw);commit();},state:()=>clone(state),subscribe:fn=>{if(typeof fn!=='function')return()=>{};listeners.add(fn);return()=>listeners.delete(fn);},key:KEY});schedule();
})();
