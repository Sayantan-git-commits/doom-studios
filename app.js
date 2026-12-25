(()=>{'use strict';
const C=StudioCore,$=id=>document.getElementById(id),clone=x=>JSON.parse(JSON.stringify(x)),esc=C.esc||(s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])));let state=C.blank(),selected=null,past=[],future=[],zoom=0,drag=null,lastSaved=JSON.stringify(state),toastTimer,unreadableSavedProject=null,storageReadFailed=false,postLibrary=null,backgroundPicker=null,replacementTarget=null,replacementColor=null,repairPanel=null,designTools=null,liveSaveTimer=null;
function tryRestoreProject(raw){if(!raw)return null;try{const parsed=typeof raw==='string'?JSON.parse(raw):raw;if(parsed&&typeof parsed==='object'){parsed.version=1;if(!parsed.name)parsed.name='Untitled poster';if(!Array.isArray(parsed.layers))parsed.layers=[];if(!parsed.background||typeof parsed.background!=='object'){parsed.background=C.blank().background;}return C.validate(parsed);}}catch(_){}return null;}
try{const saved=localStorage.getItem('doom-studio-project');if(saved){try{state=C.validate(JSON.parse(saved));}catch(e){const repaired=tryRestoreProject(saved);if(repaired){state=repaired;}else{unreadableSavedProject=saved;}}}}catch(e){storageReadFailed=true;}const beforeTextRepair=clone(state);if(C.repairImportedText(state)){past.push(beforeTextRepair);}lastSaved=JSON.stringify(state);
function toast(s){$('toast').textContent=s;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500);}
function showCanvasBuffering(title='Processing in background…',subtitle='Analyzing layers, typography and shapes…'){
 const el=$('canvasBuffering');if(!el)return;
 const t=$('bufferingTitle'),s=$('bufferingSubtitle');
 if(t&&title)t.textContent=title;
 if(s&&subtitle)s.textContent=subtitle;
 el.classList.remove('hidden');el.classList.add('visible');
}
function hideCanvasBuffering(){
 const el=$('canvasBuffering');if(!el)return;
 el.classList.remove('visible');el.classList.add('hidden');
}
function checkpoint(){past.push(clone(state));if(past.length>50)past.shift();future=[];}
let lastSavedTime=null;
function updateSaveStatus(status,label,tooltip){
 const el=$('saveState');if(!el)return;
 el.className='save-status '+status;
 if(status==='saving'){
  el.innerHTML='<span class="save-dot"></span> Saving…';
 }else{
  el.textContent=label;
 }
 if(tooltip)el.title=tooltip;
 if(status==='failed'){el.onclick=()=>syncToCloud(true);}
 else{el.onclick=()=>openVersionHistoryDialog();}
}
function scheduleLiveSave(){
 clearTimeout(liveSaveTimer);
 liveSaveTimer=setTimeout(saveLocal,200);
}
function saveLocal(){
 if(postLibrary)postLibrary.save(state);
 try{
  localStorage.setItem('doom-studio-project',JSON.stringify(state));
  unreadableSavedProject=null;
  storageReadFailed=false;
  if(!currentUser||!authToken){
   updateSaveStatus('offline','Saved on this computer','Saved locally. Sign in to sync with database.');
  }
 }catch(e){
  if(postLibrary){
   updateSaveStatus('saved','✓ Saved in Browser (IndexedDB)','All layers and assets preserved in browser database.');
  }else{
   updateSaveStatus('failed','Local storage full','Use Save project to export backup.');
  }
 }
 if(typeof syncToCloud==='function')syncToCloud();
}
function flushSaveSync(){
 try{if(state)localStorage.setItem('doom-studio-project',JSON.stringify(state));}catch(_){}
 if(postLibrary&&state){try{postLibrary.save(state,true);}catch(_){}}
}
if(typeof window!=='undefined'){
 window.addEventListener?.('beforeunload',flushSaveSync);
 window.addEventListener?.('pagehide',flushSaveSync);
}
function commit(fn){cancelBackgroundPicker();checkpoint();fn();saveLocal();render();}
function selectedLayer(){return state.layers.find(t=>t.id===selected);}
function renderCanvas(){renderCanvasBase();window.StudioEditorHooks?.afterCanvas?.();}
function renderCanvasBase(){ const size=C.canvasSize(state);$('canvasMount').style.aspectRatio=size.width+'/'+size.height;$('canvasDimensions').textContent=size.width+' × '+size.height+' px';for(const option of $('exportScale').options||[])option.textContent=(size.width*Number(option.value))+' × '+(size.height*Number(option.value))+' · '+({'1':'Standard','2':'High resolution','3':'Print'}[option.value]||'');applyZoom(); $('canvasMount').innerHTML=C.svg(state,selected);$('undo').disabled=!past.length;$('redo').disabled=!future.length;$('layerCount').textContent=state.layers.length; window.StudioSolid?.sync();window.StudioAtmosphere?.sync(); }
function render(){renderCanvas();renderLayers();renderInspector();syncBackground();$('documentName').value=state.name;}
function select(id){replacementTarget=null;cancelBackgroundPicker();selected=id;renderCanvas();renderLayers();renderInspector();}
function updateSurfaceOptionsUI(){
  const b=state.background;
  const mode=b.mode||'legacy';
  const bgLabel=$('bgColorLabel');
  const ribbonLabel=$('ribbonColorLabel');
  const accentLabel=$('accentColorLabel');
  const bgTitle=$('bgColorTitle');
  const ribbonTitle=$('ribbonColorTitle');
  const accentTitle=$('accentColorTitle');
  const ribbonSection=$('ribbonOptionsSection');
  const surfaceContainer=$('surfaceOptionsContainer');

  if(!bgLabel||!ribbonSection||!surfaceContainer)return;

  bgLabel.style.display='';
  ribbonLabel.style.display='';
  accentLabel.style.display='';
  ribbonSection.style.display='none';
  surfaceContainer.replaceChildren();

  const createSlider=(key,label,min,max,unit='',formatFn=null,defVal=50)=>{
    if(b[key]==null)b[key]=defVal;
    const div=document.createElement('div');
    div.className='control';
    const val=b[key];
    const displayVal=formatFn?formatFn(val):val+unit;
    div.innerHTML=`<label for="surf-${key}">${label} <output id="out-surf-${key}">${displayVal}</output></label><input type="range" id="surf-${key}" min="${min}" max="${max}" value="${val}">`;
    surfaceContainer.append(div);
    let started=false;
    const input=div.querySelector('input');
    input.oninput=()=>{
      if(!started){checkpoint();started=true;}
      b[key]=+input.value;
      div.querySelector('output').textContent=formatFn?formatFn(b[key]):b[key]+unit;
      renderCanvas();
      scheduleLiveSave();
    };
    input.onchange=()=>{started=false;saveLocal();};
  };

  if(mode==='legacy'){
    if(bgTitle)bgTitle.textContent='Canvas';
    if(ribbonTitle)ribbonTitle.textContent='Ribbon';
    if(accentTitle)accentTitle.textContent='Accent';
    ribbonSection.style.display='';
  }else if(mode==='solid'){
    if(bgTitle)bgTitle.textContent='Color';
    ribbonLabel.style.display='none';
    accentLabel.style.display='none';
    const hint=document.createElement('div');
    hint.className='surface-options-block';
    hint.innerHTML='<span class="surface-hint">Quick colors</span>';
    const swatches=[
      ['#000000','OLED Black'],
      ['#0a0f1d','Midnight'],
      ['#1e293b','Slate'],
      ['#ffffff','Pure White'],
      ['#fbfbf7','Warm Cream'],
      ['#0284c7','Sky Blue'],
      ['#ff6b00','Vibrant Orange'],
      ['#10b981','Emerald']
    ];
    const row=document.createElement('div');
    row.className='presets';
    for(const[col,title]of swatches){
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='swatch';
      btn.style.backgroundColor=col;
      btn.title=title;
      btn.onclick=()=>{
        checkpoint();
        state.background.color=col;
        $('bgColor').value=col;
        renderCanvas();
        scheduleLiveSave();
        saveLocal();
      };
      row.append(btn);
    }
    hint.append(row);
    surfaceContainer.append(hint);
  }else if(mode==='linear'){
    if(bgTitle)bgTitle.textContent='Start Color';
    if(ribbonTitle)ribbonTitle.textContent='Mid Accent';
    if(accentTitle)accentTitle.textContent='End Color';
    createSlider('angle','Gradient Angle',-180,180,'°',null,45);
    const anglesDiv=document.createElement('div');
    anglesDiv.className='surface-options-block';
    anglesDiv.innerHTML='<span class="surface-hint">Quick directions:</span>';
    const anglesRow=document.createElement('div');
    anglesRow.className='design-actions';
    for(const[ang,lbl]of[[90,'90° ↕'],[0,'0° ↔'],[45,'45° ↗'],[-45,'-45° ↘'],[135,'135° ↖'],[180,'180°']]){
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent=lbl;
      btn.onclick=()=>{
        checkpoint();
        b.angle=ang;
        const slider=$('surf-angle');
        if(slider){slider.value=ang;$('out-surf-angle').textContent=ang+'°';}
        renderCanvas();
        scheduleLiveSave();
        saveLocal();
      };
      anglesRow.append(btn);
    }
    anglesDiv.append(anglesRow);
    surfaceContainer.append(anglesDiv);
  }else if(mode==='radial'){
    if(bgTitle)bgTitle.textContent='Center Core';
    if(ribbonTitle)ribbonTitle.textContent='Outer Halo';
    if(accentTitle)accentTitle.textContent='Edge Accent';
    createSlider('curve','Glow Radius',15,100,'%',null,50);
  }else if(mode==='mesh'){
    if(bgTitle)bgTitle.textContent='Base Surface';
    if(ribbonTitle)ribbonTitle.textContent='Aurora Spot 1';
    if(accentTitle)accentTitle.textContent='Aurora Spot 2';
    createSlider('gloss','Glow Softness',20,100,'%',null,80);
    createSlider('curve','Spot Reach',20,100,'%',null,60);
  }else if(mode==='grid'){
    if(bgTitle)bgTitle.textContent='Background';
    if(ribbonTitle)ribbonTitle.textContent='Grid Lines';
    if(accentTitle)accentTitle.textContent='Cross Dots';
    createSlider('width','Grid Spacing',20,200,'px',null,60);
    createSlider('curve','Line Thickness',5,50,'px',v=>(v/20).toFixed(1)+'px',30);
  }else if(mode==='dots'){
    if(bgTitle)bgTitle.textContent='Background';
    if(ribbonTitle)ribbonTitle.textContent='Dot Color';
    if(accentTitle)accentTitle.textContent='Accent Dots';
    createSlider('width','Dot Spacing',15,120,'px',null,40);
    createSlider('curve','Dot Radius',5,50,'px',v=>(v/10).toFixed(1)+'px',25);
  }else if(mode==='stripes'){
    if(bgTitle)bgTitle.textContent='Stripe 1';
    if(ribbonTitle)ribbonTitle.textContent='Stripe 2';
    accentLabel.style.display='none';
    createSlider('width','Stripe Width',10,150,'px',null,40);
    createSlider('angle','Stripe Angle',-180,180,'°',null,45);
  }else if(mode==='glow'){
    if(bgTitle)bgTitle.textContent='OLED Base';
    if(ribbonTitle)ribbonTitle.textContent='Ambient Glow';
    if(accentTitle)accentTitle.textContent='Center Light';
    createSlider('curve','Glow Spread',20,100,'%',null,70);
    createSlider('gloss','Core Brightness',10,100,'%',null,60);
  }else if(mode==='transparent'){
    bgLabel.style.display='none';
    ribbonLabel.style.display='none';
    accentLabel.style.display='none';
    const note=document.createElement('p');
    note.className='hint';
    note.style.margin='14px 0';
    note.textContent='Transparent canvas surface. Ideal for transparent PNG exports or overlay stickers.';
    surfaceContainer.append(note);
  }
}
if(typeof window!=='undefined')window.updateSurfaceOptionsUI=updateSurfaceOptionsUI;
function syncBackground(){designTools?.sync();const b=state.background;$('bgColor').value=b.color;$('ribbonColor').value=b.ribbon;$('accentColor').value=b.accent;if($('bgShadowColor'))$('bgShadowColor').value=b.shadowColor||'#142845';$('seed').value=b.seed;$('showBackgroundRibbons').checked=b.visible!==false;$('backgroundStyle').value=b.style||'flow';for(const key of ['width','curve','count','angle','gloss']){const el=$('bg-'+key);if(el){el.value=b[key];$('out-'+key).textContent=b[key]+(key==='angle'?'°':'');}}updateSurfaceOptionsUI();}
for(const[key,label,min,max]of[['width','Ribbon width',20,250],['curve','Curve intensity',0,100],['count','Ribbon count',0,6],['angle','Direction',-180,180],['gloss','Highlight strength',0,100]]){const div=document.createElement('div');div.className='control';div.innerHTML=`<label for="bg-${key}">${label}<output id="out-${key}"></output></label><input type="range" id="bg-${key}" min="${min}" max="${max}">`;$('backgroundControls').append(div);let started=false;const input=div.querySelector('input');input.oninput=()=>{if(input.disabled)return;if(!started){checkpoint();started=true;}state.background[key]=+input.value;renderCanvas();syncBackground();scheduleLiveSave();};input.onchange=()=>{started=false;saveLocal();};}
for(const[id,key]of[['bgColor','color'],['ribbonColor','ribbon'],['accentColor','accent'],['bgShadowColor','shadowColor']]){let started=false;if($(id)){$(id).oninput=e=>{if(!started){checkpoint();started=true;}state.background[key]=e.target.value;renderCanvas();scheduleLiveSave();};$(id).onchange=()=>{started=false;saveLocal();};}}
document.querySelectorAll('[data-palette]').forEach(b=>b.onclick=()=>commit(()=>{const p=C.palettes[b.dataset.palette];Object.assign(state.background,{color:p[0],ribbon:p[1],accent:p[2]});}));
$('newBackground').onclick=()=>{commit(()=>{let seed;do{seed=C.newSeed();}while(seed===state.background.seed);state.background.seed=seed;});toast('Fresh ribbon arrangement created.');};
$('applySeed').onclick=()=>{const v=Number($('seed').value);if(!Number.isInteger(v)||v<0||v>4294967295)return toast('Enter a seed between 0 and 4294967295.');commit(()=>state.background.seed=v);};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute?.('aria-pressed',String(x===b));});for(const tab of ['templates','elements','charts','brand','import','background','layers'])$(tab+'Panel')?.classList.toggle('hidden',b.dataset.tab!==tab);});
if($('showTheArtBanner'))$('showTheArtBanner').onclick=()=>{const b=$('showTheArtBanner');b.classList.remove('writing-active');void b.offsetWidth;b.classList.add('writing-active');};
function renderLayers(){const list=$('layerList');list.replaceChildren();if($('layersEmpty'))$('layersEmpty').hidden=state.layers.length>0;[...state.layers].reverse().forEach(t=>{const row=document.createElement('div');row.className='layer-line'+(selected===t.id?' selected':'')+(t.visible===false?' is-hidden':'');row.onclick=()=>select(t.id);const b=document.createElement('button');b.type='button';b.className='layer-row';const icon=document.createElement('span');icon.className='layer-icon';icon.textContent={text:'T',ribbon:'〰',sticker:'✹',image:'▧',shape:'◇'}[t.type];const name=document.createElement('span');name.className='layer-name';name.textContent=t.name||t.text?.split('\n')[0]||t.type;b.append(icon,name);row.append(b);for(const[label,path,on,flip]of[[t.visible===false?'Show':'Hide',t.visible===false?LAYER_ICONS.hidden:LAYER_ICONS.shown,t.visible===false,()=>t.visible=t.visible===false],[t.locked?'Unlock':'Lock',t.locked?LAYER_ICONS.locked:LAYER_ICONS.open,!!t.locked,()=>t.locked=!t.locked]]){const x=document.createElement('button');x.type='button';x.className='layer-toggle'+(on?' on':'');x.title=label;x.setAttribute?.('aria-label',label+' '+(t.name||t.type));x.innerHTML=lineIcon(path);x.onclick=e=>{e?.stopPropagation?.();commit(flip);};row.append(x);}list.append(row);});}
function studioApiUrl(path){const base=(typeof window!=='undefined'&&window.location&&window.location.protocol.startsWith('http')?window.location.origin:'http://127.0.0.1:8770')+'/api';return base+path;}
async function analysisApiUrl(){
 for(const base of [studioApiUrl(''),'http://127.0.0.1:8769/api']){
  try{const response=await fetch(base+'/health',{cache:'no-store',signal:AbortSignal.timeout(2000)});
   if(response.ok){
    const data=await response.json();
    if(data.features?.includes('clean-analysis-v2'))return base+'/analyze';
   }
  }catch{}
 }
 return studioApiUrl('/analyze');
}
async function removeImageBackground(layer,button){if(!layer||layer.type!=='image')return;button.disabled=true;const original=button.textContent;button.textContent='Connecting to rembg...';showCanvasBuffering('Removing background…','Isolating subject with neural cutout model…');try{const health=await fetch(studioApiUrl('/health'),{cache:'no-store'});if(!health.ok)throw Error('Start the local rembg service with start-studio.ps1.');const readiness=await health.json();button.textContent=readiness.ready?'Removing background...':'Loading U2-Net model (first use)...';const source=await loadImage(layer.src);const canvas=document.createElement('canvas');canvas.width=source.naturalWidth;canvas.height=source.naturalHeight;canvas.getContext('2d').drawImage(source,0,0);const input=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not read this image')),'image/png'));const response=await fetch(studioApiUrl('/remove'),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:input});if(!response.ok){let reason='rembg request failed ('+response.status+')';try{reason=(await response.json()).error||reason;}catch{}throw Error(reason);}const blob=await response.blob();if(!blob.type.includes('image/png'))throw Error('rembg returned an invalid image.');const src=await readData(blob);commit(()=>{const current=state.layers.find(x=>x.id===layer.id);if(current){current.src=src;current.name=(current.name||'Image').replace(/\.[^.]+$/,'')+' - no background';}});toast('Background removed with rembg. Undo restores the original image.');}catch(e){const detail=e&&e.message?String(e.message):String(e);toast('Background removal failed: '+detail.slice(0,180));console.error('rembg failed:',e);}finally{hideCanvasBuffering();button.disabled=false;button.textContent=original;}}
async function rasterCanvas(project){
 const picture=C.svg(project),image=await(window.StudioFonts?window.StudioFonts.image(picture):loadImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(picture)));
 const canvas=document.createElement('canvas');const size=C.canvasSize(project);canvas.width=size.width;canvas.height=size.height;
 const context=canvas.getContext('2d',{willReadFrequently:true});
 context.drawImage(image,0,0,canvas.width,canvas.height);return context;
}
async function sampleLayerBackground(t){
 const snapshot=clone(state),index=snapshot.layers.findIndex(l=>l.id===t.id);
 if(index<0)throw Error('This component is no longer on the canvas.');
 // Sample the visible backdrop below the component, never its own text/image.
 snapshot.layers=snapshot.layers.slice(0,index);
 const context=await rasterCanvas(snapshot);
 return C.sampleSurroundings(context.getImageData(0,0,context.canvas.width,context.canvas.height).data,context.canvas.width,context.canvas.height,t);
}
function cancelBackgroundPicker(){backgroundPicker=null;$('canvasMount').style.cursor='';}
function normalizeColor(v){
 if(!v||typeof v!=='string')return null;
 v=v.trim().toLowerCase();
 const names={red:'#dc2626',crimson:'#dc2626',blue:'#2563eb',green:'#16a34a',white:'#ffffff',black:'#000000',yellow:'#ca8a04',purple:'#9333ea',orange:'#ea580c',pink:'#db2777',gray:'#4b5563',grey:'#4b5563',cream:'#fbfbf7'};
 if(names[v])return names[v];
 if(v.startsWith('#'))v=v.slice(1);
 if(v.length===3&&/^[a-f0-9]{3}$/.test(v))return '#'+v[0]+v[0]+v[1]+v[1]+v[2]+v[2];
 if(v.length===6&&/^[a-f0-9]{6}$/.test(v))return '#'+v;
 return null;
}
function applyComponentBackground(t,color){
 const norm=normalizeColor(color);
 t.backgroundColor=norm||state.background?.color||'#ffffff';
 t.backgroundEnabled=true;
 t.backgroundPadding??=4;
 if(t.type==='text')delete t.previewSrc;
}
async function startBackgroundPicker(t){
 cancelBackgroundPicker();const token={id:t.id,ready:false};backgroundPicker=token;
 try{const context=await rasterCanvas(clone(state));
  if(backgroundPicker!==token)return;token.context=context;token.ready=true;
  $('canvasMount').style.cursor='crosshair';toast('Click the surrounding color on the canvas. Escape cancels.');
 }catch(error){if(backgroundPicker===token)cancelBackgroundPicker();toast('Could not sample the canvas: '+error.message);}
}
function renderBackgroundControls(t,container){
 const section=document.createElement('div');section.className='component-background-controls';
 const modeGrid=document.createElement('div');modeGrid.className='bg-mode-grid';
 const fillBtn=document.createElement('button');fillBtn.type='button';fillBtn.className='bg-mode-btn'+(t.backgroundEnabled?' active':'');
 fillBtn.textContent='Solid fill';
 fillBtn.onclick=async()=>{
  const color=t.backgroundColor||await sampleLayerBackground(t).catch(()=>null)||state.background.color||'#ffffff';
  if(!state.layers.includes(t))return;
  commit(()=>applyComponentBackground(t,color));toast('Filled with background ('+color+').');
 };
 const transBtn=document.createElement('button');transBtn.type='button';transBtn.className='bg-mode-btn'+(!t.backgroundEnabled?' trans-active':'');
 transBtn.textContent='No fill';
 transBtn.onclick=()=>{
  commit(()=>{t.backgroundEnabled=false;if(t.type==='text')delete t.previewSrc;});
  toast('Fill removed.');
 };
 const canvasBgBtn=document.createElement('button');canvasBgBtn.type='button';canvasBgBtn.className='bg-canvas-match-btn';
 canvasBgBtn.textContent='Match the canvas color';
 canvasBgBtn.onclick=()=>{
  const color=state.background.color||'#ffffff';
  commit(()=>applyComponentBackground(t,color));
  toast('Filled with canvas background ('+color+').');
 };
 modeGrid.append(fillBtn,transBtn,canvasBgBtn);section.append(modeGrid);
 const colorRow=document.createElement('div');colorRow.className='bg-color-row';
 const color=document.createElement('input');color.type='color';color.id='componentBackgroundColor';color.value=t.backgroundColor||state.background.color||'#ffffff';
 const hexInput=document.createElement('input');hexInput.type='text';hexInput.className='bg-hex-input';hexInput.value=t.backgroundColor||state.background.color||'#ffffff';hexInput.maxLength=10;
 function syncFillState(newColor){
  applyComponentBackground(t,newColor);color.value=newColor;hexInput.value=newColor;
  fillBtn.className='bg-mode-btn active';transBtn.className='bg-mode-btn';
  saveLocal();renderCanvas();
 }
 color.oninput=()=>{
  const norm=normalizeColor(color.value);if(!norm)return;
  syncFillState(norm);
 };
 color.onchange=()=>{
  const norm=normalizeColor(color.value);
  if(norm)commit(()=>applyComponentBackground(t,norm));
 };
 hexInput.oninput=()=>{
  const norm=normalizeColor(hexInput.value);
  if(norm)syncFillState(norm);
 };
 hexInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();hexInput.blur();}};
 hexInput.onchange=()=>{
  const norm=normalizeColor(hexInput.value);
  if(norm)commit(()=>applyComponentBackground(t,norm));
  else hexInput.value=t.backgroundColor||state.background.color||'#ffffff';
 };
 colorRow.append(color,hexInput);
 const colorLabel=document.createElement('label');colorLabel.textContent='Fill color';colorLabel.htmlFor=color.id;
 section.append(colorLabel,colorRow);
 const swatchRow=document.createElement('div');swatchRow.className='bg-swatch-row';
 const swatches=[
  {label:'Canvas',color:state.background.color||'#ffffff'},
  {label:'Red',color:'#dc2626'},
  {label:'Ribbon',color:state.background.ribbon||'#2455e8'},
  {label:'Accent',color:state.background.accent||'#8feec6'},
  {label:'White',color:'#ffffff'},
  {label:'Dark',color:'#111827'}
 ];
 for(const sw of swatches){
  const sb=document.createElement('button');sb.type='button';sb.className='bg-swatch-btn';sb.style.background=sw.color;sb.title=sw.label+': '+sw.color;
  sb.onclick=()=>{commit(()=>applyComponentBackground(t,sw.color));toast(sw.label+' background applied ('+sw.color+').');};
  swatchRow.append(sb);
 }
 section.append(swatchRow);
 const pad=document.createElement('input');pad.type='number';pad.min=0;pad.max=100;pad.step=1;pad.id='componentBackgroundPadding';pad.value=t.backgroundPadding??4;
 const padLabel=document.createElement('label');padLabel.textContent='Space around it';padLabel.htmlFor=pad.id;section.append(padLabel,pad);
 pad.onchange=()=>{const value=Number(pad.value);if(!Number.isFinite(value))return;commit(()=>t.backgroundPadding=Math.max(0,Math.min(100,value)));};
 const actionGrid=document.createElement('div');actionGrid.className='bg-mode-grid';
 const pick=document.createElement('button');pick.type='button';pick.textContent='Pick from canvas';pick.onclick=()=>startBackgroundPicker(t);
 const sample=document.createElement('button');sample.type='button';sample.textContent='Match what is behind';
 sample.onclick=async()=>{sample.disabled=true;try{const color=await sampleLayerBackground(t).catch(()=>null)||state.background.color||'#ffffff';if(!state.layers.includes(t))return;
  commit(()=>applyComponentBackground(t,color));toast('Surrounding color applied ('+color+').');
 }catch(error){toast(error.message);}finally{sample.disabled=false;}};
 actionGrid.append(pick,sample);section.append(actionGrid);
 container.append(section);
}
async function analysisTextFills(result){
 const fills=new Map();if(!result.components.some(p=>p.kind==='text'))return fills;
 const image=await loadImage('data:image/png;base64,'+result.background);
 const canvas=document.createElement('canvas');canvas.width=result.width;canvas.height=result.height;
 const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0,result.width,result.height);
 const pixels=context.getImageData(0,0,result.width,result.height).data;
 for(const part of result.components){if(part.kind!=='text')continue;
  let color=part.backgroundColor||null;
  if(!color)try{color=C.sampleSurroundings(pixels,result.width,result.height,part);}catch(e){}
  if(!color&&/^#[a-f0-9]{6}$/i.test(result.backgroundInfo?.color||''))color=result.backgroundInfo.color;
  if(!color){
   const cx=Math.max(0,Math.min(result.width-1,Math.round(part.x+part.w/2))),cy=Math.max(0,Math.min(result.height-1,Math.round(part.y+part.h/2)));
   for(const[px,py]of[[part.x-6,cy],[part.x+part.w+6,cy],[cx,part.y-6],[cx,part.y+part.h+6]]){
    const x=Math.round(px),y=Math.round(py);
    if(x>=0&&x<result.width&&y>=0&&y<result.height){const i=(y*result.width+x)*4;if(pixels[i+3]>=128){color='#'+[pixels[i],pixels[i+1],pixels[i+2]].map(n=>n.toString(16).padStart(2,'0')).join('');break;}}
   }
  }
  fills.set(part,color||state.background.color||'#ffffff');
 }return fills;
}
function insertLibraryLayer(layer){
 if(replacementTarget){const target=state.layers.find(t=>t.id===replacementTarget);if(!target){replacementTarget=null;return toast('Select the component again.');}
  if(target.locked)return toast('Unlock the component before replacing it.');
  commit(()=>{C.replaceFromLibrary(target,{...layer,...(replacementColor?{color:replacementColor}:{})});selected=target.id;});replacementTarget=null;toast('Component replaced. Position, size, color and rotation retained.');
 }else add(layer);
}
async function startLibraryReplacement(t){
 if(t.locked)return toast('Unlock the component before replacing it.');
 replacementColor=null;if(t.type==='image'&&window.StudioSourceStyle){try{const image=await loadImage(t.src),canvas=document.createElement('canvas');canvas.width=canvas.height=96;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,96,96);replacementColor=StudioSourceStyle.inkMask(ctx.getImageData(0,0,96,96).data,96,96).color;}catch(error){toast('Could not sample the source color. Choose a library shape and set its color.');}}
 if(!state.layers.includes(t))return;replacementTarget=t.id;document.querySelector('[data-tab="elements"]')?.click();toast('Choose a library shape, ribbon or sticker to replace '+(t.name||'this component')+'. Escape cancels.');
}
function renderRotationCircleControl(t,f){
 const card=document.createElement('div');
 card.className='rotation-dial-card';
 card.id='rotationDialCard';

 let currentMode='z',dragging=false,activePointerId=null;

 const header=document.createElement('div');
 header.className='rotation-dial-header';
 const label=document.createElement('label');
 label.textContent='';label.hidden=true;

 const modes=document.createElement('div');
 modes.className='rotation-dial-modes';

 const btnZ=document.createElement('button');
 btnZ.type='button';
 btnZ.className='rotation-dial-mode-btn active';
 btnZ.textContent='Rotate';
 btnZ.title='Rotate text along 2D direction angle';

 const btnXY=document.createElement('button');
 btnXY.type='button';
 btnXY.className='rotation-dial-mode-btn';
 btnXY.textContent='Tilt in 3D';
 btnXY.title='Tilt text towards direction in 3D';

 modes.append(btnZ,btnXY);

 const is3D=!!(t.text3d||(t.text3dStyle&&t.text3dStyle!=='none'));
 let btnDepth=null;
 if(t.type==='text'&&is3D){
  btnDepth=document.createElement('button');
  btnDepth.type='button';
  btnDepth.className='rotation-dial-mode-btn';
  btnDepth.textContent='Depth';
  btnDepth.title='Direct 3D shadow extrusion angle';
  modes.append(btnDepth);
 }
 header.append(label,modes);

 const hiddenRotX=document.createElement('input');
 hiddenRotX.type='hidden';
 hiddenRotX.id='prop-rotateX';
 hiddenRotX.value=t.rotateX??0;

 const hiddenRotY=document.createElement('input');
 hiddenRotY.type='hidden';
 hiddenRotY.id='prop-rotateY';
 hiddenRotY.value=t.rotateY??0;

 const hiddenRotZ=document.createElement('input');
 hiddenRotZ.type='hidden';
 hiddenRotZ.id='prop-rotation';
 hiddenRotZ.value=t.rotation??0;

 card.append(hiddenRotX,hiddenRotY,hiddenRotZ);

 const body=document.createElement('div');
 body.className='rotation-dial-body';

 const stage=document.createElement('div');
 stage.className='rotation-dial-stage';
 stage.id='dialStage';

 const CX=65,CY=65,R=48;

 const tickAngles=[0,45,90,135,180,225,270,315];
 const ticksSvg=tickAngles.map(deg=>{
  const rad=deg*Math.PI/180;
  const x1=(CX+50*Math.cos(rad)).toFixed(1);
  const y1=(CY+50*Math.sin(rad)).toFixed(1);
  const x2=(CX+55*Math.cos(rad)).toFixed(1);
  const y2=(CY+55*Math.sin(rad)).toFixed(1);
  const sw=(deg%90===0)?'1.5':'1';
  const sc=(deg%90===0)?'var(--muted,#64748b)':'var(--line,#cbd5e1)';
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${sc}" stroke-width="${sw}"/>`;
 }).join('');

 stage.innerHTML=`<svg class="rotation-dial-svg" viewBox="0 0 130 130" xmlns="http://www.w3.org/2000/svg">
  <defs>
   <radialGradient id="dialDiscGrad" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="var(--paper,#fff)" stop-opacity="0.95"/>
    <stop offset="100%" stop-color="var(--soft,#f1f5f9)" stop-opacity="0.5"/>
   </radialGradient>
   <filter id="knobGlow" x="-50%" y="-50%" width="200%" height="200%">
    <feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="rgba(0,0,0,0.2)"/>
   </filter>
  </defs>
  <circle cx="${CX}" cy="${CY}" r="56" class="dial-outer-ring"/>
  ${ticksSvg}
  <text x="${CX+59}" y="${CY+3}" text-anchor="start" font-size="7" font-weight="700" fill="var(--muted,#94a3b8)">0°</text>
  <text x="${CX}" y="${CY+62}" text-anchor="middle" font-size="7" font-weight="700" fill="var(--muted,#94a3b8)">90°</text>
  <text x="${CX-59}" y="${CY+3}" text-anchor="end" font-size="7" font-weight="700" fill="var(--muted,#94a3b8)">180°</text>
  <text x="${CX}" y="${CY-57}" text-anchor="middle" font-size="7" font-weight="700" fill="var(--muted,#94a3b8)">-90°</text>
  <circle cx="${CX}" cy="${CY}" r="${R}" class="dial-disc" fill="url(#dialDiscGrad)"/>
  <line x1="${CX}" y1="${CY-R}" x2="${CX}" y2="${CY+R}" stroke="var(--line,#e2e8f0)" stroke-width="1" stroke-dasharray="2 2"/>
  <line x1="${CX-R}" y1="${CY}" x2="${CX+R}" y2="${CY}" stroke="var(--line,#e2e8f0)" stroke-width="1" stroke-dasharray="2 2"/>
  <circle cx="${CX}" cy="${CY}" r="3" fill="var(--muted,#64748b)"/>
  <line id="dialLine" x1="${CX}" y1="${CY}" x2="${CX+R}" y2="${CY}" stroke="var(--blue,#315af5)" stroke-width="2.5" stroke-linecap="round"/>
  <g id="dialKnobGroup" style="cursor:${t.locked?'default':'grab'};">
   <circle id="dialKnobGlow" cx="${CX+R}" cy="${CY}" r="11" fill="none" stroke="var(--blue,#315af5)" stroke-width="1" stroke-opacity="0.3"/>
   <circle id="dialKnob" cx="${CX+R}" cy="${CY}" r="8" fill="#ffffff" stroke="var(--blue,#315af5)" stroke-width="2.5" class="dial-knob" filter="url(#knobGlow)"/>
   <circle id="dialKnobCenter" cx="${CX+R}" cy="${CY}" r="3" fill="var(--blue,#315af5)" pointer-events="none"/>
  </g>
 </svg>`;

 const info=document.createElement('div');
 info.className='rotation-dial-info';

 const angleVal=document.createElement('div');
 angleVal.className='dial-angle-display';
 angleVal.id='dialAngleVal';
 angleVal.textContent='0°';

 const subReadout=document.createElement('div');
 subReadout.className='dial-sub-readout';
 subReadout.id='dialSubReadout';
 subReadout.textContent='Direction: 0°';

 const presets=document.createElement('div');
 presets.className='dial-presets';

 const p0=document.createElement('button');
 p0.type='button';
 p0.className='dial-preset-btn';
 p0.textContent='0°';
 p0.title='Horizontal / Neutral (0°)';

 const p45=document.createElement('button');
 p45.type='button';
 p45.className='dial-preset-btn';
 p45.textContent='45°';

 const p90=document.createElement('button');
 p90.type='button';
 p90.className='dial-preset-btn';
 p90.textContent='90°';

 const p180=document.createElement('button');
 p180.type='button';
 p180.className='dial-preset-btn';
 p180.textContent='180°';

 const btnReset=document.createElement('button');
 btnReset.type='button';
 btnReset.className='dial-preset-btn reset-btn';
 btnReset.id='dialResetBtn';
 btnReset.textContent='Reset';
 btnReset.title='Reset orientation and 3D tilt to 0°';

 presets.append(p0,p45,p90,p180,btnReset);
 info.append(angleVal,subReadout,presets);

 body.append(stage,info);
 card.append(header,body);
 f.append(card);

 const dialLine=stage.querySelector('#dialLine');
 const dialKnobGroup=stage.querySelector('#dialKnobGroup');
 const dialKnob=stage.querySelector('#dialKnob');
 const dialKnobGlow=stage.querySelector('#dialKnobGlow');
 const dialKnobCenter=stage.querySelector('#dialKnobCenter');

 function updateVisuals(kx,ky,primaryText,subText){
  if(dialLine){
   dialLine.setAttribute('x2',kx.toFixed(1));
   dialLine.setAttribute('y2',ky.toFixed(1));
  }
  if(dialKnob){
   dialKnob.setAttribute('cx',kx.toFixed(1));
   dialKnob.setAttribute('cy',ky.toFixed(1));
  }
  if(dialKnobGlow){
   dialKnobGlow.setAttribute('cx',kx.toFixed(1));
   dialKnobGlow.setAttribute('cy',ky.toFixed(1));
  }
  if(dialKnobCenter){
   dialKnobCenter.setAttribute('cx',kx.toFixed(1));
   dialKnobCenter.setAttribute('cy',ky.toFixed(1));
  }
  if(angleVal) angleVal.textContent=primaryText;
  if(subReadout) subReadout.textContent=subText;
 }

 function syncFromLayer(){
  hiddenRotZ.value=Math.round(t.rotation||0);
  hiddenRotX.value=Math.round(t.rotateX||0);
  hiddenRotY.value=Math.round(t.rotateY||0);
  if(currentMode==='z'){
   const rot=Math.round(t.rotation||0);
   const rad=rot*Math.PI/180;
   const kx=CX+R*Math.cos(rad);
   const ky=CY+R*Math.sin(rad);
   updateVisuals(kx,ky,`${rot}°`,`Direction: ${rot}°`);
  }else if(currentMode==='xy'){
   const rx=Math.round(t.rotateX||0);
   const ry=Math.round(t.rotateY||0);
   const nx=Math.max(-1,Math.min(1,ry/60));
   const ny=Math.max(-1,Math.min(1,-rx/60));
   const kx=CX+nx*R;
   const ky=CY+ny*R;
   updateVisuals(kx,ky,`X:${rx}° Y:${ry}°`,`3D Tilt: (${rx}°, ${ry}°)`);
  }else if(currentMode==='depth'){
   const ang=Math.round(t.text3dAngle??45);
   const rad=ang*Math.PI/180;
   const kx=CX+R*Math.cos(rad);
   const ky=CY+R*Math.sin(rad);
   updateVisuals(kx,ky,`${ang}°`,`3D Depth Angle: ${ang}°`);
  }
 }

 btnZ.onclick=()=>{
  currentMode='z';
  btnZ.classList.add('active');
  btnXY.classList.remove('active');
  if(btnDepth)btnDepth.classList.remove('active');
  syncFromLayer();
 };
 btnXY.onclick=()=>{
  currentMode='xy';
  if(!t.locked)window.StudioSolid?.warm(t);
  btnXY.classList.add('active');
  btnZ.classList.remove('active');
  if(btnDepth)btnDepth.classList.remove('active');
  syncFromLayer();
 };
 if(btnDepth){
  btnDepth.onclick=()=>{
   currentMode='depth';
   btnDepth.classList.add('active');
   btnZ.classList.remove('active');
   btnXY.classList.remove('active');
   syncFromLayer();
  };
 }

 // Tilting turns a solid object. A layer that never had a thickness gets a sensible one; 0 keeps it flat.
 function giveDepth(){
  if(C.hasModel3d(t)||!(t.rotateX||t.rotateY)||!window.StudioSolid)return;
  if(t.carry!==false){const on=C.contentsOf(state,t);if(on.length)t.carry=on;else delete t.carry;}
  if(t.thickness!==undefined)return;
  t.thickness=C.defaultThickness(t);
  const slider=$('prop-thickness');if(slider)slider.value=t.thickness;
 }

 function applyPoint(x,y){
  const dx=x-CX;
  const dy=y-CY;
  const dist=Math.hypot(dx,dy);

  if(currentMode==='z'){
   if(dist<5){
    t.rotation=0;
    hiddenRotZ.value=0;
   }else{
    let deg=Math.round(Math.atan2(dy,dx)*180/Math.PI);
    for(const snap of [0,45,90,135,180,-180,-135,-90,-45]){
     if(Math.abs(deg-snap)<=3){
      deg=(snap===-180?180:snap);
      break;
     }
    }
    t.rotation=deg;
    hiddenRotZ.value=deg;
   }
   delete t.previewSrc;
   syncFromLayer();
   renderCanvas();
   renderLayers();
   scheduleLiveSave();
  }else if(currentMode==='xy'){
   const clampedDist=Math.min(dist,R);
   const angle=Math.atan2(dy,dx);
   const nx=(clampedDist===0)?0:(Math.cos(angle)*(clampedDist/R));
   const ny=(clampedDist===0)?0:(Math.sin(angle)*(clampedDist/R));
   const ry=Math.round(nx*60);
   const rx=Math.round(-ny*60);
   t.rotateX=rx;
   t.rotateY=ry;
   giveDepth();
   hiddenRotX.value=rx;
   hiddenRotY.value=ry;
   delete t.previewSrc;
   syncFromLayer();
   renderCanvas();
   renderLayers();
   scheduleLiveSave();
  }else if(currentMode==='depth'){
   let deg=Math.round(Math.atan2(dy,dx)*180/Math.PI);
   for(const snap of [0,45,90,135,180,-180,-135,-90,-45]){
    if(Math.abs(deg-snap)<=3){
     deg=(snap===-180?180:snap);
     break;
    }
   }
   t.text3dAngle=deg;
   delete t.previewSrc;
   syncFromLayer();
   renderCanvas();
   renderLayers();
   scheduleLiveSave();
  }
 }

 function handlePointer(e){
  const rect=stage.getBoundingClientRect();
  const svgX=(e.clientX-rect.left)*(130/rect.width);
  const svgY=(e.clientY-rect.top)*(130/rect.height);
  applyPoint(svgX,svgY);
 }

 stage.onpointerdown=e=>{
  if(t.locked)return;
  dragging=true;
  activePointerId=e.pointerId;
  stage.setPointerCapture(e.pointerId);
  checkpoint();
  dialKnobGroup.style.cursor='grabbing';
  handlePointer(e);
 };

 stage.onpointermove=e=>{
  if(!dragging)return;
  handlePointer(e);
 };

 const endDrag=()=>{
  if(!dragging)return;
  dragging=false;
  if(activePointerId!==null){
   try{stage.releasePointerCapture(activePointerId);}catch(_){}
   activePointerId=null;
  }
  dialKnobGroup.style.cursor='grab';
  saveLocal();
 };

 stage.onpointerup=endDrag;
 stage.onpointercancel=endDrag;

 stage.ondblclick=()=>{
  if(t.locked)return;
  checkpoint();
  if(currentMode==='z'){
   t.rotation=0;
  }else if(currentMode==='xy'){
   t.rotateX=0;
   t.rotateY=0;
  }else if(currentMode==='depth'){
   t.text3dAngle=45;
  }
  delete t.previewSrc;
  syncFromLayer();
  renderCanvas();
  renderLayers();
  saveLocal();
  scheduleLiveSave();
  toast('Direction reset to 0°');
 };

 const applyAnglePreset=(deg)=>{
  if(t.locked)return;
  checkpoint();
  if(currentMode==='z'){
   t.rotation=deg;
  }else if(currentMode==='xy'){
   if(deg===0){t.rotateX=0;t.rotateY=0;}
   else if(deg===45){t.rotateX=-25;t.rotateY=25;}
   else if(deg===90){t.rotateX=-40;t.rotateY=0;}
   else if(deg===180){t.rotateX=0;t.rotateY=-40;}
   giveDepth();
  }else if(currentMode==='depth'){
   t.text3dAngle=deg;
  }
  delete t.previewSrc;
  syncFromLayer();
  renderCanvas();
  renderLayers();
  saveLocal();
  scheduleLiveSave();
 };

 p0.onclick=()=>applyAnglePreset(0);
 p45.onclick=()=>applyAnglePreset(45);
 p90.onclick=()=>applyAnglePreset(90);
 p180.onclick=()=>applyAnglePreset(180);

 btnReset.onclick=()=>{
  if(t.locked)return;
  checkpoint();
  t.rotation=0;
  t.rotateX=0;
  t.rotateY=0;
  t.perspective=1200;
  if(t.text3dAngle!==undefined)t.text3dAngle=45;
  delete t.previewSrc;
  syncFromLayer();
  renderCanvas();
  renderLayers();
  saveLocal();
  scheduleLiveSave();
  toast('Orientation reset to center (0°)');
 };

 if(t.locked){
  btnZ.disabled=true;
  btnXY.disabled=true;
  if(btnDepth)btnDepth.disabled=true;
  p0.disabled=true;
  p45.disabled=true;
  p90.disabled=true;
  p180.disabled=true;
  btnReset.disabled=true;
 }

 syncFromLayer();
}
const FIELD_DEFAULTS={rotateX:0,rotateY:0,perspective:1200,opacity:1,weight:400,align:'left',italic:false,backgroundMode:'solid',text3dDepth:14,text3dAngle:45,text3dStyle:'none',text3dColor:'#1a365d',text3dShadow:false,text3dShadowColor:'#000000',text3dStroke:false,text3dStrokeColor:'#111827',text3dStrokeWidth:2};
const LAYER_ICONS={shown:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',hidden:'M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.6M6.5 6.8A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 5-1.4',locked:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',open:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.6-1.7'};
const lineIcon=d=>`<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
let inspectorOpen={};try{const saved=JSON.parse(localStorage.getItem('doom-studio-inspector')||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))inspectorOpen=saved;}catch(_){}
// An imported line fills exactly the width it has in the picture. When its words or font change, that width has to follow,
// or the new words would be squeezed into the old space. The end the line is aligned to stays where it is.
function fittedWidth(t){return C.measureTextWidth(t.text||' ',t)||1;}
function growFittedText(t,before){
 const size=C.canvasSize(state),w=Math.max(1,Math.min(Math.max(2400,size.width*2),t.w*fittedWidth(t)/before)),h=t.size*1.22;
 const turn=(t.rotation||0)*Math.PI/180,dw=w-t.w,dh=h-t.h,side=t.align==='center'?0:t.align==='right'?-.5:.5;
 const cx=t.x+t.w/2+side*dw*Math.cos(turn)-.5*dh*Math.sin(turn),cy=t.y+t.h/2+side*dw*Math.sin(turn)+.5*dh*Math.cos(turn);
 t.w=w;t.h=h;t.x=Math.max(-300,cx-w/2);t.y=Math.max(-300,cy-h/2);
}
function renderInspector(){renderInspectorBase();window.StudioEditorHooks?.afterInspector?.();}
function renderInspectorBase(){const t=selectedLayer();$('emptyInspector').classList.toggle('hidden',!!t);$('inspectorFields').classList.toggle('hidden',!t);$('selectionType').textContent=t?(C.hasModel3d(t)?'3D object':({text:'Text',image:'Picture',shape:'Shape',ribbon:'Ribbon',sticker:'Sticker'}[t.type]||t.type)):'Nothing selected';if(!t)return;
// Controls are built into named sections; each remembers whether it was left open.
const root=$('inspectorFields');root.replaceChildren();const sections={},groups={};let f=root;
for(const[key,title]of[['main',t.type==='text'?'Words and font':t.type==='image'?(C.hasModel3d(t)?'Object':'Edit picture'):'Style and color'],['text3d','3D text and shadow'],['place','Position and size'],['turn','Rotate and tilt'],['fill',t.role==='background'?'Background colors':'Fill behind it']]){
 const box=document.createElement('details');box.className='insp-section';box.open=inspectorOpen[key]??(key==='text3d'?!!t.text3d:key!=='fill'||t.role==='background');
 const top=document.createElement('summary');top.textContent=title;const body=document.createElement('div');body.className='insp-body';box.append(top,body);
 top.onclick=()=>{inspectorOpen[key]=!box.open;try{localStorage.setItem('doom-studio-inspector',JSON.stringify(inspectorOpen));}catch(_){}};
 sections[key]=box;groups[key]=body;
}
const into=key=>f=groups[key];
const field=(label,key,type='number',opts={})=>{const wrap=document.createElement('div');wrap.className='field'+(opts.half?' half':'');const id='prop-'+key;const lab=document.createElement('label');lab.htmlFor=id;lab.textContent=label;let input;if(type==='textarea')input=document.createElement('textarea');else if(type==='select'){input=document.createElement('select');for(const value of opts.values){const o=document.createElement('option');o.value=value;o.textContent=opts.labels?.[value]??String(value).replaceAll('-',' ');input.append(o);}}else{input=document.createElement('input');input.type=type;}input.disabled=!!t.locked&&['x','y','w','h','rotation','rotateX','rotateY','perspective'].includes(key);input.id=id;for(const k of ['min','max','step'])if(opts[k]!=null)input[k]=opts[k];input.value=String(t[key]??FIELD_DEFAULTS[key]??'');wrap.append(lab,input);f.append(wrap);let started=false,editVersion=0;input.oninput=async()=>{if(input.disabled)return;const version=++editVersion;let val=['number','range'].includes(type)?Number(input.value):input.value;if(['number','range'].includes(type)&&!Number.isFinite(val))return;const limits={x:[-300,C.canvasSize(state).width],y:[-300,C.canvasSize(state).height],w:[1,Math.max(2400,C.canvasSize(state).width*2)],h:[1,Math.max(2400,C.canvasSize(state).height*2)],size:[4,900],rotateX:[-85,85],rotateY:[-85,85],perspective:[250,5000],thickness:[0,600],rotation:[-180,180],opacity:[0,1],fold:[0,80],curve:[-50,50],points:[6,32],text3dDepth:[1,60],text3dAngle:[-180,180],text3dStrokeWidth:[1,15]};if(limits[key])val=Math.max(limits[key][0],Math.min(limits[key][1],val));if(key==='weight')val=+val;if(key==='italic'||key==='text3dStroke'||key==='text3dShadow')val=val==='true';if(key==='text3dStyle'){t.text3d=val!=='none';if(t.text3d&&!t.text3dColor)t.text3dColor=(val==='neon'?'#00e5ff':val==='arcade'?'#e91e63':'#1a365d');if(t.text3d&&!t.text3dDepth)t.text3dDepth=14;if(t.text3d&&t.text3dShadow===undefined)t.text3dShadow=true;if(t.text3d&&!t.text3dShadowColor)t.text3dShadowColor='#000000';}
let fill;
if(!started){checkpoint();started=true;}
if(((t.type==='text'&&['text','size','font','weight','align','color','italic','text3dStyle','text3dDepth','text3dAngle','text3dColor','text3dShadow','text3dShadowColor','text3dStroke','text3dStrokeColor','text3dStrokeWidth','shadowColor'].includes(key))||(t.type==='shape'&&['shape','color'].includes(key)))&&t[key]!==val)delete t.previewSrc;const refit=t.type==='text'&&t.fitText&&!t.text.includes('\n')&&['text','size','font','weight','italic'].includes(key)?fittedWidth(t):0;t[key]=val;if(refit)growFittedText(t,refit);renderCanvas();renderLayers();scheduleLiveSave();if(fill){saveLocal();renderInspector();}};input.onchange=()=>{started=false;input.value=String(t[key]??FIELD_DEFAULTS[key]??'');saveLocal();if(key==='backgroundMode'||key==='text3dStyle'||key==='text3dStroke'||key==='text3dShadow')renderInspector();};return input;};
// Arrange tools stay on top, so nothing here needs a long scroll.
const bar=document.createElement('div');bar.className='arrange-bar';bar.setAttribute?.('role','toolbar');bar.setAttribute?.('aria-label','Arrange');
const position=state.layers.indexOf(t),last=state.layers.length-1,size=C.canvasSize(state);
for(const[label,icon,off,fn]of[
 ['Align left','M4 3v18M8 7h12v4H8zM8 14h7v4H8z',t.locked,()=>commit(()=>t.x=65)],
 ['Center horizontally','M12 3v18M5 7h14v4H5zM8 14h8v4H8z',t.locked,()=>commit(()=>t.x=(size.width-t.w)/2)],
 ['Align right','M20 3v18M4 7h12v4H4zM9 14h7v4H9z',t.locked,()=>commit(()=>t.x=size.width-65-t.w)],
 ['Center vertically','M3 12h18M7 5h4v14H7zM14 8h4v8h-4z',t.locked,()=>commit(()=>t.y=(size.height-t.h)/2)],
 ['Bring to front','M5 4h14M12 20V8m-5 5 5-5 5 5',position===last,()=>reorder('front')],
 ['Bring forward','M12 19V6m-5 5 5-5 5 5',position===last,()=>reorder(1)],
 ['Send backward','M12 5v13m-5-5 5 5 5-5',position===0,()=>reorder(-1)],
 ['Send to back','M5 20h14M12 4v12m-5-5 5 5 5-5',position===0,()=>reorder('back')],
 [t.visible===false?'Show layer':'Hide layer',t.visible===false?LAYER_ICONS.hidden:LAYER_ICONS.shown,false,()=>commit(()=>t.visible=t.visible===false)],
 [t.locked?'Unlock layer':'Lock layer',t.locked?LAYER_ICONS.locked:LAYER_ICONS.open,false,()=>commit(()=>t.locked=!t.locked)],
 ['Duplicate','M9 9h11v11H9zM5 15H4V4h11v1',false,duplicate],
 ['Delete','M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',false,remove]
]){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.title=label==='Duplicate'?'Duplicate (Ctrl+D)':label==='Delete'?'Delete (Del)':label;b.className='icon-action'+(label==='Delete'?' danger':'');b.disabled=!!off;
 if((label==='Unlock layer')||(label==='Show layer'))b.className+=' on';
 b.insertAdjacentHTML?.('afterbegin',lineIcon(icon));b.onclick=()=>{if(!b.disabled)fn();};bar.append(b);
}
root.append(bar);f=root;field('Layer name','name','text');root.append(...Object.values(sections));
if(t.role==='background'&&t.type==='shape'){
 into('fill');field('Background mode','backgroundMode','select',{values:['solid','mixed'],labels:{solid:'One color',mixed:'A color in each corner'}});
 if(t.backgroundMode==='mixed')for(let i=0;i<4;i++){
  const label=document.createElement('label');label.textContent=['Top left','Top right','Bottom left','Bottom right'][i];
  const input=document.createElement('input');input.type='color';input.value=t.backgroundCorners?.[i]||t.color;
  input.onchange=()=>commit(()=>{t.backgroundCorners??=[t.color,t.color,t.color,t.color];t.backgroundCorners[i]=input.value;});f.append(label,input);
 }
}else renderBackgroundControls(t,into('fill'));
into('main');
if(t.type==='shape')field('Shape','shape','select',{values:t.shape==='custom-mask'?['custom-mask',...StudioShapes.names]:StudioShapes.names});
if(['ribbon','sticker'].includes(t.type)){t.style=t.style||(t.type==='ribbon'?'folded':'scalloped');field('Style','style','select',{values:t.type==='ribbon'?StudioCatalog.ribbonStyles:StudioCatalog.stickerStyles});}
if(!['image','shape'].includes(t.type))field('Text','text','textarea');
if(t.type==='text'){
 field('Font','font','select',{values:C.fonts||['Segoe UI','Arial Black','Georgia','Consolas','Palatino Linotype','Arial','Trebuchet MS','Times New Roman','Impact','Poppins','Montserrat','Inter','Playfair Display','Cinzel','Segoe Script','Segoe Print','Caveat','Ink Free','Dancing Script']});
 field('Size','size','number',{min:8,max:220,half:true});
 field('Weight','weight','select',{values:[300,400,500,600,700,800,900],labels:{300:'Light',400:'Regular',500:'Medium',600:'Semibold',700:'Bold',800:'Extra bold',900:'Black'},half:true});
 field('Align','align','select',{values:['left','center','right'],labels:{left:'Left',center:'Center',right:'Right'},half:true});
 field('Slant','italic','select',{values:[false,true],labels:{false:'Upright',true:'Italic'},half:true});
}else if(['ribbon','sticker'].includes(t.type))field('Size','size','number',{min:8,max:220,half:true});
if(t.type!=='image')field('Color','color','color',{half:true});
if(['ribbon','sticker'].includes(t.type))field('Text color','textColor','color',{half:true});
if(t.type==='ribbon'){field('Fold depth','fold','range',{min:0,max:80});field('Ribbon bend','curve','range',{min:-50,max:50});}
if(t.type==='sticker')field('Seal points','points','range',{min:6,max:32});
field('Opacity','opacity','range',{min:0,max:1,step:.05,half:t.type==='text'||t.type==='shape'});
if(t.type==='text'){
 if(C.isTextOverflowing&&C.isTextOverflowing(t)){const warn=document.createElement('div');warn.className='text-overflow-warning';warn.innerHTML='<span>This text is bigger than its box</span>';const autoFit=document.createElement('button');autoFit.type='button';autoFit.className='autofit-btn';autoFit.textContent='Fit text to box';autoFit.onclick=()=>commit(()=>{t.size=C.autoFitTextSize(t);});warn.append(autoFit);f.append(warn);}
 if(C.isFontAvailable&&!C.isFontAvailable(t.font)){const fontWarn=document.createElement('div');fontWarn.className='font-unavailable-badge';fontWarn.textContent='This font is not on this computer, so a similar one is shown';f.append(fontWarn);}

 into('text3d');
 const card3d=document.createElement('div');card3d.className='text-3d-card';
 const is3D=!!(t.text3d||(t.text3dStyle&&t.text3dStyle!=='none'));
 const chips=document.createElement('div');chips.className='text-3d-chips';
 const chip=(label,active,fn,id)=>{const b=document.createElement('button');b.type='button';b.className='text-3d-chip'+(active?' active':'');b.textContent=label;if(id)b.id=id;b.setAttribute?.('aria-pressed',String(active));b.onclick=fn;chips.append(b);};
 chip('Flat',!is3D,()=>{if(!is3D)return;commit(()=>{t.text3d=false;t.text3dStyle='none';delete t.previewSrc;});},'btnRemove3D');
 for(const st of ['arcade','extrude','layered','neon','shadow'])chip(st[0].toUpperCase()+st.slice(1),is3D&&(t.text3dStyle||'arcade')===st,()=>{
  inspectorOpen.text3d=true;
  commit(()=>{
   if(!is3D){
    t.text3dDepth=16;t.text3dAngle=45;
    t.text3dColor=(st==='neon'?'#00e5ff':st==='arcade'?(t.text3dColor||'#e91e63'):'#1a365d');
    t.text3dShadow=true;t.text3dShadowColor=(st==='neon'?'#001a33':st==='arcade'?'#000000':'#0f172a');
    t.text3dStroke=(st==='arcade'||st==='neon');t.text3dStrokeColor='#111827';t.text3dStrokeWidth=2;
   }else{
    if(st==='neon'&&(!t.text3dColor||t.text3dColor==='#e91e63'||t.text3dColor==='#1a365d'))t.text3dColor='#00e5ff';
    if(st==='arcade'&&(!t.text3dColor||t.text3dColor==='#00e5ff'||t.text3dColor==='#1a365d'))t.text3dColor='#e91e63';
   }
   t.text3d=true;t.text3dStyle=st;delete t.previewSrc;
  });
 },!is3D&&st==='arcade'?'btnMake3D':'');
 card3d.append(chips);f.append(card3d);
 if(is3D){
  const cardColor=(label,id,value,apply)=>{const wrap=document.createElement('div');wrap.className='field half';const lab=document.createElement('label');lab.htmlFor=id;lab.textContent=label;const input=document.createElement('input');input.type='color';input.id=id;input.value=value;let started=false;
   input.oninput=()=>{if(!started){checkpoint();started=true;}apply(input.value);delete t.previewSrc;renderCanvas();renderLayers();scheduleLiveSave();};
   input.onchange=()=>{started=false;saveLocal();renderInspector();};wrap.append(lab,input);f.append(wrap);};
  field('Depth','text3dDepth','range',{min:1,max:60,step:1,half:true});
  field('Depth angle','text3dAngle','range',{min:-180,max:180,step:5,half:true});
  cardColor('Depth color','card-prop-text3dColor',t.text3dColor||'#e91e63',v=>{t.text3dColor=v;});
  cardColor('Shadow color','card-prop-text3dShadowColor',t.text3dShadowColor||t.shadowColor||'#000000',v=>{t.text3dShadowColor=v;t.text3dShadow=true;});
  field('Shadow','text3dShadow','select',{values:[true,false],labels:{true:'On',false:'Off'},half:true});
  field('Outline','text3dStroke','select',{values:[false,true],labels:{true:'On',false:'Off'},half:true});
  if(t.text3dStroke||t.text3dStyle==='arcade'){field('Outline color','text3dStrokeColor','color',{half:true});field('Outline width','text3dStrokeWidth','number',{min:1,max:15,step:1,half:true});}
 }else{
  field('Shadow','text3dShadow','select',{values:[false,true],labels:{true:'On',false:'Off'},half:true});
  if(t.text3dShadow)field('Shadow color','text3dShadowColor','color',{half:true});
 }
}

into('place');
for(const[key,label]of[['x','Left'],['y','Top'],['w','Width'],['h','Height']])field(label,key,'number',{step:1,half:true});
renderRotationCircleControl(t,into('turn'));
if(!C.hasModel3d(t)){
 field('3D thickness','thickness','range',{min:0,max:200,step:1,half:true});$('prop-thickness').value=t.thickness??0;$('prop-thickness').title='How thick this layer is when you tilt it. 0 keeps it flat.';
 field('Perspective','perspective','range',{min:250,max:5000,step:50,half:true});$('prop-perspective').title='How far away you are looking from. Lower looks more dramatic.';
 if(t.carry===false||C.contentsOf(state,t).length){const line=document.createElement('label');line.className='toggle-line';const together=document.createElement('input');together.type='checkbox';together.id='prop-carry';together.checked=t.carry!==false;together.disabled=!!t.locked;together.onchange=()=>commit(()=>{if(!together.checked)t.carry=false;else{const on=C.contentsOf(state,t);if(on.length)t.carry=on;else delete t.carry;}});line.append(together,document.createTextNode(' Tilt the things on it too'));f.append(line);}
}

// What you can do with this kind of layer. The most useful action comes first.
const actions=document.createElement('div');actions.className='inspector-actions';
const action=(label,fn,opts={})=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(opts.id)b.id=opts.id;if(opts.main)b.className='primary';if(opts.title)b.title=opts.title;b.disabled=!opts.always&&!!t.locked;b.onclick=()=>{if(!b.disabled)fn(b);};actions.append(b);return b;};
if(window.StudioAtmosphere&&C.hasAtmosphere(t))action('Edit artistic background',()=>window.StudioAtmosphere.open({layer:t}).catch(e=>toast(e.message)),{id:'editAtmosphere',main:true,always:true});
if(window.StudioMaker&&C.hasModel3d(t)&&t.model3d.preset==='made')action('Edit 3D object',()=>window.StudioMaker.open(t).catch(e=>toast(e.message)),{id:'edit3dObject',main:true});
 if(window.StudioScene&&C.hasModel3d(t)&&t.model3d.preset==='scene')action('Edit 3D scene',()=>window.StudioScene.open(t).catch(e=>toast(e.message)),{id:'edit3dScene',main:true});
if(t.type==='text'&&t.previewSrc){
 action('Use live text',()=>commit(()=>{delete t.previewSrc;if(t.previewBox){delete t.previewBox;return;}const styling=determineTextFont(t.text,t.w,t.h,t.size,t.color);t.font=styling.font;t.weight=styling.weight;t.backgroundEnabled=false;t.backgroundPadding??=4;}),{main:true,always:true});
 action('Keep as logo image',()=>commit(()=>{const b=t.previewBox;if(b){const cx=t.x+t.w/2,cy=t.y+t.h/2,a=-(b.turn||0)*Math.PI/180,dx=(b.x+b.w/2-.5)*t.w,dy=(b.y+b.h/2-.5)*t.h,w=b.w*t.w,h=b.h*t.h;t.x=cx+dx-w/2;t.y=cy+dy-h/2;t.w=w;t.h=h;t.rotation=(t.rotation||0)+(b.turn||0);delete t.previewBox;}t.type='image';t.src=t.previewSrc;delete t.previewSrc;t.role='logo';t.name='Logo: '+t.text;}),{always:true});
}
if(t.type==='shape'&&t.previewSrc)action('Use a clean shape',()=>commit(()=>delete t.previewSrc),{main:true,always:true});
if(t.type==='image'){
 const name=(t.name||'').toLowerCase(),role=t.role||'';
 action('Remove background',b=>removeImageBackground(t,b),{always:true,title:'Runs on this device. The model downloads on first use.'});
 action('Erase or restore parts',()=>openCutoutRefineDialog(t),{title:'Brush over the picture to refine its cutout'});
 action('Repair with AI',()=>repairPanel?repairPanel.open(t):toast('Refresh Studio to load picture repair.'));
 if(t.repairOriginalSrc)action('Restore original picture',()=>{if(!t.locked)commit(()=>{t.src=t.repairOriginalSrc;delete t.repairOriginalSrc;t.name=(t.name||'Picture').replace(/ - AI repaired$/,'');});});
 if(role.includes('qr')||name.includes('qr')){
 }
 if(t.brand==='doom'||role==='logo-doom'||(role==='logo'&&/^(detected )?doom( technologies)? logo$/i.test(t.name||'')))action('Use brand logo asset',()=>commit(()=>{t.src=window.STUDIO_ASSETS?.logo||'doom_technologies_fixed_logo.png';t.role='logo';t.name='Doom Studios logo';}),{always:true});
 else if(role==='qr-google-play'||(name.includes('google')&&name.includes('qr')))action('Use Google Play QR',()=>commit(()=>{t.src=window.STUDIO_ASSETS?.playQr||'qr-google-play.jpg';t.name='Google Play QR code';}),{always:true});
 else if(role==='qr-app-store'||(name.includes('app')&&name.includes('qr')))action('Use App Store QR',()=>commit(()=>{t.src=window.STUDIO_ASSETS?.appStoreQr||'qr-app-store.jpg';t.name='App Store QR code';}),{always:true});
}
if(t.role!=='background')action('Replace from library',()=>startLibraryReplacement(t));
into('main').append(actions);
for(const key of Object.keys(groups))if(!groups[key].children.length)sections[key].remove?.();
}
function reorder(direction){const i=state.layers.findIndex(t=>t.id===selected);if(i<0)return;const target=direction==='front'?state.layers.length-1:direction==='back'?0:Math.max(0,Math.min(state.layers.length-1,i+direction));if(target===i)return;commit(()=>{const[t]=state.layers.splice(i,1);state.layers.splice(target,0,t);});toast('Layer '+(target+1)+' of '+state.layers.length+' · '+(target===state.layers.length-1?'front':target===0?'back':'order updated'));}
function remove(){if(!selectedLayer())return;if(selectedLayer().locked)return toast('Unlock this layer before deleting.');commit(()=>{state.layers=state.layers.filter(t=>t.id!==selected);selected=null;});}
function duplicate(){const t=selectedLayer();if(!t)return;commit(()=>{const cloned=clone(t);delete cloned.componentId;delete cloned.dataComponent;const copy=C.layer(t.type,{...cloned,id:C.layer(t.type).id,x:t.x+25,y:t.y+25,name:t.name+' copy',locked:false,visible:true});state.layers.push(copy);selected=copy.id;});}
function add(t){const size=C.canvasSize(state);if(t.x+t.w>size.width||t.y+t.h>size.height){const scale=Math.min(1,size.width/t.w,size.height/t.h);t.w*=scale;t.h*=scale;if(t.size)t.size=Math.max(8,t.size*scale);t.x=Math.max(0,Math.min(t.x,size.width-t.w));t.y=Math.max(0,Math.min(t.y,size.height-t.h));}commit(()=>{state.layers.push(t);selected=t.id;});}
$('addText').onclick=()=>add(C.text('Your headline',140,230,64,undefined,{w:850,h:170,name:'New text'}));if($('add3dText'))$('add3dText').onclick=()=>add(C.text3d('ARCADE\nCHAMPION',160,250,76,'#ffeb3b',{w:880,h:230,name:'3D Arcade headline',text3dStyle:'arcade',text3dDepth:16,text3dAngle:45,text3dColor:'#e91e63',text3dStroke:true,text3dStrokeColor:'#111827',text3dStrokeWidth:3}));$('addRibbon').onclick=()=>add(C.layer('ribbon',{x:260,y:500,w:620,h:125,color:state.background.ribbon,text:'YOUR MESSAGE',textColor:'#ffffff',size:42,fold:25,curve:8,name:'New ribbon'}));$('addSticker').onclick=()=>add(C.layer('sticker',{x:700,y:200,w:210,h:210,color:'#ffe170',text:'NEW',textColor:'#112350',size:45,points:16,name:'New sticker'}));
const imageImporter=window.StudioImageImport?StudioImageImport.create({core:C,readData,loadImage,getState:()=>state,
 canImport:()=>!$('authOverlay')||$('authOverlay').classList.contains?.('hidden')!==false,
 insert:layers=>commit(()=>{state.layers.push(...layers);selected=layers.at(-1).id;}),notify:toast}):null;
if($('addShape'))$('addShape').onclick=()=>add(C.layer('shape',{x:400,y:400,w:320,h:320,shape:'rounded',color:state.background.ribbon,name:'New shape'}));
if($('versionHistory'))$('versionHistory').onclick=()=>openVersionHistoryDialog();
$('uploadAsset').onclick=()=>$('assetInput').click();
if($('insertImage'))$('insertImage').onclick=()=>$('assetInput').click();
$('assetInput').onchange=async e=>{const files=[...(e.target.files||[])];e.target.value='';if(files.length&&imageImporter)await imageImporter.importFiles(files);};
if(imageImporter)imageImporter.attach($('canvasViewport'),$('canvasMount'));

function determineTextFont(text, w, h, size, color){
 const t=(text||'').trim();
 const upper=t===t.toUpperCase()&&/[A-Z]/.test(t);
 const isHeadline=/muhurat|market|digest|celebration|light|wealth|happy|diwali|dhanteras|snapshot/i.test(t)&&size>=20;
 const isNumberStat=/^(NIFTY|SENSEX|\d|[\+\-]\d)/i.test(t);
 const isFootnote=/source|observation|verification|starts at/i.test(t)||size<=15;
 const isBrand=/doom|technologies|yourwebsite\.com/i.test(t);
 if(isHeadline)return{font:'Palatino Linotype',weight:700};
 if(isNumberStat)return{font:'Segoe UI',weight:(size>=26||t.includes('NIFTY')||t.includes('SENSEX'))?900:700};
 if(upper)return{font:'Segoe UI',weight:700};
 if(isFootnote)return{font:'Segoe UI',weight:400};
 if(isBrand)return{font:'Segoe UI',weight:700};
 return{font:'Segoe UI',weight:600};
}
function readData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});}function loadImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src;});}

async function cleanImportBackground(result){
 const valid=c=>/^#[a-f0-9]{6}$/i.test(c||'');
 if(result.backgroundInfo?.corners?.length===4&&result.backgroundInfo.corners.every(valid))
  return {color:result.backgroundInfo.color||result.backgroundInfo.corners[0],corners:result.backgroundInfo.corners,mode:result.backgroundInfo.kind==='solid'?'solid':'mixed'};
 const image=await loadImage('data:image/png;base64,'+result.background),canvas=document.createElement('canvas');
 canvas.width=result.width;canvas.height=result.height;
 const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0,result.width,result.height);
 const data=context.getImageData(0,0,result.width,result.height).data;
 const corners=[[0,0],[.85,0],[0,.85],[.85,.85]].map(([fx,fy])=>{
  const channels=[[],[],[]];
  for(let y=Math.floor(fy*result.height);y<Math.min(result.height,(fy+.15)*result.height);y+=2)
   for(let x=Math.floor(fx*result.width);x<Math.min(result.width,(fx+.15)*result.width);x+=2){
    const idx=(y*result.width+x)*4;if(data[idx+3]<128)continue;
    if(result.components.some(p=>x>=p.x&&x<p.x+p.w&&y>=p.y&&y<p.y+p.h))continue;
    for(let c=0;c<3;c++)channels[c].push(data[idx+c]);
   }
  if(!channels[0].length){if(valid(result.backgroundInfo?.color))return result.backgroundInfo.color;throw Error('Background colors are obscured. Use a crop with visible background.');}
  return '#'+channels.map(a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)].toString(16).padStart(2,'0')).join('');
 });
 return {color:corners[0],corners,mode:new Set(corners).size===1?'solid':'mixed'};
}
async function cleanExistingLayers(){
 try{const bg=state.layers.find(t=>t.role==='background'||/reconstructed background/i.test(t.name||''));
  let info;if(bg?.type==='image'){const image=await loadImage(bg.src);info=await cleanImportBackground({width:image.naturalWidth,height:image.naturalHeight,background:bg.src.split(',')[1],components:[]});}
  commit(()=>{if(info){bg.type='shape';bg.shape='rectangle';bg.color=info.color;bg.backgroundCorners=info.corners;bg.backgroundMode=info.mode;bg.role='background';bg.name='Clean background';delete bg.src;}
   C.cleanLayerStack(state);});toast('Text boxes and crop shadows removed. Clean background and floating vectors applied. Undo restores the previous canvas.');
 }catch(error){toast('Could not clean layers: '+error.message);}
}
const cleanTextButton=document.createElement('button');cleanTextButton.type='button';cleanTextButton.textContent='Remove text boxes and shadows';cleanTextButton.className='wide';cleanTextButton.onclick=cleanExistingLayers;($('tidyTools')||$('analyzeImage').parentNode)?.append(cleanTextButton);
const cleanLayersButton=document.createElement('button');cleanLayersButton.type='button';cleanLayersButton.textContent='Tidy up layers';cleanLayersButton.className='wide';cleanLayersButton.title='Remove leftover text boxes and shadows, then put layers in a sensible order';cleanLayersButton.onclick=cleanExistingLayers;$('layerList').parentNode?.append(cleanLayersButton);

function replaceWithLibraryVectors(){
 showCanvasBuffering('Updating canvas…','Applying recognized library shapes & typography…');
 try{
 let count=0;
 commit(()=>{
  for(const t of state.layers){
   if(t.type==='text'){
    if(t.previewSrc){delete t.previewSrc;count++;}
    t.backgroundEnabled=false;
    if(!t.backgroundColor||t.backgroundColor==='transparent'){t.backgroundColor=state.background?.color||'#ffffff';}
    t.backgroundPadding??=4;
   }else if(t.type==='shape'){
    if(t.previewSrc){delete t.previewSrc;count++;}
    if(!/^#[a-f0-9]{6}$/i.test(t.color||''))t.color=state.background?.ribbon||'#2455e8';
    // Preserve custom geometry. A picture name/aspect ratio is not evidence
    // that it is a library shape, company logo or a particular QR code.
   }
  }
 });
 toast(`Rendered ${count} recognized components as editable vectors. Pictures and custom geometry preserved.`);
 }finally{hideCanvasBuffering();}
}
if($('vectorizeCanvas'))$('vectorizeCanvas').onclick=replaceWithLibraryVectors;

$('analyzeImage').onclick=()=>$('analysisInput').click();
$('analysisInput').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 const targetProject=state;
 if(file.size>64*1024*1024)return toast('Choose a file smaller than 64 MB.');
 const button=$('analyzeImage'),buttonLabel=button.textContent;button.disabled=true;button.textContent='Working…';button.setAttribute('aria-busy','true');
 showCanvasBuffering('Opening the image…','');
 try{
  if(typeof StudioArchive!=='undefined'&&StudioArchive.extract){
   const native=await StudioArchive.extract(file);
   if(native){if(state!==targetProject)throw Error('The canvas changed while the image loaded. Upload it again on the current canvas.');replaceProject(C.validate(native));toast('Original Studio layers restored: shapes, pictures, fonts, colors and positions.');return;}
  }
  if(file.type==='image/svg+xml'||/\.svg$/i.test(file.name||''))throw Error('This SVG has no Studio project data. Open its original project file.');
  if(file.size>10*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG or WebP image smaller than 10 MB.');
  const src=await readData(file),image=await loadImage(src);
  hideCanvasBuffering();const canvas=await chooseCanvasSize({width:image.naturalWidth,height:image.naturalHeight,src});if(!canvas)return;
  showCanvasBuffering('Taking the image apart…','Reading the words, then lifting off every card and picture. This takes about a minute.');
  const response=await fetch(await analysisApiUrl(),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
  if(!response.ok){let detail='Local analysis failed ('+response.status+').';try{const body=await response.json();if(typeof body.error==='string')detail=body.error;}catch(e){}throw Error(detail);}
  const result=await response.json(),validBase64=s=>typeof s==='string'&&/^[a-z0-9+/=]+$/i.test(s);
  if(!Number.isFinite(result.width)||!Number.isFinite(result.height)||result.width<=0||result.height<=0||!Array.isArray(result.lines)||!Array.isArray(result.components)||!(result.version===2||validBase64(result.foreground))||!validBase64(result.background))throw Error('The analysis result was invalid.');
  const parts=result.components.filter(t=>t&&['text','foreground','shape','image'].includes(t.kind)&&typeof t.name==='string'&&validBase64(t.src)&&['x','y','w','h'].every(k=>Number.isFinite(t[k]))&&t.w>0&&t.h>0&&(result.version===2||t.x>=0&&t.y>=0&&t.x+t.w<=result.width&&t.y+t.h<=result.height)&&(t.kind!=='shape'||((StudioShapes.names.includes(t.shape)||(t.shape==='custom-mask'&&StudioShapes.validMask(t)))&&StudioShapes.validInsets(t)&&/^#[a-f0-9]{6}$/i.test(t.color))));
  if(parts.length!==result.components.length)throw Error('The analysis returned invalid components. The image has not been changed.');
  const lines=result.lines.filter(t=>typeof t.text==='string'&&t.text.trim()&&['x','y','w','h'].every(k=>Number.isFinite(t[k]))&&t.x>=0&&t.y>=0&&t.w>0&&t.h>0&&t.x+t.w<=result.width&&t.y+t.h<=result.height).slice(0,40);
  if(state.layers.length+2+parts.length>C.layerLimit)throw Error('Remove some layers before analyzing an image.');
  const textMatches=result.version===2?new Map():window.StudioSourceStyle?await StudioSourceStyle.analyzeText(image,parts):new Map();
  const {scale,w,h,x,y}=C.imagePlacement(image.naturalWidth,image.naturalHeight,canvas);
  const backgroundInfo=result.version===2?(result.backgroundInfo?.kind==='solid'?{...result.backgroundInfo,mode:'solid'}:null):['solid','gradient'].includes(result.backgroundInfo?.kind)?await cleanImportBackground(result):null;
  if(state!==targetProject)throw Error('The canvas changed during analysis. Upload the image again on the current canvas.');
  const pendingData={targetProject,canvas,file,src,image,result,parts,lines,textMatches,scale,w,h,x,y,backgroundInfo};
  openAnalysisReviewDialog(pendingData);
 }catch(error){toast(error.message||'Image analysis failed.');}finally{hideCanvasBuffering();button.disabled=false;button.textContent=buttonLabel;button.removeAttribute('aria-busy');}
};
$('undo').onclick=()=>{cancelBackgroundPicker();if(!past.length)return;future.push(clone(state));state=past.pop();selected=null;saveLocal();render();};$('redo').onclick=()=>{cancelBackgroundPicker();if(!future.length)return;past.push(clone(state));state=future.pop();selected=null;saveLocal();render();};
let canvasSizeResolve=null,canvasSizeSource=null;
function chooseCanvasSize(source=null){
 canvasSizeSource=source;const current=C.canvasSize(state);$('canvasSourceOption').hidden=!source;$('canvasSizePreset').value=source?'source':'1200x1200';
 $('canvasSizeTitle').textContent=source?'Upload & analyze: canvas size':'New canvas';$('confirmCanvasSize').textContent=source?'Continue to analysis':'Create canvas';
 $('canvasSizeHint').textContent=source?'The image will fit without stretching. Existing layers keep their positions. Up to 8192 px per side and 40 megapixels.':'Create a blank canvas. Your current work is recoverable with Undo. Up to 8192 px per side and 40 megapixels.';
 $('canvasSizeError').textContent='';updateCanvasSizeFields();$('canvasSizeDialog').showModal();return new Promise(resolve=>canvasSizeResolve=resolve);
}
function updateCanvasSizeFields(){const preset=$('canvasSizePreset').value;if(preset!=='custom'){const dims=preset==='source'?canvasSizeSource:preset==='current'?C.canvasSize(state):{width:Number(preset.split('x')[0]),height:Number(preset.split('x')[1])};$('canvasSizeWidth').value=dims.width;$('canvasSizeHeight').value=dims.height;}updateCanvasSizePreview();}
function updateCanvasSizePreview(){
 const board=$('canvasSizePreviewBoard'),image=$('canvasSizePreviewImage'),caption=$('canvasSizePreviewCaption');
 image.hidden=!canvasSizeSource?.src;
 if(canvasSizeSource?.src)image.src=canvasSizeSource.src;else image.removeAttribute('src');
 try{
  const {width,height}=C.canvasSize({canvas:{width:Number($('canvasSizeWidth').value),height:Number($('canvasSizeHeight').value)}});
  const scale=Math.min(280/width,160/height);board.style.width=width*scale+'px';board.style.height=height*scale+'px';board.hidden=false;
  let a=width,b=height;while(b){const remainder=a%b;a=b;b=remainder;}
  caption.textContent=width+' × '+height+' px · '+(width/a)+':'+(height/a)+(canvasSizeSource?.src?' · Image fits without cropping':' · Canvas preview');
 }catch(_){board.hidden=true;caption.textContent='Enter valid dimensions to preview the canvas.';}
}
function finishCanvasSize(value){const resolve=canvasSizeResolve;canvasSizeResolve=null;$('canvasSizeDialog').close();resolve?.(value);}
$('canvasSizePreset').onchange=updateCanvasSizeFields;
for(const id of ['canvasSizeWidth','canvasSizeHeight'])$(id).oninput=()=>{$('canvasSizePreset').value='custom';$('canvasSizeError').textContent='';updateCanvasSizePreview();};
$('canvasSizeForm').onsubmit=e=>{e.preventDefault();try{finishCanvasSize(C.canvasSize({canvas:{width:Number($('canvasSizeWidth').value),height:Number($('canvasSizeHeight').value)}}));}catch(error){$('canvasSizeError').textContent=error.message;}};
$('cancelCanvasSize').onclick=()=>finishCanvasSize(null);
$('canvasSizeDialog').oncancel=()=>{const resolve=canvasSizeResolve;canvasSizeResolve=null;resolve?.(null);};
async function startNewCanvas(){const canvas=await chooseCanvasSize();if(canvas){const project=C.blank();project.canvas=canvas;replaceProject(project);}}
function replaceProject(s){if(postLibrary)postLibrary.save(state,true);commit(()=>{state=s;selected=null;});}
$('betaPreset').onclick=()=>{if(confirm('Replace this canvas with the beta invitation? You can undo this.'))replaceProject(C.beta(window.STUDIO_ASSETS||{}));};$('blankPreset').onclick=startNewCanvas;$('newCanvas').onclick=startNewCanvas;if($('documentName'))$('documentName').oninput=e=>{state.name=e.target.value.slice(0,100)||'Untitled poster';scheduleLiveSave();};$('documentName').onchange=e=>commit(()=>state.name=e.target.value.slice(0,100)||'Untitled poster');
function filename(ext){return(state.name||'poster').replace(/[^a-z0-9_-]/gi,'-')+'.'+ext;}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
if(unreadableSavedProject!==null){$('backupSavedProject').hidden=false;$('backupSavedProject').onclick=()=>download(new Blob([unreadableSavedProject],{type:'application/json'}),'doom-saved-project-backup.json');}
$('saveProject').onclick=()=>{download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),filename('json'));toast('Project saved with all editable layers.');};$('openProject').onclick=()=>$('projectInput').click();$('projectInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;if(file.size>35*1024*1024)return toast('Project file is too large.');try{const s=C.validate(JSON.parse(await file.text()));replaceProject(s);toast('Project opened.');}catch(e){toast(e.message||'Could not open project.');}};
$('exportSvg').onclick=async()=>{if(window.StudioSolid?.pending())await window.StudioSolid.settle();let picture=C.svg(state);if(window.StudioFonts)picture=await window.StudioFonts.embed(picture,{openOnly:true});download(new Blob([($('embedProject')?.checked===false||typeof StudioArchive==='undefined'?picture:StudioArchive.embedSvg(picture,state))],{type:'image/svg+xml;charset=utf-8'}),filename('svg'));toast('SVG exported. Text, ribbons and stickers remain vector artwork.');};
$('exportPng').onclick=async()=>{const button=$('exportPng');button.disabled=true;button.textContent='Exporting…';try{await window.StudioSolid?.settle();if(typeof document!=='undefined'&&document.fonts?.ready){try{await document.fonts.ready;}catch(_){}}const snapshot=clone(state),scale=+$('exportScale').value;const svg=C.svg(window.StudioAtmosphere?await window.StudioAtmosphere.sharpen(snapshot,scale):snapshot);const im=await(window.StudioFonts?window.StudioFonts.image(svg):loadImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)));const canvas=document.createElement('canvas');const size=C.canvasSize(snapshot);canvas.width=size.width*scale;canvas.height=size.height*scale;if(canvas.width>16384||canvas.height>16384||canvas.width*canvas.height>40000000)throw Error('Export exceeds 40 megapixels or 16384 px per side. Choose a lower export resolution.');const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Export failed');download($('embedProject')?.checked===false||typeof StudioArchive==='undefined'?blob:await StudioArchive.embedPng(blob,snapshot),filename('png'));toast(`${canvas.width} × ${canvas.height} PNG exported.`);}catch(e){toast(e.message||'PNG export failed. Save the SVG or project and try again.');}finally{button.disabled=false;button.textContent='Export PNG ↗';}};
function point(e){const svg=$('canvasMount').querySelector('svg'),pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;return pt.matrixTransform(svg.getScreenCTM().inverse());}
$('canvasMount').onpointerdown=e=>{if(e.button!==0)return;
if(backgroundPicker){e.preventDefault();if(!backgroundPicker.ready)return;
 const token=backgroundPicker,p=point(e),x=Math.floor(p.x),y=Math.floor(p.y);
 if(x<0||y<0||x>=C.canvasSize(state).width||y>=C.canvasSize(state).height)return;
 const pixel=token.context.getImageData(x,y,1,1).data,t=state.layers.find(l=>l.id===token.id);
 cancelBackgroundPicker();if(!t||pixel[3]<128)return toast('Pick a visible color inside the canvas.');
 const color='#'+Array.from(pixel).slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join('');
 commit(()=>{applyComponentBackground(t,color);selected=t.id;});return;
}
const group=e.target.closest('[data-layer]');if(!group&&!e.target.hasAttribute('data-resize')){select(null);return;}const resizing=e.target.hasAttribute('data-resize');const corner=(e.target.getAttribute?.('data-corner')==='nw'||e.target.getAttribute?.('data-resize')==='nw')?'nw':'se';const id=group?.dataset.layer||selected;if(!id){select(null);return;}select(id);const t=selectedLayer();if(t.locked)return toast('Unlock this layer to move or resize it.');const p=point(e);const riders=resizing?[]:C.ridersOf(state.layers,t).filter(l=>!l.locked);const groupSiblings=riders.length?[t,...riders].map(l=>({layer:l,x:l.x,y:l.y})):(!resizing&&window.__studioMoveChartGroup!==false&&t.componentId)?state.layers.filter(l=>l.componentId===t.componentId&&!l.locked).map(l=>({layer:l,x:l.x,y:l.y})):null;drag={id,start:p,x:t.x,y:t.y,w:t.w,h:t.h,rotation:t.rotation,resize:resizing,corner,groupSiblings,moved:false};$('canvasMount').setPointerCapture?.(e.pointerId);e.preventDefault();};$('canvasMount').onpointermove=e=>{if(!drag)return;const p=point(e),t=selectedLayer();if(!t)return;const dx=p.x-drag.start.x,dy=p.y-drag.start.y;if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<3)return;if(!drag.moved){checkpoint();drag.moved=true;if(drag.resize&&t.type==='text'&&t.previewSrc)delete t.previewSrc;}if(drag.resize){const angle=(drag.rotation||0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle),rx=dx*cos+dy*sin,ry=-dx*sin+dy*cos;const isNW=(drag.corner==='nw');const preserveAspect=(t.type==='image'?!e.shiftKey:e.shiftKey);const size=C.canvasSize(state),limit=Math.max(2400,size.width*2,size.height*2);const newW=Math.round(Math.max(1,Math.min(preserveAspect?Math.min(limit,limit*drag.w/drag.h):limit,drag.w+(isNW?-rx:rx))));const newH=preserveAspect?Math.max(1,Math.round(newW*drag.h/drag.w)):Math.round(Math.max(1,Math.min(limit,drag.h+(isNW?-ry:ry))));t.w=newW;t.h=newH;if(isNW){const oldCx=drag.x+drag.w/2,oldCy=drag.y+drag.h/2;const pbrX=oldCx+(drag.w/2)*cos-(drag.h/2)*sin,pbrY=oldCy+(drag.w/2)*sin+(drag.h/2)*cos;const newCx=pbrX-(newW/2)*cos+(newH/2)*sin,newCy=pbrY-(newW/2)*sin-(newH/2)*cos;t.x=Math.round(Math.max(-300,Math.min(size.width-1,newCx-newW/2)));t.y=Math.round(Math.max(-300,Math.min(size.height-1,newCy-newH/2)));}else{const oldCx=drag.x+drag.w/2,oldCy=drag.y+drag.h/2;const ptlX=oldCx-(drag.w/2)*cos+(drag.h/2)*sin,ptlY=oldCy-(drag.w/2)*sin-(drag.h/2)*cos;const newCx=ptlX+(newW/2)*cos-(newH/2)*sin,newCy=ptlY+(newW/2)*sin+(newH/2)*cos;t.x=Math.round(Math.max(-300,Math.min(size.width-1,newCx-newW/2)));t.y=Math.round(Math.max(-300,Math.min(size.height-1,newCy-newH/2)));}}else if(drag.groupSiblings&&drag.groupSiblings.length>1){const size=C.canvasSize(state);const minX=Math.min(...drag.groupSiblings.map(s=>s.x)),maxX=Math.max(...drag.groupSiblings.map(s=>s.x)),minY=Math.min(...drag.groupSiblings.map(s=>s.y)),maxY=Math.max(...drag.groupSiblings.map(s=>s.y));const cDx=Math.round(Math.max(-300-minX,Math.min(size.width-1-maxX,dx))),cDy=Math.round(Math.max(-300-minY,Math.min(size.height-1-maxY,dy)));for(const s of drag.groupSiblings){s.layer.x=s.x+cDx;s.layer.y=s.y+cDy;}}else{t.x=Math.round(Math.max(-300,Math.min(C.canvasSize(state).width-1,drag.x+dx)));t.y=Math.round(Math.max(-300,Math.min(C.canvasSize(state).height-1,drag.y+dy)));}renderCanvas();};function endDrag(){if(drag?.moved){saveLocal();renderInspector();}drag=null;}$('canvasMount').onpointerup=endDrag;$('canvasMount').onpointercancel=endDrag;$('canvasMount').ondblclick=e=>{const group=e.target.closest('[data-layer]');if(!group)return;select(group.dataset.layer);$('prop-text')?.focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&replacementTarget){replacementTarget=null;toast('Library replacement cancelled.');return;}if(e.key==='Escape'&&backgroundPicker){e.preventDefault();cancelBackgroundPicker();toast('Color sampling cancelled.');return;}if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;const mod=e.ctrlKey||e.metaKey;if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();}else if(mod&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();}else if(['Delete','Backspace'].includes(e.key)){e.preventDefault();remove();}else if(e.key==='Escape')select(null);else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&selectedLayer()&&!selectedLayer().locked){e.preventDefault();commit(()=>{const t=selectedLayer(),step=e.shiftKey?10:1,mx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,my=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,sz=C.canvasSize(state),riders=C.ridersOf(state.layers,t).filter(l=>!l.locked);if(riders.length){for(const l of [t,...riders]){l.x+=mx;l.y+=my;}return;}if(window.__studioMoveChartGroup!==false&&t.componentId){const grp=state.layers.filter(l=>l.componentId===t.componentId&&!l.locked);if(grp.length){const minX=Math.min(...grp.map(l=>l.x)),maxX=Math.max(...grp.map(l=>l.x)),minY=Math.min(...grp.map(l=>l.y)),maxY=Math.max(...grp.map(l=>l.y));const cmx=Math.max(-300-minX,Math.min(sz.width-1-maxX,mx)),cmy=Math.max(-300-minY,Math.min(sz.height-1-maxY,my));for(const l of grp){l.x+=cmx;l.y+=cmy;}}}else{t.x=Math.max(-300,Math.min(sz.width-1,t.x+mx));t.y=Math.max(-300,Math.min(sz.height-1,t.y+my));}});}});
// Company-focused libraries and brand assets.

for(const style of StudioCatalog.backgroundStyles){const o=document.createElement('option');o.value=style;o.textContent=style[0].toUpperCase()+style.slice(1);$('backgroundStyle').append(o);}
$('backgroundStyle').onchange=e=>commit(()=>state.background.style=e.target.value);
$('showBackgroundRibbons').onchange=e=>commit(()=>{const b=state.background;b.visible=e.target.checked;if(b.visible){b.flat=false;if(!b.count)b.count=3;}});
$('removeAllRibbons').onclick=()=>{if(confirm('Remove banner ribbons and hide background ribbons? Undo restores them.')){commit(()=>{C.removeRibbons(state);selected=null;});toast('Ribbons removed. Other content is unchanged.');}};
function addDecoration(type,style){insertLibraryLayer(C.layer(type,{name:style+' '+type,style,x:type==='ribbon'?220:740,y:350,w:type==='ribbon'?650:240,h:type==='ribbon'?135:240,color:type==='ribbon'?state.background.ribbon:'#ffe170',text:type==='ribbon'?'YOUR MESSAGE':'NEW',textColor:type==='ribbon'?'#ffffff':'#112350',size:40,fold:25,curve:8,points:16}));}
if($('text3dGallery')){const text3dPresets={arcade:{text:'ARCADE',font:'Arial Black',size:34,color:'#ffeb3b',text3dColor:'#e91e63',text3dShadow:true,text3dShadowColor:'#000000',text3dDepth:16,text3dAngle:45,text3dStroke:true,text3dStrokeColor:'#111827',text3dStrokeWidth:3,w:720,h:180,name:'3D Arcade text'},extrude:{text:'EXTRUDE',font:'Arial Black',size:34,color:'#ffffff',text3dColor:'#1e40af',text3dShadow:true,text3dShadowColor:'#0f172a',text3dDepth:16,text3dAngle:45,text3dStroke:false,w:720,h:180,name:'3D Extrude text'},layered:{text:'ISOMETRIC',font:'Impact',size:36,color:'#38bdf8',text3dColor:'#0369a1',text3dShadow:true,text3dShadowColor:'#082f49',text3dDepth:20,text3dAngle:60,text3dStroke:false,w:720,h:190,name:'3D Layered text'},neon:{text:'NEON GLOW',font:'Arial Black',size:32,color:'#00ffff',text3dColor:'#d946ef',text3dShadow:true,text3dShadowColor:'#001a33',text3dDepth:14,text3dAngle:45,text3dStroke:false,w:740,h:180,name:'3D Neon text'},shadow:{text:'SHADOW',font:'Georgia',size:34,color:'#0f172a',text3dColor:'#64748b',text3dShadow:true,text3dShadowColor:'#0f172a',text3dDepth:22,text3dAngle:50,text3dStroke:false,w:700,h:180,name:'3D Shadow text'}};for(const style of(StudioCatalog?.text3dStyles||['arcade','extrude','layered','neon','shadow'])){const preset=text3dPresets[style]||text3dPresets.extrude;const b=document.createElement('button');b.className='style-card';const sampleLayer={type:'text',text:preset.text,font:preset.font,weight:900,size:22,color:preset.color,text3d:true,text3dStyle:style,text3dDepth:6,text3dAngle:preset.text3dAngle,text3dColor:preset.text3dColor,text3dShadow:preset.text3dShadow!==false,text3dShadowColor:preset.text3dShadowColor||'#000000',text3dStroke:preset.text3dStroke,text3dStrokeColor:preset.text3dStrokeColor||'#111827',text3dStrokeWidth:preset.text3dStrokeWidth||2,align:'center',w:130,h:65,x:0,y:0,rotation:0,opacity:1};b.innerHTML='<svg viewBox="0 0 130 65" width="100%" height="65" aria-hidden="true"><rect width="130" height="65" rx="6" fill="#0f172a"/>'+(C.drawLayerFlat?C.drawLayerFlat(sampleLayer):'')+'</svg><span>'+style+' 3d</span>';b.onclick=()=>add(C.text3d(preset.text,180,350,68,preset.color,{...preset,text3dStyle:style}));$('text3dGallery').append(b);}}
for(const[type,styles,id]of[['ribbon',StudioCatalog.ribbonStyles,'ribbonGallery'],['sticker',StudioCatalog.stickerStyles,'stickerGallery']])for(const style of styles){const b=document.createElement('button');b.className='style-card';const w=type==='ribbon'?240:130,h=type==='ribbon'?70:130;b.innerHTML='<svg viewBox="-12 -12 '+(w+24)+' '+(h+35)+'" aria-hidden="true">'+StudioCatalog.decoration({type,style,w,h,color:type==='ribbon'?'#315af5':'#ffe170',text:'',shadow:false,points:16,fold:20})+'</svg><span>'+style.replaceAll('-',' ')+'</span>';b.onclick=()=>addDecoration(type,style);$(id).append(b);}
for(const[kind,label]of[['announcement','Company announcement'],['feature','Feature spotlight'],['hiring','Hiring post'],['event','Event invitation'],['quote','Team perspective'],['diwali','Diwali celebration']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{if(confirm('Open this template? Current edits can be restored with Undo.'))replaceProject(C.companyTemplate(kind,window.STUDIO_ASSETS));};$('companyTemplates').append(b);}
let savedBrand=[];try{savedBrand=JSON.parse(localStorage.getItem('doom-studio-brand')||'[]');savedBrand=savedBrand.filter(x=>typeof x.name==='string'&&/^data:image\/(png|jpeg|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(x.src)).slice(0,30);}catch(e){savedBrand=[];}
let hiddenBrand=[];try{hiddenBrand=JSON.parse(localStorage.getItem('doom-studio-brand-hidden')||'[]');if(!Array.isArray(hiddenBrand))hiddenBrand=[];}catch(e){hiddenBrand=[];}
let analyzedAssets=[],analyzedLibraryUnavailable=false;try{const saved=JSON.parse(localStorage.getItem('doom-studio-analyzed-assets')||'[]');if(!Array.isArray(saved)||saved.length>20||!saved.every(x=>x&&typeof x.name==='string'&&['artwork','shape','sticker'].includes(x.category)&&typeof x.src==='string'&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(x.src)&&(x.type===undefined||(x.type==='vector-shape'&&x.category==='shape'&&/^#[a-f0-9]{6}$/i.test(x.color)&&StudioShapes.validMask(x)))))throw Error('Unsupported component library');analyzedAssets=saved;}catch(e){analyzedLibraryUnavailable=true;}
function renderAnalyzedLibrary(){const containers={artwork:$('analyzedArtworkGallery'),shape:$('userShapeGallery'),sticker:$('userStickerGallery')};for(const el of Object.values(containers))el.replaceChildren();for(const asset of analyzedAssets){const wrap=document.createElement('div'),b=document.createElement('button'),im=document.createElement('img'),label=document.createElement('span'),removeButton=document.createElement('button');b.className=asset.category==='artwork'?'brand-asset':'style-card';im.src=asset.src;im.alt=asset.name;label.textContent=asset.name;b.append(im,label);b.onclick=async()=>{try{const source=await loadImage(asset.src),w=Math.min(350,source.naturalWidth),h=w*source.naturalHeight/source.naturalWidth;if(asset.type==='vector-shape')insertLibraryLayer(C.layer('shape',{name:asset.name,shape:'custom-mask',color:asset.color,previewSrc:asset.src,maskWidth:asset.maskWidth,maskHeight:asset.maskHeight,runs:asset.runs,x:100,y:150,w,h}));else insertLibraryLayer(C.layer('image',{name:asset.name,src:asset.src,x:100,y:150,w,h}));}catch(e){toast('This image could not be loaded.');}};removeButton.textContent='Remove';removeButton.setAttribute('aria-label','Remove '+asset.name+' from library');removeButton.onclick=()=>{const next=analyzedAssets.filter(item=>item!==asset);try{localStorage.setItem('doom-studio-analyzed-assets',JSON.stringify(next));analyzedAssets=next;renderAnalyzedLibrary();}catch(e){toast('Could not update the library.');}};wrap.append(b,removeButton);containers[asset.category].append(wrap);}}
function storeAnalyzedAsset(name,src,category){if(analyzedLibraryUnavailable)return false;if(!['artwork','shape','sticker'].includes(category))category='artwork';if(analyzedAssets.some(a=>a.src===src&&a.category===category))return true;if(analyzedAssets.length>=20)return false;const next=[...analyzedAssets,{name:name.slice(0,100),src,category}];try{localStorage.setItem('doom-studio-analyzed-assets',JSON.stringify(next));analyzedAssets=next;renderAnalyzedLibrary();return true;}catch(e){return false;}}
function storeCustomShape(name,part){if(analyzedLibraryUnavailable||!StudioShapes.validMask(part)||!/^#[a-f0-9]{6}$/i.test(part.color))return false;const src='data:image/png;base64,'+part.src;if(analyzedAssets.some(a=>a.type==='vector-shape'&&a.src===src))return true;if(analyzedAssets.length>=20)return false;const asset={type:'vector-shape',name:name.slice(0,100),category:'shape',src,color:part.color,maskWidth:part.maskWidth,maskHeight:part.maskHeight,runs:part.runs};const next=[...analyzedAssets,asset];try{localStorage.setItem('doom-studio-analyzed-assets',JSON.stringify(next));analyzedAssets=next;renderAnalyzedLibrary();return true;}catch(e){return false;}}
let chartBuilder=null,currentUser=null,authToken=null,isRegisterMode=false,syncTimer=null,loginKind='brand';
try{if(localStorage.getItem('doom_login_kind')==='person')loginKind='person';}catch(_){}
try{authToken=localStorage.getItem('doom_auth_token')||null;}catch(_){}
try{currentUser=JSON.parse(localStorage.getItem('doom_auth_user')||'null');}catch(_){}

function syncToCloud(immediate=false){
  if(!currentUser||!authToken){
    updateSaveStatus('offline','Saved on this computer','Saved locally. Sign in to sync with database.');
    return;
  }
  updateSaveStatus('saving','● Saving…','Uploading progress to database…');
  clearTimeout(syncTimer);
  const doSave=async()=>{
    try{
      const response=await fetch(studioApiUrl('/user/save'),{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+authToken},
        body:JSON.stringify({token:authToken,project:state,brandAssets:savedBrand})
      });
      if(response.ok){
        const data=await response.json();
        const eng=data.dbEngine==='postgresql'?'PostgreSQL':'Database';
        const now=new Date();
        const timeStr=[now.getHours(),now.getMinutes(),now.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
        lastSavedTime=timeStr;
        updateSaveStatus('saved','✓ Saved to '+eng+' at '+timeStr,'All changes stored in '+eng+'. Click to view version history.');
      }else{
        updateSaveStatus('failed','⚠ Sync Failed (Click to retry)','Database save failed ('+response.status+'). Click to retry.');
      }
    }catch(err){
      updateSaveStatus('failed','⚠ Sync Failed (Click to retry)','Network offline or database server unreachable. Click to retry.');
    }
  };
  if(immediate)doSave();
  else syncTimer=setTimeout(doSave,800);
}

async function openVersionHistoryDialog(){
  const dialog=$('versionHistoryDialog');if(!dialog)return;
  const list=$('versionListContainer'),dbStatus=$('versionDbStatus');
  if(list)list.innerHTML='<p class="hint">Loading saved versions…</p>';
  dialog.showModal();
  if(!currentUser||!authToken){
    if(list)list.innerHTML='<p class="hint">Sign in to browse and restore database checkpoints.</p>';
    if(dbStatus)dbStatus.textContent='Offline mode (Local storage)';
    return;
  }
  try{
    const res=await fetch(studioApiUrl('/user/versions'),{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+authToken},
      body:JSON.stringify({token:authToken})
    });
    if(!res.ok)throw Error('HTTP '+res.status);
    const data=await res.json();
    if(dbStatus)dbStatus.textContent='Database: '+(data.dbEngine==='postgresql'?'PostgreSQL':'SQLite')+' · '+currentUser.email;
    const versions=data.versions||[];
    if(!versions.length){
      if(list)list.innerHTML='<p class="hint">No historical checkpoints yet. Click "＋ Save Checkpoint Now" below.</p>';
      return;
    }
    if(list){
      list.replaceChildren();
      for(const v of versions){
        const row=document.createElement('div');row.className='version-item';
        const info=document.createElement('div');info.className='version-info';
        info.innerHTML=`<strong>${esc(v.versionLabel||'Checkpoint')}</strong><small>${esc(v.createdAt)} · ${v.layerCount} layer${v.layerCount===1?'':'s'}</small>`;
        const btn=document.createElement('button');btn.type='button';btn.className='primary';btn.textContent='Restore';
        btn.onclick=async()=>{
          if(!confirm(`Restore "${v.versionLabel}"? Current edits can still be undone.`))return;
          try{
            const r=await fetch(studioApiUrl('/user/restore-version'),{
              method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+authToken},
              body:JSON.stringify({token:authToken,versionId:v.id})
            });
            if(!r.ok)throw Error('Restore failed');
            const d=await r.json();
            replaceProject(C.validate(d.project));
            dialog.close();
            toast('Restored checkpoint: '+v.versionLabel);
          }catch(e){toast('Could not restore checkpoint: '+e.message);}
        };
        row.append(info,btn);
        list.append(row);
      }
    }
  }catch(err){
    if(list)list.innerHTML=`<p class="hint" style="color:#ef4444;">Error loading checkpoints: ${esc(err.message)}</p>`;
  }
}

const addEv=(el,evt,fn)=>{if(!el)return;if(el.addEventListener)el.addEventListener(evt,fn);else el['on'+evt]=fn;};

if($('closeVersionHistory'))$('closeVersionHistory').onclick=()=>$('versionHistoryDialog')?.close();
if($('closeVersionHistoryBtn'))$('closeVersionHistoryBtn').onclick=()=>$('versionHistoryDialog')?.close();
if($('createManualVersionBtn'))$('createManualVersionBtn').onclick=async()=>{
  if(!currentUser||!authToken)return toast('Sign in to create database checkpoints.');
  const label=prompt('Label for this checkpoint:',(state.name||'Poster')+' - '+new Date().toLocaleTimeString());
  if(!label)return;
  try{
    const res=await fetch(studioApiUrl('/user/create-version'),{
      method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+authToken},
      body:JSON.stringify({token:authToken,label,project:state})
    });
    if(res.ok){toast('Checkpoint created.');openVersionHistoryDialog();}
  }catch(e){toast('Could not create checkpoint.');}
};

let pendingReviewData=null;

// One part of a version 2 import. Its box is where the typed words or the drawn shape go; its own pixels lie on top
// until somebody changes the words, the font or the colour.
// Lines set under each other share a left edge, a middle or a right edge; the one they share is the one to keep when words change.
function lineAlignment(part,result){
 if(part.rotation)return 'left';
 const a=part.ink,near=result.components.filter(p=>p!==part&&p.kind==='text'&&!p.rotation&&Math.max(p.ink.y-a.y-a.h,a.y-p.ink.y-p.ink.h)<1.5*Math.max(a.h,p.ink.h)&&p.ink.x<a.x+a.w&&p.ink.x+p.ink.w>a.x&&Math.abs(p.ink.w-a.w)>.5*a.h);
 const slack=Math.max(3,.18*a.h),same=f=>near.some(p=>Math.abs(f(p.ink)-f(a))<slack);
 if(same(b=>b.x))return 'left';
 if(same(b=>b.x+b.w/2)||Math.abs(a.x+a.w/2-result.width/2)<.012*result.width)return 'center';
 return same(b=>b.x+b.w)?'right':'left';
}
function placeImportedPart(data,part,choice){
 const k=data.w/data.result.width,at=v=>({x:data.x+v.x*k,y:data.y+v.y*k,w:v.w*k,h:v.h*k}),src='data:image/png;base64,'+part.src;
 if(choice==='bitmap'){state.layers.push(C.layer('image',{name:part.name||'Picture',src,...at(part.ink),shadow:false}));return;}
 const box=at(part),ink=at(part.ink),turn=part.rotation||0;
 const preview=part.exact?{}:{previewSrc:src,previewBox:{x:(ink.x-box.x)/box.w,y:(ink.y-box.y)/box.h,w:ink.w/box.w,h:ink.h/box.h,turn:-turn}};
 if(part.kind==='text'){
  const words=String(part.text||part.name).slice(0,5000);
  state.layers.push(C.text(words,box.x,box.y,Math.max(4,Math.min(900,Math.round(part.size*k*10)/10)),part.color,{name:words.slice(0,60),w:box.w,h:box.h,rotation:turn,font:C.fonts.includes(part.font)?part.font:'Segoe UI',weight:part.weight||400,italic:!!part.italic,align:lineAlignment(part,data.result),fitText:true,backgroundEnabled:false,shadow:false,analysisVersion:2,...preview}));
 }else state.layers.push(C.layer('shape',{name:part.name||'Shape',shape:part.shape,color:part.color,...box,shadow:false,...(part.radius===undefined?{}:{radius:part.radius*k}),...(part.stroke?{stroke:part.stroke,strokeWidth:Math.min(30,part.strokeWidth*k)}:{}),...preview}));
}

function commitAnalysisLayers(data,choices={},retainOriginal=true){
 if(data.targetProject&&data.targetProject!==state)return toast('The canvas changed. Upload the image again on the current canvas.');
 commit(()=>{
  if(data.canvas)state.canvas=data.canvas;
  data.firstLayer=state.layers.length;
  if(retainOriginal){
   state.layers.push(C.layer('image',{name:data.file.name+' — original reference',src:data.src,x:data.x,y:data.y,w:data.w,h:data.h,visible:false,locked:true}));
  }
  const bgChoice=choices['background']||'reconstructed';
  if(bgChoice==='reconstructed'){
   state.layers.push(data.backgroundInfo?C.layer('shape',{name:'Clean background',shape:'rectangle',role:'background',x:data.x,y:data.y,w:data.w,h:data.h,locked:true,color:data.backgroundInfo.color,backgroundCorners:data.backgroundInfo.corners,backgroundMode:data.backgroundInfo.mode,shadow:false}):C.layer('image',{name:data.result.version===2?'Background':'Reconstructed background',src:'data:image/png;base64,'+data.result.background,x:data.x,y:data.y,w:data.w,h:data.h,locked:true,role:'background'}));
   if(data.backgroundInfo?.color)state.background.color=data.backgroundInfo.color;
   state.background.count=0;state.background.visible=false;state.background.flat=true;
  }else if(bgChoice==='original'){
   state.layers.push(C.layer('image',{name:'Original background',src:data.src,x:data.x,y:data.y,w:data.w,h:data.h,locked:true,role:'background'}));
  }

  data.parts.forEach((part,i)=>{
   const choice=choices[i]||(part.kind==='text'||part.kind==='shape'?'vector':'bitmap');
   if(choice==='exclude')return;
   const px=data.x+part.x/data.result.width*data.w,py=data.y+part.y/data.result.height*data.h,pw=part.w/data.result.width*data.w,ph=part.h/data.result.height*data.h;
   if(part.ink){placeImportedPart(data,part,choice);return;}
   if(choice==='bitmap'){
    state.layers.push(C.layer('image',{name:'Detected '+(part.name||'region'),src:'data:image/png;base64,'+part.src,x:px,y:py,w:pw,h:ph,shadow:false,...(part.role?{role:part.role}:{})}));
   }else if(part.kind==='text'){
    const val=(typeof part.text==='string'?part.text:part.name).slice(0,5000),col=/^#[a-f0-9]{6}$/i.test(part.color||'')?part.color:'#111111';
    const sz=Math.round(Math.max(10,Math.min(180,ph*.88)));
    const styling=data.textMatches?.get(part)||determineTextFont(val,pw,ph,sz,col);
    state.layers.push(C.text(val,px,py,sz,col,{name:'Detected text: '+val.slice(0,50),w:Math.max(1,pw),h:Math.max(1,ph),font:styling.font,weight:styling.weight,italic:!!styling.italic,color:styling.color||col,fontMatchConfidence:styling.confidence,fitText:true,backgroundEnabled:false,shadow:false,analysisVersion:2,...(data.backgroundInfo?{}:{previewSrc:'data:image/png;base64,'+part.src})}));
   }else if(part.kind==='shape'){
    state.layers.push(C.layer('shape',{name:'Detected '+(part.shape==='custom-mask'?'custom shape':part.shape),shape:part.shape,color:part.color,...(data.backgroundInfo||part.shape!=='custom-mask'?{}:{previewSrc:'data:image/png;base64,'+part.src}),...(part.role?{role:part.role}:{}),shadow:false,x:px,y:py,w:pw,h:ph,insetLeft:part.insetLeft,insetRight:part.insetRight,insetTop:part.insetTop,insetBottom:part.insetBottom,...(part.shape==='custom-mask'?{maskWidth:part.maskWidth,maskHeight:part.maskHeight,runs:part.runs}:{})}));
   }else{
    state.layers.push(C.layer('image',{name:(data.result.version===2?'':'Detected ')+(part.name||'image'),src:'data:image/png;base64,'+part.src,x:px,y:py,w:pw,h:ph,brand:part.brand||'',shadow:false,...(part.role?{role:part.role}:{})}));
   }
  });

  if(data.result.version===2){
   // the parts arrive back to front, which is the order that gives the picture
   const made=new Set(state.layers.slice(data.firstLayer)),behind=t=>t.role==='background'||t.visible===false&&/original reference/i.test(t.name||'');
   state.layers=[...state.layers.filter(t=>behind(t)),...state.layers.filter(t=>!behind(t)&&!made.has(t)),...state.layers.filter(t=>!behind(t)&&made.has(t))];
   selected=null;return;
  }
  const rank=t=>t.visible===false&&/original reference/i.test(t.name||'')?-1:t.role==='background'||/reconstructed background/i.test(t.name||'')?0:t.type==='shape'||t.type==='ribbon'||t.role==='ribbon'?1:t.type==='image'?2:3;
  state.layers.sort((a,b)=>rank(a)-rank(b));selected=null;
 });
 document.querySelector('[data-tab="layers"]')?.click();
 toast(retainOriginal?'Layers added. The original is kept, hidden, in Layers.':'Layers added.');
}

function openAnalysisReviewDialog(data){
 pendingReviewData=data;
 const dialog=$('analysisReviewDialog');
 if(!dialog){commitAnalysisLayers(data);return;}
 $('reviewOriginalImg').src=data.src;
 const canvas=$('reviewReconstructedCanvas');
 if(canvas&&canvas.getContext){
  const ctx=canvas.getContext('2d');canvas.width=1000;canvas.height=Math.max(1,Math.round(1000*data.result.height/data.result.width));
  const k=1000/data.result.width,pieces=[{src:data.result.background,x:0,y:0,w:data.result.width,h:data.result.height},...data.parts.filter(p=>p.src).map(p=>({src:p.src,...(p.ink||{x:p.x,y:p.y,w:p.w,h:p.h})}))];
  ctx.clearRect(0,0,canvas.width,canvas.height);
  Promise.all(pieces.map(p=>loadImage('data:image/png;base64,'+p.src).catch(()=>null))).then(images=>images.forEach((im,i)=>{const p=pieces[i];if(im&&pendingReviewData===data)ctx.drawImage(im,p.x*k,p.y*k,p.w*k,p.h*k);}));
 }
 const tbody=$('analysisRegionTableBody');
 if(tbody){
  tbody.replaceChildren();
  const texts=data.parts.filter(p=>p.kind==='text').length,cards=data.parts.filter(p=>p.kind==='shape').length,pictures=data.parts.length-texts-cards;
  const count=(n,one,many)=>n+' '+(n===1?one:many);
  if($('analysisReviewCount'))$('analysisReviewCount').textContent='Found '+count(texts,'line of text','lines of text')+', '+count(cards,'card','cards')+' and '+count(pictures,'picture','pictures')+'.';
  const row=(thumb,middle,options,data)=>{
   const tr=document.createElement('tr'),a=document.createElement('td'),b=document.createElement('td'),c=document.createElement('td'),select=document.createElement('select');
   if(thumb){const im=document.createElement('img');im.src='data:image/png;base64,'+thumb;im.alt='';im.loading='lazy';a.append(im);}a.className='region-thumb';
   b.append(middle);select.className='region-apply-select';select.setAttribute?.('aria-label','What to do with this part');
   for(const [value,label] of options){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
   select.value=options[0][0];Object.assign(select.dataset,data);c.append(select);tr.append(a,b,c);tbody.append(tr);return tr;
  };
  const words=value=>{const el=document.createElement('span');el.textContent=value;return el;};
  const doubt=p=>p.kind!=='text'?3:(p.confidence??1)<.8?0:1;
  const order=data.parts.map((part,i)=>({part,i})).sort((p,q)=>doubt(p.part)-doubt(q.part));
  for(const {part,i} of order.filter(o=>o.part.kind==='text')){
   const input=document.createElement('input');input.type='text';input.value=typeof part.text==='string'?part.text:part.name;input.className='region-words';input.setAttribute?.('aria-label','Words in the picture');
   // correcting a misread word changes what the layer says, not how it looks
   input.oninput=()=>{if(input.value.trim())part.text=input.value;};
   const tr=row(part.src,input,[['vector','Text'],['bitmap','Picture'],['exclude','Leave out']],{index:i});if(doubt(part)===0)tr.className='region-check';
  }
  row(data.result.background,words('Background'),[['reconstructed','Without the layers'],['original','The original image'],['exclude','Leave out']],{region:'background'});
  for(const {part,i} of order.filter(o=>o.part.kind!=='text'))row(part.src,words(part.name||'Picture'),part.kind==='shape'?[['vector','Shape'],['bitmap','Picture'],['exclude','Leave out']]:[['bitmap','Picture'],['exclude','Leave out']],{index:i});
 }
 dialog.showModal();
}

if($('viewSplitBtn'))$('viewSplitBtn').onclick=()=>{
 $('paneOriginal').style.display='';$('paneReconstructed').style.display='';
 $('viewSplitBtn')?.classList.add('active');$('viewOriginalBtn')?.classList.remove('active');$('viewReconstructedBtn')?.classList.remove('active');
};
if($('viewOriginalBtn'))$('viewOriginalBtn').onclick=()=>{
 $('paneOriginal').style.display='';$('paneReconstructed').style.display='none';
 $('viewSplitBtn')?.classList.remove('active');$('viewOriginalBtn')?.classList.add('active');$('viewReconstructedBtn')?.classList.remove('active');
};
if($('viewReconstructedBtn'))$('viewReconstructedBtn').onclick=()=>{
 $('paneOriginal').style.display='none';$('paneReconstructed').style.display='';
 $('viewSplitBtn')?.classList.remove('active');$('viewOriginalBtn')?.classList.remove('active');$('viewReconstructedBtn')?.classList.add('active');
};
if($('closeAnalysisReview'))$('closeAnalysisReview').onclick=()=>$('analysisReviewDialog')?.close();
if($('cancelAnalysisReview'))$('cancelAnalysisReview').onclick=()=>$('analysisReviewDialog')?.close();
if($('keepOriginalOnlyBtn'))$('keepOriginalOnlyBtn').onclick=()=>{
 if(!pendingReviewData)return;
 const d=pendingReviewData;
 if(d.targetProject&&d.targetProject!==state)return toast('The canvas changed. Upload the image again on the current canvas.');
 commit(()=>{
  if(d.canvas)state.canvas=d.canvas;
  state.layers.push(C.layer('image',{name:d.file.name+' — original artwork',src:d.src,x:d.x,y:d.y,w:d.w,h:d.h,locked:false,visible:true}));
  selected=state.layers.at(-1).id;
 });
 $('analysisReviewDialog')?.close();
 toast('Image added as one picture.');
};
if($('applyAnalysisReview'))$('applyAnalysisReview').onclick=()=>{
 if(!pendingReviewData)return;
 const choices={};
 document.querySelectorAll('.region-apply-select').forEach(sel=>{
  if(sel.dataset.region)choices[sel.dataset.region]=sel.value;
  else if(sel.dataset.index!=null)choices[+sel.dataset.index]=sel.value;
 });
 const retainOriginal=$('reviewRetainOriginal')?$('reviewRetainOriginal').checked:true;
 commitAnalysisLayers(pendingReviewData,choices,retainOriginal);
 $('analysisReviewDialog')?.close();
};

let activeCutoutLayer=null,brushMode='erase',brushShape='round',brushSize=24,brushFeather=4,triangleAngle=0,triangleApex=60,cutoutSourceImg=null;
let cutoutTool='brush',pointInputMode='click',cutoutPoints=[],isContinuousTracing=false,currentRubberbandX=null,currentRubberbandY=null,cutoutHistory=[];

function getTriangleVertices(angleDeg, apexDeg, rad){
 const apexRad=Math.max(15,Math.min(130,apexDeg||60))*(Math.PI/180);
 const rotRad=(angleDeg||0)*(Math.PI/180);
 const h0=1.8*rad;
 const w0=h0*Math.tan(apexRad/2);
 const s=w0>1.8*rad?(1.8*rad)/w0:1;
 const h=h0*s;
 const wHalf=w0*s;
 const h1=(2/3)*h;
 const h2=(1/3)*h;
 const cos=Math.cos(rotRad);
 const sin=Math.sin(rotRad);
 const local=[
  {x:0,y:-h1},
  {x:wHalf,y:h2},
  {x:-wHalf,y:h2}
 ];
 return local.map(pt=>({
  x:pt.x*cos-pt.y*sin,
  y:pt.x*sin+pt.y*cos
 }));
}

function drawCutoutShapePath(context, shape, x, y, rad){
 context.beginPath();
 if(shape==='round'){
  context.arc(x,y,rad,0,Math.PI*2);
 }else if(shape==='square'){
  context.rect(x-rad,y-rad,rad*2,rad*2);
 }else if(shape==='triangle'){
  const pts=getTriangleVertices(triangleAngle,triangleApex,rad);
  context.moveTo(x+pts[0].x,y+pts[0].y);
  context.lineTo(x+pts[1].x,y+pts[1].y);
  context.lineTo(x+pts[2].x,y+pts[2].y);
  context.closePath();
 }else if(shape==='diamond'){
  context.moveTo(x,y-rad);
  context.lineTo(x+rad,y);
  context.lineTo(x,y+rad);
  context.lineTo(x-rad,y);
  context.closePath();
 }else if(shape==='cross'){
  const arm=rad*0.36;
  context.moveTo(x-arm,y-rad);
  context.lineTo(x+arm,y-rad);
  context.lineTo(x+arm,y-arm);
  context.lineTo(x+rad,y-arm);
  context.lineTo(x+rad,y+arm);
  context.lineTo(x+arm,y+arm);
  context.lineTo(x+arm,y+rad);
  context.lineTo(x-arm,y+rad);
  context.lineTo(x-arm,y+arm);
  context.lineTo(x-rad,y+arm);
  context.lineTo(x-rad,y-arm);
  context.lineTo(x-arm,y-arm);
  context.closePath();
 }else{
  context.arc(x,y,rad,0,Math.PI*2);
 }
}

function renderBrushCursorSvg(shape, size, feather){
 const featherRatio=size>0?Math.min(0.9,Math.max(0,feather/(size/2))):0;
 let mainPath='',featherPath='',centerDot='<circle cx="50" cy="50" r="1.5" class="cursor-center-dot"/>';
 if(shape==='round'){
  mainPath='<circle cx="50" cy="50" r="48" class="cursor-main-path"/>';
  if(featherRatio>0.05){
   const innerR=Math.max(4,48*(1-featherRatio));
   featherPath=`<circle cx="50" cy="50" r="${innerR.toFixed(1)}" class="cursor-feather-path"/>`;
  }
 }else if(shape==='square'){
  mainPath='<rect x="2" y="2" width="96" height="96" class="cursor-main-path"/>';
  if(featherRatio>0.05){
   const inset=Math.min(46,48*featherRatio);
   featherPath=`<rect x="${(2+inset).toFixed(1)}" y="${(2+inset).toFixed(1)}" width="${(96-2*inset).toFixed(1)}" height="${(96-2*inset).toFixed(1)}" class="cursor-feather-path"/>`;
  }
 }else if(shape==='triangle'){
  const pts=getTriangleVertices(triangleAngle,triangleApex,48);
  const p1x=(50+pts[0].x).toFixed(1),p1y=(50+pts[0].y).toFixed(1);
  const p2x=(50+pts[1].x).toFixed(1),p2y=(50+pts[1].y).toFixed(1);
  const p3x=(50+pts[2].x).toFixed(1),p3y=(50+pts[2].y).toFixed(1);
  mainPath=`<polygon points="${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}" class="cursor-main-path"/>`;
  centerDot='<circle cx="50" cy="50" r="1.5" class="cursor-center-dot"/>';
  if(featherRatio>0.05){
   const f=1-featherRatio;
   const fp1x=(50+pts[0].x*f).toFixed(1),fp1y=(50+pts[0].y*f).toFixed(1);
   const fp2x=(50+pts[1].x*f).toFixed(1),fp2y=(50+pts[1].y*f).toFixed(1);
   const fp3x=(50+pts[2].x*f).toFixed(1),fp3y=(50+pts[2].y*f).toFixed(1);
   featherPath=`<polygon points="${fp1x},${fp1y} ${fp2x},${fp2y} ${fp3x},${fp3y}" class="cursor-feather-path"/>`;
  }
 }else if(shape==='diamond'){
  mainPath='<polygon points="50,2 98,50 50,98 2,50" class="cursor-main-path"/>';
  if(featherRatio>0.05){
   const f=1-featherRatio;
   featherPath=`<polygon points="50,${(50-48*f).toFixed(1)} ${(50+48*f).toFixed(1)},50 50,${(50+48*f).toFixed(1)} ${(50-48*f).toFixed(1)},50" class="cursor-feather-path"/>`;
  }
 }else if(shape==='cross'){
  mainPath='<path d="M 36,2 H 64 V 36 H 98 V 64 H 64 V 98 H 36 V 64 H 2 V 36 H 36 Z" class="cursor-main-path"/>';
  if(featherRatio>0.05){
   const f=1-featherRatio*0.7;
   const hArm=(14*f).toFixed(1),span=(48*f).toFixed(1);
   featherPath=`<path d="M ${(50-hArm)},${(50-span)} H ${(50+hArm)} V ${(50-hArm)} H ${(50+span)} V ${(50+hArm)} H ${(50+hArm)} V ${(50+span)} H ${(50-hArm)} V ${(50+hArm)} H ${(50-span)} V ${(50-hArm)} H ${(50-hArm)} Z" class="cursor-feather-path"/>`;
  }
 }else{
  mainPath='<circle cx="50" cy="50" r="48" class="cursor-main-path"/>';
 }
 return `<svg viewBox="0 0 100 100" class="cutout-cursor-svg">${mainPath}${featherPath}${centerDot}</svg>`;
}

function updateTriangleControlsVisibility(){
 const panel=$('triangleAngleControls');
 if(!panel)return;
 const show=(brushShape==='triangle');
 panel.style.display=show?'flex':'none';
 if($('triangleAngleSlider'))$('triangleAngleSlider').value=triangleAngle;
 if($('triangleAngleVal'))$('triangleAngleVal').textContent=triangleAngle+'°';
 if($('triangleApexSlider'))$('triangleApexSlider').value=triangleApex;
 if($('triangleApexVal'))$('triangleApexVal').textContent=triangleApex+'°';
 if(typeof document!=='undefined'&&document.querySelectorAll){
  document.querySelectorAll('[data-triangle-angle]').forEach(btn=>{
   btn.classList?.toggle?.('active',+btn.dataset.triangleAngle===triangleAngle);
  });
 }
}

let lastCursorClientX=null,lastCursorClientY=null;
function updateBrushCursor(e){
 const cursor=$('cutoutBrushCursor'),stage=$('brushCanvasStage'),canvas=$('cutoutPaintCanvas');
 if(!cursor||!stage||!canvas)return;
 if(e&&e.clientX!=null&&e.clientY!=null){lastCursorClientX=e.clientX;lastCursorClientY=e.clientY;}
 if(lastCursorClientX===null||lastCursorClientY===null)return;
 const canvasRect=canvas.getBoundingClientRect?canvas.getBoundingClientRect():{left:0,top:0,width:400,height:400,right:400,bottom:400};
 const stageRect=stage.getBoundingClientRect?stage.getBoundingClientRect():{left:0,top:0,width:400,height:400};
 const isInside=(
  lastCursorClientX>=canvasRect.left &&
  lastCursorClientX<=(canvasRect.right||(canvasRect.left+canvasRect.width)) &&
  lastCursorClientY>=canvasRect.top &&
  lastCursorClientY<=(canvasRect.bottom||(canvasRect.top+canvasRect.height))
 );
 if(!isInside){
  cursor.style.display='none';
  cursor.classList?.remove?.('visible');
  return;
 }
 const scale=(canvas.width>0&&canvasRect.width>0)?(canvasRect.width/canvas.width):1;
 const displaySize=Math.max(8,brushSize*scale);
 cursor.style.width=displaySize+'px';
 cursor.style.height=displaySize+'px';
 cursor.style.left=(lastCursorClientX-stageRect.left)+'px';
 cursor.style.top=(lastCursorClientY-stageRect.top)+'px';
 if(cutoutTool==='points'){
  cursor.innerHTML='<svg viewBox="0 0 40 40" class="cutout-cursor-svg"><line x1="20" y1="4" x2="20" y2="36" stroke="#00e5ff" stroke-width="1.8"/><line x1="4" y1="20" x2="36" y2="20" stroke="#00e5ff" stroke-width="1.8"/><circle cx="20" cy="20" r="3.5" fill="#00e5ff" stroke="#050d1a" stroke-width="1"/></svg>';
  cursor.style.width='28px';
  cursor.style.height='28px';
 }else{
  cursor.innerHTML=renderBrushCursorSvg(brushShape,brushSize,brushFeather);
 }
 cursor.style.display='block';
 cursor.classList?.add?.('visible');
}

function openCutoutRefineDialog(layer){
 if(!layer||layer.type!=='image'||!layer.src)return;
 activeCutoutLayer=layer;
 const dialog=$('cutoutBrushDialog');if(!dialog)return;
 const canvas=$('cutoutPaintCanvas');if(!canvas)return;
 const ctx=canvas.getContext('2d');
 const im=new Image();
 im.crossOrigin='anonymous';
 im.onload=()=>{
  canvas.width=im.naturalWidth||layer.w||600;
  canvas.height=im.naturalHeight||layer.h||600;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(im,0,0,canvas.width,canvas.height);
  cutoutSourceImg=im;
  cutoutPoints=[];
  cutoutHistory=[];
  currentRubberbandX=null;
  currentRubberbandY=null;
  dialog.showModal();
  updateTriangleControlsVisibility();
  if(typeof updatePointBadge==='function')updatePointBadge();
  if(typeof renderPointsOverlay==='function')renderPointsOverlay();
  setTimeout(updateBrushCursor,50);
 };
 im.src=layer.src;
}

(()=>{
 const canvas=$('cutoutPaintCanvas'),stage=$('brushCanvasStage');
 if(!canvas||!canvas.getContext)return;
 const ctx=canvas.getContext('2d');
 let painting=false;
 let lastPaintX=null,lastPaintY=null;

 function pushCutoutUndoState(){
  if(!canvas||!canvas.toDataURL)return;
  try{
   cutoutHistory.push(canvas.toDataURL('image/png'));
   if(cutoutHistory.length>25)cutoutHistory.shift();
  }catch(_){}
 }

 function undoCutoutAction(){
  if(!canvas||!cutoutHistory.length)return toast('Nothing to undo in this cutout session.');
  const prevSrc=cutoutHistory.pop();
  const img=new Image();
  img.crossOrigin='anonymous';
  img.onload=()=>{
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(img,0,0);
  };
  img.src=prevSrc;
  toast('Last cutout stroke / cut undone.');
 }

 function updatePointBadge(){
  const badge=$('cutoutPointBadge');
  if(badge)badge.textContent=cutoutPoints.length+' point'+(cutoutPoints.length===1?'':'s');
 }

 function renderPointsOverlay(){
  const overlay=$('cutoutPointsOverlay');
  if(!overlay||!canvas||!stage)return;

  const canvasRect=canvas.getBoundingClientRect?canvas.getBoundingClientRect():{left:0,top:0,width:canvas.width||600,height:canvas.height||600};
  const stageRect=stage.getBoundingClientRect?stage.getBoundingClientRect():{left:0,top:0,width:600,height:600};

  overlay.setAttribute?.('viewBox',`0 0 ${canvas.width||600} ${canvas.height||600}`);
  overlay.style.left=(canvasRect.left-stageRect.left)+'px';
  overlay.style.top=(canvasRect.top-stageRect.top)+'px';
  overlay.style.width=(canvasRect.width||600)+'px';
  overlay.style.height=(canvasRect.height||600)+'px';

  if(cutoutTool!=='points'||!cutoutPoints.length){
   overlay.innerHTML='';
   return;
  }

  const ptsStr=cutoutPoints.map(p=>`${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  let html='';

  if(cutoutPoints.length>=3){
   const fillCol=brushMode==='erase'?'rgba(239,68,68,0.25)':'rgba(16,185,129,0.25)';
   html+=`<polygon points="${ptsStr}" fill="${fillCol}" stroke="none" />`;
  }

  html+=`<polyline points="${ptsStr}" fill="none" stroke="#00e5ff" stroke-width="2.5" stroke-dasharray="6 3" class="cutout-guide-line" />`;

  if(currentRubberbandX!==null&&currentRubberbandY!==null&&cutoutPoints.length>0){
   const last=cutoutPoints[cutoutPoints.length-1];
   html+=`<line x1="${last.x.toFixed(1)}" y1="${last.y.toFixed(1)}" x2="${currentRubberbandX.toFixed(1)}" y2="${currentRubberbandY.toFixed(1)}" stroke="#ff914d" stroke-width="2" stroke-dasharray="3 3" />`;
   if(cutoutPoints.length>=3){
    const p0=cutoutPoints[0];
    html+=`<line x1="${currentRubberbandX.toFixed(1)}" y1="${currentRubberbandY.toFixed(1)}" x2="${p0.x.toFixed(1)}" y2="${p0.y.toFixed(1)}" stroke="rgba(0,229,255,0.4)" stroke-width="1.5" stroke-dasharray="2 4" />`;
   }
  }

  cutoutPoints.forEach((p,idx)=>{
   const isStart=(idx===0);
   const r=isStart?6:4;
   const fill=isStart?'#10b981':'#00e5ff';
   html+=`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#050d1a" stroke-width="1.8" class="cutout-point-dot" />`;
   if(isStart){
    html+=`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="10" fill="none" stroke="#10b981" stroke-width="1.5" stroke-dasharray="2 2" opacity="0.85" />`;
   }
  });

  overlay.innerHTML=html;
 }

 function cutEnclosedPolygon(){
  if(!canvas||!canvas.getContext)return;
  if(cutoutPoints.length<3){
   toast('Assign at least 3 points to cut out an enclosed area.');
   return;
  }
  pushCutoutUndoState();
  const ctx=canvas.getContext('2d');
  ctx.save();
  if(brushMode==='erase'){
   ctx.globalCompositeOperation='destination-out';
   if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
   ctx.fillStyle='#000000';
   ctx.beginPath();
   ctx.moveTo(cutoutPoints[0].x,cutoutPoints[0].y);
   for(let i=1;i<cutoutPoints.length;i++)ctx.lineTo(cutoutPoints[i].x,cutoutPoints[i].y);
   ctx.closePath();
   ctx.fill();
  }else if(brushMode==='restore'&&cutoutSourceImg){
   ctx.globalCompositeOperation='source-over';
   if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
   ctx.beginPath();
   ctx.moveTo(cutoutPoints[0].x,cutoutPoints[0].y);
   for(let i=1;i<cutoutPoints.length;i++)ctx.lineTo(cutoutPoints[i].x,cutoutPoints[i].y);
   ctx.closePath();
   ctx.clip();
   ctx.drawImage(cutoutSourceImg,0,0,canvas.width,canvas.height);
  }
  ctx.restore();
  cutoutPoints=[];
  currentRubberbandX=null;
  currentRubberbandY=null;
  updatePointBadge();
  renderPointsOverlay();
  toast('Enclosed polygon area cut out.');
 }

 function cutAlongLines(){
  if(!canvas||!canvas.getContext)return;
  if(cutoutPoints.length<2){
   toast('Assign at least 2 points to cut along lines.');
   return;
  }
  pushCutoutUndoState();
  const strokeW=Math.max(2,brushSize);
  ctx.save();
  if(brushMode==='erase'){
   ctx.globalCompositeOperation='destination-out';
   if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
   ctx.strokeStyle='#000000';
   ctx.lineWidth=strokeW;
   ctx.lineCap='round';
   ctx.lineJoin='round';
   ctx.beginPath();
   ctx.moveTo(cutoutPoints[0].x,cutoutPoints[0].y);
   for(let i=1;i<cutoutPoints.length;i++)ctx.lineTo(cutoutPoints[i].x,cutoutPoints[i].y);
   ctx.stroke();
  }else if(brushMode==='restore'&&cutoutSourceImg){
   const lineCanvas=document.createElement('canvas');
   lineCanvas.width=canvas.width;
   lineCanvas.height=canvas.height;
   const lctx=lineCanvas.getContext('2d');
   lctx.lineWidth=strokeW;
   lctx.lineCap='round';
   lctx.lineJoin='round';
   lctx.beginPath();
   lctx.moveTo(cutoutPoints[0].x,cutoutPoints[0].y);
   for(let i=1;i<cutoutPoints.length;i++)lctx.lineTo(cutoutPoints[i].x,cutoutPoints[i].y);
   lctx.stroke();
   lctx.globalCompositeOperation='source-in';
   lctx.drawImage(cutoutSourceImg,0,0,canvas.width,canvas.height);
   ctx.globalCompositeOperation='source-over';
   if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
   ctx.drawImage(lineCanvas,0,0);
  }
  ctx.restore();
  cutoutPoints=[];
  currentRubberbandX=null;
  currentRubberbandY=null;
  updatePointBadge();
  renderPointsOverlay();
  toast('Cut along assigned lines.');
 }

 function undoLastPoint(){
  if(!cutoutPoints.length)return;
  cutoutPoints.pop();
  updatePointBadge();
  renderPointsOverlay();
 }

 function clearAllPoints(){
  cutoutPoints=[];
  currentRubberbandX=null;
  currentRubberbandY=null;
  updatePointBadge();
  renderPointsOverlay();
  toast('Assigned points cleared.');
 }

 window.updatePointBadge=updatePointBadge;
 window.renderPointsOverlay=renderPointsOverlay;
 window.StudioCutout={
  addPoint:(x,y)=>{cutoutPoints.push({x,y});updatePointBadge();renderPointsOverlay();},
  getPoints:()=>cutoutPoints,
  setTool:(t)=>{cutoutTool=t;},
  setMode:(m)=>{pointInputMode=m;},
  cutPolygon:cutEnclosedPolygon,
  cutLines:cutAlongLines,
  undoPoint:undoLastPoint,
  clearPoints:clearAllPoints,
  undoCutout:undoCutoutAction
 };

 function stamp(x,y){
  const rad=Math.max(2,brushSize/2);
  ctx.save();
  if(brushMode==='erase'){
   ctx.globalCompositeOperation='destination-out';
   if(brushShape==='round'&&brushFeather>0){
    const grad=ctx.createRadialGradient(x,y,Math.max(0,rad-brushFeather),x,y,rad);
    grad.addColorStop(0,'rgba(0,0,0,1)');
    grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=grad;
    ctx.beginPath();ctx.arc(x,y,rad,0,Math.PI*2);ctx.fill();
   }else{
    if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
    ctx.fillStyle='#000000';
    drawCutoutShapePath(ctx,brushShape,x,y,rad);
    ctx.fill();
   }
  }else if(brushMode==='restore'&&cutoutSourceImg){
   ctx.globalCompositeOperation='source-over';
   if(brushFeather>0&&ctx.filter!==undefined)ctx.filter='blur('+brushFeather+'px)';
   ctx.beginPath();
   drawCutoutShapePath(ctx,brushShape,x,y,rad);
   ctx.clip();
   ctx.drawImage(cutoutSourceImg,0,0,canvas.width,canvas.height);
  }
  ctx.restore();
 }

 function paint(e){
  if(!painting)return;
  const rect=canvas.getBoundingClientRect?canvas.getBoundingClientRect():{left:0,top:0,width:canvas.width||600,height:canvas.height||600};
  const curX=(e.clientX-rect.left)*(canvas.width/(rect.width||1));
  const curY=(e.clientY-rect.top)*(canvas.height/(rect.height||1));
  const rad=Math.max(2,brushSize/2);

  if(lastPaintX===null||lastPaintY===null){
   stamp(curX,curY);
  }else{
   const dist=Math.hypot?Math.hypot(curX-lastPaintX,curY-lastPaintY):Math.sqrt((curX-lastPaintX)**2+(curY-lastPaintY)**2);
   const step=Math.max(2,rad*0.3);
   const count=Math.ceil(dist/step);
   for(let i=1;i<=count;i++){
    const t=i/count;
    stamp(lastPaintX+(curX-lastPaintX)*t,lastPaintY+(curY-lastPaintY)*t);
   }
  }
  lastPaintX=curX;
  lastPaintY=curY;
 }

 addEv(canvas,'pointerdown',e=>{
  if(cutoutTool==='points'){
   const rect=canvas.getBoundingClientRect?canvas.getBoundingClientRect():{left:0,top:0,width:canvas.width||600,height:canvas.height||600};
   const curX=(e.clientX-rect.left)*(canvas.width/(rect.width||1));
   const curY=(e.clientY-rect.top)*(canvas.height/(rect.height||1));
   if(pointInputMode==='click'){
    if(cutoutPoints.length>=3){
     const d0=Math.hypot?Math.hypot(curX-cutoutPoints[0].x,curY-cutoutPoints[0].y):Math.sqrt((curX-cutoutPoints[0].x)**2+(curY-cutoutPoints[0].y)**2);
     if(d0<16){
      cutEnclosedPolygon();
      return;
     }
    }
    cutoutPoints.push({x:curX,y:curY});
    updatePointBadge();
    renderPointsOverlay();
   }else if(pointInputMode==='continuous'){
    isContinuousTracing=true;
    cutoutPoints.push({x:curX,y:curY});
    updatePointBadge();
    renderPointsOverlay();
   }
   return;
  }
  pushCutoutUndoState();
  painting=true;
  if(canvas.setPointerCapture)canvas.setPointerCapture(e.pointerId);
  lastPaintX=null;
  lastPaintY=null;
  updateBrushCursor(e);
  paint(e);
 });

 addEv(canvas,'pointermove',e=>{
  if(cutoutTool==='points'){
   const rect=canvas.getBoundingClientRect?canvas.getBoundingClientRect():{left:0,top:0,width:canvas.width||600,height:canvas.height||600};
   const curX=(e.clientX-rect.left)*(canvas.width/(rect.width||1));
   const curY=(e.clientY-rect.top)*(canvas.height/(rect.height||1));
   currentRubberbandX=curX;
   currentRubberbandY=curY;
   updateBrushCursor(e);
   if(isContinuousTracing&&cutoutPoints.length){
    const last=cutoutPoints[cutoutPoints.length-1];
    const dist=Math.hypot?Math.hypot(curX-last.x,curY-last.y):Math.sqrt((curX-last.x)**2+(curY-last.y)**2);
    if(dist>=5){
     cutoutPoints.push({x:curX,y:curY});
     updatePointBadge();
    }
   }
   renderPointsOverlay();
   return;
  }
  updateBrushCursor(e);
  if(painting)paint(e);
 });

 addEv(canvas,'pointerenter',e=>updateBrushCursor(e));
 addEv(canvas,'pointerleave',()=>{
  currentRubberbandX=null;
  currentRubberbandY=null;
  renderPointsOverlay();
  const cursor=$('cutoutBrushCursor');
  if(cursor){cursor.style.display='none';cursor.classList?.remove?.('visible');}
 });
 addEv(canvas,'pointerup',()=>{
  painting=false;
  isContinuousTracing=false;
  lastPaintX=null;
  lastPaintY=null;
 });
 addEv(canvas,'pointercancel',()=>{
  painting=false;
  isContinuousTracing=false;
  lastPaintX=null;
  lastPaintY=null;
 });
 addEv(canvas,'dblclick',e=>{
  if(cutoutTool==='points'&&cutoutPoints.length>=3){
   if(e.preventDefault)e.preventDefault();
   cutEnclosedPolygon();
  }
 });

 if($('toolTypeBrush'))$('toolTypeBrush').onclick=()=>{
  cutoutTool='brush';
  $('toolTypeBrush')?.classList.add('active');
  $('toolTypePoints')?.classList.remove('active');
  if($('brushShapeGroup'))$('brushShapeGroup').style.display='';
  updateTriangleControlsVisibility();
  if($('pointCutControls'))$('pointCutControls').style.display='none';
  if($('brushSizeLabelText'))$('brushSizeLabelText').textContent='Brush size:';
  cutoutPoints=[];
  renderPointsOverlay();
  updateBrushCursor();
 };

 if($('toolTypePoints'))$('toolTypePoints').onclick=()=>{
  cutoutTool='points';
  $('toolTypePoints')?.classList.add('active');
  $('toolTypeBrush')?.classList.remove('active');
  if($('brushShapeGroup'))$('brushShapeGroup').style.display='none';
  if($('triangleAngleControls'))$('triangleAngleControls').style.display='none';
  if($('pointCutControls'))$('pointCutControls').style.display='flex';
  if($('brushSizeLabelText'))$('brushSizeLabelText').textContent='Line width:';
  updateBrushCursor();
  renderPointsOverlay();
 };

 if($('pointInputClick'))$('pointInputClick').onclick=()=>{
  pointInputMode='click';
  $('pointInputClick')?.classList.add('active');
  $('pointInputContinuous')?.classList.remove('active');
 };

 if($('pointInputContinuous'))$('pointInputContinuous').onclick=()=>{
  pointInputMode='continuous';
  $('pointInputContinuous')?.classList.add('active');
  $('pointInputClick')?.classList.remove('active');
 };

 if($('cutoutCutPolygon'))$('cutoutCutPolygon').onclick=cutEnclosedPolygon;
 if($('cutoutCutLines'))$('cutoutCutLines').onclick=cutAlongLines;
 if($('cutoutUndoPoint'))$('cutoutUndoPoint').onclick=undoLastPoint;
 if($('cutoutClearPoints'))$('cutoutClearPoints').onclick=clearAllPoints;
 if($('cutoutUndoAction'))$('cutoutUndoAction').onclick=undoCutoutAction;

 if($('brushModeErase'))$('brushModeErase').onclick=()=>{
  brushMode='erase';
  $('brushModeErase')?.classList.add('active');$('brushModeRestore')?.classList.remove('active');
  renderPointsOverlay();
 };
 if($('brushModeRestore'))$('brushModeRestore').onclick=()=>{
  brushMode='restore';
  $('brushModeRestore')?.classList.add('active');$('brushModeErase')?.classList.remove('active');
  renderPointsOverlay();
 };

 const shapeIds=[
  ['brushShapeRound','round'],
  ['brushShapeSquare','square'],
  ['brushShapeTriangle','triangle'],
  ['brushShapeDiamond','diamond'],
  ['brushShapeCross','cross']
 ];
 shapeIds.forEach(([id,s])=>{
  if($(id))$(id).onclick=()=>{
   brushShape=s;
   shapeIds.forEach(([otherId])=>$(otherId)?.classList?.toggle?.('active',otherId===id));
   updateTriangleControlsVisibility();
   updateBrushCursor();
  };
 });

 if($('triangleAngleSlider'))$('triangleAngleSlider').oninput=e=>{
  triangleAngle=(+e.target.value+360)%360;
  if($('triangleAngleVal'))$('triangleAngleVal').textContent=triangleAngle+'°';
  if(typeof document!=='undefined'&&document.querySelectorAll){
   document.querySelectorAll('[data-triangle-angle]').forEach(btn=>{
    btn.classList?.toggle?.('active',+btn.dataset.triangleAngle===triangleAngle);
   });
  }
  updateBrushCursor();
 };

 if(typeof document!=='undefined'&&document.querySelectorAll){
  document.querySelectorAll('[data-triangle-angle]').forEach(btn=>{
   btn.onclick=()=>{
    triangleAngle=+btn.dataset.triangleAngle;
    if($('triangleAngleSlider'))$('triangleAngleSlider').value=triangleAngle;
    if($('triangleAngleVal'))$('triangleAngleVal').textContent=triangleAngle+'°';
    document.querySelectorAll('[data-triangle-angle]').forEach(b=>{
     b.classList?.toggle?.('active',b===btn);
    });
    updateBrushCursor();
   };
  });
 }

 if($('triangleApexSlider'))$('triangleApexSlider').oninput=e=>{
  triangleApex=+e.target.value;
  if($('triangleApexVal'))$('triangleApexVal').textContent=triangleApex+'°';
  updateBrushCursor();
 };

 addEv(canvas,'wheel',e=>{
  if(brushShape==='triangle'){
   if(e.preventDefault)e.preventDefault();
   triangleAngle=(triangleAngle+(e.deltaY>0?15:-15)+360)%360;
   updateTriangleControlsVisibility();
   updateBrushCursor();
  }
 },{passive:false});

 if($('brushSizeSlider'))$('brushSizeSlider').oninput=e=>{
  brushSize=+e.target.value;if($('brushSizeVal'))$('brushSizeVal').textContent=brushSize+'px';
  updateBrushCursor();
 };
 if($('brushFeatherSlider'))$('brushFeatherSlider').oninput=e=>{
  brushFeather=+e.target.value;if($('brushFeatherVal'))$('brushFeatherVal').textContent=brushFeather+'px';
  updateBrushCursor();
 };
 if($('stageBgWhite'))$('stageBgWhite').onclick=()=>{
  if(stage)stage.className='brush-canvas-stage bg-white';
  $('stageBgWhite')?.classList.add('active');$('stageBgBlack')?.classList.remove('active');$('stageBgChecker')?.classList.remove('active');
 };
 if($('stageBgBlack'))$('stageBgBlack').onclick=()=>{
  if(stage)stage.className='brush-canvas-stage bg-black';
  $('stageBgBlack')?.classList.add('active');$('stageBgWhite')?.classList.remove('active');$('stageBgChecker')?.classList.remove('active');
 };
 if($('stageBgChecker'))$('stageBgChecker').onclick=()=>{
  if(stage)stage.className='brush-canvas-stage bg-checker';
  $('stageBgChecker')?.classList.add('active');$('stageBgWhite')?.classList.remove('active');$('stageBgBlack')?.classList.remove('active');
 };
 if($('resetBrushCanvas'))$('resetBrushCanvas').onclick=()=>{
  if(cutoutSourceImg){
   pushCutoutUndoState();
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(cutoutSourceImg,0,0,canvas.width,canvas.height);
   cutoutPoints=[];
   renderPointsOverlay();
   updatePointBadge();
  }
 };
 const hideCursor=()=>{const c=$('cutoutBrushCursor');if(c){c.style.display='none';c.classList?.remove?.('visible');}};
 if($('closeCutoutBrush'))$('closeCutoutBrush').onclick=()=>{hideCursor();$('cutoutBrushDialog')?.close();};
 if($('cancelCutoutBrush'))$('cancelCutoutBrush').onclick=()=>{hideCursor();$('cutoutBrushDialog')?.close();};
 if($('applyCutoutBrush'))$('applyCutoutBrush').onclick=()=>{
  if(!activeCutoutLayer)return;
  const newSrc=canvas.toDataURL('image/png');
  commit(()=>{activeCutoutLayer.src=newSrc;});
  hideCursor();
  $('cutoutBrushDialog')?.close();
  toast('Cutout refinement applied.');
 };
})();

