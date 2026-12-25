const assert=require('node:assert/strict'),C=require('./core.js'),shapes=require('./shapes.js'),S=require('./source-style.js');
for(const shape of shapes.names){const p=C.blank(),target=C.layer('shape',{shape:'custom-mask',maskWidth:2,maskHeight:2,runs:[[0,0,2]],previewSrc:'data:image/png;base64,AA==',x:70,y:90,w:120,h:80,color:'#d09231',rotateX:25,rotateY:-15,perspective:1300,rotation:30});p.layers=[target];const id=target.id;
 C.replaceFromLibrary(target,C.layer('shape',{shape,color:'#000000'}));C.validate(p);assert.equal(p.layers.length,1);assert.equal(target.id,id);assert.equal(target.color,'#d09231');assert.equal(target.x,70);assert.equal(target.rotateX,25);assert.equal(target.rotation,30);assert.equal(target.previewSrc,undefined);assert.equal(target.runs,undefined);
}
const locked=C.layer('shape',{shape:'circle',locked:true});assert.throws(()=>C.replaceFromLibrary(locked,C.layer('shape',{shape:'star'})),/Unlock/);
const rgb=Uint8ClampedArray.from({length:30*20*4},(_,i)=>[250,250,250,255][i%4]);for(let y=5;y<15;y++)for(let x=5;x<25;x++)rgb.set([170,40,65,255],(y*30+x)*4);assert.equal(S.inkMask(rgb,30,20).color,'#aa2841');
console.log('PASS: every library shape replaces in place with detected color and 3D transforms, removes old crop/mask, and respects locked layers.');
