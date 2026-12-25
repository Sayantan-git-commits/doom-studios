/* Text of the video editor: how it is drawn. The gallery of designs is in video-text-designs.js.
 * A text clip may carry "deco", which holds everything beyond font and colour. All its sizes count in letter heights,
 * so a design looks the same at any size. A clip without it is drawn as it always was.
 */
(()=>{'use strict';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),TAU=Math.PI*2,rnd=n=>{const x=Math.sin(n*127.1+11.7)*43758.5453;return x-Math.floor(x);};
const fontOf=(c,s=c.size)=>`${c.italic?'italic ':''}${c.weight} ${s}px "${c.font}", Inter, "Segoe UI", Arial, sans-serif`;
const letters=window.Intl?.Segmenter?(q=>s=>[...q.segment(s)].map(x=>x.segment))(new Intl.Segmenter(undefined,{granularity:'grapheme'})):s=>[...s];
const JOINED=/[\u0600-\u06ff\u0900-\u0dff]/; // scripts whose letters hang together are never pulled apart by a curve
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,Math.ceil(w)),height:Math.max(1,Math.ceil(h))});
const scaleOf=g=>{const m=g.getTransform();return Math.hypot(m.a,m.b)||1;};

// ---------------------------------------------------------------- lines
function wrap(g,text,maxW){const out=[];let line='';for(const w of text.split(/ +/)){const t=line?line+' '+w:w;if(line&&g.measureText(t).width>maxW){out.push(line);line=w;}else line=t;}out.push(line);return out;}
/** Every line with its own letter size, so a headline and the small line under it are one clip. */
function layout(g,c,W,H){const d=c.deco||{},sub=d.sub,lines=[];let h=0;
 String(c.text??'').split('\n').forEach((para,i)=>{const small=!!sub&&i!==(sub.main||0),q=small?{...c,font:sub.font||c.font,weight:sub.weight||c.weight,italic:!!sub.italic}:c,fs=small?c.size*(sub.size||.45):c.size,spacing=small?(sub.spacing||0)*fs:c.spacing||0,font=fontOf(q,fs),lh=fs*(small?1.32:c.lineHeight||1.15);
  g.font=font;g.letterSpacing=spacing+'px';if(sub&&i)h+=c.size*(sub.gap??.12);
  for(const s of wrap(g,(small?sub.caps:d.caps)?para.toUpperCase():para,c.width*W)){lines.push({s,fs,font,spacing,small,color:small&&sub.color||c.color,w:g.measureText(s).width,y:h+lh/2,lh});h+=lh;}});
 const bw=Math.max(1,...lines.map(l=>l.w)),cx=c.x*W,cy=c.y*H,top=cy-h/2,x0=cx-bw/2;for(const l of lines){l.y+=top;l.x=c.align==='left'?x0:c.align==='right'?x0+bw-l.w:cx-l.w/2;}
 return {lines,bw,bh:h,cx,cy,top,x0};}
const use=(g,l)=>{g.font=l.font;g.letterSpacing=l.spacing+'px';};
const STILL={x:0,y:0,r:0,s:1,sx:1,sy:1,o:1,b:0};
function pose(c,lt,p,FX){let q=STILL;const go=(a,t)=>{const m=FX.get('text',a.id);if(!m)return;const D=Math.min(a.d||.9,c.duration),u=p.n>1?Math.max(Math.min(.5,D),D*.4):D,o=a.order||'start',f=p.n>1?(o==='end'?p.n-1-p.i:o==='middle'?Math.abs(p.i-(p.n-1)/2)*2:o==='random'?FX.rnd(p.i+3)*(p.n-1):p.i)/(p.n-1):0;
  const k=clamp((t-(D-u)*f)/u,0,1);if(k<1)q={...STILL,...m.run(k,p.i,p.n)};};if(c.tin&&lt<(c.tin.d||.9))go(c.tin,lt);else if(c.tout)go(c.tout,c.duration-lt);return q;}
/** Cut the lines into letters, words or whole lines, each with its place. On a curve a moving word or line keeps together but each letter stands on its own. */
function pieces(g,c,L,FX,bent){const unit=c.words?.length?'word':(c.tin||c.tout)&&FX?.textUnit((c.tin||c.tout).id)||(bent?'line':'word'),out=[];let word=-1,line=-1,letter=-1;
 for(const l of L.lines){line++;use(g,l);const cut=bent?(JOINED.test(l.s)?'word':'letter'):unit;if(cut==='line'){word++;out.push({s:l.s,x:0,w:l.w,l,word,i:line});continue;}
  let at='';for(const token of l.s.split(/(\s+)/)){if(!token)continue;if(!token.trim()){at+=token;continue;}word++;for(const part of cut==='word'?[token]:letters(token)){letter++;const x=g.measureText(at).width;at+=part;out.push({s:part,x,w:g.measureText(at).width-x,l,word,i:unit==='line'?line:unit==='word'?word:letter});}}}
 const n=out.length?out[out.length-1].i+1:0;return out.map(p=>({...p,n}));}
/** Where a letter stands when the line is bent: u is its distance from the middle of the text. */
function bend(path,u,bw,fs,i){const a=path.amount||0;if(path.kind==='arc'){const turn=a*Math.PI/180;if(Math.abs(turn)<.02)return STILL;const R=bw/turn,t=u/R;return {x:R*Math.sin(t)-u,y:R*(1-Math.cos(t))-R*(1-Math.cos(turn/2))/2,r:t};}
 if(path.kind==='wave'){const t=u/fs*1.35;return {x:0,y:Math.sin(t)*a*fs,r:Math.cos(t)*a*.7};}if(path.kind==='steps')return {x:0,y:-u/bw*a*fs*2,r:0};return {x:0,y:(rnd(i+2)-.5)*a*fs,r:(rnd(i+41)-.5)*a*1.1};}

