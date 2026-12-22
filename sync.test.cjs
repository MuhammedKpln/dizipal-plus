const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(__dirname + '/dizipal-televisorium.user.js', 'utf8');
const origin = 'https://formationfeed.net';
const site = 'https://dizipal123.com';

test('embedded video only accepts seek from its Dizipal parent', () => {
    const sent = [], events = {};
    const parent = { postMessage: m => sent.push(m) };
    const addEventListener = (name, fn) => { events[name] = fn; };
    vm.runInNewContext(src, { location: { hostname: 'formationfeed.net' },
        window: { parent, addEventListener }, document: { addEventListener } });
    const video = { tagName: 'VIDEO', duration: 6000, currentTime: 50, paused: false };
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

test('new remote progress seeks an open frame and failed seeks preserve the record', async () => {
    const sent = [], saved = [];
    const frame = { src: origin + '/i?v=test', contentWindow: { postMessage: m => sent.push(m) } };
    let receive;
    const ctx = {
        URL, location: { hostname: 'dizipal123.com' },
        document: { querySelectorAll: () => [frame], getElementById: () => null },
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
    await report(80);
    assert.equal(sent.at(-1).time, 3200);
    await report(3200);
    assert.deepEqual(saved, [3200]);
    await pull(450, 2);
    assert.equal(sent.at(-1).time, 450);
    for (const t of [3201, 3202, 3203, 3204]) await report(t);
    assert.deepEqual(saved, [3200]);
    await report(450);
    assert.deepEqual(saved, [3200, 450]);
});
