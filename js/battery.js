// tokyo-driver1 v2 — the car's battery and the charging stations (the owner asked, Dec 2026:
// the charging works, it shows the battery running out, slowly; a full battery lasts about two
// hours of driving, a charger fills it in a few minutes, and there is one in every city and town).
//
// Battery.level is 0..100, saved in the save key `battery`. It goes down while the car moves,
// by the real miles driven (see MILES_PER_PERCENT below; it was by the time driven). Nothing is
// used while somebody else's car carries you (an Uber, a train, a plane, a friend's car).
// At 0% the car stops and will not drive (car.js asks `Battery.empty()`; it crawled at 10 mph at
// first, and the owner asked why a car with 0 miles still drove): the TOW TRUCK button then tows
// it to the nearest charging station and stands it in a bay (features.js, `Battery.nearest`).
// A charging station (world.js `loadCharger`, built with each city's roads)
// fills the battery while the car stands still in one of its two bays: empty to full in five
// minutes, for nothing. So does your own garage (`Shop.garaged()`).
window.Battery = (function () {
    const B = { level: 100, chargers: [], charging: false };
    // Real numbers since Jan 2027 (the owner asked for real distance and real charging): the
    // battery is used by the real miles driven (config.js `Real`: a metre of the game counts as
    // more than a metre, most of all on the long road to Los Angeles), 2.7 miles a percent, so
    // a full battery is the 270 miles the cluster says. Charging is a fast charger's curve, as
    // on a real electric car: full power to 50%, less to 80%, slow from there, five minutes
    // from empty to full (he chose "a bit longer", not the 25 minutes of a real one).
    const MILES_PER_PERCENT = 2.7;
    const KW = 240, RATE = 0.532;           // the charger's top power, and percent a second at that power
    const taper = (level) => (level < 50 ? 1 : level < 80 ? 0.7 : 0.3);
    B.power = 0;                            // kW going in now
    // minutes until full, from here
    B.minutesLeft = function () {
        const L = B.level, secs = (Math.max(0, 50 - L) + Math.max(0, 80 - Math.max(L, 50)) / 0.7 + Math.max(0, 100 - Math.max(L, 80)) / 0.3) / RATE;
        return Math.max(1, Math.round(secs / 60));
    };
    let saveClock = 0, warned = 100, toldCharging = -1, el = null;

    B.load = function () { const v = Number(Save.get('battery', 100)); B.level = isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; };
    B.empty = () => B.level <= 0;
    B.range = () => Math.round(B.level * MILES_PER_PERCENT);            // (real miles, as the cluster shows it)
    // a station's bay the car is standing in, or null
    function atCharger(p) {
        for (let i = 0; i < B.chargers.length; i++) {
            const c = B.chargers[i];
            if (!c.city.loaded) continue;
            for (let k = 0; k < c.bays.length; k++) if (Math.hypot(p.x - c.bays[k].x, p.z - c.bays[k].z) < 3.2) return c;
        }
        return null;
    }
    // the nearest built charging station, for the tow truck: { city, bay, yaw }
    B.nearest = function (p) {
        let best = null, bd = Infinity;
        B.chargers.forEach(c => { if (!c.city.loaded || !c.bays.length) return; const d = Math.hypot(p.x - c.bays[0].x, p.z - c.bays[0].z); if (d < bd) { bd = d; best = { city: c.city, bay: c.bays[0], yaw: c.yaw || 0 }; } });
        return best;
    };
    // a little charge from the tow truck's own battery, where no station is near
    B.boost = function (pct) { B.level = Math.max(B.level, pct); warned = 100; Save.set('battery', B.level); };
    // the nearest station's town, for the warnings
    function nearestTown(p) {
        let best = null, bd = Infinity;
        World.cities.forEach(c => { const d = Math.hypot(p.x - c.center.x, p.z - c.center.z); if (d < bd) { bd = d; best = c; } });
        return best;
    }

    // Not enough battery for the address (the owner asked, Jan 2027: with little left and a far
    // address, the map knows and leads you to a charging station). A percent really lasts about
    // 2.7 real miles of driving; the road is longer than the straight line, so that counts 1.2 times.
    // The address is then kept in `stop.goal` and the pin is put on a charging station on the way
    // (`pin.charger` is its town); once the car has charged enough there, the address comes back.
    // Nothing of this while somebody drives for you (self-drive goes to its own goal).
    const PER_PERCENT = MILES_PER_PERCENT * 1609.34, ROAD = 1.2;      // (real metres a percent; the road is longer than the straight line)
    let stop = null, planClock = 0;
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const reaches = (from, to) => Real.dist(from, to) * ROAD <= B.level * PER_PERCENT;
    const stationOf = city => { const c = B.chargers.find(x => x.city === city && x.bays.length); return c ? c.bays[0] : null; };
    B.stop = () => stop;
    function planStop(p) {
        const S = window.SelfDrive; if (!S || !S.setPin) return;
        if (S.active) { stop = null; return; }
        const pin = S.pin;
        if (pin && !pin.charger) {
            stop = null;                                                    // (a new address: judged afresh)
            if (B.charging || reaches(p, pin.p)) return;
            // the town to charge in: the furthest one on the way that the car can still reach
            let best = null, bs = Infinity;
            World.cities.forEach(c => {
                if (c.satellite) return;                                    // (Sausalito has no station)
                const d = flat(p, c.center), left = flat(c.center, pin.p), score = left + 2 * Math.max(0, d + left - flat(p, pin.p)) + (reaches(p, c.center) ? 0 : 1e6 + d * 50);   // (as far along as the charge goes, and not out of the way)
                if (score < bs) { bs = score; best = c; }
            });
            if (!best) return;
            stop = { goal: { p: pin.p.clone(), label: pin.label }, city: best };
            S.setPin(stationOf(best) || best.center, 'Charging station in ' + best.name, true);
            S.pin.charger = best;
            UI.toast('Battery ' + Math.floor(B.level) + '%: not enough to reach ' + stop.goal.label + '. The map leads you to the charging station in ' + best.name + ' first.', 6000);
            return;
        }
        if (!stop) return;
        if (pin) { const bay = stationOf(stop.city); if (bay && flat(bay, pin.p) > 1) pin.p.set(bay.x, 0, bay.z); return; }   // (the station is built now: the pin goes on its bay)
        // at the station, the pin gone: wait for the charge, then the address comes back
        if (B.charging && (B.level >= 100 || Real.dist(p, stop.goal.p) * ROAD * 1.1 <= B.level * PER_PERCENT)) {
            const g = stop.goal; stop = null;
            S.setPin(g.p, g.label, true);
            UI.toast('Charged to ' + Math.floor(B.level) + '%: enough to get there. The map leads you to ' + g.label + ' again.', 5000);
        } else if (!B.charging && flat(p, stop.city.center) > stop.city.radius + 900) stop = null;      // (the address was cleared on the way)
        else if (!B.charging && stationOf(stop.city) && flat(p, stationOf(stop.city)) < 60 && (tellClock += 1) % 12 === 1) UI.toast('Stand in one of the green bays of the charging station to charge.', 3500);
    }
    let tellClock = 0;

    B.update = function (dt) {
        if (!Game.started || !Car.body) return;
        const carried = (window.Uber && Uber.riding()) || (window.Train && Train.riding) || (window.Airport && Airport.flight) || (window.Walk && Walk.passenger);
        if (carried) { show(); return; }
        const p = Car.body.position, mph = Car.mph;
        const here = mph < 3 ? atCharger(p) : null, home = mph < 3 && window.Shop && Shop.garaged && Shop.garaged();
        B.charging = !!(here || home);
        if (B.charging) {
            B.power = B.level >= 100 ? 0 : Math.round(KW * taper(B.level));
            B.level = Math.min(100, B.level + dt * RATE * taper(B.level));
            const tens = Math.floor(B.level / 10);
            if (tens !== toldCharging) { toldCharging = tens; UI.toast(B.level >= 100 ? 'Fully charged: 100%. Range ' + B.range() + ' mi.' : 'Charging... ' + Math.floor(B.level) + '% · ' + B.power + ' kW · ' + B.range() + ' mi · about ' + B.minutesLeft() + ' min to full', 2600); }
            warned = 100;
        } else {
            toldCharging = -1; B.power = 0;
            if (mph > 2) B.level = Math.max(0, B.level - mph * dt / 3600 * Real.k(p.x, p.z) / MILES_PER_PERCENT);
            [20, 10, 5, 0].forEach(w => {
                if (B.level <= w && warned > w) {
                    warned = w;
                    const t = nearestTown(p);
                    UI.toast(w === 0 ? 'Battery empty! The car has stopped. Press TOW TRUCK: it tows you to the nearest charging station.'
                        : 'Battery ' + w + '%. Charge soon: the nearest town is ' + (t ? t.name : '') + '. Its charging station is by the frontage road, next to the police station.', 6000);
                }
            });
        }
        if ((planClock += dt) > 1) { planClock = 0; planStop(p); }
        if ((saveClock += dt) > 5) { saveClock = 0; Save.set('battery', Math.round(B.level * 10) / 10); }
        show();
    };
    // the HUD line: Battery 47% (green, yellow below 30, red below 15; a bolt while charging)
    function show() {
        el = el || document.getElementById('hud-battery'); if (!el) return;
        const text = (B.charging ? '\u26A1 ' : '') + Math.floor(B.level) + '%' + (B.charging && B.power ? ' · ' + B.power + ' kW' : '');
        if (el.textContent !== text) el.textContent = text;
        el.style.color = B.level < 15 ? '#ff6b6b' : B.level < 30 ? '#ffd166' : '#7ed957';
    }
    return B;
})();
