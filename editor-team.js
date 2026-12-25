(function(){'use strict';
// Teamwork in the poster editor: share a design, edit it together live, see each other, comment with @mentions,
// ask for approval, and plan posts on a calendar. The server side is studio_team.py.
const E=window.StudioEditor,O=window.StudioOps,C=window.StudioCore;if(!E||!O||!C)return;
const $=id=>document.getElementById(id),doc=document,J=x=>JSON.stringify(x??null),clone=x=>JSON.parse(JSON.stringify(x));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE=location.protocol==='file:'?'http://127.0.0.1:8770':'';
const icon=d=>`<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const toast=m=>E.toast?E.toast(m):console.log(m);
async function post(path,body={},signal){const r=await fetch(BASE+'/api'+path,{method:'POST',credentials:'same-origin',signal,headers:{...(window.StudioAccount?.headers()||{}),'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok){const e=Error(j.error||'The Studio server could not do this.');e.status=r.status;throw e;}return j;}
let me=null;(async()=>{try{const r=await fetch(BASE+'/api/auth/me',{credentials:'same-origin',headers:{...(window.StudioAccount?.headers()||{})}});const j=await r.json();me=j.user||null;}catch(_){}})();
const ROLE_NAME={view:'Can view',comment:'Can comment',edit:'Can edit',owner:'Owner'};
const when=iso=>{try{return new Date(iso).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}catch(_){return iso;}};
function dialog(title,html,{wide=false}={}){const d=doc.createElement('dialog');d.className='ed-dialog team-dialog'+(wide?' wide':'');d.innerHTML=`<form method="dialog" class="ed-dialog-body"><header><h2>${esc(title)}</h2><button value="close" class="ed-x" aria-label="Close">×</button></header>${html}</form>`;doc.body.append(d);d.addEventListener('close',()=>d.remove());d.querySelector('form').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input:not([type=checkbox]):not([type=radio])')){e.preventDefault();e.target.closest('.team-row')?.querySelector('button')?.click();}});d.showModal();return d;}

// ---------------------------------------------------------------- the shared design and its changes
// What is shared is every page at once: each layer carries its page, and which page someone looks at stays theirs.
const LOCAL=['layers','background','pages','page'];
function fold(s){const c={};for(const k of Object.keys(s))if(!LOCAL.includes(k))c[k]=s[k];let pages;
 if(Array.isArray(s.pages)&&s.pages.length){pages=s.pages.map((p,i)=>i===(s.page||0)?{...p,background:s.background,layers:s.layers}:p);c.singlePage=false;}
 else{pages=[{id:'main',name:'Page 1',background:s.background,layers:s.layers}];c.singlePage=true;}
 c.pagesMeta=pages.map(p=>{const m={};for(const k of Object.keys(p))if(k!=='layers')m[k]=p[k];return m;});
 c.layers=[];for(const p of pages)for(const l of p.layers||[])c.layers.push({...l,id:p.id+':'+l.id,_pg:p.id,_id:l.id});return c;}
function unfold(c,page){const s={};for(const k of Object.keys(c))if(!['layers','pagesMeta','singlePage'].includes(k))s[k]=c[k];
 const strip=l=>{const o={...l};o.id=o._id;delete o._id;delete o._pg;return o;};
 const pages=(c.pagesMeta||[]).map(m=>({...m,layers:(c.layers||[]).filter(l=>l._pg===m.id).map(strip)}));
 if(!pages.length)pages.push({id:'main',name:'Page 1',background:{mode:'solid',color:'#ffffff'},layers:[]});
 if(c.singlePage)return {...s,background:pages[0].background,layers:pages[0].layers};
 const i=Math.max(0,Math.min(pages.length-1,page||0));return {...s,pages,page:i,background:pages[i].background,layers:pages[i].layers};}
const here_=()=>fold(clone(E.state()));
let T=null; // {doc,title,owner,role,seq,shadow,members,approval,links,presence,comments,ctrl,stopped,applying,readOnlyWarned,status}
function diff(a,b){const ops=[],am=new Map(a.layers.map(l=>[l.id,l])),bm=new Map(b.layers.map(l=>[l.id,l]));
 for(const [id,l] of bm){const o=am.get(id);if(!o||J(o)!==J(l))ops.push({k:'layer',id,v:l});}
 for(const id of am.keys())if(!bm.has(id))ops.push({k:'layer',id,v:null});
 const expected=[...a.layers.map(l=>l.id).filter(id=>bm.has(id)),...b.layers.map(l=>l.id).filter(id=>!am.has(id))],now=b.layers.map(l=>l.id);
 if(J(expected)!==J(now))ops.push({k:'order',v:now});
 for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(k!=='layers'&&J(a[k])!==J(b[k]))ops.push({k:'key',name:k,v:b[k]===undefined?null:b[k]});
 return ops;}
function applyOps(p,ops){const m=new Map(p.layers.map(l=>[l.id,l]));let order=p.layers.map(l=>l.id);
 for(const op of ops){if(op.k==='layer'){if(op.v==null){m.delete(op.id);order=order.filter(i=>i!==op.id);}else{if(!m.has(op.id))order.push(op.id);m.set(op.id,op.v);}}
  else if(op.k==='order'){const known=op.v.filter(i=>m.has(i));order=[...known,...order.filter(i=>!known.includes(i)&&m.has(i))];}
  else if(op.v==null)delete p[op.name];else p[op.name]=op.v;}
 p.layers=order.filter(i=>m.has(i)).map(i=>m.get(i));return p;}
function setLocal(next){const page=E.state().page||0;T.applying=true;try{E.replace(unfold(next,page),{undo:false});}catch(e){console.error(e);try{E.replace(unfold(clone(T.shadow),page),{undo:false});}catch(_){}}T.applying=false;}
// Changes from others go onto this screen, except where this person changed something that is not sent yet.
function absorb(res,base){if(!T)return;if(res.role&&res.role!==T.role){T.role=res.role;bar();}
 if('approval' in res&&J(res.approval)!==J(T.approval)){T.approval=res.approval;bar();}
 if(res.presence){T.presence=res.presence;drawTeam();people();}
 if(typeof res.comments==='number'){const k=res.comments+':'+res.commentTotal;if(k!==T.cstamp){const first=T.cstamp===undefined;T.cstamp=k;if(!first||res.comments!==T.openComments)loadComments();}}
 if(res.reset){T.seq=res.seq;T.shadow=res.project;setLocal(clone(res.project));T.shadow=here_();return;}
 const shadow=clone(T.shadow),touched={layers:new Set(),order:false,keys:new Set()};
 for(const b of res.batches||[]){applyOps(shadow,b.ops);for(const op of b.ops){if(op.k==='layer')touched.layers.add(op.id);else if(op.k==='order')touched.order=true;else touched.keys.add(op.name);}}
 T.seq=res.seq;T.shadow=shadow;if(!(res.batches||[]).length)return;
 const cur=here_(),baseM=new Map(base.layers.map(l=>[l.id,l])),curM=new Map(cur.layers.map(l=>[l.id,l])),shM=new Map(shadow.layers.map(l=>[l.id,l]));let changed=false;
 for(const id of touched.layers){if(J(curM.get(id))===J(baseM.get(id))){const v=shM.get(id);if(J(v)!==J(curM.get(id))){v?curM.set(id,v):curM.delete(id);changed=true;}}}
 let order=cur.layers.map(l=>l.id);
 if(J(order)===J(base.layers.map(l=>l.id))&&(touched.order||touched.layers.size)){const next=[...shadow.layers.map(l=>l.id).filter(i=>curM.has(i)),...order.filter(i=>curM.has(i)&&!shM.has(i))];if(J(next)!==J(order)){order=next;changed=true;}}
 order=[...order.filter(i=>curM.has(i)),...[...curM.keys()].filter(i=>!order.includes(i))];
 for(const k of touched.keys)if(J(cur[k])===J(base[k])&&J(cur[k])!==J(shadow[k])){shadow[k]===undefined?delete cur[k]:cur[k]=clone(shadow[k]);changed=true;}
 cur.layers=order.map(i=>curM.get(i));if(changed)setLocal(cur);}
async function loop(){let fails=0;
 while(T&&!T.stopped){const mine=T;const base=here_();let ops=diff(T.shadow,base);
  if(ops.length&&!['edit','owner'].includes(T.role)){if(!T.readOnlyWarned){toast(T.role==='comment'?'You can comment on this design, not change it.':'You can look at this design, not change it.');T.readOnlyWarned=true;}setLocal(clone(T.shadow));ops=[];}
  try{let res;
   if(ops.length){status('saving');res=await post('/team/push',{doc:T.doc,since:T.seq,ops,batch:Math.random().toString(36).slice(2,10)});}
   else{status('live');T.ctrl=new AbortController();res=await post('/team/pull',{doc:T.doc,since:T.seq,wait:20},T.ctrl.signal);T.ctrl=null;}
   if(T!==mine)return;absorb(res,base);fails=0;status('live');}
  catch(e){if(T!==mine)return;T.ctrl=null;if(e.name==='AbortError'){await sleep(160);continue;}
   if(e.status===403||e.status===404){toast(e.message);leave(true);return;}
   fails++;status('offline');await sleep(Math.min(15000,1000*2**Math.min(fails,4)));}}}
function nudge(){if(T&&!T.applying&&T.ctrl)T.ctrl.abort();}

// ---------------------------------------------------------------- joining and leaving
async function join(args){try{const j=await post('/team/open',args);if(T)leave(true);
  T={doc:j.doc,title:j.title,owner:j.owner,role:j.role,seq:j.seq,shadow:clone(j.project),members:j.members,approval:j.approval,links:j.links||[],presence:[],comments:[],openComments:-1};
  T.applying=true;E.replace(unfold(clone(j.project),0),{undo:false,select:null});T.applying=false;T.shadow=here_();
  const u=new URL(location.href);u.searchParams.delete('team');u.searchParams.set('doc',j.doc);history.replaceState(null,'',u);sessionStorage.setItem('studioTeamDoc',j.doc);
  bar();loop();heartbeat();loadComments();toast(`Opened "${j.title}" (${ROLE_NAME[j.role].toLowerCase()}). Changes are shared live.`);return true;}
 catch(e){toast(e.message);return false;}}
function leave(quiet){if(!T)return;T.stopped=true;T.ctrl?.abort();clearInterval(T.beat);T=null;sessionStorage.removeItem('studioTeamDoc');const u=new URL(location.href);u.searchParams.delete('doc');u.searchParams.delete('team');history.replaceState(null,'',u);bar();drawTeam();$('teamDrawer')?.remove();if(!quiet)toast('You left the shared design. What is on the canvas is now your own copy.');}
async function share(){try{const j=await post('/team/create',{project:here_(),title:E.state().name});await join({doc:j.doc});shareDialog();}catch(e){toast(e.message);}}

// ---------------------------------------------------------------- who is here
let lastCursor=0,cursor=null;
function heartbeat(){const beat=async()=>{if(!T)return;try{const r=await post('/team/here',{doc:T.doc,cursor,selected:E.selected()?[E.selected()]:[],page:E.state().page||0});if(T){T.presence=r.presence;drawTeam();people();}}catch(_){}};beat();T.beat=setInterval(beat,2000);T.sendNow=beat;}
function svgEl(){return doc.querySelector('#canvasMount svg');}
function toCanvas(e){const s=svgEl();if(!s)return null;const m=s.getScreenCTM();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return {x:p.x,y:p.y};}
doc.addEventListener('pointermove',e=>{if(!T||!e.target.closest?.('#canvasMount'))return;cursor=toCanvas(e);const now=performance.now();if(now-lastCursor>200){lastCursor=now;T.sendNow?.();}},{passive:true});
function people(){const box=$('teamPeople');if(!box)return;const list=T?T.presence:[];box.innerHTML=list.map(p=>`<span class="team-face" style="--c:${esc(p.colour)}" title="${esc(p.name)} is here">${esc((p.name||'?')[0].toUpperCase())}</span>`).join('');box.hidden=!list.length;}
function drawTeam(){const s=svgEl();if(!s)return;s.querySelector('g.team-overlay')?.remove();if(!T)return;const NS='http://www.w3.org/2000/svg',g=doc.createElementNS(NS,'g');g.setAttribute('class','team-overlay');
 const size=C.canvasSize(E.state()),k=size.width/Math.max(1,s.getBoundingClientRect().width),page=E.state().page||0;let h='';
 for(const p of T.presence){if((p.page||0)!==page)continue;for(const id of p.selected||[]){const l=E.state().layers.find(x=>x.id===id);if(!l)continue;const b=O.bounds(l);h+=`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${esc(p.colour)}" stroke-width="${2*k}" stroke-dasharray="${6*k} ${4*k}"/>`;}
  if(p.cursor){const {x,y}=p.cursor;h+=`<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0l0 16 4.5-4 3.2 7 2.6-1.2-3.2-6.8 6-.4z" fill="${esc(p.colour)}" stroke="#fff" stroke-width="1"/><rect x="14" y="16" rx="4" height="18" width="${8+7*Math.min(18,(p.name||'').length)}" fill="${esc(p.colour)}"/><text x="18" y="29" font-size="11" font-family="Inter,system-ui,sans-serif" fill="#fff">${esc((p.name||'').slice(0,18))}</text></g>`;}}
 let n=0;for(const c of T.comments){if(c.parent||c.x==null)continue;n++;if(c.resolved||(c.page||0)!==page)continue;h+=`<g class="team-pin" data-c="${esc(c.id)}" transform="translate(${c.x} ${c.y}) scale(${k})" style="cursor:pointer"><path d="M0 0c-9 0-15-6-15-14s6-14 15-14 15 6 15 14-6 14-15 14z" transform="translate(0 -2)" fill="#ffd23f" stroke="#161618" stroke-width="1.5"/><text x="0" y="-11" text-anchor="middle" font-size="12" font-weight="700" font-family="Inter,system-ui,sans-serif" fill="#161618">${n}</text></g>`;}
 if(pendingPin)h+=`<circle cx="${pendingPin.x}" cy="${pendingPin.y}" r="${9*k}" fill="#ffd23f" stroke="#161618" stroke-width="${1.5*k}"/>`;
 g.innerHTML=h;s.append(g);}
