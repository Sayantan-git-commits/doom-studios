// Doom Studios 3D runtime: presets + animated, transparent rendering of the scenes3d.js components.
// Used by the video editor (animated overlays) and the poster editor (still renders as image layers).
import * as THREE from 'three';
import { BUILDERS as SCENES, GRADIENTS } from './scenes3d.js';
import { brandMark, doomBust } from './doom.js';
import { trace, extrude, aim, pose as poseSolid, tiltMatrix, ridingMatrix } from './cutout.js';

import { madeObject, clean, frameOf, OBJECTS, FINISHES } from './maker.js';

import { madeScene, cleanScene } from './scene.js';

export * as maker from './maker.js';
export * as scene from './scene.js';
export * as atmosphere from './atmosphere.js';
const BUILDERS = { ...SCENES, brandMark, doomBust, madeObject, madeScene };
// Objects made in the 3D maker: the whole description lives in their params, so they are not in the preset list.
const MADE = { id: 'made', label: '3D object', spec: { builder: 'madeObject' } };
// Several objects in one world, made in the 3D scene editor (scene.js).
const SCENE = { id: 'scene', label: '3D scene', spec: { builder: 'madeScene' } };

export { GRADIENTS };
export const GRADIENT_NAMES = Object.keys(GRADIENTS);

// Presets are the exact specs used in the Trading Paradox carousel, so renders match the brand assets.
export const PRESETS = [
  { id: 'doom-bust', label: 'Doom', spec: { builder: 'doomBust', width: 1000, height: 1100 } },
  { id: 'doom-logo', label: 'Doom mask', spec: { builder: 'brandMark', width: 900, height: 900 } },
  { id: 'hero-number', label: '3D number', spec: { builder: 'hero3DNumber', width: 1080, height: 620, text: '70%', color: '#B6FF3B', sideColor: '#4E9E22', rotY: -0.42, rotX: -0.1, rotZ: 0.05, pad: 0.04, lights: { rim: '#8C6BFF', rimIntensity: 1.8 } } },
  { id: 'arrow-up', label: 'Upward arrow', spec: { builder: 'arrow3D', width: 520, height: 620, gradient: 'auroraViolet', direction: 32, rotY: -0.55, rotX: 0.2, depth: 0.55, shadowOpacity: 0.25 } },
  { id: 'arrow-down', label: 'Downward arrow', spec: { builder: 'arrow3D', width: 600, height: 640, material: 'polishedDark', color: '#2A0D17', direction: 152, rotY: 0.5, rotX: 0.15, depth: 0.6, length: 3.6, shaft: 0.7, head: 1.75, headLength: 1.35, shadowOpacity: 0.35, lights: { rim: '#FF5733', rimIntensity: 3.2, key: 2.2, env: 1, extra: [{ color: '#FF8A5C', intensity: 2, position: [8, -2, 5] }] } } },
  { id: 'transaction-stack', label: 'Transaction cards', spec: { builder: 'transactionStack', width: 1150, height: 830, count: 7, cardW: 6.2, cardH: 1.62, depth: 0.26, dx: 0.62, dy: 0.98, dz: 0.42, pitch: 0.2, margin: 0.03, materials: ['pearl', 'violet', 'green'] } },
  { id: 'loss-blocks', label: 'Financial blocks', spec: { builder: 'financialBlocks', width: 1140, height: 1270, blockW: 4.5, blockH: 2.3, depth: 1.5, pitch: 0.24, margin: 0.03, offsets: [[0, 0, 0], [1.65, -3.05, 0.9], [3.3, -6.1, 1.8]] } },
  { id: 'diverging-bars', label: 'Diverging bars', spec: { builder: 'divergingBars', width: 1010, height: 960, data: [500, 500, 500, 500, 500, 500, 500, -2000, -2000, -2000], unit: 0.002, barW: 0.74, barD: 0.6, spacing: 1.2, yaw: 0.3, margin: 0.015 } },
  { id: 'ribbon', label: 'Gradient ribbon', spec: { builder: 'gradientRibbon', width: 1250, height: 560, gradient: 'candyChrome', ribbonWidth: 0.85, twist: 1.3, points: [[-6.5, -1.2, 0], [-3.4, 1, 1], [-0.2, -0.9, -0.4], [3.1, 0.8, 0.7], [6.4, -0.6, 0]] } },
  { id: 'ring', label: 'Iridescent ring', spec: { builder: 'iridescentAccent', shape: 'torus', width: 600, height: 600 } },
  { id: 'pill', label: 'Iridescent pill', spec: { builder: 'iridescentAccent', shape: 'pill', width: 500, height: 500, rotX: 0.4, rotY: 0.2, rotZ: -0.9 } },
  { id: 'journal', label: 'Journal illustration', spec: { builder: 'journalIllustration', width: 1100, height: 1000 } },
  { id: 'device', label: 'Device mockup', needsScreen: true, spec: { builder: 'deviceMockup', width: 1040, height: 800, screenAspect: 1.414, rotY: -0.32, rotX: -0.05, rotZ: 0.03, margin: 0.66 } },
];