// Who is signed in: name, company and email in the account menu.
function updateProfileBadge(){
  const badge=$('userProfileBadge');
  if(!badge)return;
  const admin=currentUser?.role==='admin',company=currentUser?.brand?.name||(admin?'Owner':'');
  const show=(id,value)=>{const el=$(id);if(el){el.textContent=value;el.hidden=!value;}};
  show('userProfileName',currentUser?currentUser.name||'':'Not signed in');
  show('userProfileCompany',company&&admin?company+' (admin)':company);
  show('userProfileBadge',currentUser?.email||'');
  const details=$('brandDetailsBtn');if(details)details.hidden=!currentUser?.brand;
  chartBuilder?.refreshExamples();
}

// Keep keyboard and screen-reader focus on the login page while it covers the editor.
function setEditorInert(inert){
  for(const el of $('authOverlay')?.parentElement?.children||[]){
    if(el.id!=='authOverlay'&&el.id!=='toast')el.inert=inert;
  }
}

function openAuthOverlay(){
  const overlay=$('authOverlay');
  if(overlay){overlay.classList.remove('hidden');overlay.classList.remove('is-checking');}
  setEditorInert(true);
  window.StudioLoginMotion?.();
}

function showAuthError(message='',invalidField=null){
  const err=$('authError');
  for(const id of ['authBrandName','authEmail','authPassword'])$(id)?.removeAttribute?.('aria-invalid');
  if(!err)return;
  err.textContent=message;
  err.classList.toggle('hidden',!message);
  if(message&&invalidField){$(invalidField)?.setAttribute?.('aria-invalid','true');$(invalidField)?.focus?.();}
}

