// Portfolio Wrapped 2026: the kinetic headline type and the end card, on a transparent canvas above the 3D world.
// Each line arrives on a word of the narration (params.cues) and leaves before the next idea, so only one thought is on
// screen at a time. Design units are 1080 × 1920; the canvas can be any size of that shape (2160 × 3840 for the master).
import { createKinetic, ease, span } from 'doom/components/kinetic-type.js';

const P = { lime: '#d0ff39', lilac: '#bca1ff', blue: '#3055ff', coral: '#ff6542', ivory: '#f5f3ed', obsidian: '#0b0b10' };
let k, T, logo, qr, play, apple;
const SH = { color: 'rgba(5,5,9,.5)', blur: 40, y: 6 };

function readCues(json) {
  const c = JSON.parse(json || '{}'), W = c.words || [];
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const cue = (line, word, n = 0, fallback = 0) => { const l = W.filter(w => w.line === line && norm(w.text).startsWith(word)); return (l[n] || l[0] || { s: fallback }).s; };
  return { S: c.S || [0, 6.5, 13, 19, 24, 31.5, 38, 42.5], total: c.total || 48,
    lekin: cue(1, 'lekin', 0, 3), portfolio: cue(1, 'portfolio', 0, 4), wrapped2: cue(1, 'wrapped', 1, 5),
    achha: cue(2, 'achha', 0, 8.7), disappoint: cue(2, 'disappoint', 0, 11.2), divers: cue(3, 'diversification', 0, 14.2),
    trade: cue(4, 'trade', 0, 19.5), am: cue(5, 'am', 0, 24), ekhi: cue(5, 'ek', 0, 29),
    y2027: cue(6, '2027', 0, 31.5), better: cue(6, 'better', 0, 33.7), review: cue(7, 'review', 0, 38), reflect: cue(7, 'reflect', 0, 39.4), reset: cue(7, 'reset', 0, 40.8) };
}

