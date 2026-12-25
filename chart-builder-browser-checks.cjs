'use strict';
require('./check-login.cjs');
const assert=require('node:assert/strict'),fs=require('fs');const {chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1500,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(HTMLElement.prototype,'inert',{configurable:true,get(){return false;},set(){}}));await page.goto((process.env.STUDIO_URL||'http://127.0.0.1:8770')+'/index.html');
 // Local-only rendering test fixture: no account, authentication or cloud writes.
 await page.addStyleTag({content:'#authOverlay{display:none!important}'});
 await page.locator('[data-tab="charts"]').click();await page.locator('#chart-type').waitFor();
 await page.locator('#chart-format-settings > summary').click();
 for(const [id,value]of [['source','Synthetic test fixture'],['sourceUrl','https://example.com/test'],['asOf','Test only'],['title','Test chart'],['data','label,value\nLoss,-4\nGain,8'],['suffix','%']])await page.locator('#chart-'+id).fill(value);
 await page.locator('#chart-preview-button').click();await page.waitForFunction(()=>document.getElementById('chart-preview').naturalWidth>0);
 await page.locator('#chart-insert').click();const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('doom-studio-project')));
 await page.waitForTimeout(200);let p=await get();const owner=p.layers.find(l=>l.dataComponent);assert(owner);assert.equal(owner.dataComponent.spec.sourceUrl,'https://example.com/test');
 await page.locator('#chart-edit-actions > summary').click();await page.locator('#chart-load').click();await page.locator('#chart-data').fill('label,value\nLoss,-2\nGain,6');await page.locator('#chart-update').click();await page.waitForTimeout(200);p=await get();assert.equal(p.layers.filter(l=>l.dataComponent).length,1);assert(!p.layers.some(l=>l.componentId===owner.componentId));assert.equal(p.layers.find(l=>l.dataComponent).dataComponent.spec.data[0].value,-2);
 await page.locator('#undo').click();p=await get();assert.equal(p.layers.find(l=>l.dataComponent).dataComponent.spec.data[0].value,-4);
 await page.locator('#redo').click();p=await get();assert.equal(p.layers.find(l=>l.dataComponent).dataComponent.spec.data[0].value,-2);
 await page.locator('#chart-data').fill('label,value\nMissing,');const before=JSON.stringify(await get());await page.locator('#chart-insert').click();assert((await page.locator('#chart-status').textContent()).includes('Missing'));assert.equal(JSON.stringify(await get()),before);
 await page.locator('#chart-type').selectOption('area');await page.locator('#chart-interpolation').selectOption('monotone');await page.locator('#chart-data').fill('x,y,label\n0,10,A\n1,13,B\n3,11,C');await page.locator('#chart-preset').selectOption('ocean-amber');await page.locator('#chart-insert').click();await page.waitForTimeout(200);p=await get();assert(p.layers.some(l=>l.shape==='data-curve'));assert(p.layers.some(l=>l.shape==='data-area'&&l.color==='#286ca5'));
 await page.reload();await page.addStyleTag({content:'#authOverlay{display:none!important}'});await page.locator('[data-tab="charts"]').click();assert((await get()).layers.some(l=>l.shape==='data-curve'));
 const downloadPromise=page.waitForEvent('download');await page.locator('#fileMenu>summary').click();await page.locator('#saveProject').click();const download=await downloadPromise;const file=await download.path();const saved=JSON.parse(fs.readFileSync(file,'utf8'));assert(saved.layers.some(l=>l.dataComponent?.spec.interpolation==='monotone'));
 fs.mkdirSync('qa/charts',{recursive:true});await page.screenshot({path:'qa/charts/builder-browser.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log('PASS: real Edge browser preview, insert, update, undo/redo, invalid-data atomicity, palette, curve, reload and downloaded JSON');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
