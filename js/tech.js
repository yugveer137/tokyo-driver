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
//   the gun           heist.js asks Tech.loaded() and Tech.shot() for every shot; L in a house
//                     loads and unloads (the box on its HUD does the same for a finger).
//
// Kept in the save key `tech`: { blood, ammo, lab: [ids], loaded }.
window.Tech = (function () {
    const T = {};
    const VIAL = 15;                 // coins for one vial of intense blood
    const BASE = 3;                  // intense bullets from one vial in an empty lab
    let state = null;

    // The things for the lab. `slot` is where it stands down there (places.js), `build` draws it
    // with the museum's own kit of shapes (box, cyl, ball, cone, glow, beam), on a bench top at
    // y 0, seen from the front. `use` is what E in front of it tells you.
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    T.LAB = [
        { id: 'microscope', name: 'Microscope', price: 30, what: 'See what a drop of intense blood is made of.', label: 'LOOK THROUGH THE MICROSCOPE',
          use: () => pick(['Through the microscope the intense blood is full of tiny red sparks, all spinning.', 'You look at a hair. It looks like a tree trunk.', 'A grain of salt is a perfect little cube.']),
          build: k => { k.box(0.36, 0.05, 0.3, 0x22262c, 0, 0.03, 0); k.box(0.07, 0.42, 0.07, 0x3a4048, 0, 0.26, -0.1); k.box(0.2, 0.03, 0.2, 0x8a9098, 0, 0.2, 0.02); k.cyl(0.045, 0.045, 0.3, 0xdfe3e8, 0, 0.42, 0, [0.35, 0, 0]); k.cyl(0.03, 0.03, 0.08, 0x111111, 0, 0.56, 0.06, [0.35, 0, 0]); k.glow(0.06, 0.01, 0.06, 0xff3048, 0, 0.22, 0.02); } },
        { id: 'chem', name: 'Chemistry set', price: 40, what: 'Flasks and tubes for mixing.', label: 'MIX SOMETHING',
          use: () => pick(['You mix two flasks. It turns bright green and fizzes over the bench.', 'You mix two flasks. Purple smoke rolls out and smells of eggs.', 'You mix two flasks. Nothing. Then it goes solid like jelly.', 'You mix two flasks. It glows blue for a moment.']),
          build: k => { k.box(0.8, 0.04, 0.3, 0x6b4a32, 0, 0.02, 0); [[-0.28, 0x3fd06a], [0, 0x4aa8ff], [0.28, 0xd24fd0]].forEach(([x, c]) => { k.cyl(0.02, 0.09, 0.2, 0xdfe9ee, x, 0.14, 0); k.cyl(0.03, 0.03, 0.12, 0xdfe9ee, x, 0.3, 0); k.glow(0.1, 0.07, 0.1, c, x, 0.08, 0); }); k.beam(-0.28, 0.36, 0.28, 0.36, 0, 0x8a9098, 0.02); } },
        { id: 'computer', name: 'Lab computer', price: 60, what: 'Counts what you have.', label: 'USE THE COMPUTER',
          use: () => 'The computer says: ' + state.blood + (state.blood === 1 ? ' vial' : ' vials') + ' of intense blood, ' + state.ammo + ' intense bullets, ' + state.lab.length + ' of ' + T.LAB.length + ' lab things. One vial makes ' + T.perVial() + ' bullets here.',
          build: k => { k.box(0.7, 0.46, 0.05, 0x1a1d22, 0, 0.42, -0.1); k.glow(0.62, 0.38, 0.02, 0x7fffd0, 0, 0.42, -0.07); k.box(0.1, 0.2, 0.08, 0x3a4048, 0, 0.1, -0.1); k.box(0.3, 0.02, 0.2, 0x3a4048, 0, 0.01, -0.1); k.box(0.56, 0.03, 0.2, 0x2a2e34, 0, 0.02, 0.2); } },
        { id: 'plasma', name: 'Plasma globe', price: 25, what: 'Purple lightning in a glass ball.', label: 'TOUCH THE PLASMA GLOBE',
          use: () => pick(['You touch the globe and the purple lightning follows your finger.', 'All the little bolts jump to where your hand is.']),
          build: k => { k.cyl(0.14, 0.17, 0.12, 0x22262c, 0, 0.06, 0); k.ball(0.24, 0x5a3a8a, 0, 0.36, 0); k.glow(0.12, 0.12, 0.12, 0xd08aff, 0, 0.36, 0); } },
        { id: 'arm', name: 'Robot arm', price: 80, what: 'Hands things to the bullet maker.', label: 'RUN THE ROBOT ARM',
          use: () => pick(['The robot arm picks up a bolt, turns it over, and puts it down exactly where it was.', 'The robot arm waves at you. Somebody programmed that.', 'The robot arm stacks three vials without spilling a drop.']),
          build: k => { k.cyl(0.2, 0.24, 0.1, 0x3a4048, 0, 0.05, 0); k.box(0.12, 0.5, 0.12, 0xf5a21e, 0, 0.35, 0); k.ball(0.09, 0x3a4048, 0, 0.62, 0); k.box(0.5, 0.1, 0.1, 0xf5a21e, 0.22, 0.7, 0, [0, 0, 0.35]); k.ball(0.07, 0x3a4048, 0.46, 0.78, 0); k.box(0.04, 0.16, 0.04, 0x8a9098, 0.5, 0.68, 0.05); k.box(0.04, 0.16, 0.04, 0x8a9098, 0.5, 0.68, -0.05); } },
        { id: 'rocket', name: 'Rocket engine', price: 70, what: 'A little test engine on a stand.', label: 'FIRE THE TEST ENGINE',
          use: () => pick(['A blue flame as long as your hand. The whole bench shakes.', 'The engine coughs, then burns clean and blue for three seconds.']),
          build: k => { k.box(0.7, 0.05, 0.3, 0x3a4048, 0, 0.03, 0); [-0.22, 0.22].forEach(x => k.box(0.05, 0.3, 0.2, 0x55595e, x, 0.2, 0)); k.cyl(0.1, 0.1, 0.4, 0xdfe3e8, 0, 0.36, 0, [0, 0, Math.PI / 2]); k.cone(0.13, 0.18, 0x2a2a2a, 0.28, 0.36, 0, [0, 0, Math.PI / 2]); k.glow(0.16, 0.08, 0.08, 0x4ad8ff, 0.44, 0.36, 0); } },
        { id: 'tesla', name: 'Tesla coil', price: 90, what: 'Makes sparks as long as your arm.', label: 'SWITCH ON THE TESLA COIL',
          use: () => pick(['Zap! A spark as long as your arm jumps off the coil.', 'The coil hums and your hair stands up.']),
          build: k => { k.cyl(0.24, 0.26, 0.1, 0x22262c, 0, 0.05, 0); k.cyl(0.07, 0.07, 0.6, 0xc9793a, 0, 0.4, 0); k.cyl(0.2, 0.2, 0.08, 0xdfe3e8, 0, 0.74, 0); k.ball(0.11, 0xdfe3e8, 0, 0.8, 0); k.glow(0.03, 0.2, 0.03, 0xbfd8ff, 0.16, 0.92, 0, [0, 0, -0.7]); k.glow(0.03, 0.16, 0.03, 0xbfd8ff, -0.14, 0.9, 0.05, [0, 0, 0.8]); } }
    ];

    function load() {
        if (state) return;
        const s = Save.get('tech', null) || {};
        state = { blood: Math.max(0, s.blood | 0), ammo: Math.max(0, s.ammo | 0), lab: Array.isArray(s.lab) ? s.lab.filter(id => T.LAB.some(x => x.id === id)) : [], loaded: !!s.loaded };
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
    T.make = function () {
        load();
        if (!state.blood) return 'The bullet maker is empty. It runs on intense blood: buy some at the Tech Museum shop.';
        const n = T.perVial();
        state.blood--; state.ammo += n; store();
        return 'The bullet maker takes a vial of intense blood and drops out ' + n + ' intense bullets. You have ' + state.ammo + ' now' + (state.blood ? ', and ' + state.blood + (state.blood === 1 ? ' vial' : ' vials') + ' left.' : '.') + ' In a ROBBERY house, L loads them.';
    };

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
    T.buyThing = function (id) {
        load();
        const x = T.LAB.find(y => y.id === id);
        if (!x || T.has(id) || !pay(x.price)) return;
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
        note.innerHTML = '<b>Intense blood</b> is what intense bullets are made of. Take it to your lab and the bullet maker there turns each vial into ' + T.perVial() + ' bullets (3, and one more for every lab thing you own). In a ROBBERY house press L to load them: one hit puts an officer down.<br>' +
            (home ? 'Your lab is under your house: the hatch in the floor by the front door.' : 'Your lab is under your house, and you have no house yet: BUY A HOUSE first. What you buy here waits for you.') +
            '<br>You have <b>' + state.blood + '</b> ' + (state.blood === 1 ? 'vial' : 'vials') + ' and <b>' + state.ammo + '</b> intense bullets.';
        body.appendChild(note);
        row('Intense blood, 1 vial', VIAL + ' coins', 'BUY 1', VIAL, null, () => T.buyBlood(1));
        row('Intense blood, 5 vials', VIAL * 5 + ' coins', 'BUY 5', VIAL * 5, null, () => T.buyBlood(5));
        const head = document.createElement('div'); head.className = 'rent-note'; head.style.marginTop = '12px'; head.textContent = 'For your lab. Each thing makes the bullet maker give one more bullet from every vial.';
        body.appendChild(head);
        T.LAB.forEach(x => row(x.name, x.what + '  ' + x.price + ' coins', 'BUY', x.price, T.has(x.id) ? 'IN YOUR LAB ✓' : null, () => T.buyThing(x.id)));
    };
    T.open = function () { T.render(); document.getElementById('tech-modal').classList.add('open'); };

    // for tests from the console
    T.debug = () => { load(); return state; };
    return T;
})();
