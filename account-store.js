/* Keeps each account's work apart in this browser. Load it before anything that reads localStorage.
 * The Studio's own keys get the account's suffix, so a brand never opens another brand's poster or video.
 * The DOOM admin has no suffix: work saved before brand accounts existed stays where it was.
 */
(()=>{'use strict';
const OWN=new Set(['doom-studio-project','doom-studio-brand','doom-studio-brand-hidden','doom-studio-analyzed-assets','doom-video-project','doom-studio-atmospheres']);
const suffixOf=u=>!u||u.role==='admin'?'':u.brand?'@brand-'+u.brand.id:'@user-'+(u.id??u.email);
let user=null;try{user=JSON.parse(localStorage.getItem('doom_auth_user')||'null');}catch(_){}
const suffix=suffixOf(user); // fixed for this page load: a different account needs a reload
for(const name of ['getItem','setItem','removeItem']){
 const original=Storage.prototype[name];
 Storage.prototype[name]=function(key,...rest){return original.call(this,suffix&&this===window.localStorage&&OWN.has(String(key))?key+suffix:key,...rest);};
}
const token=()=>{try{return localStorage.getItem('doom_auth_token')||'';}catch(_){return '';}};
// Opened as a file, the page gets no cookie from the Studio server: send the sign-in along, to that server only.
if(location.protocol==='file:'){const plain=window.fetch.bind(window);
 window.fetch=(url,o={})=>typeof url==='string'&&url.startsWith('http://127.0.0.1:8770/api/')&&token()?plain(url,{...o,headers:{Authorization:'Bearer '+token(),...o.headers}}):plain(url,o);}
/** The video page has no sign-in of its own: it sends people to the Studio's one sign-in, which sends them back. */
const signIn=()=>{try{localStorage.removeItem('doom_auth_token');}catch(_){}const q=new URLSearchParams(location.search);q.set('next','video');location.replace('index.html?'+q);};
/** Where to go after signing in: the video page when it asked, otherwise null to stay. */
const next=()=>{const q=new URLSearchParams(location.search);if(q.get('next')!=='video')return null;q.delete('next');return 'video.html'+(String(q)?'?'+q:'');};
async function signOut(){const headers=window.StudioAccount.headers();try{await fetch('/api/auth/logout',{method:'POST',headers});}catch(_){}try{localStorage.removeItem('doom_auth_token');localStorage.removeItem('doom_auth_user');}catch(_){}}
// Signing in or out in one tab counts for every open Studio tab.
window.addEventListener('storage',e=>{if(e.key==='doom_auth_token')location.reload();});
/** The Studio asks "Continue as …?" when it is opened, and not again in this tab until the account changes. */
const who=u=>u?u.email+' '+(u.brand?.id||''):'';
const asked=u=>{try{return sessionStorage.getItem('doom_continue')===who(u);}catch(_){return false;}};
const goOn=u=>{try{sessionStorage.setItem('doom_continue',who(u));}catch(_){}};
window.StudioAccount={asked,goOn,signIn,next,signOut,suffix,suffixOf,token,headers:()=>token()?{Authorization:'Bearer '+token()}:{},dbName:name=>name+suffix,
 /** The user without the brand's answers and logo, which are too big for localStorage and come fresh from the server. */
 remember(u){try{localStorage.setItem('doom_auth_user',JSON.stringify(u.brand?{...u,brand:{id:u.brand.id,name:u.brand.name}}:u));}catch(_){}}};
})();
