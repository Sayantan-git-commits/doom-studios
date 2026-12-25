// Brand management regression tests: brand assets list, upload asset, remove built-in/custom, restore defaults, neon QR
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');

class El {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.value = '';
    this.dataset = {};
    this.style = {};
    this.classList = {
      toggle() {},
      add() {},
      remove() {}
    };
    this._html = '';
  }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  set innerHTML(v) { this._html = v; }
  get innerHTML() { return this._html; }
  querySelector(sel) {
    if (sel === '.brand-asset') return this.children.find(c => c.className === 'brand-asset');
    if (sel === '.brand-asset-remove') return this.children.find(c => c.className === 'brand-asset-remove');
    if (sel === 'span') return this.children.find(c => c.tagName === 'SPAN');
    if (!this._queries) this._queries = {};
    if (!this._queries[sel]) this._queries[sel] = new El(sel.replace(/[^a-zA-Z0-9]/g, '') || 'div');
    return this._queries[sel];
  }
  querySelectorAll(sel) {
    const res = [];
    for (const c of this.children) {
      if (c.className === sel.replace('.', '')) res.push(c);
      if (c.tagName === sel.toUpperCase()) res.push(c);
      if (c.querySelectorAll) res.push(...c.querySelectorAll(sel));
    }
    return res;
  }
  setAttribute(k, v) { this[k] = v; }
  removeAttribute(k) { delete this[k]; }
  click() { this.onclick?.({ target: this, stopPropagation() {} }); }
  focus() {}
  getBoundingClientRect() { return { width: 600 }; }
}

const ids = {};
for (const m of fs.readFileSync('index.html', 'utf8').matchAll(/id="([^"]+)"/g)) ids[m[1]] = new El();
const tabs = ['background', 'templates', 'elements', 'brand', 'layers'].map(tab => {
  const b = new El('button');
  b.dataset.tab = tab;
  return b;
});

const storage = new Map();
class MockFileReader {
  readAsDataURL(file) {
    setTimeout(() => {
      this.result = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      this.onload?.();
    }, 0);
  }
}

const ctx = {
  console,
  Blob,
  Uint32Array,
  FileReader: MockFileReader,
  crypto: require('node:crypto').webcrypto,
  setTimeout: fn => { setImmediate(fn); return 1; },
  clearTimeout() {},
  confirm: () => true,
  prompt: (msg, def) => def || 'My Partner Asset',
  localStorage: {
    getItem: k => storage.get(k) || null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  },
  URL: { createObjectURL: () => 'blob:local', revokeObjectURL() {} },
  document: {
    documentElement: { dataset: {} },
    querySelector: s => tabs.find(t => s.includes(t.dataset.tab)),
    activeElement: { tagName: 'BODY' },
    getElementById: id => ids[id] || (ids[id] = new El()),
    createElement: t => new El(t),
    createTextNode: text => Object.assign(new El('span'), { textContent: text }),
    querySelectorAll: s => s === '[data-tab]' ? tabs : [],
    addEventListener() {}
  }
};
ctx.window = ctx;
ctx.STUDIO_ASSETS = {
  studioLogo: 'data:image/png;base64,AA==',
  logo: 'data:image/png;base64,BB==',
  doomMark: 'data:image/png;base64,CC==',
  logo: 'data:image/png;base64,DD=='
};

vm.createContext(ctx);

// Run dependencies
for (const f of ['styles-catalog.js', 'shapes.js', 'core.js', 'templates.js', 'templates-ui.js']) {
  if (fs.existsSync(f)) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
}

// 1. Verify window.STUDIO_ASSETS.doomMark exists
assert(ctx.STUDIO_ASSETS.doomMark, 'doomMark must be present in window.STUDIO_ASSETS');
console.log('✓ window.STUDIO_ASSETS.doomMark verified');

// Seed admin session so brand kit tests run against admin assets
storage.set('doom_auth_user', JSON.stringify({ email: 'owner@example.com', role: 'admin' }));
storage.set('doom_auth_token', 'test-token');

