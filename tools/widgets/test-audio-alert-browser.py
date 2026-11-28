from playwright.sync_api import sync_playwright
from pathlib import Path
import json, base64, os, shutil
P=Path(__file__).resolve().parents[2]; W=P/'__partials/widgets'; base=P
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium') or None,headless=True,args=['--no-sandbox','--autoplay-policy=user-gesture-required'])
    ctx=browser.new_context(viewport={'width':450,'height':800})
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><head></head><body>'+ (W/'audio-alert/widget.html').read_text()+'</body></html>')
    page.evaluate("""({catalog,manifest})=>{
      const storage=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v))}});
      document.hasFocus=()=>true;
      window.fetch=async url=>new Response(JSON.stringify(String(url).includes('/static/audio/')?catalog:manifest),{status:200,headers:{'Content-Type':'application/json'}});
      window.Audio=class extends EventTarget {constructor(){super();this.volume=1;this.currentTime=0;this.src='';this.paused=true;}play(){this.paused=false;this.timer=setTimeout(()=>{this.paused=true;this.dispatchEvent(new Event('ended'));},600);return Promise.resolve();}pause(){clearTimeout(this.timer);this.paused=true;}};
    }""",{'catalog':json.loads((P/'static/audio/alerts/manifest.json').read_text()),'manifest':json.loads((base/'__partials/widgets/manifest.json').read_text())})
    page.add_style_tag(path=str(W/'audio-alert/widget.css'))
    page.evaluate('window.ZZXWidgetsCore={url:p=>"https://zzx.test"+p,onMount:(id,f)=>f(document.querySelector("[data-audio-alert]"),{url:p=>"https://zzx.test"+p})};window.ZZXWidgetSync={media(){},refresh(){}};')
    page.add_script_tag(path=str(W/'_shared/zzx-audio-alert.js'));page.add_script_tag(path=str(W/'audio-alert/widget.js'))
    page.wait_for_function('ZZXAudioAlert.state().sounds.length===5')
    assert page.locator('[data-aa=master-status]').inner_text()=='OFF'
    assert page.evaluate('ZZXAudioAlert.notify({widget:"fees",category:"alarm"})') is False
    page.locator('[data-aa=master]').click();page.wait_for_function('ZZXAudioAlert.state().unlocked')
    page.wait_for_function('ZZXAudioAlert.state().playing===null')
    assert page.locator('[data-aa=master-status]').inner_text()=='ON'
    page.locator('[data-aa=preview]').select_option('alarm');page.locator('[data-aa=test]').click();page.wait_for_function('ZZXAudioAlert.state().playing==="alarm"');page.locator('[data-aa=master]').click();assert page.evaluate('ZZXAudioAlert.state().playing===null')
    page.locator('[data-aa=master]').click();page.wait_for_function('ZZXAudioAlert.state().unlocked');page.wait_for_function('ZZXAudioAlert.state().playing===null')
    page.locator('[data-aa-cat=update]').check();page.locator('summary').click();page.wait_for_function('document.querySelector("[data-aa=widget]").options.length===92');page.locator('[data-aa=widget]').select_option('fees');page.locator('[data-aa=widget-muted]').check()
    assert page.evaluate('ZZXAudioAlert.notify({widget:"fees",category:"update",key:"test"})') is False
    assert page.evaluate('ZZXAudioAlert.notify({widget:"block-clock",category:"notification",key:"test"})') is True
    assert page.evaluate('ZZXAudioAlert.notify({widget:"block-clock",category:"notification",key:"test"})') is False
    page.wait_for_function('ZZXAudioAlert.state().playing===null')
    # External catalog and recovery without changing UI node identity
    page.evaluate('window.origPanel=document.querySelector("[data-audio-alert]");window.dispatchEvent(new CustomEvent("zzx:widgets:tick",{detail:{data:{media:{status:"online",value:{sources:[{name:"Test media",status:"online",items:[{collection:"alerts",id:"a",title:"Remote tone",url:"https://zzx.test/static/audio/alerts/zzx-notification.wav",bytes:1000}]}]}}}}}))')
    assert page.evaluate('ZZXAudioAlert.state().sounds.length===6')
    page.locator('[data-aa=source]').select_option('server'); assert page.locator('[data-aa=server]').inner_text()=='Online'
    page.evaluate('window.dispatchEvent(new CustomEvent("zzx:widgets:tick",{detail:{data:{media:{status:"online",value:{sources:[{name:"Test media",status:"offline",items:[]}]}}}}}))')
    assert page.locator('[data-aa=server]').inner_text()=='Offline';assert page.evaluate('origPanel===document.querySelector("[data-audio-alert]")')
    page.locator('[data-aa=source]').select_option('auto');page.locator('[data-aa=master]').click();assert page.evaluate('JSON.parse(localStorage.getItem("zzx.audio-alert.v1")).mutedWidgets.includes("fees")')
    assert not errors,errors
    print('PASS browser: simulated media play, master mute, categories, per-widget override, cooldown, server health, DOM identity, persisted state')
    # Independently decode and play the real starter WAVs through native Chromium audio.
    native=ctx.new_page();native.set_content('<button>Play</button>')
    for f in sorted((P/'static/audio/alerts').glob('zzx-*.wav')):
        uri='data:audio/wav;base64,'+base64.b64encode(f.read_bytes()).decode()
        native.evaluate("""url=>{window.audio=new Audio(url);window.result='pending';audio.onended=()=>result='ended';document.querySelector('button').onclick=()=>audio.play().catch(e=>result=e.name);}""",uri)
        native.locator('button').click();native.wait_for_function('result!=="pending"',timeout=5000);assert native.evaluate('result')=='ended',f.name
    print('PASS native Chromium: all five WAV samples decoded and reached ended')
    browser.close()
