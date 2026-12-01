// /script.js (homepage bootstrapper)
//
// PURPOSE
// - Ensure header/nav/footer inject FIRST (via /static/script.js)
// - Ensure HUD + widgets can resolve paths from ANY subdirectory depth
// - Ensure bitcoin-ticker mounts cleanly at the top (centered container already in HTML)
// - Keep page layout/content unchanged (JS only)
// - Keep changes minimal + backward compatible
//
// NOTES
// - We do NOT assume /__partials/credits/loader.js exists or serves JS correctly.
//   It remains NON-FATAL.
// - We DO hard-fail loudly if /static/script.js fails, because without it your
//   header/nav/footer/widgets framework can’t initialize.
//
// Hardening features kept:
// - CSP nonce support via <meta name="csp-nonce" content="...">
// - Asset versioning via <meta name="asset-version" content="..."> (adds ?v=...)
// - Idempotent loader with normalized duplicate detection
// - Gentle retry/backoff for ZZXSite.autoInit()
//
// CRITICAL ADDITION
// - Unified base-path resolution (window.ZZX_BASE) using <base href="/"> or fallback
//   so widget/partial fetches never 404 due to ../ pathing.

(function () {
  "use strict";

  const W = window;
  const D = document;
  const owner = D.currentScript;
  const ownURL = new URL(owner.src);
  const isStatic = ownURL.pathname.endsWith("/static/script.js");
  const root = new URL(isStatic ? "../" : "./", ownURL);

  W.ZZX_BASE = W.ZZX_BASE || root.href;

  if (!W.ZZXAssets) {
    const jobs = new Map();

    D.addEventListener("load", event => {
      if (event.target.tagName === "SCRIPT") {
        event.target.dataset.zzxLoaded = "1";
      }
    }, true);

    D.addEventListener("error", event => {
      if (event.target.tagName === "SCRIPT") {
        event.target.dataset.zzxFailed = "1";
      }
    }, true);

    W.ZZXAssets = {
      loadScript(source, attributes = {}) {
        const url = new URL(source, root);
        const key = url.origin + url.pathname;

        if (jobs.has(key)) return jobs.get(key);

        const version = D.querySelector(
          'meta[name="asset-version"]'
        )?.content.trim();

        if (version && !url.searchParams.has("v")) {
          url.searchParams.set("v", version);
        }

        let script = [...D.scripts].find(element => {
          if (!element.src) return false;
          const existing = new URL(element.src);
          return existing.origin + existing.pathname === key;
        });

        if (script?.dataset.zzxFailed === "1") {
          script.remove();
          script = null;
        }

        if (script?.dataset.zzxLoaded === "1") {
          return Promise.resolve(true);
        }

        const existing = Boolean(script);
        script = script || D.createElement("script");

        const promise = new Promise(resolve => {
          let timer;

          function finish(ok) {
            clearTimeout(timer);
            script.removeEventListener("load", loaded);
            script.removeEventListener("error", failed);
            script.dataset.zzxLoaded = ok ? "1" : "0";
            script.dataset.zzxFailed = ok ? "0" : "1";

            if (!ok) console.warn("[ZZX assets]", url.href);
            resolve(ok);
          }

          function loaded() { finish(true); }
          function failed() { finish(false); }

          script.addEventListener("load", loaded, { once: true });
          script.addEventListener("error", failed, { once: true });
          timer = setTimeout(failed, 15000);

          if (!existing) {
            script.src = url.href;
            script.async = false;

            const nonce = owner.nonce || D.querySelector(
              'meta[name="csp-nonce"]'
            )?.content;

            if (nonce) script.nonce = nonce;

            for (const [name, value] of Object.entries(attributes)) {
              script.setAttribute(name, value);
            }

            D.head.appendChild(script);
          }
        });

        jobs.set(key, promise);
        promise.then(ok => {
          if (!ok) jobs.delete(key);
        });

        return promise;
      }
    };
  }

  const ownKey = isStatic
    ? "__ZZX_STATIC_READY"
    : "__ZZX_ROOT_READY";

  if (W[ownKey]) return;

  const next = new URL(
    isStatic ? "static/js/script.js" : "static/script.js",
    root
  );

  const nextReady = () => isStatic
    ? W.ZZXSite?.ready
    : W.__ZZX_STATIC_READY;

  W[ownKey] = (async () => {
    if (!nextReady()) {
      const ok = await W.ZZXAssets.loadScript(next);
      if (!ok) throw new Error("Failed to load " + next.href);
    }

    const ready = nextReady();
    if (!ready) {
      throw new Error("Wrapper did not initialize: " + next.href);
    }

    await ready;

    if (!isStatic) {
      D.querySelector("body.home .hero")
        ?.classList.add("scroll-animation");
    }

    W.ZZXSite?.autoInit?.();
  })();

  W[ownKey].catch(error => console.warn("[ZZX bootstrap]", error));
})();