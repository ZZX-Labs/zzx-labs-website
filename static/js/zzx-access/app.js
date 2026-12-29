(function(W, D) {
    'use strict';
    const mount = D.querySelector('[data-zzx-access]');
    if (!mount) return;
    const $ = id => mount.querySelector('[data-access-id="' + id + '"]'),
        page = mount.dataset.page,
        root = new URL('../../../', D.currentScript.src),
        services = ['video', 'music', 'cctv-feed', 'voip', 'email', 'sftp', 'data-storage'],
        caps = ["brief.read", "brief.write", "brief.publish", "blog.read", "blog.write", "blog.publish", "blog.media", "admin.read", "analytics.read", "security.read", "dashboard.read", "server.read", "tracking.read", "monitor.read", "control-room.read", "quarantine.read", "quarantine.manage", "mirrors.read", "mirrors.manage", "incidents.manage"];
    let pageAllowed = false;
    let host = null,
        user = null,
        csrf = null,
        pending = null,
        epoch = 0,
        source = null,
        timers = [],
        peer = null,
        mic = null,
        call = null,
        seen = 0,
        ice = [],
        offset = 0;
    const node = (tag, text, attrs = {}) => {
        const n = D.createElement(tag);
        if (text !== undefined) n.textContent = String(text);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        return n;
    };
    const status = text => {
            $('status').textContent = text;
        },
        has = cap => user && (user.roles.includes('admin') || user.operations.includes(cap)),
        rights = (name = page) => user?.services?.[name] || [];

    function stop() {
        source?.close();
        source = null;
        timers.forEach(clearInterval);
        timers = [];
        peer?.close();
        peer = null;
        mic?.getTracks().forEach(t => t.stop());
        mic = null;
        call = null;
        seen = 0;
        ice = [];
        $('content').querySelectorAll('audio,video,img').forEach(n => {
            n.pause?.();
            n.removeAttribute('src');
            n.srcObject = null;
            n.load?.();
        });
    }

    function clear() {
        epoch++;
        stop();
        user = null;
        pageAllowed = false;
        W.dispatchEvent(new CustomEvent('zzx:access:changed', {
            detail: {
                page,
                authorized: false
            }
        }));
        for (const form of D.querySelectorAll('[data-account-settings]')) {
            form.reset();
            form.querySelector('button[type="submit"]').disabled = true;
        }
        csrf = null;
        pending = null;
        offset = 0;
        $('private').hidden = true;
        $('proof-panel').hidden = true;
        $('auth').hidden = false;
        $('content').replaceChildren();
        $('nav').replaceChildren();
        $('who').textContent = '';
        for (const id of ['passphrase', 'signature', 'signature-file', 'challenge', 'command']) $(id).value = '';
    }
    async function json(url, opts = {}) {
        const ac = new AbortController(),
            timer = setTimeout(() => ac.abort(), 25000);
        try {
            const response = await fetch(url, {
                credentials: 'include',
                cache: 'no-store',
                redirect: 'error',
                referrerPolicy: 'no-referrer',
                signal: ac.signal,
                ...opts
            });
            if (Number(response.headers.get('Content-Length')) > 4000000) throw Error('Response too large');
            const raw = await response.text();
            if (raw.length > 4000000) throw Error('Response too large');
            let value;
            try {
                value = JSON.parse(raw);
            } catch (_) {
                throw Error('Private host returned non-JSON data');
            }
            if (!response.ok) {
                const e = Error(value.message || 'Request failed');
                e.status = response.status;
                e.code = value.error;
                throw e;
            }
            return value;
        } finally {
            clearTimeout(timer);
        }
    }
    async function api(path, method = 'GET', body, activity = true) {
        if (!host || !path.startsWith('/api/v1/') || path.includes('..') || path.includes('\\')) throw Error('Invalid API request');
        const own = epoch;
        try {
            const v = await json(host + path, {
                method,
                headers: {
                    'X-ZZX-Client': 'portal-v3',
                    ...(activity ? {
                        'X-ZZX-Activity': '1'
                    } : {}),
                    ...(csrf ? {
                        'X-ZZX-CSRF': csrf
                    } : {}),
                    ...(body === undefined ? {} : {
                        'Content-Type': 'application/json'
                    })
                },
                body: body === undefined ? undefined : JSON.stringify(body)
            });
            if (own !== epoch) {
                const e = Error('Superseded request');
                e.stale = true;
                throw e;
            }
            return v;
        } catch (e) {
            if (e.status === 401 && !path.startsWith('/api/v1/auth/login') && !path.startsWith('/api/v1/auth/challenge')) clear();
            throw e;
        }
    }

    function fail(e) {
        if (!e.stale) status(e.message + (e.code === 'stepup_required' ? ' Use Renew GPG proof.' : ''));
    }

    function action(fn) {
        return async e => {
            e?.preventDefault();
            try {
                await fn(e);
            } catch (ex) {
                fail(ex);
            }
        };
    }

    function button(text, fn) {
        const n = node('button', text, {
            type: 'button'
        });
        n.addEventListener('click', action(fn));
        return n;
    }

    function card(title) {
        const n = node('section', undefined, {
            class: 'card'
        });
        n.append(node('h2', title));
        $('content').append(n);
        return n;
    }

    function input(parent, label, type = 'text') {
        const l = node('label', label),
            n = node(type === 'textarea' ? 'textarea' : 'input');
        if (type !== 'textarea') n.type = type;
        l.append(n);
        parent.append(l);
        return n;
    }

    function proof(v) {
        pending = v;
        $('challenge').value = v.challenge;
        $('command').value = v.command;
        $('fingerprint').textContent = v.fingerprint;
        $('signature').value = '';
        $('proof-panel').hidden = false;
        $('proof-panel').scrollIntoView({
            block: 'nearest'
        });
        status('Inspect and download the exact challenge. Sign it locally; upload only its detached signature.');
    }

    function nav() {
        const rolePages = {
                users: 'user',
                staff: 'staff',
                partners: 'partner',
                consultants: 'consultant'
            },
            names = ['portal', ...services.filter(n => rights(n).includes('access')), ...Object.keys(rolePages).filter(n => user.roles.includes(rolePages[n])), 'api', ...['admin', 'analytics', 'security', 'dashboard', 'server', 'tracking', 'monitor', 'control-room', 'quarantine'].filter(n => has(n + '.read')), ...(has('mirrors.read') ? ['mirrors', 'local-mirrors', 'cloud-mirrors', 'global-mirrors'] : [])];
        $('nav').replaceChildren();
        for (const name of [...new Set(names)]) $('nav').append(node('a', name.replaceAll('-', ' '), {
            href: new URL(name + '/', root).href
        }));
        if (has('blog.read')) $('nav').append(node('a', 'Blog editor', {
            href: new URL('blog/editor/', root).href
        }));
    }
    async function adopt(v) {
        stop();
        epoch++;
        user = v.user;
        csrf = v.csrf;
        pending = null;
        $('proof-panel').hidden = true;
        $('signature').value = '';
        $('auth').hidden = true;
        $('private').hidden = true;
        pageAllowed = false;
        try {
            await api('/api/v1/portals/' + page);
            pageAllowed = true;
        } catch (error) {
            if (error.status !== 403) {
                clear();
                throw error;
            }
        }
        $('private').hidden = false;
        $('who').textContent = user.name + ' / ' + user.username;
        nav();
        if (!pageAllowed) {
            await render();
            status('Signed in, but this account is not assigned to this portal. Choose an assigned area or sign out.');
            return;
        }
        W.dispatchEvent(new CustomEvent('zzx:access:changed', {
            detail: {
                page,
                authorized: true
            }
        }));
        if (page === 'music') {
            const own = epoch;
            const engine = await import(new URL('music/script.js', root).href);
            engine.setAccountAccess(own === epoch && !!user);
        }
        for (const form of D.querySelectorAll('[data-account-settings]')) {
            for (const field of ['username', 'name', 'email', 'fingerprint']) form.elements[field].value = user[field] || '';
            form.querySelector('button[type="submit"]').disabled = false;
        }
        $('private').hidden = false;
        $('who').textContent = user.name + ' / ' + user.username;
        nav();
        await render();
        status('Authenticated. Access was verified by the private host.');
    }
    async function render() {
        stop();
        $('content').replaceChildren();
        if (!pageAllowed) {
            $('content').append(node('p', 'This account has no access to this portal. Your assigned areas and sign-out control remain available above.'));
            return;
        }
        if (services.includes(page)) {
            const v = await api('/api/v1/services/' + page);
            card('Account access').append(node('p', 'Rights: ' + v.rights.join(', ')));
            if (['video', 'music', 'sftp', 'data-storage'].includes(page)) await files();
            if (page === 'cctv-feed') await feeds();
            if (page === 'email') await mail();
            if (page === 'voip') await voice();
        } else if (page === 'admin') await admin();
        else if (page === 'api') card('Implemented API').append(node('pre', JSON.stringify(await api('/api/v1/endpoints'), null, 2)));
        else if (['portal', 'users', 'staff', 'partners', 'consultants'].includes(page)) await account();
        else await operations();
    }
    async function account() {
        card('Assigned areas').append(node('p', 'Choose an authorized area above. Service grants and file/feed sharing are separate.'), node('p', 'Approved key: ' + user.fingerprint));
        const sessions = await api('/api/v1/account/sessions'),
            h = card('Your sessions');
        for (const s of sessions.sessions) {
            const row = node('div', undefined, {
                class: 'row'
            });
            row.append(node('p', s.portal + ' / expires ' + new Date(s.expires * 1000).toLocaleString()), button('Revoke', async () => {
                await api('/api/v1/account/sessions/' + s.id + '/revoke', 'POST', {});
                if (s.id === sessions.current) {
                    clear();
                    status('Session revoked.');
                } else await render();
            }));
            h.append(row);
        }
        const p = card('Profile'),
            name = input(p, 'Display name'),
            email = input(p, 'Contact email', 'email');
        name.value = user.name;
        email.value = user.email;
        p.append(button('Save profile', async () => {
            user = await api('/api/v1/account', 'PATCH', {
                name: name.value,
                email: email.value
            });
            status('Profile updated.');
        }));
        const pass = card('Change account passphrase'),
            old = input(pass, 'Current passphrase', 'password'),
            next = input(pass, 'New passphrase', 'password'),
            repeat = input(pass, 'Repeat new passphrase', 'password');
        pass.append(button('Change and revoke all sessions', async () => {
            const current = old.value,
                replacement = next.value,
                again = repeat.value;
            old.value = '';
            next.value = '';
            repeat.value = '';
            if (replacement !== again) throw Error('Passphrases differ');
            if (W.confirm('Change passphrase and sign out all sessions?')) {
                await api('/api/v1/account/passphrase', 'POST', {
                    current,
                    replacement
                });
                clear();
                status('Passphrase changed. Sign in again.');
            }
        }));
        const privacy = card('Optional visit analytics');
        privacy.append(node('p', 'First-party visits require consent. GPC/DNT forces opt-out; essential security auditing is separate.'));
        for (const [choice, label] of [
                [true, 'Allow optional visit'],
                [false, 'Disable and clear visitor history']
            ]) privacy.append(button(label, async () => {
            const consent = choice && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== '1';
            const v = await api('/api/v1/analytics/visit', 'POST', {
                consent,
                path: location.pathname
            });
            status(v.consent ? 'Optional visit recorded.' : 'Linked optional history cleared.');
        }));
    }
    async function files() {
        const canRead = rights().includes('read');
        if (!canRead) card('Files').append(node('p', 'Read access is not assigned. Uploads remain available when write permission is assigned.'));
        const v = canRead ? await api('/api/v1/services/' + page + '/items?limit=200&offset=' + offset) : {
                items: [],
                total: 0
            },
            h = card(page === 'music' ? 'Music library' : page === 'video' ? 'Video library' : 'Private files'),
            selected = new Set();
        let player = null,
            queue = [],
            at = 0;
        h.append(node('p', v.total + ' authorized files / offset ' + offset));
        if (offset) h.append(button('Previous 200', async () => {
            offset = Math.max(0, offset - 200);
            await render();
        }));
        if (offset + v.items.length < v.total) h.append(button('Next 200', async () => {
            offset += 200;
            await render();
        }));
        const play = () => {
            if (player && queue[at]) {
                player.src = host + '/api/v1/items/' + queue[at] + '/content';
                player.play().catch(fail);
            }
        };
        if (canRead && ['video', 'music'].includes(page)) {
            player = node(page === 'music' ? 'audio' : 'video', undefined, {
                controls: 'controls',
                preload: 'metadata'
            });
            player.crossOrigin = 'use-credentials';
            player.addEventListener('ended', () => {
                at++;
                play();
            });
            h.append(player, button('Previous track', () => {
                at = Math.max(0, at - 1);
                play();
            }), button('Next track', () => {
                at++;
                play();
            }));
        }
        for (const item of v.items) {
            const row = node('div', undefined, {
                class: 'row'
            });
            row.append(node('h3', item.name), node('p', item.size + ' bytes / ' + item.tags.join(', ') + ' / SHA-256 ' + item.sha256));
            if (player) {
                const l = node('label', 'Include in playlist', {
                        class: 'check'
                    }),
                    c = node('input', undefined, {
                        type: 'checkbox'
                    });
                c.addEventListener('change', () => c.checked ? selected.add(item.id) : selected.delete(item.id));
                l.append(c);
                row.append(l, button('Play', () => {
                    queue = [item.id];
                    at = 0;
                    play();
                }));
            }
            row.append(node('a', item.opaque_gpg ? 'Download GPG file' : 'Download', {
                href: host + '/api/v1/items/' + item.id + '/content',
                target: '_blank',
                rel: 'noopener noreferrer',
                referrerpolicy: 'no-referrer'
            }));
            if (item.owner === user.id && rights().includes('manage')) row.append(button('Edit sharing', async () => {
                const people = await api('/api/v1/services/' + page + '/recipients'),
                    box = node('div'),
                    checks = [];
                for (const u of people.users) {
                    const l = node('label', u.name, {
                            class: 'check'
                        }),
                        c = node('input', undefined, {
                            type: 'checkbox'
                        });
                    c.checked = item.users.includes(u.id);
                    l.append(c);
                    box.append(l);
                    checks.push([u.id, c]);
                }
                box.append(button('Save sharing', async () => {
                    await api('/api/v1/items/' + item.id + '/sharing', 'PATCH', {
                        users: checks.filter(v => v[1].checked).map(v => v[0])
                    });
                    box.remove();
                    status('Sharing updated.');
                }));
                row.append(box);
            }));
            h.append(row);
        }
        if (!v.items.length) h.append(node('p', 'No files assigned to this account.'));
        if (player) {
            const p = card('Your playlists'),
                name = input(p, 'Playlist name');
            p.append(button('Save selected items', async () => {
                await api('/api/v1/playlists/' + page, 'POST', {
                    name: name.value,
                    items: [...selected]
                });
                await render();
            }));
            const lists = await api('/api/v1/playlists/' + page);
            for (const list of lists.playlists) {
                const row = node('div', undefined, {
                    class: 'row'
                });
                row.append(node('strong', list.name), button('Play playlist', () => {
                    queue = list.items.slice();
                    at = 0;
                    play();
                }), button('Delete', async () => {
                    if (W.confirm('Delete playlist?')) {
                        await api('/api/v1/playlists/' + list.id, 'DELETE', {});
                        await render();
                    }
                }));
                p.append(row);
            }
        }
        if (rights().includes('write')) {
            const p = card('Upload to private host'),
                file = input(p, 'File', 'file'),
                tags = input(p, 'Tags, comma separated'),
                resume = input(p, 'Resume upload ID (same file only)'),
                progress = node('p', '');
            p.append(progress, button('Upload / verify resume', async () => {
                const f = file.files[0];
                if (!f) throw Error('Choose a file');
                const own = epoch;
                let id = resume.value.trim();
                if (id) {
                    const state = await api('/api/v1/uploads/' + id);
                    if (state.size !== f.size) throw Error('Resume requires the same file/size');
                } else {
                    id = (await api('/api/v1/services/' + page + '/uploads', 'POST', {
                        name: f.name,
                        size: f.size,
                        mime: f.type,
                        tags: tags.value.split(',').map(t => t.trim()).filter(Boolean)
                    })).upload_id;
                    resume.value = id;
                }
                let index = 0;
                for (let pos = 0; pos < f.size; pos += 131072) {
                    if (own !== epoch) throw Error('View closed; resume later with the upload ID');
                    const bytes = new Uint8Array(await f.slice(pos, pos + 131072).arrayBuffer());
                    let raw = '';
                    for (const b of bytes) raw += String.fromCharCode(b);
                    await api('/api/v1/uploads/' + id + '/chunks', 'POST', {
                        index,
                        data: btoa(raw)
                    });
                    index++;
                    progress.textContent = Math.min(100, Math.round((pos + bytes.length) / f.size * 100)) + '% / ' + id;
                }
                const value = await api('/api/v1/uploads/' + id + '/finish', 'POST', {});
                status('Stored and encrypted. SHA-256 ' + value.sha256);
                await render();
            }));
        }
    }
    async function feeds() {
        const h = card('Assigned CCTV feeds'),
            v = await api('/api/v1/cctv/feeds');
        for (const f of v.feeds) {
            const row = node('div', undefined, {
                class: 'row'
            });
            row.append(node('h3', f.title), button('Connect feed', () => {
                row.querySelector('img,video')?.remove();
                const n = node(f.kind === 'mp4' ? 'video' : 'img', undefined, f.kind === 'mp4' ? {
                    controls: 'controls'
                } : {
                    alt: f.title
                });
                n.crossOrigin = 'use-credentials';
                n.src = host + '/api/v1/cctv/feeds/' + f.id + '/stream';
                row.append(n);
            }));
            h.append(row);
        }
        if (!v.feeds.length) h.append(node('p', 'No feeds shared with this account. Register an actual loopback source on the host.'));
    }
    async function mail() {
        const h = card('Mailbox'),
            state = await api('/api/v1/mail/status');
        h.append(node('p', state.configured ? state.address : 'Mailbox not configured. Bind private SMTP/IMAP credentials on the host.'));
        if (!state.configured) return;
        if (rights().includes('read')) {
            const list = node('div');
            h.append(list);
            let before = null;
            const read = async () => {
                const v = await api('/api/v1/mail/messages' + (before ? '?before=' + before : ''));
                before = v.before;
                for (const m of v.messages) {
                    const row = node('details', undefined, {
                        class: 'row'
                    });
                    row.append(node('summary', m.subject + ' / ' + (m.from || '')), node('pre', m.preview));
                    list.append(row);
                }
                if (!v.messages.length) status('No more messages.');
            };
            h.append(button('Load older messages', read));
            await read();
        }
        if (rights().includes('write')) {
            const p = card('Compose plain-text mail'),
                to = input(p, 'Recipients, comma separated'),
                subject = input(p, 'Subject'),
                text = input(p, 'Message', 'textarea');
            p.append(button('Submit to SMTP', async () => {
                const v = await api('/api/v1/mail/send', 'POST', {
                    to: to.value.split(',').map(v => v.trim()).filter(Boolean),
                    subject: subject.value,
                    text: text.value
                });
                status(v.submitted_to_smtp ? 'Submitted to SMTP; final delivery is not confirmed.' : 'Submission unconfirmed');
                text.value = '';
            }));
        }
    }
    async function admin() {
        const h = card('Accounts and explicit permissions'),
            v = await api('/api/v1/admin/users');
        for (const u of v.users) {
            const box = node('details', undefined, {
                class: 'row'
            });
            box.append(node('summary', u.username + ' / ' + u.roles.join(', ')), node('p', u.fingerprint));
            if (user.roles.includes('admin')) {
                const sets = {},
                    ops = {};
                for (const name of services) {
                    const line = node('div');
                    line.append(node('strong', name));
                    sets[name] = [];
                    for (const right of ['access', 'read', 'write', 'manage']) {
                        const l = node('label', right, {
                                class: 'check'
                            }),
                            c = node('input', undefined, {
                                type: 'checkbox'
                            });
                        c.checked = (u.services[name] || []).includes(right);
                        l.append(c);
                        line.append(l);
                        sets[name].push([right, c]);
                    }
                    box.append(line);
                }
                for (const cap of caps) {
                    const l = node('label', cap, {
                            class: 'check'
                        }),
                        c = node('input', undefined, {
                            type: 'checkbox'
                        });
                    c.checked = u.operations.includes(cap);
                    l.append(c);
                    box.append(l);
                    ops[cap] = c;
                }
                box.append(button('Save grants and revoke sessions', async () => {
                    if (!W.confirm('Change grants for ' + u.username + ' and revoke sessions?')) return;
                    const values = {};
                    for (const [n, checks] of Object.entries(sets)) {
                        const r = checks.filter(x => x[1].checked).map(x => x[0]);
                        if (r.length) values[n] = r;
                    }
                    await api('/api/v1/admin/users/' + u.id + '/permissions', 'POST', {
                        services: values,
                        operations: Object.entries(ops).filter(x => x[1].checked).map(x => x[0])
                    });
                    if (u.id === user.id) {
                        clear();
                        status('Your grants changed. Sign in again.');
                    } else status('Grants changed; sessions revoked.');
                }), button('Revoke sessions', async () => {
                    if (W.confirm('Revoke all sessions for ' + u.username + '?')) {
                        await api('/api/v1/admin/users/' + u.id + '/revoke', 'POST', {});
                        status('Sessions revoked.');
                    }
                }), button(u.state === 'suspended' ? 'Restore account' : 'Suspend account', async () => {
                    if (W.confirm('Change account state for ' + u.username + '?')) {
                        await api('/api/v1/admin/users/' + u.id + '/state', 'POST', {
                            state: u.state === 'suspended' ? 'active' : 'suspended'
                        });
                        await render();
                    }
                }));
            }
            h.append(box);
        }
        h.append(node('p', 'Create approved accounts and pin their GPG keys through the local operator CLI. No default credentials or public signup.'));
    }
    async function operations() {
        const h = card('Authorized live operations'),
            live = node('p', 'Connecting…'),
            data = node('pre');
        h.append(live, data);
        const show = v => {
            data.textContent = JSON.stringify(v, null, 2);
            live.textContent = 'Snapshot: ' + new Date(v.at * 1000).toLocaleString();
        };
        const initial = await api('/api/v1/operations/snapshot');
        show(initial);
        if (W.EventSource) {
            const own = epoch;
            source = new EventSource(host + '/api/v1/operations/stream', {
                withCredentials: true
            });
            source.addEventListener('update', e => {
                if (own === epoch) try {
                    show(JSON.parse(e.data));
                } catch (_) {}
            });
            source.addEventListener('revoked', () => {
                clear();
                status('Monitoring access expired or was revoked.');
            });
            source.onerror = () => {
                if (own === epoch) live.textContent = 'Disconnected; reconnecting. Last snapshot may be stale.';
            };
        } else timers.push(setInterval(() => api('/api/v1/operations/snapshot', 'GET', undefined, false).then(show).catch(fail), 5000));
        if (has('quarantine.manage')) {
            const p = card('Quarantine controls'),
                id = input(p, 'Object ID'),
                note = input(p, 'Required review note');
            for (const [value, label] of [
                    [true, 'Quarantine'],
                    [false, 'Release']
                ]) p.append(button(label, async () => {
                await api('/api/v1/operations/quarantine/' + encodeURIComponent(id.value), 'POST', {
                    quarantined: value,
                    note: note.value
                });
                status('Quarantine updated.');
            }));
        }
        if (has('mirrors.manage')) {
            const p = card('Mirror jobs');
            for (const m of initial.mirrors || []) {
                if (page.endsWith('-mirrors') && !page.startsWith(m.kind + '-')) continue;
                p.append(button('Run ' + m.name, async () => {
                    await api('/api/v1/operations/mirrors/run', 'POST', {
                        mirror_id: m.id
                    });
                    status('Mirror queued. Watch live job state.');
                }));
            }
            if (!(initial.mirrors || []).length) p.append(node('p', 'No destinations configured. Register local/cloud/global mirrors from the host CLI.'));
        }
        if (has('incidents.manage')) {
            const p = card('Incident response'),
                title = input(p, 'Title'),
                description = input(p, 'Description', 'textarea'),
                severity = node('select');
            for (const v of ['low', 'medium', 'high', 'critical']) severity.append(node('option', v, {
                value: v
            }));
            p.append(severity, button('Open incident', async () => {
                await api('/api/v1/operations/incidents', 'POST', {
                    title: title.value,
                    description: description.value,
                    severity: severity.value
                });
                status('Incident recorded.');
            }));
            const id = input(p, 'Existing incident ID'),
                state = node('select');
            for (const v of ['triaged', 'contained', 'resolved']) state.append(node('option', v, {
                value: v
            }));
            const note = input(p, 'Required transition note');
            p.append(state, button('Record transition', async () => {
                await api('/api/v1/operations/incidents/' + encodeURIComponent(id.value), 'PATCH', {
                    state: state.value,
                    note: note.value
                });
                status('Transition recorded.');
            }));
        }
    }
    async function voice() {
        const h = card('Private browser calls'),
            audio = node('audio', undefined, {
                controls: 'controls',
                autoplay: 'autoplay'
            }),
            select = node('select'),
            incoming = node('div'),
            peers = await api('/api/v1/voip/peers');
        h.append(audio, select, incoming);
        for (const p of peers.peers) select.append(node('option', p.name + ' / ' + p.fingerprint, {
            value: p.id
        }));
        const signal = async (kind, data) => {
            if (call) await api('/api/v1/voip/calls/' + call.id + '/signals', 'POST', {
                kind,
                data
            });
        };
        const end = () => {
            peer?.close();
            mic?.getTracks().forEach(t => t.stop());
            peer = null;
            mic = null;
            call = null;
            audio.srcObject = null;
        };
        async function start(c) {
            if (!navigator.mediaDevices?.getUserMedia || !W.RTCPeerConnection) throw Error('Secure-context microphone/WebRTC support is required');
            call = c;
            seen = 0;
            ice = [];
            const settings = await api('/api/v1/voip/calls');
            mic = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false
            });
            peer = new RTCPeerConnection({
                iceServers: settings.ice_servers
            });
            mic.getTracks().forEach(t => peer.addTrack(t, mic));
            peer.ontrack = e => {
                audio.srcObject = e.streams[0];
                audio.play().catch(fail);
            };
            peer.onicecandidate = e => {
                if (e.candidate) signal('ice', e.candidate.toJSON()).catch(fail);
            };
        }
        async function process(c) {
            for (const s of c.signals) {
                if (s.seq <= seen) continue;
                seen = s.seq;
                if (s.from === user.id) continue;
                if (s.kind === 'offer') {
                    await peer.setRemoteDescription(s.data);
                    await peer.setLocalDescription(await peer.createAnswer());
                    await signal('answer', {
                        type: peer.localDescription.type,
                        sdp: peer.localDescription.sdp
                    });
                } else if (s.kind === 'answer') await peer.setRemoteDescription(s.data);
                else if (s.kind === 'ice') ice.push(s.data);
                else if (s.kind === 'hangup') {
                    end();
                    return;
                }
                if (peer?.remoteDescription)
                    while (ice.length) await peer.addIceCandidate(ice.shift());
            }
        }
        h.append(button('Call selected user', async () => {
            if (call || !select.value) throw Error('Choose a recipient and end any current call');
            const c = await api('/api/v1/voip/calls', 'POST', {
                recipient: select.value
            });
            try {
                await start(c);
                await peer.setLocalDescription(await peer.createOffer());
                await signal('offer', {
                    type: peer.localDescription.type,
                    sdp: peer.localDescription.sdp
                });
                status('Calling recipient.');
            } catch (e) {
                try {
                    await signal('hangup', {});
                } finally {
                    end();
                }
                throw e;
            }
        }), button('Hang up', async () => {
            try {
                await signal('hangup', {});
            } finally {
                end();
                status('Call ended.');
            }
        }));
        const poll = async () => {
            const value = await api('/api/v1/voip/calls', 'GET', undefined, false);
            incoming.replaceChildren();
            if (call) {
                const c = value.calls.find(v => v.id === call.id);
                if (c) await process(c);
                else end();
            }
            for (const c of value.calls.filter(v => v.recipient === user.id && !call)) incoming.append(button('Answer incoming call', async () => {
                try {
                    await start(c);
                    await process(c);
                    status('Browser call connected.');
                } catch (e) {
                    end();
                    throw e;
                }
            }), button('Decline', () => api('/api/v1/voip/calls/' + c.id + '/signals', 'POST', {
                kind: 'hangup',
                data: {}
            })));
        };
        await poll();
        let busy = false;
        timers.push(setInterval(async () => {
            if (busy) return;
            busy = true;
            try {
                await poll();
            } catch (e) {
                fail(e);
            } finally {
                busy = false;
            }
        }, 1500));
        h.append(node('p', 'DTLS-SRTP browser media; configure STUN/TURN for NAT. SIP/PSTN is a separate host service.'));
    }
    $('login').addEventListener('submit', action(async () => {
        const passphrase = $('passphrase').value;
        $('passphrase').value = '';
        pending = null;
        $('proof-panel').hidden = true;
        $('signature').value = '';
        const expected = $('expected-fingerprint')?.value.replace(/\s/g, '').toUpperCase();
        if (expected && !/^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(expected)) throw Error('Use your complete approved GPG fingerprint, or leave the reference field blank.');
        const challenge = await api('/api/v1/auth/login/start', 'POST', {
            username: $('username').value.trim(),
            passphrase,
            portal: page
        });
        if (expected && challenge.fingerprint !== expected) throw Error('The host key fingerprint does not match your reference. Check the account before signing.');
        proof(challenge);
    }));
    $('proof').addEventListener('submit', action(async () => {
        if (!pending) throw Error('Start a fresh challenge');
        const signature = $('signature').value;
        if (signature.length > 65536 || !signature.trim().startsWith('-----BEGIN PGP SIGNATURE-----') || /PRIVATE KEY|SECRET KEY/.test(signature)) {
            $('signature').value = '';
            throw Error('Only a detached signature belongs here');
        }
        const v = await api('/api/v1/auth/challenge/finish', 'POST', {
            challenge_id: pending.challenge_id,
            signature
        });
        if (v.stepup) {
            csrf = v.csrf;
            pending = null;
            $('proof-panel').hidden = true;
            $('signature').value = '';
            status('Proof renewed. Repeat the intended action.');
        } else await adopt(v);
    }));
    $('signature-file').addEventListener('change', action(async () => {
        const f = $('signature-file').files[0];
        if (!f) return;
        if (f.size > 65536) throw Error('Signature file too large');
        const text = await f.text();
        if (!text.trim().startsWith('-----BEGIN PGP SIGNATURE-----') || /PRIVATE KEY|SECRET KEY/.test(text)) {
            $('signature-file').value = '';
            throw Error('Detached signature required');
        }
        $('signature').value = text;
    }));
    $('download').addEventListener('click', () => {
        if (!pending) return;
        const href = URL.createObjectURL(new Blob([pending.challenge], {
                type: 'application/octet-stream'
            })),
            a = node('a', '', {
                href,
                download: 'zzx-challenge.txt'
            });
        D.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
    });
    $('renew').addEventListener('click', action(async () => proof(await api('/api/v1/auth/stepup/start', 'POST', {}))));
    $('refresh').addEventListener('click', action(render));
    $('logout').addEventListener('click', action(async () => {
        try {
            await api('/api/v1/auth/logout', 'POST', {});
            clear();
            status('Signed out; host session revoked.');
        } catch (e) {
            clear();
            status('View cleared; host did not confirm revocation.');
            throw e;
        }
    }));
    for (const form of D.querySelectorAll('[data-account-settings]')) {
        form.addEventListener('submit', action(async () => {
            if (!user) throw Error('Sign in before saving account settings.');
            const values = form.elements;
            const replacement = values.replacement.value;
            const repeated = values.repeat.value;
            const current = values.current.value;
            values.replacement.value = '';
            values.repeat.value = '';
            values.current.value = '';
            if (replacement && (replacement !== repeated || !current)) throw Error('Enter the current passphrase and matching new passphrases.');
            user = await api('/api/v1/account', 'PATCH', {
                name: values.name.value,
                email: values.email.value
            });
            status('Display name and email saved on the private host.');
            if (replacement) {
                try {
                    await api('/api/v1/account/passphrase', 'POST', {
                        current,
                        replacement
                    });
                    clear();
                    status('Profile and passphrase saved. Existing sessions were revoked; sign in again.');
                } catch (error) {
                    throw Error('Profile saved; passphrase was not changed. ' + error.message + ' Renew GPG proof before retrying.');
                }
            }
        }));
    }
    for (const form of D.querySelectorAll('[data-enrollment-request]')) {
        form.addEventListener('submit', action(async () => {
            const fields = form.elements;
            const username = fields.username.value.trim();
            const fingerprint = fields.fingerprint.value.replace(/\s/g, '').toUpperCase();
            if (!/^[a-z][a-z0-9_.-]{2,47}$/.test(username)) throw Error('Use a username of 3–48 lowercase letters, digits, periods, underscores or hyphens, starting with a letter.');
            if (!/^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(fingerprint)) throw Error('Enter the complete primary GPG fingerprint.');
            const request = {
                schema: 1,
                request: 'administrator-approved-enrollment',
                username,
                email: fields.email.value.trim(),
                fingerprint,
                bitcoin_address: fields.bitcoin_address.value.trim()
            };
            const href = URL.createObjectURL(new Blob([JSON.stringify(request, null, 4) + '\n'], {
                type: 'application/json'
            }));
            const link = node('a', '', {
                href,
                download: 'zzx-enrollment-request.json'
            });
            D.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
            D.querySelector('[data-enrollment-status]').textContent = 'Request prepared locally. Review the JSON and send it with your public GPG certificate through your agreed secure contact channel. An administrator must provision the account. No account or service access has been created.';
            status('Approval request downloaded; no credentials were submitted.');
        }));
    }
    W.addEventListener('pagehide', clear);
    setInterval(() => {
        if (pending && pending.expires_at <= Date.now() / 1000) {
            pending = null;
            $('proof-panel').hidden = true;
            $('signature').value = '';
            status('Challenge expired. Start again.');
        }
    }, 1000);
    setInterval(() => {
        if (user && !D.hidden) api('/api/v1/auth/session', 'GET', undefined, false).then(v => {
            csrf = v.csrf;
        }).catch(fail);
    }, 60000);
    (async () => {
        try {
            const cfg = await json(new URL('static/zzx-access.json', root).href, {
                credentials: 'omit'
            });
            if (cfg.schema !== 3 || !cfg.api_origin) throw Error('Private host is not configured. Set static/zzx-access.json after installation.');
            const u = new URL(cfg.api_origin),
                local = ['localhost', '127.0.0.1', '[::1]'];
            if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || cfg.development === true && u.protocol === 'http:' && local.includes(u.hostname) && local.includes(location.hostname))) throw Error('HTTPS or explicit loopback development is required');
            host = u.origin;
            $('login-button').disabled = false;
            try {
                await adopt(await api('/api/v1/auth/session', 'GET', undefined, false));
            } catch (e) {
                if (e.status === 401) status('Sign in with your passphrase, then your approved GPG key.');
                else throw e;
            }
        } catch (e) {
            fail(e);
        }
    })();
})(window, document);