function setPasswordVisible(visible){
  const input=$('authPassword'),toggle=$('authPasswordToggle');
  if(input)input.type=visible?'text':'password';
  if(toggle){toggle.textContent=visible?'Hide':'Show';toggle.setAttribute('aria-label',visible?'Hide password':'Show password');}
}

// Sign in as a brand (brand name, email, password) or as a person (email, password).
function setLoginKind(kind){
  loginKind=kind==='person'?'person':'brand';
  const brand=loginKind==='brand';
  if($('authKindBrand'))$('authKindBrand').checked=brand;
  if($('authKindPerson'))$('authKindPerson').checked=!brand;
  if($('authBrandField'))$('authBrandField').hidden=!brand;
  if($('authSubtitle'))$('authSubtitle').textContent=isRegisterMode
    ?(brand?'Next, a few questions about your brand.':'Save your posters and videos.')
    :(brand?'Open your brand’s posters and videos.':'Open your own posters and videos.');
  if($('authSubmitBtn'))$('authSubmitBtn').textContent=submitLabel();
  showAuthError();
}
function submitLabel(){return !isRegisterMode?'Sign in':loginKind==='brand'?'Continue':'Create account';}

// Opening the Studio with a sign-in from before: say whose it is, and go on with one press.
function showContinue(){
  openAuthOverlay();
  window.StudioBrandForm?.close();
  $('authLoginForm')?.classList.add('hidden');
  const name=currentUser.name||currentUser.email,company=currentUser.brand?.name||(currentUser.role==='admin'?'Owner':'');
  $('continueName').textContent=name;
  $('continueEmail').textContent=currentUser.email;
  $('continueBrand').textContent=company;$('continueBrand').hidden=!company;
  $('continueInitial').textContent=[...name.trim()][0]?.toUpperCase()||'';
  $('continueBtn').textContent='Continue as '+name;
  $('continueCard').classList.remove('hidden');
  $('continueBtn').focus?.();
}

