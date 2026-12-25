/* Signs the checks in, the way an agent on this computer does: with the key the running Studio made.
   Load it first. DOOM_STUDIO_DATA must name the same folder as for the server. */
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const BASE=new URL(process.env.STUDIO_URL||`http://127.0.0.1:${process.env.DOOM_STUDIO_PORT||8770}`);
let key='';try{key=fs.readFileSync(path.join(process.env.DOOM_STUDIO_DATA||__dirname,'.studio-agent-key'),'ascii').trim();}catch(_){}
if(key){
 const plain=globalThis.fetch;
 globalThis.fetch=(url,o={})=>new URL(url).origin===BASE.origin?plain(url,{...o,headers:{Authorization:'Bearer '+key,...o.headers}}):plain(url,o);
 const launch=chromium.launch.bind(chromium);
 chromium.launch=async(...a)=>{const browser=await launch(...a),context=browser.newContext.bind(browser);
  browser.newContext=async(...o)=>{const c=await context(...o);await c.addCookies([{name:'doom_studio_'+(BASE.port||80),value:key,url:BASE.origin}]);
   await c.addInitScript(([k,origin])=>{if(window===window.top&&location.origin===origin)localStorage.setItem('doom_auth_token',k);},[key,BASE.origin]);return c;};
  browser.newPage=async(...o)=>{const c=await browser.newContext(...o),p=await c.newPage();p.once('close',()=>c.close().catch(()=>{}));return p;};
  return browser;};
}
module.exports={key,BASE:BASE.origin};
