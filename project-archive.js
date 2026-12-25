(function(root){'use strict';
// PNG ancillary metadata and SVG metadata preserve native objects without
// changing the rendered pixels. Social platforms may strip this metadata.
const KEY='DOOM_STUDIO_PROJECT',LIMIT=35*1024*1024,FILE_LIMIT=64*1024*1024;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const signature=new Uint8Array([137,80,78,71,13,10,26,10]);
function bytes(project){const data=encoder.encode(JSON.stringify(project));if(data.length>LIMIT)throw Error('Project is too large to embed. Save the project separately.');return data;}
function parse(data){if(data.length>LIMIT)throw Error('Embedded project is too large.');return JSON.parse(decoder.decode(data));}
function crc(data){let value=0xffffffff;for(const byte of data){value^=byte;for(let j=0;j<8;j++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;}
function chunk(type,data){const output=new Uint8Array(data.length+12),view=new DataView(output.buffer);view.setUint32(0,data.length);output.set(encoder.encode(type),4);output.set(data,8);view.setUint32(output.length-4,crc(output.subarray(4,-4)));return output;}
function pngChunks(data){if(!signature.every((v,i)=>data[i]===v))return null;const view=new DataView(data.buffer,data.byteOffset,data.byteLength),chunks=[];let at=8;
 while(at<data.length){if(at+12>data.length)throw Error('Truncated PNG.');const size=view.getUint32(at),end=at+size+12;if(end>data.length)throw Error('Invalid PNG chunk.');const type=decoder.decode(data.subarray(at+4,at+8));chunks.push({at,end,type,payload:data.subarray(at+8,end-4),checksum:view.getUint32(end-4)});at=end;if(type==='IEND')return chunks;}
 throw Error('PNG has no end chunk.');}
async function transform(data,compress){const Constructor=compress?root.CompressionStream:root.DecompressionStream;if(!Constructor)throw Error('This browser cannot read compressed Studio metadata. Open the saved project instead.');const stream=new Blob([data]).stream().pipeThrough(new Constructor('deflate')),reader=stream.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT){await reader.cancel();throw Error('Embedded project is too large.');}parts.push(value);}}finally{reader.releaseLock();}const output=new Uint8Array(size);let at=0;for(const p of parts){output.set(p,at);at+=p.length;}return output;}
async function embedPng(blob,project){const data=new Uint8Array(await blob.arrayBuffer()),chunks=pngChunks(data);if(!chunks)throw Error('Export is not a PNG.');let payload=bytes(project),compressed=0;if(root.CompressionStream){payload=await transform(payload,true);compressed=1;}
 // iTXt: keyword NUL, compression flag/method, empty language/translated key.
 const header=encoder.encode(KEY+'\0'+String.fromCharCode(compressed)+'\0\0\0'),body=new Uint8Array(header.length+payload.length);body.set(header);body.set(payload,header.length);
 const parts=[signature];for(const item of chunks){if(item.type==='iTXt'&&isOurs(item.payload))continue;if(item.type==='IEND')parts.push(chunk('iTXt',body));parts.push(data.subarray(item.at,item.end));}return new Blob(parts,{type:'image/png'});}
function isOurs(payload){const zero=payload.indexOf(0);return zero===KEY.length&&decoder.decode(payload.subarray(0,zero))===KEY;}
function base64(data){let value='';for(let at=0;at<data.length;at+=8192)value+=String.fromCharCode(...data.subarray(at,at+8192));return root.btoa(value);}
function embedSvg(svg,project){if(!/^\s*<svg\b/.test(svg))throw Error('Invalid SVG export.');return svg.replace(/<svg\b[^>]*>/,match=>match+'<metadata id="doom-studio-project" encoding="base64">'+base64(bytes(project))+'</metadata>');}
async function extract(file){if(file.size>FILE_LIMIT)throw Error('Choose a file smaller than 64 MB.');const data=new Uint8Array(await file.arrayBuffer()),chunks=pngChunks(data);
 if(chunks){const found=chunks.filter(c=>c.type==='iTXt'&&isOurs(c.payload));if(!found.length)return null;if(found.length!==1)throw Error('PNG contains conflicting Studio projects.');const item=found[0];if(crc(data.subarray(item.at+4,item.end-4))!==item.checksum)throw Error('Embedded Studio project is damaged.');const p=item.payload;let at=KEY.length+1;const compressed=p[at++],method=p[at++];if((compressed!==0&&compressed!==1)||method!==0)throw Error('Unsupported Studio metadata.');for(let i=0;i<2;i++){const zero=p.indexOf(0,at);if(zero<0)throw Error('Invalid Studio metadata.');at=zero+1;}return parse(compressed?await transform(p.subarray(at),false):p.subarray(at));}
 if(file.type!=='image/svg+xml'&&!/\.svg$/i.test(file.name||''))return null;
 // Read only our JSON metadata. Never execute or insert uploaded SVG markup.
 const svg=decoder.decode(data),matches=[...svg.matchAll(/<metadata\b[^>]*\bid=["']doom-studio-project["'][^>]*>([A-Za-z0-9+/=\s]*)<\/metadata\s*>/g)];if(!matches.length)return null;if(matches.length!==1)throw Error('SVG contains conflicting Studio projects.');const text=root.atob(matches[0][1].replace(/\s/g,''));return parse(Uint8Array.from(text,c=>c.charCodeAt(0)));}
const api={embedPng,embedSvg,extract};root.StudioArchive=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
