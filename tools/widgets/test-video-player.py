#!/usr/bin/env python3
"""Media catalog and operator-only VLC adapter tests (no VLC installation required)."""
import importlib.util, json, tempfile, unittest, zipfile, threading, urllib.request
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[2]
def load(name,rel):
    spec=importlib.util.spec_from_file_location(name,ROOT/rel);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
catalog=load('video_catalog','tools/widgets/build-video-catalog.py')
gateway=load('gateway','tools/media-gateway/gateway.py')
vlc=load('vlc_prepare','tools/media-gateway/vlc-prepare.py')
class Tests(unittest.TestCase):
    def test_catalog(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);(r/'videos').mkdir();(r/'videos'/'a b.mp4').write_bytes(b'fixture');(r/'videos'/'fake.mp4').write_bytes(b'0');(r/'example.m3u').write_text('#EXTM3U\nvideos/a b.mp4');(r/'secret.txt').write_text('private')
            try:(r/'link.mp4').symlink_to(r/'videos'/'a b.mp4')
            except OSError:pass
            self.assertEqual([x['url'] for x in catalog.build(r)['items']],['example.m3u','videos/a%20b.mp4'])
    def test_gateway(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);archive=r/'fixture.zip';public=r/'public'
            with zipfile.ZipFile(archive,'w') as z:z.writestr('video.mp4',b'video');z.writestr('list.m3u','#EXTM3U\nvideo.mp4');z.writestr('sub.vtt','WEBVTT\n');z.writestr('private.txt','private')
            self.assertEqual(gateway.extract(archive,public,'videoplayer'),3)
            self.assertEqual(len(gateway.scan(public)['items']),3)
            self.assertIn('alerts',gateway.COLLECTIONS);self.assertIn('.pls',gateway.COLLECTIONS['musicplayer'])
    def test_gateway_http(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);(r/'videoplayer').mkdir();(r/'videoplayer'/'stream.m3u8').write_text('#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:4,\nsegment.ts');(r/'videoplayer'/'segment.ts').write_bytes(b'0123456789')
            server=gateway.ThreadingHTTPServer(('127.0.0.1',0),gateway.Handler);server.root=r;server.origins={'https://zzx-labs.io'};thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            base=f'http://127.0.0.1:{server.server_port}/media/videoplayer/'
            try:
                with urllib.request.urlopen(base+'stream.m3u8') as response:
                    self.assertEqual(response.headers['Content-Type'],'application/vnd.apple.mpegurl');self.assertEqual(response.headers['Cache-Control'],'no-cache')
                req=urllib.request.Request(base+'segment.ts',headers={'Range':'bytes=0-3','Origin':'https://zzx-labs.io'})
                with urllib.request.urlopen(req) as response:
                    self.assertEqual(response.status,206);self.assertEqual(response.headers['Content-Type'],'video/mp2t');self.assertEqual(response.read(),b'0123');self.assertEqual(response.headers['Access-Control-Allow-Origin'],'https://zzx-labs.io')
            finally:server.shutdown();server.server_close();thread.join()
    def test_vlc_command_and_publication(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);src=r/'A & B.mkv';src.write_bytes(b'fixture');out=r/'public'/'test.mp4'
            def fake(cmd,**kwargs):
                self.assertEqual(cmd[0],'/usr/bin/cvlc');self.assertIn(src.as_uri(),cmd);self.assertNotIn('shell',kwargs);self.assertIn('dst=prepared.mp4',next(x for x in cmd if x.startswith('#transcode')));Path(kwargs['cwd'],'prepared.mp4').write_bytes(b'\x00\x00\x00\x18ftyp'+b'0'*56)
            with patch.object(vlc.subprocess,'run',side_effect=fake):self.assertEqual(vlc.prepare('/usr/bin/cvlc',src,out),out)
            self.assertEqual(out.stat().st_size,64)
            with self.assertRaises(ValueError):vlc.prepare('/usr/bin/cvlc',src,out)
if __name__=='__main__':unittest.main()
