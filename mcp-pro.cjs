'use strict';
// A fixed bridge from the agent tools (studio_mcp_pro.py) to the editor's own editing actions (editor-ops.js).
// It reads one JSON request on stdin and writes one JSON answer; it never evaluates agent input.
global.window = {};
require('./assets.js');
const assets = window.STUDIO_ASSETS || {};
require('./core.js');
require('./editor-ops.js');
const C = window.StudioCore, O = window.StudioOps;

// Short picture names stay short in answers: Studio assets are put in for the editing and named again afterwards, and the
// tools' own references (studio-picture:, studio-3d:, studio-background:) are held aside under a file-like name and put back.
let held = [];
const everyLayer = (s, f) => { for (const t of s.layers || []) f(t); for (const p of s.pages || []) if (p && Array.isArray(p.layers) && p.layers !== s.layers) for (const t of p.layers) f(t); };
function check(project) {
  if (!project || typeof project !== 'object' || !Array.isArray(project.layers)) throw Error('Send a Studio project: {canvas, layers, …}.');
  const s = JSON.parse(JSON.stringify(project));
  everyLayer(s, t => {
    if (typeof t.src !== 'string') return;
    if (t.src.startsWith('studio-asset:')) { const k = t.src.slice(13); if (!Object.hasOwn(assets, k)) throw Error(`Unknown Studio asset "${k}".`); t.src = assets[k]; }
    else if (/^studio-[a-z0-9]+:/.test(t.src)) { held.push(t.src); t.src = `ref-hold/${held.length - 1}.png`; }
  });
  if (C.validate) C.validate(s);
  return s;
}
function shorten(s, keepAssets) {
  if (!s || typeof s !== 'object') return s;
  everyLayer(s, t => {
    if (typeof t.src !== 'string') return;
    const m = /^ref-hold\/(\d+)\.png$/.exec(t.src);
    if (m) t.src = held[+m[1]];
    else if (!keepAssets && t.src.startsWith('data:')) { const k = Object.keys(assets).find(k => assets[k] === t.src); if (k) t.src = 'studio-asset:' + k; }
  });
  return s;
}

function run(r) {
  switch (r.action) {
    case 'ops':
      return {
        ops: Object.fromEntries(Object.entries(O.OPS).map(([k, v]) => [k, { help: v.help, args: v.args || {} }])),
        formats: Object.fromEntries(Object.entries(O.FORMATS).map(([k, v]) => [k, { width: v[0], height: v[1] }])),
      };
    case 'apply': {
      if (!Array.isArray(r.steps) || !r.steps.length || r.steps.length > 200) throw Error('Send steps: a list of 1 to 200 {op, …} edits.');
      const out = [];
      let s = check(r.project);
      r.steps.forEach((step, i) => {
        if (!step || typeof step.op !== 'string' || !O.OPS[step.op]) throw Error(`Step ${i + 1}: there is no edit called "${step && step.op}". Ask editing_options for the list.`);
        try { const got = O.apply(s, step); s = got.state; out.push(got.result === undefined ? null : got.result); }
        catch (e) { throw Error(`Step ${i + 1} (${step.op}): ${e.message}`); }
      });
      return { project: shorten(s), results: out };
    }
    case 'resize': return { project: shorten(O.resized(check(r.project), { width: r.width, height: r.height, format: r.format })) };
    case 'fields': return { fields: O.bulkFields(check(r.project)) };
    case 'bulk': {
      const rows = typeof r.csv === 'string' && r.csv.trim() ? O.parseCsv(r.csv) : r.rows;
      return { projects: O.bulk(check(r.project), { rows, nameColumn: r.nameColumn }).map(p => shorten(p)) };
    }
    case 'texts': return { texts: O.textEntries(check(r.project)) };
    case 'html': return { html: O.toHtml(check(r.project), { title: r.title }) };
    default: throw Error('Unknown action.');
  }
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { input += d; });
process.stdin.on('end', () => {
  try { process.stdout.write(JSON.stringify({ ok: run(JSON.parse(input)) })); }
  catch (e) { process.stdout.write(JSON.stringify({ error: String(e.message || e) })); }
});
