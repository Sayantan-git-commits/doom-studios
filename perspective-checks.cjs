const assert=require('node:assert/strict'),C=require('./core.js');
const base={x:100,y:80,w:300,h:150,rotation:0};
assert.deepEqual(C.projectLayerPoint(base,0,0),[100,80]);
assert(Math.abs(C.projectLayerPoint({...base,rotateX:60},150,0)[1]-119.42552494523275)<1e-9);
for(const type of ['text','image','shape','ribbon','sticker']){
 const p=C.blank(),t=C.layer(type,{...base,rotateX:35,rotateY:-45,perspective:900,text:'Perspective',size:30,font:'Georgia',weight:700,align:'left',src:'data:image/png;base64,AA==',shape:'circle',points:16,fold:20,curve:0});p.layers.push(t);C.validate(p);
 const svg=C.svg(p);assert.equal((svg.match(/<use /g)||[]).length,200);
 assert.equal((svg.match(/data-layer=/g)||[]).length,1);
 assert(!/NaN|Infinity/.test(svg));assert.deepEqual(C.validate(JSON.parse(JSON.stringify(p))),p);
 const tilted=C.svg(p,t.id);assert(tilted.includes('<polygon pointer-events="none"'));assert(!tilted.includes('data-resize="true"'));
 t.rotateX=0;t.rotateY=0;assert(!C.svg(p).includes('<use '),'Reset returns original vector renderer');
 t.rotateX=86;assert.throws(()=>C.validate(p),/3D rotation/);t.rotateX=0;t.perspective=0;assert.throws(()=>C.validate(p),/perspective/);
}
const p=C.blank();p.layers.push(C.text('This weekend,',50,50,42,'#ffdd66',{w:450,h:50,fitText:true}));assert.equal(C.wrappedLines(p.layers[0]).length,1);assert(C.svg(p).includes('textLength="450"'));
console.log('PASS: projection, all layer types, reset, mesh/selection exports, round trips, bounded angles and fitted OCR text.');
