const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(__dirname + '/dizipal-televisorium.user.js', 'utf8');
const origin = 'https://cdn.new-player.example:8443';
const site = 'https://dizipal123.com';

test('new episodes use exact followed slugs, numeric seasons and merged watch progress', () => {
    const window = {};
    window.parent = window.top = window;
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) +
        'Object.assign(window, {episodeLinks, releaseCards, cleanDoc, mergeDocs}); })();',
        {window, URL, location: {origin: site}});
    const key = 'tv:show-1';
    const links = ['show-1-2-sezon-9', 'show-1-2-sezon-10', 'show-1-3-sezon-1',
        'show-1-3-sezon-1', 'show-11-3-sezon-2'].map(slug => ({
        getAttribute: () => site + '/bolum/' + slug + '-bolum?source=test', querySelector: () => null
    }));
    const episodes = window.episodeLinks({querySelectorAll: () => links}, key);
    assert.deepEqual(Array.from(episodes, e => e.number), [300001, 200010, 200009]);
    const local = window.cleanDoc({list: {
        [key]: { on: true, ts: 1, baseline: 200009 },
        'movie:test': {on: true}, 'tv:other': {on: false}
    }});
    const cache = { [key]: {followed: 1, episodes} };
    const feed = { [key]: [episodes[0]], 'tv:other': episodes, 'movie:test': episodes };
    const result = doc => Array.from(window.releaseCards(doc, feed, cache), e => e.url);
    assert.deepEqual(result(local), ['/bolum/show-1-3-sezon-1-bolum', '/bolum/show-1-2-sezon-10-bolum']);
    const remote = window.cleanDoc({items: {'tv:show-1:2:10': {watched: true}}});
    assert.deepEqual(result(window.mergeDocs(local, remote)), ['/bolum/show-1-3-sezon-1-bolum']);
    remote.items['tv:show-1:3:1'] = {pos: 42, dur: 3000};
    assert.deepEqual(result(window.mergeDocs(local, remote)), []);
    assert.deepEqual(result(window.mergeDocs(local, {items: {}, list: {[key]: {ts: 2, on: false}}})), []);
});

test('home row merges devices, sorts by recency and drops completed or estimated items', () => {
    const item = (pos, ts, extra = {}) => ({ title: 'Film & <test>', url: '/film/test', pos, dur: 1000, seen: ts, ts, ...extra });
    const window = {};
    window.parent = window.top = window;
    const ctx = { window, location: { origin: site },
        local: { 'movie:film': item(450, 3), 'tv:done': item(900, 6), 'tv:short': item(29, 7) },
        remote: { 'movie:film': item(300, 1), 'tv:estimate': item(100, 8, { est: true }),
            'tv:episode': item(600, 5, { watched: true, url: '/bolum/test' }) } };
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) + `
        own = cleanDoc({items: local});
        others = cleanDoc({items: remote});
        window.cards = continueItems().map(continueCard);
    })();`, ctx);
    const cards = ctx.window.cards;
    assert.equal(cards.length, 2);
    assert.match(cards[0], /href="\/bolum\/test"/);
    assert.match(cards[1], /45.00%/);
    assert.match(cards[1], /Film &amp; &lt;test&gt;/);
});

test('embedded video only accepts seek from its Dizipal parent', () => {
    const sent = [], events = {};
    const parent = { postMessage: m => sent.push(m) };
    const addEventListener = (name, fn) => { events[name] = fn; };
    let onMutation, removed = 0;
    const document = { addEventListener, querySelectorAll: () => [],
        getElementById: id => id === 'nogay-notf' ? { remove() { removed++; } } : null };
    vm.runInNewContext(src, { location: { origin }, MutationObserver: class {
        constructor(fn) { onMutation = fn; }
        observe() {}
    }, window: { parent, top: parent, addEventListener }, document });
    const video = { tagName: 'VIDEO', duration: 6000, currentTime: 50, paused: false };
    events.message({ source: parent, origin: site + '.example', data: { dp: 'hello' } });
    events.message({ source: {}, origin: site, data: { dp: 'hello' } });
    assert.equal(events.playing, undefined);
    assert.equal(onMutation, undefined);
    assert.equal(sent.length, 0);
    events.message({ source: parent, origin: site, data: { dp: 'hello' } });
    assert.deepEqual(sent.map(m => m.dp), ['bound']);
    assert.equal(removed, 1);
    onMutation();
    assert.equal(removed, 2);
    events.playing({ target: video });
    assert.equal(sent.at(-1).time, 50);
    const data = { dp: 'seek', time: 3000 };
    events.message({ source: parent, origin: 'https://other.example', data });
    assert.equal(video.currentTime, 50);
    events.message({ source: parent, origin: site, data });
    assert.equal(video.currentTime, 3000);
    video.paused = true;
    events.pause({ target: video });
    assert.equal(sent.at(-1).paused, true);
});

