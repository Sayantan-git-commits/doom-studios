const assert=require('node:assert/strict'),S=require('./shapes.js'),C=require('./core.js');
// A thin detected line with a soft shadow has asymmetric padding exceeding 49%.
const line=C.layer('shape',{shape:'line',x:734,y:701,w:76,h:18,color:'#111111',insetLeft:9/76,insetRight:6/76,insetTop:4/18,insetBottom:12/18});
assert(S.validInsets(line));const project=C.blank();project.layers=[line];assert.doesNotThrow(()=>C.validate(project));assert(S.draw(line).includes('translate(9 4)'));
for(const insets of [{insetLeft:-.01},{insetBottom:1},{insetTop:.5,insetBottom:.5},{insetLeft:.7,insetRight:.4},{insetTop:NaN},{insetLeft:'0.2'}])assert(!S.validInsets(insets));
console.log('PASS: asymmetric detected-shape padding is accepted; negative, nonnumeric and zero-area shapes remain rejected.');
