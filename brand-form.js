/* The questions a brand answers once: what it does, what it offers, and where its app or shop is.
 * The answers are drawn live on the closing card beside the form. Used at sign-up and from "Brand details".
 */
(()=>{'use strict';
const $=id=>document.getElementById(id),FIELDS={about:'brandAbout',offers:'brandOffers',hasApp:'brandAppYes',googlePlay:'brandPlay',appStore:'brandStore',website:'brandSite',contact:'brandContact',color:'brandColor',logo:'brandLogo'};
let current=null,logo='',timer=0;
const app=()=>$('brandAppYes').checked?true:$('brandAppNo').checked?false:null;
const link=v=>v.trim()&&!/^https?:\/\//i.test(v.trim())?'https://'+v.trim():v.trim();
function read(){return {about:$('brandAbout').value.trim(),offers:$('brandOffers').value.split('\n').map(s=>s.trim()).filter(Boolean),hasApp:app(),googlePlay:app()?link($('brandPlay').value):'',appStore:app()?link($('brandStore').value):'',website:link($('brandSite').value),contact:$('brandContact').value.trim(),color:$('brandColor').value,logo};}
function error(message='',field=''){const box=$('brandError');box.textContent=message;box.classList.toggle('hidden',!message);for(const id of Object.values(FIELDS))$(id).removeAttribute('aria-invalid');
 const el=$(FIELDS[field]);if(message&&el){el.setAttribute('aria-invalid','true');el.focus();}}
async function preview(){const p=read(),has=p.about||p.offers.length;
 const shown={id:current.id,name:current.name,profile:{...p,about:p.about||'What your brand does, in one line',offers:(p.offers.length?p.offers:has?[]:['What you offer']).slice(0,4)}};
 await StudioBrandCard.draw($('brandCardPreview'),shown);await StudioBrandCard.draw($('brandCardSmall'),shown,540,960);}
function changed(){$('brandAppLinks').hidden=app()!==true;$('brandSiteLabel').textContent=app()?'Website or web app (optional)':'Website';
 $('brandContactHint').textContent=app()===false?'No app? Give a website, phone number or address, so people can find you.':'Optional. Shown to everyone who watches the video.';clearTimeout(timer);timer=setTimeout(preview,150);}
function showLogo(){$('brandLogoName').textContent=logo?'Logo added':'No logo yet';$('brandLogoRemove').hidden=!logo;}
// Logos are shrunk here, so a large file never has to travel with every request.
async function takeLogo(file){if(!file)return;if(!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type))return error('Use a PNG, JPEG, WebP or SVG picture.','logo');if(file.size>10*1024*1024)return error('Choose a logo smaller than 10 MB.','logo');
 const url=URL.createObjectURL(file),im=new Image();im.src=url;
 try{await im.decode();const w=im.naturalWidth||600,h=im.naturalHeight||600,k=Math.min(1,600/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));c.getContext('2d').drawImage(im,0,0,c.width,c.height);logo=c.toDataURL('image/png');error();}
 catch(_){error('This picture could not be opened.','logo');}finally{URL.revokeObjectURL(url);}showLogo();changed();}
/** open({id,name,profile,title,subtitle,submit,back,onSubmit(profile),onBack()}) */
function open(options){const same=current&&current.kind===options.kind&&current.id===options.id&&!options.profile;current=options;
 if(!same){const p=options.profile||{};$('brandDetailsForm').reset();$('brandAbout').value=p.about||'';$('brandOffers').value=(p.offers||[]).join('\n');$('brandPlay').value=p.googlePlay||'';$('brandStore').value=p.appStore||'';$('brandSite').value=p.website||'';$('brandContact').value=p.contact||'';$('brandColor').value=p.color||'#1f5c4d';
  $('brandAppYes').checked=p.hasApp===true;$('brandAppNo').checked=p.hasApp===false;logo=p.logo||'';}
 $('brandDetailsTitle').textContent=options.title;$('brandDetailsSubtitle').textContent=options.subtitle;$('brandSubmit').textContent=options.submit;$('brandBack').textContent=options.back;
 $('authLoginForm').classList.add('hidden');$('continueCard')?.classList.add('hidden');$('brandDetailsCard').classList.remove('hidden');$('authOverlay').classList.add('shows-card');$('authOverlay').scrollTop=0;
 error();showLogo();changed();$('brandAbout').focus();}
function close(){$('brandDetailsCard').classList.add('hidden');$('authOverlay').classList.remove('shows-card');}
$('brandDetailsForm').addEventListener('input',e=>{if(e.target.id==='brandLogo')return;if($('brandError').textContent)error();changed();});
$('brandLogo').onchange=e=>{const f=e.target.files[0];e.target.value='';takeLogo(f);};
$('brandLogoRemove').onclick=()=>{logo='';showLogo();changed();$('brandLogo').focus();};
$('brandBack').onclick=()=>{close();current.onBack();};
$('brandDetailsForm').onsubmit=async e=>{e.preventDefault();const p=read();error();
 if(p.about.length<8)return error('Say in one line what your brand does.','about');
 if(!p.offers.length||p.offers.length>4)return error(p.offers.length?'List at most four, one per line.':'Add at least one product or service.','offers');
 if(p.offers.some(o=>o.length>40))return error('Keep each line under 40 characters.','offers');
 if(p.hasApp===null)return error('Choose whether you have an app.','hasApp');
 if(p.hasApp&&!p.googlePlay&&!p.appStore&&!p.website)return error('Add where people can get the app: Google Play, App Store or your website.','googlePlay');
 if(!p.hasApp&&!p.website&&!p.contact)return error('Add a website, phone number or address, so people can find you.','website');
 const button=$('brandSubmit'),label=button.textContent;button.disabled=true;button.textContent='Saving…';
 try{await current.onSubmit(p);}catch(ex){error(ex.message||'Something went wrong. Try again.',ex.field);}finally{button.disabled=false;button.textContent=label;}};
window.StudioBrandForm={open,close};
})();
