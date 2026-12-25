const assert = require('node:assert/strict');
const C = require('./core.js');

// Test 1: Sentences in a list or bullet group must have identical font family and weight
const listItems = [
  C.text('1. Market trading opens today', 70, 400, 26, '#112350', { w: 900, h: 40 }),
  C.text('2. Normal orders will be settled', 70, 450, 26, '#112350', { w: 900, h: 40 }),
  C.text('3. Observation of market dynamics', 70, 500, 26, '#112350', { w: 900, h: 40 }),
  C.text('4. Celebration events across exchanges', 70, 550, 26, '#112350', { w: 900, h: 40 })
];

const headline = C.text('ANNUAL MARKET REPORT', 70, 150, 68, '#112350', { w: 1050, h: 100, font: 'Palatino Linotype', weight: 700 });
const footnote = C.text('Source: Exchange daily bulletin', 70, 1100, 14, '#666666', { w: 800, h: 30 });

const layers = [headline, ...listItems, footnote];
C.harmonizeTypography(layers);

// All list items must share identical font family and weight
const listFonts = listItems.map(t => t.font);
const listWeights = listItems.map(t => t.weight);
assert.equal(new Set(listFonts).size, 1, 'All list items must share the exact same font family');
assert.equal(new Set(listWeights).size, 1, 'All list items must share the exact same weight');
assert.equal(listFonts[0], 'Segoe UI');
assert.equal(listWeights[0], 600);

// Headline retains headline font
assert.equal(headline.font, 'Palatino Linotype');
assert.equal(headline.weight, 700);

// Footnote remains regular 400
assert.equal(footnote.weight, 400);

console.log('PASS: harmonizeTypography ensures consistent fonts and styles across list items and paragraphs.');
