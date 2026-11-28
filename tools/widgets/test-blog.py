#!/usr/bin/env python3
"""Offline tests. All article data is synthetic; no live publication claimed."""
import json, os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/zzx-blog/'; W=ROOT/P
posts=[dict(id=f'p{i}',title=f'TEST FIXTURE {i:02}',category=['Reports','Briefs','Advisories','Disclosures','Journal','Editorials','Analyses','OpEd Blog Posts'][i%8],stream=['Editorial','Cyber Intel','Bitcoin Intel','OSINT Intel'][i%4],published_at=f'2025-01-{i:02}',status='published',url=f'/blog/posts/p{i}/',summary='Synthetic excerpt <script>bad()</script>',author='Fixture Author',private_note='private fixture') for i in range(1,25)]
posts += [dict(posts[0],id='draft',url='/blog/posts/draft/',status='draft'),dict(posts[0],id='future',url='/blog/posts/future/',published_at='2099-01-01'),dict(posts[0],id='bad',url='javascript:alert(1)'),dict(posts[0],id='external',url='https://other.invalid/blog/x'),dict(posts[0],id='private',url='/blog/posts/private/',visibility='private'),dict(posts[0],id='bad-date',url='/blog/posts/date/',published_at='2025-02-30'),dict(posts[0],id='duplicate')]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1600},accept_downloads=True); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''posts=>{window.posts=posts;window.calls=[];window.fail=false;window.slow=false;window.notes=[];window.ZZXAudioAlert={notify:x=>notes.push(x)};window.fetch=async u=>{const url=new URL(u);calls.push(url.href);if(slow)await new Promise(r=>setTimeout(r,150));if(url.pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({feeds:{}}));if(fail)return new Response('',{status:503});if(url.pathname==='/blog/zzxblog-posts.json')return new Response(JSON.stringify({posts}));throw Error('unexpected '+url.href)};}''',posts)
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.ctrl=m.mountBlog(document.querySelector('.zzx-blog'),new URL('https://fixture.invalid/__partials/widgets/zzx-blog/'));}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-bl='+k+']')
 page.wait_for_function('document.querySelector("[data-bl=state]").textContent==="LOADED"',timeout=5000)
 assert q('total').inner_text()=='24' and q('excluded').inner_text()=='7';assert '24' in q('name').inner_text();assert page.evaluate('notes.length')==0
 q('auto').click();q('rotate').click();page.locator('.bl-direct summary').click();q('stream').select_option(label='Cyber Intel');assert q('matches').inner_text()=='6';q('stream').select_option(label='All streams');q('category').select_option(label='Reports');assert q('matches').inner_text()=='3';q('category').select_option(label='All categories');q('order').select_option(label='Oldest first');assert '01' in q('name').inner_text();q('order').select_option(label='Newest first');assert '24' in q('name').inner_text();q('search').fill('fixture 12');assert q('matches').inner_text()=='1';q('clear').click();assert q('matches').inner_text()=='24';assert q('body').locator('script').count()==0
 d=page.locator('[data-knob=record]');d.focus();d.press('ArrowRight');assert '23' in q('name').inner_text();box=d.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-25,steps=5);page.mouse.up();assert '23' not in q('name').inner_text();q('record').select_option('0');q('more').click();assert '13–24' in q('page').inner_text();q('back').click()
 with page.expect_download() as out:q('export').click()
 data=pathlib.Path(out.value.path()).read_bytes();assert len(json.loads(data)['items'])==24 and b'private_note' not in data
 q('file').set_input_files({'name':'public.json','mimeType':'application/json','buffer':data});page.wait_for_function('document.querySelector("[data-bl=state]").textContent==="ARCHIVE"');assert q('total').inner_text()=='24'
 q('file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'});page.wait_for_function('document.querySelector("[data-bl=state]").textContent==="ERROR"');assert q('total').inner_text()=='24';q('forget').click();assert q('export').is_disabled()
 q('source').select_option(label='Published journal');page.evaluate('fail=true');q('refresh').click();page.wait_for_function('document.querySelector("[data-bl=state]").textContent==="STALE"');assert q('total').inner_text()=='24';page.evaluate('fail=false;slow=true');q('refresh').click();q('source').select_option(label='Imported archive');page.wait_for_timeout(400);assert q('total').inner_text()=='—';page.evaluate('slow=false');q('source').select_option(label='Published journal');q('refresh').click();page.wait_for_function('document.querySelector("[data-bl=state]").textContent==="LOADED"');assert q('total').inner_text()=='24'
 page.locator('.bl-direct summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-blog').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="520px"')
 if os.getenv('BLOG_SCREENSHOT'):page.locator('.zzx-blog').screenshot(path=os.environ['BLOG_SCREENSHOT'])
 # accelerated polling/rotation with an artificial clock, not an elapsed wall-time claim
 page.evaluate('''()=>{const t=Date.now();let tick=0;Date.now=()=>t+tick;const orig=setTimeout;window.setTimeout=(fn,ms,...args)=>orig(()=>{if(ms>=15000)tick+=ms;fn(...args)},ms>=15000?100:ms,...args)}''');q('rotate').click();q('rotate').evaluate('e=>e.blur()');before=q('name').inner_text();page.wait_for_timeout(350);assert q('name').inner_text()!=before
 q('auto').click();q('auto').evaluate('e=>e.blur()');n=page.evaluate('calls.length');page.wait_for_timeout(500);assert page.evaluate('calls.length')>n
 page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_timeout(250);n=page.evaluate('calls.length');page.wait_for_timeout(350);assert page.evaluate('calls.length')==n
 page.evaluate('ctrl.destroy()');assert not errors,errors;b.close();print('PASS: published-only projection, date and URL validation, sorting, categories and streams, search, pagination, rotary, literal rendering, archive export/import, failure recovery, stale cancellation, 280–960px layout, rotation and hidden polling')