// ---------------------------------------------------------------- ink
const mixed=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
const tiles=new Map();
function tile(kind,a,b){const key=kind+a+b;let t=tiles.get(key);if(t)return t;t=canvas(32,32);const q=t.getContext('2d');q.fillStyle=a;q.fillRect(0,0,32,32);q.fillStyle=b;
 if(kind==='dots')for(const [x,y] of [[8,8],[24,24]]){q.beginPath();q.arc(x,y,6,0,TAU);q.fill();}else{q.beginPath();q.moveTo(0,32);q.lineTo(32,0);q.lineTo(32,16);q.lineTo(16,32);q.closePath();q.moveTo(0,16);q.lineTo(16,0);q.lineTo(0,0);q.closePath();q.fill();}
 tiles.set(key,t);return t;}
function paintOf(g,f,x0,bw,y,fs,color){if(!f||f.kind==='hollow')return color;const cs=[f.a,f.b,f.c,f.d].filter(Boolean);if(!cs.length)return color;if(cs.length<2)cs.push(color);
 if(f.kind==='dots'||f.kind==='weave'){const p=g.createPattern(tile(f.kind,cs[0],cs[1]),'repeat');p.setTransform(new DOMMatrix().translate(x0,y).scale(fs/(f.kind==='dots'?230:200)));return p;}
 const a=(f.angle||0)*Math.PI/180,hh=fs*.4,ww=bw/2,mx=x0+ww,len=Math.abs(Math.sin(a))*ww+Math.abs(Math.cos(a))*hh,dx=Math.sin(a)*len,dy=Math.cos(a)*len,G=g.createLinearGradient(mx-dx,y-dy,mx+dx,y+dy);
 if(f.kind==='split'){const at=f.at??.52;G.addColorStop(0,cs[0]);G.addColorStop(at,cs[0]);G.addColorStop(at,cs[1]);G.addColorStop(1,cs[1]);}
 else if(f.kind==='stripes'){const n=Math.round(f.n||7);for(let i=0;i<n;i++){G.addColorStop(i/n,cs[i%2]);G.addColorStop((i+1)/n,cs[i%2]);}}
 else if(f.kind==='bands')cs.forEach((q,i)=>{G.addColorStop(i/cs.length,q);G.addColorStop((i+1)/cs.length,q);});
 else cs.forEach((q,i)=>G.addColorStop(i/(cs.length-1),q));return G;}
let pad1=null;
/** Only the outline. The middle is cut out again, because letters of variable fonts are built from overlapping shapes. */
function hollow(g,l,s,x,y,width,color){const k=Math.min(3,scaleOf(g)),w=width*l.fs,m=w*2+l.fs*.35,tw=g.measureText(s).width+m*2,th=l.fs*1.6+m*2,pw=Math.ceil(tw*k),ph=Math.ceil(th*k);pad1??=canvas(4,4);if(pad1.width<pw||pad1.height<ph){const a=Math.max(pad1.width,pw),b=Math.max(pad1.height,ph);pad1.width=a;pad1.height=b;}
 const q=pad1.getContext('2d');q.setTransform(1,0,0,1,0,0);q.globalCompositeOperation='source-over';q.clearRect(0,0,pw+2,ph+2);q.setTransform(k,0,0,k,0,0);use(q,l);q.textAlign='left';q.textBaseline='middle';q.lineJoin='round';q.lineWidth=w*2;q.strokeStyle=color;q.strokeText(s,m,th/2);q.globalCompositeOperation='destination-out';q.fillStyle='#000';q.fillText(s,m,th/2);g.drawImage(pad1,0,0,pw,ph,x-m,y-th/2,pw/k,ph/k);}
const edge=(g,l,s,x,y,w,color)=>{g.save();g.lineJoin='round';g.lineWidth=w*l.fs*2;g.strokeStyle=color;g.strokeText(s,x,y);g.restore();};
function shade(g,l,s,x,y){const k=scaleOf(g);g.save();g.shadowColor='rgba(0,0,0,.55)';g.shadowBlur=l.fs*.28*k;g.shadowOffsetY=l.fs*.06*k;g.fillStyle=l.color;g.fillText(s,x,y);g.restore();}
/** What lies behind the letters: light, thickness, echoes and outlines. */
function under(g,c,l,s,x,y){const d=c.deco,fs=l.fs,k=scaleOf(g),glass=d.fill?.kind==='hollow';if(l.small&&!d.sub.same){if(c.shadow)shade(g,l,s,x,y);return;}
 if(d.soft){g.save();g.shadowColor=d.soft.color||'#000000';g.shadowBlur=(d.soft.blur??.3)*fs*k;g.shadowOffsetX=(d.soft.x||0)*fs*k;g.shadowOffsetY=(d.soft.y??.08)*fs*k;g.fillStyle=d.soft.color||'#000000';g.fillText(s,x,y);g.restore();}
 if(d.glow){g.save();g.shadowColor=d.glow.color;g.fillStyle=d.glow.color;for(const b of [1,.45,.16]){g.shadowBlur=(d.glow.size??.5)*b*fs*k;g.fillText(s,x,y);}g.restore();}
 if(d.echo){const e=d.echo,n=Math.round(e.n||4);for(let i=n;i>0;i--){const ex=x+(e.x||0)*fs*i,ey=y+(e.y||0)*fs*i,q=e.b?mixed(e.color,e.b,i/n):e.color;g.save();g.globalAlpha*=1-(i-1)/n*(e.fade??.8);if(e.solid){g.fillStyle=q;g.fillText(s,ex,ey);}else hollow(g,l,s,ex,ey,e.w||.014,q);g.restore();}}
 const o1=d.line1,o2=d.line2;
 if(d.depth){const e=d.depth,a=(e.angle??45)*Math.PI/180,far=(e.size??.14)*fs,n=Math.max(2,Math.min(60,Math.ceil(far/1.6))),dx=Math.sin(a)*far/n,dy=Math.cos(a)*far/n,w=(o1?.w||0)+(o2?.w||0);for(let i=n;i>0;i--){const t=e.b?mixed(e.color,e.b,i/n):e.color;if(w)edge(g,l,s,x+dx*i,y+dy*i,w,t);else{g.fillStyle=t;g.fillText(s,x+dx*i,y+dy*i);}}}
 if(o2)edge(g,l,s,x,y,o2.w+(o1?.w||0),o2.color);if(o1)edge(g,l,s,x,y,o1.w,o1.color);if(c.stroke>0)edge(g,l,s,x,y,c.stroke/c.size,c.strokeColor);
 if(d.ghost)for(const [m,q] of [[-1,d.ghost.a],[1,d.ghost.b]]){g.fillStyle=q;g.fillText(s,x+m*(d.ghost.x??.035)*fs,y+m*(d.ghost.y||0)*fs);}
 if(c.shadow&&!glass)shade(g,l,s,x,y);}
