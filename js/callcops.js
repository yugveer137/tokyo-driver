// Calling the police on somebody (the owner asked, Dec 2026: "call the police on anybody"; he
// picked traffic cars, other players and people walking, and that they are pulled over).
//
// The CALL POLICE side button opens a small panel: the nearest traffic car, the nearest person
// walking, and every player in your room.
//   a traffic car    it stops where it is (`hold` in traffic.js), a police car with its lights
//                    going drives up behind it, the officer walks to its window, writes a ticket,
//                    walks back, and both drive on
//   a person         they stop (`Peds.hold`), the police car pulls up in the street beside them,
//                    the officer walks over, has a word, walks back, and they walk on
//   another player   a note through the host ({ t: 'cops', to }): on their screen a police car
//                    comes after them as for speeding (`Police.calledBy`); stopping is a ticket
// One call at a time. A red arrow hangs over whoever the police are coming for. The police car
// here is only a picture (no physics box), like the patrol car. Each screen has its own.
window.Call = (function () {
    const C = {};
    const REACH_CAR = 150, REACH_PED = 120, BEHIND = 9, TICKET = 5;
    const PAY_CAR = 25, PAY_PED = 15;           // what you get when the police catch who you called them on
    const WHY_CAR = ['speeding', 'a broken tail light', 'not signalling', 'driving too close', 'a dirty number plate'];
    const WHY_PED = ['crossing on red', 'dropping litter', 'being too loud', 'walking in the road'];
    let job = null, modal = null, flash = 0;

    const me = () => (window.Walk && Walk.active ? Walk.pos : Car.body.position);
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

    // ---------- who is near ----------
    function nearestCar() {
        let best = null, bd = REACH_CAR; const p = me();
        Traffic.cars.forEach(c => { if (c.fixed || c.foreign || c.hold || c.cross) return; const d = flat(c.mesh.position, p); if (d < bd) { bd = d; best = c; } });
        return best && { car: best, dist: bd };
    }
    function nearestPed() {
        let best = null, bd = REACH_PED; const p = me();
        Peds.walkers.forEach(w => { if (w.idle || w.held || !w.mesh.visible || !w.city || !w.city.loaded) return; const d = flat(w.mesh.position, p); if (d < bd) { bd = d; best = w; } });
        return best && { ped: best, dist: bd };
    }

    // ---------- the police car and the officer ----------
    function arrow() {
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 8), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
        m.rotation.x = Math.PI; game.scene.add(m); return m;
    }
    function copCar(road, off, s, dir) {
        const made = Police.buildCar();
        game.scene.add(made.mesh);
        const cop = { mesh: made.mesh, lights: made.lights, road, off, s, dir, speed: 0 };
        seat(cop); return cop;
    }
    function seat(cop) {
        const f = Road.at(cop.road, cop.s, cop.off);
        cop.mesh.position.set(f.p.x, f.p.y + (cop.road.conform ? 0 : 0.02), f.p.z);
        cop.mesh.rotation.set(0, Road.yawOf(f.tan.clone().multiplyScalar(cop.dir)), 0);
    }
    function officer(at) {
        const g = Peds.person({ shirt: 0x1d3f8f, pants: 0x14172a, hair: 0x111111, style: 'cap', cap: 0x14172a });
        g.position.copy(at); game.scene.add(g); return g;
    }
    function walk(man, to, dt) {
        const dx = to.x - man.position.x, dz = to.z - man.position.z, left = Math.hypot(dx, dz);
        if (left < 0.25) { Peds.animate(man, dt, false); return true; }
        const go = Math.min(left, 1.8 * dt);
        man.position.x += dx / left * go; man.position.z += dz / left * go; man.rotation.y = Math.atan2(dx, dz);
        man.position.y += (to.y - man.position.y) * Math.min(1, go / left);
        Peds.animate(man, dt, true);
        return false;
    }
    // beside the police car, on the side away from the middle of the road: where the officer gets out
    function doorOf(cop) {
        const y = cop.mesh.rotation.y, v = cop.mesh.position.clone();
        v.x += -Math.cos(y) * 1.5; v.z += Math.sin(y) * 1.5; return v;
    }

    // ---------- a call ----------
    // The police also pull cars over by themselves (the owner asked, Dec 31 2026: "police can
    // catch other cars also without needing your help"): every minute or two, while you drive, a
    // traffic car 40 to 150 m away is stopped just as a called one is (`job.own`), with no arrow
    // over it, no coins for you and one line of words. A call of yours takes the police off it.
    let next = 40;
    function ownStop(dt) {
        if ((next -= dt) > 0) return;
        next = 20;                                                          // (nobody to stop just now: look again soon)
        if (!Car.body || (window.Walk && Walk.active) || (window.Train && Train.riding) || (window.Places && Places.inside)) return;
        const p = me();
        const cars = Traffic.cars.filter(c => { if (c.fixed || c.foreign || c.hold || c.cross || c.speed < 5) return false; const d = flat(c.mesh.position, p); return d > 40 && d < 150; });
        if (!cars.length) return;
        const car = cars[Math.floor(Math.random() * cars.length)];
        car.hold = true;
        job = { kind: 'car', own: true, target: car, phase: 'stop', t: 0, mark: arrow(), why: WHY_CAR[Math.floor(Math.random() * WHY_CAR.length)] };
        job.mark.visible = false;
        UI.toast('The police are pulling a car over for ' + job.why + '.', 4000);
        next = 60 + Math.random() * 60;
    }
    C.onCar = function () {
        if (job && job.own) finish('');
        if (job) { UI.toast('The police are already on a call. Wait for them to finish.', 3000); return; }
        const n = nearestCar(); if (!n) { UI.toast('No car is near enough to call the police on.', 3000); return; }
        n.car.hold = true;
        job = { kind: 'car', target: n.car, phase: 'stop', t: 0, mark: arrow(), why: WHY_CAR[Math.floor(Math.random() * WHY_CAR.length)] };
        UI.toast('You called the police on the car under the red arrow. They are on their way.', 4000);
    };
    C.onPed = function () {
        if (job && job.own) finish('');
        if (job) { UI.toast('The police are already on a call. Wait for them to finish.', 3000); return; }
        const n = nearestPed(); if (!n) { UI.toast('Nobody is walking near enough to call the police on.', 3000); return; }
        // the street beside them, and the police car's lane on their side of it
        const w = n.ped; let best = null;
        w.city.roads.forEach(r => { if (!r.frames || !r.frames.length || r.type === 'ramp') return; const q = Road.nearest(r, w.mesh.position); if (!best || q.dist < best.dist) best = Object.assign(q, { r }); });
        if (!best || best.dist > 30) { UI.toast('The police cannot get to that person.', 3000); return; }
        const f = Road.at(best.r, best.s, 0), half = Math.max(0, best.r.width / 2 - 2.5);
        const side = f.p.clone().addScaledVector(f.right, half).distanceTo(w.mesh.position) < f.p.clone().addScaledVector(f.right, -half).distanceTo(w.mesh.position) ? 1 : -1;
        const dir = side, off = side * half;                              // (lane offsets over 0 are the forward side)
        const from = Math.max(0, Math.min(best.r.length, best.s - dir * 90));
        Peds.hold(w);
        job = { kind: 'ped', target: w, phase: 'come', t: 0, mark: arrow(), why: WHY_PED[Math.floor(Math.random() * WHY_PED.length)], stopS: best.s, cop: copCar(best.r, off, from, dir) };
        UI.toast('You called the police on the person under the red arrow. They are on their way.', 4000);
    };
    C.onPlayer = function (id, label) {
        if (!window.Multiplayer || !Multiplayer.callCops(id)) { UI.toast('That player has left the room.', 3000); return; }
        UI.toast('You called the police on ' + label + '. A police car is going after them.', 4000);
    };

    function finish(words) {
        if (!job) return;
        if (job.kind === 'car') job.target.hold = false; else Peds.release(job.target);
        if (job.man) { game.scene.remove(job.man); Peds.dispose(job.man); }
        if (job.cop) game.scene.remove(job.cop.mesh);
        game.scene.remove(job.mark); job.mark.geometry.dispose();
        job = null;
        if (words) UI.toast(words, 4000);
    }
    const gone = () => job.kind === 'car' ? Traffic.cars.indexOf(job.target) < 0 : Peds.walkers.indexOf(job.target) < 0;

    C.update = function (dt) {
        if (!Game.started) return;
        if (!job) { ownStop(dt); return; }
        const t = job.target, tp = t.mesh.position;
        if (gone()) { finish(job.phase === 'leave' || job.own ? '' : 'They got away before the police came.'); return; }
        if (flat(tp, me()) > 450) { finish(''); return; }
        if (job.cop && !Object.keys(job.cop.road.chunks).length) { finish(''); return; }
        job.mark.visible = job.phase !== 'leave' && !job.own;
        job.mark.position.set(tp.x, tp.y + (job.kind === 'car' ? 3.4 : 2.7) + Math.sin(performance.now() / 250) * 0.15, tp.z);
        job.t += dt;
        const cop = job.cop;
        if (cop) { flash += dt; const ph = Math.floor(flash * 6) % 2; cop.lights.forEach((l, i) => l.material.color.setHex(ph === i ? (i ? 0x4060ff : 0xff3030) : 0x101018)); }

        if (job.phase === 'stop') {
            // the car pulls up; then the police car appears down the road behind it
            if ((t.speed > 0.05 || t.cross) && job.t < 8) return;
            job.cop = copCar(t.road, t.lane.offset + (t.slide || 0), Math.max(0, Math.min(t.road.length, t.s - t.dir * 110)), t.dir);
            job.stopS = t.s - t.dir * BEHIND; job.phase = 'come'; job.t = 0;
        } else if (job.phase === 'come') {
            const left = (job.stopS - cop.s) * cop.dir;
            if (left <= 0.3 || job.t > 25) {
                // there (or it started closer than it wanted to stop): the officer gets out
                cop.speed = 0; job.phase = 'walk'; job.t = 0;
                job.man = officer(doorOf(cop)); job.seat = job.man.position.clone();
                if (job.kind === 'car') { const y = t.mesh.rotation.y; job.spot = tp.clone(); job.spot.x += -Math.cos(y) * 1.6; job.spot.z += Math.sin(y) * 1.6; }
                else { const d = job.seat.clone().sub(tp).setY(0); if (d.length() > 0.1) d.normalize(); job.spot = tp.clone().addScaledVector(d, 0.9); }
                return;
            }
            const want = Math.min(24, Math.max(2.5, left * 0.6));
            cop.speed += (want - cop.speed) * Math.min(1, dt * 3);
            cop.s += cop.dir * Math.min(left, cop.speed * dt); seat(cop);
        } else if (job.phase === 'walk') {
            if (walk(job.man, job.spot, dt)) {
                job.man.rotation.y = Math.atan2(tp.x - job.man.position.x, tp.z - job.man.position.z);
                job.phase = 'ticket'; job.t = 0;
                if (!job.own) UI.toast(job.kind === 'car' ? 'The officer is writing the driver a ticket for ' + job.why + '.' : 'The officer is talking to them about ' + job.why + '.', 4500);
            }
        } else if (job.phase === 'ticket') {
            Peds.animate(job.man, dt, false);
            if (job.t > TICKET) { job.phase = 'back'; job.t = 0; }
        } else if (job.phase === 'back') {
            if (walk(job.man, job.seat, dt)) {
                game.scene.remove(job.man); Peds.dispose(job.man); job.man = null;
                if (job.kind === 'car') t.hold = false; else Peds.release(t);
                job.phase = 'leave'; job.t = 0;
                if (job.own) return;
                const pay = job.kind === 'car' ? PAY_CAR : PAY_PED; Game.addCoins(pay);
                UI.toast((job.kind === 'car' ? 'Ticket given. ' : 'The officer gave them a warning. ') + 'The police thank you for the call: +' + pay + ' coins.', 4500);
            }
        } else {
            // the police car waits a moment for the car in front to go, then drives off
            if (job.t > 2.5) {
                // (along its road while there is road; a city street is one short block, so past
                // its end the car simply carries straight on until it is taken away)
                cop.speed += (16 - cop.speed) * Math.min(1, dt);
                const next = cop.s + cop.dir * cop.speed * dt;
                if (job.t > 12) { finish(''); return; }
                if (next > 0 && next < cop.road.length && !cop.free) { cop.s = next; seat(cop); }
                else {
                    cop.free = true;
                    const m = cop.mesh, y = m.rotation.y;
                    m.position.x += Math.sin(y) * cop.speed * dt; m.position.z += Math.cos(y) * cop.speed * dt;
                    if (cop.road.conform) m.position.y = Terrain.height(m.position.x, m.position.z);
                }
            }
        }
    };

    // ---------- the panel ----------
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function build() {
        modal = document.createElement('div');
        modal.className = 'modal'; modal.id = 'cops-modal';
        modal.innerHTML = '<div class="modal-box" style="width:min(520px,96vw)"><div class="modal-head"><h2>CALL THE POLICE</h2><button class="toggle-btn" id="cops-close">CLOSE</button></div><div id="cops-body" style="font-size:15px;line-height:1.45;padding:4px 18px 16px"></div></div>';
        document.body.appendChild(modal);
        modal.querySelector('#cops-close').onclick = () => modal.classList.remove('open');
    }
    C.open = function () {
        if (!modal) build();
        UI.closeModals(); modal.classList.add('open');
        const body = modal.querySelector('#cops-body'), car = nearestCar(), ped = nearestPed();
        const people = window.Multiplayer && Multiplayer.people ? Multiplayer.people() : [];
        const row = (id, text, ok) => '<p><button class="toggle-btn" id="' + id + '" style="background:' + (ok ? '#1b4fd6' : '#39404d') + ';color:#fff;width:100%;text-align:left"' + (ok ? '' : ' disabled') + '>' + text + '</button></p>';
        let h = '<p>Who do you want to call the police on? They get pulled over, and you get coins when the police catch them: ' + PAY_CAR + ' for a car, ' + PAY_PED + ' for a person, and a player\'s ticket money.</p>';
        if (job) h += '<p style="color:#ffd21e">The police are on a call right now. Wait for them to finish.</p>';
        h += row('cops-car', car ? 'THE NEAREST CAR (' + Math.round(car.dist) + ' m away)' : 'NO CAR NEAR YOU', car && !job);
        h += row('cops-ped', ped ? 'THE NEAREST PERSON WALKING (' + Math.round(ped.dist) + ' m away)' : 'NOBODY WALKING NEAR YOU', ped && !job);
        if (people.length) people.forEach((p, i) => { h += row('cops-p' + i, 'PLAYER: ' + esc(p.label).toUpperCase(), true); });
        else h += '<p style="color:#9fb3c8">Other players show here when you are in a multiplayer room.</p>';
        body.innerHTML = h;
        const on = (id, f) => { const e = body.querySelector('#' + id); if (e) e.onclick = () => { modal.classList.remove('open'); f(); }; };
        on('cops-car', C.onCar); on('cops-ped', C.onPed);
        people.forEach((p, i) => on('cops-p' + i, () => C.onPlayer(p.id, p.label)));
    };
    C.soon = () => { next = 0; };                                               // (for tests: the police stop a car of their own now)
    C.state = () => job && { kind: job.kind, own: !!job.own, phase: job.phase, t: job.t };       // (for tests)
    return C;
})();
