// Real-browser check of the workspace: sections, menus, arrange tools, layer rows, rulers. Needs the Studio running and Chrome.
const assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{const browser=await chromium.launch({channel:'chrome'});try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto((process.env.STUDIO_URL||'http://127.0.0.1:8770')+'/index.html');await page.waitForFunction(()=>window.getState&&window.StudioMaker&&document.getElementById('open3dLibrary'));
 await page.evaluate(()=>{document.getElementById('authOverlay').classList.add('hidden');for(const e of document.querySelectorAll('[inert]'))e.inert=false;});
 const state=()=>page.evaluate(()=>JSON.parse(JSON.stringify(getState()))),count=async()=>(await state()).layers.length;

 for(const tab of ['templates','charts','brand','import','background','layers','elements']){
  await page.click(`[data-tab="${tab}"]`);
  assert.deepEqual(await page.$$eval('.sidebar .panel',els=>els.filter(e=>e.offsetParent).map(e=>e.id)),[tab+'Panel'],tab+' shows only its own panel');
 }
 await page.click('[data-tab="templates"]');await page.click('#blankPreset');await page.click('#confirmCanvasSize');assert.equal(await count(),0);
 await page.click('[data-tab="elements"]');
 for(const [id,type] of [['addText','text'],['addShape','shape'],['addSticker','sticker'],['addRibbon','ribbon'],['add3dText','text']]){const n=await count();await page.click('#'+id);const s=await state();assert.equal(s.layers.length,n+1,id+' adds a layer');assert.equal(s.layers.at(-1).type,type);}
 for(const kind of ['sticker','shape','text3d','saved','ribbon']){await page.click(`[data-library="${kind}"]`);assert.deepEqual(await page.$$eval('.library-group',els=>els.filter(e=>e.offsetParent).map(e=>e.dataset.group)),[kind]);}
 await page.fill('#elementSearch','star');assert(await page.locator('#stickerGallery .style-card:visible').count()>0,'Search looks through every kind');
 await page.fill('#elementSearch','zzzz');assert(await page.isVisible('#libraryEmpty'));await page.fill('#elementSearch','');assert(await page.isHidden('#libraryEmpty'));
 await page.click('#addChartBtn');assert(await page.isVisible('#chartsPanel #chart-type'));

 // Arrange tools act on the selected layer.
 await page.click('[data-tab="layers"]');await page.locator('.layer-row').first().click();
 const top=async()=>(await state()).layers.at(-1),press=name=>page.locator('.arrange-bar').getByRole('button',{name,exact:true}).click();
 const id=(await top()).id,find=async()=>(await state()).layers.find(l=>l.id===id);
 await press('Align left');assert.equal((await find()).x,65);await press('Send to back');assert.equal((await state()).layers[0].id,id);await press('Bring to front');assert.equal((await top()).id,id);
 await press('Hide layer');assert.equal((await find()).visible,false);await press('Show layer');await press('Lock layer');assert.equal((await find()).locked,true);await press('Unlock layer');
 let n=await count();await press('Duplicate');assert.equal(await count(),n+1);await press('Delete');assert.equal(await count(),n);
 // Row buttons hide and lock without changing the selection.
 const row=page.locator('.layer-line').nth(1);await row.hover();await row.locator('.layer-toggle').nth(0).click();assert.equal((await state()).layers.at(-2).visible,false);await row.locator('.layer-toggle').nth(0).click();
 await row.locator('.layer-toggle').nth(1).click();assert.equal((await state()).layers.at(-2).locked,true);await row.locator('.layer-toggle').nth(1).click();

 // Inspector values show what the layer really has, and sections remember being closed.
 await page.click('[data-tab="elements"]');await page.click('#addText');
 assert.equal(await page.inputValue('#prop-italic'),'false');assert.equal(await page.inputValue('#prop-opacity'),'1');
 await page.selectOption('#prop-italic','true');assert.equal((await top()).italic,true);await page.selectOption('#prop-weight','900');assert.equal((await top()).weight,900);
 await page.locator('.insp-section>summary',{hasText:'Position and size'}).click();await page.click('#addSticker');assert(await page.isHidden('#prop-x'),'A closed section stays closed');
 await page.locator('.insp-section>summary',{hasText:'Position and size'}).click();assert(await page.isVisible('#prop-x'));

 // Menus.
 await page.click('#fileMenu>summary');assert(await page.isVisible('#saveProject'));await page.click('#exportMenu>summary');assert(await page.isHidden('#saveProject'));assert(await page.isVisible('#exportSvg'));assert(await page.isVisible('#sendToVideo'));
 await page.keyboard.press('Escape');assert(await page.isHidden('#exportSvg'));
 const save=page.waitForEvent('download');await page.click('#fileMenu>summary');await page.click('#saveProject');assert.match((await save).suggestedFilename(),/json$/);assert(await page.isHidden('#saveProject'),'Choosing something closes the menu');
 const png=page.waitForEvent('download');await page.click('#exportPng');assert.match((await png).suggestedFilename(),/png$/);assert.match(await page.textContent('#exportPng'),/Export PNG/);
 const svg=page.waitForEvent('download');await page.click('#exportMenu>summary');await page.click('#exportSvg');assert.match((await svg).suggestedFilename(),/svg$/);
 await page.click('#accountMenu>summary');await page.click('#themeToggle');assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');await page.click('#accountMenu>summary');await page.click('#themeToggle');

 // The ruler lights up over the selection and goes dark without one.
 const lit=()=>page.evaluate(()=>{const c=document.getElementById('rulerTop'),d=c.getContext('2d').getImageData(0,c.height-2,c.width,1).data;let k=0;for(let i=0;i<d.length;i+=4)if(d[i]>240&&d[i+1]>120&&d[i+1]<170)k++;return k;});
 await page.waitForTimeout(150);assert(await lit()>50);await page.evaluate(()=>document.activeElement.blur());await page.keyboard.press('Escape');await page.waitForTimeout(150);assert.equal(await lit(),0);
 await page.click('#zoomIn');assert.match(await page.textContent('#zoomLabel'),/%/);await page.click('#fitZoom');assert.equal(await page.textContent('#zoomLabel'),'Fit');
 const fits=await page.evaluate(()=>{const v=document.getElementById('canvasViewport');return v.scrollHeight<=v.clientHeight+1&&v.scrollWidth<=v.clientWidth+1;});assert(fits,'Fit shows the whole poster');
 assert.deepEqual(errors,[]);console.log('PASS: sections, quick add, style filters, search, arrange tools, layer rows, inspector, menus, exports, theme, rulers and fit.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
