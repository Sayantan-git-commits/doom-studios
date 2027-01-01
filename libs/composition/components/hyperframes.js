/* Plays an HTML project (a plain page, or one in the HyperFrames format) inside a composition (capture: "dom"). from-hyperframes.js prepares the project: page and
   scene files as text, pictures as asset: addresses, imports as module names. This part mounts the scenes and moves
   every registered timeline to the Studio's time. */
const num = (v, d) => Number.isFinite(parseFloat(v)) ? parseFloat(v) : d;
const TOP = new Set(['CSSFontFaceRule', 'CSSKeyframesRule', 'CSSPropertyRule', 'CSSNamespaceRule', 'CSSLayerStatementRule']);

function scoped(css, id) { // inside @scope a plain #id only finds elements below the scene's root; :scope is the root itself
  const sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(/#root(?![\w-])/g, ':scope#' + id));
  const top = [], own = [];
  for (const r of sheet.cssRules) (TOP.has(r.constructor.name) ? top : own).push(r.cssText);
  return `${top.join('\n')}\n@scope (#${id}) {\n${own.join('\n')}\n}`;
}

/** While a scene's script runs, its selectors find that scene only, in GSAP and in document.querySelector. */
function within(host, run) {
  if (!host) return run();
  document.querySelector = q => host.querySelector(q); document.querySelectorAll = q => host.querySelectorAll(q);
  try { window.gsap ? gsap.context(run, host) : run(); } finally { delete document.querySelector; delete document.querySelectorAll; }
}

export default function hyperframes(project, params = {}) {
  const comps = [], timed = [], scripts = [], values = [];
  let count = 0, hosts = 0, set = {};
  window.__timelines = {}; window.__hf = { buildReady: {} };

  function variables(el, given) {
    let list = []; try { list = JSON.parse(el?.getAttribute('data-composition-variables') || '[]'); } catch (_) { throw Error('data-composition-variables is not valid JSON.'); }
    return { ...Object.fromEntries(list.map(v => [v.id, v.default])), ...given };
  }
  function bind(root, vars) {
    for (const [k, v] of Object.entries(vars)) if (typeof v !== 'object') root.style.setProperty('--' + k, String(v));
    for (const el of root.querySelectorAll('[data-var-text]')) { const v = vars[el.dataset.varText]; if (v != null) el.textContent = v; }
    for (const el of root.querySelectorAll('[data-var-src]')) { const v = vars[el.dataset.varSrc]; if (v != null) el.setAttribute('src', DOOM.link(String(v))); }
  }
  function style(text) { const s = document.createElement('style'); s.textContent = text; document.head.append(s); }
  function take(from) { // scripts run later, in order; sound is on the Studio's timeline
    const js = []; for (const s of from.querySelectorAll('script')) { js.push({ code: s.textContent, module: s.type === 'module', lib: s.dataset.lib }); s.remove(); }
    for (const a of from.querySelectorAll('audio')) a.remove();
    return js;
  }
  function mount(comp, vars) {
    comps.push(comp);
    for (const el of comp.root.querySelectorAll('[data-start]')) timed.push({ el, comp });
    for (const host of [...comp.root.querySelectorAll('[data-composition-src]')]) {
      const file = host.getAttribute('data-composition-src').replace(/^\.?\//, ''), text = project.scenes[file];
      if (text == null) throw Error(`The scene file ${file} is missing.`);
      const doc = new DOMParser().parseFromString(DOOM.link(text), 'text/html'), t = doc.querySelector('template'), part = document.importNode(t ? t.content : doc.body, true);
      const root = part.querySelector('[data-composition-id]'); if (!root) throw Error(`${file} has no element with data-composition-id.`);
      const id = `hf-scene-${++count}`; if (root.id === 'root' || !root.id) root.id = id;
      const js = take(part);
      for (const s of part.querySelectorAll('style')) { style(scoped(s.textContent, root.id)); s.remove(); }
      const seat = getComputedStyle(host), auto = side => seat[side] === 'auto' && !host.style.inset; // the page's own place for it stays
      if (seat.position === 'static') { const x = auto('left') && auto('right'), y = auto('top') && auto('bottom'); host.style.position = 'absolute'; if (!/flex|grid/.test(getComputedStyle(host.parentElement).display)) { if (x) host.style.left = '0'; if (y) host.style.top = '0'; } }
      host.style.width ||= num(host.dataset.width, project.width) + 'px'; host.style.height ||= num(host.dataset.height, project.height) + 'px';
      host.append(root);
      let given = {}; try { given = JSON.parse(host.getAttribute('data-variable-values') || '{}'); } catch (_) {}
      if (!comp.parent) { const at = hosts++, front = at ? `s${at + 1}-` : ''; for (const p of project.settings || []) if (p.id.startsWith(front) && set[p.id] !== undefined && set[p.id] !== p.default) given[p.id.slice(front.length)] = set[p.id]; }
      const own = variables(doc.documentElement.hasAttribute('data-composition-variables') ? doc.documentElement : root, given); bind(root, own);
      mount({ id: host.getAttribute('data-composition-id') || root.getAttribute('data-composition-id'), host, root, parent: comp }, own);
      for (const j of js) scripts.push([{ ...j, code: j.code.replace(/#root(?![\w-])/g, '#' + root.id) }, own, host]);
    }
  }
  const rate = el => num(el.dataset.playbackRate, 1) || 1;
  /** Players of other libraries that the page handed over. */
  function players(t) {
    for (const a of [].concat(window.__hfLottie || [])) {
      if (typeof a.goToAndStop === 'function') a.goToAndStop(Math.min(t * 1000, Math.max(0, (a.getDuration?.() ?? Infinity) * 1000 - 1)), false); // lottie-web
      else if (typeof a.setFrame === 'function' && a.duration) a.setFrame(Math.min(t / a.duration, 1) * Math.max(0, a.totalFrames - 1)); // dotLottie
    }
    for (const a of [].concat(window.__hfAnime || [])) a.seek?.(t * 1000);
  }
  /** The largest size at which a line fits a width. */
  function fitTextFontSize(text, { fontFamily = 'sans-serif', fontWeight = 400, maxWidth = 800, maxFontSize = 400, minFontSize = 8 } = {}) {
    const g = document.createElement('canvas').getContext('2d'); g.font = `${fontWeight} 100px ${fontFamily}`;
    return { fontSize: Math.max(minFontSize, Math.min(maxFontSize, Math.floor(maxWidth / Math.max(1, g.measureText(text).width) * 100))) };
  }
  function startOf(el, comp, seen = new Set()) { // a number, or "id + 0.5": after that element ends
    const raw = el.getAttribute('data-start').trim(); if (/^-?[\d.]+$/.test(raw)) return +raw;
    const m = /^([\w-]+)(?:\s+([+-])\s+([\d.]+))?$/.exec(raw), other = m && comp.root.querySelector('#' + CSS.escape(m[1]));
    if (!other || seen.has(el)) return 0; seen.add(el);
    return startOf(other, comp, seen) + num(other.dataset.duration, 0) + (m[3] ? (m[2] === '-' ? -1 : 1) * m[3] : 0);
  }

  let before = NaN;
  return {
    async setup(ctx) {
      for (const [family, file, d] of project.fonts) ctx.loadFont(family, file, d);
      for (const p of project.settings || []) ctx.registerParameter(p);
      const given = { ...params }; for (const p of project.settings || []) given[p.id] = ctx.params[p.id];
      set = given;
      const doc = new DOMParser().parseFromString(DOOM.link(project.index), 'text/html'), js = take(doc);
      for (const at of doc.documentElement.attributes) document.documentElement.setAttribute(at.name, at.value);
      for (const at of doc.body.attributes) document.body.setAttribute(at.name, at.value);
      style('*{font-optical-sizing:none}'); for (const s of doc.querySelectorAll('style')) { style(s.textContent); s.remove(); }
      if (!project.settings?.length) { // no settings of its own: the words written in the page can be changed
        const words = [...doc.body.querySelectorAll('*')].filter(e => !e.children.length && !/^(STYLE|SCRIPT|TEMPLATE|TITLE)$/.test(e.tagName) && /\p{L}|\d/u.test(e.textContent) && e.textContent.trim().length < 200).slice(0, 24);
        words.forEach((e, i) => { const was = e.textContent.trim().replace(/\s+/g, ' '), now = ctx.registerParameter({ id: 'words-' + (i + 1), label: 'Words ' + (i + 1), type: 'text', default: was }); if (now !== was) e.textContent = now; });
      }
      document.body.append(...[...doc.body.childNodes].map(n => document.importNode(n, true)));
      const wrap = document.body.querySelector('template'); // a scene file on its own keeps its page in a template
      if (wrap && !document.querySelector('[data-composition-id]:not([data-composition-src])')) { js.push(...take(wrap.content)); for (const s of wrap.content.querySelectorAll('style')) { style(s.textContent); s.remove(); } wrap.replaceWith(wrap.content); }
      const root = document.querySelector('[data-composition-id]:not([data-composition-src])'), vars = variables(doc.documentElement, given); bind(document.documentElement, vars);
      mount({ id: root.getAttribute('data-composition-id'), root, host: null, parent: null }, vars);
      DOOM.mark(); // everything that is written stands; the scripts have not run
      if (project.timers) DOOM.playForward(); // setTimeout and setInterval of the page ring on the film's clock
      await document.fonts.ready;
      if (document.readyState !== 'complete') await new Promise(ok => window.addEventListener('load', ok, { once: true }));
      // Models and pictures that three.js fetches are part of the scene: without them the first frames would be empty.
      let loading = 0, loaded = 0; const count = (proto, k) => { const real = proto?.[k]; if (real) proto[k] = function (...a) { loading++; loaded++; const p = real.apply(this, a), end = () => { DOOM.wait(0).then(() => { loading--; }); }; p.then(end, end); return p; }; };
      count(window.GPU?.prototype, 'requestAdapter'); count(window.GPUAdapter?.prototype, 'requestDevice'); // scenes drawn with WebGPU start when it does
      if ([...scripts.map(s => s[0]), ...js].some(s => /^\+three/.test(s.lib || '') || /["']three(\/|["'])/.test(s.code || ''))) {
        const m = (await import('three')).DefaultLoadingManager, { itemStart, itemEnd } = m; m.itemStart = u => { loading++; loaded++; itemStart.call(m, u); }; m.itemEnd = u => { loading--; itemEnd.call(m, u); };
      }
      for (const [{ code, module, lib }, own, host] of [...scripts, ...js.map(c => [c, vars])]) {
        if (lib?.[0] === '+') { const mod = await import(lib.slice(1)); window.THREE = lib === '+three' ? { ...mod } : Object.assign(window.THREE || {}, mod); continue; }
        if (lib) { await new Promise((ok, no) => { const s = document.createElement('script'); s.onload = ok; s.onerror = () => no(Error(`The Studio could not load ${lib}.`)); s.src = document.documentElement.dataset.studio + '/libs/composition/vendor/' + lib; document.body.append(s); }); continue; }
        window.__hyperframes = { getVariables: () => ({ ...own }), fitTextFontSize };
        const s = document.createElement('script');
        if (!module) { s.textContent = code; within(host, () => document.body.append(s)); continue; }
        await new Promise(ok => { window.__hfNext = ok; s.type = 'module'; s.textContent = code + '\n;window.__hfNext();'; document.body.append(s); }); // a mistake in it stops the clip through the page's error report
      }
      // The page's own "when it has loaded" code: for this document that moment passed before its scripts came in.
      document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true })); window.dispatchEvent(new Event('load'));
      // A page may wait for its own timers before it is ready, and the film's clock stands still until then: let them ring.
      let stood = false; const standing = Promise.all(Object.values(window.__hf.buildReady)).then(() => { stood = true; }, e => { stood = true; throw e; });
      while (!stood) { await Promise.race([standing, DOOM.wait(20)]); if (!stood) await DOOM.ringNext(); }
      await standing;
      for (let i = 0; i < 1500 && loading > 0; i++) await DOOM.wait(20);
      if (loaded) for (let i = 0; i < 5; i++) { await DOOM.wait(10); await DOOM.ringNext(); } // what the page does when they are there
      const late = () => comps.some(c => !window.__timelines[c.id] && !(c.root.hasAttribute('data-no-timeline') || c.host?.hasAttribute('data-no-timeline')));
      for (let i = 0; i < 200 && late(); i++) { await DOOM.ringNext(); await DOOM.wait(50); } // some build theirs after fonts or pictures
      for (const el of document.querySelectorAll('[data-hidden]')) el.style.visibility = 'hidden';
      for (const c of comps) {
        c.tl = window.__timelines[c.id]; c.tl?.pause?.();
        if (!c.tl && !(c.root.hasAttribute('data-no-timeline') || c.host?.hasAttribute('data-no-timeline'))) throw Error(`The scene "${c.id}" never registered its timeline.`);
      }
      await Promise.all([...document.querySelectorAll('video')].filter(v => v.currentSrc || v.src).map(v => v.readyState >= 1 || v.error ? 0 : new Promise(ok => { v.preload = 'auto'; for (const e of ['loadedmetadata', 'error']) v.addEventListener(e, ok, { once: true }); DOOM.wait(30000).then(ok); })));
      for (const el of document.querySelectorAll('iframe[data-doom-page]')) await DOOM.openPage(el, project.pages[el.dataset.doomPage]);
      const long = el => el.tagName === 'IMG' ? 3 : el.tagName === 'VIDEO' && el.duration && !el.loop ? (el.duration - num(el.dataset.mediaStart, 0)) / rate(el) : Infinity;
      for (const x of timed) { x.start = startOf(x.el, x.comp); x.end = x.start + num(x.el.dataset.duration, long(x.el)); x.free = /absolute|fixed/.test(getComputedStyle(x.el).position); x.scene = comps.find(c => c.host === x.el); }
    },
    async seek(t, ctx) {
      // A scene that draws in onUpdate draws before the movements that begin later have their new values. Played in order that is one
      // frame late; after a jump it would be the old picture. So a jump goes through the frame before it, as playing does.
      const step = 1 / ctx.fps; if (t > step && (ctx.again || !(Math.abs(t - before) < 1.5 * step))) to(t - step); before = t; to(t);
      players(t);
      const drawing = []; window.__hfTypegpuTime = window.__hfThreeTime = t; // scenes that draw their own frame are told the time and waited for
      window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time: t, waitUntil: p => drawing.push(p) } })); await Promise.all(drawing);
    },
  };
  function to(t) {
    comps[0].now = t; comps[0].on = true;
    for (const c of comps.slice(1)) { c.at ??= timed.find(x => x.el === c.host)?.start || 0; c.now = c.parent.now - c.at; }
    for (const x of timed) {
      const on = x.comp.now >= x.start - 1e-6 && x.comp.now < x.end - 1e-6 && !x.el.hasAttribute('data-hidden');
      if (x.el.tagName === 'VIDEO') x.el.doomTime = num(x.el.dataset.mediaStart, 0) + Math.max(0, x.comp.now - x.start) * rate(x.el);
      x.el.style.visibility = on ? '' : 'hidden'; x.el.toggleAttribute('data-doom-off', !on && x.free);
      if (x.scene) x.scene.on = on;
    }
    for (const c of comps) if (c.on && (!c.parent || c.parent.on !== false)) (c.tl = window.__timelines[c.id] || c.tl)?.seek(Math.max(0, c.now), false);
    if (project.plain) for (const tl of Object.values(window.__timelines)) tl?.pause?.().seek(t, false);
  }
}
