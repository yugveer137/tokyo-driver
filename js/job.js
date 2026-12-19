// tokyo-driver1 v2 — a job of your own (the owner asked, Dec 2026: a JOB button, you type in the
// job, you get a building, you pay rent for it, and then you make money from the job). He chose:
// any job you type, money from working shifts in your building, rent every game day.
//
// The JOB side button opens #job-modal (Job.open / render). First you type your job. Then you rent
// one of the shop buildings of the city you are in (the six nearest doors of `city.places`, kind
// shop): the first day's rent is paid at once and the rest is taken each game day after that
// (a game day is Sky.t once round, counted as rental.js counts a rented car's days). If you
// cannot pay, you lose the building. Its door is then yours: places.js asks `Job.owns(place)`
// and builds your workplace (`P.workplace`): your job's name on the wall, a desk, two people who
// work for you, and WORK at the desk, a shift of 12 s that pays `PAY` coins, then a rest of two
// minutes before the next. Customers pay a little while you are away (`AWAY` coins a game hour).
// Kept in the save key `job`: { name, key, city, x, z, place, rent, left, earned }.
window.Job = (function () {
    const J = {};
    const PAY = 25, SHIFT = 12, REST = 120, AWAY = 3;
    let st = null, loaded = false, last = null, shift = null, restUntil = 0, saveClock = 0, away = 0;
    const load = () => { if (loaded) return; loaded = true; try { st = JSON.parse(Save.get('job', 'null')); } catch (e) { st = null; } };
    const store = () => Save.set('job', JSON.stringify(st));
    const keyOf = (pl) => pl.city.id + ':' + Math.round(pl.p.x) + ':' + Math.round(pl.p.z);
    // a day's rent: dearer in the big cities
    const rentIn = (city) => city.id === 'sf' || city.id === 'sanjose' ? 150 : city.town ? 40 : 80;
    J.state = () => { load(); return st; };
    J.owns = (pl) => { load(); return !!(st && st.key && pl && pl.city && keyOf(pl) === st.key); };
    J.title = () => (st && st.name ? st.name.toUpperCase() : 'MY JOB');

    // the shop buildings of the city you are in, nearest first
    function forRent() {
        const me = Walk.active ? Walk.pos : Car.body.position;
        const city = City.all.filter(c => c.loaded && c.places && c.places.length)
            .sort((a, b) => Math.hypot(me.x - a.center.x, me.z - a.center.z) - Math.hypot(me.x - b.center.x, me.z - b.center.z))[0];
        if (!city || Math.hypot(me.x - city.center.x, me.z - city.center.z) > city.radius + 600) return { city: null, list: [] };
        const list = city.places.filter(pl => pl.kind === 'shop')
            .map(pl => ({ pl, d: Math.hypot(me.x - pl.p.x, me.z - pl.p.z) })).sort((a, b) => a.d - b.d).slice(0, 6);
        return { city, list };
    }
    let offered = [];

    J.open = function () { load(); J.render(); document.getElementById('job-modal').classList.add('open'); };
    J.render = function () {
        load();
        const body = document.getElementById('job-body'), coins = document.getElementById('job-coins');
        if (!body) return;
        coins.textContent = Math.floor(Game.state.coins) + ' coins';
        let h = '';
        if (!st || !st.name) {
            h = '<p>What is your job? Type anything: a pizza shop, a car wash, a tech company...</p>'
              + '<input id="job-name" maxlength="28" placeholder="My job" style="width:100%;padding:10px;font-size:18px;border-radius:8px;border:1px solid #556;background:#0f1520;color:#fff">'
              + '<p><button class="toggle-btn" id="job-save">START THIS JOB</button></p>';
        } else if (!st.key) {
            const { city, list } = forRent(); offered = list;
            h = '<p>Your job: <b>' + esc(st.name) + '</b>. Now get a building for it. Rent is paid every game day; if you cannot pay, you lose the building.</p>';
            if (!city) h += '<p>Drive into a city or town to see the buildings for rent there.</p>';
            else {
                h += '<p>Buildings for rent in <b>' + city.name + '</b>, nearest first: <b>' + rentIn(city) + ' coins a day</b>.</p>';
                list.forEach((o, i) => { h += '<div style="margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:8px"><span>The ' + esc(o.pl.name.toLowerCase()) + ' building, ' + Math.round(o.d) + ' m away</span><span><button class="toggle-btn" data-see="' + i + '">SEE IT</button> <button class="toggle-btn" data-rent="' + i + '">RENT IT</button></span></div>'; });
            }
            h += '<p><button class="toggle-btn" id="job-rename">CHANGE MY JOB</button></p>';
        } else {
            const hours = Math.max(0, st.left * 24);
            h = '<p>Your job: <b>' + esc(st.name) + '</b>, in the old ' + esc(st.place.toLowerCase()) + ' building in <b>' + esc(st.cityName) + '</b>.</p>'
              + '<p>Rent: <b>' + st.rent + ' coins a day</b>, next paid in ' + Math.floor(hours) + ' h ' + Math.floor((hours % 1) * 60) + ' min (game time). Earned so far: <b>' + Math.floor(st.earned || 0) + ' coins</b>.</p>'
              + '<p>Go into your building and press <b>WORK</b> at the desk: each shift pays ' + PAY + ' coins. Customers also pay a little while you are away.</p>'
              + '<p><button class="toggle-btn" id="job-go">SHOW ME THE WAY</button> <button class="toggle-btn" id="job-quit">GIVE UP THE BUILDING</button></p>';
        }
        body.innerHTML = h;
        const $ = (id) => document.getElementById(id);
        if ($('job-save')) $('job-save').onclick = () => { const n = $('job-name').value.trim().replace(/[<>]/g, ''); if (!n) { UI.toast('Type your job first', 2000); return; } st = { name: n }; store(); J.render(); };
        if ($('job-rename')) $('job-rename').onclick = () => { st = null; store(); J.render(); };
        body.querySelectorAll('[data-see]').forEach(b => b.onclick = () => { const o = offered[+b.dataset.see]; UI.closeModals(); SelfDrive.setPin(o.pl.p.clone(), 'The ' + o.pl.name.toLowerCase() + ' building for rent'); UI.toast('It is on your map. Its door has the ' + o.pl.name + ' board over it.', 4000); });
        body.querySelectorAll('[data-rent]').forEach(b => b.onclick = () => rent(offered[+b.dataset.rent]));
        if ($('job-go')) $('job-go').onclick = () => { UI.closeModals(); SelfDrive.setPin(new THREE.Vector3(st.x, st.y || 0, st.z), 'Your work: ' + st.name); UI.toast('Your building is on the map.', 3000); };
        if ($('job-quit')) $('job-quit').onclick = () => { st = { name: st.name }; store(); UI.toast('You gave up the building. RENT another one from the JOB button.', 4000); J.render(); };
    };
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function rent(o) {
        if (!o) return;
        const city = o.pl.city, cost = rentIn(city);
        if (Game.state.coins < cost) { UI.toast('The first day costs ' + cost + ' coins. You have ' + Math.floor(Game.state.coins) + '.', 3500); return; }
        Game.addCoins(-cost);
        st = { name: st.name, key: keyOf(o.pl), city: city.id, cityName: city.name, x: o.pl.p.x, y: o.pl.p.y, z: o.pl.p.z, place: o.pl.name, rent: cost, left: 1, earned: 0 };
        store();
        UI.toast('You rented the ' + o.pl.name.toLowerCase() + ' building for ' + st.name + '! Go in and press WORK at the desk.', 6000);
        J.render();
    }

    // WORK at the desk: a shift of 12 s, then the pay
    J.work = function () {
        if (shift) return 'You are working already.';
        const wait = Math.ceil((restUntil - performance.now()) / 1000);
        if (wait > 0) return 'You need a rest first: the next shift in ' + Math.floor(wait / 60) + ':' + String(wait % 60).padStart(2, '0') + '.';
        shift = { left: SHIFT };
        return 'Working at ' + st.name + '...';
    };
    J.working = () => !!shift;

    J.update = function (dt) {
        load();
        if (!Game.started || !st || !st.key) { last = null; return; }
        // the game day goes by: rent when it is up, and a little from the customers meanwhile
        const t = window.Sky ? Sky.t : 0;
        let gone = last === null ? 0 : t - last; if (gone < 0) gone += 1; if (gone > 0.95) gone = 0;
        last = t;
        st.left -= gone;
        away += gone * 24 * AWAY;
        if (away >= 1) { const n = Math.floor(away); away -= n; Game.addCoins(n); st.earned = (st.earned || 0) + n; }
        if (st.left <= 0) {
            if (Game.state.coins >= st.rent) { Game.addCoins(-st.rent); st.left += 1; UI.toast('Rent paid for ' + st.name + ': ' + st.rent + ' coins.', 4000); }
            else { UI.toast('You could not pay the rent of ' + st.rent + ' coins, so you lost the building. The JOB button finds you another.', 7000); st = { name: st.name }; }
            store();
        }
        if (shift) {
            shift.left -= dt;
            const s = Math.ceil(shift.left);
            if (s !== shift.shown) { shift.shown = s; if (s > 0) UI.toast('Working at ' + st.name + '... ' + s + ' s', 1200); }
            if (!Walk.room || !Walk.room.work) { shift = null; UI.toast('You left in the middle of the shift: no pay.', 3000); }
            else if (shift.left <= 0) {
                shift = null; restUntil = performance.now() + REST * 1000;
                Game.addCoins(PAY); st.earned = (st.earned || 0) + PAY; store();
                UI.toast('Shift done! +' + PAY + ' coins from ' + st.name + '. Next shift in 2 minutes.', 4500);
            }
        }
        if ((saveClock += dt) > 15) { saveClock = 0; store(); }
    };
    return J;
})();
