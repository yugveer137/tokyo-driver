// Bay Area driver v2 — bootstrap and the game loop.
(function () {
    let scene, camera, renderer, world, clock;
    let fpsSamples = [], fps = 60, pixelRatio = Math.min(window.devicePixelRatio, 2), frameNo = 0;

    function initRenderer() {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
        world.broadphase.collisionPairs = function (w, p1, p2) {
            const bodies = this.axisList, N = bodies.length, ax = this.axisIndex, STATIC = CANNON.Body.STATIC;
            const lower = ax === 0 ? b => b.aabb.lowerBound.x : ax === 1 ? b => b.aabb.lowerBound.y : b => b.aabb.lowerBound.z;
            const upper = ax === 0 ? b => b.aabb.upperBound.x : ax === 1 ? b => b.aabb.upperBound.y : b => b.aabb.upperBound.z;
            if (this.dirty) {
                for (let i = 0; i < N; i++) if (bodies[i].aabbNeedsUpdate) bodies[i].computeAABB();
                this.sortList(); this.dirty = false;
                let ext = 0;
                for (let i = 0; i < N; i++) { const b = bodies[i]; if (b.type !== STATIC || b.isTerrain) continue; ext = Math.max(ext, upper(b) - lower(b)); }
                this.maxExtent = ext + 1;
            }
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
        window.game = { scene, camera, renderer, world, tick, render: () => renderer.render(scene, camera) };   // shared handles (also for console tests)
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

    // One simulation step without rendering (also callable from the console for testing)
    let axisFrames = 0;
    function tick(dt) {
        // re-pick the sweep axis now and then: I-80 runs along z, the I-15 loop along x
        if (++axisFrames % 600 === 0 && world.broadphase.autoDetectAxis) { world.broadphase.autoDetectAxis(); world.broadphase.dirty = true; }
        // (Freeze.part names the part of the game that runs next, for the list of freezes: freeze.js)
        Freeze.part('the physics');
        if (Car.body) Road.updatePhysics(Car.body.position);              // (the road boxes near the car, before the step that needs them)
        if (Car.body) Solids.update(Car.body.position);                  // (and the trees, posts and cones near it)
        if (dt > 0) world.step(1 / 60, dt, 3);
        Freeze.part('the car and the trains');
        if (Car.body) Train.update(dt, Car.body.position);
        Car.update(dt);
        const focus = Car.body ? Car.body.position : { x: 0, y: 0, z: 0 };
        Sky.update(dt, focus);
        Freeze.part('building the land');
        Terrain.update(focus);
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
            Features.update(dt);
            Freeze.part('people, houses, police and robbery');
            Walk.update(dt); Places.update(dt); Shop.update(dt); Peds.update(dt, Walk.active ? Walk.pos : focus); Police.update(dt); Robbery.update(dt);
            Races.update(dt);
            Freeze.part('self-drive, Uber and the sat-nav');
            SelfDrive.update(dt);
            Uber.update(dt);
            Nav.update(dt);
            Freeze.part('the driver, the truck and multiplayer');
            Rental.update(dt);
            Driver.update(dt);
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
        renderer.render(scene, camera);
        Freeze.frame();
    }

    window.addEventListener('load', () => {
        Save.boot().then(() => Tex.loadPhotos()).then(init).catch(e => { console.error(e); init(); });
    });
})();
