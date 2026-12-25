// Evaluate speech from the linked sound clip in project time. No state from the previous frame.
(function(root) {
  'use strict';
  const groups = {
    MBP:'mbpɱ', FV:'fvʋ', O:'oɔɒO', U:'uwʊʉʷ', E:'ieɪɛæɜɹI',
    A:'aɑɐʌəɚA', L:'ldntɖɳɲʈθðɽ', S:'szʃʒʧʤʂç', K:'kgɡŋxhjɦ'
  };
  const shapes = Object.fromEntries(Object.entries(groups).flatMap(([shape,chars])=>[...chars].map(c=>[c,shape])));
  function shape(cues,i){
    const p=cues[i]?.phone;
    if(p==='ː'||p==='̃'||p==='ʰ') return shapes[cues[i-1]?.phone] || 'rest';
    if(p==='ˈ'||p==='ˌ') return shapes[cues[i+1]?.phone] || 'rest';
    return shapes[p] || 'rest';
  }
  function sample(cues,t){
    if(!cues?.length||!Number.isFinite(t))return null;
    let lo=0,hi=cues.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(cues[mid].end<=t)lo=mid+1;else hi=mid;
    }
    const q=cues[lo];
    if(!q||t<q.start)return null;
    const current=shape(cues,lo);
    if(current==='rest')return null;
    // Preserve a closed lip in the middle of even the shortest plosive.
    const edge=Math.min(.035,(q.end-q.start)*.45);
    const left=t-q.start,right=q.end-t;
    const side=left<right?-1:1, other=cues[lo+side];
    const gap=side<0?q.start-other?.end:other?.start-q.end;
    const adjacent=gap<.002?shape(cues,lo+side):'rest';
    const mix=Math.max(0,1-Math.min(left,right)/edge);
    return {shape:current,other:adjacent,mix:mix*(adjacent==='rest'?1:.5)};
  }
  function at(audio,media,time,muted=false){
    if(!audio||audio.kind!=='audio'||muted||audio.muted||audio.volume===0)return null;
    const lt=time-audio.start;
    if(lt<0||lt>=audio.duration)return null;
    return sample(media?.phonemes,(audio.in||0)+lt*(audio.speed||1));
  }
  const api={sample,at};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DoomSpeech=api;
})(globalThis);
