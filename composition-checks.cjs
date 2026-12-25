'use strict';
// The composition runtime's clock and manifest, without a browser: node web/checks/composition-checks.cjs
const assert = require('node:assert/strict');
const C = require('./libs/composition/clock.js');
const M = require('./libs/composition/manifest.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('frame n is n / fps, and back', () => {
  assert.equal(C.frameTime(45, 30), 1.5);
  for (let f = 0; f < 3000; f++) assert.equal(C.frameAt(C.frameTime(f, 30), 30), f);
  for (const fps of [24, 25, 30, 50, 60]) for (let f = 0; f < 600; f++) assert.equal(C.frameAt(f / fps, fps), f, `${fps} fps frame ${f}`);
});
ok('clip time mapping: in, speed, loop, reverse, remap, nesting', () => {
  assert.equal(C.mapTime({}, 2), 2);
  assert.equal(C.mapTime({ in: 1.5 }, 2), 3.5);
  assert.equal(C.mapTime({ speed: 2 }, 1.25), 2.5);
  assert.ok(Math.abs(C.mapTime({ loop: 1 }, 2.25) - .25) < 1e-12);
  assert.equal(C.mapTime({ reverse: true, length: 4 }, 1), 3);
  assert.ok(Math.abs(C.mapTime({ reverse: true, loop: 2 }, 2.5) - 1.5) < 1e-12);
  assert.equal(C.mapTime({ remap: [{ t: 0, v: 0 }, { t: 2, v: 1 }, { t: 3, v: 4 }] }, 2.5), 2.5);
  assert.equal(C.mapTime({ remap: [{ t: 0, v: 0 }, { t: 2, v: 1 }] }, 5), 1);
  const inner = { in: .5, speed: 2 }, outer = { in: 1 };
  assert.equal(C.mapTime(inner, C.mapTime(outer, 1)), 4.5); // a composition inside a composition
  assert.equal(C.mapTime({}, -3), 0);
});
ok('seeded randomness repeats and does not depend on order', () => {
  const a = C.seeded(42), b = C.seeded(42), c = C.seeded(43);
  const A = Array.from({ length: 50 }, a), B = Array.from({ length: 50 }, b), D = Array.from({ length: 50 }, c);
  assert.deepEqual(A, B); assert.notDeepEqual(A, D);
  assert.ok(A.every(v => v >= 0 && v < 1));
  const first = ['x', 'y', 'z'].map(k => C.randomAt(7, k)), again = ['z', 'x', 'y'].map(k => C.randomAt(7, k));
  assert.deepEqual(first, [again[1], again[2], again[0]]);
});
ok('fixed-step simulation gives the same state when sought in any order', () => {
  const make = () => ({ y: 10, v: 0 });
  const step = (s, dt) => { s.v -= 9.81 * dt; s.y += s.v * dt; if (s.y < 0) { s.y = -s.y; s.v = -s.v * .7; } return s; };
  const fresh = () => C.simulation({ make, step, dt: 1 / 240, every: 48 });
  const order = [2.5, .3, 4, 1.1, 2.5, 0, 3.9, .3];
  const s1 = fresh(), s2 = fresh();
  const forward = [...order].sort((p, q) => p - q).map(t => [t, s1.at(t)]);
  const random = order.map(t => [t, s2.at(t)]);
  for (const [t, st] of random) assert.deepEqual(st, forward.find(([u]) => u === t)[1], `state at ${t}`);
  assert.ok(s2.checkpoints() > 1);
});
ok('manifest: a good clip passes and is filled in', () => {
  const wrong = [];
  const m = M.clean({ source: 'DOOM.composition({})', deps: ['three', 'three'], params: { a: 1, b: '#fff', c: [1, 2, 3] } }, { say: w => wrong.push(w) });
  assert.deepEqual(wrong, []);
  assert.deepEqual(m.deps, ['three']); assert.equal(m.width, 1080); assert.equal(m.height, 1920); assert.equal(m.capture, 'canvas');
  assert.deepEqual(m.params, { a: 1, b: '#fff', c: [1, 2, 3] });
});
ok('manifest: problems come back in words an agent can act on', () => {
  const wrong = [];
  M.clean({ source: 'draw()', deps: ['lodash'], capture: 'video', html: '<script>x</script>', assets: { 'bad name': 'a', ok: '' }, params: { 'x y': 1, f: () => 1 } }, { say: w => wrong.push(w) });
  const all = wrong.join('\n');
  for (const bit of ['never calls DOOM.composition', '"lodash" is not allowed', '"capture"', '<script>', 'Asset name "bad name"', 'Asset "ok"', 'Parameter "x y"', 'Parameter "f"'])
    assert.ok(all.includes(bit), `expected a message about ${bit}:\n${all}`);
});
ok('manifest: sizes are clamped and overrides are cleaned', () => {
  const m = M.clean({ source: 'DOOM.composition({})', width: 99999, height: 3, overrides: { hero: { position: [1, 2, 3], scale: [1, 'x', 1], visible: false, color: 'red' } } });
  assert.equal(m.width, 3840); assert.equal(m.height, 16);
  assert.deepEqual(m.overrides, { hero: { position: [1, 2, 3], visible: false } });
});
ok('registered parameters are cleaned and project values win over defaults', () => {
  const ps = [M.cleanParameter({ id: 'r', type: 'number', min: 0, max: 1, default: .2 }), M.cleanParameter({ id: 'c', type: 'color', default: 'nope' }), M.cleanParameter({ id: 'k', type: 'choice', options: ['a', 'b'], default: 'z' })];
  assert.equal(ps[1].default, '#ffffff'); assert.equal(ps[2].default, 'a'); assert.equal(M.cleanParameter({ id: 'bad id' }), null);
  assert.deepEqual(M.resolveParams(ps, { r: .9 }), { r: .9, c: '#ffffff', k: 'a' });
});

