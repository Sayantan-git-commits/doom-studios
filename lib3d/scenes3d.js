// Doom Studios 3D component library (shared by the poster and video editors).
// Originally built for the Trading Paradox carousel (scratch/trading-paradox/scenes3d.js).
// Every builder returns { scene, camera, anchors? } for a transparent render. Parameters are plain JSON.
// Pages that import this module need an import map:
//   {"imports":{"three":"<studio>/lib3d/vendor/three/build/three.module.js","three/addons/":"<studio>/lib3d/vendor/three/examples/jsm/"}}
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';

export const DEFAULT_FONT = new URL('./fonts/SpaceGrotesk-Bold.ttf', import.meta.url).href;

export const GRADIENTS = {
  auroraViolet: ['#3521A8', '#6536FF', '#DB9CFF'],
  liquidLime: ['#3B9D42', '#B6FF3B', '#E9FFA8'],
  solarCoral: ['#B91D47', '#FF5733', '#FFBC82'],
  oceanGlass: ['#0045C7', '#00B5E8', '#A5F5FF'],
  candyChrome: ['#7135D5', '#FF429D', '#FFC2E5'],
  goldenSilk: ['#D67B0B', '#FFC83D', '#FFF2AF'],
  obsidianMesh: ['#0B0B16', '#22203C', '#372164']
};

// Consistent campaign lighting: key upper-left, neutral fill, cool rim, soft env.
export function studioLights(scene, renderer, { rim = '#8C6BFF', rimIntensity = 1.6, key = 2.4, fill = 0.55, env = 0.85, extra = [] } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  scene.environmentIntensity = env;
  const k = new THREE.DirectionalLight('#ffffff', key); k.position.set(-6, 9, 7); scene.add(k);
  const f = new THREE.DirectionalLight('#f3f0ff', fill); f.position.set(7, 1.5, 6); scene.add(f);
  const r = new THREE.DirectionalLight(rim, rimIntensity); r.position.set(5, 4, -7); scene.add(r);
  for (const e of extra) { const l = new THREE.DirectionalLight(e.color, e.intensity); l.position.set(...e.position); scene.add(l); }
  scene.add(new THREE.AmbientLight('#ffffff', 0.12));
}

export function gradientTexture(stops, { vertical = true, size = 512, angleStops } = {}) {
  const c = document.createElement('canvas'); c.width = vertical ? 8 : size; c.height = vertical ? size : 8;
  const g = c.getContext('2d');
  // Vertical: stops[0] at bottom (v=0) to stops[last] at top (v=1), matching UVs.
  const grad = vertical ? g.createLinearGradient(0, size, 0, 0) : g.createLinearGradient(0, 0, size, 0);
  const st = angleStops || stops.map((s, i) => [i / (stops.length - 1), s]);
  for (const [o, s] of st) grad.addColorStop(o, s);
  g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function satin(color, o = {}) {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0.12, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.16, ...o });
}

function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(0.45, 'rgba(0,0,0,0.22)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); return t;
}
// Restrained contact shadow: a blurred ellipse on an invisible floor.
export function contactShadow(scene, { x = 0, y = 0, z = 0, w = 6, d = 2, opacity = 0.35, color = '#000000' } = {}) {
  const m = new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity, depthWrite: false, color, toneMapped: false });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.renderOrder = -1; scene.add(p); return p;
}

let fontCache = {};
export async function loadFont(url) {
  if (!fontCache[url]) fontCache[url] = new Promise((res, rej) => new TTFLoader().load(url, json => res(new Font(json)), undefined, rej));
  return fontCache[url];
}

