"""Serve the real HUD assets and assert root/project-prefix HTTP accessibility."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
import urllib.request
ROOT=Path(__file__).resolve().parents[1]

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
    def translate_path(self,path):
        if path.startswith('/repo/'):
            path=path[len('/repo'):]
        return super().translate_path(path)

def main():
    manifest=json.loads((ROOT/'__partials/widgets/manifest.json').read_text(encoding='utf-8'))
    paths=['/__partials/bitcoin-ticker-widget.html','/__partials/bitcoin-ticker-widget.css',
           '/__partials/bitcoin-ticker-widget.js','/static/js/modules/ticker-loader.js',
           '/__partials/widgets/hud-state.js','/__partials/widgets/_core/widget-core.js',
           '/__partials/widgets/_core/widget-core.css','/__partials/widgets/manifest.json']
    for row in manifest.get('widgets',[]):
        if row.get('enabled') is not False:
            paths.extend(f'/__partials/widgets/{row["id"]}/widget.{ext}' for ext in ['html','css','js'])
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT)))
    worker=Thread(target=server.serve_forever,daemon=True);worker.start()
    try:
        for prefix in ['', '/repo']:
            for path in sorted(set(paths)):
                address=f'http://127.0.0.1:{server.server_port}{prefix}{path}'
                try:
                    with urllib.request.urlopen(address,timeout=10) as response:
                        body=response.read()
                        if response.status!=200 or not body:
                            raise AssertionError(f'Missing or empty HUD asset: {prefix}{path}')
                except urllib.error.HTTPError as error:
                    raise AssertionError(f'HTTP {error.code}: {prefix}{path}') from error
        print(json.dumps({'asset_paths':len(set(paths)),'prefixes':['','/repo'],'status':'passed'}))
    finally:
        server.shutdown();server.server_close();worker.join(timeout=5)
if __name__=='__main__':main()
