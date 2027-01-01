// Bay Area driver v2 — bootstrap and the game loop.
(function () {
    let scene, camera, renderer, world, clock;
    let fpsSamples = [], fps = 60, pixelRatio = Math.min(window.devicePixelRatio, 2), frameNo = 0;

    function initRenderer() {
        // Safari on the owner's M1 Mac hands back a picture that is already dead when asked for the
        // fast graphics card, and often for a plain request too, but a live one for 'low-power'
        // (Dec 2026: three.js threw on the dead one, and the game was a menu over black). So ask
        // three ways and keep the first that is alive.
        for (const power of ['high-performance', 'default', 'low-power']) {
            try {
                renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: power });
                if (!renderer.getContext().isContextLost()) break;
            } catch (e) { renderer = null; }
        }
        if (!renderer) throw new Error('no graphics');
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;      // PCFSoft costs ~2x on Safari
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        document.getElementById('game').appendChild(renderer.domElement);
        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    function initPhysics() {
        // Cannon 0.6.2's Heightfield logs a bogus "faceNormals ... points into the shape" error on
        // every wheel raycast (its pillar winding bug, fixed only in cannon-es). Drop just those.
        const rawError = console.error.bind(console);
        console.error = function (msg) {
            if (typeof msg === 'string' && msg.indexOf('faceNormals') !== -1) return;
            rawError.apply(console, arguments);
        };
        // GLTFLoader r128 warns about a texture extension the Kenney models declare but do not need
        const rawWarn = console.warn;
        console.warn = function (msg) {
            if (typeof msg === 'string' && msg.indexOf('KHR_texture_transform') !== -1) return;
            rawWarn.apply(console, arguments);
        };
        world = new CANNON.World();
        world.gravity.set(0, CFG.GRAVITY, 0);
        // The default ArrayCollisionMatrix zeroes an N*N/2 array every step (18 million entries with
        // the road boxes streamed in); the hash-based one costs nothing.
        world.collisionMatrix = new CANNON.ObjectCollisionMatrix();
        world.collisionMatrixPrevious = new CANNON.ObjectCollisionMatrix();
        world.broadphase = new CANNON.SAPBroadphase(world);
        world.broadphase.axisIndex = 2;        // the world is long along z; sweep on that axis
        // Cannon 0.6.2's sweep starts a pair search from every body, static ones included, and
        // tests "do these need checking" before the bounds break: thousands of road boxes made a
        // step cost 100+ ms. Only moving bodies start a search here: forward along the sorted
        // list until the next body starts past us, backward only as far as the longest static
        // body could reach. Terrain heightfields are left out: nothing collides with them (the
        // car's chassis ignores them, its wheels use raycasts).
        const LOWER = [b => b.aabb.lowerBound.x, b => b.aabb.lowerBound.y, b => b.aabb.lowerBound.z];
        const UPPER = [b => b.aabb.upperBound.x, b => b.aabb.upperBound.y, b => b.aabb.upperBound.z];
        // put the list back in order along the sweep axis, and measure the longest bodies in it
        world.broadphase.tidy = function () {
            const bodies = this.axisList, N = bodies.length, lower = LOWER[this.axisIndex], upper = UPPER[this.axisIndex];
            for (let i = 0; i < N; i++) if (bodies[i].aabbNeedsUpdate) bodies[i].computeAABB();
            // (after a new sweep axis the list is in no order at all, and cannon's own sort is
            // only quick on a list that is nearly in order)
            if (this.newAxis) { bodies.sort((a, b) => lower(a) - lower(b)); this.newAxis = false; }
            this.sortList(); this.dirty = false;
            let still = 0, any = 0;
            this.lands = [];                     // the land's heightfields, which say they are endlessly big
            for (let i = 0; i < N; i++) {
                const b = bodies[i]; if (b.isTerrain) { this.lands.push(b); continue; }
                const long = upper(b) - lower(b);
                if (long > any) any = long;
                if (b.type === CANNON.Body.STATIC && long > still) still = long;
            }
            this.maxExtent = still + 1;          // the longest static body (collisionPairs looks back this far)
            this.maxAny = any + 1;               // the longest body of any kind (aabbQuery does)
        };
        world.broadphase.collisionPairs = function (w, p1, p2) {
            if (this.dirty) this.tidy();
            const bodies = this.axisList, N = bodies.length, STATIC = CANNON.Body.STATIC;
            const lower = LOWER[this.axisIndex], upper = UPPER[this.axisIndex];
            for (let i = 0; i < N; i++) {
                const bi = bodies[i];
                if (bi.type === STATIC) continue;
                if (bi.aabbNeedsUpdate) bi.computeAABB();
                const lo = lower(bi), hi = upper(bi);
                for (let j = i + 1; j < N; j++) {
                    const bj = bodies[j]; if (bj.aabbNeedsUpdate) bj.computeAABB();
                    if (lower(bj) > hi) break;
                    if (bj.isTerrain || !this.needBroadphaseCollision(bi, bj)) continue;
                    this.intersectionTest(bi, bj, p1, p2);
                }
                for (let j = i - 1; j >= 0; j--) {
                    const bj = bodies[j]; if (bj.aabbNeedsUpdate) bj.computeAABB();
                    if (lower(bj) < lo - this.maxExtent) break;
                    if (bj.type !== STATIC || bj.isTerrain || upper(bj) < lo) continue;      // moving pairs were found from the earlier one
                    if (!this.needBroadphaseCollision(bi, bj)) continue;
                    this.intersectionTest(bi, bj, p1, p2);
                }
            }
        };
        // A ray asks which bodies overlap its box: the car's four wheels do, every step. Cannon
        // looks at every body in the world for that, 2,700 near a city. The list is in order
        // along the sweep axis, so only the stretch of it that can reach the box is looked at:
        // from the first body that starts within the longest body's length before the box, to
        // the first that starts past it. The pieces of land (thirty) are simply all asked.
        world.broadphase.aabbQuery = function (w, aabb, result) {
            result = result || [];
            if (this.dirty) this.tidy();
            const bodies = this.axisList, N = bodies.length, lower = LOWER[this.axisIndex];
            const axis = 'xyz'[this.axisIndex], lo = aabb.lowerBound[axis], hi = aabb.upperBound[axis];
            this.lands.forEach(land => { if (land.aabb.overlaps(aabb)) result.push(land); });
            let a = 0, b = N;                    // (halving: the first body that starts at or past lo - maxAny)
            const from = lo - this.maxAny;
            while (a < b) { const mid = (a + b) >> 1; if (lower(bodies[mid]) < from) a = mid + 1; else b = mid; }
            for (let i = a; i < N; i++) {
                const body = bodies[i];
                if (body.aabbNeedsUpdate) body.computeAABB();
                if (lower(body) > hi) break;
                if (!body.isTerrain && body.aabb.overlaps(aabb)) result.push(body);
            }
            return result;
        };
        // Cannon recomputes every body's solve-mass properties each step, static ones included;
        // with thousands of road boxes that is a third of the step. A static body's never change.
        if (!CANNON.Body.prototype._solveMassPatched) {
            const orig = CANNON.Body.prototype.updateSolveMassProperties;
            CANNON.Body.prototype.updateSolveMassProperties = function () {
                if (this.type === CANNON.Body.STATIC && this._solveMassDone) return;
                orig.call(this); this._solveMassDone = true;
            };
            CANNON.Body.prototype._solveMassPatched = true;
        }
        world.solver.iterations = 10;
        world.defaultContactMaterial.friction = 0.4;
        world.groundMaterial = new CANNON.Material('ground');
        world.wheelMaterial = new CANNON.Material('wheel');
        world.addContactMaterial(new CANNON.ContactMaterial(world.wheelMaterial, world.groundMaterial, { friction: 0.5, restitution: 0.1 }));
    }

    function init() {
        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1200);
        initRenderer();
        initPhysics();
        Shaders.init(renderer, scene, camera);            // (the glow and the richer colours: shaders.js draws every frame)
        window.game = { scene, camera, renderer, world, tick, render: () => Shaders.render() };   // shared handles (also for console tests)
        Tex.build(renderer);
        Sky.init(scene, renderer);
        Terrain.init(scene, world);
        Solids.init(world);
        Trees.init(scene);
        Road.init(scene, world);
        Signs.init(scene);
        Train.init(scene);
        Peds.init(scene); Walk.init(scene, camera); Police.init(scene); Robbery.init(scene); Heist.init(scene, camera); Places.init(scene); Shop.init(scene);
        City.init(scene, world);
        Traffic.init(scene, world);
        Roadworks.init(scene);
        Car.init(scene, world, camera);
        Game.initCoins(scene);
        Features.init(scene);
        Races.init(scene);
        Uber.init(scene);
        UI.init();
        SelfDrive.init();
        Multiplayer.init(scene);
        OSM.init(scene, world);
        Minimap.init();
        World.build();
        if (window.Airport) Airport.init(scene, camera);
        if (window.Battery) Battery.load();                                       // (after the world: its road starts at San Francisco's edge)
        Game.load();
        // a snapshot of the save now, and every ten minutes of play (save.js: the SAVES panel restores one)
        Save.backup();
        setInterval(() => { if (Game.started) Save.backup(); }, 600000);

        Terrain.update(World.spawn);
        World.update(World.spawn);
        Car.spawn(Game.carData(), World.spawn, World.spawnYaw);
        UI.showMenu();
        Visits.start();                 // count this player and show how many have played (visits.js)
        Multiplayer.checkInvite();

        clock = new THREE.Clock();
        requestAnimationFrame(loop);
    }

    // Adaptive quality. A slow frame is either the graphics card (too many pixels: a lower
    // resolution helps) or the processor (too many objects: it does not, and the picture only
    // turns blurry and flat for nothing, which is what Safari on a Retina Mac was doing). So
    // every step down is a trial: if the frame rate is not clearly better a second later the
    // step is undone and that kind of step is left alone for a minute. The resolution never
    // goes below one pixel per screen point.
    let quality = 2;                  // 2 = shadows on, 1 = shadows off, 0 = shadows off + short view
    let trial = null, goodSamples = 0;
    const hold = { res: 0, quality: 0 };
    function setQuality(q) {
        if (q === quality) return; quality = q;
        renderer.shadowMap.enabled = q >= 2;
        Shaders.low = q < 2;                              // (running slowly: the glow goes with the shadows)
        scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
        // low quality: shadows off and a shorter view; the fog only thickens a little (1.6 used
        // to white the whole city out)
        camera.far = q === 0 ? 900 : 1200; camera.updateProjectionMatrix();
        Sky.fogBoost = q === 0 ? 1.15 : 1;
    }
    function adaptResolution(dt) {
        fpsSamples.push(1 / Math.max(dt, 1e-3));
        if (fpsSamples.length < 60) return;
        fps = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
        fpsSamples = [];
        const now = performance.now(), maxPR = Math.min(window.devicePixelRatio, 2), minPR = Math.min(1, maxPR);
        if (trial) {                                                   // did the last step down help?
            if (fps < trial.before * 1.12) { trial.undo(); hold[trial.kind] = now + 60000; }
            trial = null;
        } else if (fps < 42) {
            goodSamples = 0;
            if (pixelRatio > minPR + 0.01 && now > hold.res) {
                const was = pixelRatio;
                pixelRatio = Math.max(minPR, pixelRatio - 0.25);
                trial = { kind: 'res', before: fps, undo: () => { pixelRatio = was; } };
            } else if (fps < 36 && quality > 0 && now > hold.quality) {
                const was = quality;
                setQuality(quality - 1);
                trial = { kind: 'quality', before: fps, undo: () => setQuality(was) };
            }
        } else if (fps > 57) {                                         // room to spare: step back up, resolution first
            if (pixelRatio < maxPR) pixelRatio = Math.min(maxPR, pixelRatio + 0.15);
            else if (quality < 2 && ++goodSamples >= 6) { setQuality(quality + 1); goodSamples = 0; }
        }
        if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.01) renderer.setPixelRatio(pixelRatio);
    }

    // The physics sorts its boxes along one axis and only checks the ones that overlap there, so
    // the axis should be the one the boxes are most spread out along: x or z, whichever way the
    // road runs. Never up and down: everything stands at about the same height, so every box
    // overlaps every other. Cannon's own autoDetectAxis did pick up and down, because the spare
    // boxes of solids.js wait 9000 m under the ground, and from ten seconds into every game a
    // physics step cost three times what it should (found Dec 2026, hunting the owner's freezes).
    function pickSweepAxis() {
        let n = 0, sumX = 0, sumX2 = 0, sumZ = 0, sumZ2 = 0;
        world.bodies.forEach(b => {
            if (b.isTerrain || b.position.y < -1000) return;      // (spare boxes all wait at one spot)
            n++;
            sumX += b.position.x; sumX2 += b.position.x * b.position.x;
            sumZ += b.position.z; sumZ2 += b.position.z * b.position.z;
        });
        if (!n) return;
        const spreadX = sumX2 - sumX * sumX / n, spreadZ = sumZ2 - sumZ * sumZ / n;
        const axis = spreadX > spreadZ * 1.5 ? 0 : spreadZ > spreadX * 1.5 ? 2 : world.broadphase.axisIndex;
        if (axis === world.broadphase.axisIndex) return;
        world.broadphase.axisIndex = axis;
        world.broadphase.newAxis = true;
        world.broadphase.dirty = true;
    }

    // One simulation step without rendering (also callable from the console for testing)
    let axisFrames = 0;
    function tick(dt) {
        // re-pick the sweep axis now and then: US-101 runs along z, a bridge along x
        if (++axisFrames % 600 === 0) pickSweepAxis();
        // (Freeze.part names the part of the game that runs next, for the list of freezes: freeze.js)
        Freeze.part('the physics');
        if (Car.body) Road.updatePhysics(Car.body.position);              // (the road boxes near the car, before the step that needs them)
        if (Car.body) Solids.update(Car.body.position);                  // (and the trees, posts and cones near it)
        if (dt > 0) world.step(1 / 60, dt, 3);
        Freeze.part('the car and the trains');
        if (Car.body) Train.update(dt, Car.body.position);
        Car.update(dt);
        // (the world is built round the car; during a flight, round the camera that watches the plane)
        const eye = (window.Pilot && Pilot.eye) || (window.Airport && Airport.flight && Airport.flight.eye);   // (or a pilot lesson's plane: pilot.js)
        const focus = eye || (Car.body ? Car.body.position : { x: 0, y: 0, z: 0 });
        Sky.update(dt, focus);
        Freeze.part('building the land');
        Terrain.update(focus, true);                                       // (true: far land is built one piece a frame)
        Freeze.part('building roads and cities');
        World.update(focus);
        City.update(dt);
        if (Car.body) {
            Freeze.part('the traffic and road works');
            Traffic.update(dt, Car.body.position, Car.mph / CFG.MPH);
            Roadworks.update(dt, Walk.active ? Walk.pos : focus);
            Museum.update(dt, Walk.active ? Walk.pos : focus);                 // (the cars and people coming and going at the Tech Museum)
            if (Game.started && !Uber.riding() && !Driver.driving()) Game.updateCoins(dt, Car.body.position);   // (a passenger picks up no coins, in an Uber or behind a hired driver: a 6-coin ride paid 100)
            if (frameNo++ % 15 === 0 && !OSM.isReal()) {
                UI.area = World.areaAt(Car.body.position);
                UI.limit = World.speedLimitAt(Car.body.position);
            }
            Freeze.part('the little map');
            Minimap.update(Car.body.position, Car.yaw());
            Snow.update(dt); Features.update(dt);                              // (snow first: where it snows it does not rain)
            Freeze.part('people, houses, police and robbery');
            Walk.update(dt); Places.update(dt); Shop.update(dt); Peds.update(dt, Walk.active ? Walk.pos : focus); Police.update(dt); Robbery.update(dt);
            Races.update(dt);
            Freeze.part('self-drive, Uber and the sat-nav');
            SelfDrive.update(dt);
            Uber.update(dt);
            Nav.update(dt);
            Freeze.part('the driver, the truck and multiplayer');
            Rental.update(dt);
            if (window.TruckJob) TruckJob.update(dt);                          // (the delivery job with the rented truck: truckjob.js)
            if (window.FireJob) FireJob.update(dt);                            // (the firefighter's alarm, fire engine and hose: firejob.js)
            Driver.update(dt);
            if (window.Marry) Marry.update(dt);                                // (a girlfriend, dates and the wedding: marry.js)
            if (window.Airport) Airport.update(dt, Walk.active ? Walk.pos : focus);                // (after Walk.update: a flight takes the camera)
            if (window.Pilot) Pilot.update(dt);                                // (a flying lesson: after the airport, it takes the camera)
            if (window.Realtor) Realtor.update(dt);                            // (a realtor's FOR SALE and SOLD signs: realtor.js)
            Job.update(dt);                                                    // (your job: rent every game day, shifts, customers)
            if (window.Call) Call.update(dt);
            if (window.Officer) Officer.update(dt);                            // (the police officer's job: officer.js)                                  // (the police you called on somebody: callcops.js)
            if (window.Eng) Eng.update(dt);                                    // (tech engineering: the 3D printer, the parts truck: engineer.js)
            Battery.update(dt);                                                // (the car's battery: used while driving, filled at a charging station)
            Tech.update(dt);                                                   // (the truck that brings ordered intense blood, and the box at the door)
            Multiplayer.update(dt);
        }
        Freeze.part('the screen writing');
        UI.update(fps);
    }

    function loop() {
        requestAnimationFrame(loop);
        Freeze.start();
        const dt = Math.min(clock.getDelta(), 0.05);
        // A hidden or not-yet-laid-out tab has a 0x0 canvas; rendering then floods WebGL warnings
        if (window.innerWidth === 0 || window.innerHeight === 0) return;
        if (renderer.domElement.width === 0) {
            camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        }
        try { tick(dt); } catch (e) { Freeze.error(e); }     // (an error in the game's code is written down, and the picture is still drawn: freeze.js)
        adaptResolution(dt);
        Freeze.part('drawing the picture');
        Shaders.render();
        Freeze.frame();
    }

    window.addEventListener('load', () => {
        Save.boot().then(() => Tex.loadPhotos()).then(init).catch(e => { console.error(e); init(); });
    });
})();