// The session has ended: only the password is missing.
function fillAccount(user){
  if(!user?.email)return;
  setLoginKind(user.brand?'brand':'person');
  $('authEmail').value=user.email;
  if(user.brand?.name)$('authBrandName').value=user.brand.name;
  $('authPassword').focus?.();
}

function showLoginForm(register=false){
  openAuthOverlay();
  window.StudioBrandForm?.close();
  $('authLoginForm')?.classList.remove('hidden');
  $('continueCard')?.classList.add('hidden');
  isRegisterMode=register;
  const text=(id,value)=>{if($(id))$(id).textContent=value;};
  text('authTitle',register?'Create your account':'Sign in');
  text('authSwitchPrompt',register?'Already have an account?':'New to the studio?');
  text('authToggleModeBtn',register?'Sign in':'Create an account');
  if($('authNameField'))$('authNameField').hidden=!register;
  if($('authPasswordHint'))$('authPasswordHint').hidden=!register;
  if($('authPassword')){
    $('authPassword').setAttribute('autocomplete',register?'new-password':'current-password');
    $('authPassword').minLength=register?5:0;
  }
  setPasswordVisible(false);
  setLoginKind(loginKind);
  $(loginKind==='brand'?'authBrandName':register?'authName':'authEmail')?.focus?.();
}

