// Doom, the face of Doom Studios: an original character. A black faceted helmet, a "rewind" and a "play" mark for eyes, a
// film clapper for a crown, film perforations down the cheeks, a high oxblood collar.
import * as THREE from 'three';
import { studioLights } from './scenes3d.js';

const V = (x, y, z) => [x, y, z];
// The right half of the mask; the left is its mirror. Corners first, then faces by name.
const P = {
  top: V(0, 1.62, .98), topS: V(.86, 1.56, .72), temple: V(1.42, 1.18, .12), browC: V(0, .86, 1.34), browO: V(1.26, 1.02, .66),
  eyeI: V(.2, .3, 1.24), eyeB: V(.92, .1, .98), eyeO: V(1.36, .5, .46), bridge: V(0, .42, 1.5), nose: V(0, -.5, 1.62), noseS: V(.3, -.56, 1.26),
  cheek: V(1.16, -.28, .9), ear: V(1.52, -.3, .06), jaw: V(1.3, -1.3, .34), mouth: V(0, -.86, 1.3), lip: V(.5, -1.1, 1.14), chinS: V(.62, -1.98, .82), chin: V(0, -2.16, 1.06), jawB: V(1.16, -1.42, -.1)
};
const F = [['top', 'topS', 'browC'], ['topS', 'browO', 'browC'], ['topS', 'temple', 'browO'], ['browC', 'browO', 'eyeI'], ['browC', 'eyeI', 'bridge'], ['browO', 'eyeO', 'eyeB'], ['browO', 'eyeB', 'eyeI'],
  ['temple', 'eyeO', 'browO'], ['bridge', 'eyeI', 'noseS'], ['bridge', 'noseS', 'nose'], ['eyeI', 'eyeB', 'noseS'], ['eyeB', 'cheek', 'noseS'], ['eyeB', 'eyeO', 'cheek'], ['eyeO', 'ear', 'cheek'], ['temple', 'ear', 'eyeO'],
  ['cheek', 'ear', 'jaw'], ['noseS', 'cheek', 'lip'], ['cheek', 'jaw', 'lip'], ['nose', 'noseS', 'mouth'], ['noseS', 'lip', 'mouth'], ['mouth', 'lip', 'chinS'], ['mouth', 'chinS', 'chin'], ['lip', 'jaw', 'chinS'], ['ear', 'jawB', 'jaw'], ['jaw', 'jawB', 'chinS']];

function mask() {
  const tri = [], put = (a, b, c) => { // every face is turned to look outward, away from the middle of the head
    const u = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)), w = new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a)), n = u.cross(w);
    const m = new THREE.Vector3((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3 + .1, (a[2] + b[2] + c[2]) / 3 + .5); tri.push(...(n.dot(m) > 0 ? [a, b, c] : [a, c, b]));
  };
  const flip = p => [-p[0], p[1], p[2]];
  for (const [a, b, c] of F) { put(P[a], P[b], P[c]); put(flip(P[a]), flip(P[b]), flip(P[c])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3)); g.computeVertexNormals(); return g;
}
const shape = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; };
const slab = (pts, depth, bevel = .03) => new THREE.ExtrudeGeometry(shape(pts), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });

function clapper(cream, black, width = 3.24, height = .46, depth = .62) { // one bar, its left end on the hinge, with slanted stripes
  const bar = new THREE.Group(); bar.add(new THREE.Mesh(slab([[0, 0], [width, 0], [width, height], [0, height]], depth), black));
  for (let i = 0; i < 4; i++) { const x = .16 + i * .8, lean = .28; const m = new THREE.Mesh(slab([[x, 0], [x + .42, 0], [x + .42 + lean, height], [x + lean, height]].map(([a, b]) => [Math.min(width, a), b]), depth + .05, .012), cream); m.position.z = -.012; bar.add(m); }
  return bar;
}

