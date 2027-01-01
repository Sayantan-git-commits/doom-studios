/* Doom Studios — Video editor.
 * Self-contained: plain browser JS + the Studio's own Python server (studio_video.py) which
 * stores media and renders MP4 with ffmpeg. No third-party video frameworks.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const STORE='doom-video-project';
const API='/api/video',VT=window.StudioVideoText;
const PRESETS=[
 {id:'reel',label:'Reel / Short 9:16',width:1080,height:1920},
 {id:'portrait',label:'Portrait 4:5',width:1080,height:1350},
 {id:'square',label:'Square 1:1',width:1080,height:1080},
 {id:'landscape',label:'Landscape 16:9',width:1920,height:1080}];
// Top-to-bottom display order. Render order is main → o1 → o2 → o3 (later = on top).
const TRACKS=[
 {id:'o3',type:'overlay',label:'Captions',color:'var(--txt)'},
 {id:'o2',type:'overlay',label:'Layer 2',color:'var(--gfx)'},
 {id:'o1',type:'overlay',label:'Layer 1',color:'var(--gfx)'},
 {id:'v1',type:'main',label:'Video',color:'var(--vid)'},
 {id:'a2',type:'audio',label:'Voice',color:'var(--txt)'},
 {id:'a1',type:'audio',label:'Music',color:'var(--aud)'}];
const RENDER_TRACKS=['v1','o1','o2','o3'];
/** The lowest layer with room for a clip. */
const freeLayer=c=>['o1','o2','o3'].find(t=>!onTrack(t).some(k=>k.id!==c.id&&k.start<end(c)&&end(k)>c.start))||'o3';
const TRACK_FOR={adjust:'overlay',atmosphere:'main',video:'main',image:'main',text:'overlay',graphic:'overlay',model3d:'overlay',composition:'overlay',audio:'audio'};
const FONTS=['Montserrat','Inter','Poppins','Playfair Display','Cinzel','Caveat','Dancing Script','Anton','Archivo Black','Gelasio','Inconsolata','Arial Black','Impact','Georgia','Consolas'];
const KIND_COLOR={adjust:'var(--muted)',atmosphere:'var(--gfx)',video:'var(--vid)',image:'var(--img)',text:'var(--txt)',graphic:'var(--gfx)',model3d:'var(--m3d)',composition:'var(--m3d)',audio:'var(--aud)'};
const KIND_NAME={adjust:'Adjustment layer',atmosphere:'Artistic background',video:'Video clip',image:'Image',text:'Text',graphic:'Graphic overlay',model3d:'3D component',composition:'Code composition',audio:'Audio'};
const TEXT_PRESETS=[
 {name:'Title',text:'Your headline here',font:'Montserrat',weight:900,size:118,color:'#ffffff',y:.3,width:.86,shadow:true,anim:'slide-up',fadeIn:.3,fadeOut:.3},
 {name:'Subtitle',text:'A short supporting line',font:'Inter',weight:600,size:62,color:'#dfe6f3',y:.4,width:.84,shadow:true,anim:'slide-up',fadeIn:.3,fadeOut:.3},
 {name:'Caption pill',text:'Caption text goes here',font:'Poppins',weight:700,size:52,color:'#10131a',box:'pill',boxColor:'#ffffff',boxOpacity:1,y:.78,width:.8,anim:'none',fadeIn:.15,fadeOut:.15},
 {name:'Highlight',text:'KEY POINT',font:'Montserrat',weight:900,size:88,color:'#111111',box:'highlight',boxColor:'#ffd84d',boxOpacity:1,y:.5,width:.9,anim:'none',fadeIn:.2,fadeOut:.2},
 {name:'Lower third',text:'Name Surname\nRole · Company',font:'Inter',weight:700,size:48,color:'#ffffff',box:'solid',boxColor:'#315af5',boxOpacity:.92,align:'left',x:.4,y:.86,width:.7,anim:'slide-left',fadeIn:.3,fadeOut:.3},
 {name:'Big number',text:'72%',font:'Montserrat',weight:900,size:260,color:'#36e3a0',y:.45,width:.9,shadow:true,anim:'slide-up',fadeIn:.25,fadeOut:.25},
 {name:'Quote',text:'“Patience is a position.”',font:'Playfair Display',weight:700,italic:true,size:76,color:'#ffffff',y:.5,width:.84,shadow:true,anim:'none',fadeIn:.5,fadeOut:.5},
 {name:'Handwritten',text:'note this!',font:'Caveat',weight:700,size:96,color:'#ffd84d',y:.62,width:.8,anim:'none',fadeIn:.3,fadeOut:.3},
 {name:'Call to action',text:'Follow for more →',font:'Poppins',weight:700,size:54,color:'#ffffff',box:'pill',boxColor:'#315af5',boxOpacity:1,y:.88,width:.8,anim:'slide-up',fadeIn:.3,fadeOut:.3}];
const TEXT_DEFAULTS={text:'Text',font:'Inter',weight:700,italic:false,size:72,color:'#ffffff',align:'center',x:.5,y:.5,width:.86,spacing:0,lineHeight:1.15,box:'none',boxColor:'#000000',boxOpacity:.7,stroke:0,strokeColor:'#000000',shadow:false,anim:'none'};

const uid=()=>'c'+Math.random().toString(36).slice(2,10);
let project=load()||blank(),media=new Map(),selected=null,time=0,playing=false,playStart=0,playT0=0,pps=60,past=[],future=[],drag=null,exporting=false,saveTimer=null,toastTimer=null,mediaFilter='all',editSnap=null;
const players=new Map(),images=new Map(),bboxes=new Map();
const cv=$('preview'),ctx=cv.getContext('2d');

function blank(){return {version:1,name:'Untitled reel',canvas:{preset:'reel',width:1080,height:1920,fps:30,background:'#000000'},clips:[]};}
function normalizeCompositions(p){
 const ids=new Set();
 for(const c of p.clips){
  if(c.kind==='composition'){
   if(!DoomCompositionManifest.validId(c.id)||ids.has(c.id))c.id=uid();
   Object.assign(c,DoomCompositionTree.clean(c,p.canvas));
  }
  ids.add(c.id);
 }
 return p;
}
function load(){try{const p=JSON.parse(localStorage.getItem(STORE)||'null');return valid(p)?normalizeCompositions(p):null;}catch(_){return null;}}
function valid(p){return p&&p.version===1&&p.canvas&&Array.isArray(p.clips)&&p.canvas.width>0&&p.canvas.height>0;}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const W=()=>project.canvas.width,H=()=>project.canvas.height;
const byId=id=>project.clips.find(c=>c.id===id);
const trackOf=id=>TRACKS.find(t=>t.id===id);
const end=c=>c.start+c.duration;
const total=()=>project.clips.reduce((m,c)=>Math.max(m,end(c)),0);
const onTrack=t=>project.clips.filter(c=>c.track===t).sort((a,b)=>a.start-b.start);
const hasSource=c=>c.kind==='video'||c.kind==='audio';
const srcDur=c=>c.loop?Infinity:hasSource(c)?(media.get(c.media)?.duration||Infinity):Infinity;
const spd=c=>hasSource(c)?clamp(c.speed||1,.1,8):1;
const room=c=>(srcDur(c)-(c.in||0))/spd(c); // how long this clip could last on the timeline
const FX=window.StudioFx,TR=window.StudioTransitions;
const trackClip=c=>c.track==='v1',off=t=>!!project.tracks?.[t]?.off,locked=t=>!!project.tracks?.[t]?.lock;
const also=new Set();let rate=1; // more selected clips; playing speed (J K L)
const picked=()=>project.clips.filter(c=>c.id===selected||also.has(c.id));
const before=c=>project.clips.find(k=>k!==c&&k.track==='v1'&&Math.abs(end(k)-c.start)<.05);
const transD=c=>c.trans&&TR.get(c.trans.id)&&trackClip(c)?Math.min(c.trans.d||.6,c.duration):0;
/** How long a clip keeps showing after its end, because the next one is still taking over. */
const tail=c=>{if(!trackClip(c))return 0;const n=project.clips.find(k=>k!==c&&k.track==='v1'&&k.trans&&Math.abs(k.start-end(c))<.05);return n?transD(n):0;};
const bytes=n=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
const PRO=window.StudioVideoPro;
// A speed curve changes how fast the source plays inside the clip; it averages to 1, so the clip uses the same footage.
const srcTime=(c,lt)=>c.loop?((c.in||0)+lt*spd(c))%(media.get(c.media)?.duration||1):Math.min((c.in||0)+(c.ramp&&PRO?PRO.sourceAt(c.ramp,lt,c.duration):lt)*spd(c),srcDur(c)-.04);
function fmt(t){t=Math.max(0,t);const m=Math.floor(t/60),s=t-m*60;return `${String(m).padStart(2,'0')}:${s.toFixed(2).padStart(5,'0')}`;}
function toast(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200);}
function label(c){if(c.kind==='adjust')return FX.LOOKS.find(l=>l.id===c.look?.id)?.name||'Adjustment layer';if(c.kind==='atmosphere')return c.params?.name||'Artistic background';if(c.kind==='text')return (c.text||'Text').split('\n')[0];if(c.kind==='composition')return c.name||'Code composition';if(c.kind==='model3d'){const p=S3()?.preset(c.preset);return (c.params?.text?`${c.params.text} · `:'')+(p?.label||'3D component');}return media.get(c.media)?.name||'Missing media';}
const S3=()=>window.Doom3D;

// ------------------------------------------------------------------ history + persistence
// Count manual edits and undo/redo as well as agent transactions. Reading the
// snapshot also catches changes while a slider or a timeline handle is moving.
let revision=0,observed=JSON.stringify(project);
function currentRevision(){
 const now=snapshot();
 if(observed!==now){observed=now;revision++;}
 return revision;
}
function applyCommands(patch,{baseRevision}={}){
 if(exporting||drag||playing||editSnap&&editSnap!==snapshot())throw Error('Finish the current edit or playback first.');
 const next=DoomCompositionCommands.apply(project,patch,{baseRevision,revision:currentRevision(),media});
 mutate(()=>{project=next;also.clear();if(!byId(selected))selected=null;});
 return currentRevision();
}
function snapshot(){return JSON.stringify(project);}
function pushHistory(snap){currentRevision();past.push(snap);if(past.length>120)past.shift();future=[];}
function mutate(fn){const snap=snapshot();fn();if(snapshot()!==snap)pushHistory(snap);changed();}
function changed(opts={}){scheduleSave();renderTimeline();if(!opts.keepInspector)renderInspector();syncMedia();draw();}
function undo(){if(!past.length)return;future.push(snapshot());project=JSON.parse(past.pop());afterRestore();}
function redo(){if(!future.length)return;past.push(snapshot());project=JSON.parse(future.pop());afterRestore();}
function afterRestore(){currentRevision();if(selected&&!byId(selected))selected=null;applyCanvas();changed();}
function scheduleSave(){$('saveState').textContent='Saving…';clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{localStorage.setItem(STORE,snapshot());$('saveState').textContent='Saved locally';}catch(_){$('saveState').textContent='Not saved (storage full)';}},350);}

