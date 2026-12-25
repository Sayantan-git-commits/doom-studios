(function(root){
'use strict';
// Data-driven artwork is composed entirely of editable Studio layers.
const C=root.StudioCore||(typeof require==='function'?require('./core.js'):null);
const presets={
  editorial:{ink:'#293737',muted:'#647575',accent:'#15995b',negative:'#bc4165',grid:'#e7eeee',header:'#15995b',headerText:'#ffffff',row:'#ffffff',alternate:'#f1f8f5',highlight:'#d5f4e3'},
  coastal:{ink:'#242954',muted:'#606480',accent:'#237de2',negative:'#c6427e',grid:'#c6c6e2',header:'#514c9d',headerText:'#ffffff',row:'#f2f4ff',alternate:'#e7e8fa',highlight:'#c9f5eb'},
  festive:{ink:'#fff1a4',muted:'#d3b8ed',accent:'#ef47ad',negative:'#8850dc',grid:'#433271',header:'#613b9d',headerText:'#fff1a4',row:'#271851',alternate:'#34205f',highlight:'#613b9d'},
  'mint-rose':{ink:'#163c36',muted:'#536b65',accent:'#19745c',negative:'#b84762',grid:'#d2e4dc',header:'#19745c',headerText:'#ffffff',row:'#f6fbf7',alternate:'#e7f4ec',highlight:'#ccebdc'},
  'ocean-amber':{ink:'#172d4a',muted:'#52657c',accent:'#286ca5',negative:'#a15b17',grid:'#d5e0ec',header:'#286ca5',headerText:'#ffffff',row:'#f6f9fd',alternate:'#e8f1fa',highlight:'#d4e9f7'}
};
const seriesPalettes={
  editorial:['#15995b','#1e56a0','#d97706','#bc4165','#6d4aff','#0f766e'],
  coastal:['#237de2','#514c9d','#15995b','#c6427e','#d97706','#0891b2'],
  festive:['#ef47ad','#38bdf8','#fbbf24','#34d399','#a78bfa','#fb7185'],
  'mint-rose':['#19745c','#286ca5','#d97706','#b84762','#7c3aed','#0d9488'],
  'ocean-amber':['#286ca5','#d97706','#15995b','#bc4165','#4f46e5','#0284c7']
};
const fail=m=>{throw Error(m);};
const isHex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
function number(v,name,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(name+' must be a finite number from '+min+' to '+max);return v;}
function text(v,name,max=180){if(typeof v!=='string'||!v.trim()||v.length>max)fail(name+' must be nonempty text, at most '+max+' characters');return v;}
function niceStep(span,targetTicks=5){const raw=span/targetTicks,power=10**Math.floor(Math.log10(raw||1));return ([1,2,5,10].find(v=>v*power>=raw)||10)*power;}
function makeFmt(spec){
  const decimals=number(spec.decimals??0,'decimals',0,6);if(!Number.isInteger(decimals))fail('decimals must be an integer');
  const prefix=spec.prefix??'';if(typeof prefix!=='string'||prefix.length>12)fail('Invalid prefix');
  const suffix=spec.suffix??'';if(typeof suffix!=='string'||suffix.length>12)fail('Invalid suffix');
  const signed=!!spec.signed;
  const val=v=>{const n=Math.abs(v)<1e-10?0:v,sign=signed&&n>0?'+':n<0?'-':'';return sign+prefix+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:decimals,minimumFractionDigits:decimals})+suffix;};
  const tick=(v,step)=>{const td=Math.min(6,Math.max(0,-Math.floor(Math.log10(step||1))));const n=Math.abs(v)<step*1e-8?0:v,sign=n<0?'-':'';return sign+prefix+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:td,minimumFractionDigits:td})+suffix;};
  return {decimals,prefix,suffix,signed,val,tick};
}
function parseAppearance(spec){
  const look=spec.appearance||{};
  if(look.showAllMarkers!==undefined&&typeof look.showAllMarkers!=='boolean')fail('showAllMarkers must be boolean');
  for(const k of ['endpointHalo','endpointCallout','endpointPill','verticalGrid','gradientBars','strokeGradient','lineGlow'])if(look[k]!==undefined&&typeof look[k]!=='boolean')fail(k+' must be boolean');
  if(look.gridStyle!==undefined&&!['dashed','solid','none'].includes(look.gridStyle))fail('gridStyle must be dashed, solid or none');
  if(look.strokeGradientDirection!==undefined&&!['horizontal','vertical'].includes(look.strokeGradientDirection))fail('strokeGradientDirection must be horizontal or vertical');
  const lineWidth=number(look.lineWidth??3,'lineWidth',1,12),markerRadius=number(look.markerRadius??5,'markerRadius',0,12);
  const fillOpacity=number(look.fillOpacity??.25,'fillOpacity',0,1),fillStartOpacity=number(look.fillStartOpacity??1,'fillStartOpacity',0,1),fillEndOpacity=number(look.fillEndOpacity??0,'fillEndOpacity',0,1);
  const fillMidOpacity=look.fillMidOpacity===undefined?undefined:number(look.fillMidOpacity,'fillMidOpacity',0,1);
  for(const k of ['fillColor','fillMidColor','fillEndColor','lineMidColor','lineEndColor','markerColor'])if(look[k]!==undefined&&!isHex(look[k]))fail('Invalid appearance color: '+k);
  return {look,lineWidth,markerRadius,fillOpacity,fillStartOpacity,fillMidOpacity,fillEndOpacity};
}
function parseReference(spec){
  if(spec.referenceLine===undefined||spec.referenceLine===null||spec.referenceLine==='')return null;
  const r=typeof spec.referenceLine==='number'?{value:spec.referenceLine}:spec.referenceLine;
  if(!r||typeof r!=='object')fail('Invalid referenceLine');
  const value=number(r.value,'referenceLine value',-1e15,1e15);
  const label=r.label===undefined?'':String(r.label).trim().slice(0,60);
  const color=r.color===undefined?null:(isHex(r.color)?r.color:fail('Invalid referenceLine color'));
  const align=r.align===undefined?'auto':(['left','right','auto'].includes(r.align)?r.align:fail('Invalid referenceLine align'));
  return {value,label,color,align};
}
function setup(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('A component spec is required');
  const preset=spec.preset||'editorial';if(!presets[preset])fail('Unknown preset');
  const style={...presets[preset],...(spec.style||{})};
  for(const key of Object.keys(presets.editorial))if(!isHex(style[key]))fail('Invalid color: '+key);
  if(spec.sourceUrl!==undefined&&(!/^https?:\/\/[^\s]+$/i.test(spec.sourceUrl)||spec.sourceUrl.length>2000))fail('sourceUrl must be an HTTP(S) link');
  if(spec.asOf!==undefined)text(spec.asOf,'asOf',100);
  const x=number(spec.x??60,'x',0,8000),y=number(spec.y??150,'y',0,8000),w=number(spec.w??1080,'w',300,8000);
  const size=number(spec.fontSize??24,'fontSize',12,60),font=spec.font||'Segoe UI';if(!C.fonts.includes(font))fail('Unsupported font');
  const id=(root.crypto?.randomUUID?root.crypto.randomUUID():C.layer('shape').id),layers=[];let seq=0;
  const add=(type,a)=>{const l=C.layer(type,{...a,id:id+'-'+seq++,componentId:id});layers.push(l);return l;};
  const label=(value,lx,ly,lw,sz,color=style.ink,align='left',weight=600)=>add('text',{name:String(value),text:String(value),x:lx,y:ly,w:lw,h:sz*1.25,size:sz,color,font,weight,align});
  const shape=(kind,sx,sy,sw,sh,color,extra={})=>add('shape',{name:kind,shape:kind,x:sx,y:sy,w:sw,h:sh,color,...extra});
  const seriesColors=[style.accent,...seriesPalettes[preset].filter(c=>c.toLowerCase()!==style.accent.toLowerCase())];
  const drawHeader=()=>{
    let top=0;
    if(spec.title){label(text(spec.title,'title'),x,y,w,size*1.2,style.ink,'left',700);top+=size*1.75;}
    if(spec.subtitle){label(text(spec.subtitle,'subtitle',220),x,y+top,w,size*.82,style.muted,'left',400);top+=size*1.2;}
    return top?top+8:0;
  };
  const drawFooter=(h)=>{
    if(spec.xLabel)label(text(spec.xLabel,'xLabel'),x,y+h-56,w,size*.75,style.muted,'center',500);
    const foot=[spec.source?'Source: '+text(spec.source,'source',240):'',spec.asOf||''].filter(Boolean).join('  •  ');
    if(foot)label(foot,x,y+h-26,w,size*.65,style.muted,'left',400);
  };
  const finish=(height,extra={})=>{
    const project=C.blank();project.canvas={width:Math.ceil(x+w+20),height:Math.ceil(y+height+20)};project.layers=layers;C.validate(project);
    layers[0].dataComponent={version:1,spec:JSON.parse(JSON.stringify(spec))};
    return {componentId:id,layers,bounds:{x,y,w,h:height},...extra,warnings:layers.filter(l=>l.type==='text'&&C.wrappedLines(l).length*l.size*1.22>l.h+3).map(l=>'Text may overflow: '+l.name),visual_review:'NOT_RUN'};
  };
  return {style,seriesColors,x,y,w,size,font,layers,add,label,shape,drawHeader,drawFooter,finish};
}
function drawBarRect(shape,x,y,w,h,color,name,gradient,horizontal,positive){
  if(!gradient||w<1||h<1)return shape('rectangle',x,y,w,h,color,{name});
  const pts=horizontal?(positive?[[0,0],[1,0],[1,1],[0,1]]:[[1,0],[0,0],[0,1],[1,1]]):(positive?[[0,1],[1,1],[1,0],[0,0]]:[[0,0],[1,0],[1,1],[0,1]]);
  return shape('data-polygon',x,y,w,h,color,{name,points:pts,gradient:true,gradientDirection:horizontal?'horizontal':'vertical',fillEndColor:color,fillStartOpacity:.68,fillEndOpacity:1});
}
function sparseIndices(labels,maxAuto=6){
  const nonEmpty=labels.map((l,i)=>l?i:-1).filter(i=>i>=0);
  if(nonEmpty.length>0&&nonEmpty.length<labels.length){
    if(nonEmpty.length<=9)return nonEmpty;
    return [...new Set(Array.from({length:7},(_,i)=>nonEmpty[Math.round(i*(nonEmpty.length-1)/6)]))];
  }
  const n=Math.min(maxAuto,labels.length);
  return [...new Set(Array.from({length:n},(_,i)=>Math.round(i*(labels.length-1)/Math.max(1,n-1))))];
}
function drawRefLine(b,px,py,pw,ph,Y,ymin,ymax,ref,fmt,pts){
  if(!ref||ref.value<ymin||ref.value>ymax)return;
  const ry=Y(ref.value),col=ref.color||b.style.muted;
  b.shape('line',px,ry,pw,1,col,{dashArray:'6 4',strokeWidth:1.5,name:'Reference line'});
  const tag=ref.label||(fmt?fmt.val(ref.value):String(ref.value));
  if(tag){
    const lblW=Math.min(pw*.55,Math.max(120,tag.length*b.size*.45+16));
    let side=ref.align||'auto';
    if(side==='auto'){
      const endY=pts?.length?Y(pts.at(-1).y):null,startY=pts?.length?Y(pts[0].y):null;
      const endClose=endY!==null&&Math.abs(endY-ry)<b.size*2.2;
      const startClose=startY!==null&&Math.abs(startY-ry)<b.size*2.2;
      side=(endClose&&(!startClose||Math.abs(endY-ry)<Math.abs(startY-ry)))?'left':'right';
    }
    const targetY=side==='left'?pts?.[0]?.y:pts?.at(-1)?.y;
    const placeBelow=targetY!==undefined&&Y(targetY)<ry?true:(ry-py<=b.size*1.1);
    const ly=placeBelow?Math.min(py+ph-b.size*.95,ry+4):Math.max(py,ry-b.size*.95);
    b.label(tag,side==='left'?px+8:px+pw-lblW,ly,lblW,b.size*.68,col,side==='left'?'left':'right',600);
  }
}
function table(spec){
  const b=setup(spec),{style:s,x,y,w,size,label,shape}=b,{columns,rows}=spec;
  if(!Array.isArray(columns)||columns.length<1||columns.length>8)fail('Use 1 to 8 columns');
  if(!Array.isArray(rows)||rows.length<1||rows.length>40)fail('Use 1 to 40 rows');
  const keys=new Set();columns.forEach(c=>{text(c.key,'Column key');text(c.label,'Column label');if(keys.has(c.key))fail('Duplicate column key');keys.add(c.key);if(c.align&&!['left','center','right'].includes(c.align))fail('Invalid column alignment');});
  const weights=columns.map(c=>number(c.width??1,'Column width',0.01,100)),total=weights.reduce((a,b)=>a+b,0),widths=weights.map(v=>v/total*w);
  const pad=number(spec.padding??18,'padding',4,50),rh=number(spec.rowHeight??72,'rowHeight',32,500);
  if(widths.some(v=>v<=pad*2+size))fail('Columns are too narrow for this font and padding');
  const highlights=spec.highlightRows||[];if(!Array.isArray(highlights)||highlights.some(v=>!Number.isInteger(v)||v<0||v>=rows.length))fail('Invalid highlight row index');
  const opacity=number(spec.fillOpacity??1,'fillOpacity',0,1);
  let cy=y;
  const drawRow=(values,header,index)=>{
    const sizes=values.map((v,i)=>{const l=C.text(v,0,0,size,s.ink,{w:widths[i]-pad*2,font:b.font,weight:header?700:600});return C.wrappedLines(l).length*size*1.22;});
    const height=Math.max(rh,...sizes.map(v=>v+pad*2));
    shape('rectangle',x,cy,w,height,header?s.header:highlights.includes(index)?s.highlight:index%2?s.alternate:s.row,{opacity:header?1:opacity,name:header?'Table header':'Table row '+index});
    let cx=x;values.forEach((v,i)=>{const l=label(v,cx+pad,cy+(height-sizes[i])/2,widths[i]-pad*2,size,header?s.headerText:s.ink,columns[i].align||'left',header?700:600);l.h=sizes[i]+2;l.name=(header?'Header: ':'Cell: ')+columns[i].key;cx+=widths[i];});
    cy+=height;shape('line',x,cy,w,1,s.grid);
  };
  drawRow(columns.map(c=>c.label),true,-1);
  rows.forEach((r,i)=>{if(!r||typeof r!=='object'||Array.isArray(r))fail('Rows must be objects');drawRow(columns.map(c=>{const v=r[c.key];if(v===null||v===undefined)return '—';if(typeof v==='number'){number(v,'Cell',-1e15,1e15);return String(v);}if(typeof v!=='string'||v.length>500)fail('Cells must be text, finite numbers or null');return v||'—';}),false,i);});
  return b.finish(cy-y,{kind:'table'});
}
function normalizeCatRows(data,fallbackY=true){
  return data.map(d=>{
    if(!d||typeof d!=='object')fail('Invalid data point');
    const lbl=d.label!==undefined?d.label:(fallbackY&&d.x!==undefined?String(d.x):undefined);
    const val=d.value!==undefined?d.value:(fallbackY?d.y:undefined);
    if(d.color!==undefined&&!isHex(d.color))fail('Invalid category color');
    return {label:text(lbl,'Category',60),value:number(val,'value',-1e15,1e15),color:d.color,isTotal:!!d.isTotal};
  });
}
function multiSeriesFromSpec(spec){
  const type=spec.type;
  if(Array.isArray(spec.series)&&spec.series.length){
    if(spec.series.length>8)fail('Use at most 8 series');
    return {kind:'lines',series:spec.series.map((ser,idx)=>{
      const name=text(ser?.name||`Series ${idx+1}`,'Series name',60);
      if(ser.color!==undefined&&!isHex(ser.color))fail('Invalid series color');
      if(!Array.isArray(ser.data)||!ser.data.length||ser.data.length>200)fail('Each series needs 1 to 200 points');
      const pts=ser.data.map((d,i)=>{const lbl=d.label===undefined?String(d.x):d.label===''?'':text(d.label,'Point label',60);return {x:number(d.x,'x value',-1e15,1e15),y:number(d.y,'y value',-1e15,1e15),label:lbl};});
      if(pts.some((p,i)=>i&&p.x<=pts[i-1].x))fail('Series x values must be strictly increasing');
      return {name,color:ser.color,pts};
    })};
  }
  const data=spec.data;if(!Array.isArray(data)||!data.length||data.length>200)fail('Use 1 to 200 data points');
  const keys=[];for(const row of data)for(const k of Object.keys(row))if(!keys.includes(k))keys.push(k);
  const lblCol=spec.labelColumn&&keys.includes(spec.labelColumn)?spec.labelColumn:keys.find(k=>data.some(r=>typeof r[k]==='string'))||keys.find(k=>/^(label|category|name|date|day|x)$/i.test(k))||keys[0];
  let vCols=Array.isArray(spec.valueColumns)&&spec.valueColumns.length?spec.valueColumns:keys.filter(k=>k!==lblCol&&!(type==='multi-line'&&k==='x'&&keys.some(o=>o!=='x'&&o!==lblCol))&&data.every(r=>typeof r[k]==='number'&&Number.isFinite(r[k])));
  if(!vCols.length)vCols=keys.filter(k=>k!==lblCol);
  if(!vCols.length)fail('Need at least 1 numeric column');
  if(type==='multi-line'){
    return {kind:'lines',series:vCols.slice(0,6).map(col=>({
      name:col,color:undefined,
      pts:data.map((r,i)=>{
        const rawX=r.x!==undefined?r.x:(typeof r[lblCol]==='number'?r[lblCol]:i);
        const lbl=r.label!==undefined?(r.label===''?'':text(String(r.label),'Point label',60)):(r[lblCol]!==undefined?String(r[lblCol]):String(rawX));
        return {x:number(Number(rawX),'x value',-1e15,1e15),y:number(r[col],col,-1e15,1e15),label:lbl};
      })
    }))};
  }
  if(data.length>20)fail('Bar charts support at most 20 categories');
  return {kind:'bars',vCols:vCols.slice(0,6),rows:data.map((r,i)=>({label:text(String(r[lblCol]??`#${i+1}`),'Category',60),values:vCols.slice(0,6).map(c=>number(r[c],c,-1e15,1e15))}))};
}
function drawLegend(b,items,yTop){
  let cx=b.x,cy=yTop;const sz=b.size*.76;
  items.forEach(it=>{
    const iw=Math.min(b.w*.45,it.name.length*sz*.58+36);
    if(cx+iw>b.x+b.w){cx=b.x;cy+=sz*1.5;}
    b.shape('circle',cx,cy+sz*.18,sz*.7,sz*.7,it.color,{name:'Legend: '+it.name});
    b.label(it.name,cx+sz*.95,cy,iw-sz,sz,b.style.ink,'left',600);
    cx+=iw+10;
  });
  return cy-yTop+sz*1.35;
}
function chart(spec){
  if(['horizontal-bar','lollipop','proportion'].includes(spec?.type))return categoricalChart(spec);
  if(spec?.type==='donut')return donutChart(spec);
  if(spec?.type==='waterfall')return waterfallChart(spec);
  if(['grouped-bar','stacked-bar','multi-line'].includes(spec?.type))return multiChart(spec);
  const b=setup(spec),{style:s,x,y,w,size,label,shape}=b,type=spec.type||'area';
  if(!['bar','line','area','scatter','step'].includes(type))fail('Unsupported chart type');
  if(spec.interpolation!==undefined&&!['linear','monotone'].includes(spec.interpolation))fail('Use linear or monotone interpolation');
  if(spec.interpolation==='monotone'&&!['line','area'].includes(type))fail('Curves are only supported for line and area charts');
  const {look,lineWidth,markerRadius,fillOpacity,fillStartOpacity,fillMidOpacity,fillEndOpacity}=parseAppearance(spec);
  const ref=parseReference(spec),fmt=makeFmt(spec);
  const data=spec.data;if(!Array.isArray(data)||data.length<1||data.length>200)fail('Use 1 to 200 data points');
  if(type==='bar'&&data.length>20)fail('Bar charts support at most 20 categories');
  const h=number(spec.h??520,'h',300,4000);
  const pts=data.map((d,i)=>{if(!d||typeof d!=='object')fail('Invalid data point');const lbl=d.label===undefined?String(d.x):(d.label===''?'':text(d.label,'Point label',60));return {x:type==='bar'?i:number(d.x,'x value',-1e15,1e15),y:number(type==='bar'?d.value:d.y,'y value',-1e15,1e15),label:type==='bar'?text(d.label,'Bar label',60):lbl};});
  if(['line','area','step'].includes(type)&&pts.some((p,i)=>i&&p.x<=pts[i-1].x))fail('Line and area x values must be strictly increasing');
  let ymin=Math.min(...pts.map(p=>p.y)),ymax=Math.max(...pts.map(p=>p.y));
  if(ref&&spec.yMin===undefined&&spec.yMax===undefined){ymin=Math.min(ymin,ref.value);ymax=Math.max(ymax,ref.value);}
  if(type==='bar'){ymin=Math.min(0,ymin);ymax=Math.max(0,ymax);}else {const pad=(ymax-ymin||Math.abs(ymax)||1)*.08;ymin-=pad;ymax+=pad;}
  if(ymin===ymax){ymin-=1;ymax+=1;}
  if(spec.yMin!==undefined)ymin=number(spec.yMin,'yMin',-1e15,1e15);if(spec.yMax!==undefined)ymax=number(spec.yMax,'yMax',-1e15,1e15);
  if(ymin>=ymax||pts.some(p=>p.y<ymin||p.y>ymax))fail('Y bounds must contain all data and have a positive range');
  if(type==='bar'&&(ymin>0||ymax<0))fail('Bar axes must include zero');
  const step=niceStep(ymax-ymin);
  if(spec.yMin===undefined)ymin=Math.floor(ymin/step)*step;
  if(spec.yMax===undefined)ymax=Math.ceil(ymax/step)*step;
  const titleH=b.drawHeader();
  const left=Math.max(85,...[ymin,ymax].map(v=>fmt.tick(v,step).length*size*.58+16));
  const px=x+left,py=y+titleH+22,pw=w-left-25,ph=h-titleH-150;
  if(pw<120||ph<80)fail('Plot area too small for axis labels');
  let xmin=Math.min(...pts.map(p=>p.x)),xmax=Math.max(...pts.map(p=>p.x));if(xmin===xmax){xmin-=.5;xmax+=.5;}
  const X=v=>px+(v-xmin)/(xmax-xmin)*pw,Y=v=>py+(ymax-v)/(ymax-ymin)*ph;
  const gridStyle=look.gridStyle||(type==='bar'?'solid':'dashed');
  const dash=gridStyle==='dashed'?'4 4':undefined;
  if(gridStyle!=='none'){
    for(let i=0,v=Math.ceil(ymin/step)*step;v<=ymax+step*1e-8&&i<12;i++,v+=step){const yy=Y(Math.min(v,ymax));shape('line',px,yy,pw,1,s.grid,{strokeWidth:1,dashArray:dash});label(fmt.tick(v,step),x,yy-size*.6,left-15,size*.75,s.muted,'right',400);}
  }else{
    for(let i=0,v=Math.ceil(ymin/step)*step;v<=ymax+step*1e-8&&i<12;i++,v+=step){const yy=Y(Math.min(v,ymax));label(fmt.tick(v,step),x,yy-size*.6,left-15,size*.75,s.muted,'right',400);}
  }
  const baseline=Y(Math.max(ymin,Math.min(ymax,0)));
  if(type==='bar'){
    shape('line',px,baseline,pw,2,s.muted,{strokeWidth:2});
    const slot=pw/pts.length;
    pts.forEach((p,i)=>{const xx=px+slot*(i+.22),yy=Y(p.y),bw=slot*.56;drawBarRect(shape,xx,Math.min(yy,baseline),bw,Math.max(.5,Math.abs(baseline-yy)),p.y<0?s.negative:s.accent,'Bar: '+p.label,!!look.gradientBars,false,p.y>=0);label(fmt.val(p.y),px+slot*i,p.y>=0?yy-size*1.3:yy+3,slot,size*.8,s.ink,'center',700);const l=label(p.label,px+slot*i,py+ph+44,slot,size*.75,s.muted,'center',500);l.h=size*2.6;});
  }else{
    const indices=sparseIndices(pts.map(p=>p.label));
    if(gridStyle!=='none'&&(look.verticalGrid??(type==='area'||type==='line'))){
      indices.forEach(i=>shape('line',X(pts[i].x),py,1,ph,s.grid,{strokeWidth:1,dashArray:dash||'4 4',name:'VGrid'}));
    }
    drawRefLine(b,px,py,pw,ph,Y,ymin,ymax,ref,fmt,pts);
    const normalized=pts.map(p=>[(X(p.x)-px)/pw,(Y(p.y)-py)/ph]);
    const curve=spec.interpolation==='monotone';
    if(type==='area'&&pts.length>1){
      const areaExtras={points:curve?normalized:[[normalized[0][0],1],...normalized,[normalized.at(-1)[0],1]],opacity:fillOpacity,gradient:true,name:'Area fill',fillEndColor:look.fillEndColor||s.accent,fillStartOpacity,fillEndOpacity};
      if(look.fillMidColor)areaExtras.fillMidColor=look.fillMidColor;
      if(fillMidOpacity!==undefined)areaExtras.fillMidOpacity=fillMidOpacity;
      shape(curve?'data-area':'data-polygon',px,py,pw,ph,look.fillColor||s.accent,areaExtras);
    }
    let drawn=normalized;
    if(type==='step')drawn=normalized.flatMap((p,i)=>i?[[p[0],normalized[i-1][1]],p]:[p]);
    if(type!=='scatter'&&pts.length>1){
      const lineExtras={points:drawn,strokeWidth:lineWidth,name:'Data series'};
      if(look.strokeGradient||look.lineEndColor){lineExtras.strokeGradient=true;lineExtras.strokeGradientDirection=look.strokeGradientDirection||'horizontal';}
      if(look.lineMidColor)lineExtras.lineMidColor=look.lineMidColor;
      if(look.lineEndColor)lineExtras.lineEndColor=look.lineEndColor;
      if(look.lineGlow)lineExtras.lineGlow=true;
      shape(curve?'data-curve':'data-line',px,py,pw,ph,s.accent,lineExtras);
    }
    const mCol=look.markerColor||look.lineEndColor||s.accent,halo=look.endpointHalo!==false;
    pts.forEach((p,i)=>{const isLast=i===pts.length-1;if(markerRadius&&(type==='scatter'||look.showAllMarkers||isLast)){if(isLast&&halo&&type!=='scatter'){shape('circle',X(p.x)-markerRadius*2.35,Y(p.y)-markerRadius*2.35,markerRadius*4.7,markerRadius*4.7,mCol,{opacity:.18,name:'Endpoint halo'});shape('circle',X(p.x)-markerRadius*1.42,Y(p.y)-markerRadius*1.42,markerRadius*2.84,markerRadius*2.84,'#ffffff',{name:'Endpoint ring'});}shape('circle',X(p.x)-markerRadius,Y(p.y)-markerRadius,markerRadius*2,markerRadius*2,mCol,{name:'Point: '+p.label});}});
    if((look.endpointCallout||spec.showValues)&&pts.length&&type!=='scatter'){
      const last=pts.at(-1),lblTxt=fmt.val(last.y),cw=Math.max(96,lblTxt.length*size*.56+18),cx=Math.min(px+pw-cw,Math.max(px,X(last.x)-cw*.5)),pillH=Math.round(size*1.16),cy=Math.max(py,Y(last.y)-size*1.62);
      if(look.endpointPill)shape('rounded',cx,cy,cw,pillH,'#ffffff',{stroke:mCol,strokeWidth:1.6,opacity:.96,name:'Endpoint pill'});
      label(lblTxt,cx,cy+Math.round(size*.12),cw,size*.82,mCol,'center',700);
    }
    indices.forEach(i=>{if(pts[i].label)label(pts[i].label,X(pts[i].x)-55,py+ph+18,110,size*.75,s.muted,'center',500);});
  }
  b.drawFooter(h);
  return b.finish(h,{kind:'chart',type,domain:{x:[xmin,xmax],y:[ymin,ymax]},plotBounds:{x:px,y:py,w:pw,h:ph},baseline,interpolation:spec.interpolation||'linear'});
}
function multiChart(spec){
  const b=setup(spec),{style:s,seriesColors,x,y,w,size,label,shape}=b,type=spec.type;
  const {look,lineWidth,markerRadius}=parseAppearance(spec);
  const ref=parseReference(spec),fmt=makeFmt(spec);
  const h=number(spec.h??540,'h',320,4000);
  const parsed=multiSeriesFromSpec(spec);
  const titleH=b.drawHeader();
  if(parsed.kind==='lines'){
    const series=parsed.series.map((ser,idx)=>({...ser,color:ser.color||seriesColors[idx%seriesColors.length]}));
    const legH=drawLegend(b,series,y+titleH+4);
    const allPts=series.flatMap(ser=>ser.pts);
    let ymin=Math.min(...allPts.map(p=>p.y)),ymax=Math.max(...allPts.map(p=>p.y));
    if(ref&&spec.yMin===undefined&&spec.yMax===undefined){ymin=Math.min(ymin,ref.value);ymax=Math.max(ymax,ref.value);}
    const pad=(ymax-ymin||Math.abs(ymax)||1)*.08;ymin-=pad;ymax+=pad;if(ymin===ymax){ymin-=1;ymax+=1;}
    if(spec.yMin!==undefined)ymin=number(spec.yMin,'yMin',-1e15,1e15);if(spec.yMax!==undefined)ymax=number(spec.yMax,'yMax',-1e15,1e15);
    if(ymin>=ymax||allPts.some(p=>p.y<ymin||p.y>ymax))fail('Y bounds must contain all data');
    const step=niceStep(ymax-ymin);
    if(spec.yMin===undefined)ymin=Math.floor(ymin/step)*step;if(spec.yMax===undefined)ymax=Math.ceil(ymax/step)*step;
    const endTexts=series.map(ser=>fmt.val(ser.pts.at(-1).y));
    const rightGutter=spec.showValues===false?25:Math.max(95,...endTexts.map(t=>t.length*size*.55+22));
    const left=Math.max(85,...[ymin,ymax].map(v=>fmt.tick(v,step).length*size*.58+16));
    const topGap=Math.max(28,Math.round(size*1.25)),px=x+left,py=y+titleH+legH+topGap,pw=w-left-rightGutter,ph=h-titleH-legH-132-topGap;
    if(pw<120||ph<80)fail('Plot area too small for multi-line labels');
    let xmin=Math.min(...allPts.map(p=>p.x)),xmax=Math.max(...allPts.map(p=>p.x));if(xmin===xmax){xmin-=.5;xmax+=.5;}
    const X=v=>px+(v-xmin)/(xmax-xmin)*pw,Y=v=>py+(ymax-v)/(ymax-ymin)*ph;
    const dash=(look.gridStyle||'dashed')==='dashed'?'4 4':undefined;
    if(look.gridStyle!=='none'){
      for(let i=0,v=Math.ceil(ymin/step)*step;v<=ymax+step*1e-8&&i<12;i++,v+=step){const yy=Y(Math.min(v,ymax));shape('line',px,yy,pw,1,s.grid,{strokeWidth:1,dashArray:dash});label(fmt.tick(v,step),x,yy-size*.6,left-15,size*.75,s.muted,'right',400);}
    }
    const basePts=series[0].pts,indices=sparseIndices(basePts.map(p=>p.label));
    if(look.gridStyle!=='none'&&(look.verticalGrid??true))indices.forEach(i=>shape('line',X(basePts[i].x),py,1,ph,s.grid,{strokeWidth:1,dashArray:dash||'4 4',name:'VGrid'}));
    drawRefLine(b,px,py,pw,ph,Y,ymin,ymax,ref,fmt,basePts);
    const curve=spec.interpolation==='monotone',endpoints=[];
    series.forEach(ser=>{
      const norm=ser.pts.map(p=>[(X(p.x)-px)/pw,(Y(p.y)-py)/ph]);
      if(ser.pts.length>1)shape(curve?'data-curve':'data-line',px,py,pw,ph,ser.color,{points:norm,strokeWidth:lineWidth,lineGlow:!!look.lineGlow,name:'Series: '+ser.name});
      const last=ser.pts.at(-1),lx=X(last.x),ly=Y(last.y);
      if(markerRadius){shape('circle',lx-markerRadius*1.35,ly-markerRadius*1.35,markerRadius*2.7,markerRadius*2.7,'#ffffff',{name:'End ring: '+ser.name});shape('circle',lx-markerRadius,ly-markerRadius,markerRadius*2,markerRadius*2,ser.color,{name:'End: '+ser.name});}
      endpoints.push({y:ly,x:lx,val:fmt.val(last.y),color:ser.color});
    });
    if(spec.showValues!==false){
      endpoints.sort((a,b)=>a.y-b.y);
      const minGap=size*.92;
      for(let i=1;i<endpoints.length;i++)if(endpoints[i].y-endpoints[i-1].y<minGap)endpoints[i].y=endpoints[i-1].y+minGap;
      endpoints.forEach(ep=>label(ep.val,ep.x+10,ep.y-size*.55,rightGutter-12,size*.78,ep.color,'left',700));
    }
    indices.forEach(i=>{if(basePts[i].label)label(basePts[i].label,X(basePts[i].x)-55,py+ph+18,110,size*.75,s.muted,'center',500);});
    b.drawFooter(h);
    return b.finish(h,{kind:'chart',type,domain:{x:[xmin,xmax],y:[ymin,ymax]},plotBounds:{x:px,y:py,w:pw,h:ph}});
  }
  const {vCols,rows}=parsed,isStacked=type==='stacked-bar';
  const items=vCols.map((name,idx)=>({name,color:seriesColors[idx%seriesColors.length]}));
  const legH=drawLegend(b,items,y+titleH+4);
  let ymin=0,ymax=0;
  if(isStacked){
    rows.forEach(r=>{const pos=r.values.filter(v=>v>=0).reduce((a,b)=>a+b,0),neg=r.values.filter(v=>v<0).reduce((a,b)=>a+b,0);ymin=Math.min(ymin,neg);ymax=Math.max(ymax,pos);});
  }else{
    const all=rows.flatMap(r=>r.values);ymin=Math.min(0,...all);ymax=Math.max(0,...all);
  }
  if(ymin===ymax)ymax=ymin+1;
  const step=niceStep(ymax-ymin);ymin=Math.floor(ymin/step)*step;ymax=Math.ceil(ymax/step)*step;
  const left=Math.max(85,...[ymin,ymax].map(v=>fmt.tick(v,step).length*size*.58+16));
  const topGap=Math.max(28,Math.round(size*1.25)),px=x+left,py=y+titleH+legH+topGap,pw=w-left-25,ph=h-titleH-legH-132-topGap;
  if(pw<120||ph<80)fail('Plot area too small');
  const Y=v=>py+(ymax-v)/(ymax-ymin)*ph,baseline=Y(0);
  for(let i=0,v=Math.ceil(ymin/step)*step;v<=ymax+step*1e-8&&i<12;i++,v+=step){const yy=Y(Math.min(v,ymax));shape('line',px,yy,pw,1,s.grid,{strokeWidth:1});label(fmt.tick(v,step),x,yy-size*.6,left-15,size*.75,s.muted,'right',400);}
  shape('line',px,baseline,pw,2,s.muted,{strokeWidth:2});
  const slot=pw/rows.length;
  rows.forEach((r,rIdx)=>{
    if(isStacked){
      let posBase=0,negBase=0;const bw=slot*.54,bx=px+slot*rIdx+(slot-bw)/2;
      r.values.forEach((v,cIdx)=>{const col=items[cIdx].color;if(v>=0){const y0=Y(posBase+v),y1=Y(posBase);drawBarRect(shape,bx,y0,bw,Math.max(.5,y1-y0),col,`${r.label}: ${items[cIdx].name}`,false,false,true);posBase+=v;}else{const y0=Y(negBase),y1=Y(negBase+v);drawBarRect(shape,bx,y0,bw,Math.max(.5,y1-y0),col,`${r.label}: ${items[cIdx].name}`,false,false,false);negBase+=v;}});
    }else{
      const inner=slot*.74,bw=inner/vCols.length*.88,gap=inner/vCols.length;
      r.values.forEach((v,cIdx)=>{const bx=px+slot*rIdx+slot*.13+cIdx*gap,yy=Y(v);drawBarRect(shape,bx,Math.min(yy,baseline),bw,Math.max(.5,Math.abs(baseline-yy)),items[cIdx].color,`${r.label}: ${items[cIdx].name}`,!!look.gradientBars,false,v>=0);if(rows.length*vCols.length<=16&&spec.showValues!==false)label(fmt.val(v),bx-6,v>=0?yy-size*1.1:yy+3,bw+12,size*.66,s.ink,'center',700);});
    }
    const lbl=label(r.label,px+slot*rIdx,py+ph+24,slot,size*.75,s.muted,'center',500);lbl.h=size*2.4;
  });
  b.drawFooter(h);
  return b.finish(h,{kind:'chart',type,domain:{y:[ymin,ymax]},plotBounds:{x:px,y:py,w:pw,h:ph},baseline});
}
function waterfallChart(spec){
  const b=setup(spec),{style:s,x,y,w,size,label,shape}=b,fmt=makeFmt(spec),h=number(spec.h??520,'h',300,4000);
  const data=spec.data;if(!Array.isArray(data)||data.length<1||data.length>20)fail('Use 1 to 20 waterfall steps');
  const rows=normalizeCatRows(data,true);
  let run=0,ymin=0,ymax=0;
  const bars=rows.map(r=>{
    const start=r.isTotal?0:run,end=r.isTotal?r.value:run+r.value;
    if(!r.isTotal)run=end;
    ymin=Math.min(ymin,start,end);ymax=Math.max(ymax,start,end);
    return {...r,start,end};
  });
  if(ymin===ymax)ymax=ymin+1;
  const step=niceStep(ymax-ymin);ymin=Math.floor(ymin/step)*step;ymax=Math.ceil(ymax/step)*step;
  const titleH=b.drawHeader(),left=Math.max(85,...[ymin,ymax].map(v=>fmt.tick(v,step).length*size*.58+16));
  const px=x+left,py=y+titleH+24,pw=w-left-25,ph=h-titleH-150;
  if(pw<120||ph<80)fail('Plot area too small');
  const Y=v=>py+(ymax-v)/(ymax-ymin)*ph,baseline=Y(0),slot=pw/bars.length;
  for(let i=0,v=Math.ceil(ymin/step)*step;v<=ymax+step*1e-8&&i<12;i++,v+=step){const yy=Y(Math.min(v,ymax));shape('line',px,yy,pw,1,s.grid,{strokeWidth:1,dashArray:'4 4'});label(fmt.tick(v,step),x,yy-size*.6,left-15,size*.75,s.muted,'right',400);}
  shape('line',px,baseline,pw,2,s.muted,{strokeWidth:2});
  bars.forEach((bar,i)=>{
    const bx=px+slot*(i+.2),bw=slot*.6,y0=Y(Math.max(bar.start,bar.end)),y1=Y(Math.min(bar.start,bar.end));
    const col=bar.color||(bar.isTotal?s.ink:(bar.value<0?s.negative:s.accent));
    shape('rectangle',bx,y0,bw,Math.max(1,y1-y0),col,{name:'Bar: '+bar.label});
    if(i<bars.length-1){const cy=Y(bar.end);shape('line',bx+bw,cy,slot*.4,1,s.muted,{strokeWidth:1.2,dashArray:'3 3',name:'Bridge'});}
    label(fmt.val(bar.value),px+slot*i,bar.end>=bar.start?y0-size*1.25:y1+4,slot,size*.78,col,'center',700);
    const l=label(bar.label,px+slot*i,py+ph+24,slot,size*.74,s.muted,'center',500);l.h=size*2.4;
  });
  b.drawFooter(h);
  return b.finish(h,{kind:'chart',type:'waterfall',domain:{y:[ymin,ymax]},plotBounds:{x:px,y:py,w:pw,h:ph},baseline});
}
function donutChart(spec){
  const b=setup(spec),{style:s,seriesColors,x,y,w,size,label,shape}=b,fmt=makeFmt(spec),h=number(spec.h??500,'h',280,4000);
  const data=spec.data;if(!Array.isArray(data)||data.length<1||data.length>10)fail('Donut requires 1 to 10 categories');
  const rows=normalizeCatRows(data,true);
  if(rows.some(r=>r.value<0))fail('Donut values cannot be negative');
  const total=rows.reduce((n,r)=>n+r.value,0);if(!Number.isFinite(total)||total<=0)fail('Donut requires a positive total');
  const titleH=b.drawHeader(),top=y+titleH+16,availH=h-titleH-68,sideLegend=w>=620;
  const diam=sideLegend?Math.min(availH,w*.48):Math.min(availH*.58,w*.75);
  if(diam<120)fail('Increase chart width or height for donut');
  const dx=sideLegend?x+10:x+(w-diam)/2,dy=top+(sideLegend?(availH-diam)/2:0);
  let angle=0;
  rows.forEach((r,i)=>{
    const span=r.value/total*360,col=r.color||seriesColors[i%seriesColors.length];
    if(span>0.1)shape('data-arc',dx,dy,diam,diam,col,{startAngle:angle,endAngle:angle+span,innerRatio:.58,name:'Slice: '+r.label});
    angle+=span;
  });
  label(fmt.val(total),dx+diam*.18,dy+diam*.38,diam*.64,size*1.25,s.ink,'center',700);
  label(spec.centerLabel||'TOTAL',dx+diam*.2,dy+diam*.57,diam*.6,size*.66,s.muted,'center',700);
  const lx=sideLegend?dx+diam+38:x+10,lw=sideLegend?w-(lx-x):w-20;
  const rowGap=Math.min(size*1.85,Math.max(size*1.3,(sideLegend?availH:availH-diam-16)/rows.length));
  const lyStart=sideLegend?top+Math.max(0,(availH-rows.length*rowGap)/2):dy+diam+22;
  rows.forEach((r,i)=>{
    const ry=lyStart+i*rowGap,col=r.color||seriesColors[i%seriesColors.length],pct=(100*r.value/total).toFixed(0)+'%';
    shape('circle',lx,ry+size*.22,size*.62,size*.62,col,{name:'Key: '+r.label});
    label(`${r.label}  ·  ${fmt.val(r.value)} (${pct})`,lx+size*.95,ry,lw-size,size*.82,s.ink,'left',600);
  });
  b.drawFooter(h);
  return b.finish(h,{kind:'chart',type:'donut',total,plotBounds:{x:dx,y:dy,w:diam,h:diam}});
}
// Categorical plots share a true zero baseline. Proportions are normalized only
// after validating nonnegative data; the original counts stay in the saved spec.
function categoricalChart(spec){
  const b=setup(spec),{style:s,x,y,w,size,label,shape}=b,type=spec.type;
  const {look}=parseAppearance(spec),fmt=makeFmt(spec);
  const h=number(spec.h??480,'h',220,4000),data=spec.data;
  if(!Array.isArray(data)||data.length<1||data.length>20)fail('Use 1 to 20 categories');
  const rows=normalizeCatRows(data,false);
  const titleH=b.drawHeader(),top=y+titleH+18;
  if(type==='proportion'){
    if(rows.length>6||rows.some(d=>d.value<0))fail('Proportions require 1 to 6 nonnegative categories');
    const total=rows.reduce((n,d)=>n+d.value,0);if(!Number.isFinite(total)||total<=0)fail('Proportions need a positive total');
    const palette=[s.accent,s.negative,'#337db5','#a97814','#6656ab','#4e7677'];
    const bh=Math.min(66,h-(top-y)-rows.length*size*1.4-49);if(bh<18)fail('Increase chart height to fit the proportion legend');let offset=0;
    rows.forEach((d,i)=>{const width=w*d.value/total;
      if(width>0)shape('rectangle',x+offset,top,width,bh,d.color||palette[i],{name:'Proportion: '+d.label});
      offset+=width;
      label(d.label+'  '+fmt.val(d.value)+' ('+(100*d.value/total).toFixed(0)+'%)',x,top+bh+14+i*size*1.4,w,size*.85,s.ink,'left',600);
    });
    if(top+bh+14+rows.length*size*1.4>y+h-35)fail('Increase chart height to fit the proportion legend');
    b.drawFooter(h);
    return b.finish(h,{kind:'chart',type,total,domain:{x:[0,total]},plotBounds:{x,y:top,w,h:bh}});
  }
  let min=Math.min(0,...rows.map(d=>d.value)),max=Math.max(0,...rows.map(d=>d.value));
  if(min===max){min=-1;max=1;}
  if(spec.xMin!==undefined)min=number(spec.xMin,'xMin',-1e15,1e15);
  if(spec.xMax!==undefined)max=number(spec.xMax,'xMax',-1e15,1e15);
  if(min>0||max<0||min>=max||rows.some(d=>d.value<min||d.value>max))fail('X bounds must include zero and all values');
  const step=niceStep(max-min,6);
  if(spec.xMin===undefined)min=Math.floor(min/step)*step;
  if(spec.xMax===undefined)max=Math.ceil(max/step)*step;
  const left=number(spec.labelWidth??Math.min(w*.29,240),'labelWidth',70,w*.5),right=90;
  const valueGutter=min<0?80:0;
  const px=x+left+valueGutter,pw=w-left-right-valueGutter,ph=h-(top-y)-90;
  if(pw<100||ph/rows.length<size*1.45)fail('Increase chart width or height to fit labels');
  const X=v=>px+(v-min)/(max-min)*pw,baseline=X(0),slot=ph/rows.length;
  for(let i=0,v=Math.ceil(min/step)*step;v<=max+step*1e-8&&i<12;i++,v+=step){
    const xx=X(v);shape('rectangle',xx,top,1,ph,s.grid);
    label(fmt.tick(v,step),xx-40,top+ph+10,80,size*.7,s.muted,'center',400);
  }
  shape('rectangle',baseline,top,2,ph,s.muted,{name:'Zero baseline'});
  rows.forEach((d,i)=>{const yy=top+slot*(i+.5),xx=X(d.value),color=d.color||(d.value<0?s.negative:s.accent);
    label(d.label,x,yy-size*.6,left-16,size*.85,s.ink,'left',600);
    if(type==='lollipop')shape('rectangle',Math.min(xx,baseline),yy-1.5,Math.abs(xx-baseline),3,color,{name:'Bar: '+d.label});
    else drawBarRect(shape,Math.min(xx,baseline),yy-slot*.22,Math.abs(xx-baseline),slot*.44,color,'Bar: '+d.label,!!look.gradientBars,true,d.value>=0);
    if(type==='lollipop')shape('circle',xx-6,yy-6,12,12,color,{name:'Point: '+d.label});
    label(fmt.val(d.value),d.value<0?xx-86:xx+9,yy-size*.55,78,size*.78,color,d.value<0?'right':'left',700);
  });
  b.drawFooter(h);
  return b.finish(h,{kind:'chart',type,domain:{x:[min,max]},baseline,plotBounds:{x:px,y:top,w:pw,h:ph}});
}
function parseData(input,type){
  if(typeof input!=='string'||input.length>100000)fail('Paste up to 100 KB of CSV or JSON');
  const raw=input.trim();if(!raw)fail('Enter data before plotting');
  if(raw.startsWith('[')){const result=JSON.parse(raw);if(!Array.isArray(result))fail('JSON must be an array');return result;}
  // RFC-style quoted CSV, including commas and escaped quotes inside labels.
  const records=[];let row=[],cell='',quoted=false,closed=false;
  for(let i=0;i<=raw.length;i++){
    const c=i===raw.length?'\n':raw[i];
    if(quoted){if(c==='"'){if(raw[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c==='"'){if(cell||closed)fail('Malformed CSV quote');quoted=true;continue;}
    if(c===','||c==='\n'||c==='\r'){row.push(cell);cell='';closed=false;if(c!==','){if(row.some(v=>v.trim()))records.push(row);row=[];if(c==='\r'&&raw[i+1]==='\n')i++;}continue;}
    if(closed&&!/\s/.test(c))fail('Malformed CSV after closing quote');cell+=c;
  }
  if(quoted)fail('Unclosed CSV quote');
  const category=['bar','horizontal-bar','lollipop','proportion','donut','waterfall'].includes(type),expected=category?['label','value']:['x','y'];
  const header=records.shift()?.map(v=>v.trim());
  if(!header||expected.some(v=>!header.includes(v))||new Set(header).size!==header.length)fail('CSV needs '+expected.join(',')+' headers');
  return records.map(r=>{if(r.length!==header.length)fail('CSV row has a different number of columns');const d={};header.forEach((k,i)=>d[k]=r[i].trim());
    for(const key of category?['value']:['x','y']){if(!d[key])fail('Missing '+key+' value');const value=Number(d[key]);if(!Number.isFinite(value))fail('Use finite numeric '+key+' values (dates use timestamps)');d[key]=value;}return d;
  });
}
const chartTypes=['line','multi-line','area','step','bar','horizontal-bar','grouped-bar','stacked-bar','waterfall','lollipop','scatter','donut','proportion'];
const api={table,chart,presets,parseData,chartTypes};root.StudioData=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
