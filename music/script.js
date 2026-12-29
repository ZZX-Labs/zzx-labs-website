// Player activation is tied to the current host-verified music permission.
let accountAllowed = false;
// One canonical MusicPlayer engine for the full page and every HUD view.
import {
    buildShell,
    getRefs,
    setNow,
    renderPlaylist,
    renderRadioList,
    highlightList,
    paintTimes,
    fillSelect,
    setPlayIcon,
    setMuteIcon
} from './modules/ui.js';
import {
    bindRotary,
    paintRotary
} from './modules/hardware.js';
import {
    fmtTime,
    clamp01
} from './modules/utils.js';
import {
    loadM3U,
    mediaURL
} from './modules/m3u.js';
import {
    fetchStreamMeta,
    fetchTrackMeta
} from './modules/metadata.js';
const site = new URL('../', import.meta.url),
    STORE = 'zzx.musicplayer.v2';
const EXTERNAL = 'zzx:external-library',
    AUDIO = /\.(mp3|ogg|oga|wav|flac|m4a|aac|opus)(?:[?#]|$)/i,
    LIST = /\.(m3u8?|pls)(?:[?#]|$)/i;
const safePrefs = () => {
    try {
        return JSON.parse(sessionStorage.getItem(STORE) || '{}') || {};
    } catch {
        return {};
    }
};
const prefs = safePrefs(),
    views = new Map();
const lastChoices = {
    stations: prefs.station || '',
    playlists: prefs.playlist || ''
};
let config, started = false,
    manifest = {
        stations: [],
        playlists: []
    },
    external = [],
    externalLists = [],
    mode = prefs.mode === 'playlists' ? 'playlists' : 'stations',
    selected = '',
    queue = [],
    cursor = -1,
    currentTitle = 'MusicPlayer',
    subtitle = 'Loading library…',
    localStatus = 'Checking',
    remoteStatus = 'Checking',
    meterStatus = 'Idle',
    volume = clamp01(prefs.volume ?? .25),
    muted = prefs.muted === true,
    shuffle = prefs.shuffle === true,
    loop = ['none', 'all', 'one'].includes(prefs.loop) ? prefs.loop : 'none';
let audio = null,
    token = 0,
    selectionAbort, manifestBusy = false,
    metaTimer, metaBusy = false,
    history = [],
    nowPlaying = '',
    listeners = null,
    pending = false,
    lastSave = 0,
    bus, sourceKey = '',
    seekRestore = 0;
let graph = null,
    raf = 0,
    lastMeter = 0;
// Original /music/ station history contract: each station retains up to 250 tracks.
const historyByStation = new Map();

function stationKey() {
    return selected || queue[0]?.title || 'unknown';
}

function restoreStationHistory() {
    const record = historyByStation.get(stationKey());
    history = record?.history.slice() || [];
    nowPlaying = record?.now || '';
    listeners = record?.listeners ?? null;
}

function retainStationHistory() {
    historyByStation.set(stationKey(), {
        history: history.slice(-250),
        now: nowPlaying,
        listeners
    });
}

function isStationPromo(value = '') {
    const t = value.toLowerCase();
    return t.includes('donate to somafm') || t.includes('support somafm') || t.includes('keep commercial-free') || t.includes('commercial free') || t.includes('somafm.com') || t.includes('thanks for listening') || /station id|liner|promo/.test(t);
}
let restoreExternal = typeof prefs.selected === 'string' && (prefs.selected === EXTERNAL || /^https?:\/\//i.test(prefs.selected));

function liveViews() {
    for (const [root] of views)
        if (!root.isConnected) views.delete(root);
    return [...views.values()];
}

function text(el, value) {
    if (el && el.textContent !== String(value)) el.textContent = String(value);
}

function save() {
    if (restoreExternal) return;
    try {
        sessionStorage.setItem(STORE, JSON.stringify({
            mode,
            selected,
            station: lastChoices.stations,
            playlist: lastChoices.playlists,
            track: queue[cursor]?.url || queue[cursor]?.urls?.[0] || '',
            position: audio && !queue[cursor]?.isStream && Number.isFinite(audio.currentTime) ? audio.currentTime : seekRestore,
            volume,
            muted,
            shuffle,
            loop
        }));
    } catch {}
}
// The preset encoder and both native selects share the canonical source state.
function presetRows(R) {
    return Array.from((mode === 'stations' ? R.sel.stations : R.sel.playlists).options).filter(o => !o.disabled);
}

function showPreset(R, rows) {
    const n = Number(R.preset.value),
        row = rows[n];
    const label = row?.textContent || 'No presets available';
    text(R.presetReadout, label);
    text(R.presetIndex, `${String(row?n+1:0).padStart(2,'0')} / ${String(rows.length).padStart(2,'0')}`);
    paintRotary(R.preset, label);
}

function syncPreset(R) {
    const rows = presetRows(R),
        chosen = rows.findIndex(o => o.value === selected);
    R.preset.max = String(Math.max(0, rows.length - 1));
    R.preset.disabled = rows.length < 2;
    if (!R.preset.dataset.adjusting) R.preset.value = String(Math.max(0, chosen));
    showPreset(R, rows);
    if (chosen < 0 && !R.preset.dataset.adjusting && selected) {
        text(R.presetReadout, 'Selected preset unavailable');
        text(R.presetIndex, `-- / ${String(rows.length).padStart(2,'0')}`);
    }
}

function controls() {
    for (const R of liveViews()) {
        setNow(R, currentTitle, subtitle);
        setPlayIcon(R, !!audio && !audio.paused && !pending);
        setMuteIcon(R, {
            muted
        });
        R.switchKnob.setAttribute('aria-pressed', String(mode === 'stations'));
        R.switchKnob.title = mode === 'stations' ? 'Radio active — switch to playlists' : 'Playlists active — switch to radio';
        R.switchKnob.setAttribute('aria-label', R.switchKnob.title);
        text(R.sourceMode, mode === 'stations' ? 'RADIO' : 'PLAYLIST');
        R.radioNow.hidden = mode !== 'stations' || !nowPlaying;
        text(R.radioNow, nowPlaying);
        for (const [key, on] of [
                ['shuffle', shuffle],
                ['loop', loop === 'all'],
                ['loop1', loop === 'one'],
                ['mute', muted]
            ]) {
            R.btn[key].classList.toggle('active', on);
            R.btn[key].setAttribute('aria-pressed', String(on));
        }
        for (const key of ['prev', 'next', 'play', 'stop']) R.btn[key].disabled = !queue.length && !pending;
        R.vol.value = String(volume);
        text(R.volumeReadout, `${Math.round(volume*100)}%${muted?' M':''}`);
        paintRotary(R.vol, `${Math.round(volume*100)} percent${muted?', muted':''}`);
        R.sel.stations.value = mode === 'stations' ? selected : R.sel.stations.value;
        R.sel.playlists.value = mode === 'playlists' ? selected : R.sel.playlists.value;
        R.sel.stations.classList.toggle('is-inactive', mode !== 'stations');
        R.sel.playlists.classList.toggle('is-inactive', mode !== 'playlists');
        R.seek.disabled = !audio || !Number.isFinite(audio.duration) || audio.duration <= 0 || !!queue[cursor]?.isStream;
        text(R.localStatus, `Local catalog: ${localStatus}`);
        text(R.remoteStatus, `External archive: ${remoteStatus}`);
        text(R.meterStatus, `VU: ${meterStatus}`);
        if (audio) paintTimes(R, audio, fmtTime);
        else {
            text(R.timeCur, '00:00');
            text(R.timeDur, '—');
            R.seek.value = 0;
        }
        highlightList(R, cursor, mode === 'stations');
        syncPreset(R);
    }
}

function options() {
    for (const R of liveViews()) {
        const a = R.sel.stations.value,
            b = R.sel.playlists.value;
        fillSelect(R.sel.stations, manifest.stations);
        fillSelect(R.sel.playlists, [...manifest.playlists, ...(external.length ? [{
            name: 'External music archive',
            file: EXTERNAL
        }] : []), ...externalLists]);
        if (mode === 'playlists' && selected && !Array.from(R.sel.playlists.options).some(o => o.value === selected)) {
            const o = new Option('Selected archive (unavailable)', selected);
            o.disabled = true;
            R.sel.playlists.add(o);
        }
        if (a) R.sel.stations.value = a;
        if (b) R.sel.playlists.value = b;
        if (mode === 'stations') R.sel.stations.value = selected;
        else R.sel.playlists.value = selected;
        R.sel.stations.disabled = !R.sel.stations.options.length;
        R.sel.playlists.disabled = !R.sel.playlists.options.length;
        syncPreset(R);
    }
}

function lists() {
    for (const R of liveViews()) {
        if (mode === 'stations' && queue.length) renderRadioList(R, queue[0].title, nowPlaying, history, listeners);
        else renderPlaylist(R, queue, i => void playAt(i));
        highlightList(R, cursor, mode === 'stations');
    }
}

function first(m) {
    return m === 'stations' ? manifest.stations[0]?.file : manifest.playlists[0]?.file || (external.length ? EXTERNAL : externalLists[0]?.file);
}

function available(m, key) {
    return m === 'stations' ? manifest.stations.some(x => x.file === key) : manifest.playlists.some(x => x.file === key) || (key === EXTERNAL && external.length) || externalLists.some(x => x.file === key);
}

function stopMeta() {
    clearInterval(metaTimer);
    metaTimer = null;
}

function halt({
    reset = false
} = {}) {
    token++;
    pending = false;
    selectionAbort?.abort();
    stopMeta();
    if (audio) {
        audio.pause();
        if (reset) {
            try {
                audio.currentTime = 0;
            } catch {}
        }
    }
    meterStatus = graph && audio === graph.audio ? 'Idle' : 'Unavailable';
    controls();
}

function release() {
    if (audio) {
        const old = audio;
        audio = null;
        old.pause();
        old.removeAttribute('src');
        old.load();
    }
    if (graph) {
        try {
            graph.ctx.close();
        } catch {}
        graph = null;
    }
    cancelAnimationFrame(raf);
    raf = 0;
    for (const R of liveViews())
        for (const led of R.root.querySelectorAll('.hled.on')) led.classList.remove('on');
}

function stop() {
    halt({
        reset: true
    });
    release();
    seekRestore = 0;
    subtitle = 'Stopped';
    controls();
    save();
}

function graphFor(a) {
    let ctx;
    try {
        ctx = new(window.AudioContext || window.webkitAudioContext)();
        const source = ctx.createMediaElementSource(a),
            split = ctx.createChannelSplitter(2),
            analysers = [ctx.createAnalyser(), ctx.createAnalyser()];
        source.connect(ctx.destination);
        source.connect(split);
        analysers.forEach((n, i) => {
            n.fftSize = 256;
            split.connect(n, i);
        });
        graph = {
            ctx,
            audio: a,
            analysers,
            buffers: analysers.map(n => new Float32Array(n.fftSize))
        };
        void ctx.resume().catch(() => {});
        return true;
    } catch {
        try {
            ctx?.close();
        } catch {}
        return false;
    }
}

function meterFrame(t) {
    raf = 0;
    if (!graph || audio !== graph.audio || audio.paused || document.hidden) return;
    if (t - lastMeter > 45) {
        lastMeter = t;
        const levels = graph.analysers.map((n, i) => {
            const b = graph.buffers[i];
            n.getFloatTimeDomainData(b);
            const rms = Math.sqrt(b.reduce((s, v) => s + v * v, 0) / b.length);
            return Math.max(0, Math.min(8, Math.ceil((20 * Math.log10(rms || 1e-9) + 60) / 60 * 8)));
        });
        for (const R of liveViews())
            if (R.root.getClientRects().length) R.root.querySelectorAll('.vu-bar').forEach((bar, i) => [...bar.children].forEach((led, j) => led.classList.toggle('on', j < levels[i])));
    }
    raf = requestAnimationFrame(meterFrame);
}

function meterStart() {
    if (graph && !raf && !document.hidden) raf = requestAnimationFrame(meterFrame);
}
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
    } else meterStart();
});

function attach(a, t) {
    for (const ev of ['play', 'pause', 'timeupdate', 'durationchange', 'waiting', 'playing', 'ended', 'error']) a.addEventListener(ev, () => {
        if (a !== audio) return;
        if (ev === 'playing') {
            pending = false;
            subtitle = mode === 'stations' ? 'Radio · LIVE' : 'Playlist · Playing';
            meterStart();
        }
        if (ev === 'waiting' && !a.paused) subtitle = 'Buffering…';
        if (ev === 'pause') {
            cancelAnimationFrame(raf);
            raf = 0;
            for (const R of liveViews())
                for (const el of R.root.querySelectorAll('.hled.on')) el.classList.remove('on');
        }
        if (ev === 'ended' && !pending) {
            if (mode === 'stations') {
                subtitle = 'Stream ended — press Play';
            } else void advance(1, true);
        }
        if (ev === 'error' && !pending) {
            subtitle = 'Playback failed — retry or choose another';
        }
        if (ev === 'timeupdate') {
            for (const R of liveViews()) paintTimes(R, a, fmtTime);
        } else controls();
        if (ev === 'timeupdate' && Date.now() - lastSave > 5000) {
            lastSave = Date.now();
            save();
        }
    });
}
async function tryAudio(url, withMeter, t) {
    if (!accountAllowed) return;
    if (t !== token) return false;
    release();
    const a = new Audio();
    audio = a;
    a.preload = 'none';
    a.volume = volume;
    a.muted = muted;
    if (withMeter) {
        a.crossOrigin = 'anonymous';
        if (!graphFor(a)) {
            a.removeAttribute('crossorigin');
            meterStatus = 'Unavailable';
        } else meterStatus = 'Stereo';
    } else meterStatus = 'Unavailable (source has no analyser access)';
    attach(a, t);
    a.src = url;
    let timer;
    try {
        await Promise.race([a.play(), new Promise((_, rej) => {
            timer = setTimeout(() => rej(Error('Playback timeout')), 9000);
        })]);
        if (t !== token) {
            a.pause();
            return false;
        }
        return true;
    } finally {
        clearTimeout(timer);
    }
}
async function playAt(i) {
    if (!accountAllowed) return;
    if (!queue.length) return;
    if (i !== cursor) seekRestore = 0;
    halt();
    const t = token;
    cursor = (i + queue.length) % queue.length;
    const track = queue[cursor];
    currentTitle = track.title;
    subtitle = 'Connecting…';
    pending = true;
    controls();
    const urls = track.isStream ? track.urls : [track.url];
    let failure;
    for (const url of urls) {
        if (t !== token) return;
        const meter = true;
        for (const withMeter of meter ? [true, false] : [false]) {
            if (t !== token) return;
            try {
                if (!await tryAudio(url, withMeter, t)) return;
                pending = false;
                subtitle = track.isStream ? 'Radio · LIVE' : 'Playlist · Playing';
                if (!track.isStream && seekRestore > 0 && Number.isFinite(audio.duration)) {
                    audio.currentTime = Math.min(seekRestore, Math.max(0, audio.duration - .1));
                }
                seekRestore = 0;
                if (track.isStream) startMeta(track, url, t);
                else if (track.url) {
                    void fetchTrackMeta(track, config.proxy).then(meta => {
                        if (t !== token || !meta) return;
                        const label = [meta.artist, meta.title].filter(Boolean).join(' - ');
                        if (label) {
                            currentTitle = label;
                            controls();
                        }
                    }).catch(() => {});
                }
                controls();
                save();
                return;
            } catch (e) {
                failure = e;
                if (t !== token) return;
                if (e.name === 'NotAllowedError') break;
            }
        }
        if (failure?.name === 'NotAllowedError') break;
    }
    if (t !== token) return;
    release();
    pending = false;
    subtitle = failure?.name === 'NotAllowedError' ? 'Press Play to authorize audio' : 'Source unavailable — retry or choose another';
    controls();
}
async function toggle() {
    if (!accountAllowed) return;
    if (pending) {
        stop();
        return;
    }
    if (!queue.length) return;
    if (!audio || audio.error || audio.ended) {
        return playAt(Math.max(0, cursor));
    }
    if (!audio.paused) {
        audio.pause();
        stopMeta();
        subtitle = 'Paused';
        controls();
        save();
        return;
    }
    try {
        if (graph) await graph.ctx.resume();
        await audio.play();
        subtitle = mode === 'stations' ? 'Radio · LIVE' : 'Playlist · Playing';
        if (mode === 'stations') startMeta(queue[cursor], audio.src, token);
        controls();
    } catch {
        subtitle = 'Press Play to retry';
        controls();
    }
}
async function advance(dir, ended = false) {
    if (!accountAllowed) return;
    if (!queue.length) return;
    seekRestore = 0;
    if (mode === 'stations') {
        const rows = manifest.stations;
        const n = rows.findIndex(x => x.file === selected);
        if (rows.length) return choose('stations', rows[(n + dir + rows.length) % rows.length].file, true);
        return;
    }
    if (ended && loop === 'one') return playAt(cursor);
    let n = cursor + dir;
    if (shuffle && dir > 0 && queue.length > 1) n = (cursor + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length;
    if (n >= queue.length) {
        if (loop === 'all' || !ended) return playAt(0);
        subtitle = 'Playlist finished';
        seekRestore = 0;
        controls();
        return;
    }
    return playAt(n);
}

function startMeta(track, url, t) {
    stopMeta();
    if (!/(^|\.)somafm\.com$/i.test(new URL(url).hostname)) return;
    const poll = async () => {
        if (metaBusy || t !== token) return;
        metaBusy = true;
        try {
            const row = await fetchStreamMeta(url, config.proxy, {
                name: track.title
            });
            if (t !== token || !row || audio?.paused) return;
            listeners = row.listeners;
            const n = row.now;
            if (n && !isStationPromo(n) && n !== nowPlaying) {
                if (nowPlaying && history[history.length - 1] !== nowPlaying) history.push(nowPlaying);
                history = history.slice(-250);
                nowPlaying = n;
                retainStationHistory();
                lists();
                controls();
            } else {
                retainStationHistory();
                for (const R of liveViews()) text(R.list.querySelector('li:first-child .len'), `${listeners.toLocaleString()} • LIVE`);
            }
        } catch {} finally {
            metaBusy = false;
        }
    };
    void poll();
    metaTimer = setInterval(poll, 15000);
}
async function choose(m, key, play = false, restore = false) {
    if (!accountAllowed) return;
    halt();
    release();
    const t = token;
    selectionAbort = new AbortController();
    mode = m;
    selected = key || '';
    if (key) lastChoices[m] = key;
    queue = [];
    cursor = -1;
    nowPlaying = '';
    history = [];
    listeners = null;
    seekRestore = restore ? Math.max(0, Number(prefs.position) || 0) : 0;
    currentTitle = 'MusicPlayer';
    subtitle = key ? 'Loading playlist…' : 'No playlists available';
    lists();
    controls();
    if (!key) return;
    try {
        const name = manifest.stations.find(x => x.file === key)?.name;
        const tracks = key === EXTERNAL ? external.slice() : await loadM3U({
            path: key,
            base: config.manifest,
            audioBase: externalLists.some(x => x.file === key) ? null : config.audioBase,
            isStation: m === 'stations',
            selectedTitle: name,
            signal: selectionAbort.signal
        });
        if (t !== token) return;
        queue = tracks;
        if (m === 'stations') restoreStationHistory();
        cursor = restore ? Math.max(0, queue.findIndex(x => (x.url || x.urls?.[0]) === prefs.track)) : 0;
        if (!queue.length) {
            cursor = -1;
            subtitle = 'Playlist empty or unavailable';
        } else {
            currentTitle = queue[cursor].title;
            subtitle = m === 'stations' ? 'Radio · Ready' : 'Playlist · Ready';
        }
        lists();
        controls();
        save();
        if (play && queue.length) await playAt(cursor);
    } catch (e) {
        if (t !== token) return;
        subtitle = 'Playlist unavailable — ' + e.message;
        controls();
    }
}

function normalizeRows(rows) {
    return Array.isArray(rows) ? rows.filter(x => x && typeof x.file === 'string' && mediaURL(x.file, config.manifest)).map(x => ({
        file: x.file,
        name: String(x.name || x.file)
    })) : [];
}
async function loadManifest() {
    if (!accountAllowed) return;
    if (manifestBusy) return;
    manifestBusy = true;
    try {
        const r = await fetch(config.manifest, {
            cache: 'default',
            credentials: 'omit',
            signal: AbortSignal.timeout(8000)
        });
        if (!r.ok) throw Error('HTTP ' + r.status);
        const j = await r.json();
        manifest = {
            stations: normalizeRows(j.stations),
            playlists: normalizeRows(j.playlists)
        };
        localStatus = 'Online';
        options();
        if (!selected) {
            const m = available(mode, prefs.selected) ? mode : first(mode) ? mode : mode === 'stations' ? 'playlists' : 'stations';
            void choose(m, available(m, prefs.selected) ? prefs.selected : first(m), false, true);
        }
    } catch (e) {
        localStatus = 'Unavailable — ' + e.message;
        if (!selected && first('playlists')) void choose('playlists', available('playlists', prefs.selected) ? prefs.selected : first('playlists'), false, true);
        else if (!selected) subtitle = 'No available library — refresh';
    } finally {
        manifestBusy = false;
        controls();
    }
}

function externalSnapshot(snap) {
    if (!accountAllowed) return;
    const entry = snap?.data?.media;
    if (!entry) return;
    const value = entry.value;
    const online = entry.status === 'online' && value?.online;
    remoteStatus = online ? 'Online' : entry.status === 'loading' ? 'Checking' : entry.error ? 'Unavailable — ' + entry.error : 'Offline';
    const items = online ? (value.items || []) : [];
    const filtered = items.filter(x => x.collection === 'musicplayer' && mediaURL(x.url, site));
    const tracks = filtered.filter(x => AUDIO.test(x.url)).map(x => ({
        title: x.title || x.id || 'Track',
        url: mediaURL(x.url, site)
    }));
    const playlists = filtered.filter(x => LIST.test(x.url)).map(x => ({
        name: x.title || 'External playlist',
        file: mediaURL(x.url, site)
    }));
    const key = JSON.stringify([tracks, playlists]);
    if (key !== sourceKey) {
        sourceKey = key;
        external = tracks;
        externalLists = playlists;
        options();
        if (restoreExternal && available('playlists', prefs.selected) && !audio && !pending) {
            restoreExternal = false;
            void choose('playlists', prefs.selected, false, true);
        } else if (!selected && first('playlists') && !manifestBusy) void choose('playlists', available('playlists', prefs.selected) ? prefs.selected : first('playlists'), false, true); /* Never replace an active queue on refresh. */
    }
    remoteStatus += online ? ` · ${tracks.length} tracks / ${playlists.length} playlists` : '';
    controls();
}
async function connectExternal() {
    if (!accountAllowed) return;
    try {
        if (!window.ZZXWidgetSync) await import('../__partials/widgets/_shared/zzx-widget-sync.js');
        bus = window.ZZXWidgetSync;
        bus.media();
        externalSnapshot(bus.current());
        window.addEventListener('zzx:widgets:tick', e => externalSnapshot(e.detail));
    } catch {
        remoteStatus = 'Unavailable';
        controls();
    }
}

function bind(R) {
    const root = R.root;
    root.addEventListener('click', () => {
        restoreExternal = false;
    }, {
        capture: true
    });
    root.addEventListener('change', () => {
        restoreExternal = false;
    }, {
        capture: true
    });
    R.btn.play.onclick = () => void toggle();
    R.btn.stop.onclick = stop;
    R.btn.prev.onclick = () => void advance(-1);
    R.btn.next.onclick = () => void advance(1);
    R.btn.shuffle.onclick = () => {
        shuffle = !shuffle;
        controls();
        save();
    };
    R.btn.loop.onclick = () => {
        loop = loop === 'all' ? 'none' : 'all';
        controls();
        save();
    };
    R.btn.loop1.onclick = () => {
        loop = loop === 'one' ? 'none' : 'one';
        controls();
        save();
    };
    R.btn.mute.onclick = () => {
        muted = !muted;
        if (audio) audio.muted = muted;
        controls();
        save();
    };
    R.vol.oninput = () => {
        volume = clamp01(+R.vol.value);
        if (audio) audio.volume = volume;
        controls();
        if (!R.vol.dataset.adjusting) save();
    };
    R.vol.onchange = save;
    R.seek.oninput = () => {
        if (audio && Number.isFinite(audio.duration)) {
            audio.currentTime = audio.duration * (+R.seek.value / 1000);
            save();
        }
    };
    R.sel.stations.onchange = () => void choose('stations', R.sel.stations.value);
    R.sel.playlists.onchange = () => void choose('playlists', R.sel.playlists.value);
    R.switchKnob.onclick = () => {
        const m = mode === 'stations' ? 'playlists' : 'stations';
        const key = available(m, lastChoices[m]) ? lastChoices[m] : first(m);
        void choose(m, key);
    };
    bindRotary(R.vol);
    bindRotary(R.preset);
    R.preset.oninput = () => showPreset(R, presetRows(R));
    R.preset.onchange = () => {
        const key = presetRows(R)[Number(R.preset.value)]?.value;
        if (key && key !== selected) void choose(mode, key);
    };
    R.refresh.onclick = async () => {
        await loadManifest();
        bus?.refresh('media');
        if (selected && !audio && !pending && available(mode, selected)) void choose(mode, selected);
    };
    root.addEventListener('keydown', e => {
        if (e.target.closest('button,input,select,textarea,[role=option],a')) return;
        if (e.code === 'Space') {
            e.preventDefault();
            void toggle();
        } else if (e.key === 'ArrowLeft') void advance(-1);
        else if (e.key === 'ArrowRight') void advance(1);
    });
}
export function mountMusicPlayer(root) {
    if (!accountAllowed || !root || views.has(root)) return;
    if (!started) {
        if (!Number.isFinite(prefs.volume) && root.dataset.volume !== undefined) volume = clamp01(Number(root.dataset.volume));
        if (prefs.mode === undefined && root.dataset.startSource === 'playlists') mode = 'playlists';
        if (prefs.shuffle === undefined) shuffle = root.dataset.shuffle === '1';
        if (prefs.muted === undefined) muted = root.dataset.autoplayMuted === '1';
    }
    buildShell(root, volume);
    const R = getRefs(root);
    R.root = root;
    const status = document.createElement('div');
    status.className = 'mp-source-status';
    status.innerHTML = '<span data-local role="status"></span><span data-remote role="status"></span><span data-meter-status></span><button type="button" class="mp-btn" data-refresh>Refresh library</button>';
    root.append(status);
    R.localStatus = status.querySelector('[data-local]');
    R.remoteStatus = status.querySelector('[data-remote]');
    R.meterStatus = status.querySelector('[data-meter-status]');
    R.refresh = status.querySelector('[data-refresh]');
    views.set(root, R);
    bind(R);
    options();
    lists();
    controls();
    if (started) return;
    started = true;
    config = {
        manifest: new URL(root.dataset.manifestUrl || 'static/audio/music/playlists/manifest.json', site).href,
        audioBase: new URL(root.dataset.audioBase || 'static/audio/music/', site).href,
        proxy: root.dataset.corsProxy || ''
    };
    void loadManifest();
    void connectExternal();
    setInterval(() => {
        if (accountAllowed && localStatus !== 'Online') void loadManifest();
    }, 60000);
    window.addEventListener('pagehide', save);
}
const native = document.querySelector('.page-music [data-mp]:not([data-mp-hud]),.zzx-music [data-mp]:not([data-mp-hud])');
export function setAccountAccess(allowed) {
    accountAllowed = allowed === true;
    const section = document.querySelector('[data-authenticated-music]');
    if (section) section.hidden = !accountAllowed;
    if (!accountAllowed) {
        halt();
        release();
        queue = [];
        external = [];
        externalLists = [];
        lists();
        return;
    }
    if (native) mountMusicPlayer(native);
    if (config) void loadManifest();
}
window.addEventListener('zzx:access:changed', event => {
    if (event.detail.page === 'music') setAccountAccess(event.detail.authorized);
});
window.addEventListener('pagehide', () => setAccountAccess(false));
