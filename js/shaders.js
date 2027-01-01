// Bay Area Driver 1 — the shaders: a soft glow round everything bright, and richer colours.
// The owner asked for "some shaders for the cars and everything" (Dec 2026), meaning the fancy
// look that shaders give other games. The game's picture is drawn as before, only into a picture
// of our own instead of straight onto the screen. Then:
//   1. the glow: three.js's UnrealBloomPass takes the brightest parts of that picture (the
//      headlights, the street lamps, the sun, lit windows, the white of a cloud), blurs them wide
//      and lays them back on top, so every light has a soft halo;
//   2. the finish: one small shader of our own puts the picture on the screen with a little more
//      colour and contrast and the corners a touch darker.
// By day the glow is faint (only what is nearly white glows, or the whole sky would); at night
// it is strong and reaches down to dimmer lights. Shaders.render() draws a frame, and draws it
// the plain old way when the shaders are off (Settings), when the browser has no WebGL 2, when
// the three.js files for the glow did not load, or when the game has turned the shadows off
// because it is running slowly (main.js setQuality).
window.Shaders = (function () {
    const S = { on: true, low: false, ready: false };
    S.tune = { day: 0.24, dayFrom: 0.9, night: 0.6, nightFrom: 0.84, wide: 0.55 };      // the glow's strength and where it starts
    const KEY = 'td_shaders';                 // 'off' on a device where the player switched them off
    let renderer, scene, camera;
    let picture = null;                       // what the game is drawn into
    let bloom = null, finish = null, quad = null;
    const size = new THREE.Vector2();

    // the finishing shader: more colour, a little more contrast, darker corners
    const FINISH = {
        uniforms: { tPicture: { value: null }, uRich: { value: 1.14 }, uContrast: { value: 1.05 }, uCorners: { value: 0.3 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
            'uniform sampler2D tPicture; uniform float uRich; uniform float uContrast; uniform float uCorners;',
            'varying vec2 vUv;',
            'void main() {',
            '    vec3 c = texture2D(tPicture, vUv).rgb;',
            '    float grey = dot(c, vec3(0.299, 0.587, 0.114));',
            '    c = mix(vec3(grey), c, uRich);',                    // further from grey: richer colours
            '    c = (c - 0.5) * uContrast + 0.5;',
            '    vec2 d = vUv - 0.5;',
            '    c *= 1.0 - uCorners * dot(d, d);',                  // (dot(d, d) is 0.5 in a corner)
            '    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);',
            '}'
        ].join('\n')
    };

    S.init = function (r, sc, cam) {
        renderer = r; scene = sc; camera = cam;
        try { S.on = localStorage.getItem(KEY) !== 'off'; } catch (e) { S.on = true; }
        // WebGL 2 for a smooth-edged picture of our own (without it every edge would be jagged),
        // and the three.js glow files, which come from the same place as three.js itself
        if (!renderer.capabilities.isWebGL2 || !THREE.UnrealBloomPass || !THREE.FullScreenQuad) return;
        try {
            renderer.getDrawingBufferSize(size);
            picture = new THREE.WebGLMultisampleRenderTarget(size.x, size.y, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
            // (kept as the screen keeps it, already tone-mapped and in sRGB: the game's materials
            // then use the very same shader programs as when drawing to the screen, and the dark
            // of the night does not come out in bands)
            picture.texture.encoding = THREE.sRGBEncoding;
            // a finer depth for it (24 bits; three.js gives such a picture 16 unless told, and from
            // 60 m away paint lying on a wall or a plane's side then showed through in speckles)
            picture.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
            bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.5, 0.9);
            finish = new THREE.ShaderMaterial({ uniforms: FINISH.uniforms, vertexShader: FINISH.vertexShader, fragmentShader: FINISH.fragmentShader, depthTest: false, depthWrite: false });
            quad = new THREE.FullScreenQuad(finish);
            S.ready = true;
        } catch (e) { console.warn('shaders not available', e); S.ready = false; }
    };

    S.set = function (on) {
        S.on = !!on;
        try { localStorage.setItem(KEY, S.on ? 'on' : 'off'); } catch (e) { /* (private window: just for now then) */ }
    };

    // are the shaders drawing right now?
    S.active = () => S.ready && S.on && !S.low;

    S.render = function () {
        Snow.beforeDraw(renderer, camera);
        if (!S.active()) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
        // our picture is as big as the screen's own (the game changes its resolution as it runs)
        renderer.getDrawingBufferSize(size);
        if (picture.width !== size.x || picture.height !== size.y) { picture.depthTexture.image.width = size.x; picture.depthTexture.image.height = size.y; picture.setSize(size.x, size.y); bloom.setSize(size.x / 2, size.y / 2); }
        // how much glow: a little by day, more at night. `from` is how bright a thing must be to
        // glow at all (1 is pure white): at 0.6 the wet road under a lamp glowed into a white
        // blotch, so even at night only the lights themselves and what they light brightly do.
        const night = window.Sky ? Sky.night || 0 : 0, T = S.tune;
        bloom.threshold = T.dayFrom + (T.nightFrom - T.dayFrom) * night;
        bloom.strength = T.day + (T.night - T.day) * night;
        bloom.radius = T.wide;

        renderer.setRenderTarget(picture);
        renderer.render(scene, camera);
        bloom.render(renderer, null, picture, 0, false);        // (lays the glow over `picture`)
        finish.uniforms.tPicture.value = picture.texture;
        renderer.setRenderTarget(null);
        quad.render(renderer);
    };

    return S;
})();