function face(g,c,l,s,x,y,x0,bw,color){const d=c.deco,f=l.small&&!d.sub.same?null:d.fill;if(f?.kind==='hollow'&&!color){hollow(g,l,s,x,y,f.w||.022,f.a||l.color);return;}
 g.fillStyle=color||paintOf(g,f,x0,bw,y,l.fs,l.color);g.fillText(s,x,y);
 if(d.cut&&!l.small){g.save();g.beginPath();g.rect(x-l.fs,y+(d.cut.at??.02)*l.fs,g.measureText(s).width+l.fs*2,(d.cut.h??.07)*l.fs);g.clip();g.globalCompositeOperation='destination-out';g.fillStyle='#000';for(let i=0;i<3;i++)g.fillText(s,x,y);g.restore();}}

// ---------------------------------------------------------------- frames: drawn behind the text (or over it, for a strike); k is how far they have arrived, u one letter height
const path=(g,pts,close)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath();};
const rr=(g,x,y,w,h,r)=>{g.beginPath();g.roundRect(x,y,w,h,Math.max(0,Math.min(r,w/2,h/2)));};
function done(g,f,u){if(f.fill){g.save();g.globalAlpha*=f.o??1;g.fillStyle=f.fill;g.fill();g.restore();}if(f.w){g.lineWidth=f.w*u;g.stroke();}}
const FRAMES={
 box:(g,b,f,u)=>{rr(g,b.x,b.y,b.w,b.h,(f.r??.14)*u);done(g,f,u);},
 pill:(g,b,f,u)=>{rr(g,b.x-u*.22,b.y,b.w+u*.44,b.h,b.h/2);done(g,f,u);},
 double:(g,b,f,u)=>{rr(g,b.x,b.y,b.w,b.h,(f.r||0)*u);done(g,f,u);const q=f.w*u*2.4;g.lineWidth=f.w*u*.45;rr(g,b.x+q,b.y+q,b.w-q*2,b.h-q*2,Math.max(0,(f.r||0)*u-q));g.stroke();},
 raised:(g,b,f,u)=>{const q=(f.off??.13)*u;g.fillStyle=f.color;rr(g,b.x+q,b.y+q,b.w,b.h,(f.r??.08)*u);g.fill();rr(g,b.x,b.y,b.w,b.h,(f.r??.08)*u);done(g,f,u);},
 corners:(g,b,f,u,k)=>{const n=Math.min(b.w,b.h)*.32*k;for(const [x,y,sx,sy] of [[b.x,b.y,1,1],[b.x+b.w,b.y,-1,1],[b.x,b.y+b.h,1,-1],[b.x+b.w,b.y+b.h,-1,-1]]){path(g,[[x+sx*n,y],[x,y],[x,y+sy*n]]);g.stroke();}},
 brackets:(g,b,f,u,k)=>{const n=u*.28,h=b.h*k/2,m=b.y+b.h/2;for(const [x,s] of [[b.x-n*.4,1],[b.x+b.w+n*.4,-1]]){path(g,[[x+s*n,m-h],[x,m-h],[x,m+h],[x+s*n,m+h]]);g.stroke();}},
 bar:(g,b,f,u,k)=>{g.fillStyle=f.color;const w=f.w*u;g.fillRect(b.x-w*1.2,b.y+b.h*(1-k)/2,w,b.h*k);},
 topbar:(g,b,f,u,k)=>{g.fillStyle=f.color;const w=Math.min(b.w,u*1.5)*k;g.fillRect(f.center?b.x+b.w/2-w/2:b.x+u*.34,b.y-u*.16,w,f.w*u);},
 underline:(g,b,f,u,k)=>{g.fillStyle=f.color;const w=(b.w-u*.6)*k;g.fillRect(b.x+u*.3,b.y+b.h-u*.02,w,f.w*u);if(f.two)g.fillRect(b.x+u*.3,b.y+b.h+f.w*u*1.9,w*.62,f.w*u);},
 rules:(g,b,f,u,k)=>{const n=u*1.1*k,y=b.y+b.h/2;for(const [x,s] of [[b.x-u*.05,-1],[b.x+b.w+u*.05,1]]){path(g,[[x,y],[x+s*n,y]]);g.stroke();}},
 lines:(g,b,f,u,k)=>{const n=b.w*k/2,m=b.x+b.w/2;for(const y of [b.y,b.y+b.h]){path(g,[[m-n,y],[m+n,y]]);g.stroke();}},
 marker:(g,b,f,u,k,rows)=>{g.fillStyle=f.fill;rows.forEach((l,i)=>{const x=l.x-u*.14,w=(l.w+u*.28)*k,y=l.y+l.fs*.02,h=l.fs*.42,j=n=>(rnd(i*9+n)-.5)*u*.05;path(g,[[x+j(1),y+j(2)],[x+w*.5,y-u*.03+j(3)],[x+w+j(4),y+j(5)],[x+w-u*.04,y+h+j(6)],[x+w*.45,y+h+u*.03],[x+j(7),y+h+j(8)]],true);g.fill();});},
 brush:(g,b,f,u,k)=>{g.fillStyle=f.fill;const n=26,top=[],low=[],w=b.w*k+u*.3;for(let i=0;i<=n;i++){const x=b.x-u*.15+w*i/n,e=i===0||i===n?u*.16:0;top.push([x+(rnd(i)-.5)*u*.08,b.y+(rnd(i+3)-.3)*u*.1+e]);low.push([x+(rnd(i+7)-.5)*u*.08,b.y+b.h-(rnd(i+5)-.3)*u*.1-e]);}path(g,[...top,...low.reverse()],true);g.fill();for(let i=0;i<5;i++)g.fillRect(b.x+w-u*.3,b.y+b.h*(.14+.17*i),u*(.2+rnd(i+20)*.4),u*.035);},
 tape:(g,b,f,u)=>{g.fillStyle=f.fill;const n=Math.max(4,Math.round(b.h/(u*.16))),r=[],l=[];for(let i=0;i<=n;i++){const y=b.y+b.h*i/n,o=i%2?u*.07:0;r.push([b.x+b.w+u*.12-o,y]);l.push([b.x-u*.12+o,y]);}path(g,[...r,...l.reverse()],true);g.fill();g.globalAlpha*=.16;g.fillStyle='#ffffff';g.fillRect(b.x,b.y+b.h*.1,b.w,b.h*.16);},
 bubble:(g,b,f,u)=>{const r=Math.min(u*.42,b.h/2),x=b.x-u*.08,w=b.w+u*.16,s=f.right?1:-1,t=f.right?x+w-r-u*.3:x+r+u*.3,y=b.y+b.h,a=t-u*.22,e=t+u*.22;g.beginPath();g.moveTo(x+r,b.y);g.arcTo(x+w,b.y,x+w,y,r);g.arcTo(x+w,y,x,y,r);g.lineTo(e,y);g.lineTo(t+s*u*.4,y+u*.36);g.lineTo(a,y);g.arcTo(x,y,x,b.y,r);g.arcTo(x,b.y,x+w,b.y,r);g.closePath();done(g,f,u);},
 ribbon:(g,b,f,u)=>{const q=u*.42,s=u*.2;g.fillStyle=f.color;for(const [x,d] of [[b.x,-1],[b.x+b.w,1]]){path(g,[[x-d*q*.4,b.y+s],[x+d*q,b.y+s],[x+d*q*.55,b.y+s+b.h/2],[x+d*q,b.y+b.h+s],[x-d*q*.4,b.y+b.h+s]],true);g.fill();}g.fillStyle=f.fill;g.fillRect(b.x,b.y,b.w,b.h);},
 ticket:(g,b,f,u)=>{const r=u*.17,m=b.y+b.h/2,x=b.x-u*.14,w=b.w+u*.28;g.beginPath();g.moveTo(x,b.y);g.lineTo(x+w,b.y);g.lineTo(x+w,m-r);g.arc(x+w,m,r,-Math.PI/2,Math.PI/2,true);g.lineTo(x+w,b.y+b.h);g.lineTo(x,b.y+b.h);g.lineTo(x,m+r);g.arc(x,m,r,Math.PI/2,-Math.PI/2,true);g.closePath();done(g,f,u);},
 arrow:(g,b,f,u)=>{const n=b.h*.46;path(g,[[b.x-u*.06,b.y],[b.x+b.w,b.y],[b.x+b.w+n,b.y+b.h/2],[b.x+b.w,b.y+b.h],[b.x-u*.06,b.y+b.h]],true);done(g,f,u);},
 slant:(g,b,f,u)=>{const n=Math.min(b.h*.22,u*.4);path(g,[[b.x-n*.2,b.y],[b.x+b.w+n*1.4,b.y],[b.x+b.w+n*.2,b.y+b.h],[b.x-n*1.4,b.y+b.h]],true);done(g,f,u);},
 hex:(g,b,f,u)=>{const n=b.h*.34;path(g,[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w+n,b.y+b.h/2],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h],[b.x-n,b.y+b.h/2]],true);done(g,f,u);},
 circle:(g,b,f,u,k)=>{for(let j=0;j<2;j++){const q=clamp(k*2-j,0,1);if(!q)break;g.beginPath();g.ellipse(b.x+b.w/2+j*u*.05,b.y+b.h/2+j*u*.03,b.w*.58+j*u*.06,b.h*.64-j*u*.04,-.03-j*.03,-2.4,-2.4+(TAU+.3)*q>-2.4+TAU?-2.4+TAU:-2.4+(TAU+.3)*q);g.stroke();}},
 burst:(g,b,f,u)=>{const n=22,cx=b.x+b.w/2,cy=b.y+b.h/2,R=b.w*.5+u*.75,r=b.h*.5+u*.75,p=[];for(let i=0;i<n*2;i++){const a=i/n*Math.PI,q=i%2?.84:1.02;p.push([cx+Math.cos(a)*R*q,cy+Math.sin(a)*r*q]);}path(g,p,true);done(g,f,u);},
 wave:(g,b,f,u,k)=>{g.beginPath();const n=60,w=(b.w-u*.5)*k;for(let i=0;i<=n;i++){const x=b.x+u*.25+w*i/n,y=b.y+b.h+u*.05+Math.sin((x-b.x)/u*7.5)*u*.055;i?g.lineTo(x,y):g.moveTo(x,y);}g.stroke();},
 strike:(g,b,f,u,k,rows)=>{rows.filter(l=>!l.small).forEach(l=>{path(g,[[l.x-u*.12,l.y+u*.09],[l.x-u*.12+(l.w+u*.24)*k,l.y]]);g.stroke();});},
 window:(g,b,f,u)=>{const x=b.x-u*.3,w=b.w+u*.6,h=b.h+u*.95,y=b.y-u*.75;rr(g,x,y,w,h,u*.24);done(g,f,u);['#ff5f57','#febc2e','#28c840'].forEach((q,i)=>{g.fillStyle=f.one||q;g.beginPath();g.arc(x+u*.36+i*u*.32,y+u*.36,u*.1,0,TAU);g.fill();});},
 card:(g,b,f,u)=>{const s=Math.min(b.h,u*2.3),x=b.x-s*.86,m=b.y+b.h/2;rr(g,x,b.y,b.w+s*.98,b.h,u*.36);done(g,{...f,w:0},u);rr(g,x+s*.17,m-s*.33,s*.66,s*.66,s*.16);g.fillStyle=f.color;g.fill();g.fillStyle=f.fill;g.beginPath();g.arc(x+s*.5,m,s*.15,0,TAU);g.fill();},
 search:(g,b,f,u)=>{const h=b.h,x=b.x-h*.72,cx=x+h*.5,cy=b.y+h*.46;rr(g,x,b.y,b.w+h*1.02,h,h/2);done(g,{...f,w:0},u);g.strokeStyle=f.color;g.lineWidth=h*.07;g.beginPath();g.arc(cx,cy,h*.15,0,TAU);g.moveTo(cx+h*.11,cy+h*.11);g.lineTo(cx+h*.22,cy+h*.22);g.stroke();},
 play:(g,b,f,u)=>{const h=b.h,x=b.x-h*.78;rr(g,x,b.y,b.w+h*1.05,h,h/2);done(g,{...f,w:0},u);g.fillStyle=f.color;g.beginPath();g.arc(x+h*.5,b.y+h/2,h*.34,0,TAU);g.fill();g.fillStyle=f.fill;path(g,[[x+h*.42,b.y+h*.34],[x+h*.68,b.y+h*.5],[x+h*.42,b.y+h*.66]],true);g.fill();},
 perforated:(g,b,f,u)=>{g.fillStyle=f.fill;rr(g,b.x-u*.5,b.y,b.w+u,b.h,u*.06);g.fill();g.fillStyle=f.color;for(const x of [b.x-u*.36,b.x+b.w+u*.22]){const n=Math.max(2,Math.round(b.h/(u*.34)));for(let i=0;i<n;i++){rr(g,x,b.y+b.h*(i+.28)/n,u*.14,b.h/n*.46,u*.03);g.fill();}}},
 quote:(g,b,f,u)=>{g.globalAlpha*=f.o??.9;g.font=`700 ${u*2.4}px Gelasio, Georgia, serif`;g.letterSpacing='0px';g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle=f.color;g.fillText('“',b.x+b.w/2,b.y+u*1.5);},
};
const OVER=new Set(['strike','circle']);

