#!/usr/bin/env python3
"""Browser integration with deterministic network/audio doubles. Requires playwright + Chromium."""
import json, re, os, io, wave, math, struct, base64
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
# Combine actual ES module bodies without network, use fixture metadata provider.
def source(p):
    s=(ROOT/p).read_text()
    s=re.sub(r'^import\s+.*?;\s*', '',s,flags=re.M|re.S)
    return re.sub(r'\bexport\s+(?=(?:async\s+)?(?:function|const|let|class)\b)','',s)
code='\n'.join(source(p) for p in ['music/modules/utils.js','music/modules/hardware.js','music/modules/ui.js','music/modules/m3u.js'])
code+='\nconst fetchStreamMeta=async()=>null;const fetchTrackMeta=async()=>null;\n'+source('music/script.js').replace('import.meta.url', '"https://zzx.test/music/script.js"').replace("await import('../__partials/widgets/_shared/zzx-widget-sync.js')", "Promise.resolve()")
code+='\nwindow.testPlayer={mountMusicPlayer,parseM3U,parsePLS,loadM3U,mediaURL, state:()=>({mode,selected,queue,cursor,volume,muted,shuffle,loop,pending,subtitle,audio,localStatus,remoteStatus})};'
def site_css():
    """Apply the provided site cascade in-memory; no external browser navigation."""
    master=ROOT/'static/styles.css'
    if not master.exists(): return ''
    def include(match):
        path=(master.parent/match.group(1)).resolve()
        if not path.is_file(): return ''
        # Existing local font registry is injected separately below.
        if path.parent.name=='fonts': return ''
        return '@layer '+match.group(2)+'{\n'+path.read_text()+'\n}'
    result=re.sub(r"@import\s+url\(['\"]([^'\"]+)['\"]\)\s+layer\(([^)]+)\)\s*;",include,master.read_text())
    for family,file in [('AdultSwimFont','Adult-Swim-Font.ttf'),('IBMPlexMono','IBMPlexMono-Regular.ttf')]:
        font=ROOT/'static/fonts'/file
        if font.exists():
            data=base64.b64encode(font.read_bytes()).decode()
            result+='@font-face{font-family:'+family+';src:url(data:font/ttf;base64,'+data+') format("truetype");font-display:swap;}'
    return result
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1100,'height':800}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<main class="page-music music-layout"><div class="mp-shell"><div id="native" data-mp></div></div></main><div style="width:410px">'+(ROOT/'__partials/widgets/musicplayer/widget.html').read_text()+'</div>')
    page.evaluate('document.body.classList.add("page-music")')
    page.add_style_tag(content=site_css())
    page.add_style_tag(path=str(ROOT/'music/style.css'))
    page.add_style_tag(path=str(ROOT/'music/music-player.zzx-skin.css'))
    page.add_style_tag(content=(ROOT/'__partials/widgets/musicplayer/widget.css').read_text().split('\n',1)[1])
    page.evaluate('''()=>{
      const store=new Map();Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}});
      window.ZZXWidgetSync={media(){},refresh(){},current(){return {data:{}}}};
      window.AudioContext=undefined;window.webkitAudioContext=undefined;window.audioInstances=[];
      window.Audio=class extends EventTarget{constructor(){super();this.paused=true;this.currentTime=0;this.duration=120;this.src='';this.error=null;this.ended=false;audioInstances.push(this);}play(){this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}removeAttribute(k){if(k==='src')this.src='';}load(){}};
      window.fetch=async url=>{const u=new URL(url);let body;if(u.pathname.endsWith('manifest.json'))body=JSON.stringify({stations:[{name:'Radio 1',file:'radio.m3u'},{name:'Radio 2',file:'radio2.m3u'}],playlists:[{name:'Test playlist',file:'test.m3u'}]});else if(u.pathname.endsWith('radio.m3u'))body='#EXTM3U\\nhttps://radio.test/live';else if(u.pathname.endsWith('radio2.m3u'))body='https://radio.test/second';else if(u.pathname.endsWith('test.m3u'))body='#EXTM3U\\n#EXTINF:120,Track One\\none.mp3\\n#EXTINF:90,Track Two\\ntwo.mp3';else if(u.pathname.endsWith('remote.m3u'))body='#EXTM3U\\n#EXTINF:45,Remote song\\ntrack.mp3';else return new Response('',{status:404});return new Response(body,{status:200});};
    }''')
    page.add_script_tag(content=code)
    page.evaluate('testPlayer.mountMusicPlayer(document.querySelector("[data-mp-hud]"))')
    page.evaluate('document.fonts.ready')
    page.wait_for_function('testPlayer.state().queue.length===1')
    hud=page.locator('[data-mp-hud]');native=page.locator('#native')
    assert hud.locator('[data-title]').inner_text()=='Radio 1'
    assert native.locator('[data-title]').inner_text()=='Radio 1'
    assert page.evaluate('audioInstances.length')==0
    hud.locator('[data-act=play]').click();page.wait_for_function('testPlayer.state().audio?.paused===false')
    assert native.locator('[data-act=play]').get_attribute('aria-label')=='Pause'
    native.locator('[data-act=play]').click();assert page.evaluate('testPlayer.state().audio.paused')
    hud.locator('.mp-pl-music').select_option('test.m3u');page.wait_for_function('testPlayer.state().queue.length===2')
    assert hud.locator('.mp-list li').count()==2
    assert hud.locator('[data-source-mode]').inner_text()=='PLAYLIST'
    hud.locator('[data-src-toggle]').click();page.wait_for_function('testPlayer.state().mode==="stations" && testPlayer.state().queue.length===1')
    hud.locator('.mp-preset').focus();hud.locator('.mp-preset').press('End');page.wait_for_function('testPlayer.state().selected==="radio2.m3u" && testPlayer.state().queue.length===1')
    assert native.locator('[data-preset-readout]').inner_text()=='Radio 2'
    knob=hud.locator('.mp-preset');knob.scroll_into_view_if_needed();bb=knob.bounding_box();x=bb['x']+bb['width']/2;y=bb['y']+bb['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y+120,steps=6)
    assert hud.locator('[data-preset-readout]').inner_text()=='Radio 1'
    assert page.evaluate('testPlayer.state().selected')=='radio2.m3u'
    page.mouse.up();page.wait_for_function('testPlayer.state().selected==="radio.m3u" && testPlayer.state().queue.length===1')
    native.locator('[data-src-toggle]').click();page.wait_for_function('testPlayer.state().mode==="playlists" && testPlayer.state().queue.length===2')
    assert hud.locator('[data-src-toggle]').get_attribute('aria-pressed')=='false'
    assert page.evaluate('testPlayer.state().audio===null')
    hud.locator('.mp-list li').nth(1).click();page.wait_for_function('testPlayer.state().audio?.paused===false')
    assert native.locator('[data-title]').inner_text()=='Track Two'
    assert page.evaluate('audioInstances.filter(x=>!x.paused).length')==1
    page.evaluate('''()=>{const el=document.querySelector('[data-mp-hud] .mp-volume');el.value='.71';el.dispatchEvent(new Event('input'));}''')
    assert abs(float(native.locator('.mp-volume').input_value())-.71)<.001
    assert native.locator('[data-vol-readout]').inner_text()=='71%'
    hud.locator('.mp-volume').focus();hud.locator('.mp-volume').press('ArrowRight');assert native.locator('[data-vol-readout]').inner_text()=='72%'
    hud.locator('.mp-volume').press('ArrowLeft')
    assert native.locator('[data-vol-readout]').inner_text()=='71%'
    knob=hud.locator('.mp-volume');knob.scroll_into_view_if_needed();bb=knob.bounding_box();x=bb['x']+bb['width']/2;y=bb['y']+bb['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y+28,steps=4);page.mouse.up()
    assert native.locator('[data-vol-readout]').inner_text()=='51%'
    hud.locator('.mp-volume').focus();hud.locator('.mp-volume').press('Home');assert native.locator('[data-vol-readout]').inner_text()=='0%'
    page.evaluate('''()=>{const el=document.querySelector('[data-mp-hud] .mp-volume');el.value='.71';el.dispatchEvent(new Event('input'));}''')
    hud.locator('[data-act=mute]').click();assert page.evaluate('testPlayer.state().audio.muted')
    hud.locator('[data-act=loop1]').click();assert native.locator('[data-act=loop1]').get_attribute('aria-pressed')=='true'
    page.evaluate('window.oldAudio=testPlayer.state().audio;window.oldList=document.querySelector("[data-mp-hud] .mp-list");window.oldTrack=oldList.firstChild;')
    page.evaluate('''()=>{window.dispatchEvent(new CustomEvent('zzx:widgets:tick',{detail:{data:{media:{status:'online',value:{online:true,items:[{collection:'musicplayer',title:'Remote track',url:'https://media.test/song.mp3'},{collection:'musicplayer',title:'Remote list',url:'https://media.test/remote.m3u'}]}}}}}))}''')
    assert 'Online' in hud.locator('[data-remote]').inner_text()
    assert page.evaluate('oldAudio===testPlayer.state().audio && oldList.firstChild===oldTrack')
    page.evaluate('''()=>window.dispatchEvent(new CustomEvent('zzx:widgets:tick',{detail:{data:{media:{status:'online',value:{online:false,items:[]}}}}}))''')
    assert 'Offline' in hud.locator('[data-remote]').inner_text();assert page.evaluate('oldAudio===testPlayer.state().audio')
    assert page.evaluate('JSON.parse(sessionStorage.getItem("zzx.musicplayer.v2")).volume')==.71
    hud.locator('[data-act=stop]').click();assert page.evaluate('testPlayer.state().audio===null && audioInstances.every(x=>x.paused)')
    # Playlist parsers and relative URL handling
    assert page.evaluate('testPlayer.parseM3U("#EXTM3U\\n#EXTINF:90,Song\\nsong.mp3")[0].duration')==90
    assert page.evaluate('testPlayer.parsePLS("[playlist]\\nFile1=https://a.test/song\\nTitle1=Track")[0].title')=='Track'
    assert page.evaluate('testPlayer.mediaURL("javascript:alert(1)","https://zzx.test/")') is None
    assert page.evaluate('''async()=>{const a=await testPlayer.loadM3U({path:'https://media.test/remote.m3u',base:'https://media.test/'});return a[0].url}''')=='https://media.test/track.mp3'
    # Layout at several actual card widths; controls stay in bounds.
    for width in [280,360,520,820]:
        page.evaluate('(w)=>document.querySelector(".zzx-music-hud").parentElement.style.width=w+"px"',width)
        assert hud.evaluate('(el)=>el.scrollWidth<=el.clientWidth+2'),width
        assert hud.locator('.mp-controls').evaluate('(el)=>getComputedStyle(el).flexWrap==="nowrap" && getComputedStyle(el).overflowX==="auto" && el.getBoundingClientRect().right<=el.closest("[data-mp]").getBoundingClientRect().right+2'),width
    # Same skin and markup at matched widths; no blue-tinted surface.
    assert native.locator('.mp-now').evaluate('(el)=>getComputedStyle(el).backgroundColor')==hud.locator('.mp-now').evaluate('(el)=>getComputedStyle(el).backgroundColor')
    assert hud.locator('.mp-controls svg').count()==8
    if os.environ.get('MP_SCREENSHOT'):
        page.evaluate('document.querySelector(".zzx-music-hud").parentElement.style.width="410px"')
        native.screenshot(path=os.environ['MP_SCREENSHOT']+'-full.png');hud.screenshot(path=os.environ['MP_SCREENSHOT']+'-hud.png')
    assert not errors,errors
    # A real Chromium audio element, with a generated two-channel WAV as a
    # deterministic network substitute. This tests decoder + analyser, not live URLs.
    real=b.new_page(viewport={'width':720,'height':800});realerrors=[];real.on('pageerror',lambda e:realerrors.append(str(e)))
    real.set_content('<main class="page-music music-layout"><div class="mp-shell"><div id="native" data-mp></div></div></main>')
    real.add_style_tag(path=str(ROOT/'music/music-player.zzx-skin.css'))
    stream=io.BytesIO()
    with wave.open(stream,'wb') as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(16000)
        w.writeframes(b''.join(struct.pack('<hh',int(10000*math.sin(2*math.pi*440*i/16000)),int(8000*math.sin(2*math.pi*660*i/16000))) for i in range(16000*3)))
    real.evaluate('''(data)=>{
      const store=new Map();Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}});
      window.ZZXWidgetSync={media(){},refresh(){},current(){return {data:{}}}};
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));const blob=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
      const NativeAudio=window.Audio, src=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src');
      window.Audio=function(){const a=new NativeAudio();Object.defineProperty(a,'src',{get(){return src.get.call(a)},set(v){src.set.call(a,blob)}});return a;};
      window.fetch=async url=>new Response(String(url).endsWith('manifest.json')?JSON.stringify({stations:[],playlists:[{name:'Test',file:'demo.m3u'}]}):'#EXTM3U\\n#EXTINF:3,Test tone\\ndemo.wav',{status:200});
    }''',base64.b64encode(stream.getvalue()).decode())
    real.add_script_tag(content=code);real.wait_for_function('testPlayer.state().queue.length===1');real.locator('[data-act=play]').click();
    real.wait_for_function('testPlayer.state().audio?.currentTime>0.15',timeout=5000)
    real.wait_for_function('document.querySelectorAll(".hled.on").length>0',timeout=5000)
    assert real.evaluate('testPlayer.state().audio.duration')==3
    real.locator('[data-act=stop]').click();assert real.evaluate('testPlayer.state().audio===null')
    assert not realerrors,realerrors
    b.close()
print('PASS: shared two-view playback, radio/playlist switch, queue selection, transport, mute/volume/loop, catalog recovery without remount, preferences, URL parser and compact layout; real stereo WAV decoding and VU metering.')
