/* Artistic backgrounds (Chromatic Atmospheres): the gallery in the Brand section and the editor behind it.
 * The engine is lib3d/atmosphere.js. A background is a picture layer that also carries its settings (layer.atmosphere),
 * so it can be reopened here, follows the canvas size, and is drawn again at full quality for every export.
 */
(()=>{'use strict';
const C=window.StudioCore;if(!C)return;
const esc=C.esc,copy=v=>JSON.parse(JSON.stringify(v)),STORE='doom-studio-atmospheres',BASE=location.protocol==='file:'?'http://127.0.0.1:8770':'';
let A=null,view=null,root=null,p=null,past=[],future=[],before='',tab='light',light=0,at=0,playing=false,last=0,target=null,busy=false,queued=false,opener=null;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
async function engine(){if(!A)A=(await window.StudioLoad3D()).atmosphere;return A;}

// ---------------------------------------------------------------- saved presets (kept per account in this browser)
const saved=()=>{try{const l=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(l)?l:[];}catch(_){return [];}};
const keep=list=>{try{localStorage.setItem(STORE,JSON.stringify(list.slice(0,60)));return true;}catch(_){return false;}};
const all=()=>[...A.PRESETS,...saved().map(x=>({...A.clean(x),own:x.id,id:x.id}))];
const thumb=q=>A.draw(q,{width:150,height:188,basis:.42}).toDataURL('image/jpeg',.9);

// ---------------------------------------------------------------- gallery in the Brand section
const section=document.createElement('div');section.className='atmo-library';section.innerHTML='<h3>Artistic backgrounds</h3><div class="atmo-grid" aria-live="polite"></div><button type="button" class="wide" data-new>Make your own</button>';
document.querySelector('#brandPanel h2')?.after(section);
const add=document.createElement('button');add.type='button';add.id='addAtmosphere';add.title='Add a grainy light background';add.innerHTML='<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3zM3 15c5-1 6-8 11-8 3 0 4 2 7 2M8 20c2-5 6-7 13-7"/></svg><span>Background</span>';document.getElementById('addGrid')?.append(add);
add.onclick=()=>open().catch(fail);section.querySelector('[data-new]').onclick=add.onclick;
const fail=e=>{const g=section.querySelector('.atmo-grid');g.textContent=e.message||'The backgrounds could not be loaded.';console.error(e);};
async function gallery(){
 await engine();const grid=section.querySelector('.atmo-grid');grid.replaceChildren(...all().map(q=>{const b=document.createElement('button');b.type='button';b.title='Open '+q.name;b.innerHTML=`<img alt="" src="${thumb(q)}"><span>${esc(q.name)}</span>`;b.onclick=()=>open({preset:q}).catch(fail);return b;}));
}
let shown=false;const lazy=()=>{if(shown||!section.offsetParent)return;shown=true;gallery().catch(e=>{shown=false;fail(e);});};
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>setTimeout(lazy,0)));

// ---------------------------------------------------------------- editor
const FIELDS={
 light:{spreadX:['Width','pct'],spreadY:['Length','pct'],rotation:['Angle','deg'],intensity:['Brightness','pct'],curvature:['Bend','num'],asymmetry:['Lean to one side','num'],falloff:['Edge','num'],diffusion:['Glow','pct'],distortion:['Organic shape','pct']},
 look:{exposure:['Exposure','pct'],contrast:['Contrast','pct'],saturation:['Saturation','pct'],diffusion:['Diffusion','pct'],distortion:['Organic distortion','pct'],direction:['Light direction','deg'],curvature:['Light curvature','num']},
 grain:{shadow:['Grain in dark areas','fine'],mid:['Grain in midtones','fine'],highlight:['Grain in bright areas','fine'],size:['Grain size','px'],roughness:['Roughness','pct'],contrast:['Contrast','pct'],density:['Density','pct'],coarse:['Coarse texture','pct']},
 motion:{duration:['Loop length','sec'],drift:['Lights drift','pct'],breathe:['Breathing','pct'],rotate:['Rotation','pct'],flow:['Organic flow','pct'],diffusion:['Diffusion change','pct'],intensity:['Brightness change','pct'],morph:['Colour change','pct'],grain:['Grain movement','pct']},
};
const SHOW={pct:v=>Math.round(v*100)+'%',deg:v=>Math.round(v)+'°',num:v=>(+v).toFixed(2),fine:v=>(+v).toFixed(4),px:v=>(+v).toFixed(2)+' px',sec:v=>(+v).toFixed(1)+' s'};
const pathOf=(group,key)=>group==='look'?key:group==='light'?`lights.${light}.${key}`:`${group}.${key}`;
const get=(o,path)=>path.split('.').reduce((x,k)=>x?.[k],o),put=(o,path,v)=>{const ks=path.split('.'),end=ks.pop();ks.reduce((x,k)=>x[k],o)[end]=v;};
const field=(group,key)=>{const [label,show]=FIELDS[group][key],[,a,b]=A.limitOf(group==='light'?'lights.0.'+key:pathOf(group,key));return `<label class="m3d-field"><span>${label}</span><output></output><input type="range" data-group="${group}" data-key="${key}" data-show="${show}" min="${a}" max="${b}" step="${show==='deg'?1:show==='fine'?.0005:.01}"></label>`;};
const can=path=>!/^(grain|motion)\./.test(path); // what a keyframe can hold
const now=()=>A.keyed(p,at),size=()=>C.canvasSize(window.getState());

