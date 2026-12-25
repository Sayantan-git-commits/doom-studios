// The 3D maker's engine: one object, a finish, a camera that orbits it and three lights that can be placed anywhere.
// Everything is described by plain JSON (see DEFAULTS), so an object can be saved in a poster, tilted there and edited again.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { gradientTexture, loadFont, contactShadow } from './scenes3d.js';
import { brandMark } from './doom.js';
import { trace, extrude } from './cutout.js';

// id, label, which settings apply: t text, d thickness, r rounded edges, c colour, s separate side colour
export const OBJECTS = [
  ['text', 'Text', 'tdrcs'], ['picture', 'Picture', 'd'], ['logo', 'Logo', 'd'], ['cube', 'Box', 'drc'],
  ['ball', 'Ball', 'c'], ['cylinder', 'Cylinder', 'drc'], ['cone', 'Cone', 'rc'], ['pyramid', 'Pyramid', 'rc'],
  ['ring', 'Ring', 'dc'], ['pill', 'Pill', 'c'], ['gem', 'Gem', 'c'], ['star', 'Star', 'drcs'],
  ['heart', 'Heart', 'drcs'], ['arrow', 'Arrow', 'drcs'], ['bolt', 'Bolt', 'drcs'], ['check', 'Tick', 'drcs'], ['model', '3D file', 'm']
].map(([id, label, uses]) => ({ id, label, uses }));
const font = f => new URL(f, import.meta.url).href;
export const FONTS = [
  ['space', 'Space Grotesk', font('./fonts/SpaceGrotesk-Bold.ttf')], ['poppins', 'Poppins', font('../fonts/Poppins-Bold.ttf')],
  ['black', 'Archivo Black', font('../fonts/ArchivoBlack-Regular.ttf')], ['impact', 'Anton', font('../fonts/StudioHeadline.ttf')],
  ['georgia', 'Gelasio', font('../fonts/Gelasio-Bold.ttf')], ['caveat', 'Caveat', font('../fonts/Caveat-Bold.ttf')], ['dancing', 'Dancing Script', font('../fonts/DancingScript-Bold.ttf')]
].map(([id, label, url]) => ({ id, label, url }));
export const FINISHES = [
  { id: 'matte', label: 'Matte', m: { roughness: 0.88, metalness: 0, clearcoat: 0 } },
  { id: 'satin', label: 'Satin', m: { roughness: 0.44, metalness: 0.08, clearcoat: 0.35 } },
  { id: 'glossy', label: 'Glossy', m: { roughness: 0.22, metalness: 0.05, clearcoat: 1 } },
  { id: 'metal', label: 'Metal', m: { roughness: 0.2, metalness: 1, clearcoat: 0.2 } },
  { id: 'glass', label: 'Glass', m: { roughness: 0.05, metalness: 0, clearcoat: 1 }, see: 0.42 },
  { id: 'glow', label: 'Glow', m: { roughness: 0.5, metalness: 0, clearcoat: 0 }, glow: 1.15 }
];
export const ORIGINAL = { id: 'original', label: 'Original' }; // 3D files can keep their own materials
export const VIEWS = [
  { id: 'front', label: 'Front', c: { yaw: 0, pitch: 0, roll: 0, fov: 30 } }, { id: 'left', label: 'Left', c: { yaw: -35, pitch: 14, roll: 0, fov: 30 } },
  { id: 'right', label: 'Right', c: { yaw: 35, pitch: 14, roll: 0, fov: 30 } }, { id: 'above', label: 'Above', c: { yaw: -25, pitch: 50, roll: 0, fov: 30 } },
  { id: 'hero', label: 'Hero', c: { yaw: -28, pitch: -18, roll: 0, fov: 62 } }, { id: 'iso', label: 'Isometric', c: { yaw: -45, pitch: 35, roll: 0, fov: 12 } }
];
const L = (x, y, power, color = '#ffffff') => ({ x, y, power, color });
export const LIGHT_SETS = [
  { id: 'studio', label: 'Studio', l: { main: L(-0.5, 0.6, 2.1), fill: L(0.75, 0.1, 0.5), back: L(0.6, 0.55, 1.8, '#b9a6ff') }, reflections: 0.65 },
  { id: 'soft', label: 'Soft', l: { main: L(-0.25, 0.55, 1.5), fill: L(0.55, 0.2, 1.2), back: L(0, 0.7, 0.6) }, reflections: 1.1 },
  { id: 'dramatic', label: 'Dramatic', l: { main: L(-0.85, 0.35, 4), fill: L(0.7, -0.1, 0.05), back: L(0.8, 0.3, 3) }, reflections: 0.18 },
  { id: 'neon', label: 'Neon', l: { main: L(-0.8, 0.2, 3.4, '#ff6a2b'), fill: L(0.85, -0.1, 2.6, '#5b5bff'), back: L(0.1, 0.85, 3, '#ff4fd8') }, reflections: 0.35 },
  { id: 'sunset', label: 'Sunset', l: { main: L(-0.8, 0.25, 3.2, '#ffb066'), fill: L(0.6, 0.3, 0.7, '#8fa8ff'), back: L(0.7, 0.2, 2.6, '#ff7a59') }, reflections: 0.5 }
];
export const DEFAULTS = {
  shape: 'text', text: '3D', font: 'space', depth: 0.45, round: 0.45, color: '#ff914d', color2: '', side: '', finish: 'glossy',
  camera: { yaw: -28, pitch: 12, roll: 0, fov: 30, zoom: 1 }, lights: LIGHT_SETS[0].l, reflections: LIGHT_SETS[0].reflections, shadow: 0.45
};

