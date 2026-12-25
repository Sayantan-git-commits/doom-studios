const assert = require('node:assert/strict');
const C = require('./core.js');

console.log('=== Running 3D Text Test Suite for Doom Studios ===\n');

// 1. Test C.text3d constructor
console.log('--- 1. Testing C.text3d Layer Constructor ---');
const layer = C.text3d('ARCADE ZONE', 100, 150, 72, '#ffeb3b');
assert.equal(layer.type, 'text');
assert.equal(layer.text, 'ARCADE ZONE');
assert.equal(layer.text3d, true);
assert.equal(layer.text3dStyle, 'arcade');
assert.equal(layer.text3dDepth, 14);
assert.equal(layer.text3dAngle, 45);
assert.equal(layer.text3dColor, '#e91e63');
assert.equal(layer.text3dShadow, true);
assert.equal(layer.text3dShadowColor, '#000000');
assert.equal(layer.text3dStroke, true);
assert.equal(layer.text3dStrokeColor, '#111827');
assert.equal(layer.text3dStrokeWidth, 2);
console.log('✓ C.text3d constructor creates complete, valid 3D text layer spec');

// 2. Test Project Validation across all 5 styles
console.log('\n--- 2. Testing 3D Text Validation Across All Styles ---');
const styles = ['arcade', 'extrude', 'layered', 'neon', 'shadow'];
for (const style of styles) {
  const p = C.blank();
  p.layers.push(C.text3d('HELLO 3D', 50, 50, 48, '#ffffff', {
    text3dStyle: style,
    text3dDepth: 20,
    text3dAngle: -30,
    text3dColor: '#2563eb',
    text3dStroke: true,
    text3dStrokeColor: '#000000',
    text3dStrokeWidth: 3
  }));
  C.validate(p);
}
console.log('✓ All 5 styles (arcade, extrude, layered, neon, shadow) pass project validation');

// 3. Test Invalid Constraints
console.log('\n--- 3. Testing 3D Text Error Rejection on Invalid Inputs ---');
assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dStyle: 'invalid_style' }));
  C.validate(p);
}, /Invalid 3D text style/);

assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dDepth: 100 }));
  C.validate(p);
}, /Invalid 3D text depth/);

assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dAngle: 360 }));
  C.validate(p);
}, /Invalid 3D text angle/);

assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dColor: 'not-a-color' }));
  C.validate(p);
}, /Invalid 3D text color/);

assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dStrokeWidth: 25 }));
  C.validate(p);
}, /Invalid 3D text stroke width/);

assert.throws(() => {
  const p = C.blank();
  p.layers.push(C.text3d('TEST', 0, 0, 40, '#ffffff', { text3dShadowColor: 'not-a-color' }));
  C.validate(p);
}, /Invalid 3D text shadow color/);
console.log('✓ Invalid 3D styles, depths, angles, colors, and stroke widths correctly rejected');

// 4. Test SVG Output Rendering
console.log('\n--- 4. Testing Vector SVG Output for 3D Effects ---');
for (const style of styles) {
  const p = C.blank();
  p.layers.push(C.text3d('RETRO ARCADE', 100, 200, 60, '#ffcc00', {
    text3dStyle: style,
    text3dDepth: 15,
    text3dAngle: 45,
    text3dColor: '#ff0055'
  }));
  const svg = C.svg(p);
  assert(svg.includes('class="text-3d-stack"'), `SVG must include text-3d-stack for ${style}`);
  assert(svg.includes('RETRO ARCADE'), `SVG must include layer text for ${style}`);
  assert(svg.includes('#ffcc00'), `SVG must include front text color for ${style}`);
  assert(svg.includes('#ff0055'), `SVG must include extrusion color for ${style}`);
}

// Check Arcade-specific details (drop shadow and paint-order)
const arcadeProject = C.blank();
arcadeProject.layers.push(C.text3d('PACMAN', 100, 100, 50, '#ffff00', { text3dStyle: 'arcade' }));
const arcadeSvg = C.svg(arcadeProject);
assert(arcadeSvg.includes('paint-order="stroke fill"'), 'Arcade style must have paint-order="stroke fill"');
assert(arcadeSvg.includes('opacity="0.38"'), 'Arcade style must include back drop shadow');

