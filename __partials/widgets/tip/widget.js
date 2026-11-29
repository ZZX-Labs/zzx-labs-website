/* __partials/widgets/tip/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="tip";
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

  function int(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? Math.trunc(n).toLocaleString()
      : "—";
  }

  function status(root,label,state){
    const el=q(root,"[data-tip-status]");
    if(!el)return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function render(root,state){
    const r=state.result;

    set(root,"[data-tip-height]",int(r.height));

    set(
      root,
      "[data-tip-sub]",
      r.transport==="shared"
        ? "shared ZZX chain state"
        : "live mempool chain tip"
    );

    set(
      root,
      "[data-tip-source]",
      `${r.source} · ${r.transport}`
    );

    set(
      root,
      "[data-tip-updated]",
      new Date(state.readAt).toLocaleString()
    );

    set(
      root,
      "[data-tip-meta]",
      "current Bitcoin chain-tip height · "+state.pollMs/1000+"s refresh"
    );

    W.ZZXTipLatest={
      height:Number(r.height),
      source:r.source,
      transport:r.transport,
      updated_at:Date.now()
    };


  }


  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-tip-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxTipState",core,
        status:"[data-tip-status]",meta:"[data-tip-meta]",refresh:"[data-tip-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXTipSources","js/sources.js",5],
["ZZXTipFetch","js/fetch.js",5],
["ZZXTipProvider","js/provider.js",5]])await S.script(new URL(path,base).href,name,version);
        },
        
        async load(force,state){return W.ZZXTipProvider.load(state.core,force);},render,
        afterDraw(state){if(W.ZZXTipLatest)W.ZZXTipLatest.stale=!!state.error||!!state.result?.stale;}

      });
    }catch(error){
      set(root,"[data-tip-status]","offline");q(root,"[data-tip-status]")?.setAttribute("data-status","error");
      set(root,"[data-tip-meta]",String(error?.message||error));
      const button=q(root,"[data-tip-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
