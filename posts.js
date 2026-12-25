(function(root){'use strict';
// IndexedDB stores full projects independently of the single-canvas autosave.
function init({getState,openProject,core,notify}){
  const $=id=>document.getElementById(id),dialog=$('postsDialog');
  let dbPromise, timer, urls=[], builtins=[], agents=[], libraryError='';
  const id=()=>root.crypto?.randomUUID?.()||('post-'+Date.now()+'-'+Math.random().toString(36).slice(2));
  function identify(project){if(!project.postId)project.postId=id();return project;}
  function database(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{if(!root.indexedDB)return reject(Error('Browser post storage is unavailable.'));const request=root.indexedDB.open(root.StudioAccount?.dbName('doom-studio-posts')||'doom-studio-posts',1);request.onupgradeneeded=()=>request.result.createObjectStore('posts',{keyPath:'id'});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||Error('Could not open post storage.'));request.onblocked=()=>reject(Error('Post storage is blocked by another tab.'));});return dbPromise;}
  async function write(snapshot){try{const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('posts','readwrite');tx.objectStore('posts').put({id:snapshot.postId,name:snapshot.name,updated:Date.now(),project:snapshot});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Save aborted'));});libraryError='';}catch(e){libraryError='Could not save posts in this browser. Use Save project for a backup.';notify(libraryError);}}
  function save(project,immediate=false){identify(project);const snapshot=JSON.parse(JSON.stringify(project));clearTimeout(timer);if(immediate)write(snapshot);else timer=setTimeout(()=>write(snapshot),600);}
  async function read(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('posts','readonly'),req=tx.objectStore('posts').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  async function loadBuiltins(){if(root.StudioAccount?.suffix)return; // these are DOOM's own posts
  const files=[];const results=await Promise.all(files.map(async file=>{try{const r=await fetch(file);if(!r.ok)return null;const project=core.validate(await r.json());return {id:'built-in-'+file,name:project.name,project,builtin:true};}catch{return null;}}));const images=[];const oldImages=await Promise.all(images.map(async([src,name])=>{try{const r=await fetch(src,{method:'HEAD'});if(!r.ok)return null;const project=core.blank();project.name=name;project.layers.push(core.layer('image',{name:'Original post image',src,x:0,y:0,w:1200,h:1200}));return {id:'image-'+src,name,project,builtin:true,flattened:true};}catch{return null;}}));builtins=[...results,...oldImages].filter(Boolean);}
  // Posts made by AI agents through the Studio's MCP tools. They are opened from the Studio server when chosen.
  const server=root.location?.protocol?.startsWith('http')?'':'http://127.0.0.1:8770';
  async function agentDrafts(){if(root.StudioAccount?.suffix)return[];try{const r=await fetch(server+'/api/agent-drafts');if(!r.ok)return[];const {drafts}=await r.json();return Array.isArray(drafts)?drafts.map(d=>({id:'agent-'+d.id,name:d.name,updated:d.updated,agent:true,url:server+'/api/agent-drafts/'+d.id+'/',picture:d.picture})):[];}catch{return[];}}
  function card(item,picture,label,open){const button=document.createElement('button'),img=document.createElement('img'),name=document.createElement('b'),meta=document.createElement('small');button.className='post-card';if(picture&&item.agent&&server)fetch(picture).then(r=>r.ok?r.blob():Promise.reject()).then(b=>{const url=URL.createObjectURL(b);urls.push(url);img.src=url;}).catch(()=>{});else if(picture)img.src=picture;img.loading='lazy';img.alt='';name.textContent=item.name||'Untitled poster';meta.textContent=label;button.append(img,name,meta);const show=project=>{openProject(project);dialog.close();release();notify('Post opened on the live canvas.');};button.onclick=()=>{if(!confirm('Open this post? You can undo to return to the current canvas.'))return;const project=open();if(project instanceof Promise)project.then(show).catch(e=>{$('postsStatus').textContent='This post could not be opened. '+(e.message||'');});else show(project);};return button;}
  async function openDraft(item){const r=await fetch(item.url+'project.json');if(!r.ok)throw Error('The Studio server did not answer.');const project=core.validate(await r.json());project.postId=item.id;return project;}
  function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[];}
  async function render(){let saved=[];try{saved=await read();}catch{libraryError='Browser post storage is unavailable. Open a project file to use it.';}const known=new Set(saved.map(s=>s.id)),drafts=agents.filter(d=>!known.has(d.id));/* once opened, your own copy is listed instead */const query=$('postsSearch').value.trim().toLowerCase();const entries=[...[...saved,...drafts].sort((a,b)=>b.updated-a.updated),...builtins].filter(item=>(item.name||'Untitled poster').toLowerCase().includes(query));const gallery=$('postsGallery');release();gallery.replaceChildren();$('postsStatus').textContent=libraryError||(entries.length?'Select a post to open it.':'No matching posts yet.');for(const item of entries){try{if(item.agent){gallery.append(card(item,item.picture&&item.url+item.picture,'Made by an AI agent · '+new Date(item.updated).toLocaleDateString(undefined,{day:'numeric',month:'short'}),()=>openDraft(item)));continue;}const project=core.validate(item.project),preview=JSON.parse(JSON.stringify(project));for(const layer of preview.layers)if(layer.type==='image'&&!layer.src.startsWith('data:'))layer.src=new URL(layer.src,root.location.href).href;const url=URL.createObjectURL(new Blob([core.svg(preview)],{type:'image/svg+xml'}));urls.push(url);gallery.append(card(item,item.flattened?project.layers[0].src:url,item.flattened?'Original image · one layer':item.builtin?'Included editable post':item.id.startsWith('agent-')?'Made by an AI agent · your copy':'Saved in this browser',()=>{const copy=JSON.parse(JSON.stringify(project));if(item.builtin)delete copy.postId;return copy;}));}catch{/* Keep other posts accessible if one is invalid. */}}}
  $('postsButton').onclick=async()=>{save(getState(),true);dialog.showModal();$('postsStatus').textContent='Loading posts...';[agents]=await Promise.all([agentDrafts(),loadBuiltins()]);await render();};
  $('closePosts').onclick=()=>{dialog.close();release();};dialog.addEventListener('close',release);$('postsSearch').oninput=()=>render();
  async function getLatest(){
    try{
      const saved=await read();
      if(Array.isArray(saved)&&saved.length>0){
        saved.sort((a,b)=>(b.updated||0)-(a.updated||0));
        return saved[0].project||null;
      }
    }catch(_){}
    return null;
  }
  save(getState(),true);
  return {save,identify,getLatest};
}
root.StudioPosts={init};
})(typeof window!=='undefined'?window:globalThis);
