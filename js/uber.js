// tokyo-driver1 v2 — the Uber (the owner asked for it, Nov 2026): a ride to any city.
// The UBER button opens the map of the Bay Area; click a city and three rides are offered
// (a plain sedan, a roomier SUV, a fast black one), each with its price and how long it takes.
// Pick one and the car comes: it drives up the road you are on and stops by you, you get in,
// and its driver takes you there. Your own car is waiting for you where you get out.
//
// The ride itself is self-drive with somebody else's car: the Uber takes the place of the
// player's car (Car.spawn) and SelfDrive drives it (`opts.ride`), with the driving keys dead
// (Car.handsOff). So an Uber goes wherever the Waymo can, by the same roads.
//
//   idle -> coming (the car on its way to you) -> board (a short fade: you get in)
//        -> ride -> out (it stops, a fade: you get out) -> leaving (it drives off) -> idle
window.Uber = (function () {
    const U = { phase: 'idle' };
    let scene = null, statusEl = null, fadeEl = null, btn = null;

    // the three rides: what the car is, how fast it goes on the freeway, and what it costs
    // (roof: how high the model's roof is at an Uber's length, measured; the sign stands on it)
    const KINDS = [
        { id: 'x', name: 'UberX', car: 'white sedan', model: 'sedan', color: 0xf2f2f2, top: 120, rate: 1, roof: 2.33 },
        { id: 'comfort', name: 'Uber Comfort', car: 'silver SUV', model: 'suv', color: 0xb9bec4, top: 160, rate: 1.5, roof: 2.24 },
        { id: 'black', name: 'Uber Black', car: 'black SUV', model: 'suv-luxury', color: 0x0e0e12, top: 200, rate: 2, roof: 2.16 }
    ];
    const DRIVERS = ['Maria', 'Dev', 'Kenji', 'Aisha', 'Carlos', 'Mei', 'Omar', 'Priya', 'Sam', 'Lena'];
    const LONG = 4.5;                                                   // an Uber's length
    const pay = (km, kind) => Math.max(3, Math.round((2 + km * 0.5) * kind.rate));
    // (about four minutes of streets and ramps at the two ends, measured, plus the freeway)
    const minutes = (km, kind) => Math.max(2, Math.round((240 + km * 1000 / (kind.top / CFG.MPH * 0.9)) / 60));

    U.init = function (sc) {
        scene = sc;
        statusEl = document.getElementById('uber-status'); fadeEl = document.getElementById('uber-fade'); btn = document.getElementById('uber-btn');
    };
    U.riding = () => U.phase === 'ride' || U.phase === 'out';

    const say = (text, ms) => UI.toast(text, ms || 3000);
    function status(text) { if (!statusEl) return; statusEl.style.display = text ? 'block' : 'none'; if (text) statusEl.textContent = text; }
    function fade(on) { if (fadeEl) fadeEl.style.opacity = on ? 1 : 0; }
    function label() { if (btn) btn.textContent = U.phase === 'coming' ? 'CANCEL UBER' : U.riding() ? 'GET OUT HERE' : 'UBER'; }
    function setPhase(phase) { U.phase = phase; U.t = 0; label(); }

    // ---------- the car ----------
    // the sign on the roof: black, with white letters that are lit
    let signTex = null;
    function sign() {
        signTex = signTex || Tex.textCanvas(128, 48, (c, W, H) => {
            c.fillStyle = '#000000'; c.fillRect(0, 0, W, H);
            c.fillStyle = '#ffffff'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('UBER', W / 2, H / 2 + 2);
        });
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.2), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.5 })));
        const face = new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.9 });
        [1, -1].forEach(side => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.3), face); f.position.z = side * 0.102; if (side < 0) f.rotation.y = Math.PI; g.add(f); });
        return g;
    }
    // an Uber standing on the ground (the one that comes for you, and the one that drives off)
    function makeCar(kind) {
        let g;
        if (window.Models && Models.ready) g = Models.car(kind.model, kind.color, LONG, { wheels: true });
        else { g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.2, LONG), new THREE.MeshStandardMaterial({ color: kind.color })); m.position.y = 0.9; g.add(m); }
        const s = sign(); s.position.set(0, kind.roof + 0.17, -0.25); g.add(s);
        g.traverse(o => { if (o.isMesh) o.castShadow = true; });
        scene.add(g);
        return g;
    }
    // ...and the one you ride in: the Waymo's running gear under another body, driven by its driver
    function rideData(kind) {
        const base = (window.CARS && CARS.waymo) || CFG.DEFAULT_CAR;
        return Object.assign({}, base, { id: 'uber', name: kind.name, isWaymo: false, isUber: true, driver: U.driver, model: kind.model, color: kind.color, bodyColor: kind.color });
    }

    // ---------- where things are ----------
    const here = () => (Walk.active ? Walk.pos : Car.body.position);
    // the built road nearest a point (at about its height: not the freeway deck overhead)
    function roadNear(p, reach) {
        let best = null, bd = reach;
        Road.all.forEach(r => {
            if (!Object.keys(r.chunks).length) return;
            const n = Road.nearest(r, p);
            if (n.dist < bd && Math.abs(n.frame.p.y - p.y) < 6) { bd = n.dist; best = { r, n }; }
        });
        return best;
    }
    // where a point is on a road: how far along, and how far to the right of its middle
    function onRoad(road, n, p) {
        const f = n.frame, dx = p.x - f.p.x, dz = p.z - f.p.z;
        return { s: n.s + dx * f.tan.x + dz * f.tan.z, lateral: dx * f.right.x + dz * f.right.z };
    }
    const lanesOf = (road, dir) => road.lanes.filter(l => l.dir === dir);

    // Plan the Uber's way to the player along the road they are on: which lane, where it stops
    // (right behind your car, or beside you when you are on foot) and where it starts from.
    // With no road near it simply drives straight at you over the grass, as the tow truck does.
    function plan(from) {
        const p = here(), near = roadNear(p, 45);
        if (!near) { U.run = null; return; }
        const road = near.r, at = onRoad(road, near.n, p);
        let dir, stop, beside = Walk.active;                                  // (beside: it stops level with you, not behind your car)
        if (Walk.active) {
            dir = at.lateral >= 0 || !lanesOf(road, -1).length ? 1 : -1;                 // the side of the road you are standing on
            stop = at.s;
        } else {
            const yaw = Car.yaw(), f = near.n.frame;
            dir = Math.sin(yaw) * f.tan.x + Math.cos(yaw) * f.tan.z >= 0 || !lanesOf(road, -1).length ? 1 : -1;
            stop = at.s - dir * 9;
        }
        // (a road too short behind you to drive up along: it comes the other way and stops across from you)
        const room = (d, s) => (d === 1 ? s : road.length - s);
        if (room(dir, stop) < 30 && lanesOf(road, -dir).length && room(-dir, at.s) > 30) { dir = -dir; stop = at.s; beside = true; }
        stop = Math.max(0, Math.min(road.length, stop));
        const lanes = lanesOf(road, dir);
        let lane = lanes[lanes.length - 1];
        if (!Walk.active) lanes.forEach(l => { if (Math.abs(l.offset - at.lateral) < Math.abs(lane.offset - at.lateral)) lane = l; });
        const back = Math.min(from, room(dir, stop));
        U.run = { road, dir, lane, stop, beside, s: stop - dir * back };
    }
    // put a car on its road
    function place(mesh, run) {
        const f = Road.at(run.road, run.s, run.lane.offset);
        mesh.position.copy(f.p);
        mesh.rotation.set(0, Road.yawOf(f.tan.clone().multiplyScalar(run.dir)), 0);
    }

    // ---------- asking for one ----------
    // why there is no Uber right now, or null
    function refusal() {
        if (!Car.body) return 'Not yet';
        if (window.Train && Train.riding) return 'Get off the train first';
        if (window.OSM && OSM.isReal()) return 'No Uber on the real map';
        if (Car.towed || Car.frozen) return 'Not right now';
        if (Walk.active && Walk.room) return 'Step outside first';
        if (Walk.active && (Walk.cuffed || Walk.ride)) return 'Not right now';
        if (Walk.passenger) return 'Get out of your friend\'s car first';
        if (window.Police && (Police.wanted || Police.state === 'chase')) return 'No Uber will stop while the police are after you';
        return null;
    }
    // the UBER button: ask for one, call it off, or get out
    U.button = function () {
        if (U.phase === 'coming') { cancel('Uber cancelled.'); return; }
        if (U.phase === 'ride') { say('Stopping here.', 2000); if (window.SelfDrive) SelfDrive.cancel(true); U.early = true; setPhase('out'); return; }
        if (U.phase !== 'idle') return;
        const no = refusal(); if (no) { say(no); return; }
        SelfDrive.pick = pickCity; U.hideOptions();
        SelfDrive.showOverview();
        document.getElementById('map-modal').classList.add('open');
    };
    // where in a city the ride ends: a street corner in the middle of it
    function dropPoint(city) {
        const p = city.toWorld(city.streetX(Math.round(city.cols / 2)), city.streetZ(Math.round(city.rows / 2)));
        return new THREE.Vector3(p.x, Terrain.height(p.x, p.z), p.z);
    }
    function pickCity(city) {
        const p = here();
        if (Math.hypot(city.center.x - p.x, city.center.z - p.z) < city.radius + 150) { say('You are already in ' + city.name + '.'); return; }
        const el = document.getElementById('uber-options'); if (!el) return;
        const km = dropPoint(city).distanceTo(p) / 1000, coins = Game.state.coins;
        el.innerHTML = '<h3>Uber to ' + city.name + '</h3>' +
            '<div style="font-size:0.8rem;opacity:0.75">About ' + km.toFixed(1) + ' km away. You have ' + coins + ' coins. Your own car will be waiting for you there.</div>' +
            KINDS.map(k => {
                const cost = pay(km, k);
                return '<button class="ride" data-kind="' + k.id + '"' + (cost > coins ? ' disabled' : '') + '><div><b>' + k.name + '</b></div>' +
                    '<div class="what">' + k.car + ' · ' + k.top + ' mph · about ' + minutes(km, k) + ' min</div>' +
                    '<div class="cost">' + cost + ' coins' + (cost > coins ? ' (not enough)' : '') + '</div></button>';
            }).join('') +
            '<button class="toggle-btn" id="uber-back" style="margin-top:14px">&#9664; ANOTHER CITY</button>';
        el.querySelectorAll('.ride').forEach(b => { b.onclick = () => request(city, KINDS.find(k => k.id === b.dataset.kind)); });
        document.getElementById('uber-back').onclick = U.hideOptions;
        el.classList.add('open');
        document.getElementById('map-canvas').style.display = 'none';        // (the rides take the map's place: on a phone there is no room for both)
    }
    U.hideOptions = function () {
        const el = document.getElementById('uber-options'); if (el) el.classList.remove('open');
        const map = document.getElementById('map-canvas'); if (map) map.style.display = '';
    };

    function request(city, kind) {
        U.hideOptions(); SelfDrive.pick = null; UI.closeModals();
        const no = refusal(); if (no || U.phase !== 'idle') { if (no) say(no); return; }
        const cost = pay(dropPoint(city).distanceTo(here()) / 1000, kind);
        if (cost > Game.state.coins) { say('Not enough coins for that ride.'); return; }
        U.city = city; U.kind = kind; U.cost = cost; U.early = false; U.tries = 0;
        U.driver = DRIVERS[Math.floor(Math.random() * DRIVERS.length)];
        U.car = makeCar(kind);
        plan(170);
        if (U.run) place(U.car, U.run);
        else {                                                           // no road near: it comes over the grass from behind you
            const p = here(), yaw = Walk.active ? Walk.yaw : Car.yaw();
            const x = p.x - Math.sin(yaw) * 110, z = p.z - Math.cos(yaw) * 110;
            U.car.position.set(x, Terrain.height(x, z), z); U.car.rotation.y = yaw;
        }
        setPhase('coming');
        say(U.driver + ' is coming in a ' + kind.car + '. ' + (Walk.active ? 'Wait by the road.' : 'Stop and wait.'), 3500);
    }
    function cancel(text) {
        if (U.car) { scene.remove(U.car); U.car = null; }
        status(''); fade(false); setPhase('idle');
        if (text) say(text);
    }

    // ---------- the ride ----------
    // Self-drive picks, at each corner, the street that ends nearest the goal. Inside a city
    // that takes it to the edge facing the other city and no further: the way out is the
    // frontage road and one of its two on-ramps (one for each way along the freeway). So a ride
    // that starts in a city's streets goes first to a corner on the frontage road, and from
    // there to where it is going. Which corner: the on-ramp wanted is the one that ends nearer
    // the goal, and the Uber joins the frontage road at the side street that leaves it at least
    // 150 m of straight road before that ramp (joining 89 m short of it, out of a corner, it
    // missed the ramp and drove along the outside of its wall).
    // Not for Sausalito from San Francisco (through the streets and over the Golden Gate), and
    // not between the western freeways and the rest (country roads from the far edge of town).
    function wayOut() {
        const p = Car.body.position, near = roadNear(p, 30);
        if (!near || near.r.type === 'ramp' || near.r.type === 'freeway') return null;
        const city = World.cities.find(c => c.loaded && c.collector && c.roads.indexOf(near.r) !== -1);
        if (!city || city === U.city || city.satellite === U.city || near.r === city.collector) return null;
        if (city.fw !== U.city.fw && (city.beside || U.city.beside)) return null;
        const road = city.collector, goal = dropPoint(U.city), built = (r) => Object.keys(r.chunks).length > 0;
        const along = (q) => onRoad(road, Road.nearest(road, q), q).s;       // how far along the frontage road a point is
        // the side streets that reach the frontage road (every second row of the grid: world.js)
        const corners = [];
        for (let i = 0; i <= city.rows; i += 2) corners.push(along(city.toWorld(city.W / 2 + 34, city.streetZ(i))));
        let ramp = null, bd = Infinity;
        city.roads.forEach(r => {
            if (!r.isOnramp || !built(r) || Road.nearest(road, Road.at(r, 0, 0).p).dist > 25) return;
            const d = Road.at(r, r.length, 0).p.distanceTo(goal);
            if (d < bd) { bd = d; ramp = r; }
        });
        if (!ramp) return Road.at(road, corners[Math.floor(corners.length / 2)], 0).p.clone();
        const start = along(Road.at(ramp, 0, 0).p), way = along(Road.at(ramp, 80, 0).p) > start ? 1 : -1;
        let best = null;
        corners.forEach(c => {
            const run = (start - c) * way;                                   // the straight road it leaves before the ramp
            if (!best || (run >= 150 ? (best.run < 150 || run < best.run) : run > best.run)) best = { c, run };
        });
        return Road.at(road, best.c, 0).p.clone();
    }
    function go() {
        const kind = U.kind, opts = { ride: true, quiet: true, top: kind.top, label: U.city.name };
        U.done = false; U.hop = false; U.best = Infinity; U.since = U.t; U.anchor = null;       // (a new goal: the watch for a lost driver starts again)
        if (U.via) SelfDrive.goTo(U.via, Object.assign(opts, { onArrive: () => { U.via = null; U.hop = true; } }));
        else SelfDrive.goTo(dropPoint(U.city), Object.assign(opts, { onArrive: () => { U.done = true; } }));
    }
    // The driver is lost or stuck for good: the ride skips ahead (a fade) to the freeway a mile
    // before the city's exit, where fast travel would put you, and carries on from there.
    function shortcut() {
        U.cut = true; U.via = null; U.tries = 0;
        if (SelfDrive.active) SelfDrive.cancel(true);
        World.travelTo(U.city);
        go();
    }
    // you get in: the Uber becomes the car, and your own is gone until you get out
    function board() {
        const at = U.car.position, yaw = U.car.rotation.y;
        if (Walk.active) Walk.getIn();
        if (SelfDrive.active) SelfDrive.cancel(true);
        scene.remove(U.car); U.car = null;
        Traffic.clearNear(at, 16);                                           // (room to pull out: the cars that queued up behind you)
        Car.spawn(rideData(U.kind), new THREE.Vector3(at.x, at.y + 1.0, at.z), yaw);
        const t = Car.tuning, ground = t.points[0][1] - t.rest - t.radius;     // the road, as the car's body counts height
        const s = sign(); s.position.set(0, ground + U.kind.roof + 0.17, -0.25); Car.group.add(s);
        Car.handsOff = true; Car.cruise = null;
        Game.addCoins(-U.cost);
        U.via = wayOut(); U.cut = false; U.skip = 0;
        go();
        say(U.driver + ': "Hi! ' + U.city.name + ', right? Off we go."', 3500);
    }
    // you get out: your own car stands where the Uber stopped, and the Uber pulls away
    function alight() {
        const p = Car.body.position, yaw = Car.yaw(), t = Car.tuning;
        const ground = p.y + t.points[0][1] - t.rest - t.radius;
        if (SelfDrive.active) SelfDrive.cancel(true);
        Car.handsOff = false; Car.autoBrake = false; Car.cruise = null;
        const spot = new THREE.Vector3(p.x, p.y + 0.3, p.z);
        Car.spawn(Game.carData(), spot, yaw);
        U.car = makeCar(U.kind);
        const near = roadNear(spot, 30);
        if (near) {
            const at = onRoad(near.r, near.n, spot), f = near.n.frame;
            const dir = Math.sin(yaw) * f.tan.x + Math.cos(yaw) * f.tan.z >= 0 || !lanesOf(near.r, -1).length ? 1 : -1;
            const lanes = lanesOf(near.r, dir); let lane = lanes[lanes.length - 1];
            lanes.forEach(l => { if (Math.abs(l.offset - at.lateral) < Math.abs(lane.offset - at.lateral)) lane = l; });
            U.run = { road: near.r, dir, lane, s: Math.max(0, Math.min(near.r.length, at.s + dir * 9)) };
            place(U.car, U.run);
        } else {
            U.run = null;
            U.car.position.set(p.x + Math.sin(yaw) * 9, ground, p.z + Math.cos(yaw) * 9); U.car.rotation.y = yaw;
        }
        U.speed = 0;
    }

    U.update = function (dt) {
        if (U.phase === 'idle' || !Car.body) return;
        U.t += dt;
        const p = here();
        if (U.phase === 'coming') {
            const no = refusal(); if (no) { cancel('Uber cancelled.'); return; }
            const m = U.car;
            if (m.position.distanceTo(p) > 500) { cancel('You went too far from your Uber. It was cancelled.'); return; }
            let left;
            if (U.run) {
                // you may have rolled on, or turned off this road: it follows
                const run = U.run, n = Road.nearest(run.road, p);
                if (n.dist > run.road.width + 8 || Math.abs(n.frame.p.y - p.y) > 6) {
                    if (U.t - (U.looked || 0) > 0.5) { U.looked = U.t; plan(Math.min(120, m.position.distanceTo(p))); if (!U.run) return; }
                } else {
                    const at = onRoad(run.road, n, p);
                    run.stop = Math.max(0, Math.min(run.road.length, run.beside ? at.s : at.s - run.dir * 9));
                }
                left = (U.run.stop - U.run.s) * U.run.dir;
                if (left < -3) { plan(Math.min(120, m.position.distanceTo(p))); return; }   // you are behind it now: come round again
                U.run.s += U.run.dir * Math.max(0, Math.min(left, Math.min(15, 1.5 + left * 0.7) * dt));
                place(m, U.run);
            } else {
                const dx = p.x - m.position.x, dz = p.z - m.position.z, d = Math.hypot(dx, dz);
                left = d - 8;
                if (left > 0.5) {
                    const step = Math.min(left, 14 * dt);
                    m.position.x += dx / d * step; m.position.z += dz / d * step;
                    m.position.y = Math.max(Terrain.height(m.position.x, m.position.z), p.y - (Walk.active ? 0.1 : 0.9));
                    m.rotation.y = Math.atan2(dx, dz);
                }
                if (U.t - (U.looked || 0) > 1) { U.looked = U.t; plan(Math.min(120, d)); }   // (a road to come along, now that you have moved?)
            }
            if (left > 0.6) { status('Your Uber: ' + U.driver + ', ' + U.kind.car + ' · ' + Math.max(1, Math.round(left / 12)) + ' s away'); return; }
            if (!Walk.active && Car.mph > 4) { status('Your Uber is here. Stop so you can get in.'); return; }
            status('Your Uber is here.');
            fade(true); setPhase('board');
        } else if (U.phase === 'board') {
            if (!Walk.active) { Car.cruise = null; Car.autoBrake = true; }
            if (U.t > 0.45) { board(); fade(false); setPhase('ride'); }
        } else if (U.phase === 'ride') {
            if (!Car.data || !Car.data.isUber) { if (SelfDrive.opts && SelfDrive.opts.ride) SelfDrive.cancel(true); Car.handsOff = false; status(''); setPhase('idle'); return; }   // (another car was picked in the garage: the ride is over)
            status(U.kind.name + ' to ' + U.city.name + ' · ' + (Car.body.position.distanceTo(dropPoint(U.city)) / 1000).toFixed(1) + ' km to go');
            if (Car.mph > 20) U.tries = 0;
            if (U.done) { say('You have arrived in ' + U.city.name + '.', 3000); setPhase('out'); return; }
            if (U.skip) {                                                    // (mid-shortcut: the screen is dark)
                if (U.t - U.skip > 0.45) { U.skip = 0; shortcut(); fade(false); }
                return;
            }
            if (U.hop) { go(); return; }                                     // on the frontage road: now for the city itself
            // Lost (three minutes without getting 900 m from where it was: going round in circles;
            // or five minutes without getting any nearer), or stuck three times: take the
            // shortcut, once. Stuck again after that and the driver lets you out, for nothing.
            // (Getting nearer alone is no test: the way to a bridge or a U-turn loop leads away first.)
            const spot = Car.body.position, left = spot.distanceTo(U.via || dropPoint(U.city));
            if (left < U.best - 150) { U.best = left; U.since = U.t; }
            if (!U.anchor || spot.distanceTo(U.anchor) > 900) { U.anchor = new THREE.Vector3(spot.x, spot.y, spot.z); U.anchored = U.t; }
            const lost = U.t - U.anchored > 180 || U.t - U.since > 300;
            if (!SelfDrive.active || lost) {
                if (!lost) U.tries++;
                if (lost || U.tries > 3) {
                    if (U.cut) { Game.addCoins(U.cost); say(U.driver + ': "Sorry, I can\'t get any further. This one is free."', 4000); U.early = true; setPhase('out'); return; }
                    say(U.driver + ': "I know a shortcut."', 2500); fade(true); U.skip = U.t; return;
                }
                if (U.tries > 1) Car.reset(true);
                go();
            }
        } else if (U.phase === 'out') {
            Car.cruise = null; Car.autoBrake = true;
            if (!U.fading && (Car.mph < 4 || U.t > 4)) { U.fading = U.t; fade(true); }
            if (U.fading && U.t - U.fading > 0.45) {
                U.fading = 0;
                alight(); fade(false); status('');
                if (!U.early) say('Here you are: ' + U.city.name + '. Your car is ready.', 3500);
                setPhase('leaving');
            }
        } else if (U.phase === 'leaving') {
            U.speed = Math.min(13, U.speed + 5 * dt);
            const m = U.car;
            if (U.run) {
                U.run.s += U.run.dir * U.speed * dt; place(m, U.run);
                if (U.run.s <= 0 || U.run.s >= U.run.road.length) U.t = 99;      // (the end of the road: it is gone)
            } else { m.position.x += Math.sin(m.rotation.y) * U.speed * dt; m.position.z += Math.cos(m.rotation.y) * U.speed * dt; }
            if (U.t > 6) { scene.remove(m); U.car = null; setPhase('idle'); }
        }
    };

    return U;
})();