// ---------------------------------------------------------------- the spoken word of a caption: how the highlight moves (hiMotion) × what it looks like (hiStyle)
const MOTIONS=[['word','Spoken word'],['slide','Sliding highlight'],['fill','Progressive fill'],['dim','Dim the others'],['grow','Enlarge the live word'],['ball','Bouncing ball'],['swipe','Marker swipe'],['spot','Spotlight']];
const STYLES=[['box','Box behind'],['color','Colour'],['underline','Underline'],['glow','Glow']];
const out3=k=>1-Math.pow(1-clamp(k,0,1),3),mix=(a,b,t)=>a+(b-a)*t;
/** parts: the words with their places. look(p) moves and fades a word, and draws what it is given inside that place. */
function spokenWord(g,c,lt,parts,each,plain,bent){const motion=c.hiMotion||'word',style=c.hiStyle||'color',hi=c.hiColor||'#ff914d',words=c.words;
 let s=-1;for(let i=0;i<words.length;i++)if(lt>=words[i].t)s=i;const age=s<0?0:lt-words[s].t,dur=s<0?1:Math.max(.08,words[s].d);
 // how much of a word is highlighted, from its left edge
 const amount=p=>s<0?0:motion==='fill'?(p.word<s?1:p.word===s?clamp(age/dur,0,1):0):p.word!==s?0:motion==='swipe'?out3(age/.22):1;
 const place=i=>{const p=parts.find(q=>q.word===i);return p&&{x:p.l.x+p.x+p.w/2,y:p.l.y,w:p.w,fs:p.l.fs,l:p.l};};
 const now=s<0?null:place(s),was=s>0?place(s-1):now;
 const mark=(cx,cy,w,fs,part=1)=>{if(part<=0)return;const x=cx-w/2;g.save();g.fillStyle=hi;
  if(style==='box'){g.beginPath();g.roundRect(x-fs*.14,cy-fs*.56,(w+fs*.28)*part,fs*1.12,fs*.16);g.fill();}
  else if(style==='underline'){g.beginPath();g.roundRect(x,cy+fs*.48,w*part,fs*.11,fs*.055);g.fill();}g.restore();};
 const slides=motion==='slide'&&now&&was;
 // behind the words
 if(motion==='spot'&&now){const r=Math.max(now.w,now.fs*2),G=g.createRadialGradient(now.x,now.y,0,now.x,now.y,r);g.save();G.addColorStop(0,hi+'59');G.addColorStop(1,hi+'00');g.fillStyle=G;g.fillRect(now.x-r,now.y-r,r*2,r*2);g.restore();}
 if(slides&&!bent){const k=out3(age/.18);mark(mix(was.x,now.x,k),mix(was.y,now.y,k),mix(was.w,now.w,k),now.fs);}
 const look=p=>{const on=p.word===s;return {s:motion==='grow'&&on?1+.13*out3(age/.14):1,a:(motion==='dim'||motion==='spot')&&s>=0&&!on?(motion==='dim'?.34:.24):1};};
 each(look,(g,p,l,left)=>{const a=amount(p);if(!slides||bent)mark(0,0,p.w,l.fs,a);
  if(a>0&&style==='glow'){g.save();g.globalAlpha*=a;use(g,l);g.shadowColor=hi;g.fillStyle=hi;for(const b of [.7,.3,.12]){g.shadowBlur=b*l.fs*scaleOf(g);g.fillText(p.s,-p.w/2,0);}g.restore();}
  plain(g,p,l,left,null);
  // the colour of the letters, wiped in from the left
  if(a>0&&(style==='color'||style==='glow'&&a<1)){g.save();if(a<1){g.beginPath();g.rect(-p.w/2-l.fs*.2,-l.fs,l.fs*.2+p.w*a,l.fs*2);g.clip();}plain(g,p,l,left,hi);g.restore();}});
 if(motion==='ball'&&now){const k=clamp(age/Math.min(.24,dur),0,1),r=now.fs*.14,top=q=>q.y-q.fs*.82,x=mix(was.x,now.x,k),y=mix(top(was),top(now),k)-Math.sin(k*Math.PI)*now.fs*.7-(k>=1?Math.abs(Math.sin((age-.24)*9))*now.fs*.1*Math.max(0,1-(age-.24)*2):0);g.save();g.fillStyle=hi;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();g.restore();}}
