/* Real 3D tilt for the poster editor.
 * Tilting a layer turns a solid object instead of skewing a flat picture:
 *  - 3D components (model3d) are re-rendered from their own model at the new angle;
 *  - everything else is extruded from its outline by `thickness` pixels;
 *  - a tilted card takes the layers lying on it along (`carry`), all in one picture.
 * The result is stored on the layer as `tilt3d`, so core.js draws it everywhere (canvas, PNG, SVG, video) without needing WebGL.
 */
(()=>{'use strict';
const C=window.StudioCore;if(!C)return;
const layers=()=>getState()?.layers||[],riders=t=>C.ridersOf(layers(),t),keyOf=t=>C.tiltKey(t,riders(t));
// Layers that need their own 3D picture. One riding on a tilted card is part of the card's picture.
const wants=t=>t.visible!==false&&C.isTilted(t)&&C.isSolid(t)&&!C.carrierOf(layers(),t);
const DRAFT={maxSize:620,supersample:1.5},FINAL={maxSize:2300,supersample:1.6};
let lib=null,running=null,timer=null,turned=new Map(),getState=()=>null,changed=()=>{};
let hold=null; // keeps the newest picture decoded
const arts=new Map(),solids=new Map();
const remember=(map,key,value,max,drop)=>{map.delete(key);map.set(key,value);while(map.size>max){const k=map.keys().next().value;drop?.(map.get(k));map.delete(k);}return value;};
async function load(){if(!lib){if(!window.StudioLoad3D)throw Error('The 3D library is not available.');lib=await window.StudioLoad3D();}return lib;}
const dataUrl=async url=>{const r=await fetch(url);if(!r.ok)throw Error('Could not load '+url);const b=await r.blob();return new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b);});};
async function rasterize(t){
 const m=Math.ceil(Math.max(24,.06*Math.max(t.w,t.h),t.type==='text'?t.size:0)),W=Math.ceil(t.w)+m*2,H=Math.ceil(t.h)+m*2,k=Math.min(4,2000/Math.max(W,H));
 const flat={...t,x:m,y:m,rotation:0,rotateX:0,rotateY:0,opacity:1};
 if(t.type==='image'&&!/^data:/.test(t.src))flat.src=await dataUrl(new URL(t.src,document.baseURI));
 let svg=C.svg({canvas:{width:1200,height:1200},background:{...getState().background,mode:'transparent'},layers:[flat]});
 svg=svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/,`viewBox="0 0 ${W} ${H}" width="${Math.round(W*k)}" height="${Math.round(H*k)}"`);
 const im=await window.StudioFonts.image(svg),c=document.createElement('canvas');c.width=Math.round(W*k);c.height=Math.round(H*k);
 const g=c.getContext('2d',{willReadFrequently:true});
 g.drawImage(im,0,0,c.width,c.height);return{canvas:c,region:{x:-m,y:-m,w:W,h:H}};
}
const webp=canvas=>new Promise(ok=>canvas.toBlob(b=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(b);},'image/webp',.92)); // compresses off the main thread
const specOf=(L,t)=>L.specFor(t.model3d.preset,t.model3d.params||{});
async function solidOf(L,t,thickness){
 const shape=C.tiltShapeKey({...t,thickness}),art=shape.replace(/:[^:]*$/,'')+t.w+'x'+t.h;let solid=solids.get(shape);
 if(!solid){
  let a=arts.get(art);if(a===undefined){const r=await rasterize(t);a=L.traceArtwork(r.canvas,r.region);}remember(arts,art,a,24);
  if(!a)return null;solid=L.buildSolid(a,{w:t.w,h:t.h,thickness:Math.max(.5,thickness)});
 }
 return remember(solids,shape,solid,80,L.disposeSolid);
}
async function bake(t,on,quality){
 const L=await load();
 if(C.hasModel3d(t)){const spec=specOf(L,t);await L.prepare(spec);return L.tiltComponent(spec,t,quality);}
 const solid=await solidOf(L,t,t.thickness);if(!solid)return null;
 const parts=[];for(const r of on){const part={layer:r,place:C.placeOn(t,r),raise:C.raisedBy(r)};if(C.hasModel3d(r)){part.spec=specOf(L,r);await L.prepare(part.spec);}else{part.solid=await solidOf(L,r,part.raise);if(!part.solid)continue;}parts.push(part);}
 return L.tiltSolid(solid,t,parts,quality);
}
const finished=t=>t.tilt3d&&t.tilt3d.key===keyOf(t)&&!t.tilt3d.draft;
const gone=new Set(); // artwork with no solid outline keeps the flat tilt
function next(){return (getState()?.layers||[]).find(t=>wants(t)&&!finished(t)&&!gone.has(keyOf(t))&&!(t.tilt3d?.key===keyOf(t)&&performance.now()-(turned.get(t.id)?.at||0)<220));}
async function work(){
 for(let t;(t=next());){
  const on=riders(t).map(r=>({...r})),key=keyOf(t),was=turned.get(t.id);if(was?.key!==key)turned.set(t.id,{key,at:performance.now()});
  const draft=performance.now()-turned.get(t.id).at<220,copy={...t};
  let out;try{out=await bake(copy,on,draft?DRAFT:FINAL);}catch(e){console.warn('3D tilt:',e);}
  if(!out){gone.add(key);changed(false);continue;} // falls back to the flat tilt
  const tilt3d={src:draft?out.canvas.toDataURL('image/png'):await webp(out.canvas),key,shape:C.tiltShapeKey(copy,on),...Object.fromEntries(Object.entries(out.box).map(([k,v])=>[k,Math.round(v*100)/100]))};if(draft)tilt3d.draft=true;
  const ready=new Image();ready.src=tilt3d.src;try{await ready.decode();}catch(_){} // decoded first, so the canvas never flashes
  const now=getState()?.layers.find(x=>x.id===t.id);
  if(now&&wants(now)&&C.tiltShapeKey(now,riders(now))===tilt3d.shape){now.tilt3d=tilt3d;hold=ready;changed(!draft);}
 }
}
function sync(){
 const state=getState();if(!state)return;
 for(const t of state.layers)if(t.tilt3d&&!wants(t))delete t.tilt3d;
 if(!pending())return;
 clearTimeout(timer);timer=setTimeout(sync,260);
 if(!running&&next())running=work().finally(()=>{running=null;});
}
/** Resolves once every tilted layer is drawn at full quality. Used before exports. */
const pending=()=>!!getState()?.layers.some(t=>wants(t)&&!finished(t)&&!gone.has(keyOf(t)));
async function settle(){const end=performance.now()+20000;while(performance.now()<end&&pending()){sync();await new Promise(r=>setTimeout(r,40));}}
/** Load and trace ahead of time so the first drag is smooth. */
async function warm(t){try{const ids=t.carry===false?[]:C.contentsOf(getState(),t);await bake({...t,thickness:t.thickness??C.defaultThickness(t),rotateX:1,rotateY:1},layers().filter(l=>ids.includes(l.id)),DRAFT);}catch(e){console.warn('3D tilt:',e);}}
C.awaitingSolid=t=>wants(t)&&!gone.has(keyOf(t))&&layers().includes(t);
window.StudioSolid={pending,connect(o){getState=o.getState;changed=o.changed;sync();},sync,settle,warm,wants};
})();