const hooks=window.StudioEditorHooks||{},before=hooks.afterCanvas;window.StudioEditorHooks={...hooks,afterCanvas(){before?.call(hooks);drawTeam();nudge();}};

// ---------------------------------------------------------------- comments
let commentMode=false,pendingPin=null;
async function loadComments(){if(!T)return;try{const j=await post('/team/comments',{doc:T.doc});if(!T)return;T.comments=j.comments;T.openComments=j.comments.filter(c=>!c.parent&&!c.resolved).length;drawTeam();bar();renderDrawer();}catch(_){}}
doc.addEventListener('pointerdown',e=>{if(!T)return;const pin=e.target.closest?.('.team-pin');if(pin){e.stopPropagation();e.preventDefault();openDrawer(pin.dataset.c);return;}
 if(!commentMode||!e.target.closest?.('#canvasMount'))return;e.stopPropagation();e.preventDefault();const p=toCanvas(e);if(!p)return;pendingPin=p;commentMode=false;doc.body.classList.remove('team-commenting');drawTeam();openDrawer(null,true);},true);
function startComment(){if(!T)return;if(!['comment','edit','owner'].includes(T.role)){toast('You can only look at this design.');return;}commentMode=true;doc.body.classList.add('team-commenting');toast('Click the place on the design you want to comment on. Esc cancels.');}
doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&commentMode){commentMode=false;pendingPin=null;doc.body.classList.remove('team-commenting');drawTeam();}
 if(T&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='c'&&!e.target.closest('input,textarea,select,[contenteditable]')&&!E.busy()){startComment();e.preventDefault();}});
