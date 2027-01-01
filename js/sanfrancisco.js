// Bay Area Driver 1 — what San Francisco has of the real city (the owner asked, Jan 2027:
// "copy the real San Francisco"). The grid stays the game's own (city.js), but its streets have
// their real names in their real order, the towers stand where the real Financial District is,
// the hills are where the real hills are, and the famous places stand on their real corners.
//
// In the city's own frame x grows to the east and z to the north. North-south streets are
// numbered from the west (0 Baker St .. 10 The Embarcadero), east-west ones from the south
// (0 Mission St .. 8 Jefferson St). `block(j, i)` is the block north-east of corner (j, i).
// Every landmark is a Group in the middle of its block, x east and z north, merged with the
// rest of the city (batch.js); all of them share one vertex-colour material.
window.SanFrancisco = (function () {
    const F = {};
    F.streets = {
        ns: ['Baker St', 'Divisadero St', 'Fillmore St', 'Laguna St', 'Gough St', 'Van Ness Ave', 'Powell St', 'Grant Ave', 'Kearny St', 'Montgomery St', 'The Embarcadero'],
        ew: ['Mission St', 'Market St', 'Geary St', 'Sutter St', 'Bush St', 'California St', 'Broadway', 'Lombard St', 'Jefferson St']
    };
    const PITCH = 74, W = 740, D = 592;                                     // (56 m blocks and 18 m streets, 10 by 8)
    const X = (j) => -W / 2 + j * PITCH, Z = (i) => -D / 2 + i * PITCH;
    // the hills: Nob Hill at California and Powell, Russian Hill west of it over Lombard St,
    // Telegraph Hill under Coit Tower, Pacific Heights; flat by the water and South of Market
    const HILLS = [[X(6) - 10, Z(5), 13, 85], [X(5) + 10, Z(7) - 20, 12, 75], [X(8) + 37, Z(6) + 37, 11, 62], [X(3), Z(5), 10, 95]];
    F.hills = (x, z) => HILLS.reduce((h, [hx, hz, up, r]) => h + up * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r)), 0);
    // how high the buildings are: the Financial District and South of Market in the east, hotels
    // on Nob Hill and round Union Square, low everywhere else
    F.skyline = (d, x, z) => {
        const j = (x + W / 2) / PITCH, i = (z + D / 2) / PITCH;
        if (i >= 6) return [8, 14];                                         // North Beach, Fisherman's Wharf
        if (j >= 8) return [70, 165];
        if (j >= 7) return [35, 95];
        if (j >= 6) return [20, 50];
        return j >= 5 ? [12, 32] : [8, 15];
    };
    // blocks with no ordinary buildings on them: [column, row]
    F.reserved = [[8, 5], [9, 0], [8, 4], [8, 6], [9, 1], [5, 7], [2, 0], [2, 7], [5, 0], [6, 2]];

    const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear().getHex();
    let paint = null, shiny = null, grass = null;
    const WHITE = 0xf2f0ea, STONE = 0xd9d2c0, DARK = 0x2a3038, GLASS = 0x2c4866, GREEN = 0x2f6b36, GOLD = 0xd9a520;
    function spot(city, h, x, z, high) {
        paint = paint || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
        shiny = shiny || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.55 });
        grass = grass || new THREE.MeshStandardMaterial({ color: 0x3a8030, map: Tex.grass, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
        const g = new THREE.Group(), p = city.toWorld(x, z), ground = high === undefined ? Terrain.height(p.x, p.z) + 0.3 : high;
        g.position.set(p.x, ground, p.z); g.rotation.y = city.heading; h.addMesh(g, false);
        const K = { g, ground };
        K.put = (geom, color, px, py, pz, ry, gloss) => {
            const o = new THREE.Mesh(geom, gloss ? shiny : paint); o.userData.color = lin(color);
            o.position.set(px, py, pz); if (ry) o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); return o;
        };
        K.box = (w, hh, d, color, px, py, pz, ry, gloss) => K.put(new THREE.BoxGeometry(w, hh, d), color, px, py, pz, ry, gloss);
        K.tube = (r1, r2, hh, color, px, py, pz, n, gloss) => K.put(new THREE.CylinderGeometry(r1, r2, hh, n || 20), color, px, py, pz, 0, gloss);
        K.solid = (w, hh, d, px, pz) => { const q = city.toWorld(x + px, z + pz); h.addBox(w, hh, d, q.x, ground + hh / 2, q.z, city.heading); };
        K.post = (px, pz, r, hh) => { const q = city.toWorld(x + px, z + pz); Solids.add(city, q.x, ground, q.z, r, hh); };
        // words on a board; ry 0 reads from the north, Math.PI south, Math.PI / 2 east, -Math.PI / 2 west
        K.sign = (text, w, hh, px, py, pz, ry, bg, fg) => {
            const tex = Tex.textCanvas(1024, Math.max(64, Math.round(1024 * hh / w)), (c, cw, ch) => {
                c.fillStyle = bg; c.fillRect(0, 0, cw, ch); c.fillStyle = fg || '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
                let size = ch * 0.72; do { c.font = 'bold ' + size + 'px Helvetica, Arial'; size *= 0.94; } while (c.measureText(text).width > cw - 40);
                c.fillText(text, cw / 2, ch / 2);
            });
            const o = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex })); o.position.set(px, py, pz); o.rotation.y = ry; g.add(o); return o;
        };
        K.lawn = (size) => city.meshes.push(Road.drapedQuad(p.x, p.z, size, city.heading, grass, 0.34, 8));
        return K;
    }
    const block = (city, h, j, i) => spot(city, h, X(j) + PITCH / 2, Z(i) + PITCH / 2);

    // the Transamerica Pyramid, 260 m (853 ft): white ribs and dark windows, floor over floor,
    // the two wings up its east and west sides and the spire
    function pyramid(city, h) {
        const K = block(city, h, 8, 5), TOP = 212, R = 31, r = (y) => R * (1 - y / 246), slice = (a, b, color, out) => K.put(new THREE.CylinderGeometry(r(b) + out, r(a) + out, b - a, 4), color, 0, (a + b) / 2, 0, Math.PI / 4);
        K.box(50, 9, 50, STONE, 0, -4, 0);
        for (let k = -5; k <= 5; k++) [-1, 1].forEach(s => { K.box(1, 9, 1, WHITE, k * 4, 4.5, s * 20.6); K.box(1, 9, 1, WHITE, s * 20.6, 4.5, k * 4); });   // (the open legs it stands on)
        slice(0, 8, DARK, -2);
        for (let y = 8; y < TOP; y += 6) { slice(y, y + 3.4, WHITE, 0); slice(y + 3.4, y + 6, GLASS, -0.35); }
        [-1, 1].forEach(s => K.box(5, 78, 8, WHITE, s * 8.5, 152, 0));
        K.put(new THREE.CylinderGeometry(0.3, r(TOP), 48, 4), 0xdfe3e6, 0, TOP + 24, 0, Math.PI / 4, true);
        K.solid(42, 200, 42, 0, 0);
    }
    // Salesforce Tower, 326 m (1,070 ft), the tallest: a rounded glass tower that narrows to its crown
    function salesforce(city, h) {
        const K = block(city, h, 9, 0), R = (y) => 23 * (y < 130 ? 1 : 1 - 0.42 * Math.pow((y - 130) / 196, 1.9));
        K.tube(25, 25, 9, STONE, 0, -4, 0, 24);
        for (let y = 0; y < 290; y += 7.25) { K.put(new THREE.CylinderGeometry(R(y + 5.6), R(y), 5.6, 24), 0x8fb4cf, 0, y + 2.8, 0, 0, true); K.tube(R(y + 7.25) + 0.25, R(y + 5.6) + 0.25, 1.65, WHITE, 0, y + 6.4, 0, 24); }
        K.put(new THREE.CylinderGeometry(R(326), R(290), 36, 24, 1, true), 0xdbe7ef, 0, 308, 0, 0, true); K.tube(R(326) - 1, R(326) - 1, 1, WHITE, 0, 322, 0, 24);
        K.solid(40, 220, 40, 0, 0);
        K.sign('SALESFORCE TOWER', 16, 1.6, 23.6, 6.5, 0, Math.PI / 2, '#1b5fae');
    }
    // 555 California Street, 237 m: dark brown granite, all bay windows
    function california555(city, h) {
        const K = block(city, h, 8, 4);
        K.box(46, 9, 36, 0x3a2620, 0, -4, 0); K.box(42, 237, 31, 0x4a2f27, 0, 118.5, 0);
        for (let k = 0; k < 8; k++) [-1, 1].forEach(s => K.box(2.6, 230 - (k % 3) * 9, 2.2, 0x5d3d33, -18.4 + k * 5.25, 115 - (k % 3) * 4.5, s * 16));
        for (let k = 0; k < 6; k++) [-1, 1].forEach(s => K.box(2.2, 230 - (k % 3) * 9, 2.6, 0x5d3d33, s * 21.4, 115 - (k % 3) * 4.5, -13 + k * 5.2));
        for (let y = 8; y < 232; y += 8) K.box(42.5, 1.6, 31.5, 0x1b1a1e, 0, y, 0, 0, true);
        K.solid(46, 200, 35, 0, 0); K.sign('555 CALIFORNIA ST', 14, 1.5, 0, 5, -17.6, Math.PI, '#2a1a15', '#f0d9a8');
    }
    // Coit Tower, 64 m, on top of Telegraph Hill
    function coit(city, h) {
        const K = block(city, h, 8, 6); K.lawn(52);
        K.box(18, 8, 18, WHITE, 0, 0, 0); K.solid(18, 30, 18, 0, 0);
        K.tube(5, 5.4, 50, WHITE, 0, 29, 0, 24);
        for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; K.tube(0.5, 0.5, 50, 0xe2dfd6, Math.cos(a) * 5.2, 29, Math.sin(a) * 5.2, 6); }
        K.tube(5.7, 5.7, 1.2, WHITE, 0, 54, 0, 24); K.tube(4.6, 4.6, 7, 0x3b4450, 0, 58, 0, 24);
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; K.box(1.9, 7, 1.2, WHITE, Math.cos(a) * 4.9, 58, Math.sin(a) * 4.9, -a + Math.PI / 2); }
        K.tube(5.3, 5.3, 1.6, WHITE, 0, 62.2, 0, 24); K.tube(4.4, 4.4, 1.6, WHITE, 0, 63.6, 0, 24);
        K.sign('COIT TOWER', 8, 1.2, 0, 5.6, -9.1, Math.PI, '#4b5a3a');
        for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, x = Math.cos(a) * 21, z = Math.sin(a) * 21; tree(K, x, z, 7 + k % 3); }
    }
    function tree(K, x, z, tall) { K.tube(0.3, 0.45, tall * 0.5, 0x6a4a30, x, tall * 0.2, z, 6); K.put(new THREE.ConeGeometry(tall * 0.3, tall * 0.8, 8), 0x2c5a34, x, tall * 0.75, z); K.post(x, z, 0.5, 5); }
    function palm(K, x, z, tall) {
        K.tube(0.25, 0.4, tall, 0x7a5a3a, x, tall / 2, z, 7); K.post(x, z, 0.5, 6);
        for (let k = 0; k < 6; k++) { const leaf = K.box(3.4, 0.12, 0.8, 0x2f8a3c, x + Math.cos(k * 1.05) * 1.5, tall, z + Math.sin(k * 1.05) * 1.5, -k * 1.05); leaf.rotation.z = -0.35; }
    }
    // the Ferry Building on the Embarcadero at the foot of Market St, with its clock tower of 75 m
    function ferry(city, h) {
        const K = block(city, h, 9, 1), x0 = 12;
        K.box(24, 9, 54, STONE, x0, -4, 0); K.box(22, 13, 52, 0xe3ddcf, x0, 6.5, 0); K.solid(24, 14, 54, x0, 0);
        for (let z = -23; z <= 23; z += 5.1) [-1, 1].forEach(s => { K.box(0.5, 7, 3.2, GLASS, x0 + s * 11, 5, z, 0, true); K.put(new THREE.CylinderGeometry(1.6, 1.6, 0.5, 14), GLASS, x0 + s * 11, 8.5, z, 0, true).rotation.z = Math.PI / 2; });
        K.box(16, 2.4, 50, 0x8b9299, x0, 14, 0); K.box(8, 1.6, 48, 0xb9d3de, x0, 15.9, 0, 0, true);
        K.box(9, 46, 9, 0xe3ddcf, x0, 23, 0);
        [-1, 1].forEach(s => { [0, 1].forEach(q => { const face = K.tube(3.4, 3.4, 0.3, WHITE, x0 + (q ? 0 : s * 4.6), 41, q ? s * 4.6 : 0, 24); if (q) face.rotation.x = Math.PI / 2; else face.rotation.z = Math.PI / 2;
            K.box(q ? 0.3 : 0.2, 2.6, q ? 0.2 : 0.3, 0x111111, x0 + (q ? 0 : s * 4.85), 42.1, q ? s * 4.85 : 0); K.box(q ? 1.8 : 0.2, 0.3, q ? 0.2 : 1.8, 0x111111, x0 + (q ? 0.8 : s * 4.85), 41, q ? s * 4.85 : 0.8); }); });
        [[7.4, 7, 50], [5.8, 6, 56.5], [4.2, 5.5, 62]].forEach(([w, hh, y]) => { K.box(w, hh, w, 0x59636c, x0, y, 0); [-1, 1].forEach(a => [-1, 1].forEach(b => K.box(0.9, hh, 0.9, WHITE, x0 + a * w / 2, y, b * w / 2))); K.box(w + 1.6, 0.7, w + 1.6, WHITE, x0, y + hh / 2, 0); });
        K.put(new THREE.ConeGeometry(2.2, 6, 12), WHITE, x0, 68, 0); K.box(0.2, 5, 0.2, DARK, x0, 73, 0);
        K.sign('PORT OF SAN FRANCISCO', 34, 2.6, x0 + 11.2, 17, 0, Math.PI / 2, '#8a1620', '#ffe9c0'); K.sign('FERRY BUILDING', 22, 2.2, x0 - 11.2, 11.6, 0, -Math.PI / 2, '#8a1620', '#ffe9c0');
        for (let z = -22; z <= 22; z += 11) palm(K, -14, z, 10);
    }
    // the crooked block of Lombard St: a red brick road with eight turns down between flower beds
    function lombard(city, h) {
        const K = block(city, h, 5, 7); K.lawn(55);
        const line = [], at = (t) => { const x = -28 + 56 * t; return { x, z: Math.sin(t * Math.PI * 8) * 11 * Math.min(1, 8 * t, 8 * (1 - t)) }; };
        for (let k = 0; k <= 220; k++) line.push(at(k / 220));
        const cx = X(5) + PITCH / 2, cz = Z(7) + PITCH / 2, y = (x, z) => { const q = city.toWorld(cx + x, cz + z); return Terrain.height(q.x, q.z) - K.ground; };
        const strip = (half, up, color) => {
            const pos = [], idx = [];
            line.forEach((p, k) => {
                const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
                [-1, 1].forEach(s => { const x = p.x - dz / l * half * s, z = p.z + dx / l * half * s; pos.push(x, y(x, z) + up, z); });
                if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
            });
            const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); geo.setIndex(idx); geo.computeVertexNormals();
            if (geo.attributes.normal.getY(0) < 0) { geo.setIndex(idx.map((v, n) => (n % 3 === 1 ? idx[n + 1] : n % 3 === 2 ? idx[n - 1] : v))); geo.computeVertexNormals(); }
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, n) => (n % 3 === 1 ? 1 : 0)), 3));   // (lit as flat ground: the strip folds over itself inside the tight bends)
            K.put(geo, color, 0, 0, 0).castShadow = false;
        };
        strip(2.9, 0.56, 0xd8d2c6); strip(2.45, 0.62, 0x9c4a36);
        // the flower beds in every bend, clear of the bricks
        for (let k = 0; k < 90; k++) {
            const x = -26 + (k * 7.3) % 52, z = -13 + (k * 4.7) % 26;
            if (line.some(p => Math.hypot(p.x - x, p.z - z) < 4)) continue;
            K.put(new THREE.SphereGeometry(0.9 + (k % 3) * 0.2, 7, 5), [0x2f6b36, 0xd97ab0, 0x3b7d3f, 0x7f8fe0][k % 4], x, y(x, z) + 0.6, z);
        }
        // the houses either side
        for (let k = 0; k < 6; k++) [-1, 1].forEach(s => victorian(K, -21 + k * 8.4, s * 21.5, s > 0 ? Math.PI : 0, [0xe8dcc4, 0xd8c4ae, 0xc9d3d8, 0xe6cfc0][(k + (s > 0 ? 1 : 0)) % 4], y(-21 + k * 8.4, s * 21.5)));
        K.sign('LOMBARD ST · CROOKEDEST STREET', 11, 1.3, -27.5, 4, -6, -Math.PI / 2, '#0b5a34'); K.box(0.2, 4, 0.2, DARK, -27.4, 2, -6);
    }
    // a Victorian house, 7 m wide, its front toward +z (turned by ry): bay window, steps, gable
    function victorian(K, x, z, ry, color, up) {
        const c = Math.cos(ry), s = Math.sin(ry), y = up || 0, part = (w, hh, d, col, px, py, pz) => K.box(w, hh, d, col, x + px * c + pz * s, y + py, z - px * s + pz * c, ry);
        part(6.9, 13, 11, color, 0, 3.6, 0);
        part(3, 7, 1.4, WHITE, -1.5, 5, 6); part(2.3, 2, 0.4, GLASS, -1.5, 3.6, 6.6); part(2.3, 2, 0.4, GLASS, -1.5, 7, 6.6);
        part(1.3, 2.6, 0.3, 0x5a2a22, 2, 2.9, 5.6); part(1.9, 1.6, 2.6, STONE, 2, 0.8, 6.6); part(1.2, 1.9, 0.3, GLASS, 2, 7, 5.6);
        [4.9, 8.6].forEach(h2 => part(7.1, 0.35, 11.3, WHITE, 0, h2, 0));
        const roof = new THREE.BufferGeometry(), a = 3.7, hh = 4.2, d = 6.1;    // (the gable, its front painted like the house)
        const v = [[-a, 0, d], [a, 0, d], [0, hh, d], [-a, 0, -d], [a, 0, -d], [0, hh, -d]], f = [0, 1, 2, 4, 3, 5, 1, 4, 5, 1, 5, 2, 3, 0, 2, 3, 2, 5];
        roof.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(k => v[k]), 3)); roof.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(f.length * 2), 2)); roof.computeVertexNormals();
        K.put(roof, color, x, y + 10.1, z, ry); part(1.6, 1.6, 0.3, WHITE, 0, 11.4, 6.1);
        [-1, 1].forEach(q => { const t = part(0.5, 5.9, 0.5, WHITE, q * 1.9, 12.2, 6.1); t.rotation.order = 'YXZ'; t.rotation.z = q * 0.72; });
        K.solid(6.9, 12, 11, x, z);
    }
    // the Painted Ladies on Steiner St, seven in a row looking over the grass of Alamo Square
    function ladies(city, h) {
        const K = block(city, h, 2, 0); K.lawn(54);
        [0x8fb0c9, 0xe9d9a8, 0xa9c4a0, 0xe2b7a0, 0xc7b2d6, 0xf0e3c8, 0x7f9fb0].forEach((c, k) => victorian(K, -22 + k * 7.3, 17, Math.PI, c));
        [[-20, -18], [-8, -22], [7, -20], [20, -17], [-24, -6], [24, -5]].forEach(([x, z], k) => tree(K, x, z, 8 + k % 3));
        K.box(50, 0.15, 2.2, 0xcfc8b6, 0, 0.1, 3); K.sign('ALAMO SQUARE', 7, 1.1, 0, 2, -25, Math.PI, '#5a3a22'); [-3, 3].forEach(x => K.box(0.2, 2, 0.2, DARK, x, 1, -24.9));
    }
    // the Palace of Fine Arts: the rotunda by its lagoon, with the rows of columns behind
    function palace(city, h) {
        const K = block(city, h, 2, 7), TAN = 0xd3a97c; K.lawn(55);
        K.tube(15, 15, 0.25, 0x3f7f96, 0, 0.35, -13, 32, true);
        for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2, x = Math.cos(a) * 9.5, z = 11 + Math.sin(a) * 9.5; K.box(3, 17, 3, TAN, x, 7.5, z, -a); K.tube(0.6, 0.7, 15, 0xe2bd92, x * 1.24, 7.5, 11 + (z - 11) * 1.24, 10); K.post(x, z, 1.8, 15); }
        K.tube(12.6, 12.6, 3, TAN, 0, 17.4, 11, 8); K.tube(11, 11.6, 4, 0xe2bd92, 0, 20.8, 11, 24);
        K.put(new THREE.SphereGeometry(10.8, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xb9683f, 0, 22.6, 11);
        [-1, 1].forEach(s => { for (let k = 0; k < 5; k++) { const x = s * (15 + k * 2.4), z = 14 - k * k * 1.1; K.tube(0.7, 0.8, 11, TAN, x, 5.5, z, 10); K.box(3.4, 1.4, 3.4, 0xe2bd92, x, 11.5, z); K.post(x, z, 0.9, 10); } });
        K.sign('PALACE OF FINE ARTS', 9, 1.1, 0, 1.6, -27, Math.PI, '#7a4a2a');
    }
    // City Hall by Van Ness Ave: its gold and blue dome is 94 m (307 ft), higher than the Capitol's
    function cityHall(city, h) {
        const K = block(city, h, 5, 0);
        K.box(52, 9, 36, STONE, 0, -4, 0); K.box(50, 21, 33, 0xddd9cf, 0, 10.5, 0); K.solid(52, 24, 36, 0, 0); K.box(51.5, 1.3, 34.5, WHITE, 0, 21.4, 0);
        for (let x = -22; x <= 22; x += 4) [-1, 1].forEach(s => { K.box(2, 12, 0.4, GLASS, x, 9, s * 16.6, 0, true); K.tube(0.55, 0.6, 13, WHITE, x + 2, 9, s * 17.2, 8); });
        [-1, 1].forEach(s => { K.box(22, 1.4, 3, WHITE, 0, 16.4, s * 18); for (let k = -3; k <= 3; k++) K.tube(0.8, 0.9, 15, WHITE, k * 3, 8, s * 18.6, 12); });
        K.box(24, 7, 24, 0xddd9cf, 0, 25, 0); K.tube(10, 10.6, 19, 0xddd9cf, 0, 38, 0, 24);
        for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; K.tube(0.55, 0.55, 15, WHITE, Math.cos(a) * 11.4, 38, Math.sin(a) * 11.4, 8); }
        K.tube(12.4, 12.4, 1.4, WHITE, 0, 47, 0, 24); K.tube(9.8, 10, 6, 0xddd9cf, 0, 50, 0, 24);
        const dome = K.put(new THREE.SphereGeometry(10.2, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0x4e6a78, 0, 53, 0); dome.scale.y = 1.9;
        for (let k = 0; k < 12; k++) { const rib = K.put(new THREE.TorusGeometry(10.25, 0.3, 5, 14, Math.PI / 2), GOLD, 0, 53, 0, k / 12 * Math.PI * 2, true); rib.scale.y = 1.9; }
        K.tube(2.6, 3, 9, GOLD, 0, 76, 0, 12, true); K.put(new THREE.ConeGeometry(2.6, 12, 12), GOLD, 0, 86.5, 0, 0, true);
        K.sign('CITY HALL', 12, 1.6, 0, 19, -19.6, Math.PI, '#22384a');
    }
    // Union Square: the plaza with the Dewey Monument, palms and a cable car at its turntable
    function unionSquare(city, h) {
        const K = block(city, h, 6, 2);
        K.box(48, 4, 48, 0xcdc6b8, 0, -1.6, 0); [[-17, -17], [17, -17], [-17, 17], [17, 17]].forEach(([x, z]) => { K.box(11, 1, 11, GREEN, x, 0.7, z); [-3.5, 3.5].forEach(q => palm(K, x + q, z, 11)); });
        K.box(6, 4, 6, STONE, 0, 2, 0); K.solid(6, 20, 6, 0, 0); K.tube(1.1, 1.3, 20, WHITE, 0, 14, 0, 16); K.box(3, 1, 3, WHITE, 0, 24.4, 0);
        K.tube(0.25, 0.7, 3, 0x4f7a66, 0, 26.4, 0, 8); K.put(new THREE.SphereGeometry(0.4, 8, 6), 0x4f7a66, 0, 28.2, 0); K.box(0.25, 2, 0.25, 0x4f7a66, 0.7, 28, 0).rotation.z = -0.5;
        // the cable car
        const cx = -17, cz = 0; K.tube(5.6, 5.6, 0.3, 0x6b4a32, cx, 0.55, cz, 28);
        K.box(2.4, 0.5, 8.4, 0x3a2a1c, cx, 1.2, cz); K.box(2.3, 1.1, 8, 0x8f1d1d, cx, 2, cz); K.box(2.1, 1.1, 4, 0xe9dcb6, cx, 3, cz + 1.6);
        for (let z = -3.6; z <= 3.7; z += 1.8) [-1, 1].forEach(s => K.box(0.14, 1.9, 0.14, 0xe9dcb6, cx + s * 1.05, 3.1, cz + z));
        K.box(2.6, 0.3, 8.8, 0xe9dcb6, cx, 4.1, cz); K.box(1.5, 0.5, 7.4, 0x8f1d1d, cx, 4.5, cz); K.solid(2.6, 5, 8.6, cx, cz);
        K.sign('POWELL & HYDE STS', 6, 0.6, cx + 1.4, 4.5, cz, Math.PI / 2, '#8f1d1d', '#ffe9b0'); K.sign('UNION SQUARE', 9, 1.2, 0, 2.6, -24.2, Math.PI, '#22384a');
    }
    // the Dragon Gate over Grant Ave at Bush St, the way into Chinatown
    function dragonGate(city, h) {
        const K = spot(city, h, X(7), Z(4) + 15), RED = 0xa3231c, TILE = 0x1f7a5a;
        [-10.6, 10.6].forEach(x => { K.box(1.5, 10, 1.9, STONE, x, 2.5, 0); K.post(x, 0, 1.1, 7); });
        K.box(23, 1.5, 1.6, RED, 0, 8, 0);
        const roof = (w, x, y) => { [-1, 1].forEach(s => { const r = K.box(w, 0.35, 3, TILE, x, y, s * 1.3); r.rotation.x = s * 0.5; }); K.box(w + 0.6, 0.5, 0.5, GOLD, x, y + 0.9, 0); [-1, 1].forEach(s => { const t = K.box(1.8, 0.3, 0.6, GOLD, x + s * (w / 2 + 0.5), y + 1.2, 0); t.rotation.z = s * 0.6; }); };
        roof(22.4, 0, 10); roof(11, 0, 11.8);
        [0, Math.PI].forEach(ry => K.sign('CHINATOWN · 天下為公', 13, 1.3, 0, 8, ry ? -0.85 : 0.85, ry, '#7c1712', '#ffd76a'));
    }
    // Fisherman's Wharf and Pier 39, on the shore north of Jefferson St, with the sea lions
    function wharf(city, h) {
        const K = spot(city, h, X(7), D / 2 + 27);
        K.box(0.7, 9, 0.7, DARK, 0, 4.5, 0); K.post(0, 0, 0.6, 9);
        K.put(new THREE.TorusGeometry(3, 0.45, 8, 28), 0xc2571a, 0, 11, 0); for (let k = 0; k < 4; k++) { const s = K.box(8, 0.35, 0.35, 0xc2571a, 0, 11, 0); s.rotation.z = k * Math.PI / 4; }
        [0, Math.PI].forEach(ry => K.sign("FISHERMAN'S WHARF", 9, 1.5, 0, 11, ry ? -0.6 : 0.6, ry, '#0d4f8c'));
        const P = spot(city, h, X(8) + 37, D / 2 + 74, city.base - 1.2);
        P.box(40, 0.8, 54, 0x8a6a48, 0, 0, 0); for (let x = -18; x <= 18; x += 9) for (let z = -24; z <= 26; z += 10) P.tube(0.5, 0.5, 9, 0x5a4430, x, -4.7, z, 7);
        [[-12, 0x6f8fa6], [12, 0xa65a42]].forEach(([x, c]) => { [-14, 4].forEach(z => { P.box(11, 6, 15, c, x, 3.4, z); P.box(12, 0.5, 16, DARK, x, 6.6, z); P.box(0.3, 3, 11, GLASS, x - Math.sign(x) * 5.6, 2.8, z, 0, true); }); P.solid(11, 7, 33, x, -5); });
        P.sign('PIER 39', 12, 2.4, 0, 7.4, -25, Math.PI, '#12407a', '#ffd76a'); [-6, 6].forEach(x => P.box(0.4, 7, 0.4, DARK, x, 3.5, -24.9));
        for (let k = 0; k < 6; k++) { P.box(6, 0.4, 4, 0xa08058, -16 + k * 6.6, -1, 32); const s = P.put(new THREE.SphereGeometry(0.8, 8, 6), 0x5b4232, -16 + k * 6.6, -0.3, 32); s.scale.set(1, 0.7, 2); P.put(new THREE.SphereGeometry(0.42, 8, 6), 0x5b4232, -16 + k * 6.6, 0.5, 33.2); }
    }
    // Alcatraz out in the bay: the rock, the long cell house, the lighthouse and the water tower
    function alcatraz(city, h) {
        const K = spot(city, h, 245, D / 2 + 340, city.base - 2.5);
        const rock = K.put(new THREE.SphereGeometry(1, 20, 10), 0x7d7360, 0, 0, 0); rock.scale.set(62, 13, 34); const top = K.put(new THREE.SphereGeometry(1, 18, 8), 0x55713f, 0, 3, 0); top.scale.set(50, 11.4, 26);
        K.box(54, 9, 17, 0xd6cdb8, -2, 17, 0); for (let x = -26; x <= 22; x += 4) [-1, 1].forEach(s => K.box(1.4, 5, 0.3, DARK, x, 17, s * 8.6)); K.box(55, 0.6, 18, 0x8d8a80, -2, 21.8, 0);
        K.tube(1.5, 2.2, 22, WHITE, 32, 24, 0, 12); K.tube(1.9, 1.9, 2.4, GLASS, 32, 36, 0, 12, true); K.put(new THREE.ConeGeometry(2, 1.6, 12), DARK, 32, 38, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => K.box(0.4, 16, 0.4, 0x8a8f94, -38 + a * 2.4, 16, b * 2.4)); K.tube(4, 4, 6, 0xc7c1b3, -38, 26, 0, 16);
        K.sign('ALCATRAZ', 22, 3.2, -2, 15, -9, Math.PI, '#d6cdb8', '#3a2a22');
    }
    // Sutro Tower on its hill west of the city, 298 m, red and white
    function sutro(city, h) {
        const K = spot(city, h, -W / 2 - 66, (Z(2) + Z(3)) / 2), RED = 0xc23a22, H = 298;
        const r = (y) => (y < 120 ? 20 - 12 * y / 120 : y < 190 ? 8 + 4 * (y - 120) / 70 : 12);
        for (let k = 0; k < 3; k++) {
            const a = k / 3 * Math.PI * 2 + 0.3, c = Math.cos(a), s = Math.sin(a);
            for (let y = 0; y < 230; y += 23) {
                const A = new THREE.Vector3(c * r(y), y - 2, s * r(y)), B = new THREE.Vector3(c * r(y + 23), y + 23, s * r(y + 23)), leg = K.tube(1.5, 1.7, A.distanceTo(B), (y / 23) % 2 ? WHITE : RED, 0, 0, 0, 8);
                leg.position.copy(A).add(B).multiplyScalar(0.5); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
            }
            K.tube(0.5, 1.1, H - 230, k % 2 ? WHITE : RED, c * 12, 230 + (H - 230) / 2, s * 12, 8); K.post(c * 20, s * 20, 2, 20);
        }
        [60, 120, 190, 228].forEach(y => { const ring = K.put(new THREE.TorusGeometry(r(y), 0.9, 6, 3), y % 120 ? RED : WHITE, 0, y, 0); ring.rotation.set(Math.PI / 2, 0, 0.3); });
    }
    F.landmarks = [pyramid, salesforce, california555, coit, ferry, lombard, ladies, palace, cityHall, unionSquare, dragonGate, wharf, alcatraz, sutro];
    return F;
})();
