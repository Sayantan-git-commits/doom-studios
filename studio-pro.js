(function(root){'use strict';
// Drawing and checking for the pro editing properties: text spacing and effects, mixed styles, curved text,
// gradient fills, photo crop, frames and adjustments, flips, drop shadows and pen paths.
// core.js calls in here only when a layer uses one of these properties, so older posters draw exactly as before.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const uid=(t,k)=>'p'+String(t.id||'x').replace(/[^a-z0-9_-]/gi,'')+'-'+k;
const TEXT_EFFECTS=['none','hollow','outline','lift','shadow','neon','glitch','echo','splice','highlight'];
const CASES=['none','upper','lower','title'];
const LISTS=['none','bullet','number'];
const FRAMES=['rectangle','rounded','circle','arch','hexagon','pentagon','octagon','diamond','triangle','star','heart','blob','semicircle','leaf','teardrop','parallelogram'];
const ANIMS=['none','fade','rise','drop','pop','slide-left','slide-right','zoom','spin','typewriter'];
const FILTER_KEYS={brightness:[-100,100],contrast:[-100,100],saturation:[-100,100],warmth:[-100,100],hue:[-180,180],blur:[0,30],sharpen:[0,100],vignette:[0,100],grayscale:[0,100],sepia:[0,100]};
const PRESETS={
 none:{},vivid:{saturation:35,contrast:15},warm:{warmth:40,saturation:8},cool:{warmth:-40,brightness:4},mono:{grayscale:100,contrast:10},
 noir:{grayscale:100,contrast:45,brightness:-8,vignette:45},vintage:{sepia:45,contrast:-10,saturation:-15,vignette:30},fade:{contrast:-25,brightness:10,saturation:-20},
 dramatic:{contrast:40,saturation:-10,vignette:50},soft:{contrast:-12,brightness:8,blur:0.6},sunset:{warmth:55,saturation:20,hue:-8},crisp:{sharpen:45,contrast:12},
 film:{sepia:18,contrast:8,saturation:-12,vignette:25},pop:{saturation:60,contrast:22,brightness:4}
};
const lineHeight=t=>Number.isFinite(t.lineHeight)?t.lineHeight:1.22;
function titleCase(s){return s.replace(/\b(\p{L})(\p{L}*)/gu,(m,a,b)=>a.toUpperCase()+b.toLowerCase());}
function displayText(t){let s=String(t.text??'');const c=t.textCase;if(c==='upper')s=s.toUpperCase();else if(c==='lower')s=s.toLowerCase();else if(c==='title')s=titleCase(s);
 if(t.list==='bullet'||t.list==='number'){let n=0;s=s.split('\n').map(l=>l.trim()?(t.list==='bullet'?'• ':(++n)+'. ')+l:l).join('\n');}return s;}
function handlesText(t){return ['letterSpacing','lineHeight','underline','strike','effect','gradient','curve','runs','textCase','list'].some(k=>t[k]!==undefined&&t[k]!==false&&t[k]!=='none'&&t[k]!==0);}
function gradientDef(id,g,w,h){const a=((g.angle??90)-90)*Math.PI/180,cx=w/2,cy=h/2,r=Math.abs(Math.cos(a))*w/2+Math.abs(Math.sin(a))*h/2;
 if(g.type==='radial')return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${Math.max(w,h)*.6}"><stop offset="0" stop-color="${esc(g.from)}"/><stop offset="1" stop-color="${esc(g.to)}"/></radialGradient>`;
 return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${(cx-Math.cos(a)*r).toFixed(1)}" y1="${(cy-Math.sin(a)*r).toFixed(1)}" x2="${(cx+Math.cos(a)*r).toFixed(1)}" y2="${(cy+Math.sin(a)*r).toFixed(1)}"><stop offset="0" stop-color="${esc(g.from)}"/>${g.via?`<stop offset=".5" stop-color="${esc(g.via)}"/>`:''}<stop offset="1" stop-color="${esc(g.to)}"/></linearGradient>`;}

// ----- Text -----
function textSvg(t,H){
 const size=t.size,lh=lineHeight(t),lines=H.wrappedLines(t),anchor=t.align==='center'?'middle':t.align==='right'?'end':'start',x=t.align==='center'?t.w/2:t.align==='right'?t.w:0;
 let defs='',fill=esc(t.color);
 if(pro(t)){defs+=gradientDef(uid(t,'g'),t.gradient,t.w,Math.max(t.h,size*lh*lines.length));fill=`url(#${uid(t,'g')})`;}
 const deco=[t.underline&&'underline',t.strike&&'line-through'].filter(Boolean).join(' ');
 const font=`font-family="${esc(H.fontFamilyStack(t.font).replace(/"/g,"'"))}" font-weight="${t.weight}" font-size="${size}" font-style="${t.italic?'italic':'normal'}"${t.letterSpacing?` letter-spacing="${t.letterSpacing}"`:''}${deco?` text-decoration="${deco}"`:''}`;
 const ec=t.effectColor||null,effect=t.effect||'none';
 // Curved text: one line along an arc.
 if(t.curve){const s=Math.abs(t.curve)/100*t.w*.5,R=(t.w*t.w/4+s*s)/(2*s),up=t.curve>0,y0=up?size*.9+s:size*.9,id=uid(t,'arc');
  defs+=`<path id="${id}" d="M 0 ${y0.toFixed(1)} A ${R.toFixed(1)} ${R.toFixed(1)} 0 0 ${up?1:0} ${t.w} ${y0.toFixed(1)}" fill="none"/>`;
  const str=esc(lines.join(' '));const body=(f,extra='')=>`<text fill="${f}" ${font} text-anchor="middle"${extra}><textPath href="#${id}" startOffset="50%">${str}</textPath></text>`;
  return `<defs>${defs}</defs>`+effectStack(t,body,fill,ec,size);}
 // Mixed styles: runs cover the original text; map each wrapped line back to its characters.
 const full=displayText(t);let ptr=0;const starts=lines.map(l=>{const i=full.indexOf(l,ptr);const at=i<0?ptr:i;ptr=at+l.length;return at;});
 const runs=Array.isArray(t.runs)&&t.list!=='bullet'&&t.list!=='number'?runsAt(t):null;
 const spans=(colorOverride)=>lines.map((l,i)=>{const y=(size*.89+i*size*lh).toFixed(1);if(!runs||colorOverride)return `<tspan x="${x}" y="${y}">${esc(l)}</tspan>`;
  let out='',a=starts[i];for(const r of runs){const s=Math.max(r.start,a),e=Math.min(r.end,a+l.length);if(e<=s)continue;const piece=l.slice(s-a,e-a);const at=[r.weight&&` font-weight="${r.weight}"`,r.italic&&' font-style="italic"',r.color&&` fill="${esc(r.color)}"`,(r.underline||r.strike)&&` text-decoration="${[r.underline&&'underline',r.strike&&'line-through'].filter(Boolean).join(' ')}"`].filter(Boolean).join('');out+=at?`<tspan${at}>${esc(piece)}</tspan>`:esc(piece);}
  return `<tspan x="${x}" y="${y}">${out}</tspan>`;}).join('');
 let pre='';
 if(effect==='highlight'){const pad=size*.14,hc=esc(ec||'#ffe14d');lines.forEach((l,i)=>{if(!l)return;const w=H.measureTextWidth(l,t),lx=t.align==='center'?x-w/2:t.align==='right'?x-w:0,ly=i*size*lh+size*.08;pre+=`<rect x="${(lx-pad).toFixed(1)}" y="${ly.toFixed(1)}" width="${(w+pad*2).toFixed(1)}" height="${(size*1.02).toFixed(1)}" rx="${(size*.12).toFixed(1)}" fill="${hc}"/>`;});}
 const body=(f,extra='',plain=false)=>`<text fill="${f}" ${font} text-anchor="${anchor}"${extra}>${spans(plain)}</text>`;
 return (defs?`<defs>${defs}</defs>`:'')+pre+effectStack(t,body,fill,ec,size);
}
function runsAt(t){const out=[];let pos=0;for(const r of t.runs){const len=String(r.text??'').length;out.push({...r,start:pos,end:pos+len});pos+=len;}return out;}
function effectStack(t,body,fill,ec,size){
 const e=t.effect||'none',o=v=>(v*size).toFixed(1),sw=Math.max(1.5,size*.035).toFixed(1);
 const stroke=(c,w)=>` stroke="${esc(c)}" stroke-width="${w}" stroke-linejoin="round" paint-order="stroke fill"`;
 switch(e){
 case 'hollow':return body('none',stroke(ec||t.color,sw),true);
 case 'outline':return body(fill,stroke(ec||'#111111',(size*.07).toFixed(1)));
 case 'lift':return `<g style="filter:drop-shadow(0 ${o(.05)}px ${o(.1)}px rgba(0,0,0,.38))">${body(fill)}</g>`;
 case 'shadow':return `<g transform="translate(${o(.06)} ${o(.06)})">${body(esc(ec||'#000000'),'',true)}</g>`+body(fill);
 case 'neon':{const c=esc(ec||t.color);return `<g style="filter:drop-shadow(0 0 ${o(.08)}px ${c}) drop-shadow(0 0 ${o(.2)}px ${c})">${body(fill,stroke(ec||t.color,(size*.02).toFixed(1)))}</g>`;}
 case 'glitch':return `<g opacity=".85"><g transform="translate(${o(-.035)} 0)">${body('#00e5ff','',true)}</g><g transform="translate(${o(.035)} 0)">${body('#ff2bd6','',true)}</g></g>`+body(fill);
 case 'echo':{const c=esc(ec||t.color);return [.45,.3,.15].map((op,i)=>`<g opacity="${op}" transform="translate(${o(.07*(3-i))} ${o(.07*(3-i))})">${body(c,'',true)}</g>`).join('')+body(fill);}
 case 'splice':return `<g transform="translate(${o(.07)} ${o(.07)})">${body('none',stroke(ec||t.color,sw),true)}</g>`+body(fill);
 default:return body(fill);}
}

// ----- Images -----
function handlesImage(t){return !!(t.frame||t.zoom>1||t.fit==='cover'||t.filters||t.preset||t.border||Number.isFinite(t.focusX)||Number.isFinite(t.focusY)||(t.radius>0));}
function filterValues(t){return {...(PRESETS[t.preset]||{}),...(t.filters||{})};}
function filterDef(id,f){const p=[];let src='SourceGraphic',n=0;const step=s=>{const out='r'+(n++);p.push(s.replace('IN',src).replace('OUT',out));src=out;};
 if(f.blur)step(`<feGaussianBlur in="IN" stdDeviation="${f.blur}" result="OUT"/>`);
 if(f.brightness||f.contrast){const sl=1+(f.contrast||0)/100,ic=(f.brightness||0)/250+.5*(1-sl);step(`<feComponentTransfer in="IN" result="OUT">${['R','G','B'].map(c=>`<feFunc${c} type="linear" slope="${sl.toFixed(3)}" intercept="${ic.toFixed(3)}"/>`).join('')}</feComponentTransfer>`);}
 const sat=(1+(f.saturation||0)/100)*(1-(f.grayscale||0)/100);if(sat!==1)step(`<feColorMatrix in="IN" type="saturate" values="${Math.max(0,sat).toFixed(3)}" result="OUT"/>`);
 if(f.hue)step(`<feColorMatrix in="IN" type="hueRotate" values="${f.hue}" result="OUT"/>`);
 if(f.warmth){const k=f.warmth/300;step(`<feColorMatrix in="IN" type="matrix" values="${1+k} 0 0 0 0 0 1 0 0 0 0 0 ${1-k} 0 0 0 0 0 1 0" result="OUT"/>`);}
 if(f.sepia){const a=f.sepia/100,m=[.393,.769,.189,.349,.686,.168,.272,.534,.131],I=[1,0,0,0,1,0,0,0,1],v=m.map((x,i)=>(I[i]+(x-I[i])*a).toFixed(3));step(`<feColorMatrix in="IN" type="matrix" values="${v[0]} ${v[1]} ${v[2]} 0 0 ${v[3]} ${v[4]} ${v[5]} 0 0 ${v[6]} ${v[7]} ${v[8]} 0 0 0 0 0 1 0" result="OUT"/>`);}
 if(f.sharpen){const k=(f.sharpen/100*.7).toFixed(3);step(`<feConvolveMatrix in="IN" order="3" preserveAlpha="true" kernelMatrix="0 -${k} 0 -${k} ${(1+4*k).toFixed(3)} -${k} 0 -${k} 0" result="OUT"/>`);}
 return p.length?`<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${p.join('')}</filter>`:'';}
function outlineOf(Shapes,shape,w,h,radius,color,width){const g=Shapes.draw({shape,w,h,color:'#000000',radius});const inner=g.replace(/^<g[^>]*>/,'').replace(/<\/g>$/,'');return `<g fill="none" stroke="${esc(color)}" stroke-width="${width}">${inner}</g>`;}
function imageSvg(t,H){
 const w=t.w,h=t.h,z=Math.max(1,t.zoom||1),cover=!!(t.frame||z>1||t.fit==='cover'||Number.isFinite(t.focusX)||Number.isFinite(t.focusY));
 const fx=Number.isFinite(t.focusX)?t.focusX:.5,fy=Number.isFinite(t.focusY)?t.focusY:.5;
 const iw=w*z,ih=h*z,ix=-(iw-w)*fx,iy=-(ih-h)*fy,f=filterValues(t);let defs='';
 const fd=filterDef(uid(t,'f'),f);if(fd)defs+=fd;
 const frame=t.frame||(t.radius>0?'rounded':null);
 let clip='';if(frame){defs+=`<mask id="${uid(t,'m')}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/>${H.Shapes.draw({shape:frame,w,h,color:'#ffffff',radius:t.radius})}</mask>`;clip=` mask="url(#${uid(t,'m')})"`;}
 else if(cover){defs+=`<clipPath id="${uid(t,'c')}"><rect width="${w}" height="${h}"/></clipPath>`;clip=` clip-path="url(#${uid(t,'c')})"`;}
 let vig='';if(f.vignette){defs+=`<radialGradient id="${uid(t,'v')}" cx="50%" cy="50%" r="72%"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${(f.vignette/100*.85).toFixed(2)}"/></radialGradient>`;vig=`<rect width="${w}" height="${h}" fill="url(#${uid(t,'v')})"/>`;}
 const img=`<image href="${esc(t.src)}" x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" width="${iw.toFixed(1)}" height="${ih.toFixed(1)}" preserveAspectRatio="xMidYMid ${cover?'slice':'meet'}"${fd?` filter="url(#${uid(t,'f')})"`:''}/>`;
 const border=t.border&&t.border.width>0?outlineOf(H.Shapes,frame||'rectangle',w,h,t.radius,t.border.color||'#ffffff',t.border.width):'';
 return `<defs>${defs}</defs><g${clip}>${img}${vig}</g>${border}`;
}

// ----- Shapes -----
const pro=t=>!!t.gradient&&typeof t.gradient==='object'; // gradient:true is a chart shape's own fade, drawn by core
function isPath(t){return t.shape==='path'&&typeof t.d==='string';}
function shapeSvg(t,Shapes){
 if(isPath(t)){const pw=t.pathW||t.w,ph=t.pathH||t.h,fill=t.noFill?'none':(pro(t)?`url(#${uid(t,'g')})`:esc(t.color));
  return (pro(t)?`<defs>${gradientDef(uid(t,'g'),t.gradient,pw,ph)}</defs>`:'')+`<path d="${esc(t.d)}" transform="scale(${(t.w/pw).toFixed(5)} ${(t.h/ph).toFixed(5)})" fill="${fill}" fill-rule="${t.fillRule==='nonzero'?'nonzero':'evenodd'}" stroke="${esc(t.stroke||t.color)}" stroke-width="${t.strokeWidth||0}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/>`;}
 let g=Shapes.draw(t);
 if(t.noFill)g=g.replace(/^<g fill="[^"]*"/,'<g fill="none"');
 else if(pro(t)){g=`<defs>${gradientDef(uid(t,'g'),t.gradient,t.w,t.h)}</defs>`+g.replace(/^<g fill="[^"]*"/,`<g fill="url(#${uid(t,'g')})"`);}
 return g;
}

// ----- Every layer: flips and drop shadow -----
function wrap(t,content){
 if(t.dropShadow){const d=t.dropShadow,c=d.color||'#000000',op=d.opacity??.35;const rgb=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).join(',');content=`<g style="filter:drop-shadow(${d.x??0}px ${d.y??8}px ${d.blur??16}px rgba(${rgb},${op}))">${content}</g>`;}
 if(t.flipX||t.flipY)content=`<g transform="translate(${t.flipX?t.w:0} ${t.flipY?t.h:0}) scale(${t.flipX?-1:1} ${t.flipY?-1:1})">${content}</g>`;
 return content;
}

// ----- Uploaded fonts travel inside the design, so every export and every computer shows them -----
const FONT_DATA=/^data:(font\/(ttf|otf|woff|woff2)|application\/(font-woff|x-font-ttf|octet-stream|vnd\.ms-opentype));base64,[A-Za-z0-9+/=]+$/;
function fontFaces(s){if(!Array.isArray(s.customFonts)||!s.customFonts.length)return '';return '<style>'+s.customFonts.map(f=>`@font-face{font-family:'${String(f.family).replace(/[^\w \-]/g,'')}';src:url(${f.src});font-weight:${f.weight||'100 900'};font-style:${f.style||'normal'}}`).join('')+'</style>';}
// ----- Checks -----
const hex=v=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v);
function validateLayer(t,num){
 const bad=m=>{throw Error(m);};
 for(const k of ['flipX','flipY','underline','strike','noFill'])if(t[k]!==undefined&&typeof t[k]!=='boolean')bad('Invalid '+k+'.');
 if(t.group!==undefined&&(typeof t.group!=='string'||!/^[a-z0-9_-]{1,60}$/i.test(t.group)))bad('Invalid group.');
 if(t.letterSpacing!==undefined&&!num(t.letterSpacing,-50,300))bad('Letter spacing must be between -50 and 300.');
 if(t.lineHeight!==undefined&&!num(t.lineHeight,.5,4))bad('Line height must be between 0.5 and 4.');
 if(t.textCase!==undefined&&!CASES.includes(t.textCase))bad('Text case is one of '+CASES.join(', ')+'.');
 if(t.list!==undefined&&!LISTS.includes(t.list))bad('List is one of '+LISTS.join(', ')+'.');
 if(t.effect!==undefined&&!TEXT_EFFECTS.includes(t.effect))bad('Text effect is one of '+TEXT_EFFECTS.join(', ')+'.');
 if(t.effectColor!==undefined&&!hex(t.effectColor))bad('Invalid effect colour.');
 if(t.curve!==undefined&&!num(t.curve,-100,100))bad('Curve must be between -100 and 100.');
 if(t.gradient!==undefined&&t.gradient!==true&&(!t.gradient||!hex(t.gradient.from)||!hex(t.gradient.to)||(t.gradient.via!==undefined&&!hex(t.gradient.via))||(t.gradient.angle!==undefined&&!num(t.gradient.angle,-360,360))||(t.gradient.type!==undefined&&!['linear','radial'].includes(t.gradient.type))))bad('A gradient needs from and to colours (#rrggbb), and an optional angle.');
 if(t.runs!==undefined){if(!Array.isArray(t.runs)||t.runs.length>400)bad('Invalid text styles.');let s='';for(const r of t.runs){if(!r||typeof r.text!=='string')bad('Each text style needs its text.');if(r.weight!==undefined&&![100,200,300,400,500,600,700,800,900].includes(r.weight))bad('Invalid run weight.');if(r.color!==undefined&&!hex(r.color))bad('Invalid run colour.');for(const k of ['italic','underline','strike'])if(r[k]!==undefined&&typeof r[k]!=='boolean')bad('Invalid run style.');s+=r.text;}if(s!==t.text)bad('Styled pieces must add up to the text exactly.');}
 if(t.frame!==undefined&&!FRAMES.includes(t.frame))bad('Frame is one of '+FRAMES.join(', ')+'.');
 if(t.zoom!==undefined&&!num(t.zoom,1,8))bad('Zoom must be between 1 and 8.');
 for(const k of ['focusX','focusY'])if(t[k]!==undefined&&!num(t[k],0,1))bad(k+' must be between 0 and 1.');
 if(t.fit!==undefined&&!['contain','cover'].includes(t.fit))bad('Fit is contain or cover.');
 if(t.preset!==undefined&&!Object.hasOwn(PRESETS,t.preset))bad('Photo look is one of '+Object.keys(PRESETS).join(', ')+'.');
 if(t.filters!==undefined){if(!t.filters||typeof t.filters!=='object')bad('Invalid photo adjustments.');for(const [k,v] of Object.entries(t.filters)){if(!FILTER_KEYS[k])bad('Unknown adjustment '+k+'. Use '+Object.keys(FILTER_KEYS).join(', ')+'.');if(!num(v,...FILTER_KEYS[k]))bad(k+' must be between '+FILTER_KEYS[k].join(' and ')+'.');}}
 if(t.border!==undefined&&(!t.border||!num(t.border.width,0,80)||(t.border.color!==undefined&&!hex(t.border.color))))bad('A border needs a width (0 to 80) and a colour.');
 if(t.dropShadow!==undefined&&(!t.dropShadow||['x','y'].some(k=>t.dropShadow[k]!==undefined&&!num(t.dropShadow[k],-200,200))||(t.dropShadow.blur!==undefined&&!num(t.dropShadow.blur,0,200))||(t.dropShadow.opacity!==undefined&&!num(t.dropShadow.opacity,0,1))||(t.dropShadow.color!==undefined&&!hex(t.dropShadow.color))))bad('Invalid drop shadow.');
 if(t.anim!==undefined&&(!t.anim||!ANIMS.includes(t.anim.type)||(t.anim.delay!==undefined&&!num(t.anim.delay,0,60))||(t.anim.duration!==undefined&&!num(t.anim.duration,.1,20))))bad('Animation is one of '+ANIMS.join(', ')+' with optional delay and duration in seconds.');
 if(t.shape==='path'&&(typeof t.d!=='string'||t.d.length>60000||!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(t.d)||(t.pathW!==undefined&&!num(t.pathW,.01,100000))||(t.pathH!==undefined&&!num(t.pathH,.01,100000))))bad('A path needs SVG path data.');
 if(t.fillRule!==undefined&&!['evenodd','nonzero'].includes(t.fillRule))bad('Invalid fill rule.');
 if(t.autoLayout!==undefined){const a=t.autoLayout;if(!a||!['row','column'].includes(a.direction)||!Array.isArray(a.children)||!a.children.every(x=>typeof x==='string')||(a.gap!==undefined&&!num(a.gap,0,2000))||(a.padding!==undefined&&!num(a.padding,0,2000))||(a.align!==undefined&&!['start','center','end'].includes(a.align)))bad('Auto layout needs a direction (row or column) and its children.');}
 if(t.symbol!==undefined&&(!t.symbol||typeof t.symbol.id!=='string'||!Number.isInteger(t.symbol.part)))bad('Invalid component link.');
 if(t.name!==undefined&&typeof t.name!=='string')bad('Invalid layer name.');
}
function validateState(s,validate){
 if(s.pages!==undefined){if(!Array.isArray(s.pages)||s.pages.length<1||s.pages.length>60)throw Error('A design has 1 to 60 pages.');if(!Number.isInteger(s.page)||s.page<0||s.page>=s.pages.length)throw Error('Invalid current page.');s.pages.forEach((p,i)=>{if(i===s.page)return;if(!p||!Array.isArray(p.layers)||!p.background)throw Error('Invalid page '+(i+1)+'.');validate({version:1,canvas:s.canvas,background:p.background,layers:p.layers});});}
 if(s.customFonts!==undefined){if(!Array.isArray(s.customFonts)||s.customFonts.length>12)throw Error('A design holds at most 12 uploaded fonts.');let total=0;for(const f of s.customFonts){if(!f||typeof f.family!=='string'||!/^[\w \-]{1,60}$/.test(f.family)||typeof f.src!=='string'||!FONT_DATA.test(f.src))throw Error('Each uploaded font needs a name (letters, numbers, spaces) and its font file.');total+=f.src.length;}if(total>16e6)throw Error('Uploaded fonts in one design may total about 12 MB.');}
 if(s.symbols!==undefined&&(!Array.isArray(s.symbols)||s.symbols.length>200||!s.symbols.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&Array.isArray(x.layers))))throw Error('Invalid components.');
 if(s.guides!==undefined&&(!Array.isArray(s.guides)||!s.guides.every(g=>g&&['x','y'].includes(g.axis)&&Number.isFinite(g.at))))throw Error('Invalid guides.');
}
const api={fontFaces,FONT_DATA,TEXT_EFFECTS,CASES,LISTS,FRAMES,ANIMS,FILTER_KEYS,PRESETS,displayText,lineHeight,handlesText,textSvg,handlesImage,imageSvg,isPath,shapeSvg,wrap,validateLayer,validateState,gradientDef};
root.StudioPro=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
