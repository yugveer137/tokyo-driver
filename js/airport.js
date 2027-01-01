// tokyo-driver1 v2 — airports and flights (the owner asked, Dec 2026).
//
// San Francisco Airport stands south of San Francisco at the end of Airport Blvd, a road that
// leaves the west side of the city. It is laid out like the real one: a ring of terminals round
// a parking garage, seven piers of gates sticking out of the ring, the International Terminal
// with its wing roof and the DEPARTURES and ARRIVALS doors, the control tower, runways that
// cross, and a plane at every gate in the colours of the airlines that really fly there.
//
// The other airports (Los Angeles, Seattle, Las Vegas, New York, Honolulu) are far outside the
// map. No road goes there: you can only fly. The BOOK A FLIGHT side button sells a ticket for a
// real route on an airline that really flies it. You watch the plane take off, wait a little,
// watch it land, and then you are on foot at the other airport. Your car stays where you left
// it and is there when you fly back.
//
// How the car "stays behind": the whole game builds the world round the car, so while you are
// away the car is really kept under your feet, hidden and frozen (as it is when you ride in a
// friend's car). A.left remembers where it was parked, and it is put back there on your return.
window.Airport = (function () {
    const A = { list: [], left: null, flight: null, ticket: null, cls: 'economy' };
    // the classes: name, times the economy price, your seat (places.js builds the cabin)
    const CLASSES = { economy: ['ECONOMY', 1, '17A'], premium: ['PREMIUM ECONOMY', 2, '5A'], business: ['BUSINESS', 4, '2A'] };
    let scene = null, camera = null, btn = null, fadeEl = null, bannerEl = null, frame = 0;
    const RAD = Math.PI / 180;
    // colours are written as you see them; the renderer wants them linear
    const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear().getHex();
    const GLASS = 'glass';

    // the airlines: body, tail and engine colours of their planes, the colour of the belly and of
    // the name on the side (`word`). United is painted after Norebbo's side view of its 2019 paint
    // (norebbo.com/new-united-livery, which the owner sent, Dec 2026; the picture itself is not
    // ours to use, so it is drawn again here): white, a thin dark line (`cheat`) low along the side
    // that curves up to the tail, light grey under it, big blue UNITED letters over the windows,
    // blue engines and winglets, and a tail from light blue at the top to navy with the globe.
    const AIRLINES = {
        united: { name: 'United', word: 'UNITED', body: 0xf6f7f8, tail: 0x06308f, eng: 0x1247b8, cheat: 0x000038, belly: 0xb4b7ba, title: 0x1247b8, big: true, globe: true },
        // The other airlines are painted after their real planes too (looked up, Dec 26 2026, and drawn
        // again here, not pasted). `rear` is paint that sweeps up over the back of the body to the tail,
        // `rearEdge` the stripe along its front; `tip` the winglets; the tail's picture is in FINS.
        alaska: { name: 'Alaska', word: 'Alaska', font: 'italic 900 122px Georgia, serif', body: 0xf6f7f8, tail: 0x01426a, eng: 0xf6f7f8, tip: 0x01426a, title: 0x01426a, big: true, rear: 0x01426a, rearEdge: 0x7ac143, rearFrom: -0.5, rearBend: 2.2, rearThin: 0.09 },
        delta: { name: 'Delta', word: 'DELTA', body: 0xf6f7f8, tail: 0x0b2a5c, eng: 0x0b2a5c, belly: 0x0b2a5c, title: 0x0b2a5c, mark: true },
        american: { name: 'American', word: 'American', body: 0xc9cfd5, tail: 0xc9cfd5, eng: 0xc9cfd5, title: 0x35506b },
        southwest: { name: 'Southwest', word: 'Southwest', body: 0x304cb2, tail: 0x304cb2, eng: 0x304cb2, belly: 0x304cb2, title: 0xffffff, big: true, rear: 0xe31837, rearEdge: 0xffbf27 },
        jetblue: { name: 'JetBlue', word: 'jetBlue', body: 0xf6f7f8, tail: 0x0033a0, eng: 0x0033a0, belly: 0x0f2a5c, title: 0x0033a0 },
        hawaiian: { name: 'Hawaiian', word: 'HAWAIIAN', body: 0xf6f7f8, tail: 0x4b2a85, eng: 0xf6f7f8, tip: 0x4b2a85, title: 0x4b2a85, rear: 0x4b2a85, rearEdge: 0xc2188b },
        frontier: { name: 'Frontier', word: 'FRONTIER', body: 0xf6f7f8, tail: 0x1f7a3c, eng: 0x1f7a3c, title: 0x1f7a3c, big: true },
        // the cargo plane of a pilot's Level 2 (pilot.js): no windows, a big cargo door, never at a gate
        cargo: { name: 'Bay Area Cargo', word: 'BAY AREA CARGO', body: 0xf2f2f0, tail: 0xe8731a, eng: 0x8a9099, belly: 0x9aa0a8, title: 0x4a2a12, cargo: true }
    };
    // the airports. Only San Francisco's has a road; the rest stand far out east of the map,
    // 6 km and more apart so that only one is ever built.
    const PLACES = [
        { id: 'sfo', code: 'SFO', name: 'San Francisco Airport', city: 'San Francisco', x: 950, z: 2850, road: 'Airport Blvd', from: 'on the west side of San Francisco', short: 'SF Airport', town: 'sf', piers: [42, 88, 134, 180, 226, 272, 318] },
        { id: 'lax', code: 'LAX', name: 'Los Angeles Airport', city: 'Los Angeles', x: -2400, z: 51000, road: 'Century Blvd', from: 'off the frontage road in Los Angeles', short: 'LA Airport', town: 'la',   /* beside Los Angeles, across US-101 from downtown (it stood far out east until the road to Los Angeles was built) */ piers: [50, 100, 150, 210, 260, 310] },
        // San Jose's stands north of its downtown, west of US-101, as the real one does (the owner asked, Jan 2027)
        { id: 'sjc', code: 'SJC', name: 'San Jose Airport', city: 'San Jose', x: 760, z: 25170, road: 'Airport Pkwy', from: 'off the frontage road in San Jose', short: 'SJ Airport', town: 'sanjose', gates: ['A', 'B'], piers: [] },
        { id: 'sea', code: 'SEA', name: 'Seattle Airport', city: 'Seattle', x: -30000, z: -6000, piers: [50, 115, 180, 245, 310] },
        { id: 'las', code: 'LAS', name: 'Las Vegas Airport', city: 'Las Vegas', x: -36000, z: 12000, piers: [50, 115, 180, 245, 310] },
        { id: 'jfk', code: 'JFK', name: 'New York JFK Airport', city: 'New York', x: -42000, z: 3000, piers: [42, 88, 134, 180, 226, 272, 318] },
        { id: 'hnl', code: 'HNL', name: 'Honolulu Airport', city: 'Honolulu', x: -36000, z: 3000, piers: [60, 120, 180, 240, 300] }
    ];
    // the routes: real ones, with the hours a real flight takes and airlines that fly them.
    // A route works both ways. There is no route that is not here.
    const ROUTES = [
        ['sfo', 'lax', 1.4, ['united', 'alaska', 'delta', 'american']],
        ['sfo', 'sea', 2.1, ['alaska', 'united', 'delta']],
        ['sfo', 'las', 1.6, ['united', 'southwest', 'frontier']],
        ['sfo', 'jfk', 5.5, ['jetblue', 'delta', 'american', 'alaska']],
        ['sfo', 'hnl', 5.6, ['united', 'hawaiian']],
        // (from San Jose only what really flies nonstop from there, looked up Jan 2027: nobody flies to New York JFK)
        ['sjc', 'lax', 1.3, ['southwest', 'alaska', 'delta', 'frontier']],
        ['sjc', 'sea', 2.2, ['alaska', 'southwest', 'delta']],
        ['sjc', 'las', 1.5, ['southwest', 'frontier']],
        ['sjc', 'hnl', 5.6, ['hawaiian', 'southwest']],
        ['lax', 'sea', 2.8, ['alaska', 'delta']],
        ['lax', 'las', 1.2, ['southwest', 'delta', 'american']],
        ['lax', 'jfk', 5.4, ['jetblue', 'delta', 'american']],
        ['lax', 'hnl', 5.8, ['hawaiian', 'united', 'american', 'delta']],
        ['sea', 'las', 2.6, ['alaska', 'delta', 'southwest']],
        ['sea', 'jfk', 5.3, ['alaska', 'delta', 'jetblue']],
        ['sea', 'hnl', 6.1, ['alaska', 'hawaiian', 'delta']],
        ['las', 'jfk', 5.0, ['jetblue', 'delta']],
        ['las', 'hnl', 6.2, ['hawaiian', 'southwest']],
        ['jfk', 'hnl', 11, ['hawaiian']]
    ];
    const byId = (id) => A.list.find(a => a.id === id);
    const price = (hours) => Math.round(8 + hours * 4);
    // ---------- the timetable ----------
    // Times are minutes of the game's day (the HUD clock: a game minute is ten real seconds).
    // Every airline flies every route twice an hour, at its own minutes past; you can book the
    // next one that leaves at least 25 minutes from now (four real minutes and more). Its gate never changes: United from
    // the G gates, the rest from the A gates, as at the real International Terminal.
    const now = () => ((6 + Sky.t * 24) % 24) * 60;
    const until = (m) => { let d = m - now(); if (d < -720) d += 1440; if (d > 720) d -= 1440; return d; };
    A.clock = (m) => { m = ((Math.floor(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return ((h + 11) % 12 + 1) + ':' + (mm < 10 ? '0' : '') + mm + (h >= 12 ? ' PM' : ' AM'); };
    const hash = (text) => { let h = 7; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 100003; return h; };
    const nextDep = (from, to, air) => { const off = hash(from.id + to.id + air) % 30, n = now() + 25; return off + 30 * Math.ceil((n - off) / 30); };
    // (San Jose has Terminals A and B: Southwest and Alaska fly from B, the rest from A)
    const hallsOf = (a) => a.gates || ['A', 'G'];
    A.halls = hallsOf;
    const gateOf = (from, to, air) => hallsOf(from)[(from.id === 'sjc' ? air === 'southwest' || air === 'alaska' : air === 'united') ? 1 : 0] + (1 + hash(to.id + air + from.id) % 12);
    // every flight leaving an airport soon: { to, air, airline, dep, gate } (places.js puts them on the gates' boards)
    A.departures = (from) => {
        const out = [];
        A.routesFrom(from.id).forEach(r => r.airlines.forEach(air => out.push({ to: r.to, air, airline: AIRLINES[air].name, dep: nextDep(from, r.to, air), gate: gateOf(from, r.to, air) })));
        return out;
    };
    A.minutesLeft = () => (A.ticket ? until(A.ticket.dep) : null);
    const hoursText = (h) => { const m = Math.round(h * 60); return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };
    // where a flight goes from an airport: [{ to, hours, airlines }]
    A.routesFrom = function (id) {
        const out = [];
        ROUTES.forEach(([p, q, hours, airlines]) => { if (p === id) out.push({ to: byId(q), hours, airlines }); else if (q === id) out.push({ to: byId(p), hours, airlines }); });
        return out;
    };

    // ---------- setting up: level land for every airport, and the road to San Francisco's ----------
    A.init = function (sc, cam) {
        scene = sc; camera = cam;
        PLACES.forEach(p => {
            const a = Object.assign({ loaded: false, group: null, steps: null, bodies: [], signs: [], roadRec: null }, p);
            a.y = Math.max(3, Math.round(Terrain.height(a.x, a.z)));
            // the land is level from 480 m east of the middle to 760 m west (the runways) and
            // 620 m north to 680 m south, and eases back into the hills over the next 200 m
            const E = a.east = a.id === 'lax' ? 760 : a.id === 'sjc' ? 260 : 480;   // (the runways of Los Angeles reach as far east as west; San Jose's airport is narrow, between US-101 and I-280)
            const WEST = a.west = a.id === 'sjc' ? 460 : 760;
            const pad = (x, z, h) => { const k = Math.min(1, 1 - Math.max(a.x - E - x, x - a.x - WEST, a.z - 620 - z, z - a.z - 680) / 200); return k <= 0 ? h : h + (a.y - h) * k * k * (3 - 2 * k); };
            pad.reach = { x: a.x + 140, z: a.z + 30, r: 1450 };
            Terrain.shapers.push(pad);
            a.out = a.id === 'lax' || a.id === 'sjc' ? -Math.PI / 2 : Math.PI;                    // the way you look, coming out of the doors
            a.door = a.id === 'lax' ? new THREE.Vector3(a.x + 218, a.y, a.z - 40) : a.id === 'sjc' ? new THREE.Vector3(a.x - 49, a.y, a.z + 270) : new THREE.Vector3(a.x, a.y, a.z + 118);                   // in front of ARRIVALS: where you stand after a flight
            // where you stand with a new ticket (outside DEPARTURES), and the runway a flight uses:
            // where its roll starts and which way
            a.kerb = a.id === 'lax' ? [230.2, 40] : a.id === 'sjc' ? [-45, 190] : [-40, 132.2];
            a.take = a.id === 'lax' ? LAX_TAKE : a.id === 'sjc' ? SJC_TAKE : { x: 500, z: -550, yaw: 0 };
            if (a.id === 'sjc') {
                // Airport Pkwy: off San Jose's frontage road north of the last street, west under the
                // railway, north past "Hands", round the north end and down past Terminal A to the
                // doors of Terminal B
                const c = World.cities.find(q => q.id === 'sanjose'), q = Road.at(c.fw, c.s - 430, c.side * 48).p;
                a.points = [[q.x, 0, q.z], [q.x + 110, 0, q.z], [q.x + 300, 0, q.z - 8], [a.x - 250, 0, a.z + 800], [a.x - 200, 0, a.z + 690], [a.x - 192, 0, a.z + 560], [a.x - 192, 0, a.z + 200], [a.x - 192, 0, a.z - 360], [a.x - 182, 0, a.z - 425], [a.x - 127, 0, a.z - 470], [a.x - 74, 0, a.z - 425], [a.x - 62, 0, a.z - 360], [a.x - 62, 0, a.z], [a.x - 62, 0, a.z + 345]];
                a.gate = new THREE.Vector3(a.x - 62, a.y, a.z + 230);
            } else if (a.id === 'lax') {
                // Century Blvd (the owner asked, Jan 2 2027: drive to the Los Angeles airport): off
                // Los Angeles' frontage road between the police station and the on-ramp, under
                // US-101, west along the north side of the runways, round their end and in on
                // World Way, past the doors of the last terminal, where it ends
                const la = World.cities.find(c => c.id === 'la'), q = Road.at(la.fw, la.s + 32, la.side * 48).p;
                a.points = [[q.x, 0, q.z], [q.x - 110, 0, q.z], [q.x - 340, 0, q.z], [-800, 0, a.z - 420], [-1400, 0, a.z - 600], [a.x + 500, 0, a.z - 620], [a.x - 560, 0, a.z - 620], [a.x - 690, 0, a.z - 560], [a.x - 725, 0, a.z - 400], [a.x - 690, 0, a.z - 180], [a.x - 570, 0, a.z - 102], [a.x - 400, 0, a.z - 100], [a.x + 150, 0, a.z - 100], [a.x + 192, 0, a.z - 88], [a.x + 204, 0, a.z - 50], [a.x + 204, 0, a.z + 88]];
                a.under = la.fw;
                a.gate = new THREE.Vector3(a.x + 204, a.y, a.z - 30);
            } else if (a.road) {
                // Airport Blvd: out of the west side of San Francisco (one street south of the
                // middle one, which John Daly Blvd uses), round to the south and in through the
                // gap in the ring of terminals
                const sf = World.cities.find(c => c.id === 'sf');
                const start = sf.toWorld(-sf.W / 2 - sf.street / 2 - 2, sf.streetZ(1));
                a.points = [[start.x, 0, start.z], [start.x + 130, 0, start.z], [a.x + 150, 0, start.z + 180], [a.x + 150, 0, a.z - 700], [a.x + 50, 0, a.z - 450], [a.x, 0, a.z - 310], [a.x, 0, a.z - 158]];
                a.gate = new THREE.Vector3(a.x, a.y, a.z - 290);                // on the road just before the terminals: the address the map sets
            }
            A.list.push(a);
        });
        // the airlines seen at an airport: the ones its routes are flown by
        A.list.forEach(a => { a.airlines = []; A.routesFrom(a.id).forEach(r => r.airlines.forEach(k => { if (!a.airlines.includes(k)) a.airlines.push(k); })); });
        btn = document.getElementById('flight-btn');
        if (btn) btn.onclick = () => { if (Game.started) A.open(); };
        // a black sheet for the cuts of a flight, and the line that says where you are flying
        fadeEl = document.createElement('div');
        fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .5s;z-index:80';
        bannerEl = document.createElement('div');
        bannerEl.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:81;display:none;padding:12px 22px;border-radius:12px;background:rgba(8,20,40,.82);color:#fff;font:800 20px Helvetica,Arial,sans-serif;text-align:center;pointer-events:none;border:2px solid #6fd3ff';
        document.body.appendChild(fadeEl); document.body.appendChild(bannerEl);
    };
    const fade = (on) => { fadeEl.style.opacity = on ? 1 : 0; };
    const banner = (text) => { bannerEl.style.display = text ? 'block' : 'none'; bannerEl.innerHTML = text || ''; };

    // the airport you are at (its middle within 520 m), or null
    A.at = function (pos) { return A.list.find(a => Math.hypot(pos.x - a.x, pos.z - a.z) < 520) || null; };
    const me = () => (Walk.active ? Walk.pos : Car.body.position);
    A.here = () => (Car.body ? A.at(me()) : null);
    // no wild trees on an airport or on its road (trees.js asks)
    A.covers = function (x, z) {
        for (let i = 0; i < A.list.length; i++) {
            const a = A.list[i];
            if (x > a.x - a.east - 40 && x < a.x + a.west + 40 && z > a.z - 660 && z < a.z + 720) return true;
            const pts = a.points || [];
            for (let j = 0; j < pts.length - 1; j++) {
                const ax = pts[j][0], az = pts[j][2], dx = pts[j + 1][0] - ax, dz = pts[j + 1][2] - az;
                const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
                if (Math.hypot(x - ax - dx * t, z - az - dz * t) < 50) return true;
            }
        }
        return false;
    };
    // how far a spot is from an airport's road (straight lines between its points)
    function offRoad(a, p) {
        let d = Infinity; const pts = a.points || [];
        for (let j = 0; j < pts.length - 1; j++) {
            const ax = pts[j][0], az = pts[j][2], dx = pts[j + 1][0] - ax, dz = pts[j + 1][2] - az;
            const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
            d = Math.min(d, Math.hypot(p.x - ax - dx * t, p.z - az - dz * t));
        }
        return d;
    }
    // the airport with a road that a spot is at, or on the road to (past its first 25 m)
    A.side = function (p) {
        return A.list.find(a => {
            if (!a.road) return false;
            if (Math.hypot(p.x - a.x, p.z - a.z) < 620) return true;
            if (!a.roadRec || !Object.keys(a.roadRec.chunks).length) return false;
            const n = Road.nearest(a.roadRec, p);
            return n.dist < 12 && n.s > 25 && Math.abs(n.frame.p.y - p.y) < 5;
        }) || null;
    };
    // A trip to an airport or away from one goes by the start of its road: self-drive judges by
    // straight lines and would look for the airport across the runways. The spot to drive to
    // first (selfdrive.js, uber.js), or null when there is no need.
    A.leg = function (from, to) {
        const f = A.side(from), t = A.side(to);
        if (f === t) return null;
        const a = t || f, r = a.roadRec;
        if (t && r && Object.keys(r.chunks).length) return Road.at(r, 45, 0).p.clone();      // (onto the road itself)
        const q = a.points[0]; return new THREE.Vector3(q[0], Terrain.height(q[0], q[2]), q[2]);
    };
    // on the big map: a blue square for each airport with a road, and the road (selfdrive.js)
    A.onMap = function (ctx, toMap, hits) {
        A.list.forEach(a => {
            if (!a.road) return;
            ctx.strokeStyle = '#8f9aa6'; ctx.lineWidth = 2; ctx.beginPath();
            a.points.forEach((q, i) => { const m = toMap(new THREE.Vector3(q[0], 0, q[2])); if (i) ctx.lineTo(m.x, m.y); else ctx.moveTo(m.x, m.y); });
            ctx.stroke();
            const m = toMap(new THREE.Vector3(a.x, 0, a.z));
            ctx.fillStyle = '#3aa0ff'; ctx.fillRect(m.x - 5, m.y - 5, 10, 10); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(m.x - 5, m.y - 5, 10, 10);
            ctx.fillStyle = '#cfe6ff'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(a.short, m.x, m.y + 17);
            hits.push({ airport: a, x0: m.x - 30, x1: m.x + 30, y0: m.y - 9, y1: m.y + 21 });
        });
    };

    // ---------- a plane ----------
    // A Boeing 737-800 (39.5 m long, a body 3.8 m wide, 35.8 m across the wings) with its nose
    // toward +z and its wheels on y = 0, in an airline's colours. `material` is one vertex-colour
    // material shared by every part; the windows, the doors, the airline's name and the tail's
    // picture are painted on a strip round each side (`livery`, one material per airline).
    const R = 1.88, CY = 3.0, SQ = 1.05;                                        // body radius, its middle's height, a little taller than wide
    // the body from the tail to the nose: [z, radius, how far its middle is lifted]. The nose
    // comes down to the cockpit, the tail narrows with its underside sweeping up (the top stays level).
    const BODY = (() => {
        const out = [];
        [[-19.75, 0.02], [-19.6, 0.22], [-19.2, 0.42], [-18.4, 0.68], [-17.5, 0.88], [-16.5, 1.08], [-15.5, 1.28], [-14.5, 1.45],
         [-13.5, 1.58], [-12.5, 1.68], [-11.5, 1.76], [-10.5, 1.82], [-9.5, 1.86], [-8.5, R]].forEach(([z, r]) => out.push([z, r, (R - r) * 0.85]));
        for (let z = -7.5; z < 15.6; z += 1.5) out.push([z, R, 0]);
        [[15.6, R], [16.6, 1.8], [17.4, 1.66], [18.1, 1.46], [18.7, 1.2], [19.2, 0.9], [19.55, 0.55], [19.75, 0.22], [19.82, 0.02]]
            .forEach(([z, r]) => out.push([z, r, -(R - r) * 0.5]));
        return out;
    })();
    // a band of the body's rings from angle a0 to a1 (measured round from the top), `grow` metres
    // out from it, with `uv(z, u)` giving where on the painted strip each vertex is
    function tube(rings, a0, a1, seg, grow, uv) {
        const pos = [], uvs = [], idx = [];
        rings.forEach(([z, r, lift]) => {
            for (let i = 0; i <= seg; i++) {
                const a = a0 + (a1 - a0) * i / seg, rr = r + grow;
                pos.push(Math.sin(a) * rr, CY + lift + Math.cos(a) * rr * SQ, z);
                uvs.push(...uv(z, i / seg));
            }
        });
        for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
            const a = k * (seg + 1) + i, b = a + seg + 1;
            if (a1 > a0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);   // (faces outward either way round)
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    // The body itself, painted. Each ring round it is cut into bands at the lines of the paint
    // (the cockpit windows, the blue sweep, the belly), every band with a vertex of its own at both
    // edges, so the lines come out sharp and the sweep climbs smoothly toward the tail.
    function bodyGeom(k) {
        const pos = [], col = [], idx = [], c = new THREE.Color(), PI = Math.PI;
        const belly = k.cheat ? k.belly : k.belly || (k.body > 0xf0f0f0 ? 0xc4c9cf : k.body);
        const bands = (z) => {
            if (k.cheat) {
                // the line runs low along the side, dips to the nose's chin and curves up the tail
                const t = Math.max(0, (-6 - z) / 13.7), line = z > 16 ? -0.4 - (z - 16) * 0.08 : -0.4 + 0.85 * t * t;
                const aLine = Math.acos(Math.max(-0.95, Math.min(0.95, line))), aEnd = Math.min(PI, aLine + 0.07);
                const w0 = Math.min(Math.acos(0.5), aLine), w1 = Math.min(Math.acos(0.12), aLine);
                const cockpit = z > 16.9 && z < 18.5;
                return [[0, w0, 9, k.body], [w0, w1, 3, cockpit ? 0x15191f : k.body], [w1, aLine, 5, k.body],
                        [aLine, aEnd, 1, k.cheat], [aEnd, PI, 8, belly]];
            }
            const from = k.rearFrom === undefined ? -8.5 : k.rearFrom;
            if (k.rear && z < from) {
                // paint that comes up from the belly behind the wing and covers the body under the fin
                // (`rearFrom`: where it starts; `rearBend`: over 1 it stays low for longer, as Alaska's does)
                const t = Math.min(1, (from - z) / (from + 15.5)), line = Math.min(0.9, -1 + 1.9 * Math.pow(t, k.rearBend || 1));
                const aR = Math.acos(line), aE = Math.max(0, aR - (k.rearThin || 0.2));
                return [[0, aE * 0.5, 9, k.body], [aE * 0.5, aE * 0.65, 3, k.body], [aE * 0.65, aE, 5, k.body],
                        [aE, aR, 5, k.rearEdge || k.rear], [aR, PI, 4, k.rear]];
            }
            const line = k.sweep ? (z > -4 ? -0.16 : -0.16 + (-4 - z) / 15.7 * 0.8) : -0.62;   // (the blue sweep climbs toward the tail)
            const aLine = Math.acos(line), aBelly = Math.max(aLine, Math.acos(-0.86));
            const w0 = Math.min(Math.acos(0.5), aLine), w1 = Math.min(Math.acos(0.12), aLine);
            const cockpit = z > 16.9 && z < 18.5;
            return [[0, w0, 9, k.body], [w0, w1, 3, cockpit ? 0x15191f : k.body], [w1, aLine, 5, k.body],
                    [aLine, aBelly, 5, k.sweep || belly], [aBelly, PI, 4, k.sweep && z < -14 ? k.sweep : belly]];
        };
        let per = 0;
        BODY.forEach(([z, r, lift]) => {
            const half = bands(z), all = half.concat(half.slice().reverse().map(([a0, a1, n, color]) => [2 * PI - a1, 2 * PI - a0, n, color]));
            per = 0;
            all.forEach(([a0, a1, n, color]) => {
                c.set(lin(color));
                for (let i = 0; i <= n; i++) {
                    const a = a0 + (a1 - a0) * i / n;
                    pos.push(Math.sin(a) * r, CY + lift + Math.cos(a) * r * SQ, z); col.push(c.r, c.g, c.b); per++;
                }
            });
        });
        for (let k2 = 0; k2 < BODY.length - 1; k2++) for (let i = 0; i < per - 1; i++) {
            const a = k2 * per + i, b = a + per;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    // the painted strip down each side: windows, doors and the name, and the tail's picture.
    // The picture has two rows, one for each side, so the name reads the right way round on both.
    const FIN = [[-12.2, 0], [-19.4, 0], [-21.0, 6.4], [-18.7, 6.4]];         // the fin's outline: [z, height over its root]
    const SIDE_Z0 = -8.4, SIDE_Z1 = 15.5, SIDE_A = [0.6, 1.95];                 // (round from the top: just above the windows to just under the middle)
    const liveries = {};
    // The tails of the other airlines, each drawn after its real plane. A tail's picture is 100 px
    // a metre: the fin's front foot is at (0, 1024), its top from (650, 384) to (880, 384), and
    // it is cut to the fin's shape, so a painter may fill past the edges.
    const disc = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    const poly = (ctx, color, pts) => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fill(); };
    const fill = (ctx, color) => { ctx.fillStyle = color; ctx.fillRect(0, 384, 1024, 640); };
    // a band up the fin, leaning back with its front edge, from a to b pixels behind that edge
    const lean = (ctx, color, a, b) => poly(ctx, color, [[a, 1024], [b, 1024], [b + 650, 384], [a + 650, 384]]);
    const FINS = {
        // Alaska: navy, a green line up the front, and filling the tail the smiling man in his fur
        // hood, drawn in white with navy lines (after photos of the real 737s, looked at, not pasted)
        alaska(ctx) {
            fill(ctx, '#01426a');
            lean(ctx, '#7ac143', 30, 52);
            const cx = 560, cy = 700;
            // the fur of the hood: a shaggy white ring, open at the chin
            ctx.fillStyle = '#ffffff';
            for (let q = 0; q < 26; q++) {
                const a = Math.PI * (0.78 + 1.44 * q / 25), r = 196 + (q % 2) * 26;
                ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * 172, cy - 10 + Math.sin(a) * 188, 44, r - 172, a, 0, Math.PI * 2); ctx.fill();
            }
            ctx.fillStyle = '#01426a'; ctx.beginPath(); ctx.ellipse(cx, cy, 150, 172, 0, 0, Math.PI * 2); ctx.fill();   // the dark of the hood
            // his face, a little to one side, with a strong jaw
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.moveTo(cx - 108, cy - 40);
            ctx.bezierCurveTo(cx - 112, cy - 150, cx + 112, cy - 150, cx + 110, cy - 30);
            ctx.bezierCurveTo(cx + 108, cy + 70, cx + 60, cy + 150, cx - 6, cy + 152);
            ctx.bezierCurveTo(cx - 70, cy + 150, cx - 106, cy + 60, cx - 108, cy - 40); ctx.fill();
            ctx.fillStyle = '#01426a';                                             // his hair, a fringe across the brow
            ctx.beginPath(); ctx.moveTo(cx - 112, cy - 60); ctx.bezierCurveTo(cx - 100, cy - 160, cx + 104, cy - 160, cx + 114, cy - 50);
            ctx.bezierCurveTo(cx + 70, cy - 104, cx + 20, cy - 70, cx - 20, cy - 96); ctx.bezierCurveTo(cx - 60, cy - 70, cx - 90, cy - 86, cx - 112, cy - 60); ctx.fill();
            ctx.strokeStyle = '#01426a'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.lineWidth = 13;                                                    // brows, and eyes narrowed by the smile
            [[-56, 1], [44, -1]].forEach(([d]) => { ctx.beginPath(); ctx.moveTo(cx + d - 30, cy - 44); ctx.quadraticCurveTo(cx + d, cy - 60, cx + d + 32, cy - 44); ctx.stroke(); });
            ctx.lineWidth = 10;
            [-56, 44].forEach(d => { ctx.beginPath(); ctx.arc(cx + d, cy - 4, 24, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); disc(ctx, cx + d, cy - 16, 8, '#01426a'); });
            ctx.beginPath(); ctx.moveTo(cx - 2, cy - 22); ctx.quadraticCurveTo(cx - 16, cy + 28, cx - 26, cy + 40); ctx.lineTo(cx + 14, cy + 44); ctx.stroke();   // the nose
            ctx.lineWidth = 12;                                                    // the wide smile, with a crease in each cheek
            ctx.beginPath(); ctx.moveTo(cx - 62, cy + 70); ctx.quadraticCurveTo(cx - 4, cy + 116, cx + 60, cy + 66); ctx.stroke();
            ctx.lineWidth = 8;
            ctx.beginPath(); ctx.moveTo(cx - 62, cy + 70); ctx.quadraticCurveTo(cx - 6, cy + 84, cx + 60, cy + 66); ctx.stroke();
            ctx.beginPath(); ctx.arc(cx - 86, cy + 52, 30, -0.9, 0.7); ctx.stroke(); ctx.beginPath(); ctx.arc(cx + 86, cy + 48, 30, Math.PI - 0.7, Math.PI + 0.9); ctx.stroke();
            ctx.beginPath(); ctx.arc(cx - 2, cy + 128, 22, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();                        // the chin
        },
        // Delta: navy, with the big red triangle in two reds
        delta(ctx) {
            fill(ctx, '#0b2a5c');
            poly(ctx, '#98002e', [[330, 960], [850, 960], [640, 420]]);
            poly(ctx, '#e01933', [[477, 660], [745, 660], [640, 420]]);
            poly(ctx, '#0b2a5c', [[470, 960], [710, 960], [590, 780]]);
        },
        // American: silver, with the flag's stripes leaning across it, red, white and blue
        american(ctx) {
            fill(ctx, '#d8dde2');
            ctx.save(); ctx.translate(0, 1024); ctx.transform(1, -0.12, 0, 1, 0, 0);
            ['#0a3a7a', '#f4f6f8', '#c8102e', '#f4f6f8'].forEach((color, n) => {
                for (let y = -30 - n * 44; y > -900; y -= 176) {
                    const g = ctx.createLinearGradient(0, 0, 900, 0);
                    g.addColorStop(0, color); g.addColorStop(0.55, n % 2 ? '#ffffff' : color); g.addColorStop(1, n % 2 ? '#d8dde2' : color);
                    ctx.fillStyle = g; ctx.fillRect(-50, y - 44, 1100, 44);
                }
            });
            ctx.restore();
        },
        // Southwest: blue in front, then a yellow and a red band leaning back, blue again behind
        southwest(ctx) { fill(ctx, '#304cb2'); lean(ctx, '#ffbf27', 300, 370); lean(ctx, '#e31837', 370, 540); lean(ctx, '#ffbf27', 540, 575); },
        // JetBlue: dark blue with rows of lighter dots
        jetblue(ctx) {
            fill(ctx, '#0033a0');
            for (let row = 0; row < 12; row++) for (let n = 0; n < 16; n++)
                disc(ctx, n * 62 + (row % 2) * 31, 1000 - row * 54, 9 + (row + n) % 4 * 5, (row + n) % 3 ? '#2f6fd6' : '#6fb1ff');
        },
        // Hawaiian: purple into pink, and the island girl with a red flower in her hair
        hawaiian(ctx) {
            const g = ctx.createLinearGradient(0, 1024, 600, 384);
            g.addColorStop(0, '#3a1d70'); g.addColorStop(0.6, '#6a2a96'); g.addColorStop(1, '#c2188b');
            ctx.fillStyle = g; ctx.fillRect(0, 384, 1024, 640);
            ctx.fillStyle = '#1d0b3a';                                             // her hair, blowing back
            ctx.beginPath(); ctx.ellipse(600, 720, 170, 190, 0.3, 0, Math.PI * 2); ctx.fill();
            poly(ctx, '#1d0b3a', [[640, 560], [900, 640], [900, 980], [560, 900]]);
            ctx.fillStyle = '#e9b98f'; ctx.beginPath(); ctx.ellipse(520, 730, 92, 122, -0.12, 0, Math.PI * 2); ctx.fill();   // her face
            poly(ctx, '#e9b98f', [[500, 830], [590, 820], [600, 960], [520, 960]]);                                           // her neck
            ctx.strokeStyle = '#1d0b3a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.arc(480, 715, 20, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();                               // her eye, shut
            ctx.strokeStyle = '#c2185b'; ctx.beginPath(); ctx.arc(478, 790, 22, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
            for (let q = 0; q < 5; q++) disc(ctx, 590 + Math.cos(q * 1.257) * 42, 630 + Math.sin(q * 1.257) * 42, 34, '#e8204f');   // the flower
            disc(ctx, 590, 630, 18, '#ffd23f');
        },
        // Frontier: an animal on every tail. Ours is a fox against the sky
        frontier(ctx) {
            const g = ctx.createLinearGradient(0, 384, 0, 1024);
            g.addColorStop(0, '#5db7e8'); g.addColorStop(1, '#dff3ff');
            ctx.fillStyle = g; ctx.fillRect(0, 384, 1024, 640);
            poly(ctx, '#1f7a3c', [[0, 1024], [1000, 1024], [1000, 900], [500, 940], [0, 990]]);
            poly(ctx, '#e8731a', [[410, 620], [700, 620], [555, 880]]);                                       // the head
            poly(ctx, '#e8731a', [[410, 630], [500, 630], [425, 500]]); poly(ctx, '#e8731a', [[610, 630], [700, 630], [685, 500]]);
            poly(ctx, '#3a2414', [[428, 600], [470, 620], [432, 530]]); poly(ctx, '#3a2414', [[640, 620], [682, 600], [678, 530]]);
            poly(ctx, '#ffffff', [[430, 660], [530, 760], [555, 880]]); poly(ctx, '#ffffff', [[680, 660], [580, 760], [555, 880]]);
            disc(ctx, 500, 700, 15, '#1d1a18'); disc(ctx, 610, 700, 15, '#1d1a18'); disc(ctx, 555, 868, 20, '#1d1a18');
        }
    };
    function livery(air) {
        if (liveries[air]) return liveries[air];
        const k = AIRLINES[air], hex = (c) => '#' + new THREE.Color(c).getHexString();
        const tex = Tex.textCanvas(2048, 1024, (ctx, w) => {
            const along = (z) => (SIDE_Z1 - z) / (SIDE_Z1 - SIDE_Z0) * w;          // (x on the picture from the nose end)
            const round = (a) => (a - SIDE_A[0]) / (SIDE_A[1] - SIDE_A[0]) * 192;  // (y on a row from the top of the strip)
            for (const row of [0, 1]) {
                if (k.big) {
                    // United: the big letters first, across the windows, from behind the door to the wing
                    ctx.save(); ctx.fillStyle = hex(k.title); ctx.font = k.font || '900 104px Arial Black, Arial, Helvetica, sans-serif'; ctx.textBaseline = 'middle';
                    const x0 = row === 0 ? along(13.9) : w - along(3.2), x1 = row === 0 ? along(3.2) : w - along(13.9), step = (x1 - x0) / k.word.length;
                    if (k.font) {                                                  // (a name in its own handwriting: one word, leaning forward)
                        ctx.save(); ctx.translate((x0 + x1) / 2, row * 192 + round(1.38)); ctx.transform(1, 0, -0.18, 1, 0, 0);
                        ctx.scale((x1 - x0) * 0.8 / ctx.measureText(k.word).width, 1.25); ctx.textAlign = 'center'; ctx.fillText(k.word, 0, 0); ctx.restore();
                    } else
                    [...k.word].forEach((ch, i) => { ctx.save(); ctx.translate(x0 + step * (i + 0.5), row * 192 + round(1.42)); ctx.scale(1.35, 1.05); ctx.textAlign = 'center'; ctx.fillText(ch, 0, 0); ctx.restore(); });
                    ctx.restore();
                }
                ctx.save(); ctx.translate(0, row * 192);
                if (row === 1) { ctx.translate(w, 0); ctx.scale(-1, 1); }         // (the other side: nose at the right)
                ctx.fillStyle = '#1a2230';
                if (k.cargo) {                                                     // (a cargo plane: no windows, the big door up front)
                    ctx.strokeStyle = 'rgba(60,70,85,0.8)'; ctx.lineWidth = 3;
                    ctx.strokeRect(along(12.4), round(0.72), along(8.8) - along(12.4), round(1.92) - round(0.72));
                } else for (let z = 13.4; z > -8; z -= 0.51) {                            // the windows, rounded
                    const x = along(z), y = round(1.42);
                    ctx.beginPath(); ctx.ellipse(x, y, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
                }
                ctx.strokeStyle = 'rgba(60,70,85,0.7)'; ctx.lineWidth = 2;        // the front door and the two over-wing exits
                ctx.strokeRect(along(15.3), round(1.1), along(14.45) - along(15.3), 192 - round(1.1));
                if (!k.cargo) [-0.6, -1.4].forEach(z => ctx.strokeRect(along(z + 0.25), round(1.2), along(z - 0.25) - along(z + 0.25), round(1.82) - round(1.2)));
                ctx.restore();
                if (k.big) continue;
                // the name above the windows, toward the front, never mirrored
                ctx.save(); ctx.fillStyle = hex(k.title || k.tail); ctx.font = k.font || '900 86px Arial, Helvetica, sans-serif'; ctx.textBaseline = 'middle';
                const word = k.word, wide = Math.min(ctx.measureText(word).width, along(4) - along(12.5)), y = row * 192 + round(0.98);
                ctx.textAlign = row === 0 ? 'left' : 'right';
                ctx.translate(row === 0 ? along(12.8) : w - along(12.8), y); ctx.scale(wide / ctx.measureText(word).width, 1);
                ctx.fillText(word, 0, 0); ctx.restore();
                if (k.mark) {                                                      // Delta's red triangle, in front of the name
                    const x = (row === 0 ? along(12.8) : w - along(12.8) - wide) - 78;
                    poly(ctx, '#98002e', [[x, y + 34], [x + 64, y + 34], [x + 32, y - 34]]);
                    poly(ctx, '#e01933', [[x + 14, y + 4], [x + 50, y + 4], [x + 32, y - 34]]);
                }
            }
            // United's fin, drawn whole under the rows (FIN, 100 px a metre), after a photo of the
            // real plane (Wikimedia Commons, "New United Livery.jpg"): bright blue all over, and the
            // globe big and low at the back, a ball of pale lines that grow fat toward its lit side
            if (k.globe) {
                const P = (fz, y) => [(-fz - 12.2) * 100, 1024 - y * 100];
                ctx.save(); ctx.beginPath(); FIN.forEach(([fz, y], i) => ctx[i ? 'lineTo' : 'moveTo'](...P(fz, y))); ctx.closePath(); ctx.clip();
                const grad = ctx.createLinearGradient(0, 1024, 0, 1024 - 640);
                grad.addColorStop(0, '#06308f'); grad.addColorStop(0.55, '#0c41b5'); grad.addColorStop(1, '#1454cf');
                ctx.fillStyle = grad; ctx.fillRect(0, 384, 1024, 640);
                const [cx, cy] = P(-17.7, 1.75), r = 300;
                ctx.translate(cx, cy); ctx.rotate(0.38);                           // (the globe leans back with the fin)
                ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
                const pale = ctx.createLinearGradient(-r, -r, r, r);
                pale.addColorStop(0, '#3f9fe8'); pale.addColorStop(0.5, '#a9dcfa'); pale.addColorStop(1, '#ffffff');
                ctx.strokeStyle = pale;
                // the lines from pole to pole, thin at the far edge and fat at the near one
                for (let m = -5; m <= 5; m++) {
                    const a = m * 0.27, x = Math.sin(a) * r;
                    ctx.lineWidth = 7 + (m + 5) * 2.6;
                    ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(x), r, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2, x < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.stroke();
                }
                // and the lines round it, bowed downward, fatter lower down
                for (let q = -5; q <= 5; q++) {
                    const a = q * 0.27, yy = Math.sin(a) * r, half = r * Math.cos(a);
                    ctx.lineWidth = 7 + (q + 5) * 2.2;
                    ctx.beginPath(); ctx.ellipse(0, yy - half * 0.2, half, half * 0.2, 0, 0, Math.PI); ctx.stroke();
                }
                ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(0, 0, r - 7, 0, Math.PI * 2); ctx.stroke();
                ctx.restore();
            } else if (FINS[air]) {
                ctx.save(); ctx.beginPath(); FIN.forEach(([fz, y], i) => ctx[i ? 'lineTo' : 'moveTo']((-fz - 12.2) * 100, 1024 - y * 100)); ctx.closePath(); ctx.clip();
                FINS[air](ctx);
                ctx.restore();
            }
        });
        tex.encoding = THREE.sRGBEncoding;                                     // (painted colours: or they come out pale)
        return (liveries[air] = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    }
    function jet(air, size, material) {
        const k = AIRLINES[air], j = new THREE.Group(), skin = livery(air);
        const part = (geom, color, x, y, z, mat) => {
            const o = new THREE.Mesh(geom, mat || material); if (color !== null) o.userData.color = lin(color);
            o.position.set(x, y, z); o.castShadow = !mat; j.add(o); return o;
        };
        // the body, painted vertex by vertex
        part(bodyGeom(k), null, 0, 0, 0);
        // the strip down each side (the name, windows and doors), a hair off the body
        const strip = BODY.filter(q => q[0] >= SIDE_Z0 - 0.01 && q[0] <= SIDE_Z1 + 0.11).map(q => q.slice());
        strip[0][0] = SIDE_Z0; strip[strip.length - 1][0] = SIDE_Z1;
        [1, -1].forEach(s => {
            const row = s > 0 ? 0 : 1;
            part(tube(strip, s * SIDE_A[0], s * SIDE_A[1], 12, 0.02, (z, u) => [(SIDE_Z1 - z) / (SIDE_Z1 - SIDE_Z0) * (s > 0 ? 1 : -1) + (s > 0 ? 0 : 1),
                1 - (row * 192 + u * 192) / 1024]), 0xffffff, 0, 0, 0, skin);
        });
        // the wings: swept back, tilted up toward the tips, a winglet at each tip
        const wingShape = new THREE.Shape([[1.6, 3.6], [1.6, -3.4], [6.5, -4.6], [17.9, -9.4], [17.9, -7.4]].map(([x, z]) => new THREE.Vector2(x, z)));
        const wingGeom = new THREE.ExtrudeGeometry(wingShape, { depth: 0.34, bevelEnabled: false }).rotateX(Math.PI / 2);
        const tailShape = new THREE.Shape([[0.4, -14.6], [0.4, -18.4], [6.6, -20.3], [6.6, -19.0]].map(([x, z]) => new THREE.Vector2(x, z)));
        const tailGeom = new THREE.ExtrudeGeometry(tailShape, { depth: 0.2, bevelEnabled: false }).rotateX(Math.PI / 2);
        [1, -1].forEach(s => {
            const w = part(wingGeom, 0xd9dde2, 0, 1.95, 0); w.scale.x = s; w.rotation.z = s * 0.1;
            part(new THREE.BoxGeometry(0.14, 2.3, 1.5), k.tip || k.eng, s * 18.0, 4.85, -8.6).rotation.x = -0.45;   // the winglet
            const t = part(tailGeom, 0xd9dde2, 0, 4.15, 0); t.scale.x = s; t.rotation.z = s * 0.12;          // the small wing at the tail
            // the engine under the wing, a pylon up to it, the dark intake in front
            const nac = new THREE.LatheGeometry([[0.45, -2.1], [0.7, -1.7], [0.98, -0.6], [1.02, 1.2], [0.98, 1.9], [0.78, 2.2]].map(([r, y]) => new THREE.Vector2(r, y)), 20).rotateX(Math.PI / 2);
            const e = part(nac, k.eng, s * 5.0, 1.32, 3.1); e.scale.y = 0.92;
            part(new THREE.CircleGeometry(0.8, 20), 0x24282e, s * 5.0, 1.32, 5.28);
            part(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 8), 0x8a9099, s * 5.0, 1.32, 1.0).rotation.x = Math.PI / 2;   // the exhaust cone
            part(new THREE.BoxGeometry(0.3, 0.9, 3.6), 0xd9dde2, s * 5.0, 2.15, 2.0);
            // the main wheels, two a side, on a leg
            part(new THREE.BoxGeometry(0.22, 1.3, 0.3), 0x9aa0a8, s * 2.9, 1.25, -1.2);
            [0.42, -0.42].forEach(d => part(new THREE.CylinderGeometry(0.56, 0.56, 0.36, 14).rotateZ(Math.PI / 2), 0x1d2025, s * 2.9 + d, 0.56, -1.2));
        });
        // the fin, swept back, its blue darker at the root; the tail's picture on both sides of it
        const finShape = new THREE.Shape(FIN.map(([z, y]) => new THREE.Vector2(-z, y)));
        const fin = new THREE.ExtrudeGeometry(finShape, { depth: 0.3, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.15, 0, 0);
        const fc = [], dark = new THREE.Color(lin(k.sweep || k.tail)), top = new THREE.Color(lin(k.globe ? 0x1454cf : k.tail)), c = new THREE.Color();
        for (let i = 0; i < fin.attributes.position.count; i++) { c.copy(dark).lerp(top, Math.min(1, fin.attributes.position.getY(i) / 5)); fc.push(c.r, c.g, c.b); }
        fin.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
        const finBase = CY + R * SQ - 0.38;
        part(fin, null, 0, finBase, 0);
        if (k.globe || FINS[air]) [1, -1].forEach(s => {
            // the fin's picture: a sheet the fin's own shape on each side (the far side mirrored)
            const g = new THREE.ShapeGeometry(finShape), uv = g.attributes.uv, p = g.attributes.position;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - 12.2) * 100 / 2048, p.getY(i) * 100 / 1024);
            g.rotateY(Math.PI / 2);
            const o = part(g, 0xffffff, s * 0.165, finBase, 0, skin); o.scale.x = s;
        });
        // the nose wheel
        part(new THREE.BoxGeometry(0.18, 1.1, 0.25), 0x9aa0a8, 0, 1.0, 15.6);
        [0.2, -0.2].forEach(d => part(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 12).rotateZ(Math.PI / 2), 0x1d2025, d, 0.38, 15.6));
        j.scale.setScalar(size || 1);
        return j;
    }

    // ---------- pictures painted once and shared by every airport ----------
    let landTex = null, runwayTex = null;
    const boards = {};
    // the road side of the airport from above: the loop road round the garage, the kerb along
    // the terminals and the parking bays (a disc 324 m across, north at the top)
    function landPicture() {
        return landTex || (landTex = Tex.textCanvas(1024, 1024, (ctx, w) => {
            const px = w / 324, c = w / 2, ring = (r, width, color, dash) => { ctx.strokeStyle = color; ctx.lineWidth = width * px; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.arc(c, c, r * px, 0, Math.PI * 2); ctx.stroke(); };
            ctx.fillStyle = '#34373b'; ctx.fillRect(0, 0, w, w);
            for (let k = 0; k < 5000; k++) { ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)'; ctx.fillRect(Math.random() * w, Math.random() * w, 3, 3); }
            ring(155, 14, '#b9b4a8');                                           // the kerb where people are dropped off
            ring(147.6, 0.5, '#f5c400');
            ring(132, 0.4, '#f2f2ee', [9, 9]); ring(116, 0.4, '#f2f2ee');        // the loop road, two lanes
            ring(100, 0.4, '#f2f2ee');
            ctx.setLineDash([]); ctx.strokeStyle = '#f2f2ee'; ctx.lineWidth = 0.35 * px;
            for (let k = 0; k < 96; k++) {                                      // parking bays round the garage
                const an = k / 96 * Math.PI * 2;
                ctx.beginPath(); ctx.moveTo(c + Math.cos(an) * 78 * px, c + Math.sin(an) * 78 * px); ctx.lineTo(c + Math.cos(an) * 90 * px, c + Math.sin(an) * 90 * px); ctx.stroke();
            }
            ctx.fillStyle = '#34373b'; ctx.fillRect(c - 12 * px, 0, 24 * px, c - 95 * px);      // the way in from the north crosses the rings
            ctx.fillStyle = '#f2f2ee'; for (let y = 0; y < c - 100 * px; y += 12 * px) ctx.fillRect(c - 1, y, 2, 6 * px);
        }));
    }
    // a runway: dark, an edge line down each side and a broken line down the middle
    function runwayPicture() {
        if (runwayTex) return runwayTex;
        runwayTex = Tex.textCanvas(128, 512, (ctx, w, h) => {
            ctx.fillStyle = '#2b2d30'; ctx.fillRect(0, 0, w, h);
            for (let k = 0; k < 900; k++) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(Math.random() * w, Math.random() * h, 2, 14); }
            ctx.fillStyle = '#f2f2ee'; ctx.fillRect(6, 0, 3, h); ctx.fillRect(w - 9, 0, 3, h); ctx.fillRect(w / 2 - 2, 0, 4, h * 0.55);
        });
        runwayTex.wrapT = THREE.RepeatWrapping;
        return runwayTex;
    }
    function boardPicture(text, bg, fg) {
        const key = text + bg;
        return boards[key] || (boards[key] = Tex.textCanvas(1024, 96, (ctx, w, h) => {
            ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = fg; ctx.font = 'bold 64px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            let size = 64; while (ctx.measureText(text).width > w - 40 && size > 20) { size -= 4; ctx.font = 'bold ' + size + 'px Helvetica, Arial'; }
            ctx.fillText(text, w / 2, h / 2 + 3);
        }));
    }

    // ---------- what the two California airports have of the real ones ----------
    // (the owner asked, Jan 2027: search the real San Francisco and LAX and copy them)
    // the number painted on a runway's end; `ry` turns its top the way a landing plane flies
    // (0 north, Math.PI south, -Math.PI / 2 west, Math.PI / 2 east)
    function runwayNumber(K, text, x, z, ry) {
        const tex = Tex.textCanvas(256, 256, (c, w, h) => {
            c.fillStyle = '#2b2d30'; c.fillRect(0, 0, w, h); c.fillStyle = '#f2f2ee';
            c.font = 'bold 150px Helvetica, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h * 0.36);
            for (let i = 0; i < 8; i++) c.fillRect(14 + i * 30, h * 0.72, 18, h * 0.26);      // the piano keys at the very end
        });
        const o = K.sheet(new THREE.PlaneGeometry(36, 36), 0xffffff, tex, 0.12); o.position.x = x; o.position.z = z; o.rotation.y = ry;
    }
    // San Francisco: the boarding areas A to G round the ring, the terminals' names, the runway
    // numbers, the AirTrain on its track over the road (it moves: A.update) and the hotel
    function sfoReal(a, K) {
        const at = (deg, r) => ({ x: Math.sin(deg * RAD) * r, z: -Math.cos(deg * RAD) * r });
        [['A', 226], ['B', 272], ['C', 318], ['D', 42], ['E', 88], ['F', 134], ['G', 180]].forEach(([letter, deg]) => {
            const p = at(deg, 370.5); K.board('BOARDING AREA ' + letter, 20, 2.4, p.x, 8, p.z, Math.PI - deg * RAD, '#f2c200', '#14161a');
        });
        [['HARVEY MILK TERMINAL 1', 292], ['TERMINAL 2', 62], ['TERMINAL 3', 112]].forEach(([name, deg]) => {
            const p = at(deg, 160.6); K.board(name, 30, 2.8, p.x, 12.4, p.z, -deg * RAD, '#12233a');
        });
        [[610, '1L', '19R'], [500, '1R', '19L']].forEach(([x, south, north]) => { runwayNumber(K, south, x, 528, 0); runwayNumber(K, north, x, -528, Math.PI); });
        [[480, '28R', '10L'], [580, '28L', '10R']].forEach(([z, east, west]) => { runwayNumber(K, east, -408, z, -Math.PI / 2); runwayNumber(K, west, 678, z, Math.PI / 2); });
        // the AirTrain's ring
        const track = K.put(new THREE.TorusGeometry(112, 1.5, 4, 72), 0xb9bdc2, 0, 9, 0); track.rotation.x = Math.PI / 2;
        for (let deg = 18; deg < 360; deg += 36) { const p = at(deg, 112); K.put(new THREE.CylinderGeometry(0.9, 0.9, 9, 10), 0xb9bdc2, p.x, 4.5, p.z); Solids.add(a, a.x + p.x, a.y, a.z + p.z, 1, 9); }
        a.trains = [0, Math.PI].map(() => {
            const t = new THREE.Group(); t.userData.keep = true;
            [[2.6, 2.8, 11, 0xf3f5f7, 0], [2.7, 1.1, 10.4, 0x1c2b3c, 0.35], [2.7, 0.35, 11.1, 0xc8202c, -0.7]].forEach(([w, h, d, color, y]) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: lin(color), roughness: 0.4 })); o.position.y = y; t.add(o); });
            K.g.add(t); return t;
        });
        // the hotel at the way in, twelve floors of glass
        K.box(64, 44, 18, K.WHITE, -250, 22, -430); K.solid(64, 44, 18, -250, -430);
        for (let y = 5; y < 42; y += 3.7) K.box(64.6, 2.1, 18.6, GLASS, -250, y, -430);
        K.board('AIRPORT HOTEL', 30, 3, -250, 45.6, -439.4, Math.PI, '#12233a');
    }
    function moveTrains(a) {
        const now = Multiplayer.now() / 1000;
        a.trains.forEach((t, i) => { const an = now * 0.09 + i * Math.PI; t.position.set(Math.cos(an) * 112, 11.3, Math.sin(an) * 112); t.rotation.y = -an; });
    }

    // Los Angeles as it really lies (x grows to the west, z to the south): World Way, a long loop
    // open to the east, with Terminals 1, 2 and 3 along its north side, 8, 7, 6, 5 and 4 along
    // its south side and the Tom Bradley International Terminal across its west end; the car
    // parks, the white arches of the Theme Building and the 84 m (277 ft) control tower in the
    // middle; the big LAX letters and the ring of light pylons at the way in; and four runways
    // side by side, two north and two south, all east to west. About a third of the real size.
    const LAX_TAKE = { x: -650, z: 400, yaw: Math.PI / 2 };                     // (planes leave to the west on 25R, as they really do)
    function* laxSteps(a, K) {
        const { put, box, solid, sheet, board, WALL, DARK, GREY, WHITE, paint, g } = K;
        const flat = (w, d, x, z, color, y, map) => { const o = sheet(new THREE.PlaneGeometry(w, d), color, map, y); o.position.x = x; o.position.z = z; return o; };
        flat(880, 700, 0, -20, 0x9a9c9c, 0.05);
        [[-520, '24R', '6L'], [-420, '24L', '6R'], [400, '25R', '7L'], [500, '25L', '7R']].forEach(([z, east, west]) => {
            const tex = runwayPicture().clone(); tex.needsUpdate = true; tex.repeat.set(1, 1320 / 60);
            const o = flat(45, 1320, 0, z, 0xffffff, 0.07, tex); o.rotation.y = Math.PI / 2;
            runwayNumber(K, east, -638, z, -Math.PI / 2); runwayNumber(K, west, 638, z, Math.PI / 2);
        });
        [-300, 0, 300].forEach(x => { flat(24, 150, x, -445, 0x6f7376, 0.06); flat(24, 190, x, 405, 0x6f7376, 0.06); });
        // World Way: in from the east, round the west end and out again, with its kerbs
        [-100, 100].forEach(z => { flat(700, 26, -133, z, 0x34373b, 0.09); flat(660, 0.4, -140, z, 0xf2f2ee, 0.11); flat(660, 5, -120, z + Math.sign(z) * 15.5, 0xb9b4a8, 0.1); });
        flat(26, 226, 204, 0, 0x34373b, 0.095); flat(5, 190, 220, 0, 0xb9b4a8, 0.1);
        yield;

        // the car parks in the middle, either side of the Theme Building
        [-400, -300, -200, 135].forEach(x => [-42, 42].forEach(z => {
            box(88, 13, 66, GREY, x, 6.5, z); solid(88, 13, 66, x, z);
            [2.8, 6.2, 9.6].forEach(y => box(88.6, 1.3, 66.6, DARK, x, y, z));
        }));
        // the Theme Building: two pairs of white legs crossing over a round restaurant up in the air
        const TX = -35, legs = (ry) => {
            const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 12 - 1; pts.push(new THREE.Vector3(u * 52, 41 * (1 - u * u), 0)); }
            put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 2, 8, false), WHITE, TX, 0, 0, ry);
            [1, -1].forEach(s => Solids.add(a, a.x + TX + s * 50 * Math.cos(ry), a.y, a.z - s * 50 * Math.sin(ry), 2.4, 8));
        };
        legs(0.62); legs(-0.62);
        put(new THREE.CylinderGeometry(7, 9, 15, 24), WHITE, TX, 7.5, 0); solid(13, 15, 13, TX, 0);
        put(new THREE.CylinderGeometry(21, 15, 3.4, 40), WHITE, TX, 16.5, 0);
        put(new THREE.CylinderGeometry(20, 20, 4, 40), GLASS, TX, 20, 0);
        put(new THREE.CylinderGeometry(17, 21.5, 2.4, 40), WHITE, TX, 23.2, 0);
        // the control tower, 84 m: a slim shaft, the arched cab and the glass on top
        const CX = -122;
        put(new THREE.CylinderGeometry(3.4, 4.6, 62, 16), WHITE, CX, 31, 0); solid(8, 62, 8, CX, 0);
        [-1, 1].forEach(s => box(1.4, 62, 9, GREY, CX + s * 4.2, 31, 0));
        put(new THREE.CylinderGeometry(9, 4, 8, 20), WHITE, CX, 66, 0); put(new THREE.CylinderGeometry(9.6, 8.6, 6, 20), GLASS, CX, 73, 0);
        put(new THREE.CylinderGeometry(10.6, 10.6, 1, 20), WHITE, CX, 76.5, 0); put(new THREE.CylinderGeometry(4, 9, 3, 20), WHITE, CX, 78.5, 0); box(0.3, 5, 0.3, DARK, CX, 82, 0);
        const palm = (x, z) => {
            put(new THREE.CylinderGeometry(0.2, 0.35, 13, 7), 0x7a5a3a, x, 6.5, z);
            for (let k = 0; k < 6; k++) { const leaf = box(3.6, 0.12, 0.8, 0x2f8a3c, x + Math.cos(k * 1.05) * 1.6, 12.8, z + Math.sin(k * 1.05) * 1.6, -k * 1.05); leaf.rotation.z = -0.4; }
            Solids.add(a, a.x + x, a.y, a.z + z, 0.4, 8);
        };
        for (let x = -440; x <= 180; x += 40) [-81.5, 81.5].forEach(z => palm(x, z));
        yield;

        // the way in: the letters, 10 m high, and the pylons of coloured light
        const LX = -462, stroke = (h, u, y, tilt, w) => { const o = box(1.6, h, w || 2.2, WHITE, LX, y, u - 13); if (tilt) o.rotation.x = tilt; };
        stroke(10, 1, 5); stroke(2.2, 4, 1.1, 0, 7);                            // L (read by somebody coming in, looking along +x: -z is on the left)
        stroke(10.6, 11.2, 5, -0.33); stroke(10.6, 14.6, 5, 0.33); stroke(1.8, 12.9, 3.4, 0, 4);   // A
        stroke(11.6, 22.4, 5, 0.52); stroke(11.6, 22.4, 5, -0.52);              // X
        solid(1.6, 10, 28, LX, 0);
        const glow = ['#5ad1ff', '#8f7bff', '#ff6fb5', '#63e6a8'].map(c => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c) }); return m; });
        for (let i = 0; i < 15; i++) {
            const an = i / 15 * Math.PI * 2, x = -520 + Math.cos(an) * 42, z = Math.sin(an) * 42, o = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 30, 14), glow[i % 4]);
            o.position.set(x, 15, z); g.add(o); Solids.add(a, a.x + x, a.y, a.z + z, 2, 30);
        }
        yield;

        // a plane nose-in at a gate: the pier runs north-south at `x`, `s` the side it stands on
        const park = (air, x, half, z, s, size) => {
            const off = half + 5 + 19.4 * size, j = jet(air, size, paint);
            j.position.set(x + s * off, 0, z); j.rotation.y = -s * Math.PI / 2; g.add(j);
            box(12, 2.6, 3, WHITE, x + s * (half + 6), 4.3 * size, z - 3.3 * size); box(0.6, 3, 0.6, GREY, x + s * (half + 10), 1.5, z - 3.3 * size);
            [-12, 0, 12].forEach(d => Solids.add(a, a.x + x + s * off + d * size, a.y, a.z + z, 2.1, 5));
        };
        // the eight terminals, each with the airline really found there: [number, x, side, airline]
        const LIST = [[1, -250, -1, 'Southwest'], [2, -90, -1, 'Delta'], [3, 70, -1, 'Delta'], [8, -330, 1, 'United'], [7, -210, 1, 'United'], [6, -90, 1, 'Alaska'], [5, 30, 1, 'JetBlue'], [4, 150, 1, 'American']];
        for (const [no, x, s, want] of LIST) {
            const air = airlineKey(want), w = s < 0 ? 130 : 104, len = s < 0 ? 158 : 122;
            box(w, 15, 34, WALL, x, 7.5, s * 136); solid(w, 15, 34, x, s * 136); box(w + 1, 0.6, 35, DARK, x, 15.3, s * 136);
            box(w - 8, 9, 0.5, GLASS, x, 7, s * 118.9); box(w - 10, 0.7, 7, GREY, x, 6.2, s * 115.6);
            board('TERMINAL ' + no, 24, 2.4, x, 13.2, s * 118.6, s < 0 ? 0 : Math.PI, '#0d4f9e');
            const cz = s * (153 + len / 2);
            box(22, 9, len, WALL, x, 4.5, cz); solid(22, 9, len, x, cz); box(22.8, 0.5, len + 0.8, DARK, x, 9.25, cz);
            [1, -1].forEach(q => box(0.4, 3.2, len - 8, GLASS, x + q * 11.1, 5.6, cz));
            (s < 0 ? [182, 230, 278] : [184, 234]).forEach(z => [1, -1].forEach(q => park(air, x, 11, s * z, q, 1)));
            yield;
        }

        // the Tom Bradley International Terminal across the west end: a roof in waves like the sea,
        // and behind it the long concourse where the biggest planes stand
        box(40, 24, 176, WHITE, 254, 12, 0); solid(40, 24, 176, 254, 0); box(0.5, 15, 160, GLASS, 233.8, 9, 0);
        for (let i = 0; i < 6; i++) { const r = put(new THREE.CylinderGeometry(19, 19, 52, 20, 1, true, 0.67, 1.8), GREY, 254, 13.6, -75 + i * 30); r.rotation.z = Math.PI / 2; r.rotation.y = 0; }
        box(10, 0.8, 176, GREY, 229, 6.5, 0); for (let z = -80; z <= 80; z += 20) box(0.8, 6.5, 0.8, GREY, 224.6, 3.25, z);
        [-40, 40].forEach(z => box(0.3, 3.2, 7, DARK, 233.5, 1.6, z));
        board('TOM BRADLEY INTERNATIONAL TERMINAL', 90, 6, 233.4, 19.6, 0, -Math.PI / 2);
        board('DEPARTURES', 34, 3.2, 223.9, 8.6, 40, -Math.PI / 2, '#0d4f9e'); board('ARRIVALS', 34, 3.2, 223.9, 8.6, -40, -Math.PI / 2, '#1d7a3a');
        box(26, 14, 520, WALL, 287, 7, 0); solid(26, 14, 520, 287, 0); box(27, 0.6, 521, DARK, 287, 14.3, 0); box(0.5, 7, 500, GLASS, 300.2, 8, 0);
        const all = Object.keys(AIRLINES).filter(k => !AIRLINES[k].cargo);
        [-222, -148, -74, 0, 74, 148, 222].forEach((z, i) => park(a.airlines[i % a.airlines.length] || all[i % all.length], 287, 13, z, 1, 1.45));
        for (let i = 0; i < 8; i++) {
            const p = Peds.person(Peds.lookFor(a.id + ' traveller ' + i));
            p.position.set(222 - (i % 3) * 1.6, 0.1, -70 + i * 20 + (i % 2) * 4); p.rotation.y = -Math.PI / 2 + (i % 3 - 1) * 0.5; g.add(p);
        }
        yield;
    }
    // San Jose as it really lies (x grows to the west, z to the south): two runways side by side on
    // the west, 12L/30R and 12R/30L, and the terminals in one long line beside them, Terminal A
    // (1990) to the north and the silver Terminal B (2010) to the south, with planes on the runway
    // side only. Across the road stand the car park of Terminal A and, before Terminal B, the long
    // seven-storey rental car garage with "Hands" down its whole east side (1,200 ft of white
    // plastic dots that make a row of giant hands). Airport Pkwy comes past that side first, goes
    // round the north end and down between the terminals and the garages. About half the real size.
    const SJC_TAKE = { x: 250, z: 560, yaw: Math.PI };                          // (planes leave to the north on 30R, as they mostly do)
    let handsTex = null;
    // the row of hands: drawn big and grey first, then turned into white dots, bigger where it is lighter
    function handsPicture() {
        if (handsTex) return handsTex;
        const W = 2048, H = 160, c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d');
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.lineCap = 'round';
        const finger = (x0, y0, x1, y1, w) => {
            [[w, '#8a8a8a', 0], [w * 0.72, '#cfcfcf', -1.5], [w * 0.3, '#ffffff', -3]].forEach(([lw, col, d]) => { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(x0 + d, y0); x.lineTo(x1 + d, y1); x.stroke(); });
        };
        // each hand: how far it leans, how wide its fingers spread, which fingers are up, left or right
        [[0, 1, 31], [0.2, 0.7, 31], [-0.15, 1.2, 6], [0.1, 0.5, 31], [-0.25, 1, 31], [0, 1.3, 2], [0.15, 0.9, 31], [-0.1, 0.6, 15], [0.2, 1.1, 31], [0, 1.2, 17], [-0.2, 0.8, 31], [0.1, 1, 30]].forEach(([tilt, wide, up], i) => {
            x.save(); x.translate(86 + i * 170, 168); x.rotate(tilt); if (i % 2) x.scale(-1, 1);
            finger(0, 10, 0, -38, 44);                                          // the wrist
            finger(-12, -50, 12, -54, 50);                                      // the palm
            [[-27, -24, 15, 62], [-9, -8, 16, 74], [9, 8, 16, 70], [26, 24, 14, 54]].forEach(([fx, lean, w, len], k) => {
                const l = (up >> k) & 1 ? len : 20; finger(fx, -68, fx + lean * wide * l / 62, -68 - l, w);
            });
            if ((up >> 4) & 1) finger(-28, -44, -62, -74, 17); else finger(-22, -44, 4, -62, 16);      // the thumb, out or folded in
            x.restore();
        });
        const light = x.getImageData(0, 0, W, H).data;
        handsTex = Tex.textCanvas(4096, 320, (ctx, w, h) => {
            ctx.fillStyle = '#3a4047'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#f4f6f7';
            for (let y = 3; y < h; y += 6) for (let q = 3; q < w; q += 6) {
                const v = light[((y >> 1) * W + (q >> 1)) * 4] / 255;
                if (v > 0.05) { const r = 0.6 + v * 2.3; ctx.fillRect(q - r, y - r, r * 2, r * 2); }
            }
        });
        return handsTex;
    }
    function* sjcSteps(a, K) {
        const { put, box, solid, sheet, board, WALL, DARK, GREY, WHITE, paint, g } = K;
        const SAND = 0xd9ccb4, SILVER = 0xc3c9ce;
        const flat = (w, d, x, z, color, y, map) => { const o = sheet(new THREE.PlaneGeometry(w, d), color, map, y); o.position.x = x; o.position.z = z; return o; };
        flat(200, 900, 100, 0, 0x9a9c9c, 0.05);                                 // the concrete the planes stand on
        flat(26, 1120, 194, 0, 0x6f7376, 0.06);
        [[250, '30R', '12L'], [370, '30L', '12R']].forEach(([x, south, north]) => {
            const tex = runwayPicture().clone(); tex.needsUpdate = true; tex.repeat.set(1, 1180 / 60);
            flat(45, 1180, x, 0, 0xffffff, 0.07, tex);
            runwayNumber(K, south, x, 568, 0); runwayNumber(K, north, x, -568, Math.PI);
        });
        [-540, -270, 0, 270, 540].forEach(z => { flat(40, 24, 217, z, 0x6f7376, 0.065); flat(76, 24, 310, z, 0x6f7376, 0.065); });
        flat(11, 800, -48, 0, 0xb9b4a8, 0.1);                                   // the kerb in front of the doors
        flat(9, 800, -75, 0, 0xb9b4a8, 0.1);
        yield;

        // a plane nose-in on the runway side of the building, whose west wall is at x = half
        const park = (air, half, z) => {
            const off = half + 5 + 19.4, j = jet(air, 1, paint);
            j.position.set(off, 0, z); j.rotation.y = -Math.PI / 2; g.add(j);
            box(12, 2.6, 3, WHITE, half + 6, 4.3, z - 3.3); box(0.6, 3, 0.6, GREY, half + 10, 1.5, z - 3.3);
            [-12, 0, 12].forEach(d => Solids.add(a, a.x + off + d, a.y, a.z + z, 2.1, 5));
        };
        // Terminal A: sand-coloured, low, bands of window, two rows of rounded roof lights
        box(26, 13, 380, SAND, 0, 6.5, -230); solid(26, 13, 380, 0, -230); box(27, 0.7, 381, DARK, 0, 13.3, -230);
        box(0.5, 4, 366, GLASS, 13.1, 7.4, -230); box(0.5, 3, 110, GLASS, -13.1, 8, -365); box(0.5, 3, 110, GLASS, -13.1, 8, -95);
        for (let z = -400; z <= -60; z += 20) { const r = put(new THREE.CylinderGeometry(4, 4, 14, 14, 1, false, 0, Math.PI), GREY, 0, 13.4, z); r.rotation.z = Math.PI / 2; r.rotation.x = 0; }
        box(30, 17, 140, SAND, -27, 8.5, -230); solid(30, 17, 140, -27, -230); box(31, 0.8, 141, DARK, -27, 17.3, -230);
        box(0.5, 9, 126, GLASS, -42.1, 8.4, -230); box(11, 0.8, 130, WHITE, -47.5, 6.2, -230);
        for (let z = -290; z <= -170; z += 20) box(0.7, 6.2, 0.7, WHITE, -52, 3.1, z);
        board('TERMINAL A', 40, 4, -42.6, 14.8, -230, -Math.PI / 2, '#0d4f9e'); board('GATES 1 - 16', 20, 1.8, -53.1, 7.6, -230, -Math.PI / 2);
        yield;
        ['American', 'Delta', 'United', 'Hawaiian', 'American', 'Frontier', 'Delta', 'United'].forEach((n, i) => park(airlineKey(n), 13, -396 + i * 47.4));
        yield;

        // Terminal B: a long silver hall. The roof is one wing that rises toward the road, and the
        // wall under it is glass behind upright metal blades, each turned a little more than the last
        const wing = (w, h0, h1, len, x, z) => {                                // (a slab, high on the road side, a soft curve across)
            const s = new THREE.Shape(), n = 12, y = (k) => h0 + (h1 - h0) * Math.pow(k, 1.6);
            for (let i = 0; i <= n; i++) { const k = i / n; if (i) s.lineTo(w / 2 - k * w, y(k) + 1); else s.moveTo(w / 2, y(0) + 1); }
            for (let i = n; i >= 0; i--) { const k = i / n; s.lineTo(w / 2 - k * w, y(k)); }
            put(new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }), SILVER, x, 0, z - len / 2);
        };
        box(26, 13, 400, SILVER, 0, 6.5, 230); solid(26, 13, 400, 0, 230); wing(34, 13, 18, 404, 0, 230);
        box(0.5, 7, 390, GLASS, 13.1, 7.5, 230);
        for (let i = 0; i < 66; i++) { const z = 36 + i * 5.9; if (z > 146 && z < 314) continue; const o = box(0.25, 12, 2.6, WHITE, -14, 6.6, z); o.rotation.y = Math.sin(i * 0.45) * 0.7; }
        box(30, 20, 164, GREY, -27, 10, 230); solid(30, 20, 164, -27, 230); wing(50, 20.2, 27, 172, -30, 230);
        box(0.5, 17, 156, GLASS, -42.2, 9, 230);
        for (let i = 0; i < 27; i++) { const o = box(0.25, 11, 2.2, WHITE, -43.4, 13.5, 153 + i * 5.9); o.rotation.y = Math.sin(i * 0.5) * 0.8; }
        box(9, 0.7, 160, WHITE, -47, 7.4, 230);
        [190, 270].forEach(z => box(0.3, 3.2, 7, DARK, -42.6, 1.6, z));          // the doors
        board('SAN JOSE MINETA INTERNATIONAL AIRPORT', 96, 5, -51.8, 11, 230, -Math.PI / 2);
        board('TERMINAL B', 24, 2.6, -51.8, 15.2, 230, -Math.PI / 2, '#0d4f9e');
        board('DEPARTURES', 30, 2.8, -51.8, 6, 190, -Math.PI / 2, '#0d4f9e'); board('ARRIVALS', 30, 2.8, -51.8, 6, 270, -Math.PI / 2, '#1d7a3a');
        yield;
        ['Southwest', 'Southwest', 'Alaska', 'Southwest', 'Southwest', 'Alaska', 'Southwest', 'Southwest'].forEach((n, i) => park(airlineKey(n), 13, 62 + i * 48));
        yield;

        // the control tower, in the middle of the field between the two terminals
        put(new THREE.CylinderGeometry(3.2, 3.8, 34, 8), WHITE, -24, 17, 0); solid(7, 34, 7, -24, 0);
        put(new THREE.CylinderGeometry(7, 4, 5, 8), SAND, -24, 36.5, 0); put(new THREE.CylinderGeometry(7.6, 6.4, 4.4, 8), GLASS, -24, 41.2, 0);
        put(new THREE.CylinderGeometry(8.2, 8.2, 0.8, 8), DARK, -24, 43.8, 0); box(0.3, 7, 0.3, DARK, -24, 47.5, 0);

        // the car park of Terminal A
        box(50, 14, 250, GREY, -122, 7, -230); solid(50, 14, 250, -122, -230);
        [2.8, 6.2, 9.6].forEach(y => box(50.6, 1.4, 250.6, DARK, -122, y, -230));
        board('TERMINAL A PARKING', 30, 2.6, -96.4, 12.4, -230, Math.PI / 2, '#1d7a3a');
        // the rental car garage: seven floors, and "Hands" from end to end of its east side
        box(50, 24, 320, GREY, -122, 12, 200); solid(50, 24, 320, -122, 200);
        for (let y = 2.6; y < 23; y += 3.3) box(50.6, 1.5, 320.6, DARK, -122, y, 200);
        [45, 355].forEach(z => box(53, 27, 9, WHITE, -122, 13.5, z));
        const hands = new THREE.Mesh(new THREE.PlaneGeometry(301, 23), new THREE.MeshStandardMaterial({ map: handsPicture(), roughness: 0.6 }));
        hands.position.set(-147.9, 12.4, 200); hands.rotation.y = -Math.PI / 2; hands.userData.keep = true; g.add(hands);
        board('RENTAL CARS', 30, 3, -96.3, 21, 200, Math.PI / 2, '#12233a');
        yield;

        // palms down both sides of the way in, and people at the kerb
        const palm = (x, z) => {
            put(new THREE.CylinderGeometry(0.2, 0.35, 12, 7), 0x7a5a3a, x, 6, z);
            for (let k = 0; k < 6; k++) { const leaf = box(3.6, 0.12, 0.8, 0x2f8a3c, x + Math.cos(k * 1.05) * 1.6, 11.8, z + Math.sin(k * 1.05) * 1.6, -k * 1.05); leaf.rotation.z = -0.4; }
            Solids.add(a, a.x + x, a.y, a.z + z, 0.4, 8);
        };
        for (let z = -400; z <= 420; z += 41) { palm(-207, z); palm(-84, z); }
        board('WELCOME TO SAN JOSE', 24, 3, -168, 5, 420, 0, '#0d4f9e'); [-178, -158].forEach(x => { box(0.5, 6, 0.5, GREY, x, 3, 419.6); Solids.add(a, a.x + x, a.y, a.z + 419.6, 0.4, 6); });
        for (let i = 0; i < 8; i++) {
            const p = Peds.person(Peds.lookFor(a.id + ' traveller ' + i));
            p.position.set(-45 - (i % 3) * 1.6, 0.1, 165 + i * 18 + (i % 2) * 4); p.rotation.y = -Math.PI / 2 + (i % 3 - 1) * 0.5; g.add(p);
        }
        yield;
    }
    const airlineKey = (name) => Object.keys(AIRLINES).find(k => !AIRLINES[k].cargo && (k + ' ' + AIRLINES[k].name).toLowerCase().includes(name.toLowerCase())) || Object.keys(AIRLINES)[0];

    // ---------- building one airport, a share a frame ----------
    // Everything is laid out round the middle of the ring: `deg` is a compass bearing from it
    // (0 = north, where the road comes in; 180 = south, the International Terminal).
    function* buildSteps(a) {
        const g = new THREE.Group(); g.position.set(a.x, a.y, a.z);
        const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
        const glass = new THREE.MeshStandardMaterial({ color: 0x27425e, roughness: 0.12, metalness: 0.7, emissive: 0x1b3a5a, emissiveIntensity: 0.5 });
        const put = (geom, color, x, y, z, ry) => {
            const o = new THREE.Mesh(geom, color === GLASS ? glass : paint);
            if (color !== GLASS) o.userData.color = lin(color);
            o.position.set(x, y, z); if (ry) o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); return o;
        };
        const box = (w, h, d, color, x, y, z, ry) => put(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry);
        const solid = (w, h, d, x, z, ry) => City.addBox(a, w, h, d, a.x + x, a.y + h / 2, a.z + z, ry || 0);   // (the car cannot drive through it)
        const polar = (deg, r) => ({ x: Math.sin(deg * RAD) * r, z: -Math.cos(deg * RAD) * r });
        const WALL = 0xe6e9ed, DARK = 0x2a3038, GREY = 0xa9b0b8, WHITE = 0xf3f5f7;
        // a flat sheet on the ground (the land is level here)
        const sheet = (geom, color, map, y) => {
            const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).convertSRGBToLinear(), map: map || null, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
            const o = new THREE.Mesh(geom.rotateX(-Math.PI / 2), m); o.position.y = y; o.receiveShadow = true; o.userData.keep = true; g.add(o); return o;
        };
        // a board with words on it, facing `ry` (0 faces south, Math.PI north)
        const board = (text, w, h, x, y, z, ry, bg, fg) => {
            const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: boardPicture(text, bg || '#12233a', fg || '#ffffff') }));
            o.position.set(x, y, z); o.rotation.y = ry; o.userData.keep = true; g.add(o); return o;
        };

        const K = { g, paint, put, box, solid, sheet, board, WALL, DARK, GREY, WHITE };
        if (a.id === 'lax') yield* laxSteps(a, K); else if (a.id === 'sjc') yield* sjcSteps(a, K); else {
        // the ground: the concrete the planes stand on (with a gap for the road in), the road
        // side inside the ring, two pairs of runways that cross, and taxiways out to them
        const gap = a.road ? 4.5 : 0;
        sheet(new THREE.CircleGeometry(440, 72, (90 + gap) * RAD, (360 - 2 * gap) * RAD), 0x9a9c9c, null, 0.05);
        sheet(new THREE.CircleGeometry(162, 64), 0xffffff, landPicture(), 0.09);
        const runway = (x, z, len, across) => {
            const tex = runwayPicture().clone(); tex.needsUpdate = true; tex.repeat.set(1, len / 60);
            const o = sheet(new THREE.PlaneGeometry(45, len), 0xffffff, tex, 0.07); o.position.x = x; o.position.z = z; if (across) o.rotation.y = Math.PI / 2;
        };
        runway(500, 0, 1100); runway(610, 0, 1100); runway(135, 480, 1130, true); runway(135, 580, 1130, true);
        [[450, -530, 100, 24], [450, -300, 100, 24], [450, 300, 100, 24], [-200, 440, 24, 80], [200, 440, 24, 80], [555, 300, 110, 24]].forEach(([x, z, w, d]) => { const o = sheet(new THREE.PlaneGeometry(w, d), 0x6f7376, null, 0.06); o.position.x = x; o.position.z = z; });
        yield;

        // the ring of terminals: 28 blocks from one side of the way in round to the other
        for (let i = 0; i < 28; i++) {
            const deg = 14 + (i + 0.5) * 332 / 28, p = polar(deg, 180), ry = Math.PI - deg * RAD;
            box(41.5, 15, 36, WALL, p.x, 7.5, p.z, ry); solid(41.5, 15, 36, p.x, p.z, ry);
            box(42.5, 0.6, 37, DARK, p.x, 15.3, p.z, ry);
            const inner = polar(deg, 161.8), outer = polar(deg, 198.2);
            box(31, 8, 0.5, GLASS, inner.x, 6, inner.z, ry); box(36, 6, 0.5, GLASS, outer.x, 9, outer.z, ry);
        }
        yield;

        // the International Terminal on the south side: a tall hall with a roof like two wings,
        // a glass front, the canopy over the kerb, and DEPARTURES and ARRIVALS
        box(170, 22, 56, WHITE, 0, 11, 163); solid(170, 22, 56, 0, 163);
        box(150, 14, 0.5, GLASS, 0, 9, 134.8);
        [1, -1].forEach(s => { box(96, 1.2, 66, GREY, s * 46, 28, 160).rotation.z = s * 0.1; });
        box(170, 0.8, 12, GREY, 0, 6.5, 128);
        for (let x = -80; x <= 80; x += 20) box(0.8, 6.5, 0.8, GREY, x, 3.25, 122.6);
        [-40, 40].forEach(x => box(7, 3.2, 0.3, DARK, x, 1.6, 134.6));              // the doors
        board(a.name.toUpperCase().replace('AIRPORT', 'INTERNATIONAL AIRPORT'), 96, 9, 0, 17.5, 134.4, Math.PI);
        board('DEPARTURES', 34, 3.2, -40, 8.6, 121.9, Math.PI, '#0d4f9e'); board('ARRIVALS', 34, 3.2, 40, 8.6, 121.9, Math.PI, '#1d7a3a');
        board('ARRIVALS', 12, 1.2, 40, 4, 134.5, Math.PI, '#1d7a3a'); board('DEPARTURES', 12, 1.2, -40, 4, 134.5, Math.PI, '#0d4f9e');
        // the parking garage in the middle, four open floors
        box(100, 12, 76, GREY, 0, 6, 0); solid(100, 12, 76, 0, 0);
        [2.6, 5.8, 9].forEach(y => box(100.6, 1.3, 76.6, DARK, 0, y, 0));
        // the control tower: a thin shaft that opens out at the top like a torch
        const t = polar(250, 138);
        put(new THREE.CylinderGeometry(3, 3.6, 46, 16), WHITE, t.x, 23, t.z);
        put(new THREE.CylinderGeometry(8, 3.2, 9, 16), WHITE, t.x, 50, t.z);
        put(new THREE.CylinderGeometry(7, 8, 4, 16), GLASS, t.x, 56.5, t.z);
        put(new THREE.CylinderGeometry(7.6, 7.6, 0.7, 16), DARK, t.x, 58.8, t.z);
        box(0.3, 6, 0.3, DARK, t.x, 62, t.z);
        Solids.add(a, a.x + t.x, a.y, a.z + t.z, 3.4, 40);
        yield;

        // the piers of gates, a plane nose-in at every gate with a bridge out to its door
        const fly = Object.keys(AIRLINES).filter(k => !AIRLINES[k].cargo);
        let n = 0;
        for (const deg of a.piers) {
            const ry = Math.PI - deg * RAD, c = polar(deg, 273), e = polar(deg, 352), big = deg === 180 ? 1.25 : 1;
            const tx = Math.cos(deg * RAD), tz = Math.sin(deg * RAD);              // along the side of the pier
            box(22, 9, 150, WALL, c.x, 4.5, c.z, ry); solid(22, 9, 150, c.x, c.z, ry);
            box(22.8, 0.5, 150.8, DARK, c.x, 9.25, c.z, ry);
            [1, -1].forEach(s => box(0.4, 3.2, 140, GLASS, c.x + tx * s * 11.1, 5.6, c.z + tz * s * 11.1, ry));
            put(new THREE.CylinderGeometry(17, 17, 10, 20), WALL, e.x, 5, e.z); put(new THREE.CylinderGeometry(17.6, 17.6, 0.6, 20), DARK, e.x, 10.3, e.z);
            solid(26, 10, 26, e.x, e.z, ry);
            for (const r of [232, 282, 330]) for (const s of [1, -1]) {
                // the airlines of this airport's routes fill most gates, any airline the rest
                const mine = a.airlines, air = n % 4 === 3 ? fly[n % fly.length] : mine[n % mine.length]; n++;
                const at = polar(deg, r), off = 16 + 19.4 * big, j = jet(air, big, paint);
                j.position.set(at.x + tx * s * off, 0, at.z + tz * s * off);
                j.rotation.y = Math.atan2(-s * tx, -s * tz);                    // its nose toward the pier
                g.add(j);
                const b = polar(deg, r + 3.3 * big);
                box(12, 2.6, 3, WHITE, b.x + tx * s * 17, 4.3 * big, b.z + tz * s * 17, ry); box(0.6, 3, 0.6, GREY, b.x + tx * s * 21, 1.5, b.z + tz * s * 21);
                // (the car hits a plane: three spots along its body)
                [-12, 0, 12].forEach(d => Solids.add(a, a.x + j.position.x + tx * s * d * big, a.y, a.z + j.position.z + tz * s * d * big, 2.1, 5));
            }
            yield;
        }

        // something to know the place by, out on the north-east corner
        landmark(a, put, box, board);
        // a few people waiting at the kerb
        for (let i = 0; i < 8; i++) {
            const p = Peds.person(Peds.lookFor(a.id + ' traveller ' + i));
            p.position.set(-70 + i * 20 + (i % 2) * 4, 0.1, 124 - (i % 3) * 2.2); p.rotation.y = Math.PI + (i % 3 - 1) * 0.5; g.add(p);
        }
        if (a.id === 'sfo') sfoReal(a, K);
        yield;
        }
        Batch.merge(g);
        scene.add(g); a.group = g; a.loaded = true;
        if (a.id === 'lax') a.place = { kind: 'airport', name: 'AIRPORT', airport: a, p: new THREE.Vector3(a.x + 232, a.y + 0.1, a.z + 40), centre: new THREE.Vector3(a.x + 263, a.y, a.z + 40), yaw: -Math.PI / 2 };
        else if (a.id === 'sjc') a.place = { kind: 'airport', name: 'AIRPORT', airport: a, p: new THREE.Vector3(a.x - 43, a.y + 0.1, a.z + 190), centre: new THREE.Vector3(a.x - 12, a.y, a.z + 190), yaw: -Math.PI / 2 };
        else a.place = { kind: 'airport', name: 'AIRPORT', airport: a, p: new THREE.Vector3(a.x - 40, a.y + 0.1, a.z + 134), centre: new THREE.Vector3(a.x - 40, a.y, a.z + 165), yaw: Math.PI };
        Places.extra.push(a.place);
    }
    function landmark(a, put, box, board) {
        const X = -330, Z = -330, WHITE = 0xf3f5f7;
        const palm = (x, z) => {
            put(new THREE.CylinderGeometry(0.25, 0.4, 9, 8), 0x7a5a3a, x, 4.5, z);
            for (let k = 0; k < 6; k++) { const leaf = box(4.2, 0.12, 0.9, 0x2f8a3c, x + Math.cos(k * 1.05) * 1.9, 8.7, z + Math.sin(k * 1.05) * 1.9, -k * 1.05); leaf.rotation.z = -0.35; }
            Solids.add(a, a.x + x, a.y, a.z + z, 0.4, 8);
        };
        if (a.id === 'las') {                                            // a black glass pyramid and the welcome sign
            put(new THREE.ConeGeometry(46, 52, 4), 0x1a1d24, X, 26, Z, Math.PI / 4);
            board('WELCOME TO FABULOUS LAS VEGAS', 40, 4, X + 90, 7, Z + 40, 0, '#b3141f');
        } else if (a.id === 'sea') {                                            // the needle
            put(new THREE.CylinderGeometry(1.2, 3.4, 60, 10), WHITE, X, 30, Z); put(new THREE.CylinderGeometry(11, 5, 5, 20), WHITE, X, 62, Z);
            put(new THREE.CylinderGeometry(0.3, 0.6, 16, 8), WHITE, X, 72, Z);
        } else if (a.id === 'jfk') {                                            // the skyline
            [[0, 70], [22, 96], [44, 58], [-24, 84], [-48, 50], [66, 76]].forEach(([dx, h], i) => box(16, h, 16, i % 2 ? 0x8c97a6 : 0x5f6b7b, X + dx, h / 2, Z - 60 - (i % 3) * 14));
        } else if (a.id === 'hnl') {                                            // palms, and ALOHA
            for (let k = 0; k < 14; k++) palm(X - 40 + k * 12, Z + (k % 2) * 16);
            board('ALOHA', 22, 4.4, X + 40, 6, Z + 60, 0, '#6b2d8f');
        }
    }

    function drop(a) {
        if (a.group) { scene.remove(a.group); a.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); a.group = null; a.trains = null; }
        Road.takeOut(a.bodies); a.bodies = [];
        Solids.drop(a);
        a.steps = null; a.loaded = false;
        if (a.place) { Places.extra = Places.extra.filter(p => p !== a.place); a.place = null; }
    }
    // build what is near and drop what is far (`now`: all of it at once, for a landing)
    function stream(pos, now) {
        A.list.forEach(a => {
            let d = Math.hypot(pos.x - a.x, pos.z - a.z);
            // (the road comes and goes by itself: it is there as soon as you are near any part of it)
            if (a.road) {
                const off = offRoad(a, pos);
                if (!a.roadRec && off < 1500) {
                    a.roadRec = Road.build({ type: 'avenue', name: a.road, conform: true, points: a.points });
                    a.roadRec.toAirport = true;
                    if (a.under) { a.roadRec.underFreeway = a.roadRec.openRoad = true; Road.removePiersNear(a.under, a.roadRec); }
                    const f = Road.at(a.roadRec, 14, a.roadRec.width / 2 + 2.5);
                    f.p.y = Terrain.height(f.p.x, f.p.z) + 0.3;
                    a.signs.push(Signs.plain(f.p, Signs.facingFrom(f.tan), a.road.toUpperCase(), a.short.toUpperCase(), 5, 2.4));
                } else if (a.roadRec && off > 2300) {
                    Road.remove(a.roadRec); a.roadRec = null;
                    a.signs.forEach(s => scene.remove(s)); a.signs = [];
                }
            }
            if (!a.loaded && !a.steps && d < 1900) a.steps = buildSteps(a);
            else if ((a.loaded || a.steps) && d > 2700) drop(a);
            if (a.steps && now) { while (!a.steps.next().done); a.steps = null; }
        });
    }

    // ---------- the ticket panel ----------
    // the nearest airport you can drive to
    function nearest() { const p = me(), d = (a) => Math.hypot(a.x - p.x, a.z - p.z); return A.list.filter(a => a.road).sort((a, b) => d(a) - d(b))[0]; }
    A.nearest = () => nearest();
    A.open = function () { render(); document.getElementById('flight-modal').classList.add('open'); };
    function render() {
        const body = document.getElementById('flight-body'), coins = document.getElementById('flight-coins');
        if (!body) return;
        coins.textContent = Math.floor(Game.state.coins) + ' coins';
        const here = A.here();
        let h = '';
        if (A.left) h += '<p style="color:#ffd21e">Your car is parked at ' + byId(A.left.id).name + '. Fly back there to get it.</p>';
        if (A.ticket && !A.flight) h += '<p style="color:#7ed957">Your ticket: ' + A.ticket.airline + ' to ' + A.ticket.to.city + ', ' + A.ticket.className + ', seat ' + A.ticket.seat + '. It leaves at ' + A.clock(A.ticket.dep) + ' from gate ' + A.ticket.gate + ' (boarding closes 10 minutes before). Go in at DEPARTURES, check in, go through security, then to your gate.</p>';
        if (A.flight) h += '<p>You are on a flight.</p>';
        else if (!here) {
            h += '<p>You have to be at an airport to fly. ' + nearest().name + ' is at the end of <b>' + nearest().road + '</b>, ' + nearest().from + '. Park by the terminal and open this again.</p>'
               + '<button class="toggle-btn" id="flight-way">SHOW ME THE WAY</button>';
        } else {
            h += '<p>You are at <b>' + here.name + ' (' + here.code + ')</b>. Pick a class, then a flight and an airline. Your car stays here.</p><div style="margin-bottom:8px">'
               + Object.keys(CLASSES).map(c => '<button class="toggle-btn" data-cls="' + c + '" style="margin:0 6px 6px 0;' + (A.cls === c ? 'background:#1b6fd6;color:#fff' : '') + '">' + CLASSES[c][0] + '</button>').join('') + '</div>'
               + (A.cls === 'economy' ? '' : '<p style="opacity:.8;margin-top:0">With this ticket you may use the lounge.</p>');
            A.routesFrom(here.id).forEach(r => {
                h += '<div style="margin:10px 0;padding:10px 12px;border:1px solid rgba(255,255,255,.18);border-radius:10px">'
                   + '<div style="font-weight:800">' + here.code + ' &rarr; ' + r.to.code + ' &nbsp;' + r.to.city + '<span style="float:right;color:#ffd21e">' + price(r.hours) * CLASSES[A.cls][1] + ' coins</span></div>'
                   + '<div style="opacity:.75;margin:2px 0 8px">a real flight takes ' + hoursText(r.hours) + '</div>'
                   + r.airlines.map(k => '<button class="toggle-btn" data-to="' + r.to.id + '" data-air="' + k + '" style="margin:0 6px 6px 0">' + AIRLINES[k].name.toUpperCase() + ' ' + A.clock(nextDep(here, r.to, k)) + '</button>').join('')
                   + '</div>';
            });
        }
        body.innerHTML = h;
        body.querySelectorAll('[data-cls]').forEach(b => { b.onclick = () => { A.cls = b.dataset.cls; render(); }; });
        body.querySelectorAll('[data-to]').forEach(b => { b.onclick = () => A.book(b.dataset.to, b.dataset.air); });
        const way = document.getElementById('flight-way');
        if (way) way.onclick = () => { UI.closeModals(); SelfDrive.setPin(nearest().gate.clone(), nearest().name); UI.toast(nearest().name + ' is set on your map: take ' + nearest().road + ', ' + nearest().from, 5000); };
    }

    // buy a ticket and go. Says why not when it cannot be done.
    A.book = function (toId, air) {
        const from = A.here(), to = byId(toId);
        const route = from && A.routesFrom(from.id).find(r => r.to === to && r.airlines.includes(air));
        const no = (text) => { UI.toast(text, 3500); return false; };
        if (A.flight) return no('You are already on a flight.');
        if (!route) return no('There is no such flight from here.');
        if ((Walk.room && !Walk.room.airport) || Walk.passenger || Walk.ride || Walk.cuffed) return no('Not now.');
        if ((window.Uber && Uber.riding()) || (window.Train && Train.riding)) return no('Get out first.');
        if (!Walk.active && Car.mph > 3) return no('Stop the car first.');
        const c = CLASSES[A.cls], cost = price(route.hours) * c[1];
        if (Game.state.coins < cost) return no('A ticket costs ' + cost + ' coins. You do not have enough.');
        Game.state.coins -= cost; Game.save();
        UI.closeModals();
        A.ticket = { from, to, air, airline: AIRLINES[air].name, hours: route.hours, cls: A.cls, className: c[0], seat: c[2], checked: false, secure: false, dep: nextDep(from, to, air), gate: gateOf(from, to, air) };
        if (!Walk.active) Walk.getOut();
        if (!Walk.room) { Walk.pos.set(from.x + from.kerb[0], from.y, from.z + from.kerb[1]); Walk.yaw = from.out + Math.PI; }   // (outside the DEPARTURES door)
        UI.toast('Ticket booked: ' + A.ticket.airline + ' to ' + to.city + ', ' + c[0] + ', leaving at ' + A.clock(A.ticket.dep) + ' from gate ' + A.ticket.gate + '. Boarding closes 10 minutes before: don\'t miss it! Go in at DEPARTURES (E), check in, go through security, then to your gate.', 8000);
        return true;
    };

    // ---------- the flight ----------
    // places.js: you sat down in your seat. `seat` is where you sit (you stay there all flight).
    A.depart = function (seat) {
        const k = A.ticket; if (!k || A.flight) return;
        A.ticket = null;
        if (!A.left) { const p = Car.body.position; A.left = { id: k.from.id, x: p.x, y: p.y, z: p.z, yaw: Car.yaw() }; }
        A.flight = { from: k.from, to: k.to, air: k.air, hours: k.hours, phase: 'board', t: 0, anchor: seat.clone(), seat: true, ate: false, jet: null };
        fade(true);
    };
    function hideCar(hidden) { Car.group.visible = !hidden; Car.wheels.forEach(w => { w.visible = !hidden; }); }
    // the plane you fly in, on a runway: `along` metres from the runway's north end, `up` metres high
    function placeJet(f, a, along, up, pitch) {
        const T = a.take, sn = Math.sin(T.yaw), cs = Math.cos(T.yaw);
        const J = f.jet.position; J.set(a.x + T.x + sn * along, a.y + up, a.z + T.z + cs * along);
        f.jet.rotation.order = 'YXZ'; f.jet.rotation.y = T.yaw; f.jet.rotation.x = pitch;
        camera.position.set(J.x + cs * 24 - sn * 50, J.y + 8, J.z - sn * 24 - cs * 50);   // (24 m to the side and 50 behind)
        camera.lookAt(J.x + sn * 8, J.y + 3, J.z + cs * 8);
        f.eye = camera.position.clone();                                             // (main.js builds the land and the sky round this while the plane is watched)
    }
    function fly(dt) {
        const f = A.flight, line = AIRLINES[f.air].name + ' &nbsp;' + f.from.code + ' &rarr; ' + f.to.code;
        f.t += dt;
        // you are in the plane: nobody walks about, and the car does not move
        Walk.hideGuide(); Walk.pos.copy(f.anchor); if (Walk.avatar) { Walk.avatar.visible = false; Walk.avatar.position.copy(f.anchor); }
        if (f.phase === 'board' && f.t > 0.6) {
            f.jet = jet(f.air, 1, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
            Batch.merge(f.jet); scene.add(f.jet);
            f.phase = 'takeoff'; f.t = 0; fade(false); banner(line + '<br><span style="font-weight:600;font-size:15px">Taking off from ' + f.from.city + '</span>');
        } else if (f.phase === 'takeoff') {
            // faster and faster down the runway, nose up after five seconds, and away
            const t = f.t, up = Math.max(0, t - 5);
            placeJet(f, f.from, 50 + (t < 5 ? 7 * t * t : 175 + 70 * up + 7 * up * up), 5 * up * up, -Math.max(0, Math.min(0.22, (t - 4.6) * 0.14)));
            if (t > 6.3) fade(true);
            if (t > 7) {
                // in the dark: everything moves to the other airport
                f.jet.visible = false; f.eye = null;
                const spot = f.to.door;
                Terrain.update(spot); World.update(spot, true); stream(spot, true);
                Car.frozen = true; Car.teleport(spot.x, spot.y + 0.8, spot.z, 0); hideCar(true);
                if (!f.seat) { f.anchor = spot.clone(); Walk.pos.copy(spot); Walk.yaw = f.to.out; }   // (in a seat you stay in it)
                f.phase = 'cruise'; f.t = 0; f.wait = f.seat ? 8 + f.hours : 2.5 + f.hours * 0.8; fade(false);
                banner(line + '<br><span style="font-weight:600;font-size:15px">Flying to ' + f.to.city + ' &middot; a real flight takes ' + hoursText(f.hours) + '</span>');
            }
        } else if (f.phase === 'cruise' && f.t > f.wait && (!f.seat || f.ate || f.t > 75)) {
            if (f.seat && (f.dark = (f.dark || 0) + dt) < 0.6) { fade(true); return; }   // (from the cabin to the landing: a moment of black)
            f.jet.visible = true; f.phase = 'land'; f.t = 0; fade(false);
            banner(line + '<br><span style="font-weight:600;font-size:15px">Landing in ' + f.to.city + '</span>');
        } else if (f.phase === 'land') {
            // down the last 450 m of air in six seconds, then along the runway, slowing
            const t = f.t, roll = Math.max(0, t - 6);
            placeJet(f, f.to, t < 6 ? -350 + 75 * t : 100 + 75 * roll - 8 * roll * roll, t < 6 ? 60 * (1 - t / 6) * (1 - t / 6) : 0, t < 6 ? -0.07 : 0);
            if (t > 9.3) fade(true);
            if (t > 10) land(f);
        }
    }
    function land(f) {
        scene.remove(f.jet); f.jet.traverse(o => { if (o.geometry) o.geometry.dispose(); });
        A.flight = null; banner(''); fade(false);
        if (Walk.room) { Places.leave(); Walk.pos.copy(f.to.door); Walk.yaw = f.to.out; Walk.vy = 0; }   // (off the plane: in front of ARRIVALS)
        if (Walk.avatar) Walk.avatar.visible = true;
        const l = A.left;
        if (l && l.id === f.to.id) {                                           // back where the car was left: there it stands
            A.left = null; Car.frozen = false; Car.teleport(l.x, l.y + 0.3, l.z, l.yaw); hideCar(false);
            UI.toast('Welcome back to ' + f.to.city + '. Your car is where you parked it: walk to it and press V.', 6000);
        } else UI.toast('Welcome to ' + f.to.city + '. Look around on foot: your car is back at ' + byId(l.id).name + '.', 6000);
    }
    // the car comes back to you by itself when something else takes over (fast travel, GO THERE,
    // an Uber): then it is no longer "left at the airport"
    A.release = () => { if (A.left) release(); };
    function release() { A.left = null; Car.frozen = false; hideCar(false); }
    // G while the car is at another airport, or during a flight: true, and it says why not (walk.js asks)
    A.noCar = function () {
        if (A.flight || (window.Pilot && Pilot.on)) return true;
        if (!A.left) return false;
        UI.toast('Your car is at ' + byId(A.left.id).name + '. BOOK A FLIGHT back there to get it.', 3500);
        return true;
    };

    // the side button tells the time while you have a ticket; boarding closes 10 minutes before
    // it leaves, and a ticket not on board by then is lost
    function clockOnButton() {
        if (!btn) return;
        const k = A.ticket;
        if (k && !k.boarded && until(k.dep) < 10) {
            A.ticket = null;
            UI.toast('You missed your flight! The ' + k.airline + ' flight to ' + k.to.city + ' closed its doors at ' + A.clock(k.dep - 10) + '. BOOK A FLIGHT to get another one.', 8000);
        }
        const m = A.ticket && !A.flight ? Math.ceil(until(A.ticket.dep) - 10) : null;
        btn.textContent = m === null ? 'BOOK A FLIGHT' : 'GATE ' + A.ticket.gate + ' · BOARDING ENDS IN ' + m + ' MIN';
        btn.style.background = m !== null && m <= 8 ? 'linear-gradient(135deg, #ff6b6b, #b3141f)' : 'linear-gradient(135deg, #6fd3ff, #1b6fd6)';
    }
    // the pieces pilot.js borrows: the plane, the cuts to black, the line at the top, the car's hiding
    A.kit = { jet: (air, size) => jet(air, size || 1, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })), fade: (on) => fade(on), banner: (t) => banner(t), hideCar: (h) => hideCar(h), stream: (pos, now) => stream(pos, now) };
    A.update = function (dt, pos) {
        if (!scene || !Car.body) return;
        const lesson = window.Pilot && Pilot.eye;                                  // (a pilot lesson: build round the plane you fly, pilot.js)
        if (frame++ % 10 === 0) stream(lesson || (A.flight ? (A.flight.eye || Car.body.position) : pos));   // (on a flight you sit in the cabin back at the airport you left: build round the plane, or the airport you fly to was taken down)
        A.list.forEach(a => { if (a.steps && a.steps.next().done) a.steps = null; });
        if (frame % 15 === 0) clockOnButton();
        A.list.forEach(a => { if (a.loaded && a.trains) moveTrains(a); });
        if (A.flight) { fly(dt); return; }
        if (!A.left) return;
        // away from the car: it is kept under your feet, out of sight
        const b = Car.body;
        if (!Walk.active) release();
        else if (Math.hypot(b.position.x - Walk.pos.x, b.position.z - Walk.pos.z) > 150) { release(); Walk.getIn(); }
        else { b.position.set(Walk.pos.x, Walk.pos.y + 0.5, Walk.pos.z); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); }
    };
    return A;
})();