function mentionChips(box,ta){const list=(T?.members||[]).filter(m=>m.email!==me?.email);if(!list.length)return'';return `<div class="team-mentions"><span>Mention</span>${list.map(m=>`<button type="button" data-m="${esc(m.email.split('@')[0])}">@${esc(m.email.split('@')[0])}</button>`).join('')}</div>`;}
function wireMentions(root){root.querySelectorAll('.team-mentions').forEach(row=>{row.onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;const ta=row.parentElement.querySelector('textarea');ta.setRangeText('@'+b.dataset.m+' ',ta.selectionStart,ta.selectionEnd,'end');ta.focus();};});}
function openDrawer(focus,compose){if(!T)return;let d=$('teamDrawer');if(!d){d=doc.createElement('aside');d.id='teamDrawer';d.className='team-drawer';d.setAttribute('aria-label','Comments');doc.body.append(d);}d.dataset.focus=focus||'';d.dataset.compose=compose?'1':'';renderDrawer();if(compose)setTimeout(()=>d.querySelector('.team-new textarea')?.focus(),30);}
function renderDrawer(){const d=$('teamDrawer');if(!d||!T)return;const tops=T.comments.filter(c=>!c.parent),replies=id=>T.comments.filter(c=>c.parent===id),can=['comment','edit','owner'].includes(T.role);let n=0;
 const showResolved=d.dataset.resolved==='1';
 d.innerHTML=`<header><h2>Comments</h2><button type="button" class="ed-x" data-a="close" aria-label="Close comments">×</button></header>
 ${can?`<div class="team-actions"><button type="button" data-a="pin" class="primary">Add comment</button><label><input type="checkbox" data-a="resolved" ${showResolved?'checked':''}> Show resolved</label></div>`:''}
 ${d.dataset.compose&&pendingPin?`<div class="team-new"><p class="ed-hint">New comment on the pinned spot.</p><textarea rows="3" maxlength="4000" placeholder="Write a comment. Type @ and a name to mention someone."></textarea>${mentionChips()}<div class="team-row"><button type="button" class="primary" data-a="send">Comment</button><button type="button" data-a="cancel">Cancel</button></div></div>`:''}
 <div class="team-threads">${tops.map(c=>{n++;if(c.resolved&&!showResolved)return'';return `<article class="team-thread${c.resolved?' resolved':''}${d.dataset.focus===c.id?' focus':''}" data-c="${esc(c.id)}"><div class="team-meta"><b class="team-num">${c.x!=null?n:'·'}</b><span>${esc(c.name||c.author)}</span><time>${esc(when(c.created))}</time></div><p>${esc(c.body).replace(/@([\w.+-]+)/g,'<mark>@$1</mark>')}</p>
  ${replies(c.id).map(r=>`<div class="team-reply"><div class="team-meta"><span>${esc(r.name||r.author)}</span><time>${esc(when(r.created))}</time></div><p>${esc(r.body).replace(/@([\w.+-]+)/g,'<mark>@$1</mark>')}</p></div>`).join('')}
  ${can?`<details class="team-reply-box"><summary>Reply</summary><textarea rows="2" maxlength="4000"></textarea>${mentionChips()}<div class="team-row"><button type="button" class="primary" data-a="reply">Reply</button></div></details><div class="team-row"><button type="button" data-a="${c.resolved?'reopen':'resolve'}">${c.resolved?'Open again':'Resolve'}</button>${c.author===me?.email||T.role==='owner'?'<button type="button" data-a="delete">Delete</button>':''}</div>`:''}</article>`;}).join('')||'<p class="ed-hint">No comments yet.</p>'}</div>`;
 wireMentions(d);d.querySelector('.team-thread.focus')?.scrollIntoView({block:'nearest'});
 d.onclick=async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,th=b.closest('.team-thread'),id=th?.dataset.c;
  try{if(a==='close'){d.remove();pendingPin=null;drawTeam();}
   else if(a==='pin')startComment();
   else if(a==='resolved'){d.dataset.resolved=b.checked?'1':'';renderDrawer();}
   else if(a==='cancel'){pendingPin=null;d.dataset.compose='';drawTeam();renderDrawer();}
   else if(a==='send'){const body=d.querySelector('.team-new textarea').value.trim();if(!body){toast('Write the comment first.');return;}const sel=E.selected();const r=await post('/team/comment',{doc:T.doc,body,x:pendingPin.x,y:pendingPin.y,page:E.state().page||0,layer:sel||null});T.comments=r.comments;pendingPin=null;d.dataset.compose='';d.dataset.focus=r.id;drawTeam();renderDrawer();bar();if(r.mentions.length)toast('Mentioned '+r.mentions.join(', ')+'. They see it in their inbox.');}
   else if(a==='reply'){const body=th.querySelector('.team-reply-box textarea').value.trim();if(!body)return;const r=await post('/team/comment',{doc:T.doc,body,parent:id});T.comments=r.comments;d.dataset.focus=id;renderDrawer();}
   else if(a==='resolve'||a==='reopen'){const r=await post('/team/resolve',{doc:T.doc,id,resolved:a==='resolve'});T.comments=r.comments;drawTeam();renderDrawer();bar();}
   else if(a==='delete'){const r=await post('/team/uncomment',{doc:T.doc,id});T.comments=r.comments;drawTeam();renderDrawer();bar();}}
  catch(err){toast(err.message);}};
 d.onchange=e=>{if(e.target.dataset.a==='resolved'){d.dataset.resolved=e.target.checked?'1':'';renderDrawer();}};}

