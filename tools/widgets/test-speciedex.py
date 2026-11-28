#!/usr/bin/env python3
"""Actual Chromium DOM/rotary integration; explicit synthetic data and fetch fixtures."""
import json, os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
P='__partials/widgets/speciedex-terminal/'; W=ROOT/P
# These are test records, not a published taxonomy dataset.
rows=[{'id':str(i),'scientificName':f'Fixture taxon {i:02d}','rank':'SPECIES' if i%2==0 else 'GENUS','commonNames':[f'Example {i}'],'classification':{'kingdom':'Fixture kingdom','genus':'Fixture genus'},'source':'SYNTHETIC TEST FIXTURE','fields':{'Observed value':0,'Unsafe markup':'<img src=x onerror=alert(1)>'},'source_url':'javascript:alert(1)'} for i in range(65)]
# Representative API shape only, not retrieved from GBIF.
remote=[{'key':100+i,'scientificName':f'Fixture online {i}','canonicalName':f'Fixture online {i}','rank':'SPECIES','taxonomicStatus':'ACCEPTED','kingdom':'Fixture kingdom','datasetKey':'fixture'} for i in range(31)]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1100,'height':1200});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''([rows,remote])=>{window.calls=[];window.fail=false;window.bad=false;window.slow=false;window.fetch=async (u,o)=>{const url=new URL(u);calls.push(url.href);if(slow)await new Promise(r=>setTimeout(r,180));if(fail)return new Response('',{status:503});if(url.pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({feeds:{'speciedex-terminal':'/speciedex/api/hud-catalog.json'}}));if(url.pathname.endsWith('hud-catalog.json'))return new Response(JSON.stringify({items:bad?[rows[0],rows[0]]:rows}));if(url.hostname==='api.gbif.org'){const off=Number(url.searchParams.get('offset'));return new Response(JSON.stringify({results:remote.slice(off,off+30),endOfRecords:off+30>=remote.length,count:remote.length}));}return new Response('',{status:404});};}''',[rows,remote])
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);m.mountSpeciedex(document.querySelector('.zzx-speciedex'),new URL('https://example.invalid/__partials/widgets/speciedex-terminal/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-sp='+k+']')
 def status(s):page.wait_for_function('(s)=>document.querySelector("[data-sp=status]").textContent.startsWith(s)',arg=s,timeout=5000)
 assert page.evaluate('calls.length')==0
 q('go').click();status('Local catalog ready');assert page.evaluate('calls.length')==2;assert q('taxon').locator('option').count()==30;assert q('name').inner_text()=='Fixture taxon 00';assert q('citation').is_hidden();assert 'Fixture kingdom' in q('lineage').inner_text()
 dial=page.locator('[data-knob=taxon]');dial.focus();dial.press('ArrowRight');assert q('name').inner_text()=='Fixture taxon 01';box=dial.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=5);page.mouse.up();assert q('name').inner_text()!='Fixture taxon 01'
 page.locator('.sp-direct summary').click();q('field').select_option(label='Observed value');assert q('value').inner_text()=='0';q('field').select_option(label='Unsafe markup');assert q('value').inner_text()==rows[0]['fields']['Unsafe markup'];assert q('value').locator('img').count()==0
 q('more').click();status('Local catalog ready');assert q('name').inner_text()=='Fixture taxon 30';q('back').click();status('Local catalog ready');assert q('name').inner_text()=='Fixture taxon 00';assert page.evaluate('calls.length')==2
 q('search').fill('Example 64');q('go').click();status('Local catalog ready');assert q('name').inner_text()=='Fixture taxon 64';q('rank').select_option(label='Genus');status('No matching taxa');assert q('export').is_disabled();q('rank').select_option(label='All ranks');status('Local catalog ready');
 page.evaluate('fail=true');q('refresh').click();status('Source unavailable');assert q('name').inner_text()=='Fixture taxon 64';page.evaluate('fail=false;bad=true');q('refresh').click();status('Source unavailable');assert q('name').inner_text()=='Fixture taxon 64';page.evaluate('bad=false');q('refresh').click();status('Local catalog ready')
 # Explicit online search, paging and rank query. No network on encoder changes.
 count=page.evaluate('calls.length');q('source').select_option(label='GBIF search (online)');q('rank').select_option(label='Species');assert page.evaluate('calls.length')==count;q('search').fill('Fixture online');q('go').click();status('GBIF search results');assert 'rank=SPECIES' in page.evaluate('calls.at(-1)');assert q('citation').get_attribute('href')=='https://www.gbif.org/species/100';q('more').click();status('GBIF search results');assert q('name').inner_text()=='Fixture online 30';assert q('more').is_disabled();q('back').click();status('GBIF search results');assert q('name').inner_text()=='Fixture online 0'
 # A late online response cannot repopulate a different source.
 page.evaluate('slow=true');q('refresh').click();q('source').select_option(label='Local JSON import');page.wait_for_timeout(250);assert q('name').inner_text()=='No taxon selected';page.evaluate('slow=false')
 # Local file handling, duplicate rejection, forget recovery.
 q('search').fill('');q('rank').select_option(label='All ranks');q('file').set_input_files({'name':'fixture.json','mimeType':'application/json','buffer':json.dumps(rows[:2]).encode()});status('Local catalog ready');assert q('name').inner_text()=='Fixture taxon 00';q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':json.dumps([rows[0],rows[0]]).encode()});status('Import rejected');assert q('name').inner_text()=='Fixture taxon 00';q('forget').click();status('Imported catalog cleared');assert q('export').is_disabled()
 q('source').select_option(label='Speciedex catalog');q('go').click();status('Local catalog ready');q('field').select_option(label='Scientific name');page.locator('.sp-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-speciedex').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 if os.getenv('SPECIEDEX_SCREENSHOT'):page.locator('.zzx-speciedex').screenshot(path=os.environ['SPECIEDEX_SCREENSHOT'])
 assert not errors,errors
 print('PASS: zero startup requests; catalog validation; paging; scientific/common-name search; rank filter; zero and markup handling; native pointer/keyboard; failed refresh; GBIF fixture; stale request cancellation; file import/recovery; responsive layout')
 b.close()