// Editable parameters per builder: [key, label, type, extra]
export const PARAMS = {
  hero3DNumber: [['text', 'Text', 'text'], ['color', 'Face colour', 'color'], ['sideColor', 'Side colour', 'color']],
  arrow3D: [['direction', 'Direction (°)', 'range', { min: -180, max: 180, step: 1 }], ['gradient', 'Gradient', 'gradient'], ['material', 'Finish', 'select', { options: [['', 'Gradient satin'], ['polishedDark', 'Polished dark']] }], ['color', 'Dark colour', 'color']],
  transactionStack: [['count', 'Cards', 'range', { min: 1, max: 10, step: 1 }]],
  financialBlocks: [['color', 'Block colour', 'color']],
  divergingBars: [['data', 'Values (comma separated)', 'numbers']],
  gradientRibbon: [['gradient', 'Gradient', 'gradient'], ['twist', 'Twist', 'range', { min: 0, max: 4, step: 0.1 }]],
  iridescentAccent: [['shape', 'Shape', 'select', { options: [['torus', 'Ring'], ['pill', 'Pill']] }], ['color', 'Tint', 'color']],
  doomBust: [['turn', 'Look left or right', 'range', { min: -0.8, max: 0.8, step: 0.05 }], ['nod', 'Look up or down', 'range', { min: -0.3, max: 0.3, step: 0.05 }], ['clap', 'Open the clapper', 'range', { min: 0, max: 1, step: 0.05 }]],
  brandMark: [],
  journalIllustration: [],
  deviceMockup: [['screen', 'Screen image', 'media']],
  madeObject: [['text', 'Text', 'text'], ['shape', 'Shape', 'select', { options: OBJECTS.filter(o => !['picture', 'model'].includes(o.id)).map(o => [o.id, o.label]) }], ['color', 'Colour', 'color'], ['finish', 'Finish', 'select', { options: FINISHES.map(f => [f.id, f.label]) }], ['depth', 'Thickness', 'range', { min: 0.02, max: 1, step: 0.01 }], ['round', 'Rounded edges', 'range', { min: 0, max: 1, step: 0.01 }]],
};

export const ENTRANCES = [['none', 'None'], ['pop', 'Pop in'], ['rise', 'Rise up'], ['spin', 'Spin in']];
export const LOOPS = [['none', 'Still'], ['sway', 'Sway'], ['float', 'Float'], ['turntable', 'Turntable']];

export function preset(id) { return id === 'made' ? MADE : id === 'scene' ? SCENE : PRESETS.find(p => p.id === id); }

/** Full builder spec for a preset with user overrides. */
export const ROOM = 2; // how much wider the picture of a freely turning object is
export function specFor(presetId, overrides = {}, { animated = false, room = false } = {}) {
  const p = preset(presetId);
  if (!p) throw new Error(`Unknown 3D component "${presetId}".`);
  if (p === MADE) { const made = clean(overrides); return { ...MADE.spec, ...made, ...frameOf(made), toneMapping: 'neutral', frameScale: room ? 1 / ROOM : 1 }; }
  if (p === SCENE) { const made = cleanScene(overrides); return { ...SCENE.spec, ...made, ...frameOf(made), toneMapping: 'neutral', frameScale: room ? 1 / ROOM : 1 }; }
  const spec = { ...p.spec, toneMapping: 'neutral', ...overrides, frameScale: (animated ? 0.8 : 0.96) / (room ? ROOM : 1) };
  if (spec.material === '') delete spec.material;
  return spec;
}

export function aspect(spec) { return spec.width / spec.height; }

