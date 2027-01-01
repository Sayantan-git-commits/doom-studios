/* Doom Studios — changing a scene by hand, and motion design.
 * Click a thing in the picture: change its words, font, colour and place, or let it move with keyframes.
 * Everything is kept in clip.edit (see libs/composition/motion.js), apart from the scene's own code, so Undo and "Put back" always work.
 * Parts: StudioMotion.edit* change the data (agents use run()), the overlay draws the frame and handles on the preview,
 * the inspector shows what can be set, and the Motion panel under the timeline holds layers, keyframes and the ease graph.
 */
(() => {
'use strict';
const M = window.DoomMotion, K = window.DoomVideo.kit, $ = id => document.getElementById(id), { esc, clamp, uid, toast } = K;
const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim(), copy = v => JSON.parse(JSON.stringify(v)), r2 = v => +(+v).toFixed(2), same = (a, b) => Math.abs(a - b) < .012;
const FONTS = [...new Set([...Object.keys(window.DoomFromHyperframes?.FONTS || {})])].sort();
const comp = () => { const c = K.selected; return c?.kind === 'composition' ? c : null; };
const size = c => [c.width || K.W(), c.height || K.H()], at = c => window.DoomClock.mapTime(c, K.time - c.start);
const filmTime = (c, t) => c.start + Math.max(0, (t - (c.in || 0)) / (c.speed || 1) - (c.offset || 0)), lasts = c => c.sourceDuration ?? c.duration;
const layerOf = (c, ref) => c.edit?.layers?.find(l => '#' + l.id === ref), own = (c, ref) => !ref ? null : ref[0] === '#' ? layerOf(c, ref) : c.edit?.parts?.[ref];

let ref = null, more = new Set(), info = null, near = [], everything = [], showAll = false, key = null, pen = null, hold = null, typing = null, asked = 0, clipId = null, zoom = 1, held = null;

// ------------------------------------------------------------------ changing the data
function put(c, e) { const clean = M.clean(e); if (clean) c.edit = clean; else delete c.edit; }
/** Change what is set on a thing. fn gets its settings and alters them. */
function write(c, r, fn) {
  const e = copy(c.edit || {}); if (r[0] === '#') { const l = e.layers?.find(q => '#' + q.id === r); if (!l) return; fn(l); } else for (const q of kin(c, r)) { const p = (e.parts ||= {})[q] ||= {}; fn(p); if (!Object.keys(p).length) delete e.parts[q]; }
  put(c, e);
}
function setKey(o, k, v, t, e = 'smooth') { const l = (o.keys ||= {})[k] ||= [], q = l.find(x => same(x.t, t)); if (q) q.v = v; else l.push({ t: +t.toFixed(3), v, e }); l.sort((a, b) => a.t - b.t); }
/** The value a thing has now: what was set, or what the scene gave it. */
function value(c, r, k) {
  const o = own(c, r), v = o && M.at(o, at(c))[k]; if (v !== undefined) return v; const s = info?.ref === r ? info.style || {} : {};
  if (r[0] === '#') { const l = layerOf(c, r), d = { color: '#ffffff', size: 90, weight: 700, font: 'Inter', align: 'center', line: 1.1, fill: l?.type === 'text' ? undefined : '#ff914d', strokeColor: '#ffffff', stroke: l?.type === 'line' || l?.type === 'path' && !l.closed ? 10 : 0, shadowColor: '#000000', w: info?.ref === r ? info.w : 300, h: info?.ref === r ? info.h : 300 }; return d[k] ?? M.START[k]; }
  return s[k] ?? M.START[k];
}
function set(c, r, k, v) { write(c, r, o => { if (v === undefined || v === '' || v === false) { delete o[k]; if (o.keys) delete o.keys[k]; } else if (o.keys?.[k]) setKey(o, k, v, at(c)); else o[k] = v; }); }
function toggleKey(c, r, k) {
  const t = at(c), v = value(c, r, k);
  write(c, r, o => { const l = o.keys?.[k], q = l?.find(x => same(x.t, t)); if (!q) { delete o[k]; setKey(o, k, v, t); return; } o.keys[k] = l.filter(x => x !== q); if (!o.keys[k].length) { delete o.keys[k]; if (v !== M.START[k]) o[k] = v; } });
}
function addLayer(c, l, step = K.mutate) {
  const id = 'l' + uid().slice(1), e = copy(c.edit || {}), full = { ...l, id }; step(() => { put(c, { ...e, layers: [...(e.layers || []), full] }); });
  const seen = filmTime(c, (l.start || 0) + (l.in?.d || 0)) + .02; if (seen > K.time && seen < c.start + c.duration) K.setTime(seen); choose(c, '#' + id); return id; // it comes in: go to where it stands
}
function dropLayers(c, refs) { const e = copy(c.edit || {}); e.layers = (e.layers || []).filter(l => !refs.has('#' + l.id)); for (const r of refs) if (r[0] !== '#') delete e.parts?.[r]; put(c, e); }

const opts = c => K.compOpts(c), look = (c, a) => window.DoomCompositions.look(c, at(c), opts(c), a);
/** New words for a thing of the scene. The best place is where they were written: then the scene's own movement uses them. */
async function setText(c, r, text, step = K.mutate) {
  const was = copy(c.edit || {}), it = await look(c, { ref: r }); if (!it) throw Error('That is not in the picture any more.'); const now = flat(it.text), want = flat(text); if (now === want && !/\n/.test(text)) return;
  const part = was.parts?.[r], tries = [], ink = r[0] === '^', shown = async () => { try { const q = await look(c, { ref: r }); if (flat(q?.text) === want || !ink) return flat(q?.text); return (await look(c, {})).some(x => x.ref[0] === '^' && flat(x.text) === want) ? want : null; } catch (_) { return null; } };
  if (part?.text === undefined) {
    if (it.written && it.was !== undefined && flat(it.was) === now) tries.push(e => { (e.texts ||= {})[r] = text; });
    const before = was.words?.find(w => flat(w.to) === now); // changed before
    if (before) tries.push(e => { const w = e.words.find(q => q.from === before.from); w.to = text; if (flat(w.from) === want) e.words = e.words.filter(q => q !== w); });
    else if (now.length > 2 && M.written(window.DoomCompositionManifest.clean(c), now)) tries.push(e => { (e.words ||= []).push({ from: now, to: text }); });
  }
  const twins = ink ? (await look(c, {})).filter(q => q.ref[0] === '^' && q.was === it.was && (!q.w || q.ref.split('.')[0] === r.split('.')[0])).map(q => q.ref) : []; // the same words in several drawings of one scene (a shadow, a mask, the back of a label) change together
  tries.push(e => { for (const q of new Set([r, ...twins])) ((e.parts ||= {})[q] ||= {}).text = text; });
  const start = copy(was); let done = null;
  for (const t of tries) { const e = copy(start); t(e); put(c, e); if (await shown() === want) { done = c.edit; break; } }
  if (!done) done = c.edit; put(c, start); step(() => { put(c, done); }); // one step for Undo
}
/** A picture from the library in place of a photo or a logo. */
function setPicture(c, r, id) { K.mutate(() => write(c, r, o => { if (id) o.image = id; else delete o.image; })); }

// ------------------------------------------------------------------ choosing
function choose(c, r, add = false) {
  if (clipId !== c?.id) { more.clear(); near = []; everything = []; clipId = c?.id; }
  if (add && ref && r !== ref) { more.has(r) ? more.delete(r) : more.add(r); } else { more.clear(); ref = r; } key = null; if (info?.ref !== r) info = null; done(); refresh();
}
const all = () => [ref, ...more].filter(Boolean);
function done() { K.renderInspector(); panel(); frame(); }
let later = 0;
/** Ask the page what the chosen thing looks like now. */
function refresh(slow = 0) { clearTimeout(later); later = setTimeout(async () => { const c = comp(); if (!c || K.playing) return; const n = ++asked; try { const got = ref ? await look(c, { ref }) : null; if (n !== asked) return; remember(c, got); const first = !info && got; info = got; if (first && !$('inspector').contains(document.activeElement)) K.renderInspector(); frame(); } catch (_) {} }, slow); }
async function listAll(c) { try { everything = await look(c, {}); for (const q of everything) remember(c, q); panel(); } catch (_) {} }
const called = new Map(), remember = (c, q) => { if (q && q.label) called.set(c.id + q.ref, q.label); if (q?.twins) twins.set(c.id + q.ref, q.twins); };

// ------------------------------------------------------------------ the picture: frame, handles, typing, pen
const over = document.createElement('div'); over.id = 'moOver'; over.innerHTML = '<svg></svg><div class="mo-box" hidden><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><i data-h="e"></i><i data-h="s"></i><i data-h="turn" title="Turn"></i><span></span></div><textarea hidden aria-label="New words"></textarea>';
$('stageWrap').append(over); const svg = over.querySelector('svg'), box = over.querySelector('.mo-box'), type = over.querySelector('textarea');
/** From the scene's pixels to the preview's. */
function scale(c) { const b = K.compBox(c), a = K.canvas.getBoundingClientRect(), k = a.width / K.W(), [w] = size(c); return { k: b.w / w * k, x: b.x * k, y: b.y * k }; }
const toScene = (c, p) => { const b = K.compBox(c), [w, h] = size(c); return { x: (p.x - b.x) / b.w * w, y: (p.y - b.y) / b.h * h }; };
function frame() {
  const a = K.canvas.getBoundingClientRect(), w = $('stageWrap').getBoundingClientRect(); Object.assign(over.style, { left: a.left - w.left + 'px', top: a.top - w.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  const c = comp(), show = c && info && ref === info.ref && !K.playing && !typing && inTime(c) && info.w >= 0; box.hidden = !show; if (pen) drawPen(c); else svg.innerHTML = ''; if (!show) return;
  const s = scale(c), q = info.quad; Object.assign(box.style, { left: s.x + info.x * s.k + 'px', top: s.y + info.y * s.k + 'px', width: Math.max(4, info.w * s.k) + 'px', height: Math.max(4, info.h * s.k) + 'px' });
  box.classList.toggle('group', info.kind === 'group'); box.classList.toggle('sides', !!info.layer && /^(rect|ellipse|image|star|polygon|text|line)$/.test(info.kind)); box.lastElementChild.textContent = info.label || '';
  let extra = ''; const pts = l => l.map(p => `${s.x + p[0] * s.k},${s.y + p[1] * s.k}`).join(' '); if (q) extra += `<polygon points="${pts(q)}"/>`;
  const o = own(c, ref), path = o?.keys?.x || o?.keys?.y; // the way a moving thing takes
  if (path && (o.keys.x?.length || 0) + (o.keys.y?.length || 0) > 1) { const ts = [...(o.keys.x || []), ...(o.keys.y || [])].map(k => k.t), t0 = Math.min(...ts), t1 = Math.max(...ts), now = M.at(o, at(c)), mid = q ? info.at : [info.x + info.w / 2, info.y + info.h / 2], spot = t => { const v = M.at(o, t); return [mid[0] + (v.x || 0) - (now.x || 0), mid[1] + (v.y || 0) - (now.y || 0)]; };
    if (t1 > t0) extra += `<polyline class="way" points="${pts(Array.from({ length: 49 }, (_, i) => spot(t0 + (t1 - t0) * i / 48)))}"/>` + [...new Set(ts)].map(t => { const [x, y] = spot(t); return `<circle cx="${s.x + x * s.k}" cy="${s.y + y * s.k}" r="4"/>`; }).join(''); }
  svg.innerHTML = extra;
}
const inTime = c => K.time >= c.start - 1e-6 && K.time < c.start + c.duration;
/** The mouse goes down on the preview over a composition. True: it is ours. */
function down(e, p, c) {
  if (typing) finish(true); if (pen) { penDown(e, p); return true; }
  if (c?.kind !== 'composition') { if (ref) { ref = info = null; more.clear(); panel(); frame(); } return false; }
  const s = toScene(c, p), again = K.selected === c && clipId === c.id, free = c.track !== 'v1', inside = ref && info && clipId === c.id && s.x >= info.x && s.x <= info.x + info.w && s.y >= info.y && s.y <= info.y + info.h;
  if (!again) K.select(c.id); if (!again && free) { ref = info = null; clipId = c.id; panel(); frame(); }
  if (free && !inside) { hold = { mode: 'clip', c, click: s, deeper: e.altKey, add: e.shiftKey || e.ctrlKey, x: e.clientX, y: e.clientY }; return false; } // a clip over the film moves as a whole; a plain click chooses what is in it
  const go = { mode: 'move', p0: s, c, snap: JSON.stringify(c.edit || null), moved: false, was: {}, click: s, deep: inside }; hold = go; K.canvas.setPointerCapture(e.pointerId);
  if (inside && !e.shiftKey && !e.ctrlKey) grab(go); else pickAt(c, s, e.altKey, e.shiftKey || e.ctrlKey).then(() => { if (hold === go) grab(go); }); return true;
}
const grab = go => { go.ready = true; for (const r of all()) go.was[r] = { x: +value(go.c, r, 'x') || 0, y: +value(go.c, r, 'y') || 0 }; };
/** The same words in a drawing that has no place of its own (the lettering behind a 3D title, say) take every change too. */
const twins = new Map(), kin = (c, r) => [r, ...(twins.get(c.id + r) || [])];
async function pickAt(c, s, deeper, add) { const n = ++asked; try { const got = await look(c, { x: s.x, y: s.y }); if (n !== asked) return; near = got; const i = near.findIndex(q => q.ref === ref), best = deeper && i >= 0 ? near[(i + 1) % near.length] : near[0]; if (!best) { choose(c, null); return; } remember(c, best); if (!add) info = best; choose(c, best.ref, add); } catch (e) { toast(e.message); } }
K.canvas.addEventListener('pointermove', e => { if (pen?.drag) { penMove(e); return; } if (!hold || hold.mode !== 'move') return; const go = hold, s = toScene(go.c, K.stagePoint(e)); let dx = s.x - go.p0.x, dy = s.y - go.p0.y; if (!go.moved && Math.hypot(dx, dy) < 4 / scale(go.c).k) return; go.moved = true; if (!go.ready) return; move(go, dx, dy, e.shiftKey); });
/** Move everything chosen; it catches on the middle of the picture. */
function move(go, dx, dy, straight) {
  if (straight) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; const [w, h] = size(go.c);
  if (info) { go.box ||= { ...info }; const cx = go.box.x + go.box.w / 2 + dx, cy = go.box.y + go.box.h / 2 + dy; if (Math.abs(cx - w / 2) < w * .012) dx += w / 2 - cx; if (Math.abs(cy - h / 2) < h * .01) dy += h / 2 - cy; }
  go.by = [dx, dy]; for (const [r, o] of Object.entries(go.was)) if (!redraws(r)) write(go.c, r, q => { for (const [k, v] of [['x', o.x + dx], ['y', o.y + dy]]) if (q.keys?.[k]) setKey(q, k, r2(v), at(go.c)); else if (r2(v) || r[0] === '#') q[k] = r2(v); else delete q[k]; });
  if (info && go.box) { info.x = go.box.x + dx; info.y = go.box.y + dy; if (info.quad) { info.quad = go.box.quad.map(p => [p[0] + dx, p[1] + dy]); info.at = [go.box.at[0] + dx, go.box.at[1] + dy]; } } K.draw(); frame();
}
/** One history step for a whole drag. */
function settle(go) { if (!go || JSON.stringify(go.c.edit || null) === go.snap) return; const now = go.c.edit, before = JSON.parse(go.snap); if (before) go.c.edit = before; else delete go.c.edit; K.mutate(() => { if (now) go.c.edit = now; else delete go.c.edit; }); refresh(); }
K.canvas.addEventListener('pointerup', e => { if (pen) { pen.drag = null; return; } const go = hold; hold = null; if (!go) return; if (go.mode === 'clip') { if (Math.hypot(e.clientX - go.x, e.clientY - go.y) < 4) pickAt(go.c, go.click, go.deeper, go.add); else refresh(); return; } if (go.moved) { if (go.by) for (const [r, o] of Object.entries(go.was)) if (redraws(r)) write(go.c, r, q => { q.x = r2(o.x + go.by[0]); q.y = r2(o.y + go.by[1]); }); settle(go); } else if (go.deep) pickAt(go.c, go.click, false, false); });
K.canvas.addEventListener('dblclick', e => { const c = comp(); if (pen) { penEnd(false); return; } if (c && info?.kind === 'text') { e.preventDefault(); startTyping(c); } });

box.addEventListener('pointerdown', e => {
  const h = e.target.dataset.h, c = comp(); if (!h || !c) return; e.preventDefault(); e.stopPropagation(); e.target.setPointerCapture(e.pointerId);
  const s = scale(c), a = K.canvas.getBoundingClientRect(), mid = info.at && info.layer ? info.at : [info.x + info.w / 2, info.y + info.h / 2], cx = a.left + s.x + mid[0] * s.k, cy = a.top + s.y + mid[1] * s.k, go = { c, mode: h, snap: JSON.stringify(c.edit || null), far: Math.hypot(e.clientX - cx, e.clientY - cy), turn: Math.atan2(e.clientY - cy, e.clientX - cx), scale: value(c, ref, 'scale'), rot: value(c, ref, 'rot'), w: info.w, h: info.h, real: info.layer ? [value(c, ref, 'w'), value(c, ref, 'h')] : null, x: e.clientX, y: e.clientY };
  const put = (k, v) => { if (!redraws(ref)) return set(c, ref, k, v); go.last = [k, v]; if (k === 'scale') { const f = v / go.scale; box.style.transform = `scale(${f})`; } else box.style.transform = `rotate(${v - go.rot}deg)`; }, mv = q => {
    if (h === 'turn') { let d = (Math.atan2(q.clientY - cy, q.clientX - cx) - go.turn) * 180 / Math.PI; if (d > 180) d -= 360; if (d < -180) d += 360; d += go.rot; if (q.shiftKey) d = Math.round(d / 15) * 15; put('rot', r2(d)); }
    else if (h === 'e' || h === 's') { const i = h === 'e' ? 0 : 1, by = ((i ? q.clientY - go.y : q.clientX - go.x) / s.k) / (go.scale || 1) * 2; set(c, ref, i ? 'h' : 'w', Math.max(4, Math.round(go.real[i] + by))); }
    else put('scale', r2(Math.max(.02, go.scale * Math.hypot(q.clientX - cx, q.clientY - cy) / Math.max(4, go.far))));
    if (!redraws(ref)) { K.draw(); refresh(30); }
  }, up = () => { box.style.transform = ''; if (go.last) set(c, ref, ...go.last); e.target.removeEventListener('pointermove', mv); e.target.removeEventListener('pointerup', up); settle(go); K.renderInspector(); };
  e.target.addEventListener('pointermove', mv); e.target.addEventListener('pointerup', up);
});

function startTyping(c) {
  const s = scale(c), st = info.style || {}, layer = layerOf(c, ref); typing = { c, ref }; type.hidden = false; type.value = layer ? layer.text : info.lines || info.text; const px = clamp((st.size || value(c, ref, 'size') || 40) * s.k * (info.layer ? value(c, ref, 'scale') : 1), 12, 90);
  Object.assign(type.style, { left: s.x + info.x * s.k - 6 + 'px', top: s.y + info.y * s.k - 6 + 'px', width: Math.max(150, info.w * s.k + 30) + 'px', height: Math.max(px * 1.5, info.h * s.k + 14) + 'px', fontSize: px + 'px' }); box.hidden = true; type.focus(); type.select();
}
async function finish(keep) { const t = typing; typing = null; type.hidden = true; if (t && keep) { try { await words(t.c, t.ref, type.value); } catch (e) { toast(e.message); } } refresh(); }
const redraws = r => r?.[0] === '^'; // drawn on a canvas: the scene starts again for it, so wait until the hand is still
async function words(c, r, text) { if (!flat(text)) return toast('Use Hide to take the words away.'); if (r[0] === '#') K.mutate(() => set(c, r, 'text', text)); else await setText(c, r, text); if (clipId === c.id) { if (redraws(r) && !await look(c, { ref: r })) { const q = (await look(c, {})).find(x => x.ref[0] === '^' && flat(x.text) === flat(text)); if (q) { choose(c, q.ref); return; } } info = null; refresh(); } }
type.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') finish(false); else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } }); type.addEventListener('blur', () => { if (typing) finish(true); });

// the pen: a click sets a corner, a drag bends the line there
function startPen() { const c = comp(); if (!c) return; pen = { pts: [], drag: null }; ref = info = null; K.canvas.style.cursor = 'crosshair'; toast('Click to set points, drag to bend. Enter or double-click ends the line; the first point closes it.'); frame(); }
function penDown(e, p) { const c = comp(); if (!c) { pen = null; return; } const s = toScene(c, p), f = pen.pts[0], l = pen.pts.at(-1); if (pen.pts.length > 2 && Math.hypot(s.x - f[0], s.y - f[1]) < 14 / scale(c).k) return penEnd(true); if (l && Math.hypot(s.x - l[0], s.y - l[1]) < 3 / scale(c).k) return; const q = [r2(s.x), r2(s.y), 0, 0, 0, 0]; pen.pts.push(q); pen.drag = q; K.canvas.setPointerCapture(e.pointerId); frame(); }
function penMove(e) { const s = toScene(comp(), K.stagePoint(e)), q = pen.drag; q[4] = r2(s.x - q[0]); q[5] = r2(s.y - q[1]); q[2] = -q[4]; q[3] = -q[5]; frame(); }
function drawPen(c) { if (!c || !pen.pts.length) { svg.innerHTML = ''; return; } const s = scale(c); svg.innerHTML = `<g transform="translate(${s.x} ${s.y}) scale(${s.k})"><path class="pen" vector-effect="non-scaling-stroke" d="${M.outline({ type: 'path', d: pen.pts })}"/></g>` + pen.pts.map(p => `<circle cx="${s.x + p[0] * s.k}" cy="${s.y + p[1] * s.k}" r="5"/>`).join(''); }
function penEnd(closed) {
  const c = comp(), pts = pen?.pts || []; pen = null; K.canvas.style.cursor = ''; svg.innerHTML = ''; if (!c || pts.length < 2) return frame(); const g = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g.setAttribute('d', M.outline({ type: 'path', d: pts, closed })); svg.append(g); const b = g.getBBox(); g.remove();
  addLayer(c, { type: 'path', closed, d: pts.map(p => [p[0] - b.x, p[1] - b.y, ...p.slice(2)]), w: Math.max(1, r2(b.width)), h: r2(b.height), x: r2(b.x + b.width / 2), y: r2(b.y + b.height / 2), ...(closed ? { fill: '#ff914d' } : { strokeColor: '#ff914d', stroke: Math.round(size(c)[0] / 110), in: { id: 'draw', d: 1 } }), start: 0 });
}

// ------------------------------------------------------------------ the inspector
const row = (l, h) => `<label class="vrow"><span>${l}</span>${h}</label>`, options = (list, v) => list.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(v ?? '') ? ' selected' : ''}>${esc(b)}</option>`).join('');
const mark = (c, k) => { if (redraws(ref)) return ''; const l = own(c, ref)?.keys?.[k], on = l?.some(q => same(q.t, at(c))); return `<button type="button" class="vkey${l ? ' has' : ''}${on ? ' on' : ''}" data-act="mo:key:${k}" title="${on ? 'Remove this keyframe' : 'Set a keyframe here'}" aria-label="${on ? 'Remove' : 'Set'} keyframe for ${k}"></button>`; };
const slide = (c, k, a, b, step, u = '') => { const v = +value(c, ref, k) || 0; return `<span class="pair"><input type="range" data-k="mo.${k}" data-t="num" value="${v}" min="${Math.min(a, v)}" max="${Math.max(b, v)}" step="${step}"><output>${v.toFixed(step < 1 ? 2 : 0)}${u}</output>${mark(c, k)}</span>`; };
const paint = (c, k) => { const v = value(c, ref, k); return `<span class="pair"><input type="color" data-k="mo.${k}" value="${M.isHex(v) ? v : '#ffffff'}"><span class="mo-gap"></span>${mark(c, k)}</span>`; };
const pick = (k, list, v) => `<select data-mo="${k}">${options(list, v)}</select>`;
const moves = (o, k, names) => { const m = o?.[k]; return row({ in: 'Comes in', out: 'Goes out', loop: 'Keeps moving' }[k], pick(k, [['', 'Nothing'], ...names], m?.id)) + (!m ? '' : k === 'loop' ? row('How much', `<input type="number" data-mo="loop.much" value="${m.much ?? 1}" step=".1" min="0" max="10">`) : row('Time (s)', `<span class="pair"><input type="number" data-mo="${k}.d" value="${m.d ?? .6}" step=".1" min=".05" max="30" aria-label="Seconds"><select data-mo="${k}.ease" aria-label="Speed curve">${options([['', 'Usual curve'], ...M.EASE_NAMES], typeof m.ease === 'string' ? m.ease : '')}</select></span>`) + row(k === 'in' ? 'Begins at (s)' : 'Ends at (s)', `<input type="number" data-mo="${k}.at" value="${m.at ?? ''}" placeholder="auto" step=".1" min="0" max="900">`)); };
const scanned = new Map();
/** Colours, lists and words in the scene's code. Read once per version of the code. */
function scan(c) { const k = window.DoomCompositions.buildKey({ ...c, edit: null, deps: [], capture: '', assets: 0, duration: 0 }, 0), had = scanned.get(c.id); if (had?.k === k) return had.v; let v = { colors: [], tables: [], words: [] }; try { v = M.scan(window.DoomCompositionManifest.clean(c)); } catch (_) {} scanned.set(c.id, { k, v }); return v; }

function inspector(c) {
  if (clipId !== c.id) { clipId = c.id; ref = info = null; more.clear(); near = []; everything = []; key = null; }
  return partFields(c) + `<div class="vsec"><b>Add to this scene</b><div class="mo-tools">${[['text', 'Text', '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'], ['rect', 'Box', '<rect x="4" y="6" width="16" height="12"/>'], ['ellipse', 'Circle', '<circle cx="12" cy="12" r="8"/>'], ['line', 'Line', '<path d="M4 20 20 4"/>'], ['star', 'Star', '<path d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"/>'], ['polygon', 'Polygon', '<path d="M12 3l8 6-3 10H7L4 9z"/>'], ['pen', 'Draw', '<path d="m4 20 4-1L20 7l-3-3L5 16zM14 7l3 3"/>'], ['image', 'Picture', '<rect x="3" y="5" width="18" height="14"/><path d="m4 17 5-5 4 4 3-3 4 4"/>'], ['group', 'Group', '<path d="M4 4h7v7H4zM13 13h7v7h-7zM13 6h4v4M7 14v4h4"/>']].map(([id, n, d]) => `<button data-act="mo:add:${id}" title="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${n}</button>`).join('')}</div></div>` + colourFields(c) + tableFields(c) + wordFields(c);
}
function partFields(c) {
  if (!ref) return '<div class="vsec"><b>Edit the scene</b><div class="vnote">Click anything in the picture to change it. Double-click words to write new ones. Alt-click reaches what lies underneath.</div></div>';
  const o = own(c, ref) || {}, l = layerOf(c, ref), kind = l ? l.type : info?.kind, name = l ? l.name || l.text || M.TYPES[l.type] : info?.label || 'Chosen thing', changed = !!own(c, ref) || c.edit?.texts?.[ref] !== undefined, shape = l && /^(rect|ellipse|line|star|polygon|path)$/.test(kind), open = kind === 'line' || kind === 'path' && !l?.closed, text = kind === 'text';
  let h = `<div class="vsec mo-part"><b>${esc(name.slice(0, 40))}</b>`; if (more.size) h += `<div class="vnote">${more.size + 1} things chosen. Moves, hiding and deleting reach them all.</div>`;
  if (near.length > 1 && near.some(n => n.ref === ref)) h += row('Chosen', `<select data-mo="ref">${options(near.map(n => [n.ref, `${n.kind === 'group' ? 'Around it: ' : ''}${n.ref === ref ? name : called.get(c.id + n.ref) || n.label}`]), ref)}</select>`);
  if (text) { h += `<textarea data-mo="text" rows="2" aria-label="Words">${esc(l ? l.text : info?.lines || info?.text || '')}</textarea>`; const f = value(c, ref, 'font'); h += row('Font', pick('font', [...(FONTS.includes(f) ? [] : [['', f || 'The scene’s own']]), ...FONTS.map(x => [x, x])], FONTS.includes(f) ? f : '')) + row('Size', slide(c, 'size', 8, 400, 1, 'px')) + row('Weight', slide(c, 'weight', 100, 900, 100)) + row('Colour', paint(c, 'color')) + row('Letter space', slide(c, 'spacing', -10, 60, .5)) + row('Line height', slide(c, 'line', .7, 2.2, .05)) + row('Align', pick('align', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], value(c, ref, 'align'))); if (l) h += row('Moves by', pick('each', [['', 'The whole text'], ['letters', 'Letter by letter'], ['words', 'Word by word'], ['lines', 'Line by line']], l.each)) + row('Plate', `<span class="pair"><input type="checkbox" data-mo="plate"${l.fill || l.keys?.fill ? ' checked' : ''} aria-label="Plate behind the words">${l.fill || l.keys?.fill ? paint(c, 'fill') : ''}</span>`); }
  if (shape && !open || !l && (/^(box|shape)$/.test(kind) || info?.on === '3d' && info.style?.fill)) h += row('Colour', paint(c, 'fill')); if (shape && !open) h += row('Second colour', `<span class="pair"><input type="checkbox" data-mo="blend"${l.fill2 ? ' checked' : ''} aria-label="Blend into a second colour">${l.fill2 ? paint(c, 'fill2') : ''}</span>`) + (l.fill2 ? row('Direction', slide(c, 'angle', -180, 180, 5, '°')) : '');
  if (shape) h += row('Line', slide(c, 'stroke', 0, 80, 1, 'px')) + (open || value(c, ref, 'stroke') > 0 ? row('Line colour', paint(c, 'strokeColor')) + row('Drawn from', slide(c, 'trimA', 0, 1, .01)) + row('Drawn to', slide(c, 'trimB', 0, 1, .01)) : ''); if (kind === 'star' || kind === 'polygon') h += row('Points', slide(c, 'points', 3, 20, 1)); if (kind === 'star') h += row('Depth', slide(c, 'inner', .1, 1, .01)); if (kind === 'rect' || kind === 'image' || kind === 'box') h += row('Round corners', slide(c, 'radius', 0, 200, 1, 'px'));
  if ((info?.on === '3d' && !l ? info.picture : ['image', 'svg', 'shape', 'box', 'group'].includes(kind)) && !(l && kind !== 'image')) h += pictureFields(c, o, !!l, kind);
  h += `</div><div class="vsec"><b>Place and look</b>` + row(l ? 'X' : 'Move X', slide(c, 'x', l ? 0 : -size(c)[0] / 2, l ? size(c)[0] : size(c)[0] / 2, 1)) + row(l ? 'Y' : 'Move Y', slide(c, 'y', l ? 0 : -size(c)[1] / 2, l ? size(c)[1] : size(c)[1] / 2, 1)) + row('Scale', slide(c, 'scale', 0, 4, .01)) + row('Turn', slide(c, 'rot', -180, 180, 1, '°')) + row('Visible', slide(c, 'opacity', 0, 1, .01));
  h += `<details${['rx', 'ry', 'sx', 'sy', 'blur', 'shadow', 'cropL', 'ax'].some(k => o[k] !== undefined || o.keys?.[k]) ? ' open' : ''}><summary>More</summary>` + row('Tilt', slide(c, 'rx', -90, 90, 1, '°')) + row('Swing', slide(c, 'ry', -90, 90, 1, '°')) + row('Stretch X', slide(c, 'sx', 0, 4, .01)) + row('Stretch Y', slide(c, 'sy', 0, 4, .01)) + row('Blur', slide(c, 'blur', 0, 60, .5, 'px')) + (kind === 'group' && l ? '' : row('Shadow', slide(c, 'shadow', 0, 120, 1, 'px')) + (value(c, ref, 'shadow') > 0 ? row('Shadow colour', paint(c, 'shadowColor')) : '')) + [['cropL', 'Cut left'], ['cropR', 'Cut right'], ['cropT', 'Cut top'], ['cropB', 'Cut bottom']].map(([k, n]) => row(n, slide(c, k, 0, 100, 1, '%'))).join('') + row('Turns round X', slide(c, 'ax', 0, 1, .01)) + row('Turns round Y', slide(c, 'ay', 0, 1, .01)) + '</details></div>';
  if (!redraws(ref)) h += '<div class="vsec"><b>Movement</b>' + moves(o, 'in', M.MOVE_NAMES) + moves(o, 'out', M.MOVE_NAMES) + moves(o, 'loop', M.LOOP_NAMES); if (l?.each) h += row('Gap between (s)', `<input type="number" data-mo="in.gap" value="${l.in?.gap ?? .04}" step=".01" min="0" max="5">`); h += '<div class="vnote">For your own movement, set a diamond, go to another moment and change the value.</div></div>';
  if (l) h += '<div class="vsec"><b>Layer</b>' + row('Name', `<input data-mo="name" value="${esc(l.name || '')}" placeholder="${esc(M.TYPES[l.type])}">`) + row('From (s)', `<input type="number" data-mo="start" value="${r2(l.start)}" step=".1" min="0">`) + row('To (s)', `<input type="number" data-mo="end" value="${l.end > 900 ? '' : r2(l.end)}" placeholder="the end" step=".1" min="0">`) + row('Follows', pick('parent', [['', 'Nothing'], ...c.edit.layers.filter(q => q.id !== l.id).map(q => [q.id, q.name || q.text || M.TYPES[q.type]])], l.parent)) + '</div>';
  h += `<div class="vsec"><div class="vbtns">${l ? '<button data-act="mo:up">Bring forward</button><button data-act="mo:down">Send back</button><button data-act="mo:copy">Duplicate</button><button data-act="mo:delete">Delete layer</button>' : `<button data-act="mo:hide">${o.hide ? 'Show' : 'Hide'}</button>${changed ? '<button data-act="mo:reset">Put back</button>' : ''}`}</div></div>`;
  return h;
}
function pictureFields(c, o, layer, kind) { const list = [...K.media.values()].filter(m => m.kind === 'image'); return row(layer ? 'Picture' : 'Replace with', `<select data-mo="image">${options([...(layer ? [] : [['', kind === 'image' || kind === 'svg' ? 'The scene’s own' : 'Nothing']]), ...list.map(m => [m.id, m.name])], o.image)}</select>`) + '<div class="vbtns"><button data-act="mo:upload">Upload a picture or logo</button></div>'; }
function colourFields(c) { const { colors } = scan(c); if (!colors.length) return ''; const e = c.edit?.colors || {}; return `<div class="vsec"><b>Colours</b><div class="mo-colours">${colors.map(({ color, uses }) => `<label title="${color} · ${uses} place${uses > 1 ? 's' : ''}"><input type="color" data-colour="${color}" value="${e[color] || color}" aria-label="Colour ${color}"></label>`).join('')}</div>${Object.keys(e).length ? '<div class="vbtns"><button data-act="mo:colours">Put the colours back</button></div>' : ''}</div>`; }
/** Lists that belong together (months, and a number for each) are shown as one table. */
function groups(c) { const out = []; for (const t of scan(c).tables) { const one = t.kind === 'numbers' || t.kind === 'words', file = t.key.split(':').slice(0, -2).join(':'), last = out.at(-1); if (one && last?.one && last.file === file && last.n === t.value.length) last.list.push(t); else out.push({ one, file, n: t.value.length, list: [t] }); } return out; }
const tableNow = (c, t) => c.edit?.tables?.[t.key] || t.value, human = s => esc(String(s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, x => x.toUpperCase()));
const cells = (t, v) => t.kind === 'records' ? t.columns.map(k => v[k]) : t.kind === 'rows' ? v : [v], show = v => v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v);
function tableFields(c) {
  const g = groups(c); if (!g.length) return ''; const e = c.edit?.tables || {};
  return `<div class="vsec"><b>Numbers and lists</b>${g.map((q, i) => { const rows = Math.max(...q.list.map(t => tableNow(c, t).length)), changed = q.list.some(t => e[t.key]), name = q.list.map(t => t.name).filter(Boolean).map(human).join(', ') || `List ${i + 1}`, heads = q.list.flatMap(t => t.kind === 'records' ? t.columns.map(human) : t.kind === 'rows' ? t.columns : [human(t.name || 'Value')]);
    return `<details class="mo-table" data-table="${i}"${g.length < 3 || changed || openTables.has(c.id + i) ? ' open' : ''}><summary>${name}</summary><div class="mo-scroll"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}<th></th></tr></thead><tbody>${Array.from({ length: Math.min(rows, 60) }, (_, n) => `<tr>${q.list.map((t, a) => { const v = tableNow(c, t)[n]; return (v === undefined ? cells(t, t.kind === 'records' ? {} : t.kind === 'rows' ? t.columns.map(() => '') : '') : cells(t, v)).map((x, b) => `<td><input data-cell="${i},${a},${n},${b}" value="${esc(show(x))}" aria-label="Row ${n + 1}"></td>`).join(''); }).join('')}<td><button data-act="mo:row-:${i}:${n}" title="Remove this row" aria-label="Remove row ${n + 1}">×</button></td></tr>`).join('')}</tbody></table></div><div class="vbtns"><button data-act="mo:row+:${i}">Add a row</button>${changed ? `<button data-act="mo:table:${i}">Put back</button>` : ''}</div></details>`; }).join('')}<div class="vnote">You can paste cells straight from Excel or Google Sheets.</div></div>`;
}
const openTables = new Set();
function wordFields(c) { const list = scan(c).words; if (!list.length) return ''; const e = c.edit?.words || [], now = w => e.find(q => q.from === w)?.to ?? w; return `<div class="vsec"><details${e.length ? ' open' : ''}><summary>Words in the code (${list.length})</summary>${list.map(w => `<input data-word="${esc(w)}" value="${esc(now(w))}" aria-label="${esc(w)}">`).join('')}</details></div>`; }

/** A value typed into a table keeps the kind it had. */
const typed = (old, s) => { const t = s.trim(); if (Array.isArray(old)) { const like = old.find(x => x != null); return t.split(/[,;]\s*/).filter(Boolean).map(x => typed(like ?? 0, x)); } if (typeof old === 'number') { const v = parseFloat(t.replace(/[^\d.eE+-]/g, '')); return Number.isFinite(v) ? v : old; } if (typeof old === 'boolean') return /^(true|yes|1)$/i.test(t); if (old === null) return t === '' ? null : Number.isFinite(+t) ? +t : t; return s; };
function setCells(c, i, rowAt, colAt, grid) {
  const q = groups(c)[i], next = q.list.map(t => copy(tableNow(c, t))), cols = q.list.flatMap((t, a) => (t.kind === 'records' ? t.columns : t.kind === 'rows' ? t.columns.map((_, b) => b) : [null]).map(k => [t, a, k]));
  grid.forEach((line, y) => line.forEach((s, x) => { const n = rowAt + y, [t, a, k] = cols[colAt + x] || []; if (!t) return; const v = next[a]; while (v.length <= n) v.push(copy(v.at(-1))); if (k === null) v[n] = typed(v[n] ?? v[0], s); else { const sample = v[n][k] ?? t.value.find(r => r[k] != null)?.[k]; v[n][k] = typed(sample ?? null, s); } }));
  const long = Math.max(...next.map(v => v.length)); for (const v of next) while (v.length < long && q.one) v.push(copy(v.at(-1))); saveTables(c, q, next);
}
function saveTables(c, q, next) { K.mutate(() => { const e = copy(c.edit || {}); e.tables ||= {}; q.list.forEach((t, a) => { if (JSON.stringify(next[a]) === JSON.stringify(t.value)) delete e.tables[t.key]; else e.tables[t.key] = next[a]; }); put(c, e); }); }

/** A number or colour field of the inspector (data-k="mo.…"). */
let fieldLater = 0;
function field(c, k, v) { if (redraws(ref)) { const r = ref; clearTimeout(fieldLater); fieldLater = setTimeout(() => { if (value(c, r, k) !== v) K.mutate(() => set(c, r, k, v), true); refresh(300); }, 300); return; } if (ref) { for (const r of k === 'opacity' || k === 'scale' || k === 'color' ? all() : [ref]) set(c, r, k, v); refresh(60); clearTimeout(field.t); field.t = setTimeout(panel, 120); } }
const ins = $('inspector'); let colourLater = 0;
ins.addEventListener('input', e => { const el = e.target, c = comp(); if (!c || !el.dataset.colour) return; clearTimeout(colourLater); colourLater = setTimeout(() => colour(c, el.dataset.colour, el.value), 250); });
function colour(c, from, to) { if ((c.edit?.colors?.[from] || from) === to) return; K.mutate(() => { const e = copy(c.edit || {}); (e.colors ||= {})[from] = to; if (from === to) delete e.colors[from]; put(c, e); }, true); refresh(400); }
ins.addEventListener('change', async e => {
  const el = e.target, c = comp(), k = el.dataset.mo; if (!c) return;
  if (el.dataset.colour) { clearTimeout(colourLater); colour(c, el.dataset.colour, el.value); K.renderInspector(); return; }
  if (el.dataset.cell) { const [i, , n] = el.dataset.cell.split(',').map(Number), col = [...el.closest('tr').querySelectorAll('input')].indexOf(el); setCells(c, i, n, col, [[el.value]]); return; }
  if (el.dataset.word) { const from = el.dataset.word; K.mutate(() => { const q = copy(c.edit || {}); q.words = (q.words || []).filter(w => w.from !== from); if (el.value.trim() && el.value !== from) q.words.push({ from, to: el.value }); put(c, q); }); return; }
  if (el.dataset.k?.startsWith('mo.')) { K.renderInspector(); panel(); return; } if (!k) return;
  if (k === 'ref') { info = near.find(n => n.ref === el.value) || null; ref = el.value; refresh(); done(); return; }
  if (k === 'text') { try { await words(c, ref, el.value); } catch (x) { toast(x.message); } return; }
  if (k === 'image') { setPicture(c, ref, el.value); info = null; refresh(300); return; }
  K.mutate(() => write(c, ref, o => {
    if (k === 'plate') { if (el.checked) o.fill = '#111111'; else { delete o.fill; delete o.keys?.fill; } } else if (k === 'blend') { if (el.checked) o.fill2 = '#5b8cff'; else { delete o.fill2; delete o.keys?.fill2; } }
    else if (/^(in|out|loop)$/.test(k)) { if (el.value) o[k] = { ...(o[k] || {}), id: el.value }; else delete o[k]; }
    else if (/^(in|out|loop)\./.test(k)) { const [a, b] = k.split('.'); if (!o[a]) return; if (el.value === '') delete o[a][b]; else o[a][b] = b === 'ease' ? el.value : +el.value; }
    else if (k === 'start' || k === 'end') { if (el.value === '') delete o[k]; else o[k] = +el.value; } else if (el.value === '') delete o[k]; else o[k] = el.value;
  })); refresh(60);
});
ins.addEventListener('paste', e => { const el = e.target, c = comp(), s = e.clipboardData?.getData('text/plain') || ''; if (!c || !el.dataset.cell || !/[\t\n]/.test(s.trim())) return; e.preventDefault(); const [i, , n] = el.dataset.cell.split(',').map(Number); setCells(c, i, n, [...el.closest('tr').querySelectorAll('input')].indexOf(el), s.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t'))); });
ins.addEventListener('toggle', e => { const i = e.target.dataset?.table, c = comp(); if (i !== undefined && c) openTables[e.target.open ? 'add' : 'delete'](c.id + i); }, true);

const choosePicture = document.createElement('input'); choosePicture.type = 'file'; choosePicture.accept = 'image/png,image/jpeg,image/webp'; choosePicture.hidden = true; document.body.append(choosePicture); let forWhat = null;
choosePicture.onchange = async () => { const f = choosePicture.files[0], w = forWhat; choosePicture.value = ''; if (!f || !w) return; try { K.status('Uploading…'); const m = await K.upload(f); K.media.set(m.id, m); K.renderLibrary(); if (w.add) { const [W, H] = size(w.c), big = Math.min(W * .5 / m.width, H * .5 / m.height); addLayer(w.c, { type: 'image', image: m.id, x: W / 2, y: H / 2, w: Math.round(m.width * big), h: Math.round(m.height * big), start: 0 }); } else { setPicture(w.c, w.ref, m.id); info = null; refresh(300); } } catch (e) { toast(e.message); } finally { K.status(''); } };
function add(c, t) {
  const [W, H] = size(c), u = Math.min(W, H) / 1080, now = r2(at(c)), base = { x: W / 2, y: H / 2, start: now < .05 ? 0 : now };
  if (t === 'pen') return startPen(); if (t === 'image') { forWhat = { c, add: true }; choosePicture.click(); return; }
  addLayer(c, t === 'text' ? { ...base, type: 'text', text: 'Your words', size: Math.round(110 * u), color: '#ffffff', shadow: Math.round(14 * u), in: { id: 'up', d: .6 } } : t === 'group' ? { ...base, type: 'group', name: 'Group', start: 0 } : { ...base, type: t, w: Math.round((t === 'line' ? 600 : 320) * u), h: t === 'line' ? 0 : Math.round(320 * u), ...(t === 'line' ? { strokeColor: '#ff914d', stroke: Math.round(12 * u), in: { id: 'draw', d: .7 } } : { fill: '#ff914d', in: { id: 'pop', d: .6 } }) });
}
/** Buttons of the inspector and the panel (data-act="mo:…"). */
function act(a, c) {
  if (!a.startsWith('mo:')) return false; const [, what, x, y] = a.split(':'); if (!c) return true;
  if (what === 'key') { K.mutate(() => toggleKey(c, ref, x)); refresh(60); panel(); } else if (what === 'add') add(c, x); else if (what === 'upload') { forWhat = { c, ref }; choosePicture.click(); }
  else if (what === 'hide') { const on = !own(c, ref)?.hide; K.mutate(() => { for (const r of all()) write(c, r, o => { if (on) o.hide = true; else delete o.hide; }); }); refresh(60); }
  else if (what === 'reset') { K.mutate(() => { const e = copy(c.edit || {}); for (const r of all().flatMap(r => kin(c, r))) { delete e.parts?.[r]; delete e.texts?.[r]; } put(c, e); }); info = null; refresh(300); }
  else if (what === 'delete') { const gone = new Set(all()); K.mutate(() => dropLayers(c, gone)); choose(c, null); }
  else if (what === 'copy') { const made = all().map(r => layerOf(c, r)).filter(Boolean).map(l => ({ ...copy(l), id: 'l' + uid().slice(1), x: (l.x || 0) + 40, y: (l.y || 0) + 40 })); K.mutate(() => put(c, { ...copy(c.edit), layers: [...c.edit.layers, ...made] })); if (made.length) choose(c, '#' + made.at(-1).id); }
  else if (what === 'up' || what === 'down') { K.mutate(() => { const e = copy(c.edit), i = e.layers.findIndex(l => '#' + l.id === ref), j = i + (what === 'up' ? 1 : -1); if (e.layers[j]) [e.layers[i], e.layers[j]] = [e.layers[j], e.layers[i]]; put(c, e); }); panel(); }
  else if (what === 'colours') K.mutate(() => { const e = copy(c.edit); delete e.colors; put(c, e); });
  else if (what === 'table') K.mutate(() => { const e = copy(c.edit); for (const t of groups(c)[+x].list) delete e.tables[t.key]; put(c, e); });
  else if (what === 'row+' || what === 'row-') { const q = groups(c)[+x], next = q.list.map(t => copy(tableNow(c, t))); if (what === 'row-' && next[0].length < 3) { toast('A list needs at least two rows.'); return true; } for (const v of next) what === 'row+' ? v.push(copy(v.at(-1))) : v.splice(+y, 1); saveTables(c, q, next); }
  return true;
}

// ------------------------------------------------------------------ the Motion panel
const body = document.querySelector('.vtlbody'), pane = document.createElement('div'); pane.id = 'motionPanel'; pane.hidden = true; body.after(pane);
const tab = document.createElement('button'); tab.id = 'motionBtn'; tab.title = 'Layers, keyframes and the speed graph of a scene'; tab.setAttribute('aria-pressed', 'false'); tab.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18C10 18 9 6 20 6M4 18l2.5-2.5M4 18l2.5 2.5M20 6l-2.5-2.5M20 6l-2.5 2.5"/></svg>Motion'; $('gapBtn').after(tab);
pane.innerHTML = '<div class="mo-left"><div class="mo-head"></div><div class="mo-names"></div></div><div class="mo-right" tabindex="0" aria-label="Keyframes"><div class="mo-ruler"></div><div class="mo-rows"></div><div class="mo-now"></div></div><div class="mo-graph"></div>';
const names = pane.querySelector('.mo-names'), right = pane.querySelector('.mo-right'), ruler = pane.querySelector('.mo-ruler'), rows = pane.querySelector('.mo-rows'), now = pane.querySelector('.mo-now'), graph = pane.querySelector('.mo-graph'), head = pane.querySelector('.mo-head');
function toggle(on = pane.hidden) { pane.hidden = !on; body.hidden = on; tab.setAttribute('aria-pressed', String(on)); if (on) { const c = comp(); if (!c) toast('Choose a scene on the timeline, or start an empty one.'); if (showAll && c) listAll(c); panel(); } }
tab.onclick = () => toggle();
const LABEL = { x: 'X', y: 'Y', scale: 'Scale', sx: 'Stretch X', sy: 'Stretch Y', rot: 'Turn', rx: 'Tilt', ry: 'Swing', opacity: 'Visible', blur: 'Blur', color: 'Colour', fill: 'Colour', fill2: 'Second colour', strokeColor: 'Line colour', stroke: 'Line', trimA: 'Drawn from', trimB: 'Drawn to', size: 'Size', spacing: 'Letter space', radius: 'Corners', w: 'Width', h: 'Height', weight: 'Weight', line: 'Line height', shadow: 'Shadow', points: 'Points', inner: 'Depth', angle: 'Direction', cropL: 'Cut left', cropR: 'Cut right', cropT: 'Cut top', cropB: 'Cut bottom', ax: 'Turns round X', ay: 'Turns round Y' };
const wide = () => Math.max(200, right.clientWidth - 24) * zoom, px = (c, t) => 12 + t / lasts(c) * wide();
function rowsOf(c) {
  const out = (c.edit?.layers || []).slice().reverse().map(l => ({ ref: '#' + l.id, name: l.name || l.text || M.TYPES[l.type], o: l, layer: true }));
  const seen = new Set(Object.keys(c.edit?.parts || {})); for (const r of seen) out.push({ ref: r, name: c.edit.parts[r].name || c.edit.parts[r].text || called.get(c.id + r) || 'In the scene', o: c.edit.parts[r] });
  if (ref && ref[0] !== '#' && !seen.has(ref)) out.push({ ref, name: info?.label || 'In the scene', o: {} }); if (showAll) for (const q of everything) if (!q.layer && !seen.has(q.ref) && q.ref !== ref) out.push({ ref: q.ref, name: q.label, o: {}, faint: true, seen: q.seen }); return out;
}
function panel() {
  if (pane.hidden) return; const c = comp();
  if (!c) { head.innerHTML = '<button data-mo-act="new">New motion scene</button>'; names.innerHTML = '<div class="vnote">Choose a scene on the timeline to see what is in it, or start an empty one.</div>'; ruler.innerHTML = rows.innerHTML = graph.innerHTML = ''; now.hidden = true; return; }
  const L = lasts(c), W = wide() + 24, list = rowsOf(c); head.innerHTML = `<button data-mo-act="new" title="Start an empty motion scene">New scene</button><button data-mo-act="all" aria-pressed="${showAll}">${showAll ? 'Only changed' : 'Show all parts'}</button>`;
  const step = [.1, .25, .5, 1, 2, 5, 10, 30].find(s => s / L * wide() > 52) || 60; ruler.style.width = rows.style.width = W + 'px'; ruler.innerHTML = Array.from({ length: Math.floor(L / step + 1e-6) + 1 }, (_, i) => `<span style="left:${px(c, i * step)}px">${r2(i * step)}s</span>`).join('');
  const line = (q, inner, cls = '') => `<div class="mo-row${cls}${all().includes(q.ref) ? ' on' : ''}${q.faint ? ' faint' : ''}" data-ref="${esc(q.ref)}">${inner}</div>`, dia = (q, k, t) => `<i class="mo-key${key && key.ref === q.ref && same(key.t, t) && (!key.k || key.k === k || !k) ? ' on' : ''}" data-ref="${esc(q.ref)}" data-key="${k || ''}" data-t="${t}" style="left:${px(c, t)}px" title="${k ? LABEL[k] + ' · ' : ''}${r2(t)} s"></i>`;
  let a = '', b = ''; for (const q of list) {
    const keys = Object.entries(q.o.keys || {}), open = q.ref === ref && keys.length, s = q.layer ? q.o.start : 0, e = Math.min(L, q.layer ? q.o.end : L), hint = [q.o.in && (q.o.in.at ?? s), q.o.out && ((q.o.out.at ?? e) - (q.o.out.d ?? .6))];
    a += line(q, `<button class="mo-eye" data-eye="${esc(q.ref)}" aria-label="${q.o.hide ? 'Show' : 'Hide'} ${esc(q.name)}" aria-pressed="${!!q.o.hide}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button><span>${esc(q.name.slice(0, 50))}</span>`);
    b += line(q, `<div class="mo-bar${q.layer ? '' : ' part'}" data-ref="${esc(q.ref)}" style="left:${px(c, s)}px;width:${Math.max(6, px(c, e) - px(c, s))}px">${q.layer ? '<u data-side="start"></u><u data-side="end"></u>' : ''}</div>${hint[0] !== undefined && q.o.in ? `<em style="left:${px(c, hint[0])}px;width:${(q.o.in.d ?? .6) / L * wide()}px" title="Comes in"></em>` : ''}${q.o.out ? `<em style="left:${px(c, hint[1])}px;width:${(q.o.out.d ?? .6) / L * wide()}px" title="Goes out"></em>` : ''}${open ? '' : [...new Set(keys.flatMap(([, l]) => l.map(x => x.t)))].map(t => dia(q, '', t)).join('')}`);
    if (open) for (const [k, l] of keys) { a += line(q, `<span>${LABEL[k] || k}</span>`, ' sub'); b += line(q, l.map(x => dia(q, k, x.t)).join(''), ' sub'); }
  }
  names.innerHTML = a || '<div class="vnote">Click something in the picture, or add a layer on the right.</div>'; rows.innerHTML = b; now.hidden = false; now.style.left = px(c, at(c)) + 'px'; drawGraph(c);
}
/** The speed between the chosen keyframe and the next one. */
function chosenKeys(c) { if (!key) return []; const o = own(c, key.ref); return Object.entries(o?.keys || {}).filter(([k]) => !key.k || key.k === k).flatMap(([k, l]) => l.map((q, i) => ({ k, q, next: l[i + 1] })).filter(x => same(x.q.t, key.t))); }
function drawGraph(c) {
  const ks = chosenKeys(c); if (!ks.length) { graph.innerHTML = `<div class="vnote">${all().length > 1 ? 'Let the chosen things start one after another.' : 'Click a diamond to shape its speed. Drag diamonds to another time, Delete removes them.'}</div>${all().length > 1 ? '<div class="vbtns"><input id="moStep" type="number" value="0.1" step=".05" min="0" max="5" aria-label="Seconds between"><button data-mo-act="stagger">Start in turn</button></div>' : ''}`; return; }
  const { q, next } = ks.find(x => x.next) || ks[0], e = q.e, S = 130, y = v => S - 20 - v * 90, x = v => 20 + v * 90, curve = M.isCurve(e) ? e : M.CURVES[e], pts = Array.from({ length: 41 }, (_, i) => `${x(i / 40)},${y(M.ease(e, i / 40))}`).join(' ');
  graph.innerHTML = `<svg viewBox="0 0 ${S} ${S}" aria-label="Speed graph"${next ? '' : ' hidden'}><path class="grid" d="M20 20h90v90H20zM65 20v90M20 65h90"/><polyline points="${pts}"/>${curve ? `<path class="arm" d="M${x(0)} ${y(0)}L${x(curve[0])} ${y(curve[1])}M${x(1)} ${y(1)}L${x(curve[2])} ${y(curve[3])}"/><circle data-p="0" cx="${x(curve[0])}" cy="${y(curve[1])}" r="5"/><circle data-p="1" cx="${x(curve[2])}" cy="${y(curve[3])}" r="5"/>` : ''}</svg><div class="mo-ease">${next ? `<select data-mo-ease aria-label="Speed">${options([...(M.isCurve(e) ? [['own', 'My own curve']] : []), ...M.EASE_NAMES], M.isCurve(e) ? 'own' : e)}</select>` : '<span class="vnote">The last keyframe: nothing follows it.</span>'}<input type="number" data-mo-time value="${r2(q.t)}" step=".05" min="0" aria-label="Time of the keyframe"><button data-mo-act="delkey">Delete</button></div>`;
}
function eachKey(c, fn) { const k0 = key; write(c, k0.ref, o => { for (const [k, l] of Object.entries(o.keys || {})) if (!k0.k || k0.k === k) { for (const q of [...l]) if (same(q.t, k0.t)) fn(q, l, k, o); l.sort((a, b) => a.t - b.t); if (!l.length) delete o.keys[k]; } }); }
function removeKey(c) { K.mutate(() => eachKey(c, (q, l, k, o) => { l.splice(l.indexOf(q), 1); if (!l.length && q.v !== M.START[k]) o[k] = q.v; })); key = null; panel(); refresh(60); }

/** A drag in the panel: one step of Undo however long it is. */
function dragging(e, c, mv, end) { const snap = JSON.stringify(c.edit || null), x0 = e.clientX, el = right; el.setPointerCapture(e.pointerId); const m = q => { mv((q.clientX - x0) / wide() * lasts(c), q); }, u = () => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerup', u); settle({ c, snap }); end?.(); panel(); }; el.addEventListener('pointermove', m); el.addEventListener('pointerup', u); }
const snapTo = (c, t, skip) => { const pts = [0, at(c), lasts(c), ...rowsOf(c).flatMap(q => Object.values(q.o.keys || {}).flat().map(k => k.t))].filter(x => !same(x, skip)), best = pts.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a, 1e9); return Math.abs(best - t) / lasts(c) * wide() < 7 ? best : Math.round(t * 100) / 100; };
right.addEventListener('pointerdown', e => {
  const c = comp(); if (!c) return; const k = e.target.closest('.mo-key'), side = e.target.dataset.side, bar = e.target.closest('.mo-bar'), line = e.target.closest('.mo-row');
  if (k) {
    const r = k.dataset.ref; if (ref !== r) { ref = r; info = null; more.clear(); refresh(); K.renderInspector(); } key = { ref: r, k: k.dataset.key || null, t: +k.dataset.t }; panel(); const t0 = key.t, base = copy(c.edit); let moved = false;
    dragging(e, c, d => { if (!moved && Math.abs(d) / lasts(c) * wide() < 3) return; moved = true; const t = clamp(snapTo(c, t0 + d, t0), 0, lasts(c)); put(c, base); key.t = t0; eachKey(c, q => { q.t = t; }); key.t = +t.toFixed(3); K.draw(); panel(); }, () => { if (!moved) K.setTime(filmTime(c, t0)); refresh(60); }); return;
  }
  if (bar && bar.dataset.ref[0] === '#') {
    const r = bar.dataset.ref; if (!all().includes(r) || e.shiftKey || e.ctrlKey) choose(c, r, e.shiftKey || e.ctrlKey); const base = copy(c.edit), refs = all();
    dragging(e, c, d => { put(c, base); for (const x of side ? [r] : refs) if (x[0] === '#') write(c, x, o => { const l = base.layers.find(q => '#' + q.id === x), len = l.end - l.start; if (side === 'start') o.start = clamp(snapTo(c, l.start + d), 0, l.end - .05); else if (side === 'end') o.end = Math.max(l.start + .05, snapTo(c, Math.min(l.end, lasts(c)) + d)); else { const by = Math.max(-l.start, snapTo(c, l.start + d) - l.start); if (Math.abs(by) < .005) return; o.start = l.start + by; if (l.end <= 900) o.end = o.start + len; for (const list of Object.values(o.keys || {})) for (const q of list) q.t = Math.max(0, q.t + by); for (const m of ['in', 'out']) if (o[m]?.at !== undefined) o[m].at = Math.max(0, o[m].at + by); } }); K.draw(); panel(); }, () => K.renderInspector()); return;
  }
  if (bar || line?.dataset.ref && !e.target.closest('.mo-ruler')) { const r = (bar || line).dataset.ref; if (r !== ref) choose(c, r, e.shiftKey || e.ctrlKey); }
  if (K.playing) return; const go = q => K.setTime(clamp(filmTime(c, (q.clientX - rows.getBoundingClientRect().left - 12) / wide() * lasts(c)), c.start, c.start + c.duration - .001)); go(e); const mv = q => go(q), up = () => { right.removeEventListener('pointermove', mv); right.removeEventListener('pointerup', up); }; right.setPointerCapture(e.pointerId); right.addEventListener('pointermove', mv); right.addEventListener('pointerup', up);
});
right.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.2 : .83), 1, 30); panel(); }, { passive: false }); right.addEventListener('scroll', () => { names.scrollTop = right.scrollTop; }, { passive: true }); names.addEventListener('scroll', () => { right.scrollTop = names.scrollTop; }, { passive: true });
names.addEventListener('click', e => { const c = comp(), eye = e.target.closest('[data-eye]'), r = e.target.closest('.mo-row')?.dataset.ref; if (!c || !r) return; if (eye) { K.mutate(() => write(c, r, o => { if (o.hide) delete o.hide; else o.hide = true; })); refresh(60); panel(); return; } choose(c, r, e.shiftKey || e.ctrlKey); });
names.addEventListener('dblclick', e => { const c = comp(), r = e.target.closest('.mo-row')?.dataset.ref, l = c && r && layerOf(c, r), s = e.target.closest('.mo-row')?.querySelector('span'); if (!l || !s) return; const i = document.createElement('input'); i.value = l.name || ''; i.placeholder = s.textContent; s.replaceWith(i); i.focus(); i.onblur = () => { K.mutate(() => set(c, r, 'name', i.value.trim())); panel(); }; i.onkeydown = q => { q.stopPropagation(); if (q.key === 'Enter') i.blur(); }; });
pane.addEventListener('click', e => {
  const a = e.target.closest('[data-mo-act]')?.dataset.moAct, c = comp(); if (!a) return; if (a === 'new') return newScene(); if (!c) return;
  if (a === 'all') { showAll = !showAll; if (showAll) listAll(c); panel(); } else if (a === 'delkey') removeKey(c);
  else if (a === 'stagger') { const gap = +$('moStep').value || 0, list = all(), t = at(c); K.mutate(() => list.forEach((r, i) => write(c, r, o => { const from = (o.start ?? 0), by = i * gap; if (o.in) o.in.at = +((own(c, list[0])?.in?.at ?? own(c, list[0])?.start ?? 0) + by).toFixed(3); else if (o.keys) for (const l of Object.values(o.keys)) for (const q of l) q.t += by; else o.in = { id: 'up', at: +((r[0] === '#' ? from : t) + by).toFixed(3) }; }))); panel(); refresh(60); }
});
pane.addEventListener('change', e => { const c = comp(); if (!c || !key) return; if (e.target.matches('[data-mo-ease]') && e.target.value !== 'own') { K.mutate(() => eachKey(c, q => { q.e = e.target.value; })); panel(); } else if (e.target.matches('[data-mo-time]')) { const t = clamp(+e.target.value || 0, 0, lasts(c)); K.mutate(() => eachKey(c, q => { q.t = t; })); key.t = t; panel(); refresh(60); } });
graph.addEventListener('pointerdown', e => {
  const p = e.target.dataset.p, c = comp(); if (p === undefined || !c) return; e.preventDefault(); const snap = JSON.stringify(c.edit), start = chosenKeys(c).find(x => x.next)?.q.e, cur = [...(M.isCurve(start) ? start : M.CURVES[start] || M.CURVES.smooth)];
  const mv = q => { const s = graph.querySelector('svg').getBoundingClientRect(), i = +p * 2; cur[i] = r2(clamp(((q.clientX - s.left) / s.width * 130 - 20) / 90, 0, 1)); cur[i + 1] = r2(clamp((110 - (q.clientY - s.top) / s.height * 130) / 90, -1, 2)); eachKey(c, k => { k.e = [...cur]; }); drawGraph(c); K.draw(); }, up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); settle({ c, snap }); panel(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
});

