'use strict';
require('./check-login.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(HTMLElement.prototype,'inert',{configurable:true,get(){return false;},set(){}}));await page.goto((process.env.STUDIO_URL || 'http://127.0.0.1:8770') + '/index.html');
    await page.addStyleTag({ content: '#authOverlay{display:none!important}' });

    // Capture initial Design view showing Plot chart quick-entry buttons
    await page.locator('#addChartBtn').scrollIntoViewIfNeeded();
    fs.mkdirSync('qa/charts', { recursive: true });
    await page.screenshot({ path: 'qa/charts/studio-initial-view.png' });

    // Charts have their own section; Add > Chart opens it
    await page.locator('#addChartBtn').click();
    await page.locator('#chart-type').waitFor({ state: 'visible' });
    await page.locator('#chart-type').selectOption('candlestick');
    assert.equal(await page.locator('#chart-mode-mpl').getAttribute('aria-pressed'), 'true');
    await page.locator('#chart-samples button', { hasText: 'Weekly curve' }).click();
    assert.equal(await page.locator('#chart-mode-svg').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#chart-gridStyle').inputValue(), 'dashed');

    const getProject = () => page.evaluate(() => JSON.parse(localStorage.getItem('doom-studio-project')));

    // Typing partial JSON '[' in #chart-data must not throw uncaught SyntaxError
    await page.locator('#chart-data').fill('[');
    await page.waitForTimeout(50);

    // 1. Sample + visual table add row & cell edit -> Movable Parts SVG insert + whole-chart vs single-part nudge
    await page.locator('#chart-samples button').first().click();
    await page.getByText('Edit as a table', {exact:true}).click();
    await page.locator('#chart-add-row').click();
    const lastRowInputs = page.locator('#chart-table-editor tbody tr').last().locator('input');
    // Clearing a cell mid-edit should NOT reset chosen column mapping
    await lastRowInputs.nth(1).fill('');
    assert.equal(await page.locator('#chart-valueCol').inputValue(), 'value');
    await lastRowInputs.nth(0).fill('SBI');
    await lastRowInputs.nth(1).fill('3.25');
    await page.locator('#chart-insert').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('doom-studio-project')).layers.some((l) => l.dataComponent));

    let p = await getProject();
    const owner = p.layers.find((l) => l.dataComponent);
    assert(owner, 'Expected SVG dataComponent layer');
    const compId = owner.componentId;
    const siblingBefore = p.layers.filter((l) => l.componentId === compId).map((l) => ({ id: l.id, x: l.x, y: l.y }));
    assert(siblingBefore.length > 5, 'Expected multi-layer SVG chart');

    // Focus canvas and nudge right while Move whole SVG chart together is checked
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForTimeout(150);
    p = await getProject();
    const siblingAfterGroup = p.layers.filter((l) => l.componentId === compId);
    for (let i = 0; i < siblingBefore.length; i++) {
      assert.equal(siblingAfterGroup[i].x, siblingBefore[i].x + 10, 'Every layer in SVG chart should move together');
    }

    // Duplicate single layer should detach componentId so it is independent
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+d');
    await page.waitForTimeout(100);
    p = await getProject();
    const dupLayer = p.layers.at(-1);
    assert(!dupLayer.componentId, 'Duplicated chart layer must detach componentId');
    await page.locator('#undo').click();

    // Re-select owner layer, uncheck Move whole SVG chart together and nudge only 1 layer
    await page.locator(`[data-layer="${owner.id}"]`).first().click({ force: true });
    await page.getByText('How it sits on the canvas',{exact:true}).click();
    await page.locator('#chart-move-group').uncheck();
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(150);
    p = await getProject();
    const siblingAfterSingle = p.layers.filter((l) => l.componentId === compId);
    assert.equal(siblingAfterSingle[0].y, siblingAfterGroup[0].y + 10, 'Selected part should move down');
    assert.equal(siblingAfterSingle[1].y, siblingAfterGroup[1].y, 'Other parts stay put when group toggle is off');
    await page.locator('#chart-move-group').check();

    // 2. Switch to Pro Charts (Matplotlib), load Multi-Line sample, render, insert & wait deterministically
    await page.locator('#chart-mode-mpl').click();
    await page.locator('#chart-samples button', { hasText: 'Multi-Line' }).click();
    await page.locator('#chart-preview-button').click();
    await page.waitForFunction(() => document.getElementById('chart-preview').naturalWidth > 100);
    await page.locator('#chart-insert').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('doom-studio-project')).layers.some((l) => l.plotSpec?.engine === 'matplotlib'));

    p = await getProject();
    const mplLayer = p.layers.find((l) => l.plotSpec?.engine === 'matplotlib');
    assert(mplLayer, 'Expected Matplotlib image layer');
    assert.equal(mplLayer.plotSpec.type, 'multi-line');
    assert.equal(mplLayer.plotSpec.dpi, 300);
    assert(mplLayer.src.startsWith('data:image/png;base64,'));
    fs.writeFileSync('qa/charts/sample-mpl-multiline.png', Buffer.from(mplLayer.src.split(',')[1], 'base64'));

    // Move Matplotlib plot slightly on canvas, then Load + Update and confirm moved coordinates persist
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(150);
    const movedY = (await getProject()).layers.find((l) => l.id === mplLayer.id).y;
    assert.equal(movedY, mplLayer.y + 10);

    await page.locator('#chart-edit-actions > summary').click();
    await page.locator('#chart-load').click();
    await page.locator('#chart-title').fill('Updated Index Comparison ($M)');
    await page.locator('#chart-update').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('doom-studio-project')).layers.some((l) => l.plotSpec?.title === 'Updated Index Comparison ($M)'));

    p = await getProject();
    const updatedMpl = p.layers.find((l) => l.id === mplLayer.id);
    assert.equal(updatedMpl.plotSpec.title, 'Updated Index Comparison ($M)');
    assert.equal(updatedMpl.y, movedY, 'Updated Matplotlib chart stays at moved Y coordinate');

    await page.screenshot({ path: 'qa/charts/two-modes-browser.png', fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS: UI discovery triggers, grid edits, partial JSON guard, SVG group vs part move, duplicate detachment, Matplotlib 300 DPI render/load/update');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