const num = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d);
const hex = (v, d) => (/^#[a-f\d]{6}$/i.test(v) ? v.toLowerCase() : d);
const one = (v, list, d) => (list.some(o => o.id === v) ? v : d);
/** A complete, safe description from anything (saved projects are not trusted). */
export function clean(p = {}) {
  const D = DEFAULTS, c = p.camera || {}, out = {
    shape: one(p.shape, OBJECTS, D.shape), text: String(p.text ?? D.text).slice(0, 40), font: one(p.font, FONTS, D.font), depth: num(p.depth, 0.02, 1, D.depth), round: num(p.round, 0, 1, D.round),
    color: hex(p.color, D.color), color2: hex(p.color2, ''), side: hex(p.side, ''), finish: p.shape === 'model' ? one(p.finish, [...FINISHES, ORIGINAL], ORIGINAL.id) : one(p.finish, FINISHES, D.finish),
    camera: { yaw: num(c.yaw, -180, 180, D.camera.yaw), pitch: num(c.pitch, -85, 85, D.camera.pitch), roll: num(c.roll, -180, 180, 0), fov: num(c.fov, 8, 85, 30), zoom: num(c.zoom, 0.4, 3, 1) },
    lights: {}, reflections: num(p.reflections, 0, 2, D.reflections), shadow: num(p.shadow, 0, 1, D.shadow)
  };
  for (const k of ['main', 'fill', 'back']) { const l = p.lights?.[k] || {}, d = D.lights[k]; let x = num(l.x, -1, 1, d.x), y = num(l.y, -1, 1, d.y); const r = Math.hypot(x, y); if (r > 1) { x /= r; y /= r; } out.lights[k] = { x, y, power: num(l.power, 0, 6, d.power), color: hex(l.color, d.color) }; }
  if (out.shape === 'picture' && typeof p.picture === 'string' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(p.picture)) out.picture = p.picture;
  if (out.shape === 'model' && typeof p.model === 'string' && p.model.length < 3.6e6 && /^data:application\/gzip;base64,[a-z0-9+/=]+$/i.test(p.model)) out.model = p.model;
  if (p.crop) { const q = p.crop, x = num(q.x, 0, 0.98, 0), y = num(q.y, 0, 0.98, 0); out.crop = { x, y, w: num(q.w, 0.02, 1 - x, 1 - x), h: num(q.h, 0.02, 1 - y, 1 - y) }; }
  return out;
}
/** Everything that decides the geometry; the rest can change without rebuilding. */
const geometryKey = p => JSON.stringify([p.shape, p.shape === 'text' && [p.text, p.font], p.depth, p.round, p.picture, p.model]);

// ---------- geometry
const polygon = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const OUTLINES = {
  star: () => polygon(Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.46 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; })),
  heart: () => { const s = new THREE.Shape(); s.moveTo(0, -0.95); s.bezierCurveTo(-0.5, -0.5, -1.05, -0.12, -1.05, 0.38); s.bezierCurveTo(-1.05, 0.95, -0.28, 1.1, 0, 0.5); s.bezierCurveTo(0.28, 1.1, 1.05, 0.95, 1.05, 0.38); s.bezierCurveTo(1.05, -0.12, 0.5, -0.5, 0, -0.95); return s; },
  arrow: () => polygon([[-1, -0.26], [0.1, -0.26], [0.1, -0.72], [1, 0], [0.1, 0.72], [0.1, 0.26], [-1, 0.26]]),
  bolt: () => polygon([[0.22, 1], [-0.62, -0.14], [-0.08, -0.14], [-0.22, -1], [0.62, 0.2], [0.08, 0.2]]),
  check: () => polygon([[-0.98, 0.02], [-0.66, 0.34], [-0.28, -0.04], [0.66, 0.86], [0.98, 0.54], [-0.28, -0.68]])
};
const thickness = p => 0.08 + p.depth * 1.5;
function solidOutline(shape, p) {
  const b = Math.min(thickness(p) * 0.46, 0.015 + p.round * 0.2), depth = Math.max(0.02, thickness(p) - b * 2);
  return new THREE.ExtrudeGeometry(shape, { depth, curveSegments: 40, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b * 0.75, bevelSegments: 12 });
}
/** A solid of revolution from its outline (bottom to top), with its corners rounded by `r`. */
function turned(points, r, segments) {
  const path = new THREE.Path(), v = points.map(([x, y]) => new THREE.Vector2(x, y)); path.moveTo(v[0].x, v[0].y);
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i].clone().sub(v[i - 1]), b = v[i + 1].clone().sub(v[i]), k = Math.min(r, a.length() * 0.45, b.length() * 0.45);
    const p = v[i].clone().addScaledVector(a.normalize(), -k), q = v[i].clone().addScaledVector(b.normalize(), k); path.lineTo(p.x, p.y); path.quadraticCurveTo(v[i].x, v[i].y, q.x, q.y);
  }
  path.lineTo(v.at(-1).x, v.at(-1).y);
  const line = []; for (const c of path.curves) { const n = c.isLineCurve ? 1 : 10; for (let i = line.length ? 1 : 0; i <= n; i++) line.push(c.getPoint(i / n)); }
  line[0].x = 0; line.at(-1).x = 0;
  return new THREE.LatheGeometry(line, segments);
}
async function meshes(p, renderer) {
  const r = 0.02 + p.round * 0.3;
  switch (p.shape) {
    case 'text': {
      const b = 0.006 + p.round * 0.045, geo = new TextGeometry(p.text.trim() || '3D', { font: await loadFont(FONTS.find(f => f.id === p.font).url), size: 1, depth: 0.04 + p.depth * 0.75, curveSegments: 16, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.7, bevelOffset: 0, bevelSegments: 8 });
      if (!geo.attributes.position?.count) throw Error('This font has none of those characters.');
      return [geo];
    }
    case 'cube': { const d = 0.12 + p.depth * 1.95; return [new RoundedBoxGeometry(1.6, 1.6, d, 8, Math.min(r * 1.3, d * 0.49))]; }
    case 'ball': return [new THREE.SphereGeometry(1, 96, 64)];
    case 'cylinder': { const h = 0.08 + p.depth * 1.9; return [turned([[0, -h / 2], [0.85, -h / 2], [0.85, h / 2], [0, h / 2]], Math.min(r, h * 0.45), 96)]; }
    case 'cone': return [turned([[0, -0.85], [0.85, -0.85], [0, 0.95]], r, 96)];
    case 'pyramid': { const g = turned([[0, -0.7], [1.05, -0.7], [0, 0.85]], r * 0.5, 4).toNonIndexed(); g.rotateY(Math.PI / 4); g.computeVertexNormals(); return [g]; }
    case 'ring': return [new THREE.TorusGeometry(0.75, 0.08 + p.depth * 0.36, 48, 128)];
    case 'pill': { const g = new THREE.CapsuleGeometry(0.45, 1.1, 24, 64); g.rotateZ(-Math.PI / 5); return [g]; }
    case 'gem': {
      const ring = (y, rad, n, o) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * Math.PI * 2; return [Math.cos(a) * rad, y, Math.sin(a) * rad]; });
      const t = ring(0.5, 0.56, 8, 0.5), g = ring(0.2, 1, 8, 0), tri = []; const top = [0, 0.5, 0], low = [0, -0.95, 0];
      for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; tri.push(top, t[j], t[i], t[i], t[j], g[j], t[i], g[j], g[i], g[i], g[j], low); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3)); geo.computeVertexNormals(); return [geo];
    }
    case 'logo': { const { scene } = await brandMark({ depth: 0.25 + p.depth * 2.8, width: 1, height: 1, rotX: 0, rotY: 0 }, renderer), out = []; scene.traverse(o => { if (o.isMesh) out.push(o); }); return out; }
    case 'picture': {
      if (!p.picture) throw Error('Choose a picture first.');
      const im = new Image(); im.src = p.picture; await im.decode();
      const m = 12, c = document.createElement('canvas'); c.width = im.naturalWidth + m * 2; c.height = im.naturalHeight + m * 2; c.getContext('2d').drawImage(im, m, m);
      const art = trace(c, { x: -m, y: -m, w: c.width, h: c.height }); if (!art) throw Error('This picture is empty.');
      const solid = extrude(art, { w: im.naturalWidth, h: im.naturalHeight, thickness: Math.max(im.naturalWidth, im.naturalHeight) * (0.015 + p.depth * 0.4) }, renderer);
      return solid.pivot.children.filter(o => o.renderOrder !== -2).map(o => {
        if (o.material === solid.face) { const n = o.geometry.attributes.position.count; o.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => +(i % 3 === 2)), 3)); o.material = new THREE.MeshPhysicalMaterial({ map: solid.face.map, alphaTest: 0.3 }); }
        return o;
      });
    }
    case 'model': { const { openModel } = await import('./model-file.js'); return openModel(p.model); }
    default: return [solidOutline(OUTLINES[p.shape](), p)];
  }
}

