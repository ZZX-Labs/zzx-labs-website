#!/usr/bin/env python3
"""Offline Chromium regression using explicitly synthetic advisory records."""
import json, os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/brahma/'; W=ROOT/P
items=[{'id':f'CIAD-2025-{i:04}','title':f'TEST FIXTURE {i}: Example product advisory','source':'Synthetic QA data (not CERT-In)', 'date':'2025-03-01','severity':'High' if i%2 else 'Medium','vendors':['Example vendor'],'products':['Example product'],'cves':['CVE-2099-1234'], 'summary':'Synthetic advisory only; no real vulnerability asserted.', 'remediation':'Example remediation text (fixture).','affected':['Example version 1'], 'timeline':[{'date':'2025-03-02','event':'Fixture update'}], 'body':'<script>throw Error("unsafe")</script>','cvss':{'score':0,'version':'3.1','source':'Synthetic fixture'},'url':'https://example.invalid/advisory/'+str(i)} for i in range(1,32)]
items[0]['date']='2026-02-01';items[1]['date']='2025-02-30';items[1]['severity']='';items[1]['cvss']=None;items[1]['url']='javascript:alert(1)';items[1]['remediation']='';items[2]['cves']=['CVE-2099-2345','CVE-2099-1234'];archive={'schema':1,'source':'Synthetic QA snapshot','generated':'2026-02-02','revision':'fixture-1','items':items}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1500},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''archive=>{window.archive=archive;window.calls=[];window.fail=false;window.slow=false;window.notifications=[];window.ZZXAudioAlert={notify:x=>notifications.push(x)};window.fetch=async u=>{const url=new URL(u);calls.push(url.href);if(slow)await new Promise(r=>setTimeout(r,150));if(fail)return new Response('',{status:503});if(url.pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({feeds:{brahma:'/fixture/advisories.json'}}));if(url.pathname.endsWith('/fixture/advisories.json'))return new Response(JSON.stringify(archive));throw Error('unexpected URL '+url.href);};}''',archive)
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.control=m.mountBrahma(document.querySelector('.zzx-brahma'),new URL('https://fixture.invalid/__partials/widgets/brahma/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-bh='+k+']')
 def state(s):page.wait_for_function('(s)=>document.querySelector("[data-bh=state]").textContent===s',arg=s,timeout=5000)
 assert page.evaluate('calls.length')==0
 q('refresh').click();state('LOADED');assert q('total').inner_text()=='31' and q('cves').inner_text()=='2';assert 'FIXTURE 1:' in q('name').inner_text();assert page.evaluate('notifications.length')==0
 page.locator('.bh-direct summary').click();q('severity').select_option(label='High');assert q('matches').inner_text()=='16';q('year').select_option(label='2026');assert q('matches').inner_text()=='1';q('year').select_option(label='All years');q('severity').select_option(label='All severities');q('search').fill('CVE-2099-2345');assert q('matches').inner_text()=='1';q('search').fill('Example vendor');assert q('matches').inner_text()=='31';q('clear').click()
 for label,expected in [('Overview','Synthetic advisory'),('Severity / CVSS','0.0 / 10'),('CVE references','CVE-2099-1234'),('Affected products','Example version 1'),('Remediation','Example remediation'),('Disclosure timeline','Fixture update'),('Source / provenance','Synthetic QA data')]:
  q('view').select_option(label=label);assert expected in q('value').inner_text(),label
 assert q('body').locator('script').count()==0;assert q('refs').locator('a').first.get_attribute('href').endswith('CVE-2099-1234')
 d=page.locator('[data-knob=record]');d.focus();d.press('ArrowRight');assert 'FIXTURE 3:' in q('name').inner_text();box=d.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-25,steps=5);page.mouse.up();assert 'FIXTURE 3:' not in q('name').inner_text();q('more').click();assert '16–30 / 31' in q('page').inner_text();q('back').click()
 q('year').select_option(label='Not reported');assert q('matches').inner_text()=='1';assert q('link').is_hidden();q('view').select_option(label='Severity / CVSS');assert 'not reported' in q('value').inner_text().lower();q('view').select_option(label='Remediation');assert 'Remediation not reported' in q('value').inner_text();q('year').select_option(label='All years')
 with page.expect_download() as out:q('export').click()
 data=pathlib.Path(out.value.path()).read_bytes();q('file').set_input_files({'name':'catalog.json','mimeType':'application/json','buffer':data});state('ARCHIVE');assert q('total').inner_text()=='31';q('year').select_option(label='Not reported');assert q('matches').inner_text()=='1';q('year').select_option(label='All years');assert q('cves').inner_text()=='2'
 with page.expect_download() as out:q('save').locator('xpath=..').locator('summary').click();q('save').click()
 assert len(json.loads(pathlib.Path(out.value.path()).read_bytes())['items'])==1
 q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':json.dumps({'items':[items[0],items[0]]}).encode()});state('ERROR');assert q('total').inner_text()=='31';q('forget').click();assert q('export').is_disabled()
 q('source').select_option(label='CERT-In catalog');page.evaluate('fail=true');q('refresh').click();state('UNAVAILABLE');assert q('total').inner_text()=='31';page.evaluate('fail=false;slow=true');q('refresh').click();q('source').select_option(label='Imported archive');page.wait_for_timeout(400);assert q('total').inner_text()=='—';page.evaluate('slow=false');q('source').select_option(label='CERT-In catalog');q('refresh').click();state('LOADED')
 page.evaluate('archive.items.push({id:"legacy-32",title:"Legacy fixture",summary:"Legacy generic item",date:"2 Feb 2026"})');q('refresh').click();state('LOADED');assert q('total').inner_text()=='32';assert page.evaluate('notifications.length')==1
 q('view').select_option(label='Overview');page.locator('.bh-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-brahma').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="520px"')
 if os.getenv('BRAHMA_SCREENSHOT'):page.locator('.zzx-brahma').screenshot(path=os.environ['BRAHMA_SCREENSHOT'])
 # Test schedule against real visibility, using accelerated setTimeout only for the 5-minute poll.
 page.evaluate('''()=>{const orig=window.setTimeout;window.setTimeout=(fn,ms,...args)=>orig(fn,ms===300000?100:ms,...args)}''')
 n=page.evaluate('calls.length');q('auto').click();page.wait_for_timeout(350);assert page.evaluate('calls.length')>n
 page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_timeout(250);n=page.evaluate('calls.length');page.wait_for_timeout(350);assert page.evaluate('calls.length')==n
 page.locator('#slot').evaluate('e=>e.hidden=false');page.wait_for_timeout(400);assert page.evaluate('calls.length')>n
 page.evaluate('control.destroy()');assert not errors,errors;b.close();print('PASS: 7 readouts, unique CVEs, zero CVSS, dates, filters, rotary, paging, import/export, legacy record, duplicate rejection, recovery, stale isolation, alert baseline, 280–960px layout, hidden polling')
