const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const test=`
El.prototype.prepend=function(...items){this.children.unshift(...items);};
ctx.StudioArchive=require('./project-archive.js');
ctx.fetch=async()=>{throw Error('Native imports must not call OCR or rembg');};
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
const original=ctx.StudioCore.blank();
original.layers.push(ctx.StudioCore.text('Legacy',20,30,36,'#111111',{name:'Detected text: Legacy',previewSrc:'data:image/png;base64,AA==',backgroundEnabled:true,backgroundColor:'#b5b5b5'}),ctx.StudioCore.layer('shape',{name:'Detected circle',shape:'circle',previewSrc:'data:image/png;base64,AA=='}));
storage.set('doom-studio-project',JSON.stringify(original));
vm.runInContext(fs.readFileSync('app.js','utf8'),ctx,{filename:'app.js'});
(async()=>{
 const snapshot=()=>JSON.parse(storage.get('doom-studio-project'));
 let current=snapshot();assert.equal(current.layers[0].backgroundEnabled,false);assert.equal(current.layers[0].previewSrc,undefined);assert.equal(current.layers[1].previewSrc,undefined);assert(!ctx.StudioCore.svg(current).includes('<image'));
 ids.undo.click();assert.deepEqual(snapshot(),JSON.parse(JSON.stringify(original)),'Existing-canvas cleanup is undoable');
 const project=ctx.StudioCore.blank();project.name='Original Studio artwork';project.background.color='#b5b5b5';
 project.layers.push(ctx.StudioCore.layer('shape',{shape:'diya',name:'Original diya',rotateX:20}),ctx.StudioCore.layer('shape',{shape:'circle',name:'Original circle'}),ctx.StudioCore.text('Original font',30,50,45,'#991122',{font:'Georgia',weight:700}));
 const file=new Blob([ctx.StudioArchive.embedSvg(ctx.StudioCore.svg(project),project)],{type:'image/svg+xml'});
 await ids.analysisInput.onchange({target:{files:[file],value:''}});
 assert.deepEqual(snapshot(),JSON.parse(JSON.stringify(project)),'Native metadata restores exact identities, transforms and typography');
 ids.undo.click();assert.deepEqual(snapshot(),JSON.parse(JSON.stringify(original)),'Import is undoable');
 console.log('PASS actual upload bypasses analysis for native exports; exact objects restored; legacy text and shape crops cleaned with undo.');
})().catch(e=>{console.error(e);process.exitCode=1;});`;
vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`,{filename:'native-import-harness.cjs'})(require,process);