const customShadowProject = C.blank();
customShadowProject.layers.push(C.text3d('BLUE SHADOW', 100, 100, 50, '#ffff00', {
  text3dStyle: 'arcade',
  text3dShadowColor: '#3b82f6'
}));
const customShadowSvg = C.svg(customShadowProject);
assert(customShadowSvg.includes('fill="#3b82f6"'), 'Arcade style must include custom shadow color');
console.log('✓ Vector SVG rendering verified across all 3D styles with customizable background shadow');

// 5. Test 3D Perspective Tilt on Extruded 3D Text
console.log('\n--- 5. Testing Combined 3D Extrusion + 3D Perspective Rotation ---');
const flatProject = C.blank();
const flatLayer = C.text3d('FLAT ROTATION', 150, 150, 64, '#00ffff', {
  text3dStyle: 'arcade',
  rotation: 15,
  rotateX: 0,
  rotateY: 0
});
flatProject.layers.push(flatLayer);
const flatSvg = C.svg(flatProject);
assert(!flatSvg.includes('<use '), 'Flat 2D text rotation must not use triangle mesh or create seam artifacts');
assert(flatSvg.includes('rotate(15 '), 'Flat rotation must use clean native SVG rotate transform');

const tiltedProject = C.blank();
tiltedProject.layers.push(C.text3d('3D IN 3D', 150, 150, 64, '#00ffff', {
  text3dStyle: 'arcade',
  rotateX: 25,
  rotateY: -30,
  perspective: 1200
}));
const tiltedSvg = C.svg(tiltedProject);
assert(tiltedSvg.includes('clipPath'), 'Perspective tilted 3D text must render projected triangle mesh');
assert(tiltedSvg.includes('text-3d-stack'), 'Projected mesh defs must retain the 3D text stack');
console.log('✓ 3D extruded text successfully projects onto 3D perspective orientation mesh with clean seams');

// 6. Test JSON Round-trip Preservation
console.log('\n--- 6. Testing Serialization & Round-Trip Preservation ---');
const original = C.blank();
original.layers.push(C.text3d('HIGH SCORE', 200, 200, 80, '#00ff88', {
  text3dStyle: 'neon',
  text3dDepth: 25,
  text3dAngle: -45,
  text3dColor: '#9900ff',
  text3dStroke: true,
  text3dStrokeColor: '#ffffff',
  text3dStrokeWidth: 4
}));
const jsonStr = JSON.stringify(original);
const restored = JSON.parse(jsonStr);
C.validate(restored);
assert.equal(restored.layers[0].text3dStyle, 'neon');
assert.equal(restored.layers[0].text3dDepth, 25);
assert.equal(restored.layers[0].text3dAngle, -45);
assert.equal(restored.layers[0].text3dColor, '#9900ff');
assert.equal(restored.layers[0].text3dStroke, true);
assert.equal(restored.layers[0].text3dStrokeWidth, 4);
console.log('✓ Full 3D text specification safely preserved through JSON serialization');

