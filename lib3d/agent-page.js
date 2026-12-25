// Runs inside the closed-off browser page that studio_3d.py opens: makes 3D objects and draws finished posts for agents.
import * as THREE from 'three';
import * as L from './studio3d.js';
import { packModel, readModel } from './model-file.js';

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
const load = async src => { const im = new Image(); im.src = src; await im.decode(); return im; };
function show(images, width, height, back, type = 'image/jpeg', pad = 0) {
  const c = document.createElement('canvas'); c.width = width; c.height = height; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  if (back) { g.fillStyle = back; g.fillRect(0, 0, width, height); } for (const im of images) { const k = Math.min((width - pad * 2) / im.width, (height - pad * 2) / im.height); g.drawImage(im, (width - im.width * k) / 2, (height - im.height * k) / 2, im.width * k, im.height * k); }
  return c.toDataURL(type, 0.9);
}
/** The agent's module exports an object, a list of objects, or a function that makes them. */
async function fromCode() {
  const m = await import('/agent-code.js'); let made = m.default;
  if (typeof made === 'function') made = await made({ THREE });
  if (made?.scene?.isObject3D) made = made.scene;
  if (Array.isArray(made) && made.length && made.every(o => o?.isObject3D)) made = new THREE.Group().add(...made);
  if (!made?.isObject3D) throw Error('The code must "export default" a three.js object, a list of objects, or a function that returns one.');
  return made;
}

async function make({ params, preset, file, code, frame, back }) {
  let made, info = {};
  if (preset !== 'made') {
    const spec = L.specFor(preset, params); await L.prepare(spec);
    const w = Math.round(L.aspect(spec) >= 1 ? frame : frame * L.aspect(spec)), h = Math.round(w / L.aspect(spec));
    made = { params, w, h, src: L.renderFrame(spec, { width: Math.min(2000, Math.round(w * 1.7)), supersample: 2 }).toDataURL('image/webp', 0.94) };
  } else {
    if (code || file) { const { model, ...rest } = await packModel(code ? await fromCode() : await readModel(bytes(file.data), file.type)); params = { ...params, shape: 'model', model }; info = rest; }
    if (params.picture) params = { ...params, picture: await L.smallPicture(await load(params.picture)) };
    made = await L.bakeObject(params, frame);
  }
  const im = await load(made.src), k = 640 / Math.max(im.width, im.height);
  return { ...made, info, preview: show([im], Math.round(im.width * k), Math.round(im.height * k), back, 'image/jpeg', 24) };
}

/** Draw a whole post exactly as the Studio does, tilted 3D included. */
async function poster({ project, width }) {
  const C = window.StudioCore, S = window.StudioSolid; window.StudioLoad3D = async () => L;
  S.connect({ getState: () => project, changed: () => {} }); await S.settle();
  const unfinished = S.pending(); C.awaitingSolid = null;
  const svg = C.svg(project), size = C.canvasSize(project), im = await window.StudioFonts.image(C.svg(sharp(project))), full = [size.width, size.height];
  return { svg, unfinished, tilts: Object.fromEntries(project.layers.filter(l => l.tilt3d).map(l => [l.id, { tilt3d: l.tilt3d, thickness: l.thickness }])), png: show([im], ...full, '', 'image/png'), preview: show([im], width, Math.round(width * full[1] / full[0]), '#ffffff') };
}

/** Artistic backgrounds (atmosphere.js). */
const A = L.atmosphere;
async function atmosphere({ params: raw, width, height, moments, type, shrink }) {
  const params = A.clean(raw), k = shrink ? Math.min(1, shrink / Math.max(width, height)) : 1, w = Math.round(width * k), h = Math.round(height * k);
  return { params, notes: A.problems(raw), pictures: moments.map(phase => A.draw(params, { width: w, height: h, phase, basis: shrink ? Math.max(0.6, Math.min(w, h) / 1080) : undefined }).toDataURL(type, 0.93)) };
}
async function frames({ params, width, height, frames }) {
  for (let n = 0; n < frames; n++) { const r = await fetch('/frame?n=' + n, { method: 'POST', body: await A.blob(params, { type: 'image/jpeg', quality: 0.97, width, height, phase: n / frames }) }); if (!r.ok) throw Error('A frame could not be stored.'); }
  return { frames };
}
const facts = async () => ({ sizes: A.SIZES, presets: A.PRESETS.map(p => ({ preset: p.preset, name: p.name, palette: p.palette })), limits: A.describe() });
/** The finished picture gets its backgrounds drawn again without loss; the saved project keeps the light copy. */
const sharp = project => ({ ...project, layers: project.layers.map(t => (window.StudioCore.hasAtmosphere(t) && t.visible !== false ? { ...t, src: A.draw(t.atmosphere.params, { width: t.w, height: t.h, phase: t.atmosphere.phase || 0 }).toDataURL('image/png') } : t)) });
/** Finished pictures of every page, the same way the Studio exports them. */
const pageImage = async (page, scale, type) => { const C = window.StudioCore, size = C.canvasSize(page); const im = await window.StudioFonts.image(C.svg(sharp(page))); const c = document.createElement('canvas'); c.width = Math.round(size.width * scale); c.height = Math.round(size.height * scale); const g = c.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(im, 0, 0, c.width, c.height); return c; };
async function posterPages({ pages, scale = 1, type = 'image/png' }) {
  const out = []; for (const page of pages) out.push((await pageImage(page, scale, type)).toDataURL(type, 0.93)); return { pictures: out };
}
/** One document with every page as sharp, selectable vector art; studio_3d.py prints it to PDF.
 *  With bleed: the artwork runs 3 mm past the trim line, and crop marks sit in a 6 mm margin outside that. */
