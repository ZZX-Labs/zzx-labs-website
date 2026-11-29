/* __partials/widgets/drift/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="drift";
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


  const minutes=value=>Number.isFinite(finite(value))?(value<0?"−":"")+Math.abs(value/60).toFixed(2)+" min":"—";
  function signed(value){if(!Number.isFinite(finite(value)))return "—";const n=Math.round(Math.abs(value/60)*100)/100;return (n===0?"±":value<0?"−":"+")+n.toFixed(2)+" min";}
  function quality(m){return [m.gaps?m.gaps+" height gaps excluded":"",m.invalid?m.invalid+" invalid records skipped":"",m.negative?m.negative+" signed negative intervals retained":"",m.long?m.long+" long intervals retained":""].filter(Boolean).join(" · ");}

  function duration(value){if(!Number.isFinite(finite(value)))return "—";const total=Math.round(Math.abs(value)),h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total%60;return (value<0?"−":"")+(h?h+"h "+m+"m":m?m+"m "+s+"s":s+"s");}
  function render(root,state){
    const m=state.model;set(root,"[data-drift-total]",signed(m.drift));
    set(root,"[data-drift-sub]",!m.count?"No consecutive header pairs available":m.drift>0?"observed header intervals exceed the average target":m.drift<0?"observed header intervals are below the average target":"observed header intervals match the average target");
    set(root,"[data-drift-mean]",minutes(m.mean));set(root,"[data-drift-median]",minutes(m.median));
    set(root,"[data-drift-fastslow]",m.fast+" fast / "+m.slow+" slow / "+m.exact+" exact");set(root,"[data-drift-last]",signed(m.last-600));
    set(root,"[data-drift-sample]",m.count+" consecutive intervals / "+m.sampleCount+" headers");
    set(root,"[data-drift-actual]",duration(m.actual));set(root,"[data-drift-ideal]",duration(m.ideal));
    set(root,"[data-drift-day]",Number.isFinite(m.blocksPerDay)?m.blocksPerDay.toFixed(1):"—");
    set(root,"[data-drift-meta]","tip "+m.tip.height.toLocaleString()+" · "+state.result.source+" · excludes live tip age"+(quality(m)?" · "+quality(m):""));
  }

  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-drift-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxDriftState",core,
        status:"[data-drift-status]",meta:"[data-drift-meta]",refresh:"[data-drift-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXDriftModel","js/model.js",3]])await S.script(new URL(path,base).href,name,version);
        },
        
        initial:{model:null,blocks:null,windowBlocks:10},
        async load(force,state){const r=await S.recent(force,state.core);return {...r,model:W.ZZXDriftModel.build(r.blocks,state.windowBlocks)};},
        accept(r,state){state.model=r.model;state.blocks=r.blocks;},render,
        health(state){return state.model.gaps||state.model.invalid||!state.model.count?{label:"partial",status:"warn"}:{label:"live",status:"ok"};},
        setup(state){sampleSetup(state,s=>{s.model=W.ZZXDriftModel.build(s.blocks,s.windowBlocks);});}

      });
    }catch(error){
      set(root,"[data-drift-status]","offline");q(root,"[data-drift-status]")?.setAttribute("data-status","error");
      set(root,"[data-drift-meta]",String(error?.message||error));
      const button=q(root,"[data-drift-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
