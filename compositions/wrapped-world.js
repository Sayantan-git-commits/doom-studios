// Portfolio Wrapped 2026: the 3D world. A glass orb leads the eye through every scene: it rests on a spinning record,
// rides the best bar, sits in the middle of the diversification ring, flies into the app and ends where the QR code lands.
// Every pose is a function of t and of the narration cues (params.cues, from the word timestamps), so any frame can be
// drawn in any order. All figures are illustrative: no bar, slice or card carries a number from real data.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createOrb, createStudioEnvironment } from 'doom/components/glass-orb.js';
import { createGradient, mixFields } from 'doom/components/artistic-gradient.js';
import { ease, span, clamp01 } from 'doom/components/kinetic-type.js';

const P = { lime: '#d0ff39', lilac: '#bca1ff', blue: '#3055ff', coral: '#ff6542', ivory: '#f5f3ed', obsidian: '#0b0b10' };
const U = 256;                                   // design pixels per world unit on the z = 0 plane (fov 30°, camera 14 away)
const wx = px => (px - 540) / U, wy = py => (960 - py) / U;
const lerp = (a, b, k) => a + (b - a) * k;
let R, scene, camera, orb, bg, T, vinyl, spot, bars, donut, cards, slabs, keyLight;

// ---------------------------------------------------------------- cues from the narration
function readCues(json) {
  const c = JSON.parse(json || '{}'), W = c.words || [];
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const cue = (line, word, n = 0, fallback = 0) => { const l = W.filter(w => w.line === line && norm(w.text).startsWith(word)); return (l[n] || l[0] || { s: fallback }).s; };
  const S = c.S || [0, 6.5, 13, 19, 24, 31.5, 38, 42.5];
  return { S, total: c.total || 48,
    lekin: cue(1, 'lekin', 0, 3), wrapped2: cue(1, 'wrapped', 1, 5), achha: cue(2, 'achha', 0, 8.7), disappoint: cue(2, 'disappoint', 0, 11.2),
    divers: cue(3, 'diversification', 0, 14.2), yabas: cue(3, 'ya', 0, 16.2), stocks: cue(3, 'stocks', 0, 17.3),
    plan: cue(4, 'plan', 0, 21.2), impulse: cue(4, 'impulse', 0, 22.4), am: cue(5, 'am', 0, 24), trading: cue(5, 'trading', 0, 27.8), ekhi: cue(5, 'ek', 0, 29),
    y2027: cue(6, '2027', 0, 31.5), better: cue(6, 'better', 0, 33.7), habits: cue(6, 'habits', 0, 35.3),
    review: cue(7, 'review', 0, 38), reflect: cue(7, 'reflect', 0, 39.4), reset: cue(7, 'reset', 0, 40.8) };
}
/** 0 → 1 as a scene comes in, 1 → 0 as it leaves; in/out in seconds. */
const life = (t, a, b, inn = .8, out = .6) => Math.min(ease.outExpo(span(t, a, inn)), 1 - ease.inCubic(span(t, b - out, out)));