/** Word times for a text that has no voice behind it: each word gets time in proportion to its length. */
function timeWords(text,duration){const w=String(text).split(/\s+/).filter(Boolean),n=w.map(x=>letters(x).length+2),all=n.reduce((a,b)=>a+b,0),span=Math.max(.2,duration-.3);let t=0;return w.map((x,i)=>{const d=span*n[i]/all,q={w:x,t:+t.toFixed(3),d:+d.toFixed(3)};t+=d;return q;});}

// ---------------------------------------------------------------- type scenes (clip.typo): the words themselves are the whole picture
const SCENES=[['stack','Outline stack'],['wave','Wave ribbon'],['tape','Scrolling tapes'],['rings','Text rings']];
const COUNT={stack:5,wave:7,tape:3,rings:4};
const inkOn=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(String(hex).slice(i,i+2),16));return r*.299+g*.587+b*.114>140?'#101014':'#ffffff';};
function typeScene(g,c,lt,{W,H,box:tell}){const o=c.typo,kind=o.kind,t=(lt??1.2)*(o.speed||1),count=Math.round(o.count||COUNT[kind]||5),intro=lt==null?1:out3(lt/.7),cx=c.x*W,cy=c.y*H,hi=c.hiColor||'#ff914d';
 const text=String(c.text||'').replace(/\s+/g,' ').trim();if(!text)return;
 g.save();g.textBaseline='middle';g.textAlign='left';g.lineJoin='round';
 const face=fs=>{g.font=fontOf(c,fs);g.letterSpacing=(c.spacing||0)*fs/c.size+'px';};
 const wide=fs=>{face(fs);return g.measureText(text).width;};
 const line=(s,x,y,fs,solid,color=c.color)=>{if(solid){g.fillStyle=color;g.fillText(s,x,y);}else hollow(g,{font:g.font,spacing:parseFloat(g.letterSpacing)||0,fs},s,x,y,.018,color);};
 tell?.({x:0,y:0,w:W,h:H});
 if(kind==='stack'){const rows=count|1,half=(rows-1)/2,fs=Math.min(c.size,c.size*c.width*W/Math.max(1,wide(c.size)),H*.8/(rows*1.08)),w=wide(fs),step=fs*1.04;
  for(let d=half;d>=0;d--)for(const side of d?[-1,1]:[0]){const y=cy+side*d*step*intro,sway=d?Math.sin(t*2.2-d*.7)*fs*.22*side:0;g.save();g.globalAlpha*=d?Math.max(.2,1-d/(half+1))*intro:1;line(text,cx-w/2+sway,y,fs,!d,d?c.color:hi);g.restore();}}
 else if(kind==='wave'){const rows=count,fs=Math.min(c.size,H*.78/(rows*1.15)),gap=fs*.45,joined=JOINED.test(text);face(fs);const parts=(joined?text.split(/(\s+)/):letters(text)).filter(Boolean),ws=parts.map(p=>g.measureText(p).width),period=ws.reduce((a,b)=>a+b,0)+gap;
  for(let r=0;r<rows;r++){const mid=r===(rows-1)/2|0,dir=r%2?1:-1,y0=cy+(r-(rows-1)/2)*fs*1.15;let x=((dir*t*fs*1.4+r*fs*1.7)%period+period)%period-period;
   g.save();g.globalAlpha*=clamp(intro*1.6-Math.abs(r-(rows-1)/2)*.12,0,1);
   while(x<W+fs){for(let i=0;i<parts.length;i++){const px=x+ws[i]/2;if(px>-fs*2&&px<W+fs*2&&parts[i].trim()){const a=px/(W*.16)+t*3+r*.55,y=y0+Math.sin(a)*fs*.38,turn=Math.atan(Math.cos(a)*fs*.38/(W*.16));g.save();g.translate(px,y);g.rotate(turn);if(mid){g.fillStyle=hi;g.fillText(parts[i],-ws[i]/2,0);}else{g.strokeStyle=c.color;g.lineWidth=fs*.025;g.strokeText(parts[i],-ws[i]/2,0);}g.restore();}x+=ws[i];}x+=gap;}
   g.restore();}}
 else if(kind==='tape'){const n=count,fs=Math.min(c.size,H*.6/(n*2.2)),h=fs*1.55,span=Math.hypot(W,H)*1.2,unit=wide(fs)+fs*1.2,angles=[-.2,.17,-.07,.24,-.26,.06,.12,-.15,.02];
  for(let i=0;i<n;i++){const color=i%2?c.color:hi,dir=i%2?1:-1,from=(1-intro)*span*dir;g.save();g.translate(cx+from,cy+(i-(n-1)/2)*h*1.75);g.rotate(angles[i%angles.length]);g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=h*.3*scaleOf(g);g.fillStyle=color;g.fillRect(-span/2,-h/2,span,h);g.shadowColor='transparent';g.beginPath();g.rect(-span/2,-h/2,span,h);g.clip();face(fs);g.fillStyle=inkOn(color);
   let x=((dir*t*fs*2.2)%unit+unit)%unit-unit-span/2;for(;x<span/2;x+=unit){g.fillText(text,x,0);g.beginPath();g.arc(x+unit-fs*.6,0,fs*.13,0,TAU);g.fill();}g.restore();}}
 else if(kind==='rings'){const n=count,fs=Math.min(c.size,Math.min(W,H)*.47/(n*1.25+1.3)),joined=JOINED.test(text);face(fs);const parts=(joined?text.split(/(\s+)/):letters(text)).filter(Boolean),ws=parts.map(p=>g.measureText(p).width),unit=ws.reduce((a,b)=>a+b,0)+fs*.8;
  for(let r=0;r<n;r++){const R=(fs*1.9+r*fs*1.25)*(.4+.6*intro),around=TAU*R,times=Math.max(1,Math.floor(around/unit)),extra=(around-times*unit)/times,dir=r%2?-1:1;let u=dir*t*.35*R;
   g.save();g.globalAlpha*=clamp(intro*1.5-r*.1,0,1);
   for(let k=0;k<times;k++){for(let i=0;i<parts.length;i++){if(parts[i].trim()){const a=(u+ws[i]/2)/R;g.save();g.translate(cx+Math.sin(a)*R,cy-Math.cos(a)*R);g.rotate(a);g.fillStyle=r%2?hi:c.color;g.fillText(parts[i],-ws[i]/2,0);g.restore();}u+=ws[i];}g.beginPath();const a=(u+(fs*.8+extra)/2)/R;g.fillStyle=r%2?c.color:hi;g.arc(cx+Math.sin(a)*R,cy-Math.cos(a)*R,fs*.1,0,TAU);g.fill();u+=fs*.8+extra;}
   g.restore();}
  const mid=text.split(' ')[0];let ms=fs*1.1;face(ms);ms=Math.min(ms,ms*fs*2.6/Math.max(1,g.measureText(mid).width));face(ms);g.fillStyle=hi;g.fillText(mid,cx-g.measureText(mid).width/2,cy);}
 g.restore();}

