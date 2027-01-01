/* Tries every ready-made scene in Doom's own engine and writes scenes/index.json with the ones that play.
 *
 *   node scenes/build.cjs                 all scenes (4 pages at once)
 *   node scenes/build.cjs name name …     only these; the rest of the index is kept
 *
 * A scene passes when it opens without an error, draws something, and moves. Its picture goes to scenes/posters/.
 * What failed, and why, is in scenes/failed.json.
 */
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), LIB = path.join(__dirname, 'library'), POSTERS = path.join(__dirname, 'posters');
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ttf: 'font/ttf', woff2: 'font/woff2' };
const only = process.argv.slice(2);

const PAGE = `<!doctype html><meta charset="utf-8"><body><script src="/libs/composition/clock.js"></script><script src="/libs/composition/motion.js"></script><script src="/libs/composition/manifest.js"></script><script src="/libs/composition/host.js"></script>
<script src="/libs/composition/from-hyperframes.js"></script><script src="/scene-library.js"></script><script>
let n = 0; const where = {};
async function look(item) {
  const read = f => fetch('/scenes/library/' + item.name + '/' + f), clip = await DoomScenes.clip(item, { media: async p => { const id = 'pic-' + (++n) + '.' + p.split('.').pop(); where[id] = item.name + '/' + p; return id; } });
  clip.id = 'try-' + (++n);
  const opts = { fps: 30, canvas: { width: clip.width, height: clip.height }, fetchFile: async id => { const r = await fetch('/scenes/library/' + where[id]); return { bytes: await r.arrayBuffer(), type: r.headers.get('Content-Type'), name: id }; } };
  const k = document.createElement('canvas'), s = Math.min(480 / clip.width, 480 / clip.height); k.width = Math.round(clip.width * s); k.height = Math.round(clip.height * s);
  const g = k.getContext('2d', { willReadFrequently: true }), marks = [], shots = []; let took = 0;
  try {
    for (const at of [.02, .3, .55, .8]) {
      const t0 = Date.now(), f = await DoomCompositions.frame(clip, clip.duration * at, opts); took = Math.max(took, at > .02 ? Date.now() - t0 : 0);
      g.clearRect(0, 0, k.width, k.height); g.drawImage(f.bitmap, 0, 0, k.width, k.height);
      const d = g.getImageData(0, 0, k.width, k.height).data; let ink = 0, lo = 255, hi = 0; for (let i = 0; i < d.length; i += 16) { if (d[i + 3] > 12) ink++; const l = d[i + 3] ? (d[i] + d[i + 1] + d[i + 2]) / 3 : 0; if (d[i + 3] > 12) { lo = Math.min(lo, l); hi = Math.max(hi, l); } }
      marks.push({ ink: ink / (d.length / 16), range: hi - lo, d: Uint8ClampedArray.from(d) }); shots.push(k.toDataURL('image/webp', .82));
    }
    const params = DoomCompositions.info(clip.id).parameters.length, differ = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 16) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 3] - b[i + 3]); return s / (a.length / 16); };
    let best = 1; for (const i of [1, 2, 3]) if (marks[i].range * marks[i].ink ** .3 > marks[best].range * marks[best].ink ** .3) best = i;
    const moves = Math.max(differ(marks[0].d, marks[1].d), differ(marks[1].d, marks[2].d), differ(marks[2].d, marks[3].d)), drawn = marks.some(m => m.ink > .002 && (m.range > 14 || m.ink < .98));
    return { ok: drawn && moves > .003, why: !drawn ? 'draws nothing' : moves <= .003 ? 'does not move' : '', params, took, clear: marks[best].ink < .97, width: clip.width, height: clip.height, duration: clip.duration, notes: clip.notes || [], poster: shots[best] };
  } finally { DoomCompositions.dispose(clip.id); }
}
</script>`;

