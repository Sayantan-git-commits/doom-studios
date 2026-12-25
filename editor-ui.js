(function(){'use strict';
// Editor tools on top of app.js: choose many layers, line them up, snap, copy between posters, groups, pages, text styles,
// photo crop and looks, pen paths, animation, resize, bulk create, translate, uploaded fonts and the extra exports.
// Every change goes through StudioOps (editor-ops.js), the same code agents use, and is one undo step.
const E=window.StudioEditor,O=window.StudioOps,C=window.StudioCore,P=C&&C.pro;
if(!E||!O||!C||!P)return;
const $=id=>document.getElementById(id),doc=document;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE=location.protocol==='file:'?'http://127.0.0.1:8770':'';
const api=(path,o={})=>fetch(BASE+'/api'+path,{credentials:'same-origin',...o,headers:{...(window.StudioAccount?.headers()||{}),...(o.json!==undefined?{'Content-Type':'application/json'}:{}),...(o.headers||{})},body:o.json!==undefined?JSON.stringify(o.json):o.body});
const icon=d=>`<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I={
 alignLeft:'M4 3v18M8 7h12v4H8zM8 14h7v4H8z',alignCenter:'M12 3v18M5 7h14v4H5zM8 14h8v4H8z',alignRight:'M20 3v18M4 7h12v4H4zM9 14h7v4H9z',
 alignTop:'M3 4h18M7 8h4v12H7zM14 8h4v7h-4z',alignMiddle:'M3 12h18M7 5h4v14H7zM14 8h4v8h-4z',alignBottom:'M3 20h18M7 4h4v12H7zM14 9h4v7h-4z',
 distH:'M4 4v16M20 4v16M9 8h6v8H9z',distV:'M4 4h16M4 20h16M8 9h8v6H8z',group:'M3 3h7v7H3zM14 14h7v7h-7zM10 6h4v8M6 10v4h8',ungroup:'M3 3h7v7H3zM14 14h7v7h-7z',
 flipH:'M12 3v18M9 7 4 12l5 5zM15 7l5 5-5 5z',flipV:'M3 12h18M7 9l5-5 5 5zM7 15l5 5 5-5z',copyStyle:'M4 4h12v5H4zM10 9v4h4v8M16 6h4v5',pasteStyle:'M8 4h8v4H8zM6 6H4v15h16V6h-2M9 14l2 2 4-4',
 trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',dup:'M9 9h11v11H9zM5 15H4V4h11v1',play:'M7 4v16l13-8z',pen:'m3 21 4-1 12-12-3-3L4 17zM14 6l3 3',
 union:'M4 4h10v10H4zM10 10h10v10H10z',subtract:'M4 4h10v10H4z M14 14',intersect:'M10 10h4v4h-4zM4 4h10v10H4zM10 10h10v10H10z',exclude:'M4 4h10v6h-4v4H4zM14 10h6v10H10v-6h4z',
 component:'M12 2l4 4-4 4-4-4zM6 8l4 4-4 4-4-4zM18 8l4 4-4 4-4-4zM12 14l4 4-4 4-4-4z',page:'M6 3h9l4 4v14H6zM15 3v4h4',crop:'M6 2v16h16M2 6h16v16',
 front:'M5 4h14M12 20V8m-5 5 5-5 5 5',back:'M5 20h14M12 4v12m-5-5 5 5 5-5',fwd:'M12 19V6m-5 5 5-5 5 5',bwd:'M12 5v13m-5-5 5 5 5-5'};
let multi=new Set(),guides=[],clipboardMemory=null,styleMemory=null,pen=null,cropMode=null,playing=null,pathEdit=null;
const toast=m=>E.toast(m);

// ---------- Selection ----------
function ids(){const s=E.selected();if(multi.size>1)return [...multi].filter(id=>E.state().layers.some(t=>t.id===id));return s?[s]:[];}
function layersOf(list){const st=E.state();return list.map(id=>st.layers.find(t=>t.id===id)).filter(Boolean);}
function setMulti(list,primary){const st=E.state();const clean=[...new Set(list)].filter(id=>st.layers.some(t=>t.id===id));multi=new Set(clean.length>1?clean:[]);E.select(primary&&clean.includes(primary)?primary:(clean[clean.length-1]||null));}
function clearMulti(){if(multi.size){multi.clear();E.renderCanvas();E.renderInspector();}}
const selectable=t=>t.visible!==false&&!t.locked&&t.role!=='background';
function run(op,{select,keep=true,quiet=false}={}){try{const before=ids();const {state,result}=O.apply(E.state(),op);E.replace(state,{select:select===undefined?undefined:select});
  if(keep){const alive=before.filter(id=>state.layers.some(t=>t.id===id));if(alive.length>1){multi=new Set(alive);E.renderCanvas();E.renderInspector();}}return result;}
 catch(e){if(!quiet)toast(e.message||String(e));return undefined;}}
window.StudioEditorUI={ids,setMulti,clearMulti,run,get multi(){return [...multi];}};

// ---------- Drawing on top of the canvas ----------
const NS='http://www.w3.org/2000/svg';
function svgEl(){return $('canvasMount').querySelector('svg');}
function overlay(){const svg=svgEl();if(!svg)return null;let g=svg.querySelector('g.editor-overlay');if(!g){g=doc.createElementNS(NS,'g');g.setAttribute('class','editor-overlay');g.setAttribute('pointer-events','none');svg.append(g);}return g;}
function drawOverlay(){const g=overlay();if(!g)return;const st=E.state(),size=C.canvasSize(st);let html='';
 for(const gd of st.guides||[])html+=gd.axis==='x'?`<line x1="${gd.at}" y1="0" x2="${gd.at}" y2="${size.height}" class="ed-ruler-guide"/>`:`<line x1="0" y1="${gd.at}" x2="${size.width}" y2="${gd.at}" class="ed-ruler-guide"/>`;
 const list=layersOf(ids());
 if(list.length>1){for(const t of list){const b=O.bounds(t);html+=`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" class="ed-multi"/>`;}const u=O.unionBounds(list);html+=`<rect x="${u.x-6}" y="${u.y-6}" width="${u.w+12}" height="${u.h+12}" class="ed-union"/>`;}
 else if(list.length===1&&list[0].group){const grp=st.layers.filter(t=>t.group===list[0].group);const u=O.unionBounds(grp);html+=`<rect x="${u.x-8}" y="${u.y-8}" width="${u.w+16}" height="${u.h+16}" class="ed-group"/>`;}
 for(const gd of guides)html+=gd.axis==='x'?`<line x1="${gd.at}" y1="0" x2="${gd.at}" y2="${size.height}" class="ed-snap"/>`:`<line x1="0" y1="${gd.at}" x2="${size.width}" y2="${gd.at}" class="ed-snap"/>`;
 if(pen&&pen.points.length){const pts=pen.points;let d=`M ${pts[0].x} ${pts[0].y}`;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];d+=(a.c2||b.c1)?` C ${(a.c2||a).x} ${(a.c2||a).y} ${(b.c1||b).x} ${(b.c1||b).y} ${b.x} ${b.y}`:` L ${b.x} ${b.y}`;}
  if(pen.hover)d+=` L ${pen.hover.x} ${pen.hover.y}`;html+=`<path d="${d}" class="ed-pen-line"/>`+pts.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="${i===0?9:6}" class="ed-pen-point${i===0?' first':''}"/>`+(p.c1?`<line x1="${p.x}" y1="${p.y}" x2="${p.c1.x}" y2="${p.c1.y}" class="ed-pen-handle"/><circle cx="${p.c1.x}" cy="${p.c1.y}" r="4" class="ed-pen-knob"/>`:'')+(p.c2?`<line x1="${p.x}" y1="${p.y}" x2="${p.c2.x}" y2="${p.c2.y}" class="ed-pen-handle"/><circle cx="${p.c2.x}" cy="${p.c2.y}" r="4" class="ed-pen-knob"/>`:'')).join('');}
 if(pathEdit){const t=st.layers.find(l=>l.id===pathEdit.id);if(t&&t.penPoints){const sx=t.w/(t.pathW||t.w),sy=t.h/(t.pathH||t.h);html+=t.penPoints.map((p,i)=>`<circle data-node="${i}" pointer-events="all" cx="${t.x+p.x*sx}" cy="${t.y+p.y*sy}" r="8" class="ed-node"/>`).join('');}}
 if(cropMode){const t=st.layers.find(l=>l.id===cropMode);if(t)html+=`<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" class="ed-crop"/>`;}
 g.innerHTML=html;
 // The page itself keeps the poster's look; the overlay is only for editing.
 toolbar();}
function point(e){const svg=svgEl();const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;return pt.matrixTransform(svg.getScreenCTM().inverse());}

// ---------- Pointer: shift-click, box select, moving many, snapping, crop, pen ----------
let gesture=null,lastPress={};
function onDown(e){if(e.button!==0||E.busy())return;const svg=svgEl();if(!svg)return;const p=point(e),st=E.state();
 if(pen){e.stopImmediatePropagation();e.preventDefault();penDown(p,e);return;}
 const node=e.target.closest?.('[data-node]');if(node&&pathEdit){e.stopImmediatePropagation();e.preventDefault();E.checkpoint();gesture={kind:'node',i:+node.dataset.node,start:p};$('canvasMount').setPointerCapture?.(e.pointerId);return;}
 const g=e.target.closest?.('[data-layer]'),resize=e.target.hasAttribute?.('data-resize');
 if(resize)return; // the app resizes
 const id=g?.dataset.layer,t=id&&st.layers.find(l=>l.id===id);
 // Two quick presses on the same picture start cropping; on a pen path, editing its points. (The canvas is redrawn
 // between presses, so the browser's own double-click event does not arrive.)
 const now=performance.now(),twice=t&&lastPress.id===t.id&&now-lastPress.at<420&&Math.hypot(e.clientX-lastPress.x,e.clientY-lastPress.y)<8;lastPress={id:t?.id,at:now,x:e.clientX,y:e.clientY};
 if(twice&&!e.shiftKey&&!t.locked){if(t.type==='image'&&!C.hasModel3d?.(t)&&t.role!=='background'&&cropMode!==t.id){e.stopImmediatePropagation();e.preventDefault();startCrop(t.id);return;}if(t.shape==='path'&&t.penPoints&&!pathEdit){e.stopImmediatePropagation();e.preventDefault();pathEdit={id:t.id};multi.clear();E.select(t.id);toast('Drag the points to reshape. Press Esc when done.');return;}}
 if(cropMode&&t&&t.id===cropMode){e.stopImmediatePropagation();e.preventDefault();E.checkpoint();gesture={kind:'crop',id,start:p,fx:t.focusX??.5,fy:t.focusY??.5,z:t.zoom||1};$('canvasMount').setPointerCapture?.(e.pointerId);return;}
 if(cropMode&&(!t||t.id!==cropMode))endCrop();
 if(e.shiftKey||e.ctrlKey||e.metaKey){if(!t)return;e.stopImmediatePropagation();e.preventDefault();const cur=ids();const set=new Set(cur);const grp=t.group?st.layers.filter(l=>l.group===t.group).map(l=>l.id):[t.id];const on=grp.every(x=>set.has(x));for(const x of grp)on?set.delete(x):set.add(x);setMulti([...set],on?[...set].pop():t.id);return;}
 if(!t){if(!g&&st.layers.length){e.stopImmediatePropagation();e.preventDefault();gesture={kind:'box',start:p,now:p};$('canvasMount').setPointerCapture?.(e.pointerId);}return;}
 const cur=ids();
 if(t.locked){if(multi.size)clearMulti();return;}
 // A group: first click takes the whole group, a second click on the same item takes only that item.
 let moving=null;
 if(cur.length>1&&cur.includes(t.id)){moving=cur;}
 else if(t.group){const grp=st.layers.filter(l=>l.group===t.group).map(l=>l.id);const whole=cur.length===grp.length&&grp.every(x=>cur.includes(x));if(whole&&E.selected()===t.id){gesture={kind:'solo',id:t.id,start:p,clientX:e.clientX,clientY:e.clientY};}moving=grp;multi=new Set(grp);E.select(t.id);}
 if(!moving){if(multi.size){multi.clear();}return;} // one layer: the app moves it; snapping below
 e.stopImmediatePropagation();e.preventDefault();
 const L=layersOf(moving).filter(l=>!l.locked);
 gesture={...(gesture||{}),kind:gesture?.kind==='solo'?'solo':'move',ids:L.map(l=>l.id),start:p,orig:L.map(l=>({id:l.id,x:l.x,y:l.y})),moved:false};
 $('canvasMount').setPointerCapture?.(e.pointerId);}
