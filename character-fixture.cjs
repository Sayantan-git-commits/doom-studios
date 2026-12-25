// Original small GLB rig for the browser suite. Evaluated in the Studio test page.
module.exports=async function buildCharacter(){
  const T=await import('three');
  const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
  const scene=new T.Scene(), tracks=[];
  function group(parent,name,x,y,z){
    const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
  }
  function mat(color,metalness=0){return new T.MeshStandardMaterial({color,metalness,roughness:metalness?.34:.78});}
  const skin=mat('#bf724c'),nose=mat('#ba664b'),hair=mat('#211526'),dark=mat('#1b0f1a');
  const white=mat('#fff8e8'),amber=mat('#ffc342',.66),iris=mat('#65342b'),teal=mat('#09635d'),coat=mat('#f49725');
  const sphere=new T.SphereGeometry(1,32,22);
  function mesh(g,material,parent,x,y,z){
    const obj=new T.Mesh(g,material);obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  function oval(parent,m,x,y,z,sx,sy,sz){
    const o=mesh(sphere,m,parent,x,y,z);o.scale.set(sx,sy,sz);return o;
  }
  function arc(parent,m,pts,r){
    const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)));
    return mesh(new T.TubeGeometry(curve,20,r,8,false),m,parent,0,0,0);
  }
  function rotate(obj,times,poses){
    tracks.push(new T.QuaternionKeyframeTrack(obj.name+'.quaternion',times,poses.flatMap(p=>new T.Quaternion().setFromEuler(new T.Euler(...p)).toArray())));
  }
  const torso=group(scene,'Riya',0,0,0),head=group(torso,'Head',0,.28,0);
  // Deformable sweater with a two-joint breathing motion.
  const geo=new T.SphereGeometry(1,36,24);geo.scale(.85,.74,.43);geo.translate(0,-.62,0);
  const indices=[],weights=[];
  for(let i=0;i<geo.attributes.position.count;i++){
    const w=Math.min(1,Math.max(0,geo.attributes.position.getY(i)+.85));
    indices.push(0,1,0,0);weights.push(1-w,w,0,0);
  }
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  const body=new T.SkinnedMesh(geo,coat),base=new T.Bone(),chest=new T.Bone();
  base.name='Base';chest.name='Chest';base.add(chest);body.add(base);torso.add(body);
  body.bind(new T.Skeleton([base,chest]));
  tracks.push(new T.VectorKeyframeTrack('Chest.position',[0,1.5,3,4.5,6],[0,0,0, 0,.046,0, 0,0,0, 0,.046,0, 0,0,0]));
  oval(torso,skin,0,.11,0,.206,.33,.195);
  oval(torso,teal,0,.028,0,.31,.124,.28);
  oval(torso,teal,0,-.116,.215,.235,.18,.092);
  arc(torso,amber,[[-.28,.022,.18],[-.23,-.18,.365],[0,-.33,.425],[.23,-.18,.365],[.28,.022,.18]],.009);
  oval(torso,amber,0,-.356,.43,.048,.061,.018);
  // Hair behind the face and a loose side fringe.
  oval(head,hair,0,.52,-.21,.697,.795,.535);
  oval(head,hair,-.38,1.07,-.33,.355,.35,.346);
  oval(head,skin,0,.492,.022,.61,.694,.558);
  oval(head,hair,0,.937,-.052,.65,.406,.562);
  const fringe=oval(head,hair,-.275,1.034,.359,.425,.193,.171);fringe.rotation.z=.43;
  const side=oval(head,hair,.398,.95,.324,.31,.164,.144);side.rotation.z=-.65;
  for(const s of [-1,1]){
    oval(head,skin,s*.592,.39,.02,.106,.149,.095);
    oval(head,nose,s*.62,.386,.098,.051,.091,.019);
    oval(head,hair,s*.573,.671,.139,.081,.246,.111).rotation.z=s*.18;
    const ear=group(head,'Earring'+(s>0?'R':'L'),s*.632,.287,.101);
    oval(ear,amber,0,0,0,.04,.04,.027);
    mesh(new T.TorusGeometry(.075,.012,10,36),amber,ear,0,-.089,0);
    oval(ear,amber,0,-.17,0,.027,.036,.023);
    rotate(ear,[0,1,2,2.4,3.3,4.1,5,6], [0,.1,-.08,.22,-.12,.1,-.08,0].map(a=>[0,0,a]));
    const eye=group(head,'Eye'+(s>0?'R':'L'),s*.226,.505,.53);
    eye.rotation.y=s*.26;
    oval(eye,dark,0,.012,0,.135,.145,.056);
    oval(eye,white,0,0,.009,.132,.14,.056);
    oval(eye,iris,-s*.009,0,.051,.086,.108,.033);
    oval(eye,dark,-s*.008,0,.073,.061,.085,.019);
    oval(eye,white,-.028,.048,.093,.022,.025,.009);
    oval(eye,white,.023,-.035,.093,.008,.009,.006);
    const blink=[0,1.27,1.34,1.43,3.27,3.34,3.42,5.08,5.14,5.24,6];
    tracks.push(new T.VectorKeyframeTrack(eye.name+'.scale',blink,blink.flatMap((_,i)=>[1,[2,5,8].includes(i)?.035:1,1])));
    const brow=group(head,'Brow'+(s>0?'R':'L'),s*.227,.708,.485);
    arc(brow,hair,[[-s*.122,.005,.046],[0,.044,.029],[s*.132,.008,-.055]],.022);
    rotate(brow,[0,.7,1.65,2.25,2.83,3.5,4.5,6],[0,.11,0,-.15,.16,-.065,.13,0].map(a=>[0,0,a*s]));
  }
  oval(head,mat('#ab2339'),0,.724,.552,.025,.029,.013);
  oval(head,nose,0,.357,.565,.066,.058,.062);
  // Nine distinct expression targets on each of the three mouth surfaces.
  const forms={MBP:[.136,.005],FV:[.148,.027],O:[.076,.094],U:[.061,.056],E:[.184,.062],
    A:[.146,.119],L:[.141,.061],S:[.164,.033],K:[.124,.059]};
  function mouth(material,layer,z){
    const geo=new T.CircleGeometry(1,48),pos=geo.attributes.position;
    const base=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i)]);
    function coords(w,h){
      const edge=layer===0?.016:0;
      return base.flatMap(([x,y])=>{
        const teeth=layer===2;
        const radius=teeth?Math.min(.018,Math.max(0,h-.027)):h+edge;
        const X=x*(teeth?(radius?w*.72:0):w+edge);
        const Y=.153-h*.36+(teeth?h*.56:0)+y*radius+.031*x*x*(1-Math.min(1,h*7));
        return [X,Y,z-.39*X*X+(Y-.15)*.44];
      });
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(coords(.134,.009),3));
    geo.morphAttributes.position=Object.entries(forms).map(([key,values])=>{
      const a=new T.Float32BufferAttribute(coords(...values),3);a.name='viseme_'+key;return a;
    });
    material.side=T.DoubleSide;
    const obj=mesh(geo,material,head,0,0,0);obj.name='Lips'+layer;
  }
  mouth(mat('#9d3545'),0,.526);mouth(mat('#331722'),1,.529);mouth(mat('#fff7df'),2,.533);
  const arm=group(torso,'Hand',.525,-.715,.486);
  oval(arm,coat,0,.042,0,.159,.358,.15);
  oval(arm,teal,0,.33,0,.14,.09,.15);
  oval(arm,skin,0,.506,0,.132,.16,.084);
  for(let i=0;i<4;i++)oval(arm,skin,(i-1.5)*.063,.64-(i===3?.05:0),0,.037,i===3?.099:.133,.051).rotation.z=(1.5-i)*.09;
  oval(arm,skin,-.121,.506,.025,.054,.112,.055).rotation.z=.62;
  rotate(arm,[0,1.4,1.94,2.27,2.63,3.07,3.67,4.42,5.25,6],
    [-2.94,-2.91,-2.1,-.68,-.065,.12,-.24,-1.95,-2.86,-2.94].map(a=>[.08,-.12,a]));
  rotate(head,[0,.62,1.22,1.72,2.02,2.56,2.94,3.42,4.02,4.55,5.22,6],
    [[0,-.14,.02],[.04,.11,-.04],[-.045,.16,-.06],[.06,.02,.025],[0,-.06,.01],
     [-.09,-.11,.135],[.06,-.14,.1],[.005,.03,0],[-.075,.135,-.055],[.075,.08,.02],[0,-.11,0],[0,-.14,.02]]);
  const anim=new T.AnimationClip('Conversation',6,tracks);
  const bytes=await new GLTFExporter().parseAsync(scene,{binary:true,animations:[anim],onlyVisible:true});
  const blob=new Blob([bytes]);
  return new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);});
};
