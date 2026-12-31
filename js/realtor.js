// realtor.js: the realtor's real work (the owner asked, Dec 31 2026: "you're supposed to actually
// show the house", and to look up what a realtor does and put all of it in the game).
//
// What a listing agent really does, in order, and so what you do for each of your listings
// (job.js keeps them; a listing's `stage` says how far you have got, and it is saved):
//   new      meet the seller in the house
//   price    look at what houses nearby sold for and pick the asking price
//   agree    fill in the listing agreement with the seller, typing each line yourself
//   tidy     tidy up the three rooms (staging)
//   photo    take a photo of each room
//   write    type the advert for the house
//   sign     outside, put up the FOR SALE sign: the house is now listed
//   listed   hold an open house
//   show1/2  show two buyers round the three rooms, and answer each one's question honestly
//   offers   look at the offers with the seller, maybe ask for more, take one
//   inspect  the inspector finds something: have it fixed or give money off
//   close    fill in and sign the closing papers
// The papers are typed in by the player (the owner asked: "type in the papers", `paper`): a
// line that is wrong is marked and nothing is signed until every line is right.
//   keys     hand the buyer the keys: sold, and you get your share (job.js `listingSold`)
// The house is the one places.js builds for a viewing (`ownHouse`), which hands the room to
// `Realtor.decorate`. Each screen has its own.
window.Realtor = (function () {
    'use strict';
    const R = {};
    const ORDER = ['new', 'price', 'agree', 'tidy', 'photo', 'write', 'sign', 'listed', 'show1', 'show2', 'offers', 'inspect', 'close', 'keys', 'sold'];
    const SELLERS = ['Mr. Park', 'Mrs. Alvarez', 'Mr. Osei', 'Ms. Novak', 'Mr. Singh', 'Mrs. Bell'];
    const BUYERS = ['Omar', 'Lucy', 'Mr. Brooks', 'Dana', 'Mrs. Chen', 'Theo', 'Ms. Patel', 'Jonas'];
    const FAULTS = ['the kitchen tap drips', 'one window pane is cracked', 'a roof tile is loose', 'the heater is old and noisy'];
    const SHARE = 0.2;                                                       // (your part of the price, as before)

    // a steady number 0..1 from a listing's key, so a house always has the same seller and buyers
    function chance(key, n) {
        let h = 2166136261 + (n || 0) * 977;
        for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0) / 4294967296;
    }
    const round10 = (n) => Math.round(n / 10) * 10;
    const at = (l) => ORDER.indexOf(l.stage || 'new');
    const is = (name) => ORDER.indexOf(name);
    const seller = (l) => SELLERS[Math.floor(chance(l.key, 1) * SELLERS.length)];
    function buyers(l) {
        const a = Math.floor(chance(l.key, 2) * BUYERS.length), b = (a + 1 + Math.floor(chance(l.key, 3) * (BUYERS.length - 1))) % BUYERS.length;
        return [BUYERS[a], BUYERS[b]];
    }
    const fault = (l) => FAULTS[Math.floor(chance(l.key, 4) * FAULTS.length)];
    function go(l, stage) { l.stage = stage; l.did = [0, 0, 0]; Job.keep(); }

    // ---------- what to do now ----------
    R.todo = function (l) {
        const s = l.stage || 'new', b = buyers(l);
        return s === 'new' ? 'Meet the seller in the house: walk up to ' + seller(l) + ' and press E.'
            : s === 'price' ? 'At the table, check what houses nearby sold for and pick the asking price.'
            : s === 'agree' ? 'At the table, fill in the listing agreement with ' + seller(l) + '.'
            : s === 'tidy' ? 'Get the house ready: tidy up the living room, the kitchen and the bedroom.'
            : s === 'photo' ? 'Take a photo of each of the three rooms for the listing.'
            : s === 'write' ? 'At the table, write the advert for the house.'
            : s === 'sign' ? 'Go out of the front door and put up the FOR SALE sign.'
            : s === 'listed' ? 'The house is listed. Go to its front door and hold an open house.'
            : s === 'show1' ? 'Show ' + b[0] + ' the three rooms. They follow you.'
            : s === 'show2' ? 'Now show ' + b[1] + ' the three rooms.'
            : s === 'offers' ? 'The offers are on the table. Look at them with the seller.'
            : s === 'inspect' ? 'The inspector is by the kitchen. Hear what was found.'
            : s === 'close' ? 'Closing day: fill in the closing papers at the table.'
            : s === 'keys' ? 'Hand ' + l.buyer + ' the keys.'
            : 'Sold!';
    };
    // one short word for the JOB panel's list
    R.stageText = function (l) {
        const n = at(l);
        return n === 0 ? 'meet the seller' : n < is('sign') ? 'getting it ready' : n === is('sign') ? 'put up the sign' : n === is('listed') ? 'hold an open house' : n < is('offers') ? 'open house' : n === is('offers') ? 'offers are in' : n === is('inspect') ? 'inspection' : 'closing';
    };

    // ---------- a question with buttons for answers ----------
    let modal = null;
    function ask(title, text, options) {
        if (!modal) {
            modal = document.createElement('div');
            modal.className = 'modal'; modal.id = 'realtor-modal';
            modal.innerHTML = '<div class="modal-box" style="width:min(560px,96vw)"><div class="modal-head"><h2 id="realtor-title"></h2><button class="toggle-btn" id="realtor-later">LATER</button></div><div id="realtor-body" style="font-size:15px;line-height:1.45"></div></div>';
            document.body.appendChild(modal);
            modal.querySelector('#realtor-later').onclick = () => modal.classList.remove('open');
        }
        UI.closeModals();
        modal.querySelector('#realtor-title').textContent = title;
        const body = modal.querySelector('#realtor-body');
        body.innerHTML = text;
        options.forEach(o => {
            const b = document.createElement('button');
            b.className = 'toggle-btn'; b.textContent = o.label; b.style.cssText = 'display:block;width:100%;margin:7px 0;text-align:left';
            b.onclick = () => { modal.classList.remove('open'); o.run(); };
            body.appendChild(b);
        });
        modal.classList.add('open');
    }

    // A paper to fill in. `lines` are { label, want, wide }: `want` is the right answer (a string
    // or a number, compared without minding capitals, spaces or full stops), or a test of what
    // was typed that gives the complaint, or nothing when it is right. `done` gets what was typed.
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const plain = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
    function paper(title, intro, lines, button, done) {
        ask(title, intro, []);
        const body = modal.querySelector('#realtor-body');
        const sheet = document.createElement('div');
        sheet.style.cssText = 'background:#f6f1e3;color:#1c1a15;border-radius:8px;padding:12px 14px;font-family:Georgia,serif';
        const boxes = lines.map(line => {
            const row = document.createElement('label');
            row.style.cssText = 'display:block;margin:3px 0';
            row.innerHTML = '<span style="display:block;font-size:13px;font-weight:700">' + esc(line.label) + '</span>';
            const box = document.createElement(line.wide ? 'textarea' : 'input');
            box.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:6px 8px;border:0;border-bottom:2px solid #1c1a15;background:#fffdf6;color:#1c1a15' + (line.wide ? ';height:74px;resize:none' : '');
            box.autocomplete = 'off'; box.spellcheck = false;
            const note = document.createElement('span'); note.style.cssText = 'display:block;color:#b01818;font-size:13px;min-height:6px';
            row.appendChild(box); row.appendChild(note); sheet.appendChild(row);
            return { line, box, note };
        });
        body.appendChild(sheet);
        const ok = document.createElement('button');
        ok.className = 'toggle-btn'; ok.textContent = button; ok.style.cssText = 'display:block;width:100%;margin:10px 0 2px';
        ok.onclick = () => {
            let wrong = 0;
            boxes.forEach(b => {
                const typed = b.box.value.trim(), w = b.line.want;
                const bad = !typed ? 'Type this line.' : typeof w === 'function' ? w(typed) : plain(typed) !== plain(w) ? 'That is not right. It should say: ' + w : '';   // (the owner got stuck on a line and had to ask: a wrong line now says what goes there)
                b.note.textContent = bad || ''; if (bad) wrong++;
            });
            if (wrong) { UI.toast(wrong === 1 ? 'One line is not right yet.' : wrong + ' lines are not right yet.', 2500); return; }
            modal.classList.remove('open');
            done(boxes.map(b => b.box.value.trim()));
        };
        body.appendChild(ok);
        boxes[0].box.focus();
    }
    const aName = (t) => /[a-z]/i.test(t) ? '' : 'Sign with your name.';
    // the listing agreement: who is selling what, for how much, for how long, and what you get
    function agreement(l) {
        paper('LISTING AGREEMENT', '<p>' + seller(l) + ' is selling <b>' + esc(l.address) + '</b> and you agreed to ask <b>' + l.ask + '</b> coins. You get <b>20</b> percent when it sells. Fill in the paper, then sign it.</p>', [
            { label: 'The seller (their name)', want: seller(l) },
            { label: 'The house (its address)', want: l.address },
            { label: 'Asking price, in coins', want: l.ask },
            { label: 'The agent gets this many percent', want: 20 },
            { label: 'This agreement lasts this many days (30 to 180)', want: (t) => +t >= 30 && +t <= 180 ? '' : 'A number from 30 to 180.' },
            { label: 'Signed, the listing agent (your name)', want: aName }
        ], 'SIGN THE LISTING AGREEMENT', (typed) => {
            l.days = +typed[4]; l.agent = typed[5].replace(/[<>]/g, '').slice(0, 24);
            go(l, 'tidy'); UI.toast('Signed: ' + l.agent + ' is the listing agent for ' + l.address + ' for ' + l.days + ' days. Now get it ready: tidy up the three rooms.', 6000);
        });
    }
    // the advert that goes on the list with the photos: your own words, and nothing left out
    function advert(l, upper) {
        paper('THE ADVERT', '<p>Write the advert buyers will read. The house has <b>' + (upper ? 2 : 1) + '</b> floor' + (upper ? 's' : '') + ' and a garage. ' + seller(l) + ' told you that ' + fault(l) + ': a realtor has to write down what is wrong, too.</p>', [
            { label: 'Headline', want: (t) => t.length >= 6 ? '' : 'A few words more.' },
            { label: 'Price, in coins', want: l.ask },
            { label: 'Floors', want: upper ? 2 : 1 },
            { label: 'Tell buyers about the house', wide: true, want: (t) => t.length >= 20 ? '' : 'Write a little more: at least a sentence.' },
            { label: 'What is wrong with it (be honest)', want: (t) => t.length >= 6 ? '' : 'Write what the seller told you.' }
        ], 'PUT THE ADVERT ON THE LIST', (typed) => {
            l.ad = typed[0].replace(/[<>]/g, '').slice(0, 60);
            go(l, 'sign'); UI.toast('Your advert "' + l.ad + '" is ready. Go out of the front door and put up the FOR SALE sign.', 6000);
        });
    }
    // closing: the last paper, with the real buyer and the real price
    function closing(l) {
        const who = l.buyer.charAt(0).toUpperCase() + l.buyer.slice(1), named = l.buyer !== 'the buyer';
        const lines = [
            { label: 'The seller', want: seller(l) },
            { label: 'The house (its address)', want: l.address },
            { label: 'Sold for this many coins', want: l.final },
            { label: 'The agent gets (20 percent of that), in coins', want: Math.round(l.final * SHARE) },
            { label: 'Signed, the agent (your name)', want: aName }
        ];
        if (named) lines.splice(1, 0, { label: 'The buyer', want: l.buyer });
        paper('CLOSING PAPERS', '<p>Closing day. <b>' + esc(seller(l)) + '</b> sells <b>' + esc(l.address) + '</b> to <b>' + esc(who) + '</b> for <b>' + l.final + '</b> coins. Your part is 20 percent: work it out. Fill in the paper and sign.</p>', lines, 'SIGN THE CLOSING PAPERS', () => {
            go(l, 'keys'); UI.toast('Everybody has signed. ' + who + ' has paid ' + l.final + ' coins. Hand over the keys!', 5000);
        });
    }

    // ---------- the steps that ask something ----------
    // the asking price: three houses like it sold for about what this one is worth
    function choosePrice(l) {
        const w = l.price, low = round10(w * 0.9), high = round10(w * 1.15);
        const sold = [0.95, 1.0, 1.05].map((f, i) => round10(w * (f + (chance(l.key, 10 + i) - 0.5) * 0.04)));
        const set = (ask, word) => () => { l.ask = ask; go(l, 'agree'); UI.toast('Asking price: ' + ask + ' coins. ' + word + ' Now fill in the listing agreement at the table.', 6000); };
        ask('WHAT IS THE HOUSE WORTH?', '<p>Three houses like this one sold near here for <b>' + sold.join('</b>, <b>') + '</b> coins. What price do you tell ' + seller(l) + ' to ask?</p>', [
            { label: low + ' coins: a low price, buyers will hurry', run: set(low, 'A low price brings buyers quickly.') },
            { label: round10(w) + ' coins: what the others sold for', run: set(round10(w), 'A fair price.') },
            { label: high + ' coins: a high price, buyers may stay away', run: set(high, 'A high price: buyers will offer less than you ask.') }
        ]);
    }
    // each buyer asks one thing at the end of the tour, and the honest answer is the right one
    function question(l, n) {
        const b = buyers(l)[n], done = (mood, word) => () => {
            l.mood = l.mood || [1, 1]; l.mood[n] = mood;
            UI.toast(b + ': "' + word + '"', 5000);
            if (n === 0) go(l, 'show2'); else { makeOffers(l); go(l, 'offers'); }
        };
        if (n === 0) ask(b.toUpperCase() + ' ASKS', '<p>"Is anything in the house broken?"</p>', [
            { label: 'Yes: ' + fault(l) + '. It is written in the papers.', run: done(1, 'Thank you for telling me the truth. I like the house.') },
            { label: 'No, nothing! It is perfect.', run: done(0, 'I found out that was not true. I am not buying from you.') },
            { label: 'I do not know. Do not ask me.', run: done(0.5, 'Hmm. A realtor should know that.') }
        ]);
        else ask(b.toUpperCase() + ' ASKS', '<p>"Could I pay less than the asking price?"</p>', [
            { label: 'Make an offer and I will take it to the seller. It is their choice.', run: done(1, 'That is fair. I will write an offer.') },
            { label: 'No! Pay the full price or go away.', run: done(0, 'Then I will go away.') },
            { label: 'Sure, I will just take half.', run: done(0.5, 'Is that for you to say? I will think about it.') }
        ]);
    }
    // The offers: one from each buyer you showed round who still wants it, and one through another
    // agent, the highest, from somebody who must sell their own house first.
    function makeOffers(l) {
        const b = buyers(l), w = l.price, mood = l.mood || [1, 1];
        const toward = (worth) => round10(worth * 0.6 + l.ask * 0.97 * 0.4);  // (an offer leans toward the asking price)
        l.offers = [];
        if (mood[0]) l.offers.push({ who: b[0], amount: toward(w * (0.92 + chance(l.key, 20) * 0.08) * (mood[0] < 1 ? 0.95 : 1.03)), note: 'pays cash and can close at once' });
        if (mood[1]) l.offers.push({ who: b[1], amount: toward(w * (0.94 + chance(l.key, 21) * 0.08) * (mood[1] < 1 ? 0.95 : 1.03)), note: 'needs a loan from the bank' });
        l.offers.push({ who: 'A buyer with another agent', amount: toward(w * (1.04 + chance(l.key, 22) * 0.05)), note: 'only if their own house sells first', risky: true });
    }
    function showOffers(l) {
        const take = (o) => () => {
            let got = o;
            if (o.risky && chance(l.key, 23) < 0.5) {                        // (the highest offer is not always the best one)
                got = l.offers.filter(x => x !== o).sort((a, b) => b.amount - a.amount)[0] || o;
                if (got !== o) UI.toast('Their own house did not sell, so that deal fell through. ' + got.who + ' gets the house for ' + got.amount + ' coins.', 7000);
            }
            l.buyer = got.who === 'A buyer with another agent' ? 'the buyer' : got.who; l.final = got.amount;
            if (got === o) UI.toast(seller(l) + ' takes your advice: ' + got.who + ' for ' + got.amount + ' coins. Now the inspector looks at the house.', 6000);
            go(l, 'inspect');
        };
        const safe = l.offers.filter(o => !o.risky).sort((a, b) => b.amount - a.amount)[0];
        const options = l.offers.map(o => ({ label: 'TAKE ' + o.who.toUpperCase() + ': ' + o.amount + ' coins (' + o.note + ')', run: take(o) }));
        if (safe && !l.countered) options.push({ label: 'ASK ' + safe.who.toUpperCase() + ' FOR MORE', run: () => {
            // a counter-offer on paper: you type the price. A little more they pay, a lot more they will not
            const top = safe.amount * (1.03 + chance(l.key, 24) * 0.06);
            paper('COUNTER-OFFER', '<p>' + esc(safe.who) + ' offered <b>' + safe.amount + '</b> coins. Write back with the price ' + esc(seller(l)) + ' will take. Ask a little more and they may say yes; ask far too much and they will not.</p>', [
                { label: 'To (the buyer)', want: safe.who },
                { label: 'The seller will take this many coins', want: (t) => +t > safe.amount ? '' : 'A number bigger than their offer.' }
            ], 'SEND THE COUNTER-OFFER', (typed) => {
                l.countered = true;
                if (+typed[1] <= top) { safe.amount = Math.round(+typed[1]); UI.toast(safe.who + ': "All right. ' + safe.amount + ' coins."', 4000); }
                else UI.toast(safe.who + ': "' + typed[1] + '? No. ' + safe.amount + ' is my last word."', 4500);
                Job.keep(); showOffers(l);
            });
        } });
        ask('THE OFFERS', '<p>You asked <b>' + l.ask + '</b> coins. ' + seller(l) + ' wants to know which offer you would take.</p>', options);
    }
    function inspection(l) {
        ask('THE INSPECTION', '<p>The inspector: "A good house. One thing: ' + fault(l) + '." ' + l.buyer.charAt(0).toUpperCase() + l.buyer.slice(1) + ' wants something done about it.</p>', [
            { label: 'HAVE IT FIXED: the seller pays a workman, the price stays', run: () => { go(l, 'close'); UI.toast('A workman fixed it. Closing day! Sign the papers at the table.', 5000); } },
            { label: 'GIVE THE BUYER 2% OFF THE PRICE', run: () => { l.final = round10(l.final * 0.98); go(l, 'close'); UI.toast('The price is now ' + l.final + ' coins. Closing day! Sign the papers at the table.', 5000); } }
        ]);
    }

    // ---------- the house, inside ----------
    // places.js has built the rooms and furniture; this adds the people, the things lying
    // about, and what E does at each spot.
    R.decorate = function (room, l, upper, K) {
        const b = buyers(l);
        const spots = [{ name: 'LIVING ROOM', x: -2.6, z: 1.0 }, { name: 'KITCHEN', x: 1.6, z: -1.8 },
            upper ? { name: 'STAIRS UP TO THE BEDROOMS', x: 2.5, z: 2.0 } : { name: 'BEDROOM', x: 2.2, z: 0.9 }];
        l.did = l.did || [0, 0, 0];
        const acts = [];                                                     // (every action of ours, with the test for when it is there)
        const add = (x, z, reach, when, label, run) => { const a = { x, z, reach, r: reach, when, run }; Object.defineProperty(a, 'label', { get: label }); acts.push(a); room.actions.push(a); };
        const st = () => l.stage || 'new';
        const flash = () => { const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:55;opacity:0.9;pointer-events:none'; document.body.appendChild(f); setTimeout(() => f.remove(), 140); };
        const showing = () => st() === 'show1' ? 0 : st() === 'show2' ? 1 : -1;

        spots.forEach((s, i) => add(s.x, s.z, 0.9,
            () => !l.did[i] && (st() === 'tidy' || st() === 'photo' || showing() >= 0),
            () => st() === 'tidy' ? 'TIDY UP THE ' + s.name : st() === 'photo' ? 'TAKE A PHOTO OF THE ' + s.name : 'SHOW ' + b[showing()].toUpperCase() + ' THE ' + s.name,
            () => {
                const stage = st(), n = showing();
                l.did[i] = 1;
                const all = l.did.every(d => d);
                if (stage === 'tidy') { if (all) { go(l, 'photo'); UI.toast('The house looks lovely. Now take a photo of each room.', 4500); } else UI.toast('Tidy! ' + l.did.filter(d => !d).length + ' to go.', 2000); }
                else if (stage === 'photo') { flash(); if (all) { go(l, 'write'); UI.toast('Three good photos. Now write the advert for the house, at the table.', 5000); } else UI.toast('Click! ' + l.did.filter(d => !d).length + ' to go.', 2000); }
                else if (all) question(l, n);
                else UI.toast(b[n] + ': "' + [l.ad ? 'I read your advert, "' + l.ad + '". I like this.' : 'Oh, I like this.', 'So much light!', 'Nice. What is next?'][i] + '"', 3000);
                Job.keep();
            }));
        add(-0.9, -1.2, 1.0, () => st() === 'new', () => 'TALK TO ' + seller(l).toUpperCase(),
            () => { go(l, 'price'); UI.toast(seller(l) + ': "We are moving nearer my work, and we want to sell this house. What do you think it is worth?" Check what houses nearby sold for, at the table.', 7000); });
        add(0.0, -0.4, 1.0, () => ['price', 'agree', 'write', 'offers', 'close'].indexOf(st()) >= 0,
            () => st() === 'price' ? 'CHECK WHAT HOUSES NEARBY SOLD FOR' : st() === 'agree' ? 'FILL IN THE LISTING AGREEMENT' : st() === 'write' ? 'WRITE THE ADVERT' : st() === 'offers' ? 'LOOK AT THE OFFERS' : 'FILL IN THE CLOSING PAPERS',
            () => {
                if (st() === 'price') choosePrice(l);
                else if (st() === 'agree') agreement(l);
                else if (st() === 'write') advert(l, upper);
                else if (st() === 'offers') showOffers(l);
                else closing(l);
            });
        add(2.2, -1.3, 1.0, () => st() === 'inspect', () => 'HEAR WHAT THE INSPECTOR FOUND', () => inspection(l));
        add(-0.9, 0.3, 1.0, () => st() === 'keys', () => 'HAND OVER THE KEYS', () => {
            const fee = Job.listingSold(l, l.final);
            l.stage = 'sold'; sold[l.key] = l;
            UI.toast('SOLD! ' + l.address + ' sold for ' + l.final + ' coins. You get ' + fee + ' coins. The JOB button has your other listings.', 7000);
        });

        Object.defineProperty(room, 'hint', { get: () => R.todo(l) + (st() === 'sold' ? ' E at the door to leave.' : ''), set: () => {} });
        // the papers on the table
        room.box(0.5, 0.02, 0.35, 0xf4f1ea, 0.9, 0.8, -0.4);

        let people = null, mess = [];
        room.tick = (dt) => {
            acts.forEach(a => { a.reach = a.when() ? a.r : 0; });
            if (!people) return;
            const s = st(), n = at(l), me = room.group.worldToLocal(Walk.pos.clone());
            mess.forEach((m, i) => { m.visible = n < is('tidy') || (s === 'tidy' && !l.did[i]); });
            people.seller.visible = n <= is('write') || (n >= is('offers') && n <= is('keys'));
            people.inspector.visible = s === 'inspect';
            // the two buyers come to the open house; the one being shown round follows you
            people.buyers.forEach((m, i) => {
                m.visible = (n >= is('show1') && n <= is('offers')) || (n >= is('close') && n <= is('keys') && b[i] === l.buyer);
                if (!m.visible) return;
                const home = n >= is('close') ? { x: -0.9, z: -0.4 } : m.userData.home;   // (at closing: by the table, clear of the front door's LEAVE)
                const follow = showing() === i, to = follow ? me : home, dx = to.x - m.position.x, dz = to.z - m.position.z, d = Math.hypot(dx, dz);
                const moving = d > (follow ? 1.4 : 0.1);
                if (moving) { const step = Math.min(d, 1.3 * dt); m.position.x += dx / d * step; m.position.z += dz / d * step; m.rotation.y = Math.atan2(dx, dz); }
                else if (follow) m.rotation.y = Math.atan2(me.x - m.position.x, me.z - m.position.z);
                Peds.animate(m, dt, moving);
            });
        };
        K.finishRoom(room, () => {
            const g = room.group;
            people = {
                seller: K.stander(room, -0.9, -1.7, 0, { woman: /Mrs|Ms/.test(seller(l)), shirt: 0x3f6a8a, pants: 0x2a2a33 }),
                inspector: K.stander(room, 2.7, -1.75, -0.9, { shirt: 0xe0a020, pants: 0x30343a }),
                buyers: b.map((name, i) => { const m = K.stander(room, i ? 1.0 : -0.7, 1.9, Math.PI, { woman: /Lucy|Dana|Mrs|Ms/.test(name) }); m.userData.home = { x: m.position.x, z: m.position.z }; return m; })
            };
            // things lying about, until you tidy up (their own meshes, so they can go)
            const colours = [0xb9793f, 0x3f7ab9, 0xc9c24a];
            spots.forEach((s, i) => {
                const heap = new THREE.Group();
                for (let k = 0; k < 3; k++) {
                    const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.3), new THREE.MeshBasicMaterial({ color: colours[(i + k) % 3] }));
                    m.position.set(s.x + (k - 1) * 0.42, 0.24 + (k === 1 ? 0.02 : 0), s.z - 0.7 + (k % 2) * 0.2); m.rotation.y = k * 0.7; heap.add(m);
                }
                g.add(heap); mess.push(heap);
            });
            room.tick(0);
        });
        return room;
    };

    // ---------- at the front door ----------
    function cityOf(l) { return World.cities.find(c => c.id === l.city); }
    function planOf(l) { const p = l.key.split(':'); return City.housePlan(cityOf(l), +p[1], +p[2], +p[3], +p[4]); }
    function enter(l) {
        const city = cityOf(l), plan = planOf(l);
        if (l.stage === 'listed') go(l, 'show1');
        const place = { kind: 'listing', name: 'HOUSE FOR SALE', p: plan.p.clone(), centre: plan.centre.clone(), yaw: city.heading + plan.facing * Math.PI / 2, floors: plan.floors };
        const room = Places.house(place, { sell: l, h: l });
        Places.go(place, room);
        UI.toast(l.address + ': ' + room.hint, 6000);
    }
    R.prompt = function (l) {
        const s = l.stage || 'new';
        if (s === 'sign') return { label: 'PUT UP THE FOR SALE SIGN', run: () => { go(l, 'listed'); UI.toast('The sign is up, and the house is on the list every agent and buyer looks at (the MLS), with your photos. Now hold an open house: E at the door.', 7000); } };
        return { label: s === 'new' ? 'MEET THE SELLER' : s === 'listed' ? 'HOLD AN OPEN HOUSE' : 'GO INTO THE HOUSE YOU ARE SELLING', run: () => enter(l) };
    };

    // ---------- the sign on the house ----------
    const sold = {}, boards = {};
    function board(l, text, colour) {
        const city = cityOf(l), plan = planOf(l), yaw = city.heading + plan.facing * Math.PI / 2;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.75), Signs.nameFace(text, colour));
        const on = city.toWorld(plan.lx + plan.facing * (plan.d / 2 + 0.16), plan.lz);
        m.position.set(on.x, plan.ground + 3.05, on.z); m.rotation.y = yaw;
        game.scene.add(m);
        return { mesh: m, text };
    }
    let clock = 0;
    R.update = function (dt) {
        if ((clock += dt) < 0.5) return; clock = 0;
        const want = {};
        Job.listings().forEach(l => { if (at(l) >= is('listed')) want[l.key] = { l, text: 'FOR SALE' }; });
        Object.keys(sold).forEach(k => { want[k] = { l: sold[k], text: 'SOLD' }; });
        Object.keys(boards).forEach(k => {
            const w = want[k];
            if (w && cityOf(w.l).loaded && boards[k].text === w.text) return;
            game.scene.remove(boards[k].mesh); boards[k].mesh.geometry.dispose(); delete boards[k];
        });
        Object.keys(want).forEach(k => { const w = want[k]; if (!boards[k] && cityOf(w.l) && cityOf(w.l).loaded) boards[k] = board(w.l, w.text, w.text === 'SOLD' ? '#1f5a2a' : '#7a1f1f'); });
    };
    return R;
})();
