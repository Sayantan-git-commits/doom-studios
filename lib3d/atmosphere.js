// Chromatic Atmospheres: grainy, photographic light backgrounds, drawn by one full-screen shader.
// Everything is a pure function of (params, time), so the editor, the video timeline, the exports and the agents' tools draw the same picture.
//
//   light field (linear RGB, half float, fixed size)  →  optical blur  →  exposure, colour and grain at the final size
//
// The field always has the same number of pixels, whatever the output size, so a 4K export has exactly the preview's composition.
// Grain is sized against a picture 1080 px on its short side, so it looks equally coarse in every export.
import * as THREE from 'three';

export const MAX_LIGHTS = 6, MAX_STOPS = 8, VERSION = 1;
export const SIZES = [['Square', 1080, 1080], ['Portrait 4:5', 1080, 1350], ['Story 9:16', 1080, 1920], ['Landscape 16:9', 1920, 1080], ['4K story', 2160, 3840], ['4K landscape', 3840, 2160]]
  .map(([label, width, height]) => ({ label, width, height }));

// ---------------------------------------------------------------- settings
// key: [default, min, max]. clean() keeps every number inside these limits.
export const LIMITS = {
  exposure: [1, 0.2, 2.5], contrast: [1.06, 0.5, 1.8], saturation: [1.06, 0, 1.8], distortion: [0.44, 0, 1.2], diffusion: [0.56, 0, 1], direction: [0, -180, 180], curvature: [0, -1, 1],
};
export const LIGHT_LIMITS = {
  x: [0.5, -1, 2], y: [0.5, -1, 2], spreadX: [0.4, 0.04, 2], spreadY: [0.4, 0.04, 2], rotation: [0, -180, 180], intensity: [0.9, 0, 2],
  falloff: [1, 0.55, 1.6], asymmetry: [0.3, -0.85, 0.85], curvature: [0, -1.5, 1.5], distortion: [0.2, 0, 1.2], diffusion: [0.55, 0, 1],
};
export const GRAIN_LIMITS = {
  shadow: [0.035, 0, 0.12], mid: [0.016, 0, 0.08], highlight: [0.0045, 0, 0.05], size: [1.15, 0.5, 4], roughness: [0.5, 0, 1], contrast: [1, 0.4, 2], density: [1, 0.15, 1], coarse: [0.25, 0, 1],
};
export const MOTION_LIMITS = {
  duration: [12, 2, 60], drift: [0.35, 0, 1], breathe: [0.3, 0, 1], rotate: [0.2, 0, 1], flow: [0.4, 0, 1], diffusion: [0.25, 0, 1], intensity: [0.25, 0, 1], morph: [0, 0, 1], grain: [0.35, 0, 1],
};

const C = (color, at) => ({ color, at }), L = (x, y, spreadX, spreadY, rotation, rest, ramp) => ({ x, y, spreadX, spreadY, rotation, ...rest, ramp });
// A ramp colour is a palette slot ("p1") or its own "#rrggbb". Slot p0 is the dark ground and always sits at 0.
const RAW = [
  { id: 'chromatic-lime', name: 'Chromatic Lime', palette: ['#080808', '#7650DD', '#404D17', '#A9C83C', '#FFFFF4'], seed: 42, lights: [
    L(0.98, 0.2, 0.3, 0.86, 24, { intensity: 0.98, asymmetry: -0.45, curvature: 0.42, falloff: 1.05 }, [C('p2', 0.34), C('p3', 0.68), C('p4', 0.97)]),
    L(0.4, 0.02, 0.24, 0.62, 38, { intensity: 0.82, asymmetry: 0.4, curvature: 0.5, falloff: 1 }, [C('#2A1C55', 0.36), C('p1', 0.86), C('#B9A4F4', 1)]),
    L(0.06, 1.06, 0.62, 0.2, -14, { intensity: 0.55, asymmetry: 0.3, curvature: -0.3 }, [C('#1B1433', 0.4), C('p1', 1)])] },
  { id: 'champagne-noir', name: 'Champagne Noir', palette: ['#080808', '#30251C', '#8B6D50', '#D2B59A', '#F8E8D0'], seed: 77, lights: [
    L(0.06, 0.2, 0.34, 1.2, -40, { intensity: 0.98, asymmetry: 0.5, curvature: -0.3 }, [C('p1', 0.25), C('p2', 0.52), C('p3', 0.76), C('p4', 0.98)]),
    L(1.04, 0.92, 0.5, 0.24, -22, { intensity: 0.68, asymmetry: -0.3, curvature: 0.3 }, [C('p1', 0.35), C('p2', 0.78), C('p3', 1)])] },
  { id: 'emerald-atmosphere', name: 'Emerald Atmosphere', palette: ['#070D0B', '#103D31', '#179C73', '#70E6B8', '#D9FFF0'], seed: 33, lights: [
    L(0.16, 1.02, 0.95, 0.27, -16, { intensity: 0.98, asymmetry: 0.2, curvature: 0.5 }, [C('p1', 0.28), C('p2', 0.56), C('p3', 0.8), C('p4', 0.99)]),
    L(1.02, 0.1, 0.22, 0.6, 30, { intensity: 0.62, asymmetry: -0.4, curvature: -0.4 }, [C('p1', 0.45), C('p2', 1)])] },
  { id: 'cobalt-midnight', name: 'Cobalt Midnight', palette: ['#070810', '#191A52', '#3448C7', '#6B98FA', '#E1EEFF'], seed: 54, lights: [
    L(0.78, 0.98, 0.3, 0.9, 42, { intensity: 0.96, asymmetry: -0.5, curvature: 0.55 }, [C('p1', 0.26), C('p2', 0.55), C('p3', 0.8), C('p4', 0.99)]),
    L(0.02, 0.06, 0.5, 0.26, 26, { intensity: 0.66, asymmetry: 0.35, curvature: 0.3 }, [C('p1', 0.42), C('p2', 1)])] },
  { id: 'solar-ember', name: 'Solar Ember', palette: ['#0C0808', '#54251A', '#CB5428', '#FCA565', '#FFEACD'], seed: 8, lights: [
    L(0.94, 0.94, 0.88, 0.28, 34, { intensity: 0.98, asymmetry: -0.35, curvature: -0.5 }, [C('p1', 0.27), C('p2', 0.55), C('p3', 0.8), C('p4', 0.99)]),
    L(0.04, 0.02, 0.3, 0.5, -36, { intensity: 0.56, asymmetry: 0.4, curvature: 0.35 }, [C('p1', 0.5), C('p2', 1)])] },
  { id: 'obsidian-silver', name: 'Obsidian Silver', palette: ['#080808', '#292C30', '#777E87', '#C8CDD2', '#FFFFFF'], seed: 49, lights: [
    L(0.78, 0.2, 0.3, 1.2, 38, { intensity: 0.96, asymmetry: 0.5, curvature: 0.36 }, [C('p1', 0.3), C('p2', 0.6), C('p3', 0.84), C('p4', 1)]),
    L(0.02, 1.02, 0.6, 0.22, -20, { intensity: 0.62, asymmetry: -0.3, curvature: -0.35 }, [C('p1', 0.4), C('p2', 1)])] },
];

