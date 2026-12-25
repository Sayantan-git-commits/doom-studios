'use strict';
// Browser regression for the video editor. Needs a running Studio server with ffmpeg on PATH.
// Uploads three synthetic media files (made with ffmpeg lavfi), builds a timeline, edits it and exports an MP4.
require('./check-login.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),{execFileSync}=require('child_process');const {chromium}=require('playwright');
const BASE=process.env.STUDIO_URL||'http://127.0.0.1:8770';
const SHOTS=process.env.VIDEO_SHOTS||'';
(async()=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'doom-video-check-'));
 const ff=(...a)=>execFileSync('ffmpeg',['-v','error','-y',...a]);
 ff('-f','lavfi','-i','testsrc2=s=1280x720:r=30:d=6','-f','lavfi','-i','sine=f=440:d=6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',path.join(tmp,'check-clip.mp4'));
 ff('-f','lavfi','-i','sine=f=220:d=20',path.join(tmp,'check-music.mp3'));
 ff('-f','lavfi','-i','testsrc=s=1080x1350:d=1','-frames:v','1',path.join(tmp,'check-poster.png'));
 const ids=[];for(const f of ['check-clip.mp4','check-music.mp3','check-poster.png']){const r=await fetch(`${BASE}/api/video/upload?name=${f}`,{method:'POST',body:fs.readFileSync(path.join(tmp,f))});const d=await r.json();assert.equal(r.status,200,d.error);ids.push(d.id);}
 const browser=await chromium.launch({headless:true,channel:'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const errors=[];
 try{const page=await browser.newPage({viewport:{width:1600,height:1000}});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(BASE+'/video.html');await page.evaluate(()=>localStorage.removeItem('doom-video-project'));await page.reload();
  const card=id=>page.locator(`.vcard[data-id="${id}"]`);await card(ids[0]).waitFor();
  const proj=()=>page.evaluate(()=>JSON.parse(JSON.stringify(window.DoomVideo.project)));
  for(const id of [ids[0],ids[2],ids[1]]){await card(id).hover();await card(id).locator('[data-act=add]').click();}
  let p=await proj();assert.deepEqual(p.clips.map(c=>c.kind),['video','image','audio']);
  assert.equal(p.clips[1].start,6);assert.equal(p.clips[1].fit,'blur');assert.equal(p.clips[2].duration,10,'music trimmed to the video track');
  await page.locator('[data-tab=text]').click();await page.evaluate(()=>window.DoomVideo.setTime(1));await page.locator('.vpreset').first().click();
  p=await proj();const text=p.clips.find(c=>c.kind==='text');assert(text&&text.track==='o1'&&text.start===1);
  // inspector edit + undo
  await page.locator('#inspector textarea').fill('DOOM check headline');p=await proj();assert.equal(p.clips.find(c=>c.kind==='text').text,'DOOM check headline');
  // split video at 3s
  await page.locator(`.vclip.video`).click();await page.evaluate(()=>window.DoomVideo.setTime(3));await page.keyboard.press('s');
  p=await proj();const vids=p.clips.filter(c=>c.kind==='video').sort((a,b)=>a.start-b.start);assert.equal(vids.length,2);assert.equal(vids[1].in,3);assert.equal(vids[0].duration,3);
  await page.keyboard.press('Control+z');assert.equal((await proj()).clips.filter(c=>c.kind==='video').length,1);
  await page.keyboard.press('Control+Shift+z');assert.equal((await proj()).clips.filter(c=>c.kind==='video').length,2);
  // trim the image clip's right edge by ~1s (60 px at default zoom)
  const h=page.locator('.vclip.image .h.r');const b=await h.boundingBox();await page.mouse.move(b.x+4,b.y+10);await page.mouse.down();await page.mouse.move(b.x-56,b.y+10,{steps:5});await page.mouse.up();
  p=await proj();const img=p.clips.find(c=>c.kind==='image');assert(Math.abs(img.duration-3)<.15,`image duration ${img.duration}`);
  // drag the text on the preview
  await page.evaluate(()=>window.DoomVideo.setTime(2));await page.waitForTimeout(300);const before=(await proj()).clips.find(c=>c.kind==='text');
  const cvBox=await page.locator('#preview').boundingBox();const tx=cvBox.x+before.x*cvBox.width,ty=cvBox.y+before.y*cvBox.height;
  await page.mouse.move(tx,ty);await page.mouse.down();await page.mouse.move(tx,ty+cvBox.height*.2,{steps:6});await page.mouse.up();
  const after=(await proj()).clips.find(c=>c.kind==='text');assert(after.y>before.y+.15,`text moved ${before.y}→${after.y}`);
  // 3D component from the shared library: add, animate, and include in the export
  await page.waitForFunction(()=>window.Doom3D,null,{timeout:20000});
  await page.evaluate(()=>window.DoomVideo.setTime(5));await page.locator('[data-tab=three]').click();await page.locator('[data-preset=arrow-up]').click();
  p=await proj();const m3=p.clips.find(c=>c.kind==='model3d');assert(m3&&m3.preset==='arrow-up'&&m3.start===5&&m3.loop==='sway');
  await page.evaluate(id=>{const c=window.DoomVideo.project.clips.find(k=>k.id===id);c.duration=1;},m3.id);
  await page.evaluate(()=>window.DoomVideo.setTime(5.5));await page.waitForFunction(()=>window.Doom3D.isReady(window.Doom3D.specFor('arrow-up',{},{animated:true})),null,{timeout:60000});
  if(SHOTS){await page.waitForTimeout(600);await page.screenshot({path:path.join(SHOTS,'video-editor.png')});}
  // export
  await page.locator('#exportBtn').click();await page.locator('#exportGo').click();
  await page.locator('#exportMsg >> text=Done').waitFor({timeout:180000});
  const link=await page.locator('#exportMsg a').getAttribute('href');const res=await fetch(BASE+link);assert.equal(res.status,200);
  const out=path.join(tmp,'out.mp4');fs.writeFileSync(out,Buffer.from(await res.arrayBuffer()));
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-print_format','json','-show_streams','-show_format',out]).toString());
  const v=probe.streams.find(s=>s.codec_type==='video');assert.equal(v.width,1080);assert.equal(v.height,1920);assert(probe.streams.some(s=>s.codec_type==='audio'));
  const dur=+probe.format.duration;assert(Math.abs(dur-10)<.2,`export duration ${dur}`);
  if(SHOTS){await page.screenshot({path:path.join(SHOTS,'video-export.png')});execFileSync('ffmpeg',['-v','error','-y','-ss','2','-i',out,'-frames:v','1','-vf','scale=360:-2',path.join(SHOTS,'export-frame-2s.png')]);execFileSync('ffmpeg',['-v','error','-y','-ss','5.6','-i',out,'-frames:v','1','-vf','scale=360:-2',path.join(SHOTS,'export-frame-7s.png')]);}
  assert.deepEqual(errors,[]);
  console.log(`PASS: upload, add to timeline, text preset, inspector edit, split, undo/redo, trim, preview drag, 3D component, MP4 export ${v.width}x${v.height} ${dur.toFixed(2)}s`);
 }finally{await browser.close();for(const id of ids)await fetch(`${BASE}/api/video/delete`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).catch(()=>{});fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error('FAIL:',e.message);process.exit(1);});
