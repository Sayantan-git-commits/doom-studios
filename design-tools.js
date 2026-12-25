(function(root){'use strict';
const modes=['legacy','solid','linear','radial','mesh','grid','dots','stripes','glow','transparent'];
function background(b,esc){
 if(!b.mode||b.mode==='legacy')return null;
 if(b.mode==='transparent')return '';
 if(b.mode==='solid')return `<rect width="1200" height="1200" fill="${esc(b.color)}"/>`;
 const stops=`<stop stop-color="${esc(b.color)}"/><stop offset=".5" stop-color="${esc(b.accent)}"/><stop offset="1" stop-color="${esc(b.ribbon)}"/>`;
 if(b.mode==='radial')return `<defs><radialGradient id="designSurface" cx="35%" cy="35%" r="85%">${stops}</radialGradient></defs><rect width="1200" height="1200" fill="url(#designSurface)"/>`;
 if(b.mode==='linear')return `<defs><linearGradient id="designSurface" x2="1" y2="1" gradientTransform="rotate(${b.angle||0} .5 .5)">${stops}</linearGradient></defs><rect width="1200" height="1200" fill="url(#designSurface)"/>`;
 if(b.mode==='mesh'){
  const blur=Math.max(25,Math.min(120,b.gloss||60));
  return `<defs><filter id="designSurfaceBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${blur}"/></filter><radialGradient id="meshGrad1" cx="30%" cy="25%" r="60%"><stop stop-color="${esc(b.ribbon)}"/><stop offset="1" stop-color="${esc(b.ribbon)}" stop-opacity="0"/></radialGradient><radialGradient id="meshGrad2" cx="75%" cy="70%" r="55%"><stop stop-color="${esc(b.accent)}"/><stop offset="1" stop-color="${esc(b.accent)}" stop-opacity="0"/></radialGradient><radialGradient id="meshGrad3" cx="70%" cy="20%" r="45%"><stop stop-color="${esc(b.color)}"/><stop offset="1" stop-color="${esc(b.color)}" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="1200" fill="${esc(b.color)}"/><g filter="url(#designSurfaceBlur)"><circle cx="360" cy="300" r="420" fill="url(#meshGrad1)" opacity="0.88"/><circle cx="900" cy="850" r="480" fill="url(#meshGrad2)" opacity="0.88"/><circle cx="850" cy="250" r="380" fill="url(#meshGrad3)" opacity="0.75"/></g>`;
 }
 if(b.mode==='grid'){
  const step=Math.max(20,Math.min(160,b.width||60));
  const strokeW=Math.max(1,Math.min(4,(b.curve||20)/20));
  return `<defs><pattern id="designSurfaceGrid" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${esc(b.ribbon)}" stroke-width="${strokeW}" opacity="0.45"/><circle cx="0" cy="0" r="${strokeW*1.5}" fill="${esc(b.accent)}" opacity="0.65"/></pattern></defs><rect width="1200" height="1200" fill="${esc(b.color)}"/><rect width="1200" height="1200" fill="url(#designSurfaceGrid)"/>`;
 }
 if(b.mode==='dots'){
  const step=Math.max(16,Math.min(100,b.width||40));
  const dotR=Math.max(1.5,Math.min(12,(b.curve||20)/8));
  return `<defs><pattern id="designSurfaceDots" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><circle cx="${step/2}" cy="${step/2}" r="${dotR}" fill="${esc(b.ribbon)}" opacity="0.55"/><circle cx="0" cy="0" r="${Math.max(1,dotR*0.6)}" fill="${esc(b.accent)}" opacity="0.4"/></pattern></defs><rect width="1200" height="1200" fill="${esc(b.color)}"/><rect width="1200" height="1200" fill="url(#designSurfaceDots)"/>`;
 }
 if(b.mode==='stripes'){
  const width=Math.max(10,Math.min(120,b.width||40));
  return `<defs><pattern id="designSurfaceStripes" width="${width*2}" height="${width*2}" patternUnits="userSpaceOnUse" patternTransform="rotate(${b.angle||45})"><rect width="${width}" height="${width*2}" fill="${esc(b.color)}"/><rect x="${width}" width="${width}" height="${width*2}" fill="${esc(b.ribbon)}"/></pattern></defs><rect width="1200" height="1200" fill="url(#designSurfaceStripes)"/>`;
 }
 if(b.mode==='glow'){
  return `<defs><radialGradient id="designSurfaceGlow" cx="50%" cy="35%" r="75%"><stop offset="0%" stop-color="${esc(b.ribbon)}" stop-opacity="0.5"/><stop offset="55%" stop-color="${esc(b.accent)}" stop-opacity="0.18"/><stop offset="100%" stop-color="${esc(b.color)}" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="1200" fill="${esc(b.color)}"/><rect width="1200" height="1200" fill="url(#designSurfaceGlow)"/>`;
 }
 return null;
}
function mount(api){
 const {core:C,getState,commit,select,selectedLayer,notify}=api,$=id=>document.getElementById(id);
 const panel=$('designTools');if(!panel)return;
 const button=(label,fn,parent=panel)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{try{fn();}catch(e){notify(e.message);}};parent.append(b);return b;};
 const label=(name,input,parent=panel)=>{const l=document.createElement('label');l.className='select-label';l.textContent=name;l.append(input);parent.append(l);};
 const mode=document.createElement('select');mode.id='surfaceMode';for(const [v,n] of [
  ['legacy','Ribbons'],
  ['solid','Solid color'],
  ['linear','Linear gradient'],
  ['radial','Radial gradient'],
  ['mesh','Soft color glow'],
  ['grid','Grid paper'],
  ['dots','Dots'],
  ['stripes','Diagonal stripes'],
  ['glow','Spotlight glow'],
  ['transparent','Transparent']
 ]){const o=document.createElement('option');o.value=v;o.textContent=n;mode.append(o);}label('Surface',mode);
 mode.onchange=()=>commit(()=>{
  getState().background.mode=mode.value;
  if(typeof root.updateSurfaceOptionsUI==='function')root.updateSurfaceOptionsUI();
 });
 const presets=document.createElement('div');presets.className='design-actions';panel.append(presets);
 for(const [name,color] of [['White','#ffffff'],['Black','#000000']])button(name,()=>commit(()=>{Object.assign(getState().background,{mode:'solid',color,visible:false});}),presets);
 const catalog=root.StudioCatalog||(typeof require==='function'?require('./styles-catalog.js'):null);
 const shapes=root.StudioShapes||(typeof require==='function'?require('./shapes.js'):null);
 const ribbonStyles=catalog?.ribbonStyles||['folded','swallowtail','wave','capsule','corner','tape','outline','double-fold','pennant','chevron-band','slanted','scroll','arched','notched'];
 const shapeStyles=['circle','ring','arc','blob','dots','grid','sparkle','leaf','confetti','wave-line','sunburst'];
 const entries=[...ribbonStyles.map(s=>['ribbon',s]),...shapeStyles.map(s=>['shape',s])];

 function getPreviewSvg(type,style,color='#315af5'){
  if(type==='ribbon'&&catalog?.decoration)return `<svg viewBox="-12 -12 264 105" aria-hidden="true">${catalog.decoration({type:'ribbon',style,w:240,h:70,color,text:'',shadow:false,fold:20})}</svg>`;
  if(type==='shape'&&shapes?.draw)return `<svg viewBox="-5 -5 110 110" aria-hidden="true">${shapes.draw({shape:style,w:100,h:100,color})}</svg>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="8" fill="${color}" opacity="0.35"/></svg>`;
 }

 const decorPanel=$('decorTools')||panel;let decorStyle='ribbon:wave';
 function insert(t,back=false){const s=getState();if(s.layers.length>=C.layerLimit)throw Error('This project has reached its '+C.layerLimit+'-layer limit.');commit(()=>{if(back){let i=0;while(i<s.layers.length&&(s.layers[i].role==='background'||s.layers[i].role==='background-decoration'))i++;s.layers.splice(i,0,t);}else s.layers.push(t);});select(t.id);}

 function insertBgObject(type,style){
  insert(C.layer(type,{name:'Background '+style,role:'background-decoration',shape:type==='shape'?style:undefined,style:type==='ribbon'?style:undefined,x:100,y:150,w:type==='ribbon'?1000:380,h:type==='ribbon'?180:380,color:getState().background.ribbon,text:'',size:36,textColor:'#ffffff',points:16,fold:30,curve:15,shadow:false}),true);
 }

 const gallerySection=document.createElement('div');gallerySection.className='movable-gallery-wrap';
 const tabsRow=document.createElement('div');tabsRow.className='movable-filter-tabs';
 const filterBtns=[['all','All'],['ribbon','Ribbons'],['shape','Shapes']];
 let activeFilter='all';

 const galleryGrid=document.createElement('div');galleryGrid.className='movable-style-gallery';galleryGrid.id='movableObjectGallery';
 const cardMap=new Map();

 function renderGalleryCards(){
  galleryGrid.replaceChildren();
  cardMap.clear();
  const color=getState().background?.ribbon||'#315af5';
  for(const [type,s] of entries){
   if(activeFilter!=='all'&&type!==activeFilter)continue;
   const val=type+':'+s;
   const card=document.createElement('button');
   card.type='button';
   card.className='style-card'+(decorStyle===val?' selected':'');
   card.title=s.replaceAll('-',' ')+' ('+type+')';
   card.innerHTML=getPreviewSvg(type,s,color)+'<span>'+s.replaceAll('-',' ')+'</span>';
   card.onclick=()=>{
    decorStyle=val;
    updateSelection();
    insertBgObject(type,s);
   };
   galleryGrid.append(card);
   cardMap.set(val,card);
  }
 }

 for(const [filterKey,labelText] of filterBtns){
  const tabBtn=document.createElement('button');
  tabBtn.type='button';
  tabBtn.className='movable-filter-tab'+(filterKey===activeFilter?' active':'');
  tabBtn.textContent=labelText;
  tabBtn.onclick=()=>{
   activeFilter=filterKey;
   for(const b of tabsRow.children)b.classList?.toggle('active',b===tabBtn);
   renderGalleryCards();
  };
  tabsRow.append(tabBtn);
 }
 gallerySection.append(tabsRow,galleryGrid);
 decorPanel.append(gallerySection);

 function updateSelection(){
  for(const [val,card] of cardMap.entries()){
   card.classList?.toggle('selected',decorStyle===val);
  }
 }

 const decorActions=document.createElement('div');decorActions.className='design-actions';decorPanel.append(decorActions);
 button('Lock all',()=>commit(()=>getState().layers.filter(t=>t.role==='background-decoration').forEach(t=>t.locked=true)),decorActions);
 button('Unlock all',()=>commit(()=>getState().layers.filter(t=>t.role==='background-decoration').forEach(t=>t.locked=false)),decorActions);
 button('Send behind',()=>{const t=selectedLayer();if(!t)throw Error('Select something on the canvas first.');if(t.locked)throw Error('Unlock it first.');commit(()=>{const s=getState();s.layers=s.layers.filter(x=>x!==t);t.role='background-decoration';const index=s.layers.findIndex(x=>x.role!=='background');s.layers.splice(index<0?s.layers.length:index,0,t);});},decorActions);
 button('Bring in front',()=>{const t=selectedLayer();if(!t)throw Error('Select something on the canvas first.');if(t.locked)throw Error('Unlock it first.');if(t.role==='background')throw Error('The base background stays behind your artwork.');commit(()=>{const s=getState();s.layers=s.layers.filter(x=>x!==t);if(t.role==='background-decoration')delete t.role;s.layers.push(t);});},decorActions);
 const grid=document.createElement('input');grid.type='checkbox';grid.checked=true;grid.id='workspaceDots';{const line=document.createElement('label');line.className='toggle-line';line.append(grid,document.createTextNode(' Dots'));line.title='Show dots around the canvas';($('viewOptions')||panel).append(line);}grid.onchange=()=>{$('canvasViewport').style.backgroundImage=grid.checked?'':'none';};
 const search=$('elementSearch');if(search)search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const id of ['text3dGallery','ribbonGallery','stickerGallery','shapeGallery'])if($(id))for(const b of $(id).children)b.hidden=!(b.textContent||'').toLowerCase().includes(q);};
 const saved=$('savedComponents');
 function renderSaved(){saved.replaceChildren();const items=getState().components||[];items.forEach((t,i)=>{const row=document.createElement('div');row.className='design-actions';saved.append(row);button('Add '+t.name,()=>insert(C.layer(t.type,{...JSON.parse(JSON.stringify(t)),id:C.layer(t.type).id,x:100,y:100,locked:false})),row);button('Remove',()=>commit(()=>{getState().components.splice(i,1);}),row);});}
 button('Save selected layer',()=>{const t=selectedLayer();if(!t)throw Error('Select something on the canvas first.');const s=getState();if((s.components||[]).length>=30)throw Error('This project already contains 30 saved components.');commit(()=>{(s.components??=[]).push(JSON.parse(JSON.stringify(t)));});notify('Saved. Find it under Add, Saved.');},$('componentTools'));
 function sync(){
  mode.value=getState().background.mode||'legacy';
  renderSaved();
  renderGalleryCards();
  updateSelection();
  if(typeof root.updateSurfaceOptionsUI==='function')root.updateSurfaceOptionsUI();
 }
 sync();return {sync};
}
const api={modes,background,mount};root.StudioDesign=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