// ------------------------------------------------------------------ server
const auth=()=>window.StudioAccount?.headers()||{};
async function api(path,opts={}){const r=await fetch(API+path,{...opts,headers:{...auth(),...opts.headers}});let data=null;try{data=await r.json();}catch(_){}if(r.status===401)window.StudioAccount.signIn();if(!r.ok)throw Error(data?.error||`Request failed (${r.status})`);return data;}
async function refreshMedia(){try{const {media:list}=await api('/media');media=new Map(list.map(m=>[m.id,m]));}catch(e){toast('Video server unavailable: '+e.message);}renderLibrary();renderTimeline();}
function upload(file){return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',`${API}/upload?name=${encodeURIComponent(file.name)}`);for(const [k,v] of Object.entries(auth()))xhr.setRequestHeader(k,v);xhr.upload.onprogress=e=>{if(e.lengthComputable)status(`Uploading ${file.name} — ${Math.round(e.loaded/e.total*100)}%`);};xhr.upload.onload=()=>status(`Processing ${file.name}…`);xhr.onload=()=>{let d=null;try{d=JSON.parse(xhr.responseText);}catch(_){}xhr.status===200&&d?resolve(d):reject(Error(d?.error||'Upload failed'));};xhr.onerror=()=>reject(Error('Upload failed — is the Studio server running?'));xhr.send(file);});}
function status(msg){const el=$('uploadStatus');el.hidden=!msg;el.textContent=msg||'';}
async function uploadFiles(files,{addToTimeline=false}={}){for(const f of files){try{const m=await upload(f);media.set(m.id,m);if(addToTimeline)addMedia(m);toast(`Added ${m.name}`);}catch(e){toast(`${f.name}: ${e.message}`);}}status('');renderLibrary();renderTimeline();}

// ------------------------------------------------------------------ media elements
function image(id){let im=images.get(id);if(!im){im=new Image();im.decoding='async';im.onload=()=>{draw();};im.src=`${API}/file/${id}`;images.set(id,im);}return im;}
function player(c){let el=players.get(c.id);if(el&&el.dataset.media!==c.media){el.pause();el.removeAttribute('src');el.load();players.delete(c.id);el=null;}
 if(!el){el=document.createElement(c.kind==='audio'?'audio':'video');el.preload='auto';el.playsInline=true;el.dataset.media=c.media;el.src=`${API}/file/${c.media}`;el.addEventListener('seeked',()=>{if(!playing)draw();});el.addEventListener('loadeddata',()=>{if(!playing){syncMedia();draw();}});players.set(c.id,el);}return el;}
function prunePlayers(){for(const [id,el] of players)if(!byId(id)){el.pause();el.removeAttribute('src');el.load();players.delete(id);}}
function fadeAlpha(c,lt){let a=1;if(c.fadeIn>0&&lt<c.fadeIn)a=lt/c.fadeIn;if(c.fadeOut>0&&lt>c.duration-c.fadeOut)a=Math.min(a,(c.duration-lt)/c.fadeOut);return clamp(a,0,1);}
/** When the voice track speaks under this clip, in the clip's own seconds. */
/** The clip's own volume curve: gain [[second of the clip, level], …]. */
const gainAt=(c,lt)=>{const g=c.gain;if(!g?.length)return 1;const i=g.findIndex(p=>p[0]>lt);if(i<0)return g[g.length-1][1];if(!i)return g[0][1];const [a,b]=[g[i-1],g[i]];return a[1]+(b[1]-a[1])*(lt-a[0])/Math.max(1e-6,b[0]-a[0]);};
const dips=c=>c.duck==null||off('a2')?[]:onTrack('a2').filter(v=>v!==c&&(v.volume??1)>0&&!v.muted&&v.start<end(c)&&end(v)>c.start).map(v=>[v.start-c.start,end(v)-c.start]);
const duckLevel=(c,lt)=>1-(1-(c.duck??1))*Math.min(1,dips(c).reduce((m,[a,b])=>m+clamp(Math.min((lt-a)/.3+1,(b-lt)/.3+1),0,1),0));
function syncMedia(){prunePlayers();for(const c of project.clips){if(!hasSource(c)||!media.has(c.media))continue;const el=player(c),lt=time-c.start,over=lt>=c.duration,active=lt>=0&&lt<c.duration+(over?tail(c):0);
  if(active){const want=srcTime(c,lt),last=want>=srcDur(c)-.041;el.muted=!!c.muted||over||!!c.ramp||(c.kind==='audio'&&off(c.track));const r=clamp(spd(c)*(c.ramp&&PRO?PRO.speedAt(c.ramp,lt/c.duration):1)*Math.max(rate,.1),.0625,16);if(el.playbackRate!==r)el.playbackRate=r;el.volume=clamp((c.volume??1)*fadeAlpha(c,lt)*duckLevel(c,lt)*gainAt(c,lt),0,1);
   if(playing&&rate>0&&!last){if(el.paused){el.currentTime=want;el.play().catch(()=>{});}else if(Math.abs(el.currentTime-want)>.3)el.currentTime=want;}
   else{if(!el.paused)el.pause();if(!el.seeking&&Math.abs(el.currentTime-want)>.02)el.currentTime=want;}}
  else{if(!el.paused)el.pause();if(c.start>time&&c.start-time<1.5&&!el.seeking&&Math.abs(el.currentTime-c.in)>.05)el.currentTime=c.in;}}}

// ------------------------------------------------------------------ drawing
function applyCanvas(){const q=+$('previewQuality').value||.5;$('stageDim').textContent=`${W()} × ${H()} px · ${project.canvas.fps||30} fps`;cv.width=Math.round(W()*q);cv.height=Math.round(H()*q);if(typeof fitStage==='function')fitStage();draw();}
let unseen=null;function renderOrder(){const l=RENDER_TRACKS.filter(t=>!off(t)).flatMap(onTrack);return unseen?l.filter(c=>c.id!==unseen):l;}
function pendingVideo(){return renderOrder().some(c=>{if(c.kind!=='video')return false;const lt=time-c.start;if(lt<0||lt>=c.duration+(lt>=c.duration?tail(c):0))return false;const el=players.get(c.id);return el&&!el.error&&(el.readyState<2||el.seeking);});}
function draw(exact=false){if(exporting&&exact!==true)return;$('timecode').textContent=`${fmt(time)} / ${fmt(total())}`;placePlayhead();CP()?.prune(DoomCompositionTree.collect(project.clips));if(pendingVideo())return; // keep the last good frame until the seek lands
 const s=cv.width/W();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.filter='none';ctx.fillStyle=project.canvas.background;ctx.fillRect(0,0,cv.width,cv.height);ctx.setTransform(s,0,0,s,0,0);bboxes.clear();
 for(const c of renderOrder()){const lt=time-c.start;if(lt<0||lt>=c.duration)continue;if(lt<transD(c))drawTransition(c,lt);else drawClip(ctx,c,lt,s);}
 const sel=byId(selected);if(sel&&!playing&&!exporting&&bboxes.has(sel.id)){const b=bboxes.get(sel.id);ctx.save();ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#ff914d';ctx.lineWidth=3/s;ctx.setLineDash([10/s,6/s]);ctx.strokeRect(b.x,b.y,b.w,b.h);ctx.restore();}
 $('timecode').textContent=`${fmt(time)} / ${fmt(total())}`;placePlayhead();if(!exporting)window.StudioMotion?.drawn();}
// ------------------------------------------------------------------ keyframes
const KEYED=['x','y','scale','rot','opacity','zoom','panX','panY','size'];
const CURVE={linear:k=>k,smooth:k=>k*k*(3-2*k),in:k=>k*k*k,out:k=>1-Math.pow(1-k,3),hold:()=>0,back:FX.EASES.back,bounce:FX.EASES.bounce,elastic:FX.EASES.elastic};
function keyValue(list,t){const i=list.findIndex(k=>k.t>t);if(i===0)return list[0].v;if(i<0)return list.at(-1).v;const a=list[i-1],b=list[i];return a.v+(b.v-a.v)*(CURVE[a.e]||CURVE.smooth)((t-a.t)/(b.t-a.t));}
/** The clip as it is at this moment: every animated value filled in. */
function live(c,lt){if(!c.keys)return c;const o={...c};for(const [k,l] of Object.entries(c.keys))if(l.length)o[k]=keyValue(l,lt);return o;}
const keyDefault=(c,k)=>c[k]??{opacity:1,zoom:1}[k]??0;
function setKey(c,k,v,t=clamp(time-c.start,0,c.duration)){const keys={...c.keys},l=(keys[k]||[]).map(q=>({...q})),near=l.find(q=>Math.abs(q.t-t)<.02);if(near)near.v=v;else l.push({t:+t.toFixed(3),v,e:'smooth'});keys[k]=l.sort((a,b)=>a.t-b.t);c.keys=keys;}
function toggleKey(c,k){const t=clamp(time-c.start,0,c.duration),l=c.keys?.[k]||[],near=l.find(q=>Math.abs(q.t-t)<.02);if(!near)return setKey(c,k,live(c,t)[k]??keyDefault(c,k),t);const keys={...c.keys},left=l.filter(q=>q!==near);if(left.length)keys[k]=left;else{c[k]=near.v;delete keys[k];}if(Object.keys(keys).length)c.keys=keys;else delete c.keys;}
// Scratch pictures the size of the preview, reused for every frame.
const scratch={};
function sheet(name){const k=scratch[name]||=document.createElement('canvas');if(k.width!==cv.width||k.height!==cv.height){k.width=cv.width;k.height=cv.height;}const g=k.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.filter='none';g.clearRect(0,0,k.width,k.height);return g;}
/** Draw one clip with everything set on it: shape, colour, 3D move and blending. over: its end has passed and a transition still shows it. */
function drawClip(g,c,lt,s,{over=false,solid=false}={}){c=live(c,lt);const base=k=>{if(c.kind==='adjust'){k.setTransform(1,0,0,1,0,0);k.globalAlpha=1;k.drawImage(g.canvas,0,0);}else if(c.kind==='atmosphere')drawAtmosphere(k,c,lt);else if((c.kind==='video'||c.kind==='image')&&!c.pip)drawMain(k,c,lt,s);else drawOverlay(k,c,lt,true);};
 const alpha=(solid?1:fadeAlpha(c,lt))*(c.kind==='graphic'||c.pip?1:c.opacity??1),moving=FX.moves(c),graded=FX.grades(c),blend=c.blend&&c.blend!=='normal'?c.blend:'';
 g.save();g.setTransform(s,0,0,s,0,0);g.globalAlpha=alpha;if(blend)g.globalCompositeOperation=blend;
 if(!moving&&!graded&&!c.mask){if(c.kind!=='adjust')base(g);g.restore();return;}
 const k=sheet('clip');k.save();k.setTransform(s,0,0,s,0,0);base(k);k.restore();let pic=k.canvas;
 const b=bboxes.get(c.id),box=b?{x:b.x*s,y:b.y*s,w:b.w*s,h:b.h*s}:{x:0,y:0,w:cv.width,h:cv.height};
 if(graded){const out=FX.grade(pic,c,Math.round(time*(project.canvas.fps||30)));if(c.mask||moving){k.clearRect(0,0,cv.width,cv.height);k.drawImage(out,0,0);}else pic=out;}
 if(c.mask)FX.mask(k.canvas,c.mask,box);
 if(moving){const at=t=>{const p=FX.pose(over?{...c,exit:null}:c,Math.min(t,c.duration));return c.kind==='model3d'?{...p,rx:0,ry:0,rz:0}:p;},n=c.mblur?9:1,step=.5/(project.canvas.fps||30)/Math.max(1,n-1);
  const poses=Array.from({length:n},(_,i)=>at(Math.max(0,lt-i*step))),blur=poses[0].b*cv.height;if(blur>.4){const q=sheet('blur');q.filter=`blur(${blur.toFixed(1)}px)`;q.drawImage(pic,0,0);pic=q.canvas;}
  pic=FX.plane(pic,poses,{x:box.x/cv.width,y:box.y/cv.height,w:box.w/cv.width,h:box.h/cv.height});}
 g.setTransform(1,0,0,1,0,0);g.drawImage(pic,0,0);g.restore();}
function drawTransition(c,lt){const s=cv.width/W(),from=before(c),pics=['from','to'].map((n,i)=>{const g=sheet(n);g.fillStyle=project.canvas.background;g.fillRect(0,0,cv.width,cv.height);const k=i?c:from;if(k)drawClip(g,k,time-k.start,s,{over:!i,solid:true});return g.canvas;});
 let p=lt/transD(c);if(c.trans.ease==='smooth')p=p*p*(3-2*p);else if(c.trans.ease==='fast')p=1-Math.pow(1-p,3);
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(TR.render(pics[0],pics[1],c.trans.id,p),0,0);ctx.restore();}
function cropOf(c,w,h){const k=c.crop||{},l=clamp(k.l||0,0,.9),t=clamp(k.t||0,0,.9);return {x:l*w,y:t*h,w:Math.max(.05,1-l-(k.r||0))*w,h:Math.max(.05,1-t-(k.b||0))*h};}
const steer=(g,c)=>{if(c.rot)g.rotate(c.rot*Math.PI/180);const z=c.pip||c.kind==='graphic'?1:c.zoom||1;g.scale(c.flipX?-z:z,c.flipY?-z:z);};
function drawMain(g,c,lt,s){const w=W(),h=H();let src,sw,sh;
 if(c.kind==='video'){const el=players.get(c.id);if(!el||el.readyState<2)return;src=el;sw=el.videoWidth;sh=el.videoHeight;}
 else{const im=image(c.media);if(!im.complete||!im.naturalWidth)return;src=im;sw=im.naturalWidth;sh=im.naturalHeight;}
 if(!sw||!sh)return;
 g.beginPath();g.rect(0,0,w,h);g.clip();const k=cropOf(c,sw,sh);sw=k.w;sh=k.h;g.translate(w/2,h/2);
 if(c.motion&&c.motion!=='none'){const p=clamp(lt/c.duration,0,1),z=c.motion==='zoom-in'?1+.12*p:1.12-.12*p;g.scale(z,z);}
 const put=q=>{const dw=sw*q,dh=sh*q;g.drawImage(src,k.x,k.y,k.w,k.h,-dw/2,-dh/2,dw,dh);};
 const cover=Math.max(w/sw,h/sh),contain=Math.min(w/sw,h/sh);
 if(c.fit==='blur'){g.save();g.filter=`blur(${Math.round(36*s)}px) brightness(0.9)`;put(cover*1.08);g.restore();}
 g.translate((c.panX||0)*w,(c.panY||0)*h);steer(g,c);put(c.fit==='cover'?cover:contain);}
const fontStr=VT.fontOf,loadFonts=c=>Promise.all(VT.fontsOf(c).map(f=>document.fonts.load(f,c.text)));
function animOffset(c,lt){const t=lt<.5?Math.pow(1-lt/.5,3):0;if(c.anim==='slide-up')return {dx:0,dy:Math.floor(H()/14)*t};if(c.anim==='slide-left')return {dx:Math.floor(W()/10)*t,dy:0};return {dx:0,dy:0};}
function drawOverlay(g,c,lt,preview){if(c.kind==='composition')return drawComposition(g,c,lt);if(c.kind==='model3d')return drawModel(g,c,lt,preview?cv.width/W():1);if(c.pip)return drawGraphic(g,c);const o=preview?animOffset(c,lt):{dx:0,dy:0};g.translate(o.dx,o.dy);if(c.kind==='text')drawText(g,c,preview?lt:null);else if(c.kind==='graphic')drawGraphic(g,c);}
// ---- 3D components (lib3d/studio3d.js, loaded as a module into window.Doom3D)
const pending3d=new Set();
function modelSpec(c){const L=S3();if(!L)return null;const params={...c.params};if(params.screen)params.screen=`${API}/file/${params.screen}`;return L.specFor(c.preset,params,{animated:c.loop!=='none'||c.entrance!=='none',room:FX.moves(c)});}
function modelBox(c,spec){const w=c.scale*W(),h=w/S3().aspect(spec);return {x:c.x*W()-w/2,y:c.y*H()-h/2,w,h};}
function ensureModel(spec){const L=S3(),key=JSON.stringify(spec);if(L.isReady(spec)||pending3d.has(key))return;pending3d.add(key);L.prepare(spec).then(()=>{pending3d.delete(key);draw();},e=>{pending3d.delete(key);toast('3D component failed: '+(e.message||e));});}
function drawModel(g,c,lt,pxScale){const L=S3();if(!L)return;if(L.preset(c.preset)?.needsScreen&&!c.params?.screen)return;const spec=modelSpec(c),b=modelBox(c,spec);bboxes.set(c.id,b);
 if(!L.isReady(spec)){ensureModel(spec);return;}// A moving object is drawn with empty space around it, so no turn is cut off; it still looks the same size.
 const q=FX.moves(c)?FX.pose(c,lt):null,k=q?L.ROOM:1,w=b.w*k,h=b.h*k,frame=L.renderFrame(spec,{t:lt,width:Math.max(32,Math.min(2400,w*pxScale)),entrance:c.entrance,loop:c.loop,turn:q&&{x:q.rx,y:q.ry,z:q.rz}});if(frame)g.drawImage(frame,b.x+(b.w-w)/2,b.y+(b.h-h)/2,w,h);}
function addModel(presetId,made=null){const L=S3();if(!L)return toast('3D library is still loading.');const p=L.preset(presetId),params={...made};
 if(p.needsScreen){const img=[...media.values()].find(m=>m.kind==='image');if(!img)return toast('Upload an image first: the device mockup shows it on its screen.');params.screen=img.id;}
 const c={id:uid(),kind:'model3d',track:'o1',preset:presetId,params,start:time,duration:4,x:.5,y:.45,scale:.7,entrance:'pop',loop:'sway',fadeIn:.2,fadeOut:.3};
 c.track=freeLayer(c);mutate(()=>{project.clips.push(c);selected=c.id;});}
// ---- code compositions (libs/composition): the clip's own code draws each frame in a sandboxed frame; see host.js
const CP=()=>window.DoomCompositions,compOpts=c=>{
 const audio=c.speaker&&byId(c.speaker);
 const speech=audio?DoomSpeech.at(audio,media.get(audio.media),time,off(audio.track)):null;
 const size=!exporting?1:cv.width/W()*(c.track==='v1'?Math.max(W()/(c.width||W()),H()/(c.height||H())):(c.scale??1)*W()/(c.width||W())); // a 4K film gets its pages drawn in 4K
 return {fps:project.canvas.fps||30,canvas:{width:W(),height:H()},speech,scale:clamp(size,.1,4)};
};
const compPool=[];
function compBox(c){const cw=c.width||W(),ch=c.height||H();if(c.track==='v1'){const k=Math.max(W()/cw,H()/ch),w=cw*k,h=ch*k;return {x:(W()-w)/2,y:(H()-h)/2,w,h};}const w=(c.scale??1)*W(),h=w*ch/cw;return {x:(c.x??.5)*W()-w/2,y:(c.y??.5)*H()-h/2,w,h};}
const compSaid=new Set();
function compositionImage(c,t){
 const got=CP().peek(c,t,compOpts(c),()=>{if(!exporting)draw();});
 if(got.error){
  const m=label(c)+': '+got.error.message+(got.error.line?' (line '+got.error.line+')':'');
  if(exporting)throw Error(m);
  if(!compSaid.has(m)){compSaid.add(m);toast(m);if(selected===c.id)renderInspector();}
  return null;
 }
 if(exporting&&(!got.bitmap||Math.abs(got.t-t)>1e-6))throw Error(label(c)+' did not draw frame '+t.toFixed(3)+' s in time.');
 return got.bitmap;
}
function drawComposition(g,c,lt){
 const b=compBox(c);bboxes.set(c.id,b);
 const pic=DoomCompositionTree.picture(DoomCompositionTree.plan(c,lt),compositionImage,compPool);
 if(pic)g.drawImage(pic,b.x,b.y,b.w,b.h);
}
async function compositionFrames(){
 const active=new Set();
 for(const c of renderOrder()){
  const lt=time-c.start;
  if(lt<0||lt>=c.duration)continue;
  if(lt<transD(c))active.add(before(c));
  active.add(c);
 }
 for(const c of active){
  if(c?.kind!=='composition')continue;
  const plan=DoomCompositionTree.plan(c,time-c.start);
  for(const {clip,t} of DoomCompositionTree.layers(plan))await CP().frame(clip,t,compOpts(clip));
 }
}
async function addComposition(id,model,at={}){try{const d=(window.DoomCompositionExamples||[]).find(x=>x.id===id);if(!d)throw Error('There is no such example.');const r=await fetch(`compositions/${d.id}.js`,{cache:'no-store'});if(!r.ok)throw Error('The example could not be read.');const {id:_,duration,track,...more}=d,c={id:uid(),kind:'composition',track:track==='v1'?'v1':'o1',start:time,duration:duration||6,x:.5,y:.5,scale:1,fadeIn:0,fadeOut:0,...JSON.parse(JSON.stringify(more)),source:await r.text()};if(model){
   c.assets={model:model.id};c.name=model.name;c.start=at.start??time;c.track=at.track||'v1';
   c.duration=Math.max(.1,model.duration||5);
  }else if(c.track!=='v1')c.track=freeLayer(c);
  mutate(()=>{project.clips.push(c);selected=c.id;});renderTimeline();renderInspector();}catch(e){toast(e.message);}}
function parameterFields(c,info,prefix){
 return (info?.parameters||[]).map(p=>{
  const k=prefix+'param.'+p.id,x=c.params?.[p.id]??p.default,label=esc(p.label);
  if(p.type==='number')return row(label,range(k,x,p.min,p.max,p.step));
  if(p.type==='color')return row(label,color(k,x||'#ffffff'));
  if(p.type==='boolean')return row(label,check(k,x));
  if(p.type==='choice')return row(label,sel(k,x,p.options));
  if(p.type==='text')return row(label,'<input data-k="'+k+'" value="'+esc(x)+'">');
  return row(label,'<input data-k="'+k+'" data-t="numbers" value="'+esc(Array.isArray(x)?x.join(', '):'')+'">');
 }).join('');
}
function childFields(children,prefix){
 return children.map(child=>{
  const path=prefix+child.id, key='child.'+path+'.';
  return '<details><summary>'+esc(child.name)+'</summary>'+
    row('Start (s)',num(key+'start',child.start,.05))+
    row('Duration (s)',num(key+'duration',child.duration,.05,.001))+
    row('Speed',range(key+'speed',child.speed??1,.1,8,.05))+
    row('X',range(key+'x',child.x??.5,-1,2,.005))+
    row('Y',range(key+'y',child.y??.5,-1,2,.005))+
    row('Scale',range(key+'scale',child.scale??1,.02,4,.01))+
    row('Opacity',range(key+'opacity',child.opacity??1,0,1,.01))+
    parameterFields(child,CP()?.info(selected+'/'+path),key)+
    childFields(child.children||[],path+'/')+'</details>';
 }).join('');
}
function compositionInspector(c){const P=CP(),i=P?.info(c.id),ps=i?.parameters||[];
 const status=!i?'Starting…':i.status==='ready'?'Running in a sandbox':i.status==='error'?`<b class="verr">${esc(i.error?.message||'Error')}${i.error?.line?` · line ${i.error.line}`:''}</b>`:'Starting…';
 let h=`<div class="vsec"><b>Composition</b><div class="vnote">${status} · ${c.width||W()}×${c.height||H()} · ${esc((c.deps||[]).join(', ')||'no libraries')}</div>${row('Name',`<input data-k="name" value="${esc(c.name||'')}">`)}</div>`;
 const voices=project.clips.filter(k=>k.kind==='audio'&&media.get(k.media)?.phonemes?.length);
 if(voices.length||c.speaker){
  const list=[['','None'],...voices.map(k=>[k.id,fmt(k.start)+' '+label(k)])];
  if(c.speaker&&!voices.some(k=>k.id===c.speaker))list.push([c.speaker,'Missing voice clip']);
  h+='<div class="vsec"><b>Lip sync</b>'+row('Voice clip',sel('speaker',c.speaker||'',list))+'</div>';
 }
 if(ps.length)h+='<div class="vsec"><b>Parameters</b>'+parameterFields(c,i,'')+'</div>';
 if(c.children?.length)h+='<div class="vsec"><b>Nested compositions</b>'+childFields(c.children,'')+'</div>';
 const ob=i?.objects||[];if(ob.length)h+=`<div class="vsec"><b>Objects</b>${ob.map(o=>row(esc(o.label),`<input type="checkbox" data-act="comp:hide:${esc(o.id)}"${c.overrides?.[o.id]?.visible===false?'':' checked'} title="Show">`)).join('')}<div class="vnote">Your changes to objects are kept when the code is replaced.</div></div>`;
 h+=`<div class="vsec"><b>Time</b>${row('Start inside (s)',num('in',c.in||0,.1,0,900))}${row('Speed',range('compSpeed',c.speed||1,.1,4,.05))}${row('Loop every (s)',num('loop',c.loop||0,.1,0,900))}${row('Backwards',check('reverse',c.reverse))}</div>`;
 h+=`<div class="vsec"><b>Code</b><textarea id="compSource" class="vcode" spellcheck="false" rows="12" aria-label="JavaScript module">${esc(c.source||'')}</textarea><details><summary>HTML and CSS</summary><textarea id="compHtml" class="vcode" spellcheck="false" rows="4" aria-label="HTML">${esc(c.html||'')}</textarea><textarea id="compCss" class="vcode" spellcheck="false" rows="4" aria-label="CSS">${esc(c.css||'')}</textarea></details><div class="vbtns"><button data-act="comp:apply">Apply code</button><button data-act="comp:reload">Restart</button></div></div>`;
 if(c.track!=='v1')h+=`<div class="vsec"><b>Position</b>${row('X',range('x',c.x??.5,0,1,.005))}${row('Y',range('y',c.y??.5,0,1,.005))}${row('Scale',range('scale',c.scale??1,.05,1.6,.01))}</div>`;
 return h;}
if(window.DoomCompositions)DoomCompositions.onChange(id=>{if(exporting)return;if(id.split('/')[0]===selected&&!$('inspector').contains(document.activeElement))renderInspector();if(!playing)draw();});
// ---- artistic backgrounds (lib3d/atmosphere.js): the settings live on the clip and are drawn for every frame
const Atmo=()=>S3()?.atmosphere;
const loopPhase=(c,lt)=>(lt/c.params.motion.duration)%1;
function drawAtmosphere(g,c,lt){const A=Atmo();if(A)g.drawImage(A.draw(c.params,{width:cv.width,height:cv.height,phase:loopPhase(c,lt),basis:Math.max(.5,Math.min(cv.width,cv.height)/1080)}),0,0,W(),H());}
function addAtmosphere(params){const A=Atmo();if(!A)return toast('The backgrounds are still loading.');const q=A.clean(params),start=onTrack('v1').reduce((x,k)=>Math.max(x,end(k)),0);mutate(()=>{const c={id:uid(),kind:'atmosphere',track:'v1',params:q,start,duration:q.motion.duration,fadeIn:0,fadeOut:0};project.clips.push(c);selected=c.id;});}
const savedAtmospheres=()=>{try{const l=JSON.parse(localStorage.getItem('doom-studio-atmospheres')||'[]');return Array.isArray(l)?l:[];}catch(_){return [];}};
function renderAtmospheres(){const A=Atmo(),grid=$('atmoGrid');if(!A){grid.innerHTML='<div class="vempty">Loading the backgrounds…</div>';return;}const list=[...A.PRESETS,...savedAtmospheres().map(x=>A.clean(x))];
 grid.innerHTML=list.map((q,i)=>`<button class="v3dcard" data-i="${i}" title="Add ${esc(q.name)}"><span class="pv"><img src="${A.draw(q,{width:184,height:184,basis:.42}).toDataURL('image/jpeg',.9)}" alt=""></span><span>${esc(q.name)}</span></button>`).join('');grid.onclick=e=>{const b=e.target.closest('.v3dcard');if(b)addAtmosphere(list[+b.dataset.i]);};}
const ATMO_FIELDS=[['Look',[['exposure','Exposure'],['contrast','Contrast'],['saturation','Saturation'],['diffusion','Diffusion'],['distortion','Distortion'],['direction','Direction'],['curvature','Curvature']]],['Motion',[['motion.duration','Loop length'],['motion.drift','Lights drift'],['motion.breathe','Breathing'],['motion.rotate','Rotation'],['motion.flow','Organic flow'],['motion.diffusion','Diffusion change'],['motion.intensity','Brightness change'],['motion.morph','Colour change'],['motion.grain','Grain movement']]],['Grain',[['grain.shadow','Dark areas'],['grain.mid','Midtones'],['grain.highlight','Bright areas'],['grain.size','Size']]]];
function atmosphereInspector(c){const A=Atmo();if(!A)return '<div class="vnote">Loading the backgrounds…</div>';const at=k=>k.split('.').reduce((o,x)=>o[x],c.params);
 return ATMO_FIELDS.map(([name,list])=>`<div class="vsec"><b>${name}</b>${list.map(([k,l])=>{const [,a,b]=A.limitOf(k);return row(l,range('atmo.'+k,at(k),a,b,k==='direction'?1:/^grain\.[smh]/.test(k)&&k!=='grain.size'?.001:.01));}).join('')}</div>`).join('')+`<div class="vsec"><b>Colours</b><div class="vbtns">${c.params.palette.map((x,i)=>`<input type="color" data-k="atmo.palette.${i}" value="${x.toLowerCase()}" aria-label="Colour ${i+1}">`).join('')}</div><div class="vnote">The clip repeats its loop for as long as it lasts. Lights and keyframes are edited in the poster editor.</div></div>`;}
async function atmosphereSequence(c,progress){const A=Atmo();if(!A)throw Error('The backgrounds have not loaded.');const fps=project.canvas.fps||30,frames=Math.max(1,Math.round(c.duration*fps)),{id}=await api('/seq',{method:'POST'});
 for(let n=0;n<frames;n++){const body=await A.blob(c.params,{type:'image/jpeg',quality:.97,width:W(),height:H(),phase:loopPhase(c,n/fps)});await api(`/seq/frame?id=${id}&n=${n}`,{method:'POST',headers:{'Content-Type':'image/jpeg'},body});if(n%5===0)progress?.(`Drawing “${label(c)}”, frame ${n+1} of ${frames}`);}
 draw();return {kind:'sequence',seq:id,frames,start:c.start,duration:c.duration,x:0,y:0,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0};}
// Ready scenes: finished pages with their own animation, played by the same engine as your own code.
const SCENE_KINDS=[['','All'],['transition','Transitions'],['caption','Captions'],['typography text title-card','Moving text'],['data chart statistics','Charts'],['3d webgl three','3D'],['shader background gradient texture','Backgrounds'],['camera','Camera'],['lower-third podcast interview','Name bars'],['social chat','Social'],['logo','Logos'],['product-demo mock-ui cursor ui-props','Product demo'],['code developer','Code'],['map','Maps']];
let sceneKind='',sceneShown=24,sceneList=null;const sceneMedia=new Map();
async function renderScenes(){const grid=$('sceneGrid');if(!sceneList){grid.innerHTML='<div class="vempty">Doom is fetching his scenes…</div>';try{sceneList=await DoomScenes.all();}catch(_){grid.innerHTML='<div class="vempty">The scenes could not be read.</div>';return;}
  $('sceneKinds').innerHTML=SCENE_KINDS.map(([k,n])=>`<button data-kind="${k}" class="${k===sceneKind?'on':''}">${n}</button>`).join('');}
 const words=$('sceneFind').value.toLowerCase().split(/\s+/).filter(Boolean),kinds=sceneKind.split(' ').filter(Boolean),hits=sceneList.filter(s=>{const all=`${s.name} ${s.title} ${s.about} ${s.tags.join(' ')}`.toLowerCase();return words.every(w=>all.includes(w))&&(!kinds.length||kinds.some(k=>s.tags.some(t=>t.toLowerCase().split('-').includes(k)||t.toLowerCase().startsWith(k))));});
 $('sceneCount').textContent=hits.length===1?'1 scene':hits.length+' scenes';$('sceneMore').hidden=hits.length<=sceneShown;
 grid.innerHTML=hits.slice(0,sceneShown).map(s=>`<button class="v3dcard" data-scene="${esc(s.name)}" title="${esc(s.about)}"><span class="pv"><img src="${DoomScenes.poster(s)}" loading="lazy" alt=""></span><span>${esc(s.title)}</span></button>`).join('')||'<div class="vempty">No scene matches these words.</div>';}
async function addScene(name,at={}){const item=(await DoomScenes.all()).find(s=>s.name===name);if(!item)return toast('There is no such scene.');status(`Opening ${item.title}…`);
 try{const {notes,sounds,...clip}=await DoomScenes.clip(item,{media:async(path,blob)=>{const key=item.name+'/'+path;if(!sceneMedia.has(key)){const b=await blob(),m=await upload(new File([b],key.replace(/\//g,'-'),{type:b.type}));media.set(m.id,m);sceneMedia.set(key,m.id);}return sceneMedia.get(key);}});
  const main=!item.clear&&Math.abs(clip.width/clip.height-project.canvas.width/project.canvas.height)<.02,start=at.start??(main?onTrack('v1').reduce((x,k)=>Math.max(x,end(k)),0):time),c={...clip,id:uid(),start,x:.5,y:.5,scale:1,opacity:1,fadeIn:0,fadeOut:0,track:'v1'};if(!main)c.track=freeLayer(c);
  mutate(()=>{project.clips.push(c);for(const s of sounds)project.clips.push({...s,id:uid(),start:start+s.start});selected=c.id;});time=start+Math.min(1,c.duration/2);draw();renderTimeline();
  toast(`${item.title} is on the timeline. Change its words and colours on the right.`);return c.id;}catch(e){toast(e.message);}finally{status('');}}
$('sceneFind').oninput=()=>{sceneShown=24;renderScenes();};$('sceneMore').onclick=()=>{sceneShown+=48;renderScenes();};
$('sceneKinds').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;sceneKind=b.dataset.kind;sceneShown=24;$('sceneKinds').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));renderScenes();});
$('sceneGrid').addEventListener('click',e=>{const b=e.target.closest('[data-scene]');if(b)addScene(b.dataset.scene);});
const thumbs3d=new Map();
async function render3dLibrary(){const L=S3(),grid=$('threeGrid');if(!L){grid.innerHTML='<div class="vempty">Loading the 3D library…</div>';return;}
 const shapes=L.maker.OBJECTS.filter(o=>!['picture','model','logo'].includes(o.id)).map((o,i)=>({id:'made:'+o.id,label:o.label,made:{shape:o.id,color:['#ff914d','#5b8cff','#36c58b','#ffc24b','#e8587a'][i%5],...(o.id==='text'?{text:'Text'}:{})}})),cards=[...shapes,...L.PRESETS];
 grid.innerHTML=cards.map(p=>`<button class="v3dcard" data-preset="${p.id}" title="Add ${esc(p.label)}"><span class="pv">${thumbs3d.has(p.id)?`<img src="${thumbs3d.get(p.id)}" alt="">`:'<i></i>'}</span><span>${esc(p.label)}</span></button>`).join('');
 for(const p of cards){if(thumbs3d.has(p.id))continue;try{const params=p.needsScreen?{screen:'doom_studio_logo.png'}:{};thumbs3d.set(p.id,await L.stillPng(p.made?L.specFor('made',p.made):L.specFor(p.id,params),260,{supersample:1}));const el=grid.querySelector(`[data-preset="${p.id}"] .pv`);if(el)el.innerHTML=`<img src="${thumbs3d.get(p.id)}" alt="">`;}catch(e){const el=grid.querySelector(`[data-preset="${p.id}"] .pv`);if(el)el.textContent='3D unavailable';}}}
$('compExamples')?.addEventListener('click',e=>{const b=e.target.closest('[data-comp]');if(b)addComposition(b.dataset.comp);});
$('threeGrid').addEventListener('click',e=>{const b=e.target.closest('.v3dcard');if(!b)return;const [id,shape]=b.dataset.preset.split(':');if(!shape)return addModel(id);const L=S3(),i=L.maker.OBJECTS.filter(o=>!['picture','model','logo'].includes(o.id)).findIndex(o=>o.id===shape);addModel('made',{shape,color:['#ff914d','#5b8cff','#36c58b','#ffc24b','#e8587a'][i%5],...(shape==='text'?{text:'Text'}:{})});});
/** An HTML folder becomes a new project: its pages as one clip that plays them, its sounds on the audio tracks. */
async function openHyperframes(list){const H=window.DoomFromHyperframes,files={},real={};for(const f of list){const path=f.webkitRelativePath.split('/').slice(1).join('/');if(/(^|\/)(\.|node_modules\/)/.test(path))continue;real[path]=f;files[path]=/\.(html|js|mjs|css)$/i.test(path)?await f.text():null;}
 const want=H.needs(files),made={},data={},mime={ttf:'font/ttf',otf:'font/otf',woff:'font/woff',woff2:'font/woff2',svg:'image/svg+xml',gif:'image/gif',avif:'image/avif',json:'application/json',csv:'text/csv',txt:'text/plain',wasm:'application/wasm',glb:'model/gltf-binary'};
 for(const p of want.data)data[p]=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(`data:${mime[p.split('.').pop().toLowerCase()]||'application/octet-stream'};base64,`+r.result.split(',')[1]);r.onerror=()=>no(r.error);r.readAsDataURL(real[p]);});
 for(const p of want.media){const m=await upload(real[p]);media.set(m.id,m);made[p]=m.id;}status('');
 const {notes,...raw}=H.convert(files,{media:made,data,name:(list[0].webkitRelativePath.split('/')[0]||'HTML film').slice(0,80)}),p=StudioVideoProject.clean(raw,{media,FX,TR,S3:await three(),textDefaults:TEXT_DEFAULTS,VT,uid});
 renderLibrary();loadProject(p);$('projectName').value=project.name;time=0;applyCanvas();toast(notes.length?notes.join(' '):'HTML project opened. Undo brings your last one back.');}
if($('hfOpen')){$('hfOpen').onclick=()=>$('hfFolder').click();$('hfFolder').onchange=async e=>{const list=[...e.target.files];e.target.value='';if(!list.length)return;$('hfOpen').disabled=true;try{await openHyperframes(list);}catch(err){status('');toast(err.message);}$('hfOpen').disabled=false;};}
window.addEventListener('doom3d-ready',()=>{renderTimeline();renderInspector();draw();if(!document.querySelector('[data-panel=three]').hidden)render3dLibrary();if(!document.querySelector('[data-panel=atmo]').hidden)renderAtmospheres();});
function drawText(g,c,lt=null){VT.draw(g,c,lt,{W:W(),H:H(),FX,box:b=>bboxes.set(c.id,b)});}
/** A picture, or a video shown small on top of the main one. */
function drawGraphic(g,c){let im,nw,nh;if(c.kind==='video'){im=players.get(c.id);if(!im||im.readyState<2)return;nw=im.videoWidth;nh=im.videoHeight;}else{im=image(c.media);if(!im.complete||!im.naturalWidth)return;nw=im.naturalWidth;nh=im.naturalHeight;}
 const k=cropOf(c,nw,nh),w=c.scale*W(),h=w*k.h/k.w,x=c.x*W()-w/2,y=c.y*H()-h/2;bboxes.set(c.id,{x,y,w,h});
 g.save();g.globalAlpha*=c.opacity??1;g.translate(x+w/2,y+h/2);steer(g,c);if(c.shadow){g.shadowColor='rgba(0,0,0,.5)';g.shadowBlur=40;g.shadowOffsetY=14;}
 if(c.radius>0){g.beginPath();g.roundRect(-w/2,-h/2,w,h,Math.min(c.radius,w/2,h/2));if(c.shadow){g.fillStyle='rgba(0,0,0,.001)';g.fill();g.shadowColor='transparent';}g.clip();}
 g.drawImage(im,k.x,k.y,k.w,k.h,-w/2,-h/2,w,h);g.restore();}

// ------------------------------------------------------------------ playback
function setTime(t){time=clamp(t,0,Math.max(total(),0));if((byId(selected)?.keys||byId(selected)?.edit&&window.StudioMotion?.ref)&&!playing&&!$('inspector').contains(document.activeElement))renderInspector();if(playing){playT0=time;playStart=performance.now();}syncMedia();draw();}
function play(){if(!total())return toast('Add media to the timeline first.');if(time>=total()-.01)time=0;playing=true;playT0=time;playStart=performance.now();setPlayIcon(true);requestAnimationFrame(tick);}
/** J K L: play back, stop, play forward; press again to go faster. */
function shuttle(dir){if(!dir)return pause();const r=playing&&Math.sign(rate)===dir?clamp(rate*2,-8,8):dir;if(playing){playT0=time;playStart=performance.now();rate=r;}else{if(r<0&&time<=0)return;play();rate=r;}toast(r===1?'Playing':`${r}×`);}
function pause(){playing=false;rate=1;setPlayIcon(false);syncMedia();draw();}
function tick(){if(!playing)return;time=playT0+(performance.now()-playStart)/1000*rate;if(time>=total()||time<0){time=clamp(time,0,total());pause();return;}syncMedia();draw();followPlayhead();requestAnimationFrame(tick);}
function setPlayIcon(on){const b=$('playBtn');b.classList.toggle('playing',on);b.setAttribute('aria-label',on?'Pause':'Play');b.innerHTML=on?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 4 13 8-13 8z"/></svg>';}
function placePlayhead(){$('playhead').style.left=(time*pps)+'px';}
function followPlayhead(){const sc=$('tlScroll'),x=time*pps;if(x>sc.scrollLeft+sc.clientWidth-40)sc.scrollLeft=x-60;}

// ------------------------------------------------------------------ clip operations
function aspectFit(m){if(!m.width||!m.height)return 'cover';const a=m.width/m.height,b=W()/H();return Math.abs(a-b)/b<.08?'cover':'blur';}
function addMedia(m,at={}){if(m.kind==='model')return addComposition('animated-glb',m,at);const base={id:uid(),media:m.id,fadeIn:0,fadeOut:0};let c;
 if(m.kind==='audio'){const tr=at.track||(m.voice?'a2':'a1'),main=onTrack('v1').reduce((x,k)=>Math.max(x,end(k)),0),start=at.start??onTrack(tr).reduce((x,k)=>Math.max(x,end(k)),0);let d=m.duration;if(main>start&&d>main-start&&!m.voice)d=main-start;c={...base,kind:'audio',track:tr,start,duration:d,in:0,volume:tr==='a2'?1:.8,fadeOut:d<m.duration&&tr!=='a2'?1:0,...(tr==='a1'?{duck:.3}:{})};}
 else if(at.track&&trackOf(at.track).type==='overlay'){if(m.kind==='audio')return toast('Audio goes on the Music track.');const vid=m.kind==='video';c={...base,kind:vid?'video':'graphic',...(vid?{pip:true,in:0,volume:1,muted:false}:{}),track:at.track,start:at.start??time,duration:vid?m.duration:4,x:.5,y:.5,scale:.6,opacity:1,radius:0,shadow:false,anim:'none',fadeIn:.25,fadeOut:.25};}
 else{const start=at.start??onTrack('v1').reduce((x,k)=>Math.max(x,end(k)),0);c={...base,kind:m.kind,track:'v1',start,duration:m.kind==='video'?m.duration:4,in:0,fit:aspectFit(m),motion:m.kind==='image'?'zoom-in':'none',volume:1,muted:false};}
 mutate(()=>{project.clips.push(c);selected=c.id;});}
function addText(preset){const c={...TEXT_DEFAULTS,...JSON.parse(JSON.stringify(preset)),id:uid(),kind:'text',track:'o1',start:time,duration:3};delete c.name;
 c.track=freeLayer(c);mutate(()=>{project.clips.push(c);selected=c.id;});loadFonts(c).then(draw);return c;}
function selectedOrUnderPlayhead(){return byId(selected)||onTrack('v1').find(c=>time>c.start&&time<end(c));}
function split(){const c=selectedOrUnderPlayhead();if(!c)return toast('Select a clip or put the playhead over one.');if(time<=c.start+.05||time>=end(c)-.05)return toast('Move the playhead inside the clip to split it.');
 mutate(()=>{const b=StudioCuts.splitAt(project,c,time,uid);if(b)selected=b.id;});}
function duplicate(){const l=picked();if(!l.length)return;const by=Math.max(...l.map(end))-Math.min(...l.map(c=>c.start));mutate(()=>{const made=l.map(c=>({...JSON.parse(JSON.stringify(c)),id:uid(),start:c.start+by}));project.clips.push(...made);also.clear();selected=made[0].id;made.slice(1).forEach(c=>also.add(c.id));});}
let held=null;
function copy(cut=false){const l=picked();if(!l.length)return;held=JSON.stringify(l);toast(`${l.length} clip${l.length>1?'s':''} ${cut?'cut':'copied'}.`);if(cut)remove();}
function paste(){if(!held)return;const l=JSON.parse(held),first=Math.min(...l.map(c=>c.start));mutate(()=>{const made=l.map(c=>({...c,id:uid(),start:c.start-first+time}));project.clips.push(...made);also.clear();selected=made[0].id;made.slice(1).forEach(c=>also.add(c.id));});}
/** Give the selected clips the look of the copied one. */
const STYLE=['look','adj','key','mask','enter','exit','move','camera','tin','tout','blend','mblur','fadeIn','fadeOut','opacity','font','weight','italic','size','color','box','boxColor','boxOpacity','stroke','strokeColor','shadow','spacing','lineHeight','deco','hiColor','hiStyle','hiMotion','typo'];
function pasteStyle(){if(!held||!selected)return toast('Copy a clip first, then select the clips that should look like it.');const s=JSON.parse(held)[0];mutate(()=>{for(const c of picked()){if(c.kind==='text'&&s.kind==='text'&&!s.deco)delete c.deco;for(const k of STYLE)if(k in s&&(k!=='deco'||c.kind==='text'))c[k]=Math.min(s[k],/^fade/.test(k)?c.duration:Infinity)||s[k];}});}
function remove(){const l=new Set(picked().map(c=>c.id));if(!l.size)return;mutate(()=>{project.clips=project.clips.filter(c=>!l.has(c.id));selected=null;also.clear();});}
function closeGaps(){mutate(()=>{let t=0;for(const c of onTrack('v1')){c.start=t;t=end(c);}});}

// ------------------------------------------------------------------ library UI
function renderLibrary(){const grid=$('mediaGrid'),items=[...media.values()].filter(m=>mediaFilter==='all'||m.kind===mediaFilter);
 grid.innerHTML=items.length?items.map(m=>{const thumb=m.kind==='video'&&m.thumb?`${API}/thumb/${m.id}`:m.kind==='image'?`${API}/file/${m.id}`:'';
  return `<div class="vcard" draggable="true" data-id="${esc(m.id)}" title="${esc(m.name)}"><div class="thumb" style="${thumb?`background-image:url('${thumb}')`:''}">${thumb?'':m.kind==='audio'?'♪':'▣'}</div><span class="kind">${esc(m.kind)}</span><div class="meta"><b>${esc(m.name)}</b><span>${m.kind==='image'?`${m.width}×${m.height}`:fmt(m.duration)}</span></div><button class="add" data-act="add" title="Add to timeline" aria-label="Add ${esc(m.name)} to timeline">＋</button><button class="del" data-act="del" title="Delete from library" aria-label="Delete ${esc(m.name)}">✕</button></div>`;}).join(''):`<div class="vempty">${media.size?'Nothing of this type yet.':'No media yet.<br>Upload clips, music or images — or use <b>Send to Video</b> in the poster editor.'}</div>`;}
$('mediaGrid').addEventListener('click',async e=>{const card=e.target.closest('.vcard');if(!card)return;const m=media.get(card.dataset.id),act=e.target.dataset.act;if(!m)return;
 if(act==='del'){if(project.clips.some(function uses(c){return c.media===m.id||Object.values(c.assets||{}).includes(m.id)||c.children?.some(uses);}))return toast('This file is used on the timeline. Remove those clips first.');if(e.target.dataset.armed!=='1'){e.target.dataset.armed='1';e.target.textContent='Click again to start over';setTimeout(()=>{e.target.dataset.armed='';e.target.textContent='✕';},2500);return;}
  try{await api('/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id})});media.delete(m.id);renderLibrary();}catch(err){toast(err.message);}return;}
 addMedia(m);});
$('mediaGrid').addEventListener('dragstart',e=>{const card=e.target.closest('.vcard');if(card){e.dataTransfer.setData('text/doom-media',card.dataset.id);e.dataTransfer.effectAllowed='copy';}});
document.querySelector('.vfilter').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;mediaFilter=b.dataset.filter;document.querySelectorAll('.vfilter button').forEach(x=>x.classList.toggle('on',x===b));renderLibrary();});
$('uploadInput').addEventListener('change',e=>{uploadFiles([...e.target.files]);e.target.value='';});
const dz=$('dropZone');['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();dz.classList.add('over');}}));['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,()=>dz.classList.remove('over')));
dz.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();uploadFiles([...e.dataTransfer.files]);});
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
window.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();uploadFiles([...e.dataTransfer.files],{addToTimeline:true});}});
document.querySelector('.vtabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;document.querySelectorAll('.vtabs button').forEach(x=>x.setAttribute('aria-selected',x===b?'true':'false'));document.querySelectorAll('.vpanel').forEach(p=>p.hidden=p.dataset.panel!==b.dataset.tab);if(b.dataset.tab==='exports')renderExports();if(b.dataset.tab==='three')render3dLibrary();if(b.dataset.tab==='atmo')renderAtmospheres();if(b.dataset.tab==='scenes')renderScenes();});
async function renderExports(){const box=$('exportList');try{const {exports}=await api('/exports');box.innerHTML=exports.length?exports.map(x=>`<div class="vexport"><b>${esc(x.file)}</b><span>${bytes(x.size)} · ${new Date(x.created*1000).toLocaleString()}</span><span><a href="${API}/download/${encodeURIComponent(x.file)}" target="_blank" rel="noopener">Play</a> · <a href="${API}/download/${encodeURIComponent(x.file)}?dl=1">Download</a>${x.project?` · <a href="#" data-open="${esc(x.file)}">Open in the editor</a>`:''}</span></div>`).join(''):'<div class="vempty">No exports yet.</div>';}catch(e){box.innerHTML=`<div class="vempty">${esc(e.message)}</div>`;}}

$('exportList').addEventListener('click',async e=>{const a=e.target.closest('[data-open]');if(!a)return;e.preventDefault();try{const p=await api('/project/'+encodeURIComponent(a.dataset.open));await refreshMedia();loadProject(p);$('projectName').value=project.name;time=0;applyCanvas();toast('Project opened. Undo brings your last one back.');}catch(err){toast(err.message);}});

// ------------------------------------------------------------------ timeline UI
function renderTimeline(){const says=$('doomSays');if(says)says.hidden=project.clips.length>0;const span=Math.max(total()+8,30),width=span*pps;$('tlInner').style.width=width+'px';
 const steps=[.5,1,2,5,10,15,30,60,120],step=steps.find(s=>s*pps>=70)||120,minor=step/(step>=5?5:2);let ticks='';
 for(let t=0;t<=span;t+=minor){const major=Math.abs(t/step-Math.round(t/step))<1e-6;ticks+=major?`<div class="vtick" style="left:${t*pps}px">${fmt(t).replace(/\.00$/,'')}</div>`:`<div class="vtick minor" style="left:${t*pps}px"></div>`;}
 $('ruler').innerHTML=ticks+(project.range?`<div class="vrange" style="left:${project.range.in*pps}px;width:${Math.max(2,(project.range.out-project.range.in)*pps)}px"></div>`:'')+(project.markers||[]).map(t=>`<div class="vmark" style="left:${t*pps}px"></div>`).join('');
 $('trackHeads').innerHTML=TRACKS.map(t=>`<div class="vhead${off(t.id)?' off':''}"><i style="background:${t.color}"></i><span>${esc(t.label)}</span><button data-track="${t.id}" data-flag="off" aria-pressed="${off(t.id)}" title="${t.type==='audio'?'Mute':'Hide'} this track" aria-label="${t.type==='audio'?'Mute':'Hide'} ${esc(t.label)}">${t.type==='audio'?'<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6"/></svg>':'<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'}</button><button data-track="${t.id}" data-flag="lock" aria-pressed="${locked(t.id)}" title="Lock this track" aria-label="Lock ${esc(t.label)}"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></button></div>`).join('');
 $('tracks').innerHTML=TRACKS.map(t=>`<div class="vtrack" data-track="${t.id}">${onTrack(t.id).map(clipHtml).join('')}</div>`).join('');
 placePlayhead();window.StudioVideoPanels?.strips?.();}
function clipHtml(c){const m=media.get(c.media),thumb=c.kind==='video'&&m?.thumb?`background-image:url('${API}/thumb/${c.media}')`:c.kind==='image'&&m?`background-image:url('${API}/file/${c.media}')`:'';
 return `<div class="vclip ${c.kind}${c.id===selected||also.has(c.id)?' sel':''}${locked(c.track)?' locked':''}" data-id="${c.id}" style="left:${c.start*pps}px;width:${Math.max(4,c.duration*pps)}px;${thumb}" title="${esc(label(c))} · ${c.duration.toFixed(2)}s">${hasSource(c)&&m?'<canvas class="vstrip"></canvas>':''}<span class="fi" style="width:${(c.fadeIn||0)*pps}px"></span><span class="fo" style="width:${(c.fadeOut||0)*pps}px"></span><span class="lbl">${esc(label(c))}</span>${c.trans?`<span class="vtr" style="width:${transD(c)*pps}px" title="${esc(TR.get(c.trans.id)?.name||'')}"></span>`:''}${spd(c)!==1?`<span class="vsp">${+spd(c).toFixed(2)}×</span>`:''}${keyTimes(c).map(t=>`<span class="vkf" style="left:${t*pps}px"></span>`).join('')}<span class="h l"></span><span class="h r"></span></div>`;}
const keyTimes=c=>[...new Set(Object.values(c.keys||{}).flat().map(k=>k.t))];
$('trackHeads').addEventListener('click',e=>{const b=e.target.closest('[data-flag]');if(!b)return;const {track,flag}=b.dataset;mutate(()=>{const t={...project.tracks},k={...t[track]};k[flag]?delete k[flag]:k[flag]=true;t[track]=k;project.tracks=t;});});
function select(id,keep=false){if(!keep)also.clear();if(selected===id&&!keep){document.querySelectorAll('.vclip').forEach(el=>el.classList.toggle('sel',el.dataset.id===id));return;}selected=id;document.querySelectorAll('.vclip').forEach(el=>el.classList.toggle('sel',el.dataset.id===id||also.has(el.dataset.id)));renderInspector();draw();window.StudioVideoPanels?.paint?.();}
function snapPoints(skip){const pts=[0,time,...(project.markers||[])];for(const c of project.clips)if(c.id!==skip)pts.push(c.start,end(c));return pts;}
function snap(t,skip){if(!$('snapToggle').checked)return t;const tol=8/pps;let best=t,d=tol;for(const p of snapPoints(skip)){const dd=Math.abs(p-t);if(dd<d){d=dd;best=p;}}return best;}
$('tracks').addEventListener('pointerdown',e=>{if(e.button!==0)return;const el=e.target.closest('.vclip');if(!el){select(null);return;}const c=byId(el.dataset.id);if(locked(c.track))return toast('This track is locked.');
 if(e.ctrlKey||e.metaKey||e.shiftKey){if(c.id===selected)return;if(also.has(c.id))also.delete(c.id);else if(selected){also.add(c.id);}else selected=c.id;select(selected,true);return;}
 if(!also.has(c.id))select(c.id);
 const mode=e.target.classList.contains('h')?(e.target.classList.contains('l')?'trim-l':'trim-r'):'move';drag={mode,id:c.id,x0:e.clientX,orig:{start:c.start,duration:c.duration,in:c.in||0,track:c.track,offset:c.offset||0},group:mode==='move'&&also.size?picked().map(k=>[k,k.start]):null,snap:snapshot()};e.preventDefault();});
window.addEventListener('pointermove',e=>{if(!drag)return;if(drag.mode==='scrub'){scrubTo(e);return;}if(drag.mode==='stage'){stageMove(e);return;}
 const c=byId(drag.id),o=drag.orig,dx=(e.clientX-drag.x0)/pps;if(!c)return;
 if(drag.group){const by=Math.max(snap(o.start+dx,c.id)-o.start,-Math.min(...drag.group.map(g=>g[1])));for(const [k,s] of drag.group)k.start=s+by;}
 else if(drag.mode==='move'){let s=Math.max(0,o.start+dx);const s1=snap(s,c.id),s2=snap(s+c.duration,c.id)-c.duration;s=Math.abs(s1-s)<=Math.abs(s2-s)?s1:s2;c.start=Math.max(0,s);
  const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('.vtrack');if(row&&row.dataset.track!==c.track&&trackOf(row.dataset.track).type===(c.pip?'overlay':TRACK_FOR[c.kind]))c.track=row.dataset.track;}
 else if(drag.mode==='trim-l'){let s=snap(o.start+dx,c.id);const minS=hasSource(c)?o.start-o.in/spd(c):c.kind==='composition'?o.start-o.offset:0;s=clamp(s,Math.max(0,minS),o.start+o.duration-.1);c.start=s;c.duration=o.duration-(s-o.start);if(hasSource(c))c.in=o.in+(s-o.start)*spd(c);if(c.kind==='composition'){c.sourceDuration??=o.duration;c.offset=Math.max(0,o.offset+s-o.start);}}
 else{let e2=snap(o.start+o.duration+dx,c.id);let d=Math.max(.1,e2-c.start);if(hasSource(c))d=Math.min(d,room(c));c.duration=d;}
 c.fadeIn=Math.min(c.fadeIn||0,c.duration);c.fadeOut=Math.min(c.fadeOut||0,c.duration);
 renderTimeline();syncMedia();draw();});
window.addEventListener('pointerup',()=>{if(!drag)return;const d=drag;drag=null;if(d.snap&&d.snap!==snapshot()){pushHistory(d.snap);changed();}});
function scrubTo(e){const r=$('ruler').getBoundingClientRect();setTime((e.clientX-r.left)/pps);}
$('ruler').addEventListener('pointerdown',e=>{drag={mode:'scrub'};if(playing)pause();scrubTo(e);});
$('tracks').addEventListener('dragover',e=>{const row=e.target.closest('.vtrack');if(!row||!e.dataTransfer.types.includes('text/doom-media'))return;e.preventDefault();document.querySelectorAll('.vtrack.drop').forEach(x=>x!==row&&x.classList.remove('drop'));row.classList.add('drop');});
$('tracks').addEventListener('dragleave',e=>{const row=e.target.closest('.vtrack');if(row&&!row.contains(e.relatedTarget))row.classList.remove('drop');});
$('tracks').addEventListener('drop',e=>{const row=e.target.closest('.vtrack');document.querySelectorAll('.vtrack.drop').forEach(x=>x.classList.remove('drop'));const id=e.dataTransfer.getData('text/doom-media');if(!row||!id)return;e.preventDefault();e.stopPropagation();const m=media.get(id);if(!m)return;
 const r=row.getBoundingClientRect(),start=Math.max(0,snap((e.clientX-r.left)/pps)),tt=trackOf(row.dataset.track).type;
 if(m.kind==='audio'&&tt!=='audio')return toast('Drop audio on the Music track.');if(m.kind==='video'&&tt==='audio')return toast('Use Detach sound in Tools to take the sound out of a video.');if(tt==='audio'&&m.kind!=='audio'&&!m.hasAudio)return toast('That file has no sound.');
 addMedia(m,{track:row.dataset.track,start});});
$('zoomRange').addEventListener('input',e=>{const sc=$('tlScroll'),center=(sc.scrollLeft+sc.clientWidth/2)/pps;pps=+e.target.value;renderTimeline();sc.scrollLeft=center*pps-sc.clientWidth/2;});
$('tlScroll').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();const z=$('zoomRange');z.value=clamp(+z.value*(e.deltaY<0?1.15:.87),8,240);z.dispatchEvent(new Event('input'));},{passive:false});

