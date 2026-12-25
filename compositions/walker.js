// Walking figure: a low-poly character with a real bone hierarchy, a walk cycle played by THREE.AnimationMixer,
// a GSAP camera move and seeded dust. Everything is set from t alone, so any frame can be drawn in any order.
import * as THREE from 'three';

let renderer, scene, camera, figure, mixer, walk, phone, shirtMat, ground, dust, eyes = [], cam = { x: 0, y: 1.6, z: 1.2 };
const bones = {};

function part(w, h, d, mat, y = -h / 2) { // a box hanging from its joint, flat-shaded like a PS1 model
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.y = y; m.castShadow = true; return m;
}
function bone(name, parent, x, y, z) {
  const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); bones[name] = b; return b;
}
const q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)).toArray();

function walkClip() { // one full cycle: two steps in one second
  const T = [0, .25, .5, .75, 1], s = .55, k = .7, a = .45;
  const tr = (name, frames) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, T, frames.flat());
  return new THREE.AnimationClip('walk', 1, [
    tr('thighL', [q(s), q(0), q(-s), q(0), q(s)]), tr('thighR', [q(-s), q(0), q(s), q(0), q(-s)]),
    tr('shinL', [q(0), q(k), q(.1), q(.2), q(0)]), tr('shinR', [q(.1), q(.2), q(0), q(k), q(.1)]),
    tr('armL', [q(-a), q(0), q(a), q(0), q(-a)]), tr('armR', [q(a - .9), q(-.9), q(-a - .9), q(-.9), q(a - .9)]),
    tr('spine', [q(.05, .08), q(.08), q(.05, -.08), q(.08), q(.05, .08)]),
    new THREE.VectorKeyframeTrack('hips.position', T, [0, .98, 0, 0, 1.03, 0, 0, .98, 0, 0, 1.03, 0, 0, .98, 0]),
  ]);
}

