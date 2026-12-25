const assert=require('node:assert/strict'),zlib=require('node:zlib');
const archive=require('./project-archive.js'),C=require('./core.js');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
function chunks(data){let at=8,result=[];while(at<data.length){const size=data.readUInt32BE(at),type=data.toString('ascii',at+4,at+8);result.push({at,type,bytes:data.subarray(at,at+size+12)});at+=size+12;}return result;}
(async()=>{
 const project=C.blank();project.name='Diya • rockets – दीवाली';project.background.color='#b5b5b5';
 project.layers.push(C.layer('shape',{shape:'circle',x:120,y:200,w:700,h:700,color:'#ffde73',name:'Background circle'}),C.layer('shape',{shape:'diya',x:200,y:550,w:200,h:130,name:'Diya',rotateX:25,rotateY:10}),C.text('Editable text',50,40,28),C.layer('image',{src:'data:image/png;base64,'+png.toString('base64'),brand:'doom',role:'logo',name:'DOOM logo'}));
 C.validate(project);
 const file=await archive.embedPng(new Blob([png],{type:'image/png'}),project);
 assert.deepEqual(await archive.extract(file),project);
 const exported=Buffer.from(await file.arrayBuffer());
 assert.deepEqual(chunks(exported).filter(c=>c.type!=='iTXt').map(c=>c.bytes),chunks(png).map(c=>c.bytes),'all image data chunks stay byte identical');
 const again=await archive.embedPng(file,project);assert.deepEqual(await archive.extract(again),project);assert.equal(chunks(Buffer.from(await again.arrayBuffer())).filter(c=>c.type==='iTXt').length,1);
 const svg=archive.embedSvg(C.svg(project),project);const svgFile=new Blob([svg],{type:'image/svg+xml'});assert.deepEqual(await archive.extract(svgFile),project);assert(svg.includes('doom-studio-project'));
 assert.equal(await archive.extract(new Blob([png],{type:'image/png'})),null);
 assert.equal(await archive.extract(new Blob(['<svg><script>bad()</script></svg>'],{type:'image/svg+xml'})),null);
 const damaged=Buffer.from(exported),ours=chunks(damaged).find(c=>c.type==='iTXt');damaged[ours.at+ours.bytes.length-8]^=1;await assert.rejects(archive.extract(new Blob([damaged])),/damaged/);
 await assert.rejects(archive.extract(new Blob([png.subarray(0,24)])),/PNG/);
 const saved=global.CompressionStream;global.CompressionStream=undefined;
 try{const uncompressed=await archive.embedPng(new Blob([png]),project);assert.deepEqual(await archive.extract(uncompressed),project);}finally{global.CompressionStream=saved;}
 await assert.rejects(archive.extract({size:65*1024*1024}),/64 MB/);
 console.log('PASS native PNG/SVG round trips, unicode, native shapes and 3D transforms; PNG pixels unchanged; legacy files, damage and limits checked.');
})().catch(e=>{console.error(e);process.exitCode=1;});