const HEX = /^#[0-9a-f]{6}$/i, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const pick = (from, limits) => Object.fromEntries(Object.entries(limits).map(([k, [d, a, b]]) => [k, Number.isFinite(from?.[k]) ? clamp(from[k], a, b) : d]));
const seedOf = v => (Number.isFinite(v) ? Math.abs(Math.trunc(v)) % 1e6 : 1);

/** Complete, safe settings from anything: a saved project, an agent's request or a preset. Unknown keys are dropped. */
export function clean(raw = {}) {
  const base = RAW.find(p => p.id === raw?.preset) || RAW[0], src = raw && typeof raw === 'object' ? raw : {};
  const palette = (Array.isArray(src.palette) ? src.palette : []).filter(c => typeof c === 'string' && HEX.test(c)).slice(0, 8); if (palette.length < 2) palette.splice(0, 9, ...base.palette);
  const color = c => (typeof c === 'string' && (HEX.test(c) || (/^p[0-7]$/.test(c) && +c[1] < palette.length)) ? c : null);
  const lights = (Array.isArray(src.lights) && src.lights.length ? src.lights : base.lights).slice(0, MAX_LIGHTS).map(l => {
    const ramp = (Array.isArray(l?.ramp) ? l.ramp : []).map(s => ({ color: color(s?.color), at: s?.at })).filter(s => s.color && Number.isFinite(s.at)).map(s => ({ color: s.color, at: clamp(s.at, 0.02, 1) })).sort((a, b) => a.at - b.at).slice(0, MAX_STOPS);
    return { ...pick(l, LIGHT_LIMITS), ramp: ramp.length ? ramp : palette.slice(1).map((_, i, all) => ({ color: 'p' + (i + 1), at: (i + 1) / all.length })) };
  });
  const morphTo = (Array.isArray(src.morphTo) ? src.morphTo : []).filter(c => typeof c === 'string' && HEX.test(c)).slice(0, 8);
  const keys = (Array.isArray(src.keyframes) ? src.keyframes : []).filter(k => k && Number.isFinite(k.at) && k.set && typeof k.set === 'object').slice(0, 24)
    .map(k => ({ at: clamp(k.at, 0, 1), set: Object.fromEntries(Object.entries(k.set).filter(([path, v]) => (limitOf(path) && Number.isFinite(v) && lights[+(path.match(/^lights\.(\d)/)?.[1] ?? 0)]) || (/^palette\.[0-7]$/.test(path) && HEX.test(v) && +path[8] < palette.length)).map(([p, v]) => [p, typeof v === 'number' ? clamp(v, limitOf(p)[1], limitOf(p)[2]) : v])) }))
    .filter(k => Object.keys(k.set).length).sort((a, b) => a.at - b.at);
  return { version: VERSION, preset: base.id, name: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 80) : base.name, seed: seedOf(src.seed ?? base.seed), palette, lights,
    ...pick(src, LIMITS), blend: src.blend === 'oklch' ? 'oklch' : 'oklab', grain: { ...pick(src.grain, GRAIN_LIMITS), seed: seedOf(src.grain?.seed ?? src.seed ?? base.seed) }, motion: pick(src.motion, MOTION_LIMITS), morphTo, keyframes: keys };
}
/** The limits behind a path such as "exposure", "grain.size" or "lights.0.x", or undefined. Used by keyframes, the editor and GSAP. */
export function limitOf(path) {
  const [a, b, c] = String(path).split('.'); if (a === 'lights') return /^[0-5]$/.test(b) && Object.hasOwn(LIGHT_LIMITS, c) ? LIGHT_LIMITS[c] : undefined;
  const group = { grain: GRAIN_LIMITS, motion: MOTION_LIMITS }[a]; if (group) return Object.hasOwn(group, b) ? group[b] : undefined; return b === undefined && Object.hasOwn(LIMITS, a) ? LIMITS[a] : undefined;
}
/** [default, least, most] of every number, for people and agents who write settings by hand. */
export const describe = () => ({ look: LIMITS, light: LIGHT_LIMITS, grain: GRAIN_LIMITS, motion: MOTION_LIMITS });
/** What clean() would drop or limit, in words, so that a mistake is not silently replaced by a default. */
export function problems(raw) {
  const out = [], group = (o, limits, where, more = []) => { if (o === undefined) return; if (!o || typeof o !== 'object') { out.push(`${where} must be an object.`); return; } for (const [k, v] of Object.entries(o)) { if (more.includes(k)) continue; const l = Object.hasOwn(limits, k) && limits[k]; if (!l) out.push(`${where}${where && '.'}${k} is not a setting and was ignored.`); else if (!Number.isFinite(v)) out.push(`${where}${where && '.'}${k} must be a number; ${l[0]} was used.`); else if (v < l[1] || v > l[2]) out.push(`${where}${where && '.'}${k} was limited to ${l[1]}..${l[2]}.`); } };
  group(raw, LIMITS, '', ['version', 'preset', 'name', 'seed', 'palette', 'lights', 'blend', 'grain', 'motion', 'morphTo', 'keyframes']); group(raw?.grain, GRAIN_LIMITS, 'grain', ['seed']); group(raw?.motion, MOTION_LIMITS, 'motion');
  if (raw?.preset !== undefined && !RAW.some(p => p.id === raw.preset)) out.push(`There is no preset "${raw.preset}"; Chromatic Lime was used as the base.`);
  for (const k of ['palette', 'morphTo']) (Array.isArray(raw?.[k]) ? raw[k] : []).forEach((c, i) => { if (typeof c !== 'string' || !HEX.test(c)) out.push(`${k}.${i} must look like #7650DD and was ignored.`); });
  (Array.isArray(raw?.lights) ? raw.lights : []).forEach((l, i) => { if (i >= MAX_LIGHTS) out.push(`Only ${MAX_LIGHTS} lights are used.`); else group(l, LIGHT_LIMITS, 'lights.' + i, ['ramp']); });
  const kept = clean(raw).keyframes; (Array.isArray(raw?.keyframes) ? raw.keyframes : []).forEach((k, i) => { const same = kept.find(x => x.at === k?.at); for (const path of Object.keys(k?.set || {})) if (!same || !(path in same.set)) out.push(`keyframes.${i}: "${path}" cannot be animated or has a wrong value.`); });
  return out;
}
export const PRESETS = RAW.map(p => clean({ ...p, preset: p.id }));
export const preset = id => { const p = PRESETS.find(p => p.id === id || p.preset === id); return p && JSON.parse(JSON.stringify(p)); };

