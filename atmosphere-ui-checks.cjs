'use strict';
// Drives the artistic background editor, the poster layer and the video clip in a real browser. Needs the Studio server (DOOM_STUDIO_PORT, default 8770).
require('./check-login.cjs');
const assert=require('node:assert/strict'),{chromium}=require('playwright'),port=process.env.DOOM_STUDIO_PORT||8770,shots=process.argv[2];
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),ctx=await browser.newContext({viewport:{width:1440,height:860},acceptDownloads:true}),page=await ctx.newPage(),errors=[];
 const watch=p=>{p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>m.type()==='error'&&!/401|403|404|Failed to load/.test(m.text())&&errors.push(m.text()));};watch(page);const shot=async(p,n)=>shots&&p.screenshot({path:`${shots}/${n}.png`});
 // The sign-in screen is not part of this check: it is taken off the page, and nothing is saved to an account.
 await page.goto(`http://127.0.0.1:${port}/index.html`);await page.waitForFunction(()=>window.StudioAtmosphere&&window.getState);
 await page.addStyleTag({content:'.auth-screen,#authScreen,#authOverlay,#loginScreen,#authModal{display:none!important}'});await page.evaluate(()=>{document.querySelectorAll('[inert]').forEach(e=>e.inert=false);});
 await page.evaluate(()=>{const s=window.getState();s.canvas={width:1080,height:1350};s.layers=[StudioCore.text('Hello',100,200,90,'#ffffff')];window.StudioRedraw();});
 await page.evaluate(()=>window.StudioAtmosphere.open());await page.waitForSelector('.atmo [data-presets] button');await page.waitForTimeout(600);await shot(page,'editor');
 const peek=()=>page.evaluate(()=>{const c=document.querySelector('.atmo canvas'),k=document.createElement('canvas');k.width=k.height=24;k.getContext('2d').drawImage(c,0,0,24,24);return [...k.getContext('2d').getImageData(0,0,24,24).data].join();});
 const change=async(name,fn)=>{const a=await peek();await fn();await page.waitForTimeout(250);assert.notEqual(await peek(),a,name+' must change the picture');};
 await change('another preset',()=>page.click('.atmo [data-preset=solar-ember]'));
 await change('dragging a light',async()=>{const b=await page.locator('.atmo [data-handle="0"]').boundingBox();await page.mouse.move(b.x+15,b.y+15);await page.mouse.down();await page.mouse.move(b.x-160,b.y-120,{steps:6});await page.mouse.up();});
 await change('undo',()=>page.click('.atmo [data-do=undo]'));await change('redo',()=>page.click('.atmo [data-do=redo]'));
 await page.click('.atmo [data-tabs=look]');await change('exposure',()=>page.locator('.atmo [data-group=look][data-key=exposure]').fill('1.6'));await change('new arrangement',()=>page.click('.atmo [data-do=random]'));await shot(page,'look');
 const seed=await page.inputValue('.atmo [data-seed]');assert.match(seed,/^\d+$/);
 await page.click('.atmo [data-tabs=grain]');await page.locator('.atmo [data-group=grain][data-key=shadow]').fill('0.05');
 await page.click('.atmo [data-tabs=motion]');await page.click('.atmo [data-do=key]');await page.locator('.atmo [data-playhead]').fill('0.5');await page.click('.atmo [data-tabs=look]');await page.locator('.atmo [data-group=look][data-key=exposure]').fill('0.6');await page.keyboard.press('Tab');
 assert.equal(await page.locator('.atmo-keys button').count(),2,'a change away from a keyframe adds one');await page.click('.atmo [data-tabs=motion]');await shot(page,'motion');
 await change('playing',()=>page.click('.atmo [data-do=play]'));await page.click('.atmo [data-do=play]');
 await page.fill('.atmo [data-name]','Checked light');await page.click('.atmo [data-do=save]');await page.waitForSelector('.atmo [data-presets] button:has-text("Checked light")');
 for(const type of ['png','webp']){await page.selectOption('.atmo [data-format]',type);await page.selectOption('.atmo [data-size]','1080x1080');const [d]=await Promise.all([page.waitForEvent('download'),page.click('.atmo [data-do=export]')]);assert(d.suggestedFilename().endsWith(type));}
 // A short square loop through the server, as a person would download it.
 await page.click('.atmo [data-tabs=motion]');const length=page.locator('.atmo [data-group=motion][data-key=duration]'),was=await length.inputValue();await length.fill('4');for(const type of ['mp4','webm']){await page.selectOption('.atmo [data-format]',type);const [d]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.click('.atmo [data-do=export]')]),f=await d.path();assert(d.suggestedFilename().endsWith(type)&&require('node:fs').statSync(f).size>500000,type+' loop');}await length.fill(was);
 await page.locator('.atmo [data-playhead]').fill('0');await page.click('.atmo [data-do=apply]');
 const facts=()=>page.evaluate(()=>{const s=window.getState(),t=s.layers[0];StudioCore.validate(JSON.parse(JSON.stringify(s)));return {n:s.layers.length,role:t.role,own:StudioCore.hasAtmosphere(t),w:t.w,h:t.h,kb:Math.round(t.src.length/1024),keys:t.atmosphere.params.keyframes.length,name:t.atmosphere.params.name,svg:document.querySelectorAll('#canvasMount image').length};});
 let f=await facts();console.log(f);assert.deepEqual([f.n,f.role,f.own,f.w,f.h,f.keys,f.name],[2,'background',true,1080,1350,2,'Checked light']);await shot(page,'poster');
 await page.evaluate(()=>{window.getState().canvas={width:1080,height:1080};window.StudioRedraw();});await page.waitForTimeout(1500);f=await facts();assert.deepEqual([f.w,f.h,f.own],[1080,1080,true],'it follows the canvas size');
 const sharp=await page.evaluate(async()=>{const s=await window.StudioAtmosphere.sharpen(window.getState(),2),i=new Image();i.src=s.layers[0].src;await i.decode();return [i.naturalWidth,s.layers[0].src.slice(0,15),window.getState().layers[0].src.slice(0,15)];});assert.deepEqual(sharp,[2160,'data:image/png;','data:image/jpeg']);
 await page.evaluate(()=>window.StudioAtmosphere.open({layer:window.getState().layers[0]}));await page.waitForTimeout(400);assert.equal(await page.inputValue('.atmo [data-name]'),'Checked light','it reopens with its settings');
 const [video]=await Promise.all([ctx.waitForEvent('page'),page.click('.atmo [data-do=video]')]);watch(video);await video.waitForFunction(()=>window.DoomVideo?.project.clips.some(c=>c.kind==='atmosphere'),null,{timeout:20000});await video.addStyleTag({content:'.auth-screen{display:none!important}'});await video.waitForTimeout(1200);await video.click('[data-tab=atmo]');await video.waitForSelector('#atmoGrid img');await shot(video,'video');
 const still=await video.evaluate(()=>{const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let m=0;for(let i=0;i<d.length;i+=4)m=Math.max(m,d[i],d[i+1],d[i+2]);return m;});assert(still>90,'the clip is drawn in the preview');
 await page.bringToFront();page.once('dialog',d=>d.accept());await page.evaluate(()=>localStorage.removeItem('doom-studio-atmospheres'));assert.deepEqual(errors,[]);await browser.close();console.log('Artistic background editor checks passed.');
})().catch(e=>{console.error(e);process.exit(1);});
