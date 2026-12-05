/* ZZX-Labs R&D — bounded M3U/PLS loader, v2.0.
 * Data only: never interprets playlist metadata as HTML or executable code.
 * Explicit nested playlists are expanded in order; HLS remains a stream URL.
 */
const LIMIT = 2_000_000;
const MAX_ROWS = 10_000;
const MAX_DEPTH = 5;
const MAX_FILES = 64;
const MAX_TOTAL_BYTES = 8_000_000;
const TIMEOUT_MS = 12_000;
const TOTAL_TIMEOUT_MS = 30_000;
const encoder = new TextEncoder();

export function mediaURL(raw, base = location.href) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  // Backslashes and embedded control characters can change URL interpretation.
  if (!value || /[\x00-\x1f\x7f\\]/.test(value)) return null;
  try {
    const u = new URL(value, base);
    if (u.username || u.password) return null;
    if (u.protocol === 'https:' ||
        (u.protocol === 'http:' && location.protocol === 'http:' &&
         u.origin === location.origin)) return u.href;
  } catch (_) { /* Invalid URL. */ }
  return null;
}

function checkedText(text) {
  if (typeof text !== 'string') throw new TypeError('Playlist text must be a string');
  if (text.length > LIMIT || encoder.encode(text).byteLength > LIMIT)
    throw new Error('Playlist too large');
  return text.replace(/^\uFEFF/, '');
}

function extinfTitle(line) {
  // IPTV attributes sometimes contain commas inside quoted strings.
  let quoted = false;
  for (let i = 8; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (line[i] === ',' && !quoted) return line.slice(i + 1).trim();
  }
  return '';
}

export function parseM3U(text) {
  const rows = [];
  let title = '';
  for (const raw of checkedText(text).split(/\r\n|\n|\r/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) { title = extinfTitle(line); continue; }
    if (line.startsWith('#')) continue;
    if (rows.length >= MAX_ROWS) throw new Error('Too many playlist entries');
    rows.push({url: line, title: title || line});
    title = '';
  }
  return rows;
}

export function parsePLS(text) {
  const rows = new Map();
  for (const line of checkedText(text).split(/\r\n|\n|\r/)) {
    const m = /^\s*(File|Title)(\d+)\s*=\s*(.*?)\s*$/i.exec(line);
    if (!m) continue;
    const n = Number(m[2]);
    if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ROWS)
      throw new Error('Invalid playlist entry number');
    const row = rows.get(n) || {};
    row[m[1].toLowerCase() === 'file' ? 'url' : 'title'] = m[3];
    rows.set(n, row);
  }
  return [...rows].sort((a, b) => a[0] - b[0])
    .map(([, row]) => row).filter(row => row.url)
    .map(row => ({...row, title: row.title || row.url}));
}

function abortCheck(signal) {
  if (signal.aborted) throw signal.reason || new DOMException('Playlist loading cancelled', 'AbortError');
}

function deadline(parent, ms, message) {
  const ctl = new AbortController();
  const abort = () => ctl.abort(parent.reason || new DOMException('Playlist loading cancelled', 'AbortError'));
  if (parent?.aborted) abort();
  else parent?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(() => ctl.abort(new DOMException(message, 'TimeoutError')), ms);
  return {signal: ctl.signal, close() {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
  }};
}

function charge(budget, bytes) {
  budget.bytes += bytes;
  if (budget.bytes > MAX_TOTAL_BYTES) throw new Error('Combined playlist size exceeds limit');
}

