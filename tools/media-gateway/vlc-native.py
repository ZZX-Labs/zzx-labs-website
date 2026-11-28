#!/usr/bin/env python3
"""Operator-only native libVLC media preparation; never accepts web commands."""
import argparse, hashlib, json, os, subprocess, sys, tempfile, time
from pathlib import Path
INPUTS={'.mp4','.m4v','.mkv','.avi','.mov','.webm','.ogv','.mpg','.mpeg','.wmv','.flv','.ts','.vob'}
PROFILE='h264-aac-mp4-v1'
SOUT=':sout=#transcode{vcodec=h264,vb=2500,acodec=mp4a,ab=160,channels=2}:std{access=file,mux=mp4,dst=prepared.mp4}'
def runtime():
    try:
        import vlc
        version=vlc.libvlc_get_version().decode('utf-8','replace')
    except (ImportError,OSError,AttributeError,NameError) as e: raise RuntimeError('Install official VLC 3.x and matching Python bindings') from e
    if not version.startswith('3.'): raise RuntimeError('Unsupported native ABI: '+version)
    return vlc,version

def validate_mp4(path):
    size=path.stat().st_size;offset=0;boxes=set()
    with path.open('rb') as f:
        while offset+8<=size:
            f.seek(offset);h=f.read(8);n=int.from_bytes(h[:4],'big');kind=h[4:8];minimum=8
            if n==1:n=int.from_bytes(f.read(8),'big');minimum=16
            elif n==0:n=size-offset
            if n<minimum or offset+n>size or (kind==b'mdat' and n==minimum):raise ValueError('Invalid MP4 box')
            boxes.add(kind);offset+=n
    if offset!=size or not {b'ftyp',b'moov',b'mdat'}<=boxes:raise ValueError('Incomplete MP4 container')

def source_file(source):
    p=Path(source).absolute()
    if p.is_symlink() or not p.is_file() or p.suffix.lower() not in INPUTS:raise ValueError('Expected approved local video, not URL or symlink')
    return p.resolve()

def native_worker(source,timeout):
    vlc,version=runtime();instance=vlc.Instance('--intf=dummy','--no-video-title-show','--no-sout-keep','--no-sout-all')
    if instance is None:raise RuntimeError('libVLC initialization failed')
    player=media=None
    try:
        media=instance.media_new_path(str(source));media.add_option(SOUT);player=instance.media_player_new();player.set_media(media)
        if player.play()==-1:raise RuntimeError('libVLC playback failed')
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            state=player.get_state()
            if state==vlc.State.Ended:break
            if state==vlc.State.Error:raise RuntimeError('Native decode/encode failed')
            time.sleep(.15)
        else:raise TimeoutError('Native conversion timed out')
    finally:
        if player is not None:player.stop();player.release()
        if media is not None:media.release()
        instance.release()
    validate_mp4(Path('prepared.mp4'))
    Path('runtime.json').write_text(json.dumps(dict(engine='libvlc',engine_version=version,profile=PROFILE)),encoding='utf-8')

def prepare(source,output,timeout=14400):
    source=source_file(source);out=Path(output).absolute();before=source.stat()
    if out.suffix.lower()!='.mp4' or out.exists() or out.is_symlink() or not 1<=timeout<=86400:raise ValueError('Expected new MP4 and timeout 1–86400 seconds')
    out.parent.mkdir(parents=True,exist_ok=True);record=out.with_name('.'+out.name+'.zzx-vlc.json')
    if record.exists() or record.is_symlink():raise ValueError('Provenance already exists')
    with tempfile.TemporaryDirectory(prefix='.zzx-vlc-',dir=out.parent) as d:
        work=Path(d);subprocess.run([sys.executable,str(Path(__file__).resolve()),'_worker',str(source),str(timeout)],cwd=work,check=True,timeout=timeout+30)
        media=work/'prepared.mp4';validate_mp4(media);after=source.stat()
        if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):raise RuntimeError('Source changed during conversion')
        meta=json.loads((work/'runtime.json').read_text(encoding='utf-8'))
        if meta.get('engine')!='libvlc' or not str(meta.get('engine_version','')).startswith('3.') or meta.get('profile')!=PROFILE:raise RuntimeError('Invalid provenance')
        st=media.stat();meta.update(bytes=st.st_size,mtime_ns=st.st_mtime_ns);tmp=work/'meta.json';tmp.write_text(json.dumps(meta),encoding='utf-8');os.link(tmp,record)
        try:os.link(media,out)
        except BaseException:record.unlink();raise
    return out

def watch(archive,public,interval=30,once=False):
    archive=Path(archive).resolve(strict=True);public=Path(public).resolve()
    if not archive.is_dir() or archive==public or archive.is_relative_to(public) or public.is_relative_to(archive):raise ValueError('Archive and public export must be disjoint')
    runtime();seen={};retry={}
    while True:
        for p in sorted(archive.rglob('*')):
            if p.suffix.lower() not in INPUTS or not p.is_file() or p.is_symlink() or any(x.is_symlink() for x in p.parents if x!=archive and x.is_relative_to(archive)):continue
            try:
                st=p.stat();sig=(st.st_size,st.st_mtime_ns);stable=seen.get(p)==sig;seen[p]=sig
                if (not stable and not once) or time.monotonic()<retry.get(p,0):continue
                key=hashlib.sha256((p.relative_to(archive).as_posix()+str(sig)+PROFILE).encode()).hexdigest()[:16];out=public/'videoplayer'/'vlc'/f'{p.stem[:100]}-{key}.mp4'
                if not out.exists():print(prepare(p,out),flush=True)
            except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as e:retry[p]=time.monotonic()+300;print(f'Conversion failed: {p.name}: {e}',file=sys.stderr,flush=True)
        if once:return
        time.sleep(max(5,interval))

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='cmd',required=True);sub.add_parser('doctor');c=sub.add_parser('prepare');c.add_argument('source');c.add_argument('output');c.add_argument('--timeout',type=int,default=14400);w=sub.add_parser('watch');w.add_argument('--archive',required=True);w.add_argument('--public',required=True);w.add_argument('--interval',type=int,default=30);w.add_argument('--once',action='store_true');a=sub.add_parser('_worker');a.add_argument('source');a.add_argument('timeout',type=int);x=p.parse_args()
    if x.cmd=='doctor':print('Native libVLC:',runtime()[1])
    elif x.cmd=='prepare':print(prepare(x.source,x.output,x.timeout))
    elif x.cmd=='watch':watch(x.archive,x.public,x.interval,x.once)
    else:native_worker(source_file(x.source),x.timeout)
if __name__=='__main__':
    try:main()
    except (OSError,RuntimeError,ValueError,subprocess.SubprocessError) as e:sys.exit(str(e))
