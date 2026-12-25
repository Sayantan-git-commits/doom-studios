// An empty canvas composition: draw anything for time t on ctx.canvas. Keep every value a function of t.
let g;
DOOM.composition({
  setup(ctx) {
    g = ctx.canvas.getContext('2d');
    ctx.registerParameter({ id: 'color', label: 'Colour', type: 'color', default: '#2fd39a' });
    ctx.registerParameter({ id: 'count', label: 'Dots', type: 'number', min: 3, max: 60, step: 1, default: 24 });
  },
  update() { return true; },
  render(ctx) {
    const { width: w, height: h, time: t, params: p } = ctx;
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < p.count; i++) {
      const a = i / p.count * Math.PI * 2 + t * (.4 + ctx.random('s' + i) * .6), r = Math.min(w, h) * (.18 + .2 * ctx.random('r' + i));
      g.fillStyle = p.color; g.globalAlpha = .35 + .65 * ctx.random('a' + i);
      g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 6 + 18 * ctx.random('z' + i), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  },
});
