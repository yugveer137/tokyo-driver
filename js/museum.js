// museum.js — a little coming and going in the Tech Museum's car park (the owner asked, Dec 2026:
// a few cars pulling up and parking, a few pulling out, people going in and coming back, but
// only a little). world.js builds the museum and its car park (`World.museum`); this file adds
// what moves, while the museum is built and the player is near:
//   - seventeen cars standing in the bays, the same ones every time (solid, through solids.js);
//   - three visits going round for ever, each at its own point of the round: a car comes down
//     Exit 12, along Museum Way and into a bay of the row nearest the road; one or two people
//     get out and walk up the striped walk to the door; a while later they come out again,
//     walk back, the car backs out of the bay and leaves by the on-ramp.
// A moving car waits for the player (in the car or on foot) and for another visitor's car in
// its way. It is not sent to other players: each screen has its own comings and goings.
(function () {
    const L = { built: false, cars: [], visits: [] };
    const UP = new THREE.Vector3(0, 1, 0);
    const KINDS = ['sedan', 'suv', 'hatchback-sports', 'sedan-sports', 'suv-luxury', 'van', 'sedan'];
    const PAINTS = [0xe6e6e6, 0x202428, 0xb9bec4, 0xd0202a, 0x2a62d0, 0x3fa24a, 0xe8801e, 0x35b0c8];
    // the car park in the museum's own frame (see updateMuseum in world.js): x along the road,
    // z out from the middle of the building toward the road
    const FRONT = 22;                                  // the building's front wall
    const ROWS = [32.5, 44.5, 49.5, 61.5];             // the middle of each row of bays
    const OUTER = 61.5;                                // the row nearest the road, where the visitors park
    const AISLE = 55.5;                                // the aisle behind it, which people walk along
    const TARMAC = 71.5;                               // the open strip between that row and the road
    const LANE = 84.5;                                 // Museum Way's lane on the museum's side
    const LAMPS = [-40.1, -13.1, 13.9, 40.9];          // lamp posts stand at these x on the lines between rows
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];

    let m = null, ax = 1;                              // the museum, and which way along x the freeway's s runs
    const ground = (x, z) => Terrain.height(x, z) + 0.09;
    // a point of the museum's frame, in the world, on the ground
    function world(x, z) {
        const v = new THREE.Vector3(x, 0, z).applyAxisAngle(UP, m.yaw); v.x += m.x; v.z += m.z; v.y = ground(v.x, v.z);
        return v;
    }
    const along = (u, z) => world(ax * u, z);          // (u: metres along the road the way its traffic on our side goes)
    function curveOf(points) {
        const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
        c.arcLengthDivisions = 400;
        return { c, len: c.getLength() };
    }
    function newCar() {
        const car = Models.car(pick(KINDS), pick(PAINTS), 4.3, { wheels: true });
        game.scene.add(car);
        return car;
    }
    const gone = (o) => { if (o) game.scene.remove(o); };
    // who is in the car: one person, or two now and then (their looks are kept, so the same people come back out)
    const party = () => (Math.random() < 0.4 ? [0, 1] : [0]).map(() => Peds.lookFor('museum' + Math.random()));

    function setup() {
        m = World.museum; L.built = true;
        const f = Road.at(m.fw, m.s, 0);
        ax = Math.cos(m.yaw) * f.tan.x - Math.sin(m.yaw) * f.tan.z > 0 ? 1 : -1;
        // the same cars in the same bays every time
        let seed = 236; const dice = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
        const xs = [];
        for (let k = 0; k < 37; k++) { const x = -50 + 2.7 * (k + 0.5); if (Math.abs(x) > 6 && !LAMPS.some(l => Math.abs(l - x) < 2)) xs.push(x); }
        // eight bays of the outer row are kept for the visitors
        L.bays = xs.filter(x => Math.abs(x) < 34).filter((x, i) => i % 2 === 0).slice(0, 8).map(x => ({ x, taken: false }));
        ROWS.forEach(z => xs.forEach(x => {
            if (z === OUTER && L.bays.some(b => b.x === x)) return;
            if (dice() > 0.13) return;
            const car = Models.car(KINDS[Math.floor(dice() * KINDS.length)], PAINTS[Math.floor(dice() * PAINTS.length)], 4.3, { wheels: true });
            const p = world(x, z), yaw = m.yaw + (dice() < 0.5 ? Math.PI : 0);
            car.position.copy(p); car.rotation.y = yaw;
            game.scene.add(car); L.cars.push(car);
            Solids.add(L, p.x, p.y, p.z, 0.95, 1.5, { deep: 2.15, yaw });
        }));
        // three visits, each somewhere else in its round, so there is something to see soon. (Four,
        // with shorter stays, had a car on the move most of the time: the owner asked for only a little.)
        L.visits = [0, 1, 2].map(i => ({ i, state: 'away', t: [0, 6, 0][i], people: [], wait: 0, push: 0 }));
        [[0, 14], [2, 65]].forEach(([i, t]) => {       // two are inside already: their cars stand in a bay
            const v = L.visits[i]; v.bay = freeBay(); if (!v.bay) return;
            v.bay.taken = true; v.car = newCar(); parkCar(v); v.state = 'inside'; v.t = t; v.who = party();
        });
    }
    function teardown() {
        L.cars.forEach(gone); L.cars = [];
        L.visits.forEach(v => { gone(v.car); v.people.forEach(p => { gone(p.g); Peds.dispose(p.g); }); Solids.drop(v); });
        L.visits = []; Solids.drop(L); L.built = false;
    }

    // a bay nobody is using, and not the one the player has parked in
    function freeBay() {
        const mine = window.Car && Car.body ? Car.body.position : null;
        const free = L.bays.filter(b => { if (b.taken) return false; const p = world(b.x, OUTER); return !mine || Math.hypot(mine.x - p.x, mine.z - p.z) > 4; });
        return free.length ? pick(free) : null;
    }
    function parkCar(v) {
        const p = world(v.bay.x, OUTER), nose = world(v.bay.x, OUTER - 3);
        v.car.position.copy(p); nose.y = p.y; v.car.lookAt(nose);
        Solids.add(v, p.x, p.y, p.z, 0.95, 1.5, { deep: 2.15, yaw: m.yaw + Math.PI });   // (standing: the player's car hits it)
    }

    // ---- the drives ----
    // in: down Exit 12, along Museum Way in the near lane, a right turn across the tarmac and nose first into the bay
    function wayIn(v) {
        const u = ax * v.bay.x, exit = m.roads[1], pts = [];
        for (let s = 40; s < exit.length - 30; s += 14) { const q = Road.at(exit, s, 0).p.clone(); q.y += 0.03; pts.push(q); }
        for (let a = -285; a < u - 40; a += 30) pts.push(along(a, a < -270 ? 86 : LANE));
        [[-26, LANE], [-14, 82.5], [-6, 77], [-1.2, 71], [0, 66.5], [0, OUTER]].forEach(([du, z]) => pts.push(along(u + du, z)));
        return curveOf(pts);
    }
    // out, backwards: straight back out of the bay, the tail swinging round so the nose ends up pointing along the road
    function wayBack(v) {
        const u = ax * v.bay.x;
        return curveOf([[0, OUTER], [0, 66], [-1.6, 69.7], [-5.2, 71.2], [-8, TARMAC]].map(([du, z]) => along(u + du, z)));
    }
    // ...then forwards: along the tarmac, onto Museum Way and up the on-ramp
    function wayOut(v) {
        const u = ax * v.bay.x, ramp = m.roads[2], pts = [];
        [[-8, TARMAC], [-2, TARMAC], [8, 73], [18, 79.5], [28, 84], [40, LANE]].forEach(([du, z]) => pts.push(along(u + du, z)));
        for (let a = u + 70; a < 150; a += 30) pts.push(along(a, LANE));
        for (let s = 24; s < ramp.length - 20; s += 14) { const q = Road.at(ramp, s, 0).p.clone(); q.y += 0.03; pts.push(q); }
        return curveOf(pts);
    }
    // Is somebody in this car's way? The player always counts; another visitor's car only when it
    // is earlier in the list (so two cars never wait for each other).
    function blocked(v, at, dir) {
        const ahead = at.clone().addScaledVector(dir, 4);
        const near = (p) => p && Math.hypot(p.x - ahead.x, p.z - ahead.z) < 5 && Math.abs(p.y - ahead.y) < 4;
        if (v.push > 0) return false;
        if (window.Car && Car.body && near(Car.body.position)) return true;
        if (window.Walk && Walk.active && !Walk.room && near(Walk.pos)) return true;
        return L.visits.some(o => o.i < v.i && o.car && o.path && near(o.car.position));
    }
    // move the car along its path: `speed(d, left)` is how fast, `back` drives it tail first
    function drive(v, dt, speed, back) {
        const P = v.path, d = Math.min(P.len, v.d), k = d / P.len;
        const at = P.c.getPointAt(k), tan = P.c.getTangentAt(k);
        if (v.push > 0) v.push -= dt;
        if (blocked(v, at, tan)) { v.wait += dt; if (v.wait > 12) { v.wait = 0; v.push = 5; } }   // (nobody waits for ever: after 12 s it goes anyway)
        else { v.wait = 0; v.d += speed(d, P.len - d) * dt; }
        v.car.position.copy(at);
        v.car.lookAt(at.clone().addScaledVector(tan, back ? -1 : 1));
        return v.d >= P.len;
    }

    // ---- the people ----
    // from beside the car: down the line between the bays, along the aisle, up the striped walk to the door
    function walkWay(v, n) {
        const side = n ? -1 : 1, x = v.bay.x + side * 1.25, w = (v.bay.x > 0 ? 1 : -1) * (0.7 + n * 0.9);
        return [[x, OUTER + 0.4], [x, AISLE + n * 0.8], [w, AISLE + n * 0.8], [w, FRONT + 6.5], [w * 0.4, FRONT + 1.3]].map(([px, pz]) => { const q = world(px, pz); q.y -= 0.02; return q; });
    }
    function people(v, coming) {
        for (let n = 0; n < v.who.length; n++) {
            const way = walkWay(v, n); if (coming) way.reverse();
            const g = Peds.person(v.who[n]); g.position.copy(way[0]); game.scene.add(g);
            v.people.push({ g, way, i: 1, rest: n * 0.9, pace: 1.25 + n * 0.08 });
        }
    }
    // everybody walks; true once the last one has arrived (and is gone: into the museum, or into the car)
    function walkAll(v, dt) {
        v.people.forEach(p => {
            if (p.done) return;
            if (p.rest > 0) { p.rest -= dt; return; }
            const to = p.way[p.i], dx = to.x - p.g.position.x, dz = to.z - p.g.position.z, dist = Math.hypot(dx, dz);
            if (dist < 0.08) { if (++p.i >= p.way.length) { p.done = true; gone(p.g); Peds.dispose(p.g); } return; }
            const go = Math.min(dist, p.pace * dt);
            p.g.position.x += dx / dist * go; p.g.position.z += dz / dist * go; p.g.rotation.y = Math.atan2(dx, dz);
            Peds.animate(p.g, dt, true);
        });
        if (v.people.some(p => !p.done)) return false;
        v.people = [];
        return true;
    }

    function step(v, dt) {
        if (v.state === 'away') {
            v.t -= dt; if (v.t > 0) return;
            v.bay = freeBay(); if (!v.bay) { v.t = 10; return; }
            v.bay.taken = true; v.car = newCar(); v.path = wayIn(v); v.d = 0; v.state = 'in';
            v.who = party();
        } else if (v.state === 'in') {
            // 38 mph down the ramp, slowing all the way to walking pace at the bay
            if (drive(v, dt, (d, left) => Math.min(17, 1.4 + 0.14 * left))) { v.path = null; parkCar(v); v.state = 'parked'; v.t = 1.4; }
        } else if (v.state === 'parked') {
            v.t -= dt; if (v.t > 0) return;
            people(v, false); v.state = 'walkIn';
        } else if (v.state === 'walkIn') {
            if (walkAll(v, dt)) { v.state = 'inside'; v.t = rnd(45, 100); }
        } else if (v.state === 'inside') {
            v.t -= dt; if (v.t > 0) return;
            people(v, true); v.state = 'walkOut';
        } else if (v.state === 'walkOut') {
            if (walkAll(v, dt)) { v.state = 'getIn'; v.t = 1.6; }
        } else if (v.state === 'getIn') {
            v.t -= dt; if (v.t > 0) return;
            Solids.drop(v); v.path = wayBack(v); v.d = 0; v.state = 'back';
        } else if (v.state === 'back') {
            if (drive(v, dt, (d, left) => Math.min(1.8, 0.5 + d, 0.5 + left), true)) { v.path = wayOut(v); v.d = 0; v.state = 'out'; v.bay.taken = false; v.bay = null; }
        } else if (v.state === 'out') {
            if (drive(v, dt, (d) => Math.min(20, 1.5 + 0.2 * d))) { gone(v.car); v.car = null; v.path = null; v.state = 'away'; v.t = rnd(40, 100); }
        }
    }

    L.update = function (dt, pos) {
        const mu = window.World && World.museum;
        if (!mu || !mu.loaded) { if (L.built) teardown(); return; }
        if (!window.Models || !Models.ready || !window.Peds) return;
        if (!L.built) setup();
        if (Math.hypot(pos.x - m.x, pos.z - m.z) > 700) return;      // (nobody near enough to see: the round stands still)
        dt = Math.min(dt, 0.1);
        L.visits.forEach(v => step(v, dt));
    };

    window.Museum = L;
})();
