// tokyo-driver1 v2 — a driver of your own (the owner asked, Dec 2026): the HIRE A DRIVER button.
// You hire Maya for a number of days at a few coins a day. While she works for you, you only
// tell her where to go: set an address on the MAP (a click, or one of the GO HOME buttons), or
// type a place in her panel, and she drives your car there, whatever car it is. Touch the
// wheel and you are driving again; DRIVE ON in her panel hands it back to her.
//
// She is self-drive with a person at the wheel: selfdrive.js asks Driver.hired() and then
// drives any car, at her speed (Driver.TOP on the freeway) and with her words. While she is
// driving, the view from inside the car (C) is from the back seat with her in front, as in an
// Uber (Car.setChauffeur).
//
// A day is a day on the game's clock, counted down while you play whether she is driving or
// not, as a rented car's days are (rental.js). How long is left is kept in the save key `driver`.
window.Driver = (function () {
    const D = {};
    D.name = 'Maya';
    D.TOP = 120;                                                          // mph on the freeway
    const DAY = 3;                                                        // coins a day
    const LENGTHS = [[1, 1], [3, 3], [7, 6]];                            // days, and how many of them you pay for (a week: one day free)
    let state, loaded = false, last = null, saved = 0, warned = false, look = null;

    function load() {
        if (loaded) return;
        loaded = true;
        const s = Save.get('driver', null);
        state = s && s.left > 0 ? { left: Number(s.left) || 0 } : null;
    }
    function store() { Save.set('driver', state); saved = 0; }
    const leftText = (left) => Rental.leftText(left);
    const say = (text, ms) => UI.toast(D.name + ': "' + text + '"', ms || 3500);

    D.hired = () => { load(); return !!state; };
    // is she the one driving right now?
    D.driving = () => !!(window.SelfDrive && SelfDrive.active && SelfDrive.opts && SelfDrive.opts.who);
    // what she looks like: always the same woman, in a dark jacket
    D.look = function () {
        if (!look && window.Peds) {
            const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear().getHex();
            look = Object.assign(Peds.lookFor('Maya the driver'), { woman: true, style: 'tail', legs: 'long', sleeves: 'long', pack: false, shirt: lin(0x1d2b4f), hair: lin(0x2a1a12) });
        }
        return look;
    };

    // why she cannot drive off right now, or null
    function cannot() {
        if (!Car.body) return 'Not yet';
        if (window.Uber && Uber.phase !== 'idle') return 'Finish with your Uber first';
        if (window.Train && Train.riding) return 'Get off the train first';
        if (window.Walk && Walk.active) return 'Get in the car first (V)';
        if (Car.towed || Car.frozen) return 'Not right now';
        return null;
    }
    // drive to a spot: the address goes on the map too, so the little map shows the way
    function go(spot, label) {
        const no = cannot(); if (no) { UI.toast(no); return false; }
        UI.closeModals();
        SelfDrive.setPin(spot, label, true);
        SelfDrive.goTo(spot, { label });
        return true;
    }

    // She is stuck (selfdrive.js asks when its car has not moved for four seconds): she puts
    // the car back on the road, as RESET CAR does, and carries on to the address. Three times
    // on one trip, and then the wheel is yours. Answers whether she is carrying on.
    let trip = null;
    D.unstick = function () {
        load();
        const pin = window.SelfDrive && SelfDrive.pin;
        if (!state || !pin || cannot()) return false;
        if (!trip || trip.p !== pin.p) trip = { p: pin.p, tries: 0 };       // (a new address: a new count)
        if (++trip.tries > 3) return false;
        Car.reset(true);
        SelfDrive.goTo(pin.p, { label: pin.label, quiet: true });
        say('Sorry about that. Back on the road.', 2500);
        return SelfDrive.active;
    };

    D.hire = function (days) {
        load();
        const len = LENGTHS.find(l => l[0] === days); if (!len) return;
        const cost = DAY * len[1];
        if (cost > Game.state.coins) { UI.toast('Not enough coins: ' + cost + ' for ' + days + (days === 1 ? ' day' : ' days')); return; }
        Game.addCoins(-cost);
        const more = !!state;
        state = { left: (more ? state.left : 0) + days };
        warned = false; store();
        if (more) UI.toast(D.name + ' stays on: ' + leftText(state.left) + ' now.', 3500);
        else say('Hello! I am your driver for ' + days + (days === 1 ? ' day' : ' days') + '. Set an address on the MAP and I will take you there.', 5000);
        D.render();
    };
    // she goes home: the full days not used are paid back
    D.letGo = function () {
        load(); if (!state) return;
        const back = Math.floor(state.left) * DAY;
        if (D.driving()) SelfDrive.cancel(true);
        if (back) Game.addCoins(back);
        state = null; store();
        UI.toast(D.name + ' has gone home' + (back ? ': ' + back + ' coins back for the days not used.' : '.'), 3500);
        D.render();
    };
    // the map, to pick where she should go
    D.where = function () {
        SelfDrive.pick = null; SelfDrive.mode = 'pin';
        if (window.Uber) Uber.hideOptions();
        UI.closeModals();
        SelfDrive.showOverview(); document.getElementById('map-modal').classList.add('open');
        UI.toast('Click a city, then a street corner: ' + D.name + ' drives you there.', 3500);
    };
    // on to the address already set (after you took the wheel for a bit)
    D.driveOn = function () { const pin = SelfDrive.pin; if (pin) go(pin.p, pin.label); };
    D.stop = function () { if (D.driving()) { SelfDrive.cancel(true); say('Stopping. The wheel is yours.', 2500); } D.render(); };
    // Typed in her panel: "home", a house's street, or the name of a city or town.
    D.tell = function (text) {
        load();
        const m = String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!m || !state) return;
        if (/\b(stop|pull over|wait)\b/.test(m)) { D.stop(); return; }
        const homes = window.Shop && Shop.homes ? Shop.homes() : [];
        const street = homes.find(h => m.indexOf(h.address.toLowerCase().replace(/^\d+ /, '')) !== -1);
        if (street || /\bhome\b|\bhouse\b/.test(m)) {
            const h = street || homes[0];
            if (!h) { say('You have no house yet. Tell me a city instead.'); return; }
            if (go(h.spot, 'home, ' + h.address + ', ' + h.cityName)) say('Home it is: ' + h.address + ', ' + h.cityName + '.');
            return;
        }
        const city = World.cities.slice().sort((a, b) => b.name.length - a.name.length).find(c => m.indexOf(c.name.toLowerCase()) !== -1)
            || World.cities.find(c => c.name.toLowerCase().split(' ').some(w => w.length > 3 && m.split(' ').indexOf(w) !== -1));
        if (!city) { say('I do not know that place. Tell me a city, or say home.'); return; }
        const a = SelfDrive.addressAt(city, 0, 0);                         // (the street corner in the middle of town)
        if (go(city.toWorld(a.lx, a.lz), a.name + ', ' + city.name)) say('To ' + city.name + '. Sit back.');
    };

    // The button under the speed display while she works for you: how long is left, and a
    // click opens her panel.
    let badge = null, shown = '';
    function showLeft() {
        badge = badge || document.getElementById('hired-btn'); if (!badge) return;
        if (!badge.onclick) badge.onclick = () => { if (Game.started) D.open(); };
        const text = state ? 'DRIVER: ' + D.name + (D.driving() ? ' is driving' : '') + ' · ' + leftText(state.left) + ' left' : '';
        if (text !== shown) { shown = text; badge.textContent = text; badge.style.display = text ? 'block' : 'none'; }
        if (state) badge.classList.toggle('low', state.left < 1 / 24);
    }

    D.update = function (dt) {
        load();
        // how much of a day has gone by on the game's clock (as rental.js counts it)
        const t = window.Sky ? Sky.t : 0;
        let gone = last === null ? 0 : t - last; if (gone < 0) gone += 1; if (gone > 0.95) gone = 0;
        last = t;
        if (state) {
            state.left -= gone;
            saved += dt; if (saved > 15) store();
            if (!warned && state.left < 1 / 24 && state.left > 0) { warned = true; say('One more hour and my time is up. HIRE A DRIVER adds more days.', 4500); }
            if (state.left <= 0) {
                const was = D.driving();
                state = null; store();
                if (was) SelfDrive.cancel(true);
                say('My time is up. ' + (was ? 'The wheel is yours. ' : '') + 'Goodbye!', 4500);
            }
        }
        showLeft();
        // from the back seat while she drives, behind your own wheel when she does not
        if (Car.setChauffeur) Car.setChauffeur(D.driving() && Car.data && !Car.data.isUber ? (SelfDrive.opts.wife && window.Marry ? Marry.driverLook() : D.look()) : null);   // (or your wife at the wheel: marry.js)
    };

    // ---------- the HIRE A DRIVER panel ----------
    D.render = function () {
        load();
        const body = document.getElementById('hire-body'); if (!body) return;
        const coins = document.getElementById('hire-coins'); if (coins) coins.textContent = Game.state.coins + ' coins';
        body.innerHTML = '';
        const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
        const button = (row, text, fn, cls) => { const b = el('button', text, cls || 'toggle-btn'); b.onclick = fn; row.appendChild(b); return b; };
        const note = el('div', '', 'rent-note');
        if (!state) {
            note.textContent = D.name + ' drives your car for you, whatever car it is. Set an address on the MAP, press GO HOME, or just tell her a city, and she takes you there. Touch the wheel and you are driving again. ' +
                DAY + ' coins a day; a day is a day on the game\'s clock. A week costs six days.';
            body.appendChild(note);
        } else {
            const pin = SelfDrive.pin;
            note.appendChild(el('b', D.name + ' is your driver. '));
            note.appendChild(document.createTextNode(leftText(state.left) + ' left.' + (D.driving() ? ' She is driving' + (pin ? ' to ' + pin.label : '') + '.' : '')));
            const row = el('div', '', 'rent-row');
            if (D.driving()) button(row, 'STOP HERE', () => { D.stop(); UI.closeModals(); });
            else if (pin) button(row, 'DRIVE ON TO ' + pin.label.toUpperCase(), () => D.driveOn());
            button(row, 'PICK A PLACE ON THE MAP', () => D.where());
            (window.Shop && Shop.homes ? Shop.homes() : []).forEach(h => button(row, 'HOME: ' + h.address + ', ' + h.cityName, () => go(h.spot, 'home, ' + h.address + ', ' + h.cityName)));
            note.appendChild(row);
            // tell her in words
            const line = el('div', '', 'rent-row');
            const input = el('input'); input.type = 'text'; input.id = 'hire-say'; input.maxLength = 60; input.placeholder = 'Tell her where: a city, or home';
            const send = () => { const text = input.value; input.value = ''; input.blur(); D.tell(text); };
            input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); if (e.key === 'Escape') input.blur(); };
            input.onkeyup = (e) => e.stopPropagation();
            line.appendChild(input); button(line, 'GO', send);
            note.appendChild(line);
            body.appendChild(note);
        }
        const days = el('div', '', 'rent-days'); days.style.maxWidth = '420px';
        LENGTHS.forEach(([n, paid]) => {
            const cost = DAY * paid;
            const b = button(days, '', () => D.hire(n), 'car-btn buy-btn');
            b.innerHTML = (state ? '+' : 'HIRE FOR ') + n + (n === 1 ? ' DAY' : ' DAYS') + '<br><small>' + cost + ' coins</small>';
            b.disabled = cost > Game.state.coins;
        });
        body.appendChild(days);
        if (state) { const row = el('div', '', 'rent-row'); button(row, 'LET HER GO', () => D.letGo()); body.appendChild(row); }
    };
    D.open = function () { D.render(); document.getElementById('hire-modal').classList.add('open'); };

    return D;
})();