// ---------------------------------------------------------------- the Share dialog
async function shareDialog(){if(!T){let lists={mine:[],shared:[]};try{lists=await post('/team/list');}catch(_){}
  const row=x=>`<li><button type="button" data-open="${esc(x.doc)}"><b>${esc(x.title)}</b><small>${x.role==='owner'?'Yours':'From '+esc(x.owner)} · ${esc(ROLE_NAME[x.role])}${x.approval?' · '+esc({pending:'waiting for approval',approved:'approved',changes:'changes asked',cancelled:'approval cancelled'}[x.approval]||x.approval):''}</small></button></li>`;
  const d=dialog('Share and work together',`<p class="ed-hint">Share this design to edit it together live, leave comments and ask for approval. Everyone needs a Studio account.</p><div class="team-row"><button type="button" class="primary" data-a="start">Share this design</button></div>
   ${lists.mine.length?`<h3>Your shared designs</h3><ul class="team-docs">${lists.mine.map(row).join('')}</ul>`:''}${lists.shared.length?`<h3>Shared with you</h3><ul class="team-docs">${lists.shared.map(row).join('')}</ul>`:''}`);
  d.querySelector('[data-a=start]').onclick=()=>{d.close();share();};d.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{d.close();join({doc:b.dataset.open});});return;}
 const owner=T.role==='owner',canEdit=['edit','owner'].includes(T.role);
 if(owner){try{T.links=(await post('/team/links',{doc:T.doc})).links;}catch(_){}}
 try{const m=await post('/team/members',{doc:T.doc});T.members=m.members;T.approval=m.approval;}catch(_){}
 const linkUrl=t=>{const u=new URL(location.href);u.search='';u.searchParams.set('team',t);return u.toString();};
 const ap=T.approval,mineToAnswer=ap&&ap.status==='pending'&&me&&ap.approvers.includes(me.email)&&!ap.answers?.[me.email];
 const d=dialog(`Share "${T.title}"`,`
  ${owner?`<section><h3>Invite people</h3><div class="team-row"><input type="email" name="email" placeholder="name@company.com" aria-label="Email"><select name="role" aria-label="Role"><option value="edit">Can edit</option><option value="comment">Can comment</option><option value="view">Can view</option></select><button type="button" class="primary" data-a="invite">Invite</button></div><p class="ed-hint">They see the design under Share the next time they sign in.</p></section>`:''}
  <section><h3>People</h3><ul class="team-members">${T.members.map(m=>`<li><span class="team-face" style="--c:${esc((T.presence.find(p=>p.email===m.email)||{}).colour||'#888')}">${esc(m.email[0].toUpperCase())}</span><span>${esc(m.email)}${me&&m.email===me.email?' (you)':''}</span><small>${esc(ROLE_NAME[m.role])}</small>${owner&&m.role!=='owner'?`<button type="button" data-rm="${esc(m.email)}" aria-label="Remove ${esc(m.email)}">Remove</button>`:''}</li>`).join('')}</ul></section>
  ${owner?`<section><h3>Links</h3><p class="ed-hint">Anyone with a Studio account and the link joins with the link's role. Switch a link off to stop new people joining with it.</p><ul class="team-links">${T.links.map(l=>`<li><small>${esc(ROLE_NAME[l.role])}</small><input readonly value="${esc(linkUrl(l.token))}" aria-label="Link"><button type="button" data-copy="${esc(linkUrl(l.token))}">Copy</button><button type="button" data-off="${esc(l.token)}">Switch off</button></li>`).join('')||'<li class="ed-hint">No links yet.</li>'}</ul><div class="team-row"><span>New link that lets people</span><button type="button" data-link="view">view</button><button type="button" data-link="comment">comment</button><button type="button" data-link="edit">edit</button></div></section>`:''}
  <section><h3>Approval</h3>${ap&&ap.status!=='cancelled'?`<p class="team-status ${esc(ap.status)}">${esc({pending:'Waiting for approval',approved:'Approved',changes:'Changes asked for'}[ap.status]||ap.status)}</p><ul class="team-answers">${ap.approvers.map(a=>`<li>${esc(a)}: ${esc(({approve:'approved',changes:'asked for changes'})[ap.answers?.[a]?.answer]||'not answered yet')}${ap.answers?.[a]?.note?` · "${esc(ap.answers[a].note)}"`:''}</li>`).join('')}</ul>`:'<p class="ed-hint">Nobody has been asked to approve this design.</p>'}
   ${mineToAnswer?`<div class="team-row"><input name="anote" placeholder="Note (optional)" aria-label="Note"><button type="button" class="primary" data-ap="approve">Approve</button><button type="button" data-ap="changes">Ask for changes</button></div>`:''}
   ${canEdit?`<details><summary>${ap&&ap.status!=='cancelled'?'Ask again':'Ask for approval'}</summary><div class="team-approvers">${T.members.filter(m=>!me||m.email!==me.email).map(m=>`<label><input type="checkbox" name="appr" value="${esc(m.email)}"> ${esc(m.email)}</label>`).join('')||'<p class="ed-hint">Invite the people who approve first.</p>'}</div><div class="team-row"><input name="rnote" placeholder="What should they check?" aria-label="Note"><button type="button" data-ap="request">Send request</button></div>${ap&&ap.status==='pending'?'<button type="button" data-ap="cancel">Cancel the request</button>':''}</details>`:''}</section>
  <footer><button type="button" data-a="leave">Leave shared design</button>${owner?'<button type="button" data-a="delete">Delete shared design</button>':''}</footer>`,{wide:true});
 d.onclick=async e=>{const b=e.target.closest('button');if(!b||b.classList.contains('ed-x'))return;
  try{if(b.dataset.a==='invite'){const email=d.querySelector('[name=email]').value.trim();if(!email){toast('Type an email address.');return;}await post('/team/invite',{doc:T.doc,email,role:d.querySelector('[name=role]').value});toast('Invited '+email+'.');d.close();shareDialog();}
   else if(b.dataset.rm){await post('/team/remove',{doc:T.doc,email:b.dataset.rm});d.close();shareDialog();}
   else if(b.dataset.copy){await navigator.clipboard.writeText(b.dataset.copy).catch(()=>{});toast('Link copied. Treat it like a key: anyone with an account and the link can join.');}
   else if(b.dataset.off){await post('/team/unlink',{doc:T.doc,token:b.dataset.off});toast('Link switched off.');d.close();shareDialog();}
   else if(b.dataset.link){const j=await post('/team/link',{doc:T.doc,role:b.dataset.link});await navigator.clipboard.writeText(linkUrl(j.token)).catch(()=>{});toast('Link made and copied.');d.close();shareDialog();}
   else if(b.dataset.ap){const action=b.dataset.ap,body={doc:T.doc,action};if(action==='request'){body.approvers=[...d.querySelectorAll('[name=appr]:checked')].map(x=>x.value);body.note=d.querySelector('[name=rnote]').value;}else body.note=d.querySelector('[name=anote]')?.value||'';
    const j=await post('/team/approval',body);T.approval=j.approval;toast({request:'Approval asked for.',approve:'Approved.',changes:'Changes asked for.',cancel:'Request cancelled.'}[action]);d.close();shareDialog();bar();}
   else if(b.dataset.a==='leave'){d.close();leave();}
   else if(b.dataset.a==='delete'){if(!confirmInline(b,'Delete for everyone?'))return;await post('/team/delete',{doc:T.doc});d.close();leave(true);toast('The shared design was deleted. Your canvas keeps a copy.');}}
  catch(err){toast(err.message);}};}
function confirmInline(b,text){if(b.dataset.sure)return true;b.dataset.sure='1';b.textContent=text;b.classList.add('danger');setTimeout(()=>{delete b.dataset.sure;},4000);return false;}

// ---------------------------------------------------------------- inbox
async function inboxPanel(){let items=[];try{items=(await post('/team/inbox')).items;}catch(e){toast(e.message);return;}
 const d=dialog('Inbox',items.length?`<ul class="team-inbox">${items.map((i,k)=>`<li><button type="button" data-k="${k}"><b>${i.kind==='approval'?'Approval asked for':'Mentioned you'}</b><span>${esc(i.title)} · ${esc(i.from)} · ${esc(when(i.at))}</span>${i.text?`<small>${esc(i.text)}</small>`:''}</button></li>`).join('')}</ul>`:'<p class="ed-hint">Nothing waiting for you.</p>');
 d.onclick=async e=>{const b=e.target.closest('[data-k]');if(!b)return;const i=items[+b.dataset.k];d.close();if(!T||T.doc!==i.doc){if(!await join({doc:i.doc}))return;}if(i.kind==='mention'){await loadComments();openDrawer(i.comment);}else shareDialog();};
 const n=$('teamInboxCount');if(n){n.textContent='';n.hidden=true;}}
async function inboxCount(){if(window.StudioAccount&&!window.StudioAccount.token())return;try{const j=await post('/team/inbox');const n=$('teamInboxCount');if(n){n.textContent=j.items.length>9?'9+':String(j.items.length);n.hidden=!j.items.length;}}catch(_){}}

// ---------------------------------------------------------------- calendar (plans only)
async function preview(){try{const st=E.state(),s=C.canvasSize(st),im=await window.StudioFonts.image(C.svg(st));const c=doc.createElement('canvas'),k=320/Math.max(s.width,s.height);c.width=Math.round(s.width*k);c.height=Math.round(s.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8);}catch(_){return null;}}
function localIso(v){const d=new Date(v);if(isNaN(d))return null;const off=-d.getTimezoneOffset(),sign=off>=0?'+':'-',p=n=>String(Math.floor(Math.abs(n))).padStart(2,'0');return `${v.length===16?v+':00':v}${sign}${p(off/60)}:${p(off%60)}`;}
const CHANNELS=[['instagram','Instagram'],['facebook','Facebook'],['linkedin','LinkedIn'],['x','X'],['youtube','YouTube'],['threads','Threads'],['pinterest','Pinterest'],['tiktok','TikTok']];
async function calendar(month){const now=new Date(),view=month||new Date(now.getFullYear(),now.getMonth(),1);let list=[];try{list=(await post('/team/schedules')).schedule;}catch(e){toast(e.message);}
 const start=new Date(view),first=(start.getDay()+6)%7,days=new Date(view.getFullYear(),view.getMonth()+1,0).getDate();let cells='';
 for(let i=0;i<first;i++)cells+='<div class="team-day empty"></div>';
 for(let day=1;day<=days;day++){const date=new Date(view.getFullYear(),view.getMonth(),day),items=list.filter(x=>{const t=new Date(x.at);return t.getFullYear()===date.getFullYear()&&t.getMonth()===date.getMonth()&&t.getDate()===day;});
  cells+=`<div class="team-day${date.toDateString()===now.toDateString()?' today':''}"><span>${day}</span>${items.map(x=>`<button type="button" class="team-plan ${esc(x.status)}" data-id="${esc(x.id)}" title="${esc(x.title)}">${x.preview?`<img src="${esc(x.preview)}" alt="">`:''}<small>${esc(new Date(x.at).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}))} ${esc(x.title)}</small></button>`).join('')}</div>`;}
 const label=view.toLocaleDateString(undefined,{month:'long',year:'numeric'}),dt=new Date(Date.now()+864e5);dt.setMinutes(0,0,0);const dv=new Date(dt.getTime()-dt.getTimezoneOffset()*6e4).toISOString().slice(0,16);
 const d=dialog('Post calendar',`<p class="team-banner">Planned only: the Studio does not post anything. When the time comes, post it with your posting tool and mark it as posted here.</p>
  <div class="team-cal-head"><button type="button" data-m="-1" aria-label="Previous month">‹</button><b>${esc(label)}</b><button type="button" data-m="1" aria-label="Next month">›</button></div>
  <div class="team-cal">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<div class="team-dow">${x}</div>`).join('')}${cells}</div>
  <details class="team-add" open><summary>Plan this design</summary><div class="team-grid2"><label>Title <input name="title" value="${esc(E.state().name||'Post')}"></label><label>When <input type="datetime-local" name="at" value="${dv}"></label></div>
  <fieldset class="team-channels"><legend>Channels</legend>${CHANNELS.map(([v,n],i)=>`<label><input type="checkbox" name="ch" value="${v}" ${i===0?'checked':''}> ${n}</label>`).join('')}</fieldset>
  <label class="ed-wide">Caption <textarea name="caption" rows="3" maxlength="5000"></textarea></label><div class="team-row"><button type="button" class="primary" data-a="plan">Add to calendar</button></div></details>`,{wide:true});
 d.onclick=async e=>{const b=e.target.closest('button');if(!b||b.classList.contains('ed-x'))return;
  try{if(b.dataset.m){d.close();calendar(new Date(view.getFullYear(),view.getMonth()+ +b.dataset.m,1));}
   else if(b.dataset.a==='plan'){const at=localIso(d.querySelector('[name=at]').value);if(!at){toast('Choose the date and time.');return;}const channels=[...d.querySelectorAll('[name=ch]:checked')].map(x=>x.value);
    const j=await post('/team/schedule',{at,title:d.querySelector('[name=title]').value,caption:d.querySelector('[name=caption]').value,channels,doc:T?.doc||null,preview:await preview()});toast(j.note);d.close();calendar(view);}
   else if(b.dataset.id){const x=list.find(i=>i.id===b.dataset.id);const p=dialog(x.title,`${x.preview?`<img class="team-plan-big" src="${esc(x.preview)}" alt="">`:''}<p><b>${esc(new Date(x.at).toLocaleString())}</b> · ${esc(x.channels.join(', '))} · ${esc({planned:'planned',posted:'posted',skipped:'skipped'}[x.status])}</p>${x.caption?`<p class="team-caption">${esc(x.caption)}</p>`:''}<footer><button type="button" data-s="posted">Mark as posted</button><button type="button" data-s="skipped">Skip</button><button type="button" data-s="planned">Back to planned</button><button type="button" data-s="remove">Remove</button>${x.doc?'<button type="button" data-s="open">Open the design</button>':''}</footer>`);
    p.onclick=async ev=>{const s=ev.target.closest('[data-s]')?.dataset.s;if(!s)return;try{if(s==='remove')await post('/team/unschedule',{id:x.id});else if(s==='open'){p.close();d.close();join({doc:x.doc});return;}else await post('/team/mark',{id:x.id,status:s});p.close();d.close();calendar(view);}catch(err){toast(err.message);}};}}
  catch(err){toast(err.message);}};}

