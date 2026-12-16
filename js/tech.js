// tokyo-driver1 v2 — intense blood, intense bullets and your lab (the owner asked, Dec 2026).
//
// How it goes, in his words: you buy intense blood at the Tech Museum, you bring it to your lab,
// and there you make it into intense bullets. In ROBBERY mode you load them in your gun inside a
// house and shoot: one hit puts an officer down, where a plain bullet takes four.
//
//   the museum shop   a counter on floor 1 of the Tech Museum (places.js puts it there). It sells
//                     intense blood by the vial, and things for your lab.
//   your lab          under every house you own, in both game modes: the hatch in the floor by
//                     the front door (places.js builds the room). The bullet maker is there from
//                     the start. A vial makes 3 intense bullets, and one more for every lab
//                     thing you have bought, so the lab is worth filling.
//   ordered online    the ORDER ONLINE side button: you pick one of your houses and what you
//                     want (vials of blood, or any of the lab things), and a truck brings the
//                     box to that house's front door.
//   the lab machines  each lab thing also makes a gadget of its own out of a vial, for use in a
//                     ROBBERY house with the number keys 1 to 7 (see MAKES below).
//   the gun           heist.js asks Tech.loaded() and Tech.shot() for every shot; L in a house
//                     loads and unloads (the box on its HUD does the same for a finger).
//
// Kept in the save key `tech`: { blood, ammo, lab: [ids], loaded, orders, parcels, gear: { key: how many } }.
window.Tech = (function () {
    const T = {};
    const VIAL = 15;                 // coins for one vial of intense blood
    const BASE = 3;                  // intense bullets from one vial in an empty lab
    let state = null;

    // The things for the lab. `build` draws one with the museum's own kit of shapes (box, cyl,
    // ball, cone, glow, beam), on a bench top at y 0, seen from the front.
    T.LAB = [
        { id: 'microscope', name: 'Microscope', price: 30, what: 'See what a drop of intense blood is made of.',
          build: k => { k.box(0.36, 0.05, 0.3, 0x22262c, 0, 0.03, 0); k.box(0.07, 0.42, 0.07, 0x3a4048, 0, 0.26, -0.1); k.box(0.2, 0.03, 0.2, 0x8a9098, 0, 0.2, 0.02); k.cyl(0.045, 0.045, 0.3, 0xdfe3e8, 0, 0.42, 0, [0.35, 0, 0]); k.cyl(0.03, 0.03, 0.08, 0x111111, 0, 0.56, 0.06, [0.35, 0, 0]); k.glow(0.06, 0.01, 0.06, 0xff3048, 0, 0.22, 0.02); } },
        { id: 'chem', name: 'Chemistry set', price: 40, what: 'Flasks and tubes for mixing.',
          build: k => { k.box(0.8, 0.04, 0.3, 0x6b4a32, 0, 0.02, 0); [[-0.28, 0x3fd06a], [0, 0x4aa8ff], [0.28, 0xd24fd0]].forEach(([x, c]) => { k.cyl(0.02, 0.09, 0.2, 0xdfe9ee, x, 0.14, 0); k.cyl(0.03, 0.03, 0.12, 0xdfe9ee, x, 0.3, 0); k.glow(0.1, 0.07, 0.1, c, x, 0.08, 0); }); k.beam(-0.28, 0.36, 0.28, 0.36, 0, 0x8a9098, 0.02); } },
        { id: 'computer', name: 'Lab computer', price: 60, what: 'Counts what you have.',
          build: k => { k.box(0.7, 0.46, 0.05, 0x1a1d22, 0, 0.42, -0.1); k.glow(0.62, 0.38, 0.02, 0x7fffd0, 0, 0.42, -0.07); k.box(0.1, 0.2, 0.08, 0x3a4048, 0, 0.1, -0.1); k.box(0.3, 0.02, 0.2, 0x3a4048, 0, 0.01, -0.1); k.box(0.56, 0.03, 0.2, 0x2a2e34, 0, 0.02, 0.2); } },
        { id: 'plasma', name: 'Plasma globe', price: 25, what: 'Purple lightning in a glass ball.',
          build: k => { k.cyl(0.14, 0.17, 0.12, 0x22262c, 0, 0.06, 0); k.ball(0.24, 0x5a3a8a, 0, 0.36, 0); k.glow(0.12, 0.12, 0.12, 0xd08aff, 0, 0.36, 0); } },
        { id: 'arm', name: 'Robot arm', price: 80, what: 'Hands things to the bullet maker.',
          build: k => { k.cyl(0.2, 0.24, 0.1, 0x3a4048, 0, 0.05, 0); k.box(0.12, 0.5, 0.12, 0xf5a21e, 0, 0.35, 0); k.ball(0.09, 0x3a4048, 0, 0.62, 0); k.box(0.5, 0.1, 0.1, 0xf5a21e, 0.22, 0.7, 0, [0, 0, 0.35]); k.ball(0.07, 0x3a4048, 0.46, 0.78, 0); k.box(0.04, 0.16, 0.04, 0x8a9098, 0.5, 0.68, 0.05); k.box(0.04, 0.16, 0.04, 0x8a9098, 0.5, 0.68, -0.05); } },
        { id: 'rocket', name: 'Rocket engine', price: 70, what: 'A little test engine on a stand.',
          build: k => { k.box(0.7, 0.05, 0.3, 0x3a4048, 0, 0.03, 0); [-0.22, 0.22].forEach(x => k.box(0.05, 0.3, 0.2, 0x55595e, x, 0.2, 0)); k.cyl(0.1, 0.1, 0.4, 0xdfe3e8, 0, 0.36, 0, [0, 0, Math.PI / 2]); k.cone(0.13, 0.18, 0x2a2a2a, 0.28, 0.36, 0, [0, 0, Math.PI / 2]); k.glow(0.16, 0.08, 0.08, 0x4ad8ff, 0.44, 0.36, 0); } },
        { id: 'tesla', name: 'Tesla coil', price: 90, what: 'Makes sparks as long as your arm.',
          build: k => { k.cyl(0.24, 0.26, 0.1, 0x22262c, 0, 0.05, 0); k.cyl(0.07, 0.07, 0.6, 0xc9793a, 0, 0.4, 0); k.cyl(0.2, 0.2, 0.08, 0xdfe3e8, 0, 0.74, 0); k.ball(0.11, 0xdfe3e8, 0, 0.8, 0); k.glow(0.03, 0.2, 0.03, 0xbfd8ff, 0.16, 0.92, 0, [0, 0, -0.7]); k.glow(0.03, 0.16, 0.03, 0xbfd8ff, -0.14, 0.9, 0.05, [0, 0, 0.8]); } }
    ];

    // What each machine makes (the owner asked, Dec 2026: each machine in the lab does a different
    // thing, and you have to buy vials for it). Every machine takes a vial of its own kind, `vial`,
    // sold at the museum shop and by ORDER ONLINE beside the intense blood (he looked for "all the
    // other vials for the other machines" in the order list, so blood is for the bullet maker
    // alone). A gadget is used inside a ROBBERY house with its machine's number, 1 to 7 in the
    // order of T.LAB, or a tap on its box on the HUD; heist.js does what `does` says.
    const an = (word) => 'a ' + word;
    const MAKES = {
        microscope: { key: 'ghost', vial: 'ghost vial', a: '', name: 'ghost drops', short: 'GHOST', does: 'officers cannot see you for 12 seconds' },
        chem: { key: 'potion', vial: 'healing vial', a: 'a ', name: 'healing potion', short: 'HEAL', does: 'you get 3 hearts back' },
        computer: { key: 'hack', vial: 'hack vial', a: 'a ', name: 'radio hack', short: 'HACK', does: 'every officer who is after you forgets you' },
        plasma: { key: 'shield', vial: 'plasma vial', a: 'a ', name: 'plasma shield', short: 'SHIELD', does: 'the next 3 shots that hit you do nothing' },
        arm: { key: 'grab', vial: 'grabber vial', a: 'a ', name: 'grabber hand', short: 'GRAB', does: 'it robs the nearest glowing thing within 8 m at once' },
        rocket: { key: 'shoes', vial: 'rocket vial', a: '', name: 'rocket shoes', short: 'ROCKET', does: 'you move twice as fast for 15 seconds' },
        tesla: { key: 'zap', vial: 'zap vial', a: 'a ', name: 'stun zap', short: 'ZAP', does: 'every officer on your floor is frozen for 8 seconds' }
    };
    T.LAB.forEach((x, i) => { x.makes = MAKES[x.id]; x.n = i + 1; x.what = 'Turns ' + an(x.makes.vial) + ' into ' + x.makes.a + x.makes.name + ': ' + x.makes.does + '.'; });
    const thingOf = (id) => T.LAB.find(x => x.id === id);
    const byKey = (key) => T.LAB.find(x => x.makes.key === key);           // (the machine a gadget, or its vial, belongs to)
    const vialsOf = (key, n) => n + ' ' + byKey(key).makes.vial + (n === 1 ? '' : 's');
    // a list of machine vials read back from the save: only real kinds, only whole numbers
    function cleanVials(v) { const out = {}; T.LAB.forEach(x => { const n = v && (v[x.makes.key] | 0); if (n > 0) out[x.makes.key] = n; }); return out; }
    function load() {
        if (state) return;
        const s = Save.get('tech', null) || {};
        state = { blood: Math.max(0, s.blood | 0), ammo: Math.max(0, s.ammo | 0), lab: Array.isArray(s.lab) ? s.lab.filter(id => T.LAB.some(x => x.id === id)) : [], loaded: !!s.loaded, gear: {},
            // on the truck: { key, address, city, left, and one of: n vials of blood, thing: a lab
            // thing's id, vial + vn: a machine's vials by its gadget's key and how many }
            orders: Array.isArray(s.orders) ? s.orders.filter(o => o && o.key && (o.n > 0 || thingOf(o.thing) || (byKey(o.vial) && o.vn > 0))) : [],
            // in the box at a front door: { key, address, n vials of blood, things: [ids], vials: { key: how many } }
            parcels: (Array.isArray(s.parcels) ? s.parcels : []).filter(p => p && p.key).map(p => ({ key: p.key, address: p.address, n: Math.max(0, p.n | 0), things: (Array.isArray(p.things) ? p.things : []).filter(thingOf), vials: cleanVials(p.vials) })).filter(p => p.n || p.things.length || Object.keys(p.vials).length) };
        state.vials = {}; T.LAB.forEach(x => { state.vials[x.makes.key] = Math.max(0, (s.vials && s.vials[x.makes.key]) | 0); });
        T.LAB.forEach(x => { state.gear[x.makes.key] = Math.max(0, (s.gear && s.gear[x.makes.key]) | 0); });
    }
    function store() { Save.set('tech', state); }

    T.blood = () => { load(); return state.blood; };
    T.ammo = () => { load(); return state.ammo; };
    T.has = (id) => { load(); return state.lab.indexOf(id) >= 0; };
    T.perVial = () => { load(); return BASE + state.lab.length; };
    T.mine = () => { load(); return state.lab.slice(); };                // (told to the other players of a room, who may visit the lab)

    // ---------- the gun (heist.js) ----------
    T.loaded = () => { load(); return state.loaded && state.ammo > 0; };
    // L in a house: intense bullets into the gun, or back out. Says what happened.
    T.toggleLoad = function () {
        load();
        if (!state.ammo) { state.loaded = false; store(); return 'No intense bullets: make them in your lab'; }
        state.loaded = !state.loaded; store();
        return state.loaded ? 'Intense bullets loaded: ' + state.ammo : 'Plain bullets loaded';
    };
    // one shot fired: true if it was an intense bullet (and one fewer is left)
    T.shot = function () {
        if (!T.loaded()) return false;
        state.ammo--; if (!state.ammo) state.loaded = false;
        store();
        return true;
    };

    // ---------- the lab's bullet maker (places.js) ----------
    // In a friend's lab (the owner asked, Dec 2026: a visitor can cook in my lab) `friend` is
    // { name, lab: the ids of their things }: their machine, your own vial, and the bullets are
    // yours. Their lab things are what count for how many drop out.
    T.make = function (friend) {
        load();
        const whose = friend ? friend.name + "'s bullet maker" : 'The bullet maker';
        if (!state.blood) return whose + (friend ? ' runs on intense blood, and you have none with you: buy some at the Tech Museum shop.' : ' is empty. It runs on intense blood: buy some at the Tech Museum shop.');
        const n = friend ? BASE + friend.lab.length : T.perVial();
        state.blood--; state.ammo += n; store();
        return whose + ' takes ' + (friend ? 'your' : 'a') + ' vial of intense blood and drops out ' + n + ' intense bullets. You have ' + state.ammo + ' now' + (state.blood ? ', and ' + state.blood + (state.blood === 1 ? ' vial' : ' vials') + ' left.' : '.') + ' In a ROBBERY house, L loads them.';
    };

    // ---------- the other machines: a gadget each (places.js, heist.js) ----------
    T.labLabel = (id) => { const m = MAKES[id]; return 'MAKE ' + (m.a + m.name).toUpperCase() + ' (1 ' + m.vial.toUpperCase() + ')'; };
    T.vials = (key) => { load(); return state.vials[key] || 0; };
    // E at a machine in your lab: one of its own vials in, one gadget out. Says what happened.
    // In a friend's lab (`friend`, as for T.make) it is their machine, your vial and your gadget.
    T.makeGear = function (id, friend) {
        load();
        const x = thingOf(id); if (!x || !(friend ? friend.lab.indexOf(id) >= 0 : T.has(id))) return '';
        const m = x.makes, whose = friend ? friend.name + "'s " + x.name.toLowerCase() : 'The ' + x.name.toLowerCase();
        if (!state.vials[m.key]) return whose + ' needs ' + an(m.vial) + ' to make ' + m.a + m.name + ', and you have none' + (friend ? ' with you' : '') + '. Get ' + m.vial + 's with ORDER ONLINE or at the Tech Museum shop.';
        state.vials[m.key]--; state.gear[m.key]++; store();
        return whose + ' takes ' + (friend ? 'your ' + m.vial : an(m.vial)) + ' and makes ' + m.a + m.name + '. You have ' + state.gear[m.key] + ' now, and ' +
            vialsOf(m.key, state.vials[m.key]) + ' left. In a ROBBERY house press ' + x.n + ': ' + m.does + '.';
    };
    // the gadgets, for the HUD in a house: the number key, the short name and how many you have
    T.gear = () => { load(); return T.LAB.map(x => ({ n: x.n, key: x.makes.key, short: x.makes.short, name: x.makes.name, does: x.makes.does, count: state.gear[x.makes.key] })); };
    T.gearCount = (key) => { load(); return state.gear[key] || 0; };
    T.spend = function (key) { load(); if (!state.gear[key]) return false; state.gear[key]--; store(); return true; };

    // ---------- the museum shop ----------
    function pay(cost) {
        if (cost > Game.state.coins) { UI.toast('Not enough coins.'); return false; }
        if (cost >= 100) Save.backup();
        Game.addCoins(-cost);
        return true;
    }
    T.buyBlood = function (n) {
        load();
        if (!pay(VIAL * n)) return;
        state.blood += n; store();
        UI.toast('You bought ' + n + (n === 1 ? ' vial' : ' vials') + ' of intense blood. Take it to your lab to make bullets.', 4000);
        T.render();
    };
    T.buyVial = function (key, n) {
        load();
        if (!byKey(key) || !pay(VIAL * n)) return;
        state.vials[key] += n; store();
        const x = byKey(key);
        UI.toast('You bought ' + vialsOf(key, n) + '. ' + (T.has(x.id) ? 'The ' + x.name.toLowerCase() + ' in your lab turns each into ' + x.makes.a + x.makes.name + '.' : 'They are for the ' + x.name.toLowerCase() + ', which you do not have yet.'), 5000);
        T.render();
    };
    // A row for one machine's vial, in the museum shop and in the order panel: what it is for,
    // how many you have, and a button for one and for five.
    function vialRow(body, x, verb, extra, run) {
        const m = x.makes, r = document.createElement('div'); r.className = 'own-row';
        const say = document.createElement('span');
        say.innerHTML = '<b>' + m.vial.charAt(0).toUpperCase() + m.vial.slice(1) + '</b>\nFor the ' + x.name.toLowerCase() + ': makes ' + m.a + m.name + ' (' + m.does + ').  ' + VIAL + ' coins each.  You have ' + state.vials[m.key] + '.' +
            (T.has(x.id) ? '' : T.coming(x.id) ? '  The ' + x.name.toLowerCase() + ' is on its way.' : '  You do not have the ' + x.name.toLowerCase() + ' yet.');
        const pair = document.createElement('span'); pair.style.cssText = 'display:flex;gap:6px;flex-shrink:0';
        [1, 5].forEach(n => {
            const cost = VIAL * n + extra, b = document.createElement('button'); b.className = 'toggle-btn';
            b.textContent = verb + ' ' + n; b.title = cost + ' coins'; b.disabled = cost > Game.state.coins; if (b.disabled) b.style.opacity = 0.5;
            b.onclick = () => run(m.key, n);
            pair.appendChild(b);
        });
        r.appendChild(say); r.appendChild(pair); body.appendChild(r);
    }
    T.buyThing = function (id) {
        load();
        const x = T.LAB.find(y => y.id === id);
        if (!x || T.has(id) || T.coming(id) || !pay(x.price)) return;
        state.lab.push(id); store();
        UI.toast('The ' + x.name.toLowerCase() + ' is on its way to your lab. A vial now makes ' + T.perVial() + ' bullets.', 4000);
        T.render();
    };

    T.render = function () {
        load();
        const body = document.getElementById('tech-body'); if (!body) return;
        const coins = document.getElementById('tech-coins'); if (coins) coins.textContent = Game.state.coins + ' coins';
        body.innerHTML = '';
        const row = (title, text, button, cost, done, run) => {
            const r = document.createElement('div'); r.className = 'own-row';
            const say = document.createElement('span'); say.innerHTML = '<b>' + title + '</b>\n' + text;
            const b = document.createElement('button'); b.className = 'toggle-btn';
            b.textContent = done || button; b.disabled = !!done || cost > Game.state.coins; b.onclick = run;
            if (b.disabled) b.style.opacity = 0.5;
            r.appendChild(say); r.appendChild(b); body.appendChild(r);
        };
        const note = document.createElement('div'); note.className = 'rent-note';
        const home = window.Shop && Shop.homes && Shop.homes().length;
        note.innerHTML = '<b>Intense blood</b> is what intense bullets are made of. Take it to your lab and the bullet maker there turns each vial into ' + T.perVial() + ' bullets (3, and one more for every lab thing you own). In a ROBBERY house press L to load them: one hit puts an officer down. Every lab thing is a machine too: it turns its own kind of vial into a gadget.<br>' +
            (home ? 'Your lab is under your house: the hatch in the floor by the front door.' : 'Your lab is under your house, and you have no house yet: BUY A HOUSE first. What you buy here waits for you.') +
            '<br>You have <b>' + state.blood + '</b> ' + (state.blood === 1 ? 'vial' : 'vials') + ' and <b>' + state.ammo + '</b> intense bullets.' +
            '<br>You can also have all of this brought to your house by truck: the ORDER ONLINE button.';
        body.appendChild(note);
        row('Intense blood, 1 vial', VIAL + ' coins', 'BUY 1', VIAL, null, () => T.buyBlood(1));
        row('Intense blood, 5 vials', VIAL * 5 + ' coins', 'BUY 5', VIAL * 5, null, () => T.buyBlood(5));
        const mid = document.createElement('div'); mid.className = 'rent-note'; mid.style.marginTop = '12px'; mid.textContent = 'A vial for each machine. The machine in your lab turns it into a gadget for a ROBBERY house: these do not shoot, each does its own thing.';
        body.appendChild(mid);
        T.LAB.forEach(x => vialRow(body, x, 'BUY', 0, T.buyVial));
        const head = document.createElement('div'); head.className = 'rent-note'; head.style.marginTop = '12px'; head.textContent = 'The machines for your lab. Each turns its own vial into a gadget, and makes the bullet maker give one more bullet from every vial of intense blood.';
        body.appendChild(head);
        T.LAB.forEach(x => row(x.name, x.what + '  ' + x.price + ' coins', 'BUY', x.price, T.has(x.id) ? 'IN YOUR LAB ✓' : T.coming(x.id) ? 'ON ITS WAY ✓' : null, () => T.buyThing(x.id)));
    };
    T.open = function () { T.render(); document.getElementById('tech-modal').classList.add('open'); };

    // ---------- ordered online, brought to your door (the owner asked, Dec 2026) ----------
    // You pick one of your houses and how many vials, or one of the lab things (he asked for those
    // the same day: "all the other stuff, like computers"). Everything costs what it does at the
    // museum and the truck is 5 coins an order. About a minute later the truck turns into the street, the
    // driver carries the box to the front door and drives off; walk up to the box to take it.
    // When you are not near the house to see it, the box is simply there when you get home.
    const TRUCK_FEE = 5, WAIT = 45;      // coins for the truck; seconds until it turns into the street
    const vials = (n) => n + (n === 1 ? ' vial' : ' vials');
    // what is in an order or a box, in words: "5 vials of intense blood and the lab computer"
    function whatIn(n, things, mv) {
        const parts = [n > 0 ? vials(n) + ' of intense blood' : null].concat(Object.keys(mv || {}).map(key => mv[key] > 0 ? vialsOf(key, mv[key]) : null), (things || []).map(id => 'the ' + thingOf(id).name.toLowerCase())).filter(Boolean);
        return parts.length > 2 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts.join(' and ');
    }
    const inOrder = (o) => whatIn(o.n, o.thing ? [o.thing] : [], o.vial ? { [o.vial]: o.vn } : null);
    const addVials = (to, from) => { Object.keys(from || {}).forEach(key => { to[key] = (to[key] || 0) + from[key]; }); };
    // a lab thing that is on the truck or in a box at a door: it cannot be bought twice
    T.coming = (id) => { load(); return state.orders.some(o => o.thing === id) || state.parcels.some(p => p.things.indexOf(id) >= 0); };
    const toLab = (id) => { if (state.lab.indexOf(id) < 0) state.lab.push(id); };
    const homes = () => (window.Shop && Shop.homes ? Shop.homes() : []);
    const homeOf = (key) => homes().find(h => h.key === key);
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const me = () => (window.Walk && Walk.active ? Walk.pos : Car.body.position);
    let chosen = null;                   // the house picked in the panel
    let run = null;                      // the truck that is in the street now
    const boxes = {};                    // the boxes standing at front doors, by house key
    let frame = 0, saveIn = 0, shownAt = 0;

    T.orderCost = (n) => VIAL * n + TRUCK_FEE;
    T.order = function (key, n) {
        load();
        const h = homeOf(key);
        if (!h) { UI.toast('Pick one of your houses for the truck to come to.'); return; }
        if (!pay(T.orderCost(n))) return;
        state.orders.push({ key, address: h.address, city: h.cityName, n, left: WAIT });
        store();
        UI.toast('ORDERED ✓  ' + vials(n) + ' of intense blood. The truck will be at ' + h.address + ', ' + h.cityName + ' in about a minute.', 5000);
        T.renderOrder();
    };
    // a machine's own vials, by the gadget's key
    T.orderVial = function (key, kind, n) {
        load();
        const h = homeOf(key);
        if (!h) { UI.toast('Pick one of your houses for the truck to come to.'); return; }
        if (!byKey(kind) || !pay(VIAL * n + TRUCK_FEE)) return;
        state.orders.push({ key, address: h.address, city: h.cityName, n: 0, vial: kind, vn: n, left: WAIT });
        store();
        UI.toast('ORDERED ✓  ' + vialsOf(kind, n) + '. The truck will be at ' + h.address + ', ' + h.cityName + ' in about a minute.', 5000);
        T.renderOrder();
    };
    T.orderThing = function (key, id) {
        load();
        const h = homeOf(key), x = thingOf(id);
        if (!h) { UI.toast('Pick one of your houses for the truck to come to.'); return; }
        if (!x || T.has(id) || T.coming(id) || !pay(x.price + TRUCK_FEE)) return;
        state.orders.push({ key, address: h.address, city: h.cityName, n: 0, thing: id, left: WAIT });
        store();
        UI.toast('ORDERED ✓  the ' + x.name.toLowerCase() + '. The truck will be at ' + h.address + ', ' + h.cityName + ' in about a minute.', 5000);
        T.renderOrder();
    };

    // The box is put down at the door (or, for a house you have sold meanwhile, sent on to you).
    // `list` is what one truck carries: the orders for one house.
    function deliver(list, seen) {
        const o = list[0], n = list.reduce((sum, x) => sum + x.n, 0), things = list.filter(x => x.thing).map(x => x.thing), mv = {};
        list.forEach(x => { if (x.vial) mv[x.vial] = (mv[x.vial] || 0) + x.vn; });
        const what = whatIn(n, things, mv);
        state.orders = state.orders.filter(x => list.indexOf(x) < 0);
        if (!homeOf(o.key)) {
            state.blood += n; things.forEach(toLab); addVials(state.vials, mv); store();
            UI.toast('You no longer own ' + o.address + ', so the driver handed you ' + what + '.', 5000);
            return;
        }
        let there = state.parcels.find(p => p.key === o.key);
        if (!there) { there = { key: o.key, address: o.address, n: 0, things: [], vials: {} }; state.parcels.push(there); }
        there.n += n; things.forEach(id => there.things.push(id)); addVials(there.vials, mv);
        store(); dropBox(o.key);                                               // (the box is built again with what it holds now)
        UI.toast(seen ? 'The driver left your box at the door: ' + what + '. Walk up to it to take it.'
            : 'Your order has arrived: the box with ' + what + ' is at the front door of ' + o.address + ', ' + o.city + '.', 5000);
    }

    // where things go at a house: the truck's way along the street, where it stops, and the door
    function layout(h) {
        const city = h.city, p = h.plan, at = (lx, lz) => { const v = city.toWorld(lx, lz); v.y = Terrain.height(v.x, v.z); return v; };
        const laneX = p.lx + p.side * (City.SETBACK + city.street / 2 - 2.5);       // (the house's side of its street)
        // the way that keeps the house on the driver's right, unless the street is too short that way
        // (`side` points from the house to its street, so the house lies the other way)
        const one = city.toWorld(0, 1).sub(city.toWorld(0, 0)), house = city.toWorld(-p.side, 0).sub(city.toWorld(0, 0));
        let dir = (-one.z * house.x + one.x * house.z) > 0 ? 1 : -1;
        const lo = city.streetZ(0) + 6, hi = city.streetZ(city.rows) - 6;
        const room = (d) => d > 0 ? p.lz - lo : hi - p.lz;
        if (room(dir) < 40 && room(-dir) > room(dir)) dir = -dir;
        const back = Math.min(95, Math.max(8, room(dir))), on = Math.min(95, Math.max(8, room(-dir)));
        const box = at(p.lx + p.side * (p.d / 2 + 0.55), p.lz - p.w / 4 + 1.0); box.y = p.ground;
        const out = city.toWorld(p.side, 0).sub(city.toWorld(0, 0));             // (from the house toward the middle of its street)
        return { from: at(laneX, p.lz - dir * back), stop: at(laneX, p.lz), off: at(laneX, p.lz + dir * on), door: p.p.clone(), box, out, yaw: city.heading + p.facing * Math.PI / 2 };
    }

    // ---- the box at the door ----
    function boxMesh(where, yaw, text) {
        const g = new THREE.Group();
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.46), new THREE.MeshStandardMaterial({ color: 0xa01525, roughness: 0.6 }));
        crate.position.y = 0.23; crate.castShadow = true; g.add(crate);
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.48, 0.1), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 }));
        tape.position.y = 0.23; g.add(tape);
        if (window.Signs && Signs.nameFace) {
            const label = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.34), Signs.nameFace(text, '#7a0f1c'));
            label.position.y = 0.95; label.userData.label = true; g.add(label);
        }
        g.position.copy(where); g.rotation.y = yaw;
        game.scene.add(g);
        return g;
    }
    function dropBox(key) {
        const g = boxes[key]; if (!g) return;
        game.scene.remove(g);
        g.children.forEach(m => { m.geometry.dispose(); if (!m.userData.label) m.material.dispose(); });   // (the label's face is shared: signs.js keeps it)
        delete boxes[key];
    }
    // the boxes follow the list of parcels: built while their city is, taken when you walk up
    function doors() {
        state.parcels.slice().forEach(p => {
            const h = homeOf(p.key);
            if (!h) {                                                           // (the house was sold with the box still outside)
                state.parcels = state.parcels.filter(x => x !== p); state.blood += p.n; p.things.forEach(toLab); addVials(state.vials, p.vials); store();
                UI.toast('The box left at ' + p.address + ' was sent on to you: ' + whatIn(p.n, p.things, p.vials) + '.', 5000);
                return;
            }
            if (h.city.loaded && !boxes[p.key]) { const L = layout(h); boxes[p.key] = boxMesh(L.box, L.yaw, p.n ? 'INTENSE BLOOD' : 'FOR YOUR LAB'); }
            else if (!h.city.loaded) dropBox(p.key);
        });
        Object.keys(boxes).forEach(key => { if (!state.parcels.some(p => p.key === key)) dropBox(key); });
    }
    function pickUp() {
        if (!window.Walk || !Walk.active) return;
        const key = Object.keys(boxes).find(k => flat(boxes[k].position, Walk.pos) < 2.3 && Math.abs(boxes[k].position.y - Walk.pos.y) < 2.5);
        if (!key) return;
        const p = state.parcels.find(x => x.key === key); if (!p) return;
        state.parcels = state.parcels.filter(x => x !== p); state.blood += p.n; p.things.forEach(toLab); addVials(state.vials, p.vials); store(); dropBox(key);
        UI.toast('You took ' + whatIn(p.n, p.things, p.vials) + ' out of the box.' + (p.n ? ' You have ' + vials(state.blood) + ' of blood now.' : '') +
            (p.things.length ? ' Your lab has ' + (p.things.length === 1 ? 'it' : 'them') + ' set up: a vial makes ' + T.perVial() + ' bullets now.' : '') + ' The lab is down the hatch by the front door.', 6000);
    }

    // ---- the truck ----
    const TRUCK_LONG = 6.2;
    function startTruck(o, h) {
        const L = layout(h);
        const car = window.Models && Models.ready ? Models.car('delivery', 0xf4f4f4, TRUCK_LONG, { wheels: true, width: 2.3 }) : new THREE.Group();
        if (window.Signs && Signs.nameFace) [-1, 1].forEach(side => {                // (its name on both sides)
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.62), Signs.nameFace('INTENSE BLOOD', '#7a0f1c'));
            sign.position.set(side * 1.19, 1.75, -0.75); sign.rotation.y = side * Math.PI / 2; car.add(sign);
        });
        car.position.copy(L.from); game.scene.add(car);
        const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });    // (solid, like the cars at the museum)
        body.addShape(new CANNON.Box(new CANNON.Vec3(1.15, 1.2, TRUCK_LONG / 2)), new CANNON.Vec3(0, 1.35, 0));
        game.world.addBody(body);
        UI.toast('The intense blood truck is turning into ' + o.address.replace(/^\d+\s+/, '') + '.', 4000);
        // (everything else for this house that is due within a few seconds rides along)
        const os = state.orders.filter(x => x.key === o.key && x.left <= 15);
        os.forEach(x => { x.left = 0; });
        return { os, h, L, car, body, phase: 'drive', aim: L.stop, held: 0, shift: 0, man: null, pause: 0 };
    }
    function endTruck() {
        if (!run) return;
        game.scene.remove(run.car); game.world.removeBody(run.body);
        if (run.man) { game.scene.remove(run.man); if (Peds.dispose) Peds.dispose(run.man); }
        run = null;
    }
    // Something of the player's in the truck's way, and how far ahead (0 for nothing): it waits,
    // since a solid truck must never drive into you.
    function inTheWay(pos, dx, dz) {
        const car = Car.body.position, foot = window.Walk && Walk.active ? Walk.pos : null;
        for (let a = 3.5; a <= 9; a += 2.75) {
            const x = pos.x + dx * a, z = pos.z + dz * a;
            if (Math.hypot(car.x - x, car.z - z) < 3.4 && Math.abs(car.y - pos.y) < 4) return a;
            if (foot && Math.hypot(foot.x - x, foot.z - z) < 2.2 && Math.abs(foot.y - pos.y) < 4) return a;
        }
        return 0;
    }
    // drive toward run.aim; true once there
    function roll(dt) {
        const c = run.car, dx = run.aim.x - c.position.x, dz = run.aim.z - c.position.z, left = Math.hypot(dx, dz);
        if (left < 0.4) return true;
        const ux = dx / left, uz = dz / left;
        c.rotation.y = Math.atan2(ux, uz);
        const hit = inTheWay(c.position, ux, uz);
        if (hit > 5 && run.phase === 'leave' && run.shift < 3.9) {
            // driving off with your car parked in front of it: it pulls out toward the middle of the street and goes round
            const over = Math.min(2 * dt, 3.9 - run.shift), on = 2.5 * dt, o = run.L.out;
            run.shift += over; run.held = 0;
            c.position.x += o.x * over + ux * on; c.position.z += o.z * over + uz * on;
            run.aim.x += o.x * over; run.aim.z += o.z * over;
            c.rotation.y = Math.atan2(ux + o.x * 0.6, uz + o.z * 0.6);
        } else if (hit) { run.held += dt; }
        else {
            run.held = 0;
            const go = Math.min(left, Math.min(9, Math.max(1.6, run.phase === 'drive' ? left * 0.55 : 9)) * dt);
            c.position.x += ux * go; c.position.z += uz * go; c.position.y = Terrain.height(c.position.x, c.position.z) + 0.03;
        }
        run.body.position.set(c.position.x, c.position.y, c.position.z);
        run.body.quaternion.set(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w);
        return false;
    }
    function step(man, to, dt) {
        const dx = to.x - man.position.x, dz = to.z - man.position.z, left = Math.hypot(dx, dz);
        if (left < 0.25) { Peds.animate(man, dt, false); return true; }
        const go = Math.min(left, 1.7 * dt);
        man.position.x += dx / left * go; man.position.z += dz / left * go; man.rotation.y = Math.atan2(dx, dz);
        man.position.y += (to.y - man.position.y) * Math.min(1, go / left);
        Peds.animate(man, dt, true);
        return false;
    }
    function truck(dt) {
        if (!run.h.city.loaded) {                                                // (the city was taken down round it)
            const os = run.os, owed = run.phase === 'drive' || run.phase === 'carry';
            endTruck(); if (owed) deliver(os, false);
            return;
        }
        const c = run.car;
        if (run.phase === 'drive') {
            // there, or held up close enough to walk it from here; held up far off, the box just arrives
            const near = flat(c.position, run.L.stop) < 40;
            if (run.held > 6 && !near) { const os = run.os; endTruck(); deliver(os, false); return; }
            if (roll(dt) || (run.held > 3 && near)) {
                run.phase = 'carry'; run.held = 0;
                const man = Peds.person(Object.assign(Peds.lookFor('the intense blood driver'), { shirt: 0x7a0f1c, pants: 0x1c1c22 }));
                const side = new THREE.Vector3(run.L.door.x - c.position.x, 0, run.L.door.z - c.position.z).normalize();
                man.position.set(c.position.x + side.x * 1.9, c.position.y, c.position.z + side.z * 1.9);
                const crate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.38), new THREE.MeshStandardMaterial({ color: 0xa01525, roughness: 0.6 }));
                crate.position.set(0, 1.05, 0.36); man.add(crate); man.userData.crate = crate;
                game.scene.add(man); run.man = man; run.seat = man.position.clone();
            }
        } else if (run.phase === 'carry') {
            if (step(run.man, run.L.door, dt)) {
                const crate = run.man.userData.crate; run.man.remove(crate); crate.geometry.dispose(); crate.material.dispose();
                deliver(run.os, true); doors();
                run.phase = 'back'; run.pause = 1.2;
            }
        } else if (run.phase === 'back') {
            if ((run.pause -= dt) > 0) { Peds.animate(run.man, dt, false); return; }
            if (step(run.man, run.seat, dt)) {
                game.scene.remove(run.man); if (Peds.dispose) Peds.dispose(run.man); run.man = null;
                run.phase = 'leave'; run.aim = run.L.off; run.held = 0;
            }
        } else if (roll(dt) || run.held > 8) endTruck();                          // ('leave': off down the street and gone)
    }

    T.update = function (dt) {
        if (!window.Game || !Game.started) return;
        load();
        if (!state.orders.length && !state.parcels.length && !run && !Object.keys(boxes).length) return;
        state.orders.forEach(o => { if (o.left > 0) o.left = Math.max(0, o.left - dt); });
        if ((saveIn -= dt) < 0 && state.orders.length) { saveIn = 5; store(); }   // (so a game shut in the middle carries on from where it was)
        if (run) truck(dt);
        if (!run) {
            const due = state.orders.find(o => o.left <= 0);
            if (due) {
                const h = homeOf(due.key);
                // seen from near the house: the truck comes; from far away the box is just there
                if (h && h.city.loaded && flat(h.spot, me()) < 350 && window.Peds) run = startTruck(due, h);
                else { deliver(state.orders.filter(x => x.key === due.key && x.left <= 15), false); doors(); }
            }
        }
        if (frame++ % 30 === 0) doors();
        pickUp();
        const open = document.getElementById('order-modal');
        if (open && open.classList.contains('open') && Date.now() - shownAt > 900) status();
    };

    // ---- the ORDER BLOOD panel ----
    function status() {
        shownAt = Date.now();
        const el = document.getElementById('order-status'); if (!el) return;
        const lines = [];
        state.orders.forEach(o => lines.push('🚚 ' + inOrder(o) + ' on the way to <b>' + o.address + ', ' + o.city + '</b>: ' +
            (run && run.os.indexOf(o) >= 0 ? 'the truck is in your street now' : o.left > 0 ? 'the truck comes in ' + Math.ceil(o.left) + ' s' : 'the truck is next')));
        state.parcels.forEach(p => lines.push('📦 ' + whatIn(p.n, p.things, p.vials) + ' waiting in the box at the front door of <b>' + p.address + '</b>: walk up to it'));
        el.style.display = lines.length ? '' : 'none';
        el.innerHTML = lines.join('<br>');
    }
    T.renderOrder = function () {
        load();
        const body = document.getElementById('order-body'); if (!body) return;
        const coins = document.getElementById('order-coins'); if (coins) coins.textContent = Game.state.coins + ' coins';
        // (an order draws the panel again: stay where the player was, also when the list of
        // what is on the way has grown by a line, or the next click lands on the row above)
        const scrolled = body.scrollTop, old = document.getElementById('order-status'), was = old ? old.offsetHeight : 0;
        body.innerHTML = '';
        // an ORDER button: if anything goes wrong it is said in the panel, not lost
        const tryTo = (what) => () => {
            try { what(); } catch (e) { const el = document.getElementById('order-status'); if (el) { el.style.display = ''; el.textContent = 'That order did not go through: ' + (e && e.message ? e.message : e); } }
        };
        const add = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; body.appendChild(d); return d; };
        add('rent-note', '<b>Intense blood, a vial for each machine, and the machines, brought to your house.</b> Any vial is <b>' + VIAL + ' coins</b> and the machines cost what they do at the Tech Museum; the truck is <b>' + TRUCK_FEE + ' coins</b> an order. ' +
            'It comes in about a minute and the driver leaves the box at your front door. You have <b>' + state.blood + '</b> ' + (state.blood === 1 ? 'vial' : 'vials') + ' now.');
        const stat = add('rent-note', ''); stat.id = 'order-status'; status();
        const list = homes();
        if (!list.length) { add('rent-note', 'The truck needs a house to come to, and you have no house yet: <b>BUY A HOUSE</b> first.'); return; }
        if (!list.some(h => h.key === chosen)) chosen = list.slice().sort((a, b) => flat(a.spot, me()) - flat(b.spot, me()))[0].key;   // (the nearest to start with)
        add('own-head', 'YOU HAVE ' + list.length + (list.length === 1 ? ' HOUSE' : ' HOUSES') + (list.length === 1 ? '. THE TRUCK COMES HERE:' : '. WHICH ONE SHOULD THE TRUCK COME TO?'));
        const picks = [];
        const mark = () => picks.forEach(x => { const on = x.h.key === chosen; x.b.textContent = on ? 'THE TRUCK COMES HERE ✓' : 'DELIVER HERE'; x.b.style.background = on ? '#1f8a4a' : ''; x.r.style.opacity = on ? 1 : 0.7; });
        list.forEach(h => {
            const r = document.createElement('div'); r.className = 'own-row';
            const say = document.createElement('span'); say.innerHTML = '<b>' + h.address + '</b>\n' + h.cityName;
            const b = document.createElement('button'); b.className = 'toggle-btn'; b.onclick = () => { chosen = h.key; mark(); };
            r.appendChild(say); r.appendChild(b); body.appendChild(r); picks.push({ h, b, r });
        });
        // typing the address picks the house too (you do not have to)
        const type = document.createElement('input'); type.id = 'order-type'; type.type = 'text'; type.maxLength = 40; type.autocomplete = 'off';
        type.placeholder = 'or type the address, like ' + list[0].address;
        type.oninput = () => {
            const want = type.value.trim().toLowerCase(); if (!want) { type.style.borderColor = ''; return; }
            const hit = list.find(h => (h.address + ' ' + h.cityName).toLowerCase().indexOf(want) >= 0);
            type.style.borderColor = hit ? '#3fc46b' : '#e0567a';
            if (hit) { chosen = hit.key; mark(); }
        };
        body.appendChild(type); mark();
        add('own-head', 'INTENSE BLOOD, FOR THE BULLET MAKER').style.marginTop = '14px';
        [1, 5, 10].forEach(n => {
            const cost = T.orderCost(n);
            const r = document.createElement('div'); r.className = 'own-row';
            const say = document.createElement('span'); say.innerHTML = '<b>Intense blood, ' + vials(n) + '</b>\n' + cost + ' coins  (' + VIAL * n + ' for the blood + ' + TRUCK_FEE + ' for the truck)';
            const b = document.createElement('button'); b.className = 'toggle-btn'; b.textContent = cost > Game.state.coins ? 'NOT ENOUGH COINS' : 'ORDER ' + n;
            b.disabled = cost > Game.state.coins; if (b.disabled) b.style.opacity = 0.5;
            b.onclick = tryTo(() => T.order(chosen, n));
            r.appendChild(say); r.appendChild(b); body.appendChild(r);
        });
        // a vial for each machine (the owner looked for these here)
        add('own-head', 'A VIAL FOR EACH MACHINE: THE MACHINE TURNS IT INTO A GADGET').style.marginTop = '14px';
        T.LAB.forEach(x => vialRow(body, x, 'ORDER', TRUCK_FEE, (kind, n) => tryTo(() => T.orderVial(chosen, kind, n))()));
        // the machines for the lab, the same seven the museum shop sells
        add('own-head', 'MACHINES FOR YOUR LAB: EACH TURNS ITS OWN VIAL INTO A GADGET').style.marginTop = '14px';
        T.LAB.forEach(x => {
            const cost = x.price + TRUCK_FEE, done = T.has(x.id) ? 'IN YOUR LAB ✓' : T.coming(x.id) ? 'ON ITS WAY ✓' : null;
            const r = document.createElement('div'); r.className = 'own-row';
            const say = document.createElement('span'); say.innerHTML = '<b>' + x.name + '</b>\n' + x.what + '  ' + cost + ' coins  (' + x.price + ' + ' + TRUCK_FEE + ' for the truck)';
            const b = document.createElement('button'); b.className = 'toggle-btn'; b.textContent = done || (cost > Game.state.coins ? 'NOT ENOUGH COINS' : 'ORDER');
            b.disabled = !!done || cost > Game.state.coins; if (b.disabled) b.style.opacity = 0.5;
            b.onclick = tryTo(() => T.orderThing(chosen, x.id));
            r.appendChild(say); r.appendChild(b); body.appendChild(r);
        });
        body.scrollTop = scrolled ? scrolled + stat.offsetHeight - was : 0;
    };
    T.openOrder = function () { T.renderOrder(); document.getElementById('order-modal').classList.add('open'); };

    // for tests from the console
    T.debug = () => { load(); return state; };
    T.truck = () => run && { phase: run.phase, at: [run.car.position.x, run.car.position.z], held: run.held };
    return T;
})();
