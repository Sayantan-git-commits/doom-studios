// The 3D scene engine: several objects from the maker (maker.js) standing in one world, with one camera,
// one set of lights and one ground. A scene is plain JSON, so it can be saved on a poster and edited again.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createObject, clean, LIGHT_SETS } from './maker.js';

export const LIMIT = 20;            // objects in one scene
export const DATA_LIMIT = 6e6;      // characters of pictures and 3D files kept inside one scene
const num = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d);
const three = (v, a, b, d) => d.map((x, i) => num(v?.[i], a, b, x));
let serial = 0;
export const newId = () => 'o' + Date.now().toString(36) + (serial++).toString(36);

/** One object of a scene: the maker's description of it, plus where it stands, how it is turned and how big it is. */
export function cleanItem(o = {}) {
  const { camera, lights, reflections, shadow, crop, ...look } = clean(o);
  return { ...look, id: typeof o.id === 'string' && /^\w{1,24}$/.test(o.id) ? o.id : newId(), pos: three(o.pos, -8, 8, [0, 0, 0]), rot: three(o.rot, -180, 180, [0, 0, 0]), size: num(o.size, 0.15, 5, 1) };
}

/** A complete, safe scene from anything (saved projects are not trusted). */
export function cleanScene(p = {}) {
  let data = 0;
  const objects = (Array.isArray(p.objects) ? p.objects : []).slice(0, LIMIT).map(cleanItem).filter(o => (data += (o.picture?.length || 0) + (o.model?.length || 0)) <= DATA_LIMIT);
  const c = p.camera || {}, set = LIGHT_SETS.some(s => s.id === p.lightSet) ? p.lightSet : 'studio';
  const out = {
    objects, lightSet: set, shadow: num(p.shadow, 0, 1, 0.45),
    camera: { yaw: num(c.yaw, -180, 180, -24), pitch: num(c.pitch, -10, 85, 18), fov: num(c.fov, 8, 85, 30), zoom: num(c.zoom, 0.4, 3, 1), target: three(c.target, -10, 10, [0, 1, 0]), radius: num(c.radius, 0.5, 30, 2.2) }
  };
  if (p.crop) { const q = p.crop, x = num(q.x, 0, 0.98, 0), y = num(q.y, 0, 0.98, 0); out.crop = { x, y, w: num(q.w, 0.02, 1 - x, 1 - x), h: num(q.h, 0.02, 1 - y, 1 - y) }; }
  return out;
}

const rooms = new WeakMap();
function room(renderer) { if (!rooms.has(renderer)) rooms.set(renderer, new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.035).texture); return rooms.get(renderer); }

