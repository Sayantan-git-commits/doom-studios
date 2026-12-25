// Kinetic type on a canvas: every letter is a small object that a GSAP timeline moves, and the Studio clock seeks that
// timeline, so frame 40 is frame 40 whether it is drawn first, last or twice. The font comes from the Studio's fonts.
let g, tl, fontSize, letters = [], bar = { w: 0 };
function build(ctx) {
  const p = ctx.params, lines = String(p.text).split('|');
  g.font = '900 '+p.size+'px Inter';
  const longest = Math.max(1,...lines.map(line=>Array.from(line).reduce((sum,ch)=>sum+g.measureText(ch).width,0)));
  const size = fontSize = Math.min(p.size, p.size*ctx.width*.84/longest, ctx.height*.22/lines.length);
  g.font = `900 ${size}px Inter`;
  letters = [];
  lines.forEach((line, row) => {
    let x = ctx.width*.08;
    for (const ch of line) { const w = g.measureText(ch).width; letters.push({ ch, x, row, y: 120, r: 8, a: 0 }); x += w - size * .02; }
  });
  bar.w = 0;
  if (tl) { ctx.removeTimeline(tl); tl.kill(); }
  tl = ctx.timeline(gsap.timeline({ paused: true }));
  if (!letters.length) return;
  tl.to(letters, { y: 0, r: 0, a: 1, duration: .7, ease: 'back.out(1.8)', stagger: .035 }, .1)
    .to(bar, { w: 1, duration: .8, ease: 'power3.out' }, .45)
    .to(letters, { y: -8, duration: .8, ease: 'sine.inOut', stagger: { each: .03, yoyo: true, repeat: 1 } }, 1.4);
}
DOOM.composition({
  setup(ctx) {
    g = ctx.canvas.getContext('2d');
    ctx.loadFont('Inter', 'Inter[opsz,wght].ttf', { weight: '100 900' });
    ctx.registerParameter({ id: 'text', label: 'Text (| starts a new line)', type: 'text', default: 'line dekh ke nahi,|reason likh ke.' });
    ctx.registerParameter({ id: 'color', label: 'Text colour', type: 'color', default: '#fff6e6' });
    ctx.registerParameter({ id: 'accent', label: 'Bar colour', type: 'color', default: '#2fd39a' });
    ctx.registerParameter({ id: 'size', label: 'Letter size', type: 'number', min: 40, max: 200, step: 1, default: 112 });
  },
  update(p, ctx) { build(ctx); return true; },
  render(ctx) {
    if (!tl) build(ctx); // first frame: the font is ready by now
    const p = ctx.params, size = fontSize, top = ctx.height * .09 + size;
    g.clearRect(0, 0, ctx.width, ctx.height);
    if (!letters.length) return;
    g.font = `900 ${size}px Inter`; g.textBaseline = 'alphabetic'; g.fillStyle = p.color;
    for (const l of letters) {
      const base = top + l.row * size * 1.04;
      g.save(); g.beginPath(); g.rect(0, base - size, ctx.width, size * 1.12); g.clip(); // each line is a mask the letters rise into
      g.globalAlpha = l.a; g.translate(l.x, base + l.y / 100 * size); g.rotate(l.r * Math.PI / 180); g.fillText(l.ch, 0, 0); g.restore();
    }
    const rows = Math.max(...letters.map(l => l.row)) + 1;
    g.fillStyle = p.accent; g.beginPath(); g.roundRect(ctx.width*.08, top + (rows-1) * size * 1.04 + size*.38, ctx.width * .34 * bar.w, size*.12, size*.06); g.fill();
  },
});