export function random(seed) { let a = (seed * 2654435761 + 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A new arrangement of the same colours. The same seed always gives the same arrangement. */
export function randomize(raw, seed) {
  const p = clean(raw), r = random(seed), between = (a, b) => a + (b - a) * r(), sign = () => (r() < 0.5 ? -1 : 1), round = v => Math.round(v * 1000) / 1000;
  // Lights enter from outside or along an edge, and are long and narrow: that is what keeps them from reading as blobs.
  const first = Math.floor(r() * 4), EDGE = [[() => between(0.1, 0.9), () => between(-0.06, 0.2)], [() => between(0.8, 1.06), () => between(0.1, 0.9)], [() => between(0.1, 0.9), () => between(0.8, 1.06)], [() => between(-0.06, 0.2), () => between(0.1, 0.9)]];
  p.lights = p.lights.map((l, i) => {
    const side = (first + i * 2 + (i > 1 ? 1 : 0)) % 4, [x, y] = EDGE[side], lead = i === 0, long = between(lead ? 0.95 : 0.6, lead ? 1.35 : 0.95), thin = between(lead ? 0.3 : 0.22, lead ? 0.46 : 0.34), along = side % 2 ? between(15, 50) : between(-50, 50);
    return Object.fromEntries(Object.entries({ ...l, x: x(), y: y(), spreadX: thin, spreadY: long, rotation: along + (side % 2 ? 0 : 60 * sign()), intensity: lead ? between(0.92, 1) : between(0.5, 0.82), asymmetry: between(0.25, 0.6) * sign(), curvature: between(0.12, 0.42) * sign(), falloff: between(0.92, 1.12) }).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v]));
  });
  p.seed = seedOf(seed); p.grain.seed = p.seed; p.curvature = round(between(-0.25, 0.25)); p.keyframes = []; return clean(p);
}

