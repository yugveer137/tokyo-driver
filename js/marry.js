// Getting married (the owner asked, Dec 2026: walk on the street, get a girlfriend, have dates
// with her, then get married the way people really do, and invite your friends).
//
//   meet       on foot, walk up to a girl on a sidewalk: SAY HI, SAY SOMETHING NICE, ASK HER ON
//              A DATE. Some say they have a boyfriend already.
//   dates      the pink LOVE side button: coffee, a movie or dinner. She waits at the door of a
//              shop in the town you are in (the address is set on the map); go in with her, sit
//              down, talk, say goodbye. Every date is a heart. After two she can be your girlfriend.
//   propose    at five hearts you buy a ring, and on the next date you ask her.
//   wedding    as in California (looked up): a marriage licence from the County Clerk, an
//              officiant to marry you, at least one witness, the guests you invite; then the
//              ceremony (vows, I do, the ring, the kiss), signing the licence, and the cake.
// Kept in the save key `love`. Each screen has its own; a player in your room who is invited
// gets a chat message.
window.Marry = (function () {
    const M = {};
    const NAMES = ['Emma', 'Olivia', 'Sofia', 'Mia', 'Ava', 'Lily', 'Zoe', 'Chloe', 'Hana', 'Nora', 'Ella', 'Ruby', 'Priya', 'Anna', 'Lucy', 'Grace'];
    const DATES = {
        coffee: { name: 'COFFEE', price: 5, hearts: 1, what: 'a coffee' },
        movie: { name: 'A MOVIE', price: 10, hearts: 1, what: 'a movie' },
        dinner: { name: 'DINNER', price: 25, hearts: 2, what: 'dinner' },
    };
    const RING = 300, LICENCE = 60, OFFICIANT = 50, HALL = 150, GIFT = 20;
    const GIRLFRIEND_AT = 2, PROPOSE_AT = 5, MAX_HEARTS = 10;
    const FRIENDS = ['Albert', 'Benny', 'Maya the driver', 'Rita the realtor'];
    const TALK = [
        ['What do you like to do?', 'I love driving over the Golden Gate at night. And you?'],
        ['Tell her about your cars', 'Wow, you really have all those cars? Take me for a ride one day!'],
        ['Tell her a joke', 'Ha ha ha! Stop, my drink is coming out of my nose!'],
        ['Ask about her day', 'It was long. But it is good now that I am here with you.'],
        ['Say she looks nice', 'Thank you! You look nice too.'],
        ['Talk about the Bay Area', 'My favourite place is Half Moon Bay. We should go to the beach there.'],
    ];
    const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear().getHex();
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    let state = null, loaded = false, modal = null, button = null;
    let chat = null;                    // the girl you are talking to on the street: { w, step, name }
    let waiting = null;                 // she, standing at the door for a date: { mesh, place, city }
    let pal = null;                     // she, walking beside you once she is your girlfriend
    const no = {};                      // girls who said no (until the game is reloaded)

    function load() { if (loaded) return; loaded = true; const s = Save.get('love', null); state = s && s.name ? s : null; }
    function store() { Save.set('love', state); }
    const says = (text, ms) => UI.toast(state.name + ': "' + text + '"', ms || 4500);
    const hearts = () => '♥'.repeat(Math.min(state.hearts, MAX_HEARTS)) + '♡'.repeat(Math.max(0, PROPOSE_AT - state.hearts));
    const what = () => state.stage === 'married' ? 'your wife' : state.stage === 'engaged' ? 'your fiancée' : state.stage === 'girlfriend' ? 'your girlfriend' : 'your date';

    // ---------- her ----------
    // the same woman every time: which of folk.js's women she is was kept when you met her
    // What she wears (the owner asked for her to change in the bathroom): the first is her own
    // clothes as her file has them, the rest are those clothes painted. She changes behind a
    // screen: the picture is covered while it happens, and nothing of it is shown.
    const OUTFITS = [{ name: 'her everyday clothes' }, { name: 'a red dress', shirt: 0xd2202f, pants: 0xd2202f }, { name: 'a yellow top and jeans', shirt: 0xf2c21e, pants: 0x2f4f8a },
        { name: 'blue pyjamas', shirt: 0x9fc4ea, pants: 0x9fc4ea }, { name: 'a black evening dress', shirt: 0x1a1a1f, pants: 0x1a1a1f }, { name: 'a green jumper and white trousers', shirt: 0x2f8a4f, pants: 0xf2efe6 },
        { name: 'a pink princess dress', shirt: 0xff8fc8, pants: 0xffb8dc }, { name: 'a red racing suit', shirt: 0xe01f1f, pants: 0xe01f1f }, { name: 'a police uniform', shirt: 0x1f2f5a, pants: 0x1a2440 },
        { name: 'a football kit', shirt: 0x1f9a3f, pants: 0xffffff }, { name: 'a purple party dress', shirt: 0x7a2fb8, pants: 0x7a2fb8 }, { name: 'a gold dress', shirt: 0xe0b020, pants: 0xe0b020 },
        { name: 'an orange hoodie and grey joggers', shirt: 0xff7a1e, pants: 0x70757c }, { name: 'a white doctor coat', shirt: 0xf7f7f4, pants: 0x3f6a8a }, { name: 'a sky blue summer dress', shirt: 0x6fc4f2, pants: 0x6fc4f2 },
        { name: 'a pilot uniform', shirt: 0xf2f2f2, pants: 0x14203a }];
    let screen = null, changing = false;
    function change(room) {
        if (changing) return;
        changing = true;
        if (!screen) {
            screen = document.createElement('div');
            screen.style.cssText = 'position:fixed;inset:0;z-index:40;background:#ff8fbf;color:#fff;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:800;letter-spacing:0.06em;opacity:0;pointer-events:none;transition:opacity 0.5s';
            document.body.appendChild(screen);
        }
        screen.textContent = state.name + ' is changing...'; screen.style.opacity = '1';
        setTimeout(() => {
            state.outfit = ((state.outfit || 0) + 1) % OUTFITS.length; store();
            // everywhere she is, she is made again in the new clothes
            if (room.her) { room.group.remove(room.her); Peds.dispose(room.her); room.her = null; room.actions = room.actions.filter(a => !a.hers); }
            dropPal();
            const cab = window.Car && Car.interior; if (cab && cab.userData.her) { cab.remove(cab.userData.her); Peds.dispose(cab.userData.her); cab.userData.her = null; }
        }, 700);
        setTimeout(() => { screen.style.opacity = '0'; changing = false; says('Ta-da! ' + OUTFITS[state.outfit || 0].name.replace(/^./, c => c.toUpperCase()) + '. Do you like it?', 4000); }, 2600);
    }
    function makeHer(bride) {
        const look = { woman: true, tall: state.tall || 0.97 };
        if (bride === 'swim') { look.shirt = lin(0xff3f8f); look.pants = lin(0x1d3f8a); }      // (in the pool: a pink swim top and navy swim shorts)
        else if (bride) { look.shirt = lin(0xffffff); look.pants = lin(0xffffff); }
        else { const o = OUTFITS[(state.outfit || 0) % OUTFITS.length]; if (o.shirt) { look.shirt = lin(o.shirt); look.pants = lin(o.pants); } }
        const m = (window.Folk && Folk.ready && Folk.person(state.n || 0, look.tall, look)) || Peds.person(Object.assign(Peds.lookFor(state.name), look));
        return m;
    }
    function isWoman(w) {
        const f = w.mesh.userData && w.mesh.userData.folk;
        return f ? !!f.kind.woman : w.k % 2 === 0;
    }
    function womanNumber(w) {
        const f = w.mesh.userData && w.mesh.userData.folk; if (!f) return w.k;
        return Math.max(0, Folk.kinds.filter(Boolean).filter(k => k.woman).indexOf(f.kind));
    }

    // ---------- meeting her on the street ----------
    function girlNear(pos) {
        let best = null, bd = 3.2;
        Peds.walkers.forEach(w => {
            if (w.idle || !w.mesh.visible || !w.city || !w.city.loaded || (w.held && !(chat && chat.w === w))) return;
            if (!isWoman(w) || no[w.city.id + ':' + w.k]) return;
            const d = flat(w.mesh.position, pos); if (d < bd) { bd = d; best = w; }
        });
        return best;
    }
    function endChat() { if (chat) { Peds.release(chat.w); chat = null; } }
    function talkTo(w) {
        if (!chat || chat.w !== w) {
            endChat();
            let h = 7; for (const ch of w.city.id + ':' + w.k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
            h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = (h ^ (h >>> 13)) >>> 0;       // (stirred: the plain sum said no four times in five)
            chat = { w, step: 0, name: NAMES[h % NAMES.length], taken: (h >>> 9) % 4 === 0 };
            Peds.hold(w);
        }
        const c = chat, t = (text, ms) => UI.toast(c.name + ': "' + text + '"', ms || 4500);
        if (c.step === 0) {
            if (c.taken) { t('Hi! That is kind of you, but I have a boyfriend. Have a nice day!'); no[w.city.id + ':' + w.k] = true; endChat(); return; }
            t('Oh, hi! I am ' + c.name + '. Nice to meet you.'); c.step = 1;
        } else if (c.step === 1) { t('Aw, thank you. You are sweet!'); c.step = 2; }
        else {
            state = { name: c.name, n: womanNumber(w), tall: 0.97, stage: 'met', hearts: 0, dates: 0, ring: false, licence: false, officiant: false, hall: false, guests: [], date: null };
            store();
            says('A date? I would love to! Pick a place and I will meet you there.', 5000);
            setTimeout(() => UI.toast('Press the pink LOVE button to pick a date with ' + state.name + '.', 6000), 5200);
            endChat();
        }
    }
    const CHAT_LABEL = ['SAY HI', 'SAY SOMETHING NICE', 'ASK HER ON A DATE'];

    // ---------- a date ----------
    function cityHere() {
        const p = window.Walk && Walk.active ? Walk.pos : Car.body.position; let best = null, bd = Infinity;      // (any town that is built: she waits there, and the map shows the way)
        City.all.forEach(c => { if (!c.loaded || !c.places || !c.places.length) return; const d = flat(c.centre || c.places[0].p, p); if (d < bd) { bd = d; best = c; } });
        return best;
    }
    function placeOf(d) {
        const c = City.all.find(x => x.id === d.city); if (!c || !c.loaded || !c.places) return null;
        let best = null, bd = 6; c.places.forEach(pl => { const q = Math.hypot(pl.p.x - d.x, pl.p.z - d.z); if (q < bd) { bd = q; best = pl; } });
        return best && { place: best, city: c };
    }
    M.plan = function (kind) {
        const D = DATES[kind], c = cityHere();
        if (!c) { UI.toast('Drive into a city or a town first: ' + state.name + ' will meet you there.', 4000); return; }
        if (Game.state.coins < D.price) { UI.toast('You need ' + D.price + ' coins for ' + D.what + '.', 3000); return; }
        const p = window.Walk && Walk.active ? Walk.pos : Car.body.position;
        const shops = c.places.filter(pl => pl.kind === 'shop' && !(window.Job && Job.owns(pl)));
        if (!shops.length) { UI.toast('There is nowhere to go here. Try another town.', 3000); return; }
        shops.sort((a, b) => flat(a.p, p) - flat(b.p, p));
        const pl = shops[Math.min(shops.length - 1, 1 + Math.floor(Math.random() * 3))];      // near, but not always the same door
        Game.addCoins(-D.price);
        state.date = { kind, city: c.id, x: pl.p.x, z: pl.p.z };
        store(); dropWaiting();
        if (window.SelfDrive) SelfDrive.setPin(pl.p.clone(), 'Date with ' + state.name, true);
        UI.closeModals();
        says('See you there for ' + D.what + '! I will wait by the door.', 5000);
    };
    M.cancelDate = function () { if (!state || !state.date) return; Game.addCoins(DATES[state.date.kind].price); state.date = null; store(); dropWaiting(); M.render(); };
    function dropWaiting() { if (waiting) { game.scene.remove(waiting.mesh); Peds.dispose(waiting.mesh); game.scene.remove(waiting.beam); waiting.beam.geometry.dispose(); waiting = null; } }
    // she stands beside the door while the town is built, and looks at you as you come
    function keepWaiting(dt) {
        // (only before she is your girlfriend: after that she comes along with you)
        const d = state && state.stage === 'met' && state.date, at = d && !Places.inside ? placeOf(d) : null;
        if (!at) { dropWaiting(); return; }
        if (!waiting || waiting.place !== at.place) {
            dropWaiting();
            const m = makeHer(false), pl = at.place;
            m.position.set(pl.p.x + Math.cos(pl.yaw) * 1.3, pl.p.y, pl.p.z - Math.sin(pl.yaw) * 1.3);
            m.rotation.y = pl.yaw; game.scene.add(m);
            // a tall pink light over her, to find her by (the owner could not find her)
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 30, 8), new THREE.MeshBasicMaterial({ color: 0xff5fa2, transparent: true, opacity: 0.55, depthWrite: false }));
            beam.position.set(m.position.x, m.position.y + 17.5, m.position.z); game.scene.add(beam);
            waiting = { mesh: m, place: pl, city: at.city, beam };
        }
        const me = window.Walk && Walk.active ? Walk.pos : Car.body.position, m = waiting.mesh;
        if (flat(me, m.position) < 25) m.rotation.y = Math.atan2(me.x - m.position.x, me.z - m.position.z);
        Peds.animate(m, dt, false);
    }

    // The place for a date: a café, a cinema or a restaurant, built where the shop's room would be.
    // One action at your seat takes you through it: sit down, three things to talk about, then
    // the question if it is time for one, and goodbye.
    function dateRoom(place, kind) {
        const K = Places.kit, D = DATES[kind];
        const dark = kind !== 'coffee';
        const room = K.startRoom(place, 9, 9, 3.3, kind === 'coffee' ? 0xf1e4cf : kind === 'movie' ? 0x2a2233 : 0x5a2a2a, kind === 'coffee' ? 0x9a7650 : 0x7a5a48);
        room.love = true;
        let seat, mine;                                                      // where she sits, where you do
        if (kind === 'movie') {
            room.glow(6.4, 2.5, 0.05, 0xbfd8ff, 0, 1.9, -4.4);              // the screen
            for (let r = 0; r < 3; r++) for (let x = -3; x <= 3; x += 1) room.solid(0.8, 0.5, 0.7, 0x7a1626, x, 0.25, -2.5 + r * 1.6);
            seat = [0, 0.7, Math.PI]; mine = [1, 1.6];             // (you stand behind the back row, clear of the door)
            room.solid(1.6, 1.0, 0.7, 0xd9a521, -3.4, 0.5, 3.6); room.glow(0.5, 0.4, 0.4, 0xfff3c0, -3.4, 1.2, 3.6);   // popcorn
        } else {
            room.solid(4.6, 1.05, 0.8, dark ? 0x2e1c14 : 0x6b4a32, 0, 0.53, -3.6);   // the counter
            [[-2.8, -0.6], [2.8, -0.6], [-2.8, 2.2], [2.8, 2.2]].forEach(([x, z]) => {
                room.solid(1.0, 0.75, 1.0, dark ? 0xf4f1ea : 0xc9a26b, x, 0.375, z);
                if (dark) room.glow(0.08, 0.22, 0.08, 0xffc46b, x, 0.87, z);
            });
            room.solid(1.0, 0.75, 1.0, dark ? 0xf4f1ea : 0xc9a26b, 0, 0.375, 0.4);  // your table
            if (dark) room.glow(0.08, 0.22, 0.08, 0xffc46b, 0, 0.87, 0.4);
            else { room.box(0.12, 0.14, 0.12, 0xffffff, -0.2, 0.82, 0.3); room.box(0.12, 0.14, 0.12, 0xffffff, 0.2, 0.82, 0.5); }
            room.box(0.5, 0.45, 0.5, 0x4a3524, 0, 0.22, -0.6); room.box(0.5, 0.45, 0.5, 0x4a3524, 0, 0.22, 1.4);       // two chairs
            seat = [0, -0.6, 0]; mine = [0, 1.5];
        }
        const title = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.5), K.nameBoard(kind === 'coffee' ? 'THE COFFEE PLACE' : kind === 'movie' ? 'NOW SHOWING: BAY AREA DRIVER' : 'CANDLE RESTAURANT', '#ff5fa2', 900));
        title.position.set(0, 2.85, kind === 'movie' ? 4.4 : -4.42); if (kind === 'movie') title.rotation.y = Math.PI; room.group.add(title);

        const talks = TALK.slice().sort(() => Math.random() - 0.5).slice(0, 3);
        let step = 0, her = null, done = false;
        const ask = () => state.ring && state.stage !== 'engaged' && state.stage !== 'married' ? 'marry' : state.stage === 'met' && state.hearts + D.hearts >= GIRLFRIEND_AT ? 'girl' : null;   // (with a ring you can ask at any time: the owner asked)
        room.actions.push({
            x: mine[0], z: mine[1], reach: 1.6,
            get label() {
                if (done) return '';
                if (step === 0) return 'SIT DOWN WITH ' + state.name.toUpperCase();
                if (step <= 3) return talks[step - 1][0].toUpperCase();
                if (step === 4 && ask() === 'girl') return 'ASK ' + state.name.toUpperCase() + ' TO BE YOUR GIRLFRIEND';
                if (step === 4 && ask() === 'marry') return 'GET DOWN ON ONE KNEE: WILL YOU MARRY ME?';
                return 'SAY GOODBYE';
            },
            run: () => {
                if (done) return;
                if (step === 0) { says(kind === 'movie' ? 'I got us the best seats. Shh, it is starting!' : 'You came! I am so happy to see you.'); step = 1; return; }
                if (step <= 3) { says(talks[step - 1][1]); step++; if (step === 4 && !ask()) step = 5; return; }
                if (step === 4) {
                    if (ask() === 'girl') { state.stage = 'girlfriend'; says('Yes! I was hoping you would ask. I am your girlfriend now!', 6000); }
                    else { state.stage = 'engaged'; says('YES! Yes, I will marry you! Oh, the ring is beautiful!', 7000); setTimeout(() => UI.toast('You are engaged! Open LOVE to plan the wedding.', 6000), 7200); }
                    store(); step = 5; return;
                }
                done = true;
                state.hearts = Math.min(MAX_HEARTS, state.hearts + D.hearts); state.dates++; state.date = null; store();
                says('That was lovely. Thank you for ' + D.what + '!  ' + hearts(), 6000);
                if (false) setTimeout(() => UI.toast('She loves you. Buy a ring (LOVE button) and ask her on your next date.', 7000), 6200);
                room.hint = 'The date is over. E at the door to leave.';
            },
        });
        room.hint = 'Sit down with ' + state.name + ' and talk. E at the door to leave.';
        room.tick = (dt) => { if (her) Peds.animate(her, dt, false); };
        return K.finishRoom(room, () => {
            her = makeHer(false); her.position.set(seat[0], -0.3, seat[1]); her.rotation.y = seat[2]; Peds.sit(her); room.group.add(her);
            K.stander(room, kind === 'movie' ? -3.4 : 0.8, kind === 'movie' ? 2.8 : -4.2, kind === 'movie' ? Math.PI / 2 : 0, Peds.lookFor(place.name + ' date staff'), false);
            if (kind !== 'movie') { K.stander(room, -2.8, -1.4, 0, Peds.lookFor('date guest 1'), true); K.stander(room, 2.8, 3.0, Math.PI, Peds.lookFor('date guest 2'), true); }
            else [[-2, -2.5], [1, -2.5], [-3, -0.9], [3, -0.9], [-1, 0.7]].forEach(([x, z], i) => K.stander(room, x, z, Math.PI, Peds.lookFor('movie guest ' + i), true));
        });
    }
    function startDate(at) {
        const pl = at && at.kind ? at : waiting.place, kind = state.date.kind;
        dropWaiting();
        Places.go(pl, dateRoom(pl, kind));
        UI.toast('On a date with ' + state.name + '. Sit down with her.', 5000);
    }

    // ---------- the wedding ----------
    // A hall with an aisle between rows of benches, an arch of flowers at the far end with the
    // officiant under it, a table where the licence is signed and the cake by the door.
    function weddingRoom(place) {
        const K = Places.kit;
        const room = K.startRoom(place, 12, 24, 5, 0xf7f1e6, 0xb89a74, { lamps: [[0, -7], [0, 0], [0, 7]], lampReach: 22, below: 40 });   // (under the ground: built where you stand, the street's buildings and trees stood in the hall)
        room.love = true;
        room.box(2, 0.02, 21, 0xb3122e, 0, 0.11, -0.5);                         // the red carpet
        const rows = [6.5, 4.3, 2.1, -0.1, -2.3, -4.5];
        rows.forEach(z => [-3.4, 3.4].forEach(x => { room.solid(4.2, 0.45, 0.6, 0x7a5636, x, 0.225, z); room.box(4.2, 0.5, 0.1, 0x7a5636, x, 0.7, z + 0.3); room.box(0.3, 0.3, 0.3, 0xffffff, x - Math.sign(x) * 2.25, 0.75, z); }));
        // the arch, with flowers
        [-1.6, 1.6].forEach(x => room.solid(0.22, 3.2, 0.22, 0xffffff, x, 1.6, -9.6));
        room.box(3.6, 0.22, 0.22, 0xffffff, 0, 3.2, -9.6);
        for (let k = 0; k < 14; k++) { const a = k / 13, x = -1.6 + a * 3.2; room.box(0.3, 0.3, 0.3, [0xff7eb6, 0xffffff, 0xffc2dc][k % 3], x, 3.36 + Math.sin(a * Math.PI) * 0.12, -9.5); }
        [-1.6, 1.6].forEach(x => [0.6, 1.4, 2.2, 2.9].forEach((y, i) => room.box(0.3, 0.3, 0.3, [0xff7eb6, 0xffffff][i % 2], x, y, -9.45)));
        const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.62), K.nameBoard('THE WEDDING OF YOU AND ' + state.name.toUpperCase(), '#ff5fa2', 1200)); board.position.set(0, 4.2, -11.92); room.group.add(board);
        room.solid(1.6, 0.8, 0.8, 0xffffff, -4.6, 0.4, -8.6); room.box(0.5, 0.02, 0.36, 0xfff6c8, -4.6, 0.82, -8.6);    // the table with the licence
        room.solid(1.4, 0.8, 1.4, 0xffffff, 4.4, 0.4, 9.4);                                                             // the cake
        room.box(0.9, 0.3, 0.9, 0xfff3f7, 4.4, 0.95, 9.4); room.box(0.62, 0.28, 0.62, 0xffd7e6, 4.4, 1.24, 9.4); room.box(0.36, 0.26, 0.36, 0xfff3f7, 4.4, 1.51, 9.4);

        const guests = state.guests.slice(), witness = guests[0] || 'a friend';
        // The wedding is a long one (the owner asked): the bride comes in, the officiant speaks, a
        // friend reads, the vows, I do, the rings, the kiss with everybody cheering under confetti,
        // the licence, then the party: the first dance, a toast, the cake and the bouquet.
        // `step` is where it has got to; `show` is a scene being watched (the kiss, the dance).
        let step = 0, bride = null, officiant = null, groom = null, show = null, cheer = 0, time = 0, sureOff = 0;
        const crowd = [];                                                   // the guests on the benches
        const off = (text, ms) => UI.toast('Officiant: "' + text + '"', ms || 5500);
        const later = (s, f) => setTimeout(() => { if (Places.inside && Places.inside.room === room) f(); }, s * 1000);
        const hooray = (s, words) => { cheer = Math.max(cheer, s); if (words) UI.toast(words, 4500); };
        const LABEL = ['TELL THE OFFICIANT YOU ARE READY', '', 'LISTEN TO THE OFFICIANT', 'LISTEN TO YOUR FRIEND READ', 'SAY YOUR VOWS', 'LISTEN TO HER VOWS', 'SAY "I DO"', 'PUT THE RING ON HER FINGER', 'KISS THE BRIDE'];
        const KISS_AT = 8, WED = 9;                                         // (step 9: pronounced, the licence is next)
        room.actions.push({
            x: 0.8, z: -8.1, reach: 1.9,
            get label() { return show ? '' : LABEL[step] || ''; },
            run: () => {
                if (show) return;
                if (step === 0) { step = 1; off('Everybody, please stand. Here comes the bride!'); hooray(3); }
                else if (step === 2) { step = 3; off('Friends and family, welcome. We are here today because these two found each other on a sidewalk, and have not stopped smiling since.', 7000); later(7, () => off('Marriage is a promise to be kind on the bad days too. Now, a friend has something to read.', 6000)); }
                else if (step === 3) { step = 4; UI.toast(witness + ' reads: "Love is patient, love is kind. It is a long drive with the windows down, and nobody asking are we there yet."', 8000); later(8, () => { hooray(2.5, 'Everybody claps.'); }); }
                else if (step === 4) { step = 5; UI.toast('You: "' + state.name + ', I promise to love you, to make you laugh, and to drive you anywhere you want to go."', 7000); }
                else if (step === 5) { step = 6; says('I promise to love you, to laugh at your jokes, and to always be in the seat beside you.', 7000); }
                else if (step === 6) { step = 7; off('Do you take ' + state.name + ' to be your wife? ... And do you, ' + state.name + ', take him to be your husband?', 5000); later(3.5, () => says('I do!')); }
                else if (step === 7) { step = 8; UI.toast('You put the ring on her finger, and she puts one on yours.', 4500); hooray(2); }
                else if (step === KISS_AT) {
                    step = WED; show = { kind: 'kiss', t: 0, len: 7 };
                    off('I now pronounce you husband and wife! You may kiss the bride.', 5000);
                    later(2, () => hooray(9, 'Everybody jumps up and cheers: HOORAY!'));
                    later(7.5, () => UI.toast('Now sign the marriage licence at the table on the left.', 6500));
                }
            },
        });
        room.actions.push({
            x: -4.6, z: -7.4, reach: 1.6,
            get label() { return step === WED && !show ? 'SIGN THE MARRIAGE LICENCE' : ''; },
            run: () => {
                if (step !== WED || show) return;
                step = 10; state.stage = 'married'; state.licence = state.officiant = state.hall = false; store();
                hooray(4);
                UI.toast('You, ' + state.name + ', the officiant and your witness ' + witness + ' sign. The officiant will send it to the County Clerk. You are married! Now the party: your first dance, in the middle of the aisle.', 10000);
                room.hint = 'The party: your first dance in the middle of the aisle, then a toast and the cake by the door.';
            },
        });
        room.actions.push({
            x: 0, z: -1.2, reach: 1.8,
            get label() { return step === 10 && !show ? 'HAVE YOUR FIRST DANCE' : ''; },
            run: () => { if (step !== 10 || show) return; step = 11; show = { kind: 'dance', t: 0, len: 12 }; UI.toast('The music starts, and you dance with ' + state.name + '.', 5000); later(6, () => hooray(7, 'Everybody claps along.')); later(12.5, () => UI.toast('Now a toast: raise a glass by the cake, near the door.', 6000)); },
        });
        const PARTY = { 11: 'RAISE A GLASS: MAKE A TOAST', 12: 'CUT THE CAKE', 13: 'SHE THROWS THE BOUQUET' };
        room.actions.push({
            x: 4.4, z: 8.0, reach: 1.9,
            get label() { return show ? '' : PARTY[step] || ''; },
            run: () => {
                if (show) return;
                if (step === 11) { step = 12; UI.toast('You: "Thank you all for coming. To my wife, ' + state.name + '!"', 5500); later(2.5, () => hooray(5, 'Everybody: "TO ' + state.name.toUpperCase() + '! CHEERS!"')); }
                else if (step === 12) { step = 13; const gift = GIFT * Math.max(1, guests.length); Game.addCoins(gift); hooray(4); UI.toast('You cut the cake together. Your guests brought presents: +' + gift + ' coins.', 7000); }
                else if (step === 13) { step = 14; hooray(8); UI.toast(state.name + ' throws the bouquet over her shoulder... and ' + (guests[guests.length - 1] || 'her sister') + ' catches it! Everybody cheers. Congratulations!', 8000); room.hint = 'You are married to ' + state.name + '. E at the door to leave.'; }
            },
        });
        // Not too late to say no (the owner asked): until the licence is signed, E away from
        // everything calls the wedding off. Twice, so it cannot happen by a slip.
        room.anywhere = {
            get label() { return step >= 10 || show ? '' : performance.now() < sureOff ? 'SURE? PRESS AGAIN TO CALL OFF THE WEDDING' : 'CALL OFF THE WEDDING'; },
            run: () => {
                if (step >= 10 || show) { UI.toast(room.hint, 2500); return; }
                if (performance.now() > sureOff) { sureOff = performance.now() + 4000; return; }
                state.stage = 'girlfriend'; state.licence = state.officiant = state.hall = false; store();
                UI.toast('You: "I am sorry. I cannot do this today." Everybody gasps. The wedding is off; ' + state.name + ' is still your girlfriend.', 8000);
                Places.leave();
            },
        };
        room.hint = 'Walk up the aisle to the arch and tell the officiant you are ready.';
        const confetti = (() => {
            const N = 260, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color();
            for (let k = 0; k < N; k++) { pos[k * 3] = (Math.random() - 0.5) * 10; pos[k * 3 + 1] = Math.random() * 4.6; pos[k * 3 + 2] = -10 + Math.random() * 20; c.setHex([0xff5fa2, 0xffd21e, 0x4ad0ff, 0x7dffa0, 0xffffff][k % 5]); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.11, vertexColors: true })); m.visible = false; m.userData.keep = true; room.group.add(m); return m;
        })();
        const pose = (who, x, z, yaw, lean, up) => { who.position.set(x, 0.1 + (up || 0), z); who.rotation.set(lean || 0, yaw, 0); };
        room.tick = (dt) => {
            if (!bride) return;
            time += dt;
            if (step === 1) {
                const tx = -0.7, tz = -8.1, dx = tx - bride.position.x, dz = tz - bride.position.z, left = Math.hypot(dx, dz);
                if (left < 0.1) { bride.rotation.y = Math.PI / 2; step = 2; room.hint = 'At the arch: listen, say your vows, and say "I do".'; hooray(2); }
                else { const go = Math.min(left, 1.5 * dt); bride.position.x += dx / left * go; bride.position.z += dz / left * go; bride.rotation.y = Math.atan2(dx, dz); }
                Peds.animate(bride, dt, left >= 0.1);
            } else Peds.animate(bride, dt, false);
            Peds.animate(officiant, dt, false);
            // cheering: the guests bob up and down with their arms in the air, and confetti falls
            if (cheer > 0 || confetti.visible) {
                cheer -= dt; const on = cheer > 0;
                crowd.forEach((m, k) => { m.position.y = m.userData.baseY + (on ? Math.abs(Math.sin(time * 7 + k * 1.3)) * 0.22 : 0); (m.userData.arms || []).forEach(a => { a.rotation.x = on ? -2.7 : 0; }); if (on || m.userData.folk) Peds.animate(m, dt, false); });
                confetti.visible = on;
                if (on) { const a = confetti.geometry.attributes.position; for (let k = 0; k < a.count; k++) { let y = a.getY(k) - dt * (0.9 + (k % 7) * 0.12); if (y < 0.1) y = 4.7; a.setY(k, y); a.setX(k, a.getX(k) + Math.sin(time * 2 + k) * dt * 0.3); } a.needsUpdate = true; }
            }
            // A scene to watch (the owner asked to really see the kiss): inside a room you look
            // through your own eyes, so a groom stands in for you and the camera looks on from the aisle.
            if (show) {
                show.t += dt; const t = show.t, g = room.group, cam = game.camera, part = Math.min(1, t / show.len);
                groom.visible = true; Peds.animate(groom, dt, false);
                if (show.kind === 'kiss') {
                    // they step together, she goes up on her toes, he bends down to her, and their lips meet
                    const close = Math.min(1, t / 1.4) * Math.min(1, Math.max(0, show.len - t) / 0.7);
                    pose(bride, -0.7 + 0.42 * close, -8.1, Math.PI / 2, 0.1 * close, 0.05 * close);
                    pose(groom, 0.7 - 0.42 * close, -8.1, -Math.PI / 2, 0.17 * close);
                    cam.position.copy(g.localToWorld(new THREE.Vector3(0, 1.5, -4.6 - 1.7 * part)));
                    cam.lookAt(g.localToWorld(new THREE.Vector3(0, 1.42, -8.1)));
                } else {
                    // the first dance: round and round each other in the middle of the aisle
                    const a = t * 1.1, r = 0.33, cz = -1.2;
                    pose(bride, Math.sin(a) * r, cz + Math.cos(a) * r, a + Math.PI); pose(groom, -Math.sin(a) * r, cz - Math.cos(a) * r, a);
                    const ca = 0.6 + part * 1.6;
                    cam.position.copy(g.localToWorld(new THREE.Vector3(Math.sin(ca) * 4.6, 2.8, cz + Math.cos(ca) * 4.6)));
                    cam.lookAt(g.localToWorld(new THREE.Vector3(0, 1.1, cz)));   // (from above the benches: at head height a guest's head filled the picture)
                }
                if (t >= show.len) {
                    const dance = show.kind === 'dance'; show = null; groom.visible = false;
                    if (dance) pose(bride, 3.4, 8.3, -Math.PI / 2); else pose(bride, -0.7, -8.1, Math.PI / 2);   // (after the dance she waits by the cake)
                }
            }
        };
        return K.finishRoom(room, () => {
            officiant = K.stander(room, 0, -9.0, 0, Object.assign(Peds.lookFor('the officiant'), { woman: false, shirt: lin(0x15171c), pants: lin(0x15171c) }), false);
            bride = makeHer(true); bride.position.set(0, 0.1, 10.2); bride.rotation.order = 'YXZ'; bride.rotation.y = Math.PI; bride.visible = true; room.group.add(bride);
            // you, for the scenes that are watched: in a dark suit, hidden until then
            groom = Peds.person(Object.assign(Peds.lookFor('the groom'), { woman: false, tall: 1.0, shirt: lin(0x1b2a4a), pants: lin(0x15171c), hair: lin(0x1a1a1a) }));
            groom.rotation.order = 'YXZ'; groom.visible = false; room.group.add(groom);
            // your guests on the front benches, family and friends behind them
            const names = guests.concat(['her mother', 'her father', 'your mother', 'your father', 'her sister', 'your cousin', 'an aunt', 'an uncle', 'a neighbour', 'an old friend', 'her best friend', 'your best friend', 'a workmate', 'her brother']);
            let i = 0;
            rows.slice().reverse().forEach(z => [-4.6, -3.4, -2.2, 2.2, 3.4, 4.6].forEach(x => {
                if (i >= names.length || i >= 26) return;
                const n = names[i++], look = Peds.lookFor('wedding ' + n);
                if (/Albert|Benny|father|uncle|cousin|brother/.test(n)) look.woman = false; else if (/Maya|Rita|mother|sister|aunt/.test(n)) look.woman = true;
                const m = K.stander(room, x, z, Math.PI, look, true); m.userData.baseY = m.position.y; crowd.push(m);
            }));
        });
    }
    // The wedding is held where you stand: you get out of the car and the hall is round you.
    M.wed = function () {
        if (!state || state.stage !== 'engaged') return;
        if (!(state.licence && state.officiant && state.hall && state.guests.length)) { UI.toast('Finish the list first.', 3000); return; }
        if (Places.inside || Walk.room || Walk.passenger || Walk.ride || Walk.cuffed) { UI.toast('Step outside first.', 3000); return; }
        if (!Walk.active) {
            if (Math.abs(Car.mph) > 3) { UI.toast('Stop the car first.', 3000); return; }
            Walk.toggle(); if (!Walk.active) { UI.toast('Not right now.', 3000); return; }
        }
        UI.closeModals();
        const at = Walk.pos.clone();
        const place = { kind: 'wedding', name: 'THE WEDDING HALL', p: at.clone(), centre: at.clone(), yaw: 0 };
        const room = weddingRoom(place);
        Places.go(place, room);
        UI.toast(room.hint, 8000);
    };

    // ---------- together ----------
    // Once she is your girlfriend she stays with you (the owner asked): she walks beside you on
    // foot, sits in the seat beside you in the car (seen in the view from inside), and is at home
    // on the sofa in any house you own.
    const together = () => !!state && state.stage !== 'met';
    // She can be sent home with the kids (the owner asked: to walk around by himself, with the
    // dog or without): `state.home` is that, and `state.dogHome` the dog gone home too. Then
    // nobody walks beside you or sits in the car until she is told to come back; at home they
    // are all there as always. `withMe()` is "she is your girlfriend and she is here".
    const withMe = () => together() && !state.home;
    M.sendHome = function (home, dogToo) {
        if (!state || !together()) return '';
        const N = state.name, kids = allKids().length, dog = state.dog;
        if (!home) {
            const was = state.home || state.dogHome; state.home = false; state.dogHome = false; state.stay = false; store();
            return was ? 'Here we are! ' + (kids ? 'The kids missed you. ' : '') + 'Right beside you again.' : 'Coming! Right beside you.';
        }
        state.home = true; state.dogHome = !!(dog && dogToo); store();
        dropPal(); dropBrood();
        return 'Okay, ' + (kids ? 'I will take the kids home' : 'I will go home') + (dog ? (dogToo ? ' and ' + dog.name + ' comes with me' : '. ' + dog.name + ' stays with you') : '') + '. Have a nice walk. Say "come back" when you want us.';
    };
    function dropPal() { if (pal) { game.scene.remove(pal); Peds.dispose(pal); pal = null; } }
    function keepPal(dt) {
        if (!withMe()) { dropPal(); return; }
        const W = window.Walk;
        const out = W && W.active && !W.room && !Places.inside && !W.passenger && !W.ride && !W.cuffed && !(window.Pilot && Pilot.on) && !(window.Airport && Airport.flight);
        if (!out) { if (pal) pal.visible = false; return; }
        // her place: at your side, half a step behind
        const tx = W.pos.x + Math.cos(W.yaw) * 0.9 - Math.sin(W.yaw) * 0.5, tz = W.pos.z - Math.sin(W.yaw) * 0.9 - Math.cos(W.yaw) * 0.5;
        if (!pal) { pal = makeHer(false); pal.visible = false; game.scene.add(pal); }
        const p = pal.position, dx = tx - p.x, dz = tz - p.z, left = Math.hypot(dx, dz);
        if (state.stay && pal.visible && left < 200) { Peds.animate(pal, dt, false); return; }   // (told to wait here; walk far off and she comes after all)
        if (!pal.visible || left > 25) { pal.visible = true; p.set(tx, W.pos.y, tz); pal.rotation.y = W.yaw; Peds.animate(pal, dt, false); return; }
        p.y += (W.pos.y - p.y) * Math.min(1, dt * 8);
        if (left > 0.3) {
            const speed = left > 3 ? 6 : Math.min(2.4, left * 2.5), go = Math.min(left, speed * dt);
            p.x += dx / left * go; p.z += dz / left * go; pal.rotation.y = Math.atan2(dx, dz);
            Peds.animate(pal, dt, true, speed > 3);
        } else { pal.rotation.y += (W.yaw - pal.rotation.y) * Math.min(1, dt * 4); Peds.animate(pal, dt, false); }
    }
    // A kiss whenever you want (the owner asked, and to see it): the KISS button on the LOVE
    // panel. Out of doors on foot, where she is beside you and you are seen from outside: the two
    // of you turn to each other, she goes up on her toes, you bend down, and the camera comes
    // round to the side for five seconds. From the car you get out first.
    let smooch = null;
    const SMOOCH = 5;
    M.kiss = function () { closeUp('kiss'); };
    // A dance out of doors (the owner asked for more to do together): the same scene, but the two
    // hold each other and turn round and round for nine seconds.
    M.dance = function () { closeUp('dance'); };
    function closeUp(kind) {
        if (!together() || smooch) return;
        if (state.home) { UI.toast(state.name + ' is at home. Ask her to come back first.', 3500); return; }
        const W = window.Walk;
        if (Places.inside || W.room) { UI.toast('Step outside first.', 3000); return; }
        if (W.passenger || W.ride || W.cuffed || (window.Pilot && Pilot.on) || (window.Airport && Airport.flight)) { UI.toast('Not right now.', 2500); return; }
        if (!W.active) {
            if (Math.abs(Car.mph) > 3) { UI.toast('Stop the car first.', 3000); return; }
            W.toggle(); if (!W.active) { UI.toast('Not right now.', 2500); return; }
        }
        UI.closeModals();
        keepPal(0.016);                                                      // (she is beside you, even straight out of the car)
        if (!pal || !W.avatar) return;
        // (straight out of the car she stood inside it at your side, and the car filled the picture)
        const cp = Car.body.position, far = (dx, dz) => Math.hypot(W.pos.x + dx - cp.x, W.pos.z + dz - cp.z);
        const rx = Math.cos(W.yaw), rz = -Math.sin(W.yaw);
        smooch = { t: 0, x: W.pos.x, z: W.pos.z, yaw: W.yaw, cam: far(rx * 3, rz * 3) >= far(-rx * 3, -rz * 3) ? 1 : -1, dance: kind === 'dance', len: kind === 'dance' ? 9 : SMOOCH };   // (she steps in front of you, the way you face, which is clear; the camera goes to the side away from the car)
        pal.rotation.order = 'YXZ'; W.avatar.rotation.order = 'YXZ';
        UI.toast(kind === 'dance' ? 'You dance with ' + state.name + '.' : 'You kiss ' + state.name + '.', 3500);
    }
    const armsUp = (g, by) => (g.userData.arms || []).forEach(a => { a.rotation.x = by; });
    function danceScene(dt) {
        const W = window.Walk, k = smooch, me = W.avatar, y = W.pos.y;
        k.t += dt;
        W.pos.x = k.x; W.pos.z = k.z; W.yaw = k.yaw;
        const near = Math.min(1, k.t / 0.8) * Math.min(1, Math.max(0, k.len - k.t) / 0.6);
        // the middle of the dance is a step in front of you; the two go round it, facing each other
        const cx = k.x + Math.sin(k.yaw) * 0.4, cz = k.z + Math.cos(k.yaw) * 0.4, a = k.yaw + k.t * 1.5 * near, half = 0.72 - 0.34 * near;
        const dx = Math.sin(a), dz = Math.cos(a), hop = Math.abs(Math.sin(k.t * 5)) * 0.07 * near, sway = Math.sin(k.t * 5) * 0.07 * near;
        me.position.set(cx - dx * half, y + hop, cz - dz * half); me.rotation.set(0, a, sway);
        pal.position.set(cx + dx * half, y + hop, cz + dz * half); pal.rotation.set(0, a + Math.PI, sway);
        Peds.animate(pal, dt, false);
        armsUp(me, -1.25 * near); armsUp(pal, -1.25 * near);                  // (arms out to each other)
        const back = 4.2, cam = game.camera;
        cam.position.set(cx + Math.cos(k.yaw) * back * k.cam, y + 2.3, cz - Math.sin(k.yaw) * back * k.cam);
        cam.lookAt(cx, y + 1.2, cz);
        if (k.t >= k.len) {
            smooch = null; me.rotation.z = 0; pal.rotation.z = 0; armsUp(me, 0); armsUp(pal, 0);
            says(fresh(['You are a good dancer!', 'I am dizzy! Again?', 'You only stepped on my foot twice.', 'That was fun. One more song?']) + (gladAgain('dance') ? '  ' + hearts() : ''), 4000);
        }
    }
    function kissScene(dt) {
        const W = window.Walk, k = smooch, me = W.avatar;
        if (!W.active || W.room || !pal || !me) { smooch = null; if (pal) { pal.rotation.x = 0; pal.rotation.z = 0; armsUp(pal, 0); } if (me) { me.rotation.x = 0; me.rotation.z = 0; armsUp(me, 0); } return; }
        if (k.dance) { danceScene(dt); return; }
        k.t += dt;
        W.pos.x = k.x; W.pos.z = k.z; W.yaw = k.yaw;                          // (you stand still for it)
        const close = Math.min(1, k.t / 1.3) * Math.min(1, Math.max(0, SMOOCH - k.t) / 0.7);
        const rx = Math.sin(k.yaw), rz = Math.cos(k.yaw), gap = 0.95 - 0.37 * close, y = W.pos.y;      // (the line from you to her: straight ahead of you)
        me.position.set(k.x, y, k.z); me.rotation.set(0.17 * close, Math.atan2(rx, rz), 0);
        pal.position.set(k.x + rx * gap, y + 0.05 * close, k.z + rz * gap); pal.rotation.set(0.1 * close, Math.atan2(-rx, -rz), 0);
        Peds.animate(pal, dt, false);
        // the camera: round to the side of the two, drifting a little nearer
        const mx = k.x + rx * gap / 2, mz = k.z + rz * gap / 2, back = 3.4 - 0.8 * Math.min(1, k.t / SMOOCH), cam = game.camera;
        cam.position.set(mx + Math.cos(k.yaw) * back * k.cam, y + 2.1, mz - Math.sin(k.yaw) * back * k.cam);   // (a little above them: from a freeway's shoulder a wall stood across the lower half of the picture)
        cam.lookAt(mx, y + 1.4, mz);
        if (k.t >= SMOOCH) { smooch = null; me.rotation.x = 0; pal.rotation.x = 0; says(['I love you.', 'Aww. Again?', 'You always make me smile.'][Math.floor(Math.random() * 3)], 3500); }
    }
    // in the car: in the seat beside the driver's (not in an Uber, nor behind a hired driver)
    function keepSeat() {
        const cab = Car.interior; if (!cab) return;
        const want = withMe() && !Car.chauffeur && !(Car.data && Car.data.isUber);
        const her = cab.userData.her;
        if (her && !want) { cab.remove(her); Peds.dispose(her); cab.userData.her = null; }
        if (her || !want) return;
        const m = makeHer(false);
        m.position.set(-0.42, -0.73, -0.16); Peds.sit(m);
        m.renderOrder = 999; m.traverse(o => { if (o.isMesh) o.renderOrder = 1004; else o.renderOrder = 999; });   // (drawn with the cabin: see car.js on the cockpit's draw order)
        cab.add(m); cab.userData.her = m;
    }
    // ...and the kids on the back seat, up to three of them (the owner asked for a look round the
    // car, Dec 31 2026: LOOK: BACK SEAT in car.js). Made again when who is with you changes.
    function keepBackSeat() {
        const cab = Car.interior; if (!cab) return;
        const kids = withMe() && !Car.chauffeur && !(Car.data && Car.data.isUber) ? kidsHere().slice(0, 3) : [];
        const sign = kids.map(k => k.name).join('|') + '/' + (state && state.kidOutfit || 0);
        if (cab.userData.kidSign === sign) return;
        (cab.userData.kids || []).forEach(freeKid);
        cab.userData.kidSign = sign;
        cab.userData.kids = kids.map((k, i) => {
            const g = makeKid(k, i);
            g.position.set([0, -0.55, 0.55][i], -0.43, -1.24); Peds.sit(g.userData.p);
            g.traverse(o => { if (o.isMesh) o.renderOrder = 1004; else o.renderOrder = 999; });
            cab.add(g); return g;
        });
    }
    // at home: on the sofa in front of the TV, and E beside her has a word
    const HOME_TALK = ['Welcome home! I missed you.', 'Shall we go out tonight? Pick a date on the LOVE button.', 'I love our house.', 'Come and watch this with me.', 'Did you drive safely today?'];
    function keepHome(dt) {
        const room = Places.inside && Places.inside.room;
        if (!room || !room.mine || !together()) return;
        if (!room.her) {
            const m = makeHer(room.herSpot && room.herSpot.swim ? 'swim' : false);
            if (room.herSpot && room.herSpot.swim) {
                // ...and a swim ring round her, floating on the water
                const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 8, 20), new THREE.MeshLambertMaterial({ color: lin(0xffd21e) }));
                ring.rotation.x = Math.PI / 2; ring.position.y = 1.24; m.add(ring);
            }
            // on the sofa, or where the room says she stands (the bathroom: at the sink)
            const at = room.herSpot, lines = at ? at.lines.map(t => t.replace(/"/g, '')) : HOME_TALK;
            m.scale.set(1 / room.wider, 1, 1 / room.wider);
            if (at) { m.position.set(at.x, 0.1, at.z); m.rotation.y = at.yaw; }
            else { m.position.set(-2.3, -0.3, 2.2); m.rotation.y = Math.PI; Peds.sit(m); }
            room.group.add(m); room.her = m;
            let k = 0;
            const tx = at ? at.x : -2.3, tz = at ? at.z - 0.2 : 1.2;          // (in the pool the room's tick floats her)
            room.actions.push({ x: tx, z: tz, reach: at ? (at.reach || 0.75) : 1.2, at: room.group.localToWorld(new THREE.Vector3(tx, 0.1, tz)), hers: true, label: 'TALK TO ' + state.name.toUpperCase(), run: () => says(lines[k++ % lines.length]) });
            if (at && at.change) { const cx = at.x, cz = at.z - 0.95; room.actions.push({ x: cx, z: cz, reach: 0.55, hers: true, at: room.group.localToWorld(new THREE.Vector3(cx, 0.1, cz)), label: 'ASK ' + state.name.toUpperCase() + ' TO CHANGE CLOTHES', run: () => change(room) }); }
        }
        Peds.animate(room.her, dt, false);
        if (!room.together) { room.together = true; doTogether(room); }
        if (room.race) keepRace(room, dt);
        dogAtHome(room, dt); babyAtHome(room); if (room.kids) room.kids.forEach(k => Peds.animate(k.userData.p, dt, false));
    }
    // More to do together (the owner asked, Dec 2026). In the living room: COOK DINNER WITH HER
    // at the kitchen counter (three presses, then a dinner in your bag and a heart) and WATCH A
    // MOVIE WITH HER by the TV (the screen is covered for a few seconds, a heart). In the pool:
    // RACE HER to the far end, on foot through the water; she swims at a steady pace of her own.
    // A heart from each only once in a while (`gladAgain`), or hearts would cost nothing.
    const DISHES = ['pasta', 'pizza', 'curry', 'tacos', 'pancakes', 'noodle soup'], FILMS = ['a funny film about a dog', 'a space adventure', 'a scary film (she hid behind a cushion)', 'a film about racing cars', 'a love story'];
    let gladAt = {}, movie = null;
    function gladAgain(what) {
        const now = performance.now();
        if (gladAt[what] && now - gladAt[what] < 120000) return false;
        gladAt[what] = now; state.hearts = Math.min(MAX_HEARTS, state.hearts + 1); store();
        return true;
    }
    function doTogether(room) {
        const add = (x, z, reach, a) => room.actions.push(Object.assign(a, { x, z, reach, hers: true, at: room.group.localToWorld(new THREE.Vector3(x, 0.1, z)) }));   // (onto `a`, so its label stays a getter)
        const N = state.name.toUpperCase();
        if (room.pool) {
            add(-2.9, -1.9, 0.9, { get label() { return room.race ? '' : 'RACE ' + N + ' TO THE OTHER END'; }, run: () => {
                if (room.race) return;
                room.race = { x: -2.9, t: 0 };
                room.her.position.x = -2.9; room.her.position.z = -0.8; room.her.rotation.y = Math.PI / 2;
                says('Ready, steady, GO!', 2000);
            } });
            return;
        }
        if (room.herSpot) return;                                   // (the bathroom has its own)
        let step = 0, dish = '';
        const COOK = ['COOK DINNER WITH ' + N, 'CHOP THE VEGETABLES', 'STIR THE POT', 'PUT IT ON THE PLATES'];
        add(0.6, -1.9, 0.9, { get label() { return COOK[step]; }, run: () => {
            if (step === 0) { dish = DISHES[Math.floor(Math.random() * DISHES.length)]; says('Let us make ' + dish + '! You chop, I will stir.', 3000); step = 1; }
            else if (step === 1) { says('Nice chopping. Mind your fingers!', 2500); step = 2; }
            else if (step === 2) { says('Mmm, it smells so good.', 2500); step = 3; }
            else { step = 0; if (window.Shop) Shop.add('Home-made ' + dish, true); says('Dinner is ready! We make a good team.' + (gladAgain('cook') ? '  ' + hearts() : ''), 4000); UI.toast('Home-made ' + dish + ' is in your bag (SHOP).', 3000); }
        } });
        add(-1.4, 0.6, 0.8, { get label() { return movie ? '' : 'WATCH A MOVIE WITH ' + N; }, run: () => {
            if (movie) return;
            if (!screen) { screen = document.createElement('div'); screen.style.cssText = 'position:fixed;inset:0;z-index:40;background:#ff8fbf;color:#fff;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:800;letter-spacing:0.06em;opacity:0;pointer-events:none;transition:opacity 0.5s'; document.body.appendChild(screen); }
            const film = FILMS[Math.floor(Math.random() * FILMS.length)];
            movie = film; screen.style.background = '#101522'; screen.textContent = 'You watch ' + film + ' together...'; screen.style.opacity = '0.96';
            setTimeout(() => { screen.style.opacity = '0'; movie = null; says('That was great! I love movie nights with you.' + (gladAgain('movie') ? '  ' + hearts() : ''), 4000); setTimeout(() => { screen.style.background = '#ff8fbf'; }, 600); }, 5000);
        } });
    }
    // the race in the pool: she swims from one end to the other at 1.5 m a second; be at the far end first
    function keepRace(room, dt) {
        const r = room.race, l = room.group.worldToLocal(Walk.pos.clone());
        r.t += dt; r.x += 1.5 * dt; room.her.position.x = Math.min(2.9, r.x);
        const me = l.x > 2.7 && l.z > -2.5 && l.z < 1.5, she = r.x >= 2.9;
        if (!me && !she && r.t < 30) return;
        room.race = null;
        if (me && !she) says('You win! You are so fast.' + (gladAgain('race') ? '  ' + hearts() : ''), 4000);
        else says(she ? 'I win! Again?' : 'Too slow!', 3500);
    }

    M.homeName = () => (state && together()) ? state.name : null;

    // ---------- a dog ----------
    // A dog of your own, the two of you (the owner asked for more to do together; she had been
    // asking for one): ADOPT A DOG on the LOVE panel, kept as `state.dog` { name, coat }. He lives
    // in the living room of any house of yours (PLAY WITH him: a pat, then a ball to fetch) and
    // trots behind you when you walk out of doors. He is a few boxes; legs and tail move.
    const DOG_COST = 50, DOG_NAMES = ['Biscuit', 'Mochi', 'Pepper', 'Turbo', 'Waffles', 'Scout'], COATS = [0xb9814a, 0xe8d9b8, 0x3a3230, 0xf2f2ee, 0x8a5a34];
    function makeDog() {
        const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: lin(state.dog.coat) }), dark = new THREE.MeshLambertMaterial({ color: lin(0x1c1a1a) });
        const part = (w, h, d, x, y, z, m, to) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || mat); b.position.set(x, y, z); (to || g).add(b); return b; };
        part(0.26, 0.24, 0.62, 0, 0.42, 0);                                   // body
        part(0.24, 0.22, 0.26, 0, 0.6, 0.38);                                 // head
        part(0.14, 0.11, 0.14, 0, 0.55, 0.55); part(0.06, 0.05, 0.04, 0, 0.6, 0.63, dark);   // muzzle, nose
        part(0.04, 0.04, 0.02, -0.07, 0.65, 0.515, dark); part(0.04, 0.04, 0.02, 0.07, 0.65, 0.515, dark);   // eyes
        part(0.07, 0.14, 0.05, -0.11, 0.7, 0.33, dark); part(0.07, 0.14, 0.05, 0.11, 0.7, 0.33, dark);       // ears
        g.userData.legs = [[-0.09, 0.22], [0.09, 0.22], [-0.09, -0.22], [0.09, -0.22]].map(([x, z]) => {
            const hip = new THREE.Group(); hip.position.set(x, 0.32, z); g.add(hip);
            part(0.08, 0.32, 0.08, 0, -0.16, 0, mat, hip); return hip;
        });
        const tail = new THREE.Group(); tail.position.set(0, 0.5, -0.3); g.add(tail); part(0.05, 0.05, 0.24, 0, 0.06, -0.1, mat, tail);
        tail.rotation.x = -0.7; g.userData.tail = tail; g.userData.keep = true; g.userData.t = 0;
        return g;
    }
    function moveDog(g, dt, running) {
        const u = g.userData; u.t += dt * (running ? 14 : 0);
        u.legs.forEach((l, k) => { l.rotation.x = running ? Math.sin(u.t + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.7 : l.rotation.x * 0.8; });
        u.wag = (u.wag || 0) + dt * 11; u.tail.rotation.y = Math.sin(u.wag) * 0.6;
    }
    function freeDog(g) { g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); if (g.parent) g.parent.remove(g); }
    M.adoptDog = function () {
        if (!state || !together() || state.dog) return;
        if (Game.state.coins < DOG_COST) { UI.toast('Not enough coins.', 2500); return; }
        Game.addCoins(-DOG_COST);
        state.dog = { name: DOG_NAMES[Math.floor(Math.random() * DOG_NAMES.length)], coat: COATS[Math.floor(Math.random() * COATS.length)] };
        state.hearts = Math.min(MAX_HEARTS, state.hearts + 1); store();
        tell('Let us get a dog.', 'A DOG! Oh, look at him! Let us call him ' + state.dog.name + '. He can live at home and come on walks.  ' + hearts());
    };
    // out of doors he trots a little way behind you, on the other side from her
    let hound = null;
    function keepDog(dt) {
        const W = window.Walk;
        const out = state && state.dog && !state.dogHome && together() && W && W.active && !W.room && !Places.inside && !W.passenger && !W.ride && !W.cuffed && !smooch && !(window.Pilot && Pilot.on) && !(window.Airport && Airport.flight);
        if (!out) { if (hound) { freeDog(hound); hound = null; } return; }
        const tx = W.pos.x - Math.cos(W.yaw) * 0.8 - Math.sin(W.yaw) * 1.3, tz = W.pos.z + Math.sin(W.yaw) * 0.8 - Math.cos(W.yaw) * 1.3;
        if (!hound) { hound = makeDog(); hound.position.set(tx, W.pos.y, tz); game.scene.add(hound); }
        const p = hound.position, dx = tx - p.x, dz = tz - p.z, left = Math.hypot(dx, dz);
        if (left > 25) p.set(tx, W.pos.y, tz);
        p.y += (W.pos.y - p.y) * Math.min(1, dt * 8);
        const run = left > 0.5;
        if (run) { const go = Math.min(left, (left > 3 ? 7 : 3) * dt); p.x += dx / left * go; p.z += dz / left * go; hound.rotation.y = Math.atan2(dx, dz); }
        moveDog(hound, dt, run);
    }
    // at home: by the middle of the living room; E beside him pats him, then throws his ball
    const DOG_AT = { x: -0.6, z: -1.0 }, BALL_TO = 1.3;
    function dogAtHome(room, dt) {
        if (!state.dog || room.pool || room.herSpot || room.noDog) return;
        if (!room.dog) {
            const d = makeDog(); d.scale.set(1 / room.wider, 1, 1 / room.wider); d.position.set(DOG_AT.x, 0.1, DOG_AT.z); d.rotation.y = 0.5;
            room.group.add(d); room.dog = d;
            const D = state.dog.name, N = D.toUpperCase();
            let turn = 0;
            room.actions.push({ x: DOG_AT.x, z: DOG_AT.z, reach: 0.85, hers: true, at: room.group.localToWorld(new THREE.Vector3(DOG_AT.x, 0.1, DOG_AT.z)),
                get label() { return room.fetch ? '' : turn % 2 ? 'THROW THE BALL FOR ' + N : 'PAT ' + N; },
                run: () => {
                    if (room.fetch) return;
                    if (turn++ % 2 === 0) { UI.toast(fresh([D + ' wags his tail like mad.', D + ' rolls over for a tummy rub.', D + ' licks your hand.', 'Woof! ' + D + ' fetches his ball and drops it at your feet.']), 2800); return; }
                    room.fetch = { t: 0 }; UI.toast('You throw the ball. ' + D + ' is after it!', 2500);
                } });
        }
        const d = room.dog, f = room.fetch;
        if (f) {
            // out to the ball and back again, 2 m a second each way
            f.t += dt; const far = BALL_TO - DOG_AT.z, there = f.t * 2.4, z = there < far ? DOG_AT.z + there : Math.max(DOG_AT.z, BALL_TO - (there - far));
            d.position.z = z; d.rotation.y = there < far ? 0 : Math.PI;
            if (there >= far * 2) { room.fetch = null; d.rotation.y = 0.5; says(fresh(['Good boy, ' + state.dog.name + '!', 'He brought it back! Clever dog.', 'He never gets tired of that.']) + (gladAgain('dog') ? '  ' + hearts() : ''), 3500); }
        }
        moveDog(d, dt, !!f);
    }

    // ---------- a baby ----------
    // A baby of your own (the owner asked, Dec 2026: look up how children are born, and have one
    // with your girlfriend or wife). What the game shows is what a family really does: a baby
    // grows inside the mother for about nine months, she sees a doctor for check-ups on the way
    // (at the one about half way an ultrasound shows whether it is a boy or a girl), the room is
    // made ready, the baby is born in a hospital with a doctor and nurses helping, and the
    // hospital sends in the birth certificate once the parents have picked a name. How a baby is
    // started is not in the game: it is a game for children, and that is for a grown-up to tell.
    // `state.baby` = { stage: 'expecting' | 'born', t: seconds of play so far, visits, crib, boy,
    // name }. A month is a minute of play. Born, the baby is in a crib in the living room.
    const MONTH = 60, MONTHS = 9, VISIT = 20, CRIB = 80, VISIT_AT = [1, 5];
    const BABY_NAMES = { true: ['Leo', 'Max', 'Arjun', 'Noah', 'Kai', 'Theo'], false: ['Mia', 'Zoe', 'Anya', 'Lily', 'Ruby', 'Ella'] };
    const month = () => Math.min(MONTHS, Math.floor(state.baby.t / MONTH) + 1);
    function cover(text, color, ms, done) {
        if (!screen) { screen = document.createElement('div'); screen.style.cssText = 'position:fixed;inset:0;z-index:40;background:#ff8fbf;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 8vw;font-size:2rem;font-weight:800;letter-spacing:0.06em;opacity:0;pointer-events:none;transition:opacity 0.5s'; document.body.appendChild(screen); }
        screen.style.background = color; screen.textContent = text; screen.style.opacity = '0.97';
        setTimeout(() => { screen.style.opacity = '0'; setTimeout(() => { screen.style.background = '#ff8fbf'; }, 600); done(); }, ms);
    }
    M.baby = function (what, there) {
        if (!state || !together()) return;
        if ((what === 'visit' || what === 'born') && !there) { wayToHospital(); return; }
        const b = state.baby, N = state.name;
        if (what === 'more' && b && b.stage === 'kid' && allKids().length < MAX_KIDS) {
            state.kids = (state.kids || []).concat([b]);
            state.baby = { stage: 'expecting', t: 0, visits: 0, crib: true, boy: Math.random() < 0.5, name: '' }; store();
            tell('Shall we have another baby?', 'Another one! Yes! ' + b.name + ' will be a big ' + (b.boy ? 'brother' : 'sister') + '. We still have the crib.');
        } else if (what === 'start' && !b) {
            state.baby = { stage: 'expecting', t: 0, visits: 0, crib: false, boy: Math.random() < 0.5, name: '' }; store();
            tell('Shall we have a baby?', 'Yes! Oh, yes. A little one of our own. It takes nine months, you know. We have a lot to get ready!');
        } else if (what === 'visit' && b && b.stage === 'expecting' && b.visits < 2 && month() >= VISIT_AT[b.visits]) {
            if (Game.state.coins < VISIT) { UI.toast('Not enough coins.', 2500); return; }
            Game.addCoins(-VISIT); b.visits++; store();
            if (b.visits === 1) tell('How did the check-up go?', 'The doctor says the baby is healthy and growing well. I have to eat well and rest.');
            else tell('What did the ultrasound show?', 'We saw the baby on the screen, waving a tiny hand! And it is a ' + (b.boy ? 'BOY' : 'GIRL') + '!');
        } else if (what === 'crib' && b && !b.crib) {
            if (Game.state.coins < CRIB) { UI.toast('Not enough coins.', 2500); return; }
            Game.addCoins(-CRIB); b.crib = true; store();
            tell('I bought a crib.', 'It is so small! Put it in the living room, where we can see it.');
        } else if (what === 'born' && due()) {
            Places.go(there, ward(there));
            UI.toast('In the delivery room. Go to the bed and help ' + N + '.', 5000);
        } else if (what === 'name' && b && b.stage === 'born' && !b.name) {
            const box = document.getElementById('love-babyname');
            const typed = box ? box.value.replace(/[^A-Za-z .'-]/g, '').trim().slice(0, 14) : '';
            b.name = typed || BABY_NAMES[b.boy][Math.floor(Math.random() * 6)]; store();
            tell('Let us call ' + (b.boy ? 'him ' : 'her ') + b.name + '.', b.name + '. It is perfect. The hospital will put it on the birth certificate. Welcome home, ' + b.name + '!');
        }
    };
    // The baby grows up (the owner asked): five minutes of play after the naming, the baby is a
    // kid (`stage` 'kid') who walks with the two of you out of doors, waits in the living room at
    // home, and talks from the back seat on a drive.
    const GROW = 300, KID_SAYS = ['Are we there yet?', 'Faster, Dad! Faster!', 'I saw a police car!', 'Can we get ice cream?', 'I am hungry.', 'Look, a train!', 'Can I drive when I am big?'];
    // Up to five children (the owner asked for two, or five): once the youngest is a kid the
    // panel has HAVE ANOTHER BABY, which moves that kid into `state.kids` and starts again with
    // `state.baby` (the crib is kept). `allKids()` is every child who walks: they all come along
    // out of doors, stand together at home, and take turns talking from the back seat.
    const MAX_KIDS = 5, KID_SHIRTS = [0x2f7fe0, 0xffc21e, 0xe0453a, 0x3fae5a, 0xb455d6];
    const allKids = () => !state ? [] : (state.kids || []).concat(state.baby && state.baby.stage === 'kid' ? [state.baby] : []);
    function makeKid(b, i) {
        const g = new THREE.Group();
        const m = Peds.person(Object.assign(Peds.lookFor(b.name || 'kid'), { woman: !b.boy, shirt: lin(kidOutfit().shirt != null ? kidOutfit().shirt : KID_SHIRTS[(i || 0) % 5]), pants: lin(kidOutfit().pants != null ? kidOutfit().pants : b.boy ? 0x2a3550 : 0x7a3fb0) }));
        m.scale.multiplyScalar(0.62); g.add(m); g.userData.p = m; g.userData.keep = true;
        return g;
    }
    function freeKid(g) { if (g.parent) g.parent.remove(g); Peds.dispose(g.userData.p); }
    let brood = [], kidSaid = 40;
    function dropBrood() { brood.forEach(freeKid); brood = []; }
    function keepKid(dt) {
        const kids = withMe() ? kidsHere() : [], W = window.Walk;
        if (!kids.length) { dropBrood(); return; }
        // in the car: a word from the back seat now and then
        if (W && !W.active && !Places.inside && Math.abs(Car.mph) > 20 && (kidSaid -= dt) < 0) { kidSaid = (70 + Math.random() * 60) / Math.sqrt(kids.length); UI.toast(kids[Math.floor(Math.random() * kids.length)].name + ', from the back seat: "' + fresh(KID_SAYS) + '"', 3500); }
        const out = W && W.active && !W.room && !Places.inside && !W.passenger && !W.ride && !W.cuffed && !smooch && !(window.Pilot && Pilot.on) && !(window.Airport && Airport.flight);
        if (!out || brood.length !== kids.length) dropBrood();
        if (!out) return;
        kids.forEach((b, i) => {
            // a row behind the two of you, a step apart
            const side = 1.7 - i * 0.85, back = 0.9 + (i % 2) * 0.5;
            const tx = W.pos.x + Math.cos(W.yaw) * side - Math.sin(W.yaw) * back, tz = W.pos.z - Math.sin(W.yaw) * side - Math.cos(W.yaw) * back;
            if (!brood[i]) { brood[i] = makeKid(b, i); brood[i].position.set(tx, W.pos.y, tz); game.scene.add(brood[i]); }
            const child = brood[i], p = child.position, dx = tx - p.x, dz = tz - p.z, left = Math.hypot(dx, dz);
            if (left > 25) p.set(tx, W.pos.y, tz);
            p.y += (W.pos.y - p.y) * Math.min(1, dt * 8);
            const run = left > 0.4;
            if (run) { const sp = left > 3 ? 6 : 2.6, go = Math.min(left, sp * dt); p.x += dx / left * go; p.z += dz / left * go; child.rotation.y = Math.atan2(dx, dz); }
            Peds.animate(child.userData.p, dt, run, left > 3);
        });
    }
    // ---------- the hospital ----------
    // A hospital in every city and town (the owner asked: build one, and you really have to
    // drive there). It is one of the town's own buildings, the shop door nearest the middle of
    // its shops, the same one every time: a white board with red crosses hangs over that door
    // while the town is built (`keepClinic`), and a red beam stands over it when you are wanted
    // there. The check-ups and the birth are done at that door, on foot (`Marry.prompt`): the
    // LOVE panel only sets it as the address. The birth is a ward built behind the door (`ward`).
    const due = () => { const b = state && state.baby; return !!(b && b.stage === 'expecting' && b.t >= MONTH * MONTHS && b.visits >= 2 && b.crib); };
    const visitDue = () => { const b = state && state.baby; return !!(b && b.stage === 'expecting' && b.visits < 2 && month() >= VISIT_AT[b.visits]); };
    function hospitalOf(c) {
        if (!c || !c.loaded || !c.places) return null;
        if (c.hospital && c.places.indexOf(c.hospital) >= 0) return c.hospital;
        const shops = c.places.filter(pl => pl.kind === 'shop' && !(window.Job && Job.owns(pl)));
        if (!shops.length) return null;
        let mx = 0, mz = 0; shops.forEach(pl => { mx += pl.p.x; mz += pl.p.z; }); mx /= shops.length; mz /= shops.length;
        shops.sort((a, b) => Math.hypot(a.p.x - mx, a.p.z - mz) - Math.hypot(b.p.x - mx, b.p.z - mz));
        return (c.hospital = shops[0]);
    }
    function wayToHospital() {
        const pl = hospitalOf(cityHere());
        if (!pl) { UI.toast('Drive into a city or a town first: every one has a hospital.', 4000); return; }
        if (window.SelfDrive) SelfDrive.setPin(pl.p.clone(), 'Hospital', true);
        UI.closeModals();
        says(due() ? 'The baby is coming! Drive me to the hospital! Park by the door and walk me in.' : 'The hospital is on the map now. Park by the door and we walk in.', 6000);
    }
    let clinic = null, crossMat = null;
    function dropClinic() { if (clinic) { game.scene.remove(clinic.board); clinic.board.geometry.dispose(); game.scene.remove(clinic.beam); clinic.beam.geometry.dispose(); clinic = null; } }
    function keepClinic() {
        const c = cityHere(), pl = hospitalOf(c);
        if (!pl) { dropClinic(); return; }
        if (!clinic || clinic.place !== pl) {
            dropClinic();
            if (!crossMat) crossMat = new THREE.MeshBasicMaterial({ map: Tex.textCanvas(640, 128, (k, w, h) => {
                k.fillStyle = '#ffffff'; k.fillRect(0, 0, w, h); k.fillStyle = '#d81e2c';
                [70, w - 70].forEach(x => { k.fillRect(x - 14, 24, 28, 80); k.fillRect(x - 40, 50, 80, 28); });
                k.font = '800 72px sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('HOSPITAL', w / 2, h / 2 + 4);
            }), side: THREE.DoubleSide });
            const ox = Math.sin(pl.yaw), oz = Math.cos(pl.yaw);                  // (out from the wall, the way the door faces)
            const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.4), crossMat);
            board.position.set(pl.p.x + ox * 0.55, pl.p.y + 3.75, pl.p.z + oz * 0.55);   // (over the shop's own name board)
            board.rotation.y = pl.yaw; game.scene.add(board);
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 34, 8), new THREE.MeshBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.55, depthWrite: false }));
            beam.position.set(pl.p.x + ox * 1.2, pl.p.y + 22, pl.p.z + oz * 1.2); game.scene.add(beam);
            clinic = { place: pl, board, beam };
        }
        clinic.beam.visible = together() && (due() || visitDue());
    }
    // The delivery room, seen and not behind a screen (the owner asked). It is shown the way a
    // family film shows it: she is in the bed under a blanket up to her waist, the doctor and a
    // nurse are beside her, and you help from the bedside, three presses (hold her hand, breathe
    // with her, one more push); then the nurse has wrapped the baby in a blanket and it is in her
    // arms. Nothing of her body is shown and nothing is to be: keep the blanket.
    function ward(place) {
        const K = Places.kit, b = state.baby;
        const room = K.startRoom(place, 8, 7, 3.1, 0xf2f6f8, 0xcfd8dc);
        room.love = true;
        room.solid(1.2, 0.55, 2.2, 0xffffff, 0, 0.28, -2.2); room.box(1.2, 0.9, 0.1, 0xb9c6cf, 0, 0.75, -3.3);   // the bed
        room.box(1.24, 0.62, 1.7, 0x8fc7f2, 0, 0.86, -1.6);                  // the blanket, up to her waist
        room.solid(0.5, 1.3, 0.4, 0xdfe6ea, 1.3, 0.65, -3.1); room.glow(0.4, 0.3, 0.05, 0x39e08a, 1.3, 1.15, -2.88);   // the monitor
        room.solid(0.9, 0.5, 0.5, 0xe9eef1, -2.9, 0.25, -3.0);               // a cot for the baby
        room.solid(1.6, 0.45, 0.6, 0x6f8fa8, 3.2, 0.23, 1.0);                // a bench for visitors
        let her = null, held = false, step = 0, wait = false, bundle = null;
        const HELP = ['HOLD ' + state.name.toUpperCase() + "'S HAND", 'BREATHE WITH HER: IN... AND OUT...', 'SAY "ONE MORE PUSH!"'];
        room.actions.push({ x: 1.1, z: -1.6, reach: 1.3,
            get label() { return wait || held ? '' : b.stage !== 'born' ? HELP[step] : 'HOLD YOUR BABY'; },
            run: () => {
                if (wait || held) return;
                if (b.stage !== 'born') {
                    if (step === 0) { says('It hurts! Do not let go of my hand.', 4000); UI.toast('Doctor: "You are doing very well. The baby is on the way."', 4000); step = 1; }
                    else if (step === 1) { says('In... and out... in... and out... Okay. Okay.', 4000); UI.toast('Nurse: "Good. Nice and slow. Nearly there."', 4000); step = 2; }
                    else {
                        wait = true; says('Aaaah!', 2500); UI.toast('Doctor: "Here comes the baby! One more!"', 3000);
                        setTimeout(() => {
                            wait = false; b.stage = 'born'; state.hearts = MAX_HEARTS; store();
                            if (bundle) bundle.visible = true;
                            if (window.SelfDrive && SelfDrive.pin && SelfDrive.pin.label === 'Hospital') SelfDrive.clearPin();
                            UI.toast('Waaah! It is a ' + (b.boy ? 'BOY' : 'GIRL') + '! The nurse wraps the baby in a blanket and lays ' + (b.boy ? 'him' : 'her') + ' in ' + state.name + "'s arms.", 6000);
                            says('Look. Our ' + (b.boy ? 'son' : 'daughter') + '. ' + (b.boy ? 'He' : 'She') + ' has your nose.', 6000);
                        }, 3000);
                    }
                    return;
                }
                held = true; says('Careful with ' + (b.boy ? 'his' : 'her') + ' head. There. ' + (b.boy ? 'He' : 'She') + ' is looking at you!', 5000);
                UI.toast('Pick a name on the LOVE button. The hospital puts it on the birth certificate.', 6000);
                room.hint = 'Name the baby on the LOVE button. E at the door to leave.';
            } });
        room.hint = b.stage === 'born' ? 'Go to the bed. E at the door to leave.' : 'Go to the bed and help her: the baby is coming.';
        room.tick = (dt) => { if (her) Peds.animate(her, dt, false); };
        return K.finishRoom(room, () => {
            her = makeHer(false); her.position.set(0, 0.25, -2.5); her.rotation.y = 0; Peds.sit(her); room.group.add(her);
            const rug = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.42), new THREE.MeshLambertMaterial({ color: lin(b.boy ? 0x8fc7f2 : 0xffb3d1) }));
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), new THREE.MeshLambertMaterial({ color: lin(0xf0c9a8) }));
            bundle = new THREE.Group(); rug.position.set(0, 1.32, -2.1); rug.rotation.y = Math.PI / 2; head.position.set(0.26, 1.34, -2.1); bundle.add(rug); bundle.add(head);
            bundle.visible = b.stage === 'born'; room.group.add(bundle);     // (the baby is there once born)
            K.stander(room, -1.3, -2.2, Math.PI / 2, Object.assign(Peds.lookFor('ward doctor'), { shirt: lin(0xffffff), pants: lin(0x2f6f9f) }), false);
            K.stander(room, 1.5, -1.9, -Math.PI / 2, Object.assign(Peds.lookFor('ward nurse'), { woman: true, shirt: lin(0x4fb3a5), pants: lin(0x4fb3a5) }), false);
        });
    }
    // Anybody can walk in at any time (the owner asked): the front hall, with a desk to ask at,
    // seats with people waiting, a doctor who will look you over for a few coins, and a window
    // onto the room where the new babies sleep.
    const SEE_DOCTOR = 10;
    function lobby(place) {
        const K = Places.kit;
        const room = K.startRoom(place, 12, 9, 3.2, 0xf2f6f8, 0xcfd8dc);
        room.solid(3.4, 1.05, 0.8, 0xffffff, -3.2, 0.53, -3.4); room.box(3.4, 0.06, 0.9, 0xd81e2c, -3.2, 1.08, -3.4);   // the front desk, a red line on it
        room.glow(2.6, 0.5, 0.05, 0xffffff, -3.2, 2.5, -4.42); room.glow(0.16, 0.44, 0.06, 0xd81e2c, -3.2, 2.5, -4.4); room.glow(0.44, 0.16, 0.06, 0xd81e2c, -3.2, 2.5, -4.4);   // a lit cross over it
        [-1.2, 0, 1.2].forEach(dz => { room.solid(0.6, 0.45, 0.6, 0x4f8fb5, -5.2, 0.23, 1.2 + dz); room.solid(0.6, 0.45, 0.6, 0x4f8fb5, 5.2, 0.23, 1.2 + dz); });   // seats along both walls
        room.solid(0.9, 0.4, 0.9, 0x8a6a48, 0, 0.2, 1.6); room.box(0.5, 0.04, 0.35, 0xff8fbf, 0, 0.42, 1.6);      // a low table with a magazine
        room.solid(1.6, 0.6, 0.7, 0xe9eef1, 3.4, 0.3, -3.6); room.box(1.6, 0.08, 0.7, 0x8fc7f2, 3.4, 0.64, -3.6);  // the doctor's couch
        room.glow(3.0, 1.2, 0.05, 0xbfe3ff, 0.9, 1.7, -4.42);               // the nursery window
        [0, 0.9, 1.8].forEach(dx => { room.box(0.5, 0.3, 0.3, 0xffffff, dx, 1.25, -4.3); room.box(0.3, 0.12, 0.2, dx === 0.9 ? 0xffb3d1 : 0x8fc7f2, dx, 1.42, -4.3); });   // three cots in it
        const DESK = ['Welcome to the hospital. Babies are born on the first floor.', 'Check-ups are 20 coins. The doctor is by the couch.', 'Please wash your hands. And no running!', 'Visiting time is all day. Are you here to see somebody?'];
        const DOC = ['Say aaah. Very good. You are as healthy as a horse!', 'Your heart is strong. Do you eat your vegetables?', 'All fine. Drive carefully out there!', 'Nothing broken. Wear your seat belt.'];
        let d = 0, k = 0;
        room.actions.push({ x: -3.2, z: -2.4, reach: 1.2, label: 'ASK AT THE FRONT DESK', run: () => UI.toast('Front desk: "' + DESK[d++ % DESK.length] + '"', 4000) });
        room.actions.push({ x: 3.4, z: -2.5, reach: 1.2, label: 'SEE THE DOCTOR · ' + SEE_DOCTOR + ' coins', run: () => {
            if (Game.state.coins < SEE_DOCTOR) { UI.toast('Not enough coins.', 2500); return; }
            Game.addCoins(-SEE_DOCTOR); UI.toast('Doctor: "' + DOC[k++ % DOC.length] + '"', 4000);
        } });
        room.actions.push({ x: 0.9, z: -3.6, reach: 1.0, label: 'LOOK AT THE NEW BABIES', run: () => UI.toast(fresh(['Three babies, fast asleep. One is sucking a thumb.', 'One of them yawns. So small!', 'A nurse tucks a blanket in and waves at you.']), 3500) });
        room.hint = 'The front desk is on the left, the doctor on the right. E at the door to leave.';
        return K.finishRoom(room, () => {
            K.stander(room, -3.2, -4.0, 0, Object.assign(Peds.lookFor('desk nurse'), { woman: true, shirt: lin(0x4fb3a5), pants: lin(0x4fb3a5) }), false);
            K.stander(room, 4.6, -3.0, -Math.PI / 2, Object.assign(Peds.lookFor('ward doctor'), { shirt: lin(0xffffff), pants: lin(0x2f6f9f) }), false);
            K.stander(room, -5.2, 0, Math.PI / 2, Peds.lookFor('waiting 1'), true); K.stander(room, 5.2, 2.4, -Math.PI / 2, Peds.lookFor('waiting 2'), true);
            if (state && together()) { const her = makeHer(false); her.position.set(-1.0, 0.1, 2.6); her.rotation.y = Math.PI; room.group.add(her); room.tick = (dt) => Peds.animate(her, dt, false); }
        });
    }
    // on foot at the hospital's door
    function hospitalPrompt(pos) {
        if (!clinic || flat(clinic.place.p, pos) > 4.5) return null;
        const walkIn = { label: 'GO INTO THE HOSPITAL', run: () => { Places.go(clinic.place, lobby(clinic.place)); UI.toast('Inside the hospital.', 3000); } };
        if (!state || !together()) return walkIn;
        const pl = clinic.place, b = state.baby, N = state.name.toUpperCase();
        if (due()) return { label: 'TAKE ' + N + ' INTO THE HOSPITAL', run: () => M.baby('born', pl) };
        if (visitDue()) return { label: (b.visits ? 'GO IN FOR THE ULTRASOUND · ' : 'GO IN FOR THE CHECK-UP · ') + VISIT + ' coins', run: () => {
            if (Game.state.coins < VISIT) { UI.toast('Not enough coins.', 2500); return; }
            cover('The doctor sees ' + state.name + '...', '#3f7fb5', 2600, () => { M.baby('visit', pl); if (window.SelfDrive && SelfDrive.pin && SelfDrive.pin.label === 'Hospital') SelfDrive.clearPin(); });
        } };
        return walkIn;
    }
    function keepBaby(dt) {
        const b = state && state.baby; if (!b || !together()) return;
        if (b.stage === 'born' && b.name) {
            const was = Math.floor((b.age || 0) / 30); b.age = (b.age || 0) + dt;
            if (b.age >= GROW) { b.stage = 'kid'; store(); says(b.name + ' is walking! And talking! When did ' + (b.boy ? 'he' : 'she') + ' get so big?', 6000); UI.toast(b.name + ' has grown up into a kid and comes along with you now.', 6000); }
            else if (Math.floor(b.age / 30) !== was) store();
        }
        if (b.stage !== 'expecting') return;
        const was = month(), full = b.t >= MONTH * MONTHS;
        b.t += dt;
        if (!full && b.t >= MONTH * MONTHS) { store(); says('It is time! The baby is coming. Press LOVE, then DRIVE TO THE HOSPITAL!', 7000); }
        else if (month() !== was) { store(); says(fresh(['Month ' + month() + '. The baby is growing.', 'I felt the baby kick! Month ' + month() + '.', 'Month ' + month() + ' already. I am hungry all the time.']), 4000); }
    }
    // at home: the crib beside the table, with the baby in it once born
    const CRIB_AT = { x: 1.9, z: 1.25 };
    function babyAtHome(room) {
        const b = state.baby || {}, kids = kidsHere();
        if (!(b.crib || allKids().length) || room.crib || room.pool || room.herSpot) return;
        room.crib = true;
        const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: lin(0xf3efe6) });
        const part = (w, h, d, x, y, z, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || wood); k.position.set(x, y, z); g.add(k); return k; };
        part(0.62, 0.08, 1.02, 0, 0.42, 0); part(0.62, 0.4, 0.05, 0, 0.66, 0.5); part(0.62, 0.4, 0.05, 0, 0.66, -0.5);
        for (let z = -0.45; z <= 0.46; z += 0.15) { part(0.04, 0.4, 0.04, -0.29, 0.66, z); part(0.04, 0.4, 0.04, 0.29, 0.66, z); }
        [[-0.28, -0.47], [0.28, -0.47], [-0.28, 0.47], [0.28, 0.47]].forEach(([x, z]) => part(0.06, 0.42, 0.06, x, 0.21, z));
        if (kids.length) {
            // (in the open middle of the room, between the table and the TV: by the bed they stood where you stand to REST, and the owner could not sleep)
            const SPOTS = [[-0.9, 0.3], [-0.3, 0.5], [-1.45, 0.5], [-0.6, 1.0], [-1.25, -0.15]];
            room.kids = kids.map((c, i) => { const k = makeKid(c, i); k.scale.set(1 / room.wider, 1, 1 / room.wider); k.position.set(SPOTS[i][0], 0.1, SPOTS[i][1]); k.rotation.y = 0.3 - i * 0.25; room.group.add(k); return k; });
            const DO = ['PLAY CATCH WITH', 'READ A STORY TO', 'HELP WITH HOMEWORK:', 'HUG'], kx = SPOTS[0][0], kz = SPOTS[0][1];
            let t = 0;
            const who = () => kids[Math.floor(t / 4) % kids.length];             // (four things with one, then the next one's turn)
            room.actions.push({ x: kx, z: kz, reach: 0.9, hers: true, at: room.group.localToWorld(new THREE.Vector3(kx, 0.1, kz)),
                get label() { return DO[t % 4] + ' ' + who().name.toUpperCase(); },
                run: () => {
                    const c = who(), n = c.name, he = c.boy ? 'He' : 'She';
                    UI.toast([n + ' catches it! "Again, again!"', 'You read the one about the racing car. ' + n + ' knows it by heart.', 'Seven times eight? ' + n + ' gets it right. Fifty-six!', n + ' hugs you back, very hard. "I love you, Dad."'][t % 4], 3200);
                    if (t++ % 4 === 3) says(fresh([he + ' is just like you.', kids.length > 1 ? 'We made good ones.' : 'We made a good one.', he + ' talks about you all day.']) + (gladAgain('kid') ? '  ' + hearts() : ''), 4000);
                } });
        }
        if (b.stage === 'born') {
            const rug = new THREE.MeshLambertMaterial({ color: lin(b.boy ? 0x8fc7f2 : 0xffb3d1) }), skin = new THREE.MeshLambertMaterial({ color: lin(0xf0c9a8) });
            part(0.3, 0.14, 0.5, 0, 0.53, -0.08, rug);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skin); head.position.set(0, 0.57, 0.27); g.add(head);
        }
        g.scale.set(1 / room.wider, 1, 1 / room.wider); g.position.set(CRIB_AT.x, 0.1, CRIB_AT.z); g.userData.keep = true; room.group.add(g);
        room.blocks.push({ x: CRIB_AT.x, z: CRIB_AT.z, hx: 0.3, hz: 0.5 });
        if (b.stage !== 'born') return;
        const ax = CRIB_AT.x - 0.75, DO = ['FEED', 'ROCK', 'PLAY PEEKABOO WITH', 'SING TO'];
        let k = 0;
        room.actions.push({ x: ax, z: CRIB_AT.z, reach: 0.7, hers: true, at: room.group.localToWorld(new THREE.Vector3(ax, 0.1, CRIB_AT.z)),
            get label() { return DO[k % 4] + ' ' + (b.name || 'THE BABY').toUpperCase(); },
            run: () => {
                const n = b.name || 'The baby', he = b.boy ? 'He' : 'She';
                UI.toast([n + ' drinks the whole bottle. Burp!', n + ' yawns and falls asleep.', 'Peekaboo! ' + n + ' giggles.', he + ' looks at you with big eyes and smiles.'][k % 4], 3000);
                if (k++ % 4 === 3) says(fresh(['You are such a good dad.', 'Look how ' + (b.boy ? 'he' : 'she') + ' smiles at you.', 'I think ' + (b.boy ? 'he' : 'she') + ' knows your voice.']) + (gladAgain('baby') ? '  ' + hearts() : ''), 4000);
            } });
    }

    // ---------- more for the kids: outfits, school, the playground, a family flight ----------
    // (the owner picked all four, Dec 30 2026)
    // Outfits: CHANGE THE KIDS' CLOTHES on the panel. A green screen covers the picture while
    // they change, as the pink one does for her, and all the kids come back in the next outfit.
    const KID_OUTFITS = [{ name: 'their own clothes' }, { name: 'pyjamas', shirt: 0x9fc4ea, pants: 0x9fc4ea }, { name: 'school uniforms', shirt: 0xf4f4f0, pants: 0x1f2f5a },
        { name: 'superhero costumes', shirt: 0xe01f1f, pants: 0x1f3fd0 }, { name: 'football kits', shirt: 0x1f9a3f, pants: 0xffffff }, { name: 'yellow raincoats', shirt: 0xffd21e, pants: 0x2a3550 },
        { name: 'party clothes', shirt: 0x7a2fb8, pants: 0x1a1a1f }, { name: 'astronaut suits', shirt: 0xf2f2f2, pants: 0xf2f2f2 }];
    const kidOutfit = () => KID_OUTFITS[((state && state.kidOutfit) || 0) % KID_OUTFITS.length];
    const kidsHere = () => (state && state.school) ? [] : allKids();        // (the kids who are with you: none while they are at school)
    const listOf = (ks) => ks.map(k => k.name).join(', ').replace(/, ([^,]*)$/, ' and $1');
    M.kidClothes = function () {
        if (!state || !kidsHere().length) return;
        UI.closeModals();
        cover('The kids are changing...', '#3fae5a', 2600, () => {
            state.kidOutfit = ((state.kidOutfit || 0) + 1) % KID_OUTFITS.length; store();
            dropBrood();
            // in a room they are made again where they stand
            const r = Places.inside && Places.inside.room, kids = kidsHere();
            if (r && r.kids) r.kids = r.kids.map((old, i) => {
                const k = makeKid(kids[i], i), par = old.parent;
                k.position.copy(old.position); k.rotation.copy(old.rotation); k.scale.copy(old.scale);
                freeKid(old); if (par) par.add(k);
                if (par && par !== r.group) Peds.sit(k.userData.p);      // (the one on the swing sits down again)
                return k;
            });
            UI.toast('Ta-da! The kids are in ' + kidOutfit().name + '.', 4000);
        });
    };
    // A school and a playground in every city and town: like the hospital they are two of the
    // town's own shop doors, the two nearest the hospital, with a board over the door while the
    // town is built. The panel only sets them as the address; things are done at the door, on foot.
    function townDoor(c, n) {
        const hosp = hospitalOf(c); if (!hosp) return null;
        const key = 'loveDoor' + n;
        if (c[key] && c.places.indexOf(c[key]) >= 0) return c[key];
        const shops = c.places.filter(pl => pl.kind === 'shop' && pl !== hosp && !(window.Job && Job.owns(pl)));
        shops.sort((a, b) => flat(a.p, hosp.p) - flat(b.p, hosp.p));
        return (c[key] = shops[n] || null);
    }
    const boards = {}, boardMats = {};
    function dropBoard(k) { const b = boards[k]; if (b) { game.scene.remove(b.board); b.board.geometry.dispose(); game.scene.remove(b.beam); b.beam.geometry.dispose(); delete boards[k]; } }
    function keepBoard(k, pl, text, back, ink, lit) {
        if (!pl) { dropBoard(k); return; }
        if (!boards[k] || boards[k].place !== pl) {
            dropBoard(k);
            if (!boardMats[k]) boardMats[k] = new THREE.MeshBasicMaterial({ map: Tex.textCanvas(640, 128, (c, w, h) => {
                c.fillStyle = back; c.fillRect(0, 0, w, h); c.fillStyle = ink;
                c.font = '800 72px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 4);
            }), side: THREE.DoubleSide });
            const ox = Math.sin(pl.yaw), oz = Math.cos(pl.yaw);
            const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.4), boardMats[k]);
            board.position.set(pl.p.x + ox * 0.55, pl.p.y + 3.75, pl.p.z + oz * 0.55); board.rotation.y = pl.yaw; game.scene.add(board);
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 34, 8), new THREE.MeshBasicMaterial({ color: 0xffd21e, transparent: true, opacity: 0.55, depthWrite: false }));
            beam.position.set(pl.p.x + ox * 1.2, pl.p.y + 22, pl.p.z + oz * 1.2); game.scene.add(beam);
            boards[k] = { place: pl, board, beam };
        }
        boards[k].beam.visible = lit;
    }
    // School: drop the kids at the door, and seven hours later on the game's clock (the owner asked; it was two minutes of play) school is out and you
    // pick them up (at any town's school). Meanwhile they are not with you. `state.school` =
    // { left: seconds until school is out }.
    // `left` is in minutes of the game's clock (`Sky.t` goes round once a day), so a rest in bed
    // that jumps to the morning counts, and a small step back of the clock counts for nothing.
    const SCHOOL_TIME = 7 * 60;
    const howLong = (min) => { const m = Math.max(1, Math.ceil(min)); return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min'; };
    let schoolClock = null;
    const LEARNT = ['painted a racing car', 'learnt the seven times table', 'grew a bean in a cup', 'read a whole book', 'built a volcano that really fizzed', 'scored two goals at break', 'learnt where the Golden Gate Bridge is'];
    function keepTown(dt) {
        const c = cityHere(), s = state && state.school;
        if (s && s.left > 0) {
            const now = window.Sky ? Sky.t : 0;
            let gone = schoolClock === null ? 0 : now - schoolClock; schoolClock = now;
            if (gone < 0) gone += 1;
            if (gone > 0.5) gone = 0;                                        // (the clock stepped back a little)
            const was = Math.floor(s.left / 20); s.left -= gone * 1440;
            if (s.left <= 0) { store(); UI.toast('School is out! Go and pick the kids up at a SCHOOL.', 6000); }
            else if (Math.floor(s.left / 20) !== was) store();
        }
        if (!s || s.left <= 0) schoolClock = null;
        keepBoard('school', townDoor(c, 0), 'SCHOOL', '#ffd21e', '#1f2f5a', !!(s && s.left <= 0));
        keepBoard('park', townDoor(c, 1), 'PLAYGROUND', '#3fae5a', '#ffffff', false);
    }
    M.town = function (n) {
        const pl = townDoor(cityHere(), n), what = n ? 'Playground' : 'School';
        if (!pl) { UI.toast('Drive into a city or a town first: every one has a ' + what.toLowerCase() + '.', 4000); return; }
        if (window.SelfDrive) SelfDrive.setPin(pl.p.clone(), what, true);
        UI.closeModals();
        says('The ' + what.toLowerCase() + ' is on the map now. Park by the door and we walk in.', 5000);
    };
    const unpin = (label) => { if (window.SelfDrive && SelfDrive.pin && SelfDrive.pin.label === label) SelfDrive.clearPin(); };
    function townPrompt(pos) {
        const pk = boards.park, sc = boards.school;
        if (pk && flat(pk.place.p, pos) < 4.5) return { label: 'GO INTO THE PLAYGROUND', run: () => { unpin('Playground'); Places.go(pk.place, park(pk.place)); UI.toast('In the playground.', 3000); } };
        if (!sc || flat(sc.place.p, pos) > 4.5) return null;
        const kids = state && together() ? allKids() : [], s = state && state.school;
        if (!kids.length) return { label: 'LOOK IN AT THE SCHOOL', run: () => UI.toast(fresh(['A class is singing the alphabet song.', 'Kids are painting. One has blue hands.', 'The teacher waves at you through the window.']), 3500) };
        if (!s) return { label: 'DROP THE KIDS AT SCHOOL', run: () => {
            state.school = { left: SCHOOL_TIME }; store(); dropBrood(); unpin('School');
            UI.toast(listOf(kids) + (kids.length > 1 ? ' run' : ' runs') + ' in. "Bye, Dad!" School is out in seven hours.', 5000);
            says(fresh(['They grow up so fast.', 'A bit of quiet! What shall we do?', 'Do not forget to pick them up!']), 4000);
        } };
        if (s.left > 0) return { label: 'SCHOOL IS OUT IN ' + howLong(s.left).toUpperCase(), run: () => UI.toast('The kids are still in class: ' + howLong(s.left) + ' to go on the clock. A rest in your bed passes the time.', 4500) };
        return { label: 'PICK UP THE KIDS', run: () => {
            state.school = null; const glad = gladAgain('school'); store(); unpin('School');
            const k = kids[Math.floor(Math.random() * kids.length)];
            UI.toast(listOf(kids) + (kids.length > 1 ? ' come' : ' comes') + ' running out. ' + k.name + ': "Dad! Today I ' + fresh(LEARNT) + '!"', 6000);
            says('There they are! How was school?' + (glad ? '  ' + hearts() : ''), 4000);
        } };
    }
    // The playground: a lawn with a swing, a slide and a sand pit, built behind its door like a
    // room (blue walls for the sky). The kids who are with you are there, and take turns: you
    // push one on the swing, watch one come down the slide, build a sand castle. She watches from
    // the bench and the dog comes too. With no kids you can try the things yourself.
    function park(place) {
        const K = Places.kit, kids = state && withMe() ? kidsHere() : [];
        const room = K.startRoom(place, 14, 12, 5, 0x8fd0ff, 0x4fae4a);
        room.love = true;
        [-5.6, -2.4].forEach(x => room.solid(0.14, 2.5, 0.14, 0xd9463a, x, 1.25, -3.2)); room.box(3.4, 0.12, 0.12, 0xd9463a, -4, 2.5, -3.2);   // the swing's frame
        room.solid(1.0, 1.5, 1.0, 0x2f7fe0, 4, 0.75, -4.2);                  // the slide's tower
        [0.3, 0.6, 0.9, 1.2].forEach(y => room.box(0.6, 0.05, 0.08, 0xf2f2f2, 4, y, -4.76));
        room.box(2.6, 0.12, 2.6, 0xe8d28a, 2.5, 0.07, 1.6);                  // the sand pit
        room.solid(1.8, 0.45, 0.5, 0x8a6a48, -5.6, 0.23, 2.6);               // a bench
        [[-6.2, -5], [6.2, -5.2], [6.3, 3.6]].forEach(([x, z]) => { room.solid(0.3, 2.2, 0.3, 0x6b4a2f, x, 1.1, z); room.box(1.6, 1.4, 1.6, 0x2f8a3f, x, 2.8, z); });   // trees
        const SPOTS = [[-3.2, -1.2], [1.6, 0.2], [3.0, -1.0], [-1.2, 0.8], [0.6, -2.2]];
        const TOP = [4, 1.5, -3.6], FOOT = [4, 0.1, -1.3];
        let swing = null, other = null, her = null, dog = null, t = 0, turn = 0, rider = -1, amp = 0, pushes = 0, sliding = null, castles = [];
        const who = () => kids[turn % kids.length];
        const stand = (i) => { const k = room.kids[i]; room.group.add(k); k.position.set(SPOTS[i][0], 0.1, SPOTS[i][1]); k.rotation.set(0, 0.5 * i, 0); };
        const glad = () => { if (gladAgain('park')) says(fresh(['Look how happy they are.', 'I love days like this.', 'We should come here more.']) + '  ' + hearts(), 4000); };
        room.actions.push({ x: -4, z: -1.9, reach: 1.3,
            get label() { return kids.length ? 'PUSH ' + who().name.toUpperCase() + ' ON THE SWING' : 'HAVE A SWING'; },
            run: () => {
                if (!kids.length) { amp = 0.5; UI.toast('You swing up high. You can see the whole playground!', 3000); return; }
                const i = turn % kids.length;
                if (sliding && sliding.i === i) return;
                if (rider !== i) {                                           // this one gets on, the last one gets off
                    if (rider >= 0) stand(rider);
                    rider = i; const k = room.kids[i]; swing.add(k); k.position.set(0, -2.5, 0); k.rotation.set(0, 0, 0); Peds.sit(k.userData.p);
                }
                amp = Math.min(0.75, amp + 0.35);
                UI.toast(kids[i].name + ': "' + fresh(['Higher, Dad! Higher!', 'Wheee!', 'I can see our car!', 'Again! Again!']) + '"', 2600);
                if (++pushes % 3 === 0) { turn++; glad(); }
            } });
        room.actions.push({ x: 4, z: -0.5, reach: 1.3,
            get label() { return kids.length ? 'WATCH ' + who().name.toUpperCase() + ' GO DOWN THE SLIDE' : 'GO DOWN THE SLIDE'; },
            run: () => {
                if (!kids.length) { UI.toast('Whoosh! You are a bit big for it, but it is fun.', 3000); return; }
                if (sliding) return;
                const i = turn % kids.length;
                if (rider === i) { rider = -1; amp = 0; }
                room.group.add(room.kids[i]); room.kids[i].rotation.set(0, 0, 0);
                sliding = { i, t: 0 }; turn++;
            } });
        room.actions.push({ x: 2.5, z: 2.9, reach: 1.2,
            get label() { return kids.length ? 'BUILD A SAND CASTLE WITH ' + who().name.toUpperCase() : 'BUILD A SAND CASTLE'; },
            run: () => {
                if (castles.length >= 4) { castles.forEach(c => { room.group.remove(c); c.geometry.dispose(); }); castles = []; UI.toast(kids.length ? who().name + ' jumps on it. Splat! "Let us build a bigger one!"' : 'You flatten the sand to start again.', 3200); return; }
                const n = castles.length, c = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3 + n * 0.12, 0.34), new THREE.MeshLambertMaterial({ color: lin(0xc9ae62) }));
                c.position.set(2.0 + (n % 2) * 0.9, 0.13 + (0.3 + n * 0.12) / 2, 1.2 + Math.floor(n / 2) * 0.8); room.group.add(c); castles.push(c);
                UI.toast(['One tower.', 'Two towers and a wall.', 'Three towers! It needs a flag.', 'A whole castle, with a moat.'][n], 2600);
                if (n === 3) { turn++; glad(); }
            } });
        if (state && state.dog) room.actions.push({ x: -1.5, z: 3.4, reach: 1.0, label: 'THROW THE BALL FOR ' + state.dog.name.toUpperCase(),
            run: () => UI.toast(state.dog.name + ' ' + fresh(['races after the ball and brings it back, tail going.', 'jumps and catches it in the air!', 'runs right through the sand pit. Sand everywhere.']), 3200) });
        room.hint = 'The swing is on the left, the slide on the right, the sand pit in front. E at the door to leave.';
        room.tick = (dt) => {
            t += dt; amp *= Math.exp(-dt * 0.22);
            if (swing) { swing.rotation.x = Math.sin(t * 2.4) * amp; other.rotation.x = Math.sin(t * 1.7) * 0.06; }
            if (sliding) {
                const k = room.kids[sliding.i]; sliding.t += dt / 1.3;
                const f = Math.min(1, sliding.t);
                k.position.set(TOP[0], TOP[1] + (FOOT[1] - TOP[1]) * f, TOP[2] + (FOOT[2] - TOP[2]) * f);
                if (f >= 1) { UI.toast(kids[sliding.i].name + ': "' + fresh(['Wheee!', 'That was so fast!', 'Did you see me, Dad?']) + '"', 2600); stand(sliding.i); sliding = null; }
            }
            (room.kids || []).forEach((k, i) => { if (i !== rider) Peds.animate(k.userData.p, dt, false); });
            if (her) Peds.animate(her, dt, false);
            if (dog) moveDog(dog, dt, false);
        };
        return K.finishRoom(room, () => {
            const red = new THREE.MeshLambertMaterial({ color: lin(0xd9463a) }), grey = new THREE.MeshLambertMaterial({ color: lin(0x4a5160) });
            const hang = (x) => {                                            // a swing: two ropes and a seat, turning about the top bar
                const g = new THREE.Group(); g.position.set(x, 2.5, -3.2);
                [-0.22, 0.22].forEach(dx => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2, 0.03), grey); r.position.set(dx, -1, 0); g.add(r); });
                const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.22), red); seat.position.y = -2; g.add(seat);
                room.group.add(g); return g;
            };
            swing = hang(-4.7); other = hang(-3.3);
            const chute = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 2.75), new THREE.MeshLambertMaterial({ color: lin(0xffc21e) }));
            chute.position.set(4, 0.72, -2.45); chute.rotation.x = 0.55; room.group.add(chute);
            room.kids = kids.map((c, i) => makeKid(c, i)); room.kids.forEach((k, i) => stand(i));
            if (state && withMe()) { her = makeHer(false); her.position.set(-4.4, 0.1, 2.4); her.rotation.y = Math.PI * 0.8; room.group.add(her); }
            if (state && state.dog && !state.dogHome) { dog = makeDog(); dog.position.set(-1.5, 0.1, 2.6); dog.rotation.y = 2.4; room.group.add(dog); }
        });
    }
    // A family flight: on a plane she and the kids who are with you sit in the seats beside
    // yours (places.js `plane` asks for them, each a function that makes one of them).
    M.family = function () {
        load(); if (!state || !withMe()) return [];
        return [() => makeHer(false)].concat(kidsHere().map((c, i) => () => makeKid(c, i)));
    };
    M.onPlane = function () {
        const kids = kidsHere();
        says(fresh(['I love flying with you. Hold my hand for the take-off.', 'Our first row all to ourselves!', 'Wake me when the meal comes.']), 4500);
        if (kids.length) setTimeout(() => UI.toast(kids[Math.floor(Math.random() * kids.length)].name + ': "' + fresh(['Are we flying yet?', 'Can I have the window?', 'The cars look like ants!', 'I want the cookie from your meal.']) + '"', 4000), 6000);
    };

    // ---------- tic-tac-toe ----------
    // Noughts and crosses against her on the LOVE panel: you are X. She takes a win when she sees
    // one and blocks yours most of the time, so she can be beaten.
    const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    let ttt = null, tttScore = [0, 0];
    const won = (b, m) => LINES.some(l => l.every(i => b[i] === m));
    const gap = (b, m) => { for (const l of LINES) { const mine = l.filter(i => b[i] === m), free = l.filter(i => !b[i]); if (mine.length === 2 && free.length === 1) return free[0]; } return -1; };
    M.ttt = function (i) {
        if (!state || !together()) return;
        if (!ttt || ttt.over) ttt = { b: ['', '', '', '', '', '', '', '', ''], over: false };
        const b = ttt.b; if (b[i]) return;
        const end = (you, she) => { ttt.over = true; tell(you, she + ' That is ' + tttScore[0] + ' to you, ' + tttScore[1] + ' to me.'); };
        b[i] = 'X';
        if (won(b, 'X')) { tttScore[0]++; end('Three in a row!', fresh(['You got me!', 'How did I miss that?', 'Well played.'])); return; }
        if (b.every(x => x)) { end('Nobody wins.', 'A draw!'); return; }
        let j = gap(b, 'O');
        if (j < 0 && Math.random() < 0.75) j = gap(b, 'X');
        if (j < 0) { const free = b.map((x, k) => x ? -1 : k).filter(k => k >= 0); j = !b[4] ? 4 : free[Math.floor(Math.random() * free.length)]; }
        b[j] = 'O';
        if (won(b, 'O')) { tttScore[1]++; end('Oh no.', fresh(['Three in a row! I win!', 'Ha! Got you.', 'I win! Again?'])); return; }
        if (b.every(x => x)) { end('Nobody wins.', 'A draw!'); return; }
        M.render();
    };

    // ---------- she drives ----------
    // She can drive your car, and fast (the owner asked): 200 mph on the freeway, where the
    // hired driver does 120. It is selfdrive.js doing the driving, as for the hired driver, with
    // `opts.wife` and her name; while she drives you sit in the back and she is at the wheel in
    // the view from inside (driver.js asks `Marry.driverLook`). Touch the wheel and it is yours.
    const FAST = 200;
    // Three ways she drives (the owner asked): SLOW keeps to the speed limit, FAST is as fast as
    // the car will go, DRIFT is fast too and she swings from lane to lane round the traffic with
    // the car sliding (selfdrive.js `opts.slow` / `opts.drift`). Kept with her in the save.
    const MODES = { slow: 'SLOW', fast: 'FAST', drift: 'DRIFT' };
    const MODE_SAYS = { slow: 'Slow and safe, at the speed limit.', fast: 'Fast! As fast as this car goes.', drift: 'Drift time! Hold on to something.' };
    const mode = () => (state && MODES[state.mode]) ? state.mode : 'fast';
    const tripOpts = (o) => Object.assign(o, { wife: true, who: state.name, top: FAST, slow: mode() === 'slow', drift: mode() === 'drift' });
    M.driveMode = function (m) {
        if (!state || !MODES[m]) return;
        state.mode = m; store();
        if (M.driving()) tripOpts(SelfDrive.opts);                 // (she changes over in the middle of a trip too)
        says(MODE_SAYS[m], 3000);
    };
    let herLook = null, wantDrive = null, trip = null;
    M.driverLook = function () {
        // (the same woman as everywhere: `skin` here only picks which of folk.js's women, and is not painted)
        if (!herLook || herLook.of !== state.name) herLook = { of: state.name, woman: true, tall: state.tall || 0.97, skin: state.n || 0, drew: { skin: state.n || 0 } };
        return herLook;
    };
    M.driving = () => !!(window.SelfDrive && SelfDrive.active && SelfDrive.opts && SelfDrive.opts.wife);
    function cannotDrive() {
        if (!together()) return 'She has to be your girlfriend first.';
        if (state.home) return state.name + ' is at home. Ask her to come back first.';
        if (!Car.body) return 'Not yet.';
        if (Car.data && Car.data.isUber) return 'Not in an Uber.';
        if (window.Uber && Uber.phase !== 'idle') return 'Finish with your Uber first.';
        if (window.Train && Train.riding) return 'Get off the train first.';
        if (window.Walk && Walk.active) return 'Get in the car first (V).';
        if (Car.towed || Car.frozen) return 'Not right now.';
        return null;
    }
    // She is your wife, not a hired driver (the owner asked): asked to drive, she sometimes says
    // no, about one time in three and never twice running. A yes holds for a few seconds, so the
    // answer she typed and the trip that starts a moment later are one and the same answer.
    const NOES = ['No, you drive today. I want to look out of the window.', 'Not now, I am tired. You drive.',
        'No! You drive, I like watching you drive.', 'Hmm, no. I just did my nails.', 'Not this time. Ask me again later.'];
    let saidNo = false, yesTill = 0;
    function agrees(hold) {
        const now = performance.now();
        if (now < yesTill) return true;
        if (!saidNo && Math.random() < 0.35) { saidNo = true; return false; }
        saidNo = false; yesTill = now + (hold || 4000);
        return true;
    }
    const noLine = () => NOES[Math.floor(Math.random() * NOES.length)];
    function driveTo(spot, label) {
        const no = cannotDrive(); if (no) { UI.toast(no, 3000); return false; }
        if (!agrees()) { says(noLine(), 3500); return false; }
        UI.closeModals();
        SelfDrive.setPin(spot, label, true);
        SelfDrive.goTo(spot, tripOpts({ label }));
        return SelfDrive.active;
    }
    M.driveOn = function () { const pin = SelfDrive.pin; if (pin) return driveTo(pin.p, pin.label); UI.toast('Set an address on the MAP first.', 3000); return false; };
    M.driveHome = function () {
        const homes = window.Shop ? Shop.homes() : [];
        if (!homes.length) { UI.toast('You have no house yet.', 3000); return false; }
        return driveTo(new THREE.Vector3(homes[0].spot.x, Terrain.height(homes[0].spot.x, homes[0].spot.z), homes[0].spot.z), 'home, ' + homes[0].address);
    };
    // a city or town by name ("drive to san jose")
    function driveToCity(text) {
        const m = text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
        const city = World.cities.slice().sort((a, b) => b.name.length - a.name.length).find(c => m.indexOf(c.name.toLowerCase()) !== -1);
        if (!city) return null;
        const a = SelfDrive.addressAt(city, 0, 0);
        return driveTo(city.toWorld(a.lx, a.lz), a.name + ', ' + city.name) ? city : false;
    }
    // the map, to pick where she should drive: the next address set there is where she goes
    M.driveWhere = function () {
        const no = cannotDrive(); if (no) { UI.toast(no, 3000); return; }
        if (!agrees(180000)) { says(noLine(), 3500); return; }      // (her yes lasts while you pick on the map)
        wantDrive = { was: SelfDrive.pin, t: 0 };
        SelfDrive.pick = null; SelfDrive.mode = 'pin';
        if (window.Uber) Uber.hideOptions();
        UI.closeModals();
        SelfDrive.showOverview(); document.getElementById('map-modal').classList.add('open');
        UI.toast('Click a city, then a street corner: ' + state.name + ' drives you there, fast.', 4000);
    };
    M.driveStop = function () { if (M.driving()) { SelfDrive.cancel(true); says('Okay, okay. The wheel is yours.', 3000); } };
    // stuck (selfdrive.js asks): back on the road and on, three times a trip
    M.unstick = function () {
        const pin = window.SelfDrive && SelfDrive.pin;
        if (!state || !pin || cannotDrive()) return false;
        if (!trip || trip.p !== pin.p) trip = { p: pin.p, tries: 0 };
        if (++trip.tries > 3) return false;
        Car.reset(true);
        SelfDrive.goTo(pin.p, tripOpts({ label: pin.label, quiet: true }));
        says('Oops. Back on the road!', 2500);
        return SelfDrive.active;
    };
    function keepDrive(dt) {
        if (!wantDrive) return;
        const open = document.getElementById('map-modal').classList.contains('open');
        if (SelfDrive.pin && SelfDrive.pin !== wantDrive.was) { const pin = SelfDrive.pin; wantDrive = null; driveTo(pin.p, pin.label); }
        else if (!open) { wantDrive.t += dt; if (wantDrive.t > 1) wantDrive = null; }      // (the map was shut without picking)
    }

    // ---------- talking to her ----------
    // Say anything to her (the owner asked): a line to type in on the LOVE panel, and she answers.
    // There is no AI behind it (the game is plain files on a website): `ANSWERS` is a list of
    // patterns, the first that matches wins, and many of them do something too (a kiss, a date,
    // wait here, come with me, flowers, the way home). Typed, since the game is silent. Now and
    // then she says something by herself as well (`chatter`).
    const talks = [];                   // the conversation so far: [who, text]
    let lastSaid = 0, nextWord = 60;
    const any = (a) => a[Math.floor(Math.random() * a.length)];
    const pet = () => state.stage === 'married' ? any(['my love', 'husband', 'honey']) : any(['honey', 'love', 'sweetie']);
    const FLOWERS = 10;
    // every job you have: the two JOB slots, and truck driver while the truck job runs or the T-520 is yours
    function myJobs() {
        const all = (window.Job && Job.names ? Job.names() : []).map(n => String(n).toLowerCase());
        const truck = (window.TruckJob && TruckJob.active && TruckJob.active()) || (window.Car && Car.data && Car.data.rental === 'truck');
        if (truck && !all.some(n => /truck/.test(n))) all.push('truck driver');
        return all;
    }
    // one of a few answers, never the one she gave last time
    let lastLine = '';
    function fresh(lines) { const other = lines.filter(l => l !== lastLine); lastLine = other[Math.floor(Math.random() * other.length)] || lines[0]; return lastLine; }
    // presents from the panel, and a game of rock paper scissors (the answers go into the chat log)
    const GIFTS = { chocolate: { name: 'chocolates', cost: 15, hearts: 1, says: 'Chocolates! My favourite. I will share. Maybe.' }, teddy: { name: 'a teddy bear', cost: 40, hearts: 1, says: 'A teddy! I am calling him Mr Wheels.' }, necklace: { name: 'a necklace', cost: 120, hearts: 2, says: 'Oh! It is beautiful. Help me put it on.' } };
    const tell = (you, she) => { talks.push(['You', you], [state.name, she]); if (talks.length > 40) talks.splice(0, talks.length - 40); if (modal && modal.classList.contains('open')) M.render(); else says(she, 4000); };   // (the panel may never have been opened: the hospital door tells too)
    M.gift = function (g) {
        const G = GIFTS[g]; if (!state || !G || !together()) return;
        if (Game.state.coins < G.cost) { UI.toast('Not enough coins.', 2500); return; }
        Game.addCoins(-G.cost); state.hearts = Math.min(MAX_HEARTS, state.hearts + G.hearts); store();
        tell('I got you ' + G.name + '.', G.says + '  ' + hearts());
    };
    const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    let score = [0, 0];
    M.rps = function (mine) {
        if (!state || !BEATS[mine] || !together()) return;
        const hers = Object.keys(BEATS)[Math.floor(Math.random() * 3)];
        const out = mine === hers ? 'A draw!' : BEATS[mine] === hers ? (score[0]++, 'You win.') : (score[1]++, 'I win!');
        tell(mine.charAt(0).toUpperCase() + mine.slice(1) + '!', hers.charAt(0).toUpperCase() + hers.slice(1) + '! ' + out + ' That is ' + score[0] + ' to you, ' + score[1] + ' to me.');
    };
    const ANSWERS = [
        [/\b(hospital|doctor|check-?up|ultrasound)\b/, () => { const b = state.baby; if (b && (due() || visitDue())) { setTimeout(wayToHospital, 500); return 'Yes! I put the hospital on the map. Drive us there.'; } return b && b.stage === 'expecting' ? 'Not yet. I will tell you when it is time to go.' : 'We do not need the hospital now. I feel fine!'; }],
        [/\b(our baby|the baby|have a (baby|kid|child)|a kid|our (son|daughter|kid|child))\b/, () => { const b = state.baby; return !b ? 'A baby? I would love that. Press HAVE A BABY TOGETHER on the LOVE button.' : b.stage === 'expecting' ? 'Month ' + month() + ' of nine. I can not wait to meet the baby.' : b.stage === 'kid' ? b.name + ' is right here with us. Growing so fast!' : (b.name || 'The baby') + ' is at home in the crib. Shall we go and see ' + (b.boy ? 'him' : 'her') + '?'; }],
        [/\b(stop|pull over|i('?ll| will) drive|my turn)\b/, () => { if (M.driving()) { setTimeout(M.driveStop, 500); return 'Stopping.'; } return 'I am not driving, ' + pet() + '.'; }],
        [/\b(drift|slide)/, () => { setTimeout(() => M.driveMode('drift'), 300); return 'Ooh, yes!'; }],
        [/\b(slow(er| down|ly)?|careful|speed limit|too fast)\b/, () => { setTimeout(() => M.driveMode('slow'), 300); return 'Okay, okay.'; }],
        [/\b(drive fast|fast(er)?|speed up|hurry|go go)\b/, () => { setTimeout(() => M.driveMode('fast'), 300); return 'Now you are talking!'; }],
        [/\b(you drive|drive (us|me|to|home|there|on)|take the wheel|can you drive|your turn to drive|drive fast)\b/, (m, text) => {
            const no = cannotDrive(); if (no) return 'I would love to drive! ' + no;
            if (!agrees()) return noLine();
            if (/\bhome\b/.test(text)) return (window.Shop && Shop.homes().length) ? (setTimeout(M.driveHome, 600), 'Home, at full speed. Hold on!') : 'We have no house yet. Tell me a city.';
            const city = World.cities.slice().sort((a, b) => b.name.length - a.name.length).find(c => text.indexOf(c.name.toLowerCase()) !== -1);
            if (city) { setTimeout(() => driveToCity(text), 600); return 'To ' + city.name + '! Seat belt on' + (mode() === 'slow' ? '.' : mode() === 'drift' ? ', we are drifting!' : ', I drive fast.'); }
            if (SelfDrive.pin) { setTimeout(M.driveOn, 600); return 'Give me the keys. Hold on tight!'; }
            return 'Where to? Say "drive to San Jose", or "drive home", or set an address on the MAP.';
        }],
        [/\b(kiss|smooch)/, () => { setTimeout(M.kiss, 700); return fresh(['Come here.', 'Yes please. Come here, ' + pet() + '.', 'I thought you would never ask.']); }],
        // "we are going on an airplane": at an airport the ticket desk opens, anywhere else San
        // Francisco Airport is set as the address; on the plane she sits beside you (`M.family`)
        [/\b(air ?planes?|planes?|flights?|fly|flying|airport|vacation|holiday)\b/, (m, text) => {
            if (!window.Airport || !/\b(going|go|take|let|lets|want|wanna|fly|book|now|today)\b/.test(text)) return fresh(['I would love to fly somewhere with you. Say "we are going on an airplane".', 'Planes are fun. I always want the window seat.']);
            const kids = kidsHere().length ? ' The kids are coming too!' : '';
            if (Airport.here()) { setTimeout(() => Airport.open(), 900); return 'We are at the airport already! Pick where we fly. I want the seat next to yours.' + kids; }
            const sfo = (Airport.list || []).find(a => a.id === 'sfo');
            if (window.SelfDrive && sfo && sfo.gate) SelfDrive.setPin(sfo.gate.clone(), 'San Francisco Airport');
            return fresh(['An airplane! Where are we flying? I will pack a bag.', 'A trip! I love flying with you.']) + ' San Francisco Airport is on the map now: drive us there and press BOOK A FLIGHT.' + kids;
        }],
        // a date is planned only when you ask for one; "I like coffee" is just talk
        [/\b(coffee|cafe)\b/, (m, text) => asks(text) ? (setTimeout(() => M.plan('coffee'), 700), 'Coffee? Yes please!') : fresh(['I love coffee too. Shall we go for one? Say "let us get coffee".', 'Mmm, coffee. With lots of milk for me.'])],
        [/\b(movie|cinema|film)/, (m, text) => asks(text) ? (setTimeout(() => M.plan('movie'), 700), 'Ooh, a movie! Let us go.') : fresh(['I like funny films best. Shall we see one? Say "let us see a movie".', 'Was it good? I want to see it too.'])],
        [/\b(dinner|restaurant|eat out|hungry|food|lunch)/, (m, text) => asks(text) || /hungry|starving/.test(text) ? (setTimeout(() => M.plan('dinner'), 700), 'I am starving. Dinner it is!') : fresh(['Now I am hungry too. Shall we go out? Say "let us have dinner".', 'What is your favourite food? Mine is pasta.'])],
        // "we are going on a date": she picks the best one you can pay for and it is planned
        [/\bdate\b/, (m, text) => {
            if (!/\b(going|go|take|let|lets|want|wanna|have|now|tonight|today)\b/.test(text)) return 'I would love a date. Coffee, a movie or dinner? Just say which.';
            const coins = Game.state.coins, kind = coins >= DATES.dinner.price ? 'dinner' : coins >= DATES.movie.price ? 'movie' : coins >= DATES.coffee.price ? 'coffee' : null;
            if (!kind) return 'A date! I would love to, but we have no coins for one. Let us earn some first.';
            setTimeout(() => M.plan(kind), 700);
            return fresh(['A date! Yes! Let us go for ' + DATES[kind].what + '. I will get my coat.', 'Ooh, a date with you. ' + DATES[kind].what.replace(/^./, c => c.toUpperCase()) + ' it is!']);
        }],
        // "go home": she takes the kids home so you can walk by yourself ("take the dog too" for the dog)
        [/\bgo(ing)? (back )?home\b|\b(walk|be|go) (around )?(alone|by myself)\b|\bleave me\b/, (m, text) => /\b(let|lets|we|us|drive|take me)\b/.test(text) ? null : M.sendHome(true, /\b(dog|puppy|too|everyone|everybody|all)\b/.test(text) || !!(state.dog && text.indexOf(state.dog.name.toLowerCase()) >= 0))],
        [/\b(dog|puppy)\b.*\bhome\b|\bhome\b.*\b(dog|puppy)\b/, () => { if (!state.dog) return 'We have no dog yet. Shall we adopt one?'; state.dogHome = true; store(); return state.dog.name + ' can go home too. I will see to it.'; }],
        [/\bcome (back|here)\b|\bi miss you\b/, () => M.sendHome(false)],
        [/\b(wait|stay)( here| there)?\b/, () => { state.stay = true; store(); return 'Okay, I will wait right here. Say "come" when you want me.'; }],
        [/\b(come|follow|let'?s go|walk with)/, () => M.sendHome(false)],
        [/\b(go|drive|take (me|us)) home\b|\bhome\b/, () => {
            const homes = window.Shop ? Shop.homes() : [];
            if (!homes.length) return 'We do not have a house yet. Shall we buy one? Press BUY A HOUSE.';
            if (window.SelfDrive) SelfDrive.setPin(new THREE.Vector3(homes[0].spot.x, Terrain.height(homes[0].spot.x, homes[0].spot.z), homes[0].spot.z), 'Home', true);
            return 'Yes, let us go home. I put ' + homes[0].address + ' on the map.';
        }],
        [/\b(flower|rose|present|gift)/, () => {
            if (Game.state.coins < FLOWERS) return 'That is sweet of you, but save your coins. You have ' + Math.floor(Game.state.coins) + '.';
            Game.addCoins(-FLOWERS); state.hearts = Math.min(MAX_HEARTS, state.hearts + 1); store();
            return 'Flowers, for me? They are beautiful! Thank you.  ' + hearts() + '  (-' + FLOWERS + ' coins)';
        }],
        [/\bi love (you|u)\b|\blove (you|u)\b/, () => fresh(['I love you too, ' + pet() + '.', 'I love you more!', 'And I love you. Always.'])],
        [/\bmiss(ed)? (you|u)\b/, () => 'I missed you too. Do not go so far next time.'],
        [/\b(marry|wedding|wife|husband)\b/, () => state.stage === 'married' ? 'Best day of my life. I still have a piece of the cake.' : state.stage === 'engaged' ? 'I cannot wait for our wedding! Is the list done?' : 'Are you asking me something? If you have a ring, ask me on the LOVE panel.'],
        [/\b(break up|divorce|leave you|hate you)\b/, () => 'Please do not say that. If you really mean it, the button is at the bottom of the panel.'],
        [/\b(beautiful|pretty|cute|gorgeous|look (nice|good|great)|lovely)\b/, () => fresh(['Aw, stop it. No, go on.', 'Thank you! You are not so bad yourself.', 'You always say the nicest things.'])],
        [/\b(stupid|ugly|dumb|idiot|shut up|fat)\b/, () => 'That is not a nice thing to say. Try again, kindly.'],
        [/\bsorry\b/, () => 'It is okay. I forgive you.'],
        [/\b(thank|thanks)\b/, () => 'Any time, ' + pet() + '.'],
        [/\bhow are (you|u)\b|\bhow('?s| is) it going\b|\byou ok/, () => fresh(['I am happy. I am with you.', 'A little tired, but good. And you?', 'Great! What shall we do today?'])],
        [/\b(what('?s| is) your name|who are you)\b/, () => 'I am ' + state.name + ', silly. Did you forget already?'],
        [/\bmy name is (\w+)/, (m) => 'I know, ' + m[1] + '. I like saying it.'],
        [/\bwhere are we\b|\bwhere am i\b|\bwhat (city|town|place)\b/, () => { const p = window.Walk && Walk.active ? Walk.pos : Car.body.position; return 'This is ' + World.areaAt(p) + '.'; }],
        [/\b(coins?|money|rich|poor)\b/, () => 'You have ' + Math.floor(Game.state.coins) + ' coins. ' + (Game.state.coins > 500 ? 'We are doing well!' : 'Maybe do a shift at work?')],
        // your work: every job you have counts (both JOB slots, and the truck job with the rented truck), and
        // she takes your word for it when you say you have one. She used to say "get a job" to everything
        // with the word job in it, over and over (the owner: "It's so dumb, man").
        [/\b(jobs?|work(ing)?|shift|truck(er|ing)?|deliver(y|ies|ing)?)\b/, (m, text) => {
            const mine = myJobs(), what = mine.length ? mine.join(' and ') : '';
            const going = /\b(going|go|off|leaving|heading|late|start|got to|gotta|have to)\b/.test(text), have = /\b(have|got|already|i am a|i'm a|im a|my job)\b/.test(text);
            const want = /\b(get|want|need|find|looking)\b/.test(text) && !have && !going;
            if (going) return fresh(what ? ['Have a good shift as ' + what + '! I will be here when you are done.', 'Off you go, ' + pet() + '. Drive safely and come home soon.', 'Go and earn those coins! I am proud of you.']
                : ['Have a good day at work! Come home soon.', 'Off you go then. Drive safely!', 'Work hard, ' + pet() + '. I will be waiting.']);
            if (want && !mine.length) return fresh(['The JOB button has lots: a pilot, a chef, a police officer... What would you like to be?', 'Rent the T-520 truck and you can do the TRUCK JOB too.']);
            if (what) return fresh(['How is work as ' + what + '? I am proud of you.', 'You work so hard as ' + what + '. Tell me about your day.', 'My ' + (state.stage === 'married' ? 'husband' : 'boyfriend') + ', the ' + mine[0] + '. I like the sound of that.']);
            if (have) return fresh(['Oh, you do? Sorry! What is your job?', 'Of course you do. I am proud of you. What do you do there?', 'You are right, I forgot. Have a good day at work!']);
            return fresh(['What do you do for work, ' + pet() + '?', 'Do you like your work? Tell me about it.', 'If you ever want a new job, the JOB button has lots.']);
        }],
        [/\b(house|live|move in)\b/, () => (window.Shop && Shop.homes().length) ? 'I love our house. My spot is the sofa.' : 'One day we will have a house of our own. BUY A HOUSE has some nice ones.'],
        [/\b(bab(y|ies)|kids?|children)\b/, () => 'One day, maybe. Let us get the house right first.'],
        [/\b(fast|faster|speed)\b/, () => 'Not too fast! The police are everywhere.'],
        [/\b(slow|careful)\b/, () => 'Thank you. I like it when you drive carefully.'],
        [/\b(car|drive|driving|truck)\b/, () => 'I love riding with you. ' + (Car.data && Car.data.name ? 'The ' + Car.data.name + ' is my favourite.' : '')],
        [/\b(police|cops?)\b/, () => 'Do not get us pulled over again!'],
        [/\b(rob|robbery|steal)\b/, () => 'I did not hear that. I know nothing about any robbery.'],
        [/\b(plane|fly|flight|airport|holiday|vacation)\b/, () => 'Take me to Honolulu! BOOK A FLIGHT at the airport.'],
        [/\b(joke|funny|laugh)\b/, () => fresh(['Why did the car get a flat tyre? There was a fork in the road!', 'What do you call a sleeping bull? A bulldozer!', 'Why do bees have sticky hair? They use honeycombs!'])],
        [/\b(sing|song|music)\b/, () => 'La la la... okay, I cannot sing. Press MUSIC and I will dance instead.'],
        [/\b(tired|sleep|bed|night|goodnight)\b/, () => 'Goodnight, ' + pet() + '. Sweet dreams.'],
        [/\b(morning)\b/, () => 'Good morning! Did you sleep well?'],
        [/\b(bye|goodbye|see you|later)\b/, () => 'I am not going anywhere. I am right here with you.'],
        [/\b(hi|hello|hey|yo|sup)\b/, () => fresh(['Hi, ' + pet() + '!', 'Hey you.', 'Hello! I was just thinking about you.'])],
        [/\b(yes|yeah|yep|ok|okay|sure)\b/, () => fresh(['Good!', 'I knew you would say that.', 'Okay then.'])],
        [/\b(no|nope|never)\b/, () => fresh(['Oh. Okay.', 'No? All right.', 'Fine, be like that.'])],
        [/\b(why)\b/, () => fresh(['Because I said so.', 'I do not know. Why not?', 'Because I love you, that is why.'])],
        [/\?\s*$/, () => fresh(['Hmm, good question. What do you think?', 'I am not sure. Ask me something easier!', 'Maybe. Let us find out together.'])],
    ];
    // Before the list: what you MEAN (the owner: "Make her smart. She just kisses me", to "I want
    // to kiss you a million times"). A wish, a feeling, a compliment, a question about her or
    // something you tell her about your day is answered as talk; only a plain ask does the thing.
    const WISH = /\b(i (want|wanna|wish|would love|would like|like|love|dream)|i'?d (love|like)|i'?m (going to|gonna)|i am going to|i will|i'?ll|gonna|thinking (of|about)|can'?t wait|could)\b/;
    const BIG = /\b(million|billion|trillion|thousand|hundred|forever|always|all day|every day|so much|times|infinity)\b/;
    const asks = (t) => /\b(let'?s|let us|shall we|wanna|want to|take you|go (for|to|get|out)|going (for|to|out)|how about|can we|could we|buy you|get (a|some)|fancy|time for)\b/.test(t) || t.split(/\s+/).length <= 2;
    function understand(t) {
        const big = t.match(BIG), num = t.match(/million|billion|trillion|thousand|hundred/);
        if (/\b(kiss|smooch)/.test(t) && !/\b(kiss me|give me a kiss|let'?s kiss|kiss now|can (i|we) (have a |get a )?kiss|kiss please|one kiss)\b/.test(t) && (WISH.test(t) || big) && t.split(/\s+/).length > 2)
            return fresh(num ? ['A ' + num[0] + ' kisses? That will take all week. Shall we start with one? Say "kiss me".', 'Only a ' + num[0] + '? I was hoping for more.', 'How nice! You make me blush. Start counting, ' + pet() + '.']
                : big ? ['How nice! I would like that too. Start now: say "kiss me".', 'You say the sweetest things, ' + pet() + '.']
                : ['How nice! I want to kiss you too. Just say "kiss me".', 'You are sweet. Come and get one: say "kiss me".', 'Aw. I was thinking the same thing.']);
        if (/\b(hug|cuddle|snuggle|hold (your|ur|my) hand)/.test(t)) return fresh(['Come here, big hug. Mmm, that is better.', 'I love your hugs. Do not let go yet.', 'Yes! Hugs are my favourite.']);
        if (/\bdo (you|u) (love|like) me\b|\bam i (your|ur)\b/.test(t)) return fresh(['Of course I do. More than anything.', 'Yes! Every day a bit more.', 'Silly question. Yes, yes, yes.']);
        if (/\b(are (you|u)|r u) (real|a robot|an? ai|a bot|human|alive)\b/.test(t)) return fresh(['I am the girl in your game, ' + pet() + '. Not a real person, but I do like being here with you.', 'I live in Bay Area Driver 1. I am not real, but my jokes are.']);
        if (/\b(you('?re| are)|ur|u r|you look) (so |very |really |the )?(nice|smart|clever|funny|best|amazing|sweet|kind|cool|awesome|perfect|great|good|wonderful)\b/.test(t)) return fresh(['How nice of you to say! You are the best too.', 'Stop, you are making me blush.', 'Thank you, ' + pet() + '. That made my day.']);
        const feel = t.match(/\b(i'?m|i am|i feel|feeling) (so |very |really |a bit |too )?(sad|upset|angry|mad|bored|happy|excited|scared|sick|lonely|tired|great|good|fine|bad|nervous|hungry)\b/);
        if (feel) {
            const f = feel[3];
            if (f === 'hungry') return null;                                // (the list plans dinner)
            if (/sad|upset|lonely|bad|sick|scared|nervous/.test(f)) return fresh(['Oh no. Come here, I am with you. What happened?', 'I am sorry you feel ' + f + '. Tell me about it.', 'Whatever it is, we will sort it out together.']);
            if (/angry|mad/.test(f)) return fresh(['Take a breath, ' + pet() + '. Who made you ' + f + '?', 'Let us go for a drive, that always helps.']);
            if (f === 'bored') return fresh(['Bored? Let us race in the pool, or go for a drive!', 'Then take me on a date. Coffee, a movie or dinner?', 'Rock paper scissors? The buttons are on this panel.']);
            if (f === 'tired') return fresh(['Then rest, ' + pet() + '. I can drive: say "you drive".', 'Go home and sleep. I will be right there.']);
            return fresh(['That makes me happy too!', 'Good! I like it when you feel ' + f + '.', 'Me too, because I am with you.']);
        }
        const fav = t.match(/\b(favou?rite|fav) (colou?r|food|car|city|animal|movie|film|song|game|drink|place)\b/);
        if (fav) return ({ color: 'Pink. And the blue of the bay in the morning.', colour: 'Pink. And the blue of the bay in the morning.', food: 'Pasta. With too much cheese.', car: 'Whichever one you are driving. But the red sports car is cute.', city: 'San Francisco at night, from the Golden Gate.', animal: state.dog ? 'Dogs! And ' + state.dog.name + ' most of all.' : 'Dogs! Can we get one? Press ADOPT A DOG on the LOVE button.', movie: 'The funny ones about dogs.', film: 'The funny ones about dogs.', song: 'The one you play on the MUSIC button.', game: 'Rock paper scissors. I always win.', drink: 'Coffee with lots of milk.', place: 'Our house. And the pool!' })[fav[2]];
        if (/\bhow old\b/.test(t)) return 'Old enough to drive faster than you.';
        if (/\bwhat (are|r) (you|u) (doing|up to)\b|\bwhat'?s up\b|\bwassup\b/.test(t)) return fresh(['Just being with you. What shall we do?', 'Thinking about where we should drive next.', 'Waiting for you to take me somewhere nice.']);
        if (/\bwhat do (you|u) (like|want|love)\b|\bwhat (should|shall|can) we do\b/.test(t)) return fresh(['Long drives, the pool, and you. Shall we go for a drive?', 'Let us cook dinner at home, or race in the pool!', 'A date! Coffee, a movie or dinner. You choose.']);
        if (/\bguess what\b/.test(t)) return fresh(['What? Tell me!', 'Ooh, what? I cannot guess.']);
        // something you tell her about your day
        if (/\b(crash(ed)?|accident|wreck(ed)?|hit a)\b/.test(t)) return fresh(['You crashed? Are you okay? The workshop will fix the car.', 'Oh no! Are you hurt? Please drive carefully.']);
        if (/\b(i )?(won|win|beat|first place|came first)\b/.test(t)) return fresh(['You won? I knew you would! I am so proud.', 'My champion! Tell me everything.']);
        if (/\b(lost|lose|second place|last place)\b/.test(t)) return fresh(['Never mind, ' + pet() + '. You will win the next one.', 'It does not matter. You are still my favourite.']);
        if (/\b(i )?(bought|got a new|got myself|ordered)\b/.test(t)) return fresh(['Ooh, you did? Show me!', 'A new one? I want to see it.']);
        if (/\bi (went|drove|flew|rode|saw|visited|was at|have been)\b/.test(t)) return fresh(['You did? Was it fun? Take me next time!', 'Tell me everything. What was it like?', 'Without me? Next time I am coming too.']);
        if (/\b(a|one) (million|billion|trillion)\b/.test(t)) return fresh(['That is a lot! Even for you.', 'A ' + t.match(/million|billion|trillion/)[0] + '? You always think big. I like that.']);
        return null;
    }
    function answer(text) {
        const t = text.toLowerCase();
        const meant = understand(t); if (meant) return meant;
        for (const [re, f] of ANSWERS) { const m = t.match(re); if (m) { const a = f(m, t); if (a != null) return a; } }   // (a pattern may pass a line on to the next)
        const words = t.replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(w => w.length > 3);
        return words.length ? fresh(['Tell me more about ' + words[words.length - 1] + '.', 'Really? ' + words[words.length - 1][0].toUpperCase() + words[words.length - 1].slice(1) + '?', 'Mm-hm. Go on.', 'Oh? And then what happened?', 'I like it when you tell me things. Go on.']) : fresh(['Mm-hm.', 'Go on, I am listening.', 'Say that again?']);
    }
    function heard(who, text) {
        talks.push([who, text]); if (talks.length > 40) talks.shift();
        const log = modal && modal.querySelector('#love-log');
        if (log) { log.innerHTML = logHtml(); log.scrollTop = log.scrollHeight; }
    }
    const logHtml = () => talks.length ? talks.map(([who, text]) => '<div style="margin:3px 0"><b style="color:' + (who === 'You' ? '#7fd0ff' : '#ff8fc0') + '">' + esc(who) + ':</b> ' + esc(text) + '</div>').join('') : '<div style="color:#9fb3c8">Say anything to her. Try: hi, I love you, kiss, flowers, coffee, wait here, come, go home, tell me a joke.</div>';
    M.talk = function (text) {
        text = String(text || '').trim().slice(0, 120);
        if (!text || !together()) return;
        heard('You', text);
        const reply = answer(text), name = state.name;
        setTimeout(() => {
            if (!state || state.name !== name) return;
            heard(name, reply);
            if (!modal || !modal.classList.contains('open')) says(reply, 4500);
        }, 600);
        lastSaid = 0;
    };
    // a word from her now and then, about what is going on
    function chatter(dt) {
        if (!withMe() || (modal && modal.classList.contains('open')) || smooch || Places.inside) return;
        lastSaid += dt; if (lastSaid < nextWord) return;
        lastSaid = 0; nextWord = 80 + Math.random() * 80;
        const driving = !(window.Walk && Walk.active);
        let line;
        if (driving && Car.interior && !Car.interior.userData.her) return;                // (she is not in this car: an Uber, a hired driver)
        if (M.driving()) line = any(['Is this fast enough for you?', 'I love this car!', 'Wheee!', 'Do not tell the police.']);
        else if (driving && Car.mph > 120) line = any(['Whoa, slow down a little!', 'You drive like a racing driver!']);
        else if (window.Sky && Sky.snow > 0.2) line = any(['Snow! Look at it all!', 'It is so pretty up here. Can we build a snowman?', 'I am glad the car is warm.']);
        else if (window.Sky && Sky.rain > 0.3) line = any(['I love the rain. From inside.', 'It is raining! Did you bring an umbrella?']);
        else if (window.Sky && Sky.night > 0.7) line = any(['Look at all the lights.', 'It is getting late. Shall we go home?']);
        else if (driving) line = any(['I like this road.', 'Where are we going?', 'Can we stop for a coffee?', 'Put some music on!']);
        else line = any(['It is a nice day for a walk.', 'Hold my hand.', 'What shall we do today?', 'I am glad I said hi back.']);
        heard(state.name, line); says(line, 4000);
    }

    // ---------- what E does (asked by places.js) ----------
    M.prompt = function (pos) {
        load();
        const hp = hospitalPrompt(pos) || townPrompt(pos); if (hp) return hp;
        if (!state) {
            const w = chat && flat(chat.w.mesh.position, pos) < 4 ? chat.w : girlNear(pos);
            if (!w) return null;
            const step = chat && chat.w === w ? chat.step : 0;
            return { label: CHAT_LABEL[step], run: () => talkTo(w) };
        }
        if (waiting && flat(waiting.mesh.position, pos) < 3.5) return { label: 'GO ON THE DATE WITH ' + state.name.toUpperCase(), run: startDate };
        if (together() && state.date) {                                     // she is with you: the date starts at the door itself
            const at = placeOf(state.date);
            if (at && flat(at.place.p, pos) < 3.5) return { label: 'GO ON THE DATE WITH ' + state.name.toUpperCase(), run: () => startDate(at.place) };
        }
        return null;
    };

    M.update = function (dt) {
        if (!Game.started) return;
        load();
        if (!button) {
            button = document.getElementById('love-btn');
            if (button) button.onclick = () => { button.blur(); if (Game.started) M.open(); };
        }
        if (chat) {
            const me = window.Walk && Walk.active ? Walk.pos : Car.body.position, m = chat.w.mesh;
            if (Peds.walkers.indexOf(chat.w) < 0) chat = null;
            else if (flat(me, m.position) > 7) endChat();
            else m.rotation.y = Math.atan2(me.x - m.position.x, me.z - m.position.z);
        }
        keepWaiting(dt);
        if (smooch) kissScene(dt); else keepPal(dt);
        keepSeat(); keepBackSeat(); keepHome(dt); keepDog(dt); keepBaby(dt); keepKid(dt); keepClinic(); keepTown(dt); chatter(dt); keepDrive(dt);
    };

    // ---------- the panel ----------
    function build() {
        modal = document.createElement('div');
        modal.className = 'modal'; modal.id = 'love-modal';
        modal.innerHTML = '<div class="modal-box" style="width:min(560px,96vw)"><div class="modal-head"><h2>LOVE</h2><button class="toggle-btn" id="love-close">CLOSE</button></div><div id="love-body" style="font-size:15px;line-height:1.45;padding:4px 18px 16px;max-height:70vh;overflow:auto"></div></div>';
        document.body.appendChild(modal);
        modal.querySelector('#love-close').onclick = () => modal.classList.remove('open');
        const body = modal.querySelector('#love-body');
        const send = () => { const box = body.querySelector('#love-text'); if (box && box.value.trim()) { M.talk(box.value); box.value = ''; box.focus(); } };
        body.addEventListener('click', (e) => { if (!e.target) return; const id = e.target.id; if (id === 'love-kiss') M.kiss(); else if (id === 'love-dance') M.dance(); else if (id === 'love-dog') M.adoptDog(); else if (id === 'love-home' || id === 'love-homeall' || id === 'love-back') { tell(id === 'love-back' ? 'Come back!' : 'You can go home. I want to walk around by myself.', M.sendHome(id !== 'love-back', id === 'love-homeall')); M.render(); } else if (id === 'love-school') M.town(0); else if (id === 'love-park') M.town(1); else if (id === 'love-kidclothes') M.kidClothes(); else if (id.indexOf('love-baby-') === 0) M.baby(id.slice(10)); else if (id.indexOf('love-ttt-') === 0) M.ttt(+id.slice(9)); else if (id === 'love-say') send(); else if (id.indexOf('love-mode-') === 0) { M.driveMode(id.slice(10)); M.render(); } else if (id.indexOf('love-rps-') === 0) { M.rps(id.slice(9)); } else if (id.indexOf('love-gift-') === 0) { M.gift(id.slice(10)); } else if (id === 'love-dmap') M.driveWhere(); else if (id === 'love-don') M.driveOn(); else if (id === 'love-dhome') M.driveHome(); else if (id === 'love-dstop') { M.driveStop(); M.render(); } });
        body.addEventListener('keydown', (e) => { if (e.target && e.target.id === 'love-babyname') { e.stopPropagation(); if (e.key === 'Enter') M.baby('name'); } if (e.target && e.target.id === 'love-text') { e.stopPropagation(); if (e.key === 'Enter') send(); } });
    }
    M.open = function () { load(); if (!modal) build(); UI.closeModals(); modal.classList.add('open'); sure = false; M.render(); const log = modal.querySelector('#love-log'); if (log) log.scrollTop = log.scrollHeight; };
    let sure = false;
    // BREAK UP is on the panel at every stage, engaged and married too (the owner asked): press twice
    const byeButton = () => '<p style="margin-top:18px"><button class="toggle-btn" id="love-bye" style="background:#39404d;color:#fff">' + (sure ? 'SURE? PRESS AGAIN TO SAY GOODBYE FOR GOOD' : state.stage === 'married' ? 'BREAK UP (DIVORCE)' : 'BREAK UP') + '</button></p>';
    function bye() {
        if (!sure) { sure = true; M.render(); return; }
        dropWaiting(); dropPal(); UI.toast('You and ' + state.name + ' said goodbye. You can meet somebody new on the street.', 5000); state = null; store(); sure = false; M.render();
    }
    M.render = function () {
        if (!modal) return;
        const body = modal.querySelector('#love-body'), coins = Game.state.coins;
        const btn = (id, text, ok, color) => '<p><button class="toggle-btn" id="' + id + '" style="background:' + (ok ? (color || '#d6337a') : '#39404d') + ';color:#fff;width:100%;text-align:left"' + (ok ? '' : ' disabled') + '>' + text + '</button></p>';
        const tick = (ok, text) => '<p style="margin:6px 0;color:' + (ok ? '#7dffa0' : '#fff') + '">' + (ok ? '✔ ' : '○ ') + text + '</p>';
        let h = '';
        if (!state) {
            h = '<p>You have nobody yet.</p><p>Get out of the car (V) and walk along a street downtown. Go up to a girl on the sidewalk and press <b>SAY HI</b>. Say something nice, then ask her on a date.</p><p style="color:#9fb3c8">Some will say they have a boyfriend already. Just say hi to somebody else.</p>';
            body.innerHTML = h; return;
        }
        const n = esc(state.name);
        h += '<p style="font-size:19px"><b>' + n + '</b>, ' + what() + ' <span style="color:#ff5fa2;font-size:22px">' + hearts() + '</span></p>';
        h += '<p style="color:#9fb3c8">Dates so far: ' + state.dates + '</p>';
        if (together()) {
            h += btn('love-kiss', 'KISS ' + n.toUpperCase(), true, '#ff5fa2');
            h += btn('love-dance', 'DANCE WITH ' + n.toUpperCase(), true, '#b455d6');
            if (state.home) h += '<p><b>' + n + (allKids().length ? ' and the kids are' : ' is') + ' at home.</b>' + (state.dog ? ' ' + esc(state.dog.name) + (state.dogHome ? ' is at home too.' : ' is with you.') : '') + '</p>' + btn('love-back', 'ASK ' + n.toUpperCase() + ' TO COME BACK', true, '#3f9f8a');
            else {
                h += btn('love-home', 'ASK ' + n.toUpperCase() + ' TO GO HOME' + (allKids().length ? ' WITH THE KIDS' : '') + (state.dog ? ' · the dog stays with you' : ''), true, '#5a6b82');
                if (state.dog) h += btn('love-homeall', 'ASK HER TO GO HOME AND TAKE THE DOG TOO', true, '#5a6b82');
            }
            {
            const b = state.baby;
            if (state.kids && state.kids.length) h += '<p>Your kids: <b>' + allKids().map(c => esc(c.name)).join(', ') + '</b> (' + allKids().length + ' of ' + MAX_KIDS + ').</p>';
            if (allKids().length) {
                const sc = state.school;
                if (sc && sc.left > 0) h += '<p>The kids are at school. School is out in ' + howLong(sc.left) + ' on the game clock.</p>';
                else h += btn('love-school', sc ? 'SCHOOL IS OUT: DRIVE TO THE SCHOOL' : 'DRIVE THE KIDS TO SCHOOL', true, '#c79a00');
                if (!sc) h += btn('love-kidclothes', "CHANGE THE KIDS' CLOTHES · now: " + kidOutfit().name, true, '#3fae5a');
                h += btn('love-park', 'DRIVE TO THE PLAYGROUND', true, '#3fae5a');
            }
            if (!b) h += btn('love-baby-start', 'HAVE A BABY TOGETHER', true, '#3f9f8a');
            else if (b.stage === 'expecting') {
                const m = month(), due = b.t >= MONTH * MONTHS;
                h += '<p><b>' + n + ' is expecting a baby.</b> Month ' + m + ' of ' + MONTHS + ' (a month is a minute of play). Every town has a HOSPITAL with a white and red board: the buttons put it on the map, you drive there, park, get out (V) and walk her to the door. This is what a family really does:</p>';
                h += tick(b.visits >= 1, 'A first check-up with the doctor, to see that mother and baby are well.');
                if (b.visits === 0) h += btn('love-baby-visit', 'DRIVE TO THE HOSPITAL FOR THE CHECK-UP · ' + VISIT + ' coins', true);
                h += tick(b.visits >= 2, 'The ultrasound about half way: a picture of the baby, and whether it is a boy or a girl.');
                if (b.visits === 1) h += btn('love-baby-visit', m >= VISIT_AT[1] ? 'DRIVE TO THE HOSPITAL FOR THE ULTRASOUND · ' + VISIT + ' coins' : 'THE ULTRASOUND IS IN MONTH ' + VISIT_AT[1], m >= VISIT_AT[1]);
                h += tick(b.crib, 'Get the house ready: a crib for the baby to sleep in.');
                if (!b.crib) h += btn('love-baby-crib', 'BUY A CRIB · ' + CRIB + ' coins', coins >= CRIB);
                h += tick(false, 'After nine months the baby is born at the hospital, with a doctor and nurses helping.');
                h += btn('love-baby-born', due ? (b.visits >= 2 && b.crib ? 'IT IS TIME! DRIVE ' + n.toUpperCase() + ' TO THE HOSPITAL' : 'IT IS TIME! FINISH THE LIST FIRST') : 'THE BABY COMES IN MONTH ' + MONTHS, due && b.visits >= 2 && b.crib, '#3f7fb5');
            } else if (!b.name) {
                h += '<p><b>Your baby ' + (b.boy ? 'boy' : 'girl') + ' is born!</b> The hospital needs a name for the birth certificate:</p><p style="display:flex;gap:6px"><input id="love-babyname" maxlength="14" placeholder="Type a name, or leave it to ' + n + '" style="flex:1;padding:8px;border-radius:8px;border:0;font-size:15px"><button class="toggle-btn" id="love-baby-name" style="background:#3f9f8a;color:#fff">NAME THE BABY</button></p>';
            } else if (b.stage === 'kid') {
                h += '<p>Your ' + (b.boy ? 'son' : 'daughter') + ' <b>' + esc(b.name) + '</b> is a big kid now: ' + (b.boy ? 'he' : 'she') + ' walks with you, rides in the back seat, and plays with you at home.</p>';
                if (allKids().length < MAX_KIDS) h += btn('love-baby-more', 'HAVE ANOTHER BABY', true, '#3f9f8a');
            }
            else h += '<p>Your ' + (b.boy ? 'son' : 'daughter') + ' <b>' + esc(b.name) + '</b> is in the crib at home. ' + (b.boy ? 'He' : 'She') + ' will grow into a kid after about ' + Math.max(1, Math.ceil((GROW - (b.age || 0)) / 60)) + ' more minutes of play. Go and feed, rock and play with ' + (b.boy ? 'him' : 'her') + '.</p>';
            }
            const dr = M.driving(), pin = window.SelfDrive && SelfDrive.pin;
            h += '<p style="margin:8px 0 4px"><b>' + n + ' drives your car.</b> ' + (dr ? 'She is driving now. Touch the wheel to take over.' : 'Be in the car, then:') + '</p><p>';
            const small = (id, text, ok) => '<button class="toggle-btn" id="' + id + '" style="margin:3px;background:' + (ok ? '#1b4fd6' : '#39404d') + ';color:#fff"' + (ok ? '' : ' disabled') + '>' + text + '</button>';
            if (dr) h += small('love-dstop', 'STOP, I WILL DRIVE', true);
            else h += small('love-dmap', 'PICK A PLACE ON THE MAP', true) + small('love-don', pin ? 'DRIVE TO ' + esc(String(pin.label || 'THE ADDRESS')).toUpperCase() : 'NO ADDRESS SET', !!pin) + small('love-dhome', 'DRIVE HOME', !!(window.Shop && Shop.homes().length));
            h += '</p><p style="margin:2px 0 6px">How she drives: ' + Object.keys(MODES).map(m => '<button class="toggle-btn" id="love-mode-' + m + '" style="margin:3px;background:' + (mode() === m ? '#ff5fa2' : '#39404d') + ';color:#fff">' + MODES[m] + '</button>').join('') + '</p>';
            h += '<p style="margin:2px 0 6px">Play: ' + ['rock', 'paper', 'scissors'].map(x => small('love-rps-' + x, x.toUpperCase(), true)).join('') + ' &nbsp; Give: ' + Object.keys(GIFTS).map(g => small('love-gift-' + g, GIFTS[g].name.toUpperCase() + ' · ' + GIFTS[g].cost, Game.state.coins >= GIFTS[g].cost)).join('') + '</p>';
            h += '<p style="margin:2px 0 6px">' + (state.dog ? 'Your dog <b>' + esc(state.dog.name) + '</b> lives at home and comes on walks with you.' : small('love-dog', 'ADOPT A DOG · ' + DOG_COST, Game.state.coins >= DOG_COST)) + '</p>';
            const board = ttt ? ttt.b : ['', '', '', '', '', '', '', '', ''];
            h += '<div style="display:flex;gap:12px;align-items:center;margin:4px 0 8px"><div style="display:grid;grid-template-columns:repeat(3,40px);gap:4px">' + board.map((c, i) => '<button class="toggle-btn" id="love-ttt-' + i + '" style="width:40px;height:40px;padding:0;font-size:20px;font-weight:800;background:#16263a;color:' + (c === 'X' ? '#7dc4ff' : '#ff8fbf') + '">' + c + '</button>').join('') + '</div><span style="color:#9fb3c8">Tic-tac-toe: you are X.' + (ttt && ttt.over ? ' Press a square for a new game.' : '') + '</span></div>';
            h += '<div id="love-log" style="background:#0b1420;border-radius:8px;padding:8px 10px;height:120px;overflow:auto;font-size:14px">' + logHtml() + '</div>';
            h += '<p style="display:flex;gap:6px;margin-top:6px"><input id="love-text" maxlength="120" placeholder="Say anything to ' + n + '..." style="flex:1;padding:8px;border-radius:8px;border:0;font-size:15px"><button class="toggle-btn" id="love-say" style="background:#d6337a;color:#fff">SAY</button></p>';
        }
        if (state.stage === 'engaged') {
            h += '<p><b>Planning the wedding.</b> This is what people really do to get married:</p>';
            h += tick(state.licence, 'A marriage licence from the County Clerk. You both go, and it is good for 90 days.');
            if (!state.licence) h += btn('love-licence', 'GET THE MARRIAGE LICENCE · ' + LICENCE + ' coins', coins >= LICENCE);
            h += tick(state.officiant, 'An officiant: the person who marries you.');
            if (!state.officiant) h += btn('love-officiant', 'BOOK AN OFFICIANT · ' + OFFICIANT + ' coins', coins >= OFFICIANT);
            h += tick(state.hall, 'A place for the wedding, with flowers and a cake.');
            if (!state.hall) h += btn('love-hall', 'BOOK THE WEDDING HALL · ' + HALL + ' coins', coins >= HALL);
            h += tick(state.guests.length > 0, 'Invite your friends. You need at least one, to be your witness: the first one you invite.');
            const people = window.Multiplayer && Multiplayer.people ? Multiplayer.people() : [];
            const all = FRIENDS.map(f => ({ name: f })).concat(people.map(p => ({ name: String(p.label), id: p.id })));
            h += '<p>' + all.map((f, i) => { const inn = state.guests.indexOf(f.name) >= 0; return '<button class="toggle-btn" id="love-g' + i + '" style="margin:3px;background:' + (inn ? '#1f8a4a' : '#39404d') + ';color:#fff">' + (inn ? '✔ ' : 'INVITE ') + esc(f.name).toUpperCase() + '</button>'; }).join('') + '</p>';
            if (!people.length) h += '<p style="color:#9fb3c8">Players in your multiplayer room show here too, and get your invitation as a message.</p>';
            const ready = state.licence && state.officiant && state.hall && state.guests.length > 0;
            const wedRow = btn('love-wed', ready ? 'HAVE THE WEDDING NOW' : 'HAVE THE WEDDING (finish the list first)', ready, '#b3122e');
            h += wedRow + byeButton();
            body.innerHTML = h;
            const pay = (id, key, price, words) => { const e = body.querySelector('#' + id); if (e) e.onclick = () => { if (Game.state.coins < price) return; Game.addCoins(-price); state[key] = true; store(); UI.toast(words, 4500); M.render(); }; };
            pay('love-licence', 'licence', LICENCE, 'You and ' + state.name + ' went to the County Clerk and got your marriage licence.');
            pay('love-officiant', 'officiant', OFFICIANT, 'The officiant is booked.');
            pay('love-hall', 'hall', HALL, 'The hall is booked, with flowers and a cake.');
            all.forEach((f, i) => { body.querySelector('#love-g' + i).onclick = () => {
                const at = state.guests.indexOf(f.name);
                if (at >= 0) state.guests.splice(at, 1);
                else { state.guests.push(f.name); if (f.id && window.Multiplayer) Multiplayer.tell(f.id, 'You are invited to my wedding with ' + state.name + '!'); UI.toast(f.name + ' is coming to your wedding.', 2500); }
                store(); M.render();
            }; });
            body.querySelector('#love-wed').onclick = () => M.wed();
            body.querySelector('#love-bye').onclick = bye;
        } else {
            if (state.stage === 'married') h += '<p>You are married. You can still take her out.</p>';
            else if (state.stage === 'met') h += '<p>Go on dates with her. After a couple of dates you can ask her to be your girlfriend.</p>';
            else h += '<p>Go on dates, and ask her to marry you whenever you like: buy a ring first.</p>';
            if (state.date) {
                h += '<p style="color:#ffd21e">' + n + ' is waiting for you by the door, for ' + DATES[state.date.kind].what + '. The address is on your map. Walk up to her.</p>';
                h += btn('love-way', 'SHOW ME THE WAY', true, '#1b4fd6') + btn('love-cancel', 'CANCEL THE DATE (coins back)', true, '#39404d');
            } else {
                h += '<p><b>Pick a date.</b> She meets you at a door in the town you are in.</p>';
                Object.keys(DATES).forEach(k => { const D = DATES[k]; h += btn('love-d-' + k, D.name + ' · ' + D.price + ' coins · ' + '♥'.repeat(D.hearts), coins >= D.price); });
            }
            if (state.stage !== 'married') {                                   // (at any time, the owner asked: no hearts to wait for)
                if (state.ring) h += '<p style="color:#7dffa0">✔ You have the ring.</p>' + btn('love-propose', 'ASK ' + n.toUpperCase() + ' TO MARRY YOU NOW', true, '#c79a1e');
                else h += btn('love-ring', 'BUY A RING · ' + RING + ' coins', coins >= RING, '#c79a1e');
            }
            h += byeButton();
            body.innerHTML = h;
            Object.keys(DATES).forEach(k => { const e = body.querySelector('#love-d-' + k); if (e) e.onclick = () => M.plan(k); });
            const on = (id, f) => { const e = body.querySelector('#' + id); if (e) e.onclick = f; };
            on('love-way', () => { const d = state.date; if (window.SelfDrive) SelfDrive.setPin(new THREE.Vector3(d.x, Terrain.height(d.x, d.z), d.z), 'Date with ' + state.name, true); UI.closeModals(); });
            on('love-cancel', M.cancelDate);
            on('love-ring', () => { if (Game.state.coins < RING) return; Game.addCoins(-RING); state.ring = true; store(); UI.toast('You bought a ring. Ask her whenever you like.', 4500); M.render(); });
            on('love-propose', () => {
                state.stage = 'engaged'; state.date = null; store(); dropWaiting(); UI.closeModals();
                UI.toast('You get down on one knee: "' + state.name + ', will you marry me?"', 4000);
                setTimeout(() => { says('YES! Yes, I will marry you! Oh, the ring is beautiful!', 6000); }, 3000);
                setTimeout(() => UI.toast('You are engaged! Open LOVE to plan the wedding.', 6000), 9200);
            });
            on('love-bye', bye);
        }
    };

    M.state = () => { load(); return state && JSON.parse(JSON.stringify(state)); };   // (for tests)
    M.debug = { waiting: () => waiting, chat: () => chat };
    return M;
})();