const T = require('./libs/composition/tree.js');
const commands = require('./composition-commands.js');
const canvas = {width:1080,height:1920}, source='DOOM.composition({})';
const layer = (id,more) => ({kind:'composition',id,source,start:0,duration:5,...more});
const nested=layer('parent',{track:'v1',speed:2,children:[layer('title',{start:1,duration:2,loop:1,speed:1.5})]});
ok('local timing stacks, ends are exclusive and child runtime ids are scoped',()=>{
  const tree=T.clean(nested,canvas);
  assert.deepEqual([...T.collect([tree])],['parent','parent/title']);
  assert.equal(T.plan(tree,.4).children.length,0);
  assert.equal(T.plan(tree,1.5).children.length,0);
  const frames=[...T.layers(T.plan(tree,1))];
  assert.deepEqual(frames.map(p=>[p.clip.id,p.t]),[['parent',2],['parent/title',.5]]);
  assert.equal(frames[1].clip.width,1080);
});
ok('reject malformed, unbounded and ambiguous trees',()=>{
  const check = extra => T.clean(layer('test',extra),canvas,new Map());
  for (const bad of [{children:[null]},{children:[layer('x'),layer('x')]},{loop:Infinity},{remap:[null]},
      {assets:{hero:'missing'}},{deps:['constructor']},{params:{prototype:42}},{deps:['unknown']},
      {children:Array.from({length:24},(_,i)=>layer('a'+i))}]) assert.throws(()=>check(bad));
  let c=layer('deep');
  for(let i=0;i<4;i++) c=layer('p',{children:[c]});
  assert.throws(()=>T.clean(c,canvas),/four levels/);
  assert.throws(()=>C.simulation({make:()=>0,step:x=>x,dt:0}));
});
ok('command batches are atomic, reject stale writes and respect track locks',()=>{
  const doc={canvas,clips:[nested]}, orig=structuredClone(doc);
  const opts={revision:7,baseRevision:7};
  const set={op:'set',id:'parent/title',values:{params:{color:'#abcdef'}}};
  const added=commands.apply(doc,[set,{op:'append',id:'parent',child:layer('new')}],opts);
  assert.equal(added.clips[0].children[0].params.color,'#abcdef');
  assert.equal(added.clips[0].children.length,2);
  assert.equal(commands.apply(added,[{op:'remove',id:'parent/new'}],opts).clips[0].children.length,1);
  assert.throws(()=>commands.apply(doc,[set],{...opts,baseRevision:6}),{code:'REVISION_CONFLICT'});
  assert.throws(()=>commands.apply(doc,[set,{op:'remove',id:'unknown'}],opts),/Unknown/);
  assert.throws(()=>commands.apply(doc,[set,{...set,values:{source:'invalid'}}],opts),/never calls/);
  assert.throws(()=>commands.apply({...doc,tracks:{v1:{lock:true}}},[set],opts),/locked/);
  assert.deepEqual(doc,orig);
});
ok('splitting a remapped or reversed composition preserves its source time',()=>{
  global.window=global;
  require('./video-cuts.js');
  for(const timing of [{speed:2},{reverse:true},{in:1,speed:1.25,loop:2},{remap:[{t:0,v:1},{t:4,v:3}]}]){
    const a=layer('root',timing), whole=structuredClone(a);
    const b=StudioCuts.splitAt({clips:[a]},a,1.5,()=> 'right');
    assert.equal(C.mapTime(a,.8),C.mapTime(whole,.8));
    assert.equal(C.mapTime(b,.5),C.mapTime(whole,2));
  }
});

