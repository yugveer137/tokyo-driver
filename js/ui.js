// tokyo-driver1 v2 — HUD, start menu, settings, garage, fast travel, keyboard + touch input.
window.UI = (function () {
    const U = { area: 'Open country', limit: 65 };
    const $ = (id) => document.getElementById(id);
    let speedEl, gearEl, clockEl, areaEl, carEl, fpsEl, coinsEl, limitEl, toastTimer;

    const keyMap = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'drift' };

    // ---------- the end of a new player's seven days ----------
    // A new player's first seven days are free and nothing says so (the owner asked, Dec 2026:
    // the button that told how long was left is never shown now). When the time is up the game
    // stops for them: their coins and cars are saved, a notice covers the screen, and the page
    // loads again, where Save's money screen is waiting.
    function timeLeft(ms) {
        const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
        const n = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');
        if (d > 0) return n(d, 'day') + ' and ' + n(h, 'hour');
        if (h > 0) return n(h, 'hour') + ' and ' + n(m, 'minute');
        return m > 0 ? n(m, 'minute') + ' and ' + n(s % 60, 'second') : n(s, 'second');
    }
    function initTrial() {
        const btn = $('trial-btn');
        let showing = 0, ended = false;
        function refresh() {
            const t = Save.trial();
            btn.style.display = 'none';
            if (!t || ended) return;
            if (t.leftMs <= 0) {
                ended = true;
                try { Game.save(); } catch (e) { /* (nothing to save yet) */ }
                $('trial-over').style.display = 'flex';
                setTimeout(() => location.reload(), 4000);
                return;
            }
            const ask = 'SEE YOUR ' + (t.days ? t.days + '-DAY' : 'FREE') + ' TRIAL: HOW MUCH TIME IS LEFT?';
            // (the last five minutes it counts down by itself, so the end is no surprise)
            btn.textContent = showing > Date.now() || t.leftMs < 300000 ? 'FREE TRIAL: ' + timeLeft(t.leftMs) + ' left' : ask;
        }
        btn.onclick = () => { btn.blur(); showing = Date.now() + 8000; refresh(); };
        setInterval(refresh, 1000); refresh();
    }

    U.init = function () {
        initTrial();
        speedEl = $('hud-speed'); gearEl = $('hud-gear'); clockEl = $('hud-clock'); areaEl = $('hud-area');
        carEl = $('hud-car'); fpsEl = $('hud-fps'); coinsEl = $('hud-coins'); limitEl = $('hud-limit-v');

        window.addEventListener('keydown', e => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
            if (!Game.started) return;
            if (keyMap[e.code]) { Car.keys[keyMap[e.code]] = true; e.preventDefault(); }
            if (e.repeat) return;
            if (e.code === 'KeyZ') Car.gearUp();
            if (e.code === 'KeyX') Car.gearDown();
            if (e.code === 'KeyC') { if (window.Train && Train.riding) Train.toggleView(); else Car.toggleView(); }
            // V is the two walking buttons on one key (the owner asked, Dec 25 2026): in the car it is WALK,
            // on foot it is GET INTO YOUR CAR, which brings you to the car from anywhere
            // O switches the car off and on: black screens, the wipers stopped where they are (car.js)
            if (e.code === 'KeyO' && !(window.Walk && Walk.active) && !(window.Uber && Uber.riding()) && !(window.Train && Train.riding)) U.toast(Car.power(), 3000);
            if (e.code === 'KeyV' && window.Walk) {
                // (G did the same and was taken out, the owner asked the same day. Beside a robber friend's
                // car or another player's car V gets you into that one, as G did.)
                const W = Walk;
                if (!W.active || W.room || W.ride || W.cuffed || W.passenger) W.toggle();
                else if (window.Robbery && Robbery.jumpInNearby && Robbery.jumpInNearby()) { /* in a friend's car */ }
                else if (W.rideOffer()) W.toggle();
                else $('getin-btn').onclick();
            }
            if (e.code === 'KeyN') Sky.speed = Sky.speed === 1 ? 240 : 1;   // (a day in a minute, to look at dusk and night)
            if (e.code === 'KeyK') Features.toggleCruise();
            if (e.code === 'KeyQ') Features.setSignal('left');
            // E on foot: a door or a counter here (places.js), else the robbery's doors
            if (e.code === 'KeyE') { if (window.Walk && Walk.active) { if (!(window.Places && Places.use())) Robbery.rob(); } else Features.setSignal('right'); }
            if (e.code === 'KeyH') Features.setSignal('hazard');
            if (e.code === 'KeyT') Train.toggle();
            if (e.code === 'KeyP' && window.Shop) Shop.parkKey();           // back into your garage, when stopped by its drive
            if (e.code === 'KeyR') Car.reset();
            if (e.code === 'KeyM') { SelfDrive.pick = null; SelfDrive.mode = 'pin'; if (window.Uber) Uber.hideOptions(); SelfDrive.draw(); $('map-modal').classList.toggle('open'); }
            if (e.code === 'Escape') U.closeModals();
        });
        window.addEventListener('keyup', e => { if (keyMap[e.code]) Car.keys[keyMap[e.code]] = false; if (e.code === 'KeyE' && window.Robbery) Robbery.release(); });

        // menu
        $('continue-btn').onclick = () => U.enterDriveReady();
        $('newgame-btn').onclick = () => { if (confirm('Start a new game? Coins and cars are reset for this account.')) { Game.newGame(); Game.selectCar('starter'); U.enterDriveReady(); } };
        $('settings-btn').onclick = () => { $('menu-main').style.display = 'none'; $('settings-panel').style.display = 'block'; refreshSettings(); };
        $('settings-back').onclick = () => { $('menu-main').style.display = 'block'; $('settings-panel').style.display = 'none'; };
        $('multiplayer-btn').onclick = () => Multiplayer.showMenu();
        $('mode-toggle').onclick = () => { Robbery.setEnabled(!Robbery.isOn()); refreshSettings(); };
        $('shaders-toggle').onclick = () => { Shaders.set(!Shaders.on); refreshSettings(); };      // (the glow and the richer colours: shaders.js)
        $('switch-player-btn').onclick = () => Save.signOut();
        $('login-save').onclick = () => {
            const wrong = Save.changeLogin($('new-email').value, $('new-code').value);
            refreshSettings();
            $('login-note').textContent = wrong || 'Saved. Sign in with these from now on.';
            if (!wrong) { $('new-email').value = ''; $('new-code').value = ''; }
        };
        ['new-email', 'new-code'].forEach(id => $(id).addEventListener('keydown', e => e.stopPropagation()));   // (typing here is not driving)
        $('paylink-save').onclick = () => {
            const v = $('paylink-input').value.trim();
            if (v && !/^https:\/\//i.test(v)) { $('paylink-note').textContent = 'The link must start with https://'; return; }
            Save.setGlobal('td_pay_link', v); $('paylink-note').textContent = v ? 'Saved. Players see this link on the $25 screen.' : 'Cleared.';
        };
        $('drive-btn').onclick = () => { $('drive-btn').style.display = 'none'; Game.start(); U.toast('Drive safe. Take Exit 1 for San Francisco.'); };

        // side buttons + modals
        $('garage-btn').onclick = () => { U.renderGarage(); $('garage-modal').classList.add('open'); };
        $('travel-btn').onclick = () => { U.renderTravel(); $('travel-modal').classList.add('open'); };
        $('delivery-btn').onclick = () => { if (Game.started) Features.startDelivery(); };
        $('cruise-btn').onclick = () => { if (Game.started) Features.toggleCruise(); };
        $('race-btn').onclick = () => { if (Game.started) Races.startStreet(); };
        $('train-btn').onclick = () => { if (Game.started) Train.toggle(); };
        $('map-btn').onclick = () => { SelfDrive.pick = null; SelfDrive.mode = 'pin'; if (window.Uber) Uber.hideOptions(); SelfDrive.draw(); $('map-modal').classList.add('open'); };
        $('uber-btn').onclick = () => { if (Game.started) Uber.button(); };
        $('rent-btn').onclick = () => { if (Game.started) Rental.open(); };
        $('hire-btn').onclick = () => { if (Game.started) Driver.open(); };
        $('job-btn').onclick = () => { if (Game.started) Job.open(); };
        $('order-btn').onclick = () => { if (Game.started) Tech.openOrder(); };
        $('music-btn').onclick = () => { if (Game.started) Music.toggle(); };
        $('wipers-btn').onclick = () => { if (Game.started) Car.nextWipers(); };
        $('look-btn').onclick = () => { if (Game.started) U.toast(Car.lookNext(), 2500); };
        $('zoom-btn').onclick = () => { if (Game.started) U.toast(Car.zoomNext(), 1500); };
        $('cops-btn').onclick = () => { if (Game.started) Call.open(); };
        $('catch-btn').onclick = () => { if (Game.started) Officer.catch(); };
        // the Waymo's SELF DRIVE button: open the map to pick a city, then a street
        $('selfdrive-btn').onclick = () => { SelfDrive.pick = null; SelfDrive.mode = 'drive'; if (window.Uber) Uber.hideOptions(); SelfDrive.showOverview(); $('map-modal').classList.add('open'); U.toast('Click a city for its street map, then click where to go', 3000); };
        $('map-back').onclick = () => SelfDrive.showOverview();
        $('friends-btn').onclick = () => Robbery.callFriends();             // robbery mode only (shown by Robbery.setEnabled)
        $('msg-btn').onclick = () => { Robbery.renderMessages(); $('msg-modal').classList.add('open'); };
        $('escape-btn').onclick = () => Robbery.sneak();                        // shown only while in jail
        $('escape-big').onclick = () => Robbery.sneak();
        $('next-city').onclick = () => Robbery.nextCity();
        $('getmoney-big').onclick = () => Robbery.getMoney();
        $('chat-alert-reply').onclick = () => { $('chat-alert').classList.remove('on'); Robbery.renderMessages(); $('msg-modal').classList.add('open'); };
        document.querySelectorAll('#msg-who button').forEach((b, i) => b.onclick = () => { Robbery.msgWho = i; Robbery.renderMessages(); });
        const sendMsg = () => { const t = $('msg-text').value.trim(); if (!t) return; Robbery.message(Robbery.msgWho || 0, t); $('msg-text').value = ''; Robbery.renderMessages(); };
        $('msg-send').onclick = sendMsg;
        $('msg-text').addEventListener('keydown', e => { if (e.key === 'Enter') { sendMsg(); e.stopPropagation(); } });
        // paste or drop a screenshot into the chat
        const takeImage = (files) => { const f = [...(files || [])].find(x => x.type && x.type.startsWith('image/')); if (!f) return false; const rd = new FileReader(); rd.onload = () => { Robbery.messageImage(Robbery.msgWho || 0, rd.result); Robbery.renderMessages(); }; rd.readAsDataURL(f); return true; };
        $('msg-modal').addEventListener('paste', e => { const items = e.clipboardData && e.clipboardData.files; if (takeImage(items)) e.preventDefault(); });
        $('msg-modal').addEventListener('dragover', e => e.preventDefault());
        $('msg-modal').addEventListener('drop', e => { e.preventDefault(); takeImage(e.dataTransfer && e.dataTransfer.files); });
        $('map-cancel').onclick = () => { SelfDrive.cancel(); U.closeModals(); };
        $('map-clear').onclick = () => { SelfDrive.clearPin(); SelfDrive.draw(); U.toast('Address cleared'); };
        $('osm-btn').onclick = () => { if (Game.started) OSM.enter(); };
        $('osm-exit').onclick = () => OSM.exit();
        $('fwrace-btn').onclick = () => { if (Game.started) Races.startFreeway(); };
        $('lane-btn').onclick = () => { if (Game.started) Features.toggleLaneLock(); };
        $('front-btn').onclick = () => { if (Game.started) Features.toggleFrontLock(); };
        $('view-btn').onclick = () => { if (window.Train && Train.riding) Train.toggleView(); else Car.toggleView(); };
        $('walk-btn').onclick = () => { if (Game.started && window.Walk) Walk.toggle(); };
        $('fix-btn').onclick = () => { if (Game.started) Features.fixAtWorkshop(); };
        $('damage-btn').onclick = () => { Features.renderDamage(); $('damage-modal').classList.add('open'); };
        // on foot (a phone has no G key): straight back into the car, wherever it is parked
        $('getin-btn').onclick = () => {
            const W = window.Walk; if (!W || !W.active) return;
            if (W.room || W.ride || W.cuffed || W.passenger || W.pos.distanceTo(Car.body.position) < 5) W.toggle(); else W.getIn();
        };
        $('saves-btn').onclick = () => { Save.backup(); U.renderSaves(); $('saves-modal').classList.add('open'); };
        $('login-btn').onclick = () => { U.renderLogin(); $('login-modal').classList.add('open'); };
        // GIVE A STAR: the game's own likes, one a device (visits.js). The button fades once you have given yours.
        const starLabel = () => { const b = $('star-btn'), done = Visits.starred(); b.textContent = done ? 'YOU GAVE A STAR ⭐' : 'GIVE A STAR ⭐'; b.style.opacity = done ? 0.6 : 1; };
        starLabel();
        $('star-btn').onclick = () => Visits.star().then(how => {
            starLabel();
            if (how === 'given') U.toast(Visits.stars === 1 ? 'Thank you! That is the game\'s first star.' : 'Thank you for the star! The game has ' + Visits.stars.toLocaleString() + ' stars now.', 4000);
            else if (how === 'already') U.toast('You already gave the game a star. Thank you!');
            else if (how === 'offsite') U.toast('Stars are only counted on the website, not on this copy of the game.', 4000);
            else U.toast('The star could not be counted just now. Try again in a little while.', 4000);
        });
        // STAR COUNT, for the creator alone: his page of the game's stars on GitHub and how many have played
        if (Save.isCreator()) { $('stars-btn').style.display = ''; $('stars-btn').onclick = () => window.open('stars.html', '_blank'); }
        $('reset-btn').onclick = () => { if (Game.started) Car.reset(); };
        $('tow-btn').onclick = () => { if (Game.started) Features.callTow(); };
        document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).classList.remove('open'));

        // phones: the button panel folds behind MENU, and closes again once a button is tapped
        $('menu-toggle').onclick = () => { const open = $('side-btns').classList.toggle('open'); $('menu-toggle').textContent = open ? 'MENU ▴' : 'MENU ▾'; };
        document.querySelectorAll('.side-btn').forEach(b => b.addEventListener('click', () => { $('side-btns').classList.remove('open'); $('menu-toggle').textContent = 'MENU ▾'; }));
        // touch controls on touch devices
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
            $('touch').classList.add('on');
            const bind = (id, key) => {
                const el = $(id);
                const on = (e) => { e.preventDefault(); Car.keys[key] = true; };
                const off = (e) => { e.preventDefault(); Car.keys[key] = false; };
                el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
                el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
            };
            bind('t-left', 'left'); bind('t-right', 'right'); bind('t-brake', 'back'); bind('t-gas', 'fwd'); bind('t-drift', 'drift');
        }
    };

    function refreshSettings() {
        $('mode-toggle').textContent = (window.Robbery && Robbery.isOn()) ? 'ROBBERY' : 'DRIVE';
        $('shaders-toggle').textContent = !Shaders.ready ? 'NOT ON THIS DEVICE' : Shaders.on ? 'ON' : 'OFF';
        $('who-label').textContent = Save.isCreator() ? 'creator' : Save.account();
        // your login: the email and the password (a player made his up; the creator's are the game's own)
        const info = Save.loginInfo() || { email: '', code: null };
        $('set-email').textContent = info.email || 'not signed in';
        $('set-pass-label').textContent = info.creator ? 'Creator password' : 'Your password';
        $('set-pass').textContent = info.code || 'not kept on this device';
        $('login-change').style.display = info.email && !info.creator ? 'block' : 'none';
        $('login-note').textContent = info.creator ? 'Your creator email and password are part of the game itself, so they cannot be changed from here. The password shows once you have typed it under I AM CREATOR on this device.' : '';
        $('paylink-row').style.display = Save.isCreator() ? 'block' : 'none';
        $('paylink-input').value = Save.getGlobal('td_pay_link', '') || '';
    }

    U.showMenu = function () { $('start-screen').style.display = 'flex'; };
    U.enterDriveReady = function () { $('start-screen').style.display = 'none'; $('drive-btn').style.display = 'block'; };
    // The SAVES panel: the backups of this account's save (save.js), newest first. RESTORE puts
    // one back and reloads the game on it.
    U.renderSaves = function () {
        const body = $('saves-body'); body.innerHTML = '';
        const list = Save.backups();
        const say = document.createElement('div'); say.className = 'own-row';
        say.textContent = list.length ? 'The game keeps copies of your save as you play. Pick one to go back to it: your coins, cars, houses and things as they were then.' : 'No saved copies yet. One is made when a game starts and every ten minutes after.';
        body.appendChild(say);
        // the owner's own button: this game, as it is now, onto the public site (Save.carryLink)
        if (Save.isCreator() && !/github\.io$/.test(location.hostname)) {
            const row = document.createElement('div'); row.className = 'own-row';
            const text = document.createElement('span'); text.textContent = 'Take this game to the website: your coins, cars, houses and things. Sign in there as the creator when it asks.';
            const go = document.createElement('button'); go.className = 'toggle-btn'; go.textContent = 'TAKE IT TO THE WEBSITE';
            go.onclick = () => { Game.save(); const link = Save.carryLink(); if (link) window.open(link, '_blank'); };
            row.appendChild(text); row.appendChild(go); body.appendChild(row);
        }
        // The game as an app (Add to Dock, Add to Home Screen) keeps its own saves, apart from
        // Safari's: the owner opened the app and found a new game (Dec 2026). So the creator can
        // copy his game here and paste it there. What is copied is the same link `#bring=` takes.
        if (Save.isCreator()) {
            const row = document.createElement('div'); row.className = 'own-row';
            const text = document.createElement('span'); text.textContent = 'Move this game between Safari and the app: COPY MY GAME where your game is, then PASTE MY GAME in the other one.';
            const copy = document.createElement('button'); copy.className = 'toggle-btn'; copy.textContent = 'COPY MY GAME';
            copy.onclick = () => {
                Game.save();
                const link = Save.carryLink();
                if (!link) return;
                navigator.clipboard.writeText(link).then(() => U.toast('Copied. Now open the other one, go to SAVES and press PASTE MY GAME.', 5000),
                    () => U.toast('Could not copy it here.', 3000));
            };
            const paste = document.createElement('button'); paste.className = 'toggle-btn'; paste.textContent = 'PASTE MY GAME';
            const bring = (pasted) => {
                const m = String(pasted || '').match(/#bring=([A-Za-z0-9_-]+)/);
                if (!m) { U.toast('That is not a copied game. Press COPY MY GAME in the other one first.', 4000); return; }
                location.hash = 'bring=' + m[1]; location.reload();          // (the game asks before it takes it, and keeps a copy of this one)
            };
            paste.onclick = () => {
                // a browser may not let a page read what was copied: then a box to paste into (Cmd+V)
                const box = () => {
                    if (row.querySelector('input')) return;
                    const input = document.createElement('input'); input.placeholder = 'Click here and press Cmd+V'; input.style.cssText = 'width:100%;margin-top:8px;padding:8px;border-radius:8px;border:1px solid #ffffff55;background:#0008;color:#fff';
                    input.addEventListener('paste', (e) => { e.preventDefault(); bring((e.clipboardData || window.clipboardData).getData('text')); });
                    input.addEventListener('keydown', (e) => e.stopPropagation());
                    row.appendChild(input); input.focus();
                };
                if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(bring, box); else box();
            };
            row.appendChild(text); row.appendChild(copy); row.appendChild(paste); body.appendChild(row);
        }
        const today = new Date().toDateString();
        list.forEach(b => {
            const d = new Date(b.at), day = d.toDateString() === today ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
            const row = document.createElement('div'); row.className = 'own-row';
            const text = document.createElement('span');
            text.textContent = day + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '   ' + b.coins.toLocaleString('en-US') + ' coins, ' + b.cars + (b.cars === 1 ? ' car' : ' cars') + (b.houses ? ', ' + b.houses + (b.houses === 1 ? ' house' : ' houses') : '');
            const go = document.createElement('button'); go.className = 'toggle-btn'; go.textContent = 'RESTORE';
            go.onclick = () => {
                if (!confirm('Go back to this save? You will have ' + b.coins.toLocaleString('en-US') + ' coins again. The save you have now is kept in this list too.')) return;
                if (Save.restore(b.at)) location.reload(); else U.toast('That save could not be put back.', 3000);
            };
            row.appendChild(text); row.appendChild(go); body.appendChild(row);
        });
        // for the creator: the times the game froze or broke, newest first (freeze.js)
        if (Save.isCreator() && window.Freeze) {
            const lines = Freeze.lines();
            const head = document.createElement('div'); head.className = 'own-head'; head.style.marginTop = '14px';
            head.textContent = lines.length ? 'FREEZES AND ERRORS (TELL CLAUDE WHAT THESE SAY)' : 'FREEZES AND ERRORS: NONE WRITTEN DOWN YET';
            body.appendChild(head);
            lines.forEach(l => { const row = document.createElement('div'); row.className = 'own-row'; row.style.fontSize = '13px'; row.textContent = l; body.appendChild(row); });
        }
    };

    // MY EMAIL & PASSWORD: what this player signs in with (Save.loginInfo)
    U.renderLogin = function () {
        const body = $('login-body'); body.innerHTML = '';
        const info = Save.loginInfo();
        const row = (label, value, big) => {
            const r = document.createElement('div'); r.className = 'own-row';
            const a = document.createElement('span'); a.textContent = label;
            const b = document.createElement('b'); b.textContent = value; b.style.userSelect = 'text'; if (big) b.style.fontSize = '1.15rem';
            r.appendChild(a); r.appendChild(b); body.appendChild(r);
        };
        const say = (text) => { const d = document.createElement('div'); d.className = 'own-row'; d.style.opacity = '0.8'; d.style.fontSize = '0.82rem'; d.textContent = text; body.appendChild(d); };
        if (!info) { say('You are not signed in.'); return; }
        row(info.creator ? 'Owner email' : 'Email', info.email, true);
        row(info.creator ? 'Creator password' : 'Your code', info.code || 'not kept on this device', !!info.code);
        if (info.creator && !info.code) say('The game does not keep your creator password until you have typed it here once. Sign in with I AM CREATOR on this device and it will be shown from then on.');
        say(info.creator ? 'You type these under I AM CREATOR, at the bottom right of the $25 screen.' : 'You type these on the login page when the game asks who you are.');
    };

    U.closeModals = function () { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); };

    U.toast = function (text, ms) {
        const t = $('toast'); t.textContent = text; t.classList.add('show');
        clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms || 1800);
    };

    U.renderGarage = function () {
        const grid = $('cars-grid'); grid.innerHTML = '';
        $('garage-coins').textContent = Game.state.coins + ' coins';
        const robbery = !!(window.Robbery && Robbery.isOn());
        Object.entries(CARS).forEach(([id, d]) => {
            if (id === 'waymo') return;                                      // (the owner had the Waymo taken out of the garage, Dec 2026; the Uber still uses its running gear)
            const owned = Game.state.ownedCars.includes(id), selected = Game.state.selectedCar === id;
            const locked = d.robberyOnly && !robbery;                       // the Robber's Car: only in ROBBERY mode (Settings > Game mode)
            const card = document.createElement('div');
            card.className = 'car-card' + (selected ? ' selected' : '');
            const col = '#' + (d.bodyColor || d.color || 0x888888).toString(16).padStart(6, '0');
            card.innerHTML = `
                <div class="car-preview" style="background: linear-gradient(135deg, ${col}, #222);">🚗</div>
                <h3>${d.name}</h3>
                <div class="car-stats">
                    <div><span>Speed</span><div class="stat-bar"><div class="stat-fill" style="width:${Math.min(100, d.maxSpeed / 3)}%"></div></div></div>
                    <div><span>Accel</span><div class="stat-bar"><div class="stat-fill" style="width:${Math.min(100, d.acceleration * 2)}%"></div></div></div>
                    <div><span>Handling</span><div class="stat-bar"><div class="stat-fill" style="width:${Math.min(100, d.handling * 4500)}%"></div></div></div>
                </div>
                ${owned ? '' : `<div class="car-price">${d.price} coins</div>`}${d.robberyOnly ? '<div class="car-price">ROBBERY mode only</div>' : ''}`;
            const btn = document.createElement('button');
            btn.className = 'car-btn ' + (owned ? (selected ? 'selected-btn' : 'select-btn') : 'buy-btn');
            btn.textContent = locked ? 'ROBBERY ONLY' : owned ? (selected ? 'EQUIPPED' : 'SELECT') : 'BUY';
            btn.disabled = locked || selected || (!owned && Game.state.coins < d.price);
            btn.onclick = () => {
                if (owned) { Game.selectCar(id); U.toast('Now driving the ' + d.name); }
                else if (Game.buyCar(id)) { Game.selectCar(id); U.toast('Bought the ' + d.name + '!'); }
                U.renderGarage();
            };
            card.appendChild(btn);
            grid.appendChild(card);
        });
    };

    U.renderTravel = function () {
        const list = $('travel-list'); list.innerHTML = '';
        World.cities.forEach(c => {
            const b = document.createElement('button');
            b.className = 'travel-btn';
            b.innerHTML = `${c.name}<small>${c.sub || ''} · ${c.exitNumber !== undefined ? 'Exit ' + c.exitNumber + ' · ' + (c.side === 1 ? 'northbound side' : 'southbound side') : 'over the Golden Gate'}</small>`;   // (Sausalito has no exit of its own)
            b.onclick = () => { U.closeModals(); World.travelTo(c); U.toast('On I-80, one mile before the ' + c.name + ' exit'); };
            list.appendChild(b);
        });
    };

    U.update = function (fps) {
        if (!Car.body) return;
        speedEl.textContent = Math.round(Car.mph);
        gearEl.textContent = CFG.GEARS[Car.gear].name;
        clockEl.textContent = Sky.clockText();
        areaEl.textContent = U.area;
        carEl.textContent = Car.data.name;
        coinsEl.textContent = Game.state.coins;
        limitEl.textContent = U.limit;
        if (fps !== undefined) fpsEl.textContent = Math.round(fps) + ' fps';
    };

    return U;
})();