// ---------------------------------------------------------------- drawing
let pad2=null;
/** Letters with a piece cut out of them are drawn apart first, so that the hole does not go through the picture behind. */
function layered(g,c,todo){if(!c.deco.cut)return todo(g);const w=g.canvas.width,h=g.canvas.height;pad2??=canvas(w,h);if(pad2.width!==w||pad2.height!==h){pad2.width=w;pad2.height=h;}const q=pad2.getContext('2d');q.setTransform(1,0,0,1,0,0);q.clearRect(0,0,w,h);q.setTransform(g.getTransform());q.textAlign='left';q.textBaseline='middle';todo(q);g.save();g.setTransform(1,0,0,1,0,0);g.drawImage(pad2,0,0);g.restore();}
/** lt: seconds since the clip began, or null for the finished text. box: is told where the text is. */
function draw(g,c,lt,{W,H,FX,box:tell}){if(c.typo)return typeScene(g,c,lt,{W,H,box:tell});const d=c.deco,fs0=c.size,pad=fs0*.34,L=layout(g,c,W,H),{lines,bw,bh,cx,cy,top,x0}=L,align=c.align||'center';g.textBaseline='middle';
 const box={x:x0-pad,y:top-pad*.55,w:bw+pad*2,h:bh+pad*1.1},bent=d?.path&&Math.abs(d.path.amount||0)>.001?d.path:null;
 // a sign in front of the text (an app icon, a magnifier) pushes it aside, so that the whole stands in the middle
 const tall=box.h+(d?.frame?.pad||0)*fs0*1.2,aside=align==='center'||d?.frame?.kind==='card'&&c.x===.5?({card:.37*Math.min(tall,fs0*2.3),search:.21*tall,play:.255*tall,arrow:-.2*tall}[d?.frame?.kind]||0):0;if(aside)g.translate(aside,0);tell?.({...box,x:box.x+aside});
 if(d?.tilt){g.translate(cx,cy);g.rotate(d.tilt*Math.PI/180);g.translate(-cx,-cy);}
 const fillBox=(x,y,w,h,r)=>{g.save();g.globalAlpha*=c.boxOpacity??1;g.fillStyle=c.boxColor;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();g.restore();};
 if(c.box==='solid')fillBox(box.x,box.y,box.w,box.h,fs0*.14);else if(c.box==='pill')fillBox(box.x-pad*.3,box.y,box.w+pad*.6,box.h,Math.min(box.h/2,fs0*.9));
 else if(c.box==='highlight')for(const l of lines)if(l.s)fillBox(l.x-pad*.45,l.y-l.lh*.42,l.w+pad*.9,l.lh*.86,l.fs*.1);
 const arrive=lt==null?1:Math.min(c.tin?clamp(lt/Math.max(.2,(c.tin.d||.9)*.8),0,1):1,c.tout?clamp((c.duration-lt)/Math.max(.2,(c.tout.d||.6)*.8),0,1):1),k=1-Math.pow(1-arrive,3);
 const frame=()=>{const f=d.frame;if(!f||!FRAMES[f.kind]||k<=0)return;g.save();const grow=(f.pad||0)*fs0,b={x:box.x-grow,y:box.y-grow*.6,w:box.w+grow*2,h:box.h+grow*1.2},line=f.color||c.color;g.strokeStyle=line;g.lineWidth=(f.w||.05)*fs0;g.lineJoin='round';g.lineCap=/circle|wave|strike/.test(f.kind)?'round':'butt';if(k<1)g.globalAlpha*=Math.min(1,k*1.6);FRAMES[f.kind](g,b,{...f,w:f.w??0,color:line,fill:f.fill||(/box|pill|double|bubble|ticket|arrow|slant|hex|burst|window/.test(f.kind)?'':line)},fs0,k,lines);g.restore();};
 if(d?.frame&&!OVER.has(d.frame.kind))frame();
 // plain text, exactly as it always was
 const ink=(l,str,x,y,fill=l.color)=>{use(g,l);if(c.stroke>0){g.save();g.lineJoin='round';g.lineWidth=c.stroke*2;g.strokeStyle=c.strokeColor;g.strokeText(str,x,y);g.restore();}
  g.save();if(c.shadow){const q=scaleOf(g);g.shadowColor='rgba(0,0,0,.55)';g.shadowBlur=l.fs*.28*q;g.shadowOffsetY=l.fs*.06*q;}g.fillStyle=fill;g.fillText(str,x,y);g.restore();};
 const moving=lt!=null&&!!(c.tin||c.tout||c.words?.length);
 if(!moving&&!bent){if(!d){g.textAlign=align;const x=align==='left'?x0:align==='right'?x0+bw:cx;for(const l of lines)ink(l,l.s,x,l.y);}
  else{g.textAlign='left';for(const l of lines){use(g,l);under(g,c,l,l.s,l.x,l.y);}layered(g,c,q=>{for(const l of lines){use(q,l);face(q,c,l,l.s,l.x,l.y,x0,bw);}});}}
 else{const parts=pieces(g,c,L,FX,bent),spoken=c.words?.length&&lt!=null?c.words.findIndex((q,i)=>lt>=q.t&&lt<(c.words[i+1]?.t??q.t+q.d+.4)):-1;
  const each=(g,todo)=>{g.textAlign='left';g.textBaseline='middle';parts.forEach((p,n)=>{const q=moving?pose(c,lt,p,FX):STILL,on=spoken>=0&&p.word===spoken;if(q.o<=.002||!p.s.trim())return;const l=p.l,mx=l.x+p.x+p.w/2,at=bent?bend(bent,mx-cx,bw,fs0,n):STILL;
   g.save();g.translate(mx+at.x+q.x*l.fs,l.y+at.y+q.y*l.fs);if(q.r+at.r)g.rotate(q.r+at.r);const pop=on&&c.hiStyle==='pop'?1.14:1;g.scale((q.s*q.sx||1e-3)*pop,(q.s*q.sy||1e-3)*pop);g.globalAlpha*=clamp(q.o,0,1);if(q.b>.01)g.filter=`blur(${(q.b*l.fs*scaleOf(g)/Math.max(.01,q.s)).toFixed(1)}px)`;use(g,l);todo(g,p,l,on,x0-mx);g.restore();});};
  const spot=(g,p,l)=>{g.fillStyle=c.hiColor||'#ff914d';g.beginPath();g.roundRect(-p.w/2-l.fs*.14,-l.fs*.56,p.w+l.fs*.28,l.fs*1.12,l.fs*.16);g.fill();},tint=on=>on&&c.hiStyle!=='box'?c.hiColor||'#ff914d':null;
  const fresh=lt!=null&&c.words?.length&&(c.hiMotion||c.hiStyle==='underline'||c.hiStyle==='glow');
  if(fresh){const words=(look,todo)=>each(g,(q,p,l,on,left)=>{const k=look(p);q.scale(k.s,k.s);q.globalAlpha*=k.a;todo(q,p,l,left);});
   spokenWord(g,c,lt,parts,words,(q,p,l,left,color)=>{if(!d)ink(l,p.s,-p.w/2,0,color||l.color);else{use(q,l);if(!color)under(q,c,l,p.s,-p.w/2,0);face(q,c,l,p.s,-p.w/2,0,left,bw,color);}},bent);}
  else if(!d)each(g,(g,p,l,on)=>{if(on&&c.hiStyle==='box')spot(g,p,l);ink(l,p.s,-p.w/2,0,tint(on)||l.color);});
  else{each(g,(g,p,l,on)=>{if(on&&c.hiStyle==='box')spot(g,p,l);under(g,c,l,p.s,-p.w/2,0);});layered(g,c,q=>each(q,(g,p,l,on,left)=>face(g,c,l,p.s,-p.w/2,0,left,bw,tint(on))));}}
 if(d?.frame&&OVER.has(d.frame.kind))frame();}

