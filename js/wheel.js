// A real steering wheel, pedals and gearbox (the owner has a Logitech wheel, pedals and gear
// stick on USB, Dec 2026). The browser hands them over as game controllers (the Gamepad API),
// but every model numbers its axes and buttons its own way, so the STEERING WHEEL side button
// opens a setup that asks you to move each thing once and remembers which axis or button it was
// (`td_wheel` on the device: it is the device's hardware, not the player's).
//
// Steps: let go of everything; turn the wheel all the way left; press the gas pedal; the brake;
// the clutch (or skip); then the gear stick into 1 to 6 and R (or skip the gearbox).
//
// `Wheel.read()` is what car.js asks every frame: null when nothing is set up or plugged in,
// else { steer: -1..1 (left is +), gas, brake, clutch: 0..1, gear: 'R' | 1..6 | 'N' (in no gear)
// | null (no gearbox set up) }. A pedal counts as 0 until it has once been seen at rest: some
// browsers report a pedal nobody has touched yet as half pressed.
window.Wheel = (function () {
    const W = {};
    const KEY = 'td_wheel';
    // A setup is only ever names and numbers. One that comes from outside (a `#wheel=` link, the
    // device's storage) is built again from just those (`clean`): the panel writes parts of it onto
    // the page, and a link made by somebody else could otherwise carry a script in with it.
    const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : null;
    function cleanOne(c, fields) {
        if (!c || typeof c !== 'object' || typeof c.pad !== 'string') return null;
        const out = { pad: c.pad.slice(0, 200) };
        for (const f of fields) { const v = num(c[f]); if (v === null) return null; out[f] = v; }
        return out;
    }
    function clean(got) {
        if (!got || typeof got !== 'object') return null;
        const out = {}, steer = cleanOne(got.steer, ['axis', 'center', 'left']);
        if (!steer) return null;
        out.steer = steer;
        ['gas', 'brake', 'clutch'].forEach(k => { const c = cleanOne(got[k], ['axis', 'rest', 'full']); if (c) out[k] = c; });
        ['reset', 'view'].forEach(k => { const c = cleanOne(got[k], ['button']); if (c) out[k] = c; });
        if (got.gears && typeof got.gears === 'object') {
            const gears = {};
            ['1', '2', '3', '4', '5', '6', 'R'].forEach(g => { const c = cleanOne(got.gears[g], ['button']); if (c) gears[g] = c; });
            if (Object.keys(gears).length) out.gears = gears;
        }
        return out;
    }
    const esc = (t) => String(t).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');   // (a name written onto the page)
    let map = null;
    try { map = clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { map = null; }
    // `#wheel=<base64url of the td_wheel JSON>` puts a wheel set up elsewhere onto this device (the
    // owner set his up on localhost and wanted it on the website as it was): it holds nothing but
    // which axis and button is which, and is taken out of the address at once
    (function fromLink() {
        const m = /(?:^#|&)wheel=([A-Za-z0-9_-]+)/.exec(location.hash);
        if (!m) return;
        try {
            const got = clean(JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))));
            if (got) { map = got; localStorage.setItem(KEY, JSON.stringify(map)); }
        } catch (e) { }
        const rest = location.hash.replace(m[0], '').replace(/^#?&/, '#');
        history.replaceState(null, '', location.pathname + location.search + (rest.length > 1 ? rest : ''));
    })();
    const rested = {};                                                   // (pedals seen at rest since the page opened)
    // what a wheel button can be set up to do, as the keys R and C do
    const PRESS = {
        reset: () => Car.reset(),
        view: () => { if (window.Train && Train.riding) Train.toggleView(); else Car.toggleView(); }
    };
    const wasDown = {};                                                  // (those buttons that were down last frame)

    // Safari (looked up Dec 2026) shows a controller to a page only after one of its buttons has been
    // pressed while the page is in front, and may first ask to let the page use controllers
    const SAFARI = /Apple/.test(navigator.vendor || '') && !/Chrome|CriOS/.test(navigator.userAgent);
    // Safari only hands a page the controllers Apple knows (Xbox, PlayStation pads): the owner's
    // Logitech G923 never reached it. tools/wheel_helper.py reads the wheel on the Mac itself and
    // answers on 127.0.0.1:8735; its pads are added to the browser's own (`helperPads`). It is asked
    // only while the setup is open or the wheel set up is one of its pads, so nobody else's game
    // knocks on that door.
    // Safari will not let the https website fetch() from the Mac itself, but it does still load a
    // picture from there: then the helper's numbers come as the width and height of tiny pictures
    // (`byPictures`; the helper's file says how they are packed), and the pad is named the same.
    const HELPER = 'http://127.0.0.1:8735/';
    const PICTURE_PAD = 'Racing wheel (wheel helper)';
    let helperPads = [], helperAsking = false, viaPictures = false;
    // (the helper is a Mac program, so only a Mac is ever asked: Chrome asks its user for leave
    // before a website may talk to the computer it runs on, and a Windows player has no helper)
    const MAC = /Mac/.test(navigator.platform || '');
    const wantHelper = () => MAC && ((modal && modal.classList.contains('open')) || !!(map && map.steer && /wheel helper/.test(map.steer.pad)));
    function picture(k) {
        return new Promise((ok, no) => {
            const im = new Image();
            im.onload = () => ok((im.naturalWidth - 1) + (im.naturalHeight - 1) * 64);   // (12 bits a picture)
            im.onerror = no;
            im.src = HELPER + 'img?k=' + k + '&r=' + Math.random();
        });
    }
    let counts = null, countsAt = 0;                                         // (how many axes and buttons, asked every 2 s)
    async function byPictures() {
        if (!counts || performance.now() - countsAt > 2000) {
            const c = await picture(0);
            counts = [c & 63, c >> 6]; countsAt = performance.now();
        }
        const [na, nb] = counts;
        if (!na && !nb) return [];
        // every picture is a trip to the helper, so while driving only the axes and buttons the wheel
        // was set up with are asked for (the rest read as 0 / up); the setup asks for everything
        const all = modal && modal.classList.contains('open'), want = new Set();
        if (all) for (let k = 1; k <= na + Math.ceil(nb / 12); k++) want.add(k);
        else if (map) Object.values(Object.assign({}, map, map.gears)).forEach(c => {
            if (!c || typeof c !== 'object') return;
            if (typeof c.axis === 'number') want.add(1 + c.axis);
            if (typeof c.button === 'number') want.add(1 + na + Math.floor(c.button / 12));
        });
        const ks = [...want].filter(k => k <= na + Math.ceil(nb / 12));
        const got = {}, vals = await Promise.all(ks.map(k => picture(k)));
        ks.forEach((k, i) => { got[k] = vals[i]; });
        const axes = [], buttons = [];
        for (let i = 0; i < na; i++) axes.push(got[1 + i] === undefined ? 0 : got[1 + i] / 4095 * 2 - 1);
        for (let i = 0; i < nb; i++) { const g = got[1 + na + Math.floor(i / 12)]; buttons.push(!!(g && (g & (1 << (i % 12))))); }
        return [{ id: PICTURE_PAD, axes, buttons }];
    }
    function byFetch() { return fetch(HELPER + 'wheel', { cache: 'no-store' }).then(r => r.json()).then(j => j.pads || []); }
    // By pictures two questions are kept going at once, since each waits for its pictures
    // (`chains`): one alone read the wheel about 17 times a second.
    let chains = 0;
    function askHelper() {
        if (!wantHelper()) { if (--chains <= 0) { chains = 0; helperAsking = false; helperPads = []; } return; }
        const ask = viaPictures ? byPictures() : byFetch().catch(() => byPictures().then(p => { viaPictures = true; return p; }));
        ask.then(list => {
            helperPads = list.map(p => ({ id: p.id, axes: p.axes, buttons: p.buttons.map(b => ({ pressed: b, value: b ? 1 : 0 })) }));
            if (viaPictures && chains < 2) { chains++; setTimeout(askHelper, 8); }
            setTimeout(askHelper, viaPictures ? 0 : 16);                      // (about as often as a frame)
        }).catch(() => {
            helperPads = []; viaPictures = false; counts = null;
            if (chains > 1) { chains--; return; }                             // (one chain is enough to wait for it)
            setTimeout(askHelper, 3000);
        });
    }
    function wakeHelper() { if (!helperAsking) { helperAsking = true; chains = 1; askHelper(); } }
    const pads = () => {
        let list = [];
        try { list = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean); } catch (e) { list = []; }
        return list.concat(helperPads);
    };
    // (a wheel set up through the helper is the helper's pad whichever way it is asked)
    const padFor = (c) => { const list = pads(); return list.find(p => p.id === c.pad) || (/wheel helper/.test(c.pad) && helperPads[0]) || null; };
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    // a pedal: 0 at rest, 1 pressed all the way, whichever way its axis runs
    function pedal(name) {
        const c = map && map[name]; if (!c) return 0;
        const p = padFor(c); if (!p || p.axes[c.axis] === undefined) return 0;
        const v = p.axes[c.axis];
        if (Math.abs(v - c.rest) < 0.1) rested[name] = true;
        if (!rested[name]) return 0;
        const x = clamp((v - c.rest) / (c.full - c.rest), 0, 1);
        return x < 0.04 ? 0 : x;                                         // (a little dead zone at the top)
    }
    W.read = function () {
        if (!map || !map.steer) return null;
        const s = map.steer, p = padFor(s);
        if (!p || p.axes[s.axis] === undefined) return null;
        // the wheel: + to the left; full lock at two thirds of the way round, so you need not turn it all the way
        let steer = (p.axes[s.axis] - s.center) / (s.left - s.center);
        steer = clamp(steer * 1.5, -1, 1);
        if (Math.abs(steer) < 0.02) steer = 0;
        let gear = null;
        if (map.gears) {
            gear = 'N';
            Object.keys(map.gears).forEach(g => {
                const b = map.gears[g], gp = padFor(b);
                if (gp && gp.buttons[b.button] && gp.buttons[b.button].pressed) gear = g === 'R' ? 'R' : +g;
            });
        }
        // buttons that do what a key does (the owner asked, Dec 2026: Square for RESET, X for the view)
        Object.keys(PRESS).forEach(k => {
            const c = map[k]; if (!c) return;
            const bp = padFor(c), b = bp && bp.buttons[c.button], on = !!(b && b.pressed);
            if (on && !wasDown[k] && step < 0 && window.Game && Game.started && window.Car) PRESS[k]();
            wasDown[k] = on;
        });
        return { steer, gas: pedal('gas'), brake: pedal('brake'), clutch: pedal('clutch'), gear };
    };
    W.ready = () => !!(map && map.steer);
    // anything being pressed or turned (so the parked car's hand brake lets go)
    W.busy = function () { const r = W.read(); return !!r && (Math.abs(r.steer) > 0.05 || r.gas > 0 || r.brake > 0); };

    // ---------- the setup ----------
    const STEPS = [
        { key: 'rest', say: 'Let go of the wheel and all the pedals, then press NEXT.', manual: true },
        { key: 'steer', say: 'Turn the wheel all the way to the LEFT, then back to the middle.', axis: true },
        { key: 'gas', say: 'Press the GAS pedal (right) all the way down, then let it up.', axis: true },
        { key: 'brake', say: 'Press the BRAKE pedal (middle) all the way down, then let it up.', axis: true },
        { key: 'clutch', say: 'Press the CLUTCH pedal (left) all the way down, then let it up. No clutch? Press SKIP.', axis: true, skip: true },
        { key: '1', say: 'Gearbox: put the gear stick in 1st. No gearbox? Press SKIP GEARBOX.', button: true, skip: true, skipAll: true },
        { key: '2', say: 'Now 2nd gear.', button: true, skip: true },
        { key: '3', say: 'Now 3rd gear.', button: true, skip: true },
        { key: '4', say: 'Now 4th gear.', button: true, skip: true },
        { key: '5', say: 'Now 5th gear.', button: true, skip: true },
        { key: '6', say: 'Now 6th gear (or SKIP if it has no 6th).', button: true, skip: true },
        { key: 'R', say: 'Now REVERSE (R). On a Logitech stick: push it down, then into the R slot.', button: true, skip: true },
        { key: 'reset', say: 'Press the button you want for RESET, which puts the car back on the road (the owner uses Square). Or SKIP.', button: true, skip: true },
        { key: 'view', say: 'Last: press the button you want for CHANGING THE VIEW, as the C key does (the owner uses X). Or SKIP.', button: true, skip: true }
    ];
    let modal = null, step = -1, base = null, draft = null, peak = null, timer = null, wait = 0, padCount = 0;
    function snapshot() { return pads().map(p => ({ id: p.id, axes: p.axes.slice(), buttons: p.buttons.map(b => b.pressed) })); }
    function build() {
        modal = document.createElement('div');
        modal.className = 'modal'; modal.id = 'wheel-modal';
        modal.innerHTML = '<div class="modal-box" style="width:min(560px,96vw)"><div class="modal-head"><h2>STEERING WHEEL</h2><button class="toggle-btn" id="wh-close">CLOSE</button></div>'
            + '<div id="wh-body" style="font-size:16px;line-height:1.45"></div></div>';
        document.body.appendChild(modal);
        modal.querySelector('#wh-close').onclick = () => close();
    }
    function close() { modal.classList.remove('open'); clearInterval(timer); timer = null; step = -1; }
    function show(html) { modal.querySelector('#wh-body').innerHTML = html; }
    function btn(id, text, color) { return '<button class="toggle-btn" id="' + id + '" style="margin:6px 6px 0 0' + (color ? ';background:' + color + ';color:#fff' : '') + '">' + text + '</button>'; }

    W.open = function () {
        if (!modal) build();
        if (window.UI) UI.closeModals();
        modal.classList.add('open');
        padCount = pads().length; home(); wakeHelper();
        clearInterval(timer); timer = setInterval(tick, 50);
    };
    // the first page: what is plugged in, what is set up
    function home() {
        step = -1;
        const list = pads();
        let h = list.length ? '<p>Found: <b>' + list.map(p => esc(p.id.replace(/\(.*?\)/g, '').trim())).join(', ') + '</b></p>'
                            : '<p><b>No wheel found yet.</b> Plug it in with the USB cable, then <b>press a button on the wheel</b> (like X, A or the round PS / Xbox button) and turn it a little. '
                              + (SAFARI ? 'Safari only shows a wheel after one of its <b>buttons</b> is pressed, and it may ask you first: if a bar comes up at the top asking to let this page use controllers, say Allow.' : 'The browser only shows a controller after it has been used.')
                              + ' This page will say FOUND as soon as it sees it.</p>'
                              + (MAC ? '<p style="color:#ffd21e"><b>On a Mac, Safari cannot see racing wheels at all.</b> It needs the <b>Wheel Helper</b>, a small program in the game\'s <b>tools</b> folder (the game\'s files are on GitHub: yugveer137/tokyo-driver). Double-click <b>Wheel Helper.command</b> there and leave its window open while you play.</p>' : '');
        if (map && map.steer) {
            h += '<p style="color:#7fe08a"><b>Your wheel is set up</b>' + (map.gears ? ', with the gearbox' : ', no gearbox') + '. Drive with it any time: gas, brake and wheel' + (map.gears ? ', and the gear stick (no gear = neutral, R = reverse)' : '; the car changes gear by itself') + (map.reset ? '. Button ' + map.reset.button + ' is RESET' : '') + (map.view ? '. Button ' + map.view.button + ' changes the view' : '') + '. The keyboard still works too.</p>';
            h += '<div id="wh-live" style="font:600 14px Menlo,monospace;color:#9fe0ff;margin:8px 0"></div>';
        } else h += '<p>Set it up once: you will turn the wheel, press each pedal and put the gear stick in each gear, and the game learns which is which.</p>';
        h += btn('wh-start', map ? 'SET IT UP AGAIN' : 'SET IT UP', '#1b6fd6') + (map ? btn('wh-forget', 'FORGET MY WHEEL') : '');
        show(h);
        modal.querySelector('#wh-start').onclick = () => begin();
        const f = modal.querySelector('#wh-forget'); if (f) f.onclick = () => { map = null; localStorage.removeItem(KEY); home(); };
    }
    function begin() { draft = { gears: {} }; go(0); }
    function go(i) {
        step = i; base = snapshot(); peak = null; wait = 0;
        if (i >= STEPS.length) return done();
        const s = STEPS[i];
        let h = '<p style="color:#9fb3c8">Step ' + (i + 1) + ' of ' + STEPS.length + '</p><p style="font-size:19px;font-weight:800">' + s.say + '</p><div id="wh-seen" style="min-height:22px;color:#ffd21e"></div>';
        if (s.manual) h += btn('wh-next', 'NEXT', '#1b6fd6');
        if (s.skip) h += btn('wh-skip', 'SKIP');
        if (s.skipAll) h += btn('wh-skipall', 'SKIP GEARBOX');
        h += btn('wh-cancel', 'CANCEL');
        show(h);
        const on = (id, f) => { const e = modal.querySelector('#' + id); if (e) e.onclick = f; };
        on('wh-next', () => go(i + 1));
        on('wh-skip', () => go(i + 1));
        on('wh-skipall', () => go(STEPS.findIndex(x => x.key === 'reset')));
        on('wh-cancel', () => home());
    }
    function done() {
        if (!draft.steer || !draft.gas || !draft.brake) { show('<p><b>That did not work:</b> the wheel, the gas and the brake are all needed. Try again.</p>' + btn('wh-again', 'TRY AGAIN', '#1b6fd6')); modal.querySelector('#wh-again').onclick = () => begin(); return; }
        if (!Object.keys(draft.gears).length) delete draft.gears;
        map = draft; localStorage.setItem(KEY, JSON.stringify(map));
        Object.keys(rested).forEach(k => delete rested[k]);
        home();
        if (window.UI) UI.toast('Steering wheel set up! Drive with it now.', 4000);
    }
    // every 50 ms while the panel is open: watch for the movement the step asks for
    function tick() {
        if (!modal.classList.contains('open')) { clearInterval(timer); timer = null; return; }
        const live = modal.querySelector('#wh-live');
        if (live) { const r = W.read(); live.textContent = r ? 'WHEEL ' + (r.steer > 0 ? 'left ' : r.steer < 0 ? 'right ' : '') + Math.round(Math.abs(r.steer) * 100) + '%  GAS ' + Math.round(r.gas * 100) + '%  BRAKE ' + Math.round(r.brake * 100) + '%' + (r.gear !== null ? '  GEAR ' + r.gear : '') : 'Turn the wheel or press a pedal to wake it up.'; }
        if (step < 0) { const n = pads().length; if (n !== padCount) { padCount = n; home(); } return; }   // (a wheel just woke up: say so)
        const s = STEPS[step], now = snapshot();
        if (s.manual) return;
        const seen = modal.querySelector('#wh-seen');
        if (s.axis) {
            // the axis that has moved furthest from where it was at the start of the step
            let best = null;
            now.forEach((p, pi) => { const b = base.find(q => q.id === p.id) || base[pi]; if (!b) return; p.axes.forEach((v, ai) => {
                if (s.key !== 'steer' && draft.steer && draft.steer.pad === p.id && draft.steer.axis === ai) return;   // (not the wheel again)
                if (['gas', 'brake', 'clutch'].some(k => k !== s.key && draft[k] && draft[k].pad === p.id && draft[k].axis === ai)) return;
                const d = Math.abs(v - b.axes[ai]); if (!best || d > best.d) best = { d, pad: p.id, axis: ai, from: b.axes[ai], v };
            }); });
            if (best && best.d > 0.5 && (!peak || best.d > peak.d)) peak = best;   // (the furthest it went)
            if (peak) {
                const p = now.find(q => q.id === peak.pad), v = p ? p.axes[peak.axis] : peak.v;
                seen.textContent = 'Got it: axis ' + peak.axis + '. Now let it go back.';
                if (Math.abs(v - peak.from) < 0.15) {
                    draft[s.key] = s.key === 'steer' ? { pad: peak.pad, axis: peak.axis, center: peak.from, left: peak.v }
                                                    : { pad: peak.pad, axis: peak.axis, rest: peak.from, full: peak.v };
                    go(step + 1);
                }
            }
        } else if (s.button) {
            // a button that was up at the start of the step and is down now
            now.forEach((p, pi) => { const b = base.find(q => q.id === p.id) || base[pi]; if (!b) return; p.buttons.forEach((on, bi) => {
                if (on && !b.buttons[bi] && !peak) peak = { pad: p.id, button: bi };
            }); });
            if (peak) {
                seen.textContent = 'Got it: button ' + peak.button + '.';
                if ((wait += 0.05) > 0.4) { if (PRESS[s.key]) draft[s.key] = peak; else draft.gears[s.key] = peak; go(step + 1); }
            }
        }
    }

    window.addEventListener('gamepadconnected', (e) => {
        const name = (e.gamepad && e.gamepad.id || 'a controller').replace(/\(.*?\)/g, '').trim();
        if (window.UI) UI.toast('Found ' + name + (map && map.steer ? '. Your wheel is ready: drive!' : '. Press STEERING WHEEL to set it up.'), 4000);
        if (modal && modal.classList.contains('open') && step < 0) { padCount = pads().length; home(); }
    });
    window.addEventListener('gamepaddisconnected', () => { if (modal && modal.classList.contains('open') && step < 0) { padCount = pads().length; home(); } });
    window.addEventListener('load', () => { const b = document.getElementById('wheel-btn'); if (b) b.onclick = () => W.open(); wakeHelper(); });
    return W;
})();
