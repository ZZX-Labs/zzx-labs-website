(function(){
  "use strict";
  const W=window,D=document;
  if(W.ZZXBitcoinTickerWidgetModules?.__version>=9)return;

  const STORAGE="zzx.widget.bitcoin-ticker.widget-visibility.v4";

  function loadState(){
    try{
      const v=JSON.parse(localStorage.getItem(STORAGE)||"{}");
      return v&&typeof v==="object"?v:{};
    }catch(_){return {}}
  }

  function saveState(value){
    try{localStorage.setItem(STORAGE,JSON.stringify(value))}catch(_){}
  }

  function esc(id){
    try{return CSS.escape(id)}catch(_){return String(id).replace(/["\\]/g,"\\$&")}
  }

  function slotFor(id){
    const s=esc(id);
    return (
      D.querySelector(`.btc-slot[data-widget="${s}"]`) ||
      D.querySelector(`[data-widget-slot="${s}"]`) ||
      D.querySelector(`[data-widget-id="${s}"]`)
    );
  }

  function requestedVisible(id){
    const state=loadState();
    if(Object.prototype.hasOwnProperty.call(state,id))return !!state[id];
    // Canonical default: every configured widget module starts ON.
    return true;
  }

  function reportedState(slot){
    return String(
      slot?.getAttribute("data-status") ||
      slot?.querySelector("[data-status]")?.getAttribute("data-status") ||
      slot?.querySelector("[data-widget-status]")?.getAttribute("data-widget-status") ||
      ""
    ).toLowerCase();
  }

  function runtimeState(id){
    const slot=slotFor(id);
    if(!slot)return {state:"unknown",slot:null,label:"slot missing"};
    if(slot.getAttribute("data-widget-enabled")==="0"){
      return {state:"off",slot,label:"disabled in widget manifest"};
    }

    const requested=requestedVisible(id);
    const visible=requested && slot.getAttribute("data-ticker-visible")!=="false";
    if(!visible)return {state:"off",slot,label:"off"};

    const reported=reportedState(slot);

    if(/loading|pending|refresh|refreshing|connect|connecting|sync|starting|initializ/.test(reported)){
      return {state:"loading",slot,label:reported||"loading"};
    }

    if(/stale|warning|warn/.test(reported))return {state:"stale",slot,label:reported};
    if(/error|offline|failed|failure|unavailable|dead|broken/.test(reported)){
      return {state:"error",slot,label:reported||"error"};
    }

    const hasContent=!!(
      slot.children.length ||
      String(slot.textContent||"").trim()
    );

    if(!hasContent){
      return {state:"loading",slot,label:"widget not mounted"};
    }

    if(/^(ok|live|online|healthy|connected|success)$/.test(reported)){
      return {state:"on",slot,label:reported};
    }
    return {state:"unknown",slot,label:reported||"mounted; provider status not reported"};
  }

  function setSlotVisibility(slot,visible){
    if(!slot)return;

    // Presentation-only collapse.  Never remove/unmount the widget and never
    // set the HTML hidden flag: several data providers correctly use that flag
    // to pause expensive work.  The switch only changes layout visibility.
    slot.hidden=false;
    slot.setAttribute("data-ticker-visible",visible?"true":"false");
    slot.setAttribute("aria-hidden",visible?"false":"true");

    // Make the switch authoritative even if another HUD selector has a more
    // specific display rule.  This is presentation-only: the subtree remains
    // mounted and its data/provider lifecycle is untouched.
    if(visible){
      slot.style.removeProperty("display");
    }else{
      slot.style.setProperty("display","none","important");
    }
  }

  function saveVisible(id,visible){
    const state=loadState();
    state[id]=!!visible;
    saveState(state);
  }

  function requestMount(id,slot){
    const core=W.ZZXWidgetsCore;
    if(!slot||slot.getAttribute("data-widget-enabled")==="0"||typeof core?.mountWidget!=="function")return;

    if(slot.children.length||String(slot.textContent||"").trim())return;

    slot.setAttribute("data-status","loading");
    Promise.resolve(core.mountWidget(id))
      .then(()=>{
        if(slot.getAttribute("data-status")==="loading"){
          slot.removeAttribute("data-status");
        }
        try{
          W.dispatchEvent(new CustomEvent("zzx:widget-status",{
            detail:{id,state:"mounted"}
          }));
        }catch(_){}
      })
      .catch(error=>{
        slot.setAttribute("data-status","error");
        slot.dataset.widgetError=String(error?.message||error||"mount failed");
        try{
          W.dispatchEvent(new CustomEvent("zzx:widget-status",{
            detail:{id,state:"error",error:String(error?.message||error)}
          }));
        }catch(_){}
      });
  }

  function setVisible(id,visible){
    const slot=slotFor(id);
    saveVisible(id,visible);

    if(slot){
      setSlotVisibility(slot,visible);
      if(visible)requestMount(id,slot);
    }

    try{
      W.dispatchEvent(new CustomEvent("zzx:ticker-widget-toggle",{
        detail:{id,visible:!!visible,mounted:!!slot}
      }));
    }catch(_){}

    return !!slot;
  }

  function visible(id){
    return requestedVisible(id);
  }

  function applyStoredVisibility(registry){
    const state=loadState();
    for(const item of registry.widgets||[]){
      const visible=Object.prototype.hasOwnProperty.call(state,item.id)
        ? !!state[item.id]
        : true;
      setSlotVisibility(slotFor(item.id),visible);
    }
  }

  async function loadRegistry(){
    const raw="/__partials/widgets/bitcoin-ticker/widget-integrations.json";
    const target=W.ZZXAPI?.url?W.ZZXAPI.url(raw):raw;
    if(W.ZZXAPI?.jsonStrict){
      return await W.ZZXAPI.jsonStrict(target,{cacheBust:true,timeoutMs:7000,retries:1});
    }
    const r=await fetch(target,{cache:"no-store"});
    if(!r.ok)throw new Error(`HTTP ${r.status}`);
    return await r.json();
  }

  function stateLabel(state){
    if(state==="on")return "LIVE";
    if(state==="off")return "OFF";
    if(state==="loading")return "LOADING";
    if(state==="unknown")return "UNKNOWN";
    if(state==="stale")return "STALE";
    return "ERROR";
  }

  function applyButtonState(button,id){
    const live=runtimeState(id);
    const requested=requestedVisible(id);
    let state=live.state;
    if(!requested)state="off";

    if(button.dataset.moduleState!==state){
      button.dataset.moduleState=state;
    }

    const disabled=live.slot?.getAttribute("data-widget-enabled")==="0";
    button.disabled=disabled;
    button.title=disabled?"Disabled in widget manifest.":live.label;
    const pressed=requested&&!disabled?"true":"false";
    if(button.getAttribute("aria-pressed")!==pressed){
      button.setAttribute("aria-pressed",pressed);
    }

    const aria=`${button.dataset.moduleLabel||id}: ${stateLabel(state).toLowerCase()}`;
    if(button.getAttribute("aria-label")!==aria){
      button.setAttribute("aria-label",aria);
    }

    const text=button.querySelector("[data-module-status]");
    const label=stateLabel(state);
    if(text&&text.textContent!==label)text.textContent=label;

    const led=button.querySelector("[data-module-led]");
    const title=`${label} · ${live.label}`;
    if(led&&led.title!==title)led.title=title;
  }

  function createToggle(item){
    const b=D.createElement("button");
    b.type="button";
    b.className="bitcoin-ticker__widget-switch";
    b.dataset.widgetToggle=item.id;
    b.dataset.moduleLabel=String(item.label||item.id);

    const led=D.createElement("span");
    led.className="bitcoin-ticker__module-led";
    led.dataset.moduleLed="";
    led.setAttribute("aria-hidden","true");

    const track=D.createElement("span");
    track.className="bitcoin-ticker__micro-switch";
    track.setAttribute("aria-hidden","true");

    const lever=D.createElement("span");
    lever.className="bitcoin-ticker__micro-switch-lever";
    track.appendChild(lever);

    const label=D.createElement("span");
    label.className="bitcoin-ticker__widget-switch-label";
    label.textContent=String(item.label||item.id);

    const status=D.createElement("span");
    status.className="bitcoin-ticker__widget-switch-state";
    status.dataset.moduleStatus="";

    b.append(led,track,label,status);
    applyButtonState(b,item.id);

    b.addEventListener("click",()=>{
      const next=!requestedVisible(item.id);
      setVisible(item.id,next);
      applyButtonState(b,item.id);
      if(next&&!b.disabled){
        b.dataset.moduleState="loading";
        if(status)status.textContent="LOADING";
      }
      W.setTimeout(()=>applyButtonState(b,item.id),80);
      W.setTimeout(()=>applyButtonState(b,item.id),650);
    });

    return b;
  }

  function updateAll(root){
    for(const b of root.querySelectorAll("[data-widget-toggle]")){
      applyButtonState(b,b.dataset.widgetToggle);
    }
  }

  function setAll(root,registry,visibleState){
    for(const item of registry.widgets||[])setVisible(item.id,visibleState);
    updateAll(root);
    W.setTimeout(()=>updateAll(root),300);
  }

  function render(root,registry){
    const host=root.querySelector("[data-widget-groups]");
    if(!host)return;

    host.replaceChildren();

    const toolbar=D.createElement("div");
    toolbar.className="bitcoin-ticker__module-toolbar";

    const on=D.createElement("button");
    on.type="button";
    on.className="zzx-widgets__btn";
    on.textContent="All ON";
    on.addEventListener("click",()=>setAll(root,registry,true));

    const off=D.createElement("button");
    off.type="button";
    off.className="zzx-widgets__btn";
    off.textContent="All OFF";
    off.addEventListener("click",()=>setAll(root,registry,false));

    const legend=D.createElement("span");
    legend.className="bitcoin-ticker__module-legend";
    legend.textContent="green: reported live · red: off/error · yellow: loading/stale/unknown";

    toolbar.append(on,off,legend);
    host.appendChild(toolbar);

    const groups=new Map();
    for(const item of registry.widgets||[]){
      const name=String(item.group||"Other");
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(item);
    }

    for(const [group,items] of groups){
      const section=D.createElement("section");
      section.className="bitcoin-ticker__widget-group";

      const h=D.createElement("h4");
      h.textContent=group;

      const buttons=D.createElement("div");
      buttons.className="bitcoin-ticker__widget-buttons";

      for(const item of items)buttons.appendChild(createToggle(item));

      section.append(h,buttons);
      host.appendChild(section);
    }
  }

  function patchSelection(selection){
    if(!selection)return;
    try{
      W.dispatchEvent(new CustomEvent("zzx:ticker-patch",{
        detail:{kind:"bpi-selection",selection}
      }));
    }catch(_){}

    W.ZZXSelectedPriceUsd=Number(selection.priceUsd);
    W.ZZXSelectedQuoteCurrency=String(selection.currency||"USD");
    W.ZZXSelectedQuotePrice=Number(selection.priceQuote);
  }

  function scheduleUpdate(root,monitor,delay=40){
    if(!root?.isConnected)return;
    if(monitor.updateTimer)W.clearTimeout(monitor.updateTimer);
    monitor.updateTimer=W.setTimeout(()=>{
      monitor.updateTimer=null;
      if(root.isConnected)updateAll(root);
    },delay);
  }

  function destroyMonitor(root){
    const previous=root?.__zzxTickerModuleMonitor;
    if(!previous)return;
    previous.observer?.disconnect?.();
    previous.abortController?.abort?.();
    if(previous.updateTimer)W.clearTimeout(previous.updateTimer);
    if(previous.pollTimer)W.clearTimeout(previous.pollTimer);
    root.__zzxTickerModuleMonitor=null;
  }

  async function mount(root){
    destroyMonitor(root);

    let registry;
    try{registry=await loadRegistry()}catch(_){registry={widgets:[]}}
    const widgets=new Map((registry.widgets||[]).map(item=>[item.id,item]));
    for(const slot of D.querySelectorAll('.btc-slot[data-widget], [data-widget-slot]')){
      const id=slot.getAttribute("data-widget")||slot.getAttribute("data-widget-slot");
      if(!id||id==="bitcoin-ticker"||id==="runtime"||widgets.has(id))continue;
      widgets.set(id,{id,label:slot.querySelector('.btc-card__title, h2, h3')?.textContent?.trim()||id,group:"Additional Widgets"});
    }
    registry={...registry,widgets:[...widgets.values()]};
    applyStoredVisibility(registry);
    render(root,registry);

    const abortController=typeof AbortController==="function"
      ? new AbortController()
      : null;
    const eventOptions=abortController?{signal:abortController.signal}:undefined;

    const monitor={
      observer:null,
      abortController,
      updateTimer:null,
      pollTimer:null
    };
    root.__zzxTickerModuleMonitor=monitor;

    // Observe only widget-slot status attributes.  Never observe childList on
    // document.body: the old implementation watched its own status text
    // mutations and could create a self-sustaining render storm.
    if(typeof MutationObserver==="function"){
      monitor.observer=new MutationObserver(()=>scheduleUpdate(root,monitor,60));
      for(const item of registry.widgets||[]){
        const slot=slotFor(item.id);
        if(!slot)continue;
        monitor.observer.observe(slot,{
          subtree:true,
          attributes:true,
          attributeFilter:[
            "hidden",
            "data-status",
            "data-widget-status",
            "data-ticker-visible",
            "data-widget-enabled"
          ]
        });
      }
    }

    W.addEventListener(
      "zzx:bpi-selection",
      event=>patchSelection(event.detail),
      eventOptions
    );
    W.addEventListener(
      "zzx:widget-status",
      ()=>scheduleUpdate(root,monitor,25),
      eventOptions
    );
    W.addEventListener(
      "zzx:ticker-widget-toggle",
      ()=>scheduleUpdate(root,monitor,25),
      eventOptions
    );

    if(W.ZZXBPISelection)patchSelection(W.ZZXBPISelection);

    const poll=()=>{
      if(!root.isConnected){
        destroyMonitor(root);
        return;
      }
      updateAll(root);
      monitor.pollTimer=W.setTimeout(poll,5000);
    };
    monitor.pollTimer=W.setTimeout(poll,5000);

    updateAll(root);
    return registry;
  }

  const api=Object.freeze({
    __version:9,
    mount,
    setVisible,
    visible,
    runtimeState,
    updateAll,
    patchSelection
  });

  W.ZZXBitcoinTickerWidgetModules=api;
  W.ZZXBitcoinTickerWidgetBridge=api;
})();