function hideAuthOverlay(){
  $('authOverlay')?.classList.add('hidden');
  setEditorInert(false);
  window.StudioLoginMotion?.();
  if($('authPassword'))$('authPassword').value='';
}

function rememberUser(user){
  if(window.StudioAccount)return window.StudioAccount.remember(user);
  try{localStorage.setItem('doom_auth_user',JSON.stringify(user));}catch(_){}
}

async function handleAuthSuccess(data){
  try{
    localStorage.setItem('doom_auth_token',data.token);
    localStorage.setItem('doom_login_kind',data.user.brand?'brand':'person');
  }catch(_){}
  rememberUser(data.user);
  window.StudioAccount?.goOn?.(data.user);
  const next=window.StudioAccount?.next?.();
  if(next)return location.replace(next);
  // This page was opened with another account's saved work: start again with this account's own.
  if(window.StudioAccount&&window.StudioAccount.suffixOf(data.user)!==window.StudioAccount.suffix){
    clearTimeout(syncTimer);
    location.reload();
    return;
  }
  currentUser=data.user;
  authToken=data.token;
  updateProfileBadge();
  if(Array.isArray(data.brandAssets)){
    savedBrand=data.brandAssets;
    try{localStorage.setItem('doom-studio-brand',JSON.stringify(savedBrand));}catch(_){}
  }
  if(data.project&&data.project.layers){
    try{state=C.validate(data.project);render();}catch(_){}
  }
  hideAuthOverlay();
  renderBrand();
  toast('Welcome, '+(currentUser.name||currentUser.email)+'.');
}