// ---------------------------------------------------------------- textures drawn once
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function recordTexture() {
  return canvasTex(2048, 2048, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#0a0a0d'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    for (let r = c * .36; r < c * .985; r += 2.6) { // fine grooves, with three quiet gaps between tracks
      const gap = [.55, .7, .84].some(k => Math.abs(r / c - k) < .012);
      g.strokeStyle = gap ? 'rgba(0,0,0,.9)' : `rgba(255,255,255,${(.03 + ((r * 7.13) % 1) * .035).toFixed(3)})`;
      g.lineWidth = gap ? 5 : 1.1; g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke();
    }
    const sheen = g.createConicGradient(-.6, c, c); // two soft light wedges across the grooves
    for (const [at, a] of [[0, 0], [.08, .16], [.16, 0], [.5, 0], [.58, .11], [.66, 0], [1, 0]]) sheen.addColorStop(at, `rgba(245,243,237,${a})`);
    g.globalCompositeOperation = 'screen'; g.fillStyle = sheen; g.beginPath(); g.arc(c, c, c * .985, 0, 7); g.arc(c, c, c * .35, 0, 7, true); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = P.lime; g.beginPath(); g.arc(c, c, c * .33, 0, 7); g.fill();
    g.strokeStyle = 'rgba(11,11,16,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * .3, 0, 7); g.stroke();
    g.fillStyle = P.obsidian; g.beginPath(); g.arc(c, c, c * .028, 0, 7); g.fill();
  });
}
// The Spotify mark, drawn soft and out of focus as a nod to Wrapped season. It is never shown sharp.
function blurredMarkTexture() {
  const S = 1024, mark = document.createElement('canvas'); mark.width = mark.height = S;
  const m = mark.getContext('2d'), c = S / 2, r = S * .34;
  m.fillStyle = '#1ed760'; m.beginPath(); m.arc(c, c, r, 0, 7); m.fill();
  m.strokeStyle = '#0b0b10'; m.lineCap = 'round';
  [[-.2, .62, .1], [.02, .5, .085], [.22, .38, .07]].forEach(([dy, wk, lw]) => {
    m.lineWidth = r * lw; m.beginPath();
    m.moveTo(c - r * wk, c + r * dy); m.quadraticCurveTo(c, c + r * (dy - .2), c + r * wk, c + r * (dy + .08)); m.stroke();
  });
  return canvasTex(S, S, g => { g.filter = 'blur(46px)'; g.drawImage(mark, 0, 0); g.filter = 'blur(10px)'; g.globalAlpha = .55; g.drawImage(mark, 0, 0); });
}
function roundedImage(img, w, h, radius) {
  return canvasTex(w, h, g => { g.beginPath(); g.roundRect(0, 0, w, h, radius); g.clip(); g.drawImage(img, 0, 0, w, h); });
}
function cardTexture(kind) {
  const planned = kind === 'planned';
  return canvasTex(1100, 1520, (g, w, h) => {
    const ink = planned ? P.obsidian : P.ivory, bgc = planned ? P.ivory : P.coral, acc = planned ? '#7b57f2' : P.obsidian;
    g.beginPath(); g.roundRect(0, 0, w, h, 70); g.clip(); g.fillStyle = bgc; g.fillRect(0, 0, w, h);
    g.fillStyle = planned ? 'rgba(188,161,255,.22)' : 'rgba(11,11,16,.10)'; g.beginPath(); g.arc(w * .92, h * .06, w * .5, 0, 7); g.fill();
    g.fillStyle = acc; g.beginPath(); g.roundRect(80, 90, planned ? 380 : 360, 92, 46); g.fill();
    g.fillStyle = planned ? P.ivory : P.coral; g.font = '800 46px "Inter"'; g.letterSpacing = '6px'; g.fillText(planned ? 'PLANNED' : 'IMPULSE', 118, 152);
    g.letterSpacing = '-4px'; g.fillStyle = ink; g.font = '900 150px "Inter"'; g.fillText(planned ? 'Trade' : 'Trade', 80, 400);
    g.font = '900 150px "Inter"'; g.fillText(planned ? 'with a plan' : 'on a feeling', 80, 540);
    g.letterSpacing = '0px';
    const rows = planned ? [['Why', 'written down first'], ['Exit', 'decided before entry'], ['Size', 'chosen, not guessed']]
                         : [['Why', 'a tip in a group chat'], ['Exit', '—'], ['Size', '“just this once”']];
    rows.forEach(([k, v], i) => {
      const y = 760 + i * 210;
      g.strokeStyle = planned ? 'rgba(11,11,16,.14)' : 'rgba(245,243,237,.3)'; g.lineWidth = 3; g.beginPath(); g.moveTo(80, y - 90); g.lineTo(w - 80, y - 90); g.stroke();
      g.fillStyle = planned ? 'rgba(11,11,16,.55)' : 'rgba(245,243,237,.75)'; g.font = '600 40px "Inter"'; g.fillText(k.toUpperCase(), 80, y - 20);
      g.fillStyle = ink; g.font = '700 58px "Inter"'; g.fillText(v, 80, y + 50);
      g.fillStyle = planned ? '#7b57f2' : P.obsidian; g.font = '900 64px "Inter"'; g.fillText(planned ? '✓' : (i ? '✕' : '?'), w - 150, y + 20);
    });
    g.fillStyle = planned ? 'rgba(11,11,16,.45)' : 'rgba(245,243,237,.7)'; g.font = '600 34px "Inter"'; g.letterSpacing = '4px'; g.fillText('ILLUSTRATIVE', 80, h - 80);
  });
}
function cardBackTexture(accent) {
  return canvasTex(1100, 1520, (g, w, h) => {
    g.beginPath(); g.roundRect(0, 0, w, h, 70); g.clip(); g.fillStyle = '#141419'; g.fillRect(0, 0, w, h);
    g.strokeStyle = accent; g.globalAlpha = .55; g.lineWidth = 6; g.beginPath(); g.roundRect(46, 46, w - 92, h - 92, 44); g.stroke();
    g.globalAlpha = .1; for (let i = -h; i < w; i += 46) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = accent; g.font = '900 560px "Inter"'; g.textAlign = 'center'; g.fillText('?', w / 2, h / 2 + 200);
  });
}