// ------------------------------------------------------------------ preview interactions
function stagePoint(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W(),y:(e.clientY-r.top)/r.height*H()};}
cv.addEventListener('pointerdown',e=>{if(playing)return;const p=stagePoint(e);const MO=window.StudioMotion;const hits=renderOrder().filter(c=>bboxes.has(c.id)).reverse();
 const hit=hits.find(c=>{const b=bboxes.get(c.id);return p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h;});
 if(MO?.down(e,p,hit&&!locked(hit.track)?hit:null))return;
 if(hit){select(hit.id);const now=live(hit,time-hit.start);drag={mode:'stage',id:hit.id,p0:p,x0:now.x,y0:now.y,snap:snapshot()};cv.setPointerCapture(e.pointerId);}
 else{const under=onTrack('v1').filter(c=>time>=c.start&&time<end(c)).pop();select(under?under.id:null);}});
function stageMove(e){const c=byId(drag.id);if(!c)return;const p=stagePoint(e);let x=drag.x0+(p.x-drag.p0.x)/W(),y=drag.y0+(p.y-drag.p0.y)/H();if(Math.abs(x-.5)<.015)x=.5;if(Math.abs(y-.5)<.012)y=.5;for(const [k,v] of [['x',+clamp(x,-.2,1.2).toFixed(4)],['y',+clamp(y,-.2,1.2).toFixed(4)]])c.keys?.[k]?setKey(c,k,v):c[k]=v;draw();}
cv.addEventListener('pointerup',()=>{if(drag?.mode==='stage'){const d=drag;drag=null;if(d.snap!==snapshot()){pushHistory(d.snap);changed();}}});

