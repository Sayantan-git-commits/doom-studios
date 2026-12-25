const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const test=`
El.prototype.prepend=function(...items){this.children.unshift(...items);};
ctx.AbortSignal=AbortSignal;
ctx.FileReader=class {readAsDataURL(){this.result='data:image/png;base64,AA==';this.onload();}};
ctx.Image=class {set src(value){this.naturalWidth=800;this.naturalHeight=400;this.onload();}};
ctx.fetch=async(url)=>url.endsWith('/health')?({ok:true,json:async()=>({features:['clean-analysis-v2']})}):({ok:true,json:async()=>({width:800,height:400,background:'AA==',foreground:'AA==',backgroundInfo:{kind:'gradient',color:'#eeeeff',corners:['#eeeeff','#ffffff','#ffeeee','#ffffff']},lines:[],components:[
 {kind:'text',name:'Headline',text:'Headline',color:'#123456',x:100,y:100,w:300,h:40,src:'AA=='},
 {kind:'foreground',name:'Picture',x:500,y:100,w:100,h:100,src:'AA=='},
 {kind:'shape',role:'ribbon',name:'Ribbon',shape:'rectangle',color:'#dd1122',x:0,y:50,w:700,h:30,src:'AA=='}]})});
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
(async()=>{
 await ids.analysisInput.onchange({target:{files:[{size:100,type:'image/png',name:'poster.png'}],value:''}});
 const p=JSON.parse(storage.get('doom-studio-project'));ctx.StudioCore.validate(p);
 assert.equal(p.layers.length,5);assert.equal(p.layers[1].role,'background');assert.equal(p.layers[2].role,'ribbon');assert.equal(p.layers[3].type,'image');assert.equal(p.layers[4].type,'text');
 assert.equal(p.layers[4].backgroundEnabled,false);assert.equal(p.background.color,'#eeeeff');assert.equal(p.background.count,0);
 assert.equal(p.layers[4].previewSrc,undefined);assert.equal(p.layers[2].previewSrc,undefined);
 assert.equal(p.layers[1].type,'shape');assert.equal(p.layers[4].w,450,'Text retains its detected width');
 ids.layerList.children[0].click();const walk=e=>[e,...e.children.flatMap(walk)];
 const field=walk(ids.inspectorFields).find(e=>e.id==='prop-text');field.value='Changed';await field.oninput();field.onchange();
 const edited=JSON.parse(storage.get('doom-studio-project'));assert.equal(edited.layers[4].backgroundEnabled,false);assert(!ctx.StudioCore.svg(edited).includes('data-component-background'));assert(ctx.StudioCore.svg(edited).includes('>Changed</'));
 assert.equal(edited.layers[1].role, 'background');
 console.log('PASS: actual upload handler creates native background, orders ribbon/picture/text, and edits text without boxes or mint fallback.');
})().catch(e=>{console.error(e);process.exitCode=1;});`;
vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`,{filename:'clean-import-harness.cjs'})(require,process);
