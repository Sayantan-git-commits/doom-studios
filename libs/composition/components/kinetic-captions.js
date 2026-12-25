/* Doom Studios component: Kinetic captions.
 * Captions from word timestamps: words are grouped into short phrases (2 to 5 words, broken at punctuation and pauses),
 * each word rises in as it is spoken, the spoken word is lit in the accent colour, and the phrase leaves before the next.
 * Import it in a composition as 'doom/components/kinetic-captions.js'. Pure functions of time.
 *
 *   const groups = phrases(words);                 // words: [{text, s, e}] in seconds
 *   drawCaptions(k, t, groups, { y: 1500, size: 64, color: '#f5f3ed', accent: '#d0ff39' });   // k from createKinetic
 */
export const VERSION = 1;
import { ease, span } from './kinetic-type.js';

/** Words into phrases: at most `max` words, a break after . ? ! , and before a pause longer than `pause` seconds. */
export function phrases(words, o = {}) {
  const max = o.max ?? 4, min = o.min ?? 2, pause = o.pause ?? .3, out = [];
  let cur = [];
  const flush = () => { if (cur.length) out.push(cur); cur = []; };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1], hard = /[.?!।]$/.test(w.text), soft = /[,;:]$/.test(w.text);
    const gap = next ? next.s - w.e : 9;
    if (!next || hard || cur.length >= max || (cur.length >= min && (soft || gap > pause)) || (next && next.line !== w.line)) flush();
  });
  flush();
  // A lone last word ("kiya?") joins the phrase before it on the same line, unless that phrase would pass max + 1 words.
  for (let i = out.length - 1; i > 0; i--) {
    const a = out[i - 1], b = out[i];
    if (b.length === 1 && a.at(-1).line === b[0].line && a.length < max + 1 && b[0].s - a.at(-1).e < (o.joinGap ?? .6)) { a.push(...b); out.splice(i, 1); }
  }
  return out.map((ws, i, all) => ({ words: ws, s: ws[0].s, e: ws.at(-1).e, until: all[i + 1] ? Math.min(all[i + 1][0].s - .04, ws.at(-1).e + 1.1) : ws.at(-1).e + .9 }));
}

/** Draw the phrase that is on at t. o: x, y (baseline), size, weight, maxWidth, color, accent, dim (alpha of words not yet said
 *  is 0; said words that are not the current one sit at this alpha), shadow, upper (true for capitals), strip (punctuation). */
export function drawCaptions(k, t, groups, o = {}) {
  const grp = groups.find(p => t >= p.s - .08 && t < p.until); if (!grp) return null;
  const g = k.g, size0 = o.size ?? 64, weight = o.weight ?? 800, color = o.color || '#f5f3ed', accent = o.accent || '#d0ff39';
  const fmt = w => { let s = o.strip === false ? w.text : w.text.replace(/[,;:]$/, ''); return o.upper ? s.toUpperCase() : s; };
  const text = grp.words.map(fmt).join(' ');
  const size = k.fit(text, size0, o.maxWidth ?? 920, weight, -0.02);
  const L = k.layout(text, size, weight, -0.02, false);
  const x0 = (o.x ?? 540) - L.width / 2, y = o.y ?? 1500;
  const leave = ease.inCubic(span(t, grp.until - .14, .14));
  g.save(); g.font = k.font(size, weight); g.textBaseline = 'alphabetic'; g.letterSpacing = `${-0.02 * size}px`;
  if (o.shadow !== false) { g.shadowColor = 'rgba(5,5,9,.55)'; g.shadowBlur = size * .35 * k.scale; g.shadowOffsetY = size * .05 * k.scale; }
  grp.words.forEach((w, i) => {
    const lw = L.words[i]; if (!lw) return;
    const p = span(t, w.s - .06, .26), e = ease.outExpo(p); if (p <= 0) return;
    const speaking = t >= w.s - .06 && (t < (grp.words[i + 1]?.s ?? grp.until) - .06);
    g.globalAlpha = Math.min(1, p * 3) * (1 - leave) * (speaking || !o.dim ? 1 : o.dim);
    g.fillStyle = speaking ? accent : color;
    const dy = (1 - e) * size * .55 - leave * size * .3, sc = .9 + .1 * e;
    g.save(); g.translate(x0 + lw.x + lw.w / 2, y + dy); g.scale(sc, sc); g.fillText(lw.text, -lw.w / 2, 0); g.restore();
  });
  g.restore();
  return { x: x0, y, width: L.width, size };
}

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

/** Kinetic captions with a type hierarchy. Words named in o.emph ({word: colour}, matched without case or punctuation) are
 *  key words: set large, heavy and in capitals, they punch in with a small turn. The other words are smaller and rise in
 *  through a mask. The word being spoken sits on a chip (the key colour, or o.accent) in o.ink; once said, key words keep
 *  their colour and the rest stay ivory. A phrase breaks into rows inside o.maxWidth, its last baseline on o.y, and leaves
 *  word by word, up and out. o: x, y, size (of a plain word), color, accent, ink, emph, maxWidth, keyScale. */
