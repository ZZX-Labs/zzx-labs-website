#!/usr/bin/env python3
"""Browser UI tests with explicit synthetic Statuspage responses, no live network."""
import json, os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/gitee/'; W=ROOT/P
when='2026-01-01T00:00:00Z'
summary={'page':{'id':'fixture-global','name':'GitHub TEST FIXTURE','updated_at':when,'url':'https://example.invalid/status'},'status':{'indicator':'minor','description':'Fixture degraded service'},'components':[{'id':f'c{i}','name':f'Component {i:02}','status':'operational' if i%2==0 else 'degraded_performance','updated_at':when} for i in range(32)],'incidents':[{'id':'i1','name':'Fixture incident','status':'investigating','impact':'minor','shortlink':'javascript:alert(1)','incident_updates':[{'status':'investigating','body':'<img src=x onerror=alert(1)>','created_at':when}]}],'scheduled_maintenances':[{'id':'m1','name':'Fixture maintenance','status':'scheduled','scheduled_for':when}]}
history={'page':summary['page'],'incidents':[{'id':'h1','name':'Fixture resolved incident','status':'resolved','impact':'major','resolved_at':when}]}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1100,'height':1400},accept_downloads=True); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''([summary,history])=>{window.calls=[];window.fail=false;window.historyFail=false;window.bad=false;window.mismatch=false;window.slow=false;window.alerts=[];window.changed=false;window.ZZXAudioAlert={notify:x=>alerts.push(x)};window.fetch=async u=>{const url=new URL(u);calls.push(url.href);if(url.pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({feeds:{}}));if(slow)await new Promise(r=>setTimeout(r,180));if(fail)return new Response('',{status:503});if(url.pathname.endsWith('incidents.json'))return historyFail?new Response('',{status:503}):new Response(JSON.stringify(mismatch?{...history,page:{id:'other'}}:history));const result=structuredClone(summary);if(bad)result.components.push(result.components[0]);if(changed)result.status={indicator:'none',description:'Fixture operational'};if(url.hostname!=='www.githubstatus.com'){result.page.id=url.hostname;result.page.name='Regional TEST FIXTURE';}return new Response(JSON.stringify(result));};}''',[summary,history])
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.control=m.mountGitee(document.querySelector('.zzx-gitee'),new URL('https://example.invalid/__partials/widgets/gitee/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-gt='+k+']')
 def state(s):page.wait_for_function('(s)=>document.querySelector("[data-gt=state]").textContent===s',arg=s,timeout=5000)
 state('CURRENT');assert q('components').inner_text()=='32';assert q('incidents').inner_text()=='1';assert q('maintenance').inner_text()=='1';assert page.evaluate('calls.length')==2;assert page.evaluate('alerts.length')==0
 q('auto').click();page.locator('.gt-direct summary').click();q('view').select_option(label='Components');assert q('name').inner_text()=='Component 00';assert q('list').locator('button').count()==15
 dial=page.locator('[data-knob=record]');dial.focus();dial.press('ArrowRight');assert q('name').inner_text()=='Component 01';box=dial.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=5);page.mouse.up();assert q('name').inner_text()!='Component 01'
 q('more').click();assert q('name').inner_text()=='Component 15';q('back').click();q('filter').select_option(label='Disrupted');assert q('name').inner_text()=='Component 01';q('search').fill('31');assert q('name').inner_text()=='Component 31';q('clear').click();q('filter').select_option(label='All statuses');assert page.evaluate('calls.length')==2
 q('view').select_option(label='Active incidents');assert q('name').inner_text()=='Fixture incident';assert q('link').is_hidden();assert '<img' in q('updates').text_content();assert q('updates').locator('img').count()==0
 q('view').select_option(label='Maintenance');assert q('name').inner_text()=='Fixture maintenance';assert 'Scheduled:' in q('context').inner_text()
 page.evaluate('historyFail=true');q('view').select_option(label='Incident history');state('PARTIAL');assert q('components').inner_text()=='32';page.evaluate('historyFail=false;mismatch=true');q('refresh').click();state('PARTIAL');assert 'identity mismatch' in q('status').inner_text();page.evaluate('mismatch=false');q('refresh').click();page.wait_for_function('document.querySelector("[data-gt=status]").textContent.includes("recent history acquired")');assert q('name').inner_text()=='Fixture resolved incident'
 page.evaluate('fail=true');q('refresh').click();state('UNAVAILABLE');assert q('name').inner_text()=='Fixture resolved incident';page.evaluate('fail=false;bad=true');q('refresh').click();state('UNAVAILABLE');assert q('name').inner_text()=='Fixture resolved incident';page.evaluate('bad=false;changed=true');q('refresh').click();state('CURRENT');assert page.evaluate('alerts.length')==1
 # Export and reimport actual download; archive must be labeled offline.
 with page.expect_download() as d:q('export').click()
 exported=json.loads(pathlib.Path(d.value.path()).read_text());assert exported['summary']['page']['id']=='fixture-global';assert exported['history']['incidents'][0]['id']=='h1'
 q('file').set_input_files({'name':'fixture.json','mimeType':'application/json','buffer':json.dumps(exported).encode()});state('ARCHIVE');assert q('source').input_value()=='5';assert q('refresh').is_disabled();assert 'offline' in q('status').inner_text();q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'});state('ERROR');assert q('name').inner_text()=='Fixture resolved incident';q('forget').click();state('READY');assert q('export').is_disabled()
 # Source races cannot contaminate regional caches.
 page.evaluate('slow=true');q('source').select_option(label='US (candidate)');q('source').select_option(label='Local archive');page.wait_for_timeout(250);assert q('components').inner_text()=='—';page.evaluate('slow=false');q('view').select_option(label='Overview');q('source').select_option(label='Global');state('CURRENT');assert q('name').inner_text()=='GitHub TEST FIXTURE'
 # Exercise genuine regional request shape, not a real endpoint check.
 q('source').select_option(label='EU (candidate)');state('CURRENT');assert q('name').inner_text()=='Regional TEST FIXTURE';q('source').select_option(label='Global');state('CURRENT');assert q('name').inner_text()=='GitHub TEST FIXTURE'
 q('source').select_option(label='JP (configure)');state('UNAVAILABLE');assert 'Configure' in q('status').inner_text();q('source').select_option(label='Global');state('CURRENT');q('view').select_option(label='Components');page.locator('.gt-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-gitee').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('(e)=>e.style.width="520px"');
 if os.getenv('GITEE_SCREENSHOT'):page.locator('.zzx-gitee').screenshot(path=os.environ['GITEE_SCREENSHOT'])
 # Advance the wall clock and fire the actual 5s scheduler while the panel is hidden.
 page.evaluate('''()=>{const now=Date.now;Date.now=()=>now()+120000;document.querySelector('#slot').hidden=true;}''');n=page.evaluate('calls.length');q('auto').evaluate('e=>e.click()');page.wait_for_timeout(5200);assert page.evaluate('calls.length')==n,'hidden widget polled';page.evaluate("document.querySelector('#slot').hidden=false");page.wait_for_function('(n)=>calls.length>n',arg=n,timeout=7000);state('CURRENT');q('auto').click();page.evaluate('control.destroy()');assert not errors,errors
 print('PASS: summary, components, incidents, maintenance, history and page identity, filters, pagination, pointer and keyboard rotary, failures, alerts, archive download/import, regional race isolation, hidden/resumed polling, layout 280–960px')
 b.close()