/** An empty scene for motion design: a background you can recolour when the video track is free here, else see-through above the film. */
function newScene() {
  const free = !K.onTrack('v1').some(k => K.time >= k.start - .01 && K.time < k.start + k.duration - .05), id = uid(), start = free ? K.onTrack('v1').reduce((x, k) => Math.max(x, K.end(k)), 0) : K.time;
  const c = { id, kind: 'composition', name: 'Motion scene', capture: 'dom', deps: [], source: 'DOOM.composition({ setup() {}, seek() {} });\n', html: free ? '<div id="background" style="position:absolute;inset:0;background:#15111a"></div>' : '', width: K.W(), height: K.H(), start, duration: 5, x: .5, y: .5, scale: 1, fadeIn: 0, fadeOut: 0, track: 'v1' };
  if (!c.html) delete c.html; if (!free) c.track = K.freeLayer(c); K.mutate(() => { K.project.clips.push(c); }); K.select(id); K.setTime(start); toggle(true); K.renderInspector(); toast('An empty scene. Add text and shapes on the right.'); return id;
}
if ($('compExamples')) { const b = document.createElement('button'); b.textContent = 'Empty motion scene'; b.onclick = newScene; $('compExamples').prepend(b); }

/** Keys: true when one was used. */
function keys(e) {
  const c = comp(), k = e.key; if (pen) { if (k === 'Enter') penEnd(false); else if (k === 'Escape') { pen = null; K.canvas.style.cursor = ''; frame(); } else return false; return true; } if (!c) return false; const mod = e.ctrlKey || e.metaKey;
  if (k === 'Delete' || k === 'Backspace') { if (key) { removeKey(c); return true; } if (ref) { if (ref[0] === '#') act('mo:delete', c); else act('mo:hide', c); return true; } return false; }
  if (!ref) return false; if (k === 'Escape') { choose(c, null); return true; }
  if (mod && k.toLowerCase() === 'd' && ref[0] === '#') { act('mo:copy', c); return true; }
  if (mod && k.toLowerCase() === 'c' && key) { held = chosenKeys(c).map(({ k: n, q }) => ({ k: n, ...copy(q) })); toast('Keyframe copied. Go to another moment and press Ctrl V.'); return true; }
  if (mod && k.toLowerCase() === 'v' && held && (key || own(c, ref)?.keys)) { const t = at(c); K.mutate(() => write(c, ref, o => { for (const q of held) setKey(o, q.k, q.v, t, q.e); })); key = { ref, k: null, t: +t.toFixed(3) }; panel(); refresh(60); return true; }
  if (/^Arrow/.test(k) && e.altKey) { const d = e.shiftKey ? 10 : 1, [x, y] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[k]; K.mutate(() => { for (const r of all()) { if (x) set(c, r, 'x', (+value(c, r, 'x') || 0) + x); if (y) set(c, r, 'y', (+value(c, r, 'y') || 0) + y); } }); refresh(40); return true; }
  if (k === 'Enter' && info?.kind === 'text' && !mod) { startTyping(c); return true; } return false;
}
/** After the preview was drawn. */
let shownAt = null; function drawn() { const c = comp(); if (clipId && c?.id !== clipId) { clipId = c?.id ?? null; ref = info = null; key = null; more.clear(); near = []; everything = []; panel(); } frame(); if (!c) return; if (!pane.hidden) now.style.left = px(c, at(c)) + 'px'; if (shownAt !== K.time) { shownAt = K.time; if (ref && !K.playing) refresh(60); } }
$('tracks').addEventListener('pointerdown', () => { const c = comp(); if (c && ref) choose(c, null); }, true); // on the timeline the clip itself is meant
new ResizeObserver(() => { frame(); panel(); }).observe($('stageWrap'));

