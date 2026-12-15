// tokyo-driver1 v2 — the inside of a house in ROBBERY mode, played the way the owner's own game
// Night Heist plays (he asked for that, Dec 2026: "with the gun and the police officer looking").
// You see through your own eyes with a pistol in your hand. Police officers walk round the rooms
// with flashlights: stand in a beam and the officer takes a moment to be sure, then he comes
// after you and shoots. You have six hearts. Things that glow are robbed by standing next to
// them. There are two floors, with the stairs in a back corner.
//
// The house is a map of 30 x 20 squares of one metre, as in Night Heist:
//   # wall   . floor   E the front door   U stairs up   V stairs down
//   K counter  T table  C couch  t TV  b bookshelf  B bed  P plant  d desk  W wardrobe  A bathtub
//   1 cash jar   2 laptop   3 jewelry   4 safe      (the things to rob)
// That is far bigger than the house it belongs to, so it is built 30 m under it (as the rooms of
// a house you own are). robbery.js opens it with Heist.house(plan, opts) and runs Heist.update.
//
// Intense bullets (tech.js: made in your lab from intense blood bought at the Tech Museum) go
// into the gun with L, or a tap on their box on the HUD. They are fat and red, one hit puts an
// officer down, and each shot uses one up; with none left the gun is back on plain bullets.
window.Heist = (function () {
    const H = { room: null };
    const COLS = 30, ROWS = 20, WALL_H = 2.6, STOREY = 6, BELOW = 30;
    const GROUND = [
        '##############################',
        '#KK1KK...#..........#....#UU##',
        '#........#..........#....#UU##',
        '#........#...TTT....#........#',
        '#............TTT.............#',
        '#.....TT.#..........#........#',
        '#.....TT.#..........#.bbbb...#',
        '#........#..........#........#',
        '####..########..##########.###',
        '#............................#',
        '#............................#',
        '######.#######..#######.######',
        '#........#P.........#........#',
        '#.CCC....#..........#........#',
        '#........#..........#........#',
        '#.....P..#..........#..d2d...#',
        '#.tt.....#..........#........#',
        '#........#..........#........#',
        '#........#..........#........#',
        '##############EE##############'
    ];
    const UPSTAIRS = [
        '##############################',
        '#BBB.....#AAA.....KK#....#VV##',
        '#BBB.....#..........#....#VV##',
        '#........#..........#........#',
        '#.....3..#..........#........#',
        '#........#..........#........#',
        '#WW......#..........#.bb.....#',
        '#........#..........#........#',
        '###.##########..########..####',
        '#............................#',
        '#............................#',
        '#####.##########.#######.#####',
        '#........#.........#.........#',
        '#..BB....#.........#.........#',
        '#..BB....#...ddd...#......4..#',
        '#........#.........#.........#',
        '#......P.#.........#.bbb.....#',
        '#........#.........#.........#',
        '#........#.........#.........#',
        '##############################'
    ];
    // where each floor's officers start, and the squares each one walks between
    const BEATS = [
        [[22, 9, [[3, 9], [15, 9], [15, 5], [11, 2], [18, 6], [15, 9], [26, 10]]]],
        [[5, 9, [[2, 10], [27, 9], [14, 10]]], [24, 16, [[22, 13], [27, 17], [22, 17], [27, 12]]]]
    ];
    const SOLID = '#KTCtbBPdWA1234', OPAQUE = '#bW';                         // what stops your feet; what stops eyes and bullets
    const LOOT = {
        1: { name: 'CASH JAR', icon: '💰', part: 0.15, y: 1.08 },
        2: { name: 'LAPTOP', icon: '💻', part: 0.2, y: 0.95 },
        3: { name: 'JEWELRY', icon: '💎', part: 0.25, y: 1.1 },
        4: { name: 'SAFE', icon: '🔒', part: 0.4, y: 0.8 }
    };
    // speeds in metres a second and times in seconds, as in Night Heist (32 of its pixels are a metre)
    const MAX_HP = 6, COP_HP = 4, PATROL = 1.0, CHASE = 1.7, NOTICE = 1.1, VIEW = 6.7, CONE = 1.75;
    const COP_RANGE = 9.4, FIRST_SHOT = 1.0, RELOAD = 1.6, COP_BULLET = 7.2, BULLET = 17.5, COOLDOWN = 0.28;
    const ROB_TIME = 1.4, ROB_RANGE = 1.45, SHOT_NOISE = 11.25, PH = 0.28, ZH = 0.31;

    let scene, camera;
    let root, floors, cur, me, loots, bullets, sparks, opts, heading, flip, time, over, gun, lights;
    const tmp = new THREE.Vector3();

    H.init = function (sc, cam) { scene = sc; camera = cam; };

    // ---------- the map ----------
    const tile = (g, c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS) ? '#' : g[r][c];
    const opaque = (g, x, z) => OPAQUE.includes(tile(g, Math.floor(x), Math.floor(z)));
    function boxHits(g, x, z, half) {
        const c0 = Math.floor(x - half), c1 = Math.floor(x + half - 0.001), r0 = Math.floor(z - half), r1 = Math.floor(z + half - 0.001);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (SOLID.includes(tile(g, c, r))) return true;
        return false;
    }
    // a step, one direction at a time, so you slide along a wall and never go through it
    function moveBody(g, b, dx, dz, half) {
        if (dx && !boxHits(g, b.x + dx, b.z, half)) b.x += dx;
        if (dz && !boxHits(g, b.x, b.z + dz, half)) b.z += dz;
    }
    function sight(g, x0, z0, x1, z1) {
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.19);
        for (let i = 1; i < n; i++) { const t = i / n; if (opaque(g, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false; }
        return true;
    }
    // how many squares it is from every square to one square, going round the walls and the
    // furniture: an officer walks to whichever neighbour is nearer
    function distField(g, tc, tr) {
        const d = new Int16Array(COLS * ROWS).fill(-1), q = [tc, tr];
        d[tr * COLS + tc] = 0;
        for (let i = 0; i < q.length; i += 2) {
            const c = q[i], r = q[i + 1], v = d[r * COLS + c];
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => {
                const nc = c + dc, nr = r + dr;
                if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || d[nr * COLS + nc] >= 0) return;
                const t = g[nr][nc];
                if (SOLID.includes(t) || t === 'U' || t === 'V' || t === 'E') return;
                d[nr * COLS + nc] = v + 1; q.push(nc, nr);
            });
        }
        return d;
    }
    function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

    // ---------- painting it ----------
    // Everything that stands still is boxes in one mesh per floor. The house is unlit (like the
    // shops and hotels in places.js), so each face is painted a little darker by the way it faces.
    const SIDES = [0.8, 0.66, 1, 0.5, 0.9, 0.58];                           // +x -x +y -y +z -z
    const DIM = 0.72;                                                       // the lights are off in the house
    let paint = null, glowTex = null;
    function paintMat() {
        if (!paint) paint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false });
        return paint;
    }
    function box(B, x0, y0, z0, x1, y1, z1, hex, bright) {
        const c = new THREE.Color(hex).convertSRGBToLinear();
        const face = (k, a, b, d, e) => {
            const s = bright ? 1 : SIDES[k] * DIM;
            [a, b, d, a, d, e].forEach(p => { B.pos.push(p[0], p[1], p[2]); B.col.push(c.r * s, c.g * s, c.b * s); });
        };
        face(0, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
        face(1, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]);
        face(2, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]);
        face(3, [x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]);
        face(4, [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]);
        face(5, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]);
    }
    function meshOf(B, mat) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
        return new THREE.Mesh(geo, mat || paintMat());
    }
    // a soft round glow, for the things to rob, the gun flashes and the sparks
    function glow() {
        if (glowTex) return glowTex;
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
        glowTex = new THREE.CanvasTexture(c);
        return glowTex;
    }
    const glowSprite = (hex, size) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: hex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
        s.scale.setScalar(size); return s;
    };
    const plain = hex => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).convertSRGBToLinear(), toneMapped: false, fog: false });

    const BOOKS = ['#a8483c', '#3c6aa8', '#4f9a52', '#c9a24c', '#7a4a9a'];
    function furniture(B, g, c, r, t, x, z) {
        const b = (x0, y0, z0, x1, y1, z1, hex, bright) => box(B, x + x0, y0, z + z0, x + x1, y1, z + z1, hex, bright);
        if (t === 'K' || t === '1') { b(0, 0, 0, 1, 0.86, 1, '#5b6b7a'); b(0, 0.86, 0, 1, 0.92, 1, '#d9dde3'); }
        else if (t === 'T') { b(0.4, 0, 0.4, 0.6, 0.7, 0.6, '#4a3524'); b(0, 0.7, 0, 1, 0.78, 1, '#9a6e44'); }
        else if (t === 'C') { b(0, 0, 0.05, 1, 0.42, 0.95, '#8a3446'); b(0, 0.42, 0.05, 1, 0.88, 0.3, '#a04058'); }
        else if (t === 't') { b(0, 0, 0.25, 1, 0.5, 0.75, '#3a2c20'); b(0.02, 0.55, 0.44, 0.98, 1.2, 0.52, '#101216'); b(0.06, 0.6, 0.38, 0.94, 1.15, 0.44, '#3a6a9a', true); }
        else if (t === 'b') {
            b(0, 0, 0.1, 1, 2.05, 0.9, '#5a3d28');
            for (let k = 0; k < 4; k++) b(0.05, 0.16 + k * 0.48, 0.05, 0.95, 0.5 + k * 0.48, 0.95, BOOKS[(c + k * 2) % BOOKS.length]);
        }
        else if (t === 'B') {
            b(0, 0, 0, 1, 0.38, 1, '#6a4a32'); b(0, 0.38, 0, 1, 0.52, 1, '#e9e6ee');
            if (tile(g, c, r - 1) !== 'B') b(0.12, 0.52, 0.1, 0.88, 0.62, 0.5, '#ffffff'); else b(0, 0.52, 0, 1, 0.57, 1, '#4a5fa8');
        }
        else if (t === 'P') { b(0.32, 0, 0.32, 0.68, 0.4, 0.68, '#a0603c'); b(0.18, 0.4, 0.18, 0.82, 1.1, 0.82, '#2f7a45'); b(0.32, 1.1, 0.32, 0.68, 1.4, 0.68, '#3a9154'); }
        else if (t === 'd' || t === '2') { b(0, 0.68, 0.05, 1, 0.76, 0.95, '#7b5636'); b(0.05, 0, 0.75, 0.95, 0.68, 0.85, '#523723'); }
        else if (t === 'W') { b(0, 0, 0.05, 1, 2.2, 0.95, '#5c4030'); b(0.47, 0.2, 0.02, 0.53, 2.0, 0.98, '#3b281d'); }
        else if (t === 'A') { b(0, 0, 0, 1, 0.55, 1, '#e8edf2'); b(0.08, 0.3, 0.08, 0.92, 0.56, 0.92, '#8fc7e8'); }
        else if (t === '3') { b(0.1, 0, 0.1, 0.9, 0.9, 0.9, '#6b4a30'); b(0.05, 0.9, 0.05, 0.95, 0.94, 0.95, '#8a6442'); }
        else if (t === '4') { b(0.08, 0, 0.08, 0.92, 0.9, 0.92, '#59606e'); b(0.3, 0.38, 0.92, 0.7, 0.62, 0.94, '#d5dae4'); b(0.3, 0.38, 0.06, 0.7, 0.62, 0.08, '#d5dae4'); }
        else if (t === 'U') {
            // steps going up toward the back wall, each with a bright edge so the stairs are easy to find
            const k = tile(g, c, r - 1) === 'U' ? 0 : 1;
            b(0, 0, 0.5, 1, 0.3 + k * 0.6, 1, '#8a6a48'); b(0, 0.3 + k * 0.6, 0.94, 1, 0.33 + k * 0.6, 1, '#e3bf63', true);
            b(0, 0, 0, 1, 0.6 + k * 0.6, 0.5, '#8a6a48'); b(0, 0.6 + k * 0.6, 0.44, 1, 0.63 + k * 0.6, 0.5, '#e3bf63', true);
        }
        else if (t === 'V') {
            // the stair well, seen from the top: dark, with a bright edge round it
            b(0, 0, 0, 1, 0.012, 1, '#0d0b12', true);
            if (tile(g, c, r + 1) !== 'V') b(0, 0.012, 0.9, 1, 0.03, 1, '#e3bf63', true);
        }
        else if (t === 'E') { b(0, 0, 0, 1, 0.012, 1, '#3f8a4c'); b(0, 0, 0.9, 1, 2.15, 1, '#5a3a2a'); b(0, 2.2, 0.84, 1, 2.45, 0.9, '#8dffa0', true); }
    }
    // one floor: walls, floorboards, a carpet down the corridor, the furniture, moonlit windows
    function buildFloor(grid, upstairs) {
        const B = { pos: [], col: [] }, X = c => c - COLS / 2, Z = r => r - ROWS / 2;
        const wall = upstairs ? '#9a8fa8' : '#a39a8c';
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            const t = grid[r][c], x = X(c), z = Z(r);
            if (t === '#') { box(B, x, 0, z, x + 1, WALL_H, z + 1, wall); continue; }
            const hall = r === 9 || r === 10;
            const boards = ((c >> 1) + r) % 2 ? '#8a6444' : '#7c5a3c', carpet = (c + r) % 2 ? '#6a4a7c' : '#5e4270';
            box(B, x, -0.1, z, x + 1, 0, z + 1, hall ? carpet : upstairs ? ((c + r) % 2 ? '#75648a' : '#6c5c80') : boards);
            furniture(B, grid, c, r, t, x, z);
        }
        box(B, -COLS / 2, WALL_H, -ROWS / 2, COLS / 2, WALL_H + 0.1, ROWS / 2, '#4a4654');          // the ceiling
        // windows in the outside walls, with the night outside (painted on the inner face)
        const pane = '#7fa6e8';
        for (let c = 2; c < COLS - 2; c += 4) {
            if (grid[1][c] === '.') box(B, X(c) + 0.1, 1.0, Z(1) - 0.02, X(c) + 0.9, 1.9, Z(1), pane, true);
            if (grid[ROWS - 2][c] === '.' && grid[ROWS - 1][c] === '#') box(B, X(c) + 0.1, 1.0, Z(ROWS - 1), X(c) + 0.9, 1.9, Z(ROWS - 1) + 0.02, pane, true);
        }
        for (let r = 2; r < ROWS - 2; r += 4) {
            if (grid[r][1] === '.') box(B, X(1) - 0.02, 1.0, Z(r) + 0.1, X(1), 1.9, Z(r) + 0.9, pane, true);
            if (grid[r][COLS - 2] === '.') box(B, X(COLS - 1), 1.0, Z(r) + 0.1, X(COLS - 1) + 0.02, 1.9, Z(r) + 0.9, pane, true);
        }
        return meshOf(B);
    }
    // the thing itself, standing on its piece of furniture (it goes when it is stolen)
    function lootModel(id) {
        const B = { pos: [], col: [] }, b = (x0, y0, z0, x1, y1, z1, hex) => box(B, x0, y0, z0, x1, y1, z1, hex, true);
        if (id === 1) { b(-0.12, 0.92, -0.12, 0.12, 1.22, 0.12, '#bfe3ea'); b(-0.125, 0.96, -0.125, 0.125, 1.12, 0.125, '#3f9b57'); b(-0.13, 1.22, -0.13, 0.13, 1.28, 0.13, '#c0392b'); }
        else if (id === 2) { b(-0.2, 0.76, -0.14, 0.2, 0.79, 0.14, '#9aa1b0'); b(-0.2, 0.79, 0.12, 0.2, 1.06, 0.15, '#2b2f3a'); b(-0.18, 0.81, 0.105, 0.18, 1.04, 0.12, '#5ec8ff'); }
        else if (id === 3) { b(-0.16, 0.94, -0.11, 0.16, 1.06, 0.11, '#6d3691'); b(-0.165, 1.02, -0.115, 0.165, 1.04, 0.115, '#e3bf63'); b(-0.06, 1.12, -0.06, 0.06, 1.24, 0.06, '#7df9ff'); }
        else { b(-0.22, 0.9, -0.14, 0.22, 0.98, 0.14, '#ffd84a'); b(-0.12, 0.98, -0.1, 0.12, 1.06, 0.1, '#ffe27a'); }   // gold bars on the safe
        return meshOf(B);
    }

    // ---------- the officers ----------
    function officer(F, spec) {
        const c = flip ? COLS - 1 - spec[0] : spec[0], beat = spec[2].map(p => [flip ? COLS - 1 - p[0] : p[0], p[1]]);
        const g = Peds.person({ shirt: 0x1d3f8f, pants: 0x14172a, hair: 0x111111, style: 'cap', cap: 0x14172a });
        g.rotation.order = 'YXZ';
        const u = g.userData;
        // the flashlight he holds out in front, and the pistol that comes up once he has seen you
        const torch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), plain('#0c0c10')); torch.position.set(0, -0.36, 0.02); u.elbows[0].add(torch);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.07), plain('#fff3b0')); lens.position.y = -0.12; torch.add(lens);
        const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.07), plain('#0c0c10')); pistol.position.set(0, -0.4, 0.03); pistol.visible = false; u.elbows[1].add(pistol);
        const bang = glowSprite(0xffc060, 0.5); bang.position.y = -0.18; bang.visible = false; pistol.add(bang);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.1), plain('#ff2a20')); lamp.position.y = 1.78; lamp.visible = false; g.add(lamp);
        // the ! or ? over his head, and how hurt he is
        const cv = document.createElement('canvas'); cv.width = 96; cv.height = 64;
        const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
        mark.scale.set(0.9, 0.6, 1); mark.position.y = 2.2; mark.visible = false; g.add(mark);
        // the beam on the floor: a fan of triangles from his feet, cut short where a wall stops it
        const N = 20, geo = new THREE.BufferGeometry(), idx = [];
        geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N + 2) * 3), 3));
        for (let i = 1; i <= N; i++) idx.push(0, i, i + 1);
        geo.setIndex(idx);
        const cone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
        cone.frustumCulled = false; cone.renderOrder = 2;
        F.group.add(g, cone);
        return {
            x: c + 0.5, z: spec[1] + 0.5, hp: COP_HP, ang: Math.PI, lookBase: Math.PI, state: 'patrol', beat, pi: 0, wait: 0, lost: 0,
            field: null, fieldT: 0, fieldKey: '', alertT: 0, confusedT: 0, down: false, phase: Math.random() * 6, moving: false,
            sus: 0, aim: 0, flash: 0, g, pistol, bang, lamp, mark, cv, markKey: '', cone
        };
    }
    function alertCop(z) {
        if (z.down) return;
        z.lost = 0;
        if (z.state === 'chase') return;
        z.state = 'chase'; z.alertT = 1; z.confusedT = 0; z.fieldT = 0; z.sus = 1; z.aim = FIRST_SHOT;
    }
    // can he see you? Up close always; in his beam otherwise; once he is after you, from further off
    function copSees(g, z, dx, dz, dist) {
        if (me.ghost > 0) return false;                                       // (ghost drops, from the lab's microscope)
        if (dist < 1.56) return sight(g, z.x, z.z, me.x, me.z);
        if (z.state === 'chase') return dist < 10 && sight(g, z.x, z.z, me.x, me.z);
        if (dist > VIEW || Math.abs(angDiff(Math.atan2(dz, dx), z.ang)) > CONE / 2) return false;
        return sight(g, z.x, z.z, me.x, me.z);
    }
    // a clear shot needs a little room either side, so he steps right round a corner before he fires
    function clearShot(g, x0, z0, x1, z1) {
        const d = Math.hypot(x1 - x0, z1 - z0) || 1, ox = -(z1 - z0) / d * 0.19, oz = (x1 - x0) / d * 0.19;
        return sight(g, x0, z0, x1, z1) && sight(g, x0 + ox, z0 + oz, x1 + ox, z1 + oz) && sight(g, x0 - ox, z0 - oz, x1 - ox, z1 - oz);
    }
    // `strong`: an intense bullet (tech.js), fat and red, that puts an officer down with one hit
    function fire(fi, x, z, ux, uz, cop, strong) {
        const speed = cop ? COP_BULLET : BULLET, fat = cop ? 0.1 : strong ? 0.09 : 0.05;
        const m = new THREE.Mesh(new THREE.BoxGeometry(fat, fat, cop ? 0.3 : strong ? 0.6 : 0.4), plain(cop ? '#ff6a3c' : strong ? '#ff2a48' : '#ffe27a'));
        m.rotation.y = Math.atan2(ux, uz);
        floors[fi].group.add(m);
        bullets.push({ fi, x, z, vx: ux * speed, vz: uz * speed, life: cop ? 3 : 1.2, cop, strong, m });
    }
    function spark(fi, x, y, z, hex, size) {
        const s = glowSprite(hex, size); s.position.set(x - COLS / 2, y, z - ROWS / 2);
        floors[fi].group.add(s); sparks.push({ s, t: 0.16 });
    }
    function updateCop(fi, z, dt) {
        if (z.down) return;
        if (z.stun > 0) { z.stun -= dt; z.moving = false; return; }           // (frozen by a stun zap)
        const g = floors[fi].grid;
        z.phase += dt; z.moving = false;
        z.alertT = Math.max(0, z.alertT - dt); z.confusedT = Math.max(0, z.confusedT - dt); z.flash = Math.max(0, z.flash - dt);
        // he only knows about you while you are on his floor
        const here = fi === cur && !over;
        const dx = me.x - z.x, dz = me.z - z.z, dist = here ? Math.hypot(dx, dz) : 1e9;
        const sees = here && copSees(g, z, dx, dz, dist), toMe = Math.atan2(dz, dx);
        if (z.state === 'patrol') {
            if (sees) {
                // he stops and peers at you: it takes a moment (less if you are close) before he is sure
                z.sus += dt / (NOTICE * (0.45 + 0.55 * Math.min(1, dist / VIEW)));
                z.ang += angDiff(toMe, z.ang) * Math.min(1, dt * 3); z.lookBase = z.ang;
                if (z.sus >= 1) alertCop(z);
                return;
            }
            z.sus = Math.max(0, z.sus - dt * 0.6);
        } else if (sees) z.lost = 0;
        else {
            z.lost += dt;
            if (z.lost > 4) { z.state = 'patrol'; z.sus = 0; z.wait = 2; z.lookBase = z.ang; z.confusedT = 2; }
        }
        // officers do not grab you: they just stand in your way
        if (here && dist < 0.625) { const l = dist || 1, push = 0.625 - dist; moveBody(g, me, dx / l * push, dz / l * push, PH); }
        // once he is after you and has a clear view he stands still, aims and fires
        if (z.state === 'chase' && here) {
            if (dist < COP_RANGE && clearShot(g, z.x, z.z, me.x, me.z)) {
                z.ang += angDiff(toMe, z.ang) * Math.min(1, dt * 6);
                z.aim -= dt;
                if (z.aim <= 0 && Math.abs(angDiff(toMe, z.ang)) < 0.2) {
                    z.aim = RELOAD; z.flash = 0.09;
                    const l = dist || 1; fire(fi, z.x + dx / l * 0.5, z.z + dz / l * 0.5, dx / l, dz / l, true);
                }
                return;
            }
            z.aim = Math.max(z.aim, 0.6);                                     // he has to line up again after you break his view
        }
        // where he is going: after you, or to the next square of his beat
        let tc, tr, speed;
        if (z.state === 'chase') {
            if (!here) return;
            tc = Math.floor(me.x); tr = Math.floor(me.z); speed = CHASE;
        } else {
            if (z.wait > 0) { z.wait -= dt; z.ang = z.lookBase + Math.sin(z.phase * 1.7) * 0.9; return; }   // a look round at each stop
            tc = z.beat[z.pi][0]; tr = z.beat[z.pi][1]; speed = PATROL;
        }
        z.fieldT -= dt;
        const key = tc + ',' + tr;
        if (!z.field || z.fieldT <= 0 || z.fieldKey !== key) { z.field = distField(g, tc, tr); z.fieldT = 0.3; z.fieldKey = key; }
        const zc = Math.floor(z.x), zr = Math.floor(z.z), at = z.field[zr * COLS + zc];
        let gx = z.x, gz = z.z;
        if (z.state === 'chase' && at <= 1) { gx = me.x; gz = me.z; }
        else if (at === 0) { gx = tc + 0.5; gz = tr + 0.5; }
        else if (at > 0) {
            let bd = at, bc = zc, br = zr;
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => {
                const nc = zc + dc, nr = zr + dr;
                if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) return;
                const v = z.field[nr * COLS + nc];
                if (v >= 0 && v < bd) { bd = v; bc = nc; br = nr; }
            });
            gx = bc + 0.5; gz = br + 0.5;
        }
        const mx = gx - z.x, mz = gz - z.z, ml = Math.hypot(mx, mz);
        if (z.state === 'patrol' && at === 0 && ml < 0.16) { z.pi = (z.pi + 1) % z.beat.length; z.wait = 1.4; z.lookBase = z.ang; return; }
        if (ml > 0.016) {
            const step = Math.min(ml, speed * dt);
            moveBody(g, z, mx / ml * step, mz / ml * step, ZH);
            z.ang += angDiff(Math.atan2(mz, mx), z.ang) * Math.min(1, dt * 7);
            z.moving = true;
        }
    }
    function separateCops(F) {
        const zs = F.cops.filter(z => !z.down);
        for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
            const a = zs[i], b = zs[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
            if (d < 0.69) { const p = (0.69 - d) / 2; moveBody(F.grid, a, -dx / d * p, -dz / d * p, ZH); moveBody(F.grid, b, dx / d * p, dz / d * p, ZH); }
        }
    }
    // the ! (he has seen you), the ? (he thinks he saw something) and a bar once he has been hit
    function drawMark(z) {
        const what = z.alertT > 0 ? '!' : (z.confusedT > 0 || (z.state === 'patrol' && z.sus > 0.05)) ? '?' : '';
        const key = what + z.hp;
        z.mark.visible = !!what || z.hp < COP_HP;
        if (key === z.markKey) return;
        z.markKey = key;
        const g = z.cv.getContext('2d'); g.clearRect(0, 0, 96, 64);
        if (what) {
            g.font = '900 46px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.lineWidth = 7; g.strokeStyle = '#000'; g.strokeText(what, 48, 24);
            g.fillStyle = what === '!' ? '#ff4a40' : '#ffe27a'; g.fillText(what, 48, 24);
        }
        if (z.hp < COP_HP) { g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(14, 50, 68, 10); g.fillStyle = '#7ddc5a'; g.fillRect(16, 52, 64 * z.hp / COP_HP, 6); }
        z.mark.material.map.needsUpdate = true;
    }
    // put an officer where the game says he is, with his arms and his beam
    function showCop(F, z, dt) {
        const g = z.g, u = g.userData;
        g.position.set(z.x - COLS / 2, 0, z.z - ROWS / 2);
        if (z.down) return;
        z.cone.visible = !(z.stun > 0);                                       // (a frozen officer's flashlight is off)
        g.rotation.y = Math.PI / 2 - z.ang;
        const chase = z.state === 'chase';
        Peds.animate(g, dt, z.moving, false);
        u.arms[0].rotation.x = -1.2; u.elbows[0].rotation.x = -0.25;           // the flashlight arm
        if (chase) { u.arms[1].rotation.x = -1.45; u.elbows[1].rotation.x = -0.08; }
        z.pistol.visible = chase; z.bang.visible = z.flash > 0;
        z.lamp.visible = chase; if (chase) z.lamp.material.color.setHex(Math.floor(time * 6) % 2 ? 0x2a6bff : 0xff2a20);
        drawMark(z);
        const range = chase ? 4.7 : VIEW, half = CONE / 2, p = z.cone.geometry.attributes.position, N = p.count - 2;
        p.setXYZ(0, z.x - COLS / 2, 0.04, z.z - ROWS / 2);
        for (let i = 0; i <= N; i++) {
            const a = z.ang - half + (i / N) * 2 * half, ca = Math.cos(a), sa = Math.sin(a);
            let d = 0;
            while (d < range) { d += 0.19; if (opaque(F.grid, z.x + ca * d, z.z + sa * d)) break; }
            p.setXYZ(i + 1, z.x + ca * d - COLS / 2, 0.04, z.z + sa * d - ROWS / 2);
        }
        p.needsUpdate = true;
        z.cone.material.color.setHex(chase ? 0xff4030 : 0xffe680);
    }
    function knockDown(F, z) {
        z.down = true; z.cone.visible = false; z.mark.visible = false; z.lamp.visible = false; z.bang.visible = false;
        z.g.rotation.x = -Math.PI / 2; z.g.position.y = 0.16;                 // flat on his back
        const u = z.g.userData; u.arms.concat(u.elbows, u.legs, u.knees).forEach(j => { j.rotation.x = 0; }); z.pistol.visible = false;
        spark(floors.indexOf(F), z.x, 1.2, z.z, 0xffe27a, 1.6);
    }

    function updateBullets(dt) {
        bullets.forEach(b => {
            const g = floors[b.fi].grid, speed = Math.hypot(b.vx, b.vz), steps = Math.ceil(speed * dt / 0.25);
            for (let i = 0; i < steps && !b.dead; i++) {
                b.x += b.vx * dt / steps; b.z += b.vz * dt / steps;
                if (b.x < 0 || b.z < 0 || b.x >= COLS || b.z >= ROWS || opaque(g, b.x, b.z)) {
                    b.dead = true; spark(b.fi, b.x - b.vx * 0.004, 1.25, b.z - b.vz * 0.004, 0xffe9a8, 0.5); break;
                }
                if (b.cop) {
                    if (b.fi === cur && !over && Math.hypot(me.x - b.x, me.z - b.z) < 0.34) {
                        b.dead = true;
                        if (me.inv <= 0 && me.shield > 0) {
                            me.shield--; me.inv = 0.4; spark(cur, me.x, 1.2, me.z, 0x9a6bff, 1.8);
                            say(me.shield ? 'The plasma shield stopped it: ' + me.shield + ' left' : 'The plasma shield stopped it, and is used up');
                        } else if (me.inv <= 0) {
                            me.hp--; me.inv = 1.0; me.hurt = 0.6;
                            me.kx = b.vx / speed * 5; me.kz = b.vz / speed * 5;
                            if (me.hp <= 0) { over = true; if (opts.onDown) opts.onDown(); }
                        }
                    }
                    continue;
                }
                for (const z of floors[b.fi].cops) {
                    if (z.down || Math.hypot(z.x - b.x, z.z - b.z) > 0.44) continue;
                    b.dead = true; spark(b.fi, b.x, 1.25, b.z, b.strong ? 0xff3048 : 0xdfe6ff, b.strong ? 1.8 : 0.7);
                    z.hp -= b.strong ? COP_HP : 1; moveBody(g, z, b.vx / speed * 0.22, b.vz / speed * 0.22, ZH);
                    alertCop(z);
                    if (z.hp <= 0) knockDown(floors[b.fi], z);
                    break;
                }
            }
            b.life -= dt;
            b.m.position.set(b.x - COLS / 2, b.cop ? 1.2 : 1.25, b.z - ROWS / 2);
        });
        bullets = bullets.filter(b => { if (b.dead || b.life <= 0) { b.m.parent.remove(b.m); b.m.geometry.dispose(); return false; } return true; });
        sparks = sparks.filter(k => { k.t -= dt; k.s.material.opacity = Math.max(0, k.t / 0.16); if (k.t <= 0) { k.s.parent.remove(k.s); return false; } return true; });
    }

    // ---------- the gun in your hand ----------
    // Boxes in the camera's own frame (x to the right, y up, -z ahead), as Night Heist's are: a
    // striped sleeve, the hand, the pistol. It is drawn last and over a wiped depth buffer, so
    // it never pokes into a wall you are standing against.
    function buildGun() {
        const g = new THREE.Group(), kick = new THREE.Group(); g.add(kick);
        const B = { pos: [], col: [] }, b = (f0, y0, s0, f1, y1, s1, hex) => box(B, s0, y0, -f1 - 0.06, s1, y1, -f0 - 0.06, hex);
        for (let i = 0; i < 5; i++) b(0.1 + i * 0.052, -0.345, 0.13, 0.152 + i * 0.052, -0.225, 0.215, i % 2 ? '#2a2b33' : '#ecebe6');
        b(0.36, -0.31, 0.14, 0.47, -0.2, 0.205, '#e2b48c');                       // hand
        b(0.4, -0.3, 0.155, 0.46, -0.185, 0.19, '#22242b');                       // grip
        b(0.4, -0.2, 0.155, 0.68, -0.185, 0.19, '#30343d');                       // frame
        b(0.4, -0.185, 0.15, 0.72, -0.135, 0.195, '#6a7080');                     // slide
        b(0.72, -0.175, 0.16, 0.735, -0.145, 0.185, '#0e0f12');                   // muzzle
        b(0.41, -0.135, 0.165, 0.43, -0.125, 0.18, '#17181d'); b(0.69, -0.135, 0.168, 0.71, -0.125, 0.177, '#17181d');   // sights
        B.col = B.col.map(v => v / DIM);                                      // (it is in your own hand, not in the dark of the room)
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false, transparent: true });
        const m = meshOf(B, mat); m.renderOrder = 5000; m.frustumCulled = false;
        m.onBeforeRender = (renderer) => renderer.clearDepth();
        kick.add(m);
        const flash = glowSprite(0xffc860, 0.22); flash.position.set(0.172, -0.16, -0.86); flash.renderOrder = 5001; flash.material.depthTest = false; flash.visible = false; kick.add(flash);
        // a red line along the top of the slide while intense bullets are loaded
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.26), new THREE.MeshBasicMaterial({ color: 0xff2a48, depthTest: false, transparent: true, toneMapped: false, fog: false }));
        line.position.set(0.172, -0.131, -0.62); line.renderOrder = 5001; line.visible = false; kick.add(line);
        kick.scale.setScalar(0.85);
        g.userData = { kick, flash, line };
        return g;
    }

    // ---------- what is on the screen ----------
    let hud = null, hudKey = {};
    function buildHud() {
        const css = document.createElement('style');
        css.textContent = `
            #heist-hud { position: fixed; inset: 0; z-index: 6; pointer-events: none; display: none; font-weight: 800; color: #f3f0ff; }
            #heist-hud.on { display: block; }
            #heist-hud .hh-hurt { position: absolute; inset: 0; opacity: 0; background: radial-gradient(circle, rgba(200,0,10,0) 35%, rgba(200,0,10,0.8) 100%); }
            #heist-hud .hh-cross { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px;
                background: linear-gradient(#fffd, #fffd) center / 2px 100% no-repeat, linear-gradient(#fffd, #fffd) center / 100% 2px no-repeat;
                -webkit-mask: radial-gradient(circle, transparent 4px, #000 4.5px); mask: radial-gradient(circle, transparent 4px, #000 4.5px); }
            #heist-hud .hh-top { position: absolute; left: 50%; bottom: 92px; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; }
            #heist-hud .hh-box { background: rgba(8,8,16,0.72); border-radius: 9px; padding: 5px 12px; white-space: nowrap; }
            #heist-hud .hh-hearts { font-size: 1.25rem; letter-spacing: 3px; }
            #heist-hud .hh-hearts i { font-style: normal; color: #e5484d; } #heist-hud .hh-hearts i.gone { color: #3a3340; }
            #heist-hud .hh-floor { font-size: 0.85rem; letter-spacing: 0.06em; }
            #heist-hud .hh-loot { font-size: 0.85rem; color: #ffe27a; } #heist-hud .hh-loot span { font-size: 1.1rem; margin-left: 5px; opacity: 0.25; } #heist-hud .hh-loot span.got { opacity: 1; }
            #heist-hud .hh-ammo { position: absolute; left: 16px; bottom: 100px; white-space: nowrap; font-size: 0.85rem; color: #ff8a98; pointer-events: auto; cursor: pointer; display: none; } #heist-hud .hh-ammo.in { background: rgba(150,10,30,0.85); color: #fff; }
            #heist-hud .hh-gear { position: absolute; left: 16px; bottom: 140px; display: flex; flex-direction: column-reverse; gap: 4px; pointer-events: auto; }
            #heist-hud .hh-gear div { font-size: 0.8rem; cursor: pointer; color: #cdb8ff; } #heist-hud .hh-gear b { color: #fff; margin-right: 5px; }
            #heist-hud .hh-fx { position: absolute; left: 50%; bottom: 190px; transform: translateX(-50%); font-size: 0.85rem; color: #d9c8ff; display: none; }
            #heist-hud .hh-notice { position: absolute; left: 50%; bottom: 138px; transform: translateX(-50%); text-align: center; font-size: 0.8rem; color: #ffe27a; display: none; }
            #heist-hud .hh-notice .bar { height: 6px; width: 220px; margin: 5px auto 1px; background: #fff3; } #heist-hud .hh-notice .bar i { display: block; height: 100%; background: #ffe27a; }
            #heist-hud .hh-ring { position: absolute; left: 50%; top: 50%; width: 80px; height: 80px; margin: -40px 0 0 -40px; display: none; transform: rotate(-90deg); }
            #heist-hud .hh-robbing { position: absolute; left: 50%; top: calc(50% + 52px); transform: translateX(-50%); color: #ffe27a; font-size: 1rem; text-shadow: 0 0 4px #000, 0 2px 2px #000; display: none; white-space: nowrap; }
            #heist-hud .hh-float { position: absolute; left: 50%; top: 36%; transform: translateX(-50%); color: #ffe27a; font-size: 1.5rem; text-shadow: 0 0 5px #000, 0 2px 2px #000; opacity: 0; white-space: nowrap; }
            #heist-hud .hh-map { position: absolute; right: 16px; bottom: 80px; width: 210px; height: 140px; border-radius: 8px; border: 5px solid rgba(8,8,16,0.75); background: #221f2c; }
            #heist-hud .hh-goal { position: absolute; left: 50%; bottom: 46px; transform: translateX(-50%); font-size: 0.95rem; border-radius: 999px; padding: 7px 18px; max-width: 92vw; text-align: center; }
            #heist-hud .hh-keys { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); font-size: 0.75rem; font-weight: 600; opacity: 0.7; white-space: nowrap; text-shadow: 0 1px 2px #000; }
            #heist-hud .hh-black { position: absolute; inset: 0; background: #000; opacity: 0; transition: opacity 0.35s; }
            body.heist #minimap, body.heist #rob-map, body.heist #hud-walk, body.heist #hint { display: none !important; }
            @media (max-width: 768px) { #heist-hud .hh-map { width: 132px; height: 88px; bottom: 170px; } #heist-hud .hh-top { gap: 5px; } #heist-hud .hh-keys { display: none; } #heist-hud .hh-box { padding: 4px 7px; } #heist-hud .hh-goal { font-size: 0.75rem; bottom: 40px; } #heist-hud .hh-ammo { left: 8px; bottom: 178px; } #heist-hud .hh-gear { left: 8px; bottom: 214px; } }
        `;
        document.head.appendChild(css);
        const d = document.createElement('div'); d.id = 'heist-hud';
        d.innerHTML = '<div class="hh-hurt"></div><div class="hh-cross"></div>' +
            '<div class="hh-top"><div class="hh-box hh-hearts"></div><div class="hh-box hh-floor"></div><div class="hh-box hh-loot"></div></div><div class="hh-box hh-ammo"></div><div class="hh-gear"></div><div class="hh-box hh-fx"></div>' +
            '<div class="hh-box hh-notice">AN OFFICER IS NOTICING YOU — HIDE!<div class="bar"><i></i></div></div>' +
            '<svg class="hh-ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="7"/><circle class="arc" cx="40" cy="40" r="34" fill="none" stroke="#ffe27a" stroke-width="7" stroke-dasharray="213.6" stroke-dashoffset="213.6"/></svg>' +
            '<div class="hh-robbing"></div><div class="hh-float"></div><canvas class="hh-map" width="360" height="240"></canvas>' +
            '<div class="hh-box hh-goal"></div><div class="hh-keys">W / S walk &nbsp; A / D turn &nbsp; SPACE shoot &nbsp; L intense bullets &nbsp; 1-7 lab gadgets &nbsp; E at the front door leaves</div><div class="hh-black"></div>';
        document.body.appendChild(d);
        const q = s => d.querySelector(s);
        hud = { el: d, hurt: q('.hh-hurt'), hearts: q('.hh-hearts'), floor: q('.hh-floor'), loot: q('.hh-loot'), notice: q('.hh-notice'), bar: q('.hh-notice .bar i'),
            ring: q('.hh-ring'), arc: q('.hh-ring .arc'), robbing: q('.hh-robbing'), float: q('.hh-float'), map: q('.hh-map'), goal: q('.hh-goal'), black: q('.hh-black'), ammo: q('.hh-ammo'), gear: q('.hh-gear'), fx: q('.hh-fx') };
        // intense bullets (tech.js) go into the gun and out again with L, or a tap on their box
        hud.ammo.onclick = toggleLoad;
        // the lab's gadgets (tech.js): the number keys 1 to 7, or a tap on a gadget's box
        hud.gear.onclick = (e) => { const b = e.target.closest('[data-key]'); if (b) useGear(b.dataset.key); };
        window.addEventListener('keydown', e => {
            if (e.repeat || !H.room || !window.Walk || Walk.room !== H.room) return;
            if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
            if (e.code === 'KeyL') { toggleLoad(); return; }
            const digit = /^(?:Digit|Numpad)([1-7])$/.exec(e.code);
            if (digit && window.Tech) { const x = Tech.gear()[digit[1] - 1]; if (x.count) useGear(x.key); else say('No ' + x.name + ': the lab makes ' + (x.name.slice(-1) === 's' ? 'them' : 'it') + ' from a vial'); }
        });
    }
    // One of the lab's gadgets is used. Each machine down there makes a different one out of a
    // vial of intense blood; a gadget that would do nothing just now is not used up.
    function useGear(key) {
        if (!window.Tech || over || !H.room || !Tech.gearCount(key)) return;
        const F = floors[cur];
        if (key === 'potion') {
            if (me.hp >= MAX_HP) return say('You are not hurt.');
            me.hp = Math.min(MAX_HP, me.hp + 3); say('Healing potion: 3 hearts back');
        } else if (key === 'shield') {
            me.shield += 3; say('Plasma shield up: it stops ' + me.shield + ' shots');
        } else if (key === 'zap') {
            const up = F.cops.filter(z => !z.down);
            if (!up.length) return say('No officer on this floor to zap.');
            up.forEach(z => { z.stun = 8; z.flash = 0; spark(cur, z.x, 1.3, z.z, 0xbfd8ff, 2.4); });
            say('ZAP! The officers here are frozen for 8 seconds');
        } else if (key === 'ghost') {
            me.ghost = 12; say('Ghost drops: nobody can see you for 12 seconds');
        } else if (key === 'grab') {
            const near = loots.filter(L => !L.stolen && L.fi === cur && Math.hypot(L.x - me.x, L.z - me.z) < 8).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
            if (!near) return say('Nothing to grab within 8 m on this floor.');
            steal(near);
        } else if (key === 'shoes') {
            me.fast = 15; say('Rocket shoes: twice as fast for 15 seconds');
        } else if (key === 'hack') {
            const after = []; floors.forEach(G => G.cops.forEach(z => { if (!z.down && z.state === 'chase') after.push(z); }));
            if (!after.length) return say('No officer is after you.');
            after.forEach(z => { z.state = 'patrol'; z.sus = 0; z.wait = 2; z.lost = 0; z.lookBase = z.ang; z.confusedT = 2; z.alertT = 0; });
            say('Radio hack: the officers have forgotten you');
        } else return;
        Tech.spend(key);
    }
    // a glowing thing is yours
    function steal(L) {
        L.stolen = true; L.g.visible = false; spark(L.fi, L.x, 1.1, L.z, 0xffd84a, 2.2);
        if (opts.stolen) opts.stolen.push(L.id);
        hud.float.textContent = LOOT[L.id].name + ' STOLEN!  +' + L.coins + ' coins'; H.floatT = 2.2;
        if (opts.onSteal) opts.onSteal(LOOT[L.id].name, L.coins, left());
    }
    function toggleLoad() {
        if (!window.Tech || over) return;
        say(Tech.toggleLoad());
    }
    // a line in the middle of the screen for a couple of seconds
    function say(text) { hud.float.textContent = text; H.floatT = 2.6; }
    // set a piece of the HUD only when what it says has changed
    function put(name, text, how) { if (hudKey[name] === text) return; hudKey[name] = text; how(text); }
    // the plan of a floor, drawn once: walls, furniture, the stairs and the front door
    function planOf(grid) {
        const c = document.createElement('canvas'); c.width = COLS * 12; c.height = ROWS * 12;
        const g = c.getContext('2d'); g.fillStyle = '#221f2c'; g.fillRect(0, 0, c.width, c.height);
        for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
            const t = grid[r][k];
            const col = t === '#' ? '#a39dba' : (t === 'U' || t === 'V') ? '#e3bf63' : t === 'E' ? '#8dffa0' : (SOLID.includes(t) && !LOOT[t]) ? '#4b4660' : null;
            if (col) { g.fillStyle = col; g.fillRect(k * 12, r * 12, 12, 12); }
        }
        return c;
    }
    function drawMap() {
        const F = floors[cur], g = hud.map.getContext('2d'), k = 12;
        g.drawImage(F.plan, 0, 0);
        loots.forEach(L => { if (L.fi !== cur || L.stolen) return; g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(L.x * k, L.z * k, 6 + 2 * Math.sin(time * 5 + L.id), 0, 7); g.fill(); });
        F.cops.forEach(z => {
            if (z.down) return;
            const chase = z.state === 'chase';
            g.fillStyle = chase ? 'rgba(255,70,60,0.35)' : 'rgba(255,232,130,0.3)';
            g.beginPath(); g.moveTo(z.x * k, z.z * k); g.arc(z.x * k, z.z * k, (chase ? 3.4 : VIEW) * k, z.ang - CONE / 2, z.ang + CONE / 2); g.closePath(); g.fill();
            g.fillStyle = chase ? '#ff4a40' : '#5aa0ff'; g.beginPath(); g.arc(z.x * k, z.z * k, 6.5, 0, 7); g.fill();
        });
        g.fillStyle = '#ff5a3c'; bullets.forEach(b => { if (b.cop && b.fi === cur) { g.beginPath(); g.arc(b.x * k, b.z * k, 3.5, 0, 7); g.fill(); } });
        g.save(); g.translate(me.x * k, me.z * k); g.rotate(me.ang);
        g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -8); g.lineTo(-4, 0); g.lineTo(-8, 8); g.closePath(); g.fill();
        g.restore();
    }
    const left = () => loots.filter(L => !L.stolen).length;
    function goal() {
        if (over) return 'The officers got you.';
        const n = left();
        if (!n) return 'All ' + loots.length + ' robberies done — get out through the front door!';
        if (Math.hypot(me.x - stairX(), me.z - 3) < 3.2) return cur === 0 ? 'Walk onto the stairs to go up' : 'Walk onto the stairs to go down';
        const here = loots.filter(L => !L.stolen && L.fi === cur).length;
        return 'Rob the house — ' + n + (n === 1 ? ' robbery' : ' robberies') + ' to go' + (here ? '' : cur === 0 ? ' (upstairs)' : ' (downstairs)');
    }
    function showHud(dt) {
        put('hearts', me.hp, hp => { hud.hearts.innerHTML = Array.from({ length: MAX_HP }, (_, i) => '<i' + (i < hp ? '' : ' class="gone"') + '>♥</i>').join(''); });
        put('floor', cur, f => { hud.floor.textContent = f ? 'UPSTAIRS' : 'GROUND FLOOR'; });
        put('loot', loots.map(L => L.stolen ? 1 : 0).join(''), () => {
            hud.loot.innerHTML = 'ROBBERIES ' + (loots.length - left()) + '/' + loots.length + loots.map(L => '<span' + (L.stolen ? ' class="got"' : '') + '>' + LOOT[L.id].icon + '</span>').join('');
        });
        let sus = 0; floors[cur].cops.forEach(z => { if (!z.down && z.state === 'patrol') sus = Math.max(sus, z.sus); });
        hud.notice.style.display = sus > 0.03 ? 'block' : 'none';
        if (sus > 0.03) { hud.bar.style.width = Math.round(Math.min(1, sus) * 100) + '%'; hud.bar.style.background = sus > 0.7 ? '#ff4a40' : '#ffe27a'; }
        const L = loots.find(x => x.fi === cur && !x.stolen && x.progress > 0);
        hud.ring.style.display = hud.robbing.style.display = L ? 'block' : 'none';
        if (L) { hud.arc.setAttribute('stroke-dashoffset', (213.6 * (1 - Math.min(1, L.progress))).toFixed(1)); put('robbing', L.id, id => { hud.robbing.textContent = 'ROBBING THE ' + LOOT[id].name + '…'; }); }
        hud.hurt.style.opacity = Math.min(0.9, me.hurt * 1.6).toFixed(2);
        if (H.floatT > 0) { H.floatT -= dt; hud.float.style.opacity = Math.max(0, Math.min(1, H.floatT)).toFixed(2); }
        const shots = window.Tech ? Tech.ammo() : 0, inGun = !!shots && Tech.loaded();
        put('ammo', shots + (inGun ? 'in' : ''), () => {
            hud.ammo.style.display = shots ? 'block' : 'none'; hud.ammo.classList.toggle('in', inGun);
            hud.ammo.textContent = inGun ? 'INTENSE BULLETS LOADED  ' + shots : 'INTENSE BULLETS  ' + shots + '  (L loads)';
        });
        // the lab's gadgets you carry, and the ones that are working now
        const gear = window.Tech ? Tech.gear().filter(x => x.count) : [];
        put('gear', gear.map(x => x.n + ':' + x.count).join(','), () => {
            hud.gear.innerHTML = gear.map(x => '<div class="hh-box" data-key="' + x.key + '" title="' + x.does + '"><b>' + x.n + '</b>' + x.short + ' ×' + x.count + '</div>').join('');
        });
        const fx = [me.shield ? 'SHIELD ' + me.shield : '', me.ghost > 0 ? 'GHOST ' + Math.ceil(me.ghost) + 's' : '', me.fast > 0 ? 'ROCKET ' + Math.ceil(me.fast) + 's' : ''].filter(Boolean).join('  ·  ');
        put('fx', fx, () => { hud.fx.style.display = fx ? 'block' : 'none'; hud.fx.textContent = fx; });
        put('goal', goal(), t => { hud.goal.textContent = t; hud.goal.style.color = left() ? '#f3f0ff' : '#8dffa0'; });
        drawMap();
    }

    // ---------- going in ----------
    const stairX = () => flip ? 3 : 27;
    // put the walker's world position where the map says you are
    function place() {
        tmp.set(me.x - COLS / 2, 0, me.z - ROWS / 2); root.localToWorld(tmp);
        Walk.pos.x = tmp.x; Walk.pos.z = tmp.z;
    }
    function goFloor(n) {
        cur = n;
        floors.forEach((F, i) => { F.group.visible = i === n; });
        me.x = stairX(); me.z = 3.6; me.kx = me.kz = 0;
        Walk.yaw = heading;                                                   // facing away from the stairs, into the house
        H.room.floorY = root.position.y + n * STOREY + 0.02; Walk.pos.y = H.room.floorY;
        H.room.id = H.room.baseId + ':' + n;
        lights.forEach(l => { l.position.y = n * STOREY + 2.2; });
        place();
        hud.black.style.transition = 'none'; hud.black.style.opacity = '1';
        setTimeout(() => { hud.black.style.transition = 'opacity 0.35s'; hud.black.style.opacity = '0'; }, 60);
    }

    // plan: the house (City.housePlan). opts: { stolen: [ids already taken on an earlier visit],
    // value: coins in the whole house, onSteal(name, coins, left), onDown(), onExit() }
    H.house = function (plan, o) {
        if (!hud) buildHud();
        opts = o || {}; time = 0; over = false; cur = 0; bullets = []; sparks = []; hudKey = {}; H.floatT = 0;
        let hash = 0; for (const ch of plan.key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
        flip = !!(hash & 1);                                                  // every other house is the mirror image
        heading = plan.city.heading;
        root = new THREE.Group(); root.position.set(plan.centre.x, plan.ground - BELOW, plan.centre.z); root.rotation.y = heading;
        const turn = rows => flip ? rows.map(r => r.split('').reverse().join('')) : rows;
        floors = [GROUND, UPSTAIRS].map((rows, i) => {
            const grid = turn(rows), group = new THREE.Group(); group.position.y = i * STOREY; group.visible = i === 0;
            group.add(buildFloor(grid, i === 1)); root.add(group);
            return { grid, group, cops: [], plan: planOf(grid) };
        });
        floors.forEach((F, i) => { F.cops = BEATS[i].map(spec => officer(F, spec)); });
        // the things to rob, from the numbers on the map
        loots = [];
        const taken = opts.stolen || [];
        floors.forEach((F, fi) => {
            for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
                const id = +F.grid[r][c]; if (!LOOT[id]) continue;
                const L = { id, fi, x: c + 0.5, z: r + 0.5, progress: 0, stolen: taken.indexOf(id) >= 0, coins: Math.round((opts.value || 100) * LOOT[id].part) };
                const g = new THREE.Group(); g.position.set(L.x - COLS / 2, 0, L.z - ROWS / 2);
                L.model = lootModel(id); L.halo = glowSprite(0xffd84a, 1.5); L.halo.position.y = LOOT[id].y;
                L.pip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), plain('#ffd84a')); L.pip.position.y = 1.8;   // a marker floating over it
                g.add(L.model, L.halo, L.pip); g.visible = !L.stolen; L.g = g;
                F.group.add(g); loots.push(L);
            }
        });
        loots.sort((a, b) => a.id - b.id);
        // two lamps for the people (the walls are painted, only people take light)
        lights = [-7, 7].map(x => { const l = new THREE.PointLight(0xaab8ff, 0.9, 26, 1.5); l.position.set(x, 2.2, 0); root.add(l); return l; });
        scene.add(root); root.updateMatrixWorld(true);
        if (!gun) gun = buildGun();
        scene.add(gun);
        me = { x: 15, z: 18.4, ang: -Math.PI / 2, hp: MAX_HP, inv: 0, hurt: 0, cool: 0.4, flash: 0, recoil: 0, walk: 0, kx: 0, kz: 0, shield: 0, ghost: 0, fast: 0 };
        const at = (x, z, y) => root.localToWorld(new THREE.Vector3(x - COLS / 2, y || 0, z - ROWS / 2));
        const room = H.room = {
            heist: true, noRun: true, group: root, baseId: 'heist:' + plan.key, id: 'heist:' + plan.key + ':0',
            floorY: root.position.y + 0.02, doorIn: at(15, 18.4), doorOut: plan.p.clone(), lookAt: at(15, 10),
            left, allStolen: () => left() === 0,
            // the walls: walk.js has already moved you, this takes the step again on the map
            clamp: (pos) => {
                const l = root.worldToLocal(tmp.copy(pos));
                moveBody(floors[cur].grid, me, l.x + COLS / 2 - me.x, l.z + ROWS / 2 - me.z, PH);
                place();
            },
            remove: () => {
                scene.remove(root); scene.remove(gun);
                floors.forEach(F => F.cops.forEach(z => Peds.dispose(z.g)));
                root.traverse(o2 => {
                    if (o2.geometry) o2.geometry.dispose();
                    if (o2.material && o2.material !== paint) { if (o2.material.map && o2.material.map !== glowTex) o2.material.map.dispose(); o2.material.dispose(); }
                });
                hud.el.classList.remove('on'); document.body.classList.remove('heist');
                if (H.room === room) H.room = null;
            }
        };
        hud.float.style.opacity = '0'; hud.hurt.style.opacity = '0'; hud.black.style.opacity = '0';   // (nothing left over from the last house)
        hud.el.classList.add('on'); document.body.classList.add('heist');
        return room;
    };

    H.update = function (dt) {
        const room = H.room; if (!room || !window.Walk || Walk.room !== room) return;
        dt = Math.min(dt, 0.05); time += dt;
        const g = floors[cur].grid, k = Car.keys;
        // which way you face, on the map (the house is turned with its city)
        me.ang = Math.PI / 2 - (Walk.yaw - heading);
        const fx = Math.cos(me.ang), fz = Math.sin(me.ang), moving = !!(k.fwd || k.back) && !over;
        if (moving) me.walk += dt * 9;
        me.inv = Math.max(0, me.inv - dt); me.hurt = Math.max(0, me.hurt - dt); me.cool = Math.max(0, me.cool - dt);
        me.flash = Math.max(0, me.flash - dt); me.recoil = Math.max(0, me.recoil - dt * 7);
        me.ghost = Math.max(0, me.ghost - dt); me.fast = Math.max(0, me.fast - dt);
        // rocket shoes: as far again as walk.js has already taken you this frame
        if (me.fast > 0 && moving) { const way = k.fwd ? 1 : -1; moveBody(g, me, fx * way * 4 * dt, fz * way * 4 * dt, PH); place(); }
        // knocked back by a shot
        if (Math.abs(me.kx) + Math.abs(me.kz) > 0.05) { moveBody(g, me, me.kx * dt, me.kz * dt, PH); const damp = Math.pow(0.0015, dt); me.kx *= damp; me.kz *= damp; place(); }
        if (!over) {
            // shoot (Space): the noise brings every officer on the floor within earshot
            if (k.drift && me.cool <= 0) {
                me.cool = COOLDOWN; me.flash = 0.07; me.recoil = 1;
                const strong = !!(window.Tech && Tech.shot());              // (an intense bullet, if they are loaded)
                fire(cur, me.x + fx * 0.47, me.z + fz * 0.47, fx, fz, false, strong);
                if (strong && !Tech.ammo()) say('That was your last intense bullet.');
                floors[cur].cops.forEach(z => { if (!z.down && Math.hypot(z.x - me.x, z.z - me.z) < SHOT_NOISE) alertCop(z); });
            }
            // the front door and the stairs
            const t = tile(g, Math.floor(me.x), Math.floor(me.z));
            if (t === 'E' && k.fwd && fz > 0.3) { if (opts.onExit) opts.onExit(); return; }
            if (t === 'U') goFloor(1); else if (t === 'V') goFloor(0);
            // stand next to a glowing thing and it is robbed
            loots.forEach(L => {
                if (L.stolen) return;
                if (L.fi === cur && Math.hypot(L.x - me.x, L.z - me.z) < ROB_RANGE) {
                    L.progress += dt / ROB_TIME;
                    if (L.progress >= 1) steal(L);
                } else L.progress = Math.max(0, L.progress - dt * 2);
            });
        }
        floors.forEach((F, fi) => { F.cops.forEach(z => updateCop(fi, z, dt)); separateCops(F); });
        if (floors[cur].cops.some(z => !z.down && Math.hypot(z.x - me.x, z.z - me.z) < 0.7)) place();   // (an officer pushed you)
        updateBullets(dt);
        // show it all
        floors[cur].cops.forEach(z => showCop(floors[cur], z, dt));
        loots.forEach(L => { if (L.stolen || L.fi !== cur) return; L.halo.scale.setScalar(1.4 + 0.3 * Math.sin(time * 4 + L.id)); L.pip.rotation.y = time * 2; L.pip.position.y = 1.8 + Math.sin(time * 3 + L.id) * 0.06; });
        const u = gun.userData, sway = moving ? Math.sin(me.walk * 0.5) : 0;
        gun.position.copy(camera.position); gun.quaternion.copy(camera.quaternion);
        u.kick.position.set(0.05 + sway * 0.006, -0.02 + Math.abs(sway) * 0.01 + me.recoil * 0.02, me.recoil * 0.06);
        u.flash.visible = me.flash > 0; gun.visible = !over;
        u.line.visible = !!(window.Tech && Tech.loaded());
        showHud(dt);
    };
    // for tests from the console: where things are on the map
    H.debug = () => ({ cur, me, loots, floors, flip, over, bullets, put: (x, z) => { me.x = x; me.z = z; place(); } });
    return H;
})();
