// Kinetic captions: phrase-grouped captions from word timestamps. Key words (params.emph) punch in large and in colour, the
// rest rise in smaller, and the spoken word rides a chip. style 'simple' keeps the plain one-size captions.
// params.words is JSON: [{text, s, e, line}] in seconds from the start of this clip. Lines listed in params.skip are left
// out (for example a line the headline type already says).
import { createKinetic } from 'doom/components/kinetic-type.js';
import { phrases, drawCaptions, drawKinetic } from 'doom/components/kinetic-captions.js';

let k, groups = [], emph = {};
function build(p) {
  let words = []; try { words = JSON.parse(p.words || '[]'); } catch (_) { words = []; }
  const skip = String(p.skip || '').split(',').map(s => +s).filter(Boolean);
  groups = phrases(words.filter(w => !skip.includes(w.line)), { max: p.maxWords, min: 2 });
  try { emph = JSON.parse(p.emph || '{}'); } catch (_) { emph = {}; }
}
DOOM.composition({
  setup(ctx) {
    ctx.loadFont('Inter', 'Inter[opsz,wght].ttf', { weight: '100 900' });
    ctx.registerParameter({ id: 'words', label: 'Words with times (JSON)', type: 'text', default: '[{"text":"Captions","s":0.2,"e":0.6,"line":1},{"text":"arrive","s":0.6,"e":1,"line":1},{"text":"with","s":1,"e":1.2,"line":1},{"text":"the","s":1.2,"e":1.35,"line":1},{"text":"voice.","s":1.35,"e":1.9,"line":1}]' });
    ctx.registerParameter({ id: 'skip', label: 'Leave out lines (comma list)', type: 'text', default: '' });
    ctx.registerParameter({ id: 'maxWords', label: 'Words per caption', type: 'number', min: 2, max: 5, step: 1, default: 4 });
    ctx.registerParameter({ id: 'y', label: 'Baseline (of 1920)', type: 'number', min: 900, max: 1800, step: 2, default: 1490 });
    ctx.registerParameter({ id: 'size', label: 'Size', type: 'number', min: 36, max: 110, step: 1, default: 60 });
    ctx.registerParameter({ id: 'color', label: 'Colour', type: 'color', default: '#f5f3ed' });
    ctx.registerParameter({ id: 'accent', label: 'Spoken word', type: 'color', default: '#d0ff39' });
    ctx.registerParameter({ id: 'style', label: 'Style (kinetic or simple)', type: 'text', default: 'kinetic' });
    ctx.registerParameter({ id: 'emph', label: 'Key words and their colours (JSON)', type: 'text', default: '{"voice":"#d0ff39"}' });
    k = createKinetic(ctx.canvas.getContext('2d'), { scale: ctx.width / 1080, family: 'Inter' });
    build(ctx.params);
  },
  update(p) { build(p); return true; },
  seek() {},
  render(ctx) {
    const p = ctx.params; k.begin();
    if (p.style === 'simple') drawCaptions(k, ctx.time, groups, { y: p.y, size: p.size, color: p.color, accent: p.accent, weight: 800 });
    else drawKinetic(k, ctx.time, groups, { y: p.y, size: p.size, color: p.color, accent: p.accent, emph });
  },
});
