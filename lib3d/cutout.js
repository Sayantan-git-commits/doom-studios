// Turns flat artwork (a picture, sticker, shape or text) into a solid: its outline is traced from the pixels,
// the artwork stays sharp on the front face, and the sides take their colour from the edge they touch.
import * as THREE from 'three';
import { studioLights } from './scenes3d.js';

// Edges crossed by the outline in each marching-squares cell (corner bits: tl 8, tr 4, br 2, bl 1). Solid is always on the right.
const T = 0, R = 1, B = 2, L = 3;
const CELLS = [[], [[L, B]], [[B, R]], [[L, R]], [[R, T]], [[R, T], [L, B]], [[B, T]], [[L, T]], [[T, L]], [[T, B]], [[T, L], [B, R]], [[T, R]], [[R, L]], [[R, B]], [[B, L]], []];

function contours(alpha, w, h, level) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]);
  const next = new Map(), W = w + 2;
  const id = (x, y, e) => { const i = (y + 1) * W + x + 1; return e === T ? i * 2 : e === L ? i * 2 + 1 : e === B ? (i + W) * 2 : (i + 1) * 2 + 1; };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
    for (const [from, to] of CELLS[(a > level) * 8 + (b > level) * 4 + (c > level) * 2 + (d > level)]) next.set(id(x, y, from), id(x, y, to));
  }
  const point = e => {
    const i = e >> 1, x = i % W - 1, y = Math.floor(i / W) - 1, a = at(x, y), b = e & 1 ? at(x, y + 1) : at(x + 1, y), k = (level - a) / (b - a);
    return e & 1 ? [x + 0.5, y + k + 0.5] : [x + k + 0.5, y + 0.5];
  };
  const loops = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    let e = start;
    while (next.has(e)) { loop.push(point(e)); const n = next.get(e); next.delete(e); e = n; }
    if (loop.length > 3) loops.push(loop);
  }
  return loops;
}

