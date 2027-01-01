// tokyo-driver1 v2 — the car's battery and the charging stations (the owner asked, Dec 2026:
// the charging works, it shows the battery running out, slowly; a full battery lasts about two
// hours of driving, a charger fills it in a few minutes, and there is one in every city and town).
//
// Battery.level is 0..100, saved in the save key `battery`. It goes down while the car moves:
// two hours from full at 60 mph, faster at higher speed (one hour at 120 and over). Nothing is
// used while somebody else's car carries you (an Uber, a train, a plane, a friend's car).
// At 0% the car stops and will not drive (car.js asks `Battery.empty()`; it crawled at 10 mph at
// first, and the owner asked why a car with 0 miles still drove): the TOW TRUCK button then tows
// it to the nearest charging station and stands it in a bay (features.js, `Battery.nearest`).
// A charging station (world.js `loadCharger`, built with each city's roads)
// fills the battery while the car stands still in one of its two bays: empty to full in two and
// a half minutes, for nothing. So does your own garage (`Shop.garaged()`).
window.Battery = (function () {
    const B = { level: 100, chargers: [], charging: false };
    const FULL_SECONDS = 7200;              // two hours of driving at 60 mph
    const CHARGE_SECONDS = 150;             // empty to full at a charger
    let saveClock = 0, warned = 100, toldCharging = -1, el = null;

    B.load = function () { const v = Number(Save.get('battery', 100)); B.level = isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; };
    B.empty = () => B.level <= 0;
    B.range = () => Math.round(B.level * 2.7);            // (miles, as the cluster shows it)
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
    // 1.2 miles of driving; the road is longer than the straight line, so that counts 1.3 times.
    // The address is then kept in `stop.goal` and the pin is put on a charging station on the way
    // (`pin.charger` is its town); once the car has charged enough there, the address comes back.
    // Nothing of this while somebody drives for you (self-drive goes to its own goal).
    const PER_PERCENT = 1900, ROAD = 1.3;
    let stop = null, planClock = 0;
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const reaches = (from, to) => flat(from, to) * ROAD <= B.level * PER_PERCENT;
    const stationOf = city => { const c = B.chargers.find(x => x.city === city && x.bays.length); return c ? c.bays[0] : null; };
    B.stop = () => stop;
    function planStop(p) {
        const S = window.SelfDrive; if (!S || !S.setPin) return;
        if (S.active) { stop = null; return; }
        const pin = S.pin;
        if (pin && !pin.charger) {
            stop = null;                                                    // (a new address: judged afresh)
            if (B.charging || reaches(p, pin.p)) return;
            // the town to charge in: the one that adds least to the trip, among those the car can still reach
            let best = null, bs = Infinity;
            World.cities.forEach(c => {
                if (c.satellite) return;                                    // (Sausalito has no station)
                const d = flat(p, c.center), score = d + flat(c.center, pin.p) + (d * ROAD > B.level * PER_PERCENT ? 1e6 + d * 50 : 0);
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
        if (B.charging && (B.level >= 100 || flat(p, stop.goal.p) * ROAD * 1.25 <= B.level * PER_PERCENT)) {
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
            B.level = Math.min(100, B.level + dt * 100 / CHARGE_SECONDS);
            const tens = Math.floor(B.level / 10);
            if (tens !== toldCharging) { toldCharging = tens; UI.toast(B.level >= 100 ? 'Fully charged: 100%. Range ' + B.range() + ' mi.' : 'Charging... ' + Math.floor(B.level) + '%', 1800); }
            warned = 100;
        } else {
            toldCharging = -1;
            if (mph > 2) B.level = Math.max(0, B.level - dt * 100 / FULL_SECONDS * Math.max(0.4, Math.min(2, mph / 60)));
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
        const text = (B.charging ? '\u26A1 ' : '') + Math.floor(B.level) + '%';
        if (el.textContent !== text) el.textContent = text;
        el.style.color = B.level < 15 ? '#ff6b6b' : B.level < 30 ? '#ffd166' : '#7ed957';
    }
    return B;
})();
