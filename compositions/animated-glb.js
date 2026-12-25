// Add a GLB to the timeline, then choose an audio clip in Lip sync.
import * as THREE from 'three';
import {readAnimatedGLB} from 'doom/model';

let renderer, scene, camera, model, group, action, height, center;
const mouths=[];
const open = {A:1,E:.46,O:.72,U:.4,FV:.12,L:.35,S:.16,K:.42,MBP:0,rest:0};
const aliases = {A:'aa',E:'E',O:'O',U:'U',MBP:'PP',FV:'FF',L:'nn',S:'SS',K:'kk'};
function bindMouth(mesh){
  const dict=mesh.morphTargetDictionary;
  if(!dict)return;
  const targets={};
  for(const [key,alias] of Object.entries(aliases)){
    const i=dict['viseme_'+key]??dict['viseme_'+alias];
    if(Number.isInteger(i))targets[key]=i;
  }
  const jaw=dict.jawOpen??dict.JawOpen;
  if(Object.keys(targets).length||jaw!==undefined)mouths.push({mesh,targets,jaw});
}
function articulate(cue,amount) {
  for(const {mesh,targets,jaw} of mouths){
    const weights=mesh.morphTargetInfluences;
    for(const i of Object.values(targets))weights[i]=0;
    if(jaw!==undefined)weights[jaw]=0;
    if(!cue)continue;
    for(const [key,w] of [[cue.shape,1-cue.mix],[cue.other,cue.mix]]){
      if(targets[key]!==undefined)weights[targets[key]]+=amount*w;
      else if(jaw!==undefined)weights[jaw]+=amount*w*(open[key]||0);
    }
  }
}
DOOM.composition({
  async setup(ctx){
    model=await readAnimatedGLB(ctx.asset('model').bytes);
    const choices=model.animations.map((clip,i)=>(i+1)+' '+(clip.name||'Action'));
    ctx.registerParameter({id:'action',label:'Animation',type:'choice',options:[...choices,'Rest'],default:choices[0]||'Rest'});
    ctx.registerParameter({id:'zoom',label:'Framing',type:'number',min:.3,max:2.5,step:.01,default:1});
    ctx.registerParameter({id:'lift',label:'Vertical position',type:'number',min:-.6,max:.6,step:.01,default:0});
    ctx.registerParameter({id:'yaw',label:'Turn',type:'number',min:-180,max:180,step:1,default:0});
    ctx.registerParameter({id:'clear',label:'Transparent background',type:'boolean',default:false});
    ctx.registerParameter({id:'back',label:'Backdrop',type:'color',default:'#123845'});
    renderer=new THREE.WebGLRenderer({canvas:ctx.canvas,alpha:true,antialias:true});
    renderer.setSize(ctx.width,ctx.height,false);
    scene=new THREE.Scene();
    camera=new THREE.OrthographicCamera(-1,1,1,-1,.001,1000);
    const bounds=new THREE.Box3().setFromObject(model.scene,true);
    const size=bounds.getSize(new THREE.Vector3());
    center=bounds.getCenter(new THREE.Vector3());
    height=Math.max(size.y,size.x*ctx.height/ctx.width,size.z,.001)*1.12;
    group=new THREE.Group();
    group.add(model.scene);
    model.scene.position.sub(center);
    scene.add(group);
    ctx.registerObject({id:'model',object:group,label:'Model'});
    model.scene.traverse(o=>{if(o.isMesh)bindMouth(o);});
    if(mouths.length)ctx.registerParameter({id:'articulation',label:'Mouth movement',type:'number',min:0,max:1,step:.01,default:1});
    scene.add(new THREE.HemisphereLight('#fffaf6','#f1c4ba',1.35));
    const light=(color,intensity,x,y,z)=>{
      const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l);
    };
    light('#fff2db',2.2,-3,5,4);
    light('#c1e9ff',.75,3,1,2);
    light('#ffe6bb',3.4,2,3,-3);
    ctx.mixer(model.mixer);
    this.update(ctx.params,ctx);
  },
  update(p,ctx){
    const clip=model.animations[parseInt(p.action,10)-1];
    if(action?.getClip()!==clip){
      action?.stop();
      action=clip?model.mixer.clipAction(clip).reset().play():null;
    }
    const h=height/(2*p.zoom), w=h*ctx.width/ctx.height;
    Object.assign(camera,{left:-w,right:w,top:h,bottom:-h,near:.0001*height,far:10*height});
    camera.position.set(0,-p.lift*h*2,3*height);
    camera.updateProjectionMatrix();
    group.rotation.y=p.yaw*Math.PI/180;
    scene.background=p.clear?null:new THREE.Color(p.back);
    return true;
  },
  seek(t,ctx){
    if(ctx.hasSpeaker)articulate(ctx.speech,ctx.params.articulation??1);
  },
  render(){renderer.render(scene,camera);},
  dispose(){
    model.mixer.stopAllAction();
    model.mixer.uncacheRoot(model.scene);
    model.scene.traverse(o=>{o.geometry?.dispose();for(const mat of [].concat(o.material||[]))mat.dispose();});
    renderer.dispose();
  }
});
