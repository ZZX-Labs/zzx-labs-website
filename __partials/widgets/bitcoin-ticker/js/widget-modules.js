/* Widget Modules delegates layout and preferences to the shared dashboard controller. */
(()=>{
 'use strict';const W=window;if(W.ZZXBitcoinTickerWidgetModules?.__version>=10)return;
 const layout=()=>{if(!W.ZZXWidgetLayout)throw Error('Shared widget layout is unavailable');return W.ZZXWidgetLayout;};
 function runtimeState(id){return layout().runtimeState(id);}
 function patchSelection(s){if(!s)return;W.ZZXSelectedPriceUsd=Number(s.priceUsd);W.ZZXSelectedQuoteCurrency=String(s.currency||'USD');W.ZZXSelectedQuotePrice=Number(s.priceQuote);W.dispatchEvent(new CustomEvent('zzx:ticker-patch',{detail:{kind:'bpi-selection',selection:s}}));}
 async function mount(root){const host=root.querySelector('[data-widget-groups]');if(!host)throw Error('Widget Modules panel is missing');layout().mountPanel(host);if(!root.__zzxModuleSelection){root.__zzxModuleSelection=true;W.addEventListener('zzx:bpi-selection',event=>{if(root.isConnected)patchSelection(event.detail);});}if(W.ZZXBPISelection)patchSelection(W.ZZXBPISelection);return {widgets:layout().items()};}
 const api=Object.freeze({__version:10,mount,setVisible:(id,v)=>layout().setVisible(id,v),visible:id=>layout().visible(id),runtimeState,updateAll:()=>layout().reconcile(),patchSelection});W.ZZXBitcoinTickerWidgetModules=api;W.ZZXBitcoinTickerWidgetBridge=api;
})();
