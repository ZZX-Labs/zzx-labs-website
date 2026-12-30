/* No secrets in the page bundle: GPG signs locally; the host enforces every action. */
((W, D) => {
    'use strict';
    const src = D.currentScript.src,
        $ = id => D.getElementById(id),
        base = new URL('../', src);
    let host = null,
        user = null,
        csrf = null,
        proof = null,
        current = null,
        epoch = 0;
    const status = t => $('editor-status').textContent = t;
    const node = (tag, text, attrs = {}) => {
        const n = D.createElement(tag);
        if (text !== undefined) n.textContent = String(text);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        return n;
    };

    function clear() {
        epoch++;
        user = null;
        csrf = null;
        proof = null;
        current = null;
        $('editor-private').hidden = true;
        $('editor-auth').hidden = false;
        $('editor-proof').hidden = true;
        $('queue').replaceChildren();
        for (const id of ['account-pass', 'signature', 'challenge', 'title', 'summary', 'body', 'byline', 'category', 'tags', 'hero', 'hero-alt', 'slug', 'review-note']) $(id).value = '';
    }

    function can(cap) {
        return user && (user.roles.includes('admin') || user.operations.includes(cap));
    }
    async function api(path, method = 'GET', body, activity = true) {
        const own = epoch,
            ac = new AbortController(),
            timer = setTimeout(() => ac.abort(), 20000);
        try {
            const r = await fetch(host + '/api/v1/' + path, {
                method,
                credentials: 'include',
                cache: 'no-store',
                redirect: 'error',
                signal: ac.signal,
                headers: {
                    'X-ZZX-Client': 'portal-v3',
                    ...(activity ? {
                        'X-ZZX-Activity': '1'
                    } : {}),
                    ...(csrf ? {
                        'X-ZZX-CSRF': csrf
                    } : {}),
                    ...(body ? {
                        'Content-Type': 'application/json'
                    } : {})
                },
                body: body ? JSON.stringify(body) : undefined
            });
            const raw = await r.text();
            if (raw.length > 4000000) throw Error('Response too large');
            const v = JSON.parse(raw);
            if (own !== epoch) throw Error('View closed');
            if (!r.ok) {
                if (r.status === 401) clear();
                throw Error(v.message || 'Host HTTP ' + r.status);
            }
            return v;
        } finally {
            clearTimeout(timer);
        }
    }
    const action = fn => async e => {
        e.preventDefault();
        try {
            await fn();
        } catch (ex) {
            status(ex.message + ' Sensitive actions may require Renew GPG proof.');
        }
    };

    function challenge(v) {
        proof = v;
        $('challenge').value = v.challenge;
        $('sign-command').value = v.command;
        $('signature').value = '';
        $('editor-proof').hidden = false;
        status('Inspect the exact challenge. Sign locally with ' + v.fingerprint + '.');
    }

    function populate(v) {
        current = v;
        $('slug').value = v?.id || '';
        $('slug').readOnly = !!v;
        const d = v?.draft || {};
        for (const [id, key] of [
                ['title', 'title'],
                ['summary', 'summary'],
                ['body', 'body'],
                ['byline', 'byline'],
                ['category', 'category'],
                ['hero', 'hero_id'],
                ['hero-alt', 'hero_alt']
            ]) $(id).value = d[key] || '';
        $('tags').value = (d.tags || []).join(', ');
        $('revision').textContent = v ? 'Revision ' + v.revision + ' / ' + (v.published ? 'published snapshot exists' : 'private draft') + ' / ' + (v.review ? 'reviewed' : 'needs review') : 'New private draft';
        $('review-note').value = '';
        for (const id of ['approve-text', 'approve-tags', 'approve-media']) $(id).checked = false;
    }
    async function queue() {
        const box = $('queue');
        box.replaceChildren();
        let offset = 0;
        while (offset < 10000) {
            const v = await api('blog/editor/posts?limit=200&offset=' + offset);
            for (const p of v.posts) {
                const b = node('button', p.title + ' / v' + p.revision, {
                    type: 'button'
                });
                b.addEventListener('click', action(async () => populate(await api('blog/editor/posts/' + p.id))));
                box.append(b);
            }
            offset += v.posts.length;
            if (!v.posts.length || offset >= v.total) break;
        }
    }
    async function adopt(v) {
        user = v.user;
        csrf = v.csrf;
        await api('portals/blog-editor');
        $('editor-auth').hidden = true;
        $('editor-proof').hidden = true;
        $('editor-private').hidden = false;
        $('signature').value = '';
        for (const id of ['save', 'new-draft']) $(id).disabled = !can('blog.write');
        for (const id of ['review', 'publish', 'unpublish']) $(id).disabled = !can('blog.publish');
        $('media-save').disabled = !can('blog.media');
        await queue();
        populate(null);
        status('Authenticated editorial access. Private drafts are stored on your host.');
    }
    $('editor-login').addEventListener('submit', action(async () => {
        const passphrase = $('account-pass').value;
        $('account-pass').value = '';
        challenge(await api('auth/login/start', 'POST', {
            username: $('account-name').value.trim(),
            passphrase,
            portal: 'blog-editor'
        }));
    }));
    $('editor-sign').addEventListener('submit', action(async () => {
        if (!proof) throw Error('Start a challenge');
        const signature = $('signature').value;
        if (signature.length > 65536 || !signature.trim().startsWith('-----BEGIN PGP SIGNATURE-----') || /PRIVATE KEY|SECRET KEY/.test(signature)) throw Error('Detached signature required');
        const v = await api('auth/challenge/finish', 'POST', {
            challenge_id: proof.challenge_id,
            signature
        });
        proof = null;
        if (v.stepup) {
            csrf = v.csrf;
            $('editor-proof').hidden = true;
            $('signature').value = '';
            status('GPG proof renewed. Repeat the action.');
        } else await adopt(v);
    }));
    $('signature-file').addEventListener('change', action(async () => {
        const f = $('signature-file').files[0];
        if (f) {
            if (f.size > 65536) throw Error('Signature too large');
            const text = await f.text();
            if (/PRIVATE KEY|SECRET KEY/.test(text) || !text.trim().startsWith('-----BEGIN PGP SIGNATURE-----')) throw Error('Only a detached signature belongs here');
            $('signature').value = text;
        }
    }));
    $('challenge-download').addEventListener('click', () => {
        if (!proof) return;
        const url = URL.createObjectURL(new Blob([proof.challenge], {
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
    $('new-draft').addEventListener('click', () => {
        if (W.confirm('Start another draft? Unsaved form edits will be discarded.')) populate(null);
    });
    $('save').addEventListener('click', action(async () => {
        const data = {
            title: $('title').value,
            summary: $('summary').value,
            body: $('body').value,
            category: $('category').value,
            tags: $('tags').value.split(',').map(s => s.trim()).filter(Boolean),
            byline: $('byline').value,
            hero_id: $('hero').value.trim() || null,
            hero_alt: $('hero-alt').value
        };
        let v;
        if (current) v = await api('blog/editor/posts/' + current.id, 'PUT', {
            ...data,
            expected_revision: current.revision
        });
        else v = await api('blog/editor/posts', 'POST', {
            ...data,
            slug: $('slug').value.trim()
        });
        populate(v);
        await queue();
        status('Draft saved. Live published text is unchanged until an explicit reviewed publish.');
    }));
    for (const op of ['review', 'publish', 'unpublish']) $(op).addEventListener('click', action(async () => {
        if (!current) throw Error('Save a draft first');
        const payload = {
            expected_revision: current.revision
        };
        if (op === 'review') Object.assign(payload, {
            note: $('review-note').value,
            text_approved: $('approve-text').checked,
            tags_approved: $('approve-tags').checked,
            media_approved: $('approve-media').checked
        });
        if (op !== 'review' && !W.confirm(op === 'publish' ? 'Publish the last SAVED and REVIEWED draft to the public host? Unsaved form edits are not included.' : 'Withdraw the live host snapshot? Previously exported or downloaded copies remain.')) return;
        populate(await api('blog/editor/posts/' + current.id + '/' + op, 'POST', payload));
        await queue();
        status(op === 'review' ? 'Exact saved revision reviewed.' : op === 'publish' ? 'Reviewed snapshot published on the host.' : 'Host snapshot withdrawn.');
    }));
    $('preview').addEventListener('click', () => {
        const p = $('preview-body');
        p.replaceChildren();
        W.ZZXBlog.bodyMarkdown(p, $('body').value);
    });
    $('renew-proof').addEventListener('click', action(async () => challenge(await api('auth/stepup/start', 'POST', {}))));
    $('editor-logout').addEventListener('click', action(async () => {
        try {
            await api('auth/logout', 'POST', {});
        } finally {
            clear();
            status('Editor view cleared.');
        }
    }));
    $('media-list').addEventListener('click', action(async () => {
        $('media-output').textContent = JSON.stringify(await api('blog/editor/media'), null, 2);
    }));
    $('media-save').addEventListener('click', action(async () => {
        if (!W.confirm('Change whether this image is publicly retrievable? Public approval bypasses private file login for this cover only.')) return;
        const v = await api('blog/editor/media', 'POST', {
            object_id: $('media-id').value.trim(),
            alias: $('media-alias').value.trim(),
            alt: $('media-alt').value,
            public_approved: $('media-public').checked
        });
        $('media-output').textContent = JSON.stringify(v, null, 2);
        status('Cover approval updated.');
    }));
    W.addEventListener('pagehide', clear);
    setInterval(() => {
        if (proof && proof.expires_at <= Date.now() / 1000) {
            proof = null;
            $('editor-proof').hidden = true;
            $('signature').value = '';
            status('Challenge expired. Start again.');
        }
        if (user && !D.hidden) api('auth/session', 'GET', undefined, false).then(v => {
            csrf = v.csrf;
        }).catch(e => status(e.message));
    }, 60000);
    (async () => {
        try {
            const response = await fetch(new URL('config.json', base), {
                    credentials: 'omit',
                    redirect: 'error'
                }),
                c = await response.json();
            if (c.schema !== 1 || !c.api_origin) throw Error('Configure blog/config.json with the private API host');
            const u = new URL(c.api_origin),
                local = ['localhost', '127.0.0.1', '[::1]'];
            if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || c.development === true && u.protocol === 'http:' && local.includes(u.hostname) && local.includes(location.hostname))) throw Error('HTTPS or explicit loopback development required');
            host = u.origin;
            $('editor-login-button').disabled = false;
            try {
                await adopt(await api('auth/session', 'GET', undefined, false));
            } catch (e) {
                status('Sign in with your account passphrase and approved GPG key. ' + e.message);
            }
        } catch (e) {
            status(e.message);
        }
    })();
})(window, document);
