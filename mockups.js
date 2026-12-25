(function(root){'use strict';
// Product mockups drawn with the canvas: the design on a phone, a laptop, a t-shirt, a mug, a framed print or a tote bag.
// Everything is drawn here, so it works offline, in the editor and in the server's browser for agents.
const KINDS={phone:'Phone',laptop:'Laptop',tshirt:'T-shirt',mug:'Mug',frame:'Framed print',tote:'Tote bag'};
const W=1600,H=1200;
function cover(g,img,x,y,w,h){const k=Math.max(w/img.width,h/img.height),iw=img.width*k,ih=img.height*k;g.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);}
function contain(g,img,x,y,w,h){const k=Math.min(w/img.width,h/img.height),iw=img.width*k,ih=img.height*k;g.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);return {x:x+(w-iw)/2,y:y+(h-ih)/2,w:iw,h:ih};}
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
function floor(g,bg){g.fillStyle=bg;g.fillRect(0,0,W,H);const f=g.createLinearGradient(0,0,0,H);f.addColorStop(0,'rgba(255,255,255,.08)');f.addColorStop(1,'rgba(0,0,0,.10)');g.fillStyle=f;g.fillRect(0,0,W,H);}
function shadow(g,cx,cy,rx,ry,a=.28){const s=g.createRadialGradient(cx,cy,0,cx,cy,rx);s.addColorStop(0,`rgba(0,0,0,${a})`);s.addColorStop(1,'rgba(0,0,0,0)');g.save();g.translate(cx,cy);g.scale(1,ry/rx);g.translate(-cx,-cy);g.fillStyle=s;g.beginPath();g.arc(cx,cy,rx,0,Math.PI*2);g.fill();g.restore();}
const dark=c=>{const n=parseInt(String(c).slice(1),16);return ((n>>16&255)*.299+(n>>8&255)*.587+(n&255)*.114)<128;};
const DRAW={
 phone(g,img){const h=1000,w=h*.49,x=(W-w)/2,y=(H-h)/2;shadow(g,W/2,y+h+18,w*.75,40);g.fillStyle='#111214';rr(g,x,y,w,h,70);g.fill();g.strokeStyle='#2c2e33';g.lineWidth=4;rr(g,x+2,y+2,w-4,h-4,68);g.stroke();
  const m=22;g.save();rr(g,x+m,y+m,w-m*2,h-m*2,52);g.clip();g.fillStyle='#000';g.fillRect(x+m,y+m,w-m*2,h-m*2);const r=contain(g,img,x+m,y+m,w-m*2,h-m*2);if(r.h<h-m*2-4){cover(g,img,x+m,y+m,w-m*2,h-m*2);}
  const gl=g.createLinearGradient(x,y,x+w,y+h);gl.addColorStop(0,'rgba(255,255,255,.14)');gl.addColorStop(.45,'rgba(255,255,255,0)');g.fillStyle=gl;g.fillRect(x,y,w,h);g.restore();
  g.fillStyle='#0b0b0c';rr(g,W/2-60,y+m+12,120,30,15);g.fill();},
 laptop(g,img){const sw=1060,sh=sw*.625,x=(W-sw)/2,y=170;shadow(g,W/2,y+sh+70,sw*.62,34);g.fillStyle='#1b1c1f';rr(g,x-26,y-26,sw+52,sh+52,26);g.fill();g.save();g.beginPath();g.rect(x,y,sw,sh);g.clip();g.fillStyle='#16171a';g.fillRect(x,y,sw,sh);if(Math.abs(img.width/img.height-sw/sh)<.08)cover(g,img,x,y,sw,sh);else contain(g,img,x,y,sw,sh);g.restore();
  const by=y+sh+26;g.fillStyle='#c9ccd1';g.beginPath();g.moveTo(x-110,by);g.lineTo(x+sw+110,by);g.lineTo(x+sw+60,by+38);g.lineTo(x-60,by+38);g.closePath();g.fill();g.fillStyle='#a9adb3';rr(g,W/2-90,by,180,12,6);g.fill();g.fillStyle='rgba(0,0,0,.18)';g.fillRect(x-60,by+34,sw+120,4);},
 tshirt(g,img,o){const c=o.color||'#f2f0ea';const p=new Path2D('M560 180 L700 130 Q800 190 900 130 L1040 180 L1250 330 L1160 470 L1070 420 L1070 1080 Q800 1110 530 1080 L530 420 L440 470 L350 330 Z');shadow(g,W/2,1090,420,36,.22);g.fillStyle=c;g.fill(p);
  g.save();g.clip(p);const sh=g.createLinearGradient(530,0,1070,0);sh.addColorStop(0,'rgba(0,0,0,.10)');sh.addColorStop(.25,'rgba(0,0,0,0)');sh.addColorStop(.75,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,.12)');g.fillStyle=sh;g.fillRect(0,0,W,H);
  g.globalCompositeOperation=dark(c)?'source-over':'multiply';contain(g,img,640,340,320,400);g.globalCompositeOperation='source-over';
  g.restore();
  g.strokeStyle='rgba(0,0,0,.18)';g.lineWidth=3;g.beginPath();g.moveTo(700,130);g.quadraticCurveTo(800,200,900,130);g.stroke();},
 mug(g,img,o){const x=520,y=300,w=520,h=600,c=o.color||'#ffffff',ry=40;shadow(g,x+w/2+40,y+h+20,360,40,.25);
  g.strokeStyle=c;g.lineWidth=58;g.beginPath();g.ellipse(x+w+30,y+h*.45,110,170,0,-Math.PI/2.2,Math.PI/2.2);g.stroke();g.strokeStyle='rgba(0,0,0,.12)';g.lineWidth=4;g.beginPath();g.ellipse(x+w+30,y+h*.45,140,198,0,-Math.PI/2.4,Math.PI/2.4);g.stroke();
  const body=new Path2D();body.moveTo(x,y);body.lineTo(x,y+h);body.ellipse(x+w/2,y+h,w/2,ry,0,Math.PI,0,true);body.lineTo(x+w,y);body.closePath();g.fillStyle=c;g.fill(body);g.save();g.clip(body);
  // The print is laid out flat at its true shape first, then wrapped round the cup in thin strips.
  const turn=Math.PI*.82,R=w/2*.98,flatW=Math.round(R*turn),ph=Math.round(h*.66),py=y+h*.17,flat=document.createElement('canvas');flat.width=flatW;flat.height=ph;const f=flat.getContext('2d');f.fillStyle=c;f.fillRect(0,0,flatW,ph);f.globalCompositeOperation=dark(c)?'source-over':'multiply';contain(f,img,flatW*.14,0,flatW*.72,ph);
  const N=120;for(let i=0;i<N;i++){const a0=-turn/2+turn*i/N,a1=-turn/2+turn*(i+1)/N,X0=x+w/2+Math.sin(a0)*R,X1=x+w/2+Math.sin(a1)*R;g.drawImage(flat,flatW*i/N,0,flatW/N+.5,ph,X0,py,Math.max(.5,X1-X0)+.4,ph);}
  const sh=g.createLinearGradient(x,0,x+w,0);sh.addColorStop(0,'rgba(0,0,0,.28)');sh.addColorStop(.2,'rgba(0,0,0,0)');sh.addColorStop(.55,'rgba(255,255,255,.18)');sh.addColorStop(.7,'rgba(255,255,255,0)');sh.addColorStop(1,'rgba(0,0,0,.32)');g.fillStyle=sh;g.fillRect(x,y,w,h+ry);g.restore();
  g.fillStyle=dark(c)?'#3a3a3c':'#d9d6d0';g.beginPath();g.ellipse(x+w/2,y,w/2,ry,0,0,Math.PI*2);g.fill();g.fillStyle='#4a3022';g.beginPath();g.ellipse(x+w/2,y+6,w/2-24,30,0,0,Math.PI*2);g.fill();},
 frame(g,img){const r=contain({drawImage(){}},img,0,0,760,900);const fw=r.w+120,fh=r.h+120,x=(W-fw)/2,y=(H-fh)/2-20;g.fillStyle='rgba(0,0,0,.25)';g.filter='blur(18px)';g.fillRect(x+14,y+26,fw,fh);g.filter='none';
  g.fillStyle='#2b2522';g.fillRect(x,y,fw,fh);g.fillStyle='#f7f5f0';g.fillRect(x+26,y+26,fw-52,fh-52);g.drawImage(img,x+60,y+60,r.w,r.h);g.strokeStyle='rgba(0,0,0,.15)';g.lineWidth=2;g.strokeRect(x+60,y+60,r.w,r.h);},
 tote(g,img,o){const c=o.color||'#e9dfc9',x=500,y=360,w=600,h=680;shadow(g,W/2,y+h+14,330,30,.22);g.strokeStyle=c;g.lineWidth=34;g.beginPath();g.moveTo(x+150,y+4);g.bezierCurveTo(x+150,y-260,x+w-150,y-260,x+w-150,y+4);g.stroke();
  g.fillStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(x+w,y);g.lineTo(x+w+20,y+h);g.lineTo(x-20,y+h);g.closePath();g.fill();g.save();g.clip();g.globalCompositeOperation=dark(c)?'source-over':'multiply';contain(g,img,x+90,y+110,w-180,h-220);g.globalCompositeOperation='source-over';
  const sh=g.createLinearGradient(x,0,x+w,0);sh.addColorStop(0,'rgba(0,0,0,.12)');sh.addColorStop(.5,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,.12)');g.fillStyle=sh;g.fillRect(x-20,y,w+40,h);g.restore();}
};
function make(kind,img,o={}){if(!DRAW[kind])throw Error('Mockup is one of '+Object.keys(KINDS).join(', ')+'.');const c=(o.canvas||document.createElement('canvas'));c.width=W;c.height=H;const g=c.getContext('2d');g.imageSmoothingQuality='high';floor(g,o.background||'#e8e4dc');DRAW[kind](g,img,o);return c;}
const api={KINDS,make,size:{width:W,height:H}};root.StudioMockups=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