export function drawKinetic(k, t, groups, o = {}) {
  const grp = groups.find(p => t >= p.s - .1 && t < p.until); if (!grp) return null;
  const g = k.g, base = o.size ?? 60, color = o.color || '#f5f3ed', accent = o.accent || '#d0ff39', ink = o.ink || '#0b0b10';
  const emph = Object.fromEntries(Object.entries(o.emph || {}).map(([w, c]) => [norm(w), c]));
  const maxW = o.maxWidth ?? 940, keyScale = o.keyScale ?? 1.5, gap = base * .3, rowGap = base * .16;
  const items = grp.words.map((w, i) => {
    const key = emph[norm(w.text)] || null, text0 = w.text.replace(/[,;:]$/, '');
    const size = key ? base * keyScale : base * .86, weight = key ? 900 : 650;
    return { w, i, key, size, weight, text: key ? text0.toUpperCase() : text0, tracking: key ? -.035 : -.015 };
  });
  g.save();
  for (const it of items) { g.font = k.font(it.size, it.weight); g.letterSpacing = `${it.tracking * it.size}px`; it.width = g.measureText(it.text).width; }
  g.restore();
  // Rows, greedy; then one scale for the whole phrase if a single word is still wider than the room.
  const rows = []; let row = [], rw = 0;
  for (const it of items) { const add = (row.length ? gap : 0) + it.width; if (row.length && rw + add > maxW) { rows.push({ items: row, w: rw }); row = []; rw = 0; } rw += (row.length ? gap : 0) + it.width; row.push(it); }
  if (row.length) rows.push({ items: row, w: rw });
  const fit = Math.min(1, maxW / Math.max(...rows.map(r => r.w)));
  let baseline = o.y ?? 1490;
  for (let r = rows.length - 1; r >= 0; r--) {
    const R = rows[r]; R.top = Math.max(...R.items.map(it => it.size)) * fit; R.base = baseline;
    let x = (o.x ?? 540) - R.w * fit / 2;
    for (const it of R.items) { it.x = x; it.y = baseline; it.s = it.size * fit; it.wd = it.width * fit; x += (it.width + gap) * fit; }
    baseline -= R.top * .78 + rowGap + (r > 0 ? Math.max(...rows[r - 1].items.map(it => it.size)) * fit * .2 : 0);
  }
  const nextStart = i => grp.words[i + 1]?.s ?? grp.until;
  g.save(); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  for (const it of items) {
    const { w, i, key } = it, s = it.s;
    const p = span(t, w.s - .08, key ? .4 : .26); if (p <= 0) continue;
    const leave = span(t, grp.until - .24 + i * .03, .2), out = ease.inCubic(leave);
    const speaking = t >= w.s - .06 && t < nextStart(i) - .06;
    let dy = 0, sc = 1, rot = 0, a = 1, blur = 0;
    if (key) { const b = ease.outBack(p, 2.2); sc = 1.22 - .22 * b; rot = (1 - ease.outCubic(p)) * (i % 2 ? .1 : -.1); a = Math.min(1, p * 4); blur = (1 - Math.min(1, p * 2.5)) * s * .05; }
    else { dy = (1 - ease.outExpo(p)) * s * 1.05; a = Math.min(1, p * 3); const pop = span(t, w.s - .02, .22); sc = speaking ? 1 + .07 * (1 - ease.outCubic(pop)) : 1; }
    dy -= out * s * .7; a *= 1 - out; blur += out * s * .08;
    if (a <= 0) continue;
    const cx = it.x + it.wd / 2, cy = it.y - s * .36;
    g.save(); g.globalAlpha = a; if (blur > .5) g.filter = `blur(${(blur * k.scale).toFixed(1)}px)`;
    if (!key && p < 1) { g.beginPath(); g.rect(it.x - s * .3, it.y - s * 1.05, it.wd + s * .6, s * 1.35); g.clip(); }
    g.translate(cx, cy + dy); g.rotate(rot); g.scale(sc, sc); g.translate(-cx, -cy);
    g.font = k.font(s, it.weight); g.letterSpacing = `${it.tracking * s}px`;
    if (speaking) {
      const chip = ease.outExpo(span(t, w.s - .06, .14)), px = s * .16, top = it.y - s * .8, h = s * 1.02;
      g.fillStyle = key || accent; g.beginPath(); g.roundRect(it.x - px, top, (it.wd + px * 2) * chip, h, s * .16); g.fill();
      g.fillStyle = ink;
    } else {
      g.shadowColor = 'rgba(5,5,9,.55)'; g.shadowBlur = s * .3 * k.scale; g.shadowOffsetY = s * .04 * k.scale;
      g.fillStyle = key || color; if (!key) g.globalAlpha = a * .94;
    }
    g.fillText(it.text, it.x, it.y);
    g.restore();
  }
  g.restore();
  return { rows: rows.length, y: o.y };
}
