/* The ready-made scenes (scenes/). Turns one of them into a composition clip for the video editor.
 * The scenes come from the HyperFrames registry (Apache-2.0, see scenes/NOTICE); Doom's own engine plays them. */
(root => {
  'use strict';
  const MIME = { ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', svg: 'image/svg+xml', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', hdr: 'image/vnd.radiance', json: 'application/json' }, TEXT = /\.(html|js|mjs|css)$/i;
  let list = null;
  const base = 'scenes/library/', path = (item, f) => base + item.name + '/' + f.split('/').map(encodeURIComponent).join('/');
  async function get(item, f) { const r = await fetch(path(item, f)); if (!r.ok) throw Error(`The scene "${item.title}" is missing ${f}.`); return r; }
  const data = async (item, f) => { const b = await (await get(item, f)).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(`data:${MIME[f.split('.').pop().toLowerCase()]};base64,` + r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); }); };

  /** All scenes that play in this Studio. */
  const all = async () => list ||= (await (await fetch('scenes/index.json', { cache: 'no-cache' })).json()).scenes;

  /** One scene as a clip. media(path, blob) keeps a picture or sound and gives back its library id. */
  async function clip(item, { media }) {
    const H = root.DoomFromHyperframes, files = {}, folder = item.entry.includes('/') ? item.entry.replace(/[^/]*$/, '') : '';
    await Promise.all(item.files.map(async f => {
      const name = f === item.entry ? 'index.html' : folder && f.startsWith(folder) ? f.slice(folder.length) : f;
      files[name] = TEXT.test(f) ? await (await get(item, f)).text() : null;
    }));
    const pages = Object.values(files).filter(Boolean).join('\n'); // a part may be asked for by the folder it is installed in
    for (const f of item.files) if (/\.html$/.test(f)) { const at = 'compositions/' + f.split('/').pop(); if (files[at] === undefined && pages.includes(at)) files[at] = await (await get(item, f)).text(); }
    const real = n => n === 'index.html' ? item.entry : item.files.includes(folder + n) ? folder + n : n, want = H.needs(files), made = {}, own = {};
    for (const p of want.data) own[p] = await data(item, real(p));
    for (const p of want.media) made[p] = await media(real(p), () => get(item, real(p)).then(r => r.blob()));
    const extra = (item.params || []).map(p => ({ ...p, id: String(p.key || p.id || '').replace(/^--/, '') }));
    const project = H.convert(files, { media: made, data: own, name: item.title, extra }), [scene] = project.clips;
    return { ...scene, scene: item.name, notes: project.notes, sounds: project.clips.slice(1) };
  }
  root.DoomScenes = { all, clip, poster: item => `scenes/posters/${item.name}.webp` };
})(window);
