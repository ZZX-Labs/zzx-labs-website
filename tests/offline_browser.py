"""Native browser regressions with intercepted assets and synthetic market data."""
import json
import mimetypes
from pathlib import Path
import sys
from urllib.parse import unquote,urlsplit
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tools.widgets.browser_driver import Browser
from tools.widgets.browser_assets import AssetInterceptor

SNAPSHOT=r'''
const root=document.querySelector('[data-widget-root="bitcoin-ticker"]');
return {result:window.ZZXWidgetsCore?.lastResults,
 errors:window.__zzxTestErrors||[],ticker:root?.querySelector('[data-btc]')?.textContent,
 priceUsd:window.ZZXBPISelection?.priceUsd,
 tickerStatus:root?.querySelector('[data-state-text]')?.textContent,
 provider:root?.querySelector('[data-provider-detail]')?.textContent,
 versions:{api:window.ZZXAPI?.__version,price:window.ZZXPrice?.__version},
 slots:[...document.querySelectorAll('.btc-slot')].map(s=>({id:s.dataset.widget,
  mounted:s.querySelector('[data-widget-root]')?.dataset.zzxMounted||null})),hud:!!window.ZZXHUD};
'''

def main():
    manifest=json.loads((ROOT/'__partials/widgets/manifest.json').read_text(encoding='utf-8'))
    enabled={row['id'] for row in manifest['widgets'] if row.get('enabled') is not False}
    disabled={row['id'] for row in manifest['widgets'] if row.get('enabled') is False}
    registry=json.loads((ROOT/'__partials/widgets/bitcoin-ticker/widget-integrations.json').read_text(encoding='utf-8'))
    expected_switches={row['id'] for row in registry['widgets']}
    if not enabled:raise AssertionError('No enabled widgets were discovered')
    assets={}
    for base in [ROOT/'__partials',ROOT/'static/js/modules']:
        for path in base.rglob('*'):
            if path.is_file() and path.suffix in ['.html','.css','.js','.mjs','.json']:
                assets['/'+path.relative_to(ROOT).as_posix()]=path.read_bytes()
    fixtures={
      '/bitcoin/bpi/api/latest.json':{'price_usd':90000,'unweighted_price_usd':90000,
        'updated_at':'2099-01-01T00:00:00Z','weighted_average':{'price_usd':90100,'unweighted_price_usd':90000},
        'national_bpi':{'US':{'weighted_price_usd':90100,'unweighted_price_usd':90000}},
        'global_bpi':{'weighted_price_usd':90200,'unweighted_price_usd':90000}},
      '/bitcoin/bpi/api/currencies.json':{'order':['USD'],'names':{'USD':'US Dollar'}},
      '/bitcoin/bpi/api/symbols.json':{'symbols':{'USD':'$'}},
      '/bitcoin/bpi/api/exchange_rates.json':{'rates':{'USD':1}},
      '/bitcoin/bpi/api/exchanges.json':{'sources':{}},
      '/bitcoin/bpi/api/bpi_index_policy.json':{'default_country':'US'}
    }
    # Use a fresh source timestamp, not a future date, to test Live freshness.
    from datetime import datetime,timezone
    fixtures['/bitcoin/bpi/api/latest.json']['updated_at']=datetime.now(timezone.utc).isoformat()
    results=[]
    with Browser() as browser:
        for prefix,width in [('',390),('/repo',390),('',1280),('/repo',1280)]:
            missing=set();blocked=set()
            def handle(address):
                parsed=urlsplit(address)
                if parsed.hostname!='zzx.test':blocked.add(address.split('?')[0]);return None
                path=unquote(parsed.path)
                if prefix and path.startswith(prefix+'/'):path=path[len(prefix):]
                if path=='/tests/hud.html':
                    body=f'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="ticker-container"></div><script src="{prefix}/__partials/bitcoin-ticker-widget.js" defer></script>'
                    return 200,'text/html; charset=utf-8',body
                if path in fixtures:return 200,'application/json',json.dumps(fixtures[path])
                if path in assets:
                    mime='text/javascript' if path.endswith(('.js','.mjs')) else mimetypes.guess_type(path)[0] or 'application/octet-stream'
                    return 200,mime,assets[path]
                missing.add(path);return 404,'text/plain','Not supplied in test assets'
            initialization='''window.ZZX={PREFIX:%s};window.__zzx_partials_ready=true;
              window.__zzxTestErrors=[];
              addEventListener('error',event=>{if(event.message)window.__zzxTestErrors.push(event.message)});
              addEventListener('unhandledrejection',event=>window.__zzxTestErrors.push(String(event.reason)));
              window.WebSocket=class {constructor(){throw new Error('offline fixture')}};'''%json.dumps(prefix)
            identifier=browser.cdp('Page.addScriptToEvaluateOnNewDocument',{'source':initialization})['identifier']
            browser.cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':844,'deviceScaleFactor':1,'mobile':width<600})
            with AssetInterceptor(browser,handle) as interceptor:
                try:
                    browser.navigate('https://zzx.test'+prefix+'/tests/hud.html')
                    browser.wait('return !!window.ZZXWidgetsCore?.lastResults',60)
                    browser.wait("return document.querySelector('[data-btc]')?.textContent && document.querySelector('[data-btc]').textContent!=='—'",30)
                    browser.wait('return document.querySelectorAll("[data-widget-toggle]").length==='+str(len(expected_switches)),30)
                    module_result=browser.execute(r"""
                      const api=window.ZZXBitcoinTickerWidgetModules;
                      const disabledIds=arguments[0];
                      for(const id of disabledIds)api.setVisible(id,true);
                      api.updateAll(document.querySelector('[data-widget-root="bitcoin-ticker"]'));
                      return {switchIds:[...document.querySelectorAll('[data-widget-toggle]')].map(b=>b.dataset.widgetToggle),
                        disabled:disabledIds.map(id=>{
                          const slot=document.querySelector('.btc-slot[data-widget="'+id+'"]');
                          const b=document.querySelector('[data-widget-toggle="'+id+'"]');
                          return {id,state:api.runtimeState(id).state,hidden:getComputedStyle(slot).display==='none',
                            unmounted:!slot.querySelector('[data-widget-root]'),buttonDisabled:b?.disabled,
                            pressed:b?.getAttribute('aria-pressed'),label:b?.querySelector('[data-module-status]')?.textContent};
                        })};
                    """,sorted(disabled))
                    assert set(module_result['switchIds'])==expected_switches,module_result
                    for item in module_result['disabled']:
                        assert item['state']=='off' and item['hidden'] and item['unmounted'] and item['buttonDisabled'] and item['pressed']=='false' and item['label']=='OFF',item
                    assert not any(path.startswith('/__partials/widgets/'+id+'/') for path in missing for id in disabled),missing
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
                       modes:[...root.querySelector('[data-source-select]').options].map(option=>option.value),overflow:root.scrollWidth>root.clientWidth+1};''')
                    for key in ['hide','show','ticker','full','noLeak','opened','closed']:assert controls[key],{key:controls}
                    assert controls['denominations']==8,controls
                    assert controls['modes']==['off','bpi','global-bpi'],controls
                    assert not controls['overflow'],controls
                    assert result['priceUsd']==90000,result
                    assert not interceptor.errors,interceptor.errors
                    result.update(prefix=prefix,width=width,controls=controls,modules=module_result,missing=sorted(missing),blocked=sorted(blocked));results.append(result)
                except BaseException:
                    try:diagnostic=browser.execute(SNAPSHOT)
                    except Exception as error:diagnostic={'snapshot_error':str(error)}
                    diagnostic.update(prefix=prefix,width=width,missing=sorted(missing),blocked=sorted(blocked),interceptor_errors=interceptor.errors)
                    print(json.dumps({'browser_failure':diagnostic},indent=2),flush=True)
                    raise
                finally:
                    browser.cdp('Page.removeScriptToEvaluateOnNewDocument',{'identifier':identifier})
                    browser.navigate('about:blank')
    print(json.dumps({'enabled_widget_count':len(enabled),'cases':results},indent=2))
if __name__=='__main__':main()