async function boundedText(response, budget, signal) {
  const declared = Number(response.headers?.get('content-length'));
  if (declared > LIMIT || declared > MAX_TOTAL_BYTES - budget.bytes) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Playlist too large');
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    abortCheck(signal);
    checkedText(text);
    charge(budget, encoder.encode(text).byteLength);
    return text;
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  const parts = [];
  let length = 0, complete = false;
  const cancel = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal.addEventListener('abort', cancel, {once: true});
  try {
    for (;;) {
      abortCheck(signal);
      const {done, value} = await reader.read();
      abortCheck(signal);
      if (done) { complete = true; break; }
      length += value.byteLength;
      if (length > LIMIT) throw new Error('Playlist too large');
      charge(budget, value.byteLength);
      parts.push(decoder.decode(value, {stream: true}));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function playlistPath(url) { return /\.(?:m3u8?|pls)$/i.test(new URL(url).pathname); }
function isHLS(text) { return /^\s*#EXT-X-[A-Z0-9-]+(?=[:\s]|$)/im.test(text); }
function isPLS(text, url) {
  return /^\s*\[playlist\]\s*$/im.test(text) || /\.pls$/i.test(new URL(url).pathname);
}
function identity(url) {
  const u = new URL(url);
  u.hash = ''; // Fragments do not identify a separate HTTP resource.
  return u.href;
}

/**
 * Load M3U/M3U8/PLS. Existing {path, base, signal} callers are supported.
 * nested:false restores one-level loading. Duplicate tracks and source order
 * are retained intentionally. Nested HTTP failures reject the load rather
 * than publishing an apparently complete but truncated catalog.
 */
export async function loadM3U({path, base = location.href, signal, nested = true} = {}) {
  const url = mediaURL(path, base);
  if (!url) throw new Error('Unsupported playlist URL');
  const overall = deadline(signal, TOTAL_TIMEOUT_MS, 'Playlist load timeout');
  const budget = {bytes: 0, files: 0, rows: 0};
  const documents = new Map();
  const result = [];

  async function read(url) {
    const key = identity(url);
    if (documents.has(key)) return documents.get(key);
    if (++budget.files > MAX_FILES) throw new Error('Too many nested playlists');
    const request = deadline(overall.signal, TIMEOUT_MS, 'Playlist request timeout');
    try {
      abortCheck(request.signal);
      const response = await fetch(key, {
        credentials: 'omit', signal: request.signal, cache: 'no-cache', redirect: 'follow'
      });
      abortCheck(request.signal);
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error('Playlist HTTP ' + response.status);
      }
      const finalURL = mediaURL(response.url || key, key);
      if (!finalURL) {
        void response.body?.cancel().catch(() => {});
        throw new Error('Unsupported playlist redirect URL');
      }
      const text = await boundedText(response, budget, request.signal);
      abortCheck(request.signal);
      // Reject common HTML error/login responses masquerading as playlists.
      if (/^\s*(?:<!doctype\s+html\b|<html\b|<head\b|<body\b)/i.test(text))
        throw new Error('Expected playlist, received HTML');
      const doc = {url: finalURL, hls: isHLS(text), rows: []};
      if (!doc.hls) doc.rows = isPLS(text, finalURL) ? parsePLS(text) : parseM3U(text);
      documents.set(key, doc);
      documents.set(identity(finalURL), doc);
      return doc;
    } finally { request.close(); }
  }

  function add(row) {
    if (result.length >= MAX_ROWS) throw new Error('Too many playlist entries');
    result.push(row);
  }

  async function expand(url, depth, ancestors, title) {
    abortCheck(overall.signal);
    const key = identity(url);
    if (ancestors.has(key)) return; // A cyclic branch is not a media item.
    if (depth > MAX_DEPTH) throw new Error('Nested playlist depth exceeded');
    const doc = await read(url);
    abortCheck(overall.signal);
    const finalKey = identity(doc.url);
    if (ancestors.has(finalKey)) return;
    if (doc.hls) { add({url: doc.url, title: title || 'HLS stream'}); return; }
    const next = new Set(ancestors).add(key).add(finalKey);
    for (const row of doc.rows) {
      abortCheck(overall.signal);
      if (++budget.rows > MAX_ROWS) throw new Error('Too many combined playlist entries');
      const target = mediaURL(row.url, doc.url);
      if (!target) continue;
      if (nested !== false && playlistPath(target)) {
        await expand(target, depth + 1, next, row.title === row.url ? '' : row.title);
      } else add({url: target, title: row.title});
    }
  }

  try {
    await expand(url, 0, new Set(), '');
    return result;
  } finally { overall.close(); }
}
