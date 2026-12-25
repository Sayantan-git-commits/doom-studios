// Glass orb: The reusable DOOM glass orb over an artistic gradient.
// Everything is set from ctx.time alone, so any frame can be drawn in any order (see docs/architecture/composition-runtime.md).
import * as THREE from 'three';
let g;
DOOM.composition({
  setup(ctx) {
    g = new THREE.WebGLRenderer({ canvas: ctx.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    g.setPixelRatio(1); g.setSize(ctx.width, ctx.height, false); g.outputColorSpace = THREE.SRGBColorSpace;
  },
  update() { return true; },
  render(ctx) {
  },
});