let renderer = null;
function getRenderer() {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
  }
  return renderer;
}

const cache = new Map(); // key → { promise, entry, used }
const MAX_CACHE = 16;
const keyOf = spec => JSON.stringify(spec);

function dispose(entry) {
  entry?.scene.traverse(o => {
    o.geometry?.dispose?.();
    for (const m of [].concat(o.material || [])) { m.map?.dispose?.(); m.dispose?.(); }
  });
}

function evict() {
  if (cache.size <= MAX_CACHE) return;
  const oldest = [...cache.entries()].filter(([, v]) => v.entry).sort((a, b) => a[1].used - b[1].used);
  for (const [k, v] of oldest.slice(0, cache.size - MAX_CACHE)) { dispose(v.entry); cache.delete(k); }
}

async function build(spec) {
  const r = getRenderer();
  const built = await BUILDERS[spec.builder]({ ...spec }, r);
  const { scene, camera, tiltInView } = built;
  // Wrap everything except lights and floor shadows in a pivot at the object's centre so it can animate in place.
  const movers = built.turns || scene.children.filter(o => !o.isLight && o.renderOrder !== -1 && (o.isMesh || o.isGroup));
  const box = new THREE.Box3();
  movers.forEach(o => box.expandByObject(o));
  const center = built.turns ? new THREE.Vector3() : box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const pivot = new THREE.Group(); pivot.rotation.order = 'YXZ'; pivot.position.copy(center); scene.add(pivot);
  for (const o of movers) { scene.remove(o); o.position.sub(center); pivot.add(o); }
  // Leave room in frame for motion.
  const k = spec.frameScale ?? 0.96;
  camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(k, k, 1));
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const out = document.createElement('canvas');
  return { scene, camera, pivot, center, size, out, tiltInView };
}

/** Build (once) the scene for a spec. Resolves when renderFrame can draw it. */
export function prepare(spec) {
  const key = keyOf(spec);
  let item = cache.get(key);
  if (!item) {
    item = { used: performance.now(), entry: null };
    item.promise = build(spec).then(e => { item.entry = e; return e; }, err => { cache.delete(key); throw err; });
    cache.set(key, item);
    evict();
  }
  return item.promise;
}

export function isReady(spec) { return !!cache.get(keyOf(spec))?.entry; }

const easeOut = k => 1 - Math.pow(1 - k, 3);
const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };

function pose(e, t, { entrance = 'none', loop = 'none', turn = null }) {
  let ry = 0, dy = 0, s = 1;
  if (loop === 'sway') ry = 0.32 * Math.sin(2 * Math.PI * t / 4);
  else if (loop === 'float') { dy = e.size.y * 0.05 * Math.sin(2 * Math.PI * t / 3); ry = 0.12 * Math.sin(2 * Math.PI * t / 5); }
  else if (loop === 'turntable') ry = 2 * Math.PI * t / 6;
  const k = Math.min(1, Math.max(0, t / 0.8));
  if (entrance === 'pop') s = Math.max(0.001, easeOutBack(k));
  else if (entrance === 'rise') dy -= e.size.y * 0.35 * (1 - easeOut(k));
  else if (entrance === 'spin') ry -= Math.PI * 0.75 * (1 - easeOut(k));
  e.pivot.rotation.set(turn?.x || 0, ry + (turn?.y || 0), -(turn?.z || 0));
  e.pivot.position.set(e.center.x, e.center.y + dy, e.center.z);
  e.pivot.scale.setScalar(s);
}

/**
 * Render one frame. Returns a 2D canvas (reused per scene: copy or encode it before the next call)
 * or null while the scene is still being built.
 */
export function renderFrame(spec, { t = 0, width = 600, entrance = 'none', loop = 'none', turn = null, supersample = 1 } = {}) {
  const item = cache.get(keyOf(spec));
  if (!item?.entry) return null;
  item.used = performance.now();
  const e = item.entry, r = getRenderer();
  const w = Math.max(2, Math.round(width)), h = Math.max(2, Math.round(width / aspect(spec)));
  pose(e, t, { entrance, loop, turn });
  r.toneMapping = spec.toneMapping === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  r.toneMappingExposure = spec.exposure ?? 1;
  r.setSize(w * supersample, h * supersample, false);
  r.render(e.scene, e.camera);
  if (e.out.width !== w || e.out.height !== h) { e.out.width = w; e.out.height = h; }
  const g = e.out.getContext('2d');
  g.clearRect(0, 0, w, h); g.imageSmoothingQuality = 'high';
  g.drawImage(r.domElement, 0, 0, w, h);
  return e.out;
}