function onMove(e){const st=E.state();
 if(pen){pen.hover=point(e);if(pen.dragging){const p=point(e),a=pen.points[pen.points.length-1];a.c2={x:p.x,y:p.y};a.c1={x:2*a.x-p.x,y:2*a.y-p.y};}drawOverlay();return;}
 const d=E.drag();
 if(!gesture&&d&&d.moved&&!d.resize&&!e.altKey){const t=st.layers.find(l=>l.id===d.id);if(!t)return;const moving=d.groupSiblings?d.groupSiblings.map(s=>s.layer.id):[t.id];const s=O.snap(st,{ids:moving,dx:0,dy:0});guides=s.guides;if(s.dx||s.dy){for(const l of layersOf(moving)){l.x=Math.round(l.x+s.dx);l.y=Math.round(l.y+s.dy);}E.renderCanvas();}else drawOverlay();return;}
 if(!gesture)return;const p=point(e);
 if(gesture.kind==='box'){gesture.now=p;const g=overlay();if(!g)return;let r=g.querySelector('.ed-box');if(!r){r=doc.createElementNS(NS,'rect');r.setAttribute('class','ed-box');g.append(r);}const x=Math.min(p.x,gesture.start.x),y=Math.min(p.y,gesture.start.y);r.setAttribute('x',x);r.setAttribute('y',y);r.setAttribute('width',Math.abs(p.x-gesture.start.x));r.setAttribute('height',Math.abs(p.y-gesture.start.y));return;}
 if(gesture.kind==='crop'){const t=st.layers.find(l=>l.id===gesture.id);const z=t.zoom||1;if(z<=1){t.zoom=1.25;t.fit='cover';}const span=k=>Math.max(1,(k*(t.zoom||1)-k));t.focusX=Math.max(0,Math.min(1,gesture.fx-(p.x-gesture.start.x)/span(t.w)));t.focusY=Math.max(0,Math.min(1,gesture.fy-(p.y-gesture.start.y)/span(t.h)));t.fit='cover';E.renderCanvas();return;}
 if(gesture.kind==='node'){const t=st.layers.find(l=>l.id===pathEdit.id);const sx=t.w/(t.pathW||t.w),sy=t.h/(t.pathH||t.h);const pt=t.penPoints[gesture.i];pt.x=(p.x-t.x)/sx;pt.y=(p.y-t.y)/sy;delete pt.c1;delete pt.c2;rebuildPath(t);E.renderCanvas();return;}
 if(gesture.kind==='move'||gesture.kind==='solo'){const dx=p.x-gesture.start.x,dy=p.y-gesture.start.y;if(!gesture.moved&&Math.abs(dx)+Math.abs(dy)<3)return;if(!gesture.moved){E.checkpoint();gesture.moved=true;}
  for(const o of gesture.orig){const l=st.layers.find(x=>x.id===o.id);if(l){l.x=o.x;l.y=o.y;}}
  const s=e.altKey?{dx,dy,guides:[]}:O.snap(st,{ids:gesture.ids,dx,dy});guides=s.guides;
  for(const o of gesture.orig){const l=st.layers.find(x=>x.id===o.id);if(l){l.x=Math.round(o.x+s.dx);l.y=Math.round(o.y+s.dy);}}E.renderCanvas();}}
function onUp(e){if(pen){if(pen.dragging){pen.dragging=false;}return;}
 if(!gesture){if(guides.length){guides=[];setTimeout(drawOverlay,0);}return;}const g=gesture;gesture=null;guides=[];const st=E.state();
 if(g.kind==='box'){const x0=Math.min(g.start.x,g.now.x),y0=Math.min(g.start.y,g.now.y),x1=Math.max(g.start.x,g.now.x),y1=Math.max(g.start.y,g.now.y);
  if(x1-x0<4&&y1-y0<4){multi.clear();E.select(null);return;}
  const hit=st.layers.filter(t=>selectable(t)&&(()=>{const b=O.bounds(t);return b.x<x1&&b.r>x0&&b.y<y1&&b.b>y0;})()).map(t=>t.id);
  const all=O.expandGroups(st,hit);if(!all.length){E.select(null);E.renderCanvas();return;}setMulti(all,all[all.length-1]);return;}
 if(g.kind==='crop'||g.kind==='node'){E.saveLocal();E.renderInspector();return;}
 if((g.kind==='move'||g.kind==='solo')&&g.moved){E.saveLocal();E.renderLayers();E.renderInspector();drawOverlay();return;}
 if(g.kind==='solo'&&!g.moved){multi.clear();E.select(g.id);return;}
 drawOverlay();}
function bindPointer(){const m=$('canvasMount');m.addEventListener('pointerdown',onDown,true);m.addEventListener('pointermove',onMove);m.addEventListener('pointerup',onUp);m.addEventListener('pointercancel',onUp);
 m.addEventListener('dblclick',e=>{const g=e.target.closest?.('[data-layer]');const t=g&&E.state().layers.find(l=>l.id===g.dataset.layer);if(t&&t.type==='image'&&!C.hasModel3d?.(t)){startCrop(t.id);e.stopImmediatePropagation();}else if(t&&t.shape==='path'&&t.penPoints){pathEdit={id:t.id};multi.clear();E.select(t.id);toast('Drag the points to reshape. Press Esc when done.');e.stopImmediatePropagation();}},true);}

// ---------- Crop ----------
function startCrop(id){cropMode=id;multi.clear();E.select(id);const t=E.state().layers.find(l=>l.id===id);if(t&&!(t.zoom>1)){run({op:'crop',id,zoom:1.25},{keep:false});}toast('Drag the picture to choose what shows. Use the zoom slider to crop closer. Press Esc or Enter when done.');drawOverlay();}
function endCrop(){if(!cropMode)return;cropMode=null;drawOverlay();}

// ---------- Pen ----------
function startPen(){pen={points:[],hover:null,dragging:false};multi.clear();E.select(null);doc.body.classList.add('ed-pen-on');toast('Pen: click to add points, drag for curves. Click the first point to close the shape, Enter to finish, Esc to cancel.');drawOverlay();}
function penDown(p,e){if(pen.points.length>2){const f=pen.points[0];const k=svgEl().getScreenCTM().a||1;if(Math.hypot(p.x-f.x,p.y-f.y)<12/k){finishPen(true);return;}}pen.points.push({x:Math.round(p.x),y:Math.round(p.y)});pen.dragging=true;drawOverlay();}
function finishPen(closed){const pts=pen?pen.points:[];pen=null;doc.body.classList.remove('ed-pen-on');if(pts.length<2){drawOverlay();if(pts.length)toast('A path needs at least two points.');return;}
 const id=run({op:'penPath',points:pts,closed,color:closed?'#ff914d':'#111111',strokeWidth:closed?0:6},{keep:false});if(id){const st=E.state();const t=st.layers.find(l=>l.id===id);if(t){const x0=Math.min(...pts.map(p=>p.x)),y0=Math.min(...pts.map(p=>p.y));t.penPoints=pts.map(p=>({x:p.x-x0,y:p.y-y0,...(p.c1?{c1:{x:p.c1.x-x0,y:p.c1.y-y0}}:{}),...(p.c2?{c2:{x:p.c2.x-x0,y:p.c2.y-y0}}:{})}));t.penClosed=closed;E.saveLocal();}E.select(id);}}
function rebuildPath(t){const pts=t.penPoints;let d=`M ${pts[0].x} ${pts[0].y}`;const seg=(a,b)=>(a.c2||b.c1)?` C ${(a.c2||a).x} ${(a.c2||a).y} ${(b.c1||b).x} ${(b.c1||b).y} ${b.x} ${b.y}`:` L ${b.x} ${b.y}`;for(let i=1;i<pts.length;i++)d+=seg(pts[i-1],pts[i]);if(t.penClosed!==false)d+=seg(pts[pts.length-1],pts[0])+' Z';
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),x0=Math.min(...xs),y0=Math.min(...ys);if(x0||y0){const sx=t.w/(t.pathW||t.w),sy=t.h/(t.pathH||t.h);for(const p of pts){p.x-=x0;p.y-=y0;for(const c of [p.c1,p.c2])if(c){c.x-=x0;c.y-=y0;}}t.x+=x0*sx;t.y+=y0*sy;return rebuildPath(t);}
 const w=Math.max(1,Math.max(...xs)),h=Math.max(1,Math.max(...ys));const sx=t.w/(t.pathW||t.w),sy=t.h/(t.pathH||t.h);t.pathW=w;t.pathH=h;t.w=Math.max(1,w*sx);t.h=Math.max(1,h*sy);t.d=d;}

// ---------- Keyboard and clipboard ----------
const typing=()=>/INPUT|TEXTAREA|SELECT/.test(doc.activeElement?.tagName||'')||doc.activeElement?.isContentEditable||doc.querySelector('dialog[open]');
function onKey(e){if(typing())return;const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
 if(pen){if(e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();finishPen(false);}else if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();pen=null;doc.body.classList.remove('ed-pen-on');drawOverlay();toast('Pen cancelled.');}else if(e.key==='Backspace'){e.preventDefault();e.stopImmediatePropagation();pen.points.pop();drawOverlay();}return;}
 if((cropMode||pathEdit)&&(e.key==='Escape'||e.key==='Enter')){e.preventDefault();e.stopImmediatePropagation();endCrop();if(pathEdit){pathEdit=null;E.saveLocal();drawOverlay();}return;}
 const sel=ids(),many=sel.length>1;const stop=()=>{e.preventDefault();e.stopImmediatePropagation();};
 if(mod&&k==='a'){stop();const all=E.state().layers.filter(selectable).map(t=>t.id);if(all.length)setMulti(all,all[all.length-1]);return;}
 if(mod&&k==='g'){stop();if(e.shiftKey)run({op:'ungroup',ids:sel});else if(sel.length>1){run({op:'group',ids:sel});toast('Grouped. Click once to move the group, click again to pick one item.');}else toast('Choose two or more layers to group: Shift-click or drag a box around them.');return;}
 if(mod&&e.altKey&&k==='c'){stop();copyStyleNow();return;}
 if(mod&&e.altKey&&k==='v'){stop();pasteStyleNow();return;}
 if(mod&&(e.key===']'||e.key==='[')){stop();if(sel.length)run({op:'order',ids:sel,to:e.key===']'?(e.shiftKey?'front':'forward'):(e.shiftKey?'back':'backward')});return;}
 if(e.shiftKey&&!mod&&(k==='h'||k==='v')&&sel.length){stop();run({op:'flip',ids:sel,axis:k==='h'?'horizontal':'vertical'});return;}
 if(!mod&&!e.altKey&&k==='p'&&!e.shiftKey){stop();startPen();return;}
 if(e.key==='?'){stop();shortcuts();return;}
 if(!many){if(e.key==='Escape'&&multi.size)clearMulti();return;}
 if(e.key==='Escape'){stop();multi.clear();E.select(null);return;}
 if(['Delete','Backspace'].includes(e.key)){stop();const locked=layersOf(sel).some(t=>t.locked);if(locked)return toast('Unlock the layers before deleting.');run({op:'delete',ids:sel},{keep:false,select:null});multi.clear();return;}
 if(mod&&k==='d'){stop();const made=run({op:'duplicate',ids:sel},{keep:false});if(made)setMulti(made,made[made.length-1]);return;}
 if(['arrowleft','arrowright','arrowup','arrowdown'].includes(k)){stop();const st=e.shiftKey?10:1;run({op:'move',ids:sel,dx:k==='arrowleft'?-st:k==='arrowright'?st:0,dy:k==='arrowup'?-st:k==='arrowdown'?st:0});return;}}
function onCopy(e){if(typing())return;const sel=ids();if(!sel.length)return;try{const clip=O.apply(E.state(),{op:'copy',ids:sel}).result;clipboardMemory=clip;e.clipboardData.setData('text/plain',JSON.stringify(clip));e.preventDefault();toast(clip.layers.length===1?'Copied. Paste it here or into another poster with Ctrl V.':`Copied ${clip.layers.length} layers. Paste them here or into another poster with Ctrl V.`);if(e.type==='cut'){run({op:'delete',ids:sel},{keep:false,select:null});multi.clear();}}catch(err){toast(err.message);}}
function onPaste(e){if(typing())return;const text=e.clipboardData?.getData('text/plain')||'';let clip=null;try{const v=JSON.parse(text);if(v&&v.kind==='doom-studio-layers/1')clip=v;}catch(_){}
 if(!clip&&!text&&clipboardMemory&&!(e.clipboardData?.files?.length))clip=clipboardMemory;if(!clip)return;e.preventDefault();e.stopImmediatePropagation();
 // Pasted onto the same spot it came from, it lands slightly offset; into another poster, in the same place.
 const same=clip.layers.every(l=>E.state().layers.some(t=>t.id===l.id));const made=run({op:'paste',clipboard:clip,dx:same?24:0,dy:same?24:0},{keep:false});if(made){clipboardMemory={...clip,layers:clip.layers.map(l=>({...l,x:l.x+24,y:l.y+24}))};setMulti(made,made[made.length-1]);}}
function copyStyleNow(){const id=E.selected();if(!id)return toast('Choose the layer whose look you want to copy.');styleMemory=run({op:'copyStyle',id},{quiet:false});if(styleMemory){doc.body.classList.add('ed-has-style');toast('Style copied. Choose other layers and press Paste style (Ctrl Alt V).');drawOverlay();}}
function pasteStyleNow(){if(!styleMemory)return toast('Copy a style first: choose a layer and press Copy style.');const sel=ids();if(!sel.length)return toast('Choose the layers that should get this style.');run({op:'pasteStyle',style:styleMemory,ids:sel});toast('Style applied.');}

