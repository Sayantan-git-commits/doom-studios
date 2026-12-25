/* The closing card of a brand's videos: who they are, what they do, and where to get the app (or find them).
 * Drawn from the answers the brand gave at sign-up, in the brand's own colour. Used by the sign-up form and the video editor.
 */
(()=>{'use strict';
const lum=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
const inkOn=c=>1.05/(lum(c)+.05)>=(lum(c)+.05)/.05?'#ffffff':'#000000';
const host=u=>{try{const p=new URL(u);return p.hostname.replace(/^www\./,'')+(p.pathname.length>1&&p.pathname.length<18?p.pathname.replace(/\/$/,''):'');}catch(_){return '';}};
/** Where people can go, in the order it is shown. */
function places(p){const out=[];if(p.hasApp&&p.googlePlay)out.push(['play','Google Play']);if(p.hasApp&&p.appStore)out.push(['phone','App Store']);if(p.website)out.push(['web',host(p.website)]);if(p.contact)out.push(['pin',p.contact]);return out;}
const title=p=>p.hasApp?'Get the app':'Find us';
const font=(w,px,f='Inter')=>`${w} ${px}px ${f}, "Segoe UI", "Nirmala UI", Arial, sans-serif`;
function wrap(g,text,width){const lines=[];let line='';
 for(const word of String(text).split(/\s+/)){if(line&&g.measureText(line+' '+word).width>width){lines.push(line);line=word;}else line=line?line+' '+word:word;}
 if(line)lines.push(line);
 return lines.flatMap(l=>{const out=[];let part='';for(const c of l){if(part&&g.measureText(part+c).width>width){out.push(part);part=c;}else part+=c;}out.push(part);return out;});}
function icon(g,kind,x,y,s){g.save();g.translate(x,y);g.scale(s/24,s/24);g.lineWidth=2.2;g.lineJoin=g.lineCap='round';
 const path={play:'M6 4l14 8-14 8z',phone:'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18.5h2',web:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3z',pin:'M12 21s7-6.4 7-11.5A7 7 0 0 0 5 9.500C5 14.600 12 21 12 21zM12 7.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4z'}[kind],p=new Path2D(path);
 kind==='play'?g.fill(p):g.stroke(p);g.restore();}
// Each block measures itself, then draws at a y: the card finds the largest size at which everything fits.
function identity(g,b,logo,width,s,ink){const p=b.profile,parts=[],add=(h,paint)=>parts.push([h,paint]);
 if(logo){const plate=b.id!=='doom',pad=plate?26*s:0,k=Math.min((plate?400:300)*s/logo.naturalWidth,(plate?170:240)*s/logo.naturalHeight),w=logo.naturalWidth*k,h=logo.naturalHeight*k;
  add(h+pad*2+44*s,(x,y)=>{if(plate){g.fillStyle='#ffffff';g.beginPath();g.roundRect(x,y,w+pad*2,h+pad*2,22*s);g.fill();}g.drawImage(logo,x+pad,y+pad,w,h);});}
 let size=112*s;const nameFont=()=>{g.font=font(800,size,'Montserrat');};nameFont();
 while(size>52*s&&(wrap(g,b.name,width).length>2||b.name.split(/\s+/).some(w=>g.measureText(w).width>width))){size-=4*s;nameFont();}
 const name=wrap(g,b.name,width),nameSize=size;add(name.length*nameSize*1.06+22*s,(x,y)=>{g.fillStyle=ink;g.font=font(800,nameSize,'Montserrat');name.forEach((l,i)=>g.fillText(l,x,y+nameSize*(.5+i*1.06)));});
 g.font=font(500,46*s);const about=wrap(g,p.about||'',width);add(about.length*62*s+34*s,(x,y)=>{g.fillStyle=ink;g.font=font(500,46*s);about.forEach((l,i)=>g.fillText(l,x,y+(i+.5)*62*s));});
 for(const offer of p.offers||[]){g.font=font(650,42*s);const rows=wrap(g,offer,width);add(rows.length*52*s+36*s,(x,y)=>{g.fillStyle=ink;g.fillRect(x,y,width,Math.max(1,2*s));g.font=font(650,42*s);rows.forEach((l,i)=>g.fillText(l,x,y+18*s+(i+.5)*52*s));});}
 return parts;}
function find(g,b,width,s,ink,ground){const pad=44*s,rows=places(b.profile).map(([k,t])=>{g.font=font(650,46*s);return [k,wrap(g,t,width-pad*2-76*s)];}),h=pad*2+66*s+rows.reduce((n,[,l])=>n+l.length*56*s+22*s,0);
 return [[h,(x,y)=>{g.fillStyle=ink;g.beginPath();g.roundRect(x,y,width,h,28*s);g.fill();g.fillStyle=g.strokeStyle=ground;g.font=font(800,50*s,'Montserrat');g.fillText(title(b.profile),x+pad,y+pad+25*s);
  let at=y+pad+84*s;for(const [k,lines] of rows){icon(g,k,x+pad,at+6*s,46*s);g.fillStyle=ground;g.font=font(650,46*s);lines.forEach((l,i)=>g.fillText(l,x+pad+76*s,at+(i+.5)*56*s));at+=lines.length*56*s+22*s;}}]];}
const tall=parts=>parts.reduce((n,[h])=>n+h,0),paint=(parts,x,y)=>{for(const [h,draw] of parts){draw(x,y);y+=h;}};
async function picture(src){if(!src)return null;const im=new Image();im.src=src;try{await im.decode();return im;}catch(_){return null;}}
/** Draw the card. brand = {id, name, profile}. */
async function draw(canvas,brand,w=1080,h=1920){
 const ground=/^#[0-9a-f]{6}$/i.test(brand.profile.color||'')?brand.profile.color:'#1f2a44',ink=inkOn(ground);
 const [logo]=await Promise.all([picture(brand.id==='doom'?'doom-mark.webp?v=2':brand.profile.logo),document.fonts.load('800 100px Montserrat').catch(()=>{}),document.fonts.load('650 40px Inter').catch(()=>{})]);
 canvas.width=w;canvas.height=h;const g=canvas.getContext('2d');g.textBaseline='middle';g.fillStyle=ground;g.fillRect(0,0,w,h);
 const wide=w/h>1.3,story=w/h<.65,x=w*.0926,top=h*(story?.12:.08),room=h*(story?.66:.84),gap=w*.06,col=wide?(w-x*2-gap)/2:w-x*2; // a story keeps clear of the app's own buttons
 for(let s=(wide?h:w)/1080*1.15;;s*=.96){const a=identity(g,brand,logo,col,s,ink),b=places(brand.profile).length?find(g,brand,col,s,ink,ground):[],space=b.length&&!wide?40*s:0;
  const need=wide?Math.max(tall(a),tall(b)):tall(a)+space+tall(b);if(need>room&&s>.2)continue;
  if(wide){paint(a,x,top+(room-tall(a))/2);paint(b,x+col+gap,top+(room-tall(b))/2);}else{const y=top+(room-need)/2;paint(a,x,y);paint(b,x,y+tall(a)+space);}
  break;}
 return canvas;}
/** Changes when anything on the card changes. */
const key=(brand,w,h)=>{const text=JSON.stringify([2,brand.name,brand.profile,w,h]);let n=5381;for(let i=0;i<text.length;i++)n=(n*33^text.charCodeAt(i))>>>0;return n.toString(36)+text.length;};
window.StudioBrandCard={draw,key,places,title,inkOn};
})();
