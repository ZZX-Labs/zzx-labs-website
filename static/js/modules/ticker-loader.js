// /static/js/modules/ticker-loader.js
// ZZX-Labs Bitcoin HUD / Widget Loader
// DROP-IN REPLACEMENT
//
// SINGLE ORCHESTRATOR:
//   fonts
//     -> wrapper/core CSS
//     -> wrapper HTML
//     -> HUD state
//     -> widget-core
//
// IMPORTANT:
// - No runtime.js direct load.
// - No individual widget IDs are hard-coded here.
// - manifest.json + widget-core remain authoritative.
// - Existing widgets are never removed/replaced by this loader.
// - Prefix-safe for root hosting, GitHub Pages, and deep paths.
// - Survives ticker-container replacement/reinjection.
// - Failed CSS/JS assets may be retried.
// - Existing wrapper HTML does NOT prevent core/HUD recovery.

(function () {
  "use strict";

  const W = window;
  const D = document;

  // Install controller once.
  // Remounting/recovery is handled internally.
  if (W.__ZZX_TICKER_LOADER_BOOTED) return;
  W.__ZZX_TICKER_LOADER_BOOTED = true;


  // ===========================================================================
  // PREFIX
  // ===========================================================================

  function getPrefix() {
    let p = "";

    if (
      W.ZZX &&
      typeof W.ZZX.PREFIX === "string"
    ) {
      p = W.ZZX.PREFIX.trim();
    }

    if (!p && D.documentElement) {
      const hp =
        D.documentElement.getAttribute(
          "data-zzx-prefix"
        );

      if (typeof hp === "string") {
        p = hp.trim();
      }
    }

    // Never permit pseudo-relative prefixes.
    if (
      p === "." ||
      p === "./" ||
      p === "/"
    ) {
      p = "";
    }

    p = String(p || "")
      .replace(/\/+$/g, "");

    W.ZZX = Object.assign(
      {},
      W.ZZX || {},
      {
        PREFIX: p
      }
    );

    return p;
  }


  function join(prefix, path) {
    if (!path) return path;

    const s = String(path);

    // Absolute external URL.
    if (/^https?:\/\//i.test(s)) {
      return s;
    }

    // Relative/local strings pass through.
    if (!s.startsWith("/")) {
      return s;
    }

    const p = String(prefix || "")
      .replace(/\/+$/g, "");

    if (
      !p ||
      p === "." ||
      p === "/"
    ) {
      return s;
    }

    return p + s;
  }


  function asset(path) {
    return join(
      getPrefix(),
      path
    );
  }


  // Normalize immediately if possible.
  getPrefix();


  // ===========================================================================
  // ASSET VERSION
  // ===========================================================================

  function assetVersion() {
    const el =
      D.querySelector(
        'meta[name="asset-version"]'
      );

    return el
      ? String(
          el.getAttribute("content") || ""
        ).trim()
      : "";
  }


  function withV(url) {
    const v = assetVersion();

    if (!v) return url;

    try {
      const u = new URL(
        url,
        location.href
      );

      if (!u.searchParams.has("v")) {
        u.searchParams.set("v", v);
      }

      return u.href;
    } catch (_) {
      return url;
    }
  }


  // ===========================================================================
  // CANONICAL ASSET URLS
  // ===========================================================================

  function wrapperHTML() {
    return asset(
      "/__partials/bitcoin-ticker-widget.html"
    );
  }

  function wrapperCSS() {
    return asset(
      "/__partials/bitcoin-ticker-widget.css"
    );
  }

  function hudStateJS() {
    return asset(
      "/__partials/widgets/hud-state.js"
    );
  }

  function coreCSS() {
    return asset(
      "/__partials/widgets/_core/widget-core.css"
    );
  }

  function coreJS() {
    return asset(
      "/__partials/widgets/_core/widget-core.js"
    );
  }

  function fontsJSON() {
    return asset(
      "/static/fonts/fonts.json"
    );
  }

  function manifestURL() {
    return asset(
      "/__partials/widgets/manifest.json"
    );
  }


  function publishManifestURL() {
    W.__ZZX_WIDGETS_MANIFEST_URL =
      manifestURL();
  }

  publishManifestURL();


  // ===========================================================================
  // ASSET KEYS
  // ===========================================================================

  function keyify(value) {
    try {
      return btoa(
        unescape(
          encodeURIComponent(
            String(value)
          )
        )
      ).replace(/=+$/g, "");
    } catch (_) {
      return String(value)
        .replace(
          /[^a-z0-9_-]/gi,
          "_"
        );
    }
  }


  // ===========================================================================
  // CSS LOADER
  // ===========================================================================

  function stylesheetReady(link) {
    if (!link) return false;

    if (link.dataset.zzxLoaded === "1") {
      return true;
    }

    try {
      if (link.sheet) {
        return true;
      }
    } catch (_) {
      // Access can theoretically throw.
      // Presence of sheet is sufficient when accessible.
    }

    return false;
  }


  // Wait for actual completion, share pending requests, and bound stalled loads.
  const pendingAssets = new Map();
  function knownScript(src) {
    const path = new URL(src, location.href).pathname;
    if (path.endsWith("/widget-core.js")) return typeof W.ZZXWidgetsCore?.boot === "function";
    if (path.endsWith("/hud-state.js")) return !!W.ZZXHUD;
    return false;
  }

  function loadAssetOnce(src, css) {
    const url = withV(src);
    const key = (css ? "zzxcss:" : "zzxjs:") + keyify(url);
    if (pendingAssets.has(key)) return pendingAssets.get(key);
    let node = D.querySelector(`${css ? "link[data-zzx-css" : "script[data-zzx-js"}="${key}"]`);
    if (node?.dataset.zzxFailed === "1") { node.remove(); node = null; }
    const absolute = new URL(url, location.href).href;
    node ||= [...D.querySelectorAll(css ? 'link[rel="stylesheet"]' : 'script[src]')]
      .find(el => (css ? el.href : el.src) === absolute && el.dataset.zzxFailed !== "1");
    if (css ? stylesheetReady(node) : knownScript(src)) return Promise.resolve(true);
    const promise = new Promise(resolve => {
      node ||= D.createElement(css ? "link" : "script");
      let timer, settled = false;
      const finish = ok => {
        if (settled) return;
        settled = true; W.clearTimeout(timer);
        node.removeEventListener("load", onload);
        node.removeEventListener("error", onerror);
        node.dataset.zzxLoaded = ok ? "1" : "0";
        node.dataset.zzxFailed = ok ? "0" : "1";
        resolve(!!ok);
      };
      const onload = () => finish(css ? stylesheetReady(node) : knownScript(src));
      const onerror = () => finish(false);
      node.addEventListener("load", onload, {once:true});
      node.addEventListener("error", onerror, {once:true});
      timer = W.setTimeout(() => finish(css ? stylesheetReady(node) : knownScript(src)), 12000);
      if (!node.isConnected) {
        if (css) { node.rel = "stylesheet"; node.href = url; }
        else { node.src = url; node.async = false; }
        node.setAttribute(css ? "data-zzx-css" : "data-zzx-js", key);
        (D.head || D.documentElement).appendChild(node);
      }
    });
    pendingAssets.set(key,promise);
    promise.then(() => { if(pendingAssets.get(key)===promise) pendingAssets.delete(key); });
    return promise;
  }
  function loadCSSOnce(href) { return loadAssetOnce(href,true); }
  function loadJSOnce(src) { return loadAssetOnce(src,false); }


  // ===========================================================================
  // HTML
  // ===========================================================================

  async function fetchHTML(url) {
    const u=withV(url), controller=new AbortController();
    const timer=W.setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch(u,{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw new Error(`HTML fetch failed ${response.status}: ${u}`);
      return await response.text();
    } finally { W.clearTimeout(timer); }
  }

  function injectHTML(mount,html) {
    const tpl=D.createElement("template");
    tpl.innerHTML=html;
    if(!tpl.content.querySelector("[data-hud-root], .btc-rail")) {
      throw new Error("Ticker HTML response does not contain a HUD shell");
    }
    mount.replaceChildren(tpl.content);
  }


  // ===========================================================================
  // LOCAL FONTS
  // ===========================================================================

  function ensureLocalFontsOnce() {
    const existing =
      D.getElementById(
        "zzx-local-fonts"
      );

    if (existing) {
      return Promise.resolve(true);
    }

    const style =
      D.createElement("style");

    style.id = "zzx-local-fonts";
    style.type = "text/css";

    const f = (filename) =>
      asset(
        "/static/fonts/" + filename
      );

    const fontCSS = `

@font-face{
  font-family:"AdultSwimFont";
  src:url("${f("Adult-Swim-Font.ttf")}") format("truetype");
  font-weight:400;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Thin.ttf")}") format("truetype");
  font-weight:100;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-ThinItalic.ttf")}") format("truetype");
  font-weight:100;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-ExtraLight.ttf")}") format("truetype");
  font-weight:200;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-ExtraLightItalic.ttf")}") format("truetype");
  font-weight:200;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Light.ttf")}") format("truetype");
  font-weight:300;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-LightItalic.ttf")}") format("truetype");
  font-weight:300;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Regular.ttf")}") format("truetype");
  font-weight:400;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Italic.ttf")}") format("truetype");
  font-weight:400;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Medium.ttf")}") format("truetype");
  font-weight:500;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-MediumItalic.ttf")}") format("truetype");
  font-weight:500;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-SemiBold.ttf")}") format("truetype");
  font-weight:600;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Bold.ttf")}") format("truetype");
  font-weight:700;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-BoldItalic.ttf")}") format("truetype");
  font-weight:700;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-Text.ttf")}") format("truetype");
  font-weight:450;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMono";
  src:url("${f("IBMPlexMono-TextItalic.ttf")}") format("truetype");
  font-weight:450;
  font-style:italic;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Thin.ttf")}") format("truetype");
  font-weight:100;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-ExtraLight.ttf")}") format("truetype");
  font-weight:200;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Light.ttf")}") format("truetype");
  font-weight:300;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Regular.ttf")}") format("truetype");
  font-weight:400;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Text.ttf")}") format("truetype");
  font-weight:450;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Medium.ttf")}") format("truetype");
  font-weight:500;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-SemiBold.ttf")}") format("truetype");
  font-weight:600;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexSansJP";
  src:url("${f("IBMPlexSansJP-Bold.ttf")}") format("truetype");
  font-weight:700;
  font-style:normal;
  font-display:swap;
}

@font-face{
  font-family:"IBMPlexMath";
  src:url("${f("IBMPlexMath-Regular.ttf")}") format("truetype");
  font-weight:400;
  font-style:normal;
  font-display:swap;
}

:root{
  --zzx-font-display:
    "AdultSwimFont",
    "IBMPlexMono",
    ui-monospace,
    monospace;

  --zzx-font-mono:
    "IBMPlexMono",
    ui-monospace,
    SFMono-Regular,
    Menlo,
    Monaco,
    Consolas,
    "Liberation Mono",
    monospace;

  --zzx-font-sans:
    "IBMPlexSansJP",
    system-ui,
    -apple-system,
    "Segoe UI",
    Roboto,
    Arial,
    sans-serif;
}
`;

    style.appendChild(
      D.createTextNode(fontCSS)
    );

    (
      D.head ||
      D.documentElement
    ).appendChild(style);

    // fonts.json remains the canonical font-set contract.
    // Font loading itself does not fail merely because this
    // optional verification request is unavailable.
    const controller = new AbortController();
    const timer = W.setTimeout(() => controller.abort(), 5000);
    return fetch(
      withV(fontsJSON()),
      {
        cache: "no-store",
        signal: controller.signal
      }
    )
      .then((response) => {
        if (!response.ok) {
          console.warn(
            "[ticker-loader] fonts.json unavailable:",
            response.status
          );
        }

        return response.ok;
      })
      .catch(() => false)
      .finally(() => W.clearTimeout(timer));
  }


  // ===========================================================================
  // PARTIALS
  // ===========================================================================

  function waitForPartials(
    timeoutMs = 3500
  ) {
    if (W.__zzx_partials_ready) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let done = false;

      const finish = (ok) => {
        if (done) return;

        done = true;
        W.removeEventListener("zzx:partials:ready",onReady);
        W.removeEventListener("zzx:partials-ready",onReady);
        resolve(Boolean(ok));
      };

      const onReady = () => {
        W.__zzx_partials_ready = true;
        finish(true);
      };

      W.addEventListener(
        "zzx:partials:ready",
        onReady,
        { once: true }
      );

      W.addEventListener(
        "zzx:partials-ready",
        onReady,
        { once: true }
      );

      const started =
        performance.now();

      (function poll() {
        if (done) return;

        const header =
          D.getElementById(
            "zzx-header"
          );

        if (
          header &&
          header.childNodes &&
          header.childNodes.length
        ) {
          finish(true);
          return;
        }

        if (
          performance.now() - started >=
          timeoutMs
        ) {
          finish(false);
          return;
        }

        W.setTimeout(
          poll,
          60
        );
      })();
    });
  }


  // ===========================================================================
  // MOUNT STATE
  // ===========================================================================

  function getMount() {
    return D.getElementById(
      "ticker-container"
    );
  }


  function hasWrapper(mount) {
    if (!mount) return false;

    return Boolean(
      mount.querySelector(
        "[data-hud-root]"
      ) ||
      mount.querySelector(
        ".btc-rail"
      )
    );
  }


  // ===========================================================================
  // INFRASTRUCTURE
  // ===========================================================================

  async function ensureInfrastructure() {
    // Re-evaluate prefix AFTER partials are stable.
    getPrefix();
    publishManifestURL();

    // Fonts remain first.
    ensureLocalFontsOnce().catch(() => false);

    // CSS before HTML.
    const okWrapCSS =
      await loadCSSOnce(
        wrapperCSS()
      );

    if (!okWrapCSS) {
      console.warn(
        "[ticker-loader] wrapper CSS failed:",
        wrapperCSS()
      );
    }

    const okCoreCSS =
      await loadCSSOnce(
        coreCSS()
      );

    if (!okCoreCSS) {
      console.warn(
        "[ticker-loader] core CSS failed:",
        coreCSS()
      );
    }

    if(!okWrapCSS || !okCoreCSS) throw new Error("Required HUD stylesheet unavailable");
    return {okWrapCSS,okCoreCSS};
  }


  async function ensureScripts() {
    // HUD state must exist before core boots.
    const okHUD =
      await loadJSOnce(
        hudStateJS()
      );

    if (!okHUD) {
      console.warn(
        "[ticker-loader] hud-state failed:",
        hudStateJS()
      );
    }

    const okCore =
      await loadJSOnce(
        coreJS()
      );

    if (!okCore) {
      console.warn(
        "[ticker-loader] widget-core failed:",
        coreJS()
      );
    }

    if(!okHUD || !okCore) throw new Error("Required HUD/core script unavailable");
    return {okHUD,okCore};
  }


  // ===========================================================================
  // BOOT
  // ===========================================================================

  let observer=null, observedMount=null, observedParent=null;
  function bindObserver() {
    if(typeof MutationObserver!=="function")return;
    const mount=getMount();
    const parent=mount?.parentNode || D.body || D.documentElement;
    if(observer && mount===observedMount && parent===observedParent)return;
    if(!observer)observer=new MutationObserver(()=>{
      const changed=getMount()!==observedMount;
      bindObserver();
      const current=getMount();
      if(current && (changed || !hasWrapper(current) || typeof W.ZZXWidgetsCore?.boot!=="function")) {
        bootOnceForCurrentMount();
      }
    });
    observer.disconnect();
    if(parent)observer.observe(parent,{childList:true,subtree:false});
    if(mount)observer.observe(mount,{childList:true,subtree:false});
    observedMount=mount;observedParent=parent;
    D.__zzxTickerLoaderObserver=observer;
  }

  let bootPromise = null;
  let bootAgain = false;


  function bootOnceForCurrentMount() {
    if (bootPromise) { bootAgain=true; return bootPromise; }
    bootPromise=(async () => {
    try {
      await waitForPartials();

      // Prefix may have changed while partials were loading.
      getPrefix();
      publishManifestURL();

      const mount = getMount();

      if (!mount) return false;
      bindObserver();
      mount.dataset.tickerLoaderState="loading";

      // Always recover infrastructure even when wrapper already exists.
      await ensureInfrastructure();

      // Only replace mount HTML if wrapper is absent.
      if (!hasWrapper(mount)) {
        const html =
          await fetchHTML(
            wrapperHTML()
          );

        // Mount itself could have been replaced while fetching.
        const currentMount =
          getMount();

        if (!currentMount) {
          return;
        }

        if (!hasWrapper(currentMount)) {
          injectHTML(
            currentMount,
            html
          );
        }
      }

      // CRITICAL:
      // Existing wrapper does NOT mean scripts are healthy.
      // Always ensure hud-state and widget-core.
      await ensureScripts();

      // Explicit core kick remains idempotent.
      try {
        if (
          W.ZZXWidgetsCore &&
          typeof W.ZZXWidgetsCore.boot ===
            "function"
        ) {
          await W.ZZXWidgetsCore.boot();
        }
      } catch (err) { throw err; }
      const active=getMount();
      if(active?.isConnected)active.dataset.tickerLoaderState="loaded";
      return true;

    } catch (err) {
      console.error(
        "[ZZX ticker-loader] fatal:",
        err
      );

      const active=getMount();
      if(active)active.dataset.tickerLoaderState="error";
      return false;
    } finally {
      // The shared promise is reset below, after this async operation settles.


      if (bootAgain) {
        bootAgain = false;

        W.setTimeout(
          bootOnceForCurrentMount,
          0
        );
      }
    }
    })();
    const pending=bootPromise;
    pending.then(()=>{if(bootPromise===pending)bootPromise=null;});
    return pending;
  }

  W.ZZXTickerLoader=Object.freeze({__version:2,boot:bootOnceForCurrentMount});

  // ===========================================================================
  // INITIAL BOOT
  // ===========================================================================

  bootOnceForCurrentMount();


  // ===========================================================================
  // PARTIAL READY EVENTS
  // ===========================================================================

  // These remain useful even after the initial timeout path.
  W.addEventListener(
    "zzx:partials:ready",
    () => {
      getPrefix();
      bootOnceForCurrentMount();
    }
  );

  W.addEventListener(
    "zzx:partials-ready",
    () => {
      getPrefix();
      bootOnceForCurrentMount();
    }
  );


  // Observer rebinding is installed below and also called by every boot.
  bindObserver();
})();
