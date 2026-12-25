// Runs real Windows OCR. Pass an image path to reproduce an upload encoding issue.
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'studio-ocr-encoding-'));
function powershell(args){const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive',...args],{timeout:90000,maxBuffer:5*1024*1024});if(result.error)throw result.error;assert.equal(result.status,0,result.stderr.toString());return new TextDecoder('utf-8',{fatal:true}).decode(result.stdout).replace(/^\uFEFF/,'');}
try{
 // Use exactly the production encoding preamble, then force Unicode through
 // redirected stdout regardless of which glyphs OCR recognizes on this machine.
 const script=fs.readFileSync(path.join(__dirname,'recognize-text.ps1'),'utf8');
 const preamble=script.slice(script.indexOf("$ErrorActionPreference"),script.indexOf('Add-Type'));
 const sentinelPath=path.join(directory,'sentinel.ps1');
 fs.writeFileSync(sentinelPath,preamble+"\n@{ text=([string][char]0x2018 + [char]0x2019 + [char]0x00e9 + [char]0x20b9 + [char]0x4e2d) } | ConvertTo-Json -Compress\n");
 assert.equal(JSON.parse(powershell(['-File',sentinelPath])).text,'\u2018\u2019\u00e9\u20b9\u4e2d');
 let image=process.argv[2]?path.resolve(process.argv[2]):path.join(directory,'text.png');
 if(!process.argv[2]){
  const fixture=path.join(directory,'fixture.ps1');
  fs.writeFileSync(fixture,"param([string]$ImagePath)\nAdd-Type -AssemblyName System.Drawing\n$bitmap=New-Object System.Drawing.Bitmap(1100,180)\n$graphics=[System.Drawing.Graphics]::FromImage($bitmap)\n$font=New-Object System.Drawing.Font('Arial',48)\ntry { $graphics.Clear([System.Drawing.Color]::White); $graphics.DrawString(('Studio '+[char]0x2018+'quotes'+[char]0x2019+' caf'+[char]0x00e9),$font,[System.Drawing.Brushes]::Black,20,40); $bitmap.Save($ImagePath,[System.Drawing.Imaging.ImageFormat]::Png) } finally { $font.Dispose(); $graphics.Dispose(); $bitmap.Dispose() }\n");
  powershell(['-File',fixture,'-ImagePath',image]);
 }
 const result=JSON.parse(powershell(['-File',path.join(__dirname,'recognize-text.ps1'),'-ImagePath',image]));
 assert(result.width>0&&result.height>0);assert(Array.isArray(result.lines)&&result.lines.length>0);assert(result.lines.every(l=>typeof l.text==='string'&&!l.text.includes('\ufffd')));
 console.log('PASS: redirected UTF-8 preserves smart quotes, accents, rupee and CJK characters; real Windows OCR returned '+result.lines.length+' valid text regions.');
}finally{
 for(const name of ['sentinel.ps1','fixture.ps1','text.png']){const file=path.join(directory,name);if(fs.existsSync(file))fs.unlinkSync(file);}fs.rmdirSync(directory);
}
