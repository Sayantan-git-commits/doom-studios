const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const test=`
El.prototype.addEventListener=function(name,fn){(this.events??={})[name]=fn;};
El.prototype.prepend=function(...items){this.children.unshift(...items);};
const listeners={},images=new Map();let imageNumber=0;
ctx.document.addEventListener=(name,fn)=>{(listeners[name]??=[]).push(fn);};
ids.authOverlay.classList.contains=()=>true;
ctx.FileReader=class {readAsDataURL(file){this.result='data:image/png;base64,'+Buffer.from(String(imageNumber++)).toString('base64');images.set(this.result,file);this.onload();}};
ctx.Image=class {set src(value){const f=images.get(value);this.naturalWidth=f.w;this.naturalHeight=f.h;this.onload();}};
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js','image-import.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
(async()=>{
 const state=()=>JSON.parse(storage.get('doom-studio-project'));
 const before=state();
 await ids.assetInput.onchange({target:{files:[{name:'tall.png',type:'image/png',size:100,w:300,h:3000},{name:'wide.png',type:'image/png',size:100,w:3000,h:300}],value:'filled'}});
 let p=state();assert.equal(p.layers.length,before.layers.length+2);assert.equal(p.layers.at(-2).w/p.layers.at(-2).h,.1);assert.equal(p.layers.at(-1).w/p.layers.at(-1).h,10);ctx.StudioCore.validate(p);
 ids.undo.click();assert.deepEqual(state(),before,'One Undo restores an entire multi-file upload');
 assert.equal(typeof ids.canvasViewport.events.drop,'function');assert(listeners.paste.length===1);
 assert.equal(typeof ids.uploadAsset.onclick,'function','The Add image button is connected');
 assert.equal(ctx.document.documentElement.dataset.theme,'dark','OLED is the default interface');
 assert.equal(storage.get('doom-studio-ui-skin'),'oled-orange-v1');
 const artwork=JSON.stringify(state());ids.themeToggle.click();assert.equal(ctx.document.documentElement.dataset.theme,'light');assert.equal(JSON.stringify(state()),artwork,'Interface theme never changes artwork');
 ids.themeToggle.click();assert.equal(ctx.document.documentElement.dataset.theme,'dark');
 console.log('PASS: live application wiring for multi-file upload, tall/wide proportions, Undo, drop/paste, image toolbar and OLED/light theme without changing artwork.');
})().catch(e=>{console.error(e);process.exitCode=1;});`;
vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`,{filename:'canvas-import-ui-harness.cjs'})(require,process);
