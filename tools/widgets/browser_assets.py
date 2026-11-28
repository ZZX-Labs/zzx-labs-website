"""Serve controlled test assets through Chrome's native request interception."""
import base64
import json
from threading import Event,Thread
import urllib.request
import websocket

class AssetInterceptor:
    def __init__(self,browser,handler):
        self.browser=browser;self.handler=handler;self.stopped=Event();self.ready=Event()
        self.errors=[];self.next_id=2;self.ws=None;self.thread=None
    def __enter__(self):
        info=self.browser.cdp('Target.getTargetInfo')['targetInfo']
        # ChromeDriver exposes the debugger endpoint in its session capabilities.
        capabilities=self.browser.capabilities
        debug=capabilities.get('goog:chromeOptions',{}).get('debuggerAddress')
        if not debug:raise RuntimeError('ChromeDriver did not expose debuggerAddress')
        with urllib.request.urlopen('http://'+debug+'/json/list',timeout=10) as response:targets=json.load(response)
        target=next(t for t in targets if t['id']==info['targetId'])
        self.ws=websocket.create_connection(target['webSocketDebuggerUrl'],timeout=1,suppress_origin=True,http_no_proxy=['127.0.0.1','localhost'])
        self.ws.send(json.dumps({'id':1,'method':'Fetch.enable','params':{
            'patterns':[{'urlPattern':'*','requestStage':'Request'}]}}))
        self.thread=Thread(target=self._receive,daemon=True);self.thread.start()
        if not self.ready.wait(10):
            self.close();raise RuntimeError('Browser request interception did not initialize: '+repr(self.errors))
        if self.errors:self.close();raise RuntimeError(repr(self.errors))
        return self
    def _send(self,method,params):
        request={'id':self.next_id,'method':method,'params':params};self.next_id+=1
        self.ws.send(json.dumps(request))
    def _receive(self):
        while not self.stopped.is_set():
            try:
                message=json.loads(self.ws.recv())
                if message.get('id')==1:
                    if 'error' in message:self.errors.append(message['error'])
                    self.ready.set()
                if message.get('method')!='Fetch.requestPaused':continue
                params=message['params'];request_id=params['requestId']
                response=self.handler(params['request']['url'])
                if response is None:
                    self._send('Fetch.failRequest',{'requestId':request_id,'errorReason':'BlockedByClient'})
                else:
                    code,mime,body=response
                    if isinstance(body,str):body=body.encode('utf-8')
                    self._send('Fetch.fulfillRequest',{'requestId':request_id,'responseCode':code,
                      'responseHeaders':[{'name':'Content-Type','value':mime},{'name':'Cache-Control','value':'no-store'}],
                      'body':base64.b64encode(body).decode('ascii')})
            except websocket.WebSocketTimeoutException:continue
            except (OSError,ValueError,websocket.WebSocketException,StopIteration) as error:
                if not self.stopped.is_set():self.errors.append(str(error))
                break
    def close(self):
        self.stopped.set()
        if self.ws:
            try:self.ws.close()
            except (OSError,websocket.WebSocketException):pass
        if self.thread:self.thread.join(timeout=3)
    def __exit__(self,*_):self.close()
