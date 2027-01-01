const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], calm = matchMedia('(prefers-reduced-motion: reduce)');

// The page is a film: the bar below is its timeline, and Doom's eyes are its rewind and play marks.
const bar = $('.bar'); let state = '';
if (bar) {
  const line = $('.line'), needle = $('.needle'), clock = $('.clock'), clips = $$('.line a'), parts = clips.map(a => document.getElementById(a.hash.slice(1))), plays = $$('[data-play]'), top = $('.slate-top').parentElement;
  const SPEED = () => innerHeight * .16, end = () => document.documentElement.scrollHeight - innerHeight; // a screen takes about six seconds
  let marks = [], raf = 0, at = 0, before = 0;
  const measure = () => { marks = parts.map(p => p.offsetTop); const full = document.documentElement.scrollHeight; clips.forEach((a, i) => { a.style.flexGrow = Math.max(1, (marks[i + 1] ?? full) - marks[i]); }); show(); };
  const show = () => { const y = scrollY, k = Math.min(1, y / Math.max(1, end())); needle.style.transform = `translateX(${k * (line.clientWidth - 3)}px)`; const s = Math.round(y / SPEED()); clock.textContent = String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    const now = marks.findLastIndex(m => m <= y + innerHeight * .4); clips.forEach((a, i) => i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); const r = top.getBoundingClientRect().top / innerHeight; top.style.setProperty('--open', calm.matches ? 0 : Math.min(1, Math.max(0, (r - .5) / .5)).toFixed(3)); };
  const stop = () => { state = ''; cancelAnimationFrame(raf); raf = 0; plays.forEach(b => b.hasAttribute('aria-pressed') && (b.setAttribute('aria-pressed', 'false'), b.setAttribute('aria-label', 'Play the tour'))); const b = $('.hero [data-play]'); b.textContent = 'Play the tour'; };
  const step = now => { const dt = Math.min(.05, (now - before) / 1000); before = now; at += (state === 'play' ? SPEED() : -end() / 1.1) * dt; scrollTo({ top: at, behavior: 'instant' }); if (at <= 0 && state === 'rewind' || at >= end() && state === 'play') return stop(); raf = requestAnimationFrame(step); };
  const go = what => { stop(); state = what; at = scrollY; before = performance.now(); if (what === 'play') { if (at >= end() - 2) at = 0; $('.bar [data-play]').setAttribute('aria-pressed', 'true'); $('.bar [data-play]').setAttribute('aria-label', 'Stop the tour'); $('.hero [data-play]').textContent = 'Stop the tour'; dispatchEvent(new Event('doom:clap')); } raf = requestAnimationFrame(step); };
  var on = { play: () => state === 'play' ? stop() : go('play'), rewind: () => calm.matches ? (stop(), scrollTo(0, 0)) : go('rewind'), state: () => state };
  plays.forEach(b => b.addEventListener('click', on.play)); $('[data-rewind]').addEventListener('click', on.rewind);
  for (const e of ['wheel', 'touchmove']) addEventListener(e, () => state && stop(), { passive: true }); addEventListener('keydown', e => { if (state && !['Enter', ' ', 'Shift', 'Tab'].includes(e.key)) stop(); }); line.addEventListener('click', e => { stop(); if (dragged) e.preventDefault(); }, true);
  // The needle can be dragged: with a finger the clips are small, so the whole line is one handle.
  let from = null, dragged = false; const scrub = e => { const r = line.getBoundingClientRect(); scrollTo({ top: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * end(), behavior: 'instant' }); };
  line.addEventListener('pointerdown', e => { from = e.clientX; dragged = false; }); line.addEventListener('dragstart', e => e.preventDefault());
  addEventListener('pointermove', e => { if (from === null) return; if (!dragged && Math.abs(e.clientX - from) > 5) { dragged = true; stop(); } if (dragged) scrub(e); }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { from = null; });
  addEventListener('scroll', show, { passive: true }); new ResizeObserver(measure).observe(document.body); measure();
}

// The 3D comes after the page can be read and used.
const files = $('#files');
if (files) { const begin = () => import('./stage.js').then(m => m.start(JSON.parse(files.textContent), on)).catch(e => { console.warn('The 3D pictures did not start.', e); document.body.classList.add('flat'); }); document.readyState === 'complete' ? begin() : addEventListener('load', begin); }

/** One of several buttons is chosen; its name goes to the picture beside it. */
const choose = (name, canvas, free) => { const all = $$(`button[data-${name}]`), to = canvas && $(canvas); for (const b of all) { const pick = () => { all.forEach(o => o.setAttribute('aria-pressed', String(o === b))); if (to) to.dataset[name] = b.dataset[name]; }; b.addEventListener('click', () => { if (free && b.getAttribute('aria-pressed') === 'true') { b.setAttribute('aria-pressed', 'false'); to.dataset[name] = ''; } else pick(); }); if (!free) b.addEventListener('pointerenter', e => e.pointerType === 'mouse' && pick()); } };
choose('layer', '[data-view=poster]', true); choose('finding', '[data-view=watcher]');

