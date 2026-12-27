// tokyo-driver1 v2 — car rental (the owner asked for it, Nov 2026): the RENT A CAR button.
// Not the garage: nothing here is bought. You pick a car and a number of days, pay so many coins
// a day, and drive it until the time is up; then it goes back and you are in your own car again.
// The fleet is its own set of cars (a BMW, a Genesis, a Sonata, a Porsche and some more), each
// built on the running gear of one of the game's cars (`base`) with its own name, paint, body
// and speeds, so none of them is a car from the garage.
//
// A day is a day on the game's clock (Sky.t goes round once a day: four hours of play, less if
// you sleep or run the clock fast), counted down while you play whether or not you are in the
// car. One rental at a time. What is rented, how long is left and whether you are driving it
// are kept in the save key `rental`.
//
// While a rented car is the one being driven, Game.carData() (no id) answers with it, so
// everything that puts "the player's car" back (the start of a game, getting out of an Uber)
// gives the rented car.
window.Rental = (function () {
    const R = {};
    // what there is to rent. `day` = coins a day; speed / accel / handling as in the garage's cards.
    const FLEET = [
        { key: 'sonata', base: 'sonata', name: 'Hyundai Sonata', what: 'An easy family sedan', model: 'sedan', color: 0x2f6fb5, day: 4, speed: 150, accel: 26, handling: 0.015 },
        { key: 'mini', base: 'starter', name: 'Mini Cooper', what: 'Small, quick round corners', model: 'hatchback-sports', color: 0xd0202a, day: 5, speed: 150, accel: 30, handling: 0.019 },
        { key: 'jeep', base: 'wrangler', name: 'Jeep Wrangler', what: 'Goes anywhere, grass and hills too', model: 'suv', color: 0xe8801e, day: 8, speed: 140, accel: 34, handling: 0.012 },
        { key: 'bmw', base: 'sport', name: 'BMW M3', what: 'A fast sports sedan', model: 'sedan-sports', color: 0x1c3f94, day: 10, speed: 190, accel: 42, handling: 0.017 },
        { key: 'mustang', base: 'muscle', name: 'Ford Mustang GT', what: 'Loud colour, big engine', model: 'sedan-sports', color: 0xf0c832, day: 11, speed: 210, accel: 50, handling: 0.014 },
        { key: 'genesis', base: 'genesisveet', name: 'Genesis G80', what: 'A big, smooth luxury car', model: 'sedan', color: 0x2c4a3a, day: 12, speed: 200, accel: 45, handling: 0.016 },
        { key: 'porsche', base: 'porsche', name: 'Porsche 911', what: 'The quick one', model: 'race', color: 0xc8102e, day: 20, speed: 260, accel: 60, handling: 0.019 },
        { key: 'lambo', base: 'aventador', name: 'Lamborghini Huracán', what: 'The fastest car on the lot', model: 'race-future', color: 0x3fa24a, day: 30, speed: 300, accel: 72, handling: 0.02 },
        // the green truck of the freeway traffic (the owner asked to drive it, Dec 26 2026): the kit's
        // truck on the box truck's chassis and wheels (`extra` goes onto the car's data as it is)
        { key: 'truck', base: 'starter', name: 'T-520', what: 'A delivery truck', model: 'delivery', color: 0x3fa24a, day: 9, speed: 160, accel: 30, handling: 0.011, extra: { keepColors: true, seatUp: 0.5, bodyLength: 5.2, wheelAt: [0.85, 1.66] } }   // (as long as a traffic truck, the wheels where traffic has them)
    ];
    const LENGTHS = [[1, 1], [3, 3], [7, 6]];                            // days, and how many of them you pay for (a week: one day free)
    let state, loaded = false, last = null, saved = 0, warned = false, due = false;
    const cars = {};                                                     // the fleet's car data, made when first asked for

    const car = (key) => FLEET.find(f => f.key === key);
    function load() {
        if (loaded) return;
        loaded = true;
        const s = Save.get('rental', null);
        state = s && car(s.key) && s.left > 0 ? { key: s.key, left: Number(s.left) || 0, driving: !!s.driving } : null;
    }
    function store() { Save.set('rental', state); saved = 0; }

    R.active = () => { load(); return state; };
    R.driving = () => { load(); return !!(state && state.driving); };
    // the rented car as the game's cars are described: the base car's running gear, the rest its own
    R.data = function (key) {
        load();
        const f = car(key || (state && state.key)); if (!f) return null;
        if (!cars[f.key]) {
            const base = (window.CARS && CARS[f.base]) || CFG.DEFAULT_CAR;
            cars[f.key] = Object.assign({}, base, {
                id: f.base, name: f.name + ' (rented)', rental: f.key, model: f.model, color: f.color, bodyColor: f.color,
                maxSpeed: f.speed, acceleration: f.accel, handling: f.handling, isDrift: false, price: 0
            }, f.extra || {});
        }
        return cars[f.key];
    };

    // how long is left, in words
    function leftText(left) {
        const days = Math.floor(left), hours = Math.floor((left - days) * 24);
        if (days >= 1) return days + (days === 1 ? ' day ' : ' days ') + hours + (hours === 1 ? ' hour' : ' hours');
        if (hours >= 1) return hours + (hours === 1 ? ' hour' : ' hours');
        const minutes = Math.max(1, Math.floor(left * 1440));                // (the last hour, by the minute: a minute on the clock is ten seconds)
        return minutes + (minutes === 1 ? ' minute' : ' minutes');
    }
    R.leftText = leftText;                                               // (driver.js counts a hired driver's days the same way)
    // why a car cannot change hands right now, or null
    function busy() {
        if (!Car.body) return 'Not yet';
        if (window.Uber && Uber.phase !== 'idle') return 'Finish with your Uber first';
        if (window.Train && Train.riding) return 'Get off the train first';
        if (Car.towed || Car.frozen) return 'Not right now';
        if (window.Walk && Walk.active && (Walk.room || Walk.cuffed || Walk.ride)) return 'Step outside first';
        return null;
    }
    // put a car where the one you have stands
    function swap(data) {
        const p = Car.body.position, yaw = Car.yaw();
        if (window.SelfDrive && SelfDrive.active) SelfDrive.cancel(true);
        Car.spawn(data, new THREE.Vector3(p.x, p.y + 0.5, p.z), yaw);
    }

    R.rent = function (key, days) {
        load();
        const f = car(key), len = LENGTHS.find(l => l[0] === days); if (!f || !len) return;
        const no = busy(); if (no) { UI.toast(no); return; }
        const cost = f.day * len[1];
        if (cost > Game.state.coins) { UI.toast('Not enough coins: ' + cost + ' for ' + days + (days === 1 ? ' day' : ' days')); return; }
        const more = state && state.key === key;                          // the car you already have: the days are added on
        if (state && !more) R.giveBack(true);
        Game.addCoins(-cost);
        state = { key, left: (more ? state.left : 0) + days, driving: true };
        warned = false; due = false; store();
        if (!Car.data || Car.data.rental !== key) swap(R.data());
        UI.toast(more ? f.name + ': ' + leftText(state.left) + ' now.' : 'The ' + f.name + ' is yours for ' + days + (days === 1 ? ' day.' : ' days.') + ' Enjoy!', 3500);
        R.render();
    };
    // back to the rental company: the full days not used are paid back
    R.giveBack = function (quiet) {
        load(); if (!state) return;
        const no = busy(); if (no) { UI.toast(no); return; }
        const f = car(state.key), back = Math.floor(state.left) * f.day;
        if (back) Game.addCoins(back);
        state = null; store();
        if (Car.data && Car.data.rental) swap(Game.carData());
        if (!quiet) { UI.toast('The ' + f.name + ' went back' + (back ? ': ' + back + ' coins returned for the days not used.' : '.'), 3500); R.render(); }
    };
    // from the rented car to your own and back (the rental goes on counting either way)
    R.drive = function (rented) {
        load(); if (!state) return;
        const no = busy(); if (no) { UI.toast(no); return; }
        state.driving = !!rented; store();
        swap(rented ? R.data() : Game.carData());
        UI.toast(rented ? 'Back in the ' + car(state.key).name + '.' : 'In your own car. The ' + car(state.key).name + ' waits for you.', 3000);
        R.render();
    };
    // a car was picked in the garage: the rented one is left standing
    R.parked = function () { load(); if (state && state.driving) { state.driving = false; store(); } };

    // The button under the speed display, there for as long as you rent: the car and the time
    // left (the owner asked how you can tell how much rent is left). It goes red in the last
    // hour, and a click opens the RENT A CAR panel.
    let badge = null, shown = '';
    function showLeft() {
        badge = badge || document.getElementById('rental-btn'); if (!badge) return;
        if (!badge.onclick) badge.onclick = () => { if (Game.started) R.open(); };
        const text = state ? 'RENTED: ' + car(state.key).name + ' · ' + leftText(state.left) + ' left' : '';
        if (text !== shown) { shown = text; badge.textContent = text; badge.style.display = text ? 'block' : 'none'; }
        if (state) badge.classList.toggle('low', state.left < 1 / 24);
    }

    R.update = function (dt) {
        load();
        // how much of a day has gone by on the game's clock (a small step back, as when a guest
        // is put on the host's time, counts for nothing)
        const t = window.Sky ? Sky.t : 0;
        let gone = last === null ? 0 : t - last; if (gone < 0) gone += 1; if (gone > 0.95) gone = 0;
        last = t;
        if (state) {
            state.left -= gone;
            saved += dt; if (saved > 15) store();
            if (!warned && state.left < 1 / 24 && state.left > 0) { warned = true; UI.toast('One hour left on the ' + car(state.key).name + '. RENT A CAR adds more days.', 4000); }
            if (state.left <= 0) {
                const f = car(state.key);
                state = null; store();
                due = !!(Car.data && Car.data.rental);
                UI.toast('The time on the ' + f.name + ' is up.' + (due ? ' It goes back when you stop.' : ''), 4000);
            }
        }
        showLeft();
        // the time is up and you are still in it: it goes back the moment you are standing still
        if (due && Car.body && Car.data && Car.data.rental && !state && Car.mph < 3 && !busy()) {
            due = false; swap(Game.carData());
            UI.toast('The rented car went back. You are in your own car.', 3500);
        }
    };

    // ---------- the RENT A CAR panel ----------
    R.render = function () {
        load();
        const body = document.getElementById('rent-body'); if (!body) return;
        const coins = document.getElementById('rent-coins'); if (coins) coins.textContent = Game.state.coins + ' coins';
        body.innerHTML = '';
        const note = document.createElement('div');
        note.className = 'rent-note';
        if (state) {
            const f = car(state.key);
            note.innerHTML = '<b>You are renting the ' + f.name + '.</b> ' + leftText(state.left) + ' left.';
            const row = document.createElement('div'); row.className = 'rent-row';
            const mk = (text, fn) => { const b = document.createElement('button'); b.className = 'toggle-btn'; b.textContent = text; b.onclick = fn; row.appendChild(b); };
            mk(state.driving ? 'DRIVE MY OWN CAR' : 'DRIVE THE ' + f.name.toUpperCase(), () => R.drive(!state.driving));
            mk('GIVE IT BACK', () => R.giveBack());
            note.appendChild(row);
        } else note.textContent = 'Pick a car and how many days. A day is a day on the game\'s clock, and it runs whether you are in the car or not. A week costs six days.';
        body.appendChild(note);
        const grid = document.createElement('div'); grid.id = 'rent-grid';
        FLEET.forEach(f => {
            const mine = state && state.key === f.key;
            const card = document.createElement('div');
            card.className = 'car-card' + (mine ? ' selected' : '');
            const col = '#' + f.color.toString(16).padStart(6, '0');
            card.innerHTML = '<div class="car-preview" style="background: linear-gradient(135deg, ' + col + ', #222);">🚗</div>' +
                '<h3>' + f.name + '</h3><div class="rent-what">' + f.what + '</div>' +
                '<div class="car-stats">' +
                '<div><span>Speed</span><div class="stat-bar"><div class="stat-fill" style="width:' + Math.min(100, f.speed / 3) + '%"></div></div></div>' +
                '<div><span>Accel</span><div class="stat-bar"><div class="stat-fill" style="width:' + Math.min(100, f.accel * 1.3) + '%"></div></div></div>' +
                '<div><span>Handling</span><div class="stat-bar"><div class="stat-fill" style="width:' + Math.min(100, f.handling * 4500) + '%"></div></div></div>' +
                '</div><div class="car-price">' + f.day + ' coins a day · ' + f.speed + ' mph</div>';
            const row = document.createElement('div'); row.className = 'rent-days';
            LENGTHS.forEach(([days, paid]) => {
                const b = document.createElement('button'), cost = f.day * paid;
                b.className = 'car-btn buy-btn';
                b.innerHTML = (mine ? '+' : '') + days + (days === 1 ? ' DAY' : ' DAYS') + '<br><small>' + cost + ' coins</small>';
                b.disabled = cost > Game.state.coins;
                b.onclick = () => R.rent(f.key, days);
                row.appendChild(b);
            });
            card.appendChild(row);
            grid.appendChild(card);
        });
        body.appendChild(grid);
    };
    R.open = function () { R.render(); document.getElementById('rent-modal').classList.add('open'); };

    return R;
})();