const rooms = new WeakMap(); // the reflections are the same for every object
function room(renderer) { if (!rooms.has(renderer)) rooms.set(renderer, new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.035).texture); return rooms.get(renderer); }

/** A live object: call apply(params) whenever something changes, then render scene with camera. */
export async function createObject(renderer) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.environment = room(renderer);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100), body = new THREE.Group(), lights = {};
  for (const k of ['main', 'fill', 'back']) { const l = lights[k] = new THREE.DirectionalLight(); scene.add(l); }
  const s = lights.main; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); Object.assign(s.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 1, far: 20 }); s.shadow.radius = 7; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02;
  scene.add(body);
  const blob = contactShadow(scene, { w: 2.5, d: 2.1, opacity: 0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ depthWrite: false })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = -1; scene.add(floor);
  // Shadows on the ground fade out before they can reach the edge of the picture.
  const whole = { value: new THREE.Matrix4() }, EDGE = '\tvec2 edge = abs( vWhole.xy / vWhole.w );\n\tgl_FragColor.a *= 1.0 - smoothstep( 0.72, 0.98, max( edge.x, edge.y ) );';
  const fade = sh => { sh.uniforms.whole = whole; sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform mat4 whole;\nvarying vec4 vWhole;\nvoid main() {\n\tvWhole = whole * modelViewMatrix * vec4( position, 1.0 );'); sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec4 vWhole;\nvoid main() {'); };
  blob.material.onBeforeCompile = sh => { fade(sh); sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, EDGE + '\n}'); };
  floor.material.onBeforeCompile = sh => {
    fade(sh); sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vFloor;\nvoid main() {\n\tvFloor = position.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vFloor;\nvoid main() {').replace(/gl_FragColor = vec4\( color, opacity[^;]*;/, m => m + '\n\tgl_FragColor.a *= 1.0 - smoothstep( 0.5, 1.15, length( vFloor ) );\n' + EDGE);
  };
  // A soft halo behind objects with the Glow finish.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { tint: { value: new THREE.Color() }, size: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 v; uniform vec3 tint; uniform vec2 size; void main(){ float d = length(v / size); float a = pow(max(0.0, 1.0 - d), 1.8) * 0.85; gl_FragColor = vec4(tint, a);\n#include <colorspace_fragment>\n}' })); halo.renderOrder = -1; scene.add(halo);
  let built = '', parts = [], texture = null, textureKey = '', tall = 1, wide = 1, token = 0;
  const drop = list => { for (const m of list) { m.geometry.dispose(); for (const x of new Set([].concat(m.material, m.userData.keep || [], m.userData.styled || []))) { x.map?.dispose(); x.dispose(); } } };

  async function apply(raw) {
    const p = clean(raw), key = geometryKey(p), mine = ++token;
    if (key !== built) {
      const twoTone = OBJECTS.find(o => o.id === p.shape).uses.includes('s'); // face and sides can differ
      const made = (await meshes(p, renderer)).map(g => (g.isObject3D ? g : new THREE.Mesh(g, twoTone ? [new THREE.MeshPhysicalMaterial(), new THREE.MeshPhysicalMaterial()] : new THREE.MeshPhysicalMaterial())));
      if (mine !== token) { drop(made); return false; } // something newer is already on its way
      drop(parts); body.clear(); parts = made; built = key; body.scale.setScalar(1); body.position.set(0, 0, 0);
      for (const m of parts) {
        if (!Array.isArray(m.material)) m.geometry.clearGroups();
        m.castShadow = m.receiveShadow = true; m.userData.own = [].concat(m.material).map(x => ({ map: x.map, color: x.color?.clone() || new THREE.Color('#ffffff'), opacity: x.opacity, transparent: x.transparent, side: x.side, emissiveMap: x.emissiveMap, emissiveIntensity: x.emissiveIntensity, emissive: x.emissive?.clone(), roughness: x.roughness, metalness: x.metalness })); body.add(m);
        if (p.shape === 'model') m.userData.keep = m.material;
      }
      const box = new THREE.Box3().setFromObject(body), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), k = 2 / size.length();
      body.scale.setScalar(k); body.position.copy(c).multiplyScalar(-k); tall = size.y * k; wide = Math.max(size.x, size.z) * k;
      // Colours blend from bottom to top whatever the object is made of.
      if (!['logo', 'picture', 'model'].includes(p.shape)) for (const m of parts) { const pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2); for (let i = 0; i < pos.count; i++) { uv[i * 2] = 0.5; uv[i * 2 + 1] = 0.02 + 0.96 * Math.min(1, Math.max(0, ((pos.getY(i) - box.min.y) / size.y) * 0.8 + ((pos.getX(i) - box.min.x) / size.x) * 0.2)); } m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    }
    // A 3D file keeps its own materials, or takes on one of the finishes in its own colours.
    const own3d = p.finish === ORIGINAL.id, f = own3d ? null : FINISHES.find(x => x.id === p.finish);
    if (p.shape === 'model') for (const m of parts) if (m.isMesh) m.material = own3d ? m.userData.keep : m.userData.styled ??= [m.userData.keep].flat().map(x => new THREE.MeshPhysicalMaterial({ normalMap: x.normalMap || null, vertexColors: x.vertexColors, alphaTest: x.alphaTest }))[0];
    const art = ['logo', 'picture', 'model'].includes(p.shape), tk = p.color + p.color2;
    if (tk !== textureKey) { texture?.dispose(); texture = p.color2 ? gradientTexture([p.color, p.color2]) : null; textureKey = tk; }
    if (f) for (const m of parts) if (m.isMesh) [].concat(m.material).forEach((x, i) => {
      const own = m.userData.own[i], side = i === 1 && !art, map = art ? own.map : side && p.side ? null : texture;
      const tint = art ? own.color : new THREE.Color(side ? p.side || (p.color2 ? '#d0d0d0' : p.color) : p.color2 ? '#ffffff' : p.color); if (side && !p.side && !p.color2) tint.multiplyScalar(0.62);
      const see = f.see ?? 1, glow = f.glow ?? 0;
      if (x.map !== map || x.transparent !== see < 1 || !!x.emissiveMap !== !!(art ? own.emissiveMap || (glow && map) : glow && map)) x.needsUpdate = true;
      x.map = map; x.color.copy(tint); x.transparent = see < 1 || (art && own.transparent); x.opacity = see * (art ? own.opacity : 1); x.side = f.see ? THREE.DoubleSide : p.shape === 'model' ? own.side : THREE.FrontSide;
      Object.assign(x, f.m, { clearcoatRoughness: 0.08 });
      x.emissive.copy(glow ? (map ? new THREE.Color('#ffffff') : tint) : own.emissive || new THREE.Color(0)); x.emissiveMap = glow ? map : own.emissiveMap || null; x.emissiveIntensity = glow || own.emissiveIntensity || 0;
      x.flatShading = p.shape === 'pyramid' || p.shape === 'gem';
      if (p.shape === 'logo' && own.emissiveMap && !glow) { x.emissiveIntensity = 0.5; x.color.set('#8a8a8a'); } // the logo's neon stays lit, but answers to the lights
    });

    // Camera: orbits the object, always far enough to see all of it at zoom 1.
    const c = p.camera, rad = Math.PI / 180, dist = 1.16 / Math.sin(c.fov * rad / 2), yaw = c.yaw * rad, pitch = c.pitch * rad;
    camera.fov = c.fov; camera.zoom = c.zoom; camera.near = Math.max(0.05, dist - 2.5); camera.far = dist + 8;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.rotateZ(-c.roll * rad); camera.updateMatrixWorld(true); camera.updateProjectionMatrix(); whole.value.copy(camera.projectionMatrix);
    if (p.crop) { const q = p.crop, M = new THREE.Matrix4().makeScale(1 / q.w, 1 / q.h, 1).multiply(new THREE.Matrix4().makeTranslation(1 - (q.x + q.w / 2) * 2, (q.y + q.h / 2) * 2 - 1, 0)); camera.projectionMatrix.premultiply(M); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }

    body.visible = true; halo.visible = p.finish === 'glow'; if (halo.visible) { halo.quaternion.copy(camera.quaternion); halo.material.uniforms.tint.value.set(art ? '#3d8bff' : p.color2 || p.color); halo.material.uniforms.size.value.set(Math.min(1.14, 0.45 + wide * 0.5), Math.min(1.14, 0.45 + tall * 0.5)); }

    // Lights: placed on a half sphere seen from the camera, so a light stays where you put it in the picture.
    for (const k in lights) { const l = p.lights[k], z = Math.sqrt(Math.max(0, 1 - l.x * l.x - l.y * l.y)); lights[k].position.set(l.x, l.y, k === 'back' ? -Math.max(0.35, z) : Math.max(0.05, z)).normalize().applyQuaternion(camera.quaternion).multiplyScalar(8); lights[k].color.set(l.color); lights[k].intensity = l.power; }
    scene.environmentIntensity = p.reflections;
    // Metal has no colour of its own, only what it reflects, so it needs a brighter room to look like metal.
    for (const m of parts) for (const x of [].concat(m.material)) if (x.isMeshStandardMaterial) { if (!x.envMap) { x.envMap = scene.environment; x.needsUpdate = true; } x.envMapIntensity = p.reflections * (1 + x.metalness * 1.5) * (f?.see ? 1.7 : 1); }
    const ground = -tall / 2 - 0.012; floor.position.y = blob.position.y = ground; blob.position.y += 0.002;
    floor.material.opacity = p.shadow * 0.75; floor.visible = p.shadow > 0; blob.visible = p.shadow > 0; blob.material.opacity = p.shadow * 0.9; blob.scale.set(Math.min(1, wide * 0.62), Math.min(1, wide * 0.5), 1);
    return true;
  }
  return { scene, camera, body, turns: [body, blob, floor], apply, dispose() { drop(parts); parts = []; built = ''; } };
}

/** Builder used by studio3d.js for objects already placed on a poster. */
export async function madeObject(p, renderer) {
  const o = await createObject(renderer); await o.apply(p);
  return { scene: o.scene, camera: o.camera, tiltInView: true, turns: o.turns };
}
export const frameOf = p => ({ width: Math.round(1000 * (p.crop?.w ?? 1)), height: Math.round(1000 * (p.crop?.h ?? 1)) });
