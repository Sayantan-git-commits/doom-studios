// Exercise startup with a project from an unsupported version and preserve it through edits.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const test=`
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
const original=JSON.stringify({version:2,content:'unrecognized project'});
storage.set('doom-studio-project',original);
vm.runInContext(fs.readFileSync('app.js','utf8'),ctx,{filename:'app.js'});
assert.equal(storage.get('doom-studio-project'),original);
assert.match(ids.saveState.textContent,/Autosave paused/);
assert.equal(ids.backupSavedProject.hidden,false);
ids.newBackground.click();
assert.equal(storage.get('doom-studio-project'),original);
ids.backupSavedProject.click();
blobs.get('last').text().then(data=>{assert.equal(data,original);console.log('PASS: unsupported saved project remains intact through startup and edits and can be downloaded.');}).catch(e=>{console.error(e);process.exitCode=1;});`;
vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`,{filename:'autosave-regression-harness.cjs'})(require,process);
