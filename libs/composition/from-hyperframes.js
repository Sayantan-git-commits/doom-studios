/* Turns a HyperFrames project folder into a Studio video project: one composition clip that plays the pages as they are,
   and its sounds as audio clips on the Studio timeline. Text work only, so it runs in the browser and in Node.
     needs(files)                    -> {media: [paths to upload], data: [paths to read as data: addresses], notes}
     convert(files, {media, data})   -> the project. media: {path: library id}, data: {path: "data:…;base64,…"}
   files: {path: text} for .html, .js, .css; any other file by name with null. */
(root => {
  'use strict';
  const MEDIA = /\.(png|jpe?g|webp)$/i, SOUND = /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i, DATA = /\.(ttf|otf|woff2?|svg)$/i;
  // Fonts HyperFrames knows by name, as the Studio has them.
  const FONTS = { Inter: [['Inter[opsz,wght].ttf', '100 900']], Montserrat: [['Montserrat[wght].ttf', '100 900']], 'Playfair Display': [['PlayfairDisplay[wght].ttf', '400 900']], 'Archivo Black': [['ArchivoBlack-Regular.ttf']], Anton: [['Anton-Regular.ttf']], Gelasio: [['Gelasio[wght].ttf', '400 700']], Caveat: [['Caveat-Bold.ttf', '400 700']],
    Poppins: [['Poppins-Regular.ttf', '400'], ['Poppins-Medium.ttf', '500'], ['Poppins-SemiBold.ttf', '600'], ['Poppins-Bold.ttf', '700 900']],
    "Outfit": [["Outfit-400.woff2", "100 500"], ["Outfit-700.woff2", "600 800"], ["Outfit-900.woff2", "900"]],
    "Nunito": [["Nunito-400.woff2", "100 500"], ["Nunito-700.woff2", "600 800"], ["Nunito-900.woff2", "900"]],
    "Oswald": [["Oswald-400.woff2", "100 500"], ["Oswald-700.woff2", "600 900"]],
    "League Gothic": [["LeagueGothic-400.woff2", "100 900"]],
    "Space Mono": [["SpaceMono-400.woff2", "100 500"], ["SpaceMono-700.woff2", "600 900"]],
    "IBM Plex Mono": [["IBMPlexMono-400.woff2", "100 500"], ["IBMPlexMono-700.woff2", "600 900"]],
    "JetBrains Mono": [["JetBrainsMono-400.woff2", "100 500"], ["JetBrainsMono-700.woff2", "600 900"]],
    "EB Garamond": [["EBGaramond-400.woff2", "100 500"], ["EBGaramond-700.woff2", "600 900"]],
    "Source Code Pro": [["SourceCodePro-400.woff2", "100 500"], ["SourceCodePro-700.woff2", "600 900"]],
    "Roboto": [["Roboto-400.woff2", "100 500"], ["Roboto-700.woff2", "600 800"], ["Roboto-900.woff2", "900"]],
    "Open Sans": [["OpenSans-400.woff2", "100 500"], ["OpenSans-700.woff2", "600 900"]],
    "Lato": [["Lato-400.woff2", "100 500"], ["Lato-700.woff2", "600 800"], ["Lato-900.woff2", "900"]] };
  // Libraries a page may load from the web; the Studio has its own copy in vendor/.
  const LIBS = [[/CustomEase(\.min)?\.js/, 'CustomEase.min.js'], [/MotionPathPlugin(\.min)?\.js/, 'MotionPathPlugin.min.js'], [/\bd3(\.min)?\.js/, 'd3.min.js'], [/topojson-client(\.min)?\.js/, 'topojson-client.min.js']];
  const clean = p => { const out = []; for (const s of p.split(/[?#]/)[0].split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
  const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], m[2] ?? m[3]]));
  const beside = (from, to) => clean(from.split('/').slice(0, -1).concat(to).join('/'));

  function read(files) {
    const notes = [], asked = new Set(), maps = {}, assets = new Set(), sounds = [], modules = new Map(), names = Object.keys(files);
    if (typeof files['index.html'] !== 'string') throw Error('This folder has no index.html.');
    const find = (from, p) => [clean(p), beside(from, p)].find(x => Object.hasOwn(files, x));
    const specifier = (from, s) => {
      const key = Object.keys(maps).filter(k => k === s || k.endsWith('/') && s.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (key && !/^three(\/|$)/.test(key)) { s = maps[key] + s.slice(key.length); from = 'index.html'; }
      s = s.replace(/^https?:\/\/[^/]+\/npm\//, '').replace(/\/?\+esm$/, '').replace(/^three@[\d.]+(?=\/|$)/, 'three').replace(/\/$/, '');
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
      for (const [, m] of html.matchAll(/<script\b[^>]*importmap[^>]*>([\s\S]*?)<\/script>/gi)) try { Object.assign(maps, JSON.parse(m).imports); } catch (_) {}
      html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, tag => { for (const [, f] of tag.matchAll(/family=([^:&"']+)/g)) asked.add(decodeURIComponent(f).replace(/\+/g, ' ')); if (/fonts\.googleapis/.test(tag)) return ''; const at = find(file, attrs(tag).href || ''); if (at && files[at]) return `<style>${files[at]}</style>`; notes.push(`${file}: the style sheet ${attrs(tag).href} was left out.`); return ''; });
      const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi).map(part => {
        const m = /^<script\b([^>]*)>([\s\S]*?)<\/script>$/i.exec(part); if (!m) return inPage(file, part);
        const a = attrs(m[1]); if (a.type === 'importmap') return ''; if (/json/.test(a.type || '')) return part;
        if (a.src) {
          if (/gsap(\.min)?\.js/.test(a.src)) return '';
          const old = /three@?[\w.]*\/(?:build\/)?three(?:\.min)?\.js$|\/three\.js\/r\d+\/three(?:\.min)?\.js$/.test(a.src) ? '+three' : (/three@[\d.]+\/examples\/js\/(.+\.js)$/.exec(a.src) || [])[1]; if (old) return `<script data-lib="${old[0] === '+' ? old : '+three/addons/' + old}"></script>`;
          const lib = LIBS.find(([is]) => is.test(a.src)); if (lib) return `<script data-lib="${lib[1]}"></script>`;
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
    const rootTag = [...index.matchAll(/<(?!html\b)\w+\b[^>]*data-composition-id[^>]*>/gi)].map(m => attrs(m[0])).find(a => !a['data-composition-src']); if (!rootTag) throw Error('index.html has no root with data-composition-id.');
    const used = f => new RegExp(`(["':,]\\s*)${f}\\b`).test(all), faced = new Set([...all.matchAll(/@font-face\s*{[^}]*font-family:\s*["']?([^"';}]+)/g)].map(m => m[1].trim()));
    const fonts = Object.keys(FONTS).filter(f => used(f) && !faced.has(f)).flatMap(f => FONTS[f].map(([file, weight]) => [f, file, weight ? { weight } : {}]));
    for (const f of asked) if (!FONTS[f] && !faced.has(f)) notes.push(`The Studio does not have the font ${f}, so the next one in the page's list is drawn.`);
    return { notes, assets: [...assets], sounds, modules, scenes, index, fonts, name, three: /["']\+?three(\/addons\/[^"']*)?["']/.test(all),
      width: +rootTag['data-width'] || 1920, height: +rootTag['data-height'] || 1080, duration: +rootTag['data-duration'] };
  }
  /** What a person can change without touching the code: the page's own variables, else the words written in it. */
  function settings(index, extra = [], scenes = {}) {
    const json = (s, d) => { try { return JSON.parse(s.replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')); } catch (_) { return d; } };
    const declared = page => { const m = /data-composition-variables\s*=\s*(?:'([^']*)'|"([^"]*)")/.exec(page || ''); return m ? json(m[1] ?? m[2], []) : []; };
    let list = declared(index);
    if (!list.length) { // a page that only shows other scenes: their settings, as given to them there
      const hosts = [...index.matchAll(/<\w+\b[^>]*data-composition-src[^>]*>/gi)].map(m => attrs(m[0]));
      hosts.slice(0, 4).forEach((a, i) => { const given = json(a['data-variable-values'] || '{}', {}); for (const v of declared(scenes[clean(a['data-composition-src'])])) list.push({ ...v, default: given[v.id] ?? v.default, id: i ? `s${i + 1}-${v.id}` : v.id, label: hosts.length > 1 ? `${v.label || v.id} (${i + 1})` : v.label }); });
    }
    const seen = new Set(list.map(v => v.id)), type = v => ({ string: 'text', enum: 'choice', color: 'color', number: 'number', boolean: 'boolean' })[v.type] || (Array.isArray(v.options) ? 'choice' : 'text');
    return [...list, ...extra.filter(v => !seen.has(v.id))].filter(v => v && /^[\w-]{1,40}$/.test(v.id) && v.default != null && !/^(image|video|audio|file)$/.test(v.type) && typeof v.default !== 'object' && String(v.default).length <= 400).slice(0, 60).map(v => {
      const p = { id: v.id, label: v.label || v.id, type: type(v), default: v.default };
      if (p.type === 'color' && !/^#[0-9a-f]{6}$/i.test(v.default)) p.type = 'text';
      if (p.type === 'choice') { p.options = (v.options || []).map(o => String(o?.value ?? o)); if (!p.options.includes(String(v.default))) p.type = 'text'; }
      if (p.type === 'number') Object.assign(p, { min: v.min ?? Math.min(0, v.default * 2), max: v.max ?? Math.max(1, v.default * 2), ...(v.step != null ? { step: v.step } : {}) });
      return p;
    });
  }
  function needs(files) { const r = read(files); return { media: [...new Set([...r.assets.filter(a => MEDIA.test(a)), ...r.sounds.map(s => s.path)])], data: r.assets.filter(a => DATA.test(a)), notes: r.notes }; }
  function convert(files, { media = {}, data = {}, name = 'HyperFrames project', fps = 30, extra = [] } = {}) {
    const r = read(files), n = (v, d) => Number.isFinite(parseFloat(v)) ? parseFloat(v) : d;
    if (!r.duration) throw Error('The root of index.html needs data-duration.');
    for (const p of [...r.assets, ...r.sounds.map(s => s.path)]) if (!(DATA.test(p) ? data[p] : media[p])) throw Error(`${p} was not added.`);
    const scene = { width: r.width, height: r.height, index: r.index, scenes: r.scenes, fonts: r.fonts, settings: settings(r.index, extra, r.scenes) };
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
