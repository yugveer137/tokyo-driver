// tokyo-driver1 v2 — places you can walk into: the shops, hotels and apartments downtown.
// city.js gives a building a door on its street side and lists it in city.places; on foot,
// E at a door builds the inside and walks you in (first person, like the robbery's houses),
// E at the door again takes you out and the room is dropped.
//   a shop       shelves of goods, a cashier at the till, shoppers who look along the shelves,
//                queue, pay and leave with a bag. E at the till buys something for a few coins.
//   a hotel      the lobby: reception, sofas, the lifts, guests checking in and going up.
//                E at the desk takes a room; E at the lifts goes up to it: a bed, a desk, a
//                window over the city. E at the bed rests (and it is morning when you wake),
//                E at the room's door goes back down.
//   an apartment somebody's flat: sofa and TV, kitchen, table, bed. E says hello.
// Places.prompt also runs the one big button at the bottom of the screen (GO IN, LEAVE, BUY,
// RIDE WITH a player), so all of this works without a keyboard.
window.Places = (function () {
    const P = { inside: null, extra: [] };                              // (extra: doors that belong to no city, the Tech Museum's)
    let scene, paint = null, button = null, shown = '';
    const glows = {};
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    // (the renderer shows a hex colour paler than written: this gives the colour that looks as written)
    const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear().getHex();
    const REACH = 2.6, PRICE = 3, NIGHT = 10;

    P.init = function (sc) { scene = sc; };

    // the nearest door within `reach` of someone on foot
    P.near = function (pos, reach) {
        let best = null, bd = reach;
        City.all.forEach(c => {
            if (!c.loaded || !c.places) return;
            c.places.forEach(pl => { const d = flat(pl.p, pos); if (d < bd && Math.abs(pl.p.y - pos.y) < 3) { bd = d; best = pl; } });
        });
        P.extra.forEach(pl => { const d = flat(pl.p, pos); if (d < bd && Math.abs(pl.p.y - pos.y) < 3) { bd = d; best = pl; } });
        return best;
    };

    // ---------- a room ----------
    // A room is a Group standing where its building stands, its own +z toward the door. Local x
    // runs along the street wall, y up from the floor. Everything still is a box of one shared
    // material (the colour goes into the vertices: batch.js) or a "glow" (lamps, screens). The
    // shared material is unlit with its shading painted on: lit by the game's sun, a room came
    // out bleached by day and black by night, and it has to look the same at any hour.
    function startRoom(place, W, D, H, wallColor, floorColor, opts) {
        if (!paint) { paint = new THREE.MeshBasicMaterial({ vertexColors: true }); paint.userData.shaded = true; }
        const g = new THREE.Group(), c = place.centre;
        // the floor stands clear of the land under the whole room, even on a slope
        let y = -Infinity;
        [[0, 0], [-5, -5], [5, -5], [-5, 5], [5, 5]].forEach(([dx, dz]) => { y = Math.max(y, Terrain.height(c.x + dx, c.z + dz)); });
        // opts.below: the room is built that far under the ground instead (a house you own has
        // a real garage inside it now, and rooms standing in the same space had the TV in the
        // garage); opts.wider: the whole room and its furniture stretched that much sideways
        g.position.set(c.x, y + 0.4 - (opts && opts.below || 0), c.z); g.rotation.y = place.yaw;
        const wider = opts && opts.wider || 1; g.scale.set(wider, 1, wider);
        const room = { group: g, W, D, H, place, people: [], blocks: [], actions: [], payer: null, wider };
        // which room this is, the same on every player's machine (it stands in the same place for
        // all of them): two players whose rooms have the same id are in the room together
        room.id = Math.round(c.x) + ':' + Math.round(c.z) + ':' + W + ':' + D + ':' + H + (opts && opts.noDoor ? ':up' : '');
        room.box = (w, h, d, color, x, yy, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paint); m.userData.color = lin(color); m.position.set(x, yy, z); g.add(m); return m; };
        room.shape = (geom, color, x, yy, z) => { const m = new THREE.Mesh(geom, paint); m.userData.color = lin(color); m.position.set(x, yy, z); g.add(m); return m; };
        room.glow = (w, h, d, color, x, yy, z) => { const mat = glows[color] || (glows[color] = new THREE.MeshBasicMaterial({ color: lin(color) })); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, yy, z); g.add(m); return m; };
        // something you cannot walk through: a box plus its footprint
        room.solid = (w, h, d, color, x, yy, z) => { room.blocks.push({ x, z, hx: w / 2, hz: d / 2 }); return room.box(w, h, d, color, x, yy, z); };
        // the shell: floor, ceiling, four walls, the door you came in by and ceiling lights
        room.box(W, 0.1, D, floorColor, 0, 0.05, 0);
        room.box(W, 0.1, D, 0xf4f1ea, 0, H, 0);
        [-1, 1].forEach(s => { room.box(0.1, H, D, wallColor, s * W / 2, H / 2, 0); room.box(W, H, 0.1, wallColor, 0, H / 2, s * D / 2); });
        if (!(opts && opts.noDoor)) {                                                           // (an upstairs room has no door to the street)
            room.box(1.6, 2.4, 0.06, 0x3a2a20, 0, 1.2, D / 2 - 0.09);
            room.glow(0.7, 0.22, 0.05, 0x2fd06a, 0, 2.62, D / 2 - 0.09);                      // the green EXIT light over it
        } else room.noDoor = true;
        for (let x = -W / 4; x <= W / 4; x += W / 2) for (let z = -D / 4; z <= D / 4; z += D / 2) room.glow(1.3, 0.05, 0.5, 0xfff4d6, x, H - 0.08, z);
        // (for the people, who are lit; opts.lamps: where they hang in a room too big for one)
        (opts && opts.lamps || [[0, 0]]).forEach(([x, z]) => { const lamp = new THREE.PointLight(0xfff0d8, 1.3, opts && opts.lampReach || 18, 1.5); lamp.position.set(x, H - 0.7, z); g.add(lamp); });
        return room;
    }
    // the room is built: join its still parts, put it in the world, and give walk.js what it needs
    function finishRoom(room, people) {
        const g = room.group, W = room.W, D = room.D;
        Batch.merge(g);
        people();                                                           // (after the merge: people move)
        scene.add(g); g.updateMatrixWorld(true);
        const world = (x, z) => g.localToWorld(new THREE.Vector3(x, 0.1, z));
        room.floorY = g.position.y + 0.1;
        room.doorIn = world(0, D / 2 - 1.0); room.doorOut = room.place.p.clone(); room.lookAt = world(0, 0);
        room.actions.forEach(a => { a.at = world(a.x, a.z); });
        // keep the walker inside the walls and out of the furniture
        room.clamp = (pos) => {
            const l = g.worldToLocal(pos.clone());
            l.x = Math.max(-W / 2 + 0.5, Math.min(W / 2 - 0.5, l.x)); l.z = Math.max(-D / 2 + 0.5, Math.min(D / 2 - 0.5, l.z));
            room.blocks.forEach(b => {
                const px = b.hx + 0.3 - Math.abs(l.x - b.x), pz = b.hz + 0.3 - Math.abs(l.z - b.z);
                if (px <= 0 || pz <= 0) return;
                if (px < pz) l.x += (l.x < b.x ? -px : px); else l.z += (l.z < b.z ? -pz : pz);   // out by the nearer side
            });
            const o = g.localToWorld(l); pos.x = o.x; pos.z = o.z;
        };
        room.remove = () => { scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); };
        return room;
    }

    // ---------- the people inside ----------
    // someone who stays put: standing, or sitting (hips at seat height, feet on the floor)
    function stander(room, x, z, yaw, look, sitting) {
        const m = Peds.person(look);
        m.position.set(x, sitting ? -0.3 : 0.1, z); m.rotation.y = yaw;
        m.scale.set(1 / room.wider, 1, 1 / room.wider);                       // (people are not stretched with the room)
        if (sitting) Peds.sit(m);
        room.group.add(m);
        return m;
    }
    // Someone who walks a list of steps { x, z, wait, face, queue, pay, leave }: to each spot in
    // turn, there to stand `wait` seconds facing `face`. `script` writes a fresh list each time
    // round; a step marked `leave` ends it, and a new person comes in a little later. With
    // opts.loop the same person goes round again instead (someone who lives or works there),
    // opts.look dresses them, and a step's `say` is what they tell you when they get there.
    function walker(room, script, delay, opts) {
        const w = Object.assign({ script, rest: delay || 0 }, opts);
        const fresh = () => {
            if (w.mesh) { room.group.remove(w.mesh); Peds.dispose(w.mesh); }
            w.mesh = Peds.person(w.look); w.steps = script(); w.i = 0; w.t = 0;
            w.mesh.position.set(w.steps[0].x, 0.1, w.steps[0].z); w.mesh.visible = w.rest <= 0;
            w.mesh.scale.set(1 / room.wider, 1, 1 / room.wider);
            room.group.add(w.mesh);
        };
        fresh(); w.fresh = fresh;
        room.people.push(w);
    }
    function moveWalker(room, w, dt) {
        if (w.rest > 0) { w.rest -= dt; if (w.rest <= 0) w.mesh.visible = true; return; }
        const s = w.steps[w.i], m = w.mesh, dx = s.x - m.position.x, dz = s.z - m.position.z, dist = Math.hypot(dx, dz);
        if (dist > 0.06) {
            const go = Math.min(dist, 1.25 * dt);
            m.position.x += dx / dist * go; m.position.z += dz / dist * go; m.rotation.y = Math.atan2(dx, dz);
            Peds.animate(m, dt, true);
            return;
        }
        Peds.animate(m, dt, false);
        if (s.face !== undefined) m.rotation.y = s.face;
        if (s.say && w.t === 0) UI.toast(s.say, 4000);
        if (s.queue && room.payer && room.payer !== w) return;               // somebody is at the till: wait your turn
        w.t += dt;
        if (w.t < (s.wait || 0)) return;
        if (s.queue) room.payer = w;
        if (s.pay) {                                                         // paid: off you go with a bag in your hand
            room.payer = null;
            const bag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.12), new THREE.MeshStandardMaterial({ color: lin(0xb98a4a), roughness: 0.9 }));
            bag.position.y = -0.48; m.userData.elbows[1].add(bag);                 // (hung from the forearm, so it swings with the hand)
        }
        w.t = 0; w.i++;
        if (w.loop && w.i >= w.steps.length) { w.i = 0; w.steps = w.script(); }
        else if (s.leave || w.i >= w.steps.length) { w.rest = rnd(2, 7); w.fresh(); }
    }

    // ---------- a shop ----------
    const GOODS = {
        'MARKET': { food: true, colors: [0xd8402f, 0xf2b01e, 0x3f9a4f, 0xe8e2d0, 0x2f6fd0, 0xf07f2a], buy: ['an apple', 'a carton of milk', 'a bag of chips', 'a bunch of bananas'] },
        'BAKERY': { food: true, colors: [0xc98a4a, 0xe2b872, 0x9a6234, 0xf2dfb4, 0xd9a05a], buy: ['a croissant', 'a loaf of bread', 'a donut', 'a slice of cake'] },
        'TOY SHOP': { colors: [0xe2362f, 0x2f6fe2, 0xf2d21e, 0x3fb24f, 0xd24fd0, 0xff8a1e], buy: ['a toy car', 'a kite', 'a puzzle', 'a bouncy ball'] },
        'BOOKS': { colors: [0x7a2f2f, 0x2f4f7a, 0x3f6a3f, 0x8a6a2f, 0x4a3a6a, 0xd9cdb4], buy: ['a comic book', 'a map of the Bay Area', 'a book about cars'] },
        'CAFE': { food: true, colors: [0x6a4028, 0xe8dcc4, 0xc98a4a, 0x2f2a26, 0xd24f3f], buy: ['a hot chocolate', 'a sandwich', 'a muffin', 'an orange juice'] },
        'CLOTHES': { colors: [0x2f3f6a, 0xd9d2c4, 0x8a2f3f, 0x3f6a5a, 0x1f1f1f, 0xd9a03f], buy: ['a cap', 'a pair of socks', 'a T-shirt', 'a scarf'] }
    };
    function shop(place) {
        const goods = GOODS[place.name] || GOODS.MARKET;
        const room = startRoom(place, 9, 9, 3.4, 0xe9e4d8, 0xb9b4a8);
        // a row of goods along a shelf: boxes of odd sizes, shoulder to shoulder
        const stock = (x, y, z0, z1, depth) => {
            for (let z = z0; z < z1 - 0.2;) {
                const long = rnd(0.24, 0.42), high = rnd(0.18, 0.34);
                room.box(depth, high, long, pick(goods.colors), x, y + high / 2, z + long / 2);
                z += long + 0.05;
            }
        };
        // two island shelves down the middle, goods on both sides of each
        [-2.2, 0.2].forEach(x => {
            room.solid(0.8, 0.25, 4.4, 0x55504a, x, 0.125, -1.8);
            room.box(0.08, 1.75, 4.4, 0x8a8478, x, 0.9, -1.8);
            [0.25, 0.7, 1.15, 1.6].forEach(y => { if (y > 0.3) room.box(0.8, 0.05, 4.4, 0xd9d4c8, x, y, -1.8); [-0.22, 0.22].forEach(side => stock(x + side, y + 0.03, -3.95, 0.35, 0.3)); });
        });
        // a shelf along the left wall, and a tall glass-fronted fridge along the right one
        room.solid(0.6, 2.0, 8.2, 0x8a8478, -4.15, 1.0, 0);
        [0.3, 0.75, 1.2, 1.65].forEach(y => { room.box(0.5, 0.05, 8.0, 0xd9d4c8, -4.0, y, 0); stock(-3.95, y + 0.03, -3.95, 3.95, 0.3); });
        room.solid(0.55, 2.1, 4.6, 0xdfe3e6, 4.2, 1.05, -1.9);
        room.glow(0.04, 1.6, 4.3, 0xbfe6ff, 3.91, 1.1, -1.9);
        // the counter by the door, with the till on it
        room.solid(1.0, 1.0, 2.4, 0x6b4a32, 3.3, 0.5, 2.7);
        room.box(1.1, 0.06, 2.5, 0x2a2a2a, 3.3, 1.03, 2.7);
        room.box(0.4, 0.3, 0.45, 0x33373d, 3.3, 1.2, 2.3);
        room.glow(0.02, 0.2, 0.3, 0x7fffd0, 3.09, 1.24, 2.3);
        room.actions.push({ x: 2.3, z: 2.7, reach: 1.5, label: 'BUY', run: () => {
            if (Game.state.coins < PRICE) { UI.toast('That costs ' + PRICE + ' coins and you have ' + Game.state.coins + '.', 2500); return; }
            const item = pick(goods.buy);
            Game.addCoins(-PRICE); Shop.add(item, goods.food);               // (into your bag: the SHOP button shows it)
            UI.toast('You bought ' + item + ' for ' + PRICE + ' coins.' + (goods.food ? ' SHOP lets you eat it.' : ' It is in your bag (SHOP).'), 3500);
        } });
        room.hint = 'The till is by the door: E there buys something. E at the door to leave.';
        const aisles = [-3.2, -1.0, 2.2];
        const shopper = () => {
            const steps = [{ x: 0, z: 3.5 }];
            for (let n = 0, stops = 1 + Math.floor(Math.random() * 2); n < stops; n++) {
                const x = pick(aisles);
                steps.push({ x, z: 1.25 }, { x, z: rnd(-3.4, 0.2), wait: rnd(2, 5), face: Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2 }, { x, z: 1.25 });
            }
            steps.push({ x: 1.6, z: 1.25, queue: true, face: Math.PI / 2 }, { x: 2.3, z: 2.7, wait: 3.5, face: Math.PI / 2, pay: true }, { x: 0, z: 3.2 }, { x: 0, z: 4.1, leave: true });
            return steps;
        };
        return finishRoom(room, () => {
            stander(room, 4.05, 2.7, -Math.PI / 2, { shirt: 0x2f8f5f });         // the cashier, behind the counter
            [0, 3, 6, 10].forEach(delay => walker(room, shopper, delay));
        });
    }

    // ---------- a hotel lobby ----------
    function hotel(place) {
        const room = startRoom(place, 9, 9, 4, 0xe6d6b8, 0xcfc8b8);
        room.box(2.0, 0.03, 6.4, 0x8a1f2a, 0, 0.11, 0.9);                                    // the red carpet from the door to the desk
        // reception: the desk, a bell, the board of room keys and the sign over it
        room.solid(4.2, 1.1, 0.9, 0x5a3a26, 0, 0.55, -2.8);
        room.box(4.4, 0.06, 1.0, 0x1f1f1f, 0, 1.13, -2.8);
        room.glow(0.14, 0.1, 0.14, 0xffd24a, -1.2, 1.2, -2.6);
        room.box(2.6, 1.3, 0.06, 0x3a2a20, 0, 2.2, -4.4);
        for (let i = 0; i < 15; i++) room.glow(0.07, 0.14, 0.03, 0xffd24a, -1.05 + (i % 5) * 0.52, 1.8 + Math.floor(i / 5) * 0.4, -4.36);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.6), Signs.nameFace('RECEPTION', '#5a0a12')); sign.position.set(0, 3.3, -4.4); room.group.add(sign);
        // sofas and a low table on the left, pot plants in the corners
        room.solid(0.9, 0.42, 2.4, 0x3d5a80, -3.7, 0.21, 0.6); room.box(0.25, 0.95, 2.4, 0x34506f, -4.25, 0.48, 0.6);
        room.solid(2.0, 0.42, 0.9, 0x3d5a80, -2.4, 0.21, -1.6); room.box(2.0, 0.95, 0.25, 0x34506f, -2.4, 0.48, -2.1);
        room.solid(0.8, 0.4, 1.2, 0x4a3524, -2.3, 0.2, 0.6);
        [[-4.0, 3.9], [4.0, 3.9], [-4.0, -3.9]].forEach(([x, z]) => {
            room.solid(0.5, 0.5, 0.5, 0x8a5a3a, x, 0.25, z);
            room.shape(new THREE.SphereGeometry(0.55, 7, 5), 0x2f7a3a, x, 1.05, z);
        });
        // two lifts in the right wall, a light over each, and somebody's luggage waiting
        [-0.9, 0.7].forEach(z => { room.box(0.06, 2.3, 1.2, 0x9aa0a6, 4.42, 1.15, z); room.box(0.07, 2.3, 0.04, 0x55595e, 4.41, 1.15, z); room.glow(0.05, 0.14, 0.3, 0xff8a3a, 4.42, 2.5, z); });
        room.solid(0.45, 0.7, 0.3, 0x7a2f2f, 1.9, 0.35, -1.7); room.solid(0.4, 0.55, 0.28, 0x2f4f7a, 2.4, 0.28, -1.7);
        // a chandelier
        room.glow(0.5, 0.35, 0.5, 0xffe9b0, 0, 3.6, 0.6); [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].forEach(([x, z]) => room.glow(0.2, 0.2, 0.2, 0xffe9b0, x, 3.45, 0.6 + z));
        // the desk gives you a room (once a stay), the lifts take you up to it
        room.actions.push({ x: 0, z: -1.7, reach: 1.7, label: 'TAKE A ROOM', run: () => {
            const stay = P.inside;
            if (stay.key) { UI.toast('"You are in room ' + stay.key + '. The lifts are on your right."', 3000); return; }
            if (Game.state.coins < NIGHT) { UI.toast('"A room for the night is ' + NIGHT + ' coins." You have ' + Game.state.coins + '.', 3000); return; }
            Game.addCoins(-NIGHT);
            stay.key = 200 + Math.floor(Math.random() * 40) + 1;
            UI.toast('"Room ' + stay.key + ', on the second floor. Take the lift." You paid ' + NIGHT + ' coins.', 4500);
        } });
        room.actions.push({ x: 3.6, z: -0.1, reach: 1.6, label: 'TAKE THE LIFT', lift: true, run: () => {
            if (!P.inside.key) { UI.toast('The rooms are for guests: take one at the desk first.', 3000); return; }
            moveTo(hotelRoom(place));
            UI.toast('Room ' + P.inside.key + '. E at the bed to rest. E at the door goes back down.', 4500);
        } });
        room.hint = 'Reception is straight ahead: E at the desk takes a room, then E at the lifts goes up to it. E at the door to leave.';
        // guests arrive, check in and go up in the lift; others come down and go out
        const arriving = () => [{ x: 0, z: 3.5 }, { x: rnd(-1, 1), z: -1.75, wait: rnd(4, 7), face: Math.PI }, { x: 3.7, z: 0.7, wait: 1.5, face: Math.PI / 2, leave: true }];
        const going = () => [{ x: 3.7, z: -0.9 }, { x: 0.4, z: 0.5, wait: rnd(0, 2) }, { x: 0, z: 3.2 }, { x: 0, z: 4.1, leave: true }];
        return finishRoom(room, () => {
            stander(room, 0.5, -3.6, 0, { shirt: 0x1f1f2a, pants: 0x1f1f2a });   // the receptionist
            stander(room, -3.6, 0.2, Math.PI / 2, null, true);                   // someone waiting on the sofa
            walker(room, arriving, 1); walker(room, going, 5); walker(room, arriving, 12);
        });
    }

    // ---------- your room upstairs ----------
    function hotelRoom(place) {
        const room = startRoom(place, 7, 6, 3, 0xe9dfcf, 0x7a5a48);
        room.box(6.6, 0.03, 5.6, 0x8a3a3a, 0, 0.11, 0);                                       // carpet, wall to wall
        // the bed against the left wall: headboard, covers, two pillows, a lamp on each side table
        room.solid(2.1, 0.5, 1.9, 0x6b4a32, -2.35, 0.25, -0.4); room.box(0.12, 1.2, 2.0, 0x5a3a26, -3.4, 0.6, -0.4);
        room.box(2.0, 0.16, 1.8, 0xf4f1ea, -2.3, 0.58, -0.4); room.box(1.3, 0.2, 1.84, 0x2f5a8a, -2.0, 0.64, -0.4);
        [-0.85, 0.05].forEach(z => room.box(0.45, 0.14, 0.7, 0xffffff, -3.05, 0.73, z));
        [-1.7, 0.9].forEach(z => { room.solid(0.5, 0.55, 0.45, 0x6b4a32, -3.2, 0.28, z); room.glow(0.2, 0.26, 0.2, 0xffe2a8, -3.2, 0.72, z); });
        // a window over the city in the back wall: the sky, and the tops of the towers across the street
        room.box(3.2, 1.7, 0.06, 0xf4f1ea, 0.6, 1.7, -2.93); room.glow(3.0, 1.5, 0.04, 0xbfe3ff, 0.6, 1.7, -2.9);
        [[-0.5, 0.9, 0x6f86a0], [0.2, 0.55, 0x8fa1b3], [0.9, 1.15, 0x5f7690], [1.6, 0.7, 0x7f93a8]].forEach(([x, h, c]) => room.glow(0.55, h, 0.02, c, x, 0.95 + h / 2, -2.87));
        [-1.15, 2.35].forEach(x => room.box(0.4, 2.1, 0.1, 0x8a3a3a, x, 1.75, -2.85));        // curtains
        // a desk and chair under the TV on the right wall, the wardrobe by the door, your suitcase
        room.solid(0.6, 0.75, 1.5, 0x6b4a32, 3.05, 0.375, -0.9); room.solid(0.45, 0.48, 0.45, 0x4a3524, 2.3, 0.24, -0.9); room.box(0.06, 0.5, 0.45, 0x4a3524, 2.08, 0.72, -0.9);
        room.box(0.06, 0.7, 1.2, 0x111111, 3.42, 1.75, -0.9); room.glow(0.02, 0.6, 1.1, 0x7fb4ff, 3.38, 1.75, -0.9);
        room.solid(0.65, 2.1, 1.3, 0x5a3a26, 3.05, 1.05, 1.9);
        room.solid(0.45, 0.6, 0.28, 0x7a2f2f, -0.9, 0.3, 1.6);
        room.box(0.06, 2.1, 0.9, 0xf4f1ea, -3.42, 1.05, 2.2);                                 // the bathroom door
        room.actions.push({ x: -0.9, z: -0.4, reach: 1.5, label: 'REST', run: rest });
        room.hint = 'This is your room. E at the bed to rest. E at the door goes back down to the lobby.';
        room.door = { label: 'BACK TO THE LOBBY', run: () => { const lobby = hotel(place); moveTo(lobby, lobby.actions.find(a => a.lift).at); } };
        return finishRoom(room, () => {});
    }
    // from one room of a building to another (the lobby and your room): the new one is built,
    // you are put in it (at its door, or `at`), and the old one is dropped
    function moveTo(room, at) {
        const stay = P.inside, old = stay.room;
        stay.room = room;
        Walk.enterRoom(room);
        if (at) { Walk.pos.x = at.x; Walk.pos.z = at.z; }
        old.remove();
    }
    // Resting: the screen goes dark for a moment, and it is morning when it comes back.
    let fade = null, resting = false;
    function rest() {
        if (resting) return;
        resting = true;
        if (!fade) {
            fade = document.createElement('div');
            fade.style.cssText = 'position:fixed;inset:0;z-index:40;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:800;letter-spacing:0.08em;opacity:0;pointer-events:none;transition:opacity 0.7s';
            document.body.appendChild(fade);
        }
        fade.textContent = 'Zzz...'; fade.style.opacity = '1';
        setTimeout(() => {
            // on to just after sunrise (Sky.update moves the clock on by the time it is given)
            const cycle = CFG.CYCLE.day + CFG.CYCLE.night, morning = 0.04;
            Sky.update(((morning - Sky.t + 1) % 1) * cycle / (Sky.speed || 1), Car.body.position);
            Sky.slept = true;                                              // (a guest in a room keeps this morning: see Sky.follow)
            fade.textContent = 'Good morning!';
        }, 1100);
        setTimeout(() => { fade.style.opacity = '0'; resting = false; UI.toast('You slept like a log. It is morning.', 3000); }, 2300);
    }

    // ---------- a house you own ----------
    // (shop.js keeps the list of them; `home` is { o, city, plan } from Shop.homeNear)
    // `view` (from Shop.viewNear) makes it a house you have come to see: the same rooms, with
    // the realtor showing you round instead of your own things in them.
    // A house of two storeys (place.floors, from City.housePlan) has stairs where the bed would
    // be, and the bedrooms are upstairs (`upperFloor`).
    // place.guestOf (another player's name) makes it their house, which you are visiting: the
    // same rooms, nothing of yours in them and nothing to use.
    const HOUSE_ROOM = { below: 30, wider: 1.3 };                           // (see startRoom)
    function ownHouse(place, view) {
        const upper = place.floors === 2, mine = !view && !place.guestOf;
        const room = startRoom(place, 8.6, 6.2, 3, 0xece6d8, 0x9a7a55, HOUSE_ROOM);
        // the kitchen along the back wall; the fridge opens your bag of food
        room.solid(3.2, 0.9, 0.6, 0xf0efe8, 0.6, 0.45, -2.75); room.box(3.3, 0.05, 0.65, 0x2f2f2f, 0.6, 0.93, -2.75);
        room.box(0.6, 0.02, 0.45, 0x111111, -0.2, 0.97, -2.75);
        room.solid(0.8, 1.9, 0.7, 0xdfe3e6, 3.6, 0.95, -2.7);
        if (mine) room.actions.push({ x: 3.4, z: -1.6, reach: 1.4, label: 'OPEN THE FRIDGE', run: () => Shop.open() });
        // sofa, rug and TV
        room.box(2.6, 0.03, 1.8, 0x7a3a3a, -2.3, 0.11, 0.9);
        room.solid(2.2, 0.42, 0.85, 0x55708a, -2.3, 0.21, 2.2); room.box(2.2, 0.9, 0.2, 0x4a6278, -2.3, 0.45, 2.72);
        room.solid(1.6, 0.5, 0.4, 0x4a3524, -2.3, 0.25, -0.5);
        room.box(1.3, 0.75, 0.06, 0x111111, -2.3, 0.95, -0.5); room.glow(1.2, 0.66, 0.02, 0x7fb4ff, -2.3, 0.95, -0.46);
        // a window, and a shelf that fills up with the things you have bought
        room.box(0.06, 1.5, 1.8, 0xf4f1ea, -4.23, 1.6, 1.0); room.glow(0.04, 1.3, 1.6, 0xbfe3ff, -4.2, 1.6, 1.0);
        room.solid(0.4, 1.8, 1.6, 0x6b4a32, -4.05, 0.9, -1.6);
        let n = 0; if (mine) Shop.things().forEach(x => { n += x.n; });
        for (let k = 0; k < Math.min(n, 12); k++) room.box(0.28, 0.3, 0.3, pick([0xe2362f, 0x2f6fe2, 0xf2d21e, 0x3fb24f, 0xd24fd0, 0xff8a1e]), -3.8, 0.5 + Math.floor(k / 4) * 0.5, -2.2 + (k % 4) * 0.4);
        // a table and chair, and your bed
        room.solid(1.2, 0.06, 0.8, 0x8a6a48, 0.9, 0.76, -0.4); [[0.4, -0.7], [1.4, -0.7], [0.4, -0.1], [1.4, -0.1]].forEach(([x, z]) => room.box(0.07, 0.74, 0.07, 0x6b4f3a, x, 0.37, z));
        room.box(0.45, 0.06, 0.45, 0x6b4f3a, 0.9, 0.46, 0.45); room.box(0.45, 0.5, 0.06, 0x6b4f3a, 0.9, 0.72, 0.66);
        if (upper) {
            // the stairs up, along the right-hand wall from by the front door: nine steps to a gap in the ceiling
            for (let k = 0; k < 9; k++) room.box(1.1, (k + 1) * 0.31, 0.28, k % 2 ? 0x8a6a48 : 0x7a5a3c, 3.7, (k + 1) * 0.155, 2.3 - k * 0.28);
            room.blocks.push({ x: 3.7, z: 1.18, hx: 0.55, hz: 1.27 });
            room.box(0.06, 0.95, 0.06, 0x4a3524, 3.13, 0.48, 2.42); room.box(0.06, 0.95, 0.06, 0x4a3524, 3.13, 2.6, 0.1);
            room.box(1.1, 0.05, 1.5, 0x242424, 3.7, 2.93, 0.5);
            room.actions.push({ x: 3.7, z: 2.85, reach: 1.0, label: 'GO UPSTAIRS', stairs: true, run: () => {
                moveTo(upperFloor(place, view));
                UI.toast(P.inside.room.hint, 4500);
            } });
        } else {
            room.solid(1.5, 0.45, 2.1, 0x8a6a4a, 3.4, 0.23, 1.3); room.box(1.4, 0.14, 2.0, 0xf2efe6, 3.4, 0.52, 1.3); room.box(1.4, 0.2, 1.3, 0x3f8a5a, 3.4, 0.62, 1.0); room.box(0.9, 0.14, 0.4, 0xffffff, 3.4, 0.66, 2.1);
        }
        if (!view) {
            // the door through to the garage, in the back wall beside the kitchen: your cars, to pick the one parked outside
            room.box(0.9, 2.1, 0.06, 0x8a8f94, -2.4, 1.05, -3.04); room.glow(0.5, 0.16, 0.04, 0xffd24a, -2.4, 2.3, -3.02);
            // the hatch in the floor by the front door: down to the lab (tech.js). A visitor can go down too.
            room.box(1.0, 0.03, 0.7, 0x2a3038, 2.2, 0.115, 2.7); room.box(0.84, 0.02, 0.54, 0x55595e, 2.2, 0.135, 2.7);
            room.glow(0.2, 0.03, 0.06, 0xff2a48, 2.2, 0.15, 2.48);
            room.actions.push({ x: 2.2, z: 2.35, reach: 0.9, hatch: true, label: mine ? 'GO DOWN TO YOUR LAB' : 'GO DOWN TO THE LAB', run: () => { const down = lab(place); moveTo(down, down.actions.find(a => a.ladder).at); UI.toast(down.hint, 6000); } });
            if (!mine) {                                                    // a visitor: it is somebody else's house
                room.hint = 'This is ' + place.guestOf + "'s house. " + (upper ? 'The stairs by the door go up to the bedrooms. ' : '') + 'The hatch in the floor by the front door goes down to the lab. E at the door to leave.';
                return finishRoom(room, () => {});
            }
            if (!upper) room.actions.push({ x: 2.3, z: 1.3, reach: 1.3, label: 'REST', run: rest });
            // (with the car parked in this house's garage, the door drives it out; otherwise it is the list of your cars)
            const inHere = () => { const g = Shop.garaged(); return !!(g && place.key && g.key === place.key); };
            room.actions.push({ x: -2.4, z: -2.1, reach: 1.1, get label() { return inHere() ? 'DRIVE OUT OF THE GARAGE' : 'OPEN YOUR GARAGE'; },
                run: () => { if (inHere()) Shop.driveOut(); else { UI.renderGarage(); document.getElementById('garage-modal').classList.add('open'); } } });
            room.hint = 'Your own house. ' + (upper ? 'The stairs by the door go up to the bedrooms. ' : 'E at the bed rests. ') + 'E at the fridge opens your food, E at the grey door in the back wall opens your garage, E at the hatch in the floor by the front door goes down to your lab. E at the door to leave.';
            room.mine = true;                                               // (your girlfriend lives here too: marry.js puts her on the sofa)
            // the bathroom door, in the left wall between the shelf and the window
            room.box(0.06, 2.1, 0.8, 0xf4f1ea, -4.24, 1.05, -0.35); room.box(0.05, 0.08, 0.08, 0xc9a23a, -4.2, 1.0, -0.05);
            room.actions.push({ x: -3.6, z: -0.2, reach: 1.0, bath: true, label: 'GO INTO THE BATHROOM', run: () => { const b = bathroom(place, () => { const r = ownHouse(place); return [r, r.actions.find(a => a.bath).at]; }); moveTo(b); UI.toast(b.hint, 5000); } });
            // the glass door to the pool, in the back wall between the kitchen counter and the fridge
            room.box(0.8, 2.1, 0.06, 0x8a8f94, 2.7, 1.05, -3.04); room.glow(0.66, 1.9, 0.04, 0x9fdcf5, 2.7, 1.05, -3.02);
            room.actions.push({ x: 2.7, z: -2.3, reach: 0.8, pool: true, label: 'GO OUT TO THE POOL', run: () => { const b = pool(place, () => { const r = ownHouse(place); return [r, r.actions.find(a => a.pool).at]; }); moveTo(b); UI.toast(b.hint, 5000); } });
            return finishRoom(room, () => {});
        }
        if (view.sell && window.Realtor) return Realtor.decorate(room, view.sell, upper, { finishRoom, stander });   // (you are the realtor here, selling it: realtor.js)
        // a viewing: the papers are on the table (E there to bid), and E anywhere else asks the realtor
        const who = Shop.realtor(), h = view.h;
        room.box(0.5, 0.02, 0.35, 0xf4f1ea, 0.9, 0.8, -0.4);
        room.actions.push({ x: 0.9, z: 0.5, reach: 1.3, label: 'BID FOR THIS HOUSE', run: () => Shop.openBid(h.key) });
        const answers = ['"They are asking ' + h.price + ' coins. Another buyer wants it too."', '"You get one bid and so do they. The higher bid gets the house."', '"Two minutes from the freeway, and so quiet at night."', '"When you are ready, the papers are on the table."'];
        let asked = 0;
        room.anywhere = { label: 'ASK ' + who.name.toUpperCase(), run: () => UI.toast(who.name + ': ' + answers[asked++ % answers.length], 4000) };
        room.hint = who.name + ' shows you round. E asks her about the house, E at the table bids for it' + (upper ? ', the stairs by the door go up to the bedrooms' : '') + '. E at the door to leave.';
        const tour = () => [
            { x: -1.0, z: 0.9, wait: 5, face: -Math.PI / 2, say: who.name + ': "This is the living room. Lots of light."' },
            { x: 1.6, z: -1.8, wait: 5, face: Math.PI, say: who.name + ': "The kitchen. Brand new, and the fridge stays."' },
            upper ? { x: 2.5, z: 2.0, wait: 5, face: Math.PI / 2, say: who.name + ': "The bedrooms are upstairs. Go on up and have a look."' }
                  : { x: 2.2, z: 0.9, wait: 5, face: Math.PI / 2, say: who.name + ': "And here is the bedroom corner. Cosy!"' }];
        return finishRoom(room, () => { walker(room, tour, 0, { loop: true, look: who.look }); });
    }
    // Upstairs in a two-storey house: the big bedroom, a child's bed, a desk. You arrive at the
    // top of the stairs (the far end of the railed-off stairwell) and go back down from there.
    function upperFloor(place, view) {
        const room = startRoom(place, 8.6, 6.2, 2.9, 0xe9e2d2, 0xa88a62, Object.assign({ noDoor: true }, HOUSE_ROOM));
        // the stairwell in the corner: a dark gap in the floor with a rail on its two open sides
        room.box(1.1, 0.02, 2.5, 0x1a1a1a, 3.7, 0.11, 1.2);
        for (let k = 0; k < 4; k++) room.box(1.1, 0.04, 0.28, 0x7a5a3c, 3.7, 0.08 - k * 0.02, 0.2 + k * 0.3);
        room.solid(0.08, 0.95, 2.6, 0x4a3524, 3.1, 0.48, 1.2); room.solid(1.2, 0.95, 0.08, 0x4a3524, 3.7, 0.48, 2.5);
        room.blocks.push({ x: 3.75, z: 1.25, hx: 0.5, hz: 1.2 });
        room.actions.push({ x: 3.7, z: -0.75, reach: 1.1, label: 'GO DOWNSTAIRS', run: () => { const down = ownHouse(place, view); moveTo(down, down.actions.find(a => a.stairs).at); } });
        // the big bed against the left wall, a lamp each side, a rug at its foot
        room.solid(2.1, 0.5, 1.9, 0x6b4a32, -3.1, 0.25, -1.1); room.box(0.12, 1.2, 2.0, 0x5a3a26, -4.15, 0.6, -1.1);
        room.box(2.0, 0.16, 1.8, 0xf4f1ea, -3.05, 0.58, -1.1); room.box(1.3, 0.2, 1.84, 0x3f6a8a, -2.75, 0.64, -1.1);
        [-1.55, -0.65].forEach(z => room.box(0.45, 0.14, 0.7, 0xffffff, -3.8, 0.73, z));
        [-2.4, 0.2].forEach(z => { room.solid(0.5, 0.55, 0.45, 0x6b4a32, -3.95, 0.28, z); room.glow(0.2, 0.26, 0.2, 0xffe2a8, -3.95, 0.72, z); });
        room.box(2.2, 0.03, 1.6, 0x7a3a3a, -0.9, 0.11, -1.1);
        if (!view && !place.guestOf) room.actions.push({ x: -1.6, z: -1.1, reach: 1.4, label: 'REST', run: rest });
        // windows front and back, a wardrobe, a desk with a screen, and a child's bed with a box of toys
        room.box(3.0, 1.5, 0.06, 0xf4f1ea, -1.2, 1.6, 3.07); room.glow(2.8, 1.3, 0.04, 0xbfe3ff, -1.2, 1.6, 3.04);
        room.box(1.8, 1.4, 0.06, 0xf4f1ea, 2.8, 1.6, -3.07); room.glow(1.6, 1.2, 0.04, 0xbfe3ff, 2.8, 1.6, -3.04);
        room.solid(1.6, 2.1, 0.6, 0x5a3a26, -0.6, 1.05, -2.75);
        room.solid(1.4, 0.75, 0.6, 0x6b4a32, 1.3, 0.375, -2.75); room.box(0.6, 0.42, 0.04, 0x111111, 1.3, 1.02, -2.95); room.glow(0.54, 0.36, 0.02, 0x7fd0ff, 1.3, 1.02, -2.92);
        room.solid(0.45, 0.48, 0.45, 0x4a3524, 1.3, 0.24, -1.95);
        room.solid(1.0, 0.4, 1.9, 0x8a6a4a, -3.65, 0.2, 2.0); room.box(0.95, 0.16, 1.8, 0xf2d21e, -3.65, 0.46, 2.0); room.box(0.7, 0.12, 0.35, 0xffffff, -3.65, 0.56, 2.7);
        room.solid(0.6, 0.4, 0.45, 0xd24f3f, -2.5, 0.2, 2.6); [0xe2362f, 0x2f6fe2, 0x3fb24f].forEach((c, k) => room.box(0.16, 0.16, 0.16, c, -2.68 + k * 0.18, 0.48, 2.6));
        room.box(0.06, 2.1, 0.9, 0xf4f1ea, -4.24, 1.05, 0.95);                                   // the bathroom door
        if (!view && !place.guestOf) room.actions.push({ x: -3.0, z: 0.9, reach: 1.2, bath: true, label: 'GO INTO THE BATHROOM', run: () => { const b = bathroom(place, () => { const r = upperFloor(place); return [r, r.actions.find(a => a.bath).at]; }); moveTo(b); UI.toast(b.hint, 5000); } });
        room.hint = 'Upstairs' + (place.guestOf ? ' in ' + place.guestOf + "'s house" : '') + ': the bedrooms. ' + (view || place.guestOf ? '' : 'E at the big bed rests. ') + 'E at the top of the stairs goes back down.';
        finishRoom(room, () => {});
        room.doorIn = room.group.localToWorld(new THREE.Vector3(3.7, 0.1, -0.75));              // (where you come up: there is no door here)
        return room;
    }
    // The bathroom of a house you own (the owner asked, Dec 2026: a toilet, a sink, and a shower
    // with a glass panel that you can go into). A small tiled room off the living room, or off
    // the bedrooms in a two-storey house; `back()` builds the room you came from again and says
    // where in it you come out. The shower is a tray in the back left corner with glass on two
    // sides and a gap to step in by: E in there runs the water for a few seconds and the screen
    // fills with steam. Your girlfriend comes in too (marry.js, `room.herSpot`) and waits at the
    // sink; she showers after you, behind the steam.
    let steam = null, showering = false, cover = null, dressing = false;
    function bathroom(place, back) {
        const room = startRoom(place, 4.2, 3.6, 2.8, 0xe6eff2, 0x9fb4bc, Object.assign({ noDoor: true }, HOUSE_ROOM));
        const WHITE = 0xf7f7f4, CHROME = 0xb9c2c8;
        // a band of darker tiles round the walls, and the door you came in by (right-hand wall)
        [-1, 1].forEach(k => { room.box(0.02, 0.12, 3.6, 0x6fa3b5, k * 2.04, 1.2, 0); room.box(4.2, 0.12, 0.02, 0x6fa3b5, 0, 1.2, k * 1.74); });
        room.box(0.06, 2.1, 0.9, 0xf4f1ea, 2.04, 1.05, 1.0); room.box(0.05, 0.08, 0.08, 0xc9a23a, 2.0, 1.0, 0.68);
        room.actions.push({ x: 1.4, z: 1.0, reach: 0.8, label: 'LEAVE THE BATHROOM', run: () => { const to = back(); moveTo(to[0], to[1]); } });
        // the toilet against the back wall
        room.solid(0.44, 0.4, 0.6, WHITE, 1.2, 0.2, -1.15); room.box(0.46, 0.04, 0.62, 0xe4e4de, 1.2, 0.42, -1.15);
        room.box(0.5, 0.42, 0.2, WHITE, 1.2, 0.66, -1.62); room.box(0.1, 0.03, 0.05, CHROME, 1.38, 0.89, -1.62);
        room.box(0.14, 0.14, 0.12, WHITE, 1.85, 0.75, -1.7);                                    // (the paper)
        room.actions.push({ x: 1.2, z: -0.45, reach: 0.7, label: 'USE THE TOILET', run: () => UI.toast('Flush! Now wash your hands.', 2500) });
        // the sink on the front wall: a cupboard, the basin, a tap and a mirror, a towel beside it
        room.solid(0.95, 0.82, 0.5, 0xf0efe8, -0.2, 0.41, 1.5); room.box(1.0, 0.05, 0.54, WHITE, -0.2, 0.845, 1.5);
        room.box(0.5, 0.02, 0.3, 0xcdd6da, -0.2, 0.875, 1.46); room.box(0.05, 0.2, 0.05, CHROME, -0.2, 0.97, 1.68); room.box(0.05, 0.04, 0.16, CHROME, -0.2, 1.06, 1.62);
        room.box(0.9, 0.95, 0.03, 0x8a8f94, -0.2, 1.65, 1.76); room.glow(0.82, 0.87, 0.02, 0xcfe8f4, -0.2, 1.65, 1.74);
        room.box(0.5, 0.03, 0.04, CHROME, -1.3, 1.25, 1.74); room.box(0.42, 0.6, 0.03, 0x3f8a5a, -1.3, 0.95, 1.72);
        room.actions.push({ x: -0.2, z: 0.85, reach: 0.7, label: 'WASH YOUR HANDS', run: () => UI.toast('You washed your hands and brushed your teeth. Sparkling!', 3000) });
        // a mat on the floor, and the shower: a tray, a head on the wall, a drain
        room.box(0.9, 0.02, 0.55, 0x3f6a8a, -0.2, 0.11, 0.3);
        room.box(1.4, 0.06, 1.6, 0xdfe5e8, -1.4, 0.13, -1.0); room.box(0.12, 0.01, 0.12, 0x55595e, -1.4, 0.165, -1.0);
        room.box(0.05, 0.9, 0.05, CHROME, -2.02, 1.7, -1.0); room.box(0.35, 0.05, 0.05, CHROME, -1.86, 2.15, -1.0); room.box(0.22, 0.05, 0.22, CHROME, -1.68, 2.1, -1.0);
        room.box(0.06, 0.12, 0.12, CHROME, -2.02, 1.15, -1.0);
        // the glass is two thin walls you cannot walk through, with the way in between them
        room.blocks.push({ x: -1.4, z: -0.2, hx: 0.7, hz: 0.02 }, { x: -0.7, z: -1.5, hx: 0.02, hz: 0.3 });
        room.box(0.04, 2.0, 0.04, CHROME, -0.7, 1.1, -0.2); room.box(0.04, 2.0, 0.04, CHROME, -0.7, 1.1, -1.2);
        let water = null;
        room.actions.push({ x: -1.4, z: -1.0, reach: 0.65, get label() { return showering ? '' : 'TAKE A SHOWER'; }, run: () => {
            if (showering) return;
            showering = true;
            if (!steam) {
                steam = document.createElement('div');
                steam.style.cssText = 'position:fixed;inset:0;z-index:40;background:radial-gradient(#ffffff,#dfeef5);color:#4a7f97;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:800;letter-spacing:0.08em;opacity:0;pointer-events:none;transition:opacity 1.2s';
                document.body.appendChild(steam);
            }
            if (water) water.visible = true;
            steam.textContent = 'Shhhhhh...'; steam.style.opacity = '0.93';
            const her = window.Marry && Marry.homeName && Marry.homeName();
            setTimeout(() => { steam.textContent = 'Nice and warm.'; }, 2500);
            setTimeout(() => {
                steam.style.opacity = '0'; showering = false;
                if (water) water.visible = false;
                UI.toast(her ? 'All clean! ' + her + ': "My turn! No peeking."' : 'All clean!', 4000);
            }, 6000);
        } });
        // your own clothes hang by the towel: E there and you change, behind the same kind of screen as she does
        room.box(0.5, 0.03, 0.04, CHROME, -1.3, 1.75, 1.74); [0x1d6fd6, 0xd2202f, 0x2f8a4f].forEach((c, k) => room.box(0.13, 0.4, 0.03, c, -1.46 + k * 0.16, 1.52, 1.72));
        room.actions.push({ x: -1.3, z: 1.05, reach: 0.55, get label() { return dressing ? '' : 'CHANGE YOUR CLOTHES'; }, run: () => {
            if (dressing) return;
            dressing = true;
            if (!cover) {
                cover = document.createElement('div');
                cover.style.cssText = 'position:fixed;inset:0;z-index:40;background:#3f6a8a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font-size:1.8rem;font-weight:800;letter-spacing:0.05em;opacity:0;pointer-events:none;transition:opacity 0.5s';
                document.body.appendChild(cover);
            }
            const o = Walk.wearNext(), her = window.Marry && Marry.homeName && Marry.homeName();
            cover.textContent = 'You grab the pants and put them on...'; cover.style.opacity = '1';
            setTimeout(() => { cover.textContent = '...then the top, and put it on.'; }, 1500);
            setTimeout(() => { cover.style.opacity = '0'; dressing = false; UI.toast('You are wearing ' + o.name + ' now.' + (her ? ' ' + her + ': "Looks good on you!"' : ''), 4500); }, 3000);
        } });
        room.herSpot = { x: 0.75, z: 0.95, yaw: 0, change: true, lines: ['"I am just doing my hair."', '"You first. Do not use all the hot water!"', '"I love our bathroom."', '"Did you brush your teeth?"'] };
        room.mine = true;
        room.hint = 'The bathroom: the shower is behind the glass in the corner (step in from the side), with the toilet and the sink. E at the door goes back.';
        finishRoom(room, () => {
            // the glass and the water are see-through, so they are meshes of their own, added after the merge
            const glass = new THREE.MeshBasicMaterial({ color: 0xbfe6f5, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
            const pane = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.0, d), glass); m.position.set(x, 1.1, z); room.group.add(m); };
            pane(1.4, 0.03, -1.4, -0.2); pane(0.03, 0.6, -0.7, -1.5);
            water = new THREE.Group(); water.visible = false;
            const wet = new THREE.MeshBasicMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.55, depthWrite: false });
            for (let k = 0; k < 14; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.9, 0.012), wet); m.position.set(-1.68 + Math.cos(k * 2.4) * 0.09 * (1 + k % 3), 1.12, -1.0 + Math.sin(k * 2.4) * 0.09 * (1 + k % 3)); m.rotation.z = -0.1; water.add(m); }
            room.group.add(water);
        });
        room.doorIn = room.group.localToWorld(new THREE.Vector3(1.4, 0.1, 1.0));
        return room;
    }
    // The pool of a house you own (the owner asked, Dec 2026): a pool house through the glass
    // door at the back of the living room. The room's real floor is the bottom of the pool; a
    // deck 0.9 m high is built over all the rest of it, and since a walker always stands on the
    // room's one floor, it is the eyes that go up and down (`room.eye`, eased in `tick`): up on
    // the deck, down to just over the water in the pool. So you walk off the edge and are in.
    const POOL = { x0: -3.5, x1: 3.5, z0: -2.5, z1: 1.5, deck: 0.9, water: 0.78 };
    function pool(place, back) {
        const W = 12, D = 9, K = POOL.deck;
        const room = startRoom(place, W, D, 5, 0xdfeef2, 0x7fd4ee, { noDoor: true, below: HOUSE_ROOM.below, lamps: [[-3, 0], [3, 0]], lampReach: 16 });
        const TILE = 0xe9e2d2, WOOD = 0x8a6a48;
        // the deck: four slabs round the pool, with a darker edge stone and blue tiles down the pool's sides
        room.box(W / 2 + POOL.x0, K, D, TILE, (POOL.x0 - W / 2) / 2, K / 2 + 0.1, 0); room.box(W / 2 - POOL.x1, K, D, TILE, (POOL.x1 + W / 2) / 2, K / 2 + 0.1, 0);
        room.box(POOL.x1 - POOL.x0, K, D / 2 + POOL.z0, TILE, 0, K / 2 + 0.1, (POOL.z0 - D / 2) / 2); room.box(POOL.x1 - POOL.x0, K, D / 2 - POOL.z1, TILE, 0, K / 2 + 0.1, (POOL.z1 + D / 2) / 2);
        [POOL.z0 - 0.15, POOL.z1 + 0.15].forEach(z => room.box(POOL.x1 - POOL.x0 + 0.6, 0.04, 0.3, 0xb9b2a2, 0, K + 0.12, z));
        [POOL.x0 - 0.15, POOL.x1 + 0.15].forEach(x => room.box(0.3, 0.04, POOL.z1 - POOL.z0, 0xb9b2a2, x, K + 0.12, (POOL.z0 + POOL.z1) / 2));
        for (let x = POOL.x0 + 1; x < POOL.x1; x += 1) room.box(0.05, 0.012, POOL.z1 - POOL.z0, 0x5fbfe0, x, 0.115, (POOL.z0 + POOL.z1) / 2);   // (lines on the bottom)
        // the steps down into the shallow end, a ladder at the other, and a diving board over the deep end
        for (let k = 0; k < 3; k++) room.box(0.3, K - (k + 1) * 0.22, 1.4, 0xcfe9f2, POOL.x0 + 0.15 + k * 0.3, (K - (k + 1) * 0.22) / 2 + 0.1, 0.6);
        [-0.25, 0.25].forEach(dz => room.box(0.05, 0.9, 0.05, 0xb9c2c8, POOL.x1 - 0.05, K + 0.3, -1.8 + dz));
        room.box(1.9, 0.07, 0.5, 0x3f8a5a, POOL.x1 - 0.2, K + 0.45, -0.4); room.box(0.3, 0.4, 0.4, 0x8a8f94, POOL.x1 + 0.55, K + 0.25, -0.4);
        room.actions.push({ x: POOL.x1 + 0.9, z: -0.4, reach: 0.9, label: 'DIVE IN', run: () => { const w = room.group.localToWorld(new THREE.Vector3(POOL.x1 - 1.6, 0.1, -0.4)); Walk.pos.x = w.x; Walk.pos.z = w.z; UI.toast('SPLASH!', 2000); } });
        // on the deck (everything there stands 0.9 up): two sun loungers with a little table, a parasol, plants, a ball, towels on a rail
        const up = (w, h, d, c, x, y, z) => room.box(w, h, d, c, x, K + 0.1 + y, z);
        [-4.3, -2.6].forEach(x => { room.blocks.push({ x, z: 3.2, hx: 0.35, hz: 0.95 }); up(0.7, 0.3, 1.9, 0xf2efe6, x, 0.15, 3.2); up(0.7, 0.5, 0.12, 0xf2efe6, x, 0.45, 4.05); up(0.6, 0.05, 1.2, 0x2f8fd0, x, 0.33, 3.0); });
        up(0.4, 0.4, 0.4, WOOD, -3.45, 0.2, 3.6); up(0.1, 0.16, 0.1, 0xffb03a, -3.45, 0.48, 3.6);
        up(0.06, 2.3, 0.06, 0x6b4f3a, -3.45, 1.15, 4.1); room.shape(new THREE.ConeGeometry(1.6, 0.5, 8), 0xff5f4a, -3.45, K + 0.1 + 2.5, 4.1);
        room.actions.push({ x: -3.45, z: 2.5, reach: 1.0, label: 'LIE IN THE SUN', run: () => UI.toast('You lie back on the lounger. Ahh.', 3000) });
        [[-5.4, -3.9], [5.4, -3.9], [5.4, 3.9]].forEach(([x, z]) => { room.blocks.push({ x, z, hx: 0.3, hz: 0.3 }); up(0.5, 0.5, 0.5, 0xb5651d, x, 0.25, z); room.shape(new THREE.SphereGeometry(0.55, 8, 6), 0x3f9a4f, x, K + 0.1 + 1.0, z); });
        room.shape(new THREE.SphereGeometry(0.28, 10, 8), 0xff3a3a, 2.2, K + 0.38, 3.0);
        up(1.6, 0.04, 0.04, 0xb9c2c8, 3.6, 1.1, -4.38); [0x2f8fd0, 0xffd24a, 0xff5fa2].forEach((c, k) => up(0.4, 0.7, 0.04, c, 3.1 + k * 0.5, 0.75, -4.36));
        // big windows full of sky along the back and the left, and the door back into the house (right-hand wall)
        room.glow(9, 2.6, 0.04, 0xbfe9ff, 0, K + 2.2, -D / 2 + 0.07); room.glow(0.04, 2.6, 6, 0xbfe9ff, -W / 2 + 0.07, K + 2.2, 0);
        room.box(0.06, 2.1, 0.9, 0x8a8f94, W / 2 - 0.08, K + 1.15, 2.2); room.glow(0.04, 1.9, 0.76, 0xfff0c8, W / 2 - 0.1, K + 1.15, 2.2);
        room.actions.push({ x: W / 2 - 1.0, z: 2.2, reach: 0.9, label: 'GO BACK INTO THE HOUSE', run: () => { const to = back(); moveTo(to[0], to[1]); } });
        const inPool = () => { const l = room.group.worldToLocal(Walk.pos.clone()); return l.x > POOL.x0 && l.x < POOL.x1 && l.z > POOL.z0 && l.z < POOL.z1; };
        let wet = false, eye = 1.5 + K, t = 0;
        room.eye = eye;
        room.tick = (dt) => {
            const now = inPool();
            if (now && !wet) UI.toast('Splash! You are in the pool. Walk about to swim.', 3000);
            wet = now; t += dt;
            eye += ((now ? POOL.water + 0.42 + Math.sin(t * 2.2) * 0.04 : 1.5 + K) - eye) * Math.min(1, dt * 5);
            room.eye = eye;
            if (room.her) room.her.position.y = POOL.water - 1.18 + Math.sin(t * 1.7) * 0.05;   // (she floats, the water up to her shoulders)
        };
        room.pool = true;
        room.herSpot = { x: -1.6, z: -0.8, yaw: 0.6, reach: 1.3, swim: true, lines: ['The water is so warm! Come in.', 'Race you to the other end!', 'I love our pool.', 'Watch out, I am going to splash you!'] };
        room.mine = true;
        room.hint = 'Your pool. Walk off the edge to get in and swim, or E on the diving board. E at the door on the right goes back into the house.';
        finishRoom(room, () => {
            // the water is see-through: a sheet of its own, added after the merge
            const water = new THREE.Mesh(new THREE.PlaneGeometry(POOL.x1 - POOL.x0, POOL.z1 - POOL.z0), new THREE.MeshBasicMaterial({ color: 0x2fb4ea, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
            water.rotation.x = -Math.PI / 2; water.position.set(0, POOL.water + 0.1, (POOL.z0 + POOL.z1) / 2); room.group.add(water);
        });
        room.doorIn = room.group.localToWorld(new THREE.Vector3(W / 2 - 1.0, 0.1, 2.2));
        return room;
    }
    function enterViewing(view) {
        const plan = view.plan;
        const place = { kind: 'viewing', name: 'HOUSE FOR SALE', p: plan.p.clone(), centre: plan.centre.clone(), yaw: view.city.heading + plan.facing * Math.PI / 2, floors: plan.floors };
        const room = ownHouse(place, view);
        P.inside = { place, room };
        Walk.enterRoom(room);
        UI.toast(view.h.address + ', asking ' + view.h.price + ' coins. ' + room.hint, 6000);
    }
    // into another player's house (multiplayer): they are told you have come in
    function enterFriend(friend) {
        const plan = friend.plan;
        const place = { kind: 'visit', name: friend.name + "'S HOUSE", guestOf: friend.name, guestId: friend.id, p: plan.p.clone(), centre: plan.centre.clone(), yaw: friend.city.heading + plan.facing * Math.PI / 2, floors: plan.floors, key: plan.key };
        const room = ownHouse(place);
        P.inside = { place, room };
        Walk.enterRoom(room);
        UI.toast(room.hint, 6000);
        if (window.Multiplayer && Multiplayer.tell) Multiplayer.tell(friend.id, 'I came into your house!');
    }
    function enterHome(home) {
        const plan = home.plan;
        const place = { kind: 'home', name: 'YOUR HOUSE', p: plan.p.clone(), centre: plan.centre.clone(), yaw: home.city.heading + plan.facing * Math.PI / 2, floors: plan.floors, key: plan.key };
        const room = ownHouse(place);
        P.inside = { place, room };
        Walk.enterRoom(room);
        UI.toast('Home: ' + home.o.address + '. ' + room.hint, 5000);
    }

    // ---------- an apartment ----------
    function apartment(place) {
        const room = startRoom(place, 8, 7, 3, 0xe6e0d4, 0x9a7a55);
        // the living room: a sofa facing the TV, a rug between them
        room.box(2.6, 0.03, 2.0, 0x7a3a3a, -1.9, 0.11, 0.9);
        room.solid(2.2, 0.42, 0.9, 0x55708a, -1.9, 0.21, 2.6); room.box(2.2, 0.9, 0.22, 0x4a6278, -1.9, 0.45, 3.1);
        room.solid(1.6, 0.5, 0.4, 0x4a3524, -1.9, 0.25, -0.9);
        room.box(1.3, 0.75, 0.06, 0x111111, -1.9, 0.95, -0.9); room.glow(1.2, 0.66, 0.02, 0x7fb4ff, -1.9, 0.95, -0.86);
        // a window in the left wall (the daylight is a glowing pane), a shelf of books beside it
        room.box(0.06, 1.5, 2.0, 0xf4f1ea, -3.93, 1.6, 1.2); room.glow(0.04, 1.3, 1.8, 0xbfe3ff, -3.9, 1.6, 1.2);
        room.solid(0.4, 1.8, 1.4, 0x6b4a32, -3.75, 0.9, -1.6);
        [0.35, 0.85, 1.35].forEach(y => { for (let z = -2.2; z < -1.05; z += 0.13) room.box(0.3, rnd(0.3, 0.42), 0.1, pick([0x7a2f2f, 0x2f4f7a, 0x3f6a3f, 0x8a6a2f, 0xd9cdb4]), -3.7, y + 0.2, z); });
        // the kitchen along the back wall: counter, stove, fridge
        room.solid(3.4, 0.9, 0.65, 0xf0efe8, 1.2, 0.45, -3.1); room.box(3.5, 0.05, 0.7, 0x2f2f2f, 1.2, 0.93, -3.1);
        room.box(0.6, 0.02, 0.5, 0x111111, 0.4, 0.97, -3.1); room.box(0.5, 0.25, 0.3, 0xc9ccd0, 2.2, 1.08, -3.15);
        room.solid(0.8, 1.9, 0.75, 0xdfe3e6, 3.5, 0.95, -3.05);
        // a table with two chairs, and the bed in the corner by the door
        room.solid(1.3, 0.06, 0.9, 0x8a6a48, 1.3, 0.76, -0.6); [[0.75, -0.95], [1.85, -0.95], [0.75, -0.25], [1.85, -0.25]].forEach(([x, z]) => room.box(0.07, 0.74, 0.07, 0x6b4f3a, x, 0.37, z));
        [[-1, 0.3], [1, -1.5]].forEach(([s, z]) => { room.box(0.45, 0.06, 0.45, 0x6b4f3a, 1.3, 0.46, z); room.box(0.45, 0.5, 0.06, 0x6b4f3a, 1.3, 0.72, z + s * 0.2); });
        room.solid(1.5, 0.45, 2.1, 0x8a6a4a, 3.1, 0.23, 2.2); room.box(1.4, 0.14, 2.0, 0xf2efe6, 3.1, 0.52, 2.2); room.box(1.4, 0.2, 1.3, 0x3a5a8a, 3.1, 0.62, 1.9); room.box(0.9, 0.14, 0.4, 0xffffff, 3.1, 0.66, 3.0);
        const hello = ['"Oh, hello! Are you the new neighbour?"', '"Make yourself at home."', '"Nice car out front. Is it yours?"', '"Careful on the freeway, they drive fast out there."'];
        room.actions.push({ x: 1.2, z: -1.9, reach: 2.0, label: 'SAY HELLO', run: () => UI.toast(pick(hello), 3000) });
        room.hint = 'Somebody lives here. E near them says hello. E at the door to leave.';
        // whoever lives here potters between the kitchen and the table
        const pottering = () => [{ x: 1.0, z: -2.3, wait: rnd(3, 6), face: Math.PI }, { x: 2.6, z: -2.3, wait: rnd(2, 4), face: Math.PI }, { x: 2.3, z: -0.6, wait: rnd(2, 5), face: -Math.PI / 2 }];
        return finishRoom(room, () => {
            stander(room, -1.9, 2.55, Math.PI, null, true);                      // on the sofa, watching TV
            walker(room, pottering, 0, { loop: true });
        });
    }

    // ---------- the Tech Museum ----------
    // (world.js builds the outside, beside Highway 236, and lists its door in Places.extra.)
    // Three floors, each one big hall of 44 x 30 m built on its own when you get to it, like a
    // hotel's lobby and room: 1 how machines work, 2 the art gallery, 3 how the Bay Area was
    // built. The stairs are in the two back corners. Every exhibit stands in a slot: against a
    // wall or on the island in the middle, 5 m wide and 3 deep, facing the aisle that runs
    // round the hall (a rectangle, RX by RZ from the middle). E in front of one reads its
    // label. Visitors walk round the aisle from one exhibit to the next and stand and look.
    const MUSEUM = { W: 44, D: 30, H: [6, 5.6, 5.2], RX: 16, RZ: 9 };       // (a different height each: a room's id is made from its size)
    const FLOORS = ['HOW MACHINES WORK', 'THE ART GALLERY', 'HOW THE BAY AREA WAS BUILT'];
    // where a slot is, where you stand on the aisle to look at it (`at`), which way the exhibit
    // is turned to face you there, and how far behind its middle the wall is (`wall`)
    const SLOT = {
        back: (x) => ({ x, z: -12.3, at: { x, z: -MUSEUM.RZ }, turn: 0, wall: 2.63 }),
        left: (z) => ({ x: -19.5, z, at: { x: -MUSEUM.RX, z }, turn: Math.PI / 2, wall: 2.43 }),
        right: (z) => ({ x: 19.5, z, at: { x: MUSEUM.RX, z }, turn: -Math.PI / 2, wall: 2.43 }),
        midBack: (x) => ({ x, z: -5.2, at: { x, z: -MUSEUM.RZ }, turn: Math.PI }),
        midFront: (x) => ({ x, z: 5.2, at: { x, z: MUSEUM.RZ }, turn: 0 }),
        middle: () => ({ x: 0, z: 0, at: { x: 0, z: MUSEUM.RZ }, view: { x: 0, z: 4.6 }, turn: 0, big: true })
    };
    // the corners of the aisle you pass going from one spot on it to another, the short way round
    function roundAisle(a, b) {
        const RX = MUSEUM.RX, RZ = MUSEUM.RZ, all = 4 * (RX + RZ);
        const along = (p) => p.z <= -RZ + 0.01 ? p.x + RX : p.x >= RX - 0.01 ? 2 * RX + p.z + RZ : p.z >= RZ - 0.01 ? 3 * RX + 2 * RZ - p.x : 4 * RX + 3 * RZ - p.z;
        const corners = [{ t: 0, x: -RX, z: -RZ }, { t: 2 * RX, x: RX, z: -RZ }, { t: 2 * RX + 2 * RZ, x: RX, z: RZ }, { t: 4 * RX + 2 * RZ, x: -RX, z: RZ }];
        const ta = along(a), ahead = (along(b) - ta + all) % all, dir = ahead <= all / 2 ? 1 : -1, span = dir === 1 ? ahead : all - ahead;
        return corners.map(c => ({ c, d: ((c.t - ta) * dir + all) % all })).filter(o => o.d > 0.01 && o.d < span - 0.01).sort((p, q) => p.d - q.d).map(o => ({ x: o.c.x, z: o.c.z }));
    }
    // An exhibit's parts are put into a group of its own, standing on its plinth and turned to
    // face the aisle, so every model is written as if you looked at it from +z.
    function standOf(room, slot, y) {
        const e = new THREE.Group(); e.position.set(slot.x, y, slot.z); e.rotation.y = slot.turn; room.group.add(e);
        const part = (geom, color, x, yy, z, rot, mat) => { const m = new THREE.Mesh(geom, mat || paint); m.userData.color = lin(color); m.position.set(x, yy, z); if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0); e.add(m); return m; };
        const glowOf = (color) => glows[color] || (glows[color] = new THREE.MeshBasicMaterial({ color: lin(color) }));
        return {
            group: e,
            box: (w, h, d, c, x, yy, z, rot) => part(new THREE.BoxGeometry(w, h, d), c, x, yy, z, rot),
            cyl: (r1, r2, h, c, x, yy, z, rot) => part(new THREE.CylinderGeometry(r1, r2, h, 14), c, x, yy, z, rot),
            ball: (r, c, x, yy, z) => part(new THREE.SphereGeometry(r, 14, 10), c, x, yy, z),
            cone: (r, h, c, x, yy, z, rot) => part(new THREE.ConeGeometry(r, h, 14), c, x, yy, z, rot),
            glow: (w, h, d, c, x, yy, z, rot) => part(new THREE.BoxGeometry(w, h, d), c, x, yy, z, rot, glowOf(c)),
            // a thin bar from one point to another in the x-y plane (a cable, a strut)
            beam: function (x1, y1, x2, y2, z, c, thick) { return this.box(Math.hypot(x2 - x1, y2 - y1), thick || 0.03, thick || 0.03, c, (x1 + x2) / 2, (y1 + y2) / 2, z, [0, 0, Math.atan2(y2 - y1, x2 - x1)]); }
        };
    }
    // something on a plinth, with its label on a little stand at the front corner
    function exhibit(room, slot, name, text, build) {
        const turned = Math.abs(Math.sin(slot.turn)) > 0.5, w = slot.big ? 8 : 5, d = slot.big ? 5 : 3;
        room.solid(turned ? d : w, 0.4, turned ? w : d, 0x2c3138, slot.x, 0.2, slot.z);
        const k = standOf(room, slot, 0.4);
        build(k);
        k.box(0.07, 0.9, 0.07, 0x55595e, w / 2 - 0.5, 0.05, d / 2 + 0.45);
        k.box(0.62, 0.04, 0.42, 0xf4f1ea, w / 2 - 0.5, 0.52, d / 2 + 0.45, [0.5, 0, 0]);
        const view = slot.view || slot.at;
        room.actions.push({ x: view.x, z: view.z, reach: slot.big ? 2.6 : 1.9, label: 'READ ABOUT ' + name.toUpperCase(), run: () => UI.toast(name + '. ' + text, 9000) });
        room.spots.push({ at: slot.at, view, face: slot.turn + Math.PI });
    }
    // a picture on the wall behind a slot, or on a screen of its own for a slot on the island
    const ART = {};
    function hang(room, slot, key, name, text, draw) {
        const dx = Math.sin(slot.turn), dz = Math.cos(slot.turn);            // toward whoever is looking
        const back = slot.wall !== undefined ? -slot.wall : 0.19;
        if (slot.wall === undefined) room.solid(Math.abs(dz) > 0.5 ? 5.4 : 0.3, 3.9, Math.abs(dz) > 0.5 ? 0.3 : 5.4, 0xdcd6c8, slot.x, 1.95, slot.z);
        const mat = ART[key] || (ART[key] = new THREE.MeshBasicMaterial({ map: Tex.textCanvas(384, 256, draw) }));
        const k = standOf(room, { x: slot.x + dx * back, z: slot.z + dz * back, turn: slot.turn }, 0);
        k.box(3.9, 2.7, 0.08, 0x3a2a1c, 0, 2.45, 0);                         // the frame
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), mat); pic.position.set(0, 2.45, 0.05); k.group.add(pic);
        k.box(0.5, 0.16, 0.03, 0xf4f1ea, 2.35, 1.5, 0.02);                   // the little card beside it
        if (slot.wall === undefined) {                                        // a screen of its own shows the picture on its other side too
            const o = standOf(room, { x: slot.x - dx * back, z: slot.z - dz * back, turn: slot.turn + Math.PI }, 0);
            o.box(3.9, 2.7, 0.08, 0x3a2a1c, 0, 2.45, 0);
            const twin = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), mat); twin.position.set(0, 2.45, 0.05); o.group.add(twin);
        }
        const view = { x: slot.x + dx * (back + 2.6), z: slot.z + dz * (back + 2.6) };
        room.actions.push({ x: view.x, z: view.z, reach: 2.1, label: 'READ ABOUT ' + name.toUpperCase(), run: () => UI.toast(name + '. ' + text, 9000) });
        room.spots.push({ at: slot.at, view, face: slot.turn + Math.PI });
    }
    // the same numbers every time, so a picture is the same picture for everybody
    const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const PICTURES = [
        ['Sunset over the Bay', 'Painted outdoors in one evening, wet paint on wet paint, before the light went. The streaks on the water were pulled with the edge of a knife.', (c, w, h) => {
            const g = c.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, '#3a2a6a'); g.addColorStop(0.6, '#e2603a'); g.addColorStop(1, '#ffd070'); c.fillStyle = g; c.fillRect(0, 0, w, h);
            c.fillStyle = '#fff2b0'; c.beginPath(); c.arc(w * 0.62, h * 0.55, 30, 0, 7); c.fill();
            c.fillStyle = '#1d2a4a'; c.fillRect(0, h * 0.6, w, h * 0.4);
            const r = dice(3); c.fillStyle = 'rgba(255,190,110,0.7)'; for (let i = 0; i < 40; i++) c.fillRect(w * 0.62 - 60 + r() * 120, h * 0.62 + r() * h * 0.36, 10 + r() * 40, 2);
            c.fillStyle = '#16203a'; c.beginPath(); c.moveTo(0, h * 0.6); c.quadraticCurveTo(w * 0.2, h * 0.42, w * 0.42, h * 0.6); c.fill(); }],
        ['Night Freeway', 'The painter sat on a bridge over the road with the shutter of a camera open, then copied the trails of light: red going away, white coming.', (c, w, h) => {
            c.fillStyle = '#070b18'; c.fillRect(0, 0, w, h); const r = dice(8);
            c.fillStyle = '#fff'; for (let i = 0; i < 60; i++) c.fillRect(r() * w, r() * h * 0.45, 1.5, 1.5);
            for (let i = 0; i < 26; i++) { const red = i % 2, x = w / 2 + (red ? 1 : -1) * (20 + r() * 170); c.strokeStyle = red ? 'rgba(255,60,40,0.8)' : 'rgba(255,245,210,0.8)'; c.lineWidth = 1 + r() * 3; c.beginPath(); c.moveTo(w / 2 + (red ? 4 : -4), h * 0.48); c.lineTo(x, h); c.stroke(); } }],
        ['Blue Squares', 'Each square is one thin coat of see-through paint. Where two overlap the blue is twice as deep, and the painter never mixed a darker blue at all.', (c, w, h) => {
            c.fillStyle = '#efe8d8'; c.fillRect(0, 0, w, h); const r = dice(21);
            for (let i = 0; i < 26; i++) { c.fillStyle = 'rgba(' + Math.round(20 + r() * 50) + ',' + Math.round(80 + r() * 80) + ',' + Math.round(170 + r() * 80) + ',0.42)'; const s = 40 + r() * 90; c.fillRect(r() * (w - s), r() * (h - s), s, s); } }],
        ['The Red Bridge', 'Painted from a boat in the fog. The towers were done last, in one go, with a wide flat brush loaded with red.', (c, w, h) => {
            const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#c9d2d8'); g.addColorStop(1, '#8fa0aa'); c.fillStyle = g; c.fillRect(0, 0, w, h);
            c.fillStyle = '#5d7786'; c.fillRect(0, h * 0.74, w, h * 0.26);
            c.strokeStyle = '#c0392b'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, h * 0.5); c.quadraticCurveTo(w * 0.14, h * 0.5, w * 0.28, h * 0.2); c.quadraticCurveTo(w * 0.5, h * 0.78, w * 0.72, h * 0.2); c.quadraticCurveTo(w * 0.86, h * 0.5, w, h * 0.5); c.stroke();
            c.fillStyle = '#c0392b'; [0.28, 0.72].forEach(x => { c.fillRect(w * x - 9, h * 0.18, 6, h * 0.58); c.fillRect(w * x + 3, h * 0.18, 6, h * 0.58); [0.26, 0.38, 0.5].forEach(y => c.fillRect(w * x - 9, h * y, 18, 5)); });
            c.fillRect(0, h * 0.6, w, 7); c.fillStyle = 'rgba(230,236,240,0.55)'; c.fillRect(0, h * 0.3, w, h * 0.16); }],
        ['Hills in June', 'Five layers, the farthest hill first and palest. Each layer had to dry for a day before the next went over it.', (c, w, h) => {
            c.fillStyle = '#cfe6f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; [[80, 50], [250, 36], [320, 70]].forEach(([x, y]) => { c.beginPath(); c.ellipse(x, y, 34, 11, 0, 0, 7); c.fill(); });
            ['#a9c98a', '#8fb86a', '#c9b85a', '#6f9a4a', '#4f7a3a'].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, h * (0.42 + i * 0.11) + Math.sin(x * 0.02 + i * 1.7) * 18); c.lineTo(w, h); c.fill(); }); }],
        ['Portrait of a Robot', 'The robot sat very still for it, which robots are good at. Its eyes are two coats of yellow over white so that they seem to be lit.', (c, w, h) => {
            c.fillStyle = '#2f8a8a'; c.fillRect(0, 0, w, h); c.fillStyle = '#b9c2cc'; c.fillRect(w / 2 - 70, 60, 140, 120); c.fillRect(w / 2 - 40, 180, 80, 76); c.fillRect(w / 2 - 4, 26, 8, 36);
            c.fillStyle = '#e2362f'; c.beginPath(); c.arc(w / 2, 24, 9, 0, 7); c.fill();
            c.fillStyle = '#fff'; [-32, 32].forEach(x => { c.beginPath(); c.arc(w / 2 + x, 104, 20, 0, 7); c.fill(); }); c.fillStyle = '#ffd24a'; [-32, 32].forEach(x => { c.beginPath(); c.arc(w / 2 + x, 104, 13, 0, 7); c.fill(); });
            c.fillStyle = '#3a4048'; for (let i = 0; i < 6; i++) c.fillRect(w / 2 - 42 + i * 15, 142, 9, 22); }],
        ['Circuit', 'Real gold leaf, laid on in strips thinner than a hair and rubbed down with a soft brush. It is a drawing of the inside of a radio.', (c, w, h) => {
            c.fillStyle = '#10301f'; c.fillRect(0, 0, w, h); const r = dice(5); c.strokeStyle = '#e2b84a'; c.fillStyle = '#e2b84a'; c.lineWidth = 3;
            for (let i = 0; i < 22; i++) { let x = 20 + Math.round(r() * 17) * 20, y = 20 + Math.round(r() * 10) * 20; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 4; k++) { if (k % 2) y += (r() < 0.5 ? -1 : 1) * 40; else x += (r() < 0.5 ? -1 : 1) * 60; c.lineTo(x, y); } c.stroke(); c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); } }],
        ['Waves', 'One brush, one blue, and the same curve of the wrist four hundred times. It took a morning to paint and a year to learn.', (c, w, h) => {
            c.fillStyle = '#e8f1f6'; c.fillRect(0, 0, w, h); c.lineWidth = 4;
            for (let y = 16, row = 0; y < h + 20; y += 22, row++) { c.strokeStyle = row % 2 ? '#2f6fd0' : '#1b3a8a'; for (let x = (row % 2) * 22 - 22; x < w + 22; x += 44) { c.beginPath(); c.arc(x, y, 22, Math.PI, 0); c.stroke(); } } }],
        ['City Lights', 'Every window is a dot from the wrong end of the brush. There are 1,204 of them; the painter counted.', (c, w, h) => {
            c.fillStyle = '#0c1226'; c.fillRect(0, 0, w, h); const r = dice(13);
            for (let x = 0; x < w;) { const bw = 22 + r() * 30, bh = 60 + r() * 130; c.fillStyle = '#18203a'; c.fillRect(x, h * 0.82 - bh, bw, bh); c.fillStyle = '#ffd87a'; for (let yy = h * 0.82 - bh + 6; yy < h * 0.82 - 6; yy += 9) for (let xx = x + 4; xx < x + bw - 4; xx += 7) if (r() < 0.45) c.fillRect(xx, yy, 3, 4); x += bw + 3; }
            c.fillStyle = '#0a1020'; c.fillRect(0, h * 0.82, w, h * 0.18); c.fillStyle = 'rgba(255,216,122,0.35)'; for (let i = 0; i < 70; i++) c.fillRect(r() * w, h * 0.84 + r() * h * 0.14, 2, 6); }],
        ['Rain on Glass', 'Painted on a sheet of glass from the back, so the last thing you see, the drops, was the first thing painted.', (c, w, h) => {
            const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#6a7f92'); g.addColorStop(0.5, '#93a6b4'); g.addColorStop(1, '#4f6274'); c.fillStyle = g; c.fillRect(0, 0, w, h); const r = dice(34);
            for (let i = 0; i < 9; i++) { c.fillStyle = ['rgba(255,200,120,0.25)', 'rgba(255,90,70,0.22)', 'rgba(140,220,255,0.22)'][i % 3]; c.beginPath(); c.arc(r() * w, r() * h, 20 + r() * 34, 0, 7); c.fill(); }
            for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * h, l = 10 + r() * 50; c.strokeStyle = 'rgba(235,245,255,0.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 2, y + l); c.stroke(); c.fillStyle = 'rgba(245,250,255,0.75)'; c.beginPath(); c.arc(x + 2, y + l, 2.6, 0, 7); c.fill(); } }]
    ];
    const BAY_MAP = (c, w, h) => {                                         // a plan of the roads, north at the top
        c.fillStyle = '#e9e2cf'; c.fillRect(0, 0, w, h); c.fillStyle = '#7fb4d8'; c.fillRect(150, 30, 70, 200); c.fillRect(150, 30, 150, 26);
        c.lineWidth = 4; c.lineCap = 'round';
        const road = (col, pts) => { c.strokeStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
        road('#3a6ea8', [[130, 40], [130, 236]]); road('#3a6ea8', [[240, 60], [240, 215], [140, 236]]); road('#3a6ea8', [[130, 40], [100, 18], [240, 18], [240, 60]]);
        road('#3a6ea8', [[240, 30], [320, 30]]); road('#3a6ea8', [[300, 30], [300, 80]]); road('#d2542a', [[240, 150], [300, 150], [300, 80]]);
        road('#8a8478', [[130, 70], [240, 70]]); road('#8a8478', [[130, 120], [240, 120]]); road('#8a8478', [[130, 180], [240, 180]]);
        c.fillStyle = '#d2542a'; c.beginPath(); c.arc(300, 118, 7, 0, 7); c.fill();
        c.fillStyle = '#222'; c.font = 'bold 13px Helvetica, Arial'; c.fillText('YOU ARE HERE', 262, 104); c.fillText('236', 262, 165); c.fillText('101', 100, 140); c.fillText('880', 246, 200); c.fillText('San Ramon', 306, 70); c.fillText('San Francisco', 24, 62); c.fillText('San Jose', 60, 244);
    };
    const boards = {};
    // a name board: white letters on a dark plate with a coloured line under them
    function nameBoard(title, line, wide) {
        return boards[title] || (boards[title] = new THREE.MeshBasicMaterial({ map: Tex.textCanvas(wide, 96, (c, w, h) => { c.fillStyle = '#131d29'; c.fillRect(0, 0, w, h); c.fillStyle = line; c.fillRect(0, h - 8, w, 8); c.fillStyle = '#fff'; c.font = 'bold 54px Helvetica, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, w / 2, h / 2 - 2); }) }));
    }
    // The museum shop (tech.js): a counter in the front corner of floor 1, to the right as you
    // come in. Vials of intense blood glow in the glass case; E at the counter opens the shop.
    function museumShop(room) {
        const x = 16, z = 12.6;
        room.solid(4.4, 1.05, 1, 0x20262e, x, 0.53, z); room.box(4.6, 0.06, 1.2, 0xb81d3a, x, 1.08, z);
        room.box(1.6, 0.34, 0.7, 0xdfe9ee, x - 1.1, 1.28, z);                                   // the glass case
        for (let k = 0; k < 5; k++) { room.box(0.09, 0.2, 0.09, 0xf4f1ea, x - 1.6 + k * 0.25, 1.24, z); room.glow(0.07, 0.12, 0.07, 0xff2a48, x - 1.6 + k * 0.25, 1.22, z + 0.2); }
        room.box(0.4, 0.3, 0.35, 0x33373d, x + 1.5, 1.26, z);                                   // the till
        // shelves on the wall behind, with boxes of things for a lab
        room.solid(4.4, 2.6, 0.4, 0x4a3524, x, 1.3, 14.7);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) room.box(0.42, 0.4, 0.3, pick([0x2f6fe2, 0xf5a21e, 0x3fb24f, 0xd24fd0, 0xdfe3e8, 0xe2362f]), x - 1.8 + k * 0.6, 0.55 + r * 0.8, 14.45);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.62), nameBoard('MUSEUM SHOP', '#ff2a48', 680)); sign.position.set(x, 3.1, 14.4); sign.rotation.y = Math.PI; room.group.add(sign);
        room.actions.push({ x, z: 11.2, reach: 1.9, label: 'MUSEUM SHOP', run: () => Tech.open() });
    }

    // ---------- your lab ----------
    // Under a house you own, in both game modes (tech.js): down the hatch by the front door.
    // The bullet maker stands in the middle of the back bench from the start and turns a vial
    // of intense blood into intense bullets. Round it, each on its own place on a bench, stand
    // the lab things bought at the museum shop; a place whose thing is not bought yet is marked
    // out with tape. You arrive at the foot of the ladder and go back up from there.
    // In another player's house (place.guestOf) it is their lab: their things stand in it
    // (their report says which, Shop.labOf), and a visitor can work them and the bullet maker
    // with vials of his own (the owner asked, Dec 2026: "make it so a visitor can cook in my
    // lab"); what he makes is his.
    const LAB_SPOTS = {                                                    // where each thing stands: x, z, and which way it faces
        microscope: [-3.6, -2.95, 0], chem: [-2.0, -2.95, 0], computer: [2.0, -2.95, 0], plasma: [3.6, -2.95, 0],
        arm: [-4.45, -0.5, Math.PI / 2], rocket: [-4.45, 1.4, Math.PI / 2], tesla: [4.45, -0.5, -Math.PI / 2]
    };
    function lab(place) {
        const W = 10, D = 7, H = 3.3;
        const room = startRoom(place, W, D, H, 0xdde4e8, 0x5f6b75, { noDoor: true, below: HOUSE_ROOM.below });
        // benches along the back wall and both side walls (the right one stops short of the ladder)
        room.solid(W - 0.2, 0.9, 0.9, 0x3a4048, 0, 0.45, -3.0); room.box(W - 0.2, 0.05, 0.95, 0xcfd6dc, 0, 0.93, -3.0);
        room.solid(0.9, 0.9, 3.4, 0x3a4048, -4.5, 0.45, 0.45); room.box(0.95, 0.05, 3.4, 0xcfd6dc, -4.5, 0.93, 0.45);
        room.solid(0.9, 0.9, 1.6, 0x3a4048, 4.5, 0.45, -0.5); room.box(0.95, 0.05, 1.6, 0xcfd6dc, 4.5, 0.93, -0.5);
        // the bullet maker: a hopper for the vial, a red window, a chute, and a tray of bullets
        const m = standOf(room, { x: 0, z: -3.0, turn: 0 }, 0.95);
        m.box(1.3, 0.8, 0.7, 0x2a3038, 0, 0.4, -0.05); m.box(1.34, 0.06, 0.74, 0xb81d3a, 0, 0.83, -0.05);
        m.cyl(0.16, 0.08, 0.22, 0x8a9098, -0.35, 0.97, -0.05); m.glow(0.09, 0.14, 0.09, 0xff2a48, -0.35, 1.0, -0.05);
        m.glow(0.5, 0.3, 0.02, 0xff2a48, -0.25, 0.45, 0.31); m.box(0.3, 0.1, 0.3, 0x55595e, 0.4, 0.12, 0.42, [0.5, 0, 0]);
        m.box(0.5, 0.04, 0.34, 0x8a9098, 0.4, 0.02, 0.62); for (let k = 0; k < 4; k++) m.glow(0.05, 0.05, 0.16, 0xff2a48, 0.25 + k * 0.1, 0.07, 0.62);
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.36), nameBoard('BULLET MAKER', '#ff2a48', 680)); plate.position.set(0, 2.45, -D / 2 + 0.07); room.group.add(plate);
        const guest = place.guestOf, theirs = guest ? Shop.labOf(place.guestId) : null;
        const here = (id) => guest ? theirs.indexOf(id) >= 0 : Tech.has(id);
        const friend = guest ? { name: guest, lab: theirs } : null;
        room.actions.push({ x: 0, z: -1.7, reach: 1.3, label: 'MAKE INTENSE BULLETS', run: () => UI.toast(Tech.make(friend), 6000) });
        // the lab things, or the tape where one will stand
        let have = 0;
        Tech.LAB.forEach(x => {
            const [sx, sz, turn] = LAB_SPOTS[x.id], k = standOf(room, { x: sx, z: sz, turn }, 0.95);
            if (!here(x.id)) { [-0.34, 0.34].forEach(e => { k.box(0.03, 0.01, 0.56, 0xf2d21e, e, 0.01, 0); k.box(0.7, 0.01, 0.03, 0xf2d21e, 0, 0.01, e * 0.8); }); return; }
            have++;
            x.build(k);
            const out = 1.25;                                              // you stand this far out from the bench
            // E at a machine turns one of its own vials into its gadget (tech.js); a visitor only looks
            room.actions.push({ x: sx + Math.sin(turn) * out, z: sz + Math.cos(turn) * out, reach: 1.0, label: Tech.labLabel(x.id), run: () => UI.toast(Tech.makeGear(x.id, friend), 7000) });
        });
        // a stool, a shelf of jars, and the ladder back up in the front right corner under a lit hatch
        room.solid(0.4, 0.5, 0.4, 0x8a9098, 1.4, 0.25, -1.9);
        room.box(2.4, 0.06, 0.3, 0x8a9098, -1.6, 1.9, -3.3); [0x3fd06a, 0x4aa8ff, 0xd24fd0, 0xf5a21e, 0xff2a48].forEach((c, i) => room.glow(0.14, 0.22, 0.14, c, -2.5 + i * 0.45, 2.05, -3.3));
        [-0.25, 0.25].forEach(e => room.box(0.06, H, 0.06, 0x8a9098, 4.2 + e, H / 2, 3.38));
        for (let k = 0; k < 9; k++) room.box(0.56, 0.04, 0.05, 0x8a9098, 4.2, 0.35 + k * 0.34, 3.38);
        room.glow(0.9, 0.04, 0.9, 0xfff4d6, 4.2, H - 0.07, 2.95);
        room.actions.push({ x: 4.0, z: 2.5, reach: 1.1, ladder: true, label: 'CLIMB BACK UP', run: () => { const up = ownHouse(place); moveTo(up, up.actions.find(a => a.hatch).at); } });
        room.hint = (guest ? guest + "'s lab: you can cook here with vials of your own" : 'Your lab') + '. The bullet maker on the back bench turns intense blood into intense bullets' + (have ? ', and every other machine turns its own kind of vial into a gadget' : '') + (have < Tech.LAB.length ? '; the yellow tape marks where the lab things from the Tech Museum shop will stand' : '') + '. The ladder in the corner goes back up.';
        return finishRoom(room, () => {});
    }

    function museum(place, floor) {
        const M = MUSEUM, W = M.W, D = M.D, H = M.H[floor];
        const room = startRoom(place, W, D, H, [0xe8ecf0, 0xf6f3ec, 0xe6eef2][floor], [0x8d949c, 0x9a7a55, 0x70808c][floor], { noDoor: floor > 0, lamps: [[-11, 0], [11, 0]], lampReach: 30 });
        room.spots = [];
        // more lights for so big a ceiling, and the floor's name high on the front wall
        for (let x = -16; x <= 16; x += 8) [-11, 0, 11].forEach(z => room.glow(1.6, 0.05, 0.5, 0xfff4d6, x, H - 0.08, z));
        const title = 'FLOOR ' + (floor + 1) + '   ' + FLOORS[floor];
        const board = nameBoard(title, '#ff7a1a', 1024);
        const head = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 1.2), board); head.position.set(0, H - 0.9, D / 2 - 0.08); head.rotation.y = Math.PI; room.group.add(head);
        // the stairs: up in one back corner, down in the other (you come up where the floor below goes up)
        const upX = floor === 0 ? 19.8 : floor === 1 ? -19.8 : null, downX = floor === 1 ? 19.8 : floor === 2 ? -19.8 : null;
        if (upX !== null) {
            for (let k = 0; k < 10; k++) room.box(3, (k + 1) * 0.3, 0.56, k % 2 ? 0x6a7078 : 0x7a8088, upX, (k + 1) * 0.15, -8.6 - k * 0.56);
            room.blocks.push({ x: upX, z: -11.4, hx: 1.6, hz: 3.2 });
            room.glow(1.4, 0.3, 0.05, 0x2fd06a, upX, 3.6, -14.9);
            room.actions.push({ x: upX, z: -7.3, reach: 1.7, up: true, label: 'GO UP TO FLOOR ' + (floor + 2), run: () => { const next = museum(place, floor + 1); moveTo(next, next.actions.find(a => a.down).at); UI.toast(next.hint, 6000); } });
        }
        if (downX !== null) {
            room.box(3, 0.02, 5.6, 0x16181c, downX, 0.11, -11.4);
            for (let k = 0; k < 4; k++) room.box(3, 0.04, 0.5, 0x6a7078, downX, 0.09 - k * 0.02, -9 - k * 0.55);
            room.solid(0.1, 1.0, 5.8, 0x55595e, downX - Math.sign(downX) * 1.55, 0.5, -11.4);
            room.blocks.push({ x: downX, z: -11.6, hx: 1.5, hz: 2.9 });
            room.actions.push({ x: downX, z: -7.3, reach: 1.7, down: true, label: 'GO DOWN TO FLOOR ' + floor, run: () => { const next = museum(place, floor - 1); moveTo(next, next.actions.find(a => a.up).at); UI.toast(next.hint, 6000); } });
        }
        const S = SLOT;
        if (floor === 0) {
            // the desk by the door, where the guide stands, and a bench on the other side
            room.solid(4, 1.05, 1, 0x20262e, -8, 0.53, 12.6); room.box(4.2, 0.06, 1.2, 0xff7a1a, -8, 1.08, 12.6);
            room.actions.push({ x: -8, z: 11.2, reach: 1.9, label: 'ASK THE GUIDE', run: () => UI.toast('"Welcome to the Tech Museum! It is free. This floor is how machines work, floor 2 is the art gallery, floor 3 is how the Bay Area was built. The stairs are at the back on the right, and the museum shop is in the corner on my left."', 9000) });
            room.solid(3.2, 0.45, 0.8, 0x6b4a32, 9, 0.23, 13.6);
            museumShop(room);
            exhibit(room, S.back(-12), 'The robot', 'A robot only does what its program says, one step at a time. Sensors tell it where things are, and little motors in its joints do the moving.', k => {
                k.box(0.9, 1.1, 0.5, 0xc9ced6, 0, 1.55, 0); k.box(0.6, 0.5, 0.5, 0xdfe3e8, 0, 2.4, 0); [-0.15, 0.15].forEach(x => k.glow(0.12, 0.12, 0.02, 0x4ad8ff, x, 2.45, 0.26));
                k.cyl(0.02, 0.02, 0.3, 0x55595e, 0, 2.8, 0); k.ball(0.06, 0xe2362f, 0, 2.97, 0); k.glow(0.4, 0.25, 0.02, 0xffd24a, 0, 1.7, 0.26);
                [-0.6, 0.6].forEach(x => k.box(0.2, 0.9, 0.2, 0x9aa0a8, x, 1.55, 0)); [-0.22, 0.22].forEach(x => k.box(0.25, 1.0, 0.3, 0x9aa0a8, x, 0.5, 0)); });
            exhibit(room, S.back(-4), 'The rocket', 'A rocket burns fuel and throws the hot gas out of the bottom as hard as it can. Pushing the gas down is what pushes the rocket up.', k => {
                k.cyl(0.45, 0.45, 2.6, 0xf2f2ee, 0, 1.9, 0); k.cone(0.45, 0.9, 0xe2362f, 0, 3.65, 0); k.cyl(0.3, 0.42, 0.4, 0x2a2a2a, 0, 0.42, 0); k.glow(0.3, 0.22, 0.3, 0xffb030, 0, 0.12, 0);
                k.glow(0.22, 0.22, 0.03, 0x4ad8ff, 0, 2.6, 0.45); for (let i = 0; i < 4; i++) k.box(0.06, 0.8, 0.5, 0xe2362f, Math.sin(i * Math.PI / 2) * 0.62, 0.95, Math.cos(i * Math.PI / 2) * 0.62, [0, i * Math.PI / 2, 0]); });
            exhibit(room, S.back(4), 'The first computers', 'The first computers filled a whole room and did less than a phone does now. They counted with thousands of switches, and bugs were real moths that got stuck in them.', k => {
                [-1.5, 0, 1.5].forEach((x, n) => { k.box(1.3, 2.3, 0.7, 0x4a5562, x, 1.15, -0.5); for (let i = 0; i < 12; i++) k.glow(0.09, 0.09, 0.02, [0xffd24a, 0x2fd06a, 0xe2362f][(i + n) % 3], x - 0.36 + (i % 4) * 0.24, 1.2 + Math.floor(i / 4) * 0.22, -0.14); });
                [-0.3, 0.3].forEach(x => k.cyl(0.24, 0.24, 0.05, 0x1f1f1f, x, 1.95, -0.13, [Math.PI / 2, 0, 0])); k.box(1.4, 0.08, 0.6, 0x6b4a32, 0, 0.8, 0.8); k.box(0.5, 0.36, 0.3, 0x33373d, 0, 1.02, 0.8); k.glow(0.4, 0.26, 0.02, 0x7fffd0, 0, 1.03, 0.96); });
            exhibit(room, S.back(12), 'Inside an engine', 'Inside each cylinder a tiny fire pushes a piston down, hundreds of times a second. The crank at the bottom turns that up and down into round and round.', k => {
                k.box(2.0, 0.8, 0.9, 0x6a7078, 0, 0.75, 0); [-0.72, -0.24, 0.24, 0.72].forEach((x, i) => { k.cyl(0.19, 0.19, 0.6, 0xb9c2cc, x, 1.45, 0); k.box(0.3, 0.1, 0.3, 0xd9a03f, x, 1.2 + [0.42, 0.1, 0.3, 0.2][i], 0.2); k.glow(0.1, 0.1, 0.1, 0xff8a3a, x, 1.82, 0); });
                k.cyl(0.09, 0.09, 2.5, 0x2a2a2a, 0, 0.32, 0, [0, 0, Math.PI / 2]); k.cyl(0.55, 0.55, 0.12, 0x2a2a2a, 1.25, 0.75, 0, [0, 0, Math.PI / 2]); });
            exhibit(room, S.midBack(-8), 'The electric car', 'An electric car has no engine at all. A big flat battery under the floor feeds a motor no bigger than a watermelon, right at the wheels.', k => {
                k.box(3.0, 0.2, 1.4, 0x2f6fe2, 0, 0.55, 0); for (let i = 0; i < 6; i++) k.glow(0.36, 0.02, 1.2, 0x7fffd0, -1.2 + i * 0.48, 0.66, 0);
                [-1.45, 1.45].forEach(x => [-0.85, 0.85].forEach(z => k.cyl(0.4, 0.4, 0.24, 0x1a1a1a, x, 0.4, z, [Math.PI / 2, 0, 0]))); k.cyl(0.26, 0.26, 0.7, 0xb9c2cc, -1.45, 0.45, 0, [Math.PI / 2, 0, 0]);
                [-0.78, 0.78].forEach(z => k.box(3.8, 0.08, 0.08, 0x8a8f94, 0, 0.42, z)); });
            exhibit(room, S.midBack(8), 'Sun and wind', 'Sunlight knocks tiny electrons loose inside a solar panel, and electrons on the move are electricity. The wind does the same job by turning the blades.', k => {
                k.box(1.7, 0.06, 1.1, 0x1b3a6a, -1.2, 1.1, 0, [-0.6, 0, 0]); k.cyl(0.06, 0.06, 1.0, 0x8a8f94, -1.2, 0.5, 0);
                k.cyl(0.06, 0.1, 3.2, 0xf2f2ee, 1.2, 1.6, 0); k.ball(0.14, 0xf2f2ee, 1.2, 3.25, 0.1);
                for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.4; k.box(0.14, 1.4, 0.04, 0xf2f2ee, 1.2 - Math.sin(a) * 0.7, 3.25 + Math.cos(a) * 0.7, 0.14, [0, 0, a]); } });
            exhibit(room, S.midFront(-8), 'The chip', 'A chip is a city of switches too small to see, drawn with light. This model is ten thousand times bigger than the real one, which would sit on your fingernail.', k => {
                k.box(2.2, 0.22, 2.2, 0x1f2a24, 0, 0.3, 0); k.box(0.9, 0.1, 0.9, 0x55595e, 0, 0.46, 0); k.glow(0.5, 0.02, 0.5, 0x7fffd0, 0, 0.52, 0);
                for (let i = 0; i < 8; i++) { const p = -0.9 + i * 0.257; [-1.16, 1.16].forEach(e => { k.box(0.1, 0.3, 0.12, 0xd9a03f, p, 0.16, e); k.box(0.12, 0.3, 0.1, 0xd9a03f, e, 0.16, p); }); }
                [[-0.7, 0], [0.7, 0], [0, -0.7], [0, 0.7]].forEach(([x, z]) => k.box(x ? 0.5 : 0.05, 0.02, x ? 0.05 : 0.5, 0xd9a03f, x, 0.42, z)); });
            exhibit(room, S.midFront(8), 'The telescope', 'A telescope is a bucket for light. Its mirror catches far more than your eye can, so stars too faint to see show up.', k => {
                k.cyl(0.24, 0.3, 2.4, 0xf2f2ee, 0, 1.9, 0, [0.9, 0, 0]); k.cyl(0.08, 0.08, 0.3, 0x2a2a2a, 0, 1.05, -1.05, [0.9, 0, 0]);
                for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; k.box(0.06, 1.7, 0.06, 0x55595e, Math.sin(a) * 0.4, 0.8, Math.cos(a) * 0.4, [Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45]); } });
            exhibit(room, S.middle(), 'The satellite', 'A satellite is falling all the time, but it is going sideways so fast that it keeps missing the Earth. That is what an orbit is.', k => {
                k.cyl(1.6, 1.8, 0.3, 0x3a4048, 0, 0.15, 0); k.ball(1.25, 0x2f6fd0, 0, 1.7, 0);
                [[0.5, 0.6, 1.0], [-0.7, 0.2, 0.9], [0.2, -0.5, 1.1], [-0.3, 0.9, -0.7], [0.9, -0.1, -0.8]].forEach(([x, y, z]) => k.ball(0.38, 0x3f9a4f, x * 0.95, 1.7 + y * 0.95, z * 0.95));
                k.box(0.03, H - 4.65, 0.03, 0x8a8f94, 1.6, (H + 3.85) / 2, 0); k.box(0.7, 0.7, 1.0, 0xd9a03f, 1.6, 3.9, 0); [-1, 1].forEach(sd => k.box(0.04, 0.8, 1.9, 0x1b3a6a, 1.6, 3.9, sd * 1.5)); k.cone(0.3, 0.3, 0xdfe3e8, 1.6, 3.45, 0, [Math.PI, 0, 0]); });
        } else if (floor === 1) {
            const slots = [S.back(-12), S.back(-4), S.back(4), S.back(12), S.left(-2), S.left(6), S.right(-2), S.right(6), S.midBack(-8), S.midFront(8)];
            PICTURES.forEach((p, i) => hang(room, slots[i], 'pic' + i, p[0], p[1], p[2]));
            exhibit(room, S.midBack(8), 'Knot', 'Cast in bronze. The artist made it in wax first, packed the wax in sand and poured in hot metal, which melted the wax and took its place.', k => {
                const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.75, 0.2, 90, 10), paint); knot.userData.color = lin(0xa8743a); knot.position.set(0, 1.7, 0); k.group.add(knot); k.cyl(0.12, 0.2, 0.6, 0x2a2a2a, 0, 0.3, 0); });
            exhibit(room, S.midFront(-8), 'Balance', 'Seven stones from one river. Each was drilled through and threaded on a steel rod that you cannot see, so they only look as if they might fall.', k => {
                let y = 0; [[0.7, 0x7a7f86], [0.56, 0x9a948a], [0.46, 0x6a6f76], [0.38, 0xb0a898], [0.3, 0x80858c], [0.23, 0xa49c90], [0.16, 0x70757c]].forEach(([r, c], i) => { const s = k.ball(r, c, (i % 2 ? 0.08 : -0.06), y + r * 0.62, 0); s.scale.set(1.2, 0.62, 1); y += r * 1.2; }); });
            exhibit(room, S.middle(), 'Turning', 'Cut from one tree trunk into thirty slices. Each slice is turned a little more than the one below, so a straight trunk became a twist.', k => {
                for (let i = 0; i < 30; i++) k.box(2.0 - i * 0.035, 0.13, 0.9 - i * 0.012, i % 2 ? 0xb98a4a : 0xa87a3e, 0, 0.1 + i * 0.13, 0, [0, i * 0.13, 0]); });
            room.solid(3.2, 0.45, 0.8, 0x6b4a32, 0, 0.23, 12.6);
        } else {
            // a long window in the back wall: sky, the hills and the towers of the city far off
            room.box(15, 3.2, 0.06, 0xf4f1ea, 0, 2.7, -14.93); room.glow(14.6, 2.8, 0.04, 0xbfe3ff, 0, 2.7, -14.9);
            [[-5, 1.1, 0x6f9a5a], [-1, 0.8, 0x86ac6a], [3.5, 1.3, 0x5f8a4e], [6.2, 0.7, 0x7aa262]].forEach(([x, h, c]) => room.glow(5, h, 0.02, c, x, 1.3 + h / 2, -14.87));
            [[-2.2, 1.5], [-1.6, 2.1], [-1.0, 1.2], [-0.5, 1.8]].forEach(([x, h]) => room.glow(0.4, h, 0.02, 0x8fa1b3, x, 1.9 + h / 2, -14.86));
            exhibit(room, S.back(-12), 'The suspension bridge', 'The towers went up first. Then two cables, each spun from thousands of thin wires, were hung over them, and the road was hung from the cables piece by piece.', k => {
                k.box(4.8, 0.05, 1.7, 0x2f6fd0, 0, 0.03, 0); k.box(4.6, 0.08, 0.5, 0x55595e, 0, 1.0, 0);
                [-1.3, 1.3].forEach(x => { [-0.2, 0.2].forEach(z => k.box(0.12, 2.3, 0.12, 0xc0392b, x, 1.15, z)); [1.4, 1.9, 2.25].forEach(y => k.box(0.12, 0.08, 0.5, 0xc0392b, x, y, 0)); });
                [-0.2, 0.2].forEach(z => { k.beam(-2.3, 1.05, -1.3, 2.3, z, 0xc0392b); k.beam(1.3, 2.3, 2.3, 1.05, z, 0xc0392b); k.beam(-1.3, 2.3, -0.65, 1.45, z, 0xc0392b); k.beam(-0.65, 1.45, 0, 1.2, z, 0xc0392b); k.beam(0, 1.2, 0.65, 1.45, z, 0xc0392b); k.beam(0.65, 1.45, 1.3, 2.3, z, 0xc0392b); }); });
            exhibit(room, S.back(12), 'The freeway on legs', 'A freeway stands on piers so that streets and trains can pass underneath. Each piece of deck is made on the ground and lifted into place by two cranes at once.', k => {
                k.box(4.4, 0.12, 0.9, 0x6a6e74, 0, 0.95, 0); for (let x = -1.8; x <= 1.81; x += 0.9) k.cyl(0.09, 0.11, 0.9, 0xb9b4a8, x, 0.45, 0); [-0.43, 0.43].forEach(z => k.box(4.4, 0.08, 0.04, 0xb9b4a8, 0, 1.05, z));
                k.box(0.8, 0.02, 2.6, 0x3b3d40, 0.45, 0.02, 0); [[-1.5, 0xe2362f, 0.2], [-0.4, 0xf2d21e, -0.2], [0.9, 0x2f6fe2, 0.2], [1.6, 0xf2f2ee, -0.2]].forEach(([x, c, z]) => k.box(0.24, 0.1, 0.12, c, x, 1.07, z)); });
            exhibit(room, S.left(-2), 'How a tower stands up', 'A tower stands on piles driven as deep into the ground as the tower is wide. The steel frame goes up first, then the floors, and the glass goes on last.', k => {
                k.box(4.2, 0.1, 2.4, 0x8a8f94, 0, 0.05, 0); const r = dice(77);
                for (let i = 0; i < 16; i++) { const h = 0.4 + r() * 2.2, w = 0.3 + r() * 0.3; k.box(w, h, w, [0x8fa1b3, 0xb9c2cc, 0x6f86a0, 0xd9d2c4][i % 4], -1.8 + (i % 8) * 0.5 + r() * 0.1, 0.1 + h / 2, -0.7 + Math.floor(i / 8) * 1.2 + r() * 0.3); } });
            exhibit(room, S.left(6), 'The tunnel machine', 'A tunnel machine is a drill as wide as the tunnel. As it chews forward it lines the hole behind it with concrete rings, so the tunnel is finished as it is dug.', k => {
                k.cyl(0.7, 0.7, 2.4, 0xb9c2cc, -0.1, 0.9, 0, [0, 0, Math.PI / 2]); k.cyl(0.76, 0.76, 0.2, 0xd9a03f, 1.2, 0.9, 0, [0, 0, Math.PI / 2]);
                for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.box(0.1, 0.16, 0.16, 0x2a2a2a, 1.33, 0.9 + Math.sin(a) * 0.5, Math.cos(a) * 0.5); }
                [-1.6, -1.95].forEach(x => k.cyl(0.78, 0.78, 0.3, 0x9a9a94, x, 0.9, 0, [0, 0, Math.PI / 2])); [-0.8, 0.6].forEach(x => k.box(0.2, 0.2, 1.2, 0x55595e, x, 0.1, 0)); });
            exhibit(room, S.right(-2), 'The crane that builds itself', 'A tower crane makes itself taller: it lifts a new piece of its own mast, slides it in underneath its top and climbs up onto it.', k => {
                k.box(0.9, 0.2, 0.9, 0x6a6e74, -0.6, 0.1, 0); k.box(0.18, 3.3, 0.18, 0xf2b01e, -0.6, 1.75, 0); k.box(3.2, 0.12, 0.12, 0xf2b01e, 0.2, 3.4, 0); k.box(0.45, 0.32, 0.32, 0x6a6e74, -1.15, 3.22, 0);
                k.beam(-0.6, 3.9, 1.7, 3.46, 0, 0x2a2a2a, 0.02); k.beam(-0.6, 3.9, -1.3, 3.46, 0, 0x2a2a2a, 0.02); k.box(0.1, 0.5, 0.1, 0xf2b01e, -0.6, 3.65, 0);
                k.box(0.02, 1.5, 0.02, 0x2a2a2a, 1.5, 2.6, 0); k.box(0.45, 0.32, 0.45, 0x8a5a3a, 1.5, 1.7, 0); });
            exhibit(room, S.right(6), 'The car that drives itself', 'It sees with cameras, radar and a laser that spins on the roof ten times a second. A computer in the boot works out where everything is and how to steer.', k => {
                k.box(2.4, 0.5, 1.05, 0xf2f2ee, 0, 0.6, 0); k.box(1.3, 0.45, 0.95, 0x2a3a4a, -0.05, 1.06, 0); [-0.8, 0.8].forEach(x => [-0.54, 0.54].forEach(z => k.cyl(0.26, 0.26, 0.16, 0x1a1a1a, x, 0.28, z, [Math.PI / 2, 0, 0])));
                k.cyl(0.16, 0.2, 0.22, 0x2a2a2a, 0, 1.4, 0); k.glow(0.34, 0.04, 0.34, 0x4ad8ff, 0, 1.53, 0); [0.5, 0, -0.5].forEach(a => k.glow(1.6, 0.015, 0.015, 0xff5040, Math.cos(a) * 0.8, 1.4, 0.55 + Math.sin(a) * 0.5 + 0.3, [0, -a - Math.PI / 2, 0])); });
            hang(room, S.midBack(-8), 'baymap', 'The map of the roads', 'Every freeway in the game: 101 down one side of the bay, 880 down the other, three bridges between them, and Highway 236 in red, which is how you got here.', BAY_MAP);
            exhibit(room, S.midBack(8), 'The train', 'A train rolls on steel wheels on steel rails, and steel on steel hardly rubs at all. That is why one engine can pull a whole street of carriages.', k => {
                [-0.3, 0.3].forEach(z => k.box(4.6, 0.05, 0.06, 0x55595e, 0, 0.1, z)); for (let x = -2.2; x <= 2.21; x += 0.4) k.box(0.14, 0.04, 0.9, 0x6b4a32, x, 0.05, 0);
                k.box(3.6, 0.75, 0.62, 0xdfe3e8, -0.2, 0.72, 0); k.box(3.6, 0.12, 0.64, 0xd8402f, -0.2, 0.5, 0); k.glow(3.2, 0.24, 0.64, 0x1b3a6a, -0.25, 0.86, 0); k.box(0.5, 0.6, 0.6, 0xdfe3e8, 1.75, 0.6, 0, [0, 0, -0.5]);
                [-1.5, -0.4, 0.7].forEach(x => [-0.3, 0.3].forEach(z => k.cyl(0.16, 0.16, 0.06, 0x2a2a2a, x, 0.28, z, [Math.PI / 2, 0, 0]))); });
            exhibit(room, S.midFront(-8), 'Roads that float on land', 'The streets in a city lie right on the ground and follow every bump. Under the tarmac there are layers of crushed stone, big stones at the bottom and small ones on top.', k => {
                [[0.5, 0x6b5a48], [0.3, 0x9a948a], [0.2, 0xb9b4a8], [0.12, 0x3b3d40]].forEach(([h, c], i) => { const y = [0.25, 0.65, 0.9, 1.06][i]; k.box(3.6 - i * 0.5, h, 1.6, c, -i * 0.25, y, 0); });
                k.box(0.06, 0.01, 1.0, 0xf2f2ee, -0.75, 1.125, 0); });
            exhibit(room, S.midFront(8), 'The digger', 'A digger has no muscles: it has oil. A pump pushes oil down thin pipes into the arm, and the oil pushes with the strength of fifty people.', k => {
                k.box(1.6, 0.4, 1.1, 0x2a2a2a, -0.5, 0.3, 0); k.box(1.2, 0.8, 1.0, 0xf2b01e, -0.6, 0.9, 0); k.box(0.6, 0.6, 0.7, 0x2a3a4a, -0.3, 1.5, 0.1);
                k.beam(0, 1.1, 1.2, 2.3, 0, 0xf2b01e, 0.16); k.beam(1.2, 2.3, 2.0, 1.2, 0, 0xf2b01e, 0.13); k.box(0.4, 0.35, 0.5, 0x55595e, 2.05, 1.0, 0, [0, 0, 0.5]); });
            exhibit(room, S.middle(), 'The Bay Area in miniature', 'Two shores, one bay and the bridges over it. It took the model makers a year, and every tower downtown is carved from a single matchstick.', k => {
                k.box(7.4, 0.5, 4.4, 0x6b4a32, 0, 0.25, 0); k.box(7.0, 0.08, 4.0, 0x6f9a5a, 0, 0.54, 0); k.box(5.2, 0.09, 1.3, 0x2f6fd0, 0, 0.55, 0);
                [-1.7, 0, 1.7].forEach(x => k.box(0.08, 0.06, 1.5, 0xc0392b, x, 0.63, 0)); [-1.1, 1.1].forEach(z => k.box(6.6, 0.03, 0.08, 0x3b3d40, 0, 0.6, z));
                const r = dice(9); for (let i = 0; i < 40; i++) { const h = 0.08 + r() * 0.3; k.box(0.1, h, 0.1, 0xd9d2c4, -3 + r() * 6, 0.58 + h / 2, (i % 2 ? 1 : -1) * (1.3 + r() * 0.55)); } });
            room.solid(3.2, 0.45, 0.8, 0x6b4a32, 0, 0.23, 12.6);
        }
        room.hint = 'Floor ' + (floor + 1) + ' of the Tech Museum: ' + FLOORS[floor].toLowerCase() + '. E in front of anything reads about it. '
            + (floor === 0 ? 'The stairs up are at the back on the right. E at the door to leave.' : floor === 1 ? 'Stairs: up at the back on the left, down on the right.' : 'This is the top floor: the stairs down are at the back on the left.');
        // a visitor goes from one exhibit to another round the aisle, stepping up to each to look
        const visitor = () => {
            let here = pick(room.spots);
            const side = rnd(-0.9, 0.9);                                      // (each stands a little to one side, so two at one piece are not one inside the other)
            return () => {
                const steps = [{ x: here.at.x, z: here.at.z }];
                for (let n = 0, stops = 3 + Math.floor(Math.random() * 3); n < stops; n++) {
                    let next = pick(room.spots); if (next === here) next = room.spots[(room.spots.indexOf(here) + 1) % room.spots.length];
                    roundAisle(here.at, next.at).forEach(c => steps.push(c));
                    steps.push({ x: next.at.x, z: next.at.z }, { x: next.view.x + Math.cos(next.face) * side, z: next.view.z - Math.sin(next.face) * side, wait: rnd(4, 11), face: next.face }, { x: next.at.x, z: next.at.z });
                    here = next;
                }
                return steps;
            };
        };
        finishRoom(room, () => {
            if (floor === 0) { stander(room, -8, 13.4, Math.PI, { shirt: 0xff7a1a, pants: 0x20262e }); stander(room, 9.6, 13.5, Math.PI, null, true); stander(room, 16, 13.5, Math.PI, { shirt: 0xb81d3a, pants: 0x20262e }); }
            else stander(room, floor === 1 ? -0.6 : 0.7, 12.5, Math.PI, null, true);
            stander(room, (upX !== null ? upX : downX) - Math.sign(upX !== null ? upX : downX) * 2.6, -13.6, 0, { shirt: 0x1b2a44, pants: 0x1b2a44, style: 'cap' });   // the guard by the stairs
            for (let n = 0; n < 7; n++) walker(room, visitor(), 0, { loop: true });
        });
        if (floor > 0) room.doorIn = room.actions.find(a => a.down).at.clone();   // (no street door up here: you arrive at the stairs)
        return room;
    }

    // ---------- the airport (airport.js): the terminal and the inside of the plane ----------
    // The terminal is one hall under the International Terminal, entered by the DEPARTURES door:
    // the check-in desks by the door, security across the whole hall (a wall with one arch that
    // lets you by once your bags have been through), the lounge at the back on the left (its door
    // opens for Business and Premium Economy tickets), and GATE 12 at the back on the right.
    const TERMINAL = { W: 40, D: 60, H: 12 };
    function terminal(place) {
        const t = Airport.ticket, T = TERMINAL;
        const room = startRoom(place, T.W, T.D, T.H, 0xe9ecef, 0xb8bcc0, { below: 30, lamps: [[0, 15], [0, -15]], lampReach: 34 });
        room.airport = true;
        for (let x = -15; x <= 15; x += 10) [-22, -8, 8, 22].forEach(z => room.glow(2, 0.05, 0.6, 0xfff4d6, x, T.H - 0.08, z));
        // like the real International Terminal (SFO, Dec 2026): a high roof on white bowstring
        // trusses with long skylights between them, and a grove of bamboo by the way in
        for (let z = -25; z <= 25; z += 10) { room.box(40, 0.6, 0.6, 0xf4f6f8, 0, T.H - 1.6, z); for (let x = -16; x <= 16; x += 8) room.box(0.25, 1.4, 0.25, 0xf4f6f8, x, T.H - 0.9, z); }
        [-7, 7].forEach(x => room.glow(3, 0.05, 58, 0xe6f4ff, x, T.H - 0.06, 0));
        [-17, 17].forEach(x => { room.solid(4, 0.6, 5, 0x8a8f94, x, 0.3, 25.5); for (let k = 0; k < 9; k++) room.box(0.12, 6 + (k % 3), 0.12, 0x6f9a3a, x - 1.5 + (k % 3) * 1.5, 3.5 + (k % 3) / 2, 24 + Math.floor(k / 3) * 1.5); });
        const sign = (text, color, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.66), nameBoard(text, color, 1024)); m.position.set(x, y, z); room.group.add(m); };
        // check-in: a long desk with the airlines' boards behind it
        // check-in: islands of desks in rows running away from the door, the agents inside them
        const ISLANDS = [-14, -5, 5, 14];
        ISLANDS.forEach((x, i) => {
            [-1, 1].forEach(s => room.box(0.8, 1.1, 12, 0x5a6470, x + s * 1.1, 0.55, 16));
            room.blocks.push({ x, z: 16, hx: 1.5, hz: 6 });
            room.box(0.3, 2.4, 12, 0x1b2a3c, x, 1.2, 16);
            sign(i === 1 && t ? t.airline.toUpperCase() + ' CHECK-IN' : 'CHECK-IN ' + 'ABCD'[i], '#3aa0ff', x, 4.4, 22.3);
        });
        // security: a wall right across, the arch in the gap, the belt beside it
        [-11.25, 11.25].forEach(x => room.solid(17.5, 3, 0.4, 0xcfd4da, x, 1.5, 2));
        room.box(0.3, 2.4, 0.8, 0x8a939c, -1.1, 1.2, 2); room.box(0.3, 2.4, 0.8, 0x8a939c, 1.1, 1.2, 2); room.box(2.5, 0.3, 0.8, 0x8a939c, 0, 2.5, 2);
        room.solid(0.9, 0.8, 4, 0x2a2e33, -4, 0.4, 4.5);
        sign('SECURITY', '#f5c400', 0, 4, 2.3);
        // the security line as it really is: posts and belts to queue between, an officer's
        // stand for the boarding pass, grey bins by the belt and a body scanner beside the arch
        for (let x = -6; x <= 6; x += 2) [5.5, 7.5].forEach(z => { room.box(0.08, 1, 0.08, 0x9aa1a8, x, 0.5, z); if (x < 6) room.box(2, 0.06, 0.03, 0x1b3a6e, x + 1, 0.95, z); });
        room.solid(0.8, 1.2, 0.6, 0x34404d, 3, 0.6, 8.6);
        for (let k = 0; k < 4; k++) room.box(0.6, 0.15, 0.45, 0x8a939c, -5.2, 0.9 + k * 0.16, 7);
        room.solid(1.6, 2.3, 1.6, 0xb7c0c9, 3.4, 1.15, 2); room.glow(1.2, 0.04, 1.2, 0x9fd8ff, 3.4, 2.32, 2);
        if (!(t && t.secure)) { room.shut = { x: 0, z: 2, hx: 1.2, hz: 0.25 }; room.blocks.push(room.shut); }
        // the lounge: walls round the back left corner, a door in the middle of its front
        const LOUNGE = 0x7a5232, inLounge = t && t.cls !== 'economy';
        room.solid(9, 3.5, 0.3, LOUNGE, -15.5, 1.75, -12); room.solid(3, 3.5, 0.3, LOUNGE, -7.5, 1.75, -12);
        room.solid(0.3, 3.5, 18, LOUNGE, -6, 1.75, -21);
        if (!inLounge) room.blocks.push({ x: -10, z: -12, hx: 1, hz: 0.25 });
        sign('LOUNGE', '#c9a227', -10, 4.2, -11.8);
        room.box(14, 0.03, 18, 0x5a3d6b, -13, 0.11, -21);                     // (its carpet)
        [[-17, -16], [-17, -20], [-10, -18]].forEach(([x, z]) => room.solid(3, 0.8, 1.2, 0x4a2f22, x, 0.4, z));   // leather sofas
        room.solid(6, 1, 1, 0xe8e2d4, -13, 0.5, -28.5);                        // the buffet
        // a lounge like the real ones: wood walls, a window wall onto the runway, a bar, tables to eat at
        room.glow(0.05, 3, 16, 0xbfe3ff, -19.9, 2.2, -21);
        room.solid(1, 1.1, 4, 0x3b2a1d, -7.2, 0.55, -24); [-25.5, -24.5, -23.5, -22.5].forEach((z, k) => room.glow(0.1, 0.35, 0.1, [0x7ed957, 0xffb347, 0x9fd8ff, 0xff6b6b][k], -7.0, 1.28, z));
        [[-17, -25], [-13.5, -23]].forEach(([x, z]) => { room.solid(1.2, 0.75, 1.2, 0x8a5a34, x, 0.375, z); [-1, 1].forEach(s => room.box(0.5, 0.5, 0.5, 0x2a2a2a, x + s * 0.95, 0.25, z)); });
        [-15, -13, -11].forEach(x => room.glow(1, 0.15, 0.5, [0xff9a3c, 0x7ed957, 0xf2d16b][(x + 15) / 2], x, 1.08, -28.5));
        // the shops past security, in a row along the right-hand wall: a counter, shelves of things
        // behind it, a lit board over it and someone at the till. E at the counter buys something.
        const city = place.airport.city.toUpperCase(), shopFolk = [];
        [['COFFEE', 0x6b4a32, true, ['a hot chocolate', 'a latte', 'a blueberry muffin', 'a cookie']],
         ['SNACKS', 0xb3541e, true, ['a bag of chips', 'a sandwich', 'a fruit cup', 'a candy bar']],
         ['BOOKS & NEWS', 0x1e4f8a, false, ['a comic book', 'a magazine', 'a travel guide', 'a puzzle book']],
         [city + ' GIFTS', 0x7a2d6b, false, ['a ' + place.airport.city + ' T-shirt', 'a ' + place.airport.city + ' mug', 'a toy plane', 'a snow globe']],
         ['ELECTRONICS', 0x2a2e33, false, ['headphones', 'a phone charger', 'a travel pillow', 'a power bank']]].forEach(([name, color, food, goods], i) => {
            const z = -4 - i * 5;
            room.solid(1.2, 1.1, 3.6, color, 16.6, 0.55, z);
            room.solid(0.6, 2.6, 4.2, 0xd8d4cc, 19.6, 1.3, z);
            [0.7, 1.4, 2.1].forEach((y, k) => room.glow(0.1, 0.25, 3.6, [0xffd166, 0x7ed957, 0x9fd8ff][(i + k) % 3], 19.25, y, z));
            const board = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.42), nameBoard(name, '#ffd166', 1024)); board.position.set(17.3, 3.4, z); board.rotation.y = -Math.PI / 2; room.group.add(board);
            shopFolk.push([18.2, z, -Math.PI / 2, { shirt: color, pants: 0x1d2633 }], [14.9, z + 1.2 * (i % 2 ? 1 : -1), Math.PI / 2, Peds.lookFor('shopper ' + city + i)]);
            room.actions.push({ x: 15.3, z, reach: 1.9, label: 'BUY AT ' + name, run: () => {
                if (Game.state.coins < PRICE) { UI.toast('That costs ' + PRICE + ' coins and you have ' + Game.state.coins + '.', 2500); return; }
                const item = pick(goods);
                Game.addCoins(-PRICE); Shop.add(item, food);
                UI.toast('You bought ' + item + ' for ' + PRICE + ' coins.' + (food ? ' SHOP lets you eat it.' : ' It is in your bag (SHOP).'), 3500);
            } });
        });
        // San Jose: "Space Observer", the tall white machine on three legs that stands in the real
        // Terminal B (8 m high, two long arms with propellers, a screen for an eye)
        if (place.airport.id === 'sjc') {
            const white = 0xf6f8fa, X = 5, Z = -15;
            [0, 2.1, 4.2].forEach(an => { for (let k = 0; k < 5; k++) room.box(0.22, 0.62, 0.22, white, X + Math.cos(an) * (1.7 - k * 0.3), 0.3 + k * 0.55, Z + Math.sin(an) * (1.7 - k * 0.3)); });
            room.blocks.push({ x: X, z: Z, hx: 1.6, hz: 1.6 });
            room.box(1.3, 1.5, 1.3, white, X, 3.3, Z); room.box(0.5, 3.4, 0.5, white, X, 5.7, Z); room.box(1, 0.9, 1, white, X, 7.6, Z);
            room.glow(0.7, 0.5, 0.05, 0x5ad1ff, X, 3.5, Z + 0.68);
            [-1, 1].forEach(s => { room.box(3.2, 0.18, 0.18, white, X + s * 1.9, 6.2 + s * 0.5, Z); room.box(0.1, 1.9, 0.3, 0xd8dde2, X + s * 3.5, 6.2 + s * 0.5, Z); room.box(0.1, 0.3, 1.9, 0xd8dde2, X + s * 3.5, 6.2 + s * 0.5, Z); });
            room.actions.push({ x: X, z: Z + 2.4, reach: 1.6, label: 'LOOK AT SPACE OBSERVER', run: () => UI.toast('Space Observer, by Bjorn Schulke, 2010. The real one stands in Terminal B in San Jose: 26 feet tall, on three legs, and it watches the people walking by.', 6000) });
        }
        // the ways to the gates: Boarding Area A at the back in the middle, G at the back on the right
        // (like the real International Terminal), each a long hall of its own (`concourse`)
        const HALLS = Airport.halls(place.airport);                            // ('A' and 'G'; San Jose: Terminals 'A' and 'B')
        [[HALLS[0], -1], [HALLS[1], 12]].forEach(([letter, x]) => {
            room.box(6, 3.6, 0.1, 0x20262e, x, 1.8, -29.9);
            sign('GATES ' + letter + '1 - ' + letter + '12', '#2fd06a', x, 4.4, -29.8);
            room.actions.push({ x, z: -28, reach: 2.6, toGates: letter, label: 'GO TO GATES ' + letter + '1 - ' + letter + '12', run: () => { const c = concourse(place, letter); moveTo(c); } });
        });
        const no = (text) => UI.toast(text, 4000);
        const checkIn = () => {
            const k = Airport.ticket;
            if (!k) { no('You need a ticket first. Pick one here.'); Airport.open(); return; }
            if (k.checked) { no('You are checked in. Security is straight ahead.'); return; }
            k.checked = true;
            no('"Here is your boarding pass." ' + k.airline + ' to ' + k.to.city + ', ' + k.className + ', seat ' + k.seat + ', gate ' + k.gate + ', leaving at ' + Airport.clock(k.dep) + '. Boarding closes 10 minutes before. Now go through SECURITY, straight ahead.');
        };
        ISLANDS.forEach(x => [-1, 1].forEach(s => room.actions.push({ x: x + s * 2.2, z: 16, reach: 2.2, label: 'CHECK IN', run: checkIn })));
        room.actions.push({ x: 0, z: 4.2, reach: 2, label: 'GO THROUGH SECURITY', run: () => {
            const k = Airport.ticket;
            if (!k || !k.checked) { no('Check in first, at the desks by the door.'); return; }
            k.secure = true;
            if (room.shut) { room.blocks.splice(room.blocks.indexOf(room.shut), 1); room.shut = null; }
            const o = room.group.localToWorld(new THREE.Vector3(0, 0, -0.5)); Walk.pos.x = o.x; Walk.pos.z = o.z;
            no('Bags on the belt, shoes off, through the arch: no beep. You are through security. ' + 'Your gate is ' + k.gate + ': GATES ' + HALLS[0] + ' are at the back in the middle, GATES ' + HALLS[1] + ' on the right.' + (k.cls === 'economy' ? '' : ' The LOUNGE is at the back on the left.'));
        } });
        room.actions.push({ x: -10, z: -10.6, reach: 1.8, label: 'GO INTO THE LOUNGE', run: () => {
            if (inLounge) no('"Welcome to the lounge." Have a seat, the buffet is free.');
            else no('"Sorry, the lounge is for Business and Premium Economy."');
        } });
        room.actions.push({ x: -13, z: -27.3, reach: 1.8, label: 'EAT AT THE BUFFET', run: () => no('You had sushi, fruit and a hot chocolate. It is free in the lounge.') });
        room.hint = 'Check in at the islands, go through SECURITY, then to your gate: GATES ' + HALLS[0] + ' at the back in the middle, GATES ' + HALLS[1] + ' at the back on the right.' + (t ? ' Your flight leaves at ' + Airport.clock(t.dep) + ' from gate ' + t.gate + '.' : '');
        return finishRoom(room, () => {
            const uniform = (shirt) => ({ shirt, pants: 0x1d2633 });
            ISLANDS.forEach(x => [-1, 1].forEach(s => stander(room, x + s * 0.45, 16, s * Math.PI / 2, uniform(0x1b4f9c))));
            stander(room, 3, 9.3, 0, uniform(0x22303f));
            stander(room, 1.9, 0.6, 0, uniform(0x22303f));
            stander(room, -13, -29.3, 0, uniform(0x111111));
            shopFolk.forEach(([x, z, yaw, look]) => stander(room, x, z, yaw, look));
            if (inLounge) stander(room, -17, -16.2, Math.PI, Peds.lookFor('lounge'), true);
            const wander = (pts) => () => pts.map(([x, z]) => ({ x, z, wait: 2 + Math.random() * 5 }));
            for (let i = 0; i < 4; i++) walker(room, wander([[-14 + i * 6, 24], [-4 + i * 3, 18], [10 - i * 4, 26]]), i * 3, { loop: true });
            for (let i = 0; i < 4; i++) walker(room, wander([[2 + i * 3, -2], [12, -6 - i * 4], [4, -10]]), i * 3, { loop: true });
        });
    }
    // A boarding area: a hall 150 m long with twelve gates, odd numbers on the left and even on
    // the right, each with a desk, a board saying where its plane goes and when, a door to the
    // plane and seats to wait on. Your gate takes your boarding pass once boarding has started.
    function concourse(place, letter) {
        const t = Airport.ticket, W = 16, D = 150;
        const room = startRoom(place, W, D, 6, 0xeef1f4, 0xa9adb2, { below: 30, noDoor: true, lamps: [[0, 37], [0, -37]], lampReach: 60 });   // (two, as every room has: a third light made the browser redo the drawing of everything, a 5 s freeze)
        room.airport = true;
        [-1, 1].forEach(s => room.glow(0.05, 3.2, 148, 0xbfe3ff, s * 7.94, 2.6, 0));          // windows onto the planes
        room.box(1.8, 0.08, 120, 0x3d434a, 0, 0.12, 0);                                        // the moving walkway
        for (let z = -70; z <= 70; z += 10) room.glow(1.4, 0.05, 0.5, 0xfff4d6, 0, 5.92, z);
        const flights = {}; Airport.departures(place.airport).forEach(f => { if (f.gate[0] === letter) flights[f.gate] = f; });
        if (t && t.gate[0] === letter) flights[t.gate] = t;                     // (your own flight is always the one on your gate's board)
        const sign = (text, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.56), nameBoard(text, '#2fd06a', 1024)); m.position.set(x, 3.6, z); room.group.add(m); };
        const sit = [];
        for (let k = 0; k < 12; k++) {
            const side = k % 2 ? 1 : -1, z = 60 - Math.floor(k / 2) * 24, no = letter + (k + 1), f = flights[no];
            room.solid(1, 1.1, 2.4, 0x34404d, side * 5.6, 0.55, z);
            room.box(0.1, 2.6, 2.2, 0x20262e, side * 7.9, 1.3, z - 3);
            room.solid(0.7, 0.5, 5, 0x2f5d8c, side * 3.6, 0.25, z - 8); room.solid(0.7, 0.5, 5, 0x2f5d8c, side * 5.2, 0.25, z - 8);
            sign(no + (f ? '   ' + f.to.city.toUpperCase() + '   ' + Airport.clock(f.dep) : ''), side * 5.6, z + 1.4);
            if (k % 3 === 0) sit.push([side * 3.6, z - 7], [side * 5.2, z - 9]);
            room.actions.push({ x: side * 4.4, z, reach: 2.2, gateNo: no, get label() { const m = Airport.ticket; return m && m.gate === no ? 'SHOW YOUR BOARDING PASS' : 'GATE ' + no; }, run: () => {
                const m = Airport.ticket, say = (text) => UI.toast(text, 5000);
                if (!m || m.gate !== no) { say('This is gate ' + no + (f ? ', ' + f.airline + ' to ' + f.to.city + ' at ' + Airport.clock(f.dep) : '') + '.' + (m ? ' Your gate is ' + m.gate + '.' : '')); return; }
                if (!m.checked) { say('You have no boarding pass. Check in at the islands by the door.'); return; }
                const left = Airport.minutesLeft();
                if (left > 30) { say('"Boarding starts at ' + Airport.clock(m.dep - 30) + '. Please wait here."'); return; }
                m.boarded = true;
                moveTo(plane(place));
                say('"Thank you, enjoy your flight." Your seat is ' + m.seat + ': walk down the aisle to it.');
            } });
        }
        room.actions.push({ x: 0, z: 74, reach: 1.6, label: 'BACK TO THE MAIN HALL', run: () => { const h = terminal(place); moveTo(h, h.actions.find(q => q.toGates === letter).at); } });
        room.hint = 'Gates ' + letter + '1 to ' + letter + '12: odd numbers on the left, even on the right.' + (t ? ' Your gate is ' + t.gate + '.' : '');
        const r = finishRoom(room, () => {
            for (let k = 0; k < 12; k++) { const side = k % 2 ? 1 : -1; stander(room, side * 6.6, 60 - Math.floor(k / 2) * 24, -side * Math.PI / 2, { shirt: 0x1b4f9c, pants: 0x1d2633 }); }
            sit.forEach(([x, z], i) => stander(room, x, z, x > 0 ? -Math.PI / 2 : Math.PI / 2, Peds.lookFor('waiting ' + letter + i), true));
            for (let i = 0; i < 6; i++) walker(room, () => [[(i % 3) - 1, 68 - i * 8], [(i % 2) * 2 - 1, -60 + i * 10], [0.5 - (i % 2), 10 - i * 5]].map(([x, z]) => ({ x, z, wait: 2 + Math.random() * 4 })), i * 2, { loop: true });
        });
        r.doorIn = room.group.localToWorld(new THREE.Vector3(0, 0.1, 72));
        return r;
    }
    // The inside of the plane, a United Boeing 737-800 (looked up Dec 2026): 8 business seats up
    // front in two rows of 2 + 2, then 162 economy seats, 3 + 3 in rows 3 to 29 with a narrow
    // aisle, the first five rows (Economy Plus, our premium economy) with more room for the legs.
    // Four lavatories (two by the front door, two at the back) and two galleys (front and back).
    // Your seat has nothing in the way; sit down and the plane takes off; the meal comes up the aisle.
    // With `work` it is the same cabin for the air hostess's job (job.js): no ticket and no seat of
    // your own, more passengers, and `hostess` below runs the serving.
    function plane(place, work) {
        const t = work ? { seat: '', cls: '', gate: '' } : Airport.ticket, W = 3.6, D = 33;
        const room = startRoom(place, W, D, 2.3, 0xeeeeea, 0x3a4a63, { below: 30, noDoor: true, lamps: [[0, -9], [0, 9]], lampReach: 20 });
        room.airport = !work;
        const say = (text) => UI.toast(text, 4500);
        // the bins over the seats, the blue light under them, a window by every row
        [-1, 1].forEach(s => {
            room.box(0.7, 0.45, 25, 0xf2f2ee, s * 1.45, 1.98, 0.6);
            room.glow(0.04, 0.03, 25, 0x8fb8ff, s * 1.1, 1.74, 0.6);
            for (let z = 12.4; z > -11.6; z -= 0.79) room.glow(0.03, 0.34, 0.25, 0xcfe8ff, s * 1.735, 1.18, z);
        });
        // the front: the cockpit door, two lavatories on the left, the galley on the right, the
        // door you came in by on the left, and the wall between all that and business
        room.box(W, 2.3, 0.1, 0xdedcd5, 0, 1.15, 16.45);
        room.box(0.8, 1.9, 0.04, 0x6b7380, 0, 0.95, 16.38);                                 // the cockpit door
        room.box(0.04, 1.85, 0.85, 0xc9ccd2, -1.735, 0.95, 13.9);                             // the front door
        const lavs = [];
        const lav = (x, z, w, d, face, n) => {
            room.solid(w, 2.1, d, 0xe4e2dc, x, 1.05, z);
            const fx = face === 'x' ? x - Math.sign(x) * (w / 2 + 0.02) : x, fz = face === 'x' ? z : z + Math.sign(-z) * (d / 2 + 0.02);
            room.box(0.03, 1.85, Math.min(d - 0.2, 0.72), 0xcfcdc6, fx, 0.95, fz);                     // the folding door
            room.glow(0.02, 0.08, 0.3, n === 2 ? 0xff5a4a : 0x4ade80, fx - Math.sign(x) * 0.02, 1.75, fz);   // VACANT green, OCCUPIED red
            lavs.push({ x: face === 'x' ? fx - Math.sign(x) * 0.2 : fx, z: face === 'x' ? fz : fz + Math.sign(-z) * 0.35, n });
        };
        lav(-1.12, 15.95, 1.36, 0.9, 'x', 1); lav(-1.12, 15.0, 1.36, 0.9, 'x', 2);
        // the front galley: counters, carts, ovens, the coffee
        room.solid(1.36, 0.95, 1.8, 0xb9bcc2, 1.12, 0.48, 15.45);
        room.box(1.36, 0.6, 1.8, 0xd4d6da, 1.12, 1.75, 15.45);
        [15.0, 15.9].forEach(z => room.glow(0.02, 0.3, 0.6, 0xffb35a, 0.43, 1.75, z));
        room.box(0.25, 0.3, 0.3, 0x303640, 0.6, 1.1, 15.7);
        // the wall between the front and business, open in the middle
        [-1, 1].forEach(s => room.solid(1.3, 2.0, 0.12, 0xdedcd5, s * 1.15, 1.0, 13.0));
        // the rows: first the seats, then who sits in them
        const rows = [];                                                                   // { row, z, xs, w, color, block }
        for (let r = 1; r <= 2; r++) rows.push({ row: r, z: 13.2 - r * 1.0, xs: [-1.36, -0.64, 0.64, 1.36], w: 0.68, color: 0x2a2f38, block: 0.31, first: true });
        for (let r = 3; r <= 29; r++) rows.push({ row: r, z: r <= 7 ? 9.8 - (r - 3) * 0.86 : 5.5 - (r - 8) * 0.79, xs: [-1.51, -1.01, -0.51, 0.51, 1.01, 1.51], w: 0.48, color: r <= 7 ? 0x23406e : 0x2b3a55, block: 0.31 });
        const mine = work ? null : rows.find(q => q.row === parseInt(t.seat, 10)), myX = mine ? mine.xs[0] : 0, myZ = mine ? mine.z : 0;
        const sitting = [];
        // your wife and kids fly with you, in the seats beside yours (marry.js)
        const fam = !work && mine && window.Marry ? Marry.family().slice(0, mine.xs.length - 1) : [];
        rows.forEach(q => q.xs.forEach((x, i) => {
            room.box(q.w, 0.14, 0.5, q.color, x, 0.46, q.z);                                 // the cushion
            room.box(q.w, q.first ? 0.66 : 0.6, 0.1, q.color, x, q.first ? 0.83 : 0.8, q.z - 0.28);   // the back
            room.box(q.w * 0.8, 0.12, 0.11, q.first ? 0xd9d6cf : 0xe8eef6, x, q.first ? 1.1 : 1.05, q.z - 0.28);   // the cover on the headrest
            room.box(q.w, 0.38, 0.4, 0x23272e, x, 0.2, q.z - 0.02);                          // the legs and the frame
            room.glow(q.first ? 0.3 : 0.22, q.first ? 0.18 : 0.14, 0.02, 0x2b5fa8, x, 0.88, q.z - 0.34);   // the screen on the back
            if (!(q === mine && i <= fam.length) && (q.row * 7 + i * 3) % 5 < (work ? 3 : 2)) sitting.push([x, q.z, q.row]);
        }));
        // armrests between the seats and at the ends of each block of three or two
        rows.forEach(q => [-1, 1].forEach(s => {
            const xs = q.xs.filter(x => x * s > 0).sort((a, b) => a - b);
            const edges = [xs[0] - q.w / 2, ...xs.slice(0, -1).map((x, i) => (x + xs[i + 1]) / 2), xs[xs.length - 1] + q.w / 2];
            edges.forEach(e => room.box(0.05, 0.08, 0.42, 0x4a5160, e, 0.68, q.z - 0.02));
            if (q === mine && s === -1) return;                                          // (your side of your row: free to step into)
            const a = xs[0], b = xs[xs.length - 1], inner = s > 0 ? Math.max(a - q.w / 2, q.block) : -Math.max(-(b + q.w / 2), q.block);
            const outer = s > 0 ? b + q.w / 2 : a - q.w / 2;
            room.blocks.push({ x: (inner + outer) / 2, z: q.z, hx: Math.abs(outer - inner) / 2, hz: 0.3 });
        }));
        // the curtain behind business, drawn back to the walls
        [-1, 1].forEach(s => room.box(0.5, 1.6, 0.04, 0x1b2a5e, s * 1.5, 1.4, 10.6));
        // the over-wing exits: rows 15 and 16, an EXIT sign over each
        [15, 16].forEach(r => { const q = rows.find(o => o.row === r); [-1, 1].forEach(s => { room.box(0.03, 1.0, 0.55, 0xd6d4cc, s * 1.735, 1.0, q.z + 0.35); room.glow(0.02, 0.1, 0.3, 0xff4a3a, s * 1.73, 1.62, q.z + 0.35); }); });
        // the back: two lavatories either side of the aisle, the back galley right across, its door
        lav(-1.12, -12.55, 1.36, 1.2, 'x', 3); lav(1.12, -12.55, 1.36, 1.2, 'x', 4);
        room.solid(W, 0.95, 0.75, 0xb9bcc2, 0, 0.48, -16.0);
        room.box(W, 0.6, 0.5, 0xd4d6da, 0, 1.75, -16.15);
        [-0.9, 0, 0.9].forEach(x => room.glow(0.6, 0.3, 0.02, 0xffb35a, x, 1.75, -15.88));
        [-1.3, 1.3].forEach(x => room.solid(0.32, 1.0, 0.8, 0xa9adb4, x, 0.5, -15.2));      // the meal carts
        room.box(0.04, 1.85, 0.85, 0xc9ccd2, -1.735, 0.95, -14.4);
        room.box(W, 2.3, 0.1, 0xdedcd5, 0, 1.15, -16.45);
        if (!work) lavs.forEach(l => room.actions.push({ x: l.x, z: l.z, reach: 0.9, get label() { return seated ? '' : 'USE THE LAVATORY'; },
            run: () => say(l.n === 2 ? 'OCCUPIED: somebody is in there. Try another one.' : 'You used the lavatory and washed your hands.') }));
        let seated = false, served = false, ate = false, tray = null, crew = null;
        if (!work) room.actions.push({ x: myX, z: myZ, reach: 2.3, get label() { return !seated ? 'SIT DOWN IN ' + t.seat : served && !ate ? 'EAT THE MEAL' : ''; }, run: () => {
            if (!seated) {
                seated = true;
                const o = room.group.localToWorld(new THREE.Vector3(myX, 0, myZ)); Walk.pos.x = o.x; Walk.pos.z = o.z; Walk.yaw = place.yaw;
                room.eye = 1.22;                                                         // (sitting: your eyes come down)
                Airport.depart(Walk.pos);
                say('Seat belt on. The plane is taking off!');
                if (fam.length) Marry.onPlane();
            } else if (served && !ate) {
                ate = true; if (tray) { room.group.remove(tray); tray = null; }
                if (Airport.flight) Airport.flight.ate = true;
                say(t.cls === 'business' ? 'Yum: steak, salad and chocolate cake on a real plate.' : t.cls === 'premium' ? 'Yum: chicken curry and a brownie.' : 'Yum: pasta, a roll and a cookie in a little tray.');
            }
        } });
        if (!work) room.actions.push({ x: -1.1, z: 13.9, reach: 1.0, label: 'GET OFF THE PLANE', run: () => {
            if (seated) return;
            const c = concourse(place, t.gate[0]); moveTo(c, c.actions.find(q => q.gateNo === t.gate).at);
        } });
        room.hint = 'Your seat is ' + t.seat + ': walk down the aisle to it.';
        // the meal: once the plane is up, a flight attendant walks down the aisle to your row
        room.tick = (dt) => {
            if (!crew || !seated || served || !Airport.flight || Airport.flight.phase !== 'cruise') return;
            const goal = myZ + 0.2, dz = goal - crew.position.z, step = 1.2 * dt;
            if (Math.abs(dz) > step) { crew.position.z += Math.sign(dz) * step; crew.rotation.y = dz > 0 ? 0 : Math.PI; Peds.animate(crew, dt, true, false); return; }
            served = true; Peds.animate(crew, dt, false, false); crew.rotation.y = -Math.PI / 2;
            tray = room.box(0.45, 0.04, 0.32, 0xd9d4c7, myX, 0.78, myZ + 0.45);
            say('"Would you like your meal?" Here it is. E: EAT THE MEAL');
        };
        const job = work ? hostess(room, sitting, say) : null;
        const r = finishRoom(room, () => {
            sitting.forEach(([x, z], i) => stander(room, x, z + 0.05, 0, Peds.lookFor('passenger ' + i), true));
            fam.forEach((make, i) => { const g = make(), kid = !!g.userData.p; g.position.set(mine.xs[i + 1], kid ? 0 : -0.3, myZ + 0.05); Peds.sit(g.userData.p || g); room.group.add(g); });
            if (!work) crew = stander(room, 0, 14.9, Math.PI, { shirt: 0x061a40, pants: 0x05080f, woman: true });   // (United's crew in navy; colours here are linear)
            stander(room, 0, -14.6, 0, { shirt: 0x061a40, pants: 0x05080f });                 // (the other one, in the back galley)
        });
        r.doorIn = room.group.localToWorld(new THREE.Vector3(-0.9, 0.1, 13.9));
        if (job) job.built();
        return r;
    }
    // The air hostess at work (the owner asked, Dec 2026: a job where you serve on the 737). One
    // passenger at a time rings: a yellow light bobs over their head and a line says the row and
    // what they want. Drinks and snacks are in the front galley, hot meals in the back one; you
    // fetch the thing and give it to them from the aisle beside their row. A tip for each, more if
    // you were quick, and after eight the flight is over: a bonus at the front door.
    const WANTS = [
        { what: 'a glass of water', kind: 'drink' }, { what: 'an orange juice', kind: 'drink' }, { what: 'a coffee', kind: 'drink' },
        { what: 'a cup of tea', kind: 'drink' }, { what: 'a bag of pretzels', kind: 'drink' }, { what: 'a cookie', kind: 'drink' },
        { what: 'the pasta', kind: 'meal' }, { what: 'the chicken curry', kind: 'meal' }, { what: "a kid's meal", kind: 'meal' }
    ];
    const WHERE = { drink: 'front', meal: 'back' };
    function hostess(room, sitting, say) {
        const TOTAL = 8, TIP = 8, QUICK = 12, BONUS = 30;
        let hand = null, want = null, done = 0, pause = 2.5, clock = 0, earned = 0, marker = null;
        const hint = () => {
            room.hint = done >= TOTAL ? 'Everybody is served. Go to the front door to finish the flight.'
                : !want ? 'Wait for a passenger to ring. Served: ' + done + ' of ' + TOTAL + '.'
                : hand ? 'Take ' + want.what + ' to row ' + want.row + ' (the yellow light).'
                : 'Row ' + want.row + ' wants ' + want.what + ': fetch it in the ' + WHERE[want.kind] + ' galley.';
        };
        const take = (kind) => () => {
            if (done >= TOTAL) return say(room.hint);
            if (!want) return say('Nobody is asking for anything yet.');
            if (want.kind !== kind) return say('Row ' + want.row + ' wants ' + want.what + ': that is in the ' + WHERE[want.kind] + ' galley.');
            hand = kind; hint(); say('You have ' + want.what + '. Take it to row ' + want.row + '.');
        };
        room.actions.push({ x: 0.1, z: 15.4, reach: 1.0, get label() { return want && !hand && want.kind === 'drink' ? 'TAKE ' + want.what.toUpperCase() : ''; }, run: take('drink') });
        room.actions.push({ x: 0, z: -14.9, reach: 1.3, get label() { return want && !hand && want.kind === 'meal' ? 'TAKE ' + want.what.toUpperCase() : ''; }, run: take('meal') });
        // the spot in the aisle by whoever rang: moved to each new passenger (reach 0 until then)
        const serve = { x: 0, z: 0, reach: 0, get label() { return want && hand ? 'GIVE ROW ' + want.row + ' ' + want.what.toUpperCase() : ''; }, run: () => {
            if (!want) return;
            if (!hand) return say(room.hint);
            const tip = clock < 25 ? QUICK : TIP;
            Job.paid('hostess', tip); earned += tip; done++;
            say('"Thank you!" +' + tip + ' coins' + (tip === QUICK ? ' (that was quick)' : '') + '. Served ' + done + ' of ' + TOTAL + '.');
            hand = null; want = null; pause = 3; serve.reach = 0; marker.visible = false;
            hint(); if (done >= TOTAL) UI.toast('Everybody is served and the plane is landing. Go to the front door.', 6000);
        } };
        room.actions.push(serve);
        room.actions.push({ x: -1.1, z: 13.9, reach: 1.0, get label() { return done >= TOTAL ? 'FINISH THE FLIGHT' : 'STOP WORK AND LEAVE THE PLANE'; }, run: () => {
            const all = done >= TOTAL;
            if (all) { Game.addCoins(BONUS); earned += BONUS; }
            leave();
            UI.toast(all ? 'Flight finished: a bonus of ' + BONUS + ' coins. You earned ' + earned + ' coins on this flight.' : 'You left the plane with ' + earned + ' coins earned.', 5000);
        } });
        room.tick = (dt) => {
            if (done >= TOTAL || !marker) return;
            if (want) { clock += dt; marker.children.forEach(m => { m.rotation.y += dt * 3; }); marker.children[0].position.y = 1.98 + Math.sin(clock * 4) * 0.06; return; }
            pause -= dt; if (pause > 0) return;
            const s = sitting[Math.floor(Math.random() * sitting.length)];
            want = Object.assign({ row: s[2] }, WANTS[Math.floor(Math.random() * WANTS.length)]); clock = 0;
            serve.at = room.group.localToWorld(new THREE.Vector3(0, 0.1, s[1])); serve.reach = 0.7;
            marker.position.set(0, 0, s[1]); marker.children[1].position.set(s[0], 1.62, 0); marker.visible = true;
            hint(); UI.toast('Ding! ' + room.hint, 6000);
        };
        hint();
        return { built: () => {
            // a big light over the aisle at their row, seen from either end of the plane, and a small one over their head
            const yellow = new THREE.MeshBasicMaterial({ color: 0xffd21e });
            marker = new THREE.Group();
            const big = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), yellow); big.position.y = 1.98; marker.add(big);
            marker.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.1), yellow));
            marker.visible = false; room.group.add(marker);
            room.hint = 'You are the air hostess on this 737. Wait for a passenger to ring, fetch what they want from a galley and take it to their row.';
        } };
    }
    // start a flight of work from wherever you are: the cabin is built under your feet (job.js)
    P.cabinJob = function () {
        if (P.inside || Walk.room || Walk.passenger || Walk.ride || Walk.cuffed) return 'Step outside first.';
        if (!Walk.active) {
            if (Math.abs(Car.mph) > 3) return 'Stop the car first.';
            Walk.toggle(); if (!Walk.active) return 'Not right now.';
        }
        const at = Walk.pos.clone();
        const place = { kind: 'cabin', name: 'THE 737', p: at.clone(), centre: at.clone(), yaw: 0 };
        const room = plane(place, true);
        P.inside = { place, room }; Walk.enterRoom(room);
        UI.toast(room.hint, 8000);
        return null;
    };

    // ---------- going in and out ----------
    // your own workplace (job.js): the building you rent for your job. Your job's name on the back
    // wall, a desk with a computer, two people who work for you, and WORK at the desk
    function workplace(place) {
        const room = startRoom(place, 9, 9, 3.4, 0xeef0f3, 0x8e959c);
        room.work = true;
        const title = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.56), nameBoard(Job.title(), '#3fd94e', 1024)); title.position.set(0, 2.6, -4.43); room.group.add(title);
        room.solid(3, 0.8, 1, 0x6b4a32, 0, 0.4, -1.5);                        // the desk
        room.box(0.6, 0.4, 0.05, 0x1c2026, 0, 1.05, -1.7); room.glow(0.54, 0.34, 0.02, 0x7fd0ff, 0, 1.05, -1.67);   // its computer
        [-3, 3].forEach(x => { room.solid(1.6, 0.75, 0.8, 0x8a8f98, x, 0.375, -3.2); room.glow(0.4, 0.26, 0.02, 0x9fe8b0, x, 1.0, -3.45); });
        room.solid(2.4, 0.45, 0.8, 0x2f5d8c, -2.8, 0.22, 2.6);                // a sofa for customers
        const kind = Job.kind();
        if (kind.kind === 'engineer' && window.Eng) { Eng.decorate(room); return finishWork(room, place); }   // (tech engineering: projects, parts, the 3D printer: engineer.js)
        if (kind.kind === 'fire' && window.FireJob) {
            // a firefighter really goes out (firejob.js): the alarm at the desk, and the engine handed back beside it
            room.actions.push({ x: 0, z: -0.6, reach: 1.6, label: 'ANSWER THE ALARM', run: () => UI.toast(FireJob.alarm(place), 6000) });
            room.actions.push({ x: 1.4, z: 1.2, reach: 1.1, get label() { return FireJob.onDuty() ? 'GIVE BACK THE FIRE ENGINE' : ''; }, run: () => FireJob.giveBack() });
        } else
        room.actions.push({ x: 0, z: -0.6, reach: 1.6, get label() { return Job.working() ? '' : kind.label; }, run: () => UI.toast(Job.work(), 3000) });
        jobLook(room, kind.kind);
        room.hint = 'Your own ' + Job.title() + '. Press ' + Job.kind().label + ' at the desk for a shift. E at the door to leave.';
        if (kind.kind === 'fire' && window.FireJob) room.hint = 'Your fire station. ANSWER THE ALARM at the desk: you get a fire engine and a fire to put out. E at the door to leave.';
        if (kind.kind === 'pilot' && window.Pilot) {
            // a pilot's Level 2, the cargo plane, at the simulator: open once a Level 1 lesson has landed (pilot.js)
            room.actions.push({ x: 1.15, z: 1.2, reach: 1.1, get label() { return Job.working() ? '' : Pilot.level() >= 2 ? 'FLY LEVEL 2: CARGO PLANE' : 'LEVEL 2 IS LOCKED'; },
                run: () => UI.toast(Pilot.level() >= 2 ? Job.work(2) : 'Level 2 is the cargo plane. Land a Level 1 lesson first (at the desk) to open it.', 4000) });
            room.hint = 'Your flight school (pilot level ' + Pilot.level() + '). FLY LEVEL 1 at the desk; Level 2, the cargo plane, at the simulator. E at the door to leave.';
        }
        return finishWork(room, place);
    }
    // the room is furnished: put the two workers and a customer in it
    function finishWork(room, place) {
        return finishRoom(room, () => {
            stander(room, -3, -2.6, Math.PI, Peds.lookFor(place.name + ' worker 1'), true);
            stander(room, 3, -2.6, Math.PI, Peds.lookFor(place.name + ' worker 2'), true);
            stander(room, -2.8, 2.5, 0, Peds.lookFor(place.name + ' customer'), true);
        });
    }
    // what stands in a workplace besides the desk, by the kind of job (job.js KINDS)
    function jobLook(room, kind) {
        if (kind === 'engineer') { room.solid(1.4, 0.9, 0.8, 0x6a7280, 2.6, 0.45, 1); room.box(0.5, 0.9, 0.5, 0xd0d4da, 2.6, 1.35, 1); room.glow(0.3, 0.08, 0.3, 0x7fd0ff, 2.6, 1.85, 1); room.box(0.16, 0.6, 0.16, 0xff7a1a, 2.3, 1.1, 0.8); }
        else if (kind === 'chef') { room.solid(2.4, 0.9, 0.8, 0xb9bcc2, 2.6, 0.45, 1); [2.0, 2.6, 3.2].forEach(x => room.glow(0.4, 0.04, 0.4, 0xff5a2a, x, 0.92, 1)); room.box(0.4, 0.25, 0.4, 0x8a8f98, 2.6, 1.05, 1); }
        else if (kind === 'doctor') { room.solid(1.0, 0.6, 2.2, 0xf2f4f6, 2.8, 0.3, 1); room.box(0.9, 0.15, 0.5, 0xbfe3ff, 2.8, 0.7, 0.2); room.glow(0.5, 0.5, 0.04, 0xe0303a, 0, 2.2, -4.42); }
        else if (kind === 'teacher') { room.box(4, 1.4, 0.05, 0x1f4d2e, 0, 1.6, -4.42); [-1.5, 0, 1.5].forEach(x => room.solid(0.9, 0.7, 0.6, 0xc9a26b, x, 0.35, 2)); }
        else if (kind === 'pilot') {
            // a flight school: the simulator (a cockpit with its windows lit), a map of the routes and a model plane
            room.solid(1.9, 1.5, 2.0, 0x4a5262, 2.6, 0.75, 1.2);
            room.glow(0.04, 0.5, 1.3, 0x8fd0ff, 1.63, 1.05, 1.2); room.box(0.05, 0.08, 1.9, 0xd8dce2, 1.63, 1.42, 1.2);   // (a side window of the cockpit, lit, under a white stripe)
            room.box(0.03, 0.3, 0.9, 0x02255a, 1.635, 0.45, 1.2);
            room.glow(1.6, 0.55, 0.04, 0x8fd0ff, 2.6, 1.15, 0.18);                           // (the windscreen showing the sky)
            room.box(1.5, 0.12, 0.3, 0x15191f, 2.6, 0.82, 0.05); [2.2, 3.0].forEach(x => room.glow(0.28, 0.16, 0.02, 0x4ade80, x, 0.9, -0.12));   // (the dials)
            room.box(2.6, 1.3, 0.04, 0x1b2a5e, -1.8, 1.7, -4.42); room.glow(2.3, 0.04, 0.02, 0xffd21e, -1.8, 1.7, -4.4);   // (the route map)
            room.box(0.08, 1.0, 0.08, 0x9aa0a8, -3.2, 0.5, 2.6); room.box(1.2, 0.18, 0.18, 0xf2f4f6, -3.2, 1.08, 2.6); room.box(0.12, 0.05, 1.1, 0xf2f4f6, -3.2, 1.1, 2.6); room.box(0.12, 0.35, 0.2, 0x02255a, -3.75, 1.25, 2.6);   // (a model plane on a stand)
        }
        // --- the jobs added Dec 31 2026: a corner of the room each, at the right (x 2.6, z 1.2) and on the back wall ---
        else if (kind === 'fire') {                                           // a fire engine, a hose reel, helmets on the wall
            room.solid(1.8, 1.3, 3.6, 0xc8201c, 2.6, 0.65, 1.2); room.box(1.6, 0.5, 1.0, 0xc8201c, 2.6, 1.55, 2.4); room.glow(0.5, 0.12, 0.2, 0x3aa0ff, 2.6, 1.86, 2.4);
            room.box(0.1, 0.1, 3.2, 0xd8dce2, 1.68, 1.2, 1.0);                 // (the ladder along its side)
            [-2.4, -1.8, -1.2].forEach(x => room.box(0.34, 0.2, 0.3, 0xffd21e, x, 1.9, -4.3));
            room.box(0.5, 0.5, 0.2, 0xe0303a, 1.4, 1.2, -4.38);
        }
        else if (kind === 'astronaut') {                                      // a rocket, a space suit, a screen of the stars
            room.solid(0.9, 0.3, 0.9, 0x4a5262, 2.8, 0.15, 1.2); room.box(0.5, 2.0, 0.5, 0xf2f4f6, 2.8, 1.3, 1.2); room.box(0.34, 0.5, 0.34, 0xe0303a, 2.8, 2.55, 1.2);
            [-1, 1].forEach(d => room.box(0.2, 0.5, 0.06, 0xe0303a, 2.8 + d * 0.35, 0.55, 1.2));
            room.box(0.5, 1.5, 0.3, 0xf2f4f6, -3.4, 0.75, 0.6); room.glow(0.3, 0.26, 0.04, 0x26323f, -3.4, 1.62, 0.76); room.box(0.4, 0.4, 0.36, 0xf2f4f6, -3.4, 1.62, 0.6);
            room.box(3.0, 1.4, 0.04, 0x0a1030, -1.6, 1.6, -4.42); [[-2.6, 1.9], [-1.9, 1.3], [-1.2, 2.0], [-0.6, 1.5], [-2.2, 1.6]].forEach(q => room.glow(0.06, 0.06, 0.02, 0xffffff, q[0], q[1], -4.4));
        }
        else if (kind === 'vet') {                                            // a table for the animals, a row of baskets, a paw on the wall
            room.solid(1.6, 0.85, 0.8, 0xdfe3ea, 2.6, 0.42, 1.2); room.box(0.6, 0.3, 0.35, 0xb9895a, 2.6, 1.0, 1.2); room.box(0.26, 0.26, 0.26, 0xb9895a, 3.0, 1.2, 1.2);
            [0.2, 1.0, 1.8].forEach(z => { room.box(0.6, 0.3, 0.6, 0x9a6b3a, -3.6, 0.15, z); room.box(0.46, 0.1, 0.46, 0xf2c8d0, -3.6, 0.32, z); });
            room.glow(0.5, 0.5, 0.04, 0x3fb86a, 2.2, 2.1, -4.42);
        }
        else if (kind === 'dentist') {                                        // the chair that leans back, the lamp over it, a big tooth
            room.solid(0.8, 0.5, 1.9, 0x9fd6e0, 2.6, 0.25, 1.2); room.box(0.8, 0.7, 0.2, 0x9fd6e0, 2.6, 0.8, 0.3, -0.5);
            room.box(0.06, 1.9, 0.06, 0xb9bcc2, 3.3, 0.95, 0.4); room.box(0.8, 0.06, 0.06, 0xb9bcc2, 2.95, 1.9, 0.4); room.glow(0.3, 0.08, 0.3, 0xfff5cc, 2.6, 1.84, 0.4);
            room.box(0.5, 0.5, 0.06, 0xffffff, 2.2, 2.2, -4.42); [-0.14, 0.14].forEach(d => room.box(0.16, 0.3, 0.06, 0xffffff, 2.2 + d, 1.85, -4.42));
        }
        else if (kind === 'barber') {                                         // two chairs, each before a lit mirror, and the striped pole
            [0.4, 2.0].forEach(z => { room.solid(0.7, 0.5, 0.7, 0x8c1c2a, 2.7, 0.25, z); room.box(0.7, 0.7, 0.12, 0x8c1c2a, 2.7, 0.85, z + 0.3); room.glow(0.04, 1.0, 0.8, 0xcfe8ff, 4.42, 1.5, z); });
            room.box(0.3, 0.9, 1.9, 0x6b4a32, 4.2, 0.45, 1.2);
            room.box(0.18, 1.0, 0.18, 0xffffff, -4.1, 1.5, -4.1); [1.15, 1.5, 1.85].forEach((y, i) => room.box(0.19, 0.12, 0.19, i % 2 ? 0x2a5fd0 : 0xe0303a, -4.1, y, -4.1));
        }
        else if (kind === 'artist') {                                         // easels with paintings, pots of paint, pictures on the wall
            [[2.4, 0.4, 0xffd21e], [3.2, 1.8, 0x3aa0ff]].forEach(q => { room.box(0.08, 1.6, 0.08, 0x9a6b3a, q[0], 0.8, q[1]); room.box(0.9, 0.7, 0.05, 0xfafafa, q[0], 1.3, q[1] + 0.06); room.box(0.5, 0.36, 0.02, q[2], q[0], 1.3, q[1] + 0.09); });
            room.solid(1.0, 0.7, 0.5, 0x6b4a32, -3.4, 0.35, 0.8); [0xe0303a, 0x3fb86a, 0x2a5fd0, 0xffd21e].forEach((c, i) => room.box(0.14, 0.16, 0.14, c, -3.7 + i * 0.2, 0.78, 0.8));
            [[-2.4, 0xff7a1a], [-1.2, 0x8a4fd0], [1.4, 0x3fb86a], [2.6, 0xe0303a]].forEach(q => { room.box(0.8, 0.6, 0.04, 0x2a2018, q[0], 1.7, -4.42); room.box(0.66, 0.46, 0.02, q[1], q[0], 1.7, -4.39); });
        }
        else if (kind === 'music') {                                          // a keyboard, drums, speakers and the mixing desk's lights
            room.solid(1.6, 0.8, 0.5, 0x15191f, 2.6, 0.4, 0.4); room.box(1.5, 0.05, 0.3, 0xfafafa, 2.6, 0.83, 0.42);
            room.solid(0.7, 0.6, 0.7, 0xc8201c, 2.9, 0.3, 2.2); room.box(0.5, 0.3, 0.5, 0xc8201c, 2.1, 0.8, 2.2); room.box(0.5, 0.03, 0.5, 0xd8b84a, 3.5, 1.2, 2.4);
            [-4.0, -3.2].forEach(x => { room.box(0.6, 1.3, 0.5, 0x15191f, x, 0.65, -4.0); room.box(0.36, 0.36, 0.04, 0x3a4250, x, 0.9, -3.74); });
            [0, 1, 2, 3, 4].forEach(i => room.glow(0.08, 0.08 + (i % 3) * 0.1, 0.02, i % 2 ? 0x4ade80 : 0xffd21e, 1.4 + i * 0.2, 2.0, -4.4));
        }
        else if (kind === 'bank') {                                           // the vault's round door, stacks of gold, a counter with a glass front
            room.box(2.0, 2.2, 0.1, 0x8a8f98, 2.6, 1.1, -4.38); room.box(1.4, 1.4, 0.1, 0xb9bcc2, 2.6, 1.2, -4.3); room.box(0.7, 0.1, 0.12, 0x4a5262, 2.6, 1.2, -4.22); room.box(0.1, 0.7, 0.12, 0x4a5262, 2.6, 1.2, -4.22);
            room.solid(1.0, 0.5, 0.8, 0x4a5262, 2.8, 0.25, 1.2); [[0, 0], [0.25, 0], [0.12, 0.13]].forEach(q => room.box(0.22, 0.12, 0.5, 0xe2b93b, 2.68 + q[0], 0.56 + q[1], 1.2));
            room.solid(2.2, 1.0, 0.5, 0x6b4a32, -3.0, 0.5, 0.6); room.box(2.2, 0.7, 0.04, 0xbfe3ff, -3.0, 1.35, 0.6);
        }
        else if (kind === 'lawyer') {                                         // shelves of law books, the scales, a big dark desk for clients
            room.solid(0.4, 2.2, 3.0, 0x4a3020, 4.2, 1.1, 1.0); [0.5, 1.0, 1.5, 2.0].forEach((y, i) => room.box(0.3, 0.3, 2.7, [0x7a1c1c, 0x1f4d2e, 0x1b2a5e, 0x7a5a1c][i], 4.0, y, 1.0));
            room.solid(1.6, 0.8, 0.8, 0x3a2416, 2.2, 0.4, 1.4);
            room.box(0.06, 0.5, 0.06, 0xd8b84a, 2.2, 1.05, 1.4); room.box(0.7, 0.04, 0.04, 0xd8b84a, 2.2, 1.3, 1.4); [-0.33, 0.33].forEach(d => room.box(0.2, 0.04, 0.2, 0xd8b84a, 2.2 + d, 1.1, 1.4));
        }
        else if (kind === 'florist') {                                        // steps of flowers in pots, a bench for making bunches
            [[3.6, 0.9, 0xe0303a], [3.6, 1.5, 0xffd21e], [3.6, 2.1, 0xff7ab8], [3.0, 0.9, 0xff7a1a], [3.0, 1.5, 0x8a4fd0], [3.0, 2.1, 0xffffff]].forEach(q => {
                const up = q[0] > 3.3 ? 0.5 : 0.2;
                room.box(0.3, 0.3, 0.3, 0xb9643a, q[0], up + 0.15, q[1]); room.box(0.06, 0.4, 0.06, 0x2f8a3a, q[0], up + 0.5, q[1]); room.box(0.26, 0.2, 0.26, q[2], q[0], up + 0.8, q[1]);
            });
            room.solid(1.0, 0.5, 2.0, 0x8a6a4a, 3.6, 0.25, 1.5); room.solid(1.0, 0.2, 2.0, 0x8a6a4a, 3.0, 0.1, 1.5);
            room.solid(1.4, 0.8, 0.6, 0xc9a26b, -3.2, 0.4, 0.8); room.box(0.5, 0.3, 0.3, 0xff7ab8, -3.2, 0.95, 0.8);
        }
        else if (kind === 'gamer') {                                          // a gaming desk with three screens, a camera on a stand, a ring light
            room.solid(2.2, 0.75, 0.8, 0x15191f, 2.8, 0.375, 0.6); [-0.7, 0, 0.7].forEach(d => { room.box(0.62, 0.4, 0.05, 0x1c2026, 2.8 + d, 1.05, 0.4); room.glow(0.56, 0.34, 0.02, d ? 0x8a4fd0 : 0x4ade80, 2.8 + d, 1.05, 0.43); });
            room.solid(0.6, 0.5, 0.6, 0xc8201c, 2.8, 0.25, 1.5); room.box(0.6, 0.8, 0.1, 0xc8201c, 2.8, 0.9, 1.8);
            room.box(0.05, 1.5, 0.05, 0x4a5262, 1.4, 0.75, 2.4); room.box(0.22, 0.16, 0.26, 0x15191f, 1.4, 1.55, 2.4); room.glow(0.5, 0.5, 0.04, 0xfff5cc, 1.4, 1.9, 2.5);
        }
        else if (kind === 'photo') {                                          // a white backdrop, two lamps, a camera on three legs
            room.box(0.06, 2.6, 2.6, 0xfafafa, 4.4, 1.3, 1.2); room.box(1.6, 0.04, 2.6, 0xfafafa, 3.6, 0.02, 1.2);
            [0.0, 2.4].forEach(z => { room.box(0.05, 1.8, 0.05, 0x4a5262, 2.6, 0.9, z); room.glow(0.1, 0.5, 0.5, 0xfff5cc, 2.66, 1.8, z); });
            room.box(0.05, 1.3, 0.05, 0x15191f, 1.6, 0.65, 1.2); room.box(0.3, 0.2, 0.2, 0x15191f, 1.6, 1.4, 1.2); room.box(0.16, 0.12, 0.12, 0x4a5262, 1.78, 1.4, 1.2);
        }
        else if (kind === 'writer') {                                         // walls of books and a reading table
            [-2.6, 2.6].forEach(x => { room.box(2.4, 2.4, 0.3, 0x6b4a32, x, 1.2, -4.3); [0.5, 1.1, 1.7, 2.2].forEach((y, i) => room.box(2.2, 0.36, 0.2, [0x7a1c1c, 0x1f4d2e, 0x1b2a5e, 0xc9a26b][(i + (x > 0 ? 1 : 0)) % 4], x, y, -4.14)); });
            room.solid(1.6, 0.75, 1.0, 0xc9a26b, 2.8, 0.375, 1.4); room.box(0.4, 0.06, 0.3, 0xfafafa, 2.8, 0.79, 1.4); room.box(0.3, 0.1, 0.24, 0x7a1c1c, 3.3, 0.8, 1.6);
        }
        else if (kind === 'coach') {                                          // weights on a rack, a punch bag, mats on the floor
            room.solid(1.8, 0.9, 0.5, 0x4a5262, 3.0, 0.45, 0.2); [-0.6, 0, 0.6].forEach(d => { room.box(0.5, 0.08, 0.08, 0xb9bcc2, 3.0 + d, 1.0, 0.2); [-0.22, 0.22].forEach(e => room.box(0.1, 0.24, 0.24, 0x15191f, 3.0 + d + e, 1.0, 0.2)); });
            room.box(0.06, 1.0, 0.06, 0x8a8f98, 3.2, 2.9, 2.2); room.box(0.44, 1.2, 0.44, 0xc8201c, 3.2, 1.7, 2.2);
            [[-3.2, 0.6, 0x2a5fd0], [-3.2, 2.0, 0xe0303a]].forEach(q => room.box(1.6, 0.06, 1.0, q[2], q[0], 0.03, q[1]));
        }
        else if (kind === 'mechanic') { room.solid(1.8, 1.0, 3.6, 0x2f6fd0, 2.6, 0.5, 1.2); [0.2, 2.2].forEach(z => room.box(0.3, 0.6, 0.6, 0x1c1e22, 1.7, 0.3, z)); }
    }
    function enter(place) {
        if (window.Job && Job.owns(place)) { const room = workplace(place); P.inside = { place, room }; Walk.enterRoom(room); UI.toast(room.hint, 5000); return; }
        if (place.kind === 'airport') { const room = terminal(place); P.inside = { place, room }; Walk.enterRoom(room); UI.toast(room.hint, 6000); return; }
        const room = place.kind === 'museum' ? museum(place, 0) : place.kind === 'hotel' ? hotel(place) : place.kind === 'apartment' ? apartment(place) : shop(place);
        P.inside = { place, room };
        Walk.enterRoom(room);
        UI.toast((place.kind === 'museum' ? '' : place.kind === 'shop' ? 'Inside the ' + place.name.toLowerCase() + '. ' : place.kind === 'hotel' ? 'Inside the hotel. ' : 'Inside an apartment. ') + room.hint, 5000);
    }
    function leave() {
        const i = P.inside; if (!i) return;
        P.inside = null;
        if (Walk.room === i.room) Walk.leaveRoom();
        i.room.remove();
    }
    P.leave = leave;
    // marry.js builds its own rooms (a date, the wedding) with the same kit, and walks you into them
    P.kit = { startRoom, finishRoom, stander, nameBoard };
    P.go = (place, room) => { P.inside = { place, room }; Walk.enterRoom(room); };
    P.house = (place, view) => ownHouse(place, view);                       // (realtor.js: a house you are selling)
    P.goHome = (home) => enterHome(home);                                   // (shop.js: straight in from the garage)

    // how a place is called on the button where its board alone reads oddly ("go into the clothes")
    const SAID = { 'CLOTHES': 'CLOTHES SHOP', 'BOOKS': 'BOOK SHOP' };
    // What E (or the big button) would do right here, if anything: { label, run }.
    P.prompt = function () {
        if (!window.Walk || !Game.started || (window.Pilot && Pilot.on)) return null;   // (flying a lesson: nothing to do here)
        if (!Walk.active) return window.Shop && Shop.garagePrompt && !(window.Train && Train.riding) ? Shop.garagePrompt() : null;   // (driving: your garage, if you are by it)
        if (P.inside) {
            const r = P.inside.room, me = Walk.pos;
            if (!r.noDoor && flat(me, r.doorIn) < 1.7) return r.door || { label: 'LEAVE', run: leave };
            // the nearest thing in reach, not the first on the list: in the lab the machines stand
            // 1.6 m apart, and between two of them E worked the wrong one (the owner got ghost
            // drops when he was at the chemistry set, Dec 2026)
            let a = null, best = Infinity;
            r.actions.forEach(x => { const d = flat(me, x.at); if (d < x.reach && d < best) { best = d; a = x; } });
            return a ? { label: a.label, run: a.run } : r.anywhere || { label: '', run: () => UI.toast(r.hint, 2500) };
        }
        if (Walk.passenger) return { label: 'GET OUT', run: () => Walk.toggle(), key: 'V' };
        if (Walk.room || Walk.ride || Walk.cuffed) return null;
        const view = window.Shop ? Shop.viewNear(Walk.pos, REACH + 1) : null;   // a house for sale you came to see: the realtor is at the door
        if (view) return { label: 'SEE THE HOUSE WITH THE REALTOR', run: () => enterViewing(view) };
        const home = window.Shop ? Shop.homeNear(Walk.pos, REACH) : null;    // the door of a house you own
        if (home) return { label: 'GO INTO YOUR HOUSE', run: () => enterHome(home) };
        const friend = window.Shop && Shop.friendHomeNear ? Shop.friendHomeNear(Walk.pos, REACH) : null;   // or of another player's
        if (friend) return { label: 'GO INTO ' + String(friend.name).toUpperCase() + "'S HOUSE", run: () => enterFriend(friend) };
        const listing = window.Job && Job.listingNear(Walk.pos);              // (a realtor at one of his listings' doors: job.js)
        if (listing && window.Realtor) return Realtor.prompt(listing);
        const station = window.Officer && Officer.prompt(Walk.pos);           // (a police officer at a station's door: officer.js)
        if (station) return station;
        const love = window.Marry && Marry.prompt(Walk.pos);                   // (a girl on the sidewalk, or your date waiting by a door: marry.js)
        if (love) return love;
        const pl = P.near(Walk.pos, REACH);
        if (pl) return { label: window.Job && Job.owns(pl) ? 'GO TO WORK: ' + Job.title() : 'GO INTO THE ' + (SAID[pl.name] || pl.name), run: () => enter(pl) };
        const c = Walk.rideOffer();                                         // another player's car right here: G rides along
        return c ? { label: 'RIDE WITH ' + c.label, run: () => Walk.toggle(), key: 'V' } : null;
    };
    // E on foot. True if there was something here to do (else the key goes on to the robbery).
    P.use = function () {
        const p = P.prompt();
        if (!p || p.key) return false;                                      // (G and P have their own keys)
        p.run(); return true;
    };

    let frame = 0;
    P.update = function (dt) {
        if (P.inside) {
            if (!Walk.active || Walk.room !== P.inside.room) { const i = P.inside; P.inside = null; i.room.remove(); }   // (pulled out some other way)
            else { P.inside.room.people.forEach(w => moveWalker(P.inside.room, w, dt)); if (P.inside.room.tick) P.inside.room.tick(dt); }
        }
        // the big button follows what can be done here
        if (frame++ % 6) return;
        const getIn = document.getElementById('getin-btn');                 // (shown only while you are on foot)
        if (getIn) getIn.style.display = window.Walk && Walk.active ? '' : 'none';
        button = button || document.getElementById('place-btn'); if (!button) return;
        const p = P.prompt(), text = p && p.label ? p.label + ' (' + (p.key || 'E') + ')' : '';
        if (text === shown) return;
        shown = text; button.textContent = text; button.style.display = text ? 'block' : 'none';
        button.onclick = () => { button.blur(); const now = P.prompt(); if (now) now.run(); };
    };

    return P;
})();
