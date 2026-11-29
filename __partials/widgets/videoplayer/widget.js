/* One mounted video element; catalog updates never replace playback or queue. */
(() => {
  'use strict';
  const site = new URL('../../../',document.currentScript.src);
  const playable=/\.(mp4|m4v|webm|ogv|mov|mkv|avi|mpg|mpeg)(?:[?#]|$)/i;
  const playlist=/\.(m3u8?|pls)(?:[?#]|$)/i;
  window.ZZXWidgetsCore.onMount('videoplayer', async root => {
    const card=root.querySelector('[data-zzx-video]'); if(!card||card.dataset.ready)return;
    card.dataset.ready='loading';
    const r=Object.fromEntries([...card.querySelectorAll('[data-v]')].map(n=>[n.dataset.v,n]));
    const v=r.video, STORE='zzx.video.v1';
    let parser; try { parser=await import(new URL('__partials/widgets/_shared/playlists.js',site).href); } catch(e) { delete card.dataset.ready; r.message.textContent='VideoPlayer parser unavailable — reload to retry'; throw e; }
    const {loadM3U,parseM3U,parsePLS,mediaURL}=parser; card.dataset.ready='1';
    let hardware;const dials=[r.volume,r.speedDial,r.aspectDial,r.queueDial], speeds=['.5','.75','1','1.25','1.5','2'], aspects=['contain','cover','fill'], aspectNames=['FIT','CROP','STRETCH'];
    const dialPaint=(input,label)=>{input.setAttribute('aria-valuetext',label);hardware?.paintRotary(input,label);};
    let prefs={};try{prefs=JSON.parse(localStorage.getItem(STORE)||'{}')||{};}catch{}
    v.volume=Number.isFinite(prefs.volume)?Math.max(0,Math.min(1,prefs.volume)):.75;v.muted=!!prefs.mute;
    let repeat=['off','all','one'].includes(prefs.repeat)?prefs.repeat:'off',shuffle=!!prefs.shuffle;
    let local=[],external=[],device=[],queue=[],cursor=-1,revision='',request=0,abort,localBusy=false,lastLocal=0,localOK=false,subtitleURL=null;
    let lastExternal='', shuffleBag=[]; const objects=new Set();
    const bus=window.ZZXWidgetSync;
    const say=s=>{r.message.textContent=s;};
    const fmt=s=>Number.isFinite(s)?[Math.floor(s/60),Math.floor(s%60)].map(x=>String(x).padStart(2,'0')).join(':'):'—';
    const store=()=>{try{localStorage.setItem(STORE,JSON.stringify({volume:v.volume,mute:v.muted,repeat,shuffle}));}catch{}};
    const secure=(u,b=site)=>mediaURL(u,b);
    const makeObject=file=>{const url=URL.createObjectURL(file);objects.add(url);return url;};
    const active=()=>queue[cursor];
    function paint(){
      r.title.textContent=active()?.title||'No media selected'; r.idle.hidden=!!active();
      r.time.textContent=fmt(v.currentTime)+' / '+fmt(v.duration);r.seek.disabled=!Number.isFinite(v.duration)||v.duration<=0;
      if(!r.seek.disabled&&document.activeElement!==r.seek)r.seek.value=Math.round(v.currentTime/v.duration*1000);
      r.play.textContent=v.paused?'Play':'Pause';r.play.disabled=!active();r.stop.disabled=!active();r.prev.disabled=queue.length<2;r.next.disabled=queue.length<2;
      r.volume.value=v.volume;r.mute.textContent=v.muted?'Unmute':'Mute';r.mute.setAttribute('aria-pressed',String(v.muted));r.shuffle.setAttribute('aria-pressed',String(shuffle));r.repeat.textContent='Repeat: '+repeat;r.repeat.setAttribute('aria-pressed',String(repeat!=='off'));
      r.detail.textContent=v.videoWidth?`Browser · ${v.videoWidth} × ${v.videoHeight} · ${v.playbackRate}×`:'Browser · '+(active()?.source||'Ready');
      r.engine.textContent=active()?.engine==='libvlc'?'Prepared by native libVLC '+active().engineVersion:'Native VLC export: '+(active()?'not verified':'not selected');
      r.volumeRead.textContent=Math.round(v.volume*100)+'%'+(v.muted?' M':'');dialPaint(r.volume,r.volumeRead.textContent);
      r.speedDial.value=Math.max(0,speeds.indexOf(r.speed.value));r.speedDialRead.textContent=v.playbackRate+'×';dialPaint(r.speedDial,r.speedDialRead.textContent);
      r.aspectDial.value=Math.max(0,aspects.indexOf(r.aspect.value));r.aspectDialRead.textContent=aspectNames[+r.aspectDial.value];dialPaint(r.aspectDial,r.aspectDialRead.textContent);
      r.queueDial.max=Math.max(0,queue.length-1);r.queueDial.disabled=queue.length<2;if(!r.queueDial.dataset.adjusting){r.queueDial.value=Math.max(0,cursor);r.queueDialRead.textContent=queue.length?`${cursor+1} / ${queue.length}`:'—';dialPaint(r.queueDial,r.queueDialRead.textContent);}

    }
    function itemRows(list,rows,handler,queueMode=false){
      const frag=document.createDocumentFragment();
      rows.forEach((x,i)=>{const li=document.createElement('li');if(queueMode)li.setAttribute('aria-current',String(i===cursor));const b=document.createElement('button');b.type='button';b.textContent=x.title;b.title=x.title;b.onclick=()=>handler(x,i);li.append(b);if(!queueMode&&!x.list){const add=document.createElement('button');add.type='button';add.textContent='Queue';add.onclick=()=>{queue.push(x);if(cursor<0)select(0,false);else paintQueue();if(shuffle&&queue.length-1!==cursor)shuffleBag.push(queue.length-1);};li.append(add);}frag.append(li);});
      if(!rows.length){const li=document.createElement('li');li.textContent=queueMode?'Queue empty':'No matching media';frag.append(li);}list.replaceChildren(frag);
    }
    function paintQueue(){itemRows(r.queue,queue,(_x,i)=>select(i,true),true);paint();}
    function renderLibrary(){const filter=r.filter.value.toLowerCase(),src=r.source.value;const rows=[...local,...external,...device].filter(x=>(src==='all'||x.source===src||(src==='vlc'&&x.engine==='libvlc'))&&x.title.toLowerCase().includes(filter));itemRows(r.items,rows,x=>openItem(x));}
    function normalize(items,source,base){return (Array.isArray(items)?items:[]).flatMap(x=>{if(!x||typeof x.url!=='string'||(source==='external'&&x.collection!=='videoplayer'))return [];const url=secure(x.url,base);if(!url||(!playable.test(url)&&!playlist.test(url)))return [];return [{url,title:String(x.title||x.id||url),source,list:playlist.test(url),engine:x.engine==='libvlc'?'libvlc':null,engineVersion:typeof x.engine_version==='string'?x.engine_version.slice(0,100):''}];});}
    async function localRefresh(){if(localBusy)return;localBusy=true;lastLocal=Date.now();try{const url=new URL('static/video/manifest.json',site);const res=await fetch(url,{cache:'default',credentials:'omit',signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error('HTTP '+res.status);const data=await res.json();if(!Array.isArray(data.items))throw Error('Invalid catalog');const next=normalize(data.items,'local',res.url||url.href);const key=JSON.stringify(next);if(key!==revision){revision=key;local=next;renderLibrary();}localOK=true;r.localStatus.textContent=`Site library: online · ${local.length} entries`;}catch(e){localOK=false;r.localStatus.textContent='Site library: '+(local.length?'stale':'unavailable')+' · '+e.message;}finally{localBusy=false;}}
    function snapshot(s){const m=s?.data?.media;if(m){const online=m.status==='online'&&m.value?.online;const rows=online?normalize(m.value.items,'external',site):[];const key=JSON.stringify(rows);if(key!==lastExternal){lastExternal=key;external=rows;renderLibrary();}r.remoteStatus.textContent=online?`Media server: online · ${external.length} entries · ${external.filter(x=>x.engine==='libvlc').length} native VLC exports`:m.status==='loading'?'Media server: checking':'Media server: offline/unavailable';}if(Date.now()-lastLocal>=(localOK?86400000:60000))void localRefresh();}
    function clearSubtitle(){for(const track of v.querySelectorAll('track'))track.remove();if(subtitleURL){URL.revokeObjectURL(subtitleURL);subtitleURL=null;}}
    function select(i,autoplay){if(i<0||i>=queue.length)return;cursor=i;shuffleBag=shuffleBag.filter(n=>n!==i);v.pause();clearSubtitle();v.src=queue[i].url;v.load();paintQueue();say('Media selected');if(autoplay)void play();}
    async function play(){try{await v.play();say('Playing');}catch(e){say(e.name==='NotAllowedError'?'Press Play to authorize playback':'Playback failed — unsupported codec or unreachable media. Use a VLC-prepared MP4.');}}
    function replaceQueue(items,autoplay=false){queue=items;cursor=-1;shuffleBag=[];if(items.length){select(0,autoplay);if(shuffle)refillShuffle();}else{v.pause();v.removeAttribute('src');v.load();paintQueue();}}
    async function openItem(x){const token=++request;abort?.abort();abort=new AbortController();if(!x.list){replaceQueue([x],true);return;}say('Loading playlist…');try{const tracks=await loadM3U({path:x.url,base:x.url,signal:abort.signal});if(token!==request)return;replaceQueue(tracks.map(t=>({...t,source:x.source,list:false})));say(tracks.length?'Playlist ready — press Play':'Playlist empty');}catch(e){if(token===request)say('Playlist unavailable: '+e.message);}}
    function refillShuffle(){shuffleBag=queue.map((_,i)=>i).filter(i=>i!==cursor);}
    function step(dir,ended=false){if(!queue.length)return;if(ended&&repeat==='one'){v.currentTime=0;void play();return;}let next=cursor+dir;if(shuffle&&queue.length>1&&dir>0){if(!shuffleBag.length){if(ended&&repeat==='off'){say('Playlist finished');return;}refillShuffle();}next=shuffleBag.splice(Math.floor(Math.random()*shuffleBag.length),1)[0];}else if(ended&&next>=queue.length&&repeat==='off'){say('Playlist finished');return;}select((next+queue.length)%queue.length,true);}
    r.open.onclick=()=>r.file.click();r.playlist.onclick=()=>r.playlistFile.click();r.file.onchange=()=>{if(!r.file.files.length)return;const rows=[...r.file.files].map(f=>({url:makeObject(f),title:f.name,source:'device',list:false}));device.push(...rows);renderLibrary();++request;abort?.abort();replaceQueue(rows);say('Local files ready — press Play');r.file.value='';};
    r.playlistFile.onchange=async()=>{const f=r.playlistFile.files[0];if(!f)return;const token=++request;abort?.abort();try{if(f.size>2e6)throw Error('Playlist too large');const text=await f.text();if(token!==request)return;if(/^\s*#EXT-X-/m.test(text))throw Error('Open HLS by its HTTPS URL');const entries=/\.pls$/i.test(f.name)?parsePLS(text):parseM3U(text);const rows=entries.flatMap(e=>{if(!/^https?:\/\//i.test(e.url))return [];const url=secure(e.url);return url?[{...e,url,source:'device',list:playlist.test(url)}]:[];});if(!rows.length)throw Error('Local playlists require absolute HTTP(S) media URLs; open local video files directly');if(rows.length===1&&rows[0].list){void openItem(rows[0]);return;}replaceQueue(rows.filter(x=>!x.list));say('Playlist imported — nested links require opening by URL');}catch(e){say(e.message);}finally{r.playlistFile.value='';}};
    r.urlForm.onsubmit=e=>{e.preventDefault();const url=secure(r.url.value);if(!url){say('Enter a valid HTTPS media URL');return;}const x={url,title:url,source:'device',list:playlist.test(url)};device.push(x);renderLibrary();void openItem(x);};
    r.play.onclick=()=>v.paused?void play():v.pause();r.stop.onclick=()=>{v.pause();try{v.currentTime=0;}catch{}say('Stopped');};r.prev.onclick=()=>step(-1);r.next.onclick=()=>step(1);r.shuffle.onclick=()=>{shuffle=!shuffle;refillShuffle();paint();store();};r.repeat.onclick=()=>{repeat=({off:'all',all:'one',one:'off'})[repeat];paint();store();};r.mute.onclick=()=>{v.muted=!v.muted;};r.volume.oninput=()=>{v.volume=+r.volume.value;};r.seek.oninput=()=>{if(Number.isFinite(v.duration))v.currentTime=v.duration*+r.seek.value/1000;};r.speed.onchange=()=>{v.playbackRate=+r.speed.value;paint();};r.aspect.onchange=()=>{v.style.objectFit=r.aspect.value;paint();};
    r.speedDial.oninput=()=>{r.speed.value=speeds[+r.speedDial.value];r.speed.onchange();};
    r.aspectDial.oninput=()=>{r.aspect.value=aspects[+r.aspectDial.value];r.aspect.onchange();};
    r.queueDial.oninput=()=>{const i=+r.queueDial.value;r.queueDialRead.textContent=`${i+1} / ${queue.length}`;dialPaint(r.queueDial,queue[i]?.title||'—');};
    r.queueDial.onchange=()=>{const i=+r.queueDial.value;if(i!==cursor)select(i,false);};
    void import(new URL('__partials/widgets/_shared/hardware.js',site).href).then(m=>{hardware=m;for(const dial of dials)m.bindRotary(dial);card.querySelector('.zv-hardware').classList.add('is-hardware');paint();}).catch(()=>{});

    let controlsBeforeFullscreen=false;document.addEventListener('fullscreenchange',()=>{if(document.fullscreenElement===r.stage){controlsBeforeFullscreen=v.controls;v.controls=true;}else if(!document.fullscreenElement){v.controls=controlsBeforeFullscreen;r.native.setAttribute('aria-pressed',String(v.controls));}});
    r.fullscreen.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(r.stage.requestFullscreen)await r.stage.requestFullscreen();else if(v.webkitEnterFullscreen)v.webkitEnterFullscreen();else throw Error('Fullscreen unavailable');}catch(e){say(e.message);}};r.pip.onclick=async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture();}catch(e){say('Picture-in-picture unavailable: '+e.message);}};r.pip.disabled=!document.pictureInPictureEnabled||!v.requestPictureInPicture;
    r.native.onclick=()=>{v.controls=!v.controls;r.native.setAttribute('aria-pressed',String(v.controls));};r.subtitles.onclick=()=>r.subtitleFile.click();r.subtitleFile.onchange=async()=>{const f=r.subtitleFile.files[0], current=active();if(!f)return;try{if(!current||f.size>2e6)throw Error('Select a video and a subtitle file under 2 MB');let t=await f.text();if(current!==active())return;if(/\.srt$/i.test(f.name))t='WEBVTT\n\n'+t.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2');if(!/^\uFEFF?WEBVTT|^WEBVTT/.test(t))throw Error('Invalid WebVTT');clearSubtitle();subtitleURL=URL.createObjectURL(new Blob([t],{type:'text/vtt'}));const track=document.createElement('track');track.kind='subtitles';track.label=f.name;track.src=subtitleURL;track.default=true;v.append(track);track.track.mode='showing';say('Subtitles loaded');}catch(e){say(e.message);}finally{r.subtitleFile.value='';}};
    r.export.onclick=()=>{const items=queue.filter(x=>/^https?:\/\//i.test(x.url));if(!items.length){say('No network media to export; device files are browser-local');return;}const m3u='#EXTM3U\n'+items.map(x=>'#EXTINF:-1,'+x.title.replace(/[\r\n]/g,' ')+'\n'+x.url).join('\n')+'\n';const href=URL.createObjectURL(new Blob([m3u],{type:'audio/x-mpegurl'}));const a=document.createElement('a');a.href=href;a.download='zzx-video-queue.m3u';card.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);say('VLC-compatible queue exported');};
    r.clear.onclick=()=>{++request;abort?.abort();clearSubtitle();replaceQueue([]);say('Queue cleared');};r.queueToggle.onclick=()=>{r.library.hidden=!r.library.hidden;r.queueToggle.setAttribute('aria-pressed',String(!r.library.hidden));};r.refresh.onclick=()=>{void localRefresh();bus?.refresh('media');};r.filter.oninput=renderLibrary;r.source.onchange=renderLibrary;
    for(const event of ['timeupdate','loadedmetadata','durationchange','play','pause','ratechange','seeked'])v.addEventListener(event,paint);v.addEventListener('volumechange',()=>{paint();store();});v.addEventListener('ended',()=>step(1,true));v.addEventListener('waiting',()=>say('Buffering…'));v.addEventListener('playing',()=>say('Playing'));v.addEventListener('error',()=>say('Media unavailable or unsupported codec — prepare with VLC or choose another file.'));
    v.addEventListener('click',()=>{if(!v.controls&&active())v.paused?void play():v.pause();});
    const unsubscribe=bus?.subscribe(card,snapshot);bus?.media();if(!bus)r.remoteStatus.textContent='Media server: shared runtime unavailable';
    window.addEventListener('pagehide',e=>{if(e.persisted)return;unsubscribe?.();abort?.abort();for(const url of objects)URL.revokeObjectURL(url);clearSubtitle();});
    paintQueue();renderLibrary();void localRefresh();
  });
})();