// ---------------------------------------------------------------- pieces
function makeVinyl() {
  const group = new THREE.Group(), spin = new THREE.Group(); group.add(spin);
  const side = new THREE.MeshPhysicalMaterial({ color: '#0d0d10', roughness: .3, specularIntensity: .4, envMapIntensity: .2 });
  const top = new THREE.MeshPhysicalMaterial({ map: recordTexture(), roughness: .3, specularIntensity: .35, clearcoat: .25, clearcoatRoughness: .2, envMapIntensity: .12 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, .045, 200, 1), [side, top, side]);
  spin.add(disc); scene.add(group);
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blurredMarkTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  mark.renderOrder = -10; scene.add(mark);
  return { group, spin, mark };
}
function makeBars() {
  const axisY = wy(1180), group = new THREE.Group(); scene.add(group);
  const H = [.85, -.47, 1.5, .62, -.73, .38], pos = [], neg = [];
  const up = new THREE.Plane(new THREE.Vector3(0, 1, 0), -axisY), down = new THREE.Plane(new THREE.Vector3(0, -1, 0), axisY);
  const list = H.map((h, i) => {
    const m = new THREE.MeshPhysicalMaterial({ color: h > 0 ? '#2a2a34' : P.coral, roughness: .26, clearcoat: 1, clearcoatRoughness: .08, clippingPlanes: [h > 0 ? up : down] });
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(.36, Math.abs(h) + .1, .36, 5, .07), m);
    mesh.position.x = (i - 2.5) * .6; group.add(mesh); (h > 0 ? pos : neg).push(i);
    return { mesh, h, i };
  });
  const axis = new THREE.Mesh(new THREE.BoxGeometry(3.9, .018, .018), new THREE.MeshBasicMaterial({ color: P.ivory, toneMapped: false }));
  axis.position.y = axisY; group.add(axis);
  return { group, list, axis, axisY, top: axisY + H[2], x: (2 - 2.5) * .6 };
}
function makeDonut() {
  const group = new THREE.Group(), ring = new THREE.Group(); group.add(ring); scene.add(group);
  const lil = ['#bca1ff', '#a98af7', '#c9b4ff', '#9d7cf0', '#b597ff', '#d2c2ff', '#a585f5', '#c1a8ff'];
  const shares = [.15, .12, .11, .1, .09, .08, .07, .06, .08, .07, .04, .03], others = [P.blue, P.lime, P.coral, P.ivory];
  let a = Math.PI / 2; const gap = .03;
  const segs = shares.map((s, i) => {
    const arc = s * Math.PI * 2, same = i < 8;
    const mat = new THREE.MeshPhysicalMaterial({ color: same ? lil[i] : others[i - 8], roughness: .3, clearcoat: 1, clearcoatRoughness: .1, emissive: same ? lil[i] : '#000', emissiveIntensity: 0 });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.25, .27, 40, Math.max(12, Math.round(arc * 46)), arc - gap), mat);
    const holder = new THREE.Group(); holder.rotation.z = a + gap / 2; holder.add(mesh); ring.add(holder);
    const mid = a + arc / 2; a += arc;
    return { holder, mesh, mat, same, mid, base: new THREE.Color(mat.color) };
  });
  return { group, ring, segs };
}
function makeCards() {
  const geo = new RoundedBoxGeometry(1.56, 2.16, .05, 5, .07);
  const make = (kind, accent) => {
    const g = new THREE.Group(), body = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#141419', roughness: .4, clearcoat: 1 }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 2.1), new THREE.MeshBasicMaterial({ map: cardTexture(kind), transparent: true, toneMapped: false }));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 2.1), new THREE.MeshBasicMaterial({ map: cardBackTexture(accent), transparent: true, toneMapped: false }));
    face.position.z = .027; back.position.z = -.027; back.rotation.y = Math.PI;
    g.add(body, face, back); scene.add(g); return g;
  };
  return { planned: make('planned', P.lilac), impulse: make('impulse', P.coral) };
}
async function makeSlabs(ctx) {
  const load = async name => { const a = ctx.asset(name); return createImageBitmap(new Blob([a.bytes], { type: a.type || 'image/png' })); };
  const [pi, ji] = await Promise.all([load('portfolio'), load('journal')]);
  const slab = (img, w) => {
    const h = w * img.height / img.width, g = new THREE.Group();
    const body = new THREE.Mesh(new RoundedBoxGeometry(w + .08, h + .08, .1, 5, .1), new THREE.MeshPhysicalMaterial({ color: '#16161c', roughness: .35, clearcoat: 1, clearcoatRoughness: .1 }));
    const tex = roundedImage(img, img.width, img.height, img.width * .045);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    face.position.z = .052; g.add(body, face); scene.add(g); return g;
  };
  return { portfolio: slab(pi, 2.6), journal: slab(ji, 2.6) };
}

