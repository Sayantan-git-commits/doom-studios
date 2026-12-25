/* Doom Studios video effects: 3D moves, camera moves, text animation, clipping masks and colour looks.
 * Everything is a pure function of time, so the preview and the exported frame are the same picture.
 *
 * A pose is {x,y,z, rx,ry,rz, s,sx,sy, o, b, px,py}: x is in frame widths, y and z in frame heights (z away from the viewer),
 * turns in radians, o opacity, b blur (share of the frame height), px/py the point it turns around (-1..1 of the object's own box).
 */
(()=>{'use strict';
const PI=Math.PI,TAU=PI*2,sin=Math.sin,cos=Math.cos,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const EASES={
 smooth:k=>1-Math.pow(1-k,3),snap:k=>k>=1?1:1-Math.pow(2,-10*k),
 back:k=>1+2.70158*Math.pow(k-1,3)+1.70158*Math.pow(k-1,2),
 bounce:x=>x<1/2.75?7.5625*x*x:x<2/2.75?7.5625*(x-=1.5/2.75)*x+.75:x<2.5/2.75?7.5625*(x-=2.25/2.75)*x+.9375:7.5625*(x-=2.625/2.75)*x+.984375,
 elastic:k=>k<=0?0:k>=1?1:1+Math.pow(2,-9*k)*sin((k*9-.75)*TAU/3)};
const EASE_NAMES={smooth:'smooth',snap:'fast',back:'overshoot',bounce:'bounce',elastic:'springy'};
// repeatable randomness
const rnd=n=>{const x=sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const wander=(t,n)=>{const i=Math.floor(t),f=t-i,k=f*f*(3-2*f);return (rnd(i+n*57)*(1-k)+rnd(i+1+n*57)*k)*2-1;};

const cat={enter:[],loop:[],camera:[],text:[]};
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
/** One family of moves. Each list is [[name, value], …]; every combination becomes a move. */
function family(kind,group,name,lists,fn){const go=(i,names,vals)=>{if(i<lists.length)return lists[i].forEach(([n,v])=>go(i+1,n?[...names,n]:names,[...vals,v]));
  const full=[name,...names].join(', ').replace(/^([^,]+), (from|to|around|clockwise|anticlockwise)/,'$1 $2');cat[kind].push({id:slug(full),family:slug(name),group,name:full,run:(...a)=>fn(...a,...vals)});};go(0,[],[]);}
const ez=(...n)=>n.map(e=>[EASE_NAMES[e],e]);
const SIDES=[['from left',[-1,0]],['from right',[1,0]],['from above',[0,-1]],['from below',[0,1]]];
const CORNERS=[['from top left',[-1,-1]],['from top right',[1,-1]],['from bottom left',[-1,1]],['from bottom right',[1,1]]];
const SPIN=[['clockwise',1],['anticlockwise',-1]],NF=[['from far away',1],['from the viewer',-1]];

// ---------------------------------------------------------------- entrances: fn(k 0..1, ...variant). Every one also works backwards as an exit.
const Q=(k,e)=>1-EASES[e](k),soft=k=>clamp(k*4,0,1);
family('enter','Fly','Fly in',[[...SIDES,...CORNERS],ez('smooth','snap','back','bounce','elastic')],(k,d,e)=>({x:d[0]*Q(k,e)*1.15,y:d[1]*Q(k,e)*1.15}));
family('enter','Fly','Fly and turn in',[SIDES,ez('smooth','back','bounce','elastic')],(k,d,e)=>{const q=Q(k,e);return {x:d[0]*q*1.15,y:d[1]*q*1.15,ry:-d[0]*q*1.5,rx:d[1]*q*1.5,z:Math.abs(q)*.3};});
family('enter','Depth','Arrive',[NF,ez('smooth','snap','back','bounce','elastic')],(k,d,e)=>{const q=Q(k,e);return {z:d>0?q*6:-Math.max(q,-.3)*1.45,o:soft(k)};});
family('enter','Depth','Slam in',[[['straight',0],['tilted left',-1],['tilted right',1]]],(k,d)=>{const q=Math.pow(1-clamp(k/.55,0,1),3),a=k>.55?sin((k-.55)*60)*Math.pow(1-k,2)*.05:0;return {z:-q*1.4,rz:d*(q*.6+a*2),x:a*.25,b:q*.02,o:soft(k)};});
family('enter','Flip','Flip in',[[['from left',[0,-1]],['from right',[0,1]],['from above',[1,0]],['from below',[-1,0]]],ez('smooth','snap','back','bounce','elastic')],(k,d,e)=>{const q=Q(k,e);return {rx:d[0]*q*PI*.5,ry:d[1]*q*PI*.5,o:soft(k*1.5)};});
family('enter','Flip','Double flip in',[[['sideways',[0,1]],['forwards',[1,0]]],ez('smooth','back')],(k,d,e)=>{const q=Q(k,e);return {rx:d[0]*q*TAU,ry:d[1]*q*TAU,s:clamp(1-q*.8,.02,2),o:soft(k)};});
family('enter','Spin','Spin in',[SPIN,[['half turn',.5],['full turn',1],['two turns',2]],ez('smooth','back')],(k,d,n,e)=>{const q=Q(k,e);return {rz:-d*q*TAU*n,s:clamp(1-q,.001,2),o:soft(k)};});
family('enter','Spin','Screw in',[SPIN,NF,ez('smooth','back')],(k,d,n,e)=>{const q=Q(k,e);return {rz:-d*q*PI*1.5,z:n>0?q*5:-Math.max(q,-.3)*1.4,o:soft(k)};});
family('enter','Spin','Roll in',[[['from left',-1],['from right',1]],ez('smooth','bounce','back')],(k,d,e)=>{const q=Q(k,e);return {x:d*q*1.15,rz:d*q*TAU};});
family('enter','Tumble','Tumble in',[CORNERS,ez('smooth','bounce','elastic')],(k,d,e)=>{const q=Q(k,e);return {x:d[0]*q*.9,y:d[1]*q*.8,rx:d[1]*q*PI,ry:-d[0]*q*PI,rz:d[0]*q*.6,o:soft(k)};});
family('enter','Tumble','Drop in',[[['leaning forward',[1,0]],['leaning back',[-1,0]],['leaning left',[0,-1]],['leaning right',[0,1]]],ez('bounce','elastic','back')],(k,d,e)=>{const q=Q(k,e);return {y:-q*1.15,rx:d[0]*q*.9,rz:d[1]*q*.7};});
family('enter','Hinge','Swing open',[[['from left edge',[-1,0]],['from right edge',[1,0]],['from top edge',[0,-1]],['from bottom edge',[0,1]]],ez('smooth','back','elastic')],(k,d,e)=>{const q=Q(k,e);return {px:d[0],py:d[1],ry:d[0]*q*PI*.5,rx:-d[1]*q*PI*.5,o:soft(k*1.5)};});
family('enter','Hinge','Hang and swing',[[['from left',1],['from right',-1]],ez('smooth','elastic','bounce')],(k,d,e)=>({py:-1.6,rz:d*Q(k,e)*1.3,o:soft(k)}));
family('enter','Hinge','Corner fold',[CORNERS,ez('smooth','back','elastic')],(k,d,e)=>{const q=Q(k,e);return {px:d[0],py:d[1],ry:d[0]*q*1.5,rx:-d[1]*q*1.2,s:clamp(1-q*.4,.02,2),o:soft(k)};});
family('enter','Path','Arc in',[SIDES,[['near',-1],['far',1]]],(k,d,n)=>{const q=Q(k,'smooth'),a=q*PI*.75;return {x:d[0]*sin(a)*.95,y:d[1]*sin(a)*.9,z:n>0?(1-cos(a))*1.6:-sin(a)*.5,ry:-d[0]*a*.7,rx:d[1]*a*.7,o:soft(k)};});
family('enter','Path','Spiral in',[[['rising',1],['falling',-1]],SPIN,[['one turn',1],['two turns',2]]],(k,v,d,n)=>{const q=Q(k,'smooth'),a=q*TAU*n*d;return {x:sin(a)*.35*q,y:v*q*.9,z:(1-cos(a))*.6*q+q,ry:-a,o:soft(k)};});
family('enter','Path','Boomerang',[[['from left',-1],['from right',1]],[['near',-1],['far',1]]],(k,d,n)=>{const q=Q(k,'smooth');return {x:d*q*1.2,y:-sin(q*PI)*.25,z:n*sin(q*PI)*(n>0?1.4:.55),rz:d*q*TAU*1.5};});
family('enter','Unfold','Unfold',[[['from left edge',[-1,0]],['from right edge',[1,0]],['from top edge',[0,-1]],['from bottom edge',[0,1]],['sideways',[0,0,1]],['up and down',[0,0,0]]],ez('smooth','back','elastic')],(k,d,e)=>{const v=clamp(EASES[e](k),.001,2),w=d[0]||d[2];return {px:d[0],py:d[1],sx:w?v:1,sy:w?1:v,o:soft(k*2)};});
family('enter','Unfold','Pop up',[ez('smooth','snap','back','bounce','elastic')],(k,e)=>({s:clamp(EASES[e](k),.001,2),o:soft(k*2)}));
family('enter','Soft','Blur in',[[['light',.01],['medium',.03],['heavy',.08]],[['',0],['rising',1]]],(k,b,u)=>{const q=Q(k,'smooth');return {b:q*b,o:EASES.smooth(k),y:u*q*.08};});
family('enter','Soft','Rise in',[[['small',.05],['medium',.12],['large',.25]]],(k,h)=>({y:Q(k,'smooth')*h,o:EASES.smooth(k)}));

// ---------------------------------------------------------------- loops: fn(time × speed, ...variant)
const SIZE=[['gentle',.5],['medium',1],['wide',2]],AX=[['sideways','ry'],['forwards','rx'],['flat','rz']];
family('loop','Turn','Turn around',[AX,SPIN,[['steady',0],['in steps',1]]],(t,a,d,st)=>{const n=t/6,i=Math.floor(n*4),f=n*4-i;return {[a]:d*(st?(i+EASES.back(clamp(f*2.2,0,1)))/4:n)*TAU};});
family('loop','Sway','Sway',[AX,SIZE],(t,a,m)=>({[a]:sin(t*TAU/4)*.28*m}));
family('loop','Sway','Diagonal sway',[[['rising',1],['falling',-1]],SIZE],(t,d,m)=>({ry:sin(t*TAU/4)*.26*m,rx:d*sin(t*TAU/4)*.2*m}));
family('loop','Sway','Pendulum',[SIZE],(t,m)=>({py:-1.5,rz:sin(t*TAU/2.6)*.16*m}));
family('loop','Sway','Gyro',[SPIN,SIZE],(t,d,m)=>({rx:sin(t*TAU/4)*.2*m,ry:d*cos(t*TAU/4)*.2*m}));
family('loop','Float','Float',[SIZE],(t,m)=>({y:sin(t*TAU/3)*.022*m,ry:sin(t*TAU/5)*.14*m,rz:sin(t*TAU/7)*.03*m}));
family('loop','Float','Drift',[[['up and down','y'],['side to side','x'],['near and far','z']],SIZE],(t,a,m)=>({[a]:sin(t*TAU/3.2)*(a==='z'?.22:.03)*m}));
family('loop','Orbit','Orbit',[[['flat circle',0],['around the viewer',1],['over the top',2]],SPIN,[['small',1],['large',2.2]]],(t,p,d,m)=>{const a=d*t*TAU/5,s=sin(a)*.09*m,c=(cos(a)-1)*.09*m;return p===0?{x:s,y:c*.6}:p===1?{x:s*1.4,z:-c*3,ry:s*1.5}:{y:s,z:-c*3,rx:-s*1.5};});
family('loop','Orbit','Figure eight',[[['flat','y'],['in depth','z']],[['small',1],['large',2.2]]],(t,a,m)=>({x:sin(t*TAU/5)*.08*m,[a]:sin(t*TAU/2.5)*(a==='y'?.03:.2)*m}));
family('loop','Beat','Pulse',[SIZE],(t,m)=>({s:1+.04*m*sin(t*TAU/1.6)}));
family('loop','Beat','Heartbeat',[SIZE],(t,m)=>{const f=t%1.1,h=(x,c)=>Math.exp(-Math.pow((x-c)/.06,2));return {s:1+.07*m*(h(f,.12)+.7*h(f,.34))};});
family('loop','Beat','Hop',[[['low',.5],['high',1.4]]],(t,m)=>{const f=(t%.9)/.9,j=Math.max(0,sin(clamp(f/.7,0,1)*PI)),q=f>.7?sin((f-.7)/.3*PI)*.1*m:0;return {py:1,y:-j*.07*m,sy:1-q,sx:1+q};});
family('loop','Beat','Squash',[SIZE],(t,m)=>{const v=sin(t*TAU/1.4)*.05*m;return {sx:1+v,sy:1-v};});
family('loop','Beat','Tick tock',[SIZE],(t,m)=>{const i=Math.floor(t/.7),f=(t/.7-i);return {rz:(i%2?1:-1)*(EASES.back(clamp(f*4,0,1))*2-1)*.1*m};});
family('loop','Beat','Coin flip',[[['sideways','ry'],['forwards','rx']],[['every 2 seconds',2],['every 4 seconds',4]]],(t,a,n)=>{const f=t%n;return {[a]:EASES.smooth(clamp(f/.9,0,1))*TAU,y:-sin(clamp(f/.9,0,1)*PI)*.04};});
family('loop','Nervous','Handheld',[SIZE],(t,m)=>({x:wander(t*1.1,1)*.012*m,y:wander(t*1.3,2)*.008*m,rz:wander(t*.9,3)*.012*m}));
family('loop','Nervous','Shake',[SIZE],(t,m)=>({x:wander(t*16,4)*.009*m,y:wander(t*17,5)*.006*m,rz:wander(t*15,6)*.015*m}));

// ---------------------------------------------------------------- camera: fn(progress 0..1, seconds, ...variant). The scale keeps the edges out of the picture.
const io=k=>k*k*(3-2*k);
const TO8=[['left',[-1,0]],['right',[1,0]],['up',[0,-1]],['down',[0,1]],['up left',[-1,-1]],['up right',[1,-1]],['down left',[-1,1]],['down right',[1,1]]];
family('camera','Push and pull','Push in',[[['gentle',.08],['medium',.18],['strong',.4]]],(k,t,a)=>({s:1+a*io(k)}));
family('camera','Push and pull','Pull out',[[['gentle',.08],['medium',.18],['strong',.4]]],(k,t,a)=>({s:1+a*(1-io(k))}));
family('camera','Push and pull','Punch in',[[['early',.2],['halfway',.5],['late',.8]],[['small',.12],['big',.35]]],(k,t,at,a)=>({s:1+(k>at?a:0)+.02*k}));
family('camera','Push and pull','Punch twice',[[['small',.1],['big',.25]]],(k,t,a)=>({s:1+a*((k>.33)+(k>.66))+.02*k}));
family('camera','Pan','Pan',[TO8,[['gentle',.08],['wide',.2]]],(k,t,d,a)=>({s:1+a,x:-d[0]*a*(io(k)-.5),y:-d[1]*a*(io(k)-.5)}));
family('camera','Glide','Glide in towards',[TO8],(k,t,d)=>{const z=.3*io(k);return {s:1.001+z,x:-d[0]*z*.5,y:-d[1]*z*.5};});
family('camera','Glide','Glide out from',[TO8],(k,t,d)=>{const z=.3*(1-io(k));return {s:1.001+z,x:-d[0]*z*.5,y:-d[1]*z*.5};});
family('camera','3D','Tilt through',[[['left to right',['ry',1]],['right to left',['ry',-1]],['top to bottom',['rx',1]],['bottom to top',['rx',-1]]],[['subtle',.1],['strong',.24]]],(k,t,d,a)=>({[d[0]]:d[1]*a*(io(k)*2-1),s:1+a*1.5}));
family('camera','3D','Arc around',[[['left',-1],['right',1]],[['and in',1],['and out',-1]]],(k,t,d,n)=>{const q=io(k);return {ry:d*(q-.5)*.34,x:d*(q-.5)*-.06,s:1.28+(n>0?q:1-q)*.16};});
family('camera','3D','Crane',[[['up',-1],['down',1]],[['slow',.6],['sweeping',1]]],(k,t,d,a)=>({rx:d*(io(k)-.5)*.3*a,y:-d*(io(k)-.5)*.12*a,s:1+.36*a}));
family('camera','3D','Dutch roll',[SPIN,[['gentle',.05],['strong',.14]]],(k,t,d,a)=>({rz:d*a*(io(k)*2-1),s:1+a*2.3}));
family('camera','Floating card','Floating card',[[['facing left',-1],['facing right',1]],[['leaning back',.22],['level',0],['leaning forward',-.22]]],(k,t,d,x)=>({s:.74+.05*io(k),ry:-d*(.42-.12*io(k)),rx:x*(1-.4*io(k)),y:sin(t*TAU/5)*.008}));
family('camera','Floating card','Card turns to face',[[['from left',-1],['from right',1]],[['and fills the frame',1],['and stays small',.8]]],(k,t,d,s)=>{const q=1-io(clamp(k*1.6,0,1));return {ry:d*q*1.1,s:s-q*(s-.62)};});
family('camera','Life','Handheld camera',[SIZE],(k,t,m)=>({s:1+.035*m,x:wander(t*.9,1)*.012*m,y:wander(t*1.1,2)*.009*m,rz:wander(t*.7,3)*.006*m}));
family('camera','Life','Breathing',[SIZE],(k,t,m)=>({s:1.001+.02*m*(1-cos(t*TAU/5))}));
family('camera','Life','Earthquake',[SIZE],(k,t,m)=>({s:1+.05*m,x:wander(t*18,4)*.016*m,y:wander(t*19,5)*.012*m,rz:wander(t*17,6)*.012*m}));

// ---------------------------------------------------------------- text: fn(q left to go 1→0, k 0..1, index, count, ...variant) → {x,y (line heights), r, s,sx,sy, o, b}
const UNIT=[['letter by letter','letter'],['word by word','word'],['line by line','line']];
const T=(group,name,ease,fn)=>family('text',group,name,[UNIT],(k,i,n,unit)=>k==null?unit:fn(1-EASES[ease](k),k,i,n));
const TEXT_UNITS=id=>BY.text.get(id)?.run(null,0,0);
T('Move','Rise','smooth',(q,k)=>({y:q*.9,o:soft(k)}));
T('Move','Fall','smooth',(q,k)=>({y:-q*.9,o:soft(k)}));
T('Move','Slide from left','smooth',(q,k)=>({x:-q*1.4,o:soft(k)}));
T('Move','Slide from right','smooth',(q,k)=>({x:q*1.4,o:soft(k)}));
T('Move','Bounce down','bounce',(q,k)=>({y:-q*1.8,o:soft(k*2)}));
T('Move','Spring up','elastic',(q,k)=>({y:q*1.1,o:soft(k*2)}));
T('Move','Alternate','smooth',(q,k,i)=>({y:(i%2?1:-1)*q*1.1,o:soft(k)}));
T('Move','Scatter','smooth',(q,k,i)=>({x:(rnd(i+1)-.5)*6*q,y:(rnd(i+9)-.5)*8*q,r:(rnd(i+5)-.5)*4*q,o:soft(k)}));
T('Size','Pop','back',(q,k)=>({s:Math.max(.001,1-q),o:soft(k*2)}));
T('Size','Springy pop','elastic',(q,k)=>({s:Math.max(.001,1-q),o:soft(k*2)}));
T('Size','Shrink into place','smooth',(q,k)=>({s:1+q*2.5,o:soft(k*.6)}));
T('Size','Slam','snap',(q,k)=>({s:1+q*5,b:q*.25,o:soft(k*.8)}));
T('Size','Stretch up','back',(q,k)=>({sy:Math.max(.001,1-q),o:soft(k*2)}));
T('Size','Squeeze out','back',(q,k)=>({sx:Math.max(.001,1-q),o:soft(k*2)}));
T('Turn','Turn in','back',(q,k)=>({r:-q*1.6,s:1-q*.4,o:soft(k)}));
T('Turn','Flip over','smooth',(q,k)=>({sy:Math.max(.001,cos(clamp(q,0,1)*PI*.5)),y:q*.4,o:soft(k)}));
T('Turn','Revolve','smooth',(q,k)=>({sx:cos(q*PI*1.5),o:soft(k)}));
T('Turn','Swing in','elastic',(q,k)=>({r:q*.9,y:-Math.abs(q)*.2,o:soft(k*2)}));
T('Soft','Fade','smooth',(q,k)=>({o:k}));
T('Soft','Focus','smooth',(q,k)=>({b:q*.35,o:EASES.smooth(k)}));
T('Soft','Focus and rise','smooth',(q,k)=>({b:q*.3,y:q*.5,o:EASES.smooth(k)}));
T('Type','Typewriter','smooth',(q,k)=>({o:k>0?1:0}));
T('Type','Flicker on','smooth',(q,k,i)=>({o:k>=1?1:rnd(Math.floor(k*9)+i*13)<k*.9+.1?1:.12}));
T('Type','Random order','smooth',(q,k)=>({o:k,s:1-q*.15}));

const BY=Object.fromEntries(Object.entries(cat).map(([k,l])=>[k,new Map(l.map(m=>[m.id,m]))]));
const NUL={x:0,y:0,z:0,rx:0,ry:0,rz:0,s:1,sx:1,sy:1,o:1,b:0,px:0,py:0};
function join(A,B){if(!B)return A;return {x:A.x+(B.x||0),y:A.y+(B.y||0),z:A.z+(B.z||0),rx:A.rx+(B.rx||0),ry:A.ry+(B.ry||0),rz:A.rz+(B.rz||0),s:A.s*(B.s??1),sx:A.sx*(B.sx??1),sy:A.sy*(B.sy??1),o:A.o*(B.o??1),b:A.b+(B.b||0),px:B.px||A.px,py:B.py||A.py};}
/** Where a clip is, lt seconds after it started. */
function pose(c,lt){let p=NUL;const t=Math.max(0,lt),D=c.duration;
 if(c.enter&&BY.enter.has(c.enter.id)){const d=Math.min(c.enter.d||.8,D);if(t<d)p=join(p,BY.enter.get(c.enter.id).run(clamp(t/d,0,1)));}
 if(c.exit&&BY.enter.has(c.exit.id)){const d=Math.min(c.exit.d||.6,D),left=D-t;if(left<d)p=join(p,BY.enter.get(c.exit.id).run(clamp(left/d,0,1)));}
 if(c.move&&BY.loop.has(c.move.id))p=join(p,scaled(BY.loop.get(c.move.id).run(t*(c.move.speed||1)),c.move.amount??1));
 if(c.camera&&BY.camera.has(c.camera.id))p=join(p,BY.camera.get(c.camera.id).run(clamp(t/D,0,1),t));
 return p;}
const FULL=/turn-around|coin-flip/;
function scaled(q,a){if(a===1)return q;const o={};for(const [k,v] of Object.entries(q))o[k]=k==='s'||k==='sx'||k==='sy'?1+(v-1)*a:k==='px'||k==='py'||k==='o'||Math.abs(v)>3?v:v*a;return o;}
const moves=c=>!!(c.enter||c.exit||c.move||c.camera);

// ---------------------------------------------------------------- flat pictures in real perspective
const gl2=(opt)=>{const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true,...opt});if(!gl)throw Error('This browser cannot draw effects (WebGL 2 is off).');return {canvas,gl};};
function program(gl,vs,fs,names){const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(x));return x;},p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.bindAttribLocation(p,0,'q');gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())throw Error(gl.getProgramInfoLog(p));p.at=Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(p,n)]));return p;}
function quad(gl){gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
let P3=null,G=null;
const EYE=1.8; // distance of the viewer, in frame heights
function planes(){if(P3&&!P3.gl.isContextLost())return P3;P3=gl2({antialias:true});const {gl}=P3;quad(gl);
 P3.p=program(gl,`in vec2 q;out vec2 v;uniform float A;uniform vec2 c;uniform vec3 m;uniform vec3 t;uniform vec2 s;
 void main(){v=q;vec3 w=vec3(((q-.5)*vec2(A,1)-c)*s,0);float a=cos(t.z),b=sin(t.z);w=vec3(w.x*a-w.y*b,w.x*b+w.y*a,0);a=cos(t.x);b=sin(t.x);w=vec3(w.x,w.y*a-w.z*b,w.y*b+w.z*a);a=cos(t.y);b=sin(t.y);w=vec3(w.x*a+w.z*b,w.y,-w.x*b+w.z*a);w+=vec3(c,0)+m;gl_Position=vec4(w.x*${EYE.toFixed(2)}/(A*.5),-w.y*${EYE.toFixed(2)}/.5,0.,${EYE.toFixed(2)}+w.z);}`,
  'in vec2 v;out vec4 o;uniform sampler2D I;uniform float k;void main(){o=texture(I,v)*k;}',['A','c','m','t','s','I','k']);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8);
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.enable(gl.BLEND);return P3;}
/** Draw a full-frame picture moved by one pose, or the average of several (motion blur). box: the object inside it, in 0..1 of the frame. */
function plane(src,poses,box={x:0,y:0,w:1,h:1}){const E=planes(),{gl,canvas,p}=E,w=src.width,h=src.height,A=w/h;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(p);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);gl.generateMipmap(gl.TEXTURE_2D);
 gl.uniform1i(p.at.I,0);gl.uniform1f(p.at.A,A);gl.blendFunc(gl.ONE,poses.length>1?gl.ONE:gl.ONE_MINUS_SRC_ALPHA);
 for(const q of poses){gl.uniform2f(p.at.c,(box.x+box.w*(.5+q.px*.5)-.5)*A,box.y+box.h*(.5+q.py*.5)-.5);gl.uniform3f(p.at.m,q.x*A,q.y,q.z);gl.uniform3f(p.at.t,q.rx,q.ry,q.rz);gl.uniform2f(p.at.s,q.s*q.sx,q.s*q.sy);gl.uniform1f(p.at.k,q.o/poses.length);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
 return canvas;}

