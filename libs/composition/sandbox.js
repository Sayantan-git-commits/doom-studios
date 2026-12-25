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
  window.requestAnimationFrame = cb => { frames.set(++frameId, cb); return frameId; };
  window.cancelAnimationFrame = id => { frames.delete(id); };
  let rnd = C.seeded(1);
  Math.random = () => rnd();
  // WebGL must keep its picture until it is copied out, whatever the code asked for.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (/^(webgl2?|experimental-webgl)$/.test(type)) options = { ...options, preserveDrawingBuffer: true };
    return getContext.call(this, type, options);
  };
  if (window.gsap) { // the Studio, not the screen's refresh, moves GSAP's root timeline
    gsap.ticker.remove(gsap.updateRoot);
    gsap.ticker.lagSmoothing(0);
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
    clock: C,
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
    const bad = document.body.querySelector('video,iframe,object,embed');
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
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const out = document.createElement('canvas');
  async function picturePage() {
    const w = ctx.width, h = ctx.height, body = document.body.cloneNode(true), pairs = new Map(), a = document.body.querySelectorAll('*'), b = body.querySelectorAll('*');
    a.forEach((el, i) => pairs.set(el, b[i])); pairs.set(document.body, body);
    let rules = bakeAnimations(pairs);
    for (const [el, copy] of pairs) {
      if (el === ctx.canvas || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.hasAttribute('data-doom-off')) { copy.remove(); continue; }
      if (el instanceof HTMLCanvasElement) {
        if (el.closest('[data-doom-off]')) continue;
        const img = document.createElement('img'); for (const at of copy.attributes) if (!/^(width|height)$/.test(at.name)) img.setAttribute(at.name, at.value);
        if (!img.style.width) { const s = getComputedStyle(el); img.style.width = s.width; img.style.height = s.height; }
        img.src = el.toDataURL(); copy.replaceWith(img); continue;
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

  // ---- moving everything to time t
  // Undo an override before the next seek/update, including properties set only once in setup.
  const restores = [];
  function restore() { while (restores.length) restores.pop()(); }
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
  async function seek(t) {
    restore();
    T = t; ctx.time = t;
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
    if (window.gsap) gsap.updateRoot(t);
    for (const tl of timelines) tl.seek(t, false);
    for (const m of mixers) m.setTime(t);
    for (const [u, fn] of uniforms) u.value = fn(t);
    if (comp.seek) await comp.seek(t, ctx);
    const pending = [...frames.values()]; frames.clear();
    for (const cb of pending) cb(t * 1000);
    applyOverrides();
    if (comp.render) await comp.render(ctx);
  }

  let manifest = null;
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
    if (manifest.capture === 'dom') await Promise.all(Object.values(assets).map(async a => held.set(a.url, await toData(new Blob([a.bytes], { type: a.type })))));
    openAssets();
    ctx = makeCtx(manifest, assets);
    if (failure) throw Error(failure.message);
    const timeout = new Promise((_, no) => setTimeout(() => no(Error('The code never called DOOM.composition({...}).')), 15000));
    await Promise.race([built, timeout]);
    Object.assign(ctx.params, msg.params || {});
    if (comp.setup) await comp.setup(ctx);
    Object.assign(ctx.params, msg.params || {}); // what the project set wins over what setup registered
    await document.fonts.ready;
    await Promise.all([...document.images].map(im => im.complete ? 0 : im.decode().catch(() => 0)));
    await Promise.all(waiting);
    if (manifest.capture === 'dom') await preparePage();
    await seek(0);
    send({ type: 'ready', live: typeof comp.update === 'function', parameters, objects: [...objects.values()].map(o => ({ id: o.id, label: o.label, editable: o.editable })) });
  }

  async function frame(msg) {
    ctx.speech = msg.speech ?? null;
    await seek(msg.t);
    if (manifest.capture === 'dom' && document.fonts.status === 'loading') await document.fonts.ready;
    const bitmap = await createImageBitmap(manifest.capture === 'dom' ? await picturePage() : ctx.canvas);
    send({ type: 'frame', req: msg.req, t: msg.t, bitmap }, [bitmap]);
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

  async function update(msg) {
    restore();
    if (msg.overrides) overrides = msg.overrides;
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
      else if (msg.type === 'words') await words(msg);
      else if (msg.type === 'update') await update(msg);
      else if (msg.type === 'dispose') { if (comp?.dispose) await comp.dispose(ctx); send({ type: 'disposed' }); }
    } catch (err) {
      report(err, msg.type);
      if (msg.req != null) send({ type: 'failed', req: msg.req, error: failure });
    }
  };
  window.parent.postMessage({type:'composition-port'}, '*', [channel.port2]);
})();
