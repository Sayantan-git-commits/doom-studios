/* Ready scenes and the film check: a scene goes on the timeline and plays, scene files need a sign-in, and the check finds planted faults. */
const {BASE}=require('./check-login.cjs'),{chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http');
const plain=p=>new Promise((ok,no)=>http.get(BASE+p,r=>{r.resume();ok(r.statusCode);}).on('error',no));
(async()=>{for(const p of ['/scenes/index.json','/scenes/library/data-chart/data-chart.html'])assert.equal(await plain(p),401,p);
const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:1440,height:860}}),faults=[];p.on('pageerror',e=>faults.push(e.message));
await p.goto(BASE+'/video.html');await p.waitForFunction(()=>window.DoomVideo?.kit&&window.Doom3D);assert.ok(await p.isVisible('#doomSays'));
assert.match((await p.request.get(BASE+'/scenes/library/data-chart/data-chart.html')).headers()['content-type'],/text\/plain/);
await p.click('[data-tab=scenes]');await p.waitForSelector('.v3dcard[data-scene]');await p.fill('#sceneFind','data chart');await p.click('[data-scene=data-chart]');await p.waitForFunction(()=>DoomVideo.project.clips.length>0);assert.ok(await p.isHidden('#doomSays'));
assert.ok(await p.evaluate(async()=>{const a=await DoomVideo.frameAt(1),z=await DoomVideo.frameAt(8);let d=0;for(let i=0;i<a.length;i+=4)d+=Math.abs(a[i]-z[i]);return d/a.length;})>.5,'the scene does not move');
const T=(id,start,duration,x)=>({kind:'text',track:'o1',id,start,duration,x:.5,y:.4,size:90,width:.86,color:'#ffffff',font:'Inter',weight:700,align:'center',...x});
const r=await p.evaluate(f=>DoomVideo.check(f),{version:1,name:'Faults',canvas:{preset:'reel',width:1080,height:1920,fps:30,background:'#101010'},clips:[T('good',0,2,{text:'Good words'}),T('wide',2,2,{text:'Supercalifragilisticexpialidocious',size:160}),T('dim',4,2,{text:'You cannot see me',color:'#161616'}),T('fast',6,.5,{text:'one two three four five six seven eight nine'}),T('still',9,5,{text:'Standing still here'})]});
const said=(id,w)=>r.findings.some(f=>(f.clip||'')===id&&w.test(f.text));assert.equal(r.ok,false);assert.ok(said('wide',/runs off/)&&said('dim',/cannot be seen/)&&said('fast',/before it can be read/)&&said('',/Nothing moves from 9/)&&said('',/empty from 6\.5/));assert.ok(!r.findings.some(f=>f.clip==='good'));
await p.click('#checkBtn');await p.waitForSelector('.vfinding');await p.click('.vfinding >> nth=0');assert.ok(await p.isHidden('#checkDialog'));assert.equal(await p.evaluate(()=>DoomVideo.kit.selected?.id),'wide');
assert.deepEqual(faults,[]);await b.close();console.log('Scenes and film check passed.');})().catch(e=>{console.error(e);process.exit(1);});
