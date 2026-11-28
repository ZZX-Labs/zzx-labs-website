#!/usr/bin/env python3
"""Offline browser regression: real Canvas and native getRandomValues; when secure
origin navigation is unavailable, Python hashlib/HMAC supply test-only digests.
No Node/npm or network. Test on HTTPS separately for native subtle verification.
"""
from pathlib import Path
import hashlib,hmac,json,os,re,posixpath
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]/'__partials/widgets'
V=ROOT/'bitrng-visualizer/engines'
files=sorted(V.glob('*.json'));assert len(files)==256
presets={p.stem:json.loads(p.read_text()) for p in files}
assert all(k==v['id'] for k,v in presets.items())
assert len({v['engine'] for v in presets.values()})==16
assert all(sum(x['engine']==v['engine'] for x in presets.values())==16 for v in presets.values())
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1200,'height':1200});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<div id="a" style="width:960px">'+(ROOT/'bitrng/widget.html').read_text()+'</div><div id="b" style="width:960px">'+(ROOT/'bitrng-visualizer/widget.html').read_text()+'</div>')
    page.add_style_tag(content='body{background:#0b0b0b;color:#c0d674;font-family:monospace}.btc-card{padding:8px;border:1px solid #333}*{box-sizing:border-box}')
    for w in ['bitrng','bitrng-visualizer']:page.add_style_tag(path=str(ROOT/w/'widget.css'))
    native=page.evaluate('!!crypto.subtle')
    if not native:
        page.expose_function('digestTest',lambda alg,data:list(hashlib.new(alg.lower().replace('-',''),bytes(data)).digest()))
        page.expose_function('hmacTest',lambda alg,key,data:list(hmac.new(bytes(key),bytes(data),alg.lower().replace('-','')).digest()))
    page.evaluate('''(presets)=>{if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{digest:async(a,b)=>Uint8Array.from(await digestTest(a,Array.from(new Uint8Array(b.buffer??b,b.byteOffset??0,b.byteLength)))).buffer,importKey:async(f,k,a)=>({key:Array.from(k),alg:a.hash}),sign:async(a,k,b)=>Uint8Array.from(await hmacTest(k.alg,k.key,Array.from(b))).buffer}});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)}});window.saved=mem;window.hooks={};window.ZZXWidgetsCore={onMount:(id,fn)=>hooks[id]=fn};window.confirm=()=>true;window.ZZXMempoolLive={current:()=>({fetchedAt:Date.now(),snapshot:{tipHeight:950000,mempool:{count:1234}}})};window.ZZXAudioAlert={notify:e=>{window.notice=e}};Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}});window.fetch=async u=>{const k=String(u).replace(/\\.json$/,'');if(!presets[k])throw Error('Unexpected fetch: '+u);return {ok:true,json:async()=>structuredClone(presets[k])}};}''',presets)
    urls={}
    def module(name):
        if name in urls:return urls[name]
        src=(ROOT/name).read_text()
        def replace(m):
            child=posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2]));return m[1]+module(child)+m[3]
        src=re.sub(r'((?:from\s*|import\(\s*)[\'\"])(\.[^\'\"]+)([\'\"])',replace,src)
        src=src.replace("new URL(id+'.json',import.meta.url)","id+'.json'") # fixture-only URL mapping
        urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src);return urls[name]
    service=module('bitrng/service.js');viz=module('bitrng-visualizer/engines/index.js');ana=module('bitrng-visualizer/engines/analysis.js');ent=module('bitrng-visualizer/engines/entropy.js')
    page.evaluate('(u)=>window.testModules=u',{'service':service,'viz':viz,'ana':ana,'ent':ent})
    summary=page.evaluate('''async()=>{const m=await import(testModules.service),v=await import(testModules.viz);const results=[];for(const e of m.listEngines())for(const mode of e.modes){const r=await m.generate({engine:e.id,mode,count:12,sides:777,includeNetwork:false});if(e.id==='polyhedra'){if(r.raw.rolls.length!==12||r.raw.rolls.some(n=>n<r.raw.min||n>r.raw.max))throw Error(mode);}else{const n=e.id.startsWith('raw')?parseInt(mode)/8:e.id==='hmac'?parseInt(mode.slice(4))/8:parseInt(e.id.slice(-3))/8;if(r.raw.length!==n)throw Error(e.id+' '+mode);}results.push(mode);}const x=new TextEncoder().encode('foo'),formats=Object.fromEntries(['hex','base32','base64','base64url','binary','decimal','octal'].map(k=>[k,m.render(x,{kind:k}).text]));const c=document.createElement('canvas');c.width=240;c.height=160;const ctx=c.getContext('2d');let count=0;const distinct=new Set();for(const p of v.presets){const cfg=await v.loadPreset(p.id),draw=await v.createEngine(cfg,crypto.getRandomValues(new Uint8Array(64)));ctx.clearRect(0,0,240,160);draw(ctx,240,160,.6);const a=c.toDataURL();draw(ctx,240,160,1.4);const b=c.toDataURL();if(a===b)throw Error('Frozen preset '+p.id);distinct.add(b);count++;}return {count:results.length,presets:count,distinct:distinct.size,formats};}''')
    print(summary,flush=True)
    assert summary['count']==48,summary
    assert summary['presets']==256 and summary['distinct']==256
    assert summary['formats']=={'hex':'666f6f','base32':'MZXW6','base64':'Zm9v','base64url':'Zm9v','binary':'011001100110111101101111','decimal':str(int.from_bytes(b'foo','big')),'octal':oct(int.from_bytes(b'foo','big'))[2:]}
    # actual known hash/HMAC vectors against Python, including legacy double SHA-256.
    outputs=page.evaluate('''async()=>{const m=await import(testModules.service);const seed=new Uint8Array(64).fill(1),out={};for(const n of [256,384,512]){for(const mode of ['single','double','triple'])out[n+mode]=m.render(await m.getEngine('hash-sha'+n).run({mode,entropyBytes:seed})).text;out['hmac'+n]=m.render(await m.getEngine('hmac').run({mode:'SHA-'+n,entropyBytes:seed})).text;}return out;}''')
    for n in [256,384,512]:
        seed=bytes([1])*64;alg='sha'+str(n);x=seed
        for mode in ['single','double','triple']:
            x=hashlib.new(alg,x).digest();assert outputs[str(n)+mode]==x.hex()
        assert outputs['hmac'+str(n)]==hmac.new(seed,('zzx-labs.bitrng.hmac.v1|SHA-'+str(n)).encode(),alg).hexdigest()
    for name in ['bitrng','bitrng-visualizer']:
        code=(ROOT/name/'widget.js').read_text()
        if name=='bitrng':code=code.replace('import(resolveLocal("service.js", core))','import(testModules.service)')
        else:
            for path,key in [('../bitrng/service.js','service'),('engines/index.js','viz'),('engines/analysis.js','ana'),('engines/entropy.js','ent')]:code=code.replace(f"import(local('{path}'))",f'import(testModules.{key})')
        page.add_script_tag(content=code)
    page.evaluate('hooks.bitrng(document.querySelector("#a"),ZZXWidgetsCore);hooks["bitrng-visualizer"](document.querySelector("#b"),ZZXWidgetsCore)')
    g=page.locator('#a');v=page.locator('#b');out=g.locator('[data-bitrng-value]');cv=v.locator('canvas');cv.scroll_into_view_if_needed()
    page.wait_for_function('document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"');assert len(out.inner_text())==64
    h=out.inner_text();g.locator('[data-bitrng-format]').select_option('base64');assert len(out.inner_text())==44
    g.locator('[data-bitrng-format]').select_option('hex');assert out.inner_text()==h
    g.locator('[data-bitrng-action=copy]').click();assert page.evaluate('copied')==h
    assert '950,000' in g.locator('[data-bitrng-network]').inner_text()
    g.locator('[data-bitrng-action=generate]').click();page.wait_for_function('(h)=>document.querySelector("[data-bitrng-value]").textContent!==h&&document.querySelector("[data-bitrng-state]").dataset.bitrngState==="ready"',arg=h)
    assert page.evaluate('notice.widget')=='bitrng'
    page.wait_for_function('document.querySelector("[data-brv=size]").textContent==="64 bytes"')
    assert v.locator('[data-brv=preset] option').count()==256
    v.locator('[data-brv=interval]').select_option('0');
    # Explicit reveal requires a rendered, onscreen visualizer. Invoke the actual
    # button handler while both roots fit the test viewport, avoiding auto scroll.
    page.evaluate('document.querySelector("[data-bitrng-action=reveal]").click()');assert v.locator('[data-brv=status]').inner_text()=='REVEALED OUTPUT'
    page.evaluate('document.querySelector("[data-bitrng-action=clear]").click()');assert out.inner_text()=='—';assert v.locator('[data-brv=size]').inner_text()=='—'
    v.locator('[data-brv=view]').select_option('live');v.locator('[data-brv=sample]').click();page.wait_for_function('document.querySelector("[data-brv=size]").textContent==="64 bytes"')
    a=cv.evaluate('e=>e.toDataURL()');page.wait_for_timeout(250);assert cv.evaluate('e=>e.toDataURL()')!=a
    v.locator('[data-brv=pause]').click();a=cv.evaluate('e=>e.toDataURL()');page.wait_for_timeout(250);assert cv.evaluate('e=>e.toDataURL()')==a
    v.locator('[data-brv=pause]').click();v.locator('[data-brv=preset]').select_option(files[-1].stem);page.wait_for_function('(n)=>document.querySelector("[data-brv=engine]").textContent.includes(n)',arg=presets[files[-1].stem]['name'])
    v.locator('[data-brv=clear]').click();assert v.locator('[data-brv=size]').inner_text()=='—'
    g.locator('[data-bitrng-engine]').select_option('polyhedra');g.locator('[data-bitrng-mode]').select_option('custom');g.locator('[data-bitrng-count]').fill('25');g.locator('[data-bitrng-sides]').fill('777');g.locator('[data-bitrng-sides]').press('Tab');page.wait_for_function('document.querySelector("[data-bitrng-value]").textContent.startsWith("d777:")');assert len(out.inner_text().split(': ')[1].split(', '))==25
    v.locator('[data-brv=view]').select_option('dice');cv.scroll_into_view_if_needed();page.wait_for_function('document.querySelector("[data-brv=size]").textContent==="25 rolls"')
    for width in [280,360,520,960]:
        page.evaluate('(w)=>{for(const id of ["a","b"])document.getElementById(id).style.width=w+"px"}',width)
        for selector in ['#a','#b']:assert page.locator(selector).evaluate('e=>e.scrollWidth<=e.clientWidth+2'),(selector,width)
    assert all(not k.endswith('output') and not k.endswith('seed') for k in page.evaluate('Array.from(saved.keys())'))
    assert not errors,errors
    browser.close()
print('PASS: 256 JSON presets and real Canvas rendering; generator modes and known digest/HMAC vectors; controls and responsive layout. Digest implementation:', 'native' if native else 'Python test-only bridge')
