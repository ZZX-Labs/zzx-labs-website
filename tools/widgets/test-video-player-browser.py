#!/usr/bin/env python3
"""Actual Chromium decoder, responsive layout, and catalog mocks; ffmpeg test fixture only."""
import base64, os, re, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
parser=(ROOT/'music/modules/m3u.js').read_text();parser=re.sub(r'\bexport\s+(?=(?:async\s+)?function\b)','',parser)
hardware=re.sub(r'\bexport\s+(?=function\b)','',(ROOT/'music/modules/hardware.js').read_text())
js=(ROOT/'__partials/widgets/videoplayer/widget.js').read_text().replace("document.currentScript.src","'https://zzx.test/__partials/widgets/videoplayer/widget.js'").replace("await import(new URL('music/modules/m3u.js',site).href)","window.testParser").replace("import(new URL('music/modules/hardware.js',site).href)","Promise.resolve(window.testHardware)")
with tempfile.TemporaryDirectory() as d:
    fixture=Path(d)/'fixture.webm';subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=green:s=160x90:r=15','-t','3','-c:v','libvpx','-pix_fmt','yuv420p','-an',str(fixture)],check=True)
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1100,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content('<div id="wrap" style="width:960px">'+(ROOT/'__partials/widgets/videoplayer/widget.html').read_text()+'</div>');page.add_style_tag(path=str(ROOT/'__partials/widgets/videoplayer/widget.css'))
        page.evaluate('''()=>{window.ZZXWidgetsCore={onMount(id,fn){window.mountVideo=fn}};window.ZZXWidgetSync={media(){},refresh(){},subscribe(root,fn){window.snapshot=fn;return ()=>{}}};window.fetch=async url=>{const u=new URL(url);let content;if(u.pathname.endsWith('manifest.json'))content=JSON.stringify({items:[{url:'videos/test.mp4',title:'Site video'}]});else if(u.pathname.endsWith('outer.m3u'))content='#EXTM3U\\n#EXTINF:3,One\\nsub/inner.pls\\n#EXTINF:3,Two\\nvideo.mp4';else if(u.pathname.endsWith('inner.pls'))content='[playlist]\\nFile1=../a.mp4\\nTitle1=Nested';else if(u.pathname.endsWith('stream.m3u8'))content='#EXTM3U\\n#EXT-X-VERSION:3\\n#EXTINF:4,\\nsegment.ts';else return new Response('',{status:404});return new Response(content,{status:200});};}''')
        page.add_script_tag(content=parser+'\n'+hardware+'\nwindow.testHardware={bindRotary,paintRotary};\n'+js+'\nwindow.testParser={loadM3U,parseM3U,parsePLS,mediaURL};');page.evaluate('mountVideo(document.querySelector("#wrap"))');page.wait_for_function('document.querySelector("[data-v=localStatus]").textContent.includes("online")');
        assert page.locator('[data-v=items] li').count()==1
        page.wait_for_function('document.querySelector(".zv-hardware").classList.contains("is-hardware")')
        page.locator('[data-v=volume]').focus();page.keyboard.press('Home');page.keyboard.press('ArrowRight');assert page.evaluate('document.querySelector("video").volume')==.01
        page.locator('[data-v=speedDial]').focus();page.keyboard.press('End');assert page.evaluate('document.querySelector("video").playbackRate')==2
        page.locator('[data-v=aspectDial]').focus();page.keyboard.press('End');assert page.evaluate('document.querySelector("video").style.objectFit')=='fill'
        page.evaluate('snapshot({data:{media:{status:"online",value:{online:true,items:[{collection:"videoplayer",title:"Native export",url:"https://media.test/converted.mp4",engine:"libvlc",engine_version:"3.0.test"}]}}}})');page.locator('[data-v=source]').select_option('vlc');assert page.locator('[data-v=items] li').count()==1;assert 'Native export' in page.locator('[data-v=items]').inner_text();page.locator('[data-v=source]').select_option('all')
        assert page.evaluate('''async()=>{let q=await testParser.loadM3U({path:'https://media.test/outer.m3u',base:'https://media.test/'});return q.map(x=>x.url)}''')==['https://media.test/a.mp4','https://media.test/video.mp4']
        assert page.evaluate('''async()=>{let q=await testParser.loadM3U({path:'https://media.test/stream.m3u8',base:'https://media.test/'});return q[0].hls&&q[0].url.endsWith('stream.m3u8')}''')
        assert page.evaluate('testParser.parseM3U("track.mp3")[0].title')=='track.mp3'
        page.locator('[data-v=file]').set_input_files(str(fixture));page.locator('[data-v=play]').click();page.wait_for_function('document.querySelector("video").currentTime > .12',timeout=5000)
        assert page.evaluate('document.querySelector("video").videoWidth')==160
        page.evaluate('window.oldVideo=document.querySelector("video");window.oldSrc=oldVideo.src;window.oldQueue=document.querySelector("[data-v=queue]").firstChild;')
        page.evaluate('snapshot({data:{media:{status:"online",value:{online:true,items:[{collection:"videoplayer",title:"Remote video",url:"https://media.test/movie.mp4"}]}}}})');assert 'online' in page.locator('[data-v=remoteStatus]').inner_text()
        page.evaluate('snapshot({data:{media:{status:"online",value:{online:false,items:[]}}}})');assert 'offline' in page.locator('[data-v=remoteStatus]').inner_text();assert page.evaluate('oldVideo===document.querySelector("video")&&oldSrc===oldVideo.src&&oldQueue===document.querySelector("[data-v=queue]").firstChild')
        page.locator('[data-v=mute]').click();assert page.evaluate('oldVideo.muted')
        page.locator('[data-v=speed]').select_option('1.5');assert page.evaluate('oldVideo.playbackRate')==1.5
        page.locator('[data-v=aspect]').select_option('cover');assert page.evaluate('oldVideo.style.objectFit')=='cover'
        page.locator('[data-v=repeat]').click();assert page.locator('[data-v=repeat]').inner_text()=='Repeat: all'
        page.locator('[data-v=subtitleFile]').set_input_files({'name':'demo.srt','mimeType':'text/plain','buffer':b'1\n00:00:00,000 --> 00:00:02,000\nTest subtitle\n'});page.wait_for_function('document.querySelector("video track")!==null')
        page.locator('[data-v=stop]').click();assert page.evaluate('oldVideo.paused')
        page.locator('[data-v=queueToggle]').click();assert page.locator('[data-v=library]').is_hidden();page.locator('[data-v=queueToggle]').click()
        for width in (280,360,520,960):
            page.evaluate('(w)=>document.querySelector("#wrap").style.width=w+"px"',width);assert page.locator('[data-zzx-video]').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),width
        page.locator('[data-v=clear]').click();assert page.locator('[data-v=title]').inner_text()=='No media selected';assert not errors,errors;b.close()
print('PASS: Chromium video decoding, nested M3U/PLS, HLS preservation, source recovery, persistent playback/queue, controls, subtitles, responsive layout')
