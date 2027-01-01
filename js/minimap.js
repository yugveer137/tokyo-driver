// tokyo-driver1 v2 — top-down minimap: nearby roads, traffic, coins and the player, heading up.
window.Minimap = (function () {
    const M = { size: 200, range: 170 };
    let canvas, ctx, frame = 0;

    M.init = function () {
        canvas = document.getElementById('minimap');
        canvas.width = canvas.height = M.size;
        ctx = canvas.getContext('2d');
    };

    const widths = { freeway: 9, avenue: 6, street: 4, ramp: 4 };
    const colors = { freeway: '#cfd3d8', avenue: '#b9bec4', street: '#a4a9af', ramp: '#cfd3d8' };

    M.update = function (playerPos, yaw) {
        if (!ctx || frame++ % 3 !== 0) return;
        const S = M.size, c = S / 2, k = S / (2 * M.range);
        ctx.clearRect(0, 0, S, S);
        ctx.save();
        ctx.beginPath(); ctx.arc(c, c, c - 1, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = 'rgba(12, 18, 30, 0.85)'; ctx.fillRect(0, 0, S, S);
        // world -> map: translate to player, rotate so the car's heading points up, scale.
        // Both axes are turned over, not z alone: in this world the driver's right is -x when
        // he heads +z. With `scale(k, -k)` the map was a mirror image, right and left swapped,
        // and it turned the wrong way as the car turned, so the road ahead only pointed up on
        // the north-south freeways (the owner: "can you fix this map?", the city grid lying at
        // 45 degrees with the car on one of its streets).
        ctx.translate(c, c); ctx.rotate(yaw); ctx.scale(-k, -k);
        ctx.translate(-playerPos.x, -playerPos.z);
        // cities as faint blocks
        if (window.World) World.cities.forEach(city => {
            if (!city.loaded) return;
            ctx.save(); ctx.translate(city.center.x, city.center.z); ctx.rotate(-city.heading);
            ctx.fillStyle = 'rgba(90, 110, 140, 0.25)'; ctx.fillRect(-city.W / 2, -city.D / 2, city.W, city.D); ctx.restore();
        });
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // A city's streets are built a block at a time and stop short of every crossing, which
        // left a hole in the map at each one: the grid's whole lines go down first, under them.
        if (window.World) World.cities.forEach(city => {
            if (!city.loaded || Math.hypot(city.center.x - playerPos.x, city.center.z - playerPos.z) > city.radius + M.range * 1.5) return;
            const line = (a, b, type) => {
                ctx.strokeStyle = colors[type]; ctx.lineWidth = widths[type] / k;
                ctx.beginPath(); ctx.moveTo(a.x, a.z); ctx.lineTo(b.x, b.z); ctx.stroke();
            };
            for (let j = 0; j <= city.cols; j++) line(city.toWorld(city.streetX(j), city.streetZ(0)), city.toWorld(city.streetX(j), city.streetZ(city.rows)), j % 3 === 0 ? 'avenue' : 'street');
            for (let i = 0; i <= city.rows; i++) line(city.toWorld(city.streetX(0), city.streetZ(i)), city.toWorld(city.streetX(city.cols), city.streetZ(i)), i % 2 === 0 ? 'avenue' : 'street');
        });
        const r2 = (M.range * 1.3) ** 2;
        Road.all.forEach(road => {
            if (!Object.keys(road.chunks).length) return;
            ctx.strokeStyle = colors[road.type] || '#aaa'; ctx.lineWidth = (widths[road.type] || 4) / k;
            ctx.beginPath(); let drawing = false;
            const fr = road.frames, step = road.type === 'freeway' ? 2 : 1;
            for (let i = 0; i < fr.length; i += step) {
                const p = fr[i].p, dx = p.x - playerPos.x, dz = p.z - playerPos.z;
                if (dx * dx + dz * dz > r2) { drawing = false; continue; }
                if (!drawing) { ctx.moveTo(p.x, p.z); drawing = true; } else ctx.lineTo(p.x, p.z);
            }
            ctx.stroke();
        });
        // the way to the address set on the big map, along the roads (nav.js)
        const way = window.Nav && Nav.route;
        if (way && way.pts.length > 1) {
            // pink along the road you are on; from where the way leaves it by a ramp (way.turn),
            // yellow and thicker, with an arrowhead a little way down the ramp
            const turn = way.turn >= 0 ? way.turn : way.pts.length, stroke = (from, to, colour, width) => {
                if (to - from < 1) return;
                ctx.strokeStyle = colour; ctx.lineWidth = width / k;
                ctx.beginPath(); for (let i = from; i <= to; i++) { const q = way.pts[i]; if (i === from) ctx.moveTo(q.x, q.z); else ctx.lineTo(q.x, q.z); } ctx.stroke();
            };
            stroke(0, Math.min(turn, way.pts.length - 1), '#ff4fa3', 3.2);
            if (turn < way.pts.length - 1) {
                stroke(Math.max(0, turn - 1), way.pts.length - 1, '#ffd21e', 4.4);
                const i = Math.min(way.pts.length - 2, turn + 7), a = way.pts[i], b = way.pts[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
                const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, size = 9 / k;
                ctx.fillStyle = '#ffd21e'; ctx.strokeStyle = '#1a1200'; ctx.lineWidth = 1 / k;
                ctx.beginPath(); ctx.moveTo(a.x + ux * size, a.z + uz * size); ctx.lineTo(a.x - ux * size * 0.5 - uz * size * 0.7, a.z - uz * size * 0.5 + ux * size * 0.7); ctx.lineTo(a.x - ux * size * 0.5 + uz * size * 0.7, a.z - uz * size * 0.5 - ux * size * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
            }
        }
        // coins and traffic
        if (window.Game && Game.coinItems) { ctx.fillStyle = '#ffd21e'; Game.coinItems().forEach(m => { ctx.beginPath(); ctx.arc(m.position.x, m.position.z, 1.6 / k, 0, 6.3); ctx.fill(); }); }
        if (window.Traffic) { ctx.fillStyle = '#ff6a6a'; Traffic.cars.forEach(t => { ctx.beginPath(); ctx.arc(t.mesh.position.x, t.mesh.position.z, 1.8 / k, 0, 6.3); ctx.fill(); }); }
        ctx.restore();
        // The address set on the big map (SelfDrive.pin): the pink pin itself, or, when it lies
        // off this map, an arrowhead on the rim that way; how far it is goes along the bottom.
        // The line to it is the route above, laid along the roads: the first one ran straight
        // from the car to the pin, across the fields, and the owner wanted it on the freeway
        // (it is only drawn straight when there is no route).
        const pin = window.SelfDrive && SelfDrive.pin;
        if (pin) {
            const dx = pin.p.x - playerPos.x, dz = pin.p.z - playerPos.z, sn = Math.sin(yaw), cs = Math.cos(yaw);
            let x = k * (-cs * dx + sn * dz), y = k * (-sn * dx - cs * dz);            // (the same turn as the map itself)
            const far = Math.hypot(x, y), rim = c - 9, off = far > rim;
            if (off) { x *= rim / far; y *= rim / far; }
            ctx.save(); ctx.translate(c, c);
            if (!way) { ctx.strokeStyle = '#ff4fa3'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x, y); ctx.stroke(); }
            ctx.fillStyle = '#ff4fa3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
            if (off) {
                ctx.translate(x, y); ctx.rotate(Math.atan2(y, x));
                ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, 6); ctx.lineTo(-5, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
            } else { ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.3); ctx.fill(); ctx.stroke(); }
            ctx.restore();
            const m = Math.hypot(dx, dz), text = m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
            ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(c - 26, S - 44, 52, 15);            // (clear of the N when north is at the bottom)
            ctx.fillStyle = '#ff9fcb'; ctx.fillText(text, c, S - 36);
        }
        // An exit to take within a kilometre: a yellow turn sign on the map. The ramp runs along
        // the edge of the freeway for its first 200 m, further than this map shows, so the
        // line alone went straight up the road and the owner drove past the Bay Bridge.
        if (way && way.left != null && way.left < 1000) {
            const x = c + 8, y = 32;
            ctx.fillStyle = '#ffd21e'; ctx.strokeStyle = '#1a1200'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.rect(x, y, 58, 30); ctx.fill(); ctx.stroke();
            ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';                     // the bent arrow: up, then off to the right
            ctx.beginPath(); ctx.moveTo(x + 9, y + 25); ctx.lineTo(x + 9, y + 16); ctx.lineTo(x + 18, y + 7); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x + 11, y + 6); ctx.lineTo(x + 19, y + 6); ctx.lineTo(x + 19, y + 14); ctx.stroke();
            ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
            ctx.fillStyle = '#1a1200'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('EXIT', x + 40, y + 9); ctx.fillText(way.left < 450 ? 'NOW' : Math.round(way.left / 10) * 10 + ' m', x + 40, y + 21);
        }
        // player arrow (always centre, pointing up)
        ctx.save(); ctx.translate(c, c);
        ctx.fillStyle = '#7cf7a8'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
        // north: the N on the rim, on the side north lies (north is -z; it used to sit to the south), the letter upright
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('N', c - Math.sin(yaw) * (c - 12), c + Math.cos(yaw) * (c - 12));
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c, c, c - 1, 0, Math.PI * 2); ctx.stroke();
    };

    // The map on the car's own screens (car.js: the Map card and the full map screen). The owner
    // sent a picture of the kind of map he wanted there (Jan 2027): a dark navy panel with round
    // corners, the roads as quiet blue-purple lines, the way to the address as one bright
    // light-blue line, a white arrowhead for the car, parks in dark green and small dots.
    // It is drawn here, straight onto the screen's canvas, and not copied from the little map.
    // (x, y, w, h) is the panel, `range` the metres from the car to the panel's nearer edge.
    const NIGHT = { page: '#141b33', city: '#1a2340', park: '#1f5a3c', freeway: '#6f78c9', avenue: '#565f9f', street: '#434a80', ramp: '#6f78c9',
        way: '#62c8ff', car: '#ffffff', shop: '#a98bff', plug: '#58d68d' };
    const THICK = { freeway: 7, avenue: 4.5, street: 3, ramp: 3.5 };
    function panel(c, x, y, w, h, r) {
        c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    M.carMap = function (c, x, y, w, h, pos, yaw, range) {
        const k = Math.min(w, h) / (2 * range), cx = x + w / 2, cy = y + h * 0.62, t = Math.min(w, h) / 200;   // (t: line widths grow with the panel)
        const reach = Math.hypot(w, h) / k, r2 = reach * reach;
        c.save();
        panel(c, x, y, w, h, 16 * t); c.clip();
        c.fillStyle = NIGHT.page; c.fillRect(x, y, w, h);
        c.translate(cx, cy); c.rotate(yaw); c.scale(-k, -k); c.translate(-pos.x, -pos.z);      // (as the little map: heading up)
        c.lineCap = 'round'; c.lineJoin = 'round';
        const near = city => city.loaded && Math.hypot(city.center.x - pos.x, city.center.z - pos.z) < city.radius + reach;
        const cities = window.World ? World.cities.filter(near) : [];
        cities.forEach(city => {
            const quad = (x0, z0, x1, z1, colour) => {
                c.fillStyle = colour; c.beginPath();
                [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach((q, n) => { const p = city.toWorld(q[0], q[1]); if (n) c.lineTo(p.x, p.z); else c.moveTo(p.x, p.z); });
                c.closePath(); c.fill();
            };
            quad(city.streetX(0), city.streetZ(0), city.streetX(city.cols), city.streetZ(city.rows), NIGHT.city);
            (city.parks || []).forEach(p => { if (p[0] < city.cols && p[1] < city.rows) quad(city.streetX(p[0]), city.streetZ(p[1]), city.streetX(p[0] + 1), city.streetZ(p[1] + 1), NIGHT.park); });
            const line = (a, b, type) => { c.strokeStyle = NIGHT[type]; c.lineWidth = THICK[type] * t / k; c.beginPath(); c.moveTo(a.x, a.z); c.lineTo(b.x, b.z); c.stroke(); };
            for (let j = 0; j <= city.cols; j++) line(city.toWorld(city.streetX(j), city.streetZ(0)), city.toWorld(city.streetX(j), city.streetZ(city.rows)), j % 3 === 0 ? 'avenue' : 'street');
            for (let i = 0; i <= city.rows; i++) line(city.toWorld(city.streetX(0), city.streetZ(i)), city.toWorld(city.streetX(city.cols), city.streetZ(i)), i % 2 === 0 ? 'avenue' : 'street');
        });
        // streets first, the freeways on top
        ['street', 'avenue', 'ramp', 'freeway'].forEach(type => Road.all.forEach(road => {
            if (road.type !== type || !Object.keys(road.chunks).length) return;
            c.strokeStyle = NIGHT[type]; c.lineWidth = THICK[type] * t / k;
            c.beginPath(); let drawing = false;
            const fr = road.frames, step = type === 'freeway' ? 2 : 1;
            for (let i = 0; i < fr.length; i += step) {
                const p = fr[i].p, dx = p.x - pos.x, dz = p.z - pos.z;
                if (dx * dx + dz * dz > r2) { drawing = false; continue; }
                if (!drawing) { c.moveTo(p.x, p.z); drawing = true; } else c.lineTo(p.x, p.z);
            }
            c.stroke();
        }));
        // the way to the address (nav.js), one bright line along the roads; with no route yet,
        // a dotted line straight to the address
        const way = window.Nav && Nav.route, pin = window.SelfDrive && SelfDrive.pin;
        if (way && way.pts.length > 1) {
            c.strokeStyle = NIGHT.way; c.lineWidth = 5 * t / k;
            c.beginPath(); way.pts.forEach((q, n) => { if (n) c.lineTo(q.x, q.z); else c.moveTo(q.x, q.z); }); c.stroke();
        } else if (pin) {
            c.strokeStyle = NIGHT.way; c.lineWidth = 3 * t / k; c.setLineDash([8 * t / k, 8 * t / k]);
            c.beginPath(); c.moveTo(pos.x, pos.z); c.lineTo(pin.p.x, pin.p.z); c.stroke(); c.setLineDash([]);
        }
        // small dots: the shop doors purple, charging bays green, the other cars white
        const dot = (p, colour, size) => { const dx = p.x - pos.x, dz = p.z - pos.z; if (dx * dx + dz * dz > r2) return; c.fillStyle = colour; c.beginPath(); c.arc(p.x, p.z, size * t / k, 0, 6.3); c.fill(); };
        cities.forEach(city => (city.places || []).forEach((pl, n) => { if (n % 3 === 0 && pl.p) dot(pl.p, NIGHT.shop, 1.8); }));
        if (window.Battery && Battery.chargers) Battery.chargers.forEach(b => { if (b.bays && b.bays.length) dot(b.bays[0], NIGHT.plug, 2.6); });
        if (window.Traffic) Traffic.cars.forEach(tc => dot(tc.mesh.position, 'rgba(255,255,255,0.8)', 1.6));
        c.restore();

        // over the map, upright: the address, the distance to it and the car
        c.save(); panel(c, x, y, w, h, 16 * t); c.clip();
        if (pin) {
            const dx = pin.p.x - pos.x, dz = pin.p.z - pos.z, sn = Math.sin(yaw), cs = Math.cos(yaw);
            let px = cx + k * (-cs * dx + sn * dz), py = cy + k * (-sn * dx - cs * dz);
            const edge = 14 * t, off = px < x + edge || px > x + w - edge || py < y + edge || py > y + h - edge;
            if (off) {                                   // off the panel: an arrowhead on its edge, that way
                const ax = px - cx, ay = py - cy, f = Math.min((ax > 0 ? x + w - edge - cx : cx - x - edge) / Math.abs(ax || 1e-6), (ay > 0 ? y + h - edge - cy : cy - y - edge) / Math.abs(ay || 1e-6));
                px = cx + ax * f; py = cy + ay * f;
                c.save(); c.translate(px, py); c.rotate(Math.atan2(ay, ax)); c.fillStyle = NIGHT.way;
                c.beginPath(); c.moveTo(9 * t, 0); c.lineTo(-6 * t, 7 * t); c.lineTo(-6 * t, -7 * t); c.closePath(); c.fill(); c.restore();
            } else {
                c.fillStyle = NIGHT.way; c.beginPath(); c.arc(px, py, 8 * t, 0, 6.3); c.fill();
                c.fillStyle = '#fff'; c.beginPath(); c.arc(px, py, 3.4 * t, 0, 6.3); c.fill();
            }
            const m = Math.hypot(dx, dz), text = m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
            c.font = 'bold ' + Math.round(13 * t) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            const tw = c.measureText(text).width + 16 * t, ty = y + h - 16 * t;
            c.fillStyle = 'rgba(10,14,30,0.8)'; panel(c, x + w / 2 - tw / 2, ty - 10 * t, tw, 20 * t, 10 * t); c.fill();
            c.fillStyle = NIGHT.way; c.fillText(text, x + w / 2, ty);
        }
        c.translate(cx, cy); c.fillStyle = NIGHT.car; c.strokeStyle = 'rgba(10,14,30,0.9)'; c.lineWidth = 2 * t; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(0, -11 * t); c.lineTo(8 * t, 9 * t); c.lineTo(0, 4.5 * t); c.lineTo(-8 * t, 9 * t); c.closePath(); c.stroke(); c.fill();
        c.restore();
    };

    return M;
})();
