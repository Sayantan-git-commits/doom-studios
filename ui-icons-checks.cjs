'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage();
  await page.setContent('<button id="action">🎨 Solid fill</button><button id="only">↵</button><button id="disabled" disabled>⚡ Quick fill</button><div id="saveState">☁ Offline</div><div id="canvasMount"><svg><text>👑 Poster artwork</text></svg></div><button><span class="layer-name">🎨 User layer name</span></button><input id="name" value="👑 Name">');
  await page.addStyleTag({path:'ui-icons.css'});await page.addScriptTag({path:'ui-icons.js'});
  assert.equal(await page.locator('#action svg[data-icon="palette"]').count(),1);
  assert.equal(await page.locator('#action').textContent(),' Solid fill');
  assert.equal(await page.locator('#only').getAttribute('aria-label'),'enter');
  assert.equal(await page.locator('#canvasMount').textContent(),'👑 Poster artwork');
  assert.equal(await page.locator('.layer-name').textContent(),'🎨 User layer name');
  assert.equal(await page.locator('#name').inputValue(),'👑 Name');
  await page.evaluate(()=>{document.getElementById('action').textContent='⚠️ Fix layout';});
  await page.waitForSelector('#action svg[data-icon="warning"]');
  assert.equal(await page.locator('#action').textContent(),' Fix layout');
  await page.locator('#action').hover();
  assert.equal(await page.locator('#action svg').evaluate(e=>getComputedStyle(e).animationName),'studio-icon-react');
  await page.mouse.move(800,500);await page.locator('#only').focus();
  assert.equal(await page.locator('#only svg').evaluate(e=>getComputedStyle(e).animationName),'studio-icon-react');
  await page.locator('#disabled').hover({force:true});
  assert.equal(await page.locator('#disabled svg').evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.emulateMedia({reducedMotion:'reduce'});await page.locator('#action').hover();
  assert.equal(await page.locator('#action svg').evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.evaluate(()=>{window.clicks=0;document.getElementById('action').onclick=()=>window.clicks++;});
  await page.locator('#action').click();assert.equal(await page.evaluate(()=>window.clicks),1);
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve('index.html')).href);
  await page.waitForSelector('.empty-icon svg, .selection-icon svg',{state:'attached'});
  assert.equal(await page.locator('#authQuickAdminBtn').count(),0,'Login must not offer prefilled credentials');
  const remaining=await page.evaluate(()=>{
   const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const found=[];
   while(walker.nextNode()){const n=walker.currentNode;if(n.parentElement.closest('svg,script,style,input,textarea,select,#canvasMount,.layer-name'))continue;if(/\p{Extended_Pictographic}/u.test(n.nodeValue))found.push(n.nodeValue.trim().slice(0,80));}
   return found;
  });
  assert.deepEqual(remaining,[],'Studio UI must not retain emoji glyphs');
  fs.mkdirSync('scratch',{recursive:true});await page.screenshot({path:'scratch/ui-icons-review.png',fullPage:false});
  console.log('PASS: SVG replacement, dynamic labels, accessible icon-only controls, hover/focus, disabled/reduced motion, click behavior, artwork isolation and actual Studio login screen.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
