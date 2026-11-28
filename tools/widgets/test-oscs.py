#!/usr/bin/env python3
"""Tests using actual Chromium Canvas and Web Audio; no live mic requested.
Requires Python Playwright and Chromium. Run from merged repository.
"""
import pathlib, os, re, posixpath, shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; W=ROOT/'__partials/widgets/zzx-oscs'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':1080,'height':1150},reduced_motion='reduce');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(content='body{background:#101010;color:#c0d674;margin:0;font-family:monospace}');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''()=>{const m=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}})}''')
 urls={}
 def module(name):
  if name in urls:return urls[name]
  src=(ROOT/name).read_text()
  src=re.sub(r'((?:from\s*|import\(\s*)["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
  urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src);return urls[name]
 prefix='__partials/widgets/zzx-oscs/'
 mods={k:module(prefix+'engines/'+k+'.js') for k in ('signal','measure','fft','config','audio')};mods['controller']=module(prefix+'controller.js')
 page.evaluate('''async m=>{window.mods=m;const {mountOSCS}=await import(m.controller);window.oscs=mountOSCS(document.querySelector('#slot'));}''',mods)
 stats=page.evaluate('''async()=>{const {acquire}=await import(mods.signal),{measure,triggerIndex}=await import(mods.measure),{spectrum}=await import(mods.fft),{defaults}=await import(mods.config);const rate=48000, n=4800, a=acquire(defaults,0,0,rate,n),m=measure(a,rate);let f=spectrum(Float64Array.from({length:4096},(_,i)=>Math.sin(2*Math.PI*128*i/4096)),rate);return {m,peak:f.peakHz,db:f.peakDb,trigger:triggerIndex([-1,-.2,.2,1],0,'rising',1,4),fall:triggerIndex([1,.2,-.2,-1],0,'falling',1,4)};}''')
 assert abs(stats['m']['rms']-2**-.5)<1e-5 and abs(stats['m']['hz']-1000)<1e-5,stats
 assert stats['peak']==1500 and abs(stats['db'])<1e-4 and stats['trigger']==stats['fall']==2,stats
 assert page.locator('[data-read=freq]').inner_text().startswith('1000'),page.locator('[data-read=freq]').inner_text()
 page.locator('[data-mode=meter]').click();assert page.locator('[data-read=rms]').inner_text().startswith('0.7071')
 page.locator('[data-mode=spectrum]').click();assert 'bin' in page.locator('[data-read=freq]').inner_text()
 for i in range(16):
  page.locator('[data-os=presetSelect]').select_option(str(i));assert page.locator('[data-os=presetName]').inner_text().startswith(f'{i:02}')
 page.locator('[data-os=presetSelect]').select_option('0');dial=page.locator('[data-knob=frequency]');dial.focus();dial.press('ArrowRight');assert page.locator('[data-value=frequency]').inner_text()=='2000 Hz'
 box=dial.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+20,box['y']+box['height']/2-10,steps=4);page.mouse.up();assert page.locator('[data-value=frequency]').inner_text()!='2000 Hz'
 page.locator('[data-os=presetSelect]').select_option('0');page.locator('[data-os=arm]').click();assert page.locator('[data-read=trigger]').inner_text()=='CAPTURED'
 page.locator('[data-os=presetSelect]').select_option('10');assert page.locator('[data-read=rms]').inner_text().startswith('3.0000')
 page.locator('[data-os=presetSelect]').select_option('0');page.locator('[data-os=tone]').click();page.wait_for_function("document.querySelector('[data-os=tone]').getAttribute('aria-pressed')==='true'");page.locator('[data-os=stop]').click();assert page.locator('[data-os=tone]').get_attribute('aria-pressed')=='false'
 for w in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',w);page.wait_for_timeout(60);assert page.locator('.zzx-oscs').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),w
 page.locator('[data-os=run]').click();page.locator('[data-os=screen]').scroll_into_view_if_needed();page.wait_for_function("document.querySelector('[data-os=status]').textContent==='SIM LIVE'");page.locator('#slot').evaluate('e=>e.style.display="none"');page.wait_for_function("document.querySelector('[data-os=status]').textContent==='STANDBY'");page.locator('#slot').evaluate('e=>e.style.display=""');page.locator('[data-os=screen]').scroll_into_view_if_needed();page.wait_for_function("document.querySelector('[data-os=status]').textContent==='SIM LIVE'");page.locator('[data-os=run]').click()
 if os.getenv('OSCS_SCREENSHOT'):page.locator('.zzx-oscs').screenshot(path=os.environ['OSCS_SCREENSHOT'])
 assert not errors,errors
 print('PASS: numeric RMS/frequency/FFT/trigger references, 16 presets, scope/spectrum/meter, pointer/keyboard, single capture, native Web Audio tone start/stop, responsive layout, suspension')
 b.close()
