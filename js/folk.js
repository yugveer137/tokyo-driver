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
                const size = measure(gltf.scene);
                if (walk && idle && size.hi > size.lo) {
                    gltf.scene.traverse(m => {
                        if (!m.isMesh) return;
                        m.castShadow = true;
                        m.frustumCulled = false;      // a skinned shape's own bounds are where it lay in the file
                    });
                    F.kinds[n] = { scene: gltf.scene, walk, idle, k: f[1] / (size.hi - size.lo), lo: size.lo };
                }
                done();
            }, undefined, done);
        });
    }

    // One of the six, feet at the group's origin and facing +z like the built people. `n` picks who
    // (the same n is the same person on every screen), `tall` stretches them a little (0.95..1.05).
    F.person = function (n, tall) {
        const have = F.kinds.filter(Boolean); if (!have.length) return null;
        const kind = have[Math.abs(n) % have.length], k = kind.k * (tall || 1);
        const body = THREE.SkeletonUtils.clone(kind.scene);
        body.scale.multiplyScalar(k); body.position.y = -kind.lo * k;
        const g = new THREE.Group(); g.add(body);
        const mixer = new THREE.AnimationMixer(body);
        const walk = mixer.clipAction(kind.walk), idle = mixer.clipAction(kind.idle);
        walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
        walk.time = Math.random() * kind.walk.duration; idle.time = Math.random() * kind.idle.duration;
        g.userData = { keep: true, folk: { mixer, walk, idle, going: 0 } };   // keep: no merge may take them apart
        return g;
    };
    // walking or standing, eased from one to the other; `pace` is their speed in metres a second
    F.animate = function (g, dt, moving, pace) {
        const f = g.userData.folk; if (!f) return;
        f.going += ((moving ? 1 : 0) - f.going) * Math.min(1, dt * 6);
        f.walk.setEffectiveWeight(f.going); f.idle.setEffectiveWeight(1 - f.going);
        f.walk.timeScale = (pace || 1.4) / 1.4;
        f.mixer.update(dt);
    };
    // the shapes are shared by everybody of that kind, so only the mixer is let go
    F.dispose = function (g) { const f = g.userData.folk; if (f) f.mixer.stopAllAction(); };

    load();
    window.Folk = F;
})();
