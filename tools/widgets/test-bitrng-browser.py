#!/usr/bin/env python3
"""Offline Chromium regression. Blob import graph preserves ES module scoping.
If about:blank lacks subtle, bridge SHA-256/SHA-512 to Python hashlib only in test.
Browser crypto.getRandomValues remains native. No external network is used.
"""
from pathlib import Path
import hashlib, os, re
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]/'__partials/widgets'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1100,'height':900})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<div id="a" style="width:960px">'+(ROOT/'bitrng/widget.html').read_text()+'</div><div id="b" style="width:960px">'+(ROOT/'bitrng-visualizer/widget.html').read_text()+'</div>')
    page.add_style_tag(content='body{background:#0b0b0b;color:#c0d674;font-family:monospace}.btc-card{padding:8px;border:1px solid #333}*{box-sizing:border-box}')
    for widget in ('bitrng','bitrng-visualizer'):page.add_style_tag(path=str(ROOT/widget/'widget.css'))
    native=page.evaluate('!!crypto.subtle')
    if not native:
        page.expose_function('digestTest',lambda algorithm, data: list(hashlib.new(algorithm.lower().replace('-',''),bytes(data)).digest()))
    page.evaluate('''()=>{if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{digest:async(a,b)=>Uint8Array.from(await digestTest(a,Array.from(new Uint8Array(b.buffer??b,b.byteOffset??0,b.byteLength)))).buffer}});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}});window.saved=mem;window.hooks={};window.ZZXWidgetsCore={onMount:(id,fn)=>hooks[id]=fn};window.ZZXMempoolLive={current:()=>({fetchedAt:Date.now(),snapshot:{tipHeight:950000,mempool:{count:1234}}})};window.fetch=()=>{throw Error('Unexpected network fetch')};window.confirm=()=>true;window.ZZXAudioAlert={notify:e=>{window.notice=e;return Promise.resolve(true)}};Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}});}''')
    urls={}
    def module(name):
        if name in urls:return urls[name]
        src=(ROOT/'bitrng'/name).read_text()
        def replace(m):
            child=(Path(name).parent/m[2]).as_posix()
            return m[1]+module(child)+m[3]
        src=re.sub(r'(from\s*[\'\"])(\.[^\'\"]+)([\'\"])',replace,src)
        urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
        return urls[name]
    service=module('service.js')
    page.evaluate('(u)=>window.testModuleURL=u',service)
    for name in ('bitrng','bitrng-visualizer'):
        code=(ROOT/name/'widget.js').read_text()
        if name=='bitrng':code=code.replace('import(resolveLocal("service.js", core))','import(window.testModuleURL)')
        else:code=code.replace('await import(url)','await import(window.testModuleURL)')
        page.add_script_tag(content=code)
    page.evaluate('hooks.bitrng(document.querySelector("#a"),ZZXWidgetsCore);hooks["bitrng-visualizer"](document.querySelector("#b"),ZZXWidgetsCore)')
    g=page.locator('#a');v=page.locator('#b');out=g.locator('[data-bitrng-value]');status=v.locator('[data-brv=status]')
    page.wait_for_function('document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"')
    page.wait_for_function('document.querySelector("[data-brv=status]").textContent==="Demo sample"')
    assert len(out.inner_text())==64
    assert '#950,000' in g.locator('[data-bitrng-network]').inner_text().replace('\u202f',',')
    v.locator('[data-brv=interval]').select_option('0')
    h=out.inner_text();g.locator('[data-bitrng-format]').select_option('base64');assert len(out.inner_text())==44
    g.locator('[data-bitrng-format]').select_option('hex');assert out.inner_text()==h
    g.locator('[data-bitrng-action=copy]').click();assert page.evaluate('copied')==h
    g.locator('[data-bitrng-action=generate]').click();page.wait_for_function('(h)=>document.querySelector("[data-bitrng-value]").textContent!==h&&document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"',arg=h)
    assert page.evaluate('notice.widget')=='bitrng'
    assert status.inner_text()=='Demo sample'
    g.locator('[data-bitrng-action=reveal]').click();assert status.inner_text()=='REVEALED OUTPUT'
    assert 'Actual output' in v.locator('[data-brv=note]').inner_text()
    g.locator('[data-bitrng-action=clear]').click();assert out.inner_text()=='—';assert status.inner_text()!='REVEALED OUTPUT';assert v.locator('[data-brv=size]').inner_text()=='—'
    g.locator('[data-bitrng-engine]').select_option('hash-sha256');g.locator('[data-bitrng-mode]').select_option('double');page.wait_for_function('document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"');assert len(out.inner_text())==64
    g.locator('[data-bitrng-engine]').select_option('polyhedra');g.locator('[data-bitrng-mode]').select_option('d100');page.wait_for_function('document.querySelector("[data-bitrng-value]").textContent.startsWith("d100:")');assert all(1<=int(x)<=100 for x in out.inner_text().split(': ')[1].split(', '));assert g.locator('[data-bitrng-format]').is_disabled()
    g.locator('[data-bitrng-context]').uncheck();page.wait_for_function('document.querySelector("[data-bitrng-network]").textContent==="Disabled"')
    v.locator('[data-brv=sample]').click();page.wait_for_function('document.querySelector("[data-brv=size]").textContent==="8 rolls"');assert v.locator('[data-brv=ones]').inner_text()=='N/A'
    # Check core engines directly, all supported dice modes and known encoding vectors.
    summary=page.evaluate('''async()=>{const m=await import(testModuleURL);const results=[];for(const e of m.listEngines())for(const mode of e.modes){const r=await m.generate({engine:e.id,mode,includeNetwork:false});if(e.id==='polyhedra'){if(r.raw.rolls.length!==8||r.raw.rolls.some(n=>n<1||n>r.raw.sides))throw Error(mode);}else if(r.raw.length!==(mode==='512-bit'?64:32))throw Error(mode);results.push(mode);}const x=new TextEncoder().encode('foo');return {count:results.length,b32:m.render(x,{kind:'base32'}).text,b64:m.render(x,{kind:'base64'}).text,hex:m.render(x,{kind:'hex'}).text};}''')
    assert summary=={'count':17,'b32':'MZXW6','b64':'Zm9v','hex':'666f6f'},summary
    g.locator('[data-bitrng-engine]').select_option('raw');page.wait_for_function('document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"');v.locator('[data-brv=sample]').click();page.wait_for_function('document.querySelector("[data-brv=size]").textContent.endsWith("bytes")');
    canvas=v.locator('canvas');before=canvas.evaluate('e=>e.toDataURL()');v.locator('[data-brv=view]').select_option('histogram');assert canvas.evaluate('e=>e.toDataURL()')!=before
    for width in (280,360,520,960):
        page.evaluate('(w)=>{document.querySelector("#a").style.width=w+"px";document.querySelector("#b").style.width=w+"px"}',width)
        for sel in ('#a','#b'):assert page.locator(sel).evaluate('e=>e.scrollWidth<=e.clientWidth+2'),(sel,width)
    assert all(not k.endswith('output') and not k.endswith('seed') for k in page.evaluate('Array.from(saved.keys())'))
    assert not errors,errors
    b.close()
print('PASS: all 17 engine modes; formats; offline generation; cached context; explicit reveal and clear; dice/byte visualization; compact layout; native CSPRNG. Digest:', 'native Web Crypto' if native else 'Python SHA-256/SHA-512 bridge (insecure test origin only)')
