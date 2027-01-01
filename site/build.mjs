// Builds the site into dist/. Run: npm run build. SITE_URL sets the address; on Vercel the project's own address is used.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pages, KINDS, GIT, MAKER, UPDATED, UPDATED_WORDS } from './src/pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(here, ...p), OUT = at('dist');
const SITE = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:4173')).replace(/\/$/, '');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(at('dist/a'), { recursive: true });
const text = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hash = b => createHash('sha256').update(b).digest('hex').slice(0, 8), kept = new Map();
const keep = (name, data) => { const e = path.extname(name), f = `/a/${path.basename(name, e)}-${hash(data)}${e}`; fs.writeFileSync(at('dist' + f), data); return f; };
const asset = name => { if (!kept.has(name)) kept.set(name, keep(name, fs.readFileSync(at('assets', name)))); return kept.get(name); };

// the scenes of the studio, each in the first kind that fits
const scenes = JSON.parse(fs.readFileSync(at('../scenes/index.json'), 'utf8')).scenes;
// pictures with other companies' names or screens in them, or with nothing to see, are left out here
const BARE = /^(caption-|lt-|ios26|macos|parallax-(un)?zoom|vfx-text|mk-(clone|emphasis|progress|specs|usage|line|callout)|typewriter|yt-|x-|tiktok|instagram|spotify|reddit|slack|chatgpt|claude|ai-|apple|converge|logo-outro|north-korea|nyc|vpn|social-proof|store-badge|message-thread|notes-|number-wheel|avatar-match|separator|carousel-|extended|hw-(write|path)|scroll-feed|state-chip|whip|trust|transitions-|camcorder|blue-sweater|share-sheet|week-in)/;
const fits = (s, words) => { const all = [...s.tags, ...s.name.split('-')]; return words.split(' ').some(w => all.some(t => t === w || t.startsWith(w))); };
const groups = KINDS.map(([w, name]) => ({ w, name, id: name.toLowerCase().replace(/ /g, '-'), list: [] })), rest = { name: 'More', id: 'more', list: [] }; groups.push(rest);
for (const s of scenes) { const bare = BARE.test(s.name), f = at('../scenes/posters', s.name + '.webp'); (groups.find(g => g.w && fits(s, g.w)) || rest).list.push({ title: text(s.title), about: text(s.about.replace(/ for HyperFrames( videos)?/g, '').replace(/HyperFrames |HeyGen /g, m => m[3] === 'G' ? 'the product ' : '')), picture: bare || !fs.existsSync(f) || s.height > s.width ? '' : keep(s.name + '.webp', fs.readFileSync(f)) }); }

const three = at('../lib3d/vendor/three'), js = await build({ entryPoints: [at('src/main.js')], bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', outdir: at('dist/a'), entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', metafile: true, alias: { 'three/addons': path.join(three, 'examples/jsm'), three: path.join(three, 'build/three.module.js') }, logLevel: 'warning' });
const main = '/a/' + path.basename(Object.keys(js.metafile.outputs).find(f => /main-\w+\.js$/.test(f)));
const css = keep('style.css', fs.readFileSync(at('src/style.css'), 'utf8').replace(/url\(([\w.-]+)\)/g, (_, f) => `url(${asset(f)})`));
const files = { film1: asset('film-1.webp'), film2: asset('film-2.webp'), clap: asset('clap.webp') };