// ---------------------------------------------------------------- colour: looks, corrections and green screen
const H=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255);
const GRADE={exposure:0,contrast:0,saturation:0,temp:0,tint:0,hue:0,fade:0,vignette:0,grain:0,sharpen:0,steps:0,mono:0,split:0,lo:'#000000',hi:'#ffffff',duo:0};
const LOOKS=Object.entries({
 'Clean':['Natural',{contrast:.08,saturation:.08}],'Bright day':['Natural',{exposure:.18,contrast:.05,saturation:.1}],'Crisp':['Natural',{contrast:.2,sharpen:.6}],'Soft light':['Natural',{exposure:.1,contrast:-.15,fade:.06}],'Rich':['Natural',{contrast:.18,saturation:.28}],'Muted':['Natural',{saturation:-.35,contrast:.05}],'Skin friendly':['Natural',{temp:.12,tint:.04,exposure:.06}],
 'Golden hour':['Warm',{temp:.45,exposure:.06,saturation:.12,split:.25,lo:'#3a1c2c',hi:'#ffd9a0'}],'Honey':['Warm',{temp:.35,fade:.08,contrast:-.05}],'Desert':['Warm',{temp:.5,tint:-.06,saturation:-.1,contrast:.15}],'Ember':['Warm',{temp:.3,contrast:.28,split:.4,lo:'#2a0c08',hi:'#ffb36b'}],'Autumn':['Warm',{temp:.25,hue:-.04,saturation:.15,fade:.05}],'Candle':['Warm',{temp:.6,exposure:-.12,vignette:.5}],
 'Arctic':['Cool',{temp:-.45,exposure:.08,contrast:.08}],'Moonlight':['Cool',{temp:-.5,exposure:-.2,saturation:-.25,vignette:.35}],'Steel':['Cool',{temp:-.25,saturation:-.4,contrast:.25}],'Deep sea':['Cool',{temp:-.35,tint:-.15,split:.45,lo:'#05283b',hi:'#c8f4ee'}],'Morning mist':['Cool',{temp:-.15,fade:.18,contrast:-.18}],'Blue hour':['Cool',{split:.5,lo:'#101b4d',hi:'#ffd7c2',contrast:.1}],
 'Teal and orange':['Film',{split:.5,lo:'#0b4452',hi:'#ffc996',contrast:.18}],'Blockbuster':['Film',{split:.65,lo:'#063a4a',hi:'#ffb877',contrast:.3,vignette:.25}],'Faded film':['Film',{fade:.2,contrast:-.08,saturation:-.15,grain:.35}],'Seventies':['Film',{temp:.3,fade:.16,saturation:-.1,grain:.4,split:.3,lo:'#3a2a1a',hi:'#ffe9b8'}],'Instant photo':['Film',{fade:.14,temp:.15,tint:.08,contrast:.1,vignette:.3}],'Bleach':['Film',{saturation:-.55,contrast:.45}],'Night film':['Film',{exposure:-.15,contrast:.22,split:.5,lo:'#08202a',hi:'#ffe2a8',grain:.3}],'Old reel':['Film',{mono:1,split:.6,lo:'#24170c',hi:'#f5e3c3',grain:.6,vignette:.6,fade:.1}],'Noir drama':['Film',{mono:1,contrast:.55,vignette:.6,grain:.25}],
 'Black and white':['Mono',{mono:1}],'High contrast mono':['Mono',{mono:1,contrast:.5}],'Soft mono':['Mono',{mono:1,contrast:-.1,fade:.14}],'Sepia':['Mono',{mono:1,split:.75,lo:'#2b1a0d',hi:'#fbe6c4'}],'Silver':['Mono',{mono:1,exposure:.1,split:.3,lo:'#151a22',hi:'#f3f7ff'}],'Cyanotype':['Mono',{mono:1,duo:1,lo:'#0a2350',hi:'#eef6ff'}],
 'Ember dusk':['Two colours',{mono:1,duo:1,lo:'#120a1f',hi:'#ff914d'}],'Candy':['Two colours',{mono:1,duo:1,lo:'#3b0f6b',hi:'#ff9fc6'}],'Mint':['Two colours',{mono:1,duo:1,lo:'#06343a',hi:'#b9ffdf'}],'Crimson':['Two colours',{mono:1,duo:1,lo:'#1c0208',hi:'#ff5a5a'}],'Royal':['Two colours',{mono:1,duo:1,lo:'#0b0f4a',hi:'#ffd36b'}],'Acid':['Two colours',{mono:1,duo:1,lo:'#10240a',hi:'#d6ff3b'}],'Violet':['Two colours',{mono:1,duo:1,lo:'#17083a',hi:'#c8b3ff'}],
 'Neon night':['Bold',{contrast:.3,saturation:.5,split:.45,lo:'#1b0a52',hi:'#ff8fe0'}],'Pop':['Bold',{contrast:.25,saturation:.6}],'Poster':['Bold',{steps:5,contrast:.2,saturation:.3}],'Comic':['Bold',{steps:4,saturation:.5,sharpen:1.5}],'Cross process':['Bold',{hue:.05,contrast:.3,split:.5,lo:'#0c2a5a',hi:'#f2ff9c'}],'Infrared':['Bold',{hue:.45,saturation:.2,contrast:.15}],'Sunburn':['Bold',{temp:.7,contrast:.3,saturation:.3}],'Toxic':['Bold',{tint:-.5,contrast:.25,saturation:.2}],'Dream':['Bold',{exposure:.15,fade:.14,split:.5,lo:'#4a2a6b',hi:'#ffe0f0'}]
}).map(([name,[group,g]])=>({id:slug(name),name,group,g}));
const LOOK=new Map(LOOKS.map(l=>[l.id,l]));
function grader(){if(G&&!G.gl.isContextLost())return G;G=gl2({antialias:false});const {gl}=G;quad(gl);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 G.p=program(gl,'in vec2 q;out vec2 v;void main(){v=vec2(q.x,1.-q.y);gl_Position=vec4(q*2.-1.,0,1);}',`in vec2 v;out vec4 o;uniform sampler2D I;uniform vec2 px;uniform vec4 a,b,c,e;uniform vec3 lo,hi,kc;uniform vec4 ks;uniform float n;uniform highp sampler3D T;uniform vec3 tl;
 float H(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
 vec2 uvc(vec3 x){return vec2(dot(x,vec3(-.169,-.331,.5)),dot(x,vec3(.5,-.419,-.081)));}
 void main(){vec4 s=texture(I,v);vec3 x=s.rgb;float A=s.a;
 if(ks.x>.5){float d=distance(uvc(x),uvc(kc));A*=smoothstep(ks.y,ks.y+ks.z+.001,d);float g=max(kc.r,max(kc.g,kc.b));float m=1.-smoothstep(ks.y,ks.y+ks.z+.25,d);if(kc.g>=g)x.g=mix(x.g,min(x.g,max(x.r,x.b)),m*ks.w);else if(kc.b>=g)x.b=mix(x.b,min(x.b,max(x.r,x.g)),m*ks.w);}
 if(c.w>0.){vec3 t=texture(I,v+vec2(px.x,0)).rgb+texture(I,v-vec2(px.x,0)).rgb+texture(I,v+vec2(0,px.y)).rgb+texture(I,v-vec2(0,px.y)).rgb;x+=(x-t*.25)*c.w;}
 x*=exp2(a.x*2.);x.r*=1.+a.w*.35;x.b*=1.-a.w*.35;x.g*=1.-b.x*.3;
 if(b.y!=0.){float h=b.y*6.2831853,C=cos(h),S=sin(h);vec3 k=vec3(.57735);x=x*C+cross(k,x)*S+k*dot(k,x)*(1.-C);}
 x=clamp(x,0.,4.);x=(x-.5)*(1.+a.y*1.4)+.5;float l=dot(clamp(x,0.,1.),vec3(.2126,.7152,.0722));x=mix(vec3(l),x,(1.+a.z)*(1.-e.x));
 if(e.w>.5)x=mix(lo,hi,clamp(l,0.,1.));else if(e.z>0.)x=mix(x,mix(x*(lo*1.6+.35)+lo*.12,x*mix(vec3(1),hi,.9),smoothstep(0.,.9,l)),e.z);
 if(tl.x>0.)x=mix(x,texture(T,clamp(x,0.,1.)*tl.y+tl.z).rgb,tl.x);
 if(e.y>1.)x=floor(clamp(x,0.,1.)*e.y+.5)/e.y;x=x*(1.-b.z)+b.z*vec3(.62,.6,.6);
 vec2 q=(v-.5)*2.;x*=1.-b.w*smoothstep(.35,1.9,dot(q,q));if(c.x>0.)x+=(H(floor(v/px/c.y)+n*vec2(17.3,9.1))-.5)*c.x*.3;
 o=vec4(clamp(x,0.,1.)*A,A);}`,['I','px','a','b','c','e','lo','hi','kc','ks','n','T','tl']);G.luts=new Map();return G;}