// 7. Test Simulated DOM UI Wiring
console.log('\n--- 7. Testing Simulated DOM UI Controls & Galleries ---');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class El{constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.dataset={};this.style={};this.classList={toggle(){},add(){},remove(){}};this._html='';}set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}append(...c){this.children.push(...c);}prepend(...c){this.children.unshift(...c);}replaceChildren(...c){this.children=c;}set innerHTML(v){this._html=v;}get innerHTML(){return this._html;}querySelector(sel){if(!this._query)this._query=new El('input');return this._query;}setAttribute(k,v){this[k]=v;if(k==='id')ids[v]=this;}removeAttribute(k){delete this[k];}click(){this.onclick?.({target:this});}focus(){}getBoundingClientRect(){return{width:600};}}
const ids={};for(const m of fs.readFileSync(path.join(__dirname,'index.html'),'utf8').matchAll(/id="([^"]+)"/g))ids[m[1]]=new El();
const tabs=['background','templates','elements','brand','layers'].map(tab=>{const b=new El('button');b.dataset.tab=tab;return b;});
const blobs=new Map(),storage=new Map();
const ctx={console,Blob,Uint32Array,crypto:require('node:crypto').webcrypto,setTimeout:()=>0,clearTimeout(){},confirm:()=>true,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},URL:{createObjectURL:b=>{blobs.set('last',b);return'blob:local';},revokeObjectURL(){}},document:{documentElement:{dataset:{}},querySelector:s=>tabs.find(t=>s.includes(t.dataset.tab)),activeElement:{tagName:'BODY'},getElementById:id=>ids[id]||(ids[id]=new El()),createElement:t=>new El(t),createTextNode:text=>Object.assign(new El('span'),{textContent:text}),querySelectorAll:s=>s==='[data-tab]'?tabs:[],addEventListener(){}}};ctx.window=ctx;ctx.STUDIO_ASSETS={studioLogo:'data:image/png;base64,AA=='};vm.createContext(ctx);
for(const f of ['styles-catalog.js','shapes.js','core.js','templates.js','templates-ui.js','app.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,f),'utf8'),ctx,{filename:f});

assert(ids.add3dText, 'add3dText button must exist in index.html');
assert(ids.text3dGallery, 'text3dGallery element must exist in index.html');
assert.equal(ids.text3dGallery.children.length, 5, 'text3dGallery must contain 5 style cards');

// Click add3dText
const countBefore = ids.layerList.children.length;
ids.add3dText.click();
assert(ids.layerList.children.length > countBefore, 'add3dText must add a layer');

// Check that clicking a style card from text3dGallery adds a styled 3D text
ids.text3dGallery.children[0].click(); // arcade
const lastLayer = JSON.parse(storage.get('doom-studio-project')).layers.at(-1);
assert.equal(lastLayer.text3dStyle, 'arcade');
assert.equal(lastLayer.text3d, true);

console.log('✓ UI elements (add3dText button, text3dGallery cards, layer addition) verified in simulated DOM');

// 8. Test selecting any normal text and turning it into 3D via the Inspector button
console.log('\n--- 8. Testing Converting Any Normal Text Layer to 3D via Inspector Button ---');
// Add a normal (flat) text layer
ids.addText.click();
const normalLayer = JSON.parse(storage.get('doom-studio-project')).layers.at(-1);
assert.equal(normalLayer.text3d, undefined);

// Check that the Make 3D button exists in the Inspector
assert(ids.btnMake3D, 'btnMake3D button must appear in inspector when normal text is selected');

// Click btnMake3D
ids.btnMake3D.click();
let convertedLayer = JSON.parse(storage.get('doom-studio-project')).layers.at(-1);
assert.equal(convertedLayer.text3d, true, 'Layer must now be 3D');
assert.equal(convertedLayer.text3dStyle, 'arcade', 'Layer must default to arcade 3D style');
assert(ids.btnRemove3D, 'btnRemove3D button must now appear in inspector');

// Test selecting and customizing background shadow color
assert(ids['card-prop-text3dShadowColor'], 'Card shadow color picker must exist');
ids['card-prop-text3dShadowColor'].value = '#ff0055';
ids['card-prop-text3dShadowColor'].oninput();
ids['card-prop-text3dShadowColor'].onchange();
convertedLayer = JSON.parse(storage.get('doom-studio-project')).layers.at(-1);
assert.equal(convertedLayer.text3dShadowColor, '#ff0055', 'Shadow color must update to #ff0055');

// Click btnRemove3D
ids.btnRemove3D.click();
convertedLayer = JSON.parse(storage.get('doom-studio-project')).layers.at(-1);
assert.equal(convertedLayer.text3d, false, 'Layer must be back to flat text');
assert.equal(convertedLayer.text3dStyle, 'none', 'Layer style must be none');

console.log('✓ Selecting text and clicking "✦ Make 3D Text" transforms it to 3D, allows selecting background shadow color, and "✕ Remove 3D" returns it to flat text');

// --- 9. Testing Canvas Background Shadow Color Selection ---
console.log('\n// --- 9. Testing Canvas Background Shadow Color Selection ---');
assert(ids.bgShadowColor, 'bgShadowColor input must exist in DOM');
ids.bgShadowColor.value = '#0a192f';
ids.bgShadowColor.oninput({ target: { value: '#0a192f' } });
ids.bgShadowColor.onchange();
const projWithBgShadow = JSON.parse(storage.get('doom-studio-project'));
assert.equal(projWithBgShadow.background.shadowColor, '#0a192f', 'Background shadowColor must be #0a192f');
const renderedSvg = C.svg(projWithBgShadow);
assert(renderedSvg.includes('#0a192f'), 'Rendered SVG must contain updated background shadow color #0a192f');
console.log('✓ Canvas background shadow color picker updates state and rendered SVG filter flood-color');

console.log('\n=== ALL 3D TEXT TESTS PASSED 100%! ===');
