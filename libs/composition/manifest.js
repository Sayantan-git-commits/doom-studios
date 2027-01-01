/* DOOM Composition Runtime: what a composition clip may hold, checked the same way for people and agents.
 * A composition is code (a JavaScript module, plus optional HTML and CSS) that draws one picture for any time t.
 * Its manifest lives on the clip in the project, so the project stays the one source of truth.
 * Works in the browser (window.DoomCompositionManifest) and in Node.
 */
(function (root) {
  'use strict';
  const Motion = () => root.DoomMotion || require('./motion.js');
  const SCHEMA = 1;
  const DEPS = {
    three: 'three.js r170 as the module "three", and its addons as "three/addons/…" (GLTFLoader, SkeletonUtils, OrbitControls is not useful here)',
    gsap: 'GSAP 3.15 as window.gsap; its root timeline is driven by the Studio clock',
  };
  const CAPTURE = ['canvas', 'dom'];
  const LIMITS = { source: 400 * 1024, html: 200 * 1024, css: 100 * 1024, assets: 200, embedded: 16 * 1024 * 1024, side: [16, 3840], duration: [0.04, 900], params: 64 };
  const ID = /^[\w-]{1,40}$/;
  const validId = id => typeof id === 'string' && ID.test(id) && !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
  const PARAM_TYPES = ['number', 'color', 'boolean', 'choice', 'text', 'vector3'];

  function clean(raw, { say = () => {}, canvas = { width: 1080, height: 1920 } } = {}) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const m = { schema: SCHEMA };
    if (r.schema != null && +r.schema !== SCHEMA) say(`"schema" ${r.schema} is not known; this Studio reads composition schema ${SCHEMA}.`);
    m.name = String(r.name || 'Composition').slice(0, 120);
    if (typeof r.source !== 'string' || !r.source.trim()) say('"source" is empty: give the JavaScript module that calls DOOM.composition({...}).');
    m.source = String(r.source || '');
    if (m.source.length > LIMITS.source) say(`"source" is ${Math.round(m.source.length / 1024)} KB; keep it under ${LIMITS.source / 1024} KB.`);
    if (!/DOOM\s*\.\s*composition\s*\(/.test(m.source)) say('"source" never calls DOOM.composition({...}), so the Studio cannot drive it.');
    for (const k of ['html', 'css']) {
      if (r[k] == null) continue;
      if (typeof r[k] !== 'string') { say(`"${k}" must be text.`); continue; }
      if (r[k].length > LIMITS[k]) say(`"${k}" is too long (at most ${LIMITS[k] / 1024} KB).`);
      m[k] = r[k];
    }
    if (m.html && /<script/i.test(m.html)) say('"html" may not contain <script>: put code in "source".');
    m.deps = [];
    for (const d of Array.isArray(r.deps) ? r.deps : []) {
      if (typeof d !== 'string' || !Object.hasOwn(DEPS, d)) say(`"deps" may name ${Object.keys(DEPS).join(' and ')}; "${d}" is not allowed.`);
      else if (!m.deps.includes(d)) m.deps.push(d);
    }
    m.capture = CAPTURE.includes(r.capture) ? r.capture : 'canvas';
    if (r.capture != null && !CAPTURE.includes(r.capture)) say(`"capture" is "canvas" (what you draw on ctx.canvas) or "dom" (the page itself: your html and css, above ctx.canvas).`);
    // Text files that belong to the code: modules can be imported by name, files (fonts, small pictures) are data: addresses.
    let held = 0;
    for (const [k, ok] of [['modules', v => true], ['files', v => /^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/=]*$/.test(v)]]) {
      if (r[k] == null) continue;
      if (typeof r[k] !== 'object' || Array.isArray(r[k])) { say(`"${k}" is an object of {name: text}.`); continue; }
      m[k] = {};
      for (const [name, text] of Object.entries(r[k])) {
        if (!/^[\w@.][\w@./-]{0,199}$/.test(name) || Object.hasOwn(Object.prototype, name)) { say(`"${k}" has a name that is not a file name: "${name.slice(0, 40)}".`); continue; }
        if (typeof text !== 'string' || !ok(text)) { say(`"${name}" in "${k}" must be ${k === 'files' ? 'a base64 data: address' : 'JavaScript text'}.`); continue; }
        held += text.length; m[k][name] = text;
      }
    }
    if (held > LIMITS.embedded) say(`"modules" and "files" together are ${Math.round(held / 1024)} KB; keep them under ${LIMITS.embedded / 1024} KB and put pictures in "assets".`);
    const side = (v, d) => Math.min(LIMITS.side[1], Math.max(LIMITS.side[0], Math.round(+v || d)));
    m.width = side(r.width, canvas.width);
    m.height = side(r.height, canvas.height);
    m.seed = r.seed == null ? 1 : (Number.isFinite(+r.seed) ? +r.seed : String(r.seed).slice(0, 60));
    m.assets = {};
    const assets = r.assets && typeof r.assets === 'object' ? Object.entries(r.assets) : [];
    if (assets.length > LIMITS.assets) say(`Use at most ${LIMITS.assets} assets.`);
    for (const [name, id] of assets.slice(0, LIMITS.assets)) {
      if (!validId(name)) { say(`Asset name "${name}" may use letters, digits, - and _ only.`); continue; }
      if (typeof id !== 'string' || !/^[\w-][\w.-]{0,79}$/.test(id)) { say(`Asset "${name}" needs the id of a file in the media library.`); continue; }
      m.assets[name] = id;
    }
    m.params = {};
    const params = r.params && typeof r.params === 'object' ? Object.entries(r.params) : [];
    if (params.length > LIMITS.params) say(`Use at most ${LIMITS.params} parameters.`);
    for (const [k, v] of params.slice(0, LIMITS.params)) {
      if (!validId(k)) { say(`Parameter "${k}" may use letters, digits, - and _ only.`); continue; }
      if (!Number.isFinite(v) && !['string', 'boolean'].includes(typeof v) && !(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) {
        say(`Parameter "${k}" must be a number, text, true/false or [x, y, z].`); continue;
      }
      m.params[k] = v;
    }
    if (r.overrides && typeof r.overrides === 'object') m.overrides = cleanOverrides(r.overrides, say);
    const edit = r.edit && Motion().clean(r.edit, w => say('In "edit": ' + w)); if (edit) m.edit = edit;
    return m;
  }

  /** Human changes to registered objects: {objectId: {position:[x,y,z], rotation:[x,y,z], scale:[x,y,z], visible, color}}. */
  function cleanOverrides(raw, say) {
    const out = {};
    for (const [id, o] of Object.entries(raw).slice(0, 200)) {
      if (!validId(id) || !o || typeof o !== 'object') { say(`Override "${id}" is not an object id with settings.`); continue; }
      const k = {};
      for (const v of ['position', 'rotation', 'scale']) if (Array.isArray(o[v]) && o[v].length === 3 && o[v].every(Number.isFinite)) k[v] = o[v].map(Number);
      if (typeof o.visible === 'boolean') k.visible = o.visible;
      if (typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color)) k.color = o.color;
      if (Object.keys(k).length) out[id] = k;
    }
    return out;
  }

  /** A parameter the code registered: checked before it reaches the inspector. */
  function cleanParameter(p) {
    if (!p || !validId(p.id || '')) return null;
    const type = PARAM_TYPES.includes(p.type) ? p.type : 'number';
    const q = { id: p.id, label: String(p.label || p.id).slice(0, 60), type };
    if (type === 'number') {
      q.min = Number.isFinite(+p.min) ? +p.min : 0; q.max = Number.isFinite(+p.max) ? +p.max : 1;
      q.step = Number.isFinite(+p.step) && +p.step > 0 ? +p.step : (q.max - q.min) / 100;
      q.default = Number.isFinite(+p.default) ? +p.default : q.min;
    } else if (type === 'color') q.default = /^#[0-9a-f]{6}$/i.test(p.default || '') ? p.default : '#ffffff';
    else if (type === 'boolean') q.default = !!p.default;
    else if (type === 'choice') { q.options = (Array.isArray(p.options) ? p.options : []).map(String).slice(0, 40); q.default = q.options.includes(p.default) ? p.default : q.options[0]; }
    else if (type === 'text') q.default = String(p.default ?? '').slice(0, 400);
    else if (type === 'vector3') q.default = Array.isArray(p.default) && p.default.length === 3 ? p.default.map(Number) : [0, 0, 0];
    if (p.group) q.group = String(p.group).slice(0, 40);
    return q;
  }

  /** Values the code sees: registered defaults < project params (what a person or agent set). */
  function resolveParams(registered, params) {
    const out = {};
    for (const p of registered || []) out[p.id] = p.default;
    for (const [k, v] of Object.entries(params || {})) out[k] = v;
    return out;
  }

  const GUIDE = {
    about: 'A composition clip runs your own code: a JavaScript module (with optional html and css) that draws one picture for any time t. The Studio clock drives it, so preview, still and render show the same frame.',
    clip: '{kind: "composition", track: v1 (full frame) or o1/o2/o3 (on top: x, y, scale), start, duration, name, source, html?, css?, deps?: ["three", "gsap"], capture?: "canvas" | "dom", modules?: {name: code}, files?: {name: data address}, width?, height?, seed?, params?: {id: value}, assets?: {name: media id}, in?, speed?, loop?, reverse?}',
    speech: 'Set speaker to the id of an audio clip made by speak_text (Kokoro). ctx.speech is null at rest or {shape,other,mix}. Mix the two shapes with weights 1-mix and mix. The animated-glb example uses assets.model = GLB media id and morph names viseme_A/E/O/U/MBP/FV/L/S/K or jawOpen.',
    nesting: 'children is an ordered list of composition clips. Each needs a unique sibling id, kind, source, start and duration. Time is relative to the parent after remapping. Child x and y are centre fractions, scale is relative to parent width. Later children draw above earlier ones. Maximum 4 levels and 24 layers per root. Remap uses [{t,v}] in seconds.',
    contract: 'source must call DOOM.composition({ setup(ctx), seek(t, ctx), render(ctx), update(params, ctx), dispose() }). setup may be async and runs once. seek gets the clip\'s own time in seconds and must set everything from t alone (never from the last frame). render draws the frame on ctx.canvas (Canvas 2D or WebGL); the canvas is the picture. html and css are there for fonts, layout and helpers. To make the page itself the picture, set capture: "dom".',
    dom: 'capture: "dom" draws your html and css above ctx.canvas, so a page animated with GSAP, CSS or Web Animations becomes video. Pictures: <img src="asset:name"> and url("asset:name"). Studio fonts: ctx.loadFont, or @font-face with url("/fonts/File.ttf"). In code, DOOM.file("name") gives the address of an asset or of an entry in files, and modules can be imported by their name. <video> is moved frame by frame (video.doomTime sets its second; its sound goes on the timeline as an audio clip). Not drawn: an <iframe> of your own (render_html takes pages with iframes), and shadow DOM in Export in the browser of a hosted Studio.',
    ctx: 'ctx.canvas, ctx.width, ctx.height, ctx.fps, ctx.duration, ctx.params (resolved values), ctx.asset(name) -> {url, bytes, type}, ctx.random(key) (same number for the same key every time), ctx.mixer(three AnimationMixer) (driven with setTime), ctx.timeline(gsap timeline) (sought to t), ctx.uniform(uniform, t => value), ctx.ready(promise), ctx.registerParameter({id, label, type: number|color|boolean|choice|text|vector3, min, max, step, default, options}), ctx.registerObject({id, object, editable: {position, rotation, scale, visible, color}}), ctx.simulation({make, step, dt}) (fixed-step, seekable), ctx.loadFont(family, file) (a font from the Studio fonts, e.g. "Inter[opsz,wght].ttf", ready before the first frame).',
    determinism: 'Inside a composition Date.now(), new Date(), performance.now() and requestAnimationFrame follow the Studio clock, and Math.random() is seeded once per load. Use ctx.random(key) for anything decided per frame. CSS animations and Web Animations are paused and set to t. setTimeout and setInterval are not driven by the clock unless the code calls DOOM.playForward() first; then the page is played from its start, which is slower. Prefer seek(t).',
    sandbox: 'The code runs in a sandboxed frame with no network, no cookies and no access to the Studio page. It may load only three.js and GSAP from the Studio, the Studio components as "doom/components/<name>.js" (glass-orb, artistic-gradient, kinetic-type, kinetic-captions), and files you pass in "assets". Errors come back with the line number.',
    edit: () => `clip.edit changes a scene without touching its code: {colors: {"#old": "#new"}, tables, words, texts, parts: {"~ref": values}, layers: [...]}. Use scene_parts and edit_scene to write it. Movements for in and out: ${Motion().MOVE_NAMES.map(x => x[0]).join(', ')}. For loop: ${Motion().LOOP_NAMES.map(x => x[0]).join(', ')}. Eases: ${Motion().EASE_NAMES.map(x => x[0]).join(', ')}, or [x1, y1, x2, y2]. An empty scene to design on: {kind: "composition", track: "v1", start: 0, duration: 5, capture: "dom", source: "DOOM.composition({ setup() {}, seek() {} });", html: "<div style='position:absolute;inset:0;background:#15111a'></div>"}`,
    editing: 'Registered parameters show up in the inspector and change live without re-running setup when update() handles them. Registered objects can be moved, turned, scaled, hidden or recoloured from the project ("overrides"); those human changes win over the code and survive when the source is replaced.',
  };

  /** The document of a composition's sandboxed frame. o: the Studio's address. */
  function page(m, o) {
    const lib = `${o}/libs`;
    const csp = [`base-uri 'none'`, `form-action 'none'`, `default-src 'none'`, `script-src ${lib}/ ${o}/lib3d/ 'unsafe-inline' data:`, `style-src 'unsafe-inline'`, `img-src data: blob:`,
      `font-src data: blob: ${o}/fonts/ ${lib}/`, `connect-src blob: data: ${o}/fonts/`, `media-src blob: data:`, `worker-src blob:`].join('; ');
    const map = { imports: { 'doom/model': o+'/lib3d/model-file.js', 'doom/components/': `${lib}/composition/components/`, three: `${o}/lib3d/vendor/three/build/three.module.js`, 'three/addons/': `${o}/lib3d/vendor/three/examples/jsm/` } };
    for (const [name, code] of Object.entries(m.modules || {})) map.imports[name] = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(code);
    const deps = m.deps.includes('gsap') ? `<script src="${lib}/composition/vendor/gsap.min.js"></script>\n` : '';
    const top = `<!doctype html>\n<html data-studio="${o}" data-source-line="@@LINE@@"><head><meta charset="utf-8">\n`
      + `<meta http-equiv="Content-Security-Policy" content="${csp}">\n`
      + `<script type="importmap">${JSON.stringify(map).replace(/</g, '\\u003c')}</script>\n`
      + `<style>html,body{margin:0;width:${m.width}px;height:${m.height}px;overflow:hidden;background:transparent}</style>\n`
      + (m.css ? `<style>${m.css.replace(/<\/style/gi, '<\\/style')}</style>\n` : '')
      + `<script src="${lib}/composition/clock.js"></script>\n<script src="${lib}/composition/motion.js"></script>\n<script src="${lib}/composition/manifest.js"></script>\n${deps}`
      + `<script src="${lib}/composition/drawn.js?v=20270102"></script>\n<script src="${lib}/composition/stage.js?v=20270102"></script>\n<script src="${lib}/composition/sandbox.js?v=20270102"></script>\n</head><body>${m.html || ''}\n<script type="module">\n`;
    const line = top.split('\n').length - 1;
    return top.replace('@@LINE@@', String(line)) + m.source.replace(/<\/script/gi, '<\\/script') + '\n</script></body></html>';
  }

  GUIDE.edit = GUIDE.edit();
  const api = { page, validId, SCHEMA, DEPS, LIMITS, clean, cleanParameter, cleanOverrides, resolveParams, GUIDE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DoomCompositionManifest = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
