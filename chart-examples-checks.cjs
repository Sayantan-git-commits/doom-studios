/* The chart examples belong to the signed-in user, and every one of them draws without a warning. */
const assert = require('assert'), D = require('./data-components.js'), { forUser, short, readable } = require('./chart-examples.js');
const brand = (profile, name = 'Brew & Co') => ({ role: 'user', email: 'a@b.co', brand: { id: 'x', name, profile } });
assert.equal(forUser(null), null); assert.equal(forUser({ role: 'admin', brand: { id: 'doom' } }), null, 'DOOM keeps its market examples');
const coffee = forUser(brand({ about: 'Fresh coffee, delivered hot', offers: ['Coffee beans', 'Cold brew', 'Cakes, cookies and bread'], hasApp: true, googlePlay: 'https://play.google.com/x', website: 'https://brew.co', color: '#ffd84d' }));
const all = JSON.stringify(coffee);
assert(/Coffee beans/.test(all) && /Google Play/.test(all)); assert(!/nifty|TCS|equity|stock|portfolio/i.test(all)); assert.equal(coffee.market, false);
assert.equal(forUser(brand({ about: 'Paper trading for new investors', offers: ['Trade journal'] })).market, true);
assert.equal(forUser(brand({ about: 'Fresh fish market in Kolkata', offers: ['Fish'] })).market, false);
const people = [coffee, forUser({ role: 'user', email: 'r@x.in' }), forUser(brand(undefined)), forUser(brand({ offers: ['Tea'] })),
  forUser(brand({ offers: ['Translation of software for large teams x', 'Translation of software for small teams x', 'Training', 'Support'], contact: '12 Lake Road', color: '#7f7f7f' })),
  forUser(brand({ offers: ['लड्डू', 'बर्फ़ी', 'रसगुल्ला'], contact: '+91 98300 00000', color: '#b3123a' }))];
for (const p of people) {
  assert.equal(p.samples.length, 6);
  for (const s of p.samples) {
    const rows = s.data.split('\n'); assert(rows.length >= 3); assert.equal(s.subtitle, 'Example numbers. Replace them with yours.');
    if (s.type !== 'horizontal-bar' && s.type !== 'waterfall') continue;
    const r = D.chart({ type: s.type, preset: s.preset, title: s.title, subtitle: s.subtitle, source: s.source, sourceUrl: s.sourceUrl, asOf: s.asOf, suffix: s.suffix, decimals: s.decimals, signed: s.signed, data: D.parseData(s.data, s.type), x: 65, y: 400, w: 950, h: 520, fontSize: 24 });
    assert.deepEqual(r.warnings, [], s.title);
  }
}
assert.equal(short('Cold brew'), 'Cold brew'); assert(short('Translation of software').length <= 18);
assert.equal(readable('#7a3b12'), '#7a3b12', 'a dark brand colour stays as it is'); assert.notEqual(readable('#ffd84d'), '#ffd84d'); assert.equal(readable('red'), '');
console.log('PASS: chart examples follow the signed-in brand or person.');
