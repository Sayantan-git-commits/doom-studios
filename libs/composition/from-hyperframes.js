/* Turns an HTML project (a plain page, or a folder in the HyperFrames format) into a Studio video project: one composition clip that plays the pages as they are,
   and its sounds as audio clips on the Studio timeline. Text work only, so it runs in the browser and in Node.
     needs(files, {seconds, width, height}) -> {media: [paths to upload], data: [paths to read as data: addresses], notes}
     A plain page has no data-composition-id: its length (seconds) has to be given, its size may be.
     A page in an <iframe> (src: a file of the project, or srcdoc) becomes a project of its own inside this one ("pages"), on the same clock.
     convert(files, {media, data})   -> the project. media: {path: library id}, data: {path: "data:…;base64,…"}
   files: {path: text} for .html, .js, .css; any other file by name with null. */
(root => {
  'use strict';
  const MEDIA = /\.(png|jpe?g|webp|mp4|webm|mov|m4v|mkv)$/i, FOOTAGE = /\.(mp4|webm|mov|m4v|mkv)$/i, SOUND = /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i, DATA = /\.(ttf|otf|woff2?|svg|gif|avif|json|lottie|glb|wasm|bin|hdr|csv|txt)$/i;
  // Fonts HyperFrames knows by name, as the Studio has them.
  const FONTS = { Cinzel: [['Cinzel[wght].ttf', '400 900']], 'Dancing Script': [['DancingScript-Bold.ttf', '400 700']], Inconsolata: [['Inconsolata[wdth,wght].ttf', '200 900']],
    Inter: [['Inter[opsz,wght].ttf', '100 900']], Montserrat: [['Montserrat[wght].ttf', '100 900']], 'Playfair Display': [['PlayfairDisplay[wght].ttf', '400 900']], 'Archivo Black': [['ArchivoBlack-Regular.ttf']], Anton: [['Anton-Regular.ttf']], Gelasio: [['Gelasio[wght].ttf', '400 700']], Caveat: [['Caveat-Bold.ttf', '400 700']],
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
  const EFFECTS = /^(gain|highpass|lowpass|peaking|lowshelf|highshelf|compressor|limiter|truepeak|gate|saturate|bitcrush|pitchshift|delay|chorus|phaser|reverb)$/, MOVES = /^(gain|highpass|lowpass|peaking|lowshelf|highshelf)$/;
  // Libraries a page may load from the web; the Studio has its own copy in vendor/.
  const LIBS = [[/CustomEase(\.min)?\.js/, 'CustomEase.min.js'], [/MotionPathPlugin(\.min)?\.js/, 'MotionPathPlugin.min.js'], [/\bd3(\.min)?\.js/, 'd3.min.js'], [/topojson-client(\.min)?\.js/, 'topojson-client.min.js']];
  const clean = p => { const out = []; for (const s of p.split(/[?#]/)[0].split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
  const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], m[2] ?? m[3]]));
  const beside = (from, to) => clean(from.split('/').slice(0, -1).concat(to).join('/'));

  /** A page without the format's marks: its body becomes the root. */
  function plainPage(html, o) {
    if (!(+o.seconds > 0)) throw Error('This page does not say how long it is. Give "seconds", or put data-composition-id and data-duration on its root.');
    const mark = ` data-composition-id="page" data-no-timeline data-start="0" data-duration="${+o.seconds}" data-width="${+o.width || 1920}" data-height="${+o.height || 1080}"`;
    if (/<body\b/i.test(html)) return html.replace(/<body\b/i, '<body' + mark);
    const head = /<\/head>/i.exec(html); // a fragment: what stands before </head> stays in the head
    return head ? html.slice(0, head.index + head[0].length) + `<body${mark}>` + html.slice(head.index + head[0].length).replace(/<\/html>\s*$/i, '') + '</body></html>' : `<!doctype html><html><body${mark}>${html}</body></html>`;
  }
  const tagsOf = html => [...html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').matchAll(/<[a-z][\w-]*\b(?:"[^"]*"|'[^']*'|[^"'>])*>/gi)].map(m => m[0]);
  const hasRoot = html => tagsOf(html).some(t => /\sdata-composition-id\s*=/.test(t) && !/^<html\b/i.test(t) && !/\sdata-composition-src\s*=/.test(t));
  /** data-start as a number, or after another element: "intro + 0.5". */
  function startIn(tags, a, seen = new Set()) {
    const raw = String(a['data-start'] ?? 0).trim(); if (/^-?[\d.]+$/.test(raw)) return +raw;
    const m = /^([\w-]+)(?:\s+([+-])\s+([\d.]+))?$/.exec(raw), other = m && tags.map(attrs).find(x => x.id === m[1]); if (!other || seen.has(m[1])) return 0; seen.add(m[1]);
    return startIn(tags, other, seen) + (parseFloat(other['data-duration']) || 0) + (m[3] ? (m[2] === '-' ? -1 : 1) * m[3] : 0);
  }

  const text = s => s.replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const json = s => { try { return JSON.parse(s); } catch (_) { return JSON.parse(text(s)); } };
  /** The effects of a sound as the Studio keeps them (studio_sound.py), with the curves that move their settings. */
  function effects(raw, lanes, say) {
    const q = json(raw); if (!Array.isArray(q.nodes)) throw Error('no nodes');
    return q.nodes.filter(e => e && e.enabled !== false).map(e => {
      const auto = {}; for (const l of lanes) { const m = /^fx\.(.+)\.(\w+)$/.exec(l.target); if (!m || m[1] !== e.id) continue; if (MOVES.test(e.type) && /^(frequency|gain|q)$/.test(m[2])) auto[m[2]] = l.points; else say(`the curve of "${m[2]}" on ${e.type} stays at its first value`); }
      if (!EFFECTS.test(e.type)) say(`the effect "${e.type}" is not known`);
      const first = Object.fromEntries(lanes.filter(l => l.target.startsWith(`fx.${e.id}.`) && l.points.length).map(l => [l.target.split('.').pop(), l.points[0][1]]));
      return { type: e.type, params: { ...e.params, ...first }, ...(Object.keys(auto).length ? { auto } : {}) };
    }).filter(e => EFFECTS.test(e.type));
  }

  function read(given, opts = {}) {
    const entry = opts.entry || 'index.html', deep = opts.deep || 0, inner = []; let files = { ...given };
    const notes = [], asked = new Set(), maps = {}, assets = new Set(), sounds = [], modules = new Map(), names = Object.keys(files);
    if (typeof files[entry] !== 'string') throw Error(`This folder has no ${entry}.`);
    /** Pages inside a page: each gets a number, and its own file when it is written in srcdoc. */
    const framed = (from, html) => html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|<iframe\b((?:"[^"]*"|'[^']*'|[^"'>])*)>(?:\s*<\/iframe>)?/gi, (all, other, head) => {
      if (head === undefined) return all;
      const a = attrs(head); let at;
      if (a.srcdoc) { at = beside(from, `in-page-${inner.length + 1}.html`); files[at] = text(a.srcdoc); }
      else { at = a.src && !/^(https?:)?\/\//.test(a.src) && a.src !== 'about:blank' ? [beside(from, a.src), clean(a.src)].find(x => typeof files[x] === 'string') : null;
        if (!at) { if (a.src && a.src !== 'about:blank') notes.push(`${from}: the page ${a.src} in an <iframe> was left empty. Only render_html can take a picture of a page on the web; other pages have to be in the folder.`); at = `empty-${inner.length + 1}.html`; files[at] = '<body></body>'; } }
      if (deep > 2) throw Error('Pages inside pages go three deep at most.');
      inner.push(at); return `<iframe${head.replace(/\s(src|srcdoc|sandbox|loading)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/gi, '').replace(/\/\s*$/, '')} data-doom-page="${inner.length - 1}"></iframe>`;
    });
    files[entry] = framed(entry, files[entry]);
    const plain = !hasRoot(files[entry]);
    if (plain) files[entry] = plainPage(files[entry], opts);
    const find = (from, p) => [clean(p), beside(from, p)].find(x => Object.hasOwn(files, x));
    const specifier = (from, s) => {
      const key = Object.keys(maps).filter(k => k === s || k.endsWith('/') && s.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (key && !/^three(\/|$)/.test(key)) { s = maps[key] + s.slice(key.length); from = entry; }
      s = s.replace(/^https?:\/\/[^/]+\/npm\//, '').replace(/\/?\+esm$/, '').replace(/^three@[\d.]+(?=\/|$)/, 'three').replace(/\/$/, '');
      if (/three(\.module)?(\.min)?\.js$/.test(s) || s === 'three') return 'three';
      const add = /(?:addons|examples\/jsm)\/(.+\.js)$/.exec(s); if (add) return 'three/addons/' + add[1];
      const at = find(from, s); if (!at || typeof files[at] !== 'string') throw Error(`${from} imports "${s}", which is not in the folder.`);
      load(at); return 'hf/' + at;
    };
    const imports = (from, js) => js.replace(/((?:^|[;\n}])\s*(?:import|export)\b[^;"'()]*?\bfrom\s*|\bimport\s*\(\s*|(?:^|[;\n}])\s*import\s*)(["'])([^"'\n]+)\2/g, (all, a, q, s) => a + q + specifier(from, s) + q);
    const picks = (from, js) => js.replace(/(['"`])([^'"`\n]*\[(?:src|href)[\^$*]?=)(?!\1)(['"])((?:\.?\/)?[\w@./-]+\.\w{2,5})\3(\][^'"`\n]*)\1/g, (all, q, a, i, p, z) => { const at = find(from, p); return at && (MEDIA.test(at) || DATA.test(at)) ? (assets.add(at), `DOOM.link(${q}${a}${i}asset:${name(at)}${i}${z}${q})`) : all; }); // 'img[src="a.png"]' looks for the address the picture has here
    const inCode = (from, js) => picks(from, imports(from, js)).replace(/(["'`])((?:\.?\/)?[\w@./-]+\.\w{2,5})\1/g, (all, q, p) => { const at = find(from, p); return at && (MEDIA.test(at) || DATA.test(at)) ? (assets.add(at), `DOOM.file(${JSON.stringify(name(at))})`) : all; });
    const inPage = (from, s) => s.replace(/(["'(])\s*((?:\.?\/)?[^"'()\s]+\.\w{2,5})\s*(?=["')])/g, (all, q, p) => { const at = find(from, p); return at && (MEDIA.test(at) || DATA.test(at)) ? (assets.add(at), `${q}asset:${name(at)}`) : all; });
    /** A style sheet with its own addresses made right, and the sheets it imports in it. */
    const sheet = (at, seen = []) => inPage(at, files[at].replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g, (all, p) => { const to = find(at, p); return to && typeof files[to] === 'string' && !seen.includes(to) ? sheet(to, [...seen, at]) : (notes.push(`${at}: the style sheet ${p} was left out.`), ''); }));
    function load(at) { if (modules.has(at)) return; modules.set(at, ''); modules.set(at, inCode(at, files[at])); }
    function page(file, offset) {
      let html = file === entry ? files[file] : framed(file, files[file]);
      for (const [, m] of html.matchAll(/<script\b[^>]*importmap[^>]*>([\s\S]*?)<\/script>/gi)) try { Object.assign(maps, JSON.parse(m).imports); } catch (_) {}
      html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, tag => { for (const [, f] of tag.matchAll(/family=([^:&"']+)/g)) asked.add(decodeURIComponent(f).replace(/\+/g, ' ')); if (/fonts\.googleapis/.test(tag)) return ''; const at = find(file, attrs(tag).href || ''); if (at && files[at]) return `<style>${sheet(at)}</style>`; notes.push(`${file}: the style sheet ${attrs(tag).href} was left out.`); return ''; });
      const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi).map(part => {
        const m = /^<script\b([^>]*)>([\s\S]*?)<\/script>$/i.exec(part); if (!m) return inPage(file, part);
        const a = attrs(m[1]); if (a.type === 'importmap') return ''; if (/json/.test(a.type || '')) return part;
        if (a.src) {
          const web = /^web\//.test(a.src) && find(file, a.src); // fetched from the web for this page (studio_html.py)
          if (web && typeof files[web] === 'string') return `<script${a.type === 'module' ? ' type="module"' : ''}>${files[web].replace(/<\/script/gi, '<\\/script')}</script>`;
          if (/gsap(\.min)?\.js/.test(a.src)) return '';
          const old = /three@?[\w.]*\/(?:build\/)?three(?:\.min)?\.js$|\/three\.js\/r\d+\/three(?:\.min)?\.js$/.test(a.src) ? '+three' : (/three@[\d.]+\/examples\/js\/(.+\.js)$/.exec(a.src) || [])[1]; if (old) return `<script data-lib="${old[0] === '+' ? old : '+three/addons/' + old}"></script>`;
          const lib = LIBS.find(([is]) => is.test(a.src)); if (lib) return `<script data-lib="${lib[1]}"></script>`;
          const at = find(file, a.src); if (at && typeof files[at] === 'string' && !/node_modules/.test(at) ) return `<script${a.type === 'module' ? ' type="module"' : ''}>${inCode(at, files[at]).replace(/<\/script/gi, '<\\/script')}</script>`;
          throw Error(`${file} needs ${a.src}. The Studio has GSAP and three.js; other libraries must be plain script files in the project folder.`);
        }
        return `<script${a.type === 'module' ? ' type="module"' : ''}>${inCode(file, m[2])}</script>`;
      });
      const out = parts.join(''), tags = tagsOf(html);
      html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(audio|video)\b((?:"[^"]*"|'[^']*'|[^"'>])*)>([\s\S]*?)<\/\1>/gi, (all, kind, head, inner) => { // the sound of <audio> and of footage that keeps its own
        const a = attrs(head), at = find(file, a.src || attrs((/<source\b[^>]*>/i.exec(inner) || [''])[0]).src || ''), film = /video/i.test(kind), still = / data-hidden(?=[\s=>]|$)/.test(head);
        if (film && (still || !(a['data-has-audio'] === 'true' || plain && !/\smuted(?=[\s=]|$)/i.test(head)))) { if (!at) notes.push(`${file}: a video was not found (${a.src || 'no src'}).`); return ''; }
        if (still) return '';
        if (!at || !(SOUND.test(at) || FOOTAGE.test(at))) { notes.push(`${file}: a sound was left out (${a.src || 'no src'}).`); return ''; }
        let gain = null, lanes = [];
        if (a['data-automation']) try {
          lanes = (json(a['data-automation']).lanes || []).map(l => ({ target: String(l.target), points: l.points.map(p => [+p.t, +p.v]).filter(p => p.every(Number.isFinite)).sort((x, y) => x[0] - y[0]).slice(0, 512) }));
          for (const l of lanes) if (l.target === 'volume') gain = l.points.slice(0, 200); else if (!l.target.startsWith('fx.')) notes.push(`${file}: the "${l.target}" curve of ${at} is not carried over.`);
        } catch (_) { notes.push(`${file}: the volume curve of ${at} could not be read.`); }
        const bus = a['data-audio-group'] && tags.map(attrs).find(x => x.id === a['data-audio-group'] && 'data-composition-id' in x === false && x !== a && (x['data-fx-chain'] || x['data-volume'])), fx = [];
        for (const from of [a, bus]) if (from?.['data-fx-chain']) try { fx.push(...effects(from['data-fx-chain'], from === a ? lanes : [], w => notes.push(`${file}: ${w} (${at}).`))); } catch (_) { notes.push(`${file}: the sound effects on ${at} could not be read.`); }
        if (bus?.['data-automation']) notes.push(`${file}: the curves of the sound group ${bus.id} are not carried over.`);
        sounds.push({ path: at, a, offset, start: startIn(tags, a), gain, fx, loop: /\sloop(?=[\s=]|$)/i.test(head), level: bus ? parseFloat(bus['data-volume'] ?? 1) || 0 : 1 }); return '';
      });
      for (const [tag] of out.matchAll(/<\w+\b[^>]*data-composition-src[^>]*>/gi)) {
        const a = attrs(tag), at = clean(a['data-composition-src']); if (typeof files[at] !== 'string') throw Error(`The scene file ${at} is missing.`);
        if (!scenes[at]) { scenes[at] = ' '; scenes[at] = page(at, offset + startIn(tags, a)); }
      }
      return out;
    }
    const slugs = opts.slugs || new Map();
    function name(at) { if (DATA.test(at)) return at.replace(/[^\w@./-]/g, '_'); if (!slugs.has(at)) slugs.set(at, `f${slugs.size + 1}_${at.split('/').pop().replace(/[^\w-]/g, '_').slice(0, 30)}`); return slugs.get(at); }
    const scenes = {}, index = page(entry, 0), all = [index, ...Object.values(scenes), ...modules.values()].join('\n');
    const rootTag = [...index.matchAll(/<(?!html\b)\w+\b[^>]*data-composition-id[^>]*>/gi)].map(m => attrs(m[0])).find(a => !a['data-composition-src']); if (!rootTag) throw Error(`${entry} has no root with data-composition-id.`);
    const pages = [];
    for (let i = 0; i < inner.length; i++) {
      const r = read(files, { entry: inner[i], deep: deep + 1, slugs, seconds: +rootTag['data-duration'] }), m = code(r);
      notes.push(...r.notes); sounds.push(...r.sounds); for (const x of r.assets) assets.add(x);
      pages.push({ ...m, name: inner[i], capture: 'dom', assetNames: r.assets.filter(x => MEDIA.test(x)).map(name), fileNames: r.assets.filter(x => DATA.test(x)).map(name) });
    }
    const used = f => new RegExp(`["':,\\s]${f}(?![\\w-])`).test(all), faced = new Set([...all.matchAll(/@font-face\s*{[^}]*font-family:\s*["']?([^"';}]+)/g)].map(m => m[1].trim()));
    const fonts = Object.keys(FONTS).filter(f => used(f) && !faced.has(f)).flatMap(f => FONTS[f].map(([file, weight]) => [f, file, weight ? { weight } : {}]));
    for (const f of asked) if (!FONTS[f] && !faced.has(f)) notes.push(`The Studio does not have the font ${f}, so the next one in the page's list is drawn.`);
    return { plain, pages, timers: /\bset(Timeout|Interval)\b/.test(all) || pages.some(p => p.timers), notes, assets: [...assets], sounds, modules, scenes, index, fonts, name, three: /["']\+?three(\/addons\/[^"']*)?["']/.test(all),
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
  /** The code that plays a page: the same for a film and for a page inside one. */
  function code(r, extra = []) {
    const scene = { width: r.width, height: r.height, index: r.index, scenes: r.scenes, fonts: r.fonts, plain: r.plain, timers: r.timers, pages: r.pages, settings: settings(r.index, extra, r.scenes) };
    return { timers: r.timers, deps: r.three ? ['gsap', 'three'] : ['gsap'],
      modules: { ...Object.fromEntries([...r.modules].map(([k, v]) => ['hf/' + k, v])), 'hf-project': 'export default ' + JSON.stringify(scene).replace(/\u2028|\u2029/g, '') + ';' },
      source: `// Made from an HTML project. Its pages and scenes are in "modules".\nimport project from 'hf-project';\nimport hyperframes from 'doom/components/hyperframes.js';\nDOOM.composition(hyperframes(project));\n` };
  }
  function needs(files, opts) { const r = read(files, opts); return { media: [...new Set([...r.assets.filter(a => MEDIA.test(a)), ...r.sounds.map(s => s.path)])], data: r.assets.filter(a => DATA.test(a)), notes: r.notes }; }
  function convert(files, { media = {}, data = {}, name = 'HTML film', fps = 30, extra = [], ...opts } = {}) {
    const r = read(files, opts), n = (v, d) => Number.isFinite(parseFloat(v)) ? parseFloat(v) : d;
    if (!r.duration) throw Error('The root of index.html needs data-duration.');
    for (const p of [...r.assets, ...r.sounds.map(s => s.path)]) if (!(DATA.test(p) ? data[p] : media[p])) throw Error(`${p} was not added.`);
    const { timers, ...play } = code(r, extra);
    const clip = { kind: 'composition', track: 'v1', start: 0, duration: r.duration, name, capture: 'dom', width: r.width, height: r.height, ...play,
      assets: Object.fromEntries(r.assets.filter(a => MEDIA.test(a)).map(a => [r.name(a), media[a]])), files: Object.fromEntries(r.assets.filter(a => DATA.test(a)).map(a => [r.name(a), data[a]])) };
    const audio = r.sounds.map(s => ({ ...s, at: s.offset + s.start })).filter(s => s.at < r.duration).map(({ path, a, at, gain, fx, loop, level }) => ({ kind: 'audio', media: media[path], track: /voice|vo[-_]|narrat/i.test(`${path} ${a.id}`) ? 'a2' : 'a1', start: at, duration: Math.min(n(a['data-duration'], Infinity), r.duration - at), ...(gain?.length ? { gain } : {}), ...(fx.length ? { fx } : {}), ...(loop ? { loop: true } : {}), in: n(a['data-media-start'], 0),
      speed: n(a['data-playback-rate'], 1), volume: Math.min(2, n(a['data-volume'], 1) * level), fadeIn: n(a['data-fade-in'], 0), fadeOut: n(a['data-fade-out'], 0) }));
    return { version: 1, name, endCard: false, canvas: { preset: r.width > r.height ? 'landscape' : 'reel', width: r.width, height: r.height, fps }, clips: [clip, ...audio], notes: r.notes };
  }
  const api = { needs, convert, FONTS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DoomFromHyperframes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
