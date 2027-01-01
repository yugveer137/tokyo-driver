// tokyo-driver1 v2 — rolling terrain in streamed chunks: a visual mesh plus a Cannon
// Heightfield per chunk, built around the player and dropped when far away.
// Terrain.height(x, z) is THE ground height everywhere; roads and cities read it so they
// sit on (and slant with) the land. Regions can override it by pushing into Terrain.shapers.
window.Terrain = (function () {
    const T = { CHUNK: 200, SEG: 40, RADIUS: 2, shapers: [], sands: [] };
    const chunks = new Map();
    let scene, world, material;

    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    // Base land: gentle rolling hills, flat around the spawn so the first drive is easy.
    function baseHeight(x, z) {
        const d = Math.hypot(x, z);
        const open = smooth(160, 420, d);
        return open * (3.0 * Math.sin(x * 0.011) * Math.cos(z * 0.009)
            + 2.0 * Math.sin(x * 0.027 + z * 0.019)
            + 1.0 * Math.sin(z * 0.05 + x * 0.013));
    }

    // Shapers: (x, z, h) -> h, for cities (flatten a plateau), the bay, etc. A shaper that only
    // changes the land near one spot says so in `reach` ({ x, z, r }) and is skipped beyond it:
    // there is one per city, and a city asks for the height tens of thousands of times as it is
    // built, each time running every other city's shaper for nothing.
    T.height = function (x, z) {
        let h = baseHeight(x, z);
        for (let i = 0; i < T.shapers.length; i++) {
            const s = T.shapers[i], b = s.reach;
            if (b && (x - b.x) * (x - b.x) + (z - b.z) * (z - b.z) > b.r * b.r) continue;
            h = s(x, z, h);
        }
        return h;
    };

    T.init = function (sc, w) {
        scene = sc; world = w;
        material = Snow.on(new THREE.MeshStandardMaterial({ color: 0x3f7a26, map: Tex.grass, roughness: 0.95, metalness: 0, vertexColors: true }));
    };

    // The land is not one green all over: broad patches run from lush to sun-dried, painted into
    // the vertices (the grass texture repeats every few metres and looked like a flat carpet
    // from the freeway). Worked out from the spot alone, so chunks meet without a seam.
    // And where there is water the land is sand, not lawn down to the waves: whoever shapes a
    // shore also pushes a function into Terrain.sands, (x, z) -> 0 grass .. 1 sand.
    // (The numbers multiply the material's green, which is why sand's are so big.)
    const LUSH = [0.78, 0.96, 0.8], DRY = [1.42, 1.2, 0.78], SAND = [3.1, 1.42, 2.3];
    function shade(x, z, out, at) {
        const n = 0.5 + 0.3 * Math.sin(x * 0.0061 + 1.3) * Math.cos(z * 0.0053 - 0.7) + 0.14 * Math.sin(x * 0.019 - z * 0.023) + 0.06 * Math.sin(x * 0.071 + z * 0.057);
        const k = Math.min(1, Math.max(0, n));
        let sand = 0;
        for (let i = 0; i < T.sands.length && sand < 1; i++) sand = Math.max(sand, T.sands[i](x, z));
        for (let c = 0; c < 3; c++) { const grass = LUSH[c] + (DRY[c] - LUSH[c]) * k; out[at + c] = grass + (SAND[c] - grass) * Math.min(1, sand); }
    }

    function key(i, j) { return i + ',' + j; }

    function buildChunk(i, j) {
        const C = T.CHUNK, N = T.SEG, es = C / N;
        const x0 = i * C, z0 = j * C;              // chunk centre
        const geom = new THREE.PlaneGeometry(C, C, N, N);
        geom.rotateX(-Math.PI / 2);                // now x/z in plane, y up; rows run along z
        Tex.scalePlaneUVs(geom, C, C, 5);
        const p = geom.attributes.position;
        const tones = new Float32Array(p.count * 3);
        for (let k = 0; k < p.count; k++) {
            const x = x0 + p.getX(k), z = z0 + p.getZ(k);
            p.setY(k, T.height(x, z));
            shade(x, z, tones, k * 3);
        }
        geom.setAttribute('color', new THREE.BufferAttribute(tones, 3));
        geom.computeVertexNormals();
        const mesh = new THREE.Mesh(geom, material);
        mesh.position.set(x0, 0, z0);
        mesh.receiveShadow = true;
        scene.add(mesh);

        // Physics: Heightfield data[ix][iz] with ix along +x and, after the -90deg X rotation,
        // iz along -z. So the body sits at the chunk's max-z corner and iz counts toward -z.
        // (Cannon 0.6.2's Trimesh does not return wheel raycast hits, so Heightfield it is;
        // its harmless "faceNormals" console spam is filtered in main.js.)
        // One extra cell of overlap on every side: Cannon's heightfield ray test misses right on
        // a chunk edge, and a car parked on a seam would sink through the ground.
        const PAD = 1;
        const data = [];
        for (let ix = -PAD; ix <= N + PAD; ix++) {
            const col = [];
            for (let iz = -PAD; iz <= N + PAD; iz++) {
                col.push(T.height(x0 - C / 2 + ix * es, z0 + C / 2 - iz * es));
            }
            data.push(col);
        }
        const shape = new CANNON.Heightfield(data, { elementSize: es });
        // Group 2 = terrain. Wheel raycasts hit it; car chassis boxes ignore it (cannon's
        // box-vs-heightfield contact gives phantom side-wall hits that stop cars dead).
        const body = new CANNON.Body({ mass: 0, material: world.groundMaterial, collisionFilterGroup: 2 });
        body.isTerrain = true;                                             // main.js's broadphase leaves these out of pair searches
        body.addShape(shape);
        body.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
        body.position.set(x0 - C / 2 - PAD * es, 0, z0 + C / 2 + PAD * es);
        world.addBody(body);

        return { mesh, body, geom, trees: Trees.wild(x0, z0, C) };
    }

    // `spread` is for the call made every frame (main.js): the land right round the car is built
    // at once, the rest one chunk a frame, the nearest first. Driving into a new chunk used to
    // build a whole row of five in that one frame, a stutter every 200 m (the owner said the game
    // freezes now and then while he just drives around; the frame timer showed this, Dec 2026).
    // Without `spread` (a teleport, a rebuild) everything is built before the call returns.
    T.update = function (focus, spread) {
        const C = T.CHUNK;
        const ci = Math.round(focus.x / C), cj = Math.round(focus.z / C);
        let next = null, nearest = Infinity;
        for (let i = ci - T.RADIUS; i <= ci + T.RADIUS; i++) {
            for (let j = cj - T.RADIUS; j <= cj + T.RADIUS; j++) {
                const k = key(i, j);
                if (chunks.has(k)) continue;
                if (!spread || (Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1)) { chunks.set(k, buildChunk(i, j)); continue; }
                const d = Math.hypot(i * C - focus.x, j * C - focus.z);
                if (d < nearest) { nearest = d; next = { i, j, k }; }
            }
        }
        if (next) chunks.set(next.k, buildChunk(next.i, next.j));
        chunks.forEach((ch, k) => {
            const [i, j] = k.split(',').map(Number);
            if (Math.abs(i - ci) > T.RADIUS + 1 || Math.abs(j - cj) > T.RADIUS + 1) {
                scene.remove(ch.mesh); ch.geom.dispose(); world.removeBody(ch.body); Trees.remove(ch.trees);
                chunks.delete(k);
            }
        });
    };

    // Rebuild everything (after shapers change, e.g. a city registers its plateau)
    T.rebuild = function (focus) {
        chunks.forEach(ch => { scene.remove(ch.mesh); ch.geom.dispose(); world.removeBody(ch.body); Trees.remove(ch.trees); });
        chunks.clear();
        T.update(focus);
    };

    return T;
})();
