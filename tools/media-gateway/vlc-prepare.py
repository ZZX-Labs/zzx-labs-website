#!/usr/bin/env python3
"""Operator-only VLC/libVLC media preparation. No remote command endpoint."""
import argparse, os, shutil, subprocess, tempfile
from pathlib import Path

INPUTS={'.mp4','.m4v','.mkv','.avi','.mov','.webm','.ogv','.mpg','.mpeg','.wmv','.flv','.ts','.vob'}
def executable(path=None):
    exe=path or shutil.which('cvlc') or shutil.which('vlc')
    if not exe and os.name=='nt':
        candidate=Path(os.environ.get('ProgramFiles',r'C:\Program Files'))/'VideoLAN/VLC/vlc.exe'
        if candidate.is_file():exe=str(candidate)
    if not exe:raise RuntimeError('Install a maintained VLC release from https://www.videolan.org/vlc/ or pass --vlc.')
    return str(Path(exe).resolve())
def prepare(exe, source, output, timeout=14400):
    source=Path(source).resolve(); output=Path(output).absolute()
    if not source.is_file() or source.suffix.lower() not in INPUTS:raise ValueError('Expected a local video file')
    if output.suffix.lower()!='.mp4' or output.exists():raise ValueError('Output must be a new MP4 file')
    output.parent.mkdir(parents=True,exist_ok=True)
    # Fixed output filename in a private working directory avoids sout syntax injection.
    with tempfile.TemporaryDirectory(prefix='.vlc-',dir=output.parent) as d:
        command=[exe,'-I','dummy','--no-one-instance','--no-video-title-show','--no-sout-all','--no-sout-keep','--play-and-exit','--sout','#transcode{vcodec=h264,vb=2500,acodec=mp4a,ab=160,channels=2}:std{access=file,mux=mp4,dst=prepared.mp4}',source.as_uri(),'vlc://quit']
        subprocess.run(command,cwd=d,check=True,timeout=timeout)
        prepared=Path(d)/'prepared.mp4'
        if not prepared.is_file() or prepared.stat().st_size<32:raise RuntimeError('VLC produced no usable output; verify encoder plugins')
        with prepared.open('rb') as fp:
            if fp.read(8)[4:8]!=b'ftyp':raise RuntimeError('VLC output is not an MP4 container')
        # Atomic publication without overwriting a concurrent export.
        os.link(prepared,output)
    return output

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--vlc');p.add_argument('--version',action='store_true');p.add_argument('--source',type=Path);p.add_argument('--output',type=Path);p.add_argument('--timeout',type=int,default=14400);a=p.parse_args();exe=executable(a.vlc)
    if a.version:subprocess.run([exe,'--version'],check=True,timeout=15);return
    if not a.source or not a.output:p.error('--source and --output required')
    print(prepare(exe,a.source,a.output,a.timeout))
if __name__=='__main__':main()