// ------------------------------------------------------------------ inspector
const opts=(list,v)=>list.map(o=>{const [val,txt]=Array.isArray(o)?o:[o,o];return `<option value="${esc(val)}"${String(val)===String(v)?' selected':''}>${esc(txt)}</option>`;}).join('');
const row=(lbl,html)=>`<label class="vrow"><span>${lbl}</span>${html}</label>`;
const num=(k,v,step=.1,min=0,max=900)=>`<input type="number" data-k="${k}" data-t="num" value="${+(+v).toFixed(3)}" step="${step}" min="${min}" max="${max}">`;
const diamond=k=>{const c=byId(selected);if(!c||!KEYED.includes(k))return '';const l=c.keys?.[k],on=l?.some(q=>Math.abs(q.t-(time-c.start))<.02);return `<button type="button" class="vkey${l?' has':''}${on?' on':''}" data-act="key:${k}" title="${on?'Remove this keyframe':'Set a keyframe here'}" aria-label="${on?'Remove keyframe':'Set keyframe'} for ${k}"></button>`;};
const range=(k,v,min,max,step,unit='')=>{const c=byId(selected);if(c?.keys?.[k])v=live(c,time-c.start)[k];return `<span class="pair"><input type="range" data-k="${k}" data-t="num" value="${esc(v)}" min="${esc(min)}" max="${esc(max)}" step="${esc(step)}"><output>${(+v).toFixed(step<1?2:0)}${unit}</output>${diamond(k)}</span>`;};
const color=(k,v)=>`<input type="color" data-k="${k}" value="${esc(v)}">`;
const check=(k,v)=>`<input type="checkbox" data-k="${k}" data-t="bool"${v?' checked':''}>`;
const sel=(k,v,list)=>`<select data-k="${k}">${opts(list,v)}</select>`;
function renderInspector(){const box=$('inspector'),c=byId(selected);$('selectionType').textContent=c?KIND_NAME[c.kind]:'Nothing selected';
 if(!c){const pc=project.canvas,preset=PRESETS.find(p=>p.width===pc.width&&p.height===pc.height)?.id||'custom';
  box.innerHTML=`<h3>Project</h3><div class="vsec"><b>Format</b>${row('Size',`<select data-proj="preset">${opts([...PRESETS.map(p=>[p.id,p.label]),...(preset==='custom'?[['custom',`Custom ${pc.width}×${pc.height}`]]:[])],preset)}</select>`)}${row('Background',`<input type="color" data-proj="background" value="${esc(pc.background)}">`)}${row('Frame rate',`<select data-proj="fps">${opts([[24,'24 fps'],[25,'25 fps'],[30,'30 fps'],[60,'60 fps']],pc.fps)}</select>`)}</div>
  <div class="vsec"><b>Summary</b><div class="vnote">${pc.width}×${pc.height} · ${fmt(total())} · ${project.clips.length} clip${project.clips.length===1?'':'s'}</div></div>
  <div class="vsec"><b>Shortcuts</b><div class="vkeys">${[['Space','Play / pause'],['S','Split at playhead'],['Del','Delete clip'],['Ctrl D','Duplicate'],['Ctrl Z','Undo (Shift: redo)'],['← →','One frame (Shift: 1 s)'],['J K L','Play back, stop, play'],['I O','Mark a part'],['M','Place a marker'],['Q W','Cut left, cut right'],['Ctrl C V','Copy, paste (Shift V: only the look)'],['Ctrl click','Select several'],['Ctrl wheel','Zoom timeline']].map(([k,v])=>`<div><kbd>${k}</kbd>${v}</div>`).join('')}</div><div class="vnote">Drag text, graphics and 3D components on the preview to move them.</div></div>`;return;}
 const m=media.get(c.media);let h=`<h3><i style="background:${KIND_COLOR[c.kind]}"></i>${esc(c.kind==='model3d'||c.kind==='composition'||c.kind==='atmosphere'||c.kind==='adjust'?label(c):KIND_NAME[c.kind])}</h3>`;
 if(c.kind!=='text'&&c.kind!=='model3d'&&c.kind!=='atmosphere'&&c.kind!=='adjust'&&c.kind!=='composition')h+=`<div class="vnote">${esc(m?.name||'Missing media — upload it again')}${m&&m.duration?` · source ${fmt(m.duration)}`:''}${c.loop?' · repeats':''}${c.fx?` · effects in the MP4: ${esc(c.fx.map(e=>e.type).join(', '))}`:''}</div>`;
 if(c.kind==='composition')h+=window.StudioMotion?.inspector(c)||'';
 h+=`<div class="vsec"><b>Timing</b>${row('Start (s)',num('start',c.start))}${row('Duration (s)',num('duration',c.duration,.1,.1))}${hasSource(c)?row('Source in (s)',num('in',c.in,.1,0,m?.duration||900)):''}${row('Fade in',range('fadeIn',c.fadeIn||0,0,3,.05,'s'))}${row('Fade out',range('fadeOut',c.fadeOut||0,0,3,.05,'s'))}</div>`;
 if((c.kind==='video'||c.kind==='image')&&!c.pip)h+=`<div class="vsec"><b>Frame</b>${row('Fit',sel('fit',c.fit,[['cover','Fill (crop)'],['contain','Fit (bars)'],['blur','Fit + blurred fill']]))}${row('Motion',sel('motion',c.motion||'none',[['none','None'],['zoom-in','Slow zoom in'],['zoom-out','Slow zoom out']]))}</div>`;
 if(c.kind==='video'||c.kind==='audio')h+=`<div class="vsec"><b>Audio</b>${row('Volume',range('volume',c.volume??1,0,2,.05))}${c.kind==='video'?row('Mute',check('muted',c.muted)):''}<div class="vnote">${m&&!m.hasAudio?'This file has no audio track. ':''}Volume above 1.00 is applied in the export; the preview plays at most 1.00.</div></div>`;
 if(c.kind==='text')h+=`<div class="vsec"><b>Text</b><textarea data-k="text" aria-label="Text">${esc(c.text)}</textarea>${row('Font',sel('font',c.font,FONTS))}${row('Weight',sel('weight',c.weight,[300,400,500,600,700,800,900]))}${row('Italic',check('italic',c.italic))}${row('Size',range('size',c.size,16,320,1,'px'))}${row('Colour',color('color',c.color))}${row('Align',sel('align',c.align||'center',['left','center','right']))}${row('Wrap width',range('width',c.width,.15,1,.01))}${row('Letter spacing',range('spacing',c.spacing||0,-8,40,1,'px'))}${row('Line height',range('lineHeight',c.lineHeight||1.15,.8,2,.05))}</div>
  <div class="vsec"><b>Style</b>${row('Background',sel('box',c.box||'none',[['none','None'],['solid','Box'],['pill','Pill'],['highlight','Highlight lines']]))}${c.box&&c.box!=='none'?row('Box colour',color('boxColor',c.boxColor))+row('Box opacity',range('boxOpacity',c.boxOpacity??1,0,1,.05)):''}${row('Outline',range('stroke',c.stroke||0,0,14,1,'px'))}${c.stroke>0?row('Outline colour',color('strokeColor',c.strokeColor)):''}${row('Shadow',check('shadow',c.shadow))}</div>`;
 if(c.kind==='graphic'||c.pip)h+=`<div class="vsec"><b>${c.pip?'Small video':'Graphic'}</b>${row('Scale',range('scale',c.scale,.05,1.6,.01))}${row('Opacity',range('opacity',c.opacity??1,0,1,.05))}${row('Corner radius',range('radius',c.radius||0,0,300,2,'px'))}${row('Shadow',check('shadow',c.shadow))}</div>`;
 if(c.kind==='atmosphere')h+=atmosphereInspector(c);
 if(c.kind==='model3d')h+=model3dInspector(c);
 if(c.kind==='composition')h+=compositionInspector(c);
 if(c.kind==='text'||c.kind==='graphic'||c.kind==='model3d'||c.pip)h+=`<div class="vsec"><b>Position &amp; motion</b>${row('X',range('x',c.x,0,1,.005))}${row('Y',range('y',c.y,0,1,.005))}${c.kind==='model3d'?row('Scale',range('scale',c.scale,.1,1.6,.01))+row('Entrance',sel('entrance',c.entrance||'none',S3()?.ENTRANCES||[['none','None']]))+row('Motion',sel('loop',c.loop||'none',S3()?.LOOPS||[['none','Still']])):row('Entrance',sel('anim',c.anim||'none',[['none','Fade only'],['slide-up','Slide up'],['slide-left','Slide in from right']]))}<div class="vbtns"><button data-act="centerx">Centre horizontally</button><button data-act="centery">Centre vertically</button></div></div>`;
 h+=window.StudioVideoPanels?.inspector?.(c)||'';
 h+=`<div class="vsec"><div class="vbtns"><button data-act="split">✂ Split</button><button data-act="dup">⧉ Duplicate</button><button data-act="del">🗑 Delete</button></div></div>`;
 box.innerHTML=h;}
