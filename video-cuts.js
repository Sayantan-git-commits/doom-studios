/* Doom Studios clipping tools. Every tool changes a project and nothing else, so the buttons in the editor
 * and the API that agents use run exactly the same code.
 *
 * run(project, {op, clip, at, …}, kit): clip is a clip id, at a time on the timeline in seconds.
 * kit: {media: Map, tool(name, body) → server answer, keep(meta), grab(clip, sourceTime) → picture in the library, uid()}.
 */
(()=>{'use strict';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),end=c=>c.start+c.duration,timed=c=>c.kind==='video'||c.kind==='audio',speed=c=>timed(c)?clamp(c.speed||1,.1,8):1;
const on=(P,t)=>P.clips.filter(c=>c.track===t).sort((a,b)=>a.start-b.start);
const SPOKEN=['v1','o1','o2','o3','a2']; // everything that belongs to the picture; music keeps running underneath
const MIN=.04,TINY=.002; // a person cannot make a clip shorter than MIN; leftovers of a cut are kept down to TINY, so nothing shifts
const fail=m=>{throw Error(m);};

/** Cut one clip in two. Returns the second half, or null when the time is not inside it. */
function splitAt(P,c,t,uid,least=MIN){if(t<=c.start+least||t>=end(c)-least)return null;const b={...JSON.parse(JSON.stringify(c)),id:uid(),start:t,duration:end(c)-t,fadeIn:0};
 if(c.kind==='composition'){c.sourceDuration??=c.duration;b.sourceDuration=c.sourceDuration;b.offset=(c.offset||0)+(t-c.start);}
 if(timed(c))b.in=(c.in||0)+(t-c.start)*speed(c);for(const k of ['trans','enter','tin','endCard'])delete b[k];
 if(c.words){const cut=t-c.start;b.words=c.words.filter(q=>q.t>=cut).map(q=>({...q,t:q.t-cut}));c.words=c.words.filter(q=>q.t<cut);b.text=b.words.map(q=>q.w).join(' ');c.text=c.words.map(q=>q.w).join(' ');}
 if(c.keys){const cut=t-c.start,A={},B={};for(const [k,l] of Object.entries(c.keys)){const i=l.findIndex(q=>q.t>cut),v=i===0?l[0].v:i<0?l.at(-1).v:l[i-1].v+(l[i].v-l[i-1].v)*(cut-l[i-1].t)/(l[i].t-l[i-1].t);A[k]=[...l.filter(q=>q.t<cut),{t:cut,v,e:'smooth'}];B[k]=[{t:0,v,e:'smooth'},...l.filter(q=>q.t>cut).map(q=>({...q,t:q.t-cut}))];}c.keys=A;b.keys=B;}
 c.duration=t-c.start;c.fadeOut=0;c.fadeIn=Math.min(c.fadeIn||0,c.duration);b.fadeOut=Math.min(b.fadeOut||0,b.duration);for(const k of ['exit','tout'])delete c[k];P.clips.push(b);return b;}
/** Take a stretch of time out of some tracks. close: move everything after it forward. */
function cutOut(P,a,b,uid,{close=true,tracks=SPOKEN,only=null}={}){if(b-a<MIN)return;
 for(const c of [...P.clips]){if(!tracks.includes(c.track)||(only&&!only.has(c.id)))continue;if(end(c)<=a+1e-6||c.start>=b-1e-6)continue;
  let k=c;if(c.start<a-1e-6){k=splitAt(P,c,a,uid,TINY);if(!k){if(a>(c.start+end(c))/2){c.duration=a-c.start;continue;}k=c;}only?.add(k.id);}if(end(k)>b+1e-6){const rest=splitAt(P,k,b,uid,TINY);if(rest)only?.add(rest.id);}P.clips=P.clips.filter(x=>x!==k);}
 if(close)for(const c of P.clips)if(tracks.includes(c.track)&&c.start>=b-1e-3)c.start=Math.max(0,c.start-(b-a));}
const shift=(P,from,by,tracks=SPOKEN)=>{for(const c of P.clips)if(tracks.includes(c.track)&&c.start>=from-1e-3)c.start=Math.max(0,c.start+by);};
const withSound=c=>c.track==='v1'?SPOKEN:[c.track];
const part=c=>({media:c.media,in:c.in||0,duration:c.duration*speed(c)});
const content=P=>P.clips.reduce((m,c)=>c.kind==='audio'||c.endCard?m:Math.max(m,end(c)),0);
const N=(k,label,min,max,value,step=.1)=>({k,label,min,max,value,step});
/** A choice from a list: options are [id, name]. */
const CH=(k,label,options,value)=>({k,label,options:options.map(([id,name])=>({id,name})),value});
const OPS=[];
/** needs: what must be selected: clip, video, sound, words (speech), music, or nothing. */
const op=(group,id,name,needs,about,run,params=[])=>OPS.push({id,name,group,needs,about,params,run});

op('Cut','split','Split','clip','Cut the clip at the playhead',(P,c,a,K)=>{splitAt(P,c,a.at,K.uid)||fail('Move the playhead inside the clip to split it.');});
op('Cut','split-all','Split every track','','Cut everything under the playhead',(P,c,a,K)=>{let n=0;for(const k of [...P.clips])n+=!!splitAt(P,k,a.at,K.uid);n||fail('There is nothing to cut at the playhead.');});
op('Cut','split-parts','Split into parts','clip','Cut into equal parts',(P,c,a,K)=>{const n=Math.round(a.parts),d=c.duration/n;if(d<MIN*2)fail('This clip is too short for that many parts.');let k=c;const s=c.start;for(let i=1;i<n;i++)k=splitAt(P,k,s+d*i,K.uid)||k;},[N('parts','Parts',2,50,3,1)]);
op('Cut','split-every','Split every few seconds','clip','Cut again and again at a fixed distance',(P,c,a,K)=>{const s=c.start,e=end(c);if((e-s)/a.seconds>200)fail('That would make more than 200 clips.');let k=c;for(let t=s+a.seconds;t<e-MIN;t+=a.seconds)k=splitAt(P,k,t,K.uid)||k;},[N('seconds','Seconds',.2,60,2)]);
op('Cut','split-markers','Split at markers','clip','Cut where you placed markers',(P,c,a,K)=>{let k=c,n=0;for(const t of [...(P.markers||[])].sort((x,y)=>x-y)){const b=splitAt(P,k,t,K.uid);if(b){k=b;n++;}}n||fail('There are no markers inside this clip. Press M to place one.');});
op('Cut','split-scenes','Split at scene changes','video','Finds where the picture changes to another shot',async(P,c,a,K)=>{const {cuts}=await K.tool('scenes',{...part(c),sensitivity:a.sensitivity});let k=c,n=0;const s0=c.start,in0=c.in||0,v=speed(c);for(const t of cuts){const b=splitAt(P,k,s0+(t-in0)/v,K.uid);if(b){k=b;n++;}}n||fail('No scene change was found. Try a higher sensitivity.');return `${n} scene change${n>1?'s':''} found.`;},[N('sensitivity','Sensitivity',0,1,.5,.05)]);
op('Cut','split-beats','Split on beats','clip','Cuts the clip on the beat of the music under it',async(P,c,a,K)=>{const t=(await beatsOf(P,K)).filter((_,i)=>i%Math.round(a.every)===0);let k=c,n=0;for(const x of t){const b=splitAt(P,k,x,K.uid);if(b){k=b;n++;}}n||fail('No beat falls inside this clip.');return `${n} cuts on the beat.`;},[N('every','Every … beats',1,16,4,1)]);

op('Trim','trim-start','Start here','clip','Throw away what comes before the playhead; the clip stays in place',(P,c,a,K)=>{const b=splitAt(P,c,a.at,K.uid)||fail('Move the playhead inside the clip.');P.clips=P.clips.filter(x=>x!==c);b.id=c.id;});
op('Trim','trim-end','End here','clip','Throw away what comes after the playhead',(P,c,a,K)=>{const b=splitAt(P,c,a.at,K.uid)||fail('Move the playhead inside the clip.');P.clips=P.clips.filter(x=>x!==b);});
op('Trim','cut-left','Cut left and close','clip','Remove what comes before the playhead and close the gap',(P,c,a,K)=>{if(a.at<=c.start+MIN||a.at>=end(c)-MIN)fail('Move the playhead inside the clip.');cutOut(P,c.start,a.at,K.uid,{tracks:withSound(c)});});
op('Trim','cut-right','Cut right and close','clip','Remove what comes after the playhead and close the gap',(P,c,a,K)=>{if(a.at<=c.start+MIN||a.at>=end(c)-MIN)fail('Move the playhead inside the clip.');cutOut(P,a.at,end(c),K.uid,{tracks:withSound(c)});});
op('Trim','ripple-delete','Delete and close','clip','Delete the clip and move the rest forward',(P,c,a,K)=>cutOut(P,c.start,end(c),K.uid,{tracks:withSound(c)}));
op('Trim','lift','Delete, keep the gap','clip','Delete the clip and leave its space empty',(P,c)=>{P.clips=P.clips.filter(x=>x!==c);});
op('Trim','insert-gap','Insert a gap','','Push everything after the playhead back',(P,c,a,K)=>{for(const k of [...P.clips])if(SPOKEN.includes(k.track))splitAt(P,k,a.at,K.uid);shift(P,a.at,a.seconds);},[N('seconds','Seconds',.1,60,1)]);
op('Trim','close-gaps','Close all gaps','','Pull the clips on the video track together',P=>{let t=0;for(const c of on(P,'v1')){const by=t-c.start,s=c.start,e=end(c);if(Math.abs(by)>1e-4)for(const k of P.clips)if(k!==c&&k.track!=='v1'&&k.track!=='a1'&&k.start>=s-1e-3&&k.start<e)k.start=Math.max(0,k.start+by);c.start=t;t=end(c);}});

const range=(P,a)=>{const r=a.from!=null?{in:a.from,out:a.to}:P.range;if(!r||!(r.out-r.in>MIN))fail('Mark a part first: I for its start, O for its end.');return r;};
const R=[{k:'from',label:'From',min:0,max:900,step:.1},{k:'to',label:'To',min:0,max:900,step:.1}];
op('Marked part','extract','Remove the part','range','Remove the marked part from every track and close the gap',(P,c,a,K)=>{const r=range(P,a);cutOut(P,r.in,r.out,K.uid,{tracks:[...SPOKEN,'a1']});delete P.range;},R);
op('Marked part','lift-range','Empty the part','range','Remove the marked part and leave the space',(P,c,a,K)=>{const r=range(P,a);cutOut(P,r.in,r.out,K.uid,{close:false,tracks:[...SPOKEN,'a1']});delete P.range;},R);
op('Marked part','keep-range','Keep only the part','range','Throw away everything outside the marked part',(P,c,a,K)=>{const r=range(P,a),all=[...SPOKEN,'a1'],last=P.clips.reduce((m,k)=>Math.max(m,end(k)),0);cutOut(P,r.out,last+1,K.uid,{tracks:all,close:false});cutOut(P,0,r.in,K.uid,{tracks:all});delete P.range;},R);
op('Marked part','repeat-range','Repeat the part','range','Play the marked part again right after itself',(P,c,a,K)=>{const r=range(P,a),d=r.out-r.in;for(const k of [...P.clips])if(SPOKEN.includes(k.track)){splitAt(P,k,r.in,K.uid);}for(const k of [...P.clips])if(SPOKEN.includes(k.track))splitAt(P,k,r.out,K.uid);
 const copy=P.clips.filter(k=>SPOKEN.includes(k.track)&&k.start>=r.in-1e-3&&end(k)<=r.out+1e-3).map(k=>({...JSON.parse(JSON.stringify(k)),id:K.uid(),start:k.start+d}));shift(P,r.out,d);P.clips.push(...copy);delete P.range;},R);

op('Arrange','copies','Make copies','clip','Repeat the clip several times',(P,c,a,K)=>{const n=Math.round(a.times);shift(P,end(c),c.duration*n,withSound(c));for(let i=1;i<=n;i++)P.clips.push({...JSON.parse(JSON.stringify(c)),id:K.uid(),start:c.start+c.duration*i});},[N('times','Copies',1,30,1,1)]);
op('Arrange','swap-next','Swap with the next','clip','Change places with the clip after it',(P,c)=>{const l=on(P,c.track),n=l[l.indexOf(c)+1]||fail('There is no clip after this one.'),gap=n.start-end(c),s=c.start;n.start=s;c.start=s+n.duration+gap;});
op('Arrange','join','Join with the next','clip','Make one clip again out of two that belong together',(P,c)=>{const l=on(P,c.track),n=l[l.indexOf(c)+1];if(!n||n.media!==c.media||n.kind!==c.kind||Math.abs(n.start-end(c))>.05||speed(n)!==speed(c)||(timed(c)&&Math.abs((c.in||0)+c.duration*speed(c)-(n.in||0))>.1)||(c.kind==='text'&&n.text!==c.text&&!c.words))fail('The next clip does not continue this one.');
 if(c.words){c.words=[...c.words,...(n.words||[]).map(q=>({...q,t:q.t+n.start-c.start}))];c.text=c.words.map(q=>q.w).join(' ');}c.duration=end(n)-c.start;c.fadeOut=n.fadeOut;for(const k of ['exit','tout'])if(n[k])c[k]=n[k];P.clips=P.clips.filter(x=>x!==n);});
op('Arrange','slip','Slip the content','source','Show an earlier or later part of the file without moving the clip',(P,c,a,K)=>{const d=K.media.get(c.media)?.duration??Infinity;c.in=clamp((c.in||0)+a.by,0,Math.max(0,d-c.duration*speed(c)));},[N('by','Seconds',-60,60,.5)]);
op('Arrange','roll','Move the cut','clip','Move the cut between this clip and the next one',(P,c,a,K)=>{const l=on(P,c.track),n=l[l.indexOf(c)+1];if(!n||Math.abs(n.start-end(c))>.05)fail('There is no clip right after this one.');const room=k=>timed(k)?((K.media.get(k.media)?.duration??Infinity)-(k.in||0))/speed(k):Infinity;
 let by=clamp(a.by,-(c.duration-.1),n.duration-.1);by=Math.min(by,room(c)-c.duration);if(timed(n))by=Math.max(by,-(n.in||0)/speed(n));c.duration+=by;n.start+=by;n.duration-=by;if(timed(n))n.in=(n.in||0)+by*speed(n);},[N('by','Seconds',-20,20,.2,.05)]);
op('Arrange','detach-sound','Detach the sound','video','Put the sound of a video on its own track',(P,c,a,K)=>{if(!K.media.get(c.media)?.hasAudio)fail('This video has no sound.');P.clips.push({id:K.uid(),kind:'audio',track:'a2',media:c.media,start:c.start,duration:c.duration,in:c.in||0,volume:c.volume??1,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0,...(c.speed?{speed:c.speed}:{})});c.muted=true;});
op('Arrange','freeze','Freeze this frame','video','Hold the picture under the playhead still',async(P,c,a,K)=>{if(a.at<c.start||a.at>end(c))fail('Move the playhead inside the clip.');const m=await K.grab(c,(c.in||0)+(a.at-c.start)*speed(c)),b=splitAt(P,c,a.at,K.uid),at=b?b.start:a.at<c.start+MIN?c.start:end(c);shift(P,at,a.seconds,withSound(c));
 const still={...JSON.parse(JSON.stringify(c)),id:K.uid(),kind:c.pip?'graphic':'image',media:m.id,start:at,duration:a.seconds,in:0,motion:'none',fadeIn:0,fadeOut:0};for(const k of ['trans','enter','exit','speed','pip'])delete still[k];P.clips.push(still);},[N('seconds','Seconds',.1,30,1.5)]);

const setSpeed=(P,c,v,ripple=true)=>{const was=c.duration,src=was*speed(c),e=end(c);c.speed=clamp(v,.1,8);c.duration=src/c.speed;if(c.keys)for(const l of Object.values(c.keys))for(const q of l)q.t*=c.duration/was;c.fadeIn=Math.min(c.fadeIn||0,c.duration);c.fadeOut=Math.min(c.fadeOut||0,c.duration);if(ripple)shift(P,e,c.duration-was,withSound(c));};
op('Speed','speed','Change speed','source','The pitch of the sound stays the same',(P,c,a)=>setSpeed(P,c,a.value),[N('value','Times',.1,8,2,.05)]);
op('Speed','stretch','Stretch to a length','source','Change the speed so the clip lasts exactly this long',(P,c,a)=>setSpeed(P,c,c.duration*speed(c)/a.seconds),[N('seconds','Seconds',.2,120,5)]);
op('Speed','ramp','Speed ramp','source','Go from one speed to another in small steps',(P,c,a,K)=>{const n=8,src=c.duration*speed(c)/n,list=[];let k=c;for(let i=1;i<n;i++){const b=splitAt(P,k,k.start+k.duration/(n-i+1),K.uid);list.push(k);k=b||k;}list.push(k);void src;list.forEach((x,i)=>{const u=i/(n-1),e=u*u*(3-2*u);setSpeed(P,x,a.from*Math.pow(a.to/a.from,e));});},[N('from','From',.1,8,1,.05),N('to','To',.1,8,3,.05)]);

/** Run a tool that makes a new file, and put that file in the clip's place. */
const remake=(id,name,needs,about,params=[],after)=>op(after?'Speed':'Repair',id,name,needs,about,async(P,c,a,K)=>{const p=part(c),{media:m}=await K.tool(id,{...p,...a});K.keep(m);const was=c.duration;if(m.alpha&&c.fit==='blur')c.fit='contain';c.media=m.id;c.in=0;if(after)after(P,c,m,a,was);else c.duration=Math.min(c.duration,m.duration/speed(c));},params);
remake('reverse','Play backwards','source','The sound runs backwards too',[],(P,c)=>{void P;void c;});
remake('boomerang','There and back','video','Plays forwards, then backwards',[],(P,c,m,a,was)=>{const e=end(c);c.duration=m.duration/speed(c);shift(P,e,c.duration-was,withSound(c));});
remake('smooth-slow','Smooth slow motion','video','Draws new frames in between, so slow motion does not stutter',[N('factor','Times slower',1.5,8,2,.5)],(P,c,m,a,was)=>{const e=end(c);c.speed=1;c.duration=m.duration;shift(P,e,c.duration-was,withSound(c));});
remake('stabilise','Steady a shaky video','video','Removes camera shake; the picture is zoomed in a little');
remake('clean-voice','Clean the voice','sound','Less noise and hum, clearer speech, even volume');
const VOICES=[['robot','Robot'],['deep','Deep'],['high','High'],['monster','Monster'],['chipmunk','Chipmunk'],['echo','Echo'],['hall','Big hall'],['cave','Cave'],['radio','Radio'],['telephone','Telephone'],['megaphone','Megaphone'],['alien','Alien'],['whisper','Breathy'],['underwater','Under water']];
remake('voice','Voice effect','sound','Robot, deep, echo, radio and more. The picture stays the same',[CH('effect','Effect',VOICES,'robot')]);
remake('cutout','Remove the background','video','Keeps the person or object and makes the rest see-through. Up to 20 seconds; takes about 5 seconds per second of video',[N('fps','Frames a second',6,30,24,1)]);
op('Framing','reframe','Auto reframe','video','Keeps the face or main subject in the frame when the video is a different shape from the canvas',async(P,c,a,K)=>{if(c.pip)fail('Auto reframe is for clips that fill the canvas.');
 const r=await K.tool('reframe',{...part(c),width:P.canvas.width,height:P.canvas.height,speed:speed(c),zoom:c.zoom||1});if(!r||typeof r.keys!=='object'||!r.keys)fail('The Studio did not send back where to aim.');if(!Object.keys(r.keys).length)return r.note;
 c.fit='cover';c.keys={...(c.keys||{}),...r.keys};delete c.panX;delete c.panY;return r.note+' The clip now fills the frame.';});
op('Speed','speed-curve','Speed curve','source','Fast and slow inside one clip; it keeps its length and footage. Its own sound is muted while a curve is on',(P,c,a)=>{if(a.curve==='steady')delete c.ramp;else c.ramp={id:a.curve};},[CH('curve','Curve',[['steady','Steady'],['speed-up','Speed up'],['slow-down','Slow down'],['hero','Hero moment'],['bullet','Bullet time'],['montage','Montage'],['flash-in','Flash in'],['flash-out','Flash out'],['ease','Smooth ease']],'hero')]);
remake('even-volume','Even out the volume','sound','Brings loud and quiet parts closer together');
op('Repair','remove-silences','Remove silences','sound','Cuts out every pause and closes the gaps',async(P,c,a,K)=>{const {silences}=await K.tool('silences',{...part(c),level:a.level,least:a.least}),v=speed(c),s0=c.start,in0=c.in||0,e0=end(c);let n=0,saved=0;
 for(const q of silences.reverse()){const from=Math.max(s0,s0+(q.start-in0)/v),to=Math.min(e0,s0+(q.end-in0)/v),x=from<=s0+.01?from:from+a.pad,y=to>=e0-.01?to:to-a.pad;if(y-x<.06)continue;cutOut(P,x,y,K.uid,{tracks:withSound(c)});n++;saved+=y-x;}
 n||fail('No pause was found. Try a higher level.');return `${n} pause${n>1?'s':''} removed, ${saved.toFixed(1)} seconds shorter.`;},[N('level','Quieter than (dB)',-60,-15,-35,1),N('least','Longer than (s)',.1,3,.35,.05),N('pad','Keep at the edges (s)',0,.5,.08,.01)]);

/** What was said on the picture, with timeline times. Clips of the voice track count too. */
async function saying(P,K,language=''){const out=[];for(const c of P.clips.filter(c=>(c.track==='v1'&&c.kind==='video'&&!c.muted||c.track==='a2')&&K.media.get(c.media)?.hasAudio).sort((a,b)=>a.start-b.start)){const r=await K.tool('words',{...part(c),language}),v=speed(c);for(const w of r.words){const t=c.start+(w.t-(c.in||0))/v;out.push({w:w.w,t,e:Math.min(end(c),t+w.d/v),clip:c.id});}}return out.sort((a,b)=>a.t-b.t);}
const cutTimes=(P,list,K)=>{for(const [a,b] of list.sort((x,y)=>y[0]-x[0]))cutOut(P,a,b,K.uid);};
op('Words','cut-words','Cut words out','range','Remove everything between two moments from picture, text and voice',(P,c,a,K)=>{const r=range(P,a);cutOut(P,r.in,r.out,K.uid);},R);
op('Words','remove-fillers','Remove um, uh and repeats','','Finds filler sounds and words said twice, and cuts them out',async(P,c,a,K)=>{const l=await saying(P,K,a.language);if(!l.length)fail('No speech was heard.');const bare=w=>w.w.toLowerCase().replace(/[^\p{L}\p{M}]/gu,''),cuts=[];
 l.forEach((w,i)=>{const n=l[i+1],filler=/^(u+m+|u+h+|uhm+|e+r+m*|h+m+|m{2,}|a+h+)$/.test(bare(w)),twice=n&&n.clip===w.clip&&bare(w).length>1&&bare(w)===bare(n)&&n.t-w.e<.5;if(filler||twice)cuts.push([w.t,n&&n.clip===w.clip?Math.max(w.e,Math.min(n.t,w.e+.15)):w.e]);});
 if(!cuts.length)return 'Nothing to remove. Very short sounds are sometimes not heard.';cutTimes(P,cuts,K);return `${cuts.length} removed.`;});
const music=P=>on(P,'a1')[0]||P.clips.find(c=>c.kind==='audio')||fail('Put music on the timeline first.');
async function beatsOf(P,K,strong=false){const m=music(P),r=await K.tool('beats',part(m));return (strong?r.strong:r.beats).map(t=>m.start+(t-(m.in||0))/speed(m)).filter(t=>t<=end(m));}
op('Music and words','mark-beats','Mark the beats','','Places a marker on every beat, so clips snap to them',async(P,c,a,K)=>{const t=(await beatsOf(P,K)).filter((_,i)=>i%Math.round(a.every)===0);P.markers=[...new Set([...(P.markers||[]),...t.map(x=>+x.toFixed(3))])].sort((x,y)=>x-y);return `${t.length} beats marked.`;},[N('every','Every … beats',1,16,1,1)]);
op('Music and words','cut-to-beat','Move the cuts to the beat','','Shortens or lengthens the clips on the video track so every cut lands on a beat',async(P,c,a,K)=>{const beats=await beatsOf(P,K),l=on(P,'v1').filter(k=>!k.endCard);if(l.length<2)fail('This needs two or more clips on the video track.');let t=l[0].start;
 for(const k of l){const most=timed(k)?((K.media.get(k.media)?.duration??Infinity)-(k.in||0))/speed(k):Infinity,want=t+k.duration,ok=beats.filter(b=>b>=t+.35&&b-t<=most+1e-3),to=k===l.at(-1)?want:ok.reduce((p,b)=>Math.abs(b-want)<Math.abs(p-want)?b:p,ok[0]??want);k.start=t;k.duration=Math.min(to-t,most);t=end(k);}});
op('Music and words','fit-music','Fit the music to the video','music','Cuts or repeats the music on the beat so it ends with the picture',async(P,c,a,K)=>{const length=content(P)-c.start;if(length<1)fail('Put the pictures on the timeline first.');const {media:m}=await K.tool('fit-music',{media:c.media,in:c.in||0,length,fade:a.fade});K.keep(m);Object.assign(c,{media:m.id,in:0,duration:Math.min(length,m.duration),fadeOut:0});delete c.speed;},[N('fade','Fade at the end (s)',0,8,1.5)]);
op('Music and words','duck','Lower the music under speech','music','The music steps back while the Voice track speaks',(P,c,a)=>{c.duck=a.to;if(!P.clips.some(k=>k.track==='a2'))return 'Switched on. It works as soon as something is on the Voice track.';},[N('to','Level under speech',0,1,.25,.05)]);
const CAPTION={font:'Poppins',weight:800,italic:false,size:76,color:'#ffffff',align:'center',x:.5,y:.72,width:.84,spacing:0,lineHeight:1.15,box:'none',boxColor:'#000000',boxOpacity:.7,stroke:6,strokeColor:'#101010',shadow:true,anim:'none'};
op('Music and words','captions','Write captions','sound','Listens to the speech and writes it as captions that follow every word',async(P,c,a,K)=>{const r=await K.tool('words',{...part(c),language:a.language||''});if(!r.words.length)fail('No speech was heard in this clip.');const v=speed(c),max=Math.round(a.words),groups=[];
 for(const w of r.words){const g=groups.at(-1),p=g?.at(-1);if(!g||g.length>=max||w.t-(p.t+p.d)>.7||/[.!?।]$/.test(p.w))groups.push([w]);else g.push(w);}
 const at=t=>c.start+(t-(c.in||0))/v;groups.forEach((g,i)=>{const s=at(g[0].t),last=g.at(-1),next=groups[i+1]?at(groups[i+1][0].t):Infinity,e=Math.min(at(last.t+last.d)+.35,next,end(c)+.35);if(e-s<MIN)return;
  P.clips.push({...CAPTION,...a.style,id:K.uid(),kind:'text',track:'o3',text:g.map(w=>w.w).join(' '),words:g.map(w=>({w:w.w,t:+(at(w.t)-s).toFixed(3),d:+(w.d/v).toFixed(3)})),start:s,duration:e-s,fadeIn:0,fadeOut:0,tin:{id:'pop-word-by-word',d:.25},hiColor:'#ff914d',hiStyle:'color',caption:true});});
 return `${groups.length} captions written. Read them once: names and numbers are often misheard.`;},[N('words','Words at a time',1,10,4,1)]);

const BY=new Map(OPS.map(o=>[o.id,o]));
const FITS={'':()=>true,range:()=>true,clip:()=>true,source:timed,video:c=>c.kind==='video',sound:timed,music:c=>c.kind==='audio'};
const ASK={clip:'Select a clip first.',source:'Select a video or a sound first.',video:'Select a video clip first.',sound:'Select a clip with speech or sound first.',music:'Select the music first.'};
const snapFrames=P=>{const f=P.canvas?.fps||30;for(const c of P.clips){c.start=Math.max(0,+c.start.toFixed(4));c.duration=Math.max(1/f,+c.duration.toFixed(4));}};
async function run(P,step,K){const o=BY.get(step.op)||fail(`There is no clipping tool called "${step.op}".`),c=step.clip?P.clips.find(k=>k.id===step.clip):null;if(step.clip&&!c)fail(`There is no clip with the id "${step.clip}".`);
 if(ASK[o.needs]&&(!c||!FITS[o.needs](c)))fail(ASK[o.needs]);const a={...step};for(const p of o.params){const v=a[p.k]??p.value;if(p.options){if(!p.options.some(x=>x.id===v))fail(`"${p.label}" must be one of: ${p.options.map(x=>x.id).join(', ')}.`);a[p.k]=v;continue;}if(v!==undefined&&v!==null){if(!Number.isFinite(+v))fail(`"${p.label}" must be a number.`);a[p.k]=clamp(+v,p.min,p.max);}}
 a.at=Number.isFinite(+step.at)?+step.at:0;const note=await o.run(P,c,a,K);if(P.clips.length>600)fail('That would make more than 600 clips.');snapFrames(P);return note||'';}
(typeof window==='undefined'?globalThis:window).StudioCuts={OPS,saying,get:id=>BY.get(id),fits:(o,c)=>!ASK[o.needs]||!!c&&FITS[o.needs](c),run,splitAt,cutOut,CAPTION,
 catalog:()=>OPS.map(({id,name,group,needs,about,params})=>({id,name,group,needs:needs||'nothing',about,params}))};
})();
