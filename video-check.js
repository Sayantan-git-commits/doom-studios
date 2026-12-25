/* The film check: looks at the whole film the way a careful editor would, before it is rendered.
 * It draws real frames, so what it says is about the picture and not about the settings.
 * Each finding: {level: error | warning | tip, at: second, clip: id, text, fix?}. */
(function(){
'use strict';
const V=()=>window.DoomVideo,K=()=>V().kit,lum=(r,g,b)=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(r)+.7152*f(g)+.0722*f(b);};
const contrast=(a,b)=>{const x=lum(...a),y=lum(...b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const sec=t=>`${t.toFixed(1)} s`,count=(n,one)=>`${n} ${one}${n===1?'':'s'}`;
const pixels=(at,hide)=>V().frameAt(at,{hide,wide:240});
function difference(a,b){let s=0,n=0;for(let i=0;i<a.length;i+=4){s+=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));n++;}return s/n;}
function flat(a){let lo=[255,255,255],hi=[0,0,0];for(let i=0;i<a.length;i+=4)for(let k=0;k<3;k++){const v=a[i+k];if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v;}return Math.max(...hi.map((v,k)=>v-lo[k]))<10;}
/** How strongly a clip stands out from what is behind it: the contrast of its clearest pixels. */
function standsOut(over,under){const all=[];for(let i=0;i<over.length;i+=4){const a=[over[i],over[i+1],over[i+2]],b=[under[i],under[i+1],under[i+2]];if(Math.max(...a.map((v,k)=>Math.abs(v-b[k])))>6)all.push(contrast(a,b));}
 if(all.length<6)return 1;all.sort((x,y)=>y-x);return all[Math.floor(all.length*.12)];}

async function run(tell=()=>{}){const k=K(),P=k.project,W=k.W(),H=k.H(),film=k.total(),out=[],say=(level,at,clip,text,fix)=>out.push({level,at:+Math.max(0,at).toFixed(2),...(clip?{clip}:{}),text,...(fix?{fix}:{})});
 if(!P.clips.length)return {ok:false,seconds:0,findings:[{level:'error',at:0,text:'The film is empty. Add a scene, a template or a clip.'}]};
 const seen=P.clips.filter(c=>!k.off(c.track)),texts=seen.filter(c=>c.kind==='text'),unit=Math.min(W,H)/1080,name=c=>`"${String(k.label(c)).slice(0,40)}"`;
 for(const c of seen)if(c.media&&!k.media.has(c.media))say('error',c.start,c.id,`${name(c)} has lost its file.`,'Upload the file again and put it in the same place.');
 if(out.length)return {ok:false,seconds:+film.toFixed(2),findings:out};

 // words: inside the picture, large enough, long enough on screen, not on top of each other
 const g=document.createElement('canvas').getContext('2d'),box=new Map();
 for(const c of texts){await k.loadFonts(c);const l=StudioVideoText.layout(g,c,W,H),s=c.scale||1,b={l:l.cx-l.bw*s/2,r:l.cx+l.bw*s/2,t:l.cy-l.bh*s/2,b:l.cy+l.bh*s/2};box.set(c.id,b);
  const still=!c.keys&&!c.rot&&!c.path,words=String(c.text||'').split(/\s+/).filter(Boolean).length,small=Math.min(...l.lines.map(x=>x.fs))*s;
  if(still&&(b.l<-2||b.r>W+2||b.t<-2||b.b>H+2))say('error',c.start+c.duration/2,c.id,`${name(c)} runs off the picture.`,'Make it smaller, or its lines shorter.');
  else if(still&&H>W&&b.b>H*.9)say('tip',c.start,c.id,`${name(c)} sits where a phone app shows its own buttons and caption.`,'Move it above the lowest tenth of the picture.');
  if(small<27*unit)say('warning',c.start,c.id,`${name(c)} is very small on a phone.`,`Use a size of at least ${Math.ceil(32*unit)}.`);
  const need=Math.max(.7,words*.28);if(!c.words?.length&&c.duration<need*.85)say('warning',c.start,c.id,`${name(c)} is gone before it can be read: ${count(words,'word')} in ${sec(c.duration)}.`,`Keep it for ${sec(need+.4)}.`);}
 texts.forEach((a,i)=>texts.slice(i+1).forEach(b=>{const from=Math.max(a.start,b.start),to=Math.min(k.end(a),k.end(b));if(to-from<.25)return;const p=box.get(a.id),q=box.get(b.id),w=Math.min(p.r,q.r)-Math.max(p.l,q.l),h=Math.min(p.b,q.b)-Math.max(p.t,q.t);
  if(w>0&&h>0&&w*h>.15*Math.min((p.r-p.l)*(p.b-p.t),(q.r-q.l)*(q.b-q.t)))say('warning',from,b.id,`${name(a)} and ${name(b)} lie on top of each other.`,'Move one, or let the first one end sooner.');}));

 // every clip that draws: does it work, and can it be seen
 const drawn=seen.filter(c=>c.kind!=='audio'&&c.kind!=='adjust'),middle=c=>c.start+c.duration*.5;let done=0;const step=Math.max(.5,film/150),frames=Math.floor(film/step)+1,steps=drawn.length+frames;
 for(const c of drawn){tell('Looking at '+k.label(c),done++/steps);const at=middle(c);let over;
  try{over=await pixels(at);}catch(e){say('error',c.start,c.id,`${name(c)} does not play: ${e.message}`,'Take it out, or correct its code.');return {ok:false,seconds:+film.toFixed(2),findings:out};}
  if(c.kind==='text'||c.kind==='graphic'||c.kind==='composition'&&c.track!=='v1'){const clear=standsOut(over,await pixels(at,c.id));
   if(clear<1.03)say('warning',at,c.id,`${name(c)} cannot be seen in the middle of its time.`,'Something covers it, or it has the colour of what is behind it.');
   else if(c.kind==='text'&&clear<2)say('warning',at,c.id,`${name(c)} is hard to read against what is behind it.`,'Choose a lighter or darker colour, or put a plate behind the words.');}
  if(c.kind==='composition'){const lines=await V().sceneWords(c,at),later=await V().sceneWords(c,Math.min(at+.4,k.end(c)-.02)),fit=Math.min(W/c.width,H/c.height)*(c.scale||1);
   const rest=lines.filter(l=>l.seen>.5&&later.some(m=>m.text===l.text&&Math.abs(m.x-l.x)<1.5&&Math.abs(m.y-l.y)<1.5));
   const lost=rest.filter(l=>l.x<-3||l.y<-3||l.x+l.w>c.width+3||l.y+l.h>c.height+3);if(lost.length)say('warning',at,c.id,`In ${name(c)} the words "${lost[0].text.slice(0,40)}" run off the scene.`,'Use fewer words there.');
   const small=rest.filter(l=>l.size*fit<15*unit);if(rest.length&&small.length===rest.length)say('warning',at,c.id,`The words in ${name(c)} are too small to read on a phone.`,'Make the scene larger, or use one made for this shape.');}}

 // the picture over time: empty, or standing still
 let last=null,empty=null,still=null;const close=(from,to,kind)=>{if(from==null)return;if(kind==='empty'&&to-from>=.45)say(from<.05?'error':'warning',from,null,from<.05?`The film opens on an empty picture for ${sec(to-from)}. The first picture is also the thumbnail.`:`The picture is empty from ${sec(from)} to ${sec(to)}.`,'Close the gap, or start the next clip sooner.');
  if(kind==='still'&&to-from>=3)say('warning',from,null,`Nothing moves from ${sec(from)} to ${sec(to)}.`,'Add a slow camera move, or cut sooner.');};
 for(let i=0;i<frames;i++){const at=Math.min(i*step,Math.max(0,film-.04));tell('Watching the film',(drawn.length+i)/steps);const now=await pixels(at),bare=flat(now),same=last&&difference(now,last)<.12;
  if(bare)empty??=at;else{close(empty,at,'empty');empty=null;}
  if(same&&!bare)still??=at-step;else{close(still,at,'still');still=null;}last=now;}
 close(empty,film,'empty');close(still,film,'still');

 // sound
 const heard=seen.filter(c=>(c.kind==='audio'||c.kind==='video'&&!c.muted)&&(c.volume??1)>0),shown=drawn.reduce((m,c)=>Math.max(m,k.end(c)),0);
 if(!heard.length)say('tip',0,null,'The film has no sound.','Add music from the Music tab, or a voice from the Voice tab.');
 for(const c of heard)if(c.kind==='audio'&&k.end(c)>shown+.3)say('warning',shown,c.id,`${name(c)} goes on for ${sec(k.end(c)-shown)} after the picture ends.`,'Cut the sound, or let the last clip stay longer.');
 const music=heard.find(c=>c.kind==='audio'&&c.track==='a1'),cuts=k.onTrack('v1').slice(1).map(c=>c.start).filter(t=>t>.1);
 if(music&&cuts.length>1)try{const r=await k.cutKit.tool('beats',{media:music.media,in:music.in||0,length:music.duration*k.spd(music)}),beats=r.beats.map(t=>music.start+(t-(music.in||0))/k.spd(music)),off=cuts.filter(t=>!beats.some(b=>Math.abs(b-t)<.09));
  if(beats.length>3&&off.length>cuts.length/2)say('tip',off[0],null,`${off.length} of ${cuts.length} cuts miss the beat of the music.`,'Cut tab: Move the cuts to the beat.');}catch(_){}
 const rank={error:0,warning:1,tip:2};out.sort((a,b)=>rank[a.level]-rank[b.level]||a.at-b.at);return {ok:!out.some(f=>f.level==='error'),seconds:+film.toFixed(2),findings:out};}

let busy=false;
async function open(){const k=K(),box=k.$('checkBody'),dialog=k.$('checkDialog');dialog.hidden=false;if(busy)return;busy=true;box.innerHTML='<div class="doom-says small"><img src="doom-mark.webp" alt=""><strong>Doom is watching</strong><span id="checkStep">Getting ready</span></div>';
 try{const r=await V().check(null,(s,p)=>{const el=k.$('checkStep');if(el)el.textContent=`${s} · ${Math.round(p*100)}%`;});
  const words={error:'Must fix',warning:'Look at this',tip:'Tip'},bad=r.findings.filter(f=>f.level!=='tip').length;
  box.innerHTML=`<div class="doom-says small"><img src="doom-mark.webp" alt=""><strong>${bad?count(bad,'thing')+' to fix':"Doom approves"}</strong><span>${bad?'Choose one to go to it.':'The film is ready to export.'}</span></div>`+r.findings.map((f,i)=>`<button class="vfinding ${f.level}" data-i="${i}"><i>${words[f.level]}</i><b>${k.esc(f.text)}</b><span>${k.fmt(f.at)}${f.fix?' · '+k.esc(f.fix):''}</span></button>`).join('');
  box.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;const f=r.findings[+b.dataset.i];dialog.hidden=true;if(f.clip&&k.byId(f.clip))k.select(f.clip);V().setTime(f.at);};
 }catch(e){box.innerHTML=`<div class="vempty">${k.esc(e.message)}</div>`;}finally{busy=false;}}
window.StudioVideoCheck={run,open};
const b=document.getElementById('checkBtn');if(b)b.onclick=open;const x=document.getElementById('checkClose');if(x)x.onclick=()=>{document.getElementById('checkDialog').hidden=true;};
})();