function items() {
  const out = [];
  for (const name of fs.readdirSync(LIB).sort()) {
    const dir = path.join(LIB, name), meta = path.join(dir, 'registry-item.json'); if (!fs.existsSync(meta)) continue;
    const d = JSON.parse(fs.readFileSync(meta, 'utf8')), files = [];
    (function walk(at) { for (const e of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) { const p = at ? at + '/' + e.name : e.name; if (e.isDirectory()) walk(p); else if (!/registry-item\.json$|licen[cs]e|notice/i.test(p)) files.push(p); } })('');
    const own = (d.files || []).map(f => f.path).filter(p => /\.html$/.test(p) && files.includes(p)), whole = (p, inside) => { const root = [...fs.readFileSync(path.join(dir, p), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(inside ? '' : /<template[\s\S]*?<\/template>/gi, '').matchAll(/<\w+\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g)].map(m => m[0]).find(t => !/^<html/i.test(t) && /\sdata-composition-id=/.test(t) && !/data-composition-src/.test(t)); return !!root && /\sdata-duration=/.test(root); };
    const entry = [...own, 'demo.html', ...files.filter(f => /\.html$/.test(f))].find((p, i, l) => files.includes(p) && whole(p)) || files.filter(f => /\.html$/.test(f)).find(p => whole(p, true));
    out.push({ name, title: d.title, about: d.description, tags: d.tags || [], kind: d.type.split(':')[1], entry, files, seconds: d.duration, author: d.author, license: d.license, variables: d.variables, params: d.params });
  }
  return out;
}

(async () => {
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/try') { r.setHeader('Content-Type', 'text/html'); return r.end(PAGE); }
    const f = path.join(ROOT, u); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Type', MIME[f.split('.').pop()] || 'application/octet-stream'); r.setHeader('Access-Control-Allow-Origin', '*'); fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1'); await new Promise(ok => server.on('listening', ok));
  fs.mkdirSync(POSTERS, { recursive: true });
  const all = items(), todo = all.filter(i => !only.length || only.includes(i.name)), read = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')); } catch (_) { return null; } };
  const good = new Map((only.length ? read('index.json')?.scenes || [] : []).map(s => [s.name, s])), bad = only.length ? read('failed.json') || {} : {};
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu'] });
  const queue = [...todo]; let done = 0;
  await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => {
    let page; const fresh = async () => { await page?.close().catch(() => {}); page = await browser.newPage(); await page.goto(`http://127.0.0.1:${server.address().port}/try`); }; await fresh();
    for (let i; (i = queue.shift());) {
      delete bad[i.name]; good.delete(i.name); let r;
      if (!i.entry) r = { ok: false, why: 'has no page of its own' };
      else try { r = await Promise.race([page.evaluate(x => look(x), i), new Promise((_, no) => setTimeout(() => no(Error('took more than 40 seconds')), 40000))]); } catch (e) { r = { ok: false, why: e.message.replace(/^page\.evaluate: (Error: )?/, '').split('\n')[0].slice(0, 200) }; await fresh(); }
      if (r.ok) {
        fs.writeFileSync(path.join(POSTERS, i.name + '.webp'), Buffer.from(r.poster.split(',')[1], 'base64'));
        const { variables, params, seconds, ...keep } = i; good.set(i.name, JSON.parse(JSON.stringify({ ...keep, width: r.width, height: r.height, duration: r.duration, settings: r.params, clear: r.clear, slow: r.took > 1500 || undefined, notes: r.notes.length ? r.notes : undefined, params })));
      } else bad[i.name] = r.why;
      if (++done % 40 === 0) console.log(`${done} of ${todo.length}`);
    }
  }));
  await browser.close(); server.close();
  const sort = (a, b) => a.name.localeCompare(b.name), scenes = [...good.values()].sort(sort);
  fs.writeFileSync(path.join(__dirname, 'index.json'), JSON.stringify({ scenes }, null, 0) + '\n'); fs.writeFileSync(path.join(__dirname, 'failed.json'), JSON.stringify(bad, null, 1) + '\n');
  console.log(`${scenes.length} play, ${Object.keys(bad).length} do not`);
  const why = {}; for (const w of Object.values(bad)) { const k = w.replace(/["'`][^"'`]*["'`]|[\w-]+\.html|\d+/g, '…').slice(0, 90); why[k] = (why[k] || 0) + 1; } console.log(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${n} × ${k}`).join('\n'));
})();
