/* One batch produces one editor history entry. Only declarative commands, no callbacks or dotted object paths. */
(function(root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const tree = node ? require('./libs/composition/tree.js') : root.DoomCompositionTree;
  const fields = new Set('name speaker source html css seed deps params overrides assets width height start duration speed offset in length loop remap reverse x y scale opacity'.split(' '));
  function apply(project, patch, {revision, baseRevision, media}) {
    if (!Number.isSafeInteger(baseRevision) || baseRevision !== revision)
      throw Object.assign(Error('Project changed. Read the current revision and retry.'), {code:'REVISION_CONFLICT',revision});
    if (!Array.isArray(patch) || !patch.length || patch.length > 100) throw Error('Expected 1 to 100 commands.');
    const draft = structuredClone(project);
    for (const cmd of patch) {
      if (!cmd || typeof cmd.id !== 'string') throw Error('Missing clip id.');
      const path = cmd.id.split('/');
      let list = draft.clips, target, parent;
      for (const id of path) {
        parent = list;
        target = list?.find(c => c.id === id);
        if (target?.kind !== 'composition') throw Error('Unknown composition ' + cmd.id);
        list = target.children;
      }
      const clip = draft.clips.find(c => c.id === path[0]);
      if (draft.tracks?.[clip.track]?.lock) throw Error('Track is locked.');
      switch (cmd.op) {
        case 'set': {
          if (!cmd.values || typeof cmd.values !== 'object' || Array.isArray(cmd.values)) throw Error('Expected a values object.');
          for (const [k,v] of Object.entries(cmd.values)) {
            if (!fields.has(k)) throw Error('Cannot edit field ' + k);
            if (v === null) {
              if (['duration','start','source'].includes(k)) throw Error('Cannot remove ' + k);
              delete target[k];
            } else target[k] = structuredClone(v);
          }
          break;
        }
        case 'append':
          (target.children ||= []).push(structuredClone(cmd.child));
          break;
        case 'remove':
          parent.splice(parent.indexOf(target),1);
          if (target === clip) continue;
          break;
        default: throw Error('Unknown command ' + cmd.op);
      }
      Object.assign(clip,tree.clean(clip,draft.canvas,media));
    }
    return draft;
  }
  if (node) module.exports = {apply};
  else root.DoomCompositionCommands = {apply};
})(globalThis);
