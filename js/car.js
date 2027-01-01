// tokyo-driver1 v2 — the player's car: Cannon RaycastVehicle (tuning ported from the old
// game), gears, drift, anti-flip, headlights, and the chase / cockpit cameras.
// Visuals come from CarModels (carmodels.js) when loaded, else a simple placeholder.
window.Car = (function () {
    const C = { data: null, body: null, vehicle: null, group: null, wheels: [], gear: 1, drifting: false,
                mph: 0, throttle: 0, lateralVel: 0, view: 'chase', headlights: [] };
    let scene, world, camera;
    const keys = { fwd: false, back: false, left: false, right: false, drift: false };
    let steer = 0;
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
    const armAxis = new THREE.Vector3(0, 0, 1);                  // a sleeve's long axis (see CarModels: the driver's arms)

    C.keys = keys;

    // In a big truck you sit higher (the owner asked, Dec 2026): the eyes and the whole cabin
    // round them go up by this much, so the dash stays where it was in the view.
    const SEAT_UP = () => { const d = C.data; return !d ? 0 : d.seatUp !== undefined ? d.seatUp : (d.isBoxTruck || d.isTruck) ? 0.5 : 0; };
    const seatLift = new THREE.Vector3();
    function seatUp(cabin) { const up = SEAT_UP(); if (up) cabin.position.add(seatLift.set(0, up, 0).applyQuaternion(cabin.quaternion)); }

    // Chassis + suspension per car variant (old createCar, index.html ~10353-10448)
    function tuning(d) {
        const truckish = d.isTruck || d.isPickup || d.isBoxTruck;
        // Suspension rides a little longer and stiffer than the old game so the chassis box
        // clears rough terrain (it used to scrape heightfield seams and stop dead).
        const t = {
            half: new CANNON.Vec3(1, 0.4, 2), offsetY: 0.6, mass: 150,
            stiffness: 45, rest: 0.42, slip: 3, relax: 2.3, comp: 4.4, roll: 0.01,
            linDamp: 0.1, angDamp: 0.5, radius: 0.4,
            points: [[0.9, 0.3, 1.3], [-0.9, 0.3, 1.3], [0.9, 0.3, -1.3], [-0.9, 0.3, -1.3]]
        };
        if (d.isRaceCar) { t.half.set(1.1, 0.25, 2.3); t.offsetY = 0.35; t.radius = 0.35; }
        if (d.isOffroad) { t.half.set(1.2, 0.5, 2.2); t.mass = 380; t.stiffness = 45; t.rest = 0.55; t.slip = 3.5; t.roll = 0.03; t.radius = 0.55; t.linDamp = 0.15; t.angDamp = 0.7; }
        if (d.isPickup) { t.half.set(1.2, 0.5, 2.5); t.mass = 350; }
        if (d.isTruck) { t.half.set(1.3, 0.7, 4.5); t.mass = 250; }
        if (d.isBoxTruck) { t.half.set(1.35, 0.9, 3.0); t.mass = 300; }
        if (truckish) { t.stiffness = 50; t.rest = 0.5; t.slip = 2.5; t.roll = 0.05; t.radius = 0.5; t.linDamp = 0.15; t.angDamp = 0.7; }
        if (d.heavyCar) { t.mass = 400; t.stiffness = 65; t.relax = 3.0; t.comp = 6.0; t.roll = 0.001; t.angDamp = 0.95; }
        t.offsetY += 0.25;   // collision box sits higher than the visual body: never touches the road
        if (d.isDrift) t.linDamp = 0.05;
        if (window.CarModels && CarModels.wheelLayout) {
            const wl = CarModels.wheelLayout(d.id);
            if (wl) { t.radius = wl.radius; t.points = wl.points; }
        }
        // a car that says where its own wheels stand: [out from the middle, along from the middle] (the rented truck)
        if (d.wheelAt) t.points.forEach(p => { p[0] = Math.sign(p[0]) * d.wheelAt[0]; p[2] = Math.sign(p[2]) * d.wheelAt[1]; });
        return t;
    }

    function placeholderBody(d) {
        const g = new THREE.Group();
        const paint = new THREE.MeshStandardMaterial({ color: d.bodyColor || d.color || 0x4466ff, roughness: 0.35, metalness: 0.6 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.4, metalness: 0.2 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 4.2), paint); body.position.y = 0.35; g.add(body);
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.2), dark); cabin.position.set(0, 1.0, -0.2); g.add(cabin);
        const lamp = new THREE.MeshBasicMaterial({ color: 0xffffee });
        [-0.7, 0.7].forEach(x => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.1), lamp); l.position.set(x, 0.45, 2.1); g.add(l); });
        const tail = new THREE.MeshBasicMaterial({ color: 0xff2222 });
        [-0.7, 0.7].forEach(x => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.1), tail); l.position.set(x, 0.45, -2.1); g.add(l); });
        g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        return g;
    }

    function placeholderWheel(r) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.32, 18), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }));
        m.geometry.rotateZ(Math.PI / 2);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.4, metalness: 0.8 }));
        hub.geometry.rotateZ(Math.PI / 2);
        m.add(hub);
        m.castShadow = true;
        return m;
    }

    C.init = function (sc, w, cam) { scene = sc; world = w; camera = cam; };

    C.spawn = function (data, pos, yaw) {
        C.destroy();
        C.data = data;
        C.off = false;                                                      // (a new car is switched on)
        const t = tuning(data);
        C.tuning = t;

        // collisionFilterMask ~2: the chassis never collides with terrain (group 2); see terrain.js
        const body = new CANNON.Body({ mass: t.mass, material: world.wheelMaterial, linearDamping: t.linDamp, angularDamping: t.angDamp, allowSleep: false, collisionFilterMask: ~2 });
        // the chassis box must sit above where the wheels touch the road, or the car rests on
        // the box with its wheels in the air (several ported cars had it too low)
        const contact = t.points[0][1] - t.suspensionRestLength - t.radius;
        let offsetY = t.offsetY;
        if (offsetY - t.half.y < contact + 0.15) offsetY = contact + 0.15 + t.half.y;
        body.addShape(new CANNON.Box(t.half), new CANNON.Vec3(0, offsetY, 0));
        body.position.set(pos.x, pos.y, pos.z);
        body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw || 0);
        // hard hits (walls, buildings, traffic) are reported to Features as crash damage
        body.addEventListener('collide', (e) => {
            if (!C.onImpact) return;
            const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
            if (v > 4) C.onImpact(v);
        });
        world.addBody(body);

        const vehicle = new CANNON.RaycastVehicle({ chassisBody: body, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
        t.points.forEach(p => vehicle.addWheel({
            radius: t.radius,
            directionLocal: new CANNON.Vec3(0, -1, 0),
            axleLocal: new CANNON.Vec3(1, 0, 0),
            chassisConnectionPointLocal: new CANNON.Vec3(p[0], p[1], p[2]),
            suspensionStiffness: t.stiffness,
            suspensionRestLength: t.rest,
            maxSuspensionTravel: t.rest,
            frictionSlip: t.slip,
            dampingRelaxation: t.relax,
            dampingCompression: t.comp,
            maxSuspensionForce: 200000,
            rollInfluence: t.roll,
            customSlidingRotationalSpeed: -30,
            useCustomSlidingRotationalSpeed: true
        }));
        // A road's deck is a row of boxes, and where a ramp starts on the ground its edge stands a
        // hand above the land. A car coming onto it at a slant has one side up on the deck and
        // leans, so the low side's wheel rays strike the *side* of the box. Cannon then pushes
        // the car along that face's normal, which is level, and ten times as hard as for a floor:
        // the car was shoved off sideways and ran along the edge as on a rail, into the nose of
        // the ramp's wall (the Uber, Dec 2026). So the side of a deck counts as flat ground at
        // the height the ray met it, and the wheel climbs it like a kerb.
        const castRay = vehicle.castRay, speedThere = new CANNON.Vec3();
        vehicle.castRay = function (wheel) {
            const depth = castRay.call(this, wheel);
            const hit = wheel.raycastResult, n = hit.hitNormalWorld;
            if (hit.body && hit.body.isDeck && n.y < 0.5) {
                n.set(0, 1, 0);
                const down = -wheel.directionWorld.y;                 // (1 with the car upright)
                if (down > 0.1) {
                    body.getVelocityAtWorldPoint(hit.hitPointWorld, speedThere);
                    wheel.suspensionRelativeVelocity = speedThere.y / down;
                    wheel.clippedInvContactDotSuspension = 1 / down;
                } else { wheel.suspensionRelativeVelocity = 0; wheel.clippedInvContactDotSuspension = 10; }
            }
            return depth;
        };
        if (data.isDrift) { vehicle.wheelInfos[0].frictionSlip = vehicle.wheelInfos[1].frictionSlip = 4; vehicle.wheelInfos[2].frictionSlip = vehicle.wheelInfos[3].frictionSlip = 1.2; }
        vehicle.addToWorld(world);

        // the body: a real car shape (Kenney model) when the loader is there, else the built-in one
        let group;
        if (window.Models && Models.ready && !data.isSemi) {                             // (the trailer truck is built in code: the kit has none)
            const ch = CarModels.chassis(data.id);
            const lift = t.points[0][1] - t.rest - t.radius;                             // the wheel contact line, below the chassis origin
            group = Models.car(Models.nameFor(data), data.bodyColor || data.color, data.bodyLength || ch.half[2] * 2 + 0.5, { lift, width: t.half.x * 2 + 0.3, keepColors: data.keepColors });
        } else group = (window.CarModels && CarModels.buildBody) ? CarModels.buildBody(data.id) : placeholderBody(data);
        if (data.isWaymo) {                                                  // the roof dome with the spinning lidar, and the fender sensors
            const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 });
            const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.32, 20), black); dome.position.set(0, 1.95, 0.1); group.add(dome);
            const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.3 })); lidar.position.set(0, 2.2, 0.1); group.add(lidar); group.userData.lidar = lidar;
            [-1, 1].forEach(sd => { const sens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12), black); sens.position.set(sd * 0.98, 1.0, 1.4); group.add(sens); });
            const badge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.6), new THREE.MeshStandardMaterial({ color: 0x3aa655 })); [-1, 1].forEach(sd => { const b = badge.clone(); b.position.set(sd * 1.02, 1.1, -1.0); group.add(b); });
        }
        scene.add(group);
        const wheels = t.points.map(() => {
            const m = (window.CarModels && CarModels.buildWheel) ? CarModels.buildWheel(data.id) : placeholderWheel(t.radius);
            scene.add(m); return m;
        });

        // Headlights: two spotlights, on at night (Sky.night)
        const lights = [-0.7, 0.7].map(x => {
            const l = new THREE.SpotLight(0xfff5e0, 0, 90, Math.PI / 7, 0.45, 1.4);
            l.position.set(x, 0.6, 2.0); l.target.position.set(x * 1.5, -2.6, 24);   // aimed about 7 degrees down: a level beam only grazes the road
            group.add(l); group.add(l.target); return l;
        });

        const interior = cabin(data, data.isUber ? (data.driver || true) : false);
        C.chauffeur = null;
        C.body = body; C.vehicle = vehicle; C.group = group; C.wheels = wheels; C.headlights = lights; C.interior = interior;
        C.gear = 1; steer = 0;
        camPos.set(pos.x, pos.y + 6, pos.z - 14);
    };

    // The inside of the car, for the view from the seat. `who` is whoever else is at the wheel
    // (an Uber's driver by name, a hired driver by her look): the cabin is then built to be
    // seen from the back seat, with that person in front (CarModels' backSeatView).
    function cabin(data, who) {
        let interior = null;
        if (window.CarModels && CarModels.buildInterior) {
            try { interior = CarModels.buildInterior(data.id, dashTexture(), { mapTexture: infoTexture(), climateTexture: climateTexture(), linesTexture: linesTexture(), mirrorTexture: mirrorTexture(), passenger: who || false }); } catch (e) { console.warn('interior failed for ' + data.id, e); }
            if (interior) { interior.visible = false; interior.renderOrder = 999; scene.add(interior); }
        }
        return interior;
    }
    function dropCabin() {
        if (!C.interior) return;
        scene.remove(C.interior);
        if (C.interior.userData.driver) Peds.dispose(C.interior.userData.driver);      // (an Uber's driver, a hired driver)
        C.interior = null;
    }
    // A hired driver takes the wheel of your own car, or gives it back (driver.js): only the
    // inside is rebuilt, the car itself is left alone, so it can happen at any speed.
    C.chauffeur = null;
    C.setChauffeur = function (who) {
        who = who || null;
        if (!C.body || !C.data || C.data.isUber || C.chauffeur === who) return;
        dropCabin();
        C.interior = cabin(C.data, who);
        C.chauffeur = who;
    };

    C.destroy = function () {
        if (!C.body) return;
        C.vehicle.removeFromWorld(world); world.removeBody(C.body);
        scene.remove(C.group); C.wheels.forEach(w => scene.remove(w));
        dropCabin();
        C.body = C.vehicle = C.group = C.interior = null; C.wheels = [];
    };

    C.yaw = function () { const q = C.body ? C.body.quaternion : null; return q ? Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)) : 0; };

    // Cockpit: the ported interior (steering wheel, dash) shown instead of the body; the dash
    // screen is a canvas we redraw with the live speed and gear.
    let dashCanvas, dashCtx, dashTex, dashFrame = 0;
    function dashTexture() {
        if (dashTex) return dashTex;
        dashCanvas = document.createElement('canvas'); dashCanvas.width = 1024; dashCanvas.height = 300;
        dashCtx = dashCanvas.getContext('2d');
        dashTex = new THREE.CanvasTexture(dashCanvas);
        dashTex.center.set(0.5, 0.5); dashTex.repeat.x = -1;      // the screen plane faces backwards
        return dashTex;
    }
    // GV60 extras: the centre screen shows the live minimap, a head-up display floats on the
    // windscreen, and the door screens show a rear camera rendered into a small texture.
    let hudCanvas, hudCtx, hudTex, mapTex, mirrorRT, mirrorCam, mirrorFrame = 0;
    // (the speed floating on the windscreen: the owner had it taken out, Dec 26 2026, so nothing asks
    // for this any more. Do not put it back unasked.)
    function hudTexture() {
        if (hudTex) return hudTex;
        hudCanvas = document.createElement('canvas'); hudCanvas.width = 384; hudCanvas.height = 128;
        hudCtx = hudCanvas.getContext('2d');
        hudTex = new THREE.CanvasTexture(hudCanvas); hudTex.center.set(0.5, 0.5); hudTex.repeat.x = -1;
        return hudTex;
    }
    function mapTexture() {
        if (mapTex) return mapTex;
        const c = document.getElementById('minimap'); if (!c) return null;
        mapTex = new THREE.CanvasTexture(c); mapTex.center.set(0.5, 0.5); mapTex.repeat.x = -1;
        return mapTex;
    }
    // The home screen beside the cluster, as in the owner's car: the time and date along the top
    // and a row of cards (EV range, the map, the destination, the phone, setup, 3D setup); the
    // map card shows the game's own little map (Dec 2026)
    let infoCanvas, infoCtx, infoTex, climateTex;
    function infoTexture() {
        if (infoTex) return infoTex;
        infoCanvas = document.createElement('canvas'); infoCanvas.width = 1024; infoCanvas.height = 320;
        infoCtx = infoCanvas.getContext('2d');
        infoTex = new THREE.CanvasTexture(infoCanvas); infoTex.center.set(0.5, 0.5); infoTex.repeat.x = -1;
        return infoTex;
    }
    // the climate panel: glossy black, AUTO / OFF, the fan, and the row of buttons under it (drawn once)
    function climateTexture() {
        if (climateTex) return climateTex;
        climateTex = Tex.textCanvas(1024, 226, (c, w, h) => {
            const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1a1c20'); gr.addColorStop(1, '#07080a');
            c.fillStyle = gr; c.fillRect(0, 0, w, h);
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = '#6fa8ff'; c.font = 'bold 30px Helvetica, Arial'; c.fillText('AUTO', 90, 50); c.fillText('OFF', 90, 100);
            c.strokeStyle = '#4a4f58'; c.lineWidth = 3; c.strokeRect(190, 25, 560, 105);
            c.fillStyle = '#d8dde4'; c.font = '600 44px Helvetica, Arial'; c.fillText('OFF', 470, 78);
            c.font = '24px Helvetica, Arial'; c.fillText('A/C', 560, 105); c.fillText('\u2744', 400, 105);
            c.fillStyle = '#6fa8ff'; c.font = 'bold 26px Helvetica, Arial';
            ['MAP', 'NAV', 'RADIO', 'MEDIA', '', 'SEEK', 'TRACK', '\u2605', 'SETUP'].forEach((t, i) => {
                const x = 70 + i * 110;
                c.strokeStyle = '#2c3037'; c.strokeRect(x - 50, 160, 100, 50);
                if (t) c.fillText(t, x, 186);
                else { c.fillStyle = '#e0303a'; c.beginPath(); c.moveTo(x, 166); c.lineTo(x + 22, 204); c.lineTo(x - 22, 204); c.fill(); c.fillStyle = '#6fa8ff'; }   // the hazard triangle
            });
            c.fillStyle = '#e0303a'; c.beginPath(); c.arc(930, 60, 10, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#6fa8ff'; c.beginPath(); c.arc(930, 110, 10, 0, Math.PI * 2); c.fill();
        });
        climateTex.center.set(0.5, 0.5); climateTex.repeat.x = -1;
        return climateTex;
    }
    // the back-up camera's guide lines: green, yellow and red, closing in toward the car
    let linesTex = null;
    function linesTexture() {
        if (linesTex) return linesTex;
        linesTex = Tex.textCanvas(1024, 320, (c, w, h) => {
            c.lineWidth = 8; c.lineCap = 'round';
            [['#3fd94e', 120, 190], ['#f5c400', 190, 250], ['#e0303a', 250, 310]].forEach(([col, y0, y1]) => {
                const at = (y) => 170 + (y - 120) * 0.9;
                c.strokeStyle = col; c.beginPath(); c.moveTo(512 - at(y0), y0); c.lineTo(512 - at(y1), y1); c.moveTo(512 + at(y0), y0); c.lineTo(512 + at(y1), y1);
                c.moveTo(512 - at(y0), y0); c.lineTo(512 - at(y0) + 40, y0); c.moveTo(512 + at(y0), y0); c.lineTo(512 + at(y0) - 40, y0); c.stroke();
            });
            c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 0, w, 44);
            c.fillStyle = '#ffffff'; c.font = '600 26px Helvetica, Arial'; c.textAlign = 'center'; c.fillText('CHECK SURROUNDINGS FOR SAFETY', w / 2, 30);
        });
        linesTex.center.set(0.5, 0.5); linesTex.repeat.x = -1;
        return linesTex;
    }
    // A click on the screens in the driver's seat presses what is under it: a card on the home
    // screen or a button on the climate panel (the owner: you could press all those buttons, Dec 2026)
    let camUntil = 0, clickHooked = false, homeMode = 'home';           // ('map': the map fills the home screen)
    // Escape on the map screen goes back to the cards (and goes no further, so the menu does not open)
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && homeMode === 'map' && C.view === 'cockpit') { homeMode = 'home'; e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    const rayc = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const press = (id) => { const el = document.getElementById(id); if (el) el.click(); };
    function homeCard(i) {
        const pct = window.Battery ? Battery.level : 47;
        if (i === 0) UI.toast('Battery ' + Math.floor(pct) + '%, range ' + (window.Battery ? Battery.range() : 129) + ' mi. ' + (window.Battery && Battery.charging ? 'Charging. ' : 'Charging stations are next to the police station in every city and town. ') + (C.trip || 0).toFixed(1) + ' mi on this trip.', 4000);
        else if (i === 1) { homeMode = 'map'; UI.toast('The map is on the screen. HOME (or Esc) goes back.', 2500); }
        else if (i === 2) press('map-btn');
        else if (i === 3) press('music-btn');
        else if (i === 4) UI.toast('Setup: SETTINGS is on the start menu (Esc).', 3000);
        else if (i === 5) {
            // the Camera card goes round: the front camera, the back camera, off
            const now = performance.now(), showing = camUntil > now ? camPick : frontAuto ? 'front' : null;
            if (!showing) { camPick = 'front'; camUntil = now + 15000; UI.toast('Front camera', 2000); }
            else if (showing === 'front') { camPick = 'rear'; camUntil = now + 15000; frontAuto = false; UI.toast('Back camera', 2000); }
            else { camUntil = 0; frontAuto = false; UI.toast('Camera off', 2000); }
        }
    }
    function climateButton(i, x) {
        if (x > 880) return;
        if (i === 0 || i === 1) press('map-btn');
        else if (i === 2 || i === 3 || i === 5 || i === 6) press('music-btn');
        else if (i === 4 && window.Features && Features.setSignal) Features.setSignal('hazard');
        else if (i === 7 || i === 8) UI.toast('SETTINGS is on the start menu (Esc).', 3000);
    }
    function cockpitClick(ev) {
        const I = C.interior; if (C.view !== 'cockpit' || !I || !I.visible || !camera) return;
        const r = ev.target.getBoundingClientRect();
        ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        rayc.setFromCamera(ndc, camera);
        const u = I.userData, hit = rayc.intersectObjects([u.homeScreen, u.climate].filter(Boolean), false)[0];
        if (!hit || !hit.uv) return;
        const x = (1 - hit.uv.x) * 1024, y = (1 - hit.uv.y);                 // (the screens are seen from behind: their pictures are flipped)
        if (hit.object === u.homeScreen && homeMode === 'map') { if (x < 300) homeMode = 'home'; else press('map-btn'); }
        else if (hit.object === u.homeScreen) { const i = Math.floor((x - 312) / 118); if (i >= 0 && i < 6 && x - 312 - i * 118 < 108 && y > 0.24) homeCard(i); }
        else if (y > 0.68) climateButton(Math.round((x - 70) / 110), x);
    }
    function mirrorTexture() {
        if (mirrorRT) return mirrorRT.texture;
        mirrorRT = new THREE.WebGLRenderTarget(256, 128);
        mirrorCam = new THREE.PerspectiveCamera(55, 2, 0.5, 400); mirrorCam.updateProjectionMatrix();
        return mirrorRT.texture;
    }
    // The front camera (the owner asked, Dec 26 2026: a front view on the screen as in his Genesis,
    // switched from the screen, or by itself after backing up until the car passes 15 mph). It
    // looks ahead from the nose, low down, as a parking camera does. Its picture is turned over
    // left to right, because the screen is seen from behind (the back camera's is a mirror image
    // on purpose, as in a real car).
    let frontRT = null, frontCam = null, camPick = 'rear', frontAuto = false, wasReversing = false;
    const FRONT_CAM_OFF = 15;             // mph
    function frontTexture() {
        if (frontRT) return frontRT.texture;
        frontRT = new THREE.WebGLRenderTarget(256, 128);
        frontRT.texture.wrapS = THREE.RepeatWrapping; frontRT.texture.repeat.x = -1; frontRT.texture.offset.x = 1;
        frontCam = new THREE.PerspectiveCamera(78, 2, 0.3, 400); frontCam.updateProjectionMatrix();
        return frontRT.texture;
    }
    C.boost = { active: 0, cooldown: 0 };
    // Boost was taken out at the owner's request (Dec 25 2026): no button, no B key. `C.boost`
    // stays at nothing, so the code that asks about it goes on working. Do not add it back unasked.
    C.boostStart = function () {};
    let wipe = 0;                         // where the wipers are in their sweep, 0..1
    // The car switched off (the owner asked, Dec 31 2026: a key that makes the screens go black and
    // stops the wipers dead, in the middle of the glass if that is where they are). O in the car:
    // every screen in the cabin is black, the wipers stay exactly where they were, and there is no
    // power to the wheels until O switches it on again. A new car starts switched on.
    C.off = false;
    C.power = function () {
        C.off = !C.off; dashFrame = 0;
        return C.off ? 'The car is off. Press O to switch it on again.' : 'The car is on.';
    };
    const WIPE_TIME = [1.2, 2.0, 1.2, 0.65];   // seconds a sweep: by themselves in rain, then speeds 1, 2, 3
    C.wipers = 0;                         // 0 = by themselves when it rains, 1..3 = on at that speed
    // the WIPERS side button: AUTO, 1, 2, 3 and round again
    C.nextWipers = function () {
        C.wipers = (C.wipers + 1) % 4;
        const b = document.getElementById('wipers-btn'); if (b) b.textContent = C.wipers ? 'WIPERS: ' + C.wipers : 'WIPERS: AUTO';
        UI.toast(C.wipers ? 'Wipers on, speed ' + C.wipers + (C.view === 'cockpit' ? '' : ' (press C to see them from inside)') : 'Wipers go by themselves when it rains', 2200);
    };
    function updateCockpitExtras(dt) {
        if (C.boost.active > 0) C.boost.active = Math.max(0, C.boost.active - dt);
        if (C.boost.cooldown > 0) C.boost.cooldown = Math.max(0, C.boost.cooldown - dt);
        C.trip = (C.trip || 0) + C.mph * dt / 3600 * Real.k(C.body.position.x, C.body.position.z);      // (real miles, config.js `Real`)
        C.tripTime = (C.tripTime || 0) + dt;     // (the cluster's Current Trip)
        const I = C.interior; if (!I || !I.visible) return;
        const u = I.userData, b = C.body;
        if (!clickHooked && window.game && game.renderer) { clickHooked = true; const el = game.renderer.domElement; el.addEventListener('pointerdown', cockpitClick); el.addEventListener('pointerdown', lookDown); window.addEventListener('pointermove', lookMove); window.addEventListener('pointerup', lookUp); window.addEventListener('pointercancel', lookUp); window.addEventListener('blur', lookUp); el.addEventListener('wheel', lookWheel, { passive: false }); }
        // the back-up camera on the home screen while reversing, or for a while after its card is pressed
        if (u.homeScreen && mirrorRT && infoTex) {
            // (after backing up the front camera stays on until the car has passed 15 mph)
            if (wasReversing && !C.reversing) frontAuto = true;
            if (C.reversing || C.mph > FRONT_CAM_OFF) frontAuto = false;
            wasReversing = C.reversing;
            const picked = camUntil > performance.now() ? camPick : null;
            const cam = C.reversing ? 'rear' : picked || (frontAuto ? 'front' : null);
            const want = C.off ? infoTex : cam === 'rear' ? mirrorRT.texture : cam === 'front' ? frontTexture() : infoTex;
            if (u.homeScreen.material.map !== want) { u.homeScreen.material.map = want; u.homeScreen.material.needsUpdate = true; }
            if (u.camLines) u.camLines.visible = cam === 'rear' && !C.off;
            C.frontCamOn = cam === 'front';
        }
        if (u.crystal) { const want = (C.mph < 1 && !keys.fwd && !keys.back) ? 0 : Math.PI; u.crystal.rotation.x += (want - u.crystal.rotation.x) * Math.min(1, dt * 4); }
        if (u.boostBtn) u.boostBtn.material.color.setHex(C.boost.active > 0 ? (Math.floor(performance.now() / 150) % 2 ? 0xff5566 : 0x7a0010) : C.boost.cooldown > 0 ? 0x5a1a20 : 0x8fa3b8);
        if (u.steeringWheelSpin) u.steeringWheelSpin.rotation.z = steer * 2.5;
        // (switched off: the climate panel and the door mirrors' screens are black too)
        const lit = C.off ? 0 : 1;
        if (u.climate) u.climate.material.color.setScalar(lit);
        if (u.mirrors) u.mirrors.forEach(m => { if (m.material.map) m.material.color.setScalar(lit); });
        // the wipers: by themselves (C.wipers 0) they go while it rains, up the glass and back
        // every 1.2 s; the WIPERS button sets them going at speed 1, 2 or 3 whatever the weather.
        // Turned off, or when the rain stops, they finish the sweep they are on and lie down
        if (u.wipers) {
            const wet = C.wipers > 0 || (!!window.Sky && (Sky.rain > 0.1 || Sky.snow > 0.15));
            if (C.off) { /* switched off: they stay where they are */ }
            else if (wet || wipe > 0) { wipe += dt / WIPE_TIME[C.wipers || 0]; if (wipe >= 1) wipe = wet ? wipe - 1 : 0; }
            const up = 0.5 - 0.5 * Math.cos(wipe * Math.PI * 2);                // 0 lying down .. 1 upright
            u.wipers.forEach(w => { w.rotation.z = 1.5 - 1.62 * up; });
            C.wipeUp = up;                                                      // (features.js wipes the drops off the glass by it)
        }
        // the driver's arms: each sleeve runs from its elbow (low, either side of the wheel, just
        // in front of the eye) to its hand, wherever the wheel has turned it
        if (u.arms && u.steeringWheelSpin) {
            const hub = u.steeringWheelSpin.parent.position;
            u.arms.forEach(a => {
                a.hand.getWorldPosition(tmpV); I.worldToLocal(tmpV);
                a.arm.position.set(hub.x + a.side * 0.27, hub.y - 0.2, hub.z - 0.38);
                tmpV.sub(a.arm.position);
                a.arm.scale.z = tmpV.length();
                a.arm.quaternion.setFromUnitVectors(armAxis, tmpV.normalize());
            });
        }
        if (C.group.userData.lidar) C.group.userData.lidar.rotation.y += dt * 8;
        if (u.ambient && window.Sky) u.ambient.material.color.setHex(Sky.night > 0.5 ? 0x9fd8ff : (C.data && C.data.color) || 0x00d9ff);
        if (mirrorRT && window.game && mirrorFrame++ % 4 === 0) {
            const r = game.renderer;
            tmpQ.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
            mirrorCam.position.set(0, 1.25, -0.6).applyQuaternion(tmpQ).add(b.position);
            camLook.set(0, 0.9, -60).applyQuaternion(tmpQ).add(b.position); mirrorCam.lookAt(camLook);
            I.visible = false;
            const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
            r.setRenderTarget(mirrorRT); r.render(scene, mirrorCam); r.setRenderTarget(null);
            r.shadowMap.autoUpdate = sm; I.visible = true;
        }
        // the front camera's picture, only while it is on the screen
        if (C.frontCamOn && frontRT && window.game && mirrorFrame % 4 === 2) {
            const r = game.renderer;
            tmpQ.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
            frontCam.position.set(0, 0.75, 2.3).applyQuaternion(tmpQ).add(b.position);
            camLook.set(0, 0.1, 14).applyQuaternion(tmpQ).add(b.position); frontCam.lookAt(camLook);
            I.visible = false;
            const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
            r.setRenderTarget(frontRT); r.render(scene, frontCam); r.setRenderTarget(null);
            r.shadowMap.autoUpdate = sm; I.visible = true;
        }
    }
    function drawDash() {
        if (!dashCtx || C.view !== 'cockpit' || dashFrame++ % 6) return;
        if (mapTex) mapTex.needsUpdate = true;
        if (hudCtx) {
            const hc = hudCtx, HW = hudCanvas.width, HH = hudCanvas.height;
            hc.clearRect(0, 0, HW, HH); hc.textAlign = 'center'; hc.textBaseline = 'middle';
            hc.fillStyle = 'rgba(120, 230, 255, 0.9)'; hc.font = 'bold 72px Helvetica, Arial, sans-serif'; hc.fillText(Math.round(C.mph), HW * 0.32, HH * 0.45);
            hc.font = '600 20px Helvetica, Arial, sans-serif'; hc.fillText('MPH', HW * 0.32, HH * 0.85);
            hc.fillStyle = 'rgba(255,255,255,0.85)'; hc.font = 'bold 26px Helvetica, Arial, sans-serif'; hc.fillText('LIMIT ' + (window.UI ? UI.limit : 65), HW * 0.72, HH * 0.35);
            if (C.boost.active > 0) { hc.fillStyle = '#ff5566'; hc.fillText('BOOST ' + Math.ceil(C.boost.active) + 's', HW * 0.72, HH * 0.72); }
            else { hc.fillStyle = 'rgba(120,230,255,0.7)'; hc.font = '600 18px Helvetica, Arial, sans-serif'; hc.fillText(CFG.GEARS[C.gear].name + '  ·  ' + Math.round(C.mph) + ' mph', HW * 0.72, HH * 0.72); }
            hudTex.needsUpdate = true;
        }
        drawCluster(dashCtx, dashCanvas.width, dashCanvas.height);
        if (infoCtx) { drawHome(infoCtx, infoCanvas.width, infoCanvas.height); infoTex.needsUpdate = true; }
        dashTex.needsUpdate = true;
    }

    // ---- the cluster and the home screen, drawn like the owner's own car (his photos, Dec 2026) ----
    const FONT = (w, px) => w + ' ' + px + 'px Helvetica, Arial, sans-serif';
    // the sky and snowy hills behind everything
    // the colours: by day pale like the photos, at night dark like the real car's night screens
    // (the owner saw both screens go white: the shaders' glow takes anything near white, and at
    // night it is stronger, Dec 2026)
    let K = null;
    function palette() {
        const night = window.Sky ? Sky.night > 0.5 : false;
        K = night ? { sky: ['#0b1426', '#17243d', '#1e2638'], hill: 'rgba(52,60,84,0.95)', disc: 'rgba(255,255,255,0.08)', ring: 'rgba(160,180,220,0.5)', num: '#9aa6c0', text: '#d6dcea', sub: '#8e98ae', card: 'rgba(30,36,52,0.9)', page: '#141a28', tile: '#232a3a', title: '#e6e9f2' }
                  : { sky: ['#5f97d2', '#b6c8e6', '#d9d3e6'], hill: 'rgba(222,218,232,0.95)', disc: 'rgba(255,255,255,0.3)', ring: 'rgba(255,255,255,0.7)', num: '#5f6779', text: '#1c2230', sub: '#4a5162', card: 'rgba(240,240,246,0.85)', page: '#dddbe6', tile: '#ececf2', title: '#2a3040' };
    }
    function backdrop(c, W, H, x0, x1) {
        const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, K.sky[0]); sky.addColorStop(0.42, K.sky[1]); sky.addColorStop(1, K.sky[2]);
        c.fillStyle = sky; c.fillRect(x0, 0, x1 - x0, H);
        c.fillStyle = K.hill; c.beginPath(); c.moveTo(x0, H);
        for (let x = x0; x <= x1; x += 16) c.lineTo(x, H * (0.5 + 0.06 * Math.sin(x * 0.011) + 0.04 * Math.sin(x * 0.031 + 1)));
        c.lineTo(x1, H); c.fill();
    }
    // a round dial: a pale glass disc, ticks, numbers and the teal needle at angle `a`
    function dial(c, cx, cy, r, labels, a) {
        c.fillStyle = K.disc; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = K.ring; c.lineWidth = 3; c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.arc(cx, cy, r * 0.5, 0, Math.PI * 2); c.fill();
        labels.forEach(([text, t]) => {
            const an = Math.PI * 0.75 + t * Math.PI * 1.5;
            c.strokeStyle = 'rgba(110,118,135,0.8)'; c.lineWidth = 3; c.beginPath();
            c.moveTo(cx + Math.cos(an) * r * 0.92, cy + Math.sin(an) * r * 0.92); c.lineTo(cx + Math.cos(an) * r * 0.99, cy + Math.sin(an) * r * 0.99); c.stroke();
            if (text) { c.fillStyle = K.num; c.font = FONT('500', 30); c.fillText(text, cx + Math.cos(an) * r * 0.76, cy + Math.sin(an) * r * 0.76); }
        });
        c.strokeStyle = 'rgba(63,217,192,0.35)'; c.lineWidth = 12; c.beginPath(); c.moveTo(cx - Math.cos(a) * r * 0.2, cy - Math.sin(a) * r * 0.2); c.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); c.stroke();
        c.strokeStyle = '#3fd9c0'; c.lineWidth = 5; c.stroke();
    }
    function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function drawCluster(c, W, H) {
        if (C.off) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return; }
        palette(); backdrop(c, W, H, 0, W);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        const mph = Math.min(160, Math.max(0, C.mph)), PI = Math.PI;
        // the speedometer on the left, 0 to 160
        const ticks = []; for (let v = 0; v <= 160; v += 20) ticks.push([String(v), v / 160]);
        dial(c, 190, 160, 125, ticks, PI * 0.75 + mph / 160 * PI * 1.5);
        c.fillStyle = '#7a8192'; c.font = FONT('500', 22); c.fillText('MPH', 190, 205);
        // the battery and the range (it runs down as you drive, from the owner's 47% and 129 mi)
        const pct = window.Battery ? Battery.level : 47, range = window.Battery ? Battery.range() : 129;
        c.fillStyle = K.sub; c.font = FONT('500', 40); c.fillText('\u26A1 ' + range, 190, 255); c.font = FONT('500', 20); c.fillText('mi', 190, 285);
        c.fillStyle = '#9aa2b0'; c.fillRect(22, 272, 60, 20); c.fillStyle = pct < 15 ? '#e0303a' : '#21b56a'; c.fillRect(22, 272, 60 * pct / 100, 20);
        if (window.Battery && Battery.charging) { c.fillStyle = '#21b56a'; c.font = FONT('bold', 24); c.fillText('\u26A1 CHARGING  ' + (Battery.power || 0) + ' kW  ' + Battery.minutesLeft() + ' min', 512, 30); }
        c.textAlign = 'left'; c.fillStyle = K.sub; c.font = FONT('500', 24); c.fillText(Math.round(pct) + '%', 88, 283); c.textAlign = 'center';
        // the gear, the belts, the lights and the speed limit
        const gearL = C.mph < 1 && !keys.fwd && !keys.back ? 'P' : keys.back && !keys.fwd ? 'R' : 'D';
        c.fillStyle = '#ffffff'; roundRect(c, 312, 26, 50, 54, 8); c.fill();
        c.fillStyle = '#1c2230'; c.font = FONT('bold', 42); c.fillText(gearL, 337, 55);
        const night = window.Sky ? Sky.night > 0.5 : false;
        c.fillStyle = night ? '#3fd94e' : 'rgba(63,217,78,0.55)'; c.font = FONT('bold', 30); c.fillText('\u2600  \u25D6\u2261', 512, 30);
        c.fillStyle = '#ffffff'; c.fillRect(346, 128, 54, 70); c.strokeStyle = '#1c2230'; c.lineWidth = 2; c.strokeRect(349, 131, 48, 64);
        c.fillStyle = '#1c2230'; c.font = FONT('bold', 11); c.fillText('SPEED', 373, 143); c.fillText('LIMIT', 373, 156);
        c.font = FONT('bold', 24); c.fillText(window.UI && UI.limit ? UI.limit : '---', 373, 180);
        // the Current Trip card in the middle
        c.fillStyle = K.card; roundRect(c, 400, 62, 224, 214, 14); c.fill();
        c.fillStyle = K.title; c.font = FONT('600', 26); c.fillText('Current Trip', 512, 92);
        const t = C.tripTime || 0, mins = Math.floor(t / 60);
        [['Trip', (C.trip || 0).toFixed(1), 'mi'], ['Timer', Math.floor(mins / 60) + ':' + String(mins % 60).padStart(2, '0'), 'h:m'], ['Avg.', C.trip > 0.05 ? (3.4 + 0.4 * Math.sin(t / 50)).toFixed(1) : '0.0', 'mi/kWh']].forEach(([k, v, u], i) => {
            const y = 135 + i * 40;
            c.textAlign = 'left'; c.fillStyle = K.sub; c.font = FONT('500', 22); c.fillText(k, 418, y);
            c.textAlign = 'right'; c.fillStyle = K.text; c.font = FONT('500', 30); c.fillText(v, 572, y); c.font = FONT('500', 14); c.fillText(u, 612, y + 4);
        });
        c.textAlign = 'center'; c.fillStyle = '#c5ccd8'; c.fillRect(424, 250, 176, 6); c.fillStyle = '#3fd9c0'; c.fillRect(424, 250, Math.min(176, 6 + mph * 1.1), 6);
        // the power meter on the right: OFF, charging below the rest point, POWER above it
        // (the needle follows the pedal: a little press, a little power; held down, it climbs as the pedal goes down;
        // boost to the end; braking swings it back past the rest point, charging. It moves smoothly, never jumps)
        const want = C.boost && C.boost.active > 0 ? 1 : C.throttle > 0 && C.gear !== 0 ? 0.1 + 0.75 * (C.pedal || 0) : keys.back && C.mph > 2 ? -0.5 : 0;
        C.powerNeedle = (C.powerNeedle || 0) + (want - (C.powerNeedle || 0)) * 0.35;
        const p = C.powerNeedle;
        dial(c, 834, 160, 125, [['', 0], ['', 0.25], ['', 0.5], ['', 0.75], ['', 1]], PI * 1.2 + p * PI * 0.85);
        c.strokeStyle = 'rgba(90,98,115,0.7)'; c.lineWidth = 10; c.beginPath(); c.arc(834, 160, 104, PI * 0.8, PI * 2.2); c.stroke();
        c.fillStyle = '#6a7284'; c.font = FONT('600', 20);
        c.save(); c.translate(760, 205); c.rotate(PI * 0.3); c.fillText('OFF', 0, 0); c.restore();
        c.save(); c.translate(905, 205); c.rotate(-PI * 0.3); c.fillText('POWER', 0, 0); c.restore();
        // along the bottom: ECO, the temperature and the odometer
        c.fillStyle = '#2f7fe0'; c.font = FONT('600', 22); c.fillText(C.boost && C.boost.active > 0 ? 'SPORT' : 'ECO', 330, 262);
        const temp = Math.round(47 + 16 * (1 - (window.Sky ? Sky.night : 0)));
        c.fillStyle = K.sub; c.font = FONT('500', 24); c.fillText(temp + '\u00B0F', 380, 288);
        c.fillText(Math.floor(12881 + (C.trip || 0)) + ' mi', 880, 285);
    }
    // the home screen: the time and date, and the cards
    function drawHome(c, W, H) {
        if (C.off) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return; }
        palette();
        if (homeMode === 'map') { drawMapScreen(c, W, H); return; }
        backdrop(c, W, H, 0, 300);
        c.fillStyle = K.page; c.fillRect(300, 0, W - 300, H);
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = '#ffffff'; c.font = FONT('500', 44); c.fillText(window.Sky ? Sky.clockText().replace(' ', '') : '', 40, 40);
        c.fillStyle = K.title; c.font = FONT('500', 24);
        c.fillText(new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), 680, 32);
        c.fillText('\u2302   \u2261', 330, 34);
        const pin = window.SelfDrive && SelfDrive.pin, me = C.body ? C.body.position : null;
        const range = window.Battery ? Battery.range() : 129;
        const cards = [
            ['EV', 'Range ' + range + ' mi', (x, y, w, h) => { const gr = c.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#9fd36a'); gr.addColorStop(1, '#4f8a2e'); c.fillStyle = gr; c.fillRect(x, y, w, h);
                c.fillStyle = 'rgba(255,255,220,0.9)'; c.beginPath(); c.arc(x + w / 2, y + h * 0.45, 26, 0, Math.PI * 2); c.fill(); c.fillStyle = '#3c8a2a'; c.fillRect(x + w / 2 - 3, y + h * 0.4, 6, 22); }],
            ['Map', me && window.World ? World.areaAt(me) : '', (x, y, w, h) => { c.fillStyle = K.page; c.fillRect(x, y, w, h); if (me && window.Minimap) Minimap.carMap(c, x, y, w, h, me, C.yaw(), 150); }],
            ['Destination', pin ? pin.label : '', (x, y, w, h) => { c.fillStyle = '#8a8f98'; c.fillRect(x, y, w, h); c.fillStyle = '#20242c'; c.fillRect(x + w / 2 - 3, y + 24, 6, 40); c.beginPath(); c.arc(x + w / 2, y + 24, 9, 0, Math.PI * 2); c.fill(); }],
            ['Music', '', (x, y, w, h) => { c.fillStyle = '#6b707a'; c.fillRect(x, y, w, h); c.strokeStyle = '#fff'; c.lineWidth = 4; roundRect(c, x + w / 2 - 22, y + h / 2 - 22, 44, 44, 10); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x + w / 2 - 6, y + h / 2 - 11); c.lineTo(x + w / 2 + 11, y + h / 2); c.lineTo(x + w / 2 - 6, y + h / 2 + 11); c.fill(); }],
            ['Setup', '', (x, y, w, h) => { c.fillStyle = '#5a5e66'; c.fillRect(x, y, w, h); c.strokeStyle = '#d0d3d8'; c.lineWidth = 8; c.beginPath(); c.arc(x + w / 2, y + h / 2, 20, 0, Math.PI * 2); c.stroke(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; c.beginPath(); c.moveTo(x + w / 2 + Math.cos(a) * 20, y + h / 2 + Math.sin(a) * 20); c.lineTo(x + w / 2 + Math.cos(a) * 30, y + h / 2 + Math.sin(a) * 30); c.stroke(); } }],
            ['Camera', '', (x, y, w, h) => { c.fillStyle = '#f4f4f7'; c.fillRect(x, y, w, h); c.fillStyle = '#ffffff'; c.strokeStyle = '#9aa0aa'; c.lineWidth = 2; roundRect(c, x + 18, y + h / 2 - 8, w - 36, 22, 8); c.fill(); c.stroke(); c.fillStyle = '#c03040'; c.fillRect(x + w - 26, y + h / 2, 6, 5); }]
        ];
        cards.forEach(([name, sub, art], i) => {
            const x = 312 + i * 118, y = 78, w = 108, h = 224, top = 116;
            c.save(); roundRect(c, x, y, w, h, 8); c.clip();
            c.fillStyle = i === 0 ? '#d45a5a' : K.tile; c.fillRect(x, y, w, h);
            art(x, y, w, top);
            c.fillStyle = i === 0 ? '#ffffff' : K.title; c.textAlign = 'left'; c.font = FONT('500', 20); c.fillText(name, x + 8, y + top + 26);
            c.fillStyle = i === 0 ? '#ffffff' : K.sub; c.font = FONT('500', 14);
            String(sub).split(' ').reduce((lines, word) => { const l = lines[lines.length - 1]; if ((l + ' ' + word).length > 13) lines.push(word); else lines[lines.length - 1] = (l ? l + ' ' : '') + word; return lines; }, ['']).slice(0, 3)
                .forEach((line, k) => c.fillText(line, x + 8, y + top + 62 + k * 18));
            c.restore();
        });
    }

    // the map screen: the game's map as big as the screen allows, and on the left the time, where
    // you are, the sat-nav's next step and the HOME button
    function drawMapScreen(c, W, H) {
        c.fillStyle = K.page; c.fillRect(0, 0, W, H);
        const me = C.body ? C.body.position : null;
        // the dark blue map with the way to the address (minimap.js `carMap`), on all the screen right of the words
        if (me && window.Minimap) Minimap.carMap(c, 306, 6, W - 312, H - 12, me, C.yaw(), 150);
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = K.title; c.font = FONT('500', 40); c.fillText(window.Sky ? Sky.clockText().replace(' ', '') : '', 24, 40);
        c.font = FONT('600', 22); c.fillText(me && window.World ? World.areaAt(me) : '', 24, 96);
        const nav = window.Nav && Nav.route ? Nav.route.text : (window.SelfDrive && SelfDrive.pin ? SelfDrive.pin.label : 'No destination set');
        c.fillStyle = K.sub; c.font = FONT('500', 17);
        String(nav).split(' ').reduce((lines, w) => { const l = lines[lines.length - 1]; if ((l + ' ' + w).length > 26) lines.push(w); else lines[lines.length - 1] = (l ? l + ' ' : '') + w; return lines; }, ['']).slice(0, 4)
            .forEach((line, k) => c.fillText(line, 24, 134 + k * 22));
        c.fillStyle = '#2f7fe0'; roundRect(c, 24, 236, 250, 62, 12); c.fill();
        c.fillStyle = '#ffffff'; c.font = FONT('bold', 30); c.textAlign = 'center'; c.fillText('\u2302 HOME', 149, 268);
    }

    // Put the car back on the nearest built road, upright, facing along it (R key, and
    // automatically after a few seconds stuck or on its side).
    C.reset = function (quiet) {
        if (!C.body) return;
        const pos = C.body.position;
        let best = null, bd = Infinity;
        Road.all.forEach(r => { if (!Object.keys(r.chunks).length) return; const n = Road.nearest(r, pos); if (n.dist < bd) { bd = n.dist; best = { r, n }; } });
        if (!best) return;
        const r = best.r, f = best.n.frame;
        const yaw = C.yaw(), fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const dir = (fwd.dot(f.tan) >= 0 || !r.typeDef.twoWay) ? 1 : -1;
        const lanes = r.lanes.filter(l => l.dir === dir);
        const lane = lanes[Math.min(lanes.length - 1, Math.floor(lanes.length / 2))] || r.lanes[0];
        const at = Road.at(r, best.n.s, lane.offset);
        const tan = at.tan.clone().multiplyScalar(dir);
        C.teleport(at.p.x, at.p.y + 1.2, at.p.z, Road.yawOf(tan));
        C.stuckTimer = 0; C.cruise = null;
        if (!quiet && window.UI) UI.toast('Back on the road');
    };
    C.stuckTimer = 0;
    // Drift mode of a wife at the wheel (selfdrive.js `S.slide`): the car is shown turned a little
    // about its middle, nose into the lane change, wheels and all. Only the picture: the physics
    // body drives straight on. Not in the view from inside, whose cabin is not turned.
    let slideNow = 0;
    const slideQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
    function slideLook(dt, b) {
        const want = (window.SelfDrive && SelfDrive.active && C.view !== 'cockpit' && SelfDrive.slide) || 0;
        slideNow += (want - slideNow) * Math.min(1, dt * 4);
        if (Math.abs(slideNow) < 0.004) return;
        slideQ.setFromAxisAngle(UP, slideNow);
        C.group.quaternion.premultiply(slideQ);
        C.wheels.forEach(w => { w.position.sub(b.position).applyQuaternion(slideQ).add(b.position); w.quaternion.premultiply(slideQ); });
    }
    function watchStuck(dt) {
        const b = C.body;
        tmpQ.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
        tmpV.set(0, 1, 0).applyQuaternion(tmpQ);
        const onSide = tmpV.y < 0.86;                      // leaning more than ~30 degrees
        const pushingButStill = keys.fwd && C.mph < 2 && !(window.Battery && Battery.empty());   // (an empty battery is not being stuck)
        const fallen = b.position.y < Terrain.height(b.position.x, b.position.z) - 3;
        if (onSide || pushingButStill || fallen) C.stuckTimer += dt; else C.stuckTimer = 0;
        if (C.stuckTimer > 4 || fallen && C.stuckTimer > 1) C.reset();
    }

    C.gearUp = function () { if (C.gear < CFG.GEARS.length - 1) C.gear++; C.manualTimer = 4; };
    C.gearDown = function () { if (C.gear > 1) C.gear--; C.manualTimer = 4; };   // (never down into R: see the gear stick below)
    // C cycles the camera: behind the car, the driver's seat, in front of the car looking back at it
    // ---- looking round from inside (the owner asked, Dec 31 2026: a button to look around, at who
    // sits beside you and at the back seat, and to zoom, with the car still moving). `C.look` is
    // where the head is turned now and where it is turning to (yaw: left is +, pitch: up is +) and
    // the zoom. The LOOK button goes round four set looks, a drag on the picture turns the head
    // freely, the mouse wheel and the ZOOM button zoom. The car drives on as it was.
    const LOOKS = [['AHEAD', 0, 0], ['LEFT', 1.3, 0], ['BESIDE YOU', -1.25, -0.1], ['BACK SEAT', -2.7, -0.16]];
    C.look = { yaw: 0, pitch: 0, zoom: 1, toYaw: 0, toPitch: 0, toZoom: 1, at: 0 };
    const lookButtons = () => {
        const a = document.getElementById('look-btn'), z = document.getElementById('zoom-btn');
        if (a) a.textContent = 'LOOK: ' + LOOKS[C.look.at][0];
        if (z) z.textContent = 'ZOOM: ' + Math.round(C.look.toZoom) + 'x';
    };
    const lookAhead = () => { const L = C.look; L.at = 0; L.toYaw = L.toPitch = 0; L.toZoom = 1; lookButtons(); };
    C.lookNext = function () {
        const L = C.look;
        if (C.view !== 'cockpit') { C.view = 'cockpit'; L.at = 1; } else L.at = (L.at + 1) % LOOKS.length;   // (from outside: get in and look left first)
        L.toYaw = LOOKS[L.at][1]; L.toPitch = LOOKS[L.at][2];
        lookButtons();
        return L.at ? 'Looking ' + (L.at === 3 ? 'at the back seat' : L.at === 2 ? 'at the seat beside you' : 'left') + '. Drag the picture to look anywhere.' : 'Looking ahead';
    };
    C.zoomNext = function () {
        const L = C.look;
        if (C.view !== 'cockpit') C.view = 'cockpit';
        L.toZoom = L.toZoom >= 2.5 ? 1 : Math.round(L.toZoom) + 1;
        lookButtons();
        return 'Zoom ' + L.toZoom + 'x';
    };
    // (a drag on the picture turns the head; the wheel zooms)
    let dragFrom = null;
    function lookDown(e) { if (C.view === 'cockpit') dragFrom = { x: e.clientX, y: e.clientY, yaw: C.look.toYaw, pitch: C.look.toPitch, moved: false }; }
    function lookMove(e) {
        if (!dragFrom || C.view !== 'cockpit') return;
        if (!(e.buttons & 1) && e.pointerType !== 'touch') { dragFrom = null; return; }   // (the button was let go somewhere we were not told of: without this the head went on following the mouse, and the owner was left staring down at the wheel)
        const dx = e.clientX - dragFrom.x, dy = e.clientY - dragFrom.y;
        if (!dragFrom.moved && Math.hypot(dx, dy) < 6) return;
        dragFrom.moved = true;
        const L = C.look, k = 0.006 / L.toZoom;
        L.toYaw = Math.max(-2.9, Math.min(2.9, dragFrom.yaw + dx * k));            // (drag the picture right and the head turns left, as if pulling the view)
        L.toPitch = Math.max(-0.6, Math.min(0.6, dragFrom.pitch + dy * k));
    }
    function lookUp() { dragFrom = null; }
    function lookWheel(e) {
        if (C.view !== 'cockpit') return;
        C.look.toZoom = Math.max(1, Math.min(3, C.look.toZoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        lookButtons(); e.preventDefault();
    }
    C.toggleView = function () { lookAhead(); C.view = C.view === 'chase' ? 'cockpit' : C.view === 'cockpit' ? 'front' : 'chase'; };

    C.teleport = function (x, y, z, yaw) {
        const b = C.body; if (!b) return;
        b.position.set(x, y, z); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
        b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw || 0);
        camPos.set(x, y + 6, z - 14);
    };

    // The parking brake (the owner: a car left on a sloping drive slid away while he stood by
    // it). Braked wheels alone do not hold a raycast car on a slope: it creeps sideways. So a
    // car you have got out of is let settle for a moment and then simply kept where it stands,
    // put back there every frame, until you get in again. If something else moves it (the
    // garage, a teleport, a new car) it settles again where it was put.
    // It holds in the seat as well: stopped, right way up on its wheels, with no key down and
    // nothing else driving (`resting`), the car crept a metre in ten seconds on a hill. There it
    // only takes hold once the car really is still (`onlyStill`), and any key lets go.
    let hold = null, settled = 0, waited = 0;
    function parkingBrake(b, dt, onlyStill) {
        if (hold && (hold.body !== b || b.position.distanceTo(hold.p) > 0.3)) { hold = null; settled = waited = 0; }
        if (!hold) {
            settled = b.velocity.length() < 0.4 ? settled + dt : 0; waited += dt;
            if (settled > (onlyStill ? 0.4 : 0.25) || (!onlyStill && waited > 1.5)) hold = { body: b, p: b.position.clone(), q: b.quaternion.clone() };
            return;
        }
        b.position.copy(hold.p); b.quaternion.copy(hold.q);
        b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    }

    function resting(b, v) {
        if (keys.fwd || keys.back || keys.left || keys.right || keys.drift || C.cruise || C.assistReverse || C.boost.active > 0 || (window.Wheel && Wheel.busy())) return false;
        const q = b.quaternion; if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.7) return false;     // on its side or its roof: leave it to right itself
        let down = 0; for (let i = 0; i < 4; i++) if (v.wheelInfos[i].raycastResult.hasHit) down++;
        return down >= 3;
    }

    C.update = function (dt) {
        const b = C.body, v = C.vehicle, d = C.data, t = C.tuning;
        if (!b) return;
        if (C.handsOff) keys.fwd = keys.back = keys.left = keys.right = keys.drift = false;   // a passenger in an Uber: the driving keys do nothing
        // a real wheel, pedals and gear stick (wheel.js), on top of the keys
        const wh = !C.handsOff && window.Wheel ? Wheel.read() : null;
        const kFwd = keys.fwd || !!(wh && wh.gas > 0), kBack = keys.back || !!(wh && wh.brake > 0);
        if (C.frozen) {                              // riding the train: Train moves the body + camera
            for (let i = 0; i < 4; i++) { v.applyEngineForce(0, i); v.setBrake(50, i); }
            C.group.position.copy(b.position); C.group.quaternion.copy(b.quaternion);
            for (let i = 0; i < 4; i++) { v.updateWheelTransform(i); const tr = v.wheelInfos[i].worldTransform; C.wheels[i].position.copy(tr.position); C.wheels[i].quaternion.copy(tr.quaternion); }
            if (C.interior) C.interior.visible = false;
            return;
        }

        if (C.parked) parkingBrake(b, dt, false);
        else if (!C.towed && resting(b, v)) parkingBrake(b, dt, true);
        else { hold = null; settled = waited = 0; }
        if (C.towed || C.parked) {                    // dragged by the tow truck / left parked while you walk
            for (let i = 0; i < 4; i++) { v.applyEngineForce(0, i); v.setBrake(C.parked ? 50 : 0, i); }
            const vel = b.velocity; C.mph = C.parked ? 0 : Math.hypot(vel.x, vel.z) * CFG.MPH;
            C.group.position.copy(b.position); C.group.quaternion.copy(b.quaternion);
            for (let i = 0; i < 4; i++) { v.updateWheelTransform(i); const tr = v.wheelInfos[i].worldTransform; C.wheels[i].position.copy(tr.position); C.wheels[i].quaternion.copy(tr.quaternion); }
            if (C.interior) { C.interior.position.copy(b.position); C.interior.quaternion.copy(b.quaternion); seatUp(C.interior); C.interior.visible = !C.parked && C.view === 'cockpit'; }
            if (C.parked) { if (!C.group.visible) { C.group.visible = true; C.wheels.forEach(w => w.visible = true); } return; }
            drawDash();
            updateCamera(dt);
            return;
        }

        // Speed and gear cap. Automatic gearbox unless the driver shifted in the last 4 s.
        const vel = b.velocity;
        C.mph = Math.hypot(vel.x, vel.z) * CFG.MPH;
        C.manualTimer = Math.max(0, (C.manualTimer || 0) - dt);
        // the gear stick: R is reverse, 1 to 6 the gears, out of gear is neutral (no power)
        // Only the stick itself, held in R, is reverse gear, and only while the pedals are driving:
        // the Z key used to shift down into R, where the car stayed for good and W drove it
        // backwards, and a stick left in R did the same to somebody on the keys (the owner: "it
        // keeps going back", Dec 26 2026). On the keys W is always forward and S backs up.
        const stick = wh && !keys.fwd && !keys.back ? wh.gear : null;
        const neutral = stick === 'N';
        if (stick !== null && stick !== 'N') { C.gear = stick === 'R' ? 0 : Math.min(CFG.GEARS.length - 1, stick); C.manualTimer = 4; }
        if (C.gear === 0 && stick !== 'R') C.gear = 1;
        if (C.manualTimer === 0 && C.gear > 0) {
            const upCap = d.maxSpeed * CFG.GEARS[C.gear].speedFrac;
            if (C.mph > upCap * 0.92 && C.gear < CFG.GEARS.length - 1) C.gear++;
            else if (C.gear > 1 && C.mph < d.maxSpeed * CFG.GEARS[C.gear - 1].speedFrac * 0.7) C.gear--;
        }
        const gear = CFG.GEARS[C.gear];
        let cap = d.maxSpeed * gear.speedFrac;
        // engine force, held to what the car's weight can put down: more than ~1.4 g lifts the
        // front wheels and the car somersaults off the line (Supercar, Legend X, LEC did)
        // (both back wheels push and the gears multiply it by 1.8: at mass * 14 a car did 0 to 100 mph in
        // 2 s, three times gravity. Now it is about 0 to 60 in 5 s, like a quick real car, Dec 2026)
        let maxForce = Math.min(d.acceleration * 25, b.mass * 2.2);
        // the pedal goes down over a second and a half and comes up at once, so the car pulls
        // away smoothly instead of leaping (the owner: "the speed goes too fast", Dec 2026)
        const pushing = kFwd || (C.cruise && C.mph < C.cruise) || C.assistReverse || kBack;
        C.pedal = pushing ? Math.min(1, (C.pedal || 0) + dt / 1.5) : 0;
        const pedal = 0.15 + 0.85 * C.pedal * C.pedal * (3 - 2 * C.pedal);
        if (C.boost.active > 0) { cap *= 1.25; maxForce *= 1.7; }      // GV60 boost button: 10 s of extra power

        // Forward is the body's local +z
        tmpV.set(0, 0, 1).applyQuaternion(tmpQ.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
        const forwardSpeed = vel.x * tmpV.x + vel.z * tmpV.z;

        let engine = 0, brake = 0;
        C.throttle = 0;
        if (kBack && C.cruise) C.cruise = null;                  // braking cancels cruise
        const fwd = kFwd || (C.cruise && C.mph < Math.min(C.cruise, C.cruiseCap != null ? C.cruiseCap : Infinity));   // (cruiseCap: front lock following a slower car, 0 behind a stopped one)
        if (neutral) {                               // the gear stick out of gear: no power, the brake still works
            brake = kBack ? 50 * (wh.brake || 1) : 0.6 + Math.min(C.mph, 150) / 150 * 2.5;
        } else if (C.gear === 0) {                   // reverse gear
            if (kFwd && C.mph < cap) { engine = maxForce * 0.5; C.throttle = 0.6; }
            if (kBack) brake = 50;
        } else if (fwd) {
            if (C.mph < cap) { engine = -maxForce * gear.force; C.throttle = 1; }
        } else if (kBack || C.assistReverse) {                     // (assistReverse: self-drive backing up in a three-point turn)
            if (forwardSpeed > 1.5) brake = wh && wh.brake > 0 && !keys.back ? 50 * wh.brake : 50;   // moving forward: brake (as hard as the pedal is pressed)
            else if (C.mph < 18 && !(wh && typeof wh.gear === 'number' && !keys.back)) { engine = maxForce * 0.6; C.throttle = 0.3; } // stopped: back up, no faster than 18 mph (with the gear stick in a forward gear the brake only holds the car: R is for backing up)
        } else {
            brake = C.mph < 3 ? 12 : 0.6 + Math.min(C.mph, 150) / 150 * 2.5;   // coast / engine braking
        }
        if (C.boost.active <= 0) engine *= wh && wh.gas > 0 && !keys.fwd ? wh.gas : pedal;   // (boost is the pedal to the floor; a real gas pedal is as far down as it is)
        if (wh && wh.clutch > 0.5) engine = 0;                             // (the clutch pressed: nothing reaches the wheels)
        if (C.drifting) engine *= 0.6;
        C.reversing = forwardSpeed < -0.5 || C.gear === 0;               // (the back-up camera comes on)
        // front wheels in the air (a wheelie or a crest): ease off so it settles instead of flipping
        if (engine !== 0 && !(v.wheelInfos[0].raycastResult.hasHit || v.wheelInfos[1].raycastResult.hasHit)) engine *= 0.25;
        if (C.autoBrake && C.mph > 2) { engine = 0; brake = Math.max(brake, 35); C.throttle = 0; }
        // a damaged car: less power and a lower cap (Features.damage)
        const grip = C.damageGrip === undefined ? 1 : C.damageGrip;
        if (grip < 1) { engine *= grip; if (C.mph > 45 + 60 * grip) engine = 0; }
        if (window.Battery && Battery.empty()) { engine = 0; brake = Math.max(brake, 18); C.throttle = 0; }   // (an empty battery: the car rolls to a stop and stays there; the TOW TRUCK takes it to a charger)   // badly damaged: a softer car and a lower top speed, never a dead one
        if (C.off) { engine = 0; C.throttle = 0; }                          // (switched off: no power, it rolls)
        v.applyEngineForce(engine, 2); v.applyEngineForce(engine, 3);
        for (let i = 0; i < 4; i++) v.setBrake(brake, i);

        // Steering: pick a comfortable turning radius for the current speed (tight when crawling,
        // wide at freeway speed) and derive the wheel angle from the wheelbase. Better handling
        // tightens the radius.
        const wheelbase = Math.abs(t.points[0][2] - t.points[2][2]) || 2.6;
        const handling = Math.sqrt(0.012 / Math.max(d.handling || 0.012, 0.004));
        const radius = (6 + C.mph * 0.85) * handling;
        const maxSteer = Math.min(0.5, Math.atan(wheelbase / radius));
        let target = 0;
        if (keys.left) target = maxSteer;
        if (keys.right) target = -maxSteer;
        if (wh && !keys.left && !keys.right) target = wh.steer * maxSteer;   // (a real wheel: as far as it is turned)
        if (C.assistSteer !== null && C.assistSteer !== undefined && !keys.left && !keys.right && !(wh && wh.steer)) target = Math.max(-maxSteer, Math.min(maxSteer, C.assistSteer));
        const k = 1 - Math.exp(-dt * 8);
        steer += (target - steer) * k;
        v.setSteeringValue(steer, 0); v.setSteeringValue(steer, 1);

        // Drift: loosen the rear, cap yaw
        const wantDrift = keys.drift && C.mph > 10;
        if (wantDrift !== C.drifting) {
            C.drifting = wantDrift;
            const wi = v.wheelInfos;
            if (wantDrift) { wi[0].frictionSlip = wi[1].frictionSlip = 4.5; wi[2].frictionSlip = wi[3].frictionSlip = 3.2; b.angularDamping = 0.99; }
            else if (d.isDrift) { wi[0].frictionSlip = wi[1].frictionSlip = 4; wi[2].frictionSlip = wi[3].frictionSlip = 1.2; b.angularDamping = t.angDamp; }
            else { wi.forEach(w => w.frictionSlip = t.slip); b.angularDamping = t.angDamp; }
        }
        // Yaw-rate cap: never spin faster than the kinematic turn (v / radius) plus a margin,
        // so grip steering stays calm at speed; drifting gets the old fixed cap.
        const speed = C.mph / CFG.MPH;
        const yawCap = C.drifting ? 0.8 : Math.max(0.6, speed / radius * 1.4);
        if (Math.abs(b.angularVelocity.y) > yawCap) b.angularVelocity.y = Math.sign(b.angularVelocity.y) * yawCap;

        // Lateral velocity (for screech / smoke)
        tmpV.set(1, 0, 0).applyQuaternion(tmpQ);
        C.lateralVel = vel.x * tmpV.x + vel.z * tmpV.z;

        // Anti-flip: if the car tips past ~45deg, snap back to yaw-only and kill the tumble
        tmpV.set(0, 1, 0).applyQuaternion(tmpQ);
        if (tmpV.y < 0.7) {
            const e = new THREE.Euler().setFromQuaternion(tmpQ, 'YXZ');
            tmpQ.setFromEuler(new THREE.Euler(0, e.y, 0));
            b.quaternion.set(tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w);
            b.angularVelocity.x *= 0.1; b.angularVelocity.z *= 0.1;
            if (b.position.y < Terrain.height(b.position.x, b.position.z) + 1) b.position.y = Terrain.height(b.position.x, b.position.z) + 1;
        }

        watchStuck(dt);

        // Visuals follow physics
        C.group.position.copy(b.position);
        C.group.quaternion.copy(b.quaternion);
        if (C.interior) { C.interior.position.copy(b.position); C.interior.quaternion.copy(b.quaternion); seatUp(C.interior); C.interior.visible = C.view === 'cockpit'; }
        drawDash();
        updateCockpitExtras(dt);
        for (let i = 0; i < 4; i++) {
            v.updateWheelTransform(i);
            const tr = v.wheelInfos[i].worldTransform;
            C.wheels[i].position.copy(tr.position);
            C.wheels[i].quaternion.copy(tr.quaternion);
        }
        slideLook(dt, b);
        const night = window.Sky ? Sky.night : 0;
        C.headlights.forEach(l => l.intensity = 3.2 * Math.max(0, night - 0.1));   // (dark asphalt needs a strong beam to show a pool)

        updateCamera(dt);
    };

    function updateCamera(dt) {
        const b = C.body;
        tmpQ.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
        if (C.view === 'cockpit') {
            // (in an Uber you sit in the back, between the front seats, and somebody else drives: CarModels' backSeatView)
            const back = !!(C.data && C.data.isUber) || !!C.chauffeur;             // (...and so does a driver you hired, while she is driving)
            if (back) tmpV.set(0.02, 0.86, -1.0); else tmpV.set(0.3, 0.86, -0.08);       // (the driver's eyes: at 0.74 the dash hid most of the road, the owner said)
            tmpV.y += SEAT_UP();
            tmpV.applyQuaternion(tmpQ).add(b.position);
            camera.position.copy(tmpV);
            if (back) camLook.set(0.25, 0.55, 8); else camLook.set(0.3, 0.5, 8);
            // (the head turned: the same point eight metres off, swung round the eyes)
            const L = C.look, ease = 1 - Math.exp(-dt * 7);
            L.yaw += (L.toYaw - L.yaw) * ease; L.pitch += (L.toPitch - L.pitch) * ease; L.zoom += (L.toZoom - L.zoom) * ease;
            if (Math.abs(L.yaw) > 0.001 || Math.abs(L.pitch) > 0.001) {
                const ex = back ? 0.02 : 0.3, ez = back ? -1.0 : -0.08, p = Math.atan2(camLook.y - 0.86, 8) + L.pitch;
                camLook.set(ex + Math.sin(L.yaw) * Math.cos(p) * 8, 0.86 + Math.sin(p) * 8, ez + Math.cos(L.yaw) * Math.cos(p) * 8);
            }
            camLook.y += SEAT_UP();
            camLook.applyQuaternion(tmpQ).add(b.position);
            camera.lookAt(camLook);
            camera.fov += ((80 + 12 * Math.min(C.mph / 200, 1)) / L.zoom - camera.fov) * (1 - Math.exp(-dt * 5));
            camera.updateProjectionMatrix();
            if (C.group.visible) { C.group.visible = false; C.wheels.forEach(w => w.visible = false); }
            return;
        }
        if (!C.group.visible) { C.group.visible = true; C.wheels.forEach(w => w.visible = true); }
        const s = Math.min(C.mph / 200, 1);
        if (C.view === 'front') {                                   // ahead of the car, looking back at its nose
            tmpV.set(0, 1.7 + s, 9 + 4 * s).applyQuaternion(tmpQ).add(b.position);
            tmpV.y = Math.max(tmpV.y, Terrain.height(tmpV.x, tmpV.z) + 1);
            camPos.copy(tmpV); camera.position.copy(tmpV);
            camLook.set(b.position.x, b.position.y + 0.8, b.position.z);
            camera.lookAt(camLook);
            camera.fov += (70 - camera.fov) * (1 - Math.exp(-dt * 4));
            camera.updateProjectionMatrix();
            return;
        }
        tmpV.set(0, 6 + 2 * s, -14 - 6 * s).applyQuaternion(tmpQ).add(b.position);
        // keep the camera above the ground
        const gy = Terrain.height(tmpV.x, tmpV.z) + 1.5;
        if (tmpV.y < gy) tmpV.y = gy;
        const k = 1 - Math.exp(-dt * 6);
        camPos.lerp(tmpV, k);
        camera.position.copy(camPos);
        camLook.set(b.position.x, b.position.y + 1, b.position.z);
        camera.lookAt(camLook);
        camera.fov += ((75 + 10 * s) - camera.fov) * (1 - Math.exp(-dt * 4));
        camera.updateProjectionMatrix();
    }

    return C;
})();
