/* One sign-in for the poster and the video page, in a real browser. Makes an account: run it on a test Studio with its own DOOM_STUDIO_DATA.
   STUDIO_URL=http://127.0.0.1:8791 node login-checks.cjs     LOGIN_SHOTS=<folder> keeps pictures */
const assert=require('node:assert/strict'),path=require('path'),{chromium}=require('playwright'),BASE=process.env.STUDIO_URL,SHOTS=process.env.LOGIN_SHOTS;
assert(BASE&&!/:8770\b/.test(BASE),'Set STUDIO_URL to a test Studio.');
const email=`check${Date.now()}@example.com`,password='check-'+Math.random().toString(36).slice(2);
(async()=>{const browser=await chromium.launch({channel:'chrome'}),ctx=await browser.newContext({viewport:{width:1440,height:900}}),errors=[];
 const open=async()=>{const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));return p;};
 const onSignIn=async p=>{await p.waitForURL(/index\.html\?.*next=video/);await p.waitForSelector('#authLoginForm:not(.hidden) #authEmail',{state:'visible'});};
 const onVideo=p=>p.waitForURL(/\/video\.html/).then(()=>p.waitForFunction(()=>window.DoomVideo));
 const fill=async p=>{await p.check('#authKindPerson',{force:true});await p.fill('#authEmail',email);await p.fill('#authPassword',password);await p.click('#authSubmitBtn');};
 const shot=(p,n)=>SHOTS&&p.screenshot({path:path.join(SHOTS,n+'.png')});
 try{
  // the video page sends people to the one sign-in, and nothing is answered before it
  let p=await open();const answered=[];p.on('response',r=>{if(/\/api\/video\//.test(r.url())&&r.status()!==401)answered.push(r.url());});
  await p.goto(BASE+'/video.html');await onSignIn(p);await shot(p,'1-sign-in');assert.deepEqual(answered,[]);
  await p.click('#authToggleModeBtn');await p.check('#authKindPerson',{force:true});await p.fill('#authName','Check');await fill(p);
  // back on the video page, signed in; a picture that cannot carry a header still loads
  await onVideo(p);await p.waitForSelector('#mediaGrid',{state:'visible'});
  const id=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=c.height=64;c.getContext('2d').fillRect(0,0,64,64);const b=await new Promise(r=>c.toBlob(r));
   const r=await fetch('/api/video/upload?name=one.png',{method:'POST',headers:StudioAccount.headers(),body:b});return (await r.json()).id;});
  const loads=q=>q.evaluate(i=>new Promise(r=>{const m=new Image();m.onload=()=>r(true);m.onerror=()=>r(false);m.src='/api/video/file/'+i+'?'+Math.random();}),id);
  assert.equal(await loads(p),true);
  const cookie=(await ctx.cookies()).find(c=>c.name.startsWith('doom_studio_'));assert(cookie.httpOnly&&cookie.sameSite==='Lax');
  // the poster page does not ask again
  const poster=await open();await poster.goto(BASE+'/index.html');await poster.waitForSelector('#continueBtn',{state:'visible'});
  assert.equal(await poster.textContent('#continueBtn'),'Continue as Check');assert.equal(await poster.textContent('#continueEmail'),email);await shot(poster,'2-continue');
  await poster.keyboard.press('Enter');await poster.waitForSelector('#authOverlay',{state:'hidden'});await poster.reload();await poster.waitForSelector('#authOverlay',{state:'hidden'});
  // a sign-in from before the cookie existed: the pictures on the timeline still come
  await p.goto(BASE+'/video.html?add='+id);await p.waitForFunction(i=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('doom-video-project')))||'{}').clips?.some(c=>c.media===i),id);
  await ctx.clearCookies();const refused=[];p.on('response',r=>r.status()===401&&refused.push(r.url()));await p.reload();await onVideo(p);await p.waitForLoadState('networkidle');
  assert.deepEqual(refused,[]);assert.equal(await loads(p),true);await shot(p,'3-video');
  // a session that has ended: sign in once, and what was asked for is still there
  await p.evaluate(()=>localStorage.setItem('doom_auth_token','ended'));await ctx.clearCookies();await p.goto(BASE+'/video.html?add='+id);await onSignIn(p);assert.match(p.url(),new RegExp('add='+id));
  assert.equal(await p.inputValue('#authEmail'),email);await fill(p);await onVideo(p);await p.waitForFunction(()=>!location.search);
  // signing out on one page signs out the other
  await poster.waitForSelector('#authOverlay',{state:'hidden'});await p.click('#fileMenu>summary');await shot(p,'4-menu');await p.click('#signOutBtn');await onSignIn(p);
  await poster.waitForSelector('#authLoginForm:not(.hidden) #authEmail',{state:'visible'});assert.equal(await loads(p),false);
  // "next" only ever leads to the video page
  await poster.goto(BASE+'/index.html?next=https://example.com');await fill(poster);await poster.waitForSelector('#authOverlay',{state:'hidden'});assert.equal(new URL(poster.url()).origin,BASE);
  // the DOOM admin: asked once when the Studio opens, then never again in that tab
  const key=require('fs').readFileSync(path.join(process.env.DOOM_STUDIO_DATA,'.studio-agent-key'),'ascii').trim(),admin=await browser.newContext({viewport:{width:1440,height:900}});
  await admin.addInitScript(k=>localStorage.setItem('doom_auth_token',k),key);const a=await admin.newPage();a.on('pageerror',e=>errors.push(e.message));
  await a.goto(BASE+'/index.html');await a.waitForSelector('#continueBtn',{state:'visible'});await shot(a,'6-admin');await a.click('#continueBtn');
  for(let i=0;i<3;i++){await a.goto(BASE+'/index.html');await a.waitForSelector('#authOverlay',{state:'hidden',timeout:5000});}
  await a.waitForSelector('#brandAssets .brand-asset',{state:'attached'});await shot(a,'5-admin-opens');
  assert.deepEqual(errors,[]);console.log('login checks: PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
