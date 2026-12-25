/* DOOM Composition Runtime: the master clock.
 * One rule for every animated system: frame n at f fps shows time n / f. Nothing here reads the wall clock,
 * so the same project, time and seed always give the same picture, in the editor, in a render and in a fresh process.
 * Works in the browser (window.DoomClock) and in Node (require) for the checks.
 */
(function (root) {
  'use strict';
  const EPS = 1e-9;

  /** The time of frame n. */
  function frameTime(n, fps) {
    if (!Number.isFinite(n) || !Number.isFinite(fps) || fps <= 0) throw Error('frameTime needs a frame number and a frame rate above 0.');
    return n / fps;
  }

  /** The frame that shows at time t (the one that started at or before t). */
  function frameAt(t, fps) {
    return Math.floor(t * fps + EPS);
  }

  /**
   * Where a clip's own clock is when the timeline is at `local` seconds into the clip.
   * map: {in: seconds of the source skipped at the start, speed: playback rate (> 0),
   *       loop: length of the source in seconds to repeat (0 = no repeat), reverse: play backwards,
   *       length: the source's own length (needed for reverse; defaults to the clip's duration * speed),
   *       remap: [{t, v}] optional time-remap keys (clip time -> source time, linear between keys)}.
   * Nested compositions call this once per level, so time remapping stacks.
   */
  function mapTime(map, local) {
    const m = map || {};
    let t = Math.max(0, (+local || 0) + (+m.offset || 0));
    if (Array.isArray(m.remap) && m.remap.length) t = remap(m.remap, t);
    else t = t * (m.speed > 0 ? m.speed : 1);
    const loop = +m.loop || 0;
    if (loop > 0) t = ((t % loop) + loop) % loop;
    if (m.reverse) {
      const length = loop > 0 ? loop : +m.length || (m.sourceDuration || m.duration || 0) * (m.speed || 1);
      t = Math.max(0, length - t);
    }
    return t + (+m.in || 0);
  }

  function remap(keys, t) {
    const list = keys.filter(k => k && Number.isFinite(+k.t) && Number.isFinite(+k.v)).map(k => ({ t: +k.t, v: +k.v })).sort((a, b) => a.t - b.t);
    if (!list.length) return t;
    if (t <= list[0].t) return list[0].v;
    const last = list[list.length - 1];
    if (t >= last.t) return last.v;
    const i = list.findIndex(k => k.t > t), a = list[i - 1], b = list[i];
    return a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t);
  }

  /** A seeded random number generator (mulberry32). Same seed, same numbers. */
  function seeded(seed) {
    let s = hash(String(seed)) >>> 0;
    return function next() {
      s = (s + 0x6D2B79F5) >>> 0;
      let r = s;
      r = Math.imul(r ^ (r >>> 15), r | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** A random number that depends only on (seed, key): safe to ask for in any order, at any seek. */
  function randomAt(seed, key) {
    return seeded(String(seed) + '\u0000' + String(key))();
  }

  /** FNV-1a: a short, stable hash of a string. */
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /**
   * A fixed-step simulation that can be sought to any time: it steps from the nearest saved checkpoint, never from
   * wherever it happened to be, so seeking backwards, forwards or twice gives the same state.
   * make(): the starting state. step(state, dt, i): the next state (may change and return the same object).
   * clone(state): a copy for a checkpoint.
   */
  function simulation({ make, step, clone, dt = 1 / 120, every = 60 }) {
    if (typeof make !== 'function' || typeof step !== 'function') throw Error('simulation needs make() and step().');
    if (!Number.isFinite(dt) || dt <= 0 || !Number.isSafeInteger(every) || every < 1) throw Error("Invalid simulation step or checkpoint interval.");
    const copy = clone || (s => JSON.parse(JSON.stringify(s)));
    const saved = new Map([[0, copy(make())]]);
    return {
      dt,
      at(t) {
        const target = Math.max(0, Math.round(t / dt));
        if (!Number.isSafeInteger(target)) throw Error("Invalid simulation time.");
        let from = 0;
        for (const k of saved.keys()) if (k <= target && k > from) from = k;
        let state = copy(saved.get(from));
        for (let i = from; i < target; i++) {
          state = step(state, dt, i);
          const n = i + 1;
          if (n % every === 0 && !saved.has(n)) saved.set(n, copy(state));
        }
        return state;
      },
      checkpoints: () => saved.size,
    };
  }

  const api = { frameTime, frameAt, mapTime, seeded, randomAt, hash, simulation };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DoomClock = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