// ---------------------------------------------------------------- looks per scene
const LOOK = [ // obsidian leads; colour stays low and away from the type
  [{ color: P.lilac, x: -.3, y: .34, radius: .52, strength: .15 }, { color: P.blue, x: .34, y: .42, radius: .42, strength: .09 }, { color: P.ivory, x: .2, y: -.42, radius: .4, strength: .025 }],
  [{ color: P.blue, x: -.3, y: .3, radius: .5, strength: .1 }, { color: P.lilac, x: .2, y: .5, radius: .42, strength: .06 }, { color: P.coral, x: .36, y: -.34, radius: .42, strength: .05 }],
  [{ color: P.lilac, x: 0, y: -.04, radius: .58, strength: .15 }, { color: P.blue, x: -.36, y: .42, radius: .45, strength: .09 }, { color: P.ivory, x: .3, y: -.44, radius: .36, strength: .02 }],
  [{ color: P.lilac, x: -.36, y: .1, radius: .48, strength: .12 }, { color: P.blue, x: 0, y: .5, radius: .42, strength: .06 }, { color: P.coral, x: .36, y: .08, radius: .46, strength: .08 }],
  [{ color: P.blue, x: 0, y: .34, radius: .58, strength: .14 }, { color: P.lilac, x: -.3, y: -.3, radius: .48, strength: .08 }, { color: P.ivory, x: .32, y: -.44, radius: .36, strength: .02 }],
  [{ color: P.blue, x: 0, y: -.12, radius: .55, strength: .1 }, { color: P.lilac, x: -.36, y: .44, radius: .45, strength: .11 }, { color: P.ivory, x: .34, y: .4, radius: .42, strength: .03 }],
  [{ color: P.blue, x: 0, y: .02, radius: .58, strength: .13 }, { color: P.lilac, x: -.36, y: .44, radius: .42, strength: .07 }, { color: P.ivory, x: .36, y: -.44, radius: .36, strength: .02 }],
  [{ color: P.lilac, x: -.3, y: .36, radius: .5, strength: .11 }, { color: P.blue, x: .32, y: .34, radius: .5, strength: .1 }, { color: P.ivory, x: 0, y: -.46, radius: .4, strength: .02 }],
];
const PUNCH = [P.blue, P.lilac, P.blue];

