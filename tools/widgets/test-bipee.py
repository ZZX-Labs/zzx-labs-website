#!/usr/bin/env python3
"""Offline regression: real Chromium UI, intercepted GitHub responses, local Git fixture."""
import base64, hashlib, importlib.util, json, os, pathlib, posixpath, re, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/bipee/'; W=ROOT/P

def blob(s):return hashlib.sha1(f'blob {len(s.encode())}\0'.encode()+s.encode()).hexdigest()
body='<pre>\n  BIP: 1\n  Title: Fixture proposal\n  Author: Example Author\n  Status: Draft\n  Type: Standards Track\n  Requires: 2\n</pre>\n<img src=x onerror=alert(1)>\n'
items=[{'path':f'bip-{n:04}.mediawiki','number':n,'body':body if n==1 else f'<pre>\n BIP: {n}\n Title: Fixture {n}\n Status: '+('Final' if n%2==0 else 'Draft')+'\n Type: Informational\n</pre>\n'} for n in range(1,34)]
for x in items:x['sha']=blob(x['body'])
archive={'schema':1,'revision':'test-fixture','generated':'2026-01-01','items':items}
index=[{'path':x['path'],'sha':x['sha'],'type':'file'} for x in items]
pr=[{'number':91,'title':'Fixture PR','draft':False,'user':{'login':'test'},'body':'PR body'}]
# Exercise publisher against committed, not dirty, bytes.
with tempfile.TemporaryDirectory() as tmp:
 repo=pathlib.Path(tmp);subprocess.run(['git','init','-q',tmp],check=True)
 for x in items[:2]:(repo/x['path']).write_text(x['body'])
 subprocess.run(['git','-C',tmp,'add','.'],check=True);subprocess.run(['git','-C',tmp,'-c','user.email=fixture@example.invalid','-c','user.name=Fixture','commit','-qm','fixture'],check=True)
 (repo/items[0]['path']).write_text('dirty')
 spec=importlib.util.spec_from_file_location('builder',ROOT/'tools/widgets/build-bipee-hud.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 result=m.build(repo,'HEAD');assert len(result['items'])==2 and result['items'][0]['body']==body and result['items'][0]['sha']==items[0]['sha']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1100,'height':1300},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 native=page.evaluate("!!crypto.subtle")
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 if not native:
  page.expose_function('testSHA1',lambda a:list(hashlib.sha1(bytes(a)).digest()))
  page.evaluate('''()=>Object.defineProperty(crypto,'subtle',{value:{digest:async (alg,a)=>Uint8Array.from(await testSHA1(Array.from(a))).buffer}})''')
 page.evaluate('''([archive,index,pr])=>{window.calls=[];window.fail=false;window.slow=false;window.badBlob=false;window.fetch=async u=>{const url=new URL(u);calls.push(url.href);if(slow)await new Promise(r=>setTimeout(r,200));if(fail)return new Response('',{status:503});let v;if(url.pathname.endsWith('widget-sources.json'))v={feeds:{}};else if(url.pathname.endsWith('hud-catalog.json'))v=archive;else if(url.pathname.endsWith('/contents'))v=index;else if(url.pathname.includes('/git/blobs/')){const r=archive.items.find(x=>x.sha===url.pathname.split('/').pop());const bytes=new TextEncoder().encode(badBlob?r.body.replace('Fixture','Changed'):r.body);v={sha:r.sha,encoding:'base64',size:bytes.length,content:btoa(String.fromCharCode(...bytes))};}else if(url.pathname.endsWith('/pulls'))v=pr;else throw Error('unexpected URL '+url.href);return new Response(JSON.stringify(v));};}''',[archive,index,pr])
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.control=m.mountBipee(document.querySelector('.zzx-bipee'),new URL('https://fixture.invalid/__partials/widgets/bipee/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-bp='+k+']')
 def state(s):page.wait_for_function('(s)=>document.querySelector("[data-bp=state]").textContent===s',arg=s,timeout=5000)
 assert page.evaluate('calls.length')==0;q('refresh').click();state('CURRENT');assert q('total').inner_text()=='33';assert q('known').inner_text()=='33';assert 'Fixture proposal' in q('name').inner_text();assert q('body').locator('img').count()==0
 page.locator('.bp-direct summary').click();q('status-filter').select_option(label='Final');assert q('matches').inner_text()=='16';q('type-filter').select_option(label='Standards Track');assert q('matches').inner_text()=='0';q('status-filter').select_option(label='All statuses');q('type-filter').select_option(label='All types');q('search').fill('Example Author');assert q('matches').inner_text()=='1';q('clear').click()
 d=page.locator('[data-knob=record]');d.focus();d.press('ArrowRight');assert 'BIP 2' in q('name').inner_text();box=d.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=5);page.mouse.up();assert 'BIP 2 ·' not in q('name').inner_text();q('more').click();assert 'BIP 16' in q('name').inner_text();q('back').click();q('view').select_option(label='Relationships');assert 'Requires: 2' in q('value').inner_text();q('meta').locator('xpath=..').locator('summary').click();q('relations').get_by_text('BIP 2').click();assert 'BIP 2' in q('name').inner_text()
 with page.expect_download() as out:q('export').click()
 data=pathlib.Path(out.value.path()).read_bytes();q('file').set_input_files({'name':'catalog.json','mimeType':'application/json','buffer':data});state('ARCHIVE');assert q('total').inner_text()=='33'
 q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'});state('ERROR');assert q('total').inner_text()=='33';q('forget').click();assert q('export').is_disabled()
 q('source').select_option(label='Official BIPs index');q('refresh').click();state('CURRENT');assert q('known').inner_text()=='0';page.evaluate('badBlob=true');q('read').click();state('UNAVAILABLE');assert 'integrity mismatch' in q('status').inner_text();page.evaluate('badBlob=false');q('read').click();state('CURRENT');assert q('known').inner_text()=='1';assert q('body').inner_text()==body
 with page.expect_download() as out:q('save').click()
 assert pathlib.Path(out.value.path()).read_text()==body
 page.evaluate('fail=true');q('refresh').click();state('UNAVAILABLE');assert q('known').inner_text()=='1';page.evaluate('fail=false;slow=true');q('refresh').click();q('source').select_option(label='Open PRs (first 100)');page.wait_for_timeout(250);assert q('total').inner_text()=='—';page.evaluate('slow=false');q('refresh').click();state('CURRENT');assert 'PR #91' in q('name').inner_text();assert q('export').is_disabled()
 q('source').select_option(label='Bipee archive');q('view').select_option(label='Overview');page.locator('.bp-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-bipee').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="520px"');
 if os.getenv('BIPEE_SCREENSHOT'):page.locator('.zzx-bipee').screenshot(path=os.environ['BIPEE_SCREENSHOT'])
 page.evaluate('control.destroy()');assert not errors,errors;b.close();print('PASS: commit snapshot builder, catalog/search/filter/paging/relations, pointer+keyboard rotary, import/export, PR isolation, failed refresh, stale cancellation, blob verification and download, layout 280–960px; native digest:',native)
