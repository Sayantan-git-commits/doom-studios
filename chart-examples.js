/* The chart section's starting examples, made for whoever is signed in.
 * A brand sees its own products, its own colour and the places customers reach it, from its "Brand details".
 * An individual sees examples about their posts. The DOOM account keeps the built-in market examples.
 * The numbers are always made up, and every example says so on the chart itself.
 */
(function(root){
'use strict';
const NOTE = 'Example numbers. Replace them with yours.';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']; // six fit; a seventh would hide one label
const MARKET = /\b(stocks?|shares?|trad(e|es|ing|ers?)|invest\w*|demat|brok(er|ers|ing|erage)|mutual funds?|portfolios?|nifty|sensex|crypto\w*)\b/i;

const cell = (v) => /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
const csv = (rows) => rows.map((r) => r.map((v) => cell(String(v))).join(',')).join('\n');
// Chart labels have little room: cut at a word, never in the middle of one when it can be helped.
function short(name, max = 18) {
  const s = String(name).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1), at = cut.lastIndexOf(' ');
  return (at >= 6 ? cut.slice(0, at) : s.slice(0, max - 1)).replace(/[\s,.&-]+$/, '') + '…';
}
function unique(names) {
  const seen = new Set();
  return names.filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
}
/** A colour readable on a light chart: the brand's own, made darker only as far as needed. */
function readable(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '';
  let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = () => c.map((v) => v / 255).map((v) => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
  while (1.05 / (lum() + .05) < 4.5) c = c.map((v) => Math.floor(v * .94));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

function build(t, accent) {
  const base = { preset: 'editorial', prefix: '', suffix: '', decimals: 0, signed: false, gridStyle: 'dashed', subtitle: NOTE,
    source: 'Example data', sourceUrl: 'https://example.com/sample', asOf: 'Example', ...(accent ? { style: { accent, lineEndColor: accent, fillColor: accent, fillMidColor: accent, markerColor: accent } } : {}) };
  const items = t.items, share = { 2: [64, 36], 3: [46, 33, 21], 4: [38, 27, 21, 14] }[items.length];
  const places = { 2: [62, 38], 3: [48, 31, 21], 4: [40, 27, 20, 13] }[t.places.length];
  const growth = [[42, 48, 55, 62], [31, 36, 34, 45], [18, 22, 29, 33]];
  const pair = [[120, 134, 129, 152, 168], [84, 96, 118, 121, 143]];
  return [
    { id: 'popular', label: t.popular[0], mode: 'svg', type: 'horizontal-bar', title: t.popular[1], suffix: '%', data: csv([['label', 'value'], ...items.map((n, i) => [n, share[i]])]) },
    { id: 'week', label: 'This week', mode: 'svg', type: 'area', interpolation: 'monotone', title: t.week, data: csv([['Day', t.unit], ...DAYS.map((d, i) => [d, [42, 38, 51, 47, 66, 88][i]])]) },
    { id: 'compare', label: 'Compare two', mode: 'mpl', type: 'multi-line', interpolation: 'monotone', title: t.compare, data: csv([['Week', items[0], items[1]], ...pair[0].map((v, i) => ['Week ' + (i + 1), v, pair[1][i]])]) },
    { id: 'quarters', label: 'By quarter', mode: 'mpl', type: 'grouped-bar', title: t.quarters, data: csv([['Quarter', ...items.slice(0, 3)], ...[0, 1, 2, 3].map((q) => ['Q' + (q + 1), ...items.slice(0, 3).map((_, i) => growth[i][q])])]) },
    { id: 'change', label: 'What changed', mode: 'svg', type: 'waterfall', title: t.change, signed: true, data: csv([['label', 'value'], ...t.changes]) },
    { id: 'reach', label: t.reach[0], mode: 'mpl', type: 'donut', title: t.reach[1], suffix: '%', data: csv([['Place', 'Share'], ...t.places.map((n, i) => [n, places[i]])]) },
  ].map((s) => ({ ...base, ...s }));
}

const PERSON = { items: ['Videos', 'Carousels', 'Photos', 'Stories'], places: ['Instagram', 'YouTube', 'LinkedIn', 'Other'], unit: 'Views',
  popular: ['Best posts', 'Which posts people like most (%)'], week: 'Views this week', compare: 'Views week by week', quarters: 'Posts each quarter',
  change: 'Followers this month', changes: [['New', 120], ['Came back', 45], ['Left', -28]], reach: ['Where views come from', 'Where my views come from (%)'] };

/** null: keep the built-in examples. Otherwise {samples, market, hints} for this user. */
function forUser(user) {
  if (!user || user.role === 'admin') return null;
  const brand = user.brand, p = brand?.profile || {};
  if (!brand) return { samples: build(PERSON, ''), market: false, hints: { title: 'e.g. ' + PERSON.week, label: PERSON.items[0] } };
  let items = unique((p.offers || []).map((o) => short(o))).slice(0, 4);
  if (!items.length) items = ['Product A', 'Product B', 'Product C'];
  if (items.length === 1) items.push('Everything else');
  const places = unique([p.googlePlay && 'Google Play', p.appStore && 'App Store', p.website && 'Website', p.contact && (/^[+\d\s()-]+$/.test(p.contact) ? 'Phone' : 'In person'), 'Friends', 'Social media']).slice(0, 4);
  const t = { items, places, unit: 'Customers', popular: ['Most chosen', 'What our customers choose most (%)'], week: 'Customers this week',
    compare: items[0] + ' and ' + items[1], quarters: 'Customers each quarter', change: 'Customers this month',
    changes: [['New', 120], ['Came back', 45], ['Left', -28]], reach: ['How people find us', 'How customers find us (%)'] };
  return { samples: build(t, readable(p.color)), market: MARKET.test([brand.name, p.about, ...(p.offers || [])].join(' ')), hints: { title: 'e.g. ' + t.popular[1], label: items[0] } };
}

root.StudioChartExamples = { forUser };
if (typeof module !== 'undefined') module.exports = { forUser, short, readable };
})(typeof window !== 'undefined' ? window : globalThis);
