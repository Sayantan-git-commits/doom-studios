/* Workspace behaviour that isn't poster editing: menus, style filters and the canvas rulers. */
(()=>{'use strict';
const $=id=>document.getElementById(id);

// Menus: one open at a time; click away, choose something or press Escape to close.
const menus=[...document.querySelectorAll('details.menu')];
const closeMenus=except=>menus.forEach(m=>{if(m!==except)m.open=false;});
for(const m of menus){
 m.addEventListener('toggle',()=>{if(m.open)closeMenus(m);});
 m.querySelector('.menu-panel').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&b.dataset.armed!=='1')m.open=false;});
}
document.addEventListener('pointerdown',e=>{closeMenus(e.target.closest?.('details.menu'));},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){const open=menus.find(m=>m.open);if(open){open.open=false;open.querySelector('summary').focus();e.stopPropagation();}}
 if(e.target.id==='saveState'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click();}
},true);

// Styles: one kind at a time, or everything that matches while searching.
const panel=$('elementsPanel'),chips=[...document.querySelectorAll('[data-library]')],groups=[...document.querySelectorAll('.library-group')];
function showGroup(kind){
 for(const c of chips){const on=c.dataset.library===kind;c.classList.toggle('active',on);c.setAttribute('aria-pressed',String(on));}
 for(const g of groups)g.hidden=g.dataset.group!==kind;
}
chips.forEach(c=>c.addEventListener('click',()=>showGroup(c.dataset.library)));
$('elementSearch')?.addEventListener('input',e=>{
 const searching=!!e.target.value.trim();panel.classList.toggle('searching',searching);
 $('libraryEmpty').hidden=!searching||groups.some(g=>g.dataset.group!=='saved'&&g.querySelector('.style-card:not([hidden])'));
});

// Rulers: poster pixels along both edges, lit where the selected layer sits.
const top=$('rulerTop'),left=$('rulerLeft'),mount=$('canvasMount'),view=$('canvasViewport');
if(!top||!left||!mount||!view)return;
const EDGE=22;let queued=false;
function paint(canvas,vertical,origin,scale,length,span,colors){
 const ratio=devicePixelRatio||1,w=vertical?EDGE:length,h=vertical?length:EDGE;
 if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);canvas.style[vertical?'height':'width']=length+'px';}
 const g=canvas.getContext('2d');g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);
 const start=vertical?0:EDGE;
 g.save();g.beginPath();g.rect(vertical?0:start,0,w,h);g.clip();
 if(span){
  const a=origin+span[0]*scale,b=(span[1]-span[0])*scale;
  g.fillStyle=colors.accentSoft;vertical?g.fillRect(0,a,EDGE,b):g.fillRect(a,0,b,EDGE);
  g.fillStyle=colors.accent;vertical?g.fillRect(EDGE-2,a,2,b):g.fillRect(a,EDGE-2,b,2);
 }
 const step=[10,20,50,100,200,500,1000].find(s=>s*scale>=52)||2000,minor=step/5;
 g.font='10px Inter, sans-serif';g.lineWidth=1;g.textAlign='left';
 const from=Math.floor((start-origin)/scale/minor),to=Math.ceil((length-origin)/scale/minor);
 for(let i=from;i<=to;i++){
  const value=Math.round(i*minor),at=Math.round(origin+value*scale)+.5,major=i%5===0,lit=span&&value>=span[0]&&value<=span[1],size=major?9:5;
  g.strokeStyle=major?colors.muted:colors.tick;g.beginPath();
  vertical?(g.moveTo(EDGE-size,at),g.lineTo(EDGE,at)):(g.moveTo(at,EDGE-size),g.lineTo(at,EDGE));g.stroke();
  if(!major)continue;
  g.fillStyle=lit?colors.accent:colors.muted;
  if(vertical){g.save();g.translate(10,at+3);g.rotate(-Math.PI/2);g.textAlign='right';g.fillText(value,0,0);g.restore();}
  else g.fillText(value,at+3,10);
 }
 g.restore();
 g.fillStyle=colors.line;vertical?g.fillRect(EDGE-1,0,1,h):g.fillRect(0,EDGE-1,w,1);
}
function draw(){
 queued=false;const state=window.getState?.();if(!state)return;
 const box=view.getBoundingClientRect(),page=mount.getBoundingClientRect(),space=view.parentElement.getBoundingClientRect();
 const scale=page.width/StudioCore.canvasSize(state).width;if(!(scale>0))return;
 const css=getComputedStyle(document.documentElement),color=name=>css.getPropertyValue(name).trim();
 const colors={muted:color('--muted'),line:color('--line'),tick:color('--hover'),accent:color('--accent'),accentSoft:color('--accent-soft')};
 const t=window.getSelectedLayer?.();
 paint(top,false,page.left-space.left,scale,Math.round(space.width),t&&[t.x,t.x+t.w],colors);
 paint(left,true,page.top-box.top,scale,Math.round(box.height),t&&[t.y,t.y+t.h],colors);
}
const queue=()=>{if(!queued){queued=true;requestAnimationFrame(draw);}};
new MutationObserver(queue).observe(mount,{childList:true,attributes:true,attributeFilter:['style']});
new MutationObserver(queue).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
const sizes=new ResizeObserver(queue);sizes.observe(view);sizes.observe(mount);
view.addEventListener('scroll',queue,{passive:true});document.fonts?.ready.then(queue);queue();
})();
