#!/usr/bin/env python3
"""Browser regression using synthetic public game records; no live game assets."""
import json, os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
P='__partials/widgets/bitmonreadout/'; W=ROOT/P
rows=[{'species_id':f'fixture-{i}', 'display_name':f'Fixture creature {i:02d}','classification':'Biological' if i%2==0 else 'Fantasy','types':['Fixture element'],'description':'SYNTHETIC TEST RECORD — not game canon','stats':{'hp':0,'max_hp':100,'attack':25,'private_key':'NEVER_EXPORT'},'abilities':[{'name':'Fixture ability','description':'Test only'}],'moves':[{'name':'Fixture move','power':12}],'evolutions':[{'species_id':'fixture-1','condition':'Fixture condition'},{'id':'absent'}] if i==0 else [],'variants':[{'id':'fixture-variant','name':'Fixture palette','species_id':f'fixture-{i}','sprite':'art/test.png'}],'sprite':'javascript:alert(1)','wallet':'NEVER_EXPORT','source':'Synthetic fixture','source_url':'javascript:alert(1)'} for i in range(65)]
rows.append({'id':'release-1','kind':'release','title':'Fixture release','version':'0.0-test','status':'Fixture status','description':'Test only'})
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1000},accept_downloads=True); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''rows=>{window.calls=[];window.fail=false;window.bad=false;window.slow=false;window.fetch=async u=>{calls.push(String(u));if(slow)await new Promise(r=>setTimeout(r,150));if(fail)return new Response('',{status:503});if(String(u).endsWith('widget-sources.json'))return new Response(JSON.stringify({feeds:{bitmonreadout:'/bitmon/api/hud-catalog.json'}}));return new Response(JSON.stringify({source:'SYNTHETIC TEST CATALOG',edition:'fixture',items:bad?[rows[0],rows[0]]:rows}));};}''',rows)
 # Sprite fixtures: actual browser image decode, no external network.
 page.route('**/art/test.png',lambda r:r.fulfill(status=200,content_type='image/png',body=__import__('base64').b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4xkAAAAASUVORK5CYII=')))
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);m.mountBitmon(document.querySelector('.zzx-bitmon'),new URL('https://example.invalid/__partials/widgets/bitmonreadout/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-bm='+k+']')
 def status(s):page.wait_for_function('(s)=>document.querySelector("[data-bm=status]").textContent.startsWith(s)',arg=s,timeout=5000)
 assert page.evaluate('calls.length')==0;q('load').click();status('Published catalog ready');assert q('name').inner_text()=='Fixture creature 00';assert '65 species records / 1 release records' in q('edition').inner_text();assert q('record').locator('option').count()==30;assert q('sprite').is_hidden()
 page.locator('.bm-direct summary').click();q('view').select_option(label='Statistics');assert '0' in q('fields').inner_text();assert 'NEVER_EXPORT' not in q('fields').inner_text();assert page.locator('progress').get_attribute('value')=='0'
 q('view').select_option(label='Abilities');assert 'Fixture ability' in q('fields').inner_text();q('view').select_option(label='Moves');assert 'Fixture move' in q('fields').inner_text();q('variant').select_option(label='Fixture palette');assert q('sprite').get_attribute('src')=='https://example.invalid/bitmon/api/art/test.png';q('sprite').wait_for(state='visible',timeout=5000);assert q('sprite').evaluate('e=>e.naturalWidth>0');q('view').select_option(label='Evolution / lineage');q('lineage').get_by_role('button',name='Fixture creature 01 · Fixture condition').click();assert q('name').inner_text()=='Fixture creature 01'
 dial=page.locator('[data-knob=record]');dial.focus();dial.press('ArrowRight');assert q('name').inner_text()=='Fixture creature 02';box=dial.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=5);page.mouse.up();assert q('name').inner_text()!='Fixture creature 02'
 q('more').click();assert q('name').inner_text()=='Fixture creature 30';q('back').click();assert q('name').inner_text()=='Fixture creature 00';q('search').fill('Fixture creature 64');assert q('name').inner_text()=='Fixture creature 64';q('classification').select_option(label='Fantasy');assert q('export').is_disabled();q('classification').select_option(label='All classes');assert q('name').inner_text()=='Fixture creature 64';assert page.evaluate('calls.length')==2
 page.evaluate('fail=true');q('load').click();status('Source unavailable');assert q('name').inner_text()=='Fixture creature 64';page.evaluate('fail=false;bad=true');q('load').click();status('Source unavailable');assert q('name').inner_text()=='Fixture creature 64';page.evaluate('bad=false')
 q('search').fill('Fixture release');assert q('name').inner_text()=='Fixture release';assert 'Fixture status' in q('fields').inner_text()
 page.evaluate('slow=true');q('load').click();q('source').select_option(label='Local JSON');page.wait_for_timeout(350);assert q('name').inner_text()=='No record selected';page.evaluate('slow=false')
 q('file').set_input_files({'name':'fixture.json','mimeType':'application/json','buffer':json.dumps(rows[:2]).encode()});status('Local archive ready');assert q('name').inner_text()=='Fixture creature 00';q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':json.dumps([rows[0],rows[0]]).encode()});status('Import rejected');assert q('name').inner_text()=='Fixture creature 00'
 # Download must contain only the normalized public projection; never private source fields.
 with page.expect_download() as d:q('export').click()
 exported=json.loads(pathlib.Path(d.value.path()).read_text());assert 'NEVER_EXPORT' not in json.dumps(exported);assert exported['items'][0]['stats']['hp']==0
 q('forget').click();status('Imported archive cleared');assert q('export').is_disabled();q('source').select_option(label='Published catalog');q('search').fill('');q('load').click();status('Published catalog ready');q('view').select_option(label='Identity');page.locator('.bm-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-bitmon').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 if os.getenv('BITMON_SCREENSHOT'):page.locator('.zzx-bitmon').screenshot(path=os.environ['BITMON_SCREENSHOT'])
 assert not errors,errors
 print('PASS: public catalog + release feed; species/variants; statistics and zero; abilities/moves; evolution links; keyboard/pointer; search/filter/paging; stale requests; failed import recovery; public-only export; responsive layout')
 b.close()