// ---------------------------------------------------------------- checking what comes from outside
const C='colour',RULES={caps:'yes',tilt:[-180,180],
 fill:{kind:['gradient','split','stripes','bands','dots','weave','hollow'],a:C,b:C,c:C,d:C,angle:[-360,360],at:[0,1],n:[2,40],w:[.004,.2]},depth:{size:[0,1.5],angle:[-360,360],color:C,b:C},echo:{n:[1,12],x:[-1,1],y:[-1,1],w:[.004,.1],fade:[0,1],solid:'yes',color:C,b:C},
 glow:{color:C,size:[0,3]},soft:{color:C,x:[-1,1],y:[-1,1],blur:[0,2]},line1:{w:[0,.5],color:C},line2:{w:[0,.5],color:C},ghost:{a:C,b:C,x:[-.5,.5],y:[-.5,.5]},cut:{at:[-.5,.5],h:[.01,.5]},path:{kind:['arc','wave','steps','loose'],amount:[-340,340]},
 sub:{main:[0,20],size:[.1,1.5],gap:[-.5,2],spacing:[-.1,1],weight:[100,900],font:'name',italic:'yes',caps:'yes',same:'yes',color:C},frame:{kind:Object.keys(FRAMES),color:C,fill:C,one:C,w:[0,.5],r:[0,2],o:[0,1],pad:[-.3,2],off:[0,.5],two:'yes',center:'yes',right:'yes'}};
