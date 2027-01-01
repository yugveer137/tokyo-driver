// tokyo-driver1 v2 — snow in the Sierra, on I-80: a little at Colfax, a lot at Truckee.
// Nothing here is switched on by hand. It follows the sum that decides real snow:
//   how high you are (the real heights of the towns on I-80)
//   -> how cold it is (the air gets 6.5 degrees C colder with every kilometre up)
//   -> how much of what falls is snow (none at 3 C, all that lies at -3 C, a mix between).
// That share whitens the ground (a few lines of shader added to the materials handed to
// Snow.on) and decides how thickly the flakes fall.
window.Snow = (function () {
    const S = { here: 0, amount: 0 };                    // the share of snow where you are, and how hard it is falling (0..1)

    // ---------- the sum ----------
    const SEA_LEVEL_C = 6, COLDER_PER_KM = 6.5, ALL_RAIN_C = 3, ALL_SNOW_C = -3;     // (a winter day)
    // where the towns stand in the game (z) and how high they really are, in metres
    const HEIGHTS = [[-7100, 9], [-11200, 50], [-13600, 374], [-16000, 739], [-19200, 1773]];   // Sacramento, Roseville, Auburn, Colfax, Truckee
    const ROAD_X = -15980;                               // I-80 runs north along this line; the snow is for the land round it
    const clamp = (v) => Math.max(0, Math.min(1, v));
    S.metresUp = function (z) {
        for (let i = 1; i < HEIGHTS.length; i++) {
            const a = HEIGHTS[i - 1], b = HEIGHTS[i];
            if (z > b[0]) return a[1] + (b[1] - a[1]) * clamp((a[0] - z) / (a[0] - b[0]));
        }
        return HEIGHTS[HEIGHTS.length - 1][1];
    };
    S.celsius = (z) => SEA_LEVEL_C - COLDER_PER_KM * S.metresUp(z) / 1000;
    S.share = (x, z) => clamp((ALL_RAIN_C - S.celsius(z)) / (ALL_RAIN_C - ALL_SNOW_C)) * clamp((7000 - Math.abs(x - ROAD_X)) / 1000);

    // ---------- the white ground ----------
    // The same sum in the shader, for every point of a surface, so the snow starts where it
    // should and thickens up the road without a seam. It lies on whatever faces up: a roof and
    // not its wall. Thin snow lies in patches (the noise); on a road the cars have worn the
    // wheel tracks nearly clear and it stays between them, on the shoulders and the median.
    const f = (n) => n.toFixed(4);
    const A = HEIGHTS[2], C = HEIGHTS[3], T = HEIGHTS[4];
    const FUNCTIONS = `
#ifdef SNOW
float snowDot(vec2 p) { p = mod(p, 289.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float snowNoise(vec2 p) {
    vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k);
    return mix(mix(snowDot(i), snowDot(i + vec2(1.0, 0.0)), k.x), mix(snowDot(i + vec2(0.0, 1.0)), snowDot(i + vec2(1.0, 1.0)), k.x), k.y);
}
float snowShare(vec3 p) {
    float up = p.z > ${f(C[0])} ? mix(${f(A[1])}, ${f(C[1])}, (${f(A[0])} - p.z) / ${f(A[0] - C[0])})
                                : mix(${f(C[1])}, ${f(T[1])}, min(1.0, (${f(C[0])} - p.z) / ${f(C[0] - T[0])}));
    float celsius = ${f(SEA_LEVEL_C)} - ${f(COLDER_PER_KM / 1000)} * up;
    return clamp((${f(ALL_RAIN_C)} - celsius) / ${f(ALL_RAIN_C - ALL_SNOW_C)}, 0.0, 1.0) * clamp((7000.0 - abs(p.x - (${f(ROAD_X)}))) / 1000.0, 0.0, 1.0);
}
#endif
`;
    const LIE = `#include <normal_fragment_maps>
#ifdef SNOW
{
    vec3 snowAt = cameraPosition - vViewPosition * mat3(viewMatrix);        // (this point in the world)
    float share = snowShare(snowAt);
    if (share > 0.0) {
        float n = 0.6 * snowNoise(snowAt.xz * 0.16) + 0.4 * snowNoise(snowAt.xz * 0.9);
        float up = smoothstep(0.35, 0.75, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        #ifdef SNOW_ROAD
            float across = (SNOW_TWO_WAY > 0.5 ? min(vUv.x, 1.0 - vUv.x) : vUv.x) * SNOW_WIDTH - SNOW_SHOULDER;
            float lane = fract(across / SNOW_LANE);
            float track = min(abs(lane - 0.22), abs(lane - 0.78)) * SNOW_LANE;
            float worn = across > 0.0 && across < SNOW_LANE * SNOW_LANES ? 1.0 - smoothstep(0.25, 0.75, track) : 0.0;
            share *= 1.0 - 0.72 * worn;
            share *= 0.85;
        #endif
        float lies = up * smoothstep(n - 0.18, n + 0.18, share * 1.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.78, 0.84) * (0.86 + 0.16 * snowNoise(snowAt.xz * 0.035) + 0.06 * n), lies * 0.95);
        roughnessFactor = mix(roughnessFactor, 0.95, lies);
        metalnessFactor *= 1.0 - lies;
    }
}
#endif`;
    ['standard', 'physical'].forEach(k => {
        const lib = THREE.ShaderLib[k];
        lib.fragmentShader = lib.fragmentShader.replace('void main() {', FUNCTIONS + 'void main() {').replace('#include <normal_fragment_maps>', LIE);
    });
    // A material that snow can lie on. `road`: { width, shoulder, lane, lanes, twoWay } in metres, for the wheel tracks.
    S.on = function (mat, road) {
        mat.defines = Object.assign({}, mat.defines, { SNOW: '' });
        if (road) Object.assign(mat.defines, { SNOW_ROAD: '', SNOW_WIDTH: f(road.width), SNOW_SHOULDER: f(road.shoulder), SNOW_LANE: f(road.lane), SNOW_LANES: f(road.lanes), SNOW_TWO_WAY: road.twoWay ? '1.0' : '0.0' });
        return mat;
    };

    // ---------- the falling flakes ----------
    // Real flakes come down at 0.5 to 1.5 m a second whatever their size, swaying, and the wind
    // carries them along. They hang in the world, not round the camera: each has its place in a
    // box that repeats for ever, so driving fast they rush at you. (Real snow has some 170
    // flakes in every cubic metre; here there are fewer and bigger ones.)
    const COUNT = 16000, BOX = [44, 26, 44];
    let flakes = null, clock = 0, drift = 0, was = 0;
    function makeFlakes(scene) {
        const spot = new Float32Array(COUNT * 3), own = new Float32Array(COUNT * 2);
        for (let i = 0; i < COUNT; i++) {
            for (let k = 0; k < 3; k++) spot[i * 3 + k] = Math.random() * BOX[k];
            own[i * 2] = 0.5 + Math.random();                                    // metres a second, down
            own[i * 2 + 1] = Math.random();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(spot, 3));
        g.setAttribute('own', new THREE.BufferAttribute(own, 2));
        flakes = new THREE.Points(g, new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: { uTime: { value: 0 }, uDrift: { value: 0 }, uNear: { value: 1 }, uTall: { value: 700 }, uColor: { value: new THREE.Color() }, uEye: { value: new THREE.Vector3() } },
            vertexShader: `
                attribute vec2 own; uniform float uTime, uDrift, uNear, uTall; uniform vec3 uEye; varying float vShow;
                void main() {
                    vec3 box = vec3(${BOX.map(f).join(', ')});
                    float turn = own.y * 6.2832;
                    vec3 p = position + vec3(uDrift + 0.35 * sin(uTime * 1.3 + turn), -own.x * uTime, 0.35 * cos(uTime * 1.1 + turn * 2.0));
                    vec3 from = mod(p - uEye, box) - box * 0.5;                // where it hangs, from the eye
                    vec4 view = viewMatrix * vec4(uEye + from, 1.0);
                    float away = length(from);
                    vShow = smoothstep(uNear, uNear + 1.0, length(from.xz)) * (1.0 - smoothstep(15.0, 22.0, away));
                    gl_PointSize = clamp((0.05 + 0.06 * own.y) * projectionMatrix[1][1] * uTall / max(0.1, -view.z), 1.5, 22.0);
                    gl_Position = projectionMatrix * view;
                }`,
            fragmentShader: `
                uniform vec3 uColor; varying float vShow;
                void main() {
                    float soft = 1.0 - smoothstep(0.45, 1.0, length(gl_PointCoord - 0.5) * 2.0);
                    if (soft * vShow < 0.02) discard;
                    gl_FragColor = vec4(uColor, soft * vShow * 0.9);
                }`
        }));
        flakes.frustumCulled = false;
        scene.add(flakes);
    }

    // What the weather says when you drive up into it, with the sum behind it
    const feet = (m) => (Math.round(m * 3.2808 / 10) * 10).toLocaleString('en-US');
    function say(z) {
        const where = feet(S.metresUp(z)) + ' feet up, ' + Math.round(S.celsius(z) * 1.8 + 32) + '°F';
        const now = S.here > 0.6 ? 2 : S.here > 0.12 ? 1 : 0;
        if (now === was || (was === 2 && S.here > 0.5) || (was === 1 && now === 0 && S.here > 0.06)) return;
        UI.toast(now === 2 ? 'It is snowing! ' + where : now === 1 && was === 0 ? 'A few snowflakes: ' + where : now === 1 ? 'The snow is getting lighter' : 'You are below the snow');
        was = now;
    }

    S.update = function (dt) {
        const eye = game.camera.position;
        S.here = S.share(eye.x, eye.z);
        const storm = window.Features && Features.storming() ? 1 : 0;
        // it comes and goes over some minutes, by the room's clock, and pours down in a storm
        const clockNow = (window.Multiplayer && Multiplayer.now ? Multiplayer.now() : Date.now()) / 1000;
        const want = S.here * Math.max(storm, 0.65 + 0.3 * Math.sin(clockNow / 70));
        S.amount += Math.max(-dt / 5, Math.min(dt / 5, want - S.amount));
        if (want < 0.01 && S.amount < 0.01) S.amount = 0;
        Sky.snow = Math.min(1, S.amount * 1.5);
        if (Game.started && !(window.Walk && Walk.room)) say(eye.z);
        if (S.amount <= 0) { if (flakes) flakes.visible = false; return; }
        if (!flakes) makeFlakes(game.scene);
        clock += dt; drift += dt * (0.8 + 5 * storm);                            // (the wind, stronger in a storm)
        const indoors = window.Walk && Walk.active && Walk.room;
        const inCar = Car.view === 'cockpit' && !(window.Walk && Walk.active) && !(window.Train && Train.riding);
        flakes.visible = !indoors;
        flakes.geometry.setDrawRange(0, Math.round(COUNT * S.amount));
        const u = flakes.material.uniforms;
        u.uTime.value = clock; u.uDrift.value = drift; u.uNear.value = inCar ? 3.0 : 0.4;   // (none in the cabin)
        u.uColor.value.setScalar(0.62 + 0.3 * Sky.daylight);
    };
    // (the flakes need the camera as it is for this very picture, so this comes just before it is drawn)
    S.beforeDraw = function (renderer, camera) {
        if (!flakes || !flakes.visible) return;
        flakes.material.uniforms.uEye.value.copy(camera.position);
        flakes.material.uniforms.uTall.value = renderer.domElement.height / 2;
    };
    return S;
})();