const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
const inside = ([x, y], p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

function simplify(loop, eps) {
  // Split the closed loop at its two most distant points, then Douglas-Peucker each half.
  let far = 0, best = -1; loop.forEach((p, i) => { const d = (p[0] - loop[0][0]) ** 2 + (p[1] - loop[0][1]) ** 2; if (d > best) { best = d; far = i; } });
  const half = pts => {
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = Math.hypot(dx, dy) || 1;
      let m = eps, k = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len; if (d > m) { m = d; k = i; } }
      if (k > 0) { keep[k] = 1; stack.push([a, k], [k, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  return [...half(loop.slice(0, far + 1)).slice(0, -1), ...half([...loop.slice(far), loop[0]]).slice(0, -1)];
}

/**
 * Trace artwork once. `raster` is a canvas covering the region {x, y, w, h} of the layer, in layer pixels.
 * Returns null when there is nothing solid to extrude.
 */
export function trace(raster, region) {
  // The outline is traced at a moderate size (it is interpolated between pixels anyway); the face keeps the full one.
  const full = raster, k = Math.min(1, 1000 / Math.max(raster.width, raster.height));
  if (k < 1) { raster = document.createElement('canvas'); raster.width = Math.round(full.width * k); raster.height = Math.round(full.height * k); const g = raster.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, raster.width, raster.height); }
  const w = raster.width, h = raster.height, g = raster.getContext('2d', { willReadFrequently: true }), image = g.getImageData(0, 0, w, h), px = image.data;
  const alpha = new Float32Array(w * h), hist = new Uint32Array(256);
  for (let i = 0; i < alpha.length; i++) { const a = px[i * 4 + 3]; alpha[i] = a; if (a > 8) hist[a]++; }
  // The usual opacity of the artwork: soft shadows stay out of the outline, see-through glass stays in.
  let total = 0, acc = 0, solid = 255; for (const n of hist) total += n; if (!total) return null;
  for (solid = 255; solid > 8; solid--) if ((acc += hist[solid]) > total * 0.2) break;
  const level = solid * 0.6 + 0.01;
  let loops = contours(alpha, w, h, level).map(points => ({ points, area: area(points) })).filter(l => Math.abs(l.area) > 14);
  if (!loops.length) return null;
  loops.sort((a, b) => Math.abs(b.area) - Math.abs(a.area)); loops = loops.slice(0, 400);
  for (let eps = 0.22; ; eps *= 1.7) { for (const l of loops) l.line = simplify(l.points, eps); if (loops.reduce((s, l) => s + l.line.length, 0) < 9000 || eps > 6) break; }
  loops = loops.filter(l => l.line.length > 2);
  const outers = loops.filter(l => l.area > 0).map(l => ({ ...l, holes: [] }));
  for (const hole of loops.filter(l => l.area < 0)) { const o = outers.filter(o => o.area > -hole.area && inside(hole.points[0], o.points)).pop(); if (o) o.holes.push(hole); }
  // Everything below the outline threshold is a shadow or glow: kept on its own plane behind the object.
  let soft = 0; const glow = document.createElement('canvas'); glow.width = w; glow.height = h;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 8 && alpha[i] < level) soft++;
  if (soft > total * 0.03) glow.getContext('2d').putImageData(image, 0, 0); else glow.width = 0;
  return { px, w, h, region, outers, glow: glow.width ? glow : null, raster: full, opacity: solid > 234 ? 1 : solid / 255 };
}

function edgeColor(art, x, y, out) {
  let best = -1, at = 0;
  for (const r of [0, 2, 4]) for (let k = 0; k < (r ? 8 : 1); k++) {
    const u = Math.min(art.w - 1, Math.max(0, Math.round(x - 0.5 + r * Math.cos(k * Math.PI / 4)))), v = Math.min(art.h - 1, Math.max(0, Math.round(y - 0.5 + r * Math.sin(k * Math.PI / 4))));
    const i = (v * art.w + u) * 4, a = art.px[i + 3]; if (a > best + 12) { best = a; at = i; }
  }
  out.setRGB(art.px[at] / 255, art.px[at + 1] / 255, art.px[at + 2] / 255, THREE.SRGBColorSpace);
  const lum = 0.3 * out.r + 0.6 * out.g + 0.1 * out.b, lift = Math.max(0, 0.085 - lum);
  out.multiplyScalar(0.62); out.r += lift; out.g += lift; out.b += lift * 1.15; return out;
}

// One set of lights, shared by every solid.
let studio = null;
function lit(renderer) {
  if (!studio) { studio = new THREE.Scene(); studioLights(studio, renderer, { rim: '#ffffff', rimIntensity: 1.4, key: 2.3, fill: 1.1, env: 0.9 }); }
  const scene = new THREE.Scene(); scene.environment = studio.environment; scene.environmentIntensity = studio.environmentIntensity;
  for (const l of studio.children) scene.add(l.clone()); return scene;
}

/** Build the solid. World units are layer pixels, the origin is the layer's centre and the front face sits at z = 0. */
export function extrude(art, { w, h, thickness }, renderer) {
  const scene = lit(renderer);
  const { region } = art, sx = region.w / art.w, sy = region.h / art.h;
  const X = x => region.x + x * sx - w / 2, Y = y => h / 2 - region.y - y * sy;
  const bevel = Math.min(6, Math.max(0.5, thickness * 0.09)), rings = [[1, 0, 1], [0.3, 0.3, 0.7], [0, 1, 0], [0, thickness / bevel, 0]]; // inset, depth (in bevels), how far the normal faces front
  const fp = [], fuv = [], sp = [], sn = [], sc = [], c = new THREE.Color();
  const bounds = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const outer of art.outers) {
    const caps = [outer, ...outer.holes].map(({ line }) => {
      const n = line.length, pts = line.map(([x, y]) => [X(x), Y(y)]), dir = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
      const miter = pts.map((_, i) => { const a = dir[(i + n - 1) % n], b = dir[i], mx = a[0] + b[0], my = a[1] + b[1], k = Math.max(0.5, (mx * mx + my * my) / 2); return [mx / k, my / k]; });
      const color = line.map(([x, y]) => edgeColor(art, x, y, c).toArray());
      for (const [x, y] of pts) { bounds.x0 = Math.min(bounds.x0, x); bounds.x1 = Math.max(bounds.x1, x); bounds.y0 = Math.min(bounds.y0, y); bounds.y1 = Math.max(bounds.y1, y); }
      const normal = (i, seg) => { const a = dir[(i + n - 1) % n], b = dir[i]; if (a[0] * b[0] + a[1] * b[1] < 0.78) return dir[seg]; const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
      const ring = (i, [inset]) => [pts[i][0] - miter[i][0] * inset * bevel, pts[i][1] - miter[i][1] * inset * bevel];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ni = normal(i, i), nj = normal(j, i);
        for (let r = 0; r < rings.length - 1; r++) {
          const A = rings[r], Z = rings[r + 1];
          for (const [k, q, nn] of [[i, A, ni], [j, A, nj], [j, Z, nj], [i, A, ni], [j, Z, nj], [i, Z, ni]]) {
            const p = ring(k, q), f = q[2], s = Math.sqrt(1 - f * f); sp.push(p[0], p[1], -q[1] * bevel); sn.push(nn[0] * s, nn[1] * s, f); sc.push(...color[k]);
          }
        }
      }
      return pts.map((_, i) => new THREE.Vector2(...ring(i, rings[0])));
    });
    const all = caps.flat();
    // Triangulated at a slight angle: the triangulator can bridge across a hole whose edge is exactly vertical (the inside of a "D").
    const turn = caps.map(cap => cap.map(v => v.clone().rotateAround(new THREE.Vector2(), 0.2713)));
    for (let tri of THREE.ShapeUtils.triangulateShape(turn[0], turn.slice(1))) {
      const [a, b, d] = tri.map(i => all[i]); if ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) < 0) tri = [tri[0], tri[2], tri[1]];
      for (const i of tri) { const v = all[i]; fp.push(v.x, v.y, 0); fuv.push((v.x + w / 2 - region.x) / region.w, 1 - (h / 2 - v.y - region.y) / region.h); }
    }
  }
  const attr = (a, n) => new THREE.Float32BufferAttribute(a, n);
  const texture = canvas => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const see = art.opacity < 1 ? { transparent: true, opacity: art.opacity } : {};
  const front = new THREE.BufferGeometry(); front.setAttribute('position', attr(fp, 3)); front.setAttribute('uv', attr(fuv, 2));
  const face = new THREE.MeshBasicMaterial({ map: texture(art.raster), toneMapped: false, alphaTest: art.opacity * art.opacity * 0.35, ...see }); scene.add(new THREE.Mesh(front, face));
  const sides = new THREE.BufferGeometry(); sides.setAttribute('position', attr(sp, 3)); sides.setAttribute('normal', attr(sn, 3)); sides.setAttribute('color', attr(sc, 3));
  scene.add(new THREE.Mesh(sides, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.8, ...see })));
  if (art.glow) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(region.w, region.h), new THREE.MeshBasicMaterial({ map: texture(art.glow), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(region.x + region.w / 2 - w / 2, h / 2 - region.y - region.h / 2, -thickness); m.renderOrder = -2; scene.add(m);
    Object.assign(bounds, { x0: region.x - w / 2, x1: region.x + region.w - w / 2, y0: h / 2 - region.y - region.h, y1: h / 2 - region.y });
  }
  // Tilt the object, not the lights.
  const pivot = new THREE.Group(); pivot.matrixAutoUpdate = false; for (const o of scene.children.filter(o => o.isMesh)) pivot.add(o); scene.add(pivot);
  return { scene, pivot, face, bounds, thickness, opacity: art.opacity };
}