const gradeOf=c=>{const L=c.look&&LOOK.get(c.look.id),k=c.look?.amount??1,g={...GRADE};if(L)for(const [n,v] of Object.entries(L.g))g[n]=typeof v==='number'&&n!=='steps'&&n!=='duo'?v*k:v;for(const [n,v] of Object.entries(c.adj||{}))if(typeof g[n]==='number')g[n]+=v;if(L?.g.duo&&k<1)g.duo=k>.5?1:0;return g;};
const grades=c=>!!(c.look||c.key||c.lut||(c.adj&&Object.values(c.adj).some(v=>v)));
function grade(src,c,frame=0){const E=grader(),{gl,canvas,p}=E,w=src.width,h=src.height,g=gradeOf(c),k=c.key;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.disable(gl.BLEND);gl.useProgram(p);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
 const u=p.at;gl.uniform1i(u.I,0);gl.uniform2f(u.px,1/w,1/h);gl.uniform4f(u.a,g.exposure,g.contrast,g.saturation,g.temp);gl.uniform4f(u.b,g.tint,g.hue,g.fade,g.vignette);gl.uniform4f(u.c,g.grain,Math.max(1,h/1300),0,g.sharpen);gl.uniform4f(u.e,g.mono,g.steps,g.split,g.duo);gl.uniform3fv(u.lo,H(g.lo));gl.uniform3fv(u.hi,H(g.hi));
 gl.uniform3fv(u.kc,H(k?.color||'#00ff00'));gl.uniform4f(u.ks,k?1:0,(k?.range??.35)*.5,(k?.soft??.2)*.4,k?.spill??1);gl.uniform1f(u.n,frame%997);
 const L=c.lut&&window.StudioVideoPro?.lutData(c.lut.id);gl.uniform1i(u.T,1);gl.uniform3f(u.tl,L?clamp(c.lut.amount??1,0,1):0,L?(L.size-1)/L.size:1,L?.5/L.size:0);
 if(L){let tex=E.luts.get(L.key);if(!tex){tex=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_3D,tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage3D(gl.TEXTURE_3D,0,gl.RGB8,L.size,L.size,L.size,0,gl.RGB,gl.UNSIGNED_BYTE,L.rgb);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,k,gl.LINEAR);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,k,gl.CLAMP_TO_EDGE);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);if(E.luts.size>12)E.luts.clear();E.luts.set(L.key,tex);}else{gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_3D,tex);}gl.activeTexture(gl.TEXTURE0);}
 gl.drawArrays(gl.TRIANGLE_STRIP,0,4);return canvas;}