// ---------------------------------------------------------------- the orb's path, in design pixels (x, y) and radius
function orbKeys() {
  const S = T.S, barTop = 960 - bars.top * U;
  return [
    [T.lekin, 540, 1060, 104], [T.lekin + .95, 540, 1010, 250], [S[1] - .25, 540, 1010, 250],
    [S[1] + .75, 540 + bars.x * U, barTop - 92, 74], [S[2] - .3, 540 + bars.x * U, barTop - 92, 74],
    [S[2] + .7, 540, 1060, 150], [S[3] - .3, 540, 1060, 150],
    [S[3] + .7, 540, 1110, 62], [S[4] - .05, 540, 1110, 62],
    [S[4] + .55, 540, 1010, 0], [S[5] - .1, 540, 1010, 0],
    [S[5] + .8, 540, 1150, 262], [S[6] - .2, 540, 1150, 262],
    [S[6] + .5, 540, 1090, 232], [S[7] + .05, 540, 1060, 220],
    [S[7] + .85, 540, 920, 0], [T.total + 1, 540, 920, 0],
  ];
}
function orbAt(t, keys) {
  if (t <= keys[0][0]) return keys[0].slice(1);
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, ...A] = keys[i], [b, ...B] = keys[i + 1];
    if (t <= b) { const k = ease.inOutCubic(span(t, a, b - a)); return A.map((v, j) => lerp(v, B[j], k)); }
  }
  return keys.at(-1).slice(1);
}

