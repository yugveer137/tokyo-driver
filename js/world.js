// tokyo-driver1 v2 — the route network.
// Freeway 0 is I-80: one long elevated freeway past seven cities that alternate sides.
// Freeway 1 is the I-15 loop: it leaves I-80 by a right exit before Reno, runs east through
// Salt Lake City, Denver and Chicago, then swings back and merges into I-80 before Las Vegas.
// Right-side cities are reached from the forward carriageway, left-side cities from the other
// one; between cities a U-turn ramp on each side loops under the freeway. Everything streams:
// freeway chunks of 400 units, and each city (streets, buildings, ramps, signs, U-turns).
window.World = (function () {
    const W = { spawn: new THREE.Vector3(0, 2, 0), spawnYaw: 0, freeway: null, freeways: [], cities: [], exits: [] };
    const CHUNK = 400, LOAD_DIST = 1400, DROP_DIST = 2400;
    const MUSEUM_LAT = 136;           // the middle of the Tech Museum's building, this far out from Highway 236
    const COLLECTOR_LAT = 48;         // collector avenue runs this far beside the freeway centreline
    const LANE_R = () => Road.types.freeway.median / 2 + Road.types.freeway.laneW * (Road.types.freeway.lanes - 0.5);   // rightmost lane
    const UP = new THREE.Vector3(0, 1, 0);
    const bridgeTargets = new Set(CITIES.filter(c => c.bridge).map(c => c.bridge.to));   // east-bay cities a bridge lands in
    // How far past a city its forward U-turn loop leaves the freeway. 1300, so that its merge
    // onto the other carriageway ends before a peninsula city's own exit at 1200. An east-bay
    // city a bridge lands in takes it 100 m sooner: the bridge comes ashore 2200 past the city
    // and its on-ramp turns under the freeway at 1760, in a half circle that the loop's own
    // (380 m past where it leaves) ran straight through, one deck a metre and a half above the
    // other: a car on either stopped dead against the other's edge (Oakland, Hayward; Dec 2026).
    const loopAt = (c) => bridgeTargets.has(c.id) ? 1200 : 1300;

    // Lift a flat centreline above the land (and city plateaus), define the freeway and its
    // cities. `specs` are city specs; `citySAt(k)` gives each city's arc length.
    function defineFreeway(name, pts, specs, citySAt, opts) {
        opts = opts || {};
        const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[2])), false, 'centripetal', 0.5);
        const probe = (sAt) => { const t = Math.min(1, sAt / curve.getLength()); const p = curve.getPointAt(t), tan = curve.getTangentAt(t).normalize(); return { p, tan, right: new THREE.Vector3().crossVectors(tan, UP).normalize() }; };
        const cities = [];
        specs.forEach((spec, k) => {
            const sC = citySAt(k), f = probe(sC);
            const side = spec.side !== undefined ? spec.side : (k % 2 === 0 ? 1 : -1);
            const cols = (spec.cols || 5) + (spec.suburb || 0), pitch = (spec.block || 60) + (spec.street || 18);   // (suburb: extra columns of small houses)
            const halfW = cols * pitch / 2;
            const center = f.p.clone().addScaledVector(f.right, side * (COLLECTOR_LAT + halfW + 30));
            const base = Terrain.height(center.x, center.z);
            const heading = Math.atan2(f.tan.x, f.tan.z) + (side < 0 ? Math.PI : 0);
            const city = City.define(Object.assign({}, spec, { center: { x: center.x, z: center.z }, heading, base, s: sC, side }));
            city.freewayFrame = f;
            cities.push(city); W.cities.push(city);
            if (spec.shape) spec.shape(city);                                   // e.g. San Francisco's bay
            if (spec.satellite) {                                               // a town reached only through the city (Sausalito)
                const sat = City.define(spec.satellite(city)); sat.parentCity = city; city.satellite = sat; W.cities.push(sat);
            }
        });
        // a branch freeway starts and ends at ground level (it is entered / left by ramps): its
        // first and last stretches get a point every 40 m so the climb can be shaped smoothly
        // (`highStart`: only the far end comes down to the ground; the start stays up at deck
        // height, where another freeway carries on from it: I-880 and Highway 256 start at the
        // same spot, back to back)
        const gS = !!opts.groundEnds && !opts.highStart, gE = !!opts.groundEnds;
        if (opts.groundEnds) {
            const dense = (a, b) => { const out = []; const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 40)); for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, 0, a[2] + (b[2] - a[2]) * k / n]); return out; };
            const n = pts.length;
            pts = [].concat(gS ? dense(pts[0], pts[1]).concat(dense(pts[1], pts[2])) : pts.slice(0, 2), pts.slice(2, n - 2), dense(pts[n - 2], pts[n - 1]), [pts[n - 1]]);
        }
        const chord = [0]; for (let i = 1; i < pts.length; i++) chord.push(chord[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
        const total = chord[chord.length - 1], CLIMB = 420;                  // 420 m from ground to deck height: about a 2% grade
        const fromGround = (i) => Math.min(gS ? chord[i] : Infinity, gE ? total - chord[i] : Infinity);   // metres along from an end that lies on the ground
        const lifted = pts.map((p, i) => {
            let g = -1e9;
            for (let dz = -120; dz <= 120; dz += 40) for (let dx = -40; dx <= 40; dx += 40) g = Math.max(g, Terrain.height(p[0] + dx, p[2] + dz));
            let y = g + 7;
            if (opts.lift) y = opts.lift(p[0], p[2], y);                        // (a bridge: up over the water)
            if (opts.groundEnds) {
                // ease from the ground at each end up to deck height with a smoothstep
                const fromEnd = fromGround(i);
                if (fromEnd < CLIMB) {
                    const end = gS && fromEnd === chord[i] ? pts[0] : pts[pts.length - 1];
                    const g0 = Terrain.height(end[0], end[2]) + Road.DRAPE, k = fromEnd / CLIMB, ease = k * k * (3 - 2 * k);
                    y = g0 + (Math.max(y, g0) - g0) * ease;
                }
            }
            return [p[0], y, p[2]];
        });
        // the dense end stretches: average each height with its neighbours so the deck
        // climbs without little humps where the land under it changes
        if (opts.groundEnds) for (let pass = 0; pass < 2; pass++) for (let i = 1; i < lifted.length - 1; i++) {
            if (fromGround(i) < CLIMB) lifted[i][1] = (lifted[i - 1][1] + 2 * lifted[i][1] + lifted[i + 1][1]) / 4;
        }
        // (and never under the land: the ease from the ground up to deck height cut through a hill
        // near the start of Highway 1)
        if (opts.groundEnds) lifted.forEach(p => { p[1] = Math.max(p[1], Terrain.height(p[0], p[2]) + Road.DRAPE + 0.5); });   // (half a metre clear: the land bulges a little between these points)
        const gapsRight = (opts.gapsRight || []).slice(), gapsLeft = (opts.gapsLeft || []).slice();
        cities.forEach((c, k) => {
            if (c.town) {                                                        // a town: a short exit and on-ramp on its own side, the far pair like a city, no loops
                if (c.side === 1) gapsRight.push([c.s - 700, c.s - 490], [c.s + 400, c.s + 610]);
                else gapsLeft.push([c.s + 490, c.s + 700], [c.s - 610, c.s - 400]);
                (c.side === 1 ? gapsLeft : gapsRight).push([c.s - 1050, c.s - 840], [c.s + 840, c.s + 1050]);
                return;
            }
            if (c.side === 1) { gapsRight.push([c.s - 1250, c.s - 1040]); gapsRight.push([c.s + 910, c.s + 1120]); }
            else { gapsLeft.push([c.s + 1040, c.s + 1250]); gapsLeft.push([c.s - 1120, c.s - 910]); }
            // the other carriageway's exit and on-ramp (loadFarRamps): the same 1000 m before and after the city
            (c.side === 1 ? gapsLeft : gapsRight).push([c.s - 1050, c.s - 840], [c.s + 840, c.s + 1050]);
            if (k < cities.length - 1) {
                const u = c.s + loopAt(c);
                gapsRight.push([u - 50, u + 160]); gapsLeft.push([u - 50, u + 160]);                 // forward U-turn (see loopAt)
                if (!c.bridge && !bridgeTargets.has(c.id)) { gapsLeft.push([c.s + 2240, c.s + 2450]); gapsRight.push([c.s + 2240, c.s + 2450]); }   // return U-turn (s+2400), unless a bridge interchange sits there
            }
        });
        // (`flushEnd`: another road carries straight on from this freeway's end, so its last metres
        // lie on the ground like a street and its side walls stop short of it)
        const fw = Road.define({ type: 'freeway', name, points: lifted, gapsRight, gapsLeft, segLen: 8, flushEnd: !!opts.flushEnd, openEnd: opts.openEnd || (opts.flushEnd ? 30 : 0), medianEnd: opts.openEnd || 0, openStart: opts.openStart || 0 });
        fw.cities = cities; fw.chunks = {}; fw.streamChunks = {}; fw.index = W.freeways.length;
        cities.forEach(c => { c.fw = fw; if (c.satellite) c.satellite.fw = fw; });
        W.freeways.push(fw);
        return fw;
    }

    const BAY_W = 2400;               // between US-101 and I-880; the water starts 230 m from each
    const BAY_N = 6600;               // the bay's north end is at z -6600 (it was -600: Highway 256 crosses the new water on the Carquinez Bridge)
    const X280 = 2000, X1 = 4200;     // I-280 and Highway 1 run north-south at these x, west of the peninsula cities
    const BEACH = 120;                // the sea starts this far west of Highway 1 (its far-side ramps run 62 m out)
    const SHORE = 230;
    const BRIDGE_Y = 12;              // bridge decks above the water
    // Each bridge interchange, measured from its peninsula city's s (the east-bay city shares
    // it). The bridge is a straight east-west road along s+2200, elevated from end to end:
    //   on the viaduct level: US-101 south exit (s+1760) onto the eastbound lane; the westbound
    //     lane's on-ramp merging onto 101 south (s+2640); and the mirror on I-880 north.
    //   at ground, passing under the freeway and under those ramps: a 101 north exit (s+2100)
    //     that joins the bridge as an on-ramp 320 m out; an exit off the westbound lane 320 m
    //     out that merges onto 101 north (s+2360); and the mirror pair for I-880 south.
    //   (The return U-turn loop that used to sit at s+2400 is left out for these cities.)
    const BR = { exit: 1760, q: 2200, merge: 2640, exitN: 2100, mergeN: 2360, exitE: 2640, mergeE: 1760, exitES: 2300, mergeES: 2040 };
    const DECK_END = 7.5;             // the bridge's height where its ramps meet it

    W.build = function () {
        // The big cities sit 8400 apart on each freeway, with two towns in every gap (3800 and
        // 6000 past the city, clear of the bridge interchange). Towns are small: a short exit and
        // on-ramp on their own side, plus the far-side pair so both directions can get off.
        const GAP = 8400, TOWN_AT = [3800, 6000];                     // (3800: the first town's far ramps clear the bridge interchange's)
        const bigP = CITIES.filter(c => !c.fw && !c.town && !c.south), townsP = CITIES.filter(c => !c.fw && c.town && !c.south);
        const bigE = CITIES.filter(c => c.fw === 1 && !c.town), townsE = CITIES.filter(c => c.fw === 1 && c.town);
        const cityS = bigP.map((c, k) => 1700 + k * GAP), cityS880 = bigE.map((c, k) => 1700 + k * GAP);
        // everything along a freeway in order: each city, then the two towns in the gap after it
        const lineUp = (big, towns, sAt, at) => { const out = []; big.forEach((c, k) => { out.push({ spec: c, s: sAt[k] }); if (k < big.length - 1) (at ? at(k) : TOWN_AT).forEach((off, m) => { const t = towns[k * 2 + m]; if (t) out.push({ spec: t, s: sAt[k] + off }); }); }); return out; };
        // (on I-880 the two towns after Hayward, Union City and Newark, sit 400 and 300 m further
        // south than the rule: the Highway 236 exit goes in between the Hayward bridge's ramps and
        // Union City's, and there was 580 m of free wall there for a pair of ramps that needs 860)
        const S236 = cityS880[1] + BR.q + 860;                              // where Highway 236 leaves I-880: 860 m south of the San Mateo-Hayward Bridge
        const peninsula = lineUp(bigP, townsP, cityS), eastBay = lineUp(bigE, townsE, cityS880, k => k === 1 ? [4200, 6300] : TOWN_AT);
        // ---- US-101 on to Los Angeles (the owner asked, Dec 31 2026: the real layout to Los
        // Angeles, with more cities). The real US-101 carries on south from San Jose through
        // Gilroy, Salinas, King City, Paso Robles, San Luis Obispo, Santa Maria, Santa Barbara and
        // Ventura to Los Angeles, so ours does too: the same freeway, 23 km longer, the places in
        // that order (cities.js marks them `south`), at these distances past San Jose. ----
        const SOUTH_AT = [3600, 6000, 8400, 10800, 13200, 15600, 18000, 20400, 24500];
        CITIES.filter(c => c.south).forEach((c, k) => peninsula.push({ spec: c, s: cityS[cityS.length - 1] + SOUTH_AT[k] }));
        // ---- US-101 down the peninsula: straight past each city, town and bridge interchange, a
        // gentle wiggle in between that fades in over 500 m (a hard switch left a jog in the deck) ----
        const zones = peninsula.map(e => [e.s - 1300, e.s + 1300]).concat(cityS.map(c => [c + 1500, c + 2900]));
        const wiggle = (s) => { let k = 1; zones.forEach(([a, b]) => { const out = s < a ? a - s : s > b ? s - b : 0; const t = Math.min(1, out / 500); k = Math.min(k, t * t * (3 - 2 * t)); }); return k; };
        const pts = [];
        for (let z = -200; z <= peninsula[peninsula.length - 1].s + 1100; z += 200) {
            const x = wiggle(z + 400) * 40 * Math.sin(z / 900) * Math.sin(z / 350);
            pts.push([x, 0, z]);
        }
        pts.unshift([0, 0, -400]);
        const sJoin = cityS[3] - 2000;                                      // I-880 merges in before San Jose
        const gapsRight = [[sJoin - 160, sJoin + 50]], gapsLeftE = [];
        const gapsLeft = [], gapsRightE = [];
        bigP.forEach((spec, k) => {
            if (!spec.bridge) return; const c = cityS[k];
            gapsRight.push([c + BR.exit - 50, c + BR.exit + 160], [c + BR.merge - 160, c + BR.merge + 50]);     // 101 south pair
            gapsLeft.push([c + BR.exitN - 160, c + BR.exitN + 50], [c + BR.mergeN - 50, c + BR.mergeN + 160]);  // 101 north pair
            gapsLeftE.push([c + BR.exitE - 220, c + BR.exitE + 110], [c + BR.mergeE - 110, c + BR.mergeE + 220]);   // 880 north pair
            gapsRightE.push([c + BR.exitES - 110, c + BR.exitES + 220], [c + BR.mergeES - 220, c + BR.mergeES + 110]);   // 880 south pair
        });
        const fw0 = defineFreeway('US-101', pts, peninsula.map(e => e.spec), k => peninsula[k].s, { gapsRight, gapsLeft });
        W.freeway = fw0;

        // ---- the bay: between the two shores the land drops to the sea bed; the shore strips
        // (freeway to water) are flat so the bridge ramps sit on level ground ----
        const BAY_Z1 = cityS880[cityS880.length - 1] + 5100;                 // the bay ends past the last east-bay city
        Terrain.shapers.push((x, z, h) => {
            if (x > -20 || x < -BAY_W + 20 || z < -BAY_N || z > BAY_Z1) return h;
            const inBay = x < -SHORE && x > -BAY_W + SHORE;
            let target = 1.0;                                               // flat shore
            if (inBay) { const edge = Math.min(-SHORE - x, x - (-BAY_W + SHORE)); const k = Math.max(0, Math.min(1, edge / 120)); target = 1.0 * (1 - k) + (-8) * k; }
            const fromFw = Math.min(-x, x + BAY_W) - 20;                    // blend back to the natural land under each freeway
            const kk = Math.max(0, Math.min(1, fromFw / 80));
            const zEdge = Math.max(0, Math.min(1, Math.min(z + BAY_N, BAY_Z1 - z) / 200));
            return h * (1 - kk * zEdge) + target * kk * zEdge;
        });
        W.water = { x: -BAY_W / 2, z: (BAY_Z1 - BAY_N) / 2, w: BAY_W - 2 * SHORE + 60, d: BAY_Z1 + BAY_N, y: -2 };
        // sand along both shores and under the water: from a few metres before the land starts to drop
        Terrain.sands.push((x, z) => {
            if (x > -20 || x < -BAY_W + 20 || z < -BAY_N || z > BAY_Z1) return 0;
            const out = Math.min(-SHORE - x, x - (-BAY_W + SHORE)), ends = Math.min(z + BAY_N, BAY_Z1 - z);   // metres out from the shoreline, and in from the bay's ends
            return Math.max(0, Math.min(1, (out + 12) / 22)) * Math.max(0, Math.min(1, (ends - 60) / 100));
        });

        // ---- I-880 up the east bay, then a long sweep in to join US-101 ----
        const e = [];
        // the sweep across the bay heads east-south-east, then one 320 m arc lands it beside 101
        // (48 m east of the centreline) pointing the same way, so the merge on-ramp starts straight
        const E = Road.at(fw0, sJoin - 500, COLLECTOR_LAT), hE = Math.atan2(E.tan.x, E.tan.z);   // (500: the merge ramp gets room to swing in and climb)
        const R = 320, hA = 72 * Math.PI / 180;                                 // approach heading (from +z toward +x)
        const C = [E.p.x + R * Math.sin(hE - Math.PI / 2), E.p.z + R * Math.cos(hE - Math.PI / 2)];   // the arc's centre
        const arc = (h) => [C[0] - R * Math.sin(h - Math.PI / 2), 0, C[1] - R * Math.cos(h - Math.PI / 2)];
        const S = arc(hA);
        // 880 runs dead straight until it is past the Dumbarton interchange (whose ramps reach
        // 720 m south of the bridge), then one wide 1200 m bend turns it onto the sweep's line.
        // It used to start turning 700 m before the bridge, which left those ramps folded up.
        const TURN = 1200, toLine = (-BAY_W - S[0]) / Math.sin(hA);            // along the sweep's line from S back to x = -BAY_W (negative)
        const z0 = S[2] + toLine * Math.cos(hA) - TURN * Math.tan(hA / 2);      // the bend starts here
        for (let z = -400; z < z0 - 200; z += 400) e.push([-BAY_W, 0, z]);
        for (let k = 0; k <= 6; k++) { const h = hA * k / 6; e.push([-BAY_W + TURN * (1 - Math.cos(h)), 0, z0 + TURN * Math.sin(h)]); }
        const left = -toLine - TURN * Math.tan(hA / 2);                         // straight run left between the bend and S
        [900, 450].forEach(d => { if (d < left - 100) e.push([S[0] - d * Math.sin(hA), 0, S[2] - d * Math.cos(hA)]); });
        for (let k = 0; k <= 5; k++) e.push(arc(hA + (hE - hA) * k / 5));
        e.push([E.p.x + E.tan.x * 60, 0, E.p.z + E.tan.z * 60]);
        gapsRightE.push([S236 - 430, S236 - 160], [S236 + 160, S236 + 430]);   // the Highway 236 exit and the on-ramp back, both on the southbound side
        const fw1 = defineFreeway('I-880', e, eastBay.map(x => x.spec), k => eastBay[k].s, { groundEnds: true, highStart: true, gapsLeft: gapsLeftE, gapsRight: gapsRightE });   // (highStart: Highway 256 carries on north from its start)
        W.junctions = [{ from: fw0, s: sJoin, to: fw1, kind: 'join' }];
        W.junctions.forEach(j => { j.city = fw0.cities.reduce((a, c) => Math.abs(c.s - j.s) < Math.abs(a.s - j.s) ? c : a); j.city.loadPad = 900; });

        // ---- I-280 and Highway 1: two more freeways west of the peninsula cities, each a straight
        // run south from level with San Francisco. They carry only towns, every one level with a
        // US-101 city (`beside`) and on the side facing it, and they are reached by the country
        // roads below rather than by interchanges: every stretch of US-101 already has a ramp on it.
        const westFreeway = (name, x, id) => {
            const specs = CITIES.filter(c => c.fw === id);
            const zOf = (spec) => fw0.cities.find(c => c.id === spec.beside).center.z;
            const z1 = Math.max(...specs.map(zOf)) + 1600;                       // (room for the last town's ramps and signs)
            const p = []; for (let z = -400; z < z1; z += 400) p.push([x, 0, z]); p.push([x, 0, z1]);
            const fw = defineFreeway(name, p, specs, k => zOf(specs[k]) + 400, { groundEnds: true });   // (it starts at z -400, so s = z + 400)
            fw.noRail = true;                                                   // (no stations out here, so no railway)
            return fw;
        };
        const fw280 = westFreeway('I-280', X280, 2), fwCoast = westFreeway('Highway 1', X1, 3);
        // the Pacific: west of Highway 1 the land flattens into a beach strip and drops to the sea
        Terrain.shapers.push((x, z, h) => {
            if (x < X1 + 20) return h;
            const beach = Math.min(1, (x - X1 - 20) / 80), sea = Math.max(0, Math.min(1, (x - X1 - BEACH) / 120));
            return (h * (1 - beach) + 1.0 * beach) * (1 - sea) - 8 * sea;
        });
        W.ocean = { x0: X1 + BEACH - 30, y: -2 };
        Terrain.sands.push((x, z) => Math.max(0, Math.min(1, (x - X1 - 48) / 26)));   // the beach, and the sea bed beyond it
        // ---- the country roads between them: from the far edge of a US-101 city west to its town
        // on I-280, and from two of those towns on (under the I-280 deck) to the coast ----
        const byId = (id) => W.cities.find(c => c.id === id);
        const farEdge = (c, row) => c.toWorld(-c.W / 2 - c.street / 2 - 2, c.streetZ(row));          // (local -x is away from its freeway)
        W.connectors = [];
        const connect = (name, a, b, from, to, under) => {
            const dx = b.x - a.x;
            // (straight out of each end, the two joined by a gentle S)
            const points = [[a.x, 0, a.z], [a.x + dx * 0.3, 0, a.z], [a.x + dx * 0.7, 0, b.z], [b.x, 0, b.z]];
            W.connectors.push({ name, a, b, points, from, to, under, road: null, signs: [] });
        };
        [['John Daly Blvd', 'sf', 'dalycity'], ['CA-92', 'sanmateo', 'crystalsprings'], ['CA-84 Woodside Rd', 'paloalto', 'woodside'], ['Stevens Creek Blvd', 'sanjose', 'cupertino']].forEach(([name, cityId, townId]) => {
            const c = byId(cityId), t = byId(townId);
            connect(name, farEdge(c, Math.round(c.rows / 2)), farEdge(t, 1), c, t, null);
        });
        [['Sharp Park Rd', 'dalycity', 'pacifica'], ['CA-92', 'crystalsprings', 'halfmoonbay']].forEach(([name, townId, coastId]) => {
            const t = byId(townId), c = byId(coastId);
            // it leaves the town's frontage road 38 m before the town centre: clear of the police
            // station (centre +12..+28) and of the far-side ramps that land at +60 and leave at -100
            const start = Road.at(fw280, t.s - 38, t.side * COLLECTOR_LAT).p;
            connect(name, start, farEdge(c, 1), t, c, fw280);
            const k = W.connectors[W.connectors.length - 1];
            k.points.splice(1, 1, [X280 + 70, 0, start.z], [start.x + (k.b.x - start.x) * 0.45, 0, start.z]);   // (straight under the deck first)
        });

        // ---- Fairies Boulevard and Highway 256 (the owner asked, Dec 2026): north of Sausalito.
        // The boulevard leaves the far end of Sausalito's middle street, the one the Golden Gate
        // road comes in by, and runs 800 m north (north is -z) into the southern end of Highway
        // 256, which carries on north to its one city, Napa. The two meet end to end with no
        // ramp: you drive straight on and you are on the freeway. Like every freeway here 256 is
        // defined pointing south, so it ends where the boulevard meets it; that end lies on the
        // ground (`flushEnd`) on a round pad of levelled land, or it would stand half a metre
        // proud of the boulevard.
        const saus = byId('sausalito'), napa = CITIES.filter(c => c.fw === 4);
        if (saus && napa.length) {
            const a = saus.toWorld(saus.streetX(Math.round(saus.cols / 2)), saus.D / 2 + saus.street / 2 + 2);
            const J = { x: a.x + 110, z: a.z - 800 };                           // where the boulevard becomes the freeway
            // (a round pad of level land: flat to 100 m out, back to the land's own shape by 200)
            const levelPad = (cx, cz) => {
                const padY = Terrain.height(cx, cz);
                const pad = (x, z, h) => { const k = Math.min(1, (200 - Math.hypot(x - cx, z - cz)) / 100); return k <= 0 ? h : h + (padY - h) * k * k * (3 - 2 * k); };
                pad.reach = { x: cx, z: cz, r: 200 };
                Terrain.shapers.push(pad);
            };
            levelPad(J.x, J.z);
            // Napa's centre is 3 km up the freeway. Past Napa (the owner asked, Dec 2026) the
            // freeway swerves east to the bay, crosses its northern water on the Carquinez Bridge,
            // turns south down the east shore and runs into the start of I-880: one road from
            // Oakland round the top of the bay to Napa. In the order its points are given (it
            // points south at Napa, like the rest) that is: north from I-880's start along
            // x = -BAY_W, a quarter circle west onto the bridge, the bridge along z = zB, a
            // quarter circle south, and the straight run past Napa to the boulevard.
            const R = 700, zTurn = J.z - 4300, zB = zTurn - R;                  // (the bends begin 1300 m past Napa's centre, clear of its far ramps)
            const p = [];
            for (let z = -400; z > zTurn + 100; z -= 400) p.push([-BAY_W, 0, z]);
            p.push([-BAY_W, 0, zTurn]);
            for (let k = 1; k <= 6; k++) { const h = k * Math.PI / 12; p.push([-BAY_W + R - R * Math.cos(h), 0, zTurn - R * Math.sin(h)]); }
            for (let x = -BAY_W + R + 300; x < J.x - R - 200; x += 300) p.push([x, 0, zB]);
            for (let k = 0; k <= 6; k++) { const h = k * Math.PI / 12; p.push([J.x - R + R * Math.sin(h), 0, zTurn - R * Math.cos(h)]); }
            for (let z = zTurn + 400; z < J.z - 100; z += 400) p.push([J.x, 0, z]);
            p.push([J.x, 0, J.z]);
            const flat = new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(q[0], 0, q[2])), false, 'centripetal', 0.5).getLength();
            // over the water the deck climbs from 8 m at each shore to 22 m in the middle of the bay
            const lift = (x, z, y) => { const into = Math.min(-SHORE - x, x + BAY_W - SHORE); if (into <= 0) return y; const k = Math.min(1, into / 600); return Math.max(y, 8 + 14 * k * k * (3 - 2 * k)); };
            // ---- I-580 (the owner asked, Dec 2026: "after the 256 bridge, from either side, there's
            // an exit that says 580... just a little bit of the freeway, no cities yet"). On the east
            // shore, 1100 m after Highway 256 comes off the bridge and has turned south, I-580
            // leaves it and runs 2.6 km east into the country, where it simply stops. The interchange
            // is a bay bridge's I-880 end turned half round (see bridgeSteps): 580 starts 200 m east
            // of 256 up at deck height, the southbound side of 256 (which is the east side) has its
            // exit and on-ramp on that level, and the northbound side's pair drop to the ground,
            // turn under the 256 deck and meet 580 320 m out. The land under it is levelled like
            // the bay's shore on the other side of the freeway, since ramps pass under ramps here.
            const sFork = 3600, zF = -400 - sFork, xF = -BAY_W - 200, FORK_LEN = 2600;   // (256 runs dead straight north from z -400 here, so s = -400 - z)
            const forkPad = (x, z, h) => {
                if (x > -BAY_W + 100) return h;                                 // (the shore beyond is level already)
                const k = Math.max(0, Math.min(1, (x + BAY_W + 700) / 200)) * Math.max(0, Math.min(1, (1000 - Math.abs(z - zF)) / 200));
                return h + (1.0 - h) * k * k * (3 - 2 * k);
            };
            forkPad.reach = { x: -BAY_W - 300, z: zF, r: 1300 };
            Terrain.shapers.push(forkPad);
            // ---- I-680 (the owner asked, Dec 2026: "after 580, there'll be an exit that will say
            // 680. After a little bit on 680, there'll be an exit called Farm Hill Road... and then
            // you reach San Ramon"). 1600 m along I-80 the same interchange again: I-680 leaves to
            // the south and runs 3.3 km, with the town of San Ramon 1700 m down it. The town's exit
            // and its frontage road are both called Farm Hill Road (cities.js). Past the 680 exit
            // I-80 still carries on a kilometre and stops, and so does 680 past San Ramon. ----
            const sFork2 = 1600, x680 = xF - sFork2, z680 = zF + 200, LEN680 = 3300;
            // (a block of level land, back to the land's own shape 200 m beyond its edges)
            const flatPad = (xa, xb, za, zb) => {
                const y = Terrain.height((xa + xb) / 2, (za + zb) / 2);
                const pad = (x, z, h) => { const k = Math.min(1, 1 - Math.max(xa - x, x - xb, za - z, z - zb) / 200); return k <= 0 ? h : h + (y - h) * k * k * (3 - 2 * k); };
                pad.reach = { x: (xa + xb) / 2, z: (za + zb) / 2, r: Math.hypot(xb - xa, zb - za) / 2 + 200 };
                Terrain.shapers.push(pad);
            };
            flatPad(x680 - 800, x680 + 800, zF - 150, zF + 600);                // under the 680 interchange
            // (the four gaps an interchange like this leaves in the walls of the road it is on: the same as a bridge leaves in I-880's)
            const forkGaps = (at) => ({ gapsLeft: [[at + 220, at + 550], [at - 550, at - 220]], gapsRight: [[at - 10, at + 320], [at - 380, at - 50]] });
            const fw256 = defineFreeway('Highway 256', p, napa, () => flat - 3000, Object.assign({ groundEnds: true, highStart: true, flushEnd: true, lift }, forkGaps(sFork)));
            fw256.noRail = true;
            // (a freeway that starts up at an interchange and stops on the ground: no walls on its last
            // 60 m, the middle one neither, so there is room to turn round where it stops)
            const stub = { groundEnds: true, highStart: true, flushEnd: true, openStart: 40, openEnd: 60 };
            // ---- I-80 to Truckee (the owner asked, Dec 31 2026: the real freeway to Truckee with the
            // real cities on it; he chose to rename this road, which was a 2.6 km stub called I-580).
            // It runs 12.4 km east past the 680 exit with Vallejo, Fairfield, Vacaville and Davis,
            // turns north in one 1200 m bend, and runs 15.6 km north with Sacramento (a city),
            // Roseville, Auburn, Colfax and Truckee, where it stops on the ground. The land rises
            // 90 m toward Truckee (`sierra`), as the real road climbs to Donner Pass. ----
            const EAST = 12400, R80 = 1200, NORTH = 15615;
            const xB = xF - EAST, xN = xB - R80, zN = zF - R80, zEnd80 = zN - NORTH;
            const sierra = (x, z, h) => {
                const k = Math.max(0, Math.min(1, (-9500 - z) / 10000)) * Math.max(0, Math.min(1, (3500 - Math.abs(x - xN)) / 1500));
                return h + 90 * k * k * (3 - 2 * k);
            };
            sierra.reach = { x: xN, z: -16000, r: 7600 };
            Terrain.shapers.push(sierra);
            levelPad(xN, zEnd80);                                               // where it stops, flat on the ground
            const p580 = []; for (let x = xF; x > xB + 100; x -= 400) p580.push([x, 0, zF]);
            for (let k = 0; k <= 6; k++) { const h = k * Math.PI / 12; p580.push([xB - R80 * Math.sin(h), 0, zN + R80 * Math.cos(h)]); }
            for (let z = zN - 400; z > zEnd80 + 100; z -= 400) p580.push([xN, 0, z]);
            p580.push([xN, 0, zEnd80]);
            const g2 = forkGaps(sFork2);
            const on80 = CITIES.filter(c => c.fw === 5), at80 = [4000, 6400, 8800, 10900, 16200, 20300, 22700, 25100, 28300];
            const fw580 = defineFreeway('I-80', p580, on80, k => at80[k], Object.assign({}, stub, { gapsRight: [[160, 370]].concat(g2.gapsRight), gapsLeft: [[160, 370]].concat(g2.gapsLeft) }));
            fw580.noRail = true;
            const p680 = []; for (let z = z680; z < z680 + LEN680 - 100; z += 400) p680.push([x680, 0, z]);
            p680.push([x680, 0, z680 + LEN680]);
            const fw680 = defineFreeway('I-680', p680, CITIES.filter(c => c.fw === 6), () => 1700, { openStart: 40, gapsRight: [[160, 370]], gapsLeft: [[160, 370]] });
            fw680.noRail = true;
            // ---- Highway 236 (the owner asked, Dec 2026: "a little after the Hayward Bridge, there's
            // an exit named 236. That's the name of the freeway, and 236 turns a little and goes to
            // San Ramon also"). It leaves I-880 860 m south of the San Mateo-Hayward Bridge, runs a
            // kilometre east, turns north in a 600 m bend and runs 12.6 km north, east of every
            // east-bay city, into the south end of I-680: the two meet end to end up at deck height,
            // like I-880 and Highway 256 at their starts (`joinEnd` on each names the other), so
            // I-680 no longer stops past San Ramon. On I-880 there is room for the southbound pair of
            // ramps only (the bridge's ramps, Union City's and the railway take the rest), so 236 is
            // left from I-880 South and runs back onto I-880 South; `branch.flip` says so. ----
            // (level land under the 236 ramps, on the land side of I-880 only: there is a hill there and
            // the on-ramp crossed the railway with less than a train's height under it)
            const pad236 = (x, z, h) => {
                const zm = S236 - 400, k = Math.min(1, (-BAY_W - 20 - x) / 30, 1 - Math.max(-BAY_W - 330 - x, zm - 330 - z, z - zm - 330) / 200);
                return k <= 0 ? h : h + (2 - h) * k * k * (3 - 2 * k);
            };
            pad236.reach = { x: -BAY_W - 255, z: S236 - 400, r: 620 };
            Terrain.shapers.push(pad236);
            const zJ = Road.at(fw1, S236, 0).p.z, zEnd = z680 + LEN680, R236 = 1000;
            const p236 = [];
            for (let x = -BAY_W - 200; x > x680 + R236 + 100; x -= 400) p236.push([x, 0, zJ]);
            for (let k = 0; k <= 6; k++) { const h = k * Math.PI / 12; p236.push([x680 + R236 - R236 * Math.sin(h), 0, zJ - R236 + R236 * Math.cos(h)]); }
            for (let z = zJ - R236 - 400; z > zEnd + 100; z -= 400) p236.push([x680, 0, z]);
            p236.push([x680, 0, zEnd]);
            // The Tech Museum stands beside 236's straight run north, 4.9 km past the bend (see updateMuseum):
            // level land for its road, car park and ramps, and the four gaps a town leaves in the walls.
            const zMus = 6900, yMus = Terrain.height(x680 + 110, zMus);
            const padMus = (x, z, h) => { const k = Math.min(1, 1 - Math.max(x680 - 90 - x, x - x680 - 230, zMus - 620 - z, z - zMus - 620) / 200); return k <= 0 ? h : h + (yMus - h) * k * k * (3 - 2 * k); };
            padMus.reach = { x: x680 + 70, z: zMus, r: 1060 };
            Terrain.shapers.push(padMus);
            const sMus = (-BAY_W - 200 - x680 - R236) + Math.PI / 2 * R236 + (zJ - R236 - zMus);   // how far along 236 that is
            const fw236 = defineFreeway('Highway 236', p236, [], () => 0, { openStart: 40,
                gapsRight: [[sMus - 700, sMus - 490], [sMus + 400, sMus + 610]], gapsLeft: [[sMus - 1050, sMus - 840], [sMus + 840, sMus + 1050]] });
            fw236.noRail = true;
            fw236.branch = { from: fw1, s: S236, exit: { 1: S236 - 380 }, label: 'North', stay: 'South', flip: true };
            fw680.joinEnd = fw236; fw236.joinEnd = fw680;
            {
                const s = Road.nearest(fw236, new THREE.Vector3(x680, yMus + 7, zMus)).s, c = Road.at(fw236, s, MUSEUM_LAT).p;
                W.museum = { fw: fw236, side: 1, s, x: c.x, z: c.z, name: 'Tech Museum', sub: 'Museum Way', exitNumber: 12, town: true, noLimit: true, roads: [], signs: [], meshes: [], bodies: [] };
                W.museum.gate = Road.at(fw236, s, COLLECTOR_LAT).p.clone(); W.museum.gate.y = yMus;   // on Museum Way in front of the car park: the address the big map gives
            }
            // (`branch`: a freeway that is reached from another one by an interchange at its start.
            // nav.js and selfdrive.js read where its exits leave that road for each direction, what
            // the boards call it (`label`), and what the two ways back onto that road are called:
            // `stay` for carrying straight on off its start, `up` for the exit 320 m before it)
            fw580.branch = { from: fw256, s: sFork, exit: { 1: sFork + 100, '-1': sFork + 440 }, label: 'East', stay: 'South', up: 'North' };
            fw680.branch = { from: fw580, s: sFork2, exit: { 1: sFork2 + 100, '-1': sFork2 + 440 }, label: 'South', stay: 'West', up: 'East' };
            // (the interchanges themselves: `a`..`b` is the line each is streamed by, see updateFork)
            W.forks = [
                { fw: fw256, to: fw580, s: sFork, tab: 'EXIT 80', upTo: napa[0] ? napa[0].name : 'North', stayTo: 'Oakland', a: { x: -BAY_W, z: zF }, b: { x: xF - sFork2, z: zF }, roads: [], signs: [] },
                { fw: fw580, to: fw680, s: sFork2, tab: 'EXIT 680', upTo: 'Sacramento', stayTo: fw256.name, a: { x: xF - sFork2 + 600, z: zF }, b: { x: xF - FORK_LEN, z: zF }, c: { x: x680, z: z680 + 900 }, roads: [], signs: [] },
                { fw: fw1, to: fw236, s: S236, tab: 'EXIT 236', flip: true, stayTo: (byId('fremont') || { name: 'South' }).name, a: { x: -BAY_W, z: zJ }, b: { x: -BAY_W - 900, z: zJ }, roads: [], signs: [] }
            ];
            // (it and I-880 start at the same spot, back to back and at the same height: traffic and
            // self-drive carry straight on from the one to the other, nav.js calls it one road)
            fw256.joinStart = fw1; fw1.joinStart = fw256;
            W.span = { fw: fw256, name: 'Carquinez Bridge', z: zB, x0: J.x - R, x1: -BAY_W + R, towers: [-650, -1350], anchors: [-300, -1700], group: null, signs: [] };
            // (straight out of the town, a gentle S, and the last 180 m dead in line with the freeway)
            W.connectors.push({ name: 'Fairies Boulevard', a, b: J, from: saus, to: byId('napa'), under: null, road: null, signs: [], joins: fw256,
                points: [[a.x, 0, a.z], [a.x, 0, a.z - 180], [(a.x + J.x) / 2, 0, (a.z + J.z) / 2], [J.x, 0, J.z + 180], [J.x, 0, J.z]] });
        }

        // Spawn on US-101 just north of San Francisco, in the right lane
        const sp = Road.at(fw0, 200, LANE_R());
        W.spawn.set(sp.p.x, sp.p.y + 1.2, sp.p.z);
        W.spawnYaw = Road.yawOf(sp.tan);
    };

    // The water's surface. It is one flat sheet, so the waves are in the shader: the slope of a
    // handful of ripples running different ways is worked out for every pixel from where it is
    // in the world and the time, and tilts the surface there. The lighting three.js already does
    // then gives the rest: the sun glitters in a path toward you, the sky shows in the water at a
    // low angle and the deep blue from above. (A plain shiny sheet copied the pale sky and looked
    // washed out; a matt one looked like paint.) Far away the small ripples are faded out, where
    // they would only flicker.
    function waterMaterial() {
        const m = new THREE.MeshStandardMaterial({ color: 0x0a3a66, roughness: 0.2, metalness: 0, envMapIntensity: 0.5, transparent: true, opacity: 0.95 });
        const clock = { value: 0 };
        m.userData.clock = clock;
        m.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = clock;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vWaterPos;')
                .replace('#include <project_vertex>', '#include <project_vertex>\nvWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>
                    uniform float uTime;
                    varying vec3 vWaterPos;
                    // the slope of one ripple: it runs along d, k is 2 pi over its length, w its speed, a its height
                    vec2 ripple(vec2 p, vec2 d, float k, float w, float a) { return d * (a * k * cos(dot(p, d) * k + uTime * w)); }
                    vec2 waterSlope(vec2 p, float far) {
                        p += 1.6 * sin(p.yx * 0.11 + uTime * 0.13);                    // (bent a little, so the rows do not look ruled)
                        vec2 big = ripple(p, vec2(0.83, 0.56), 0.21, 0.55, 0.30) + ripple(p, vec2(-0.37, 0.93), 0.33, 0.70, 0.17)
                                 + ripple(p, vec2(0.98, -0.21), 0.52, 0.95, 0.10);
                        vec2 small = ripple(p, vec2(0.45, 0.89), 1.3, 1.6, 0.045) + ripple(p, vec2(-0.71, -0.70), 2.1, 2.2, 0.028)
                                   + ripple(p, vec2(0.92, 0.39), 3.4, 2.9, 0.017) + ripple(p, vec2(-0.16, 0.99), 5.3, 3.8, 0.010);
                        return big / (1.0 + far * 0.0025) + small / (1.0 + far * 0.02);
                    }`)
                .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                    vec2 slope = waterSlope(vWaterPos.xz, length(vWaterPos - cameraPosition));
                    normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);`);
        };
        return m;
    }
    // the water sheet (built once the scene exists)
    W.buildWater = function () {
        if (!W.water || W.waterMesh) return;
        const w = W.water;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.d), waterMaterial());
        const tick = () => { m.material.userData.clock.value = (performance.now() / 1000) % 3600; };   // (the ripples move by the wall clock; kept small, for the shader's sums)
        m.onBeforeRender = tick;
        m.rotation.x = -Math.PI / 2; m.position.set(w.x, w.y, w.z); m.receiveShadow = true;
        game.scene.add(m); W.waterMesh = m;
        // the Pacific, from the beach west of Highway 1 out past the horizon
        const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 80000), m.material);      // (as far south as Los Angeles)
        sea.rotation.x = -Math.PI / 2; sea.position.set(W.ocean.x0 + 2000, W.ocean.y, 25000); sea.receiveShadow = true;
        sea.onBeforeRender = tick;
        game.scene.add(sea);
    };

    // The country roads stream by themselves (they belong to no one city): built when the
    // player is within 1800 m of one, dropped beyond 2600.
    function updateConnectors(pos) {
        W.connectors.forEach(k => {
            // distance from the straight line between its ends (the S between them strays little)
            const dx = k.b.x - k.a.x, dz = k.b.z - k.a.z;
            const t = Math.max(0, Math.min(1, ((pos.x - k.a.x) * dx + (pos.z - k.a.z) * dz) / (dx * dx + dz * dz)));
            const d = Math.hypot(pos.x - k.a.x - dx * t, pos.z - k.a.z - dz * t);
            if (!k.road && d < 1800) {
                k.road = Road.build({ type: 'avenue', name: k.name, conform: true, points: k.points });
                k.road.isConnector = true;
                if (k.under) { k.road.underFreeway = true; Road.removePiersNear(k.under, k.road); }
                // a sign at each end says where the road goes
                // (at an end that runs into a freeway the signs stand clear of the freeway's width, which
                // is wider than this road: one stood dead in line with its outer lane and the car
                // coming off Highway 256 hit it at 175 mph)
                const beside = k.road.width / 2 + 2.5, wide = k.joins ? Math.max(beside, k.joins.halfW + 3) : beside;
                [[0, 1, k.to], [k.road.length, -1, k.from]].forEach(([sAt, dir, town]) => {
                    const f = Road.at(k.road, sAt + dir * 14, dir * (sAt ? wide : beside));
                    f.p.y = Terrain.height(f.p.x, f.p.z) + 0.3;
                    const sign = Signs.plain(f.p, Signs.facingFrom(f.tan.clone().multiplyScalar(dir)), k.name.toUpperCase(), town.name.toUpperCase(), 5, 2.4);
                    k.signs.push(sign);
                });
                // (where it runs into a freeway: the freeway's shield, 40 m before the join)
                if (k.joins) {
                    const f = Road.at(k.road, k.road.length - 40, wide);
                    f.p.y = Terrain.height(f.p.x, f.p.z) + 0.3;
                    k.signs.push(Signs.plain(f.p, Signs.facingFrom(f.tan), k.joins.name.toUpperCase(), 'NORTH · ' + k.to.name.toUpperCase(), 4.4, 2.2));
                }
            } else if (k.road && d > 2600) {
                Road.remove(k.road); k.road = null;
                k.signs.forEach(sg => game.scene.remove(sg)); k.signs = [];
            }
        });
    }

    // The Carquinez Bridge: Highway 256 over the north of the bay. The deck is the freeway itself
    // (its piers go down to the sea bed); this adds what makes it a bridge to look at: two towers
    // that stand astride the deck, a cable each side with its hangers, and a name board at each
    // end. Built within 1800 m of the player and dropped past 2600, like the country roads.
    function updateSpan(pos) {
        const b = W.span; if (!b) return;
        const d = Math.hypot(pos.x - Math.max(b.x1, Math.min(b.x0, pos.x)), pos.z - b.z);
        if (b.group && d > 2600) {
            game.scene.remove(b.group); b.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); b.group = null;
            b.signs.forEach(sg => game.scene.remove(sg)); b.signs = [];
            return;
        }
        if (b.group || d > 1800) return;
        const fw = b.fw, V = (x, y, z) => new THREE.Vector3(x, y, z);
        const g = b.group = new THREE.Group(), grey = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.5, metalness: 0.4 });
        const sAt = (x) => Road.nearest(fw, V(x, 12, b.z)).s, deckAt = (x) => Road.at(fw, sAt(x), 0).p.y;
        const out = fw.halfW + 2.4, [t1, t2] = b.towers, [a1, a2] = b.anchors;      // (the legs and cables stand outside the walls)
        const low = deckAt((t1 + t2) / 2), top = low + 64;
        const box = (w, h, dd, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), grey); m.position.set(x, y, z); m.castShadow = true; g.add(m); };
        b.towers.forEach(x => {
            [-out, out].forEach(dz => box(3.6, top + 10, 3.6, x, (top - 10) / 2, b.z + dz));            // legs, from the sea bed up
            [deckAt(x) - 4, deckAt(x) + 24, top - 3].forEach(y => box(3.6, 4, out * 2 + 3.6, x, y, b.z));   // beams: under the deck, over it, at the top
        });
        // the cable's height at x: up from the deck to the first tower, a long dip to just over
        // the deck between the towers, and down again
        const cableY = (x) => {
            if (x > t1) { const u = (a1 - x) / (a1 - t1); return deckAt(a1) + 1.3 + (top - deckAt(a1) - 1.3) * u * u; }
            if (x < t2) { const u = (x - a2) / (t2 - a2); return deckAt(a2) + 1.3 + (top - deckAt(a2) - 1.3) * u * u; }
            const u = (t1 - x) / (t1 - t2); return top - (1 - Math.pow(2 * u - 1, 2)) * (top - low - 5);
        };
        [-out, out].forEach(dz => {
            const pts = []; for (let x = a1; x >= a2; x -= 25) pts.push(V(x, cableY(x), b.z + dz));
            g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.5, 6, false), grey));
            for (let x = a1 - 50; x > a2; x -= 50) { const y0 = deckAt(x) + 1, y1 = cableY(x); if (y1 - y0 > 1 && Math.abs(x - t1) > 5 && Math.abs(x - t2) > 5) box(0.25, y1 - y0, 0.25, x, (y0 + y1) / 2, b.z + dz); }
        });
        Batch.merge(g); game.scene.add(g);
        // the name, for drivers coming on from each shore
        [[sAt(b.x1) - 900, 1], [sAt(b.x0) + 200, -1]].forEach(([s, dir]) => {
            const f = Road.at(fw, s, dir * (fw.halfW + 2.5));
            b.signs.push(Signs.plain(f.p, Signs.facingFrom(f.tan.clone().multiplyScalar(dir)), 'CARQUINEZ', 'BRIDGE', 4.4, 2.2));
        });
    }

    // An interchange where one freeway leaves another (W.forks, see W.build: I-80 off Highway
    // 256, I-680 off I-80): six ramps and their boards, built when the player is within 1800 m
    // of it and dropped past 2600. It is the I-880 end of a bay bridge (bridgeSteps) turned half round, so every
    // distance along the freeway is the same. The points are given by the freeway's own frame
    // at the junction: `out` metres toward the side the new freeway leaves by (its left), and
    // `along` metres on up the freeway.
    function updateFork(k, pos) {
        const near = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(pos.x - a.x - dx * t, pos.z - a.z - dz * t); };
        const d = Math.min(near(k.a, k.b), k.c ? near(k.a, k.c) : Infinity);
        if (k.roads.length && d > 2600) {
            k.roads.forEach(r => { Traffic.unlinkRoad(r); Road.remove(r); }); k.roads = [];
            k.signs.forEach(sg => game.scene.remove(sg)); k.signs = [];
            return;
        }
        if (k.roads.length || d > 1800) return;
        const fw = k.fw, to = k.to, s = k.s, lr = LANE_R(), br = to.branch;
        const f = Road.at(fw, s, 0), away = f.right.clone().negate(), back = f.right.clone();
        const G = (out, along) => { const x = f.p.x - f.right.x * out + f.tan.x * along, z = f.p.z - f.right.z * out + f.tan.z * along; return new THREE.Vector3(x, Terrain.height(x, z) + Road.DRAPE, z); };
        const add = (r) => { Traffic.linkRamp(r); k.roads.push(r); return r; };
        const under = (r) => { r.underFreeway = true; Road.removePiersNear(fw, r); return r; };
        const first = Road.at(to, 0, lr), last = Road.at(to, 0, -lr);          // the new freeway's two outer lanes where it starts
        const name = to.name + ' ' + br.label, up = fw.name + ' ' + br.up, stay = fw.name + ' ' + br.stay;
        const board = (road, sAt, dir, tab, a, b, sub) => k.signs.push(Signs.exitBoard(road, sAt, dir, tab, [{ text: a }, { text: b, size: 44 }], sub));
        // (`flip`: the new freeway leaves by the right and there is room for that side's pair only,
        // Highway 236 off I-880: the near carriageway exits straight onto it 380 m before the
        // junction, and its lanes coming back run onto the same carriageway 380 m after)
        if (k.flip) {
            add(Road.exit(fw, s - 380, 1, first.p.clone(), first.tan, name, { keepY: true }));
            const back1 = add(Road.onramp(fw, s + 380, 1, last.p.clone(), last.tan.clone().negate(), stay, { keepY: true }));
            for (let li = 0; li < to.typeDef.lanes; li++) Traffic.link(to, 40, back1, 10, li, 1, -1, 1);
            [[s - 380 - 800, '1/2 MILE'], [s - 380 - 300, 'EXIT ONLY']].forEach(([sAt, sub]) => board(fw, sAt, 1, k.tab, to.name, br.label, sub));
            board(to, 470, -1, 'END', stay, k.stayTo, 'MERGE AHEAD');
            return;
        }
        // ---- up on the decks: the far carriageway exits straight onto the new freeway, and the new freeway's lanes coming back run onto it ----
        add(Road.exit(fw, s + 440, -1, first.p.clone(), first.tan, name, { keepY: true }));
        const home = add(Road.onramp(fw, s - 440, -1, last.p.clone(), last.tan.clone().negate(), stay, { keepY: true }));
        // (every lane coming back flows onto that ramp, or the traffic would vanish where the new freeway starts)
        for (let li = 0; li < to.typeDef.lanes; li++) Traffic.link(to, 40, home, 10, li, 1, -1, 1);
        // ---- on the ground: the near carriageway exits on its own side, turns under the deck and joins the new freeway 320 m out; and the way back ----
        const join = G(150, 60);
        add(under(Road.exit(fw, s + 100, 1, join, away, name, { via: [...underTurn(fw, s + 100 + 280, 1, 1), G(60, 110), G(67, 85), G(85, 67)] })));
        add(Road.onramp(to, 320, 1, join, away, name));
        const leave = G(150, -70);
        add(Road.exit(to, 320, -1, leave, back, up));
        add(under(Road.onramp(fw, s - 160, 1, leave, back, up, { via: [G(85, -77), G(67, -95), G(60, -120), ...underTurn(fw, s - 160 - 280, 1, -1).reverse()] })));
        // ---- boards: before each exit, on the new freeway coming back, and one where it stops ----
        [[s + 440 + 800, -1, '1/2 MILE'], [s + 440 + 300, -1, 'EXIT ONLY'], [s + 100 - 800, 1, '1/2 MILE'], [s + 100 - 300, 1, 'EXIT ONLY']].forEach(([sAt, dir, sub]) => board(fw, sAt, dir, k.tab, to.name, br.label, sub));
        board(to, 320 + 800, -1, 'EXIT', up, k.upTo, '1/2 MILE'); board(to, 320 + 300, -1, 'EXIT', up, k.upTo, 'EXIT ONLY');
        board(to, 470, -1, 'END', stay, k.stayTo, 'MERGE AHEAD');
        if (to.joinEnd) return;                                              // (I-680 runs on into Highway 236)
        const e = Road.at(to, to.length - 260, to.halfW + 3);
        e.p.y = Terrain.height(e.p.x, e.p.z) + 0.3;
        k.signs.push(Signs.plain(e.p, Signs.facingFrom(e.tan), to.name, 'ENDS HERE', 4.4, 2.2));
    }

    // Where I-880 merges into US-101: the on-ramp is built (and dropped) with San Jose
    function loadJunctions(city) {
        const fw0 = W.freeway, fw1 = W.freeways[1];
        if (!fw1 || city.fw !== fw0) return;
        W.junctions.forEach(j => {
            if (j.city !== city) return;
            const end = Road.at(fw1, fw1.length, LANE_R());
            const ramp = Road.onramp(fw0, j.s, 1, end.p, end.tan, fw0.name + ' South');
            city.roads.push(ramp); Traffic.linkRamp(ramp);
            // every southbound lane of I-880 flows onto the merge ramp, so no AI car stops dead at the end
            for (let li = 0; li < fw1.typeDef.lanes; li++) Traffic.link(fw1, fw1.length - 30, ramp, 0, li, 1, 1, 1);
            city.signs.push(Signs.exitBoard(fw1, fw1.length - 600, 1, 'END', [{ text: fw0.name + ' South' }, { text: city.name, size: 42 }], 'MERGE AHEAD'));
        });
    }

    // The ground ramps turn back on themselves under their freeway. This lays that U-turn as a
    // half circle: from the peel point at `s` (46 m out on side `dir`) round under the deck to
    // the same distance out on the bay side, as four points (45..180 degrees round). `way` is
    // the way to go from the peel point (+dir for an exit; -dir for an on-ramp, whose points
    // then need reversing). Each point keeps part of the peel's height, so the drop from (or
    // climb to) the viaduct is spread along the bend. One sharp corner here put cars in the wall.
    function underTurn(fw, s, dir, way) {
        const V = (x, y, z) => new THREE.Vector3(x, y, z), gnd = (x, z) => Terrain.height(x, z) + Road.DRAPE;
        const f = Road.at(fw, s, dir * (fw.width / 2 + 32)), mid = Road.at(fw, s, 0).p;
        const P = f.p.clone(); P.y -= 1.6;                                            // (the peel's last point sits 1.6 below the deck)
        const t = f.tan.clone().multiplyScalar(way), side = mid.clone().sub(P).setY(0).normalize();
        const r = Math.hypot(mid.x - P.x, mid.z - P.z), c = P.clone().addScaledVector(side, r);
        const lift = Math.max(0, P.y - gnd(P.x, P.z));
        return [[45, 0.7], [90, 0.4], [135, 0.15], [180, 0]].map(([deg, keep]) => {
            const a = deg * Math.PI / 180, q = c.clone().addScaledVector(side, -r * Math.cos(a)).addScaledVector(t, r * Math.sin(a));
            return V(q.x, gnd(q.x, q.z) + lift * keep, q.z);
        });
    }

    // A bay bridge with its own interchanges at both ends (see BR above). Built with the
    // peninsula city. `style`: suspension (Bay Bridge towers and cables), trestle (San Mateo: a
    // long low deck with a high-rise hump), low (Dumbarton).
    // (a generator, like cityRoadSteps which runs it: a `yield` ends one frame's share of the work.
    // The whole bridge with its twelve ramps in one frame was the longest stop of all)
    function* bridgeSteps(city) {
        const spec = city.bridge; if (!spec) return;
        const other = W.cities.find(c => c.id === spec.to); if (!other) return;
        const fwA = city.fw, fwB = other.fw, s = city.s;
        const addRoad = (r) => { city.roads.push(r); return r; };
        const link = (r) => { Traffic.linkRamp(r); return r; };

        // ---- the bridge itself: straight along zc, already up at DECK_END where it starts and ends ----
        const zc = Road.at(fwA, s + BR.q, 0).p.z;
        const xW = -200, xE = -BAY_W + 200;
        const hump = spec.style === 'trestle' ? 10 : spec.style === 'low' ? 6 : 0;
        const pts = [[xW, DECK_END, zc], [xW - 80, DECK_END + 1, zc], [xW - 190, BRIDGE_Y, zc]];
        for (let x = -550; x >= -BAY_W + 550; x -= 200) {
            const t = (x + 550) / (-BAY_W + 550 + 550);
            pts.push([x, BRIDGE_Y + hump * Math.sin(Math.PI * t) * (spec.style === 'trestle' ? (t > 0.55 && t < 0.85 ? 1 : 0.25) : 1), zc]);
        }
        pts.push([xE + 190, BRIDGE_Y, zc], [xE + 80, DECK_END + 1, zc], [xE, DECK_END, zc]);
        // gaps in the side barriers where the ground-level ramps join and leave mid-span (320 m in
        // from each end, see below): without them they ran into the bridge's own wall
        const bspec = { type: 'freeway', name: spec.name, points: pts, segLen: 8, openStart: 40, openEnd: 40 };
        const bridge = Road.define(bspec), bl = bridge.length;
        bspec.gapsRight = [[160, 370], [bl - 370, bl - 160]]; bspec.gapsLeft = [[160, 370], [bl - 370, bl - 160]];
        addRoad(bridge);
        bridge.isBridge = true;
        // the deck in stretches of about 400 m, one a frame, each ending on a whole segment
        const per = Math.round(CHUNK / bridge.segLen), segs = Math.round(bl / bridge.segLen);
        for (let a = 0, k = 0; a < segs; a += per, k++) {
            const b = Math.min(segs, a + per);
            Road.buildRange(bridge, (a + 0.01) * bridge.segLen, b === segs ? bl : (b - 0.01) * bridge.segLen, 'part' + k);
            yield;
        }
        const lr = LANE_R();
        const inW = Road.at(bridge, 0, lr), outW = Road.at(bridge, 0, -lr), inE = Road.at(bridge, bridge.length, lr), outE = Road.at(bridge, bridge.length, -lr);
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        const gnd = (x, z) => Terrain.height(x, z) + Road.DRAPE;
        const under = (r) => { r.underFreeway = true; Road.removePiersNear(fwA, r); Road.removePiersNear(fwB, r); return r; };
        const uTurn = underTurn;

        // ---- US-101, on the viaduct level: south exit onto the bridge, on-ramp back onto south ----
        addRoad(link(Road.exit(fwA, s + BR.exit, 1, inW.p.clone(), inW.tan, spec.name, { keepY: true })));
        addRoad(link(Road.onramp(fwA, s + BR.merge, 1, outW.p.clone(), outW.tan.clone().negate(), fwA.name + ' South', { keepY: true })));
        yield;
        // ---- US-101, at ground: north exit under the freeway, joining the bridge 320 m out; and the way back ----
        // (the ground ramps meet between the freeway and the bridge's end, x -150: the bridge
        // on-ramp's climb starts 280 m before its merge, at bridge s 40, so a start any further
        // out made the ramp run out, double back and climb over itself)
        const joinW = V(-150, gnd(-150, zc - 60), zc - 60);
        addRoad(link(under(Road.exit(fwA, s + BR.exitN, -1, joinW, V(-1, 0, 0), spec.name, { via: [...uTurn(fwA, s + BR.exitN - 280, -1, -1), V(-60, gnd(-60, zc - 110), zc - 110), V(-67, gnd(-67, zc - 85), zc - 85), V(-85, gnd(-85, zc - 67), zc - 67)] }))));
        addRoad(link(Road.onramp(bridge, 320, 1, joinW, V(-1, 0, 0), spec.name)));
        yield;
        const leaveW = V(-150, gnd(-150, zc + 70), zc + 70);                            // (past the exit's peel end at bridge s 40, x -240)
        addRoad(link(Road.exit(bridge, 320, -1, leaveW, V(1, 0, 0), fwA.name + ' North')));
        addRoad(link(under(Road.onramp(fwA, s + BR.mergeN, -1, leaveW, V(1, 0, 0), fwA.name + ' North', { via: [V(-85, gnd(-85, zc + 77), zc + 77), V(-67, gnd(-67, zc + 95), zc + 95), V(-60, gnd(-60, zc + 120), zc + 120), ...uTurn(fwA, s + BR.mergeN + 280, -1, 1).reverse()] }))));

        yield;
        // ---- I-880, on the viaduct level: the eastbound lane merges onto 880 north; 880 north exits onto the westbound lane ----
        const sE = Road.nearest(fwB, new THREE.Vector3(xE, 0, zc)).s;
        addRoad(link(Road.onramp(fwB, sE - 440, -1, inE.p.clone(), inE.tan, fwB.name + ' North', { keepY: true })));
        addRoad(link(Road.exit(fwB, sE + 440, -1, outE.p.clone(), outE.tan.clone().negate(), spec.name, { keepY: true })));
        yield;
        // ---- I-880, at ground: south exit under the freeway joining the westbound lane 320 m out; eastbound exit merging onto 880 south ----
        const joinE = V(xE - 50, gnd(xE - 50, zc + 60), zc + 60);
        // (the south exit's last three via points lay a 50 m radius arc, centre (xE - 90, zc + 110), into joinE's run: a tighter bend put cars into the wall;
        // the other three ground ramps get the same 50 m arc where they meet joinW, leaveW and leaveE)                       // (mirrors joinW: short of the climb start at bridge s length-40)
        addRoad(link(under(Road.exit(fwB, sE + 100, 1, joinE, V(1, 0, 0), spec.name, { via: [...uTurn(fwB, sE + 100 + 280, 1, 1), V(xE - 140, gnd(xE - 140, zc + 110), zc + 110), V(xE - 133, gnd(xE - 133, zc + 85), zc + 85), V(xE - 115, gnd(xE - 115, zc + 67), zc + 67)] }))));
        addRoad(link(Road.onramp(bridge, bridge.length - 320, -1, joinE, V(1, 0, 0), spec.name)));
        yield;
        const leaveE = V(xE - 50, gnd(xE - 50, zc - 70), zc - 70);
        addRoad(link(Road.exit(bridge, bridge.length - 320, 1, leaveE, V(-1, 0, 0), fwB.name + ' South')));
        addRoad(link(under(Road.onramp(fwB, sE - 160, 1, leaveE, V(-1, 0, 0), fwB.name + ' South', { via: [V(xE - 115, gnd(xE - 115, zc - 77), zc - 77), V(xE - 133, gnd(xE - 133, zc - 95), zc - 95), V(xE - 140, gnd(xE - 140, zc - 120), zc - 120), ...uTurn(fwB, sE - 160 - 280, 1, -1).reverse()] }))));

        yield;
        // towers and cables for the suspension spans
        if (spec.style === 'suspension') {
            const grey = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.5, metalness: 0.4 });
            const addTower = (x, h) => {
                [-9, 9].forEach(dz => { const t = new THREE.Mesh(new THREE.BoxGeometry(3.5, h, 3.5), grey); t.position.set(x, -8 + h / 2, zc + dz); t.castShadow = true; game.scene.add(t); city.meshes.push(t); });
                [BRIDGE_Y + 10, BRIDGE_Y + 35, BRIDGE_Y + h - 12].forEach(y => { const bx = new THREE.Mesh(new THREE.BoxGeometry(3.5, 4, 22), grey); bx.position.set(x, y, zc); game.scene.add(bx); city.meshes.push(bx); });
            };
            const cable = (x0, x1, top, side) => {
                const cp = []; for (let x = x0; x >= x1; x -= 20) { const t = (x - x0) / (x1 - x0); cp.push(new THREE.Vector3(x, top - (1 - Math.pow(2 * t - 1, 2)) * (top - BRIDGE_Y - 3), zc + side)); }
                const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cp), 40, 0.5, 6, false), grey); game.scene.add(m); city.meshes.push(m);
                for (let x = x0 - 40; x > x1 + 20; x -= 40) { const t = (x - x0) / (x1 - x0); const y = top - (1 - Math.pow(2 * t - 1, 2)) * (top - BRIDGE_Y - 3); const hg = new THREE.Mesh(new THREE.BoxGeometry(0.2, Math.max(0.5, y - BRIDGE_Y - 1), 0.2), grey); hg.position.set(x, (y + BRIDGE_Y + 1) / 2, zc + side); game.scene.add(hg); city.meshes.push(hg); }
            };
            [-700, -1200].forEach(x => addTower(x, 90));
            addTower(-1950, 110);
            [-9, 9].forEach(side => { cable(-380, -700, 70, side); cable(-700, -1200, 70, side); cable(-1200, -1520, 70, side); cable(-1620, -1950, 90, side); cable(-1950, -2280, 90, side); });
        }
        // boards: on 101 before the exit, on 880 before its exit, and a name plate on the deck
        [[s + BR.exit - 800, '1 MILE'], [s + BR.exit - 300, 'EXIT ONLY']].forEach(([sAt, sub]) => { city.signs.push(Signs.exitBoard(fwA, sAt, 1, 'EXIT ' + (city.exitNumber + 1) + 'B', [{ text: spec.name.replace(/^[A-Z0-9-]+ /, '') }, { text: other.name, size: 44 }], sub)); });
        [[s + BR.exitN + 800, '1 MILE'], [s + BR.exitN + 300, 'EXIT ONLY']].forEach(([sAt, sub]) => { city.signs.push(Signs.exitBoard(fwA, sAt, -1, 'EXIT ' + (city.exitNumber + 1) + 'A', [{ text: spec.name.replace(/^[A-Z0-9-]+ /, '') }, { text: other.name, size: 44 }], sub)); });
        [[sE + 100 - 800, '1 MILE'], [sE + 100 - 300, 'EXIT ONLY']].forEach(([sAt, sub]) => { city.signs.push(Signs.exitBoard(fwB, sAt, 1, 'EXIT ' + (other.exitNumber + 1) + 'A', [{ text: spec.name.replace(/^[A-Z0-9-]+ /, '') }, { text: city.name, size: 44 }], sub)); });
        [[sE + 440 + 800, '1 MILE'], [sE + 440 + 300, 'EXIT ONLY']].forEach(([sAt, sub]) => { city.signs.push(Signs.exitBoard(fwB, sAt, -1, 'EXIT ' + (other.exitNumber + 1) + 'B', [{ text: spec.name.replace(/^[A-Z0-9-]+ /, '') }, { text: city.name, size: 44 }], sub)); });
        const sg = Road.at(bridge, 420, bridge.halfW + 2.5); city.signs.push(Signs.plain(sg.p, Signs.facingFrom(sg.tan), spec.name.split(' ')[0], spec.name.split(' ').slice(1).join(' ').toUpperCase(), 4, 2));
    }

    // City-specific roads: collector avenue, exit ramp in, on-ramp out, signs, service station,
    // and the two U-turns on the way to the next city on that freeway.
    // Ramps meet the frontage road at a slant instead of running along it for 70 m (which
    // looked like a road laid down the middle of the road): `along` is the travel direction on
    // the frontage road, `toFw` points from it at the freeway, sign +1 leaves, -1 arrives.
    const SLANT = 22 * Math.PI / 180;         // with 12 m stubs the ramp ends stay on the frontage road, short of the rails
    function slant(along, toFw, sign) { return along.clone().multiplyScalar(Math.cos(SLANT)).addScaledVector(toFw, sign * Math.sin(SLANT)).normalize(); }
    // what a city's exit boards say: its name over "Downtown", or the name of the road the exit
    // leads to over the city's (San Ramon's exit is called Farm Hill Road)
    const boardLines = (city) => city.exitName ? [{ text: city.exitName }, { text: city.name, size: 48 }] : [{ text: city.name }, { text: city.sub || 'Downtown', size: 48 }];
    // A city's ramps, signs, bridge and junctions, once its streets stand. They used to be built
    // all in one frame, and the game stopped for a quarter of a second every time a town came
    // into range on the freeway (found Dec 2026, hunting the owner's freezes). So this is a
    // generator: every `yield` is where one frame's share of the work ends, and W.update asks
    // for the next share a frame later (or for all of it at once, for fast travel).
    function* cityRoadSteps(city) {
        const fw = city.fw, hw = fw.width / 2, d = city.side, T = !!city.town;
        // a town is compact: exit 650 before it, on-ramp merging 560 after, a short frontage road
        const sExit = city.s - d * (T ? 650 : 1200), sMerge = city.s + d * (T ? 560 : 1070);
        const pts = [];
        for (let k = T ? -360 : -780; k <= (T ? 300 : 700); k += 60) { const f = Road.at(fw, city.s + d * k, d * COLLECTOR_LAT); pts.push([f.p.x, 0, f.p.z]); }
        const collector = Road.build({ type: 'avenue', name: city.collectorName || (city.name + ' Frontage Rd'), conform: true, points: pts });
        city.roads.push(collector);
        city.collector = collector;
        yield;
        const land = Road.at(fw, city.s - d * (T ? 310 : 760), d * COLLECTOR_LAT);
        const exit = Road.exit(fw, sExit, d, land.p, slant(land.tan.clone().multiplyScalar(d), land.right.clone().multiplyScalar(-d), -1), 'Exit ' + city.exitNumber, { stub: 12, spread: T });   // (a town's exit is short: 340 m from the freeway to the frontage road)
        city.roads.push(exit); W.exits.push(exit);
        const leave = Road.at(fw, city.s + d * (T ? 170 : 620), d * COLLECTOR_LAT);   // (well before the climb, which starts 280 before the merge: a town's at s+280)
        const ramp = Road.onramp(fw, sMerge, d, leave.p, slant(leave.tan.clone().multiplyScalar(d), leave.right.clone().multiplyScalar(-d), 1), city.name + ' on-ramp', { stub: 12 });
        city.roads.push(ramp);
        Traffic.linkRamp(exit); Traffic.linkRamp(ramp);
        yield;
        const rail = !T && !fw.noRail;                                       // (towns have no train stop, nor has a city on a freeway with no railway: Napa)
        if (window.Train && !city.station && rail) { city.station = true; Train.station(city).forEach(m => city.meshes.push(m)); }
        if (rail) loadStationRoad(city, collector);
        if (city.extraRoads) city.extraRoads(city).forEach(r => city.roads.push(r));
        // connect the collector to the grid: short stubs from the collector to the nearest street column
        // (the freeway side is local +x: city.toWorld(+W/2, ...) is the column nearest the collector)
        for (let i = 0; i <= city.rows; i += 2) {
            const a = city.toWorld(city.W / 2 + 34, city.streetZ(i)), b = city.toWorld(city.W / 2 + city.street / 2, city.streetZ(i));
            const m = city.toWorld(city.W / 2 + 22, city.streetZ(i));
            city.roads.push(Road.build({ type: 'avenue', name: city.streets.ew[i % city.streets.ew.length], conform: true, points: [[a.x, 0, a.z], [m.x, 0, m.z], [b.x, 0, b.z]] }));
        }
        yield;
        // signs on the freeway: 1 mile, 1/2 mile, exit-only, gore, city limit, welcome
        const name = city.name.toUpperCase();
        const at = (sAt, lat) => { const f = Road.at(fw, sAt, d * lat); return { p: f.p, facing: Signs.facingFrom(f.tan.clone().multiplyScalar(d)) }; };
        const board = (sAt, sub) => { if (sAt < 60 || sAt > fw.length - 60) return; city.signs.push(Signs.exitBoard(fw, sAt, d, 'EXIT ' + city.exitNumber, boardLines(city), sub)); };
        board(sExit - d * 800, '1 MILE'); board(sExit - d * 400, '1/2 MILE'); board(sExit - d * 100, 'EXIT ONLY');
        const g = at(sExit + d * 210, hw + 1.5); city.signs.push(Signs.goreSign(g.p, g.facing, 'EXIT'));
        const limS = sExit - d * 1000;
        if (limS > 60 && limS < fw.length - 60) { const a = at(limS, hw + 2.6); city.signs.push(Signs.plain(a.p, a.facing, 'ENTERING', name, 5, 2.4)); }
        const wel = Road.at(exit, 300, Road.types.ramp.laneW / 2 + Road.types.ramp.shoulder + 1.5); city.signs.push(Signs.plain(wel.p, Signs.facingFrom(wel.tan), 'WELCOME TO', name, 5, 2.4));

        // workshop between the frontage road and the freeway, just past the exit (cities only):
        // pull in, the door comes down and your car gets fixed (Features.updateWorkshop). Also
        // where the tow truck drops you.
        if (!T) {
        const sW = city.s - d * 640;                                             // frontage-road s = 140
        const sv = Road.at(fw, sW, d * COLLECTOR_LAT), svOff = Road.at(fw, sW, d * STRIP_LAT);
        const svY = Terrain.height(svOff.p.x, svOff.p.z);
        const shop = new THREE.Group(); shop.position.set(svOff.p.x, svY, svOff.p.z); shop.rotation.y = faceRoad(svOff.p, sv.p);
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, map: Tex.facade, roughness: 0.8 });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.7 });
        const add = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || wallMat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; shop.add(m); return m; };
        // local +x faces the road (the door side); z runs along the road
        add(11, 0.2, 16, 0, 0.1, 0, darkMat);                       // floor slab
        add(0.3, 6, 16, -5.5, 3, 0);                                // back wall
        add(11, 6, 0.3, 0, 3, 8); add(11, 6, 0.3, 0, 3, -8);        // side walls
        add(11.6, 0.3, 16.6, 0, 6.1, 0, darkMat);                   // roof
        add(0.3, 2.2, 16, 5.5, 7.1, 0);                             // parapet (hides the raised door)
        add(0.3, 6, 5, 5.5, 3, 5.5); add(0.3, 6, 5, 5.5, 3, -5.5);  // front wall beside the 6-wide door
        add(0.3, 1.2, 6, 5.5, 5.4, 0);                              // header over the door
        const door = add(0.2, 4.8, 5.8, 5.45, 7.3, 0, new THREE.MeshStandardMaterial({ color: 0x8e98a4, roughness: 0.5, metalness: 0.4 }));
        for (let k = 0; k < 4; k++) { const groove = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 5.8), darkMat); groove.position.set(0, -1.8 + k * 1.2, 0); door.add(groove); }
        const lift = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 4.4), darkMat); lift.position.set(-0.5, 0.35, 0); shop.add(lift);   // car lift
        const sparks = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe08a })); sparks.position.set(-1.5, 1.2, 1.2); sparks.visible = false; shop.add(sparks);
        game.scene.add(shop); city.meshes.push(shop);
        // apron from the door to the road edge, and the sign beside it
        const ap = Road.at(fw, sW, d * (STRIP_LAT + 9.5));
        city.meshes.push(Road.drapedQuad(ap.p.x, ap.p.z, 8, Road.yawOf(sv.tan) + Math.PI / 2, new THREE.MeshStandardMaterial({ color: 0x6f6f6c, map: Tex.concrete, roughness: 0.95 }), Road.DRAPE + 0.02, 2));
        const sp = Road.at(fw, sW - d * 10, d * (STRIP_LAT + 9)); sp.p.y = svY + 0.3;
        city.signs.push(Signs.plain(sp.p, Signs.facingFrom(sv.tan.clone().multiplyScalar(d)) - Math.PI / 2, city.name.toUpperCase(), 'WORKSHOP', 4.5, 2.2));
        const bay = svOff.p.clone(); bay.y = svY;
        city.workshop = { city, center: bay, door, openY: 7.3, closedY: 2.5, sparks, state: 'open', t: 0 };
        }
        loadPoliceStation(city);
        city.servicePoint = Road.at(collector, 140, collector.lanes.find(l => l.dir === 1).offset).p.clone();
        yield;

        // U-turns toward the next city on this freeway: forward one at +1500, the other at +2400
        const k = fw.cities.indexOf(city);
        if (!T && k < fw.cities.length - 1) {
            const loops = (city.bridge || bridgeTargets.has(city.id)) ? [[loopAt(city), 1]] : [[1300, 1], [2400, -1]];
            for (const [off, dir] of loops) {
                const sU = city.s + off;
                const u = Road.uturn(fw, sU, dir, 'U-turn');
                city.roads.push(u); Traffic.linkRamp(u);
                const other = fw.name + (dir === 1 ? ' South' : ' North');
                const atU = (sAt, lat) => { const f = Road.at(fw, sAt, dir * lat); return { p: f.p, facing: Signs.facingFrom(f.tan.clone().multiplyScalar(dir)) }; };
                city.signs.push(Signs.exitBoard(fw, sU - dir * 400, dir, 'U-TURN', [{ text: 'U-Turn' }, { text: other, size: 48 }], '1/4 MILE'));
                city.signs.push(Signs.exitBoard(fw, sU - dir * 100, dir, 'U-TURN', [{ text: 'U-Turn' }, { text: other, size: 48 }], 'EXIT ONLY'));
                const gg = atU(sU + dir * 210, hw + 1.5); city.signs.push(Signs.goreSign(gg.p, gg.facing, 'U-TURN'));
                yield;
            }
        }
        loadFarRamps(city);
        loadCharger(city);                                                   // (after every ramp, so it can keep clear of them)
        yield;
        if (window.Peds) Peds.spawnCity(city);
        if (city.satellite) { City.load(city.satellite); if (window.Peds) Peds.spawnCity(city.satellite); }
        W.buildWater();
        yield;
        yield* bridgeSteps(city);
        yield;
        loadJunctions(city);
    }

    // The other carriageway's way in and out, so a city can be reached from both directions
    // (the U-turn loops used to be the only way). Its exit peels off 1000 m before the city
    // on the bay side, drops to the shore, swings under the deck and lands on the frontage
    // road heading the same way; the on-ramp leaves the frontage road past the city centre,
    // goes back under and climbs onto the carriageway 1000 m on. Both carry the city's exit
    // number, like a real freeway.
    function loadFarRamps(city) {
        const fw = city.fw, hw = fw.width / 2, d = city.side, e = -d, s = city.s;
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        const gnd = (sAt, lat) => { const f = Road.at(fw, sAt, lat); return V(f.p.x, Terrain.height(f.p.x, f.p.z) + Road.DRAPE, f.p.z); };
        const under = (r) => { r.underFreeway = true; Road.removePiersNear(fw, r); Traffic.linkRamp(r); city.roads.push(r); return r; };
        // in: after the peel (lateral 46 at s-720) the ramp runs along the shore at 60, then
        // crosses under the deck to the frontage road at 48 on the city side
        const land = Road.at(fw, s - e * 60, d * COLLECTOR_LAT);
        const exit = under(Road.exit(fw, s - e * 1000, e, land.p, slant(land.tan.clone().multiplyScalar(e), land.right.clone().multiplyScalar(-d), -1), 'Exit ' + city.exitNumber,
            { via: [gnd(s - e * 580, e * 62), gnd(s - e * 430, e * 58), gnd(s - e * 320, e * 34), gnd(s - e * 255, 0), gnd(s - e * 195, d * 24)], stub: 12 }));
        W.exits.push(exit);
        // out: the mirror image on the far side of the city centre
        const leave = Road.at(fw, s + e * 100, d * COLLECTOR_LAT);
        under(Road.onramp(fw, s + e * 1000, e, leave.p, slant(leave.tan.clone().multiplyScalar(e), leave.right.clone().multiplyScalar(-d), 1), city.name + ' on-ramp',
            { via: [gnd(s + e * 195, d * 24), gnd(s + e * 255, 0), gnd(s + e * 320, e * 34), gnd(s + e * 430, e * 58), gnd(s + e * 580, e * 62)], stub: 12 }));
        // the same boards the main exit has: 1 mile, 1/2 mile, exit only, gore, city limit
        const sExit = s - e * 1000;
        const at = (sAt, lat) => { const f = Road.at(fw, sAt, e * lat); return { p: f.p, facing: Signs.facingFrom(f.tan.clone().multiplyScalar(e)) }; };
        const board = (sAt, sub) => { if (sAt < 60 || sAt > fw.length - 60) return; city.signs.push(Signs.exitBoard(fw, sAt, e, 'EXIT ' + city.exitNumber, boardLines(city), sub)); };
        board(sExit - e * 800, '1 MILE'); board(sExit - e * 400, '1/2 MILE'); board(sExit - e * 100, 'EXIT ONLY');
        const g = at(sExit + e * 210, hw + 1.5); city.signs.push(Signs.goreSign(g.p, g.facing, 'EXIT'));
        const limS = sExit - e * 1000;
        if (!city.noLimit && limS > 60 && limS < fw.length - 60) { const a = at(limS, hw + 2.6); city.signs.push(Signs.plain(a.p, a.facing, 'ENTERING', city.name.toUpperCase(), 5, 2.4)); }
        const wel = Road.at(exit, 300, Road.types.ramp.laneW / 2 + Road.types.ramp.shoulder + 1.5); city.signs.push(Signs.plain(wel.p, Signs.facingFrom(wel.tan), 'WELCOME TO', city.name.toUpperCase(), 5, 2.4));
    }

    // Buildings beside the frontage road stand in the strip between it and the freeway (the
    // railway runs on the other side). `faceRoad` is the yaw that points a building's local +x
    // (its door side) at the road.
    const STRIP_LAT = 27;
    function faceRoad(center, road) { const v = new THREE.Vector3(road.x - center.x, 0, road.z - center.z).normalize(); return Math.atan2(-v.z, v.x); }
    // The police station: level with the city centre, where the strip is free (the far-side
    // ramps cross it 60 m either side and beyond). Known without loading (the robbery picks it
    // as a target), built with the city.
    // A charging station in the strip beside the frontage road (battery.js; the owner asked for one
    // in every city and town, Dec 2026): a white canopy on four posts over two bays painted green,
    // a charging post at the head of each bay with a lit screen and its cable, and a board. It
    // takes the first spot along the road that is clear of every ramp and road already built
    // (the police station stands at +12..+28, the far-side ramps land and leave near +60 and -100).
    function loadCharger(city) {
        const fw = city.fw, d = city.side;
        const clear = (c) => Road.all.every(r => r === fw || r === city.collector || !Object.keys(r.chunks).length || Road.nearest(r, c).dist - r.width / 2 > 10)
            && (W.connectors || []).every(k => k.points.every((q, i) => i === 0 || (() => { const a = k.points[i - 1], dx = q[0] - a[0], dz = q[2] - a[2]; const t = Math.max(0, Math.min(1, ((c.x - a[0]) * dx + (c.z - a[2]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(c.x - a[0] - dx * t, c.z - a[2] - dz * t) > 16; })()));
        let s0 = null;
        for (const off of [44, -66, -48, 95, -135, 150, -180]) { const c = Road.at(fw, city.s + d * off, d * 30).p; if (clear(c)) { s0 = city.s + d * off; break; } }
        if (s0 === null) return;
        const f = Road.at(fw, s0, d * 30), road = Road.at(fw, s0, d * COLLECTOR_LAT);
        const center = f.p.clone(); center.y = Terrain.height(center.x, center.z);
        const yaw = faceRoad(center, road.p);                                    // (local x toward the road, z along it)
        const g = new THREE.Group(); g.position.copy(center); g.rotation.y = yaw;
        const mat = (color, more) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.7 }, more));
        const white = mat(0xf2f4f6), steel = mat(0x9aa3ad, { metalness: 0.5, roughness: 0.4 }), dark = mat(0x1c2026), green = mat(0x2fbf5a, { emissive: 0x1a8a3a, emissiveIntensity: 0.6 });
        const add = (w, h, dd, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
        add(9, 0.35, 13, 0, 4.4, 0, white);                                      // the canopy
        add(9.1, 0.12, 13.1, 0, 4.2, 0, green);                                  // ...its lit green edge
        [[-4, -6], [-4, 6], [4, -6], [4, 6]].forEach(([x, z]) => add(0.3, 4.2, 0.3, x, 2.1, z, steel));
        const bays = [];
        [-3.2, 3.2].forEach(z => {
            add(0.7, 1.7, 0.45, -3.4, 0.85, z, white);                           // the charging post at the head of the bay
            add(0.05, 0.45, 0.32, -3.04, 1.25, z, green);                        // ...its screen
            add(0.08, 0.08, 1.4, -2.9, 0.6, z + 0.25, dark).rotation.x = 0.5;    // ...and its cable
            bays.push([0.3, z]);
        });
        const sign = Tex.textCanvas(512, 128, (c, w, h) => { c.fillStyle = '#1a8a3a'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 64px Helvetica, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('\u26A1 EV CHARGING', w / 2, h / 2 + 3); });
        [1, -1].forEach(sd => { const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: sign })); m.position.set(sd * 4.56, 5.3, 0); m.rotation.y = sd * Math.PI / 2; g.add(m); add(0.1, 1.5, 6, sd * 4.5, 5.3, 0, dark); });
        game.scene.add(g); city.meshes.push(g); g.updateMatrixWorld(true);
        // the bays, painted on the ground: green with a white outline
        const paint = new THREE.MeshStandardMaterial({ color: 0x1f9a48, roughness: 0.9 });
        const spots = bays.map(([x, z]) => g.localToWorld(new THREE.Vector3(x, 0, z)));
        spots.forEach(w => city.meshes.push(Road.drapedQuad(w.x, w.z, 6.5, yaw, paint, Road.DRAPE + 0.03, 2, 3)));
        [[-4, -6], [-4, 6], [4, -6], [4, 6]].forEach(([x, z]) => { const w = g.localToWorld(new THREE.Vector3(x, 0, z)); Solids.add(city, w.x, center.y, w.z, 0.2, 4); });
        [-3.2, 3.2].forEach(z => { const w = g.localToWorld(new THREE.Vector3(-3.4, 0, z)); Solids.add(city, w.x, center.y, w.z, 0.4, 1.7); });
        if (window.Battery) { Battery.chargers = Battery.chargers.filter(c => c.city !== city); Battery.chargers.push({ city, center, bays: spots, yaw: g.rotation.y }); }
    }
    W.policeStationAt = function (city) {
        const fw = city.fw, d = city.side;
        const sAt = city.s + d * 20;
        const f = Road.at(fw, sAt, d * STRIP_LAT), road = Road.at(fw, sAt, d * COLLECTOR_LAT);
        const center = f.p.clone(); center.y = Terrain.height(center.x, center.z) + 0.3;
        // the door is at the front, toward one end (local z -6), with the cell block behind it
        const yaw = faceRoad(center, road.p);
        const o = new THREE.Object3D(); o.position.copy(center); o.rotation.y = yaw; o.updateMatrixWorld(true);
        const door = o.localToWorld(new THREE.Vector3(7.6, 0, -6)); door.y = center.y;
        return { city, center, door, yaw };
    };
    function loadPoliceStation(city) {
        const st = W.policeStationAt(city); city.policeStation = st;
        const g = new THREE.Group(); g.position.copy(st.center); g.rotation.y = st.yaw;
        const wall = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, map: Tex.facade, roughness: 0.85 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.7 });
        const add = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || wall); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
        add(12, 3.8, 16, 0, 1.9, 0);                                        // the station (x toward the road, 12 deep, 16 long)
        add(12.4, 0.3, 16.4, 0, 3.95, 0, dark);                             // roof slab
        add(0.1, 2.2, 1.1, 6.03, 1.1, -6, new THREE.MeshStandardMaterial({ color: 0x1b2a44, roughness: 0.6 }));   // the door, road side, near one end
        [-1, 2.5, 6].forEach(z => add(0.1, 1.0, 1.4, 6.03, 2.3, z, new THREE.MeshStandardMaterial({ color: 0x9fc4ff, emissive: 0x4a70a0, emissiveIntensity: 0.4 })));
        const sign = Tex.textCanvas(512, 128, (ctx, w, h) => { ctx.fillStyle = '#17336b'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.font = 'bold 80px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('POLICE', w / 2, h / 2); });
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.2), new THREE.MeshBasicMaterial({ map: sign })); sm.position.set(6.06, 3.2, 0); sm.rotation.y = Math.PI / 2; g.add(sm);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0x3fa9ff, emissive: 0x2a80ff, emissiveIntensity: 1.2 })); lamp.position.set(6.2, 2.9, -4.6); g.add(lamp);
        game.scene.add(g); city.meshes.push(g);
        City.addBox(city, 12, 3.8, 16, st.center.x, st.center.y + 1.9, st.center.z, st.yaw);
    }

    // Station Rd: from the frontage road to a small lot beside the train stop. The stop is on
    // the line's side of the freeway (its cities' side), so normally no deck to pass under.
    function loadStationRoad(city, collector) {
        const fw = city.fw, d = city.side, sR = city.s + 40, line = Train.lineOf(fw);
        const lotLat = line.lat - line.sign * 10;                        // just this side of the rails
        const from = d * COLLECTOR_LAT, to = lotLat, n = Math.max(2, Math.round(Math.abs(to - from) / 12));
        const pts = [];
        for (let i = 0; i <= n; i++) {
            const lat = from + (to - from) * i / n;
            const f = Road.at(fw, sR, lat);
            pts.push([f.p.x, 0, f.p.z]);
        }
        const road = Road.build({ type: 'street', name: city.name + ' Station Rd', conform: true, points: pts });
        road.underFreeway = d !== line.sign;
        if (road.underFreeway) Road.removePiersNear(fw, road);
        city.roads.push(road);
        // the station car park: painted bays along the rails side, a P sign, a few cars parked
        const lot = Road.at(fw, sR, lotLat);
        const LOT_L = 30, LOT_W = 16;                                       // along the freeway x across it
        if (!W.lotTex) W.lotTex = Tex.textCanvas(600, 320, (ctx, Wd, H) => {
            ctx.drawImage(Tex.asphalt.image, 0, 0, Wd, H); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, 0, Wd, H);
            ctx.strokeStyle = 'rgba(240,240,235,0.85)'; ctx.lineWidth = 4;
            for (let x = 60; x <= Wd - 60; x += 56) { ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, 110); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, H - 10); ctx.lineTo(x, H - 110); ctx.stroke(); }
            ctx.font = 'bold 54px Helvetica, Arial, sans-serif'; ctx.fillStyle = 'rgba(240,240,235,0.85)'; ctx.textAlign = 'center'; ctx.fillText('P', Wd / 2, H / 2 + 18);
        });
        city.meshes.push(Road.drapedQuad(lot.p.x, lot.p.z, LOT_W, Road.yawOf(lot.tan), new THREE.MeshStandardMaterial({ map: W.lotTex, roughness: 0.95 }), Road.DRAPE + 0.02, 3, LOT_L));
        const ps = Road.at(fw, sR - LOT_L / 2 - 2, lotLat - LOT_W / 2 + 1); ps.p.y = Terrain.height(ps.p.x, ps.p.z) + 0.3;
        city.signs.push(Signs.plain(ps.p, Signs.facingFrom(ps.tan) + Math.PI / 2, 'P', 'STATION PARKING', 3, 2));
        if (window.Models && Models.ready) {
            const kinds = ['sedan', 'suv', 'hatchback-sports', 'van'], tints = [0xc8c8c8, 0x2a2a2e, 0x7a1f1f, 0x1f3f7a, 0xd9c36b];
            [-12, -5, 5, 12].forEach((k, i) => {                            // the middle bay on the rails side stays free for you
                if (Math.random() < 0.3) return;                                // some bays stay free
                const bay = Road.at(fw, sR + k, lotLat + (i % 2 ? 1 : -1) * (LOT_W / 2 - 3.2));
                const car = Models.car(kinds[i % kinds.length], tints[Math.floor(Math.random() * tints.length)], 4.4, { wheels: true });
                car.position.set(bay.p.x, Terrain.height(bay.p.x, bay.p.z) + Road.DRAPE + 0.02, bay.p.z);
                car.rotation.y = Road.yawOf(bay.tan) + Math.PI / 2;
                game.scene.add(car); city.meshes.push(car);
            });
        }
        const sg = Road.at(fw, sR - 8, d * (COLLECTOR_LAT + 7)); sg.p.y = Terrain.height(sg.p.x, sg.p.z) + 0.3;
        city.signs.push(Signs.plain(sg.p, Signs.facingFrom(sg.tan.clone().multiplyScalar(d)), 'TRAIN', 'STATION ' + (d === 1 ? '\u2190' : '\u2192'), 3.6, 2));
    }

    // The freeway the player is closest to (and the arc length there)
    W.freewayAt = function (pos) {
        let best = null, bn = null;
        W.freeways.forEach(fw => { const n = Road.nearest(fw, pos); if (!bn || n.dist < bn.dist) { best = fw; bn = n; } });
        return { fw: best, n: bn };
    };

    // A city with a bay bridge owns the bridge and both its interchanges, so it must stay loaded
    // while the player is anywhere along the bridge or near either end of it: past the middle of
    // the bay its own freeway is more than 1600 m away and would otherwise unload the city, and
    // the bridge with it, from under the car (and coming from the far shore the bridge would not
    // be there yet when you reach its exit)
    function bridgeHolds(city, pos) {
        if (!city.bridge) return false;
        if (city.bridgeZ === undefined) city.bridgeZ = Road.at(city.fw, city.s + BR.q, 0).p.z;
        return pos.x < 400 && pos.x > -BAY_W - 400 && Math.abs(pos.z - city.bridgeZ) < 2600;   // (2.6 km: from the far shore the bridge exit has to exist well before you reach it)
    }

    // Stream freeway chunks and cities around the player, on every freeway
    let frame = 0;
    // The Tech Museum (the owner asked, Dec 2026: an exit called Tech Museum on Highway 236, where
    // you park your car and go inside). It stands beside the freeway like a town with nothing in
    // it but its frontage road, Museum Way: a town's four ramps (its own side's exit and on-ramp,
    // and the other carriageway's pair under the deck, `loadFarRamps`), then a car park, then the
    // building, whose door places.js takes you in by (`Places.extra`). Built within 1800 m and
    // dropped past 2600, like the interchanges. Everything is laid out in one Group standing at
    // the middle of the building, its +z toward the freeway (the front) and x along the road.
    function updateMuseum(pos) {
        const m = W.museum; if (!m) return;
        const dist = Math.hypot(pos.x - m.x, pos.z - m.z);
        if (m.built && dist > 2600) {
            m.roads.forEach(r => { Traffic.unlinkRoad(r); Road.remove(r); }); m.roads = [];
            m.signs.forEach(sg => game.scene.remove(sg)); m.signs = [];
            m.meshes.forEach(o => { game.scene.remove(o); o.traverse(c => { if (c.geometry) c.geometry.dispose(); }); }); m.meshes = [];
            m.bodies.forEach(b => game.world.removeBody(b)); m.bodies = [];
            Solids.drop(m);
            if (window.Places) Places.extra = Places.extra.filter(p => p !== m.place);
            m.built = m.loaded = false;
            return;
        }
        if (m.built || dist > 1800) return;
        m.built = true;
        const fw = m.fw, d = m.side, s = m.s, hw = fw.width / 2;
        // the road and the ramps, as a town has them
        const sExit = s - d * 650, sMerge = s + d * 560, pts = [];
        for (let k = -360; k <= 300; k += 60) { const f = Road.at(fw, s + d * k, d * COLLECTOR_LAT); pts.push([f.p.x, 0, f.p.z]); }
        const way = Road.build({ type: 'avenue', name: 'Museum Way', conform: true, points: pts });
        const land = Road.at(fw, s - d * 310, d * COLLECTOR_LAT);
        const exit = Road.exit(fw, sExit, d, land.p, slant(land.tan.clone().multiplyScalar(d), land.right.clone().multiplyScalar(-d), -1), 'Exit ' + m.exitNumber, { stub: 12, spread: true });
        const leave = Road.at(fw, s + d * 170, d * COLLECTOR_LAT);
        const ramp = Road.onramp(fw, sMerge, d, leave.p, slant(leave.tan.clone().multiplyScalar(d), leave.right.clone().multiplyScalar(-d), 1), m.name + ' on-ramp', { stub: 12 });
        m.roads.push(way, exit, ramp); Traffic.linkRamp(exit); Traffic.linkRamp(ramp);
        const board = (sAt, sub) => m.signs.push(Signs.exitBoard(fw, sAt, d, 'EXIT ' + m.exitNumber, boardLines(m), sub));
        board(sExit - d * 800, '1 MILE'); board(sExit - d * 400, '1/2 MILE'); board(sExit - d * 100, 'EXIT ONLY');
        const gore = Road.at(fw, sExit + d * 210, d * (hw + 1.5)); m.signs.push(Signs.goreSign(gore.p, Signs.facingFrom(gore.tan.clone().multiplyScalar(d)), 'EXIT'));
        loadFarRamps(m);

        // the building and what is in front of it
        const f = Road.at(fw, s, 0), out = f.right.clone().multiplyScalar(d);
        const y0 = Terrain.height(m.x, m.z), yaw = Math.atan2(-out.x, -out.z);
        const g = new THREE.Group(); g.position.set(m.x, y0, m.z); g.rotation.y = yaw;
        const mat = (color, more) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.8 }, more));
        const white = mat(0xe9edf1), dark = mat(0x20262e, { roughness: 0.6 }), orange = mat(0xff7a1a, { roughness: 0.5 }), steel = mat(0xb9c2cc, { roughness: 0.3, metalness: 0.7 });
        const glass = mat(0x27425e, { roughness: 0.12, metalness: 0.7, emissive: 0x1b3a5a, emissiveIntensity: 0.5 });
        const put = (geom, material, x, y, z) => { const o = new THREE.Mesh(geom, material); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
        const box = (w, h, dd, material, x, y, z) => put(new THREE.BoxGeometry(w, h, dd), material, x, y, z);
        const BW = 64, BD = 44, BH = 16, front = BD / 2;
        box(BW, BH, BD, white, 0, BH / 2, 0);                                   // the block: three floors
        box(52, 10.8, 0.5, glass, 0, 6.6, front + 0.1);                         // the glass front
        [4.8, 8.4].forEach(y => box(52.4, 0.35, 0.7, white, 0, y, front + 0.15));   // a band at each floor
        for (let x = -22; x <= 22; x += 5.5) box(0.3, 10.8, 0.7, white, x, 6.6, front + 0.15);
        box(BW + 1, 0.5, BD + 1, dark, 0, BH + 0.25, 0);                        // the roof's edge
        box(12, 0.4, 6, orange, 0, 3.7, front + 3);                             // the canopy over the way in, on two posts
        [-5.4, 5.4].forEach(x => box(0.35, 3.7, 0.35, steel, x, 1.85, front + 5.6));
        box(4.2, 3, 0.25, dark, 0, 1.5, front + 0.4);                           // the doors
        const name = Tex.textCanvas(1024, 128, (ctx, w, h) => {
            ctx.fillStyle = '#131d29'; ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(70, h / 2, 34, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffffff'; ctx.font = 'bold 92px Helvetica, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TECH MUSEUM', w / 2 + 40, h / 2 + 4);
        });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.25), new THREE.MeshBasicMaterial({ map: name })); sign.position.set(0, 14, front + 0.3); g.add(sign);
        // on the roof: an observatory dome and a mast with a red light
        put(new THREE.SphereGeometry(8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), steel, -17, BH + 0.5, -4);
        box(0.25, 6.5, 3, dark, -17, BH + 4, 3.4);                              // (the slot the telescope looks out of)
        box(0.8, 11, 0.8, steel, 22, BH + 5.5, -8); put(new THREE.SphereGeometry(0.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }), 22, BH + 11.4, -8);
        // on the forecourt: a rocket on a stand
        const rx = -20, rz = front + 4.5;
        box(3.4, 0.6, 3.4, dark, rx, 0.3, rz);
        put(new THREE.CylinderGeometry(0.9, 0.9, 6, 16), white, rx, 4.2, rz);
        put(new THREE.ConeGeometry(0.9, 2.2, 16), orange, rx, 8.3, rz);
        put(new THREE.CylinderGeometry(0.6, 0.85, 0.7, 16), dark, rx, 0.95, rz);
        for (let k = 0; k < 4; k++) { const fin = box(0.12, 1.8, 1.1, orange, rx + Math.cos(k * Math.PI / 2) * 1.1, 2.0, rz + Math.sin(k * Math.PI / 2) * 1.1); fin.rotation.y = -k * Math.PI / 2 + Math.PI / 2; }
        // the car park, from the building's steps out to the edge of Museum Way: one flat sheet
        // (the land is level here) with the bays painted on it, ten pixels to the metre. From
        // the building outward: paving, a row of bays, an aisle, two rows back to back, an
        // aisle, a row, and open tarmac beside the road. A striped walk leads up the middle.
        const PW = 110, PD = MUSEUM_LAT - COLLECTOR_LAT - 8 - front, px = 10;
        const paint = Tex.textCanvas(PW * px, Math.round(PD * px), (ctx, w, h) => {
            ctx.fillStyle = '#3b3d40'; ctx.fillRect(0, 0, w, h);
            for (let k = 0; k < 2600; k++) { ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'; ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
            ctx.fillStyle = '#b9b4a8'; ctx.fillRect(0, 0, w, 8 * px);          // paving along the front
            ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; for (let x = 0; x < w; x += 2 * px) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 8 * px); ctx.stroke(); }
            ctx.fillStyle = '#f2f2ee';
            const row = (z, deep) => { for (let x = 5 * px; x <= w - 5 * px + 1; x += 2.7 * px) { if (Math.abs(x - w / 2) < 5 * px) continue; ctx.fillRect(x - 1.5, z * px, 3, deep * px); } };
            row(8, 5); row(20, 10); row(37, 5);
            ctx.fillRect(5 * px, 25 * px - 1.5, w - 10 * px, 3);               // the line between the two rows back to back
            for (let z = 9; z < 42; z += 2) ctx.fillRect(w / 2 - 2 * px, z * px, 4 * px, 1 * px);   // the walk up the middle
            ctx.fillStyle = '#3b3d40'; ctx.fillRect(w / 2 - 5 * px, 25 * px - 4, 10 * px, 8);
        });
        const lot = new THREE.Mesh(new THREE.PlaneGeometry(PW, PD).rotateX(-Math.PI / 2), mat(0xffffff, { map: paint, roughness: 0.95 }));
        lot.position.set(0, 0.07, front + PD / 2); lot.receiveShadow = true; g.add(lot);
        // lamps along the lines between the rows, out of the aisles
        [front + 8, front + 25, front + 42].forEach(z => [-40.1, -13.1, 13.9, 40.9].forEach(x => {
            box(0.22, 7, 0.22, steel, x, 3.5, z); box(1.6, 0.18, 0.5, steel, x, 7, z);
            put(new THREE.BoxGeometry(1.2, 0.08, 0.4), new THREE.MeshBasicMaterial({ color: 0xfff2c8 }), x, 6.88, z);
            const w = new THREE.Vector3(x, 0, z).applyAxisAngle(UP, yaw).add(g.position);
            Solids.add(m, w.x, y0, w.z, 0.2, 7);                               // (the car hits a lamp post)
        }));
        game.scene.add(g); m.meshes.push(g);
        City.addBox(m, BW, BH, BD, m.x, y0 + BH / 2, m.z, yaw);
        // the door, for somebody on foot
        const door = new THREE.Vector3(0, 0, front + 1.6).applyAxisAngle(UP, yaw).add(g.position);
        m.place = { kind: 'museum', name: 'TECH MUSEUM', p: door, centre: new THREE.Vector3(m.x, y0, m.z), yaw };
        if (window.Places) Places.extra.push(m.place);
        m.yaw = yaw;                                                      // (museum.js lays the car park's comings and goings out in this frame)
        m.parking = new THREE.Vector3(8, 0, front + 16.5).applyAxisAngle(UP, yaw).add(g.position);   // a spot in the first aisle
        m.loaded = true;                                                  // (selfdrive.js waits for this, as for a city's streets)
    }

    W.update = function (pos, force) {
        frame++;
        Signs.update();                                 // (a board with a post in a road just built is moved)
        W.freeways.forEach(fw => {
            if (force || frame % 10 === 1) { const n = Road.nearest(fw, pos); fw.lastS = n.s; fw.lastDist = n.dist; }
            if (fw.lastS === undefined) return;
            // only stream a freeway the player is near: the other side of the bay (2400 m away)
            // stays unbuilt until you are most of the way across a bridge
            const active = fw.lastDist < 1600;
            const c0 = Math.floor((fw.lastS - LOAD_DIST) / CHUNK), c1 = Math.floor((fw.lastS + LOAD_DIST) / CHUNK);
            if (active) for (let c = Math.max(0, c0); c <= c1; c++) {
                const s0 = c * CHUNK, s1 = Math.min(fw.length, (c + 1) * CHUNK);
                if (s0 >= fw.length) break;
                if (!fw.streamChunks[c]) { fw.streamChunks[c] = Road.buildRange(fw, s0, s1, 'c' + c); if (window.Train && !fw.noRail) Train.buildRange(fw, s0, s1, 'c' + c); }
            }
            Object.keys(fw.streamChunks).forEach(k => {
                const c = +k, mid = (c + 0.5) * CHUNK;
                if (!active || Math.abs(mid - fw.lastS) > DROP_DIST) { Road.dropRange(fw, 'c' + c); if (window.Train && !fw.noRail) Train.dropRange(fw, 'c' + c); delete fw.streamChunks[k]; }
            });
            fw.cities.forEach(city => {
                // towns are small and close together: they come and go over a shorter range
                const d = Math.abs(city.s - fw.lastS), pad = (city.loadPad || 0) - (city.town ? 800 : 0);
                const holds = bridgeHolds(city, pos);                      // its bridge is in use: the city (which owns it) stays
                // (a city coming into range is built a step a frame: City.loadStep says when it is whole)
                // (its ramps, signs and bridge after that: one share a frame, all of it at once when forced)
                const share = () => { while (city.roadSteps) { if (city.roadSteps.next().done) { city.roadSteps = null; if (window.Train && !city.fw.noRail) Train.refresh(city); } if (!force) break; } };
                share();
                if (!city.loaded && ((active && d < LOAD_DIST + 1500 + pad) || holds)) { if (force) City.load(city); if (City.loadStep(city)) { city.roadSteps = cityRoadSteps(city); if (force) share(); } }
                else if ((city.loaded || city.steps) && !holds && (!active || d > DROP_DIST + 1700 + pad)) { City.unload(city); if (city.satellite) City.unload(city.satellite); }
            });
        });
        if (force || frame % 10 === 1) { updateConnectors(pos); updateSpan(pos); (W.forks || []).forEach(k => updateFork(k, pos)); updateMuseum(pos); }
    };

    // Fast travel: drop the player on the city's freeway half a mile before its exit, on the
    // carriageway the exit is on (a mile out would land inside the bridge interchange, in its
    // exit lane, and the lane leads to the bay instead of the city)
    W.travelTo = function (city) {
        const d = city.side, fw = city.fw;
        const s = Math.max(100, Math.min(fw.length - 100, city.s - d * ((city.town ? 650 : 1200) + 500)));
        const f = Road.at(fw, s, d * LANE_R());
        Terrain.update(f.p);
        W.update(f.p, true);
        Car.teleport(f.p.x, f.p.y + 1.2, f.p.z, Road.yawOf(f.tan.clone().multiplyScalar(d)));
    };

    W.speedLimitAt = function (pos) {
        const city = City.at(pos);
        if (city) return 30;
        // on the freeway deck the limit is 65 even where an exit peels off beside you
        const near = W.freewayAt(pos);
        if (near.fw && near.n.dist < near.fw.width / 2 + 1.5 && Math.abs(pos.y - near.n.frame.p.y) < 4) return 65;
        let best = null, bd = Infinity;
        Road.all.forEach(r => { const n = Road.nearest(r, pos); if (n.dist < bd) { bd = n.dist; best = r; } });
        if (best && bd < best.width) return best.type === 'freeway' ? 65 : best.type === 'ramp' ? 35 : 45;
        return 65;
    };

    W.areaAt = function (pos) {
        const city = City.at(pos);
        if (city) return city.name;
        const port = window.Airport && Airport.at(pos);
        if (port) return port.name;
        let best = null, bd = Infinity;
        Road.all.forEach(r => { const n = Road.nearest(r, pos); if (n.dist < bd) { bd = n.dist; best = r; } });
        if (best && bd < best.width) return best.name;
        return 'Open country';
    };

    return W;
})();
