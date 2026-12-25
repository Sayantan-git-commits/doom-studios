/* Poster editor ↔ Video editor bridge + Doom 3D components for posters.
 * - "Poster | Video" mode switch next to the logo (same control as in the video editor).
 * - "Send to Video": renders the current poster to PNG, adds it to the video library and opens the video editor.
 * - "3D": picks a component from the shared lib3d library and inserts a transparent render as an image layer.
 * The poster editor may be opened as a local file; video and 3D always load from the local Studio server.
 */
(()=>{'use strict';
const actions=document.querySelector('.top-actions');
if(!actions||typeof StudioCore==='undefined')return;
const BASE=location.protocol==='file:'?'http://127.0.0.1:8770':'';
// Absolute Studio root for module imports (import() resolves relative to this script, not the page).
const ROOT=BASE||new URL('.',document.baseURI).href.replace(/\/$/,'');
const mk=(tag,props={},html='')=>{const el=Object.assign(document.createElement(tag),props);if(html)el.innerHTML=html;return el;};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

document.head.append(mk('style',{},`
.mode-switch{display:inline-flex;padding:3px;gap:2px;background:#0d0d0e;border:1px solid #292522;border-radius:10px;flex:0 0 auto}
[data-theme="light"] .mode-switch{background:#f6f1ea;border-color:#ded4c7}
.mode-switch a{min-height:30px;padding:5px 11px;border-radius:7px;border:1px solid transparent;color:#b8b1a8;font-size:11px;font-weight:700;text-decoration:none;display:inline-flex;align-items:center}
[data-theme="light"] .mode-switch a{color:#574f46}
.mode-switch a:hover{color:var(--ink);background:var(--hover)}
.mode-switch a[aria-current="page"]{border-color:rgba(255,145,77,.65);background:linear-gradient(180deg,#2b190d 0%,#1b1008 100%);color:#ff9d5c}
[data-theme="light"] .mode-switch a[aria-current="page"]{border-color:#d47a3d;background:linear-gradient(180deg,#fff2e7 0%,#ffe6d1 100%);color:#9c3c04}
.doom3d-dialog{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center}
.doom3d-dialog[hidden]{display:none}
.doom3d-card{width:min(760px,94vw);max-height:90vh;overflow:auto;background:var(--dialog-bg,var(--paper));color:var(--dialog-text,var(--ink));border:1px solid var(--dialog-border,var(--line));border-radius:14px;padding:22px;display:grid;gap:14px;box-shadow:0 24px 70px rgba(0,0,0,.6)}
.doom3d-card h2{margin:0;font-size:19px;letter-spacing:-.3px}
.doom3d-card p{margin:0;color:var(--dialog-muted,var(--muted));font-size:12px}
.doom3d-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.doom3d-grid button{flex-direction:column;min-height:136px;padding:8px;gap:6px;background:var(--dialog-card,var(--raised));border-color:var(--line)}
.doom3d-grid button[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}
.doom3d-grid .pv{width:100%;height:92px;display:flex;align-items:center;justify-content:center}
.doom3d-grid .pv img{max-width:100%;max-height:92px;object-fit:contain}
.doom3d-grid .pv i{width:18px;height:18px;border:2px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:doom3dspin 1s linear infinite}
@keyframes doom3dspin{to{transform:rotate(360deg)}}
.doom3d-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.doom3d-fields label{display:grid;gap:5px;font-size:11px;color:var(--dialog-muted,var(--muted))}
.doom3d-actions{display:flex;justify-content:flex-end;gap:8px;align-items:center}
.doom3d-actions span{margin-right:auto;color:var(--dialog-muted,var(--muted));font-size:11px}
`));

// Mode switch next to the brand.
const brand=document.querySelector('.topbar .brand');
const sw=mk('nav',{className:'mode-switch',ariaLabel:'Studio mode'},`<a href="#" aria-current="page">Poster</a><a href="${BASE}/video.html" target="doom-video" id="openVideoStudio">Video</a>`);
sw.firstChild.onclick=e=>e.preventDefault();
brand?.after(sw);

const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const send=mk('button',{id:'sendToVideo',type:'button',title:'Add this poster to the video timeline'},`${icon('M3 6h13v12H3zM16 10l5-3v10l-5-3')}<span>Send to video editor</span>`);
const add3d=mk('button',{id:'open3dLibrary',type:'button',title:'Add a Doom 3D component'},`${icon('m12 3 8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5')}<span>3D object</span>`);
// Adding lives with the other things you can add; sending lives with the other ways out.
(document.getElementById('addGrid')||actions).append(add3d);(document.querySelector('#exportMenu .menu-panel')||actions).append(send);

function loadImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Could not render the poster.'));im.src=src;});}
send.onclick=async()=>{
 const label=send.querySelector('span'),before=label.textContent;send.disabled=true;label.textContent='Sending…';
 try{
  if(typeof window.getState!=='function')throw Error('Poster editor is still loading.');
  if(document.fonts?.ready)await document.fonts.ready;
  await window.StudioSolid?.settle();
  const state=JSON.parse(JSON.stringify(window.getState())),size=StudioCore.canvasSize(state);
  const im=await(window.StudioFonts?window.StudioFonts.image(StudioCore.svg(window.StudioAtmosphere?await window.StudioAtmosphere.sharpen(state,1):state)):loadImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(StudioCore.svg(state))));
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  canvas.getContext('2d').drawImage(im,0,0,size.width,size.height);
  const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('Could not render the poster.');
  const name=((document.getElementById('documentName')?.value||'poster').replace(/[^\w .-]+/g,'').trim()||'poster')+'.png';
  const res=await fetch(BASE+'/api/video/upload?name='+encodeURIComponent(name),{method:'POST',headers:window.StudioAccount?.headers()||{},body:blob});
  const data=await res.json().catch(()=>null);if(!res.ok||!data?.id)throw Error(data?.error||'Upload to the video library failed. Is the Studio server running?');
  window.open(BASE+'/video.html?add='+encodeURIComponent(data.id),'doom-video');
  label.textContent='Sent ✓';setTimeout(()=>{label.textContent=before;},1800);
 }catch(e){label.textContent='Send failed';send.title=e.message||'Send to Video failed.';setTimeout(()=>{label.textContent=before;send.title='Add this poster to the video timeline';},4000);console.error(e);}
 finally{send.disabled=false;}
};

// ---------------------------------------------------------------- 3D components on posters
let lib=null,libPromise=null;
function load3d(){
 if(lib)return Promise.resolve(lib);
 if(!libPromise){
  if(!document.querySelector('script[type=importmap]')){
   document.head.append(mk('script',{type:'importmap',textContent:JSON.stringify({imports:{three:`${ROOT}/lib3d/vendor/three/build/three.module.js`,'three/addons/':`${ROOT}/lib3d/vendor/three/examples/jsm/`}})}));
  }
  libPromise=import(`${ROOT}/lib3d/studio3d.js`).then(m=>(lib=m),e=>{libPromise=null;throw Error('Could not load the 3D library. Is the Studio server running? ('+e.message+')');});
 }
 return libPromise;
}
window.StudioLoad3D=load3d;window.StudioSolid?.sync();
const dlg=mk('div',{className:'doom3d-dialog',hidden:true},`<div class="doom3d-card" role="dialog" aria-modal="true" aria-labelledby="doom3dTitle">
 <h2 id="doom3dTitle">Doom 3D components</h2><p>Pick a component, adjust it, and add it to the poster. Use Tilt in 3D in the inspector to turn it to any angle. The same library is in the video editor, where components can animate.</p>
 <div class="doom3d-own"><span><b>Make your own</b>Text, shapes, your logo or a picture, with your own camera and lights.</span><button type="button" class="primary" id="doom3dOwn">Make a 3D object</button></div>
 <div class="doom3d-own"><span><b>Build a 3D scene</b>Several objects together: move, turn and resize each one, then add the scene to your poster.</span><button type="button" class="primary" id="doom3dScene">Open scene editor</button></div>
 <div class="doom3d-grid" id="doom3dGrid"></div><div class="doom3d-fields" id="doom3dFields"></div>
 <div class="doom3d-actions"><span id="doom3dStatus"></span><button type="button" id="doom3dCancel">Cancel</button><button type="button" class="primary" id="doom3dAdd" disabled>Add to poster</button></div></div>`);
document.body.append(dlg);
const $=id=>document.getElementById(id);
let chosen=null,params={};
const thumbs=new Map();
function fieldsFor(L,id){const spec=L.specFor(id,{}),defs=(L.PARAMS[spec.builder]||[]).filter(([,, type])=>type!=='media');params={};
 $('doom3dFields').innerHTML=defs.map(([k,lbl,type,o={}])=>{const v=spec[k];
  if(type==='text')return `<label>${esc(lbl)}<input data-p="${k}" value="${esc(v??'')}"></label>`;
  if(type==='color')return `<label>${esc(lbl)}<input type="color" data-p="${k}" value="${esc(v||'#ffffff')}"></label>`;
  if(type==='range')return `<label>${esc(lbl)}<input type="range" data-p="${k}" data-num="1" min="${o.min}" max="${o.max}" step="${o.step}" value="${v??o.min}"></label>`;
  if(type==='gradient')return `<label>${esc(lbl)}<select data-p="${k}"><option value="">—</option>${L.GRADIENT_NAMES.map(g=>`<option${g===v?' selected':''}>${g}</option>`).join('')}</select></label>`;
  if(type==='select')return `<label>${esc(lbl)}<select data-p="${k}">${o.options.map(([a,b])=>`<option value="${esc(a)}"${a===(v??'')?' selected':''}>${esc(b)}</option>`).join('')}</select></label>`;
  if(type==='numbers')return `<label>${esc(lbl)}<input data-p="${k}" data-list="1" value="${esc((v||[]).join(', '))}"></label>`;return '';}).join('');}
$('doom3dFields').addEventListener('input',e=>{const el=e.target;if(!el.dataset.p)return;let v=el.value;if(el.dataset.num)v=+v;if(el.dataset.list){v=v.split(/[ ,;]+/).map(Number).filter(Number.isFinite);if(!v.length)return;}params[el.dataset.p]=v;});
async function open3d(){
 dlg.hidden=false;$('doom3dStatus').textContent='Loading the 3D library…';
 try{const L=await load3d();const items=L.PRESETS.filter(p=>!p.needsScreen);
  $('doom3dGrid').innerHTML=items.map(p=>`<button type="button" data-id="${p.id}" aria-pressed="false"><span class="pv">${thumbs.has(p.id)?`<img src="${thumbs.get(p.id)}" alt="">`:'<i></i>'}</span><span>${esc(p.label)}</span></button>`).join('');
  $('doom3dStatus').textContent='';
  for(const p of items){if(thumbs.has(p.id))continue;try{thumbs.set(p.id,await L.stillPng(L.specFor(p.id,{}),260,{supersample:1}));const pv=$('doom3dGrid').querySelector(`[data-id="${p.id}"] .pv`);if(pv)pv.innerHTML=`<img src="${thumbs.get(p.id)}" alt="">`;}catch(err){$('doom3dStatus').textContent='3D rendering failed: '+err.message;}}
 }catch(e){$('doom3dStatus').textContent=e.message;}
}
$('doom3dGrid').addEventListener('click',async e=>{const b=e.target.closest('button[data-id]');if(!b)return;chosen=b.dataset.id;$('doom3dGrid').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));fieldsFor(await load3d(),chosen);$('doom3dAdd').disabled=false;});
$('doom3dOwn').onclick=async()=>{const b=$('doom3dOwn');b.disabled=true;$('doom3dStatus').textContent='Opening…';try{await window.StudioMaker.open();dlg.hidden=true;$('doom3dStatus').textContent='';}catch(e){$('doom3dStatus').textContent=e.message||'The 3D maker could not be opened.';}finally{b.disabled=false;}};
$('doom3dScene').onclick=async()=>{const b=$('doom3dScene');b.disabled=true;$('doom3dStatus').textContent='Opening…';try{await window.StudioScene.open();dlg.hidden=true;$('doom3dStatus').textContent='';}catch(e){$('doom3dStatus').textContent=e.message||'The scene editor could not be opened.';}finally{b.disabled=false;}};
$('doom3dCancel').onclick=()=>{dlg.hidden=true;};
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.hidden=true;});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.hidden)dlg.hidden=true;});
$('doom3dAdd').onclick=async()=>{
 const btn=$('doom3dAdd');btn.disabled=true;$('doom3dStatus').textContent='Rendering…';
 try{const L=await load3d(),spec=L.specFor(chosen,params);await L.prepare(spec);
  const size=StudioCore.canvasSize(window.getState()),w=Math.round(size.width*.6),h=Math.round(w/L.aspect(spec));
  const frame=L.renderFrame(spec,{width:Math.min(2400,Math.round(w*1.5)),supersample:2});
  const src=frame.toDataURL('image/webp',.92);
  window.StudioAddImageLayer({name:'3D · '+(L.preset(chosen).label)+(params.text?` ${params.text}`:''),src,x:Math.round((size.width-w)/2),y:Math.round((size.height-h)/2),w,h,model3d:{preset:chosen,params:{...params},of:StudioCore.quickHash(src)}});
  dlg.hidden=true;$('doom3dStatus').textContent='';
 }catch(e){$('doom3dStatus').textContent=e.message||'Could not add the 3D component.';}
 finally{btn.disabled=false;}
};
add3d.onclick=open3d;
})();