const RAD = Math.PI / 180;
/** The turn given by the editor's tilt control. */
export const tiltMatrix = l => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-(l.rotateX || 0) * RAD, (l.rotateY || 0) * RAD, 0, 'YXZ'));
/** The same for a layer riding on a tilted card: `place` is its position on the card, `raise` how far its face stands out. */
export const ridingMatrix = (card, l, place, raise) => tiltMatrix(card).multiply(new THREE.Matrix4().makeTranslation(place.x, -place.y, raise)).multiply(new THREE.Matrix4().makeRotationZ(-place.turn * RAD)).multiply(tiltMatrix(l));

/** Pose a solid, with light falling on its face from the upper left. */
export function pose(solid, matrix, opacity = 1) {
  solid.pivot.matrix.copy(matrix); solid.pivot.updateMatrixWorld(true);
  const light = new THREE.Vector3(0, 0, 1).transformDirection(matrix).dot(new THREE.Vector3(-0.42, 0.5, 0.76)), see = solid.opacity * opacity;
  solid.face.color.setScalar(Math.min(1.05, Math.max(0.72, 1 + (light - 0.76) * 0.42))); solid.face.alphaTest = solid.opacity * see * 0.35;
  for (const o of solid.pivot.children) {
    const m = o.material, glow = o.renderOrder === -2; m.opacity = glow ? opacity : see;
    if (!glow && m.transparent !== see < 1) { m.transparent = see < 1; m.needsUpdate = true; }
  }
}

/**
 * Aim a camera that matches the editor's own perspective at everything in `boxes` ([{ matrix, x0, x1, y0, y1, thickness }]).
 * Returns the covered box in layer pixels.
 */
export function aim(boxes, { w, h, perspective }) {
  const P = Math.max(perspective || 1200, Math.hypot(w, h) * 0.6), v = new THREE.Vector3();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of boxes) for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [0, -b.thickness]) {
    v.set(x, y, z).applyMatrix4(b.matrix); const k = P / Math.max(P * 0.12, P - v.z);
    x0 = Math.min(x0, v.x * k); x1 = Math.max(x1, v.x * k); y0 = Math.min(y0, v.y * k); y1 = Math.max(y1, v.y * k);
  }
  x0 -= 2; y0 -= 2; x1 += 2; y1 += 2;
  const camera = new THREE.PerspectiveCamera(); camera.position.z = P; camera.updateMatrixWorld(true);
  camera.projectionMatrix.makePerspective(x0 * 0.05, x1 * 0.05, y1 * 0.05, y0 * 0.05, P * 0.05, P * 12); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return { camera, P, box: { x: x0 + w / 2, y: h / 2 - y1, w: x1 - x0, h: y1 - y0 } };
}
