(function(root){'use strict';
function create(api){
 const dialog=document.createElement('dialog');dialog.className='repair-dialog';dialog.setAttribute('aria-labelledby','repairTitle');
 dialog.innerHTML=`<div class="repair-header"><h2 id="repairTitle">Repair picture with AI</h2><button type="button" id="repairClose" aria-label="Close picture repair">Close</button></div>
 <p>Describe what is broken. Review the generated picture before applying it.</p>
 <label>Image provider<select id="repairProvider"><option value="qwen-space">Qwen Image Edit — public Hugging Face Space</option><option value="gemini">Gemini</option></select></label><p class="repair-notice" id="repairProviderNotice"></p>
 <details id="repairConnection"><summary>Image service connection</summary><p id="repairConnectionStatus" role="status">Checking the local service…</p>
 <div id="repairGeminiSettings"><label>Gemini API key<input id="repairKey" type="password" autocomplete="off" placeholder="Connect a key, or use GEMINI_API_KEY on the server"></label>
 <label>Image model<input id="repairModel" value="gemini-3.1-flash-image" maxlength="110"></label>
 <p class="repair-hint">The key stays in server memory and is cleared when that service stops. It is never included in a project.</p>
 </div><div id="repairQwenSettings" hidden><p>Uses the official Qwen Image Edit 2511 public Space. Shared GPU queues, sign-in requirements and quotas apply; hosted generation is not unlimited.</p><label>Hugging Face token (optional)<input id="repairHfToken" type="password" autocomplete="off" placeholder="hf_… — leave blank to try anonymous access"></label><p class="repair-hint">Tokens stay in local server memory. Hugging Face account quota and credit rules still apply.</p><a href="https://huggingface.co/spaces/Qwen/Qwen-Image-Edit-2511" target="_blank" rel="noopener noreferrer">Open official Qwen browser demo</a></div><button type="button" id="repairConnect">Connect Gemini</button></details>
 <label for="repairPrompt">What should improve?</label><textarea id="repairPrompt" maxlength="4000" rows="4" placeholder="Repair the distorted laptop the boy is holding. Rebuild the lid, screen, keyboard and edges. Keep his face, hands, pose, clothing and illustration style."></textarea>
 <div class="repair-previews"><figure><figcaption>Current picture</figcaption><img id="repairBefore" alt="Current selected picture"></figure><figure><figcaption>Generated repair</figcaption><img id="repairAfter" alt="Repair preview" hidden><p id="repairEmpty">Generate a repair to preview it here.</p></figure></div>
 <div class="repair-import"><button type="button" id="repairImportButton">Import repaired image</button><input id="repairImport" type="file" accept="image/png,image/jpeg,image/webp" hidden><span class="repair-hint">You can generate in the Qwen browser demo, download the result, then import it here for preview and background removal.</span></div><p id="repairStatus" role="status" aria-live="polite"></p><div class="repair-actions"><button type="button" id="repairGenerate">Generate repair</button><button type="button" id="repairApply" disabled>Use repaired picture</button><button type="button" id="repairApplyRemove" disabled>Use repair &amp; remove background</button></div>`;
 document.body.append(dialog);
 const $=id=>dialog.querySelector('#'+id);
 let target=null,candidate=null,service=null,configured=false,busy=false,token=0,lastInfo=null;
 const say=message=>{$('repairStatus').textContent=message;};
 function enable(){
  $('repairGenerate').disabled=busy||!configured;
  $('repairConnect').disabled=busy;
  $('repairApply').disabled=$('repairApplyRemove').disabled=busy||!candidate;
  $('repairPrompt').disabled=busy;$('repairProvider').disabled=busy;$('repairImportButton').disabled=busy;
 }
 async function findService(){
  const bases=[api.apiUrl('/repair/status').replace(/\/repair\/status$/,''),'http://127.0.0.1:8768/api','http://127.0.0.1:8767/api','http://127.0.0.1:8766/api'];
  let fallback=null;
  for(const base of [...new Set(bases)]){try{const r=await fetch(base+'/repair/status',{cache:'no-store',signal:AbortSignal.timeout(2500)});if(!r.ok)continue;const info=await r.json();if(info.provider==='Gemini'&&typeof info.configured==='boolean'){if($('repairProvider').value==='qwen-space'&&!info.providers?.['qwen-space']){fallback??={base,info};continue;}service=base;return info;}}catch(error){}}
  if(fallback){service=fallback.base;return fallback.info;}
  throw Error('The running Studio service does not support picture repair yet. Restart Studio with the updated server.');
 }
 async function request(path,body){
  if(!service)await findService();
  const response=await fetch(service+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok){let message='Picture repair failed ('+response.status+').';try{message=(await response.json()).error||message;}catch(error){}throw Error(message);}
  return response.json();
 }
 function providerState(info){
  lastInfo=info;const qwen=$('repairProvider').value==='qwen-space';
  $('repairGeminiSettings').hidden=qwen;$('repairQwenSettings').hidden=!qwen;
  $('repairProviderNotice').textContent=qwen?'The selected picture and prompt go to Qwen’s public Hugging Face Space. Shared GPU quota applies. No paid inference provider fallback is used. Background removal runs locally.':'The selected picture and prompt go to Gemini. Generation uses your API quota. Background removal runs locally.';
  $('repairConnect').textContent=qwen?'Use Qwen public Space':'Connect Gemini';
  configured=qwen?!!info?.providers?.['qwen-space']?.available:!!info?.configured;
  if(qwen){$('repairConnectionStatus').textContent=configured?'Qwen adapter ready. Live availability and GPU quota are checked when you generate.':'Restart Studio’s updated service to enable Qwen, or use the browser demo and Import repaired image.';}
  else{$('repairModel').value=info?.model||'gemini-3.1-flash-image';$('repairConnectionStatus').textContent=configured?'Gemini key is set; generation quota is checked by Google.':'Add a Gemini API key to enable generation.';}
  enable();
 }
 $('repairProvider').onchange=async()=>{candidate=null;$('repairAfter').hidden=true;$('repairEmpty').hidden=false;service=null;configured=false;enable();
  try{providerState(await findService());say(configured?'Describe the repair and generate a preview.':'Use the browser demo and import the repaired image, or connect an available service.');}catch(error){providerState(null);say(error.message);}
 };
 $('repairImportButton').onclick=()=>$('repairImport').click();
 $('repairImport').onchange=async event=>{const file=event.target.files[0];event.target.value='';if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)return say('Import a PNG, JPEG or WebP smaller than 10 MB.');
  const current=token;try{const src=await api.readData(file);await api.loadImage(src);if(current!==token)return;candidate=src;$('repairAfter').src=src;$('repairAfter').hidden=false;$('repairEmpty').hidden=true;enable();say('Imported preview ready. Apply it, or apply and remove its background locally.');}catch(error){say('Could not import this picture.');}
 };
 async function imageData(src){
  const image=await api.loadImage(src),scale=Math.min(1,2048/image.naturalWidth,2048/image.naturalHeight);
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not read the picture.')),'image/png'));
  if(blob.size>10*1024*1024)throw Error('Choose a smaller picture for repair (under 10 MB).');return api.readData(blob);
 }
 function close(){token++;candidate=null;target=null;busy=false;$('repairKey').value='';$('repairHfToken').value='';dialog.close();}
 $('repairClose').onclick=close;dialog.addEventListener('cancel',()=>{token++;candidate=null;target=null;busy=false;$('repairKey').value='';$('repairHfToken').value='';});
 $('repairConnect').onclick=async()=>{
  busy=true;enable();const current=token;
  try{const qwen=$('repairProvider').value==='qwen-space';const body=qwen?{provider:'qwen-space',hfToken:$('repairHfToken').value}:{provider:'gemini',key:$('repairKey').value,model:$('repairModel').value.trim()};const info=await request('/repair/config',body);$('repairKey').value='';$('repairHfToken').value='';if(current!==token)return;providerState(info);say(configured?'Provider configured. Describe the repair and generate a preview.':'No image provider is configured.');}
  catch(error){if(current===token)say(error.message);}finally{if(current===token){busy=false;enable();}}
 };
 $('repairGenerate').onclick=async()=>{
  const prompt=$('repairPrompt').value.trim();if(prompt.length<3)return say('Describe what needs repairing first.');
  const current=token,snapshot=target;busy=true;candidate=null;$('repairAfter').hidden=true;$('repairEmpty').hidden=false;enable();say('Generating a repair. This may take a few minutes…');
  try{const image=await imageData(snapshot.src);if(current!==token)return;
   const result=await request('/repair',{image,prompt,provider:$('repairProvider').value||'gemini'});if(current!==token)return;
   if(typeof result.image!=='string'||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(result.image))throw Error('The service returned an invalid repair.');
   await api.loadImage(result.image);if(current!==token)return;candidate=result.image;$('repairAfter').src=candidate;$('repairAfter').hidden=false;$('repairEmpty').hidden=true;say('Preview ready. Check the repaired parts, then use this picture or generate another version.');
  }catch(error){if(current===token)say(error.message);}finally{if(current===token){busy=false;enable();}}
 };
 async function apply(removeBackground){
  if(!target||!candidate||busy)return;const current=token,snapshot=target;busy=true;enable();
  try{let src=candidate;
   if(removeBackground){if(!service)try{await findService();}catch(error){service=api.apiUrl('/remove').replace(/\/remove$/,'');}say('Removing the repaired picture’s background locally…');const blob=await (await fetch(src)).blob();const response=await fetch(service+'/remove',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob});if(!response.ok){let message='Local background removal failed. You can still apply the repair.';try{message=(await response.json()).error||message;}catch(error){}throw Error(message);}src=await api.readData(await response.blob());await api.loadImage(src);}
   if(current!==token)return;
   const layer=api.getLayers().find(l=>l.id===snapshot.id);
   if(!layer||layer.type!=='image'||layer.src!==snapshot.src)throw Error('The original layer changed while repair was open. Close this preview and select it again.');
   if(layer.locked)throw Error('Unlock the selected picture before applying the repair.');
   api.commit(()=>{layer.repairOriginalSrc??=layer.src;layer.src=src;layer.name=(layer.name||'Picture').replace(/ - AI repaired$/,'')+' - AI repaired';});
   close();api.toast('Repaired picture applied. Undo or Restore original picture returns the source.');
  }catch(error){if(current===token)say(error.message);}finally{if(current===token){busy=false;enable();}}
 }
 $('repairApply').onclick=()=>apply(false);$('repairApplyRemove').onclick=()=>apply(true);
 return {async open(layer){
  if(layer.locked)return api.toast('Unlock the picture before repairing it.');
  const current=++token;target={id:layer.id,src:layer.src};candidate=null;busy=false;configured=false;service=null;$('repairProvider').value='qwen-space';$('repairHfToken').value='';providerState(null);$('repairBefore').src=layer.src;$('repairAfter').hidden=true;$('repairEmpty').hidden=false;$('repairPrompt').value='';$('repairKey').value='';say('Checking the image service…');enable();dialog.showModal();
  try{const info=await findService();if(current!==token)return;providerState(info);$('repairConnection').open=true;say(configured?'Describe the broken part and generate a repair.':'Use the browser demo and import its result, or connect an available service.');enable();}
  catch(error){if(current===token){$('repairConnectionStatus').textContent=error.message;say(error.message);enable();}}
 },dialog};
}
root.StudioRepair={create};
})(typeof window!=='undefined'?window:globalThis);
