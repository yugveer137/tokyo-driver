// tokyo-driver1 v2 — the delivery job you do with the rented truck (the T-520, rental.js).
// You drive to the package depot, open the back door, load three packages, and take them one by
// one to a school, somebody's lab and an office. Every drop pays, and the last one pays a bonus.
// Everything is done from the driver's seat with one big button, while the truck stands still.
(function () {
    const J = window.TruckJob = {};
    const LOAD = 3;                    // packages a run
    const PAY = 20, BONUS = 30;        // coins a package, and for finishing the run
    const NEAR = 24;                   // how close to a door the truck has to stop, in metres
    const SCHOOLS = ['Lincoln School', 'Bayview School', 'Redwood School', 'Sunny Hill School'];
    const LABS = ["Dr. Kim's Lab", "Dr. Patel's Lab", "Dr. Rivera's Lab", "Professor Lee's Lab"];
    const OFFICES = ['City Office', 'Harbor Building', 'Post Office', 'Fire Station'];

    let job = null;                    // { phase, depot, stops, at, loaded, open, wait, things }
    let big = null, side = null, frame = 0;
    let door = null, cargo = [];       // the open back of the truck and the packages seen in it

    const pick = list => list[Math.floor(Math.random() * list.length)];
    const inTruck = () => !!(Car.data && Car.data.rental === 'truck') && !(window.Walk && Walk.active);

    // ---------- what stands in the world: a board on a post, a beam of light, packages ----------
    function board(text, colour) {
        const tex = Tex.textCanvas(512, 128, (ctx, W, H) => {
            ctx.fillStyle = colour; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, W - 12, H - 12);
            ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            let size = 64; ctx.font = '900 ' + size + 'px Arial';
            while (ctx.measureText(text).width > W - 40 && size > 20) { size -= 4; ctx.font = '900 ' + size + 'px Arial'; }
            ctx.fillText(text, W / 2, H / 2 + 4);
        });
        const g = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ map: tex });
        [0, Math.PI].forEach(turn => {
            const face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), mat);
            face.position.y = 3.1; face.rotation.y = turn; g.add(face);
        });
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 0.12), new THREE.MeshStandardMaterial({ color: 0x8a8f98 }));
        post.position.y = 1.4; g.add(post);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 40, 10, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xffd21e, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.y = 24; g.add(beam);
        return g;
    }
    const boxMat = () => new THREE.MeshStandardMaterial({ color: 0xb07a3c, roughness: 0.9 });
    function parcel(size) {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.8, size), boxMat()); b.position.y = size * 0.4; b.castShadow = true; g.add(b);
        const tape = new THREE.Mesh(new THREE.BoxGeometry(size * 0.16, size * 0.82, size * 1.02), new THREE.MeshStandardMaterial({ color: 0xe8d9a8 }));
        tape.position.y = size * 0.4; g.add(tape);
        return g;
    }
    // a board (and what lies by it) at a door; kept in job.things so the whole lot can be taken away
    function mark(place, text, colour) {
        const g = board(text, colour);
        g.position.copy(place.p); g.rotation.y = place.yaw || 0;
        game.scene.add(g); job.things.push(g);
        return g;
    }
    function clearThings() {
        if (!job) return;
        job.things.forEach(g => {
            game.scene.remove(g);
            g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
        });
        job.things = [];
    }

    // ---------- the back of the truck ----------
    // The model's roller door stays where it is; an open door is a dark hole drawn over it, and the
    // packages on board are drawn just inside the hole.
    function back() {
        const half = (Car.data.bodyLength || 5.2) / 2;
        return { z: -half - 0.03, w: 1.5, h: 1.25, y: 0.75 };
    }
    function showDoor(open) {
        if (door) { if (door.parent) door.parent.remove(door); door = null; }
        cargo.forEach(c => c.parent && c.parent.remove(c)); cargo = [];
        if (!open || !Car.group) return;
        const b = back();
        door = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), new THREE.MeshBasicMaterial({ color: 0x0a0c10 }));
        door.position.set(0, b.y + b.h / 2, b.z); door.rotation.y = Math.PI;
        Car.group.add(door);
        for (let i = 0; i < job.loaded; i++) {
            const c = parcel(0.42);
            c.position.set(-0.48 + i * 0.48, b.y + 0.02, b.z + 0.1);
            Car.group.add(c); cargo.push(c);
        }
    }

    // ---------- starting and stopping ----------
    // the city whose doors we use: the nearest one that is built
    function cityHere() {
        const p = Car.body.position; let best = null, bd = 1e9;
        World.cities.forEach(c => {
            if (!c.loaded || !c.places || c.places.length < LOAD + 1) return;
            const d = Math.hypot(c.places[0].p.x - p.x, c.places[0].p.z - p.z);
            if (d < bd) { bd = d; best = c; }
        });
        return bd < 2500 ? best : null;
    }
    // doors that are a good walk from each other, so every drop is a little drive
    function choose(city) {
        const left = city.places.slice(), out = [];
        const far = (a, b) => Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z);
        for (let gap = 90; out.length < LOAD + 1 && gap >= 0; gap -= 30) {
            for (let tries = 0; tries < 200 && out.length < LOAD + 1 && left.length; tries++) {
                const k = Math.floor(Math.random() * left.length), c = left[k];
                if (out.every(o => far(o, c) >= gap)) { out.push(c); left.splice(k, 1); }
            }
        }
        return out.length === LOAD + 1 ? out : null;
    }
    J.start = function () {
        if (job) return;
        if (!inTruck()) { UI.toast('Rent the T-520 truck first (RENT A CAR).', 3500); return; }
        const city = cityHere();
        const doors = city && choose(city);
        if (!doors) { UI.toast('Drive into a city or a town first: the packages are picked up there.', 4000); return; }
        const names = [pick(SCHOOLS), pick(LABS), pick(OFFICES)];
        job = {
            phase: 'toDepot', city: city.name, at: 0, loaded: 0, open: false, wait: 0, things: [],
            depot: { p: doors[0].p.clone(), yaw: doors[0].yaw },
            stops: doors.slice(1).map((d, i) => ({ p: d.p.clone(), yaw: d.yaw, name: names[i] }))
        };
        // the depot: a board and a heap of packages waiting on the pavement
        const g = mark(job.depot, 'PACKAGE DEPOT', '#b0602a');
        job.heap = [];
        for (let i = 0; i < LOAD; i++) { const c = parcel(0.6); c.position.set(0.9 + (i % 2) * 0.7, i === 2 ? 0.48 : 0, 0.3 + (i === 2 ? 0.1 : 0)); if (i === 2) c.position.x = 1.25; g.add(c); job.heap.push(c); }
        SelfDrive.setPin(job.depot.p, 'the package depot', true);
        UI.toast('Truck job: drive to the PACKAGE DEPOT in ' + job.city + '. Follow the pink line.', 5000);
        render();
    };
    J.quit = function (why) {
        if (!job) return;
        showDoor(false); clearThings();
        if (SelfDrive.pin) SelfDrive.clearPin();
        job = null;
        if (why) UI.toast(why, 3500);
        render();
    };
    J.active = () => !!job;
    J.state = () => job && { phase: job.phase, at: job.at, loaded: job.loaded, open: job.open, depot: job.depot.p, stops: job.stops.map(s => ({ p: s.p, name: s.name })) };

    // where the truck has to be now, and whether it is standing there
    function target() { return job.phase === 'toDepot' || job.phase === 'load' ? job.depot : job.stops[job.at]; }
    function standingAt(place) {
        const p = Car.body.position;
        return Math.hypot(place.p.x - p.x, place.p.z - p.z) < NEAR && Math.abs(Car.mph) < 2;
    }
    function nextStop() {
        const s = job.stops[job.at];
        mark(s, s.name.toUpperCase(), '#1e6fd6');
        SelfDrive.setPin(s.p, s.name, true);
        UI.toast('Package ' + (job.at + 1) + ' of ' + LOAD + ' goes to ' + s.name + '.', 4500);
    }

    // ---------- the big button ----------
    // what the big button would do now, or null when there is nothing to do here
    function prompt() {
        if (!job || !inTruck() || job.wait > 0) return null;
        if (!standingAt(target())) return null;
        if (job.phase === 'toDepot') return 'OPEN THE BACK DOOR';
        if (job.phase === 'load') return job.loaded < LOAD ? 'LOAD A PACKAGE (' + job.loaded + ' OF ' + LOAD + ')' : 'CLOSE THE BACK DOOR';
        if (job.phase === 'deliver') return job.open ? 'DROP OFF THE PACKAGE' : 'OPEN THE BACK DOOR';
        return null;
    }
    J.press = function () {
        if (!prompt()) return;
        job.wait = 0.7;                                                   // (a moment between presses, so the loading is seen)
        if (job.phase === 'toDepot') { job.phase = 'load'; job.open = true; showDoor(true); return; }
        if (job.phase === 'load') {
            if (job.loaded < LOAD) {
                const c = job.heap.pop(); if (c && c.parent) c.parent.remove(c);
                job.loaded++; showDoor(true);
                return;
            }
            job.open = false; showDoor(false);
            job.phase = 'deliver'; job.at = 0;
            if (SelfDrive.pin) SelfDrive.clearPin();
            nextStop();
            return;
        }
        // delivering
        if (!job.open) { job.open = true; showDoor(true); return; }
        const s = job.stops[job.at];
        const c = parcel(0.6); c.position.copy(s.p); c.position.x += Math.cos(s.yaw || 0) * 0.9; c.position.z -= Math.sin(s.yaw || 0) * 0.9;
        game.scene.add(c); job.things.push(c);
        job.loaded--; job.open = false; showDoor(false);
        Game.addCoins(PAY);
        job.at++;
        if (job.at < LOAD) { UI.toast('Delivered to ' + s.name + ': +' + PAY + ' coins.', 3000); nextStop(); return; }
        Game.addCoins(BONUS);
        J.quit('All ' + LOAD + ' packages delivered: +' + PAY + ' coins and a bonus of ' + BONUS + '. Good work!');
    };

    function render() {
        if (!side) return;
        side.style.display = inTruck() || job ? '' : 'none';
        side.textContent = job ? 'QUIT TRUCK JOB' : 'TRUCK JOB';
    }

    J.update = function (dt) {
        if (!big) {
            big = document.getElementById('truckjob-big'); side = document.getElementById('truckjob-btn');
            if (!big || !side) return;
            big.onclick = () => J.press();
            side.onclick = () => { if (!Game.started) return; if (job) J.quit('Truck job stopped.'); else J.start(); };
        }
        if (job) {
            job.wait = Math.max(0, job.wait - dt);
            // the truck went back, or another car was taken: the job is over
            if (!Car.data || Car.data.rental !== 'truck') J.quit('The truck is gone: the truck job is over.');
            // the sat-nav takes the address away on arrival: the door is still where to go
        }
        if (frame++ % 6) return;
        render();
        const text = prompt();
        big.style.display = text ? 'block' : 'none';
        if (text) big.textContent = text;
    };
})();
