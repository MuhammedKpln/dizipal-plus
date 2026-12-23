const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const read = name => require('node:fs').readFileSync(__dirname + '/' + name, 'utf8');
const src = read('dizipal-televisorium.user.js');
const player = read('dizipal-player.user.js');
// Exposes a function of the player script without starting it.
const playerWith = expose => player.replace('    bindEmbeddedVideo();\n', '    ' + expose + '\n');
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
    vm.runInNewContext(player, { location: { origin }, MutationObserver: class {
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
    assert.equal(sent.length, 1);
    assert.equal(sent[0].dp, 'bound');
    assert.equal(sent[0].version, player.match(/@version\s+(\S+)/)[1]);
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
        for (const script of [src, player]) {
            vm.runInNewContext(script, { window, location: { origin },
                get GM() { throw Error('unexpected GM access'); } });
        }
    }
});

test('neither script asks to run on every site and the player has no privileges', () => {
    const rules = s => [...s.matchAll(/^\/\/ @(?:match|include)\s+(\S+)/gm)].map(m => m[1]);
    const dizipalRule = rules(src)[0];
    assert.deepEqual(rules(src), [dizipalRule]);
    assert.deepEqual(rules(player), ['https://formationfeed.net/*', dizipalRule]);
    const re = new RegExp(dizipalRule.slice(1, -1));
    for (const url of [site + '/', 'https://www.dizipal1.com/bolum/x', 'http://dizipal.com:80/']) assert.match(url, re);
    for (const url of ['https://example.com/', site + '.example/', 'https://example.com/?u=' + site + '/']) assert.doesNotMatch(url, re);
    assert.deepEqual([...player.matchAll(/^\/\/ @grant\s+(\S+)/gm)].map(m => m[1]), ['none']);
    for (const s of [src, player]) assert.equal(s.match(/@version\s+(\S+)/)[1], s.match(/var VERSION = '(.+)'/)[1]);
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
        setTimeout() {}, capture: o => saved.push(o.pos)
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

test('embedded autoplay clicks a delayed player button once and leaves paused media alone', () => {
    for (const alreadyPlayed of [false, true]) {
        let mounted = false, attempts = 0, notify = 0, update, retry;
        const video = { paused: true, played: {length: alreadyPlayed ? 1 : 0} };
        const button = {
            getClientRects: () => [1],
            closest: selector => selector.startsWith('#vplayer') ? {querySelector: () => video} : null,
            click() { attempts++; }
        };
        const window = { parent: {} };
        window.top = window.parent;
        const document = {
            addEventListener() {}, removeEventListener() {},
            querySelectorAll: selector => mounted && selector.includes('.jw-icon-display') ? [button] : []
        };
        vm.runInNewContext(playerWith('window.start = enableAutoplay;'), {
            window, document, location: { origin: site },
            MutationObserver: class {
                constructor(fn) { update = fn; }
                observe() {}
                disconnect() {}
            },
            getComputedStyle: () => ({visibility: 'visible'}),
            setTimeout(fn, ms) { if (ms === 1200) retry = fn; return 1; },
            clearTimeout() {}
        });
        window.start(() => notify++);
        mounted = true;
        update();
        if (retry) retry();
        update();
        assert.equal(attempts, alreadyPlayed ? 0 : 1);
        assert.equal(notify, attempts);
    }
});

test('autoplay retries muted only on permission denial and respects manual pause', async () => {
    const window = { parent: {} };
    window.top = window.parent;
    vm.runInNewContext(playerWith('window.start = playOnce;'), { window, location: { origin: site } });
    // Both scripts carry the same helper because they install separately.
    const body = s => s.slice(s.indexOf('    async function playOnce('), s.indexOf('\n    }\n', s.indexOf('    async function playOnce(')));
    assert.equal(body(src), body(player));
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
