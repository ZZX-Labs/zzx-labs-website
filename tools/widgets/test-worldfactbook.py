#!/usr/bin/env python3
"""Chromium integration fixture. Real local archives, intercepted fetch, native UI/DOM."""
import pathlib, json, re, posixpath, os, shutil, tempfile, importlib.util
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
P='__partials/widgets/worldfactbook-widget/'
W=ROOT/P
shared=ROOT/'__partials/widgets/global-power-grid/data'
registry=json.loads((shared/'countries.json').read_text()); power=json.loads((shared/'factbook-history.json').read_text())
assert registry['country_count']==len(registry['countries']); assert power['record_count']==len(power['records'])
# Explicitly synthetic schema fixture, never published with the widget.
fixture={'country':'US','edition_year':2020,'category':'Geography','field':'Test field','value':'<script>fixture</script>','quality':'Fixture only','source_url':'javascript:alert(1)','observation_year':2019}
spec=importlib.util.spec_from_file_location('builder',ROOT/'tools/widgets/build-factbook-hud.py'); builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
with tempfile.TemporaryDirectory() as d:
 out=pathlib.Path(d); assert builder.build([fixture],out)==(1,1); index=json.loads((out/'hud-index.json').read_text()); dossier=json.loads((out/'hud/US.json').read_text());
 try:builder.build([fixture,fixture],out);raise AssertionError('Duplicate accepted')
 except ValueError:pass
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1100}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''data=>{window.calls=[];window.failPower=false;window.failIndex=true;const store=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}});window.fetch=async u=>{let url=String(u);calls.push(url);if(url.endsWith('countries.json'))return new Response(JSON.stringify(data[0]));if(url.endsWith('factbook-history.json'))return failPower?new Response('',{status:503}):new Response(JSON.stringify(data[1]));if(url.endsWith('hud-index.json'))return failIndex?new Response('',{status:404}):new Response(JSON.stringify(data[2]));if(url.endsWith('/hud/US.json'))return new Response(JSON.stringify(data[3]));return new Response('',{status:404});};}''',[registry,power,index,dossier])
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 controller=module(P+'controller.js');data=module(P+'engines/data.js')
 page.evaluate('''async u=>{const m=await import(u);m.mountFactbook(document.querySelector('.zzx-factbook'),new URL('https://example.invalid/__partials/widgets/worldfactbook-widget/'));}''',controller)
 q=lambda k:page.locator('[data-wf='+k+']')
 def status(s):page.wait_for_function('(s)=>document.querySelector("[data-wf=status]").textContent.startsWith(s)',arg=s,timeout=5000)
 status('Local registry ready');assert q('name').inner_text()=='United States'; assert page.evaluate('calls.length')==1
 q('search').fill('Japan');assert q('name').inner_text()=='Japan';q('search').fill('zzzzzzz');status('No country');assert q('country').is_disabled();q('search').fill('United States');assert q('name').inner_text()=='United States'
 q('category').select_option('1');status('Local electricity archive ready');assert page.evaluate('calls.filter(x=>x.endsWith("factbook-history.json")).length')==1
 row=next(r for r in power['records'] if r['country']=='US' and r['edition_year']==max(x['edition_year'] for x in power['records'] if x['country']=='US'))
 assert str(row['edition_year']) in q('context').inner_text(); assert 'Field observation year: Not reported' in q('context').inner_text(); assert '3,889,000,000,000' in q('value').inner_text()
 dial=page.locator('[data-knob=field]');dial.focus();dial.press('ArrowRight');assert 'Electricity generation' in q('heading').inner_text();assert '2010' in q('context').inner_text()
 # Actual pointer interaction on the field knob; return to generation for refresh assertions.
 box=dial.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-25,steps=5);page.mouse.up();assert 'Installed generating capacity' in q('heading').inner_text();dial.press('ArrowLeft');assert 'Electricity generation' in q('heading').inner_text()
 # History is not silently filled, and original source is retained.
 assert q('history').locator('tr').count()==sum(r['country']=='US' for r in power['records']);assert q('citation').get_attribute('href').startswith('https://archive.org/')
 page.evaluate('failPower=true');q('refresh').click();status('Refresh failed');assert '4,120,000,000,000' in q('value').inner_text();page.evaluate('failPower=false');q('refresh').click();status('Local electricity archive ready')
 q('category').select_option('2');status('Archive unavailable');assert q('export').is_disabled();page.evaluate('failIndex=false');q('refresh').click();status('Local dossier ready');assert q('value').inner_text()==fixture['value'];assert q('citation').is_hidden();assert q('export').is_enabled()
 assert page.evaluate('''async u=>{const d=await import(u);return d.display(0,'kWh')==='0 kWh'&&d.display(null)==='Not reported'&&d.csv([{field:'=1+1'}]).includes("'=1+1")&&d.safeSource('javascript:alert(1)')===null;}''',data)
 q('category').select_option('1');status('Local electricity archive ready');
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-factbook').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 if os.getenv('FACTBOOK_SCREENSHOT'):page.locator('.zzx-factbook').screenshot(path=os.environ['FACTBOOK_SCREENSHOT'])
 assert not errors,errors
 print(f'PASS: {len(registry["countries"])} registry entries, {len(power["records"])} source electricity records, lazy loading, keyboard rotary, archive recovery, provenance, dossier fixture, narrow layout, CSV formula guard')
 b.close()