test('unrelated top pages do not initialize storage, DOM or network', () => {
    const window = {};
    window.parent = window.top = window;
    for (const origin of ['https://other.example', site + '.example', 'https://formationfeed.net']) {
        vm.runInNewContext(src, { window, location: { origin },
            get GM() { throw Error('unexpected GM access'); } });
    }
});

test('script runs only on Dizipal and known player domains', () => {
    const rules = [...src.matchAll(/^\/\/ @(?:match|include)\s+(\S+)/gm)].map(m => m[1]);
    assert.equal(rules.length, 2);
    assert.equal(rules[1], '*://*.formationfeed.net/*');
    const re = new RegExp(rules[0].slice(1, -1));
    for (const url of [site + '/', 'https://www.dizipal1.com/bolum/x', 'http://dizipal.com:80/']) assert.match(url, re);
    for (const url of ['https://example.com/', site + '.example/', 'https://example.com/?u=' + site + '/']) assert.doesNotMatch(url, re);
    assert.equal(src.match(/@version\s+(\S+)/)[1], src.match(/var VERSION = '(.+)'/)[1]);
});

test('new remote progress seeks an open frame and failed seeks preserve the record', async () => {
    const sent = [], saved = [];
    const frame = { tagName: 'IFRAME', src: 'https://redirect.example/embed', closest: () => true,
        contentWindow: { postMessage: (m, destination) => sent.push({ ...m, destination }) } };
    let receive, onLoad;
    const ctx = {
        URL, location: { origin: site },
        document: { querySelectorAll: () => [frame], getElementById: () => null,
            addEventListener: (_, fn) => { onLoad = fn; } },
        window: { addEventListener: (_, fn) => { receive = fn; } },
        setTimeout() {}, clearTimeout() {}, capture: o => saved.push(o.pos)
    };
    // Keep real merge, pull and message handling. Stub network, DOM startup and disk writes.
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) + `
        meta = {key: 'tv:test'};
        save = async function () {};
        withGist = async () => mock;
        record = capture;
        window.pull = pull;
        bindPlayerMessages();
    })();`, ctx);
    const pull = async (pos, ts) => {
        const content = JSON.stringify({ items: { 'tv:test': { pos, ts, dur: 6000 } } });
        ctx.mock = { files: { 'dizipal-plus.phone.json': { content } } };
        await ctx.window.pull();
    };
    const report = time => receive({ source: frame.contentWindow, origin,
        data: { dp: 'position', time, duration: 6000, paused: true } });
    await pull(3200, 1);
    assert.deepEqual(sent, [{ dp: 'hello', autoplay: true, destination: '*' }]);
    await receive({ source: frame.contentWindow, origin: 'null', data: { dp: 'position', time: 80, duration: 6000 } });
    assert.equal(sent.length, 1);
    const pending = report(80);
    onLoad({ target: frame });
    await pending;
    assert.deepEqual(sent.map(m => m.dp), ['hello', 'hello']);
    await report(80);
    assert.equal(sent.at(-1).destination, origin);
    assert.equal(sent.at(-1).dp, 'seek');
    assert.equal(sent.at(-1).time, 3200);
    await report(3200);
    assert.deepEqual(saved, [3200]);
    await pull(450, 2);
    assert.equal(sent.at(-1).time, 450);
    for (const t of [3201, 3202, 3203, 3204]) await report(t);
    assert.deepEqual(saved, [3200]);
    await report(450);
    assert.deepEqual(saved, [3200, 450]);
    onLoad({ target: frame });
    assert.equal(sent.at(-1).dp, 'hello');
    await receive({ source: frame.contentWindow, origin: 'https://different.example',
        data: { wt: 'progress', time: 50, duration: 6000 } });
    assert.deepEqual(sent.at(-1), { wt: 'resume', time: 450, destination: 'https://different.example' });
});

