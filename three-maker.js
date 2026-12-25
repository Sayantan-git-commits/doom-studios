/* 3D maker: build one three.js object, aim the camera, place the lights, and put it on the poster.
 * The engine is lib3d/maker.js. The object is saved on its layer (model3d), so it can be tilted on the canvas and edited again here.
 */
(()=>{'use strict';
const C=window.StudioCore;if(!C)return;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)],esc=C.esc,copy=v=>JSON.parse(JSON.stringify(v));
const SWATCHES=['#ff914d','#35e083','#3d6bff','#8c5cff','#ff4f7b','#ffc83d','#f4f1ec','#17161c'],NAMES={main:'Main light',fill:'Fill light',back:'Back light'};
let root=null,M=null,L=null,live=null,renderer=null,canvas=null,p=null,editing=null,tab='look',light='main',back='',queued=false,busy=false,opener=null,failed='',waiting=true,held={};
const thumbs=new Set();
const range=(key,label,min,max,step,show='')=>`<label class="m3d-field"><span>${label}</span><output data-out="${key}"></output><input type="range" data-key="${key}" data-show="${show}" min="${min}" max="${max}" step="${step}"></label>`;
const color=(key,label)=>`<label class="m3d-field"><span>${label}</span><input type="color" data-key="${key}"></label>`;
const SHOW={'':v=>Math.round(v*100)+'%',deg:v=>Math.round(v)+'°',x:v=>(+v).toFixed(1)+'×',lens:v=>v<20?'Flat':v<42?'Natural':v<64?'Wide':'Very wide',power:v=>Math.round(v/2*100)+'%'};
const get=key=>key.split('.').reduce((o,k)=>o[k],p),set=(key,v)=>{const ks=key.split('.'),last=ks.pop();ks.reduce((o,k)=>o[k],p)[last]=v;};