async function posterPrint({ pages, dpi, bleed }) {
  const C = window.StudioCore, size = C.canvasSize(pages[0]), w = size.width, h = size.height, k = 96 / dpi;
  const b = bleed ? Math.round(dpi * 3 / 25.4) : 0, m = bleed ? Math.round(dpi * 6 / 25.4) : 0, W = w + 2 * (b + m), H = h + 2 * (b + m), pw = W * k, ph = H * k;
  document.head.insertAdjacentHTML('beforeend', `<style>@page{size:${pw}px ${ph}px;margin:0}html,body{margin:0!important;padding:0!important;background:#fff!important;height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;display:block!important;position:static!important;transform:none!important}.pg{width:${pw}px;height:${ph}px;overflow:hidden;break-after:page;break-inside:avoid;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}.pg>svg{display:block;width:${pw}px;height:${ph}px}</style>`);
  document.body.replaceChildren();
  const inner = svg => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  for (const page of pages) {
    const art = C.svg(sharp(page)); let doc;
    if (!bleed) doc = art.replace(/^<svg([^>]*?)width="[^"]*" height="[^"]*"/, `<svg$1width="${pw}" height="${ph}"`);
    else {
      const t = m + b, line = Math.max(1, dpi / 300), cut = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="${line}"/>`;
      const marks = [cut(t, 0, t, m - 2), cut(t + w, 0, t + w, m - 2), cut(t, H - m + 2, t, H), cut(t + w, H - m + 2, t + w, H), cut(0, t, m - 2, t), cut(0, t + h, m - 2, t + h), cut(W - m + 2, t, W, t), cut(W - m + 2, t + h, W, t + h)].join('');
      doc = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pw}" height="${ph}" viewBox="0 0 ${W} ${H}">`
        + `<svg x="${m}" y="${m}" width="${w + 2 * b}" height="${h + 2 * b}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${inner(art)}</svg>`
        + `<svg x="${t}" y="${t}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${inner(art)}</svg>${marks}</svg>`;
    }
    const el = document.createElement('div'); el.className = 'pg'; el.innerHTML = await window.StudioFonts.embed(doc, { openOnly: true }); document.body.append(el);
  }
  await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode?.().catch(() => {})));
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { width: pw, height: ph, pages: pages.length };
}
/** Frames of an animated poster, sent one by one to studio_3d.py, which turns them into a video. */
async function posterFrames({ pages, seconds, fps, width, height }) {
  const O = window.StudioOps, C = window.StudioCore; let n = 0; const each = seconds / pages.length;
  const c = document.createElement('canvas'); c.width = width; c.height = height; const g = c.getContext('2d');
  for (const page of pages) {
    const count = Math.max(1, Math.round(each * fps));
    for (let i = 0; i < count; i++) {
      const im = await window.StudioFonts.image(C.svg(sharp(O.animatedState(page, i / fps))));
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height); g.drawImage(im, 0, 0, width, height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
      const r = await fetch('/frame?n=' + n++, { method: 'POST', body: blob }); if (!r.ok) throw Error('A frame could not be stored.');
    }
  }
  return { frames: n };
}
/** A product mockup with the poster on it. */
async function mockup({ page, product, color, background }) {
  const art = await pageImage(page, 1.2, 'image/png'); const c = window.StudioMockups.make(product, art, { color, background }); return { picture: c.toDataURL('image/jpeg', 0.92) };
}
const JOBS = { 'poster-pages': posterPages, 'poster-print': posterPrint, 'poster-frames': posterFrames, mockup, atmosphere, 'atmosphere-frames': frames, 'atmosphere-facts': facts, 'atmosphere-random': async ({ params, seed }) => ({ params: A.randomize(params, seed) }), make, poster, check: async () => ({ ok: true, webgl: !!L.stillPng && !!document.createElement('canvas').getContext('webgl2') }) };
window.startJob = job => { JOBS[job.kind](job).then(value => { window.jobResult = { value }; }, e => { window.jobResult = { error: String(e?.message || e), where: String(e?.stack || '').split('\n').find(l => l.includes('agent-code.js'))?.trim().replace(/^.*agent-code\.js:(\d+).*$/, 'your code, line $1') || '' }; }); };
window.jobReady = true;