/** Doom as an object: `head`, `crown` (0 open, 1 shut), `eyes`. With `bust` he also has his collar and shoulders. */
export function doom({ bust = false, color = '#17171c', glow = '#ff5a12', coat = '#3a070d', cream = '#f7ecd8' } = {}) {
  const all = new THREE.Group(), head = new THREE.Group(); all.add(head);
  const steel = new THREE.MeshPhysicalMaterial({ color, metalness: .78, roughness: .3, clearcoat: .8, clearcoatRoughness: .18, flatShading: true, envMapIntensity: 1.5 });
  const dark = new THREE.MeshPhysicalMaterial({ color: '#0b0b0e', metalness: .1, roughness: .62 }), bone = new THREE.MeshPhysicalMaterial({ color: cream, roughness: .42, clearcoat: .5 });
  const eye = new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: .8, roughness: .6, envMapIntensity: .3 });
  head.add(new THREE.Mesh(mask(), steel));
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), steel); skull.scale.set(1.45, 1.74, 1.5); skull.position.set(0, .12, -.42); head.add(skull);
  // eyes: play on his left, rewind on his right, set into the sockets
  for (const s of [1, -1]) {
    const socket = new THREE.Mesh(slab([[-.44, -.36], [.62, .02], [-.44, .42]], .05, .07), dark), lit = new THREE.Mesh(slab([[-.36, -.25], [.45, .03], [-.36, .31]], .08, .02), eye);
    const at = new THREE.Group(); at.add(socket, lit); lit.position.z = .1; at.position.set(s * .72, .5, 1.12); at.rotation.set(-.12, s * .42, s * .2); at.scale.set(s * .92, .92, 1); head.add(at);
    if (s < 0) for (const m of [socket, lit]) { m.material = m.material.clone(); m.material.side = THREE.DoubleSide; }
    // film perforations down the cheek
    for (let i = 0; i < 3; i++) { const hole = new THREE.Mesh(new THREE.BoxGeometry(.17, .15, .08), eye.clone()); hole.material.emissiveIntensity = .6; hole.position.set(s * (.78 - i * .09), -.78 - i * .27, 1.03 - i * .045); hole.rotation.set(.12, s * .5, s * -.16); head.add(hole); }
  }
  // the clapper crown: the lower bar sits on the brow, the upper one opens on a hinge
  const crown = new THREE.Group(), low = clapper(bone, dark), high = clapper(bone, dark), hinge = new THREE.Group();
  low.position.set(-1.62, 0, 0); hinge.position.set(-1.62, .52, 0); hinge.add(high); crown.add(low, hinge);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .72, 24), eye.clone()); pin.material.emissiveIntensity = .5; pin.rotation.x = Math.PI / 2; pin.position.set(-1.5, .5, .32); crown.add(pin);
  crown.position.set(0, 1.06, .74); crown.rotation.x = -.16; head.add(crown);
  const shut = t => { hinge.rotation.z = (1 - t) * .6 + .045; };
  shut(1);
  if (bust) {
    const cloth = new THREE.MeshPhysicalMaterial({ color: coat, roughness: .62, sheen: .55, sheenColor: '#ff4a2c', sheenRoughness: .45, side: THREE.DoubleSide });
    const lining = new THREE.MeshPhysicalMaterial({ color: '#2a060b', roughness: .7, side: THREE.DoubleSide });
    const body = new THREE.Group(); body.position.y = .62; all.add(body);
    for (const s of [1, -1]) {
      const half = new THREE.Group(); half.scale.x = s; body.add(half);
      // the collar: a tall wing with a dark lining in front of it
      const wing = new THREE.Mesh(slab([[.5, -3.4], [1.5, -3.25], [2.5, -2.3], [3, .55], [2.15, -.5], [1.5, -1.8]], .14, .05), cloth); wing.position.z = -.75; wing.rotation.y = -.34; half.add(wing);
      const inner = new THREE.Mesh(slab([[.62, -3.3], [1.42, -3.12], [2.32, -2.25], [2.72, -.05], [2.12, -.8], [1.5, -1.95]], .05, .02), lining); inner.position.z = -.56; inner.rotation.y = -.34; half.add(inner);
      // the coat, folded back over a black breastplate
      const side = new THREE.Mesh(slab([[1.02, -6], [3.1, -6], [2.95, -3.75], [1.55, -2.95], [.62, -3.05], [1.28, -4.3]], .9, .1), cloth); side.position.z = -.95; half.add(side);
      const lapel = new THREE.Mesh(slab([[.52, -3], [1.5, -2.95], [1.95, -4], [1.5, -4.2], [1.72, -4.5], [.78, -6], [.62, -6], [.9, -4.4]], .12, .05), cloth); lapel.position.set(0, 0, .08); lapel.rotation.y = .12; half.add(lapel);
      // three plates over the shoulder, each with a lit edge
      for (let k = 0; k < 3; k++) { const plate = new THREE.Mesh(slab([[0, 0], [1.75, -.42], [1.98, -1.02], [1.5, -1.1], [-.08, -.52]], 1.25 - k * .1, .09), steel); plate.position.set(1.72 + k * .2, -2.72 - k * .5, -.72 + k * .02); plate.rotation.set(.05, .16, -.06 - k * .06); half.add(plate); }
      const edge = new THREE.Mesh(slab([[0, 0], [1.62, -.39], [1.6, -.46], [0, -.07]], .05, .01), eye.clone()); edge.material.emissiveIntensity = .8; edge.position.set(1.8, -2.88, .66); edge.rotation.set(.05, .16, -.06); half.add(edge);
    }
    const breast = new THREE.Mesh(slab([[-1.3, -6], [1.3, -6], [1.3, -4.2], [.7, -2.9], [-.7, -2.9], [-1.3, -4.2]], .8, .06), steel); breast.position.z = -.95; body.add(breast);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.92, 1.05, 1.6, 9), dark); neck.position.set(0, -2.5, -.45); body.add(neck);
    for (let k = 0; k < 3; k++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(.97 + k * .04, .07, 8, 9), steel); ring.rotation.x = Math.PI / 2; ring.position.set(0, -2.3 - k * .27, -.45); body.add(ring); }
    const core = new THREE.Mesh(slab([[-.3, -.36], [.42, 0], [-.3, .36]], .08, .03), eye); core.position.set(0, -4.35, .0); body.add(core);
  }
  return { all, head, shut, eye };
}