function model3dInspector(c){const L=S3();if(!L)return '<div class="vnote">Loading the 3D library…</div>';const p=L.preset(c.preset),spec=L.specFor(c.preset,{});const defs=L.PARAMS[spec.builder]||[];if(!defs.length)return '';
 const val=k=>c.params?.[k]??spec[k];const images=[...media.values()].filter(m=>m.kind==='image');
 return `<div class="vsec"><b>Component</b>${defs.map(([k,lbl,type,o={}])=>{const v=val(k);const key='param.'+k;
  if(type==='text')return row(lbl,`<input data-k="${key}" value="${esc(v??'')}">`);
  if(type==='color')return row(lbl,`<input type="color" data-k="${key}" value="${esc(v||'#ffffff')}">`);
  if(type==='range')return row(lbl,range(key,v??o.min,o.min,o.max,o.step));
  if(type==='gradient')return row(lbl,sel(key,v||'',[['','—'],...L.GRADIENT_NAMES]));
  if(type==='select')return row(lbl,sel(key,v??'',o.options));
  if(type==='numbers')return row(lbl,`<input data-k="${key}" data-t="numbers" value="${esc((v||[]).join(', '))}">`);
  if(type==='media')return row(lbl,images.length?sel(key,v||'',images.map(m=>[m.id,m.name])):'<span class="vnote">Upload an image first</span>');return '';}).join('')}<div class="vnote">${esc(p?.label||'')} · from the Doom 3D library. Rendered frame by frame on export.</div></div>`;}
