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
    // What the job is, read from the words typed (the owner: if you say realtor it gives you a few
    // houses, if you say engineer it gives you a building). A realtor needs no building and pays no
    // rent: he gets houses to sell. Every other kind gets a building set up for it.
    const KINDS = [
        { kind: 'hostess', re: /host|steward|attendant|cabin crew|air ho/i },
        { kind: 'police', re: /police|\bcop|officer|sheriff|detective|trooper/i },
        // more jobs (the owner asked, Dec 31 2026): each a building with its own room (places.js jobLook) and its own work
        { kind: 'fire', re: /fire/i, label: 'ANSWER THE ALARM', pay: 60, what: 'Fire station' },   // (real work: firejob.js)
        { kind: 'astronaut', re: /astronaut|space|rocket|nasa/i, label: 'TRAIN FOR SPACE', pay: 50, what: 'Space centre' },
        { kind: 'vet', re: /\bvet|animal|\bpets?\b|\bzoo|\bdogs?\b|\bcats?\b/i, label: 'TREAT A PET', pay: 35, what: 'Animal clinic' },
        { kind: 'dentist', re: /dentist|teeth|tooth/i, label: 'CHECK SOMEBODY\'S TEETH', pay: 40, what: 'Dentist' },
        { kind: 'barber', re: /barber|hair|salon|stylist/i, label: 'CUT HAIR', pay: 20, what: 'Barber shop' },
        { kind: 'artist', re: /\bart|paint|\bdraw/i, label: 'PAINT A PICTURE', pay: 30, what: 'Art studio' },
        { kind: 'music', re: /music|\bsing|\bband|guitar|piano|drum|\bdj\b/i, label: 'RECORD A SONG', pay: 30, what: 'Music studio' },
        { kind: 'bank', re: /\bbank|money|accountant|financ/i, label: 'COUNT THE MONEY', pay: 35, what: 'Bank' },
        { kind: 'lawyer', re: /\blaw|judge|attorney/i, label: 'WIN A CASE', pay: 45, what: 'Law office' },
        { kind: 'florist', re: /flower|florist|garden|\bfarm|plants?\b/i, label: 'GROW FLOWERS', pay: 20, what: 'Flower shop' },
        { kind: 'gamer', re: /\bgam(e|er|ing)|youtub|stream|video/i, label: 'MAKE A VIDEO', pay: 30, what: 'Video studio' },
        { kind: 'photo', re: /photo|camera/i, label: 'TAKE PHOTOS', pay: 30, what: 'Photo studio' },
        { kind: 'writer', re: /librar|\bbooks?\b|writer|author|news|report/i, label: 'WRITE A PAGE', pay: 25, what: 'Library' },
        { kind: 'coach', re: /\bgym|coach|trainer|fitness|sport|soccer|football|basketball|karate/i, label: 'COACH A CLASS', pay: 25, what: 'Gym' },
        { kind: 'realtor', re: /realt|real estate|estate agent|property|house|home/i },
        { kind: 'pilot', re: /pilot|\bfly|flight|aviat|airline|airplane|plane|\bjet/i, label: 'FLY LEVEL 1', pay: 40, what: 'Flight school' },
        { kind: 'engineer', re: /engineer|robot|tech|code|coder|program|software|scien|lab|invent|build/i, label: 'BUILD A ROBOT', pay: 35, what: 'Engineering lab' },
        { kind: 'chef', re: /chef|cook|pizza|restaurant|bak|cafe|coffee|food|burger|sushi|taco|kitchen/i, label: 'COOK AN ORDER', pay: 25, what: 'Kitchen' },
        { kind: 'doctor', re: /doctor|nurse|dentist|hospital|clinic|\bvet/i, label: 'SEE A PATIENT', pay: 40, what: 'Clinic' },
        { kind: 'teacher', re: /teach|school|tutor|class/i, label: 'TEACH A CLASS', pay: 25, what: 'Classroom' },
        { kind: 'mechanic', re: /mechanic|garage|repair|car wash|tire|tyre/i, label: 'FIX A CAR', pay: 30, what: 'Repair shop' },
        { kind: 'office', re: /./, label: 'WORK', pay: 25, what: 'Office' }
    ];
    const kindOf = (name) => KINDS.find(k => k.re.test(name || '')) || KINDS[KINDS.length - 1];
    J.kind = () => { load(); return kindOf(st && st.name); };
    // Two jobs (the owner asked, Dec 2026: "so that I can have two jobs"). `slots` holds both, kept
    // in the save keys `job` and `job2`; `st` is the one in hand (`cur`): the one the JOB panel
    // shows, or the one whose building you are at (`J.owns` takes it in hand). Rent is taken
    // for both, and one shift at a time is worked.
    let st = null, loaded = false, last = null, shift = null, restUntil = 0, saveClock = 0;
    const slots = [null, null], away = [0, 0]; let cur = 0;
    const read = (k) => { const v = Save.get(k, null); return v && typeof v === 'object' ? v : null; };
    const load = () => { if (loaded) return; loaded = true; slots[0] = read('job'); slots[1] = read('job2'); st = slots[cur]; };
    const store = () => { slots[cur] = st; Save.set('job', slots[0]); Save.set('job2', slots[1]); };
    const pick = (i) => { slots[cur] = st; cur = i; st = slots[cur]; };
    // the job of a kind ('engineer', 'pilot'...), whichever of the two it is; one with a building first
    J.find = (kind) => { load(); slots[cur] = st; const of = slots.filter(s => s && s.name && kindOf(s.name).kind === kind); return of.find(s => s.key) || of[0] || null; };
    J.keyOf = (pl) => keyOf(pl);
    // the names of the jobs you have, both of them (marry.js: she asks about your work)
    J.names = () => { load(); slots[cur] = st; return slots.filter(x => x && x.name).map(x => x.name); };
    const keyOf = (pl) => pl.city.id + ':' + Math.round(pl.p.x) + ':' + Math.round(pl.p.z);
    // a day's rent: dearer in the big cities
    const rentIn = (city) => city.id === 'sf' || city.id === 'sanjose' ? 150 : city.town ? 40 : 80;
    J.state = () => { load(); return st; };
    J.owns = (pl) => {
        load();
        if (!pl || !pl.city) return false;
        slots[cur] = st;
        const i = slots.findIndex(s => s && s.key && keyOf(pl) === s.key);
        if (i < 0) return false;
        if (i !== cur && !shift) pick(i);                                 // (at this building, this is the job in hand)
        return true;
    };
    J.title = () => (st && st.name ? st.name.toUpperCase() : 'MY JOB');

    // the shop buildings of the city you are in, nearest first
    function forRent() {
        const me = Walk.active ? Walk.pos : Car.body.position;
        const city = City.all.filter(c => c.loaded && c.places && c.places.length)
            .sort((a, b) => Math.hypot(me.x - a.center.x, me.z - a.center.z) - Math.hypot(me.x - b.center.x, me.z - b.center.z))[0];
        if (!city || Math.hypot(me.x - city.center.x, me.z - city.center.z) > city.radius + 600) return { city: null, list: [] };
        const list = city.places.filter(pl => pl.kind === 'shop' && !slots.some(s => s && s.key === keyOf(pl)))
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
        if (st && st.name && kindOf(st.name).kind === 'police') { policePanel(body); wireTabs(body); return; }
        if (st && st.name && kindOf(st.name).kind === 'hostess') { hostessPanel(body); wireTabs(body); return; }
        if (st && st.name && kindOf(st.name).kind === 'realtor') { realtorPanel(body); wireTabs(body); return; }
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
              + (kindOf(st.name).kind === 'engineer' && window.Eng
                  ? '<p>Engineering lab. Go in and start a project at the desk: type what you will build, order the parts (Arduino boards, cables, motors, sensors, plastic rolls), 3D print the parts at the printer, build it at the workbench and sell it. ' + (Eng.state().project ? 'Now building: <b>' + esc(Eng.state().project.name) + '</b>.' : '') + ' Built so far: ' + Eng.state().built + '.</p>'
                  : '')
              + (kindOf(st.name).kind === 'engineer' && window.Eng ? '' : kindOf(st.name).kind === 'pilot' && window.Pilot
                  ? '<p>Flight school. Your pilot level: <b>' + Pilot.level() + ' of ' + Object.keys(Pilot.LEVELS).length + '</b> (' + Pilot.progress().landed + ' good landings). Go in: <b>FLY LEVEL 1</b> (passenger jet, ' + Pilot.LEVELS[1].pay + ' coins) at the desk, <b>FLY LEVEL 2</b> (cargo plane, ' + Pilot.LEVELS[2].pay + ' coins) at the simulator' + (Pilot.level() < 2 ? ', open once you land Level 1' : '') + '. Customers also pay a little while you are away.</p>'
                  : kindOf(st.name).kind === 'fire' ? '<p>Fire station. Go into your building and press <b>ANSWER THE ALARM</b> at the desk: you get a fire engine, drive to the building that is on fire and spray water until it is out. Each fire pays 60 coins' + (st.count ? ' (' + st.count + ' put out so far)' : '') + '. Customers also pay a little while you are away.</p>'
                  : '<p>' + kindOf(st.name).what + '. Go into your building and press <b>' + kindOf(st.name).label + '</b> at the desk: each shift pays ' + kindOf(st.name).pay + ' coins. Customers also pay a little while you are away.</p>')
              + '<p><button class="toggle-btn" id="job-go">SHOW ME THE WAY</button> <button class="toggle-btn" id="job-quit">GIVE UP THE BUILDING</button></p>';
        }
        body.innerHTML = tabs() + h;
        wireTabs(body);
        const $ = (id) => document.getElementById(id);
        if ($('job-save')) $('job-save').onclick = () => { const n = $('job-name').value.trim().replace(/[<>]/g, ''); if (!n) { UI.toast('Type your job first', 2000); return; } st = { name: n }; store(); const k = kindOf(n); UI.toast(k.kind === 'hostess' ? 'An air hostess! You need no building: you work on the 737.' : k.kind === 'police' ? 'A police officer! You need no building: get your car at a police station.' : k.kind === 'realtor' ? 'A realtor! You need no building: here are houses to sell.' : 'A job as ' + n + ': you get a ' + k.what.toLowerCase() + '. Now rent a building for it.', 4500); J.render(); };
        if ($('job-rename')) $('job-rename').onclick = () => { st = null; store(); J.render(); };
        body.querySelectorAll('[data-see]').forEach(b => b.onclick = () => { const o = offered[+b.dataset.see]; UI.closeModals(); SelfDrive.setPin(o.pl.p.clone(), 'The ' + o.pl.name.toLowerCase() + ' building for rent'); UI.toast('It is on your map. Its door has the ' + o.pl.name + ' board over it.', 4000); });
        body.querySelectorAll('[data-rent]').forEach(b => b.onclick = () => rent(offered[+b.dataset.rent]));
        if ($('job-go')) $('job-go').onclick = () => { UI.closeModals(); SelfDrive.setPin(new THREE.Vector3(st.x, st.y || 0, st.z), 'Your work: ' + st.name); UI.toast('Your building is on the map.', 3000); };
        if ($('job-quit')) $('job-quit').onclick = () => { st = { name: st.name }; store(); UI.toast('You gave up the building. RENT another one from the JOB button.', 4000); J.render(); };
    };
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // the two jobs as two tabs at the top of the panel: a click shows that one
    function tabs() {
        slots[cur] = st;
        return '<p style="display:flex;gap:8px">' + slots.map((s, i) => '<button class="toggle-btn" data-job="' + i + '" style="flex:1;' + (i === cur ? 'background:#1f9d55;color:#fff' : '') + '">JOB ' + (i + 1) + ': ' + (s && s.name ? esc(s.name.toUpperCase().slice(0, 18)) : 'NONE YET') + '</button>').join('') + '</p>';
    }
    function wireTabs(body) {
        body.querySelectorAll('[data-job]').forEach(b => b.onclick = () => {
            if (shift) { UI.toast('Finish what you are doing first.', 2500); return; }
            pick(+b.dataset.job); J.render();
        });
    }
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
    J.work = function (level) {
        if (shift) return 'You are working already.';
        const wait = Math.ceil((restUntil - performance.now()) / 1000);
        if (wait > 0) return 'You need a rest first: the next shift in ' + Math.floor(wait / 60) + ':' + String(wait % 60).padStart(2, '0') + '.';
        if (kindOf(st.name).kind === 'pilot' && window.Pilot) return Pilot.start(level || 1);   // (a pilot flies a lesson at San Francisco Airport: pilot.js)
        shift = { left: SHIFT, pay: kindOf(st.name).pay, stay: () => Walk.room && Walk.room.work };
        return 'Working at ' + st.name + '...';
    };
    J.working = () => !!shift;
    // a flying lesson landed well (pilot.js): the pay, and the rest before the next one
    J.lessonPaid = function (n) { Game.addCoins(n); const p = J.find('pilot') || st; if (p) { p.earned = (p.earned || 0) + n; store(); } restUntil = performance.now() + REST * 1000; };

    // ---------- a police officer: a car from the station instead of a building (officer.js) ----------
    function policePanel(body) {
        const duty = window.Officer && Officer.onDuty();
        let h = '<p>You are a <b>police officer</b> (' + esc(st.name) + '): no building and no rent.</p>'
          + '<p>' + (duty ? 'You have a <b>police car</b>. Drive up to any car or anybody walking and press the blue <b>CATCH</b> button, then stop beside the red arrow until the ticket is written: 30 coins for a car, 20 for a person. Give the car back at any police station door.'
                          : 'Go to a <b>police station</b> (every city and town has one, beside the road that runs along the freeway), walk up to its door and press <b>GET A POLICE CAR</b>. Then you can catch anybody you want.') + '</p>'
          + '<p>Caught so far: ' + (st.count || 0) + ' · Earned: <b>' + Math.floor(st.earned || 0) + ' coins</b></p>'
          + '<p><button class="toggle-btn" id="job-station">SHOW ME THE NEAREST POLICE STATION</button> <button class="toggle-btn" id="job-rename">CHANGE MY JOB</button></p>';
        body.innerHTML = tabs() + h;
        document.getElementById('job-station').onclick = () => {
            const s = window.Officer && Officer.nearestStation(); if (!s) return;
            UI.closeModals(); SelfDrive.setPin(s.at.clone(), 'The police station in ' + s.city.name);
            UI.toast('The police station in ' + s.city.name + ' is on your map. It has POLICE on the wall.', 4500);
        };
        document.getElementById('job-rename').onclick = () => { if (window.Officer && Officer.onDuty()) Officer.giveBack(); st = null; store(); J.render(); };
    }
    // ---------- an air hostess: she works on the 737, no building (places.js `hostess`) ----------
    function hostessPanel(body) {
        const h = '<p>You are an <b>air hostess</b> (' + esc(st.name) + '): no building and no rent. You work on the <b>737</b>.</p>'
          + '<p>Passengers ring one at a time: a yellow light is over whoever it is. Drinks and snacks are in the <b>front galley</b>, hot meals in the <b>back galley</b>. Fetch what they want and give it to them from the aisle by their row. A tip for each one, more if you are quick, and a bonus when all eight are served.</p>'
          + '<p>Passengers served: ' + (st.count || 0) + ' · Earned: <b>' + Math.floor(st.earned || 0) + ' coins</b></p>'
          + '<p><button class="toggle-btn" id="job-fly">GO TO WORK ON THE 737</button> <button class="toggle-btn" id="job-rename">CHANGE MY JOB</button></p>';
        body.innerHTML = tabs() + h;
        document.getElementById('job-fly').onclick = () => {
            const no = Places.cabinJob();
            if (no) { UI.toast(no, 3000); return; }
            UI.closeModals();
        };
        document.getElementById('job-rename').onclick = () => { st = null; store(); J.render(); };
    }
    // pay for a piece of work done outside a building (a caught car: officer.js)
    J.paid = function (kind, n) { const s = J.find(kind); Game.addCoins(n); if (s) { s.earned = (s.earned || 0) + n; s.count = (s.count || 0) + 1; store(); } };

    // ---------- a realtor: houses to sell instead of a building ----------
    // Three listings at a time, houses for sale in the city you were nearest when you looked
    // (shop.js `forSale`). At a listing's front door the realtor's real work begins (realtor.js):
    // meet the seller, price it, tidy, photos, the sign, an open house, offers, the inspection,
    // closing. When the keys are handed over you get 20% of what it sold for (`J.listingSold`).
    function realtorPanel(body) {
        const me = Walk.active ? Walk.pos : Car.body.position;
        // One house in each of the three nearest cities and towns (the owner: "why is it always
        // Daly City houses": all three used to be in the one nearest city, and stayed there).
        // A listing you have not started on is swapped when you open the panel somewhere else.
        const near = World.cities.filter(c => !c.satellite && c.suburbCols).sort((a, b) => Math.hypot(me.x - a.center.x, me.z - a.center.z) - Math.hypot(me.x - b.center.x, me.z - b.center.z)).slice(0, 3);
        st.listings = (st.listings || []).filter(l => l.stage || near.some(c => c.id === l.city));
        if (window.Shop && Shop.forSale) near.forEach(city => {
            if (st.listings.length >= 3 || st.listings.some(l => l.city === city.id)) return;
            const h = Shop.forSale(city).filter(h => (st.sold || []).indexOf(h.key) < 0 && (st.passed || []).indexOf(h.key) < 0)[0]; if (!h) return;
            const plan = City.housePlan(city, h.i, h.j, h.side, h.k);
            st.listings.push({ key: h.key, city: city.id, cityName: city.name, address: h.address, price: h.price, x: plan.p.x, y: plan.p.y, z: plan.p.z });
        });
        store();
        let h = '<p>You are a <b>realtor</b> (' + esc(st.name) + '): no building and no rent. Here are your listings. Drive to one and walk up to its front door: you meet the seller, set the price, tidy up, take photos, put up the sign, hold an open house, take the best offer and hand over the keys. When it sells you get 20% of the price.</p>';
        h += '<p>Sold so far: ' + (st.sold || []).length + ' · Earned: <b>' + Math.floor(st.earned || 0) + ' coins</b></p>';
        st.listings.forEach((l, i) => { h += '<div style="margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>' + esc(l.address) + '</b>, ' + esc(l.cityName) + ' · ' + l.price + ' coins · you get about <b>' + Math.round(l.price * 0.2) + '</b> · <i>' + (window.Realtor ? Realtor.stageText(l) : '') + '</i></span><button class="toggle-btn" data-list="' + i + '">SEE IT</button></div>'; });
        if (!st.listings.length) h += '<p>No houses for sale near here. Drive nearer a city and open JOB again.</p>';
        h += '<p><button class="toggle-btn" id="job-new">NEW LISTINGS NEAR ME</button> <button class="toggle-btn" id="job-rename">CHANGE MY JOB</button></p>';
        body.innerHTML = tabs() + h;
        body.querySelectorAll('[data-list]').forEach(b => b.onclick = () => { const l = st.listings[+b.dataset.list]; UI.closeModals(); SelfDrive.setPin(new THREE.Vector3(l.x, l.y, l.z), l.address + ', ' + l.cityName); UI.toast(l.address + ' is on your map.', 3000); });
        document.getElementById('job-new').onclick = () => { st.passed = (st.passed || []).concat(st.listings.filter(l => !l.stage).map(l => l.key)); st.listings = st.listings.filter(l => l.stage); store(); J.render(); };   // (other houses: the ones not started on are passed over)
        document.getElementById('job-rename').onclick = () => { st = null; store(); J.render(); };
    }
    // the listing whose front door you are standing at, on foot
    J.listingNear = function (p) {
        load();
        if (shift) return null;
        slots[cur] = st;
        for (let i = 0; i < 2; i++) {
            const s = slots[i], l = s && s.listings && s.listings.find(l => Math.hypot(p.x - l.x, p.z - l.z) < 3 && Math.abs(p.y - l.y) < 3);
            if (l) { if (i !== cur) pick(i); return l; }
        }
        return null;
    };
    // every listing of both jobs, and a way to save what realtor.js writes into one
    J.listings = () => { load(); slots[cur] = st; return slots.reduce((all, s) => all.concat(s && s.listings || []), []); };
    J.keep = () => store();
    // the keys are handed over: the realtor's share of what it sold for
    J.listingSold = function (l, price) {
        load(); slots[cur] = st;
        const s = slots.find(s => s && s.listings && s.listings.indexOf(l) >= 0), fee = Math.round(price * 0.2);
        Game.addCoins(fee);
        if (s) { s.earned = (s.earned || 0) + fee; s.sold = (s.sold || []).concat(l.key); s.listings = s.listings.filter(x => x !== l); }
        store();
        return fee;
    };

    J.update = function (dt) {
        load();
        slots[cur] = st;
        // San Francisco's buildings were laid out again in Jan 2027 (sanfrancisco.js): a building
        // rented there before that, whose door is gone, becomes the nearest shop's
        const sf = City.all.find(c => c.id === 'sf');
        if (sf && sf.loaded && sf.places && sf.places.length) slots.forEach(s => {
            if (!s || !s.key || s.city !== 'sf' || sf.places.some(pl => keyOf(pl) === s.key)) return;
            const d = (pl) => Math.hypot(pl.p.x - s.x, pl.p.z - s.z);
            const pl = sf.places.filter(q => q.kind === 'shop' && !slots.some(o => o && o.key === keyOf(q))).sort((a, b) => d(a) - d(b))[0];
            if (pl) { s.key = keyOf(pl); s.x = pl.p.x; s.y = pl.p.y; s.z = pl.p.z; s.place = pl.name; store(); }
        });
        if (!Game.started || !slots.some(s => s && s.key)) { last = null; return; }
        // the game day goes by: rent when it is up, and a little from the customers meanwhile,
        // for each job that has a building
        const t = window.Sky ? Sky.t : 0;
        let gone = last === null ? 0 : t - last; if (gone < 0) gone += 1; if (gone > 0.95) gone = 0;
        last = t;
        slots.forEach((s, i) => {
            if (!s || !s.key) return;
            s.left -= gone;
            away[i] += gone * 24 * AWAY;
            if (away[i] >= 1) { const n = Math.floor(away[i]); away[i] -= n; Game.addCoins(n); s.earned = (s.earned || 0) + n; }
            if (s.left <= 0) {
                if (Game.state.coins >= s.rent) { Game.addCoins(-s.rent); s.left += 1; UI.toast('Rent paid for ' + s.name + ': ' + s.rent + ' coins.', 4000); }
                else { UI.toast('You could not pay the rent of ' + s.rent + ' coins for ' + s.name + ', so you lost the building. The JOB button finds you another.', 7000); slots[i] = { name: s.name }; }
                st = slots[cur]; store();
            }
        });
        st = slots[cur];
        if (shift && st) {
            shift.left -= dt;
            const s = Math.ceil(shift.left);
            if (s !== shift.shown) { shift.shown = s; if (s > 0) UI.toast('Working at ' + st.name + '... ' + s + ' s', 1200); }
            if (!shift.stay()) { shift = null; UI.toast('You left in the middle of it: no pay.', 3000); }
            else if (shift.left <= 0) {
                const s0 = shift; shift = null; restUntil = performance.now() + REST * 1000;
                { Game.addCoins(s0.pay); st.earned = (st.earned || 0) + s0.pay; store(); UI.toast('Done! +' + s0.pay + ' coins from ' + st.name + '. Next one in 2 minutes.', 4500); }
            }
        }
        if ((saveClock += dt) > 15) { saveClock = 0; store(); }
    };
    return J;
})();