/** A live scene: call apply(params) whenever something changes, then render `scene` with `camera`. */
export async function createScene(renderer) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.environment = room(renderer);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200), world = new THREE.Group(); scene.add(world);
  const lights = {};
  for (const k of ['main', 'fill', 'back']) { const l = lights[k] = new THREE.DirectionalLight(); scene.add(l, l.target); }
  const sun = lights.main; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  // The ground only shows shadows, and fades out before it can reach the edge of the picture.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShadowMaterial({ depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.renderOrder = -1; world.add(ground);
  ground.material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vFloor;\nvoid main() {\n\tvFloor = position.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vFloor;\nvoid main() {').replace(/gl_FragColor = vec4\( color, opacity[^;]*;/, m => m + '\n\tgl_FragColor.a *= 1.0 - smoothstep( 0.45, 1.0, length( vFloor ) );');
  };
  const items = new Map(); // id → { maker, holder, key, half }
  let turn = 0;

  async function apply(raw) {
    const p = cleanScene(raw), mine = ++turn, preset = LIGHT_SETS.find(s => s.id === p.lightSet);
    for (const [id, it] of items) if (!p.objects.some(o => o.id === id)) { world.remove(it.holder); it.maker.dispose(); items.delete(id); }
    for (const o of p.objects) {
      let it = items.get(o.id);
      if (!it) { it = { maker: await createObject(renderer), holder: new THREE.Group(), key: '', half: 1 }; if (mine !== turn) return false; it.holder.userData.id = o.id; it.holder.rotation.order = 'YXZ'; items.set(o.id, it); }
      const { id, pos, rot, size, ...look } = o, key = JSON.stringify([look, preset.reflections]);
      if (key !== it.key) {
        if (await it.maker.apply({ ...look, reflections: preset.reflections }) === false || mine !== turn) return false;
        it.key = key; it.holder.add(it.maker.body); it.maker.body.updateMatrixWorld(true);
        const s = it.maker.body.scale.x; let low = Infinity, high = -Infinity;
        for (const m of it.maker.body.children) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrix); low = Math.min(low, b.min.y); high = Math.max(high, b.max.y); }
        it.half = (high - low) * s / 2 || 1;
      }
      // `pos` is the point on the ground under the object, so y = 0 means it stands on the floor.
      it.holder.position.set(pos[0], pos[1] + it.half * size, pos[2]); it.holder.rotation.set(...rot.map(v => v * Math.PI / 180)); it.holder.scale.setScalar(size);
      if (it.holder.parent !== world) world.add(it.holder);
    }

    // The camera orbits the middle of the world; the world is moved so that its target sits there.
    const c = p.camera, rad = Math.PI / 180, dist = c.radius * 1.08 / Math.sin(c.fov * rad / 2), yaw = c.yaw * rad, pitch = c.pitch * rad;
    world.position.set(-c.target[0], -c.target[1], -c.target[2]);
    camera.fov = c.fov; camera.zoom = c.zoom; camera.near = Math.max(0.05, dist - c.radius * 6); camera.far = dist + c.radius * 8;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    if (p.crop) { const q = p.crop; camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(1 / q.w, 1 / q.h, 1).multiply(new THREE.Matrix4().makeTranslation(1 - (q.x + q.w / 2) * 2, (q.y + q.h / 2) * 2 - 1, 0))); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }

    const R = c.radius;
    for (const k in lights) {
      const l = preset.l[k], z = Math.sqrt(Math.max(0, 1 - l.x * l.x - l.y * l.y));
      lights[k].position.set(l.x, l.y, k === 'back' ? -Math.max(0.35, z) : Math.max(0.05, z)).normalize().applyQuaternion(camera.quaternion).multiplyScalar(R * 4);
      lights[k].color.set(l.color); lights[k].intensity = l.power;
    }
    // The main light never comes from under the floor, or there would be no shadow.
    sun.position.y = Math.max(sun.position.y, R * 2);
    Object.assign(sun.shadow.camera, { left: -R * 1.8, right: R * 1.8, top: R * 1.8, bottom: -R * 1.8, near: 0.1, far: R * 12 }); sun.shadow.camera.updateProjectionMatrix();
    scene.environmentIntensity = preset.reflections;
    ground.position.set(c.target[0], -0.004, c.target[2]); ground.scale.setScalar(R * 2.2); ground.visible = p.shadow > 0; ground.material.opacity = p.shadow * 0.7;
    return true;
  }

  /** The middle and size of everything, for "frame all". */
  function bounds() {
    const box = new THREE.Box3(); world.updateMatrixWorld(true);
    for (const it of items.values()) box.expandByObject(it.holder);
    if (box.isEmpty()) return { target: [0, 1, 0], radius: 2.2 };
    box.translate(world.position.clone().negate());
    const s = box.getBoundingSphere(new THREE.Sphere());
    return { target: s.center.toArray().map(v => Math.round(v * 1000) / 1000), radius: Math.round(Math.max(0.6, s.radius) * 1000) / 1000 };
  }

  return { scene, camera, world, items, apply, bounds, dispose() { for (const it of items.values()) { world.remove(it.holder); it.maker.dispose(); } items.clear(); } };
}

/** Builder used by studio3d.js for a scene already placed on a poster. */
export async function madeScene(p, renderer) {
  const s = await createScene(renderer); await s.apply(p);
  return { scene: s.scene, camera: s.camera, tiltInView: true, turns: [s.world] };
}