DOOM.composition({
  setup(ctx) {
    ctx.registerParameter({ id: 'shirt', label: 'Shirt colour', type: 'color', default: '#ffd21f' });
    ctx.registerParameter({ id: 'sky', label: 'Background', type: 'color', default: '#0b1020' });
    ctx.registerParameter({ id: 'pace', label: 'Steps per second', type: 'number', min: .5, max: 3, step: .05, default: 1.8 });
    ctx.registerParameter({ id: 'distance', label: 'Camera distance', type: 'number', min: 3, max: 14, step: .1, default: 7 });
    ctx.registerParameter({ id: 'phone', label: 'Holding a phone', type: 'boolean', default: true });

    renderer = new THREE.WebGLRenderer({ canvas: ctx.canvas, antialias: true });
    renderer.setPixelRatio(1); renderer.setSize(ctx.width, ctx.height, false);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, ctx.width / ctx.height, .1, 100);
    scene.add(new THREE.HemisphereLight('#bcd4ff', '#2a1a10', 1.2));
    const sun = new THREE.DirectionalLight('#fff1dc', 2.6); sun.position.set(4, 8, 5); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); scene.add(sun);

    const g = new THREE.PlaneGeometry(40, 40, 24, 24); // a slightly lumpy floor, the same lumps every time
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, (ctx.random('floor' + i) - .5) * .12);
    g.computeVertexNormals();
    // Pools of light and passing archways provide depth cues during the tracking shot.
    const arch = new THREE.MeshStandardMaterial({color:'#183f46',roughness:.52});
    const trim = new THREE.MeshBasicMaterial({color:'#59e6c3'});
    for(let i=-3;i<9;i++){
      const x=i*1.65;
      const column=part(.48,4,.6,arch,2); column.position.set(x,2,-3.5); scene.add(column);
      const line=part(.045,3.8,.04,trim,2); line.position.set(x+.14,2,-3.17);scene.add(line);
      const marker=part(.72,.014,.055,trim,0); marker.position.set(x,.035,-.8);scene.add(marker);
    }
    ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#243642', flatShading: true, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    const skin = new THREE.MeshStandardMaterial({ color: '#b97a4f', flatShading: true, roughness: .8 });
    shirtMat = new THREE.MeshStandardMaterial({ color: ctx.params.shirt, flatShading: true, roughness: .7 });
    const pants = new THREE.MeshStandardMaterial({ color: '#1f2a44', flatShading: true }), hair = new THREE.MeshStandardMaterial({ color: '#1a1410', flatShading: true });
    const dark = new THREE.MeshBasicMaterial({ color: '#111' });

    figure = new THREE.Group(); scene.add(figure);
    const hips = bone('hips', figure, 0, .98, 0);
    hips.add(part(.42, .22, .26, pants, 0));
    const spine = bone('spine', hips, 0, .1, 0); spine.add(part(.48, .6, .28, shirtMat, .3));
    spine.add(part(.18, .16, .19, skin, .63));
    const head = bone('head', spine, 0, .66, 0);
    head.add(part(.34, .36, .32, skin, .2)); const smile = part(.115,.016,.016,dark,.115); smile.position.z=.162; head.add(smile);
    const top = part(.36, .1, .34, hair, .4); head.add(top);
    for (const x of [-.08, .08]) { const e = part(.05, .06, .02, dark, .24); e.position.set(x, .24, .165); head.add(e); eyes.push(e); }
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const arm = bone('arm' + side, spine, sx * .32, .56, 0); arm.add(part(.14, .56, .14, shirtMat));
      const hand = part(.12, .12, .12, skin, -.6); arm.add(hand);
      const thigh = bone('thigh' + side, hips, sx * .12, -.08, 0); thigh.add(part(.17, .45, .18, pants));
      const shin = bone('shin' + side, thigh, 0, -.45, 0); shin.add(part(.16, .45, .17, pants));
      const foot = part(.17, .08, .28, dark, -.47); foot.position.z = .05; shin.add(foot);
    }
    phone = new THREE.Mesh(new THREE.BoxGeometry(.08, .16, .015), new THREE.MeshStandardMaterial({ color: '#0d0d0f', emissive: '#2a6cff', emissiveIntensity: .4 }));
    phone.position.set(0, -.66, .08); phone.rotation.x = -.6; bones.armR.add(phone); // attached to the right hand
    ctx.registerObject({ id: 'figure', object: figure, label: 'Figure' });
    ctx.registerObject({ id: 'phone', object: phone, label: 'Phone' });
    ctx.registerObject({ id: 'ground', object: ground, label: 'Ground', editable: { position: false, rotation: false, scale: false, visible: true, color: true } });

    mixer = ctx.mixer(new THREE.AnimationMixer(figure));
    walk = mixer.clipAction(walkClip()); walk.play();

    const dustGeo = new THREE.BufferGeometry(), N = 160, p = new Float32Array(N * 3);
    dustGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: '#ffe6b0', size: .035, transparent: true, opacity: .55 }));
    scene.add(dust);

    const tl = gsap.timeline({ paused: true }); // the camera: a slow push in, then it swings round to the front
    tl.to(cam, { z: -.3, duration: 4, ease: 'sine.inOut' }, 0).to(cam, { x: 1.8, y: 1.3, duration: 3, ease: 'power2.inOut' }, 2.5);
    ctx.timeline(tl);
    this.update(ctx.params, ctx);
  },
  update(p) {
    shirtMat.color.set(p.shirt); scene.background = new THREE.Color(p.sky); scene.fog = new THREE.Fog(p.sky, 8, 26);
    walk.timeScale = p.pace / 2; phone.visible = !!p.phone;
    return true;
  },
  seek(t, ctx) {
    const p = ctx.params, speed = .62 * p.pace / 2 * 2; // metres per second at this pace
    figure.position.set(-2.4 + speed * t, 0, 0); figure.rotation.y = Math.PI / 2;
    bones.head.rotation.y = Math.sin(t * 1.3) * .25 - .2; // looks about
    const blink = (t + ctx.random('blink') * 3) % 3.2 < .12; for (const e of eyes) e.scale.y = blink ? .15 : 1;
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { // each grain has its own fixed path: position is a function of t
      const r = k => ctx.random(`d${i}${k}`), life = 2 + r('l') * 2, age = (t + r('o') * life) % life;
      a.setXYZ(i, -6 + r('x') * 14 + age * .15, .05 + age * (.2 + r('y') * .3), -3 + r('z') * 6);
    }
    a.needsUpdate = true;
    camera.position.set(figure.position.x + cam.x + .65, cam.y + .28, p.distance + cam.z);
    camera.lookAt(figure.position.x + .19, 1.48, 0);
  },
  render() { renderer.render(scene, camera); },
  dispose() { renderer.dispose(); },
});