const list = pages(scenes.length), menu = list.filter(p => !p.home), org = { '@type': 'Organization', '@id': SITE + '/#maker', name: 'Doom Studios', url: SITE + '/', logo: SITE + asset('icon-512.png'), sameAs: [GIT], founder: { '@id': SITE + '/#person' } };
const person = { '@type': 'Person', '@id': SITE + '/#person', name: MAKER.name, url: MAKER.github, sameAs: [MAKER.github] };
const facts = p => { const page = SITE + (p.home ? '/' : p.path), g = [org, person, { '@type': 'WebSite', '@id': SITE + '/#site', name: 'Doom Studios', url: SITE + '/', inLanguage: 'en', publisher: { '@id': SITE + '/#maker' } }, { '@type': 'WebPage', '@id': page, url: page, name: p.title, description: p.description, inLanguage: 'en', dateModified: UPDATED, isPartOf: { '@id': SITE + '/#site' }, about: { '@id': SITE + '/#app' } }];
  const app = { '@type': 'SoftwareApplication', '@id': SITE + '/#app', name: 'Doom Studios', url: SITE + '/', applicationCategory: 'MultimediaApplication', operatingSystem: 'Windows, Linux', softwareRequirements: 'Python 3.11, Node.js 20, FFmpeg', description: list[0].description, image: SITE + asset('og.jpg'), downloadUrl: GIT, license: GIT + '/blob/main/LICENSE', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@id': SITE + '/#person' }, publisher: { '@id': SITE + '/#maker' }, featureList: ['Poster design with layers and templates', 'Video timeline with captions, voices and music', `${scenes.length} ready animated scenes`, 'HTML to MP4', '3D objects', 'MCP server with 83 tools for Claude, Codex, Cursor and other agents'] };
  g.push(p.home ? app : { '@type': 'SoftwareApplication', '@id': SITE + '/#app', name: 'Doom Studios', url: SITE + '/', applicationCategory: 'MultimediaApplication', operatingSystem: 'Windows, Linux', offers: app.offers });
  if (p.home) g.push({ '@type': 'VideoObject', name: 'Made in Doom Studios: ten ready scenes', description: 'A 20 second film of ten ready scenes, cut and exported in Doom Studios.', thumbnailUrl: SITE + asset('made-in-doom.webp'), contentUrl: SITE + asset('made-in-doom.mp4'), uploadDate: UPDATED + 'T00:00:00Z', duration: 'PT20S' });
  else g.push({ '@type': 'BreadcrumbList', itemListElement: [['Doom Studios', SITE + '/'], [p.name, page]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': g }).replace(/</g, '\\u003c'); };

const shell = (p, body, extra = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(p.title)}</title>
<meta name="description" content="${text(p.description)}">
${p.missing ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${p.home ? '/' : p.path}"><meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<meta property="og:type" content="website"><meta property="og:site_name" content="Doom Studios"><meta property="og:title" content="${text(p.title)}"><meta property="og:description" content="${text(p.description)}"><meta property="og:url" content="${SITE}${p.home ? '/' : p.path}"><meta property="og:image" content="${SITE}${asset('og.jpg')}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Doom, the mascot of Doom Studios, beside the words Posts, 3D and films from one studio"><meta name="twitter:card" content="summary_large_image">`}
<meta name="author" content="${MAKER.name}"><meta name="theme-color" content="#ffa54d"><link rel="icon" href="${asset('icon-48.png')}" sizes="48x48" type="image/png"><link rel="apple-touch-icon" href="${asset('icon-180.png')}">
<link rel="preload" href="${asset('headline.woff2')}" as="font" type="font/woff2" crossorigin><link rel="preload" href="${asset('recursive.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${css}"><script type="module" src="${main}"></script>
${p.missing ? '' : `<script type="application/ld+json">${facts(p)}</script>`}
</head>
<body class="${p.home ? 'home' : 'page'}">
<a class="skip" href="#main">Skip to the content</a>
<header class="head"><a class="brand" href="/"><img src="${asset('mark.webp')}" width="160" height="195" alt=""><span>Doom Studios</span></a>
<nav aria-label="Pages">${menu.map(m => `<a href="${m.path}"${m === p ? ' aria-current="page"' : ''}>${m.name}</a>`).join('')}</nav><a class="cta small" href="${GIT}">GitHub</a></header>
<main id="main">${body}</main>
<footer class="foot blood" id="contact"><div class="wrap"><p class="big" aria-hidden="true">Cut. Print it.</p>
<div class="credit"><div><h2>Made by ${MAKER.name}</h2><p>Questions, ideas or work to talk about? Write to me.</p></div><address><a class="cta amber" href="mailto:${MAKER.email}">${MAKER.email}</a> <a class="cta ghost" href="${MAKER.github}">GitHub profile</a></address></div><div class="foot-row"><p>Doom Studios makes posts, 3D objects and films on your own computer. Updated <time datetime="${UPDATED}">${UPDATED_WORDS}</time>.</p><nav aria-label="Footer"><a href="/">Home</a>${menu.map(m => `<a href="${m.path}">${m.name}</a>`).join('')}<a href="${GIT}">Code on GitHub</a><a href="${GIT}/blob/main/LICENSE">MIT licence</a><a href="${GIT}/issues">Report a problem</a></nav></div></div></footer>
${extra}
</body>
</html>
`;
const bar = body => { const clips = [...body.matchAll(/<section class="([^"]+)" id="([\w-]+)" data-clip="([^"]+)"/g), [0, 0, 'contact', 'Contact']]; return `<div class="bar" role="region" aria-label="Tour of this page"><button type="button" data-rewind aria-label="Rewind to the start"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14L2 12zM22 5v14l-10-7z"/></svg></button><button type="button" data-play aria-label="Play the tour" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="go" d="M6 4l15 8-15 8z"/><path class="halt" d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button><p class="clock" aria-hidden="true">00:00</p><nav class="line" aria-label="Parts of this page">${clips.map(([, , id, name]) => `<a href="#${id}"><span>${name}</span></a>`).join('')}<i class="needle" aria-hidden="true"></i></nav></div>\n<script type="application/json" id="files">${JSON.stringify(files)}</script>`; };
for (const p of list) { const body = p.body(asset, { groups: groups.filter(g => g.list.length) }); fs.writeFileSync(path.join(OUT, p.file), shell(p, body, p.home ? bar(body) : '')); }
fs.writeFileSync(at('dist/404.html'), shell({ missing: true, title: 'This page does not exist | Doom Studios', description: 'This address has no page on the Doom Studios site.' }, `<section class="top amber"><div class="wrap"><h1>This frame is missing</h1><p class="lead">There is no page at this address. It may have moved, or the link has a mistake in it.</p><p><a class="cta" href="/">Go to the start</a></p></div></section>`));
fs.writeFileSync(at('dist/robots.txt'), ['# Everyone may read this site: search engines, AI search and AI training.', ...['*', 'Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'Claude-SearchBot', 'Claude-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'CCBot'].map(b => 'User-agent: ' + b), 'Allow: /', '', `Sitemap: ${SITE}/sitemap.xml`, ''].join('\n'));
fs.writeFileSync(at('dist/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map(p => `<url><loc>${SITE}${p.home ? '/' : p.path}</loc><lastmod>${UPDATED}</lastmod></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(at('dist/llms.txt'), `# Doom Studios\n\n> ${list[0].description}\n\n## Pages\n\n${list.map(p => `- [${p.name}](${SITE}${p.home ? '/' : p.path}): ${p.description}`).join('\n')}\n\n## Code and guides\n\n- [Source code](${GIT}): the whole studio\n- [MCP tools](${GIT}/blob/main/MCP.md): what Claude or another agent can call\n- [Code scenes](${GIT}/blob/main/COMPOSITIONS.md): how HTML, GSAP and three.js scenes are written\n- [Servers](${GIT}/blob/main/DEPLOY.md): settings for running it on a server\n\n## Facts\n\n- Runs on Windows and Linux with Python 3.11+, Node.js 20+ and FFmpeg\n- ${scenes.length} ready scenes, 1,180 poster templates, 1,436 text designs, 83 MCP tools\n- Saves PNG, JPG, PDF, SVG and MP4 (up to 4K)\n- Works with Claude Code, Claude Desktop, Codex, Cursor, Gemini CLI, GitHub Copilot and other agents that can start a local MCP server\n- Code under the MIT licence\n- Made by ${MAKER.name} (${MAKER.github}), ${MAKER.email}\n- Updated ${UPDATED}\n`);
console.log(`Built ${list.length} pages for ${SITE}. ${groups.map(g => g.name + ' ' + g.list.length).join(', ')}`);
