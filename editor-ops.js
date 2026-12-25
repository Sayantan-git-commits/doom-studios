(function(root){'use strict';
// Every editing action as a plain function on a Studio project. The editor's buttons and keys, the agent tools (MCP)
// and the checks all call these, so a feature behaves the same wherever it is used.
// apply(state, op) returns {state, result}: it never changes the project it was given.
const C=root.StudioCore||(typeof require==='function'?require('./core.js'):null);
const PC=root.polygonClipping||(typeof require==='function'?(()=>{try{return require('./vendor/polygon-clipping.umd.min.js');}catch(e){try{return require('polygon-clipping');}catch(e2){return null;}}})():null);
const clone=x=>JSON.parse(JSON.stringify(x));
let counter=0;const newId=p=>(p||'l')+Date.now().toString(36)+(counter++).toString(36)+Math.floor(Math.random()*1e6).toString(36);
const round=v=>Math.round(v*100)/100;
const fail=m=>{throw Error(m);};

// ---------- Geometry ----------
function bounds(t){const a=(t.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),cx=t.x+t.w/2,cy=t.y+t.h/2,hw=(t.w*c+t.h*s)/2,hh=(t.w*s+t.h*c)/2;return {x:cx-hw,y:cy-hh,w:hw*2,h:hh*2,cx,cy,r:cx+hw,b:cy+hh};}
function unionBounds(list){if(!list.length)return null;const bs=list.map(bounds),x=Math.min(...bs.map(b=>b.x)),y=Math.min(...bs.map(b=>b.y)),r=Math.max(...bs.map(b=>b.r)),b=Math.max(...bs.map(b=>b.b));return {x,y,w:r-x,h:b-y,r,b,cx:(x+r)/2,cy:(y+b)/2};}
const size=s=>C.canvasSize(s);
function byIds(s,ids){const set=new Set(ids||[]);return s.layers.filter(t=>set.has(t.id));}
function need(s,ids,min=1){const L=byIds(s,ids);if(L.length<min)fail(min>1?`Choose at least ${min} layers.`:'Choose a layer first.');return L;}
// Selecting one member of a group selects the whole group.
function expandGroups(s,ids){const set=new Set(ids||[]);const groups=new Set(s.layers.filter(t=>set.has(t.id)&&t.group).map(t=>t.group));for(const t of s.layers)if(t.group&&groups.has(t.group))set.add(t.id);return s.layers.filter(t=>set.has(t.id)).map(t=>t.id);}

// ---------- Align, distribute, snap ----------
function align(s,{ids,edge,relativeTo}){const L=need(s,ids);const page={x:0,y:0,...size(s)};const ref=relativeTo==='page'||L.length===1?{x:0,y:0,r:page.width,b:page.height,cx:page.width/2,cy:page.height/2}:unionBounds(L);
 // A group moves as one block.
 const units=unitsOf(s,L);
 for(const u of units){const b=unionBounds(u);let dx=0,dy=0;
  if(edge==='left')dx=ref.x-b.x;else if(edge==='center')dx=ref.cx-b.cx;else if(edge==='right')dx=ref.r-b.r;
  else if(edge==='top')dy=ref.y-b.y;else if(edge==='middle')dy=ref.cy-b.cy;else if(edge==='bottom')dy=ref.b-b.b;else fail('Align to left, center, right, top, middle or bottom.');
  for(const t of u){t.x=round(t.x+dx);t.y=round(t.y+dy);}}
}
function unitsOf(s,L){const out=[],seen=new Map();for(const t of L){if(t.group){if(!seen.has(t.group)){const u=[];seen.set(t.group,u);out.push(u);}seen.get(t.group).push(t);}else out.push([t]);}return out;}
function distribute(s,{ids,axis,gap}){const L=need(s,ids,2);const units=unitsOf(s,L).map(u=>({u,b:unionBounds(u)}));if(units.length<2)fail('Choose at least two separate items to space out.');
 const H=axis!=='vertical';units.sort((a,b)=>H?a.b.x-b.b.x:a.b.y-b.b.y);
 const total=units.reduce((a,x)=>a+(H?x.b.w:x.b.h),0),first=units[0].b,last=units[units.length-1].b;
 const space=Number.isFinite(gap)?gap:((H?last.r-first.x:last.b-first.y)-total)/(units.length-1);
 let pos=H?first.x:first.y;for(const {u,b} of units){const d=pos-(H?b.x:b.y);for(const t of u){if(H)t.x=round(t.x+d);else t.y=round(t.y+d);}pos+=(H?b.w:b.h)+space;}
}
// Where a moving selection should land so its edges or centre line up with the page or other layers. Pure: used while dragging.
function snap(s,{ids,dx,dy,threshold=6}){const moving=byIds(s,ids);if(!moving.length)return {dx,dy,guides:[]};const b=unionBounds(moving);const nb={x:b.x+dx,r:b.r+dx,cx:b.cx+dx,y:b.y+dy,b:b.b+dy,cy:b.cy+dy};
 const {width,height}=size(s),set=new Set(ids);const xs=[{v:0,k:'page'},{v:width/2,k:'page'},{v:width,k:'page'}],ys=[{v:0,k:'page'},{v:height/2,k:'page'},{v:height,k:'page'}];
 for(const g of s.guides||[])(g.axis==='x'?xs:ys).push({v:g.at,k:'guide'});
 for(const t of s.layers){if(set.has(t.id)||t.visible===false||t.role==='background')continue;const o=bounds(t);xs.push({v:o.x},{v:o.cx},{v:o.r});ys.push({v:o.y},{v:o.cy},{v:o.b});}
 const best=(cands,edges)=>{let bestD=threshold+1,shift=0,line=null;for(const e of edges)for(const c of cands){const d=c.v-e;if(Math.abs(d)<Math.abs(bestD)){bestD=d;shift=d;line=c.v;}}return Math.abs(bestD)<=threshold?{shift,line}:null;};
 const sx=best(xs,[nb.x,nb.cx,nb.r]),sy=best(ys,[nb.y,nb.cy,nb.b]);const guides=[];
 if(sx)guides.push({axis:'x',at:sx.line});if(sy)guides.push({axis:'y',at:sy.line});
 // Equal gaps: if the moved block sits between two neighbours on a row, offer the middle.
 return {dx:dx+(sx?sx.shift:0),dy:dy+(sy?sy.shift:0),guides};}

// ---------- Groups, order, flip, visibility ----------
function group(s,{ids,name}){const L=need(s,expandGroups(s,ids),2);const g=newId('g');for(const t of L){t.group=g;}const idx=Math.max(...L.map(t=>s.layers.indexOf(t)));const rest=s.layers.filter(t=>!L.includes(t));const at=rest.indexOf(s.layers.slice(idx+1).find(t=>!L.includes(t)));s.layers=at<0?[...rest,...L]:[...rest.slice(0,at),...L,...rest.slice(at)];if(name)s.groupNames={...(s.groupNames||{}),[g]:String(name).slice(0,60)};return g;}
function ungroup(s,{ids}){const L=need(s,expandGroups(s,ids));for(const t of L)delete t.group;}
function order(s,{ids,to}){const L=need(s,expandGroups(s,ids)),set=new Set(L.map(t=>t.id));let rest=s.layers.filter(t=>!set.has(t.id));
 if(to==='front')s.layers=[...rest,...L];else if(to==='back')s.layers=[...L,...rest];
 else if(to==='forward'||to==='backward'){const first=s.layers.findIndex(t=>set.has(t.id)),lastI=s.layers.length-1-[...s.layers].reverse().findIndex(t=>set.has(t.id));
  if(to==='forward'){const next=s.layers.slice(lastI+1).find(t=>!set.has(t.id));if(!next)return;const at=rest.indexOf(next)+1;s.layers=[...rest.slice(0,at),...L,...rest.slice(at)];}
  else{const prev=[...s.layers.slice(0,first)].reverse().find(t=>!set.has(t.id));if(!prev)return;const at=rest.indexOf(prev);s.layers=[...rest.slice(0,at),...L,...rest.slice(at)];}}
 else fail('Order is front, back, forward or backward.');}
function flip(s,{ids,axis}){const L=need(s,expandGroups(s,ids));const b=unionBounds(L);for(const t of L){if(axis==='vertical'){t.flipY=!t.flipY;if(L.length>1)t.y=round(b.y+b.b-(t.y+t.h));if(t.rotation)t.rotation=-t.rotation;}else{t.flipX=!t.flipX;if(L.length>1)t.x=round(b.x+b.r-(t.x+t.w));if(t.rotation)t.rotation=-t.rotation;}if(!t.flipX)delete t.flipX;if(!t.flipY)delete t.flipY;}}
function move(s,{ids,dx=0,dy=0}){for(const t of need(s,expandGroups(s,ids))){t.x=round(t.x+dx);t.y=round(t.y+dy);}}
function setProps(s,{ids,props}){if(!props||typeof props!=='object')fail('Give the properties to change.');const banned=['id','type'];for(const t of need(s,ids)){for(const [k,v] of Object.entries(props)){if(banned.includes(k))continue;if(v===null)delete t[k];else t[k]=v;}}}
function remove(s,{ids}){const set=new Set(expandGroups(s,ids));if(!set.size)fail('Choose a layer first.');s.layers=s.layers.filter(t=>!set.has(t.id));}

// ---------- Clipboard and styles ----------
const CLIP='doom-studio-layers/1';
function copy(s,{ids}){const L=need(s,expandGroups(s,ids));return {kind:CLIP,layers:clone(L)};}
function paste(s,{clipboard,dx=24,dy=24,x,y}){const c=typeof clipboard==='string'?JSON.parse(clipboard):clipboard;if(!c||c.kind!==CLIP||!Array.isArray(c.layers)||!c.layers.length)fail('Nothing to paste. Copy a layer first.');
 const L=clone(c.layers),groups=new Map(),b=unionBounds(L);const ox=Number.isFinite(x)?x-b.x:dx,oy=Number.isFinite(y)?y-b.y:dy;
 for(const t of L){t.id=newId();t.x=round(t.x+ox);t.y=round(t.y+oy);if(t.group){if(!groups.has(t.group))groups.set(t.group,newId('g'));t.group=groups.get(t.group);}delete t.locked;}
 if(s.layers.length+L.length>(C.layerLimit||300))fail('A poster holds at most '+(C.layerLimit||300)+' layers.');s.layers.push(...L);return L.map(t=>t.id);}
function duplicate(s,{ids,dx=24,dy=24}){return paste(s,{clipboard:copy(s,{ids}),dx,dy});}
const STYLE_KEYS={text:['font','weight','italic','size','color','align','letterSpacing','lineHeight','underline','strike','textCase','effect','effectColor','gradient','opacity','shadowColor','text3d','text3dStyle','text3dDepth','text3dAngle','text3dColor','text3dStroke','text3dStrokeColor','text3dStrokeWidth','text3dShadow','text3dShadowColor','backgroundEnabled','backgroundColor','backgroundPadding','dropShadow'],
 shape:['color','stroke','strokeWidth','dashArray','gradient','noFill','opacity','radius','dropShadow'],image:['filters','preset','border','radius','frame','opacity','dropShadow'],ribbon:['color','textColor','size','style','opacity'],sticker:['color','textColor','size','style','opacity']};
function copyStyle(s,{id}){const t=need(s,[id])[0];const out={kind:'doom-studio-style/1',from:t.type,style:{}};for(const k of STYLE_KEYS[t.type]||[])if(t[k]!==undefined)out.style[k]=clone(t[k]);if(t.type==='text'&&t.color&&!out.style.color)out.style.color=t.color;return out;}
function pasteStyle(s,{style,ids}){const st=style&&style.style?style:{style:style||{},from:null};const shared=['color','opacity','dropShadow','gradient'];
 for(const t of need(s,ids)){const allowed=new Set(STYLE_KEYS[t.type]||[]);for(const [k,v] of Object.entries(st.style)){if(!allowed.has(k)&&!shared.includes(k))continue;if(k==='size'&&st.from!==t.type)continue;t[k]=clone(v);}
  if(t.type==='text'&&Array.isArray(t.runs))delete t.runs;}}

// ---------- Text ----------
function styleRange(s,{id,start,end,style}){const t=need(s,[id])[0];if(t.type!=='text')fail('Mixed styles are for text layers.');const len=t.text.length;start=Math.max(0,Math.min(len,start|0));end=Math.max(start,Math.min(len,end|0));if(end===start)fail('Select some letters first.');
 let runs=Array.isArray(t.runs)&&t.runs.map(r=>r.text).join('')===t.text?t.runs:[{text:t.text}];
 // Split runs at start and end, then style the middle.
 const out=[];let pos=0;for(const r of runs){const a=pos,b=pos+r.text.length;pos=b;const cuts=[a,Math.max(a,Math.min(b,start)),Math.max(a,Math.min(b,end)),b];for(let i=0;i<3;i++){if(cuts[i+1]<=cuts[i])continue;const piece={...r,text:t.text.slice(cuts[i],cuts[i+1])};if(i===1)for(const [k,v] of Object.entries(style||{})){if(v===null||v===false)delete piece[k];else piece[k]=v;}out.push(piece);}}
 // Merge neighbours with the same style.
 const same=(a,b)=>JSON.stringify({...a,text:0})===JSON.stringify({...b,text:0});const merged=[];for(const r of out){const last=merged[merged.length-1];if(last&&same(last,r))last.text+=r.text;else merged.push({...r});}
 if(merged.length===1&&Object.keys(merged[0]).length===1)delete t.runs;else t.runs=merged;}
function setText(s,{id,text}){const t=need(s,[id])[0];if(typeof text!=='string')fail('Give the new text.');t.text=text;if(t.runs)delete t.runs;}

// ---------- Photos ----------
function crop(s,{id,zoom,focusX,focusY}){const t=need(s,[id])[0];if(t.type!=='image')fail('Crop works on pictures.');if(zoom!==undefined)t.zoom=Math.max(1,Math.min(8,zoom));if(focusX!==undefined)t.focusX=Math.max(0,Math.min(1,focusX));if(focusY!==undefined)t.focusY=Math.max(0,Math.min(1,focusY));t.fit='cover';}
function frame(s,{id,frame:f}){const t=need(s,[id])[0];if(t.type!=='image')fail('Frames hold pictures.');if(!f||f==='none'){delete t.frame;return;}if(!C.pro.FRAMES.includes(f))fail('Frame is one of '+C.pro.FRAMES.join(', ')+'.');t.frame=f;t.fit='cover';}
function adjust(s,{ids,filters,preset}){for(const t of need(s,ids)){if(t.type!=='image')continue;if(preset!==undefined){if(preset==='none'||preset===null)delete t.preset;else t.preset=preset;}if(filters){t.filters={...(t.filters||{}),...filters};for(const [k,v] of Object.entries(t.filters))if(v===0||v===null)delete t.filters[k];if(!Object.keys(t.filters).length)delete t.filters;}}}
// A grid of picture frames.
function grid(s,{cols=2,rows=2,gap=16,x=0,y=0,w,h,frame:f='rectangle',radius=0}){const {width,height}=size(s);w=w||width;h=h||height;const cw=(w-gap*(cols-1))/cols,ch=(h-gap*(rows-1))/rows,g=newId('g'),ids=[];
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const L=C.layer('shape',{name:'Photo frame '+(ids.length+1),shape:f==='rectangle'&&radius?'rounded':f,x:round(x+c*(cw+gap)),y:round(y+r*(ch+gap)),w:round(cw),h:round(ch),color:'#d9d6d0',group:g,...(radius?{radius}:{}),frameSlot:true});L.id=newId();s.layers.push(L);ids.push(L.id);}return ids;}
// Put a picture into a frame slot: the slot becomes the picture, cropped to fill it.
function fillFrame(s,{slot,src}){const t=need(s,[slot])[0];if(typeof src!=='string')fail('Give the picture.');const img=C.layer('image',{src,x:t.x,y:t.y,w:t.w,h:t.h,rotation:t.rotation||0,name:'Photo',fit:'cover',frame:['rectangle','rounded','circle','arch','hexagon','pentagon','octagon','diamond','triangle','star','heart','blob','semicircle','leaf','teardrop','parallelogram'].includes(t.shape)?t.shape:'rectangle',...(t.radius?{radius:t.radius}:{}),...(t.group?{group:t.group}:{})});img.id=t.id;s.layers[s.layers.indexOf(t)]=img;}

// ---------- Pages ----------
function pages(s){if(!Array.isArray(s.pages)){s.pages=[{id:newId('p'),name:'Page 1',background:clone(s.background),layers:[]}];s.page=0;}s.pages[s.page]={...s.pages[s.page],background:clone(s.background),layers:clone(s.layers)};return s.pages;}
function goPage(s,i){const P=pages(s);if(!(i>=0&&i<P.length))fail('No page '+(i+1)+'.');s.page=i;s.background=clone(P[i].background);s.layers=clone(P[i].layers);}
function addPage(s,{after,copy:dup=false,blank=true}){const P=pages(s);const at=Number.isInteger(after)?after+1:s.page+1;const base=P[s.page];const page={id:newId('p'),name:'Page '+(P.length+1),background:clone(base.background),layers:dup?clone(base.layers).map(t=>({...t,id:newId()})):[]};P.splice(at,0,page);goPage(s,at);return at;}
function deletePage(s,{index}){const P=pages(s);if(P.length<2)fail('A design keeps at least one page.');const i=Number.isInteger(index)?index:s.page;P.splice(i,1);goPage(s,Math.min(i,P.length-1));if(P.length===1){delete s.pages;delete s.page;}}
function movePage(s,{from,to}){const P=pages(s);if(!(from>=0&&from<P.length&&to>=0&&to<P.length))fail('No such page.');const [p]=P.splice(from,1);P.splice(to,0,p);goPage(s,to);}
function renamePage(s,{index,name}){const P=pages(s);P[index??s.page].name=String(name||'').slice(0,60)||('Page '+((index??s.page)+1));}
function allPages(s){if(!Array.isArray(s.pages))return [{name:s.name,background:s.background,layers:s.layers}];const P=clone(s.pages);P[s.page]={...P[s.page],background:clone(s.background),layers:clone(s.layers)};return P;}
function pageState(s,i){const P=allPages(s);const p=P[i];return {version:1,name:(s.name||'Poster')+(P.length>1?' '+(i+1):''),canvas:s.canvas,background:p.background,layers:p.layers};}

// ---------- Resize ----------
const FORMATS={square:[1080,1080],portrait:[1080,1350],story:[1080,1920],landscape:[1920,1080],'4:3':[1200,900],youtube:[1280,720],linkedin:[1200,627],a4:[2480,3508],'facebook-cover':[1640,624],'twitter-post':[1600,900],'pinterest':[1000,1500]};
function resized(s,{width,height,format}){if(format){if(!FORMATS[format])fail('Format is one of '+Object.keys(FORMATS).join(', ')+'.');[width,height]=FORMATS[format];}
 if(!(width>0&&height>0))fail('Give a width and height.');const out=clone(s);const old=size(s);out.canvas={width:Math.round(width),height:Math.round(height)};
 const sx=width/old.width,sy=height/old.height,k=Math.min(sx,sy);
 const fix=L=>{for(const t of L){const full=t.w>=old.width*.9&&t.h>=old.height*.9||t.role==='background';
  if(full){t.x=round(t.x*sx);t.y=round(t.y*sy);t.w=round(t.w*sx);t.h=round(t.h*sy);continue;}
  const cx=(t.x+t.w/2)*sx,cy=(t.y+t.h/2)*sy;t.w=round(t.w*k);t.h=round(t.h*k);if(t.size)t.size=Math.max(4,round(t.size*k));if(t.strokeWidth)t.strokeWidth=round(Math.min(30,t.strokeWidth*k));if(t.letterSpacing)t.letterSpacing=round(t.letterSpacing*k);
  // Wide items stretch with a wider page so lines and bars still reach across.
  if(t.type==='text'||t.w>old.width*.6*k){const want=t.w/k*sx*k;if(sx>sy&&t.w*sx/k>t.w){t.w=round(Math.min(width-(cx-t.w/2<0?0:0),t.w*(sx/k)));}}
  t.x=round(Math.max(-t.w*.5,Math.min(width-t.w*.5,cx-t.w/2)));t.y=round(Math.max(-t.h*.5,Math.min(height-t.h*.5,cy-t.h/2)));
  if(t.type==='text'&&C.isTextOverflowing&&C.isTextOverflowing(t)){const lines=C.wrappedLines(t).length;t.h=round(Math.max(t.h,lines*t.size*(C.pro.lineHeight(t))+4));}}};
 fix(out.layers);if(Array.isArray(out.pages))out.pages.forEach((p,i)=>{if(i!==out.page)fix(p.layers);});out.name=(s.name||'Poster')+' '+out.canvas.width+'x'+out.canvas.height;return out;}

// ---------- Animation ----------
const ease=p=>1-Math.pow(1-p,3);
function animationLength(s){let end=0;for(const P of allPages(s))for(const t of P.layers)if(t.anim&&t.anim.type!=='none')end=Math.max(end,(t.anim.delay||0)+(t.anim.duration||.8));return end?end+1.5:0;}
function animate(s,{ids,type,delay,duration,stagger=0}){const L=need(s,ids);L.forEach((t,i)=>{if(!type||type==='none'){delete t.anim;return;}if(!C.pro.ANIMS.includes(type))fail('Animation is one of '+C.pro.ANIMS.join(', ')+'.');t.anim={type,delay:round((delay??0)+i*stagger),duration:duration??.8};});}
// The poster at a moment in its animation: a pure function of time, used for the preview and for MP4/GIF export.
function animatedState(s,time){const out=clone(s);for(const t of out.layers){const a=t.anim;if(!a||a.type==='none')continue;const p=Math.max(0,Math.min(1,(time-(a.delay||0))/(a.duration||.8))),e=ease(p),o=t.opacity??1;delete t.anim;
 const scale=k=>{const cx=t.x+t.w/2,cy=t.y+t.h/2;t.w*=k;t.h*=k;t.x=cx-t.w/2;t.y=cy-t.h/2;if(t.size)t.size=Math.max(4,t.size*k);};
 switch(a.type){case 'fade':t.opacity=o*e;break;case 'rise':t.y+=(1-e)*90;t.opacity=o*e;break;case 'drop':t.y-=(1-e)*90;t.opacity=o*e;break;
  case 'pop':{const k=p<=0?.01:p<.7?.01+1.14*ease(p/.7):1.15-.15*ease((p-.7)/.3);scale(Math.max(.01,k));t.opacity=o*Math.min(1,p*3);break;}
  case 'slide-left':t.x+=(1-e)*220;t.opacity=o*e;break;case 'slide-right':t.x-=(1-e)*220;t.opacity=o*e;break;
  case 'zoom':scale(1+.35*(1-e));t.opacity=o*e;break;case 'spin':t.rotation=(t.rotation||0)-(1-e)*180;scale(.4+.6*e);t.opacity=o*e;break;
  case 'typewriter':if(t.type==='text'){const n=Math.floor(t.text.length*p);t.text=t.text.slice(0,n);delete t.runs;}else t.opacity=o*e;break;}
 t.opacity=Math.max(0,Math.min(1,round(t.opacity??1)));if(t.opacity===0)t.visible=false;}return out;}

// ---------- Auto layout ----------
function autoLayout(s,{frame:fid,children,direction='column',gap=16,padding=24,align='start',hug=true}){const f=need(s,[fid])[0];const kids=children?need(s,children):[],known=new Set(kids.map(t=>t.id));f.autoLayout={direction,gap,padding,align,hug,children:[...new Set(children||[])].filter(id=>known.has(id)&&id!==f.id)};relayout(s);}
function relayout(s){for(const f of s.layers){const a=f.autoLayout;if(!a)continue;const kids=a.children.map(id=>s.layers.find(t=>t.id===id)).filter(Boolean);if(!kids.length)continue;const row=a.direction==='row';
 let pos=(row?f.x:f.y)+(a.padding||0);let maxCross=0;
 for(const k of kids)if(k.type==='text'){const lines=C.wrappedLines(k).length;k.h=round(Math.max(k.h,lines*k.size*C.pro.lineHeight(k)+4));}
 // Fitting the layers means the frame is exactly as deep as its largest layer, so it also shrinks when the direction changes.
 if(a.hug!==false){const most=Math.max(...kids.map(k=>row?k.h:k.w));if(row)f.h=round(most+2*(a.padding||0));else f.w=round(most+2*(a.padding||0));}
 const cross=row?f.h-2*(a.padding||0):f.w-2*(a.padding||0);
 for(const k of kids){
  if(row){k.x=round(pos);const off=a.align==='center'?(cross-k.h)/2:a.align==='end'?cross-k.h:0;k.y=round(f.y+(a.padding||0)+Math.max(0,off));pos+=k.w+(a.gap||0);maxCross=Math.max(maxCross,k.h);}
  else{k.y=round(pos);const off=a.align==='center'?(cross-k.w)/2:a.align==='end'?cross-k.w:0;k.x=round(f.x+(a.padding||0)+Math.max(0,off));pos+=k.h+(a.gap||0);maxCross=Math.max(maxCross,k.w);}}
 if(a.hug!==false){const end=pos-(a.gap||0)+(a.padding||0);if(row)f.w=round(end-f.x);else f.h=round(end-f.y);}}}

// ---------- Components ----------
function makeComponent(s,{ids,name}){const L=need(s,expandGroups(s,ids));const id=newId('c'),b=unionBounds(L);s.symbols=s.symbols||[];
 const g=L.every(t=>t.group&&t.group===L[0].group)?L[0].group:newId('g');
 s.symbols.push({id,name:String(name||'Component').slice(0,60),w:round(b.w),h:round(b.h),layers:L.map((t,i)=>{const c=clone(t);c.x=round(t.x-b.x);c.y=round(t.y-b.y);delete c.group;delete c.symbol;return c;})});
 L.forEach((t,i)=>{t.group=g;t.symbol={id,part:i};});return id;}
function insertComponent(s,{component,x=100,y=100}){const sym=(s.symbols||[]).find(c=>c.id===component);if(!sym)fail('No component '+component+'.');const g=newId('g');const L=sym.layers.map((c,i)=>({...clone(c),id:newId(),x:round(x+c.x),y:round(y+c.y),group:g,symbol:{id:sym.id,part:i}}));s.layers.push(...L);return L.map(t=>t.id);}
// Change one copy, update every copy: the edited copy becomes the component and the others follow, keeping their own place.
function syncComponent(s,{id}){const t=need(s,[id])[0];if(!t.symbol)fail('This layer is not part of a component.');const sym=(s.symbols||[]).find(c=>c.id===t.symbol.id);if(!sym)fail('The component is missing.');
 const inst=s.layers.filter(l=>l.group===t.group&&l.symbol&&l.symbol.id===sym.id),b=unionBounds(inst);
 sym.layers=inst.sort((a,c)=>a.symbol.part-c.symbol.part).map(l=>{const c=clone(l);c.x=round(l.x-b.x);c.y=round(l.y-b.y);delete c.group;delete c.symbol;delete c.id;return c;});
 inst.forEach((l,i)=>l.symbol.part=i);
 const others=new Map();for(const l of s.layers)if(l.symbol&&l.symbol.id===sym.id&&l.group!==t.group){if(!others.has(l.group))others.set(l.group,[]);others.get(l.group).push(l);}
 let updated=0;for(const [g,list] of others){const ob=unionBounds(list);const keepIds=list.sort((a,c)=>a.symbol.part-c.symbol.part).map(l=>l.id);const fresh=sym.layers.map((c,i)=>({...clone(c),id:keepIds[i]||newId(),x:round(ob.x+c.x),y:round(ob.y+c.y),group:g,symbol:{id:sym.id,part:i}}));
  const first=s.layers.indexOf(list[0]);s.layers=s.layers.filter(l=>!list.includes(l));s.layers.splice(Math.min(first,s.layers.length),0,...fresh);updated++;}return updated;}
function detachComponent(s,{ids}){for(const t of need(s,expandGroups(s,ids)))delete t.symbol;}

// ---------- Pen paths and combining shapes ----------
function pathFromPoints(s,{points,closed=true,color='#111111',stroke,strokeWidth=0,smooth=false,name='Pen path'}){if(!Array.isArray(points)||points.length<2)fail('A path needs at least two points.');
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(1,Math.max(...xs)-x0),h=Math.max(1,Math.max(...ys)-y0);
 const P=points.map(p=>({x:round(p.x-x0),y:round(p.y-y0),c1:p.c1&&{x:round(p.c1.x-x0),y:round(p.c1.y-y0)},c2:p.c2&&{x:round(p.c2.x-x0),y:round(p.c2.y-y0)}}));
 let d=`M ${P[0].x} ${P[0].y}`;const seg=(a,b)=>{if(a.c2||b.c1){const c1=a.c2||a,c2=b.c1||b;return ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;}if(smooth){const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;return ` Q ${a.x} ${a.y} ${mx} ${my}`;}return ` L ${b.x} ${b.y}`;};
 for(let i=1;i<P.length;i++)d+=seg(P[i-1],P[i]);if(closed)d+=seg(P[P.length-1],P[0])+' Z';
 const L=C.layer('shape',{name,shape:'path',d,pathW:w,pathH:h,x:round(x0),y:round(y0),w:round(w),h:round(h),color,...(stroke?{stroke}:{}),strokeWidth,...(closed?{}:{noFill:true,strokeWidth:strokeWidth||4,stroke:stroke||color})});L.id=newId();s.layers.push(L);return L.id;}
// Shape outlines as polygons in poster coordinates.
function flattenPath(d,steps=16){const tok=d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g)||[];let i=0,cmd='',x=0,y=0,sx=0,sy=0,lc=null,lq=null;const polys=[];let cur=[];const num=()=>parseFloat(tok[i++]);
 const push=(px,py)=>cur.push([px,py]);
 while(i<tok.length){if(/[a-z]/i.test(tok[i]))cmd=tok[i++];const rel=cmd===cmd.toLowerCase(),c=cmd.toUpperCase();
  if(c==='M'){if(cur.length>2)polys.push(cur);cur=[];x=(rel?x:0)+num();y=(rel?y:0)+num();sx=x;sy=y;push(x,y);cmd=rel?'l':'L';lc=lq=null;}
  else if(c==='L'){x=(rel?x:0)+num();y=(rel?y:0)+num();push(x,y);lc=lq=null;}
  else if(c==='H'){x=(rel?x:0)+num();push(x,y);lc=lq=null;}else if(c==='V'){y=(rel?y:0)+num();push(x,y);lc=lq=null;}
  else if(c==='C'||c==='S'){let x1,y1;if(c==='C'){x1=(rel?x:0)+num();y1=(rel?y:0)+num();}else{x1=lc?2*x-lc[0]:x;y1=lc?2*y-lc[1]:y;}const x2=(rel?x:0)+num(),y2=(rel?y:0)+num(),ex=(rel?x:0)+num(),ey=(rel?y:0)+num();for(let k=1;k<=steps;k++){const t=k/steps,m=1-t;push(m*m*m*x+3*m*m*t*x1+3*m*t*t*x2+t*t*t*ex,m*m*m*y+3*m*m*t*y1+3*m*t*t*y2+t*t*t*ey);}lc=[x2,y2];lq=null;x=ex;y=ey;}
  else if(c==='Q'||c==='T'){let x1,y1;if(c==='Q'){x1=(rel?x:0)+num();y1=(rel?y:0)+num();}else{x1=lq?2*x-lq[0]:x;y1=lq?2*y-lq[1]:y;}const ex=(rel?x:0)+num(),ey=(rel?y:0)+num();for(let k=1;k<=steps;k++){const t=k/steps,m=1-t;push(m*m*x+2*m*t*x1+t*t*ex,m*m*y+2*m*t*y1+t*t*ey);}lq=[x1,y1];lc=null;x=ex;y=ey;}
  else if(c==='A'){const rx=num(),ry=num(),rot=num(),large=num(),sweep=num(),ex=(rel?x:0)+num(),ey=(rel?y:0)+num();arcPoints(x,y,rx,ry,rot,large,sweep,ex,ey,steps*2).forEach(p=>push(p[0],p[1]));x=ex;y=ey;lc=lq=null;}
  else if(c==='Z'){if(cur.length>2)polys.push(cur);cur=[];x=sx;y=sy;lc=lq=null;}else i++;}
 if(cur.length>2)polys.push(cur);return polys;}