// ---------- Floating toolbar ----------
let bar=null;
function toolbar(){const vp=doc.querySelector('main.workspace')||$('canvasViewport');if(!vp)return;if(!bar){bar=doc.createElement('div');bar.className='ed-toolbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Selection tools');vp.append(bar);bar.addEventListener('pointerdown',e=>e.stopPropagation());}
 const sel=ids(),L=layersOf(sel);if(!L.length||pen){bar.hidden=true;return;}bar.hidden=false;const many=L.length>1,t=L[0];const grouped=L.every(l=>l.group&&l.group===L[0].group)&&L.length===E.state().layers.filter(l=>l.group===L[0].group).length;
 const b=(label,ic,fn,on)=>`<button type="button" data-act="${fn}" title="${esc(label)}" aria-label="${esc(label)}"${on?' aria-pressed="true"':''}>${icon(ic)}</button>`;
 let h=`<span class="ed-count">${many?(grouped?'Group of '+L.length:L.length+' selected'):esc((t.name||t.text||t.type).split('\n')[0].slice(0,22))}</span>`;
 h+=`<span class="ed-sep"></span>`+b(many?'Align left (to each other)':'Align left on the page',I.alignLeft,'align:left')+b('Align centres',I.alignCenter,'align:center')+b('Align right',I.alignRight,'align:right')+b('Align top',I.alignTop,'align:top')+b('Align middles',I.alignMiddle,'align:middle')+b('Align bottom',I.alignBottom,'align:bottom');
 if(L.length>2)h+=b('Space evenly across',I.distH,'dist:horizontal')+b('Space evenly down',I.distV,'dist:vertical');
 h+=`<span class="ed-sep"></span>`+(many?(grouped?b('Ungroup (Ctrl Shift G)',I.ungroup,'ungroup'):b('Group (Ctrl G)',I.group,'group')):'')+b('Flip left to right (Shift H)',I.flipH,'flip:horizontal')+b('Flip upside down (Shift V)',I.flipV,'flip:vertical');
 if(many&&L.every(l=>l.type==='shape'))h+=`<span class="ed-sep"></span>`+b('Combine into one shape',I.union,'combine:union')+b('Cut the top shapes out of the bottom one',I.subtract,'combine:subtract')+b('Keep only the overlap',I.intersect,'combine:intersect')+b('Keep everything but the overlap',I.exclude,'combine:exclude');
 h+=`<span class="ed-sep"></span>`+(!many?b('Copy style (Ctrl Alt C)',I.copyStyle,'copystyle'):'')+(styleMemory?b('Paste style (Ctrl Alt V)',I.pasteStyle,'pastestyle'):'');
 if(!many&&t.type==='image'&&!C.hasModel3d?.(t))h+=b(cropMode?'Finish crop':'Crop (double-click the picture)',I.crop,'crop',!!cropMode);
 if(L.some(l=>l.anim))h+=b('Play animation',I.play,'play');
 h+=b('Duplicate (Ctrl D)',I.dup,'dup')+b('Delete (Del)',I.trash,'del');
 if(bar._html!==h){bar.innerHTML=h;bar._html=h;}}
function toolbarClick(e){const btn=e.target.closest?.('[data-act]');if(!btn)return;const [a,arg]=btn.dataset.act.split(':'),sel=ids();
 if(a==='align')run({op:'align',ids:sel,edge:arg,relativeTo:sel.length>1?'selection':'page'});
 else if(a==='dist')run({op:'distribute',ids:sel,axis:arg});
 else if(a==='group'){run({op:'group',ids:sel});toast('Grouped. Click once to move the group, click again to pick one item.');}
 else if(a==='ungroup')run({op:'ungroup',ids:sel});
 else if(a==='flip')run({op:'flip',ids:sel,axis:arg});
 else if(a==='combine'){const id=run({op:'combine',ids:sel,mode:arg},{keep:false});if(id){multi.clear();E.select(id);}}
 else if(a==='copystyle')copyStyleNow();else if(a==='pastestyle')pasteStyleNow();
 else if(a==='crop'){cropMode?endCrop():startCrop(sel[0]);}
 else if(a==='play')playAnimation();
 else if(a==='dup'){const made=run({op:'duplicate',ids:sel},{keep:false});if(made)setMulti(made,made[made.length-1]);}
 else if(a==='del'){if(layersOf(sel).some(t=>t.locked))return toast('Unlock the layers before deleting.');run({op:'delete',ids:sel},{keep:false,select:null});multi.clear();}}

