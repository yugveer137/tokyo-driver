// Tech engineering: the engineer's job (job.js kind 'engineer') as projects (the owner asked,
// Dec 2026: type in what you build, order the parts, Arduino boards, cables and the plastic rolls
// for the 3D printer, 3D print the parts, build it and sell it; the parts come by truck to your
// building, a print takes about 2 minutes).
//
// In your engineering building (places.js `workplace` calls `Eng.decorate`):
//   the desk         START A PROJECT / MY PROJECT: opens the panel (type what you build, the parts
//                    list, ORDER EVERYTHING MISSING)
//   the 3D printer   PRINT A PART: one plastic roll, 2 minutes (it carries on while you are away),
//                    then TAKE THE PART OUT
//   the workbench    BUILD IT once every part and printed part is there, then SELL IT
//
// What a project needs comes from the words typed (`plan`): every build has an Arduino, cables, a
// battery and printed parts; robots, drones and cars add motors, alarms and weather stations add
// sensors, lights add cables, and the name itself adds a little more of this or that. The sale
// price is twice the parts plus 15 coins for each printed part plus 20.
//
// Orders (`state.orders`) count 45 s down. Then, if your building's city is built and you are
// within 350 m, a white parts truck drives up the street in front of it, the driver carries the
// box to the door and drives off; from anywhere else the box is simply at the door. Walk up to the
// box and the parts are yours. Kept in the save key `eng`.
window.Eng = (function () {
    const E = {};
    const PARTS = {
        arduino: { name: 'Arduino board', price: 8 },
        cable: { name: 'Cable', price: 1 },
        battery: { name: 'Battery pack', price: 5 },
        motor: { name: 'Motor', price: 6 },
        sensor: { name: 'Sensor', price: 4 },
        roll: { name: 'Plastic roll for the 3D printer', price: 4 }
    };
    const ORDER = ['arduino', 'cable', 'battery', 'motor', 'sensor', 'roll'];
    const PRINT_TIME = 120, WAIT = 45, TRUCK_FEE = 5;
    const ANY_PRICE = 5, TOP_PRICE = 1e15;      // anything you type in to order costs 5 coins; the most you can ask for a thing
    const ANY = 'any:';                         // an order's key for a thing typed in: 'any:' + its name
    const nameOf = (k) => k.indexOf(ANY) === 0 ? k.slice(ANY.length) : PARTS[k].name.toLowerCase();
    const priceOf = (k) => k.indexOf(ANY) === 0 ? ANY_PRICE : PARTS[k].price;
    let state = null, modal = null, run = null, crate = null, crateAt = null, saveClock = 0, dirty = false;

    function load() {
        if (state) return state;
        const v = Save.get('eng', null);
        state = Object.assign({ project: null, stock: {}, orders: [], parcel: null, printing: null, built: 0, earned: 0, made: [] }, v && typeof v === 'object' ? v : {});
        return state;
    }
    const store = () => { Save.set('eng', state); dirty = false; };
    const ej = () => (window.Job && Job.find('engineer')) || null;      // the engineer's job, whichever of your two jobs it is
    const isEngineer = () => !!ej();
    const has = (k) => load().stock[k] || 0;

    // ---------- what a project needs ----------
    function hash(s) { let h = 7; for (const c of s.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
    function plan(name) {
        const h = hash(name), w = name.toLowerCase();
        const need = { arduino: 1, cable: 3 + h % 4, battery: 1, motor: 0, sensor: 0, printed: 2 + (h >>> 3) % 3 };
        if (/robot|drone|car|rover|arm|plane|boat|truck|fan|walker|spider|tank/.test(w)) need.motor = 2 + (h >>> 5) % 3;
        if (/alarm|weather|smart|detect|camera|sensor|thermo|radar|security|plant|watering/.test(w)) need.sensor = 2 + (h >>> 7) % 2;
        if (/light|lamp|led|sign|clock|display|screen/.test(w)) need.cable += 4;
        if (/big|giant|huge|mega/.test(w)) { need.printed += 3; need.arduino += 1; }
        if (!need.motor && !need.sensor) need.sensor = 1;                      // (everything senses something)
        need.roll = need.printed;                                              // (one plastic roll a printed part)
        const parts = ORDER.reduce((sum, k) => sum + (need[k] || 0) * PARTS[k].price, 0);
        return { name, need, printed: 0, built: false, price: parts * 2 + need.printed * 15 + 20 };
    }
    // how many of a part are still wanted (not in stock, not on the way, printed parts already made)
    function coming(k) { return load().orders.reduce((n, o) => n + (o.items[k] || 0), 0) + ((state.parcel && state.parcel.items[k]) || 0); }
    function wanted(k) {
        const p = load().project; if (!p || p.built) return 0;
        const need = k === 'roll' ? Math.max(0, p.need.printed - p.printed - (state.printing ? 1 : 0)) : p.need[k] || 0;
        return Math.max(0, need - has(k) - coming(k));
    }
    function missingCost() { return ORDER.reduce((sum, k) => sum + wanted(k) * PARTS[k].price, 0); }
    function readyToBuild() {
        const p = load().project; if (!p || p.built || state.printing) return false;
        return p.printed >= p.need.printed && ORDER.every(k => k === 'roll' || has(k) >= (p.need[k] || 0));
    }

    // ---------- your building ----------
    // the door of your engineering building, if its city is built
    function place() {
        const j = ej(); if (!j || !j.key) return null;
        const c = City.all.find(q => q.id === j.city);
        return c && c.loaded && c.places ? c.places.find(pl => Job.keyOf(pl) === j.key) || null : null;
    }
    function streetFor(pl) {
        // the street in front of the door: the truck's lane on the door's side, and the way along it
        let best = null;
        pl.city.roads.forEach(r => { if (!r.frames || !r.frames.length) return; const n = Road.nearest(r, pl.p); if (!best || n.dist < best.dist) best = Object.assign(n, { r }); });
        if (!best || best.dist > 40) return null;
        const f = Road.at(best.r, best.s, 0), half = best.r.width / 2 - 2.5;
        const a = f.p.clone().addScaledVector(f.right, half), b = f.p.clone().addScaledVector(f.right, -half);
        const stop = a.distanceTo(pl.p) < b.distanceTo(pl.p) ? a : b;
        const along = f.tan.clone().setY(0).normalize();
        const at = (d) => { const v = stop.clone().addScaledVector(along, d); v.y = Terrain.height(v.x, v.z) + 0.03; return v; };
        stop.y = Terrain.height(stop.x, stop.z) + 0.03;
        return { from: at(-70), stop, off: at(70) };
    }
    function boxSpot(pl) {
        const out = new THREE.Vector3(Math.sin(pl.yaw), 0, Math.cos(pl.yaw)), side = new THREE.Vector3(out.z, 0, -out.x);
        const v = pl.p.clone().addScaledVector(side, 1.3).addScaledVector(out, -0.4); v.y = Terrain.height(v.x, v.z) + 0.02;
        return v;
    }

    // ---------- the box at the door ----------
    function showCrate(pl) {
        if (crate) return;
        crate = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0xc8a064, roughness: 0.8 }));
        box.position.y = 0.25; box.castShadow = true; crate.add(box);
        if (window.Signs && Signs.nameFace) { const label = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), Signs.nameFace('PARTS', '#2b5fa8')); label.position.y = 0.95; label.userData.label = true; crate.add(label); }
        crateAt = boxSpot(pl); crate.position.copy(crateAt); crate.rotation.y = pl.yaw;
        game.scene.add(crate);
    }
    function hideCrate() { if (crate) { game.scene.remove(crate); crate.traverse(o => { if (o.geometry) o.geometry.dispose(); }); crate = null; } }
    function deliver(items) {
        load().parcel = state.parcel || { items: {} };
        Object.keys(items).forEach(k => { state.parcel.items[k] = (state.parcel.items[k] || 0) + items[k]; });
        store();
    }
    function pickUp() {
        const got = state.parcel.items, words = [];
        Object.keys(got).forEach(k => {
            if (k.indexOf(ANY) === 0) { for (let i = 0; i < got[k]; i++) state.made.push({ name: nameOf(k), how: 'ordered' }); words.push(got[k] + ' ' + nameOf(k)); return; }
            state.stock[k] = (state.stock[k] || 0) + got[k]; words.push(got[k] + ' ' + nameOf(k) + (got[k] > 1 && k !== 'roll' ? 's' : ''));
        });
        state.parcel = null; store(); hideCrate();
        UI.toast('You picked up the parts box: ' + words.join(', ') + '.', 5000);
    }

    // ---------- the truck ----------
    function startTruck(pl, items) {
        const st = streetFor(pl); if (!st) return false;
        const car = window.Models && Models.ready ? Models.car('delivery', 0xf4f4f4, 6.5, { wheels: true, width: 2.3 }) : new THREE.Group();
        if (window.Signs && Signs.nameFace) [-1, 1].forEach(side => {
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.62), Signs.nameFace('TECH PARTS', '#2b5fa8'));
            sign.position.set(side * 1.19, 1.75, -0.75); sign.rotation.y = side * Math.PI / 2; car.add(sign);
        });
        car.position.copy(st.from); game.scene.add(car);
        const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });   // (solid: it waits for you rather than drive through you)
        body.addShape(new CANNON.Box(new CANNON.Vec3(1.15, 1.2, 3.25)), new CANNON.Vec3(0, 1.35, 0));
        game.world.addBody(body);
        run = { pl, st, items, car, body, phase: 'drive', aim: st.stop, held: 0, man: null, pause: 0 };
        UI.toast('The parts truck is coming down the street to your building.', 4000);
        return true;
    }
    function endTruck() {
        if (!run) return;
        game.scene.remove(run.car); game.world.removeBody(run.body);
        if (run.man) { game.scene.remove(run.man); if (Peds.dispose) Peds.dispose(run.man); }
        run = null;
    }
    function blocked(pos, ux, uz) {
        const car = Car.body.position, foot = Walk.active ? Walk.pos : null;
        for (let a = 3.5; a <= 9; a += 2.75) {
            const x = pos.x + ux * a, z = pos.z + uz * a;
            if (Math.hypot(car.x - x, car.z - z) < 3.4 && Math.abs(car.y - pos.y) < 4) return true;
            if (foot && Math.hypot(foot.x - x, foot.z - z) < 2.2 && Math.abs(foot.y - pos.y) < 4) return true;
        }
        return false;
    }
    function roll(dt) {
        const c = run.car, dx = run.aim.x - c.position.x, dz = run.aim.z - c.position.z, left = Math.hypot(dx, dz);
        if (left < 0.4) return true;
        const ux = dx / left, uz = dz / left;
        c.rotation.y = Math.atan2(ux, uz);
        if (blocked(c.position, ux, uz)) run.held += dt;
        else {
            run.held = 0;
            const go = Math.min(left, Math.min(9, Math.max(1.6, run.phase === 'drive' ? left * 0.55 : 9)) * dt);
            c.position.x += ux * go; c.position.z += uz * go; c.position.y = Terrain.height(c.position.x, c.position.z) + 0.03;
        }
        run.body.position.set(c.position.x, c.position.y, c.position.z);
        run.body.quaternion.set(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w);
        return false;
    }
    function walk(man, to, dt) {
        const dx = to.x - man.position.x, dz = to.z - man.position.z, left = Math.hypot(dx, dz);
        if (left < 0.25) { Peds.animate(man, dt, false); return true; }
        const go = Math.min(left, 1.7 * dt);
        man.position.x += dx / left * go; man.position.z += dz / left * go; man.rotation.y = Math.atan2(dx, dz);
        man.position.y += (to.y - man.position.y) * Math.min(1, go / left);
        Peds.animate(man, dt, true);
        return false;
    }
    function truck(dt) {
        if (!run.pl.city.loaded) { const owed = run.phase === 'drive' || run.phase === 'carry'; const items = run.items; endTruck(); if (owed) deliver(items); return; }
        const c = run.car;
        if (run.phase === 'drive') {
            // there, or held up close enough to walk the box from here; held up far off, the box just arrives
            const near = Math.hypot(c.position.x - run.st.stop.x, c.position.z - run.st.stop.z) < 40;
            if (run.held > 6 && !near) { const items = run.items; endTruck(); deliver(items); UI.toast('Your parts box is at your building\'s door.', 4000); return; }
            if (roll(dt) || (run.held > 3 && near)) {
                run.phase = 'carry';
                const man = Peds.person(Object.assign(Peds.lookFor('the parts driver'), { shirt: 0x1d4f9c, pants: 0x1c1c22 }));
                const door = boxSpot(run.pl), side = new THREE.Vector3(door.x - c.position.x, 0, door.z - c.position.z).normalize();
                man.position.set(c.position.x + side.x * 1.9, c.position.y, c.position.z + side.z * 1.9);
                const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0xc8a064, roughness: 0.8 }));
                box.position.set(0, 1.05, 0.36); man.add(box); man.userData.box = box;
                game.scene.add(man); run.man = man; run.seat = man.position.clone(); run.door = door;
            }
        } else if (run.phase === 'carry') {
            if (walk(run.man, run.door, dt)) {
                const box = run.man.userData.box; run.man.remove(box); box.geometry.dispose(); box.material.dispose();
                deliver(run.items); run.items = {};
                UI.toast('The parts are at your door: walk up to the box to take them.', 4500);
                run.phase = 'back'; run.pause = 1.2;
            }
        } else if (run.phase === 'back') {
            if ((run.pause -= dt) > 0) { Peds.animate(run.man, dt, false); return; }
            if (walk(run.man, run.seat, dt)) { game.scene.remove(run.man); if (Peds.dispose) Peds.dispose(run.man); run.man = null; run.phase = 'leave'; run.aim = run.st.off; run.held = 0; }
        } else if (roll(dt) || run.held > 8) endTruck();
    }

    // ---------- every frame ----------
    E.update = function (dt) {
        if (!Game.started || !window.Job) return;
        load();
        // the printer runs on while you are away
        if (state.printing && state.printing.left > 0) {
            state.printing.left -= dt; dirty = true;
            if (state.printing.left <= 0) { state.printing.left = 0; UI.toast('The 3D printer has finished ' + (state.printing.name ? 'your ' + state.printing.name : 'a part') + '. Take it out at the printer.', 5000); store(); }
        }
        // orders: the clock, then the truck or the box at the door
        const pl = place();
        state.orders.forEach(o => { if (o.left > 0) { o.left -= dt; dirty = true; } });
        const due = state.orders.find(o => o.left <= 0);
        if (due && !run && isEngineer() && ej().key) {
            const me = Walk.active ? Walk.pos : Car.body.position;
            const items = {}; state.orders.filter(o => o.left <= 15).forEach(o => Object.keys(o.items).forEach(k => { items[k] = (items[k] || 0) + o.items[k]; }));
            state.orders = state.orders.filter(o => o.left > 15);
            if (!(pl && me.distanceTo(pl.p) < 350 && startTruck(pl, items))) { deliver(items); UI.toast('Your parts box is at your building\'s door.', 4500); }
            store();
        }
        if (run) truck(dt);
        // the box at the door: shown while the city is built, taken when you walk up to it
        if (state.parcel && pl) {
            showCrate(pl);
            if (Walk.active && !Walk.room && Walk.pos.distanceTo(crateAt) < 2.3) pickUp();
        } else if (crate && (!pl || !state.parcel)) hideCrate();
        if ((saveClock += dt) > 5) { saveClock = 0; if (dirty) store(); }
    };

    // ---------- the panel ----------
    function build() {
        modal = document.createElement('div');
        modal.className = 'modal'; modal.id = 'eng-modal';
        modal.innerHTML = '<div class="modal-box" style="width:min(620px,96vw)"><div class="modal-head"><h2>MY PROJECT</h2><span id="eng-coins" style="color:#ffd21e;font-weight:800"></span><button class="toggle-btn" id="eng-close">CLOSE</button></div><div id="eng-body" style="font-size:15px;line-height:1.45"></div></div>';
        document.body.appendChild(modal);
        modal.querySelector('#eng-close').onclick = () => modal.classList.remove('open');
    }
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    E.open = function () { if (!modal) build(); UI.closeModals(); modal.classList.add('open'); render(); };
    function render() {
        load();
        const body = modal.querySelector('#eng-body'), p = state.project;
        modal.querySelector('#eng-coins').textContent = Math.floor(Game.state.coins) + ' coins';
        let h = '';
        if (!p) {
            h = '<p>What will you build? Type anything: a robot, a drone, a weather station, a smart lamp...</p>'
              + '<input id="eng-name" maxlength="30" placeholder="My invention" style="width:100%;padding:10px;font-size:18px;border-radius:8px;border:1px solid #556;background:#0f1520;color:#fff">'
              + '<p><button class="toggle-btn" id="eng-start" style="background:#1b6fd6;color:#fff">START THIS PROJECT</button></p>'
              + '<p style="color:#9fb3c8">Built so far: ' + state.built + ' · earned ' + Math.floor(state.earned) + ' coins</p>';
        } else {
            h = '<p>Project: <b>' + esc(p.name) + '</b>. ' + (p.built ? '<b style="color:#7fe08a">It is built!</b> Sell it at the workbench for <b>' + p.price + ' coins</b>.' : 'When it is built it sells for <b>' + p.price + ' coins</b>.') + '</p>';
            if (!p.built) {
                h += '<table style="width:100%;border-collapse:collapse;margin:6px 0"><tr style="color:#9fb3c8;text-align:left"><th>Part</th><th>Need</th><th>Have</th><th>Coming</th><th></th></tr>';
                ORDER.forEach(k => {
                    const need = k === 'roll' ? Math.max(0, p.need.printed - p.printed - (state.printing ? 1 : 0)) : p.need[k] || 0;
                    if (!need && !has(k)) return;
                    const ok = has(k) >= need;
                    h += '<tr><td>' + PARTS[k].name + ' (' + PARTS[k].price + ')</td><td>' + need + '</td><td style="color:' + (ok ? '#7fe08a' : '#ffb35a') + '">' + has(k) + '</td><td>' + (coming(k) || '') + '</td>'
                       + '<td><button class="toggle-btn" data-one="' + k + '" style="padding:2px 8px">+1</button></td></tr>';
                });
                h += '</table>';
                h += '<p>3D printed parts: <b>' + p.printed + ' of ' + p.need.printed + '</b> made' + (state.printing ? (state.printing.left > 0 ? ', one printing (' + Math.ceil(state.printing.left) + ' s left)' : ', one ready to take out of the printer') : '') + '. Each takes a plastic roll and 2 minutes at the 3D printer.</p>';
                const cost = missingCost();
                h += cost ? '<p><button class="toggle-btn" id="eng-all" style="background:#1b6fd6;color:#fff">ORDER EVERYTHING MISSING: ' + (cost + TRUCK_FEE) + ' COINS</button> <span style="color:#9fb3c8">(' + cost + ' for the parts + ' + TRUCK_FEE + ' for the truck)</span></p>'
                          : '<p style="color:#7fe08a">Every part is here or on its way.</p>';
            }
            const o = state.orders[0];
            if (run) h += '<p>The parts truck is in your street.</p>';
            else if (o) h += '<p>The parts truck comes in ' + Math.max(0, Math.ceil(o.left)) + ' s.</p>';
            if (state.parcel) h += '<p style="color:#ffd21e">A parts box is waiting at your building\'s door: walk up to it.</p>';
            if (readyToBuild()) h += '<p style="color:#7fe08a"><b>Everything is here: BUILD IT at the workbench!</b></p>';
            h += '<p><button class="toggle-btn" id="eng-quit">GIVE UP THIS PROJECT</button></p>';
        }
        // print anything, order anything, and sell what you made for the price you say
        const box = 'padding:8px;font-size:16px;border-radius:8px;border:1px solid #556;background:#0f1520;color:#fff';
        const pr = state.printing;
        h += '<hr style="border-color:#334"><p><b>3D PRINT ANYTHING</b> (no project needed). One plastic roll and 2 minutes. You have <b>' + has('roll') + '</b> plastic roll' + (has('roll') === 1 ? '' : 's') + (coming('roll') ? ', ' + coming('roll') + ' coming' : '') + '.</p>';
        if (pr) h += '<p style="color:#ffd21e">The printer is ' + (pr.left > 0 ? 'printing ' + (pr.name ? 'your ' + esc(pr.name) : 'a part') + ': ' + Math.ceil(pr.left) + ' s left.' : 'done: take ' + (pr.name ? 'your ' + esc(pr.name) : 'the part') + ' out at the printer.') + '</p>';
        else h += '<p><input id="eng-print-name" maxlength="30" placeholder="What to print: a dragon, a phone stand..." style="width:62%;' + box + '"> '
                + (has('roll') ? '<button class="toggle-btn" id="eng-print" style="background:#ff7a1a;color:#fff">PRINT IT</button>' : '<button class="toggle-btn" id="eng-roll" style="background:#1b6fd6;color:#fff">ORDER A PLASTIC ROLL: ' + (PARTS.roll.price + TRUCK_FEE) + '</button>') + '</p>';
        h += '<p><b>ORDER ANYTHING</b>: type it and the truck brings it (' + ANY_PRICE + ' coins + ' + TRUCK_FEE + ' for the truck).</p>'
           + '<p><input id="eng-any-name" maxlength="30" placeholder="What to order: a computer, a camera..." style="width:62%;' + box + '"> <button class="toggle-btn" id="eng-any" style="background:#1b6fd6;color:#fff">ORDER IT</button></p>';
        if (!p) {                                            // (with a project its own lines above say this)
            const o = state.orders[0];
            if (run) h += '<p>The parts truck is in your street.</p>'; else if (o) h += '<p>The parts truck comes in ' + Math.max(0, Math.ceil(o.left)) + ' s.</p>';
            if (state.parcel) h += '<p style="color:#ffd21e">A parts box is waiting at your building\'s door: walk up to it.</p>';
        }
        if (state.made.length) {
            h += '<p><b>MY THINGS</b>: type the price you want and sell. With two things or more you can attach one to another first: pick it in the list and press ATTACH.</p>';
            state.made.forEach((m, i) => {
                // attaching: the other things you have, to fix onto this one
                const others = state.made.map((o, j) => j === i ? '' : '<option value="' + j + '">' + esc(o.name) + '</option>').join('');
                const join = others ? ' <select data-pick="' + i + '" style="max-width:150px;' + box + '">' + others + '</select> <button class="toggle-btn" data-join="' + i + '" style="background:#8a5ad6;color:#fff">ATTACH</button>' : '';
                h += '<p>' + esc(m.name) + ' <span style="color:#9fb3c8">(' + (m.how === 'ordered' ? 'ordered' : m.how === 'built' ? 'your build' : '3D printed') + ')</span>' + join + '<br><input data-price="' + i + '" inputmode="numeric" maxlength="16" placeholder="coins" style="width:110px;' + box + '"> <button class="toggle-btn" data-sell="' + i + '" style="background:#1f9d55;color:#fff">SELL</button></p>';
            });
        }
        if (!(ej() || {}).key) h += '<p style="color:#ffb35a">You have no building: rent one from the JOB button first, so the truck knows where to bring the parts.</p>';
        body.innerHTML = h;
        const on = (id, f) => { const e = body.querySelector('#' + id); if (e) e.onclick = f; };
        on('eng-start', () => {
            const n = body.querySelector('#eng-name').value.trim().replace(/[<>]/g, '');
            if (!n) { UI.toast('Type what you will build first.', 2500); return; }
            state.project = plan(n); store(); render();
            UI.toast('A new project: ' + n + '! Order the parts on the list.', 4000);
        });
        on('eng-all', () => order(ORDER.reduce((m, k) => { if (wanted(k)) m[k] = wanted(k); return m; }, {})));
        on('eng-quit', () => { state.project = null; if (state.printing && !state.printing.name) state.printing = null; store(); render(); UI.toast('Project given up. The parts you have stay in your building.', 3500); });
        body.querySelectorAll('[data-one]').forEach(b => b.onclick = () => order({ [b.dataset.one]: 1 }));
        const typed = (id) => { const e = body.querySelector('#' + id); return e ? e.value.trim().replace(/[<>]/g, '') : ''; };
        on('eng-print', () => {
            const n = typed('eng-print-name');
            if (!n) { UI.toast('Type what to print first.', 2500); return; }
            if (state.printing || !has('roll')) return;
            state.stock.roll--; state.printing = { left: PRINT_TIME, name: n }; store(); render();
            UI.toast('The 3D printer is printing your ' + n + ': 2 minutes. It goes on while you are away.', 4500);
        });
        on('eng-roll', () => order({ roll: 1 }));
        on('eng-any', () => { const n = typed('eng-any-name'); if (!n) { UI.toast('Type what to order first.', 2500); return; } order({ [ANY + n]: 1 }); });
        // ATTACH: the thing picked in the list is fixed onto this one, and the two are one thing to sell
        body.querySelectorAll('[data-join]').forEach(b => b.onclick = () => {
            const i = +b.dataset.join, j = +body.querySelector('[data-pick="' + i + '"]').value, m = state.made[i], o = state.made[j];
            if (!m || !o || i === j) return;
            m.name = (m.name + (m.how === 'built' ? ' and ' : ' with ') + o.name).slice(0, 120); m.how = 'built';
            state.made.splice(j, 1); store(); render();
            UI.toast('Attached! You now have a ' + m.name + '.', 4500);
        });
        body.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => {
            const i = +b.dataset.sell, m = state.made[i], text = body.querySelector('[data-price="' + i + '"]').value.replace(/[, ]/g, ''), pay = Math.floor(Number(text));
            if (!m) return;
            if (!text || !(pay >= 0) || pay > TOP_PRICE) { UI.toast('Type the price in coins: a number, up to a thousand trillion.', 3500); return; }
            state.made.splice(i, 1); Game.addCoins(pay); state.earned += pay; store(); render();
            UI.toast('A buyer paid ' + pay.toLocaleString() + ' coins for your ' + m.name + '!', 5000);
        });
    }
    function order(items) {
        if (!(ej() || {}).key) { UI.toast('Rent a building first (JOB button): the truck needs somewhere to bring the parts.', 4000); return; }
        const cost = Object.keys(items).reduce((s, k) => s + items[k] * priceOf(k), 0) + TRUCK_FEE;
        if (!Object.keys(items).length) return;
        if (Game.state.coins < cost) { UI.toast('That costs ' + cost + ' coins. You have ' + Math.floor(Game.state.coins) + '.', 3500); return; }
        Game.addCoins(-cost);
        state.orders.push({ items, left: WAIT }); store(); render();
        UI.toast('Ordered! ' + cost + ' coins. The parts truck brings it to your building in about ' + WAIT + ' s.', 4500);
    }

    // ---------- in the building ----------
    // the 3D printer, the workbench and what they do, put into an engineering workplace room
    E.decorate = function (room) {
        load();
        // the 3D printer on its table: a frame, a bed, the spool of plastic, the part growing on the bed
        room.solid(1.4, 0.8, 0.9, 0x6a7280, 2.6, 0.4, 1);
        [[-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3]].forEach(([x, z]) => room.box(0.05, 0.75, 0.05, 0x2a2f38, 2.6 + x, 1.17, 1 + z));
        room.box(0.86, 0.06, 0.66, 0x2a2f38, 2.6, 1.55, 1); room.box(0.7, 0.03, 0.5, 0x8a9099, 2.6, 0.83, 1);
        room.glow(0.08, 0.08, 0.08, 0xff7a1a, 2.6, 1.45, 1);                                  // (the hot nozzle)
        room.box(0.12, 0.3, 0.3, 0xff7a1a, 3.25, 1.6, 1);                                     // (the spool of plastic on top)
        const partMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
        const printed = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), partMat);
        printed.position.set(2.6, 0.85, 1); printed.userData.keep = true; room.group.add(printed);
        // the workbench: boxes of parts, and the finished build on it once it is built
        room.solid(1.6, 0.85, 0.9, 0x8a6a48, -2.6, 0.43, 1);
        room.box(0.25, 0.04, 0.18, 0x1f7a5c, -3.0, 0.88, 0.9); room.box(0.4, 0.06, 0.1, 0xd23a2a, -2.5, 0.88, 1.2); room.box(0.4, 0.06, 0.1, 0x2a5fd2, -2.5, 0.88, 1.05);
        const thing = new THREE.Group(); thing.userData.keep = true;
        const tmat = new THREE.MeshBasicMaterial({ color: 0x9fb3c8 }), amat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
        [[0.5, 0.3, 0.4, 0, 0.15, 0, tmat], [0.3, 0.25, 0.3, 0, 0.42, 0, amat], [0.08, 0.08, 0.08, 0.08, 0.5, 0.15, new THREE.MeshBasicMaterial({ color: 0x7fd0ff })]].forEach(([w, hh, d, x, y, z, m]) => {
            const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x, y, z); o.userData.keep = true; thing.add(o);
        });
        thing.position.set(-2.4, 0.86, 1); room.group.add(thing);
        const p = () => state.project;
        // the desk: the project panel
        room.actions.push({ x: 0, z: -0.6, reach: 1.6, get label() { return p() ? 'MY PROJECT: ' + p().name.toUpperCase().slice(0, 18) : 'START A PROJECT'; }, run: () => E.open() });
        // the printer
        room.actions.push({ x: 1.6, z: 1.0, reach: 1.2, get label() {
            const pr = state.printing;
            if (pr) return pr.left > 0 ? 'PRINTING: ' + Math.floor(pr.left / 60) + ':' + String(Math.ceil(pr.left) % 60).padStart(2, '0') + ' LEFT' : pr.name ? 'TAKE OUT YOUR ' + pr.name.toUpperCase().slice(0, 16) : 'TAKE THE PART OUT';
            if (!p() || p().built || p().printed >= p().need.printed) return '3D PRINT ANYTHING';
            return has('roll') ? 'PRINT A PART (2 MIN)' : 'NEED A PLASTIC ROLL';
        }, run: () => {
            const pr = state.printing;
            if (pr && pr.left > 0) { UI.toast('Printing, layer by layer... ' + Math.ceil(pr.left) + ' s left. You can go and come back.', 3000); return; }
            if (pr && pr.name) {                                   // a thing of your own: it goes to MY THINGS, to sell at your price
                state.printing = null; state.made.push({ name: pr.name, how: 'printed' }); store();
                UI.toast('You took your ' + pr.name + ' out of the printer. Sell it at the printer or the desk, for the price you want.', 5000); return;
            }
            if (pr) { state.printing = null; if (p()) p().printed++; store(); UI.toast('You took the part out: ' + (p() ? p().printed + ' of ' + p().need.printed + ' printed parts.' : 'it goes on the shelf.'), 4000); return; }
            if (!p() || p().built || p().printed >= p().need.printed) { E.open(); return; }     // no project's part to print: type in anything
            if (!has('roll')) { UI.toast('No plastic roll: order some at the desk (MY PROJECT).', 3500); return; }
            state.stock.roll--; state.printing = { left: PRINT_TIME }; store();
            UI.toast('The 3D printer is printing a part for ' + p().name + ': 2 minutes. It goes on while you are away.', 4500);
        } });
        // the workbench
        room.actions.push({ x: -1.6, z: 1.0, reach: 1.2, get label() {
            if (!p()) return 'WORKBENCH';
            if (p().built) return 'SELL IT: ' + p().price + ' COINS';
            return readyToBuild() ? 'BUILD THE ' + p().name.toUpperCase().slice(0, 16) : 'WORKBENCH';
        }, run: () => {
            if (!p()) { UI.toast('Start a project at the desk first.', 3000); return; }
            if (p().built) {
                const pay = p().price; Game.addCoins(pay); state.earned += pay; state.built++;
                UI.toast('A buyer paid ' + pay + ' coins for your ' + p().name + '! Start a new project at the desk.', 6000);
                state.project = null; store(); return;
            }
            if (!readyToBuild()) {
                const miss = ORDER.filter(k => k !== 'roll' && has(k) < (p().need[k] || 0)).map(k => (p().need[k] - has(k)) + ' ' + PARTS[k].name.toLowerCase());
                if (p().printed < p().need.printed) miss.push((p().need.printed - p().printed) + ' printed part' + (p().need.printed - p().printed > 1 ? 's' : ''));
                UI.toast('Still missing: ' + miss.join(', ') + '.', 4500); return;
            }
            ORDER.forEach(k => { if (k !== 'roll') state.stock[k] = has(k) - (p().need[k] || 0); });
            p().built = true; store();
            UI.toast('You built the ' + p().name + '! Press SELL IT to sell it for ' + p().price + ' coins.', 5000);
        } });
        // what moves: the part growing in the printer, the build on the bench
        room.tick = (dt) => {
            const pr = state.printing, f = pr ? Math.max(0.03, 1 - pr.left / PRINT_TIME) : 0;
            printed.visible = !!pr; printed.scale.y = f; printed.position.y = 0.85 + 0.15 * f;
            thing.visible = !!(p() && p().built);
        };
        room.hint = 'Your engineering lab. The desk: your project and the parts list. The 3D printer on the right, the workbench on the left. E at the door to leave.';
    };
    E.state = () => load();
    E.truck = () => run && { phase: run.phase, held: run.held, at: run.car.position.clone(), stop: run.st.stop };   // (for tests)
    return E;
})();
