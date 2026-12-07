// tokyo-driver1 v2 — the MUSIC button (the owner asked for it, Dec 2026, with the song he picked).
// The game still makes no sound of its own. MUSIC opens a small box at the side with the song
// in it and plays it; MUSIC again, or the X on the box, stops it.
//
// The song is not ours and is not in the game's files: it plays from YouTube, in YouTube's own
// little player, which has to stay in view. Nothing is loaded from YouTube until the button is
// pressed.
window.Music = (function () {
    const M = {};
    // the song: a YouTube video id, and what the box says it is
    const SONG = { id: '5UgEa5upFV0', title: 'CHRISTMAS AFRO HOUSE Mix (Adam Port, Avicii, Mariah Carey, Ariana Grande)', by: 'AfroSpirit' };
    M.on = false;
    let box = null, frame = null;

    function build() {
        box = document.getElementById('music-box');
        box.innerHTML = '';
        const head = document.createElement('div'); head.className = 'music-head';
        const name = document.createElement('span'); name.textContent = '♪ ' + SONG.title + ' · ' + SONG.by; name.title = SONG.title;
        const shut = document.createElement('button'); shut.textContent = '✕'; shut.title = 'Stop the music'; shut.onclick = () => M.stop();
        head.appendChild(name); head.appendChild(shut);
        box.appendChild(head);
    }
    M.play = function () {
        if (!box) build();
        if (frame) frame.remove();
        frame = document.createElement('iframe');
        frame.allow = 'autoplay; encrypted-media';
        frame.referrerPolicy = 'strict-origin-when-cross-origin';        // (YouTube refuses a player that does not say which page it is on)
        frame.title = SONG.title;
        // (loop + playlist of the one song: it starts again when it ends)
        frame.src = 'https://www.youtube-nocookie.com/embed/' + SONG.id + '?autoplay=1&playsinline=1&rel=0&loop=1&playlist=' + SONG.id;
        box.appendChild(frame);
        box.style.display = 'block';
        M.on = true; label();
        UI.toast('Music on. If it does not start by itself, press play on the little player.', 4000);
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
