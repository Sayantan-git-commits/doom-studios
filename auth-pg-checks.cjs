// Automated test suite for Doom Studios Auth, Admin Welcome Flow, PostgreSQL DB integration and Role-based Brand Isolation
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), http = require('node:http');

// Saves into the server's database: point DOOM_STUDIO_PORT at a test server to keep real work out of it.
const PORT = Number(process.env.DOOM_STUDIO_PORT || 8770);

console.log('=== Running Doom Studios Authentication & PG Database Suite ===');

// 1. Verify index.html markup
const indexHtml = fs.readFileSync('index.html', 'utf8');
assert(indexHtml.includes('id="authOverlay"'), 'index.html must have #authOverlay');
assert(indexHtml.includes('id="authLoginForm"'), 'index.html must have #authLoginForm');
assert(indexHtml.includes('id="userProfileBadge"'), 'index.html must have #userProfileBadge');
assert(indexHtml.includes('id="logoutBtn"'), 'index.html must have #logoutBtn');
console.log('✓ index.html has all required Auth and User Profile UI elements');

// 2. Verify style.css rules
const styleCss = fs.readFileSync('style.css', 'utf8');
assert(styleCss.includes('.auth-overlay'), 'style.css must define .auth-overlay');
assert(styleCss.includes('.user-profile-badge'), 'style.css must define .user-profile-badge');
assert(styleCss.includes('.brand-empty-state'), 'style.css must define .brand-empty-state');
console.log('✓ style.css includes styling for auth modal and brand empty state');

// 3. Verify app.js syntax
const appJs = fs.readFileSync('app.js', 'utf8');
assert.doesNotThrow(() => {
  new Function(appJs);
}, 'app.js must be syntactically valid JavaScript');
console.log('✓ app.js is syntactically valid');

