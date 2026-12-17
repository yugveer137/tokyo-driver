// freeze.js: finds out why the game freezes.
//
// The owner said (Dec 2026): "Sometimes it freezes when I'm playing. I'm just driving around."
// It did not happen on the test machine, so the game itself has to say what it was doing.
// main.js tells this file which part of the game is about to run (Freeze.part), and at the
// end of every frame (Freeze.frame) a frame that took too long is written down: how long,
// which part was the slow one, and where the car was. An error in the game's code is written
// down too (Freeze.error), and the game carries on drawing instead of standing still.
//
// The list is kept on the device (td_freezes, the newest twenty). The creator gets a message
// on the screen when it happens and sees the list at the foot of the SAVES panel; other
// players see nothing of it.
window.Freeze = (function () {
    const F = {};
    const KEY = 'td_freezes', KEEP = 20;
    const LONG = 700;                 // a frame longer than this many milliseconds counts as a freeze
    const QUIET = 20000;              // at most one message on the screen in this long

    let part = '', partAt = 0, parts = {};       // the part running now, since when, and the time each took this frame
    let frameAt = 0, endAt = 0;                   // when this frame began and the last one ended
    let away = true;                              // the tab was hidden (or the game has only just begun): not a freeze
    let saidAt = -QUIET, lastError = '';
    const WARM_UP = 6000; let startedAt = 0;      // nothing counts in the first seconds of a game

    document.addEventListener('visibilitychange', () => { away = true; });

    function read() { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
    function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-KEEP))); } catch (e) { /* (no room: never mind) */ } }
    const secs = (ms) => (ms / 1000).toFixed(1) + ' s';
    function where() {
        if (!window.Car || !Car.body) return '';
        const p = Car.body.position;
        return (window.UI && UI.area ? UI.area + ', ' : '') + Math.round(p.x) + ' ' + Math.round(p.z) + ', ' + Math.round(Car.mph || 0) + ' mph';
    }
    // write one down, and tell the creator
    function note(entry, text) {
        entry.at = Date.now(); entry.where = where();
        const list = read(); list.push(entry); write(list);
        const now = performance.now();
        if (now - saidAt < QUIET || !window.Save || !Save.isCreator || !Save.isCreator() || !window.UI) return;
        saidAt = now;
        UI.toast(text + ' It is written down in SAVES.', 7000);
    }

    // main.js, at the top of a frame
    F.start = function () {
        const now = performance.now();
        // a long wait between two frames is the browser's doing, not the game's code
        if (!away && endAt && now - endAt > LONG && !document.hidden) note({ ms: Math.round(now - endAt), part: 'the browser, between two frames' }, 'The game stood still for ' + secs(now - endAt) + ', waiting for the browser.');
        frameAt = now; parts = {}; part = ''; partAt = now;
    };
    // main.js, before each part of a frame: the name is what the list will say
    F.part = function (name) {
        const now = performance.now();
        if (part) parts[part] = (parts[part] || 0) + now - partAt;
        part = name; partAt = now;
    };
    // main.js, at the end of a frame
    F.frame = function () {
        F.part('');
        const now = performance.now(), ms = now - frameAt;
        endAt = now;
        if (away) { away = false; return; }
        if (document.hidden || !window.Game || !Game.started) return;
        if (!startedAt) startedAt = now;
        if (ms < LONG || now - startedAt < WARM_UP) return;                 // (the first frames of a game are always slow: everything is drawn for the first time)
        let slow = '', most = 0;
        Object.keys(parts).forEach(k => { if (parts[k] > most) { most = parts[k]; slow = k; } });
        note({ ms: Math.round(ms), part: slow, partMs: Math.round(most) }, 'The game froze for ' + secs(ms) + '. The slow part was ' + slow + ' (' + secs(most) + ').');
    };
    // an error thrown by the game's code in the middle of a frame
    F.error = function (e) {
        const text = String(e && e.message || e);
        const line = e && e.stack ? (String(e.stack).split('\n').find(l => /js\/[a-z]+\.js/.test(l)) || '').replace(/^.*js\//, '').replace(/\?v=\d+/, '').replace(/\)?\s*$/, '') : '';
        if (text === lastError) return;                                  // (the same one every frame: once is enough)
        lastError = text;
        try { console.error(e); } catch (x) { /* (no console) */ }
        saidAt = -QUIET;                                                // (an error is always said)
        note({ error: text, line, part }, 'Game error in ' + (part || 'the game') + ': ' + text + (line ? ' (' + line + ')' : '') + '.');
    };

    // the list as lines of words, newest first (the SAVES panel)
    F.lines = function () {
        return read().reverse().map(x => {
            const d = new Date(x.at), when = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
            const what = x.error ? 'ERROR in ' + (x.part || 'the game') + ': ' + x.error + (x.line ? ' (' + x.line + ')' : '')
                : 'froze ' + secs(x.ms) + ': ' + x.part + (x.partMs ? ' took ' + secs(x.partMs) : '');
            return when + '   ' + what + (x.where ? '   [' + x.where + ']' : '');
        });
    };
    F.list = read;
    F.clear = () => write([]);
    return F;
})();
