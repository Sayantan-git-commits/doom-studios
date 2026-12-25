const assert=require('node:assert/strict'),C=require('./core.js'),I=require('./image-import.js');
assert.deepEqual(C.canvasSize(C.blank()),{width:1200,height:1200});
for(const canvas of [{width:1080,height:1920},{width:1920,height:1080},{width:4096,height:2048},{width:1,height:1}]){
 const p=C.blank();p.canvas=canvas;C.validate(p);const svg=C.svg(p);assert(svg.includes(`viewBox="0 0 ${canvas.width} ${canvas.height}"`));assert(svg.includes(`scale(${canvas.width/1200} ${canvas.height/1200})`));assert.deepEqual(C.canvasSize(JSON.parse(JSON.stringify(p))),canvas);
 const placement=I.fitImage(800,400,null,0,canvas);assert(placement.x>=0&&placement.y>=0&&placement.x+placement.w<=canvas.width&&placement.y+placement.h<=canvas.height);assert.equal(placement.w/placement.h,2);
}
for(const canvas of [null,{width:0,height:100},{width:100.5,height:100},{width:'100',height:100},{width:8193,height:1},{width:8192,height:8192}])assert.throws(()=>C.validate({...C.blank(),canvas}),/pixel/);
assert.deepEqual(C.imagePlacement(800,400,{width:800,height:400}),{scale:1,w:800,h:400,x:0,y:0});
assert.deepEqual(C.imagePlacement(800,400,{width:1080,height:1920}),{scale:1.35,w:1080,h:540,x:0,y:690});
const large=C.blank();large.canvas={width:4096,height:2048};large.layers=[C.layer('shape',{shape:'rectangle',x:3000,y:100,w:800,h:100})];
C.validate(large);large.components=[structuredClone(large.layers[0])];
assert.doesNotThrow(()=>C.validate(JSON.parse(JSON.stringify(large))),'A component saved on a large canvas must reopen');
large.canvas={width:800,height:400};
assert.doesNotThrow(()=>C.validate(JSON.parse(JSON.stringify(large))),'Matching a smaller upload must preserve existing off-canvas layers');
console.log('PASS canvas dimensions, legacy defaults, validation limits, SVG, persistence, proportional import and analysis placement.');