// ---------------------------------------------------------------- clipping masks. Each draws a path in a box from -1 to 1.
const poly=pts=>g=>{pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();};
const ring=(n,r)=>{const a=[];for(let i=0;i<n;i++){const t=i/n*TAU-PI/2,k=r(i,t);a.push([cos(t)*k,sin(t)*k]);}return poly(a);};
const star=(n,k)=>ring(n*2,i=>i%2?k:1),gon=n=>ring(n,()=>1);
const smooth=r=>ring(240,(i,t)=>r(t+PI/2)),blob=s=>smooth(t=>.8+.1*sin(t*2+s)+.06*sin(t*3+s*2.3)+.05*sin(t*5+s*4.1));
const rect=(x,y,w,h,r=0)=>g=>g.roundRect(x,y,w,h,r),many=(...f)=>g=>f.forEach(x=>x(g));
const grid=(nx,ny,gap)=>many(...Array.from({length:nx*ny},(_,i)=>{const w=2/nx,h=2/ny;return rect(-1+(i%nx)*w+gap/2,-1+Math.floor(i/nx)*h+gap/2,w-gap,h-gap,.03);}));
const edge=(n,a,s)=>Array.from({length:n+1},(_,i)=>[-1+2*i/n,a*(rnd(i+s)-.5)]);
const MASKS=Object.entries({
 'Circle':['Basic',g=>g.arc(0,0,1,0,TAU)],'Rounded box':['Basic',rect(-1,-1,2,2,.18)],'Very round box':['Basic',rect(-1,-1,2,2,.45)],'Box':['Basic',rect(-1,-1,2,2)],'Pill':['Basic',rect(-1,-.5,2,1,.5)],'Tall pill':['Basic',rect(-.5,-1,1,2,.5)],'Ring':['Basic',g=>{g.arc(0,0,1,0,TAU);g.moveTo(.55,0);g.arc(0,0,.55,0,TAU,true);}],'Half circle':['Basic',g=>{g.arc(0,.5,1,PI,TAU);g.closePath();}],'Quarter circle':['Basic',g=>{g.moveTo(-1,1);g.arc(-1,1,2,-PI/2,0);g.closePath();}],
 'Triangle':['Angles',poly([[0,-1],[1,1],[-1,1]])],'Triangle down':['Angles',poly([[-1,-1],[1,-1],[0,1]])],'Diamond':['Angles',gon(4)],'Pentagon':['Angles',gon(5)],'Hexagon':['Angles',gon(6)],'Octagon':['Angles',gon(8)],'Slanted box':['Angles',poly([[-.6,-1],[1,-1],[.6,1],[-1,1]])],'Slanted box left':['Angles',poly([[-1,-1],[.6,-1],[1,1],[-.6,1]])],'Trapezium':['Angles',poly([[-.6,-1],[.6,-1],[1,1],[-1,1]])],'Chevron':['Angles',poly([[-1,-1],[.4,-1],[1,0],[.4,1],[-1,1],[-.4,0]])],
 'Four point star':['Stars',star(4,.36)],'Star':['Stars',star(5,.45)],'Six point star':['Stars',star(6,.58)],'Burst':['Stars',star(14,.8)],'Big burst':['Stars',star(24,.86)],'Sparkle':['Stars',ring(160,(i,t)=>Math.pow(Math.pow(Math.abs(cos(t)),.6)+Math.pow(Math.abs(sin(t)),.6),-1/.6))],
 'Heart':['Nature',g=>{g.moveTo(0,.95);g.bezierCurveTo(-1.5,-.15,-.85,-1.15,0,-.45);g.bezierCurveTo(.85,-1.15,1.5,-.15,0,.95);g.closePath();}],'Flower':['Nature',smooth(t=>.78+.22*cos(t*5))],'Daisy':['Nature',smooth(t=>.8+.2*cos(t*8))],'Clover':['Nature',smooth(t=>.7+.3*Math.abs(cos(t*2)))],'Leaf':['Nature',g=>{g.moveTo(-1,1);g.quadraticCurveTo(-1,-1,1,-1);g.quadraticCurveTo(1,1,-1,1);g.closePath();}],'Drop':['Nature',g=>{g.moveTo(0,-1);g.bezierCurveTo(.2,-.5,.65,0,.65,.35);g.arc(0,.35,.65,0,PI);g.bezierCurveTo(-.65,0,-.2,-.5,0,-1);g.closePath();}],'Moon':['Nature',g=>{g.arc(0,0,1,.9,TAU-.9);g.arc(.62,0,.783,TAU-1.571,1.571,true);g.closePath();}],'Cloud':['Nature',many(...[[-.5,.2,.45],[0,-.1,.6],[.5,.15,.5],[.1,.3,.45]].map(([x,y,r])=>g=>{g.moveTo(x+r,y);g.arc(x,y,r,0,TAU);}))],
 'Blob one':['Organic',blob(0)],'Blob two':['Organic',blob(1.7)],'Blob three':['Organic',blob(3.3)],'Blob four':['Organic',blob(5.1)],'Torn paper':['Organic',poly([...edge(26,.16,1).map(([x,y])=>[x,y-.9]),...edge(26,.16,40).map(([x,y])=>[-x,y+.9])])],'Brush stroke':['Organic',poly([...edge(40,.22,3).map(([x,y])=>[x+.06*rnd(x*91),y-.45]),...edge(40,.22,77).map(([x,y])=>[-x-.06*rnd(x*37),y+.45])])],
 'Arch':['Frames',g=>{g.moveTo(-.75,1);g.lineTo(-.75,-.25);g.arc(0,-.25,.75,PI,TAU);g.lineTo(.75,1);g.closePath();}],'Ticket':['Frames',g=>{g.moveTo(-1,-.6);g.lineTo(1,-.6);g.lineTo(1,-.18);g.arc(1,0,.18,-PI/2,PI/2,true);g.lineTo(1,.6);g.lineTo(-1,.6);g.lineTo(-1,.18);g.arc(-1,0,.18,PI/2,-PI/2,true);g.closePath();}],'Speech bubble':['Frames',g=>{rect(-1,-.8,2,1.35,.3)(g);g.moveTo(-.45,.5);g.lineTo(-.55,.95);g.lineTo(0,.5);g.closePath();}],'Shield':['Frames',g=>{g.moveTo(0,-1);g.quadraticCurveTo(.5,-.72,.85,-.75);g.quadraticCurveTo(.95,.5,0,1);g.quadraticCurveTo(-.95,.5,-.85,-.75);g.quadraticCurveTo(-.5,-.72,0,-1);g.closePath();}],'Map pin':['Frames',g=>{g.moveTo(0,1);g.bezierCurveTo(-.25,.45,-.7,.1,-.7,-.3);g.arc(0,-.3,.7,PI,TAU);g.bezierCurveTo(.7,.1,.25,.45,0,1);g.closePath();}],'Arrow':['Frames',poly([[-1,-.3],[.1,-.3],[.1,-.8],[1,0],[.1,.8],[.1,.3],[-1,.3]])],'Plus':['Frames',poly([[-.35,-1],[.35,-1],[.35,-.35],[1,-.35],[1,.35],[.35,.35],[.35,1],[-.35,1],[-.35,.35],[-1,.35],[-1,-.35],[-.35,-.35]])],'Bolt':['Frames',poly([[.2,-1],[-.7,.15],[-.08,.15],[-.25,1],[.7,-.25],[.08,-.25]])],'Gear':['Frames',ring(160,(i,t)=>((t+PI/2)/TAU*10%1+1)%1<.5?1:.8)],
 'Two columns':['Split',grid(2,1,.06)],'Three columns':['Split',grid(3,1,.06)],'Five columns':['Split',grid(5,1,.05)],'Two rows':['Split',grid(1,2,.06)],'Three rows':['Split',grid(1,3,.06)],'Four tiles':['Split',grid(2,2,.06)],'Nine tiles':['Split',grid(3,3,.05)],'Upper half':['Split',rect(-1,-1,2,1)],'Lower half':['Split',rect(-1,0,2,1)],'Left half':['Split',rect(-1,-1,1,2)],'Right half':['Split',rect(0,-1,1,2)],'Diagonal half':['Split',poly([[-1,-1],[1,-1],[-1,1]])],'Other diagonal half':['Split',poly([[1,-1],[1,1],[-1,1]])],'Slanted slices':['Split',many(...[-1,-.33,.34].map(x=>poly([[x+.22,-1],[x+.82,-1],[x+.6,1],[x,1]])))]
}).map(([name,[group,draw]])=>({id:slug(name),name,group,draw}));
const MASK=new Map(MASKS.map(m=>[m.id,m]));
let cut=null;
/** Keep only what lies inside the shape. box is in pixels of the canvas. */
function mask(canvas,m,box){const M=MASK.get(m.id);if(!M)return;const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,k=m.size??.9,hw=box.w/2,hh=box.h/2,u=Math.min(hw,hh),sx=(m.fill?hw:u)*k,sy=(m.fill?hh:u)*k,f=(m.feather||0)*u;
 const path=new Path2D(),P=new Path2D();M.draw(P);path.addPath(P,new DOMMatrix().translate(box.x+box.w*(m.x??.5),box.y+box.h*(m.y??.5)).rotate(m.turn||0).scale(sx,sy));
 cut||=document.createElement('canvas');if(cut.width!==w||cut.height!==h){cut.width=w;cut.height=h;}const q=cut.getContext('2d');q.clearRect(0,0,w,h);q.save();if(f>.3)q.filter=`blur(${f.toFixed(2)}px)`;q.fill(path,M.id==='ring'?'evenodd':'nonzero');q.restore();
 g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation=m.invert?'destination-out':'destination-in';g.drawImage(cut,0,0);if(m.border>0){g.globalCompositeOperation='source-over';g.lineJoin='round';g.lineWidth=m.border*u*.1;g.strokeStyle=m.borderColor||'#ffffff';g.stroke(path);}g.restore();}

const BLENDS=['normal','screen','multiply','overlay','soft-light','hard-light','lighten','darken','color-dodge','color-burn','difference','exclusion','luminosity','color'];
const list=l=>l.map(({id,name,group,family})=>({id,name,group,...(family?{family}:{})}));
(typeof window==='undefined'?globalThis:window).StudioFx={EASES,ENTER:cat.enter,LOOP:cat.loop,CAMERA:cat.camera,TEXT:cat.text,MASKS,LOOKS,BLENDS,ADJUST:Object.keys(GRADE).filter(k=>typeof GRADE[k]==='number'&&!['split','duo','mono'].includes(k)),
 get:(kind,id)=>BY[kind]?.get(id),textUnit:TEXT_UNITS,pose,moves,plane,grade,grades,mask,EYE,NUL,clamp,rnd,
 catalog:()=>({entrances:list(cat.enter),loops:list(cat.loop),camera:list(cat.camera),text:list(cat.text),masks:list(MASKS),looks:list(LOOKS),blends:BLENDS})};
})();