// Run app.js
vm.runInContext(fs.readFileSync('app.js', 'utf8'), ctx, { filename: 'app.js' });
console.log('✓ app.js initialized');

// 2. Test initial brand rendering
const brandList = ids.brandAssets;
assert(brandList.children.length >= 2, 'brandAssets must have asset wraps');
const assetNames = brandList.children.map(wrap => {
  const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
  const span = assetBtn?.children.find(c => c.tagName === 'SPAN');
  return span?.textContent;
});
console.log('Initial brand assets rendered:', assetNames);
assert(assetNames.includes('Doom 3D logo'), 'Doom 3D logo must be rendered in brand assets');
assert(assetNames.includes('Doom Studios logo'), 'Universal QR must be rendered in brand assets');

// 3. Test removing built-in asset (doomMark)
const neonWrap = brandList.children.find(wrap => {
  const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
  const span = assetBtn?.children.find(c => c.tagName === 'SPAN');
  return span?.textContent === 'Doom 3D logo';
});
assert(neonWrap, 'Doom logo wrap must exist');
const neonRemoveBtn = neonWrap.children.find(c => c.className === 'brand-asset-remove');
assert(neonRemoveBtn, 'Remove button must exist on asset wrap');
neonRemoveBtn.onclick({ stopPropagation() {} });

// After removal:
const namesAfterRemove = brandList.children.map(wrap => {
  const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
  return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent;
});
assert(!namesAfterRemove.includes('Doom 3D logo'), 'Doom 3D logo must be hidden after remove');
assert(storage.get('doom-studio-brand-hidden').includes('doomMark'), 'doomMark must be recorded in hiddenBrand');
assert.equal(ids.restoreDefaultBrand.style.display, 'block', 'Restore default button must be displayed');
console.log('✓ Built-in asset remove hides card and displays restoreDefaultBrand');

// 4. Test restore default brand assets
ids.restoreDefaultBrand.click();
const namesAfterRestore = brandList.children.map(wrap => {
  const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
  return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent;
});
assert(namesAfterRestore.includes('Doom 3D logo'), 'Doom logo must be restored');
assert.equal(ids.restoreDefaultBrand.style.display, 'none', 'Restore default button must be hidden');
console.log('✓ Restore default brand assets brings back hidden assets');

// 5. Test adding custom brand asset
const fakeDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
ctx.readData = async () => fakeDataUrl;

(async () => {
  await ids.brandAssetInput.onchange({
    target: {
      files: [{ name: 'partner-badge.png', size: 1024, type: 'image/png' }],
      value: ''
    }
  });

  const namesAfterAdd = brandList.children.map(wrap => {
    const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
    return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent;
  });
  console.log('Brand assets after upload:', namesAfterAdd);
  assert(namesAfterAdd.includes('partner badge'), 'New brand asset must be rendered');
  assert(storage.get('doom-studio-brand').includes('partner badge'), 'New brand asset must be in localStorage');
  console.log('✓ Brand asset upload & custom card verified');

  // Test remove custom brand asset
  const customWrap = brandList.children.find(wrap => {
    const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
    return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent === 'partner badge';
  });
  assert(customWrap, 'Custom wrap must exist');
  customWrap.children.find(c => c.className === 'brand-asset-remove').onclick({ stopPropagation() {} });

  const namesAfterCustomRemove = brandList.children.map(wrap => {
    const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
    return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent;
  });
  assert(!namesAfterCustomRemove.includes('partner badge'), 'Custom asset must be removed');
  assert(!storage.get('doom-studio-brand')?.includes('partner badge'), 'Custom asset must be gone from localStorage');
  console.log('✓ Custom brand asset remove verified');

  console.log('PASS: All brand asset management tests passed 100%!');
})().catch(e => {
  console.error(e);
  process.exit(1);
});
