// save.js — accounts, per-account saves, login gate and $25 pay gate for tokyo-driver1.
// Ported from the old index.html (login gate, pay gate, tdKey/tdSession). Plain script,
// no modules: exposes window.Save. Needs nothing else; builds its own DOM + CSS.
//
//   Save.boot()          -> Promise<{ account, isCreator }>, resolves once the player may play
//   Save.account()       -> 'creator' | '<lowercased email>' | 'guest'
//   Save.isCreator()
//   Save.get(key, fb) / Save.set(key, value)       per account, stored as 'td:<acct>:<key>'
//   Save.getGlobal(key, fb) / Save.setGlobal(...)  un-namespaced keys (td_pay_link, td_sound)
//   Save.signOut()       what SWITCH PLAYER did: forget who is signed in, reload
//
// Storage format matches the old game so existing saves load as they are: numbers and
// objects are JSON ('td:<acct>:coins' = 120, 'ownedCars' = ["starter"]), strings are stored
// raw ('selectedCar' = starter, 'paid' = yes). get() tries JSON first and falls back to the
// raw string, so a string that looks like JSON (e.g. "123") reads back as the number.
//
// !! deliveryLevel and deliveryCooldownEnd used to be stored un-namespaced
// (localStorage 'deliveryLevel' / 'deliveryCooldownEnd'), so every account on a browser
// shared one delivery progress. v2 must store them with Save.set('deliveryLevel', n) and
// Save.set('deliveryCooldownEnd', t) so they are per account. Do not read the old keys.
(function () {
    'use strict';

    const SESSION_KEY = 'td_login';     // sessionStorage: who is signed in in this tab
    const ACCT_KEY = 'td_accounts';     // localStorage: { email: code } made on this browser
    const PAY_LINK_KEY = 'td_pay_link'; // localStorage: payment link, set by the creator
    const REMEMBER_KEY = 'td_remember'; // localStorage: a login installed by a #play link (your own phone): stays signed in
    const CREATOR_PASS_KEY = 'td_creator_pass';   // localStorage: the creator password as typed on this device, for the MY EMAIL & PASSWORD panel (see loginInfo)
    // The creator signs in with the owner email plus the creator password. Only SHA-256 hashes
    // are kept here, so the page shows no secrets. There was a money code too, one code for
    // every player who had paid, typed into a box on the money screen: the owner had it taken
    // out (Dec 2026), since he and his dad want to set each player up themselves.
    const CREATOR_EMAIL_HASH = '6ee032b5ef8ee117025d16bb28a092236b878467917535b29b3d6fac1f25fb8a';   // of the owner email with only its letters and digits kept (see norm)
    const OWNER_EMAIL = 'yugveer.18@gmail.com';  // "Contact Owner" emails this address
    const CREATOR_PASS_HASH = '490218043cd686f8b85d564602af99bfb4dfeb9b2e94876c96395f0f9e797322';   // the creator's own password, kept only as its SHA-256

    // ---------- CSS (copied from the old index.html) ----------
    const CSS = `
        /* Title board: tokyo-driver1 / PLAY */
        #splash-gate {
            position: fixed; inset: 0; z-index: 3100; display: flex; flex-direction: column;
            justify-content: center; align-items: center; color: #fff; font-family: monospace;
            background: radial-gradient(ellipse at 50% 30%, #16233f 0%, #0b1020 55%, #05070e 100%);
        }
        #splash-gate h1 {
            font-size: clamp(2.4rem, 8vw, 5rem); letter-spacing: 6px; color: #00e5ff; margin: 0 0 10px;
            text-shadow: 0 0 30px rgba(0, 229, 255, 0.7), 0 0 60px rgba(0, 229, 255, 0.3);
        }
        #splash-gate p { color: #9ab; font-size: 0.95rem; margin: 0 0 36px; text-align: center; max-width: 520px; line-height: 1.5; padding: 0 20px; }
        #splash-play {
            padding: 22px 90px; font-size: 1.8rem; font-weight: 900; letter-spacing: 6px; border: none; border-radius: 50px;
            color: #06290f; background: linear-gradient(135deg, #7cf7a8, #38d66b); box-shadow: 0 0 50px rgba(56, 214, 107, 0.6); cursor: pointer; font-family: inherit;
        }
        #splash-play:hover { transform: scale(1.04); }
        #splash-gate small { position: absolute; bottom: 24px; color: #567; font-size: 0.75rem; }
        /* Login Gate (first-visit email + code) */
        #login-gate {
            position: fixed;
            inset: 0;
            background: linear-gradient(135deg, #0d0d1a, #101a2e);
            z-index: 3000;
            display: flex;
            flex-direction: column;
            align-items: center;
            overflow-y: auto;                 /* (a short screen scrolls: the note and the card are centred by their own margins, which never cut the top off) */
            padding: 12px 0;
            box-sizing: border-box;
            color: #fff;
            font-family: monospace;
        }
        #login-gate .lg-keep { margin-top: auto; flex-shrink: 0; }
        #login-gate .lg-card { margin-bottom: auto; flex-shrink: 0; }
        #login-gate .lg-card {
            background: rgba(10, 14, 26, 0.9);
            border: 1px solid rgba(0, 229, 255, 0.3);
            border-radius: 16px;
            padding: 40px 44px;
            width: min(90vw, 420px);
            box-shadow: 0 0 40px rgba(0, 229, 255, 0.15);
            display: flex;
            flex-direction: column;
        }
        /* the reminder over the card: a player who forgets his code cannot get back into his game */
        #login-gate .lg-keep {
            width: min(90vw, 420px);
            box-sizing: border-box;
            margin-bottom: 14px;
            padding: 12px 16px;
            background: rgba(255, 210, 30, 0.12);
            border: 1px solid #ffd21e;
            border-radius: 12px;
            color: #ffd21e;
            font-size: 0.86rem;
            font-weight: bold;
            letter-spacing: 1px;
            text-align: center;
            line-height: 1.5;
        }
        #login-gate .lg-keep span {
            display: block;
            color: #d8c98a;
            font-size: 0.74rem;
            font-weight: normal;
            letter-spacing: 0;
        }
        #login-gate h2 {
            font-size: 1.9rem;
            letter-spacing: 3px;
            text-align: center;
            color: #00e5ff;
            margin: 0 0 6px;
            text-shadow: 0 0 18px rgba(0, 229, 255, 0.6);
        }
        #login-gate .lg-sub {
            text-align: center;
            color: #8aa;
            font-size: 0.82rem;
            margin: 0 0 26px;
            line-height: 1.5;
        }
        #login-gate label {
            font-size: 0.72rem;
            letter-spacing: 1px;
            color: #7fa;
            text-transform: uppercase;
            margin-bottom: 6px;
        }
        #login-gate input {
            width: 100%;
            box-sizing: border-box;
            padding: 13px 14px;
            margin-bottom: 18px;
            background: #0a0f1c;
            border: 1px solid #23324a;
            border-radius: 9px;
            color: #eaf6ff;
            font-size: 1rem;
            font-family: monospace;
            outline: none;
            transition: border-color 0.15s, box-shadow 0.15s;
        }
        #login-gate input:focus {
            border-color: #00e5ff;
            box-shadow: 0 0 0 3px rgba(0, 229, 255, 0.15);
        }
        #login-gate #lg-error {
            color: #ff5d6c;
            font-size: 0.78rem;
            min-height: 1.1em;
            text-align: center;
            margin: -8px 0 12px;
        }
        #login-gate #lg-enter {
            padding: 14px;
            background: linear-gradient(135deg, #00ff88, #00cc66);
            color: #04120b;
            border: none;
            border-radius: 10px;
            font-size: 1.05rem;
            font-weight: bold;
            letter-spacing: 2px;
            font-family: monospace;
            cursor: pointer;
            transition: transform 0.15s, box-shadow 0.15s;
        }
        /* the question when the email already has a game here and the code is not its code */
        #login-gate #lg-taken { display: none; margin-top: 16px; padding: 14px; border: 1px solid #ff8c00; border-radius: 10px; background: rgba(255, 140, 0, 0.1); }
        #login-gate #lg-taken.on { display: block; }
        #login-gate #lg-taken p { margin: 0 0 12px; color: #ffcf8a; font-size: 0.86rem; line-height: 1.5; text-align: center; }
        #login-gate .lg-yesno { display: flex; gap: 10px; }
        #login-gate .lg-yesno button { flex: 1; padding: 11px; border: none; border-radius: 8px; font-family: monospace; font-size: 0.95rem; font-weight: bold; letter-spacing: 2px; cursor: pointer; }
        #login-gate #lg-yes { background: linear-gradient(135deg, #ffb347, #ff8c00); color: #201400; }
        #login-gate #lg-no { background: #1b2740; color: #cfe; border: 1px solid #35486a; }
        #login-gate #lg-enter:hover {
            transform: translateY(-1px);
            box-shadow: 0 8px 24px rgba(0, 255, 136, 0.3);
        }

        /* Pay gate ($25 to play) */
        #pay-gate {
            position: fixed;
            inset: 0;
            z-index: 2500;
            background: linear-gradient(135deg, #0d0d1a, #101a2e);
            display: flex;
            align-items: center;
            justify-content: center;
            color: #fff;
            font-family: monospace;
        }
        #pay-gate .pay-card {
            background: rgba(10, 14, 26, 0.92);
            border: 1px solid rgba(0, 229, 255, 0.3);
            border-radius: 16px;
            padding: 38px 44px;
            width: min(90vw, 400px);
            text-align: center;
            box-shadow: 0 0 40px rgba(0, 229, 255, 0.15);
        }
        #pay-gate h2 {
            font-size: 1.5rem;
            letter-spacing: 3px;
            color: #00e5ff;
            margin: 0 0 10px;
            text-shadow: 0 0 18px rgba(0, 229, 255, 0.6);
        }
        #pay-gate .pay-price {
            font-size: 3.6rem;
            font-weight: bold;
            color: #00ff88;
            line-height: 1;
            margin: 6px 0 10px;
            text-shadow: 0 0 24px rgba(0, 255, 136, 0.5);
        }
        /* who to write to, said straight out on the page (the owner asked, Dec 2026): it used to show only after PAY $25 */
        #pay-gate .pay-mail { color: #dfe; font-size: 0.95rem; line-height: 1.5; margin: 0 0 10px; }
        #pay-gate .pay-mail b { display: block; color: #ffd21e; font-size: 1.12rem; user-select: all; overflow-wrap: anywhere; }
        #pay-gate .pay-sub { color: #8aa; font-size: 0.82rem; line-height: 1.5; margin: 0 0 22px; }
        #pay-btn, #paid-btn {
            width: 100%;
            padding: 15px;
            border: none;
            border-radius: 10px;
            font-size: 1.05rem;
            font-weight: bold;
            letter-spacing: 2px;
            font-family: monospace;
            cursor: pointer;
            background: linear-gradient(135deg, #00ff88, #00cc66);
            color: #04120b;
        }
        #paid-btn { background: linear-gradient(135deg, #ffb347, #ff8c00); color: #201400; }
        #pay-gate .pay-row { display: flex; gap: 8px; }
        #pay-gate .pay-row #pay-btn { flex: 1; }
        #pay-plans { display: none; margin-top: 14px; }
        #pay-plans.on { display: block; }
        #pay-plans .plans { display: grid; grid-template-columns: minmax(0, 220px); justify-content: center; gap: 8px; margin-bottom: 12px; }
        #pay-plans .plan { background: #101a2e; border: 1px solid rgba(0, 229, 255, 0.25); border-radius: 12px; padding: 12px 6px; }
        #pay-plans .plan b { display: block; font-size: 1.5rem; color: #00ff88; }
        #pay-plans .plan span { display: block; font-size: 0.72rem; color: #8aa; margin: 4px 0 8px; }
        #pay-plans .plan a { display: inline-block; font-size: 0.7rem; padding: 6px 8px; border-radius: 8px; background: #00e5ff22; color: #00e5ff; text-decoration: none; border: 1px solid #00e5ff55; }
        #pay-other { width: 100%; margin-top: 14px; padding: 9px; border: 1px solid #35486a; border-radius: 10px; background: none; color: #8aa; font-family: monospace; font-size: 0.72rem; letter-spacing: 1px; cursor: pointer; }
        #trial7 { width: 100%; margin-top: 10px; padding: 12px; border: 1px solid #ffb34766; border-radius: 10px; font-family: monospace; font-weight: bold; letter-spacing: 1px; cursor: pointer; background: #2a2010; color: #ffb347; }
        #pay-after { display: none; margin-top: 18px; }
        #pay-after .pay-sub { margin: 0 0 10px; }
        #pay-note { color: #ff5d6c; font-size: 0.76rem; min-height: 1em; margin-top: 12px; }
        #contact-owner {
            display: none;
            margin-top: 12px;
            padding: 12px;
            border-radius: 10px;
            background: #0072ff;
            color: #fff;
            font-family: monospace;
            font-size: 0.95rem;
            font-weight: bold;
            letter-spacing: 2px;
            text-decoration: none;
            text-align: center;
        }
        #contact-owner:hover { background: #1a85ff; }

        /* Creator sign on the side */
        #creator-side { position: fixed; right: 22px; bottom: 22px; text-align: right; }
        #creator-btn {
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.25);
            border-radius: 10px;
            color: #cfe;
            padding: 12px 16px;
            font-family: monospace;
            font-size: 0.8rem;
            letter-spacing: 1px;
            cursor: pointer;
        }
        #creator-btn:hover { border-color: #00e5ff; color: #00e5ff; }
        #creator-box {
            display: none;
            margin-top: 10px;
            background: rgba(10, 14, 26, 0.95);
            border: 1px solid rgba(0, 229, 255, 0.3);
            border-radius: 10px;
            padding: 14px;
            width: 210px;
            text-align: left;
        }
        #creator-box label { display: block; font-size: 0.66rem; color: #7fa; letter-spacing: 1px; margin-bottom: 6px; text-transform: uppercase; }
        #creator-input {
            width: 100%; box-sizing: border-box; padding: 9px;
            background: #0a0f1c; border: 1px solid #23324a; border-radius: 7px;
            color: #eaf6ff; font-family: monospace; font-size: 0.85rem; outline: none;
        }
        #creator-input:focus { border-color: #00e5ff; }
        #creator-go {
            width: 100%; margin-top: 8px; padding: 9px;
            background: #0072ff; color: #fff; border: none; border-radius: 7px;
            font-family: monospace; font-size: 0.8rem; letter-spacing: 1px; cursor: pointer;
        }
        #creator-err { color: #ff5d6c; font-size: 0.7rem; min-height: 1em; margin-top: 6px; }
    `;

    const LOGIN_HTML = `
        <div class="lg-keep">MAKE SURE TO KEEP TRACK OF YOUR PASSWORD<span>Write your email and your code down. You need them to get back into your game.</span></div>
        <div class="lg-card">
            <h2>Bay Area Driver 1</h2>
            <p class="lg-sub">Enter your email and create a code to play.<br>You'll only do this once.</p>
            <label for="lg-email">Email</label>
            <input id="lg-email" type="email" autocomplete="email" placeholder="you@example.com" />
            <label for="lg-code">Create a code</label>
            <input id="lg-code" type="password" autocomplete="new-password" placeholder="Make up a code (4+ characters)" />
            <div id="lg-error"></div>
            <button id="lg-enter">ENTER</button>
            <div id="lg-taken">
                <p>This is already somebody's account.<br>Are you sure you want to go into their account?</p>
                <div class="lg-yesno"><button id="lg-yes">YES</button><button id="lg-no">NO</button></div>
            </div>
        </div>
        <div id="creator-side">
            <button id="creator-btn">I AM CREATOR</button>
            <div id="creator-box">
                <label for="creator-input">Owner email</label>
                <input id="creator-input" type="email" placeholder="owner email" autocomplete="off" />
                <label for="creator-pass" style="margin-top:8px">Password</label>
                <input id="creator-pass" type="password" placeholder="creator password" autocomplete="off" />
                <button id="creator-go">ENTER</button>
                <div id="creator-err"></div>
            </div>
        </div>
    `;

    const SPLASH_HTML = `
        <h1>Bay Area Driver 1</h1>
        <p>Drive the Bay Area: San Francisco to San Jose, Oakland to Fremont, three bridges over the water.<br>You need money to play: email <b>${OWNER_EMAIL}</b> to get it.</p>
        <button id="splash-play">PLAY</button>
        <small>Questions and money: ${OWNER_EMAIL}</small>
    `;

    const PAY_HTML = `
        <div class="pay-card">
            <h2>Bay Area Driver 1</h2>
            <div class="pay-price">PAY $25</div>
            <p class="pay-mail">Please email<b>${OWNER_EMAIL}</b>to get the game.</p>
            <p class="pay-sub">You have to pay $25 for this game, once, and it is yours for good. There is nothing to pay for inside the game.</p>
            <div class="pay-row"><button id="pay-btn">PAY $25</button></div>
            <div id="pay-plans">
                <div class="plans">
                    <div class="plan"><b>$25</b><span>once, and the game is yours to keep</span><a id="mail-once" href="#">EMAIL TO PAY</a></div>
                </div>
                <p class="pay-sub" style="margin-bottom:8px">To play you have to email the owner at<br>
                   <b style="color:#fff;font-size:1.1em">${OWNER_EMAIL}</b><br>
                   Write your game login in the email:<br>
                   <b id="pay-login" style="color:#7fa"></b><br>
                   The owner writes back and sets the game up for you.</p>
                <button id="copy-owner" class="toggle-btn">COPY THE OWNER'S EMAIL ADDRESS</button>
            </div>
            <div id="pay-note"></div>
            <button id="pay-other">SIGN IN AS SOMEBODY ELSE</button>
        </div>
    `;

    // ---------- session + storage ----------
    // Who's signed in lives in sessionStorage: it survives reloads in the same tab but is
    // gone when the tab closes, so the next person to open the game gets the login screen
    // instead of walking into the last player's account.
    // Somebody who typed an email that already has a game here, with the wrong code, and said
    // YES to going in anyway (the owner asked, Dec 2026). He is not given that player's game:
    // he gets a game of his own under the email plus this ending (no email has a space in it,
    // so it can never be a real account's name), and it has not paid, so he lands on the money
    // screen however long ago the real player paid.
    const VISITOR = ' (visitor)';
    const session = {
        get() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } },
        set(v) { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(v)); } catch (e) {} },
        clear() { try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} }
    };

    function account() {
        const s = session.get();
        if (!s) return 'guest';
        if (s.type === 'creator') return 'creator';
        const e = s.email || 'guest';
        if (e === 'creator') return 'guest';                                  // (only a creator session is the creator, whatever its email says)
        return s.visitor ? e + VISITOR : e;                                   // (a visitor never touches the real account's save: see askVisitor)
    }
    function isCreator() { return account() === 'creator'; }
    // Is this the owner's device? Yes in a tab signed in as the creator, on a device where the
    // creator password has been typed (it is kept there for the MY EMAIL & PASSWORD panel), and
    // when `typed` is that password. For the star count page (stars.html), which is his alone.
    // The kept copy is not trusted by itself: it has to be the real password.
    async function ownerHere(typed) {
        if (isCreator()) return true;
        let kept = ''; try { kept = localStorage.getItem(CREATOR_PASS_KEY) || ''; } catch (e) {}
        const pass = String(typed || kept).replace(/\s+/g, '');
        return !!pass && await sha256HexOf(pass) === CREATOR_PASS_HASH;
    }
    function nsKey(name) { return 'td:' + account() + ':' + name; }

    let frozen = false;                                                     // (set once a backup has been put back: see restore)
    function readRaw(k, fallback) {
        let raw = null;
        try { raw = localStorage.getItem(k); } catch (e) {}
        if (raw === null) return fallback;
        try { return JSON.parse(raw); } catch (e) { return raw; }
    }
    function writeRaw(k, value) {
        if (frozen) return;                                                 // (a save has just been put back: nothing may write over it before the page reloads)
        try {
            if (value === undefined || value === null) localStorage.removeItem(k);
            else localStorage.setItem(k, typeof value === 'string' ? value : JSON.stringify(value));
        } catch (e) {}
    }

    function readAccounts() {
        try { return JSON.parse(localStorage.getItem(ACCT_KEY) || '{}') || {}; } catch (e) { return {}; }
    }

    // One-time move from the very old single-save version: one login {email, code} in
    // localStorage 'td_login' and one shared save in 'coins' / 'ownedCars' / 'selectedCar'.
    // Carry both into the per-account system so returning players keep code and progress.
    function migrateOldKeys() {
        try {
            const old = JSON.parse(localStorage.getItem('td_login') || 'null');
            let acct = null;
            if (old && old.type === 'creator') acct = 'creator';
            else if (old && old.email && old.code) {
                acct = String(old.email).trim().toLowerCase();
                const accts = readAccounts();
                if (!Object.prototype.hasOwnProperty.call(accts, acct)) {
                    accts[acct] = old.code;
                    localStorage.setItem(ACCT_KEY, JSON.stringify(accts));
                }
            }
            if (acct) {
                ['coins', 'ownedCars', 'selectedCar'].forEach(function (k) {
                    const v = localStorage.getItem(k);
                    if (v !== null && localStorage.getItem('td:' + acct + ':' + k) === null) {
                        localStorage.setItem('td:' + acct + ':' + k, v);
                    }
                });
            }
        } catch (e) {}
        // Logins used to be remembered forever in localStorage; drop the old one now that it's moved.
        try { localStorage.removeItem('td_login'); } catch (e) {}
    }

    function runUrlSwitches() {
        const where = location.hash + location.search;
        // #creator — while developing on your own machine, sign in as the creator straight
        // away (skips the title, login and money screens). Only honoured on localhost, so
        // the public site never has a password-free door.
        const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
        if (local && /[#?&]creator\b/i.test(where)) {
            session.set({ type: 'creator', ts: Date.now() });
            // #creator&carry — and straight on to the public site with this saved game (see #bring)
            carryOut = /[#?&]carry\b/i.test(where);
            try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
        }
        // #reset — just sign out. Accounts and saved games are kept.
        if (/[#?&]reset\b/i.test(where)) {
            session.clear();
            try { localStorage.removeItem(REMEMBER_KEY); localStorage.removeItem(CREATOR_PASS_KEY); } catch (e) {}
            try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
        }
        // #wipe — erase EVERYTHING for a totally fresh start: every account (emails +
        // codes), every saved game, every paid flag, and the payment link.
        if (/[#?&]wipe\b/i.test(where)) {
            try {
                const doomed = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    // Everything this game owns: namespaced saves plus its top-level keys.
                    if (k && (k.indexOf('td:') === 0 || k.indexOf('td_') === 0 ||
                              k === 'coins' || k === 'ownedCars' || k === 'selectedCar')) {
                        doomed.push(k);
                    }
                }
                doomed.forEach(function (k) { localStorage.removeItem(k); });
                session.clear();
                Save.wiped = doomed.length;
            } catch (e) {}
            try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
        }
    }

    // ---------- DOM ----------
    function whenBody(fn) {
        if (document.body) fn();
        else document.addEventListener('DOMContentLoaded', fn, { once: true });
    }
    function injectCss() {
        if (document.getElementById('save-gate-css')) return;
        const st = document.createElement('style');
        st.id = 'save-gate-css';
        st.textContent = CSS;
        document.head.appendChild(st);
    }
    function makeGate(id, html) {
        injectCss();
        const el = document.createElement('div');
        el.id = id;
        el.innerHTML = html;
        // Typing in a gate must never reach the game's driving key handlers.
        ['keydown', 'keyup', 'keypress'].forEach(function (t) {
            el.addEventListener(t, function (e) { e.stopPropagation(); });
        });
        document.body.appendChild(el);
        return el;
    }

    function showLoginGate() {
        return new Promise(function (resolve) {
            const gate = makeGate('login-gate', LOGIN_HTML);
            const emailEl = gate.querySelector('#lg-email');
            const codeEl = gate.querySelector('#lg-code');
            const errEl = gate.querySelector('#lg-error');
            // Sign in to an existing account, or create a brand new game
            function submit() {
                const email = emailEl.value.trim().toLowerCase();
                const code = codeEl.value;
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    errEl.textContent = 'Enter a valid email address.'; emailEl.focus(); return;
                }
                if (code.length < 4) {
                    errEl.textContent = 'Your code must be at least 4 characters.'; codeEl.focus(); return;
                }
                const accounts = readAccounts();
                if (Object.prototype.hasOwnProperty.call(accounts, email)) {
                    // Returning player: the right code goes straight into his own game. Any other
                    // code and the page asks whether you mean to go into somebody else's account.
                    if (accounts[email] !== code) { askVisitor(email); return; }
                } else {
                    // New email = brand new account with its own fresh game.
                    accounts[email] = code;
                    try { localStorage.setItem(ACCT_KEY, JSON.stringify(accounts)); } catch (e) {}
                }
                session.set({ type: 'player', email: email, ts: Date.now() });
                // No reload needed: nothing has loaded this account's save yet.
                gate.remove();
                resolve();
            }
            // YES makes you a visitor (see VISITOR): a game of your own that has not paid, so the
            // money screen comes next. NO goes back to the two boxes.
            const taken = gate.querySelector('#lg-taken');
            let asked = '';
            function askVisitor(email) { asked = email; errEl.textContent = ''; taken.classList.add('on'); }
            function hideAsk() { asked = ''; taken.classList.remove('on'); }
            gate.querySelector('#lg-yes').addEventListener('click', function () {
                if (!asked) return;
                session.set({ type: 'player', email: asked, visitor: true, ts: Date.now() });
                gate.remove();
                resolve();
            });
            gate.querySelector('#lg-no').addEventListener('click', function () {
                hideAsk();
                errEl.textContent = 'Wrong code for that email.'; codeEl.focus(); codeEl.select();
            });
            emailEl.addEventListener('input', hideAsk);
            codeEl.addEventListener('input', hideAsk);
            gate.querySelector('#lg-enter').addEventListener('click', submit);
            emailEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') codeEl.focus(); });
            codeEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
            setTimeout(function () { emailEl.focus(); }, 50);

            // (the I AM CREATOR box is on this first screen now, not on the money screen: the owner asked, Dec 2026)
            // Creator sign-in: the owner email plus the creator password, both checked by hash.
            const box = gate.querySelector('#creator-box');
            const input = gate.querySelector('#creator-input');
            const passInput = gate.querySelector('#creator-pass');
            const err = gate.querySelector('#creator-err');
            gate.querySelector('#creator-btn').addEventListener('click', function () {
                box.style.display = (box.style.display === 'block') ? 'none' : 'block';
                if (box.style.display === 'block') input.focus();
            });
            // Be forgiving: only the letters and digits count, so capitals, spaces, the dots
            // Gmail ignores anyway and even a missing @ (autofill drops it) all still sign in.
            function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
            async function tryCreator() {
                const emailOk = await sha256HexOf(norm(input.value)) === CREATOR_EMAIL_HASH;
                const passOk = await sha256HexOf(passInput.value.replace(/\s+/g, '')) === CREATOR_PASS_HASH;
                if (emailOk && passOk) {
                    session.set({ type: 'creator', ts: Date.now() });
                    try { localStorage.setItem(CREATOR_PASS_KEY, passInput.value.replace(/\s+/g, '')); } catch (e) {}   // (so the owner can look it up on this device: loginInfo)
                    gate.remove();
                    resolve();
                } else {
                    err.textContent = emailOk ? 'That password isn\'t right.' : 'That is not the owner email.';
                    (emailOk ? passInput : input).select();
                }
            }
            gate.querySelector('#creator-go').addEventListener('click', tryCreator);
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') passInput.focus(); });
            passInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') tryCreator(); });
        });
    }

    // 'paid2': the money gate was re-armed on 2026-10-24, so old 'paid' flags no longer count.
    // A free trial counts as paid until its day runs out (one trial per account).
    function trialLeftMs() { const until = Number(readRaw(nsKey('trialUntil'), 0)) || 0; return until - Date.now(); }
    function isPaid() { return readRaw(nsKey('paid2'), null) === 'yes' || trialLeftMs() > 0; }
    // The free trial this player is on: how many days it was for (0 if started before that was
    // kept) and how long is left. null for the creator, for someone who has paid, and for
    // someone who never took a trial.
    function trial() {
        if (isCreator() || readRaw(nsKey('paid2'), null) === 'yes' || readRaw(nsKey('trialUsed'), null) !== 'yes') return null;
        return { days: Number(readRaw(nsKey('trialDays'), 0)) || 0, leftMs: trialLeftMs() };
    }

    // A new player's seven days (the owner asked, Dec 2026: no money screen at the start, you
    // sign in and drive, "but don't tell anybody"): they start by themselves the first time an
    // account gets past the sign-in, nothing on the screen says so, and when they are over the
    // money screen comes, with no trial to take. One lot per account, as the old trial was.
    function startQuietDays() {
        if (isCreator() || readRaw(nsKey('paid2'), null) === 'yes' || readRaw(nsKey('trialUsed'), null) === 'yes') return;
        writeRaw(nsKey('trialUsed'), 'yes');
        writeRaw(nsKey('trialUntil'), String(Date.now() + 7 * 86400000));
        writeRaw(nsKey('trialDays'), '7');
    }

    // $25 pay gate. Payment happens on the payment company's own secure site --
    // this page never asks for card details.
    // Title board: "tokyo-driver1 — PLAY". Shown before the login and pay screens.
    function showSplash() {
        return new Promise(function (resolve) {
            const gate = makeGate('splash-gate', SPLASH_HTML);
            gate.querySelector('#splash-play').addEventListener('click', function () { gate.remove(); resolve(); });
        });
    }

    function showPayGate() {
        return new Promise(function (resolve) {
            const gate = makeGate('pay-gate', PAY_HTML);
            const noteEl = gate.querySelector('#pay-note');
            // The player writes the email themselves in their own Gmail; we show their login so
            // they can put it in the message, and a button to copy the owner's address.
            gate.querySelector('#pay-login').textContent = account() || '(not signed in)';
            gate.querySelector('#copy-owner').addEventListener('click', function () {
                const done = () => { noteEl.textContent = 'Copied. Now open Gmail and send the email to ' + OWNER_EMAIL + '.'; };
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(OWNER_EMAIL).then(done, done); else done();
            });

            // PAY $25 opens the one price ($25, once); EMAIL TO PAY drafts the email to the owner
            const plans = gate.querySelector('#pay-plans');
            const login = account() || '(not signed in)';
            [['mail-once', '$25, once']].forEach(function (pair) {
                const a = gate.querySelector('#' + pair[0]);
                a.href = 'mailto:' + OWNER_EMAIL + '?subject=' + encodeURIComponent('Bay Area Driver 1: ' + pair[1]) + '&body=' + encodeURIComponent('Hi, I want to play Bay Area Driver 1: ' + pair[1] + '.\nMy game login: ' + login + '\nPlease set the game up for me.');
            });
            gate.querySelector('#pay-btn').addEventListener('click', function () {
                plans.classList.toggle('on');
                const link = String(getGlobal(PAY_LINK_KEY, '') || '').trim();
                if (link) window.open(link, '_blank', 'noopener');
                noteEl.textContent = plans.classList.contains('on') ? 'Email ' + OWNER_EMAIL + ' to pay your $25. The owner sets the game up for you.' : '';
            });
            // There is no trial button here any more (the owner had it taken out, Dec 2026: a new
            // player's seven days start by themselves at sign-in, see startQuietDays, and this
            // screen is what comes after them). Do not add one back unasked.
            // Somebody else's turn on this device (the owner's, say): back to the sign-in screen.
            gate.querySelector('#pay-other').addEventListener('click', function () {
                session.clear(); try { localStorage.removeItem(REMEMBER_KEY); } catch (e) {}
                location.reload();
            });
        });
    }

    // ---------- public API ----------
    function get(key, fallback) { return readRaw(nsKey(key), fallback); }
    function set(key, value) { writeRaw(nsKey(key), value); }
    function getGlobal(key, fallback) { return readRaw(key, fallback); }
    function setGlobal(key, value) { writeRaw(key, value); }

    // #play=<token> — a link (or QR code) made on the owner's machine that carries a login and
    // a saved game: {t:'creator', p:password} or {e:email, c:code}, plus s: the account's save
    // keys. It signs that account in, writes the save over this browser's copy, and remembers
    // the login on this device (REMEMBER_KEY), so the phone it was scanned on never sees the
    // login screen again (#reset forgets it). The creator password is checked against its
    // hash, the same as typing it in.
    // The SHA-256 of a text, as hex. The browser's own (crypto.subtle) is only there on https
    // and on localhost. On a plain http address, as the home Wi-Fi server has (tools/serve.py),
    // it is missing and the creator password could not be checked, so there the sum is done here.
    async function sha256HexOf(text) {
        const bytes = new TextEncoder().encode(text);
        if (window.crypto && crypto.subtle) {
            const buf = await crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
        }
        return sha256Plain(bytes);
    }
    function sha256Plain(bytes) {
        // the constants: the fractional parts of the square and cube roots of the first primes
        const primes = [];
        for (let n = 2; primes.length < 64; n++) if (primes.every(function (p) { return n % p; })) primes.push(n);
        const frac = function (x) { return ((x - Math.floor(x)) * 4294967296) >>> 0; };
        const H = primes.slice(0, 8).map(function (p) { return frac(Math.sqrt(p)); });
        const K = primes.map(function (p) { return frac(Math.cbrt(p)); });
        // the message, padded: a 1 bit, zeros, then its length in bits
        const bits = bytes.length * 8, size = ((bytes.length + 9 + 63) >> 6) << 6;
        const data = new Uint8Array(size);
        data.set(bytes); data[bytes.length] = 0x80;
        const view = new DataView(data.buffer);
        view.setUint32(size - 8, Math.floor(bits / 4294967296)); view.setUint32(size - 4, bits >>> 0);
        const rot = function (x, n) { return (x >>> n) | (x << (32 - n)); };
        const w = new Uint32Array(64);
        for (let at = 0; at < size; at += 64) {
            for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
            for (let i = 16; i < 64; i++) {
                const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (let i = 0; i < 64; i++) {
                const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
                const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            [a, b, c, d, e, f, g, h].forEach(function (v, i) { H[i] = (H[i] + v) >>> 0; });
        }
        return H.map(function (v) { return v.toString(16).padStart(8, '0'); }).join('');
    }
    async function applyPlayLink() {
        const m = (location.hash + location.search).match(/[#?&]play=([A-Za-z0-9_-]+)/);
        if (!m) return;
        // (drop the token from the address so a reload never applies the save again; keep ?room=)
        const q = location.search.replace(/([?&])play=[^&]*&?/, '$1').replace(/[?&]$/, '');
        try { history.replaceState(null, '', location.pathname + q); } catch (e) {}
        let tok = null;
        try { tok = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return; }
        if (!tok) return;
        let login = null, acct = null;
        if (tok.t === 'creator' && tok.p && await sha256HexOf(String(tok.p).replace(/\s+/g, '')) === CREATOR_PASS_HASH) { login = { type: 'creator', ts: Date.now() }; acct = 'creator'; try { localStorage.setItem(CREATOR_PASS_KEY, String(tok.p).replace(/\s+/g, '')); } catch (e) {} }
        else if (tok.e && tok.c) {
            // a player's link: a real email, never 'creator'/'guest', and never another player's
            // account on this device with a different code
            acct = String(tok.e).trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(acct)) return;
            const accts = readAccounts();
            if (Object.prototype.hasOwnProperty.call(accts, acct) && accts[acct] !== tok.c) return;
            login = { type: 'player', email: acct, code: tok.c, ts: Date.now() };
            accts[acct] = tok.c;
            try { localStorage.setItem(ACCT_KEY, JSON.stringify(accts)); } catch (e) {}
        }
        if (!login) return;
        // (a player's link carries the save, never the paid/trial flags)
        const blocked = login.type === 'creator' ? [] : ['paid2', 'trialUntil', 'trialUsed', 'trialDays'];
        if (tok.s && typeof tok.s === 'object') Object.keys(tok.s).forEach(function (k) { if (blocked.indexOf(k) === -1) writeRaw('td:' + acct + ':' + k, tok.s[k]); });
        session.set(login);
        try { localStorage.setItem(REMEMBER_KEY, JSON.stringify(login)); } catch (e) {}
    }
    function rememberedLogin() {
        try { return JSON.parse(localStorage.getItem(REMEMBER_KEY) || 'null'); } catch (e) { return null; }
    }

    // #bring=<token> — the owner's saved game carried from one site to another (the owner plays
    // on his own Mac at localhost and wanted his coins, cars and houses on the public site too).
    // The token is the save alone, no login: {s: {key: stored text}}, made by Save.carryLink()
    // behind the SAVES panel's button. It is only taken by the creator, once he is signed in on
    // the site it was opened on (he types the password himself), after he says yes; what was
    // saved there is backed up first, so the SAVES panel can put it back.
    let brought = null, carryOut = false;
    function takeBringLink() {
        const m = location.hash.match(/[#&]bring=([A-Za-z0-9_-]+)/);
        if (!m) return;
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}   // (off the address: a reload must not bring it again)
        try { brought = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))).s; } catch (e) { brought = null; }
        if (!brought || typeof brought !== 'object') brought = null;
    }
    // the question, on the page itself (a browser's own confirm box cannot be answered everywhere)
    function askBring(coins) {
        return new Promise(function (resolve) {
            const box = document.createElement('div');
            box.id = 'bring-ask';
            box.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:#000c;font-family:system-ui,sans-serif';
            box.innerHTML = '<div style="background:#121826;border:1px solid #ffffff33;border-radius:16px;padding:22px;max-width:min(440px,90vw);color:#fff;text-align:center">' +
                '<div style="font-weight:800;font-size:1.1rem;margin-bottom:8px">Bring your saved game here?</div>' +
                '<div style="font-size:0.9rem;opacity:0.85;margin-bottom:16px">It has ' + coins.toLocaleString('en-US') + ' coins. The game saved on this site now is kept as a copy under SAVES.</div>' +
                '<button id="bring-yes" style="padding:10px 22px;border:0;border-radius:10px;font-weight:800;background:#38d66b;color:#04121c;cursor:pointer;margin-right:10px">YES, BRING IT</button>' +
                '<button id="bring-no" style="padding:10px 22px;border:1px solid #ffffff55;border-radius:10px;font-weight:800;background:none;color:#fff;cursor:pointer">NO</button></div>';
            document.body.appendChild(box);
            const done = function (yes) { box.remove(); resolve(yes); };
            box.querySelector('#bring-yes').onclick = function () { done(true); };
            box.querySelector('#bring-no').onclick = function () { done(false); };
        });
    }
    async function applyBringLink() {
        const data = brought; brought = null;
        if (!data || !isCreator()) return;
        if (!await askBring(Number(data.coins) || 0)) return;
        backup();
        const prefix = 'td:' + account() + ':';
        try {
            Object.keys(saveNow()).forEach(function (name) { if (!(name in data)) localStorage.removeItem(prefix + name); });
            Object.keys(data).forEach(function (name) { if (NOT_BACKED_UP.indexOf(name) === -1 && typeof data[name] === 'string') localStorage.setItem(prefix + name, data[name]); });
        } catch (e) {}
    }
    // the address that carries this account's save to the public site (the creator's only)
    function carryLink() {
        if (!isCreator()) return null;
        const text = JSON.stringify({ s: saveNow() });
        const token = btoa(unescape(encodeURIComponent(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        return ((window.CFG && CFG.SITE) || location.origin + location.pathname) + '#bring=' + token;
    }

    let bootPromise = null;
    function boot() {
        if (bootPromise) return bootPromise;
        bootPromise = new Promise(function (resolve) { whenBody(resolve); }).then(async function () {
            takeBringLink();
            runUrlSwitches();
            await applyPlayLink();
            if (!session.get() && rememberedLogin()) {                         // this device was set up with a #play link
                session.set(rememberedLogin());
                // (an unpaid remembered player would trap the device on the money screen: forget them)
                if (!isCreator() && !isPaid()) { session.clear(); try { localStorage.removeItem(REMEMBER_KEY); } catch (e) {} }
            }
            migrateOldKeys();
            if (!isCreator()) await showSplash();
            if (!session.get()) await showLoginGate();
            startQuietDays();
            if (!isCreator() && !isPaid()) await showPayGate();
            if (carryOut && isCreator() && carryLink()) { location.href = carryLink(); return new Promise(function () {}); }   // (off to the website: this page never starts)
            await applyBringLink();
            return { account: account(), isCreator: isCreator() };
        });
        return bootPromise;
    }

    // Sign out so someone else can play their own game on this device (old SWITCH PLAYER).
    // What the player signed in with, for the MY EMAIL & PASSWORD panel (the owner asked to be
    // able to look his own up: he kept forgetting it). A player's email and code are the ones he
    // made up on the login page (kept on this device in ACCT_KEY). The creator's password is in
    // the game's code only as a hash, so it can be shown only where he has typed it: it is kept
    // on that device from then on, shown to a creator session alone, and forgotten on sign-out.
    function loginInfo() {
        const s = session.get();
        if (!s) return null;
        if (s.type === 'creator') {
            let pass = null;
            try { pass = localStorage.getItem(CREATOR_PASS_KEY); } catch (e) {}
            return { creator: true, email: OWNER_EMAIL, code: pass || null };
        }
        const email = s.email || '';
        if (s.visitor) return { creator: false, email: email + VISITOR, code: null };   // (the code on record is the real player's, not his)
        return { creator: false, email: email, code: readAccounts()[email] || s.code || null };
    }

    // Change what a player signs in with (Settings; the owner asked for it). Leave either one
    // empty to keep it. The email is the name the saved game is kept under on this device, so a
    // new email means every key of the save moves to the new name, paid and trial flags with it.
    // Returns '' when done, or what is wrong. Not for the creator: his email and password are
    // part of the game's own code (as hashes), the same on every device, and a copy on one
    // device that the login trusted would let anybody make himself the creator.
    function changeLogin(newEmail, newCode) {
        const s = session.get();
        if (!s || s.type !== 'player') return 'Only a player\'s own login can be changed here.';
        if (s.visitor) return 'This is somebody else\'s account: only they can change its email or password.';
        const old = s.email, accounts = readAccounts();
        const email = String(newEmail || '').trim().toLowerCase() || old;
        const code = String(newCode || '') || accounts[old] || '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
        if (code.length < 4) return 'Your password must be at least 4 characters.';
        if (email !== old && Object.prototype.hasOwnProperty.call(accounts, email)) return 'That email already has a game on this device.';
        try {
            if (email !== old) {
                const from = 'td:' + old + ':', to = 'td:' + email + ':', mine = [];
                for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(from) === 0) mine.push(k); }
                mine.forEach(function (k) { localStorage.setItem(to + k.slice(from.length), localStorage.getItem(k)); });
                mine.forEach(function (k) { localStorage.removeItem(k); });
                delete accounts[old];
            }
            accounts[email] = code;
            localStorage.setItem(ACCT_KEY, JSON.stringify(accounts));
            const kept = rememberedLogin();                                    // (a login installed on this device by a #play link follows along)
            if (kept && kept.type === 'player' && kept.email === old) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ type: 'player', email: email, code: code, ts: Date.now() }));
        } catch (e) { return 'This browser would not save the change.'; }
        session.set({ type: 'player', email: email, ts: Date.now() });
        return '';
    }

    function signOut() {
        session.clear();
        try { localStorage.removeItem(REMEMBER_KEY); localStorage.removeItem(CREATOR_PASS_KEY); } catch (e) {}   // (a login installed by a #play link is forgotten too, and the creator password kept for the panel)
        location.reload();
    }

    // ---------- backups ----------
    // The save is one copy, written over as you play: bid every coin on a house by mistake and
    // they are gone. So a snapshot of the whole save is kept now and then (when a game starts,
    // every ten minutes of play and just before a big spend, whenever anything has changed) and
    // the SAVES panel puts one back. Kept: the four newest, then the last one of each hour of
    // the past half day, then the last one of each earlier day, twelve in all.
    const BACKUPS = 'backups', NOT_BACKED_UP = [BACKUPS, 'paid2', 'trialUntil', 'trialUsed', 'trialDays', 'clock'];   // ('clock' is the time of day: it changes all the time and is nothing to restore)
    // this account's save as it stands: { key: the stored text }
    function saveNow() {
        const prefix = 'td:' + account() + ':', out = {};
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.indexOf(prefix) === 0 && NOT_BACKED_UP.indexOf(k.slice(prefix.length)) === -1) out[k.slice(prefix.length)] = localStorage.getItem(k);
            }
        } catch (e) {}
        return out;
    }
    function backupList() { const list = readRaw(nsKey(BACKUPS), []); return Array.isArray(list) ? list : []; }
    function backup() {
        const data = saveNow(), list = backupList();
        if (!Object.keys(data).length) return;
        if (list.length && JSON.stringify(list[0].data) === JSON.stringify(data)) return;     // nothing has changed since the last one
        list.unshift({ at: Date.now(), data: data });
        const keep = list.slice(0, 4), seen = {}, now = Date.now();
        list.slice(4).forEach(function (b) {                                   // (newest first, so the first of each hour or day is its last)
            const d = new Date(b.at), slot = now - b.at < 12 * 3600000 ? d.toDateString() + ' ' + d.getHours() : d.toDateString();
            if (!seen[slot] && keep.length < 12) { seen[slot] = true; keep.push(b); }
        });
        writeRaw(nsKey(BACKUPS), keep);
    }
    // the backups, newest first, with what the SAVES panel shows of each
    function backups() {
        const count = function (text) { try { const v = JSON.parse(text); return Array.isArray(v) ? v.length : 0; } catch (e) { return 0; } };
        return backupList().map(function (b) { return { at: b.at, coins: Number(b.data.coins) || 0, cars: count(b.data.ownedCars) || 1, houses: count(b.data.houses) }; });
    }
    // Put the backup taken at `at` back as the save. What you have now is backed up first, so
    // this can itself be undone. The page must reload straight after (nothing writes until then).
    function restore(at) {
        const b = backupList().find(function (x) { return x.at === at; });
        if (!b) return false;
        backup();
        const prefix = 'td:' + account() + ':';
        try {
            Object.keys(saveNow()).forEach(function (name) { if (!(name in b.data)) localStorage.removeItem(prefix + name); });
            Object.keys(b.data).forEach(function (name) { localStorage.setItem(prefix + name, b.data[name]); });
        } catch (e) { return false; }
        frozen = true;
        return true;
    }

    const Save = {
        backup: backup,
        backups: backups,
        restore: restore,
        carryLink: carryLink,
        loginInfo: loginInfo,
        changeLogin: changeLogin,
        boot: boot,
        account: account,
        isCreator: isCreator,
        ownerHere: ownerHere,
        trial: trial,
        get: get,
        set: set,
        getGlobal: getGlobal,
        setGlobal: setGlobal,
        signOut: signOut,
        wiped: 0
    };
    window.Save = Save;
})();