function arcPoints(x1,y1,rx,ry,phi,fa,fs,x2,y2,n){if(!rx||!ry)return [[x2,y2]];phi*=Math.PI/180;const c=Math.cos(phi),s=Math.sin(phi),dx=(x1-x2)/2,dy=(y1-y2)/2,xp=c*dx+s*dy,yp=-s*dx+c*dy;let l=xp*xp/(rx*rx)+yp*yp/(ry*ry);if(l>1){rx*=Math.sqrt(l);ry*=Math.sqrt(l);}
 const sign=fa===fs?-1:1,sq=Math.max(0,(rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)/(rx*rx*yp*yp+ry*ry*xp*xp)),k=sign*Math.sqrt(sq),cxp=k*rx*yp/ry,cyp=-k*ry*xp/rx,cx=c*cxp-s*cyp+(x1+x2)/2,cy=s*cxp+c*cyp+(y1+y2)/2;
 const ang=(ux,uy,vx,vy)=>{const a=Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy);return a;};let t1=ang(1,0,(xp-cxp)/rx,(yp-cyp)/ry),dt=ang((xp-cxp)/rx,(yp-cyp)/ry,(-xp-cxp)/rx,(-yp-cyp)/ry);if(!fs&&dt>0)dt-=2*Math.PI;else if(fs&&dt<0)dt+=2*Math.PI;
 const out=[];for(let k2=1;k2<=n;k2++){const t=t1+dt*k2/n;out.push([cx+rx*Math.cos(t)*c-ry*Math.sin(t)*s,cy+rx*Math.cos(t)*s+ry*Math.sin(t)*c]);}return out;}