const MUST={depth:['color'],echo:['color'],glow:['color'],line1:['w','color'],line2:['w','color'],ghost:['a','b'],fill:['kind'],path:['kind'],frame:['kind']};
function clean(d,say=()=>{},rules=RULES,at='deco'){if(!d||typeof d!=='object'||Array.isArray(d)){say(`"${at}" must be a group of settings.`);return undefined;}const out={};
 for(const [k,v] of Object.entries(d)){const r=Object.hasOwn(rules,k)?rules[k]:null,name=`${at}.${k}`;if(v==null||v===false)continue;if(!r){say(`"${name}" is not a setting. There are: ${Object.keys(rules).join(', ')}.`);continue;}
  if(r===C){if(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))out[k]=v;else say(`"${name}" must be a colour such as #ff914d.`);}else if(r==='yes')out[k]=!!v;else if(r==='name')out[k]=String(v).replace(/["\\;{}<>]/g,'').slice(0,60);
  else if(Array.isArray(r)){if(typeof r[0]==='string'){if(r.includes(v))out[k]=v;else say(`"${name}" is one of: ${r.join(', ')}.`);}else if(Number.isFinite(+v))out[k]=clamp(+v,...r);else say(`"${name}" must be a number.`);}
  else{const q=clean(v,say,r,name);if(q){const no=(MUST[k]||[]).filter(x=>q[x]===undefined);if(no.length)say(`"${name}" needs ${no.join(' and ')}.`);else out[k]=q;}}}
 return out;}
window.StudioVideoText={draw,SCENES,COUNT,MOTIONS,STYLES,timeWords,layout,clean,fontOf,RULES,FRAMES:Object.keys(FRAMES),
 fontsOf:c=>[fontOf(c),...(c.deco?.sub?[fontOf({...c,font:c.deco.sub.font||c.font,weight:c.deco.sub.weight||c.weight,italic:!!c.deco.sub.italic})]:[]),...(c.deco?.frame?.kind==='quote'?['700 40px Gelasio']:[])]};
})();
