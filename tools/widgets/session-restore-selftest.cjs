/* Event-driven DOM fixture: restoration and delayed controls, no network/browser. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..'),manifest=JSON.parse(fs.readFileSync(path.join(root,'__partials/widgets/manifest.json')));
class CustomEvent extends Event{constructor(type,init={}){super(type,init);this.detail=init.detail;}}
class Node extends EventTarget{
 constructor(tag,attrs={},type=''){super();this.tagName=tag.toUpperCase();this.attrs=new Map(Object.entries(attrs));this.type=type;this.value='';this.checked=false;this.disabled=false;this.min='';this.max='';this.open=false;this.options=[];this.style={values:{},setProperty(k,v){this.values[k]=v;},removeProperty(k){delete this.values[k];}};this.dataset={};this.children=[];this.controls=[];this.sections=[];}
 get attributes(){return [...this.attrs].map(([name,value])=>({name,value}));}
 getAttribute(k){return this.attrs.get(k)??null;}hasAttribute(k){return this.attrs.has(k);}
 matches(s){return s===this.tagName.toLowerCase()||s==='input'&&this.tagName==='INPUT';}
 closest(s){if(s==='.btc-slot[data-widget]')return this.slot;if(s==='[data-widget-root]')return this.root||this;if(s==='[data-widget-config-toolbar]')return null;return null;}
 querySelectorAll(s){return s==='details'?this.sections:this.controls;}
}
const slot=new Node('section');slot.dataset={widget:'cmatrix',widgetInit:'ready'};
const wrapper=new Node('div',{'data-widget-root':'cmatrix'});wrapper.dataset={zzxMounted:'1'};slot.children=[wrapper];wrapper.slot=slot;wrapper.root=wrapper;
const range=new Node('input',{'data-knob':'speed'},'range');range.value='1';range.min='0.1';range.max='2.5';range.root=wrapper;range.slot=slot;
const select=new Node('select',{'data-cm':'select'});select.options=[{value:'0',disabled:false},{value:'1',disabled:false}];select.value='0';select.root=wrapper;select.slot=slot;
const checkbox=new Node('input',{'data-option':'paused'},'checkbox');checkbox.root=wrapper;checkbox.slot=slot;
const section=new Node('details',{'data-widget-macro-menu':''});section.root=wrapper;section.slot=slot;
wrapper.controls=[range,select,checkbox];wrapper.sections=[section];
const document=new EventTarget();document.documentElement={};const rail=new Node('main');
document.querySelectorAll=s=>s==='[data-hud-root]'?[rail]:[slot];
let state={version:1,order:manifest.widgets.map(w=>w.id),visible:{},collapsed:{},macros:{},visualOnly:{},themes:{},theme:'default'};
const values=new Map(),frames=[];
const window=new EventTarget();Object.assign(window,{ZZX:{PREFIX:''},localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},requestAnimationFrame:f=>frames.push(f),setTimeout,clearTimeout,ZZXWidgetLayout:{state:()=>structuredClone(state),items:()=>manifest.widgets,restore:v=>state=structuredClone(v)},ZZXWidgetThemes:{load:async id=>{if(id==='255-unavailable')throw Error('Theme unavailable');return {};}}});
vm.runInNewContext(fs.readFileSync(path.join(root,'__partials/widgets/_shared/zzx-widget-config.js'),'utf8'),{window,document,TextEncoder,CustomEvent,Event,MutationObserver:class{observe(){}},console,URL,Option:class{}});
const api=window.ZZXWidgetConfig,flush=()=>{for(let i=0;frames.length&&i<20;i++)frames.shift()();};
let passed=0;async function check(name,fn){await fn();passed++;process.stdout.write('PASS '+name+'\n');}
(async()=>{
 const baseline=JSON.parse(api.exportConfig()),key=kind=>baseline.modules.cmatrix.controls.find(x=>x.kind===kind).key;
 let inputs=0,changes=0;range.addEventListener('input',()=>inputs++);range.addEventListener('change',()=>changes++);
 await check('import applies numeric settings through both native events',async()=>{const next=structuredClone(baseline);next.modules.cmatrix.controls.find(x=>x.kind==='range').value='1.5';await api.importConfig(next);assert.equal(range.value,'1.5');assert.equal(inputs,1);assert.equal(changes,1);});
 await check('unchanged import emits no redundant range events',async()=>{await api.importConfig(JSON.parse(api.exportConfig()));assert.equal(changes,1);});
 await check('import applies booleans without string coercion',async()=>{const next=JSON.parse(api.exportConfig());next.modules.cmatrix.controls.find(x=>x.kind==='checkbox').value=true;await api.importConfig(next);assert.equal(checkbox.checked,true);});
 await check('unavailable select option waits for its catalog',async()=>{const next=JSON.parse(api.exportConfig());next.modules.cmatrix.controls.find(x=>x.kind==='select').value='99';await api.importConfig(next);assert.equal(select.value,'0');assert.equal(JSON.parse(api.exportConfig()).modules.cmatrix.controls.find(x=>x.kind==='select').value,'99');select.options.push({value:'99',disabled:false});api.restoreMounted();flush();assert.equal(select.value,'99');});
 await check('late control restoration runs once',()=>{select.value='0';api.restoreMounted();flush();assert.equal(select.value,'0');});
 await check('import preserves settings for a widget that is not mounted',async()=>{const next=JSON.parse(api.exportConfig());next.modules['lava-rng']={controls:[{key:'input:data-knob=speed:0',kind:'range',value:'1.8'}],sections:{}};await api.importConfig(next);assert.equal(JSON.parse(api.exportConfig()).modules['lava-rng'].controls[0].value,'1.8');});
 await check('collapsed section can be reopened without stale replay',async()=>{const next=JSON.parse(api.exportConfig());Object.keys(next.modules.cmatrix.sections).forEach(k=>next.modules.cmatrix.sections[k]=false);await api.importConfig(next);section.open=true;api.restoreMounted();flush();assert.equal(section.open,true);});
 await check('invalid theme rejects before any layout/control mutation',async()=>{const next=JSON.parse(api.exportConfig()),before=JSON.stringify(state),old=range.value;next.layout.theme='255-unavailable';await assert.rejects(api.importConfig(next),/unavailable/);assert.equal(JSON.stringify(state),before);assert.equal(range.value,old);});
 await check('configuration adapters validate before apply',async()=>{let current={paused:false};const unregister=api.register('cmatrix',{capture:()=>current,validate:v=>{if(typeof v.paused!=='boolean')throw Error('Invalid pause');return structuredClone(v);},apply:v=>current=v});const next=JSON.parse(api.exportConfig());next.modules.cmatrix.custom={paused:true};await api.importConfig(next);assert.equal(current.paused,true);next.modules.cmatrix.custom={paused:'invalid'};await assert.rejects(api.importConfig(next),/pause/);assert.equal(current.paused,true);unregister();});
 await check('unregistering an adapter retains portable custom settings',()=>{assert.equal(JSON.parse(api.exportConfig()).modules.cmatrix.custom.paused,true);});
  await check('nonfinite numeric input is rejected before reaching a controller',async()=>{const next=JSON.parse(api.exportConfig()),old=range.value,before=changes;next.modules.cmatrix.controls.find(x=>x.kind==='range').value='Infinity';await assert.rejects(api.importConfig(next),/numeric/);assert.equal(range.value,old);assert.equal(changes,before);});
  await check('finite values outside current bounds never reach a controller',async()=>{const next=JSON.parse(api.exportConfig()),old=range.value,before=changes;next.modules.cmatrix.controls.find(x=>x.kind==='range').value='100';await api.importConfig(next);assert.equal(range.value,old);assert.equal(changes,before);});
 await check('unknown selector-like keys are treated as inert identifiers',async()=>{const next=JSON.parse(api.exportConfig());next.modules.cmatrix.controls.push({key:'body script[src="evil"]',kind:'range',value:'5'});await api.importConfig(next);assert.equal(wrapper.controls.length,3);});
 await check('per-widget and dashboard fonts restore independently',async()=>{const next=JSON.parse(api.exportConfig());next.fonts.dashboard={body:'serif'};next.fonts.widgets.cmatrix={title:'display'};await api.importConfig(next);assert.ok(rail.style.values['--zzx-user-font-body'].includes('Georgia'));assert.ok(slot.style.values['--zzx-user-font-title'].includes('AdultSwim'));});
  await check('a slow older import cannot override a newer preset',async()=>{const previous=window.ZZXWidgetThemes.load;let resolve;window.ZZXWidgetThemes.load=id=>id==='001-slow'?new Promise(r=>resolve=r):Promise.resolve({});const older=JSON.parse(api.exportConfig());older.layout.theme='001-slow';older.layout.collapsed.cmatrix=true;const task=api.importConfig(older);const newer=JSON.parse(api.exportConfig());newer.layout.collapsed.cmatrix=false;await api.importConfig(newer);resolve({});await assert.rejects(task,/Superseded/);assert.equal(state.collapsed.cmatrix,false);window.ZZXWidgetThemes.load=previous;});
 await check('storage failure still permits a current-session import',async()=>{window.localStorage.setItem=()=>{throw Error('Quota');};const result=await api.importConfig(JSON.parse(api.exportConfig()));assert.equal(result.storageOK,false);assert.equal(result.widgets,92);});
 process.stdout.write('Completed '+passed+' restoration checks\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
