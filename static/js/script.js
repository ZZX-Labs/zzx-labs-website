// /static/js/script.js
// ZZX Sitewide Bootstrap (AUDITED + STABILIZED)
//
// GUARANTEES:
// 1) Header + navbar + footer mount FIRST on every page
// 2) Widgets/HUD boot ONLY AFTER partials are real DOM
// 3) Navbar + submenu toggles are deterministic
// 4) Safe at any directory depth
// 5) Idempotent (never double-bind)

(function () {
  "use strict";

  const W = window;
  const D = document;
  const owner = D.currentScript;
  const base = new URL("./", owner.src);
  const root = new URL("../../", base);
  const prefix = root.pathname.replace(/\/$/, "");
  const Z = W.ZZXSite = W.ZZXSite || {};

  if (Z.ready) return;

  if (!W.ZZXAssets) {
    console.error(
      "[ZZX] Load /script.js or /static/script.js as the entry point."
    );
    return;
  }

  W.ZZX_BASE = W.ZZX_BASE || root.href;

  const bound = new WeakMap();
  const includeJobs = new WeakMap();
  const includeSources = new WeakMap();
  const htmlCache = new Map();
  const observed = new WeakSet();

  function bind(element, event, callback) {
    if (!element) return;

    let events = bound.get(element);
    if (!events) {
      events = new Set();
      bound.set(element, events);
    }

    if (events.has(event)) return;
    events.add(event);
    element.addEventListener(event, callback);
  }

  function siteURL(source) {
    let value = String(source);

    if (
      prefix &&
      value.startsWith("/") &&
      !value.startsWith("//") &&
      value !== prefix &&
      !value.startsWith(prefix + "/")
    ) {
      value = prefix + value;
    }

    return new URL(value, root);
  }

  async function fetchFragment(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const request = new URL(url);
      const version = D.querySelector(
        'meta[name="asset-version"]'
      )?.content.trim();

      if (version && !request.searchParams.has("v")) {
        request.searchParams.set("v", version);
      }

      const response = await fetch(request, {
        cache: "no-store",
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(
          `Include failed: ${url.pathname} (${response.status})`
        );
      }

      const html = await response.text();

      if (/<(?:!doctype|html|head|body)\b/i.test(html)) {
        throw new Error("Expected an HTML fragment: " + url.pathname);
      }

      return html;
    } finally {
      clearTimeout(timer);
    }
  }

  function rewriteURLs(scope) {
    scope.querySelectorAll('[href^="/"],[src^="/"]').forEach(element => {
      for (const attribute of ["href", "src"]) {
        const value = element.getAttribute(attribute);

        if (value?.startsWith("/") && !value.startsWith("//")) {
          element.setAttribute(attribute, siteURL(value).href);
        }
      }
    });
  }

  async function mountInclude(host, chain = []) {
    if (includeJobs.has(host)) return includeJobs.get(host);

    const source = host.getAttribute("data-include");
    const url = siteURL(source);

    if (includeSources.get(host) === url.href) return true;

    const promise = (async () => {
      try {
        if (
          url.origin !== root.origin ||
          chain.includes(url.href) ||
          chain.length >= 8
        ) {
          throw new Error("Invalid or circular include: " + source);
        }

        host.dataset.includeState = "loading";
        host.setAttribute("aria-busy", "true");

        if (!htmlCache.has(url.href)) {
          const pending = fetchFragment(url);
          htmlCache.set(url.href, pending);
          pending.catch(() => htmlCache.delete(url.href));
        }

        const wrapper = D.createElement("div");
        wrapper.innerHTML = await htmlCache.get(url.href);
        rewriteURLs(wrapper);
        host.replaceChildren(...wrapper.childNodes);

        const children = await loadIncludes(
          host,
          chain.concat(url.href)
        );

        if (children.some(ok => !ok)) {
          throw new Error("A nested include failed");
        }

        includeSources.set(host, url.href);
        host.dataset.includeState = "ready";

        W.dispatchEvent(new CustomEvent("zzx:include:ready", {
          detail: { host, url: url.href }
        }));

        Z.autoInit();
        return true;
      } catch (error) {
        host.dataset.includeState = "error";
        console.warn("[ZZX include]", error);

        if (!host.textContent.trim() || host.querySelector("noscript")) {
          const message = D.createElement("p");
          const retry = D.createElement("button");

          message.textContent = "This section could not load. ";
          retry.type = "button";
          retry.className = "btn";
          retry.textContent = "Retry";
          retry.addEventListener("click", () => mountInclude(host));

          message.appendChild(retry);
          host.replaceChildren(message);
        }

        return false;
      } finally {
        host.removeAttribute("aria-busy");
      }
    })();

    includeJobs.set(host, promise);
    promise.finally(() => includeJobs.delete(host));
    return promise;
  }

  function loadIncludes(scope = D, chain = []) {
    const hosts = [...scope.querySelectorAll("[data-include]")]
      .filter(host => {
        const parent = host.parentElement
          ?.closest("[data-include]");
        return !parent || parent === scope;
      });

    return Promise.all(
      hosts.map(host => mountInclude(host, chain))
    );
  }

  function initNav(scope = D) {
    const toggle = scope.querySelector("#navbar-toggle");
    const links = scope.querySelector("#navbar-links");

    if (toggle && links) {
      bind(toggle, "click", () => {
        const open = links.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(open));
        links.setAttribute("aria-hidden", String(!open));

        D.body.classList.toggle(
          "no-scroll",
          open && W.matchMedia("(max-width: 768px)").matches
        );
      });
    }

    scope.querySelectorAll(".submenu-toggle").forEach(button => {
      bind(button, "click", () => {
        const submenu = button.nextElementSibling;
        if (!submenu?.classList.contains("submenu")) return;

        const open = submenu.classList.toggle("open");
        button.classList.toggle("open", open);
        button.setAttribute("aria-expanded", String(open));
      });
    });
  }

  const observer = "IntersectionObserver" in W
    ? new IntersectionObserver(entries => {
        entries.forEach(entry => {
          entry.target.classList.toggle(
            "in-view",
            entry.isIntersecting
          );
        });
      })
    : null;

  let mediaPending = null;

  function autoInit() {
    if (!D.body) return;

    initNav(D.getElementById("zzx-header") || D);

    D.querySelectorAll(".scroll-animation").forEach(element => {
      if (observed.has(element)) return;
      observed.add(element);
      element.classList.add("in-view");
      observer?.observe(element);
    });

    if (
      D.querySelector("[data-mp]") &&
      !W.MusicPlayer?.mount &&
      !mediaPending
    ) {
      mediaPending = W.ZZXAssets.loadScript(
        new URL("modules/music-player/index.js", base),
        { type: "module" }
      );

      mediaPending.then(ok => {
        if (!ok) mediaPending = null;
      });
    }
  }

  function waitForFrame() {
    if (W.__zzx_partials_ready) return Promise.resolve(true);

    return new Promise(resolve => {
      let timer;

      function finish(ok) {
        clearTimeout(timer);
        W.removeEventListener("zzx:frame:ready", ready);
        W.removeEventListener("zzx:frame-ready", ready);
        resolve(ok);
      }

      function ready() { finish(true); }

      W.addEventListener("zzx:frame:ready", ready);
      W.addEventListener("zzx:frame-ready", ready);
      timer = setTimeout(() => finish(false), 8000);
    });
  }

  async function loadModule(path) {
    const url = new URL(path, base);
    const ok = await W.ZZXAssets.loadScript(url);

    if (!ok) throw new Error("Failed to load " + url.href);
    return true;
  }

  Z.initNav = initNav;
  Z.autoInit = autoInit;
  Z.loadIncludes = loadIncludes;

  W.addEventListener("zzx:frame:ready", autoInit);
  W.addEventListener("zzx:partials:ready", autoInit);
  W.addEventListener("zzx:include:ready", autoInit);

  Z.ready = (async () => {
    if (D.readyState === "loading") {
      await new Promise(resolve => {
        D.addEventListener("DOMContentLoaded", resolve, {
          once: true
        });
      });
    }

    const frame = waitForFrame();
    const includes = loadIncludes();
    const theme = loadModule("theme.js");

    try {
      await loadModule("modules/partials-loader.js");
    } catch (error) {
      console.warn("[ZZX frame loader]", error);
    }

    const ticker = loadModule("modules/ticker-loader.js");

    Z.bootResults = await Promise.allSettled([
      frame,
      includes,
      theme,
      ticker
    ]);

    autoInit();
    return Z;
  })();

  Z.ready.catch(error => console.warn("[ZZX initialization]", error));
})();