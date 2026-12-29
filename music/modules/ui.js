// /music/modules/ui.js — build shell + list rendering + helpers
import {
    $,
    $$
} from './utils.js';

// Monochrome SVG transport glyphs: independent of platform emoji fonts.
const icons = {
    prev: '<path d="M5 5v14M19 5l-12 7 12 7z"/>',
    play: '<path d="M8 4l13 8-13 8z"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
    next: '<path d="M19 5v14M5 5l12 7-12 7z"/>',
    shuffle: '<path d="M3 6h3l12 12h3m-4-4 4 4-4 4M3 18h3l4-4m4-4 4-4h3m-4-4 4 4-4 4"/>',
    loop: '<path d="M4 10V7h15m-4-4 4 4-4 4M20 14v3H5m4-4-4 4 4 4"/>',
    loop1: '<path d="M4 10V7h15m-4-4 4 4-4 4M20 14v3H5m4-4-4 4 4 4M12 10v5"/>',
    volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 010 6m3-9a8 8 0 010 12"/>',
    mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>'
};

function icon(name) {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${icons[name]}</svg>`;
}

function button(name, label, glyph = name) {
    return `<button class="mp-btn" type="button" data-act="${name}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`;
}

function dial(kind, label, min, max, step, value) {
    return `<div class="mp-dial" data-dial="${kind}"><span class="mp-dial-face" aria-hidden="true"><i></i></span><input class="mp-${kind}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}"></div>`;
}
export function buildShell(root, initialVolume) {
    root.innerHTML = `
    <div class="mp-brand"><span class="mp-brand-name">MusicPlayer</span><span class="mp-brand-model">ZZX / AUDIO</span></div>
    <div class="mp-top">
      <div class="mp-now">
        <div class="mp-oled-label"><span>NOW PLAYING</span><span data-source-mode>RADIO</span></div>
        <div class="mp-title mono" data-title>—</div>
        <div class="mp-sub small" data-sub>—</div>
        <div class="mp-radio-now" data-radio-now hidden></div>
      </div>
      <div class="mp-controls" role="toolbar" aria-label="Playback controls">
        ${button('prev','Previous')}${button('play','Play')}${button('stop','Stop')}${button('next','Next')}
        ${button('shuffle','Shuffle')}${button('loop','Repeat all')}${button('loop1','Repeat one')}${button('mute','Mute','volume')}
      </div>
    </div>
    <div class="mp-middle">
      <div class="mp-time mono"><span data-cur>00:00</span> / <span data-dur>—</span></div>
      <input type="range" class="mp-seek" min="0" max="1000" value="0" step="1" aria-label="Seek">
    </div>
    <div class="mp-meter" aria-label="Stereo level meters and volume">
      <div class="vu-rows">
        <div class="mp-oled-label"><span>STEREO LEVEL</span><span>−60 / 0 dBFS</span></div>
        <div class="vu-row"><div class="vu-ch">L</div><div class="vu-bar">${hbar('L')}</div></div>
        <div class="vu-row"><div class="vu-ch">R</div><div class="vu-bar">${hbar('R')}</div></div>
        <div class="mp-vu-scale" aria-hidden="true"><span>−60</span><span>−30</span><span>−12</span><span>0</span></div>
      </div>
      <div class="mp-vol"><span class="mp-hw-label">VOLUME</span>${dial('volume','Volume',0,1,.01,initialVolume)}<output class="mp-readout" data-vol-readout>25%</output></div>
    </div>
    <div class="mp-tuner">
      <div class="mp-source-control"><span class="mp-hw-label">SOURCE</span>
        <div class="mp-switch" role="group" aria-label="Source selection">
          <button type="button" class="mp-switch-knob" data-src-toggle aria-pressed="true" aria-label="Radio active; switch to playlists"><span>RADIO</span><span>PLAYLIST</span></button>
        </div>
      </div>
      <div class="mp-preset-control"><span class="mp-hw-label">PRESET / TUNE</span>${dial('preset','Station or playlist preset',0,0,1,0)}</div>
      <div class="mp-preset-oled"><div class="mp-oled-label">SELECTED PRESET</div><output data-preset-readout>—</output><div class="mp-preset-index" data-preset-index>00 / 00</div></div>
    </div>
    <div class="mp-bottom">
      <div class="mp-left">
        <label class="small">Radio Stations (.m3u)</label>
        <select aria-label="Radio Stations" class="mp-pl mp-pl-stations"></select>
        <label class="small">Playlists (.m3u)</label>
        <select aria-label="Playlists" class="mp-pl mp-pl-music"></select>
      </div>
      <div class="mp-right">
        <label class="small">Tracks</label>
        <ul class="mp-list" role="listbox" aria-label="Tracks"></ul>
      </div>
    </div>
  `;
    return getRefs(root);
}

