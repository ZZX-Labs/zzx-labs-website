#!/usr/bin/env python3
"""Offline browser fixture: real Chromium modules, Worker, crypto where available.
Production path resolution tested separately by test-cyberchef-deployment.py.
"""
import pathlib, hashlib, os, shutil, re, posixpath
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
W=ROOT/'__partials/widgets/cyberchef-widget'; prefix='__partials/widgets/cyberchef-widget/'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 urls={}
 blob=lambda s:page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',s)
 fixture_source='export default {name:"Test page engine",operations:[{id:"echo",name:"Fixture echo",category:"Fixture",params:[{name:"Variant",type:"choice",values:["A","B"],default:"A"}]}],presets:[],run:async(b,id,a)=>new TextEncoder().encode(new TextDecoder().decode(b)+a[0])};'
 fixture=blob(fixture_source)
 def module(name):
  if name in urls:return urls[name]
  src=(ROOT/name).read_text()
  src=re.sub(r'((?:from\s*|import\(\s*)["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
  if name.endswith('/worker.js'):
   # Blob module workers cannot import sibling blob URLs in this harness.
   # Flatten exactly the worker dependencies, leaving its dispatch logic intact.
   files=[(W/'engines'/x).read_text() for x in ('sha3.js','local.js','registry.js','worker.js')]
   files[1]=files[1].replace('export default {','const local = {')
   src='\n'.join(re.sub(r'^import .*?;\s*$', '',t,flags=re.M).replace('export ','') for t in files)
   src=src.replace("await import(new URL('../../../../cyberchef/hud-engine.js',import.meta.url).href)", '({default:'+fixture_source.removeprefix('export default ').rstrip(';')+'})')
  if name.endswith('/controller.js'):src=src.replace("new URL('engines/worker.js',base)",repr(module(prefix+'engines/worker.js')));src=src.replace(",{type:'module'}", "")
  urls[name]=blob(src);return urls[name]
 sha=module(prefix+'engines/sha3.js');controller=module(prefix+'controller.js');loc=module(prefix+'engines/local.js');reg=module(prefix+'engines/registry.js')
 page.evaluate('''async u=>{const {mountChef}=await import(u);mountChef(document.querySelector('.zzx-chef'),new URL('https://example.invalid/__partials/widgets/cyberchef-widget/'));}''',controller)
 vectors=[]
 for data in (b'',b'abc',bytes(range(256)),b'a'*136,b'a'*137):
  for n in (224,256,384,512):vectors.append([list(data),n,False,n//8,getattr(hashlib,f'sha3_{n}')(data).hexdigest()])
  for n in (128,256):vectors.append([list(data),n,True,200,getattr(hashlib,f'shake_{n}')(data).hexdigest(200)])
 assert page.evaluate('''async ([u,vectors])=>{const {sha3}=await import(u);return vectors.every(([b,n,s,l,h])=>Array.from(sha3(Uint8Array.from(b),n,s,l),x=>x.toString(16).padStart(2,'0')).join('')===h)}''',[sha,vectors])
 # Local transforms and registry, including binary preservation and compressed roundtrip.
 counts=page.evaluate('''async ([l,r])=>{const m=await import(l),{validateEngine,execute}=await import(r),e=validateEngine(m.default);const run=(id,args=[],b=m.bytes('abc'))=>execute(e,[{id,args}],b);let n=0;const eq=async(id,args,expected,b)=>{if(m.text(await run(id,args,b))!==expected)throw Error(id);n++;};await eq('b64',[],'YWJj');await eq('unb64',[],'abc',m.bytes('YWJj'));await eq('hex',[],'616263');await eq('unhex',[],'abc',m.bytes('616263'));await eq('b64url',[],'-_8',Uint8Array.of(251,255));if(m.hex(await run('unb64url',[],m.bytes('-_8')))!=='fbff')throw Error('url64');n++;await eq('bin',[],'011000010110001001100011');await eq('unbin',[],'abc',m.bytes('011000010110001001100011'));await eq('url',[],'a%20b',m.bytes('a b'));await eq('unurl',[],'a b',m.bytes('a%20b'));await eq('upper',[],'ABC');await eq('lower',[],'abc',m.bytes('ABC'));await eq('reverse',[],'cba');await eq('trim',[],'abc',m.bytes(' abc '));await eq('replace',['b','X'],'aXc');await eq('rot',[13],'nop');await eq('json',[0],'{"a":1}',m.bytes('{ "a": 1 }'));await eq('sort',[],'a\\nb',m.bytes('b\\na'));await eq('unique',[],'a\\nb',m.bytes('a\\nb\\na'));await eq('xor',['00'],'abc');await eq('revbytes',[],'cba');if(m.hex(await run('not',[],Uint8Array.of(0,255)))!=='ff00')throw Error('not');n++;await eq('crc32',[],'352441c2');const z=await run('gzip');await eq('gunzip',[],'abc',z);n++;if(e.operations.length!==30)throw Error('operation count '+e.operations.length);let rejected=false;try{await run('sha3',['128']);}catch{rejected=true;}if(!rejected)throw Error('validation');return {n,crypto:!!crypto.subtle};}''',[loc,reg]);print(counts)
 q=lambda k:page.locator('[data-cc='+k+']')
 def done():
  try:page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')",timeout=5000)
  except Exception:print("STATUS",q("status").inner_text());raise
 q('input').fill('abc');q('operation').select_option('1');dial=page.locator('[data-knob=macro]');dial.focus();dial.press('ArrowRight');assert '384' in q('selected').inner_text();q('run').click();done();assert q('output').input_value()==hashlib.sha3_384(b'abc').hexdigest()
 q('category').select_option('1');q('operation').select_option('0');q('add').click();q('operation').select_option('1');q('add').click();q('run').click();done();assert q('output').input_value()=='abc'
 page.locator('.zzx-chef summary').click();q('export').click();recipe=q('recipe').input_value();assert 'unb64' in recipe;q('clearRecipe').click();q('recipe').fill(recipe);q('import').click();assert q('run').inner_text()=='Bake 2 steps';q('run').click();done();assert q('output').input_value()=='abc';page.locator('.zzx-chef summary').click()
 q('clear').click();dial=page.locator('[data-knob=recipe]');dial.focus();dial.press('ArrowRight');assert q('run').inner_text()=='Bake 1 steps';dial.press('Home');assert q('run').inner_text()=='Bake';assert not q('input').input_value() and not q('output').input_value();q('pageEngine').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent==='Page engine ready'");q('input').fill('abc');q('run').click();done();assert q('output').input_value()=='abcA';q('localEngine').click()
 for w in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',w);assert page.locator('.zzx-chef').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),w
 q('operation').select_option('1');q('input').fill('abc');q('run').click();done()
 # Drag rotary via actual pointer events, verify committed digest changes.
 dial=page.locator('[data-knob=macro]');box=dial.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-25,steps=5);page.mouse.up();assert '384' in q('selected').inner_text();q('run').click();done();assert q('output').input_value()==hashlib.sha3_384(b'abc').hexdigest();dial.press('ArrowLeft');q('run').click();done()
 if os.getenv('CHEF_SCREENSHOT'):page.locator('.zzx-chef').screenshot(path=os.environ['CHEF_SCREENSHOT'])
 assert not errors,errors
 print('PASS: 30 SHA3/SHAKE vectors, 25 local transform checks, actual Worker execution, macro keyboard, recipe chain, bridge fixture, clear, responsive layout. Secure-origin SHA2/HMAC not tested here.')
 b.close()
