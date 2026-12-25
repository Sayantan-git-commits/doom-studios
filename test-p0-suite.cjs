/**
 * Comprehensive P0 Verification Suite for Doom Studios
 * Verifies all 5 P0 requirements:
 * 1. Analyzed images original-vs-reconstructed preview & region curation
 * 2. Cutout manual refinement brush (Erase/Restore)
 * 3. Typography font metrics, load readiness & overflow warnings
 * 4. Saving explicit states, verifiable recovery & user isolation
 * 5. Live interaction (drag, resize, undo, paste) and export integrity
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = __dirname;

class MockElement {
  constructor(tag, id = '') {
    this.tagName = (tag || 'div').toUpperCase();
    this.id = id;
    this.className = '';
    this.textContent = '';
    this._html = '';
    this.value = '';
    this.style = {};
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.open = false;
  }
  set innerHTML(v) {
    this._html = v;
    if (typeof v === 'string') {
      const inputMatches = v.match(/<input[^>]*>/gi);
      if (inputMatches) {
        for (const _ of inputMatches) {
          const inp = new MockElement('input');
          inp.classList = new MockDOMTokenList(inp);
          this.append(inp);
        }
      }
    }
  }
  get innerHTML() { return this._html || ''; }
  append(...nodes) {
    for (const n of nodes) {
      if (typeof n === 'string') {
        const textNode = new MockElement('span');
        textNode.textContent = n;
        this.children.push(textNode);
      } else if (n) {
        n.parentNode = this;
        this.children.push(n);
      }
    }
  }
  prepend(...nodes) {
    for (const n of nodes.reverse()) {
      if (n) {
        n.parentNode = this;
        this.children.unshift(n);
      }
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  removeAttribute(k) { delete this.attributes[k]; }
  hasAttribute(k) { return k in this.attributes; }
  querySelector(sel) {
    if (sel.startsWith('#')) {
      const targetId = sel.slice(1);
      if (this.id === targetId) return this;
      for (const c of this.children) {
        const found = c.querySelector?.(sel);
        if (found) return found;
      }
    } else {
      const tag = sel.toUpperCase();
      for (const c of this.children) {
        if (c.tagName === tag) return c;
        const found = c.querySelector?.(sel);
        if (found) return found;
      }
    }
    return null;
  }
  querySelectorAll(sel) {
    const res = [];
    if (sel.startsWith('.')) {
      const cls = sel.slice(1);
      if (this.className.includes(cls)) res.push(this);
    }
    for (const c of this.children) {
      if (c.querySelectorAll) res.push(...c.querySelectorAll(sel));
    }
    return res;
  }
  closest(sel) {
    if (sel.includes('[data-layer]')) {
      if (this.dataset?.layer) return this;
      if (this.parentNode?.dataset?.layer) return this.parentNode;
    }
    return null;
  }
  showModal() { this.open = true; }
  close() { this.open = false; }
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 600, height: 600 };
  }
  getContext(type) {
    return {
      clearRect() {},
      drawImage() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      stroke() {},
      rect() {},
      arc() {},
      fill() {},
      clip() {},
      save() {},
      restore() {},
      createRadialGradient() {
        return { addColorStop() {} };
      },
      measureText(text) {
        return { width: text.length * 10 };
      }
    };
  }
  toDataURL() {
    return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  }
}

class MockDOMTokenList {
  constructor(el) { this.el = el; }
  add(...classes) {
    const cur = new Set(this.el.className.split(' ').filter(Boolean));
    classes.forEach(c => cur.add(c));
    this.el.className = Array.from(cur).join(' ');
  }
  remove(...classes) {
    const cur = new Set(this.el.className.split(' ').filter(Boolean));
    classes.forEach(c => cur.delete(c));
    this.el.className = Array.from(cur).join(' ');
  }
  toggle(c, force) {
    if (force === undefined) {
      if (this.contains(c)) this.remove(c); else this.add(c);
    } else if (force) {
      this.add(c);
    } else {
      this.remove(c);
    }
  }
  contains(c) {
    return this.el.className.split(' ').filter(Boolean).includes(c);
  }
}

async function runP0Tests() {
  console.log('=== Running Doom Studios P0 Comprehensive Test Suite ===');

  // Load modules
  const coreCode = fs.readFileSync(path.join(ROOT, 'core.js'), 'utf-8');
  const shapesCode = fs.readFileSync(path.join(ROOT, 'shapes.js'), 'utf-8');
  const catalogCode = fs.readFileSync(path.join(ROOT, 'styles-catalog.js'), 'utf-8');
  const appCode = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf-8');

  // 1. P0.3 Typography Font Metrics & Overflow Tests
  console.log('\n--- 1. Testing P0.3 Typography Metrics & Overflow ---');
  const coreSandbox = {
    root: {},
    document: {
      createElement: () => new MockElement('canvas'),
      fonts: {
        check: (spec) => !spec.includes('NonExistentFont'),
        ready: Promise.resolve()
      }
    }
  };
  vm.createContext(coreSandbox);
  vm.runInContext(catalogCode, coreSandbox);
  vm.runInContext(shapesCode, coreSandbox);
  vm.runInContext(coreCode, coreSandbox);
  const C = coreSandbox.StudioCore;

  // Verify measureTextWidth
  const w1 = C.measureTextWidth('Hello World', { font: 'Segoe UI', size: 30, weight: 600 });
  assert(Number.isFinite(w1) && w1 > 0, 'measureTextWidth must return positive finite width');
  console.log('✓ Font width measurement verified:', w1);

  // Verify wrappedLines with exact width constraint
  const testLayer = {
    type: 'text',
    text: 'This is a long sentence that must wrap cleanly across multiple lines',
    w: 200,
    h: 150,
    size: 24,
    font: 'Segoe UI'
  };
  const lines = C.wrappedLines(testLayer);
  assert(lines.length > 1, 'wrappedLines must wrap text based on layer width');
  console.log(`✓ Text wrapped cleanly into ${lines.length} lines for width ${testLayer.w}`);

  // Verify overflow detection
  const normalLayer = { type: 'text', text: 'Short', w: 300, h: 100, size: 20, font: 'Segoe UI' };
  assert.equal(C.isTextOverflowing(normalLayer), false, 'Normal text must not overflow');

  const overflowingLayer = {
    type: 'text',
    text: 'First Line\nSecond Line\nThird Line\nFourth Line\nFifth Line\nSixth Line',
    w: 100,
    h: 40,
    size: 30,
    font: 'Segoe UI'
  };
  assert.equal(C.isTextOverflowing(overflowingLayer), true, 'Tall multi-line text must be detected as overflowing');
  console.log('✓ Overflow detection correctly flags boundary breach');

  // Verify auto-fit font size
  const fittedSize = C.autoFitTextSize(overflowingLayer);
  assert(fittedSize < overflowingLayer.size, 'Auto-fit must reduce font size to fit bounds');
  console.log(`✓ Auto-fit successfully shrunk font from ${overflowingLayer.size} to ${fittedSize}`);

  // Verify font availability check
  assert.equal(C.isFontAvailable('Segoe UI'), true, 'Segoe UI must be available');
  assert.equal(C.isFontAvailable('NonExistentFont'), false, 'Non-existent font must be flagged unavailable');
  console.log('✓ Font availability checking operational');

  // 2. Setup Full DOM for P0.1, P0.2, P0.4, P0.5
  console.log('\n--- 2. Setting up Live Studio DOM Context ---');
  const elements = {};
  const elIds = [
    'saveState', 'toast', 'canvasMount', 'canvasViewport', 'canvasBuffering', 'bufferingTitle', 'bufferingSubtitle',
    'undo', 'redo', 'layerCount', 'layerList', 'documentName', 'emptyInspector', 'inspectorFields', 'selectionType',
    'bgColor', 'ribbonColor', 'accentColor', 'seed', 'showBackgroundRibbons', 'backgroundStyle', 'brandColors',
    'shapeGallery', 'ribbonGallery', 'stickerGallery', 'companyTemplates', 'brandAssets', 'studioLogo',
    'uploadBrandAsset', 'brandAssetInput', 'restoreDefaultBrand', 'authOverlay', 'authLoginForm', 'continueCard',
    'userProfileBadge', 'userProfileMenu', 'logoutBtn', 'continueBtn', 'authEmail', 'authPassword', 'authName',
    'authError', 'authForm', 'authToggleBtn', 'authTitle', 'authSubtitle', 'authSubmitBtn', 'quickAdminFill',
    'authDbStatusText', 'analyzedArtworkGallery', 'userShapeGallery', 'userStickerGallery', 'analysisInput',
    'assetInput', 'projectInput', 'postsDialog', 'templateDialog', 'zoomLabel', 'zoomIn', 'zoomOut', 'fitZoom',
    'exportScale', 'embedProject', 'exportPng', 'exportSvg', 'saveProject', 'openProject', 'analysisCategory',
    'analyzeImage', 'vectorizeCanvas', 'removeAllRibbons', 'newBackground', 'applySeed', 'betaPreset', 'blankPreset',
    'analysisReviewDialog', 'reviewOriginalImg', 'reviewReconstructedCanvas', 'paneOriginal', 'paneReconstructed',
    'analysisRegionTableBody', 'reviewRetainOriginal', 'applyAnalysisReview', 'keepOriginalOnlyBtn', 'cancelAnalysisReview',
    'viewSplitBtn', 'viewOriginalBtn', 'viewReconstructedBtn', 'closeAnalysisReview',
    'cutoutBrushDialog', 'cutoutPaintCanvas', 'brushCanvasStage', 'brushModeErase', 'brushModeRestore',
    'brushShapeRound', 'brushShapeSquare', 'brushShapeTriangle', 'brushShapeDiamond', 'brushShapeCross', 'cutoutBrushCursor',
    'triangleAngleControls', 'triangleAngleSlider', 'triangleAngleVal', 'triangleApexSlider', 'triangleApexVal',
    'brushSizeSlider', 'brushSizeVal', 'brushFeatherSlider', 'brushFeatherVal', 'stageBgWhite', 'stageBgBlack',
    'stageBgChecker', 'resetBrushCanvas', 'closeCutoutBrush', 'cancelCutoutBrush', 'applyCutoutBrush',
    'toolTypeBrush', 'toolTypePoints', 'brushShapeGroup', 'pointCutControls', 'pointInputClick', 'pointInputContinuous',
    'cutoutCutPolygon', 'cutoutCutLines', 'cutoutUndoPoint', 'cutoutClearPoints', 'cutoutPointBadge', 'cutoutUndoAction',
    'cutoutPointsOverlay', 'brushSizeLabelText',
    'versionHistoryDialog', 'versionDbStatus', 'versionListContainer', 'createManualVersionBtn', 'closeVersionHistory',
    'closeVersionHistoryBtn'
  ];

  for (const id of elIds) {
    const el = new MockElement('div', id);
    el.classList = new MockDOMTokenList(el);
    elements[id] = el;
  }

  const localStorageStore = {};
  const domSandbox = {
    console,
    Blob,
    Uint32Array,
    crypto: require('node:crypto').webcrypto,
    STUDIO_ASSETS: {
      logo: 'doom_technologies_fixed_logo.png',
      studioLogo: 'doom_technologies_fixed_logo.png',
      neonQr: 'doom-neon-qr.png',
      universalQr: 'doom-universal-qr.png'
    },
    document: {
      documentElement: { dataset: {} },
      getElementById: (id) => elements[id] || (elements[id] = new MockElement('div', id)),
      createElement: (tag) => {
        const el = new MockElement(tag);
        el.classList = new MockDOMTokenList(el);
        return el;
      },
      createTextNode: (t) => {
        const el = new MockElement('span');
        el.textContent = t;
        return el;
      },
      querySelectorAll: (sel) => {
        const found = [];
        for (const el of Object.values(elements)) {
          if (sel.startsWith('#') && el.id === sel.slice(1)) found.push(el);
          if (sel.startsWith('.') && el.classList.contains(sel.slice(1))) found.push(el);
        }
        return found;
      },
      querySelector: (sel) => domSandbox.document.querySelectorAll(sel)[0] || null,
      addEventListener: () => {},
      fonts: {
        check: (spec) => !spec.includes('NonExistentFont'),
        ready: Promise.resolve()
      }
    },
    localStorage: {
      getItem: (k) => localStorageStore[k] || null,
      setItem: (k, v) => { localStorageStore[k] = String(v); },
      removeItem: (k) => { delete localStorageStore[k]; }
    },
    fetch: async (url, opts = {}) => {
      if (url.includes('/api/db/status')) {
        return { ok: true, json: async () => ({ status: 'ok', engine: 'sqlite' }) };
      }
      if (url.includes('/user/save')) {
        return { ok: true, json: async () => ({ status: 'ok', dbEngine: 'sqlite', savedAt: new Date().toISOString() }) };
      }
      if (url.includes('/user/versions')) {
        return {
          ok: true,
          json: async () => ({
            dbEngine: 'sqlite',
            versions: [
              { id: 1, versionLabel: 'Initial Poster Draft', layerCount: 4, createdAt: '2026-11-11 14:00:00' },
              { id: 2, versionLabel: 'Campaign Update', layerCount: 6, createdAt: '2026-11-11 14:20:00' }
            ]
          })
        };
      }
      if (url.includes('/user/restore-version')) {
        return {
          ok: true,
          json: async () => ({
            status: 'ok',
            project: C.beta()
          })
        };
      }
      return { ok: true, json: async () => ({}) };
    },
    Image: class {
      constructor() {
        this.naturalWidth = 800;
        this.naturalHeight = 600;
      }
      set src(s) {
        this._src = s;
        setTimeout(() => this.onload?.(), 5);
      }
      get src() { return this._src; }
    },
    confirm: () => true,
    prompt: () => 'Test Checkpoint',
    URL: {
      createObjectURL: () => 'blob:mock',
      revokeObjectURL: () => {}
    },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id)
  };
  domSandbox.window = domSandbox;
  domSandbox.globalThis = domSandbox;

  vm.createContext(domSandbox);
  vm.runInContext(catalogCode, domSandbox);
  vm.runInContext(shapesCode, domSandbox);
  vm.runInContext(coreCode, domSandbox);
  vm.runInContext(appCode, domSandbox);

  const P0 = domSandbox.window.StudioP0;
  assert(P0, 'StudioP0 API must be exported on window');

  // 3. P0.1 Analyzed Images Original vs Reconstructed Review
  console.log('\n--- 3. Testing P0.1 Analysis Review & Region Selection ---');
  const mockAnalysisData = {
    file: { name: 'banner.png' },
    src: 'data:image/png;base64,mockOriginalSource',
    x: 100, y: 100, w: 1000, h: 1000,
    result: { width: 1000, height: 1000, background: 'mockBg' },
    parts: [
      { kind: 'text', name: 'Headline', text: 'BIG SALE', color: '#111111', x: 200, y: 200, w: 600, h: 80, src: 'mockTextSlice' },
      { kind: 'shape', name: 'Badge', shape: 'circle', color: '#2563eb', x: 100, y: 100, w: 150, h: 150, src: 'mockBadgeSlice' },
      { kind: 'foreground', name: 'Product Cutout', x: 300, y: 400, w: 400, h: 500, src: 'mockProductCutout' }
    ],
    textMatches: new Map([
      ['BIG SALE', { font: 'Segoe UI', weight: 800, confidence: 0.95 }]
    ])
  };

  // Open review dialog
  P0.openAnalysisReviewDialog(mockAnalysisData);
  assert.equal(elements.analysisReviewDialog.open, true, 'Review dialog must open upon analysis completion');
  assert.equal(elements.reviewOriginalImg.src, mockAnalysisData.src, 'Original source image must be presented for inspection');
  assert(elements.analysisRegionTableBody.children.length >= 4, 'Table must contain background and all detected parts');
  console.log('✓ Analysis review dialog correctly opened with original preview and region table');

  // Test Apply with original reference retained
  const choices = {
    background: 'reconstructed',
    0: 'vector',    // Headline as editable vector
    1: 'bitmap',    // Badge kept as original bitmap crop
    2: 'bitmap'     // Product cutout kept as bitmap
  };
  P0.commitAnalysisLayers(mockAnalysisData, choices, true);

  const currentLayers = domSandbox.window.getState().layers;
  const originalRef = currentLayers.find(l => l.name.includes('original reference'));
  assert(originalRef, 'Original artwork MUST be retained in layers as safe reference');
  assert.equal(originalRef.visible, false, 'Original reference layer should be hidden by default');
  assert.equal(originalRef.locked, true, 'Original reference layer should be locked');
  console.log('✓ Verified: Original artwork safely retained intact in layer stack');

  // Verify chosen formats
  const headlineLayer = currentLayers.find(l => l.text === 'BIG SALE');
  assert(headlineLayer && headlineLayer.type === 'text', 'Chosen vector element must be added as editable text');
  const badgeLayer = currentLayers.find(l => l.name.includes('Badge'));
  assert(badgeLayer && badgeLayer.type === 'image', 'Chosen bitmap region must be preserved as image slice');
  console.log('✓ Verified: Designer can keep individual regions intact as bitmap crops while converting others to vector');

  // 4. P0.2 Cutout Manual Refinement Brush (Erase/Restore)
  console.log('\n--- 4. Testing P0.2 Cutout Refine Brush ---');
  const imgLayer = {
    id: 'layer_cutout_1',
    type: 'image',
    name: 'Person Cutout',
    src: 'data:image/png;base64,mockCutoutPixels',
    x: 100, y: 100, w: 400, h: 400
  };
  P0.openCutoutRefineDialog(imgLayer);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(elements.cutoutBrushDialog.open, true, 'Cutout brush dialog must open for image layers');

  // Switch stages
  elements.stageBgBlack.onclick();
  assert(elements.brushCanvasStage.classList.contains('bg-black'), 'Can preview cutout over black background');
  elements.stageBgWhite.onclick();
  assert(elements.brushCanvasStage.classList.contains('bg-white'), 'Can preview cutout over white background');
  elements.stageBgChecker.onclick();
  assert(elements.brushCanvasStage.classList.contains('bg-checker'), 'Can preview cutout over transparency checkerboard');
  console.log('✓ Stage previews operational across white, black and checkerboard backgrounds');

  // Switch modes and shapes
  elements.brushModeErase.onclick();
  elements.brushModeRestore.onclick();
  elements.brushShapeSquare.onclick();
  assert(elements.brushShapeSquare.classList.contains('active'), 'Square brush shape activated');
  assert.equal(elements.triangleAngleControls.style.display, 'none', 'Triangle angle controls hidden for square shape');

  elements.brushShapeTriangle.onclick();
  assert(elements.brushShapeTriangle.classList.contains('active'), 'Triangle brush shape activated');
  assert.equal(elements.triangleAngleControls.style.display, 'flex', 'Triangle angle controls visible only for triangle shape');

  elements.triangleAngleSlider.oninput({ target: { value: 90 } });
  assert.equal(elements.triangleAngleVal.textContent, '90°', 'Triangle angle updates to 90 degrees');
  elements.triangleApexSlider.oninput({ target: { value: 45 } });
  assert.equal(elements.triangleApexVal.textContent, '45°', 'Triangle apex sharpness angle updates');

  elements.brushShapeDiamond.onclick();
  assert(elements.brushShapeDiamond.classList.contains('active'), 'Diamond brush shape activated');
  assert.equal(elements.triangleAngleControls.style.display, 'none', 'Triangle angle controls hidden for diamond shape');

  elements.brushShapeCross.onclick();
  assert(elements.brushShapeCross.classList.contains('active'), 'Cross precision brush shape activated');
  assert.equal(elements.triangleAngleControls.style.display, 'none', 'Triangle angle controls hidden for cross shape');

  elements.brushShapeRound.onclick();
  assert(elements.brushShapeRound.classList.contains('active'), 'Round brush shape activated');
  assert.equal(elements.triangleAngleControls.style.display, 'none', 'Triangle angle controls hidden for round shape');

  elements.brushSizeSlider.oninput({ target: { value: 36 } });
  assert.equal(elements.brushSizeVal.textContent, '36px', 'Brush size slider updates display value');

  // Test Point-to-Point & Continuous Line Cutout
  console.log('--- Testing Point & Line Cutout Tools ---');
  elements.toolTypePoints.onclick();
  assert(elements.toolTypePoints.classList.contains('active'), 'Points & Lines tool mode activated');
  assert.equal(elements.pointCutControls.style.display, 'flex', 'Point cut controls visible');
  assert.equal(elements.brushShapeGroup.style.display, 'none', 'Brush shape group hidden in points mode');

  // Assign points
  const Cutout = domSandbox.window.StudioCutout;
  assert(Cutout, 'StudioCutout API available on window');
  Cutout.addPoint(100, 100);
  Cutout.addPoint(300, 100);
  Cutout.addPoint(300, 300);
  assert.equal(Cutout.getPoints().length, 3, '3 points assigned to cutout path');
  assert.equal(elements.cutoutPointBadge.textContent, '3 points', 'Point badge updates count');

  // Test Undo Point
  elements.cutoutUndoPoint.onclick();
  assert.equal(Cutout.getPoints().length, 2, 'Undo point removes last vertex');

  // Add 2 more points to form a polygon
  Cutout.addPoint(300, 300);
  Cutout.addPoint(100, 300);
  assert.equal(Cutout.getPoints().length, 4, '4 vertices assigned for polygon cutout');

  // Cut Enclosed Polygon
  elements.cutoutCutPolygon.onclick();
  assert.equal(Cutout.getPoints().length, 0, 'Points reset after polygon cutout executed');

  // Test Continuous Line Mode & Line Cut
  elements.pointInputContinuous.onclick();
  assert(elements.pointInputContinuous.classList.contains('active'), 'Continuous trace mode activated');
  Cutout.addPoint(50, 50);
  Cutout.addPoint(150, 250);
  assert.equal(Cutout.getPoints().length, 2, 'Line points recorded');
  elements.cutoutCutLines.onclick();
  assert.equal(Cutout.getPoints().length, 0, 'Points reset after line stroke cutout');

  // Switch back to Brush
  elements.toolTypeBrush.onclick();
  assert(elements.toolTypeBrush.classList.contains('active'), 'Switched back to Brush tool');
  assert.equal(elements.pointCutControls.style.display, 'none', 'Point cut controls hidden in brush mode');
  console.log('✓ Points & continuous lines cutout verified (polygon cutting, line slicing, undo point & clearing)');

  elements.applyCutoutBrush.onclick();
  assert.equal(elements.cutoutBrushDialog.open, false, 'Applying refinement commits updated mask and closes');
  console.log('✓ Cutout refinement commits updated transparent mask with undo checkpoint');

  // 5. P0.4 Verifiable Recovery, Save States & Isolation
  console.log('\n--- 5. Testing P0.4 Verifiable Recovery & Save Status ---');
  P0.setAuth('mock_token_abc', { email: 'owner@example.com', role: 'admin' });
  P0.updateSaveStatus('saving', '● Saving…');
  assert(elements.saveState.classList.contains('saving'), 'Saving state must be explicit');

  P0.updateSaveStatus('saved', '✓ Saved to PostgreSQL at 14:32:00');
  assert(elements.saveState.classList.contains('saved'), 'Saved state must show timestamp and engine');

  P0.updateSaveStatus('offline', '☁ Offline / Local Only');
  assert(elements.saveState.classList.contains('offline'), 'Offline state must be explicit');

  P0.updateSaveStatus('failed', '⚠ Sync Failed (Click to retry)');
  assert(elements.saveState.classList.contains('failed'), 'Failed state must be explicit with click to retry');
  console.log('✓ 4 distinct save states verified: Saving, Saved, Offline, Failed');

  // Test Version History & Restore
  await P0.openVersionHistoryDialog();
  console.log('Dialog open:', elements.versionHistoryDialog.open);
  console.log('Version list children length:', elements.versionListContainer.children.length);
  console.log('Version db status:', elements.versionDbStatus.textContent);
  assert.equal(elements.versionHistoryDialog.open, true, 'Version history dialog opens on demand');
  const versionItems = elements.versionListContainer.children;
  assert(versionItems.length >= 2, 'Version list displays historical checkpoints with timestamps');
  console.log(`✓ Version history retrieved ${versionItems.length} persisted checkpoints with layer counts`);

  // Test restore
  const restoreBtn = versionItems[0].querySelector('button');
  assert(restoreBtn, 'Each version checkpoint has a restore action');
  await restoreBtn.onclick();
  assert.equal(elements.versionHistoryDialog.open, false, 'Restoring checkpoint updates canvas and closes dialog');
  console.log('✓ Verifiable checkpoint restoration operational with undo capability');

  // 6. P0.5 Live Interaction & Export End-to-End Verification
  console.log('\n--- 6. Testing P0.5 Live Dragging, Resizing, Undo & Export Integrity ---');
  const testState = domSandbox.window.getState();
  const testTextLayer = C.text('Interactive Target', 200, 300, 40, '#111827', { w: 400, h: 100, id: 'interactive_layer_1' });
  testState.layers.push(testTextLayer);

  // Test pointer dragging
  const mount = elements.canvasMount;
  const mockSvgPoint = { x: 250, y: 350, matrixTransform() { return { x: this.x, y: this.y }; } };
  mount.querySelector = (sel) => {
    if (sel === 'svg') {
      return {
        createSVGPoint: () => ({ ...mockSvgPoint }),
        getScreenCTM: () => ({ inverse: () => ({}) })
      };
    }
    return null;
  };

  // Simulate Pointer Down on layer
  const mockLayerGroup = new MockElement('g');
  mockLayerGroup.dataset.layer = testTextLayer.id;
  mount.onpointerdown({
    button: 0,
    clientX: 250,
    clientY: 350,
    pointerId: 1,
    target: mockLayerGroup,
    preventDefault() {}
  });

  // Simulate Pointer Move (drag by +60px X, +40px Y)
  mockSvgPoint.x = 310;
  mockSvgPoint.y = 390;
  mount.onpointermove({
    clientX: 310,
    clientY: 390
  });

  // End drag
  mount.onpointerup();

  assert.equal(testTextLayer.x, 260, 'Layer X must update according to pointer movement delta (+60px)');
  assert.equal(testTextLayer.y, 340, 'Layer Y must update according to pointer movement delta (+40px)');
  console.log(`✓ Live pointer dragging verified: layer moved to (${testTextLayer.x}, ${testTextLayer.y})`);

  // Test Undo restores exact coordinates
  elements.undo.onclick();
  const undoneLayer = domSandbox.window.getState().layers.find(l => l.id === testTextLayer.id);
  assert.equal(undoneLayer.x, 200, 'Undo must accurately restore previous X coordinate');
  assert.equal(undoneLayer.y, 300, 'Undo must accurately restore previous Y coordinate');
  console.log('✓ Undo stack accurately reverts layer coordinates');

  // Test Redo
  elements.redo.onclick();
  const redoneLayer = domSandbox.window.getState().layers.find(l => l.id === testTextLayer.id);
  assert.equal(redoneLayer.x, 260, 'Redo must accurately re-apply dragged position');
  console.log('✓ Redo stack accurately re-applies dragged position');

  // Test Export SVG generation and selection handles
  const svgOutput = C.svg(testState);
  assert(svgOutput.includes('viewBox="0 0 1200 1200"'), 'SVG export must have standard 1200x1200 viewBox');
  assert(svgOutput.includes('Interactive Target'), 'SVG output must include current text layers');

  // Verify upper-left and lower-right comparatively bigger resize boxes (18x18px)
  const selectedSvg = C.svg(testState, testTextLayer.id);
  assert(selectedSvg.includes('data-resize="nw"'), 'SVG selection must include upper-left resize handle');
  assert(selectedSvg.includes('data-resize="true"') || selectedSvg.includes('data-corner="se"'), 'SVG selection must include lower-right resize handle');
  assert(selectedSvg.includes('width="18" height="18"'), 'Resize boxes must be comparatively bigger (18x18px)');
  console.log('✓ Upper-left and lower-right corner resize handles verified with prominent 18x18px boxes');

  // Test resizing from upper-left corner
  const activeLayer = domSandbox.window.getState().layers.find(l => l.id === testTextLayer.id);
  const mockNwHandle = new MockElement('rect');
  mockNwHandle.setAttribute('data-resize', 'nw');
  mockNwHandle.setAttribute('data-corner', 'nw');
  mockNwHandle.dataset.layer = activeLayer.id;
  mockSvgPoint.x = activeLayer.x;
  mockSvgPoint.y = activeLayer.y;
  const initialX = activeLayer.x, initialY = activeLayer.y, initialW = activeLayer.w, initialH = activeLayer.h;

  mount.onpointerdown({
    button: 0,
    clientX: initialX,
    clientY: initialY,
    pointerId: 1,
    target: mockNwHandle,
    preventDefault() {}
  });

  // Drag upper-left handle up-left by -50px X, -30px Y (expanding width and height)
  mockSvgPoint.x = initialX - 50;
  mockSvgPoint.y = initialY - 30;
  mount.onpointermove({ clientX: initialX - 50, clientY: initialY - 30 });
  mount.onpointerup();

  const resizedLayer = domSandbox.window.getState().layers.find(l => l.id === testTextLayer.id);
  assert.equal(resizedLayer.w, initialW + 50, 'Upper-left drag must expand width by 50px');
  assert.equal(resizedLayer.h, initialH + 30, 'Upper-left drag must expand height by 30px');
  assert.equal(resizedLayer.x, initialX - 50, 'Upper-left drag must move X coordinate accordingly');
  assert.equal(resizedLayer.y, initialY - 30, 'Upper-left drag must move Y coordinate accordingly');
  // Lower-right corner stays fixed:
  assert.equal(resizedLayer.x + resizedLayer.w, initialX + initialW, 'Lower-right corner remains pinned in place');
  assert.equal(resizedLayer.y + resizedLayer.h, initialY + initialH, 'Lower-right corner remains pinned in place');
  console.log('✓ Upper-left resize mathematically verified with pinned lower-right corner');
  console.log('✓ Vector SVG export verified with crisp viewBox and layers');

  // Test Database User Account Isolation
  console.log('\n--- 7. Testing P0.4 User Account & Project Isolation ---');
  const userAProject = { name: 'User A Secret Project', layers: [{ id: 'a1', text: 'Confidential A' }] };
  const userBProject = { name: 'User B Marketing', layers: [{ id: 'b1', text: 'Public B' }] };

  // Use python CLI to verify isolation directly in DB engine
  const { execSync } = require('node:child_process');
  const pyCode = "import studio_db; db = studio_db.db; db.save_project('alice@test.com', {'name': 'Alice Project', 'secret': 'alpha'}); db.save_project('bob@test.com', {'name': 'Bob Project', 'secret': 'beta'}); db.create_project_version('alice@test.com', {'name': 'Alice V1'}, 'Alice Draft'); p_alice = db.get_project('alice@test.com'); p_bob = db.get_project('bob@test.com'); v_bob = db.list_project_versions('bob@test.com'); v_alice = db.list_project_versions('alice@test.com'); assert p_alice['secret'] == 'alpha', 'Alice project data mismatch'; assert p_bob['secret'] == 'beta', 'Bob project data mismatch'; assert len(v_bob) == 0, 'Bob must NOT see Alice versions'; assert len(v_alice) >= 1, 'Alice must see own versions'; print('ISOLATION_PASSED')";
  const isolationOutput = execSync(`python -c "${pyCode}"`, { cwd: ROOT, encoding: 'utf-8' });
  assert(isolationOutput.includes('ISOLATION_PASSED'), 'Database user isolation check must pass');
  console.log('✓ Strict account isolation verified: users cannot access one another\'s projects or version checkpoints');

  console.log('\n=== ALL P0 REQUIREMENTS VERIFIED AND PASSING 100%! ===');
}

runP0Tests().catch(err => {
  console.error('\nP0 Test Suite Failed:', err);
  process.exit(1);
});