// ---------- Inspector ----------
function section(root,key,title,open){const box=doc.createElement('details');box.className='insp-section ed-section';const mem=JSON.parse(localStorage.getItem('doom-editor-open')||'{}');box.open=mem[key]??open;const top=doc.createElement('summary');top.textContent=title;top.onclick=()=>{mem[key]=!box.open;localStorage.setItem('doom-editor-open',JSON.stringify(mem));};const body=doc.createElement('div');body.className='insp-body';box.append(top,body);root.append(box);return body;}
function slider(body,label,value,min,max,step,on,fmt=v=>v){const w=doc.createElement('div');w.className='field ed-slider';const id='ed-'+label.replace(/\W+/g,'-').toLowerCase();w.innerHTML=`<label for="${id}">${esc(label)}<output>${esc(fmt(value))}</output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;const input=w.querySelector('input'),out=w.querySelector('output');let started=false;
 input.oninput=()=>{const v=+input.value;out.textContent=fmt(v);if(!started){E.checkpoint();started=true;}on(v,false);};input.onchange=()=>{started=false;on(+input.value,true);};input.ondblclick=()=>{input.value=input.defaultValue=String(min<0?0:value);};body.append(w);return input;}
function live(fn){const t=E.state().layers.find(l=>l.id===E.selected());if(!t)return;fn(t);E.renderCanvas();E.scheduleLiveSave();}
function done(){E.saveLocal();E.renderLayers();}
function chips(body,label,options,current,on,cls=''){const w=doc.createElement('div');w.className='field ed-chips '+cls;w.innerHTML=(label?`<span class="ed-label">${esc(label)}</span>`:'')+`<div class="ed-chip-row" role="group" aria-label="${esc(label||'Options')}">${options.map(([v,txt,title])=>`<button type="button" data-v="${esc(v)}" aria-pressed="${String(v)===String(current)}" title="${esc(title||txt)}">${txt}</button>`).join('')}</div>`;w.querySelector('.ed-chip-row').onclick=e=>{const b=e.target.closest('button');if(b)on(b.dataset.v);};body.append(w);return w;}
function colorField(body,label,value,on){const w=doc.createElement('div');w.className='field half ed-color';const id='ed-c-'+label.replace(/\W+/g,'-').toLowerCase();w.innerHTML=`<label for="${id}">${esc(label)}</label><input id="${id}" type="color" value="${esc(value)}">`;const input=w.querySelector('input');let started=false;input.oninput=()=>{if(!started){E.checkpoint();started=true;}on(input.value,false);};input.onchange=()=>{started=false;on(input.value,true);};body.append(w);return input;}
function buttons(body,list){const w=doc.createElement('div');w.className='ed-buttons';for(const [label,fn,cls] of list){const b=doc.createElement('button');b.type='button';b.textContent=label;if(cls)b.className=cls;b.onclick=fn;w.append(b);}body.append(w);return w;}
const commitSet=(props)=>run({op:'set',ids:ids(),props});

// ---------- Auto layout: a frame that stacks its layers with even gaps and grows to fit ----------
const frameOf=id=>E.state().layers.find(f=>f.autoLayout&&f.autoLayout.children.includes(id));
function stackFrame(direction,list){const L=layersOf(list||ids()).filter(l=>l.role!=='background'&&!l.autoLayout);if(L.length<2){toast('Choose two or more layers to stack.');return;}
 const u=O.unionBounds(L),pad=24,sorted=[...L].sort((a,b)=>direction==='row'?(a.x-b.x)||(a.y-b.y):(a.y-b.y)||(a.x-b.x));
 const frame=C.layer('shape',{shape:'rectangle',x:Math.round(u.x-pad),y:Math.round(u.y-pad),w:Math.round(u.w+2*pad),h:Math.round(u.h+2*pad),color:'#ffffff',noFill:true,stroke:'#9aa3af',strokeWidth:1,name:direction==='row'?'Row':'Column'});
 const s=JSON.parse(JSON.stringify(E.state())),at=Math.min(...L.map(l=>s.layers.findIndex(x=>x.id===l.id)));s.layers.splice(at,0,frame);
 try{const {state}=O.apply(s,{op:'autoLayout',frame:frame.id,children:sorted.map(l=>l.id),direction,gap:16,padding:pad,align:'start'});E.replace(state,{select:frame.id});toast('Stacked in a frame. Set the gap, padding and direction on the right. Ctrl+Z undoes it.');}catch(e){toast(e.message);}}
function autoMulti(root,L){if(L.filter(l=>l.role!=='background'&&!l.autoLayout).length<2)return;const b=section(root,'m-auto','Auto layout',true);
 const hint=doc.createElement('p');hint.className='ed-hint';hint.textContent='Puts the layers in a frame with even gaps. The frame grows when text gets longer.';b.append(hint);
 buttons(b,[['Stack down',()=>stackFrame('column')],['Stack across',()=>stackFrame('row')]]);}
function autoFrame(root,t){const a=t.autoLayout,b=section(root,'s-auto','Auto layout',true);
 const set=(patch)=>run({op:'autoLayout',frame:t.id,children:a.children,direction:a.direction,gap:a.gap??16,padding:a.padding??24,align:a.align||'start',hug:a.hug!==false,...patch});
 chips(b,'Direction',[['column','Down'],['row','Across']],a.direction,v=>set({direction:v}));
 chips(b,'Line up',[['start',a.direction==='row'?'Top':'Left'],['center','Centre'],['end',a.direction==='row'?'Bottom':'Right']],a.align||'start',v=>set({align:v}));
 slider(b,'Gap',a.gap??16,0,200,1,(v,final)=>{if(final)set({gap:v});else live(x=>{x.autoLayout.gap=v;O.relayout(E.state());});},v=>v+' px');
 slider(b,'Padding',a.padding??24,0,200,1,(v,final)=>{if(final)set({padding:v});else live(x=>{x.autoLayout.padding=v;O.relayout(E.state());});},v=>v+' px');
 chips(b,'Size',[['hug','Fit the layers'],['fixed','Keep my size']],a.hug===false?'fixed':'hug',v=>set({hug:v==='hug'}));
 const hint=doc.createElement('p');hint.className='ed-hint';hint.textContent=a.children.length+' layers inside. Choose one to move it earlier or later, or take it out.';b.append(hint);
 buttons(b,[['Select the layers',()=>setMulti(a.children,a.children[0])],['Remove auto layout',()=>{const s=JSON.parse(JSON.stringify(E.state())),f=s.layers.find(x=>x.id===t.id);delete f.autoLayout;E.replace(s);toast('Auto layout removed. The layers stay where they are.');}]]);}
function autoChild(root,t){const f=frameOf(t.id);if(!f)return;const a=f.autoLayout,i=a.children.indexOf(t.id),b=section(root,'s-auto-child','In auto layout',true);
 const order=(to)=>{const kids=[...a.children];kids.splice(i,1);kids.splice(to,0,t.id);run({op:'autoLayout',frame:f.id,children:kids,direction:a.direction,gap:a.gap??16,padding:a.padding??24,align:a.align||'start',hug:a.hug!==false},{select:t.id});};
 const earlier=a.direction==='row'?'Move left':'Move up',later=a.direction==='row'?'Move right':'Move down';
 buttons(b,[[earlier,()=>i>0&&order(i-1)],[later,()=>i<a.children.length-1&&order(i+1)],['Take out',()=>run({op:'autoLayout',frame:f.id,children:a.children.filter(x=>x!==t.id),direction:a.direction,gap:a.gap??16,padding:a.padding??24,align:a.align||'start',hug:a.hug!==false},{select:t.id})],['Select the frame',()=>E.select(f.id)]]);}
// Edits made straight on the canvas (dragging, typing) skip StudioOps, so the stacks are put right after them.
let relayoutBusy=false;function relayoutLive(){if(relayoutBusy||E.drag()||!E.state().layers.some(l=>l.autoLayout))return;const s=JSON.parse(JSON.stringify(E.state()));O.relayout(s);if(JSON.stringify(s.layers)===JSON.stringify(E.state().layers))return;relayoutBusy=true;try{E.replace(s,{undo:false});}catch(_){}relayoutBusy=false;}

function inspector(){const root=$('inspectorFields');if(!root)return;const L=layersOf(ids());
 if(L.length>1){multiPanel(root,L);autoMulti(root,L);return;}
 const t=L[0];if(!t)return;
 // Plain names for the type, also for path shapes.
 if(t.type==='text')textPanels(root,t);
 if(t.type==='image'&&!C.hasModel3d?.(t)&&t.role!=='background')photoPanels(root,t);
 if(t.type==='shape')shapePanels(root,t);
 if(t.autoLayout)autoFrame(root,t);else autoChild(root,t);
 commonPanels(root,t);}
function multiPanel(root,L){$('emptyInspector')?.classList.add('hidden');root.classList.remove('hidden');$('selectionType').textContent=L.length+' layers selected';root.replaceChildren();
 const st=E.state(),grouped=L.every(l=>l.group&&l.group===L[0].group);
 const intro=doc.createElement('p');intro.className='ed-hint';intro.textContent=grouped?'This group moves as one. Click an item again to change it on its own.':'Shift-click adds or removes a layer. Drag a box on empty canvas to choose many.';root.append(intro);
 const a=section(root,'m-align','Line up',true);const grid=doc.createElement('div');grid.className='ed-icon-grid';
 const items=[['Left',I.alignLeft,()=>run({op:'align',ids:ids(),edge:'left'})],['Centre',I.alignCenter,()=>run({op:'align',ids:ids(),edge:'center'})],['Right',I.alignRight,()=>run({op:'align',ids:ids(),edge:'right'})],['Top',I.alignTop,()=>run({op:'align',ids:ids(),edge:'top'})],['Middle',I.alignMiddle,()=>run({op:'align',ids:ids(),edge:'middle'})],['Bottom',I.alignBottom,()=>run({op:'align',ids:ids(),edge:'bottom'})],['Space across',I.distH,()=>run({op:'distribute',ids:ids(),axis:'horizontal'})],['Space down',I.distV,()=>run({op:'distribute',ids:ids(),axis:'vertical'})]];
 for(const [label,ic,fn] of items){const b=doc.createElement('button');b.type='button';b.innerHTML=icon(ic)+`<span>${label}</span>`;b.onclick=fn;grid.append(b);}a.append(grid);
 const toPage=doc.createElement('div');toPage.className='ed-buttons';toPage.innerHTML='<button type="button">Centre all on the page</button>';toPage.firstChild.onclick=()=>{const sel=ids(),u=O.unionBounds(layersOf(sel)),size=C.canvasSize(E.state());run({op:'move',ids:sel,dx:Math.round(size.width/2-u.cx),dy:Math.round(size.height/2-u.cy)});};a.append(toPage);
 const g=section(root,'m-group','Group and arrange',true);
 buttons(g,[[grouped?'Ungroup':'Group',()=>run({op:grouped?'ungroup':'group',ids:ids()})],['Bring to front',()=>run({op:'order',ids:ids(),to:'front'})],['Send to back',()=>run({op:'order',ids:ids(),to:'back'})],['Flip ↔',()=>run({op:'flip',ids:ids(),axis:'horizontal'})],['Flip ↕',()=>run({op:'flip',ids:ids(),axis:'vertical'})],['Duplicate',()=>{const m=run({op:'duplicate',ids:ids()},{keep:false});if(m)setMulti(m,m[m.length-1]);}],['Delete',()=>{run({op:'delete',ids:ids()},{keep:false,select:null});multi.clear();},'ed-danger']]);
 if(L.every(l=>l.type==='shape')){const c=section(root,'m-combine','Combine shapes',true);const row=doc.createElement('div');row.className='ed-icon-grid';for(const [label,ic,mode] of [['Join',I.union,'union'],['Cut out',I.subtract,'subtract'],['Overlap',I.intersect,'intersect'],['Exclude',I.exclude,'exclude']]){const b=doc.createElement('button');b.type='button';b.innerHTML=icon(ic)+`<span>${label}</span>`;b.title={union:'Merge into one shape',subtract:'The top shapes cut holes in the bottom one',intersect:'Keep only where they overlap',exclude:'Keep everything except the overlap'}[mode];b.onclick=()=>{const id=run({op:'combine',ids:ids(),mode},{keep:false});if(id){multi.clear();E.select(id);}};row.append(b);}c.append(row);}
 const s=section(root,'m-style','Look of all',true);
 slider(s,'Opacity',Math.round((L[0].opacity??1)*100),0,100,1,(v,end)=>{for(const l of layersOf(ids()))l.opacity=v/100;E.renderCanvas();if(end)done();},v=>v+'%');
 const colorable=L.filter(l=>l.type!=='image');if(colorable.length)colorField(s,'Colour of all',colorable[0].color||'#000000',(v,end)=>{for(const l of layersOf(ids()))if(l.type!=='image'){l.color=v;delete l.previewSrc;}E.renderCanvas();if(end)done();});
 buttons(s,[['Copy style of first',()=>{styleMemory=O.apply(E.state(),{op:'copyStyle',id:ids()[0]}).result;toast('Style copied.');}],...(styleMemory?[['Paste style on all',pasteStyleNow]]:[])]);
 const comp=section(root,'m-component','Reusable component',false);
 const hint=doc.createElement('p');hint.className='ed-hint';hint.textContent='Save these layers as a component, then place copies on any page. Change one copy and press "Update every copy".';comp.append(hint);
 buttons(comp,[['Make a component',async()=>{const name=await ask('Name this component','Name','Card');if(name===null)return;const id=run({op:'makeComponent',ids:ids(),name:name||'Component'});if(id)toast('Component saved. Place copies from "Reusable component" on any page.');}],...(L.some(l=>l.symbol)?[['Update every copy',()=>{const n=run({op:'syncComponent',id:ids()[0]});if(n!==undefined)toast(n?`Updated ${n} other ${n===1?'copy':'copies'}.`:'No other copies to update.');}],['Detach from component',()=>run({op:'detachComponent',ids:ids()})]]:[])]);
 componentsList(comp);}
function componentsList(body){const st=E.state();if(!(st.symbols||[]).length)return;const w=doc.createElement('div');w.className='ed-components';w.innerHTML='<span class="ed-label">Place a copy</span>';for(const c of st.symbols){const b=doc.createElement('button');b.type='button';b.textContent=c.name;b.onclick=()=>{const size=C.canvasSize(E.state());const made=run({op:'insertComponent',component:c.id,x:Math.round((size.width-c.w)/2),y:Math.round((size.height-c.h)/2)},{keep:false});if(made)setMulti(made,made[0]);};w.append(b);}body.append(w);}

function textPanels(root,t){
 const s=section(root,'t-spacing','Spacing, case and lists',true);
 slider(s,'Letter spacing',t.letterSpacing||0,-20,80,0.5,(v,end)=>{live(l=>{l.letterSpacing=v||undefined;if(!v)delete l.letterSpacing;delete l.previewSrc;});if(end)done();},v=>v+' px');
 slider(s,'Line height',t.lineHeight||1.22,0.7,3,0.02,(v,end)=>{live(l=>{l.lineHeight=Math.abs(v-1.22)<.005?undefined:v;if(l.lineHeight===undefined)delete l.lineHeight;});if(end)done();},v=>(+v).toFixed(2));
 chips(s,'Case',[['none','Aa','As typed'],['upper','AA','All capitals'],['lower','aa','Small letters'],['title','Ab','Capital first letters']],t.textCase||'none',v=>commitSet({textCase:v==='none'?null:v}));
 chips(s,'Lines',[['underline','<u>U</u>','Underline'],['strike','<s>S</s>','Strikethrough'],['bullet','• List','Bullet list'],['number','1. List','Numbered list']],'',v=>{if(v==='underline'||v==='strike')commitSet({[v]:t[v]?null:true});else commitSet({list:t.list===v?null:v});}).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v==='underline'?!!t.underline:b.dataset.v==='strike'?!!t.strike:t.list===b.dataset.v)));
 const m=section(root,'t-mixed','Style some of the words',false);
 const hint=doc.createElement('p');hint.className='ed-hint';hint.textContent='Select words in the text box above, then choose how they look.';m.append(hint);
 const pick=()=>{const box=$('prop-text');if(!box)return null;const a=box.selectionStart,b=box.selectionEnd;if(a===b){toast('First select some words in the text box.');return null;}return [a,b];};
 const runStyle=style=>{const r=pick();if(!r)return;run({op:'styleText',id:t.id,start:r[0],end:r[1],style});};
 const row=doc.createElement('div');row.className='ed-chip-row';row.innerHTML='<button type="button" data-s="b" title="Bold"><b>B</b></button><button type="button" data-s="i" title="Italic"><i>I</i></button><button type="button" data-s="u" title="Underline"><u>U</u></button><button type="button" data-s="s" title="Strikethrough"><s>S</s></button><input type="color" value="#ff914d" title="Colour of the selected words" aria-label="Colour of the selected words"><button type="button" data-s="c" title="Use this colour">Colour</button><button type="button" data-s="x" title="Clear the styles of the selected words">Clear</button>';
 row.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault();});// keep the words selected
 row.onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.s;if(k==='b')runStyle({weight:t.weight>=700?400:800});else if(k==='i')runStyle({italic:true});else if(k==='u')runStyle({underline:true});else if(k==='s')runStyle({strike:true});else if(k==='c')runStyle({color:row.querySelector('input').value});else if(k==='x')runStyle({weight:null,italic:null,underline:null,strike:null,color:null});};m.append(row);
 if(Array.isArray(t.runs))buttons(m,[['Remove all word styles',()=>commitSet({runs:null})]]);
 const fx=section(root,'t-effects','Text effects',!!t.effect);
 const grid=doc.createElement('div');grid.className='ed-effects';
 for(const name of P.TEXT_EFFECTS){const b=doc.createElement('button');b.type='button';b.setAttribute('aria-pressed',String((t.effect||'none')===name));b.title=name;const sample={...t,id:'fx'+name,text:'Ag',x:0,y:0,w:90,h:60,size:46,align:'center',effect:name==='none'?undefined:name,runs:undefined,list:undefined,curve:undefined,rotation:0,opacity:1,letterSpacing:undefined,lineHeight:undefined};
  let pic='';try{pic=C.drawLayerFlat?C.drawLayerFlat(sample):'';}catch(_){}b.innerHTML=`<svg viewBox="-6 -6 102 72" aria-hidden="true">${pic}</svg><span>${name==='none'?'None':name[0].toUpperCase()+name.slice(1)}</span>`;b.onclick=()=>commitSet({effect:name==='none'?null:name});grid.append(b);}
 fx.append(grid);
 if(t.effect&&t.effect!=='none'&&t.effect!=='lift'&&t.effect!=='glitch')colorField(fx,'Effect colour',t.effectColor||(t.effect==='highlight'?'#ffe14d':t.effect==='shadow'||t.effect==='outline'?'#111111':t.color),(v,end)=>{live(l=>l.effectColor=v);if(end)done();});
 const gr=section(root,'t-gradient','Gradient and curve',!!(t.gradient||t.curve));
 const g=t.gradient;chips(gr,'Fill',[['solid','Solid colour'],['linear','Gradient'],['radial','Round gradient']],g?(g.type||'linear'):'solid',v=>commitSet({gradient:v==='solid'?null:{from:g?.from||t.color,to:g?.to||'#ff914d',angle:g?.angle??90,type:v}}));
 if(g){colorField(gr,'From',g.from,(v,end)=>{live(l=>l.gradient={...l.gradient,from:v});if(end)done();});colorField(gr,'To',g.to,(v,end)=>{live(l=>l.gradient={...l.gradient,to:v});if(end)done();});if(g.type!=='radial')slider(gr,'Angle',g.angle??90,0,360,1,(v,end)=>{live(l=>l.gradient={...l.gradient,angle:v});if(end)done();},v=>v+'°');}
 slider(gr,'Curve',t.curve||0,-100,100,1,(v,end)=>{live(l=>{if(v)l.curve=v;else delete l.curve;});if(end)done();},v=>v?((v>0?'Arch ':'Smile ')+Math.abs(v)):'Straight');
 fontUpload(root,t);}
function fontUpload(root,t){const sel=$('prop-font');if(!sel)return;const st=E.state();for(const f of st.customFonts||[]){if(![...sel.options].some(o=>o.value===f.family)){const o=doc.createElement('option');o.value=f.family;o.textContent=f.family+' (uploaded)';sel.append(o);}}sel.value=t.font;
 if(![...sel.options].some(o=>o.value==='__upload')){const o=doc.createElement('option');o.value='__upload';o.textContent='Upload a font…';sel.append(o);}
 sel.addEventListener('change',e=>{if(sel.value==='__upload'){e.stopImmediatePropagation();sel.value=t.font;uploadFont(t.id);}},true);sel.addEventListener('input',e=>{if(sel.value==='__upload'){e.stopImmediatePropagation();sel.value=t.font;}},true);}
async function registerFonts(st){if(!doc.fonts||!window.FontFace)return;for(const f of st.customFonts||[]){if(registerFonts.done.has(f.family+f.src.length))continue;try{const face=new FontFace(f.family,`url(${f.src})`,{weight:'100 900'});await face.load();doc.fonts.add(face);registerFonts.done.add(f.family+f.src.length);}catch(_){}}}
registerFonts.done=new Set();
function uploadFont(layerId){const input=doc.createElement('input');input.type='file';input.accept='.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2';input.onchange=async()=>{const file=input.files[0];if(!file)return;if(file.size>8e6)return toast('That font file is larger than 8 MB.');
  const ext=(file.name.split('.').pop()||'').toLowerCase();if(!['ttf','otf','woff','woff2'].includes(ext))return toast('Choose a TTF, OTF, WOFF or WOFF2 font file.');
  const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file);});const src=data.replace(/^data:[^;]*;/,`data:font/${ext};`);
  let family=file.name.replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ').replace(/[^\w ]/g,'').trim().slice(0,40)||'My font';
  try{const face=new FontFace(family,`url(${src})`);await face.load();doc.fonts.add(face);}catch(_){return toast('This file is not a font the browser can read.');}
  const st=JSON.parse(JSON.stringify(E.state()));st.customFonts=[...(st.customFonts||[]).filter(f=>f.family!==family),{family,src}];const t=st.layers.find(l=>l.id===layerId);if(t){t.font=family;delete t.previewSrc;}
  try{E.replace(st);registerFonts.done.add(family+src.length);toast(`"${family}" is ready. It is saved inside this design, so exports and teammates see it too.`);}catch(e){toast(e.message);}};input.click();}

function photoPanels(root,t){
 const c=section(root,'p-crop','Crop and frame',true);
 buttons(c,[[cropMode===t.id?'Finish cropping':'Crop: drag the picture',()=>{cropMode===t.id?endCrop():startCrop(t.id);E.renderInspector();}],...(t.zoom>1||t.frame||t.fit==='cover'?[['Reset crop',()=>commitSet({zoom:null,focusX:null,focusY:null,fit:null,frame:null})]]:[])]);
 slider(c,'Zoom',t.zoom||1,1,4,0.01,(v,end)=>{live(l=>{l.zoom=v;l.fit='cover';});if(end)done();},v=>Math.round(v*100)+'%');
 const frames=doc.createElement('div');frames.className='ed-frames';frames.innerHTML='<span class="ed-label">Frame shape</span>';
 for(const f of ['none',...P.FRAMES]){const b=doc.createElement('button');b.type='button';b.title=f==='none'?'No frame':f;b.setAttribute('aria-pressed',String((t.frame||'none')===f));const S=window.StudioShapes;b.innerHTML=f==='none'?'<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="4" y="4" width="32" height="32" fill="none" stroke="currentColor" stroke-dasharray="3 3"/></svg>':`<svg viewBox="0 0 40 40" aria-hidden="true"><g transform="translate(4 4)">${S?S.draw({shape:f,w:32,h:32,color:'currentColor',radius:8}):''}</g></svg>`;b.onclick=()=>run({op:'frame',id:t.id,frame:f});frames.append(b);}c.append(frames);
 const lookBox=section(root,'p-looks','Looks',false);const looks=doc.createElement('div');looks.className='ed-looks';
 for(const name of Object.keys(P.PRESETS)){const b=doc.createElement('button');b.type='button';b.setAttribute('aria-pressed',String((t.preset||'none')===name));const sample={...t,id:'look'+name,x:0,y:0,w:72,h:72,rotation:0,opacity:1,preset:name==='none'?undefined:name,filters:undefined,frame:'rounded',radius:10,border:undefined,dropShadow:undefined,fit:'cover'};
  let pic='';try{pic=C.drawLayerFlat(sample);}catch(_){}b.innerHTML=`<svg viewBox="0 0 72 72" aria-hidden="true">${pic}</svg><span>${name[0].toUpperCase()+name.slice(1)}</span>`;b.onclick=()=>run({op:'adjust',ids:[t.id],preset:name});looks.append(b);}lookBox.append(looks);
 const a=section(root,'p-adjust','Adjust',false);const f=t.filters||{};
 for(const [k,label,min,max] of [['brightness','Brightness',-100,100],['contrast','Contrast',-100,100],['saturation','Saturation',-100,100],['warmth','Warmth',-100,100],['hue','Hue',-180,180],['blur','Blur',0,20],['sharpen','Sharpen',0,100],['vignette','Vignette',0,100]])
  slider(a,label,f[k]||0,min,max,k==='blur'?0.5:1,(v,end)=>{live(l=>{l.filters={...(l.filters||{}),[k]:v};if(!v)delete l.filters[k];if(!Object.keys(l.filters).length)delete l.filters;});if(end)done();});
 if(t.filters||t.preset)buttons(a,[['Reset adjustments',()=>run({op:'adjust',ids:[t.id],preset:'none',filters:Object.fromEntries(Object.keys(t.filters||{}).map(k=>[k,0]))})]]);
 const b=section(root,'p-border','Corners, border and shadow',false);
 slider(b,'Round corners',t.radius||0,0,Math.round(Math.min(t.w,t.h)/2),1,(v,end)=>{live(l=>{if(v)l.radius=v;else delete l.radius;if(v&&!l.frame)l.fit=l.fit||'contain';});if(end)done();},v=>v+' px');
 slider(b,'Border',t.border?.width||0,0,40,1,(v,end)=>{live(l=>{if(v)l.border={width:v,color:l.border?.color||'#ffffff'};else delete l.border;});if(end)done();},v=>v+' px');
 if(t.border)colorField(b,'Border colour',t.border.color||'#ffffff',(v,end)=>{live(l=>l.border={...l.border,color:v});if(end)done();});
 aiPanel(root,t);}
function shapePanels(root,t){const ps=$('prop-shape');if(ps&&t.shape==='path'&&![...ps.options].some(o=>o.value==='path')){const o=doc.createElement('option');o.value='path';o.textContent='Custom (pen or combined)';ps.prepend(o);ps.value='path';}const s=section(root,'s-fill','Fill and outline',!!(t.gradient||t.noFill));const g=t.gradient;
 chips(s,'Fill',[['solid','Colour'],['linear','Gradient'],['radial','Round gradient'],['none','No fill']],t.noFill?'none':g?(g.type||'linear'):'solid',v=>commitSet(v==='none'?{noFill:true,gradient:null,strokeWidth:t.strokeWidth||4,stroke:t.stroke||t.color}:v==='solid'?{noFill:null,gradient:null}:{noFill:null,gradient:{from:g?.from||t.color,to:g?.to||'#ffd23f',angle:g?.angle??135,type:v}}));
 if(g){colorField(s,'From',g.from,(v,end)=>{live(l=>l.gradient={...l.gradient,from:v});if(end)done();});colorField(s,'To',g.to,(v,end)=>{live(l=>l.gradient={...l.gradient,to:v});if(end)done();});if(g.type!=='radial')slider(s,'Angle',g.angle??135,0,360,1,(v,end)=>{live(l=>l.gradient={...l.gradient,angle:v});if(end)done();},v=>v+'°');}
 if(t.shape==='path'){slider(s,'Outline',t.strokeWidth||0,0,40,1,(v,end)=>{live(l=>l.strokeWidth=v);if(end)done();},v=>v+' px');colorField(s,'Outline colour',t.stroke||t.color,(v,end)=>{live(l=>l.stroke=v);if(end)done();});
  if(t.penPoints)buttons(s,[[pathEdit?'Finish editing points':'Edit points',()=>{pathEdit=pathEdit?null:{id:t.id};if(pathEdit)toast('Drag the points to reshape. Press Esc when done.');drawOverlay();E.renderInspector();}]]);}}
function commonPanels(root,t){
 const s=section(root,'c-shadow','Drop shadow',!!t.dropShadow);const d=t.dropShadow;
 chips(s,'',[['off','None'],['soft','Soft'],['lifted','Lifted'],['hard','Hard']],d?(d.blur>=30?'lifted':d.blur<=2?'hard':'soft'):'off',v=>commitSet({dropShadow:v==='off'?null:v==='soft'?{x:0,y:8,blur:18,opacity:.3,color:'#000000'}:v==='lifted'?{x:0,y:24,blur:40,opacity:.35,color:'#000000'}:{x:8,y:8,blur:0,opacity:1,color:'#111111'}}));
 if(d){slider(s,'Shadow blur',d.blur??16,0,80,1,(v,end)=>{live(l=>l.dropShadow={...l.dropShadow,blur:v});if(end)done();},v=>v+' px');slider(s,'Shadow distance',d.y??8,-60,60,1,(v,end)=>{live(l=>l.dropShadow={...l.dropShadow,y:v});if(end)done();},v=>v+' px');slider(s,'Shadow strength',Math.round((d.opacity??.35)*100),0,100,1,(v,end)=>{live(l=>l.dropShadow={...l.dropShadow,opacity:v/100});if(end)done();},v=>v+'%');colorField(s,'Shadow colour',d.color||'#000000',(v,end)=>{live(l=>l.dropShadow={...l.dropShadow,color:v});if(end)done();});}
 const an=section(root,'c-anim','Animate',!!t.anim);const a=t.anim;
 const grid=doc.createElement('div');grid.className='ed-anims';
 for(const name of P.ANIMS){const b=doc.createElement('button');b.type='button';b.setAttribute('aria-pressed',String((a?.type||'none')===name));b.textContent=name==='none'?'None':name.replace('-',' ').replace(/^./,c=>c.toUpperCase());b.onclick=()=>{run({op:'animate',ids:[t.id],type:name,delay:a?.delay??0,duration:a?.duration??.8});if(name!=='none')playAnimation();};grid.append(b);}an.append(grid);
 if(a){slider(an,'Starts after',a.delay||0,0,8,0.1,(v,end)=>{live(l=>l.anim={...l.anim,delay:v});if(end){done();}},v=>(+v).toFixed(1)+' s');slider(an,'Lasts',a.duration||.8,0.2,4,0.1,(v,end)=>{live(l=>l.anim={...l.anim,duration:v});if(end)done();},v=>(+v).toFixed(1)+' s');buttons(an,[['Play',playAnimation],['Animate every layer one by one',()=>{const st=E.state();const L=st.layers.filter(l=>l.visible!==false&&l.role!=='background'&&!(l.w>=C.canvasSize(st).width*.95&&l.h>=C.canvasSize(st).height*.95)).map(l=>l.id);run({op:'animate',ids:L,type:a.type,delay:0,duration:a.duration||.8,stagger:.18},{keep:false});playAnimation();}]]);}
 const c=section(root,'c-component','Reusable component',!!t.symbol);
 if(t.symbol)buttons(c,[['Update every copy',()=>{const n=run({op:'syncComponent',id:t.id});if(n!==undefined)toast(n?`Updated ${n} other ${n===1?'copy':'copies'}.`:'No other copies to update.');}],['Detach',()=>run({op:'detachComponent',ids:[t.id]})]]);
 else buttons(c,[['Make a component',async()=>{const name=await ask('Name this component','Name','Badge');if(name===null)return;run({op:'makeComponent',ids:[t.id],name:name||'Component'});toast('Component saved. Place copies below or from the Add panel.');}]]);
 componentsList(c);}

// ---------- AI photo tools (served by the Studio server) ----------
function aiPanel(root,t){const s=section(root,'p-ai','AI photo tools',false);const hint=doc.createElement('p');hint.className='ed-hint';hint.textContent='These run on the Studio server. Each result is a new version of the picture, so Undo brings the old one back.';s.append(hint);
 buttons(s,[['Magic eraser',()=>window.StudioAIPhoto?.eraser(t.id)],['Make it sharper (upscale)',()=>window.StudioAIPhoto?.upscale(t.id)],['Expand the picture',()=>window.StudioAIPhoto?.expand(t.id)],['Change part with words',()=>window.StudioAIPhoto?.fill(t.id)],['Remove background',()=>window.StudioCutout?window.StudioCutout(t.id):toast('Background removal is in the Edit picture section above.')]]);}

// ---------- Animation preview ----------
function playAnimation(){const start=E.state();const len=O.animationLength(start);if(!len)return toast('Give a layer an animation first.');if(playing)cancelAnimationFrame(playing.raf);const t0=performance.now();
 const step=now=>{const time=(now-t0)/1000;if(time>len){E.peek(start);playing=null;E.renderCanvas();return;}E.peek(O.animatedState(start,time));playing={raf:requestAnimationFrame(step)};};playing={raf:requestAnimationFrame(step)};}

// ---------- Pages ----------
let strip=null;
function pagesBar(){const bottom=doc.querySelector('.canvas-bottom');if(!bottom)return;if(!strip){strip=doc.createElement('div');strip.className='ed-pages';strip.setAttribute('aria-label','Pages');bottom.parentNode.insertBefore(strip,bottom);}
 const st=E.state(),P2=O.allPages(st),cur=st.page||0,size=C.canvasSize(st);const key=JSON.stringify([P2.length,cur,P2.map(p=>p.name),st.pages?st.layers.length:0,strip.dataset.open]);
 const thumbs=P2.map((p,i)=>{let pic='';try{pic=C.svg({version:1,canvas:st.canvas,background:p.background,layers:p.layers,customFonts:st.customFonts}).replace(/<svg[^>]*>/,`<svg viewBox="0 0 ${size.width} ${size.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`);}catch(_){}
  return `<button type="button" class="ed-page" data-page="${i}" draggable="true" aria-current="${i===cur}" title="${esc(p.name||'Page '+(i+1))}">${pic}<span>${i+1}</span></button>`;}).join('');
 strip.innerHTML=`<div class="ed-page-list">${P2.length>1?thumbs:''}<button type="button" class="ed-page-add" data-pa="add" title="Add a blank page">${icon('M12 5v14M5 12h14')}<span>Add page</span></button>${P2.length>1||st.pages?`<button type="button" class="ed-page-add" data-pa="dup" title="Duplicate this page">${icon(I.dup)}<span>Duplicate</span></button>`:''}${P2.length>1?`<button type="button" class="ed-page-add" data-pa="del" title="Delete this page">${icon(I.trash)}<span>Delete page</span></button>`:''}</div>`;}
