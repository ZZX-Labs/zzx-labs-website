#!/usr/bin/env python3
"""Regression tests: stdlib inventory plus optional real Chromium browser suite.
Run from merged repo: python tools/widgets/test-zmatrix.py --browser
Requires Python Playwright and Chromium only for --browser.
"""
import argparse, json, os, pathlib, re, shutil, mimetypes
ROOT=pathlib.Path(__file__).resolve().parents[2]
W=ROOT/'__partials/widgets/zmatrix'; E=W/'engines'

def inventory():
    catalog=json.loads((E/'catalog.js').read_text().split('Object.freeze(',1)[1].rsplit(');',1)[0])
    assert len(catalog)==256 and len(list(E.glob('*.json')))==256
    assert len({e['id'] for e in catalog})==256
    assert len({e['engine'] for e in catalog})==8
    for i,e in enumerate(catalog):
        p=json.loads((E/(e['id']+'.json')).read_text()); assert p['schema']==1
        assert e['id'].startswith(f'{i:03}-') and all(p[k]==v for k,v in e.items())
        assert (E/(e['engine']+'.js')).is_file()
        assert len(p['palette'])==3 and all(re.fullmatch(r'#[0-9a-fA-F]{6}',c) for c in [p['background'],*p['palette']])
    for f in ['widget.html','widget.css','widget.js','controller.js']:
        assert (W/f).is_file()
    for f in ['music/modules/hardware.js','__partials/widgets/bitrng-visualizer/engines/entropy.js']:
        assert (ROOT/f).is_file(), 'Install preceding patch: '+f
    print('PASS: 256 JSON presets, 8 spatial engines, shared dependencies')