function hbar(side) {
    const spans = [];
    for (let i = 0; i < 6; i++) spans.push(`<span class="hled g" data-hled-${side}${i}></span>`);
    spans.push(`<span class="hled y" data-hled-${side}6></span>`);
    spans.push(`<span class="hled r" data-hled-${side}7></span>`);
    return spans.join('');
}

/* -------- refs -------- */
export function getRefs(root) {
    return {
        root,
        titleEl: $('[data-title]', root),
        subEl: $('[data-sub]', root),
        timeCur: $('[data-cur]', root),
        timeDur: $('[data-dur]', root),
        seek: $('.mp-seek', root),
        vol: $('.mp-volume', root),
        preset: $('.mp-preset', root),
        presetReadout: $('[data-preset-readout]', root),
        presetIndex: $('[data-preset-index]', root),
        volumeReadout: $('[data-vol-readout]', root),
        sourceMode: $('[data-source-mode]', root),
        radioNow: $('[data-radio-now]', root),
        list: $('.mp-list', root),
        btn: {
            prev: $('[data-act="prev"]', root),
            play: $('[data-act="play"]', root),
            stop: $('[data-act="stop"]', root),
            next: $('[data-act="next"]', root),
            shuffle: $('[data-act="shuffle"]', root),
            loop: $('[data-act="loop"]', root),
            loop1: $('[data-act="loop1"]', root),
            mute: $('[data-act="mute"]', root),
        },
        sel: {
            stations: $('.mp-pl-stations', root),
            playlists: $('.mp-pl-music', root),
        },
        switchKnob: $('[data-src-toggle]', root),
    };
}

/* -------- top display -------- */
export function setNow(refs, t, s = '—') {
    if (refs.titleEl && refs.titleEl.textContent !== (t || '—')) refs.titleEl.textContent = t || '—';
    if (refs.subEl && refs.subEl.textContent !== (s || '—')) refs.subEl.textContent = s || '—';
}

/* -------- playlists list -------- */
export function renderPlaylistList(refs, tracks, onPick) {
    if (!refs.list) return;
    refs.list.innerHTML = '';
    tracks.forEach((t, i) => {
        const li = document.createElement('li');
        const left = document.createElement('div');
        left.className = 't';
        left.textContent = `${String(i+1).padStart(2,'0')} — ${t.title || `Track ${i+1}`}`;
        left.title = t.title || '';
        const right = document.createElement('div');
        right.className = 'len mono';
        right.textContent = Number.isFinite(t.duration) ? `${Math.floor(t.duration/60)}:${String(Math.floor(t.duration%60)).padStart(2,'0')}` : '';
        li.setAttribute('role', 'option');
        li.tabIndex = 0;
        li.setAttribute('aria-selected', 'false');
        li.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPick(i);
            }
        });
        li.appendChild(left);
        li.appendChild(right);
        li.addEventListener('click', () => onPick(i));
        refs.list.appendChild(li);
    });
}

/* alias expected by player.js */
export function renderPlaylist(refs, tracks, onPick) {
    return renderPlaylistList(refs, tracks, onPick);
}

/* -------- radio list + live -------- */
function liveText(n) {
    const num = Number.isFinite(n) ? n : Number.parseInt(String(n ?? ''), 10);
    return Number.isFinite(num) ? `${num.toLocaleString?.() ?? num} • LIVE` : 'LIVE';
}

