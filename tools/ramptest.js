// ramptest.js — a developer tool, not loaded by the game. It makes self-drive (the Waymo, the
// Uber's driver, the hired driver: they all steer with selfdrive.js) take every ramp that is
// built, one after another, and writes down where it left its lane, hit a wall or got stuck.
// The owner's Uber ended up on top of a ramp wall (Dec 2026) and he asked for every ramp to be
// checked. Load it from the console with the page's own loop stopped:
//
//   window.requestAnimationFrame = () => 0
//   const s = document.createElement('script'); s.src = 'tools/ramptest.js'; document.head.appendChild(s)
//   World.travelTo(World.cities[0]); RampTest.all()      // then read RampTest.results when RampTest.done
//
// RampTest.one(ramp) drives a single ramp and returns its line of the report.
window.RampTest = (function () {
    const T = { results: [], done: true, log: [] };
    const S = SelfDrive;

    // every knock the car takes, with its speed and where (car.js reports each to Car.onImpact,
    // which is features.js's damage counter: that one only counts the hard ones)
    let knocks = [];
    T.hits = [];                        // (and each with the spot, for a look at what stands there)
    const onImpact = Car.onImpact;
    Car.onImpact = function (v) {
        const at = Car.body.position;
        T.hits.push({ v: Math.round(v), mph: Math.round(Car.mph), road: S.road ? S.road.name : '', s: S.road ? Math.round(Road.nearest(S.road, at).s) : 0, x: +at.x.toFixed(1), y: +at.y.toFixed(1), z: +at.z.toFixed(1) });
        if (T.trip && T.trip.cur) T.trip.cur.knocks.push(Math.round(v) + 'm/s ' + (S.road ? S.road.name + ' s' + Math.round(Road.nearest(S.road, at).s) : '') + ' ' + Math.round(Car.mph) + 'mph t' + T.trip.cur.t);
        if (S.road) knocks.push(Math.round(v) + ' m/s at ' + (T.now && S.road === T.now.ramp ? 's' : S.road.name + ' s') + Math.round(Road.nearest(S.road, Car.body.position).s));
        return onImpact && onImpact.apply(this, arguments);
    };

    // ...and what it was that the car hit: T.touched, one line a knock. The car's body is a new
    // one for every car (an Uber is another car), so T.watch() is called every frame of a test.
    T.touched = [];
    let watched = null;
    T.watch = function () {
        if (Car.body === watched) return;
        watched = Car.body;
        watched.addEventListener('collide', (e) => {
            const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v < 3) return;
            const o = e.body, he = o.shapes[0] && o.shapes[0].halfExtents;
            const car = window.Traffic && Traffic.cars.find(c => c.body === o);
            const what = o.isDeck ? 'a deck' : o.spot ? 'a post (' + (T.spotsNear(o.spot.x, o.spot.z, 0.3)[0] || 'solid').split(' at ')[0] + ')' : car ? (car.fixed ? 'road works' : 'a traffic car, ' + Math.round((car.speed || 0) * CFG.MPH) + ' mph on ' + (car.road ? car.road.name : '?')) : o.mass ? 'a moving body' : 'a box';
            T.touched.push(Math.round(v) + ' m/s into ' + what + (he ? ' ' + (he.x * 2).toFixed(1) + ' x ' + (he.y * 2).toFixed(1) + ' x ' + (he.z * 2).toFixed(1) : '') + ' at ' + o.position.x.toFixed(1) + ',' + o.position.y.toFixed(1) + ',' + o.position.z.toFixed(1) +
                ', car at ' + Car.body.position.x.toFixed(1) + ',' + Car.body.position.y.toFixed(1) + ',' + Car.body.position.z.toFixed(1) + ' ' + Math.round(Car.mph) + ' mph on ' + (S.road ? S.road.name + ' s' + Math.round(Road.nearest(S.road, Car.body.position).s) : '?') + (T.trip.cur ? ' t' + T.trip.cur.t : ''));
        });
    };

    // the Uber and the hired driver's trips run on the Waymo's running gear or the player's own
    // car; the test drives the Waymo's
    T.car = function () {
        if (Car.data && Car.data.isWaymo) return;
        const f = Car.body.position;
        Car.spawn(Object.assign({}, CARS.waymo), new THREE.Vector3(f.x, f.y + 0.5, f.z), Car.yaw());
    };

    // put self-drive on a road as if it had just arrived on it, with no goal but the road's end
    function ride(road) {
        S.road = road; S.dir = 1; S.destRoad = road; S.roaming = true;
        S.dest = Road.at(road, road.length, 0).p.clone();
        S.active = true; S.cross = null; S.opts = { ride: true, quiet: true, top: 200 };
        S.lastTow = null; S.kinRoad = null; S.destCity = null; S.stuck = 0; S.turn = null; S.flipTurn = false;
        S.laneIndex = 0;
    }

    // Drive one ramp from its start at the speed self-drive arrives with (45 mph off a freeway,
    // 20 mph off a street), and on for `past` metres of whatever road it hands over to.
    // T.begin sets a drive up and T.step(n) runs up to n frames of it: true once it is over,
    // with the report in T.now.r. In slices, so that a long ramp does not lock the page up.
    T.begin = function (ramp, opts) {
        opts = opts || {};
        const mph = opts.mph || (ramp.isOnramp ? 20 : 45), past = opts.past === undefined ? 90 : opts.past;
        const lane = ramp.lanes.find(l => l.dir === 1) || { offset: 0 };
        const f = Road.at(ramp, opts.s || 4, lane.offset);
        if (S.active) S.cancel(true);
        Car.teleport(f.p.x, f.p.y + 1.0, f.p.z, Road.yawOf(f.tan));
        for (let i = 0; i < 25; i++) game.tick(1 / 60);                       // (the road's physics joins round the car, the car settles on its wheels)
        Traffic.clear();
        const v = mph / CFG.MPH;
        Car.body.velocity.set(f.tan.x * v, f.tan.y * v, f.tan.z * v);
        knocks = [];
        ride(ramp);
        T.now = {
            ramp, past, t: 0, beyond: 0, slow: 0, last: Car.body.position.clone(), trace: opts.trace ? [] : null,
            limit: Math.round((ramp.length + past) / 4 * 60) + 600,           // (enough for 9 mph the whole way)
            r: { name: ramp.name, uid: ramp.uid, len: Math.round(ramp.length), off: 0, offAt: 0, tilt: 1, above: 0, top: 0, stuck: false, next: '', ticks: 0 }
        };
    };
    T.step = function (frames) {
        const N = T.now, r = N.r, ramp = N.ramp;
        let over = false;
        for (let i = 0; i < frames && !over; i++) {
            T.watch();
            game.tick(1 / 60);
            Traffic.clear();
            r.ticks = ++N.t;
            const p = Car.body.position, q = Car.body.quaternion;
            if (!S.active) { r.stuck = true; break; }                          // (self-drive gave up: the stuck watchdog)
            const road = S.road, n = Road.nearest(road, p);
            const ours = road.lanes.filter(l => l.dir === S.dir), mine = ours[Math.min(S.laneIndex, ours.length - 1)];
            // how far the car is from the middle of its lane, measured across the road (Road.nearest
            // only knows the sample points, a few metres apart, so a plain distance would count that too)
            const fr = n.frame, off = Math.abs((p.x - fr.p.x) * fr.right.x + (p.z - fr.p.z) * fr.right.z - (mine ? mine.offset : 0));
            if (road === ramp) {
                if (off > r.off) { r.off = off; r.offAt = Math.round(n.s); }
                r.above = Math.max(r.above, p.y - n.frame.p.y);
            } else {
                N.beyond += p.distanceTo(N.last);
                if (!r.next) r.next = road.name;
                if (road.type === 'ramp') r.offNext = Math.max(r.offNext || 0, off);
            }
            if (N.trace && N.t % 20 === 0) N.trace.push([road === ramp ? 's' + Math.round(n.s) : road.name, off.toFixed(1), Math.round(Car.mph), (Car.assistSteer || 0).toFixed(2), Car.cruise].join(' '));
            r.tilt = Math.min(r.tilt, 1 - 2 * (q.x * q.x + q.z * q.z));
            if (road === ramp) r.top = Math.max(r.top, Car.mph);
            N.slow = Car.mph < 2 ? N.slow + 1 : 0;
            if (N.slow > 200) r.stuck = true;
            N.last.copy(p);
            over = r.stuck || N.beyond > N.past || N.t >= N.limit;
        }
        if (!over && !r.stuck) return false;
        if (N.t >= N.limit) r.slowpoke = true;                                 // (never got to the end)
        if (S.active) S.cancel(true);
        r.knocks = knocks.slice(); knocks = [];
        r.off = +r.off.toFixed(1); r.tilt = +r.tilt.toFixed(2); r.above = +r.above.toFixed(1); r.top = Math.round(r.top);
        if (r.offNext) r.offNext = +r.offNext.toFixed(1);
        // a ramp is 9.8 m wide between its walls: 2.9 m off the middle and the car's side is on the wall
        r.bad = r.stuck || !!r.slowpoke || r.knocks.length > 0 || r.off > 2.9 || r.tilt < 0.85 || r.above > 2.2 || (r.offNext || 0) > 2.9;
        return true;
    };
    T.one = function (ramp, opts) { T.begin(ramp, opts); while (!T.step(600)) { /* all at once */ } return T.now.r; };

    // every built ramp, a quarter of a second of work at a time so the page can breathe (and a
    // tool call can get a word in)
    T.all = function (filter) {
        const list = Road.all.filter(r => r.type === 'ramp' && Object.keys(r.chunks).length && (!filter || filter(r)));
        T.results = []; T.done = false; T.total = list.length; T.stop = false;
        T.car();
        const ch = new MessageChannel();
        let i = 0, going = false;
        ch.port1.onmessage = function () {
            if (T.stop || i >= list.length) { T.done = true; return; }
            try {
                if (!going) { T.begin(list[i]); going = true; }
                if (T.step(60)) { T.results.push(T.now.r); i++; going = false; }
            } catch (e) { T.results.push({ name: list[i].name, uid: list[i].uid, error: String(e), bad: true }); i++; going = false; }
            ch.port2.postMessage(0);
        };
        ch.port2.postMessage(0);
    };

    // The whole game: go to every city in turn and drive each ramp that is built there and has
    // not been driven yet. Takes most of an hour. RampTest.stop = true ends it after the ramp
    // in hand; RampTest.results fills as it goes, each line with the city it was found from.
    T.sweep = function (cities) {
        cities = cities || World.cities.slice();
        T.results = []; T.done = false; T.stop = false; T.seen = {}; T.city = '';
        const ch = new MessageChannel();
        let ci = -1, list = [], i = 0, going = false;
        ch.port1.onmessage = function () {
            try {
                if (T.stop) { T.done = true; return; }
                if (!going && i >= list.length) {                                  // on to the next city
                    ci++;
                    if (ci >= cities.length) { T.done = true; return; }
                    T.city = cities[ci].id;
                    if (S.active) S.cancel(true);
                    World.travelTo(cities[ci]);
                    for (let k = 0; k < 40; k++) game.tick(1 / 60);
                    T.car();
                    list = Road.all.filter(r => r.type === 'ramp' && Object.keys(r.chunks).length && !T.seen[r.uid]);
                    i = 0;
                } else if (!going) {
                    const ramp = list[i];
                    if (!Object.keys(ramp.chunks).length) i++;                     // (it has been taken down since: another city will have it)
                    else { T.seen[ramp.uid] = true; T.begin(ramp); going = true; }
                } else if (T.step(400)) { T.now.r.city = T.city; T.results.push(T.now.r); i++; going = false; }
            } catch (e) { T.results.push({ name: list[i] && list[i].name, city: T.city, error: String(e && e.stack || e), bad: true }); i++; going = false; }
            ch.port2.postMessage(0);
        };
        ch.port2.postMessage(0);
    };

    // the report in short: the bad ones, as text
    T.bad = function () {
        return T.results.filter(r => r.bad).map(r => r.error ? r.name + ' ERROR ' + r.error :
            (r.city ? r.city + ': ' : '') + r.name + ' #' + r.uid + ' len ' + r.len + (r.slowpoke ? ' NEVER FINISHED' : '') + ': off ' + r.off + ' at s' + r.offAt + (r.offNext ? ', next off ' + r.offNext : '') + ', tilt ' + r.tilt + ', above ' + r.above + ', top ' + r.top + 'mph' + (r.knocks.length ? ', knocks ' + r.knocks.join('/') : '') + (r.stuck ? ', STUCK' : '') + ' -> ' + r.next);
    };

    // The ramps with these uids, one after another: RampTest.some([uid, ...]), then
    // RampTest.lines once RampTest.done.
    T.some = function (uids) {
        const list = uids.map(u => Road.byUid(u)).filter(r => r && Object.keys(r.chunks).length);
        T.lines = []; T.done = false;
        T.car();
        const ch = new MessageChannel();
        let i = 0, going = false;
        ch.port1.onmessage = function () {
            try {
                if (i >= list.length) { T.done = true; return; }
                if (!going) { T.begin(list[i]); going = true; }
                else if (T.step(300)) {
                    const r = T.now.r; T.results = [r];
                    T.lines.push(r.bad ? T.bad()[0] : 'ok ' + r.name + ' #' + r.uid + ': off ' + r.off + ', top ' + r.top + 'mph');
                    i++; going = false;
                }
            } catch (e) { T.lines.push('ERROR ' + (e.stack || e)); i++; going = false; }
            ch.port2.postMessage(0);
        };
        ch.port2.postMessage(0);
    };

    // Two decks that run through each other: every place where one built deck road passes over
    // or under another with less room between them than a car needs (the Oakland U-turn loop
    // and a Bay Bridge ramp did, a metre and a half apart). Roads that join are level there,
    // so they do not count.
    T.clashes = function () {
        const decks = Road.all.filter(r => r.frames && !r.spec.conform && Object.keys(r.chunks).length);
        const box = (r) => r.tbox || (r.tbox = r.frames.reduce((b, f) => ({ x0: Math.min(b.x0, f.p.x), x1: Math.max(b.x1, f.p.x), z0: Math.min(b.z0, f.p.z), z1: Math.max(b.z1, f.p.z) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }));
        const out = [];
        decks.forEach((a, i) => decks.forEach((b, j) => {
            if (j <= i) return;
            const A = box(a), B = box(b);
            if (A.x1 < B.x0 - 12 || B.x1 < A.x0 - 12 || A.z1 < B.z0 - 12 || B.z1 < A.z0 - 12) return;
            let from = -1, to = -1, gap = 0;
            a.frames.forEach(f => {
                if (f.p.x < B.x0 - 12 || f.p.x > B.x1 + 12 || f.p.z < B.z0 - 12 || f.p.z > B.z1 + 12) return;
                let best = null, bd = 1e9;
                b.frames.forEach(g => { const d = (g.p.x - f.p.x) ** 2 + (g.p.z - f.p.z) ** 2; if (d < bd) { bd = d; best = g; } });
                const dx = f.p.x - best.p.x, dz = f.p.z - best.p.z;
                const lat = Math.abs(dx * best.right.x + dz * best.right.z), along = Math.abs(dx * best.tan.x + dz * best.tan.z);
                const dy = Math.abs(f.p.y - best.p.y);
                if (lat < b.halfW + a.halfW - 1 && along < b.segLen && dy > 0.7 && dy < 4.2) {
                    const s = Math.round(f.t * a.length);
                    if (from < 0) from = s; to = s; gap = dy;
                }
            });
            if (from >= 0) out.push(a.name + ' #' + a.uid + ' s' + from + '..' + to + ' and ' + b.name + ' #' + b.uid + ', ' + gap.toFixed(1) + ' m apart');
        }));
        return out;
    };

    // The exit boards that stand with a post in a road (there should be none)
    T.boards = function () {
        const out = []; let n = 0, moved = 0;
        game.scene.children.forEach(g => {
            const b = g.userData && g.userData.beside; if (!b) return;
            n++; if (b.s !== b.home) moved++;
            [-4.9, 4.9].forEach(off => {
                const x = g.position.x + off * Math.cos(g.rotation.y), z = g.position.z - off * Math.sin(g.rotation.y);
                Road.all.forEach(rec => {
                    if (!rec.frames) return;
                    let best = null, bd = Infinity;
                    rec.frames.forEach(f => { const d = (f.p.x - x) ** 2 + (f.p.z - z) ** 2; if (d < bd) { bd = d; best = f; } });
                    const dx = x - best.p.x, dz = z - best.p.z;
                    if (Math.abs(dx * best.right.x + dz * best.right.z) < rec.halfW && Math.abs(dx * best.tan.x + dz * best.tan.z) < rec.segLen && best.p.y < g.position.y)
                        out.push(rec.name + ' s' + Math.round(best.t * rec.length) + ' (board home ' + Math.round(b.home) + ', now ' + Math.round(b.s) + ')');
                });
            });
        });
        return { boards: n, moved, inRoad: out };
    };

    // What stands near a spot. solids.js keeps its list to itself, so to use this, write every
    // spot down from the start: before pressing DRIVE, run in the console
    //   window.SpotLog = []; const add = Solids.add; Solids.add = function (o, x, y, z, half, height) { SpotLog.push({ x, y, z, half, height, who: (new Error().stack.split('\n')[2] || '').replace(/^.*\/js\//, '').trim() }); return add.apply(this, arguments); };
    T.spotsNear = function (x, z, r) {
        return (window.SpotLog || []).filter(s => Math.hypot(s.x - x, s.z - z) < (r || 5))
            .map(s => s.who + ' at ' + s.x.toFixed(1) + ',' + s.y.toFixed(1) + ',' + s.z.toFixed(1) + ' half ' + s.half + ' height ' + (+s.height).toFixed(1) + ', ' + Math.hypot(s.x - x, s.z - z).toFixed(1) + ' m off');
    };

    // Real Uber rides from one city to another, the way a player takes them: the car comes, you
    // get in, the driver finds the way. RampTest.trip.run([['sf', 'oakland', 'black', 'street'], ...])
    // ('street': called from a street corner in the middle of the city, else from the freeway),
    // then RampTest.trip.report() once RampTest.trip.done: every road taken, every knock, every
    // time the driver was stuck (TRIES) and whether he had to take the shortcut.
    const P = T.trip = { trips: [], done: true, stop: false, cur: null };
    P.start = function (fromId, toId, kind, where) {
        const from = World.cities.find(c => c.id === fromId), to = World.cities.find(c => c.id === toId);
        if (S.active) S.cancel(true);
        World.travelTo(from);
        for (let i = 0; i < 60; i++) game.tick(1 / 60);
        if (where === 'street') {
            const p = from.toWorld(from.streetX(Math.round(from.cols / 2)), from.streetZ(Math.round(from.rows / 2)));
            Car.teleport(p.x, Terrain.height(p.x, p.z) + 1.2, p.z, 0);
            for (let i = 0; i < 200; i++) game.tick(1 / 60);
        }
        Car.body.velocity.set(0, 0, 0);
        for (let i = 0; i < 60; i++) game.tick(1 / 60);
        Game.state.coins = Math.max(Game.state.coins, 500);
        Uber.button();
        S.pick(to);
        const b = document.querySelector('#uber-options .ride[data-kind="' + (kind || 'black') + '"]');
        if (!b) return 'no ride button';
        b.click();
        P.cur = { from: fromId, to: toId, where: where || 'freeway', t: 0, knocks: [], roads: [], tilt: 1, phase: '', tries: 0, end: '' };
        P.done = false;
        return Uber.phase;
    };
    P.step = function (frames) {
        const cur = P.cur;
        for (let i = 0; i < frames; i++) {
            T.watch();
            game.tick(1 / 60); cur.t++;
            const q = Car.body.quaternion; cur.tilt = Math.min(cur.tilt, 1 - 2 * (q.x * q.x + q.z * q.z));
            if (Uber.phase !== cur.phase) { cur.phase = Uber.phase; cur.roads.push('[' + cur.phase + ' t' + cur.t + ']'); }
            if (Uber.phase === 'ride') {
                const r = S.road, name = r ? r.name + (r.type === 'ramp' ? '#' + r.uid : '') : '-';
                // (at a corner self-drive names the two streets in turn: each is written down once)
                if (name !== cur.lastRoad && name !== cur.roadBefore) { cur.roadBefore = cur.lastRoad; cur.roads.push(name + ' t' + cur.t); }
                cur.lastRoad = name;
                if ((Uber.tries || 0) !== cur.tries) { cur.tries = Uber.tries || 0; if (cur.tries) cur.roads.push('TRIES ' + cur.tries + ' t' + cur.t + ' at ' + (r ? r.name + ' s' + Math.round(Road.nearest(r, Car.body.position).s) : '?')); }
                if (Uber.cut && !cur.cut) { cur.cut = true; cur.roads.push('SHORTCUT t' + cur.t); }
            }
            const over = cur.phase === 'idle' || cur.phase === 'leaving';
            if (over || cur.t > 60 * 60 * 14) { cur.end = over ? (Uber.early ? 'LET OUT EARLY' : 'arrived') : 'TIMEOUT'; cur.tilt = +cur.tilt.toFixed(2); P.trips.push(cur); return true; }
        }
        return false;
    };
    P.run = function (list) {
        P.done = false; P.stop = false;
        const ch = new MessageChannel();
        let i = 0, going = false;
        ch.port1.onmessage = function () {
            try {
                if (P.stop || (!going && i >= list.length)) { P.done = true; return; }
                if (!going) {
                    const a = list[i], phase = P.start(a[0], a[1], a[2], a[3]);
                    if (phase !== 'coming') { P.trips.push({ from: a[0], to: a[1], end: 'NOT STARTED ' + phase }); i++; } else going = true;
                } else if (P.step(400)) { i++; going = false; }
            } catch (e) { P.trips.push({ error: String(e && e.stack || e) }); i++; going = false; }
            ch.port2.postMessage(0);
        };
        ch.port2.postMessage(0);
    };
    P.report = () => P.trips.map(c => c.error ? 'ERROR ' + c.error : c.from + '>' + c.to + ' ' + (c.where || '') + ': ' + c.end +
        (c.t ? ' in ' + Math.round(c.t / 60) + 's, tilt ' + c.tilt + ', knocks [' + c.knocks.join('; ') + '] ' + c.roads.join(' > ') : ''));

    return T;
})();
