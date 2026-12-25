// The DOOM mark draws its graph upward on hover in both editors and on the login card. Needs the Studio server running.
const assert=require('node:assert/strict'),{chromium}=require('playwright-core'),fs=require('fs'),path=require('path');const shots=process.argv[2];
// STUDIO_URL for a test server; the video page needs a sign-in, made with the key the server wrote (DOOM_STUDIO_DATA, as for the server).
const BASE=(process.env.STUDIO_URL||`http://127.0.0.1:${process.env.DOOM_STUDIO_PORT||8770}`).replace(/\/$/,'');
let key='';try{key=fs.readFileSync(path.join(process.env.DOOM_STUDIO_DATA||__dirname,'.studio-agent-key'),'ascii').trim();}catch(_){}
(async()=>{const b=await chromium.launch({channel:'chrome'});const errors=[];
const open=async(url,size,opt={},signed=false)=>{const c=await b.newContext({viewport:size,deviceScaleFactor:2,...opt});
 if(signed){assert(key,'Sign-in for the video page: set DOOM_STUDIO_DATA to the server\'s data folder.');const u=new URL(BASE);await c.addCookies([{name:'doom_studio_'+(u.port||80),value:key,url:u.origin}]);await c.addInitScript(k=>localStorage.setItem('doom_auth_token',k),key);}
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>r.status()>=400&&!(r.status()===401&&r.url().endsWith('/api/auth/me'))&&errors.push(r.status()+' '+r.url()));// signed out, "who am I" answers 401 by design
 await p.goto(BASE+'/'+url);await p.waitForTimeout(900);return p;};
const hover=async(p,sel,name)=>{const img=p.locator(sel),src=()=>img.getAttribute('src');assert.equal(await src(),'doom-mark.webp?v=2');const r=await img.boundingBox();await p.mouse.move(r.x+r.width/2,r.y+r.height/2);const seen=new Set();for(let i=0;i<14;i++){seen.add(await img.evaluate(e=>e.style.objectPosition));if(shots)await p.screenshot({path:`${shots}/mk-${name}-${String(i).padStart(2,'0')}.png`,clip:{x:Math.max(0,r.x-8),y:Math.max(0,r.y-8),width:190,height:r.height+16}});else await p.waitForTimeout(90);}
 assert(seen.size>6,name+' moves: '+seen.size);await p.mouse.move(700,700);await p.waitForTimeout(1700);assert.equal(await src(),'doom-mark.webp?v=2',name+' settles');};
let p=await open('',{width:1440,height:900});await hover(p,'.auth-brand img','login');if(shots)await p.screenshot({path:shots+'/mk-page.png'});
await p.evaluate(()=>{document.getElementById('authOverlay').remove();document.querySelectorAll('[inert]').forEach(e=>e.inert=false);});await hover(p,'#studioLogo','poster');
await p.evaluate(()=>document.getElementById('canvasBuffering').classList.remove('hidden'));await p.waitForTimeout(500);const load=()=>p.locator('#canvasBuffering img').evaluate(e=>e.style.objectPosition);const a=await load();if(shots)await p.screenshot({path:shots+'/mk-load.png'});await p.waitForTimeout(100);assert.notEqual(a,await load(),'loading mark moves');
assert(await p.evaluate(()=>STUDIO_ASSETS.doomMark.startsWith('data:image/webp')));
p=await open('video.html',{width:1440,height:900},{},true);await hover(p,'.studio-logo','video');
p=await open('',{width:1440,height:900},{reducedMotion:'reduce'});const im=p.locator('.auth-brand img');await im.hover();await p.waitForTimeout(400);assert.equal(await im.getAttribute('src'),'doom-mark.webp?v=2','stays still with reduced motion');
assert.deepEqual(errors,[]);console.log('PASS: DOOM mark hover, loading and reduced motion.');await b.close();})().catch(e=>{console.error(e);process.exit(1);});