let KEYS;
DOOM.composition({
  async setup(ctx) {
    ctx.registerParameter({ id: 'cues', label: 'Narration cues (JSON from the word timestamps)', type: 'text', default: '{}' });
    ctx.registerParameter({ id: 'exposure', label: 'Exposure', type: 'number', min: .5, max: 1.6, step: .01, default: 1 });
    ctx.registerParameter({ id: 'grain', label: 'Film grain', type: 'number', min: 0, max: .15, step: .005, default: .045 });
    ctx.loadFont('Inter', 'Inter[opsz,wght].ttf', { weight: '100 900' });
    await document.fonts.ready; await Promise.all([...document.fonts].map(f => f.load().catch(() => null)));
    T = readCues(ctx.params.cues);
    R = new THREE.WebGLRenderer({ canvas: ctx.canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    R.setPixelRatio(1); R.setSize(ctx.width, ctx.height, false);
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NeutralToneMapping; R.localClippingEnabled = true;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(30, ctx.width / ctx.height, .1, 100);
    scene.environment = createStudioEnvironment(THREE, R, { key: P.ivory, left: P.lilac, right: P.blue, accent: P.lime });
    keyLight = new THREE.DirectionalLight('#fff6ea', 2.1); keyLight.position.set(3, 5, 8); scene.add(keyLight);
    const rim = new THREE.DirectionalLight(P.lilac, .9); rim.position.set(-6, 2, -4); scene.add(rim);
    scene.add(new THREE.HemisphereLight('#f5f3ed', '#0b0b10', .35));
    bg = createGradient(THREE, { width: ctx.width, height: ctx.height, base: P.obsidian, seed: 3 }); scene.add(bg.mesh);
    orb = createOrb(THREE, { radius: 1, core: P.lime, coreSize: .15, coreGlow: .35, thickness: .55, iridescence: .85, roughness: .07, tint: '#f3efff', attenuation: 9, dispersion: .35, envMapIntensity: 1.6, seed: 2 }); scene.add(orb.group);
    vinyl = makeVinyl(); bars = makeBars(); donut = makeDonut(); cards = makeCards(); slabs = await makeSlabs(ctx);
    KEYS = orbKeys();
    ctx.registerObject({ id: 'orb', object: orb.group, label: 'Glass orb' });
    ctx.registerObject({ id: 'record', object: vinyl.group, label: 'Record' });
    this.update(ctx.params, ctx);
  },
  update(p) {
    R.toneMappingExposure = p.exposure;
    const cues = readCues(p.cues); if (JSON.stringify(cues) !== JSON.stringify(T)) { T = cues; KEYS = orbKeys(); }
    return true;
  },
  seek(t, ctx) {
    const S = T.S, p = ctx.params;
    // Background: each scene's colour fields, crossfading over the cut; on Review/Reflect/Reset the main field changes colour.
    const si = Math.max(0, S.findLastIndex(s => t >= s - .35)), k = ease.inOutCubic(span(t, S[si] - .35, .7));
    let fields = mixFields(THREE, LOOK[Math.max(0, si - 1)], LOOK[si], si === 0 ? 1 : k);
    if (t >= T.review - .1 && t < S[7]) {
      const w = t >= T.reset - .1 ? 2 : t >= T.reflect - .1 ? 1 : 0, at = [T.review, T.reflect, T.reset][w] - .1;
      const hit = 1 - ease.outCubic(span(t, at, .9)), turn = ease.inOutCubic(span(t, at, .35)); // the colour turns over a third of a second
      const col = '#' + new THREE.Color(PUNCH[Math.max(0, w - 1)]).lerp(new THREE.Color(PUNCH[w]), w ? turn : 1).getHexString();
      fields = fields.map((f, i) => i ? f : { ...f, color: col, strength: .13 + .1 * hit, radius: .58 + .08 * hit });
    }
    // Camera: a slow drift that never stops.
    camera.position.set(Math.sin(t * .23) * .22, Math.cos(t * .19) * .14, 14);
    camera.lookAt(Math.sin(t * .23) * .08, Math.cos(t * .19) * .05, 0); camera.updateMatrixWorld();

    // 1. Record, with the soft Wrapped-season mark behind it.
    const vin = ease.outExpo(span(t, -.35, 1.1)), gone = ease.inCubic(span(t, T.lekin, 1.05));
    vinyl.group.visible = t < T.lekin + 1.2;
    vinyl.group.position.set(0, lerp(-4.5, wy(1150), vin) - gone * 5.5, lerp(-2, 0, vin));
    vinyl.group.rotation.set(Math.PI / 2 - lerp(1.15, .78, vin) - gone * .5, 0, lerp(.25, -.08, vin));
    vinyl.spin.rotation.y = -t * 3.49;                                       // 33⅓ rpm
    const markA = .72 * ease.outCubic(span(t, -.2, .9)) * (1 - ease.inOutCubic(span(t, T.lekin - .3, 1)));
    vinyl.mark.visible = markA > .002; vinyl.mark.material.opacity = markA;
    vinyl.mark.position.set(wx(540) + Math.sin(t * .4) * .1, wy(690) * 1.28, -4); vinyl.mark.scale.setScalar(4.1 + t * .06);

    // The orb: on the record's label first, then along its path.
    vinyl.group.updateMatrixWorld();
    let ox, oy, oz = 0, os;
    if (t < KEYS[1][0]) { // resting on the label, then lifting off it: blended from wherever the record is, so nothing jumps
      const n = new THREE.Vector3(0, 1, 0).applyQuaternion(vinyl.group.quaternion), r = 104 / U;
      const c = new THREE.Vector3().setFromMatrixPosition(vinyl.group.matrixWorld).addScaledVector(n, .03 + r);
      const [, x, y, rr] = KEYS[1], k = ease.inOutCubic(span(t, T.lekin, KEYS[1][0] - T.lekin));
      ox = lerp(c.x, wx(x), k); oy = lerp(c.y, wy(y), k); oz = lerp(c.z, 0, k); os = lerp(r, rr / U, k);
    } else { const [x, y, r] = orbAt(t, KEYS); ox = wx(x); oy = wy(y); os = r / U; }
    const pulse = [T.wrapped2, T.achha, T.better, T.habits, T.review, T.reflect, T.reset]
      .reduce((m, c) => Math.max(m, Math.exp(-Math.max(0, t - c) * 6) * (t >= c ? 1 : 0)), 0);
    orb.group.position.set(ox, oy + Math.sin(t * 1.4) * .025 * os, oz);
    orb.group.scale.setScalar(Math.max(1e-4, os * (1 + pulse * .07)));
    orb.group.visible = os > .004;
    orb.group.rotation.set(Math.sin(t * .5) * .2, t * .35, 0);
    orb.pose(t, { wobble: .5 + pulse * .8, spin: .04, corePulse: pulse, coreScale: 1 });
    // A soft studio light behind the orb, so the glass has something bright to bend; the scene fields stay quiet.
    const ofx = ox * U / 1920, ofy = oy * U / 1920, orr = os * U / 1920;
    fields = fields.map((f, i) => i === 2 ? { color: '#ece6ff', x: ofx, y: ofy - orr * .1, radius: Math.max(.02, orr * 1.7), strength: orb.group.visible ? .085 : 0 } : { ...f, strength: f.strength * .72 });
    bg.pose(t, { base: P.obsidian, fields, grain: p.grain, vignette: .6 });

    // 2. What worked, what didn't: bars rise through the axis; the good ones light up lime, the bad ones drop below.
    const b2 = life(t, S[1] + .1, S[2] + .1, .9, .55);
    bars.group.visible = b2 > .001;
    bars.group.rotation.y = Math.sin(t * .35) * .14;
    bars.axis.scale.x = Math.max(1e-3, b2);
    for (const b of bars.list) {
      const up = b.h > 0;
      const e = up ? Math.min(ease.outExpo(span(t, S[1] + .2 + b.i * .09, .9)), b2) : Math.min(ease.outExpo(span(t, T.disappoint - .05 + b.i * .05, .8)), b2);
      const hh = Math.abs(b.h) + .1;
      b.mesh.position.y = bars.axisY + (up ? hh / 2 - (1 - e) * hh : -hh / 2 + (1 - e) * hh) - (up ? .05 : -.05);
      b.mesh.visible = e > .002;
      if (up) b.mesh.material.color.set('#2a2a34').lerp(new THREE.Color(P.lime), ease.outCubic(span(t, T.achha - .1 + b.i * .06, .5)));
    }

    // 3. Diversification ring: many slices, mostly one colour. On "ya bas", the same-colour slices step out and glow.
    const d3 = life(t, S[2] + .05, S[3] + .1, .9, .5);
    donut.group.visible = d3 > .001;
    donut.group.position.set(0, wy(1060), 0);
    donut.group.rotation.set(-.42 + (1 - d3) * .6, Math.sin(t * .3) * .12, 0);
    donut.ring.rotation.z = t * .16;
    const tell = ease.outExpo(span(t, T.yabas - .1, .9));
    donut.segs.forEach((s, i) => {
      const e = Math.min(ease.outBack(span(t, S[2] + .12 + i * .055, .7), 1.6), d3);
      s.holder.scale.setScalar(Math.max(1e-3, e));
      const out = s.same ? tell * .1 : 0;
      s.holder.position.set(Math.cos(s.mid) * out, Math.sin(s.mid) * out, s.same ? tell * .06 : 0);
      s.mat.emissiveIntensity = s.same ? tell * .35 : 0;
      s.mat.color.copy(s.base); if (!s.same) s.mat.color.multiplyScalar(1 - tell * .55);
    });

    // 4. Every trade has a story: two cards deal in face down and turn over on "plan" and on "impulse".
    const c4 = life(t, S[3] + .05, S[4] + .15, 1, .55);
    for (const [card, side, flipAt] of [[cards.planned, -1, T.plan], [cards.impulse, 1, T.impulse]]) {
      card.visible = c4 > .001;
      const flip = ease.outBack(span(t, flipAt - .12, .75), 1.2), away = 1 - c4;
      card.position.set(side * (.92 + away * 3.4), wy(1100) + Math.sin(t * 1.1 + side) * .04 - away * .6, side < 0 ? 0 : -.1);
      card.rotation.set(-.05 + away * .4, Math.PI * (1 - flip) * side * -1 + side * -.2 + away * side * 1.4, side * -.06 + away * side * .5);
    }

    // 5. The app: the portfolio comes to the front as the orb flies into it, the journal joins, then both sit together.
    const a5 = life(t, S[4] + .1, S[5] + .15, 1, .65), join = ease.inOutCubic(span(t, T.trading - .2, .9)), both = ease.inOutCubic(span(t, T.ekhi - .15, .9));
    for (const s of [slabs.portfolio, slabs.journal]) s.visible = a5 > .001;
    {
      const s = slabs.portfolio, drop = 1 - a5;
      s.position.set(lerp(lerp(0, -.8, join), -.64, both), wy(1010) - drop * 5, lerp(lerp(0, -1.3, join), -.5, both) - drop * 2);
      s.rotation.set(-.06 + drop * .7, lerp(lerp(.1, .34, join), .26, both) + Math.sin(t * .4) * .03, 0);
      s.scale.setScalar(lerp(1, .82, both));
      const j = slabs.journal, inn = ease.outExpo(span(t, T.trading - .1, 1));
      j.visible = a5 > .001 && inn > .001;
      j.position.set(lerp(lerp(4.5, .55, inn), .64, both), lerp(wy(1080), wy(1060), both) - drop * 5, lerp(.4, .1, both) - drop * 2);
      j.rotation.set(-.04 + drop * .7, lerp(lerp(-.9, -.22, inn), -.26, both), 0);
      j.scale.setScalar(lerp(.92, .82, both));
    }
  },
  render() { R.render(scene, camera); },
  dispose() { R.dispose(); },
});