// ---------------------------------------------------------------- top bar
function status(s){if(T)T.status=s;const el=$('teamStatus');if(el){el.dataset.s=s;el.textContent={live:'Live',saving:'Saving…',offline:'Reconnecting…'}[s]||'';}}
function bar(){const top=doc.querySelector('.top-actions'),posts=$('postsButton');if(!top||!posts)return;
 if(!$('teamShare')){const w=doc.createElement('div');w.className='team-bar';w.innerHTML=`<span id="teamStatus" class="team-live" hidden></span><span id="teamPeople" class="team-people" hidden></span><button type="button" id="teamComments" hidden title="Comments (C)">${icon('M4 5h16v11H9l-5 4z')}<span>Comments</span><b id="teamCommentCount"></b></button><button type="button" id="teamInbox" title="Mentions and approvals" aria-label="Inbox">${icon('M4 13h4l2 3h4l2-3h4M5 5h14l1 8v6H4v-6z')}<b id="teamInboxCount" hidden></b></button><button type="button" id="teamShare">${icon('M16 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10.6 13.5l2.8 1.8M13.4 6.7l-2.8 1.8')}<span>Share</span></button>`;top.insertBefore(w,posts);
  $('teamShare').onclick=shareDialog;$('teamInbox').onclick=inboxPanel;$('teamComments').onclick=()=>{$('teamDrawer')?$('teamDrawer').remove():openDrawer();};}
 const on=!!T;$('teamComments').hidden=!on;$('teamStatus').hidden=!on;$('teamShare').querySelector('span').textContent=on?(T.approval?.status==='approved'?'Shared · approved':'Shared'):'Share';$('teamShare').classList.toggle('on',on);
 const n=on?T.comments.filter(c=>!c.parent&&!c.resolved).length:0;$('teamCommentCount').textContent=n?String(n):'';if(!on)people();}
function menus(){const file=$('fileMenu')?.querySelector('.menu-panel');if(file&&!$('teamCalendar')){const b=doc.createElement('button');b.type='button';b.id='teamCalendar';b.innerHTML=icon('M4 6h16v14H4zM4 10h16M9 3v5M15 3v5')+'<span>Post calendar</span>';b.onclick=()=>{b.closest('details')?.removeAttribute('open');calendar();};file.insertBefore(b,file.querySelector('hr'));}}

function start(){bar();menus();inboxCount();setInterval(inboxCount,60000);const u=new URL(location.href),token=u.searchParams.get('team'),docId=u.searchParams.get('doc')||sessionStorage.getItem('studioTeamDoc');if(token)join({token});else if(docId)join({doc:docId});}
window.StudioTeam={share,join,leave,open:shareDialog,comments:()=>openDrawer(),comment:startComment,calendar,inbox:inboxPanel,state:()=>T&&{doc:T.doc,role:T.role,seq:T.seq,presence:T.presence,comments:T.comments,approval:T.approval,status:T.status},_diff:diff,_apply:applyOps,_fold:fold,_unfold:unfold};
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>setTimeout(start,600));else setTimeout(start,600);
})();
