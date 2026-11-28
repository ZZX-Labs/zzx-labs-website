#!/usr/bin/env python3
"""Read-only, explicit public-media export; put behind an HTTPS reverse proxy."""
import argparse, hashlib, json, mimetypes, os, re, shutil, time, zipfile
from pathlib import Path, PurePosixPath
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, unquote, urlsplit
from datetime import datetime, timezone
COLLECTIONS={'alerts':{'.wav','.mp3','.ogg','.oga','.opus','.m4a','.aac','.flac'},'musicplayer':{'.mp3','.ogg','.oga','.m4a','.wav','.flac','.aac','.opus','.m3u','.m3u8','.pls'},'videoplayer':{'.mp4','.m4v','.webm','.ogv','.mov','.m3u','.m3u8','.pls','.vtt','.srt','.ts','.m4s'},'gif-war-chest':{'.gif'},'meme-war-chest':{'.gif','.png','.jpg','.jpeg','.webp'},'btc-gif':{'.gif'},'btc-gif-price':{'.gif'}}
MAX_EXTRACT=20*1024**3

def allowed(relative):
    return len(relative.parts)>=2 and relative.parts[0] in COLLECTIONS and relative.suffix.lower() in COLLECTIONS[relative.parts[0]] and not any(x.startswith('.') or x in ('','..') for x in relative.parts)

def extract(archive, root, collection):
    """Import only media from a ZIP into one explicitly chosen public collection."""
    if collection not in COLLECTIONS: raise ValueError('unknown collection')
    root=Path(root).resolve(); dest=root/collection; dest.mkdir(parents=True,exist_ok=True)
    if dest.is_symlink(): raise ValueError('symlink destination')
    with zipfile.ZipFile(archive) as z:
        entries=[]; total=0; seen=set()
        for info in z.infolist():
            raw=info.filename; p=PurePosixPath(raw)
            if '\\' in raw or p.is_absolute() or '..' in p.parts or any(':' in x for x in p.parts) or ((info.external_attr>>16)&0o170000)==0o120000:raise ValueError('unsafe archive entry')
            if info.is_dir() or not allowed(PurePosixPath(collection)/p):continue
            total+=info.file_size
            if total>MAX_EXTRACT or len(entries)>=100000:raise ValueError('archive exceeds extraction budget')
            out=dest.joinpath(*p.parts)
            if out in seen or out.exists() or not out.resolve().is_relative_to(dest.resolve()):raise ValueError('duplicate or unsafe output: '+str(p))
            seen.add(out);entries.append((info,out))
        for info,out in entries:
            out.parent.mkdir(parents=True,exist_ok=True)
            with z.open(info) as src,out.open('xb') as dst:shutil.copyfileobj(src,dst,1024*1024)
    return len(entries)

def scan(root):
    root=Path(root).resolve(); items=[]
    for collection in sorted(COLLECTIONS):
        d=root/collection
        if not d.is_dir() or d.is_symlink():continue
        for f in sorted(d.rglob('*')):
            rel=f.relative_to(root)
            if not f.is_file() or f.is_symlink() or not f.resolve().is_relative_to(root) or not allowed(rel) or any(p.is_symlink() for p in f.parents if p!=root and p.is_relative_to(root)):continue
            s=f.stat();
            if collection=='videoplayer' and s.st_size <= 1:continue
            path=rel.as_posix(); item={'id':hashlib.sha256(path.encode()).hexdigest()[:20],'collection':collection,'title':f.stem,'url':'/media/'+quote(path,safe='/')+'?v='+str(s.st_mtime_ns),'bytes':s.st_size,'modified_at':datetime.fromtimestamp(s.st_mtime,timezone.utc).isoformat()}
            if collection=='videoplayer' and f.suffix.lower()=='.mp4':
                side=f.with_name('.'+f.name+'.zzx-vlc.json')
                try:
                    if not side.is_symlink() and side.stat().st_size<=4096:
                        m=json.loads(side.read_text(encoding='utf-8'))
                        if isinstance(m,dict) and m.get('engine')=='libvlc' and isinstance(m.get('engine_version'),str) and m.get('bytes')==s.st_size and m.get('mtime_ns')==s.st_mtime_ns:
                            item.update(engine='libvlc',engine_version=m['engine_version'][:100],profile=str(m.get('profile',''))[:80])
                except (OSError,ValueError):pass
            if collection.startswith('btc-gif'):item['conditions']=[rel.parts[1] if len(rel.parts)>2 else 'neutral'];item['weight']=1
            items.append(item)
    return {'schema':1,'items':items}

