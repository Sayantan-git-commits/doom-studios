// 3D files for the Studio: GLB, glTF, OBJ, STL and PLY in, one small self-contained model out.
// A model is stored in a poster as compressed glTF. That is only shapes, colours and pictures, so nothing in it can run.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export const LIMITS = { triangles: 400000, parts: 3000, packed: 2500000 };
export const FORMATS = ['glb', 'gltf', 'obj', 'stl', 'ply'];
const PREFIX = 'data:application/gzip;base64,';
export const isPacked = v => typeof v === 'string' && v.startsWith(PREFIX) && v.length < LIMITS.packed * 1.4 && /^[a-z0-9+/=]+$/i.test(v.slice(PREFIX.length));

const drawable = o => o.isMesh || o.isLine || o.isPoints;
/** glTF has no flat shading or custom lighting, so express every material in a way that survives being saved. */
function plainMaterial(m) {
  if (m.isShaderMaterial) throw Error('Custom shaders cannot be saved in a poster. Use MeshPhysicalMaterial, MeshStandardMaterial or MeshBasicMaterial.');
  if (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isLineBasicMaterial || m.isPointsMaterial) return m;
  const rough = m.isMeshPhongMaterial ? Math.max(0.15, 1 - Math.sqrt((m.shininess ?? 30) / 200)) : 0.75;
  return new THREE.MeshStandardMaterial({ name: m.name, color: m.color || new THREE.Color('#cccccc'), map: m.map || null, vertexColors: m.vertexColors, emissive: m.emissive || new THREE.Color(0), emissiveMap: m.emissiveMap || null, emissiveIntensity: m.emissiveIntensity ?? 1, normalMap: m.normalMap || null, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, roughness: rough, metalness: 0, flatShading: m.flatShading });
}
function plainGeometry(o, flat) {
  let g = o.geometry;
  if (o.isSkinnedMesh || (o.morphTargetInfluences || []).some(Boolean)) { // keep the pose it is in now
    o.skeleton?.update(); const p = g.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) o.getVertexPosition(i, v).toArray(out, i * 3);
    g = g.clone(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.computeVertexNormals();
  }
  if (Object.keys(g.morphAttributes).length || g.attributes.skinIndex) { g = g.clone(); g.morphAttributes = {}; g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); }
  if (o.isMesh && (flat || !g.attributes.normal)) { g = flat && g.index ? g.toNonIndexed() : g.clone(); g.computeVertexNormals(); }
  return g;
}
/** The visible shapes of an object as separate parts. Lights, cameras and helpers are left out. */
function plainParts(root) {
  const parts = [], mats = new Map(), geos = new Map(); let triangles = 0; root.updateMatrixWorld(true);
  const keep = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
  const add = (o, matrix, color, n = '') => {
    if (parts.length >= LIMITS.parts) throw Error(`This model has more than ${LIMITS.parts} separate parts. Merge or remove some.`);
    const list = [].concat(o.material), flat = list.some(m => m.flatShading), geometry = keep(geos, o.geometry.uuid + flat + (o.isSkinnedMesh || o.morphTargetInfluences?.length ? o.uuid : ''), () => plainGeometry(o, flat));
    const material = list.map(m => keep(mats, m.uuid + (color ? color.getHexString() : ''), () => { let x = plainMaterial(m); if (color || x.flatShading) { x = x.clone(); if (color) x.color.multiply(color); x.flatShading = false; } return x; }));
    const p = geometry.attributes.position; if (!p?.count) return; if (p.array.some(v => !Number.isFinite(v))) throw Error('A shape has invalid points (NaN). Check its sizes.');
    if (o.isMesh) triangles += (geometry.index ? geometry.index.count : p.count) / 3;
    if (triangles > LIMITS.triangles) throw Error(`This model has more than ${LIMITS.triangles.toLocaleString('en')} triangles. Use fewer segments or simplify it.`);
    const Kind = o.isMesh ? THREE.Mesh : o.isPoints ? THREE.Points : o.isLineSegments ? THREE.LineSegments : o.isLineLoop ? THREE.LineLoop : THREE.Line;
    const part = new Kind(geometry, Array.isArray(o.material) ? material : material[0]); part.name = (o.name || '') + n; part.matrixAutoUpdate = false; part.matrix.copy(matrix); parts.push(part);
  };
  root.traverseVisible(o => {
    if (!drawable(o) || !o.geometry || !o.material) return;
    if (!o.isInstancedMesh) return add(o, o.matrixWorld);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (o.instanceColor) o.getColorAt(i, c); add(o, m.premultiply(o.matrixWorld), o.instanceColor && c, '-' + i); }
  });
  if (!parts.length) throw Error('There is nothing visible in this model.');
  return { parts, triangles: Math.round(triangles) };
}

