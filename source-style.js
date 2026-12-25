(function(root){'use strict';
const availability=new Map();
const families=['Arial','Segoe UI','Georgia','Palatino Linotype','Times New Roman','Trebuchet MS','Consolas','Arial Black','Impact'];
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
function inkMask(data,w,h){
 const border=[[],[],[]];for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<2||y<2||x>=w-2||y>=h-2){const i=(y*w+x)*4;for(let c=0;c<3;c++)border[c].push(data[i+c]);}
 const bg=border.map(median),mask=new Float32Array(w*h),ink=[];
 for(let i=0;i<w*h;i++){const d=Math.max(Math.abs(data[i*4]-bg[0]),Math.abs(data[i*4+1]-bg[1]),Math.abs(data[i*4+2]-bg[2]));mask[i]=d>35?1:0;if(d>60&&data[i*4+3]>128)ink.push(i);}
 const rgb=ink.length?[0,1,2].map(c=>median(ink.map(i=>data[i*4+c]))):bg;
 return {mask,color:'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('')};
}
function normalize(mask,w,h){
 let x0=w,y0=h,x1=-1,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
 if(x1<x0)return null;const width=x1-x0+1,height=y1-y0+1,out=new Float32Array(160*48);
 for(let y=0;y<48;y++)for(let x=0;x<160;x++)out[y*160+x]=mask[(y0+Math.min(height-1,Math.floor(y*height/48)))*w+x0+Math.min(width-1,Math.floor(x*width/160))];
 return {pixels:out,aspect:width/height,inkHeight:height};
}
async function matchText(image,part){
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(part.w);canvas.height=Math.ceil(part.h);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,part.x,part.y,part.w,part.h,0,0,canvas.width,canvas.height);
 const detected=inkMask(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height),target=normalize(detected.mask,canvas.width,canvas.height);
 if(!target)return null;
 const template=document.createElement('canvas');template.width=1000;template.height=100;const tc=template.getContext('2d',{willReadFrequently:true}),matches=[];
 for(const family of families){
  // local() tests that a font really exists; unavailable fonts are not allowed
  // to win through silent browser fallback to another family.
  if(typeof FontFace!=='undefined'){if(!availability.has(family))availability.set(family,new FontFace('probe',`local("${family}")`).load().then(()=>true,()=>false));if(!await availability.get(family))continue;}
  for(const weight of [400,700])for(const italic of [false,true]){
   tc.clearRect(0,0,1000,100);tc.fillStyle='white';tc.fillRect(0,0,1000,100);tc.fillStyle='black';tc.font=`${italic?'italic ':''}${weight} 48px "${family}"`;tc.fillText(part.text||part.name,3,64);
   const rgba=tc.getImageData(0,0,1000,100).data,probe=new Float32Array(100000);for(let i=0;i<probe.length;i++)probe[i]=rgba[i*4]<128?1:0;const norm=normalize(probe,1000,100);if(!norm)continue;
   let error=0;for(let i=0;i<norm.pixels.length;i++)error+=Math.abs(norm.pixels[i]-target.pixels[i]);
   const score=error/norm.pixels.length+.15*Math.min(1,Math.abs(Math.log(norm.aspect/target.aspect)));
   matches.push({font:family,weight,italic,score,size:48*target.inkHeight/norm.inkHeight});
  }
 }
 matches.sort((a,b)=>a.score-b.score);if(!matches.length)return null;
 return {...matches[0],color:detected.color,confidence:Math.max(0,Math.round((1-matches[0].score)*100)),alternatives:matches.slice(0,3)};
}
async function analyzeText(image,parts){const matches=new Map();for(const part of parts)if(part.kind==='text'){const match=await matchText(image,part);if(match)matches.set(part,match);}return matches;}
root.StudioSourceStyle={inkMask,normalize,matchText,analyzeText};
if(typeof module!=='undefined')module.exports=root.StudioSourceStyle;
})(typeof window!=='undefined'?window:globalThis);