/**
 * stationTitle   -> station name
 * nowTitle       -> lastPlaying text
 * history[]      -> previous now-playing strings (oldest → newest)
 * listeners      -> number for “123 • LIVE” (optional)
 */
export function renderRadioList(refs, stationTitle, nowTitle, history = [], listeners) {
    if (!refs.list) return;
    refs.list.innerHTML = '';

    // Row 0: station + listeners
    const liStation = document.createElement('li');
    const Ls = document.createElement('div');
    Ls.className = 't';
    Ls.textContent = stationTitle || 'Live Station';
    const Rs = document.createElement('div');
    Rs.className = 'len mono';
    Rs.textContent = liveText(listeners);
    liStation.appendChild(Ls);
    liStation.appendChild(Rs);
    refs.list.appendChild(liStation);

    // Row 1: now playing
    const liNow = document.createElement('li');
    liNow.setAttribute('data-now', '1');
    const Ln = document.createElement('div');
    Ln.className = 't';
    Ln.textContent = nowTitle || '—';
    const Rn = document.createElement('div');
    Rn.className = 'len mono';
    Rn.textContent = '';
    liNow.appendChild(Ln);
    liNow.appendChild(Rn);
    refs.list.appendChild(liNow);

    // History (newest last)
    for (let i = history.length - 1; i >= 0; i--) {
        const hli = document.createElement('li');
        const hl = document.createElement('div');
        hl.className = 't';
        const hr = document.createElement('div');
        hr.className = 'len mono';
        hl.textContent = history[i];
        hr.textContent = '';
        hli.appendChild(hl);
        hli.appendChild(hr);
        refs.list.appendChild(hli);
    }
}

export function updateRadioNow(refs, nowText) {
    const el = refs.list?.querySelector('li[data-now="1"] .t');
    if (el) el.textContent = nowText || '—';
}

export function updateRadioListeners(refs, listeners) {
    const el = refs.list?.querySelector('li:first-child .len');
    if (el) el.textContent = liveText(listeners);
}

/* -------- misc UI helpers -------- */
export function highlightList(refs, cursor, usingStations) {
    if (!refs.list) return;
    const active = cursor >= 0 ? refs.list.children[cursor + (usingStations ? 1 : 0)] : null;
    for (const li of refs.list.children) {
        const on = li === active;
        li.classList.toggle('active', on);
        if (li.hasAttribute('aria-selected') && li.getAttribute('aria-selected') !== String(on)) li.setAttribute('aria-selected', String(on));
    }
}

function paintIcon(btn, glyph, label) {
    if (!btn) return;
    if (btn.dataset.glyph !== glyph) {
        btn.innerHTML = icon(glyph);
        btn.dataset.glyph = glyph;
    }
    btn.setAttribute('aria-label', label);
    btn.title = label;
}
export function setMuteIcon(refs, audio) {
    paintIcon(refs.btn?.mute, audio?.muted ? 'mute' : 'volume', audio?.muted ? 'Unmute' : 'Mute');
}
export function setPlayIcon(refs, on) {
    paintIcon(refs.btn?.play, on ? 'pause' : 'play', on ? 'Pause' : 'Play');
}

export function paintTimes(refs, audio, fmtTime) {
    const t = (el, txt) => {
        if (el && el.textContent !== txt) el.textContent = txt;
    };
    t(refs.timeCur, fmtTime(audio.currentTime));
    t(refs.timeDur, isFinite(audio.duration) ? fmtTime(audio.duration) : '—');
    if (refs.seek && isFinite(audio.duration) && audio.duration > 0) {
        refs.seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
    }
}

export function fillSelect(selEl, arr) {
    if (!selEl) return;
    selEl.innerHTML = '';
    arr.forEach((it, i) => {
        const o = document.createElement('option');
        o.value = it.file;
        o.textContent = it.name || `Item ${i+1}`;
        selEl.appendChild(o);
    });
}