class Handler(BaseHTTPRequestHandler):
    server_version='ZZXMedia/1.0'
    def end_headers(self):
        origin=self.headers.get('Origin'); allowed_origins=self.server.origins
        if origin in allowed_origins:self.send_header('Access-Control-Allow-Origin',origin);self.send_header('Vary','Origin');self.send_header('Access-Control-Expose-Headers','ETag, Content-Range, Accept-Ranges, Content-Length')
        self.send_header('X-Content-Type-Options','nosniff');super().end_headers()
    def send_json(self,obj,head=False,cache='no-cache'):
        raw=json.dumps(obj,separators=(',',':')).encode();etag='"'+hashlib.sha256(raw).hexdigest()+'"'
        if self.headers.get('If-None-Match')==etag:self.send_response(304);self.send_header('ETag',etag);self.end_headers();return
        self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Cache-Control',cache);self.send_header('ETag',etag);self.send_header('Content-Length',str(len(raw)));self.end_headers()
        if not head:self.wfile.write(raw)
    def do_HEAD(self):self.serve(True)
    def do_GET(self):self.serve(False)
    def serve(self,head):
        path=urlsplit(self.path).path
        if path=='/health.json':return self.send_json({'status':'online'},head,'no-store')
        if path=='/catalog.json':
            try:return self.send_json(scan(self.server.root),head)
            except OSError:return self.send_error(503,'Catalog unavailable')
        if not path.startswith('/media/'):return self.send_error(404)
        rel=PurePosixPath(unquote(path[len('/media/'):]))
        if rel.is_absolute() or not allowed(rel) or '\\' in str(rel):return self.send_error(404)
        f=self.server.root.joinpath(*rel.parts)
        if not f.resolve().is_relative_to(self.server.root) or any(p.is_symlink() for p in [f,*f.parents] if p!=self.server.root and p.is_relative_to(self.server.root)):return self.send_error(404)
        try:fp=f.open('rb')
        except OSError:return self.send_error(404)
        with fp:
            size=os.fstat(fp.fileno()).st_size;start=0;end=size-1;range_header=self.headers.get('Range');partial=False
            if range_header:
                m=re.fullmatch(r'bytes=(\d*)-(\d*)',range_header)
                if m and (m[1] or m[2]):
                    if m[1]:start=int(m[1]);end=min(end,int(m[2])) if m[2] else end
                    else:start=max(0,size-int(m[2]))
                    partial=0<=start<=end<size
                if not partial:self.send_response(416);self.send_header('Content-Range',f'bytes */{size}');self.send_header('Content-Length','0');self.end_headers();return
            self.send_response(206 if partial else 200);self.send_header('Content-Type', {'.m3u8':'application/vnd.apple.mpegurl','.m3u':'audio/x-mpegurl','.pls':'audio/x-scpls','.vtt':'text/vtt','.ts':'video/mp2t','.m4s':'video/iso.segment'}.get(f.suffix.lower()) or mimetypes.guess_type(f.name)[0] or 'application/octet-stream');self.send_header('Accept-Ranges','bytes');self.send_header('Content-Length',str(max(0,end-start+1)));self.send_header('Cache-Control','no-cache' if f.suffix.lower() in {'.m3u8','.m3u','.pls'} else 'public, max-age=3600')
            if partial:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
            self.end_headers()
            if not head:
                fp.seek(start);remaining=end-start+1
                try:
                    while remaining>0:
                        buf=fp.read(min(remaining,1024*1024))
                        if not buf:break
                        self.wfile.write(buf);remaining-=len(buf)
                except (BrokenPipeError,ConnectionResetError):pass

def main():
    ap=argparse.ArgumentParser();sub=ap.add_subparsers(dest='command',required=True)
    s=sub.add_parser('serve');s.add_argument('--root',type=Path,required=True);s.add_argument('--host',default='127.0.0.1');s.add_argument('--port',type=int,default=8787);s.add_argument('--origin',action='append',default=['https://zzx-labs.io','https://www.zzx-labs.io'])
    i=sub.add_parser('import-zip');i.add_argument('--root',type=Path,required=True);i.add_argument('--archive',type=Path,required=True);i.add_argument('--collection',choices=COLLECTIONS,required=True)
    c=sub.add_parser('catalog');c.add_argument('--root',type=Path,required=True)
    args=ap.parse_args()
    if args.command=='import-zip':print(f'Imported {extract(args.archive,args.root,args.collection)} files');return
    if args.command=='catalog':print(json.dumps(scan(args.root),indent=2));return
    root=args.root.resolve();root.mkdir(parents=True,exist_ok=True);server=ThreadingHTTPServer((args.host,args.port),Handler);server.root=root;server.origins=set(args.origin);print(f'Public read-only export: {root} on {args.host}:{args.port}',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=='__main__':main()