function pageClick(e){const b=e.target.closest('button');if(!b)return;multi.clear();endCrop();
 if(b.dataset.page!==undefined){const i=+b.dataset.page;if(i!==(E.state().page||0))run({op:'goToPage',index:i},{keep:false,select:null});return;}
 const a=b.dataset.pa;if(a==='add'){run({op:'addPage'},{keep:false,select:null});toast('New page added. Pages export together as PDF, PNGs, or a carousel.');}else if(a==='dup')run({op:'addPage',copy:true},{keep:false,select:null});else if(a==='del'){toast('Page deleted. Undo (Ctrl Z) brings it back.');run({op:'deletePage',index:E.state().page||0},{keep:false,select:null});}}
let dragFrom=null;
function pageDrag(){strip.addEventListener('dragstart',e=>{const b=e.target.closest('[data-page]');if(b)dragFrom=+b.dataset.page;});strip.addEventListener('dragover',e=>{if(dragFrom!==null)e.preventDefault();});strip.addEventListener('drop',e=>{const b=e.target.closest('[data-page]');if(b&&dragFrom!==null){e.preventDefault();const to=+b.dataset.page;if(to!==dragFrom)run({op:'movePage',from:dragFrom,to},{keep:false,select:null});}dragFrom=null;});}

// ---------- Dialogs ----------
function dialog(title,html,{wide=false}={}){const d=doc.createElement('dialog');d.className='ed-dialog'+(wide?' wide':'');d.innerHTML=`<form method="dialog" class="ed-dialog-body"><header><h2>${esc(title)}</h2><button value="close" class="ed-x" aria-label="Close">×</button></header>${html}</form>`;doc.body.append(d);d.addEventListener('close',()=>d.remove());d.querySelector('form').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input:not([type=checkbox]):not([type=radio]),select')){e.preventDefault();if(!e.target.closest('.ed-lib-search'))d.querySelector('footer .primary')?.click();}});d.showModal();return d;}
function ask(title,label,value){return new Promise(res=>{const d=dialog(title,`<div class="ed-row"><label>${esc(label)} <input name="v" value="${esc(value)}" maxlength="60" autofocus></label></div><footer><button value="ok" class="primary">OK</button></footer>`);d.addEventListener('close',()=>res(d.returnValue==='ok'?d.querySelector('[name=v]').value.trim():null));});}
function shortcuts(){dialog('Keyboard shortcuts',`<div class="ed-keys">${[['Shift click','Add or remove a layer from the selection'],['Drag on empty canvas','Choose everything inside the box'],['Ctrl A','Choose all'],['Ctrl C / Ctrl X / Ctrl V','Copy, cut and paste, also between posters and tabs'],['Ctrl Alt C / Ctrl Alt V','Copy and paste a style'],['Ctrl G / Ctrl Shift G','Group and ungroup'],['Ctrl ] / Ctrl [','One step forward or back'],['Ctrl Shift ] / [','To the front or the back'],['Shift H / Shift V','Flip left to right or upside down'],['Alt while dragging','Move without snapping'],['Double-click a picture','Crop it'],['P','Pen: draw your own shape'],['Ctrl D','Duplicate'],['Arrows','Move 1 px, Shift for 10']].map(([k,v])=>`<kbd>${k}</kbd><span>${v}</span>`).join('')}</div>`);}

// Resize: one design for every network.
function resizeDialog(){const st=E.state(),now=C.canvasSize(st);const names={square:'Instagram post (square)',portrait:'Instagram portrait',story:'Story / Reel cover',landscape:'Landscape (YouTube, web)',youtube:'YouTube thumbnail',linkedin:'LinkedIn post','facebook-cover':'Facebook cover','twitter-post':'X post',pinterest:'Pinterest pin','4:3':'Presentation 4:3',a4:'A4 print (300 dpi)'};
 const d=dialog('Resize for every size',`<p class="ed-hint">Now ${now.width} × ${now.height}. Each copy keeps your layers and moves them to fit the new shape. Check text on very different shapes.</p><div class="ed-formats">${Object.entries(O.FORMATS).map(([k,[w,h]])=>`<label><input type="checkbox" name="f" value="${k}"><span>${esc(names[k]||k)}</span><small>${w} × ${h}</small></label>`).join('')}</div><div class="ed-row"><label>Custom <input name="cw" type="number" min="64" max="8000" placeholder="Width"> × <input name="ch" type="number" min="64" max="8000" placeholder="Height"></label></div><footer><button type="button" data-r="this">Resize this design</button><button type="button" data-r="copies" class="primary">Make copies in Posts</button></footer>`);
 d.querySelector('footer').onclick=e=>{const b=e.target.closest('button');if(!b)return;const picked=[...d.querySelectorAll('input[name=f]:checked')].map(i=>i.value);const cw=+d.querySelector('[name=cw]').value,ch=+d.querySelector('[name=ch]').value;const targets=[...picked.map(f=>({format:f})),...(cw>=64&&ch>=64?[{width:cw,height:ch}]:[])];if(!targets.length)return toast('Pick at least one size.');
  try{if(b.dataset.r==='this'){if(targets.length>1)return toast('Pick one size to resize this design, or use Make copies.');E.replace(O.resized(E.state(),targets[0]),{select:null});d.close();toast('Resized. Undo brings the old size back.');return;}
   const lib=E.posts();const made=targets.map(x=>{const r=O.resized(E.state(),x);delete r.postId;return r;});if(lib){for(const r of made)lib.save(r,true);toast(`${made.length} sized ${made.length===1?'copy is':'copies are'} in Posts.`);}else{for(const r of made)downloadBlob(new Blob([JSON.stringify(r)],{type:'application/json'}),r.name.replace(/\W+/g,'-')+'.json');toast('Copies downloaded as project files.');}d.close();}catch(err){toast(err.message);}};}

// Bulk create from a spreadsheet.
function bulkDialog(){const st=E.state();const fields=O.bulkFields(st);const texts=O.textEntries(st).filter(x=>x.page===(st.page||0));
 const d=dialog('Bulk create from a spreadsheet',`<ol class="ed-steps"><li>Write <b>{{column name}}</b> in any text, like <code>{{name}}</code> or <code>{{price}}</code>. ${fields.length?'Found: '+fields.map(f=>`<code>${esc(f)}</code>`).join(' '):'None found yet: you can also connect a column to a text below.'}</li><li>Choose a CSV file, or paste rows copied from Excel or Google Sheets (first row = column names).</li></ol><textarea name="rows" rows="6" placeholder="name,price&#10;Masala chai,₹40&#10;Filter coffee,₹60"></textarea><div class="ed-row"><input type="file" name="file" accept=".csv,.tsv,.txt,text/csv"></div><div class="ed-map" hidden></div><p class="ed-preview-note"></p><footer><button type="button" data-b="preview">Check rows</button><button type="button" data-b="make" class="primary">Create designs</button></footer>`,{wide:true});
 const area=d.querySelector('[name=rows]'),map=d.querySelector('.ed-map'),note=d.querySelector('.ed-preview-note');let rows=null;
 d.querySelector('[name=file]').onchange=async e=>{const f=e.target.files[0];if(f){area.value=await f.text();check();}};
 const check=()=>{try{rows=O.parseCsv(area.value.replace(/\r/g,''));const cols=Object.keys(rows[0]);
   map.hidden=false;map.innerHTML='<span class="ed-label">Connect columns to texts (optional)</span>'+texts.slice(0,12).map(x=>`<label><span>${esc(x.text.split('\n')[0].slice(0,40))}</span><select data-id="${esc(x.id)}"><option value="">Keep</option>${cols.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label>`).join('');
   const missing=fields.filter(f=>!cols.includes(f));note.textContent=`${rows.length} rows, columns: ${cols.join(', ')}.`+(missing.length?` Not in the sheet: ${missing.join(', ')}.`:'');}catch(err){rows=null;note.textContent=err.message;}};
 area.oninput=()=>{clearTimeout(check.t);check.t=setTimeout(check,300);};
 d.querySelector('footer').onclick=e=>{const b=e.target.closest('button');if(!b)return;check();if(!rows)return;if(b.dataset.b==='preview')return;
  const base=JSON.parse(JSON.stringify(E.state()));for(const s of map.querySelectorAll('select'))if(s.value){const t=base.layers.find(l=>l.id===s.dataset.id);if(t)t.bulkField=s.value;}
  try{const made=O.bulk(base,{rows});const lib=E.posts();for(const p of made){delete p.postId;for(const t of p.layers)delete t.bulkField;}if(lib){for(const p of made)lib.save(p,true);toast(`${made.length} designs are in Posts. Open Posts to check and export them.`);}else{for(const p of made)downloadBlob(new Blob([JSON.stringify(p)],{type:'application/json'}),p.name.replace(/\W+/g,'-')+'.json');}d.close();}catch(err){toast(err.message);}};}

// Translate every text.
const LANGS=[['hi','Hindi'],['bn','Bengali'],['ta','Tamil'],['te','Telugu'],['mr','Marathi'],['gu','Gujarati'],['kn','Kannada'],['ml','Malayalam'],['pa','Punjabi'],['ur','Urdu'],['or','Odia'],['en','English'],['es','Spanish'],['fr','French'],['de','German'],['pt','Portuguese'],['it','Italian'],['ar','Arabic'],['ja','Japanese'],['ko','Korean'],['zh-CN','Chinese'],['ru','Russian'],['id','Indonesian'],['tr','Turkish']];
function translateDialog(){const d=dialog('Translate this design',`<p class="ed-hint">Every text on this page is translated. Sizes shrink where the words get longer. Check the result: machine translation can be wrong about names and tone.</p><div class="ed-row"><label>Into <select name="to">${LANGS.map(([c,n])=>`<option value="${c}">${n}</option>`).join('')}</select></label></div><label class="toggle-line"><input type="checkbox" name="page" checked> Put the translation on a new page (keeps the original)</label><footer><button type="button" class="primary" data-t="go">Translate</button></footer>`);
 d.querySelector('footer').onclick=async e=>{if(!e.target.closest('[data-t]'))return;const to=d.querySelector('[name=to]').value,asPage=d.querySelector('[name=page]').checked;const btn=e.target;btn.disabled=true;btn.textContent='Translating…';
  try{let st=E.state();if(asPage)st=O.apply(st,{op:'addPage',copy:true}).state;const items=st.layers.filter(t=>['text','ribbon','sticker'].includes(t.type)&&t.text&&t.text.trim()).map(t=>({id:t.id,text:t.text}));if(!items.length)throw Error('There is no text on this page.');
   const r=await api('/translate',{method:'POST',json:{texts:items.map(x=>x.text),to}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Translation is not available right now.');
   const next=O.apply(st,{op:'applyTexts',texts:items.map((x,i)=>({id:x.id,text:j.texts[i]??x.text}))}).state;E.replace(next,{select:null});d.close();toast(j.rough?`Translated into ${LANGS.find(l=>l[0]===to)[1]} with the free service. It is rough: read every line before you use it.`:`Translated into ${LANGS.find(l=>l[0]===to)[1]}.`);}catch(err){toast(err.message);btn.disabled=false;btn.textContent='Translate';}};}

// ---------- Exports ----------
// Mockups: the design on a phone, laptop, t-shirt, mug, framed print or tote bag. Drawn here, so the preview is instant.
async function mockupDialog(){const M=window.StudioMockups;if(!M){toast('Mockups are not loaded. Reload the Studio.');return;}
 const st=E.state(),cur=O.pageState?O.pageState(st,st.page||0):st;let art;try{art=await createImageBitmap(await rasterPage({...cur,customFonts:st.customFonts},1.2,'image/png'));}catch(e){toast(e.message||'Could not draw the design.');return;}
 const fabric={tshirt:'#f2f0ea',tote:'#e9dfc9',mug:'#ffffff'};let product='phone';
 const d=dialog('See it on a product',`<div class="ed-mock"><div class="ed-mock-list" role="group" aria-label="Product">${Object.entries(M.KINDS).map(([k,n])=>`<button type="button" data-k="${k}" aria-pressed="${k===product}"><canvas width="160" height="120" aria-hidden="true"></canvas><span>${esc(n)}</span></button>`).join('')}</div><canvas class="ed-mock-big" width="1600" height="1200" role="img" aria-label="Mockup preview"></canvas><div class="ed-row"><label class="ed-mock-colour">Colour <input type="color" name="mc" value="#f2f0ea"></label><label>Backdrop <input type="color" name="mb" value="#e8e4dc"></label></div><footer><button type="button" data-m="dl" class="primary">Download JPG</button></footer></div>`,{wide:true});
 const big=d.querySelector('.ed-mock-big'),colour=d.querySelector('[name=mc]'),back=d.querySelector('[name=mb]'),colourBox=d.querySelector('.ed-mock-colour');
 const draw=()=>{colourBox.hidden=!fabric[product];M.make(product,art,{canvas:big,color:fabric[product]?colour.value:undefined,background:back.value});};
 for(const b of d.querySelectorAll('.ed-mock-list button')){const small=doc.createElement('canvas');M.make(b.dataset.k,art,{canvas:small,color:fabric[b.dataset.k],background:back.value});b.querySelector('canvas').getContext('2d').drawImage(small,0,0,160,120);
  b.onclick=()=>{product=b.dataset.k;d.querySelectorAll('.ed-mock-list button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));colour.value=fabric[product]||'#f2f0ea';draw();};}
 colour.oninput=back.oninput=draw;draw();
 d.querySelector('[data-m=dl]').onclick=()=>big.toBlob(b=>{downloadBlob(b,fileName('jpg').replace(/\.jpg$/,`-${product}.jpg`));toast('Mockup downloaded.');},'image/jpeg',.92);}
function downloadBlob(blob,name){const a=doc.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;doc.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},2000);}
const fileName=ext=>((E.state().name||'poster').replace(/[^\w-]+/g,'-').replace(/^-|-$/g,'')||'poster')+'.'+ext;
async function rasterPage(st,scale,type,quality){await window.StudioSolid?.settle?.();if(doc.fonts?.ready)await doc.fonts.ready;const snap=JSON.parse(JSON.stringify(st));const svg=C.svg(window.StudioAtmosphere?await window.StudioAtmosphere.sharpen(snap,scale):snap);
 const im=await(window.StudioFonts?window.StudioFonts.image(svg):new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}));
 const size=C.canvasSize(st),c=doc.createElement('canvas');c.width=Math.round(size.width*scale);c.height=Math.round(size.height*scale);if(c.width*c.height>40e6)throw Error('That is more than 40 megapixels. Choose a smaller size.');const g=c.getContext('2d');if(type==='image/jpeg'){g.fillStyle='#ffffff';g.fillRect(0,0,c.width,c.height);}g.drawImage(im,0,0,c.width,c.height);
 return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Export failed.')),type,quality));}
function pagesStates(){const st=E.state();return O.allPages(st).map((p,i)=>({...O.pageState(st,i),customFonts:st.customFonts}));}
async function exportImages(type){const scale=+($('exportScale')?.value||2),list=pagesStates();const ext=type==='image/jpeg'?'jpg':'png';toast('Exporting…');
 try{if(list.length===1){downloadBlob(await rasterPage(list[0],scale,type,.92),fileName(ext));toast(ext.toUpperCase()+' exported.');return;}
  const files=[];for(let i=0;i<list.length;i++)files.push({name:`${String(i+1).padStart(2,'0')}-${fileName(ext)}`,data:new Uint8Array(await (await rasterPage(list[i],scale,type,.92)).arrayBuffer())});downloadBlob(zip(files),fileName('zip'));toast(`${list.length} pages exported as ${ext.toUpperCase()} in one ZIP.`);}catch(e){toast(e.message||'Export failed.');}}
async function exportServer(format,opts={}){const st=E.state();toast(format==='pdf'?'Making the PDF…':'Rendering the animation… this takes a few seconds per second of video.');
 try{const r=await api('/poster/export',{method:'POST',json:{project:st,format,...opts}});if(!r.ok){const j=await r.json().catch(()=>({}));throw Error(j.error||'The Studio server could not export this.');}downloadBlob(await r.blob(),fileName(format));toast(format.toUpperCase()+' exported.');}
 catch(e){if(format==='pdf'&&/fetch|network|Failed/i.test(e.message)){try{await clientPdf(opts);return;}catch(err){toast(err.message);return;}}toast(e.message);}}
// Without the server: a PDF of high-resolution pictures, one page per design page.
async function clientPdf(){const list=pagesStates(),scale=Math.min(3,Math.max(1,2480/Math.max(...list.map(s=>C.canvasSize(s).width))));const pages=[];for(const s of list){const b=await rasterPage(s,scale,'image/jpeg',.95);const size=C.canvasSize(s);pages.push({jpeg:new Uint8Array(await b.arrayBuffer()),w:Math.round(size.width*scale),h:Math.round(size.height*scale),pw:size.width*.75,ph:size.height*.75});}downloadBlob(pdfFromJpegs(pages),fileName('pdf'));toast('PDF exported (pictures). Start the Studio server for a sharp print PDF.');}
function pdfFromJpegs(pages){const enc=new TextEncoder();const parts=[];let len=0;const offs=[];const push=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);len+=b.length;};push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');const obj=(n,body)=>{offs[n]=len;push(`${n} 0 obj\n`);body();push('\nendobj\n');};
 const n=pages.length,kids=pages.map((_,i)=>`${3+i*3} 0 R`).join(' ');obj(1,()=>push('<< /Type /Catalog /Pages 2 0 R >>'));obj(2,()=>push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
 pages.forEach((p,i)=>{const pg=3+i*3,img=pg+1,cs=pg+2;obj(pg,()=>push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.pw.toFixed(2)} ${p.ph.toFixed(2)}] /Resources << /XObject << /Im${i} ${img} 0 R >> >> /Contents ${cs} 0 R >>`));obj(img,()=>{push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);push(p.jpeg);push('\nendstream');});const c=`q ${p.pw.toFixed(2)} 0 0 ${p.ph.toFixed(2)} 0 0 cm /Im${i} Do Q`;obj(cs,()=>push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`));});
 const xref=len,total=3+n*3;push(`xref\n0 ${total}\n0000000000 65535 f \n`+Array.from({length:total-1},(_,i)=>String(offs[i+1]).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);return new Blob(parts,{type:'application/pdf'});}
