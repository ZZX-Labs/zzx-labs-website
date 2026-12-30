/* ZZX blog 0.4: static-first archive, explicit private-host covers/public output. */
((W, D) => {
    'use strict';
    const owner = D.currentScript,
        base = new URL('./', owner.src),
        root = new URL('../', base),
        $ = id => D.getElementById(id);
    let config = null,
        records = [...D.querySelectorAll('.research-card[data-id]')],
        count = 20,
        delay = null;
    const node = (tag, text, attrs = {}) => {
        const n = D.createElement(tag);
        if (text !== undefined) n.textContent = String(text);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        return n;
    };
    const folded = s => String(s || '').normalize('NFKD').toLocaleLowerCase(),
        params = new URLSearchParams(location.search),
        controls = {
            q: $('search'),
            category: $('category-filter'),
            tag: $('tag-filter'),
            status: $('status-filter'),
            sort: $('sort-order')
        };
    for (const [k, el] of Object.entries(controls)) {
        const value = params.get(k);
        if (el && value !== null && value.length <= 200) el.value = value;
    }

    function update(save = false) {
        const query = folded(controls.q?.value).trim().split(/\s+/).filter(Boolean),
            category = controls.category?.value,
            tag = controls.tag?.value,
            state = controls.status?.value,
            sort = controls.sort?.value || 'newest';
        const found = records.filter(n => query.every(t => folded(n.dataset.search).includes(t)) && (!category || n.dataset.category === category) && (!tag || (n.dataset.tags || '').split(' ').includes(tag)) && (!state || n.dataset.status === state)).sort((a, b) => sort === 'title' ? a.dataset.title.localeCompare(b.dataset.title) || a.dataset.id.localeCompare(b.dataset.id) : ((sort === 'oldest' ? 1 : -1) * a.dataset.date.localeCompare(b.dataset.date) || a.dataset.id.localeCompare(b.dataset.id)));
        records.forEach(n => n.hidden = true);
        const box = $('all-cards') || $('recent-list');
        const featureBox = $('featured-list');
        const defaultView = !query.length && !category && !tag && !state && sort === 'newest';
        if (box) {
            for (const n of found) {
                if (defaultView && featureBox && n.classList.contains('feature-card')) featureBox.append(n);
                else box.append(n);
            }
        }
        found.slice(0, count).forEach(n => n.hidden = false);
        if ($('feature-section')) $('feature-section').hidden = !defaultView || !found.slice(0, count).some(n => n.parentElement === featureBox);
        if ($('results-status')) $('results-status').textContent = `Showing ${Math.min(count,found.length)} of ${found.length} matches / ${records.length} records`;
        if ($('empty-state')) $('empty-state').hidden = found.length !== 0;
        if ($('show-more')) $('show-more').hidden = found.length <= count;
        if (save) {
            const u = new URL(location.href);
            for (const [k, el] of Object.entries(controls)) {
                const value = el?.value || '';
                if (value && !(k === 'sort' && value === 'newest')) u.searchParams.set(k, value);
                else u.searchParams.delete(k);
            }
            history.replaceState(null, '', u);
        }
    }
    for (const el of Object.values(controls))
        if (el) el.addEventListener(el.type === 'search' ? 'input' : 'change', () => {
            clearTimeout(delay);
            delay = setTimeout(() => {
                count = 20;
                update(true);
            }, el.type === 'search' ? 130 : 0);
        });
    $('clear-filters')?.addEventListener('click', () => {
        for (const [k, el] of Object.entries(controls))
            if (el) el.value = k === 'sort' ? 'newest' : '';
        count = 20;
        update(true);
        controls.q?.focus();
    });
    $('show-more')?.addEventListener('click', () => {
        count += 20;
        update();
    });
    $('copy-feed')?.addEventListener('click', async () => {
        const url = new URL('rss.xml', base).href;
        try {
            await navigator.clipboard.writeText(url);
            $('copy-feed').textContent = 'Feed URL copied';
        } catch (_) {
            $('copy-feed').textContent = url;
        }
    });
    W.addEventListener('popstate', () => {
        const p = new URLSearchParams(location.search);
        for (const [k, el] of Object.entries(controls))
            if (el) el.value = p.get(k) || (k === 'sort' ? 'newest' : '');
        count = 20;
        update();
    });
    update();

    function endpoint(value, development) {
        if (value === null || value === undefined) return null;
        const u = new URL(value),
            local = ['localhost', '127.0.0.1', '[::1]'];
        if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || development === true && u.protocol === 'http:' && local.includes(u.hostname) && local.includes(location.hostname))) throw Error('Use HTTPS host origins or explicit loopback development');
        return u.origin;
    }
    async function json(url) {
        const ac = new AbortController(),
            timer = setTimeout(() => ac.abort(), 10000);
        try {
            const r = await fetch(url, {
                credentials: 'omit',
                redirect: 'error',
                cache: 'no-store',
                signal: ac.signal
            });
            if (!r.ok) throw Error('Host HTTP ' + r.status);
            const text = await r.text();
            if (text.length > 4000000) throw Error('Host response too large');
            return JSON.parse(text);
        } finally {
            clearTimeout(timer);
        }
    }

    function loadCover(img) {
        const key = img.dataset.blogCover;
        if (!key || !config?.media_origin || img.dataset.coverLoaded) return;
        img.dataset.coverLoaded = '1';
        let path;
        if (/^[a-f0-9]{32}$/.test(key)) path = 'media/' + key;
        else if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(png|jpe?g|webp|avif)$/.test(key) && !key.includes('..')) path = 'covers/' + encodeURIComponent(key);
        else return;
        const caption = img.closest('figure')?.querySelector('[data-cover-status]');
        img.addEventListener('load', () => {
            img.hidden = false;
            if (caption) caption.textContent = img.alt;
        }, {
            once: true
        });
        img.addEventListener('error', () => {
            img.hidden = true;
            if (caption) caption.textContent = 'Cover unavailable or not yet approved on the media host.';
        }, {
            once: true
        });
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        img.src = config.media_origin + '/api/v1/blog/public/' + path;
    }
    let observer = null;

    function covers(scope = D) {
        for (const img of scope.querySelectorAll('img[data-blog-cover]')) {
            if (observer) observer.observe(img.closest('figure') || img);
            else loadCover(img);
        }
    }

    function makeCard(p) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) || typeof p.title !== 'string' || !Array.isArray(p.tags)) return null;
        const a = node('article', undefined, {
                class: 'research-card',
                'data-id': p.id,
                'data-title': p.title,
                'data-category': p.category || 'Research',
                'data-status': 'published',
                'data-date': p.date || '',
                'data-tags': p.tags.join(' '),
                'data-search': [p.title, p.description, p.category, ...p.tags].join(' ')
            }),
            url = new URL('read/', base);
        url.searchParams.set('id', p.id);
        const link = node('a', undefined, {
                href: url.href,
                class: 'card-image'
            }),
            figure = node('figure', undefined, {
                class: 'article-figure cover-frame'
            }),
            img = node('img', undefined, {
                'data-blog-cover': p.hero_id || p.cover || '',
                alt: p.hero_alt || 'Article cover',
                width: '1200',
                height: '675',
                hidden: '',
                loading: 'lazy'
            });
        figure.append(img, node('figcaption', 'Approved host cover', {
            'data-cover-status': ''
        }));
        link.append(figure);
        const body = node('div', undefined, {
                class: 'card-content'
            }),
            h = node('h3');
        h.append(node('a', p.title, {
            href: url.href
        }));
        body.append(node('p', (p.category || 'Research') + ' / ' + String(p.date || '').slice(0, 10), {
            class: 'card-kicker'
        }), h, node('p', p.description || '', {
            class: 'card-summary'
        }), node('span', 'Published', {
            class: 'record-status'
        }));
        a.append(link, body);
        return a;
    }

    function bodyMarkdown(parent, text) {
        let lines = String(text).slice(0, 100000).replaceAll('\r\n', '\n').split('\n'),
            paragraph = [],
            code = null;
        const flush = () => {
            if (paragraph.length) {
                parent.append(node('p', paragraph.join(' ')));
                paragraph = [];
            }
        };
        for (const line of lines) {
            if (line.startsWith('```')) {
                flush();
                if (code === null) code = [];
                else {
                    const p = node('pre');
                    p.append(node('code', code.join('\n')));
                    parent.append(p);
                    code = null;
                }
            } else if (code !== null) code.push(line);
            else if (!line.trim()) flush();
            else if (/^#{1,4} /.test(line)) {
                flush();
                parent.append(node('h' + Math.min(5, line.match(/^#+/)[0].length + 1), line.replace(/^#+ /, '')));
            } else if (/^[-*] /.test(line)) {
                flush();
                const ul = node('ul');
                ul.append(node('li', line.slice(2)));
                parent.append(ul);
            } else if (line.startsWith('> ')) {
                flush();
                parent.append(node('blockquote', line.slice(2)));
            } else paragraph.push(line);
        }
        flush();
        if (code !== null) {
            const p = node('pre');
            p.append(node('code', code.join('\n')));
            parent.append(p);
        }
    }
    async function article() {
            const id = params.get('id');
            if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw Error('Choose a valid published article');
            if (!config.api_origin) throw Error('Configure the public blog API origin first');
            const p = await json(config.api_origin + '/api/v1/blog/public/posts/' + encodeURIComponent(id)),
                box = $('live-article');
            box.replaceChildren(node('p', p.category || 'Research', {
                class: 'article-overline'
            }), node('h1', p.title), node('p', p.byline + ' / ' + p.date, {
                class: 'article-meta'
            }), node('p', p.description));
            if (p.hero_id || p.cover) {
                const f = node('figure', undefined, {
                    class: 'article-figure cover-frame'
                });
                f.append(node('img', undefined, {
                    'data-blog-cover': p.hero_id || p.cover,
                    alt: p.hero_alt || p.title,
                    width: '1200',
                    height: '675',
                    hidden: ''
                }), node('figcaption', 'Approved cover', {
                    'data-cover-status': ''
                }));
                box.append(f);
                covers(box);
            }
            const prose = node('div', undefined, {
                class: 'article-body'
            });
            bodyMarkdown(prose, p.body);
            box.append(prose);
            D.title = p.title + ' | ZZX-Labs R&D';
        }
        (async () => {
            try {
                config = await json(new URL('config.json', base));
                if (config.schema !== 1) throw Error('Unknown blog configuration');
                config.api_origin = endpoint(config.api_origin, config.development);
                config.media_origin = endpoint(config.media_origin || config.api_origin, config.development);
                if (W.IntersectionObserver && config.media_origin) observer = new IntersectionObserver(entries => {
                    for (const e of entries)
                        if (e.isIntersecting) {
                            observer.unobserve(e.target);
                            loadCover(e.target.matches('img') ? e.target : e.target.querySelector('img[data-blog-cover]'));
                        }
                }, {
                    rootMargin: '250px'
                });
                covers();
                if (D.body.dataset.blogView === 'live-article') {
                    await article();
                    return;
                }
                if ($('host-feed') && config.api_origin) {
                    $('host-feed').href = config.api_origin + '/api/v1/blog/public/rss.xml';
                    $('host-feed').hidden = false;
                }
                if (config.source === 'hybrid' && config.api_origin && ($('all-cards') || $('recent-list'))) {
                    let total = Infinity,
                        offset = 0,
                        merged = 0;
                    while (offset < total && offset < 10000) {
                        const v = await json(config.api_origin + '/api/v1/blog/public/posts?limit=200&offset=' + offset);
                        if (!Array.isArray(v.posts) || !Number.isInteger(v.total)) throw Error('Invalid host catalog');
                        total = v.total;
                        for (const p of v.posts) {
                            const n = makeCard(p);
                            if (!n) continue;
                            const old = records.find(x => x.dataset.id === p.id);
                            if (old) {
                                if (old.classList.contains('feature-card')) n.classList.add('feature-card');
                                old.remove();
                                records = records.filter(x => x !== old);
                            }
                            records.push(n);
                            ($('all-cards') || $('recent-list')).append(n);
                            merged++;
                        }
                        if (!v.posts.length) break;
                        offset += v.posts.length;
                    }
                    for (const [k, key] of [
                            ['category', 'category'],
                            ['tag', 'tags']
                        ]) {
                        const select = controls[k];
                        if (!select) continue;
                        const values = new Set(records.flatMap(n => key === 'tags' ? (n.dataset.tags || '').split(' ') : [n.dataset.category]));
                        for (const value of [...values].filter(Boolean).sort())
                            if (![...select.options].some(o => o.value === value)) select.append(node('option', value, {
                                value
                            }));
                        if (params.has(k)) select.value = params.get(k);
                    }
                    covers();
                    update();
                    if ($('live-status')) $('live-status').textContent = merged + ' published host records loaded' + (total > 10000 ? ' (first 10,000; narrow the host API query)' : '') + '.';
                }
            } catch (e) {
                if ($('live-status')) $('live-status').textContent = e.message + (records.length ? ' The local archive remains available.' : '');
            }
        })();
    W.ZZXBlog = {
        update,
        loadCover,
        bodyMarkdown
    };
})(window, document);
