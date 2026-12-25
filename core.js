(function(root){
'use strict';
const Shapes=root.StudioShapes||(typeof require==='function'?require('./shapes.js'):null);
const Design=root.StudioDesign||(typeof require==='function'?require('./design-tools.js'):null);
const Catalog=root.StudioCatalog||(typeof require==='function'?require('./styles-catalog.js'):null);
const Pro=root.StudioPro||(typeof require==='function'?require('./studio-pro.js'):null);
const PH=()=>({wrappedLines,measureTextWidth,esc,fontFamilyStack,Shapes});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const palettes={aqua:['#e4fff6','#2455e8','#8feec6'],lavender:['#f4eafd','#6a3db0','#d4acee'],peach:['#fff2e2','#df6248','#ffd48d'],sage:['#edf3e2','#2b6553','#adc89a']};
function rng(seed){let a=Number(seed)>>>0;return()=>{a+=0x6D2B79F5;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
function newSeed(){return root.crypto?.getRandomValues?root.crypto.getRandomValues(new Uint32Array(1))[0]:Math.floor(Math.random()*4294967296);}
function baseBackground(){return{seed:10001,color:'#ffffff',ribbon:'#2455e8',accent:'#8feec6',shadowColor:'#142845',width:115,curve:70,count:0,angle:0,gloss:55,style:"flow",visible:false,mode:'solid'};}
function betaBackground(){return{seed:newSeed(),color:'#e4fff6',ribbon:'#2455e8',accent:'#8feec6',shadowColor:'#142845',width:115,curve:70,count:3,angle:0,gloss:55,style:"flow",visible:true};}
function layer(type,attrs={}){return Object.assign({id:'l'+Math.random().toString(36).slice(2,10),type,x:100,y:100,w:400,h:100,rotation:0,opacity:1,color:'#0e2146',name:type},attrs);}
function text(value,x,y,size,color='#0e2146',attrs={}){const lines=value.split('\n');return layer('text',{text:value,x,y,size,color,w:attrs.w||size*.62*Math.max(...lines.map(x=>x.length)),h:size*1.22*lines.length,font:'Segoe UI',weight:600,align:'left',...attrs});}
function text3d(value,x,y,size,color='#ffeb3b',attrs={}){const lines=String(value||'').split('\n');const w=attrs.w||Math.round(size*.7*Math.max(...lines.map(x=>x.length))+50);const h=attrs.h||Math.round(size*1.25*lines.length+35);const st=attrs.text3dStyle||'arcade';return text(value,x,y,size,color,{name:'3D text',font:'Arial Black',weight:900,text3d:true,text3dStyle:st,text3dDepth:14,text3dAngle:45,text3dColor:'#e91e63',text3dShadow:true,...(st==='arcade'?{text3dShadowColor:'#000000'}:{}),text3dStroke:st==='arcade',text3dStrokeColor:'#111827',text3dStrokeWidth:2,w,h,...attrs});}
function beta(assets={}){const l=[];if(assets.logo)l.push(layer('image',{name:'Company logo',src:assets.logo,x:65,y:40,w:270,h:90}));else l.push(text('YOUR BRAND',65,55,34,undefined,{name:'Brand',w:420,h:55,weight:800}));l.push(text('PRODUCT NAME',70,172,26,undefined,{name:'Product name',w:720,h:40,weight:700}));l.push(text('NOW IN\nBETA',65,235,132,'#112350',{name:'Main offer',w:760,h:320,font:'Arial Black',weight:900}));l.push(text('Try the app early.\nSend your feedback and ideas to',74,598,27,undefined,{name:'Testing conditions',w:620,h:82,weight:400}));l.push(text('hello@example.com',74,701,37,'#234ede',{name:'Feedback email',w:570,h:55,weight:700}));l.push(layer('sticker',{name:'Beta seal',x:929,y:142,w:190,h:190,color:'#ffe170',text:'BETA\nTESTER INVITE',textColor:'#112350',size:31,points:16}));l.push(layer('ribbon',{name:'Offer ribbon',x:65,y:835,w:650,h:135,color:'#2455e8',text:'JOIN THE BETA',textColor:'#fff09a',size:53,fold:22,curve:6}));l.push(text('Add the dates and who can join',82,991,28,undefined,{name:'Condition',w:640,h:45}));l.push(text('yourwebsite.com',792,1131,26,undefined,{name:'Website',w:340,h:42,align:'right'}));return{version:1,name:'Beta invitation',background:betaBackground(),layers:l};}
function canvasSize(s={}){const c=s.canvas===undefined?{width:1200,height:1200}:s.canvas;if(!c||!Number.isInteger(c.width)||!Number.isInteger(c.height)||c.width<1||c.height<1||c.width>8192||c.height>8192||c.width*c.height>40000000)throw Error('Use whole pixel dimensions from 1 to 8192, up to 40 megapixels.');return {width:c.width,height:c.height};}
function imagePlacement(width,height,canvas){const scale=Math.min(canvas.width/width,canvas.height/height),w=width*scale,h=height*scale;return {scale,w,h,x:(canvas.width-w)/2,y:(canvas.height-h)/2};}
function blank(){return{version:1,name:'Untitled poster',background:baseBackground(),layers:[]};}
function background(b){const surface=Design?.background(b,esc);if(surface==null&&b.flat)return `<rect width="1200" height="1200" fill="${esc(b.color)}"/>`;const rand=rng(b.seed),paths=[];for(let i=0;i<(b.visible===false?0:b.count);i++){const side=i%2?1:0,spread=rand()*180,cy=200+rand()*780,curve=Number(b.curve)*5;let path=side?`M -170 ${990-spread} C 330 ${cy+curve}, 780 ${cy-curve}, 1370 ${1050-spread}`:`M ${1050-spread} -170 C ${cy-curve} 280, ${cy+curve} 830, ${1030-spread} 1370`;if(b.style==='waves')path=`M -180 ${cy} C 220 ${cy-curve},740 ${cy+curve},1380 ${cy-80}`;
if(b.style==='diagonal')path=`M -180 ${cy+500} L 1380 ${cy-500}`;
if(b.style==='loops')path=`M 1300 ${cy} C 100 ${cy-450},100 ${cy+450},900 ${cy+200} C 1300 ${cy+30},700 ${cy-400},500 -180`;
if(b.style==='corner')path=`M ${700+i*150} -180 Q ${1350+curve/3} ${200+i*120} ${1200-i*160} ${800+i*100} T -180 ${1200-i*90}`;
const sw=Number(b.width)*(1-i*.12);paths.push(`<path d="${path}" fill="none" stroke="${i%2?'url(#accentRibbon)':'url(#blueRibbon)'}" stroke-width="${sw}" filter="url(#ribbonShadow)"/><path d="${path}" fill="none" stroke="white" opacity="${b.gloss/230}" stroke-width="${Math.max(2,sw*.075)}" transform="translate(-${sw*.18},-${sw*.18})"/>`);}
const base=surface??`<rect width="1200" height="1200" fill="${esc(b.color)}"/><rect width="1200" height="1200" fill="url(#canvasGlow)"/>`;return `${base}<g transform="rotate(${b.angle} 600 600)">${paths.join('')}</g>`;}
function defs(b){return`<defs><radialGradient id="canvasGlow" cx="35%" cy="35%" r="80%"><stop stop-color="white" stop-opacity=".82"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient><linearGradient id="blueRibbon" x1="0" y1="0" x2="1" y2=".5"><stop stop-color="${esc(b.ribbon)}"/><stop offset=".45" stop-color="${esc(b.ribbon)}"/><stop offset=".65" stop-color="${esc(b.accent)}"/><stop offset="1" stop-color="${esc(b.ribbon)}"/></linearGradient><linearGradient id="accentRibbon" x2=".5" y2="1"><stop stop-color="${esc(b.accent)}"/><stop offset=".6" stop-color="${esc(b.accent)}"/><stop offset="1" stop-color="white"/></linearGradient><filter id="ribbonShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="6" dy="14" stdDeviation="10" flood-color="${esc(b.shadowColor||'#142845')}" flood-opacity=".12"/></filter><filter id="stickerShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="7" stdDeviation="5" flood-color="${esc(b.shadowColor||'#12325b')}" flood-opacity=".13"/></filter></defs>`;}
let _measureCtx=null;
function getMeasureContext(){
 if(_measureCtx)return _measureCtx;
 if(typeof document!=='undefined'&&document.createElement){
  try{const c=document.createElement('canvas');_measureCtx=c.getContext('2d');}catch(_){}
 }
 return _measureCtx;
}
function fontFamilyStack(font){
 const f=font||'Segoe UI';
 if(['Georgia','Palatino Linotype','Times New Roman','Playfair Display','Cinzel','Gelasio'].includes(f))return `"${f}", Georgia, serif`;
 if(['Segoe Script','Segoe Print','Caveat','Ink Free','Dancing Script'].includes(f))return `"${f}", "Ink Free", "Segoe Script", cursive`;
 return `"${f}", "Segoe UI", Arial, sans-serif`;
}
function fontSpec(t){
 const italic=t.italic?'italic ':'';
 const weight=t.weight||600;
 const size=t.size||30;
 const font=t.font||'Segoe UI';
 return `${italic}${weight} ${size}px ${fontFamilyStack(t.font)}`;
}
function measureTextWidth(text,t){return rawTextWidth(text,t)+(t&&t.letterSpacing?t.letterSpacing*String(text).length:0);}
function rawTextWidth(text,t){
 const ctx=getMeasureContext();
 if(ctx){
  try{
   ctx.font=fontSpec(t);
   return ctx.measureText(text).width;
  }catch(_){}
 }
 const factor=/^(Arial|Archivo) Black$/.test(t.font)?.68:['Georgia','Playfair Display','Cinzel'].includes(t.font)?.54:['Ink Free','Caveat','Dancing Script','Segoe Script','Segoe Print'].includes(t.font)?.47:.48;
 return text.length*(t.size||30)*factor;
}
function isTextOverflowing(t){
 if(!t||t.type!=='text')return false;
 const lines=wrappedLines(t);
 const lh=(t.size||30)*(Pro?Pro.lineHeight(t):1.22);
 const totalHeight=(t.size||30)*.89+Math.max(0,lines.length-1)*lh;
 if(totalHeight>(t.h+4))return true;
 for(const line of lines){
  if(measureTextWidth(line,t)>(t.w+4))return true;
 }
 return false;
}
function autoFitTextSize(t){
 if(!t||t.type!=='text')return t.size||30;
 let size=Math.max(10,t.size||30);
 while(size>10&&isTextOverflowing({...t,size})){
  size-=1;
 }
 return size;
}
function isFontAvailable(fontName){
 if(typeof document==='undefined'||!document.fonts?.check)return true;
 try{return document.fonts.check(`16px "${fontName}"`);}catch(_){return true;}
}
function wrappedLines(t){
 if(t.fitText)return (Pro?Pro.displayText(t):t.text).split('\n');
 const maxWidth=Math.max(15,t.w||100);
 const lines=[];
 for(const rawLine of (Pro?Pro.displayText(t):(t.text||'')).split('\n')){
  if(!rawLine){lines.push('');continue;}
  const words=rawLine.split(' ');
  let current='';
  for(const word of words){
   const candidate=current?current+' '+word:word;
   if(current&&measureTextWidth(candidate,t)>maxWidth){
    lines.push(current);
    current=word;
   }else{
    current=candidate;
   }
  }
  if(current)lines.push(current);
 }
 return lines;
}
function centredText(t,text,cx,cy,width){let size=Number(t.size)||30;const lines=text.split('\n');size=Math.min(size,width/Math.max(1,...lines.map(l=>l.length))/.64);const lh=size*1.16;return`<text fill="${esc(t.textColor||'#112350')}" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${size}" text-anchor="middle">${lines.map((line,i)=>`<tspan x="${cx}" y="${cy+(i-(lines.length-1)/2)*lh}" dominant-baseline="central">${esc(line)}</tspan>`).join('')}</text>`;}
function layerBackdrop(t){
 if(!t.backgroundEnabled||!/^#[a-f0-9]{6}$/i.test(t.backgroundColor||''))return '';
 const pad=t.backgroundPadding??4;
 const height=t.type==='text'&&!t.previewSrc?Math.max(t.h,t.size*(.89+(wrappedLines(t).length-1)*1.22+.25)):t.h;
 return `<rect data-component-background="true" x="${-pad}" y="${-pad}" width="${t.w+pad*2}" height="${height+pad*2}" fill="${esc(t.backgroundColor)}"/>`;
}
function sampleSurroundings(data,width,height,t){
 const samples=[],angle=(t.rotation||0)*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
 const add=(x,y)=>{const dx=x-t.w/2,dy=y-t.h/2;
  const px=Math.round(t.x+t.w/2+dx*cs-dy*sn),py=Math.round(t.y+t.h/2+dx*sn+dy*cs);
  if(px<0||py<0||px>=width||py>=height)return;
  const i=(py*width+px)*4;if(data[i+3]>=128)samples.push([data[i],data[i+1],data[i+2]]);
 };
 for(const gap of [4,8,16]){const margin=(t.backgroundPadding??4)+gap;
  for(let i=0;i<=32;i++){const ratio=i/32;
   add(t.w*ratio,-margin);add(t.w*ratio,t.h+margin);
   add(-margin,t.h*ratio);add(t.w+margin,t.h*ratio);
  }
 }
 if(!samples.length)throw Error('No visible surroundings to sample. Pick a color from the canvas.');
 const rgb=[0,1,2].map(channel=>samples.map(p=>p[channel]).sort((a,b)=>a-b)[Math.floor(samples.length/2)]);
 return '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
}
function replaceFromLibrary(target,replacement){
 if(target.locked)throw Error('Unlock this component before replacing it.');
 const preserve={};for(const k of ['id','x','y','w','h','rotation','rotateX','rotateY','perspective','thickness','carry','opacity','visible','locked','backgroundEnabled','backgroundColor','backgroundPadding','text3d','text3dStyle','text3dDepth','text3dAngle','text3dColor','text3dShadow','text3dShadowColor','text3dStroke','text3dStrokeColor','text3dStrokeWidth','shadowColor'])if(target[k]!==undefined)preserve[k]=target[k];
 const color=target.type==='image'?replacement.color:/^#[a-f0-9]{6}$/i.test(target.color||'')?target.color:replacement.color;
 const updated={...replacement,...preserve,color};
 if(['ribbon','sticker'].includes(updated.type)){updated.text=target.text||'';updated.textColor=target.textColor||replacement.textColor;updated.font=target.font||replacement.font;updated.size=target.size||replacement.size;}
 for(const k of Object.keys(target))delete target[k];Object.assign(target,updated);return target;
}
function cleanLayerStack(project){
 const rank=t=>t.visible===false&&/original reference/i.test(t.name||'')?-1:t.role==='background'||/reconstructed background/i.test(t.name||'')?0:t.type==='ribbon'||t.role==='ribbon'?1:t.type==='text'?3:2;
 project.layers.sort((a,b)=>rank(a)-rank(b));
 for(const t of project.layers){
  if(t.type==='text'){delete t.previewSrc;t.backgroundEnabled=false;t.shadow=false;t.analysisVersion=2;}
  // Detected shape crops may contain the text/shadows above the shape. Draw
  // their recognized vector geometry instead of reproducing those pixels.
  if(t.type==='shape'&&t.previewSrc){delete t.previewSrc;t.shadow=false;}
 }
 project.background.visible=false;project.background.count=0;project.background.flat=true;return project;
}
function repairImportedText(project){
 let changed=false;
 for(const t of project.layers){
  if(t.type==='text'&&t.analysisVersion!==2&&(t.previewSrc||/^Detected text:/i.test(t.name||''))){
   delete t.previewSrc;t.backgroundEnabled=false;t.shadow=false;t.analysisVersion=2;changed=true;
  }
  if(t.type==='shape'&&t.previewSrc&&/^Detected /i.test(t.name||'')){delete t.previewSrc;t.shadow=false;changed=true;}
 }
 return changed;
}
function cleanBackgroundShape(t){
 const c=t.backgroundCorners,id='clean-'+t.id.replace(/[^a-z0-9_-]/gi,'');
 if(!c||t.backgroundMode==='solid')return `<rect width="${t.w}" height="${t.h}" fill="${esc(t.color)}"/>`;
 return `<defs><linearGradient id="${id}-top"><stop stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient><linearGradient id="${id}-bottom"><stop stop-color="${c[2]}"/><stop offset="1" stop-color="${c[3]}"/></linearGradient><linearGradient id="${id}-fade" x2="0" y2="1"><stop stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="white"/></linearGradient><mask id="${id}-mask"><rect width="${t.w}" height="${t.h}" fill="url(#${id}-fade)"/></mask></defs><rect width="${t.w}" height="${t.h}" fill="url(#${id}-top)"/><rect width="${t.w}" height="${t.h}" fill="url(#${id}-bottom)" mask="url(#${id}-mask)"/>`;
}
function render3DText(t,lines,size,x){
 const depth=Math.max(1,Math.min(60,Math.round(t.text3dDepth||14)));
 const angle=((t.text3dAngle??45)*Math.PI)/180;
 const ux=Math.cos(angle),uy=Math.sin(angle);
 const extColor=t.text3dColor||'#0b162c';
 const style=t.text3dStyle||(t.text3d?'arcade':'none');
 const hasStroke=!!t.text3dStroke||style==='arcade';
 const strokeColor=t.text3dStrokeColor||(style==='arcade'?'#111827':'#ffffff');
 const strokeWidth=Math.max(1,Math.min(15,t.text3dStrokeWidth||2));
 const shadowColor=t.text3dShadowColor||t.shadowColor||'#000000';
 const hasShadow=t.text3dShadow!==undefined?!!t.text3dShadow:(style==='arcade'||style==='shadow'||!!t.text3dShadowColor||!!t.shadowColor);
 const fontAttr=`font-family="${esc(fontFamilyStack(t.font).replace(/"/g,"'"))}" font-weight="${t.weight}" font-size="${size}" font-style="${t.italic?'italic':'normal'}" ${t.fitText?`textLength="${t.w}" lengthAdjust="spacingAndGlyphs"`:''} text-anchor="${t.align==='center'?'middle':t.align==='right'?'end':'start'}"`;
 const tspans=lines.map((s,i)=>`<tspan x="${x}" y="${size*.89+i*size*1.22}">${esc(s)}</tspan>`).join('');
 let layers='';
 if(style==='arcade'){
  if(hasShadow){
   const sx=((depth+4)*ux).toFixed(1),sy=((depth+4)*uy).toFixed(1);
   layers+=`<g transform="translate(${sx} ${sy})" opacity="0.38"><text fill="${esc(shadowColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  for(let i=depth;i>=1;i-=1.5){
   const ox=(i*ux).toFixed(1),oy=(i*uy).toFixed(1);
   layers+=`<g transform="translate(${ox} ${oy})"><text fill="${esc(extColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  layers+=`<text fill="${esc(t.color)}" stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill" ${fontAttr}>${tspans}</text>`;
 }else if(style==='layered'){
  if(hasShadow){
   const sx=((depth+4)*ux).toFixed(1),sy=((depth+4)*uy).toFixed(1);
   layers+=`<g transform="translate(${sx} ${sy})" opacity="0.32"><text fill="${esc(shadowColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  for(let step=4;step>=1;step--){
   const d=depth*step/4;
   const ox=(d*ux).toFixed(1),oy=(d*uy).toFixed(1);
   const op=(0.32+0.17*(4-step)).toFixed(2);
   layers+=`<g transform="translate(${ox} ${oy})" opacity="${op}"><text fill="${esc(extColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  layers+=`<text fill="${esc(t.color)}" ${hasStroke?`stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill"`:''} ${fontAttr}>${tspans}</text>`;
 }else if(style==='neon'){
  if(hasShadow){
   const sx=((depth+5)*ux).toFixed(1),sy=((depth+5)*uy).toFixed(1);
   layers+=`<g transform="translate(${sx} ${sy})" opacity="0.4"><text fill="${esc(shadowColor)}" filter="drop-shadow(0 0 6px ${esc(shadowColor)})" ${fontAttr}>${tspans}</text></g>`;
  }
  for(let i=depth;i>=1;i-=2){
   const ox=(i*ux).toFixed(1),oy=(i*uy).toFixed(1);
   const op=(0.3+0.6*(1-i/depth)).toFixed(2);
   layers+=`<g transform="translate(${ox} ${oy})" opacity="${op}"><text fill="${esc(extColor)}" filter="drop-shadow(0 0 3px ${esc(extColor)})" ${fontAttr}>${tspans}</text></g>`;
  }
  layers+=`<text fill="${esc(t.color)}" filter="drop-shadow(0 0 6px ${esc(t.color)})" ${hasStroke?`stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill"`:''} ${fontAttr}>${tspans}</text>`;
 }else if(style==='shadow'){
  const shCol=t.text3dShadowColor||t.shadowColor||extColor;
  for(let i=depth;i>=1;i-=2){
   const ox=(i*ux).toFixed(1),oy=(i*uy).toFixed(1);
   const op=(0.06+0.22*(1-i/depth)).toFixed(2);
   layers+=`<g transform="translate(${ox} ${oy})" opacity="${op}"><text fill="${esc(shCol)}" ${fontAttr}>${tspans}</text></g>`;
  }
  layers+=`<text fill="${esc(t.color)}" ${hasStroke?`stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill"`:''} ${fontAttr}>${tspans}</text>`;
 }else{
  if(hasShadow){
   const sx=((depth+4)*ux).toFixed(1),sy=((depth+4)*uy).toFixed(1);
   layers+=`<g transform="translate(${sx} ${sy})" opacity="0.32"><text fill="${esc(shadowColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  const stepSize=1.25;
  const numSteps=Math.max(1,Math.ceil(depth/stepSize));
  for(let s=numSteps;s>=1;s--){
   const d=s*(depth/numSteps);
   const ox=(d*ux).toFixed(1),oy=(d*uy).toFixed(1);
   layers+=`<g transform="translate(${ox} ${oy})"><text fill="${esc(extColor)}" ${fontAttr}>${tspans}</text></g>`;
  }
  layers+=`<text fill="${esc(t.color)}" ${hasStroke?`stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill"`:''} ${fontAttr}>${tspans}</text>`;
 }
 return `<g class="text-3d-stack">${layers}</g>`;
}
// The original pixels of an imported layer. previewBox says where they lie compared to the layer's own box
// (in parts of its width and height), and turn undoes the slant the pixels already have.
function previewImage(t){const b=t.previewBox||{x:0,y:0,w:1,h:1,turn:0};return `<image href="${esc(t.previewSrc)}" x="${b.x*t.w}" y="${b.y*t.h}" width="${b.w*t.w}" height="${b.h*t.h}" preserveAspectRatio="none"${b.turn?` transform="rotate(${b.turn} ${t.w/2} ${t.h/2})"`:''}/>`;}
function drawLayerFlat(t){if(t.visible===false)return '';const pe=(t.locked&&(t.role==='background'||/reconstructed background/i.test(t.name||'')))?' pointer-events="none"':'';if(t.type==='shape'&&t.previewSrc&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(t.previewSrc))return `<g data-layer="${esc(t.id)}"${pe} opacity="${t.opacity}" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})">${layerBackdrop(t)}${previewImage(t)}</g>`;if(t.type==='shape')return `<g data-layer="${esc(t.id)}"${pe} opacity="${t.opacity}" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})">${layerBackdrop(t)}${Pro?Pro.wrap(t,t.role==='background'?cleanBackgroundShape(t):Pro.shapeSvg(t,Shapes)):(t.role==='background'?cleanBackgroundShape(t):Shapes.draw(t))}</g>`;if(['ribbon','sticker'].includes(t.type)&&Catalog)return `<g data-layer="${esc(t.id)}"${pe} opacity="${t.opacity}" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})">${layerBackdrop(t)}${Pro?Pro.wrap(t,Catalog.decoration(t)):Catalog.decoration(t)}</g>`;let content='';if(t.type==='text'&&t.previewSrc&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(t.previewSrc)){content=previewImage(t);}else if(t.type==='text'){let size=t.size,lines=wrappedLines(t);const x=t.align==='center'?t.w/2:t.align==='right'?t.w:0;if(Pro&&Pro.handlesText(t)&&!(t.text3d||(t.text3dStyle&&t.text3dStyle!=='none'))){content=Pro.textSvg(t,PH());}else if(t.text3d||(t.text3dStyle&&t.text3dStyle!=='none')){content=render3DText(t,lines,size,x);}else{const fontAttr=`font-family="${esc(fontFamilyStack(t.font).replace(/"/g,"'"))}" font-weight="${t.weight}" font-size="${size}" font-style="${t.italic?'italic':'normal'}" ${t.fitText?`textLength="${t.w}" lengthAdjust="spacingAndGlyphs"`:""} text-anchor="${t.align==='center'?'middle':t.align==='right'?'end':'start'}"`;const tspans=lines.map((s,i)=>`<tspan x="${x}" y="${size*.89+i*size*(Pro?Pro.lineHeight(t):1.22)}">${esc(s)}</tspan>`).join('');const shadowLayer=(t.shadow||t.text3dShadow||t.text3dShadowColor||t.shadowColor)?`<g transform="translate(6 6)" opacity="0.35"><text fill="${esc(t.text3dShadowColor||t.shadowColor||'#000000')}" ${fontAttr}>${tspans}</text></g>`:'';content=`${shadowLayer}<text fill="${esc(t.color)}" ${fontAttr}>${tspans}</text>`;}}else if(t.type==='image'){content=Pro&&Pro.handlesImage(t)?Pro.imageSvg(t,PH()):`<image href="${esc(t.src)}" width="${t.w}" height="${t.h}" preserveAspectRatio="xMidYMid meet"/>`;}else if(t.type==='ribbon'){const w=t.w,h=t.h,f=Math.min(t.fold||20,w/4),c=t.curve||0;content=`<path d="M 0 ${f} Q ${w/2} ${-c} ${w} 0 L ${w-f} ${h/2} L ${w} ${h-f} Q ${w/2} ${h+c} 0 ${h} L ${f} ${h/2} Z" fill="${esc(t.color)}" filter="url(#stickerShadow)"/><path d="M 0 ${f} L ${f} ${h/2} L 0 ${h}" fill="#000" opacity=".13"/>${centredText(t,t.text,w/2,h/2,w-f*2-35)}`;}else if(t.type==='sticker'){const points=[];for(let i=0;i<t.points*2;i++){let a=i*Math.PI/t.points-Math.PI/2,r=i%2?.92:1;points.push(`${t.w/2+Math.cos(a)*t.w/2*r},${t.h/2+Math.sin(a)*t.h/2*r}`);}content=`<polygon points="${points.join(' ')}" fill="${esc(t.color)}" filter="url(#stickerShadow)"/>${centredText(t,t.text,t.w/2,t.h/2,t.w*.78)}`;}
return`<g data-layer="${esc(t.id)}"${pe} opacity="${t.opacity}" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})">${layerBackdrop(t)}${Pro?Pro.wrap(t,content):content}</g>`;}
// Where a point of a layer lands on the poster. With `card`, the layer rides on that tilted card.
function projectLayerPoint(t,x,y,card){
 const rad=Math.PI/180,tip=(l,X,Y,Z)=>{const ax=(l.rotateX||0)*rad,ay=(l.rotateY||0)*rad,y1=Y*Math.cos(ax)-Z*Math.sin(ax),z1=Y*Math.sin(ax)+Z*Math.cos(ax);return [X*Math.cos(ay)+z1*Math.sin(ay),y1,-X*Math.sin(ay)+z1*Math.cos(ay)];};
 let [px,py,pz]=tip(t,x-t.w/2,y-t.h/2,0);const base=card||t,az=(base.rotation||0)*rad;
 if(card){const p=placeOn(card,t),d=p.turn*rad;[px,py,pz]=tip(card,px*Math.cos(d)-py*Math.sin(d)+p.x,px*Math.sin(d)+py*Math.cos(d)+p.y,pz+raisedBy(t));}
 const perspective=Math.max(base.perspective||1200,Math.hypot(base.w,base.h)*.6);
 const scale=perspective/(perspective-pz);
 return [base.x+base.w/2+(px*Math.cos(az)-py*Math.sin(az))*scale,base.y+base.h/2+(px*Math.sin(az)+py*Math.cos(az))*scale];
}
// A card tilts together with the things on it: card.carry lists their ids (false = the user switched this off).
const isTilted=t=>Math.abs(t.rotateX||0)>=.001||Math.abs(t.rotateY||0)>=.001;
const isSolid=t=>hasModel3d(t)||t.thickness>0||(t.thickness===0&&Array.isArray(t.carry)&&t.carry.length>0);
function placeOn(card,t){const a=-(card.rotation||0)*Math.PI/180,dx=t.x+t.w/2-card.x-card.w/2,dy=t.y+t.h/2-card.y-card.h/2,r=v=>Math.round(v*100)/100;return {x:r(dx*Math.cos(a)-dy*Math.sin(a)),y:r(dx*Math.sin(a)+dy*Math.cos(a)),turn:r((t.rotation||0)-(card.rotation||0))};}
function raisedBy(t){return hasModel3d(t)?0:t.thickness??Math.max(1.2,Math.min(12,defaultThickness(t)*(t.type==='text'?.16:.3)));}
function carrierOf(layers,t){
 for(const c of layers){if(c===t)return null;if(Array.isArray(c.carry)&&c.carry.includes(t.id)&&c.visible!==false&&isTilted(c)&&isSolid(c)&&!hasModel3d(c))return carrierOf(layers,c)||c;}
 return null;
}
function ridersOf(layers,card){return Array.isArray(card.carry)&&isTilted(card)?layers.filter(t=>t!==card&&t.visible!==false&&carrierOf(layers,t)===card):[];}
// Layers lying on a card: above it, centred on it and mostly inside it.
function contentsOf(state,card){
 const size=canvasSize(state),at=state.layers.indexOf(card);
 if(at<0||hasModel3d(card)||!['image','shape','sticker','ribbon'].includes(card.type)||card.w*card.h>size.width*size.height*.6)return [];
 const on=(x,y)=>Math.abs(x)<=card.w/2&&Math.abs(y)<=card.h/2;
 return state.layers.slice(at+1).filter(t=>{
  if(t.visible===false||t.role==='background')return false;const p=placeOn(card,t),a=p.turn*Math.PI/180;if(!on(p.x,p.y))return false;
  let inside=0;for(let i=0;i<5;i++)for(let j=0;j<5;j++){const x=(i/4-.5)*t.w,y=(j/4-.5)*t.h;if(on(p.x+x*Math.cos(a)-y*Math.sin(a),p.y+x*Math.sin(a)+y*Math.cos(a)))inside++;}
  return inside>=15;
 }).map(t=>t.id);
}
// Real 3D tilt: studio-solid.js turns a solid version of the layer and stores the picture in t.tilt3d.
// Keys tell whether that picture still belongs to the layer (shape) and to its current angle (tilt).
function quickHash(v){v=String(v??'');let h=2166136261;const step=Math.max(1,Math.floor(v.length/1500));for(let i=0;i<v.length;i+=step)h=Math.imul(h^v.charCodeAt(i),16777619);return v.length.toString(36)+(h>>>0).toString(36);}
/** An artistic background whose picture still belongs to its settings (lib3d/atmosphere.js). */
function hasAtmosphere(t){return !!(t.type==='image'&&t.atmosphere&&t.atmosphere.of===quickHash(t.src));}
function hasModel3d(t){return !!(t.type==='image'&&t.model3d&&t.model3d.of===quickHash(t.src));}
const modelKeys=new WeakMap(); // a 3D file can be megabytes long, and a model is replaced rather than changed
function tiltShapeKey(t,riders=[]){
 if(riders.length)return tiltShapeKey(t)+'+'+quickHash(JSON.stringify(riders.map(r=>[tiltShapeKey(r),placeOn(t,r),r.rotateX||0,r.rotateY||0,r.opacity])));
 if(hasModel3d(t)){let known=modelKeys.get(t.model3d);const size=t.w+'x'+t.h;if(known?.size!==size)modelKeys.set(t.model3d,known={size,key:quickHash(JSON.stringify([t.model3d,t.w,t.h]))+quickHash(t.model3d.of+t.model3d.preset)});return known.key;}
 const {id,name,x,y,rotation,rotateX,rotateY,perspective,opacity,visible,locked,role,tilt3d,model3d,thickness,carry,src,previewSrc,repairOriginalSrc,...look}=t;
 return quickHash(JSON.stringify(look))+quickHash(src)+quickHash(previewSrc)+':'+(thickness||0);
}
function tiltKey(t,riders){return [tiltShapeKey(t,riders),t.rotateX||0,t.rotateY||0,t.perspective||1200].join('|');}
function defaultThickness(t){return Math.round(Math.max(2,Math.min(80,t.type==='text'?t.size*.22:Math.min(t.w,t.h)*.14)));}
// What a tilted layer reacts to when clicked.
function hitArea(t,card){
 const pe=(t.locked&&(t.role==='background'||/reconstructed background/i.test(t.name||'')))?'none':'all';
 return `<polygon points="${[[0,0],[t.w,0],[t.w,t.h],[0,t.h]].map(([x,y])=>projectLayerPoint(t,x,y,card).join(',')).join(' ')}" fill="none" pointer-events="${pe}"/>`;
}
function drawSolid(t){
 const b=t.tilt3d;
 return `<g data-layer="${esc(t.id)}" opacity="${t.opacity}"><g pointer-events="none" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})"><image href="${esc(b.src)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="none"/></g>${hitArea(t)}</g>`;
}
function drawLayer(t,layers){
 if(t.visible===false)return '';
 const card=carrierOf(layers,t),base=card||t;
 if(!card&&!isTilted(t))return drawLayerFlat(t);
 if(isSolid(base)){
  // While a newer 3D picture is on its way the previous one stays, and before the first one the layer stays flat.
  const waiting=api.awaitingSolid?.(base);
  if(base.tilt3d&&(waiting||base.tilt3d.shape===tiltShapeKey(base,ridersOf(layers,base))))return card?`<g data-layer="${esc(t.id)}">${hitArea(t,card)}</g>`:drawSolid(t);
  if(waiting)return drawLayerFlat(t);
 }
 const id='tilt-'+t.id.replace(/[^a-z0-9_-]/gi,''),n=10;
 const raw=drawLayerFlat({...t,x:0,y:0,rotation:0,opacity:1}).replace(/ data-layer="[^"]*"/g,'');
 let mesh='';
 const triangle=(points,key)=>{
  const dest=points.map(([x,y])=>projectLayerPoint(t,x,y,card));
  const [p0,p1,p2]=points,[q0,q1,q2]=dest;
  const ux=p1[0]-p0[0],uy=p1[1]-p0[1],vx=p2[0]-p0[0],vy=p2[1]-p0[1],det=ux*vy-vx*uy;
  const U=[q1[0]-q0[0],q1[1]-q0[1]],V=[q2[0]-q0[0],q2[1]-q0[1]];
  const a=(U[0]*vy-V[0]*uy)/det,c=(V[0]*ux-U[0]*vx)/det,b=(U[1]*vy-V[1]*uy)/det,d=(V[1]*ux-U[1]*vx)/det;
  const e=q0[0]-a*p0[0]-c*p0[1],f=q0[1]-b*p0[0]-d*p0[1];
  const clip=id+'-'+key;const center=[points.reduce((sum,p)=>sum+p[0],0)/3,points.reduce((sum,p)=>sum+p[1],0)/3];const clipPoints=points.map(p=>[center[0]+(p[0]-center[0])*1.004,center[1]+(p[1]-center[1])*1.004]);
  return `<g transform="matrix(${[a,b,c,d,e,f].join(' ')})"><clipPath id="${clip}" clipPathUnits="userSpaceOnUse"><polygon points="${clipPoints.map(p=>p.join(',')).join(' ')}"/></clipPath><use href="#${id}" clip-path="url(#${clip})"/></g>`;
 };
 for(let row=0;row<n;row++)for(let col=0;col<n;col++){
  const x=col*t.w/n,y=row*t.h/n,r=(col+1)*t.w/n,b=(row+1)*t.h/n;
  mesh+=triangle([[x,y],[r,y],[r,b]],row+'-'+col+'a')+triangle([[x,y],[r,b],[x,b]],row+'-'+col+'b');
 }
 const pe=(t.locked&&(t.role==='background'||/reconstructed background/i.test(t.name||'')))?' pointer-events="none"':'';
 return `<g data-layer="${esc(t.id)}"${pe} opacity="${t.opacity}"><defs><g id="${id}">${raw}</g></defs>${mesh}</g>`;
}

function svg(state,selected=null){const {width,height}=canvasSize(state);let selection='';const t=state.layers.find(x=>x.id===selected);if(t&&t.visible!==false){selection=`<g data-layer="${esc(t.id)}" pointer-events="none" transform="translate(${t.x} ${t.y}) rotate(${t.rotation} ${t.w/2} ${t.h/2})"><rect x="-5" y="-5" width="${t.w+10}" height="${t.h+10}" fill="none" stroke="#3969ef" stroke-width="2" stroke-dasharray="7 5"/>${[[0,0],[t.w,0],[t.w,t.h],[0,t.h]].map(([x,y])=>{if(x===0&&y===0)return`<rect data-resize="nw" data-corner="nw" pointer-events="all" style="cursor:nwse-resize;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.35))" x="${x-9}" y="${y-9}" width="18" height="18" rx="3" fill="#ffffff" stroke="#3969ef" stroke-width="2.5"/>`;if(x===t.w&&y===t.h)return`<rect data-resize="true" data-corner="se" pointer-events="all" style="cursor:nwse-resize;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.35))" x="${x-9}" y="${y-9}" width="18" height="18" rx="3" fill="#ffffff" stroke="#3969ef" stroke-width="2.5"/>`;return`<rect pointer-events="none" x="${x-4.5}" y="${y-4.5}" width="9" height="9" rx="1.5" fill="#ffffff" stroke="#3969ef" stroke-width="1.5" opacity="0.8"/>`;}).join('')}</g>`;}const card=t&&carrierOf(state.layers,t);if(t&&t.visible!==false&&(t.rotateX||t.rotateY||card)){const points=[[0,0],[t.w,0],[t.w,t.h],[0,t.h]].map(([x,y])=>projectLayerPoint(t,x,y,card));selection=`<polygon pointer-events="none" points="${points.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#3969ef" stroke-width="2" stroke-dasharray="7 5"/>`;}return`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${Pro?Pro.fontFaces(state):''}${defs(state.background)}<g transform="scale(${width/1200} ${height/1200})">${background(state.background)}</g>${state.layers.map(t=>drawLayer(t,state.layers)).join('')}${selection}</svg>`;}
const FONTS=['Anton','Archivo Black','Gelasio','Inconsolata','Segoe UI','Arial Black','Georgia','Consolas','Palatino Linotype','Arial','Trebuchet MS','Times New Roman','Impact','Poppins','Montserrat','Inter','Playfair Display','Cinzel','Segoe Script','Segoe Print','Caveat','Ink Free','Dancing Script'];
const LAYER_LIMIT=300;
const MODES = ['legacy','solid','linear','radial','mesh','grid','dots','stripes','glow','transparent'];
function validate(s){if(!s||s.version!==1||!s.background||!Array.isArray(s.layers)||s.layers.length>LAYER_LIMIT)throw Error('This is not a supported Studio project.');canvasSize(s);const num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;const color=v=>/^#[a-f\d]{6}$/i.test(v);const b=s.background;if(b.mode!==undefined&&!((Design&&Design.modes)||MODES).includes(b.mode))throw Error('Invalid canvas surface.');if(s.components!==undefined){if(!Array.isArray(s.components)||s.components.length>30)throw Error('Invalid saved components.');for(const component of s.components)validate({version:1,background:b,layers:[component]});}for(const k of ['color','ribbon','accent'])if(!color(b[k]))throw Error('Invalid background color.');if(b.shadowColor&&!color(b.shadowColor))throw Error('Invalid background shadow color.');for(const[k,a,z]of[['seed',0,4294967295],['count',0,6],['width',20,250],['curve',0,100],['angle',-180,180],['gloss',0,100]])if(!num(b[k],a,z))throw Error('Invalid background setting: '+k);if(b.style&&!Catalog.backgroundStyles.includes(b.style))throw Error('Invalid background style.');if(b.flat!==undefined&&typeof b.flat!=='boolean')throw Error('Invalid flat background.');if(b.visible!==undefined&&typeof b.visible!=='boolean')throw Error('Invalid visibility.');const ids=new Set();for(const t of s.layers){if(t.repairOriginalSrc!==undefined&&(t.type!=='image'||typeof t.repairOriginalSrc!=='string'||!(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(t.repairOriginalSrc)||/^[a-zA-Z0-9_\-\.\/]+\.(png|jpe?g|webp|svg)$/i.test(t.repairOriginalSrc))))throw Error('Invalid repair original picture.');if(t.italic!==undefined&&typeof t.italic!=='boolean')throw Error('Invalid font style.');for(const key of ['rotateX','rotateY'])if(t[key]!==undefined&&!num(t[key],-85,85))throw Error('Invalid 3D rotation.');if(t.perspective!==undefined&&!num(t.perspective,250,5000))throw Error('Invalid perspective.');if(t.thickness!==undefined&&!num(t.thickness,0,600))throw Error('Invalid 3D thickness.');if(t.carry!==undefined&&t.carry!==false&&(!Array.isArray(t.carry)||t.carry.length>LAYER_LIMIT||!t.carry.every(id=>typeof id==='string')))throw Error('Invalid card contents.');if(t.model3d!==undefined&&(!t.model3d||typeof t.model3d.preset!=='string'||typeof t.model3d.of!=='string'||(t.model3d.params!==undefined&&(!t.model3d.params||typeof t.model3d.params!=='object'))))throw Error('Invalid 3D component.');if(t.atmosphere!==undefined&&(t.type!=='image'||!t.atmosphere||typeof t.atmosphere.of!=='string'||!t.atmosphere.params||typeof t.atmosphere.params!=='object'))throw Error('Invalid artistic background.');if(t.tilt3d!==undefined&&(!t.tilt3d||typeof t.tilt3d.src!=='string'||!/^data:image\/(png|webp);base64,[a-z0-9+/=]+$/i.test(t.tilt3d.src)||typeof t.tilt3d.key!=='string'||typeof t.tilt3d.shape!=='string'||!['x','y','w','h'].every(k=>num(t.tilt3d[k],-40000,80000))))throw Error('Invalid 3D tilt picture.');if(t.fitText!==undefined&&typeof t.fitText!=='boolean')throw Error('Invalid text fit.');if(t.backgroundCorners!==undefined&&(!Array.isArray(t.backgroundCorners)||t.backgroundCorners.length!==4||!t.backgroundCorners.every(color)))throw Error('Invalid background corners.');if(t.backgroundMode!==undefined&&!['solid','mixed'].includes(t.backgroundMode))throw Error('Invalid background mode.');if(t.backgroundEnabled!==undefined&&typeof t.backgroundEnabled!=='boolean')throw Error('Invalid component background.');if(t.backgroundColor!==undefined&&!color(t.backgroundColor))throw Error('Invalid component background color.');if(t.backgroundEnabled&&!color(t.backgroundColor))throw Error('A component background needs a color.');if(t.backgroundPadding!==undefined&&!num(t.backgroundPadding,0,100))throw Error('Invalid component background padding.');if(t.previewSrc!==undefined&&(!['text','shape'].includes(t.type)||typeof t.previewSrc!=='string'||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(t.previewSrc)))throw Error('Invalid text preview.');if(t.previewBox!==undefined&&(!t.previewBox||!['x','y','w','h','turn'].every(k=>num(t.previewBox[k],-400,400))))throw Error('Invalid preview place.');if(t.radius!==undefined&&!num(t.radius,0,4000))throw Error('Invalid corner radius.');if(!['text','image','ribbon','sticker','shape'].includes(t.type)||typeof t.id!=='string'||ids.has(t.id))throw Error('Invalid layer.');ids.add(t.id);for(const flag of ['visible','locked'])if(t[flag]!==undefined&&typeof t[flag]!=='boolean')throw Error('Invalid layer flag.');if(t.style&&(!['ribbon','sticker'].includes(t.type)||!(t.type==='ribbon'?Catalog.ribbonStyles:Catalog.stickerStyles).includes(t.style)))throw Error('Invalid decoration style.');for(const k of ['x','y','w','h','rotation','opacity'])if(!num(t[k],k==='rotation'?-180:k==='x'||k==='y'?-300:0,k==='opacity'?1:k==='rotation'?2400:16384))throw Error('Invalid layer position.');if(t.type==='shape'){if(!(Shapes.names.includes(t.shape)||(Pro&&Pro.isPath(t))||Shapes.validData(t)||(t.shape==='custom-mask'&&Shapes.validMask(t)))||!Shapes.validInsets(t)||!(Shapes.validDash?Shapes.validDash(t.dashArray):true)||!color(t.color)||(t.stroke&&!color(t.stroke))||(t.strokeWidth!==undefined&&!num(t.strokeWidth,0,30)))throw Error('Invalid shape.');}else if(t.type==='image'){if(typeof t.src!=='string'||t.src.startsWith('http:')||t.src.startsWith('https:')||!(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(t.src)||/^[a-zA-Z0-9_\-\.\/]+\.(png|jpe?g|webp|svg)$/i.test(t.src)))throw Error('Images must be embedded PNG, JPEG or WebP files.');}else{if(!color(t.color)||typeof t.text!=='string'||t.text.length>5000||!num(t.size,4,900))throw Error('Invalid text or decoration.');if(t.textColor&&!color(t.textColor))throw Error('Invalid text color.');if(t.type==='text'){if(!(FONTS.includes(t.font)||(Array.isArray(s.customFonts)&&s.customFonts.some(f=>f&&f.family===t.font)))||![100,200,300,400,500,600,700,800,900].includes(t.weight)||!['left','center','right'].includes(t.align))throw Error('Invalid font settings.');if(t.text3d!==undefined&&typeof t.text3d!=='boolean')throw Error('Invalid 3D text setting.');if(t.text3dStyle&&!['arcade','extrude','layered','neon','shadow','none'].includes(t.text3dStyle))throw Error('Invalid 3D text style.');if(t.text3dDepth!==undefined&&!num(t.text3dDepth,1,60))throw Error('Invalid 3D text depth.');if(t.text3dAngle!==undefined&&!num(t.text3dAngle,-180,180))throw Error('Invalid 3D text angle.');if(t.text3dColor&&!color(t.text3dColor))throw Error('Invalid 3D text color.');if(t.text3dStroke!==undefined&&typeof t.text3dStroke!=='boolean')throw Error('Invalid 3D text stroke.');if(t.text3dStrokeColor&&!color(t.text3dStrokeColor))throw Error('Invalid 3D text stroke color.');if(t.text3dStrokeWidth!==undefined&&!num(t.text3dStrokeWidth,1,15))throw Error('Invalid 3D text stroke width.');if(t.text3dShadow!==undefined&&typeof t.text3dShadow!=='boolean')throw Error('Invalid 3D text shadow setting.');if(t.text3dShadowColor&&!color(t.text3dShadowColor))throw Error('Invalid 3D text shadow color.');if(t.shadowColor&&!color(t.shadowColor))throw Error('Invalid shadow color.');}if(t.type==='sticker'&&!num(t.points,6,32))throw Error('Invalid sticker shape.');if(t.type==='ribbon'&&(!num(t.fold,0,80)||!num(t.curve,-50,50)))throw Error('Invalid ribbon shape.');}if(Pro)Pro.validateLayer(t.type==='ribbon'?{...t,curve:undefined}:t,num,color);}if(Pro)Pro.validateState(s,validate);return s;}
function diwali(assets={}){const s=blank();s.name='Diwali - Festival of Lights';Object.assign(s.background,{seed:261107,color:'#fff0d7',ribbon:'#b44724',accent:'#f6bd53',count:0,visible:false});const add=(shape,name,x,y,w,h,color,rotation=0)=>s.layers.push(layer('shape',{shape,name,x,y,w,h,color,rotation}));
if(assets.logo)s.layers.push(layer('image',{name:'Company logo',src:assets.logo,x:65,y:38,w:210,h:78}));
add('mango-toran','Mango leaf toran',350,25,775,145,'#40744f');
for(const [x,y,size] of [[349,55,30],[470,70,28],[593,77,30],[716,70,28],[839,55,30],[960,39,26]])add('marigold','Marigold',x,y,size,size,'#eb9226');
s.layers.push(text('THE FESTIVAL OF LIGHTS',100,192,24,'#a94d25',{name:'Festival label',w:1000,h:40,weight:700,align:'center'}));
s.layers.push(text('HAPPY',100,255,68,'#402249',{name:'Happy',w:1000,h:88,weight:700,align:'center'}));
s.layers.push(text('Diwali',100,326,172,'#ab3929',{name:'Diwali',w:1000,h:205,font:'Georgia',weight:700,align:'center'}));
s.layers.push(text('May your days shine with light,\njoy and prosperity.',175,545,29,'#513d47',{name:'Greeting',w:850,h:90,weight:400,align:'center'}));
add('festival-burst','Firework burst left',130,290,105,105,'#dd9b33');add('festival-burst','Firework burst right',965,315,105,105,'#dc8737');
add('festival-rocket','Left firecracker',115,660,105,273,'#b93e2c',-12);add('festival-rocket','Right firecracker',980,670,100,260,'#743f73',12);
add('festival-burst','Sparkle left',246,690,63,63,'#df9a31');add('festival-burst','Sparkle right',901,730,60,60,'#df9a31');
add('diya-flame','Center diya flame',555,653,90,135,'#f19d23');add('diya','Center diya',405,778,390,195,'#b94b2c');
add('diya-flame','Left diya flame',282,827,47,71,'#ef9b22');add('diya','Left diya',210,888,190,95,'#bd5433');
add('diya-flame','Right diya flame',871,827,47,71,'#ef9b22');add('diya','Right diya',800,888,190,95,'#bd5433');
for(const [x,y] of [[355,1000],[422,1025],[490,1043],[560,1052],[630,1052],[700,1043],[768,1025],[835,1000]])add('marigold','Flower decoration',x,y,25,25,'#e7972b');
add('line','Footer rule',65,1100,1070,2,'#d6b989');s.layers.push(text('yourwebsite.com',65,1124,22,'#402249',{name:'Website',w:350,h:35,weight:700}),text('WITH WARM WISHES',720,1124,20,'#704f53',{name:'Sign-off',w:415,h:35,align:'right',weight:600}));return s;}
function companyTemplate(kind,assets={}){if(kind==='beta')return beta(assets);if(kind==='diwali')return diwali(assets);const s=blank();s.name={announcement:'Company announcement',feature:'Feature spotlight',hiring:'We are hiring',event:'Company event',quote:'Team perspective'}[kind]||'Company post';
if(assets.logo)s.layers.push(layer('image',{name:'Company logo',src:assets.logo,x:65,y:45,w:240,h:90}));
const copy={announcement:['COMPANY NEWS','Something new.\nSomething better.','Write your announcement here.\nAdd the details your audience needs.','LEARN MORE'],feature:['PRODUCT SPOTLIGHT','Built for your\nnext big move.','Explain the feature and its benefit.\nReplace this copy with verified facts.','NEW FEATURE'],hiring:['JOIN OUR TEAM','Your next\nchapter starts here.','Add the role, location and application details.','WE ARE HIRING'],event:['SAVE THE DATE','Let’s build\nsomething together.','Add your event name, date and venue.','YOU ARE INVITED'],quote:['TEAM PERSPECTIVE','“Great ideas\ndeserve action.”','Replace with an approved quote.\nAdd the speaker name and title.','OUR PERSPECTIVE']}[kind]||['COMPANY UPDATE','Your headline','Your message','NEW'];
s.layers.push(text(copy[0],75,205,25,'#2455e8',{w:950,h:50,name:'Category'}),text(copy[1],70,320,90,'#112350',{w:1050,h:280,font:'Arial Black',weight:900,name:'Headline'}),text(copy[2],77,670,32,'#112350',{w:930,h:140,weight:400,name:'Details'}),layer('sticker',{name:'Campaign sticker',style:'rounded',x:810,y:880,w:290,h:120,color:'#ffe170',text:copy[3],textColor:'#112350',size:26,points:16}),text('yourwebsite.com',75,1110,26,'#112350',{w:400,h:45,name:'Website'}));return s;}
function harmonizeTypography(layers){
 const texts=layers.filter(t=>t.type==='text');
 if(!texts.length)return layers;
 const sizes=texts.map(t=>Number(t.size)||24).sort((a,b)=>b-a);
 const maxHeadlineSize=sizes[0]||32;
 const headlineThreshold=Math.max(34,maxHeadlineSize*0.72);
 let headlineFont='Palatino Linotype',bodyFont='Segoe UI';
 const displayCandidates=texts.filter(t=>(t.size||24)>=headlineThreshold&&t.font&&t.font!=='Segoe UI');
 if(displayCandidates.length>0)headlineFont=displayCandidates[0].font;
 const listClusters=[];const visited=new Set();
 for(let i=0;i<texts.length;i++){
  if(visited.has(i))continue;
  const a=texts[i],aSize=Number(a.size)||24;
  if(aSize>=headlineThreshold)continue;
  const cluster=[a];visited.add(i);
  for(let j=i+1;j<texts.length;j++){
   if(visited.has(j))continue;
   const b=texts[j],bSize=Number(b.size)||24;
   if(bSize>=headlineThreshold)continue;
   const sameLeft=Math.abs((a.x||0)-(b.x||0))<=35;
   const verticalNeighbor=Math.abs((a.y||0)-(b.y||0))<=260;
   const similarSize=Math.abs(aSize-bSize)<=10;
   if(sameLeft&&verticalNeighbor&&similarSize){cluster.push(b);visited.add(j);}
  }
  if(cluster.length>=2)listClusters.push(cluster);
 }
 for(const cluster of listClusters){
  const clusterWeights=cluster.map(t=>Number(t.weight)||400);
  const avgWeight=clusterWeights.reduce((sum,w)=>sum+w,0)/clusterWeights.length;
  const targetWeight=avgWeight>=650?700:avgWeight>=550?600:400;
  for(const item of cluster){item.font=bodyFont;item.weight=targetWeight;}
 }
 for(const t of texts){
  const size=Number(t.size)||24,val=(t.text||'').trim();
  const isFootnote=/source|verification|observation|rights reserved/i.test(val)||size<=15;
  const isBrand=/doom|technologies|yourwebsite\.com/i.test(val);
  if(size>=headlineThreshold){
   t.font=headlineFont;t.weight=700;
  }else if(!listClusters.some(cluster=>cluster.includes(t))){
   t.font=bodyFont;t.weight=isFootnote?400:isBrand?700:size>=24?600:400;
  }
 }
 return layers;
}
function removeRibbons(s){s.background.visible=false;s.layers=s.layers.filter(t=>t.type!=='ribbon');return s;}
const api={pro:Pro,rawTextWidth,canvasSize,hasAtmosphere,imagePlacement,measureTextWidth,isTextOverflowing,autoFitTextSize,isFontAvailable,repairImportedText,harmonizeTypography,replaceFromLibrary,projectLayerPoint,cleanLayerStack,sampleSurroundings,layerBackdrop,companyTemplate,removeRibbons,esc,rng,newSeed,palettes,layer,text,text3d,drawLayerFlat,quickHash,hasModel3d,tiltShapeKey,tiltKey,defaultThickness,isTilted,isSolid,placeOn,raisedBy,carrierOf,ridersOf,contentsOf,beta,blank,svg,validate,wrappedLines,layerLimit:LAYER_LIMIT,fonts:FONTS,text3dStyles:['arcade','extrude','layered','neon','shadow']};root.StudioCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
