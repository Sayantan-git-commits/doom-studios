const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ids=new Map();let dialog;
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.hidden=false;this.disabled=false;this.textContent='';}
 set innerHTML(value){for(const m of value.matchAll(/id="([^"]+)"/g))ids.set(m[1],new El('input'));}
 querySelector(selector){return ids.get(selector.slice(1));}setAttribute(){}append(...items){this.children.push(...items);}addEventListener(){}showModal(){this.open=true;}close(){this.open=false;}
 getContext(){return {drawImage(){}};}toBlob(callback){callback(new Blob(['sample'],{type:'image/png'}));}
}
const src='data:image/png;base64,AA==',generated='data:image/png;base64,AQ==';
let configured=true,removeFails=false,calls=[],layers=[],commits=0,messages=[];
const ctx={console,Blob,AbortSignal,document:{body:new El('body'),createElement:tag=>{const el=new El(tag);if(tag==='dialog')dialog=el;return el;}},fetch:async(url,options={})=>{
 calls.push({url,options});
 if(url.startsWith('data:'))return {blob:async()=>new Blob(['image'])};
 if(url.endsWith('/repair/status'))return {ok:true,json:async()=>({provider:'Gemini',configured,model:'gemini-3.1-flash-image',providers:{'qwen-space':{available:true}}})};
 if(url.endsWith('/repair/config')){configured=true;return {ok:true,json:async()=>({configured:true,providers:{'qwen-space':{available:true}}})};}
 if(url.endsWith('/repair'))return {ok:true,json:async()=>({image:generated})};
 if(url.endsWith('/remove'))return removeFails?{ok:false,json:async()=>({error:'Test removal failure'})}:{ok:true,blob:async()=>new Blob(['cutout'])};
 throw Error('Unexpected URL '+url);
}};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('repair-ui.js','utf8'),ctx);
const panel=ctx.StudioRepair.create({apiUrl:p=>'http://127.0.0.1:8770/api'+p,loadImage:async()=>({naturalWidth:200,naturalHeight:100}),readData:async()=>src,getLayers:()=>layers,commit:fn=>{commits++;fn();},toast:msg=>messages.push(msg)});
const $=id=>ids.get(id);
const layer=()=>({id:'picture',type:'image',name:'Boy and laptop',src,x:60,y:80,w:300,h:250,rotateX:20});
async function generate(){ $('repairPrompt').value='Repair the distorted laptop; keep the boy unchanged.';await $('repairGenerate').onclick();}
(async()=>{
 layers=[layer()];const before=JSON.stringify(layers[0]);await panel.open(layers[0]);await generate();
 assert.equal(JSON.stringify(layers[0]),before,'Generating a preview cannot mutate the canvas');assert.equal(commits,0);assert.equal($('repairAfter').src,generated);
 await $('repairApply').onclick();assert.equal(layers[0].src,generated);assert.equal(layers[0].repairOriginalSrc,src);assert.equal(layers[0].rotateX,20);assert.equal(layers[0].x,60);assert.equal(commits,1);
 layers=[layer()];await panel.open(layers[0]);await generate();layers[0].src='data:image/png;base64,Ag==';await $('repairApply').onclick();assert.match($('repairStatus').textContent,/original layer changed/i);assert.equal(commits,1);
 $('repairClose').onclick();layers=[layer()];await panel.open(layers[0]);await generate();removeFails=true;await $('repairApplyRemove').onclick();assert.equal(layers[0].src,src);assert.equal($('repairApply').disabled,false);assert.match($('repairStatus').textContent,/Test removal failure/);
 $('repairClose').onclick();configured=false;await panel.open(layers[0]);$('repairProvider').value='gemini';await $('repairProvider').onchange();assert.equal($('repairGenerate').disabled,true);$('repairKey').value='not-a-real-key';await $('repairConnect').onclick();assert.equal($('repairKey').value,'');assert.equal($('repairGenerate').disabled,false);assert(!JSON.stringify(layers).includes('not-a-real-key'));
 await generate();$('repairClose').onclick();assert.equal(layers[0].src,src,'Discarding preview preserves the source');assert(!dialog.open);
 const callCount=calls.filter(c=>c.url.endsWith('/repair')).length;await panel.open(layers[0]);await $('repairImport').onchange({target:{files:[{type:'image/png',size:200}],value:'x'}});assert.equal($('repairApply').disabled,false);await $('repairApply').onclick();assert.equal(calls.filter(c=>c.url.endsWith('/repair')).length,callCount,'Import must not call a generation provider');
 console.log('PASS: repair preview/apply/discard, preserved geometry, stale-layer protection, removal failure recovery and session-only key UI.');
})().catch(error=>{console.error(error);process.exitCode=1;});
