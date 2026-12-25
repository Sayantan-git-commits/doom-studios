'use strict';
// Uses the Voice panel the way a person does: feelings, fine controls, marks, a second voice, and changing a line later.
// Needs a running Studio server with ffmpeg and the Studio voices pack. STUDIO_URL (default http://127.0.0.1:8770), VIDEO_SHOTS=<folder> for pictures.
require('./check-login.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const BASE=process.env.STUDIO_URL||'http://127.0.0.1:8770',SHOTS=process.env.VIDEO_SHOTS||'';
(async()=>{const media=async()=>(await(await fetch(BASE+'/api/video/media')).json()).media,before=new Set((await media()).map(m=>m.id));
 const browser=await chromium.launch({headless:true,channel:'chrome',args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}),errors=[];
 try{const page=await browser.newPage({viewport:{width:1600,height:1000}});page.on('pageerror',e=>errors.push(e.message));await page.goto(BASE+'/video.html');await page.evaluate(()=>localStorage.removeItem('doom-video-project'));await page.reload();await page.waitForFunction(()=>window.StudioVideoPanels);
  const shot=async n=>{if(SHOTS){fs.mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:path.join(SHOTS,n+'.png')});}},idle=()=>page.waitForFunction(()=>document.getElementById('busyBar').hidden,null,{timeout:180000}),lines=()=>page.evaluate(()=>DoomVideo.project.clips.filter(c=>c.track==='a2').map(c=>({...c})));
  const slide=(sel,v)=>page.locator(sel).evaluate((i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));},v);
  await page.locator('[data-tab=voice]').click();await page.waitForSelector('#voiceFeel button');await page.locator('#voiceLang').selectOption('Hindi');await page.locator('#voiceList .vpick').first().click();
  assert((await page.locator('#voiceFeel button').count())>=20);
  // feelings are mixed, and a mark carries them into the text
  await page.locator('#voiceText').fill('Aaj hum 25% aage hain. Chalo shuru karein.');
  await page.locator('[data-feel=happy]').click();await page.locator('[data-feel=confident]').click();await slide('[data-amount=happy]',.4);assert.equal(await page.locator('#voiceMix label').count(),2);
  await page.locator('#voiceText').evaluate(t=>t.setSelectionRange(5,5));await page.locator('[data-marked=stress]').click();assert.match(await page.locator('#voiceText').inputValue(),/^Aaj \*hum\* 25%/);
  await page.locator('#voiceText').evaluate(t=>t.setSelectionRange(t.value.indexOf('Chalo'),t.value.indexOf('Chalo')));await page.locator('[data-marked=feel]').click();assert.match(await page.locator('#voiceText').inputValue(),/\[happy 0\.4 \+ confident 0\.6\] Chalo/);
  await page.locator('#voicePanel summary',{hasText:'Fine controls'}).click();await slide('[data-fine=melody]',1.4);await page.locator('#voicePanel summary',{hasText:'Mix with'}).click();await page.locator('#blendVoice').selectOption('kokoro:af_heart');await page.locator('#voicePanel').evaluate(p=>{p.scrollTop=0;});await shot('voice-panel');
  // listen first: nothing lands in the library
  const tried=page.waitForResponse(r=>r.url().includes('/voices/try?id='));await page.locator('#voiceTry').click();assert([200,206].includes((await tried).status()));await idle();assert.equal((await media()).length,before.size);assert.match(await page.locator('#voiceRead').innerText(),/आज हम पच्चीस प्रतिशत आगे हैं/);
  await page.locator('#voiceSay').click();await idle();let l=await lines();assert.equal(l.length,1);assert(l[0].duration>1.5);const first=l[0];
  // the line can be changed later, in place
  await page.evaluate(()=>DoomVideo.kit.select(null));await page.locator('[data-feel=happy]').click();await page.locator('#voiceText').fill('x');await page.evaluate(id=>DoomVideo.kit.select(id),first.id);await page.locator('#voiceEdit').click();
  assert.match(await page.locator('#voiceText').inputValue(),/Chalo shuru karein/);assert.equal(await page.locator('[data-feel=happy]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#blendVoice').inputValue(),'kokoro:af_heart');
  await page.locator('[data-feel=happy]').click();await page.locator('[data-feel=confident]').click();await page.locator('[data-feel=sad]').click();await slide('[data-fine=speed]',.8);await page.locator('#voiceSay').click();await idle();l=await lines();
  assert.equal(l.length,1);assert.equal(l[0].id,first.id);assert.notEqual(l[0].media,first.media);assert(l[0].duration>first.duration*1.1,`slower: ${l[0].duration} after ${first.duration}`);await shot('voice-edited');
  // a reader voice says what it cannot do
  await page.locator('#voiceLang').selectOption('Tamil');if(await page.locator('#voiceList .vpick').count()){await page.locator('#voiceList .vpick').first().click();assert.match(await page.locator('#voiceMix').innerText(),/can only change/);assert(await page.locator('#voiceBlendBox').isHidden());}
  // wrong input is refused in plain words
  for(const [body,say] of [[{voice:'kokoro:hf_alpha',text:'[zzz] Haan'},/no feeling/],[{voice:'kokoro:hf_alpha',text:'Haan',controls:{speed:9}},/Speed goes from/],[{voice:'us:1',text:'Yes',blend:{'kokoro:af_heart':.3}},/Only Studio voices/],[{voice:'kokoro:hf_alpha',text:'[pause 1]'},/Write what/]]){const r=await fetch(BASE+'/api/video/voices/speak',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,400);assert.match((await r.json()).error,say);}
  assert.equal((await fetch(BASE+'/api/video/voices/try?id=../kokoro/voices')).status,400);
  assert.deepEqual(errors,[]);console.log('PASS: feelings, marks, mixing, listening, changing a line');
 }finally{await browser.close();for(const m of await media())if(!before.has(m.id))await fetch(`${BASE}/api/video/delete`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id})}).catch(()=>{});}
})().catch(e=>{console.error('FAIL:',e.message);process.exit(1);});
