/* DOOM Composition Runtime: the side that runs inside the sandboxed frame, next to the composition's own code.
 * It puts the page on the Studio clock (Date, performance.now, requestAnimationFrame, Math.random, CSS and Web
 * Animations, GSAP, three.js mixers), gives the code its ctx, and answers the editor: init, frame, params, overrides.
 * The frame has an opaque origin and no network (see host.js), so nothing here is a secret or reaches the Studio page.
 */
(() => {
  'use strict';
  const C = window.DoomClock;
  const EPOCH = Date.UTC(2026, 0, 1);
  let T = 0;               // the composition's own time, in seconds
  let seed = 1;
  let comp = null;         // what the code passed to DOOM.composition
  let ctx = null;
  let built = null;        // resolves when DOOM.composition was called
  const waiting = [];      // ctx.ready() promises
  const mixers = [], timelines = [], uniforms = [], objects = new Map(), parameters = [];
  let overrides = {};
  let failure = null;

  // ---- the page on the Studio clock
  const RealDate = Date;
  class StudioDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(EPOCH + Math.round(T * 1000)); }
    static now() { return EPOCH + Math.round(T * 1000); }
  }
  window.Date = StudioDate;
  try { Object.defineProperty(performance, 'now', { value: () => T * 1000, configurable: true }); } catch (_) {}
  const frames = new Map(); let frameId = 0;
  const screenFrame = window.requestAnimationFrame.bind(window);
  const later = window.setTimeout.bind(window), every = window.setInterval.bind(window), forget = window.clearTimeout.bind(window);
  window.requestAnimationFrame = cb => { frames.set(++frameId, cb); return frameId; };
  window.cancelAnimationFrame = id => { frames.delete(id); };
  // Timers of a page that asked for it (DOOM.playForward): they ring when the film reaches their moment. Such a page cannot jump
  // back, so the editor loads it again for an earlier time, and a jump ahead plays every frame between.
  let plays = false, timerId = 1e9;
  const timers = new Map(), births = new WeakMap();
  function playForward() {
    if (plays) return; plays = true;
    const add = (f, ms, a, again) => { if (typeof f !== 'function') return 0; const d = Math.max(again ? .004 : 0, (+ms || 0) / 1000); timers.set(++timerId, { at: T + d, f, a, every: again ? d : 0 }); return timerId; };
    window.setTimeout = (f, ms, ...a) => add(f, ms, a, false); window.setInterval = (f, ms, ...a) => add(f, ms, a, true);
    window.clearTimeout = window.clearInterval = id => { if (!timers.delete(id)) forget(id); };
  }
  const soonest = () => { let best = null; for (const [id, q] of timers) if (!best || q.at < best.at - 1e-9) best = { id, at: q.at }; return best; };
  async function ring(id) {
    const q = timers.get(id); if (!q) return;
    if (q.every) q.at += q.every; else timers.delete(id);
    q.f(...q.a); await settle();
  }
  /** Everything that waits on a promise gets its turn. */
  const settle = () => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
  /** The browser's next own frame, where it tells the page that a movement has ended. It may not come for a page that is out of sight. */
  const screen = ms => new Promise(ok => { const limit = later(ok, ms); screenFrame(() => { forget(limit); later(ok, 0); }); });
  const settleAnimations = () => { for (const a of document.getAnimations()) if (!births.has(a)) { births.set(a, T); a.pause(); } };
  /** From the last moment shown to t: every timer at its time, and the frames between. */
  async function advance(t) {
    const fps = ctx?.fps || 30;
    for (let guard = 0; ; guard++) {
      if (guard > 500000) throw Error('The timers of this page never come to rest.');
      const frame = Math.floor(T * fps + 1e-6) / fps + 1 / fps, next = soonest();
      if (next && next.at <= Math.min(frame, t) + 1e-9) { T = Math.max(T, next.at); window.gsap?.updateRoot(T); await ring(next.id); settleAnimations(); continue; }
      if (frame >= t - 1e-6) return;
      T = frame; window.gsap?.updateRoot(T); if (moveAnimations()) await screen(60);
      const due = [...frames.values()]; frames.clear(); for (const cb of due) cb(T * 1000);
      await settle(); settleAnimations();
    }
  }
  function moveAnimations() {
    let ended = false;
    for (const a of document.getAnimations()) {
      if (plays && a.playState === 'finished') continue;
      const at = (T - (births.get(a) || 0)) * 1000, end = plays && a.effect ? a.effect.getComputedTiming().endTime : Infinity;
      if (at >= end) { a.finish(); ended = true; } // the page hears animationend or transitionend
      else { a.pause(); a.currentTime = at; }
    }
    return ended;
  }
  let rnd = C.seeded(1);
  Math.random = () => rnd();
  // WebGL must keep its picture until it is copied out, whatever the code asked for.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (/^(webgl2?|experimental-webgl)$/.test(type)) options = { ...options, preserveDrawingBuffer: true };
    return getContext.call(this, type, options);
  };
  // Footage in a page stands still and is moved frame by frame, whatever the page asks for.
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  if (window.gsap) { // the Studio, not the screen's refresh, moves GSAP's root timeline
    gsap.ticker.remove(gsap.updateRoot);
    gsap.ticker.lagSmoothing(0);
    gsap.defaults({ lazy: false }); // else a tween's first values arrive after onUpdate has drawn the frame, and a jump shows the old picture
  }

  // ---- talking to the editor
  const channel = new MessageChannel();
  const send = channel.port1.postMessage.bind(channel.port1);
  const lineOffset = () => +(document.documentElement.dataset.sourceLine || 0);
  function report(e, where) {
    const line = e && (e.lineno || (/:(\d+):\d+\)?\s*$/m.exec(e.stack || '') || [])[1]);
    const msg = String((e && (e.message || e.reason?.message)) || e || 'Unknown error').slice(0, 500);
    failure = { message: msg, line: line ? Math.max(1, +line - lineOffset()) : null, where: where || 'running' };
    send({ type: 'error', error: failure });
    if (where === 'loading') loadFailed(Error(msg));
  }
  window.addEventListener('error', e => report({ message: e.message, lineno: e.lineno }, 'loading'));
  window.addEventListener('unhandledrejection', e => report(e.reason || e, 'running'));

  // ---- what the code calls
  let defined, loadFailed;
  built = new Promise((r, no) => { defined = r; loadFailed = no; });
  built.catch(() => {});
  window.DOOM = {
    composition(def) {
      if (comp) throw Error('DOOM.composition was called twice.');
      if (!def || typeof def !== 'object') throw Error('DOOM.composition needs an object with setup, seek and render.');
      comp = def; defined();
    },
    clock: C, playForward,
    wait: ms => new Promise(ok => later(ok, ms)),
    /** While the page is still being built: let the next timer go, without moving the film. */
    /** A page that puts its elements in by itself says when they stand, before its scripts run. */
    mark: () => stage?.mark(),
    ringNext: () => { const n = soonest(); return n ? ring(n.id) : null; },
    openPage,
  };

  function makeCtx(m, assets) {
    const canvas = document.createElement('canvas');
    canvas.width = m.width; canvas.height = m.height;
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${m.width}px;height:${m.height}px`;
    document.body.prepend(canvas);
    const params = {};
    return {
      canvas, width: m.width, height: m.height, fps: m.fps, duration: m.duration, params, seed: m.seed,
      time: 0, speech:null, hasSpeaker:!!m.hasSpeaker,
      asset(name) {
        const a = assets[name];
        if (!a) throw Error(`There is no asset called "${name}". Give it in the clip's "assets".`);
        return a;
      },
      random(key) { return C.randomAt(seed, key); },
      mixer(m) { if (!m || typeof m.setTime !== 'function') throw Error('ctx.mixer needs a THREE.AnimationMixer.'); mixers.push(m); return m; },
      timeline(tl) { if (!tl || typeof tl.seek !== 'function') throw Error('ctx.timeline needs a GSAP timeline.'); tl.pause(); timelines.push(tl); return tl; },
      removeTimeline(tl) { const i=timelines.indexOf(tl); if(i>=0) timelines.splice(i,1); },
      uniform(u, fn) { if (!u || typeof fn !== 'function') throw Error('ctx.uniform needs a uniform and a function of t.'); uniforms.push([u, fn]); return u; },
      ready(p) { waiting.push(Promise.resolve(p)); return p; },
      simulation(o) { return C.simulation(o); },
      loadFont(family, file, descriptors = {}) { // a font from the Studio's /fonts/ folder, for canvas text
        if (!/^[\w .\[\],-]{1,80}\.(ttf|otf|woff2?)$/.test(file || '')) throw Error('loadFont needs a file name from the Studio fonts, such as "Inter[opsz,wght].ttf".');
        const face = new FontFace(family, `url("${document.documentElement.dataset.studio}/fonts/${encodeURIComponent(file)}")`, descriptors);
        document.fonts.add(face); waiting.push(face.load());
        if (m.capture === 'dom') waiting.push(hold(fonts + encodeURIComponent(file)).then(d => { faces.push(`@font-face{font-family:"${family.replace(/["\\]/g, '')}";src:url("${d}");font-weight:${descriptors.weight || 'normal'};font-style:${descriptors.style || 'normal'}${descriptors.stretch ? `;font-stretch:${descriptors.stretch}` : ''}${descriptors.unicodeRange ? `;unicode-range:${descriptors.unicodeRange}` : ''}}`); }));
        return face;
      },
      registerParameter(p) {
        const q = window.DoomCompositionManifest.cleanParameter(p);
        if (!q) throw Error('registerParameter needs an id made of letters, digits, - and _.');
        const at = parameters.findIndex(x => x.id === q.id);
        if (at >= 0) parameters[at] = q; else parameters.push(q);
        if (!(q.id in params)) params[q.id] = q.default;
        return params[q.id];
      },
      registerObject(o) {
        if (!o || !DoomCompositionManifest.validId(o.id) || !o.object) throw Error('registerObject needs {id, object}.');
        objects.set(o.id, { id: o.id, object: o.object, label: String(o.label || o.id).slice(0, 60), editable: { position: true, rotation: true, scale: true, visible: true, color: false, ...o.editable } });
        return o.object;
      },
    };
  }


  // ---- the page itself as the picture (capture: "dom")
  // The page is written into an SVG as text and drawn as an image. It must be a data: address with everything inside it
  // (fonts, pictures): then the browser treats the picture as our own and lets it leave the frame. blob: would not.
  const held = new Map();        // address in the page -> data: address
  const faces = [];              // @font-face rules of fonts loaded with ctx.loadFont
  const toData = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const fonts = `${document.documentElement.dataset.studio}/fonts/`;
  const hold = async (url) => { if (!held.has(url)) { const r = await fetch(url); if (!r.ok) throw Error(`The font ${url} could not be read.`); held.set(url, await toData(await r.blob())); } return held.get(url); };
  const swap = text => /asset:|blob:|\/fonts\//.test(text) ? text.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, u) => { const d = held.get(new URL(u, fonts).href) || held.get(u); return d ? `url("${d}")` : all; }) : text;
  let named = {};                // asset or file name -> blob: address
  window.DOOM.file = name => { if (!Object.hasOwn(named, name)) throw Error(`There is no asset or file called "${name}".`); return named[name]; };
  /** asset:name in the page's html and css becomes the real address. */
  const put = window.DOOM.link = s => s.replace(/asset:([\w@./-]+)/g, (all, n) => Object.hasOwn(named, n) ? named[n] : all);
  function openAssets() {
    for (const el of document.querySelectorAll('*')) {
      if (el.tagName === 'SCRIPT') continue;
      if (el.tagName === 'STYLE') { if (el.textContent.includes('asset:')) el.textContent = put(el.textContent); continue; }
      for (const a of [...el.attributes]) if (a.value.includes('asset:')) el.setAttribute(a.name, put(a.value));
    }
  }
  async function preparePage() {
    const bad = document.body.querySelector('iframe:not([data-doom-page]),object,embed');
    if (bad) throw Error(`A <${bad.tagName.toLowerCase()}> cannot be drawn from a page. Put footage on the timeline as its own clip.`);
    for (const f of [...document.styleSheets].flatMap(s => [...s.cssRules])) if (f.type === CSSRule.FONT_FACE_RULE)
      for (const [, , u] of f.cssText.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) { const at = new URL(u, fonts).href; if (at.startsWith(fonts)) await hold(at); }
  }
  const sheetText = new WeakMap();
  /** Fonts the page declares but never draws with stay out of the picture: each one would be read again on every frame. */
  const plain = s => String(s).replace(/["']/g, '').toLowerCase(), kind = (family, weight, style) => [plain(family), ({ normal: '400', bold: '700' })[weight] || weight || '400', style || 'normal'].join('|');
  const drawnFonts = () => new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => kind(f.family, f.weight, f.style)));
  const wanted = (rule, used) => rule.type !== CSSRule.FONT_FACE_RULE || used.has(kind(rule.style.getPropertyValue('font-family'), rule.style.getPropertyValue('font-weight'), rule.style.getPropertyValue('font-style')));
  function pageCss() {
    let out = faces.join('\n'); const used = drawnFonts();
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
      const n = s.cssRules.length, was = sheetText.get(s);
      if (!was || was.n !== n || was.used !== used.size || s.ownerNode?.dataset?.live) sheetText.set(s, { n, used: used.size, text: swap([...s.cssRules].filter(q => wanted(q, used)).map(r => r.cssText).join('\n')) });
      out += '\n' + sheetText.get(s).text;
    }
    return out;
  }
  /** Running CSS and Web Animations hold their value in the browser, not in the markup: write it down. */
  function bakeAnimations(pairs) {
    let rules = '', n = 0;
    for (const a of document.getAnimations()) {
      const e = a.effect, el = e?.target; if (!el) continue;
      const copy = pairs.get(el); if (!copy) continue;
      const now = getComputedStyle(el, e.pseudoElement || undefined), props = new Set(e.getKeyframes().flatMap(k => Object.keys(k)));
      for (const k of ['offset', 'computedOffset', 'easing', 'composite']) props.delete(k);
      const css = [...props].map(p => p === 'cssOffset' ? 'offset' : p.startsWith('--') ? p : p.replace(/[A-Z]/g, c => '-' + c.toLowerCase())).map(p => [p, now.getPropertyValue(p)]);
      if (e.pseudoElement) { const id = `p${n++}`; copy.setAttribute('data-doom-p', `${copy.getAttribute('data-doom-p') || ''} ${id}`); rules += `[data-doom-p~="${id}"]${e.pseudoElement}{${css.map(([p, v]) => `${p}:${v}!important`).join(';')}}\n`; }
      else for (const [p, v] of css) copy.style.setProperty(p, v, 'important');
    }
    return rules;
  }
  const footage = document.createElement('canvas');
  function stillOf(v) { footage.width = v.videoWidth; footage.height = v.videoHeight; footage.getContext('2d').drawImage(v, 0, 0); return footage.toDataURL('image/jpeg', .95); }
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const out = document.createElement('canvas');
  let glassy = false;
  const look = s => s.backdropFilter && s.backdropFilter !== 'none';
  /** Glass: a copied page has no backdrop-filter. So what lies behind each pane is drawn first, filtered, and put in as its lowest background. */
  async function picturePage() {
    if (!glassy) return paint();
    const panes = new Map(), w = ctx.width, h = ctx.height;
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el); if (!look(style) || style.visibility === 'hidden' || el.closest('[data-doom-off]')) continue;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= w || r.top >= h) continue;
      const above = new Set([el]);
      for (const e of document.querySelectorAll('body *')) { // what is painted over the pane is not behind it: asked at the middle of where the two meet
        if (e === el || e.contains(el) || el.contains(e)) continue;
        const q = e.getBoundingClientRect(), x0 = Math.max(q.left, r.left, 0), x1 = Math.min(q.right, r.right, w), y0 = Math.max(q.top, r.top, 0), y1 = Math.min(q.bottom, r.bottom, h); if (x1 - x0 < .5 || y1 - y0 < .5) continue;
        const stack = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2), i = stack.indexOf(e), j = stack.indexOf(el); if (i >= 0 && i < j) above.add(e);
      }
      const behind = await paint(above, panes), W = Math.ceil(r.width), H = Math.ceil(r.height), pane = document.createElement('canvas'), wide = document.createElement('canvas');
      pane.width = W; pane.height = H; wide.width = W * 3; wide.height = H * 3;
      const cut = document.createElement('canvas'); cut.width = W; cut.height = H; cut.getContext('2d').drawImage(behind, -r.left, -r.top);
      const g = wide.getContext('2d'); // the browser mirrors the picture at the edges of the pane before it blurs
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { g.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, W * (i + 1) + (i ? W : 0), H * (j + 1) + (j ? H : 0)); g.drawImage(cut, 0, 0); }
      const q = pane.getContext('2d'), size = el.offsetWidth ? r.width / el.offsetWidth : 1;
      q.filter = style.backdropFilter.replace(/blur\(([\d.]+)px\)/g, (all, n) => `blur(${n * size}px)`); q.drawImage(wide, -W, -H);
      panes.set(el, pane.toDataURL());
    }
    return paint(null, panes);
  }
  async function paint(hide = null, panes = null) {
    const w = ctx.width, h = ctx.height, body = document.body.cloneNode(true), pairs = new Map(), a = document.body.querySelectorAll('*'), b = body.querySelectorAll('*');
    a.forEach((el, i) => pairs.set(el, b[i])); pairs.set(document.body, body);
    let rules = bakeAnimations(pairs);
    for (const [el, copy] of pairs) {
      if (el === ctx.canvas || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.hasAttribute('data-doom-off')) { copy.remove(); continue; }
      if (el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement) {
        if (el.closest('[data-doom-off]')) continue;
        if (el instanceof HTMLVideoElement && el.readyState < 2) { copy.remove(); continue; }
        const img = document.createElement('img'); for (const at of copy.attributes) if (!/^(width|height)$/.test(at.name)) img.setAttribute(at.name, at.value);
        if (!img.style.width) { const s = getComputedStyle(el); img.style.width = s.width; img.style.height = s.height; }
        if (el instanceof HTMLVideoElement) { const s = getComputedStyle(el); img.style.objectFit = s.objectFit; img.style.objectPosition = s.objectPosition; }
        img.src = el instanceof HTMLVideoElement ? stillOf(el) : el.toDataURL(); copy.replaceWith(img); continue;
      }
      if (hide?.has(el)) copy.style.setProperty('opacity', '0', 'important');
      if (panes?.has(el)) {
        const s = getComputedStyle(el), own = s.backgroundImage === 'none' ? [] : [s], list = (k, last) => [...own.map(o => o[k]), last, last].join(', ');
        const layers = [...own.map(o => swap(o.backgroundImage)), `linear-gradient(${s.backgroundColor}, ${s.backgroundColor})`, `url("${panes.get(el)}")`];
        for (const [k, v] of Object.entries({ 'background-image': layers.join(', '), 'background-size': list('backgroundSize', '100% 100%'), 'background-position': list('backgroundPosition', '0 0'), 'background-repeat': list('backgroundRepeat', 'no-repeat'),
          'background-origin': list('backgroundOrigin', 'border-box'), 'background-clip': list('backgroundClip', 'border-box'), 'background-color': 'transparent' })) copy.style.setProperty(k, v, 'important');
      }
      if (el instanceof HTMLIFrameElement) {
        const img = document.createElement('img'), q = pages.find(x => x.el === el), s = getComputedStyle(el); for (const at of copy.attributes) if (!/^(srcdoc|src)$/.test(at.name)) img.setAttribute(at.name, at.value);
        img.style.width = s.width; img.style.height = s.height; img.style.border = s.border; img.style.boxSizing = s.boxSizing; if (q?.picture) img.src = q.picture; copy.replaceWith(img); continue;
      }
      if (el instanceof HTMLImageElement) { const d = held.get(el.currentSrc || el.src); if (d) { copy.setAttribute('src', d); copy.removeAttribute('srcset'); } }
      else if (el.namespaceURI !== XHTML) for (const k of ['href', 'xlink:href']) { const d = held.get(el.getAttribute(k)); if (d) copy.setAttribute(k, d); }
      if (el instanceof HTMLInputElement) copy.setAttribute('value', el.value);
      const st = copy.getAttribute('style'); if (st && /url\(/.test(st)) copy.setAttribute('style', swap(st));
    }
    const talk = document.createTreeWalker(body, NodeFilter.SHOW_COMMENT), said = []; while (talk.nextNode()) said.push(talk.currentNode); for (const c of said) c.remove(); // a comment with -- in it is not allowed in an SVG
    const html = document.createElementNS(XHTML, 'html'); for (const at of document.documentElement.attributes) if (!/^data-(studio|source-line)$/.test(at.name)) html.setAttribute(at.name, at.value);
    html.append(body);
    const css = `${pageCss()}\n${rules}*,*::before,*::after{animation:none!important;transition:none!important}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><style>${esc(css)}</style><foreignObject x="0" y="0" width="${w}" height="${h}">${new XMLSerializer().serializeToString(html)}</foreignObject></svg>`;
    // Only these characters break a data: address. Escaping the rest would triple the pictures inside it.
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + svg.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[%#\r\n\t]|[^\x20-\x7e]+/g, encodeURIComponent);
    try { await img.decode(); } catch (_) { throw Error('The browser could not draw this page. Look for broken HTML or a picture that is not in "assets".'); }
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    const g = out.getContext('2d'); g.clearRect(0, 0, w, h); g.drawImage(ctx.canvas, 0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    return out;
  }

  // ---- HTML drawn into a canvas (ctx.drawElementImage). Browsers have it only behind a switch, under changing rules, and draw it
  // after the frame is done; so the Studio always uses its own: a picture of the element is made between two drawings, and the scene draws again when that picture has changed.
  const shots = new Map(); // element -> {w, h, key, img}
  {
    CanvasRenderingContext2D.prototype.drawElementImage = function (el, x, y, w, h) { const r = shots.get(el) || {}; w ??= r.w || el.offsetWidth || this.canvas.width; h ??= r.h || el.offsetHeight || this.canvas.height; shots.set(el, { ...r, w, h }); if (r.img) this.drawImage(r.img, x, y, w, h); };
    Object.defineProperty(HTMLCanvasElement.prototype, 'layoutSubtree', { configurable: true, get() { return this.hasAttribute('layoutsubtree'); }, set(v) { this.toggleAttribute('layoutsubtree', !!v); } });
    const sizeOf = el => { const s = getComputedStyle(el), c = el.closest('canvas'); return { w: el.offsetWidth || parseFloat(s.width) || c?.width || ctx.width, h: el.offsetHeight || parseFloat(s.height) || c?.height || ctx.height }; };
    // The same for a WebGL texture: it is filled as soon as the picture is there, also when the scene asks only once.
    if (window.WebGL2RenderingContext) for (const G of [WebGLRenderingContext, WebGL2RenderingContext]) G.prototype.texElementImage2D = function (...a) {
      const el = a.pop(), r = { ...sizeOf(el), ...shots.get(el) }, one = { gl: this, a, tex: this.getParameter(this.TEXTURE_BINDING_2D), flip: this.getParameter(this.UNPACK_FLIP_Y_WEBGL) };
      r.fills = [...(r.fills || []).filter(f => f.tex !== one.tex), one]; shots.set(el, r); if (r.img) fill(one, r.img);
    };
    HTMLCanvasElement.prototype.requestPaint = function () { asking.add(this); later(paints, 0); };
  }
  const asking = new Set(), paints = () => { const now = [...asking]; asking.clear(); for (const c of now) try { c.onpaint?.(new Event('paint')); } catch (e) { report(e, 'running'); } }; // canvases that asked to be painted: done before the frame is taken
  function fill({ gl, a, tex, flip }, img) { // see-through colours arrive multiplied, as the browser paints them
    const was = [gl.getParameter(gl.TEXTURE_BINDING_2D), gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL)];
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(...a, img);
    gl.bindTexture(gl.TEXTURE_2D, was[0]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, was[1]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, was[2]);
  }
  async function snapshot(el, w, h) {
    const copy = el.cloneNode(true), a = [el, ...el.querySelectorAll('*')], b = [copy, ...copy.querySelectorAll('*')];
    a.forEach((e, i) => {
      const c = b[i]; if (e instanceof HTMLCanvasElement) { const im = document.createElement('img'); for (const at of c.attributes) if (!/^(width|height)$/.test(at.name)) im.setAttribute(at.name, at.value); im.src = e.toDataURL(); c.replaceWith(im); return; }
      if (e instanceof HTMLImageElement) { const d = held.get(e.currentSrc || e.src); if (d) { c.setAttribute('src', d); c.removeAttribute('srcset'); } } const st = c.getAttribute('style'); if (st && /url\(/.test(st)) c.setAttribute('style', swap(st));
    });
    let top = copy; for (let e = el.parentElement; e; e = e.parentElement) { const s = document.createElement(e instanceof HTMLCanvasElement ? 'div' : e.tagName); for (const at of e.attributes) if (!/^(width|height|hidden|layoutsubtree|data-(studio|source-line))$/.test(at.name)) s.setAttribute(at.name, at.value); s.style.setProperty('display', 'contents', 'important'); s.append(top); top = s; } // rules such as "#screen .row" still find their way
    const svg = `<svg xmlns="${'http://www.w3.org/2000/svg'}" width="${w}" height="${h}"><style>${esc(pageCss() + '\n*,*::before,*::after{animation:none!important;transition:none!important}')}</style><foreignObject x="0" y="0" width="${w}" height="${h}">${new XMLSerializer().serializeToString(top)}</foreignObject></svg>`;
    return svg.replace(/<!--[\s\S]*?-->/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  }
  /** New pictures of the elements the scene draws into canvases. True when one has changed. */
  async function takeShots() {
    let changed = false; await Promise.all([...shots].map(async ([el, r]) => { const key = await snapshot(el, r.w, r.h); if (key === r.key) return; const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + key.replace(/[%#\r\n\t]|[^\x20-\x7e]+/g, encodeURIComponent); try { await img.decode(); } catch (_) { return; } shots.set(el, { ...shots.get(el), key, img }); for (const f of r.fills || []) fill(f, img); changed = true; })); return changed;
  }

  // ---- moving everything to time t
  // Undo an override before the next seek/update, including properties set only once in setup.
  const restores = []; let stage = null; // stage: what the person changed on the page and laid over it (stage.js)
  function restore() { stage?.restore(); while (restores.length) restores.pop()(); }
  function applyOverrides() {
    for (const [id, o] of Object.entries(overrides)) {
      const r = objects.get(id); if (!r) continue;
      const obj = r.object, e = r.editable;
      for (const k of ['position','rotation','scale']) {
        if (o[k] && e[k] && obj[k]?.clone && obj[k]?.copy) {
          const previous = obj[k].clone();
          restores.push(() => obj[k].copy(previous));
        }
      }
      if (typeof o.visible === 'boolean' && e.visible && 'visible' in obj) {
        const previous = obj.visible;
        restores.push(() => {obj.visible=previous;});
      }
      if (o.color && e.color) {
        for (const mat of [].concat(obj.material || [])) if (mat.color?.clone) {
          const previous=mat.color.clone();
          restores.push(() => mat.color.copy(previous));
        }
        if(obj.style){const previous=obj.style.color;restores.push(()=>{obj.style.color=previous;});}
      }
      if (o.position && e.position && obj.position?.set) obj.position.set(...o.position);
      if (o.rotation && e.rotation && obj.rotation?.set) obj.rotation.set(...o.rotation);
      if (o.scale && e.scale && obj.scale?.set) obj.scale.set(...o.scale);
      if (typeof o.visible === 'boolean' && e.visible && 'visible' in obj) obj.visible = o.visible;
      if (o.color && e.color) { const mats = [].concat(obj.material || []); for (const mat of mats) mat.color?.set?.(o.color); if (obj.style) obj.style.color = o.color; }
    }
  }
  /** Wait for a video; the events say when to look, the timer looks in case an event came and went. */
  const until = (v, ok, ms) => new Promise((go, no) => {
    const on = ['loadeddata', 'canplay', 'seeked', 'error']; let look, limit;
    const end = e => { forget(look); forget(limit); on.forEach(x => v.removeEventListener(x, check)); e ? no(Error(e)) : go(); };
    const check = () => { if (v.error) end('A video in the page could not be read.'); else if (ok()) end(); };
    on.forEach(x => v.addEventListener(x, check)); look = every(check, 20); limit = later(() => end('A video in the page did not answer in time.'), ms); check();
  });
  async function openFootage() {
    for (const v of document.querySelectorAll('video')) { v.autoplay = false; v.pause(); v.muted = true; v.preload = 'auto'; }
    await Promise.all([...document.querySelectorAll('video')].filter(v => v.currentSrc || v.src || v.querySelector('source')).map(v => until(v, () => v.readyState >= 2, 30000)));
  }
  /** Every video on the page to its own time: the page's, unless the code set video.doomTime. */
  async function seekFootage(t) {
    await Promise.all([...document.querySelectorAll('video')].map(async v => {
      if (v.readyState < 1 || v.closest('[data-doom-off]')) return;
      let want = Math.max(0, v.doomTime ?? t); if (v.loop && v.duration) want %= v.duration;
      want = Math.min(want + .001, Math.max(0, v.duration - .001));
      if (Math.abs(v.currentTime - want) <= .0005 && !posing) return until(v, () => !v.seeking && v.readyState >= 2, 15000);
      // For a photograph "seeked" is too early: the new picture still has to reach the screen, and the browser says when it has.
      const box = posing && v.getBoundingClientRect(), seen = box && box.width > 0 && box.height > 0 && getComputedStyle(v).visibility !== 'hidden';
      const shown = seen && new Promise(ok => { const limit = later(ok, 500); v.requestVideoFrameCallback(() => { forget(limit); ok(); }); });
      v.currentTime = want;
      await until(v, () => !v.seeking && v.readyState >= 2, 15000);
      await shown;
    }));
  }
  async function seek(t) {
    await moveTo(t); if (!shots.size || !await takeShots()) return;
    await elsewhere(t); await moveTo(t); // with the new pictures
  }
  /** Another moment first: a scene may not draw twice for the same one. ctx.again: then come to it as after a jump, so that the frame is the same. */
  async function elsewhere(t) { await moveTo(plays || t < .02 ? t + 1e-3 : t - .01); ctx.again = true; }
  async function moveTo(t) {
    if (window.DoomDrawn.takeMoved()) await elsewhere(t);
    restore(); window.DoomDrawn.time(t);
    if (plays && t > T) await advance(t);
    T = t; ctx.time = t;
    moveAnimations();
    if (window.gsap) gsap.updateRoot(t);
    for (const tl of timelines) tl.seek(t, false);
    for (const m of mixers) m.setTime(t);
    for (const [u, fn] of uniforms) u.value = fn(t);
    if (comp.seek) await comp.seek(t, ctx);
    ctx.again = false;
    const pending = [...frames.values()]; frames.clear();
    for (const cb of pending) cb(t * 1000);
    applyOverrides();
    await stage?.apply(t);
    if (comp.render) await comp.render(ctx);
    paints();
    await seekFootage(t);
    if (plays) settleAnimations();
    await Promise.all(pages.map(async q => {
      const b = q.el.getBoundingClientRect(), seen = b.width > 0 && b.height > 0 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight && !q.el.closest('[data-doom-off]') && getComputedStyle(q.el).visibility !== 'hidden';
      if (!seen && !plays) return; // out of sight there is nothing to draw
      const d = await q.ask({ type: seen ? mode : 'seek', t: Math.max(0, q.el.doomTime ?? t), speech: null });
      if (d.bitmap) { footage.width = d.bitmap.width; footage.height = d.bitmap.height; footage.getContext('2d').drawImage(d.bitmap, 0, 0); d.bitmap.close(); q.picture = footage.toDataURL(); }
    }));
  }

  // ---- a page inside the page (<iframe>): its own composition, on the same clock
  const pages = []; let mode = 'seek';
  async function openPage(el, m) {
    const M = window.DoomCompositionManifest, wrong = [], files = manifest.files || {}, given = {};
    const child = M.clean({ ...m, width: el.clientWidth || 300, height: el.clientHeight || 150, files: Object.fromEntries(m.fileNames.map(n => [n, files[n]])) }, { say: w => wrong.push(w) });
    if (wrong.length) throw Error('The page in an <iframe>: ' + wrong.join(' '));
    for (const n of m.assetNames) { const a = ctx.asset(n); given[n] = { bytes: a.bytes, type: a.type, name: a.name }; }
    Object.assign(child, { fps: ctx.fps, duration: ctx.duration });
    const port = await new Promise((ok, no) => {
      const limit = later(() => no(Error('The page in an <iframe> did not start.')), 30000);
      window.addEventListener('message', function on(e) { if (e.data?.type !== 'composition-port' || e.source !== el.contentWindow) return; window.removeEventListener('message', on); forget(limit); ok(e.ports[0]); });
      el.removeAttribute('src'); el.removeAttribute('sandbox'); el.srcdoc = M.page(child, document.documentElement.dataset.studio);
    });
    const open = new Map(); let n = 0, ready, failed;
    const said = new Promise((ok, no) => { ready = ok; failed = no; });
    port.onmessage = ({ data: d }) => {
      if (d.type === 'ready') return ready(d);
      const bad = d.type === 'error' || d.type === 'failed' ? Error('In an <iframe>: ' + d.error.message) : null;
      if (bad) { failed(bad); for (const q of open.values()) q.no(bad); open.clear(); return; }
      open.get(d.req)?.ok(d); open.delete(d.req);
    };
    port.postMessage({ type: 'init', manifest: child, params: {}, overrides: {}, assets: given });
    await said;
    pages.push({ el, ask: msg => new Promise((ok, no) => { open.set(++n, { ok, no }); port.postMessage({ ...msg, req: n }); }) });
  }

  let manifest = null;
  const pictures = {}, lettering = new Set();
  /** Fonts of changed texts and own layers. */
  function loadFonts(list) { for (const [family, file, d] of list || []) if (!lettering.has(family + file)) { lettering.add(family + file); ctx.loadFont(family, file, d); } }
  async function init(msg) {
    manifest = msg.manifest;
    seed = manifest.seed; rnd = C.seeded(seed);
    overrides = msg.overrides || {};
    const assets = {};
    for (const [name, a] of Object.entries(msg.assets || {})) {
      const blob = new Blob([a.bytes], { type: a.type || 'application/octet-stream' });
      assets[name] = { url: URL.createObjectURL(blob), bytes: a.bytes, type: a.type, name: a.name };
    }
    named = Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, a.url]));
    for (const [name, d] of Object.entries(manifest.files || {})) { const b = await (await fetch(d)).blob(); named[name] = URL.createObjectURL(b); held.set(named[name], d); }
    if (manifest.capture === 'dom') await Promise.all(Object.values(assets).filter(a => !/^(video|audio)\//.test(a.type)).map(async a => held.set(a.url, await toData(new Blob([a.bytes], { type: a.type })))));
    openAssets();
    ctx = makeCtx(manifest, assets);
    for (const [id, a] of Object.entries(msg.pictures || {})) { const b = new Blob([a.bytes], { type: a.type || 'image/png' }), url = pictures[id] = URL.createObjectURL(b); held.set(url, await toData(b)); }
    stage = window.DoomStage({ width: ctx.width, height: ctx.height, duration: ctx.duration, canvas: ctx.canvas, url: id => pictures[id] || '' });
    const skins = {}; for (const [id, url] of Object.entries(pictures)) { const im = skins[id] = new Image(); im.src = url; await im.decode().catch(() => 0); }
    window.DoomDrawn.start({ width: ctx.width, height: ctx.height, duration: ctx.duration, seen: stage.seen, image: id => skins[id], nameOf: u => Object.keys(named).find(n => named[n] === u) || '' });
    stage.set(msg.edit || null); loadFonts(msg.fonts); if ((msg.fonts || []).length && Object.keys(msg.edit?.parts || {}).some(r => r[0] === '^')) await Promise.all(waiting).catch(() => 0); // canvas words are drawn once: their font has to be there if (manifest.capture === 'dom') stage.mark();
    if (failure) throw Error(failure.message);
    const timeout = new Promise((_, no) => later(() => no(Error('The code never called DOOM.composition({...}).')), 15000));
    await Promise.race([built, timeout]);
    Object.assign(ctx.params, msg.params || {});
    if (comp.setup) await comp.setup(ctx);
    Object.assign(ctx.params, msg.params || {}); // what the project set wins over what setup registered
    await document.fonts.ready;
    await Promise.all([...document.images].map(im => im.complete ? 0 : im.decode().catch(() => 0)));
    await openFootage();
    await Promise.all(waiting);
    if (manifest.capture === 'dom') await preparePage();
    if (manifest.onlyLayers) for (const el of document.body.children) if (el !== ctx.canvas && el.tagName !== 'SCRIPT') { el.style.visibility = 'hidden'; el.setAttribute('data-doom-off', ''); } // a canvas scene shows its canvas and the person's layers, not its helper page
    await seek(0);
    glassy = /backdrop-?filter/i.test([manifest.source, manifest.css, manifest.html, ...Object.values(manifest.modules || {})].join(' '));
    if (glassy) { const s = document.createElement('style'); s.textContent = '*{pointer-events:auto!important}'; document.head.append(s); } // so that elementsFromPoint sees everything
    send({ type: 'ready', plays, live: typeof comp.update === 'function', parameters, objects: [...objects.values()].map(o => ({ id: o.id, label: o.label, editable: o.editable })) });
  }

  async function frame(msg) {
    ctx.speech = msg.speech ?? null;
    mode = manifest.capture === 'dom' ? 'frame' : 'seek';
    try { await seek(msg.t); } finally { mode = 'seek'; }
    if (manifest.capture === 'dom' && document.fonts.status === 'loading') await document.fonts.ready;
    const bitmap = await createImageBitmap(manifest.capture === 'dom' ? await picturePage() : ctx.canvas);
    send({ type: 'frame', req: msg.req, t: msg.t, bitmap }, [bitmap]);
  }

  /** The page at time t, on the screen, for a photograph of it. Two screen frames later the browser has drawn it. */
  let posing = false;
  async function pose(msg) {
    ctx.speech = msg.speech ?? null;
    posing = true; mode = 'pose';
    try { await seek(msg.t); } finally { posing = false; mode = 'seek'; }
    if (document.fonts.status === 'loading') await document.fonts.ready;
    await Promise.all([...document.images].map(im => im.complete ? 0 : im.decode().catch(() => 0)));
    await new Promise(ok => { later(ok, 2000); screenFrame(() => screenFrame(ok)); });
    send({ type: 'posed', req: msg.req, t: msg.t });
  }

  /** Every line of words on the page at time t: where it is, how large and how visible. For the film check. */
  async function words(msg) {
    await seek(msg.t);
    const lines = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let n; (n = walk.nextNode()) && lines.length < 200;) {
      const text = n.data.trim(), el = n.parentElement; if (!text || /^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName)) continue;
      range.selectNodeContents(n); const b = range.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue;
      const style = getComputedStyle(el); let seen = style.visibility === 'hidden' ? 0 : 1;
      for (let e = el; e && seen; e = e.parentElement) seen *= +getComputedStyle(e).opacity;
      const drawn = el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight : 1;
      lines.push({ text: text.slice(0, 200), x: b.x, y: b.y, w: b.width, h: b.height, size: parseFloat(style.fontSize) * (drawn || 1), seen });
    }
    send({ type: 'words', req: msg.req, lines });
  }

  /** The editor asks what is at a place (x, y), what there is, or about one thing (ref). */
  async function findThings(msg) {
    if (ctx.time !== msg.t) await seek(msg.t);
    send({ type: 'looked', req: msg.req, found: !stage ? [] : msg.ref ? stage.one(msg.ref) : msg.x === undefined ? stage.list() : stage.pick(msg.x, msg.y) });
  }

  async function update(msg) {
    restore();
    if (msg.overrides) overrides = msg.overrides;
    if (msg.edit !== undefined) { stage.set(msg.edit); loadFonts(msg.fonts); await Promise.all(waiting); await document.fonts.ready; }
    let live = true;
    if (msg.params) {
      for (const key of Object.keys(ctx.params)) delete ctx.params[key];
      Object.assign(ctx.params, DoomCompositionManifest.resolveParams(parameters,msg.params));
      live = comp.update ? (await comp.update(ctx.params, ctx)) !== false : false;
    }
    send({ type: 'updated', req: msg.req, live });
  }

  channel.port1.onmessage = async e => {
    const msg = e.data;
    try {
      if (failure && msg.type !== 'init') throw Error(failure.message);
      if (msg.type === 'init') await init(msg);
      else if (msg.type === 'frame') await frame(msg);
      else if (msg.type === 'pose') await pose(msg);
      else if (msg.type === 'seek') { await seek(msg.t); send({ type: 'posed', req: msg.req }); }
      else if (msg.type === 'words') await words(msg);
      else if (msg.type === 'look') await findThings(msg);
      else if (msg.type === 'update') await update(msg);
      else if (msg.type === 'dispose') { if (comp?.dispose) await comp.dispose(ctx); send({ type: 'disposed' }); }
    } catch (err) {
      report(err, msg.type);
      if (msg.req != null) send({ type: 'failed', req: msg.req, error: failure });
    }
  };
  window.parent.postMessage({type:'composition-port'}, '*', [channel.port2]);
})();
