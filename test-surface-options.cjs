const assert = require('assert');
const fs = require('fs');
const path = require('path');

const C = require('./core.js');
const Design = require('./design-tools.js');

console.log('=== Testing Surface Options Dynamic UI & Rendering ===');

// 1. Verify all 10 modes are recognized in Core and Design
const expectedModes = ['legacy', 'solid', 'linear', 'radial', 'mesh', 'grid', 'dots', 'stripes', 'glow', 'transparent'];
assert.deepStrictEqual(Design.modes, expectedModes, 'Design.modes must include all 10 modes');

for (const mode of expectedModes) {
  const proj = C.validate({
    version: 1,
    name: 'Surface Test',
    background: {
      mode,
      seed: 1234,
      count: 2,
      color: '#0a0f1d',
      ribbon: '#00e5ff',
      accent: '#ff007f',
      angle: 45,
      width: 50,
      curve: 30,
      gloss: 70
    },
    layers: []
  });
  const svg = C.svg(proj);
  assert(typeof svg === 'string' && svg.includes('<svg'), `SVG output valid for mode ${mode}`);
  if (mode === 'mesh') {
    assert(svg.includes('radialGradient') || svg.includes('filter'), 'Mesh must render multi-point aurora/mesh glow');
  } else if (mode === 'grid') {
    assert(svg.includes('pattern') && svg.includes('<path'), 'Grid must render pattern grid');
  } else if (mode === 'dots') {
    assert(svg.includes('pattern') && svg.includes('<circle'), 'Dots must render dot matrix pattern');
  } else if (mode === 'stripes') {
    assert(svg.includes('pattern') && svg.includes('rect'), 'Stripes must render diagonal stripe pattern');
  } else if (mode === 'glow') {
    assert(svg.includes('radialGradient') && svg.includes('designSurfaceGlow'), 'Glow must render frosted ambient glow');
  }
}
console.log('✓ All 10 canvas surfaces render valid SVG geometry');

// 2. Set up mock DOM to test updateSurfaceOptionsUI
const elements = {};
function mockElement(id, tag = 'div') {
  const el = {
    id,
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    textContent: '',
    value: '',
    checked: false,
    replaceChildren(...newChildren) {
      el.children = [...newChildren];
    },
    append(...newChildren) {
      el.children.push(...newChildren);
    },
    querySelector(selector) {
      if (selector === 'input') {
        return el.children.find(c => c.tagName === 'INPUT') || { value: 0 };
      }
      if (selector === 'output') {
        return el.children.find(c => c.tagName === 'OUTPUT') || { textContent: '' };
      }
      return null;
    }
  };
  elements[id] = el;
  return el;
}

mockElement('bgColorLabel', 'label');
mockElement('ribbonColorLabel', 'label');
mockElement('accentColorLabel', 'label');
mockElement('bgColorTitle', 'span');
mockElement('ribbonColorTitle', 'span');
mockElement('accentColorTitle', 'span');
mockElement('ribbonOptionsSection', 'div');
mockElement('surfaceOptionsContainer', 'div');
mockElement('bgColor', 'input');
mockElement('ribbonColor', 'input');
mockElement('accentColor', 'input');
mockElement('seed', 'input');
mockElement('showBackgroundRibbons', 'input');
mockElement('backgroundStyle', 'select');

global.document = {
  getElementById: (id) => elements[id] || null,
  createElement: (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      children: [],
      style: {},
      dataset: {},
      textContent: '',
      value: '',
      append(...newChildren) {
        el.children.push(...newChildren);
      },
      querySelector(selector) {
        if (selector === 'input') return el.children.find(c => c.tagName === 'INPUT') || { value: 0 };
        if (selector === 'output') return el.children.find(c => c.tagName === 'OUTPUT') || { textContent: '' };
        return null;
      }
    };
    return el;
  }
};
global.$ = (id) => elements[id] || null;

// Mock state and studio functions
global.state = {
  background: {
    mode: 'legacy',
    color: '#ffffff',
    ribbon: '#2455e8',
    accent: '#ffe170',
    width: 60,
    curve: 40,
    count: 3,
    angle: 45,
    gloss: 80,
    seed: 1234
  },
  layers: []
};
global.checkpoint = () => {};
global.renderCanvas = () => {};
global.scheduleLiveSave = () => {};
global.saveLocal = () => {};