// The speed graph: two handles, one curve, and a mark that moves by it.
const svg = $('.graph svg');
if (svg) {
  const K = [.2, .9, .3, 1], X = v => v * 400, Y = v => 300 - v * 300, grips = $$('.grip'), track = $('.track'), runner = $('.runner'), dot = $('.now'), ghosts = $('.ghosts'); let t0 = 0, run = 0; for (let i = 1; i < 9; i++) { const g = runner.cloneNode(); g.className = ''; ghosts.append(g); }
  const B = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3, at = x => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; B(K[0], K[2], m) < x ? a = m : b = m; } return B(K[1], K[3], (a + b) / 2); };
  const place = k => { const room = track.clientWidth - runner.clientWidth, v = at(k); runner.style.transform = `translateX(${v * room}px)`; dot.setAttribute('cx', X(k)); dot.setAttribute('cy', Y(v)); };
  const draw = () => { $('.curve').setAttribute('d', `M0 300C${X(K[0])} ${Y(K[1])} ${X(K[2])} ${Y(K[3])} 400 0`); $('[data-arm="1"]').setAttribute('d', `M0 300L${X(K[0])} ${Y(K[1])}`); $('[data-arm="2"]').setAttribute('d', `M400 0L${X(K[2])} ${Y(K[3])}`); grips.forEach((g, i) => { g.setAttribute('cx', X(K[i * 2])); g.setAttribute('cy', Y(K[i * 2 + 1])); g.setAttribute('aria-valuenow', Math.round(K[i * 2] * 100)); g.setAttribute('aria-valuetext', `Time ${Math.round(K[i * 2] * 100)} percent, distance ${Math.round(K[i * 2 + 1] * 100)} percent`); }); const room = track.clientWidth - runner.clientWidth; [...ghosts.children].forEach((g, i) => { g.style.transform = `translateX(${at((i + 1) / 9) * room}px)`; }); };
  const play = () => { cancelAnimationFrame(run); if (calm.matches) return place(1); t0 = performance.now(); const f = n => { const k = Math.min(1, (n - t0) / 1400); place(k); if (k < 1) run = requestAnimationFrame(f); }; run = requestAnimationFrame(f); };
  const set = (i, x, y) => { K[i * 2] = Math.min(1, Math.max(0, x)); K[i * 2 + 1] = Math.min(1.5, Math.max(-.25, y)); draw(); };
  grips.forEach((g, i) => { g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); cancelAnimationFrame(run); const move = e => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); set(i, p.x / 400, 1 - p.y / 300); }; const up = () => { g.removeEventListener('pointermove', move); play(); }; g.addEventListener('pointermove', move); g.addEventListener('pointerup', up, { once: true }); g.addEventListener('pointercancel', up, { once: true }); });
    g.addEventListener('keydown', e => { const d = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, .05], ArrowDown: [0, -.05] }[e.key]; if (!d) return; e.preventDefault(); set(i, K[i * 2] + d[0], K[i * 2 + 1] + d[1]); play(); }); });
  $$('[data-ease]').forEach(b => b.addEventListener('click', () => { b.dataset.ease.split(',').forEach((v, i) => { K[i] = +v; }); draw(); play(); }));
  new ResizeObserver(() => { draw(); place(1); }).observe(track); new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); play(); } }, { threshold: .6 }).observe(track);
}

// Finding a scene by its name or what it does.
const find = $('#find');
if (find) { const cards = $$('.cards li').map(li => [li, li.textContent.toLowerCase()]), kinds = $$('.kind'), said = $('.found');
  // A phone shows the first eight of each kind, and the rest on request.
  const shorten = all => kinds.forEach(k => { const b = $('.more', k), list = $$('li', k); if (b) { b.hidden = all; if (!all) list.forEach((li, i) => { li.hidden = i >= 8; }); } });
  if (matchMedia('(max-width:640px)').matches) { kinds.forEach(k => { const list = $$('li', k); if (list.length <= 10) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'more'; b.textContent = `Show all ${list.length}`; b.addEventListener('click', () => { list.forEach(li => { li.hidden = false; }); b.remove(); list[8].tabIndex = -1; list[8].focus({ preventScroll: true }); }); k.append(b); }); shorten(false); }
  find.form.addEventListener('submit', e => e.preventDefault()); find.addEventListener('input', () => { const words = find.value.toLowerCase().split(/\s+/).filter(Boolean); let n = 0; for (const [li, s] of cards) { const home = li.closest('.kind').firstElementChild.textContent.toLowerCase(), ok = words.every(w => (s + home).includes(w.replace(/s$/, ''))); li.hidden = !ok; n += ok; } kinds.forEach(k => { k.hidden = !k.querySelector('li:not([hidden])'); }); shorten(words.length > 0); said.textContent = n ? `${n} ${n === 1 ? 'scene' : 'scenes'}` : 'No scene has these words. Try one word, such as “chart”.'; }); }

// Every command can be copied with one press.
if (navigator.clipboard) $$('.code').forEach(box => { const b = document.createElement('button'); b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy'; b.addEventListener('click', async () => { try { await navigator.clipboard.writeText($('code', box).textContent); b.textContent = 'Copied'; } catch { getSelection().selectAllChildren($('code', box)); b.textContent = 'Press Ctrl C'; } setTimeout(() => { b.textContent = 'Copy'; }, 1800); }); box.append(b); });