function build(){
 root=document.createElement('div');root.className='m3d atmo';root.hidden=true;
 const pane=(id,html)=>`<div class="m3d-fields" role="tabpanel" id="atmoPane-${id}" aria-labelledby="atmoTab-${id}">${html}</div>`,fields=g=>Object.keys(FIELDS[g]).map(k=>field(g,k)).join('');
 root.innerHTML=`<div class="m3d-card" role="dialog" aria-modal="true" aria-labelledby="atmoTitle">
 <div class="m3d-head"><h2 id="atmoTitle">Artistic background</h2><button type="button" data-do="undo">Undo</button><button type="button" data-do="redo">Redo</button><button type="button" data-do="close">Close</button></div>
 <div class="m3d-side m3d-left"><div><h3>Presets</h3><div class="atmo-grid" data-presets></div></div>
  <div><h3>Colours</h3><div class="atmo-palette"></div><p class="m3d-note">The first colour is the dark ground. The others run from deep to bright.</p></div>
  <label class="m3d-field"><span>Name</span><input type="text" data-name maxlength="80"></label>
  <div class="atmo-row"><button type="button" data-do="save">Save as preset</button><button type="button" data-do="duplicate">Duplicate</button><button type="button" data-do="forget">Remove preset</button></div></div>
 <div class="atmo-middle"><div class="m3d-stage"><div class="atmo-frame"><canvas role="img" aria-label="Background preview"></canvas><div class="atmo-lights"></div></div></div>
  <div class="atmo-time"><button type="button" data-do="play" aria-pressed="false">Play</button><div class="atmo-track"><input type="range" min="0" max="1" step="0.001" value="0" data-playhead aria-label="Position in the loop"><div class="atmo-keys"></div></div><output data-clock></output><button type="button" data-do="key">Add keyframe</button><button type="button" data-do="unkey">Remove keyframe</button></div></div>
 <div class="m3d-side m3d-right"><div class="m3d-tabs atmo-tabs" role="tablist" aria-label="Settings">${[['light','Lights'],['look','Look'],['grain','Grain'],['motion','Motion']].map(([id,t])=>`<button type="button" role="tab" id="atmoTab-${id}" aria-controls="atmoPane-${id}" data-tabs="${id}">${t}</button>`).join('')}</div>
  ${pane('light',`<div><h3>Light sources</h3><div class="atmo-row" data-lights></div><p class="m3d-note">Drag a light on the preview. It can sit outside the picture.</p></div><div><h3>Colours of this light</h3><div class="atmo-ramp"></div></div>${fields('light')}`)}
  ${pane('look',`<div class="atmo-row"><button type="button" data-do="random">New arrangement</button></div><label class="m3d-field"><span>Arrangement number</span><input type="number" data-seed min="0" max="999999" step="1"></label>${fields('look')}<label class="m3d-field"><span>Colour mixing</span><select data-blend><option value="oklab">Direct (OKLab)</option><option value="oklch">Through the colour wheel (OKLCH)</option></select></label>`)}
  ${pane('grain',`${fields('grain')}<label class="m3d-field"><span>Grain pattern number</span><input type="number" data-grain-seed min="0" max="999999" step="1"></label><p class="m3d-note">Sizes are for a picture 1080 px wide. Larger exports scale the grain, so it looks the same.</p>`)}
  ${pane('motion',`${fields('motion')}<p class="m3d-note">The loop always ends exactly where it starts. Changing a light or the look while keyframes exist adds one at the playhead.</p>`)}</div>
 <div class="m3d-foot"><p role="status" data-status></p><label class="atmo-export"><span>Download</span><select data-size aria-label="Size"></select><select data-format aria-label="File type"><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option><option value="mp4">MP4 loop</option><option value="webm">WebM loop</option></select></label><button type="button" data-do="export">Download</button><button type="button" data-do="video">Use in video</button><button type="button" class="primary" data-do="apply">Use on poster</button></div></div>`;
 document.body.append(root);view=new A.AtmosphereRenderer($('canvas'));
 root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('keydown',onKey);
 root.addEventListener('pointerdown',e=>{if(e.target.matches('input,select'))mark();});root.addEventListener('focusin',e=>{if(e.target.matches('input,select'))mark();});root.addEventListener('change',e=>{if(!e.target.matches('[data-size],[data-format],[data-playhead]')){settle();show();}});
 new ResizeObserver(()=>draw()).observe($('.m3d-stage'));
}
const status=(text,bad)=>{const el=$('[data-status]');el.textContent=text||'';el.className=bad?'bad':'';};