DOOM.composition({
  async setup(ctx) {
    ctx.registerParameter({ id: 'cues', label: 'Narration cues (JSON from the word timestamps)', type: 'text', default: '{}' });
    ctx.registerParameter({ id: 'site', label: 'Web address', type: 'text', default: 'doom.in' });
    ctx.registerParameter({ id: 'brand', label: 'Product name', type: 'text', default: 'Doom Studios' });
    ctx.registerParameter({ id: 'cta', label: 'End line', type: 'text', default: 'Start 2027 with better financial habits.' });
    ctx.loadFont('Inter', 'Inter[opsz,wght].ttf', { weight: '100 900' });
    ctx.loadFont('Inter', 'Inter-Italic[opsz,wght].ttf', { weight: '100 900', style: 'italic' });
    const img = async name => { const a = ctx.asset(name); return createImageBitmap(new Blob([a.bytes], { type: a.type || 'image/png' })); };
    [logo, qr, play, apple] = await Promise.all([img('logo'), img('qr'), img('play'), img('apple')]);
    k = createKinetic(ctx.canvas.getContext('2d'), { scale: ctx.width / 1080, family: 'Inter' });
    T = readCues(ctx.params.cues);
  },
  update(p) { T = readCues(p.cues); return true; },
  seek() {},
  render(ctx) {
    const t = ctx.time, S = T.S, p = ctx.params, g = k.g;
    k.begin();
    // 1 · YOUR 2026 → PORTFOLIO WRAPPED.
    k.label(t, { text: 'YOUR', x: 540, y: 330, size: 54, weight: 700, tracking: .42, color: P.lime, at: -.2, exit: { at: T.lekin - .1, style: 'rise' } });
    k.line(t, { text: '2026', x: 540, y: 650, size: 330, tracking: -.055, color: P.ivory, at: -.62, enter: { style: 'slot', dur: .95, stagger: .1 }, exit: { at: T.lekin - .05, style: 'rise' }, shadow: SH, mask: 'tight' });
    const pw = k.fit('PORTFOLIO', 200, 960);
    k.line(t, { text: 'PORTFOLIO', x: 540, y: 500, size: pw, color: P.ivory, at: T.portfolio - .08, enter: 'rise', exit: { at: S[1] - .42, style: 'blur' }, shadow: SH });
    k.line(t, { text: 'WRAPPED.', x: 540, y: 710, size: 214, italic: true, tracking: -.05, color: P.lime, at: T.wrapped2 - .06, enter: 'punch', exit: { at: S[1] - .36, style: 'blur' }, shadow: SH });

    // 2 · WHAT WORKED? → WHAT DIDN'T?
    k.line(t, { text: 'WHAT', x: 540, y: 390, size: 190, color: P.ivory, at: S[1] + .05, enter: 'rise', exit: { at: S[2] - .4, style: 'rise' }, shadow: SH });
    k.line(t, { text: 'WORKED?', x: 540, y: 580, size: k.fit('WORKED?', 190, 960), color: P.lime, at: T.achha - .1, enter: 'rise', exit: { at: T.disappoint - .22, style: 'rise' }, shadow: SH });
    k.line(t, { text: "DIDN'T?", x: 540, y: 580, size: 190, color: P.coral, at: T.disappoint - .08, enter: 'rise', exit: { at: S[2] - .36, style: 'rise' }, shadow: SH });
    k.label(t, { text: 'ILLUSTRATIVE', x: 1000, y: 262, size: 22, align: 'right', tracking: .3, color: 'rgba(245,243,237,.62)', at: S[1] + .6, exitAt: S[4] - .35 });

    // 3 · MORE STOCKS ≠ MORE DIVERSITY
    const ms = k.fit('MORE DIVERSITY', 150, 940);
    k.line(t, { text: 'MORE STOCKS', x: 540, y: 380, size: ms, color: P.ivory, at: S[2] + .05, enter: 'rise', exit: { at: S[3] - .4, style: 'blur' }, shadow: SH });
    k.line(t, { text: '≠', x: 540, y: 520, size: 120, weight: 800, color: P.coral, at: T.divers - .1, enter: 'punch', exit: { at: S[3] - .4, style: 'blur' }, shadow: SH });
    k.line(t, { text: 'MORE DIVERSITY', x: 540, y: 660, size: ms, color: P.lilac, at: T.divers + .12, enter: 'rise', exit: { at: S[3] - .38, style: 'blur' }, shadow: SH });

    // 4 · EVERY TRADE HAS A STORY.
    const ev = k.fit('HAS A STORY.', 170, 960);
    k.line(t, { text: 'EVERY TRADE', x: 540, y: 400, size: ev, color: P.ivory, at: S[3] + .05, enter: 'rise', exit: { at: S[4] - .4, style: 'rise' }, shadow: SH });
    k.line(t, { text: 'HAS A STORY.', x: 540, y: 580, size: ev, color: P.ivory, colors: { 2: P.lilac }, at: T.trade + .05, enter: 'rise', exit: { at: S[4] - .36, style: 'rise' }, shadow: SH });

    // 5 · Doom Studios · LESS CLUTTER. MORE CLARITY.
    k.label(t, { text: p.brand.toUpperCase(), x: 80, y: 262, size: 26, align: 'left', tracking: .3, color: P.lime, at: T.am - .05, exitAt: S[5] - .35 });
    k.label(t, { text: 'DEMO DATA', x: 1000, y: 262, size: 22, align: 'right', tracking: .3, color: 'rgba(245,243,237,.62)', at: T.am + .3, exitAt: S[5] - .35 });
    const lc = k.fit('LESS CLUTTER.', 132, 960);
    k.line(t, { text: 'LESS CLUTTER.', x: 540, y: 420, size: lc, color: P.ivory, at: S[4] + .3, enter: 'rise', exit: { at: S[5] - .45, style: 'rise' }, shadow: SH });
    const cl = k.line(t, { text: 'MORE CLARITY.', x: 540, y: 560, size: lc, color: P.obsidian, at: T.ekhi - .08, enter: 'rise', exit: { at: S[5] - .4, style: 'rise' } });
    if (t >= T.ekhi - .2 && t < S[5]) { // a lime marker wipes in under "MORE CLARITY." first, then the type rises onto it
      g.save(); g.globalCompositeOperation = 'destination-over';
      k.marker(t, { x: cl.x - 26, y: 560 - lc * .86, w: cl.width + 52, h: lc * 1.06 }, { at: T.ekhi - .2, dur: .45, color: P.lime, radius: 14, exitAt: S[5] - .42, exitDur: .3 });
      g.restore();
    }

    // 6 · 2026 → 2027, BETTER HABITS.
    const ys = 320, L = k.layout('2026', ys, 900, -.055, false), x0 = 540 - L.width / 2, last = L.glyphs[3].x;
    const flip = T.y2027 + .75; // on "sattaais": the voice reads 2027 as four Hindi words
    k.line(t, { text: '202', x: x0, y: 620, size: ys, tracking: -.055, align: 'left', color: P.ivory, at: S[5] - .1, enter: 'rise', exit: { at: S[6] - .4, style: 'rise' }, shadow: SH });
    k.line(t, { text: '6', x: x0 + last, y: 620, size: ys, align: 'left', color: P.ivory, at: S[5] - .01, enter: 'rise', exit: { at: flip - .1, style: 'rise' }, shadow: SH, mask: 'tight' });
    k.line(t, { text: '7', x: x0 + last, y: 620, size: ys, align: 'left', color: P.lime, at: flip, enter: { style: 'rise', dur: .7 }, exit: { at: S[6] - .4, style: 'rise' }, shadow: SH, mask: 'tight' });
    k.line(t, { text: 'BETTER HABITS.', x: 540, y: 790, size: k.fit('BETTER HABITS.', 110, 900), color: P.ivory, colors: { 0: P.lime }, at: T.better - .08, enter: 'rise', exit: { at: S[6] - .38, style: 'blur' }, shadow: SH });

    // 7 · REVIEW. REFLECT. RESET. — one punch per word; the word before steps back.
    [['REVIEW.', T.review, 560, P.ivory], ['REFLECT.', T.reflect, 790, P.lilac], ['RESET.', T.reset, 1020, P.lime]].forEach(([w, at, y, col], i, all) => {
      const next = all[i + 1]?.[1], dim = next != null ? 1 - .7 * ease.outCubic(span(t, next - .05, .4)) : 1;
      k.line(t, { text: w, x: 540, y, size: k.fit('REFLECT.', 220, 980), color: col, at: at - .07, enter: 'punch', opacity: dim, exit: { at: S[7] - .35, style: 'blur' }, shadow: SH });
    });

    // End card: logo, product, line, the QR to hold still, then where to get the app.
    const E = S[7];
    if (t >= E - .05) {
      const a = ease.outCubic(span(t, E + .05, .6)), lw = 380, lh = lw * logo.height / logo.width;
      g.save(); g.globalAlpha = a; g.drawImage(logo, 540 - lw / 2, 250 + (1 - a) * 30, lw, lh); g.restore();
      k.line(t, { text: p.brand, x: 540, y: 540, size: 70, weight: 800, tracking: -.03, color: P.ivory, at: E + .25, enter: 'rise' });
      k.line(t, { text: p.cta, x: 540, y: 612, size: k.fit(p.cta, 40, 900, 500, -.01), weight: 500, tracking: -.01, color: 'rgba(245,243,237,.82)', at: E + .55, enter: 'blur' });
      const q = ease.outBack(span(t, E + .45, .75), 1.3), side = 460, cx = 540, cy = 920;
      if (q > 0) {
        g.save(); g.translate(cx, cy); g.scale(q, q);
        g.shadowColor = 'rgba(208,255,57,.28)'; g.shadowBlur = 60 * k.scale;
        g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(-side / 2, -side / 2, side, side, 36); g.fill();
        g.shadowBlur = 0; g.drawImage(qr, -side / 2 + 14, -side / 2 + 14, side - 28, side - 28);
        g.restore();
      }
      k.label(t, { text: 'SCAN TO GET THE APP', x: 540, y: 1196, size: 24, color: 'rgba(245,243,237,.7)', at: E + .9 });
      // Where to get it: the two official store badges and the web address, one per beat, in one centred row.
      k.label(t, { text: 'AVAILABLE NOW ON', x: 540, y: 1282, size: 22, color: 'rgba(245,243,237,.72)', at: E + 1.25 });
      const bh = 84, gap = 22, small = 15, big = 40;
      g.save(); g.font = k.font(big, 800); g.letterSpacing = '-0.5px'; const siteW = g.measureText(p.site).width; g.restore();
      const badges = [
        { w: bh * play.width / play.height, img: play, at: E + 1.5 },
        { w: bh * apple.width / apple.height, img: apple, at: E + 2 },
        { w: Math.max(siteW + 60, 200), web: true, at: E + 2.5 },
      ];
      let bx = 540 - (badges.reduce((s, b) => s + b.w, 0) + gap * (badges.length - 1)) / 2;
      const by = 1318;
      for (const b of badges) {
        const e = span(t, b.at, .5), a = ease.outCubic(Math.min(1, e * 1.6)), sc = .86 + .14 * ease.outBack(e, 1.6);
        if (e > 0) {
          g.save(); g.globalAlpha = a; g.translate(bx + b.w / 2, by + bh / 2 + (1 - ease.outCubic(e)) * 26); g.scale(sc, sc);
          if (b.img) g.drawImage(b.img, -b.w / 2, -bh / 2, b.w, bh);
          else {
            g.fillStyle = '#000'; g.strokeStyle = 'rgba(166,166,166,.9)'; g.lineWidth = 2;
            g.beginPath(); g.roundRect(-b.w / 2 + 1, -bh / 2 + 1, b.w - 2, bh - 2, 12); g.fill(); g.stroke();
            g.textAlign = 'center'; g.textBaseline = 'alphabetic';
            g.font = k.font(small, 600); g.letterSpacing = '1.5px'; g.fillStyle = 'rgba(245,243,237,.86)'; g.fillText('ON THE WEB', 0, -12);
            g.font = k.font(big, 800); g.letterSpacing = '-0.5px'; g.fillStyle = P.lime; g.fillText(p.site, 0, 26);
          }
          g.restore();
        }
        bx += b.w + gap;
      }
      k.label(t, { text: 'ILLUSTRATIVE DATA · NOT INVESTMENT ADVICE', x: 540, y: 1474, size: 20, color: 'rgba(245,243,237,.5)', at: E + 2.9 });
    }
  },
});
