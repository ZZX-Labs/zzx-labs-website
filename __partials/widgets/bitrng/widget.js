// __partials/widgets/bitrng/widget.js
// Primary BitRNG controller. Loads and coordinates all local JS submodules.

(function () {
  "use strict";

  const ID = "bitrng";
  const W = window;
  const D = document;
  const script = D.currentScript;

  const STORE = {
    engine: "zzx.bitrng.engine",
    mode: "zzx.bitrng.mode",
    format: "zzx.bitrng.format",
    auto: "zzx.bitrng.auto"
  };

  function safeGet(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (_) {}
  }

  function q(root, selector) {
    return root ? root.querySelector(selector) : null;
  }

  function assetVersion() {
    const meta = D.querySelector('meta[name="asset-version"]');
    return meta ? String(meta.getAttribute("content") || "").trim() : "";
  }

  function resolveLocal(path, core) {
    if (script?.src) return new URL(path, script.src).href;
    const local = `/__partials/widgets/bitrng/${path.replace(/^\/+/, "")}`;
    let resolved = local;

    if (core && typeof core.url === "function") resolved = core.url(local);
    else if (W.ZZXAPI && typeof W.ZZXAPI.url === "function") resolved = W.ZZXAPI.url(local);
    else {
      let prefix = W.ZZX?.PREFIX || D.documentElement?.getAttribute("data-zzx-prefix") || "";
      prefix = String(prefix).trim();
      if (prefix === "." || prefix === "./" || prefix === "/") prefix = "";
      prefix = prefix.replace(/\/+$/, "");
      resolved = prefix ? prefix + local : local;
    }

    const version = assetVersion();
    if (!version) return resolved;

    try {
      const u = new URL(resolved, location.href);
      if (!u.searchParams.has("v")) u.searchParams.set("v", version);
      return u.href;
    } catch (_) {
      return resolved;
    }
  }

  let modulePromise = null;
  function loadModules(core) {
    if (!modulePromise) {
      modulePromise = import(resolveLocal("service.js", core)).catch(error => {
        modulePromise = null;
        throw error;
      });
    }
    return modulePromise;
  }

  function setState(root, state, text) {
    const stateEl = q(root, ".bitrng__state");
    const textEl = q(root, "[data-bitrng-state-text]");
    if (stateEl) stateEl.setAttribute("data-bitrng-state", state);
    if (textEl) textEl.textContent = text || state;
  }

  function setText(root, selector, value) {
    const el = q(root, selector);
    if (el) el.textContent = value == null || value === "" ? "—" : String(value);
  }

  function networkLabel(network) {
    if (!network?.available) return "No fresh context (optional)";
    const parts = [];
    if (Number.isFinite(network.tipHeight)) parts.push(`#${network.tipHeight.toLocaleString()}`);
    if (Number.isFinite(network.mempoolCount)) parts.push(`${network.mempoolCount.toLocaleString()} tx`);
    return parts.length ? parts.join(" · ") : "mempool.space context";
  }

  function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);

    return new Promise((resolve, reject) => {
      try {
        const ta = D.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        D.body.appendChild(ta);
        ta.select();
        let ok;
        try { ok = D.execCommand("copy"); } finally { ta.remove(); }
        ok ? resolve() : reject(new Error("copy command failed"));
      } catch (error) {
        reject(error);
      }
    });
  }

  async function boot(root, core) {
    if (!root || root.__zzxBitrngBooted) return;
    root.__zzxBitrngBooted = true;

    const engineSelect = q(root, "[data-bitrng-engine]");
    const modeSelect = q(root, "[data-bitrng-mode]");
    const formatSelect = q(root, "[data-bitrng-format]");
    const autoSelect = q(root, "[data-bitrng-auto]");
    const generateButton = q(root, '[data-bitrng-action="generate"]');
    const copyButton = q(root, '[data-bitrng-action="copy"]');
    const notice = q(root, "[data-bitrng-notice]");
    const contextInput = q(root, "[data-bitrng-context]");
    const clearButton = q(root, '[data-bitrng-action="clear"]');
    const revealButton = q(root, '[data-bitrng-action="reveal"]');
    if (generateButton) generateButton.disabled = true;

    if (!engineSelect || !modeSelect || !formatSelect || !autoSelect) return;

    let modules;
    try {
      modules = await loadModules(core);
    } catch (error) {
      setState(root, "error", "module error");
      if (notice) notice.textContent = `BitRNG module load failed: ${error?.message || error}`;
      root.__zzxBitrngBooted = false;
      if (generateButton) {generateButton.disabled=false; generateButton.onclick=()=>{generateButton.onclick=null;boot(root,core);};}
      return;
    }

    const engineList = modules.listEngines();
    if(contextInput) contextInput.checked=modules.configuration().includeNetwork;

    engineSelect.replaceChildren();
    for (const engine of engineList) {
      const option = D.createElement("option");
      option.value = engine.id;
      option.textContent = engine.title || engine.id;
      engineSelect.appendChild(option);
    }

    const countInput=q(root,'[data-bitrng-count]'), sidesInput=q(root,'[data-bitrng-sides]');
    countInput.value=modules.preference('count','8');sidesInput.value=modules.preference('sides','20');
    function diceFields(){q(root,'[data-bitrng-dice-config]').hidden=engineSelect.value!=='polyhedra';q(root,'[data-bitrng-custom-sides]').hidden=modeSelect.value!=='custom';}
    function syncModes(preferred) {
      const engine = modules.getEngine(engineSelect.value);
      const modes = engine?.modes?.length ? engine.modes : ["default"];
      modeSelect.replaceChildren();

      for (const mode of modes) {
        const option = D.createElement("option");
        option.value = mode;
        option.textContent = mode;
        modeSelect.appendChild(option);
      }

      const wanted = preferred || safeGet(STORE.mode, modes[0]);
      modeSelect.value = modes.includes(wanted) ? wanted : modes[0];
      safeSet(STORE.mode, modeSelect.value);

      const dice = engineSelect.value === "polyhedra";
      formatSelect.disabled = dice;diceFields();
      setText(root, "[data-bitrng-output-kind]", dice ? "dice" : formatSelect.value);
    }

    const savedEngine = safeGet(STORE.engine, engineList[0]?.id || "raw");
    engineSelect.value = engineList.some((engine) => engine.id === savedEngine) ? savedEngine : (engineList[0]?.id || "raw");

    const savedFormat = safeGet(STORE.format, "hex");
    formatSelect.value = Array.from(formatSelect.options).some(o=>o.value===savedFormat) ? savedFormat : "hex";

    const savedAuto = safeGet(STORE.auto, "0");
    autoSelect.value = Array.from(autoSelect.options).some((option) => option.value === savedAuto) ? savedAuto : "0";

    syncModes();

    let running = false, rerun = false, revision = 0, lastResult = null, lastText = "", autoTimer = null;
    const securityNotice = "Web Crypto only; Bitcoin context is public. Output is not stored by BitRNG. ";
    function note(text) {if(notice) notice.textContent=securityNotice+text;}
    function controls() {
      if(generateButton) generateButton.disabled=running;
      if(copyButton) copyButton.disabled=running||!lastText;
      if(revealButton) revealButton.disabled=running||!lastResult;
    }
    function wipe() {
      if(lastResult?.raw instanceof Uint8Array) lastResult.raw.fill(0);
      else if(lastResult?.raw?.rolls) lastResult.raw.rolls.fill(0);
      lastResult=null;lastText="";
    }
    function clearOutput() {
      revision++;rerun=false;wipe();modules.clearRevealed();
      for(const selector of ["[data-bitrng-value]","[data-bitrng-bits]","[data-bitrng-updated]","[data-bitrng-entropy]","[data-bitrng-health]","[data-bitrng-network]"])setText(root,selector,"—");
      setState(root,"idle","cleared");controls();
    }
    function visible() {
      return root.isConnected && !D.hidden && root.getClientRects().length>0;
    }
    function clearAuto() {if(autoTimer!==null){W.clearTimeout(autoTimer);autoTimer=null;}}
    function scheduleAuto() {
      clearAuto();const delay=Number(autoSelect.value||0);
      if(!delay||!root.isConnected)return;
      autoTimer=W.setTimeout(()=>{autoTimer=null;if(visible()&&!running)void generate(false);scheduleAuto();},delay-Date.now()%delay);
    }
    function present() {
      if(!lastResult)return;
      const rendered=modules.render(lastResult.raw,{kind:formatSelect.value});lastText=rendered.text;
      const snapshot=lastResult.metadata;
      setText(root,"[data-bitrng-value]",rendered.text);
      setText(root,"[data-bitrng-output-kind]",rendered.kind);
      setText(root,"[data-bitrng-bits]",rendered.bits?`${rendered.bits} output bits`:`${lastResult.raw.rolls.length} dice rolls`);
      setText(root,"[data-bitrng-updated]",new Date(snapshot.generatedAt).toLocaleTimeString());
      setText(root,"[data-bitrng-source]",snapshot.source);
      setText(root,"[data-bitrng-network]",lastResult.engine==="raw-direct"?"Not used (direct CSPRNG)":contextInput&&!contextInput.checked?"Disabled":networkLabel(snapshot.network));
      setText(root,"[data-bitrng-health]",snapshot.health);
      setText(root,"[data-bitrng-entropy]",`${snapshot.bits} ${lastResult.engine==="raw-direct"?"random input":"seed"} bits (not an entropy estimate)`);
      setState(root,"ready","ready");note(rendered.hint);controls();
    }
    async function generate(manual=true) {
      if(running){rerun=true;return;}
      running=true;const token=++revision;wipe();setText(root,"[data-bitrng-value]","—");controls();setState(root,"running","generating");
      const cfg={engine:engineSelect.value,mode:modeSelect.value,includeNetwork:contextInput?.checked??true,count:Number(countInput.value),sides:Number(sidesInput.value)};
      try {
        const result=await modules.generate(cfg);
        if(token!==revision||!root.isConnected){if(result.raw instanceof Uint8Array)result.raw.fill(0);return;}
        lastResult=result;present();
        if(manual)W.ZZXAudioAlert?.notify?.({widget:ID,category:"fx",key:"generated",message:"BitRNG generated"});
      }catch(error){if(token===revision){clearOutput();setState(root,"error","error");note(`BitRNG error: ${error?.message||error}`);}}
      finally{running=false;controls();if(rerun){rerun=false;void generate(false);}}
    }
    function settingsChanged(){revision++;wipe();setText(root,"[data-bitrng-value]","—");controls();void generate(false);}
    engineSelect.addEventListener("change",()=>{safeSet(STORE.engine,engineSelect.value);syncModes();settingsChanged();});
    modeSelect.addEventListener("change",()=>{safeSet(STORE.mode,modeSelect.value);diceFields();settingsChanged();});
    for(const [input,key] of [[countInput,"count"],[sidesInput,"sides"]])input.addEventListener("change",()=>{if(input.checkValidity()){modules.save(key,input.value);settingsChanged();}else note("Invalid dice setting.");});
    formatSelect.addEventListener("change",()=>{safeSet(STORE.format,formatSelect.value);present();});
    contextInput?.addEventListener("change",()=>{modules.save("context",contextInput.checked?"1":"0");settingsChanged();});
    autoSelect.addEventListener("change",()=>{safeSet(STORE.auto,autoSelect.value);scheduleAuto();});
    generateButton?.addEventListener("click",()=>generate(true));
    clearButton?.addEventListener("click",()=>{autoSelect.value="0";safeSet(STORE.auto,"0");clearAuto();clearOutput();note("Output cleared; automatic generation stopped.");});
    revealButton?.addEventListener("click",()=>{
      if(!lastResult)return;
      if(!W.confirm("The visualizer can expose this exact output. Never reveal keys, passwords or secret randomness. Continue?"))return;
      note(modules.revealToVisualizer(lastResult)?"Output revealed to the visualizer.":"Visualizer is hidden or unavailable. Enable it first.");
    });
    copyButton?.addEventListener("click",async()=>{if(!lastText||running)return;try{await copyText(lastText);note("Copied to clipboard. Clipboard contents may remain accessible to other applications.");}catch(error){note(`Copy failed: ${error?.message||error}`);}});
    root.__zzxBitrngStop=()=>{clearAuto();clearOutput();};
    await generate(false);scheduleAuto();
  }

  function register() {
    if (W.ZZXWidgetsCore && typeof W.ZZXWidgetsCore.onMount === "function") {
      W.ZZXWidgetsCore.onMount(ID, boot);
      return;
    }
    if (W.ZZXAPI && typeof W.ZZXAPI.register === "function") {
      W.ZZXAPI.register(ID, boot);
      return;
    }

    if (W.ZZXWidgets && typeof W.ZZXWidgets.register === "function") {
      W.ZZXWidgets.register(ID, boot);
      return;
    }

    const root = D.querySelector('[data-widget-root="bitrng"], .bitrng[data-bitrng-root]');
    if (root) boot(root, W.ZZXWidgetsCore || W.ZZXAPI || {});
  }

  register();
})();
