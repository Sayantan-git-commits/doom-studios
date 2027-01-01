/* Checks compositions whose picture is the page itself (capture: "dom") against Chrome's own drawing of the same page.
   Usage: node page-capture-checks.cjs [output folder] */
const {BASE}=require('./check-login.cjs'),{chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=process.argv[2];
const css=`:root{--ink:#10233a;font-size:20px}body{background:linear-gradient(165deg,#f2f8f6,#a9c6e8);color:var(--ink);font-family:Inter,sans-serif}
@font-face{font-family:Pf;src:url("/fonts/PlayfairDisplay[wght].ttf");font-weight:400 900}
@keyframes slide{from{transform:translateX(0);color:#d00}to{transform:translateX(500px);color:#06c}}@keyframes grow{from{width:0}to{width:600px}}
#a{position:absolute;left:4vw;top:3rem;font:900 90px Pf;animation:slide 2s linear both}
#b{position:absolute;left:60px;top:320px;width:400px;height:60px;background:#fff}#b::after{content:"";position:absolute;left:0;top:0;height:60px;background:#0e7c7b;animation:grow 2s ease-in both}
#c{position:absolute;left:60px;top:440px;width:360px;height:220px;border-radius:32px;background:conic-gradient(red,gold,lime,cyan,red);box-shadow:0 30px 60px rgba(0,0,0,.4)}
#d{position:absolute;left:520px;top:440px;font:900 70px Inter;color:#fff;-webkit-text-stroke:12px #10233a;paint-order:stroke fill}
#e{position:absolute;left:60px;top:740px;width:300px;height:300px;background:#b0384f;-webkit-mask:url("asset:pic") center/contain no-repeat;mask:url("asset:pic") center/contain no-repeat}
#f{position:absolute;left:460px;top:740px;width:300px}#g{position:absolute;left:60px;top:1100px;width:600px;height:300px}
#h{position:absolute;left:60px;top:1450px;font-size:3rem;mix-blend-mode:multiply;filter:blur(1px)}#h b{background:#ffd34d;padding:0 .3em}`;
const html=`<div id="a">Nifty retreats</div><div id="b"></div><div id="c"></div><div id="d">−1.85% हिन्दी</div><div id="e"></div><img id="f" src="asset:pic" alt=""><canvas id="g" width="600" height="300"></canvas><div id="h">A &amp; B &lt; C <b>50%</b> #1</div><input style="position:absolute;left:700px;top:1450px" value="x">`;
const source=`let tl,g;DOOM.composition({setup(ctx){ctx.loadFont('Inter','Inter[opsz,wght].ttf',{weight:'100 900'});tl=ctx.timeline(gsap.timeline());
tl.fromTo('#c',{rotationY:-70,scale:.6,transformPerspective:900},{rotationY:20,scale:1,duration:2,ease:'power2.out'},0);tl.fromTo('#d',{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)',duration:2,ease:'none'},0);g=document.getElementById('g').getContext('webgl')},
seek(t){g.clearColor(t/2,.4,.6,1);g.clear(g.COLOR_BUFFER_BIT)},render(ctx){const c=ctx.canvas.getContext('2d');c.clearRect(0,0,1080,1920);}});`;
(async()=>{const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>{throw e});
await p.goto(BASE+'/video.html');await p.waitForFunction(()=>window.DoomCompositions&&window.DoomVideo);
const pic=await p.evaluate(async()=>{const k=document.createElement('canvas');k.width=k.height=200;const g=k.getContext('2d');g.fillStyle='#06c';g.beginPath();g.arc(100,100,90,0,7);g.fill();g.clearRect(80,80,40,40);const blob=await new Promise(r=>k.toBlob(r));const f=await fetch('/api/video/upload?name=check.png',{method:'POST',headers:{Authorization:'Bearer '+localStorage.doom_auth_token},body:blob});return (await f.json()).id});assert.ok(pic,'the picture was not uploaded');
await p.evaluate(()=>{DoomCompositions.prune=()=>{};window.shot=async(c,t)=>{const f=await DoomCompositions.frame(c,t,{fps:30,canvas:{width:1080,height:1920}});const k=document.createElement('canvas');k.width=f.bitmap.width;k.height=f.bitmap.height;k.getContext('2d').drawImage(f.bitmap,0,0);return k;};
window.differ=async(k,url)=>{const i=new Image();i.src=url;await i.decode();const q=document.createElement('canvas');q.width=k.width;q.height=k.height;const g=q.getContext('2d');g.drawImage(i,0,0);const a=k.getContext('2d').getImageData(0,0,k.width,k.height).data,b=g.getImageData(0,0,k.width,k.height).data;let s=0,far=0;for(let j=0;j<a.length;j+=4){const d=(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]))/3;s+=d;if(d>24)far++;}return {mean:s/(a.length/4),far:far/(a.length/4)*100};};});
const clip={kind:'composition',id:'dom',start:0,duration:2,width:1080,height:1920,capture:'dom',deps:['gsap'],assets:{pic},html,css,source};
for(const t of [1.5,.4,1]){const mine=await p.evaluate(async([c,t])=>{window.last=await shot(c,t);return last.toDataURL()},[clip,t]);
 // the same page, drawn by the browser itself
 await p.evaluate(()=>{const f=document.querySelector('iframe[title=Composition]');f.dataset.was=f.style.cssText;f.style.cssText='position:fixed;left:0;top:0;width:1080px;height:1920px;border:0;z-index:2147483647';});await p.waitForTimeout(400);await p.screenshot(); // the first picture may still show the editor
 const real=(await p.screenshot()).toString('base64');await p.evaluate(()=>{const f=document.querySelector('iframe[title=Composition]');f.style.cssText=f.dataset.was;});
 const d=await p.evaluate(r=>differ(last,'data:image/png;base64,'+r),real);if(out){fs.writeFileSync(path.join(out,`page-${t}-studio.png`),Buffer.from(mine.split(',')[1],'base64'));fs.writeFileSync(path.join(out,`page-${t}-chrome.png`),Buffer.from(real,'base64'));}
 console.log(`t=${t}: mean difference ${d.mean.toFixed(3)} of 255, ${d.far.toFixed(3)}% of pixels clearly different`);assert.ok(d.mean<1&&d.far<.5,'The page is not drawn as Chrome draws it.');}
const again=await p.evaluate(async c=>{const a=(await shot(c,1.5)).toDataURL();await shot(c,.2);return a===(await shot(c,1.5)).toDataURL()},clip);assert.ok(again,'The same moment gave two pictures.');
const speed=await p.evaluate(async c=>{const t=performance.now();for(let i=0;i<10;i++)await shot(c,i/30);return (performance.now()-t)/10},clip);console.log(`${speed.toFixed(0)} ms a frame`);
const no=await p.evaluate(async c=>shot({...c,id:'v',html:'<iframe></iframe>',deps:[],source:'DOOM.composition({})'},0).then(()=>'',e=>e.message),clip);assert.match(no,/<iframe> cannot be drawn/);
await p.evaluate(id=>fetch('/api/video/delete',{method:'POST',headers:{Authorization:'Bearer '+localStorage.doom_auth_token},body:JSON.stringify({id})}),pic);
await b.close();console.log('Page capture checks passed.');})().catch(e=>{console.error(e);process.exit(1)});
