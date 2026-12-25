/* Doom Studios component: Glass orb.
 * A physically based transmission orb (MeshPhysicalMaterial: transmission, IOR, iridescence, clearcoat, dispersion) with an
 * optional coloured core and a seeded surface wobble, plus a small studio of light panels for its reflections.
 * Import it in a composition as 'doom/components/glass-orb.js'. Pure functions of time: no clocks, no Math.random().
 *
 *   import * as THREE from 'three';
 *   import { createOrb, createStudioEnvironment } from 'doom/components/glass-orb.js';
 *   scene.environment = createStudioEnvironment(THREE, renderer, { key: '#f5f3ed', left: '#bca1ff', right: '#3055ff' });
 *   const orb = createOrb(THREE, { radius: 1, core: '#d0ff39' }); scene.add(orb.group);
 *   orb.pose(t, { wobble: .6, spin: .2 });   // in seek/render, from t alone
 */
export const VERSION = 1;

const NOISE = /* glsl */`
vec3 orbHash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx)*2.-1.;}
float orbNoise(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(mix(dot(orbHash3(i),f),dot(orbHash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(orbHash3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(orbHash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(orbHash3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(orbHash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(orbHash3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(orbHash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}`;

/** The orb. Options: radius, detail, tint (attenuation colour), roughness (.06–.12), ior (1.45), iridescence (.35–.65),
 *  thickness, dispersion, core (a colour, or null for clear glass), coreSize (0–1 of the radius), seed. */
export function createOrb(THREE, o = {}) {
  const r = o.radius ?? 1, seed = o.seed ?? 1;
  const group = new THREE.Group(); group.name = 'glass-orb';
  const uniforms = { uTime: { value: 0 }, uAmp: { value: 0 }, uSeed: { value: seed * 17.13 } };
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: o.roughness ?? 0.08, transmission: 1, thickness: o.thickness ?? 1.6 * r,
    ior: o.ior ?? 1.45, iridescence: o.iridescence ?? 0.5, iridescenceIOR: 1.32, iridescenceThicknessRange: [140, 520],
    clearcoat: 1, clearcoatRoughness: 0.035, specularIntensity: 1, envMapIntensity: o.envMapIntensity ?? 1.25,
    attenuationColor: new THREE.Color(o.tint || '#efeaff'), attenuationDistance: o.attenuation ?? 4.5 * r, dispersion: o.dispersion ?? 0.22,
  });
  glass.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'uniform float uTime,uAmp,uSeed;\n' + NOISE + '\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float orbW = orbNoise(normal*1.7 + vec3(uSeed, uTime*.55, uTime*.31)) * .6 + orbNoise(normal*3.4 + vec3(uTime*.4, uSeed, -uTime*.5)) * .4;
      transformed += normal * orbW * uAmp;`);
  };
  glass.customProgramCacheKey = () => 'doom-glass-orb-1';
  const shell = new THREE.Mesh(new THREE.SphereGeometry(r, o.detail ?? 160, Math.round((o.detail ?? 160) * .75)), glass);
  shell.name = 'glass'; group.add(shell);
  let core = null;
  if (o.core) {
    const c = new THREE.Color(o.core);
    core = new THREE.Mesh(new THREE.SphereGeometry(r * (o.coreSize ?? .34), 64, 48),
      new THREE.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: o.coreGlow ?? .55, roughness: .25, metalness: 0, clearcoat: .6 }));
    core.name = 'core'; group.add(core);
  }
  return {
    group, shell, core, material: glass, uniforms,
    /** Everything that moves, from t alone. wobble 0–1 (surface breathing), spin (turns a second), corePulse 0–1. */
    pose(t, p = {}) {
      uniforms.uTime.value = t;
      uniforms.uAmp.value = r * 0.035 * (p.wobble ?? 0.5);
      shell.rotation.y = t * Math.PI * 2 * (p.spin ?? 0.05);
      if (core) {
        const k = 1 + (p.corePulse ?? 0) * 0.18;
        core.scale.setScalar(k * (p.coreScale ?? 1));
        core.position.set(Math.sin(t * 0.9 + seed) * r * .05, Math.cos(t * 0.7 + seed) * r * .05, 0);
        core.visible = (p.coreScale ?? 1) > 0.001;
      }
    },
    dispose() { shell.geometry.dispose(); glass.dispose(); if (core) { core.geometry.dispose(); core.material.dispose(); } },
  };
}

/** A pre-filtered environment for glass: a dark room with a few soft light panels in chosen colours.
 *  key (the big softbox above), left, right, accent: CSS colours or null. intensity scales them all. */
export function createStudioEnvironment(THREE, renderer, o = {}) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(o.room || '#07070b');
  const k = o.intensity ?? 1;
  const panel = (color, power, w, h, pos, look) => {
    if (!color) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power * k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(...look); room.add(m);
  };
  panel(o.key ?? '#f5f3ed', 6, 9, 4, [0, 7, 3], [0, 0, 0]);          // softbox above and in front
  panel(o.left ?? '#bca1ff', 3.2, 1.6, 9, [-7, 0.5, 1], [0, 0, 0]);   // tall strip left
  panel(o.right ?? '#3055ff', 3.2, 1.6, 9, [7, 0.5, 0], [0, 0, 0]);   // tall strip right
  panel(o.accent ?? '#d0ff39', 2.2, 3.5, 1.1, [2.5, -5.5, 4], [0, 0, 0]); // low accent bounce
  panel(o.back ?? '#f5f3ed', 1.1, 12, 2.5, [0, 2, -8], [0, 0, 0]);      // a line of light behind, for the rim
  panel(o.fill ?? '#f5f3ed', .5, 14, 6, [0, -2, 8], [0, 0, 0]);         // a broad, dim fill from the front, so glass is never black
  panel(o.left ?? '#bca1ff', 1.2, 5, 5, [-5, -5, -3], [0, 0, 0]);       // a low wash of colour behind
  panel(o.right ?? '#3055ff', 1.2, 5, 5, [5, -4, -4], [0, 0, 0]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(room, o.blur ?? 0.07).texture; // soft: panels read as light, not as rectangles
  pm.dispose(); room.traverse(m => { m.geometry?.dispose?.(); m.material?.dispose?.(); });
  return tex;
}