test('starting playback joins the read in flight and does not wait for the write', async () => {
    const window = {}, calls = [], pending = [];
    window.parent = window.top = window;
    const values = { 'dp:token': '"t"', 'dp:gist': '"g"', 'dp:device': '"d"', 'dp:dirty': '"x"' };
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) + `
        Object.assign(window, {syncAll, pullSoon, remote: () => itemOf('tv:test')});
    })();`, { window, location: { origin: site }, setTimeout() {}, clearTimeout() {},
        document: { getElementById: () => null },
        GM: { getValue: async k => values[k], setValue: async (k, v) => { values[k] = v; },
            deleteValue: async k => { delete values[k]; }, listValues: async () => Object.keys(values),
            xmlHttpRequest: d => { calls.push(d.method); pending.push((status, body) =>
                d.onload({ status, responseHeaders: '', responseText: JSON.stringify(body) })); } } });
    const settle = () => new Promise(setImmediate);
    const gist = pos => ({ files: { 'dizipal-plus.phone.json': {
        content: JSON.stringify({ items: { 'tv:test': { pos, ts: pos, dur: 6000 } } }) } } });
    const sync = window.syncAll();
    let ready = false;
    const read = window.pullSoon().then(() => { ready = true; });
    await settle();
    assert.deepEqual(calls, ['GET']);
    assert.equal(ready, false);
    pending.shift()(200, gist(3200));
    await read;
    assert.equal(window.remote().pos, 3200);
    await settle();
    assert.deepEqual(calls, ['GET', 'PATCH']);
    await window.pullSoon();
    assert.deepEqual(calls, ['GET', 'PATCH']);
    pending.shift()(200, {});
    assert.equal(await sync, true);
    // A failed read must release the waiter and must not block the next one.
    const failed = window.syncAll();
    const waiting = window.pullSoon();
    await settle();
    pending.shift()(500, {});
    await waiting;
    assert.equal(await failed, false);
    const next = window.syncAll();
    await settle();
    assert.equal(calls.at(-1), 'GET');
    pending.shift()(200, gist(3300));
    assert.equal(await next, true);
    assert.equal(window.remote().pos, 3300);
});

test('progress uploads wait a minute while urgent ones go out at once', async () => {
    const window = {}, timers = [], calls = [];
    window.parent = window.top = window;
    const values = { 'dp:token': '"t"', 'dp:gist': '"g"', 'dp:device': '"d"', 'dp:dirty': '"x"' };
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) + `
        window.pushLater = pushLater;
    })();`, { window, location: { origin: site }, document: { getElementById: () => null },
        setTimeout: (fn, ms) => ms === 2000 ? 0 : timers.push(ms), clearTimeout() {},
        GM: { getValue: async k => values[k], setValue: async (k, v) => { values[k] = v; },
            deleteValue: async k => { delete values[k]; }, listValues: async () => Object.keys(values),
            xmlHttpRequest: d => { calls.push(d.method); d.onload({ status: 200, responseHeaders: '', responseText: '{}' }); } } });
    window.pushLater(true);
    await new Promise(setImmediate);
    assert.deepEqual(calls, ['PATCH']);
    window.pushLater(false);
    window.pushLater(false);
    assert.equal(timers.length, 1);
    assert.ok(timers[0] > 58000 && timers[0] <= 60000, String(timers[0]));
});

