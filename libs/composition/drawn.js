/* What a scene draws by itself: words and pictures on a 2D canvas, and the objects of a three.js scene.
 * Runs in the sandboxed frame before the scene's own code, listens to its drawing, and lays the person's changes on it (stage.js asks it).
 *   "^0.1.Hello"   canvas 0, the second time in one drawing that it writes "Hello"; "^0.0.img:photo.jpg" is a picture
 *   "@0>2.1"       three.js scene 0, child 2, then child 1
 * Canvas changes are made while the scene draws, so they need a fresh start (codePart in motion.js). Objects move on every frame, with keyframes.
 * A picture made by one shader holds no things; only its settings and colours can change.
 */
(root => {
  'use strict';
  const M = root.DoomMotion, P2 = root.CanvasRenderingContext2D.prototype, O2 = root.OffscreenCanvasRenderingContext2D?.prototype, round = v => +(+v).toFixed(2), flat = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const around = q => { const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys); return { x: round(x), y: round(y), w: round(Math.max(...xs) - x), h: round(Math.max(...ys) - y) }; };
  let kit = null, parts = {}, T = 0, tick = 0, moved = false;

  // ---------------------------------------------------------------- 2D canvases
  const canvases = [], known = new WeakMap(), LIMIT = 400;
  function entry(canvas) { let e = known.get(canvas); if (!e) { e = { canvas, n: canvases.length, tick: -1, items: [], count: new Map(), mine: false }; known.set(canvas, e); canvases.push(e); } return e; }
  const fresh = e => { e.items = []; e.count.clear(); e.tick = tick; };
  /** Where a canvas stands in the picture: {x, y, kx, ky}; null when it is only the skin of something else. */
  function place(c) {
    if (c.isConnected) { const r = c.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return { x: r.x, y: r.y, kx: r.width / c.width, ky: r.height / c.height }; }
    return c.width >= kit.width * .4 && Math.abs(c.width / c.height - kit.width / kit.height) < .02 ? { x: 0, y: 0, kx: kit.width / c.width, ky: kit.height / c.height } : null;
  }
  const fontOf = f => { const m = /^(.*?)(\d*\.?\d+)px(?:\/\S+)?\s+(.+)$/.exec(f) || ['', '', 10, f]; return { pre: m[1].trim(), size: +m[2], family: m[3], weight: +(/\b(\d{3})\b/.exec(m[1]) || [])[1] || (/bold/.test(m[1]) ? 700 : 400), italic: /italic|oblique/.test(m[1]) }; };
  /** One drawing call: its name, its settings, and a note of it for the editor. */
  function meet(ctx, what, id, note) {
    const e = entry(ctx.canvas); if (e.tick !== tick) fresh(e); const k = what + id, n = e.count.get(k) || 0; e.count.set(k, n + 1);
    const ref = `^${e.n}.${n}.${id}`, p = parts[ref]; if (e.items.length < LIMIT && !(what === 'stroke' && e.items.some(i => i.ref === ref))) e.items.push({ ref, m: ctx.getTransform(), alpha: ctx.globalAlpha, ...note() }); return p;
  }
  /** Move, turn and size what is drawn next, around its middle. Distances are the picture's pixels. */
  function bend(ctx, p, cx, cy) {
    const at = place(ctx.canvas) || { kx: 1, ky: 1 }, m = ctx.getTransform(), v = M.at(p, T), det = m.a * m.d - m.b * m.c, x = (v.x || 0) / at.kx, y = (v.y || 0) / at.ky, dx = det ? (m.d * x - m.c * y) / det : 0, dy = det ? (m.a * y - m.b * x) / det : 0;
    ctx.globalAlpha *= v.opacity ?? 1; ctx.translate(cx + dx, cy + dy); ctx.rotate((v.rot || 0) * Math.PI / 180); ctx.scale((v.scale ?? 1) * (v.sx ?? 1), (v.scale ?? 1) * (v.sy ?? 1)); ctx.translate(-cx, -cy); if (v.blur) ctx.filter = `blur(${v.blur}px)`; return v;
  }
  const middle = (ctx, text, x, y) => { const b = ctx.measureText(text); return [x + (b.actualBoundingBoxRight - b.actualBoundingBoxLeft) / 2, y + (b.actualBoundingBoxDescent - b.actualBoundingBoxAscent) / 2]; };
  function patch(proto) {
    for (const what of ['fill', 'stroke']) {
      const real = proto[what + 'Text']; proto[what + 'Text'] = function (text, x, y, max) {
        const s = String(text), id = s.slice(0, 80); if (!kit || !s.trim()) return max === undefined ? real.call(this, s, x, y) : real.call(this, s, x, y, max);
        const p = meet(this, what, id, () => ({ kind: 'text', was: s, x, y, font: this.font, align: this.textAlign, baseline: this.textBaseline, spacing: parseFloat(this.letterSpacing) || 0, color: this[what + 'Style'] }));
        if (!p) return max === undefined ? real.call(this, s, x, y) : real.call(this, s, x, y, max); if (p.hide) return;
        this.save(); try {
          const f = fontOf(this.font), at = place(this.canvas), m = this.getTransform(), k = Math.hypot(m.a, m.b) * (at?.kx || 1) || 1, v0 = M.at(p, T);
          if (v0.size || v0.weight || v0.font || v0.italic) this.font = `${v0.italic || f.italic ? 'italic ' : ''}${Math.round(v0.weight || f.weight)} ${v0.size ? v0.size / k : f.size}px ${v0.font ? `"${v0.font}", ` : ''}${f.family}`;
          if (v0.spacing !== undefined) this.letterSpacing = v0.spacing / k + 'px'; if (v0.color && what === 'fill') this.fillStyle = v0.color; if (v0.strokeColor && what === 'stroke') this.strokeStyle = v0.strokeColor;
          const words = flat(p.text ?? s) || s, v = bend(this, p, ...middle(this, words, x, y)); if (v.shadow) { this.shadowColor = v.shadowColor || '#000000'; this.shadowBlur = v.shadow / (at?.kx || 1); }
          max === undefined || p.text !== undefined || v.size ? real.call(this, words, x, y) : real.call(this, words, x, y, max);
        } finally { this.restore(); }
      };
    }
    const draw = proto.drawImage; proto.drawImage = function (im, ...a) {
      const name = kit && im instanceof HTMLImageElement && /^blob:/.test(im.src) && kit.nameOf(im.src); if (!name) return draw.call(this, im, ...a);
      const [x, y, w, h] = a.length > 4 ? a.slice(4) : a.length > 2 ? a : [a[0], a[1], im.naturalWidth, im.naturalHeight], p = meet(this, 'image', 'img:' + name.slice(0, 76), () => ({ kind: 'image', was: name, x, y, w, h })); if (!p) return draw.call(this, im, ...a); if (p.hide) return;
      this.save(); try { bend(this, p, x + w / 2, y + h / 2); const own = p.image && kit.image(p.image); if (!own) return draw.call(this, im, ...a); const s = Math.max(w / own.naturalWidth, h / own.naturalHeight), cw = w / s, ch = h / s; draw.call(this, own, (own.naturalWidth - cw) / 2, (own.naturalHeight - ch) / 2, cw, ch, x, y, w, h); } finally { this.restore(); }
    };
    // a canvas that is wiped starts a new drawing
    for (const wipe of ['clearRect', 'fillRect']) { const real = proto[wipe]; proto[wipe] = function (x, y, w, h) { const e = kit && known.get(this.canvas); if (e && (e.items.length || e.count.size)) { const m = this.getTransform(), c = this.canvas; if (m.b === 0 && m.c === 0 && m.a * x + m.e <= 1 && m.d * y + m.f <= 1 && m.a * (x + w) + m.e >= c.width - 1 && m.d * (y + h) + m.f >= c.height - 1 && (wipe === 'clearRect' || this.globalAlpha > .99)) fresh(e); } return real.call(this, x, y, w, h); }; }
  }
  patch(P2); if (O2) patch(O2);
  const W = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width'); Object.defineProperty(HTMLCanvasElement.prototype, 'width', { ...W, set(v) { const e = known.get(this); if (e) fresh(e); W.set.call(this, v); } });

  const pen = document.createElement('canvas').getContext('2d');
  /** The corners of something drawn, on the picture. */
  function corners(e, i) {
    let box; const p = parts[i.ref] || {}, v = M.at(p, T), at = place(e.canvas), k = Math.hypot(i.m.a, i.m.b) * (at?.kx || 1) || 1;
    if (i.kind === 'image') box = [i.x, i.y, i.x + i.w, i.y + i.h];
    else { const f = fontOf(i.font); pen.font = `${v.italic || f.italic ? 'italic ' : ''}${Math.round(v.weight || f.weight)} ${v.size ? v.size / k : f.size}px ${v.font ? `"${v.font}", ` : ''}${f.family}`; pen.textAlign = i.align; pen.textBaseline = i.baseline; pen.letterSpacing = (v.spacing !== undefined ? v.spacing / k : i.spacing) + 'px'; const b = pen.measureText(flat(p.text ?? i.was) || ' '); box = [i.x - b.actualBoundingBoxLeft, i.y - b.actualBoundingBoxAscent, i.x + b.actualBoundingBoxRight, i.y + b.actualBoundingBoxDescent]; }
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, turn = new DOMMatrix().rotate(v.rot || 0).scale((v.scale ?? 1) * (v.sx ?? 1), (v.scale ?? 1) * (v.sy ?? 1));
    const on = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(([x, y]) => { const q = turn.transformPoint(new DOMPoint(x - cx, y - cy)), c = i.m.transformPoint(new DOMPoint(q.x + cx, q.y + cy)); return [c.x + (v.x || 0) / (at?.kx || 1), c.y + (v.y || 0) / (at?.ky || 1)]; });
    return at ? on.map(([x, y]) => [round(at.x + x * at.kx), round(at.y + y * at.ky)]) : skin(e.canvas, on);
  }
  function told(e, i) {
    const p = parts[i.ref] || {}, v = M.at(p, T), f = i.font ? fontOf(i.font) : {}, at = place(e.canvas), k = Math.hypot(i.m.a, i.m.b) * (at?.kx || 1) || 1, quad = corners(e, i), text = i.kind === 'text' ? flat(p.text ?? i.was) : '';
    return { ref: i.ref, kind: i.kind, on: 'canvas', label: (text || i.was.replace(/\.\w+$/, '') || 'Picture').slice(0, 60), text, was: i.was, written: false, ...(quad ? around(quad) : { x: 0, y: 0, w: 0, h: 0 }), seen: p.hide ? 0 : round(i.alpha * (v.opacity ?? 1) * (e.canvas.isConnected ? kit.seen(e.canvas) : 1)),
      style: { color: v.color || (typeof i.color === 'string' && /^#\w{6}$/.test(i.color) ? i.color : null), size: v.size || round((f.size || 0) * k), weight: v.weight || f.weight, italic: !!(v.italic || f.italic), font: v.font || f.family?.split(',')[0].replace(/["']/g, '').trim(), align: i.align, spacing: v.spacing ?? round((i.spacing || 0) * k) } };
  }
  const words = () => { const all = canvases.flatMap(e => e.items.map(i => told(e, i))), lost = all.filter(q => !q.w); for (const q of all) if (q.w) { const t = lost.filter(x => x.was === q.was && x.kind === q.kind).map(x => x.ref); if (t.length) q.twins = t; } return all; };

  // ---------------------------------------------------------------- three.js
  // three.js tells developer tools about every scene and renderer it makes; here the listener is this file.
  const scenes = [], views = new Map(), wrapped = new WeakSet(), ear = root.__THREE_DEVTOOLS__ = new EventTarget();
  const join = s => { if (s?.isScene && !scenes.includes(s)) scenes.push(s); };
  ear.addEventListener('observe', e => { const d = e.detail; if (d?.isScene) join(d); else if (d && typeof d.render === 'function') wrap(d); else if (d?.isWebGLRenderer) queueMicrotask(() => wrap(d)); });
  function wrap(r) {
    if (wrapped.has(r) || typeof r.render !== 'function') return; wrapped.add(r); const real = r.render;
    r.render = function (scene, camera, ...a) {
      if (!scene?.isScene || !camera) return real.call(this, scene, camera, ...a); join(scene);
      const off = !!r.getRenderTarget?.(), had = views.get(scene); if (!had || had.tick !== tick || had.off && !off) views.set(scene, { camera, renderer: r, tick, off });
      const undo = lay(scene, camera); try { return real.call(this, scene, camera, ...a); } finally { undo(); }
    };
  }
  const mat = m => new DOMMatrix([...m.elements]), rectOf = r => { const c = r.domElement, b = c?.isConnected && c.getBoundingClientRect(); return b && b.width > 0 && b.height > 0 ? b : { x: 0, y: 0, width: kit.width, height: kit.height }; };
  const find = ref => { const m = /^@(\d+)>([\d.]+)$/.exec(ref); let o = m && scenes[+m[1]]; if (o) for (const i of m[2].split('.')) o = o?.children[+i]; return o || null; };
  const refOf = o => { const path = []; while (o && !o.isScene) { if (!o.parent) return null; path.unshift(o.parent.children.indexOf(o)); o = o.parent; } const n = scenes.indexOf(o); return n < 0 || !path.length ? null : `@${n}>${path.join('.')}`; };
  const skins = o => [].concat(o.material || []);
  /** The middle and size of an object in the world, its children included. */
  function bounds(o) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; o.traverse(q => { const g = q.geometry; if (!g?.attributes?.position) return; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, w = mat(q.matrixWorld), many = q.isInstancedMesh ? Math.min(q.count, 400) : 1;
      for (let n = 0; n < many; n++) { const m = q.isInstancedMesh ? w.multiply(new DOMMatrix([...q.instanceMatrix.array.slice(n * 16, n * 16 + 16)])) : w; for (let i = 0; i < 8; i++) { const p = m.transformPoint(new DOMPoint(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); [p.x, p.y, p.z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); } } });
    return lo[0] > hi[0] ? null : { lo, hi, mid: new DOMPoint((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2) };
  }
  const spare = new WeakMap(); // object -> its own copies of its materials, for a colour of its own
  function dress(o, v, seen, undo) {
    const own = o.material; if (!own || !(v.fill || v.image || seen < 1)) return; const list = skins(o), set = spare.get(o)?.length === list.length ? spare.get(o) : list.map(() => null); spare.set(o, set);
    const now = list.map((m, i) => { if (!m?.clone || m.isShaderMaterial && !m.color) return m; let c = set[i]; if (!c || c.type !== m.type) { c = set[i] = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; } else if (!m.isShaderMaterial) c.copy(m);
      if (v.fill && c.color) c.color.set(v.fill); if (v.image && m.map) { const im = kit.image(v.image); if (im) { if (c.doomSkin?.id !== v.image) { const t = m.map.clone(); t.source = new m.map.source.constructor(im); t.needsUpdate = true; c.doomSkin = { id: v.image, t }; } c.map = c.doomSkin.t; } }
      if (seen < 1) { c.opacity = m.opacity * seen; if (!c.transparent) { c.transparent = true; c.needsUpdate = true; } } return c; });
    o.material = Array.isArray(own) ? now : now[0]; undo.push(() => { o.material = own; });
  }
  /** The changes of one scene for one drawing; gives back how to take them off. */
  function lay(scene, camera) {
    const n = scenes.indexOf(scene), mine = Object.entries(parts).filter(([r]) => r.startsWith(`@${n}>`)).sort((a, b) => a[0].length - b[0].length), undo = []; if (!mine.length) return () => 0;
    scene.updateMatrixWorld(); if (!camera.parent) camera.updateMatrixWorld(); const view = mat(camera.matrixWorld).inverse(), back = mat(camera.matrixWorld), pr = camera.projectionMatrix.elements, rect = rectOf(views.get(scene).renderer);
    for (const [ref, p] of mine) {
      const o = find(ref); if (!o) continue; const v = M.at(p, T), m = M.push(p, T, { start: 0, end: kit.duration, unit: Math.min(kit.width, kit.height) / 1080 }); if (p.hide) { const was = o.visible; o.visible = false; undo.push(() => { o.visible = was; }); continue; }
      const seen = (v.opacity ?? 1) * m.o; o.traverse(q => dress(q, v, seen, undo));
      const x = (v.x || 0) + m.x, y = (v.y || 0) + m.y, s = (v.scale ?? 1) * m.s, sx = s * (v.sx ?? 1) * m.sx, sy = s * (v.sy ?? 1) * m.sy, r = (v.rot || 0) + m.r; if (!(x || y || r || v.rx || v.ry || sx !== 1 || sy !== 1)) continue;
      const mid = bounds(o)?.mid || mat(o.matrixWorld).transformPoint(new DOMPoint(0, 0, 0)), c = view.transformPoint(mid), deep = camera.isOrthographicCamera ? 1 : Math.max(1e-6, -c.z), dx = x / rect.width * 2 * deep / pr[0], dy = -y / rect.height * 2 * deep / pr[5];
      const turn = new DOMMatrix().translate(c.x + dx, c.y + dy, c.z).rotateAxisAngle(0, 0, 1, -r).rotateAxisAngle(1, 0, 0, -(v.rx || 0)).rotateAxisAngle(0, 1, 0, v.ry || 0).scale(Math.max(1e-4, sx), Math.max(1e-4, sy), Math.max(1e-4, s)).translate(-c.x, -c.y, -c.z);
      const local = (o.parent ? mat(o.parent.matrixWorld).inverse() : new DOMMatrix()).multiply(back).multiply(turn).multiply(view).multiply(mat(o.matrixWorld)), was = [...o.matrix.elements], auto = o.matrixAutoUpdate;
      o.matrixAutoUpdate = false; o.matrix.elements.splice ? o.matrix.elements.splice(0, 16, ...local.toFloat64Array()) : o.matrix.elements.set(local.toFloat64Array()); o.matrixWorldNeedsUpdate = true; o.updateMatrixWorld(true);
      undo.push(() => { o.matrixAutoUpdate = auto; was.forEach((q, i) => { o.matrix.elements[i] = q; }); o.matrixWorldNeedsUpdate = true; o.updateMatrixWorld(true); });
    }
    return () => { while (undo.length) undo.pop()(); };
  }
  const isThing = o => o.visible && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.geometry?.attributes?.position && skins(o).some(m => m && m.visible !== false && m.opacity > .02 && m.colorWrite !== false);
  function each(scene, fn) { (function go(o) { if (!o.visible) return; if (isThing(o)) fn(o); for (const c of o.children) go(c); })(scene); }
  /** From an object's own space to the picture. */
  function lens(scene, o) { const { camera, renderer } = views.get(scene), r = rectOf(renderer), m = mat(camera.projectionMatrix).multiply(mat(camera.matrixWorld).inverse()).multiply(mat(o.matrixWorld)).toFloat64Array();
    return (x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= 1e-9) return null; return [r.x + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2 * r.width, r.y + (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2 * r.height, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; }; }
  function dots(scene, o, most = 1500) { const out = []; o.traverse(q => { const a = q.geometry?.attributes?.position; if (!a || !q.visible) return; const many = q.isInstancedMesh ? Math.min(q.count, 300) : 1, step = Math.max(1, Math.floor(a.count * many / most)), f = lens(scene, q), e = q.instanceMatrix?.array;
    for (let n = 0; n < many; n++) for (let i = 0; i < a.count; i += step) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (q.isInstancedMesh) { const b = n * 16; [x, y, z] = [0, 1, 2].map(k => e[b + k] * x + e[b + 4 + k] * y + e[b + 8 + k] * z + e[b + 12 + k]); } const p = f(x, y, z); if (p) out.push(p); } }); return out; }
  const NAMES = { Box: 'Box', RoundedBox: 'Box', Plane: 'Flat plate', Sphere: 'Ball', Cylinder: 'Cylinder', Cone: 'Cone', Torus: 'Ring', TorusKnot: 'Knot', Extrude: 'Solid shape', Text: 'Solid words', Shape: 'Flat shape', Circle: 'Disc', Ring: 'Ring', Icosahedron: 'Crystal', Octahedron: 'Crystal', Tube: 'Tube', Lathe: 'Turned shape', Capsule: 'Capsule' };
  function about(scene, o) {
    const ref = refOf(o), d = ref && dots(scene, o); if (!d?.length) return null; const xs = d.map(p => p[0]), ys = d.map(p => p[1]), x0 = xs.reduce((a, b) => Math.min(a, b)), x1 = xs.reduce((a, b) => Math.max(a, b)), y0 = ys.reduce((a, b) => Math.min(a, b)), y1 = ys.reduce((a, b) => Math.max(a, b)); if (x1 < 0 || y1 < 0 || x0 > kit.width || y0 > kit.height) return null;
    const m = skins(o)[0], group = !isThing(o), c = views.get(scene).renderer.domElement, kind = group ? 'group' : 'object';
    return { ref, kind, on: '3d', picture: !!m?.map, label: (flat(o.name).replace(/[-_]+/g, ' ') || (group ? '3D group' : NAMES[(o.geometry.type || '').replace(/(Buffer)?Geometry$/, '')] || (o.isPoints ? 'Dots' : o.isLine ? 'Line' : '3D object'))).slice(0, 60), text: '', x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0), seen: round((parts[ref]?.hide ? 0 : 1) * (m?.transparent ? m.opacity : 1) * (c?.isConnected ? kit.seen(c) : 1)), written: false, style: { fill: m?.color?.getHexString ? '#' + m.color.getHexString() : null } };
  }
  /** Look at the scenes the way they were drawn, changes included. */
  function staged(fn) { const out = []; for (const s of scenes) { const v = views.get(s); if (!v) continue; s.updateMatrixWorld(); const undo = lay(s, v.camera); try { out.push(...fn(s, v)); } finally { undo(); } } return out; }
  const big = b => b.w * b.h > kit.width * kit.height * .9;
  /** How near an object is at a place of the picture; null when it is not there. */
  function hit(scene, o, x, y) {
    const g = o.geometry, a = g.attributes.position; if (!o.isMesh) { const d = dots(scene, o, 4000).filter(p => Math.hypot(p[0] - x, p[1] - y) < (o.isSprite ? 60 : 12)); return d.length ? Math.min(...d.map(p => p[2])) : null; }
    const many = o.isInstancedMesh ? Math.min(o.count, 2000) : 1, ix = g.index, n = ix ? ix.count : a.count; if (n * many > 1.5e6) return null; const f = lens(scene, o); let best = null;
    for (let q = 0; q < many; q++) { const e = o.instanceMatrix?.array, b = q * 16, p = new Array(a.count); for (let i = 0; i < a.count; i++) { let X = a.getX(i), Y = a.getY(i), Z = a.getZ(i); if (o.isInstancedMesh) [X, Y, Z] = [e[b] * X + e[b + 4] * Y + e[b + 8] * Z + e[b + 12], e[b + 1] * X + e[b + 5] * Y + e[b + 9] * Z + e[b + 13], e[b + 2] * X + e[b + 6] * Y + e[b + 10] * Z + e[b + 14]]; p[i] = f(X, Y, Z); }
      for (let i = 0; i + 2 < n; i += 3) { const A = p[ix ? ix.getX(i) : i], B = p[ix ? ix.getX(i + 1) : i + 1], C = p[ix ? ix.getX(i + 2) : i + 2]; if (!A || !B || !C) continue; const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-9) continue; const u = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, v = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d; if (u < 0 || v < 0 || u + v > 1) continue; const z = u * A[2] + v * B[2] + (1 - u - v) * C[2]; if (z > -1.001 && z < 1.001 && (best === null || z < best)) best = z; } }
    return best;
  }
  /** Points of a canvas that is the skin of an object, on the picture. */
  function skin(canvas, pts) {
    let out = null; staged(s => { each(s, o => { if (out || !skins(o).some(m => ['map', 'emissiveMap', 'alphaMap'].some(k => (m[k]?.source?.data || m[k]?.image) === canvas))) return; const g = o.geometry, a = g.attributes.position, uv = g.attributes.uv, ix = g.index, n = ix ? ix.count : a.count; if (!uv || n > 3e5) return; const f = lens(s, o);
      const on = pts.map(([x, y]) => { const u = x / canvas.width, v = 1 - y / canvas.height; let p = null, z = 9; for (let i = 0; i + 2 < n; i += 3) { const [A, B, C] = [0, 1, 2].map(k => ix ? ix.getX(i + k) : i + k), ax = uv.getX(A), ay = uv.getY(A), bx = uv.getX(B), by = uv.getY(B), cx = uv.getX(C), cy = uv.getY(C), d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-12) continue; const r = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / d, q = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / d, w = 1 - r - q; if (r < -1e-4 || q < -1e-4 || w < -1e-4) continue; const at = f(r * a.getX(A) + q * a.getX(B) + w * a.getX(C), r * a.getY(A) + q * a.getY(B) + w * a.getY(C), r * a.getZ(A) + q * a.getZ(B) + w * a.getZ(C)); if (at && at[2] < z) { z = at[2]; p = [round(at[0]), round(at[1])]; } } return p; });
      if (on.every(Boolean)) out = on; }); return []; }); return out;
  }

  // ---------------------------------------------------------------- for stage.js
  /** What is at a place, the nearest first, then the groups around the first object. */
  function pick(x, y) {
    const text = words().filter(w => w.w > 0 && w.seen > .03 && x >= w.x - 4 && x <= w.x + w.w + 4 && y >= w.y - 4 && y <= w.y + w.h + 4).reverse(), up = [];
    const solid = staged(s => { const at = []; each(s, o => { const z = hit(s, o, x, y); if (z !== null) at.push([z, o]); }); at.sort((a, b) => a[0] - b[0]); const first = at[0]?.[1]; for (let o = first?.parent; o && !o.isScene && up.length < 4; o = o.parent) { const q = about(s, o); if (q && !big(q)) up.push({ ...q, kind: 'group' }); } return at.slice(0, 8).map(([, o]) => about(s, o)).filter(Boolean); });
    return { things: [...text, ...solid.filter(q => !big(q))], big: solid.filter(big), up };
  }
  const list = () => [...words().slice(0, 150), ...staged(s => { const out = []; each(s, o => { if (out.length < 120) { const q = about(s, o); if (q) out.push(q); } }); return out; })];
  function one(ref) { if (ref[0] === '^') return words().find(w => w.ref === ref) || null; return staged(s => { const o = find(ref), top = o && (() => { let q = o; while (q.parent) q = q.parent; return q; })(); return top === s ? [about(s, o) || null].filter(Boolean) : []; })[0] || (find(ref) && parts[ref]?.hide ? { ref, kind: 'object', on: '3d', label: find(ref).name || '3D object', text: '', x: 0, y: 0, w: 0, h: 0, seen: 0, style: {} } : null); }
  const solidPart = o => JSON.stringify(Object.entries(o).filter(([r]) => r[0] === '@'));
  root.DoomDrawn = {
    /** kit: width, height, duration, nameOf(address), image(media id), seen(element) */
    start(k) { kit = k; }, set(edit) { const next = edit?.parts || {}; if (kit && solidPart(next) !== solidPart(parts)) moved = true; parts = next; },
    time(t) { T = t; tick++; }, pick, list, one,
    /** True once after an object changed: the scene has to draw again even if the time is the same. */
    takeMoved() { const was = moved && scenes.length > 0; moved = false; return was; }, get any() { return canvases.length + scenes.length > 0; },
  };
})(window);
