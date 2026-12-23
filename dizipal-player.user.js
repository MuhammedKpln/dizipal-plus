// ==UserScript==
// @name         Dizipal Plus · Oynatıcı
// @namespace    televisorium.dizipal
// @version      1.0.0
// @description  Reads and seeks the embedded player on Dizipal pages, starts playback and removes the betting overlay. Companion to Televisorium Sync · Dizipal.
// @author       dizipal-sync
// @match        https://formationfeed.net/*
// @include      /^https?:\/\/([a-z0-9-]+\.)*dizipal[a-z0-9-]*\.com(:[0-9]+)?\/.*$/
// @inject-into  content
// @updateURL    https://raw.githubusercontent.com/MuhammedKpln/dizipal-plus/refs/heads/main/dizipal-player.user.js
// @downloadURL  https://raw.githubusercontent.com/MuhammedKpln/dizipal-plus/refs/heads/main/dizipal-player.user.js
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Yeni bir sağlayıcı için yukarıya @match satırı eklemek yeterli.
    // Bu betiğin depoya, GitHub anahtarına veya ağa erişimi yoktur.
    var VERSION = '1.0.0';
    var dizipal = /^https?:\/\/([a-z0-9-]+\.)*dizipal[a-z0-9-]*\.com(:[0-9]+)?$/;
    // Yalnızca üst sayfanın doğrudan çocukları komut bekler.
    if (window.parent === window || window.parent !== window.top) return;
    bindEmbeddedVideo();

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
            // Geliştirici paneli bu yanıttan betiğin kurulu olduğunu anlar.
            if (d.dp === 'hello' && host === ev.origin) window.parent.postMessage({ dp: 'bound', version: VERSION }, host);
            if (d.dp === 'hello' && d.autoplay && !autoplayEnabled && host === ev.origin) {
                autoplayEnabled = true;
                enableAutoplay(function () {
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

    function enableAutoplay(onClick) {
        var clicked = false, fallbackTimer, stopped = false;
        function attempt() {
            if (stopped || document.hidden || fallbackTimer) return;
            var videos = document.querySelectorAll('video:not(#prerollVideo)');
            if (!clicked) {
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
                if (!v.getClientRects().length && !v.closest('#vplayer, .jwplayer')) continue;
                if (!(v.duration >= 120 && isFinite(v.duration)) && !(v.preload === 'none' && !v.readyState && (v.src || v.querySelector('source')))) continue;
                if (!v.paused || v.ended || v.played.length) { stop(); return; }
                if (clicked) stop();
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
        var observer = new MutationObserver(attempt);
        observer.observe(document, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-label', 'src']
        });
        var timer = setTimeout(stop, 60000);
        document.addEventListener('visibilitychange', attempt);
        document.addEventListener('playing', playing, true);
        document.addEventListener('loadedmetadata', attempt, true);
        document.addEventListener('canplay', attempt, true);
        attempt();
    }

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
})();
