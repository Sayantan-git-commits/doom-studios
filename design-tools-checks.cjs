const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync('ui-smoke.cjs','utf8').split("for(const f of ['styles-catalog.js'")[0];
const tests=`
El.prototype.prepend=function(...items){this.children.unshift(...items);};
for(const f of ['styles-catalog.js','shapes.js','design-tools.js','core.js','templates.js','templates-ui.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
const state=()=>JSON.parse(storage.get('doom-studio-project'));
const find=(el,text)=>{for(const c of el.children){if(c.textContent===text&&c.onclick)return c;const found=find(c,text);if(found)return found;}};
const click=text=>{const b=find(ids.designTools,text)||find(ids.decorTools,text)||find(ids.componentTools,text);assert(b,'Button exists: '+text);b.click();};
const surface=ids.designTools.children[0].children[0];
const initial=state();click('White');assert.equal(state().background.color,'#ffffff');assert.equal(state().background.mode,'solid');assert.deepEqual(state().layers,initial.layers);
ids.undo.click();assert.deepEqual(state(),initial);ids.redo.click();assert.equal(state().background.mode,'solid');
for(const mode of ['solid','linear','radial','transparent','legacy']){surface.value=mode;surface.onchange();const s=state();ctx.StudioCore.validate(s);const svg=ctx.StudioCore.svg(s);assert(!svg.includes('NaN'));if(mode==='linear'||mode==='radial')assert(svg.includes('id="designSurface"'));if(mode==='transparent')assert(!svg.includes('<rect width="1200" height="1200"'));}
{const walk=e=>[e,...e.children.flatMap(walk)];const card=walk(ids.decorTools).find(e=>e.title==='wave (ribbon)');assert(card,'Wave decoration card');card.click();}let s=state(),t=s.layers.at(-1);assert.equal(t.type,'ribbon');assert.equal(t.role,'background-decoration');assert.equal(t.text,'');assert.equal(t.shadow,false);assert.equal(t.locked,undefined);
// Actual application drag handlers, scaled canvas coordinates.
ids.canvasMount.getBoundingClientRect=()=>({left:0,top:0,width:600,height:600});ids.canvasMount.setPointerCapture=()=>{};
ids.canvasMount.querySelector=()=>({createSVGPoint:()=>({x:0,y:0,matrixTransform(){return {x:this.x*2,y:this.y*2};}}),getScreenCTM:()=>({inverse:()=>({})})});
ids.canvasMount.onpointerdown({button:0,target:{closest:()=>({dataset:{layer:t.id}}),hasAttribute:()=>false},clientX:100,clientY:100,pointerId:1,preventDefault(){}});
ids.canvasMount.onpointermove({clientX:150,clientY:130});ids.canvasMount.onpointerup();
assert.equal(state().layers[0].x,t.x+100);assert.equal(state().layers[0].y,t.y+60);
ids.undo.click();assert.equal(state().layers[0].x,t.x);
click('Lock all');assert(state().layers[0].locked);click('Unlock all');assert(!state().layers[0].locked);
ids.layerList.children[0].click();click('Save selected layer');assert.equal(state().components.length,1);
const saved=JSON.stringify(state());ctx.StudioCore.validate(JSON.parse(saved));
find(ids.savedComponents,'Add '+state().components[0].name).click();s=state();assert.equal(s.layers.length,2);assert.notEqual(s.layers[0].id,s.layers[1].id);
click('Bring in front');assert.equal(state().layers.at(-1).role,undefined);click('Send behind');assert.equal(state().layers[0].role,'background-decoration');
find(ids.savedComponents,'Remove').click();assert.equal(state().components.length,0);ids.undo.click();assert.equal(state().components.length,1);
for(const id of ['ribbonGallery','stickerGallery','shapeGallery'])for(const b of ids[id].children)b.textContent=b.textContent||b.innerHTML.replace(/<[^>]+>/g,'');
ids.elementSearch.value='sparkle';ids.elementSearch.oninput();assert(ids.ribbonGallery.children.every(b=>b.hidden));assert(ids.stickerGallery.children.some(b=>!b.hidden));
ids.elementSearch.value='';ids.elementSearch.oninput();assert(ids.ribbonGallery.children.every(b=>!b.hidden));
for(const shape of ctx.StudioShapes.names){const p=ctx.StudioCore.blank();p.layers=[ctx.StudioCore.layer('shape',{shape,color:'#ff914d'})];ctx.StudioCore.validate(p);assert(!ctx.StudioCore.svg(p).includes('NaN'));}
const bad=state();bad.background.mode='javascript';assert.throws(()=>ctx.StudioCore.validate(bad));
const badComponent=state();badComponent.components[0].type='script';assert.throws(()=>ctx.StudioCore.validate(badComponent));
console.log('PASS: canvas surfaces, preservation, Undo/Redo, real drag handlers, locking, background/foreground order, reusable components, round trips, search, all shapes, invalid input rejection.');
`;
vm.runInThisContext('(function(require,process){'+setup+'\n'+tests+'\n})',{filename:'design-tools-harness.cjs'})(require,process);