// Undo keeps whole settings. One drag or one typed value is one step.
const mark=()=>{before=JSON.stringify(p);};
function settle(){const s=JSON.stringify(p);if(before&&before!==s){past.push(before);if(past.length>100)past.shift();future=[];}before=s;buttons();}
const tidy=q=>{const own=q.own,out=A.clean(q);if(own)out.own=own;return out;}; // `own` links a background to its saved preset
function change(fn){mark();fn();p=tidy(p);settle();show();draw();}
function travel(from,to){if(!from.length)return;to.push(JSON.stringify(p));p=tidy(JSON.parse(from.pop()));light=Math.min(light,p.lights.length-1);before=JSON.stringify(p);show();draw();}
function buttons(){$('[data-do=undo]').disabled=!past.length;$('[data-do=redo]').disabled=!future.length;}

/** Change one setting. With keyframes on the timeline, it is written at the playhead instead. */
function set(path,v){
 if(!p.keyframes.length||!can(path)){put(p,path,v);return;}
 const here=p.keyframes.find(k=>Math.abs(k.at-at)<.008)||(p.keyframes.push({at:Math.round(at*1000)/1000,set:{}}),p.keyframes.at(-1));
 if(here.at>.008&&!p.keyframes.some(k=>k!==here&&path in k.set)){let first=p.keyframes.find(k=>k.at<.008);if(!first)p.keyframes.push(first={at:0,set:{}});first.set[path]=get(p,path);}
 here.set[path]=v;p.keyframes.sort((a,b)=>a.at-b.at);
}
function draw(){
 if(queued||!root||root.hidden)return;queued=true;
 requestAnimationFrame(t=>{queued=false;if(root.hidden||!p)return;if(playing){at=(at+Math.min(.1,(t-last)/1000)/p.motion.duration)%1;last=t;$('[data-playhead]').value=at;clock();}
  const s=size(),st=$('.m3d-stage'),k=Math.min((st.clientWidth-96)/s.width,(st.clientHeight-72)/s.height);if(k<=0)return;const w=Math.round(s.width*k),h=Math.round(s.height*k),dpr=Math.min(2,window.devicePixelRatio||1),f=$('.atmo-frame');f.style.width=w+'px';f.style.height=h+'px';
  try{view.render(A.clean(p),{width:Math.round(w*dpr),height:Math.round(h*dpr),phase:at,basis:Math.max(.5,Math.min(w,h)*dpr/1080)});}catch(e){status(e.message,true);}if(playing)draw();});
}
function clock(){$('[data-clock]').textContent=`${(at*p.motion.duration).toFixed(1)} of ${p.motion.duration.toFixed(1)} s`;$('[data-do=unkey]').disabled=!p.keyframes.some(k=>Math.abs(k.at-at)<.012);}
/** Show the current settings in every control. */
function show(){
 const q=now(),s=size();
 $$('[data-group]').forEach(i=>{const v=get(i.dataset.group==='grain'||i.dataset.group==='motion'?p:q,pathOf(i.dataset.group,i.dataset.key));i.value=v;i.previousElementSibling.textContent=SHOW[i.dataset.show](v);});
 $$('[data-tabs]').forEach(b=>{const on=b.dataset.tabs===tab;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;$('#atmoPane-'+b.dataset.tabs).hidden=!on;});
 for(const [sel,v] of [['[data-seed]',p.seed],['[data-grain-seed]',p.grain.seed],['[data-name]',p.name],['[data-blend]',p.blend]])if($(sel)!==document.activeElement)$(sel).value=v;
 const sync=(el,html)=>{if(el.dataset.html!==html&&!el.contains(document.activeElement?.matches?.('input[type=color]')?document.activeElement:null)){el.dataset.html=html;el.innerHTML=html;}};
 sync($('.atmo-palette'),q.palette.map((c,i)=>`<input type="color" data-color="${i}" value="${c.toLowerCase()}" aria-label="${i?'Colour '+i:'Dark ground'}">`).join('')+(p.palette.length<8?'<button type="button" data-do="colour" aria-label="Add a colour">+</button>':'')+(p.palette.length>2?'<button type="button" data-do="uncolour" aria-label="Remove the last colour">−</button>':''));
 sync($('[data-lights]'),p.lights.map((_,i)=>`<button type="button" data-light="${i}" aria-pressed="${i===light}">${i+1}</button>`).join('')+(p.lights.length<A.MAX_LIGHTS?'<button type="button" data-do="light">Add light</button>':'')+(p.lights.length>1?'<button type="button" data-do="unlight">Remove</button>':''));
 sync($('.atmo-ramp'),p.lights[light].ramp.map((r,i)=>{const own=r.color[0]==='#',c=own?r.color:q.palette[+r.color[1]];return `<div><select data-stop="${i}" aria-label="Colour of stop ${i+1}">${p.palette.slice(1).map((_,n)=>`<option value="p${n+1}"${r.color==='p'+(n+1)?' selected':''}>Colour ${n+1}</option>`).join('')}<option value="own"${own?' selected':''}>Own colour</option></select><input type="color" data-own="${i}" value="${c.toLowerCase()}"${own?'':' disabled'} aria-label="Own colour of stop ${i+1}"><input type="range" min="0.02" max="1" step="0.01" value="${r.at}" data-at="${i}" aria-label="Where stop ${i+1} sits, from edge to centre"><button type="button" data-unstop="${i}" aria-label="Remove stop ${i+1}"${p.lights[light].ramp.length<2?' disabled':''}>−</button></div>`;}).join('')+(p.lights[light].ramp.length<A.MAX_STOPS?'<button type="button" data-do="stop">Add colour stop</button>':''));
 handles(q);
 $('.atmo-keys').innerHTML=p.keyframes.map(k=>`<button type="button" data-key-at="${k.at}" style="left:${k.at*100}%" aria-label="Keyframe at ${(k.at*p.motion.duration).toFixed(1)} seconds"></button>`).join('');
 $$('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===(p.own||p.preset))));$('[data-do=forget]').hidden=!saved().some(x=>x.id===p.own);
 const sizes=[['Poster size',s.width,s.height],...A.SIZES.map(x=>[x.label,x.width,x.height])].map(([l,w,h])=>`<option value="${w}x${h}">${l}, ${w} × ${h}</option>`).join(''),list=$('[data-size]');if(list.dataset.html!==sizes){list.dataset.html=sizes;list.innerHTML=sizes;}
 clock();buttons();
}
function handles(q){const box=$('.atmo-lights');if(box.children.length!==p.lights.length)box.innerHTML=p.lights.map((_,i)=>`<button type="button" data-handle="${i}" aria-label="Light ${i+1}. Drag it, or use the arrow keys">${i+1}</button>`).join('');
 [...box.children].forEach((b,i)=>{const l=q.lights[i],x=Math.min(1.05,Math.max(-.05,l.x)),y=Math.min(1.04,Math.max(-.04,l.y));b.style.left=x*100+'%';b.style.top=y*100+'%';b.setAttribute('aria-pressed',String(i===light));});}
function presets(){const box=$('[data-presets]');box.replaceChildren(...all().map(q=>{const b=document.createElement('button');b.type='button';b.dataset.preset=q.own||q.preset;b.innerHTML=`<img alt="" src="${thumb(q)}"><span>${esc(q.name)}</span>`;b.onclick=()=>change(()=>{p={...copy(q)};light=0;});return b;}));}

function onInput(e){
 const i=e.target,d=i.dataset;
 if(d.playhead!==undefined){at=Math.min(.9999,+i.value);playing=false;playLabel();show();draw();return;}
 if(d.group)set(pathOf(d.group,d.key),+i.value);else if(d.color!==undefined)set('palette.'+d.color,i.value);else if(d.own!==undefined)p.lights[light].ramp[+d.own].color=i.value;else if(d.at!==undefined)p.lights[light].ramp[+d.at].at=+i.value;
 else if(d.stop!==undefined){const r=p.lights[light].ramp[+d.stop];r.color=i.value==='own'?(r.color[0]==='#'?r.color:now().palette[+r.color[1]]):i.value;}
 else if(d.seed!==undefined&&i.value!=='')p.seed=+i.value;else if(d.grainSeed!==undefined&&i.value!=='')p.grain.seed=+i.value;else if(d.name!==undefined)p.name=i.value;else if(d.blend!==undefined)p.blend=i.value;else return;
 if(d.name===undefined)p=tidy(p);if(d.group)i.previousElementSibling.textContent=SHOW[d.show](+i.value);draw();
}
const id=()=>'a'+Math.random().toString(36).slice(2,10);
function onClick(e){
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.tabs){tab=d.tabs;show();}else if(d.light!==undefined){light=+d.light;show();}else if(d.keyAt){at=+d.keyAt;$('[data-playhead]').value=at;playing=false;playLabel();show();draw();}
 else if(d.unstop!==undefined)change(()=>p.lights[light].ramp.splice(+d.unstop,1));
 else ({close,undo:()=>travel(past,future),redo:()=>travel(future,past),
  random:()=>change(()=>{p=A.randomize(p,Math.floor(Math.random()*1e6));light=0;}),
  colour:()=>change(()=>p.palette.push(A.mixHex(p.palette.at(-1),'#ffffff',.5))),uncolour:()=>change(()=>p.palette.pop()),
  light:()=>change(()=>{p.lights.push({x:.5,y:.1,spreadX:.25,spreadY:.6,rotation:20,intensity:.6});light=p.lights.length-1;}),unlight:()=>change(()=>{p.lights.splice(light,1);p.keyframes=p.keyframes.map(k=>({at:k.at,set:Object.fromEntries(Object.entries(k.set).filter(([x])=>!x.startsWith('lights.')))}));light=0;}),
  stop:()=>change(()=>{const r=p.lights[light].ramp;r.push({color:'p'+(p.palette.length-1),at:Math.min(1,r.at(-1).at+.1)});}),
  play:()=>{playing=!playing;last=performance.now();playLabel();show();draw();},
  key:()=>change(()=>{const q=now(),set=Object.fromEntries([...Object.keys(A.LIMITS),...p.palette.map((_,i)=>'palette.'+i),...p.lights.flatMap((_,i)=>['x','y','spreadX','spreadY','rotation','intensity','curvature'].map(k=>`lights.${i}.${k}`))].map(k=>[k,get(q,k)]));p.keyframes=p.keyframes.filter(k=>Math.abs(k.at-at)>=.008);p.keyframes.push({at:Math.round(at*1000)/1000,set});}),
  unkey:()=>change(()=>{p.keyframes=p.keyframes.filter(k=>Math.abs(k.at-at)>=.012);}),
  save:()=>store(p.own||id()),duplicate:()=>{p.name=(p.name+' copy').slice(0,80);store(id());},
  forget:()=>{keep(saved().filter(x=>x.id!==p.own));delete p.own;presets();show();gallery();status('Preset removed. This background stays open.');},
  apply,export:download,video:toVideo})[d.do]?.();
}
function store(key){const q={...A.clean(p),id:key},list=saved(),i=list.findIndex(x=>x.id===key);if(i<0)list.unshift(q);else list[i]=q;if(!keep(list))return status('This browser has no space left for presets.',true);p.own=key;presets();show();gallery();status(`“${q.name}” is saved in your presets.`);}
const playLabel=()=>{const b=$('[data-do=play]');b.textContent=playing?'Pause':'Play';b.setAttribute('aria-pressed',String(playing));};
const ARROWS={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
function onKey(e){
 e.stopPropagation();const el=e.target,go=ARROWS[e.key],typing=el.matches('input[type=text],input[type=number]');
 if(e.key==='Escape'){e.preventDefault();close();return;}
 if((e.ctrlKey||e.metaKey)&&!typing&&/^[zy]$/i.test(e.key)){e.preventDefault();settle();if(e.key.toLowerCase()==='y'||e.shiftKey)travel(future,past);else travel(past,future);return;}
 if(e.key==='Tab'){const f=$$('button,input,select').filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length),a=f[0],z=f.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}return;}
 if(go&&el.dataset.handle!==undefined){e.preventDefault();light=+el.dataset.handle;const l=now().lights[light];change(()=>{set(`lights.${light}.x`,l.x+go[0]*.02);set(`lights.${light}.y`,l.y+go[1]*.02);});}
 else if(go?.[0]&&el.dataset.tabs){e.preventDefault();const ids=['light','look','grain','motion'];tab=ids[(ids.indexOf(tab)+go[0]+4)%4];show();$('#atmoTab-'+tab).focus();}
}
function dragging(){$('.atmo-lights').addEventListener('pointerdown',e=>{const b=e.target.closest('[data-handle]');if(!b||e.button)return;e.preventDefault();b.focus();light=+b.dataset.handle;mark();b.setPointerCapture(e.pointerId);const r=$('.atmo-frame').getBoundingClientRect();
  const on=e=>{set(`lights.${light}.x`,Math.max(-.4,Math.min(1.4,(e.clientX-r.x)/r.width)));set(`lights.${light}.y`,Math.max(-.4,Math.min(1.4,(e.clientY-r.y)/r.height)));handles(now());draw();},off=()=>{b.removeEventListener('pointermove',on);b.removeEventListener('pointerup',off);b.removeEventListener('pointercancel',off);settle();show();};
  b.addEventListener('pointermove',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);show();});}