// Tight framing: project every vertex and rescale/recenter the projection so the
// object fills the frame with a fixed pixel padding fraction.
export function tightFrame(camera, object, pad = 0.04) {
  object.updateMatrixWorld(true); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity; const v = new THREE.Vector3();
  object.traverse(o => { if (!o.isMesh || o.userData.noFrame) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i += 1) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); } });
  const s = (2 - 2 * pad) / Math.max(maxX - minX, maxY - minY) ; const sx = (2 - 2 * pad) / (maxX - minX), sy = (2 - 2 * pad) / (maxY - minY); const k = Math.min(sx, sy);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const M = new THREE.Matrix4().makeTranslation(-cx * k, -cy * k, 0).multiply(new THREE.Matrix4().makeScale(k, k, 1));
  camera.projectionMatrix.premultiply(M); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function fitPerspective(camera, object, margin = 1.08) {
  const box = new THREE.Box3().setFromObject(object); const sphere = box.getBoundingSphere(new THREE.Sphere());
  const fov = THREE.MathUtils.degToRad(camera.fov); const dist = sphere.radius * margin / Math.sin(Math.min(fov, fov * camera.aspect) / 2);
  const dir = camera.position.clone().sub(sphere.center).normalize(); camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = dist / 50; camera.far = dist * 50; camera.lookAt(sphere.center); camera.updateProjectionMatrix();
}

// ---------- Hero3DNumber ----------
export async function hero3DNumber(p, renderer) {
  const font = await loadFont(p.font || DEFAULT_FONT);
  const scene = new THREE.Scene(); studioLights(scene, renderer, p.lights);
  const geo = new TextGeometry(p.text || '70%', { font, size: 1, depth: p.depth ?? 0.34, curveSegments: 18, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.032, bevelOffset: 0, bevelSegments: 10 });
  geo.computeBoundingBox(); geo.center();
  const face = satin(p.color || '#B6FF3B', p.face || {});
  const side = satin(p.sideColor || '#62B82C', { roughness: 0.38, ...(p.side || {}) });
  const mesh = new THREE.Mesh(geo, [face, side]);
  mesh.rotation.set(p.rotX ?? -0.1, p.rotY ?? -0.42, p.rotZ ?? 0.05); scene.add(mesh);
  const bb = new THREE.Box3().setFromObject(mesh);
  contactShadow(scene, { y: bb.min.y - 0.18, w: (bb.max.x - bb.min.x) * 1.05, d: 0.9, opacity: p.shadowOpacity ?? 0.42 });
  const camera = new THREE.PerspectiveCamera(p.fov ?? 38, p.width / p.height, 0.1, 100);
  camera.position.set(p.camX ?? 0.6, p.camY ?? 0.9, 6); fitPerspective(camera, mesh, 1.1); tightFrame(camera, mesh, p.pad ?? 0.05);
  return { scene, camera };
}

// ---------- FloatingTransactionCard stack (layered platform) ----------
export function transactionStack(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#ffffff', rimIntensity: 0.9, key: 2.2, fill: 0.7, env: 0.95 });
  const n = p.count ?? 7, W = p.cardW ?? 6.2, H = p.cardH ?? 1.6, D = p.depth ?? 0.26;
  const dx = p.dx ?? 0.62, dy = p.dy ?? 1.0, dz = p.dz ?? 0.42;
  const mats = {
    pearl: () => new THREE.MeshPhysicalMaterial({ color: '#F6F4FB', metalness: 0.02, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color('#D8CEFF') }),
    violet: () => new THREE.MeshPhysicalMaterial({ map: gradientTexture(GRADIENTS.auroraViolet, { vertical: false }), metalness: 0.14, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.14 }),
    green: () => new THREE.MeshPhysicalMaterial({ color: '#0E5A33', metalness: 0.55, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 })
  };
  const order = p.materials || ['pearl', 'violet', 'green'];
  const group = new THREE.Group(); const cards = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 6, 0.16), mats[order[i % order.length]]());
    m.position.set(i * dx, -i * dy, i * dz); group.add(m); cards.push(m);
  }
  scene.add(group);
  const bb = new THREE.Box3().setFromObject(group);
  contactShadow(scene, { x: (bb.min.x + bb.max.x) / 2 + 0.3, y: bb.min.y - 0.25, z: (n - 1) * dz, w: W * 1.5, d: 1.6, opacity: 0.28, color: '#15360a' });
  const camera = orthoFit(group, p, bb);
  const anchors = () => cards.map((m, i) => {
    const fz = m.position.z + D / 2;
    return { index: i, material: order[i % order.length], topLeft: project(new THREE.Vector3(m.position.x - W / 2, m.position.y + H / 2, fz), camera, p), bottomRight: project(new THREE.Vector3(m.position.x + W / 2, m.position.y - H / 2, fz), camera, p),
      visibleBottom: i < n - 1 ? project(new THREE.Vector3(m.position.x, cards[i + 1].position.y + H / 2, cards[i + 1].position.z + D / 2), camera, p)[1] : null };
  });
  return { scene, camera, anchors };
}

