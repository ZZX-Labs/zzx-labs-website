// /music/modules/m3u.js — robust M3U + PLS + nested playlists.
// Preserves the original public entry points and station/track return contracts.
const PLAYLIST_RE = /\.(m3u8?|pls)(?:[?#]|$)/i;
const MEDIA_RE = /\.(mp3|m4a|flac|ogg|opus|oga|wav|aif|aiff|aac|mp4|m4v|webm|ogv|mov|mkv|avi|mpg|mpeg)(?:[?#]|$)/i;
const MAX_DEPTH = 3,
    MAX_FETCHES = 24,
    MAX_ROWS = 2000,
    MAX_TEXT = 2_000_000;

export function mediaURL(value, base) {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const u = new URL(value, base);
        if (u.username || u.password || !['http:', 'https:'].includes(u.protocol)) return null;
        if (typeof location !== 'undefined' && location.protocol === 'https:' && u.protocol !== 'https:') return null;
        return u.href;
    } catch {
        return null;
    }
}

/* Low-level fetch: bounded and abortable, with the actual redirected base. */
async function fetchText(url, signal) {
    const timeout = AbortSignal.timeout(8000);
    const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const r = await fetch(url, {
        cache: 'default',
        credentials: 'omit',
        signal: sig
    });
    if (!r.ok) throw Error(`Playlist HTTP ${r.status}`);
    const actual = mediaURL(r.url || url, url);
    if (!actual) throw Error('Insecure playlist redirect');
    const length = Number(r.headers.get('Content-Length'));
    if (length > MAX_TEXT) throw Error('Playlist too large');
    const reader = r.body?.getReader();
    let text = '';
    if (reader) {
        const decoder = new TextDecoder();
        let size = 0;
        try {
            while (true) {
                const {
                    value,
                    done
                } = await reader.read();
                if (done) break;
                size += value.byteLength;
                if (size > MAX_TEXT) throw Error('Playlist too large');
                text += decoder.decode(value, {
                    stream: true
                });
            }
            text += decoder.decode();
        } catch (error) {
            await reader.cancel().catch(() => {});
            throw error;
        } finally {
            reader.releaseLock();
        }
    } else text = await r.text();
    if (text.length > MAX_TEXT || /^\s*<(!doctype|html)/i.test(text)) throw Error('Invalid playlist');
    return {
        text,
        url: actual
    };
}

/* M3U parser: retain URI as fallback title, add optional duration. */
export function parseM3U(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const out = [];
    let pendingTitle = null,
        duration = null;
    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.toUpperCase() === '#EXTM3U') continue;
        if (/^#EXTINF:/i.test(line)) {
            const comma = line.indexOf(',');
            pendingTitle = comma >= 0 ? line.slice(comma + 1).trim() : null;
            const seconds = parseFloat(line.slice(8));
            duration = Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
            continue;
        }
        if (!line.startsWith('#')) {
            out.push({
                url: line,
                title: pendingTitle || line,
                duration
            });
            pendingTitle = null;
            duration = null;
            if (out.length >= MAX_ROWS) break;
        }
    }
    return out;
}

/* PLS parser: numeric ordering, BOM, optional LengthN. */
export function parsePLS(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const entries = new Map();
    for (const raw of lines) {
        const m = raw.match(/^\s*(File|Title|Length)(\d+)\s*=\s*(.+?)\s*$/i);
        if (!m) continue;
        const idx = Number(m[2]);
        const row = entries.get(idx) || {};
        row[m[1].toLowerCase()] = m[3].trim();
        entries.set(idx, row);
    }
    return [...entries].sort((a, b) => a[0] - b[0]).filter(([, r]) => r.file).slice(0, MAX_ROWS).map(([, r]) => ({
        url: r.file,
        title: r.title || r.file,
        duration: r.length !== undefined && Number.isFinite(Number(r.length)) && Number(r.length) >= 0 ? Number(r.length) : null
    }));
}

/* The actual containing playlist is the standard relative base. Legacy
 * local music entries such as album/song.mp3 are rooted at audioBase.
 * Explicit ./ and ../ remain relative to the containing playlist. */
function toAbs(u, audioBase, base, isStation, depth) {
    const legacy = audioBase && depth === 0 && !isStation && MEDIA_RE.test(u) && !/^(?:[a-z][a-z\d+.-]*:|\/|\.)/i.test(u);
    return mediaURL(u, legacy ? audioBase : base);
}

function dedupe(arr) {
    return [...new Set(arr.filter(Boolean))];
}

function basename(u) {
    try {
        return decodeURIComponent(new URL(u).pathname.split('/').pop()).replace(/\.[^.]+$/, '') || u;
    } catch {
        return u;
    }
}

async function expandFromM3U({
    entries,
    actual,
    context,
    depth
}) {
    const out = [];
    // Sequential nested expansion preserves ordering and enforces one global budget.
    for (const e of entries) {
        if (context.signal?.aborted) throw context.signal.reason;
        const url = toAbs(e.url, context.audioBase, actual, context.isStation, depth);
        if (!url) continue;
        if (PLAYLIST_RE.test(url)) {
            try {
                out.push(...await expand(url, context, depth + 1));
            } catch (err) {
                if (context.signal?.aborted) throw err;
            }
        } else out.push({
            url,
            title: e.title || basename(url),
            duration: e.duration,
            isStream: false
        });
        if (out.length >= MAX_ROWS) break;
    }
    return out.slice(0, MAX_ROWS);
}
async function expandFromPLS({
    text,
    actual,
    context,
    depth
}) {
    return expandFromM3U({
        entries: parsePLS(text),
        actual,
        context,
        depth
    });
}
async function expand(url, context, depth = 0) {
    if (depth > MAX_DEPTH || context.visited.has(url) || context.budget <= 0) return [];
    context.visited.add(url);
    context.budget--;
    const {
        text,
        url: actual
    } = await fetchText(url, context.signal);
    // HLS manifests are streams, not playlists of individually playable segments.
    if (/^\s*#EXT-X-/m.test(text)) return [{
        url: actual,
        title: context.selectedTitle || basename(actual),
        duration: null,
        hls: true,
        isStream: false
    }];
    if (/^\s*\[playlist\]/i.test(text.replace(/^\uFEFF/, '')) || /\.pls(?:[?#]|$)/i.test(actual))
        return expandFromPLS({
            text,
            actual,
            context,
            depth
        });
    return expandFromM3U({
        entries: parseM3U(text),
        actual,
        context,
        depth
    });
}

/** loadM3U({path, base, audioBase, isStation, selectedTitle, signal}) */
export async function loadM3U({
    path,
    base,
    audioBase,
    isStation = false,
    selectedTitle = '',
    signal
}) {
    // Accept both the historical directory base and the current manifest URL base.
    const origin = typeof location !== 'undefined' ? location.href : undefined;
    let absoluteBase;
    try {
        absoluteBase = new URL(base, origin);
    } catch {
        throw Error('Invalid playlist base');
    }
    if (!absoluteBase.pathname.endsWith('/') && !/\.[^/]+$/.test(absoluteBase.pathname)) absoluteBase.pathname += '/';
    const first = mediaURL(path, absoluteBase.href);
    if (!first) throw Error('Invalid or insecure playlist URL');
    const audio = audioBase ? mediaURL(audioBase, absoluteBase.href) : null;
    const context = {
        audioBase: audio,
        isStation,
        selectedTitle,
        signal,
        visited: new Set(),
        budget: MAX_FETCHES
    };
    const rows = await expand(first, context);
    if (!isStation) return rows;
    const urls = dedupe(rows.map(x => x.url));
    return urls.length ? [{
        title: selectedTitle || rows[0].title || 'Live Station',
        isStream: true,
        urls
    }] : [];
}
