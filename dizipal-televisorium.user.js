// ==UserScript==
// @name         Televisorium Sync · Dizipal
// @namespace    televisorium.dizipal
// @version      3.6.2
// @description  Shows new episodes of followed shows, resumes playback, removes ads and syncs progress and watchlists via a secret GitHub Gist on desktop and iOS.
// @author       dizipal-sync
// @include      /^https?:\/\/([a-z0-9-]+\.)*dizipal[a-z0-9-]*\.com(:[0-9]+)?\/.*$/
// @match        *://*.formationfeed.net/*
// @inject-into  content
// @updateURL    https://raw.githubusercontent.com/MuhammedKpln/dizipal-plus/refs/heads/main/dizipal-televisorium.user.js
// @downloadURL  https://raw.githubusercontent.com/MuhammedKpln/dizipal-plus/refs/heads/main/dizipal-televisorium.user.js
// @run-at       document-start
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_listValues
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.listValues
// @grant        GM.deleteValue
// @grant        GM.xmlHttpRequest
// @connect      api.github.com
// ==/UserScript==

(function () {
    'use strict';

    var VERSION = '3.6.2';
    var dizipal = /^https?:\/\/([a-z0-9-]+\.)*dizipal[a-z0-9-]*\.com(:[0-9]+)?$/;
    // Yeni bir oynatıcı sağlayıcısı için yukarıya @match satırı eklemek yeterli.
    // Yalnızca üst sayfanın doğrudan çocukları komut bekler. Depo ve GitHub orada başlamaz.
    if (window.parent !== window && window.parent === window.top) bindEmbeddedVideo();
    if (!dizipal.test(location.origin)) return;

    // DOM değişiklikleri art arda gelir. Hepsi için bekleme süresinde tek çalıştırma yeter.
    function throttle(fn, ms) {
        var waiting = false;
        return function () {
            if (waiting) return;
            waiting = true;
            setTimeout(function () { waiting = false; fn(); }, ms);
        };
    }

    function bindEmbeddedVideo() {
        var host = '', video, last = 0, autoplayEnabled = false;
        function send() {
            if (!host || !video || video.seeking || !(video.duration >= 120) || !isFinite(video.duration)) return;
            last = Date.now();
            window.parent.postMessage({ dp: 'position', time: video.currentTime,
                duration: video.duration, paused: video.paused }, host);
        }
        window.addEventListener('message', function (ev) {
            if (ev.source !== window.parent || !dizipal.test(ev.origin)) return;
            var d = ev.data;
            if (!d) return;
            if (d.dp === 'hello' && !host) {
                host = ev.origin;
                watchBonusOverlay();
                ['playing', 'pause', 'seeked', 'timeupdate'].forEach(function (name) {
                    document.addEventListener(name, report, true);
                });
                // Üst sayfa eşitlemeyi başlatana kadar video oynamaya başlamış olabilir.
                var playing = Array.prototype.find.call(document.querySelectorAll('video'), function (v) {
                    return !v.paused && v.duration >= 120 && isFinite(v.duration);
                });
                if (playing) report({ target: playing, type: 'playing' });
            }
            // Geliştirici paneli bu yanıttan betiğin oynatıcıda çalıştığını anlar.
            if (d.dp === 'hello' && host === ev.origin) window.parent.postMessage({ dp: 'bound' }, host);
            if (d.dp === 'hello' && d.autoplay && !autoplayEnabled && host === ev.origin) {
                autoplayEnabled = true;
                enableAutoplay(true, function () {
                    window.parent.postMessage({ dp: 'play-click' }, host);
                });
            }
            if (d.dp === 'seek' && host === ev.origin && video && Number.isFinite(d.time) &&
                d.time >= 0 && d.time < video.duration) video.currentTime = d.time;
        });
        function report(ev) {
            var v = ev.target;
            if (v.tagName !== 'VIDEO' || !(v.duration >= 120)) return;
            if (v.paused && video !== v && !v.currentTime) return;
            video = v;
            if (ev.type !== 'timeupdate' || Date.now() - last >= 10000) send();
        }
        // Bazı yöneticiler betiği iframe yükleme olayından sonra başlatır.
        if (document.referrer) {
            var ref = new URL(document.referrer).origin;
            if (dizipal.test(ref)) window.parent.postMessage({ dp: 'ready' }, ref);
        }
    }

    // ---- Depolama -------------------------------------------------------
    // Userscripts (iOS) yalnızca asenkron GM.* sunar. localStorage bilerek
    // kullanılmaz: site oradaki GitHub anahtarını okuyabilir.
    var store = (function () {
        var m = (typeof GM === 'object' && GM) ? GM : null;
        if (m && typeof m.getValue === 'function' && typeof m.setValue === 'function') {
            return {
                kind: 'GM.*',
                raw: function (k) { return Promise.resolve(m.getValue(k)); },
                put: function (k, s) { return Promise.resolve(m.setValue(k, s)); },
                del: function (k) { return Promise.resolve(m.deleteValue(k)); },
                keys: function () { return Promise.resolve(m.listValues()); }
            };
        }
        if (typeof GM_getValue === 'function' && typeof GM_setValue === 'function') {
            return {
                kind: 'GM_*',
                raw: async function (k) { return GM_getValue(k); },
                put: async function (k, s) { return GM_setValue(k, s); },
                del: async function (k) { return GM_deleteValue(k); },
                keys: async function () { return GM_listValues(); }
            };
        }
        return null;
    })();
    async function load(k, def) {
        try {
            var v = await store.raw('dp:' + k);
            return (v === undefined || v === null || v === '') ? def : JSON.parse(v);
        } catch (e) { return def; }
    }
    function save(k, v) { return store.put('dp:' + k, JSON.stringify(v)); }
    function drop(k) { return store.del('dp:' + k); }

    // 3.0 öncesi sürümler Nextcloud kullanıcı adını ve parolasını saklıyordu.
    async function purgeOldSyncData(keys) {
        try {
            var old = [];
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf('tvs:') === 0) old.push(k);
            }
            old.forEach(function (x) { localStorage.removeItem(x); });
        } catch (e) { /* noop */ }
        try {
            for (var j = 0; j < keys.length; j++) {
                if (/^(settings|log|itemCache|resume|nowWatching|wl_.*)$/.test(keys[j])) await store.del(keys[j]);
            }
        } catch (e) { /* noop */ }
    }

    // ---- Veri modeli ----------------------------------------------------
    // Her cihaz Gist'te yalnızca kendi dosyasını yazar; okurken hepsi birleşir.
    var MAX_ITEMS = 1000, MAX_LIST = 500;
    var FILE_RE = /^dizipal-plus\.[a-z0-9]+\.json$/;
    var own = emptyDoc();     // bu cihazın kayıtları
    var others = emptyDoc();  // Gist'ten okunan birleşik kayıtlar

    function emptyDoc() { return { v: 1, items: {}, list: {} }; }
    function num(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x : 0; }
    function str(x, n) { return typeof x === 'string' ? x.slice(0, n) : ''; }
    function safePath(u) { return /^\/(?![\/\\])/.test(u || '') ? u : ''; }

    function cleanDoc(d) {
        var out = emptyDoc();
        if (!d || typeof d !== 'object') return out;
        Object.keys(d.items || {}).forEach(function (k) {
            var e = d.items[k];
            if (!/^(tv|movie):/.test(k) || !e || typeof e !== 'object') return;
            out.items[k] = {
                title: str(e.title, 120), url: safePath(str(e.url, 200)), poster: str(e.poster, 300),
                pos: num(e.pos), dur: num(e.dur), watched: e.watched === true, est: e.est === true,
                ts: num(e.ts), seen: Math.max(num(e.seen), num(e.ts))
            };
        });
        Object.keys(d.list || {}).forEach(function (k) {
            var e = d.list[k];
            if (!/^(tv|movie):/.test(k) || !e || typeof e !== 'object') return;
            out.list[k] = { title: str(e.title, 120), url: safePath(str(e.url, 200)), on: e.on === true,
                ts: num(e.ts), baseline: num(e.baseline) };
        });
        return out;
    }
    // Gerçek konum tahmini her zaman yener; aynı türde en yeni kayıt kazanır.
    function pickItem(a, b) {
        if (!a) return b;
        if (!b) return a;
        var w = a.est !== b.est ? (a.est ? b : a) : (b.ts > a.ts ? b : a);
        return Object.assign({}, w, { seen: Math.max(a.seen || 0, b.seen || 0) });
    }
    function pickList(a, b) { return !a ? b : (!b ? a : (b.ts > a.ts ? b : a)); }
    function mergeDocs(a, b) {
        var out = emptyDoc();
        [a, b].forEach(function (d) {
            Object.keys(d.items).forEach(function (k) { out.items[k] = pickItem(out.items[k], d.items[k]); });
            Object.keys(d.list).forEach(function (k) { out.list[k] = pickList(out.list[k], d.list[k]); });
        });
        return out;
    }
    function trim(map, max, field) {
        var ks = Object.keys(map);
        if (ks.length <= max) return;
        ks.sort(function (x, y) { return map[y][field] - map[x][field]; });
        ks.slice(max).forEach(function (k) { delete map[k]; });
    }
    // own ve others yerinde değişmez, hep yenisiyle değiştirilir. Sonuç salt okunurdur.
    var mergedDoc = null, mergedOwn = null, mergedOthers = null;
    function mergedAll() {
        if (mergedOwn !== own || mergedOthers !== others) {
            mergedDoc = mergeDocs(others, own);
            mergedOwn = own;
            mergedOthers = others;
        }
        return mergedDoc;
    }
    function itemOf(key) { return pickItem(others.items[key], own.items[key]); }
    function listOf(key) { return pickList(others.list[key], own.list[key]); }

    // Depo işlemleri sırayla çalışır; başka sekmenin yazdıkları korunur.
    var chain = Promise.resolve();
    function enqueue(fn) {
        var p = chain.then(fn);
        chain = p.catch(function () { /* noop */ });
        return p;
    }
    function persist(patch) {
        own = mergeDocs(own, patch);
        if (!store) return Promise.resolve();
        return enqueue(async function () {
            var doc = mergeDocs(cleanDoc(await load('own', null)), patch);
            trim(doc.items, MAX_ITEMS, 'seen');
            trim(doc.list, MAX_LIST, 'ts');
            await save('own', doc);
            await save('dirty', Date.now() + ':' + Math.random());
            own = mergeDocs(doc, emptyDoc());
        });
    }

    // ---- Günlük ---------------------------------------------------------
    // Yalnızca bu cihazda durur, Gist'e gönderilmez.
    var MAX_LOG = 200;
    var logs = [], logNew = [], logTimer = null;
    function log(level, msg) {
        var l = { t: Date.now(), l: level, m: String(msg).slice(0, 300) };
        logs.push(l);
        if (logs.length > MAX_LOG) logs.shift();
        if (!store) return;
        logNew.push(l);
        if (!logTimer) logTimer = setTimeout(flushLog, 2000);
    }
    function flushLog() {
        clearTimeout(logTimer);
        logTimer = null;
        var add = logNew;
        logNew = [];
        if (!add.length) return;
        enqueue(async function () { await save('log', (await load('log', [])).concat(add).slice(-MAX_LOG)); })
            .catch(function () { /* noop */ });
    }
    function clearLog() {
        logs = [];
        logNew = [];
        if (store) enqueue(function () { return drop('log'); }).catch(function () { /* noop */ });
    }

    // ---- GitHub Gist ----------------------------------------------------
    var gmXhr = (typeof GM === 'object' && GM && typeof GM.xmlHttpRequest === 'function')
        ? function (d) { return GM.xmlHttpRequest(d); }
        : (typeof GM_xmlhttpRequest === 'function' ? function (d) { return GM_xmlhttpRequest(d); } : null);
    var canSync = !!(store && gmXhr);

    function header(r, name) {
        var m = String(r.responseHeaders || '').match(new RegExp('^' + name + ':\\s*(.+)$', 'im'));
        return m ? m[1].trim() : '';
    }
    async function api(method, path, body) {
        var token = await load('token', '');
        if (!token) throw new Error('GitHub anahtarı girilmemiş.');
        var wait = (await load('retryAt', 0)) - Date.now();
        if (wait > 0) throw new Error('GitHub sınırı, ' + Math.ceil(wait / 60000) + ' dk sonra denenecek.');
        var t0 = Date.now();
        var name = method + ' ' + path.split('?')[0].replace(/(\/gists\/).*(.{6})$/, '$1…$2');
        var r = await new Promise(function (resolve, reject) {
            var fail = function () {
                log('hata', name + ' → ağ hatası · ' + (Date.now() - t0) + ' ms'); reject(new Error('Ağ hatası, sonra yeniden denenecek.')); };
            var p = gmXhr({
                method: method,
                url: 'https://api.github.com' + path,
                headers: {
                    'Accept': 'application/vnd.github+json',
                    'Authorization': 'Bearer ' + token,
                    'Content-Type': 'application/json'
                },
                data: body ? JSON.stringify(body) : undefined,
                timeout: 20000,
                onload: resolve, onerror: fail, ontimeout: fail, onabort: fail
            });
            if (p && typeof p.catch === 'function') p.catch(fail);
        });
        log(r.status >= 200 && r.status < 300 ? 'bilgi' : 'hata', name + ' → ' + r.status + ' · ' + (Date.now() - t0) + ' ms');
        if (r.status >= 200 && r.status < 300) return r.responseText ? JSON.parse(r.responseText) : null;
        var err;
        if (r.status === 401) err = new Error('GitHub anahtarı geçersiz ya da süresi dolmuş.');
        else if (r.status === 403 || r.status === 429) {
            var after = parseInt(header(r, 'retry-after'), 10) * 1000;
            var reset = header(r, 'x-ratelimit-remaining') === '0' ? parseInt(header(r, 'x-ratelimit-reset'), 10) * 1000 - Date.now() : 0;
            var limited = r.status === 429 || after > 0 || reset > 0;
            await save('retryAt', Date.now() + Math.max(60000, after || 0, reset || 0));
            err = new Error(limited ? 'GitHub sınırına ulaşıldı, sonra yeniden denenecek.' : 'Anahtarın Gists yazma izni yok.');
        } else err = new Error('GitHub hatası: HTTP ' + r.status);
        err.status = r.status;
        throw err;
    }

    async function deviceFile() {
        var id = await load('device', '');
        if (!id) {
            id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
            await save('device', id);
        }
        return 'dizipal-plus.' + id + '.json';
    }
    async function findOrCreateGist() {
        var id = await load('gist', '');
        if (id) return id;
        var hits = [];
        for (var page = 1; page <= 10; page++) {
            var l = await api('GET', '/gists?per_page=100&page=' + page + '&_=' + Date.now());
            hits = hits.concat(l.filter(function (g) { return Object.keys(g.files || {}).some(function (f) { return FILE_RE.test(f); }); }));
            if (l.length < 100) break;
        }
        hits.sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; });
        if (hits.length) id = hits[0].id;
        else {
            var files = {};
            files[await deviceFile()] = { content: JSON.stringify(own) };
            id = (await api('POST', '/gists', { description: 'Dizipal Plus izleme senkronu', public: false, files: files })).id;
        }
        await save('gist', id);
        return id;
    }
    async function withGist(fn) {
        try { return await fn(await findOrCreateGist()); } catch (e) {
            if (e.status !== 404) throw e;
            await drop('gist'); // Gist silinmiş: yeniden bul ya da oluştur
            await save('dirty', 'recreate:' + Date.now());
            return fn(await findOrCreateGist());
        }
    }

    var lastPull = 0, lastPush = 0, deviceCount = 0;
    async function pull() {
        var g = await withGist(function (id) { return api('GET', '/gists/' + id + '?_=' + Date.now()); });
        var merged = emptyDoc(), n = 0;
        Object.keys(g.files || {}).forEach(function (f) {
            if (!FILE_RE.test(f)) return;
            n++;
            try { merged = mergeDocs(merged, cleanDoc(JSON.parse(g.files[f].content))); } catch (e) { log('hata', 'Bozuk cihaz dosyası atlandı: ' + f.slice(-11)); }
        });
        var before = meta && itemOf(meta.key);
        others = merged;
        var current = meta && itemOf(meta.key);
        if (current && !current.est && current.pos >= 30 && (!before || before.est || current.ts > before.ts)) {
            if (activeVideo && activeVideo.__dpReady()) activeVideo.__dpResume(current);
            else if (!activeVideo && resumeFrame) resumeFrame(current);
        }
        deviceCount = n;
        lastPull = Date.now();
        await save('others', others);
        log('bilgi', 'Okundu: ' + n + ' cihaz, ' + Object.keys(others.items).length + ' kayıt');
    }
    async function push() {
        var mark = await load('dirty', '');
        if (!mark) return;
        lastPush = Date.now();
        var name = await deviceFile();
        await withGist(async function (id) {
            var files = {};
            files[name] = { content: JSON.stringify(cleanDoc(await load('own', null))) };
            return api('PATCH', '/gists/' + id, { files: files });
        });
        // Gönderim sırasında yeni kayıt geldiyse işaret kalsın.
        if (await load('dirty', '') === mark) await drop('dirty');
    }

    var netChain = Promise.resolve();
    function net(fn, okMsg) {
        if (!canSync) return Promise.resolve(false);
        var p = netChain.then(async function () {
            await chain;
            if (!(await load('token', ''))) return false;
            try {
                await fn();
                setPill('ok', okMsg + ' · ' + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
                return true;
            } catch (e) {
                log('hata', e.message);
                setPill('bad', e.message);
                return false;
            } finally { refreshUi(); }
        });
        netChain = p.catch(function () { /* noop */ });
        return p;
    }
    var pulling = null;
    function syncAll() {
        var done, pulled = pulling = new Promise(function (r) { done = r; });
        var finish = function () { if (pulling === pulled) pulling = null; done(); };
        var p = net(async function () {
            try { await pull(); } finally { finish(); }
            await push();
        }, 'Eşitlendi');
        p.then(finish, finish);
        return p;
    }
    // Yalnızca okumayı bekler. Yoldaki okuma varsa yenisini başlatmaz, yazmayı da beklemez.
    function pullSoon() {
        if (pulling) return pulling;
        if (Date.now() - lastPull < 10000) return Promise.resolve();
        syncAll();
        return pulling;
    }
    // Her gönderim bu cihazın tüm geçmişini yükler. Duraklatma ve sekme gizleme beklemez.
    var PUSH_EVERY = 60000;
    var pushTimer = null;
    function pushNow() {
        clearTimeout(pushTimer);
        pushTimer = null;
        return net(push, 'Kaydedildi');
    }
    function pushLater(urgent) {
        if (urgent) { pushNow(); return; }
        if (!pushTimer) pushTimer = setTimeout(pushNow, Math.max(0, lastPush + PUSH_EVERY - Date.now()));
    }

    // ---- Sayfa bilgisi --------------------------------------------------
    function extractMeta() {
        var parts = location.pathname.split('/').filter(Boolean);
        var type = { film: 'movie', bolum: 'episode', dizi: 'series' }[parts[0]] || (parts.length ? 'other' : 'home');
        var meta = { pageType: type, key: '', listKey: '', listUrl: '', title: '', label: '', url: location.pathname, poster: '' };
        if (!parts[1] || type === 'other') return meta;
        var h = document.querySelector(type === 'movie' ? '.film-title' : '.series-title') || document.querySelector('h1');
        var slug = parts[1];
        if (type === 'episode') {
            var m = slug.match(/^(.*)-(\d+)-sezon-(\d+)-bolum$/);
            if (m) {
                slug = m[1];
                meta.key = 'tv:' + slug + ':' + m[2] + ':' + m[3];
                meta.label = 'Sezon ' + m[2] + ' · Bölüm ' + m[3];
            } else meta.key = 'tv:' + slug;
        }
        if (type === 'movie') meta.key = 'movie:' + slug;
        meta.listKey = (type === 'movie' ? 'movie:' : 'tv:') + slug;
        meta.listUrl = (type === 'movie' ? '/film/' : '/dizi/') + slug;
        meta.title = (h ? h.textContent.trim().replace(/\s*\d+\.\s*Sezon\s*\d+\.\s*Bölüm.*$/i, '') : '') || slug.replace(/-/g, ' ');
        var og = document.querySelector('meta[property="og:image"]');
        meta.poster = og ? (og.getAttribute('content') || '') : '';
        return meta;
    }

    // ---- İzleme kaydı ---------------------------------------------------
    var meta = null;
    function makeRecord(o) {
        var prev = itemOf(meta.key);
        var now = Math.max(Date.now(), prev ? prev.seen + 1 : 0);
        var patch = emptyDoc();
        // Tahmin ya da baştan açılan bölüm, kayıtlı gerçek konumu ezmesin.
        var keep = !!prev && !prev.est && o.watched === undefined && (o.est || (o.pos < 30 && prev.pos >= 30));
        patch.items[meta.key] = keep ? Object.assign({}, prev, { seen: now }) : {
            title: (meta.title + (meta.label ? ' · ' + meta.label : '')).slice(0, 120),
            url: str(meta.url, 200), poster: str(meta.poster, 300),
            pos: Math.floor(o.pos || 0), dur: Math.floor(o.dur || 0),
            watched: o.watched === undefined ? !!(prev && prev.watched) : o.watched,
            est: !!o.est, ts: now, seen: now
        };
        return patch;
    }
    function record(o, urgent) {
        if (!meta || !meta.key) return;
        var patch = makeRecord(o), e = patch.items[meta.key];
        log('bilgi', 'Kayıt: ' + clock(o.pos || 0) + (o.est ? ' (tahmin)' : '') + (e.watched ? ' · izlendi' : '') +
            (!o.est && o.watched === undefined && e.pos !== Math.floor(o.pos || 0) ? ' · önceki konum korundu: ' + clock(e.pos) : ''));
        persist(patch).then(refreshUi, function (err) { log('hata', 'Depoya yazılamadı: ' + (err && err.message)); });
        pushLater(urgent);
    }

    var activeVideo = null, resumeFrame = null, realPlayer = false, playerMsgs = 0, estSecs = 0, frameInfo = '';
    var seekInfo = 'Komut gönderilmedi';
    function videoState(v) {
        var dur = isFinite(v.duration) ? v.duration : 0;
        if (dur && dur < 120) return null; // reklam ya da fragman
        var o = { pos: v.currentTime || 0, dur: dur };
        if (dur && o.pos >= dur * 0.9) { o.watched = true; o.pos = 0; }
        return o;
    }
    function bindVideo(v) {
        if (v.__dpBound) return;
        v.__dpBound = true;
        log('bilgi', 'Video bulundu');
        var ready = false, busy = false, lastSave = 0, done = false;
        function report(urgent) {
            if (!ready) return;
            var o = videoState(v);
            if (!o) return;
            if (o.watched) {
                if (done) return;
                done = true;
                urgent = true;
            } else done = false;
            lastSave = Date.now();
            record(o, urgent);
        }
        // Kayıtlı konum okunmadan yazma başlamaz; yoksa 0. saniye onu ezer.
        async function onPlay() {
            activeVideo = v;
            if (ready || busy) return;
            busy = true;
            await Promise.race([pullSoon(), new Promise(function (r) { setTimeout(r, 6000); })]);
            for (var i = 0; i < 20 && !(v.duration > 0); i++) await new Promise(function (r) { setTimeout(r, 500); });
            var it = itemOf(meta.key);
            var why = !it ? 'kayıt yok' : it.est ? 'kayıt tahmini' : it.pos < 30 ? 'kayıtlı konum 30 saniyeden kısa'
                : !(isFinite(v.duration) && v.duration >= 120) ? 'video süresi okunamadı ya da çok kısa'
                : it.pos >= v.duration * 0.9 ? 'bölüm sonuna gelinmiş' : Math.abs(v.currentTime - it.pos) < 10 ? 'video zaten orada' : '';
            if (why) log('bilgi', 'Devam edilmedi: ' + why);
            else {
                try {
                    v.currentTime = it.pos;
                    setPill('ok', 'Devam: ' + clock(it.pos));
                    log('bilgi', 'Devam edildi: ' + clock(it.pos));
                } catch (e) { log('hata', 'Video ileri sarılamadı: ' + e.message); }
            }
            ready = true;
            busy = false;
        }
        v.addEventListener('play', function () { log('bilgi', 'Video oynuyor'); onPlay(); });
        v.addEventListener('error', function () { log('hata', 'Video hatası, kod ' + (v.error ? v.error.code : '?')); });
        v.addEventListener('emptied', function () { log('bilgi', 'Video kaynağı değişti'); ready = false; done = false; });
        v.addEventListener('timeupdate', function () { if (Date.now() - lastSave > 10000) report(false); });
        v.addEventListener('pause', function () { report(true); });
        v.addEventListener('ended', function () { report(true); });
        v.__dpReady = function () { return ready; };
        v.__dpResume = function (it) {
            if (it.pos < v.duration * 0.9 && Math.abs(v.currentTime - it.pos) >= 10) {
                try { v.currentTime = it.pos; }
                catch (e) { log('hata', 'Video ileri sarılamadı: ' + e.message); }
            }
        };
        v.__dpState = function () { return ready ? videoState(v) : null; };
        if (!v.paused) onPlay();
    }
    // İlk oynatma girişimi dışında duraklatma ve ses kontrolü izleyicide kalır.
    async function playOnce(v) {
        if (!v.paused || v.ended || v.played.length) return;
        v.playsInline = true;
        try { await v.play(); }
        catch (err) {
            if (err.name !== 'NotAllowedError' || v.muted || !v.paused) return;
            v.muted = true;
            try { await v.play(); }
            catch (e) { v.muted = false; }
        }
    }

    function embeddedPlayButton() {
        // Merkezdeki ilk oynatma düğmesi. Kontrol çubuğunun oynat/duraklat düğmesine dokunma.
        var buttons = document.querySelectorAll(
            '.jw-state-idle .jw-icon-display, #vplayer .jw-display-icon-display .jw-icon-display,' +
            '#vplayer :is(button,[role="button"]):is([aria-label="Spela"],[aria-label="Play"],[aria-label="Oynat"]),' +
            '.video-js:not(.vjs-has-started) .vjs-big-play-button, .plyr:not(.plyr--playing) .plyr__control--overlaid[data-plyr="play"]'
        );
        for (var i = 0; i < buttons.length; i++) {
            var b = buttons[i];
            if (!b.getClientRects().length || b.disabled || getComputedStyle(b).visibility !== 'visible') continue;
            if (b.closest('a, #nogay-notf, .ad-container, .preroll-ad, .jw-flag-ads, .jw-controlbar, .jw-state-playing, .jw-state-paused, .jw-state-complete, [aria-disabled="true"]')) continue;
            return b;
        }
        return null;
    }

    function enableAutoplay(embedded, onClick) {
        var opened = false, clicked = false, fallbackTimer, stopped = false;
        function attempt() {
            if (stopped || document.hidden || fallbackTimer) return;
            if (!embedded && !opened) {
                var cover = document.querySelector('.player-cover-overlay');
                if (cover && cover.getClientRects().length && !cover.closest('a[href]')) {
                    opened = true;
                    cover.click();
                }
            }
            var videos = document.querySelectorAll('video:not(#prerollVideo)');
            if (embedded && !clicked) {
                var button = embeddedPlayButton();
                if (button) {
                    var player = button.closest('#vplayer, .jwplayer, .video-js, .plyr');
                    var media = player && player.querySelector('video');
                    if (media && (!media.paused || media.ended || media.played.length)) { stop(); return; }
                    clicked = true;
                    // Oynatıcıya kaynağı hazırlaması için zaman ver. Başlamazsa HTML5 yolunu dene.
                    fallbackTimer = setTimeout(function () { fallbackTimer = null; attempt(); }, 1200);
                    button.click();
                    onClick();
                    return;
                }
            }
            for (var i = 0; i < videos.length; i++) {
                var v = videos[i];
                if (v.closest('.preroll-ad, #nogay-notf, .ad-container')) continue;
                if (!v.getClientRects().length && !(embedded && v.closest('#vplayer, .jwplayer'))) continue;
                if (!embedded && videos.length > 1 && !v.closest('#mainPlayer,#playerContent,#videoContainer,.video-player-container')) continue;
                if (!(v.duration >= 120 && isFinite(v.duration)) && !(v.preload === 'none' && !v.readyState && (v.src || v.querySelector('source')))) continue;
                if (!v.paused || v.ended || v.played.length) { stop(); return; }
                if (!embedded || clicked) stop();
                if (!v.__dpTriedPlay) {
                    v.__dpTriedPlay = true;
                    playOnce(v);
                }
                return;
            }
        }
        function playing(ev) {
            if (ev.target.tagName === 'VIDEO' && ev.target.id !== 'prerollVideo' && ev.target.duration >= 120) stop();
        }
        function stop() {
            stopped = true;
            observer.disconnect();
            clearTimeout(fallbackTimer);
            document.removeEventListener('playing', playing, true);
            document.removeEventListener('visibilitychange', attempt);
            document.removeEventListener('loadedmetadata', attempt, true);
            document.removeEventListener('canplay', attempt, true);
            clearTimeout(timer);
        }
        var observer = new MutationObserver(throttle(attempt, 100));
        observer.observe(document, embedded ? {
            childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-label', 'src']
        } : { childList: true, subtree: true });
        var timer = setTimeout(stop, 60000);
        document.addEventListener('visibilitychange', attempt);
        document.addEventListener('playing', playing, true);
        document.addEventListener('loadedmetadata', attempt, true);
        document.addEventListener('canplay', attempt, true);
        attempt();
    }

    function findVideos() {
        if (!meta || !meta.key) return;
        var vs = document.querySelectorAll('video:not(#prerollVideo)');
        for (var i = 0; i < vs.length; i++) if (!vs[i].closest('.preroll-ad')) bindVideo(vs[i]);
    }

    function playerStarted() {
        var mc = document.getElementById('mainPlayer');
        if (mc && getComputedStyle(mc).display !== 'none') return true;
        var cover = document.querySelector('.player-cover-overlay');
        if (cover && cover.style.display === 'none') return true;
        var pc = document.getElementById('playerContent');
        return !!(pc && pc.querySelector('iframe'));
    }
    // Gömülü oynatıcı okunamıyorsa geçen süre tahmin olarak yazılır.
    function startEstimate() {
        setInterval(function () {
            if (activeVideo || realPlayer || document.hidden || !playerStarted()) return;
            if (!estSecs) log('bilgi', 'Oynatıcı okunamıyor, süre tahmin ediliyor · bağlantı: ' + playerLink());
            estSecs += 15;
            record({ pos: estSecs, dur: 0, est: true }, false);
        }, 15000);
    }
    // Video çoğunlukla başka siteden gömülü. Oynatıcı konumu 10 saniyede bir
    // {wt:'progress', time, duration, paused} mesajıyla bildirir ve
    // {wt:'resume', time} ile ileri sarılabilir. Eski PlayerJS biçimi de okunur.
    function readPlayerMessage(d) {
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return null; } }
        if (!d || typeof d !== 'object') return null;
        var js = typeof d.event === 'string' && /playerjs/i.test(d.event);
        var i = d.timeInfo && typeof d.timeInfo === 'object' ? d.timeInfo : d;
        var t = parseFloat(js ? d.position : (i.time !== undefined ? i.time : i.currentTime));
        var dur = parseFloat(i.duration);
        if (!isFinite(t) || t < 0 || (!js && !(dur > 0))) return null;
        return { t: t, dur: dur > 0 ? dur : NaN, stopped: js ? /pause|ended/.test(d.event) : d.paused === true };
    }
    function frameOf(win) {
        var fs = document.querySelectorAll('iframe');
        for (var i = 0; i < fs.length; i++) if (win && fs[i].contentWindow === win) return fs[i];
        return null;
    }
    // f.src yönlendirmeden önceki adrestir. Gerçek adres yalnızca çerçeve mesaj gönderirse bilinir.
    function frameHost(f) {
        var host = 'boş';
        try { if (f.src) host = new URL(f.src, location.href).hostname || 'boş'; } catch (e) { /* noop */ }
        var seen = f.__dpSeen && f.__dpSeen.src === f.src ? new URL(f.__dpSeen.origin).hostname : '';
        return seen && seen !== host ? host + ' → ' + seen : host;
    }
    // Betik oynatıcıda yalnızca bilinen alan adlarında çalışır.
    function playerLink() {
        var fs = document.querySelectorAll('iframe');
        for (var i = 0; i < fs.length; i++) if (fs[i].__dpBound) return 'var';
        return fs.length ? 'yok · iframe alan adı betikte tanımlı değil ya da uzantının izni yok' : 'iframe yok';
    }
    function bindPlayerMessages() {
        var frame = null, ready = false, busy = false, target = 0, tries = 0, last = 0, done = false;
        var playerOrigin = '', direct = null, duration = 0, generation = 0;
        var previousTime = -1, previousAt = 0, paused = false;
        function isPlayer(f) {
            var players = document.querySelectorAll('#playerContent iframe, #mainPlayer iframe, #videoContainer iframe, .video-player-container iframe');
            return !players.length || Array.prototype.indexOf.call(players, f) !== -1;
        }
        function hello(f) {
            // Yönlendirme sonrası alan adı bilinmeyebilir. İlk mesaj veri içermez.
            if (!f.contentWindow || !isPlayer(f)) return;
            var autoplay = !!f.closest('#mainPlayer,#playerContent,#videoContainer,.video-player-container') ||
                (f.clientWidth >= 240 && f.clientHeight >= 130 && document.querySelectorAll('iframe').length === 1);
            f.__dpBound = false;
            clearTimeout(f.__dpWait);
            if (autoplay) {
                setPlayerWarning('');
                // Kapak açılana kadar iframe boş olabilir. Adres gelince yükleme olayı yeniden dener.
                if (/^https?:/.test(f.src)) f.__dpWait = setTimeout(function () {
                    if (!f.isConnected || f.__dpBound || activeVideo) return;
                    log('hata', 'Betik oynatıcıya bağlanamadı · ' + frameHost(f));
                    if (!realPlayer) setPlayerWarning('Oynatıcıya bağlanılamadı');
                }, 15000);
            }
            f.contentWindow.postMessage({ dp: 'hello', autoplay: autoplay }, '*');
        }
        resumeFrame = function (it) {
            if (!frame || !frame.contentWindow || busy || !(it.pos < duration * 0.9)) return;
            ready = false;
            target = it.pos;
            tries = 0;
            seek();
            log('bilgi', 'Yeni konum oynatıcıya gönderildi: ' + clock(target));
        };
        function seek() {
            tries++;
            seekInfo = clock(target) + ' · doğrulama bekleniyor (' + tries + '/3)';
            if (direct === frame) {
                frame.contentWindow.postMessage({ dp: 'seek', time: target }, playerOrigin);
                return;
            }
            frame.contentWindow.postMessage({ wt: 'resume', time: target }, playerOrigin);
        }
        // Kayıtlı konum okunup video oraya sarılmadan yazma başlamaz. Oynatıcı bu
        // cihazdaki eski konumunu kendisi de açabilir; bizim kaydımız önceliklidir.
        async function begin(m, session) {
            busy = true;
            await Promise.race([pullSoon(), new Promise(function (r) { setTimeout(r, 6000); })]);
            if (session !== generation || !frame.contentWindow) return true;
            busy = false;
            var it = itemOf(meta.key);
            var why = !it ? 'kayıt yok' : it.est ? 'kayıt tahmini' : it.pos < 30 ? 'kayıtlı konum 30 saniyeden kısa'
                : !(m.dur >= 120) ? 'video süresi okunamadı ya da çok kısa'
                : it.pos >= m.dur * 0.9 ? 'bölüm sonuna gelinmiş' : Math.abs(m.t - it.pos) < 10 ? 'video zaten orada' : '';
            if (why) { ready = true; log('bilgi', 'Devam edilmedi: ' + why); return false; }
            target = it.pos;
            seek();
            log('bilgi', 'Oynatıcıya sarma komutu gönderildi: ' + clock(target));
            return true;
        }
        window.addEventListener('message', async function (ev) {
            var from = frameOf(ev.source);
            if (!from || activeVideo || !/^https?:\/\//.test(ev.origin) || !isPlayer(from)) return;
            from.__dpSeen = { src: from.src, origin: ev.origin };
            if (ev.data && ev.data.dp === 'ready') { hello(from); return; }
            if (ev.data && ev.data.dp === 'bound') { from.__dpBound = true; setPlayerWarning(''); return; }
            if (ev.data && ev.data.dp === 'play-click') {
                log('bilgi', 'Gömülü oynatıcının Play düğmesine basıldı');
                return;
            }
            var m = readPlayerMessage(ev.data);
            if (!m || (m.dur > 0 && m.dur < 120)) return;
            if (!(m.dur > 0)) m.dur = (itemOf(meta.key) || {}).dur;
            if (from !== frame || playerOrigin !== ev.origin) {
                generation++;
                frame = from; ready = false; target = 0; tries = 0; done = false;
                previousTime = -1; paused = false; last = 0; busy = false; direct = null;
                playerOrigin = ev.origin;
            }
            var session = generation;
            if (ev.data.dp === 'position') {
                if (direct !== from) log('bilgi', 'Gömülü videoya doğrudan bağlanıldı');
                direct = from;
            } else if (direct === from) return;
            duration = m.dur;
            playerMsgs++;
            frameInfo = clock(m.t) + ' / ' + (m.dur > 0 ? clock(m.dur) : '?') + (m.stopped ? ' · durdu' : '') +
                (direct === from ? ' · doğrudan' : '');
            if (!realPlayer) log('bilgi', 'Gömülü oynatıcının konumu okunuyor');
            realPlayer = true;
            setPlayerWarning('');
            if (busy) return;
            var resumed = !m.stopped && (paused || Date.now() - previousAt > 25000);
            var unchanged = m.stopped && paused && m.t === previousTime;
            paused = m.stopped;
            previousAt = Date.now();
            previousTime = m.t;
            if (ready && unchanged) return;
            if (ready && resumed) {
                busy = true;
                var prior = itemOf(meta.key);
                await pullSoon();
                if (session !== generation) return;
                busy = false;
                var latest = itemOf(meta.key);
                if (latest && !latest.est && latest.pos >= 30 && latest.pos < duration * 0.9 &&
                    (!prior || prior.est || latest.ts > prior.ts) && Math.abs(latest.pos - m.t) >= 10) {
                    resumeFrame(latest);
                    return;
                }
            }
            if (!ready) {
                if (!target) { if (await begin(m, session) || session !== generation) return; }
                else if (Math.abs(m.t - target) < 15) {
                    ready = true;
                    seekInfo = clock(target) + ' · doğrulandı (' + clock(m.t) + ')';
                    setPill('ok', 'Devam: ' + clock(target));
                    log('bilgi', 'Devam edildi: ' + clock(target));
                } else if (tries < 3) { seek(); return; } else {
                    if (tries === 3) {
                        tries++;
                        seekInfo = clock(target) + ' · doğrulanamadı, kayıt korundu';
                        log('hata', 'Oynatıcı sarma komutuna uymadı. Kayıt korundu.');
                        setPill('bad', 'Elle sar: ' + clock(target));
                    }
                    return;
                }
            }
            if (!m.stopped && Date.now() - last < 8000) return;
            var o = videoState({ currentTime: m.t, duration: m.dur });
            if (!o || (o.watched && done)) return;
            done = !!o.watched;
            last = Date.now();
            record(o, m.stopped || done);
        });
        document.addEventListener('load', function (ev) {
            var f = ev.target;
            if (f.tagName !== 'IFRAME') return;
            if (f === direct) direct = null;
            if (f === frame) { generation++; frame = null; }
            hello(f);
        }, true);
        document.querySelectorAll('iframe').forEach(hello);
    }

    // ---- Arayüz ---------------------------------------------------------
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function clock(s) {
        s = Math.floor(s);
        var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
        return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
    }
    function ago(ts) {
        var m = Math.round((Date.now() - ts) / 60000);
        if (m < 1) return 'az önce';
        if (m < 60) return m + ' dakika önce';
        if (m < 1440) return Math.floor(m / 60) + ' saat önce';
        return Math.floor(m / 1440) + ' gün önce';
    }
    function setText(el, t) { if (el && el.textContent !== t) el.textContent = t; }

    var pillState = ['warn', 'Dizipal Plus başlatılıyor…'];
    var playerWarning = '';
    function setPill(cls, msg) {
        pillState = [cls, msg];
        var p = document.getElementById('dp-pill');
        // Oynatıcı uyarısı eşitleme mesajlarıyla silinmez. Hatalar önceliklidir.
        var warn = playerWarning && cls !== 'bad';
        if (p) {
            var name = 'dp-pill dp-' + (warn ? 'warn' : cls);
            if (p.className !== name) p.className = name;
            setText(p.lastChild, warn ? playerWarning : msg);
        }
        setText(document.getElementById('dp-status'), msg + (playerWarning ?
            ' · ' + playerWarning + '. Geliştirici panelindeki Oynatıcı bağlantısı satırına bak.' : ''));
    }
    function setPlayerWarning(msg) {
        if (playerWarning === msg) return;
        playerWarning = msg;
        setPill(pillState[0], pillState[1]);
    }
    function button(id, txt, fn) {
        var b = document.createElement('button');
        b.id = id;
        b.type = 'button';
        b.className = 'dp-btn';
        b.textContent = txt;
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
        return b;
    }
    function installPill() {
        if (document.getElementById('dp-pill')) return;
        var p = document.createElement('div');
        p.id = 'dp-pill';
        p.innerHTML = '<span class="dp-dot"></span><span class="dp-text"></span>';
        p.addEventListener('click', openPanel);
        document.body.appendChild(p);
        setPill(pillState[0], pillState[1]);
    }
    function setListed(key, info, on) {
        var prev = listOf(key), patch = emptyDoc();
        patch.list[key] = { title: str(info.title, 120), url: info.url, on: on, ts: Math.max(Date.now(), prev ? prev.ts + 1 : 0) };
        if (on && key.indexOf('tv:') === 0) {
            var episodes = episodeLinks(document, key);
            if (episodes.length) patch.list[key].baseline = episodes[0].number;
        }
        persist(patch).then(refreshUi, function () { /* noop */ });
        refreshUi();
        pushLater(true);
    }
    function installButtons() {
        if (!meta || !meta.listKey || document.getElementById('dp-toolbar')) return;
        var bar = document.createElement('div');
        bar.id = 'dp-toolbar';
        bar.className = 'dp-toolbar';
        bar.appendChild(button('dp-btn-list', '', function () {
            var e = listOf(meta.listKey);
            setListed(meta.listKey, { title: meta.title, url: meta.listUrl }, !(e && e.on));
        }));
        if (meta.key) bar.appendChild(button('dp-btn-watched', '', function () {
            var e = itemOf(meta.key);
            record({ pos: 0, dur: e ? e.dur : 0, watched: !(e && e.watched) }, true);
            refreshUi();
        }));
        var a = document.querySelector(meta.pageType === 'movie' ? '.watch-title-top' : '.series-hero-actions') ||
            document.querySelector(meta.pageType === 'movie' ? '.film-title' : '.series-hero') || document.querySelector('.watch-page');
        if (a && a.parentNode) a.parentNode.insertBefore(bar, a.nextSibling);
        else document.body.appendChild(bar);
        refreshUi();
    }
    function toggleBtn(id, on, yes, no) {
        var b = document.getElementById(id);
        if (!b) return;
        setText(b, on ? yes : no);
        if (b.classList.contains('active') !== on) b.classList.toggle('active', on);
    }
    function continueItems() {
        var all = mergedAll().items;
        // Yeniden izlenen bölümlerde eski "izlendi" işareti kalabilir.
        return Object.keys(all).map(function (k) { return all[k]; }).filter(function (e) {
            return /^\/(film|bolum)\//.test(e.url) && !e.est && e.pos >= 30 && e.pos < e.dur * 0.9;
        }).sort(function (a, b) { return b.seen - a.seen; }).slice(0, 20);
    }
    function continueCard(e) {
        var parts = e.title.split(' · Sezon ');
        var label = parts[1] ? 'Sezon ' + parts[1] : '';
        var image = /^https?:\/\//.test(e.poster) ? '<img src="' + esc(e.poster) + '" alt="" loading="lazy">' : '';
        return '<a class="dp-card" href="' + esc(e.url) + '">' +
            '<span class="dp-cover">' + image + '<span class="dp-play" aria-hidden="true">▶</span>' +
            '<span class="dp-time">' + clock(e.pos) + ' / ' + clock(e.dur) + '</span>' +
            '<span class="dp-track"><span style="width:' + (100 * e.pos / e.dur).toFixed(2) + '%"></span></span></span>' +
            '<strong>' + esc(parts[0] || e.url) + '</strong><span class="dp-detail">' +
            (label ? esc(label) + ' · ' : '') + Math.ceil((e.dur - e.pos) / 60) + ' dk kaldı</span></a>';
    }
    function renderNow() {
        if (!meta || meta.pageType !== 'home') return;
        renderShelf('dp-now', 'İzlemeye Devam Et', continueItems().map(continueCard).join(''));
    }
    function renderShelf(id, heading, html) {
        var box = document.getElementById(id);
        if (!html) {
            if (box && box.__dpResize) box.__dpResize.disconnect();
            if (box) box.remove();
            return;
        }
        if (!box) {
            var main = document.querySelector('main');
            if (!main) return;
            var a = (id === 'dp-now' && main.querySelector('#dp-releases')) ||
                main.querySelector('.trending-section') || main.querySelector('.section');
            box = document.createElement('section');
            box.id = id;
            box.className = 'dp-shelf';
            box.setAttribute('aria-labelledby', id + '-heading');
            box.innerHTML = '<div class="dp-heading"><h2 id="' + id + '-heading" class="section-title">' + heading + '</h2>' +
                '<button type="button" aria-label="Öncekiler">‹</button><button type="button" aria-label="Sonrakiler">›</button></div>' +
                '<div class="dp-row"></div>';
            if (a) a.parentNode.insertBefore(box, a);
            else if (id === 'dp-releases' && main.querySelector('#dp-now')) main.querySelector('#dp-now').after(box);
            else main.prepend(box);
            var row = box.querySelector('.dp-row'), buttons = box.querySelectorAll('button');
            function updateArrows() {
                var max = row.scrollWidth - row.clientWidth;
                buttons[0].hidden = buttons[1].hidden = max <= 1;
                buttons[0].disabled = row.scrollLeft <= 1;
                buttons[1].disabled = row.scrollLeft >= max - 1;
            }
            buttons.forEach(function (b, i) {
                b.onclick = function () { row.scrollLeft += (i ? 1 : -1) * row.clientWidth; };
            });
            row.onscroll = updateArrows;
            if (typeof ResizeObserver === 'function') {
                box.__dpResize = new ResizeObserver(updateArrows);
                box.__dpResize.observe(row);
            }
            box.__dpUpdate = updateArrows;
            box.addEventListener('error', function (ev) { if (ev.target.tagName === 'IMG') ev.target.remove(); }, true);
        }
        if (box.__dpHtml !== html) {
            box.__dpHtml = html;
            box.querySelector('.dp-row').innerHTML = html;
            box.__dpUpdate();
        }
    }
    // Bölüm sırası metin olarak karşılaştırılamaz (ör. 10. bölüm, 9. bölümden sonra).
    var releaseCache = {}, checkingReleases = false, releaseRetry = {};
    var RELEASE_TTL = 30 * 60 * 1000;
    function episodeLink(a) {
        var path;
        try { path = new URL(a.getAttribute('href'), location.origin).pathname; } catch (e) { return null; }
        var match = path.match(/^\/bolum\/([a-z0-9-]+)-(\d{1,5})-sezon-(\d{1,5})-bolum\/?$/);
        if (!match) return null;
        var season = Number(match[2]), episode = Number(match[3]), img = a.querySelector('img');
        return { key: 'tv:' + match[1], number: season * 100000 + episode, season: season, episode: episode,
            url: path, poster: img ? img.getAttribute('data-src') || img.getAttribute('src') : '' };
    }
    function episodeLinks(root, key) {
        var result = new Map();
        root.querySelectorAll('a[href*="/bolum/"]').forEach(function (a) {
            var ep = episodeLink(a);
            if (ep && ep.key === key) result.set(ep.number, ep);
        });
        return Array.from(result.values()).sort(function (a, b) { return b.number - a.number; });
    }
    function followedShows(list) {
        return Object.keys(list).filter(function (k) { return /^tv:[a-z0-9-]+$/.test(k) && list[k].on; });
    }
    function releaseCards(all, feed, cache) {
        var last = {}, cards = [];
        Object.keys(all.items).forEach(function (k) {
            var m = k.match(/^(tv:[a-z0-9-]+):(\d+):(\d+)$/), e = all.items[k];
            if (!m || (!e.watched && (e.est || e.pos < 30))) return;
            last[m[1]] = Math.max(last[m[1]] || 0, Number(m[2]) * 100000 + Number(m[3]));
        });
        followedShows(all.list).forEach(function (key) {
            var show = all.list[key], stored = cache[key], recent = feed[key] || [];
            if (stored && stored.followed !== show.ts) stored = null;
            var cutoff = Math.max(show.baseline || 0, last[key] || 0);
            if (!cutoff && stored) cutoff = stored.baseline;
            // Eski sürümden gelen geçmişsiz listelerde tüm arşivi yeni sayma.
            var entries = recent.concat(stored && cutoff ? stored.episodes : []);
            var seen = new Set();
            entries.forEach(function (ep) {
                if (ep.number <= cutoff || seen.has(ep.number)) return;
                seen.add(ep.number);
                cards.push({ title: show.title, url: ep.url, season: ep.season, episode: ep.episode,
                    poster: ep.poster || (stored && stored.poster), rank: ep.rank });
            });
        });
        return cards.sort(function (a, b) { return (a.rank || Infinity) - (b.rank || Infinity); });
    }
    function homeEpisodes() {
        var feed = {};
        document.querySelectorAll('a.episode-list-item[href]').forEach(function (a, i) {
            var ep = episodeLink(a);
            if (!ep) return;
            ep.rank = i + 1;
            (feed[ep.key] || (feed[ep.key] = [])).push(ep);
        });
        return feed;
    }
    function renderReleases() {
        var html = releaseCards(mergedAll(), homeEpisodes(), releaseCache).map(function (ep) {
            var image = /^https?:\/\//.test(ep.poster) ? '<img src="' + esc(ep.poster) + '" alt="" loading="lazy">' : '';
            return '<a class="dp-card" href="' + esc(ep.url) + '"><span class="dp-cover">' + image +
                '<span class="dp-play" aria-hidden="true">▶</span></span><strong>' + esc(ep.title) +
                '</strong><span class="dp-detail">Sezon ' + ep.season + ' · Bölüm ' + ep.episode + '</span></a>';
        }).join('');
        renderShelf('dp-releases', 'Yeni Bölümler', html);
    }
    async function checkReleases() {
        if (checkingReleases || document.hidden) return;
        checkingReleases = true;
        try {
            var keys = followedShows(mergedAll().list);
            var active = new Set(keys);
            Object.keys(releaseCache).forEach(function (key) {
                if (!active.has(key)) delete releaseCache[key];
            });
            for (var i = 0; i < keys.length && !document.hidden; i++) {
                var key = keys[i], show = listOf(key), prev = releaseCache[key];
                if (!show || !show.on || releaseRetry[key] > Date.now() ||
                    (prev && prev.followed === show.ts && Date.now() - prev.checked < RELEASE_TTL)) continue;
                var controller = new AbortController();
                var timer = setTimeout(function () { controller.abort(); }, 10000);
                try {
                    var res = await fetch('/dizi/' + key.slice(3), { signal: controller.signal, mode: 'same-origin' });
                    if (res.status === 429 || res.status === 403) {
                        keys.slice(i).forEach(function (k) { releaseRetry[k] = Date.now() + RELEASE_TTL; });
                        break;
                    }
                    if (!res.ok) throw Error('HTTP ' + res.status);
                    var template = document.createElement('template');
                    template.innerHTML = await res.text();
                    var episodes = episodeLinks(template.content, key).slice(0, 20);
                    if (!listOf(key) || listOf(key).ts !== show.ts) continue;
                    if (!episodes.length) throw Error('Bölüm listesi okunamadı');
                    var og = template.content.querySelector('meta[property="og:image"]');
                    var baseline = episodes[0].number;
                    if (prev && prev.followed === show.ts) baseline = prev.baseline;
                    else (homeEpisodes()[key] || []).forEach(function (ep) { baseline = Math.min(baseline, ep.number - 1); });
                    releaseCache[key] = { checked: Date.now(), followed: show.ts, episodes: episodes,
                        poster: og ? og.content : '', baseline: baseline };
                    renderReleases();
                    if (store) await save('releases', releaseCache);
                } catch (e) {
                    releaseRetry[key] = Date.now() + 300000;
                    log('hata', 'Yeni bölümler kontrol edilemedi: ' + show.title + ' · ' + e.message);
                } finally { clearTimeout(timer); }
                if (i + 1 < keys.length) await new Promise(function (r) { setTimeout(r, 900); });
            }
        } finally {
            checkingReleases = false;
            // Eşitleme devam eden bir tarama sırasında yeni takipler getirmiş olabilir.
            if (active && followedShows(mergedAll().list).some(function (k) { return !active.has(k); })) checkReleases();
        }
    }
    function renderList() {
        var box = document.getElementById('dp-list');
        if (!box) return;
        var all = mergedAll().list;
        var ks = Object.keys(all).filter(function (k) { return all[k].on; }).sort(function (a, b) { return all[b].ts - all[a].ts; });
        box.textContent = ks.length ? '' : 'Listen boş.';
        ks.forEach(function (k) {
            var row = document.createElement('div');
            row.className = 'dp-item';
            var a = document.createElement('a');
            a.textContent = all[k].title;
            if (all[k].url) a.href = all[k].url;
            row.appendChild(a);
            var x = button('', '✕', function () { setListed(k, all[k], false); });
            x.setAttribute('aria-label', all[k].title + ' listeden çıkar');
            row.appendChild(x);
            box.appendChild(row);
        });
    }
    function refreshUi() {
        if (meta && meta.listKey) {
            var l = listOf(meta.listKey), i = meta.key ? itemOf(meta.key) : null;
            toggleBtn('dp-btn-list', !!(l && l.on), 'Listede ✓', 'İzleme Listesi');
            toggleBtn('dp-btn-watched', !!(i && i.watched), 'İzlendi ✓', 'İzledim');
        }
        renderNow();
        if (meta && meta.pageType === 'home') { renderReleases(); checkReleases(); }
        renderList();
        refreshInfo();
    }
    async function refreshInfo() {
        var el = document.getElementById('dp-info');
        if (!el || !store) return;
        var g = await load('gist', '');
        setText(el, g ? 'Gist …' + g.slice(-6) + (deviceCount ? ' · ' + deviceCount + ' cihaz' : '') : 'Henüz bağlı değil.');
    }

    async function askToken() {
        // Tarayıcının kendi penceresi: sayfaya konan bir kutuyu site okuyabilirdi.
        var t = window.prompt('GitHub erişim anahtarını yapıştır (yalnızca Gists izni):');
        if (t === null) return;
        t = t.trim();
        if (!/^\S{20,}$/.test(t)) { setPill('bad', 'Bu bir GitHub anahtarına benzemiyor.'); return; }
        await netChain;
        await save('token', t);
        await drop('retryAt');
        await drop('gist');
        await save('dirty', 'connect:' + Date.now());
        setPill('warn', 'Bağlanıyor…');
        await syncAll();
        await net(pull, 'Bağlandı');
    }
    async function forgetToken() {
        await netChain;
        await drop('token');
        await drop('gist');
        deviceCount = 0;
        setPill('warn', 'Senkron kapalı · dokun');
        refreshUi();
    }
    function openPanel() {
        var o = document.getElementById('dp-panel');
        if (o) o.remove();
        o = document.createElement('div');
        o.id = 'dp-panel';
        o.innerHTML = '<div class="dp-inner" role="dialog" aria-label="Dizipal Plus">' +
            '<div class="dp-head"><b>Dizipal Plus</b></div>' +
            '<div id="dp-status"></div><div id="dp-info" class="dp-sub"></div>' +
            '<div class="dp-toolbar" id="dp-actions"></div>' +
            '<div class="dp-kicker">İzleme Listem</div><div id="dp-list"></div>' +
            '<div class="dp-sub dp-foot">v' + VERSION + ' · Veriler GitHub hesabındaki gizli Gist\'te durur.</div></div>';
        o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
        document.body.appendChild(o);
        o.querySelector('.dp-head').appendChild(button('dp-close', '✕', function () { o.remove(); }));
        document.getElementById('dp-close').setAttribute('aria-label', 'Kapat');
        var act = document.getElementById('dp-actions');
        if (canSync) {
            act.appendChild(button('dp-token', 'GitHub anahtarını gir', askToken));
            act.appendChild(button('dp-sync', 'Şimdi eşitle', function () { setPill('warn', 'Eşitleniyor…'); syncAll().then(function (ok) { if (!ok && pillState[0] === 'warn') setPill('warn', 'Önce GitHub anahtarını gir.'); }); }));
            act.appendChild(button('dp-forget', 'Bu cihazda anahtarı sil', forgetToken));
        }
        act.appendChild(button('dp-open-dev', 'Geliştirici', openDevPanel));
        setPill(pillState[0], pillState[1]);
        refreshUi();
    }

    // ---- Geliştirici paneli ---------------------------------------------
    function yes(b) { return b ? 'evet' : 'hayır'; }
    function tail(s) { return s ? '…' + String(s).slice(-6) : 'yok'; }
    function fmtItem(e) {
        if (!e) return 'yok';
        return clock(e.pos) + ' / ' + clock(e.dur) + (e.watched ? ' · izlendi' : '') + (e.est ? ' · tahmin' : '') + ' · ' + ago(e.seen);
    }
    function logTime(t) { return new Date(t).toLocaleTimeString('tr-TR'); }
    // Anahtarın kendisi hiçbir satıra girmez, yalnızca var olup olmadığı yazılır.
    async function devRows() {
        var get = store ? load : async function (k, def) { return def; };
        var token = !!(await get('token', '')), gist = await get('gist', ''), device = await get('device', '');
        var dirty = !!(await get('dirty', '')), wait = (await get('retryAt', 0)) - Date.now();
        var vids = document.querySelectorAll('video'), v = activeVideo;
        var frames = [].map.call(document.querySelectorAll('iframe'), frameHost);
        var key = meta ? meta.key : '';
        return [
            ['Sürüm', VERSION],
            ['Depo / istek', (store ? store.kind : 'yok') + ' / ' + yes(gmXhr)],
            ['Tarayıcı', navigator.userAgent],
            ['Sayfa', meta ? meta.pageType + ' · ' + meta.title : 'okunmadı'],
            ['Kayıt anahtarı', key || 'yok (bu sayfada konum tutulmaz)'],
            ['Video', vids.length + ' adet · etkin: ' + (v ? clock(v.currentTime || 0) + ' / ' + (isFinite(v.duration) ? clock(v.duration) : '?') + (v.paused ? ' · durdu' : ' · oynuyor') + ' · kayda hazır: ' + yes(v.__dpReady()) : 'yok')],
            ['iframe', frames.length ? frames.join(', ') : 'yok'],
            ['Oynatıcı bağlantısı', playerLink()],
            ['Oynatıcı başladı', yes(playerStarted())],
            ['Oynatıcı mesajı', playerMsgs + ' adet · ' + (frameInfo || 'konum gelmedi')],
            ['Gömülü videoyu sarma', seekInfo],
            ['Tahmini süre', estSecs ? clock(estSecs) : 'kullanılmadı'],
            ['GitHub anahtarı', token ? 'var' : 'yok'],
            ['Gist / cihaz', tail(gist) + ' / ' + tail(device) + ' · ' + deviceCount + ' cihaz'],
            ['Bekleyen kayıt', yes(dirty)],
            ['Son okuma / yazma', (lastPull ? logTime(lastPull) : 'yok') + ' / ' + (lastPush ? logTime(lastPush) : 'yok')],
            ['GitHub beklemesi', wait > 0 ? Math.ceil(wait / 1000) + ' sn' : 'yok'],
            ['Bu cihazdaki kayıt', fmtItem(own.items[key])],
            ['Gist\'teki kayıt', fmtItem(others.items[key])],
            ['Geçerli kayıt', fmtItem(itemOf(key))]
        ];
    }
    async function devReport() {
        return 'Dizipal Plus raporu · ' + new Date().toISOString() + '\n\n' +
            (await devRows()).map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\nGünlük\n' +
            logs.map(function (l) { return logTime(l.t) + ' [' + l.l + '] ' + l.m; }).join('\n');
    }
    async function copyText(t) {
        try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* http sayfada yok: eski yol */ }
        var a = document.createElement('textarea');
        a.value = t;
        a.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(a);
        a.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { /* noop */ }
        a.remove();
        return ok;
    }
    var devTimer = null;
    function closeDevPanel() {
        clearInterval(devTimer);
        devTimer = null;
        var o = document.getElementById('dp-dev');
        if (o) o.remove();
    }
    async function renderDev() {
        var rows = await devRows();
        var st = document.getElementById('dp-dev-state'), box = document.getElementById('dp-dev-log');
        if (!st || !box) return;
        if (st.children.length !== rows.length) {
            st.innerHTML = rows.map(function (r) { return '<div><span>' + esc(r[0]) + '</span><b></b></div>'; }).join('');
        }
        rows.forEach(function (r, i) { setText(st.children[i].lastChild, String(r[1])); });
        var mark = logs.length + ':' + (logs.length ? logs[logs.length - 1].t + logs[logs.length - 1].m : '');
        if (box.__dpMark === mark) return;
        box.__dpMark = mark;
        box.innerHTML = logs.length ? logs.slice().reverse().map(function (l) {
            return '<div class="dp-log-' + (l.l === 'hata' ? 'bad' : 'ok') + '">' + logTime(l.t) + ' ' + esc(l.m) + '</div>';
        }).join('') : 'Günlük boş.';
    }
    function openDevPanel() {
        closeDevPanel();
        var p = document.getElementById('dp-panel');
        if (p) p.remove();
        var o = document.createElement('div');
        o.id = 'dp-dev';
        o.setAttribute('role', 'region');
        o.setAttribute('aria-label', 'Geliştirici paneli');
        o.innerHTML = '<div class="dp-head"><b>Geliştirici</b></div><div class="dp-toolbar"></div>' +
            '<div id="dp-dev-note" class="dp-sub">Rapor izlediğin bölümün adını içerir, GitHub anahtarını içermez.</div>' +
            '<div class="dp-kicker">Durum</div><div id="dp-dev-state"></div>' +
            '<div class="dp-kicker">Günlük</div><div id="dp-dev-log"></div>';
        document.body.appendChild(o);
        var x = button('dp-dev-close', '✕', closeDevPanel);
        x.setAttribute('aria-label', 'Kapat');
        o.querySelector('.dp-head').appendChild(x);
        var act = o.querySelector('.dp-toolbar');
        act.appendChild(button('dp-dev-sync', 'Şimdi eşitle', function () { log('bilgi', 'Elle eşitleme'); syncAll().then(renderDev); }));
        act.appendChild(button('dp-dev-copy', 'Raporu kopyala', async function () {
            var ok = await copyText(await devReport());
            setText(document.getElementById('dp-dev-note'), ok ? 'Rapor kopyalandı. İzlediğin bölümün adını içerir, GitHub anahtarını içermez.' : 'Kopyalanamadı.');
        }));
        act.appendChild(button('dp-dev-clear', 'Günlüğü temizle', function () { clearLog(); renderDev(); }));
        renderDev();
        devTimer = setInterval(renderDev, 1000);
    }

    var started = false;
    async function startSync() {
        meta = extractMeta();
        installPill();
        var token = '';
        if (store) {
            // iPhone'da her okuma uygulamaya gidip gelir. Hepsini aynı anda iste.
            var saved = await Promise.all([store.keys(), load('log', []), load('own', null), load('others', null),
                load('token', ''), meta.pageType === 'home' ? load('releases', {}) : null]);
            var keys = saved[0] || [];
            logs = saved[1].concat(logs).slice(-MAX_LOG);
            own = cleanDoc(saved[2]);
            others = cleanDoc(saved[3]);
            token = saved[4];
            releaseCache = saved[5] || {};
            await purgeOldSyncData(keys);
            // Sayfa kapanırken yazılmış son konumları içeri al.
            for (var i = 0; i < keys.length; i++) {
                if (keys[i].indexOf('dp:pend:') !== 0) continue;
                await persist(cleanDoc(await load(keys[i].slice(3), null)));
                await store.del(keys[i]);
            }
        }
        log('bilgi', 'Sayfa açıldı: ' + meta.pageType + (meta.key ? ' · ' + meta.key : ''));
        if (!canSync) setPill('bad', 'Bu betik yöneticisi senkronu desteklemiyor.');
        else setPill('warn', token ? 'Eşitleniyor…' : 'Senkron kapalı · dokun');
        installButtons();
        refreshUi();
        syncAll();
        findVideos();
        if (meta.key) { bindPlayerMessages(); enableAutoplay(false); startEstimate(); }
        if (meta.pageType === 'home') setInterval(checkReleases, 5 * 60 * 1000);

        started = true;

        document.addEventListener('visibilitychange', async function () {
            if (!document.hidden) {
                if (meta.pageType === 'home' && store) {
                    await chain;
                    own = mergeDocs(own, cleanDoc(await load('own', null)));
                    refreshUi();
                }
                syncAll();
                return;
            }
            var o = activeVideo && activeVideo.__dpState();
            if (o) record(o, true);
            if (pushTimer) pushNow();
        });
        window.addEventListener('pagehide', function () {
            var o = activeVideo && activeVideo.__dpState();
            // Tek yazma: sayfa kapanırken oku-birleştir-yaz için süre kalmayabilir.
            if (o && store) save('pend:' + Math.random().toString(36).slice(2), makeRecord(o)).catch(function () { /* noop */ });
            if (pushTimer) pushNow();
            flushLog();
        });
        if (typeof GM_registerMenuCommand === 'function') {
            try { GM_registerMenuCommand('Dizipal Plus: Ayarlar', openPanel); GM_registerMenuCommand('Dizipal Plus: Geliştirici', openDevPanel); } catch (e) { /* noop */ }
        }
    }

    // ---- Reklam temizliği ------------------------------------------------
    var AD_SEL = '.announcement-bar,#router-skin-desktop,#router-skin-mobile,#router-header-ads,#footerStickyAd,.footer-sticky-ad,.ad-container,.ad-item,.ad-image,.ad-banner-image,.ad-banner-img,.ad-grid,.ad-grid-mobile,.ad-desktop,.ad-mobile,.ad-banner-container,.embed-text-banner-top,.embed-text-banner-bottom,.embed-text-banner,.pageskin-desktop-wrapper,.pageskin-desktop-image,.pageskin-click-left,.pageskin-click-right,.pageskin-mobile-wrapper,#nogay-notf,.first-notification,.nogay-user-notification,.first-notification_casino-image,.first-notification_title';

    // Oynatıcı, bahis katmanını kendi belgesine Play sonrasında ekliyor.
    function watchBonusOverlay() {
        function removeOverlay() {
            var overlay = document.getElementById('nogay-notf');
            if (overlay) overlay.remove();
        }
        new MutationObserver(removeOverlay).observe(document, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['id']
        });
        removeOverlay();
    }

    function purgeAds() {
        var nodes = document.querySelectorAll(AD_SEL);
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n && n.parentNode) { try { n.parentNode.removeChild(n); } catch (e) { /* noop */ } }
        }
        var vc = document.getElementById('videoContainer');
        if (vc) { try { vc.removeAttribute('data-preroll'); } catch (e) { /* noop */ } }
        var vc2 = document.querySelector('.video-player-container');
        if (vc2) { try { vc2.removeAttribute('data-preroll'); } catch (e) { /* noop */ } }
        try { document.body.classList.remove('has-footer-ad'); } catch (e) { /* noop */ }
        try { document.body.classList.remove('has-pageskin-desktop'); } catch (e) { /* noop */ }
    }

    function prerollGuard() {
        var skip = document.getElementById('skipBtn') || document.getElementById('skipButton');
        if (skip) {
            try { skip.removeAttribute('disabled'); } catch (e) { /* noop */ }
            try { skip.click(); } catch (e) { /* noop */ }
        }
        var resume = document.getElementById('prerollResumeBtn');
        if (resume) { try { resume.click(); } catch (e) { /* noop */ } }
        var pv = document.getElementById('prerollVideo');
        if (pv) {
            try {
                if (!pv.paused) {
                    if (isFinite(pv.duration) && pv.duration > 0) pv.currentTime = pv.duration;
                    pv.pause();
                    pv.muted = true;
                }
            } catch (e) { /* noop */ }
            var wrap = pv.parentNode;
            while (wrap && wrap.id !== 'prerollAd' && wrap !== document.body) wrap = wrap.parentNode;
            if (wrap && wrap !== document.body && wrap.parentNode) { try { wrap.parentNode.removeChild(wrap); } catch (e) { /* noop */ } }
        }
        var ad = document.getElementById('prerollAd');
        if (ad && ad.parentNode) { try { ad.parentNode.removeChild(ad); } catch (e) { /* noop */ } }
    }

    function adCleanupLoop() {
        purgeAds();
        prerollGuard();
        var tries = 0;
        var iv = setInterval(function () {
            tries++;
            purgeAds();
            prerollGuard();
            var mainPlayer = document.getElementById('mainPlayer');
            var playerC = document.getElementById('playerContent');
            if (mainPlayer && getComputedStyle(mainPlayer).display !== 'none') { clearInterval(iv); return; }
            if ((playerC && playerC.querySelector('iframe, video')) || (mainPlayer && mainPlayer.querySelector('video'))) { clearInterval(iv); return; }
            if (tries > 40) clearInterval(iv);
        }, 1500);
    }

    var cssReady = false;
    function injectCss() {
        if (cssReady || !document.documentElement) return;
        cssReady = true;
        var css =
            '.dp-pill{position:fixed;bottom:14px;right:14px;z-index:2147483000;display:flex;align-items:center;gap:8px;background:#141414;border:1px solid #333;border-radius:20px;padding:7px 13px;font:12px Inter,Segoe UI,sans-serif;color:#e5e5e5;cursor:pointer;max-width:260px}' +
            '.dp-dot{width:8px;height:8px;border-radius:50%;background:#d29922;flex:none}.dp-ok .dp-dot{background:#3fb950}.dp-bad .dp-dot{background:#e50914}' +
            '.dp-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '.dp-toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}' +
            '.dp-btn{background:#141414;border:1px solid #3f3f3f;color:#e5e5e5;border-radius:6px;padding:8px 12px;font:12px Inter,Segoe UI,sans-serif;cursor:pointer}.dp-btn:hover{border-color:#e50914}.dp-btn.active{background:#e50914;border-color:#e50914;color:#fff}' +
            '.dp-kicker{font-size:12px;font-weight:700;color:#e50914;margin:12px 0 6px}.dp-sub{font-size:12px;color:#8b949e;line-height:1.5}' +
            '.dp-shelf{margin:22px auto 30px;max-width:100%;min-width:0;color:#fafafa;text-align:left}' +
            '.dp-shelf .dp-heading{display:flex;align-items:center;gap:6px;margin-bottom:12px}' +
            '.dp-shelf h2{margin:0 auto 0 0;font-size:clamp(18px,3vw,24px);color:inherit}' +
            '.dp-shelf button{width:36px;height:36px;background:#1f1f1f;color:white;font:26px/1 sans-serif;border:0;border-radius:50%;cursor:pointer;padding:0}' +
            '.dp-shelf button[hidden]{display:none}.dp-shelf button:disabled{opacity:.35;cursor:default}' +
            '.dp-shelf .dp-row{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:thin;padding:4px 3px 10px}' +
            '.dp-shelf .dp-card{flex:0 0 min(78%,270px);min-width:0;scroll-snap-align:start;display:block;text-decoration:none;color:inherit}' +
            '.dp-shelf .dp-cover{display:block;position:relative;overflow:hidden;aspect-ratio:16/9;border-radius:8px;background:linear-gradient(125deg,#38232a,#17181b)}' +
            '.dp-shelf img{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 32%}' +
            '.dp-shelf .dp-play,.dp-shelf .dp-time{position:absolute;background:#000c;color:white}' +
            '.dp-shelf .dp-play{top:50%;left:50%;transform:translate(-50%,-50%);width:40px;height:40px;border-radius:50%;font:16px/40px sans-serif;text-align:center;text-indent:3px}' +
            '.dp-shelf .dp-time{bottom:11px;right:9px;padding:2px 6px;border-radius:3px;font:12px/1.5 system-ui;font-variant-numeric:tabular-nums}' +
            '.dp-shelf .dp-track{position:absolute;inset:auto 0 0;height:4px;background:#777}.dp-shelf .dp-track span{display:block;background:#ff2635;height:100%}' +
            '.dp-shelf strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px;line-height:1.4;margin-top:8px}' +
            '.dp-shelf .dp-detail{color:#bcbcc2;font-size:13px;line-height:1.5}' +
            '.dp-shelf a:hover .dp-play,.dp-shelf button:enabled:hover{background:#d50916}.dp-shelf :focus-visible{outline:2px solid white;outline-offset:1px}' +
            '#dp-panel{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px}' +
            '.dp-inner{background:#141414;border:1px solid #333;border-radius:12px;padding:20px;max-width:440px;width:100%;box-sizing:border-box;color:#e5e5e5;font:13px Inter,Segoe UI,sans-serif;max-height:85vh;overflow:auto}' +
            '.dp-head{display:flex;justify-content:space-between;align-items:center;font-size:17px;margin-bottom:10px}' +
            '.dp-item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #222}.dp-item a{color:#e5e5e5}.dp-foot{margin-top:14px}' +
            '#dp-dev{position:fixed;left:0;right:0;bottom:0;z-index:2147483002;max-height:50vh;overflow:auto;box-sizing:border-box;background:#141414;border-top:1px solid #333;padding:14px 16px calc(14px + env(safe-area-inset-bottom));color:#e5e5e5;font:12px Inter,Segoe UI,sans-serif;text-align:left}' +
            '#dp-dev-state>div{display:flex;gap:10px;padding:3px 0;border-bottom:1px solid #222}#dp-dev-state span{flex:0 0 130px;color:#8b949e}#dp-dev-state b{font-weight:400;min-width:0;overflow-wrap:anywhere}' +
            '#dp-dev-log{font:11px/1.6 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}.dp-log-bad{color:#ff6b6b}' +
            '.announcement-bar,#router-skin-desktop,#router-skin-mobile,#router-header-ads,#footerStickyAd,.footer-sticky-ad,.ad-container,.ad-item,.ad-image,.ad-banner-image,.ad-banner-img,.ad-grid,.ad-grid-mobile,.ad-desktop,.ad-mobile,.ad-banner-container,.embed-text-banner-top,.embed-text-banner-bottom,.embed-text-banner,.pageskin-desktop-wrapper,.pageskin-desktop-image,.pageskin-click-left,.pageskin-click-right,.pageskin-mobile-wrapper,#nogay-notf,.first-notification,.nogay-user-notification,.first-notification_casino-image,.first-notification_title{display:none!important}' +
            'body.has-footer-ad{padding-bottom:0!important}' +
            'body.has-pageskin-desktop{padding-top:0!important}';
        if (typeof GM_addStyle === 'function') GM_addStyle(css);
        else {
            var st = document.createElement('style');
            st.textContent = css;
            (document.head || document.documentElement).appendChild(st);
        }
    }

    function boot() {
        injectCss();
        purgeAds();
        adCleanupLoop();

        var origStart = window.startPlayer;
        if (typeof origStart === 'function') {
            window.startPlayer = function () {
                purgeAds();
                var ret = origStart.apply(this, arguments);
                setTimeout(prerollGuard, 250);
                return ret;
            };
        }

        var inFrame = false;
        try { inFrame = (window.top !== window.self); } catch (e) { inFrame = true; }
        if (inFrame) {
            var frameIv = setInterval(function () { purgeAds(); prerollGuard(); }, 1500);
            var frameObs = new MutationObserver(throttle(purgeAds, 300));
            try { frameObs.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { /* noop */ }
            window.addEventListener('pagehide', function () { clearInterval(frameIv); try { frameObs.disconnect(); } catch (e) { /* noop */ } });
            return;
        }

        startSync().catch(function (e) {
            setPill('bad', 'Başlatılamadı · ayrıntılar için dokun');
            console.error('[Dizipal Plus]', e);
            log('hata', 'Başlatılamadı: ' + (e && e.message));
        });

        var root = document.body || document.documentElement;
        if (root) {
            var obs = new MutationObserver(throttle(function () {
                purgeAds();
                installPill();
                if (started) { findVideos(); installButtons(); }
            }, 300));
            obs.observe(root, { childList: true, subtree: true });
        }
    }

    if (document.readyState === 'loading') {
        injectCss(); // Reklamlar sayfa yüklenirken de görünmesin.
        document.addEventListener('DOMContentLoaded', boot);
    } else boot();
})();
