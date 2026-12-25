// tokyo-driver1 v2 — the trains. One railway line per freeway (the Peninsula line beside
// US-101, the East Bay line beside I-880) runs on the ground on the city side of the freeway,
// with a station at every city. Press T (or the TRAIN button) near a train stopped at a
// station to board: it runs to a timetable, T again gets off beside the track.
window.Train = (function () {
    // Two tracks beside the freeway with an island platform between them: forward (dir +1)
    // trains run on LAT, the ones coming back on LAT2; the platform centre is PLAT. These are
    // distances from the freeway centreline; each line puts them on its cities' side.
    const LAT = 60, LAT2 = 74, PLAT = 67;
    const T = { chunks: {}, riding: false, speed: 0, s: 0, stations: [], lines: [] };
    let scene, railTex, railMat;

    // the line that runs beside a freeway (made on first use): its side, lateral offsets, trains
    T.lineOf = function (fw) {
        let line = T.lines.find(l => l.fw === fw);
        if (line) return line;
        const sign = fw.cities && fw.cities.length ? fw.cities[0].side : -1;
        const last = fw.cities && fw.cities.length ? Math.max(...fw.cities.map(c => c.s)) : fw.length;
        line = { fw, sign, lat: sign * LAT, lat2: sign * LAT2, plat: sign * PLAT, trains: [],
                 name: fw === World.freeway ? 'PENINSULA LINE' : 'EAST BAY LINE',
                 // the rails stop a little past the last station (I-880 sweeps on to join 101)
                 sEnd: fw === World.freeway ? fw.length : last + 700 };
        T.lines.push(line);
        return line;
    };

    // The station itself is a model made in the Unreal project and written out by Unreal as a file
    // (the owner asked, Dec 25 2026: copy the Unreal station, do not draw it): platform, butterfly
    // roof, benches, shelters, ticket machines, the ticket office and its clock tower. Unreal has
    // it lying along x with its middle at 400, -67; here z runs along the tracks.
    let model = null;
    function loadModel() {
        if (!window.THREE || !THREE.GLTFLoader) return;
        new THREE.GLTFLoader().load('assets/station/station.glb', (gltf) => {
            const inner = gltf.scene; inner.position.set(-400, 0, 67);
            const turned = new THREE.Group(); turned.rotation.y = -Math.PI / 2; turned.add(inner);
            // the stairs come up onto the open end of the platform, so the rail across it goes
            inner.children.filter(o => o.name.indexOf('End rail') === 0 || (o.name.indexOf('End post') === 0 && Math.abs(o.position.z + 67) < 1)).forEach(o => inner.remove(o));
            inner.traverse(o => {
                if (!o.isMesh) return;
                o.castShadow = o.receiveShadow = true;
                const m = o.material;
                if (m.name === 'StnGlass') { m.transparent = true; m.opacity = 0.5; o.castShadow = false; }
                if (m.name === 'StnLamp' && !m.userData.night) { m.userData.night = true; m.emissiveIntensity = 0; if (window.City) City.nightMats.push(m); }   // (lit by City.update at night)
                if (m.name === 'StnScreen') m.emissiveIntensity = 0.6;
            });
            model = turned;
        }, undefined, () => { model = null; });                          // (no file: the station drawn in code below stands in)
    }

    T.init = function (sc) {
        scene = sc;
        loadModel();
        railTex = Tex.textCanvas(128, 256, (ctx, W, H) => {
            ctx.fillStyle = '#6b6257'; ctx.fillRect(0, 0, W, H);                     // ballast
            for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.3})`; ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
            ctx.fillStyle = '#4a3b2a'; for (let y = 8; y < H; y += 32) ctx.fillRect(10, y, W - 20, 12);   // sleepers
            ctx.fillStyle = '#9aa0a6'; ctx.fillRect(34, 0, 6, H); ctx.fillRect(W - 40, 0, 6, H);        // rails
        });
        railTex.wrapS = THREE.ClampToEdgeWrapping; railTex.wrapT = THREE.RepeatWrapping;
        railMat = new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    };

    function buildTrain() {
        const g = new THREE.Group();
        const paint = new THREE.MeshStandardMaterial({ color: 0x1d6fd6, roughness: 0.4, metalness: 0.5 });
        const silver = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.35, metalness: 0.6 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.8 });
        const glass = new THREE.MeshStandardMaterial({ color: 0x3a5e86, roughness: 0.15, metalness: 0.5 });
        const stripe = new THREE.MeshStandardMaterial({ color: 0x1d6fd6, roughness: 0.4, metalness: 0.4 });
        const carLen = 18, gap = 1.0;
        const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
        for (let k = 0; k < 4; k++) {
            const z = -k * (carLen + gap);
            // running gear: an underframe and two bogies with four wheels each, sitting on the rails
            box(2.6, 0.3, carLen - 0.6, dark, 0, 0.9, z);
            [carLen / 2 - 3, -carLen / 2 + 3].forEach(bz => {
                box(2.2, 0.35, 2.6, dark, 0, 0.55, z + bz);
                [-1.0, 1.0].forEach(bx => [-0.9, 0.9].forEach(wz => { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 14), silver); wh.rotation.z = Math.PI / 2; wh.position.set(bx, 0.42, z + bz + wz); g.add(wh); }));
            });
            // body: silver shell, blue stripe under the windows, a row of window panes, two doors a side
            box(3, 2.8, carLen, silver, 0, 2.45, z);
            box(3.04, 0.12, carLen, dark, 0, 1.1, z);                           // sill
            box(3.04, 0.35, carLen, stripe, 0, 1.75, z);                        // stripe
            box(2.6, 0.2, carLen - 0.4, silver, 0, 3.95, z);                     // roof crown
            [-1, 1].forEach(sd => {
                for (let wz = -carLen / 2 + 2.4; wz <= carLen / 2 - 2.4; wz += 1.6) {
                    if (Math.abs(Math.abs(wz) - 5.2) < 0.9) continue;            // door bays
                    box(0.05, 1.0, 1.2, glass, sd * 1.52, 2.95, z + wz);
                }
                [-5.2, 5.2].forEach(dz => { box(0.05, 2.15, 1.3, dark, sd * 1.52, 2.1, z + dz); box(0.06, 0.8, 0.5, glass, sd * 1.53, 2.9, z + dz); box(0.07, 2.1, 0.03, silver, sd * 1.53, 2.1, z + dz); });
            });
            box(1.2, 0.35, 2.0, dark, 0, 4.2, z + 3);                             // roof air-con
            if (k > 0) box(0.3, 0.3, gap + 0.4, dark, 0, 1.0, z + carLen / 2 + gap / 2);   // coupler
        }
        // the front end: a sloped blue nose with a wraparound cab window, headlights and a pantograph
        const nose = box(3, 2.4, 2.2, paint, 0, 2.2, carLen / 2 + 0.9); nose.rotation.x = -0.35;
        box(2.4, 0.9, 0.08, glass, 0, 3.05, carLen / 2 + 1.9);
        [-0.9, 0.9].forEach(x => box(0.4, 0.25, 0.1, new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 0.8 }), x, 1.7, carLen / 2 + 2.0));
        const pan = box(1.4, 0.06, 0.08, dark, 0, 5.1, -3); [-0.5, 0.5].forEach(x => { const arm = box(0.06, 1.2, 0.06, dark, x, 4.5, -3); arm.rotation.x = 0.4; });
        // the back end
        const tailZ = -3 * (carLen + gap) - carLen / 2;
        [-0.9, 0.9].forEach(x => box(0.4, 0.25, 0.1, new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff2020, emissiveIntensity: 0.6 }), x, 1.7, tailZ - 0.05));
        g.userData.wheels = []; g.traverse(o => { if (o.isMesh && o.geometry.parameters && o.geometry.parameters.radiusTop === 0.42) g.userData.wheels.push(o); });
        g.traverse(o => { if (o.isMesh && o.geometry.parameters && (o.geometry.parameters.width > 2 || o.geometry.parameters.radiusTop)) o.castShadow = true; });
        // inside the first car: floor, seats, poles, the window band is the gap between wall strips
        const inside = new THREE.Group();
        // unlit materials (the sun does not reach inside). Unlit colours display lighter than
        // written in r128 (hex is taken as linear), so these are picked darker on purpose.
        const floorMat = new THREE.MeshBasicMaterial({ color: 0x0b0d10 }), seatMat = new THREE.MeshBasicMaterial({ color: 0x06173c }), wallMat = new THREE.MeshBasicMaterial({ color: 0x24272c }), poleMat = new THREE.MeshBasicMaterial({ color: 0x4a4e55 });
        const fl = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.06, carLen - 0.2), floorMat); fl.position.y = 1.0; inside.add(fl);
        const ceil = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.06, carLen - 0.2), wallMat); ceil.position.y = 3.95; inside.add(ceil);
        [-1, 1].forEach(sd => {
            const low = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, carLen - 0.2), wallMat); low.position.set(sd * 1.46, 1.5, 0); inside.add(low);
            const high = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, carLen - 0.2), wallMat); high.position.set(sd * 1.46, 3.75, 0); inside.add(high);
            for (let z = -carLen / 2 + 2; z < carLen / 2 - 2; z += 1.7) {
                const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.5), seatMat); seat.position.set(sd * 0.95, 1.5, z); inside.add(seat);
                const back = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.1), seatMat); back.position.set(sd * 0.95, 1.82, z - 0.25); inside.add(back);
                const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.1), poleMat); leg.position.set(sd * 0.95, 1.25, z); inside.add(leg);
            }
            for (let z = -carLen / 2 + 3; z < carLen / 2 - 3; z += 4) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.9, 8), poleMat); pole.position.set(sd * 0.45, 2.5, z); inside.add(pole); }
        });
        const front = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3, 0.06), wallMat); front.position.set(0, 2.5, carLen / 2 - 0.3); inside.add(front);
        const cabWin = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.25 })); cabWin.position.set(0, 2.9, carLen / 2 - 0.36); cabWin.rotation.y = Math.PI; inside.add(cabWin);
        inside.visible = false; g.add(inside); g.userData.inside = inside;
        g.traverse(o => { if (o.isMesh) o.castShadow = true; });
        // A train was 248 separate meshes: join them (batch.js). The wheels go in too: they are
        // plain discs, so nobody could see them turn, and there are 32 to a train.
        g.userData.wheels = [];
        Batch.merge(g); Batch.merge(inside);
        return g;
    }

    // The railway is elevated (the owner asked, Dec 25 2026): each track runs on its own concrete
    // viaduct UP metres over the ground, on a column every 24 m, so streets pass under it. Where a
    // freeway leaves this line's freeway (Highway 236 off I-880) its ramps cross the railway, and
    // there the tracks come down to the ground for a while and pass under them as before.
    const UP = 7, SPAN = 24, DECK = 2.6;
    const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    T.lift = function (line, s) {
        let k = 1;
        (World.freeways || []).forEach(o => { if (o.branch && o.branch.from === line.fw) k = Math.min(k, ease((Math.abs(s - o.branch.s) - 450) / 250)); });
        return UP * k;
    };
    // the height of the rails at s: the smoothed ground under the middle of the line, plus the lift
    function railY(line, s) { const c = T.pose(line, s, line.plat); return T.railHeight(c.p.x, c.p.z, c.tan) + T.lift(line, s); }
    T.railY = railY;

    // a column must not stand in a road (a street under the viaduct, the station road)
    function inRoad(x, z, fw) {
        for (let k = 0; k < Road.all.length; k++) {
            const r = Road.all[k]; if (r === fw || !r.frames || !r.frames.length) continue;
            const a = r.frames[0].p, reach = r.length + 40;
            if ((a.x - x) * (a.x - x) + (a.z - z) * (a.z - z) > reach * reach) continue;
            const clear = r.halfW + 1.6;
            for (let i = 0; i < r.frames.length; i++) { const q = r.frames[i].p; if ((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < clear * clear) return true; }
        }
        return false;
    }
    // a box's 36 corner points, turned by yaw and moved to (x, y, z), added to `out`
    const boxM = new THREE.Matrix4(), boxV = new THREE.Vector3();
    function pushBox(out, w, h, d, x, y, z, yaw) {
        const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), pos = g.attributes.position;
        boxM.makeRotationY(yaw).setPosition(x, y, z);
        for (let i = 0; i < pos.count; i++) { boxV.fromBufferAttribute(pos, i).applyMatrix4(boxM); out.push(boxV.x, boxV.y, boxV.z); }
        g.dispose();
    }
    let deckMat = null;

    // one track chunk per freeway chunk key (world.js calls these alongside the freeway)
    T.buildRange = function (fw, s0, s1, rawKey) {
        const key = fw.index + ':' + rawKey;
        if (T.chunks[key]) return;
        const line = T.lineOf(fw);
        const fr = fw.frames.filter(f => { const s = f.t * fw.length; return s >= s0 - fw.segLen && s <= Math.min(s1, line.sEnd) + fw.segLen; });
        if (fr.length < 2) return;
        const g = new THREE.Group(); g.userData.args = [fw, s0, s1, rawKey]; g.userData.cities = {};
        g.loaded = true;                                                    // (walk.js skips a surface whose owner is not loaded)
        const sAt = fr.map(f => f.t * fw.length), high = sAt.map(s => T.lift(line, s)), top = sAt.map(s => railY(line, s));
        const rowOf = (x, z) => { let best = 0, bd = Infinity; for (let i = 0; i < fr.length; i++) { const d = (fr[i].p.x - x) * (fr[i].p.x - x) + (fr[i].p.z - z) * (fr[i].p.z - z); if (d < bd) { bd = d; best = i; } } return best; };
        if (!deckMat) deckMat = new THREE.MeshStandardMaterial({ color: 0xb4b4ad, roughness: 0.95, side: THREE.DoubleSide });
        const pts = [];
        const quad = (a, b, c, d) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
        [line.lat, line.lat2].forEach(lat => {
            // the rails and sleepers: a painted strip, every row of it at its frame's height
            const geom = Road.strip(fr, { x: lat - 2.2, y: 0 }, { x: lat + 2.2, y: 0 }, 6, fw.length, 0, 1, Road.DRAPE + 0.05);
            const pos = geom.attributes.position;
            for (let i = 0; i < pos.count; i++) pos.setY(i, top[rowOf(pos.getX(i), pos.getZ(i))]);
            pos.needsUpdate = true; geom.computeVertexNormals();
            const m = new THREE.Mesh(geom, railMat); m.receiveShadow = true; g.add(m);
            // the viaduct under them: a slab with a low wall along each edge
            const edge = fr.map((f, i) => {
                const s = sAt[i], L = Road.at(fw, s, lat - DECK).p, R = Road.at(fw, s, lat + DECK).p;
                const y = top[i] - 0.05, thick = Math.min(0.9, high[i]);
                const at = (p, yy) => new THREE.Vector3(p.x, yy, p.z);
                return { lt: at(L, y), rt: at(R, y), lb: at(L, y - thick), rb: at(R, y - thick), lw: at(L, y + 0.45), rw: at(R, y + 0.45) };
            });
            for (let i = 0; i + 1 < fr.length; i++) {
                if (high[i] < 0.3 && high[i + 1] < 0.3) continue;           // on the ground: no viaduct
                const a = edge[i], b = edge[i + 1];
                quad(a.lt, a.rt, b.rt, b.lt); quad(a.lb, a.rb, b.rb, b.lb);
                quad(a.lb, a.lw, b.lw, b.lb); quad(a.rb, a.rw, b.rw, b.rb);
            }
            // you can walk on it (the owner stepped off the platform onto the track and fell through)
            if (window.Walk) for (let i = 0; i + 1 < fr.length; i += 3) {
                const j = Math.min(i + 3, fr.length - 1);
                if (high[i] < 0.3 && high[j] < 0.3) continue;
                Walk.addSurface(Road.at(fw, sAt[i], lat).p.setY(top[i]), Road.at(fw, sAt[j], lat).p.setY(top[j]), DECK, g);
            }
            // a column with a wide head, every SPAN metres
            for (let i = 0; i < fr.length; i++) {
                const s = sAt[i]; if (s < s0 || s >= s1 || s > line.sEnd || high[i] < 2.5) continue;
                if (i > 0 && Math.floor(s / SPAN) === Math.floor(sAt[i - 1] / SPAN)) continue;
                const c = Road.at(fw, s, lat), x = c.p.x, z = c.p.z;
                if (inRoad(x, z, fw)) continue;
                const ground = Terrain.height(x, z) - 1, under = top[i] - 0.05 - 0.9, yaw = Road.yawOf(c.tan);
                pushBox(pts, 1.3, under - 0.7 - ground, 1.3, x, (under - 0.7 + ground) / 2, z, yaw);
                pushBox(pts, 4.6, 0.7, 1.7, x, under - 0.35, z, yaw);
                if (window.Solids) Solids.add(g, x, ground, z, 0.65, under - ground, { yaw });
            }
        });
        if (pts.length) {
            const geom = new THREE.BufferGeometry();
            geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geom.computeVertexNormals();
            const m = new THREE.Mesh(geom, deckMat); m.castShadow = m.receiveShadow = true; g.add(m);
        }
        scene.add(g); T.chunks[key] = g;
    };
    // A city's streets may be built after the track beside it: its pieces are then made again,
    // once, so that no column is left standing in a street.
    T.refresh = function (city) {
        Object.keys(T.chunks).forEach(key => {
            const g = T.chunks[key], a = g.userData.args;
            if (a[0] !== city.fw || a[2] < city.s - 900 || a[1] > city.s + 900 || g.userData.cities[city.id]) return;
            const seen = g.userData.cities; seen[city.id] = true;
            T.dropRange(a[0], a[3]); T.buildRange(a[0], a[1], a[2], a[3]);
            if (T.chunks[key]) T.chunks[key].userData.cities = seen;
        });
    };
    T.dropRange = function (fw, key) { key = fw.index + ':' + key; const g = T.chunks[key]; if (!g) return; if (window.Solids) Solids.drop(g); g.loaded = false; if (window.Walk) Walk.surfaces = Walk.surfaces.filter(x => x.city !== g); scene.remove(g); g.children.forEach(m => m.geometry.dispose()); delete T.chunks[key]; };

    // station: platform + sign beside the track at a city
    T.station = function (city) {
        const fw = city.fw, line = T.lineOf(fw), group = [];
        const f = Road.at(fw, city.s, line.plat);
        const yaw = Road.yawOf(f.tan);
        const g0 = railY(line, city.s) - 0.05;                             // the platform's foot: level with the top of the viaduct
        const ground = Terrain.height(f.p.x, f.p.z);
        const add = (m) => { m.castShadow = m.receiveShadow = true; group.push(m); return m; };
        const stn = new THREE.Group(); stn.position.set(f.p.x, g0, f.p.z); stn.rotation.y = yaw; group.push(stn);
        const place = (geom, mat, x, y, z, ry) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.castShadow = m.receiveShadow = true; stn.add(m); return m; };
        // local frame: z along the tracks; rails on both sides (x = -5 and x = +5), so edges on both
        const concrete = new THREE.MeshStandardMaterial({ color: 0xbdbdb6, map: Tex.concrete, roughness: 0.95 });
        const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, map: Tex.steel, metalness: 0.75, roughness: 0.35 });
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.7, metalness: 0.3 });
        const LEN = 64;
        if (model) stn.add(model.clone());
        // what holds the platform up between the two viaducts: a beam and four columns
        const tall = g0 - ground + 1;
        place(new THREE.BoxGeometry(3, 0.8, LEN - 2), concrete, 0, -0.4, 0);
        [-24, -8, 8, 24].forEach(z => {
            place(new THREE.BoxGeometry(1.4, tall, 1.4), concrete, 0, -0.8 - tall / 2, z);
            const at = f.p.clone().addScaledVector(f.tan, z);
            if (window.Solids) Solids.add(city, at.x, ground - 1, at.z, 0.7, tall, { yaw });
        });
        if (!model) {
        // (the old station, drawn here in code: only until the model file has arrived)
        // platform slab with a white safety line and the yellow tactile strip along the edge
        place(Tex.scaleBoxUVs(new THREE.BoxGeometry(10, 0.9, LEN), 10, 0.9, LEN, 4), concrete, 0, 0.45, 0);
        const tactMat = new THREE.MeshStandardMaterial({ map: Tex.tactile, roughness: 0.9 }), lineMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee });
        [-1, 1].forEach(sd => {
            place(new THREE.BoxGeometry(0.12, 0.02, LEN), lineMat, sd * 4.3, 0.91, 0);
            const tactile = place(Tex.scalePlaneUVs(new THREE.PlaneGeometry(0.6, LEN), 0.6, LEN, 0.6), tactMat, sd * 3.6, 0.915, 0); tactile.rotation.x = -Math.PI / 2;
        });
        // canopy on steel columns, with lamps underneath that glow at night
        place(new THREE.BoxGeometry(8, 0.22, LEN - 8), roofMat, 0, 4.3, 0);
        place(new THREE.BoxGeometry(8.4, 0.5, LEN - 7.6), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.8 }), 0, 4.55, 0);
        const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe6b0, emissiveIntensity: 0 }); City.nightMats.push(lampMat); city.mats.push(lampMat);
        for (let z = -LEN / 2 + 6; z <= LEN / 2 - 6; z += 8) {
            place(new THREE.CylinderGeometry(0.16, 0.18, 3.4, 10), steel, 0, 2.6, z);
            [-2.2, 2.2].forEach(x => place(new THREE.BoxGeometry(0.1, 0.1, 2.4), lampMat, x, 4.15, z + 4));
        }
        // benches, bins, a vending machine, and a fence along the back edge
        const benchMat = new THREE.MeshStandardMaterial({ color: 0x5a3f2a, roughness: 0.8 });
        for (let z = -20; z <= 20; z += 20) {
            [-1, 1].forEach(sd => {
                place(new THREE.BoxGeometry(0.5, 0.06, 2.2), benchMat, sd * 0.45, 1.35, z);
                place(new THREE.BoxGeometry(0.06, 0.5, 2.2), benchMat, sd * 0.12, 1.65, z);
                [-0.9, 0.9].forEach(dz => place(new THREE.BoxGeometry(0.4, 0.45, 0.06), steel, sd * 0.45, 1.12, z + dz));
            });
        }
        place(new THREE.CylinderGeometry(0.28, 0.25, 0.9, 10), new THREE.MeshStandardMaterial({ color: 0x2d6e3a, roughness: 0.6 }), 0, 1.35, 10);
        const vend = place(new THREE.BoxGeometry(1.0, 1.9, 0.8), new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.5 }), 0, 1.85, -10);
        const vendFront = place(new THREE.BoxGeometry(0.02, 1.2, 0.7), new THREE.MeshStandardMaterial({ color: 0x1b3e8a, emissive: 0x2a60d0, emissiveIntensity: 0.5 }), -0.52, 2.1, -10);
        }
        // hanging name boards (city name, with the stops either side) — the real-station look
        const stops = fw.cities.filter(c => !c.town), idx = stops.indexOf(city), prev = stops[idx - 1], next = stops[idx + 1];   // (trains stop only at cities)
        const boardTex = Tex.textCanvas(1024, 256, (ctx, W, H) => {
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#17336b'; ctx.fillRect(0, 0, W, 26); ctx.fillRect(0, H - 26, W, 26);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#111'; ctx.font = 'bold 110px Helvetica, Arial, sans-serif'; ctx.fillText(city.name, W / 2, H * 0.44);
            ctx.font = '600 34px Helvetica, Arial, sans-serif'; ctx.fillStyle = '#444';
            ctx.textAlign = 'left'; ctx.fillText(prev ? '◀ ' + prev.name : '', 40, H * 0.8);
            ctx.textAlign = 'right'; ctx.fillText(next ? next.name + ' ▶' : '', W - 40, H * 0.8);
            ctx.textAlign = 'center'; ctx.fillStyle = '#17336b'; ctx.font = 'bold 30px Helvetica, Arial, sans-serif'; ctx.fillText(line.name + '  ·  TRAINS EVERY MINUTE', W / 2, H * 0.95);
        });
        const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.6, side: THREE.DoubleSide });
        [-16, 16].forEach(z => {
            if (model) { [-1, 1].forEach(sd => place(new THREE.PlaneGeometry(4, 1), boardMat, sd * 0.03, 3.5, z, sd * Math.PI / 2)); return; }   // (one on each side of the model's board)
            place(new THREE.PlaneGeometry(4, 1), boardMat, 0, 3.5, z, Math.PI / 2);
            [-1.6, 1.6].forEach(dz => place(new THREE.BoxGeometry(0.04, 0.6, 0.04), steel, 0, 4.0, z + dz));
        });
        // ticket office at the far end
        if (!model) place(new THREE.BoxGeometry(6, 3.2, 5), new THREE.MeshStandardMaterial({ color: 0xe8e2d6, map: Tex.facade, roughness: 0.8 }), 0, 2.5, LEN / 2 - 3);
        if (!model) place(new THREE.BoxGeometry(6.4, 0.3, 5.4), roofMat, 0, 4.2, LEN / 2 - 3);
        if (!model) place(new THREE.BoxGeometry(1.4, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x2a3a4a }), 0, 2.0, LEN / 2 - 5.56);
        const sp = Road.at(fw, city.s + 20, line.plat); sp.p.y = g0 + 0.9;
        group.push(Signs.plain(sp.p, Signs.facingFrom(f.tan) + Math.PI / 2, 'STATION', city.name.toUpperCase(), 5, 2.2));
        // stairs down from the freeway's shoulder on the rails side, then a footpath over to the platform
        const hw = fw.width / 2, sg = line.sign;
        const top = Road.at(fw, city.s - 46, sg * (hw + 1.0)).p.clone();
        const bot = Road.at(fw, city.s - 46, sg * (hw + 24)).p.clone(); bot.y = Terrain.height(bot.x, bot.z) + 0.1;
        const stairMat = new THREE.MeshStandardMaterial({ color: 0xa9adb3, map: Tex.concrete, roughness: 0.9 });
        const len = top.distanceTo(bot);
        const stair = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, len), stairMat);
        stair.position.copy(top).add(bot).multiplyScalar(0.5); stair.position.y -= 0.12; stair.lookAt(bot.x, bot.y - 0.12, bot.z); stair.castShadow = stair.receiveShadow = true;
        group.push(stair);
        [-1.4, 1.4].forEach(x => { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, len), new THREE.MeshStandardMaterial({ color: 0x6f7780, metalness: 0.6 })); rail.position.copy(stair.position); rail.position.y += 0.6; rail.lookAt(bot.x, bot.y + 0.6 - 0.12, bot.z); rail.translateX(x); group.push(rail); });
        const pathLen = Math.abs(line.plat - sg * (hw + 24));
        const pathMid = Road.at(fw, city.s - 46, (sg * (hw + 24) + line.plat) / 2);
        group.push(Road.drapedQuad(pathMid.p.x, pathMid.p.z, pathLen, Road.yawOf(pathMid.tan), stairMat, Road.DRAPE + 0.03, 2, 2.4));
        // and a flight of stairs from the end of the path up to the open end of the platform
        const foot = Road.at(fw, city.s - 46, line.plat).p.clone(); foot.y = Terrain.height(foot.x, foot.z) + 0.1;
        const head = f.p.clone().addScaledVector(f.tan, -LEN / 2); head.y = g0 + 0.9;
        const upLen = foot.distanceTo(head);
        const up = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, upLen), stairMat);
        up.position.copy(foot).add(head).multiplyScalar(0.5); up.position.y -= 0.12; up.lookAt(head.x, head.y - 0.12, head.z); up.castShadow = up.receiveShadow = true;
        group.push(up);
        [-1.5, 1.5].forEach(x => { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, upLen), new THREE.MeshStandardMaterial({ color: 0x6f7780, metalness: 0.6 })); rail.position.copy(up.position); rail.position.y += 0.6; rail.lookAt(head.x, head.y + 0.6 - 0.12, head.z); rail.translateX(x); group.push(rail); });
        const mid = foot.clone().add(head).multiplyScalar(0.5); mid.y = ground - 1;
        const prop = new THREE.Mesh(new THREE.BoxGeometry(1, (foot.y + head.y) / 2 - mid.y - 0.3, 1), stairMat); prop.position.copy(mid); prop.position.y += prop.geometry.parameters.height / 2; prop.rotation.y = yaw; prop.castShadow = true; group.push(prop);
        if (window.Walk) { Walk.addSurface(top, bot, 1.5, city); Walk.addSurface(bot, foot, 1.5, city); Walk.addSurface(foot, head, 1.6, city); }
        if (window.Peds) Peds.spawnPlatform(city, f.p, f.tan, g0 + 0.9);
        // a tall blue beacon so the stop can be seen from the freeway when you are on foot
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 40, 8), new THREE.MeshBasicMaterial({ color: 0x3fa9ff, transparent: true, opacity: 0.55 }));
        beacon.position.copy(f.p); beacon.position.y = g0 + 20; group.push(beacon);
        const platform = f.p.clone(); platform.y = g0 + 0.9;
        // you can stand on the platform slab
        if (window.Walk) Walk.addSurface(f.p.clone().addScaledVector(f.tan, -LEN / 2).setY(platform.y), f.p.clone().addScaledVector(f.tan, LEN / 2).setY(platform.y), 5, city);
        Batch.merge(stn);                                               // (the platform's 80-odd parts as one mesh per material)
        group.forEach(m => { if (!m.parent) scene.add(m); });            // signs and draped quads add themselves; the rest go in here
        T.stations.push({ city, s: city.s, line, meshes: group, platform });
        return group;
    };

    T.pose = function (line, s, lat) { return Road.at(line.fw, s, lat === undefined ? line.lat : lat); };
    // Rails are laid on a smoothed ground line (the land is averaged over 60 m along the track),
    // so the train glides instead of bobbing over every bump in the terrain.
    T.railHeight = function (x, z, tan) {
        let sum = 0; for (let k = -30; k <= 30; k += 15) sum += Terrain.height(x + tan.x * k, z + tan.z * k);
        return sum / 5 + Road.DRAPE + 0.05;
    };
    T.groundAt = function (line, s, lat) { const f = T.pose(line, s, lat); f.p.y = railY(line, s); return f; };

    // ---- timetable ----
    // Stations are a line's cities. Trains run out and back along the line as one big loop of
    // "nodes" (0,1,...,last,...,1): every minute each train moves one node on; it waits DWELL
    // seconds at the station, then takes the rest of the minute to reach the next one. One train
    // per node means every stop sees a train each minute (the middle stops: one each way).
    const SLOT = 60, DWELL = 15;
    T.clock = 0;
    function stationS(line) { return line.fw.cities.filter(c => !c.town).map(c => c.s).sort((a, b) => a - b); }   // towns have no stop
    function nodes(line) { const st = stationS(line); const out = st.slice(); for (let i = st.length - 2; i >= 1; i--) out.push(st[i]); return out; }
    function ensureTrains(line, n) {
        while (line.trains.length < n) { const m = buildTrain(); m.visible = false; scene.add(m); line.trains.push({ mesh: m, line, s: 0, speed: 0, dir: 1, atStation: false, node: -1 }); }
    }
    function allTrains() { return T.lines.reduce((a, l) => a.concat(l.trains), []); }
    // where train p is right now
    function placeTrain(line, p, tr, nd, playerPos) {
        const N = nd.length, slot = Math.floor(T.clock / SLOT), phase = T.clock - slot * SLOT;
        const node = (p + slot) % N, next = (node + 1) % N;
        const s0 = nd[node], s1 = nd[next];
        tr.dir = s1 >= s0 ? 1 : -1; tr.node = node; tr.nextS = s1;
        if (phase < DWELL) { tr.s = s0; tr.speed = 0; tr.atStation = true; tr.leavesIn = DWELL - phase; }
        else {
            const f = (phase - DWELL) / (SLOT - DWELL), ease = f * f * (3 - 2 * f);          // smooth start and stop
            tr.s = s0 + (s1 - s0) * ease; tr.speed = Math.abs(s1 - s0) * 6 * f * (1 - f) / (SLOT - DWELL); tr.atStation = false; tr.arrivesIn = (1 - f) * (SLOT - DWELL);
        }
        const fr = T.groundAt(line, tr.s, tr.dir === 1 ? line.lat : line.lat2);    // each direction on its own track
        tr.mesh.position.copy(fr.p);
        tr.mesh.rotation.set(0, Road.yawOf(fr.tan) + (tr.dir === 1 ? 0 : Math.PI), 0);
        tr.mesh.visible = tr.mesh.position.distanceTo(playerPos) < 1500;
        if (tr.mesh.visible) tr.mesh.userData.wheels.forEach(w => { w.rotation.x += tr.speed * tr.dir / 0.42 * (1 / 60); });
        tr.frame = fr;
    }
    // seconds until the next train stops at a station (and whether one is there now)
    T.nextAt = function (station) {
        const slot = Math.floor(T.clock / SLOT), phase = T.clock - slot * SLOT;
        const here = station.line.trains.find(tr => tr.atStation && Math.abs(tr.s - station.s) < 1);
        return here ? { here: true, leavesIn: Math.ceil(here.leavesIn) } : { here: false, inSeconds: Math.ceil(SLOT - phase) };
    };
    // the train you can board: stopped at a station within 40 m of you
    T.near = function (pos) { return allTrains().find(tr => tr.mesh.visible && tr.atStation && tr.mesh.position.distanceTo(pos) < 40) || null; };
    T.toggleView = function () { T.inside = !T.inside; UI.toast(T.inside ? 'Inside the train' : 'Outside view'); };
    T.toggle = function () {
        if (T.riding) {
            const tr = T.ride; T.riding = false; T.ride = null;
            tr.mesh.userData.inside.visible = false;
            const f = tr.frame || T.groundAt(tr.line, tr.s);
            const station = tr.atStation ? T.stations.find(st => st.line === tr.line && Math.abs(st.s - tr.s) < 1) : null;
            if (station) {
                // at a stop: the car goes in the station car park, you step onto the platform
                const bay = Road.at(tr.line.fw, station.s + 40, tr.line.sign * (LAT - 10 + 4.8));     // the rails-side row, middle bay (kept free)
                Car.teleport(bay.p.x, Terrain.height(bay.p.x, bay.p.z) + 1.2, bay.p.z, Road.yawOf(bay.tan) + Math.PI / 2);
            } else {
                const side = f.p.clone().addScaledVector(f.right, -8);
                Car.teleport(side.x, Terrain.height(side.x, side.z) + 1.2, side.z, Road.yawOf(f.tan));
            }
            Car.group.visible = true; Car.wheels.forEach(w => w.visible = true);
            Car.frozen = false;
            if (T.onFoot && window.Walk) {
                T.onFoot = false; Walk.getOut();
                if (station) {
                    Walk.pos.copy(station.platform).addScaledVector(f.tan, 6); Walk.pos.y = station.platform.y;
                    Walk.yaw = Road.yawOf(f.tan) + Math.PI / 2; Walk.vy = 0;
                    UI.toast('Off the train at ' + station.city.name + '. Your car is in the station car park.', 3500);
                } else UI.toast('Off the train — your car is right here. V gets in.', 3000);
            } else UI.toast(station ? 'Off the train — your car is parked in the station car park' : 'Off the train');
            return;
        }
        const onFoot = window.Walk && Walk.active;
        const who = onFoot ? Walk.pos : Car.body.position;
        const tr = T.near(who);
        if (!tr) {
            const st = T.stations.filter(x => x.city.loaded).sort((a, b) => a.platform.distanceTo(who) - b.platform.distanceTo(who))[0];
            const when = st ? T.nextAt(st) : null;
            UI.toast(when ? 'No train here yet — next one stops at ' + st.city.name + ' in ' + when.inSeconds + ' s. Wait on the platform. A ticket is ' + CFG.TRAIN_FARE + ' coins.' : 'Walk up to a train stopped at a station (stops are beside the freeway at every city)', 3500);
            return;
        }
        // a ticket is paid for at the door: no coins, no ride
        const fare = CFG.TRAIN_FARE, coins = Game.state.coins;
        if (coins < fare) { UI.toast('A train ticket costs ' + fare + ' coins and you have ' + coins + '. Pick up coins on the road or do a delivery first.', 4000); return; }
        Game.addCoins(-fare);
        if (onFoot) { Walk.leaveForTrain(); T.onFoot = true; }
        T.riding = true; T.ride = tr; T.inside = true; Car.frozen = true;
        Car.group.visible = false; Car.wheels.forEach(w => w.visible = false);
        UI.toast('Ticket bought for ' + fare + ' coins. All aboard! C inside/outside, T to get off at a stop', 3500);
    };

    T.update = function (dt, playerPos) {
        if (!World.freeway) return;
        T.clock += dt;
        (World.freeways || [World.freeway]).forEach(fw => {
            if (!fw.cities || fw.cities.length < 2 || fw.noRail) return;
            const line = T.lineOf(fw), nd = nodes(line); ensureTrains(line, nd.length);
            for (let p = 0; p < nd.length; p++) placeTrain(line, p, line.trains[p], nd, playerPos);
        });
        if (!T.riding) return;
        const tr = T.ride, f = tr.frame;
        T.s = tr.s; T.speed = tr.speed;
        // park the car body under the train (frozen) so the world streams around it
        Car.body.position.set(f.p.x, f.p.y + 1, f.p.z); Car.body.velocity.set(0, 0, 0); Car.body.angularVelocity.set(0, 0, 0);
        Car.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Road.yawOf(f.tan));
        Car.mph = tr.speed * CFG.MPH;
        // announce stops
        if (tr.atStation && !T.announced) { T.announced = true; const city = tr.line.fw.cities.find(c => Math.abs(c.s - tr.s) < 1); if (city) UI.toast('This stop: ' + city.name + '. Doors open for ' + DWELL + ' s — press T to get off.', 4000); }
        if (!tr.atStation) T.announced = false;
        const cam = game.camera;
        tr.mesh.userData.inside.visible = !!T.inside;
        if (T.inside) {
            tr.mesh.updateMatrixWorld();
            const eye = tr.mesh.localToWorld(new THREE.Vector3(-0.9, 3.0, 2.0)), look = tr.mesh.localToWorld(new THREE.Vector3(-0.9, 2.85, 40));
            cam.position.copy(eye); cam.lookAt(look);
        } else {
            const back = f.p.clone().addScaledVector(f.tan, -28 * tr.dir).addScaledVector(f.right, 10); back.y = f.p.y + 12;
            cam.position.lerp(back, 1 - Math.exp(-dt * 4));
            cam.lookAt(f.p.x, f.p.y + 3, f.p.z);
        }
    };

    return T;
})();
