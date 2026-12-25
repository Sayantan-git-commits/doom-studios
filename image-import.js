(function(root){'use strict';
const TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif','image/svg+xml']);
const EXT={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif',svg:'image/svg+xml'};
const MAX_BYTES=10*1024*1024,MAX_PIXELS=40_000_000;
function typeOf(file){return TYPES.has(file.type)?file.type:EXT[(file.name||'').split('.').pop().toLowerCase()]||'';}
function fitImage(width,height,point=null,offset=0,canvas={width:1200,height:1200}){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width*height>MAX_PIXELS)throw Error('Choose an image with at most 40 megapixels.');
 point=point||{x:canvas.width/2,y:canvas.height/2};
 const scale=Math.min(1,Math.min(600,canvas.width)/width,Math.min(700,canvas.height)/height),w=width*scale,h=height*scale;
 const clamp=(v,max)=>Math.max(0,Math.min(max,v));
 return {w,h,x:clamp(point.x-w/2+offset,canvas.width-w),y:clamp(point.y-h/2+offset,canvas.height-h)};
}
function editable(target){return !!target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');}
function imageFiles(transfer){
 const files=[...(transfer?.files||[])];
 if(!files.length)for(const item of [...(transfer?.items||[])])if(item.kind==='file'){const file=item.getAsFile();if(file)files.push(file);}
 return files.filter(file=>!!typeOf(file));
}
function validateSvg(text){
 const doc=new DOMParser().parseFromString(text,'image/svg+xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='svg'||doc.querySelector('script,foreignObject,iframe,object,embed,link'))throw Error('This SVG contains unsupported active content. Use a PNG instead.');
 for(const el of doc.querySelectorAll('*'))for(const attr of [...el.attributes]){
  if(/^on/i.test(attr.name))throw Error('This SVG contains active content. Use a PNG instead.');
  if(/(?:^|:)href$/i.test(attr.name)&&attr.value&&!attr.value.startsWith('#')&&!/^data:image\/(png|jpeg|webp);base64,/i.test(attr.value))throw Error('SVG images must have embedded assets. Use a PNG instead.');
 }
 if(/@import\b/i.test(text)||[...text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)].some(match=>!match[2].trim().startsWith('#')))throw Error('SVG external resources are unsupported. Use a PNG instead.');
}
function create(api){
 let queue=Promise.resolve();
 async function process(files,options){
  if(api.canImport&&!api.canImport())return api.notify('Sign in and close the dialog before adding images.');
  const project=api.getState(),available=(api.core.layerLimit||300)-project.layers.length;
  if(!available)return api.notify('This project already has '+project.layers.length+' layers, the most it can hold. Remove a layer before adding an image.');
  const inputs=[...files].slice(0,available),layers=[],errors=[];
  for(const [i,file] of inputs.entries()){
   try{
    const mime=typeOf(file);if(!mime)throw Error('Use PNG, JPEG, WebP, GIF, BMP, AVIF or SVG.');
    if(!file.size||file.size>MAX_BYTES)throw Error('Choose an image smaller than 10 MB.');
    if(mime==='image/svg+xml')validateSvg(await file.text());
    let src=await api.readData(file.type?file:file.slice(0,file.size,mime));
    const image=await api.loadImage(src),width=image.naturalWidth,height=image.naturalHeight;
    const geometry=fitImage(width,height,options.point,i*24,api.core.canvasSize(project));
    // Store browser-readable extra formats as PNG, preserving transparency and
    // the project's existing PNG/JPEG/WebP image contract. GIF uses frame one.
    if(!/^data:image\/(png|jpeg|webp);base64,/i.test(src)){
     const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
     canvas.getContext('2d').drawImage(image,0,0);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     if(!blob||blob.size>MAX_BYTES)throw Error('The converted image is too large. Resize it and try again.');
     src=await api.readData(blob);
    }
    layers.push(api.core.layer('image',{name:(file.name||'Pasted image').slice(0,160),src,...geometry}));
   }catch(error){errors.push((file.name||'Image')+': '+(error.message||'Could not read this image.'));}
  }
  if(api.getState()!==project)return api.notify('The project changed while images loaded. Add them to the current project again.');
  if(layers.length>available)return api.notify('There are not enough free layers. Add fewer images.');
  if(api.canImport&&!api.canImport())return api.notify('The editor is unavailable. Add the images after signing in.');
  if(layers.length)api.insert(layers);
  const limited=files.length>available?' Layer limit reached.':'';
  api.notify(errors.length?(layers.length?`${layers.length} image${layers.length===1?'':'s'} added. `:'')+errors[0]+(errors.length>1?` (${errors.length} skipped)`:''):layers.length?`${layers.length===1?'Image':layers.length+' images'} added. Drag to move; Undo restores the canvas.${limited}`:'Choose an image file.');
 }
 function importFiles(files,options={}){const inputs=[...files];queue=queue.then(()=>process(inputs,options)).catch(error=>api.notify(error.message||'Could not add these images.'));return queue;}
 function attach(viewport,mount,doc=document){
  let entered=0;
  const isFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files')||imageFiles(e.dataTransfer).length>0;
  const clear=()=>{entered=0;viewport.classList.remove('drop-active');};
  viewport.addEventListener('dragenter',e=>{if(!isFiles(e))return;e.preventDefault();entered++;viewport.classList.add('drop-active');});
  viewport.addEventListener('dragover',e=>{if(!isFiles(e))return;e.preventDefault();e.dataTransfer.dropEffect='copy';viewport.classList.add('drop-active');});
  viewport.addEventListener('dragleave',()=>{entered=Math.max(0,entered-1);if(!entered)clear();});
  viewport.addEventListener('drop',e=>{
   if(!isFiles(e))return;e.preventDefault();e.stopPropagation();clear();
   const files=imageFiles(e.dataTransfer);if(!files.length)return api.notify('Drop an image file: PNG, JPEG, WebP, GIF, BMP, AVIF or SVG.');
   const size=api.core.canvasSize(api.getState()),rect=mount.getBoundingClientRect(),point={x:(e.clientX-rect.left)/Math.max(1,rect.width)*size.width,y:(e.clientY-rect.top)/Math.max(1,rect.height)*size.height};
   void importFiles(files,{point});
  });
  // Prevent a misplaced file drop from navigating away from unsaved artwork.
  doc.addEventListener('dragover',e=>{if(isFiles(e))e.preventDefault();});
  doc.addEventListener('drop',e=>{if(!isFiles(e))return;e.preventDefault();clear();if(imageFiles(e.dataTransfer).length)api.notify('Drop images onto the canvas workspace.');});
  doc.addEventListener('paste',e=>{
   if(editable(e.target)||e.target?.closest?.('dialog[open]'))return;
   const files=imageFiles(e.clipboardData);if(!files.length)return;
   if(api.canImport&&!api.canImport())return;
   e.preventDefault();void importFiles(files);
  });
  doc.addEventListener('dragend',clear);
 }
 return {importFiles,attach,whenIdle:()=>queue};
}
const api={create,fitImage,imageFiles,editable,typeOf};root.StudioImageImport=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
