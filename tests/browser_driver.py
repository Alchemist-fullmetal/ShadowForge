"""Minimal local Chrome DevTools client. Requires Python 3 and websocket-client."""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import urllib.request
import websocket

ROOT=Path(__file__).resolve().parents[1]
class Browser:
    def __init__(self,exe=None,software=False):
        self.tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        candidates=[exe,os.getenv('CHROME'),shutil.which('chromium'),shutil.which('google-chrome'),
                    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe']
        self.exe=next(Path(p) for p in candidates if p and Path(p).is_file())
        flags=['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
               '--user-data-dir='+self.tmp.name,'--no-first-run','--disable-extensions',
               '--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps',
               '--disable-background-timer-throttling','--disable-renderer-backgrounding','--window-size=1280,800']
        if software: flags+=['--disable-webgl']
        if os.getenv('ARENA_TEST_CONTAINED')=='1': flags+=['--no-sandbox','--disable-crashpad-for-testing']
        self.proc=subprocess.Popen([str(self.exe),*flags,'about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        portfile=Path(self.tmp.name)/'DevToolsActivePort'
        for _ in range(200):
            try:
                port=portfile.read_text().splitlines()[0]
                break
            except (OSError,IndexError): pass
            if self.proc.poll() is not None:raise RuntimeError('Browser exited '+str(self.proc.returncode))
            time.sleep(.08)
        else: raise RuntimeError('Browser did not open a local debugging port')
        base='http://127.0.0.1:'+port
        self.version=json.load(urllib.request.urlopen(base+'/json/version'))['Browser']
        tabs=json.load(urllib.request.urlopen(base+'/json/list'))
        self.ws=websocket.create_connection(next(t['webSocketDebuggerUrl'] for t in tabs if t['type']=='page'),suppress_origin=True,timeout=40)
        self.seq=0;self.errors=[];self.requests=[];self.cast=None
        for name in ['Runtime.enable','Page.enable','Network.enable']: self.call(name)
        self.call('Emulation.setDeviceMetricsOverride',width=1280,height=800,deviceScaleFactor=1,mobile=False)
    def call(self,method,**params):
        self.seq+=1
        request_id=self.seq
        self.ws.send(json.dumps(dict(id=request_id,method=method,params=params)))
        while True:
            msg=json.loads(self.ws.recv())
            if msg.get('method')=='Runtime.exceptionThrown':
                e=msg['params']['exceptionDetails'];self.errors.append(e.get('exception',{}).get('description',e['text']))
            if msg.get('method')=='Network.requestWillBeSent':
                self.requests.append(msg['params']['request']['url'])
            if msg.get('method')=='Page.screencastFrame':
                p=msg['params']
                self.seq+=1
                self.ws.send(json.dumps(dict(id=self.seq,method='Page.screencastFrameAck',params={'sessionId':p['sessionId']})))
                if self.cast is not None:self.cast.append((p['metadata'].get('timestamp'),p['data']))
            if msg.get('id')==request_id:
                if 'error' in msg:raise RuntimeError(msg['error'])
                return msg.get('result',{})
    def js(self,expression):
        res=self.call('Runtime.evaluate',expression=expression,returnByValue=True,awaitPromise=True)
        if 'exceptionDetails' in res:raise RuntimeError(res['exceptionDetails'])
        return res['result'].get('value')
    def wait(self,condition,limit=12):
        end=time.monotonic()+limit
        while time.monotonic()<end:
            if self.js(condition):return
            time.sleep(.04)
        raise AssertionError(condition+' timed out '+str(self.errors))
    def open(self):
        self.call('Page.navigate',url=(ROOT/'index.html').as_uri()+'#verify')
        self.wait('!!window.inspectArena',30)
        self.js('inspectArena.setSeed(43121)')
    def click(self,selector):
        p=self.js('(()=>{const e=document.querySelector('+json.dumps(selector)+');e.scrollIntoView({block:"nearest"});const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()')
        for typ in ['mousePressed','mouseReleased']: self.call('Input.dispatchMouseEvent',type=typ,x=p[0],y=p[1],button='left',clickCount=1)
    def key(self,key,down):
        self.call('Input.dispatchKeyEvent',type='keyDown' if down else 'keyUp',key=key)
    def tap(self,key):
        self.key(key,True);self.key(key,False)
    def shot(self,name):
        data=self.call('Page.captureScreenshot',format='jpeg',quality=91,fromSurface=True)
        (ROOT/'evidence'/(name+'.jpg')).write_bytes(base64.b64decode(data['data']))
    def close(self):
        if self.ws is None:return
        ws,self.ws=self.ws,None
        try:
            if ws.connected:ws.send(json.dumps(dict(id=self.seq+1,method='Browser.close')))
        finally:
            ws.close()
            try:self.proc.wait(timeout=7)
            except subprocess.TimeoutExpired:self.proc.terminate()
            self.tmp.cleanup()