test('an unreachable player warns without hiding sync state and shows its redirected host', async () => {
    const texts = {}, timers = [];
    const el = id => ({ set textContent(v) { texts[id] = v; }, get textContent() { return texts[id]; } });
    const pill = { className: '', lastChild: el('pill') }, status = el('status');
    const frame = { tagName: 'IFRAME', src: 'https://redirect.example/embed', isConnected: true, closest: () => true,
        contentWindow: { postMessage() {} } };
    let receive, onLoad;
    const window = { addEventListener: (_, fn) => { receive = fn; } };
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) + `
        meta = {key: 'tv:test'};
        Object.assign(window, {setPill, frameHost, playerLink});
        bindPlayerMessages();
    })();`, { window, URL, location: { origin: site, href: site + '/' },
        document: { querySelectorAll: () => [frame], addEventListener: (_, fn) => { onLoad = fn; },
            getElementById: id => id === 'dp-pill' ? pill : id === 'dp-status' ? status : null },
        setTimeout: (fn, ms) => ms === 15000 ? timers.push(fn) : 0, clearTimeout() {} });
    const send = data => receive({ source: frame.contentWindow, origin, data });
    window.setPill('ok', 'Kaydedildi');
    timers.pop()();
    window.setPill('ok', 'Eşitlendi');
    assert.equal(texts.pill, 'Oynatıcıya bağlanılamadı');
    assert.match(texts.status, /^Eşitlendi · Oynatıcıya bağlanılamadı/);
    window.setPill('bad', 'Ağ hatası');
    assert.equal(texts.pill, 'Ağ hatası');
    window.setPill('ok', 'Eşitlendi');
    assert.equal(window.frameHost(frame), 'redirect.example');
    await send({ unrelated: true });
    assert.equal(window.frameHost(frame), 'redirect.example → cdn.new-player.example');
    assert.equal(texts.pill, 'Oynatıcıya bağlanılamadı');
    await send({ dp: 'bound' });
    assert.equal(texts.pill, 'Eşitlendi');
    assert.equal(window.playerLink(), 'var');
    // A frame without an address is waiting for the cover click, not failing.
    frame.src = '';
    onLoad({ target: frame });
    assert.equal(timers.length, 0);
    assert.equal(window.frameHost(frame), 'boş');
});

test('embedded autoplay clicks a delayed player button once and leaves paused media alone', () => {
    for (const alreadyPlayed of [false, true]) {
        let mounted = false, attempts = 0, notify = 0, update, retry;
        const video = { paused: true, played: {length: alreadyPlayed ? 1 : 0} };
        const button = {
            getClientRects: () => [1],
            closest: selector => selector.startsWith('#vplayer') ? {querySelector: () => video} : null,
            click() { attempts++; }
        };
        const window = {};
        window.parent = window.top = window;
        const document = {
            addEventListener() {}, removeEventListener() {},
            querySelectorAll: selector => mounted && selector.includes('.jw-icon-display') ? [button] : []
        };
        vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) +
            'window.start = enableAutoplay; })();', {
            window, document, location: { origin: site },
            MutationObserver: class {
                constructor(fn) { update = fn; }
                observe() {}
                disconnect() {}
            },
            getComputedStyle: () => ({visibility: 'visible'}),
            setTimeout(fn, ms) { if (ms === 1200) retry = fn; else if (ms === 100) fn(); return 1; },
            clearTimeout() {}
        });
        window.start(true, () => notify++);
        mounted = true;
        update();
        if (retry) retry();
        update();
        assert.equal(attempts, alreadyPlayed ? 0 : 1);
        assert.equal(notify, attempts);
    }
});

test('autoplay retries muted only on permission denial and respects manual pause', async () => {
    const window = {};
    window.parent = window.top = window;
    vm.runInNewContext(src.slice(0, src.lastIndexOf('    if (document.readyState')) +
        'window.start = playOnce; })();', { window, location: { origin: site } });
    const attempts = [];
    const v = { paused: true, muted: false, played: {length: 0}, async play() {
        attempts.push(this.muted);
        if (!this.muted) throw {name: 'NotAllowedError'};
        this.played.length = 1;
    }};
    await window.start(v);
    await window.start(v);
    assert.equal(v.playsInline, true);
    assert.deepEqual(attempts, [false, true]);
    v.played.length = 0;
    v.muted = false;
    v.play = async () => { attempts.push(v.muted); throw {name: 'AbortError'}; };
    await window.start(v);
    assert.deepEqual(attempts, [false, true, false]);
});