// ---------------------------------------------------------------- open, use, download
async function open({layer,preset}={}){
 opener=document.activeElement;await engine();if(!root){build();dragging();}
 target=layer&&C.hasAtmosphere(layer)?layer.id:null;const current=!preset&&!target&&window.getState().layers.find(t=>C.hasAtmosphere(t)&&t.role==='background');if(current)target=current.id;
 const from=target?window.getState().layers.find(t=>t.id===target).atmosphere:null;p=from?A.clean(from.params):preset?copy(preset):A.preset('chromatic-lime');at=from?.phase||0;light=0;tab='light';past=[];future=[];playing=false;before=JSON.stringify(p);
 root.hidden=false;$('[data-playhead]').value=at;$('[data-do=apply]').textContent=target?'Update poster':'Use on poster';status('');playLabel();presets();show();draw();$('[data-presets] button')?.focus({preventScroll:true});
}
function close(){if(!root||root.hidden)return;playing=false;root.hidden=true;if(opener?.isConnected)opener.focus?.();}
const layerFor=(params,w,h,phase)=>{const src=A.still(params,w,h,phase);return {src,atmosphere:{params:A.clean(params),phase,w,h,of:C.quickHash(src)}};};
function apply(){
 const s=size(),t=target&&window.getState().layers.find(l=>l.id===target);
 if(t)window.StudioUpdateLayer(t.id,{...layerFor(p,t.w,t.h,at),name:'Background · '+A.clean(p).name});else window.StudioSetBackdrop({...layerFor(p,s.width,s.height,at),name:'Background · '+A.clean(p).name,x:0,y:0,w:s.width,h:s.height,rotation:0,opacity:1});
 close();
}
const save=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);};
const stem=()=>(A.clean(p).name.replace(/[^\w-]+/g,'-').replace(/^-|-$/g,'')||'background').toLowerCase();
async function api(path,options={}){const r=await fetch(BASE+'/api/video'+path,{...options,headers:{...(window.StudioAccount?.headers()||{}),...(options.headers||{})}});const d=await r.json().catch(()=>null);if(!r.ok)throw Error(d?.error||'The Studio server did not answer.');return d;}
/** Draw the loop frame by frame and let the Studio's video engine encode it. Returns the finished export. */
async function loop(width,height,format){
 const q=A.clean(p),fps=30,frames=Math.max(2,Math.round(q.motion.duration*fps)),{id}=await api('/seq',{method:'POST'});
 for(let n=0;n<frames;n++){const b=await A.blob(q,{type:'image/jpeg',quality:.97,width,height,phase:n/frames});await api(`/seq/frame?id=${id}&n=${n}`,{method:'POST',headers:{'Content-Type':'image/jpeg'},body:b});if(n%5===0)status(`Drawing frame ${n+1} of ${frames}`);}
 let job=await api('/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({loop:{seq:id,frames,fps,width,height,format},name:stem()})});
 while(job.status==='running'){status(`Making the video, ${Math.round(job.progress*100)}%`);await new Promise(r=>setTimeout(r,500));job=await api('/export/status?id='+encodeURIComponent(job.id));}
 if(job.status!=='done')throw Error(job.error||'The video could not be made.');return job;
}
async function working(fn){if(busy)return;busy=true;$$('.m3d-foot button').forEach(b=>b.disabled=true);playing=false;playLabel();try{await fn();}catch(e){status(e.message||'That did not work.',true);}finally{busy=false;$$('.m3d-foot button').forEach(b=>b.disabled=false);}}
const download=()=>working(async()=>{
 const [w,h]=$('[data-size]').value.split('x').map(Number),format=$('[data-format]').value,name=`${stem()}-${w}x${h}`;
 if(format==='mp4'||format==='webm'){const job=await loop(w,h,format),a=document.createElement('a');a.href=`${BASE}/api/video/download/${encodeURIComponent(job.file)}?dl=1`;if(BASE){const r=await fetch(a.href);if(!r.ok)throw Error('The loop could not be downloaded.');a.href=URL.createObjectURL(await r.blob());setTimeout(()=>URL.revokeObjectURL(a.href),60000);}a.download=job.file;a.click();status('The loop is ready. It is also in the Exports list of the video editor.');return;}
 save(await A.blob(p,{type:'image/'+format,quality:.96,width:w,height:h,phase:at}),name+'.'+(format==='jpeg'?'jpg':format));status('Downloaded.');
});
/** The video editor picks the settings up and keeps them editable on its timeline. */
const toVideo=()=>working(async()=>{localStorage.setItem('doom-atmosphere-to-video',JSON.stringify({params:A.clean(p),sent:Date.now()}));window.open(BASE+'/video.html?background=1','doom-video');status('Opened in the video editor.');});

// ---------------------------------------------------------------- the poster
/** A copy of the project whose backgrounds are drawn again, lossless and at the export's own size. */
async function sharpen(project,scale=1){
 const list=project.layers.filter(t=>C.hasAtmosphere(t)&&t.visible!==false);if(!list.length)return project;await engine();
 const fresh=new Map(list.map(t=>[t.id,A.draw(t.atmosphere.params,{width:t.w*scale,height:t.h*scale,phase:t.atmosphere.phase||0}).toDataURL('image/png')]));return {...project,layers:project.layers.map(t=>fresh.has(t.id)?{...t,src:fresh.get(t.id)}:t)};
}
/** After the canvas or the layer changed size, draw the background for its new shape instead of stretching it. */
let timer=0;
function sync(){clearTimeout(timer);timer=setTimeout(async()=>{
 const s=size(),list=window.getState().layers.filter(t=>C.hasAtmosphere(t)&&(t.w!==t.atmosphere.w||t.h!==t.atmosphere.h||(t.role==='background'&&(t.w!==s.width||t.h!==s.height))));if(!list.length)return;await engine();
 for(const t of list){if(t.role==='background')Object.assign(t,{x:0,y:0,w:s.width,h:s.height});Object.assign(t,layerFor(t.atmosphere.params,t.w,t.h,t.atmosphere.phase||0));}window.StudioRedraw?.();
},180);}
window.StudioAtmosphere={open,sharpen,sync,engine};
})();