// ---------------------------------------------------------------- colour (OKLab)
const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toDisplay = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hexLinear = h => [1, 3, 5].map(i => toLinear(parseInt(h.slice(i, i + 2), 16) / 255));
export function toLab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const labHex = lab => '#' + fromLab(lab).map(v => Math.round(clamp(toDisplay(clamp(v, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join('');
export const mixHex = (a, b, t) => { const x = toLab(hexLinear(a)), y = toLab(hexLinear(b)); return labHex(x.map((v, i) => mix(v, y[i], t))); };

/** A smooth curve through the stops (monotone cubic), so no colour change has a visible corner. */
function curve(xs, ys) {
  const n = xs.length, d = [], m = Array(n).fill(0); for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = xs[i] - xs[i - 1], b = xs[i + 1] - xs[i], w1 = 2 * b + a, w2 = b + 2 * a; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  return x => { if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1]; let i = 0; while (x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]; };
}
const LUT = 512;
function rampRow(out, row, light, palette, blend) {
  const stops = [{ color: palette[0], at: 0 }, ...light.ramp.map(s => ({ color: s.color[0] === 'p' ? palette[+s.color[1]] : s.color, at: s.at }))], xs = [], labs = [];
  for (const s of stops) { if (xs.length && s.at - xs.at(-1) < 1e-3) continue; xs.push(s.at); labs.push(toLab(hexLinear(s.color))); }
  let axes; if (blend === 'oklch') { let last = null; axes = labs.map(([l, a, b]) => { const c = Math.hypot(a, b); let h = Math.atan2(b, a); if (c < 0.012) h = last ?? h; else if (last !== null) { while (h - last > Math.PI) h -= 2 * Math.PI; while (last - h > Math.PI) h += 2 * Math.PI; } last = h; return [l, c, h]; }); if (labs.length > 1 && Math.hypot(labs[0][1], labs[0][2]) < 0.012) axes[0][2] = axes[1][2]; } else axes = labs;
  const f = [0, 1, 2].map(k => curve(xs, axes.map(v => v[k])));
  for (let i = 0; i < LUT; i++) { let v = f.map(g => g(i / (LUT - 1))); if (blend === 'oklch') v = [v[0], v[1] * Math.cos(v[2]), v[1] * Math.sin(v[2])]; const rgb = fromLab(v); for (let k = 0; k < 3; k++) out[(row * LUT + i) * 4 + k] = THREE.DataUtils.toHalfFloat(Math.max(0, rgb[k])); out[(row * LUT + i) * 4 + 3] = THREE.DataUtils.toHalfFloat(1); }
}

// ---------------------------------------------------------------- time
const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
/** The settings at a moment from the keyframes alone. The last keyframe eases back into the first, so the loop has no seam. */
export function keyed(raw, f) {
  const p = JSON.parse(JSON.stringify(raw));
  for (const path of new Set(p.keyframes.flatMap(k => Object.keys(k.set)))) {
    const keys = p.keyframes.filter(k => path in k.set), n = keys.length; let i = keys.findLastIndex(k => k.at <= f); if (i < 0) i = n - 1; const from = keys[i], to = keys[(i + 1) % n]; let gap = to.at - from.at, gone = f - from.at; if (gap <= 0) gap += 1; if (gone < 0) gone += 1;
    const t = n === 1 ? 0 : ease(clamp(gone / gap, 0, 1)), x = from.set[path], y = to.set[path], ks = path.split('.'), last = ks.pop(); ks.reduce((o, k) => o[k], p)[last] = typeof x === 'number' ? mix(x, y, t) : mixHex(x, y, t);
  }
  return p;
}
/**
 * The settings at a moment. `phase` runs 0..1 over one loop, and 0 and 1 are the same picture.
 * Keyframes come first, then the ambient motion on top; every ambient movement is a whole number of turns per loop.
 */
export function pose(raw, phase = 0) {
  const f = ((phase % 1) + 1) % 1, p = keyed(raw, f), a = f * Math.PI * 2, r = random(p.seed + 17), m = p.motion;
  const wave = (turns, at) => Math.sin(a * turns + at), home = fn => fn(a) - fn(0); // ambient motion starts from the still picture
  p.lights.forEach(l => {
    const q = Array.from({ length: 7 }, () => r() * Math.PI * 2), away = (turns, at) => home(v => Math.sin(v * turns + at));
    l.x += away(1, q[0]) * 0.085 * m.drift; l.y += away(1, q[1]) * 0.085 * m.drift; l.rotation += away(1, q[2]) * 13 * m.rotate; const b = 1 + away(1, q[3]) * 0.13 * m.breathe; l.spreadX *= b; l.spreadY *= 2 - b;
    l.intensity *= 1 + away(1, q[4]) * 0.1 * m.intensity; l.curvature += away(1, q[5]) * 0.16 * m.flow;
  });
  p.diffusion = clamp(p.diffusion + home(Math.cos) * -0.16 * m.diffusion, 0, 1);
  if (m.morph > 0) { const to = p.morphTo.length ? p.morphTo : p.palette.map((c, i) => (i ? turnHue(c, 34) : c)), t = m.morph * (0.5 - 0.5 * Math.cos(a)); p.palette = p.palette.map((c, i) => mixHex(c, to[Math.min(i, to.length - 1)], t)); }
  p.flowAt = [Math.cos(a) - 1, Math.sin(a), wave(1, 2.1) - Math.sin(2.1), Math.cos(a + 2.1) - Math.cos(2.1)].map(v => v * 0.16 * m.flow); p.phase = f; return p;
}
export function turnHue(hex, degrees) { const [l, a, b] = toLab(hexLinear(hex)), t = degrees * Math.PI / 180; return labHex([l, a * Math.cos(t) - b * Math.sin(t), a * Math.sin(t) + b * Math.cos(t)]); }

// ---------------------------------------------------------------- shaders
const VERT = 'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; out vec4 o;\n';
const LAB = `
vec3 toLab(vec3 c){ vec3 v = pow(max(mat3(0.4122214708,0.2119034982,0.0883024619, 0.5363325363,0.6806995451,0.2817188376, 0.0514459929,0.1073969566,0.6299787005) * c, 0.0), vec3(1.0/3.0)); return mat3(0.2104542553,1.9779984951,0.0259040371, 0.7936177850,-2.4285922050,0.7827717662, -0.0040720468,0.4505937099,-0.8086757660) * v; }
vec3 fromLab(vec3 c){ vec3 v = mat3(1.0,1.0,1.0, 0.3963377774,-0.1055613458,-0.0894841775, 0.2158037573,-0.0638541728,-1.2914855480) * c; return mat3(4.0767416621,-1.2684380046,-0.0041960863, -3.3077115913,2.6097574011,-0.7034186147, 0.2309699292,-0.3413193965,1.7076147010) * (v*v*v); }`;
const FIELD = HEAD + `
const int N = ${MAX_LIGHTS};
uniform int uCount; uniform vec4 uA[N], uB[N], uC[N]; uniform sampler2D uRamp; uniform vec3 uBase; uniform vec2 uAspect; uniform float uOver, uDistort, uDirection, uCurve; uniform vec2 uSeed; uniform vec4 uFlow;
${LAB}
vec3 perm(vec3 x){ return mod(((x * 34.0) + 10.0) * x, 289.0); }
float simplex(vec2 v){ const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
 vec2 i = floor(v + dot(v, C.yy)), x0 = v - i + dot(i, C.xx), i1 = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0); vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.0);
 vec3 p = perm(perm(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)), m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); m = m * m; m = m * m;
 vec3 x = 2.0 * fract(p * C.www) - 1.0, h = abs(x) - 0.5, a0 = x - floor(x + 0.5); m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h); vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw; return 130.0 * dot(m, g); }
float fbm(vec2 p){ return simplex(p) * 0.82 + simplex(p * 1.83 + 17.3) * 0.15 + simplex(p * 3.31 + 41.7) * 0.03; }
vec2 turn(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x + s * p.y, -s * p.x + c * p.y); }
void main(){
 vec2 uv = vec2(vUv.x, 1.0 - vUv.y); uv = (uv - 0.5) * uOver + 0.5;
 vec2 p = turn((uv - 0.5) * uAspect, uDirection); p.x += uCurve * 0.55 * p.y * p.y; p.y += uCurve * 0.2 * p.x * p.x;
 // Two rounds of low-frequency warping: the second one is bent by the first, which folds the light the way smoke or fabric would.
 vec2 w = vec2(fbm(p * 0.58 + uSeed + uFlow.xy), fbm(p * 0.58 + uSeed.yx + 9.2 + uFlow.zw)), w2 = vec2(fbm(p * 0.7 + w * 0.6 + uSeed * 1.7 + uFlow.zw), fbm(p * 0.7 + w * 0.6 - uSeed + 4.4 + uFlow.yx));
 vec3 sum = uBase, dom = vec3(0.0); float weight = 1e-4, chroma = 0.0;
 for (int i = 0; i < N; i++) { if (i >= uCount) break; vec4 A = uA[i], B = uB[i], K = uC[i];
  vec2 q = p - (A.xy - 0.5) * uAspect; q += w2 * (uDistort * 0.34 + K.y * 0.3); q = turn(q, B.x); q.x += K.x * q.y * q.y;
  q /= A.zw; q.x /= 1.0 + B.w * q.x / sqrt(1.0 + q.x * q.x); float side = 1.0 + 0.3 * B.w * q.y / sqrt(1.0 + q.y * q.y); q.y /= side;
  float r2 = dot(q, q) + 1e-4, body = exp(-pow(r2, B.z)), halo = 1.0 / ((1.0 + r2) * (1.0 + r2)); // the halo is the long tail a real lens gives a bright light
  float e = B.y * mix(body, halo, K.z * 0.42); e = e / pow(1.0 + pow(e, 8.0), 0.125);
  vec3 c = texture(uRamp, vec2((clamp(e, 0.0, 1.0) * ${LUT - 1}.0 + 0.5) / ${LUT}.0, (float(i) + 0.5) / float(N))).rgb, add = max(c - uBase, 0.0); vec3 lab = toLab(c); float k = pow(e, 1.6) + 1e-5;
  sum += add; dom += c * k; chroma += length(lab.yz) * k; weight += k; }
 // Where two colours meet, the stronger one leads. A plain sum would turn opposite hues into grey.
 vec3 lead = dom / weight, c = mix(sum, max(lead, sum * dot(lead, vec3(0.3333)) / max(dot(sum, vec3(0.3333)), 1e-4)), 0.55); vec3 lab = toLab(c); float have = length(lab.yz), want = chroma / weight;
 lab.yz *= 1.0 + 0.5 * smoothstep(0.0, 0.05, have) * clamp(want / max(have, 1e-3) - 1.0, 0.0, 1.0); o = vec4(max(fromLab(lab), 0.0), 1.0); }`;
const BLUR = HEAD + `uniform sampler2D uMap; uniform vec2 uStep;
void main(){ vec3 c = vec3(0.0); float t = 0.0; for (int i = -12; i <= 12; i++) { float x = float(i) / 12.0, w = exp(-x * x * 4.0); c += texture(uMap, vUv + uStep * x).rgb * w; t += w; } o = vec4(c / t, 1.0); }`;
const FINISH = HEAD + `
uniform sampler2D uMap, uBlue; uniform vec2 uMapSize, uSize; uniform float uOver, uExposure, uContrast, uSaturation, uBasis, uGrainTime, uGrainMove; uniform vec4 uGrain, uGrain2; uniform float uGrainSeed;
${LAB}
vec4 cubic(float v){ vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v, s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
vec3 smoothMap(vec2 uv){ vec2 t = uv * uMapSize - 0.5, f = fract(t); t -= f; vec4 xc = cubic(f.x), yc = cubic(f.y), c = t.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), off = (c + vec4(xc.yw, yc.yw) / s) / uMapSize.xxyy; float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
 return mix(mix(texture(uMap, off.yw).rgb, texture(uMap, off.xw).rgb, sx), mix(texture(uMap, off.yz).rgb, texture(uMap, off.xz).rgb, sx), sy); }
uvec3 hash3(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
// Film grain: a random speck in every cell, never a repeating tile. Dividing by the weights keeps its strength the same at every size.
float specks(vec2 p, float seed, float rough, float density){ vec2 b = floor(p); float n = 0.0, w = 0.0, k = mix(1.1, 4.5, rough);
 for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 cell = b + vec2(float(x), float(y)); vec3 r = vec3(hash3(uvec3(ivec3(ivec2(cell) + 32768, int(seed))))) / 4294967295.0; vec2 d = cell + r.xy - p; float g = exp(-dot(d, d) * k);
  uvec3 h = hash3(uvec3(ivec3(ivec2(cell) + 91138, int(seed) + 7))); vec3 s = vec3(h) / 4294967295.0; float v = (r.z + s.x + s.y - 1.5) * 2.0; n += v * g * step(s.z, density); w += g * g; }
 return n / sqrt(w * max(density, 0.05)); }
// Specks close to one pixel are drawn on the pixels themselves: a separate grid of nearly the same pitch would beat against them and show as a weave.
float fineSpecks(float size, float seed, float rough, float density){ float n = 0.0, w = 0.0, k = 0.5 / max(0.02, pow(size * mix(0.44, 0.26, rough), 2.0)); ivec2 at = ivec2(gl_FragCoord.xy);
 for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float g = exp(-float(x * x + y * y) * k); if (g < 0.002) continue; uvec3 h = hash3(uvec3(ivec3(at + ivec2(x, y) + 32768, int(seed)))), j = hash3(h + 77u); vec4 s = vec4(vec3(h), float(j.x)) / 4294967295.0; n += (s.x + s.y + s.w - 1.5) * 2.0 * g * step(s.z, density); w += g * g; }
 return n / sqrt(w * max(density, 0.05)); }
float grainAt(float seed){ float size = uBasis * uGrain.w; vec2 px = gl_FragCoord.xy / size; float fine = size < 2.6 ? fineSpecks(size, seed, uGrain2.x, uGrain2.z) : specks(px, seed, uGrain2.x, uGrain2.z), coarse = specks(px / 3.1 + 211.0, seed + 31.0, 0.3, 1.0); float n = (fine + coarse * uGrain2.w * 0.55) / sqrt(1.0 + uGrain2.w * uGrain2.w * 0.3); return sign(n) * pow(abs(n), 1.0 / uGrain2.y); }
void main(){
 vec3 c = smoothMap((vUv - 0.5) / uOver + 0.5) * uExposure;
 vec3 lab = toLab(c); float pivot = 0.46; lab.x = lab.x < pivot ? pivot * pow(max(lab.x, 0.0) / pivot, uContrast) : lab.x + (uContrast - 1.0) * (lab.x - pivot) * (1.0 - clamp(lab.x, 0.0, 1.0)); lab.yz *= uSaturation * mix(uContrast, 1.0, 0.6); c = max(fromLab(lab), 0.0);
 // Highlights roll off together, so bright colours stay colourful instead of clipping channel by channel.
 float top = max(max(c.r, c.g), c.b), soft = top / pow(1.0 + pow(top, 6.0), 1.0 / 6.0); c *= soft / max(top, 1e-5); c = mix(c, vec3(soft), smoothstep(1.0, 3.0, top) * 0.35);
 vec3 d = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
 float y = dot(d, vec3(0.2627, 0.678, 0.0593)), amount = mix(mix(uGrain.x, uGrain.y, smoothstep(0.02, 0.42, y)), uGrain.z, smoothstep(0.42, 0.9, y));
 float n; if (uGrainMove > 0.0) { float t = uGrainTime, k = floor(t), f = smoothstep(0.0, 1.0, t - k) * 1.5707963; n = grainAt(uGrainSeed + mod(k, uGrainMove) * 101.0) * cos(f) + grainAt(uGrainSeed + mod(k + 1.0, uGrainMove) * 101.0) * sin(f); } else n = grainAt(uGrainSeed);
 n = clamp(n, -2.8, 2.8) * amount; // near black the dark half of the grain would be cut off and lift the ground to grey, so that much is taken back
 float z = y / max(amount, 1e-4), lift = amount * (0.3989 * exp(-0.5 * z * z) - z * 0.5 * (1.0 - tanh(z * 0.8))); d += n - max(lift, 0.0) * 1.0;
 vec2 u = texelFetch(uBlue, ivec2(mod(gl_FragCoord.xy, 64.0)), 0).rg; d += (u.r - u.g) / 255.0; o = vec4(clamp(d, 0.0, 1.0), 1.0); }`;

/** 64 x 64 blue noise (void and cluster), made once. It only hides the last 1/255 step, so its tile can never be seen. */
let blue = null;
function blueNoise() {
  if (blue) return blue; const n = 64, data = new Uint8Array(n * n * 4), R = 6, kernel = []; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) kernel.push([x, y, Math.exp(-(x * x + y * y) / 4.5)]);
  for (let ch = 0; ch < 2; ch++) {
    const r = random(900 + ch), e = new Float32Array(n * n), on = new Uint8Array(n * n), order = []; for (let i = 0; i < n * n; i++) e[i] = r() * 1e-4;
    for (let k = 0; k < n * n; k++) { let best = 0, low = Infinity; for (let i = 0; i < n * n; i++) if (!on[i] && e[i] < low) { low = e[i]; best = i; } on[best] = 1; order.push(best); const bx = best % n, by = (best / n) | 0; for (const [x, y, w] of kernel) e[((by + y + n) % n) * n + ((bx + x + n) % n)] += w; }
    order.forEach((i, rank) => { data[i * 4 + ch] = (rank * 255) / (n * n - 1); });
  }
  blue = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); blue.needsUpdate = true; return blue;
}

// ---------------------------------------------------------------- renderer
const FIELD_PIXELS = 640 * 640, OVERSCAN = 1.3;
export class AtmosphereRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ ...(canvas ? { canvas } : {}), antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1); this.renderer.autoClear = false; const ok = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float'); this.float = ok;
    const target = () => new THREE.WebGLRenderTarget(4, 4, { type: ok ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.a = target(); this.b = target();
    this.ramp = new THREE.DataTexture(new Uint16Array(LUT * MAX_LIGHTS * 4), LUT, MAX_LIGHTS, THREE.RGBAFormat, THREE.HalfFloatType); this.ramp.minFilter = this.ramp.magFilter = THREE.LinearFilter;
    const vecs = () => Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()), U = o => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }])), V2 = THREE.Vector2, V4 = THREE.Vector4;
    const make = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + VERT, fragmentShader, uniforms: U(uniforms), depthTest: false, depthWrite: false });
    this.field = make(FIELD, { uCount: 0, uA: vecs(), uB: vecs(), uC: vecs(), uRamp: this.ramp, uBase: new THREE.Vector3(), uAspect: new V2(), uOver: OVERSCAN, uDistort: 0, uDirection: 0, uCurve: 0, uSeed: new V2(), uFlow: new V4() });
    this.blur = make(BLUR, { uMap: null, uStep: new V2() });
    this.finish = make(FINISH, { uMap: null, uBlue: blueNoise(), uMapSize: new V2(), uSize: new V2(), uOver: OVERSCAN, uExposure: 1, uContrast: 1, uSaturation: 1, uBasis: 1, uGrain: new V4(), uGrain2: new V4(), uGrainSeed: 0, uGrainTime: 0, uGrainMove: 0 });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.mesh = new THREE.Mesh(g, this.field); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.camera = new THREE.Camera();
  }
  get canvas() { return this.renderer.domElement; }
  pass(material, target) { this.mesh.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.camera); }
  /**
   * Draw cleaned settings. `phase` is 0..1 through the loop. `basis` overrides the grain scale, for a small preview that should show the grain of the full-size picture.
   */
  render(params, { width, height, phase = 0, basis } = {}) {
    const p = pose(params, phase), aspect = width / height, f = this.field.uniforms, w = Math.round(Math.sqrt(FIELD_PIXELS * aspect)), h = Math.round(FIELD_PIXELS / w);
    if (this.canvas.width !== width || this.canvas.height !== height) this.renderer.setSize(width, height, false); this.a.setSize(w, h); this.b.setSize(w, h);
    p.lights.forEach((l, i) => { rampRow(this.ramp.image.data, i, l, p.palette, p.blend); f.uA.value[i].set(l.x, l.y, l.spreadX, l.spreadY); f.uB.value[i].set(l.rotation * Math.PI / 180, l.intensity, l.falloff, l.asymmetry); f.uC.value[i].set(l.curvature, l.distortion, l.diffusion, 0); }); this.ramp.needsUpdate = true;
    const r = random(p.seed); f.uCount.value = p.lights.length; f.uBase.value.set(...hexLinear(p.palette[0])); f.uAspect.value.set(Math.sqrt(aspect), 1 / Math.sqrt(aspect)); f.uDistort.value = p.distortion; f.uDirection.value = p.direction * Math.PI / 180; f.uCurve.value = p.curvature; f.uSeed.value.set(r() * 80, r() * 80); f.uFlow.value.set(...p.flowAt);
    this.pass(this.field, this.a); const reach = (0.012 + 0.17 * p.diffusion * p.diffusion + 0.05 * p.diffusion) / OVERSCAN;
    for (const k of [1, 0.55]) for (const [from, to, x, y] of [[this.a, this.b, 1 / Math.sqrt(aspect), 0], [this.b, this.a, 0, Math.sqrt(aspect)]]) { this.blur.uniforms.uMap.value = from.texture; this.blur.uniforms.uStep.value.set(x * reach * k, y * reach * k); this.pass(this.blur, to); }
    const u = this.finish.uniforms, g = p.grain, moves = p.motion.grain > 0 ? Math.max(2, Math.round(p.motion.duration * (1 + 11 * p.motion.grain))) : 0;
    u.uMap.value = this.a.texture; u.uMapSize.value.set(w, h); u.uSize.value.set(width, height); u.uExposure.value = p.exposure; u.uContrast.value = p.contrast; u.uSaturation.value = p.saturation; u.uBasis.value = basis ?? Math.min(width, height) / 1080; u.uGrain.value.set(g.shadow, g.mid, g.highlight, g.size); u.uGrain2.value.set(g.roughness, g.contrast, g.density, g.coarse); u.uGrainSeed.value = g.seed % 9973; u.uGrainMove.value = moves; u.uGrainTime.value = p.phase * moves;
    this.pass(this.finish, null); return this.canvas;
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.ramp.dispose(); for (const m of [this.field, this.blur, this.finish]) m.dispose(); this.mesh.geometry.dispose(); this.renderer.dispose(); }
}

