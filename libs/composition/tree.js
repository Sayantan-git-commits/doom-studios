/* Nested layers are composition clips with parent-local time and coordinates.
 * Only the host composites their bitmaps. A child never runs in its parent's realm. */
(function(root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const Motion = node ? require('./motion.js') : root.DoomMotion;
  const M = node ? require('./manifest.js') : root.DoomCompositionManifest;
  const clock = node ? require('./clock.js') : root.DoomClock;
  const MAX_DEPTH = 4, MAX_LAYERS = 24;
  const timing = {start:[0,900], duration:[.001,900], sourceDuration:[.001,900], offset:[0,900],
    speed:[.1,8], in:[0,7200], length:[0,7200], loop:[0,7200], scale:[.02,4], x:[-1,2], y:[-1,2], opacity:[0,1]};
  function clean(clip, canvas, media) {
    let count = 0;
    function visit(c, size, path, depth) {
      const fail = reason => { throw Error(path + ': ' + reason); };
      if (++count > MAX_LAYERS || depth > MAX_DEPTH) fail('Use at most 24 layers and four levels per composition.');
      if (!c || c.kind !== 'composition' || !M.validId(c.id)) fail('Expected a composition with a stable id.');
      const out = M.clean(c, {canvas:size, say:fail});
      for (const id of [...Object.values(out.assets), ...Motion.pictures(out.edit)]) if (media && !media.has(id)) fail('Missing media ' + id);
      out.kind = 'composition';
      out.id = c.id;
      out.start = c.start ?? 0;
      out.duration = c.duration ?? 4;
      for (const [k,[min,max]] of Object.entries(timing)) {
        if (c[k] === undefined) continue;
        if (!Number.isFinite(c[k]) || c[k] < min || c[k] > max) fail('Invalid ' + k);
        out[k] = c[k];
      }
      if (c.speaker != null && c.speaker !== '') {
        if (!M.validId(c.speaker)) fail('speaker must name an audio clip id.');
        out.speaker = c.speaker;
      }
      if (c.reverse !== undefined) {
        if (typeof c.reverse !== 'boolean') fail('Invalid reverse');
        out.reverse = c.reverse;
      }
      if (c.remap !== undefined) {
        if (!Array.isArray(c.remap) || c.remap.length > 2000) fail('Invalid remap');
        out.remap = c.remap.map(q => {
          if (!q || ![q.t,q.v].every(n => Number.isFinite(n) && n >= 0 && n <= 7200)) fail('Invalid remap key');
          return {t:q.t,v:q.v};
        });
      }
      if (c.children !== undefined) {
        if (!Array.isArray(c.children)) fail('Expected an array of children.');
        const ids = new Set();
        out.children = c.children.map(child => {
          if (ids.has(child?.id)) fail('Duplicate child id ' + child.id);
          ids.add(child?.id);
          return visit(child, out, path + '/' + child?.id, depth + 1);
        });
      }
      return out;
    }
    return visit(clip, canvas, clip.id, 1);
  }

  // Use the same plan to request exact export frames and to draw preview layers.
  function plan(clip, local, id = clip.id) {
    const t = clock.mapTime(clip, local);
    const children = [];
    for (const child of clip.children || []) {
      const at = t - child.start;
      if (at >= 0 && at < child.duration) children.push(plan(child, at, id + '/' + child.id));
    }
    return {clip: {...clip,id}, t, children};
  }
  function* layers(p) {
    yield p;
    for (const child of p.children) yield* layers(child);
  }
  function collect(clips, ids = new Set(), prefix = '') {
    for (const c of clips) if (c.kind === 'composition') {
      ids.add(prefix + c.id);
      if (c.children) collect(c.children,ids,prefix + c.id + '/');
    }
    return ids;
  }
  function picture(p, read, pool = [], depth = 0) {
    const image = read(p.clip, p.t);
    if (!p.children.length) return image;
    const surface = pool[depth] ||= document.createElement('canvas');
    const {width:w,height:h} = p.clip;
    if (surface.width !== w || surface.height !== h) { surface.width = w; surface.height = h; }
    const g = surface.getContext('2d');
    g.clearRect(0,0,w,h);
    if (image) g.drawImage(image,0,0,w,h);
    for (const child of p.children) {
      const pic = picture(child,read,pool,depth+1);
      if (!pic) continue;
      const c = child.clip, width = (c.scale ?? 1)*w, height = width*c.height/c.width;
      g.globalAlpha = c.opacity ?? 1;
      g.drawImage(pic,(c.x ?? .5)*w-width/2,(c.y ?? .5)*h-height/2,width,height);
      g.globalAlpha = 1;
    }
    return surface;
  }
  const api = {clean,plan,layers,collect,picture};
  if (node) module.exports = api;
  else root.DoomCompositionTree = api;
})(globalThis);
