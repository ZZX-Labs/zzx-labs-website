#!/usr/bin/env python3
"""Native Chromium RNG and UI tests. No real secrets, clipboard fixture, no network."""
import os, pathlib, posixpath, re, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
P='__partials/widgets/randpassphrase-gen-widget/'
W=ROOT/P
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':1000,'height':1100}); errors=[]; requests=[]
    page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
    page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>')
    page.add_style_tag(path=str(W/'widget.css'))
    urls={}
    def module(name):
        if name not in urls:
            src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
            urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
        return urls[name]
    generator=module(P+'engines/generator.js');words=module(P+'engines/wordlist.js');controller=module(P+'controller.js')
    assert page.evaluate('''async ([g,w])=>{const m=await import(g), {BUILTIN}=await import(w);const fail=fn=>{try{fn();return false}catch{return true}};let calls=0;const v=m.uniformIndex(3,{getRandomValues:a=>{a[0]=calls++?5:4294967295}});const p=m.parseWordlist('\\uFEFF# Test\\n11111 apple\\n11112 banana\\n11113 apple\\n');const collision=m.prepare(['A','a','B'],1,' ');return BUILTIN.length===4096&&new Set(BUILTIN).size===4096&&m.entropy(4096,8)===96&&v===2&&calls===2&&p.words.length===2&&p.duplicates===1&&p.numbered&&collision.length===2&&fail(()=>m.parseWordlist('11111 a\\n11111 b'))&&fail(()=>m.parseWordlist('11111 a\\nb'))&&fail(()=>m.parseWordlist('a\\n\\u202eb'))&&fail(()=>m.prepare(['a-b','c'],0,'-'))&&fail(()=>m.uniformIndex(3,null))&&m.generate(BUILTIN,24,' ').split(' ').every(x=>BUILTIN.includes(x));}''',[generator,words])
    page.evaluate('''async u=>{let copied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{copied=s;window.copiedLength=s.length;}}});const m=await import(u);m.mountPassgen(document.querySelector('.zzx-passgen'));}''',controller)
    q=lambda k:page.locator('[data-rp='+k+']')
    dial=lambda k:page.locator('[data-knob='+k+']')
    select=lambda k:page.locator('[data-select='+k+']')
    assert q('entropy').inner_text()=='96.00 bits'; assert q('size').inner_text()=='4,096';assert q('copy').is_disabled()
    q('run').click();assert q('result').input_value()=='' and q('result').is_hidden();assert q('visibility').inner_text()=='MASKED'
    q('reveal').click();v=q('result').input_value();assert len(v.split(' '))==8
    q('copy').click();assert page.evaluate('copiedLength')==len(v);assert 'Copied' in q('status').inner_text()
    q('reveal').click();assert q('result').input_value()=='';q('clear').click();assert q('copy').is_disabled()
    dial('count').focus();dial('count').press('ArrowRight');assert q('entropy').inner_text()=='108.00 bits'
    box=dial('count').bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y-20,steps=4);page.mouse.up();assert float(q('entropy').inner_text().split()[0])>108
    q('run').click();q('reveal').click();dial('separator').press('ArrowRight');assert q('result').input_value()=='' and q('copy').is_disabled()
    page.locator('details summary').click();select('count').select_option(index=4);select('separator').select_option(value='0');
    q('file').set_input_files({'name':'fixture.txt','mimeType':'text/plain','buffer':b'11111 Alpha\n11112 alpha\n11113 beta\n11114 gamma\n11115 gamma\n'})
    page.wait_for_function('document.querySelector("[data-rp=size]").textContent === "4"');assert q('entropy').inner_text()=='16.00 bits', (q('entropy').inner_text(),dial('count').input_value(),select('count').input_value())
    select('lettercase').select_option(value='1');assert q('size').inner_text()=='3';assert q('entropy').inner_text()=='12.68 bits';assert 'Low estimated' in q('status').inner_text()
    q('run').click();q('reveal').click();assert set(q('result').input_value().split()) <= {'alpha','beta','gamma'}
    page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_function('document.querySelector("[data-rp=result]").value === ""');page.locator('#slot').evaluate('e=>e.hidden=false');assert q('copy').is_disabled()
    q('file').set_input_files({'name':'bad.txt','mimeType':'text/plain','buffer':b'alpha\n11111 beta\n'});page.wait_for_function('document.querySelector("[data-rp=status]").textContent.includes("Do not mix")');assert q('run').is_disabled()
    q('file').set_input_files({'name':'separator.txt','mimeType':'text/plain','buffer':b'alpha-beta\ngamma\n'});page.wait_for_function('document.querySelector("[data-rp=size]").textContent === "2"');select('separator').select_option(value='1');assert q('run').is_disabled();assert 'separator appears' in q('status').inner_text()
    select('source').select_option(value='0');select('count').select_option(index=4);select('separator').select_option(value='0');select('lettercase').select_option(value='0');q('forget').click();assert q('entropy').inner_text()=='96.00 bits'
    # Expiry test uses native UI with timer accelerated, never real credentials.
    page.evaluate('''()=>{const orig=window.setTimeout;window.setTimeout=(f,ms,...a)=>orig(f,ms===120000?30:ms,...a)}''');q('run').click();page.wait_for_function('document.querySelector("[data-rp=status]").textContent === "Output expired"');assert q('copy').is_disabled()
    page.locator('details summary').click()
    for width in (280,360,520,960):
        page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-passgen').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
    page.locator('#slot').evaluate('e=>e.style.width="520px"');q('clear').click()
    if os.getenv('PASSGEN_SCREENSHOT'):page.locator('.zzx-passgen').screenshot(path=os.environ['PASSGEN_SCREENSHOT'])
    assert not errors,errors
    assert not [x for x in requests if x.startswith(('http:','https:'))],requests
    print('PASS: 4096 unique tokens; rejection boundary; 96-bit default; import validation; case deduplication; delimiter checks; CSPRNG; masked reveal/clear; clipboard fixture; hidden/expiry clear; rotary pointer/keyboard; widths 280–960px; zero HTTP requests')
    b.close()
