// Helpers an agent's three.js code can use: import { text3d, svgShape } from 'studio'. See MCP.md.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { loadFont, gradientTexture } from './scenes3d.js';
import { FONTS } from './maker.js';
export { gradientTexture, FONTS };

const material = v => (v?.isMaterial || Array.isArray(v) ? v : new THREE.MeshPhysicalMaterial({ color: v || '#ff914d', roughness: 0.3, clearcoat: 0.6 }));
const centred = g => { g.center(); return g; };
/** Solid lettering, centred. `font` is one of FONTS[].id; `material` a colour, a material, or [face, sides]. */
export async function text3d(text, { font = 'space', size = 1, depth = 0.3, bevel = 0.03, curveSegments = 10, material: m } = {}) {
  const f = FONTS.find(x => x.id === font); if (!f) throw Error('Unknown font "' + font + '". Use one of: ' + FONTS.map(x => x.id).join(', '));
  const g = new TextGeometry(String(text), { font: await loadFont(f.url), size, depth, curveSegments, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 4 });
  if (!g.attributes.position?.count) throw Error('This font has none of those characters.');
  return new THREE.Mesh(centred(g), material(m));
}
/** A box with soft edges. */
export const roundedBox = (w, h, d, radius = 0.08, m) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(radius, w / 2, h / 2, d / 2)), material(m));
/** A solid from an SVG path ("M0 0 L10 0 …"), centred and scaled to `height`. */
export function svgShape(path, { height = 1, depth = 0.25, bevel = 0.03, material: m } = {}) {
  const { paths } = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${String(path).replace(/[<>"&]/g, '')}"/></svg>`), shapes = paths.flatMap(p => SVGLoader.createShapes(p)); if (!shapes.length) throw Error('That SVG path has no closed shape.');
  const box = new THREE.Box2(); shapes.forEach(s => s.getPoints().forEach(p => box.expandByPoint(p))); const k = height / Math.max(1e-6, box.max.y - box.min.y);
  const g = new THREE.ExtrudeGeometry(shapes, { depth: depth / k, curveSegments: 16, bevelEnabled: bevel > 0, bevelThickness: bevel / k, bevelSize: bevel / k * 0.7, bevelOffset: -bevel / k * 0.7, bevelSegments: 4 });
  g.scale(k, k, k); g.rotateX(Math.PI); // SVG counts y downwards
  return new THREE.Mesh(centred(g), material(m));
}
/** A picture drawn with canvas commands, for labels and screens: canvasTexture(512, 512, ctx => { … }). */
export function canvasTexture(width, height, paint) {
  const c = document.createElement('canvas'); c.width = width; c.height = height; paint(c.getContext('2d'), width, height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
