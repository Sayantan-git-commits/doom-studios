/* Turns a HyperFrames project folder into a Studio video project: one composition clip that plays the pages as they are,
   and its sounds as audio clips on the Studio timeline. Text work only, so it runs in the browser and in Node.
     needs(files)                    -> {media: [paths to upload], data: [paths to read as data: addresses], notes}
     convert(files, {media, data})   -> the project. media: {path: library id}, data: {path: "data:…;base64,…"}
   files: {path: text} for .html, .js, .css; any other file by name with null. */
(root => {
  'use strict';
  const MEDIA = /\.(png|jpe?g|webp)$/i, SOUND = /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i, DATA = /\.(ttf|otf|woff2?|svg)$/i;
  // Fonts HyperFrames knows by name, as the Studio has them.
  const FONTS = { Inter: 'Inter[opsz,wght].ttf', Montserrat: 'Montserrat[wght].ttf', 'Playfair Display': 'PlayfairDisplay[wght].ttf', 'Archivo Black': 'ArchivoBlack-Regular.ttf', Poppins: 'Poppins-Regular.ttf' };
  const MISSING = ['Outfit', 'Nunito', 'Oswald', 'League Gothic', 'Space Mono', 'IBM Plex Mono', 'JetBrains Mono', 'EB Garamond', 'Source Code Pro', 'Noto Sans JP', 'Roboto', 'Open Sans', 'Lato'];
  const clean = p => { const out = []; for (const s of p.split(/[?#]/)[0].split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
  const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], m[2] ?? m[3]]));
  const beside = (from, to) => clean(from.split('/').slice(0, -1).concat(to).join('/'));

  function read(files) {
    const notes = [], assets = new Set(), sounds = [], modules = new Map(), names = Object.keys(files);
    if (typeof files['index.html'] !== 'string') throw Error('This folder has no index.html.');
    const find = (from, p) => [clean(p), beside(from, p)].find(x => Object.hasOwn(files, x));
    const specifier = (from, s) => {
      if (/three(\.module)?(\.min)?\.js$/.test(s) || s === 'three') return 'three';
      const add = /(?:addons|examples\/jsm)\/(.+\.js)$/.exec(s); if (add) return 'three/addons/' + add[1];
      const at = find(from, s); if (!at || typeof files[at] !== 'string') throw Error(`${from} imports "${s}", which is not in the folder.`);
      code(at); return 'hf/' + at;
    };
    const imports = (from, js) => js.replace(/((?:^|[;\n}])\s*(?:import|export)\b[^;"'()]*?\bfrom\s*|\bimport\s*\(\s*|(?:^|[;\n}])\s*import\s*)(["'])([^"'\n]+)\2/g, (all, a, q, s) => a + q + specifier(from, s) + q);
    const inCode = (from, js) => imports(from, js).replace(/(["'`])((?:\.?\/)?[\w@./-]+\.\w{2,5})\1/g, (all, q, p) => { const at = find(from, p); return at && (MEDIA.test(at) || DATA.test(at)) ? (assets.add(at), `DOOM.file(${JSON.stringify(name(at))})`) : all; });
    const inPage = (from, s) => s.replace(/(["'(])\s*((?:\.?\/)?[^"'()\s]+\.\w{2,5})\s*(?=["')])/g, (all, q, p) => { const at = find(from, p); return at && (MEDIA.test(at) || DATA.test(at)) ? (assets.add(at), `${q}asset:${name(at)}`) : all; });
    function code(at) { if (modules.has(at)) return; modules.set(at, ''); modules.set(at, inCode(at, files[at])); }
    function page(file, offset) {
      let html = files[file];
      html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, tag => { const at = find(file, attrs(tag).href || ''); if (at && files[at]) return `<style>${files[at]}</style>`; notes.push(`${file}: the style sheet ${attrs(tag).href} was left out.`); return ''; });
      const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi).map(part => {
        const m = /^<script\b([^>]*)>([\s\S]*?)<\/script>$/i.exec(part); if (!m) return inPage(file, part);
        const a = attrs(m[1]); if (/json/.test(a.type || '')) return part;
        if (a.src) {
          if (/gsap(\.min)?\.js/.test(a.src)) return '';
          const at = find(file, a.src); if (at && typeof files[at] === 'string' && !/node_modules/.test(at) ) return `<script${a.type === 'module' ? ' type="module"' : ''}>${inCode(at, files[at]).replace(/<\/script/gi, '<\\/script')}</script>`;
          throw Error(`${file} needs ${a.src}. The Studio has GSAP and three.js; other libraries must be plain script files in the project folder.`);
        }
        return `<script${a.type === 'module' ? ' type="module"' : ''}>${inCode(file, m[2])}</script>`;
      });
      const out = parts.join('');
      for (const [tag] of out.matchAll(/<audio\b[^>]*>/gi)) {
        const a = attrs(tag.replace(/asset:/g, '')), at = find(file, a.src || ''); if (!at || !SOUND.test(at)) { notes.push(`${file}: a sound was left out (${a.src || 'no src'}).`); continue; }
        if (a['data-automation'] || a['data-fx-chain']) notes.push(`${file}: the volume curve or effects of ${at} are not carried over.`);
        sounds.push({ path: at, a, offset });
      }
      if (/<video\b/i.test(out)) throw Error(`${file} has a <video>. Put footage on the Studio timeline as its own clip.`);
      for (const [tag] of out.matchAll(/<\w+\b[^>]*data-composition-src[^>]*>/gi)) {
        const a = attrs(tag), at = clean(a['data-composition-src']); if (typeof files[at] !== 'string') throw Error(`The scene file ${at} is missing.`);
        if (!scenes[at]) { scenes[at] = ' '; scenes[at] = page(at, offset + (parseFloat(a['data-start']) || 0)); }
      }
      return out;
    }
    const slugs = new Map();
    function name(at) { if (DATA.test(at)) return at.replace(/[^\w@./-]/g, '_'); if (!slugs.has(at)) slugs.set(at, `f${slugs.size + 1}_${at.split('/').pop().replace(/[^\w-]/g, '_').slice(0, 30)}`); return slugs.get(at); }
    const scenes = {}, index = page('index.html', 0), all = [index, ...Object.values(scenes), ...modules.values()].join('\n');
    const rootTag = [...index.matchAll(/<\w+\b[^>]*data-composition-id[^>]*>/g)].map(m => attrs(m[0])).find(a => !a['data-composition-src']); if (!rootTag) throw Error('index.html has no root with data-composition-id.');
    const used = f => new RegExp(`(["':,]\\s*)${f}\\b`).test(all), faced = new Set([...all.matchAll(/@font-face\s*{[^}]*font-family:\s*["']?([^"';}]+)/g)].map(m => m[1].trim()));
    const fonts = Object.keys(FONTS).filter(f => used(f) && !faced.has(f)).flatMap(f => f === 'Poppins' ? [['Regular', '400'], ['Medium', '500'], ['SemiBold', '600'], ['Bold', '700 900']].map(([n, w]) => [f, `Poppins-${n}.ttf`, { weight: w }]) : [[f, FONTS[f], f === 'Archivo Black' ? {} : { weight: f === 'Playfair Display' ? '400 900' : '100 900' }]]);
    for (const f of MISSING) if (used(f) && !faced.has(f)) notes.push(`The Studio does not have the font ${f}: add its file with @font-face, or another font is drawn.`);
    return { notes, assets: [...assets], sounds, modules, scenes, index, fonts, name, three: /["']three(\/addons\/[^"']*)?["']/.test(all),
      width: +rootTag['data-width'] || 1920, height: +rootTag['data-height'] || 1080, duration: +rootTag['data-duration'] };
  }
  function needs(files) { const r = read(files); return { media: [...new Set([...r.assets.filter(a => MEDIA.test(a)), ...r.sounds.map(s => s.path)])], data: r.assets.filter(a => DATA.test(a)), notes: r.notes }; }
  function convert(files, { media = {}, data = {}, name = 'HyperFrames project', fps = 30 } = {}) {
    const r = read(files), n = (v, d) => Number.isFinite(parseFloat(v)) ? parseFloat(v) : d;
    if (!r.duration) throw Error('The root of index.html needs data-duration.');
    for (const p of [...r.assets, ...r.sounds.map(s => s.path)]) if (!(DATA.test(p) ? data[p] : media[p])) throw Error(`${p} was not added.`);
    const scene = { width: r.width, height: r.height, index: r.index, scenes: r.scenes, fonts: r.fonts };
    const clip = { kind: 'composition', track: 'v1', start: 0, duration: r.duration, name, capture: 'dom', width: r.width, height: r.height, deps: r.three ? ['gsap', 'three'] : ['gsap'],
      assets: Object.fromEntries(r.assets.filter(a => MEDIA.test(a)).map(a => [r.name(a), media[a]])), files: Object.fromEntries(r.assets.filter(a => DATA.test(a)).map(a => [r.name(a), data[a]])),
      modules: { ...Object.fromEntries([...r.modules].map(([k, v]) => ['hf/' + k, v])), 'hf-project': 'export default ' + JSON.stringify(scene).replace(/\u2028|\u2029/g, '') + ';' },
      source: `// Made from a HyperFrames project. Its pages and scenes are in "modules".\nimport project from 'hf-project';\nimport hyperframes from 'doom/components/hyperframes.js';\nDOOM.composition(hyperframes(project));\n` };
    const audio = r.sounds.map(({ path, a, offset }) => ({ kind: 'audio', media: media[path], track: /voice|vo[-_]|narrat/i.test(`${path} ${a.id}`) ? 'a2' : 'a1', start: offset + n(a['data-start'], 0), ...(a['data-duration'] ? { duration: n(a['data-duration']) } : {}), in: n(a['data-media-start'], 0),
      speed: n(a['data-playback-rate'], 1), volume: Math.min(2, n(a['data-volume'], 1)), fadeIn: n(a['data-fade-in'], 0), fadeOut: n(a['data-fade-out'], 0) }));
    return { version: 1, name, endCard: false, canvas: { preset: r.width > r.height ? 'landscape' : 'reel', width: r.width, height: r.height, fps }, clips: [clip, ...audio], notes: r.notes };
  }
  const api = { needs, convert };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DoomFromHyperframes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
