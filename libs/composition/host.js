/* DOOM Composition Runtime: the editor's side. One sandboxed frame per composition clip.
 *
 * Isolation: the frame is sandbox="allow-scripts" (opaque origin: no cookies, no storage, no access to this page),
 * and its Content-Security-Policy allows no network at all except the Studio's own /libs/ (three.js, GSAP, this
 * runtime) and /fonts/. Files the code needs come in as bytes ("assets"), checked and fetched here. A frame is not a
 * complete security boundary on its own; renders also run in a browser that can reach only this Studio (studio_render.py).
 *
 * The editor asks for a picture at time t and gets an ImageBitmap. Preview asks are merged (only the newest time is
 * drawn); export asks wait for the exact frame.
 */
(function (root) {
  'use strict';
  const M = root.DoomCompositionManifest, C = root.DoomClock, E = root.DoomMotion;
  const INIT_LIMIT = 60000, FRAME_LIMIT = 30000;
  const runtimes = new Map();     // clip id -> runtime
  const listeners = new Set();
  const origin = () => root.location.origin;

  function buildKey(m, fps) {
    return JSON.stringify([m.source, m.html || '', m.css || '', m.modules || 0, m.files || 0, m.deps, m.capture, m.width, m.height, m.seed, m.assets, m.duration, m.hasSpeaker, fps, E.codePart(m.edit)]);
  }
  /** A clip ready to run: checked, and with what the host knows about it. */
  function prepare(clip, { fps, canvas }, say) {
    const m = M.clean(clip, { say, canvas }); m.fps = fps; m.hasSpeaker = !!clip.speaker; m.duration = clip.sourceDuration ?? clip.duration;
    if (m.capture === 'canvas' && m.edit?.layers) { m.capture = 'dom'; m.onlyLayers = true; } // own layers lie on the page above the canvas
    return m;
  }
  const liveEdit = e => e ? { parts: e.parts, layers: e.layers, texts: e.texts } : null;
  const fontsOf = e => E.fonts(e).flatMap(f => (root.DoomFromHyperframes?.FONTS[f] || []).map(([file, weight, style]) => [f, file, { ...(weight ? { weight } : {}), ...(style ? { style } : {}) }]));


  const srcdoc = m => M.page(E.source(m), origin());

  async function fetchAssets(m, fetchFile) {
    const out = {}, transfer = [];
    for (const [name, id] of Object.entries(m.assets)) {
      const got = await fetchFile(id);
      out[name] = got; transfer.push(got.bytes);
    }
    const pictures = {}; for (const id of E.pictures(m.edit)) { pictures[id] = await fetchFile(id); transfer.push(pictures[id].bytes); }
    return { assets: out, pictures, transfer };
  }

  const defaultFetch = async id => {
    const r = await fetch(`/api/video/file/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    if (!r.ok) throw Error(`The asset "${id}" could not be read from the media library (${r.status}).`);
    return { bytes: await r.arrayBuffer(), type: (r.headers.get('Content-Type') || '').split(';')[0], name: id };
  };

  function make(clip, { fps, canvas, fetchFile = defaultFetch }) {
    const wrong = [];
    const m = prepare(clip, { fps, canvas }, w => wrong.push(w));
    const r = { id: clip.id, key: buildKey(m, fps), manifest: m, status: 'loading', error: wrong.length ? { message: wrong.join(' '), where: 'manifest' } : null,
      parameters: [], objects: [], frame: null, latest: null, pending: new Map(), next: 1, queue: Promise.resolve(), want: null, busy: false };
    runtimes.set(clip.id, r);
    if (r.error) { r.status = 'error'; r.ready = Promise.reject(Error(r.error.message)); r.ready.catch(() => {}); tell(r); return r; }
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.title = 'Composition';
    f.style.cssText = `position:fixed;left:-${m.width + 400}px;top:0;width:${m.width}px;height:${m.height}px;border:0;opacity:0;pointer-events:none`;
    r.frame = f;
    r.ready = new Promise((ok, no) => {
      const limit = setTimeout(() => no(Error('The composition took too long to start.')), INIT_LIMIT);
      r.onLoaded = async () => {
        try {
          const { assets, pictures, transfer } = await fetchAssets(m, fetchFile);
          if (runtimes.get(r.id) !== r) return;
          r.port.postMessage({ type: 'init', manifest: m, params: m.params, overrides: m.overrides || {}, edit: liveEdit(m.edit), fonts: fontsOf(m.edit), pictures, assets }, transfer);
        } catch (e) { clearTimeout(limit); no(e); }
      };
      r.onReady = d => {
        clearTimeout(limit);
        r.parameters = d.parameters.slice(0, M.LIMITS.params).map(M.cleanParameter).filter(Boolean);
        r.objects = d.objects.slice(0,200).filter(o => M.validId(o?.id));
        r.live = d.live === true; r.plays = d.plays === true; r.status = 'ready'; tell(r); ok(r); };
      r.onFatal = e => { clearTimeout(limit); no(Error(describe(e))); };
    });
    r.ready.catch(e => { if(runtimes.get(r.id)!==r)return; r.status = 'error'; r.error = r.error || { message: e.message }; tell(r); });
    f.srcdoc = srcdoc(m);
    document.body.append(f);
    return r;
  }

  function describe(e) { return e ? `${e.message}${e.line ? ` (line ${e.line} of the source)` : ''}` : 'The composition stopped.'; }

  // The bootstrap runs before the source module and transfers one private channel.
  // Ignore any subsequent window messages, including lookalike ready/frame events.
  root.addEventListener('message', e => {
    if (e.data?.type !== 'composition-port' || !e.ports[0] || e.origin !== 'null') return;
    for (const r of runtimes.values()) {
      if (!r.frame || r.port || e.source !== r.frame.contentWindow) continue;
      r.port = e.ports[0];
      r.port.onmessage = ({data}) => receive(r,data);
      r.onLoaded();
      break;
    }
  });

  function receive(r,d) {
    if (runtimes.get(r.id)!==r || !d) return;
    if (d.type === 'ready' && r.status === 'loading') r.onReady(d);
    else if (d.type === 'error') {
      r.error = d.error;
      if (r.status === 'loading') r.onFatal(d.error);
      else { r.status = 'error'; tell(r); }
    } else if (['frame','posed','updated','words','looked','failed'].includes(d.type)) {
      const p = r.pending.get(d.req);
      if (!p) { d.bitmap?.close?.(); return; }
      r.pending.delete(d.req);
      clearTimeout(p.limit);
      if(d.type==='failed') p.no(Error(describe(d.error)));
      else p.ok(d);
    }
  }

  function ask(r, msg, transfer = []) {
    return new Promise((ok, no) => {
      if (runtimes.get(r.id) !== r || !r.frame?.contentWindow) return no(Error('The composition was closed.'));
      const req = r.next++;
      const limit = setTimeout(() => { r.pending.delete(req); no(Error('The composition did not answer in time.')); }, FRAME_LIMIT);
      r.pending.set(req, { ok, no, limit });
      r.port.postMessage({ ...msg, req }, transfer);
    });
  }

  /** The runtime for a clip, made or remade when its code changed. Params and overrides go over live. */
  function get(clip, opts) {
    let r = runtimes.get(clip.id);
    const wrong = [], m = prepare(clip, opts, w => wrong.push(w));
    const key = buildKey(m, opts.fps);
    if (r && (r.key !== key || !!wrong.length !== (r.error?.where === 'manifest'))) { const old = r.latest?.bitmap; r.latest = null; dispose(clip.id); r = make(clip, opts); if (old) r.latest = { t: -1e9, bitmap: old }; } // the last picture stays until the scene has started again
    if (!r) r = make(clip, opts);
    const edited = JSON.stringify(liveEdit(m.edit)); if (r.edited === undefined) r.edited = edited;
    if (r.edited !== edited && !r.error) { // moves and layers go over without a new start
      r.edited = edited; r.manifest.edit = m.edit; if (r.latest) r.latest.t = -1e9;
      r.queue = r.queue.then(() => r.ready).then(() => ask(r, { type: 'update', edit: liveEdit(m.edit), fonts: fontsOf(m.edit) })).catch(e => { if (runtimes.get(r.id) !== r) return; r.status = 'error'; r.error ||= { message: e.message }; tell(r); });
    }
    const live = JSON.stringify([m.params,m.overrides || {}]);
    if (r.sent === undefined) r.sent = live;
    if (r.sent !== live) {
      if (!r.live || r.status !== 'ready') { dispose(clip.id); return get(clip,opts); }
      r.sent = live;
      r.latest?.bitmap?.close();
      r.latest = null;
      r.queue = r.queue.then(() => ask(r, {type:'update',params:m.params,overrides:m.overrides || {}}))
        .then(d => {
          if (runtimes.get(r.id)!==r) return;
          if (!d.live) {
            dispose(r.id);
            r.replacement = get(clip,opts);
            tell(r.replacement);
          } else {
            r.latest?.bitmap?.close();
            r.latest = null;
          }
        }).catch(e => {
          if (runtimes.get(r.id)!==r) return;
          r.status='error'; r.error ||= {message:e.message}; tell(r);
        });
    }
    return r;
  }

  // A page drawn by Chrome itself. Where a renderer drives this page (studio_render.py), it lends us DoomShot: a real
  // screenshot, so footage, backdrop-filter and every other style come out as the browser shows them. One at a time:
  // the page that is photographed has to be on the screen.
  let shots = Promise.resolve(), posed = null;
  const AWAY = r => `position:fixed;left:-${r.manifest.width + 400}px;top:0;width:${r.manifest.width}px;height:${r.manifest.height}px;border:0;opacity:0;pointer-events:none`;
  function photograph(r, t, speech, scale) {
    const job = shots.then(async () => {
      const { width, height } = r.manifest;
      if (!document.getElementById('doom-shot')) {
        const s = document.createElement('style'); s.id = 'doom-shot';
        s.textContent = 'html,body{background:transparent!important}body>*:not(iframe[title=Composition]){display:none!important}';
        document.head.append(s);
      }
      if (posed !== r) {
        if (posed?.frame) posed.frame.style.cssText = AWAY(posed);
        r.frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;border:0;z-index:2147483647;color-scheme:normal`;
        posed = r;
      }
      const d = await ask(r, { type: 'pose', t, speech });
      const png = await root.DoomShot({ width, height, scale });
      const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
      return { ...d, bitmap: await createImageBitmap(new Blob([bytes], { type: 'image/png' })) };
    });
    shots = job.catch(() => {});
    return job;
  }

  /** The exact frame at time t (seconds of the composition's own clock). */
  function frame(clip, t, opts) {
    let r = get(clip, opts);
    if (r.plays && t < r.played - 1e-6) { r.latest = null; dispose(clip.id); r = get(clip, opts); } // its last picture may still be in use; a page with timers only runs forward: start it again
    r.played = t;
    r.want = null; // any queued preview is superseded by this exact frame
    const job = r.queue.then(() => r.ready).then(async () => {
      if (r.replacement) return frame(clip,t,opts);
      if (r.error) throw Error(describe(r.error));
      const speech=opts.speech??null;
      const d = root.DoomShot && r.manifest.capture === 'dom' ? await photograph(r, t, speech, opts.scale || 1) : await ask(r, {type:'frame',t,speech});
      if (r.latest?.bitmap && r.latest.bitmap !== d.bitmap) r.latest.bitmap.close?.();
      r.latest = { t: d.t, bitmap: d.bitmap, speech:JSON.stringify(speech) };
      return r.latest;
    });
    r.queue = job.catch(() => {});
    return job;
  }

  /** The words a page shows at time t, for the film check. A canvas scene has none. */
  function words(clip, t, opts) {
    const r = get(clip, opts), job = r.queue.then(() => r.ready).then(() => { if (r.error) throw Error(describe(r.error)); return ask(r, {type:'words',t}); }).then(d => d.lines);
    r.queue = job.catch(() => {});
    return job;
  }

  /** What is on the page at time t: at a place ({x, y} in its pixels), one thing ({ref}), or everything. */
  function look(clip, t, opts, at = {}) {
    const r = get(clip, opts), job = r.queue.then(() => r.ready).then(() => { if (r.error) throw Error(describe(r.error)); return ask(r, { type: 'look', t, ...at }); }).then(d => d.found);
    r.queue = job.catch(() => {});
    return job;
  }

  /** For the preview: the newest picture there is, and a request for time t if it is not that one. */
  function peek(clip, t, opts, redraw) {
    const r = get(clip, opts);
    if (r.status === 'error') return { error: r.error, bitmap: null };
    if (!r.latest || Math.abs(r.latest.t - t) > 1e-6 || r.latest.speech !== JSON.stringify(opts.speech??null)) {
      r.want = {clip,t,opts};
      if (!r.busy) {
        r.busy = true;
        const run = () => { const w = r.want; r.want = null; frame(w.clip, w.t, w.opts).then(() => redraw?.(), e => { if(runtimes.get(r.id)!==r)return; r.status='error'; r.error ||= { message: e.message }; redraw?.(); })
          .finally(() => { if (r.want != null && runtimes.get(clip.id) === r) run(); else r.busy = false; }); };
        run();
      }
    }
    return { bitmap: r.latest?.bitmap || null, t: r.latest?.t, error: r.status === 'error' ? r.error : null };
  }

  function dispose(id) {
    const r = runtimes.get(id); if (!r) return;
    runtimes.delete(id);
    if (posed === r) posed = null;
    for (const p of r.pending.values()) { clearTimeout(p.limit); p.no(Error('The composition was closed.')); }
    r.latest?.bitmap?.close?.();
    if (r.status==='loading') r.onFatal?.({message:'The composition was closed.'});
    const close = () => { r.port?.close(); r.frame?.remove(); };
    if (r.port && r.status==='ready') {
      const limit = setTimeout(close,250);
      r.port.onmessage = ({data}) => {
        data.bitmap?.close?.();
        if(data.type==='disposed'){clearTimeout(limit);close();}
      };
      r.port.postMessage({type:'dispose'});
    } else close();
  }

  /** Close the frames of clips that are gone. */
  function prune(ids) { for (const id of [...runtimes.keys()]) if (!ids.has(id)) dispose(id); }

  function info(id) {
    const r = runtimes.get(id);
    return r ? { status: r.status, error: r.error, parameters: r.parameters, objects: r.objects } : null;
  }
  function tell(r) { for (const fn of listeners) try { fn(r.id); } catch (_) {} }

  root.DoomCompositions = { get, frame, words, look, peek, dispose, prune, info, srcdoc, buildKey, onChange: fn => listeners.add(fn), mapTime: C.mapTime };
})(window);