const base64 = async blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = no; f.readAsDataURL(blob); });
/** Save a three.js object as a model a poster can keep. → { model, triangles, parts, bytes } */
export async function packModel(object) {
  const { parts, triangles } = plainParts(object), scene = new THREE.Scene(); scene.add(...parts);
  for (const maxTextureSize of [1024, 512, 256]) { // smaller pictures first, before giving up
    const glb = await new GLTFExporter().parseAsync(scene, { binary: true, maxTextureSize, trs: false });
    const zip = await new Response(new Blob([glb]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    if (zip.size <= LIMITS.packed) return { model: PREFIX + await base64(zip), triangles, parts: parts.length, bytes: zip.size };
  }
  throw Error(`This model is too large for a poster (over ${LIMITS.packed / 1e6} MB). Use fewer segments or simplify it.`);
}

// A model must bring everything with it: one that points to the web could track whoever opens the poster.
const offline = () => { const m = new THREE.LoadingManager(); m.setURLModifier(u => { if (/^(data|blob):/.test(u)) return u; throw Error('This model needs other files. Export it as one .glb file with its textures inside.'); }); return m; };
const parseGltf = async data => (await new GLTFLoader(offline()).parseAsync(data, '')).scene;
/** Video import retains hierarchy, skins, morph dictionaries and animation tracks.
 * Poster import deliberately keeps using packModel and its static geometry path. */
export async function readAnimatedGLB(bytes) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 20 || bytes.byteLength > 32*1024*1024 ||
      new DataView(bytes).getUint32(0,true) !== 0x46546c67) throw Error('Expected a GLB file up to 32 MiB.');
  const {scene, animations} = await new GLTFLoader(offline()).parseAsync(bytes, '');
  const mixer = new THREE.AnimationMixer(scene);
  return {scene, animations, mixer};
}

/** Read a 3D file. → three.js object */
export async function readModel(buffer, type) {
  const ext = String(type).toLowerCase().replace(/^.*\./, ''), text = () => new TextDecoder().decode(buffer), plain = g => new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: g.attributes.color ? '#ffffff' : '#c9c9d2', vertexColors: !!g.attributes.color, roughness: 0.45, clearcoat: 0.4, side: THREE.DoubleSide }));
  try {
    if (ext === 'glb' || ext === 'gltf') return await parseGltf(buffer);
    if (ext === 'obj') { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); return new OBJLoader().parse(text()); }
    if (ext === 'stl') { const { STLLoader } = await import('three/addons/loaders/STLLoader.js'); const m = plain(new STLLoader().parse(buffer)); m.rotation.x = -Math.PI / 2; return m; } // STL files stand on z
    if (ext === 'ply') { const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js'); return plain(new PLYLoader().parse(buffer)); }
  } catch (e) {
    if (/DRACO|KTX2|meshopt/i.test(e.message)) throw Error('This model is compressed in a way that cannot be read. Export it again without Draco, Meshopt or KTX2 compression.');
    throw Error(/other files/.test(e.message) ? e.message : 'This 3D file could not be read: ' + e.message);
  }
  throw Error('Use a .glb, .gltf, .obj, .stl or .ply file.');
}
/** The parts of a packed model, ready to add to a scene. */
export async function openModel(packed) {
  if (!isPacked(packed)) throw Error('Choose a 3D file first.');
  const bytes = Uint8Array.from(atob(packed.slice(PREFIX.length)), c => c.charCodeAt(0)), reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), chunks = []; let size = 0;
  for (let r; !(r = await reader.read()).done;) { size += r.value.length; if (size > 120e6) { reader.cancel(); throw Error('This model is too large.'); } chunks.push(r.value); }
  const scene = await parseGltf(await new Blob(chunks).arrayBuffer()), parts = []; scene.updateMatrixWorld(true); scene.traverse(o => { if (drawable(o)) parts.push(o); });
  for (const o of parts) { const m = o.matrixWorld.clone(); o.removeFromParent(); m.decompose(o.position, o.quaternion, o.scale); }
  return parts;
}