// `passes` are drawn over each other in order: [{ scene, camera, tone }].
function draw(passes, w, h, supersample) {
  const r = getRenderer(), W = Math.round(w * supersample), H = Math.round(h * supersample), el = r.domElement;
  // Resizing the drawing buffer is slow, so a drag reuses one that is slightly larger than needed.
  const bw = Math.ceil(W / 256) * 256, bh = Math.ceil(H / 256) * 256;
  if (el.width !== bw || el.height !== bh) r.setSize(bw, bh, false);
  r.toneMappingExposure = 1; r.setViewport(0, bh - H, W, H); r.autoClear = false; r.clear();
  for (const p of passes) { p.before?.(); r.toneMapping = p.tone; r.clearDepth(); r.render(p.scene, p.camera); p.after?.(); }
  r.autoClear = true; r.setViewport(0, 0, bw, bh);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(el, 0, 0, W, H, 0, 0, w, h); return out;
}

const PAD = 1.6; // room around a component so no angle is cut off
const toneOf = spec => (spec.toneMapping === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping);

/** Draw pass for a 3D component posed by `matrix`, its picture scaled and moved to `view` in clip space. */
function componentPass(spec, matrix, { sx, sy, x, y }, opacity = 1) {
  const item = cache.get(keyOf(spec)), e = item?.entry; if (!e) return null; item.used = performance.now();
  const flat = e.camera.projectionMatrix.clone(), faded = [];
  return { scene: e.scene, camera: e.camera, tone: toneOf(spec),
    before() {
      pose(e, 0, {}); e.pivot.quaternion.setFromRotationMatrix(matrix);
      if (e.tiltInView) e.pivot.quaternion.premultiply(e.camera.quaternion).multiply(e.camera.quaternion.clone().invert()); // turn it as seen, whatever the camera angle
      e.camera.projectionMatrix.premultiply(new THREE.Matrix4().makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeScale(sx, sy, 1))); e.camera.projectionMatrixInverse.copy(e.camera.projectionMatrix).invert();
      if (opacity < 1) e.scene.traverse(o => { for (const m of [].concat(o.material || [])) { faded.push([m, m.opacity, m.transparent]); m.opacity *= opacity; m.transparent = true; m.needsUpdate = true; } });
    },
    after() { e.camera.projectionMatrix.copy(flat); e.camera.projectionMatrixInverse.copy(flat).invert(); e.pivot.rotation.set(0, 0, 0); for (const [m, o, t] of faded) { m.opacity = o; m.transparent = t; m.needsUpdate = true; } } };
}
const fitted = (spec, { w, h }) => { const a = aspect(spec), iw = Math.min(w, h * a); return [iw, iw / a]; };
function picture(passes, box, { maxSize = 1500, supersample = 2 } = {}) {
  const k = Math.min(2, maxSize / Math.max(box.w, box.h));
  return { canvas: draw(passes, Math.max(2, Math.round(box.w * k)), Math.max(2, Math.round(box.h * k)), supersample), box };
}

/**
 * A 3D component turned by the poster editor's tilt, drawn with extra room around the layer.
 * Call prepare(spec) first. `box` is where the picture goes, in layer pixels.
 */
export function tiltComponent(spec, layer, quality) {
  const [iw, ih] = fitted(spec, layer), least = Math.max(iw, ih) * 1.25, bw = Math.max(iw * PAD, least), bh = Math.max(ih * PAD, least);
  const pass = componentPass(spec, tiltMatrix(layer), { sx: iw / bw, sy: ih / bh, x: 0, y: 0 });
  return pass && picture([pass], { x: (layer.w - bw) / 2, y: (layer.h - bh) / 2, w: bw, h: bh }, quality);
}

/** A renderer for a visible canvas, set up exactly like the one that makes the final pictures. */
export function viewer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping; r.setClearColor(0x000000, 0); return r;
}

