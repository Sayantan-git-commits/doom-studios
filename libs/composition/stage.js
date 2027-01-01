/* The editor's hand inside a composition's page (runs in the sandboxed frame, next to sandbox.js).
 * It gives every thing on the page a name that stays the same from one start to the next, says what is under the mouse,
 * and lays the person's changes (clip.edit.parts) and own layers (clip.edit.layers, see motion.js) on every frame.
 * A changed part is put back before the scene moves to its next moment, so the scene's own code never sees the change.
 *   "~12"      the twelfth element the page was written with
 *   "~12>0.2"  something a script made inside it: child 0, then child 2
 *   "#id"      one of the person's own layers
 *   "^…", "@…"  something the scene draws on a canvas or in three.js (drawn.js)
 */
(root => {
  'use strict';
  const M = root.DoomMotion, D = root.DoomDrawn, XHTML = 'http://www.w3.org/1999/xhtml', SVG = 'http://www.w3.org/2000/svg';
  const SILENT = /^(script|style|template|title|link|meta|noscript|defs|clippath|mask|lineargradient|radialgradient|stop|filter|symbol|br|source|fe\w+)$/i, GEOMETRY = /^(path|rect|circle|ellipse|line|polyline|polygon|use)$/i;
  const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim(), kids = el => [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim());
  const isSvg = el => el.namespaceURI === SVG && el.tagName !== 'svg';

  root.DoomStage = kit => { // kit: width, height, duration, url(media id), font(family)
    let edit = null, els = [], ids = new Map(), was = new Map(), box = null, drawn = new Map(), places = new Map();
    const undo = [], unit = Math.min(kit.width, kit.height) / 1080;

    // ---- names
    function find(ref) {
      const m = /^~(\d*)(?:>([\d.]+))?$/.exec(ref); if (!m) return null;
      let el = m[1] === '' ? document.body : els[+m[1]]; if (m[2]) for (const i of m[2].split('.')) el = el?.children[+i];
      return el?.isConnected ? el : null;
    }
    function refOf(el) { const path = []; let e = el; while (e && e !== document.body && !ids.has(e)) { path.unshift([...e.parentNode.children].indexOf(e)); e = e.parentNode; } return '~' + (ids.get(e) ?? '') + (path.length ? '>' + path.join('.') : ''); }
    function write(el, text) { const lines = text.split('\n'); el.replaceChildren(...(el.namespaceURI === SVG ? [lines.join(' ')] : lines.flatMap((l, i) => i ? [document.createElement('br'), l] : [l]))); }
    /** Called when the page stands and before its scripts run: new words go in now, so a script that splits or animates them uses them. */
    function mark() {
      ids = new Map(); was = new Map(); els = [...document.body.querySelectorAll('*')];
      els.forEach((e, i) => { ids.set(e, i); if (!SILENT.test(e.tagName) && kids(e)) was.set(e, flat(e.textContent)); });
      for (const [ref, text] of Object.entries(edit?.texts || {})) { const el = find(ref); if (el) { write(el, text); was.set(el, flat(text)); } }
      for (const [ref, p] of Object.entries(edit?.parts || {})) if (p.image) { const el = find(ref); if (el) swap(el, p.image); }
    }
    const swapped = new WeakMap();
    function swap(el, id) { // a picture or logo is replaced once and stays
      if (swapped.get(el) === id) return; swapped.set(el, id);
      const url = kit.url(id), put = (k, v) => el.style.setProperty(k, v, 'important');
      if (el.tagName === 'IMG') { for (const s of el.closest('picture')?.querySelectorAll('source') || []) s.remove(); el.removeAttribute('srcset'); el.removeAttribute('loading'); if (getComputedStyle(el).objectFit === 'fill') put('object-fit', 'cover'); el.src = url; return el.decode().catch(() => 0); }
      if (/^image$/i.test(el.tagName)) { el.removeAttribute('xlink:href'); el.setAttribute('href', url); return; }
      put('background', `url("${url}") center / contain no-repeat`); put('-webkit-text-fill-color', 'transparent'); for (const c of el.children) c.style.setProperty('visibility', 'hidden', 'important');
    }

    // ---- changes to the scene's own things, for one moment
    const restore = () => { while (undo.length) undo.pop()(); };
    function css(el, k, v) { const s = el.style, a = s.getPropertyValue(k), b = s.getPropertyPriority(k); undo.push(() => a ? s.setProperty(k, a, b) : s.removeProperty(k)); s.setProperty(k, v, 'important'); }
    /** A move in the picture's pixels, as the element's parent measures it. */
    function toLocal(el, x, y) {
      if (!x && !y) return [0, 0]; let m = new DOMMatrix();
      if (isSvg(el)) { const c = el.parentNode.getScreenCTM?.(); if (c) m = new DOMMatrix([c.a, c.b, c.c, c.d, 0, 0]); }
      else for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.transform !== 'none') { const q = new DOMMatrix(s.transform); m = new DOMMatrix([q.a, q.b, q.c, q.d, 0, 0]).multiply(m); } if (s.scale !== 'none') { const [a, b] = s.scale.split(' ').map(Number); m = new DOMMatrix().scale(a, b ?? a).multiply(m); } }
      const det = m.a * m.d - m.b * m.c; if (Math.abs(det) < 1e-6) return [x, y]; return [(m.d * x - m.c * y) / det, (m.a * y - m.b * x) / det];
    }
    const round = v => +v.toFixed(4);
    /** Where the words themselves stand: a line often lies in a box as wide as the picture. */
    function wordsBox(el) { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return b.width && b.height ? b : el.getBoundingClientRect(); }
    function shape(el, v) { const g = isSvg(el) && GEOMETRY.test(el.tagName); return g && getComputedStyle(el).fill === 'none' ? 'line' : g ? 'shape' : null; }
    function ink(el, c) { for (const e of [el, ...el.querySelectorAll('*')]) if (isSvg(e)) css(e, 'fill', c); else { css(e, 'color', c); css(e, '-webkit-text-fill-color', c); } }
    function change(el, p, t) {
      const v = M.at(p, t), m = M.push(p, t, { start: 0, end: kit.duration, unit }), svg = isSvg(el);
      css(el, 'transition', 'none'); // otherwise the page would glide to the new look
      if (v.text !== undefined) { const kept = [...el.childNodes]; undo.push(() => el.replaceChildren(...kept)); write(el, v.text); }
      const cs = getComputedStyle(el), g = shape(el);
      if (v.color) ink(el, v.color);
      if (v.fill) { if (svg) css(el, g === 'line' ? 'stroke' : 'fill', v.fill); else { css(el, 'background-image', v.fill2 ? `linear-gradient(${v.angle ?? 90}deg, ${v.fill}, ${v.fill2})` : 'none'); css(el, 'background-color', v.fill); } }
      if (v.strokeColor) css(el, svg ? 'stroke' : 'border-color', v.strokeColor);
      if (v.stroke !== undefined) { css(el, svg ? 'stroke-width' : 'border-width', v.stroke + 'px'); if (!svg) css(el, 'border-style', v.stroke ? 'solid' : 'none'); }
      if (v.font) { const f = `"${v.font}", ${cs.fontFamily}`; for (const e of [el, ...el.querySelectorAll('*')]) css(e, 'font-family', f); }
      if (v.size) css(el, 'font-size', v.size + 'px'); if (v.weight) css(el, 'font-weight', v.weight); if (v.italic) css(el, 'font-style', 'italic'); if (v.align) css(el, 'text-align', v.align);
      if (v.spacing !== undefined) css(el, 'letter-spacing', v.spacing + 'px'); if (v.line) css(el, 'line-height', v.line);
      if (v.radius !== undefined) css(el, 'border-radius', v.radius + 'px'); if (v.w) css(el, 'width', v.w + 'px'); if (v.h) css(el, 'height', v.h + 'px');
      if (v.shadow) { const s = `0 ${round(v.shadow * .3)}px ${v.shadow}px ${v.shadowColor || '#000000'}`; if (svg) css(el, 'filter', `drop-shadow(${s})`); else css(el, kids(el) ? 'text-shadow' : 'box-shadow', s); }
      if (v.hide) css(el, 'opacity', '0'); else { const o = (v.opacity ?? 1) * m.o; if (o !== 1) css(el, 'opacity', round(+cs.opacity * o)); }
      const b = (v.blur || 0) + m.b; if (b > .01) css(el, 'filter', `${cs.filter === 'none' ? '' : cs.filter} blur(${round(b)}px)`);
      let crop = [v.cropT, v.cropR, v.cropB, v.cropL].map((q, i) => Math.max(q || 0, m.c[i]));
      if (m.d < 1) { if (g && el.getTotalLength) { const n = el.getTotalLength(); css(el, 'stroke-dasharray', `${round(n * m.d)} ${round(n + 1)}`); css(el, 'stroke-dashoffset', '0'); } else crop[1] = Math.max(crop[1], (1 - m.d) * 100); }
      if (crop.some(Boolean)) css(el, 'clip-path', `inset(${crop.map(q => round(q) + '%').join(' ')})`);
      const x = (v.x || 0) + m.x, y = (v.y || 0) + m.y, s = (v.scale ?? 1) * m.s, sx = s * (v.sx ?? 1) * m.sx, sy = s * (v.sy ?? 1) * m.sy, r = (v.rot || 0) + m.r, rx = v.rx || 0, ry = v.ry || 0;
      if (x || y || sx !== 1 || sy !== 1 || r || rx || ry) {
        if (cs.display === 'inline' && !svg) css(el, 'display', 'inline-block');
        const q = svg ? el.getBBox() : { x: 0, y: 0, width: el.offsetWidth ?? el.clientWidth, height: el.offsetHeight ?? el.clientHeight }, [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat), near = svg && cs.transformBox === 'fill-box';
        if (!svg && kids(el)) { const o = el.getBoundingClientRect(), b = wordsBox(el), kx = q.width / (o.width || 1), ky = q.height / (o.height || 1); q.x = (b.x - o.x) * kx; q.y = (b.y - o.y) * ky; q.width = b.width * kx; q.height = b.height * ky; }
        const cx = round((near ? 0 : q.x) + q.width * (v.ax ?? .5) - ox), cy = round((near ? 0 : q.y) + q.height * (v.ay ?? .5) - oy), [dx, dy] = toLocal(el, x, y), turn = sx !== 1 || sy !== 1 || r || rx || ry;
        css(el, 'transform', `translate(${round(dx)}px,${round(dy)}px) ${cs.transform === 'none' ? '' : cs.transform}` + (turn ? ` translate(${cx}px,${cy}px) ${rx || ry ? `perspective(1600px) rotateX(${rx}deg) rotateY(${ry}deg) ` : ''}rotate(${round(r)}deg) scale(${round(sx)},${round(sy)}) translate(${-cx}px,${-cy}px)` : ''));
      }
    }

    // ---- the person's own layers, above the page
    function build(l) {
      const el = document.createElement('div'); el.dataset.doomLayer = l.id; el.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;margin:0;box-sizing:border-box';
      if (l.type === 'image') { const im = document.createElement('img'); im.src = kit.url(l.image); im.style.cssText = 'display:block;width:100%;height:100%'; el.append(im); return { el, im, wait: im.decode().catch(() => 0) }; }
      if (l.type === 'group') return { el };
      if (l.type === 'text') {
        if (!l.each) { write(el, l.text); return { el, bits: [] }; }
        const bits = [], bit = s => { const b = document.createElement('span'); b.style.cssText = 'display:inline-block;white-space:pre'; b.textContent = s; bits.push(b); return b; };
        l.text.split('\n').forEach((line, i) => {
          if (i) el.append(document.createElement('br')); if (l.each === 'lines') { if (line) el.append(bit(line)); return; }
          for (const w of line.split(/(\s+)/)) if (!w.trim()) el.append(w); else if (l.each === 'words') el.append(bit(w)); else { const word = document.createElement('span'); word.style.cssText = 'display:inline-block;white-space:pre'; word.append(...[...new Intl.Segmenter().segment(w)].map(q => bit(q.segment))); el.append(word); }
        });
        return { el, bits };
      }
      const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path'), grad = document.createElementNS(SVG, 'linearGradient'), stops = [0, 1].map(o => { const s = document.createElementNS(SVG, 'stop'); s.setAttribute('offset', o); return s; });
      grad.id = 'doom-grad-' + l.id; grad.append(...stops); svg.style.cssText = 'display:block;overflow:visible'; path.setAttribute('pathLength', '1'); svg.append(grad, path); el.append(svg); return { el, svg, path, grad, stops };
    }
    const wake = l => JSON.stringify([l.type, l.text, l.each, l.image]);
    async function layers(t) {
      const list = edit?.layers || []; places = new Map();
      if (!list.length) { box?.remove(); box = null; drawn.clear(); return; }
      if (!box?.isConnected) { box = document.createElement('div'); box.id = 'doom-layers'; box.style.cssText = `position:absolute;left:0;top:0;width:${kit.width}px;height:${kit.height}px;z-index:2147483000;overflow:hidden;pointer-events:none;margin:0;text-align:left`; document.body.append(box); drawn.clear(); }
      const wait = [];
      for (const [id, d] of drawn) { const l = list.find(q => q.id === id); if (!l || wake(l) !== d.key) { d.el.remove(); drawn.delete(id); } }
      for (const l of list) { if (!drawn.has(l.id)) { const d = build(l); d.key = wake(l); drawn.set(l.id, d); if (d.wait) wait.push(d.wait); } }
      list.forEach((l, i) => { const el = drawn.get(l.id).el; if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
      await Promise.all(wait);
      const spot = new Map(); // where each layer's own zero is, its parents' moves included
      const world = l => {
        if (spot.has(l.id)) return spot.get(l.id);
        const v = M.at(l, t), m = M.push(l, t, { start: l.start, end: Math.min(l.end, kit.duration), unit }), up = l.parent && world(list.find(q => q.id === l.parent)), inside = l.each ? M.push({}, t) : m;
        const s = (v.scale ?? 1) * inside.s; let q = (up?.q || new DOMMatrix()).translate((v.x || 0) + inside.x, (v.y || 0) + inside.y);
        if (v.rx || v.ry) { const p = new DOMMatrix(); p.m34 = -1 / 1600; q = q.multiply(p).rotateAxisAngle(1, 0, 0, v.rx || 0).rotateAxisAngle(0, 1, 0, v.ry || 0); }
        q = q.rotate((v.rot || 0) + inside.r).scale(s * (v.sx ?? 1) * inside.sx, s * (v.sy ?? 1) * inside.sy);
        const on = t >= l.start - 1e-6 && t < l.end - 1e-6 && up?.on !== false, o = { v, m: inside, q, on: l.parent ? on : t >= l.start - 1e-6 && t < l.end - 1e-6, opacity: (v.opacity ?? 1) * inside.o * (up && up.group ? up.opacity : 1), group: l.type === 'group' };
        spot.set(l.id, o); return o;
      };
      for (const l of list) {
        const d = drawn.get(l.id), { v, m, q, on, opacity } = world(l), st = d.el.style; if (!on || v.hide) { st.display = 'none'; continue; }
        st.display = 'block'; st.opacity = opacity; let w = v.w, h = v.h, crop = [v.cropT, v.cropR, v.cropB, v.cropL].map((c, i) => Math.max(c || 0, m.c[i])), blur = (v.blur || 0) + m.b, filter = blur > .01 ? `blur(${round(blur)}px)` : '';
        const cast = v.shadow ? `0 ${round(v.shadow * .3)}px ${v.shadow}px ${v.shadowColor || '#000000'}` : '';
        if (l.type === 'text') {
          Object.assign(st, { font: `${v.italic ? 'italic ' : ''}${Math.round(v.weight ?? 700)} ${v.size ?? 90}px/${v.line ?? 1.1} "${v.font || 'Inter'}", sans-serif`, letterSpacing: (v.spacing || 0) + 'px', textAlign: v.align || 'center', whiteSpace: w ? 'pre-wrap' : 'pre', width: w ? w + 'px' : 'max-content', color: v.color || '#ffffff', textShadow: cast || 'none',
            webkitTextStroke: v.stroke ? `${v.stroke}px ${v.strokeColor || '#000000'}` : '', paintOrder: 'stroke fill', backgroundColor: v.fill || 'transparent', padding: v.fill ? '.25em .5em' : '0', borderRadius: (v.radius || 0) + 'px' });
          if (l.each) d.bits.forEach((b, i) => { const k = M.push(l, t, { start: l.start, end: Math.min(l.end, kit.duration), unit, i, n: d.bits.length }), sx = k.s * k.sx, sy = k.s * k.sy; b.style.opacity = round(k.o); b.style.transform = `translate(${round(k.x)}px,${round(k.y)}px) rotate(${round(k.r)}deg) scale(${round(sx)},${round(sy)})`; b.style.filter = k.b > .01 ? `blur(${round(k.b)}px)` : 'none'; const c = k.c.slice(); if (k.d < 1) c[1] = Math.max(c[1], (1 - k.d) * 100); b.style.clipPath = c.some(Boolean) ? `inset(${c.map(z => round(z) + '%').join(' ')})` : 'none'; });
          else if (m.d < 1) crop[1] = Math.max(crop[1], (1 - m.d) * 100);
          w = d.el.offsetWidth; h = d.el.offsetHeight;
        } else if (l.type === 'image') {
          w ??= 400; h ??= w * (d.im.naturalHeight / d.im.naturalWidth || 1); Object.assign(d.im.style, { objectFit: 'cover', borderRadius: (v.radius || 0) + 'px', boxShadow: cast || 'none', border: v.stroke ? `${v.stroke}px solid ${v.strokeColor || '#ffffff'}` : 'none', boxSizing: 'border-box' }); st.width = w + 'px'; st.height = h + 'px'; if (m.d < 1) crop[1] = Math.max(crop[1], (1 - m.d) * 100);
        } else if (l.type === 'group') { w = h = 0; }
        else {
          w ??= 300; h ??= l.type === 'line' ? 0 : 300; const open = l.type === 'line' || l.type === 'path' && !l.closed, thick = v.stroke ?? (open ? 10 : 0);
          d.svg.setAttribute('width', w); d.svg.setAttribute('height', h); st.width = w + 'px'; st.height = h + 'px'; d.path.setAttribute('d', M.outline({ ...v, w, h }));
          const first = v.fill || '#ff914d'; if (v.fill2) { const a = (v.angle ?? 90) * Math.PI / 180; const X = Math.sin(a) / 2, Y = -Math.cos(a) / 2; for (const [k, n] of [['x1', .5 - X], ['y1', .5 - Y], ['x2', .5 + X], ['y2', .5 + Y]]) d.grad.setAttribute(k, round(n)); d.stops[0].setAttribute('stop-color', first); d.stops[1].setAttribute('stop-color', v.fill2); }
          const a = v.trimA || 0, b = a + ((v.trimB ?? 1) - a) * (thick ? m.d : 1), whole = b - a > 1 - 1e-6; if (!thick && m.d < 1) crop[1] = Math.max(crop[1], (1 - m.d) * 100);
          Object.assign(d.path.style, { fill: open ? 'none' : v.fill2 ? `url(#${d.grad.id})` : v.fill || (thick ? 'none' : first), stroke: thick && b - a > 1e-6 ? v.strokeColor || (open ? first : '#ffffff') : 'none', strokeWidth: thick + 'px', strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: whole ? 'none' : `${round(b - a)} 2`, strokeDashoffset: whole ? '0' : String(-round(a)) });
          if (cast) filter += ` drop-shadow(${cast})`;
        }
        st.filter = filter || 'none'; st.clipPath = crop.some(Boolean) ? `inset(${crop.map(c => round(c) + '%').join(' ')})` : 'none';
        const at = q.translate(-(v.ax ?? .5) * w, -(v.ay ?? .5) * h); st.transform = at.toString();
        const pt = (x, y) => { const p = at.transformPoint(new DOMPoint(x, y)); return [round(p.x / p.w), round(p.y / p.w)]; }; places.set(l.id, { quad: [pt(0, 0), pt(w, 0), pt(w, h), pt(0, h)], w, h, at: [round(q.e), round(q.f)], opacity });
      }
    }
    async function apply(t) {
      if (!edit) return; for (const [ref, p] of Object.entries(edit.parts || {})) { const el = find(ref); if (!el) continue; if (p.image) await swap(el, p.image); change(el, p, t); }
      await layers(t);
    }

    // ---- what is where, for the editor
    const clear = c => !c || c === 'transparent' || /,\s*0\)$|\/\s*0\)$/.test(c);
    const seenOf = el => { let o = getComputedStyle(el).visibility === 'hidden' ? 0 : 1; for (let e = el; e && o; e = e.parentElement) { if (e.hasAttribute('data-doom-off')) return 0; o *= +getComputedStyle(e).opacity; } return o; };
    function kindOf(el, s) {
      if (el === kit.canvas) return null; const tag = el.tagName.toLowerCase(); if (tag === 'img' || tag === 'image') return 'image'; if (tag === 'video') return 'video'; if (tag === 'canvas' || tag === 'iframe') return 'drawing';
      if (swapped.has(el)) return 'image'; if (kids(el) || was.has(el) && flat(el.textContent)) return 'text'; if (tag === 'svg') return 'svg';
      if (isSvg(el)) return GEOMETRY.test(tag) && !(s.fill === 'none' && s.stroke === 'none') ? 'shape' : null;
      if (/url\(/.test(s.backgroundImage)) return 'image'; return !clear(s.backgroundColor) || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderBottomWidth) > 0 && s.borderTopStyle !== 'none' || s.boxShadow !== 'none' ? 'box' : null;
    }
    /** Letters a script cut a line into belong to that line; a small drawing made of paths is one thing. */
    function owner(el) {
      const mine = el.closest?.('[data-doom-layer]'); if (mine) return mine;
      if (el.tagName === 'tspan') el = el.closest('text') || el; let e = el; while (e && e !== document.body && !ids.has(e)) e = e.parentElement; if (e && e !== el && was.has(e)) return e;
      while (el.parentElement && el.parentElement !== document.body && !el.children.length && flat(el.textContent).length < 3 && flat(el.textContent) && !kids(el.parentElement) && el.parentElement.children.length > 1 && [...el.parentElement.children].every(c => !c.children.length && flat(c.textContent).length < 3)) el = el.parentElement;
      const svg = isSvg(el) && el.ownerSVGElement; if (svg && svg.getBoundingClientRect().width < kit.width * .25 && svg.querySelectorAll('path,rect,circle,ellipse,polygon,line').length < 40 && !svg.querySelector('text')) return svg; return el;
    }
    const nice = el => flat((el.id || (typeof el.className === 'string' ? el.className.split(/\s+/)[0] : el.getAttribute('class')?.split(/\s+/)[0]) || '').replace(/^hf-scene-\d+$/, '').replace(/[-_]+/g, ' ')), toHex = c => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? M.mix('#000000', '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join(''), 1) : null; };
    function info(el) {
      if (el.dataset?.doomLayer) { const id = el.dataset.doomLayer, l = edit.layers.find(q => q.id === id), p = places.get(id); return { ref: '#' + id, layer: true, kind: l.type, label: l.name || l.text || M.TYPES[l.type], seen: p ? p.opacity : 0, ...(p ? around(p.quad) : {}), ...p }; }
      const s = getComputedStyle(el), kind = kindOf(el, s), b = kind === 'text' && !isSvg(el) ? wordsBox(el) : el.getBoundingClientRect(), text = kind === 'text' ? flat(el.textContent) : '', ref = refOf(el), inner = kind === 'text' ? el.querySelector('*') : null, looks = inner && !kids(el) ? getComputedStyle(inner) : s;
      return { ref, kind, label: (text || nice(el) || ({ image: 'Picture', svg: 'Drawing', shape: 'Shape', box: 'Box', video: 'Footage', drawing: 'Live drawing' })[kind] || 'Group').slice(0, 60), text: text.slice(0, 2000), lines: el.innerText && /\n/.test(el.innerText.trim()) ? el.innerText.trim().slice(0, 2000) : undefined, was: was.get(el), x: round(b.x), y: round(b.y), w: round(b.width), h: round(b.height), seen: round(seenOf(el)), written: ids.has(el),
        style: { color: toHex(isSvg(el) ? s.fill : looks.webkitTextFillColor === 'rgba(0, 0, 0, 0)' ? null : looks.webkitTextFillColor), fill: isSvg(el) ? toHex(s.fill === 'none' ? s.stroke : s.fill) : clear(s.backgroundColor) ? null : toHex(s.backgroundColor), size: round(parseFloat(looks.fontSize)), weight: +looks.fontWeight || 400, font: looks.fontFamily.split(',')[0].replace(/["']/g, '').trim(), italic: looks.fontStyle === 'italic', align: s.textAlign, spacing: parseFloat(looks.letterSpacing) || 0, radius: parseFloat(s.borderRadius) || 0 } };
    }
    const around = q => { const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: round(Math.max(...xs) - x), h: round(Math.max(...ys) - y) }; };
    /** The things at a place of the picture, the topmost first; what fills the whole picture comes last. */
    function pick(x, y) {
      const s = document.createElement('style'); s.textContent = '*{pointer-events:auto!important}#doom-layers{pointer-events:none!important}'; document.head.append(s);
      let all; try { all = document.elementsFromPoint(x, y); } finally { s.remove(); }
      const out = []; for (const e of all) { if (e === document.body || e === document.documentElement || SILENT.test(e.tagName) || e.id === 'doom-layers') continue; const o = owner(e); if (out.includes(o) || !o.dataset?.doomLayer && !kindOf(o, getComputedStyle(o)) || seenOf(o) < .03) continue; out.push(o); }
      const big = e => { const b = e.getBoundingClientRect(); return b.width * b.height > kit.width * kit.height * .9; }, list = [...out.filter(e => !big(e)), ...out.filter(big)].slice(0, 12).map(info), up = []; // then the boxes around the first one
      for (let e = out.find(e => !big(e))?.parentElement; e && e !== document.body && up.length < 4; e = e.parentElement) if (!big(e) && e.id !== 'doom-layers' && !out.includes(e) && !isSvg(e)) up.push({ ...info(e), kind: 'group' });
      const inside = D.any ? D.pick(x, y) : null; if (!inside) return [...list, ...up]; // what a canvas shows stands in front of the canvas itself
      const whole = q => q.kind === 'drawing' || q.w * q.h > kit.width * kit.height * .9; const at = list.findIndex(q => q.kind === 'drawing'), front = (at < 0 ? list : list.slice(0, at)).filter(q => !whole(q));
      return [...front, ...inside.things, ...list.filter(q => !front.includes(q)), ...inside.big, ...up, ...inside.up]; // what lies behind the canvas comes after what it shows
    }
    function list() {
      const out = [], had = new Set();
      for (const e of document.body.querySelectorAll('*')) {
        if (out.length >= 200) break; if (SILENT.test(e.tagName) || e.closest('defs,#doom-layers')) continue; const o = owner(e); if (had.has(o)) continue; had.add(o);
        const s = getComputedStyle(o); if (!kindOf(o, s)) continue; const b = o.getBoundingClientRect(); if (b.width < 1 && b.height < 1 && !(was.get(o))) continue; out.push(info(o));
      }
      return [...out, ...(D.any ? D.list() : []), ...(edit?.layers || []).map(l => info(drawn.get(l.id)?.el || { dataset: { doomLayer: l.id } }))];
    }
    const one = ref => { if (ref[0] === '^' || ref[0] === '@') return D.one(ref); if (ref[0] === '#') return places.has(ref.slice(1)) ? info(drawn.get(ref.slice(1)).el) : null; const el = find(ref); return el ? info(el) : null; };
    return { mark, restore, apply, pick, list, one, seen: seenOf, set: e => { edit = e; D.set(e); }, get edit() { return edit; } };
  };
})(window);
