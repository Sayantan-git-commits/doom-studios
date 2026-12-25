const assert=require('node:assert/strict');
const C=require('./core.js');
const sample=(w,h,color)=>Uint8ClampedArray.from({length:w*h*4},(_,i)=>color[i%4]);
const pixels=sample(100,100,[224,237,245,255]);
for(let y=35;y<65;y++)for(let x=30;x<70;x++)pixels.set([10,10,10,255],(y*100+x)*4);
assert.equal(C.sampleSurroundings(pixels,100,100,{x:30,y:35,w:40,h:30}),'#e0edf5','Text and shadow inside the region must not contaminate surrounding color');
assert.equal(C.sampleSurroundings(pixels,100,100,{x:0,y:0,w:10,h:10,rotation:30}),'#e0edf5','Rotated edge layers use remaining visible surroundings');
assert.throws(()=>C.sampleSurroundings(sample(10,10,[0,0,0,0]),10,10,{x:0,y:0,w:10,h:10}),/No visible surroundings/);
for(const type of ['text','image','shape','ribbon','sticker']){
 const s=C.blank();
 const t=type==='text'?C.text('Hello',50,60,30,'#112233',{w:120,h:40}):C.layer(type,{x:50,y:60,w:120,h:40,color:'#112233',shape:'circle',src:'data:image/png;base64,AA==',text:'Hello',textColor:'#ffffff',size:20,fold:10,curve:0,points:16});
 Object.assign(t,{backgroundEnabled:true,backgroundColor:'#e0edf5',backgroundPadding:7,rotation:25});
 s.layers.push(t);C.validate(s);const svg=C.svg(s);
 assert.match(svg,/data-component-background="true" x="-7" y="-7"/);
 assert(svg.indexOf('data-component-background')>svg.indexOf('rotate(25'),'Fill rotates and travels with its component');
 assert(svg.indexOf('data-component-background')<svg.lastIndexOf(type==='image'?'<image':type==='text'?'<text':'</g>'));
 assert.deepEqual(C.validate(JSON.parse(JSON.stringify(s))),s,'Save/open preserves fills');
 t.backgroundEnabled=false;assert(!C.svg(s).includes('data-component-background'));
 t.backgroundEnabled=true;t.backgroundColor='url(evil)';assert.throws(()=>C.validate(s),/background color/);
 t.backgroundColor='#112233';t.backgroundPadding=101;assert.throws(()=>C.validate(s),/padding/);
}
const original=C.blank();original.layers.push(C.text('Before',0,0,25,'#111111',{w:150,h:35,previewSrc:'data:image/png;base64,AA==',backgroundEnabled:true,backgroundColor:'#e0edf5'}));
assert(C.svg(original).indexOf('data-component-background')<C.svg(original).lastIndexOf('<image'));
delete original.layers[0].previewSrc;original.layers[0].text='After editing';
assert(C.svg(original).includes('data-component-background'),'Removing text preview must not remove its fill');
const legacy=C.blank();legacy.layers.push(C.text('Legacy',0,0,25));C.validate(legacy);assert(!C.svg(legacy).includes('data-component-background'));
console.log('PASS: surrounding samples, edge/rotation cases, text edit persistence, all five layer types, SVG fill ordering, project round trips and invalid fill rejection.');
