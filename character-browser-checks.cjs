'use strict';
// Opt-in integration check. Requires an isolated Studio with Kokoro installed.
const {BASE}=require('./check-login.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const out=path.join(process.argv[2]||'.','Riya');
fs.mkdirSync(out,{recursive:true});
const write=(name,value)=>fs.writeFileSync(path.join(out,name),value);
const save=(name,obj)=>write(name,JSON.stringify(obj,null,2));
const fixture=require('./character-fixture.cjs');
const text='सब लोग लाइन में हैं। [pause .3] पर तुम क्यों हो? [pause .25] पहले अपनी वजह बताओ।';
async function main(){
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const p=await browser.newPage({viewport:{width:1500,height:920}});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(BASE+'/video.html');
    await p.waitForFunction(()=>window.DoomVideo&&window.Doom3D);
    const api=async(url,data)=>{
      const r=await p.request.post(BASE+'/api/video/'+url,{data,timeout:150000});
      if(!r.ok())throw Error((await r.text()).slice(0,300));
      return r.json();
    };
    const bytes=Buffer.from(await p.evaluate(fixture),'base64');
    write('riya.glb',bytes);
    const m=await api('upload?name=Riya.glb',bytes);
    assert.equal(m.kind,'model');assert.equal(m.animations[0].name,'Conversation');
    console.log('GLB',bytes.length,m.triangles,m.animations);
    const {media:voice}=await api('voices/speak',{voice:'kokoro:hf_alpha',text,feelings:{happy:.32},speed:1.03});
    assert.ok(voice.phonemes.length>20);
    console.log('Kokoro',voice.duration,voice.phonemes.length,voice.phonemes.map(q=>q.phone).join(''));
    const wav=await p.request.get(BASE+'/api/video/file/'+voice.id);
    write('voice.wav',await wav.body());save('timing.json',{text,phonemes:voice.phonemes,credit:voice.credit});
    await p.evaluate(()=>DoomVideo.refreshMedia());
    const card=p.locator('.vcard[data-id="'+m.id+'"]');
    await card.hover();await card.locator('[data-act=add]').click();
    await p.waitForFunction(()=>DoomVideo.project.clips.some(c=>c.assets?.model));
    const c=await p.evaluate(()=>structuredClone(DoomVideo.project.clips.find(c=>c.assets?.model)));
    await p.waitForFunction(id=>['ready','error'].includes(DoomCompositions.info(id)?.status),c.id);
    const info=await p.evaluate(id=>DoomCompositions.info(id),c.id);
    assert.equal(info.status,'ready',JSON.stringify(info.error));
    assert.ok(info.parameters.find(p=>p.id==='articulation'));
    await p.evaluate(([audio,model])=>{DoomVideo.addMedia(audio);DoomVideo.kit.select(model);},[voice.id,c.id]);
    await p.locator('[data-k="speaker"]').selectOption({index:1});
    const clips=await p.evaluate(()=>structuredClone(DoomVideo.project.clips));
    assert.equal(clips[0].speaker,clips[1].id);
    const duration=Math.ceil((voice.duration+.6)*30)/30;
    const [actor,line]=clips;
    actor.duration=duration;actor.params={zoom:1.02,lift:-.085,back:'#134048'};
    line.start=.23;line.volume=1.24;
    const lines=['Sab log line mein hain.','Par tum kyun ho?','Pehle apni wajah batao.'];
    const starts=[0,...[2,4].map(part=>line.start+voice.phonemes.find(q=>q.part===part).start-.055)];
    for(let i=0;i<lines.length;i++)clips.push({
      id:'caption'+i,kind:'text',track:'o3',start:starts[i],duration:(starts[i+1]??duration)-starts[i],
      text:lines[i],font:'Inter',weight:800,size:70,width:.88,x:.5,y:.81,color:'#fff7e3',box:'pill',
      boxColor:'#0d2831',boxOpacity:1,shadow:false,fadeIn:0,fadeOut:0,anim:'none'
    });
    const project={name:'Riya speaks',version:1,endCard:false,canvas:{preset:'reel',width:1080,height:1920,fps:30,background:'#134048'},clips};
    const still=async(t,doc=project)=>Buffer.from((await p.evaluate(([q,at])=>DoomVideo.still(q,at),[doc,t])).split(',')[1],'base64');
    const cue=voice.phonemes.find(q=>/[aɑə]/.test(q.phone))||voice.phonemes[5];
    const t=line.start+(cue.start+cue.end)/2;
    const frame=await still(t);
    write('talk.jpg',frame);
    const quiet=structuredClone(project);quiet.clips[0].params.articulation=0;
    const rest=await still(t,quiet);
    assert.ok(!rest.equals(frame),'speech must change the mouth');
    write('rest.jpg',rest);
    const next=await still(2.39);
    write('gesture.jpg',next);
    assert.ok(!next.equals(frame));
    const again=await still(t);
    assert.ok(again.equals(frame),'seeking must reproduce the same pose');
    assert.ok((await still(0)).equals(await still(0,quiet)),'before speech mouth should rest');
    console.log('OK - original GLB, inspector, voice, rest, repeated seek');
    const start=Date.now();
    const result=await p.evaluate(q=>DoomVideo.renderProject(q,()=>{}),project);
    save('Riya.doom.json',result.project);
    const video=await p.request.get(BASE+'/api/video/download/'+result.file);
    assert.ok(video.ok());write('Riya.mp4',await video.body());
    const file=path.join(out,'Riya.mp4');
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file]));
    assert.ok(probe.streams.some(s=>s.codec_type==='audio'));
    const v=probe.streams.find(s=>s.codec_type==='video');
    assert.deepEqual([v.width,v.height,+v.nb_frames],[1080,1920,Math.round(duration*30)]);
    console.log('Export',result.size,'bytes',duration,'s',v.nb_frames,'frames in',(Date.now()-start)/1000,'s');
    execFileSync('ffmpeg',['-v','error','-y','-i',file,'-vf','fps=3,scale=210:-2,tile=5x5','-frames:v','1',path.join(out,'frames.jpg')]);
    execFileSync('ffmpeg',['-v','error','-y','-ss','2.97','-i',file,'-frames:v','1',path.join(out,'cover.png')]);
    const audit=path.join(require('os').homedir(),'.doom','skills','doom-motion-studio','scripts','audit_export.py');
    if(fs.existsSync(audit)&&process.env.STUDIO_CHECK_PYTHON){
      const result=require('child_process').spawnSync(process.env.STUDIO_CHECK_PYTHON,[audit,file,'--size','1080x1920','--seconds',String(duration),'--fps','30'],{encoding:'utf8',windowsHide:true});
      if(!result.stdout)throw Error(result.stderr);
      write('audit.json',result.stdout);
      const report=JSON.parse(result.stdout);
      console.log('Audit',report.integrated_lufs,report.true_peak_dbtp,report.flags);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
