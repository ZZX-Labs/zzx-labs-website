#!/usr/bin/env python3
"""Browser regression suite; test secrets only; real Chromium RNG, blob module fixture."""
import os,pathlib,posixpath,re,shutil,math,itertools
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2];P='__partials/widgets/diceware-gen-widget/';W=ROOT/P
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1000,'height':1200});errors=[];requests=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src);urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 w=module(P+'engines/wordlist.js');d=module(P+'engines/dice.js');c=module(P+'controller.js')
 assert page.evaluate('''async ([w,d])=>{const W=await import(w),D=await import(d);const fail=f=>{try{f();return false}catch{return true}};let calls=0;const die=D.rollD6({getRandomValues:a=>{a[0]=calls++?251:252}});const text=Array.from({length:1296},(_,i)=>W.keyAt(i,4)+' w'+i).join('\\n');const list=W.parseNumbered(text);const five=Array.from({length:7776},(_,i)=>W.keyAt(i,5)+' w'+i).join('\\n');const list5=W.parseNumbered(five);return W.BUILTIN.map.size===7776&&new Set(W.BUILTIN.map.values()).size===7776&&W.keyAt(0,5)==='11111'&&W.keyAt(7775,5)==='66666'&&die===6&&calls===2&&Array.from({length:252},(_,i)=>D.rollD6({getRandomValues:a=>a[0]=i})).every((x,i)=>x===i%6+1)&&list.digits===4&&list5.digits===5&&D.lookup(list,'1111')==='w0'&&D.lookup(list,'6666')==='w1295'&&D.entropy(5,8)===40*Math.log2(6)&&fail(()=>W.parseNumbered('1111 a'))&&fail(()=>W.parseNumbered(text+'\\n1111 x'))&&fail(()=>W.parseNumbered(text.replace('w1\\n','w0\\n')))&&fail(()=>W.parseNumbered('1111 a\\n11111 b'))&&fail(()=>D.lookup(list,'1117'))&&fail(()=>W.formatList({map:new Map([['1111','A'],['1112','a']])},1,' '))&&fail(()=>W.formatList({map:new Map([['1111','a-b']])},0,'-'))&&/^[1-6]{5}$/.test(D.rollGroup(5));}''',[w,d])
 page.evaluate('''async u=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.copiedLength=s.length;}}});(await import(u)).mountDiceware(document.querySelector('.zzx-diceware'));}''',c)
 q=lambda k:page.locator('[data-dw='+k+']');dial=lambda k:page.locator('[data-knob='+k+']');sel=lambda k:page.locator('[data-select='+k+']')
 assert q('entropy').inner_text()=='103.40 bits';assert q('required').inner_text()=='40';assert q('copy').is_disabled()
 q('one').click();assert q('progress').inner_text()=='1 / 8 words';assert q('copy').is_disabled();assert q('result').input_value()=='';assert q('dice').locator('.masked').count()==5
 q('run').click();assert q('progress').inner_text()=='8 / 8 words';assert q('result').input_value()=='';q('reveal').click();v=q('result').input_value();assert len(v.split())==8;assert q('dice').locator('.on').count()>=5;q('copy').click();assert page.evaluate('copiedLength')==len(v);q('reveal').click();assert q('result').input_value()=='';q('clear').click()
 dial('count').focus();dial('count').press('ArrowRight');assert q('required').inner_text()=='45';box=dial('count').bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=4);page.mouse.up();assert int(q('required').inner_text())>45
 page.locator('details summary').click();sel('count').select_option(value='0');q('physical').click();assert q('manual').is_visible() and q('virtualActions').is_hidden();q('rolls').fill('11117');q('add').click();assert q('progress').inner_text()=='0 / 4 words';assert 'exactly' in q('status').inner_text()
 for code in ['11111','11112','66666','11111']:
  q('rolls').fill(code);q('rolls').press('Enter');assert q('rolls').input_value()==''
 assert q('progress').inner_text()=='4 / 4 words';q('reveal').click();assert q('result').input_value()=='amber.anchor.moon amber.anchor.star high.harbor.sky amber.anchor.moon';assert q('dice').locator('.on').count()==5
 q('virtual').click();assert q('result').input_value()=='' and q('copy').is_disabled()
 fixture='\n'.join(''.join(c)+' w'+str(i) for i,c in enumerate(itertools.product('123456',repeat=4)))
 q('file').set_input_files({'name':'test-list.txt','mimeType':'text/plain','buffer':fixture.encode()});page.wait_for_function('document.querySelector("[data-dw=required]").textContent === "16"');assert q('entropy').inner_text()=='41.36 bits';q('physical').click();q('rolls').fill('6666');q('add').click();q('reveal').click();assert q('result').input_value()=='w1295';assert q('dice').locator('.on').count()==24
 page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_function('document.querySelector("[data-dw=result]").value === ""');page.locator('#slot').evaluate('e=>e.hidden=false');assert q('copy').is_disabled()
 q('file').set_input_files({'name':'bad.txt','mimeType':'text/plain','buffer':b'1111 a\n'});page.wait_for_function('document.querySelector("[data-dw=status]").textContent.includes("Incomplete")');assert q('add').is_disabled();q('forget').click();q('virtual').click();sel('count').select_option(index=4);assert q('entropy').inner_text()=='103.40 bits', (q('entropy').inner_text(), q('source').inner_text(), q('status').inner_text(),sel('count').input_value())
 page.evaluate('''()=>{const orig=window.setTimeout;window.setTimeout=(f,ms,...a)=>orig(f,ms===120000?40:ms,...a)}''');q('run').click();page.wait_for_function('document.querySelector("[data-dw=status]").textContent === "Output expired"');assert q('copy').is_disabled()
 page.locator('details summary').click()
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-diceware').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="520px"');q('clear').click()
 if os.getenv('DICEWARE_SCREENSHOT'):page.locator('.zzx-diceware').screenshot(path=os.environ['DICEWARE_SCREENSHOT'])
 assert not errors,errors;assert not [u for u in requests if u.startswith(('http:','https:'))],requests
 print('PASS: full D6^4/D6^5 maps; exact mapping; rejection boundary and all accepted byte values; ideal entropy; manual and virtual rolls; masked dice/output; pointer and keyboard; import failure; expiry and hidden clear; widths 280–960; zero HTTP requests');b.close()