function readField(el){if(el.dataset.t==='numbers'){const nums=el.value.split(/[ ,;]+/).map(Number).filter(Number.isFinite);return nums.length?nums.slice(0,40):null;}if(el.dataset.t==='bool')return el.checked;if(el.dataset.t==='num'){const v=parseFloat(el.value);return Number.isFinite(v)?v:null;}if(el.dataset.k==='weight')return +el.value;return el.value;}
function applyField(c,k,v){if(v===null)return;if(k.startsWith('mo.')){window.StudioMotion?.field(c,k.slice(3),v);return;}if(k==='lut.id'){if(v)c.lut={id:v,amount:c.lut?.amount??1};else delete c.lut;return;}if(c.keys?.[k]&&typeof v==='number')return setKey(c,k,v);
 if(c.kind==='composition'&&k.startsWith('child.')){
  const [,path,key,param]=k.split('.');
  const child=path.split('/').reduce((p,id)=>p.children.find(x=>x.id===id),c);
  if(key==='param')return applyField(child,'param.'+param,v);
  child[key]=key==='duration'?clamp(v,.001,900):key==='start'?clamp(v,0,900):v;
  return;
 }
 if(c.kind==='composition'&&(k==='in'||k==='loop')){c[k]=Math.max(0,v);if(!c[k])delete c[k];return;}if(c.kind==='composition'&&k==='compSpeed'){c.speed=clamp(v,.1,8);return;}
 if(k.startsWith('param.')){if(c.kind==='composition'&&Array.isArray(v)&&v.length!==3)return;c.params={...(c.params||{}),[k.slice(6)]:v};return;}
 if(k.startsWith('atmo.')){const A=Atmo(),q=JSON.parse(JSON.stringify(c.params)),ks=k.slice(5).split('.'),last=ks.pop();ks.reduce((o,x)=>o[x],q)[last]=v;c.params=A.clean(q);return;}
 if(k==='start')c.start=Math.max(0,v);
 else if(k==='duration'){let d=Math.max(.1,v);if(hasSource(c))d=Math.min(d,room(c));c.duration=d;}
 else if(k==='in'){const sd=srcDur(c);c.in=clamp(v,0,sd-.1);c.duration=Math.min(c.duration,room(c));}
 else if(k==='speed'){const was=c.duration*spd(c);c.speed=clamp(v,.1,8);c.duration=Math.max(.05,was/c.speed);c.fadeIn=Math.min(c.fadeIn||0,c.duration);c.fadeOut=Math.min(c.fadeOut||0,c.duration);}
 else if(k.includes('.')){const ks=k.split('.'),last=ks.pop(),o=ks.reduce((q,x)=>q[x]={...(q[x]||{})},c);o[last]=v;}
 else if(k==='fadeIn'||k==='fadeOut')c[k]=Math.min(v,c.duration);
 else c[k]=v;}
$('inspector').addEventListener('focusin',e=>{if(e.target.matches('[data-k]'))editSnap=snapshot();});
$('inspector').addEventListener('pointerdown',e=>{if(e.target.matches('[data-k]'))editSnap=snapshot();});
$('inspector').addEventListener('input',e=>{const el=e.target,c=byId(selected);if(!el.dataset.k||!c)return;if(!editSnap)editSnap=snapshot();applyField(c,el.dataset.k,readField(el));const out=el.parentElement.querySelector('output');if(out){const step=+el.step||1;out.textContent=(+el.value).toFixed(step<1?2:0)+(out.textContent.match(/[a-z]+$/)?.[0]||'');}
 if(/^(font|weight|italic|text)$|^deco\.sub/.test(el.dataset.k))loadFonts(c).then(draw);scheduleSave();renderTimeline();syncMedia();draw();});
$('inspector').addEventListener('change',e=>{const el=e.target;if(el.dataset.proj){mutate(()=>{if(el.dataset.proj==='preset'){const p=PRESETS.find(x=>x.id===el.value);if(p)Object.assign(project.canvas,{preset:p.id,width:p.width,height:p.height});}else if(el.dataset.proj==='fps')project.canvas.fps=+el.value;else project.canvas.background=el.value;});applyCanvas();return;}
 if(!el.dataset.k)return;if(editSnap&&editSnap!==snapshot())pushHistory(editSnap);editSnap=null;
 if(['box','stroke','start','duration','in','speed','keyOn'].includes(el.dataset.k)||el.type==='number')renderInspector();});
$('inspector').addEventListener('click',e=>{const act=e.target.closest('[data-act]')?.dataset.act;if(!act)return;const c=byId(selected);if(window.StudioMotion?.act(act,c))return;if(c&&window.StudioVideoPanels?.act?.(act,c))return;
 if(c&&act.startsWith('comp:')){compAct(c,act.slice(5),e.target);return;}if(act.startsWith('key:'))mutate(()=>toggleKey(c,act.slice(4)));else if(act==='split')split();else if(act==='dup')duplicate();else if(act==='del')remove();else if(c&&act==='centerx')mutate(()=>{c.x=.5;});else if(c&&act==='centery')mutate(()=>{c.y=.5;});});

function compAct(c,a,el){const P=CP();
 if(a==='apply'){
  const source=$('compSource').value,html=$('compHtml').value,css=$('compCss').value;
  try{
   compSaid.clear();
   applyCommands([{op:'set',id:c.id,values:{source,html:html.trim()?html:null,css:css.trim()?css:null}}],{baseRevision:currentRevision()});
  }catch(err){toast(err.message);}
 }
 else if(a==='reload'){compSaid.clear();P?.dispose(c.id);draw();renderInspector();}
 else if(a.startsWith('hide:')){const id=a.slice(5);mutate(()=>{const o={...(c.overrides||{})},k={...(o[id]||{})};if(el.checked)delete k.visible;else k.visible=false;if(Object.keys(k).length)o[id]=k;else delete o[id];if(Object.keys(o).length)c.overrides=o;else delete c.overrides;});draw();}}
// ------------------------------------------------------------------ export
async function overlayPng(c){if(c.kind==='graphic'){const im=image(c.media);if(!im.complete)await new Promise(r=>{im.addEventListener('load',r,{once:true});im.addEventListener('error',r,{once:true});});}
 else await loadFonts(c);const off=document.createElement('canvas');off.width=W();off.height=H();const g=off.getContext('2d');drawOverlay(g,c,0,false);return off.toDataURL('image/png');}
async function modelSequence(c,progress){const L=S3();if(!L)throw Error('The 3D library has not loaded.');if(L.preset(c.preset)?.needsScreen&&!c.params?.screen)throw Error('A device mockup has no screen image.');
 const spec=modelSpec(c);await L.prepare(spec);const b=modelBox(c,spec),w=Math.round(b.w),fps=project.canvas.fps||30,animated=c.loop!=='none'||c.entrance!=='none',frames=animated?Math.max(1,Math.round(c.duration*fps)):1;
 const {id}=await api('/seq',{method:'POST'});
 for(let n=0;n<frames;n++){const canvas=L.renderFrame(spec,{t:n/fps,width:w,entrance:c.entrance,loop:c.loop,supersample:2});const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
  const r=await fetch(`${API}/seq/frame?id=${id}&n=${n}`,{method:'POST',headers:{'Content-Type':'image/png'},body:blob});if(!r.ok){let d=null;try{d=await r.json();}catch(_){}throw Error(d?.error||'Uploading 3D frames failed.');}
  progress?.(`Rendering 3D “${label(c)}” — frame ${n+1} of ${frames}`);}
 draw();return {kind:'sequence',seq:id,frames,start:c.start,duration:c.duration,x:Math.round(b.x),y:Math.round(b.y),fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0};}
// Anything the ffmpeg-only route cannot draw: then the whole video is drawn here, frame by frame, exactly as in the preview.
const FANCY=['ramp','lut','trans','enter','exit','move','camera','mask','look','key','tin','tout','typo','crop','pip','mblur','rot','flipX','flipY','panX','panY'];
const fancy=c=>c.kind==='adjust'||c.kind==='composition'||!!(c.media&&media.get(c.media)?.alpha)||!!c.keys||FANCY.some(k=>c[k])||!!c.words?.length||Object.values(c.adj||{}).some(Boolean)||spd(c)!==1||(c.zoom||1)!==1||(c.blend&&c.blend!=='normal')||((c.opacity??1)!==1&&c.kind!=='graphic');
const soundOf=c=>({media:c.media,start:c.start,duration:c.duration,in:c.in||0,volume:c.volume??1,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0,speed:spd(c),...(c.gain?.length?{gain:c.gain}:{}),...(c.loop?{loop:true}:{}),...(c.fx?{fx:c.fx}:{}),...(dips(c).length?{duck:dips(c).map(([a,b])=>[Math.max(0,a),Math.max(0,b)]),duckTo:c.duck}:{})});
const heard=c=>hasSource(c)&&!c.muted&&!c.ramp&&(c.volume??1)>0&&!off(c.track)&&media.get(c.media)?.hasAudio;
/** Wait for a video; the events say when to look, the timer looks in case an event came and went during a seek. */
const until=(el,ok,ms=8000)=>new Promise((go,no)=>{const evs=['loadeddata','canplay','seeked','error'];let t,look;const end=e=>{clearTimeout(t);clearInterval(look);evs.forEach(x=>el.removeEventListener(x,check));e?no(Error(e)):go();},check=()=>{if(el.error)end('A video could not be read.');else if(ok())end();};
 if(!el.error&&ok())return go();t=setTimeout(()=>end('A video did not answer in time. Try the export again.'),ms);look=setInterval(check,40);evs.forEach(x=>el.addEventListener(x,check));});
/** Put every picture that shows at `time` on exactly the right frame. */
async function settle(){const wait=[];for(const c of renderOrder()){if(c.kind!=='video')continue;const lt=time-c.start;if(lt<0||lt>=c.duration+(lt>=c.duration?tail(c):0))continue;const el=player(c),want=Math.max(0,srcTime(c,lt)+.001);el.pause();
  wait.push((async()=>{await until(el,()=>el.readyState>=2,30000);if(Math.abs(el.currentTime-want)>.002){el.currentTime=want;}await until(el,()=>!el.seeking&&el.readyState>=2);})());}wait.push(compositionFrames());await Promise.all(wait);}
