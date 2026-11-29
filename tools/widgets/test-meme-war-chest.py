#!/usr/bin/env python3
"""Real Chromium raster decoding/controls with fixture shared-bus envelopes; no live requests."""
import io,json,os,pathlib,posixpath,re,shutil,base64
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/meme-war-chest/'; W=ROOT/P
# Original synthetic raster fixtures, no third-party artwork.
frames=[]
for x in (12,58,104):
 im=Image.new('RGB',(160,96),'#111111');d=ImageDraw.Draw(im);d.rectangle((5,5,154,90),outline='#414141',width=2);d.rectangle((x,32,x+34,66),fill='#c0d674');d.text((10,12),'MEME TEST FIXTURE',fill='#e6a42b');frames.append(im)
f=io.BytesIO();frames[0].save(f,format='GIF',save_all=True,append_images=frames[1:],duration=180,loop=0);raw=f.getvalue()
rasters={}
for ext,fmt in [('png','PNG'),('jpg','JPEG'),('jpeg','JPEG'),('webp','WEBP')]:
 f=io.BytesIO();frames[0].save(f,format=fmt);rasters[ext]=f.getvalue()
f=io.BytesIO();frames[0].save(f,format='WEBP',save_all=True,append_images=frames[1:],duration=180,loop=0,lossless=True);animated_webp=f.getvalue()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':1400},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:520px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''()=>{const store={};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v}});window.saved=store;window.remote=[{collection:'meme-war-chest',id:'a',title:'Fixture Alpha',url:'https://fixture.invalid/media/meme-war-chest/Alpha/a.gif?v=1',bytes:100},{collection:'meme-war-chest',id:'b',title:'Fixture Beta',url:'https://fixture.invalid/media/meme-war-chest/Beta/b.gif'},{collection:'gif-war-chest',title:'Wrong collection',url:'https://fixture.invalid/a.gif'},{collection:'meme-war-chest',title:'Unsafe',url:'javascript:alert(1)'}];window.calls={media:0,refresh:0,unsub:0};window.bus={media(){calls.media++},subscribe(root,fn){window.emit=fn;return()=>calls.unsub++},refresh(){calls.refresh++}};window.publish=(status='online',items=remote,at=Date.now())=>emit({data:{media:{status:'online',at,value:{online:status==='online',sources:[{name:'Fixture gateway',status,items:status==='online'?items:[]}]}}}});window.requests=[];window.fetch=async u=>{requests.push(String(u));throw Error('unexpected fetch')};}''')
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src);urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.control=m.mountMeme(document.querySelector('.zzx-meme-chest'),bus,'https://fixture.invalid/');}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-mw='+k+']');sel=lambda k:page.locator('[data-select='+k+']');dial=lambda k:page.locator('[data-knob='+k+']');
 assert page.evaluate('calls.media')==1;page.evaluate('publish()');assert q('count').inner_text()=='1 / 2 matches · 2 catalog items';assert q('title').inner_text()=='Fixture Alpha';assert q('image').get_attribute('src') is None
 page.locator('.mw-direct summary').click();sel('category').select_option(label='Beta');assert q('title').inner_text()=='Fixture Beta';q('star').click();assert q('star').inner_text()=='Favorited';assert 'Fixture gateway' in page.evaluate('JSON.stringify(saved)');assert '?v=' not in page.evaluate('JSON.stringify(saved)');q('only').click();sel('category').select_option('0');assert '1 / 1 matches' in q('count').inner_text();q('only').click();page.evaluate('publish("offline")');assert 'Sources offline' in q('status').inner_text();assert '2 catalog items' in q('count').inner_text();q('refresh').click();assert page.evaluate('calls.refresh')==1
 page.evaluate('publish("online", [remote[0]])');assert '1 catalog items' in q('count').inner_text();assert q('title').inner_text()=='Fixture Alpha';assert page.evaluate('requests.length')==0
 # actual local animated GIF decoding, invalid header rejection, and no fetch
 q('files').set_input_files([{'name':'fixture-01.gif','mimeType':'image/gif','buffer':raw},{'name':'fixture-02.gif','mimeType':'image/gif','buffer':raw},{'name':'invalid.gif','mimeType':'image/gif','buffer':b'not a gif file at all'}]);page.wait_for_function('document.querySelector("[data-mw=status]").textContent.includes("Imported 2")');assert 'rejected 1' in q('status').inner_text();assert q('title').inner_text()=='fixture-01.gif';q('play').click();page.wait_for_function('document.querySelector("[data-mw=image]").naturalWidth===160 && !document.querySelector("[data-mw=image]").hidden');assert q('image').get_attribute('src').startswith('blob:');frames_seen={q('image').screenshot() for _ in range(8)};assert len(frames_seen)>1,'GIF should animate';q('play').click();assert q('image').get_attribute('src') is None;assert q('poster').is_visible();q('restart').click();page.wait_for_function('!document.querySelector("[data-mw=image]").hidden');old=q('image').get_attribute('src');page.evaluate('publish()');assert q('image').get_attribute('src')==old;q('next').click();assert q('title').inner_text()=='fixture-02.gif';q('shuffle').click();q('next').click();assert q('title').inner_text()=='fixture-01.gif';q('shuffle').click()
 # native keyboard and pointer rotary control
 sel('fit').select_option('1');assert q('image').evaluate('e=>e.style.objectFit')=='cover';dial('fit').press('ArrowRight');assert q('image').evaluate('e=>e.style.objectFit')=='scale-down';sel('fit').select_option('0');r=dial('dwell').bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+35,y-35,steps=4);page.mouse.up();assert int(sel('dwell').input_value())>2
 # accelerate only the slideshow timer to exercise actual slideshow navigation
 page.evaluate('''()=>{const old=setTimeout;window.setTimeout=(fn,ms,...a)=>old(fn,ms===5000?100:ms,...a)}''');sel('dwell').select_option('0');first=q('title').inner_text();q('auto').click();page.wait_for_function('(t)=>document.querySelector("[data-mw=title]").textContent!==t',arg=first);q('auto').click();page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_function('!document.querySelector("[data-mw=image]").hasAttribute("src")');page.locator('#slot').evaluate('e=>e.hidden=false');page.wait_for_function('!document.querySelector("[data-mw=image]").hidden');q('play').click();
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-meme-chest').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="520px"');page.locator('.mw-direct summary').click();q('play').click();page.wait_for_function('!document.querySelector("[data-mw=image]").hidden');q('play').click();
 if os.getenv('MEME_SCREENSHOT'):page.locator('.zzx-meme-chest').screenshot(path=os.environ['MEME_SCREENSHOT'])
 # Independently decode all static formats and animated WebP, reject wrong magic and dimensions.
 import struct
 oversized=bytearray(rasters['png']);oversized[16:24]=struct.pack('>II',100000,100000)
 payload=[{'name':'static.'+ext,'mimeType':'application/octet-stream','buffer':data} for ext,data in rasters.items()]
 payload += [{'name':'animated.webp','mimeType':'image/webp','buffer':animated_webp},{'name':'wrong.png','mimeType':'image/png','buffer':raw},{'name':'huge.png','mimeType':'image/png','buffer':bytes(oversized)}]
 q('files').set_input_files(payload);page.wait_for_function('document.querySelector("[data-mw=status]").textContent.includes("Imported 5")');assert 'rejected 2' in q('status').inner_text();page.locator('.mw-direct summary').click();
 for fmt,expected in [('PNG','static.png'),('JPEG','static.jpeg'),('WebP','animated.webp'),('GIF','fixture-01.gif')]:
  sel('format').select_option(label=fmt);assert q('title').inner_text()==expected,(fmt,q('title').inner_text());
  if q('play').inner_text()=='Show':q('play').click()
  page.wait_for_function('!document.querySelector("[data-mw=image]").hidden && document.querySelector("[data-mw=image]").naturalWidth===160');assert q('status').inner_text().startswith('Displaying '+fmt)
  if fmt=='WebP':
   assert len({q('image').screenshot() for _ in range(8)})>1,'WebP should animate'
   sel('item').select_option(label='static.webp');page.wait_for_function('!document.querySelector("[data-mw=image]").hidden');assert q('image').evaluate('e=>e.naturalWidth')==160
  if fmt=='JPEG':
   sel('item').select_option(label='static.jpg');page.wait_for_function('!document.querySelector("[data-mw=image]").hidden');assert q('image').evaluate('e=>e.naturalWidth')==160
  q('play').click()
 sel('format').select_option('0');q('clear').click();assert '2 catalog items'  in q('count').inner_text();assert page.evaluate('requests.length')==0;page.locator('#slot').evaluate('e=>e.remove()');page.wait_for_function('calls.unsub===1');assert not errors,errors;b.close();print('PASS: shared bus, catalog isolation, favorites, categories, format filters, PNG/JPEG/GIF/WebP decoding, GIF/WebP animation, signature/dimension rejection, stop/restart, shuffle, timer, visibility, rotary, responsive, cleanup')