// A ZIP without compression: enough to hand over many pictures at once.
function zip(files){const enc=new TextEncoder(),crcT=zip.t||(zip.t=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;}));const crc=d=>{let c=0xffffffff;for(let i=0;i<d.length;i++)c=crcT[(c^d[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;};
 const parts=[],central=[];let off=0;const u16=v=>[v&255,v>>8&255],u32=v=>[v&255,v>>8&255,v>>16&255,v>>>24&255];
 for(const f of files){const name=enc.encode(f.name),c=crc(f.data),head=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(f.data.length),...u32(f.data.length),...u16(name.length),...u16(0)]);parts.push(head,name,f.data);
  central.push(new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(f.data.length),...u32(f.data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),name);off+=head.length+name.length+f.data.length;}
 const size=central.reduce((a,b)=>a+b.length,0);return new Blob([...parts,...central,new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(size),...u32(off),...u16(0)])],{type:'application/zip'});}
function exportDialog(kind){if(kind==='pdf'){const d=dialog('Export PDF',`<p class="ed-hint">All pages go into one PDF. Text stays sharp and selectable.</p><label class="toggle-line"><input type="checkbox" name="bleed"> Add 3 mm bleed and crop marks for a printer</label><footer><button type="button" class="primary" data-x="go">Export PDF</button></footer>`);d.querySelector('[data-x]').onclick=()=>{const bleed=d.querySelector('[name=bleed]').checked;d.close();exportServer('pdf',{bleed});};return;}
 const len=O.animationLength(E.state());const d=dialog(kind==='gif'?'Export GIF':'Export MP4 video',`<p class="ed-hint">${len?`The animation runs ${len.toFixed(1)} s.`:'Nothing is animated yet: the video holds the poster still. Choose a layer and pick an animation in Animate.'}</p><div class="ed-row"><label>Length <input type="number" name="sec" min="1" max="60" step="0.5" value="${Math.max(3,Math.ceil(len||5))}"> s</label>${kind==='mp4'?'<label>Quality <select name="q"><option value="1080">Full HD</option><option value="2160">4K</option><option value="720">Small (720)</option></select></label>':''}</div>${E.state().pages?'<label class="toggle-line"><input type="checkbox" name="all" checked> All pages one after another</label>':''}<footer><button type="button" class="primary" data-x="go">Export ${kind.toUpperCase()}</button></footer>`);
 d.querySelector('[data-x]').onclick=()=>{const seconds=+d.querySelector('[name=sec]').value||5,q=d.querySelector('[name=q]')?.value,all=d.querySelector('[name=all]')?.checked;d.close();exportServer(kind,{seconds,height:q?+q:undefined,allPages:!!all});};}

