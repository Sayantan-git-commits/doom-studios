const assert=require('node:assert/strict'),C=require('./core.js'),I=require('./image-import.js');
class Surface{
 constructor(){this.events={};this.active=new Set();this.classList={add:v=>this.active.add(v),remove:v=>this.active.delete(v)};}
 addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
 fire(name,event={}){for(const fn of this.events[name]||[])fn(event);}
 getBoundingClientRect(){return {left:100,top:50,width:600,height:600};}
}
const file=(name='picture.png',w=1000,h=500,type='image/png',size=100)=>({name,type,size,w,h,slice(a,b,mime){return {...this,type:mime};}});
const event=(files,extra={})=>({target:{closest:()=>null},prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},dataTransfer:{files,types:['Files']},...extra});
(async()=>{
 let project=C.blank(),past=[],selected=null,allow=true,release;
 const messages=[],map=new Map();let counter=0,converted=0;
 const viewport=new Surface(),mount=new Surface(),doc=new Surface();
 global.document={createElement:()=>({getContext:()=>({drawImage(){}}),toBlob(callback){converted++;callback({type:'image/png',size:5,w:1,h:1});}})};
 const importer=I.create({core:C,getState:()=>project,canImport:()=>allow,notify:m=>messages.push(m),
  async readData(input){if(input.wait)await new Promise(r=>release=r);const src=`data:${input.type};base64,${Buffer.from(String(counter++)).toString('base64')}`;map.set(src,input);return src;},
  async loadImage(src){const f=map.get(src);if(f.bad)throw Error('Unreadable image');return {naturalWidth:f.w,naturalHeight:f.h};},
  insert(layers){past.push(structuredClone(project));project.layers.push(...layers);selected=layers.at(-1).id;}});
 importer.attach(viewport,mount,doc);
 const before=structuredClone(project);
 await importer.importFiles([file('portrait.png',400,2000),file('landscape.jpg',4000,1000,'image/jpeg')]);
 assert.equal(project.layers.length,2);assert.equal(past.length,1,'A multi-image import is one undo step');
 assert.equal(project.layers[0].w/project.layers[0].h,.2,'Tall pictures retain their aspect ratio');
 assert.equal(project.layers[1].w/project.layers[1].h,4);assert.equal(selected,project.layers[1].id);C.validate(project);
 project=past.pop();assert.deepEqual(project,before);
 const drop=event([file()],{clientX:400,clientY:350});viewport.fire('dragenter',drop);assert(viewport.active.has('drop-active'));
 viewport.fire('drop',drop);await importer.whenIdle();assert(drop.prevented&&drop.stopped);assert(!viewport.active.has('drop-active'));
 assert.equal(project.layers[0].x+project.layers[0].w/2,600,'Drop coordinates account for scaled artboards');
 assert.equal(project.layers[0].y+project.layers[0].h/2,600);
 const clipboard={items:[{kind:'file',getAsFile:()=>file('clipboard.png')}]};
 const textPaste=event([],{clipboardData:clipboard,target:{closest:selector=>selector.includes('input')?{}:null}});
 doc.fire('paste',textPaste);assert(!textPaste.prevented,'Text fields keep their normal paste behavior');
 const paste=event([],{clipboardData:clipboard});doc.fire('paste',paste);await importer.whenIdle();assert(paste.prevented);assert.equal(project.layers.length,2);
 allow=false;const blocked=event([],{clipboardData:clipboard});doc.fire('paste',blocked);assert(!blocked.prevented);allow=true;
 const outside=event([file()]);doc.fire('drop',outside);assert(outside.prevented,'Dropping outside the canvas cannot navigate away');
 await importer.importFiles([file('broken.png',20,20,'image/png',0),file('too-big.png',100,100,'image/png',11*1024*1024),file('document.pdf',20,20,'application/pdf')]);assert.equal(project.layers.length,2);assert(messages.at(-1).includes('skipped'));
 await importer.importFiles([file('animation.gif',800,400,'image/gif')]);assert.equal(converted,1);assert(project.layers.at(-1).src.startsWith('data:image/png;'));C.validate(project);
 await importer.importFiles([file('huge.png',10000,10000)]);assert.equal(project.layers.length,3);assert(messages.at(-1).includes('40 megapixels'));
 const waiting=importer.importFiles([{...file(),wait:true}]);await new Promise(r=>setImmediate(r));project=C.blank();release();await waiting;assert.equal(project.layers.length,0,'An image cannot land in a different project after asynchronous loading');
 project.layers=Array.from({length:C.layerLimit-1},()=>C.layer('image',{src:'data:image/png;base64,AA=='}));await importer.importFiles([file(),file()]);assert.equal(project.layers.length,C.layerLimit);C.validate(project);
 await importer.importFiles([file()]);assert.equal(project.layers.length,C.layerLimit);assert(messages.at(-1).includes(C.layerLimit+' layers'));
 const fakeSvgDoc={documentElement:{localName:'svg'},querySelector:()=>null,querySelectorAll:()=>[]};global.DOMParser=class{parseFromString(){return fakeSvgDoc;}};
 project=C.blank();await importer.importFiles([{...file('vector.svg',100,100,'image/svg+xml'),text:async()=>'<svg><rect fill="url(\'#local\')"/></svg>'}]);assert.equal(project.layers.length,1,'Local SVG paint references can be rasterized');
 await importer.importFiles([{...file('external.svg',100,100,'image/svg+xml'),text:async()=>'<svg><style>@import "https://example.com/a.css"</style></svg>'}]);assert.equal(project.layers.length,1);assert(messages.at(-1).includes('external resources'));
 console.log('PASS: actual drop/paste handlers, proportional import, batch undo, format conversion, limits, text-field paste, auth guard and project-switch safety.');
})().catch(e=>{console.error(e);process.exitCode=1;});