function build(){
 root=document.createElement('div');root.className='m3d';root.hidden=true;
 root.innerHTML=`<div class="m3d-card" role="dialog" aria-modal="true" aria-labelledby="m3dTitle">
 <div class="m3d-head"><h2 id="m3dTitle">Make a 3D object</h2><button type="button" data-do="close">Close</button></div>
 <div class="m3d-side m3d-left"><div><h3>Object</h3><div class="m3d-objects">${M.OBJECTS.map(o=>`<button type="button" data-shape="${o.id}" aria-pressed="false"><i></i>${esc(o.label)}</button>`).join('')}</div></div>
  <div class="m3d-fields">
   <label class="m3d-field" data-use="t"><span>Text</span><input type="text" data-key="text" maxlength="40" autocomplete="off"></label>
   <label class="m3d-field" data-use="t"><span>Font</span><select data-key="font">${M.FONTS.map(f=>`<option value="${f.id}">${esc(f.label)}</option>`).join('')}</select></label>
   <div data-use="p"><button type="button" data-do="picture">Choose picture</button><input type="file" data-file="picture" accept="image/png,image/jpeg,image/webp" hidden><p class="m3d-note" style="margin-top:8px">A PNG with a transparent background works best, such as a logo.</p></div>
   <div data-use="m"><button type="button" data-do="model">Choose 3D file</button><input type="file" data-file="model" accept=".glb,.gltf,.obj,.stl,.ply" hidden><p class="m3d-note" style="margin-top:8px">A .glb file keeps its colours and pictures. OBJ, STL and PLY files work too.</p></div>
   <div data-use="d">${range('depth','Thickness',.02,1,.01)}</div><div data-use="r">${range('round','Rounded edges',0,1,.01)}</div>
  </div></div>
 <div class="m3d-stage"><div class="m3d-backs" role="group" aria-label="Preview background"></div><p class="m3d-hint" id="m3dHint"></p></div>
 <div class="m3d-side m3d-right">
  <div class="m3d-tabs" role="tablist" aria-label="Settings">${[['look','Look'],['camera','Camera'],['light','Light']].map(([id,t])=>`<button type="button" role="tab" id="m3dTab-${id}" aria-controls="m3dPane-${id}" data-tab3d="${id}">${t}</button>`).join('')}</div>
  <div class="m3d-fields" role="tabpanel" id="m3dPane-look" aria-labelledby="m3dTab-look">
   <div><h3>Finish</h3><div class="m3d-chips">${[M.ORIGINAL,...M.FINISHES].map(f=>`<button type="button" data-finish="${f.id}">${f.label}</button>`).join('')}</div></div>
   <div data-use="c" class="m3d-fields"><div><h3>Colour</h3><div class="m3d-swatches">${SWATCHES.map(c=>`<button type="button" data-swatch="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')}</div></div>
   ${color('color','Any colour')}<label class="m3d-check"><input type="checkbox" data-opt="color2">Blend into a second colour</label><div data-if="color2">${color('color2','Second colour')}</div>
   <div data-use="s" class="m3d-fields"><label class="m3d-check"><input type="checkbox" data-opt="side">Different colour on the sides</label><div data-if="side">${color('side','Side colour')}</div></div></div>
   ${range('shadow','Shadow on the ground',0,1,.01)}
  </div>
  <div class="m3d-fields" role="tabpanel" id="m3dPane-camera" aria-labelledby="m3dTab-camera">
   <div><h3>View</h3><div class="m3d-chips">${M.VIEWS.map(v=>`<button type="button" data-view="${v.id}">${v.label}</button>`).join('')}</div></div>
   ${range('camera.yaw','Around',-180,180,1,'deg')}${range('camera.pitch','Height',-85,85,1,'deg')}${range('camera.roll','Lean',-180,180,1,'deg')}${range('camera.zoom','Zoom',.4,3,.05,'x')}${range('camera.fov','Lens',8,85,1,'lens')}
   <p class="m3d-note">A flat lens keeps lines parallel. A wide lens makes the near side look bigger, for a dramatic shot.</p><button type="button" data-do="resetCamera">Reset camera</button>
  </div>
  <div class="m3d-fields" role="tabpanel" id="m3dPane-light" aria-labelledby="m3dTab-light">
   <div><h3>Lighting</h3><div class="m3d-chips">${M.LIGHT_SETS.map(s=>`<button type="button" data-set="${s.id}">${s.label}</button>`).join('')}</div></div>
   <div><h3>Where the lights are</h3><div class="m3d-ball">${Object.entries(NAMES).map(([k,n])=>`<button type="button" data-light="${k}" class="${k==='back'?'behind':''}" aria-label="${n}. Drag it, or use the arrow keys">${n[0]}</button>`).join('')}</div>
   <p class="m3d-note">M is the main light, F softens the dark side, and B shines from behind to outline the edges.</p></div>
   <div><h3 id="m3dLightName"></h3><div class="m3d-fields" id="m3dLightFields"></div></div>
   ${range('reflections','Reflections',0,2,.02)}<button type="button" data-do="resetLights">Reset lights</button>
  </div></div>
 <div class="m3d-foot"><p id="m3dStatus" role="status"></p><button type="button" data-do="close">Cancel</button><button type="button" class="primary" data-do="save">Add to poster</button></div></div>`;
 document.body.append(root);
 canvas=document.createElement('canvas');canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-describedby','m3dHint');$('.m3d-stage').prepend(canvas);
 root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('keydown',onKey);
 $$('[data-file]').forEach(i=>i.addEventListener('change',e=>{const f=e.target.files[0];if(f)(i.dataset.file==='model'?useModel:usePicture)(f);e.target.value='';}));
 stageControls();ballControls();new ResizeObserver(()=>draw()).observe($('.m3d-stage'));
}

// ---------------------------------------------------------------- preview
function status(text,bad){const el=$('#m3dStatus');el.textContent=text||'';el.className=bad?'bad':'';}
function ready(){$('[data-do=save]').disabled=busy||!!failed;}
/** Redraw on the next frame. The object is only rebuilt when its shape changed. */
function draw(){
 if(queued||!root||root.hidden||!live)return;queued=true;
 requestAnimationFrame(async()=>{
  queued=false;if(root.hidden||!p)return;
  try{if(await live.apply(p)===false)return;if(failed){failed='';status('');}}
  catch(e){failed=e.message||'This object could not be made.';for(const o of live.turns)o.visible=false;status(failed,!(p.shape==='picture'&&!p.picture)&&!(p.shape==='model'&&!p.model));}
  const st=$('.m3d-stage'),side=Math.floor(Math.min(st.clientWidth,st.clientHeight)),dpr=Math.min(2,window.devicePixelRatio||1);if(side<2)return;
  if(canvas.width!==Math.floor(side*dpr)||canvas.style.width!==side+'px'){renderer.setPixelRatio(dpr);renderer.setSize(side,side,true);}
  renderer.render(live.scene,live.camera);ready();if(waiting){waiting=false;canvas.style.opacity='';if(!failed)status('');pictures();}
 });
}
/** Show the current settings in every control. */
function show(){
 const object=M.OBJECTS.find(o=>o.id===p.shape),uses=object.uses+(p.shape==='picture'?'p':''),press=(sel,on)=>$$(sel).forEach(b=>b.setAttribute('aria-pressed',String(on(b.dataset))));
 $('[data-finish=original]').hidden=p.shape!=='model';$$('[data-use]').forEach(e=>{e.hidden=!uses.includes(e.dataset.use);});
 press('[data-shape]',d=>d.shape===p.shape);press('[data-finish]',d=>d.finish===p.finish);press('[data-swatch]',d=>d.swatch===p.color);
 press('[data-view]',d=>Object.entries(M.VIEWS.find(v=>v.id===d.view).c).every(([k,v])=>Math.round(p.camera[k])===v));
 press('[data-set]',d=>{const s=M.LIGHT_SETS.find(s=>s.id===d.set);return JSON.stringify(M.clean({lights:s.l}).lights)===JSON.stringify(p.lights)&&s.reflections===p.reflections;});
 $$('[data-opt]').forEach(i=>{i.checked=!!p[i.dataset.opt];});$$('[data-if]').forEach(e=>{e.hidden=!p[e.dataset.if];});
 $$('[data-tab3d]').forEach(b=>{const on=b.dataset.tab3d===tab;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;$('#m3dPane-'+b.dataset.tab3d).hidden=!on;});
 const lf=$('#m3dLightFields');if(lf.dataset.for!==light){lf.dataset.for=light;lf.innerHTML=range(`lights.${light}.power`,'Brightness',0,6,.05,'power')+color(`lights.${light}.color`,'Colour');$('#m3dLightName').textContent=NAMES[light];}
 $$('[data-key]').forEach(i=>{const v=get(i.dataset.key);if(!(i===document.activeElement&&i.type==='text'))i.value=i.type==='color'?v||'#ffffff':v;const o=$(`[data-out="${i.dataset.key}"]`);if(o)o.textContent=SHOW[i.dataset.show](v);});
 const ball=$('.m3d-ball');for(const b of $$('[data-light]')){const l=p.lights[b.dataset.light];b.style.left=50+l.x*46+'%';b.style.top=50-l.y*46+'%';b.style.setProperty('--c',l.color);b.setAttribute('aria-pressed',String(b.dataset.light===light));}
 const m=p.lights.main;ball.style.setProperty('--lx',50+m.x*40+'%');ball.style.setProperty('--ly',50-m.y*40+'%');ball.style.setProperty('--lc',m.power<.1?'#8b8680':m.color);
 $('#m3dHint').textContent=tab==='light'?`Drag here to move the ${NAMES[light].toLowerCase()}`:'Drag to turn, scroll to zoom';canvas.setAttribute('aria-label','Preview: '+object.label);
 const poster=window.getState().background?.color,colours=[...new Set([/^#[a-f\d]{6}$/i.test(poster)?poster.toLowerCase():'#101014','#101014','#f3f0eb'])];if(!colours.includes(back))back=colours[0];
 const bar=$('.m3d-backs');if(bar.dataset.for!==colours.join()){bar.dataset.for=colours.join();bar.innerHTML=colours.map((c,i)=>`<button type="button" data-back="${c}" style="--c:${c}" aria-label="${i?(c==='#101014'?'Dark':'Light'):'Poster colour'} preview background"></button>`).join('');}press('[data-back]',d=>d.back===back);
 const n=parseInt(back.slice(1),16),bright=.3*(n>>16)+.59*(n>>8&255)+.11*(n&255)>140;$('.m3d-stage').style.setProperty('--m3d-back',back);$('.m3d-stage').style.setProperty('--m3d-on',bright?'#2a2622':'#d8d5d0');
}
const changed=()=>{for(const k of ['picture','model'])if(p[k])held[k]=p[k];p=M.clean(p);show();draw();};

// ---------------------------------------------------------------- controls
function onInput(e){
 const i=e.target;if(i.dataset.key){set(i.dataset.key,i.type==='range'?+i.value:i.value);changed();}
 else if(i.dataset.opt){p[i.dataset.opt]=i.checked?(i.dataset.opt==='side'?'#2b2a33':p.color==='#8c5cff'?'#3d6bff':'#8c5cff'):'';changed();}
}
function onClick(e){
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.shape){p.shape=d.shape;if(d.shape==='model')p.finish='original';if(held[d.shape])p[d.shape]=held[d.shape];changed();if(d.shape==='picture'&&!p.picture)$('[data-file=picture]').click();if(d.shape==='model'&&!p.model)$('[data-file=model]').click();}
 else if(d.finish){p.finish=d.finish;changed();}
 else if(d.swatch){p.color=d.swatch;changed();}
 else if(d.view){Object.assign(p.camera,M.VIEWS.find(v=>v.id===d.view).c);changed();}
 else if(d.set){const s=M.LIGHT_SETS.find(s=>s.id===d.set);p.lights=copy(s.l);p.reflections=s.reflections;changed();}
 else if(d.light){light=d.light;show();}
 else if(d.tab3d){tab=d.tab3d;show();}
 else if(d.back){back=d.back;show();}
 else if(d.do==='resetCamera'){p.camera=copy(M.DEFAULTS.camera);changed();}
 else if(d.do==='resetLights'){p.lights=copy(M.DEFAULTS.lights);p.reflections=M.DEFAULTS.reflections;changed();}
 else if(d.do==='picture'||d.do==='model')$(`[data-file=${d.do}]`).click();
 else if(d.do==='close')close();
 else if(d.do==='save')save();
}
const ARROWS={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
function onKey(e){
 e.stopPropagation(); // the editor's shortcuts must not act on the poster behind
 if(e.key==='Escape'){e.preventDefault();close();return;}
 if(e.key==='Tab'){const f=$$('button,input,select,canvas').filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length),a=f[0],z=f.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}return;}
 const go=ARROWS[e.key],el=e.target;
 if(el.dataset.tab3d&&go?.[0]){e.preventDefault();const ids=['look','camera','light'];tab=ids[(ids.indexOf(tab)+go[0]+3)%3];show();$('#m3dTab-'+tab).focus();}
 else if(go&&el.dataset.light){e.preventDefault();light=el.dataset.light;moveLight(go[0]*.06,go[1]*.06);}
 else if(el===canvas){const z={'+':1.1,'=':1.1,'-':1/1.1}[e.key];if(z){e.preventDefault();p.camera.zoom*=z;changed();}else if(go){e.preventDefault();if(tab==='light')moveLight(go[0]*.06,go[1]*.06);else orbit(-go[0]*5,go[1]*5);}}
}
function orbit(dx,dy){p.camera.yaw=((p.camera.yaw+dx+540)%360+360)%360-180;p.camera.pitch+=dy;changed();}
function moveLight(dx,dy){const l=p.lights[light];l.x+=dx;l.y+=dy;const r=Math.hypot(l.x,l.y);if(r>1){l.x/=r;l.y/=r;}changed();}
function drag(el,start,move){
 el.addEventListener('pointerdown',e=>{
  if(e.button)return;e.preventDefault();start(e);el.setPointerCapture(e.pointerId);let x=e.clientX,y=e.clientY;
  const on=e=>{move(e,e.clientX-x,e.clientY-y);x=e.clientX;y=e.clientY;},off=()=>{el.removeEventListener('pointermove',on);el.removeEventListener('pointerup',off);el.removeEventListener('pointercancel',off);};
  el.addEventListener('pointermove',on);el.addEventListener('pointerup',off);el.addEventListener('pointercancel',off);
 });
}
function stageControls(){
 drag(canvas,()=>canvas.focus({preventScroll:true}),(e,dx,dy)=>{if(tab==='light'){const r=canvas.clientWidth/2;moveLight(dx/r*1.4,-dy/r*1.4);}else orbit(-dx*.45,dy*.45);});
 canvas.addEventListener('wheel',e=>{e.preventDefault();p.camera.zoom*=Math.exp(-e.deltaY*(e.deltaMode?.04:.0012));changed();},{passive:false});
}
function ballControls(){
 const ball=$('.m3d-ball'),to=e=>{const r=ball.getBoundingClientRect(),l=p.lights[light];let x=((e.clientX-r.x)/r.width-.5)/.46,y=-((e.clientY-r.y)/r.height-.5)/.46;const d=Math.hypot(x,y);if(d>1){x/=d;y/=d;}l.x=x;l.y=y;changed();};
 drag(ball,e=>{const b=e.target.closest('[data-light]');if(b){light=b.dataset.light;show();b.focus();}else to(e);},to);
}
async function usePicture(file){
 try{
  if(file.size>25e6)throw Error('Choose a picture under 25 MB.');
  const im=await createImageBitmap(file).catch(()=>{throw Error('This file is not a picture that can be read.');});
  p.picture=L.smallPicture(im);p.shape='picture';status('');changed();
 }catch(e){status(e.message,true);}
}
async function useModel(file){
 try{
  if(file.size>60e6)throw Error('Choose a 3D file under 60 MB.');status('Reading the 3D file…');
  p.model=await L.modelFromFile(file);p.shape='model';p.finish='original';status('');changed();
 }catch(e){status(e.message,true);}
}

// ---------------------------------------------------------------- open, save, close
async function pictures(){
 for(const o of M.OBJECTS){
  if(thumbs.has(o.id)||root.hidden)continue;thumbs.add(o.id);const i=$(`[data-shape="${o.id}"] i`);
  const icon={picture:'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01',model:'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'}[o.id];if(icon){i.outerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:38px"><path d="'+icon+'"/></svg>';continue;}
  try{i.outerHTML=`<img src="${await L.stillPng(L.specFor('made',{shape:o.id,text:'Aa',shadow:0,camera:{...M.DEFAULTS.camera,zoom:1.12}}),110)}" alt="">`;}catch(e){console.warn('3D maker:',e);}
  await new Promise(r=>setTimeout(r,0));
 }
}
async function open(layer){
 opener=document.activeElement;L=await window.StudioLoad3D();M=L.maker;if(!root)build();
 if(!live){renderer=L.viewer(canvas);live=await M.createObject(renderer);}
 editing=layer&&C.hasModel3d(layer)&&layer.model3d.preset==='made'?layer.id:null;
 if(editing||!p)p=M.clean(editing?layer.model3d.params:{});delete p.crop;
 tab='look';light='main';failed='';busy=false;held={};waiting=true;canvas.style.opacity='0';status('Loading…');
 $('#m3dTitle').textContent=editing?'Edit 3D object':'Make a 3D object';$('[data-do=save]').textContent=editing?'Update object':'Add to poster';
 root.hidden=false;show();draw();canvas.focus({preventScroll:true});
}
function close(){if(!root||root.hidden)return;root.hidden=true;if(editing)p=null;editing=null;if(opener?.isConnected)opener.focus?.();}
async function save(){
 if(busy||failed)return;busy=true;ready();status('Rendering…');
 try{
  const state=window.getState(),size=C.canvasSize(state),old=editing&&state.layers.find(l=>l.id===editing),frame=old?old.w/(old.model3d.params.crop?.w||1):Math.min(size.width,size.height)*.62;
  const {params,w,h,src}=await L.bakeObject(p,frame);
  const model3d={preset:'made',params,of:C.quickHash(src)},name='3D · '+(params.shape==='text'?params.text.trim()||'3D':M.OBJECTS.find(o=>o.id===params.shape).label);
  if(old)window.StudioUpdateLayer(old.id,{src,model3d,w,h,x:Math.round(old.x+(old.w-w)/2),y:Math.round(old.y+(old.h-h)/2),name:/^3D · /.test(old.name||'')?name:old.name});
  else window.StudioAddImageLayer({name,src,model3d,w,h,x:Math.round((size.width-w)/2),y:Math.round((size.height-h)/2)});
  busy=false;close();
 }catch(e){busy=false;ready();status(e.message||'The object could not be added.',true);}
}
window.StudioMaker={open};
})();
