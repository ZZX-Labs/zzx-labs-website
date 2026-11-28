#!/usr/bin/env python3
"""Chromium chat UI with intercepted inference and speech APIs; local bridge tests."""
import importlib.util,json,os,pathlib,posixpath,re,shutil
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]; P='__partials/widgets/zira-ai/'; W=ROOT/P
spec=importlib.util.spec_from_file_location('bridge',ROOT/'tools/widgets/zira-local-bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
import io
origin='http://127.0.0.1:8000'; requests=[]
app=bridge.create_app(['test-model'],origin,lambda v: requests.append(v) or 'Test reply');payload={'agent':'zira-ai','messages':[{'role':'user','content':'Test'}]}
def call(data=payload,source=origin,method='POST'):
 raw=json.dumps(data).encode();result={}
 def start(status,headers):result.update(status=int(status.split()[0]),headers=dict(headers))
 result['body']=b''.join(app({'PATH_INFO':'/api/zira-ai','HTTP_ORIGIN':source,'HTTP_HOST':'127.0.0.1:8767','REQUEST_METHOD':method,'CONTENT_TYPE':'application/json','CONTENT_LENGTH':str(len(raw)),'wsgi.input':io.BytesIO(raw)},start));return result
assert call(source='https://other.invalid')['status']==403
assert call({**payload,'model':'other'})['status']==400
assert call({**payload,'messages':[{'role':'system','content':'bad'}]})['status']==400
r=call();assert r['status']==200 and json.loads(r['body'])['reply']=='Test reply' and requests[0]['model']=='test-model' and r['headers']['Cache-Control']=='no-store'
assert call(method='OPTIONS')['status']==204
assert call({**payload,'agent':'bean'})['status']==400
try:
 bridge.create_app(['test-model'],'https://public.invalid')
except ValueError:pass
else:raise AssertionError('nonloopback origin accepted')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1000,'height':1400},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(5000)
 page.set_content('<body style="background:#101010;margin:10px"><div id="slot" style="width:480px;margin:auto">'+(W/'widget.html').read_text()+'</div>');page.add_style_tag(path=str(W/'widget.css'))
 page.evaluate('''()=>{window.calls=[];window.fail=false;window.slow=false;window.legacy=false;window.bad=false;window.other=false;window.speechLog=[];window.fixture={fetch:async(u,o)=>{const url=new URL(u);calls.push({url:url.href,body:o.body?JSON.parse(o.body):null});if(url.pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({agents:{"zira-ai":legacy?'/api/zira-ai':{endpoint:other?'/api/other':'/api/zira-ai',models:['model-a','model-b']}}}));if(slow)await new Promise(r=>setTimeout(r,150));if(fail)return new Response('',{status:503});return new Response(JSON.stringify(bad?{reply:42}:legacy?{reply:'Legacy reply only'}:{reply:'Fixture reply <script>bad()</script>',sources:[{url:'https://example.invalid/report',title:'Fixture source',publisher:'Test publisher',excerpt:'<script>literal</script>'},{url:'https://example.invalid/report',title:'Duplicate'},{url:'javascript:alert(1)'},{url:'https://user:pass@example.invalid/'}]}));},speechSynthesis:{speaking:false,pending:false,getVoices:()=>[{name:'Local voice',lang:'en-US',localService:true,voiceURI:'local'},{name:'Cloud voice',lang:'en-US',localService:false,voiceURI:'remote'}],addEventListener(){},speak(u){speechLog.push([u.voice.name,u.rate,u.pitch,u.volume]);this.speaking=true;window.lastU=u;},cancel(){this.speaking=false;}},SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},SpeechRecognition:class{start(){window.lastR=this;}abort(){window.abortedSpeech=true;}},addEventListener:window.addEventListener.bind(window)};}''')
 urls={}
 def module(name):
  if name not in urls:
   src=(ROOT/name).read_text();src=re.sub(r'(from\s*["\'])(\.[^"\']+)(["\'])',lambda m:m[1]+module(posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2])))+m[3],src)
   urls[name]=page.evaluate('s=>URL.createObjectURL(new Blob([s],{type:"text/javascript"}))',src)
  return urls[name]
 page.evaluate('''async u=>{const m=await import(u);window.ctrl=m.mountZira(document.querySelector('.zzx-zira-ai'),new URL('https://fixture.invalid/__partials/widgets/zira-ai/'),fixture);}''',module(P+'controller.js'))
 q=lambda k:page.locator('[data-zira-ai='+k+']');wait=lambda s:page.wait_for_function('(s)=>document.querySelector("[data-zira-ai=state]").textContent===s',arg=s)
 assert page.evaluate('calls.length')==0 and q('send').is_disabled() and q('mic').is_disabled();q('connect').click();wait('CONFIGURED')
 page.locator('.zzx-zira-ai details summary').click();page.locator('[data-select=model]').select_option(label='model-b');page.locator('[data-select=context]').select_option(label='1')
 q('input').fill('First');q('send').click();wait('REPLIED');assert q('turns').inner_text()=='1 turn' and q('chat').locator('script').count()==0 and page.evaluate('calls.at(-1).body.model')=='model-b' and page.evaluate('calls.at(-1).body.agent')=='zira-ai'
 assert q('chat').locator('a').count()==1 and q('chat').locator('a').get_attribute('href')=='https://example.invalid/report';assert q('chat').locator('summary').inner_text()=='1 backend-supplied reference(s) — unverified';q('input').fill('Second');q('input').press('Control+Enter');wait('REPLIED');assert page.evaluate('calls.at(-1).body.messages.length')==3;assert page.evaluate('calls.at(-1).body.messages.every(m=>Object.keys(m).sort().join()==="content,role")')
 q('input').fill('Third');page.evaluate('fail=true');q('send').click();wait('ERROR');assert q('input').input_value()=='Third' and q('turns').inner_text()=='2 turns';page.evaluate('fail=false;bad=true');q('send').click();wait('ERROR');assert q('turns').inner_text()=='2 turns';page.evaluate('bad=false;slow=true');q('send').click();q('cancel').click();wait('CANCELLED');page.wait_for_timeout(250);assert q('turns').inner_text()=='2 turns' and q('input').input_value()=='Third'
 page.evaluate('slow=false');q('send').click();wait('REPLIED');assert q('turns').inner_text()=='3 turns';assert page.evaluate('calls.at(-1).body.messages.map(x=>x.content)[0]')=='Second'
 d=page.locator('[data-knob=rate]');d.focus();d.press('ArrowRight');assert page.locator('[data-read=rate]').inner_text()=='1.25';box=d.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+30,y-30,steps=5);page.mouse.up();assert float(page.locator('[data-read=rate]').inner_text())>1.25
 q('speak').click();assert page.evaluate('speechLog.at(-1)[0]')=='Local voice';q('stop').click();q('remote').check();page.locator('[data-select=voice]').select_option(label='Cloud voice (en-US) / remote');q('speak').click();assert page.evaluate('speechLog.at(-1)[0]')=='Cloud voice';q('stop').click();q('remote').uncheck();assert page.locator('[data-select=voice] option').count()==1
 q('consent').check();q('mic').click();page.evaluate('''()=>{const x=[{transcript:'Dictated test'}];x.isFinal=true;lastR.onresult({results:[x]});lastR.onend();}''');assert q('input').input_value()=='Dictated test';assert q('turns').inner_text()=='3 turns';q('mic').click();page.locator('#slot').evaluate('e=>e.hidden=true');page.wait_for_timeout(100);assert page.evaluate('abortedSpeech');page.locator('#slot').evaluate('e=>e.hidden=false')
 with page.expect_download() as dl:q('export').click()
 export=json.loads(pathlib.Path(dl.value.path()).read_text());assert export['agent']=='zira-ai' and len(export['messages'])==6 and dl.value.suggested_filename=='zira-ai-conversation.json' and len(export['messages'][1]['sources'])==1
 page.evaluate('legacy=true');q('connect').click();wait('CONFIGURED');assert page.locator('[data-knob=model]').is_disabled();q('send').click();wait('REPLIED');assert not page.evaluate('"model" in calls.at(-1).body');assert q('chat').locator('summary').last.inner_text()=='No source references supplied';page.evaluate('legacy=false;other=true');q('connect').click();wait('CONFIGURED');assert q('turns').inner_text()=='0 turns' and 'Provider changed' in q('status').inner_text();q('clear').click();assert q('turns').inner_text()=='0 turns' and q('input').input_value()==''
 page.locator('.zzx-zira-ai details summary').click();
 for width in (280,360,520,960):
  page.locator('#slot').evaluate('(e,w)=>e.style.width=w+"px"',width);assert page.locator('.zzx-zira-ai').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
 page.locator('#slot').evaluate('e=>e.style.width="480px"');q('input').fill('TEST FIXTURE: Explain Bitcoin block headers.');q('send').click();wait('REPLIED')
 if os.getenv('ZIRA_SCREENSHOT'):
  q('chat').locator('summary').last.click();page.locator('.zzx-zira-ai').screenshot(path=os.environ['ZIRA_SCREENSHOT'])
 if (ROOT/'__partials/widgets/bean/controller.js').exists():
  page.evaluate('''html=>{const div=document.createElement('div');div.id='bean-slot';div.style.width='480px';div.innerHTML=html;document.body.append(div);}''',(ROOT/'__partials/widgets/bean/widget.html').read_text());page.add_style_tag(path=str(ROOT/'__partials/widgets/bean/widget.css'))
  page.evaluate('''async u=>{const m=await import(u);const beanEnv={...fixture,fetch:async(u,o)=>{if(new URL(u).pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({agents:{bean:{endpoint:'/api/bean',models:['bean-model']},"zira-ai":{endpoint:'/api/zira-ai',models:['zira-ai-model']}}}));return fixture.fetch(u,o);}};window.beanCtrl=m.mountBean(document.querySelector('.zzx-bean'),new URL('https://fixture.invalid/__partials/widgets/bean/'),beanEnv);}''',module('__partials/widgets/bean/controller.js'))
  qb=lambda k:page.locator('[data-bean='+k+']');qb('connect').click();page.wait_for_function('document.querySelector("[data-bean=state]").textContent==="CONFIGURED"');qb('input').fill('Bean only secret fixture');qb('send').click();page.wait_for_function('document.querySelector("[data-bean=state]").textContent==="REPLIED"');assert page.evaluate('calls.at(-1).body.agent')=='bean' and page.evaluate('calls.at(-1).body.messages.length')==1
  q('input').fill('ZIRA AI only fixture');q('send').click();wait('REPLIED');assert page.evaluate('calls.at(-1).body.agent')=='zira-ai' and 'Bean only secret fixture' not in page.evaluate('JSON.stringify(calls.at(-1).body)');assert qb('turns').inner_text()=='1 turn';q('clear').click();assert qb('turns').inner_text()=='1 turn' and 'Bean only secret fixture' in qb('chat').inner_text() and q('turns').inner_text()=='0 turns';
  if (ROOT/'__partials/widgets/sprout/controller.js').exists():
   page.evaluate("html=>{const div=document.createElement('div');div.id='sprout-slot';div.style.width='480px';div.innerHTML=html;document.body.append(div);}",(ROOT/'__partials/widgets/sprout/widget.html').read_text());page.add_style_tag(path=str(ROOT/'__partials/widgets/sprout/widget.css'))
   page.evaluate("async u=>{const m=await import(u);const sproutEnv={...fixture,fetch:async(u,o)=>{if(new URL(u).pathname.endsWith('widget-sources.json'))return new Response(JSON.stringify({agents:{sprout:'/api/sprout'}}));return fixture.fetch(u,o);}};window.sproutCtrl=m.mountSprout(document.querySelector('.zzx-sprout'),new URL('https://fixture.invalid/__partials/widgets/sprout/'),sproutEnv);}",module('__partials/widgets/sprout/controller.js'))
   qs=lambda k:page.locator('[data-sprout='+k+']');qs('connect').click();page.wait_for_function('document.querySelector("[data-sprout=state]").textContent==="CONFIGURED"');qs('input').fill('Sprout only fixture');qs('send').click();page.wait_for_function('document.querySelector("[data-sprout=state]").textContent==="REPLIED"');assert page.evaluate('calls.at(-1).body.agent')=='sprout' and page.evaluate('calls.at(-1).body.messages.length')==1
   q('input').fill('Zira research only');q('send').click();wait('REPLIED');assert page.evaluate('calls.at(-1).body.agent')=='zira-ai' and page.evaluate('calls.at(-1).body.messages.length')==1;assert qs('turns').inner_text()=='1 turn' and qb('turns').inner_text()=='1 turn';q('clear').click();assert qs('turns').inner_text()=='1 turn' and qb('turns').inner_text()=='1 turn';page.evaluate('sproutCtrl.destroy()');print('PASS: three-agent co-mount isolation')
  else:print('SKIP: Sprout co-mount test')
  page.evaluate('beanCtrl.destroy()');print('PASS: actual co-mounted Bean/ZIRA AI request identity, context and session isolation')
 else:print('SKIP: Bean co-mount test (install previous Bean patch)')
 page.evaluate('ctrl.destroy()');assert not errors,errors;b.close();print('PASS: WSGI bridge contract, chat context, legacy endpoint, failures, cancellation, rotary, speech fixtures, export, responsive layout')
