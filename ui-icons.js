(function(root){'use strict';
// UI-only decoration. Never touch poster SVGs, editable fields or user layer names.
const paths={
 crown:'M3 7l4 4 5-7 5 7 4-4-2 13H5L3 7zM6 16h12',
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
 palette:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h3a5 5 0 0 0 0-10h-4M7 8h.01M11 6h.01M6 12h.01',
 image:'M3 3h18v18H3zM3 17l6-6 4 4 3-5 5 7M8 7h.01',
 scissors:'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8.500 7.700 20 18M8.500 16.300 20 6',
 pen:'M4 20l4-1L21 6l-3-3L5 16l-1 4zM15 6l3 3',
 warning:'M12 3L2 21h20L12 3zM12 9v5m0 3v1',
 cloud:'M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13-1 5 5 0 0 1 0 11H6',
 folder:'M3 8V5h6l3 3h9v12H3V8zM3 11h18',
 sparkle:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3z',
 bolt:'M13 2L4 14h7l-1 8 10-13h-7l0-7z',
 moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z',
 sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 star:'M12 3l3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1 3-6z',
 ribbon:'M3 7h18v10H3zM3 10H1l2 3-2 3h2m18-6h2l-2 3 2 3h-2',
 sticker:'M12 3l3 2 4 1 1 4 1 3-3 3-1 4-5-1-4 1-1-4-3-3 1-4 4-1 3-3z',
 diamond:'M12 3l9 9-9 9-9-9 9-9z',
 up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6',
 left:'M20 12H4m6-6-6 6 6 6',right:'M4 12h16m-6-6 6 6-6 6',
 northeast:'M5 19L19 5M5 5h14v14',cursor:'M4 3l5 18 3-8 8-3L4 3z',
 upload:'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
 enter:'M20 4v10H4m5-5-5 5 5 5',
 plus:'M12 4v16M4 12h16',minus:'M4 12h16',close:'M5 5l14 14M19 5L5 19',
 refresh:'M20 8a8 8 0 1 0 0 8M20 3v5h-5',
 text:'M3 5h12M9 5v15M5 20h8M16 10h6M19 10v10',
 check:'M4 12l5 5L20 6',delete:'M9 5h12v14H9l-6-7 6-7zM12 9l5 6m0-6-5 6',
 none:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M6 6l12 12'
};
const symbols={'👑':'crown','👤':'user','🎨':'palette','🖼':'image','📂':'folder','⚠':'warning','⚡':'bolt','✨':'sparkle','☁':'cloud','✒':'pen','🖌':'pen','✂':'scissors','☾':'moon','☀':'sun','✦':'sparkle','✧':'sparkle','★':'star','☆':'star','〰':'ribbon','✹':'sticker','▧':'image','◇':'diamond','↥':'upload','↵':'enter','↗':'northeast','↖':'cursor','↑':'up','↓':'down','←':'left','→':'right','＋':'plus','−':'minus','✕':'close','↺':'refresh','⟳':'refresh','✓':'check','⌫':'delete','⊘':'none'};
const pattern=new RegExp('('+Object.keys(symbols).join('|')+')[\uFE0E\uFE0F]?','gu');
const scope='button,.user-profile-badge,.selection-icon,.empty-icon,.text-overflow-warning,.font-unavailable-badge,.buffering-center-pulse,#saveState,.shortcut';
const excluded='svg,script,style,textarea,input,select,[contenteditable],#canvasMount,.layer-name,.post-name,.post-title';
function icon(name,doc){
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','ui-icon ui-icon-motion');
 svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.dataset.icon=name;
 const p=doc.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[name]);svg.append(p);return svg;
}
function decorate(node){
 const doc=node.ownerDocument||node;
 function text(n){
  const parent=n.parentElement;if(!parent||parent.closest(excluded)||!parent.closest(scope))return;
  const value=n.nodeValue;
  // A multiplication sign in a size label is content; a lone sign is a close icon.
  const standalone=value.trim()==='×'?'close':((parent.matches('#addText strong,.layer-icon')&&['T','Tt'].includes(value.trim()))?'text':null);
  if(standalone){const b=parent.closest('button');if(b&&!b.hasAttribute('aria-label')&&b.textContent.trim()==='×')b.setAttribute('aria-label',b.title||'Close');n.replaceWith(icon(standalone,doc));return;}
  pattern.lastIndex=0;if(!pattern.test(value))return;
  const button=parent.closest('button');
  if(button&&!button.hasAttribute('aria-label')&&!button.textContent.replace(pattern,'').trim())button.setAttribute('aria-label',button.title||symbols[value.replace(/[\uFE0E\uFE0F]/g,'').trim()]||'Control');
  pattern.lastIndex=0;const fragment=doc.createDocumentFragment();let from=0;
  for(const match of value.matchAll(pattern)){fragment.append(doc.createTextNode(value.slice(from,match.index)),icon(symbols[match[1]],doc));from=match.index+match[0].length;}
  fragment.append(doc.createTextNode(value.slice(from)));n.replaceWith(fragment);
 }
 if(node.nodeType===3){text(node);return;}
 if(node.nodeType!==1&&node.nodeType!==9)return;
 if(node.nodeType===1&&node.closest(excluded))return;
 const walker=doc.createTreeWalker(node,4);const texts=[];while(walker.nextNode())texts.push(walker.currentNode);texts.forEach(text);
 // Existing toolbar SVGs use the same motion treatment; previews are excluded.
 for(const svg of node.querySelectorAll('button > svg[viewBox="0 0 24 24"]'))if(!svg.closest('#canvasMount,.style-card,.template-card'))svg.classList.add('ui-icon-motion');
}
function start(){
 decorate(document.body);
 // Only newly changed subtrees are scanned, including labels reset by textContent.
 const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='characterData')decorate(r.target);else for(const n of r.addedNodes)if(n.isConnected)decorate(n);}});
 observer.observe(document.body,{childList:true,subtree:true,characterData:true});
 // These controls use plain ASCII symbols rather than emoji.
 for(const [id,name,label] of [['zoomIn','plus','Zoom in'],['zoomOut','minus','Zoom out']]){const b=document.getElementById(id);if(b){b.replaceChildren(icon(name,document));b.setAttribute('aria-label',label);}}
}
root.StudioIcons={decorate,icon};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(window);
