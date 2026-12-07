// tokyo-driver1 v2 — the MUSIC button (the owner asked for it, Dec 2026, with the songs he picked).
// The game still makes no sound of its own. MUSIC opens a small box at the side with the songs
// in it and plays the one you had last; a click on another song in the list plays that one.
// MUSIC again, or the X on the box, stops it.
//
// The songs are not ours and are not in the game's files: they play from YouTube, in YouTube's
// own little player, which has to stay in view. Nothing is loaded from YouTube until the
// button is pressed.
window.Music = (function () {
    const M = {};
    // the songs: a YouTube video id each, and what the box calls it. A new song is a new line here.
    const SONGS = [
        { id: '5UgEa5upFV0', title: 'CHRISTMAS AFRO HOUSE Mix (Adam Port, Avicii, Mariah Carey, Ariana Grande)', by: 'AfroSpirit' },
        { id: 'Akazpz4PjP0', title: 'Autumn Afro House Sunset Mix 2025', by: 'DanMarqu3s' },
        { id: 'rO5UDrIoTTs', title: 'You & Me (Rivo Remix)', by: 'Disclosure' },
        { id: 'N08BovHT3J8', title: 'Afro House Spring Mix 2025 (Mixed By Irwine)', by: 'Irwine Deep Music' },
        { id: 'vpgvPqV_3sQ', title: '4K Bora Bora SUMMER AFRO HOUSE Mix (Adam Port, Avicii, The Weeknd, Coldplay, Diplo)', by: 'Afro Mage' },
        { id: 'xyX8T1-voaU', title: 'Loop', by: 'Lynnic, ItsArius & Dinia' },
        { id: 'qSAaAaC_Jl4', title: 'Akhiyaan Gulaab', by: 'Mitraz' },
        { id: 'LfA1jvUZ3WM', title: 'Bollywood Sunset Set at Alleppey Backwaters (Kerala)', by: 'DJ NYK' }
    ];
    const KEPT = 'td_music';                                              // the song you had last, on this device
    M.on = false;
    let box = null, frame = null, name = null, list = null, now = 0;

    function build() {
        box = document.getElementById('music-box');
        box.innerHTML = '';
        const head = document.createElement('div'); head.className = 'music-head';
        name = document.createElement('span');
        const shut = document.createElement('button'); shut.textContent = '✕'; shut.title = 'Stop the music'; shut.onclick = () => M.stop();
        head.appendChild(name); head.appendChild(shut);
        box.appendChild(head);
        list = document.createElement('div'); list.className = 'music-list';
        SONGS.forEach((song, i) => {
            const b = document.createElement('button');
            b.textContent = song.title + ' · ' + song.by; b.title = song.title;
            b.onclick = () => { M.play(i); b.blur(); };
            list.appendChild(b);
        });
        box.appendChild(list);
        try { const kept = SONGS.findIndex(s => s.id === localStorage.getItem(KEPT)); if (kept >= 0) now = kept; } catch (e) { /* (no storage: the first song) */ }
    }
    // play song number i (the one you had last when no number is given)
    M.play = function (i) {
        if (!box) build();
        if (i >= 0 && i < SONGS.length) now = i;
        const song = SONGS[now];
        try { localStorage.setItem(KEPT, song.id); } catch (e) { /* (it is only a convenience) */ }
        if (frame) frame.remove();
        frame = document.createElement('iframe');
        frame.allow = 'autoplay; encrypted-media';
        frame.referrerPolicy = 'strict-origin-when-cross-origin';        // (YouTube refuses a player that does not say which page it is on)
        frame.title = song.title;
        // (loop + playlist of the one song: it starts again when it ends)
        frame.src = 'https://www.youtube-nocookie.com/embed/' + song.id + '?autoplay=1&playsinline=1&rel=0&loop=1&playlist=' + song.id;
        box.insertBefore(frame, list);
        name.textContent = '♪ ' + song.title + ' · ' + song.by; name.title = song.title;
        [...list.children].forEach((b, n) => b.classList.toggle('playing', n === now));
        box.style.display = 'block';
        list.scrollTop = Math.max(0, list.children[now].offsetTop - list.offsetTop - 4);   // (the list scrolls: bring the song that is playing into view)
        M.on = true; label();
        UI.toast('Music: ' + song.title + '. If it does not start by itself, press play on the little player.', 4000);
    };
    M.stop = function () {
        if (frame) { frame.remove(); frame = null; }                      // (taking the player away is what stops the song)
        if (box) box.style.display = 'none';
        M.on = false; label();
    };
    M.toggle = function () { if (M.on) M.stop(); else M.play(); };
    function label() { const b = document.getElementById('music-btn'); if (b) b.textContent = M.on ? 'STOP MUSIC' : 'MUSIC'; }

    // A click on the player hands the keyboard to YouTube's page, and the driving keys go dead
    // until you click the game again. So when the player has taken the keyboard, the game takes
    // it back a moment later (the click itself has already done its work in the player).
    window.addEventListener('blur', () => {
        if (!frame || document.activeElement !== frame) return;
        setTimeout(() => { if (frame && document.activeElement === frame) { frame.blur(); window.focus(); } }, 400);
    });

    return M;
})();
