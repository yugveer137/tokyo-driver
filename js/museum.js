// museum.js — a little coming and going in the Tech Museum's car park (the owner asked, Dec 2026:
// a few cars pulling up and parking, a few pulling out, people going in and coming back, but
// only a little). world.js builds the museum and its car park (`World.museum`); this file adds
// what moves, while the museum is built and the player is near:
//   - seventeen cars standing in the bays, the same ones every time (solid, through solids.js);
//   - three visits going round for ever, each at its own point of the round: a car comes down
//     Exit 12, along Museum Way and into a bay of the row nearest the road; one or two people
//     get out and walk up the striped walk to the door; a while later they come out again,
//     walk back, the car backs out of the bay and leaves by the on-ramp.
// Everything is solid (the owner asked, straight after: "needs to be solid"). A visitor's car and
// each walking person carry a kinematic physics box that follows them, as a traffic car's does,
// so the player's car hits them; the standing cars are solids.js spots; and a player on foot is
// pushed out of all of them (`shove`), since nothing else stops somebody walking. So nothing
// may drive into the player either: a moving car looks along its path and waits for as long as
// the player's car, the player on foot, a traffic car or another visitor's car is on it, and a
// person waits for the player's car. It is not sent to other players: each screen has its own
// comings and goings.
(function () {
    const L = { built: false, cars: [], parked: [], visits: [] };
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
    // a physics box that goes where its owner goes (kinematic: it pushes, nothing pushes it)
    function boxFor(wide, high, long) {
        const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
        body.addShape(new CANNON.Box(new CANNON.Vec3(wide / 2, high / 2, long / 2)), new CANNON.Vec3(0, high / 2 + 0.15, 0));
        game.world.addBody(body);
        return body;
    }
    function follow(body, o) {
        body.position.set(o.position.x, o.position.y, o.position.z);
        body.quaternion.set(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
    }
    const unbox = (body) => { if (body) game.world.removeBody(body); };
    function newCar(v) {
        v.car = Models.car(pick(KINDS), pick(PAINTS), 4.3, { wheels: true });
        game.scene.add(v.car);
        v.body = boxFor(1.9, 1.4, 4.3);
    }
    function dropCar(v) { gone(v.car); unbox(v.body); v.car = v.body = null; }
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
            L.parked.push({ x: p.x, z: p.z, yaw });                          // (for somebody on foot, see shove)
        }));
        // three visits, each somewhere else in its round, so there is something to see soon. (Four,
        // with shorter stays, had a car on the move most of the time: the owner asked for only a little.)
        L.visits = [0, 1, 2].map(i => ({ i, state: 'away', t: [0, 6, 0][i], people: [] }));
        [[0, 14], [2, 65]].forEach(([i, t]) => {       // two are inside already: their cars stand in a bay
            const v = L.visits[i]; v.bay = freeBay(); if (!v.bay) return;
            v.bay.taken = true; newCar(v); parkCar(v); v.state = 'inside'; v.t = t; v.who = party();
        });
    }
    function teardown() {
        L.cars.forEach(gone); L.cars = []; L.parked = [];
        L.visits.forEach(v => { dropCar(v); v.people.forEach(p => { gone(p.g); Peds.dispose(p.g); unbox(p.body); }); });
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
        follow(v.body, v.car);
    }

    // ---- the drives ----
    // in: down Exit 12, along Museum Way in the near lane, a right turn across the tarmac and nose first into the bay
    function wayIn(v) {
        const u = ax * v.bay.x, exit = m.roads[1], pts = [];
        // (from past the gore: beside the freeway a solid car doing 38 mph is in the way of one doing 200)
        for (let s = 215; s < exit.length - 30; s += 14) { const q = Road.at(exit, s, 0).p.clone(); q.y += 0.03; pts.push(q); }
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
        // (...and gone before the ramp runs along the freeway's edge)
        for (let s = 24; s < ramp.length - 190; s += 14) { const q = Road.at(ramp, s, 0).p.clone(); q.y += 0.03; pts.push(q); }
        return curveOf(pts);
    }
    // how far a point is from the player's car, taken as a line 2.8 m long down its middle
    function carGap(p) {
        if (!window.Car || !Car.body) return Infinity;
        const b = Car.body.position; if (Math.abs(p.y - b.y) > 4) return Infinity;
        const yaw = Car.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw);
        const t = Math.max(-1.4, Math.min(1.4, (p.x - b.x) * fx + (p.z - b.z) * fz));
        return Math.hypot(p.x - b.x - fx * t, p.z - b.z - fz * t);
    }
    const flat = (a, b) => Math.abs(a.y - b.y) < 4 ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
    // Is somebody on the stretch of path this car is about to drive over? The player's car, the
    // player on foot, a traffic car and another visitor's car all count. Two visitors' cars that
    // are each in the other's way (one backing out as one turns in) would wait for ever, so then
    // the one earlier in the list goes.
    function ahead(v, test) {
        const P = v.path, d = Math.min(P.len, v.d), reach = 6 + (v.pace || 0) * 0.7;
        for (let k = 1.5; k <= reach && d + k <= P.len; k += 1.5) if (test(P.c.getPointAt((d + k) / P.len))) return true;
        return false;
    }
    function blocked(v) {
        const walker = window.Walk && Walk.active && !Walk.room ? Walk.pos : null;
        if (ahead(v, q => carGap(q) < 2.2 || (walker && flat(walker, q) < 1.5))) return true;
        const traffic = window.Traffic ? Traffic.cars.filter(c => c.mesh && flat(c.mesh.position, v.car.position) < 40) : [];
        if (traffic.length && ahead(v, q => traffic.some(c => flat(c.mesh.position, q) < 2.6))) return true;
        return L.visits.some(o => o !== v && o.car && ahead(v, q => flat(o.car.position, q) < 3)
            && !(o.path && v.i < o.i && ahead(o, q => flat(v.car.position, q) < 3)));
    }
    // move the car along its path: `speed(d, left)` is how fast, `back` drives it tail first
    function drive(v, dt, speed, back) {
        const P = v.path, d = Math.min(P.len, v.d), k = d / P.len;
        const at = P.c.getPointAt(k), tan = P.c.getTangentAt(k);
        v.pace = speed(d, P.len - d);
        if (!blocked(v)) v.d += v.pace * dt;
        v.car.position.copy(at);
        v.car.lookAt(at.clone().addScaledVector(tan, back ? -1 : 1));
        follow(v.body, v.car);
        return v.d >= P.len;
    }

    // ---- the people ----
    // from beside the car: down the line between the bays, along the aisle, up the striped walk to the door
    function walkWay(v, n) {
        const side = n ? -1 : 1, x = v.bay.x + side * 1.25, w = (v.bay.x > 0 ? 1 : -1) * (0.7 + n * 0.9);
        return [[x, OUTER + 0.4], [x, AISLE + n * 0.8], [w, AISLE + n * 0.8], [w, FRONT + 6.5], [w * 0.4, FRONT + 1.3]].map(([px, pz]) => { const q = world(px, pz); q.y -= 0.02; return q; });
    }
    // (nobody steps out where the player's car is standing: their box would throw it aside)
    const room = (v, coming) => v.who.every((w, n) => { const way = walkWay(v, n); return carGap(coming ? way[way.length - 1] : way[0]) > 1.6; });
    function people(v, coming) {
        for (let n = 0; n < v.who.length; n++) {
            const way = walkWay(v, n); if (coming) way.reverse();
            const g = Peds.person(v.who[n]); g.position.copy(way[0]); game.scene.add(g);
            const body = boxFor(0.5, 1.7, 0.5); follow(body, g);
            v.people.push({ g, body, way, i: 1, rest: n * 0.9, pace: 1.25 + n * 0.08 });
        }
    }
    // everybody walks; true once the last one has arrived (and is gone: into the museum, or into the car)
    function walkAll(v, dt) {
        v.people.forEach(p => {
            if (p.done) return;
            if (p.rest > 0) { p.rest -= dt; return; }
            const to = p.way[p.i], dx = to.x - p.g.position.x, dz = to.z - p.g.position.z, dist = Math.hypot(dx, dz);
            if (dist < 0.08) { if (++p.i >= p.way.length) { p.done = true; gone(p.g); Peds.dispose(p.g); unbox(p.body); } return; }
            // (the player's car in the way: stand and wait, a person does not walk into a car)
            if (carGap({ x: p.g.position.x + dx / dist * 0.9, y: p.g.position.y, z: p.g.position.z + dz / dist * 0.9 }) < 1.3) { Peds.animate(p.g, dt, false); return; }
            const go = Math.min(dist, p.pace * dt);
            p.g.position.x += dx / dist * go; p.g.position.z += dz / dist * go; p.g.rotation.y = Math.atan2(dx, dz);
            Peds.animate(p.g, dt, true); follow(p.body, p.g);
        });
        if (v.people.some(p => !p.done)) return false;
        v.people = [];
        return true;
    }

    function step(v, dt) {
        if (v.state === 'away') {
            v.t -= dt; if (v.t > 0) return;
            v.bay = freeBay(); if (!v.bay) { v.t = 10; return; }
            v.bay.taken = true; v.path = wayIn(v); v.d = 0;
            // (not on top of the player or a traffic car that is on the ramp just there: try again in a moment)
            const from = v.path.c.getPointAt(0);
            if (carGap(from) < 60 || (window.Traffic && Traffic.cars.some(c => c.mesh && flat(c.mesh.position, from) < 14))) { v.bay.taken = false; v.bay = null; v.path = null; v.t = 3; return; }
            newCar(v); v.state = 'in'; v.who = party();
        } else if (v.state === 'in') {
            // 38 mph down the ramp, slowing all the way to walking pace at the bay
            if (drive(v, dt, (d, left) => Math.min(17, 1.4 + 0.14 * left))) { v.path = null; parkCar(v); v.state = 'parked'; v.t = 1.4; }
        } else if (v.state === 'parked') {
            v.t -= dt; if (v.t > 0 || !room(v, false)) return;
            people(v, false); v.state = 'walkIn';
        } else if (v.state === 'walkIn') {
            if (walkAll(v, dt)) { v.state = 'inside'; v.t = rnd(45, 100); }
        } else if (v.state === 'inside') {
            v.t -= dt; if (v.t > 0 || !room(v, true)) return;
            people(v, true); v.state = 'walkOut';
        } else if (v.state === 'walkOut') {
            if (walkAll(v, dt)) { v.state = 'getIn'; v.t = 1.6; }
        } else if (v.state === 'getIn') {
            v.t -= dt; if (v.t > 0) return;
            v.path = wayBack(v); v.d = 0; v.state = 'back';
        } else if (v.state === 'back') {
            if (drive(v, dt, (d, left) => Math.min(1.8, 0.5 + d, 0.5 + left), true)) { v.path = wayOut(v); v.d = 0; v.state = 'out'; v.bay.taken = false; v.bay = null; }
        } else if (v.state === 'out') {
            if (drive(v, dt, (d) => Math.min(20, 1.5 + 0.2 * d))) { dropCar(v); v.path = null; v.state = 'away'; v.t = rnd(40, 100); }
        }
    }

    // Somebody on foot cannot walk through a car or a person: step them back out of each one.
    // A car is a box 2 m by 4.4 m turned its own way, a person a ring 0.45 m across.
    function shove(pos) {
        const R = 0.3;
        const outOf = (x, z, yaw) => {
            const dx = pos.x - x, dz = pos.z - z; if (dx * dx + dz * dz > 12) return;
            const c = Math.cos(yaw), s = Math.sin(yaw), lx = dx * c - dz * s, lz = dx * s + dz * c;   // (into the car's own frame: z down its length)
            const px = 1.0 + R - Math.abs(lx), pz = 2.2 + R - Math.abs(lz); if (px <= 0 || pz <= 0) return;
            const nx = px < pz ? Math.sign(lx || 1) * px : 0, nz = px < pz ? 0 : Math.sign(lz || 1) * pz;
            pos.x += nx * c + nz * s; pos.z += -nx * s + nz * c;
        };
        L.parked.forEach(k => outOf(k.x, k.z, k.yaw));
        L.visits.forEach(v => {
            if (v.car && Math.abs(v.car.position.y - pos.y) < 3) { const f = v.car.getWorldDirection(new THREE.Vector3()); outOf(v.car.position.x, v.car.position.z, Math.atan2(f.x, f.z)); }
            v.people.forEach(p => {
                if (p.done) return;
                const dx = pos.x - p.g.position.x, dz = pos.z - p.g.position.z, d = Math.hypot(dx, dz);
                if (d < 0.45 + R && d > 0.001) { const k = (0.45 + R - d) / d; pos.x += dx * k; pos.z += dz * k; }
            });
        });
    }

    L.update = function (dt, pos) {
        const mu = window.World && World.museum;
        if (!mu || !mu.loaded) { if (L.built) teardown(); return; }
        if (!window.Models || !Models.ready || !window.Peds) return;
        if (!L.built) setup();
        if (Math.hypot(pos.x - m.x, pos.z - m.z) > 700) return;      // (nobody near enough to see: the round stands still)
        dt = Math.min(dt, 0.1);
        L.visits.forEach(v => step(v, dt));
        if (window.Walk && Walk.active && !Walk.room && !Walk.passenger) shove(Walk.pos);
    };

    window.Museum = L;
})();