async function ready(){for(const c of project.clips){if(c.media&&!media.has(c.media))throw Error(`"${label(c)}" is missing from the media library.`);if(c.kind==='text')await loadFonts(c);
  else if(c.kind==='image'||c.kind==='graphic'){const im=image(c.media);if(!im.complete)await new Promise(q=>{im.addEventListener('load',q,{once:true});im.addEventListener('error',q,{once:true});});if(!im.naturalWidth)throw Error(`"${label(c)}" could not be read.`);}
  else if(c.kind==='model3d'){const L=S3();if(!L)throw Error('The 3D library has not loaded.');if(L.preset(c.preset)?.needsScreen&&!c.params?.screen)throw Error('A device mockup has no screen image.');await L.prepare(modelSpec(c));}
  else if(c.kind==='atmosphere'&&!Atmo())throw Error('The backgrounds have not loaded.');
  else if(c.kind==='composition'){if(!CP())throw Error('The composition runtime has not loaded.');}}}
/** The canvas as NV12 in BT.709 TV range, which every player reads the same way. Left to itself, a graphics chip may write full range. */
function toNV12(w,h){const c=document.createElement('canvas'),S=4*Math.ceil(w/4);c.width=S/4;c.height=h;const g=c.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});if(!g)return null;
 const make=main=>{const p=g.createProgram();for(const [t,s] of [[g.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0,1);}'],[g.FRAGMENT_SHADER,`#version 300 es\nprecision highp float;uniform sampler2D s;out vec4 o;const ivec2 M=ivec2(${w-1},${h-1});vec3 px(int x,int y){return texelFetch(s,min(ivec2(x,y),M),0).rgb;}\n${main}`]]){const q=g.createShader(t);g.shaderSource(q,s);g.compileShader(q);if(!g.getShaderParameter(q,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(q));g.attachShader(p,q);}g.linkProgram(p);return p;};
 const Y=make('float y(int x,int r){return (16.+219.*dot(px(x,r),vec3(.2126,.7152,.0722)))/255.;}void main(){ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x*4;o=vec4(y(x,p.y),y(x+1,p.y),y(x+2,p.y),y(x+3,p.y));}');
 const UV=make('vec2 k(int x,int y){vec3 c=(px(x,y)+px(x+1,y)+px(x,y+1)+px(x+1,y+1))/4.;float l=dot(c,vec3(.2126,.7152,.0722));return (128.+224.*vec2((c.b-l)/1.8556,(c.r-l)/1.5748))/255.;}void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=vec4(k(p.x*4,p.y*2),k(p.x*4+2,p.y*2));}');
 const tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,tex);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.NONE);
 return from=>{const out=new Uint8Array(S*h*3/2);g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,g.RGBA,g.UNSIGNED_BYTE,from);g.useProgram(Y);g.viewport(0,0,S/4,h);g.drawArrays(g.TRIANGLES,0,3);g.readPixels(0,0,S/4,h,g.RGBA,g.UNSIGNED_BYTE,out,0);
  g.useProgram(UV);g.viewport(0,0,S/4,h/2);g.drawArrays(g.TRIANGLES,0,3);g.readPixels(0,0,S/4,h/2,g.RGBA,g.UNSIGNED_BYTE,out,S*h);if(g.isContextLost()||g.getError())throw Error('The graphics chip could not convert the frame.');
  return {data:out,layout:[{offset:0,stride:S},{offset:S*h,stride:S}]};};}
/** Makes the H.264 video in this browser, on this computer's graphics chip where it can. null when the browser cannot. */
/** On a hosted Studio the film is made on the laptop that has it open. The server only adds the sound. */
const hosted=()=>!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname),NO_ENCODER='This browser cannot make the video. Open Doom Studios in Chrome or Edge on your laptop and export again.';
async function localEncoder(w,h,fps,speed,soft){if(!window.VideoEncoder||!window.VideoFrame)return null;const base={codec:w*h*fps>2160*3840*31?'avc1.640034':'avc1.640033',width:w,height:h,framerate:fps,bitrate:Math.round(Math.min(120e6,w*h*fps*({fast:.09,normal:.16,best:.26}[speed]||.16))),bitrateMode:'variable',latencyMode:'quality',avc:{format:'annexb'}};let config=null;
 for(const hardwareAcceleration of soft?['prefer-software']:['prefer-hardware','no-preference'])try{const s=await VideoEncoder.isConfigSupported({...base,hardwareAcceleration});if(s.supported){config={...base,hardwareAcceleration};break;}}catch(_){}
 const nv12=config&&toNV12(w,h);if(!nv12)return null;const parts=[];let failed=null,last=-1;const enc=new VideoEncoder({error:e=>{failed=e;},output:c=>{if(c.timestamp<=last)failed=failed||Error('The frames came out of order.');last=c.timestamp;const b=new Uint8Array(c.byteLength);c.copyTo(b);parts.push(b);}});enc.configure(config);
 return {async add(n){const {data,layout}=nv12(cv),f=new VideoFrame(data,{format:'NV12',codedWidth:w,codedHeight:h,layout,timestamp:Math.round(n*1e6/fps),duration:Math.round(1e6/fps),colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}});enc.encode(f,{keyFrame:n%(fps*2)===0});f.close();while(enc.encodeQueueSize>6&&!failed)await new Promise(r=>setTimeout(r,2));if(failed)throw failed;},
  async done(frames){await enc.flush();enc.close();if(failed)throw failed;if(parts.length!==frames)throw Error('Some frames are missing.');return new Blob(parts,{type:'video/h264'});},stop(){try{enc.close();}catch(_){}},hardware:config.hardwareAcceleration==='prefer-hardware'};}
/** share {id, from, to}: several browsers draw one film. Each draws its part of the frames (0..1 of the film) into the same sequence; from === to only makes the plan. */
async function frameSpec(progress,k=1,local=null,soft=false,share=null){const even=v=>2*Math.round(v/2),OW=even(W()*k),OH=even(H()*k);const fps=project.canvas.fps||30,frames=Math.max(1,Math.round(total()*fps)),keep=time,began=performance.now();if(playing)pause();progress?.('Getting everything ready…');await ready();const {id}=share||await api('/seq',{method:'POST'}),first=share?Math.round(frames*share.from):0,last=share?Math.round(frames*share.to):frames,sending=new Set();let failed=null;const enc=local?await localEncoder(OW,OH,fps,local,soft):null;let stream=null;if(local&&!enc&&hosted())throw Error(window.isSecureContext?NO_ENCODER:'Open Doom Studios by its https address: browsers only make videos on a secure page.');
 exporting=true;cv.width=OW;cv.height=OH;
 try{for(let n=first;n<last;n++){if(failed)throw failed;time=n/fps;await settle();draw(true);if(enc)await enc.add(n);else{const body=await new Promise(q=>cv.toBlob(q,'image/jpeg',.96));
   const job=api(`/seq/frame?id=${id}&n=${n}`,{method:'POST',headers:{'Content-Type':'image/jpeg'},body}).catch(e=>{failed=e;}).finally(()=>sending.delete(job));sending.add(job);if(sending.size>3)await Promise.race(sending);}
   if(n%10===0){const left=(performance.now()-began)/(n-first+1)*(last-n-1)/1000;progress?.(`Drawing frame ${n+1} of ${frames}${n>20?` · about ${left<90?Math.ceil(left)+' s':Math.ceil(left/60)+' min'} left`:''}`,(n-first)/(last-first));}}
  await Promise.all(sending);if(failed)throw failed;if(enc)stream=await enc.done(frames);}
 catch(e){if(!enc)throw e;enc.stop();exporting=false;time=keep;if(!soft){console.warn('The graphics chip could not encode, using the processor:',e);return frameSpec(progress,k,local,true);}if(hosted())throw Error(NO_ENCODER);console.warn('Encoding in this browser failed, using ffmpeg:',e);return frameSpec(progress,k);}
 finally{exporting=false;time=keep;applyCanvas();syncMedia();}
 if(stream){progress?.('Adding the sound…',1);try{await api(`/seq/stream?id=${id}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:stream});}catch(e){if(hosted())throw Error('The finished video did not reach the server: '+e.message);console.warn('The server did not take the finished video, sending frames instead:',e);return frameSpec(progress,k);}}
 const audio=project.clips.filter(heard).map(soundOf);
 return {name:project.name,canvas:{width:OW,height:OH,fps,background:project.canvas.background},clips:[{kind:stream?'stream':'sequence',seq:id,frames,start:0,duration:frames/fps,x:0,y:0}],audio,duration:frames/fps};}
async function buildSpec(progress,opts={}){const k=+opts.scale||1;const far=opts.local&&hosted(); // on a real server, spare it the drawing of plain films too
 if(far||opts.share||k!==1||project.clips.some(fancy)||off('v1'))return {...await frameSpec(progress,k,opts.local?opts.speed||'normal':null,false,opts.share),speed:opts.speed||'normal'};const clips=[],audio=[];
 for(const c of off('v1')?[]:onTrack('v1')){if(c.kind==='atmosphere'){clips.push(await atmosphereSequence(c,progress));continue;}if(!media.has(c.media))throw Error(`"${label(c)}" is missing from the media library.`);clips.push({kind:c.kind,media:c.media,start:c.start,duration:c.duration,in:c.in||0,fit:c.fit,motion:c.motion||'none',volume:c.volume??1,muted:!!c.muted,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0});}
 for(const t of ['o1','o2','o3'].filter(t=>!off(t)))for(const c of onTrack(t)){if(c.kind==='model3d'){clips.push(await modelSequence(c,progress));continue;}if(c.kind==='graphic'&&!media.has(c.media))throw Error('A graphic overlay is missing from the media library.');clips.push({kind:'overlay',png:await overlayPng(c),start:c.start,duration:c.duration,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0,anim:c.anim||'none'});}
 for(const c of [...onTrack('a1'),...onTrack('a2')]){if(!media.has(c.media))throw Error(`"${label(c)}" is missing from the media library.`);if(heard(c))audio.push(soundOf(c));}
 return {name:project.name,canvas:{width:W(),height:H(),fps:project.canvas.fps||30,background:project.canvas.background},clips,audio,speed:opts.speed||'normal'};}
// ------------------------------------------------------------------ closing card of the brand
let brand=null;
const isCard=c=>!!c.endCard,contentEnd=()=>project.clips.reduce((m,c)=>isCard(c)||c.kind==='audio'?m:Math.max(m,end(c)),0);
/** Keep one up-to-date card as the last thing on the timeline, or none when it is switched off. */
async function syncEndCard(){const want=brand&&project.endCard!==false&&contentEnd()>0,old=project.clips.filter(isCard);
 if(!want){if(old.length)mutate(()=>{project.clips=project.clips.filter(c=>!isCard(c));});return;}
 const key=brand.id+StudioBrandCard.key(brand,W(),H());let id=[...old.map(c=>({key:c.endCard,media:c.media})),project.endCardFile].find(f=>f?.key===key&&media.has(f.media))?.media;
 if(!id){const canvas=await StudioBrandCard.draw(document.createElement('canvas'),brand,W(),H()),blob=await new Promise(r=>canvas.toBlob(r,'image/png')),m=await upload(new File([blob],`${brand.name} end card.png`,{type:'image/png'}));media.set(m.id,m);id=m.id;status('');renderLibrary();}
 const start=contentEnd(),same=old.length===1&&old[0].media===id&&Math.abs(old[0].start-start)<.001;if(same)return;
 mutate(()=>{project.clips=project.clips.filter(c=>!isCard(c));project.endCardFile={key,media:id};project.clips.push({id:uid(),kind:'image',track:'v1',media:id,endCard:key,start,duration:old[0]?.duration||3.5,in:0,fit:'cover',motion:'none',volume:1,muted:false,fadeIn:.25,fadeOut:0});});}
/** Who is signed in. Comes before any picture or video is asked for: the answer also lets those through. */
async function loadBrand(){try{const r=await fetch('/api/auth/me',{headers:auth()});if(r.status===401)return window.StudioAccount.signIn();if(r.ok){const {user}=await r.json();brand=user.brand||null;window.StudioAccount.goOn(user);}}catch(_){}}
async function openExport(){if(!contentEnd())return toast('Add something to the timeline first.');if(playing)pause();const pc=project.canvas;
 try{await syncEndCard();}catch(e){return toast('The end card could not be made: '+e.message);}
 const card=brand?`<label class="vcheck vcard-choice"><input type="checkbox" id="endCardToggle"${project.endCard===false?'':' checked'}> End with the ${esc(brand.name)} card</label>`:'';
 const long=Math.max(pc.width,pc.height),k4=+(3840/long).toFixed(4),sizes=[[1,`As made · ${pc.width}×${pc.height}`],[.5,`Draft · ${2*Math.round(pc.width/4)}×${2*Math.round(pc.height/4)}`],...(k4>1.01?[[k4,`4K · ${2*Math.round(pc.width*k4/2)}×${2*Math.round(pc.height*k4/2)}`]]:[])];
 $('exportBody').innerHTML=card+`<fieldset class="vchoice"><legend>Size</legend>${sizes.map(([k,t],i)=>`<label><input type="radio" name="exSize" value="${k}"${i?'':' checked'}> ${t}</label>`).join('')}</fieldset><fieldset class="vchoice"><legend>Speed</legend><label><input type="radio" name="exSpeed" value="fast"> Fast draft</label><label><input type="radio" name="exSpeed" value="normal" checked> Normal</label><label><input type="radio" name="exSpeed" value="best"> Best quality</label></fieldset><div class="vnote">${pc.fps||30} fps · ${fmt(total())} · MP4. Made on this laptop and saved to your downloads. Keep this tab open until it is done. A draft is quickest to check; 4K and best quality take longer.</div><div class="vprogress" hidden><i></i></div><div id="exportMsg" class="vnote"></div>`;
 if(card)$('endCardToggle').onchange=async e=>{const on=e.target.checked;$('exportGo').disabled=true;mutate(()=>{if(on)delete project.endCard;else project.endCard=false;});await openExport();$('endCardToggle')?.focus();};
 $('exportGo').disabled=false;$('exportGo').hidden=false;$('exportDialog').hidden=false;$('exportGo').focus();}
/** An HTML page on the timeline. On this computer Chrome itself draws it (studio_render.py), the same way as for an agent. */
const isPage=c=>c.kind==='composition'&&(c.capture==='dom'||!!c.edit?.layers?.length||(c.children||[]).some(isPage));
async function runExport(){const go=$('exportGo'),bar=document.querySelector('.vprogress'),msg=$('exportMsg');go.disabled=true;bar.hidden=false;msg.textContent='Preparing overlays…';let awake=null;try{awake=await navigator.wakeLock?.request('screen');}catch(_){}
 try{const pick=n=>document.querySelector(`input[name=${n}]:checked`)?.value,scale=+(pick('exSize')||1),speed=scale===.5?'fast':pick('exSpeed')||'normal';let s;
  if(!hosted()&&project.clips.some(isPage)){s=await api('/render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project,size:scale===1?'as-made':scale<1?'draft':'4k',speed})});const began=Date.now();
   while(s.status==='waiting'||s.status==='running'){await new Promise(r=>setTimeout(r,500));s=await api('/render/status?id='+encodeURIComponent(s.id));bar.firstChild.style.width=Math.round(s.progress*100)+'%';msg.textContent=s.step||'Drawing…';}s.elapsed=Math.round((Date.now()-began)/1000);}
  else{const spec=await buildSpec((t,k)=>{msg.textContent=t;if(k!=null)bar.firstChild.style.width=Math.round(k*100)+'%';},{scale,speed,local:true});bar.firstChild.style.width='0%';msg.textContent='Rendering…';const job=await api('/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});
  s=job;while(s.status==='running'){await new Promise(r=>setTimeout(r,700));s=await api('/export/status?id='+encodeURIComponent(job.id));bar.firstChild.style.width=Math.round(s.progress*100)+'%';msg.textContent=`Rendering… ${Math.round(s.progress*100)}%`;}}
  if(s.status!=='done')throw Error(s.error||'Export failed.');bar.firstChild.style.width='100%';const url=`${API}/download/${encodeURIComponent(s.file)}`;
  const named=credits();msg.innerHTML=`${named.length?`<p class="vcredit"><b>Name these in the caption:</b><br>${named.map(esc).join('<br>')}</p>`:''}Done in ${s.elapsed}s · ${bytes(s.size)}<br><video src="${url}" controls playsinline></video><br><a class="vdl" href="${url}?dl=1">Download ${esc(s.file)} again</a>`;go.hidden=true;msg.querySelector('.vdl').click();}
 catch(e){msg.textContent=e.message;go.disabled=false;}finally{awake?.release().catch(()=>{});}}
$('exportBtn').onclick=openExport;$('exportGo').onclick=runExport;$('exportClose').onclick=()=>{$('exportDialog').querySelector('video')?.pause();$('exportDialog').hidden=true;};

// ------------------------------------------------------------------ top bar + keys
function setTheme(mode){document.documentElement.dataset.theme=mode;const b=$('themeToggle');b.textContent=mode==='dark'?'Light mode':'Dark mode';b.setAttribute('aria-pressed',String(mode==='dark'));b.title=mode==='dark'?'Switch to light interface':'Switch to OLED black interface';try{localStorage.setItem('doom-studio-theme',mode);}catch(_){}}
setTheme(document.documentElement.dataset.theme==='light'?'light':'dark');$('themeToggle').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
$('signOutBtn').onclick=async()=>{await window.StudioAccount.signOut();window.StudioAccount.signIn();};
$('projectName').value=project.name;$('projectName').addEventListener('change',e=>mutate(()=>{project.name=e.target.value.trim()||'Untitled reel';}));
$('undoBtn').onclick=undo;$('redoBtn').onclick=redo;
$('newBtn').onclick=e=>{if(project.clips.length&&e.currentTarget.dataset.armed!=='1'){e.currentTarget.dataset.armed='1';e.currentTarget.textContent='Click again to start over';setTimeout(()=>{$('newBtn').dataset.armed='';$('newBtn').textContent='New video';},2500);return;}$('newBtn').dataset.armed='';$('newBtn').textContent='New video';mutate(()=>{project=blank();selected=null;});$('projectName').value=project.name;time=0;applyCanvas();};
$('saveBtn').onclick=()=>{const blob=new Blob([JSON.stringify(project,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(project.name.replace(/[^\w-]+/g,'-')||'video')+'.video.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);};
$('openBtn').onclick=()=>$('openFile').click();
$('openFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const p=JSON.parse(await f.text());if(!valid(p))throw Error();loadProject(p);$('projectName').value=project.name;time=0;applyCanvas();const missing=p.clips.filter(c=>c.media&&!media.has(c.media)).length;toast(missing?`Opened. ${missing} clip(s) reference media that isn't in this library.`:'Project opened.');}catch(_){toast('That is not a Doom video project.');}};
/** Ids end up in the page, so a file from outside may only bring plain ones. */
function loadProject(p){normalizeCompositions(p);for(const c of p.clips){if(!/^[\w-]{1,40}$/.test(c.id))c.id=uid();if(c.media&&!/^[\w.-]{1,60}$/.test(c.media))c.media='missing';for(const k of ['start','duration','in','fadeIn','fadeOut','speed'])if(c[k]!==undefined)c[k]=+c[k]||0;if(!TRACKS.some(t=>t.id===c.track))c.track='o1';}mutate(()=>{project=p;selected=null;also.clear();});}
$('playBtn').onclick=()=>playing?pause():play();$('toStart').onclick=()=>setTime(0);$('toEnd').onclick=()=>setTime(total());
$('splitBtn').onclick=split;$('dupBtn').onclick=duplicate;$('delBtn').onclick=remove;$('gapBtn').onclick=closeGaps;
$('previewQuality').onchange=applyCanvas;
const stage=document.querySelector('.vstage'),fullNow=()=>(document.fullscreenElement||document.webkitFullscreenElement)===stage;let fullQuality=null;
function fitStage(){if(!fullNow()){cv.style.width=cv.style.height='';return;}const w=$('stageWrap'),s=Math.min(w.clientWidth/W(),w.clientHeight/H());cv.style.width=Math.floor(W()*s)+'px';cv.style.height=Math.floor(H()*s)+'px';}
function toggleFull(){if(fullNow())(document.exitFullscreen||document.webkitExitFullscreen).call(document);else{const go=stage.requestFullscreen||stage.webkitRequestFullscreen;if(!go){toast('This browser cannot show the preview full screen.');return;}Promise.resolve(go.call(stage)).catch(()=>toast('The browser refused full screen.'));}}
const FULL_ICON=['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>'];
function onFull(){const on=fullNow(),b=$('fullBtn'),q=$('previewQuality'),label=on?'Exit full screen (F or Esc)':'Full screen (F)';b.setAttribute('aria-pressed',String(on));b.title=label;b.setAttribute('aria-label',label);b.innerHTML=FULL_ICON[on?1:0];
 if(on&&fullQuality==null){fullQuality=q.value;q.value='1';applyCanvas();}else if(!on&&fullQuality!=null){q.value=fullQuality;fullQuality=null;applyCanvas();}fitStage();}
$('fullBtn').onclick=toggleFull;document.addEventListener('fullscreenchange',onFull);document.addEventListener('webkitfullscreenchange',onFull);window.addEventListener('resize',fitStage);
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select')||!$('exportDialog').hidden){if(e.key==='Escape'&&!$('exportDialog').hidden)$('exportClose').click();return;}
 if(window.StudioMotion?.keys(e)){e.preventDefault();return;}
 const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey,frame=1/(project.canvas.fps||30);
 if(k===' '){e.preventDefault();playing?pause():play();}
 else if(mod&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();}else if(mod&&k==='y'){e.preventDefault();redo();}
 else if(mod&&k==='d'){e.preventDefault();duplicate();}
 else if(mod&&k==='c'){copy();}else if(mod&&k==='x'){copy(true);}else if(mod&&k==='v'){e.preventDefault();e.shiftKey?pasteStyle():paste();}
 else if(mod&&k==='a'){e.preventDefault();project.clips.forEach(c=>also.add(c.id));selected=project.clips[0]?.id||null;select(selected,true);}
 else if(!mod&&k==='j')shuttle(-1);else if(!mod&&k==='k')shuttle(0);else if(!mod&&k==='l')shuttle(1);
 else if(window.StudioVideoPanels?.key?.(e))e.preventDefault();
 else if(k==='s'&&!mod){split();}
 else if(k==='delete'||k==='backspace'){e.preventDefault();remove();}
 else if(k==='arrowleft'||k==='arrowright'){e.preventDefault();if(playing)pause();setTime(time+(k==='arrowleft'?-1:1)*(e.shiftKey?1:frame));}
 else if(k==='f'&&!mod&&!e.altKey){e.preventDefault();toggleFull();}
 else if(k==='home')setTime(0);else if(k==='end')setTime(total());
 else if(k==='escape')select(null);});
document.fonts?.addEventListener?.('loadingdone',()=>draw());
window.addEventListener('beforeunload',()=>{try{localStorage.setItem(STORE,snapshot());}catch(_){}});

// ------------------------------------------------------------------ boot
(async()=>{await loadBrand();applyCanvas();renderTimeline();renderInspector();await refreshMedia();
 const add=new URLSearchParams(location.search).get('add');
 if(add){const ids=add.split(',').filter(id=>media.has(id));for(const id of ids)addMedia(media.get(id));if(ids.length)toast(`Added ${ids.length} item${ids.length>1?'s':''} from the poster editor.`);history.replaceState(null,'',location.pathname);}
 if(new URLSearchParams(location.search).has('background')){history.replaceState(null,'',location.pathname);const take=()=>{try{const d=JSON.parse(localStorage.getItem('doom-atmosphere-to-video')||'null');if(d?.params){localStorage.removeItem('doom-atmosphere-to-video');addAtmosphere(d.params);toast('Added the background from the poster editor.');}}catch(_){}};if(S3())take();else window.addEventListener('doom3d-ready',take,{once:true});}
 syncMedia();draw();
 try{const info=await api('/info');if(!info.ffmpeg)toast('ffmpeg was not found — preview works, but MP4 export needs ffmpeg on PATH.');}catch(_){}
})();
// ------------------------------------------------------------------ the door for the API: the same editor, without a person at it
const three=async()=>{if(!S3())await new Promise(q=>window.addEventListener('doom3d-ready',q,{once:true}));return S3();};
/** Swaps in a ready-made project (a template) as one step that Undo can take back. */
async function adopt(p){const x=StudioVideoProject.clean(p,{media,FX,TR,S3:await three(),textDefaults:TEXT_DEFAULTS,VT,uid});loadProject(x);$('projectName').value=project.name;time=0;applyCanvas();return x;}
async function take(p){await refreshMedia();project=StudioVideoProject.clean(p,{media,FX,TR,S3:await three(),textDefaults:TEXT_DEFAULTS,VT,uid});selected=null;also.clear();time=0;past=[];future=[];applyCanvas();return project;}
/** What the clipping tools need from the editor. */
const cutKit={get media(){return media;},uid,keep:m=>{media.set(m.id,m);renderLibrary();},tool:(tool,body)=>api('/tool',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tool,...body})}),
 async grab(c,at){const el=document.createElement('video');el.muted=true;el.preload='auto';el.src=`${API}/original/${c.media}`;try{await until(el,()=>el.readyState>=2,30000);}catch(_){el.src=`${API}/file/${c.media}`;await until(el,()=>el.readyState>=2,30000);}
  el.currentTime=clamp(at,0,srcDur(c)-.04);await until(el,()=>!el.seeking&&el.readyState>=2);const k=document.createElement('canvas');k.width=el.videoWidth;k.height=el.videoHeight;k.getContext('2d').drawImage(el,0,0);el.removeAttribute('src');el.load();
  const m=await upload(new File([await new Promise(q=>k.toBlob(q,'image/png'))],`${(media.get(c.media)?.name||'video').replace(/\.\w+$/,'')} frame.png`,{type:'image/png'}));status('');this.keep(m);return m;}};