/** Trace flat artwork into a solid (see cutout.js). Returns null if there is nothing to extrude. */
export const traceArtwork = trace;
export function buildSolid(art, size) { return extrude(art, size, getRenderer()); }
export const disposeSolid = dispose;
/**
 * A tilted solid together with the things lying on it, in one perspective and painted in layer order.
 * riders: [{ layer, place: { x, y, turn }, raise, solid } or { layer, place, raise, spec }].
 */
export function tiltSolid(solid, layer, riders = [], quality) {
  const items = [{ solid, layer, matrix: tiltMatrix(layer), opacity: 1 }, ...riders.map(r => ({ ...r, matrix: ridingMatrix(layer, r.layer, r.place, r.raise), opacity: r.layer.opacity ?? 1 }))];
  const { camera, P, box } = aim(items.map(i => {
    if (i.solid) return { ...i.solid.bounds, thickness: i.solid.thickness, matrix: i.matrix };
    const [iw, ih] = fitted(i.spec, i.layer), half = Math.max(iw, ih) * PAD / 2; return { x0: -half, x1: half, y0: -half, y1: half, thickness: 0, matrix: i.matrix };
  }), layer);
  const passes = items.map(i => {
    if (i.solid) return { scene: i.solid.scene, camera, tone: THREE.NeutralToneMapping, before: () => poseSolid(i.solid, i.matrix, i.opacity) };
    const [iw, ih] = fitted(i.spec, i.layer), c = new THREE.Vector3().setFromMatrixPosition(i.matrix), k = P / Math.max(P * 0.12, P - c.z);
    return componentPass(i.spec, i.matrix, { sx: iw * k / box.w, sy: ih * k / box.h, x: 2 * (c.x * k + layer.w / 2 - box.x) / box.w - 1, y: 1 - 2 * (layer.h / 2 - c.y * k - box.y) / box.h }, i.opacity);
  }).filter(Boolean);
  return picture(passes, box, quality);
}

/** The part of a square picture that is not empty, so the layer fits the object. */
function trim(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = c.width; let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 1) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw Error('Nothing is visible. Zoom out or turn up the lights.');
  const pad = n * 0.012, X = Math.max(0, x0 - pad), Y = Math.max(0, y0 - pad), r = v => Math.round(v / n * 1e4) / 1e4; return { x: r(X), y: r(Y), w: r(Math.min(n, x1 + 1 + pad) - X), h: r(Math.min(n, y1 + 1 + pad) - Y) };
}
/** An object from the 3D maker as a poster layer. `frame` is the size of the maker's square view on the poster. */
export async function bakeObject(raw, frame) {
  const params = clean(raw); delete params.crop; const whole = specFor('made', params); await prepare(whole); params.crop = trim(renderFrame(whole, { width: 500 }));
  const w = Math.max(8, Math.round(frame * params.crop.w)), h = Math.max(8, Math.round(frame * params.crop.h)), spec = specFor('made', params); await prepare(spec);
  return { params, w, h, src: renderFrame(spec, { width: Math.max(60, Math.min(2000, Math.round(w * 1.7))), supersample: 2 }).toDataURL('image/webp', 0.94) };
}
/** A scene from the scene editor as a poster layer, seen from the camera it was left at. */
export async function bakeScene(raw, frame) {
  const params = cleanScene(raw); delete params.crop; const whole = specFor('scene', params); await prepare(whole); params.crop = trim(renderFrame(whole, { width: 500 }));
  const w = Math.max(8, Math.round(frame * params.crop.w)), h = Math.max(8, Math.round(frame * params.crop.h)), spec = specFor('scene', params); await prepare(spec);
  return { params, w, h, src: renderFrame(spec, { width: Math.max(60, Math.min(2000, Math.round(w * 1.7))), supersample: 2 }).toDataURL('image/webp', 0.94) };
}
/** A 3D file the user picked, packed for a poster. The readers are only loaded when needed. */
export async function modelFromFile(file) { const F = await import('./model-file.js'); return (await F.packModel(await F.readModel(await file.arrayBuffer(), file.name))).model; }
/** A picture small enough to keep inside a poster. */
export function smallPicture(im) {
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.92);
}

/** Convenience: build if needed and return a PNG data URL of a still frame. */
export async function stillPng(spec, width, opts = {}) {
  await prepare(spec);
  return renderFrame(spec, { ...opts, width, supersample: opts.supersample ?? 2 }).toDataURL('image/png');
}
