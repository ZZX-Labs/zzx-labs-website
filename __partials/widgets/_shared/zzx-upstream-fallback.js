/* Public upstream GET transport. Third-party proxy use is explicitly opt-in. */
(function () {
  "use strict";
  const W = window;
  if (W.ZZXUpstreamFallback?.__version >= 2) return;
  const AO = "https://api.allorigins.win/raw?url=";
  const DEFAULT_TIMEOUT = 12000, DEFAULT_BYTES = 16 * 1024 * 1024;
  const NETWORK = new WeakSet();
  const limit = (v, fallback, min, max) => Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;
  function abortReason(signal) {
    return signal.reason ?? new DOMException("Request aborted", "AbortError");
  }
  function check(signal) { if (signal.aborted) throw abortReason(signal); }
  function targetURL(raw) {
    if (typeof raw !== "string" && !(raw instanceof URL)) throw new TypeError("Invalid upstream URL");
    if (!String(raw).trim()) throw new TypeError("Empty upstream URL");
    const u = new URL(raw, W.location.href);
    if (u.username || u.password || u.hash || !(u.protocol === "https:" ||
      (u.protocol === "http:" && W.location.protocol === "http:" && u.origin === W.location.origin))) {
      throw new Error("Only credential-free HTTPS or same-origin HTTP development URLs are allowed");
    }
    return u;
  }
  function proxyEligible(u) {
    // Do not send same-origin resources, IP literals, local hostnames, or
    // recognizable credential parameters to a public proxy. This is not a
    // substitute for the caller verifying that the entire URL is public.
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (u.protocol !== "https:" || u.origin === W.location.origin || u.port ||
        !host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":") ||
        /(?:^|\.)(localhost|local|internal|test|invalid|lan|home|corp)$/.test(host) ||
        host === "api.allorigins.win") return false;
    for (const key of u.searchParams.keys()) {
      if (/(?:^|[-_])(?:token|secret|password|passwd|auth|authorization|credential|signature|session|key|jwt|sig)(?:$|[-_])/i.test(key) ||
          /^(?:apikey|accesstoken|accesskey|authtoken|clientsecret|refreshtoken|bearertoken|xamz.*)$/i.test(key.replace(/[-_]/g, ""))) return false;
    }
    return true;
  }
  function httpError(r, transport) {
    const e = new Error(`HTTP ${r.status}`);
    e.name = "UpstreamHTTPError";
    e.status = r.status;
    e.transport = transport;
    const raw = r.headers.get("retry-after");
    if (raw !== null) {
      e.retryAfter = raw;
      const seconds = /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
      const at = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(raw);
      if (Number.isFinite(at)) e.retryAt = Math.max(Date.now(), at);
    }
    return e;
  }
  function sizeError(max) {
    const e = new Error(`Upstream response exceeds ${max} bytes`);
    e.name = "ResponseSizeError";
    return e;
  }
  function cancelBody(body) {
    try { Promise.resolve(body?.cancel()).catch(() => {}); } catch (_) {}
  }
  // The shared deadline covers headers and body, even when a mocked or
  // non-cooperative transport fails to settle on abort.
  function wait(task, signal) {
    return new Promise((resolve, reject) => {
      const abort = () => { cleanup(); reject(abortReason(signal)); };
      const cleanup = () => signal.removeEventListener("abort", abort);
      Promise.resolve(task).then(v => { cleanup(); resolve(v); }, e => { cleanup(); reject(e); });
      if (signal.aborted) abort(); else signal.addEventListener("abort", abort, { once: true });
    });
  }
  async function bytes(r, max, signal) {
    check(signal);
    const length = r.headers.get("content-length");
    if (length !== null && /^\d+$/.test(length.trim()) && Number(length) > max) {
      cancelBody(r.body); throw sizeError(max);
    }
    if (!r.body) return null;
    if (!r.body.getReader) {
      const data = await wait(r.arrayBuffer(), signal);
      if (data.byteLength > max) throw sizeError(max);
      return data;
    }
    const reader = r.body.getReader(), chunks = [];
    let total = 0, complete = false;
    try {
      for (;;) {
        const {done, value} = await wait(reader.read(), signal);
        if (done) { complete = true; break; }
        total += value.byteLength;
        if (total > max) throw sizeError(max);
        chunks.push(value);
      }
      const data = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
      return data;
    } finally {
      if (!complete) cancelBody(reader);
      try { reader.releaseLock(); } catch (_) {}
    }
  }
  async function direct(u, transport, signal, maxBytes) {
    check(signal);
    let r;
    try {
      const fetching = W.fetch(u.href, {
        method: "GET", cache: "no-store", credentials: "omit", redirect: "manual",
        referrerPolicy: "no-referrer", signal
      });
      // Release a late response from a transport which ignored cancellation.
      Promise.resolve(fetching).then(result => { if (signal.aborted) cancelBody(result?.body); }, () => {});
      r = await wait(fetching, signal);
    } catch (e) {
      check(signal);
      // Browser CORS/network failures are TypeErrors. Never proxy an HTTP
      // response, an explicit cancellation, or a response parsing error.
      if (e instanceof TypeError || e?.name === "TypeError") NETWORK.add(e);
      throw e;
    }
    if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) {
      const e = httpError(r, transport); e.message = "Upstream redirects are not permitted";
      cancelBody(r.body); throw e;
    }
    if (!r.ok) { const e = httpError(r, transport); cancelBody(r.body); throw e; }
    const data = await bytes(r, maxBytes, signal);
    check(signal);
    // Buffer to enforce the body deadline before handing ownership to the
    // caller. Keep Response methods/status/headers and original URL metadata.
    const out = new Response([204, 205].includes(r.status) ? null : data, {
      status: r.status, statusText: r.statusText, headers: r.headers
    });
    for (const [key, value] of Object.entries({url: r.url || u.href, redirected: r.redirected, type: r.type})) {
      Object.defineProperty(out, key, {value, enumerable: false, configurable: true});
    }
    Object.defineProperty(out, "zzxTransport", {value: transport, enumerable: false});
    return out;
  }
  async function response(url, options = {}) {
    const u = targetURL(url);
    const {signal: caller, allowAllOrigins = W.ZZX_UPSTREAM_ALLOW_ALLORIGINS === true} = options || {};
    const timeoutMs = limit(options?.timeoutMs, DEFAULT_TIMEOUT, 100, 60000);
    const maxBytes = limit(options?.maxBytes, DEFAULT_BYTES, 1, 64 * 1024 * 1024);
    if (caller?.aborted) throw abortReason(caller);
    const ctl = new AbortController();
    const abort = () => ctl.abort(abortReason(caller));
    const timer = W.setTimeout(() => ctl.abort(new DOMException("Upstream request timed out", "TimeoutError")), timeoutMs);
    caller?.addEventListener("abort", abort, {once: true});
    try {
      try { return await direct(u, "direct", ctl.signal, maxBytes); }
      catch (first) {
        check(ctl.signal);
        if (allowAllOrigins !== true || !NETWORK.has(first) || !proxyEligible(u)) throw first;
        try {
          return await direct(new URL(AO + encodeURIComponent(u.href)), "allorigins", ctl.signal, maxBytes);
        } catch (second) {
          check(ctl.signal);
          // Preserve the original failure as diagnostic context, without
          // exposing URL query parameters in log messages.
          if (second instanceof Error && second.cause === undefined) {
            try { Object.defineProperty(second, "cause", {value: first, configurable: true}); } catch (_) {}
          }
          throw second;
        }
      }
    } finally {
      W.clearTimeout(timer);
      caller?.removeEventListener("abort", abort);
    }
  }
  async function json(url, options) { return (await response(url, options)).json(); }
  async function text(url, options) { return (await response(url, options)).text(); }
  W.ZZXUpstreamFallback = Object.freeze({__version: 2, response, json, text});
})();