async function renderProject(p,progress,opts={}){const mine=await take(p),long=Math.max(W(),H()),scale=opts.size==='draft'?.5:opts.size==='4k'?3840/long:1,spec=await buildSpec(progress,{scale,speed:opts.speed||(opts.size==='draft'?'fast':'normal'),local:hosted(),share:opts.share});if(opts.share&&opts.share.from!==opts.share.to)return {drawn:true};let s=await api('/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});const id=s.id;
 while(s.status==='running'){await new Promise(q=>setTimeout(q,400));s=await api('/export/status?id='+id);progress?.('Encoding the video',s.progress);}if(s.status!=='done')throw Error(s.error||'Export failed.');return {file:s.file,size:s.size,seconds:+total().toFixed(2),project:mine,credits:credits()};}
/** One finished frame as a JPEG data URL. */
async function still(p,at=0){await take(p);await ready();exporting=true;try{cv.width=W();cv.height=H();time=clamp(at,0,Math.max(0,total()-.001));await settle();draw(true);return cv.toDataURL('image/jpeg',.88);}finally{exporting=false;}}
/** Run clipping tools one after another on a project and give it back. */
/** The pixels of one moment, small, for the film check. "hide" leaves one clip out. */
async function frameAt(at,{wide=240,hide=null}={}){const keep=time;exporting=true;unseen=hide;try{cv.width=W();cv.height=H();time=clamp(at,0,Math.max(0,total()-.001));await settle();draw(true);const k=document.createElement('canvas');k.width=wide;k.height=Math.max(1,Math.round(wide*H()/W()));const g=k.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(cv,0,0,k.width,k.height);return g.getImageData(0,0,k.width,k.height).data;}finally{unseen=null;exporting=false;time=keep;}}
async function sceneWords(c,at){const {clip,t}=DoomCompositionTree.plan(c,at-c.start);return clip.capture==='dom'?CP().words(clip,t,compOpts(clip)):[];}
async function checkFilm(p,tell){if(p)await take(p);if(playing)pause();if(project.clips.every(c=>!c.media||media.has(c.media)))await ready();try{return await StudioVideoCheck.run(tell);}finally{applyCanvas();syncMedia();}}
/** A ready scene as a clip to put in a project, for agents. */
async function scene(name){const item=(await DoomScenes.all()).find(s=>s.name===name);if(!item)throw Error(`There is no scene called "${name}".`);project=blank();await addScene(name,{start:0});const mine=project.clips;if(!mine.length)throw Error('The scene could not be opened.');return {title:item.title,about:item.about,settings:item.params||[],clips:mine};}
/** What is in a scene that can be changed, and changing it: for agents. Without an id, the first composition of the film. */
const sceneOf=id=>{const c=id?byId(id):project.clips.find(k=>k.kind==='composition');if(c?.kind!=='composition')throw Error(id?`There is no scene with the id "${id}".`:'This film has no scene.');return c;};
async function sceneThings(p,id,at){await take(p);const c=sceneOf(id);selected=c.id;return {clip:c.id,name:c.name,width:c.width||W(),height:c.height||H(),duration:c.duration,...await StudioMotion.things(c,at)};}
async function editScene(p,id,steps){await take(p);const c=sceneOf(id);selected=c.id;const notes=await StudioMotion.run(c,steps);return {project,notes};}
async function edit(p,steps){const mine=await take(p),notes=[];for(const [i,q] of steps.entries()){try{const n=await StudioCuts.run(mine,q,cutKit);notes.push(n||'Done.');}catch(e){throw Error(`Step ${i+1} (${q.op}): ${e.message}`);}}return {project:mine,notes,seconds:+total().toFixed(2)};}
async function catalog(){const L=await three();return {...FX.catalog(),...(window.StudioVideoPro?.catalog()||{}),transitions:TR.LIST.map(({id,name,group,family})=>({id,name,group,family})),objects:L.PRESETS.map(({id,label:name})=>({id,name})),backgrounds:L.atmosphere.PRESETS.map(q=>q.name),textDesigns:VT.catalog(),edits:StudioCuts.catalog(),guide:StudioVideoProject.guide};}
/** People whose music or voices must be named where the video is posted. */
const credits=()=>[...new Set(project.clips.map(c=>media.get(c.media)).filter(m=>m?.needsCredit||(m?.voice&&m.credit)).map(m=>(m.voice?'Voice: ':'Music: ')+m.credit))];
window.DoomVideo={get revision(){return currentRevision();},apply:applyCommands,kit:{adopt,Atmo:()=>Atmo(),$,cutKit,live,keyTimes,picked,off,locked,loadProject,credits,refreshMedia,applyCanvas,KEYED,CURVE,fontStr,loadFonts,TEXT_PRESETS,uid,clamp,esc,fmt,toast,byId,end,total,onTrack,freeLayer,before,transD,room,spd,srcTime,srcDur,hasSource,mutate,api,upload,status,auth,label,select,setTime,renderLibrary,renderTimeline,renderInspector,addMedia,addText,range,row,sel,check,color,num,remove,split,closeGaps,API,TEXT_DEFAULTS,draw,player,image,canvas:cv,compBox,compOpts,stagePoint,
  get project(){return project;},get media(){return media;},get selected(){return byId(selected);},get time(){return time;},get playing(){return playing;},get pps(){return pps;},W,H},renderProject,still,edit,catalog,check:checkFilm,sceneThings,editScene,frameAt,sceneWords,scene,addScene,
 get project(){return project;},template:(id,o)=>StudioVideoPro.template(id,o),addMedia:id=>media.has(id)&&addMedia(media.get(id)),refreshMedia,setTime,buildSpec};
})();
