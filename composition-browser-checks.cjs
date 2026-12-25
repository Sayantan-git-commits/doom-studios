'use strict';
// Code compositions in the real video editor: random seeking, a fresh browser, the sandbox, live parameters and an MP4.
// Needs a Studio server (DOOM_STUDIO_PORT, default 8770) and DOOM_STUDIO_DATA pointing at its data folder.
// node web/checks/composition-browser-checks.cjs [folder for pictures]
require('./check-login.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const port = process.env.DOOM_STUDIO_PORT || 8770, BASE = `http://127.0.0.1:${port}`, shots = process.argv[2];
const read = f => fs.readFileSync(path.join(__dirname, 'compositions', f), 'utf8');
const ex = id => { const src = fs.readFileSync(path.join(__dirname, 'compositions', 'examples.js'), 'utf8'); const w = {}; new Function('window', src)(w); return w.DoomCompositionExamples.find(e => e.id === id); };
const clip = (id, more) => { const { id: _, duration, track, ...rest } = ex(id); return { kind: 'composition', track, start: 0, duration, ...rest, source: read(id + '.js'), ...more }; };
const PROBE = `
let g, leaked = 'unknown', parentRead = 'unknown';
DOOM.composition({
  async setup(ctx) {
    g = ctx.canvas.getContext('2d');
    try { await fetch(document.documentElement.dataset.studio + '/api/auth/me'); leaked = 'yes'; } catch (_) { leaked = 'no'; }
    try { void window.parent.document.title; parentRead = 'yes'; } catch (_) { parentRead = 'no'; }
  },
  render(ctx) { g.fillStyle = leaked === 'no' && parentRead === 'no' ? '#00ff00' : '#ff0000'; g.fillRect(0, 0, ctx.width, ctx.height);
    g.fillStyle = '#0000ff'; g.fillRect(0, 0, ctx.width * Math.min(1, Date.now() % 100000 / 100000 + ctx.time / 10), 40); },
});`;
const project = clips => ({ name: 'Composition check', canvas: { preset: 'reel', fps: 30, background: '#000000' }, endCard: false, clips });

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' }), errors = [];
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${BASE}/video.html`); await page.waitForFunction(() => window.DoomVideo && window.Doom3D && window.DoomCompositions, null, { timeout: 60000 });
    return page;
  };
  const still = (page, p, t) => page.evaluate(([p, t]) => window.DoomVideo.still(p, t), [p, t]);
  const diff = (page, a, b) => page.evaluate(async ([a, b]) => { // mean difference per channel, 0..255
    const px = async u => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = 270; c.height = 480; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 270, 480); return g.getImageData(0, 0, 270, 480).data; };
    const [x, y] = await Promise.all([px(a), px(b)]); let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return s / (x.length / 4 * 3); }, [a, b]);
  const save = (n, u) => shots && fs.writeFileSync(path.join(shots, n + '.jpg'), Buffer.from(u.split(',')[1], 'base64'));

  const scene = project([clip('walker', { id: 'walk', duration: 4 }), clip('kinetic-type', { id: 'type', start: .5, duration: 3.5, track: 'o1' }), clip('blank', { id: 'dots', duration: 4, track: 'o2', scale: .5, x: .75, y: .15 })]);
  const page = await open();
  // 1. Random seeking: the same time gives the same picture whatever came before it.
  const order = [1.2, 2.9, .3, 1.2, 3.5, .1, 2.9, 1.2], pics = {};
  let t0 = Date.now();
  for (const t of order) { const u = await still(page, scene, t); if (pics[t]) { const d = await diff(page, pics[t], u); assert.ok(d < .5, `frame at ${t}s changed after seeking elsewhere (difference ${d.toFixed(3)})`); } else pics[t] = u; }
  console.log(`ok - ${order.length} stills in random order, repeats match (${((Date.now() - t0) / order.length).toFixed(0)} ms a still)`);
  assert.ok(await diff(page, pics[.3], pics[2.9]) > 2, 'different times must look different');
  for (const t of [.3, 1.2, 2.9]) save(`walk-${t}`, pics[t]);
  // 2. The figure really moves between frames (the walk is not a still picture): checked above; shown here.
  console.log('ok - frames differ over time:', (await diff(page, pics[1.2], pics[.3])).toFixed(2));
  // 3. A fresh browser draws the same frame.
  const page2 = await open();
  const again = await still(page2, scene, 1.2), fresh = await diff(page2, pics[1.2], again);
  assert.ok(fresh < 1.5, `a fresh browser drew frame 1.2s differently (difference ${fresh.toFixed(3)})`);
  console.log(`ok - fresh browser, same frame (difference ${fresh.toFixed(3)})`);
  await page2.close();
  // 4. The sandbox: no network to the Studio, no reading the editor page; Date follows the clock.
  const probe = project([{ kind: 'composition', track: 'v1', start: 0, duration: 2, name: 'probe', source: PROBE, capture: 'canvas' }]);
  const color = await page.evaluate(async p => { const u = await window.DoomVideo.still(p, 1); const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return [...g.getImageData(540, 960, 1, 1).data.slice(0, 3)]; }, probe);
  assert.ok(color[1] > 200 && color[0] < 60, `the sandbox let the code reach the Studio or the page (centre pixel ${color})`);
  const probeA = await still(page, probe, 1), probeB = await still(page, probe, 1);
  assert.ok(await diff(page, probeA, probeB) < .1, 'Date.now() inside a composition must follow the Studio clock');
  console.log('ok - sandbox blocks the network and the editor page; Date.now follows the clock');
  // 5. Errors come back with the line of the source.
  const bad = project([{ kind: 'composition', track: 'v1', start: 0, duration: 1, name: 'broken', source: 'DOOM.composition({\n  setup(ctx) {\n    nothing.here();\n  }\n});', capture: 'canvas' }]);
  const err = await still(page, bad, .5).then(() => null, e => String(e.message || e));
  assert.match(err || '', /nothing is not defined.*line 3/s, `expected the error with its line, got: ${err}`);
  console.log('ok - errors name the line:', err.split('\n')[0].slice(0, 120));
  // 6. Live parameters: changing one does not restart the composition.
  const live = await page.evaluate(async p => {
    const V = window.DoomVideo; await V.still(p, 1); const before = document.querySelectorAll('iframe[sandbox]').length;
    const q = JSON.parse(JSON.stringify(p)); q.clips[0].params = { shirt: '#ff2266' }; const a = await V.still(q, 1);
    return { before, after: document.querySelectorAll('iframe[sandbox]').length, info: window.DoomCompositions.info('walk'), a };
  }, project([clip('walker', { id: 'walk', duration: 2 })]));
  assert.equal(live.info.status, 'ready'); assert.ok(live.info.parameters.some(p => p.id === 'shirt'), 'registered parameters must be listed');
  assert.ok(live.info.objects.some(o => o.id === 'figure'), 'registered objects must be listed');
  save('walk-pink', live.a);
  console.log(`ok - live parameter change (${live.info.parameters.length} parameters, ${live.info.objects.length} objects registered)`);
  // 7. A human override survives replacing the source.
  const hidden = project([clip('walker', { id: 'walk', duration: 2, overrides: { figure: { visible: false } } })]);
  const noFigure = await still(page, hidden, 1);
  const replaced = JSON.parse(JSON.stringify(hidden)); replaced.clips[0].source = replaced.clips[0].source.replace('#ffd21f', '#00aaff');
  const stillHidden = await still(page, replaced, 1);
  assert.ok(await diff(page, noFigure, stillHidden) < .5, 'the hidden figure came back after the code changed');
  assert.ok(await diff(page, noFigure, pics[1.2]) > .5, 'hiding the figure must change the picture');
  console.log('ok - human override kept when the code is replaced');
  // Undo and source replacement must restore the actual default image.
  const original = project([clip('walker',{id:'walk',duration:2})]);
  const normal = await still(page,original,1);
  assert.ok(await diff(page,noFigure,normal) > 1);
  assert.ok(await diff(page,live.a,normal) > .1);
  await still(page,hidden,1);
  assert.ok(await diff(page,normal,await still(page,original,1)) < .1);
  const flat = {kind:'composition',id:'base',track:'v1',duration:2,start:0,source:
    "DOOM.composition({render(c){const g=c.canvas.getContext('2d');g.fillStyle=c.params.ink||'#001122';g.fillRect(0,0,c.width,c.height)}})"};
  const nested = project([{...flat,speed:2,children:[{...flat,id:'title',start:.5,duration:1,scale:.5,params:{ink:'#ff6600'}}]}]);
  const a=await still(page,nested,0), b=await still(page,nested,.4);
  assert.ok(await diff(page,a,b)>20,'child must appear inside its parent interval');
  assert.ok(await diff(page,a,await still(page,nested,.75))<.1,'child leaked past end');
  assert.ok(await diff(page,b,await still(page,nested,.4))<.1);
  nested.clips[0].children[0].params.ink='#0033ff';
  assert.ok(await diff(page,b,await still(page,nested,.4))>20,'a clip without update must restart cleanly');
  const tx=await page.evaluate(()=>{
    const V=DoomVideo, rev=V.revision, before=JSON.stringify(V.project);
    const cmd=[{op:'set',id:'base/title',values:{scale:.8}},{op:'set',id:'base',values:{name:'Test'}}];
    const next=V.apply(cmd,{baseRevision:rev});
    let conflict;
    try{V.apply(cmd,{baseRevision:rev});}catch(e){conflict=e.code;}
    const after=JSON.stringify(V.project);
    document.querySelector('#undoBtn').click();
    const undone=before===JSON.stringify(V.project);
    document.querySelector('#redoBtn').click();
    return {advanced:next>rev,conflict,undone,redone:after===JSON.stringify(V.project)};
  });
  assert.deepEqual(tx,{advanced:true,conflict:'REVISION_CONFLICT',undone:true,redone:true});
  const cut=project([{...flat,duration:1},{...flat,id:'next',start:1,duration:1,params:{ink:'#ff6600'},trans:{id:'dissolve',d:.5}}]);
  const middle=await still(page,cut,1.25);
  assert.ok(await diff(page,a,middle)>10,'both frames must be ready during the transition');
  console.log('ok - defaults, nested frames, restart, revision conflict, undo/redo, transition');
  // 8. Export to MP4 through the same frames.
  t0 = Date.now();
  const title = clip('kinetic-type',{id:'title',duration:4,params:{text:'One step|at a time.',size:116}});
  const short = project([clip('walker',{id:'walk',duration:4,children:[title]})]);
  short.name='DOOM Walk Cycle';
  const reference=await still(page,short,2.5);
  save('demo',reference);
  const remote=await page.request.post(BASE+'/api/video/still',{data:{project:short,at:2.5},timeout:180000});
  if(!remote.ok())throw Error('Still failed: '+(await remote.text()).slice(0,250));
  const serverDiff=await diff(page,reference,'data:image/jpeg;base64,'+(await remote.body()).toString('base64'));
  assert.ok(serverDiff < 2,'server still differs by '+serverDiff);
  console.log('ok - server still matches editor (difference '+serverDiff.toFixed(3)+')');
  t0=Date.now();
  const done = await page.evaluate(p => window.DoomVideo.renderProject(p, () => {}), short);
  assert.ok(done && done.file && done.size > 10000, 'the export must make an MP4: ' + JSON.stringify(done));
  console.log(`ok - exported ${done.file} (${Math.round(done.size / 1024)} KB, ${done.seconds}s) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if(shots){
    fs.writeFileSync(path.join(shots,'walk.doom.json'),JSON.stringify(done.project,null,2));
    const res=await page.request.get(BASE+'/api/video/download/'+done.file);
    assert.ok(res.ok());
    const file=path.join(shots,'walk.mp4');
    fs.writeFileSync(file,await res.body());
    const probe=JSON.parse(require('child_process').execFileSync('ffprobe',['-v','error','-of','json','-show_streams','-select_streams','v:0',file]));
    const v=probe.streams[0];
    assert.deepEqual([v.width,v.height,+v.nb_frames],[1080,1920,120]);
    const decoded=require('child_process').execFileSync('ffmpeg',['-v','error','-ss','2.5','-i',file,'-frames:v','1','-f','image2pipe','-vcodec','png','-'],{maxBuffer:8*1024*1024});
    const delta=await diff(page,reference,'data:image/png;base64,'+decoded.toString('base64'));
    assert.ok(delta<4,'encoded video drifted from the editor, difference '+delta);
    console.log('ok - verified 120 frames at 1080x1920, decoded frame difference '+delta.toFixed(3));
    const editor=await open();
    await editor.locator('#openFile').setInputFiles(path.join(shots,'walk.doom.json'));
    await editor.waitForFunction(()=>DoomCompositions.info('walk/title')?.status==='ready');
    await editor.evaluate(()=>DoomVideo.kit.select('walk'));
    await editor.locator('details:has([data-k="child.title.param.text"]) summary').first().click();
    const field=editor.locator('[data-k="child.title.param.text"]');
    await field.fill('A new title');
    await field.press('Tab');
    const titleText=()=>editor.evaluate(()=>DoomVideo.project.clips[0].children[0].params.text);
    assert.equal(await titleText(),'A new title');
    await editor.locator('#undoBtn').click();
    assert.equal(await titleText(),title.params.text);
    await editor.locator('#redoBtn').click();
    assert.equal(await titleText(),'A new title');
    await editor.close();
    console.log('ok - reopened JSON, edited a child parameter and checked undo/redo');
  }
  assert.deepEqual(errors, [], 'page errors: ' + errors.join('\n'));
  await browser.close();
  console.log('composition browser checks passed');
})().catch(e => { console.error(e); process.exit(1); });
