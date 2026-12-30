(() => {
    'use strict';
    const allowed = /^[a-f0-9]{64}$/,
        date = /^\d{4}-\d\d-\d\d$/,
        node = (tag, text) => {
            const e = document.createElement(tag);
            if (text !== undefined) e.textContent = text;
            return e;
        };
    const configURL = new URL('config.json', document.currentScript.src);

    function getOrigin(cfg) {
        const u = new URL(cfg.media_origin || cfg.api_origin),
            local = ['localhost', '127.0.0.1', '[::1]'];
        if (cfg.schema !== 1 || u.username || u.password || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || cfg.development === true && u.protocol === 'http:' && local.includes(u.hostname) && local.includes(location.hostname))) throw Error('Invalid publishing origin');
        return u.origin;
    }
    async function get(url, limit = 2000000) {
        const r = await fetch(url, {
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(10000)
        });
        if (!r.ok) throw Error('HTTP ' + r.status);
        const rd = r.body.getReader(),
            dec = new TextDecoder();
        let s = '',
            n = 0;
        try {
            while (true) {
                const x = await rd.read();
                if (x.done) break;
                n += x.value.length;
                if (n > limit) throw Error('Response limit');
                s += dec.decode(x.value, {
                    stream: true
                });
            }
            s += dec.decode();
            return JSON.parse(s);
        } finally {
            await rd.cancel().catch(() => {});
        }
    }

    function recover(el) {
        let b = el.querySelector('[data-recovery]');
        if (b) return;
        b = node('div', 'Server is back Online. ');
        b.dataset.recovery = '1';
        const ok = node('button', 'OK');
        ok.type = 'button';
        ok.onclick = () => b.remove();
        b.append(ok);
        el.prepend(b);
    }

    function link(row, kind) {
        const a = node('a', String(row.title || '').slice(0, 300));
        a.href = '/blog/' + (kind === 'brief' ? 'brief-posts' : 'blog-posts') + '/reader.html?id=' + row.id;
        return a;
    }

    function cacheRead(key) {
        try {
            const x = JSON.parse(localStorage.getItem(key) || 'null');
            return x && x.data ? x : null;
        } catch {
            return null;
        }
    }

    function cacheWrite(key, data) {
        try {
            const raw = JSON.stringify({
                at: new Date().toISOString(),
                data
            });
            if (raw.length < 250000) localStorage.setItem(key, raw);
        } catch {}
    }

    function archive(el, origin) {
        const kind = el.dataset.kind,
            status = el.querySelector('[data-status]'),
            results = el.querySelector('[data-results]'),
            select = el.querySelector('[data-date]');
        let wasOffline = false,
            seq = 0;

        function render(data) {
            const rows = data[kind === 'brief' ? 'reports' : 'posts'];
            if (!Array.isArray(rows) || rows.length > 1100) throw Error('Invalid public index');
            results.replaceChildren();
            for (const row of rows) {
                if (!allowed.test(row.id) || row.status !== 'published') continue;
                const item = node('article'),
                    h = node('h3');
                h.append(link(row, kind));
                item.append(h, node('p', `${row.category||''} ${row.stream||''} · observed ${row.observation_date||''} · published ${row.published_at||''}`), node('p', String(row.summary || '').slice(0, 500)));
                results.append(item);
            }
            return results.children.length;
        }
        async function refresh() {
            const d = select.value,
                token = ++seq;
            if (d && !date.test(d)) return;
            const url = origin + '/media/publishing/' + kind + '/' + (d ? 'days/' + d + '.json' : 'latest.json'),
                key = 'zzx-publications:' + url;
            try {
                const data = await get(url);
                if (token !== seq) return;
                const n = render(data);
                cacheWrite(key, data);
                status.textContent = n + ' approved publications';
                if (wasOffline) recover(el);
                wasOffline = false;
            } catch (e) {
                if (token !== seq) return;
                wasOffline = true;
                const old = cacheRead(key);
                results.replaceChildren();
                if (old) try {
                    render(old.data);
                } catch {}
                status.textContent = 'Server Offline / archive unavailable. ' + (old ? 'Last snapshot ' + old.at : 'No cached index for this date.');
            }
        }
        select.addEventListener('change', refresh);
        el.querySelector('[data-refresh]').onclick = refresh;
        refresh();
        setInterval(() => {
            if (!document.hidden) refresh()
        }, 60000);
    }

    function reader(el, origin) {
        const id = new URLSearchParams(location.search).get('id'),
            out = el.querySelector('#zzx-publication');
        if (!allowed.test(id || '')) {
            out.textContent = 'Invalid publication ID';
            return;
        }
        const base = origin + '/media/publishing/articles/' + id + '/',
            key = 'zzx-publication:' + id;
        let wasOffline = false;

        function render(r) {
            if (r.id !== id || r.status !== 'published' || typeof r.body !== 'string' || r.body.length > 100000) throw Error('Invalid publication');
            out.replaceChildren(node('h1', r.title), node('p', `Observation date: ${r.observation_date} | Published: ${r.published_at} | Generated: ${r.generated_at}`), node('p', `Window: ${r.window_start} — ${r.window_end}`));
            if (/^\/(?:assets\/hero\/[a-zA-Z0-9_.-]+|api\/v1\/blog\/public\/media\/[a-f0-9]{32})$/.test(r.cover) && !r.cover.includes('..')) {
                const img = node('img');
                img.src = origin + r.cover;
                img.alt = 'Article cover';
                out.append(img);
            }
            out.append(node('pre', r.body), node('h2', 'Sources'));
            for (const c of (r.citations || []).slice(0, 500)) {
                const p = node('p');
                try {
                    const u = new URL(c.url);
                    if (u.protocol !== 'https:' || u.username || u.password) throw Error();
                    const a = node('a', c.title);
                    a.href = u.href;
                    a.rel = 'noopener noreferrer';
                    p.append(a);
                } catch {
                    p.textContent = c.title;
                }
                p.append(document.createTextNode(' — ' + c.id));
                out.append(p);
            }
            for (const f of ['article.txt', 'article.md', 'article.pdf', 'article.epub']) {
                const a = node('a', f);
                a.href = base + f;
                out.append(a, document.createTextNode(' '));
            }
        }
        async function refresh() {
            try {
                const r = await get(base + 'article.json');
                render(r);
                cacheWrite(key, r);
                if (wasOffline) recover(el);
                wasOffline = false;
            } catch {
                wasOffline = true;
                out.replaceChildren();
                const old = cacheRead(key);
                if (old) try {
                    render(old.data);
                } catch {}
                const p = node('p', 'Server Offline. ' + (old ? 'Last snapshot ' + old.at : 'Publication unavailable.'));
                p.dataset.status = '1';
                out.prepend(p);
            }
        }
        refresh();
        setInterval(() => {
            if (!document.hidden) refresh()
        }, 60000);
    }
    (async () => {
        try {
            const origin = getOrigin(await get(configURL.href));
            for (const el of document.querySelectorAll('.zzx-publishing')) archive(el, origin);
            for (const el of document.querySelectorAll('[data-zzx-reader]')) reader(el, origin);
        } catch (e) {
            for (const el of document.querySelectorAll('.zzx-publishing')) el.querySelector('[data-status]').textContent = e.message;
            for (const el of document.querySelectorAll('[data-zzx-reader]')) el.textContent = e.message;
        }
    })();
})();
