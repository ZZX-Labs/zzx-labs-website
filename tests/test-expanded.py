#!/usr/bin/env python3
"""Inventory and gateway regression checks (stdlib only). Run after overlay installation."""
import importlib.util,json,re,tempfile,threading,unittest,urllib.request,urllib.error,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; W=ROOT/'__partials/widgets'
spec=importlib.util.spec_from_file_location('gateway',ROOT/'tools/media-gateway/gateway.py');g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
class Checks(unittest.TestCase):
 def test_inventory(self):
  ids=[x['id'] for x in json.loads((W/'manifest.json').read_text())['widgets']];self.assertEqual(len(ids),92);self.assertEqual(len(set(ids)),92)
  wrapper=ROOT/'__partials/bitcoin-ticker-widget.html'
  if wrapper.exists():self.assertEqual(set(ids),set(re.findall(r'data-widget="([\w-]+)"',wrapper.read_text())))
  switch=W/'bitcoin-ticker/widget-integrations.json'
  if switch.exists():self.assertEqual(set(ids)-{'bitcoin-ticker'}, {x['id'] for x in json.loads(switch.read_text())['widgets']})
  for i in ids:
   for name in ('widget.html','widget.js','widget.css'):self.assertTrue((W/i/name).is_file(),f'{i}/{name}')
 def test_gateway(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);d=root/'musicplayer';d.mkdir();(d/'song.mp3').write_bytes(b'0123456789');(d/'secret.txt').write_text('no');(d/'escape.mp3').symlink_to('/etc/passwd')
   server=g.ThreadingHTTPServer(('127.0.0.1',0),g.Handler);server.root=root;server.origins={'https://zzx-labs.io'};th=threading.Thread(target=server.serve_forever,daemon=True);th.start();url=f'http://127.0.0.1:{server.server_port}'
   try:
    with urllib.request.urlopen(url+'/catalog.json') as r:items=json.load(r)['items'];self.assertEqual(len(items),1)
    req=urllib.request.Request(url+items[0]['url'],headers={'Range':'bytes=2-5','Origin':'https://zzx-labs.io'})
    with urllib.request.urlopen(req) as r:self.assertEqual(r.status,206);self.assertEqual(r.read(),b'2345');self.assertEqual(r.headers['Access-Control-Allow-Origin'],'https://zzx-labs.io')
    for path in ['/media/musicplayer/secret.txt','/media/musicplayer/escape.mp3','/media/musicplayer/%2e%2e/secret.mp3']:
     with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(url+path)
     self.assertEqual(e.exception.code,404)
    with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(urllib.request.Request(url+items[0]['url'],headers={'Range':'bytes=100-200'}))
    self.assertEqual(e.exception.code,416)
   finally:server.shutdown();server.server_close();th.join()
 def test_zip_traversal(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);archive=root/'bad.zip'
   with zipfile.ZipFile(archive,'w') as z:z.writestr('../outside.gif',b'x')
   with self.assertRaises(ValueError):g.extract(archive,root/'media','gif-war-chest')
   with zipfile.ZipFile(archive,'w') as z:z.writestr('ok.gif',b'GIF89a')
   self.assertEqual(g.extract(archive,root/'media','gif-war-chest'),1)
if __name__=='__main__':unittest.main()