function orthoFit(object, p, bb = new THREE.Box3().setFromObject(object)) {
  const pitch = p.pitch ?? 0.16, yaw = p.yaw ?? 0;
  const center = bb.getCenter(new THREE.Vector3());
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  camera.position.copy(center).addScaledVector(dir, 50); camera.lookAt(center); camera.updateMatrixWorld();
  // Fit all 8 box corners in view space with a margin.
  const pts = []; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity; for (const v of pts) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
  const m = p.margin ?? 0.06; const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  let hw = (maxX - minX) / 2 * (1 + m), hh = (maxY - minY) / 2 * (1 + m); const aspect = p.width / p.height;
  if (hw / hh > aspect) hh = hw / aspect; else hw = hh * aspect;
  camera.left = cx - hw; camera.right = cx + hw; camera.top = cy + hh; camera.bottom = cy - hh; camera.updateProjectionMatrix();
  return camera;
}

function project(v, camera, p) {
  const q = v.clone().project(camera); return [Math.round((q.x + 1) / 2 * p.width * 10) / 10, Math.round((1 - q.y) / 2 * p.height * 10) / 10];
}

// ---------- UpwardArrow3D / DownwardArrow3D ----------
function arrowShape(len = 3.2, shaft = 0.62, head = 1.55, headLen = 1.25) {
  const s = new THREE.Shape(); const h = shaft / 2;
  s.moveTo(-h, 0); s.lineTo(-h, len - headLen); s.lineTo(-head / 2, len - headLen); s.lineTo(0, len); s.lineTo(head / 2, len - headLen); s.lineTo(h, len - headLen); s.lineTo(h, 0); s.closePath();
  return s;
}
export function arrow3D(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, p.lights || {});
  const geo = new THREE.ExtrudeGeometry(arrowShape(p.length, p.shaft, p.head, p.headLength), { depth: p.depth ?? 0.5, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.08, bevelSegments: 10, curveSegments: 8 });
  geo.center();
  let mat;
  if (p.material === 'polishedDark') mat = new THREE.MeshPhysicalMaterial({ color: p.color || '#2A0D17', metalness: 0.85, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.1 });
  else if (p.gradient) mat = new THREE.MeshPhysicalMaterial({ map: gradientTexture(GRADIENTS[p.gradient]), metalness: 0.12, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12 });
  else mat = satin(p.color || '#6536FF');
  const mesh = new THREE.Mesh(geo, mat);
  // Point the arrow: direction angle in degrees on the picture plane (0 = up, clockwise positive).
  const g = new THREE.Group(); mesh.rotation.z = -THREE.MathUtils.degToRad(p.direction ?? 40); g.add(mesh);
  g.rotation.set(p.rotX ?? 0.18, p.rotY ?? -0.5, 0); scene.add(g);
  const bb = new THREE.Box3().setFromObject(g);
  if (p.shadow !== false) contactShadow(scene, { x: (bb.min.x + bb.max.x) / 2, y: bb.min.y - 0.3, w: (bb.max.x - bb.min.x) * 0.9, d: 1.0, opacity: p.shadowOpacity ?? 0.3 });
  const camera = new THREE.PerspectiveCamera(p.fov ?? 38, p.width / p.height, 0.1, 100); camera.position.set(0.3, 0.6, 6); fitPerspective(camera, g, p.margin ?? 0.92);
  return { scene, camera };
}

