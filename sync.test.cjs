const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(__dirname + '/dizipal-televisorium.user.js', 'utf8');
const origin = 'https://cdn.new-player.example:8443';
const site = 'https://dizipal123.com';

test('embedded video only accepts seek from its Dizipal parent', () => {
    const sent = [], events = {};
    const parent = { postMessage: m => sent.push(m) };
    const addEventListener = (name, fn) => { events[name] = fn; };
    vm.runInNewContext(src, { location: { origin },
        window: { parent, top: parent, addEventListener }, document: { addEventListener, querySelectorAll: () => [] } });
    const video = { tagName: 'VIDEO', duration: 6000, currentTime: 50, paused: false };
    events.message({ source: parent, origin: site + '.example', data: { dp: 'hello' } });
    events.message({ source: {}, origin: site, data: { dp: 'hello' } });
    assert.equal(events.playing, undefined);
    assert.equal(sent.length, 0);
    events.message({ source: parent, origin: site, data: { dp: 'hello' } });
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

test('new remote progress seeks an open frame and failed seeks preserve the record', async () => {
    const sent = [], saved = [];
    const frame = { tagName: 'IFRAME', src: 'https://redirect.example/embed',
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
    assert.deepEqual(sent, [{ dp: 'hello', destination: '*' }]);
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
