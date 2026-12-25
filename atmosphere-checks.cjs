'use strict';
// Checks the artistic background engine against its quality rules, by measuring pixels. Run: node atmosphere-checks.cjs
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const types={'.js':'text/javascript','.html':'text/html'};
(async()=>{
 const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://x').pathname;if(u==='/'){r.setHeader('content-type','text/html');return r.end('<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/lib3d/vendor/three/build/three.module.js"}}</script>');}const f=path.join(__dirname,u);if(!f.startsWith(path.join(__dirname,'lib3d'))||!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader('content-type',types[path.extname(f)]||'');r.end(fs.readFileSync(f));}).listen(0);
 const browser=await chromium.launch({channel:'chrome'}),page=await browser.newPage(),errors=[];page.on('console',m=>['error','warning'].includes(m.type())&&errors.push(m.text()));page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${srv.address().port}/`);
 const r=await page.evaluate(async()=>{
  const A=await import('/lib3d/atmosphere.js'),out={};
  const px=(p,o)=>{const c=A.draw(p,o),k=document.createElement('canvas');k.width=c.width;k.height=c.height;const g=k.getContext('2d',{willReadFrequently:true});g.drawImage(c,0,0);return {d:g.getImageData(0,0,k.width,k.height).data,w:k.width,h:k.height,k};};
  const lum=i=>{const n=i.w*i.h,y=new Float32Array(n);for(let j=0;j<n;j++)y[j]=.2627*i.d[j*4]+.678*i.d[j*4+1]+.0593*i.d[j*4+2];return y;};
  const small=(i,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(i.k,0,0,w,h);return {d:g.getImageData(0,0,w,h).data,w,h,k:c};};
  const gap=(a,b)=>{let s=0,m=0;for(let j=0;j<a.d.length;j++)if(j%4<3){const x=Math.abs(a.d[j]-b.d[j]);s+=x;m=Math.max(m,x);}return {mean:s/(a.d.length*.75),max:m};};
  const none=p=>({...p,grain:{...p.grain,shadow:0,mid:0,highlight:0}}),W=1080,H=1350;out.presets=[];
  const all=[...A.PRESETS,...[3,11,29].map(s=>A.randomize(A.PRESETS[s%6],s))];
  for(const p of all){
   const grain=px(p,{width:W,height:H}),clean=px(none(p),{width:W,height:H}),g=lum(grain),c=lum(clean),bins=[[0,14],[70,130],[200,256]].map(([a,b])=>{let n=0,s=0,m=0;for(let j=0;j<g.length;j++)if(c[j]>=a&&c[j]<b){const e=g[j]-c[j];n++;s+=e*e;m+=e;}return {n,sd:n>2000?Math.sqrt(s/n):null,mean:n?m/n:0};});
   // Steepest change over 12 px, per channel, without grain: an edge, a box or a clipping line would show up here.
   let steep=0;for(let y=0;y<H;y+=3)for(let x=0;x<W-12;x+=3){const a=(y*W+x)*4,b=a+48,v=y<H-12?a+12*W*4:a;for(let k=0;k<3;k++)steep=Math.max(steep,Math.abs(clean.d[a+k]-clean.d[b+k]),Math.abs(clean.d[a+k]-clean.d[v+k]));}
   // Banding: the longest run of one identical value along a row, where the light is changing.
   let run=0;for(let y=0;y<H;y+=9){let n=1;for(let x=1;x<W;x++){const a=(y*W+x)*4;n=clean.d[a+1]===clean.d[a-3]?n+1:1;if(n>run&&clean.d[a+1]>24)run=n;}}
   // A repeating tile: correlation of the grain with itself 64 px away.
   let corr=0,pw=0;for(let y=100;y<500;y++)for(let x=100;x<500;x++){const a=y*W+x,e=g[a]-c[a];corr+=e*(g[a+64]-c[a+64]);pw+=e*e;}
   out.presets.push({name:p.name,dark:bins[0],mid:bins[1],bright:bins[2],steep,run,tile:corr/pw,again:gap(grain,px(p,{width:W,height:H})).max,json:gap(grain,px(JSON.parse(JSON.stringify(p)),{width:W,height:H})).max});
  }
  const ember=A.preset('solar-ember');
  const hd=px(ember,{width:1080,height:1920}),uhd=px(ember,{width:2160,height:3840});out.scale=gap(small(hd,108,192),small(uhd,108,192));
  const half=small(uhd,1080,1920),dev=i=>{const y=lum(i);let s=0,n=0;for(let a=0;a<i.w*200;a+=2){const e=y[a]-y[a+1];s+=e*e;n++;}return Math.sqrt(s/n);};out.grainScale=[dev(hd),dev(half)];
  const at=f=>px(ember,{width:540,height:960,phase:f}),n=ember.motion.duration*30,start=at(0);out.loop=gap(start,at(1)).max;
  const tiny=i=>small(i,54,96);let prev=tiny(start),worst=0;for(let k=1;k<=24;k++){const t=tiny(at(k/n));worst=Math.max(worst,gap(prev,t).mean);prev=t;}out.step=worst;out.seam=gap(tiny(at((n-1)/n)),tiny(start)).mean;out.moved=gap(tiny(start),tiny(at(.5))).mean;
  const keyed=A.clean({...ember,keyframes:[{at:0,set:{exposure:.7}},{at:.5,set:{exposure:1.4,'palette.2':'#3448C7'}}]});out.keys=[A.keyed(keyed,0).exposure,A.keyed(keyed,.25).exposure,A.keyed(keyed,.5).exposure,A.keyed(keyed,.9999).exposure];
  out.random=[JSON.stringify(A.randomize(ember,5))===JSON.stringify(A.randomize(ember,5)),JSON.stringify(A.randomize(ember,5))===JSON.stringify(A.randomize(ember,6))];
  out.problems=A.problems({exposre:1,preset:'nope',grain:{shadow:9},palette:['red','#000000','#ffffff'],keyframes:[{at:.2,set:{'grain.size':2,'lights.9.x':1}}]});
  out.hostile=[null,5,'x',[],{lights:[null],palette:'x',grain:5,keyframes:[{at:NaN,set:null},{at:.1,set:{'__proto__.x':1,'constructor.y':2}}]}].map(x=>{try{return A.clean(x).lights.length>0;}catch(e){return String(e);}});
  let drawn=0;const pl=A.player(ember,()=>drawn++);pl.progress=.5;pl.draw();out.player=[pl.time,drawn];return out;
 });
 for(const p of r.presets){const f=b=>b.sd===null?'  –  ':(b.sd/255).toFixed(4);console.log(p.name.padEnd(20),'grain dark/mid/bright',f(p.dark),f(p.mid),f(p.bright),'| dark lift',p.dark.mean.toFixed(2),'| steepest',p.steep,'| flat run',p.run,'| tile',p.tile.toFixed(3));}
 console.log('4K against 1080: average difference',r.scale.mean.toFixed(2),'| grain',r.grainScale.map(x=>x.toFixed(2)).join(' and '),'| loop step',r.step.toFixed(3),'seam',r.seam.toFixed(3),'moved',r.moved.toFixed(1));
 for(const p of r.presets){
  const grains=[p.dark,p.mid,p.bright].map(b=>b.sd).filter(Boolean);for(let i=1;i<grains.length;i++)assert(grains[i]<grains[i-1],p.name+': grain must fall as it gets brighter');
  if(p.dark.sd)assert(p.dark.sd/255>.012&&Math.abs(p.dark.mean)<2,p.name+': grain must show in the dark without lifting it');
  assert(p.steep<60,p.name+': abrupt change '+p.steep);assert(p.run<60,p.name+': banding '+p.run);assert(Math.abs(p.tile)<.03,p.name+': repeating tile');assert.equal(p.again,0);assert.equal(p.json,0);
 }
 assert(r.scale.mean<1.2,'4K must keep the composition');assert(Math.abs(r.grainScale[0]-r.grainScale[1])/r.grainScale[0]<.35,'4K must keep the look of the grain');
 assert(r.loop<=1,'the loop must close');assert(r.step<.8&&r.seam<=r.step*1.5,'no flicker and no jump at the seam');assert(r.moved>.8,'it must move');
 assert.deepEqual([r.keys[0],r.keys[2]],[.7,1.4]);assert(Math.abs(r.keys[1]-1.05)<.01&&Math.abs(r.keys[3]-.7)<.01);assert.deepEqual(r.random,[true,false]);assert.equal(r.problems.length,5,r.problems.join('\n'));assert(r.hostile.every(x=>x===true),r.hostile.join());assert.deepEqual(r.player,[6,1]);assert.deepEqual(errors,[]);
 await browser.close();srv.close();console.log('Artistic background checks passed.');
})().catch(e=>{console.error(e);process.exit(1);});
