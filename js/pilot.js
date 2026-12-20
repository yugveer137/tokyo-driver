// A flying lesson: the pilot's job (job.js) sends you from your flight school to San Francisco
// Airport, into a United 737 at the north end of its western runway, and you fly it yourself
// (the owner asked, Dec 2026: "I get transported to San Francisco airport, then I taxi, take off,
// go for a little bit, and land", and chose to steer it himself).
//
//   W / S          more or less power (S at no power is the brakes on the ground)
//   A / D          steer on the ground, bank and turn in the air
//   Up / Down      nose up / nose down (Up at 115 knots on the runway lifts you off)
//   C              the view from behind the plane or from the cockpit
//   Escape         stop the lesson (no pay)
//
// The flying is simple on purpose: speed comes from the power less the drag, the nose sets how
// fast you climb, a bank turns you, and too slow in the air the nose drops. A landing counts if it
// is on a runway, gentle (coming down under 1,200 ft a minute) and with the wings nearly level;
// stop after that and the lesson is paid. Anything harder on the ground is a crash.
//
// While you fly, the car stays at the flight school, frozen and hidden, and you are kept standing
// at its door (as on a flight in airport.js); the world is built round the plane (`Pilot.eye`,
// which main.js and airport.js use). Each screen has its own lesson.
window.Pilot = (function () {
    const P = { on: false, eye: null };
    const KT = 1.944, FT = 3.281;                                    // (metres a second to knots, metres to feet)
    // the levels: the plane, the pay, and how it flies (m/s: `lift` to lift off, `stall` to stay
    // up, `top` at full power; `thrust` m/s² at full power; `fall` the hardest touchdown that
    // still counts as a landing; `climb` the steepest nose up). Level 2 is a big cargo plane (the
    // owner asked, Dec 2026): heavier, so it needs more runway, climbs slower, and must be put
    // down more gently. Passing a level unlocks the next; the level is kept in the save key `pilot`.
    const LEVELS = {
        1: { name: 'Level 1: passenger jet', air: 'united', size: 1, pay: 40, lift: 59, stall: 52, top: 108, thrust: 4.4, fall: 6, climb: 0.35, brake: 4.5, heavy: 0.6 },
        2: { name: 'Level 2: cargo plane', air: 'cargo', size: 1.25, pay: 80, lift: 66, stall: 58, top: 102, thrust: 3.5, fall: 5, climb: 0.26, brake: 3.5, heavy: 0.85 }
    };
    P.LEVELS = LEVELS;
    // what you have done: { level: the highest level open to you, landed: good landings, best: per level }
    let saved = null;
    const progress = () => saved || (saved = Object.assign({ level: 1, landed: 0 }, Save.get('pilot', null) || {}));
    P.progress = () => progress();
    P.level = () => progress().level;
    let L = null, hud = null, held = {};

    // the keys, read only while a lesson is on (the car is frozen meanwhile)
    const FLY_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    window.addEventListener('keydown', (e) => {
        if (!P.on) return;
        if (e.code === 'Escape') { finish('stop'); e.preventDefault(); return; }
        if (e.code === 'KeyC') { L.cockpit = !L.cockpit; return; }
        if (FLY_KEYS.includes(e.code)) { held[e.code] = true; e.preventDefault(); }
    }, true);
    window.addEventListener('keyup', (e) => { held[e.code] = false; }, true);

    // the panel at the top while you fly: what to do now, and the instruments
    function makeHud() {
        hud = document.createElement('div');
        hud.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:75;min-width:520px;max-width:90vw;padding:10px 16px;border-radius:12px;background:rgba(6,18,40,.85);color:#fff;font:600 15px Helvetica,Arial,sans-serif;text-align:center;border:2px solid #6fd3ff;display:none';
        hud.innerHTML = '<div id="pl-do" style="font-weight:800;font-size:17px;margin-bottom:6px"></div>'
            + '<div id="pl-num" style="font:700 15px Menlo,monospace;color:#9fe0ff"></div>'
            + '<div style="margin-top:6px;font-size:12px;color:#c9d6e6">W/S power · A/D steer or bank · &uarr;/&darr; nose · C view · '
            + '<button id="pl-stop" style="font:700 12px Helvetica;padding:3px 8px;border-radius:6px;border:0;background:#c0392b;color:#fff;cursor:pointer">STOP THE LESSON</button></div>';
        document.body.appendChild(hud);
        document.getElementById('pl-stop').onclick = () => finish('stop');
    }

    // the runways of San Francisco Airport, in the airport's own frame (airport.js lays them out)
    function onRunway(a, x, z) {
        const lx = x - a.x, lz = z - a.z;
        return ((Math.abs(lx - 500) < 24 || Math.abs(lx - 610) < 24) && Math.abs(lz) < 552)
            || ((Math.abs(lz - 480) < 24 || Math.abs(lz - 580) < 24) && lx > -432 && lx < 702);
    }

    // FLY LEVEL n in the flight school: off to the airport in that level's plane.
    P.start = function (level) {
        const cfg = LEVELS[level] || LEVELS[1];
        if (level > P.level()) return 'Land a Level ' + (level - 1) + ' lesson first to open Level ' + level + '.';
        if (P.on || !window.Airport || !Airport.kit) return 'The planes are not ready.';
        const a = Airport.list.find(q => q.id === 'sfo'), kit = Airport.kit;
        if (window.Places && Places.leave) Places.leave();                       // (out of the flight school)
        L = { a, cfg, level: LEVELS[level] ? level : 1, pay: cfg.pay, back: Walk.pos.clone(), backYaw: Walk.yaw, cockpit: false, t: 0, flown: false, high: false, end: null, endT: 0,
              p: new THREE.Vector3(a.x + 430, 0, a.z - 530), yaw: Math.PI / 2, pitch: 0, roll: 0, v: 0, power: 0, ground: true, vy: 0 };
        held = {};
        P.on = true; P.eye = L.p;
        Car.frozen = true; kit.hideCar(true);
        kit.fade(true);
        // build the airport and the land round the plane at once
        Terrain.update(L.p); World.update(L.p, true); kit.stream(L.p, true);
        L.p.y = Terrain.height(L.p.x, L.p.z);
        L.jet = kit.jet(cfg.air, cfg.size); Batch.merge(L.jet); game.scene.add(L.jet);
        if (!hud) makeHud();
        hud.style.display = 'block';
        setTimeout(() => kit.fade(false), 400);
        kit.banner(cfg.name + ' &middot; San Francisco Airport<br><span style="font-weight:600;font-size:15px">Taxi to the runway, take off, fly round and land</span>');
        setTimeout(() => { if (P.on) kit.banner(''); }, 4000);
        return 'Off to San Francisco Airport for a flying lesson!';
    };

    // ends the lesson: 'landed' pays, 'crash' and 'stop' do not. A crash is shown for a moment first.
    function finish(how) {
        if (!P.on || (L.end && how !== 'now')) return;
        if (how === 'crash' || how === 'landed' || how === 'far') { L.end = how; L.endT = 0; return; }
        const kit = Airport.kit, done = how === 'now' ? L.endHow : how;
        game.scene.remove(L.jet); L.jet.traverse(o => { if (o.geometry) o.geometry.dispose(); });
        hud.style.display = 'none'; kit.banner(''); held = {};
        P.on = false; P.eye = null;
        // back at the flight school's door, the car beside it
        const b = L.back;
        Terrain.update(b); World.update(b, true);
        Walk.pos.copy(b); Walk.yaw = L.backYaw; Walk.vy = 0; if (Walk.avatar) Walk.avatar.visible = true;
        Car.frozen = false; kit.hideCar(false);
        kit.fade(true); setTimeout(() => kit.fade(false), 500);
        if (done === 'landed') {
            if (window.Job && Job.lessonPaid) Job.lessonPaid(L.pay);
            const pr = progress(); pr.landed++;
            const next = L.level + 1, opens = LEVELS[next] && pr.level < next;
            if (opens) pr.level = next;
            Save.set('pilot', pr);
            UI.toast('Great landing! The lesson pays ' + L.pay + ' coins.' + (opens ? ' LEVEL ' + next + ' IS OPEN: ' + LEVELS[next].name.split(': ')[1].toUpperCase() + '!' : '') + ' You are back at your flight school.', 7000);
        }
        else if (done === 'crash') UI.toast('Crashed! No pay for that lesson. Try again from your flight school.', 6000);
        else if (done === 'far') UI.toast('You flew too far from the airport, so the lesson was stopped. No pay.', 6000);
        else UI.toast('Lesson stopped. No pay. You are back at your flight school.', 5000);
        L = null;
    }

    // what to do now, for the panel
    function advice(a, gy) {
        const lx = L.p.x - a.x, lz = L.p.z - a.z, alt = L.p.y - gy;
        if (L.ground && !L.flown) {
            if (!onRunway(a, L.p.x, L.p.z)) return 'Taxi: a little power with W, steer with A / D. Turn right (D) onto the runway ahead.';
            const along = Math.abs(Math.sin(L.yaw)) < 0.25;
            if (!along) return 'Turn to line up along the runway.';
            const go = Math.round(L.cfg.lift * KT);
            return L.v * KT < go ? 'Full power: hold W to 100%. At ' + go + ' knots press &uarr; to lift the nose.' : 'Now! Press &uarr; to take off.';
        }
        if (L.ground && L.flown) return 'Landed! Hold S to brake and stop on the runway.';
        if (!L.high) return 'Climb to 1,000 ft: keep the nose up with &uarr;.';
        // back to the runway: the nearer end of the western one, and which way to turn for it
        const ends = [[500, -470], [500, 470]].map(([x, z]) => ({ x: a.x + x, z: a.z + z }));
        const far = ends.sort((p, q) => Math.hypot(L.p.x - q.x, L.p.z - q.z) - Math.hypot(L.p.x - p.x, L.p.z - p.z))[0];   // (aim at the far end: you touch down coming toward it)
        const want = Math.atan2(far.x - L.p.x, far.z - L.p.z);
        let off = want - L.yaw; while (off > Math.PI) off -= 2 * Math.PI; while (off < -Math.PI) off += 2 * Math.PI;
        const km = (Math.hypot(lx - 500, lz) / 1000).toFixed(1);
        const turn = Math.abs(off) < 0.15 ? 'straight ahead' : off > 0 ? 'turn left (A)' : 'turn right (D)';
        const onLine = Math.abs(lx - 500) < 45 && Math.abs(Math.sin(L.yaw)) < 0.3 && Math.abs(lz) < 900;   // (over the runway, along it)
        if (onLine && alt < 120) return 'Over the runway: wings level, nose just above flat, touch down gently' + (L.vy < -L.cfg.fall ? ': slow your fall with &uarr;!' : '.');
        if (Math.abs(off) > 2.2 && !L.turned && Math.hypot(lx - 500, lz) < 5500) return 'Fly on to about 6 km away (now ' + km + ' km), then turn back: you need room to come down.';
        if (Math.abs(off) <= 2.2) L.turned = true;
        if (Math.abs(off) > 0.5) return 'Fly back to the runway: ' + km + ' km, ' + turn + '.';
        // lined up: come down about 55 m for every kilometre to the runway's near end (3 degrees, as real planes do)
        const near = ends.find(e => e !== far), toNear = Math.hypot(L.p.x - near.x, L.p.z - near.z), ok = toNear * 0.055 + 15;
        const height = alt > ok + 60 ? ' You are too high: less power (S) and nose down (&darr;).' : alt < ok - 40 && toNear > 300 ? ' Too low: a little power (W).' : ' Good height.';
        if (toNear > 600) return 'Lined up, ' + km + ' km to go, ' + turn + '.' + height;
        return 'Nearly there: wings level, nose just above flat, touch down gently' + (L.vy < -L.cfg.fall ? ': slow your fall with &uarr;!' : '.');
    }

    P.update = function (dt) {
        if (!P.on) return;
        const a = L.a, k = held;
        Walk.pos.copy(L.back); if (Walk.avatar) Walk.avatar.visible = false;   // (you stand at the flight school meanwhile, out of sight)
        if (Walk.hideGuide) Walk.hideGuide();
        const getIn = document.getElementById('getin-btn'); if (getIn) getIn.style.display = 'none';
        if (L.end) {
            // a crash or a landing is shown for a moment, then it is back to the flight school
            L.endT += dt;
            if (L.endT > 2.2) { L.endHow = L.end; finish('now'); return; }
        } else {
            L.t += dt;
            // the power
            if (k.KeyW) L.power = Math.min(1, L.power + 0.5 * dt);
            if (k.KeyS) L.power = Math.max(0, L.power - 0.5 * dt);
            const steer = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
            const nose = (k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0);
            const c = L.cfg, thrust = L.power * c.thrust, drag = c.thrust / (c.top * c.top) * L.v * L.v;
            const gy = Terrain.height(L.p.x, L.p.z);
            if (L.ground) {
                // rolling: steer with the nose wheel, brake with S at no power, lift the nose past 120 knots
                const brake = k.KeyS && L.power === 0 ? c.brake : 0.15;
                L.v = Math.max(0, L.v + (thrust - drag - brake * Math.sign(L.v)) * dt);
                L.yaw += steer * 0.45 * Math.min(1, L.v / 6) * (L.v < 30 ? 1 : 30 / L.v) * dt;
                L.roll = 0;
                if (nose > 0 && L.v > c.lift - 4) L.pitch = Math.min(0.2, L.pitch + 0.25 * dt); else L.pitch = Math.max(0, L.pitch - 0.3 * dt);
                L.p.x += Math.sin(L.yaw) * L.v * dt; L.p.z += Math.cos(L.yaw) * L.v * dt;
                L.p.y = Terrain.height(L.p.x, L.p.z);
                L.vy = 0;
                if (L.pitch > 0.08 && L.v > c.lift) { L.ground = false; L.flown = true; UI.toast('You are flying!', 2500); }
                if (L.flown && L.v < 2) finish('landed');                         // (stopped after a good touchdown: rolling off the end is no crash)
            } else {
                // flying: the nose sets the climb, a bank turns you, too slow and the nose drops
                if (nose) L.pitch += nose * 0.35 * dt; else L.pitch += (0 - L.pitch) * 0.6 * dt;
                L.pitch = Math.max(-0.35, Math.min(c.climb, L.pitch));
                L.roll += ((steer * 0.55) - L.roll) * 2.2 * dt;
                L.yaw += L.roll * 0.42 * dt;
                L.v = Math.max(0, L.v + (thrust - drag - 9.8 * Math.sin(L.pitch) * c.heavy) * dt);
                const sink = L.v < c.stall ? (c.stall - L.v) * 0.5 : 0;
                if (L.v < c.stall - 6) L.pitch -= 0.25 * dt;
                L.vy = L.v * Math.sin(L.pitch) - sink;
                L.p.x += Math.sin(L.yaw) * L.v * Math.cos(L.pitch) * dt; L.p.z += Math.cos(L.yaw) * L.v * Math.cos(L.pitch) * dt;
                L.p.y = Math.min(gy + 1500, L.p.y + L.vy * dt);
                if (L.p.y - gy > 300) L.high = true;
                if (L.p.y <= gy) {
                    // touching the ground: gentle, wings level, nose not down, on a runway = landed
                    L.p.y = gy;
                    const gentle = L.vy > -c.fall && Math.abs(L.roll) < 0.3 && L.pitch > -0.15;   // (under about 1,200 ft a minute, wings nearly level)
                    if (gentle && onRunway(a, L.p.x, L.p.z)) { L.ground = true; L.roll = 0; L.pitch = Math.max(0, L.pitch); UI.toast('Touchdown! Now brake: S.', 3000); }
                    else finish('crash');
                }
                if (Math.hypot(L.p.x - a.x, L.p.z - a.z) > 9000) finish('far');
            }
            if (L.end === 'crash') Airport.kit.banner('CRASH!');
            if (L.end === 'landed') Airport.kit.banner('You landed the plane!');
            // the panel
            document.getElementById('pl-do').innerHTML = advice(a, gy);
            const alt = Math.max(0, L.p.y - gy);
            document.getElementById('pl-num').textContent = 'SPEED ' + Math.round(L.v * KT) + ' kt   ALT ' + Math.round(alt * FT) + ' ft   CLIMB ' + Math.round(L.vy * 196.85) + ' ft/min   POWER ' + Math.round(L.power * 100) + '%';
        }
        // the plane, and the camera: behind it, or in the cockpit
        const j = L.jet, camera = game.camera;
        j.position.copy(L.p); j.rotation.set(-L.pitch, L.yaw, -L.roll, 'YXZ');
        if (L.end === 'crash') j.rotation.z = -L.roll + Math.sin(L.endT * 9) * 0.06;
        const dir = new THREE.Vector3(Math.sin(L.yaw), 0, Math.cos(L.yaw));
        if (L.cockpit) {
            const eye = new THREE.Vector3(0, 3.9, 17.3).multiplyScalar(L.cfg.size).applyEuler(j.rotation).add(L.p);
            camera.position.copy(eye);
            camera.lookAt(eye.clone().add(new THREE.Vector3(0, 0, 50).applyEuler(j.rotation)));
        } else {
            const back = 34 * L.cfg.size;
            camera.position.set(L.p.x - dir.x * back, L.p.y + 9 * L.cfg.size + Math.sin(L.pitch) * -10, L.p.z - dir.z * back);
            camera.lookAt(L.p.x + dir.x * 12, L.p.y + 4, L.p.z + dir.z * 12);
        }
        camera.updateMatrixWorld();
    };
    P.state = () => L;                                                     // (for tests)
    return P;
})();