// ---------- Photo AI: eraser, change with words, expand, enlarge, make a picture ----------
async function srcData(src){if(/^data:image\/(png|jpeg|webp);base64,/.test(src))return src;const r=await fetch(src);if(!r.ok)throw Error('The picture could not be read.');const b=await r.blob();const im=await createImageBitmap(b);const c=doc.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);return c.toDataURL('image/png');}
async function aiCall(path,body,label){toast(label);const r=await api('/ai/'+path,{method:'POST',json:body});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'The Studio server could not do this.');return j;}
function layerById(id){return E.state().layers.find(l=>l.id===id);}
function setPicture(id,src,extra={}){run({op:'set',ids:[id],props:{src,...extra}});}
function paintDialog(id,mode){const t=layerById(id);if(!t||t.type!=='image')return;
 const d=dialog(mode==='fill'?'Change part with words':'Magic eraser',`<p class="ed-hint">${mode==='fill'?'Paint over the part to change, then say what should be there. Only the painted part changes.':'Paint over what should go. The Studio fills it in from the picture around it.'}</p><div class="ed-paint"><canvas class="ed-paint-pic"></canvas><canvas class="ed-paint-mask" aria-label="Paint here"></canvas></div><div class="ed-row"><label>Brush <input type="range" name="brush" min="4" max="160" value="40"></label><button type="button" data-p="undo">Undo stroke</button><button type="button" data-p="clear">Clear</button></div>${mode==='fill'?'<label class="ed-wide">What should be there <input name="prompt" maxlength="400" placeholder="a red tulip in a glass vase"></label>':''}<p class="ed-hint ed-paint-note">${mode==='fill'?'Changing with words sends the picture and the words to the image service set up on this Studio.':'Runs on the Studio server. It takes about half a minute.'}</p><footer><button type="button" class="primary" data-p="go">${mode==='fill'?'Change painted part':'Erase painted part'}</button></footer>`,{wide:true});
 const pic=d.querySelector('.ed-paint-pic'),mask=d.querySelector('.ed-paint-mask'),g=mask.getContext('2d');let img,strokes=[],cur=null,natural={w:1,h:1};
 (async()=>{try{const data=await srcData(t.src);img=await createImageBitmap(await (await fetch(data)).blob());natural={w:img.width,h:img.height,data};const k=Math.min(760/img.width,480/img.height,1);pic.width=mask.width=Math.round(img.width*k);pic.height=mask.height=Math.round(img.height*k);pic.getContext('2d').drawImage(img,0,0,pic.width,pic.height);}catch(e){toast(e.message);d.close();}})();
 const draw=()=>{g.clearRect(0,0,mask.width,mask.height);g.strokeStyle='rgba(255,145,77,.6)';g.lineCap=g.lineJoin='round';for(const s of strokes){g.lineWidth=s.w;g.beginPath();s.pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(s.pts.length===1)g.lineTo(s.pts[0][0]+.1,s.pts[0][1]);g.stroke();}};
 const at=e=>{const r=mask.getBoundingClientRect();return [(e.clientX-r.left)*mask.width/r.width,(e.clientY-r.top)*mask.height/r.height];};
 mask.onpointerdown=e=>{mask.setPointerCapture(e.pointerId);cur={w:+d.querySelector('[name=brush]').value*mask.width/760,pts:[at(e)]};strokes.push(cur);draw();};
 mask.onpointermove=e=>{if(cur){cur.pts.push(at(e));draw();}};mask.onpointerup=()=>{cur=null;};
 d.querySelector('[data-p=undo]').onclick=()=>{strokes.pop();draw();};d.querySelector('[data-p=clear]').onclick=()=>{strokes=[];draw();};
 d.querySelector('[data-p=go]').onclick=async e=>{if(!strokes.length){toast('Paint over the part first.');return;}const btn=e.currentTarget;btn.disabled=true;btn.textContent='Working…';
  const full=doc.createElement('canvas');full.width=natural.w;full.height=natural.h;const fg=full.getContext('2d');fg.fillStyle='#000';fg.fillRect(0,0,full.width,full.height);fg.strokeStyle='#fff';fg.lineCap=fg.lineJoin='round';const k=natural.w/mask.width;for(const s of strokes){fg.lineWidth=s.w*k;fg.beginPath();s.pts.forEach(([x,y],i)=>i?fg.lineTo(x*k,y*k):fg.moveTo(x*k,y*k));if(s.pts.length===1)fg.lineTo(s.pts[0][0]*k+.1,s.pts[0][1]*k);fg.stroke();}
  try{const prompt=d.querySelector('[name=prompt]')?.value||'';const j=await aiCall(mode==='fill'&&prompt.trim()?'fill':'erase',{image:natural.data,mask:full.toDataURL('image/png'),prompt},mode==='fill'?'Changing the painted part…':'Erasing… about half a minute.');setPicture(id,j.image);d.close();toast(j.note||(mode==='fill'?'Changed. Undo brings the old picture back.':'Erased. Undo brings it back.'));}
  catch(err){toast(err.message);btn.disabled=false;btn.textContent=mode==='fill'?'Change painted part':'Erase painted part';}};}
