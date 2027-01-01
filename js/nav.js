// tokyo-driver1 v2 — the way to the address set on the map (SelfDrive.pin), as a sat-nav gives it.
// The owner had a straight pink line from his car to the pin and said: it should show on the
// freeway, not across the fields, and tell you when to exit, on the exit line. So this works out
// a route along the roads and says the next thing to do:
//
//   Nav.route = { pts: [points along the road, from the car], text: 'Exit 414 San Mateo in 3.2 km' }
//
// minimap.js draws `pts` as the pink line; `text` goes in the strip at the foot of the screen
// (#nav-status) and is said again as a toast 800 m and 250 m before an exit.
//
// The Bay Area is planned as a small graph of its cities and towns (`build`): neighbours along a
// freeway, the three bay bridges, the country roads to the western freeways, the Golden Gate to
// Sausalito, and I-880 running into US-101 above San Jose. The shortest way through it (`way`)
// gives the place to leave the road you are on: a city's exit, a bridge's exit, an on-ramp, a
// country road. The line is then laid along that road as far as there, and on down the exit
// ramp when it is built. Every exit is where world.js puts it: a city's own exit 1200 m before
// it on its own side (650 for a town), the far-side one 1000 m before it the other way; a
// bridge's exits 1760 m (southbound) and 2100 m (northbound) past its city on US-101, and
// 100 m / 440 m past where it lands on I-880.
window.Nav = (function () {
    const N = { route: null };
    let graph = null, clock = 0, told = {}, strip = null;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    // a distance along the road ahead, said in real miles (config.js `Real`): the road is taken to lead toward the address
    let from = null, toward = null;
    const far = (m) => Real.say(from && toward ? Real.ahead(from, toward, m) : m * 3);
    const built = (r) => r && Object.keys(r.chunks).length > 0;
    const byId = (id) => World.cities.find(c => c.id === id);
    // which way along a freeway is south (+z in this world), as 'South' or 'North' for a direction of travel
    // (`at`: which way the freeway runs at that place along it; Highway 256 goes round the top of the bay)
    const compass = (fw, t, at) => { const s0 = at === undefined ? fw.length * 0.4 : Math.max(0, at - 300), s1 = at === undefined ? fw.length * 0.6 : Math.min(fw.length, at + 300), a = Road.at(fw, s0, 0).p, b = Road.at(fw, s1, 0).p; return (b.z > a.z) === (t === 1) ? 'South' : 'North'; };
    // where a city's exit leaves the freeway for traffic going `t`
    const exitS = (c, t) => (t === c.side ? c.s - c.side * (c.town ? 650 : 1200) : c.s + c.side * 1000);
    // ...and where its on-ramp for going `t` leaves the frontage road, as a point on that road
    function rampStart(c, t) {
        const s = t === c.side ? c.s + c.side * (c.town ? 170 : 620) : c.s - c.side * 100;
        const q = Road.at(c.fw, Math.max(0, Math.min(c.fw.length, s)), 0).p;
        return c.collector ? Road.nearest(c.collector, q).frame.p.clone() : q.clone();
    }
    // a bridge: where it lies along each of its two freeways
    function bridgeOf(owner) {
        const other = byId(owner.bridge.to), z = Road.at(owner.fw, owner.s + 2200, 0).p.z;
        return { owner, other, name: owner.bridge.name, z, sWest: owner.s + 2200, sEast: Road.nearest(other.fw, V(other.center.x, 0, z)).s };
    }

    // ---------- the map as a graph ----------
    // A metre of country road or of a town's streets counts as two and a half of freeway: they
    // are that much slower, and by plain distance the way from Oakland to Napa went back over the
    // Bay Bridge and through San Francisco and Sausalito instead of straight up I-880.
    const SLOW = 2.5;
    let links = [];                     // each way from a freeway into a town up a side freeway: { town, root, rootS, first, base }
    function build() {
        graph = {}; links = [];
        const add = (a, b, w, e) => { (graph[a.id] = graph[a.id] || []).push(Object.assign({ to: b, w }, e)); };
        const both = (a, b, w, e) => { add(a, b, w, e); add(b, a, w, e); };
        World.freeways.forEach(fw => {
            const on = World.cities.filter(c => c.fw === fw && !c.parentCity).sort((a, b) => a.s - b.s);
            for (let i = 0; i + 1 < on.length; i++) both(on[i], on[i + 1], on[i + 1].s - on[i].s, { kind: 'fw', fw });
        });
        World.cities.forEach(c => {
            if (c.bridge && byId(c.bridge.to)) both(c, byId(c.bridge.to), 2200 + flat(c.center, byId(c.bridge.to).center), { kind: 'bridge', owner: c });
            if (c.satellite) both(c, c.satellite, flat(c.center, c.satellite.center) * SLOW, { kind: 'road', name: 'the Golden Gate Bridge' });
        });
        // (a road that runs into a freeway's end is only part of the way: the rest is that freeway, as far as the city)
        (World.connectors || []).forEach(k => both(k.from, k.to, flat(k.a, k.b) * SLOW + 600 + (k.joins ? k.joins.length - k.to.s : 0), { kind: 'road', name: k.name, k }));
        // I-880 southbound runs into US-101 above San Jose (one way: 101 has no fork back onto it)
        const f101 = World.freeways[0], f880 = World.freeways[1];
        if (f101 && f880) {
            const end = Road.at(f880, f880.length, 0).p, join = Road.nearest(f101, end);
            const last = World.cities.filter(c => c.fw === f880 && !c.parentCity).sort((a, b) => b.s - a.s)[0];
            const next = World.cities.filter(c => c.fw === f101 && !c.parentCity && c.s > join.s).sort((a, b) => a.s - b.s)[0];
            if (join.dist < 400 && last && next) add(last, next, (f880.length - last.s) + (next.s - join.s), { kind: 'merge', fw: f880 });
        }
        // two freeways that start back to back are one road (Highway 256 and I-880, round the top
        // of the bay): from the first city on the one, toward its start, to the first on the other
        World.freeways.forEach(fw => {
            const other = fw.joinStart; if (!other) return;
            const first = (f) => World.cities.filter(c => c.fw === f && !c.parentCity).sort((a, b) => a.s - b.s)[0];
            const a = first(fw), b = first(other);
            if (a && b) add(a, b, a.s + b.s, { kind: 'join', fw, t: -1, onto: other });
        });
        // a town on a freeway that leaves another one by an interchange (San Ramon on I-680,
        // off I-80, off Highway 256): from the place that interchange is on the freeway all the
        // others hang on (`root`), to the cities either way along it and along the freeway that
        // starts back to back with it
        World.freeways.forEach(fw => {
            const on = World.cities.filter(c => c.fw === fw && !c.parentCity).sort((a, b) => a.s - b.s);
            if (!fw.branch || !on.length) return;
            let root = fw, rootS = 0, far = on[0].s, first = fw;
            while (root.branch) {
                first = root; far += rootS; rootS = root.branch.s; root = root.branch.from;
                // (the towns on a road passed on the way up: San Ramon on I-680 to Vallejo and the rest of I-80)
                if (root.branch) {
                    const r = root, rs = rootS, f1 = first, base = far;
                    World.cities.forEach(c => { if (!c.parentCity && c.fw === r) both(on[0], c, base + Math.abs(c.s - rs), { kind: 'branch', root: r, rootS: rs, first: f1 }); });
                    links.push({ town: on[0], root: r, rootS: rs, first: f1, base });
                }
            }
            World.cities.forEach(c => {
                if (c.parentCity) return;
                const d = c.fw === root ? Math.abs(c.s - rootS) : root.joinStart && c.fw === root.joinStart ? rootS + c.s : -1;
                if (d >= 0) both(on[0], c, far + d, { kind: 'branch', root, rootS, first });
            });
            links.push({ town: on[0], root, rootS, first, base: far });
            // ...and the other way out of the town: on down its freeway, onto the one that runs
            // on from its end (Highway 236) and by that one's interchange onto I-880. Highway 236
            // is left from I-880 South and runs back onto I-880 South only (`flip`), so from the
            // town to a city north of there costs a turn round at the next exit.
            const on2 = fw.joinEnd, b2 = on2 && on2.branch, last = on[on.length - 1];
            if (b2) World.cities.forEach(c => {
                if (c.parentCity || c.fw !== b2.from) return;
                const w = (fw.length - last.s) + on2.length + Math.abs(c.s - b2.s), e = { kind: 'branch', root: b2.from, rootS: b2.s, first: on2 };
                add(c, last, w + (b2.flip && c.s > b2.s ? 7000 : 0), e);       // (the exit is on the other side: on past it, round and back)
                add(last, c, w + (b2.flip && c.s < b2.s ? 3500 : 0), e);
            });
            if (b2) links.push({ town: last, root: b2.from, rootS: b2.s, first: on2, base: (fw.length - last.s) + on2.length });
        });
    }
    // a freeway and the ones it is reached by, nearest first: I-680, I-80, Highway 256
    const chain = (fw) => { const out = []; for (let f = fw; f; f = f.branch && f.branch.from) out.push(f); return out; };
    // the shortest way from wherever `start` says ({ city id: metres to it }) to a city:
    // [{ city, via: the edge that leads to it }]
    function way(start, dest) {
        const cost = {}, from = {}, done = {};
        Object.keys(start).forEach(id => { cost[id] = start[id]; });
        for (;;) {
            let id = null;
            Object.keys(cost).forEach(k => { if (!done[k] && (id === null || cost[k] < cost[id])) id = k; });
            if (id === null) return null;
            if (id === dest.id) break;
            done[id] = true;
            (graph[id] || []).forEach(e => { const c = cost[id] + e.w; if (cost[e.to.id] === undefined || c < cost[e.to.id]) { cost[e.to.id] = c; from[e.to.id] = { id, e }; } });
        }
        const path = [];
        for (let id = dest.id; id; id = from[id] ? from[id].id : null) path.unshift({ city: byId(id), via: from[id] ? from[id].e : null });
        return path;
    }

    // ---------- where you are ----------
    function where(p, yaw) {
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const onDeck = (road) => {
            const n = Road.nearest(road, p), f = n.frame;
            if (n.dist > road.width / 2 + 3 || Math.abs(p.y - f.p.y) > 3.5) return null;   // (3.5 m: a ground ramp turning under the deck is 4 m below it, and counted as the freeway: "turn round")
            return { road, s: n.s + (p.x - f.p.x) * f.tan.x + (p.z - f.p.z) * f.tan.z, t: fx * f.tan.x + fz * f.tan.z >= 0 ? 1 : -1, lat: (p.x - f.p.x) * f.right.x + (p.z - f.p.z) * f.right.z };
        };
        const f = onDeck(World.freewayAt(p).fw);
        if (f) return { kind: 'fw', fw: f.road, s: f.s, t: f.t, lat: f.lat };
        let b = null;
        Road.all.forEach(r => { if (!b && r.isBridge && built(r)) b = onDeck(r); });
        if (b) { const owner = World.cities.find(c => c.bridge && c.roads.indexOf(b.road) !== -1); if (owner) return { kind: 'bridge', road: b.road, s: b.s, t: b.t, bridge: bridgeOf(owner) }; }
        const city = cityAt(p, 120, 14);
        return { kind: city ? 'city' : 'open', city };
    }
    // The city a point is in: within its grid, or on its frontage road, which runs 400 m and
    // more past the grid at both ends. Out there the sat-nav took the car to be in open country
    // and drew a straight line across the grass to the address (the owner: "it doesn't know the
    // Frontage Road", Dec 2026).
    function cityAt(p, pad, beside) {
        return World.cities.find(c => flat(c.center, p) < c.radius + pad)
            || World.cities.find(c => c.collector && built(c.collector) && Road.nearest(c.collector, p).dist < beside) || null;
    }

    // ---------- lines along roads ----------
    const lane = (road, t) => { const ls = road.lanes.filter(l => l.dir === t); return ls.length ? ls[ls.length - 1].offset : 0; };
    // along a road in its outer lane from s0 to s1 (never more than 5 km of it)
    function along(road, s0, s1, t) {
        const out = [], off = lane(road, t), a = Math.max(0, Math.min(road.length, s0));
        const b = Math.max(0, Math.min(road.length, a + Math.max(-5000, Math.min(5000, s1 - a))));
        const n = Math.max(1, Math.ceil(Math.abs(b - a) / 20));
        for (let i = 0; i <= n; i++) out.push(Road.at(road, a + (b - a) * i / n, off).p);
        return out;
    }
    const whole = (road) => { const out = []; for (let s = 0; s <= road.length; s += 12) out.push(Road.at(road, s, 0).p); out.push(Road.at(road, road.length, 0).p); return out; };
    // the built ramp that leaves `fw` going `t` at about `s` (an exit), or leaves the ground at `p` (an on-ramp)
    function rampAt(fw, s, t, owners) {
        let best = null;
        owners.forEach(c => (c && c.roads || []).forEach(r => {
            if (!r.isExit || r.from !== fw || !built(r)) return;
            const a = Road.nearest(fw, Road.at(r, 0, 0).p), tan = Road.at(r, 4, 0).tan, ft = a.frame.tan;
            if (Math.abs(a.s - s) < 90 && (tan.x * ft.x + tan.z * ft.z) * t > 0) best = r;
        }));
        return best;
    }
    function onRampAt(c, p) { return (c.roads || []).find(r => r.isOnramp && built(r) && flat(Road.at(r, 0, 0).p, p) < 45) || null; }
    // through a city's grid: along the street you are on first, then across (the streets are square to each other)
    function streets(city, a, b, yaw) {
        if (!city) return [a, b];
        const la = city.toLocal(a.x, a.z), lb = city.toLocal(b.x, b.z), ahead = city.toWorld(la.lx, la.lz + 10);
        // The frontage road lies beside the grid (local x beyond W/2: the freeway's side) and only
        // every second street of the grid comes out to it. From it to a place in the grid: along
        // it to the street that comes out nearest the place, in along that street, then to the
        // place. From the grid to a place on it (an on-ramp's start): out by the nearest such
        // street and along the frontage road. Both on it: straight along it.
        const alongZ = Math.abs((ahead.x - a.x) * Math.sin(yaw) + (ahead.z - a.z) * Math.cos(yaw)) > 7;      // facing up or down the grid's own z
        const edge = city.W / 2 + 12, outA = la.lx > edge, outB = lb.lx > edge;
        if (city.collector && (outA || outB)) {
            if (outA && outB) return [a, b];
            let zs = null, least = Infinity;                                    // (the street that makes the shortest way of it)
            for (let i = 0; i <= city.rows; i += 2) { const z = city.streetZ(i), d = Math.abs(z - la.lz) + Math.abs(z - lb.lz); if (d < least - 1) { least = d; zs = z; } }
            const at = (lx, lz) => { const w = city.toWorld(lx, lz); return V(w.x, a.y, w.z); };
            // (in the grid on a cross street: along it to the next corner first, never through the houses)
            if (!outA && !alongZ && Math.abs(la.lz - zs) > 8) {
                const side = city.toWorld(la.lx + 10, la.lz), hx = (side.x - a.x) * Math.sin(yaw) + (side.z - a.z) * Math.cos(yaw) > 0 ? 1 : -1;   // which way along it you face
                let xc = la.lx, near = Infinity;
                for (let j = 0; j <= city.cols; j++) { const x = city.streetX(j), d = (x - la.lx) * hx; if (d > -4 && d < near) { near = d; xc = x; } }
                return [a, at(xc, la.lz), at(xc, zs), at(lb.lx, zs), b];
            }
            return [a, at(la.lx, zs), at(lb.lx, zs), b];
        }
        const corner = alongZ ? city.toWorld(la.lx, lb.lz) : city.toWorld(lb.lx, la.lz);
        return [a, V(corner.x, a.y, corner.z), b];
    }

    // ---------- the plan ----------
    function plan(me, yaw, pin) {
        from = me; toward = pin.p || pin;
        // San Francisco Airport (airport.js): its road, Airport Blvd, is in no graph. On the road,
        // follow it; anywhere else, the way is to where it starts on the west side of San
        // Francisco, and then along it (the owner: the sat-nav did not lead to the airport, Dec 2026)
        const ap = window.Airport && Airport.list.find(a => a.road && flat(pin.p, a) < 700);
        if (ap && flat(me, ap) > 520) {
            const r = ap.roadRec, last = ' to ' + ap.name;
            if (r && built(r)) {
                const n = Road.nearest(r, me);
                if (n.dist < 14 && Math.abs(n.frame.p.y - me.y) < 4) {
                    const pts = []; for (let i = 0; i <= 40; i++) pts.push(Road.at(r, n.s + (r.length - n.s) * i / 40, 0).p);
                    pts.push(pin.p);
                    return { pts, text: 'Follow ' + ap.road + last + ' \u00b7 ' + far(r.length - n.s) };
                }
            }
            const q = ap.points[0], start = { p: V(q[0], me.y, q[2]), label: ap.road + ', ' + ap.from };
            const res = plan(me, yaw, start);
            res.text += ', then ' + ap.road + last;
            if (r && built(r)) whole(r).forEach(w => res.pts.push(w));
            return res;
        }
        // (and away from an airport: back along its road to the city)
        const off = window.Airport && !ap && Airport.side(me), back = off && off.roadRec;
        if (back && built(back)) {
            const n = Road.nearest(back, me), pts = [me];
            for (let i = 0; i <= 40; i++) pts.push(Road.at(back, n.s * (1 - i / 40), 0).p);
            return { pts, text: 'Follow ' + off.road + ' to ' + off.city + ' \u00b7 ' + far(n.s) };
        }
        const here = where(me, yaw), dist = flat(me, pin.p);
        // (an address on the freeway where it passes a city is on the freeway, not in the city's streets)
        const deck = World.freewayAt(pin.p), onDeck = deck.n.dist < deck.fw.halfW + 3;
        const inCity = onDeck ? null : cityAt(pin.p, 150, 30);
        const spot = inCity ? null : deck;                                    // an address out on a freeway
        // (an address on a freeway with no city of its own, I-80: the way there is the way to the
        // nearest city on the road it leaves, Highway 256, and then its exit)
        const onFw = (f) => World.cities.filter(c => c.fw === f && !c.parentCity);
        let home = spot && spot.fw, homeS = spot && spot.n.s;
        while (home && home.branch && !onFw(home).length) { homeS = home.branch.s; home = home.branch.from; }
        const dest = inCity || onFw(home).sort((a, b) => Math.abs(a.s - homeS) - Math.abs(b.s - homeS))[0];
        // the freeway the address is on or its city stands on, and the freeways that one is reached by
        const goal = chain(spot ? spot.fw : dest && dest.fw);
        const town = (f) => onFw(f)[0] || (f.joinEnd && onFw(f.joinEnd)[0]);  // the town on a freeway, or on the one it runs into: San Ramon
        const plain = (pts, text) => ({ pts, text: text || pin.label + ' · ' + far(dist) });
        // (from the streets a spot on the freeway is reached by a ramp, however near it is; and so is a spot on another freeway than the one you are on)
        const close = dist < 500 && !(onDeck && (here.kind === 'city' || (here.kind === 'fw' && here.fw !== deck.fw)));
        if (!dest || close || (here.kind === 'city' && here.city === inCity)) return plain(streets(here.kind === 'city' ? here.city : inCity, me, pin.p, yaw));

        // --- at the Tech Museum: it is no city, but it has two on-ramps of its own ---
        // (the owner sent a picture of a straight pink line from its car park, Dec 2026.) Each
        // on-ramp is tried as if the car were already on Highway 236 just past where it joins:
        // the first whose route does not say "turn round" is the one to take.
        const mus = World.museum;
        if (here.kind === 'open' && mus && mus.loaded && mus.roads && flat(me, mus) < 560) {
            for (const r of mus.roads.filter(q => q.type === 'ramp' && /on-ramp/.test(q.name) && built(q))) {
                const sIn = Road.nearest(mus.fw, Road.at(r, 0, 0).p).s, sOut = Road.nearest(mus.fw, Road.at(r, r.length, 0).p).s, t = sOut > sIn ? 1 : -1;
                const f = Road.at(mus.fw, sOut + t * 150, lane(mus.fw, t));
                const res = plan(f.p, Math.atan2(f.tan.x * t, f.tan.z * t), pin);
                if (!res || /^Turn round/.test(res.text)) continue;
                const pts = [me.clone()], way0 = mus.roads[0];
                if (way0 && way0.type !== 'ramp' && built(way0)) pts.push(Road.at(way0, Road.nearest(way0, me).s, 0).p);   // (out of the car park onto Museum Way first)
                whole(r).forEach(q => pts.push(q));
                return { pts, text: 'On-ramp to ' + mus.fw.name + ' ' + compass(mus.fw, t, mus.s) + ', then ' + res.text };
            }
        }

        // --- on a freeway ---
        if (here.kind === 'fw') {
            const fw = here.fw, t = here.t, s = here.s;
            // The line as far as the exit and on down its ramp. `turn` is where in `pts` the ramp
            // begins: the little map draws the ramp part in yellow with an arrowhead, because an
            // exit runs beside its freeway for the first stretch and a line all of one colour
            // looked as if it went straight on (the owner missed the Bay Bridge that way). The
            // exit can still be taken for 140 m after it peels off (there is no wall yet), so
            // "turn round" waits that long; and inside the last 900 m it says so if you are not
            // in the right-hand lane.
            const leg = (sLeave, name, then, ramp) => {
                const left = (sLeave - s) * t;
                if (left < -140) return { pts: along(fw, s, s + t * 500, t), text: 'Turn round: ' + name + ' is behind you. Take the next exit and come back.' };
                const pts = left > 0 ? along(fw, s, sLeave, t) : [me.clone()];
                let turn = -1;
                if (ramp && left < 4900) { turn = pts.length; whole(ramp).slice(Math.max(0, Math.floor(-left / 12))).forEach(q => pts.push(q)); }
                const wrongLane = left < 900 && Math.abs(here.lat - lane(fw, t)) > 2.6;
                const text = (left > 450 ? name + ' in ' + far(left) : '\u2197 ' + name + ': exit now') + (then || '');
                return { pts, turn, text: text + (wrongLane ? ' \u00b7 MOVE TO THE RIGHT LANE' : left > 450 ? '' : ' \u00b7 keep right'), key: name, left };
            };
            // the Tech Museum is no city, but it has a town's exits: an address beside it is reached by its Exit 12
            const mu = World.museum;
            if (mu && mu.fw === fw && Math.hypot(pin.p.x - mu.x, pin.p.z - mu.z) < 220)
                return leg(exitS(mu, t), 'Exit ' + mu.exitNumber + ' ' + mu.name, '', rampAt(fw, exitS(mu, t), t, [mu]));
            if (spot && spot.fw === fw) {                                       // the address is on this freeway
                const left = (spot.n.s - s) * t;
                return left > 0 ? { pts: along(fw, s, spot.n.s, t), text: 'Your spot is ' + far(left) + ' ahead on ' + fw.name }
                    : { pts: along(fw, s, s + t * 500, t), text: 'Turn round: your spot is ' + far(-left) + ' behind you.' };
            }
            // the address is on, or by, a freeway that leaves this one at an interchange: I-80 off Highway 256, I-680 off I-80
            const off = goal.find(f => f.branch && f.branch.from === fw);
            if (off && off.branch.exit[t] === undefined) return { pts: along(fw, s, s + t * 500, t), text: 'Turn round: the ' + off.name + ' exit is on the other side of ' + fw.name + '. Take the next exit and come back.' };
            if (off) return leg(off.branch.exit[t], off.name + ' ' + off.branch.label, off === goal[0] ? '' : ', then ' + goal[goal.indexOf(off) - 1].name, rampAt(fw, off.branch.exit[t], t, World.forks || []));
            // (a town further up the road this one left, past the interchange: from I-680 to Vallejo
            // and on toward Truckee it is the exit 320 m before I-680's start, I-80 East)
            if (t === -1 && fw.branch && fw.branch.up && dest && !spot && dest.fw === fw.branch.from && dest.s > fw.branch.s)
                return leg(320, fw.branch.from.name + ' ' + fw.branch.up, ' to ' + dest.name, rampAt(fw, 320, t, World.forks || []));
            // Two freeways that meet end to end, each reached by an interchange at its start
            // (I-680 and Highway 236, with San Ramon between): a road with two ways out. For an
            // address on neither, the end to make for is the one the shortest way from here
            // leaves by: through the town, or (on the one with no town) straight back to its start.
            if (fw.joinEnd && goal.indexOf(fw) === -1 && goal.indexOf(fw.joinEnd) === -1 && town(fw)) {
                const sr = town(fw), b = fw.branch, mine = sr.fw === fw;
                const seeds = { [sr.id]: mine ? Math.abs(s - sr.s) : (fw.length - s) + (sr.fw.length - sr.s) };
                if (!mine) World.cities.forEach(c => { if (!c.parentCity && c.fw === b.from) seeds[c.id] = s + Math.abs(c.s - b.s) + (b.flip && c.s < b.s ? 3500 : 0); });
                const path = way(seeds, dest), next = path && path[0].city === sr ? path[1] : null;
                // (which end: this freeway's own start, or on through the other one)
                const home = path && (path[0].city !== sr || (next && next.via.kind === 'branch' && next.via.first !== sr.fw.joinEnd) === mine);
                // (an address further up the road this one left, past the interchange: the exit 320 m before its start)
                if (path && home && t === -1 && b.up && spot && spot.fw === b.from && spot.n.s > b.s) return leg(320, b.from.name + ' ' + b.up, '', rampAt(fw, 320, t, World.forks || []));
                if (path && home === (t === -1)) {
                    return home ? { pts: along(fw, s, 0, t), text: 'Stay on ' + fw.name + ': it joins ' + b.from.name + ' ' + b.stay }
                        : { pts: along(fw, s, fw.length, t), text: 'Stay on ' + fw.name + ': it runs into ' + fw.joinEnd.name + ', which joins ' + fw.joinEnd.branch.from.name + ' ' + fw.joinEnd.branch.stay };
                }
                if (path) return { pts: along(fw, s, s + t * 500, t), text: 'Turn round when you can: the way is back along ' + fw.name + '.' };
            }
            // (the address is by the freeway this one runs into: Highway 236 to I-680 and San Ramon)
            if (fw.joinEnd && goal[0] === fw.joinEnd) {
                return t === 1 ? { pts: along(fw, s, fw.length, t), text: 'Stay on ' + fw.name + ': it runs into ' + fw.joinEnd.name + (dest && !spot ? ' to ' + dest.name : '') }
                    : { pts: along(fw, s, s + t * 500, t), text: 'Turn round when you can: ' + fw.joinEnd.name + ' is behind you.' };
            }
            // On such a freeway itself, with the address somewhere else: it only goes back to the
            // road it left, by the exit 320 m before its start for the way that road's s grows
            // (I-80 to Highway 256 North, the bridge and Napa) or straight on at its start for the
            // other (256 South, Oakland). Which, is the first city on the shortest way; I-680 has
            // nothing up I-80 to go to but an address on its last kilometre.
            if (fw.branch && !fw.joinEnd && goal.indexOf(fw) === -1) {
                const b = fw.branch, to = b.from;
                if (t === 1) return { pts: along(fw, s, fw.length, t), text: (onFw(fw).length ? 'Turn round at the next exit: ' : 'Turn round where ' + fw.name + ' stops: ') + to.name + ' is behind you.' };
                const from = {};
                World.cities.forEach(c => { if (c.parentCity) return; if (c.fw === to) from[c.id] = Math.abs(c.s - b.s); else if (to.joinStart && c.fw === to.joinStart) from[c.id] = b.s + c.s; });
                const path = way(from, dest), first = path && path[0].city;
                const up = spot && spot.fw === to ? spot.n.s > b.s : !!first && first.fw === to && first.s > b.s;   // (up Highway 256, the way its s grows: over the bridge)
                if (up) return leg(320, to.name + ' ' + b.up, '', rampAt(fw, 320, t, World.forks || []));
                return { pts: along(fw, s, 0, t), text: 'Stay on ' + fw.name + ': it joins ' + to.name + ' ' + b.stay };
            }
            // (a city behind you costs a turn round, so the way past the next exit is only chosen when it really is shorter)
            const start = {};
            World.cities.forEach(c => { if (c.fw === fw && !c.parentCity) start[c.id] = Math.abs(c.s - s) + ((exitS(c, t) - s) * t > 60 ? 0 : 3000); });
            // (and a town up a side freeway, straight from here by that freeway's interchange on
            // this road, or on the road this one runs into: by way of the nearest city first the
            // sat-nav sent a car 1 km short of the Highway 236 exit back north for San Ramon)
            const direct = {};
            links.forEach(L => {
                let cost = null;
                if (L.root === fw) { const sx = L.first.branch.exit[t]; cost = Math.abs(L.rootS - s) + L.base + (sx === undefined ? 7000 : (sx - s) * t > 60 ? 0 : 3000); }
                else if (L.root.joinStart === fw) cost = s + L.rootS + L.base + (t === -1 ? 0 : 3000);
                if (cost !== null && (start[L.town.id] === undefined || cost < start[L.town.id])) { start[L.town.id] = cost; direct[L.town.id] = L; }
            });
            const path = way(start, dest);
            if (!path) return plain([me, pin.p]);
            let i = 0;
            while (i + 1 < path.length && path[i + 1].via.kind === 'fw' && path[i + 1].via.fw === fw) i++;
            const L0 = direct[path[0].city.id];
            const at = path[i].city, next = L0 ? { city: L0.town, via: { kind: 'branch', root: L0.root, rootS: L0.rootS, first: L0.first } } : path[i + 1], cityExit = (then) => leg(exitS(at, t), 'Exit ' + at.exitNumber + ' ' + (at.exitName ? at.exitName + ' to ' + at.name : at.name), then, rampAt(fw, exitS(at, t), t, [at]));
            if (!next) return cityExit('');
            // a road that carries straight on from this freeway's end (Fairies Boulevard, off Highway 256): no exit, stay on
            if (next.via.k && next.via.k.joins === fw) {
                return t === 1 ? { pts: along(fw, s, fw.length, t), text: 'Stay on ' + fw.name + ': it runs into ' + next.via.k.name + ' to ' + next.city.name }
                    : { pts: along(fw, s, s + t * 500, t), text: 'Turn round: ' + next.city.name + ' is behind you. Take the next exit and come back.' };
            }
            if (next.via.kind === 'bridge') {
                const b = bridgeOf(next.via.owner), west = fw === b.owner.fw, sLeave = west ? b.owner.s + (t === 1 ? 1760 : 2100) : b.sEast + (t === 1 ? 100 : 440);
                return leg(sLeave, b.name, ' to ' + (west ? b.other.fw.name : b.owner.fw.name), rampAt(fw, sLeave, t, [b.owner]));
            }
            if (next.via.kind === 'merge') return { pts: along(fw, s, fw.length, t), text: 'Stay on ' + fw.name + ': it joins ' + next.city.fw.name + ' before ' + next.city.name };
            // (a town up a freeway that leaves the one this runs into: San Ramon from I-880, by Highway 256 and I-80)
            if (next.via.kind === 'branch' && next.via.root === fw) {
                const f1 = next.via.first, sx = f1.branch.exit[t];
                if (sx === undefined) return { pts: along(fw, s, s + t * 500, t), text: 'Turn round: the ' + f1.name + ' exit is on the other side of ' + fw.name + '. Take the next exit and come back.' };
                return leg(sx, f1.name + ' ' + f1.branch.label, ' to ' + next.city.name, rampAt(fw, sx, t, World.forks || []));
            }
            if (next.via.kind === 'branch') {
                return t === -1 ? { pts: along(fw, s, 0, t), text: 'Stay on ' + fw.name + ': it runs into ' + next.via.root.name + ', then ' + next.via.first.name + ' ' + next.via.first.branch.label }
                    : { pts: along(fw, s, s + t * 500, t), text: 'Turn round: ' + next.city.name + ' is behind you. Take the next exit and come back.' };
            }
            if (next.via.kind === 'join') {                                     // (this freeway's start is the other's start)
                return t === next.via.t ? { pts: along(fw, s, 0, t), text: 'Stay on ' + fw.name + ': it runs into ' + next.via.onto.name + ' to ' + next.city.name }
                    : { pts: along(fw, s, s + t * 500, t), text: 'Turn round: ' + next.city.name + ' is behind you. Take the next exit and come back.' };
            }
            return cityExit(', then ' + next.via.name + ' to ' + next.city.name);
        }

        // --- on a bay bridge: which way at the far end ---
        if (here.kind === 'bridge') {
            const b = here.bridge, east = here.t === 1, landFw = east ? b.other.fw : b.owner.fw, sLand = east ? b.sEast : b.sWest;
            const path = way({ [(east ? b.other : b.owner).id]: 0 }, dest);
            const onward = path && path.find(n => n.city.fw === landFw && n.city !== (east ? b.other : b.owner)) || (path && path[0]);
            const aim = spot && spot.fw === landFw ? spot.n.s : (onward ? onward.city.s : sLand), south = aim > sLand === (compass(landFw, 1) === 'South');
            // (eastbound the bridge itself runs onto I-880 North and the exit goes south; westbound it runs onto US-101 South and the exit goes north)
            const stay = east ? !south : south;
            return { pts: along(here.road, here.s, east ? here.road.length : 0, here.t), text: stay ? 'Stay on the bridge: it joins ' + landFw.name + ' ' + (south ? 'South' : 'North') : 'At the end take the ' + landFw.name + ' ' + (south ? 'South' : 'North') + ' exit' };
        }

        // --- in a city's streets: the way out of it ---
        if (here.kind === 'city') {
            const c = here.city, path = way({ [c.id]: 0 }, dest), next = path && path[1];
            const ramp = (t, then) => {
                const p = rampStart(c, t), road = onRampAt(c, p), pts = streets(c, me, p, yaw);
                if (road) { pts.pop(); whole(road).forEach(q => pts.push(q)); }  // (the ramp's own start stands for the spot on the frontage road)
                return { pts, text: 'On-ramp to ' + c.fw.name + ' ' + compass(c.fw, t, c.s) + then };
            };
            // An address out on this city's own freeway (a click on open ground is the nearest
            // spot on a freeway): the on-ramp that goes its way. This used to be a straight line
            // over the rooftops (the owner sent a picture of it, Dec 2026).
            if (!next && c.fw && spot && spot.fw === c.fw) {
                const ahead = (t) => (spot.n.s - (t === c.side ? c.s + c.side * (c.town ? 170 : 620) : c.s - c.side * 100)) * t > 300;   // the ramp joins before the spot
                return ramp(ahead(c.side) ? c.side : ahead(-c.side) ? -c.side : spot.n.s > c.s ? 1 : -1, ': your spot is on it');
            }
            if (!next || !c.fw) return plain(streets(c, me, pin.p, yaw));
            if (next.via.kind === 'fw') {                                      // (named after the last place this freeway takes you, not the first town along it)
                let i = 1; while (i + 1 < path.length && path[i + 1].via.kind === 'fw' && path[i + 1].via.fw === c.fw) i++;
                return ramp(next.city.s > c.s ? 1 : -1, ', toward ' + path[i].city.name);
            }
            if (next.via.kind === 'merge') return ramp(1, ', toward ' + next.city.name);
            if (next.via.kind === 'join') return ramp(next.via.t, ', toward ' + next.city.name);
            // (a freeway that leaves another: out of its own town the only way is back to its start;
            // from a city on the road they all hang on, toward the interchange)
            if (next.via.kind === 'branch') {
                const v = next.via;
                if (c.fw.branch && v.first === c.fw.joinEnd) return ramp(1, ', toward ' + v.first.name + ' and ' + v.root.name);   // (on down its freeway and the one that runs on from it)
                if (c.fw.branch) return ramp(-1, ', toward ' + chain(c.fw).slice(1).map(f => f.name).join(' and '));
                return ramp(c.fw === v.root && v.rootS > c.s ? 1 : -1, ', toward ' + v.first.name + ' and ' + next.city.name);
            }
            if (next.via.kind === 'bridge') { const b = bridgeOf(next.via.owner), sB = c === b.owner ? b.sWest : b.sEast; return ramp(sB > c.s ? 1 : -1, ', then ' + b.name); }
            const k = next.via.k;                                               // a country road (or the Golden Gate) out of town
            if (!k) return { pts: streets(c, me, next.city.center, yaw), text: 'Take ' + next.via.name + ' to ' + next.city.name };
            if (k.joins === c.fw) return ramp(1, ', toward ' + next.city.name);   // (the road starts where this city's freeway ends: Napa, for Fairies Boulevard)
            const mine = k.from === c ? k.a : k.b, line = k.points.map(q => V(q[0], me.y, q[2]));
            if (k.from !== c) line.reverse();
            return { pts: streets(c, me, V(mine.x, me.y, mine.z), yaw).concat(line), text: 'Take ' + k.name + ' to ' + next.city.name };
        }

        // --- on a ramp: down it to its end ---
        let ramp = null, near = 7;
        Road.all.forEach(r => { if (r.type !== 'ramp' || !built(r)) return; const n = Road.nearest(r, me); if (n.dist < near && Math.abs(n.frame.p.y - me.y) < 4) { near = n.dist; ramp = { r, s: n.s }; } });
        if (ramp) {
            const pts = [me.clone()];
            for (let q = ramp.s + 6; q < ramp.r.length; q += 12) pts.push(Road.at(ramp.r, q, 0).p);
            pts.push(Road.at(ramp.r, ramp.r.length, 0).p);
            return { pts, turn: 0, text: 'Follow the ramp' + (ramp.r.name ? ': ' + ramp.r.name : '') };
        }
        // --- out in the open (a country road, the grass): along the country road if you are on one ---
        const k = (World.connectors || []).find(q => q.road && built(q.road) && Road.nearest(q.road, me).dist < 25);
        if (k) {
            const toB = flat(k.b, pin.p) < flat(k.a, pin.p), n = Road.nearest(k.road, me), end = toB === (flat(Road.at(k.road, k.road.length, 0).p, k.b) < flat(Road.at(k.road, 0, 0).p, k.b)) ? k.road.length : 0;
            const pts = []; for (let i = 0; i <= 40; i++) pts.push(Road.at(k.road, n.s + (end - n.s) * i / 40, 0).p);
            return { pts, text: 'Follow ' + k.name + ' to ' + (toB ? k.to : k.from).name };
        }
        return plain([me, pin.p]);
    }

    N.update = function (dt) {
        strip = strip || document.getElementById('nav-status');
        const pin = window.SelfDrive && SelfDrive.pin, riding = window.Uber && Uber.riding();
        if (!pin || !Car.body || riding) { N.route = null; told = {}; if (strip) strip.style.display = 'none'; return; }
        clock -= dt; if (clock > 0 && N.route) return;
        clock = 0.35;
        if (!graph) build();
        const walking = window.Walk && Walk.active, me = walking ? Walk.pos : Car.body.position;
        let r;
        try { r = plan(V(me.x, me.y, me.z), walking ? Walk.yaw : Car.yaw(), pin); } catch (e) { r = { pts: [me, pin.p], text: pin.label }; }
        N.route = r;
        if (strip) { strip.style.display = 'block'; strip.textContent = r.text; }
        // an exit coming up: say so once at 800 m and once at 250 m
        if (r.key && r.left !== undefined) [800, 250].forEach(m => {
            if (r.left < m && r.left > m - 220 && !told[r.key + m]) { told[r.key + m] = true; UI.toast(m === 800 ? r.key + ' in 800 m: move to the right lane' : r.key + ': exit now', 3500); }
        });
    };

    return N;
})();