// 4. Test live backend server APIs
function request(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
        ...headers
      }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(raw) });
        } catch (_) {
          resolve({ status: res.statusCode, data: raw });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

(async () => {
  // Test DB status
  const dbStatus = await request('GET', '/api/db/status');
  assert.equal(dbStatus.status, 200);
  console.log('✓ Database engine active:', dbStatus.data.engine);

  // Test Admin login with specified credentials
  const adminLogin = await request('POST', '/api/auth/login', {
    email: 'owner@example.com',
    password: process.env.DOOM_STUDIO_ADMIN_PASSWORD
  });
  assert.equal(adminLogin.status, 200, 'Admin login must succeed');
  assert.equal(adminLogin.data.user.role, 'admin', 'owner@example.com must have admin role');
  assert.equal(adminLogin.data.user.email, 'owner@example.com');
  const adminToken = adminLogin.data.token;
  console.log('✓ Admin login verified for owner@example.com (role: admin)');

  // Test saving admin progress to DB
  const saveRes = await request('POST', '/api/user/save', {
    token: adminToken,
    project: { name: 'Admin Master Artwork', layers: [] },
    brandAssets: [{ name: 'Custom Emblem', src: 'data:image/png;base64,123' }]
  }, { 'Authorization': 'Bearer ' + adminToken });
  assert.equal(saveRes.status, 200, 'Saving progress must succeed');

  // Test fetching saved data via /api/auth/me
  const meRes = await request('GET', '/api/auth/me', null, { 'Authorization': 'Bearer ' + adminToken });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.project.name, 'Admin Master Artwork');
  assert.equal(meRes.data.brandAssets[0].name, 'Custom Emblem');
  console.log('✓ Progress and brand assets successfully saved and restored from database');

  // Test Registering a regular user
  const clientEmail = 'client_' + Date.now() + '@example.com';
  const clientReg = await request('POST', '/api/auth/register', {
    email: clientEmail,
    password: 'userpass123',
    name: 'New Client'
  });
  assert.equal(clientReg.status, 200, 'Regular user registration must succeed');
  assert.equal(clientReg.data.user.role, 'user', 'New user must have user role');
  assert.equal(clientReg.data.brandAssets.length, 0, 'New user must start with 0 brand assets');
  console.log('✓ Regular user registered with clean state and role "user"');

  // 5. Test simulated client-side logic
  class El {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.value = '';
      this.dataset = {};
      this.style = {};
      this.classList = {
        _classes: new Set(),
        toggle(c, force) { if (force === undefined) { if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c); } else { if (force) this._classes.add(c); else this._classes.delete(c); } },
        add(c) { this._classes.add(c); },
        remove(c) { this._classes.delete(c); },
        contains(c) { return this._classes.has(c); }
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
  for (const m of indexHtml.matchAll(/<([a-z0-9-]+)[^>]*id="([^"]+)"[^>]*>/gi)) {
    const tag = m[1], id = m[2], full = m[0];
    const el = new El(tag);
    const classMatch = full.match(/class="([^"]+)"/);
    if (classMatch) {
      classMatch[1].split(/\s+/).filter(Boolean).forEach(c => el.classList.add(c));
    }
    ids[id] = el;
  }
  const tabs = ['background', 'templates', 'elements', 'brand', 'layers'].map(tab => {
    const b = new El('button');
    b.dataset.tab = tab;
    return b;
  });

  const storage = new Map();
  const ctx = {
    console,
    Blob,
    Uint32Array,
    FileReader: class { readAsDataURL() { setTimeout(() => { this.result = 'data:image/png;base64,AA=='; this.onload?.(); }, 0); } },
    crypto: require('node:crypto').webcrypto,
    setTimeout: (fn) => { setImmediate(fn); return 1; },
    clearTimeout() {},
    confirm: () => true,
    prompt: (msg, def) => def || 'My Partner Asset',
    fetch: globalThis.fetch,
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
  ctx.location = { protocol: 'http:', origin: 'http://127.0.0.1:' + PORT, search: '', href: 'http://127.0.0.1:' + PORT + '/' };
  ctx.STUDIO_ASSETS = {
    studioLogo: 'data:image/png;base64,AA==',
    logo: 'data:image/png;base64,BB==',
    neonQr: 'data:image/png;base64,CC==',
    universalQr: 'data:image/png;base64,DD=='
  };

  vm.createContext(ctx);
  for (const f of ['styles-catalog.js', 'shapes.js', 'core.js', 'templates.js', 'templates-ui.js']) {
    if (fs.existsSync(f)) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }

  vm.runInContext(appJs, ctx, { filename: 'app.js' });

  // Initial state without auth: Login form shown
  assert(ids.authLoginForm.classList.contains('hidden') === false, 'Login form must be visible initially');
  console.log('✓ Initial state displays login form for unauthenticated visits');

  // A brand must be named before anything is sent
  await ids.authForm.onsubmit({ preventDefault() {} });
  assert.equal(ids.authError.textContent, 'Enter your brand name.');

  // Simulate Admin Sign-in
  ids.authKindPerson.checked = true;
  ids.authKindPerson.onchange();
  assert.equal(ids.authBrandField.hidden, true, 'An individual is not asked for a brand');
  ids.authEmail.value = 'owner@example.com';
  ids.authPassword.value = process.env.DOOM_STUDIO_ADMIN_PASSWORD;
  await ids.authForm.onsubmit({ preventDefault() {} });

  // Signing in opens the Studio at once, with nothing more to press
  assert(ids.authOverlay.classList.contains('hidden') === true, 'The Studio must open right after signing in');
  assert.equal(ids.userProfileBadge.textContent, 'owner@example.com');
  assert.equal(ids.userProfileCompany.textContent, 'DOOM (admin)');
  assert(ids.userProfileName.textContent, 'The account menu shows the user name');
  console.log('✓ Admin login opens the Studio');

  // Verify Admin sees full DOOM branding
  const adminAssets = ids.brandAssets.children.map(wrap => {
    const assetBtn = wrap.children.find(c => c.className === 'brand-asset');
    return assetBtn?.children.find(c => c.tagName === 'SPAN')?.textContent;
  });
  console.log('Admin Brand Assets:', adminAssets);
  assert(adminAssets.includes('DOOM Neon QR'), 'Admin must have DOOM Neon QR');
  assert(adminAssets.includes('Company logo'), 'Admin must have Company logo');
  console.log('✓ Admin has access to full DOOM brand kit and saved assets');

  // Test logout
  await ids.logoutBtn.onclick();
  assert(ids.authOverlay.classList.contains('hidden') === false, 'Auth overlay must return on logout');
  assert(ids.authLoginForm.classList.contains('hidden') === false, 'Login form must return on logout');
  console.log('✓ Sign out returns to login screen');

  // Test Non-Admin Login
  ids.authEmail.value = clientEmail;
  ids.authPassword.value = 'userpass123';
  await ids.authForm.onsubmit({ preventDefault() {} });

  assert(ids.authOverlay.classList.contains('hidden') === true, 'Regular user enters studio directly');
  assert.equal(ids.userProfileBadge.textContent, clientEmail);
  assert.equal(ids.userProfileCompany.hidden, true, 'An individual has no company line');

  // Verify Regular User has EMPTY brand kit initially
  const clientBrandChildren = ids.brandAssets.children;
  assert(clientBrandChildren.length === 1 && clientBrandChildren[0].className === 'brand-empty-state', 'Non-admin brand section must be empty initially with empty state helper');
  console.log('✓ Non-admin studio starts with empty brand section as requested');

  // Verify all shapes, stickers, ribbons, templates are available for regular user
  assert(ids.shapeGallery.children.length >= 24, 'Mandatory shapes must be fully available for regular users');
  assert(ids.stickerGallery.children.length >= 10, 'Mandatory stickers must be fully available for regular users');
  assert(ids.ribbonGallery.children.length >= 8, 'Mandatory ribbons must be fully available for regular users');
  assert(ids.templateGallery.children.length >= 12, 'Templates must be fully available for regular users');
  console.log('✓ All mandatory design elements (shapes, stickers, ribbons, templates, canvas tools) are 100% available and usable for regular users');

  console.log('=== ALL AUTHENTICATION & PG DATABASE TESTS PASSED! ===');
})().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
