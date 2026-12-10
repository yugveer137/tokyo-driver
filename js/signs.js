// tokyo-driver1 v2 — road signs drawn on canvases: freeway exit boards, gore signs,
// city-limit signs, street-name blades. A sign's face is its local +z; `facing` is the yaw
// of that face (use Signs.facingFrom(tangent) so drivers travelling along `tangent` see it).
window.Signs = (function () {
    const S = {};
    let scene;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x6d6d6d, roughness: 0.6, metalness: 0.6 });
    const backMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.8 });

    S.init = function (sc) { scene = sc; };
    S.facingFrom = (tan) => Math.atan2(-tan.x, -tan.z);

    // A board is a grey slab with its painted face laid on the front. `key`: boards that say the
    // same thing (a street's name blades) share one face, so it is painted once and the city can
    // join them into one mesh (batch.js).
    const faces = {};
    function board(w, h, draw, key) {
        const front = (key && faces[key]) || new THREE.MeshBasicMaterial({ map: Tex.textCanvas(Math.round(w * 64), Math.round(h * 64), draw) });
        if (key) faces[key] = front;
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), backMat));
        const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), front); face.position.z = 0.065; g.add(face);
        return g;
    }

    function post(g, x, y, height, r) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), postMat);
        p.scale.y = height; p.position.set(x, y, 0); g.add(p);
        (g.userData.posts = g.userData.posts || []).push({ x, r });
    }

    // `solid`: the car hits the posts (solids.js), for as long as the sign stands in the scene
    function place(g, pos, facing, lift, solid) {
        g.position.copy(pos); g.position.y += lift;
        g.rotation.y = facing;
        scene.add(g);
        if (solid) g.userData.posts.forEach(p => Solids.add(g, pos.x + p.x * Math.cos(facing), pos.y, pos.z - p.x * Math.sin(facing), Math.max(0.15, p.r * 1.5), Math.min(lift, 3.5), { live: () => !!g.parent }));
        return g;
    }

    // Big green sign on two posts, standing beside a freeway: `fw` at `s`, on the right of the
    // drivers going `dir` (1 = the road's own way). lines: [{text, size}], exitTab e.g. "EXIT 12",
    // sub e.g. "1/2 MILE". Both posts stand outside the barrier and go down to the ground: the
    // inner one used to stand on the shoulder, 70 cm from the outer lane.
    const BOARD_W = 11, BOARD_H = 4.2;
    const BOARD_UP = 5.6;                     // the board's foot is this far above the deck
    const BOARD_OUT = 5.6;                    // its middle is this far beyond the freeway's edge
    const boards = [];
    S.exitBoard = function (fw, s, dir, exitTab, lines, sub) {
        const w = BOARD_W, h = BOARD_H;
        const g = board(w, h, (ctx, W, H) => {
            ctx.fillStyle = '#0d6b2f'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, W - 20, H - 20);
            ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            let y = 70;
            lines.forEach(l => { const sz = l.size || 58; ctx.font = `bold ${sz}px Helvetica, Arial, sans-serif`; ctx.fillText(l.text, W / 2, y); y += sz + 18; });
            if (sub === 'EXIT ONLY') {                                    // the yellow panel a real exit-only sign ends in
                ctx.fillStyle = '#f2c200'; ctx.fillRect(18, H - 88, W - 36, 70);
                ctx.fillStyle = '#111'; ctx.font = 'bold 46px Helvetica, Arial, sans-serif'; ctx.fillText('EXIT  ➚  ONLY', W / 2, H - 51);
            } else if (sub) { ctx.font = 'bold 48px Helvetica, Arial, sans-serif'; ctx.fillText(sub, W / 2, H - 50); }
        });
        if (exitTab) {
            const tab = board(3.4, 1.1, (ctx, W, H) => {
                ctx.fillStyle = '#0d6b2f'; ctx.fillRect(0, 0, W, H);
                ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, W - 12, H - 12);
                ctx.fillStyle = '#fff'; ctx.font = 'bold 44px Helvetica, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(exitTab, W / 2, H / 2 + 2);
            });
            tab.position.set(w / 2 - 1.9, h / 2 + 0.6, 0);
            g.add(tab);
        }
        g.userData.beside = { fw, home: s, dir, s: null };
        g.userData.poles = [];
        scene.add(g); boards.push(g);
        standBoard(g, clearSpot(g));
        return g;
    };

    // Where a board and its two posts stand when it is at `s` along its freeway
    function boardSpot(b, s) {
        const f = Road.at(b.fw, s, b.dir * (b.fw.halfW + BOARD_OUT));
        const facing = S.facingFrom(f.tan.clone().multiplyScalar(b.dir));
        const posts = [-1, 1].map(side => {
            const off = side * (BOARD_W / 2 - 0.6);
            const x = f.p.x + off * Math.cos(facing), z = f.p.z - off * Math.sin(facing);
            return { off, x, z, ground: Math.min(f.p.y, Terrain.height(x, z)) };
        });
        return { p: f.p, facing, posts };
    }

    // Is there a road under this point? (`top`: a deck higher than that passes clean over the board)
    function inRoad(x, z, top) {
        return Road.all.some(rec => {
            if (!rec.frames) return false;
            if (!rec.box) {                                              // (where the road lies, worked out once)
                const b = rec.box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }, pad = rec.halfW + 1;
                rec.frames.forEach(f => { b.x0 = Math.min(b.x0, f.p.x - pad); b.x1 = Math.max(b.x1, f.p.x + pad); b.z0 = Math.min(b.z0, f.p.z - pad); b.z1 = Math.max(b.z1, f.p.z + pad); });
            }
            const box = rec.box;
            if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return false;
            // the nearest frame: on a long road every eighth is tried first, then the ones round the best
            const fr = rec.frames, step = fr.length > 400 ? 8 : 1;
            let best = 0, bd = Infinity;
            const tryFrame = (i) => { const dx = fr[i].p.x - x, dz = fr[i].p.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } };
            for (let i = 0; i < fr.length; i += step) tryFrame(i);
            if (step > 1) for (let i = Math.max(0, best - step), end = Math.min(fr.length - 1, best + step); i <= end; i++) tryFrame(i);
            const f = fr[best], dx = x - f.p.x, dz = z - f.p.z;
            if (f.p.y > top) return false;
            return Math.abs(dx * f.right.x + dz * f.right.z) < rec.halfW + 0.3 && Math.abs(dx * f.tan.x + dz * f.tan.z) < rec.segLen;
        });
    }

    // A ramp runs along the edge of its freeway for its first 200 m, and so does an on-ramp for
    // its last: a board put up there had a post in the ramp's lane (46 of them on the whole map,
    // and the Uber stopped dead against one at 41 mph, Dec 2026). So a board whose post would
    // stand in any road is moved back along its freeway, 15 m at a time, to the first spot where
    // both posts are clear; further on if there is none behind.
    function clearSpot(g) {
        const b = g.userData.beside, fw = b.fw;
        const blocked = (s) => {
            if (s < 60 || s > fw.length - 60) return true;
            const spot = boardSpot(b, s);
            return spot.posts.some(p => inRoad(p.x, p.z, spot.p.y + BOARD_UP + BOARD_H));
        };
        const now = b.s === null ? b.home : b.s;
        if (!blocked(now)) return now;
        for (let k = 1; k <= 24; k++) if (!blocked(b.home - b.dir * 15 * k)) return b.home - b.dir * 15 * k;
        for (let k = 1; k <= 24; k++) if (!blocked(b.home + b.dir * 15 * k)) return b.home + b.dir * 15 * k;
        return now;
    }

    const poleGeom = new THREE.CylinderGeometry(0.12, 0.12, 1, 8);
    function standBoard(g, s) {
        const b = g.userData.beside, spot = boardSpot(b, s);
        b.s = s;
        g.position.copy(spot.p); g.position.y += BOARD_UP + BOARD_H / 2;
        g.rotation.y = spot.facing;
        g.userData.poles.forEach(m => g.remove(m)); g.userData.poles = [];
        Solids.drop(g);
        spot.posts.forEach(p => {
            const len = BOARD_UP + spot.p.y - p.ground;                  // from the board's foot down to the ground
            const pole = new THREE.Mesh(poleGeom, postMat);
            pole.scale.y = len; pole.position.set(p.off, -BOARD_H / 2 - len / 2, 0);
            g.add(pole); g.userData.poles.push(pole);
            Solids.add(g, p.x, p.ground, p.z, 0.18, len - 2, { live: () => !!g.parent });
        });
    }

    // Roads go on being built after a board is up (the ramps of the next town, a bridge, a U-turn
    // loop), so a little after any new road is defined every board is looked at again.
    let roadsSeen = 0, due = 0;
    S.update = function () {
        if (Road.defined !== roadsSeen) { roadsSeen = Road.defined; due = 20; return; }
        if (!due || --due) return;
        for (let i = boards.length - 1; i >= 0; i--) if (!boards[i].parent) boards.splice(i, 1);    // (taken down with its city)
        boards.forEach(g => { const s = clearSpot(g); if (s !== g.userData.beside.s) standBoard(g, s); });
    };

    // Yellow gore sign with an arrow
    S.goreSign = function (pos, facing, text) {
        const g = board(2.2, 2.6, (ctx, W, H) => {
            ctx.fillStyle = '#f2c200'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, W - 12, H - 12);
            ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = 'bold 40px Helvetica, Arial, sans-serif'; ctx.fillText(text || 'EXIT', W / 2, H * 0.3);
            ctx.font = 'bold 90px Helvetica, Arial, sans-serif'; ctx.fillText('➚', W / 2, H * 0.7);
        });
        post(g, 0, -1.3 - 1.2, 2.4, 0.08);
        return place(g, pos, facing, 2.4 + 1.3, true);
    };

    // White rectangular sign: city limit / speed limit / plain text
    S.plain = function (pos, facing, title, body, w, h) {
        w = w || 4; h = h || 2.2;
        const g = board(w, h, (ctx, W, H) => {
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, W - 12, H - 12);
            ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = 'bold 34px Helvetica, Arial, sans-serif'; ctx.fillText(title, W / 2, body ? H * 0.32 : H / 2);
            if (body) { ctx.font = 'bold 60px Helvetica, Arial, sans-serif'; ctx.fillText(body, W / 2, H * 0.7); }
        });
        post(g, 0, -h / 2 - 1.1, 2.2, 0.08);
        return place(g, pos, facing, 2.2 + h / 2, true);
    };

    // The face of a name board over a building's door (HOTEL, MARKET...): white letters on a
    // dark colour. One per name, so every door that says the same shares it.
    S.nameFace = function (text, background) {
        const key = 'name:' + text + background;
        return faces[key] || (faces[key] = new THREE.MeshBasicMaterial({ map: Tex.textCanvas(384, 90, (ctx, W, H) => {
            ctx.fillStyle = background; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.strokeRect(5, 5, W - 10, H - 10);
            ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = 'bold ' + Math.min(56, Math.floor(620 / text.length)) + 'px Helvetica, Arial, sans-serif'; ctx.fillText(text, W / 2, H / 2 + 3);
        }) }));
    };

    // Green street-name blade on a pole
    S.streetBlade = function (pos, facing, name) {
        const g = board(2.6, 0.5, (ctx, W, H) => {
            ctx.fillStyle = '#0d6b2f'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = 'bold 22px Helvetica, Arial, sans-serif'; ctx.fillText(name.toUpperCase(), W / 2, H / 2 + 1);
        }, 'blade:' + name);
        post(g, 0, -0.25 - 1.6, 3.2, 0.06);
        return place(g, pos, facing, 3.2 + 0.25);                           // (a city merges its blades: it makes the pole solid itself)
    };

    return S;
})();
