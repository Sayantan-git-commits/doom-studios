const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const test=`
ctx.FileReader=class {readAsDataURL(){this.result='data:image/png;base64,AA==';this.onload();}};
El.prototype.getContext=function(){return {drawImage(){},getImageData(x,y,w,h){return {data:Uint8ClampedArray.from({length:w*h*4},(_,i)=>[224,237,245,255][i%4])};}};};
ctx.Image=class {set src(value){this.naturalWidth=800;this.naturalHeight=400;this.onload();}};
ctx.fetch=async()=>({ok:true,json:async()=>({width:800,height:400,foreground:'AA==',background:'AA==',components:[{kind:'foreground',name:'Foreground 1',x:10,y:10,w:100,h:100,src:'AA=='}],lines:[]})});
const unsupported=JSON.stringify([{category:'future-type',name:'keep me',src:'data:image/png;base64,AA=='}]);
storage.set('doom-studio-analyzed-assets',unsupported);
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
(async()=>{await ids.analysisInput.onchange({target:{files:[{size:10,type:'image/png',name:'test.png'}],value:'x'}});assert.equal(storage.get('doom-studio-analyzed-assets'),unsupported);assert.match(ids.toast.textContent,/some components could not be saved/i);assert.equal(JSON.parse(storage.get('doom-studio-project')).layers.length,3);console.log('PASS: unsupported library data is preserved; the analyzed canvas remains available.');})().catch(e=>{console.error(e);process.exitCode=1;});`;
vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`,{filename:'analysis-recovery-harness.cjs'})(require,process);
