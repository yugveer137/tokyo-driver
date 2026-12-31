// tokyo-driver1 v2 — the firefighter's work (job.js kind 'fire'). The owner asked to really work
// as a firefighter (Dec 31 2026). At the desk of your fire station you ANSWER THE ALARM: your car
// becomes a fire engine, a building somewhere in the town is on fire (flames at its door, smoke
// seen from far off), and the sat-nav leads there. Stop the engine by the fire and SPRAY WATER
// until it is out. Then the next alarm can be answered at the station, or the engine given back.
// Nothing of it is saved, and each screen has its own fire.
(function () {
    const F = window.FireJob = {};
    const NEAR = 28;                   // how close to the fire the engine has to stop, in metres
    const SPRAYS = 6;                  // sprays of water it takes
    const SPRAY_TIME = 1.6;            // seconds a spray lasts
    const PAY = 60;                    // coins for a fire put out
    const WHAT = ['The bakery', 'A toy shop', 'A book shop', 'The pizza place', 'A flat over a shop', 'A shoe shop', 'The flower shop'];

    let job = null;                    // { place, what, fire 1..0, sprays, spraying, things, flames, smoke, jet }
    let data = null, big = null, frame = 0, clock = 0;

    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const inEngine = () => !!(Car.data && Car.data.isFireTruck) && !(window.Walk && Walk.active);
    F.onDuty = () => !!(window.Car && Car.data && Car.data.isFireTruck);
    F.active = () => !!job;
    F.state = () => job && { fire: job.fire, sprays: job.sprays, at: job.place.p, what: job.what };

    // ---------- the fire engine: the kit's fire truck on the Starter's running gear ----------
    function carData() {
        if (data) return data;
        const base = (window.CARS && CARS.starter) || CFG.DEFAULT_CAR;
        data = Object.assign({}, base, {
            id: base.id || 'starter', name: 'Fire engine', model: 'firetruck', keepColors: true, isFireTruck: true,
            color: 0xc8201c, bodyColor: 0xc8201c, maxSpeed: 130, acceleration: 30, isDrift: false, price: 0,
            bodyLength: 5.6, wheelAt: [0.85, 1.75], seatUp: 0.5
        });
        return data;
    }
    function swap(d) {
        const p = Car.body.position, yaw = Car.yaw();
        if (window.SelfDrive && SelfDrive.active) SelfDrive.cancel(true);
        Car.spawn(d, new THREE.Vector3(p.x, p.y + 0.5, p.z), yaw);
    }
    function busy() {
        if (!Car.body) return 'Not yet';
        if (window.Uber && Uber.phase !== 'idle') return 'Finish with your Uber first';
        if (window.Train && Train.riding) return 'Get off the train first';
        if (Car.towed || Car.frozen) return 'Not right now';
        if (window.Airport && Airport.noCar && Airport.noCar()) return 'Your car is not here';
        return null;
    }
    F.giveBack = function () {
        if (!F.onDuty()) return;
        const no = busy(); if (no) { UI.toast(no); return; }
        stop();
        swap(Game.carData());
        UI.toast('The fire engine is back in the station. You have your own car again.', 4000);
    };

    // ---------- the fire ----------
    // flames: cones that flicker, at the door and up the wall; smoke: grey balls that rise
    function buildFire(place) {
        const g = new THREE.Group();
        g.position.copy(place.p); g.rotation.y = place.yaw || 0;
        const flames = [], smoke = [];
        const cone = new THREE.ConeGeometry(1.2, 3.4, 7);
        [[0, 0, 0.9, 1.9], [-2.6, 0, 0.8, 1.5], [2.7, 0, 0.8, 1.6], [-4.6, 0, 0.7, 1.1], [4.8, 0, 0.7, 1.2], [-1.2, 3.4, 0.5, 1.4], [1.6, 3.8, 0.5, 1.5], [-3.6, 3.6, 0.5, 1.1], [3.8, 3.2, 0.5, 1.0], [0.2, 7.0, 0.5, 1.7], [-2.8, 6.6, 0.5, 1.2], [2.9, 6.8, 0.5, 1.3]].forEach((q, i) => {
            const m = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffd040 : i % 3 === 1 ? 0xff7a10 : 0xff3a08, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }));
            m.position.set(q[0], q[1] + 1.7 * q[3], q[2]); m.userData.size = q[3]; m.userData.y = q[1];
            g.add(m); flames.push(m);
        });
        const ball = new THREE.SphereGeometry(2.4, 8, 6);
        for (let i = 0; i < 12; i++) {
            const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: 0x26262a, transparent: true, opacity: 0.5, depthWrite: false }));
            m.userData.t = i / 12; g.add(m); smoke.push(m);
        }
        const glow = new THREE.PointLight(0xff7a20, 2.5, 40); glow.position.set(0, 3, 3); g.add(glow);
        game.scene.add(g);
        return { g, flames, smoke, glow };
    }
    // the water: a row of drops along an arc from the engine's roof to the fire
    function buildJet() {
        const g = new THREE.Group();
        const drop = new THREE.SphereGeometry(0.22, 6, 5), mat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85 });
        for (let i = 0; i < 18; i++) g.add(new THREE.Mesh(drop, mat));
        g.visible = false; game.scene.add(g);
        return g;
    }
    function moveFire(dt) {
        clock += dt;
        const f = job.fire, s = job.show;
        s.flames.forEach((m, i) => {
            const k = Math.max(0, f) * m.userData.size * (0.85 + 0.25 * Math.sin(clock * (9 + i) + i * 2));
            m.visible = k > 0.05; m.scale.set(k, k * (1 + 0.2 * Math.sin(clock * 13 + i)), k);
            m.position.y = m.userData.y + 1.7 * k;
        });
        s.smoke.forEach(m => {
            m.userData.t = (m.userData.t + dt * 0.11) % 1;
            const t = m.userData.t, k = 0.6 + t * 1.8;
            m.position.set(Math.sin(t * 9 + clock * 0.3) * 1.5 + t * 4, 4 + t * 34, 0.5);
            m.scale.setScalar(k);
            // (once the fire is out the smoke turns to white steam and thins away)
            m.material.color.setHex(f > 0 ? 0x26262a : 0xd8dce2);
            m.material.opacity = (f > 0 ? 0.4 + 0.45 * f : 0.4 * Math.max(0, job.after / 6)) * (1 - t * 0.85);
        });
        s.glow.intensity = 2.5 * Math.max(0, f);
        // the water, while spraying: from over the engine in an arc onto the flames
        const jet = job.jet; jet.visible = job.spraying > 0;
        if (jet.visible) {
            const a = Car.body.position, b = job.place.p, n = jet.children.length;
            jet.children.forEach((d, i) => {
                const t = ((i / n) + clock * 1.4) % 1;
                d.position.set(a.x + (b.x - a.x) * t, a.y + 1.8 + (b.y + 2.5 - a.y - 1.8) * t + Math.sin(t * Math.PI) * 4, a.z + (b.z - a.z) * t);
            });
        }
    }
    function clearFire() {
        if (!job) return;
        [job.show.g, job.jet].forEach(g => {
            game.scene.remove(g);
            g.traverse(o => { if (o.isMesh) o.material.dispose(); });
        });
        job.show.flames[0].geometry.dispose(); job.show.smoke[0].geometry.dispose(); job.jet.children[0].geometry.dispose();
    }
    function stop(why) {
        if (!job) return;
        clearFire();
        if (SelfDrive.pin) SelfDrive.clearPin();
        job = null;
        if (why) UI.toast(why, 4000);
    }

    // ---------- the alarm (the desk in your fire station: places.js) ----------
    // the building that burns: a door of this town a little drive away from the station
    function choose(station) {
        const far = station.city.places.filter(pl => pl !== station && flat(pl.p, station.p) > 110);
        const list = far.length ? far : station.city.places.filter(pl => pl !== station);
        return list.length ? list[Math.floor(Math.random() * list.length)] : null;
    }
    F.alarm = function (station) {
        if (job) return 'There is a fire already: ' + job.what + ' is burning. Follow the pink line.';
        const no = busy(); if (no) return no;
        const place = station && station.city && choose(station);
        if (!place) return 'No alarm right now.';
        if (window.Places && Places.inside) Places.leave();
        if (!F.onDuty()) swap(carData());
        if (window.Walk && Walk.active) Walk.getIn();                       // (down the pole and straight into the seat)
        job = { place: { p: place.p.clone(), yaw: place.yaw }, what: WHAT[Math.floor(Math.random() * WHAT.length)], fire: 1, sprays: 0, spraying: 0, after: 0 };
        job.show = buildFire(job.place); job.jet = buildJet();
        SelfDrive.setPin(job.place.p, 'the fire', true);
        return 'ALARM! ' + job.what + ' is on fire. You are in the fire engine: follow the pink line to the smoke.';
    };

    // ---------- the big button ----------
    function prompt() {
        if (!job || job.out || job.spraying > 0 || !inEngine()) return null;
        if (flat(Car.body.position, job.place.p) > NEAR || Math.abs(Car.mph) > 2) return null;
        return job.sprays ? 'SPRAY MORE WATER (' + job.sprays + ' OF ' + SPRAYS + ')' : 'SPRAY WATER ON THE FIRE';
    }
    F.press = function () {
        if (!prompt()) return;
        job.spraying = SPRAY_TIME; job.sprays++;
    };

    F.update = function (dt) {
        if (!big) {
            big = document.createElement('button');
            big.style.cssText = 'position:fixed;left:50%;bottom:17%;transform:translateX(-50%);display:none;z-index:25;background:linear-gradient(135deg,#ff5a10,#ffb020);color:#1a0600;border:0;border-radius:14px;padding:12px 26px;font-size:1.05rem;font-weight:900;letter-spacing:0.06em;cursor:pointer;box-shadow:0 6px 22px #0008';
            big.onclick = () => F.press();
            document.body.appendChild(big);
        }
        if (job) {
            // another car was taken from the garage: the call is off
            if (!F.onDuty()) { stop('You left the fire engine: the alarm is off.'); }
            else {
                if (job.spraying > 0) {
                    job.spraying -= dt;
                    job.fire = Math.max(0.04, job.fire - dt / (SPRAY_TIME * SPRAYS));   // (never quite out until the last spray is done)
                    if (job.spraying <= 0 && job.sprays >= SPRAYS) {
                        job.fire = 0; job.after = 6; job.out = true;
                        if (window.Job) Job.paid('fire', PAY); else Game.addCoins(PAY);
                        if (SelfDrive.pin) SelfDrive.clearPin();
                        UI.toast('The fire is out! ' + job.what + ' is saved: +' + PAY + ' coins. Drive back to your fire station for the next alarm.', 6000);
                    }
                }
                if (job.out) { job.after -= dt; if (job.after <= 0) { stop(); } }
                if (job) moveFire(dt);
            }
        }
        if (frame++ % 6) return;
        const text = prompt();
        big.style.display = text ? 'block' : 'none';
        if (text) big.textContent = text;
    };
})();
