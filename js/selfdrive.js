// tokyo-driver1 v2 — the route map and self-drive.
// MAP opens a map of the whole route (both freeways, cities, train lines); click a city and
// you get its street map. Only the Waymo drives itself (its SELF DRIVE button opens the map):
// click a street corner and it goes there, following lanes, picking the road that gets
// closest to the destination at each junction, taking city exits, 200 mph on the freeway and
// braking for traffic. Any driving key cancels it.
window.SelfDrive = (function () {
    const S = { active: false, dest: null, road: null, dir: 1, laneIndex: 0, cross: null };
    let canvas, ctx;
    const W = 960, H = 420, PAD = 40;

    S.init = function () {
        canvas = document.getElementById('map-canvas');
        canvas.width = W; canvas.height = H;
        ctx = canvas.getContext('2d');
        canvas.addEventListener('click', onClick);
    };

    // ---------- map ----------
    // Two views. The overview is a plan of the whole Bay Area turned on its side so it fits the
    // wide canvas: north is to the left (the freeways run left to right, the way their exits
    // count), the Pacific along the top and the east bay along the bottom. Clicking a city opens
    // its street map, a top-down plan of the grid where a click picks the street corner to drive
    // to. Only the Waymo drives itself; the map is still there to look at.
    S.view = { kind: 'overview' };
    S.pick = null;                                                     // set by the Uber: a click on a city is handed to it instead of opening the street map
    // An address to drive to yourself (the owner asked: set an address on the map without the
    // car driving itself, and see it on the little map). The MAP button and M open the map to
    // set one: a click on a street corner, or on open ground for the nearest spot on a freeway,
    // puts a pin there (S.pin: { p, label }) and nothing more, whatever the car. The Waymo's
    // SELF DRIVE button opens the same map in 'drive' mode, where a click also drives there.
    // minimap.js shows the pin, or which way it lies and how far when it is off the little map.
    S.mode = 'pin'; S.pin = null;
    S.setPin = function (p, label, quiet) {
        S.pin = { p: new THREE.Vector3(p.x, p.y || 0, p.z), label: label || 'the spot you picked' };
        if (!quiet) UI.toast('Address set: ' + S.pin.label + '. Follow the pink pin on the little map.', 3500);
    };
    S.clearPin = function () { S.pin = null; };
    let hits = [];                                                     // city boxes on the overview, for clicks
    const MAP = { z0: -21600, z1: 53600,                               // (z -21600 and x -17200: I-80 runs east to Davis and then north to Truckee)
 x0: -17200, x1: 5100, top: 22, bottom: 36,     // the world rectangle shown, and the canvas margins
 zm: -7100, zShare: 0.14, zs: 29100, sShare: 0.24, xm: -5500, xShare: 0.8 };   // (zs: south of San Jose US-101 runs on to Los Angeles, squeezed too)
    // The plan is drawn at two scales: the Bay Area itself (z from zm, x down to xm) keeps most of
    // the canvas, as it had before I-80 was built, and the long road to Truckee beyond those two
    // lines is squeezed into the strip that is left (with one scale the bay's names ran together).
    const BAY = () => 1 - MAP.zShare - MAP.sShare;                   // the share of the width the Bay Area itself gets
    const fz = (z) => z < MAP.zm ? MAP.zShare * (z - MAP.z0) / (MAP.zm - MAP.z0) : z < MAP.zs ? MAP.zShare + BAY() * (z - MAP.zm) / (MAP.zs - MAP.zm) : 1 - MAP.sShare + MAP.sShare * (z - MAP.zs) / (MAP.z1 - MAP.zs);
    const fx = (x) => x > MAP.xm ? MAP.xShare * (MAP.x1 - x) / (MAP.x1 - MAP.xm) : MAP.xShare + (1 - MAP.xShare) * (MAP.xm - x) / (MAP.xm - MAP.x0);
    const mapX = (z) => PAD + fz(z) * (W - 2 * PAD);
    const mapY = (x) => MAP.top + fx(x) * (H - MAP.top - MAP.bottom);
    // (and back, from a spot on the canvas to the world)
    const worldZ = (mx) => { const f = (mx - PAD) / (W - 2 * PAD); return f < MAP.zShare ? MAP.z0 + f / MAP.zShare * (MAP.zm - MAP.z0) : f < 1 - MAP.sShare ? MAP.zm + (f - MAP.zShare) / BAY() * (MAP.zs - MAP.zm) : MAP.zs + (f - 1 + MAP.sShare) / MAP.sShare * (MAP.z1 - MAP.zs); };
    const worldX = (my) => { const f = (my - MAP.top) / (H - MAP.top - MAP.bottom); return f < MAP.xShare ? MAP.x1 - f / MAP.xShare * (MAP.x1 - MAP.xm) : MAP.xm - (f - MAP.xShare) / (1 - MAP.xShare) * (MAP.xm - MAP.x0); };
    const toMap = (p) => ({ x: mapX(p.z), y: mapY(p.x) });
    // a click on open ground means the nearest spot on a freeway (cities are caught before this)
    function fromMap(mx, my) {
        const p = new THREE.Vector3(worldX(my), 8, worldZ(mx));
        let best = null;
        World.freeways.forEach(fw => { const n = Road.nearest(fw, p); if (!best || n.dist < best.n.dist) best = { fw, n }; });
        return Road.at(best.fw, best.n.s, 0).p;
    }
    // Who can drive a car without you: the Waymo, and a driver you hired (driver.js), who
    // drives whatever car you are in. With her, an address set on the map is where she goes,
    // in either mode of the map.
    const isWaymo = () => !!(Car.data && Car.data.isWaymo);
    const hired = () => !!(window.Driver && Driver.hired() && Car.data && !Car.data.isUber);
    const canSelfDrive = () => isWaymo() || hired();
    const drives = () => canSelfDrive() && (S.mode === 'drive' || hired());
    const who = () => hired() && !isWaymo() ? Driver.name : null;
    S.showOverview = function () { S.view = { kind: 'overview' }; S.draw(); };
    S.showCity = function (city) { S.view = { kind: 'city', city }; S.draw(); };
    // GO HOME (the owner asked, Dec 2026): above the map, a button for every house you own,
    // side by side in a line. A click sets that house as the address, the spot in the street
    // outside it, as a click on the map would; the Waymo in 'drive' mode drives there too.
    function drawHomes() {
        const row = document.getElementById('map-homes'); if (!row) return;
        const homes = S.pick || !window.Shop || !Shop.homes ? [] : Shop.homes();     // (not while picking a city for an Uber)
        row.innerHTML = ''; row.style.display = homes.length ? 'flex' : 'none';
        if (!homes.length) return;
        const says = document.createElement('span'); says.textContent = homes.length > 1 ? 'GO HOME TO:' : 'GO HOME:'; row.appendChild(says);
        homes.forEach(h => {
            const b = document.createElement('button'); b.className = 'toggle-btn'; b.textContent = h.address + ', ' + h.cityName;
            b.onclick = () => {
                const label = 'home, ' + h.address + ', ' + h.cityName;
                UI.closeModals();
                const go = drives();
                S.setPin(h.spot, label, go);
                if (go) S.goTo(h.spot, { label });
            };
            row.appendChild(b);
        });
    }
    S.draw = function () {
        const title = document.getElementById('map-title'), back = document.getElementById('map-back');
        const stop = document.getElementById('map-cancel'); if (stop) stop.style.display = S.pick || !S.active ? 'none' : '';   // (picking a city for an Uber, or nothing self-driving: nothing to stop)
        const clear = document.getElementById('map-clear'); if (clear) clear.style.display = S.pin && !S.pick ? '' : 'none';
        drawHomes();
        if (S.view.kind === 'city') { drawCity(S.view.city); if (title) title.textContent = S.view.city.name.toUpperCase() + ' STREETS'; if (back) back.style.display = ''; return; }
        if (title) title.textContent = S.pick ? 'UBER: WHERE TO?' : drives() ? (who() ? who().toUpperCase() + ' DRIVES: WHERE TO?' : 'SELF DRIVE: WHERE TO?') : 'MAP'; if (back) back.style.display = 'none';
        drawOverview();
    };
    function drawOverview() {
        hits = [];
        ctx.fillStyle = '#16241a'; ctx.fillRect(0, 0, W, H);                              // land
        // water: the bay between US-101 and I-880, and the Pacific west of Highway 1
        ctx.fillStyle = '#143a5c';
        const bay = World.water;
        if (bay) ctx.fillRect(mapX(bay.z - bay.d / 2), mapY(bay.x + bay.w / 2), mapX(bay.z + bay.d / 2) - mapX(bay.z - bay.d / 2), mapY(bay.x - bay.w / 2) - mapY(bay.x + bay.w / 2));
        if (World.ocean) ctx.fillRect(0, 0, W, mapY(World.ocean.x0));
        ctx.fillStyle = '#5d8fb5'; ctx.font = 'italic 12px sans-serif'; ctx.textAlign = 'center';
        if (bay) ctx.fillText('San Francisco Bay', mapX(bay.z + 2500), mapY(bay.x) + 4);
        if (World.ocean) ctx.fillText('Pacific Ocean', W / 2, 15);
        // the country roads and the bay bridges, thin; then the freeways, thick, with their names
        const line = (pts, colour, width) => { ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath(); pts.forEach((q, k) => { const x = mapX(q[1]), y = mapY(q[0]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); };
        (World.connectors || []).forEach(k => line(k.points.map(q => [q[0], q[2]]), '#8f9aa6', 2));
        World.cities.forEach(c => {
            if (!c.bridge || !World.freeways[1]) return;
            const z = Road.at(c.fw, c.s + 2200, 0).p.z;                                    // (a bridge lies 2200 past its city, world.js BR.q)
            line([[0, z], [Road.at(World.freeways[1], Road.nearest(World.freeways[1], new THREE.Vector3(-2400, 8, z)).s, 0).p.x, z]], '#c9b98a', 2);
        });
        World.freeways.forEach(fw => {
            const pts = []; for (let k = 0; k < fw.frames.length; k += 20) pts.push([fw.frames[k].p.x, fw.frames[k].p.z]);
            const end = fw.frames[fw.frames.length - 1].p; pts.push([end.x, end.z]);
            line(pts, '#cfd3d8', 4);
            ctx.fillStyle = '#9ab'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
            // (a freeway that branches off another, I-80, is named at its far end: its start lies on the other road's line)
            // (and two that meet end to end, I-680 and Highway 236, each half way along)
            const mid = fw.frames[Math.floor(fw.frames.length / 2)].p;
            if (fw.joinEnd) ctx.fillText(fw.name, mapX(mid.z) - 30, mapY(mid.x) - 6);
            else if (fw.branch) ctx.fillText(fw.name, mapX(end.z) + 7, mapY(end.x) - 2);
            else ctx.fillText(fw.name, mapX(fw.frames[0].p.z) - 34, mapY(fw.frames[0].p.x) - 7);
        });
        // cities: box + name (click one for its street map)
        const names = [];                                                                 // where names already stand, so the next one can step clear
        World.cities.forEach(c => {
            const m = toMap(new THREE.Vector3(c.center.x, 0, c.center.z));
            const w = Math.max(14, mapX(c.center.z + c.D / 2) - mapX(c.center.z - c.D / 2)), h = Math.max(10, mapY(c.center.x - c.W / 2) - mapY(c.center.x + c.W / 2));
            ctx.fillStyle = c.loaded ? 'rgba(124,247,168,0.35)' : 'rgba(120,140,170,0.45)';
            ctx.fillRect(m.x - w / 2, m.y - h / 2, w, h);
            ctx.strokeStyle = '#7cf7a8'; ctx.lineWidth = 1; ctx.strokeRect(m.x - w / 2, m.y - h / 2, w, h);
            // (the name goes on the side away from the city's freeway, where there is room)
            const above = c.center.x > Road.nearest(c.fw, new THREE.Vector3(c.center.x, 8, c.center.z)).frame.p.x;
            ctx.fillStyle = '#fff'; ctx.font = (c.town ? '10px' : 'bold 12px') + ' sans-serif'; ctx.textAlign = 'center';
            // (a name that would run into one already written goes a line further out)
            const half = ctx.measureText(c.name).width / 2 + 2;
            let ny = above ? m.y - h / 2 - 4 : m.y + h / 2 + 12;
            for (let n = 0; n < 2 && names.some(q => Math.abs(q.y - ny) < 10 && Math.abs(q.x - m.x) < q.half + half); n++) ny += above ? -11 : 11;
            names.push({ x: m.x, y: ny, half });
            ctx.fillText(c.name, m.x, ny);
            hits.push({ city: c, x0: m.x - w / 2 - 6, x1: m.x + w / 2 + 6, y0: m.y - h / 2 - 6, y1: m.y + h / 2 + 6 });
        });
        // the Tech Museum beside Highway 236: an orange square (click it to set it as the address)
        if (World.museum) {
            const mu = World.museum, m = toMap(new THREE.Vector3(mu.x, 0, mu.z));
            ctx.fillStyle = '#ff7a1a'; ctx.fillRect(m.x - 5, m.y - 5, 10, 10); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(m.x - 5, m.y - 5, 10, 10);
            ctx.fillStyle = '#ffd9b8'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(mu.name, m.x, m.y + 17);       // (under it: the freeway's name is above)
            hits.push({ museum: mu, x0: m.x - 30, x1: m.x + 30, y0: m.y - 9, y1: m.y + 21 });
        }
        if (window.Airport) Airport.onMap(ctx, toMap, hits);                  // San Francisco Airport and its road
        // player
        if (Car.body) {
            const m = toMap(Car.body.position);
            ctx.fillStyle = '#7cf7a8'; ctx.beginPath(); ctx.arc(m.x, m.y, 6, 0, 6.3); ctx.fill();
            ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
        }
        if (S.dest) drawCross(toMap(S.dest));
        if (S.pin) drawPin(ctx, toMap(S.pin.p));
        ctx.fillStyle = '#9ab'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(S.pick ? 'North is left. Click the city you want a ride to.' : drives() ? 'North is left. Click a city for its street map, or near a freeway to ' + (who() ? 'have ' + who() + ' drive you there.' : 'self-drive there.') : 'North is left. Click a city for its street map and set an address there, or click near a freeway.', PAD, H - 12);
    }
    // the address pin: pink, ringed in white
    function drawPin(ctx, m) {
        ctx.fillStyle = '#ff4fa3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, 6.3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(m.x, m.y, 2.2, 0, 6.3); ctx.fill();
    }
    function drawCross(m) {
        ctx.strokeStyle = '#ff5d7a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(m.x - 7, m.y - 7); ctx.lineTo(m.x + 7, m.y + 7); ctx.moveTo(m.x + 7, m.y - 7); ctx.lineTo(m.x - 7, m.y + 7); ctx.stroke();
    }
    // ---- the street map of one city ----
    // Local x runs across the grid toward the freeway (right), local z along it (down). The map
    // shows the grid, the frontage road, the rails and station, and the freeway at the edge.
    const FRONT_LX = (c) => c.W / 2 + 34;                              // the frontage road's local x (see World.loadCityRoads)
    // g = the canvas to draw on: {ctx, W, H, PAD} (the big map by default; the robbery side map is small)
    function cityScale(c, g) {
        const lx0 = -c.W / 2 - 30, lx1 = FRONT_LX(c) + 60, lz0 = -c.D / 2 - 90, lz1 = c.D / 2 + 90;
        const k = Math.min((g.W - 2 * g.PAD) / (lx1 - lx0), (g.H - 2 * g.PAD) / (lz1 - lz0));
        const ox = g.PAD + ((g.W - 2 * g.PAD) - (lx1 - lx0) * k) / 2 - lx0 * k, oz = g.PAD + ((g.H - 2 * g.PAD) - (lz1 - lz0) * k) / 2 - lz0 * k;
        return { k, toX: (lx) => ox + lx * k, toZ: (lz) => oz + lz * k, fromX: (x) => (x - ox) / k, fromZ: (y) => (y - oz) / k };
    }
    const mainG = () => ({ ctx, W, H, PAD });
    function drawCity(c, g, extras) {
        g = g || mainG(); extras = extras || {};
        const ctx = g.ctx, W = g.W, H = g.H, PAD = g.PAD, small = g.W < 400;
        const m = cityScale(c, g), ns = c.streets.ns, ew = c.streets.ew;
        ctx.fillStyle = '#0f1522'; ctx.fillRect(0, 0, W, H);
        // blocks (parks green)
        for (let j = 0; j < c.cols; j++) for (let i = 0; i < c.rows; i++) {
            const park = (c.parks || []).some(p => p[0] === j && p[1] === i);
            ctx.fillStyle = park ? '#1f5a35' : '#202a3a';
            const x = m.toX(c.streetX(j) + c.street / 2), y = m.toZ(c.streetZ(i) + c.street / 2);
            ctx.fillRect(x, y, c.block * m.k, c.block * m.k);
        }
        // streets with their names: north-south (vertical) then east-west (horizontal)
        ctx.lineCap = 'round';
        for (let j = 0; j <= c.cols; j++) {
            const x = m.toX(c.streetX(j)), avenue = j % 3 === 0;
            ctx.strokeStyle = avenue ? '#cfd3d8' : '#8a93a3'; ctx.lineWidth = Math.max(2, c.street * m.k * (avenue ? 0.8 : 0.55));
            ctx.beginPath(); ctx.moveTo(x, m.toZ(c.streetZ(0))); ctx.lineTo(x, m.toZ(c.streetZ(c.rows))); ctx.stroke();
            if (!small) { ctx.save(); ctx.translate(x, m.toZ(c.streetZ(0)) - 6); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#dfe6f0'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(ns[j % ns.length], 0, 4); ctx.restore(); }
        }
        for (let i = 0; i <= c.rows; i++) {
            const y = m.toZ(c.streetZ(i));
            ctx.strokeStyle = '#8a93a3'; ctx.lineWidth = Math.max(2, c.street * m.k * 0.55);
            ctx.beginPath(); ctx.moveTo(m.toX(c.streetX(0)), y); ctx.lineTo(m.toX(c.streetX(c.cols)), y); ctx.stroke();
            if (!small) { ctx.fillStyle = '#dfe6f0'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'right'; ctx.fillText(ew[i % ew.length], m.toX(c.streetX(0)) - 8, y + 4); }
        }
        // the frontage road, its stubs to the grid, the rails + station, and the freeway
        const fx = m.toX(FRONT_LX(c));
        ctx.strokeStyle = '#cfd3d8'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(fx, m.toZ(-c.D / 2 - 40)); ctx.lineTo(fx, m.toZ(c.D / 2 + 40)); ctx.stroke();
        ctx.lineWidth = 2; for (let i = 0; i <= c.rows; i += 2) { const y = m.toZ(c.streetZ(i)); ctx.beginPath(); ctx.moveTo(m.toX(c.streetX(c.cols)), y); ctx.lineTo(fx, y); ctx.stroke(); }
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#6b6257'; ctx.lineWidth = 1.5;
        [FRONT_LX(c) - 12, FRONT_LX(c) - 26].forEach(lx => { const x = m.toX(lx); ctx.beginPath(); ctx.moveTo(x, m.toZ(-c.D / 2 - 50)); ctx.lineTo(x, m.toZ(c.D / 2 + 50)); ctx.stroke(); });
        ctx.setLineDash([]);
        ctx.fillStyle = '#3fa9ff'; ctx.fillRect(m.toX(FRONT_LX(c) - 22) - 3, m.toZ(-32), 6, 64 * m.k);
        if (!small) { ctx.fillStyle = '#9fd3ff'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('STATION', m.toX(FRONT_LX(c) - 19), m.toZ(40)); }
        const wx = m.toX(FRONT_LX(c) + 48);
        ctx.strokeStyle = '#e8ecf0'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(wx, PAD / 2); ctx.lineTo(wx, H - PAD / 2); ctx.stroke();
        ctx.save(); ctx.translate(wx + 14, H / 2); ctx.rotate(Math.PI / 2); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(c.fw.name, 0, 0); ctx.restore();
        if (!small) { ctx.save(); ctx.translate(fx + 12, H / 2); ctx.rotate(Math.PI / 2); ctx.fillStyle = '#cfd3d8'; ctx.font = '10px sans-serif'; ctx.fillText('Frontage Rd', 0, 0); ctx.restore(); }
        // landmark, player, destination
        ctx.fillStyle = '#ffd21e'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', m.toX(c.lmX), m.toZ(c.lmZ) + 5);
        if (Car.body) { const l = c.toLocal(Car.body.position.x, Car.body.position.z); if (Math.abs(l.lx) < c.W + 200 && Math.abs(l.lz) < c.D + 200) { ctx.fillStyle = '#7cf7a8'; ctx.beginPath(); ctx.arc(m.toX(l.lx), m.toZ(l.lz), 6, 0, 6.3); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke(); } }
        if (S.dest && !small) { const l = c.toLocal(S.dest.x, S.dest.z); if (Math.abs(l.lx) < c.W + 200 && Math.abs(l.lz) < c.D + 200) drawCross({ x: m.toX(l.lx), y: m.toZ(l.lz) }); }
        if (S.pin && !small) { const l = c.toLocal(S.pin.p.x, S.pin.p.z); if (Math.abs(l.lx) < c.W + 200 && Math.abs(l.lz) < c.D + 200) drawPin(ctx, { x: m.toX(l.lx), y: m.toZ(l.lz) }); }
        // extra marks (robbery houses): dots, the highlighted one with a ring
        (extras.marks || []).forEach(mk => {
            const l = c.toLocal(mk.p.x, mk.p.z), x = m.toX(l.lx), y = m.toZ(l.lz);
            if (mk.police) {                                                   // the police station: a blue square with a P
                ctx.fillStyle = mk.color || '#3fa9ff'; ctx.fillRect(x - 7, y - 7, 14, 14);
                ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('P', x, y + 4);
            } else { ctx.fillStyle = mk.color || '#ff5a3c'; ctx.beginPath(); ctx.arc(x, y, mk.big ? 6 : 4, 0, 6.3); ctx.fill(); }
            if (mk.highlight) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.3); ctx.stroke(); }
        });
        if (!small) {
            ctx.fillStyle = '#9ab'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
            ctx.fillText(S.pick ? 'Click the street corner you want the Uber to take you to.' : drives() ? 'Click a street corner and ' + (who() || 'the Waymo') + ' drives there.' : 'Click a street corner to set your address. You drive there yourself: the little map shows the way.', PAD, H - 12);
        }
    }
    // draw a city's street map on any canvas (the robbery side map)
    S.drawCityTo = function (cv, city, extras) {
        const g = { ctx: cv.getContext('2d'), W: cv.width, H: cv.height, PAD: 10 };
        drawCity(city, g, extras);
    };
    S.addressAt = (c, lx, lz) => addressAt(c, lx, lz);
    // the nearest street corner to a local point, as an address
    function addressAt(c, lx, lz) {
        const j = Math.max(0, Math.min(c.cols, Math.round((lx + c.W / 2) / c.pitch))), i = Math.max(0, Math.min(c.rows, Math.round((lz + c.D / 2) / c.pitch)));
        if (lx > c.W / 2 + 20) return { lx: FRONT_LX(c), lz: Math.max(-c.D / 2, Math.min(c.D / 2, lz)), name: 'the frontage road' };
        return { lx: c.streetX(j), lz: c.streetZ(i), name: c.streets.ns[j % c.streets.ns.length] + ' & ' + c.streets.ew[i % c.streets.ew.length] };
    }
    function onClick(e) {
        const r = canvas.getBoundingClientRect();
        const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
        if (S.view.kind === 'overview') {
            const hit = hits.find(h => mx >= h.x0 && mx <= h.x1 && my >= h.y0 && my <= h.y1);
            if (S.pick) { if (hit && hit.city) S.showCity(hit.city); else if (hit && hit.airport) S.pick(World.cities.find(c => c.id === hit.airport.town), hit.airport.gate.clone(), hit.airport.name); else UI.toast('Click a city on the map', 2000); return; }
            if (hit && hit.airport) {                                          // San Francisco Airport: the address is on Airport Blvd, by the terminals
                UI.closeModals();
                const go = drives(), label = hit.airport.name;
                S.setPin(hit.airport.gate.clone(), label, go);
                if (go) S.goTo(hit.airport.gate.clone(), { label });
                return;
            }
            if (hit && hit.museum) {                                           // the Tech Museum: the address is Museum Way, by its car park
                UI.closeModals();
                const go = drives(), label = 'the Tech Museum';
                S.setPin(hit.museum.gate.clone(), label, go);
                if (go) S.goTo(hit.museum.gate.clone(), { label });
                return;
            }
            if (hit) { S.showCity(hit.city); return; }
            const spot = fromMap(mx, my), fw = World.freewayAt ? World.freewayAt(spot).fw : null;
            UI.closeModals();
            const go = drives(), label = fw ? fw.name : 'the freeway';
            S.setPin(spot, label, go);
            if (go) S.goTo(spot, { label });
            return;
        }
        const c = S.view.city, m = cityScale(c, mainG());
        const a = addressAt(c, m.fromX(mx), m.fromZ(my)), spot = c.toWorld(a.lx, a.lz), label = a.name + ', ' + c.name;
        if (S.pick) { S.pick(c, new THREE.Vector3(spot.x, Terrain.height(spot.x, spot.z), spot.z), label); return; }   // (where the Uber is to take you)
        UI.closeModals();
        const go = drives();
        S.setPin(spot, label, go);
        if (go) S.goTo(spot, { label });
    }

    // ---------- self-drive ----------
    S.goTo = function (point, opts) {
        S.offRoad = null;                                                  // (a new trip: the aim across the road starts from where the car is)
        opts = opts || {};
        // (to or from an airport: by the start of its road first, then on: airport.js)
        const leg = window.Airport && !opts.tow ? Airport.leg(Car.body.position, point) : null;
        if (leg) {
            const goal = point, then = Object.assign({}, opts, { quiet: true });
            point = leg; opts = Object.assign({}, opts, { onArrive: () => S.goTo(goal, then) });
        }
        if (!opts.tow && !opts.ride && !opts.wife && !canSelfDrive()) {   // (opts.wife: your girlfriend or wife is driving, marry.js)
        UI.toast('Only the Waymo drives itself — pick it in the GARAGE', 3000); return; }   // (opts.ride: an Uber's driver is driving, see uber.js)
        if (!opts.tow && !opts.ride && !opts.wife && who()) opts = Object.assign({ top: Driver.TOP, who: who() }, opts);   // (a hired driver at the wheel: her speed, her words)
        // snap to the nearest built road
        let best = null, bd = Infinity;
        Road.all.forEach(r => { if (!Object.keys(r.chunks).length) return; const n = Road.nearest(r, point); if (n.dist < bd) { bd = n.dist; best = { r, n }; } });
        S.dest = best ? best.n.frame.p.clone() : point.clone();
        S.destRoad = best ? best.r : null;
        // a point inside a city whose streets are not built yet would snap onto the freeway;
        // keep the city as the goal and snap again once its streets exist
        // (a point in a city whose streets are not built yet: the nearest built road may be the
        // freeway, or a bridge ramp a mile off, so the city stays the goal until its streets exist)
        S.destCity = null;
        const city = World.cities.find(c => Math.hypot(c.center.x - point.x, c.center.z - point.z) < c.radius + 60);
        if (city && !(best && bd < 60 && (city.roads.indexOf(best.r) !== -1 || best.r.toAirport))) { S.destCity = city; S.dest = point.clone(); S.destRoad = null; S.target = point.clone(); }
        // (the Tech Museum is built only when you are near, as a city is, and its road runs 48 m
        // from Highway 236: an address there stays the goal until Museum Way exists, or the trip
        // ended on the freeway beside it)
        const mu = World.museum;
        if (!S.destCity && mu && Math.hypot(mu.x - point.x, mu.z - point.z) < 220 && !(best && bd < 60 && mu.roads.indexOf(best.r) !== -1)) { S.destCity = mu; S.dest = point.clone(); S.destRoad = null; S.target = point.clone(); }
        // (a point out on the other freeway, unbuilt yet: keep it as the goal and snap once a road is built within 60 m)
        S.farSnap = !S.destCity && (!best || bd > 100);
        if (S.farSnap) { S.dest = point.clone(); S.destRoad = null; S.target = point.clone(); }
        S.active = true; S.cross = null; S.opts = opts; S.lastTow = null; S.kinRoad = null; S.roaming = false;
        S.stuck = 0; S.turn = null; S.flipTurn = false; S.real = null;      // (a fresh trip: the last one's stuck timer and turn are gone)
        const cur = nearestRoad(Car.body.position);
        S.road = cur.r; S.dir = headingDir(cur.r, cur.n);
        S.laneIndex = S.road.lanes.filter(l => l.dir === S.dir).length - 1;
        const km = Real.say(Real.dist(Car.body.position, S.dest));
        if (opts.quiet) return;
        if (opts.who) UI.toast(opts.who + ': "On our way' + (opts.label ? ' to ' + opts.label : '') + '." ' + km + '. Touch the wheel to drive yourself.', 4000);
        else UI.toast('Self-drive on' + (opts.label ? ' to ' + opts.label : '') + ' — ' + km + '. Touch the wheel to cancel.', 3500);
    };
    S.cancel = function (quiet) {
        if (!S.active) return;
        const driver = S.opts && S.opts.who;
        S.active = false; Car.assistSteer = null; Car.cruise = null; Car.autoBrake = false; Car.assistReverse = false; S.turn = null; S.flipTurn = false; S.farSnap = false;
        if (!quiet) UI.toast(driver ? driver + ': "The wheel is yours."' : 'Self-drive off');
    };
    function nearestRoad(pos) {
        let best = null, bd = Infinity;
        Road.all.forEach(r => { if (!Object.keys(r.chunks).length) return; const n = Road.nearest(r, pos); if (n.dist < bd) { bd = n.dist; best = { r, n }; } });
        // a ramp's shared stretch (an exit's first 150 m, an on-ramp's last 320 m) runs inside
        // the freeway's corridor, so a car in the outer lane is "nearest" to it: while we are on
        // the freeway count that as the freeway, unless we deliberately turned onto the ramp
        if (best && best.r.type === 'ramp' && best.r !== S.road && best.r.from) {
            const shared = (best.r.isExit && best.n.s < 150) || (best.r.isOnramp && best.n.s > best.r.length - 320);
            if (shared) { const nf = Road.nearest(best.r.from, pos); if (nf.dist < best.r.from.width * 0.6) best = { r: best.r.from, n: nf }; }
        }
        return best;
    }
    // how squarely the car points along the road (1 = dead ahead in our direction)
    function alignedWith(n) {
        const yaw = Car.yaw();
        return (Math.sin(yaw) * n.frame.tan.x + Math.cos(yaw) * n.frame.tan.z) * S.dir;
    }
    function headingDir(road, n) {
        const yaw = Car.yaw(), fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        return fwd.dot(n.frame.tan) >= 0 || !road.typeDef.twoWay ? 1 : -1;
    }
    // the city the destination is in (or nearest to, within its plateau)
    // I-80, I-680 and Highway 236 hang off other freeways (`branch`), and I-680 with its town,
    // San Ramon, runs on into Highway 236 (`joinEnd`): together a road from the top of the bay
    // (Highway 256) round to I-880 south of Hayward, with nothing else on the way. By straight
    // lines, which is how everything here judges a road, the way out of it is often the wrong
    // way: Oakland lies south of San Ramon and the start of I-680 north of it, and the car made
    // for the far end of the frontage road and stuck there. So while the car is on I-680 or
    // Highway 236 or in San Ramon and the address is not, the goal is a stand-in: a spot on the
    // freeway beyond one end of the two, a mile past the interchange the way their lanes run
    // onto it. Up on a deck that is the end the car is heading for (there is no turning round up
    // there); in the town it is the end with the shorter way through it to the address.
    function wayOut(pos, dest) {
        const at = World.freewayAt(pos), fw = at.fw, b = fw && fw.branch;
        if (!b || at.n.dist > 900 || !(fw.cities.length || fw.joinEnd)) return null;
        const to = World.freewayAt(dest);
        if (to.n.dist < 900 && (to.fw === fw || to.fw === fw.joinEnd)) return null;       // the address is on these roads or in the town
        if (to.fw === b.from && to.n.dist < 60 && !b.flip && to.n.s > b.s) return null;     // (or further up the road this one left, which its other exit serves)
        const past = (f) => { const r = f.branch.from; return Road.at(r, Math.max(0, Math.min(r.length, f.branch.s + (f.branch.flip ? 1500 : -1500))), 0).p; };
        const mine = past(fw), other = fw.joinEnd;
        if (!other) return mine;
        const far = past(other), f = at.n.frame;
        if (at.n.dist < fw.halfW && Math.abs(pos.y - f.p.y) < 4) {
            const yaw = Car.yaw();
            return Math.sin(yaw) * f.tan.x + Math.cos(yaw) * f.tan.z < 0 ? mine : far;
        }
        return at.n.s + mine.distanceTo(dest) <= (fw.length - at.n.s) + other.length + far.distanceTo(dest) ? mine : far;
    }
    S.wayOut = wayOut;                                                    // (uber.js picks its on-ramp by it)
    function destCity() {
        let best = null, bd = Infinity;
        World.cities.forEach(c => { const d = Math.hypot(c.center.x - S.dest.x, c.center.z - S.dest.z); if (d < c.radius + 150 && d < bd) { bd = d; best = c; } });
        return best;
    }
    // The U-turn loops sit at city.s + 1500 (leaving the forward carriageway) and city.s + 2400
    // (leaving the other one). Pick the first one ahead of us that leaves the exit ahead of us
    // afterwards; if we are heading the right way but have passed the exit, any loop will do
    // (the next call plans the second one).
    function chooseUturn(fw, s, dir, want) {
        // the loops that actually exist on this freeway (their link sits 40 m before the loop's s);
        // a city with a bridge interchange has no return loop, so a fixed list planned loops that
        // were never built
        const cands = Traffic.links.filter(l => l.from === fw && l.to.isUturn).map(l => ({ s: l.sFrom + l.fromDir * 40, fromDir: l.fromDir }));
        // (a loop is still "ahead" until we are 20 m from it: its link sits 40 m before u.s)
        const ahead = cands.filter(u => u.fromDir === dir && (dir === 1 ? u.s > s + 20 : u.s < s - 20)).sort((a, b) => dir === 1 ? a.s - b.s : b.s - a.s);
        if (dir !== want.dir) return ahead.find(u => want.dir === -1 ? u.s > want.s + 50 : u.s < want.s - 50) || null;   // (a city's own loop at s+1300 leads back to its exit at s+1200)
        return ahead[0] || null;
    }
    // A freeway that hangs off another one (`branch`: I-80, I-680, Highway 236) leads somewhere
    // only when the address is on it, in its town, on a freeway that hangs off it in turn, or on
    // the one that runs on from its end. Judged by straight lines I-680, which runs south toward Oakland and stops, was
    // the best way from I-80 to Oakland, and the car turned off for it.
    const NOWHERE = new THREE.Vector3(1e7, 0, 1e7);
    let realm = { p: null };
    function inRealm(fw) {
        // (the freeway the address is by, the one that runs on from its end, and every freeway those two hang off)
        if (realm.p !== S.dest) {
            const at = World.freewayAt(S.dest); realm = { p: S.dest, fws: [] };
            if (at.n.dist < 900) [at.fw, at.fw.joinEnd].forEach(g => { for (let f = g; f; f = f.branch && f.branch.from) realm.fws.push(f); });
        }
        return realm.fws.indexOf(fw) !== -1;
    }
    // where the freeway the address is up leaves `road` for traffic going `dir`, when that is within 6 km ahead
    function sideExit(road, s, dir) {
        let best = null;
        (World.forks || []).forEach(k => {
            if (k.fw !== road || !inRealm(k.to)) return;
            const sx = k.to.branch.exit[dir], ahead = sx === undefined ? -1 : (sx - s) * dir;
            if (ahead > 60 && ahead < 6000 && (best === null || ahead < (best - s) * dir)) best = sx;
        });
        return best;
    }
    // where an exit leads: a ramp onto another freeway (a bridge) counts as the point 1.5 km along
    // it in the merge direction (the two ramps at a bridge end finish side by side, only their
    // freeways point different ways), any other ramp as its end
    function leadsTo(l) {
        const j = joinOf(l.to, l.from);
        if (j && j.fw.branch && !inRealm(j.fw)) return NOWHERE;
        return j ? Road.at(j.fw, Math.max(0, Math.min(j.fw.length, j.s + j.dir * 1500)), 0).p : Road.at(l.to, l.to.length, 0).p;
    }
    // the freeway a ramp joins at its end, and where and which way: through a traffic link, or
    // (the bridge exits) just by running into the freeway's deck
    function joinOf(ramp, from, depth) {
        const merge = Traffic.links.find(m => m.from === ramp && m.to.type === 'freeway');
        if (merge) return { fw: merge.to, s: merge.sTo, dir: merge.toDir };
        // (roads never move: a join once found is kept; a miss is looked for again after 2 s, in
        // case the freeway it meets is still to be built)
        if (ramp._sdJoin) return ramp._sdJoin;
        const now = performance.now(); if (ramp._sdMiss && now - ramp._sdMiss < 2000) return null;
        const e = Road.at(ramp, ramp.length, 0);
        let best = null;
        Road.all.forEach(f => {
            if (f.type !== 'freeway' || f === from) return;
            const n = Road.nearest(f, e.p);
            if (n.dist < 25 && Math.abs(n.frame.p.y - e.p.y) < 4 && (!best || n.dist < best.n.dist)) best = { f, n };
        });
        if (best) return (ramp._sdJoin = { fw: best.f, s: best.n.s, dir: e.tan.dot(best.n.frame.tan) >= 0 ? 1 : -1 });
        // a ramp that ends where another begins (a bridge's ground-level exit runs on into an
        // on-ramp): follow the chain to the freeway it finally joins
        if ((depth || 0) < 3) {
            // (the nearest ramp starting within 80 m at the same height: the deck-level ramp
            // right beside a ground-level one is not its continuation)
            let next = null, nd = 80;
            Road.all.forEach(r => {
                if (r.type !== 'ramp' || r === ramp) return;
                const p0 = Road.at(r, 0, 0).p, d = p0.distanceTo(e.p);
                if (d < nd && Math.abs(p0.y - e.p.y) < 7) { nd = d; next = r; }   // (ground ramps dip under the freeway: a few metres apart; the deck is 14+ above)
            });
            const j = next && joinOf(next, from, (depth || 0) + 1);
            if (j) return (ramp._sdJoin = j);
        }
        ramp._sdMiss = now; return null;
    }
    // how close joining freeway `fw` at `s` heading `dir` can get us: the best of driving on 4 km
    // and any exit in those 4 km (a straight line from the ramp's end would send us the wrong way
    // when the way to the destination is a bridge further along)
    function viaBest(fw, s, dir) {
        const end = Math.max(0, Math.min(fw.length, s + dir * 4000));
        let best = { d: Road.at(fw, end, 0).p.distanceTo(S.dest), s: end };
        // (a dead-end freeway: driving on down it gets nowhere unless the address is there, and
        // driving back up it comes out on the road it left, 1.5 km past the interchange)
        const b = fw.branch;
        if (b && dir === 1 && !fw.joinEnd && !inRealm(fw)) best.d = Infinity;
        if (b && dir === -1 && s < 4000) { const d = Road.at(b.from, Math.max(0, Math.min(b.from.length, b.s + (b.flip ? 1940 : -1940))), 0).p.distanceTo(S.dest); if (d < best.d) best = { d, s: 0 }; }
        Traffic.links.forEach(l => {
            if (l.from !== fw || !l.to.isExit || l.to.isUturn || l.fromDir !== dir) return;
            const ahead = (l.sFrom - s) * dir; if (ahead < 0 || ahead > 4000) return;
            const d = leadsTo(l).distanceTo(S.dest);
            if (d < best.d) best = { d, s: l.sFrom };
        });
        return best;
    }
    function viaScore(fw, s, dir) { return viaBest(fw, s, dir).d; }
    // A city exit gets us to a destination on another freeway only if country roads lead on
    // from that city to it (World.connectors): CA-92 runs from San Mateo to I-280 and on to
    // Highway 1, but nothing crosses the bay except the bridges.
    function byLand(ramp) {
        const dest = destCity();
        if (!dest || !World.connectors || !S.road.cities) return false;
        const end = Road.at(ramp, ramp.length, 0).p, gap = (c) => Math.hypot(c.center.x - end.x, c.center.z - end.z);
        const here = S.road.cities.reduce((a, c) => !a || gap(c) < gap(a) ? c : a, null);
        if (!here) return false;
        const seen = new Set([here]), queue = [here];
        while (queue.length) {
            const c = queue.shift();
            if (c.fw === dest.fw) return true;                                  // (once on its freeway, the freeway does the rest)
            World.connectors.forEach(k => { const o = k.from === c ? k.to : k.to === c ? k.from : null; if (o && !seen.has(o)) { seen.add(o); queue.push(o); } });
        }
        return false;
    }
    S._dbg = { viaBest, leadsTo, joinOf, rampScore };                       // (console access for testing routes)
    // an on-ramp's worth: by what its freeway reaches, else by its own end
    function rampScore(o) {
        const j = joinOf(o, null);
        return j ? viaScore(j.fw, j.s, j.dir) : Road.at(o, o.length, 0).p.distanceTo(S.dest);
    }
    // the index (among the lanes going our way) of the lane nearest the car
    function nearestLane(road, dir, pos) {
        const n = Road.nearest(road, pos), ls = road.lanes.filter(l => l.dir === dir);
        let best = 0, bd = Infinity;
        ls.forEach((l, k) => { const p = Road.at(road, n.s, l.offset).p, d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d < bd) { bd = d; best = k; } });
        return best;
    }
    // a loop more than 2.5 km off is not worth it: the next exit and a turn on the frontage road is quicker
    // The lane to take on a road just turned onto: the one asked for, unless road works shut it
    // within the first 70 m. Downtown a site starts 12 m into its block, in the lane by the
    // median, which is the lane a turn ends in: the Uber drove straight into the barrier.
    function openLane(road, dir, index) {
        const ours = road.lanes.filter(l => l.dir === dir);
        if (ours.length < 2 || !window.Roadworks) return index;
        const from = dir === 1 ? 0 : road.length;
        const shut = (i) => Roadworks.closed(road, dir, ours[i].index, from, 70);
        index = Math.min(index, ours.length - 1);
        if (!shut(index)) return index;
        for (let i = 0; i < ours.length; i++) if (!shut(i)) return i;
        return index;
    }
    function nearLoop(u, s) { return u && Math.abs(u.s - s) < 2500 ? u : null; }
    function laneOf(road, dir, idx) { const ls = road.lanes.filter(l => l.dir === dir); return ls[Math.min(idx, ls.length - 1)] || road.lanes[0]; }
    // Cars that are counted on another road but are in fact on ours: one leaving by an exit, or
    // joining from a ramp, belongs to the ramp while it still (or already) drives along our outer
    // lane. Looking only at the cars of its own road, self-drive ran into the back of them at
    // 200 mph. Each such car within 260 m is placed along our road (its frames are evenly spaced,
    // so only the stretch beside the car is searched) and given the lane it is in, if any.
    function strays(n, pos, ours) {
        const out = [], f = S.road.frames;
        if (!f || f.length < 2) return out;
        const last = f.length - 1, step = S.road.length / last, mid = Math.round(n.s / step);
        if (f[mid] !== n.frame) return out;                                // (the road has just changed under us: n is the old road's for this one frame)
        const self = (pos.x - n.frame.p.x) * n.frame.tan.x + (pos.z - n.frame.p.z) * n.frame.tan.z;      // (n.s is only as fine as the frames)
        Traffic.cars.forEach(c => {
            if (c.road === S.road || !c.mesh) return;
            const q = c.mesh.position, far = Math.hypot(q.x - pos.x, q.z - pos.z);
            if (far > 260 || Math.abs(q.y - pos.y) > 4) return;
            const span = Math.ceil(far / step) + 2;
            let best = -1, bd = Infinity;
            for (let i = Math.max(0, mid - span); i <= Math.min(last, mid + span); i++) {
                const dx = f[i].p.x - q.x, dz = f[i].p.z - q.z, d = dx * dx + dz * dz;
                if (d < bd) { bd = d; best = i; }
            }
            if (best < 0) return;
            const fr = f[best], dx = q.x - fr.p.x, dz = q.z - fr.p.z, along = dx * fr.tan.x + dz * fr.tan.z, lat = dx * fr.right.x + dz * fr.right.z;
            let lane = null;
            ours.forEach(l => { if (Math.abs(lat - l.offset) < 2.6 && (!lane || Math.abs(lat - l.offset) < Math.abs(lat - lane.offset))) lane = l; });
            if (lane) out.push({ lane: lane, gap: (best * step + along - n.s - self) * S.dir, speed: c.speed });
        });
        return out;
    }
    // at the end of the road: choose the connected road whose far end is closest to the destination
    function chooseNext() {
        const r = S.road, atEnd = S.dir === 1;
        const endP = Road.at(r, atEnd ? r.length : 0, 0).p;
        // ramps and U-turn loops merge onto a freeway: the traffic link says where and which way
        const merge = Traffic.links.find(l => l.from === r && l.to.type === 'freeway');
        if (merge) return { road: merge.to, dir: merge.toDir, far: Road.at(merge.to, merge.toDir === 1 ? merge.to.length : 0, 0).p };
        const opts = [];
        Road.all.forEach(o => {
            if (o === r || !Object.keys(o.chunks).length) return;
            const ps = Road.at(o, 0, 0).p, pe = Road.at(o, o.length, 0).p;
            if (ps.distanceTo(endP) < 36) opts.push({ road: o, dir: 1, far: pe });
            else if (pe.distanceTo(endP) < 36 && o.typeDef.twoWay) opts.push({ road: o, dir: -1, far: ps });
            else if (o.type !== 'freeway' && !(o.type === 'ramp' && r.spec.conform) && Road.nearest(o, endP).dist < 20) {   // we land part-way along it (ramp onto a frontage road)
                // (never a street onto the middle of a ramp: San Francisco's far-side exit runs 15 m
                // beside the frontage road where Broadway meets it)
                // (which way along it is judged by what that way leads to, not just by the road's
                // own two ends: a frontage road's ends are nowhere, its side roads are the way on;
                // and a road that passes the address itself further along that way leads there)
                const at = Road.nearest(o, endP).s, by = Road.nearest(o, S.dest);
                const passes = (dir) => (by.s - at) * dir > 0 ? by.dist : Infinity;
                opts.push({ road: o, dir: 1, far: pe, score: Math.min(leadScore(o, 1, at), passes(1)) });
                if (o.typeDef.twoWay) opts.push({ road: o, dir: -1, far: ps, score: Math.min(leadScore(o, -1, at), passes(-1)) });
            }
        });
        if (!opts.length) return null;
        // (landing on the start of a freeway: a ramp that begins on its other carriageway is across
        // the median wall and no way on. The exit onto I-80 ends 19 m from where the on-ramp
        // back to Highway 256 begins, and the car drove at the wall between them)
        const deck = opts.find(c => c.road.type === 'freeway');
        const side = (p) => { const f = Road.nearest(deck.road, p).frame; return (p.x - f.p.x) * f.right.x + (p.z - f.p.z) * f.right.z; };
        const open = deck ? opts.filter(c => c.road.type !== 'ramp' || side(Road.at(c.road, 0, 0).p) * side(endP) > 0) : opts;
        const score = (c) => c.score !== undefined ? c.score : c.far.distanceTo(S.dest);
        open.sort((a, b) => score(a) - score(b));
        return open[0];
    }
    // How close to the destination road `o` gets us going `dir` from arc length `s`: its own far
    // end, or the far end of any road that leaves it further along that way (a country road off
    // a frontage road; an on-ramp counts as where its freeway leads).
    function leadScore(o, dir, s) {
        let best = Road.at(o, dir === 1 ? o.length : 0, 0).p.distanceTo(S.dest);
        Road.all.forEach(q => {
            if (q === o || q.type === 'freeway' || q.isExit || !Object.keys(q.chunks).length) return;
            const start = Road.at(q, 0, 0).p, at = Road.nearest(o, start);
            if (at.dist > 12 || Math.abs(start.y - at.frame.p.y) > 3 || (at.s - s) * dir < 5) return;   // it does not leave this road (or starts under or over it), or not ahead of us that way
            const d = q.type === 'ramp' ? rampScore(q) : Road.at(q, q.length, 0).p.distanceTo(S.dest);
            if (d < best) best = d;
        });
        return best;
    }
    // Waymo mode: with no destination picked it just drives the road it is on at the limit, taking
    // the next road at the end, like the real ones cruising for a fare. Touch the wheel and it
    // hands over; let go for two seconds and it takes back.
    S.roam = function () {
        const cur = nearestRoad(Car.body.position); if (!cur) return;
        S.road = cur.r; S.dir = headingDir(cur.r, cur.n); S.destRoad = cur.r; S.roaming = true;
        S.dest = Road.at(cur.r, S.dir === 1 ? cur.r.length : 0, 0).p.clone();
        S.active = true; S.cross = null; S.opts = { quiet: true }; S.lastTow = null; S.kinRoad = null; S.destCity = null; S.stuck = 0; S.turn = null; S.flipTurn = false; S.real = null;
        S.laneIndex = S.road.lanes.filter(l => l.dir === S.dir).length - 1;
    };
    let idle = 0, btnShown = null;
    S.update = function (dt) {
        // the address pin: there, on foot or in the car, is within 30 m of it
        if (S.pin && Car.body) {
            const me = window.Walk && Walk.active ? Walk.pos : Car.body.position;
            if (Math.hypot(S.pin.p.x - me.x, S.pin.p.z - me.z) < 30) { UI.toast('You have arrived: ' + S.pin.label + '.', 3500); S.pin = null; }
        }
        const hands = Car.keys.fwd || Car.keys.back || Car.keys.left || Car.keys.right;
        const waymo = canSelfDrive();
        if (isWaymo() !== btnShown) { btnShown = isWaymo(); const b = document.getElementById('selfdrive-btn'); if (b) b.style.display = btnShown ? '' : 'none'; }   // (the SELF DRIVE button is the Waymo's own)
        if (Car.body && Car.data && Car.data.isWaymo && Game.started && !Car.parked && !Car.frozen && !Car.towed) {
            idle = hands ? 0 : idle + dt;
            if (!S.active && idle > 2) { S.roam(); UI.toast('Waymo: self-driving. Pick a place on the MAP, or just ride along.', 2500); }
        }
        if (!S.active || !Car.body) return;
        if (!waymo && !(S.opts && (S.opts.tow || S.opts.ride || S.opts.wife))) { S.cancel(true); S.roaming = false; return; }   // (changed car in the garage: only the Waymo drives itself; the tow truck pulls any car)
        if (hands) { S.cancel(S.roaming); S.roaming = false; return; }
        const pos = Car.body.position;
        if (S.real) { S.dest = S.real; S.real = null; }                     // (last frame's stand-in goal, see wayOut below)
        if (S.roaming) {                                                   // keep the target at the end of whatever road we are on
            const end = Road.at(S.road, S.dir === 1 ? S.road.length : 0, 0).p;
            if (end.distanceTo(S.dest) > 1) { S.dest = end.clone(); S.destRoad = S.road; }
            if (pos.distanceTo(S.dest) < 40 && S.road.type === 'freeway' && !(S.road.joinEnd && S.dir === 1)) { S.dir = -S.dir; S.laneIndex = S.road.lanes.filter(l => l.dir === S.dir).length - 1; }   // end of the line: turn back (the loops are for exits)
        }
        if (S.farSnap && S.scan % 30 === 0) {
            let fb = null, fd = 60;
            Road.all.forEach(r => { if (!Object.keys(r.chunks).length) return; const m = Road.nearest(r, S.target); if (m.dist < fd) { fd = m.dist; fb = { r, m }; } });
            if (fb) { S.dest = fb.m.frame.p.clone(); S.destRoad = fb.r; S.farSnap = false; }
        }
        if (S.destCity && S.destCity.loaded && !S.destRoad) {
            // the city's streets are built now: aim at the street nearest the original point
            let best = null, bd = Infinity;
            // (a street near the point: a city loads its bridge and ramps at once but its streets only
            // as we come near, and snapping to a ramp out in the bay would end the trip there)
            S.destCity.roads.forEach(r => { if (r.type === 'ramp' || r.type === 'freeway' || !Object.keys(r.chunks).length) return; const n = Road.nearest(r, S.target); if (n.dist < bd) { bd = n.dist; best = { r, n }; } });
            if (best && bd < 300) { S.dest = best.n.frame.p.clone(); S.destRoad = best.r; }
        }
        if (pos.distanceTo(S.dest) < 14 && !S.roaming) {
            const o = S.opts || {};
            S.cancel(true); Car.cruise = null;
            if (o.tow) S.lastTow = 'arrived';
            if (o.onArrive) o.onArrive(); else if (o.who) UI.toast(o.who + ': "Here we are."', 3000); else if (!o.quiet) UI.toast('You have arrived.', 2500);
            return;
        }
        // (on a freeway that is a dead end, or in its town, with the address somewhere else:
        // everything from here on steers for a stand-in goal, the way out. `S.real` keeps the address.)
        const out = !S.roaming && wayOut(pos, S.dest);
        if (out) { S.real = S.dest; S.dest = out; }
        // re-snap to whatever road we're actually on (ramps, lane changes)
        // (only once we've actually left the current road's corridor, so a turn in progress sticks)
        const cur = nearestRoad(pos);
        let n = Road.nearest(S.road, pos);
        // (a ramp we have just turned onto starts inside the freeway's corridor, and its first
        // frame may still be a little ahead of us: stay with it unless we have clearly fallen off)
        const approaching = S.road.type === 'ramp' && n.s < 1 && n.dist < 80;
        const offOurs = !approaching && n.dist > Math.max(S.road.width * 0.7, S.road.type === 'ramp' ? 12 : 0);
        // (never onto a deck above or below us: an on-ramp passes under the freeway)
        // (nor from a street onto a ramp that cannot be joined there: an exit ramp, or an on-ramp
        // past its first 80 m. A far-side exit runs beside the frontage road before it lands.)
        const noWayIn = cur && cur.r.type === 'ramp' && S.road.spec.conform && (cur.r.isExit || cur.n.s > 80);
        // (nor in the middle of a turn round: it is this road we are turning round on)
        if (cur && cur.r !== S.road && !noWayIn && !S.turn && !S.flipTurn && cur.n.dist < cur.r.width * 0.6 && Math.abs(pos.y - cur.n.frame.p.y) < 3 && offOurs) { S.road = cur.r; S.dir = headingDir(cur.r, cur.n); S.laneIndex = Math.min(S.laneIndex, S.road.lanes.filter(l => l.dir === S.dir).length - 1); n = Road.nearest(S.road, pos); }
        // On the freeway: every city has an exit on both carriageways (1200 before it on its own
        // side, 1000 before it on the other, see World.loadFarRamps). If ours is already behind
        // us, plan a U-turn loop and take the other one; otherwise take the exit when it comes.
        const onFreeway = S.road.type === 'freeway';
        S.wantUturn = null;
        let mustBeat = Infinity;            // an exit has to lead nearer than this to be taken (see below)
        if (onFreeway && S.destRoad !== S.road) {
            const city = destCity();
            if (city && city.fw === S.road) {
                // (a town's own-side exit is closer in; the far-side one sits 1000 out like a city's)
                const exitS = (dir) => dir === city.side ? city.s - city.side * (city.town ? 650 : 1200) : city.s + city.side * 1000;
                const want = { dir: S.dir, s: exitS(S.dir) };
                const exitAhead = S.dir === 1 ? n.s < want.s - 60 : n.s > want.s + 60;
                S.wantExit = exitAhead ? want.s : null; S.offFw = false;                          // the city's own exit is ahead: that one and no other (a bridge ramp's end can look nearer)
                if (!exitAhead) S.wantUturn = nearLoop(chooseUturn(S.road, n.s, S.dir, { dir: -S.dir, s: exitS(-S.dir) }), n.s);
                // no loop ahead of us (north of the first city, say): the next exit of any city
                // will do, its ramps lead round to the other carriageway
                S.anyExit = !exitAhead && !S.wantUturn;
            } else {
                // the destination is off this freeway (the other one, over a bridge): if the best
                // way off behind us (an exit, a bridge) beats the best one ahead, we are heading
                // away from it, so turn round the same way and make for that one
                // (the address is up a freeway that leaves this one, and its exit for our side is
                // within 6 km ahead: that exit and no other. Highway 236 leaves I-880 heading east and
                // only then turns north for San Ramon, so by straight lines its exit led away and
                // the car took the bridge exit before it to turn round)
                S.wantExit = sideExit(S.road, n.s, S.dir);
                S.offFw = !!city;                                               // (a city across the bay: only an exit onto another freeway is progress, see below)
                const fore = viaBest(S.road, n.s, S.dir), back = viaBest(S.road, n.s, -S.dir), behind = S.wantExit === null && back.d < fore.d - 200;
                if (behind) S.wantUturn = nearLoop(chooseUturn(S.road, n.s, S.dir, { dir: -S.dir, s: back.s }), n.s);
                S.anyExit = behind && !S.wantUturn;
                // (an address up one of the side freeways: an exit must also beat driving on.
                // Heading north on I-880 for San Ramon, the Hayward bridge's exit ended a little
                // nearer by a straight line than the car was, and it crossed the bay)
                inRealm(S.road); if (realm.fws.some(f => f.branch) && !S.anyExit) mustBeat = fore.d;
            }
            const ahead = (l) => S.dir === 1 ? (l.sFrom > n.s && l.sFrom < n.s + 900) : (l.sFrom < n.s && l.sFrom > n.s - 900);
            const links = Traffic.links.filter(l => l.from === S.road && l.to.isExit && l.fromDir === S.dir && ahead(l) && Object.keys(l.to.chunks).length);
            let link = null;
            if (S.wantUturn) link = links.find(l => l.to.isUturn && Math.abs(l.sFrom - (S.wantUturn.s - S.dir * 40)) < 120) || null;
            else if (S.wantExit !== null && S.wantExit !== undefined) link = links.find(l => !l.to.isUturn && Math.abs(l.sFrom - S.wantExit) < 250) || null;
            else {
                // judge an exit by where it leads: a ramp onto another freeway counts as the point
                // 1.5 km along that freeway in the merge direction (the two ramps at a bridge end
                // finish side by side, only their freeways point different ways); the best one that
                // gets us closer than we are, or any exit at all when we need to turn round
                let bestD = Infinity;
                links.forEach(l => {
                    if (l.to.isUturn) return;
                    if (S.offFw && !S.anyExit && !joinOf(l.to, l.from) && !byLand(l.to)) return;   // a city exit is no way across the bay
                    const d = leadsTo(l).distanceTo(S.dest);
                    if (d > mustBeat) return;
                    if ((S.anyExit || d < pos.distanceTo(S.dest)) && d < bestD) { bestD = d; link = l; }
                });
            }
            S.exitDist = link ? Math.abs(n.s - link.sFrom) : Infinity;          // how far to the exit we will take
            // 30 m before the ramp begins, hand over to it (and measure ourselves against it from now on)
            if (link) { S.laneIndex = S.road.typeDef.lanes - 1; if (S.exitDist < 40) { S.road = link.to; S.dir = 1; S.laneIndex = 0; n = Road.nearest(S.road, pos); } }
            // (a freeway that starts at an interchange, driven back to its start: every lane runs
            // onto the one ramp that begins at its outer lane, so that is an exit to be in lane for.
            // Arriving in the middle lane the car bumped the ramp's edge and stuck: I-80, Dec 2026)
            else if (S.road.branch && S.dir === -1) { S.exitDist = n.s; if (n.s < 800) S.laneIndex = S.road.typeDef.lanes - 1; }
        } else S.exitDist = Infinity;
        const toEnd = S.dir === 1 ? S.road.length - n.s : n.s;
        // (a bridge ends in ramps: hand over to the one we want, like any road; and so does a
        // freeway that another road carries on from, as Fairies Boulevard does from Highway 256)
        if (toEnd < 10 && (!onFreeway || S.road.isBridge || (S.road.spec.flushEnd && S.dir === 1) || ((S.road.joinStart || S.road.branch) && S.dir === -1) || (S.road.joinEnd && S.dir === 1))) {   // (joinEnd: another freeway ends head on with this one, I-680 and Highway 236) (joinStart: another freeway starts back to back with this one, I-880 and Highway 256)
            const nx = chooseNext();
            if (nx) { S.road = nx.road; S.dir = nx.dir; S.laneIndex = openLane(S.road, S.dir, nearestLane(S.road, S.dir, pos)); }   // (keep the lane we arrive in: a ramp joins a bridge's outer lane)
            // where I-80 just stops there is no next road: round on the level ground past its end
            // (no walls there) and back up the other side. It used to drive off the end and go
            // round in circles on the grass.
            // (only once the car is 10 m past the end: turning a moment sooner it drove into the
            // wall down the middle, which then ran to the very end; the last 60 m have no walls now)
            else if (onFreeway && S.road.branch && !S.road.joinEnd && S.dir === 1 && (pos.x - n.frame.p.x) * n.frame.tan.x + (pos.z - n.frame.p.z) * n.frame.tan.z > 10) {
                S.dir = -1; S.laneIndex = S.road.typeDef.lanes - 1;
                S.offRoad = S.road; S.offDir = -1; S.off = laneOf(S.road, -1, S.laneIndex).offset; S.offTurn = true;   // (aim straight at the lane across the median: no drift)
            }
            // a two-way street that just stops, with no street or freeway anywhere near its end (Museum
            // Way by the Tech Museum has no streets off it as a town's frontage road has): turn
            // round there and go back for the on-ramp. The car used to creep on over the grass.
            else if (!onFreeway && S.road.typeDef.twoWay && !S.turn && !S.flipTurn && !S.roaming) {
                const end = Road.at(S.road, S.dir === 1 ? S.road.length : 0, 0).p;
                const alone = !Road.all.some(o => o !== S.road && o.type !== 'ramp' && Object.keys(o.chunks).length && Road.nearest(o, end).dist < 30);   // (a ramp passing by is no way on: chooseNext has just said so)
                if (alone) { S.dir = -S.dir; S.laneIndex = openLane(S.road, S.dir, 0); S.flipTurn = true; }
            }
        }
        // side roads joining mid-way (city stubs off the collector): turn onto one if its far
        // end gets us closer to the destination than staying on this road would. Staying on
        // includes any on-ramp leaving this road further ahead (a frontage road's far end is
        // nowhere, its on-ramp is the way out), so the ramp wins over a side street.
        S.scan = (S.scan || 0) + 1;
        if (!onFreeway && S.scan % 10 === 0) {
            const ramps = [];                                                 // on-ramps leaving this road (only while the destination is far: in town the streets are the way)
            if (pos.distanceTo(S.dest) > 800) Road.all.forEach(o => {
                if (o.type !== 'ramp' || o.isExit || o === S.road || !Object.keys(o.chunks).length) return;
                const f0 = Road.at(o, 0, 0), at = Road.nearest(S.road, f0.p);
                // (a ramp that starts under or over this road does not leave it: the exit onto I-80
                // crosses 7 m above where the ground ramp to 580 begins, and the car took that for an
                // on-ramp it had driven past and turned round on the exit)
                if (at.dist >= 12 || Math.abs(f0.p.y - at.frame.p.y) > 3) return;
                const along = (at.s - n.s) * S.dir, same = f0.tan.dot(at.frame.tan.clone().multiplyScalar(S.dir)) > 0.3;
                ramps.push({ road: o, along, same, tan: f0.tan, atTan: at.frame.tan, far: Road.at(o, o.length, 0).p, d: rampScore(o) });
            });
            const rampFar = ramps.filter(r => r.along > -25).reduce((m, r) => Math.min(m, r.d), Infinity);   // (one leaving the other way counts too: we turn round for it)
            const roadFar = Road.at(S.road, S.dir === 1 ? S.road.length : 0, 0).p.distanceTo(S.dest);
            // (the airport road we are going to leaves this road further on: nothing beats driving on to it.
            // San Jose's starts past the last downtown street, and the car went round a block first)
            const gate = S.destRoad && S.destRoad.toAirport && S.destRoad !== S.road && Road.at(S.destRoad, 0, 0).p, gateAt = gate && Road.nearest(S.road, gate);
            const wayIn = gateAt && gateAt.dist < 12 && (gateAt.s - n.s) * S.dir > -10;
            const stayFar = wayIn ? 0 : Math.min(roadFar, rampFar);                        // what a side street has to beat; a ramp only has to beat the road's end
            // (a turn round is coming, for an on-ramp that leaves the other way: come down to a
            // crawl before it. Started at 40 mph the turn swung the car across the next side
            // street and onto the street beyond it, and it went round Napa in circles)
            S.flipSoon = ramps.some(r => !r.same && r.along > -60 && r.along < 30 && r.d < roadFar - 20 && r.d < pos.distanceTo(S.dest));
            const cand = [];
            const yaw = Car.yaw(), fx = Math.sin(yaw), fz = Math.cos(yaw);
            ramps.forEach(r => {
                // one leaving a little ahead of us: take it (lined up, on the road, entering from its
                // start, never from the side). One leaving the other way (a two-way frontage road's
                // ramps serve both directions): turn round on the spot and take it on the next pass
                // (and only once the car itself faces the ramp's way: one starting just after a bend is
                // taken out of the bend, not from the side of it, so allow up to 40 m past its start)
                // (nor while our road still bends before the ramp starts: steering for a ramp start
                // round a bend cuts the corner into the barrier)
                const facing = fx * r.tan.x + fz * r.tan.z > 0.9, straight = Math.abs(n.frame.tan.dot(r.atTan)) > 0.97;
                if (r.same && facing && straight && r.along > -40 && r.along < 60 && n.dist < S.road.width / 2 && alignedWith(n) > 0.85) cand.push({ road: r.road, dir: 1, far: r.far, d: r.d, s: 0, beat: roadFar });   // (a ramp runs beside the road for its first 30 m or so: just past its start still works)
                else if (!r.same && r.along > -60 && r.along < -25) cand.push({ road: S.road, dir: -S.dir, far: r.far, d: r.d, s: n.s, beat: roadFar, flip: true });   // (25 m past it first: the turn itself eats some road)
                // one going our way that we have driven past (we joined the road right at its start,
                // not lined up yet): if nothing ahead is as good, turn round, go back beyond it and
                // turn again. Napa's only way south is one such ramp, and the car that missed it
                // drove on to the frontage road's dead end and stopped there.
                else if (r.same && straight && r.along < -45 && r.along > -160 && r.d < leadScore(S.road, S.dir, n.s) - 20) cand.push({ road: S.road, dir: -S.dir, far: r.far, d: r.d, s: n.s, beat: roadFar, flip: true });
            });
            Road.all.forEach(o => {
                if (o === S.road || o.type === 'ramp' || !Object.keys(o.chunks).length) return;
                const f0 = Road.at(o, 0, 0), f1 = Road.at(o, o.length, 0);
                // (the road to an airport, with the address on it: that is the way in, though its far
                // end lies further off than the address)
                if (o.toAirport && S.destRoad === o && f0.p.distanceTo(pos) < 16) { cand.push({ road: o, dir: 1, far: f1.p, s: 0, d: 0, beat: Infinity }); return; }
                // (never a road we are facing away from: that is a turn round, which only a ramp is worth)
                if (f0.p.distanceTo(pos) < 16 && fx * f0.tan.x + fz * f0.tan.z > -0.3) cand.push({ road: o, dir: 1, far: f1.p, s: 0 });
                if (f1.p.distanceTo(pos) < 16 && o.typeDef.twoWay && -(fx * f1.tan.x + fz * f1.tan.z) > -0.3) cand.push({ road: o, dir: -1, far: f0.p, s: o.length });
            });
            let best = null;
            cand.forEach(c => { const d = c.d !== undefined ? c.d : c.far.distanceTo(S.dest); if (d < (c.beat || stayFar) - 20 && d < pos.distanceTo(S.dest) && (!best || d < best.d)) best = Object.assign(c, { d }); });
            if (best) { S.road = best.road; S.dir = best.dir; S.laneIndex = openLane(S.road, S.dir, 0); if (best.flip) S.flipTurn = true; }
        }
        // Change lanes for slower traffic: on a road with more than one lane our way, and no exit
        // to take soon (that needs the outer lane), when a car in our lane is within reach (40 m
        // plus three seconds of driving), move to the lane beside that is clear alongside and
        // for a good way further ahead. Not more often than once a second or so.
        const ours = S.road.lanes.filter(l => l.dir === S.dir), stray = strays(n, pos, ours);
        S.laneWait = Math.max(0, (S.laneWait || 0) - dt);
        if (ours.length > 1 && S.exitDist > 800 && !S.laneWait) {
            const reach = 40 + Car.mph / CFG.MPH * 3;
            // how far ahead the nearest car in a lane is (a car alongside or just behind counts as no room at all, and so does a lane shut for road works)
            const room = (i) => { if (Roadworks.closed(S.road, S.dir, ours[i].index, n.s, reach)) return -1; let best = Infinity; Traffic.cars.forEach(c => { if (c.road !== S.road || c.dir !== S.dir || c.lane !== ours[i]) return; const gap = (c.s - n.s) * S.dir; if (gap > -12 && gap < best) best = gap; }); stray.forEach(o => { if (o.lane === ours[i] && o.gap > -12 && o.gap < best) best = o.gap; }); return best; };
            const here = Math.min(S.laneIndex, ours.length - 1), mine = room(here);
            if (mine < reach) {
                // what is ahead may be road works standing in the lane: then any lane with a second's room in it will do, it need not be the emptier one
                const works = Traffic.cars.some(c => c.fixed && c.road === S.road && c.lane === ours[here] && (c.s - n.s) * S.dir > 0 && (c.s - n.s) * S.dir < reach);
                const enough = works ? 25 + Car.mph / CFG.MPH : mine + 30;
                const beside = [here - 1, here + 1].filter(i => i >= 0 && i < ours.length).map(i => ({ i, gap: room(i) })).filter(o => o.gap > 25 && o.gap > enough).sort((a, b) => b.gap - a.gap);
                if (beside.length) { S.laneIndex = beside[0].i; S.laneWait = 1.2; }
            } else if (S.opts && S.opts.drift && onFreeway && S.exitDist > 2000) {
                // drift mode (marry.js): with the road clear she still swings from lane to lane every few seconds
                S.weave = (S.weave || 2) - dt;
                if (S.weave <= 0) {
                    const beside = [here - 1, here + 1].filter(i => i >= 0 && i < ours.length && room(i) > reach + 30);
                    if (beside.length) { S.laneIndex = beside[Math.floor(Math.random() * beside.length)]; S.laneWait = 1.2; }
                    S.weave = 2.5 + Math.random() * 2.5;
                }
            }
        }
        // steer toward a point ahead in our lane (further ahead at speed); firm gain like Debug.drive
        const lane = laneOf(S.road, S.dir, S.laneIndex);
        const ahead1 = Math.max(0, Math.min(S.road.length, n.s + S.dir * (10 + Car.mph * 0.12)));
        // On a freeway the car drifts across to a new lane at 3 m a second: `S.off` is where
        // across the road it is aiming now, on its way to the lane's own offset. Aimed straight
        // at a lane two over (the exit lane, 900 m before an exit) at 200 mph it went onto full
        // lock, braked for being "well off its lane", slid and hit the freeway's wall at 134 mph
        // (before the I-80 exit, Dec 2026). On a new road it starts from where the car is.
        let off = lane.offset;
        if (onFreeway || S.road.openRoad) {
            const fr = n.frame, lat = (pos.x - fr.p.x) * fr.right.x + (pos.z - fr.p.z) * fr.right.z;
            if (S.offTurn && Math.abs(S.off - lat) < 2.5 && alignedWith(n) > 0.9) S.offTurn = false;   // (the turn round at I-80's end is done: in the lane and facing along it)
            if (S.offRoad !== S.road || S.offDir !== S.dir || (Math.abs(S.off - lat) > 5 && !S.offTurn)) { S.off = lat; S.offRoad = S.road; S.offDir = S.dir; S.offTurn = false; }   // (or put somewhere else: a new trip, a knock)
            const across = S.opts && S.opts.drift ? 4.5 : 3;                   // (drift mode swings across faster)
            S.off += Math.max(-across * dt, Math.min(across * dt, lane.offset - S.off));
            // ...and the car is shown sliding, its nose turned into the swing (car.js `slideLook`:
            // only the picture is turned, the driving stays as safe as ever)
            S.slide = S.opts && S.opts.drift && Math.abs(lane.offset - S.off) > 0.4 && Car.mph > 40 ? (lane.offset > S.off ? -0.3 : 0.3) : 0;
            off = S.off;
        } else S.offRoad = null;
        const look = Road.at(S.road, ahead1, off).p;
        const yaw = Car.yaw();
        let e = Math.atan2(look.x - pos.x, look.z - pos.z) - yaw;
        while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
        Car.assistSteer = Math.max(-0.5, Math.min(0.5, e * 3));
        // Facing the wrong way on a street (the destination, or the on-ramp we want, is behind
        // us): a three-point turn. Full lock forward to the kerb, back up on the opposite lock,
        // forward again, until we face along the road. The turning circle is wider than a street.
        // (only for a planned turn round, never at a junction we are merely facing away from)
        const wrongWay = !onFreeway && !(S.opts && S.opts.tow) && S.road.typeDef.twoWay && (S.turn ? alignedWith(n) < 0.8 : (S.flipTurn && alignedWith(n) < -0.3));
        if (wrongWay) {
            const turn = S.turn = S.turn || { phase: 'fwd', t: 0, lock: e > 0 ? 0.5 : -0.5 };
            turn.t += dt;
            const edge = n.dist > S.road.width / 2 - 2.5;
            if (turn.phase === 'fwd' && (edge || turn.t > 5)) { turn.phase = 'back'; turn.t = 0; }
            else if (turn.phase === 'back' && (turn.t > 2.5 || (turn.t > 0.8 && n.dist < 2))) { turn.phase = 'fwd'; turn.t = 0; }
            Car.assistSteer = turn.phase === 'fwd' ? turn.lock : -turn.lock;
        } else if (S.turn) { S.turn = null; S.flipTurn = false; Car.assistReverse = false; }
        // how much the road bends in the next 40 units -> slow down for curves
        const t1 = Road.at(S.road, ahead1, 0).tan, t2 = Road.at(S.road, Math.max(0, Math.min(S.road.length, n.s + S.dir * 40)), 0).tan;
        const bend = Math.acos(Math.max(-1, Math.min(1, t1.dot(t2))));
        // the Waymo self-drives at 200 mph on the freeway, easing off as the exit it will take
        // comes up (90 inside 900 m, 45 inside 350 m, so a U-turn loop followed closely by the
        // exit still works), 40 on ramps and streets; the tow truck is in a hurry too: 200 / 90
        const tow = !!(S.opts && S.opts.tow);
        const top = (S.opts && S.opts.top) || 200;                               // (an Uber's top speed depends on the ride you paid for)
        const limit = S.road.type === 'freeway' ? top : (tow ? 90 : S.road.openRoad ? Math.min(top, 85) : 40);   // (openRoad: the long empty road to the Los Angeles airport)
        let target = limit;
        if (S.opts && S.opts.slow) target = Math.min(target, World.speedLimitAt(pos) || 65);       // (her slow mode: never over the speed limit)
        if (!onFreeway) S.slide = 0;
        const laneP = Road.at(S.road, Road.nearest(S.road, pos).s, off).p, laneErr = Math.hypot(laneP.x - pos.x, laneP.z - pos.z);   // (n may still be the road we just left)
        // (first across to the exit lane, then the brakes: both at once made it slide)
        const crossing = S.exitDist > 500 && Math.abs(lane.offset - off) > 0.5;
        if (onFreeway && !tow) target = Math.min(target, S.exitDist < 350 ? 45 : S.exitDist < 900 && !crossing ? 90 : top);
        if ((S.road.isBridge || (S.roaming && onFreeway && !(S.road.joinStart && S.dir === -1) && !(S.road.joinEnd && S.dir === 1)) || (onFreeway && S.road.spec.flushEnd && S.dir === 1) || (onFreeway && S.road.branch && S.dir === -1)) && !tow) target = Math.min(target, toEnd < 350 ? 45 : toEnd < 900 ? 90 : top);   // (a roaming Waymo also eases off before a freeway's open end)   // the end of a bridge is a ramp: slow for it as for an exit
        // (on an open road as fast as the bend allows, from how round it is: half a g sideways; and down to street speed by its ends)
        const byBend = (angle, far) => 2.237 * Math.sqrt(5 * far / Math.max(0.01, angle));
        if (S.road.openRoad && !tow) target = Math.min(target, byBend(bend, 30), toEnd < 220 ? 40 : 200);
        else if (bend > 0.12) target = Math.min(target, tow ? 60 : 25);
        // and a bend further on (a tight ramp curve needs braking well before 40 m)
        const t3 = Road.at(S.road, Math.max(0, Math.min(S.road.length, n.s + S.dir * 90)), 0).tan;
        if (S.road.openRoad && !tow) target = Math.min(target, 12 + byBend(Math.acos(Math.max(-1, Math.min(1, t1.dot(t3)))), 80));
        else if (!onFreeway && Math.acos(Math.max(-1, Math.min(1, t1.dot(t3)))) > 0.5) target = Math.min(target, tow ? 60 : 25);
        // well off our lane (just joined a road, or knocked aside): get back into it before speeding up
        if (laneErr > 4 && !tow) target = Math.min(target, 45);
        if (Math.abs(e) > 0.25) target = Math.min(target, tow ? 45 : 18);
        // (a sharp turn on a street: at a walk. The car's turning circle grows with its speed, 17 m
        // at 13 mph and 11 m at 6: turning off a frontage road into a town's first street at 13 it
        // swung 7 m wide, across the street into the corner post beyond, and in San Ramon it stuck there)
        if (!onFreeway && !tow && Math.abs(e) > 0.5) target = Math.min(target, 6);
        if (toEnd < 30 && !onFreeway && !S.road.isOnramp) target = Math.min(target, tow ? 40 : 16);   // (an on-ramp's end is a merge: keep rolling)
        if (S.road.isOnramp && n.s < 80 && !tow) target = Math.min(target, 20);                      // turning off a street onto the ramp: take it slowly or we swing wide
        if (wrongWay) target = Math.min(target, 6);                                                   // turning round: at a crawl
        if (S.offTurn && !tow) target = Math.min(target, 18);                                         // ...and round the end of I-80, until back in a lane (the turn is 36 m across)
        if (S.flipSoon && !onFreeway && !tow) target = Math.min(target, 10);                          // ...and slow before a turn round we can see coming
        if (!onFreeway && !tow && !wrongWay && alignedWith(n) < 0.9) target = Math.min(target, 12);   // not lined up with the road yet (out of a turn): ease back onto it
        if (pos.distanceTo(S.dest) < 60) target = Math.min(target, tow ? 25 : 12);
        if (tow) {
            // towed: the truck drags the car along the lane kinematically (no engine, no cap), so
            // 400 mph is fine and nothing can fling the car off the road
            const want = target / CFG.MPH;
            S.kin = Math.min(want, (S.kin || 0) + 70 * dt);
            // keep our own arc length: Road.nearest only knows the 8 m sample points, so
            // stepping from it would never get past the first one
            if (S.kinRoad !== S.road) { S.kinRoad = S.road; S.kinS = Road.nearest(S.road, pos).s; }   // (n is for the road we just left)
            S.kinS = Math.max(0, Math.min(S.road.length, S.kinS + S.dir * S.kin * dt));
            const s2 = S.kinS;
            const f = Road.at(S.road, s2, lane.offset);
            const tan = f.tan.clone().multiplyScalar(S.dir);
            const b = Car.body;
            b.position.set(f.p.x, f.p.y + 0.95, f.p.z);
            b.velocity.set(tan.x * S.kin, 0, tan.z * S.kin); b.angularVelocity.set(0, 0, 0);
            b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Road.yawOf(tan));
            Car.towed = true; Car.cruise = null; Car.autoBrake = false;
            return;
        }
        if (S.turn && S.turn.phase === 'back') {                                                      // backing up: no cruise, a gentle reverse
            Car.cruise = null; Car.autoBrake = false; Car.assistReverse = Car.mph < 5; S.stuck = 0;
            return;
        }
        Car.assistReverse = false;
        Car.cruise = target;
        // stuck watchdog: 4 s without moving -> give up rather than sit there
        S.stuck = Car.mph < 2 ? (S.stuck || 0) + dt : 0;
        if (S.stuck > 4) { const ride = S.opts && S.opts.ride; const driver = S.opts && S.opts.who, wife = S.opts && S.opts.wife; S.cancel(true); if (wife && window.Marry && Marry.unstick()) return;   /* (so does she: marry.js) */ if (driver && !wife && window.Driver && Driver.unstick()) return;   /* (a hired driver puts the car back on the road and carries on) */ if (!ride) UI.toast(driver ? driver + ': "I am stuck here. You take the wheel."' : 'Self-drive got stuck — you have the wheel', 3000); return; }   // (an Uber tries again by itself)
        // traffic ahead in our lane on this road
        let ahead = null, lead = null;
        Traffic.cars.forEach(c => {
            if (c.road !== S.road || c.dir !== S.dir || c.lane.index !== lane.index) return;
            const gap = (c.s - n.s) * S.dir;
            if (gap > 0 && gap < 30 && (!ahead || gap < ahead)) ahead = gap;
            if (gap > 0 && (!lead || gap < lead.gap)) lead = { gap, speed: c.speed };
        });
        stray.forEach(o => {                                               // (and the cars of an exit or a ramp that are in our lane)
            if (o.lane !== lane || o.gap <= 0) return;
            if (o.gap < 30 && (!ahead || o.gap < ahead)) ahead = o.gap;
            if (!lead || o.gap < lead.gap) lead = { gap: o.gap, speed: o.speed };
        });
        // no lane to move into: come down to the speed of the car in front in good time, rather than arriving at it at 200
        if (lead) { const closing = Car.mph / CFG.MPH - lead.speed; if (closing > 0 && lead.gap < 20 + closing * 2.5) Car.cruise = Math.min(Car.cruise, lead.speed * CFG.MPH + 4); }
        Car.autoBrake = !!(ahead && ahead < 18 && Car.mph > 6);
        if (Car.mph > Math.min(target, Car.cruise) + 6) Car.autoBrake = true;
    };
    return S;
})();