def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
        page=b.new_page(viewport={'width':1000,'height':1050},reduced_motion='reduce')
        errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        # In-memory fixture: no navigation, actual Chromium Canvas/CSPRNG.
        # Rewrite only module URLs and preset fetches; production files untouched.
        import posixpath
        page.set_content('<div id="slot" style="width:960px;margin:0 auto">'+(W/'widget.html').read_text()+'</div>')
        page.add_style_tag(content='body{background:#101010;margin:0;color:#c0d674;font-family:monospace}')
        page.add_style_tag(path=str(W/'widget.css'))
        fixtures={f.name:json.loads(f.read_text()) for f in E.glob('*.json')}
        page.evaluate('''fixtures=>{const memory=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)}});window.requests=[];window.fetch=async u=>{requests.push(String(u));const p=fixtures[String(u)];return p?{ok:true,json:async()=>structuredClone(p)}:{ok:false,status:404};};}''',fixtures)
        urls={}
        def module(name):
            if name in urls:return urls[name]
            src=(ROOT/name).read_text()
            def replace(m):
                child=posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2]));return m[1]+module(child)+m[3]
            src=re.sub(r"((?:from\s*|import\(\s*)[\"'])(\.[^\"']+)([\"'])",replace,src)
            src=src.replace("new URL(entry.id+'.json',import.meta.url)","entry.id+'.json'")
            urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src);return urls[name]
        controller=module('__partials/widgets/zmatrix/controller.js');index=module('__partials/widgets/zmatrix/engines/index.js')
        page.evaluate('''async u=>{window.testIndex=u.index;const {mountZMatrix}=await import(u.controller);window.mounted=mountZMatrix(document.querySelector('#slot'));}''',{'controller':controller,'index':index})
        page.wait_for_function("document.querySelector('[data-zm=name]').textContent.includes('Depth Tunnel')")
        assert page.evaluate('requests.length')==1
        assert page.locator('[data-zm=status]').inner_text()=='PAUSED'
        canvas=page.locator('canvas'); before=canvas.evaluate('(c)=>c.toDataURL()')
        page.locator('[data-zm=seed]').click();page.wait_for_function('(old)=>document.querySelector("canvas").toDataURL()!==old',arg=before)
        # Every preset rendered at two times, using actual Canvas and native CSPRNG.
        stats=page.evaluate('''async () => {const {presets,loadPreset,createRenderer}=await import(testIndex);const c=document.createElement('canvas');c.width=480;c.height=240;const ctx=c.getContext('2d');const distinct=new Set();let moving=0;for(let i=0;i<presets.length;i++){const p=await loadPreset(i),r=await createRenderer(p);r.draw(ctx,c.width,c.height,0,{...p,head:true});const a=c.toDataURL();distinct.add(a);r.draw(ctx,c.width,c.height,1.8,{...p,head:true});if(c.toDataURL()!==a)moving++;}return {distinct:distinct.size,moving};}''')
        assert stats=={'distinct':256,'moving':256},stats
        page.locator('[data-zm=select]').select_option('63');page.wait_for_function("document.querySelector('[data-zm=name]').textContent.startsWith('063 ·')")
        dial=page.locator('[data-knob=preset]'); dial.focus();dial.press('ArrowRight');page.wait_for_function("document.querySelector('[data-zm=name]').textContent.startsWith('064 ·')")
        # Pointer drag: preset must remain preview-only before release.
        box=dial.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+12,box['y']+box['height']/2-8,steps=4)
        assert '(preview)' in page.locator('[data-zm=name]').inner_text();page.mouse.up();page.wait_for_function("!document.querySelector('[data-zm=name]').textContent.includes('preview') && document.querySelector('[data-zm=message]').textContent==='Spatial renderer ready'")
        page.locator('[data-knob=speed]').focus();page.locator('[data-knob=speed]').press('ArrowRight'); assert page.locator('[data-value=speed]').inner_text().endswith('×')
        state=page.evaluate("JSON.parse(localStorage.getItem('zzx.zmatrix.v3'))");assert state['preset']!=64
        for knob in ('depth','trail'):
            old=canvas.evaluate('(c)=>c.toDataURL()')
            page.locator(f'[data-knob={knob}]').focus();page.locator(f'[data-knob={knob}]').press('ArrowRight')
            assert canvas.evaluate('(c)=>c.toDataURL()')!=old,knob
        page.locator('[data-zm=bold]').click(); assert page.locator('[data-zm=bold]').get_attribute('aria-pressed')=='true'
        page.locator('[data-zm=head]').click(); assert page.locator('[data-zm=head]').get_attribute('aria-pressed')=='false'
        for width in (280,360,520,960):
            page.locator('#slot').evaluate('(el,w)=>el.style.width=w+"px"',width);page.wait_for_timeout(60)
            assert page.locator('.zzx-zmatrix').evaluate('(el)=>el.scrollWidth<=el.clientWidth+2'),width
        page.locator('[data-zm=run]').click();page.locator('[data-zm=screen]').scroll_into_view_if_needed();page.wait_for_function("document.querySelector('[data-zm=status]').textContent==='LIVE'")
        before=canvas.evaluate('(c)=>c.toDataURL()');page.wait_for_function('(old)=>document.querySelector("canvas").toDataURL()!==old',arg=before)
        page.locator('#slot').evaluate('(el)=>el.style.display="none"');page.wait_for_function("document.querySelector('[data-zm=status]').textContent==='STANDBY'");still=canvas.evaluate('(c)=>c.toDataURL()');page.wait_for_timeout(150);assert canvas.evaluate('(c)=>c.toDataURL()')==still
        page.locator('#slot').evaluate('(el)=>el.style.display=""');page.locator('[data-zm=screen]').scroll_into_view_if_needed();page.wait_for_function("document.querySelector('[data-zm=status]').textContent==='LIVE'")
        page.locator('[data-zm=run]').click();page.wait_for_function("document.querySelector('[data-zm=status]').textContent==='PAUSED'")
        page.locator('[data-zm=bold]').click();page.locator('[data-zm=head]').click();page.locator('[data-zm=select]').select_option('0');page.wait_for_function("document.querySelector('[data-zm=name]').textContent.startsWith('000 ·')")
        if os.environ.get('ZMATRIX_SCREENSHOT'):page.locator('.zzx-zmatrix').screenshot(path=os.environ['ZMATRIX_SCREENSHOT'])
        assert not errors,errors
        b.close();print('PASS: 256/256 distinct sampled frames, 256/256 moving, lazy loading, rotary, pause, hidden suspension, responsive layout')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--browser',action='store_true');a=p.parse_args();inventory();
    if a.browser:browser()
