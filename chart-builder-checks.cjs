'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const D=require('./data-components.cjs'),C=require('./core.js'),S=require('./shapes.js'),B=require('./mcp-render.cjs');
assert.deepEqual(D.parseData('label,value\r\n"A, Inc.",0\r\n"A ""quote""",-2','bar'),[{label:'A, Inc.',value:0},{label:'A "quote"',value:-2}]);
for(const input of ['label,value\nA,','label,value\nA,NaN','label,value\n"A,2','label,value\nA,2,3','label,value\n"A"oops,2'])assert.throws(()=>D.parseData(input,'bar'));
assert.deepEqual(D.parseData('x,y,label\n0,100,First\n3,102,Last','line'),[{x:0,y:100,label:'First'},{x:3,y:102,label:'Last'}]);
const spec={type:'horizontal-bar',data:[{label:'Loss',value:-4},{label:'Gain',value:8}],w:1000,source:'Test fixture',sourceUrl:'https://example.com/data',asOf:'2026-11-26',style:{accent:'#147955',negative:'#ae405d'}};
const bars=D.chart(spec),loss=bars.layers.find(l=>l.name==='Bar: Loss'),gain=bars.layers.find(l=>l.name==='Bar: Gain');
assert.equal(loss.x+loss.w,bars.baseline);assert.equal(gain.x,bars.baseline);assert(Math.abs(gain.w/loss.w-2)<1e-8);assert.equal(loss.color,'#ae405d');
const share=D.chart({type:'proportion',data:[{label:'Up',value:22},{label:'Down',value:28}],w:1000,h:250});
assert.equal(share.total,50);assert.equal(share.layers.find(l=>l.name==='Proportion: Up').w,440);assert.equal(share.layers.find(l=>l.name==='Proportion: Down').w,560);
const curveSpec={type:'area',interpolation:'monotone',data:[{x:0,y:5},{x:2,y:7},{x:10,y:6}],appearance:{lineWidth:5,fillColor:'#123456',fillEndColor:'#abcdef',fillOpacity:.4,fillStartOpacity:.8,fillEndOpacity:.1,markerColor:'#fedcba',markerRadius:4}};
const curve=D.chart(curveSpec),fill=curve.layers.find(l=>l.name==='Area fill');assert.equal(fill.opacity,.4);assert.equal(fill.fillEndColor,'#abcdef');assert.equal(curve.layers.find(l=>l.name==='Data series').strokeWidth,5);
const p=C.blank();p.layers=curve.layers;const svg=C.svg(C.validate(p));assert(svg.includes('stop-opacity="0.1"'));assert(svg.includes('#abcdef'));assert(svg.includes(' C '));
// Curve endpoints and Bezier controls stay between each pair of observations.
const path=S.draw({id:'test',shape:'data-curve',w:100,h:100,color:'#123456',points:[[0,.2],[.1,.8],[.8,.5],[1,.5]]});
const segments=[...path.matchAll(/ C ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)/g)];assert.equal(segments.length,3);
let previous=20;for(const s of segments){const end=Number(s[6]);for(const v of [Number(s[2]),Number(s[4])])assert(v>=Math.min(previous,end)-1e-8&&v<=Math.max(previous,end)+1e-8);previous=end;}
const step=D.chart({type:'step',data:[{x:0,y:2},{x:2,y:4},{x:10,y:1}]});assert.equal(step.layers.find(l=>l.name==='Data series').points.length,5);
for(const type of D.chartTypes){const r=D.chart({type,data:['bar','horizontal-bar','lollipop','proportion'].includes(type)?[{label:'A',value:2},{label:'B',value:5}]:[{x:0,y:2},{x:2,y:5}]});const s=C.blank();s.layers=r.layers;C.validate(s);assert(!C.svg(s).includes('NaN'));}
for(const patch of [{xMin:1},{xMax:2},{sourceUrl:'javascript:bad'},{data:[{label:'bad',value:null}]}])assert.throws(()=>D.chart({...spec,...patch}));
for(const appearance of [{fillOpacity:2},{fillEndColor:'url(x)'},{lineWidth:0},{showAllMarkers:'yes'}])assert.throws(()=>D.chart({...curveSpec,appearance}));
assert.throws(()=>D.chart({type:'proportion',data:[{label:'Zero',value:0}]}));assert.throws(()=>D.chart({type:'proportion',data:[{label:'Bad',value:-2}]}));
assert(!S.validData({shape:'data-curve',points:[[.5,0],[.5,1]]}));
assert(B.run({action:'data-options'}).chartTypes.includes('lollipop'));
const saved=JSON.parse(JSON.stringify(bars.layers));assert.deepEqual(saved[0].dataComponent.spec,spec);
// The same engine loads in a browser context, without Node require or module.
const ctx={console,crypto:require('crypto').webcrypto};ctx.window=ctx;vm.createContext(ctx);for(const f of ['styles-catalog.js','shapes.js','core.js','data-components.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);assert.equal(ctx.StudioData.chart(spec).type,'horizontal-bar');
// Verify signed formatting, dashed grids, reference lines, multi-line, grouped/stacked bars, waterfall and donut SVG
const signedBar=D.chart({type:'bar',signed:true,prefix:'₹',suffix:'%',decimals:1,appearance:{gradientBars:true},data:[{label:'Up',value:4.2},{label:'Down',value:-1.5}]});
assert(signedBar.layers.some(l=>l.text==='+₹4.2%'));
assert(signedBar.layers.some(l=>l.text==='-₹1.5%'));
assert(signedBar.layers.some(l=>l.shape==='data-polygon'&&l.gradient===true));
const sparseCurve=D.chart({type:'area',interpolation:'monotone',referenceLine:{value:102,label:'Base'},appearance:{gridStyle:'dashed',endpointCallout:true},data:[{x:0,y:100,label:'MON'},{x:1,y:101,label:''},{x:2,y:104,label:'TUE'},{x:3,y:103,label:''},{x:4,y:106,label:'FRI'}]});
const sparseSvg=C.svg(C.validate({...C.blank(),layers:sparseCurve.layers}));
assert(sparseSvg.includes('stroke-dasharray="4 4"'));
assert(sparseSvg.includes('stroke-dasharray="6 4"'));
assert(sparseCurve.layers.some(l=>l.name==='Endpoint halo'));
const multi=D.chart({type:'multi-line',interpolation:'monotone',data:[{x:0,label:'Mon',A:100,B:100},{x:1,label:'Tue',A:102,B:98},{x:2,label:'Wed',A:105,B:101}]});
assert.equal(multi.layers.filter(l=>l.shape==='data-curve').length,2);
const grp=D.chart({type:'grouped-bar',data:[{label:'Q1',A:10,B:20},{label:'Q2',A:15,B:25}]});
assert(grp.layers.filter(l=>l.name.startsWith('Q')).length>=4);
const stk=D.chart({type:'stacked-bar',data:[{label:'Q1',A:10,B:20},{label:'Q2',A:15,B:-5}]});
assert(stk.layers.length>6);
const wf=D.chart({type:'waterfall',signed:true,suffix:'%',data:[{label:'Base',value:4,isTotal:true},{label:'Drag',value:-1.2},{label:'Gain',value:2.5}]});
assert(wf.layers.some(l=>l.name==='Bridge'));
const dnt=D.chart({type:'donut',suffix:'%',data:[{label:'Eq',value:60},{label:'Debt',value:40}]});
const dntSvg=C.svg(C.validate({...C.blank(),layers:dnt.layers}));
assert(dnt.layers.filter(l=>l.shape==='data-arc').length===2);
assert(dntSvg.includes('60%'));
assert.throws(()=>D.chart({type:'donut',data:[{label:'Bad',value:-2}]}));
// Verify curve stroke gradient, glow, 3-stop area fill, endpoint pill, and script fonts
const gradCurve=D.chart({type:'area',interpolation:'monotone',font:'Caveat',appearance:{strokeGradient:true,strokeGradientDirection:'horizontal',lineMidColor:'#10b981',lineEndColor:'#047857',lineGlow:true,fillMidColor:'#34d399',fillMidOpacity:0.35,endpointCallout:true,endpointPill:true},data:[{x:0,y:25200,label:'MON'},{x:1,y:25450,label:'WED'},{x:2,y:25800,label:'FRI'}]});
const gradSvg=C.svg(C.validate({...C.blank(),layers:gradCurve.layers}));
assert(gradSvg.includes('gradientUnits="userSpaceOnUse"'));
assert(gradSvg.includes('#10b981')&&gradSvg.includes('#047857')&&gradSvg.includes('#34d399'));
assert(gradCurve.layers.some(l=>l.name==='Endpoint ring'));
assert(gradCurve.layers.some(l=>l.name==='Endpoint pill'));
assert.equal(B.run({action:'data-options'}).appearance.strokeGradient,'boolean');
assert(['Caveat','Ink Free','Dancing Script','Segoe Script','Playfair Display'].every(f=>C.fonts.includes(f)));
for(const badApp of [{lineEndColor:'bad'},{fillMidColor:'#12'},{lineMidColor:'red'},{strokeGradientDirection:'diagonal'},{lineGlow:'yes'},{endpointPill:1}])assert.throws(()=>D.chart({...curveSpec,appearance:badApp}));
console.log('PASS: 13 SVG plots, curve gradients, glow, endpoint pills, script fonts, validation and browser engine');
