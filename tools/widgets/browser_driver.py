"""Small standard-library W3C WebDriver client; uses installed ChromeDriver."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

class Browser:
    def __init__(self):
        self.process = None
        self.session = None
        self.capabilities = {}
        self.log = tempfile.TemporaryFile(mode='w+b')
        self.profile = tempfile.TemporaryDirectory(prefix='zzx-browser-')
    def request(self, method, path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        req = urllib.request.Request(self.origin+path, data=body, method=method,
                                     headers={'Content-Type':'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=80) as response:
                value = json.load(response).get('value')
        except urllib.error.HTTPError as error:
            raise RuntimeError(error.read().decode(errors='replace')) from error
        if isinstance(value, dict) and value.get('error'):
            raise RuntimeError(value.get('message', value['error']))
        return value
    def __enter__(self):
        try:
            driver = os.environ.get('CHROMEDRIVER') or shutil.which('chromedriver')
            if not driver:
                raise RuntimeError('ChromeDriver not found; set CHROMEDRIVER to its installed executable')
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
            self.origin=f'http://127.0.0.1:{port}'
            self.process=subprocess.Popen([driver,f'--port={port}','--allowed-ips=127.0.0.1'],
                                           stdout=self.log,stderr=subprocess.STDOUT)
            deadline=time.monotonic()+15
            while True:
                try:
                    self.request('GET','/status');break
                except (OSError,RuntimeError):
                    if time.monotonic()>deadline or self.process.poll() is not None:
                        self.log.seek(0)
                        raise RuntimeError('ChromeDriver startup failed: '+self.log.read().decode(errors='replace'))
                    time.sleep(.1)
            args=['--headless=new','--disable-dev-shm-usage','--disable-background-networking',
                  '--disable-default-apps','--disable-extensions','--no-first-run',
                  '--user-data-dir='+self.profile.name]
            options={'args':args}
            binary=os.environ.get('CHROME_BIN') or os.environ.get('CHROMIUM')
            if binary: options['binary']=str(Path(binary).resolve())
            value=self.request('POST','/session',{'capabilities':{'alwaysMatch':{
                'browserName':'chrome','goog:chromeOptions':options}}})
            self.session=value['sessionId']
            self.capabilities=value.get('capabilities',{})
            return self
        except BaseException:
            self.close();raise
    def execute(self,script,*args):
        return self.request('POST',f'/session/{self.session}/execute/sync',{'script':script,'args':list(args)})
    def cdp(self,command,params=None):
        return self.request('POST',f'/session/{self.session}/goog/cdp/execute',{'cmd':command,'params':params or {}})
    def navigate(self,url):
        return self.request('POST',f'/session/{self.session}/url',{'url':url})
    def wait(self,script,timeout=40):
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            value=self.execute(script)
            if value:return value
            time.sleep(.1)
        raise AssertionError('Browser condition timed out: '+script)
    def close(self):
        if self.session:
            try:self.request('DELETE',f'/session/{self.session}')
            except (OSError,RuntimeError):pass
            self.session=None
        if self.process:
            self.process.terminate()
            try:self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:self.process.kill();self.process.wait()
        self.profile.cleanup();self.log.close()
    def __exit__(self,*_):self.close()