function shapePolygons(t){let local;if(t.shape==='path'){const sx=t.w/(t.pathW||t.w),sy=t.h/(t.pathH||t.h);local=flattenPath(t.d).map(p=>p.map(([x,y])=>[x*sx,y*sy]));}
 else{const svg=root.StudioShapes||(typeof require==='function'?require('./shapes.js'):null);const g=svg.draw({...t,color:'#000000'});local=[];
  for(const m of g.matchAll(/<path[^>]*\sd="([^"]+)"/g))local.push(...flattenPath(m[1]));
  for(const m of g.matchAll(/<rect([^>]*)\/>/g)){const a=k=>{const r=m[1].match(new RegExp('\\s'+k+'="([^"]+)"'));return r?parseFloat(r[1]):0;};const x=a('x'),y=a('y'),w=a('width'),h=a('height'),rx=Math.min(a('rx'),w/2,h/2);if(rx>0){const pts=[];const q=(cx,cy,a0)=>{for(let k=0;k<=8;k++){const th=a0+k/8*Math.PI/2;pts.push([cx+rx*Math.cos(th),cy+rx*Math.sin(th)]);}};q(x+w-rx,y+rx,-Math.PI/2);q(x+w-rx,y+h-rx,0);q(x+rx,y+h-rx,Math.PI/2);q(x+rx,y+rx,Math.PI);local.push(pts);}else local.push([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);}
  for(const m of g.matchAll(/<ellipse([^>]*)\/>/g)){const a=k=>{const r=m[1].match(new RegExp('\\s'+k+'="([^"]+)"'));return r?parseFloat(r[1]):0;};const cx=a('cx'),cy=a('cy'),rx=a('rx'),ry=a('ry');const pts=[];for(let k=0;k<64;k++){const th=k/64*2*Math.PI;pts.push([cx+rx*Math.cos(th),cy+ry*Math.sin(th)]);}if(!/fill="none"/.test(m[1]))local.push(pts);}
  for(const m of g.matchAll(/<polygon[^>]*points="([^"]+)"/g))local.push(m[1].trim().split(/\s+/).map(p=>p.split(',').map(Number)));}
 const a=(t.rotation||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=t.w/2,cy=t.h/2;
 return local.map(poly=>poly.map(([x,y])=>{if(t.flipX)x=t.w-x;if(t.flipY)y=t.h-y;const dx=x-cx,dy=y-cy;return [t.x+cx+dx*c-dy*s,t.y+cy+dx*s+dy*c];}));}
function combine(s,{ids,mode}){const op=mode;if(!PC)fail('Combining shapes needs the polygon-clipping library.');const L=need(s,ids,2);if(L.some(t=>t.type!=='shape'))fail('Only shapes can be combined. Pictures and text cannot.');
 const geoms=L.map(t=>shapePolygons(t).map(p=>[p]));const f={union:PC.union,subtract:PC.difference,intersect:PC.intersection,exclude:PC.xor}[op];if(!f)fail('Combine with union, subtract, intersect or exclude.');
 const res=f(...geoms);if(!res.length)fail('The shapes do not overlap, so nothing is left.');
 const pts=res.flat(2),x0=Math.min(...pts.map(p=>p[0])),y0=Math.min(...pts.map(p=>p[1])),x1=Math.max(...pts.map(p=>p[0])),y1=Math.max(...pts.map(p=>p[1]));
 const d=res.map(poly=>poly.map(ring=>'M '+ring.map(([x,y])=>round(x-x0)+' '+round(y-y0)).join(' L ')+' Z').join(' ')).join(' ');
 const first=L[0];const shape=C.layer('shape',{name:{union:'Combined shape',subtract:'Cut shape',intersect:'Overlap shape',exclude:'Exclusive shape'}[op],shape:'path',d,pathW:round(x1-x0),pathH:round(y1-y0),x:round(x0),y:round(y0),w:round(x1-x0),h:round(y1-y0),color:first.color,...(first.gradient?{gradient:first.gradient}:{}),...(first.stroke?{stroke:first.stroke,strokeWidth:first.strokeWidth}:{}),opacity:first.opacity??1});shape.id=newId();
 const at=s.layers.indexOf(first);s.layers=s.layers.filter(t=>!L.includes(t));s.layers.splice(Math.min(at,s.layers.length),0,shape);return shape.id;}

// ---------- Bulk create and translate helpers ----------
function textEntries(s){const out=[];allPages(s).forEach((P,pi)=>P.layers.forEach(t=>{if(['text','ribbon','sticker'].includes(t.type)&&t.text&&t.text.trim())out.push({page:pi,id:t.id,text:t.text});}));return out;}
function applyTexts(s,{texts}){const map=new Map(texts.map(x=>[x.id,x.text]));const fix=L=>{for(const t of L)if(map.has(t.id)){t.text=String(map.get(t.id));delete t.runs;if(t.type==='text'&&C.isTextOverflowing(t))t.size=C.autoFitTextSize({...t});}};fix(s.layers);if(Array.isArray(s.pages))s.pages.forEach((p,i)=>{if(i!==s.page)fix(p.layers);});}
function bulkFields(s){const set=new Set();for(const P of allPages(s))for(const t of P.layers){for(const m of String(t.text||'').matchAll(/\{\{\s*([^}]+?)\s*\}\}/g))set.add(m[1]);if(t.bulkField)set.add(t.bulkField);}return [...set];}
function bulk(s,{rows,nameColumn}){if(!Array.isArray(rows)||!rows.length)fail('Give at least one row of data.');if(rows.length>500)fail('Bulk create makes at most 500 designs at a time.');
 return rows.map((row,i)=>{const out=clone(s);const fill=L=>{for(const t of L){if(typeof t.text==='string'&&/\{\{/.test(t.text)){t.text=t.text.replace(/\{\{\s*([^}]+?)\s*\}\}/g,(m,k)=>Object.hasOwn(row,k)?String(row[k]):m);delete t.runs;}
   if(t.bulkField&&Object.hasOwn(row,t.bulkField)){const v=String(row[t.bulkField]);if(t.type==='image'&&/^data:image\/(png|jpeg|webp);base64,/.test(v))t.src=v;else if(t.type!=='image'){t.text=v;delete t.runs;}else if(/^#[0-9a-f]{6}$/i.test(v))t.color=v;}
   if(t.type==='text'&&C.isTextOverflowing(t))t.size=C.autoFitTextSize({...t});}};
  fill(out.layers);if(Array.isArray(out.pages))out.pages.forEach((p,j)=>{if(j!==out.page)fill(p.layers);});out.name=(nameColumn&&row[nameColumn])?String(row[nameColumn]):(s.name||'Design')+' '+(i+1);return out;});}
function parseCsv(text){const rows=[];let row=[],cell='',q=false;for(let i=0;i<text.length;i++){const ch=text[i];if(q){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')q=false;else cell+=ch;}else if(ch==='"')q=true;else if(ch===','||ch==='\t'){row.push(cell);cell='';}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(c=>c!==''))rows.push(row);row=[];cell='';}else cell+=ch;}row.push(cell);if(row.some(c=>c!==''))rows.push(row);
 if(rows.length<2)fail('A spreadsheet needs a header row and at least one row of data.');const head=rows[0].map(h=>h.trim());return rows.slice(1).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]??'').trim()])));}

// ---------- Design to code ----------
function toHtml(s,{title,fontCss}={}){const {width,height}=size(s);const esc=C.esc;const css=[],html=[];
 const bg=C.svg({...s,layers:[]}).replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'');
 s.layers.forEach((t,i)=>{if(t.visible===false)return;const cls='l'+i,base=`left:${round(t.x)}px;top:${round(t.y)}px;width:${round(t.w)}px;height:${round(t.h)}px;opacity:${t.opacity??1};${t.rotation?`transform:rotate(${t.rotation}deg);`:''}`;
  if(t.type==='text'&&!t.text3d&&(!t.text3dStyle||t.text3dStyle==='none')&&!t.curve&&!t.effect){const fam=C.pro&&C.esc?t.font:t.font;css.push(`.${cls}{${base}font-family:'${fam}',sans-serif;font-size:${t.size}px;font-weight:${t.weight};${t.italic?'font-style:italic;':''}color:${t.color};text-align:${t.align};line-height:${C.pro.lineHeight(t)};${t.letterSpacing?`letter-spacing:${t.letterSpacing}px;`:''}${t.textCase&&t.textCase!=='none'?`text-transform:${{upper:'uppercase',lower:'lowercase',title:'capitalize'}[t.textCase]};`:''}${t.underline||t.strike?`text-decoration:${[t.underline&&'underline',t.strike&&'line-through'].filter(Boolean).join(' ')};`:''}white-space:pre-wrap;margin:0}`);
   const inner=Array.isArray(t.runs)?t.runs.map(r=>{const st=[r.weight&&`font-weight:${r.weight}`,r.italic&&'font-style:italic',r.color&&`color:${r.color}`,(r.underline||r.strike)&&`text-decoration:${[r.underline&&'underline',r.strike&&'line-through'].filter(Boolean).join(' ')}`].filter(Boolean).join(';');return st?`<span style="${st}">${esc(r.text)}</span>`:esc(r.text);}).join(''):esc(t.text);
   html.push(`  <p class="${cls}">${inner}</p>`);}
  else if(t.type==='image'&&!C.pro.handlesImage(t)){css.push(`.${cls}{${base}object-fit:contain}`);html.push(`  <img class="${cls}" src="${esc(t.src)}" alt="${esc(t.name||'')}">`);}
  else{const one=C.svg({version:1,canvas:{width,height},background:{...s.background,mode:'transparent',visible:false,count:0},layers:[{...t,x:0,y:0,rotation:0}]}).replace(/<svg[^>]*>/,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMinYMin meet" style="overflow:visible">`);css.push(`.${cls}{${base}overflow:visible}`);html.push(`  <div class="${cls}" aria-hidden="true">${one}</div>`);}});
 const fonts=[...new Set(s.layers.filter(t=>t.type==='text').map(t=>t.font))];
 return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title||s.name||'Design')}</title>\n<!-- Fonts used: ${esc(fonts.join(', '))}.${fontCss?' Open fonts are included below; others need their own licence and @font-face.':' Load them with @font-face or a font service.'} -->\n<style>\n${fontCss||''}\nbody{margin:0}\n.fit{width:min(100%,${width}px);aspect-ratio:${width}/${height};overflow:hidden}\n.design{position:relative;width:${width}px;height:${height}px;overflow:hidden;transform-origin:0 0}\n.design>.bg{position:absolute;inset:0}\n.design>*:not(.bg){position:absolute;box-sizing:border-box}\n${css.join('\n')}\n</style>\n</head>\n<body>\n<div class="fit"><div class="design">\n  <svg class="bg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${bg}</svg>\n${html.join('\n')}\n</div></div>\n<script>\n// Shrinks the design to fit narrow screens; it never grows past its own size.\nconst fit=()=>{const box=document.querySelector('.fit');document.querySelector('.design').style.transform='scale('+Math.min(1,box.clientWidth/${width})+')';};addEventListener('resize',fit);fit();\n</script>\n</body>\n</html>\n`;}

// ---------- One entry point ----------
const OPS={
 align:{fn:align,help:'Line up layers: edge left|center|right|top|middle|bottom, relativeTo selection|page.',args:{ids:'layer ids',edge:'left|center|right|top|middle|bottom',relativeTo:'selection|page'}},
 distribute:{fn:distribute,help:'Space layers evenly along axis horizontal|vertical, or with a fixed gap.',args:{ids:'2+ layer ids',axis:'horizontal|vertical',gap:'optional px'}},
 group:{fn:group,help:'Group layers so they move, align and copy as one.',args:{ids:'2+ ids',name:'optional'}},
 ungroup:{fn:ungroup,help:'Split a group back into separate layers.',args:{ids:'any id in the group'}},
 order:{fn:order,help:'Move layers to front, back, one step forward or one step backward.',args:{ids:'ids',to:'front|back|forward|backward'}},
 flip:{fn:flip,help:'Mirror layers horizontally or vertically.',args:{ids:'ids',axis:'horizontal|vertical'}},
 move:{fn:move,help:'Move layers by dx, dy pixels.',args:{ids:'ids',dx:'px',dy:'px'}},
 set:{fn:setProps,help:'Change any layer properties (see editing_options for the list). null removes one.',args:{ids:'ids',props:'object'}},
 delete:{fn:remove,help:'Delete layers (whole groups when one member is named).',args:{ids:'ids'}},
 copy:{fn:copy,help:'Copy layers; returns a clipboard to paste later, also into another poster.',args:{ids:'ids'}},
 paste:{fn:paste,help:'Paste a clipboard from copy, offset by dx, dy or placed at x, y.',args:{clipboard:'from copy',dx:'px',dy:'px',x:'optional',y:'optional'}},
 duplicate:{fn:duplicate,help:'Duplicate layers next to themselves.',args:{ids:'ids'}},
 copyStyle:{fn:copyStyle,help:'Copy the look of one layer (font, colours, effects, photo adjustments). Returns a style.',args:{id:'layer id'}},
 pasteStyle:{fn:pasteStyle,help:'Give layers a style from copyStyle.',args:{style:'from copyStyle',ids:'ids'}},
 styleText:{fn:styleRange,help:'Style part of a text: letters start..end get weight, italic, color, underline or strike.',args:{id:'text id',start:'index',end:'index',style:'{weight,italic,color,underline,strike}'}},
 setText:{fn:setText,help:'Replace the words of a text layer.',args:{id:'id',text:'string'}},
 crop:{fn:crop,help:'Crop a picture inside its box: zoom 1-8 and focusX/focusY 0-1 for which part shows.',args:{id:'image id',zoom:'1-8',focusX:'0-1',focusY:'0-1'}},
 frame:{fn:frame,help:'Put a picture in a frame shape, or "none".',args:{id:'image id',frame:'circle|arch|rounded|hexagon|star|heart|...'}},
 adjust:{fn:adjust,help:'Photo adjustments and looks.',args:{ids:'image ids',filters:'{brightness,contrast,saturation,warmth,hue,blur,sharpen,vignette,grayscale,sepia}',preset:'look name or none'}},
 grid:{fn:grid,help:'Add a grid of empty photo frames.',args:{cols:'n',rows:'n',gap:'px',x:'',y:'',w:'',h:'',frame:'shape',radius:''}},
 fillFrame:{fn:fillFrame,help:'Drop a picture into a photo frame slot.',args:{slot:'frame layer id',src:'data URL of the picture'}},
 addPage:{fn:addPage,help:'Add a page after the current one (copy:true duplicates it).',args:{after:'optional index',copy:'boolean'}},
 deletePage:{fn:deletePage,help:'Delete a page.',args:{index:'page index'}},
 goToPage:{fn:(s,{index})=>goPage(s,index),help:'Make a page the current one.',args:{index:'page index'}},
 movePage:{fn:movePage,help:'Reorder pages.',args:{from:'index',to:'index'}},
 renamePage:{fn:renamePage,help:'Rename a page.',args:{index:'index',name:'string'}},
 animate:{fn:animate,help:'Animate layers when the poster plays or exports to MP4/GIF.',args:{ids:'ids',type:'fade|rise|drop|pop|slide-left|slide-right|zoom|spin|typewriter|none',delay:'s',duration:'s',stagger:'s between layers'}},
 autoLayout:{fn:autoLayout,help:'Make a shape a frame that stacks its children in a row or column with gap and padding, growing to fit.',args:{frame:'shape id',children:'ids in order',direction:'row|column',gap:'px',padding:'px',align:'start|center|end'}},
 makeComponent:{fn:makeComponent,help:'Turn layers into a reusable component; returns its id.',args:{ids:'ids',name:'string'}},
 insertComponent:{fn:insertComponent,help:'Place a copy of a component.',args:{component:'component id',x:'px',y:'px'}},
 syncComponent:{fn:syncComponent,help:'Change one copy, update every copy: pushes this copy\'s look and words to all copies.',args:{id:'any layer of the edited copy'}},
 detachComponent:{fn:detachComponent,help:'Unlink layers from their component.',args:{ids:'ids'}},
 penPath:{fn:pathFromPoints,help:'Draw a vector path from points (with optional c1/c2 curve handles).',args:{points:'[{x,y,c1?,c2?}]',closed:'boolean',color:'#hex',stroke:'#hex',strokeWidth:'px',smooth:'boolean'}},
 combine:{fn:combine,help:'Combine shapes: union, subtract (first minus the rest), intersect or exclude.',args:{ids:'2+ shape ids',mode:'union|subtract|intersect|exclude'}},
 applyTexts:{fn:applyTexts,help:'Replace many texts at once (used by translate).',args:{texts:'[{id,text}]'}},
 addGuide:{fn:(s,{axis,at})=>{if(!['x','y'].includes(axis)||!Number.isFinite(at))fail('A guide needs axis x or y and a position.');s.guides=[...(s.guides||[]),{axis,at:round(at)}];},help:'Add a ruler guide that layers snap to.',args:{axis:'x|y',at:'px'}},
 clearGuides:{fn:s=>{delete s.guides;},help:'Remove all guides.',args:{}}
};
function apply(state,op){if(!op||!OPS[op.op])fail('Unknown edit "'+(op&&op.op)+'". Use one of: '+Object.keys(OPS).join(', ')+'.');const s=clone(state);const result=OPS[op.op].fn(s,op);relayout(s);if(C.validate)C.validate(s);return {state:s,result};}
function applyAll(state,ops){let s=state;const results=[];for(const op of ops){const r=apply(s,op);s=r.state;results.push(r.result===undefined?null:r.result);}return {state:s,results};}
const api={OPS,apply,applyAll,bounds,unionBounds,expandGroups,snap,resized,FORMATS,animatedState,animationLength,allPages,pageState,pages,textEntries,bulkFields,bulk,parseCsv,toHtml,newId,shapePolygons,flattenPath,relayout};
root.StudioOps=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
