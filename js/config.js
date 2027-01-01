// tokyo-driver1 v2 — shared constants. Plain globals, no modules.
window.CFG = {
    TITLE: 'Bay Area Driver 1',
    SITE: 'https://yugveer137.github.io/tokyo-driver/',   // where the game is hosted: invite links point here
    // Which version of the multiplayer messages this game speaks. Two players on different
    // versions can share a room but will not see the same traffic, people or each other on foot,
    // so each is told to reload (multiplayer.js). Add one whenever those messages change.
    MP_VERSION: 15,
    TRAIN_FARE: 5,                    // coins for a train ticket, paid when you board
    GRAVITY: -30,                       // ~3x real, keeps the car planted (same as the old game)
    // Seconds of daylight and of night. The clock on the screen shows 24 hours over the two, so
    // at 7200 + 7200 one minute on it takes ten real seconds (the owner asked for that: at 60 + 60
    // the minutes flew by twelve a second). Dawn and dusk blend inside these.
    CYCLE: { day: 7200, night: 7200 },
    MPH: 2.237,                         // units/s -> mph

    // Gearbox: each gear caps speed at a fraction of the car's max. The old game also cut the
    // engine force in higher gears, which made shifting up feel like slowing down; now every
    // forward gear pulls the same, so shifting up only ever raises the ceiling.
    GEARS: [
        { name: 'R', speedFrac: 0.2,  force: 0.5 },
        { name: '1', speedFrac: 0.5,  force: 1.8 },
        { name: '2', speedFrac: 0.65, force: 1.8 },
        { name: '3', speedFrac: 0.8,  force: 1.8 },
        { name: '4', speedFrac: 0.9,  force: 1.8 },
        { name: '5', speedFrac: 0.95, force: 1.8 },
        { name: '6', speedFrac: 1.0,  force: 1.8 }
    ],

    // Used until carmodels.js (the ported 32-car table) is loaded.
    DEFAULT_CAR: { id: 'starter', name: 'Starter', price: 0, maxSpeed: 80, acceleration: 12, handling: 0.1, color: 0x4466ff, bodyColor: 0x4466ff }
};

// Real distances (the owner asked, Jan 2027: real distance and real charging; he chose real
// numbers on the same roads, not roads hundreds of miles long). The map is far smaller than
// the real California and not by the same amount everywhere, so a metre of the game counts as
// `Real.k(x, z)` real metres by where it lies: 3 round the bay (San Francisco to San Jose is
// 25 km here and 48 miles really), 25.8 on the road south to Los Angeles (380 miles from San
// Francisco) but 6.5 in Los Angeles itself (its airport is 10 miles from downtown), and 10 then 14 on the road to Sacramento and up to Truckee. What the player reads (the sat-nav,
// the maps, the trip and the odometer) and what the battery uses are real miles by this.
window.Real = (function () {
    const R = {};
    R.k = (x, z) => (z > 49500 ? 6.5 : z > 29100 ? 25.8 : z < -7100 ? 14 : x < -5500 ? 10 : 3);
    // real metres between two spots, in a straight line
    R.dist = function (a, b) {
        const d = Math.hypot(b.x - a.x, b.z - a.z), N = 16; let sum = 0;
        for (let i = 0; i < N; i++) { const t = (i + 0.5) / N; sum += R.k(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t); }
        return d * sum / N;
    };
    // real metres of the next `m` game metres from `from`, going the way `toward` lies
    R.ahead = function (from, toward, m) {
        const d = Math.hypot(toward.x - from.x, toward.z - from.z);
        if (d < 1) return m * R.k(from.x, from.z);
        const f = m / d;
        return R.dist(from, { x: from.x + (toward.x - from.x) * f, z: from.z + (toward.z - from.z) * f });
    };
    // how it is said: feet when near, then miles
    R.say = function (metres) {
        const mi = metres / 1609.34;
        if (mi < 0.1) return Math.max(50, Math.round(mi * 5280 / 50) * 50) + ' ft';
        return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi';
    };
    return R;
})();
