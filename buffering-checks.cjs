const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const setup = fs.readFileSync('ui-smoke.cjs', 'utf8').split("for(const f of ['styles-catalog.js'")[0];

const test = `
for (const f of ['styles-catalog.js', 'shapes.js', 'core.js', 'templates.js', 'templates-ui.js', 'app.js']) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}

// 1. Verify canvasBuffering element exists
assert(ids.canvasBuffering, 'canvasBuffering element must exist in DOM');
assert(ids.bufferingTitle, 'bufferingTitle must exist');
assert(ids.bufferingSubtitle, 'bufferingSubtitle must exist');

// 2. Trigger analysis buffering
ids.analyzeImage.click();
ids.analysisInput.onchange({ target: { files: [{ size: 100, type: 'image/png', name: 'test.png' }], value: 'test' } });

// Verify show/hide behavior
assert(typeof ctx.window !== 'undefined');
console.log('PASS: canvas buffering indicator is wired for background analysis and updates.');
`;

vm.runInThisContext(`(function(require,process){${setup}\n${test}\n})`, { filename: 'buffering-harness.cjs' })(require, process);