// ------------------------------------------------------------------ for agents: the same changes as steps
const find = (list, q) => { if (!q) throw Error('Say which thing: "ref", or "find" with words it shows or its name.'); if (/^[~#^@]/.test(q)) return list.find(x => x.ref === q); const s = flat(q).toLowerCase(), t = x => flat(x.text || x.label).toLowerCase(); list = [...list].sort((a, b) => (b.w > 0 && b.seen > .02) - (a.w > 0 && a.seen > .02)); return list.find(x => t(x) === s) || list.find(x => t(x).includes(s)) || list.find(x => flat(x.label).toLowerCase().includes(s)); };
/** What a scene holds: its things at a moment, its colours, tables and words. */
async function things(c, t) { K.setTime(c.start + (t ?? c.duration / 2)); const s = scan(c); return { things: (await look(c, {})).filter(q => q.seen > .02 || q.layer).map(({ ref: r, kind, on, label, text, x, y, w, h, seen, style }) => ({ ref: r, kind, ...(on ? { on } : {}), label, ...(text ? { text } : {}), x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), visible: r2(seen), ...(style ? { style } : {}) })), colors: s.colors, tables: s.tables.map(q => ({ key: q.key, name: q.name, kind: q.kind, columns: q.columns, value: tableNow(c, q) })), words: s.words, edit: c.edit || null }; }
async function run(c, steps) {
  const plain = fn => fn(), notes = [];
  for (const [i, s] of steps.entries()) {
    try {
      if (s.at !== undefined) K.setTime(c.start + clamp(+s.at || 0, 0, c.duration - .01)); const need = async () => { const list = await look(c, {}), q = find(list, s.ref || s.find); if (q) remember(c, q); if (!q) throw Error(`there is nothing called "${s.ref || s.find}" in the picture at this moment. There are: ${list.filter(x => x.seen > .02).slice(0, 20).map(x => x.label).join(' | ')}.`); return q; };
      if (s.op === 'text') { const q = await need(); if (q.layer) set(c, q.ref, 'text', String(s.to)); else await setText(c, q.ref, String(s.to), plain); notes.push(`"${q.label}" now says "${s.to}".`); }
      else if (s.op === 'color') { const from = String(s.from).toLowerCase(); if (!scan(c).colors.some(q => q.color === from)) throw Error(`the scene does not use ${s.from}. It uses ${scan(c).colors.map(q => q.color).join(', ')}.`); if (!M.isHex(s.to)) throw Error('"to" must be a colour such as #ff914d.'); const e = copy(c.edit || {}); (e.colors ||= {})[from] = s.to; put(c, e); notes.push(`${from} is now ${s.to}.`); }
      else if (s.op === 'table') { const list = scan(c).tables, q = list.find(x => x.key === s.key) || list.find(x => x.name === s.key); if (!q) throw Error(`there is no table "${s.key}". There are: ${list.map(x => x.key).join(', ') || 'none'}.`); if (!Array.isArray(s.value) || s.value.length < 2) throw Error('"value" is the whole new list, in the same form as the old one.'); const e = copy(c.edit || {}); (e.tables ||= {})[q.key] = s.value; put(c, e); notes.push(`${q.name || q.key} has ${s.value.length} entries.`); }
      else if (s.op === 'word') { const e = copy(c.edit || {}); e.words = [...(e.words || []).filter(w => w.from !== s.from), { from: String(s.from), to: String(s.to) }]; put(c, e); notes.push(`"${s.from}" in the code is now "${s.to}".`); }
      else if (s.op === 'picture') { const q = await need(); if (!K.media.has(s.media)) throw Error(`there is no picture with the id "${s.media}".`); write(c, q.ref, o => { o.image = s.media; }); notes.push(`"${q.label}" shows the new picture.`); }
      else if (s.op === 'set') { const q = await need(), wrong = [], vals = { ...s.values }; write(c, q.ref, o => { Object.assign(o, vals, vals.keys ? { keys: { ...o.keys, ...vals.keys } } : {}); M.clean({ parts: { '~0': vals } }, m => wrong.push(m)); }); if (wrong.length) throw Error(wrong.join(' ')); notes.push(`"${q.label}" changed.`); }
      else if (s.op === 'layer') { const wrong = [], e = copy(c.edit || {}), l = { ...s.layer, id: s.layer?.id || 'l' + uid().slice(1) }; M.clean({ layers: [l] }, m => wrong.push(m)); if (wrong.length) throw Error(wrong.join(' ')); e.layers = [...(e.layers || []).filter(x => x.id !== l.id), l]; put(c, e); notes.push(`Layer #${l.id} is on the scene.`); }
      else if (s.op === 'remove') { const q = await need(); if (q.layer) dropLayers(c, new Set([q.ref])); else { const e = copy(c.edit || {}); for (const r of kin(c, q.ref)) { delete e.parts?.[r]; delete e.texts?.[r]; } put(c, e); } notes.push(q.layer ? 'The layer is gone.' : `"${q.label}" is as the scene made it.`); }
      else throw Error('"op" is text, color, table, word, picture, set, layer or remove.');
      await window.DoomCompositions.frame(c, at(c), opts(c)); // a mistake shows here, with its step
    } catch (e) { throw Error(`Step ${i + 1} (${s.op}): ${e.message}`); }
  }
  return notes;
}
window.StudioMotion = { inspector, act, field, down, keys, drawn, newScene, toggle, things, run, choose, setText, panel, get ref() { return ref; }, get info() { return info; }, get busy() { return !!(hold || typing || pen); } };
K.renderInspector();
})();