ok('the project keeps a composition\'s pixel size while text width stays a share of the frame',()=>{
  global.window=global;global.DoomCompositionManifest=M;global.DoomCompositionTree=T;
  require('./video-project.js');
  let n=0;const raw={clips:[{id:'room',kind:'composition',track:'v1',start:0,duration:2,source:'DOOM.composition({render(){}})',width:1080,height:1920},
    {id:'cap',kind:'text',track:'o3',start:0,duration:1,text:'hi',width:9}]};
  const clips=StudioVideoProject.clean(raw,{media:new Map(),FX:{},TR:{},S3:{},textDefaults:{},VT:{},uid:()=>'u'+(++n)}).clips;
  assert.deepEqual([clips[0].width,clips[0].height],[1080,1920]);
  assert.equal(clips[1].width,2);
  const again=StudioVideoProject.clean({clips},{media:new Map(),FX:{},TR:{},S3:{},textDefaults:{},VT:{},uid:()=>'u'+(++n)}).clips;
  assert.equal(again[0].width,1080,'reopening a saved project keeps the size');
});

const speech=require('./libs/composition/speech.js');
ok('speech respects audio start, trim, speed, pauses and silence',()=>{
  const audio={kind:'audio',start:1,in:.5,speed:2,duration:1};
  const m={phonemes:[{phone:'p',start:.5,end:.6},{phone:'a',start:.6,end:.9},{phone:'i',start:2.4,end:2.6}]};
  assert.equal(speech.at(audio,m,.99),null);
  assert.equal(speech.at(audio,m,1.025).shape,'MBP');
  assert.equal(speech.at(audio,m,1.1).shape,'A');
  assert.equal(speech.at(audio,m,1.3),null);
  assert.equal(speech.at(audio,m,1.99).shape,'E');
  assert.equal(speech.at(audio,m,2),null);
  assert.equal(speech.at(audio,m,1.1,true),null);
  assert.equal(speech.at({...audio,volume:0},m,1.1),null);
  assert.equal(speech.at(audio,{},1.1),null);
});
ok('viseme weights are deterministic across repeated seeks and close for plosives',()=>{
  const cues=[{phone:'m',start:0,end:.05},{phone:'a',start:.05,end:.18},{phone:'\u02d0',start:.18,end:.23}];
  assert.equal(speech.sample(cues,.025).mix,0);
  const a=speech.sample(cues,.05);
  assert.equal(a.shape,'A');assert.equal(a.other,'MBP');assert.equal(a.mix,.5);
  assert.equal(speech.sample(cues,.22).shape,'A');
  assert.deepEqual(a,speech.sample(cues,.05));
});
console.log(n+' composition checks passed');
