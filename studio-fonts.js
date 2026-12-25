/* Keeps exports in the same fonts as the canvas.
 * A poster turned into a picture is an SVG loaded as an image, and that cannot see the page's web fonts:
 * any font not installed on the computer was silently replaced. Here the fonts a poster uses travel inside the SVG.
 */
(()=>{'use strict';
// Fonts that travel inside an SVG people download. For a Windows font the file holds its open stand-in, used only where the real one is missing.
const OPEN=['Montserrat','Inter','Poppins','Playfair Display','Cinzel','Caveat','Dancing Script','Anton','Archivo Black','Gelasio','Inconsolata','Impact','Arial Black','Georgia','Consolas'];
const files=new Map(),installed=new Map(),has=names=>{if(!installed.has(names))installed.set(names,new FontFace('probe',names).load().then(()=>true,()=>false));return installed.get(names);},unquote=s=>s.replace(/&(?:quot|apos|#0?39|#34);|["']/g,'').trim(),weight=v=>({normal:400,bold:700}[v]||+v||400);
const dataUrl=async url=>{const r=await fetch(url);if(!r.ok)throw Error('Could not load '+url);const b=await r.blob();return new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b);});};
function rules(){const out=[];for(const sheet of document.styleSheets){let list;try{list=sheet.cssRules;}catch(_){continue;}for(const r of list||[])if(r.type===CSSRule.FONT_FACE_RULE)out.push({style:r.style,base:sheet.href||document.baseURI});}return out;}
function used(svg){const found=new Map();for(const [tag] of svg.matchAll(/<(?:text|tspan|g)\b[^>]*\bfont-family=[^>]*>/g)){const at=n=>new RegExp('\\b'+n+'="([^"]*)"').exec(tag)?.[1];const family=unquote((at('font-family')||'').split(',')[0]),w=weight(at('font-weight')),style=at('font-style')==='italic'?'italic':'normal';if(family)found.set(family+w+style,{family,w,style});}return[...found.values()];}
async function css(svg,openOnly){
 const faces=rules(),want=new Map();
 for(const {family,w,style} of used(svg)){if(openOnly&&!OPEN.includes(family))continue;
  const miss=({style:s})=>{const [a,b=a]=(s.getPropertyValue('font-weight')||'400').split(/\s+/).map(weight);return((s.getPropertyValue('font-style')||'normal')===style?0:2000)+(w<a?a-w:w>b?w-b:0);};
  const best=faces.filter(f=>unquote(f.style.getPropertyValue('font-family'))===family).sort((a,b)=>miss(a)-miss(b))[0];if(best)want.set(best.style,{family,...best});}
 const blocks=await Promise.all([...want.values()].map(async({family,style,base})=>{const all=style.getPropertyValue('src'),src=/url\((["']?)(.+?)\1\)/.exec(all)?.[2],names=(all.match(/local\([^)]*\)/g)||[]).join(',').replace(/"/g,"'");if(!src)return '';const look=`font-weight:${style.getPropertyValue('font-weight')||400};font-style:${style.getPropertyValue('font-style')||'normal'}`;if(names&&!openOnly&&await has(names))return `@font-face{font-family:'${family}';src:${names};${look}}`;const url=new URL(src,base).href;if(!files.has(url))files.set(url,dataUrl(url).catch(()=>{files.delete(url);return null;}));const data=await files.get(url);return data?`@font-face{font-family:'${family}';src:${names?names+',':''}url('${data}');${look}}`:'';}));
 return blocks.join('');
}
/** Put the fonts an SVG uses inside it. */
async function embed(svg,{openOnly=false}={}){const style=await css(svg,openOnly);return style?svg.replace(/<svg\b[^>]*>/,m=>m+'<style>'+style+'</style>'):svg;}
/** Load an SVG as a picture, in the right fonts. */
async function image(svg){
 const full=await embed(svg),im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(Error('Could not render the poster.'));im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(full);});
 if(full!==svg){const c=document.createElement('canvas');c.width=c.height=64;c.getContext('2d').drawImage(im,0,0,64,64);await new Promise(r=>setTimeout(r,150));} // embedded fonts are decoded after the first draw
 return im;
}
window.StudioFonts={embed,image};
})();