// ---------- BevelledFinancialBlock (heavy loss blocks) ----------
export function financialBlocks(p, renderer) {
  const scene = new THREE.Scene();
  studioLights(scene, renderer, { rim: '#FF5733', rimIntensity: 3.2, key: 1.9, fill: 0.35, env: 0.7, extra: [{ color: '#FF7A4D', intensity: 2.4, position: [9, -3, 4] }, { color: '#FFB08A', intensity: 1.1, position: [-8, -2, 3] }] });
  const W = p.blockW ?? 4.6, H = p.blockH ?? 2.3, D = p.depth ?? 1.5; const blocks = [];
  const group = new THREE.Group();
  const mat = () => new THREE.MeshPhysicalMaterial({ color: p.color || '#3A0B1D', metalness: 0.38, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  (p.offsets || [[0, 0, 0], [2.3, -2.95, 0.8], [4.6, -5.9, 1.6]]).forEach(o => { const m = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 8, 0.22), mat()); m.position.set(...o); group.add(m); blocks.push(m); });
  scene.add(group);
  const bb = new THREE.Box3().setFromObject(group);
  blocks.forEach(b => contactShadow(scene, { x: b.position.x + 0.2, y: b.position.y - H / 2 - 0.05, z: b.position.z, w: W * 1.25, d: D * 1.5, opacity: 0.5, color: '#2a0010' }));
  const camera = orthoFit(group, p, bb);
  const anchors = () => blocks.map((m, i) => ({ index: i, topLeft: project(new THREE.Vector3(m.position.x - W / 2, m.position.y + H / 2, m.position.z + D / 2), camera, p), bottomRight: project(new THREE.Vector3(m.position.x + W / 2, m.position.y - H / 2, m.position.z + D / 2), camera, p) }));
  return { scene, camera, anchors };
}

// ---------- DivergingBarChart (3D, orthographic, exact heights) ----------
export function divergingBars(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#00D4FF', rimIntensity: 1.2, key: 2.1, fill: 0.7, env: 0.9 });
  const unit = p.unit ?? 1 / 500, w = p.barW ?? 0.78, d = p.barD ?? 0.78, pitchX = p.spacing ?? 1.25; const bars = [];
  const group = new THREE.Group();
  p.data.forEach((v, i) => {
    const h = Math.abs(v) * unit; const pos = v >= 0;
    const tex = gradientTexture(pos ? GRADIENTS.liquidLime : [...GRADIENTS.solarCoral].reverse().reverse(), { angleStops: pos ? [[0, '#3B9D42'], [0.55, '#B6FF3B'], [1, '#E9FFA8']] : [[0, '#B91D47'], [0.6, '#FF5733'], [1, '#FFBC82']] });
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(0.07, h / 4)), new THREE.MeshPhysicalMaterial({ map: tex, metalness: 0.1, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 }));
    m.position.set(i * pitchX, pos ? h / 2 : -h / 2, 0); group.add(m); bars.push({ m, h, v });
  });
  scene.add(group);
  const camera = orthoFit(group, { ...p, pitch: 0, yaw: p.yaw ?? 0.32 });
  const anchors = () => bars.map(({ m, h, v }, i) => {
    const fz = d / 2; const x0 = m.position.x - w / 2, x1 = m.position.x + w / 2;
    const top = v >= 0 ? h : 0, bottom = v >= 0 ? 0 : -h;
    return { index: i, value: v, frontTopLeft: project(new THREE.Vector3(x0, top, fz), camera, p), frontBottomRight: project(new THREE.Vector3(x1, bottom, fz), camera, p), backTopRight: project(new THREE.Vector3(x1, top, -d / 2), camera, p) };
  });
  return { scene, camera, anchors };
}

