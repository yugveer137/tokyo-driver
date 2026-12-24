// The people on the sidewalks and the train platforms (the owner asked, Dec 2026: he picked people
// for the Unreal game and wanted them in this game in place of the old ones). Six low-poly people
// by Quaternius (CC0, see assets/LICENSES.txt), assets/people/person1..6.glb, each with a skeleton
// and its own walk and standing moves. peds.js asks Folk.person(n) for one and Folk.animate() to
// move it; until the files have arrived (or if they never do) it keeps its own built people.
(function () {
    const F = { ready: false, kinds: [] };
    const FILES = [                      // the file and how tall that person is, in metres
        ['person1', 1.63], ['person2', 1.76], ['person3', 1.66],
        ['person4', 1.78], ['person5', 1.62], ['person6', 1.80],
    ];
    const can = !!window.THREE && !!THREE.GLTFLoader && !!THREE.SkeletonUtils;

    // Every file has its own units (one is 4.7 "metres" tall, another 2), so a person is measured
    // as the skeleton stands them up, not by the raw shapes, which lie on their side in some files.
    function measure(root) {
        const v = new THREE.Vector3(); let lo = Infinity, hi = -Infinity;
        root.updateMatrixWorld(true);
        root.traverse(m => {
            if (!m.isMesh) return;
            const pos = m.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 400));
            if (m.isSkinnedMesh) m.skeleton.update();
            for (let i = 0; i < pos.count; i += step) {
                if (m.isSkinnedMesh) m.boneTransform(i, v); else v.fromBufferAttribute(pos, i);
                v.applyMatrix4(m.matrixWorld);
                lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
            }
        });
        return { lo, hi };
    }
    const clipNamed = (clips, word) => clips.find(c => new RegExp(word + '$', 'i').test(c.name));

    function load() {
        if (!can) return;
        const loader = new THREE.GLTFLoader(); let left = FILES.length;
        const done = () => { if (--left === 0) F.ready = F.kinds.filter(Boolean).length > 0; };
        FILES.forEach((f, n) => {
            loader.load('assets/people/' + f[0] + '.glb', gltf => {
                const walk = clipNamed(gltf.animations, 'walk'), idle = clipNamed(gltf.animations, 'idle');
                const run = clipNamed(gltf.animations, 'run') || walk;
                const size = measure(gltf.scene);
                if (walk && idle && size.hi > size.lo) {
                    gltf.scene.traverse(m => {
                        if (!m.isMesh) return;
                        m.castShadow = true;
                        m.frustumCulled = false;      // a skinned shape's own bounds are where it lay in the file
                    });
                    F.kinds[n] = { scene: gltf.scene, walk, idle, run, woman: n % 2 === 0, k: f[1] / (size.hi - size.lo), lo: size.lo };
                }
                done();
            }, undefined, done);
        });
    }

    // ---- posing by hand ----
    // The rest of the game was written for the built people, whose hips, knees, shoulders and
    // elbows are joints it turns itself (`userData.legs / knees / arms / elbows`, rotation.x: a
    // seat, hands on a wheel, a flashlight held out) and hangs things on (a shopping bag). The new
    // people get four pairs of stand-in joints, the "handles". A handle that is turned takes its
    // limb over from the walking and standing moves; a handle left at 0 lets them show through.
    const X = new THREE.Vector3(1, 0, 0);
    const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
    const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), v1 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    // which way a part of the body is turned, and where it is, as seen from the person's own group
    function turnOf(o, g, q) { q.set(0, 0, 0, 1); for (; o && o !== g; o = o.parent) q.premultiply(o.quaternion); return q; }
    function placeOf(o, g, m) { m.identity(); for (; o && o !== g; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); } return m; }
    const LIMBS = [['UpperLeg', 'LowerLeg', 'Foot'], ['UpperArm', 'LowerArm', null]];

    // the bones of the four limbs of one person: [right leg, left leg, right arm, left arm], as the built people have them
    function limbsOf(g, body) {
        const bones = {};
        body.traverse(o => { if (o.isBone) bones[o.name.replace(/[._ ]/g, '')] = o; });
        const out = [];
        LIMBS.forEach(names => {
            const pair = ['L', 'R'].map(sd => ({ up: bones[names[0] + sd], low: bones[names[1] + sd], foot: names[2] && bones[names[2] + sd] }));
            if (!pair[0].up || !pair[0].low || !pair[1].up || !pair[1].low) return;
            pair.sort((a, b) => v1.setFromMatrixPosition(placeOf(a.up, g, m1)).x - v1.setFromMatrixPosition(placeOf(b.up, g, m2)).x);
            out.push(pair[0], pair[1]);
        });
        return out.length === 4 ? out : null;
    }
    // how a kind stands when left alone: every limb bone's turn, where the foot is from the shin, the hips' height
    function restOf(g, limbs) {
        const rest = limbs.map(L => ({
            up: turnOf(L.up, g, new THREE.Quaternion()), low: turnOf(L.low, g, new THREE.Quaternion()),
            foot: L.foot ? placeOf(L.low, g, new THREE.Matrix4()).invert().multiply(placeOf(L.foot, g, m1)) : null,
        }));
        rest.hip = v1.setFromMatrixPosition(placeOf(limbs[0].up, g, m1)).y;
        return rest;
    }
    function pose(g) {
        const f = g.userData.folk, hands = f.handles; let changed = false;
        if (!f.limbs) return false;
        for (let i = 0; i < 4; i++) {
            const L = f.limbs[i], R = f.kind.rest[i], a = hands[i].up.rotation.x, b = hands[i].low.rotation.x;
            if (Math.abs(a) + Math.abs(b) > 0.002) {
                if (!L.held) { L.held = [L.up.quaternion.clone(), L.low.quaternion.clone(), L.foot && L.foot.position.clone(), L.foot && L.foot.quaternion.clone()]; }
                q1.setFromAxisAngle(X, a).multiply(R.up);                       // where the upper part should point
                L.up.quaternion.copy(turnOf(L.up.parent, g, q2).invert().multiply(q1));
                q3.setFromAxisAngle(X, a + b).multiply(R.low);                  // and the lower part
                L.low.quaternion.copy(q1.invert().multiply(q3));
                if (L.foot) {                                                   // the foot is not joined to the shin in these files: it is carried along
                    placeOf(L.low, g, m1).multiply(R.foot);
                    placeOf(L.foot.parent, g, m2).invert().multiply(m1).decompose(L.foot.position, L.foot.quaternion, v1);
                }
                changed = true;
            } else if (L.held) {
                L.up.quaternion.copy(L.held[0]); L.low.quaternion.copy(L.held[1]);
                if (L.foot) { L.foot.position.copy(L.held[2]); L.foot.quaternion.copy(L.held[3]); }
                L.held = null; changed = true;
            }
        }
        // a handle with something hung on it goes where its bone is
        for (let i = 0; i < 4; i++) {
            const L = f.limbs[i], R = f.kind.rest[i];
            [[hands[i].up, L.up, R.up], [hands[i].low, L.low, R.low]].forEach(t => {
                if (!t[0].children.length) return;
                v1.setFromMatrixPosition(placeOf(t[1], g, m1));
                turnOf(t[1], g, q1).multiply(q2.copy(t[2]).invert());
                t[0].matrix.compose(v1, q1, one); t[0].matrixWorldNeedsUpdate = true; changed = true;
            });
        }
        return changed;
    }

    // Dressing: the files' own colours are swapped for the look's (peds.js: skin, hair, shirt, pants).
    // A colour the look only drew by chance (`look.drew`, peds.js) is not painted: those people
    // stay exactly as their files are, the same as in the Unreal project (the owner asked, Dec 24
    // 2026: copy the people, do not paint them). A colour somebody chose, a uniform, still is.
    function dress(body, look) {
        const wants = (k) => look[k] !== undefined && !(look.drew && look.drew[k] === look[k]);
        body.traverse(m => {
            if (!m.isMesh) return;
            const mat = m.material = m.material.clone(), name = mat.name || '', part = m.name || '';
            if (!look) return;
            if (/^skin/i.test(name)) { if (wants('skin')) { mat.color.setHex(look.skin); if (/dark/i.test(name)) mat.color.multiplyScalar(0.8); } }
            else if (/^eye|eyebrow|mouth|teeth/i.test(name)) return;
            else if (/hair/i.test(name)) { if (wants('hair')) mat.color.setHex(look.hair); }
            else if (/shoe|sock/i.test(name) || /feet|head/i.test(part)) return;
            else if (/pants/i.test(name) || /legs/i.test(part)) { if (wants('pants')) mat.color.setHex(look.pants); }
            else if (wants('shirt')) mat.color.setHex(look.shirt);
        });
    }

    // One of the six, feet at the group's origin and facing +z like the built people. `n` picks who
    // (the same n is the same person on every screen), `tall` stretches them a little (0.95..1.05),
    // and a `look` (as peds.js describes one) picks a woman or a man and gives the colours.
    let frame = -1;
    F.person = function (n, tall, look) {
        let have = F.kinds.filter(Boolean); if (!have.length) return null;
        if (look) { const same = have.filter(k => k.woman === !!look.woman); if (same.length) have = same; }
        const kind = have[Math.abs(n) % have.length], k = kind.k * (tall || 1);
        const body = THREE.SkeletonUtils.clone(kind.scene);
        body.scale.multiplyScalar(k); body.position.y = -kind.lo * k;
        dress(body, look);
        const g = new THREE.Group(); g.add(body);
        const mixer = new THREE.AnimationMixer(body);
        const walk = mixer.clipAction(kind.walk), idle = mixer.clipAction(kind.idle), run = mixer.clipAction(kind.run);
        walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
        if (kind.run !== kind.walk) { run.play(); run.setEffectiveWeight(0); }
        walk.time = Math.random() * kind.walk.duration; idle.time = Math.random() * kind.idle.duration;
        mixer.update(0);                                                   // stood up, out of the file's arms-out pose
        const f = { mixer, walk, idle, run, going: 0, fast: 0, kind, body, baseY: body.position.y };
        f.limbs = limbsOf(g, body);
        if (f.limbs && !kind.rest) kind.rest = restOf(g, f.limbs);
        const handle = () => { const h = new THREE.Group(); h.matrixAutoUpdate = false; h.userData.keep = true; g.add(h); return h; };
        f.handles = [0, 1, 2, 3].map(() => ({ up: handle(), low: handle() }));
        g.userData = {                                                     // keep: no merge may take them apart
            keep: true, folk: f,
            legs: [f.handles[0].up, f.handles[1].up], knees: [f.handles[0].low, f.handles[1].low],
            arms: [f.handles[2].up, f.handles[3].up], elbows: [f.handles[2].low, f.handles[3].low],
        };
        // somebody who is posed but never moved (a passenger in a seat) is put right as they are drawn
        body.traverse(m => {
            if (!m.isSkinnedMesh) return;
            m.onBeforeRender = function (renderer) {
                const now = renderer.info.render.frame;
                if (f.drawn === now) return;
                f.drawn = now;
                if (pose(g)) g.updateMatrixWorld(true);
            };
        });
        return g;
    };
    // walking, running or standing, eased from one to the other; `pace` is their speed in metres
    // a second, or true for a run
    F.animate = function (g, dt, moving, pace) {
        const f = g.userData.folk; if (!f) return;
        const running = pace === true && f.run !== f.walk;
        f.going += ((moving ? 1 : 0) - f.going) * Math.min(1, dt * 6);
        f.fast += ((running ? 1 : 0) - f.fast) * Math.min(1, dt * 6);
        f.walk.setEffectiveWeight(f.going * (1 - f.fast)); f.idle.setEffectiveWeight(1 - f.going);
        if (f.run !== f.walk) f.run.setEffectiveWeight(f.going * f.fast);
        f.walk.timeScale = (typeof pace === 'number' ? pace : 1.4) / 1.4;
        f.mixer.update(dt);
        // as with the built people: a stride lets go of every limb, standing still eases them down
        f.handles.forEach(h => { h.up.rotation.x *= moving ? 0 : 0.8; h.low.rotation.x *= moving ? 0 : 0.8; });
        pose(g);
    };
    // sitting: thighs out in front, shins hanging down, the hips where a built person's are (0.8)
    F.sit = function (g, lean) {
        const f = g.userData.folk, u = g.userData; if (!f || !f.limbs) return;
        u.legs.forEach(l => { l.rotation.x = -(lean || Math.PI / 2); });
        u.knees.forEach(k => { k.rotation.x = lean || Math.PI / 2; });
        f.body.position.y = f.baseY + 0.8 - f.kind.rest.hip;
    };
    // the shapes are shared by everybody of that kind, so only the mixer and the paints are let go
    F.dispose = function (g) {
        const f = g.userData.folk; if (!f) return;
        f.mixer.stopAllAction();
        f.body.traverse(m => { if (m.isMesh) m.material.dispose(); });
    };

    load();
    window.Folk = F;
})();
