/* Doom Studios component: Kinetic type.
 * Canvas 2D kinetic typography that is a pure function of time. Text is laid out once (kerning kept: each glyph sits where
 * the browser put it in the whole word), then every glyph or word is posed from t alone: masked rises, blur-ins, punches,
 * slot-machine rolls, tracking-ins, typewriter; exits that rise, fall, blur, scatter or shrink; plus markers, strikes and rules.
 * Import it in a composition as 'doom/components/kinetic-type.js'. No clocks, no Math.random().
 *
 *   const k = createKinetic(ctx.canvas.getContext('2d'), { scale: ctx.width / 1080, family: 'Inter' });
 *   k.begin();                                    // clears and sets design units (1080 wide)
 *   k.line(t, { text: 'PORTFOLIO', x: 540, y: 620, size: 150, at: 3.8, enter: 'rise', exit: { at: 6.2, style: 'blur' } });
 */
export const VERSION = 1;

export const ease = {
  linear: x => x,
  outCubic: x => 1 - (1 - x) ** 3,
  outQuart: x => 1 - (1 - x) ** 4,
  outExpo: x => x >= 1 ? 1 : 1 - 2 ** (-10 * x),
  inCubic: x => x * x * x,
  inQuart: x => x ** 4,
  inOutCubic: x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2,
  outBack: (x, s = 1.7) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2,
  outElastic: x => x <= 0 ? 0 : x >= 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - .75) * (2 * Math.PI) / 3) + 1,
};
export const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const span = (t, a, d) => clamp01((t - a) / Math.max(1e-6, d));
/** A number from a key that is the same on every frame and every machine. */
export function hash(...k) { let h = 2166136261; for (const c of k.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; }

const ENTER = { // defaults per style: unit, seconds per unit, stagger between units
  rise: ['char', .62, .028], drop: ['char', .6, .028], blur: ['word', .7, .09], punch: ['word', .5, .11], track: ['char', .9, .0],
  slot: ['char', .95, .07], type: ['char', .02, .035], scale: ['word', .7, .08], swing: ['char', .7, .03], none: ['word', 0, 0],
};
const EXIT = { rise: ['char', .42, .016], fall: ['char', .45, .016], blur: ['word', .38, .04], scatter: ['char', .6, .01], shrink: ['word', .35, .03], fade: ['word', .3, 0], none: ['word', 0, 0] };

export function createKinetic(g, o = {}) {
  const S = o.scale ?? 1, family = o.family || 'Inter';
  const layouts = new Map();
  const font = (size, weight = 900, italic = false) => `${italic ? 'italic ' : ''}${weight} ${size}px "${family}"`;

  /** Glyph and word positions for one line, cached. x is the left of the line; kerning comes from measuring prefixes. */
  function layout(text, size, weight, tracking, italic) {
    const key = [text, size, weight, tracking, italic].join('|');
    let L = layouts.get(key); if (L) return L;
    g.save(); g.font = font(size, weight, italic); g.letterSpacing = '0px';
    const track = tracking * size, chars = Array.from(text), glyphs = [], words = [];
    let word = null, wi = -1;
    for (let i = 0; i < chars.length; i++) {
      const before = g.measureText(chars.slice(0, i).join('')).width + track * i;
      const w = g.measureText(chars[i]).width;
      const space = chars[i] === ' ';
      if (!space && (!word || chars[i - 1] === ' ')) { word = { text: '', x: before, glyphs: [] }; words.push(word); wi++; }
      if (space) { word = null; continue; }
      const gl = { ch: chars[i], x: before, w, word: wi, i: glyphs.length };
      glyphs.push(gl); word.glyphs.push(gl); word.text += chars[i];
    }
    for (const w of words) { const last = w.glyphs.at(-1); w.w = last.x + last.w - w.x; }
    const width = glyphs.length ? glyphs.at(-1).x + glyphs.at(-1).w : 0;
    g.restore();
    L = { glyphs, words, width, size, weight, italic }; layouts.set(key, L); return L;
  }

  /** The largest size up to `size` at which the text fits in maxWidth. */
  function fit(text, size, maxWidth, weight = 900, tracking = -0.04, italic = false) {
    const w = layout(text, size, weight, tracking, italic).width;
    return w <= maxWidth ? size : Math.floor(size * maxWidth / w);
  }

  function begin(clear = true) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (clear) g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(S, 0, 0, S, 0, 0);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.filter = 'none'; g.globalAlpha = 1;
  }

  /** One line of kinetic type. Returns {x, y, width, size, words:[{x,w}], shown} in design units for decorations.
   * spec: text, x, y (baseline), size, weight, italic, tracking (em), align (left|center|right), color, colors {wordIndex: colour},
   * at, enter (style or {style, dur, stagger, unit}), exit ({at, style, dur, stagger, unit}), mask (true for rise/fall/slot),
   * opacity, shadow ({color, blur}), reel (characters a slot rolls through). */
  function line(t, s) {
    const size = s.size ?? 120, weight = s.weight ?? 900, tracking = s.tracking ?? -0.045, italic = !!s.italic;
    const L = layout(s.text, size, weight, tracking, italic);
    const x0 = (s.x ?? 540) - (s.align === 'left' ? 0 : s.align === 'right' ? L.width : L.width / 2), y = s.y ?? 960;
    const en = typeof s.enter === 'object' ? s.enter : { style: s.enter || 'rise' };
    const [eu, ed, es] = ENTER[en.style] || ENTER.rise;
    const enterUnit = en.unit || eu, enterDur = en.dur ?? ed, enterStagger = en.stagger ?? es, at = s.at ?? 0;
    const ex = s.exit || null, [xu, xd, xs] = ex ? (EXIT[ex.style] || EXIT.rise) : EXIT.none;
    const exitUnit = ex?.unit || xu, exitDur = ex?.dur ?? xd, exitStagger = ex?.stagger ?? xs;
    const out = { x: x0, y, width: L.width, size, words: L.words.map(w => ({ x: x0 + w.x, w: w.w, text: w.text })), shown: 0 };
    if (t < at || (ex && t > ex.at + exitDur + exitStagger * (exitUnit === 'char' ? L.glyphs.length : L.words.length) + .01)) return out;
    const opacity = s.opacity ?? 1;
    g.save();
    g.font = font(size, weight, italic);
    const mask = s.mask ?? (['rise', 'drop', 'slot', 'swing'].includes(en.style) || ['rise', 'fall'].includes(ex?.style));
    if (mask === 'tight') { g.beginPath(); g.rect(x0 - size, y - size * .8, L.width + size * 2, size * .9); g.clip(); } // cap height only: a slot shows one row
    else if (mask) { g.beginPath(); g.rect(x0 - size, y - size * 1.02, L.width + size * 2, size * 1.34); g.clip(); }
    if (s.shadow) { g.shadowColor = s.shadow.color || 'rgba(0,0,0,.45)'; g.shadowBlur = (s.shadow.blur ?? size * .25) * S; g.shadowOffsetY = (s.shadow.y ?? size * .04) * S; }
    const units = (unit) => unit === 'word' ? L.words.map((w, i) => ({ kind: 'word', i, x: w.x, w: w.w, text: w.text, glyphs: w.glyphs, word: i }))
      : L.glyphs.map(gl => ({ kind: 'char', i: gl.i, x: gl.x, w: gl.w, text: gl.ch, glyphs: [gl], word: gl.word }));
    // Every glyph gets its enter progress and exit progress from its own unit's index.
    const pe = new Float32Array(L.glyphs.length), px = new Float32Array(L.glyphs.length);
    units(enterUnit).forEach((u, n) => { const p = span(t, at + n * enterStagger, enterDur); for (const gl of u.glyphs) pe[gl.i] = enterDur ? p : 1; });
    if (ex) units(exitUnit).forEach((u, n) => { const p = span(t, ex.at + n * exitStagger, exitDur); for (const gl of u.glyphs) px[gl.i] = p; });
    // Draw per word where the style allows (keeps kerning and is cheaper), else per glyph.
    const perWord = enterUnit === 'word' && (!ex || exitUnit === 'word') && en.style !== 'slot';
    const list = perWord ? units('word') : units('char');
    g.letterSpacing = perWord ? `${tracking * size}px` : '0px'; // whole words keep the line's tracking
    for (const u of list) {
      const gi = u.glyphs[0].i, e = pe[gi], x = px[gi];
      if (e <= 0) continue;
      const color = s.colors?.[u.word] ?? s.color ?? '#f5f3ed';
      let dx = 0, dy = 0, rot = 0, sc = 1, a = 1, blur = 0;
      switch (en.style) {
        case 'rise': { const k = ease.outExpo(e); dy = (1 - k) * size * 1.08; rot = (1 - k) * 7; a = clamp01(e * 3); break; }
        case 'drop': { const k = ease.outExpo(e); dy = -(1 - k) * size * 1.08; rot = -(1 - k) * 7; a = clamp01(e * 3); break; }
        case 'blur': { const k = ease.outCubic(e); blur = (1 - k) * size * .16; sc = 1 + (1 - k) * .1; dy = (1 - k) * size * .12; a = k; break; }
        case 'punch': { const k = ease.outBack(clamp01(e), 2.1); sc = 1.75 - .75 * k; a = clamp01(e * 5); blur = (1 - clamp01(e * 2.5)) * size * .06; break; }
        case 'scale': { const k = ease.outExpo(e); sc = .55 + .45 * k; a = clamp01(e * 2.5); break; }
        case 'track': { const k = ease.outExpo(e); dx = (u.x + u.w / 2 - L.width / 2) * (1 - k) * .9; a = clamp01(e * 1.6); blur = (1 - k) * size * .05; break; }
        case 'swing': { const k = ease.outBack(e, 1.4); sc = 1; dy = (1 - k) * size * .5; rot = (1 - k) * -24; a = clamp01(e * 3); break; }
        case 'type': a = e > 0 ? 1 : 0; break;
      }
      if (x > 0) switch (ex.style) {
        case 'rise': { const k = ease.inCubic(x); dy -= k * size * 1.1; rot -= k * 5; break; }
        case 'fall': { const k = ease.inCubic(x); dy += k * size * 1.1; rot += k * 5; break; }
        case 'blur': { const k = ease.inCubic(x); blur += k * size * .2; a *= 1 - k; sc *= 1 + k * .08; dy -= k * size * .1; break; }
        case 'scatter': { const k = ease.inQuart(x), h1 = hash(s.text, u.i, 'x') - .5, h2 = hash(s.text, u.i, 'y') - .5;
          dx += h1 * size * 3 * k; dy += (h2 * 2 - .6) * size * 2.2 * k; rot += h1 * 160 * k; a *= 1 - k; blur += k * size * .05; break; }
        case 'shrink': { const k = ease.inCubic(x); sc *= 1 - k * .7; a *= 1 - k; break; }
        case 'fade': a *= 1 - x; break;
      }
      if (a <= 0.003) continue;
      g.globalAlpha = a * opacity; g.fillStyle = color;
      g.filter = blur > .25 ? `blur(${(blur * S).toFixed(2)}px)` : 'none';
      const cx = x0 + u.x + u.w / 2;
      g.save(); g.translate(cx + dx, y + dy); if (rot) g.rotate(rot * Math.PI / 180); if (sc !== 1) { g.translate(0, -size * .35); g.scale(sc, sc); g.translate(0, size * .35); }
      if (en.style === 'slot' && e < 1) {
        // A reel of characters rolls up and stops on the real one; each glyph stops a little after the one before.
        const reel = s.reel || '0123456789', n = 7 + (u.i % 3) * 2, k = ease.outCubic(e), pos = (1 - k) * n, step = size * 1.12;
        for (let r = Math.floor(pos) - 1; r <= Math.ceil(pos) + 1; r++) {
          if (r < 0 || r > n) continue;
          const ch = r === 0 ? u.text : reel[Math.floor(hash(s.text, u.i, r) * reel.length)];
          const yy = (r - pos) * step; if (Math.abs(yy) > step * 1.1) continue;
          g.globalAlpha = a * opacity * (1 - Math.min(1, Math.abs(yy) / step) * .8);
          const w = g.measureText(ch).width; g.fillText(ch, -w / 2, -yy);
        }
      } else g.fillText(u.text, -u.w / 2, 0);
      g.restore();
      out.shown = Math.max(out.shown, a);
      if (en.style === 'type' && s.caret !== false && u === list.filter(v => pe[v.glyphs[0].i] > 0).at(-1) && Math.floor(t * 2.2) % 2 === 0)
        { g.globalAlpha = opacity; g.fillRect(x0 + u.x + u.w + size * .06, y - size * .78, size * .07, size * .92); }
    }
    g.restore();
    return out;
  }

  /** A marker that wipes in behind a word or a rect: {x, y (top), w, h}, from `at` over `dur`; color; radius; exitAt. */
  function marker(t, r, o = {}) {
    const k = ease.outExpo(span(t, o.at ?? 0, o.dur ?? .45)); if (k <= 0) return;
    const out = o.exitAt != null ? ease.inCubic(span(t, o.exitAt, o.exitDur ?? .3)) : 0;
    g.save(); g.globalAlpha = o.opacity ?? 1; g.fillStyle = o.color || '#d0ff39';
    const x0 = r.x + r.w * out, w = r.w * k - r.w * out; if (w > 0) { g.beginPath(); g.roundRect(x0, r.y, w, r.h, o.radius ?? r.h * .18); g.fill(); }
    g.restore();
  }

  /** A line drawn from (x0,y) to (x1,y) from `at` over `dur`; width; color; exitAt. */
  function rule(t, x0, x1, y, o = {}) {
    const k = ease.outExpo(span(t, o.at ?? 0, o.dur ?? .6)); if (k <= 0) return;
    const out = o.exitAt != null ? ease.inCubic(span(t, o.exitAt, o.exitDur ?? .3)) : 0;
    g.save(); g.globalAlpha = o.opacity ?? 1; g.strokeStyle = o.color || '#f5f3ed'; g.lineWidth = o.width ?? 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0 + (x1 - x0) * out, y); g.lineTo(x0 + (x1 - x0) * Math.max(out, k), y); g.stroke(); g.restore();
  }

  /** Small tracked label (all caps) that fades and tracks in: text, x, y, size, color, at, exitAt, align. */
  function label(t, s) {
    return line(t, { weight: 600, tracking: .22, size: 30, ...s, enter: s.enter || { style: 'track', dur: .8 }, exit: s.exitAt != null ? { at: s.exitAt, style: 'fade', dur: .3 } : s.exit });
  }

  return { begin, line, fit, layout, marker, rule, label, font, scale: S, g };
}