// ---------- DeviceMockup3D ----------
export async function deviceMockup(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#8C6BFF', rimIntensity: 1.4, key: 2.0, fill: 0.6, env: 1.0 });
  const tex = await new THREE.TextureLoader().loadAsync(p.screen); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const sw = p.screenW ?? 10, sh = sw / (p.screenAspect ?? 1.414), bez = p.bezel ?? 0.36;
  const body = new THREE.Mesh(new RoundedBoxGeometry(sw + bez * 2, sh + bez * 2, 0.42, 10, 0.5), new THREE.MeshPhysicalMaterial({ color: '#3A3A4A', metalness: 0.9, roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.2 }));
  const glassBlack = new THREE.Mesh(new RoundedBoxGeometry(sw + bez * 1.6, sh + bez * 1.6, 0.02, 6, 0.36), new THREE.MeshPhysicalMaterial({ color: '#07070c', roughness: 0.08, metalness: 0, clearcoat: 1 }));
  glassBlack.position.z = 0.215;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.z = 0.228;
  // Subtle glass reflection gradient over the screen.
  const sheenC = document.createElement('canvas'); sheenC.width = 512; sheenC.height = 512; const sg = sheenC.getContext('2d');
  const lg = sg.createLinearGradient(0, 0, 512, 512); lg.addColorStop(0, 'rgba(255,255,255,0.10)'); lg.addColorStop(0.38, 'rgba(255,255,255,0.03)'); lg.addColorStop(0.39, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); sg.fillStyle = lg; sg.fillRect(0, 0, 512, 512);
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sheenC), transparent: true, toneMapped: false, depthWrite: false }));
  sheen.position.z = 0.232;
  const g = new THREE.Group(); g.add(body, glassBlack, screen, sheen);
  g.rotation.set(p.rotX ?? -0.06, p.rotY ?? -0.3, p.rotZ ?? 0.035); scene.add(g);
  const bb = new THREE.Box3().setFromObject(g);
  contactShadow(scene, { x: 0, y: bb.min.y - 0.35, w: (sw + 1) * 1.05, d: 2.2, opacity: 0.3, color: '#2b1a66' });
  const camera = new THREE.PerspectiveCamera(p.fov ?? 35, p.width / p.height, 0.1, 100); camera.position.set(0, 0.5, 10); fitPerspective(camera, g, p.margin ?? 0.78);
  return { scene, camera };
}

// ---------- GradientRibbon3D ----------
export function gradientRibbon(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#FF429D', rimIntensity: 1.4, env: 1 });
  const pts = (p.points || [[-6, -1.5, 0], [-3, 1.2, 1], [0, -0.6, -0.5], [3, 1.4, 0.6], [6, -0.4, 0]]).map(a => new THREE.Vector3(...a));
  const curve = new THREE.CatmullRomCurve3(pts);
  // Flat ribbon: sweep a thin rectangle with a slow twist.
  const seg = 400, width = p.ribbonWidth ?? 0.9, pos = [], uv = [], idx = [];
  const frames = curve.computeFrenetFrames(seg, false);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), n = frames.normals[i].clone(), b = frames.binormals[i].clone();
    const tw = t * Math.PI * (p.twist ?? 1.2); const dir = n.multiplyScalar(Math.cos(tw)).add(b.multiplyScalar(Math.sin(tw))).multiplyScalar(width / 2);
    pos.push(c.x + dir.x, c.y + dir.y, c.z + dir.z, c.x - dir.x, c.y - dir.y, c.z - dir.z); uv.push(t, 0, t, 1);
    if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: gradientTexture(GRADIENTS[p.gradient || 'candyChrome'], { vertical: false, size: 1024 }), side: THREE.DoubleSide, metalness: 0.25, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.35 }));
  scene.add(mesh);
  const camera = new THREE.PerspectiveCamera(p.fov ?? 36, p.width / p.height, 0.1, 100); camera.position.set(0, 0.4, 10); fitPerspective(camera, mesh, p.margin ?? 0.7);
  return { scene, camera };
}

// ---------- IridescentAccentShape ----------
export function iridescentAccent(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#00D4FF', rimIntensity: 1.5, env: 1.1 });
  const geo = p.shape === 'pill' ? new THREE.CapsuleGeometry(0.6, 1.6, 16, 48) : new THREE.TorusGeometry(1, 0.36, 64, 160);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: p.color || '#D8CEFF', metalness: 0.2, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 800] }));
  mesh.rotation.set(p.rotX ?? 0.9, p.rotY ?? 0.35, p.rotZ ?? 0.4); scene.add(mesh);
  const camera = new THREE.PerspectiveCamera(36, p.width / p.height, 0.1, 100); camera.position.set(0, 0, 6); fitPerspective(camera, mesh, 0.82);
  return { scene, camera };
}

