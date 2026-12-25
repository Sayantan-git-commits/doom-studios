/* Doom Studios video transitions.
 * Our own WebGL shaders: each family below is one piece of GLSL, and its variants only change direction, shape, size or colour.
 * Every transition starts exactly on picture A and ends exactly on picture B (video-fx-checks.cjs proves it).
 * In the GLSL: u = position (0..1, y down), p = progress, r = width / height, k = numbers of the variant, d = direction, col = colour.
 */
(()=>{'use strict';
const HEAD=`#version 300 es
precision highp float;
in vec2 v;out vec4 o;uniform sampler2D A,B;uniform float p,r;uniform vec4 k;uniform vec2 d;uniform vec3 col;
const float PI=3.14159265;
vec3 a(vec2 u){return texture(A,clamp(u,0.,1.)).rgb;}
vec3 b(vec2 u){return texture(B,clamp(u,0.,1.)).rgb;}
float in1(vec2 u){vec2 s=step(vec2(0),u)*step(u,vec2(1));return s.x*s.y;}
float hash(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
vec2 hash2(vec2 q){return vec2(hash(q),hash(q+17.3));}
float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 q){float s=0.,w=.5;for(int i=0;i<5;i++){s+=w*noise(q);q=q*2.03+7.1;w*=.5;}return clamp((s-.16)/.66,0.,1.);}
mat2 rot(float x){float c=cos(x),s=sin(x);return mat2(c,s,-s,c);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float bump(float x){return x<=0.||x>=1.?0.:sin(PI*x);}
float io(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
// 1 where B shows, for a field t in 0..1 that the progress sweeps through with a soft edge s
float sweep(float t,float s){return p<=0.?0.:p>=1.?1.:1.-smoothstep(p*(1.+s)-s,p*(1.+s)+1e-5,t);}
// 0 at the side the movement starts from, 1 at the side it moves towards
float along(vec2 u){vec2 n=normalize(d),q=u-.5;return clamp(dot(q,n)/(abs(n.x)+abs(n.y))+.5,0.,1.);}
float across(vec2 u){vec2 n=normalize(d);return dot(u,vec2(-n.y,n.x));}
vec2 mirror(vec2 u){return 1.-abs(mod(u,2.)-1.);}
vec3 blurA(vec2 u,vec2 s){vec3 c=vec3(0);for(int i=0;i<24;i++)c+=a(mirror(u+s*((float(i)+.5)/24.-.5)));return c/24.;}
vec3 blurB(vec2 u,vec2 s){vec3 c=vec3(0);for(int i=0;i<24;i++)c+=b(mirror(u+s*((float(i)+.5)/24.-.5)));return c/24.;}
`;
// A flat sheet in perspective: centre c, half axes x and y (the frame is 1 high). Gives the position on the sheet and its distance, or -1.
const SHEET=`vec3 sheet(vec2 u,vec3 c,vec3 x,vec3 y){vec3 O=vec3(0,0,-1.6),D=vec3((u-.5)*vec2(r,1),1.6),n=cross(x,y);float q=dot(D,n);if(abs(q)<1e-5)return vec3(0,0,-1);float t=dot(c-O,n)/q;if(t<.02)return vec3(0,0,-1);vec3 h=O+D*t-c;vec2 w=vec2(dot(h,x)/dot(x,x),dot(h,y)/dot(y,y))*.5+.5;return in1(w)>0.?vec3(w,t):vec3(0,0,-1);}
vec3 ry(vec3 q,float t){float c=cos(t),s=sin(t);return vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c);}
vec3 rx(vec3 q,float t){float c=cos(t),s=sin(t);return vec3(q.x,q.y*c-q.z*s,q.y*s+q.z*c);}
vec3 tn(vec3 q,float t){return abs(d.x)>.5?ry(q,t*d.x):rx(q,-t*d.y);}
const vec3 BG=vec3(.03,.03,.035);
`;
const EASE=`float ez(float x,float m){if(x>=1.)return 1.;if(x<=0.)return 0.;if(m<.5)return x*x*x*(x*(x*6.-15.)+10.);
 if(m<1.5){if(x<1./2.75)return 7.5625*x*x;if(x<2./2.75){x-=1.5/2.75;return 7.5625*x*x+.75;}if(x<2.5/2.75){x-=2.25/2.75;return 7.5625*x*x+.9375;}x-=2.625/2.75;return 7.5625*x*x+.984375;}
 if(m<2.5)return 1.+pow(2.,-9.*x)*sin((x*9.-.75)*2.*PI/3.);return 1.-pow(1.-x,5.);}
`;
const SHAPES=`float shape(vec2 q,float s){ // the size at which the shape reaches q
 float x=abs(q.x),y=abs(q.y),l=length(q)+1e-5,t=atan(q.x,-q.y);
 if(s<.5)return l;if(s<1.5)return x+y;if(s<2.5)return max(x,y);if(s<3.5)return max(x*.866+y*.5,y);
 if(s<4.5){float w=abs(mod(t,2.*PI/5.)/(PI/5.)-1.);return l/mix(.42,1.,w*w*.6+w*.4);}
 if(s<5.5)return length(vec2(x,-q.y-.75*sqrt(x*l)));
 if(s<6.5)return max(x*.866-q.y*-.5,-q.y*-1.*-1.)*1.3;if(s<7.5)return min(max(x*2.6,y),max(x,y*2.6));
 if(s<8.5)return max(max(x,y),(x+y)*.7071);if(s<9.5)return l/(1.+.16*cos(t*8.));return l/(1.+.28*cos(t*5.));}
`.replace('max(x*.866-q.y*-.5,-q.y*-1.*-1.)','max(x*.866-q.y*.5,q.y)');

const D8={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1],'up left':[-1,-1],'up right':[1,-1],'down left':[-1,1],'down right':[1,1]};
const D4=['left','right','up','down'],ALL8=Object.keys(D8);
const COLORS={black:[0,0,0],white:[1,1,1],orange:[1,.49,.2],blue:[.16,.35,1],red:[.9,.1,.13],cream:[.97,.93,.85],green:[.1,.72,.42],pink:[1,.36,.62],violet:[.45,.22,.95],gold:[1,.78,.3]};
// A variant is [end of its name, {k, d, col}]; mix() combines two lists of them.
const dirs=list=>list.map(n=>[n,{d:D8[n]}]);
const cols=list=>list.map(n=>[n,{col:COLORS[n]}]);
const nums=o=>Object.entries(o).map(([n,k])=>[n,{k:[].concat(k)}]);
const mix=(a,b)=>a.flatMap(([n,x])=>b.map(([m,y])=>[[n,m].filter(Boolean).join(', '),{...x,...y,k:[...(x.k||[]),...(y.k||[])]}]));
const one=[['',{}]],turns=nums({clockwise:1,anticlockwise:-1});
const F=[],add=(id,name,group,variants,...code)=>F.push({id,name,group,variants,body:code.slice(0,-1).join('')+`vec3 T(vec2 u){${code.at(-1)}}`});

// ---------------------------------------------------------------- fades
add('dissolve','Cross dissolve','Fade',one,'return mix(a(u),b(u),p);');
add('film','Film dissolve','Fade',one,'return p<=0.?a(u):p>=1.?b(u):pow(mix(pow(a(u),vec3(2.2)),pow(b(u),vec3(2.2)),p),vec3(1./2.2));');
add('dip','Dip to','Fade',cols(Object.keys(COLORS)),'return p<.5?mix(a(u),col,io(p*2.)):mix(col,b(u),io(p*2.-1.));');
add('flash','Flash','Fade',mix(cols(['white','orange','gold','blue','pink']),nums({soft:.8,strong:2.2})),'return mix(a(u),b(u),smoothstep(.35,.65,p))+col*pow(bump(p),2.)*k.x;');
add('tone','Tone fade','Fade',nums({'shadows first':0,'highlights first':1}),'vec3 x=a(u);float l=lum(x);if(k.x>.5)l=1.-l;return mix(x,b(u),sweep(l,.35));');
add('cloud','Cloud dissolve','Fade',mix(nums({fine:22,medium:9,large:4,huge:2}),nums({soft:.35,crisp:.04})),'return mix(a(u),b(u),sweep(fbm(u*vec2(r,1)*k.x),k.y));');
add('blurfade','Blur dissolve','Fade',nums({light:.03,medium:.08,heavy:.18}),'float s=bump(p)*k.x;vec3 x=(blurA(u,vec2(s,0))+blurA(u,vec2(0,s*r)))*.5,y=(blurB(u,vec2(s,0))+blurB(u,vec2(0,s*r)))*.5;return mix(x,y,io(p));');
add('dotfade','Dot dissolve','Fade',nums({fine:90,medium:45,bold:22}),'return mix(a(u),b(u),sweep(length(fract(u*vec2(r,1)*k.x)-.5)/.7072,.08));');

// ---------------------------------------------------------------- wipes
add('wipe','Wipe','Wipe',mix(dirs(ALL8),nums({'':.004,soft:.35})),'return mix(a(u),b(u),sweep(along(u),k.x));');
add('band','Colour band wipe','Wipe',mix(dirs(D4),cols(['orange','white','black','blue','pink'])),'float t=along(u),e=p*1.251;return t<e-.25?b(u):t<e?col:a(u);');
add('bands','Triple band wipe','Wipe',mix(dirs(D4),cols(['orange','blue','green'])),'float t=along(u),e=p*1.451;if(t>=e)return a(u);if(t<e-.45)return b(u);float q=floor((e-t)/.15);return q<1.?col:q<2.?mix(col,vec3(1),.45):mix(col,vec3(0),.45);');
add('clock','Clock wipe','Wipe',mix(turns,nums({'from top':0,'from right':.25,'from bottom':.5,'from left':.75})),'vec2 q=(u-.5)*vec2(r,1);float t=fract(atan(q.x,-q.y)/(2.*PI)-k.y+1.);if(k.x<0.)t=1.-t;return mix(a(u),b(u),sweep(t,.01));');
add('blades','Fan wipe','Wipe',nums({'3 blades':3,'5 blades':5,'8 blades':8,'12 blades':12}),'vec2 q=(u-.5)*vec2(r,1);return mix(a(u),b(u),sweep(fract((atan(q.x,-q.y)/(2.*PI)+.5)*k.x),.02));');
add('barn','Barn doors','Wipe',nums({'open sideways':[0,0],'close sideways':[0,1],'open up and down':[1,0],'close up and down':[1,1],'open diagonally':[2,0],'close diagonally':[2,1]}),'float t=k.x<.5?abs(u.x-.5)*2.:k.x<1.5?abs(u.y-.5)*2.:abs(u.x+u.y-1.);if(k.y>.5)t=1.-t;return mix(a(u),b(u),sweep(t,.01));');
add('blinds','Blinds','Wipe',mix(dirs(['right','down','down right','down left']),nums({'5 slats':5,'9 slats':9,'16 slats':16})),'return mix(a(u),b(u),sweep(fract(along(u)*k.x),.03));');
add('cascade','Cascading blinds','Wipe',mix(dirs(D4),nums({'6 slats':6,'12 slats':12})),'float t=min(along(u),.99999)*k.x;return fract(t)<clamp(p*2.-floor(t)/k.x,0.,1.)?b(u):a(u);');
add('zigzag','Zigzag wipe','Wipe',mix(dirs(D4),nums({wide:[4,.14],sharp:[10,.07]})),'float z=abs(fract(across(u)*k.x)-.5)*2.*k.y;return mix(a(u),b(u),sweep((along(u)+z)/(1.+k.y),.005));');
add('wave','Wave wipe','Wipe',mix(dirs(D4),nums({calm:[1.5,.16],choppy:[5,.07]})),'float z=(sin(across(u)*k.x*2.*PI+p*6.)*.5+.5)*k.y;return mix(a(u),b(u),sweep((along(u)+z)/(1.+k.y),.005));');
add('ink','Ink wipe','Wipe',dirs(ALL8),'return mix(a(u),b(u),sweep((along(u)+fbm(u*vec2(r,1)*5.)*.45)/1.45,.02));');
add('brush','Brush wipe','Wipe',mix(dirs(D4),nums({fine:60,broad:22})),'float z=noise(vec2(across(u)*k.x,along(u)*2.))*.4;return mix(a(u),b(u),sweep((along(u)+z)/1.4,.03));');
add('tear','Paper tear','Wipe',dirs(D4),'float t=(along(u)+fbm(u*vec2(r,1)*7.)*.12)/1.12,e=p*1.051;if(p<=0.||t>=e)return a(u);if(t<e-.05)return b(u);return mix(vec3(.96,.94,.9),vec3(.82,.79,.74),fbm(u*70.)*(e-t)/.05);');
add('spiral','Spiral wipe','Wipe',mix(turns,nums({'2 turns':2,'4 turns':4})),'vec2 q=(u-.5)*vec2(r,1);float t=(length(q)/(length(vec2(r,1))*.5)*k.y+fract(k.x*atan(q.x,-q.y)/(2.*PI)+1.))/(k.y+1.);return mix(a(u),b(u),sweep(t,.02));');

// ---------------------------------------------------------------- shapes
const SHAPE_IDS={circle:0,diamond:1,square:2,hexagon:3,star:4,heart:5,triangle:6,plus:7,octagon:8,scallop:9,flower:10};
add('iris','Iris','Shape',mix(nums(SHAPE_IDS),nums({opening:0,closing:1})),SHAPES,'float m=0.;for(int i=0;i<4;i++)m=max(m,shape(vec2(i%2==0?-.5:.5,i<2?-.5:.5)*vec2(r,1),k.x));float t=clamp(shape((u-.5)*vec2(r,1),k.x)/m/1.12,0.,1.);if(k.y>.5)t=1.-t;return mix(a(u),b(u),sweep(t,.008));');
add('spot','Spotlight iris','Shape',mix(nums({'top left':[.22,.2],'top right':[.78,.2],'bottom left':[.22,.8],'bottom right':[.78,.8],'upper middle':[.5,.3],'lower middle':[.5,.75]}),nums({'':.01,soft:.3})),'return mix(a(u),b(u),sweep(length((u-k.xy)*vec2(r,1))/length(vec2(r,1)),k.z));');
add('shutter','Camera shutter','Shape',nums({'5 blades':5,'7 blades':7,'9 blades':9}),'vec2 q=(u-.5)*vec2(r,1);float e=1.-bump(p),t=atan(q.y,q.x)+(1.-e)*1.4+10.*PI,w=2.*PI/k.x,s=cos(mod(t,w)-w*.5)*length(q)/length(vec2(r,1))*2.,m=e>.998?1.:1.-smoothstep(e-.004,e+.004,s);return mix(vec3(.05)+.05*mod(floor(t/w),2.),p<.5?a(u):b(u),m);');
add('rings','Ring wipe','Shape',nums({'3 rings':3,'6 rings':6,'10 rings':10}),'return mix(a(u),b(u),sweep(fract(length((u-.5)*vec2(r,1))/length(vec2(r,1))*2.*k.x*.999),.04));');
add('bubbles','Bubbles','Shape',nums({large:3,medium:6,small:11}),'if(p<=0.)return a(u);vec2 g=u*vec2(r,1)*k.x,i=floor(g);float m=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);float t=clamp(p*1.35-.35*hash(c),0.,1.);if(t>0.){float q=t*t*1.6;m=max(m,1.-smoothstep(q-.03,q,length(g-c-.2-.6*hash2(c))));}}return p>=1.?b(u):mix(a(u),b(u),m);');
add('letterbox','Letterbox','Shape',nums({'up and down':0,sideways:1}),'float t=k.x<.5?abs(u.y-.5)*2.:abs(u.x-.5)*2.;return t<=1.-bump(p)?(p<.5?a(u):b(u)):vec3(0);');

// ---------------------------------------------------------------- slides. stay(s): A where the moved picture still covers, B right behind it
const STAY='vec3 stay(vec2 s){return in1(s)>0.?a(s):b(mirror(s+d));}float gap(vec2 s){return max(max(-s.x,s.x-1.)*r,max(-s.y,s.y-1.));}\n';
add('push','Push','Slide',[...mix(dirs(ALL8),nums({smooth:0,snap:3})),...mix(dirs(D4),nums({bounce:1,elastic:2}))],EASE,STAY,'return stay(u-d*ez(p,k.x));');
add('cover','Slide over','Slide',[...mix(dirs(ALL8),nums({smooth:0,snap:3})),...mix(dirs(D4),nums({bounce:1}))],EASE,STAY,'vec2 s=u+d*(1.-ez(p,k.x));return in1(s)>0.?b(s):a(u)*mix(1.,.45+.55*smoothstep(0.,.12,gap(s)),bump(p));');
add('reveal','Slide away','Slide',dirs(ALL8),STAY,'vec2 s=u-d*io(p);return in1(s)>0.?a(s):b(u)*mix(1.,.45+.55*smoothstep(0.,.12,gap(s)),bump(p));');
add('parallax','Parallax slide','Slide',dirs(D4),'float e=io(p);vec2 s=u-d*e;return in1(s)>0.?a(s):b(mirror(u+d*(1.-e)*.4))*(.6+.4*e);');
add('whip','Whip pan','Slide',mix(dirs(ALL8),nums({fast:.5,extreme:1.2})),STAY,'float e=io(io(p));vec2 w=d*bump(e)*k.x;vec3 x=vec3(0);for(int i=0;i<28;i++)x+=stay(u-d*e+w*((float(i)+.5)/28.-.5));return x/28.;');
add('strips','Strip slide','Slide',mix(dirs(D4),nums({'4 strips':4,'8 strips':8,'14 strips':14})),STAY,'float i=floor(dot(u,abs(d).yx)*k.x)/k.x;return stay(u-d*io(p*1.6-i*.6));');
add('weave','Alternating strips','Slide',mix([['sideways',{d:[1,0]}],['up and down',{d:[0,1]}]],nums({'4 strips':4,'8 strips':8,'16 strips':16})),'float i=mod(floor(dot(u,abs(d).yx)*k.x),2.)*2.-1.;vec2 s=u-d*i*io(p);return in1(s)>0.?a(s):b(s+d*i);');
add('split','Split apart','Slide',[['sideways',{d:[1,0]}],['up and down',{d:[0,1]}]],'float s=dot(u,d)<.5?-1.:1.;vec2 q=u-d*s*io(p)*.5;return dot(q,d)*s>=.5*s&&in1(q)>0.&&p<1.?a(q):b(u)*(.6+.4*p);');
add('squeeze','Squeeze','Slide',dirs(D4),'if(p<=0.)return a(u);if(p>=1.)return b(u);float e=io(p),g=d.x+d.y,s=dot(u,abs(d));if(g<0.)s=1.-s;float f=s<e?s/e:(s-e)/(1.-e);if(g<0.)f=1.-f;vec2 q=mix(u,vec2(f),abs(d));return s<e?b(q):a(q);');
add('filmroll','Film roll','Slide',mix(dirs(['up','down']),nums({'2 frames':2,'4 frames':4})),'float e=io(p)*k.x*1.06,s=d.y<0.?u.y+e:1.-u.y+e,i=floor(s/1.06+1e-5),f=s-i*1.06;if(f>1.)return vec3(.02);vec2 g=vec2(u.x,d.y<0.?f:1.-f);return i<k.x*.5?a(g):b(g);');

// ---------------------------------------------------------------- zoom and spin
add('zoom','Zoom through','Zoom and spin',mix(nums({in:1,out:-1}),nums({clean:0,blurred:1})),'float e=io(p),s=bump(p)*k.y*.5;vec2 q=u-.5,z=k.x>0.?vec2(mix(1.,.25,e),mix(2.2,1.,e)):vec2(mix(1.,2.2,e),mix(.25,1.,e));vec3 x=vec3(0),y=vec3(0);for(int i=0;i<20;i++){float j=1.+s*(float(i)/20.-.5);x+=a(mirror(q*j*z.x+.5));y+=b(mirror(q*j*z.y+.5));}return mix(x,y,smoothstep(.35,.65,p))/20.;');
add('punch','Punch zoom','Zoom and spin',nums({gentle:1.5,medium:3,hard:7}),'float e=p<.5?pow(p*2.,3.):pow(2.-p*2.,3.);vec2 q=(u-.5)*mix(1.,1./k.x,e);vec3 x=vec3(0);for(int i=0;i<16;i++){vec2 c=q*(1.-e*.3*float(i)/16.)+.5;x+=p<.5?a(c):b(c);}return x/16.;');
add('spin','Spin','Zoom and spin',mix(turns,nums({'quarter turn':.5,'half turn':1,'full turn':2})),'float e=io(io(p)),w=bump(e)*.5*k.y;vec3 x=vec3(0);vec2 q=(u-.5)*vec2(r,1);for(int i=0;i<24;i++){float t=-k.x*PI*k.y*(e<.5?e:e-1.)+w*((float(i)+.5)/24.-.5);vec2 c=mirror(rot(t)*q/vec2(r,1)+.5);x+=e<.5?a(c):b(c);}return x/24.;');
add('spinzoom','Spin and zoom','Zoom and spin',mix(turns,nums({in:1,out:0})),'float e=io(p),t=-k.x*PI*(p<.5?e:e-1.),z=k.y>.5?(p<.5?mix(1.,.2,e*2.):mix(3.,1.,e*2.-1.)):(p<.5?mix(1.,3.,e*2.):mix(.2,1.,e*2.-1.));vec2 q=mirror(rot(t)*((u-.5)*vec2(r,1))*z/vec2(r,1)+.5);return p<.5?a(q):b(q);');
add('scalein','Scale in','Zoom and spin',nums({smooth:0,bounce:1,elastic:2,snap:3}),EASE,'if(p<=0.)return a(u);vec2 q=(u-.5)/max(ez(p,k.x),1e-3)+.5;return in1(q)>0.?b(q):p>=1.?b(u):a(u)*(1.-.45*p);');
add('shrink','Shrink away','Zoom and spin',nums({'to middle':[.5,.5],'to top left':[0,0],'to top right':[1,0],'to bottom left':[0,1],'to bottom right':[1,1]}),'float e=1.-io(p);vec2 q=(u-k.xy)/max(e,1e-3)+k.xy;return e>.001&&in1(q)>0.?a(q):b(u);');
add('tunnel','Tunnel','Zoom and spin',nums({forward:1,backward:-1}),'float e=io(p),s=pow(8.,k.x*(p<.5?-e:1.-e)*1.2);vec2 q=u-.5,c=mirror(q*s+.5);return (p<.5?a(c):b(c))*(1.-.35*bump(p)*length(q));');
add('radial','Radial blur','Zoom and spin',nums({light:.35,heavy:.9}),'float s=bump(p)*k.x;vec3 x=vec3(0);for(int i=0;i<32;i++){vec2 c=(u-.5)*(1.-s*float(i)/32.)+.5;x+=mix(a(c),b(c),io(p));}return x/32.;');

// ---------------------------------------------------------------- 3D
const AX='vec3 hx=vec3(r*.5,0,0),hy=vec3(0,.5,0);';
const ENDS='if(p<=0.)return a(u);if(p>=1.)return b(u);';
add('cube','Cube turn','3D',mix(dirs(D4),nums({close:.12,far:.7})),SHEET,ENDS+AX+'float e=io(p),h=abs(d.x)>.5?r*.5:.5,n=1e9;vec3 x=BG;for(int i=0;i<2;i++){float t=(e-float(i))*PI*.5;vec3 s=sheet(u,tn(vec3(0,0,-h),-t)+vec3(0,0,h+bump(p)*k.x),tn(hx,-t),tn(hy,-t));if(s.z>0.&&s.z<n){n=s.z;x=(i==0?a(s.xy):b(s.xy))*(.35+.65*cos(t));}}return x;');
add('room','Inside turn','3D',dirs(D4),SHEET,ENDS+AX+'float e=io(p),h=abs(d.x)>.5?r*.5:.5,n=1e9;vec3 x=BG;for(int i=0;i<2;i++){float t=(e-float(i))*PI*.5;vec3 s=sheet(u,tn(vec3(0,0,h),t)-vec3(0,0,h),tn(hx,t),tn(hy,t));if(s.z>0.&&s.z<n){n=s.z;x=(i==0?a(s.xy):b(s.xy))*(.45+.55*cos(t));}}return x;');
add('flip','Card flip','3D',mix(dirs(D4),nums({'':1,'three times':3})),SHEET,ENDS+AX+'float t=io(p)*PI*k.x,f=cos(t);vec3 s=sheet(u,vec3(0,0,bump(p)*.55),tn(hx,-t),tn(hy,-t));if(s.z<0.)return BG;vec2 q=s.xy;if(f<0.){if(abs(d.x)>.5)q.x=1.-q.x;else q.y=1.-q.y;}return (f<0.?b(q):a(q))*(.4+.6*abs(f));');
add('doors','Doorway','3D',nums({sideways:0,'up and down':1}),SHEET,ENDS+AX+'float e=io(p),t=e*PI*.55;vec2 z=(u-.5)*mix(1.5,1.,e)+.5;vec3 x=b(z)*in1(z)*(.4+.6*e);for(int i=0;i<2;i++){float g=i==0?-1.:1.;vec3 c,X=hx,Y=hy;if(k.x<.5){c=vec3(g*r*.5,0,0)+ry(vec3(-g*r*.25,0,0),-g*t);X=ry(X*.5,-g*t);}else{c=vec3(0,g*.5,0)+rx(vec3(0,-g*.25,0),g*t);Y=rx(Y*.5,g*t);}vec3 s=sheet(u,c,X,Y);if(s.z>0.){vec2 q=k.x<.5?vec2((s.x+float(i))*.5,s.y):vec2(s.x,(s.y+float(i))*.5);x=a(q)*(.4+.6*max(0.,cos(t)));}}return x;');
add('hinge','Hinge open','3D',dirs(D4),SHEET,ENDS+AX+'float t=-io(p)*PI*.5;vec3 e=vec3(d.x*r*.5,d.y*.5,0),s=sheet(u,e-tn(e,t),tn(hx,t),tn(hy,t));return s.z>0.?a(s.xy)*(.35+.65*cos(t)):b(u)*(.5+.5*p);');
add('shut','Hinge close','3D',dirs(D4),SHEET,ENDS+AX+'float t=-(1.-io(p))*PI*.5;vec3 e=vec3(d.x*r*.5,d.y*.5,0),s=sheet(u,e-tn(e,t),tn(hx,t),tn(hy,t));return s.z>0.?b(s.xy)*(.35+.65*cos(t)):a(u)*(1.-.5*p);');
add('swap','Swap places','3D',mix(dirs(['left','right']),nums({flat:0,turned:.7})),SHEET,ENDS+AX+'float e=io(p),w=bump(p),n=1e9;vec3 x=BG;for(int i=0;i<2;i++){float g=i==0?1.:-1.,q=i==0?e:1.-e,t=g*d.x*w*k.x;vec3 s=sheet(u,vec3(d.x*g*w*r*.62,0,q*1.3),ry(hx,t),hy);if(s.z>0.&&s.z<n){n=s.z;x=(i==0?a(s.xy):b(s.xy))*(1.-q*.45*w);}}return x;');
add('flypast','Fly past','3D',dirs(D4),SHEET,ENDS+AX+'float e=io(p);vec3 s=sheet(u,vec3(d*vec2(r,1)*e*1.7,-e*.9),tn(hx,e*1.1),tn(hy,e*1.1));vec2 z=(u-.5)*mix(1.25,1.,e)+.5;return s.z>0.?a(s.xy):mix(BG,b(z),in1(z)*(.35+.65*e));');
add('flyin','Fly in','3D',dirs(D4),SHEET,ENDS+AX+'float e=1.-io(p);vec3 s=sheet(u,vec3(-d*vec2(r,1)*e*1.7,-e*.9),tn(hx,-e*1.1),tn(hy,-e*1.1));return s.z>0.?b(s.xy):a(u)*(.35+.65*e);');
add('stack','Card stack','3D',nums({forward:1,backward:-1}),SHEET,ENDS+AX+'float e=io(p),q=k.x>0.?e:1.-e;vec3 x=BG,f=sheet(u,vec3(0,-.1*bump(p),(1.-q)*.9),hx,hy),n=sheet(u,vec3(0,q*1.3,-q*.25),hx,hy);if(f.z>0.)x=(k.x>0.?b(f.xy):a(f.xy))*(.5+.5*q);if(n.z>0.)x=k.x>0.?a(n.xy):b(n.xy);return x;');
// The page lies flat up to the line c, goes round a cylinder of radius R there and comes back over itself.
add('curl','Page curl','3D',mix(dirs(['left','right','up left','up right','down left','down right']),nums({tight:.07,loose:.16})),ENDS+'vec2 m=-normalize(d),q=(u-.5)*vec2(r,1);float R=k.x,M=(abs(m.x)*r+abs(m.y))*.5,c=mix(M+R,-M-R,io(p)),s=dot(q,m),x=s-c;if(x>R)return b(u)*(1.-.5*exp(-(x-R)*12.)*bump(p));float t=asin(clamp(x/R,0.,1.));vec2 back=(q+m*(c+(x>0.?R*(PI-t):R*PI-x)-s))/vec2(r,1)+.5,front=(q+m*(c+(x>0.?R*t:x)-s))/vec2(r,1)+.5;if(in1(back)>0.)return mix(a(back),vec3(.94,.93,.91),.78)*(x>0.?.6+.4*cos(t):1.-.12*smoothstep(0.,-.2,x));if(in1(front)>0.)return a(front)*(x>0.?.45+.55*cos(t):1.);return b(u)*(1.-.5*bump(p));');

// ---------------------------------------------------------------- tiles
const GRID='vec2 n=vec2(k.x,ceil(k.x/r)),g=floor(u*n),m=(g+.5)/n;';
add('blocks','Random blocks','Tiles',nums({'6 wide':6,'12 wide':12,'24 wide':24,'48 wide':48}),GRID+'return p>=1.||hash(g+3.1)<p?b(u):a(u);');
add('checker','Checkerboard','Tiles',nums({large:4,medium:8,small:14}),GRID+'return fract(u.x*n.x)<clamp(p*2.-mod(g.x+g.y,2.),0.,1.)?b(u):a(u);');
add('tileflip','Tile flip','Tiles',mix(dirs(D4),nums({large:4,small:9})),GRID+'if(p>=1.)return b(u);vec2 f=fract(u*n)-.5;float c=cos(io(p*2.2-along(m)*1.2)*PI),w=max(abs(c),1e-3);if(abs(d.x)>.5)f.x/=w;else f.y/=w;if(max(abs(f.x),abs(f.y))>.5)return vec3(.03);vec2 s=(g+f+.5)/n;return (c>0.?a(s):b(s))*(.5+.5*w);');
add('tilegrow','Tile grow','Tiles',mix(nums({large:4,medium:8,small:14}),nums({'from middle':0,random:1,diagonal:2})),GRID+'if(p>=1.)return b(u);vec2 f=abs(fract(u*n)-.5)*2.;float w=k.y<.5?length((m-.5)*vec2(r,1))/length(vec2(r,1)*.5):k.y<1.5?hash(g):(m.x+m.y)*.5;return max(f.x,f.y)<io(p*2.-w)?b(u):a(u);');
add('tilefall','Falling tiles','Tiles',nums({large:4,medium:7,small:12}),GRID+'if(p>=1.)return b(u);vec3 x=b(u);for(int j=0;j<24;j++){float y=g.y-float(j);if(y<0.)break;float t=clamp(p*1.7-hash(vec2(g.x,y))*.7,0.,1.);vec2 s=u-vec2(0,t*t*1.3);if(floor(s.y*n.y)==y)x=a(s);}return x;');
add('hexes','Hexagon reveal','Tiles',nums({large:5,medium:10,small:20}),'if(p>=1.)return b(u);vec2 q=u*vec2(r,1)*k.x,s=vec2(1,1.7320508),h=s*.5,m=mod(q,s)-h,n=mod(q-h,s)-h,g=dot(m,m)<dot(n,n)?m:n,c=(q-g)/k.x/vec2(r,1),z=abs(g);float e=max(dot(z,normalize(s)),z.x)*2.;return e<clamp(p*2.-clamp((c.x+c.y)*.5,0.,1.),0.,1.)*1.02?b(u):a(u);');
add('mosaic','Mosaic','Tiles',nums({fine:.035,medium:.08,coarse:.18}),'float s=bump(p)*k.x;vec2 g=vec2(s,s*r),q=s<.002?u:(floor(u/g)+.5)*g;return mix(a(q),b(q),smoothstep(.35,.65,p));');
add('columns','Pixel columns','Tiles',mix(nums({falling:1,rising:-1}),nums({wide:24,fine:90})),'float c=floor(u.x*k.y),h=noise(vec2(c*.35,1.))*.6+hash(vec2(c,4.))*.4,t=clamp(p*2.-h,0.,1.);vec2 s=u-vec2(0,k.x*t*t);return in1(s)>0.&&t<1.?a(s):b(u);');

// ---------------------------------------------------------------- distortion
add('ripple','Ripple','Distort',nums({gentle:[18,.02],medium:[30,.045],strong:[48,.08]}),'vec2 q=(u-.5)*vec2(r,1);float l=length(q);vec2 s=u+q/max(l,1e-3)*sin(l*k.x-p*18.)*k.y*bump(p)/vec2(r,1);return mix(a(s),b(s),io(p));');
add('swirl','Swirl','Distort',mix(turns,nums({gentle:3,medium:7,strong:14})),'vec2 q=(u-.5)*vec2(r,1);float t=-k.x*k.y*bump(p)*pow(max(0.,1.-length(q)/length(vec2(r,1)*.5)),2.);vec2 s=rot(t)*q/vec2(r,1)+.5;return mix(a(s),b(s),smoothstep(.35,.65,p));');
add('lens','Lens','Distort',nums({bulge:-.75,pinch:1.6}),'vec2 q=u-.5,s=mirror(q*(1.+k.x*bump(p)*(1.-smoothstep(0.,.8,length(q*vec2(r,1)))))+.5);return mix(a(s),b(s),smoothstep(.35,.65,p));');
const CELL='vec4 cell(vec2 q){vec2 i=floor(q),c=i;float m=9.,m2=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=i+vec2(x,y);float l=distance(q,g+hash2(g));if(l<m){m2=m;m=l;c=g;}else if(l<m2)m2=l;}return vec4(c,m,m2);}\n';
add('glass','Broken glass','Distort',nums({large:4,medium:9,small:18}),CELL,'vec2 c=cell(u*vec2(r,1)*k.x).xy,s=mirror(u+(hash2(c)-.5)*.35*bump(p));return p>=1.||hash(c+9.)<p?b(s):a(s);');
add('shatter','Shatter','Distort',nums({'big pieces':4,'small pieces':8}),CELL,ENDS+'vec2 f=vec2(r,1);float e=p*p;vec2 w=(u-.5)*f/(1.+e*1.5)+f*.5-vec2(0,e*1.6);vec4 c=cell(w*k.x);vec2 m=(c.xy+hash2(c.xy))/k.x,s=rot((hash(c.xy)-.5)*5.*e)*(w-m)/max(1.-e*.9*(.4+hash(c.xy+2.)),.05)+m;s/=f;float g=(c.w-c.z)/k.x;return in1(s)>0.&&g>=e*.12?a(s)+.25*bump(p)*(1.-smoothstep(0.,.012,g)):b(u);');
add('liquid','Liquid','Distort',dirs(D4),'float n=fbm(u*vec2(r,1)*3.+p*2.);vec2 w=d*bump(p)*(n-.35)*.6;return mix(a(mirror(u-w)),b(mirror(u+w*.6)),sweep((along(u)+n*.5)/1.5,.12));');
add('morph','Picture morph','Distort',nums({light:.25,strong:.7}),'vec2 w=(vec2(lum(a(u)),lum(b(u)))-.5)*k.x*p*(1.-p)*2.;return mix(a(mirror(u+w.yx)),b(mirror(u-w)),io(p));');
add('heat','Heat haze','Distort',nums({light:.02,strong:.06}),'vec2 q=mirror(u+vec2(sin(u.y*42.+p*20.)+sin(u.y*97.-p*31.)*.5,cos(u.x*30.+p*14.)*.6)*k.x*bump(p));return mix(a(q),b(q),io(p))+vec3(.18,.07,0)*bump(p);');
add('kaleido','Kaleidoscope','Distort',nums({'4 sides':4,'6 sides':6,'10 sides':10}),'vec2 q=(u-.5)*vec2(r,1);float w=2.*PI/k.x,t=abs(mod(atan(q.y,q.x)+p*2.+10.*PI,w)-w*.5),e=smoothstep(0.,.25,p)*(1.-smoothstep(.75,1.,p));vec2 s=mirror(vec2(cos(t),sin(t))*length(q)/vec2(r,1)+.5);return mix(mix(a(u),b(u),smoothstep(.4,.6,p)),mix(a(s),b(s),smoothstep(.35,.65,p)),e);');
add('melt','Melt','Distort',mix(nums({down:1,up:-1}),nums({fine:26,thick:9})),'float c=u.x*k.y,h=noise(vec2(c,2.))*.7+noise(vec2(c*2.7,5.))*.3,e=max(0.,p*1.75-h*.7),y=k.x>0.?u.y:1.-u.y;e*=e;float f=y-e;if(f<0.||p>=1.)return b(u);f=y-e*(.55+.45*f);return a(vec2(u.x,k.x>0.?f:1.-f));');
add('smear','Smear','Distort',dirs(ALL8),'vec2 w=d*bump(p)*.35*(.5+.5*noise(vec2(across(u)*60.,1.)));return mix(blurA(u-w*.5,w),blurB(u+w*.5,w),smoothstep(.3,.7,p));');

// ---------------------------------------------------------------- light
add('burn','Burn','Light',mix(cols(['orange','blue','green','white','violet']),nums({large:3,small:8})),'if(p<=0.)return a(u);float m=fbm(u*vec2(r,1)*k.x)-(p<.85?.18+p*.62:mix(.707,1.08,(p-.85)/.15));if(m<0.)return b(u)+col*smoothstep(-.03,0.,m)*1.2*bump(p);float g=1.-smoothstep(0.,max(.08*min(1.,p*12.),1e-4),m);return mix(a(u),col*1.6*g,g);');
add('leak','Light leak','Light',cols(['orange','gold','pink','blue','violet','red']),'float x=p*2.4-.7,g=exp(-pow((u.x+.25*sin(u.y*3.+p*4.)-x)*2.6,2.))+.6*exp(-pow((u.y*.8+u.x*.4-1.5+x)*2.8,2.));g*=bump(p)*1.5*(.7+.5*fbm(u*vec2(r,1)*2.+p*3.));return 1.-(1.-mix(a(u),b(u),smoothstep(.35,.65,p)))*(1.-clamp(col*g+g*g*.25,0.,1.));');
add('flare','Lens flare','Light',mix(dirs(['left','right']),cols(['white','orange','blue'])),'vec2 c=vec2(d.x>0.?p*1.6-.3:1.3-p*1.6,.42),q=(u-c)*vec2(r,1);float l=length(q),g=bump(p)*(.1/(l*l*6.+.06)+exp(-abs(q.y)*55.)*exp(-abs(q.x)*1.6)*1.3+.22*(1.-smoothstep(.12,.16,length((u-1.+c)*vec2(r,1)))));return mix(a(u),b(u),smoothstep(.38,.62,p))+mix(col,vec3(1),.35)*g;');
add('shine','Light sweep','Light',mix(dirs(ALL8),cols(['white','gold'])),'float t=along(u),e=p*1.3-.15;return mix(a(u),b(u),1.-smoothstep(e-.02,e+.02,t))+col*exp(-pow((t-e)*11.,2.))*bump(p)*1.5;');
add('bloom','Bloom','Light',nums({soft:1,bright:2.4}),'float s=bump(p)*.14;vec3 c=mix(blurA(u,vec2(s))+blurA(u,vec2(s,-s)),blurB(u,vec2(s))+blurB(u,vec2(s,-s)),io(p))*.5;return c+pow(c,vec3(2.2))*bump(p)*k.x;');
add('rays','Light rays','Light',cols(['gold','white','blue','pink']),'vec2 o2=vec2(.5,.35),q=u-o2;float e=smoothstep(.3,.7,p);vec3 x=vec3(0);for(int i=0;i<28;i++){vec2 c=q*(1.-float(i)/28.*.75*bump(p))+o2;x+=pow(mix(a(c),b(c),e),vec3(2));}return mix(a(u),b(u),e)+x/28.*col*bump(p)*2.2;');

// ---------------------------------------------------------------- glitch and film
add('glitch','Glitch','Glitch and film',nums({light:[12,.05],medium:[22,.12],heavy:[40,.28]}),ENDS+'float t=floor(p*14.),w=bump(p),y=floor(u.y*k.x),s=(hash(vec2(y,t))-.5)*k.y*step(.55,hash(vec2(y+3.,t)))*2.*w;vec2 q=u+vec2(s,0),c=vec2(.012*w,0);return hash(vec2(floor(u.x*6.),y+t))<smoothstep(.2,.8,p)?vec3(b(mirror(q+c)).r,b(mirror(q)).g,b(mirror(q-c)).b):vec3(a(mirror(q+c)).r,a(mirror(q)).g,a(mirror(q-c)).b);');
add('rgb','Colour split','Glitch and film',mix(dirs(['right','down','down right','up right']),nums({small:.06,large:.2})),'vec2 w=d*bump(p)*k.x,x=mirror(u+w),y=mirror(u-w);float e=smoothstep(.3,.7,p);return vec3(mix(a(x).r,b(x).r,e),mix(a(u).g,b(u).g,e),mix(a(y).b,b(y).b,e));');
add('tv','TV switch','Glitch and film',nums({line:0,dot:1}),ENDS+'float e=p<.5?p*2.:2.-p*2.,h=max(.004,1.-smoothstep(0.,.65,e)),w=k.x>.5?max(.004,1.-smoothstep(.6,1.,e)):1.;vec2 q=(u-.5)/vec2(w,h)+.5;return in1(q)*((p<.5?a(q):b(q))+.9*smoothstep(.35,.85,e))*(1.-smoothstep(.94,1.,e));');
add('vhs','Tape roll','Glitch and film',nums({tracking:1,rewind:3}),'if(p<=0.)return a(u);if(p>=1.)return b(u);float w=bump(p),s=(noise(vec2(u.y*70.,p*60.))-.5)*.09*w+.03*w*sin(u.y*9.+p*40.),e=smoothstep(.4,.6,p);vec2 q=mirror(vec2(u.x+s,fract(u.y+k.x*io(p)))),c=vec2(.009*w,0);vec3 x=vec3(mix(a(q+c),b(q+c),e).r,mix(a(q),b(q),e).g,mix(a(q-c),b(q-c),e).b);return x+(hash(vec2(floor(u.x*260.),floor(u.y*380.)+floor(p*50.)*7.))-.5)*.35*w+.5*w*step(.985,noise(vec2(u.y*28.,p*35.)));');
add('static','Static','Glitch and film',nums({fine:420,chunky:110}),'float n=hash(floor(u*vec2(k.x,k.x/r))+floor(p*40.)*3.7),w=smoothstep(0.,.35,p)*(1.-smoothstep(.65,1.,p));return mix(p<.5?a(u):b(u),vec3(n),w);');
add('halftone','Halftone','Glitch and film',mix(nums({fine:70,bold:34}),nums({black:0,white:1})),'vec2 f=fract(rot(.6)*((u-.5)*vec2(r,1))*k.x)-.5;vec3 x=p<.5?a(u):b(u);float w=smoothstep(0.,.3,p)*(1.-smoothstep(.7,1.,p)),s=lum(x);if(k.y<.5)s=1.-s;float R=sqrt(s)*.72,m=1.-smoothstep(R-.06,R+.06,length(f));return mix(x,mix(vec3(1.-k.y),vec3(k.y),m),w);');
add('hatch','Crosshatch','Glitch and film',nums({fine:150,bold:70}),'float w=smoothstep(0.,.3,p)*(1.-smoothstep(.7,1.,p)),h=1.;vec3 x=p<.5?a(u):b(u);vec2 q=u*vec2(r,1)*k.x;float s=lum(x);if(s<.85)h=min(h,smoothstep(.1,.3,abs(fract(q.x+q.y)-.5)));if(s<.6)h=min(h,smoothstep(.1,.3,abs(fract(q.x-q.y)-.5)));if(s<.35)h=min(h,smoothstep(.1,.3,abs(fract(q.x*1.4)-.5)));return mix(x,mix(vec3(.12),vec3(.97,.95,.91),h),w);');
add('filmburn','Film burn','Glitch and film',cols(['orange','red','gold']),'float w=bump(p),n=fbm(u*vec2(r,1)*2.2+vec2(p*5.,-p*3.))+.5*abs(u.x-.5),g=smoothstep(1.-w*1.05,1.25-w*.9,n)*w;return mix(mix(a(u),b(u),smoothstep(.42,.58,p)),mix(col,vec3(1,.96,.8),smoothstep(.5,1.,g)),clamp(g*1.5,0.,1.));');
add('stutter','Stutter cut','Glitch and film',nums({'3 hits':3,'6 hits':6}),ENDS+'float i=floor(p*k.x*2.);vec2 q=(u-.5)/(1.+.08*hash(vec2(i,1.))*bump(p))+.5;return mod(i,2.)>.5?b(q):a(q);');

// ---------------------------------------------------------------- catalogue
const FAMILIES=F,FAM=new Map(F.map(f=>[f.id,f]));
const LIST=F.flatMap(f=>f.variants.map(([s,v])=>({id:f.id+(s?'/'+s.replace(/[ ,]+/g,'-'):''),family:f.id,group:f.group,name:!s?f.name:f.id==='dip'?`${f.name} ${s}`:`${f.name}, ${s}`,v})));
const BY=new Map(LIST.map(t=>[t.id,t]));

// ---------------------------------------------------------------- drawing
const VERT='#version 300 es\nin vec2 q;out vec2 v;void main(){v=vec2(q.x,1.-q.y);gl_Position=vec4(q*2.-1.,0,1);}';
function engine(){const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:false,preserveDrawingBuffer:true,antialias:false});if(!gl)throw Error('This browser cannot draw transitions (WebGL 2 is off).');
 const programs=new Map();gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 const tex=[0,1].map(i=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);for(const [k,v] of [[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t;});
 const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(s));return s;};
 function program(fam){let P=programs.get(fam);if(P)return P;P=gl.createProgram();gl.attachShader(P,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(P,shader(gl.FRAGMENT_SHADER,HEAD+FAM.get(fam).body+'\nvoid main(){o=vec4(clamp(T(v),0.,1.),1);}'));gl.bindAttribLocation(P,0,'q');gl.linkProgram(P);if(!gl.getProgramParameter(P,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(P));
  P.at=Object.fromEntries(['A','B','p','r','k','d','col'].map(n=>[n,gl.getUniformLocation(P,n)]));programs.set(fam,P);return P;}
 return {canvas,gl,draw(a,b,t,progress){const w=a.width,h=a.height;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}const P=program(t.family),v=t.v,k=v.k||[],d=v.d||[0,0],c=v.col||[1,1,1];gl.viewport(0,0,w,h);gl.useProgram(P);
  [a,b].forEach((src,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex[i]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);});
  gl.uniform1i(P.at.A,0);gl.uniform1i(P.at.B,1);gl.uniform1f(P.at.p,progress);gl.uniform1f(P.at.r,w/h);gl.uniform4f(P.at.k,k[0]||0,k[1]||0,k[2]||0,k[3]||0);gl.uniform2f(P.at.d,d[0],d[1]);gl.uniform3f(P.at.col,c[0],c[1],c[2]);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);return canvas;}};}
let eng=null;
/** Draws transition `id` between two equally sized canvases. Returns a canvas that the next call reuses. */
function render(a,b,id,progress){const t=BY.get(id);if(!t)throw Error(`Unknown transition "${id}".`);if(eng?.gl.isContextLost())eng=null;eng||=engine();return eng.draw(a,b,t,Math.min(1,Math.max(0,progress)));}
(typeof window==='undefined'?globalThis:window).StudioTransitions={LIST,FAMILIES,GROUPS:[...new Set(LIST.map(t=>t.group))],get:id=>BY.get(id),render};
})();
