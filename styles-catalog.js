(function(root){'use strict';
const ribbonStyles=['folded','swallowtail','wave','capsule','corner','tape','outline','double-fold','pennant','chevron-band','slanted','scroll','arched','notched'];
const stickerStyles=['scalloped','starburst','circle','rounded','diamond','heart','ticket','speech','hexagon','rosette','shield','bookmark','price-tag','cloud','flower','sparkle'];
const text3dStyles=['arcade','extrude','layered','neon','shadow'];
const backgroundStyles=['flow','waves','diagonal','loops','corner'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function decoration(t){const w=t.w,h=t.h,f=Math.min(t.fold??22,w/4),c=t.curve||0,fill=esc(t.color),style=t.style||(t.type==='ribbon'?'folded':'scalloped');let shape='',detail='';
if(t.type==='ribbon'){
switch(style){
case 'pennant':shape=`<path d="M 0 0 H ${w} L ${w-f} ${h} H 0 L ${f} ${h/2}Z"/>`;break;
case 'chevron-band':shape=`<path d="M 0 0 H ${w-f} L ${w} ${h/2} L ${w-f} ${h} H 0 L ${f} ${h/2}Z"/>`;break;
case 'slanted':shape=`<path d="M ${f} 0 H ${w} L ${w-f} ${h} H 0Z"/>`;break;
case 'scroll':shape=`<rect x="${f}" width="${w-2*f}" height="${h}" rx="5"/><ellipse cx="${f}" cy="${h/2}" rx="${f}" ry="${h/2}"/><ellipse cx="${w-f}" cy="${h/2}" rx="${f}" ry="${h/2}"/>`;detail=`<path d="M ${f} 0 V ${h} M ${w-f} 0 V ${h}" stroke="#000" opacity=".2" fill="none"/>`;break;
case 'arched':shape=`<path d="M 0 ${h*.3} Q ${w/2} ${-h*.3-c} ${w} ${h*.3} V ${h} Q ${w/2} ${h*.4-c} 0 ${h}Z"/>`;break;
case 'notched':shape=`<path d="M 0 0 H ${w} V ${h} L ${w/2} ${h-f} L 0 ${h}Z"/>`;break;
case 'capsule':shape=`<rect width="${w}" height="${h}" rx="${h/2}"/>`;break;
case 'outline':shape=`<rect x="3" y="3" width="${w-6}" height="${h-6}" rx="8" fill="none" stroke="${fill}" stroke-width="6"/>`;break;
case 'tape':shape=`<path d="M 12 0 L ${w-12} 0 L ${w} ${h*.18} L ${w-9} ${h*.34} L ${w} ${h*.55} L ${w-12} ${h} L 12 ${h} L 0 ${h*.78} L 10 ${h*.58} L 0 ${h*.38} Z"/>`;break;
case 'corner':shape=`<path d="M 0 0 L ${w} 0 L ${w-f} ${h/2} L ${w} ${h} L 0 ${h} Z"/>`;detail=`<path d="M 0 ${h} L ${f} ${h+f} L ${f} ${h}" fill="#000" opacity=".22"/>`;break;
case 'wave':shape=`<path d="M 0 ${h*.12} Q ${w*.25} ${-h*.15-c} ${w*.5} ${h*.12} T ${w} ${h*.12} L ${w} ${h*.87} Q ${w*.75} ${h*1.14+c} ${w*.5} ${h*.87} T 0 ${h*.87} Z"/>`;break;
case 'double-fold':shape=`<path d="M 0 ${h*.15} H ${w} L ${w-f} ${h*.55} L ${w} ${h*.9} H 0 L ${f} ${h*.55} Z"/>`;detail=`<path d="M ${f*1.5} 0 H ${w-f*1.5} V ${h*.85} H ${f*1.5} Z" fill="${fill}"/><path d="M ${f*1.5} ${h*.85} L ${f*2.5} ${h} V ${h*.85} M ${w-f*1.5} ${h*.85} L ${w-f*2.5} ${h} V ${h*.85}" fill="#000" opacity=".22"/>`;break;
case 'swallowtail':shape=`<path d="M 0 0 H ${w} L ${w-f} ${h/2} L ${w} ${h} H 0 L ${f} ${h/2} Z"/>`;break;
default:shape=`<path d="M 0 ${f} Q ${w/2} ${-c} ${w} 0 L ${w-f} ${h/2} L ${w} ${h-f} Q ${w/2} ${h+c} 0 ${h} L ${f} ${h/2} Z"/>`;detail=`<path d="M 0 ${f} L ${f} ${h/2} L 0 ${h}" fill="#000" opacity=".13"/>`;
}
}else{
switch(style){
case 'shield':shape=`<path d="M 0 0 H ${w} V ${h*.55} Q ${w*.8} ${h*.85} ${w/2} ${h} Q ${w*.2} ${h*.85} 0 ${h*.55}Z"/>`;break;
case 'bookmark':shape=`<path d="M 0 0 H ${w} V ${h} L ${w/2} ${h*.75} L 0 ${h}Z"/>`;break;
case 'price-tag':shape=`<path d="M 0 ${h*.25} L ${w*.25} 0 H ${w} V ${h} H ${w*.25} L 0 ${h*.75}Z"/>`;detail=`<circle cx="${w*.13}" cy="${h/2}" r="${Math.min(w,h)*.05}" fill="none" stroke="#fff" stroke-width="3"/>`;break;
case 'cloud':shape=`<path d="M ${w*.2} ${h*.85} C ${-w*.1} ${h*.85} ${-w*.05} ${h*.35} ${w*.2} ${h*.35} C ${w*.15} 0 ${w*.65} 0 ${w*.7} ${h*.3} C ${w} ${h*.15} ${w*1.15} ${h*.85} ${w*.8} ${h*.85}Z"/>`;break;
case 'flower':{for(let i=0;i<8;i++){const a=i*Math.PI/4;shape+=`<ellipse cx="${w/2+Math.cos(a)*w*.25}" cy="${h/2+Math.sin(a)*h*.25}" rx="${w*.24}" ry="${h*.24}"/>`;}break;}
case 'sparkle':shape=`<path d="M ${w/2} 0 Q ${w*.6} ${h*.4} ${w} ${h/2} Q ${w*.6} ${h*.6} ${w/2} ${h} Q ${w*.4} ${h*.6} 0 ${h/2} Q ${w*.4} ${h*.4} ${w/2} 0Z"/>`;break;
case 'circle':shape=`<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`;break;
case 'rounded':shape=`<rect width="${w}" height="${h}" rx="${Math.min(w,h)*.16}"/>`;break;
case 'diamond':shape=`<path d="M ${w/2} 0 L ${w} ${h/2} L ${w/2} ${h} L 0 ${h/2} Z"/>`;break;
case 'heart':shape=`<path d="M ${w/2} ${h} C ${w*.42} ${h*.8} 0 ${h*.54} 0 ${h*.28} C 0 ${-h*.08} ${w*.4} ${-h*.1} ${w/2} ${h*.19} C ${w*.6} ${-h*.1} ${w} ${-h*.08} ${w} ${h*.28} C ${w} ${h*.54} ${w*.58} ${h*.8} ${w/2} ${h} Z"/>`;break;
case 'ticket':shape=`<path d="M 0 0 H ${w} V ${h*.34} Q ${w*.8} ${h/2} ${w} ${h*.66} V ${h} H 0 V ${h*.66} Q ${w*.2} ${h/2} 0 ${h*.34} Z"/>`;break;
case 'speech':shape=`<path d="M 18 0 H ${w-18} Q ${w} 0 ${w} 18 V ${h*.78} Q ${w} ${h*.88} ${w-18} ${h*.88} H ${w*.35} L ${w*.15} ${h} V ${h*.88} H 18 Q 0 ${h*.88} 0 ${h*.75} V 18 Q 0 0 18 0 Z"/>`;break;
case 'hexagon':shape=`<polygon points="${w*.25},0 ${w*.75},0 ${w},${h*.5} ${w*.75},${h} ${w*.25},${h} 0,${h*.5}"/>`;break;
case 'rosette':detail=`<path d="M ${w*.28} ${h*.65} L ${w*.16} ${h} L ${w*.4} ${h*.86} L ${w*.53} ${h} L ${w*.55} ${h*.65}" fill="${fill}" opacity=".8"/><path d="M ${w*.53} ${h*.65} L ${w*.62} ${h} L ${w*.76} ${h*.86} L ${w*.92} ${h} L ${w*.77} ${h*.65}" fill="${fill}" opacity=".8"/>`;shape=`<ellipse cx="${w/2}" cy="${h*.4}" rx="${w*.44}" ry="${h*.4}"/>`;break;
default:{const pts=[],count=t.points||16;for(let i=0;i<count*2;i++){const a=i*Math.PI/count-Math.PI/2,r=i%2?(style==='starburst'?.68:.92):1;pts.push(`${w/2+Math.cos(a)*w/2*r},${h/2+Math.sin(a)*h/2*r}`);}shape=`<polygon points="${pts.join(' ')}"/>`;}
}
}
const lines=String(t.text||'').split('\n'),size=Math.min(t.size||30,w*.68/Math.max(1,...lines.map(x=>x.length))/.62),lh=size*1.16,cy=t.style==='rosette'?h*.4:t.style==='speech'?h*.43:h/2;
const text=`<text fill="${esc(t.textColor||'#112350')}" font-family="Segoe UI,Arial,sans-serif" font-size="${size}" font-weight="800" text-anchor="middle">${lines.map((s,i)=>`<tspan x="${w/2}" y="${cy+(i-(lines.length-1)/2)*lh}" dominant-baseline="central">${esc(s)}</tspan>`).join('')}</text>`;
return`<g fill="${fill}" ${t.shadow===false?'':'filter="url(#stickerShadow)"'}>${detail}${shape}</g>${text}`;
}
const api={ribbonStyles,stickerStyles,text3dStyles,backgroundStyles,decoration};root.StudioCatalog=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
