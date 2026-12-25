/* 3D scene editor: put several objects in one world, move / turn / resize each, and add the scene to the poster.
 * The engine is lib3d/scene.js. The scene is saved on its layer (model3d, preset "scene") and can be edited again.
 */
(()=>{'use strict';
const C=window.StudioCore;if(!C)return;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)],esc=C.esc;
const SWATCHES=['#ff914d','#35e083','#3d6bff','#8c5cff','#ff4f7b','#ffc83d','#c2185b','#e53935','#f4f1ec','#17161c'];
const MODES=[['move','Move','G'],['rotate','Rotate','R'],['scale','Size','S']];
let root=null,M=null,L=null,live=null,renderer=null,canvas=null,overlay=null,p=null,sel=null,mode='move',editing=null,opener=null,queued=false,again=false,busy=false,past=[],future=[],raycaster=null,T=null;

const range=(key,label,min,max,step)=>`<label class="m3d-field"><span>${label}</span><output data-out="${key}"></output><input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}"></label>`;
function build(){
 root=document.createElement('div');root.className='m3d m3s';root.hidden=true;
 root.innerHTML=`<div class="m3d-card" role="dialog" aria-modal="true" aria-labelledby="m3sTitle">
 <div class="m3d-head"><h2 id="m3sTitle">3D scene</h2><button type="button" data-do="undo">Undo</button><button type="button" data-do="redo">Redo</button><button type="button" data-do="close">Close</button></div>
 <div class="m3d-side m3d-left"><div><h3>Add</h3><div class="m3d-objects">${M.OBJECTS.map(o=>`<button type="button" data-add="${o.id}">${esc(o.label)}</button>`).join('')}</div>
   <input type="file" data-file="picture" accept="image/png,image/jpeg,image/webp" hidden><input type="file" data-file="model" accept=".glb,.gltf,.obj,.stl,.ply" hidden></div>
  <div><h3>In this scene</h3><ul class="m3s-list"></ul></div></div>
 <div class="m3d-stage"><div class="m3s-modes" role="group" aria-label="What dragging an object does">${MODES.map(([id,t,k])=>`<button type="button" data-mode="${id}">${t} <kbd>${k}</kbd></button>`).join('')}<button type="button" data-do="frame">Frame all <kbd>F</kbd></button></div><p class="m3d-hint"></p></div>
 <div class="m3d-side m3d-right">
  <div class="m3d-fields m3s-item" style="padding-top:14px">
   <h3 data-name></h3>
   <label class="m3d-field" data-use="t"><span>Text</span><input type="text" data-key="text" maxlength="40" autocomplete="off"></label>
   <label class="m3d-field" data-use="t"><span>Font</span><select data-key="font">${M.FONTS.map(f=>`<option value="${f.id}">${esc(f.label)}</option>`).join('')}</select></label>
   <label class="m3d-field"><span>Finish</span><select data-key="finish">${[M.ORIGINAL,...M.FINISHES].map(f=>`<option value="${f.id}">${f.label}</option>`).join('')}</select></label>
   <div data-use="c"><div class="m3d-swatches">${SWATCHES.map(c=>`<button type="button" data-swatch="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')}</div><label class="m3d-field" style="margin-top:8px"><span>Any colour</span><input type="color" data-key="color"></label></div>
   <div data-use="d">${range('depth','Thickness',.02,1,.01)}</div><div data-use="r">${range('round','Rounded edges',0,1,.01)}</div>
   ${range('size','Size',.15,5,.05)}${range('rot.1','Turn',-180,180,1)}${range('rot.0','Tip',-180,180,1)}${range('rot.2','Lean',-180,180,1)}
   ${range('pos.0','Left / right',-8,8,.05)}${range('pos.1','Up / down',-8,8,.05)}${range('pos.2','Back / front',-8,8,.05)}
   <div class="m3d-chips"><button type="button" data-do="duplicate">Duplicate</button><button type="button" data-do="floor">On floor</button><button type="button" data-do="delete">Delete</button></div>
  </div>
  <div class="m3d-fields"><h3>Scene</h3>
   <div class="m3d-chips">${M.LIGHT_SETS.map(s=>`<button type="button" data-set="${s.id}">${s.label}</button>`).join('')}</div>
   ${range('camera.fov','Lens',8,85,1)}${range('shadow','Shadow on the ground',0,1,.01)}
  </div></div>
 <div class="m3d-foot"><p id="m3sStatus" role="status"></p><button type="button" data-do="close">Cancel</button><button type="button" class="primary" data-do="save">Add to poster</button></div></div>`;
 document.body.append(root);
 canvas=document.createElement('canvas');canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','3D scene');
 overlay=document.createElement('div');overlay.className='m3s-frame';$('.m3d-stage').prepend(canvas,overlay);
 root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('change',onChange);root.addEventListener('keydown',onKey);
 $$('[data-file]').forEach(i=>i.addEventListener('change',e=>{const f=e.target.files[0];if(f)useFile(i.dataset.file,f);e.target.value='';}));
 stageControls();new ResizeObserver(()=>draw()).observe($('.m3d-stage'));
}

// ---------------------------------------------------------------- state and history
const item=()=>p.objects.find(o=>o.id===sel);
// Pictures and 3D files are long strings; a shallow copy shares them between history steps.
const snap=()=>({...p,camera:{...p.camera,target:[...p.camera.target]},objects:p.objects.map(o=>({...o,pos:[...o.pos],rot:[...o.rot]}))});
function remember(){past.push(snap());if(past.length>60)past.shift();future=[];}
function step(from,to){if(!from.length)return;to.push(snap());p=from.pop();if(!item())sel=p.objects[0]?.id||null;changed();}
function changed(){p=L.scene.cleanScene(p);show();draw();}
const status=(text,bad)=>{const el=$('#m3sStatus');el.textContent=text||'';el.className=bad?'bad':'';};

// ---------------------------------------------------------------- picture
function draw(){
 if(!root||root.hidden||!live)return;if(queued){again=true;return;}queued=true;
 requestAnimationFrame(async()=>{
  try{
   if(await live.apply(p)===false)return;
   const st=$('.m3d-stage'),w=st.clientWidth,h=st.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);if(w<2||h<2)return;
   if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);canvas.style.width=w+'px';canvas.style.height=h+'px';}
   // The poster gets the square in the middle; the rest of the stage is working room around it.
   const side=Math.min(w,h)*.86,cam=live.camera,z=cam.zoom;cam.aspect=w/h;cam.zoom=z*(side/h);cam.updateProjectionMatrix();
   overlay.style.width=overlay.style.height=side+'px';
   live.scene.add(helpers.grid,helpers.box);helpers.grid.position.copy(live.world.position);helpers.grid.position.y-=.006;
   const it=sel&&live.items.get(sel);helpers.box.visible=!!it;if(it){it.holder.updateMatrixWorld(true);helpers.box.box.setFromObject(it.holder);}
   renderer.render(live.scene,cam);
   cam.aspect=1;cam.zoom=z;cam.updateProjectionMatrix();
  }catch(e){status(e.message||'The scene could not be drawn.',true);}
  finally{queued=false;if(again){again=false;draw();}}
 });
}
const helpers={grid:null,box:null};
function show(){
 const o=item(),def=o&&M.OBJECTS.find(x=>x.id===o.shape);
 $('.m3s-list').innerHTML=p.objects.length?p.objects.map((x,i)=>`<li><button type="button" data-pick="${x.id}" aria-pressed="${x.id===sel}">${esc(label(x))}</button></li>`).join(''):'<li class="m3d-note">Add an object to begin.</li>';
 $('.m3s-item').hidden=!o;
 if(o){$('[data-name]').textContent=label(o);$$('.m3s-item [data-use]').forEach(e=>{e.hidden=!def.uses.includes(e.dataset.use);});$('[data-key=finish] option[value=original]').hidden=o.shape!=='model';
  $$('[data-swatch]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.swatch===o.color)));}
 $$('[data-key]').forEach(i=>{const k=i.dataset.key,scene=k.startsWith('camera.')||k==='shadow';if(!scene&&!o)return;const v=k.split('.').reduce((a,n)=>a[n],scene?p:o);if(!(i===document.activeElement&&i.type==='text'))i.value=v;const out=$(`[data-out="${k}"]`);if(out)out.textContent=k==='size'?(+v).toFixed(2)+'×':k.startsWith('rot.')||k==='camera.fov'?Math.round(v)+'°':k==='shadow'||k==='depth'||k==='round'?Math.round(v*100)+'%':(+v).toFixed(2);});
 $$('[data-set]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.set===p.lightSet)));
 $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('.m3d-hint').textContent={move:'Drag an object to slide it on the floor. Hold Shift to lift it.',rotate:'Drag an object to turn and tip it. Hold Shift to lean it.',scale:'Drag an object up to grow it, down to shrink it.'}[mode]+' Drag empty space to look around, scroll to zoom.';
 $('[data-do=undo]').disabled=!past.length;$('[data-do=redo]').disabled=!future.length;$('[data-do=save]').disabled=busy||!p.objects.length;
}
function label(o){const d=M.OBJECTS.find(x=>x.id===o.shape),same=p.objects.filter(x=>x.shape===o.shape),n=same.length>1?' '+(same.indexOf(o)+1):'';return (o.shape==='text'?`“${o.text||'3D'}”`:d.label)+n;}

// ---------------------------------------------------------------- editing
function add(shape,extra={}){
 if(p.objects.length>=L.scene.LIMIT)return status(`A scene holds up to ${L.scene.LIMIT} objects.`,true);
 remember();const n=p.objects.length,o=L.scene.cleanItem({shape,text:'Aa',color:SWATCHES[n%6],...(shape==='model'?{finish:'original'}:{}),pos:[[0,-2.2,2.2,-4.4,4.4][n%5],0,-Math.floor(n/5)*2.2],...extra});
 p.objects.push(o);sel=o.id;status('');frameAll();
}
async function useFile(kind,file){
 try{
  if(file.size>(kind==='model'?60e6:25e6))throw Error('This file is too large.');status('Reading the file…');
  let data;if(kind==='model')data=await L.modelFromFile(file);else{const im=await createImageBitmap(file).catch(()=>{throw Error('This file is not a picture that can be read.');});data=L.smallPicture(im);}
  const used=p.objects.reduce((a,o)=>a+(o.picture?.length||0)+(o.model?.length||0),0);
  if(used+data.length>L.scene.DATA_LIMIT)throw Error('The pictures and 3D files in this scene would be too large to save.');
  add(kind,{[kind]:data,...(kind==='model'?{finish:'original'}:{})});
 }catch(e){status(e.message,true);}
}
async function frameAll(){changed();await live.apply(p);Object.assign(p.camera,live.bounds());p.camera.zoom=1;changed();}
function set(key,v){const o=key.startsWith('camera.')||key==='shadow'?p:item();if(!o)return;const ks=key.split('.'),last=ks.pop();ks.reduce((a,n)=>a[n],o)[last]=v;}
let typing=false;
function onInput(e){const i=e.target,k=i.dataset.key;if(!k)return;if(!typing){remember();typing=true;}set(k,i.type==='range'?+i.value:i.value);changed();}
function onChange(e){if(e.target.dataset.key)typing=false;}
function onClick(e){
 const b=e.target.closest('button');if(!b)return;const d=b.dataset,o=item();
 if(d.add){if(d.add==='picture'||d.add==='model')$(`[data-file=${d.add}]`).click();else add(d.add);}
 else if(d.pick){sel=d.pick;show();draw();}
 else if(d.mode){mode=d.mode;show();}
 else if(d.swatch&&o){remember();o.color=d.swatch;changed();}
 else if(d.set){remember();p.lightSet=d.set;changed();}
 else if(d.do==='duplicate')duplicate();
 else if(d.do==='delete')remove();
 else if(d.do==='floor'&&o){remember();o.pos[1]=0;changed();}
 else if(d.do==='frame'){remember();frameAll();}
 else if(d.do==='undo')step(past,future);
 else if(d.do==='redo')step(future,past);
 else if(d.do==='close')close();
 else if(d.do==='save')save();
}
function duplicate(){const o=item();if(!o||p.objects.length>=L.scene.LIMIT)return;remember();const c={...o,id:L.scene.newId(),pos:[o.pos[0]+1.2,o.pos[1],o.pos[2]+.8],rot:[...o.rot]};p.objects.push(c);sel=c.id;changed();}
function remove(){const i=p.objects.findIndex(o=>o.id===sel);if(i<0)return;remember();p.objects.splice(i,1);sel=p.objects[Math.min(i,p.objects.length-1)]?.id||null;changed();}
function onKey(e){
 e.stopPropagation(); // the editor's shortcuts must not act on the poster behind
 if(e.key==='Escape'){e.preventDefault();close();return;}
 if(e.key==='Tab'){const f=$$('button,input,select,canvas').filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length),a=f[0],z=f.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}return;}
 if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)&&e.target.type!=='range')return;
 const k=e.key.toLowerCase(),o=item();
 if(e.ctrlKey||e.metaKey){if(k==='z'){e.preventDefault();e.shiftKey?step(future,past):step(past,future);}else if(k==='y'){e.preventDefault();step(future,past);}else if(k==='d'){e.preventDefault();duplicate();}return;}
 const m={g:'move',r:'rotate',s:'scale'}[k];
 if(m){e.preventDefault();mode=m;show();}
 else if(k==='f'){e.preventDefault();remember();frameAll();}
 else if((k==='delete'||k==='backspace')&&o){e.preventDefault();remove();}
 else if(o&&e.target===canvas&&k.startsWith('arrow')){e.preventDefault();remember();const d=k==='arrowleft'||k==='arrowup'?-1:1;
  if(mode==='move'){if(k==='arrowleft'||k==='arrowright')o.pos[0]+=d*.1;else o.pos[2]+=d*.1;}else if(mode==='rotate'){if(k==='arrowleft'||k==='arrowright')o.rot[1]+=d*5;else o.rot[0]+=d*5;}else o.size*=d<0?1.05:1/1.05;changed();}
}

// ---------------------------------------------------------------- mouse
/** Where the pointer is, in the camera's own coordinates, with the same framing as the picture. */
function ray(e){
 const r=canvas.getBoundingClientRect(),side=Math.min(r.width,r.height)*.86,cam=live.camera,z=cam.zoom;
 cam.aspect=r.width/r.height;cam.zoom=z*(side/r.height);cam.updateProjectionMatrix();
 raycaster.setFromCamera(new T.Vector2((e.clientX-r.x)/r.width*2-1,1-(e.clientY-r.y)/r.height*2),cam);
 cam.aspect=1;cam.zoom=z;cam.updateProjectionMatrix();return raycaster;
}
function hit(e){live.world.updateMatrixWorld(true);for(const h of ray(e).intersectObjects([...live.items.values()].map(i=>i.holder),true)){let n=h.object;while(n&&!n.userData.id)n=n.parent;if(n)return {id:n.userData.id,point:h.point};}return null;}
function stageControls(){
 canvas.addEventListener('pointerdown',e=>{
  if(e.button||!live)return;e.preventDefault();canvas.focus({preventScroll:true});
  const found=hit(e);let x=e.clientX,y=e.clientY,moved=false,plane=null,offset=null;
  if(found){sel=found.id;show();draw();const o=item();plane=new T.Plane(new T.Vector3(0,1,0),-found.point.y);offset=[o.pos[0]-found.point.x,o.pos[2]-found.point.z];}
  canvas.setPointerCapture(e.pointerId);
  const on=ev=>{
   const dx=ev.clientX-x,dy=ev.clientY-y;x=ev.clientX;y=ev.clientY;if(!dx&&!dy)return;
   if(!found){p.camera.yaw=((p.camera.yaw-dx*.4+540)%360)-180;p.camera.pitch+=dy*.3;changed();return;}
   const o=item();if(!o)return;if(!moved){remember();moved=true;}
   if(mode==='move'){
    if(ev.shiftKey)o.pos[1]-=dy*p.camera.radius*.006/p.camera.zoom;
    else{const at=new T.Vector3();if(ray(ev).ray.intersectPlane(plane,at)){o.pos[0]=at.x+offset[0];o.pos[2]=at.z+offset[1];}}
   }else if(mode==='rotate'){const wrap=v=>((v+540)%360+360)%360-180;if(ev.shiftKey)o.rot[2]=wrap(o.rot[2]-dx*.5);else{o.rot[1]=wrap(o.rot[1]+dx*.6);o.rot[0]=wrap(o.rot[0]+dy*.6);}}
   else o.size*=Math.exp((dx-dy)*.006);
   changed();
  };
  const off=()=>{canvas.removeEventListener('pointermove',on);canvas.removeEventListener('pointerup',off);canvas.removeEventListener('pointercancel',off);show();};
  canvas.addEventListener('pointermove',on);canvas.addEventListener('pointerup',off);canvas.addEventListener('pointercancel',off);
 });
 canvas.addEventListener('wheel',e=>{e.preventDefault();p.camera.zoom*=Math.exp(-e.deltaY*(e.deltaMode?.04:.0012));changed();},{passive:false});
}

// ---------------------------------------------------------------- open, save, close
async function open(layer){
 opener=document.activeElement;L=await window.StudioLoad3D();M=L.maker;T=await import('three');if(!root)build();
 if(!live){
  renderer=L.viewer(canvas);live=await L.scene.createScene(renderer);raycaster=new T.Raycaster();
  helpers.grid=new T.GridHelper(16,32,0x6a6a72,0x3a3a42);helpers.grid.material.transparent=true;helpers.grid.material.opacity=.55;
  helpers.box=new T.Box3Helper(new T.Box3(),0xff914d);helpers.box.material.depthTest=false;
 }
 const old=layer&&C.hasModel3d(layer)&&layer.model3d.preset==='scene'?layer:null;
 // A new scene starts where the last unsaved one was left.
 if(old||!p||editing){p=L.scene.cleanScene(old?old.model3d.params:{});past=[];future=[];}
 editing=old?old.id:null;delete p.crop;sel=p.objects[0]?.id||null;busy=false;typing=false;
 $('#m3sTitle').textContent=editing?'Edit 3D scene':'3D scene';$('[data-do=save]').textContent=editing?'Update scene':'Add to poster';
 root.hidden=false;status('');show();draw();canvas.focus({preventScroll:true});
}
function close(){if(!root||root.hidden)return;root.hidden=true;if(opener?.isConnected)opener.focus?.();}
async function save(){
 if(busy||!p.objects.length)return;busy=true;show();status('Rendering…');
 try{
  const state=window.getState(),size=C.canvasSize(state),old=editing&&state.layers.find(l=>l.id===editing),frame=old?old.w/(old.model3d.params.crop?.w||1):Math.min(size.width,size.height)*.9;
  const {params,w,h,src}=await L.bakeScene(p,frame);
  const model3d={preset:'scene',params,of:C.quickHash(src)},name=`3D scene · ${params.objects.length} object${params.objects.length>1?'s':''}`;
  if(old)window.StudioUpdateLayer(old.id,{src,model3d,w,h,x:Math.round(old.x+(old.w-w)/2),y:Math.round(old.y+(old.h-h)/2),name:/^3D scene/.test(old.name||'')?name:old.name});
  else window.StudioAddImageLayer({name,src,model3d,w,h,x:Math.round((size.width-w)/2),y:Math.round((size.height-h)/2)});
  busy=false;close();p=null;editing=null;
 }catch(e){busy=false;show();status(e.message||'The scene could not be added.',true);}
}
window.StudioScene={open};
})();