/** The mark: only his head. `grow` shuts the clapper (0 open, 1 shut). Same call as the other 3D components. */
export async function brandMark(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#ff9a5c', rimIntensity: 3.2, key: 2.4, fill: 1, env: 1.2 });
  const { all, shut, eye } = doom(p.colors); scene.add(all); const depth = Math.min(1.2, Math.max(.35, (p.depth ?? .9) / .9)); all.scale.z = depth;
  all.position.y = -.26; const group = new THREE.Group(); group.add(all); scene.add(group); group.rotation.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);
  const grow = (g, glow = 0) => { shut(g); eye.emissiveIntensity = .8 + glow * 1.4; }; grow(p.grow ?? 1);
  const camera = new THREE.PerspectiveCamera(24, p.width / p.height, .1, 100); camera.position.set(0, 0, (p.frame ?? 2.9) / Math.sin(THREE.MathUtils.degToRad(12))); camera.updateProjectionMatrix();
  return { scene, camera, group, grow };
}

/** Doom from the chest up, for posts and films. `turn` looks left and right, `clap` opens the crown. */
export async function doomBust(p, renderer) {
  const scene = new THREE.Scene(); studioLights(scene, renderer, { rim: '#ff8a4a', rimIntensity: 4, key: 2.2, fill: .8, env: 1 });
  const d = doom({ bust: true, ...p.colors }), group = d.all; scene.add(group); group.position.y = 1.55;
  const pose = (turn = 0, clap = 0, nod = 0) => { d.head.rotation.set(nod, turn, 0); d.shut(1 - clap); }; pose(p.turn ?? 0, p.clap ?? 0, p.nod ?? 0); group.rotation.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);
  const camera = new THREE.PerspectiveCamera(24, p.width / p.height, .1, 100); camera.position.set(0, 0, (p.frame ?? 4.4) / Math.sin(THREE.MathUtils.degToRad(12))); camera.updateProjectionMatrix();
  return { scene, camera, group, pose, eye: d.eye };
}