async function logoutUser(){
  if(authToken){
    try{
      await fetch(studioApiUrl('/auth/logout'),{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+authToken},
        body:JSON.stringify({token:authToken})
      });
    }catch(_){}
  }
  authToken=null;
  currentUser=null;
  try{
    localStorage.removeItem('doom_auth_token');
    localStorage.removeItem('doom_auth_user');
  }catch(_){}
  updateProfileBadge();
  showLoginForm(false);
  renderBrand();
  toast('Signed out.');
}

function renderBrand(){
  const list=$('brandAssets');
  list.replaceChildren();
  const isAdmin=currentUser&&currentUser.role==='admin';
  const defaultAssets=isAdmin?[
    {key:'doomMark',name:'Doom 3D logo',src:window.STUDIO_ASSETS?.doomMark},
    {key:'logo',name:'Doom Studios logo',src:window.STUDIO_ASSETS?.logo},
    {key:'play',name:'Google Play',src:window.STUDIO_ASSETS?.play}
  ].filter(x=>x.src&&!hiddenBrand.includes(x.key)):currentUser?.brand?.profile?.logo&&!hiddenBrand.includes('brandLogo')?[{key:'brandLogo',name:currentUser.brand.name+' logo',src:currentUser.brand.profile.logo}]:[];

  const restoreBtn=$('restoreDefaultBrand');
  if(restoreBtn)restoreBtn.style.display=((isAdmin||currentUser?.brand)&&hiddenBrand.length>0)?'block':'none';
  const allAssets=[...defaultAssets,...savedBrand.map(x=>({...x,custom:true}))];

  if(allAssets.length===0){
    const emptyBox=document.createElement('div');
    emptyBox.className='brand-empty-state';
    emptyBox.innerHTML='<span class="empty-icon">📂</span><strong>No brand assets yet</strong><p>Add your logos, product cut-outs and QR codes once, then drop them into any post.</p>';
    list.append(emptyBox);
    return;
  }
  for(const asset of allAssets){
    const wrap=document.createElement('div');
    wrap.className='brand-asset-wrap';
    const b=document.createElement('button');
    b.className='brand-asset';
    b.title='Click to add '+asset.name+' to canvas';
    const im=document.createElement('img');
    im.src=asset.src;
    im.alt=asset.name;
    const name=document.createElement('span');
    name.textContent=asset.name;
    b.append(im,name);
    b.onclick=async()=>{
      try{
        const im=await loadImage(asset.src),w=Math.min(350,im.naturalWidth),h=w*im.naturalHeight/im.naturalWidth;
        if(asset.type==='vector-shape')add(C.layer('shape',{name:asset.name,shape:'custom-mask',color:asset.color,previewSrc:asset.src,maskWidth:asset.maskWidth,maskHeight:asset.maskHeight,runs:asset.runs,x:100,y:150,w,h}));
        else add(C.layer('image',{name:asset.name,src:asset.src,x:100,y:150,w,h}));
      }catch(e){toast('This image could not be loaded.');}
    };
    const removeBtn=document.createElement('button');
    removeBtn.className='brand-asset-remove';
    removeBtn.type='button';
    removeBtn.textContent='✕ Remove';
    removeBtn.title='Remove '+asset.name+' from brand kit';
    removeBtn.onclick=(e)=>{
      e.stopPropagation();
      if(asset.custom){
        savedBrand=savedBrand.filter(x=>x!==asset&&x.src!==asset.src);
        try{localStorage.setItem('doom-studio-brand',JSON.stringify(savedBrand));}catch(_){}
      }else if(asset.key){
        if(!hiddenBrand.includes(asset.key)){
          hiddenBrand.push(asset.key);
          try{localStorage.setItem('doom-studio-brand-hidden',JSON.stringify(hiddenBrand));}catch(_){}
        }
      }
      renderBrand();
      syncToCloud();
      toast('Removed "'+asset.name+'" from brand assets.');
    };
    wrap.append(b,removeBtn);
    list.append(wrap);
  }
}

