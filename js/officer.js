// tokyo-driver1 v2 — the police officer's job (the owner asked, Dec 2026: a police job as one of
// your two jobs, "you have to go to the police station and get a car and you can catch anybody
// you want").
//
// Type a police job in the JOB panel (job.js, kind 'police'): no building and no rent. Walk up to
// the door of any city's or town's police station and the big button reads GET A POLICE CAR: the
// car you came in becomes a police car (the kit's police model on a fast car's running gear, two
// lights on the roof); if you left it more than 25 m away it stands in front of the station instead. GIVE BACK THE POLICE CAR at a station door gives you your own car again;
// so does picking a car in the garage. Nothing of it is saved: a new game starts in your own car.
//
// While the police car is yours the blue CATCH side button is there. It takes the nearest traffic
// car within 60 m or the nearest person walking within 30 m: they stop (`hold` in traffic.js,
// `Peds.hold`), a red arrow hangs over them and your lights flash. Stop beside them (in the car
// or on foot) and stay 4 s while you write the ticket: that pays PAY_CAR or PAY_PED coins. Drive
// 200 m away, or take longer than a minute and a half, and they are let go. One at a time.
// Another player's car in a room can be caught too (the owner asked the same day): CATCH sends
// them a note ({ t: 'pull' }, "OFFICER ... is pulling you over"), and it is up to them to stop.
// Once their car stands still beside yours for 4 s a second note ({ t: 'ticket' }) has their own
// game take a fine of up to FINE coins and send it to you. They can also just drive away.
// The patrol car never chases a police car for speeding (police.js).
window.Officer = (function () {
    const O = {};
    const REACH_CAR = 60, REACH_PED = 30, NEAR_CAR = 15, NEAR_PED = 8, WRITE = 4, GIVE_UP = 90;
    const PAY_CAR = 30, PAY_PED = 20, FINE = 150;                           // (FINE: what a caught player pays, to you)
    const WHY_CAR = ['speeding', 'a broken tail light', 'not signalling', 'driving too close', 'running a red light'];
    const WHY_PED = ['crossing on red', 'dropping litter', 'being too loud', 'walking in the road'];
    let job = null, lights = null, flash = 0, frame = 0, data = null;

    const me = () => (window.Walk && Walk.active ? Walk.pos : Car.body.position);
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const hired = () => !!(window.Job && Job.find('police'));
    O.onDuty = () => !!(window.Car && Car.data && Car.data.isPoliceCar);

    // ---------- the car ----------
    function carData() {
        if (data) return data;
        const base = (window.CARS && (CARS.sport || CARS.starter)) || CFG.DEFAULT_CAR;
        data = Object.assign({}, base, {
            id: base.id || (CARS.sport ? 'sport' : 'starter'), name: 'Police car', model: 'police', keepColors: true, isPoliceCar: true,
            color: 0xffffff, bodyColor: 0xffffff, maxSpeed: 170, isDrift: false, price: 0
        });
        return data;
    }
    function busy() {
        if (!Car.body) return 'Not yet';
        if (window.Uber && Uber.phase !== 'idle') return 'Finish with your Uber first';
        if (window.Train && Train.riding) return 'Get off the train first';
        if (Car.towed || Car.frozen) return 'Not right now';
        if (window.Airport && Airport.noCar && Airport.noCar()) return 'Your car is not here';
        return null;
    }
    function swap(d) {
        const p = Car.body.position, yaw = Car.yaw();
        if (window.SelfDrive && SelfDrive.active) SelfDrive.cancel(true);
        Car.spawn(d, new THREE.Vector3(p.x, p.y + 0.5, p.z), yaw);
    }
    // the two lights on the roof (the model's own are painted on and never flash)
    function roofLights() {
        lights = [[-0.42, 0xff2020], [0.42, 0x2040ff]].map(([x, c]) => {
            const l = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.36), new THREE.MeshBasicMaterial({ color: c }));
            l.position.set(x, O.ROOF, -0.2); Car.group.add(l); return l;
        });
        lights.group = Car.group;
    }
    O.ROOF = 1.13;                                                        // (how high the roof is over the middle of the chassis)
    O.getCar = function () {
        const no = busy(); if (no) { UI.toast(no); return; }
        // parked far off? then the police car waits on the grass in front of the station, beside the road
        const s = stationNear(me());
        if (s && flat(Car.body.position, s.center) > 25) {
            const o = new THREE.Object3D(); o.position.copy(s.center); o.rotation.y = s.yaw; o.updateMatrixWorld(true);
            const at = o.localToWorld(new THREE.Vector3(9.6, 0, 2)); at.y = Terrain.height(at.x, at.z) + 0.8;
            if (window.SelfDrive && SelfDrive.active) SelfDrive.cancel(true);
            Car.spawn(carData(), at, s.yaw);
        } else swap(carData());
        UI.toast('Here is your POLICE CAR. Get in (V), drive up to any car or anybody walking and press CATCH.', 6000);
    };
    O.giveBack = function () {
        const no = busy(); if (no) { UI.toast(no); return; }
        letGo('');
        swap(Game.carData());
        UI.toast('The police car is back at the station. You have your own car again.', 4000);
    };

    // ---------- at a station's door, on foot (places.js asks) ----------
    function stationNear(p) {
        for (const c of World.cities) {
            const s = c.loaded && c.policeStation;
            if (s && flat(p, s.door) < 4.5 && Math.abs(p.y - s.door.y) < 3) return s;
        }
        return null;
    }
    O.prompt = function (p) {
        if (!hired() || (window.Robbery && Robbery.on) || !stationNear(p)) return null;
        return O.onDuty() ? { label: 'GIVE BACK THE POLICE CAR', run: O.giveBack } : { label: 'GET A POLICE CAR', run: O.getCar };
    };
    // the nearest station to here, for the JOB panel's SHOW ME THE WAY
    O.nearestStation = function () {
        const p = me(); let best = null, bd = Infinity;
        World.cities.forEach(c => {
            if (c.satellite) return;
            const d = flat(p, c.center); if (d < bd) { bd = d; best = c; }
        });
        return best && { city: best, at: World.policeStationAt(best).door };
    };

    // ---------- catching ----------
    function arrow() {
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 8), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
        m.rotation.x = Math.PI; game.scene.add(m); return m;
    }
    function nearest() {
        const p = me(); let best = null, bd = Infinity;
        const pl = window.Multiplayer && Multiplayer.carNear ? Multiplayer.carNear(p, REACH_CAR) : null;   // another player's car
        if (pl) { bd = flat(pl.mesh.position, p); best = { kind: 'player', target: pl }; }
        Traffic.cars.forEach(c => { if (c.fixed || c.foreign || c.hold) return; const d = flat(c.mesh.position, p); if (d < REACH_CAR && d < bd) { bd = d; best = { kind: 'car', target: c }; } });
        Peds.walkers.forEach(w => { if (w.idle || w.held || !w.mesh.visible) return; const d = flat(w.mesh.position, p); if (d < REACH_PED && d < bd) { bd = d; best = { kind: 'ped', target: w }; } });
        return best;
    }
    O.catch = function () {
        if (!O.onDuty()) { UI.toast('You need a police car: get one at a police station.', 3500); return; }
        if (job) { UI.toast('You are already catching somebody: stop beside the red arrow.', 3000); return; }
        const n = nearest();
        if (!n) { UI.toast('Nobody near enough. Get within ' + REACH_CAR + ' m of a car or ' + REACH_PED + ' m of a person.', 3500); return; }
        if (n.kind === 'player') {
            // another player: they are told to stop, and it is up to them whether they do
            Multiplayer.officer(n.target.id, 'pull');
            job = { kind: 'player', target: n.target, mark: arrow(), t: 0, write: 0, why: 'speeding', was: n.target.mesh.position.clone(), moving: 9 };
            UI.toast('Lights on! ' + n.target.label + ' has been told to pull over. Stop beside them when they stop.', 4500);
            return;
        }
        if (n.kind === 'car') n.target.hold = true; else Peds.hold(n.target);
        const why = n.kind === 'car' ? WHY_CAR : WHY_PED;
        job = { kind: n.kind, target: n.target, mark: arrow(), t: 0, write: 0, why: why[Math.floor(Math.random() * why.length)] };
        UI.toast(n.kind === 'car' ? 'Lights on! The car under the red arrow is pulling over. Stop beside it.' : 'Lights on! The person under the red arrow has stopped. Stop beside them.', 4500);
    };
    function letGo(words) {
        if (!job) return;
        if (job.kind === 'car') job.target.hold = false; else if (job.kind === 'ped') Peds.release(job.target);
        game.scene.remove(job.mark); job.mark.geometry.dispose(); job.mark.material.dispose();
        job = null;
        if (words) UI.toast(words, 4000);
    }
    const gone = () => job.kind === 'player' ? !Multiplayer.car(job.target.id) : job.kind === 'car' ? Traffic.cars.indexOf(job.target) < 0 : Peds.walkers.indexOf(job.target) < 0;

    O.update = function (dt) {
        if (!Game.started || !Car.body) return;
        const duty = O.onDuty();
        if (frame++ % 10 === 0) { const b = document.getElementById('catch-btn'); if (b) b.style.display = duty ? '' : 'none'; }
        if (!duty) { if (job) letGo(''); lights = null; return; }
        if (!lights || lights.group !== Car.group) roofLights();
        // the roof lights: flashing while you are catching somebody, steady otherwise
        flash += dt; const ph = Math.floor(flash * 6) % 2;
        lights.forEach((l, i) => l.material.color.setHex(job ? (ph === i ? (i ? 0x4060ff : 0xff3030) : 0x101018) : (i ? 0x2040ff : 0xff2020)));
        if (!job) return;

        const t = job.target, tp = t.mesh.position, d = flat(tp, me());
        if (gone()) { letGo('They got away.'); return; }
        job.t += dt;
        if (d > 200 || job.t > GIVE_UP) { letGo('You let them go.'); return; }
        job.mark.position.set(tp.x, tp.y + (job.kind === 'ped' ? 2.7 : 3.4) + Math.sin(performance.now() / 250) * 0.15, tp.z);
        // beside them and standing still: the ticket is written
        const still = (window.Walk && Walk.active) || Math.abs(Car.mph) < 3;
        if (job.kind === 'player') {                                      // (how fast their car really moves on this screen)
            job.moving += (flat(tp, job.was) / Math.max(dt, 0.001) - job.moving) * Math.min(1, dt * 3); job.was.copy(tp);
        }
        const stopped = job.kind === 'ped' || (job.kind === 'player' ? job.moving < 1.5 : t.speed < 0.3);
        if (still && stopped && d < (job.kind === 'ped' ? NEAR_PED : NEAR_CAR)) {
            if (!job.write) UI.toast(job.kind !== 'ped' ? 'Writing the driver a ticket for ' + job.why + '... stay here.' : 'Talking to them about ' + job.why + '... stay here.', 3500);
            job.write += dt;
            if (job.write >= WRITE) {
                const pay = job.kind === 'car' ? PAY_CAR : PAY_PED, kind = job.kind;
                if (kind === 'player') {
                    // their own game takes the fine and sends it to you (as CALL POLICE does)
                    const name = t.label; Multiplayer.officer(t.id, 'ticket'); letGo('');
                    if (window.Job && Job.paid) Job.paid('police', 0);
                    UI.toast('Ticket given to ' + name + '! Their fine is coming to you.', 4500);
                    return;
                }
                letGo('');
                if (window.Job && Job.paid) Job.paid('police', pay); else Game.addCoins(pay);
                UI.toast((kind === 'car' ? 'Ticket given! ' : 'Warning given! ') + '+' + pay + ' coins. They can go.', 4000);
            }
        } else if (job.write) { job.write = 0; UI.toast('Stay beside them until the ticket is written.', 2500); }
    };

    // ---------- being caught by a player who is a police officer (a note from multiplayer.js) ----------
    let pulledBy = null, pulledAt = 0, finedAt = 0;
    O.heard = function (what, who, from) {
        const now = performance.now();
        if (what === 'pull') {
            pulledBy = from; pulledAt = now;
            UI.toast('OFFICER ' + String(who).toUpperCase() + ' is pulling you over! Stop your car and wait for the ticket.', 6000);
        } else if (pulledBy === from && now - pulledAt < (GIVE_UP + 10) * 1000 && now - finedAt > 30000) {
            // (a ticket only from the officer who pulled you over, and not twice in half a minute)
            pulledBy = null; finedAt = now;
            const fine = Math.min(FINE, Math.max(0, Math.floor(Game.state.coins)));
            if (fine > 0) { Game.addCoins(-fine); Multiplayer.payCaller(from, fine); }
            UI.toast('Officer ' + who + ' gave you a ticket: ' + fine + ' coins.', 5000);
        }
    };

    O.state = () => ({ duty: O.onDuty(), job: job && { kind: job.kind, t: job.t, write: job.write } });   // (for tests)
    return O;
})();
