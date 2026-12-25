const assert=require('node:assert/strict');
const D=require('./data-components.cjs'),C=require('./core.js'),B=require('./mcp-render.cjs');
const t=D.table({columns:[{key:'name',label:'Name',width:3},{key:'value',label:'Value',align:'right'}],rows:[{name:'A long title that must wrap in this narrow table column',value:0},{name:'Other',value:null}],w:500,highlightRows:[0]});
assert(t.bounds.h>216);assert(t.layers.some(l=>l.text==='0'));assert(t.layers.some(l=>l.text==='—'));
assert.equal(t.layers.find(l=>l.name==='Table row 0').color,D.presets.editorial.highlight);
assert.equal(t.warnings.length,0);
const bars=D.chart({type:'bar',data:[{label:'Loss',value:-4},{label:'Gain',value:8}],w:800});
assert(bars.domain.y[0]<=-4&&bars.domain.y[1]>=8);
const loss=bars.layers.find(l=>l.name==='Bar: Loss'),gain=bars.layers.find(l=>l.name==='Bar: Gain');
assert.equal(loss.y,bars.baseline);assert(Math.abs(gain.y+gain.h-bars.baseline)<1e-8);assert(Math.abs(gain.h-loss.h*2)<1e-8);
const area=D.chart({type:'area',data:[{x:1,y:100},{x:3,y:104},{x:9,y:101}],source:'Synthetic test data'});
const line=area.layers.find(l=>l.name==='Data series');assert.deepEqual(line.points.map(p=>p[0]),[0,.25,1]);
const p=C.blank();p.layers=area.layers;const out=B.run({action:'render',project:p});assert(out.svg.includes('<polyline'));assert(out.svg.includes('<linearGradient'));assert.equal(out.warnings.length,0);
assert.deepEqual(JSON.parse(JSON.stringify(p)).layers[0].dataComponent.spec.data,[{x:1,y:100},{x:3,y:104},{x:9,y:101}]);
for(const type of ['bar','line','area','scatter'])assert(D.chart({type,data:type==='bar'?[{label:'Zero',value:0}]:[{x:1,y:0}]}).layers.length>5);
for(const spec of [
 {type:'bar',data:[]},{type:'line',data:[{x:1,y:null}]},{type:'scatter',data:[{x:1,y:NaN}]},
 {type:'area',data:[{x:2,y:1},{x:1,y:2}]},{type:'line',data:[{x:1,y:1},{x:1,y:2}]},
 {type:'bar',data:[{label:'A',value:2}],yMin:1},{type:'line',data:[{x:1,y:5}],yMax:4},
 {type:'pie',data:[{x:1,y:5}]},{type:'line',data:[{x:1,y:5}],style:{accent:'url(evil)'}}
])assert.throws(()=>D.chart(spec));
assert.throws(()=>D.table({columns:[{key:'a',label:'A'},{key:'a',label:'B'}],rows:[{a:1}]}));
assert.throws(()=>D.table({columns:[{key:'a',label:'A'}],rows:[{a:Infinity}]}));
assert.throws(()=>D.table({columns:[{key:'a',label:'A'}],rows:[{a:1}],highlightRows:[2]}));
const bad=C.blank();bad.layers=[C.layer('shape',{shape:'data-line',points:[[0,0],['<script>',1]]})];assert.throws(()=>C.validate(bad));
const escaped=D.table({columns:[{key:'a',label:'A'}],rows:[{a:'<script>alert(1)</script>'}]});const ep=C.blank();ep.layers=escaped.layers;assert(!C.svg(ep).includes('<script>'));
assert.notEqual(D.chart({data:[{x:1,y:1}]}).layers[0].id,D.chart({data:[{x:1,y:1}]}).layers[0].id);
console.log('PASS: tables, wrapping, nulls, signed bar geometry, numeric spacing, area rendering, round trips, validation and escaping');
