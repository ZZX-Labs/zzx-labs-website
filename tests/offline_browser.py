"""Real DOM regressions with synthetic data and external networking blocked."""
import json
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tools.widgets.browser_driver import Browser

BOOTSTRAP=r'''
const assets=arguments[0],prefix=arguments[1];
window.ZZX={PREFIX:prefix};window.__zzx_partials_ready=true;
window.__zzxTest={errors:[],missing:new Set()};
window.addEventListener('error',e=>window.__zzxTest.errors.push(String(e.message)));
window.addEventListener('unhandledrejection',e=>window.__zzxTest.errors.push(String(e.reason)));
document.head.innerHTML='<base href="https://zzx.test'+prefix+'/">';
document.body.innerHTML='<div id="ticker-container"></div>';
const NativeURL=window.URL;window.URL=class extends NativeURL{
  constructor(value,base){super(value,base==='about:blank'?document.baseURI:base)}
};
const storage=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{
  getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)
}});
assets['/bitcoin/bpi/api/latest.json']=JSON.stringify({price_usd:90000,unweighted_price_usd:90000,
  updated_at:new Date().toISOString(),national_bpi:{US:{weighted_price_usd:90100}},global_bpi:{weighted_price_usd:90200}});
const lookup=raw=>{const u=new URL(raw,document.baseURI);let path=u.pathname;
 if(prefix&&path.startsWith(prefix+'/'))path=path.slice(prefix.length);
 return u.origin==='https://zzx.test'?assets[path]:undefined;};
window.fetch=async raw=>{const address=typeof raw==='string'?raw:raw.url||String(raw),body=lookup(address);
 if(body===undefined)window.__zzxTest.missing.add(address.split('?')[0]);
 return new Response(body??'Not supplied',{status:body===undefined?404:200});};
const native=Node.prototype.appendChild;
Node.prototype.appendChild=function(node){
 if(node.tagName==='SCRIPT'&&node.src){
  const text=lookup(node.src),src=node.src;node.type='application/x-zzx-test';const result=native.call(this,node);
  queueMicrotask(()=>{if(text===undefined){window.__zzxTest.missing.add(src);node.dispatchEvent(new Event('error'));return;}
   try{(0,eval)(text+'\n//# sourceURL='+src);node.dispatchEvent(new Event('load'));}
   catch(error){window.__zzxTest.errors.push(src+': '+error);node.dispatchEvent(new Event('error'));}});return result;
 }
 if(node.tagName==='LINK'&&node.rel==='stylesheet'){
  const text=lookup(node.href);node.rel='zzx-test';const result=native.call(this,node);
  if(text!==undefined){const style=document.createElement('style');style.textContent=text;native.call(this,style);
    node.dataset.zzxLoaded='1';}
  queueMicrotask(()=>node.dispatchEvent(new Event(text===undefined?'error':'load')));return result;
 }
 return native.call(this,node);
};
window.WebSocket=class{constructor(){throw new Error('offline fixture')}};
const shim=document.createElement('script');shim.src=prefix+'/__partials/bitcoin-ticker-widget.js';document.head.appendChild(shim);
'''

SNAPSHOT=r'''
return {result:window.ZZXWidgetsCore?.lastResults,
 errors:window.__zzxTest.errors,missing:[...window.__zzxTest.missing],
 ticker:document.querySelector('[data-btc]')?.textContent,priceUsd:window.ZZXBPISelection?.priceUsd,
 slots:[...document.querySelectorAll('.btc-slot')].map(s=>({id:s.dataset.widget,
  mounted:s.querySelector('[data-widget-root]')?.dataset.zzxMounted||null})),
 hud:!!window.ZZXHUD};
'''

def main():
    manifest=json.loads((ROOT/'__partials/widgets/manifest.json').read_text(encoding='utf-8'))
    enabled={r['id'] for r in manifest['widgets'] if r.get('enabled') is not False}
    if not enabled:raise AssertionError('No enabled widgets were discovered')
    assets={}
    for base in [ROOT/'__partials',ROOT/'static/js/modules']:
        for path in base.rglob('*'):
            if path.is_file() and path.suffix in ['.html','.css','.js','.json']:
                assets['/'+path.relative_to(ROOT).as_posix()]=path.read_text(encoding='utf-8',errors='replace')
    results=[]
    with Browser() as browser:
        browser.cdp('Network.enable')
        browser.cdp('Network.setBlockedURLs',{'urls':['http://*','https://*']})
        for prefix,width in [('',390),('/repo',390),('',1280),('/repo',1280)]:
            browser.navigate('about:blank')
            browser.cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':844,'deviceScaleFactor':1,'mobile':width<600})
            browser.execute(BOOTSTRAP,assets,prefix)
            browser.wait('return (window.ZZXWidgetsCore?.lastResults?.mounted||0)>='+str(len(enabled)),60)
            browser.wait("return document.querySelector('[data-btc]')?.textContent && document.querySelector('[data-btc]').textContent!=='—'",30)
            result=browser.execute(SNAPSHOT)
            assert result['hud'],result
            assert not result['errors'],result
            mounted={row['id'] for row in result['slots'] if row['mounted']=='1'}
            assert enabled<=mounted,{'not_mounted':sorted(enabled-mounted),'result':result}
            controls=browser.execute(r'''
              const root=document.querySelector('[data-hud-root]'),handle=document.querySelector('[data-hud-handle]');
              document.querySelector('[data-hud-mode="hidden"]').click();
              const hide=root.dataset.hudState==='hidden'&&getComputedStyle(root).display==='none'&&getComputedStyle(handle).display!=='none';
              document.querySelector('[data-hud-show]').click();const show=root.dataset.hudState!=='hidden';
              document.querySelector('[data-hud-mode="ticker-only"]').click();const ticker=root.dataset.hudState==='ticker-only';
              const leaked=[...root.querySelectorAll('.btc-slot')].some(s=>!['runtime','bitcoin-ticker'].includes(s.dataset.widget)&&getComputedStyle(s).display!=='none');
              document.querySelector('[data-hud-mode="full"]').click();
              const panel=root.querySelector('[data-panel="fx"]');root.querySelector('[data-open-panel="fx"]').click();const opened=!panel.hidden;
              panel.querySelector('[data-panel-close]').click();
              return {hide,show,ticker,full:root.dataset.hudState==='full',noLeak:!leaked,opened,closed:panel.hidden,
               denominations:root.querySelector('[data-denom-grid]').children.length,
               modes:[...root.querySelector('[data-source-select]').options].map(o=>o.value),
               overflow:root.scrollWidth>root.clientWidth+1};''')
            for key in ['hide','show','ticker','full','noLeak','opened','closed']:
                assert controls[key],{key:controls}
            assert controls['denominations']==8,controls
            assert controls['modes']==['off','bpi','global-bpi'],controls
            assert not controls['overflow'],controls
            assert result['priceUsd']==90000,result
            result.update(prefix=prefix,width=width,controls=controls);results.append(result)
    print(json.dumps({'enabled_widget_count':len(enabled),'cases':results},indent=2))
if __name__=='__main__':main()
