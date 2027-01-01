/* Motion design inside a composition: what a person or an agent changed in a scene, kept apart from the scene's own code.
 * clip.edit = {
 *   colors: {"#ff914d": "#00ffaa"}        every place the scene's code names that colour
 *   tables: {"<key>": rows}               lists of numbers and words in the code (chart data)
 *   words:  [{from, to}]                  words written in the code
 *   texts:  {"<ref>": "new words"}        words written in the page
 *   parts:  {"<ref>": look and motion}    things of the scene: moved, recoloured, animated
 *   layers: [{id, type, ...}]             things added on top: text, shapes, paths, pictures
 * }
 * colors, tables, words and texts are put into the code before it runs (source); parts and layers are laid on every frame (sandbox.js).
 * Times are seconds of the scene, places are its pixels. Used by the editor, the sandbox and Node.
 */
(root => {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), { PI, sin, cos, pow, abs } = Math;

  // ---- easing: a name, or [x1, y1, x2, y2] as in cubic-bezier()
  const EASES = {
    linear: k => k, smooth: k => k * k * (3 - 2 * k), in: k => k * k * k, out: k => 1 - pow(1 - k, 3), inout: k => k < .5 ? 4 * k * k * k : 1 - pow(-2 * k + 2, 3) / 2,
    hold: k => k >= 1 ? 1 : 0, back: k => 1 + 2.70158 * pow(k - 1, 3) + 1.70158 * pow(k - 1, 2),
    elastic: k => k <= 0 ? 0 : k >= 1 ? 1 : pow(2, -10 * k) * sin((k * 10 - .75) * (2 * PI / 3)) + 1,
    bounce: k => { const n = 7.5625, d = 2.75; return k < 1 / d ? n * k * k : k < 2 / d ? n * (k -= 1.5 / d) * k + .75 : k < 2.5 / d ? n * (k -= 2.25 / d) * k + .9375 : n * (k -= 2.625 / d) * k + .984375; } };
  const EASE_NAMES = [['smooth', 'Smooth'], ['linear', 'Steady'], ['in', 'Slow start'], ['out', 'Slow end'], ['inout', 'Slow start and end'], ['back', 'Overshoot'], ['elastic', 'Springy'], ['bounce', 'Bounce'], ['hold', 'Jump']];
  const CURVES = { smooth: [.33, 0, .67, 1], linear: [.33, .33, .67, .67], in: [.55, .06, .68, .19], out: [.22, .61, .36, 1], inout: [.65, .05, .36, 1] }; // where the graph starts when one of these is bent by hand
  function bezier([x1, y1, x2, y2], x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const at = (a, b, u) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u; let lo = 0, hi = 1, u = x;
    for (let i = 0; i < 40; i++) { const got = at(x1, x2, u); if (abs(got - x) < 1e-7) break; got < x ? lo = u : hi = u; u = (lo + hi) / 2; }
    return at(y1, y2, u);
  }
  const isCurve = e => Array.isArray(e) && e.length === 4 && e.every(Number.isFinite);
  const ease = (e, k) => isCurve(e) ? bezier(e, k) : (Object.hasOwn(EASES, e) ? EASES[e] : EASES.smooth)(k);
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * k : isHex(a) && isHex(b) ? hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k)) : k < 1 ? a : b;
  const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  function keyed(list, t) {
    const i = list.findIndex(q => q.t > t + 1e-9); if (i === 0) return list[0].v; if (i < 0) return list[list.length - 1].v;
    const a = list[i - 1], b = list[i]; return mix(a.v, b.v, ease(a.e, (t - a.t) / (b.t - a.t)));
  }

  // ---- what can be set, and how far
  const NUM = { x: [-20000, 20000], y: [-20000, 20000], scale: [0, 50], sx: [0, 50], sy: [0, 50], rot: [-36000, 36000], rx: [-36000, 36000], ry: [-36000, 36000], opacity: [0, 1], blur: [0, 400],
    w: [1, 8000], h: [0, 8000], ax: [-1, 2], ay: [-1, 2], radius: [0, 4000], stroke: [0, 400], trimA: [0, 1], trimB: [0, 1], size: [4, 2000], spacing: [-100, 400], line: [.5, 4], weight: [100, 900],
    points: [3, 40], inner: [.05, 1], angle: [-360, 360], shadow: [0, 200], cropL: [0, 100], cropR: [0, 100], cropT: [0, 100], cropB: [0, 100] };
  const COLOUR = ['color', 'fill', 'fill2', 'strokeColor', 'shadowColor'];
  const START = { x: 0, y: 0, scale: 1, sx: 1, sy: 1, rot: 0, rx: 0, ry: 0, opacity: 1, blur: 0, trimA: 0, trimB: 1, ax: .5, ay: .5, cropL: 0, cropR: 0, cropT: 0, cropB: 0, radius: 0, stroke: 0, spacing: 0, line: 1.1, shadow: 0, angle: 90, points: 5, inner: .45 };
  const TYPES = { text: 'Text', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', star: 'Star', polygon: 'Polygon', path: 'Drawing', image: 'Picture', group: 'Group' };
  const str = (v, n) => String(v ?? '').slice(0, n), okId = v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v), okRef = v => typeof v === 'string' && (/^~[\d/]*(>[\d.]+)?$/.test(v) || /^@\d+>[\d.]+$/.test(v) || /^\^\d+\.\d+\.[^\n]+$/.test(v)) && v.length < 200, okMedia = v => typeof v === 'string' && /^[\w-][\w.-]{0,79}$/.test(v);

  function cleanMove(m, names) { // {id, d, ease, at, gap}
    if (typeof m === 'string') m = { id: m }; if (!m || !Object.hasOwn(names, m.id)) return null;
    const out = { id: m.id }; for (const [k, a, b] of [['d', .05, 30], ['at', 0, 900], ['gap', 0, 5], ['much', 0, 10]]) if (Number.isFinite(+m[k]) && m[k] !== null && m[k] !== '') out[k] = clamp(+m[k], a, b);
    if (isCurve(m.ease)) out.ease = m.ease.map(Number); else if (Object.hasOwn(EASES, m.ease)) out.ease = m.ease; return out;
  }
  function cleanLook(o, say, who) {
    const out = {};
    for (const [k, [a, b]] of Object.entries(NUM)) if (o[k] !== undefined && o[k] !== null) { const v = +o[k]; if (Number.isFinite(v)) out[k] = clamp(v, a, b); else say(`${who}: "${k}" must be a number.`); }
    for (const k of COLOUR) if (o[k]) { if (isHex(o[k])) out[k] = o[k].toLowerCase(); else say(`${who}: "${k}" must be a colour such as #ff914d.`); }
    if (o.font) out.font = str(o.font, 60).replace(/["\\;{}<>]/g, ''); if (['left', 'center', 'right'].includes(o.align)) out.align = o.align;
    for (const k of ['hide', 'italic']) if (o[k] === true) out[k] = true;
    if (typeof o.text === 'string') out.text = str(o.text, 2000); if (okMedia(o.image)) out.image = o.image; if (o.name) out.name = str(o.name, 60);
    if (o.keys && typeof o.keys === 'object') {
      const keys = {};
      for (const [k, l] of Object.entries(o.keys)) {
        if (!Array.isArray(l) || !(Object.hasOwn(NUM, k) || COLOUR.includes(k))) { say(`${who}: "${k}" cannot have keyframes.`); continue; }
        const ok = l.slice(0, 500).filter(q => q && Number.isFinite(+q.t) && (COLOUR.includes(k) ? isHex(q.v) : Number.isFinite(+q.v) && q.v !== null))
          .map(q => ({ t: clamp(+(+q.t).toFixed(4), 0, 900), v: COLOUR.includes(k) ? q.v.toLowerCase() : clamp(+q.v, ...NUM[k]), e: isCurve(q.e) ? [clamp(+q.e[0], 0, 1), clamp(+q.e[1], -3, 4), clamp(+q.e[2], 0, 1), clamp(+q.e[3], -3, 4)] : Object.hasOwn(EASES, q.e) ? q.e : 'smooth' })).sort((a, b) => a.t - b.t);
        if (ok.length) keys[k] = ok;
      }
      if (Object.keys(keys).length) out.keys = keys;
    }
    for (const [k, names] of [['in', MOVES], ['out', MOVES], ['loop', LOOPS]]) if (o[k]) { const m = cleanMove(o[k], names); if (m) out[k] = m; else say(`${who}: there is no movement called "${str(o[k].id || o[k], 30)}". Use ${Object.keys(names).join(', ')}.`); }
    return out;
  }
  /** Checks an edit. Anything unknown is named through say and left out. */
  function clean(raw, say = () => {}) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {}, put = (k, v) => { if (Array.isArray(v) ? v.length : v && Object.keys(v).length) out[k] = v; };
    put('colors', Object.fromEntries(Object.entries(raw.colors || {}).filter(([a, b]) => isHex(a) && isHex(b) && a.toLowerCase() !== b.toLowerCase()).slice(0, 200).map(([a, b]) => [a.toLowerCase(), b.toLowerCase()])));
    put('tables', Object.fromEntries(Object.entries(raw.tables || {}).filter(([k, v]) => k.length < 300 && Array.isArray(v) && JSON.stringify(v).length < 200000).slice(0, 60)));
    put('words', (Array.isArray(raw.words) ? raw.words : []).filter(w => w && typeof w.from === 'string' && w.from.trim() && typeof w.to === 'string').slice(0, 300).map(w => ({ from: w.from.slice(0, 2000), to: w.to.slice(0, 2000) })));
    put('texts', Object.fromEntries(Object.entries(raw.texts || {}).filter(([k, v]) => okRef(k) && typeof v === 'string').slice(0, 300).map(([k, v]) => [k, v.slice(0, 2000)])));
    const parts = {};
    for (const [ref, o] of Object.entries(raw.parts || {}).slice(0, 300)) { if (!okRef(ref) || !o) { say(`"${str(ref, 40)}" is not a part of this scene.`); continue; } const p = cleanLook(o, say, o.name || ref); if (Object.keys(p).length) parts[ref] = p; }
    put('parts', parts);
    const ids = new Set(), layers = [];
    for (const [i, l] of (Array.isArray(raw.layers) ? raw.layers : []).slice(0, 120).entries()) {
      const who = `Layer ${l?.name || i + 1}`; if (!l || !Object.hasOwn(TYPES, l.type)) { say(`${who}: "type" is ${Object.keys(TYPES).join(', ')}.`); continue; }
      const id = okId(l.id) && !ids.has(l.id) ? l.id : 'l' + (i + 1) + '-' + Math.abs(JSON.stringify(l).length * 31 + i).toString(36); ids.add(id);
      const o = { id, type: l.type, ...cleanLook(l, say, who) }; o.start = clamp(+l.start || 0, 0, 900); o.end = Number.isFinite(+l.end) && l.end !== null ? clamp(+l.end, o.start + .01, 901) : 901;
      if (['letters', 'words', 'lines'].includes(l.each)) o.each = l.each; if (okId(l.parent)) o.parent = l.parent;
      if (l.type === 'path') { o.d = (Array.isArray(l.d) ? l.d : []).filter(q => Array.isArray(q) && (q.length === 2 || q.length === 6) && q.every(Number.isFinite)).slice(0, 400).map(q => q.map(v => +clamp(v, -20000, 20000).toFixed(2))); if (o.d.length < 2) { say(`${who}: a drawing needs "d", two or more points [x, y] or [x, y, inX, inY, outX, outY].`); continue; } if (l.closed === true) o.closed = true; }
      if (l.type === 'image' && !o.image) { say(`${who}: give "image", the id of a picture in the library.`); continue; }
      if (l.type === 'text') o.text ??= 'Text';
      layers.push(o);
    }
    for (const l of layers) { const seen = new Set([l.id]); let p = l.parent; while (p) { if (seen.has(p) || !ids.has(p)) { delete l.parent; break; } seen.add(p); p = layers.find(q => q.id === p)?.parent; } }
    put('layers', layers);
    return Object.keys(out).length ? out : null;
  }
  /** Ids of the library pictures an edit uses. */
  const pictures = e => [...new Set([...Object.values(e?.parts || {}), ...(e?.layers || [])].map(o => o.image).filter(Boolean))];
  const fonts = e => [...new Set([...Object.values(e?.parts || {}), ...(e?.layers || [])].map(o => o.font || (o.type === 'text' ? 'Inter' : '')).filter(Boolean))];

  // ---- ready movements. k runs from 0 (away) to 1 (in place), already eased; u is one 1080th of the picture's short side.
  const soft = k => clamp(k * 3, 0, 1);
  const MOVES = {
    fade: k => ({ o: clamp(k, 0, 1) }), up: (k, u) => ({ y: (1 - k) * 140 * u, o: soft(k) }), down: (k, u) => ({ y: (k - 1) * 140 * u, o: soft(k) }), left: (k, u) => ({ x: (1 - k) * 220 * u, o: soft(k) }), right: (k, u) => ({ x: (k - 1) * 220 * u, o: soft(k) }),
    pop: k => ({ s: Math.max(0, k), o: soft(k * 2) }), shrink: k => ({ s: 1 + (1 - k) * .8, o: soft(k) }), drop: (k, u) => ({ y: (k - 1) * 900 * u, o: soft(k * 3) }), turn: k => ({ r: (k - 1) * 180, s: Math.max(0, k), o: soft(k) }),
    tilt: (k, u) => ({ r: (1 - k) * 18, y: (1 - k) * 90 * u, o: soft(k) }), flip: k => ({ sx: Math.max(0, sin(clamp(k, 0, 1.3) * PI / 2)), o: soft(k * 2) }), blur: (k, u) => ({ b: Math.max(0, 1 - k) * 40 * u, o: clamp(k, 0, 1) }), stretch: k => ({ sx: 1 + (1 - k) * 1.4, sy: Math.max(0, k), o: soft(k * 2) }),
    'wipe-right': k => ({ c: [0, (1 - k) * 100, 0, 0] }), 'wipe-left': k => ({ c: [0, 0, 0, (1 - k) * 100] }), 'wipe-up': k => ({ c: [(1 - k) * 100, 0, 0, 0] }), 'wipe-down': k => ({ c: [0, 0, (1 - k) * 100, 0] }), open: k => ({ c: [0, (1 - k) * 50, 0, (1 - k) * 50] }),
    draw: k => ({ d: clamp(k, 0, 1) }), type: k => ({ o: k > 0 ? 1 : 0 }) };
  const MOVE_NAMES = [['fade', 'Fade'], ['up', 'Rise'], ['down', 'Sink'], ['left', 'From the right'], ['right', 'From the left'], ['pop', 'Pop'], ['shrink', 'Shrink into place'], ['drop', 'Drop'], ['turn', 'Turn'], ['tilt', 'Tilt'], ['flip', 'Flip'], ['blur', 'Blur'], ['stretch', 'Stretch'],
    ['wipe-right', 'Wipe to the right'], ['wipe-left', 'Wipe to the left'], ['wipe-up', 'Wipe up'], ['wipe-down', 'Wipe down'], ['open', 'Open from the middle'], ['draw', 'Draw the line'], ['type', 'Typewriter']];
  const LOOPS = { float: (t, m, u) => ({ y: sin(t * 2 * PI / 3) * 18 * m * u }), sway: (t, m) => ({ r: sin(t * 2 * PI / 3) * 5 * m }), pulse: (t, m) => ({ s: 1 + sin(t * 2 * PI / 1.4) * .05 * m }), spin: (t, m) => ({ r: t * 90 * m }), blink: (t, m) => ({ o: 1 - clamp(m, 0, 1) * (.5 - .5 * cos(t * 2 * PI / 1.2)) }),
    shake: (t, m, u) => ({ x: (sin(t * 61) + sin(t * 37.7)) * 5 * m * u, y: (cos(t * 53) + sin(t * 43.1)) * 5 * m * u }), swing: (t, m, u) => ({ x: sin(t * 2 * PI / 4) * 60 * m * u }) };
  const LOOP_NAMES = [['float', 'Float'], ['sway', 'Sway'], ['pulse', 'Pulse'], ['spin', 'Spin'], ['swing', 'Side to side'], ['shake', 'Shake'], ['blink', 'Blink']];
  const USUAL = { drop: 'bounce', pop: 'back', flip: 'back', fade: 'linear', draw: 'inout', type: 'linear' };

  /** Everything about a thing at time t: its values with keyframes filled in. */
  function at(o, t) { if (!o.keys) return o; const out = { ...o }; for (const [k, l] of Object.entries(o.keys)) out[k] = keyed(l, t); return out; }
  /** How far ready movements push it at time t. i of n: one letter or word of many. */
  function push(o, t, { start = 0, end = 901, unit = 1, i = 0, n = 1 } = {}) {
    const r = { x: 0, y: 0, s: 1, sx: 1, sy: 1, r: 0, o: 1, b: 0, c: [0, 0, 0, 0], d: 1 };
    const add = m => { r.x += m.x || 0; r.y += m.y || 0; r.r += m.r || 0; r.b += m.b || 0; r.s *= m.s ?? 1; r.sx *= m.sx ?? 1; r.sy *= m.sy ?? 1; r.o *= m.o ?? 1; r.d *= m.d ?? 1; if (m.c) r.c = r.c.map((v, j) => Math.max(v, m.c[j])); };
    const run = (m, k) => MOVES[m.id === 'type' && n === 1 ? 'wipe-right' : m.id](ease(m.ease ?? USUAL[m.id] ?? 'out', clamp(k, 0, 1)), unit);
    if (o.in) { const d = o.in.d ?? .6, from = (o.in.at ?? start) + i * (o.in.gap ?? .04); if (t < from + d) add(run(o.in, t < from ? 0 : Math.max(1e-6, (t - from) / d))); if (t < from) r.o = o.in.id.startsWith('wipe') || o.in.id === 'open' || o.in.id === 'draw' ? r.o : 0; }
    if (o.out) { const d = o.out.d ?? .6, last = (o.out.at ?? end) - (n - 1 - i) * (o.out.gap ?? .02), from = last - d; if (t > from) add(run(o.out, 1 - (t - from) / d)); if (t >= last) r.o = 0; }
    if (o.loop) add(LOOPS[o.loop.id](t - start + i * .12, o.loop.much ?? 1, unit));
    return r;
  }

  // ---- shapes: the outline of a layer as an SVG path, in a box of w by h
  function outline(l) {
    const w = l.w ?? 300, h = l.h ?? 300, f = v => +v.toFixed(2);
    if (l.type === 'rect') { const r = Math.min(l.radius || 0, w / 2, h / 2); return r ? `M${f(r)} 0H${f(w - r)}A${r} ${r} 0 0 1 ${w} ${r}V${f(h - r)}A${r} ${r} 0 0 1 ${f(w - r)} ${h}H${r}A${r} ${r} 0 0 1 0 ${f(h - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : `M0 0H${w}V${h}H0Z`; }
    if (l.type === 'ellipse') return `M${w / 2} 0A${w / 2} ${h / 2} 0 1 1 ${w / 2} ${h}A${w / 2} ${h / 2} 0 1 1 ${w / 2} 0Z`;
    if (l.type === 'line') return `M0 ${h / 2}H${w}`;
    if (l.type === 'star' || l.type === 'polygon') { const star = l.type === 'star', n = Math.round(l.points ?? START.points) * (star ? 2 : 1); return Array.from({ length: n }, (_, i) => { const r = star && i % 2 ? l.inner ?? START.inner : 1, a = i / n * 2 * PI - PI / 2; return `${i ? 'L' : 'M'}${f(w / 2 + cos(a) * r * w / 2)} ${f(h / 2 + sin(a) * r * h / 2)}`; }).join('') + 'Z'; }
    if (l.type === 'path') { const seg = (a, b) => a.length < 3 && b.length < 3 ? `L${b[0]} ${b[1]}` : `C${f(a[0] + (a[4] || 0))} ${f(a[1] + (a[5] || 0))} ${f(b[0] + (b[2] || 0))} ${f(b[1] + (b[3] || 0))} ${b[0]} ${b[1]}`; return `M${l.d[0][0]} ${l.d[0][1]}` + l.d.slice(1).map((p, i) => seg(l.d[i], p)).join('') + (l.closed ? seg(l.d[l.d.length - 1], l.d[0]) + 'Z' : ''); }
    return '';
  }

  // ---- the scene's own code
  /** Every text of a composition that can be changed: {key, kind, text}, and a way to put changed ones back. */
  function open(m, front = '') {
    const list = [], back = []; let made = null;
    for (const k of ['html', 'css']) if (m[k]) { const q = { key: front + k, kind: k, text: m[k] }; list.push(q); back.push(o => { o[k] = q.text; }); }
    const mods = m.modules || {};
    for (const [name, text] of Object.entries(mods)) {
      if (name === 'hf-project') {
        try { made = JSON.parse(text.replace(/^export default /, '').replace(/;$/, '')); } catch (_) { continue; }
        const pages = [['index', made, 'index'], ...Object.keys(made.scenes || {}).map(k => [k, made.scenes, k])].map(([label, o, k]) => { const q = { key: front + label, kind: 'page', text: o[k] }; list.push(q); return () => { o[k] = q.text; }; });
        const inner = (made.pages || []).map((p, i) => { const q = open(p, `${front}in${i}:`); list.push(...q.list); return () => { made.pages[i] = q.done(); }; });
        back.push(o => { for (const f of [...pages, ...inner]) f(); o.modules = { ...o.modules, 'hf-project': 'export default ' + JSON.stringify(made).replace(/\u2028|\u2029/g, '') + ';' }; });
      } else { const q = { key: front + name, kind: 'js', text }; list.push(q); back.push(o => { o.modules = { ...o.modules, [name]: q.text }; }); }
    }
    if (!made && m.source) { const q = { key: front + 'source', kind: 'js', text: m.source }; list.push(q); back.push(o => { o.source = q.text; }); }
    return { list, done: () => { const o = { ...m }; for (const f of back) f(o); return o; } };
  }
  /** The stretches of a page that are script. In a script file that is all of it. */
  function scripts(q) { if (q.kind === 'js') return [[0, q.text.length]]; if (q.kind !== 'page') return []; const out = []; for (const m of q.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (!/json|importmap|data-lib/.test(m[1])) { const a = m.index + m[0].indexOf('>', 7 + m[1].length) + 1; out.push([a, a + m[2].length]); } return out; }

  const COLOR = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![\w-])|\brgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)|\bhsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%|\b0x([0-9a-f]{6})\b|(?<=[:,\s"'(])(white|black)(?=\s*[;,)"'}!]|\s+[\d.]+%)/gi;
  const fromHsl = (h, s, l) => { s /= 100; l /= 100; const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex([f(0), f(8), f(4)].map(v => v * 255)); };
  function colourOf(m) {
    if (m[1]) { let h = m[1].toLowerCase(); if (h.length < 5) h = [...h].map(c => c + c).join(''); return ['#' + h.slice(0, 6), h.slice(6)]; }
    if (m[2] != null) return [hex([+m[2], +m[3], +m[4]])]; if (m[5] != null) return [fromHsl(+m[5], +m[6], +m[7])]; if (m[8]) return ['#' + m[8].toLowerCase()]; return [m[9].toLowerCase() === 'white' ? '#ffffff' : '#000000'];
  }
  /** Names that look like a colour but point at an element: #add, url(#fade). */
  const idsIn = list => new Set(list.flatMap(q => [...q.text.matchAll(/\bid\s*=\s*\\?["']([\w-]+)/g)].map(m => m[1].toLowerCase())));
  function eachColour(list, fn) {
    const ids = idsIn(list);
    for (const q of list) q.text = q.text.replace(COLOR, (...a) => {
      const all = a[0], from = a.length - 2; if (all[0] === '#' && (ids.has(all.slice(1).toLowerCase()) || /(url\(\s*["']?|href=["'])$/.test(q.text.slice(Math.max(0, a[from] - 8), a[from])))) return all;
      const [c, alpha] = colourOf(a), to = fn(c); if (!to) return all;
      if (a[1]) return to + (alpha || ''); if (a[8]) return '0x' + to.slice(1); if (a[9]) return to; const [r, g, b] = rgb(to);
      return a[2] != null ? all.replace(/\(.*$/s, '(') + (/,/.test(all) ? `${r}, ${g}, ${b}` : `${r} ${g} ${b}`) : all.replace(/hsl/i, 'rgb').replace(/\(.*$/s, '(') + (/,/.test(all) ? `${r}, ${g}, ${b}` : `${r} ${g} ${b}`);
    });
  }

  /** A list written out in code, such as [{label: "Jan", value: 10}]. Gives [value, end] or null when there is anything else in it. */
  function literal(s, i) {
    const gap = () => { for (;;) { while (/\s/.test(s[i] || '')) i++; if (s.startsWith('//', i)) { i = s.indexOf('\n', i); if (i < 0) i = s.length; } else if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 2; if (i < 2) throw 0; } else return; } };
    const word = () => { const q = s[i]; if (q === '"' || q === "'" || q === '`') { let j = i + 1; while (j < s.length && s[j] !== q) { if (s[j] === '\\') j++; else if (q === '`' && s.startsWith('${', j)) throw 0; else if (s[j] === '\n' && q !== '`') throw 0; j++; } const raw = s.slice(i + 1, j); i = j + 1; return raw.replace(/\\(u\{[0-9a-f]+\}|u[0-9a-f]{4}|x[0-9a-f]{2}|[\s\S])/gi, (_, e) => e[0] === 'u' || e[0] === 'x' && e.length > 1 ? String.fromCodePoint(parseInt(e.replace(/[ux{}]/g, ''), 16)) : ({ n: '\n', t: '\t', r: '', '\n': '' })[e] ?? e); } throw 0; };
    const value = depth => {
      gap(); if (depth > 4) throw 0; const c = s[i];
      if (c === '[') { const out = []; i++; for (;;) { gap(); if (s[i] === ']') { i++; return out; } out.push(value(depth + 1)); gap(); if (s[i] === ',') i++; else if (s[i] !== ']') throw 0; if (out.length > 2000) throw 0; } }
      if (c === '{') { const out = {}; i++; for (;;) { gap(); if (s[i] === '}') { i++; return out; } let k; if (/["']/.test(s[i])) k = word(); else { const m = /^[\w$]+/.exec(s.slice(i, i + 60)); if (!m) throw 0; k = m[0]; i += k.length; } gap(); if (s[i] !== ':') throw 0; i++; out[k] = value(depth + 1); gap(); if (s[i] === ',') i++; else if (s[i] !== '}') throw 0; } }
      if (c === '"' || c === "'" || c === '`') return word();
      const m = /^(-?(?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?|true|false|null)(?![\w.$])/i.exec(s.slice(i, i + 40)); if (!m) throw 0; i += m[0].length; return m[1] === 'true' ? true : m[1] === 'false' ? false : m[1] === 'null' ? null : +m[1].replace(/_/g, '');
    };
    try { const v = value(0); gap(); return [v, i]; } catch (_) { return null; }
  }
  const plain = v => v === null || ['number', 'string', 'boolean'].includes(typeof v);
  /** Whether a list is something a person would fill in, and its columns. */
  function asTable(v) {
    if (!Array.isArray(v) || v.length < 2 || v.length > 400) return null;
    if (v.every(x => typeof x === 'number')) return v.length > 2 ? { kind: 'numbers', columns: ['value'] } : null;
    if (v.every(x => typeof x === 'string')) return v.every(x => /^(#|rgb|hsl|var\()|^[.#][\w-]+$|\.\w{2,4}$/.test(x)) || !v.some(x => /\p{L}|\d/u.test(x)) ? null : { kind: 'words', columns: ['words'] };
    if (v.every(x => Array.isArray(x) && x.length === v[0].length && x.length < 20 && x.every(plain))) return { kind: 'rows', columns: v[0].map((_, i) => String(i + 1)) };
    if (v.every(x => x && typeof x === 'object' && !Array.isArray(x))) { const cell = y => plain(y) || Array.isArray(y) && y.length < 200 && y.every(plain), columns = [...new Set(v.flatMap(x => Object.keys(x).filter(k => cell(x[k]))))].slice(0, 20); return columns.length && v.some(x => columns.some(k => typeof x[k] === 'number' || typeof x[k] === 'string' || Array.isArray(x[k]))) ? { kind: 'records', columns } : null; }
    return null;
  }
  const NOT_DATA = /^(ease|easing|cubic|bezier|matrix|dash|stops|deps|plugins|dirs?|axes|verts?|indices|palette|colou?rs|kernel|weights?|fonts?)$/i;
  function findTables(q) {
    const out = []; let n = 0;
    for (const [from, to] of scripts(q)) {
      const s = q.text; let i = from, before = '';
      while (i < to) {
        const c = s[i];
        if (c === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) break; continue; }
        if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 2; if (i < 2) break; continue; }
        if (c === '/' && /[=(,:[!&|?{};\n]$/.test(before)) { let j = i + 1, set = false; while (j < to && s[j] !== '\n' && (s[j] !== '/' || set)) { if (s[j] === '\\') j++; else if (s[j] === '[') set = true; else if (s[j] === ']') set = false; j++; } i = j + 1; before = '/'; continue; }
        if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < to && s[j] !== c) { if (s[j] === '\\') j++; j++; } i = j + 1; before = c; continue; }
        if (c === '[' && /[=(,:[?]$|return$/.test(before)) {
          const got = literal(s, i), kind = got && asTable(got[0]);
          if (kind) { const named = /([\w$]+)\s*[:=]\s*$/.exec(s.slice(Math.max(from, i - 80), i))?.[1] || ''; n++; if (!NOT_DATA.test(named)) out.push({ key: `${q.key}:${n}:${named}`, name: named, start: i, end: got[1], value: got[0], ...kind }); i = got[1]; before = ']'; continue; }
        }
        if (!/\s/.test(c)) before = (before + c).slice(-6); i++;
      }
    }
    return out;
  }
  /** Words written in the code itself, where a scene draws its own text. */
  function findWords(q) {
    const out = []; for (const [from, to] of scripts(q)) for (const m of q.text.slice(from, to).matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      const s = m[2].trim(); if (s.length < 3 || s.length > 160 || !/\p{L}{2}/u.test(s) || /[{}<>;=$\\#|()%]|not (available|found|supported)|failed|^[.\/]|\/\/|:\S|\b(px|rgba?|var|calc|url|deg)\b|\.(js|css|png|jpe?g|svg|ttf|woff2?)\b|^(use strict|[a-z]+(-[a-z]+)+|[a-z]+[A-Z]\w*|[a-z]+)$|^[\w.]+\.(in|out|inOut)\b|sans-serif|monospace|^\d+(px)? /u.test(s)) continue;
      if (/\s/.test(s) ? !/^[a-z][\w-]*( [a-z][\w-]*)*$/.test(s) || s.split(' ').length > 3 : /^\p{Lu}[\p{Ll}\p{Lu}]+[!?.]?$/u.test(s) && !/^[A-Z][a-z]+[A-Z]/.test(s)) out.push(s);
    } return out;
  }
  /** Everything in the code that can be changed without reading it. */
  function scan(m) {
    const { list } = open(m), count = new Map(), tables = list.flatMap(q => findTables(q).map(({ start, end, ...t }) => t));
    eachColour(list.filter(q => q.kind !== 'js' || q.text.length < 600000), c => { count.set(c, (count.get(c) || 0) + 1); return null; });
    return { colors: [...count].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([color, uses]) => ({ color, uses })), tables: tables.slice(0, 40), words: [...new Set(list.filter(q => q.text.length < 200000).flatMap(findWords))].slice(0, 40) };
  }
  const flat = s => s.replace(/\s+/g, ' ').trim(), quoteRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** The same words as they stand in code: in quotes, or between two tags. */
  const wordsRe = from => { const w = flat(from).split(' ').map(quoteRe).join('(?:\\s|\\\\n)+'); return new RegExp(`(["'\`])(\\s*)${w}(\\s*)\\1|(>)(\\s*)${w}(\\s*)(?=<)`, 'g'); };
  const written = (m, from) => !!flat(from) && open(m).list.some(q => wordsRe(from).test(q.text));

  /** The composition with its colours, tables and words put into the code. */
  function source(m) {
    const e = m.edit; if (!e || !(e.colors || e.tables || e.words)) return m;
    const { list, done } = open(m);
    if (e.tables) for (const q of list) for (const t of findTables(q).reverse()) if (e.tables[t.key]) q.text = q.text.slice(0, t.start) + JSON.stringify(e.tables[t.key]).replace(/<\//g, '<\\/') + q.text.slice(t.end);
    for (const { from, to } of e.words || []) for (const q of list) q.text = q.text.replace(wordsRe(from), (all, mark, a, b, tag, c, d) => mark ? mark + a + to.replace(/\\/g, '\\\\').split(mark).join('\\' + mark).replace(/\n/g, '\\n').replace(/\$\{/g, '\\${').replace(/<\//g, '<\\/') + b + mark : tag + c + to.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>') + d);
    if (e.colors) eachColour(list, c => e.colors[c]);
    return done();
  }
  /** The part of an edit that changes the code: when it changes, the scene starts again. */
  const codePart = e => e ? [e.colors, e.tables, e.words, e.texts, pictures(e), Object.entries(e.parts || {}).filter(([r]) => r[0] === '^')] : 0; // "^": drawn on a canvas, perhaps only once (drawn.js)

  const api = { clean, pictures, fonts, scan, source, codePart, written, at, push, ease, bezier, keyed, mix, outline, isCurve, isHex, EASES, EASE_NAMES, CURVES, NUM, COLOUR, START, TYPES, MOVES, MOVE_NAMES, LOOPS, LOOP_NAMES };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DoomMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
