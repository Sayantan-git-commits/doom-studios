'use strict';
// Browser check for the full-screen preview: button and F key, full quality while full screen, the canvas box keeps
// the frame's shape (pointer edits map through its rectangle), and leaving restores quality and layout.
// Needs a running Studio server: STUDIO_URL, optional first argument = folder for a screenshot.
require('./check-login.cjs');
const assert=require('node:assert/strict'),path=require('path');const {chromium}=require('playwright');
const BASE=process.env.STUDIO_URL||'http://127.0.0.1:8770',OUT=process.argv[2]||'';
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});const errors=[];
 try{const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(BASE+'/video.html');await page.evaluate(()=>localStorage.removeItem('doom-video-project'));await page.reload();
  await page.locator('#fullBtn').waitFor();
  await page.locator('[data-tab=text]').click();await page.locator('.vpreset').first().click();
  const state=()=>page.evaluate(()=>{const cv=document.getElementById('preview'),r=cv.getBoundingClientRect(),w=document.getElementById('stageWrap').getBoundingClientRect(),p=window.DoomVideo.project.canvas;
   return {full:document.fullscreenElement?.className||null,pressed:document.getElementById('fullBtn').getAttribute('aria-pressed'),quality:document.getElementById('previewQuality').value,
    px:[cv.width,cv.height],box:[r.width,r.height],wrap:[w.width,w.height],frame:[p.width,p.height],style:cv.style.width,toolbar:getComputedStyle(document.querySelector('.stage-toolbar')).display};});
  const before=await state();assert.equal(before.full,null);assert.equal(before.quality,'0.5');
  await page.locator('#fullBtn').click();await page.waitForFunction(()=>!!document.fullscreenElement);
  let s=await state();
  assert.equal(s.full,'vstage');assert.equal(s.pressed,'true');assert.equal(s.quality,'1','full quality while full screen');
  assert.deepEqual(s.px,s.frame,'canvas drawn at frame size');assert.equal(s.toolbar,'none');
  const shape=a=>a[0]/a[1];assert(Math.abs(shape(s.box)-shape(s.frame))<0.01,'canvas box keeps the frame shape '+s.box);
  assert(s.box[0]<=s.wrap[0]+1&&s.box[1]<=s.wrap[1]+1,'canvas fits the screen');
  assert(Math.min(s.wrap[0]-s.box[0],s.wrap[1]-s.box[1])<=2,'canvas fills the screen on one side '+s.box+' in '+s.wrap);
  await page.evaluate(()=>window.DoomVideo.setTime(1.5));await page.waitForTimeout(400);if(OUT)await page.screenshot({path:path.join(OUT,'fullscreen-preview.png')});
  await page.keyboard.press('Space');await page.waitForTimeout(300);await page.keyboard.press('Space');
  await page.keyboard.press('f');await page.waitForFunction(()=>!document.fullscreenElement);
  s=await state();assert.equal(s.pressed,'false');assert.equal(s.quality,'0.5','quality restored');assert.equal(s.style,'');assert.notEqual(s.toolbar,'none');
  await page.keyboard.press('f');await page.waitForFunction(()=>!!document.fullscreenElement);
  await page.evaluate(()=>document.exitFullscreen());await page.waitForFunction(()=>!document.fullscreenElement);
  s=await state();assert.equal(s.quality,'0.5','quality restored after Esc-style exit');
  // F typed into a text field must not toggle full screen
  await page.locator('#inspector textarea').first().focus();await page.keyboard.press('f');await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
  assert.deepEqual(errors,[]);console.log('PASS: full-screen preview, F key, quality and shape, exit restores');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