function expandDialog(id){const t=layerById(id);if(!t)return;const d=dialog('Expand the picture',`<p class="ed-hint">More picture around the edges. The layer grows on the canvas and the picture stays where it is.</p><div class="ed-chip-row" role="group" aria-label="New shape">${['1:1','4:5','9:16','16:9','3:2','4:3'].map((r,i)=>`<button type="button" data-r="${r}" aria-pressed="${i===0}">${r}</button>`).join('')}<button type="button" data-r="grow" aria-pressed="false">A little all round</button></div>
  <fieldset class="ed-choice"><legend>How to fill the new area</legend><label><input type="radio" name="st" value="auto" checked> Best fit <small>Fills small additions here; large ones use the image service</small></label><label><input type="radio" name="st" value="blur"> Blurred edges <small>Soft copy of the picture. Runs here, works offline</small></label><label><input type="radio" name="st" value="ai"> With the image service <small>Can follow words</small></label></fieldset>
  <label class="ed-wide">Words (optional) <input name="prompt" maxlength="400" placeholder="more beach and sea"></label><footer><button type="button" class="primary" data-x="go">Expand</button></footer>`);
 let ratio='1:1';d.querySelector('.ed-chip-row').onclick=e=>{const b=e.target.closest('button');if(!b)return;ratio=b.dataset.r;d.querySelectorAll('.ed-chip-row button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
 d.querySelector('[data-x]').onclick=async e=>{const btn=e.currentTarget;btn.disabled=true;btn.textContent='Working…';try{const data=await srcData(t.src);const w0=(await createImageBitmap(await (await fetch(data)).blob())).width;
  const j=await aiCall('expand',{image:data,...(ratio==='grow'?{amount:.15}:{ratio}),style:d.querySelector('[name=st]:checked').value,prompt:d.querySelector('[name=prompt]').value},'Expanding…');
  const k=t.w/w0;setPicture(id,j.image,{x:Math.round(t.x-j.offset.x*k),y:Math.round(t.y-j.offset.y*k),w:Math.round(j.width*k),h:Math.round(j.height*k)});d.close();toast(`Expanded (${j.tool}). Undo brings the old picture back.`);}
  catch(err){toast(err.message);btn.disabled=false;btn.textContent='Expand';}};}
function upscaleDialog(id){const t=layerById(id);if(!t)return;const d=dialog('Enlarge the picture',`<p class="ed-hint">Makes the picture file bigger and sharper, for print or large screens. It enlarges and sharpens carefully; it does not invent new detail.</p><div class="ed-chip-row">${[1.5,2,3,4].map(f=>`<button type="button" data-f="${f}">${f}×</button>`).join('')}</div>`);
 d.querySelector('.ed-chip-row').onclick=async e=>{const b=e.target.closest('button');if(!b)return;try{const j=await aiCall('upscale',{image:await srcData(t.src),factor:+b.dataset.f},'Enlarging…');setPicture(id,j.image);d.close();toast(`Now ${j.width} × ${j.height} pixels.`);}catch(err){toast(err.message);}};}
function generateDialog(){const d=dialog('Make a picture',`<label class="ed-wide">Describe the picture <textarea name="prompt" rows="3" maxlength="1000" placeholder="a cup of masala chai on a wooden table, soft morning light"></textarea></label><div class="ed-chip-row" role="group" aria-label="Shape">${['1:1','4:5','9:16','16:9','3:2'].map((r,i)=>`<button type="button" data-r="${r}" aria-pressed="${i===0}">${r}</button>`).join('')}</div><p class="ed-hint">The words are sent to the image service set up on this Studio. Check that the result is right to use before you post it.</p><footer><button type="button" class="primary" data-x="go">Make picture</button></footer>`);
 let ratio='1:1';d.querySelector('.ed-chip-row').onclick=e=>{const b=e.target.closest('button');if(!b)return;ratio=b.dataset.r;d.querySelectorAll('.ed-chip-row button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
 d.querySelector('[data-x]').onclick=async e=>{const btn=e.currentTarget,prompt=d.querySelector('[name=prompt]').value.trim();if(prompt.length<3){toast('Describe the picture first.');return;}btn.disabled=true;btn.textContent='Making…';
  try{const j=await aiCall('generate',{prompt,ratio},'Making the picture… this can take a minute.');addPicture(j.image,j.width,j.height,{name:prompt.slice(0,40),credit:'Made with '+j.tool});d.close();}catch(err){toast(err.message);btn.disabled=false;btn.textContent='Make picture';}};}
function addPicture(src,w,h,extra={}){const size=C.canvasSize(E.state()),k=Math.min(size.width*.7/w,size.height*.7/h);const W=Math.round(w*k),H=Math.round(h*k);const l=C.layer('image',{src,x:Math.round((size.width-W)/2),y:Math.round((size.height-H)/2),w:W,h:H,...extra});const st=JSON.parse(JSON.stringify(E.state()));st.layers.push(l);E.replace(st,{select:l.id});return l.id;}
window.StudioAutoLayout={stack:stackFrame,frameOf};
window.StudioAIPhoto={eraser:id=>paintDialog(id,'erase'),fill:id=>paintDialog(id,'fill'),expand:expandDialog,upscale:upscaleDialog,generate:generateDialog};

// ---------- Library: photos, illustrations, icons, videos, music ----------
function libraryDialog(tab='photo'){const tabs=[['photo','Photos'],['illustration','Illustrations'],['icon','Icons'],['video','Videos'],['music','Music and sounds']];
 const d=dialog('Photos, icons and more',`<div class="ed-lib-tabs" role="tablist">${tabs.map(([k,n])=>`<button type="button" role="tab" data-t="${k}" aria-selected="${k===tab}">${n}</button>`).join('')}</div><div class="ed-lib-search" role="search"><input type="search" name="q" placeholder="Search, for example: mountain lake" aria-label="Search"><button type="button" class="primary" data-l="go">Search</button></div><div class="ed-lib-note ed-hint"></div><div class="ed-lib-grid" aria-live="polite"></div>`,{wide:true});
 const grid=d.querySelector('.ed-lib-grid'),note=d.querySelector('.ed-lib-note'),q=d.querySelector('[name=q]');let kind=tab;
 const notes={photo:'Free to use in posts. Pictures marked "credit" need the line shown under them kept with the post; the Studio keeps it on the layer.',illustration:'Free to use in posts. Keep the credit where it is asked for.',icon:'Open icon sets. Each icon becomes a shape you can recolour and resize.',video:'Goes into your video library for the video editor.',music:'Goes into your video library for the video editor.'};
 const show=()=>{note.textContent=notes[kind];d.querySelectorAll('[role=tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.t===kind)));grid.innerHTML='';grid.className='ed-lib-grid '+kind;if(q.value.trim().length>1)search();};
 d.querySelector('.ed-lib-tabs').onclick=e=>{const b=e.target.closest('[role=tab]');if(b){kind=b.dataset.t;show();}};
 const card=(thumb,title,sub,fn)=>{const b=doc.createElement('button');b.type='button';b.className='ed-lib-item';b.innerHTML=`${thumb}<span class="ed-lib-title">${esc(title)}</span>${sub?`<small>${esc(sub)}</small>`:''}`;b.onclick=()=>fn(b);grid.append(b);};
 const busy=(b,on)=>{b.disabled=on;b.classList.toggle('busy',on);};
 async function post(path,body){const r=await api(path,{method:'POST',json:body});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'The library is not available right now.');return j;}
 async function search(){const text=q.value.trim();if(text.length<2){toast('Type at least two letters.');return;}grid.innerHTML='<p class="ed-hint">Searching…</p>';
  try{if(kind==='icon'){const j=await post('/library/icons',{query:text});grid.innerHTML='';if(!j.icons.length)grid.innerHTML='<p class="ed-hint">No icons found. Try a simpler word.</p>';
    for(const i of j.icons)card(`<img src="${esc(i.preview)}" alt="" loading="lazy" width="48" height="48">`,i.name,i.set+(i.needsCredit?' · credit':''),async b=>{busy(b,true);try{const r=await post('/library/icon',{id:i.id,size:Math.round(C.canvasSize(E.state()).width*.2)});const size=C.canvasSize(E.state()),l=C.layer('shape',{...r.layer,x:Math.round((size.width-r.layer.w)/2),y:Math.round((size.height-r.layer.h)/2)});const st=JSON.parse(JSON.stringify(E.state()));st.layers.push(l);E.replace(st,{select:l.id});toast('Icon added. Change its colour in Fill.');}catch(e){toast(e.message);}busy(b,false);});return;}
   if(kind==='music'){const r=await api('/video/music/search?q='+encodeURIComponent(text));const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Music search is not available.');grid.innerHTML='';
    for(const t of j.tracks||[])card(`<audio controls preload="none" src="${esc(t.listen)}"></audio>`,t.title,`${t.artist} · ${t.seconds}s · ${t.licence}`,async b=>{busy(b,true);try{await post('/video/music/take',{id:t.id});toast('Added to your video library. Open the video editor to use it.');}catch(e){toast(e.message);}busy(b,false);});return;}
   if(kind==='video'){const j=await post('/library/videos',{query:text});grid.innerHTML='';if(!j.results.length)grid.innerHTML='<p class="ed-hint">No videos found. Try other words.</p>';
    for(const v of j.results)card(`<img src="${esc(v.thumb)}" alt="" loading="lazy">`,v.title,`${v.from} · ${v.licence}${v.needsCredit?' · credit':''}`,async b=>{busy(b,true);toast('Fetching the video… large ones take a while.');try{await post('/library/video',{id:v.id});toast('Added to your video library. Open the video editor to use it.');}catch(e){toast(e.message);}busy(b,false);});return;}
   const j=await post('/library/pictures',{query:text,kind});grid.innerHTML='';if(!j.results.length)grid.innerHTML='<p class="ed-hint">Nothing found. Try other words.</p>';
   for(const p of j.results)card(`<img src="${esc(p.thumb)}" alt="" loading="lazy">`,p.title,`${p.by} · ${p.licence}${p.needsCredit?' · credit':''}`,async b=>{busy(b,true);try{const r=await post('/library/picture',{id:p.id});addPicture(r.src,r.width,r.height,{name:r.title.slice(0,40),credit:r.credit});toast(r.needsCredit?'Added. Keep the credit with the post: '+r.credit:'Added.');}catch(e){toast(e.message);}busy(b,false);});}
  catch(e){grid.innerHTML='';toast(e.message);}}
 d.querySelector('[data-l=go]').onclick=search;q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search();}};show();setTimeout(()=>q.focus(),50);}
window.StudioLibrary={open:libraryDialog};

// ---------- Menus ----------
function menuButton(parent,id,label,d,fn,before){if(!parent||$(id))return;const b=doc.createElement('button');b.type='button';b.id=id;b.innerHTML=icon(d)+`<span>${label}</span>`;b.onclick=()=>{b.closest('details')?.removeAttribute('open');fn();};before?parent.insertBefore(b,before):parent.append(b);}
function menus(){const file=$('fileMenu')?.querySelector('.menu-panel'),hr=file?.querySelector('hr');
 menuButton(file,'edResize','Resize for other sizes','M4 4h7v7H4zM13 13h7v7h-7zM11 7h6v6',resizeDialog,hr);
 menuButton(file,'edBulk','Bulk create from a spreadsheet','M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',bulkDialog,hr);
 menuButton(file,'edTranslate','Translate this design','M4 5h8M8 3v2m2 0c0 4-3 7-6 8m2-4c1 2 3 3 5 4M13 21l4-9 4 9m-7-3h6',translateDialog,hr);
 menuButton(file,'edFont','Upload a font','M5 20 10 4h2l5 16M7 14h8',()=>{const t=E.state().layers.find(l=>l.id===E.selected()&&l.type==='text');uploadFont(t?t.id:null);},hr);
 menuButton(file,'edShortcuts','Keyboard shortcuts','M3 6h18v12H3zM7 10h1m3 0h1m3 0h1M7 14h10',shortcuts);
 const ex=$('exportMenu')?.querySelector('.menu-panel'),svgBtn=$('exportSvg');
 menuButton(ex,'edJpg','Export JPG','M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4',()=>exportImages('image/jpeg'),svgBtn);
 menuButton(ex,'edPdf','Export PDF (print)','M6 3h8l5 5v13H6zM14 3v5h5M9 13h6M9 17h4',()=>exportDialog('pdf'),svgBtn);
 menuButton(ex,'edMp4','Export MP4 video','M4 6h12v12H4zM16 10l5-3v10l-5-3',()=>exportDialog('mp4'),svgBtn);
 menuButton(ex,'edGif','Export GIF','M4 6h16v12H4zM9 10H7v4h2v-2M12 10v4M15 14v-4h2',()=>exportDialog('gif'),svgBtn);
 menuButton(ex,'edMockup','See it on a product (mockup)','M7 3h10l1 4H6zM6 7h12v13H6zM9 11h6',mockupDialog);
 menuButton(ex,'edHtml','Export as web code (HTML)','m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14',async()=>{try{let fontCss='';try{const svg=await window.StudioFonts.embed(C.svg(E.state()),{openOnly:true});fontCss=(/<style>([\s\S]*?)<\/style>/.exec(svg)||[])[1]||'';}catch(_){}downloadBlob(new Blob([O.toHtml(E.state(),{fontCss})],{type:'text/html'}),fileName('html'));toast('Web code exported: one HTML file that fits any screen, with its open fonts inside.');}catch(e){toast(e.message);}});
 // The PNG button also exports every page when there are several.
 const png=$('exportPng');if(png&&!png.dataset.pages){png.dataset.pages='1';png.addEventListener('click',e=>{if(E.state().pages&&E.state().pages.length>1){e.stopImmediatePropagation();exportImages('image/png');}},true);}
 const add=$('addGrid');if(add&&!$('edPenTile')){const b=doc.createElement('button');b.type='button';b.id='edPenTile';b.className='add-tile';b.innerHTML=icon(I.pen)+'<span>Pen</span>';b.title='Draw your own shape (P)';b.onclick=startPen;add.append(b);for(const [tid,label,ic,fn,title] of [['edLibTile','Photos and icons','M4 5h16v14H4zM4 15l5-5 4 4 2-2 5 5M15 9h.01',()=>libraryDialog('photo'),'Free photos, illustrations, icons, videos and music'],['edMakeTile','Make a picture','M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z',generateDialog,'Make a new picture from words']]){if($(tid))continue;const x=doc.createElement('button');x.type='button';x.id=tid;x.className='add-tile';x.innerHTML=icon(ic)+`<span>${label}</span>`;x.title=title;x.onclick=fn;add.append(x);}const g=doc.createElement('button');g.type='button';g.id='edGridTile';g.className='add-tile';g.innerHTML=icon('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')+'<span>Photo grid</span>';g.title='Frames to drop pictures into';g.onclick=()=>{const size=C.canvasSize(E.state());const made=run({op:'grid',cols:2,rows:2,gap:16,x:Math.round(size.width*.1),y:Math.round(size.height*.1),w:Math.round(size.width*.8),h:Math.round(size.height*.8)},{keep:false});if(made){setMulti(made,made[0]);toast('Drop a picture onto a frame, or choose a frame and use Replace picture.');}};add.append(g);}}

// Dropping a picture onto a photo frame fills that frame.
function frameDrop(){const vp=$('canvasViewport');if(!vp)return;vp.addEventListener('drop',async e=>{const files=[...(e.dataTransfer?.files||[])].filter(f=>/^image\//.test(f.type));if(!files.length)return;const el=doc.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-layer]');const t=el&&E.state().layers.find(l=>l.id===el.dataset.layer);if(!t||!t.frameSlot)return;e.preventDefault();e.stopImmediatePropagation();
 const src=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(files[0]);});run({op:'fillFrame',slot:t.id,src},{keep:false,select:t.id});toast('Picture placed. Double-click it to choose what shows.');},true);}

// ---------- Start ----------
window.StudioEditorHooks={afterCanvas(){drawOverlay();if(!relayoutLive.t)relayoutLive.t=setTimeout(()=>{relayoutLive.t=0;relayoutLive();},0);if(!pagesBar.t)pagesBar.t=requestAnimationFrame(()=>{pagesBar.t=0;pagesBar();});registerFonts(E.state());},afterInspector(){try{inspector();}catch(e){console.error(e);}}};
bindPointer();doc.addEventListener('keydown',onKey,true);doc.addEventListener('copy',onCopy);doc.addEventListener('cut',onCopy);doc.addEventListener('paste',onPaste,true);
doc.addEventListener('click',e=>{if(bar&&bar.contains(e.target))toolbarClick(e);});
menus();frameDrop();pagesBar();if(strip){strip.addEventListener('click',pageClick);pageDrag();}
E.renderCanvas();E.renderInspector();registerFonts(E.state());
})();
