/* Fonts on two computers: one that has the Windows fonts and one that does not.
   STUDIO_URL=http://127.0.0.1:8791 node font-checks.cjs   (FONT_SHOTS=<folder> keeps the pictures) */
require('./check-login.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),{chromium}=require('playwright'),URL0=process.env.STUDIO_URL||'http://127.0.0.1:8770';
const LINES=['The big headline','MARKET DAY 25% OFF','How to read a candle','Every order explains itself.','LIVE AT 9:15'],SAME=['Georgia','Arial Black','Consolas','Impact'];
(async()=>{const b=await chromium.launch({headless:true,channel:'chrome'}),seen={};
 for(const name of ['impact.ttf','Georgia.TTF','%69mpact.ttf','arial.ttf','segoeui.ttf','Inkfree.ttf'])assert.equal((await fetch(`${URL0}/fonts/${name}`)).status,403,name+' is handed out');
 for(const page of ['index.html','video.html'])for(const own of [true,false]){
  const p=await b.newPage(),asked=[],lost=[];p.on('request',r=>/\.ttf/i.test(r.url())&&asked.push(decodeURIComponent(r.url().split('/').pop())));p.on('response',r=>/\.(ttf|css)/i.test(r.url())&&r.status()>=400&&lost.push(r.url()));
  if(!own)await p.route(/\.css(\?|$)/,async r=>{const a=await r.fetch();await r.fulfill({response:a,body:(await a.text()).replace(/local\('/g,"local('No such font ")});});
  await p.goto(`${URL0}/${page}`);await p.waitForFunction(()=>document.fonts.size>20);
  const got=await p.evaluate(async({LINES,SAME})=>{const faces=[...document.fonts],g=document.createElement('canvas').getContext('2d'),out={bad:[],wide:{}};for(const f of faces)try{await f.load();}catch(_){out.bad.push(f.family+' '+f.weight+' '+f.style);}for(const f of SAME)out.wide[f]=LINES.map(t=>{g.font=`${f==='Georgia'||f==='Consolas'?700:900} 100px "${f}"`;return g.measureText(t).width;});return out;},{LINES,SAME});
  assert.deepEqual(got.bad,[],page+' fonts that did not load');assert.deepEqual(lost,[]);assert.ok(!asked.some(f=>/^[a-z]/.test(f)||f==='Inkfree.ttf'),'a Windows file was asked for: '+asked);
  if(own)seen[page]=got.wide;else if(process.platform==='win32')for(const f of SAME)got.wide[f].forEach((w,i)=>{const off=Math.abs(w/seen[page][f][i]-1);assert.ok(off<.015,`${f}: "${LINES[i]}" is ${(off*100).toFixed(1)}% off`);});
  if(page==='index.html'){const pic=await p.evaluate(async fams=>{const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${fams.length*60+20}"><rect width="100%" height="100%" fill="#fff"/>${fams.map((f,i)=>`<text x="20" y="${55+i*60}" font-size="42" font-weight="${/Black|Impact/.test(f)?900:400}" font-family="${f}">${f}: Market day 9,436</text>`).join('')}</svg>`,im=await StudioFonts.image(svg),c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);const file=await StudioFonts.embed(svg,{openOnly:true});return{png:c.toDataURL(),size:file.length,both:/src:local\('Georgia'\),local\('Georgia'\),url\('data:/.test(file)};},['Georgia','Arial Black','Consolas','Impact','Palatino Linotype','Times New Roman','Arial','Segoe UI','Trebuchet MS','Ink Free','Segoe Print','Segoe Script']);
   assert.ok(pic.both||!own,'a downloaded SVG should ask for Georgia first and carry its stand-in');if(process.env.FONT_SHOTS)fs.writeFileSync(`${process.env.FONT_SHOTS}/fonts-${own?'own':'stand-in'}.png`,Buffer.from(pic.png.split(',')[1],'base64'));}
  await p.close();}
 await b.close();console.log('PASS: no Windows font leaves the server, stand-ins load everywhere and keep the line widths');})().catch(e=>{console.error('FAIL:',e.message);process.exit(1);});
