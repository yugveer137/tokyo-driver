// tokyo-driver1 v2 — the seven cities: real street names, skylines and landmark builders.
// Each entry is handed to City.define by world.js, which also decides where along the
// freeway the city sits. `skyline(d)` maps distance-from-downtown (0 centre .. 1 edge) to a
// [min, max] building height. Landmark builders get (city, helpers) and place meshes with
// city.toWorld(lx, lz) in the city's local grid coordinates.
window.CITIES = (function () {
    const std = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, metalness: 0.2 });
    // Landmark coordinates are measured from the middle block, not the middle intersection
    // (city.lmX/lmZ, set in City.define), so a tower never stands in the road.
    const lm = (city, lx, lz) => city.toWorld(lx + (city.lmX || 0), lz + (city.lmZ || 0));
    const put = (h, city, mesh, lx, lz, yOff, shadow) => {
        const p = lm(city, lx, lz); const g = Terrain.height(p.x, p.z) + 0.3;
        mesh.position.set(p.x, g + (yOff || 0), p.z); mesh.rotation.y = city.heading;
        h.addMesh(mesh, shadow !== false); return mesh;
    };

    // --- landmark builders ---
    function tokyoTower(city, h) {
        // red/white lattice tower: tapered legs, two observation decks, antenna
        const red = std(0xe8431c), white = std(0xf4f4f4);
        const lx = city.W / 2 - 60, lz = -city.D / 2 + 60;
        const base = lm(city, lx, lz); const g = Terrain.height(base.x, base.z) + 0.3;
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.6, 110, 6), red);
            leg.position.set(base.x + Math.cos(a) * 9, g + 55, base.z + Math.sin(a) * 9);
            leg.rotation.z = -Math.cos(a) * 0.15; leg.rotation.x = Math.sin(a) * 0.15;
            h.addMesh(leg, true);
        }
        const deck1 = new THREE.Mesh(new THREE.BoxGeometry(22, 6, 22), white); deck1.position.set(base.x, g + 50, base.z); h.addMesh(deck1, true);
        const deck2 = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 10), white); deck2.position.set(base.x, g + 92, base.z); h.addMesh(deck2, true);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.8, 40, 6), red); mast.position.set(base.x, g + 125, base.z); h.addMesh(mast, true);
        h.addBox(20, 110, 20, base.x, g + 55, base.z, 0);
    }
    function shibuyaScreens(city, h) {
        // big glowing billboards on the downtown corner buildings
        const faces = [[0, -1], [1, 0]];
        faces.forEach(([dx, dz], k) => {
            const tex = Tex.textCanvas(512, 256, (ctx, W, H) => {
                ctx.fillStyle = k ? '#ff3fa0' : '#19d3ff'; ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = '#fff'; ctx.font = 'bold 110px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(k ? 'SHIBUYA' : 'TOKYO', W / 2, H / 2);
            });
            const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), new THREE.MeshBasicMaterial({ map: tex }));
            const lx = 12 * dx, lz = 12 * dz;
            put(h, city, m, lx + dx * 30, lz + dz * 30, 24, false);
            m.rotation.y = city.heading + (k ? -Math.PI / 2 : Math.PI);
        });
    }
    function transamerica(city, h) {
        const m = new THREE.Mesh(new THREE.ConeGeometry(14, 170, 4), std(0xe9e4d8));
        m.rotation.y = Math.PI / 4;
        const lx = 0, lz = 0;
        put(h, city, m, lx, lz, 85);
        const p = lm(city, lx, lz);
        h.addBox(20, 170, 20, p.x, Terrain.height(p.x, p.z) + 85, p.z, 0);
    }
    // The bay north of the city: terrain drops to the sea bed, a water sheet sits at sea level.
    // Registered at define time so the land is shaped before anything is built on it.
    const BAY = { from: 60, to: 640, depth: 10 };            // local lz past the grid edge
    function sfBay(city) {
        Terrain.shapers.push((x, z, h) => {
            const l = city.toLocal(x, z);
            const z0 = city.D / 2 + BAY.from, z1 = city.D / 2 + BAY.to;
            const xMax = city.W / 2 + 10;                                       // the water stops short of the frontage road and US-101
            if (l.lz < z0 - 60 || l.lz > z1 + 60 || l.lx > xMax + 60 || l.lx < -900) return h;
            const edge = Math.min(l.lz - z0, z1 - l.lz, xMax - l.lx, l.lx + 900);     // distance in from the shore
            const k = Math.max(0, Math.min(1, (edge + 60) / 120));                // 0 on land, 1 well into the bay
            return h * (1 - k) + (city.base - BAY.depth) * k;
        });
        Terrain.sands.push((x, z) => {                                          // a sandy shore round it
            const l = city.toLocal(x, z);
            const z0 = city.D / 2 + BAY.from, z1 = city.D / 2 + BAY.to, xMax = city.W / 2 + 10;
            if (l.lz < z0 - 60 || l.lz > z1 + 60 || l.lx > xMax + 60 || l.lx < -900) return 0;
            const edge = Math.min(l.lz - z0, z1 - l.lz, xMax - l.lx, l.lx + 900);
            return Math.max(0, Math.min(1, (edge + 52) / 20));
        });
    }
    function goldenGate(city, h) {
        const orange = std(0xc0471b);
        const sea = city.base - 2.5, deckY = city.base + 12;
        // water
        const z0 = city.D / 2 + BAY.from, z1 = city.D / 2 + BAY.to;
        const xMax = city.W / 2 + 10, xMin = -900;
        const water = new THREE.Mesh(new THREE.PlaneGeometry(xMax - xMin, z1 - z0 + 40), new THREE.MeshStandardMaterial({ color: 0x2b6f9c, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.92 }));
        const wc = city.toWorld((xMax + xMin) / 2, (z0 + z1) / 2); water.position.set(wc.x, sea, wc.z); water.rotation.set(-Math.PI / 2, 0, 0); water.rotateZ(-city.heading);
        water.receiveShadow = true; h.addMesh(water, false);
        // two towers astride the deck, cross braces, and the main cables
        [230, 450].forEach(lz => {
            [-6, 6].forEach(off => {
                const t = new THREE.Mesh(new THREE.BoxGeometry(3, 95, 3), orange);
                const q = city.toWorld(off, city.D / 2 + lz); t.position.set(q.x, sea + 47.5, q.z); t.rotation.y = city.heading; h.addMesh(t, true);
            });
            [25, 55, 85].forEach(y => { const b = new THREE.Mesh(new THREE.BoxGeometry(15, 4, 3), orange); const q = city.toWorld(0, city.D / 2 + lz); b.position.set(q.x, sea + y, q.z); b.rotation.y = city.heading; h.addMesh(b, true); });
        });
        [-7, 7].forEach(side => {
            const pts = [];
            for (let lz = 110; lz <= 580; lz += 10) {
                const top = sea + 92, mid = (230 + 450) / 2;
                let y;
                if (lz < 230) y = deckY + 2 + (top - deckY - 2) * Math.pow((lz - 110) / 120, 1.6);
                else if (lz > 450) y = deckY + 2 + (top - deckY - 2) * Math.pow((580 - lz) / 130, 1.6);
                else y = top - (1 - Math.pow((lz - mid) / 110, 2)) * 60;
                const q = city.toWorld(side, city.D / 2 + lz); pts.push(new THREE.Vector3(q.x, y, q.z));
            }
            h.addMesh(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.45, 6, false), orange), false);
            // hangers every 20 m from the cable down to the deck
            for (let lz = 130; lz <= 560; lz += 20) {
                const i = Math.round((lz - 110) / 10); const top = pts[i]; if (!top) continue;
                const hgr = new THREE.Mesh(new THREE.BoxGeometry(0.15, Math.max(0.5, top.y - deckY - 1), 0.15), orange);
                hgr.position.set(top.x, (top.y + deckY + 1) / 2, top.z); h.addMesh(hgr, false);
            }
        });
    }
    // US-101 over the bridge: climbs from the end of the city's middle street, crosses the water
    // 14 m up, and comes down into Sausalito's middle street on the far shore.
    function goldenGateRoad(city) {
        const cx = city.streetX(Math.round(city.cols / 2)), deckY = city.base + 12;   // the grid's centre street, local x 0: the towers and cables stand astride it
        const pts = [];
        const g = (lz) => { const p = city.toWorld(cx, lz); return Terrain.height(p.x, p.z); };
        const add = (lz, y) => { const p = city.toWorld(cx, lz); pts.push([p.x, y === undefined ? deckY : y, p.z]); };
        add(city.D / 2 + 10, g(city.D / 2 + 10) + Road.DRAPE); add(city.D / 2 + 40, g(city.D / 2 + 40) + 1.5);
        add(city.D / 2 + 75, deckY - 4); add(city.D / 2 + 110);
        for (let lz = 150; lz <= 580; lz += 40) add(city.D / 2 + lz);
        add(city.D / 2 + 625); add(city.D / 2 + 660, deckY - 4);
        add(city.D / 2 + 690, g(city.D / 2 + 690) + 1.5); add(city.D / 2 + 720, g(city.D / 2 + 720) + Road.DRAPE);
        const road = Road.build({ type: 'avenue', name: 'US-101 Golden Gate Bridge', points: pts, segLen: 8, hugTerrain: true });
        // a US 101 shield at each end
        const sg = Road.at(road, 20, road.halfW + 2.5); city.signs.push(Signs.plain(sg.p, Signs.facingFrom(sg.tan), 'US 101', 'NORTH · GOLDEN GATE', 3.6, 2));
        const sg2 = Road.at(road, road.length - 20, -(road.halfW + 2.5)); city.signs.push(Signs.plain(sg2.p, Signs.facingFrom(sg2.tan.clone().negate()), 'US 101', 'SOUTH · SAN FRANCISCO', 3.6, 2));
        return [road];
    }
    // Sausalito: the small town across the water, laid out so its middle street meets the bridge
    function sausalito(city) {
        const c = city.toWorld(0, city.D / 2 + 720 + 132 + 10);
        return {
            id: 'sausalito', name: 'Sausalito', sub: 'Marin County', rows: 4, cols: 6, block: 50, street: 16,   // (an even number of columns: the bridge arrives by the middle street)
            center: { x: c.x, z: c.z }, heading: city.heading, base: city.base, fw: city.fw, s: city.s, side: city.side,
            streets: { ns: ['Bridgeway', 'Caledonia St', 'Spring St', 'Nevada St', 'Tomales St'], ew: ['Princess St', 'Napa St', 'Johnson St', 'Bay St', 'Harbor Dr'] },
            skyline: () => [5, 12], palette: [0xf4ead8, 0xe8d9c0, 0xd6c3a8, 0xcad6df, 0xf7f3ea], landmarks: [], parks: [[1, 1]]
        };
    }
    function empireState(city, h) {
        const stone = std(0xb9b2a4);
        const tiers = [[40, 60], [30, 110], [20, 150], [10, 180]];
        let y = 0;
        tiers.forEach(([w, top]) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, top - y, w), stone);
            put(h, city, m, 0, 0, y + (top - y) / 2); y = top;
        });
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.5, 40, 8), std(0xd8d8d8)); put(h, city, spire, 0, 0, 200);
        const p = lm(city, 0, 0); h.addBox(40, 180, 40, p.x, Terrain.height(p.x, p.z) + 90, p.z, 0);
    }
    function chrysler(city, h) {
        const steel = std(0xcfd6dc);
        const body = new THREE.Mesh(new THREE.BoxGeometry(22, 130, 22), steel); put(h, city, body, 110, -90, 65);
        for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(11 - k * 2, 8, 8), steel); put(h, city, c, 110, -90, 134 + k * 7); }
        const p = lm(city, 110, -90); h.addBox(22, 130, 22, p.x, Terrain.height(p.x, p.z) + 65, p.z, 0);
    }
    function vegasStrip(city, h) {
        // giant lit casino signs along the main avenue + a pyramid + a sphere
        const names = ['BELLAGIO', 'CAESARS', 'MIRAGE', 'LUXOR', 'VENETIAN', 'MGM'];
        names.forEach((n, k) => {
            const tex = Tex.textCanvas(512, 160, (ctx, W, H) => {
                ctx.fillStyle = ['#ff2d7a', '#ffd21e', '#3af0ff', '#ff7a1e', '#c05bff', '#28ff6a'][k]; ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = '#111'; ctx.font = 'bold 96px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n, W / 2, H / 2);
            });
            const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 8), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
            const side = k % 2 ? 1 : -1;
            put(h, city, m, side * 16, -city.D / 2 + 60 + k * 70, 14, false);
            m.rotation.y = city.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        });
        const pyr = new THREE.Mesh(new THREE.ConeGeometry(45, 70, 4), std(0x2b2f3a)); pyr.rotation.y = Math.PI / 4;
        put(h, city, pyr, city.W / 2 - 70, city.D / 2 - 70, 35);
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), new THREE.MeshStandardMaterial({ color: 0x223355, emissive: 0x2244ff, emissiveIntensity: 0.6 }));
        put(h, city, sphere, -city.W / 2 + 70, city.D / 2 - 70, 30);
    }
    function capitol(city, h) {
        const stone = std(0xf1ede4);
        const base = new THREE.Mesh(new THREE.BoxGeometry(70, 18, 30), stone); put(h, city, base, 0, 0, 9);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 20, 24), stone); put(h, city, drum, 0, 0, 28);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(13, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), stone); put(h, city, dome, 0, 0, 38);
        for (let k = 0; k < 8; k++) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 14, 8), stone); put(h, city, col, -28 + k * 8, -16, 9); }
        const p = lm(city, 0, 0); h.addBox(70, 18, 30, p.x, Terrain.height(p.x, p.z) + 9, p.z, city.heading);
    }
    function renoArch(city, h) {
        const tex = Tex.textCanvas(1024, 200, (ctx, W, H) => {
            ctx.fillStyle = '#1b1f4a'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#ffd21e'; ctx.font = 'bold 64px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('RENO — THE BIGGEST LITTLE CITY IN THE WORLD', W / 2, H / 2);
        });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(30, 6), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
        put(h, city, m, 0, -city.D / 2 + 40, 9, false); m.rotation.y = city.heading;
        [-15, 15].forEach(x => { const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 12, 1.2), h.poleMat); put(h, city, leg, x, -city.D / 2 + 40, 6); });
    }
    function oaklandCranes(city, h) {
        const white = std(0xe6e6e6);
        for (let k = 0; k < 3; k++) {
            const lx = -city.W / 2 + 40 + k * 60, lz = city.D / 2 + 40;
            [-8, 8].forEach(dx => { const leg = new THREE.Mesh(new THREE.BoxGeometry(2, 40, 2), white); put(h, city, leg, lx + dx, lz, 20); });
            const beam = new THREE.Mesh(new THREE.BoxGeometry(24, 2, 2), white); put(h, city, beam, lx, lz, 40);
            const boom = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 50), white); put(h, city, boom, lx, lz - 10, 44);
        }
    }

    function slcTemple(city, h) {
        const granite = std(0xd9d5cc);
        const base = new THREE.Mesh(new THREE.BoxGeometry(40, 30, 22), granite); put(h, city, base, 0, 0, 15);
        for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(2.2, 18, 6), granite); put(h, city, sp, -16 + (k % 3) * 16, k < 3 ? -9 : 9, 39); }
        const p = lm(city, 0, 0); h.addBox(40, 30, 22, p.x, Terrain.height(p.x, p.z) + 15, p.z, city.heading);
    }
    function denverCashRegister(city, h) {
        const glass = std(0xf0e6c8);
        const body = new THREE.Mesh(new THREE.BoxGeometry(26, 120, 18), glass); put(h, city, body, 0, 0, 60);
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 14, 24, 1, false, 0, Math.PI), glass); crown.rotation.z = Math.PI / 2; put(h, city, crown, 0, 0, 120);
        const p = lm(city, 0, 0); h.addBox(26, 120, 18, p.x, Terrain.height(p.x, p.z) + 60, p.z, city.heading);
    }
    function willisTower(city, h) {
        const black = std(0x1b1e24);
        [[0, 0, 220, 16], [-16, 0, 180, 16], [16, 0, 180, 16], [0, -16, 150, 16], [0, 16, 150, 16], [-16, -16, 110, 16], [16, 16, 110, 16]].forEach(([x, z, hh, w]) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, w), black); put(h, city, m, x, z, hh / 2);
        });
        [-5, 5].forEach(x => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 40, 6), std(0xdddddd)); put(h, city, a, x, 0, 240); });
        const p = lm(city, 0, 0); h.addBox(48, 220, 48, p.x, Terrain.height(p.x, p.z) + 110, p.z, city.heading);
    }
    function cloudGate(city, h) {
        const bean = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 }));
        bean.scale.set(1.6, 0.8, 1); put(h, city, bean, city.W / 2 - 60, -city.D / 2 + 60, 9);
    }

    // Hoover Tower at Stanford: a stone shaft with a red tile roof
    function hooverTower(city, h) {
        const stone = std(0xd9cfbb);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(12, 70, 12), stone); put(h, city, shaft, 0, 0, 35);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(9, 14, 4), std(0xa33a2a)); roof.rotation.y = Math.PI / 4; put(h, city, roof, 0, 0, 77);
        const p = lm(city, 0, 0); h.addBox(12, 70, 12, p.x, Terrain.height(p.x, p.z) + 35, p.z, city.heading);
    }

    // --- city specs: the Bay Area. Peninsula cities sit west of US-101, the bay is east of it;
    // the east-bay cities (fw: 1) sit east of I-880 with the bay on their west. `suburb` adds
    // that many columns of small houses on the far side of downtown; a `town` is a small place
    // between two cities (world.js puts two in every gap, in list order). ---
    return [
        {
            id: 'ssf', name: 'South San Francisco', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Spruce Ave', 'Maple Ave', 'Linden Ave', 'Grand Ave', 'Airport Blvd'], ew: ['Baden Ave', 'Miller Ave', 'Lux Ave', 'Armour Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 423
        },
        {
            id: 'burlingame', name: 'Burlingame', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Primrose Rd', 'Lorton Ave', 'Park Rd', 'Burlingame Ave', 'California Dr'], ew: ['Howard Ave', 'Bellevue Ave', 'Chapin Ave', 'Oak Grove Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 419
        },
        {
            id: 'sancarlos', name: 'San Carlos', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Cherry St', 'Cedar St', 'Walnut St', 'Elm St', 'Laurel St'], ew: ['San Carlos Ave', 'Holly St', 'Arroyo Ave', 'Brittan Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 409
        },
        {
            id: 'redwood', name: 'Redwood City', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Marshall St', 'Jefferson Ave', 'Middlefield Rd', 'Main St', 'Broadway'], ew: ['Woodside Rd', 'Whipple Ave', 'Brewster Ave', 'Arguello St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 406
        },
        {
            id: 'mountainview', name: 'Mountain View', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Bryant St', 'View St', 'Hope St', 'Castro St', 'Shoreline Blvd'], ew: ['El Camino Real', 'Evelyn Ave', 'Villa St', 'Dana St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 398
        },
        {
            id: 'sunnyvale', name: 'Sunnyvale', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Taaffe St', 'Frances St', 'Sunnyvale Ave', 'Murphy Ave', 'Mathilda Ave'], ew: ['Evelyn Ave', 'Washington Ave', 'McKinley Ave', 'Iowa Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 394
        },
        {
            id: 'sanleandro', name: 'San Leandro', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 1, side: 1,
            streets: { ns: ['Callan Ave', 'Estudillo Ave', 'Davis St', 'Washington Ave', 'E 14th St'], ew: ['Marina Blvd', 'Williams St', 'Juana Ave', 'Dutton Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 37
        },
        {
            id: 'sanlorenzo', name: 'San Lorenzo', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 1, side: 1,
            streets: { ns: ['Via Mercado', 'Paseo Grande', 'Grant Ave', 'Bockman Rd', 'Hesperian Blvd'], ew: ['Lewelling Blvd', 'Via Alamitos', 'Via Toledo', 'Via Arriba'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 33
        },
        {
            id: 'unioncity', name: 'Union City', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 1, side: 1,
            streets: { ns: ['Dyer St', 'Decoto Rd', 'Alvarado Blvd', 'Union City Blvd', 'Mission Blvd'], ew: ['Whipple Rd', 'Alvarado-Niles Rd', 'Smith St', 'Lowry Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 26
        },
        {
            id: 'newark', name: 'Newark', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 1, side: 1,
            streets: { ns: ['Cherry St', 'Jarvis Ave', 'Cedar Blvd', 'Thornton Ave', 'Newark Blvd'], ew: ['Mowry Ave', 'Central Ave', 'Sycamore St', 'Lake Blvd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 22
        },

        {
            id: 'sf', name: 'San Francisco', sub: 'Downtown', rows: 8, cols: 8, block: 56, street: 18, suburb: 2,   // (keep cols + suburb even: the Golden Gate leaves by the middle street)
            hills: (lx, lz) => 4.5 * Math.sin(lx / 80) * Math.cos(lz / 65) + 2 * Math.sin((lx + lz) / 50),
            streets: { ns: ['Divisadero St', 'Fillmore St', 'Van Ness Ave', 'Polk St', 'Powell St', 'Grant Ave', 'Kearny St', 'Montgomery St', 'Embarcadero'],
                       ew: ['Market St', 'Mission St', 'Geary St', 'Lombard St', 'Bush St', 'California St', 'Broadway'] },
            skyline: (d) => d < 0.3 ? [60, 150] : d < 0.6 ? [15, 40] : [8, 16],
            palette: [0xf2ead9, 0xe6d9c4, 0xd9c8b4, 0xbfc9d6, 0xf7f3ea],
            landmarks: [transamerica, goldenGate], extraRoads: goldenGateRoad, shape: sfBay, satellite: sausalito, side: -1, bridge: { to: 'oakland', name: 'I-80 Bay Bridge', style: 'suspension' }, exitNumber: 1, parks: [[1, 4], [4, 1], [6, 6]]
        },
        {
            id: 'sanmateo', name: 'San Mateo', sub: 'Downtown', rows: 6, cols: 7, block: 56, street: 18, side: -1, suburb: 2,
            streets: { ns: ['Alameda de las Pulgas', 'Norfolk St', 'El Camino Real', 'B St', 'Delaware St', 'Claremont St', 'Humboldt St', 'Railroad Ave'],
                       ew: ['3rd Ave', '4th Ave', 'Baldwin Ave', 'Tilton Ave', 'Peninsula Ave'] },
            skyline: (d) => d < 0.3 ? [14, 36] : [6, 14],
            palette: [0xf0e6d2, 0xe2d5bd, 0xd0c3ac, 0xc4ced8, 0xf5f1e8],
            landmarks: [], bridge: { to: 'hayward', name: 'CA-92 San Mateo-Hayward Bridge', style: 'trestle' }, exitNumber: 414, parks: [[1, 2]]
        },
        {
            id: 'paloalto', name: 'Palo Alto', sub: 'University Ave', rows: 6, cols: 7, block: 56, street: 18, suburb: 2, side: -1,
            streets: { ns: ['Cowper St', 'Webster St', 'El Camino Real', 'Alma St', 'Emerson St', 'Bryant St', 'Waverley St', 'Middlefield Rd'],
                       ew: ['University Ave', 'Hamilton Ave', 'Lytton Ave', 'Forest Ave', 'Homer Ave'] },
            skyline: () => [6, 16],
            palette: [0xf4ead6, 0xe9dcc3, 0xd8cdb6, 0xc9d3dc, 0xf7f3ea],
            landmarks: [hooverTower], bridge: { to: 'fremont', name: 'CA-84 Dumbarton Bridge', style: 'low' }, exitNumber: 402, parks: [[2, 1]]
        },
        {
            id: 'sanjose', name: 'San Jose', sub: 'Downtown', rows: 8, cols: 8, block: 56, street: 18, side: -1, suburb: 2,
            streets: { ns: ['Bird Ave', 'Vine St', 'Market St', '1st St', '2nd St', '3rd St', '4th St', 'Almaden Blvd', 'Guadalupe Pkwy'],
                       ew: ['Santa Clara St', 'San Fernando St', 'San Carlos St', 'Julian St', 'St James St', 'Park Ave', 'William St'] },
            skyline: (d) => d < 0.35 ? [30, 90] : d < 0.7 ? [10, 26] : [6, 14],
            palette: [0xe8dfd0, 0xd9ccb6, 0xbfc8d0, 0xf1ece2, 0x9aa3ad],
            landmarks: [], exitNumber: 385, parks: [[2, 3], [6, 5]]
        },
        {
            id: 'oakland', name: 'Oakland', sub: 'Jack London Square', rows: 7, cols: 7, block: 60, street: 18, suburb: 2,
            streets: { ns: ['Park Blvd', 'Fruitvale Ave', 'Broadway', 'Telegraph Ave', 'Webster St', 'Harrison St', 'Franklin St', 'Lakeside Dr'],
                       ew: ['Grand Ave', '14th St', '12th St', 'MacArthur Blvd', 'Embarcadero West', 'Lake Merritt Blvd'] },
            skyline: (d) => d < 0.3 ? [30, 90] : d < 0.6 ? [12, 30] : [7, 14],
            palette: [0xc8b89a, 0xb0a08a, 0xa8b4bc, 0xd4c7b0, 0x8c8c8c],
            landmarks: [oaklandCranes], fw: 1, side: 1, exitNumber: 42, parks: [[2, 2]]
        },
        {
            id: 'hayward', name: 'Hayward', sub: 'Downtown', rows: 6, cols: 7, block: 56, street: 18, fw: 1, side: 1, suburb: 2,
            streets: { ns: ['Soto Rd', 'Harder Rd', 'Foothill Blvd', 'Mission Blvd', 'Main St', 'Watkins St', 'Grand St', 'Jackson St'],
                       ew: ['A St', 'B St', 'C St', 'D St', 'Tennyson Rd'] },
            skyline: () => [6, 16],
            palette: [0xe6dcc8, 0xd6c8ae, 0xc9bfae, 0xbcc8d2, 0xf2eee4],
            landmarks: [], exitNumber: 31, parks: [[1, 1]]
        },
        {
            id: 'fremont', name: 'Fremont', sub: 'Centerville', rows: 6, cols: 7, block: 56, street: 18, fw: 1, side: 1, suburb: 2,
            streets: { ns: ['Blacow Rd', 'Gomes Rd', 'Fremont Blvd', 'Paseo Padre Pkwy', 'Mowry Ave', 'Peralta Blvd', 'Thornton Ave', 'Central Ave'],
                       ew: ['Stevenson Blvd', 'Walnut Ave', 'Capitol Ave', 'Liberty St', 'Beacon Ave'] },
            skyline: () => [5, 14],
            palette: [0xefe6d4, 0xe0d4bc, 0xd2c6b0, 0xc2ccd6, 0xf6f2ea],
            landmarks: [], exitNumber: 19, parks: [[2, 2]]
        },
        // --- the towns on I-280 (fw: 2) and Highway 1 (fw: 3), west of the peninsula. Each sits
        // level with the US-101 city named in `beside`, on the side of its freeway that faces
        // US-101; world.js joins the pairs with country roads. ---
        {
            id: 'dalycity', name: 'Daly City', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 2, side: 1, beside: 'sf',
            streets: { ns: ['Mission St', 'Junipero Serra Blvd', 'Hillside Blvd', 'Southgate Ave', 'Skyline Blvd'], ew: ['John Daly Blvd', 'Westlake Ave', 'Eastmoor Ave', 'School St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 47
        },
        {
            id: 'crystalsprings', name: 'Crystal Springs', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 2, side: 1, beside: 'sanmateo',
            streets: { ns: ['Skyline Blvd', 'Polhemus Rd', 'Bunker Hill Dr', 'Parrott Dr', 'Canada Rd'], ew: ['Crystal Springs Rd', 'Hayne Rd', 'Black Mountain Rd', 'Ralston Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 34
        },
        {
            id: 'woodside', name: 'Woodside', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 2, side: 1, beside: 'paloalto',
            streets: { ns: ['Canada Rd', 'Mountain Home Rd', 'Kings Mountain Rd', 'Albion Ave', 'Whiskey Hill Rd'], ew: ['Woodside Rd', 'Tripp Rd', 'Raymundo Dr', 'Glenwood Ave'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 25
        },
        {
            id: 'cupertino', name: 'Cupertino', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 2, side: 1, beside: 'sanjose',
            streets: { ns: ['De Anza Blvd', 'Stelling Rd', 'Wolfe Rd', 'Blaney Ave', 'Bubb Rd'], ew: ['Stevens Creek Blvd', 'Homestead Rd', 'McClellan Rd', 'Bollinger Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 12
        },
        {
            id: 'pacifica', name: 'Pacifica', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 3, side: 1, beside: 'sf',
            streets: { ns: ['Palmetto Ave', 'Oceana Blvd', 'Francisco Blvd', 'Esplanade Ave', 'Monterey Rd'], ew: ['Paloma Ave', 'Clarendon Rd', 'Sharp Park Rd', 'Manor Dr'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 505
        },
        {
            id: 'halfmoonbay', name: 'Half Moon Bay', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 3, side: 1, beside: 'sanmateo',
            streets: { ns: ['Main St', 'Purissima St', 'Church St', 'Johnston St', 'Cabrillo Hwy'], ew: ['Kelly Ave', 'Mill St', 'Correas St', 'Filbert St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 29
        },
        // --- Highway 256 (fw: 4) has one city, Napa, north of Sausalito (the owner asked, Dec
        // 2026). world.js runs Fairies Boulevard out of Sausalito's far edge and straight into
        // the freeway's southern end. Its side is the one the main exit serves coming north. ---
        {
            id: 'napa', name: 'Napa', sub: 'Downtown', rows: 6, cols: 7, block: 56, street: 18, fw: 4, side: -1, suburb: 2,
            streets: { ns: ['Silverado Trail', 'Soscol Ave', 'Main St', 'Coombs St', 'Jefferson St', 'Franklin St', 'Seminary St', 'California Blvd'],
                       ew: ['1st St', '2nd St', '3rd St', 'Pearl St', 'Lincoln Ave'] },
            skyline: () => [6, 16],
            palette: [0xf3e7d0, 0xe6d6b8, 0xd9c7a6, 0xc7d1d8, 0xf6f1e6],
            landmarks: [], exitNumber: 18, parks: [[2, 2]]
        },
        // --- US-101 south of San Jose (`south`: the owner asked, Dec 31 2026, for the real layout to
        // Los Angeles): the real places on the real US-101, in the order you pass them. They are on
        // fw 0 like the peninsula, but world.js gives them their own places past San Jose. `late`
        // keeps them at the end of the robbery's list of levels, so nobody's level moved. ---
        {
            id: 'gilroy', name: 'Gilroy', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Monterey Rd', 'Church St', 'Eigleberry St', 'Wren Ave', 'Santa Teresa Blvd'], ew: ['Leavesley Rd', '1st St', '6th St', '10th St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 357
        },
        {
            id: 'salinas', name: 'Salinas', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Main St', 'Salinas St', 'Monterey St', 'Pajaro St', 'Sherwood Dr'], ew: ['Market St', 'Alisal St', 'Laurel Dr', 'Boronda Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 329
        },
        {
            id: 'kingcity', name: 'King City', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Broadway St', '1st St', '2nd St', '3rd St', 'Canal St'], ew: ['Lynn St', 'Ellis St', 'Bassett St', 'Division St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 282
        },
        {
            id: 'pasorobles', name: 'Paso Robles', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Spring St', 'Pine St', 'Park St', 'Riverside Ave', 'Vine St'], ew: ['12th St', '13th St', '24th St', 'Niblick Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 231
        },
        {
            id: 'slo', name: 'San Luis Obispo', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Higuera St', 'Marsh St', 'Monterey St', 'Santa Rosa St', 'Broad St'], ew: ['Chorro St', 'Osos St', 'Foothill Blvd', 'Madonna Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 203
        },
        {
            id: 'santamaria', name: 'Santa Maria', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Broadway', 'Miller St', 'Blosser Rd', 'College Dr', 'Bradley Rd'], ew: ['Main St', 'Betteravia Rd', 'Stowell Rd', 'Donovan Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 171
        },
        {
            id: 'santabarbara', name: 'Santa Barbara', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['State St', 'Chapala St', 'Anacapa St', 'Santa Barbara St', 'Milpas St'], ew: ['Cabrillo Blvd', 'Carrillo St', 'Mission St', 'Haley St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 98
        },
        {
            id: 'ventura', name: 'Ventura', sub: 'Downtown', town: true, south: true, late: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, side: -1,
            streets: { ns: ['Main St', 'Thompson Blvd', 'Telegraph Rd', 'Victoria Ave', 'Seaward Ave'], ew: ['California St', 'Mills Rd', 'Harbor Blvd', 'Telephone Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 70
        },
        {
            id: 'la', name: 'Los Angeles', sub: 'Downtown', south: true, late: true, rows: 8, cols: 8, block: 56, street: 18, side: -1, suburb: 2,
            streets: { ns: ['Figueroa St', 'Flower St', 'Hope St', 'Grand Ave', 'Olive St', 'Hill St', 'Broadway', 'Spring St', 'Main St'],
                       ew: ['Sunset Blvd', 'Temple St', '1st St', '3rd St', 'Wilshire Blvd', '7th St', 'Olympic Blvd', 'Pico Blvd', 'Venice Blvd'] },
            skyline: (d) => d < 0.35 ? [34, 100] : d < 0.7 ? [10, 28] : [6, 14],
            palette: [0xf3e7d0, 0xe6d6b8, 0xd9c7a6, 0xc7d1d8, 0xf6f1e6],
            landmarks: [], exitNumber: 3, parks: [[3, 4]]
        },
        // --- I-80 (fw: 5) runs east and then north to Truckee (the owner asked, Dec 31 2026: the
        // real freeway to Truckee and its real cities): in the order you pass them, as on the real
        // road. Sacramento is a city, the rest are towns. world.js gives each its place. ---
        {
            id: 'vallejo', name: 'Vallejo', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Sonoma Blvd', 'Tuolumne St', 'Broadway', 'Amador St', 'Sacramento St'], ew: ['Georgia St', 'Tennessee St', 'Redwood St', 'Springs Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 30
        },
        {
            id: 'fairfield', name: 'Fairfield', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Pennsylvania Ave', 'Jefferson St', 'Union Ave', 'Washington St', 'Beck Ave'], ew: ['Texas St', 'Travis Blvd', 'Air Base Pkwy', 'Kentucky St'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 44
        },
        {
            id: 'vacaville', name: 'Vacaville', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Merchant St', 'Davis St', 'Depot St', 'Peabody Rd', 'Nut Tree Rd'], ew: ['Monte Vista Ave', 'Alamo Dr', 'Elmira Rd', 'Marshall Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 55
        },
        {
            id: 'davis', name: 'Davis', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Anderson Rd', 'B St', 'F St', 'Pole Line Rd', 'Mace Blvd'], ew: ['Russell Blvd', 'Covell Blvd', '5th St', 'Cowell Blvd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 72
        },
        {
            id: 'sacramento', name: 'Sacramento', sub: 'Downtown', rows: 6, cols: 7, block: 56, street: 18, fw: 5, side: 1, suburb: 2, late: true,
            streets: { ns: ['3rd St', '5th St', '7th St', '9th St', '10th St', '12th St', '15th St', '16th St'],
                       ew: ['I St', 'J St', 'K St', 'L St', 'Capitol Mall', 'N St', 'P St'] },
            skyline: () => [8, 22],
            palette: [0xf3e7d0, 0xe6d6b8, 0xd9c7a6, 0xc7d1d8, 0xf6f1e6],
            landmarks: [], exitNumber: 86, parks: [[2, 3]]
        },
        {
            id: 'roseville', name: 'Roseville', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Sunrise Ave', 'Harding Blvd', 'Riverside Ave', 'Vernon St', 'Foothills Blvd'], ew: ['Douglas Blvd', 'Atlantic St', 'Cirby Way', 'Eureka Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 103
        },
        {
            id: 'auburn', name: 'Auburn', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['High St', 'Lincoln Way', 'Nevada St', 'Auburn Folsom Rd', 'Bell Rd'], ew: ['Elm Ave', 'Maple St', 'Sacramento St', 'Foresthill Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 119
        },
        {
            id: 'colfax', name: 'Colfax', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Main St', 'Auburn St', 'Church St', 'Rising Sun Rd', 'Canyon Way'], ew: ['Grass Valley St', 'Depot St', 'Oak St', 'Placer Hills Rd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 135
        },
        {
            id: 'truckee', name: 'Truckee', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 5, late: true,
            streets: { ns: ['Donner Pass Rd', 'Bridge St', 'Spring St', 'Jibboom St', 'Glenshire Dr'], ew: ['Commercial Row', 'West River St', 'Brockway Rd', 'Northwoods Blvd'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 185
        },
        // --- I-680 (fw: 6) has one town, San Ramon (the owner asked, Dec 2026: "an exit called
        // Farm Hill Road. You take that exit, and you go a little bit on Farm Hill Road, and then
        // you reach San Ramon"). `exitName` is what its exit boards say over the town's name, and
        // `collectorName` the road the exit comes down onto: its frontage road. ---
        {
            id: 'sanramon', name: 'San Ramon', sub: 'Downtown', town: true, rows: 5, cols: 2, suburb: 3, block: 44, street: 14, fw: 6, side: 1,
            exitName: 'Farm Hill Road', collectorName: 'Farm Hill Road',
            streets: { ns: ['San Ramon Valley Blvd', 'Alcosta Blvd', 'Bollinger Canyon Rd', 'Crow Canyon Rd', 'Norris Canyon Rd'], ew: ['Montevideo Dr', 'Pine Valley Rd', 'Broadmoor Dr', 'Davona Dr'] },
            skyline: () => [5, 10],
            palette: [0xf1e8d6, 0xe3d6c0, 0xd6c9b2, 0xc6d0da, 0xf5f1e8],
            landmarks: [], exitNumber: 34
        }
    ];
})();
