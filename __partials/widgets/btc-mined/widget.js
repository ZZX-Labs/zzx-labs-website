/* __partials/widgets/btc-mined/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="btc-mined";
  const q=(root,selector)=>root?.querySelector(selector);
  const set=(root,selector,value)=>{const el=q(root,selector),s=String(value??"—");if(el&&el.textContent!==s)el.textContent=s;};
  const finite=value=>W.ZZXWidgetBitcoinMath.finite(value);

  const scriptURL=D.currentScript?.src;
  async function support(core){
    const raw=core?.widgetBase?String(core.widgetBase(ID)).replace(/\/+$/,"")+"/":scriptURL?new URL(".",scriptURL).href:"/__partials/widgets/"+ID+"/";
    const resolved=W.ZZXAPI?.url&&!/^https?:/i.test(raw)?W.ZZXAPI.url(raw):raw;
    const base=new URL(resolved,D.baseURI),url=new URL("../_shared/zzx-widget-session-v1.js?zzx-repair=20261129-1",base).href;
    if(!W.ZZXWidgetSessionV1){
      W.__zzxWidgetSessionLoadsV1 ||= new Map();
      if(!W.__zzxWidgetSessionLoadsV1.has(url)){
        const task=new Promise((done,fail)=>{
          const script=D.createElement("script");let timer;
          function finish(error){W.clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();fail(error);}else done();}
          script.src=url;script.async=true;
          script.onload=()=>finish(W.ZZXWidgetSessionV1?.__version>=1?null:new Error("Widget support did not initialize"));
          script.onerror=()=>finish(new Error("Install 00-nine-widget-support.zip before this module"));
          timer=W.setTimeout(()=>finish(new Error("Widget support loading timed out")),10000);
          (D.head||D.documentElement).appendChild(script);
        });
        W.__zzxWidgetSessionLoadsV1.set(url,task);
        task.catch(()=>W.__zzxWidgetSessionLoadsV1.delete(url));
      }
      await W.__zzxWidgetSessionLoadsV1.get(url);
    }
    return {S:W.ZZXWidgetSessionV1,base};
  }
  function sampleSetup(state,rebuild){
    const select=rootQuery(state,"[data-zzx-sample]");if(!select)return;
    const key="zzx:widget-repair:"+ID+":sample",allowed=["2","5","8","10","all"];
    try{const saved=W.localStorage.getItem(key);if(allowed.includes(saved))select.value=saved;}catch(_){}
    state.windowBlocks=select.value==="all"?"all":Number(select.value);
    state.listen(select,"change",()=>{
      if(!allowed.includes(select.value))return;
      state.windowBlocks=select.value==="all"?"all":Number(select.value);
      try{W.localStorage.setItem(key,select.value);}catch(_){}
      if(state.result){try{rebuild(state);}catch(e){state.error=String(e?.message||e);}state.draw();}
    });
  }
  const rootQuery=(state,selector)=>state.root.querySelector(selector);

  const intText=v=>Number.isFinite(finite(v))?finite(v).toLocaleString():"—";
  const btcText=sats=>`${W.ZZXBitcoinSupplyModel.btcFromSats(sats)} BTC`;
  function render(root,height,source){
    const M=W.ZZXBitcoinSupplyModel;
    const issued=M.issuedSatsAtHeight(height),remaining=M.remainingSatsAtHeight(height),subsidy=M.subsidySatsAtHeight(height);
    set(root,"[data-mined-btc]",btcText(issued));
    set(root,"[data-mined-percent]",`${M.pct(issued,M.TERMINAL_SATS).toFixed(8)}% of terminal scheduled issuance`);
    set(root,"[data-mined-sats]",issued.toLocaleString());
    set(root,"[data-mined-height]",intText(height));
    set(root,"[data-mined-subsidy]",btcText(subsidy));
    set(root,"[data-mined-era]",String(M.eraAtHeight(height)));
    set(root,"[data-mined-halving]",subsidy===0n?"none — issuance complete":intText(M.nextHalvingHeight(height)));
    set(root,"[data-mined-halving-blocks]",intText(M.blocksToNextHalving(height)));
    set(root,"[data-mined-terminal]",`${M.TERMINAL_BTC.toLocaleString(undefined,{maximumFractionDigits:8})} BTC`);
    set(root,"[data-mined-remaining]",btcText(remaining));
    set(root,"[data-mined-meta]",`${source} · scheduled maximum incl. genesis · unclaimed rewards not measured · fees excluded`);
  }

  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-mined-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxBtcMinedState",core,
        status:"[data-mined-status]",meta:"[data-mined-meta]",refresh:"[data-mined-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXBitcoinSupplyModel","js/model.js",2],
["ZZXBitcoinSupplyFetch","js/fetch.js",2]])await S.script(new URL(path,base).href,name,version);
        },
        
        initial:{height:null},async load(force,state){return W.ZZXBitcoinSupplyFetch.tipHeight(force,state.core);},
        accept(r,state){state.height=r.height;},render(root,state){render(root,state.result.height,state.result.source);}
 
      });
    }catch(error){
      set(root,"[data-mined-status]","offline");q(root,"[data-mined-status]")?.setAttribute("data-status","error");
      set(root,"[data-mined-meta]",String(error?.message||error));
      const button=q(root,"[data-mined-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