if($('restoreDefaultBrand'))$('restoreDefaultBrand').onclick=()=>{hiddenBrand=[];try{localStorage.removeItem('doom-studio-brand-hidden');}catch(_){}renderBrand();toast('Default brand assets restored.');};
if($('uploadBrandAsset'))$('uploadBrandAsset').onclick=()=>$('brandAssetInput')?.click();
if($('brandAssetInput'))$('brandAssetInput').onchange=async(e)=>{
  const file=e.target.files?.[0];
  e.target.value='';
  if(!file)return;
  if(file.size>10*1024*1024)return toast('Choose an image smaller than 10 MB.');
  if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type)&&!file.name.endsWith('.svg'))return toast('Use PNG, JPEG, WebP or SVG.');
  try{
    const src=await readData(file);
    const defaultName=file.name.replace(/\.[^/.]+$/,'').replace(/[-_]/g,' ')||'Brand asset';
    const chosenName=window.prompt?window.prompt('Brand asset label:',defaultName):defaultName;
    const name=(chosenName||defaultName).trim();
    const next=[...savedBrand.filter(x=>x.src!==src),{name,src}].slice(-30);
    localStorage.setItem('doom-studio-brand',JSON.stringify(next));
    savedBrand=next;
    renderBrand();
    syncToCloud();
    toast('Added "'+name+'" to brand assets.');
  }catch(err){
    toast('Could not read brand asset image.');
  }
};
$('saveAsBrand').onclick=()=>{
  const t=selectedLayer();
  if(t?.type!=='image')return toast('Select an image layer first.');
  try{
    const next=[...savedBrand,{name:t.name,src:t.src}].slice(-30);
    localStorage.setItem('doom-studio-brand',JSON.stringify(next));
    savedBrand=next;
    renderBrand();
    syncToCloud();
    toast('Image saved to this browser’s brand kit.');
  }catch(e){
    toast('Browser storage is full. Save your project as a backup.');
  }
};