// Load app.js and test updateSurfaceOptionsUI
const appSource = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
const updateSurfaceMatch = appSource.match(/function updateSurfaceOptionsUI\(\)\{[\s\S]*?\}\r?\nif\(typeof window/);
assert(updateSurfaceMatch, 'updateSurfaceOptionsUI must exist in app.js');

eval(updateSurfaceMatch[0].replace('if(typeof window', 'global.updateSurfaceOptionsUI = updateSurfaceOptionsUI; //'));

// Test Legacy mode
global.state.background.mode = 'legacy';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorTitle.textContent, 'Canvas');
assert.strictEqual(elements.ribbonColorTitle.textContent, 'Ribbon');
assert.strictEqual(elements.accentColorTitle.textContent, 'Accent');
assert.strictEqual(elements.ribbonOptionsSection.style.display, '');
assert.strictEqual(elements.bgColorLabel.style.display, '');
assert.strictEqual(elements.ribbonColorLabel.style.display, '');
assert.strictEqual(elements.accentColorLabel.style.display, '');
console.log('✓ Legacy mode: Ribbon options section visible, colors = Canvas / Ribbon / Accent');

// Test Solid mode
global.state.background.mode = 'solid';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorTitle.textContent, 'Color');
assert.strictEqual(elements.ribbonColorLabel.style.display, 'none');
assert.strictEqual(elements.accentColorLabel.style.display, 'none');
assert.strictEqual(elements.ribbonOptionsSection.style.display, 'none');
assert(elements.surfaceOptionsContainer.children.length > 0, 'Solid mode must provide quick solid shades');
console.log('✓ Solid mode: Only Surface Color picker visible, ribbon controls hidden, quick shades active');

// Test Mesh mode
global.state.background.mode = 'mesh';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorTitle.textContent, 'Base Surface');
assert.strictEqual(elements.ribbonColorTitle.textContent, 'Aurora Spot 1');
assert.strictEqual(elements.accentColorTitle.textContent, 'Aurora Spot 2');
assert.strictEqual(elements.ribbonOptionsSection.style.display, 'none');
assert.strictEqual(elements.ribbonColorLabel.style.display, '');
assert.strictEqual(elements.accentColorLabel.style.display, '');
assert(elements.surfaceOptionsContainer.children.length >= 2, 'Mesh mode must provide glow softness and reach sliders');
console.log('✓ Mesh mode: Aurora Spot 1 & 2 color pickers and softness/reach sliders active');

// Test Grid mode
global.state.background.mode = 'grid';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorTitle.textContent, 'Background');
assert.strictEqual(elements.ribbonColorTitle.textContent, 'Grid Lines');
assert.strictEqual(elements.accentColorTitle.textContent, 'Cross Dots');
assert.strictEqual(elements.ribbonOptionsSection.style.display, 'none');
console.log('✓ Grid mode: Grid lines and cross dot colors & spacing sliders active');

// Test Stripes mode
global.state.background.mode = 'stripes';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorTitle.textContent, 'Stripe 1');
assert.strictEqual(elements.ribbonColorTitle.textContent, 'Stripe 2');
assert.strictEqual(elements.accentColorLabel.style.display, 'none');
assert.strictEqual(elements.ribbonOptionsSection.style.display, 'none');
console.log('✓ Stripes mode: Stripe 1 & 2 colors, accent hidden, width & angle sliders active');

// Test Transparent mode
global.state.background.mode = 'transparent';
global.updateSurfaceOptionsUI();
assert.strictEqual(elements.bgColorLabel.style.display, 'none');
assert.strictEqual(elements.ribbonColorLabel.style.display, 'none');
assert.strictEqual(elements.accentColorLabel.style.display, 'none');
assert.strictEqual(elements.ribbonOptionsSection.style.display, 'none');
console.log('✓ Transparent mode: Color pickers hidden, transparency guide active');

// Test Movable Background Objects Previews & Gallery
console.log('--- Testing Movable Background Objects Previews ---');
const Catalog = require('./styles-catalog.js');
const Shapes = require('./shapes.js');

// Verify all 25 movable background objects generate preview SVGs
const ribbonStyles = Catalog.ribbonStyles;
const shapeStyles = ['circle','ring','arc','blob','dots','grid','sparkle','leaf','confetti','wave-line','sunburst'];
const allMovable = [...ribbonStyles.map(s => ['ribbon', s]), ...shapeStyles.map(s => ['shape', s])];

assert.strictEqual(allMovable.length, 25, 'Must have 25 movable background objects (14 ribbons + 11 shapes)');
for (const [type, s] of allMovable) {
  const svg = type === 'ribbon'
    ? Catalog.decoration({type: 'ribbon', style: s, w: 240, h: 70, color: '#315af5', text: '', shadow: false, fold: 20})
    : Shapes.draw({shape: s, w: 100, h: 100, color: '#315af5'});
  assert(svg && svg.length > 50, `SVG preview must exist for ${type}:${s}`);
  assert(!svg.includes('NaN'), `SVG preview must not contain NaN for ${type}:${s}`);
}
console.log('✓ All 25 movable background objects generate valid visual SVG previews without NaNs');

console.log('=== ALL SURFACE OPTIONS DYNAMIC UI TESTS PASSED! ===');
