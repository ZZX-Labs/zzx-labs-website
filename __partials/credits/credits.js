// __partials/credits/credits.js — ZZX Credits, single controller.
// Preserve the existing footer button, modal markup, storage key and fragments.
(function () {
  "use strict";
  const W = window, D = document;
  if (W.__ZZX_CREDITS_BOOTED) return;
  W.__ZZX_CREDITS_BOOTED = true;

  const owner = D.currentScript;
  const STATE_KEY = "zzx.credits.open";
  const SLOTS = ["creators", "attributions", "thanks"];
  const TIMEOUT = 8000;
  const prefix = D.documentElement.getAttribute("data-zzx-prefix") ?? W.ZZX?.PREFIX ?? "";
  const root = owner?.src && /\/__partials\/credits\/credits\.js$/i.test(new URL(owner.src).pathname)
    ? new URL("../../", owner.src)
    : new URL(W.ZZX_BASE || (String(prefix).replace(/\/+$/, "") + "/"), location.origin + "/");
  const directory = new URL("__partials/credits/", root);
  const rootPrefix = root.pathname.replace(/\/$/, "");
  const C = W.ZZXCredits = W.ZZXCredits || {};
  const status = C.status = { shell: "idle", css: "idle", slots: Object.fromEntries(SLOTS.map(s => [s, "idle"])) };
  let modal, body, trigger, previousFocus, job, restored = false, cssLink;
  const locked = new Set(), inerted = new Set();
  const qs = (selector, scope = D) => scope.querySelector(selector);
  const qsa = (selector, scope = D) => [...scope.querySelectorAll(selector)];
  const isOpen = () => !!modal && !modal.hidden;
  const footerButton = () => D.getElementById("footer-credits-btn");
  const versioned = source => {
    const url = new URL(source, directory);
    const version = qs('meta[name="asset-version"]')?.content.trim();
    if (version && !url.searchParams.has("v")) url.searchParams.set("v", version);
    return url;
  };
  function remember(open) { try { W.localStorage.setItem(STATE_KEY, open ? "1" : "0"); } catch (_) {} }
  function readState() { try { return W.localStorage.getItem(STATE_KEY) === "1"; } catch (_) { return false; } }

  function ensureCSSOnce() {
    if (cssLink?.isConnected && status.css !== "error") return;
    const url = versioned("credits.css");
    cssLink = qsa('link[rel~="stylesheet"]').find(el => {
      try { const existing = new URL(el.href); return existing.origin === url.origin && existing.pathname === url.pathname; }
      catch (_) { return false; }
    });
    if (cssLink?.dataset.zzxCreditsFailed === "1") { cssLink.remove(); cssLink = null; }
    if (cssLink) { status.css = cssLink.sheet ? "ready" : "existing"; return; }
    const link = D.createElement("link");
    cssLink = link; status.css = "loading";
    link.rel = "stylesheet"; link.href = url.href;
    link.setAttribute("data-zzx-credits-css", "1");
    const nonce = owner?.nonce || qs('meta[name="csp-nonce"]')?.content;
    if (nonce) link.nonce = nonce;
    link.addEventListener("load", () => { status.css = "ready"; }, { once: true });
    link.addEventListener("error", () => {
      status.css = "error"; link.dataset.zzxCreditsFailed = "1";
      console.warn("[ZZX credits] Stylesheet unavailable:", url.href);
    }, { once: true });
    D.head.append(link);
  }
  async function fetchFragment(file) {
    const url = versioned(file), ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT);
    try {
      const response = await fetch(url, { cache: "no-cache", credentials: "same-origin", signal: ac.signal });
      if (!response.ok) throw Error(`HTTP ${response.status} for ${url.pathname}`);
      if (response.url && new URL(response.url).origin !== root.origin) throw Error("Unexpected credits origin");
      const html = await response.text();
      if (!html.trim() || /<!doctype\s+html|<html[\s>]/i.test(html)) throw Error("Expected a nonempty HTML fragment: " + file);
      const template = D.createElement("template");
      template.innerHTML = html;
      // These are local attribution fragments, not executable modules.
      qsa("script,base,object,embed,iframe,link,style,meta", template.content).forEach(el => el.remove());
      for (const el of qsa("*", template.content)) {
        for (const attr of [...el.attributes]) {
          if (/^on/i.test(attr.name) || attr.name === "srcdoc") { el.removeAttribute(attr.name); continue; }
          if (!["href", "src", "poster", "xlink:href"].includes(attr.name)) continue;
          const raw = attr.value.trim();
          if (!raw || raw.startsWith("#")) continue;
          try {
            const path = raw.startsWith("/") && !raw.startsWith("//") && rootPrefix && raw !== rootPrefix && !raw.startsWith(rootPrefix + "/") ? rootPrefix + raw : raw;
            const resolved = new URL(path, url);
            if (!["https:", "http:"].includes(resolved.protocol) && !(attr.name === "href" && ["mailto:", "tel:", "bitcoin:"].includes(resolved.protocol))) throw Error("Unsupported URL protocol");
            el.setAttribute(attr.name, resolved.href);
          } catch (_) { el.removeAttribute(attr.name); }
        }
        if (el.matches('a[target="_blank"]')) {
          const rel = new Set((el.getAttribute("rel") || "").split(/\s+/).filter(Boolean));
          rel.add("noopener"); rel.add("noreferrer"); el.setAttribute("rel", [...rel].join(" "));
        }
      }
      return template.content;
    } finally { clearTimeout(timer); }
  }
  function ensureModal() {
    if (modal?.isConnected) return modal;
    modal = D.getElementById("zzx-credits-modal");
    if (!modal) {
      modal = D.createElement("div"); modal.id = "zzx-credits-modal";
      modal.className = "zzx-credits-modal"; modal.hidden = true;
      modal.innerHTML = `
        <div id="zzx-credits-dialog" role="document">
          <div class="zzx-credits__head">
            <h2 class="zzx-credits__title" id="zzx-credits-modal-title">Credits</h2>
            <button type="button" class="zzx-credits__close" aria-label="Close Credits">&#10005;</button>
          </div>
          <div id="zzx-credits-body"><p class="zzx-credits-loading" role="status">Loading credits…</p></div>
        </div>`;
      D.body.append(modal);
    }
    const title = qs(".zzx-credits__title", modal);
    if (title) title.id = "zzx-credits-modal-title";
    modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
    if (title) modal.setAttribute("aria-labelledby", title.id); else modal.setAttribute("aria-label", "Credits");
    modal.tabIndex = -1;
    body = qs("#zzx-credits-body", modal);
    return modal;
  }
  function syncButton() {
    const button = footerButton();
    if (!button) return;
    trigger = button;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", "zzx-credits-modal");
    button.setAttribute("aria-expanded", String(isOpen()));
    if (button.tagName === "BUTTON") button.type = "button";
    if (!button.textContent.trim() && !button.querySelector("img,svg")) button.textContent = "Credits";
  }
  function lockBackground() {
    for (const el of [D.documentElement, D.body]) {
      if (!el.classList.contains("zzx-modal-open")) { el.classList.add("zzx-modal-open"); locked.add(el); }
    }
    for (const el of D.body.children) {
      if (el === modal || el.contains(modal) || el.matches("script,style,link,template") || el.inert) continue;
      if ("inert" in el) { el.inert = true; inerted.add(el); }
    }
  }
  function unlockBackground() {
    for (const el of locked) el.classList.remove("zzx-modal-open");
    for (const el of inerted) el.inert = false;
    locked.clear(); inerted.clear();
  }
  function openModal({ persist = true } = {}) {
    if (!D.body) return Promise.resolve(false);
    ensureModal(); ensureCSSOnce();
    if (!isOpen()) {
      previousFocus = D.activeElement;
      modal.hidden = false;
      (qs(".zzx-credits__close", modal) || modal).focus({ preventScroll: true });
      lockBackground(); syncButton();
      if (persist) remember(true);
    }
    return loadCreditsOnce();
  }
  function closeModal({ persist = true } = {}) {
    if (!isOpen()) return;
    modal.hidden = true; unlockBackground(); syncButton();
    if (persist) remember(false);
    const target = previousFocus?.isConnected && previousFocus !== D.body && !modal.contains(previousFocus) ? previousFocus : footerButton();
    target?.focus({ preventScroll: true }); previousFocus = null;
  }
  function errorState(host, message, retry) {
    const p = D.createElement("p"), button = D.createElement("button");
    p.className = "zzx-credits-muted"; p.setAttribute("role", "status"); p.textContent = message + " ";
    button.type = "button"; button.className = "footer-credits-btn zzx-credits-retry"; button.textContent = "Retry";
    button.addEventListener("click", () => { button.disabled = true; retry(); });
    p.append(button); host.replaceChildren(p);
  }
  function emit() {
    W.dispatchEvent(new CustomEvent("zzx:credits:ready", { detail: { shell: status.shell, slots: { ...status.slots }, complete: status.shell === "ready" && SLOTS.every(s => status.slots[s] === "ready") } }));
  }
  function loadCreditsOnce() {
    if (job) return job;
    if (!body) return Promise.resolve(false);
    if (body.dataset.zzxLoaded === "1" && status.shell === "ready") return Promise.resolve(true);
    job = (async () => {
      if (status.shell !== "ready") {
        status.shell = "loading"; body.setAttribute("aria-busy", "true");
        try {
          const shell = await fetchFragment("credits.html");
          if (SLOTS.some(s => qsa(`[data-credits-slot="${s}"]`, shell).length !== 1)) throw Error("Credits shell has missing or duplicate slots");
          body.replaceChildren(shell); status.shell = "ready";
          for (const name of SLOTS) status.slots[name] = "idle";
        } catch (error) {
          status.shell = "error"; delete body.dataset.zzxLoaded;
          console.warn("[ZZX credits] Shell:", error);
          errorState(body, "Credits failed to load.", loadCreditsOnce); emit(); return false;
        } finally { body.removeAttribute("aria-busy"); }
      }
      await Promise.all(SLOTS.map(async name => {
        if (status.slots[name] === "ready") return;
        const slot = qs(`[data-credits-slot="${name}"]`, body);
        status.slots[name] = "loading"; slot.setAttribute("aria-busy", "true");
        try {
          slot.replaceChildren(await fetchFragment(name + ".html")); status.slots[name] = "ready";
        } catch (error) {
          status.slots[name] = "error"; console.warn("[ZZX credits] " + name + ":", error);
          errorState(slot, "This credits section could not load.", loadCreditsOnce);
        } finally { slot.removeAttribute("aria-busy"); }
      }));
      const complete = SLOTS.every(name => status.slots[name] === "ready");
      if (complete) body.dataset.zzxLoaded = "1"; else delete body.dataset.zzxLoaded;
      emit(); return complete;
    })().finally(() => { job = null; });
    return job;
  }
  function bind() {
    if (!D.body || !footerButton()) return;
    ensureModal(); syncButton();
    // Only remove explicit obsolete credits controls within the footer, never generic links or unrelated attribution panels.
    const footer = trigger.closest("footer,.footer,#zzx-footer");
    if (footer) qsa('[data-zzx-credits-toggle],[data-zzx-credits-host]', footer).forEach(el => {
      if (el !== trigger && !el.contains(trigger) && !el.contains(modal)) el.remove();
    });
    if (!restored) { restored = true; if (readState()) openModal({ persist: false }); }
  }
  function boot() {
    bind();
    D.addEventListener("click", event => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (target?.closest("#footer-credits-btn")) {
        event.preventDefault(); bind(); if (isOpen()) closeModal(); else openModal();
      } else if (isOpen() && (target === modal || target?.closest(".zzx-credits__close") && modal.contains(target))) {
        event.preventDefault(); closeModal();
      }
    });
    D.addEventListener("keydown", event => {
      if (!isOpen() || event.defaultPrevented) return;
      if (event.key === "Escape" || event.key === "Esc") { event.preventDefault(); closeModal(); return; }
      if (event.key !== "Tab") return;
      const items = qsa('a[href],button,input,select,textarea,[tabindex],summary', modal).filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest("[hidden],[inert]") && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
      const first = items[0], last = items[items.length - 1];
      if (!first) { event.preventDefault(); modal.focus(); }
      else if (!modal.contains(D.activeElement) || D.activeElement === modal || (event.shiftKey ? D.activeElement === first : D.activeElement === last)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus();
      }
    });
    D.addEventListener("focusin", event => { if (isOpen() && !modal.contains(event.target)) (qs(".zzx-credits__close", modal) || modal).focus(); });
    for (const event of ["zzx:frame:ready", "zzx:frame-ready", "zzx:partials:ready", "zzx:partials-ready"]) W.addEventListener(event, bind);
    if ("MutationObserver" in W) new MutationObserver(() => {
      if (footerButton() !== trigger && footerButton()) bind();
      if (isOpen()) lockBackground();
    }).observe(D.body, { childList: true, subtree: true });
  }
  Object.assign(C, { bind, open: openModal, close: closeModal, retry: loadCreditsOnce, isOpen, directory: directory.href });
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot, { once: true }); else boot();
})();
