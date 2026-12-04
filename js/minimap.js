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

    return M;
})();
