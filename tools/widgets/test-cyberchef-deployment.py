#!/usr/bin/env python3
"""Browser acceptance suite. Python Playwright + Chromium required."""
import pathlib, hashlib, hmac, os, shutil, threading, functools, http.server
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
W=ROOT/'__partials/widgets/cyberchef-widget'
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':1100,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  # Use a routed document so production module paths and dedicated workers are real.
  base=origin+'/__partials/widgets/cyberchef-widget/'
  page.route(origin+'/fixture',lambda route:route.fulfill(content_type='text/html',body='<body style="background:#101010;margin:10px"><div id="slot" style="width:960px;margin:auto">'+(W/'widget.html').read_text()+'</div><link rel="stylesheet" href="'+base+'widget.css"><script>window.ZZXWidgetsCore={onMount:(id,fn)=>fn(document.querySelector("#slot"))}</script><script src="'+base+'widget.js"></script>'))
  page.goto(origin+'/fixture');page.wait_for_function("document.querySelector('[data-cc=status]').textContent==='Local engine ready'",timeout=5000)
  vectors=[]
  for data in (b'',b'abc',bytes(range(256)),b'a'*136,b'a'*137):
   for n in (224,256,384,512): vectors.append([list(data),n,False,n//8,getattr(hashlib,f'sha3_{n}')(data).hexdigest()])
   for n in (128,256): vectors.append([list(data),n,True,200,getattr(hashlib,f'shake_{n}')(data).hexdigest(200)])
  assert page.evaluate('''async ([base,vectors])=>{const {sha3}=await import(base+'engines/sha3.js');return vectors.every(([b,n,s,l,h])=>Array.from(sha3(Uint8Array.from(b),n,s,l),x=>x.toString(16).padStart(2,'0')).join('')===h)}''',[base,vectors])
  q=lambda k:page.locator('[data-cc='+k+']')
  q('input').fill('abc');q('operation').select_option('1');dial=page.locator('[data-knob=macro]');dial.focus();dial.press('ArrowRight');assert '384' in q('selected').inner_text();q('run').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')");assert q('output').input_value()==hashlib.sha3_384(b'abc').hexdigest()
  q('category').select_option('1');q('operation').select_option('0');q('add').click();q('operation').select_option('1');q('add').click();q('run').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')");assert q('output').input_value()=='abc'
  q('clear').click();assert not q('input').input_value() and not q('output').input_value();q('category').select_option('0');q('operation').select_option('0');q('input').fill('abc');q('run').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')");assert q('output').input_value()==hashlib.sha256(b'abc').hexdigest()
  q('operation').select_option('4');page.locator('[data-arg=0]').fill('key');page.locator('[data-arg=0]').press('Tab');q('run').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')");assert q('output').input_value()==hmac.new(b'key',b'abc',hashlib.sha256).hexdigest()
  for w in (280,360,520,960):
   page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',w);assert page.locator('.zzx-chef').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),w
  q('category').select_option('0');q('operation').select_option('1');q('input').fill('abc');q('run').click();page.wait_for_function("document.querySelector('[data-cc=status]').textContent.startsWith('Complete')")
  if os.getenv('CHEF_SCREENSHOT'):page.locator('.zzx-chef').screenshot(path=os.environ['CHEF_SCREENSHOT'])
  assert not errors,errors
  print('PASS: 30 SHA3/SHAKE reference vectors, SHA2 Web Crypto, worker execution, macro keyboard, chained recipes, clear, responsive layout')
  browser.close()
finally: server.shutdown()
