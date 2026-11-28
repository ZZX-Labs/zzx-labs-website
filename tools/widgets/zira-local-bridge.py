#!/usr/bin/env python3
"""Loopback-only development bridge for ZIRA AI and Ollama (Python standard library)."""
import argparse
import json
import re
import urllib.request
from urllib.parse import urlsplit

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None
from wsgiref.simple_server import make_server, WSGIRequestHandler

LIMIT=2*1024*1024

def create_app(models, origin, upstream=None):
    if not models or any(not re.fullmatch(r'[\w.\-:/]{1,100}', m) for m in models):
        raise ValueError('Explicit Ollama model allowlist required')
    parsed=urlsplit(origin)
    if parsed.scheme not in ('http','https') or parsed.hostname not in ('127.0.0.1','localhost','::1') or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        raise ValueError('Trusted origin must be an exact loopback origin')
    def infer(payload):
        req=urllib.request.Request('http://127.0.0.1:11434/api/chat',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json'},method='POST')
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
        with opener.open(req,timeout=80) as response:
            raw=response.read(262145)
            if len(raw)>262144: raise ValueError('Model response too large')
            return json.loads(raw)['message']['content']
    def app(environ,start_response):
        permitted=environ.get('HTTP_ORIGIN')==origin
        def respond(status,data=None):
            body=b'' if data is None else json.dumps(data,ensure_ascii=False).encode()
            headers=[('Content-Type','application/json'),('Content-Length',str(len(body))),('Cache-Control','no-store'),('Vary','Origin')]
            if permitted: headers += [('Access-Control-Allow-Origin',origin),('Access-Control-Allow-Methods','POST, OPTIONS'),('Access-Control-Allow-Headers','Content-Type')]
            start_response(status,headers);return [body]
        if environ.get('PATH_INFO')!='/api/zira-ai': return respond('404 Not Found',{'error':'Unknown path'})
        if environ.get('HTTP_HOST','').split(':')[0] not in ('127.0.0.1','localhost'):return respond('403 Forbidden',{'error':'Host denied'})
        if not permitted:return respond('403 Forbidden',{'error':'Origin denied'})
        if environ.get('REQUEST_METHOD')=='OPTIONS':return respond('204 No Content')
        if environ.get('REQUEST_METHOD')!='POST':return respond('405 Method Not Allowed',{'error':'POST required'})
        if environ.get('CONTENT_TYPE','').split(';')[0].strip().lower()!='application/json':return respond('415 Unsupported Media Type',{'error':'JSON required'})
        try:
            n=int(environ.get('CONTENT_LENGTH',''))
            if not 0<n<=LIMIT: return respond('413 Content Too Large',{'error':'Invalid request size'})
            data=json.loads(environ['wsgi.input'].read(n))
        except (ValueError,UnicodeError):return respond('400 Bad Request',{'error':'Invalid JSON'})
        if not isinstance(data,dict) or data.get('agent')!='zira-ai':return respond('400 Bad Request',{'error':'Invalid request'})
        model=data.get('model',models[0]);messages=data.get('messages')
        if model not in models:return respond('400 Bad Request',{'error':'Model not allowed'})
        if not isinstance(messages,list) or not 1<=len(messages)<=21 or len(messages)%2!=1:return respond('400 Bad Request',{'error':'Invalid history'})
        clean=[]
        for i,m in enumerate(messages):
            role='user' if i%2==0 else 'assistant'
            if not isinstance(m,dict) or m.get('role')!=role or not isinstance(m.get('content'),str) or not m['content'].strip() or len(m['content'])>(4000 if role=='user' else 24000):return respond('400 Bad Request',{'error':'Invalid message'})
            clean.append({'role':role,'content':m['content']})
        try:
            reply=(upstream or infer)({'model':model,'messages':clean,'stream':False,'options':{'num_predict':2048}})
            if not isinstance(reply,str) or not reply.strip() or len(reply)>24000:raise ValueError('Invalid reply')
        except Exception:return respond('502 Bad Gateway',{'error':'Local inference failed'})
        return respond('200 OK',{'reply':reply})
    return app

class QuietHandler(WSGIRequestHandler):
    def log_message(self, format, *args):pass

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model',action='append',required=True)
    parser.add_argument('--origin',default='http://127.0.0.1:8000',help='Exact trusted local website origin')
    parser.add_argument('--port',type=int,default=8767)
    args=parser.parse_args()
    with make_server('127.0.0.1',args.port,create_app(args.model,args.origin),handler_class=QuietHandler) as server:
        print(f'ZIRA AI local bridge on 127.0.0.1:{args.port}; trusted origin: {args.origin}')
        server.serve_forever()
