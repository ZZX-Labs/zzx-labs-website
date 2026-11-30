/* Offline contract checks for the shared preset codec and rotary input. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),shared=path.join(root,'__partials/widgets/_shared');
let passed=0;function check(name,fn){fn();passed++;process.stdout.write('PASS '+name+'\n');}
const document={documentElement:{},querySelectorAll:()=>[],addEventListener(){}};
const window={ZZX:{PREFIX:'/example'},localStorage:{getItem:()=>null,setItem(){}},requestAnimationFrame(){},addEventListener(){},clearTimeout(){},setTimeout(){},dispatchEvent(){},ZZXWidgetLayout:{state:()=>({version:1,order:[],theme:'default',visible:{},collapsed:{},macros:{},visualOnly:{},themes:{}}),items:()=>[]}};
const context=vm.createContext({window,document,TextEncoder,CustomEvent:class{},Event:class{},MutationObserver:class{observe(){}},console,URL});
vm.runInContext(fs.readFileSync(path.join(shared,'zzx-widget-config.js'),'utf8'),context);
const api=window.ZZXWidgetConfig;
function valid(){return {schema:'zzx.widgets.config',version:1,layout:{order:['bitcoin-ticker','cmatrix'],theme:'default',visible:{cmatrix:false},collapsed:{cmatrix:true},macros:{cmatrix:true},visualOnly:{cmatrix:true},themes:{}},fonts:{dashboard:{body:'serif'},widgets:{cmatrix:{title:'display'}}},modules:{cmatrix:{controls:[{key:'input:data-knob=speed:0',kind:'range',value:'1.5'}],sections:{'details:anonymous:0':true}}}};}
check('round trip keeps layout, fonts, controls and collapsible sections',()=>assert.equal(JSON.stringify(api.validate(JSON.stringify(valid()))),JSON.stringify(api.validate(valid()))));
check('ticker stays available',()=>assert.equal(api.validate(valid()).layout.visible['bitcoin-ticker'],true));
check('prototype pollution is rejected',()=>assert.throws(()=>api.validate('{"schema":"zzx.widgets.config","version":1,"__proto__":{}}'),/Unsafe/));
check('unknown schema version is rejected',()=>{const x=valid();x.version=2;assert.throws(()=>api.validate(x),/Unsupported/);});
check('duplicate widget order is rejected',()=>{const x=valid();x.layout.order.push('cmatrix');assert.throws(()=>api.validate(x),/order/);});
check('path traversal widget ID is rejected',()=>{const x=valid();x.modules['../bad']={};assert.throws(()=>api.validate(x),/settings/);});
check('arbitrary CSS font strings are rejected',()=>{const x=valid();x.fonts.dashboard.body='url(https://invalid.example)';assert.throws(()=>api.validate(x),/font/);});
check('arbitrary theme paths are rejected',()=>{const x=valid();x.layout.theme='../../evil.js';assert.throws(()=>api.validate(x),/theme/);});
check('checkbox values are strictly boolean',()=>{const x=valid();x.modules.cmatrix.controls[0]={key:'x',kind:'checkbox',value:'false'};assert.throws(()=>api.validate(x),/value/);});
check('duplicate control keys are rejected',()=>{const x=valid();x.modules.cmatrix.controls.push({...x.modules.cmatrix.controls[0]});assert.throws(()=>api.validate(x),/identity/);});
check('executable payloads are rejected',()=>{const x=valid();x.modules.cmatrix.custom=()=>{};assert.throws(()=>api.validate(x),/value/);});
check('deep payload is rejected',()=>{const x=valid();let n={};x.modules.cmatrix.custom=n;for(let i=0;i<20;i++)n=n.n={};assert.throws(()=>api.validate(x),/deep/);});
check('oversized preset is rejected',()=>assert.throws(()=>api.validate(' '.repeat(2*1024*1024+1)),/2 MiB/));
const manifest=JSON.parse(fs.readFileSync(path.join(root,'__partials/widgets/manifest.json')));
check('all 92 widget IDs are retained',()=>{assert.equal(manifest.widgets.length,92);assert.equal(new Set(manifest.widgets.map(w=>w.id)).size,92);for(const w of manifest.widgets)for(const name of ['widget.html','widget.css','widget.js'])assert.ok(fs.existsSync(path.join(root,'__partials/widgets',w.id,name)),w.id+'/'+name);});
const themeDocument={currentScript:{src:'https://example.org/__partials/widgets/_shared/zzx-widget-themes.js'}};
const themeWindow={};const themeContext=vm.createContext({window:themeWindow,document:themeDocument,URL,console});
vm.runInContext(fs.readFileSync(path.join(shared,'zzx-widget-themes.js'),'utf8'),themeContext);
check('all 256 real theme files validate',()=>{const dir=path.join(root,'__partials/widgets/themes'),catalog=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));assert.equal(catalog.themes.length,256);for(const row of catalog.themes){const raw=JSON.parse(fs.readFileSync(path.join(dir,row.file)));assert.ok(themeWindow.ZZXWidgetThemes.validate(raw)['font-mono']);}});
check('preset export includes all 92 module identities even before mount',()=>{window.ZZXWidgetLayout.items=()=>manifest.widgets;assert.equal(Object.keys(JSON.parse(api.exportConfig()).modules).length,92);});
(async()=>{
  const module=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(shared,'hardware.js'))).toString('base64'));
  class Input extends EventTarget{constructor(){super();this.min='0';this.max='10';this.step='1';this.value='5';this.dataset={};this.disabled=false;this.shell={style:{setProperty(){}}};}closest(){return this.shell;}focus(){}setAttribute(){}setPointerCapture(){}releasePointerCapture(){}}
  const input=new Input(),dispose=module.bindRotary(input);let changes=0;input.addEventListener('change',()=>changes++);
  function key(k){const e=new Event('keydown',{cancelable:true});Object.assign(e,{key:k});input.dispatchEvent(e);}
  check('Up and Right increment by one step',()=>{key('ArrowUp');key('ArrowRight');assert.equal(+input.value,7);});
  check('Down and Left decrement by one step',()=>{key('ArrowDown');key('ArrowLeft');assert.equal(+input.value,5);});
  check('Home and End clamp to bounds',()=>{key('Home');assert.equal(+input.value,0);key('End');key('ArrowUp');assert.equal(+input.value,10);});
  function pointer(type,x,y,extra={}){const e=new Event(type,{cancelable:true});Object.assign(e,{pointerId:1,button:0,clientX:x,clientY:y,...extra});input.dispatchEvent(e);}
  check('horizontal pointer motion does not alter the rotary',()=>{input.value='5';pointer('pointerdown',0,100);pointer('pointermove',50,100);assert.equal(+input.value,5);});
  check('upward pointer motion is responsive',()=>{pointer('pointermove',50,88);assert.ok(+input.value>5);pointer('pointerup',50,88);});
  check('Shift fine adjustment has no discontinuity',()=>{input.value='5';pointer('pointerdown',0,100);pointer('pointermove',0,94);const before=+input.value;pointer('pointermove',0,93,{shiftKey:true});assert.ok(Math.abs(+input.value-before)<=1);pointer('pointerup',0,93);});
  check('idempotent binding does not duplicate change events',()=>{const before=changes;module.bindRotary(input);key('ArrowDown');assert.equal(changes,before+1);});
  check('disposed controls stop handling input',()=>{dispose();const before=input.value;key('ArrowDown');assert.equal(input.value,before);});
  process.stdout.write('Completed '+passed+' checks\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
