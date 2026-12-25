'use strict';
// A fixed bridge to the existing editor engine; never evaluates agent input.
const fs=require('node:fs');
global.window={};require('./assets.js');
const assets=window.STUDIO_ASSETS;
delete global.window;
const C=require('./core.js'),T=require('./templates.js');
const componentDefaults={
  text:{text:'',size:32,font:'Segoe UI',weight:600,align:'left'},
  shape:{shape:'circle'},
  ribbon:{text:'',size:32,style:'folded',textColor:'#ffffff',fold:20,curve:0},
  sticker:{text:'',size:32,style:'scalloped',textColor:'#ffffff',points:16},
  image:{} // An explicit source is required; never invent an image.
};
function run(r){
  if(r.action==='data-options')return {presets:require('./data-components.cjs').presets,chartTypes:require('./data-components.cjs').chartTypes,interpolation:['linear','monotone'],appearance:{lineWidth:[1,12],markerRadius:[0,12],fillOpacity:[0,1],fillStartOpacity:[0,1],fillMidOpacity:[0,1],fillEndOpacity:[0,1],fillColor:'hex',fillMidColor:'hex',fillEndColor:'hex',strokeGradient:'boolean',strokeGradientDirection:['horizontal','vertical'],lineMidColor:'hex',lineEndColor:'hex',lineGlow:'boolean',markerColor:'hex',showAllMarkers:'boolean',endpointHalo:'boolean',endpointCallout:'boolean',endpointPill:'boolean',verticalGrid:'boolean',gradientBars:'boolean',gridStyle:['dashed','solid','none']},provenance:['source','sourceUrl','asOf'],tableLimits:{rows:40,columns:8},chartLimits:{points:200,bars:20},editable:true};
  if(r.action==='table'||r.action==='chart')return require('./data-components.cjs')[r.action](r.spec);
  if(r.action==='components')return {types:Object.keys(componentDefaults),defaults:componentDefaults,shapes:require('./shapes.js').names,examples:[{type:'shape',shape:'circle',x:100,y:100,w:160,h:160,color:'#2455e8'},{type:'text',text:'Your message',x:300,y:100,w:600,h:120,size:48,color:'#112350'},{type:'ribbon',text:'New feature'},{type:'sticker',text:'New'},{type:'image',src:'studio-asset:logo'}],threeD:'For 3D objects read three_d_options.'};
  if(r.action==='component'){
    if(!Array.isArray(r.layers)||!r.layers.length||r.layers.length>50)throw Error('A component needs 1 to 50 layers');
    const s=C.blank();s.name=r.name;
    s.layers=r.layers.map(l=>{if(!l||!Object.hasOwn(componentDefaults,l.type))throw Error('Unsupported component layer');return C.layer(l.type,{...componentDefaults[l.type],...l,id:require('node:crypto').randomUUID()});});
    return run({action:'render',project:s});
  }
  if(r.action==='asset'){const src=Object.hasOwn(assets,r.name)?assets[r.name]:'';if(!/^data:image\/(png|jpeg|webp);base64,/.test(src))throw Error('Unknown Studio asset. Use one of: '+Object.keys(assets).filter(k=>/^data:image\/(png|jpeg|webp);/.test(assets[k])).join(', '));return src;}
  if(r.action==='list')return T.search(r.query||'').slice(0,r.query?300:150).map(({id,name,category,group,description})=>({id,name,category,group:group||'Basics',description}));
  if(r.action==='template'){
    const s=T.create(r.template_id,assets,{fresh:true});
    // Keep large embedded assets out of tool responses. The renderer restores them.
    for(const l of s.layers)if(l.type==='image'){
      const key=Object.keys(assets).find(k=>assets[k]===l.src);
      if(key)l.src='studio-asset:'+key;
    }
    return s;
  }
  if(r.action!=='render')throw Error('Unknown operation');
  const s=r.project;
  if(!s||!Array.isArray(s.layers))throw Error('A Studio project is required');
  for(const l of s.layers)if(l.type==='image'){
    if(typeof l.src!=='string')throw Error('Invalid image source');
    if(l.src.startsWith('studio-asset:')){
      const key=l.src.slice(13);
      if(!Object.hasOwn(assets,key))throw Error('Unknown Studio asset');
      l.src=assets[key];
    }else if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l.src))throw Error('Images must use a Studio asset or embedded PNG/JPEG/WebP');
  }
  C.validate(s);
  const warnings=[];
  for(const l of s.layers)if(l.type==='text'&&C.wrappedLines(l).length*l.size*1.22>l.h+3)warnings.push('Text may overflow: '+l.id);
  return {project:s,svg:C.svg(s),warnings};
}
if(require.main===module){
  try{const input=fs.readFileSync(0,'utf8');if(input.length>16000000)throw Error('Project exceeds 16 MB');process.stdout.write(JSON.stringify(run(JSON.parse(input))));}
  catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
}
module.exports={run};