// Wire auth views
if($('authToggleModeBtn'))$('authToggleModeBtn').onclick=()=>showLoginForm(!isRegisterMode);
if($('authPasswordToggle'))$('authPasswordToggle').onclick=()=>setPasswordVisible($('authPassword')?.type==='password');
if($('logoutBtn'))$('logoutBtn').onclick=()=>logoutUser();
if($('continueBtn'))$('continueBtn').onclick=()=>{window.StudioAccount?.goOn?.(currentUser);hideAuthOverlay();};
if($('continueOther'))$('continueOther').onclick=()=>logoutUser();

for(const id of ['authKindBrand','authKindPerson'])if($(id))$(id).onchange=()=>setLoginKind($('authKindPerson').checked?'person':'brand');
if($('brandDetailsBtn'))$('brandDetailsBtn').onclick=()=>{
  if(!currentUser?.brand?.profile)return toast('Brand details load once the Studio server answers.');
  if($('accountMenu'))$('accountMenu').open=false;
  openAuthOverlay();
  window.StudioBrandForm.open({kind:'edit',id:currentUser.brand.id,name:currentUser.brand.name,profile:currentUser.brand.profile,
    title:'About '+currentUser.brand.name,subtitle:'People see this at the end of your videos.',submit:'Save details',back:'Close without saving',
    onBack:hideAuthOverlay,
    onSubmit:async profile=>{
      const data=await studioPost('/brand/profile',{profile},{'Authorization':'Bearer '+authToken});
      currentUser.brand=data.brand;
      chartBuilder?.refreshExamples();
      window.StudioBrandForm.close();
      hideAuthOverlay();
      renderBrand();
      toast('Brand details saved.');
    }});
};

async function studioPost(path,body,headers={}){
  let res;
  try{res=await fetch(studioApiUrl(path),{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
  catch(_){throw Error(STUDIO_OFFLINE);}
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Object.assign(Error(data.error||'Something went wrong. Try again.'),{field:data.field,status:res.status});
  return data;
}
const AUTH_FIELDS={brand:'authBrandName',password:'authPassword'};
// Step two of a brand's sign-up. Nothing is created until every answer is in.
function askBrandDetails(account){
  window.StudioBrandForm.open({kind:'signup',id:'new',name:account.brand,title:'About '+account.brand,
    subtitle:'People see this at the end of your videos.',submit:'Create brand account',back:'Back',
    onBack:()=>showLoginForm(true),
    onSubmit:async profile=>{
      let data;
      try{data=await studioPost('/auth/register',{...account,profile});}
      catch(ex){
        if(!AUTH_FIELDS[ex.field]&&!/email/i.test(ex.message))throw ex;
        showLoginForm(true);
        return showAuthError(ex.message,AUTH_FIELDS[ex.field]||'authEmail');
      }
      window.StudioBrandForm.close();
      await handleAuthSuccess(data);
    }});
}

const STUDIO_OFFLINE='Can’t reach the Studio server. Run start-studio.ps1, then try again.';
if($('authForm'))$('authForm').onsubmit=async(e)=>{
  e?.preventDefault?.();
  const email=$('authEmail')?.value.trim();
  const password=$('authPassword')?.value;
  const name=$('authName')?.value.trim();
  const asBrand=loginKind==='brand',brand=$('authBrandName')?.value.trim();
  const submitBtn=$('authSubmitBtn'),register=isRegisterMode;
  if(submitBtn?.disabled)return;
  if(asBrand&&!brand)return showAuthError('Enter your brand name.','authBrandName');
  if(!email||!password)return;
  showAuthError();
  if(submitBtn){submitBtn.disabled=true;submitBtn.textContent=!register?'Signing in…':asBrand?'Checking…':'Creating account…';}
  let failure='',field=null;
  try{
    if(register&&asBrand){
      if(password.length<8)throw Object.assign(Error('Password must be at least 8 characters.'),{field:'password'});
      await studioPost('/brand/check',{brand});
      askBrandDetails({brand,email,password,name});
    }else await handleAuthSuccess(await studioPost(register?'/auth/register':'/auth/login',{email,password,...(register?{name}:{}),...(asBrand?{brand}:{})}));
  }catch(ex){
    failure=ex.message||'Something went wrong. Try again.';
    if(ex.status?ex.status<500:ex.field)field=AUTH_FIELDS[ex.field]||(/password/i.test(failure)?'authPassword':'authEmail');
  }finally{
    if(submitBtn){submitBtn.disabled=false;submitBtn.textContent=submitLabel();}
  }
  if(failure)showAuthError(failure,field);
};

async function initAuth(){
  const before=currentUser;
  updateProfileBadge();
  let notice='';
  if(authToken){
    try{
      const res=await fetch(studioApiUrl('/auth/me'),{
        headers:{'Authorization':'Bearer '+authToken}
      });
      if(res.ok){
        const data=await res.json();
        currentUser=data.user;
        rememberUser(currentUser);
        const next=window.StudioAccount?.next?.();
        if(next)return location.replace(next);
        updateProfileBadge();
        if(!savedBrand.length&&Array.isArray(data.brandAssets)&&data.brandAssets.length){
          savedBrand=data.brandAssets; // first time on this computer
          try{localStorage.setItem('doom-studio-brand',JSON.stringify(savedBrand));}catch(_){}
        }
        if(data.project&&data.project.layers){
          const localHasContent=state&&Array.isArray(state.layers)&&state.layers.length>0;
          if(!localHasContent||(data.project.layers.length>0&&state.layers.length===0)){
            try{
              const restored=tryRestoreProject(data.project)||C.validate(data.project);
              if(restored){
                state=restored;
                try{localStorage.setItem('doom-studio-project',JSON.stringify(state));}catch(_){}
                render();
              }
            }catch(err){console.warn('Could not restore cloud project:',err);}
          }
        }
        renderBrand();
        if(window.StudioAccount&&!window.StudioAccount.asked(currentUser))showContinue();
        else hideAuthOverlay();
        return;
      }
      if(res.status===401){
        authToken=null;currentUser=null;
        try{localStorage.removeItem('doom_auth_token');localStorage.removeItem('doom_auth_user');}catch(_){}
        updateProfileBadge();
        notice='Your session has ended. Sign in again.';
      }
    }catch(_){notice=STUDIO_OFFLINE;}
  }
  showLoginForm(/[?&]signup(=|&|$)/.test(globalThis.location?.search||''));
  fillAccount(before);
  if(notice)showAuthError(notice);
}
initAuth();
for(const color of ['#2455e8','#8feec6','#112350','#ffe170','#ffffff']){const b=document.createElement('button');b.style.background=color;b.title=color;b.setAttribute('aria-label','Apply '+color+' to selection');b.onclick=()=>{const t=selectedLayer();if(!t||t.type==='image')return toast('Select a text or decoration layer.');commit(()=>{if(['text','shape'].includes(t.type)&&t.color!==color)delete t.previewSrc;t.color=color;});};$('brandColors').append(b);}renderBrand();renderAnalyzedLibrary();
for(const shape of StudioShapes.names){const b=document.createElement('button');b.className='style-card';b.innerHTML='<svg viewBox="-5 -5 110 110" aria-hidden="true">'+StudioShapes.draw({shape,w:100,h:100,color:'#315af5'})+'</svg><span>'+shape+'</span>';b.onclick=()=>insertLibraryLayer(C.layer('shape',{name:shape,shape,x:400,y:400,w:250,h:250,color:state.background.ribbon}));$('shapeGallery').append(b);}
if(window.initStudioLibrary)window.initStudioLibrary(s=>{replaceProject(s);toast('Template loaded. Every layer is editable. Undo restores your previous canvas.');});
if(window.StudioPosts){
  postLibrary=window.StudioPosts.init({getState:()=>state,openProject:replaceProject,core:C,notify:toast});
  if(!localStorage.getItem('doom-studio-project')&&state.layers.length===0&&typeof postLibrary.getLatest==='function'){
    postLibrary.getLatest().then(latest=>{
      if(latest&&latest.layers&&latest.layers.length>0){
        try{
          const restored=tryRestoreProject(latest)||C.validate(latest);
          if(restored){
            state=restored;
            saveLocal();
            render();
          }
        }catch(_){}
      }
    }).catch(()=>{});
  }
  saveLocal();
}
if(window.StudioDesign&&$('designTools'))designTools=StudioDesign.mount({core:C,getState:()=>state,commit,select,selectedLayer,notify:toast});
if(window.StudioChartBuilder)chartBuilder=StudioChartBuilder.mount({user:()=>currentUser,core:C,getState:()=>state,commit,select,selectedLayer,notify:toast,apiUrl:studioApiUrl});
function applyZoom(){const mount=$('canvasMount');mount.style.width=zoom?zoom*C.canvasSize(state).width+'px':'';mount.style.maxWidth=zoom?'none':'';if(!zoom)mount.style.width='min(100%, '+Math.min(980,Math.max(100,($('canvasViewport')?.clientHeight-58||(window.innerHeight||900)-190))*C.canvasSize(state).width/C.canvasSize(state).height)+'px)';$('zoomLabel').textContent=zoom?Math.round(zoom*100)+'%':'Fit';}function changeZoom(d){const current=zoom||$('canvasMount').getBoundingClientRect().width/C.canvasSize(state).width;zoom=Math.max(.2,Math.min(1.5,current+d));applyZoom();}$('zoomIn').onclick=()=>changeZoom(.1);$('zoomOut').onclick=()=>changeZoom(-.1);$('fitZoom').onclick=()=>{zoom=0;applyZoom();};render();saveLocal();
window.addEventListener?.('resize',()=>{if(!zoom)applyZoom();});
if(window.StudioRepair)repairPanel=StudioRepair.create({apiUrl:studioApiUrl,loadImage,readData,getLayers:()=>state.layers,commit,toast});
try{
  const params=new URLSearchParams(window.location.search);
  const targetProject=params.get('project')||params.get('load');
  const targetTemplate=params.get('template');
  if(targetProject){
    fetch(targetProject).then(r=>r.json()).then(data=>{
      const s=tryRestoreProject(data)||C.validate(data);
      if(s){replaceProject(s);toast('Loaded '+(s.name||targetProject));}
    }).catch(e=>console.warn('URL project load failed:',e));
  }else if(targetTemplate){
    replaceProject(C.companyTemplate(targetTemplate,window.STUDIO_ASSETS));
  }
}catch(_){}
window.getState=()=>state;window.getSelectedLayer=selectedLayer;window.StudioSolid?.connect({getState:()=>state,changed:final=>{renderCanvas();if(final)scheduleLiveSave();}});window.replaceWithLibraryVectors=replaceWithLibraryVectors;window.StudioAddImageLayer=attrs=>add(C.layer('image',attrs));window.StudioRedraw=()=>{renderCanvas();scheduleLiveSave();};window.StudioSetBackdrop=attrs=>commit(()=>{const old=state.layers.findIndex(t=>C.hasAtmosphere(t)&&t.role==='background');if(old>=0)Object.assign(state.layers[old],attrs);else state.layers.unshift(C.layer('image',{...attrs,role:'background',locked:true}));selected=null;});window.StudioUpdateLayer=(id,attrs)=>commit(()=>{const t=state.layers.find(l=>l.id===id);if(t)Object.assign(t,attrs);});
// The editing tools in editor-ui.js work through this: they read the poster, change a copy and hand it back as one undo step.
window.StudioEditor={state:()=>state,selected:()=>selected,drag:()=>drag,busy:()=>!!backgroundPicker||!!replacementTarget,posts:()=>postLibrary,openProject:s=>replaceProject(C.validate(s)),select,render,renderCanvas,renderLayers,renderInspector,toast,checkpoint,saveLocal,scheduleLiveSave,commit,
 replace(next,{select:id,undo=true}={}){next=C.validate(next);if(undo)checkpoint();state=next;if(id!==undefined)selected=id;if(selected&&!state.layers.some(t=>t.id===selected))selected=null;saveLocal();render();},
 peek(next){state=next;renderCanvas();}};
window.StudioP0={setAuth:(t,u)=>{authToken=t;currentUser=u;},openAnalysisReviewDialog,commitAnalysisLayers,openCutoutRefineDialog,openVersionHistoryDialog,updateSaveStatus,syncToCloud,replaceProject};
})();