// ---------------------------------------------------------------- pictures
let shared = null;
/** Draw into the shared hidden canvas. Use the result before the next call. */
export function draw(raw, { width, height, phase = 0, basis } = {}) { shared ??= new AtmosphereRenderer(); return shared.render(clean(raw), { width: Math.round(clamp(width, 2, 4096)), height: Math.round(clamp(height, 2, 4096)), phase, basis }); }
/** A picture file as a Blob: image/png, image/jpeg or image/webp. */
export function blob(raw, { type = 'image/png', quality = 0.95, ...at } = {}) { const c = draw(raw, at); return new Promise((yes, no) => c.toBlob(b => (b && b.type === type ? yes(b) : no(Error('This browser cannot save that picture type.'))), type, quality)); }
/** The light copy kept inside a project. Exports draw it again at full quality from its settings. */
export const still = (raw, width, height, phase = 0) => draw(raw, { width, height, phase }).toDataURL('image/jpeg', 0.93);

/**
 * A playhead for timelines. GSAP can tween it directly: gsap.to(player, { progress: 1, duration: 12, ease: 'none', repeat: -1, onUpdate: player.draw }).
 * gsap.to(player.params, { exposure: 1.3 }) and gsap.to(player.params.lights[0], { x: 0.2 }) work too: settings are plain numbers.
 */
export function player(raw, onDraw) {
  const params = clean(raw); let at = 0;
  const self = { params, get progress() { return at; }, set progress(v) { at = v; }, get time() { return at * params.motion.duration; }, set time(v) { at = v / params.motion.duration; }, draw: () => onDraw?.(params, at) }; return self;
}
