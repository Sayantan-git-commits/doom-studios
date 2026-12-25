/* Doom Studios video extras: speed curves, colour tables (LUT .cube files) and ready-made templates.
 * Loaded before video-editor.js. The editor, its panels and agents (through the hidden editor page) all use this one file.
 */
(()=>{'use strict';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// ---------------------------------------------------------------- speed curves
// A curve is a list of [place in the clip 0..1, speed]. It is scaled so the average speed is 1: the clip keeps its length and uses
// the same stretch of the source as without the curve, only faster in some places and slower in others.
const CURVES=[
 ['speed-up','Speed up','Starts slow and ends fast',[[0,.35],[1,1.65]]],
 ['slow-down','Slow down','Starts fast and comes to a slow finish',[[0,1.65],[1,.35]]],
 ['hero','Hero moment','Fast, a slow moment in the middle, fast again',[[0,1.7],[.38,1.7],[.5,.25],[.62,1.7],[1,1.7]]],
 ['bullet','Bullet time','Very slow in the middle, like a frozen action shot',[[0,2],[.42,2],[.47,.12],[.6,.12],[.66,2],[1,2]]],
 ['montage','Montage','Pulses fast and slow, good for cuts on the beat',[[0,1.8],[.2,.5],[.4,1.8],[.6,.5],[.8,1.8],[1,.5]]],
 ['flash-in','Flash in','Rushes in, then plays normally',[[0,3.5],[.18,1],[1,1]]],
 ['flash-out','Flash out','Plays normally, then rushes out',[[0,1],[.82,1],[1,3.5]]],
 ['ease','Smooth ease','Gently slow at both ends',[[0,.5],[.3,1.3],[.7,1.3],[1,.5]]],
].map(([id,name,about,points])=>({id,name,about,points}));
const CURVE=new Map(CURVES.map(c=>[c.id,c]));
const area=pts=>{let a=0;for(let i=1;i<pts.length;i++)a+=(pts[i][0]-pts[i-1][0])*(pts[i][1]+pts[i-1][1])/2;return a;};
/** The points of a clip's curve, cleaned and scaled to average 1, or null. */
function curveOf(ramp){if(!ramp)return null;let pts=ramp.id?CURVE.get(ramp.id)?.points:ramp.points;if(!Array.isArray(pts))return null;
 pts=pts.filter(p=>Array.isArray(p)&&Number.isFinite(+p[0])&&Number.isFinite(+p[1])).map(([t,s])=>[clamp(+t,0,1),clamp(+s,.05,8)]).sort((a,b)=>a[0]-b[0]).slice(0,16);
 if(pts.length<2)return null;if(pts[0][0]>0)pts.unshift([0,pts[0][1]]);if(pts.at(-1)[0]<1)pts.push([1,pts.at(-1)[1]]);
 const k=1/Math.max(.01,area(pts));return pts.map(([t,s])=>[t,s*k]);}
const memo=new WeakMap();const pointsOf=r=>{if(!r)return null;if(!memo.has(r))memo.set(r,curveOf(r));return memo.get(r);};
/** Speed at place p (0..1 of the clip). */
function speedAt(ramp,p){const pts=pointsOf(ramp);if(!pts)return 1;p=clamp(p,0,1);for(let i=1;i<pts.length;i++)if(p<=pts[i][0]){const [a,sa]=pts[i-1],[b,sb]=pts[i];return b>a?sa+(sb-sa)*(p-a)/(b-a):sb;}return pts.at(-1)[1];}
/** Seconds of source used after lt seconds of a clip that lasts d seconds (before the clip's own speed). */
function sourceAt(ramp,lt,d){const pts=pointsOf(ramp);if(!pts||!(d>0))return lt;const p=clamp(lt/d,0,1);let a=0;
 for(let i=1;i<pts.length;i++){const [t0,s0]=pts[i-1],[t1,s1]=pts[i];if(p<=t0)break;const e=Math.min(p,t1),se=t1>t0?s0+(s1-s0)*(e-t0)/(t1-t0):s1;a+=(e-t0)*(s0+se)/2;if(p<=t1)break;}
 return a*d;}
function cleanRamp(r,say){if(r==null)return undefined;if(typeof r==='string')r={id:r};if(r.id&&!CURVE.has(r.id)){say?.(`there is no speed curve called "${r.id}". Use ${CURVES.map(c=>c.id).join(', ')}, or {points: [[0, .5], [1, 2]]}.`);return undefined;}
 if(!r.id&&!curveOf(r)){say?.('a speed curve needs an id or at least two points [place 0..1, speed].');return undefined;}return r.id?{id:r.id}:{points:curveOf(r).map(([t,s])=>[+t.toFixed(4),+s.toFixed(4)])};}

// ---------------------------------------------------------------- colour tables (.cube LUT files)
const MAX_LUT=33;
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(s);};
const unb64=t=>{const s=atob(t),o=new Uint8Array(s.length);for(let i=0;i<s.length;i++)o[i]=s.charCodeAt(i);return o;};
/** Reads a .cube file. Bigger tables are resampled to 33 points a side, which is what most tools use for video. */
function parseCube(text,name='Colour table'){if(typeof text!=='string'||text.length>40e6)throw Error('That is not a .cube colour table.');
 let size=0,lo=[0,0,0],hi=[1,1,1],title='';const vals=[];
 for(const raw of text.split(/\r?\n/)){const line=raw.replace(/#.*/,'').trim();if(!line)continue;const w=line.split(/\s+/);
  if(w[0]==='TITLE')title=line.slice(5).trim().replace(/^"|"$/g,'');else if(w[0]==='LUT_3D_SIZE')size=+w[1];else if(w[0]==='LUT_1D_SIZE')throw Error('This is a 1D table. Use a 3D .cube file.');
  else if(w[0]==='DOMAIN_MIN')lo=w.slice(1,4).map(Number);else if(w[0]==='DOMAIN_MAX')hi=w.slice(1,4).map(Number);
  else if(/^[-+\d.eE]/.test(w[0])&&w.length>=3){vals.push(+w[0],+w[1],+w[2]);}}
 if(!(size>=2&&size<=256))throw Error('The file does not say its size (LUT_3D_SIZE).');if(vals.length!==size*size*size*3)throw Error(`The table should have ${size**3} colours and has ${vals.length/3}.`);
 if(vals.some(v=>!Number.isFinite(v)))throw Error('The table has numbers that cannot be read.');
 const n=Math.min(size,MAX_LUT),out=new Uint8Array(n*n*n*3),norm=(v,c)=>clamp((v-lo[c])/((hi[c]-lo[c])||1),0,1);
 const at=(r,g,b,c)=>vals[((b*size+g)*size+r)*3+c];
 const sample=(x,y,z,c)=>{if(n===size)return at(x,y,z,c);const f=v=>v*(size-1)/(n-1),X=f(x),Y=f(y),Z=f(z),x0=Math.floor(X),y0=Math.floor(Y),z0=Math.floor(Z),x1=Math.min(size-1,x0+1),y1=Math.min(size-1,y0+1),z1=Math.min(size-1,z0+1),dx=X-x0,dy=Y-y0,dz=Z-z0;
  const L=(a,b,k)=>a+(b-a)*k;return L(L(L(at(x0,y0,z0,c),at(x1,y0,z0,c),dx),L(at(x0,y1,z0,c),at(x1,y1,z0,c),dx),dy),L(L(at(x0,y0,z1,c),at(x1,y0,z1,c),dx),L(at(x0,y1,z1,c),at(x1,y1,z1,c),dx),dy),dz);};
 for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++)for(let c=0;c<3;c++)out[((b*n+g)*n+r)*3+c]=Math.round(norm(sample(r,g,b,c),c)*255);
 return {name:String(title||name).slice(0,80),size:n,data:b64(out)};}
const lutCache=new Map();
/** {size, rgb} of a table kept in the project, ready for the colour shader. */
function lutData(id){const t=window.DoomVideo?.project?.luts?.[id];if(!t||typeof t.data!=='string')return null;const key=id+':'+t.data.length+':'+t.data.slice(0,24);
 if(!lutCache.has(key)){try{const rgb=unb64(t.data);if(rgb.length!==t.size**3*3)return null;lutCache.set(key,{size:t.size,rgb,key});}catch(_){return null;}}return lutCache.get(key);}
function cleanLuts(luts,say){if(luts==null)return undefined;const out={};for(const [id,t] of Object.entries(luts||{}).slice(0,20)){if(!/^[\w-]{1,40}$/.test(id)||!t||!Number.isInteger(t.size)||t.size<2||t.size>MAX_LUT||typeof t.data!=='string'){say?.(`colour table "${id}" is not right: send {name, size (2-33), data (base64 RGB bytes)}.`);continue;}
  try{if(unb64(t.data).length!==t.size**3*3)throw 0;}catch(_){say?.(`colour table "${id}" has the wrong amount of data for size ${t.size}.`);continue;}out[id]={name:String(t.name||id).slice(0,80),size:t.size,data:t.data};}
 return Object.keys(out).length?out:undefined;}

// ---------------------------------------------------------------- templates
// Each layout is a list of scenes; each colour way pairs an artistic background with text designs in matching colours.
// Each way names its colours in order of preference; every kind of text design has its own set, so the closest one is used.
// The last number is the background's exposure: the brighter backgrounds are turned down so titles stay readable on every part of them.
const WAYS=[['Solar Ember','ember','Warm orange',['ember','marigold','copper','signal','cream'],.6],['Cobalt Midnight','ocean','Deep blue',['ice','ocean','sapphire','teal','cream'],.9],
 ['Champagne Noir','gold','Black and gold',['gold','marigold','bronze','copper','cream'],.55],['Emerald Atmosphere','emerald','Green',['cream','leaf','emerald','lime','teal'],.9],
 ['Obsidian Silver','silver','Silver',['silver','steel','ice','cream','ink','ocean'],.6],['Chromatic Lime','lime','Lime',['lime','leaf','cream','marigold'],.6]];
const T=(text,design,y,o={})=>({text,design,y,...o});
const LAYOUTS=[
 ['launch','Product launch','Launch','Introduce a new product in three beats',[
  {d:3,tr:'dissolve',cam:'push-in-gentle',t:[T('Introducing\nYour product','titles-small-line-first',.48,{tin:'rise-line-by-line'})]},
  {d:3.5,tr:'wipe/left-soft',t:[T('Faster, simpler, yours','titles-headline-and-line',.48,{tin:'rise-line-by-line'}),T('One line on why it matters','name-bars-side-line',.62,{tin:'slide-from-left-word-by-word',at:.6})]},
  {d:3,tr:'flash/white-soft',cam:'pull-out-gentle',t:[T('Available now','titles-colour-block',.45,{tin:'pop-word-by-word'}),T('Shop now','buttons-pill',.6,{tin:'springy-pop-word-by-word',at:.5})]}]],
 ['sale','Big sale','Sale','Announce an offer with a strong call to action',[
  {d:2.5,tr:'dissolve',t:[T('Weekend sale','labels-burst',.4,{tin:'springy-pop-letter-by-letter'})]},
  {d:3,tr:'punch/hard',cam:'punch-in-early-big',t:[T('Up to\n50% off','titles-small-line-first',.44,{tin:'slam-line-by-line',size:190}),T('On everything in store','name-bars-underline',.6,{tin:'rise-word-by-word',at:.7})]},
  {d:3,tr:'push/left-bounce',t:[T('Sunday\nlast day','dates-calendar-card',.42,{tin:'pop-line-by-line'}),T('Shop now','buttons-arrow',.64,{tin:'springy-pop-word-by-word',at:.5})]}]],
 ['quote','Quote','Quote','Share a quote with the name of who said it',[
  {d:5,tr:'dissolve',cam:'push-in-gentle',t:[T('Make it simple, but significant.','quotes-big-mark',.46,{tin:'rise-word-by-word'}),T('Your name','quotes-with-a-name',.66,{tin:'slide-from-left-word-by-word',at:2})]},
  {d:2.5,tr:'blurfade/medium',t:[T('Follow for more','buttons-outlined-pill',.5,{tin:'pop-word-by-word'})]}]],
 ['tips','Three tips','Tips','A heading and three tips, one per scene',[
  {d:2.5,tr:'dissolve',t:[T('3 tips to\nWork smarter','titles-small-line-first',.48,{tin:'rise-line-by-line'})]},
  {d:3,tr:'push/left-bounce',t:[T('1','numbers-step',.36,{tin:'pop-letter-by-letter',size:150}),T('Plan the day the night before','lists-card',.54,{tin:'rise-word-by-word',at:.3})]},
  {d:3,tr:'push/left-bounce',t:[T('2','numbers-step',.36,{tin:'pop-letter-by-letter',size:150}),T('Do the hardest task first','lists-card',.54,{tin:'rise-word-by-word',at:.3})]},
  {d:3,tr:'push/left-bounce',t:[T('3','numbers-step',.36,{tin:'pop-letter-by-letter',size:150}),T('Stop at a set time','lists-card',.54,{tin:'rise-word-by-word',at:.3})]},
  {d:2.5,tr:'flash/white-soft',t:[T('Save this for later','buttons-pill',.5,{tin:'springy-pop-word-by-word'})]}]],
 ['event','Event invite','Event','Invite people with the date and place',[
  {d:3,tr:'dissolve',cam:'push-in-gentle',t:[T('Save the date\n24 December','dates-save-the-date',.46,{tin:'rise-line-by-line'})]},
  {d:3.5,tr:'iris/octagon-opening',t:[T('7 pm','dates-event-ticket',.44,{tin:'pop-word-by-word'}),T('Your venue, Your city','name-bars-side-line',.6,{tin:'slide-from-left-word-by-word',at:.6})]},
  {d:3,tr:'dissolve',t:[T('Book your seat','buttons-arrow',.5,{tin:'springy-pop-word-by-word'})]}]],
 ['countdown','Countdown','Event','Count down to something going live',[
  {d:1,tr:'dissolve',t:[T('3','numbers-big-number',.48,{tin:'slam-letter-by-letter'})]},
  {d:1,tr:'punch/hard',t:[T('2','numbers-big-number',.48,{tin:'slam-letter-by-letter'})]},
  {d:1,tr:'punch/hard',t:[T('1','numbers-big-number',.48,{tin:'slam-letter-by-letter'})]},
  {d:3,tr:'flash/white-strong',cam:'punch-in-early-small',t:[T('We are live','neon-tube-sign',.46,{tin:'pop-letter-by-letter'}),T('Join now','buttons-play',.62,{tin:'springy-pop-word-by-word',at:.6})]}]],
 ['hiring','We are hiring','Team','Announce an open role',[
  {d:3,tr:'dissolve',t:[T('We are hiring','titles-colour-block',.46,{tin:'slam-word-by-word'})]},
  {d:3.5,tr:'wipe/up-soft',t:[T('Product designer','titles-headline-and-line',.44,{tin:'rise-word-by-word'}),T('Remote · Full time','labels-tag',.58,{tin:'pop-word-by-word',at:.5})]},
  {d:3,tr:'dissolve',t:[T('Apply today','buttons-arrow',.5,{tin:'springy-pop-word-by-word'})]}]],
 ['review','Customer review','Proof','Show what a customer said',[
  {d:5,tr:'dissolve',cam:'push-in-gentle',t:[T('“Saved us hours every week.”','quotes-speech-bubble',.44,{tin:'rise-word-by-word'}),T('Customer name, Company','name-bars-dark-card',.62,{tin:'slide-from-left-word-by-word',at:1.6})]},
  {d:2.5,tr:'blurfade/light',t:[T('Try it free','buttons-pill',.5,{tin:'springy-pop-word-by-word'})]}]],
 ['festival','Festival greeting','Greeting','Wish people well for a festival, in English and Hindi',[
  {d:3.5,tr:'dissolve',cam:'push-in-gentle',t:[T('शुभ दीपावली','hindi-headline',.44,{tin:'rise-letter-by-letter'}),T('Happy Diwali','handwritten-brush-stroke',.58,{tin:'rise-word-by-word',at:.8})]},
  {d:3,tr:'shine/up-right-gold',t:[T('From all of us','name-bars-underline',.5,{tin:'rise-word-by-word'})]}]],
 ['stat','Big number','Proof','One number and what it means',[
  {d:4,tr:'dissolve',cam:'punch-in-halfway-small',t:[T('10,000+\nhappy customers','numbers-number-and-label',.46,{tin:'pop-line-by-line',size:180})]},
  {d:3,tr:'push/down-snap',t:[T('Join them today','buttons-arrow',.5,{tin:'springy-pop-word-by-word'})]}]],
 ['how-to','How to','Tips','A short how-to in steps',[
  {d:2.5,tr:'dissolve',t:[T('How to\nMake the perfect chai','titles-small-line-first',.48,{tin:'rise-line-by-line'})]},
  {d:3,tr:'cover/left-snap',t:[T('Step 1','labels-tape',.36,{tin:'pop-word-by-word'}),T('Boil water with ginger','lists-with-a-heading',.52,{tin:'rise-word-by-word',at:.3})]},
  {d:3,tr:'cover/left-snap',t:[T('Step 2','labels-tape',.36,{tin:'pop-word-by-word'}),T('Add tea leaves and milk','lists-with-a-heading',.52,{tin:'rise-word-by-word',at:.3})]},
  {d:3,tr:'cover/left-snap',t:[T('Step 3','labels-tape',.36,{tin:'pop-word-by-word'}),T('Simmer, strain, enjoy','lists-with-a-heading',.52,{tin:'rise-word-by-word',at:.3})]}]],
 ['opening','Film opening','Story','A cinematic opening title for a story or vlog',[
  {d:3.5,tr:'dissolve',cam:'push-in-gentle',t:[T('A film by Your name','cinema-film-and-director',.5,{tin:'rise-line-by-line'})]},
  {d:3.5,tr:'letterbox/up-and-down',t:[T('Mumbai, 6 am','cinema-place-and-time',.5,{tin:'rise-word-by-word'})]},
  {d:3,tr:'dissolve',cam:'pull-out-gentle',t:[T('Chapter one\nThe beginning','cinema-chapter',.5,{tin:'rise-line-by-line'})]}]],
].map(([id,name,group,about,scenes])=>({id,name,group,about,scenes}));
/** The closest text design in the wanted colour: the design id with its colour, else any colour of it. */
function design(base,colours){const VT=window.StudioVideoText;if(!VT)return base;for(const c of [...colours,'cream','ember'])if(VT.get(`${base}-${c}`))return `${base}-${c}`;return VT.LIST.find(d=>d.id.startsWith(base+'-'))?.id||null;}
const TEMPLATES=LAYOUTS.flatMap(L=>WAYS.map(([bg,colour,way,colours,exposure])=>({exposure,id:`${L.id}-${colour}-${bg.split(' ')[0].toLowerCase()}`,layout:L.id,name:`${L.name} · ${way}`,group:L.group,about:L.about,background:bg,colour,colours,seconds:+L.scenes.reduce((a,s)=>a+s.d,0).toFixed(2),scenes:L.scenes.length})));
const TEMPLATE=new Map(TEMPLATES.map(t=>[t.id,t]));
/** A full project from a template. texts replaces the words in order ([] keeps them); canvas is reel, portrait, square or landscape. */
/** A template's background as the project format takes it: the named artistic background with the template's exposure. */
const backgroundOf=t=>({preset:t.background,exposure:t.exposure});
const SHAPES={reel:1920,portrait:1350,square:1080,landscape:1080};
function template(id,{texts=[],canvas='reel',name}={}){const t=TEMPLATE.get(id);if(!t)throw Error(`There is no template called "${id}". Ask for the list of templates.`);if(!SHAPES[canvas])throw Error('Shape is reel, portrait, square or landscape.');
 // text sizes are pixels, so on a shorter frame the same gap is a bigger share of the height
 const k=Math.min(1.8,1920/SHAPES[canvas]),at_=y=>+Math.min(.92,Math.max(.08,.5+(y-.5)*k)).toFixed(3),bg=backgroundOf(t);
 const L=LAYOUTS.find(l=>l.id===t.layout),clips=[];let at=0,n=0;const FX=window.StudioFx,TR=window.StudioTransitions;
 L.scenes.forEach((s,i)=>{const trans=i&&TR?.get?.(s.tr)?{id:s.tr,d:.6}:undefined;
  clips.push({id:`bg${i+1}`,kind:'atmosphere',track:'v1',start:+at.toFixed(3),duration:s.d,params:JSON.parse(JSON.stringify(bg)),...(trans?{trans}:{}),...(s.cam&&FX?.get?.('camera',s.cam)?{camera:{id:s.cam}}:{})});
  s.t.forEach((x,j)=>{const words=typeof texts[n]==='string'&&texts[n].trim()?texts[n]:x.text;n++;const d=design(x.design,t.colours),delay=x.at||0;
   clips.push({id:`t${i+1}${String.fromCharCode(97+j)}`,kind:'text',track:j?'o2':'o1',start:+(at+delay+.15).toFixed(3),duration:+Math.max(.6,s.d-delay-.25).toFixed(3),text:words,...(d?{design:d}:{}),x:.5,y:at_(x.y),width:.86,align:'center',...(x.size?{size:x.size}:{}),...(x.tin&&FX?.get?.('text',x.tin)?{tin:{id:x.tin,d:.8}}:{})});});
  at+=s.d;});
 return {version:1,name:name||t.name,canvas:{preset:canvas,fps:30,background:'#000000'},clips,template:id};}
const textsOf=id=>{const t=TEMPLATE.get(id);return t?LAYOUTS.find(l=>l.id===t.layout).scenes.flatMap(s=>s.t.map(x=>x.text)):[];};

const api={backgroundOf,CURVES,speedAt,sourceAt,curveOf,cleanRamp,parseCube,lutData,cleanLuts,TEMPLATES,LAYOUTS,WAYS,template,textsOf,
 catalog:()=>({speedCurves:CURVES.map(({id,name,about})=>({id,name,about})),templates:TEMPLATES.map(({id,name,group,about,seconds,scenes})=>({id,name,group,about,seconds,scenes,texts:textsOf(id)}))})};
(typeof window==='undefined'?globalThis:window).StudioVideoPro=api;
})();
