// tokyo-driver1 v2 — how many people have played (the owner asked for a visitor counter, Dec 2026).
//
// The game is plain files with no server of its own, so the counting is done by a free outside
// counter, Abacus (abacus.jasoncameron.dev, no account needed): asking it to "hit" a name adds
// one and gives the number back, asking to "get" it only reads. We keep two numbers there:
//
//   players   one for every device that has got into the game (past the sign-in and the money
//             screen). A device is counted once and remembers it in td_counted.
//   games     one for every time the game is opened.
//
//   stars     the game's own likes (the owner asked, Dec 2026: a real star on GitHub needs a
//             GitHub account, and some players have none). The GIVE A STAR side button adds
//             one; a device gives one star and remembers it in td_starred.
//
// Nothing about the player is sent, only those names. The numbers are added to on the real
// site alone (CFG.SITE): on localhost and on the home Wi-Fi address they are read and shown,
// never added to, and GIVE A STAR says so. If the counter cannot be reached the game carries on without it and the line
// on the start menu stays hidden.
//
// Abacus forgets a number that nobody has added to for 168 days.
//
// Tests: localStorage.td_counter = '<some other name>' counts under that name, on any address.
window.Visits = (function () {
    const V = {};
    const COUNTER = 'https://abacus.jasoncameron.dev';
    const KEPT = 'td_counted';                       // on this device: the name it was counted under
    const STARRED = 'td_starred';                    // on this device: the name its star was given under
    const TEST = read('td_counter');
    const NAME = TEST || 'bay-area-driver-1';        // what our two numbers are filed under at Abacus
    V.players = null; V.games = null; V.stars = null;

    function read(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }

    function onSite() {
        try { return location.hostname === new URL(CFG.SITE).hostname; } catch (e) { return false; }
    }

    // 'hit' adds one, 'get' only reads. Gives the number, or null when it could not be had.
    function ask(what, key) {
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(), 8000);
        return fetch(COUNTER + '/' + what + '/' + NAME + '/' + key, { signal: stop.signal, cache: 'no-store' })
            .then(r => r.status === 404 ? { value: 0 } : r.ok ? r.json() : null)      // 404: nobody counted yet
            .then(d => d && typeof d.value === 'number' ? d.value : null)
            .catch(() => null)
            .then(n => { clearTimeout(timer); return n; });
    }

    function show() {
        const line = document.getElementById('menu-count');
        if (!line || !V.players) return;                 // nothing to boast of yet: leave the line out
        let text = V.players.toLocaleString() + (V.players === 1 ? ' person has played' : ' people have played');
        if (V.games) text += ' · opened ' + V.games.toLocaleString() + (V.games === 1 ? ' time' : ' times');
        line.textContent = text;
        line.style.display = 'block';
    }

    // GIVE A STAR (ui.js). Answers with how it went: 'given' (V.stars is the new count),
    // 'already' (this device gave its star before), 'offsite' (not the real site: nothing is
    // counted here) or 'failed' (the counter did not answer: the player can try again).
    V.starred = () => read(STARRED) === NAME;
    V.star = function () {
        if (V.starred()) return Promise.resolve('already');
        if (!TEST && !onSite()) return Promise.resolve('offsite');
        return ask('hit', 'stars').then(n => {
            if (n === null) return 'failed';
            V.stars = n;
            try { localStorage.setItem(STARRED, NAME); } catch (e) {}
            return 'given';
        });
    };

    // Called once the player is in (main.js, after the sign-in and the money screen).
    V.start = function () {
        const adds = !!TEST || onSite();
        const isNew = adds && read(KEPT) !== NAME;
        ask(isNew ? 'hit' : 'get', 'players').then(n => {
            if (n === null) return;
            V.players = n;
            if (isNew) { try { localStorage.setItem(KEPT, NAME); } catch (e) {} }
            show();
        });
        ask(adds ? 'hit' : 'get', 'games').then(n => {
            if (n === null) return;
            V.games = n;
            show();
        });
    };

    return V;
})();
