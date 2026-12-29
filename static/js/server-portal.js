/* ZZX server portal 0.4.1 — authenticated read-only UI for the existing host API. */
((W, D) => {
    'use strict';
    const root = new URL('../../', D.currentScript.src),
        $ = id => D.getElementById(id),
        MAX = 2000000;
    let host = null,
        user = null,
        csrf = null,
        pending = null,
        epoch = 0,
        source = null,
        poll = null,
        heartbeat = null,
        busy = false;
    const requests = new Set(),
        services = {
            video: ['Video', 'Authorized video library and playlists.'],
            music: ['Music', 'Authorized music library and playlists.'],
            'cctv-feed': ['CCTV feeds', 'Cameras explicitly assigned to your account.'],
            voip: ['VoIP', 'Authenticated browser calls and signaling.'],
            email: ['Email', 'Your configured private mailbox.'],
            sftp: ['SFTP', 'Authenticated web transfer vault.'],
            'data-storage': ['Data storage', 'Private files and storage shared with your account.']
        };
    const operations = {
        dashboard: ['System dashboard', 'Operations overview.'],
        admin: ['Admin', 'Account permissions and session administration.'],
        analytics: ['Analytics', 'Consented analytics and authorized reporting.'],
        security: ['Security', 'Security events and incident response.'],
        monitor: ['Monitor', 'Host and network reports.'],
        tracking: ['Tracking', 'Authorized session context.'],
        'control-room': ['Control room', 'Current operational views.'],
        quarantine: ['Quarantine', 'Restricted objects and review status.'],
        mirrors: ['Mirrors', 'Configured mirror jobs.']
    };

    function node(tag, text, attrs = {}) {
        const n = D.createElement(tag);
        if (text !== undefined) n.textContent = String(text);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        return n;
    }

    function permitted(account, cap) {
        return !!account && (Array.isArray(account.roles) && account.roles.includes('admin') || Array.isArray(account.operations) && account.operations.includes(cap));
    }

    function assigned(account, name) {
        return Array.isArray(account?.services?.[name]) && account.services[name].includes('access');
    }

    function message(text) {
        $('server-message').textContent = text;
    }

    function stop() {
        source?.close();
        source = null;
        clearInterval(poll);
        clearInterval(heartbeat);
        poll = null;
        heartbeat = null;
        busy = false;
    }

    function lock(state = 'Locked', text = 'Sign in to view server information.') {
        epoch++;
        stop();
        for (const ac of requests) ac.abort();
        requests.clear();
        user = null;
        csrf = null;
        pending = null;
        $('server-private').hidden = true;
        $('server-proof').hidden = true;
        $('server-auth').hidden = false;
        for (const id of ['server-services', 'server-operations', 'server-hosts']) $(id).replaceChildren();
        for (const id of ['server-passphrase', 'server-signature', 'server-signature-file', 'server-challenge', 'server-sign-command']) $(id).value = '';
        $('server-fingerprint').textContent = '';
        $('server-account').textContent = '';
        $('server-monitor-note').textContent = 'Waiting for a host snapshot.';
        $('server-state').textContent = state;
        $('server-mode').textContent = 'Authentication required';
        $('server-scope').textContent = 'Not verified';
        $('server-updated').textContent = 'Not received';
        message(text);
    }

    function origin(value, development = false) {
        const u = new URL(value),
            local = ['localhost', '127.0.0.1', '[::1]'];
        if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || development === true && u.protocol === 'http:' && local.includes(u.hostname) && local.includes(location.hostname))) throw Error('Use an HTTPS API origin or explicit loopback development.');
        return u.origin;
    }
    async function json(url, options = {}) {
        const ac = new AbortController();
        requests.add(ac);
        const timer = setTimeout(() => ac.abort(), 12000);
        try {
            const r = await fetch(url, {
                credentials: 'include',
                cache: 'no-store',
                redirect: 'error',
                referrerPolicy: 'no-referrer',
                ...options,
                signal: ac.signal
            });
            if (Number(r.headers.get('Content-Length')) > MAX) throw Error('Host response exceeds the size limit.');
            const raw = await r.text();
            if (raw.length > MAX) throw Error('Host response exceeds the size limit.');
            let data;
            try {
                data = JSON.parse(raw);
            } catch (_) {
                throw Error('The private host returned an invalid response.');
            }
            if (!r.ok) {
                const e = Error(data.message || 'Private host HTTP ' + r.status);
                e.status = r.status;
                throw e;
            }
            return data;
        } finally {
            clearTimeout(timer);
            requests.delete(ac);
        }
    }
    async function api(path, method = 'GET', body, activity = false) {
        if (!host || !path.startsWith('/api/v1/') || path.includes('..')) throw Error('Private host is not configured.');
        const ticket = epoch;
        try {
            const v = await json(host + path, {
                method,
                headers: {
                    'X-ZZX-Client': 'portal-v3',
                    ...(activity ? {
                        'X-ZZX-Activity': '1'
                    } : {}),
                    ...(csrf && method !== 'GET' ? {
                        'X-ZZX-CSRF': csrf
                    } : {}),
                    ...(body === undefined ? {} : {
                        'Content-Type': 'application/json'
                    })
                },
                body: body === undefined ? undefined : JSON.stringify(body)
            });
            if (ticket !== epoch) {
                const e = Error('View closed.');
                e.stale = true;
                throw e;
            }
            return v;
        } catch (e) {
            if (ticket !== epoch) e.stale = true;
            else if (e.status === 401 || e.status === 403) lock('Locked', e.status === 403 ? 'Server access is not assigned or has been revoked.' : 'Session expired. Sign in again.');
            throw e;
        }
    }

    function stamp(seconds) {
        return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toLocaleString() : 'Not reported';
    }

    function card(target, title, description, label) {
        const n = node('a', undefined, {
            href: new URL(target + '/', root).href,
            class: 'server-card server-card-primary'
        });
        n.append(node('span', label), node('h3', title), node('p', description));
        return n;
    }

    function links() {
        $('server-services').replaceChildren();
        for (const [name, [title, description]] of Object.entries(services))
            if (assigned(user, name)) $('server-services').append(card(name, title, description, 'Service'));
        $('server-services-empty').hidden = $('server-services').children.length > 0;
        $('server-operations').replaceChildren();
        for (const [name, [title, description]] of Object.entries(operations))
            if (permitted(user, name + '.read')) $('server-operations').append(card(name, title, description, 'Operations'));
    }

    function render(value) {
        if (!user || !value || !Number.isFinite(value.at) || !Array.isArray(value.capabilities) || !value.capabilities.includes('server.read')) {
            lock('Locked', 'The host did not confirm current server access.');
            return false;
        }
        if (!Array.isArray(value.hosts)) throw Error('The host snapshot is missing its report list.');
        const box = $('server-hosts');
        box.replaceChildren();
        for (const h of value.hosts.slice(0, 200)) {
            const item = node('article', undefined, {
                    class: 'server-policy-card'
                }),
                old = h.stale === true || !Number.isFinite(h.at) || h.at + 180 < value.at;
            item.append(node('h3', h.name || 'Unnamed host'), node('p', old ? 'Stale report' : 'Recent report', {
                class: old ? 'server-stale' : 'server-current'
            }), node('p', 'Reported: ' + stamp(h.at)));
            if (Number.isFinite(h.free_disk) && h.free_disk >= 0) item.append(node('p', 'Free disk: ' + (h.free_disk / 1073741824).toFixed(2) + ' GiB'));
            const list = node('ul');
            for (const p of (Array.isArray(h.ports) ? h.ports : []).slice(0, 32))
                if (Number.isInteger(p.port) && p.port > 0 && p.port <= 65535) list.append(node('li', 'TCP ' + p.port + ': ' + (p.state === 'reachable' ? 'reachable' : p.state === 'unreachable' ? 'unreachable' : 'unknown')));
            item.append(list, node('p', 'TCP reachability does not verify service login or application health.'));
            box.append(item);
        }
        $('server-hosts-empty').hidden = value.hosts.length > 0;
        $('server-monitor-note').textContent = 'API maintenance: ' + String(value.maintenance || 'not reported') + (value.hosts.length > 200 ? ' / first 200 reports shown.' : '.');
        $('server-state').textContent = 'Connected';
        $('server-mode').textContent = 'Authenticated / read only';
        $('server-scope').textContent = 'server.read';
        $('server-updated').textContent = stamp(value.at);
        return true;
    }
    async function snapshot(activity = false) {
        const v = await api('/api/v1/operations/snapshot', 'GET', undefined, activity);
        if (render(v)) message('Server access verified. Report timestamps and reachability come from the private host.');
    }

    function live() {
        if (W.EventSource) {
            const ticket = epoch;
            source = new EventSource(host + '/api/v1/operations/stream', {
                withCredentials: true
            });
            source.addEventListener('update', event => {
                if (ticket !== epoch) return;
                try {
                    if (event.data.length > MAX) throw Error('Stream response too large.');
                    if (render(JSON.parse(event.data))) message('Live host snapshots connected.');
                } catch (e) {
                    lock('Disconnected', 'The host stream was invalid. Sign in to reconnect.');
                }
            });
            source.addEventListener('revoked', () => {
                if (ticket === epoch) lock('Locked', 'Host authorization expired or was revoked.');
            });
            source.onerror = () => {
                if (ticket === epoch) {
                    $('server-state').textContent = 'Reconnecting';
                    message('Live connection interrupted. Displayed reports are the last received snapshot.');
                }
            };
        } else poll = setInterval(async () => {
            if (busy || D.hidden) return;
            busy = true;
            try {
                await snapshot();
            } catch (e) {
                if (!e.stale) lock('Disconnected', 'Unable to verify current host access. Sign in to reconnect.');
            } finally {
                busy = false;
            }
        }, 15000);
        heartbeat = setInterval(async () => {
            if (busy || D.hidden) return;
            busy = true;
            try {
                const s = await api('/api/v1/auth/session');
                if (!permitted(s.user, 'server.read')) lock('Locked', 'Server access has been revoked.');
                else csrf = s.csrf;
            } catch (e) {
                if (!e.stale) lock('Disconnected', 'Unable to verify the current session. Sign in to reconnect.');
            } finally {
                busy = false;
            }
        }, 30000);
    }
    async function adopt(session) {
        lock('Verifying', 'Verifying server permissions with the private host.');
        const ticket = epoch;
        csrf = session.csrf;
        if (!permitted(session.user, 'server.read')) throw Error('Server access is not assigned to this account.');
        await api('/api/v1/portals/server');
        if (ticket !== epoch) return;
        user = session.user;
        await snapshot();
        if (ticket !== epoch || !user) return;
        links();
        $('server-account').textContent = user.name + ' / ' + user.username;
        $('server-auth').hidden = true;
        $('server-private').hidden = false;
        live();
    }

    function error(e) {
        if (!e.stale) message(e.message);
    }

    function action(fn) {
        return async event => {
            event.preventDefault();
            try {
                await fn();
            } catch (e) {
                error(e);
            }
        };
    }

    function proof(v) {
        if (!v || typeof v.challenge !== 'string' || typeof v.command !== 'string' || !Number.isFinite(v.expires_at)) throw Error('Invalid host challenge.');
        pending = v;
        $('server-challenge').value = v.challenge;
        $('server-sign-command').value = v.command;
        $('server-fingerprint').textContent = 'Approved fingerprint: ' + v.fingerprint;
        $('server-signature').value = '';
        $('server-proof').hidden = false;
        $('server-state').textContent = 'GPG proof required';
        message('Inspect the challenge and sign it locally. Submit only the detached signature.');
    }
    $('server-login').addEventListener('submit', action(async () => {
        const passphrase = $('server-passphrase').value;
        $('server-passphrase').value = '';
        $('server-login-button').disabled = true;
        try {
            proof(await api('/api/v1/auth/login/start', 'POST', {
                username: $('server-username').value.trim(),
                passphrase,
                portal: 'server'
            }, true));
        } finally {
            $('server-login-button').disabled = !host;
        }
    }));
    $('server-signature-form').addEventListener('submit', action(async () => {
        if (!pending || pending.expires_at <= Date.now() / 1000) throw Error('Start a fresh login challenge.');
        const signature = $('server-signature').value;
        if (signature.length > 65536 || !signature.trim().startsWith('-----BEGIN PGP SIGNATURE-----') || /PRIVATE KEY|SECRET KEY/.test(signature)) {
            $('server-signature').value = '';
            throw Error('Only an armored detached signature belongs here.');
        }
        $('server-verify-button').disabled = true;
        try {
            await adopt(await api('/api/v1/auth/challenge/finish', 'POST', {
                challenge_id: pending.challenge_id,
                signature
            }, true));
        } finally {
            $('server-verify-button').disabled = false;
        }
    }));
    $('server-signature-file').addEventListener('change', action(async () => {
        const f = $('server-signature-file').files[0];
        if (!f) return;
        if (f.size > 65536) throw Error('Signature file is too large.');
        const ticket = epoch,
            text = await f.text();
        if (ticket !== epoch) return;
        if (!text.trim().startsWith('-----BEGIN PGP SIGNATURE-----') || /PRIVATE KEY|SECRET KEY/.test(text)) throw Error('Choose an armored detached signature.');
        $('server-signature').value = text;
    }));
    $('server-download-challenge').addEventListener('click', () => {
        if (!pending) return;
        const url = URL.createObjectURL(new Blob([pending.challenge], {
                type: 'application/octet-stream'
            })),
            a = node('a', '', {
                href: url,
                download: 'zzx-challenge.txt'
            });
        D.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    $('server-refresh').addEventListener('click', action(() => snapshot(true)));
    $('server-logout').addEventListener('click', action(async () => {
        try {
            await api('/api/v1/auth/logout', 'POST', {}, true);
            lock('Locked', 'Signed out. The host session was revoked.');
        } catch (e) {
            lock('Locked', 'View cleared; the host did not confirm session revocation.');
        }
    }));
    W.addEventListener('pagehide', () => lock());
    W.addEventListener('pageshow', event => {
        if (event.persisted) connect();
    });
    setInterval(() => {
        if (pending && pending.expires_at <= Date.now() / 1000) {
            pending = null;
            $('server-proof').hidden = true;
            $('server-challenge').value = '';
            $('server-signature').value = '';
            message('Challenge expired. Start a fresh login.');
        }
    }, 1000);
    async function connect() {
        host = null;
        $('server-login-button').disabled = true;
        lock('Loading', 'Loading private-host configuration.');
        const ticket = epoch;
        try {
            const cfg = await json(new URL('static/zzx-access.json', root).href, {
                credentials: 'omit'
            });
            if (ticket !== epoch) return;
            if (cfg.schema !== 3 || !cfg.api_origin) throw Error('Configure static/zzx-access.json with your private API origin.');
            host = origin(cfg.api_origin, cfg.development);
            $('server-login-button').disabled = false;
            try {
                await adopt(await api('/api/v1/auth/session'));
            } catch (e) {
                if (e.stale) return;
                if (e.status === 401) message('Sign in with your account passphrase and approved GPG key.');
                else {
                    lock('Locked', e.message);
                }
            }
        } catch (e) {
            if (ticket === epoch) {
                host = null;
                $('server-login-button').disabled = true;
                lock('Not configured', e.message);
            }
        }
    }
    W.ZZXServerPortal = Object.freeze({
        lock: () => lock(),
        hasCapability: permitted,
        hasServiceAccess: assigned,
        configurationOrigin: origin
    });
    connect();
})(window, document);
