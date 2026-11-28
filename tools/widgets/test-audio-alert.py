#!/usr/bin/env python3
"""Standard-library catalog and media gateway regression tests."""
import importlib.util, json, tempfile, unittest, wave, threading, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
catalog=load('catalog','tools/widgets/build-alert-catalog.py');gateway=load('gateway','tools/media-gateway/gateway.py')
class AudioAlertTests(unittest.TestCase):
    def test_defaults(self):
        root=ROOT/'static/audio/alerts'; data=json.loads((root/'manifest.json').read_text())
        files={x['path'] for x in data['items']}
        for category in ('update','notification','alert','alarm','fx'):
            name=f'zzx-{category}.wav';self.assertIn(name,files)
            with wave.open(str(root/name),'rb') as f:self.assertGreater(f.getnframes(),100);self.assertLess(f.getnframes()/f.getframerate(),2)
    def test_catalog(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);(r/'nested').mkdir();(r/'nested'/'a b.ogg').write_bytes(b'ogg');(r/'placeholder.mp3').write_bytes(b'0');(r/'private.txt').write_text('private');(r/'.secret.wav').write_bytes(b'abc')
            try:(r/'symlink.wav').symlink_to(r/'nested'/'a b.ogg')
            except OSError:pass
            self.assertEqual([x['path'] for x in catalog.catalog(r)['items']],['nested/a b.ogg'])
    def test_gateway(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);(r/'alerts').mkdir();(r/'alerts'/'zzx-alert.wav').write_bytes((ROOT/'static/audio/alerts/zzx-alert.wav').read_bytes());(r/'alerts'/'private.txt').write_text('private')
            server=gateway.ThreadingHTTPServer(('127.0.0.1',0),gateway.Handler);server.root=r;server.origins={'https://zzx-labs.io'};t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
            base=f'http://127.0.0.1:{server.server_port}'
            try:
                with urllib.request.urlopen(base+'/catalog.json') as response:items=json.load(response)['items']
                self.assertEqual(len(items),1);self.assertEqual(items[0]['collection'],'alerts')
                req=urllib.request.Request(base+items[0]['url'],headers={'Range':'bytes=0-3','Origin':'https://zzx-labs.io'})
                with urllib.request.urlopen(req) as response:self.assertEqual(response.status,206);self.assertEqual(response.read(),b'RIFF');self.assertEqual(response.headers['Access-Control-Allow-Origin'],'https://zzx-labs.io')
                with self.assertRaises(urllib.error.HTTPError):urllib.request.urlopen(base+'/media/alerts/private.txt')
            finally:server.shutdown();server.server_close();t.join()
if __name__=='__main__':unittest.main()