// ---------- JournalIllustration3D (abstract journal: notebook, slips, calendar block, mini chart) ----------
// Fallback product illustration for when no authentic screenshot is available. Generic objects only.
export function journalIllustration(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#00D4FF', rimIntensity: 1.4, key: 2.3, fill: 0.7, env: 1.0 });
  const g = new THREE.Group();
  const aurora = () => new THREE.MeshPhysicalMaterial({ map: gradientTexture(GRADIENTS.auroraViolet), metalness: 0.12, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12 });
  const ocean = () => new THREE.MeshPhysicalMaterial({ map: gradientTexture(GRADIENTS.oceanGlass, { vertical: false }), metalness: 0.08, roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  const pearl = () => satin('#F6F4FB', { roughness: 0.42, clearcoat: 0.5 });
  // notebook: cover + page block + spine
  const cover = new THREE.Mesh(new RoundedBoxGeometry(3.6, 4.6, 0.22, 6, 0.18), aurora()); cover.position.set(0, 0, 0.42); g.add(cover);
  const pages = new THREE.Mesh(new RoundedBoxGeometry(3.45, 4.45, 0.42, 4, 0.08), pearl()); pages.position.set(0.06, -0.02, 0.12); g.add(pages);
  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.34, 4.6, 0.7, 4, 0.14), satin('#2A1A7A', { roughness: 0.35 })); spine.position.set(-1.72, 0, 0.2); g.add(spine);
  // ruled lines embossed on the cover
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new RoundedBoxGeometry(2.2 - (i === 0 ? 0 : 0.5), 0.09, 0.04, 2, 0.03), pearl()); l.position.set(-0.2 + (i === 0 ? 0.25 : 0), 1.4 - i * 0.42, 0.55); g.add(l); }
  // floating transaction slips
  const slips = [[2.3, 1.5, 1.2, 0.18], [2.6, 0.2, 1.7, -0.12], [2.2, -1.1, 1.0, 0.1]];
  slips.forEach(([x, y, z, rz]) => { const s = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.62, 0.12, 4, 0.1), ocean()); s.position.set(x, y, z); s.rotation.set(0.1, -0.35, rz); g.add(s);
    const bar = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.1, 0.03, 2, 0.03), pearl()); bar.position.set(x - 0.2, y + 0.08, z + 0.08); bar.rotation.copy(s.rotation); g.add(bar); });
  // calendar date block
  const cal = new THREE.Group();
  const calBody = new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.25, 0.7, 5, 0.14), pearl()); cal.add(calBody);
  const calTop = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.34, 0.72, 5, 0.12), satin('#FF429D')); calTop.position.y = 0.46; cal.add(calTop);
  cal.position.set(-2.4, -1.75, 1.1); cal.rotation.set(0.15, 0.4, -0.06); g.add(cal);
  // compact chart on a stand
  const chart = new THREE.Group(); const base = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.12, 0.8, 3, 0.05), satin('#2A1A7A')); chart.add(base);
  [0.5, 0.85, 0.65, 1.15].forEach((h, i) => { const b = new THREE.Mesh(new RoundedBoxGeometry(0.24, h, 0.24, 3, 0.05), i === 3 ? satin('#B6FF3B') : ocean()); b.position.set(-0.5 + i * 0.33, h / 2 + 0.06, 0); chart.add(b); });
  chart.position.set(-2.3, 1.6, 1.0); chart.rotation.set(0.25, 0.5, 0); g.add(chart);
  g.rotation.set(p.rotX ?? -0.12, p.rotY ?? -0.38, p.rotZ ?? 0.03); scene.add(g);
  const bb = new THREE.Box3().setFromObject(g);
  contactShadow(scene, { x: 0, y: bb.min.y - 0.3, w: (bb.max.x - bb.min.x) * 0.95, d: 1.8, opacity: 0.28, color: '#2b1a66' });
  const camera = new THREE.PerspectiveCamera(p.fov ?? 38, p.width / p.height, 0.1, 100); camera.position.set(0.6, 0.8, 12); fitPerspective(camera, g, p.margin ?? 0.8);
  return { scene, camera };
}

export const BUILDERS = { hero3DNumber, transactionStack, arrow3D, financialBlocks, divergingBars, deviceMockup, gradientRibbon, iridescentAccent, journalIllustration };
