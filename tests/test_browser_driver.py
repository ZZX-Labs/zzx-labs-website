"""Protocol checks for the ChromeDriver client; no browser prerequisite."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tools.widgets.browser_driver import Browser

class DriverProtocol(unittest.TestCase):
    def setUp(self):
        self.calls=[];calls=self.calls
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*_):pass
            def do_POST(self):
                payload=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                calls.append((self.path,payload))
                value={'error':'javascript error','message':'fixture error'} if payload.get('script')=='throw' else 42
                self.send_response(200);self.end_headers();self.wfile.write(json.dumps({'value':value}).encode())
            def do_DELETE(self):
                calls.append((self.path,None));self.send_response(200);self.end_headers();self.wfile.write(b'{"value":null}')
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.thread=Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.browser=Browser();self.browser.origin=f'http://127.0.0.1:{self.server.server_port}';self.browser.session='fixture'
    def tearDown(self):
        self.browser.close();self.server.shutdown();self.server.server_close();self.thread.join(timeout=5)
    def test_javascript_arguments_are_structured(self):
        self.assertEqual(self.browser.execute('return arguments[0]',{'hello':'world'}),42)
        self.assertEqual(self.calls[0],('/session/fixture/execute/sync',{'script':'return arguments[0]','args':[{'hello':'world'}]}))
    def test_cdp_command_uses_session_endpoint(self):
        self.assertEqual(self.browser.cdp('Network.enable'),42)
        self.assertEqual(self.calls[0],('/session/fixture/goog/cdp/execute',{'cmd':'Network.enable','params':{}}))
    def test_protocol_errors_are_failures(self):
        with self.assertRaisesRegex(RuntimeError,'fixture error'):self.browser.execute('throw')
if __name__=='__main__':unittest.main()
