(function(root){
'use strict';

const SVG_KINDS = [
  ['horizontal-bar', 'Horizontal bars (editable parts)'],
  ['bar', 'Column bars (editable parts)'],
  ['grouped-bar', 'Grouped bars (editable parts)'],
  ['stacked-bar', 'Stacked bars (editable parts)'],
  ['waterfall', 'Waterfall bridge (editable parts)'],
  ['lollipop', 'Lollipop (editable parts)'],
  ['line', 'Line trend (editable parts)'],
  ['multi-line', 'Multi-line compare (editable parts)'],
  ['area', 'Shaded area (editable parts)'],
  ['step', 'Step line (editable parts)'],
  ['scatter', 'Scatter plot (editable parts)'],
  ['donut', 'Donut allocation (editable parts)'],
  ['proportion', 'Proportion bar (editable parts)'],
];

const MPL_KINDS = [
  ['horizontal-bar', 'Horizontal Bar (300 DPI)'],
  ['bar', 'Column Bar (300 DPI)'],
  ['grouped-bar', 'Grouped Multi-Bars'],
  ['stacked-bar', 'Stacked Multi-Bars'],
  ['waterfall', 'Waterfall Bridge'],
  ['lollipop', 'Lollipop Stem'],
  ['line', 'Single Line Trend'],
  ['multi-line', 'Multi-Line Compare'],
  ['area', 'Shaded Area Trend'],
  ['stacked-area', 'Stacked Area Mix'],
  ['dual-axis', 'Dual Y-Axis Compare'],
  ['candlestick', 'Candlestick (OHLC)'],
  ['donut', 'Donut Allocation'],
  ['heatmap', 'Matrix Heatmap'],
  ['histogram', 'Distribution Histogram'],
  ['scatter', 'Scatter Plot'],
];

const MULTI_SERIES_KINDS = new Set(['grouped-bar', 'stacked-bar', 'multi-line', 'stacked-area', 'dual-axis', 'candlestick', 'heatmap', 'scatter']);
const CATEGORY_SVG = new Set(['bar', 'horizontal-bar', 'lollipop', 'proportion', 'donut', 'waterfall']);
const MULTI_SVG = new Set(['grouped-bar', 'stacked-bar', 'multi-line']);

const SAMPLES = [
  { id: 'movers', label: 'Stock movers', mode: 'svg', type: 'horizontal-bar', preset: 'mint-rose', title: 'Sample stock moves (%)', subtitle: 'Illustrative session change across selected names', suffix: '%', decimals: 2, signed: true, gridStyle: 'solid', source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'label,value\nHCLTech,6.42\nTCS,4.89\nInfosys,4.69\nAsian Paints,-2.98\nWipro,2.14' },
  { id: 'smallcase', label: 'Weekly curve', mode: 'svg', type: 'area', preset: 'editorial', interpolation: 'monotone', gridStyle: 'dashed', strokeGradient: true, lineEndColor: '#0d9488', lineGlow: true, title: 'Sample weekly index', subtitle: 'Illustrative smooth curve with sparse day ticks', suffix: '', decimals: 1, signed: false, refValue: '25240', refLabel: 'Start 25,240', source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'Session,Index\nMON,25240\n,25210\nTUE,25390\n,25465\nWED,25295\n,25180\nTHU,25310\n,25490\nFRI,25690\n,25795' },
  { id: 'multiline', label: 'Multi-Line (Pro)', mode: 'mpl', type: 'multi-line', preset: 'ocean-amber', interpolation: 'monotone', gridStyle: 'dashed', title: 'Sample benchmark vs sector index', subtitle: 'Illustrative rebased comparison (Base 100)', suffix: '', decimals: 1, signed: false, refValue: '100', refLabel: 'Base 100', source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'Session,Benchmark,Tech Index\nMon,100.0,100.0\nTue,100.8,101.6\nWed,100.4,102.9\nThu,101.3,104.2\nFri,101.6,106.1' },
  { id: 'grouped', label: 'Grouped (Pro)', mode: 'mpl', type: 'grouped-bar', preset: 'editorial', title: 'Sample quarterly breakdown', subtitle: 'Illustrative segment comparison', suffix: '', decimals: 0, signed: false, source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'Quarter,Retail,Institutional,Advisory\nQ1,42,58,19\nQ2,48,61,23\nQ3,55,67,29\nQ4,62,74,34' },
  { id: 'waterfall', label: 'Waterfall', mode: 'svg', type: 'waterfall', preset: 'mint-rose', title: 'Sample return bridge (%)', subtitle: 'Illustrative driver attribution', suffix: '%', decimals: 1, signed: true, source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'label,value\nCore Equity,4.2\nRate Drag,-1.1\nIT Rally,2.3\nFees,-0.4' },
  { id: 'donut', label: 'Donut (Pro)', mode: 'mpl', type: 'donut', preset: 'coastal', title: 'Sample portfolio mix', subtitle: 'Illustrative allocation weights', suffix: '%', decimals: 0, signed: false, source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'Asset,Allocation\nLarge Cap,45\nMid Cap,25\nBonds,20\nCash,10' },
  { id: 'candles', label: 'Candles (Pro)', mode: 'mpl', type: 'candlestick', preset: 'editorial', title: 'Sample 5-day price candles', subtitle: 'Illustrative Open / High / Low / Close', suffix: '', decimals: 1, signed: false, source: 'Illustrative sample data', sourceUrl: 'https://example.com/sample', asOf: 'Sample preview', data: 'Day,Open,High,Low,Close\nMon,2410,2445,2398,2438\nTue,2438,2462,2420,2426\nWed,2426,2450,2405,2444\nThu,2444,2488,2440,2481\nFri,2481,2502,2468,2495' },
];

const LIVE_PRESETS = [
  ['nifty_5d_curve', 'Nifty 50 · 5-Day Curve'],
  ['nifty_intraday', 'Nifty 50 · Today Intraday'],
  ['sensex_5d_curve', 'Sensex · 5-Day Curve'],
  ['indices_compare', 'Nifty vs Bank vs IT (Base 100)'],
  ['nse_sectors', 'NSE Sectors · 1D Move (%)'],
  ['nifty_movers', 'Large-Cap Stocks · 1D Move (%)'],
  ['nifty_ohlc', 'Nifty 50 · 1M OHLC Candles'],
  ['custom', 'Custom Ticker(s)...'],
];

function parseDelimitedText(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!raw) return null;
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length || !arr.every((r) => r && typeof r === 'object' && !Array.isArray(r))) return null;
      const headers = [];
      for (const row of arr) for (const k of Object.keys(row)) if (k.trim() && !headers.includes(k.trim())) headers.push(k.trim());
      if (!headers.length) return null;
      const rows = arr.map((r) => headers.map((h) => (r[h] !== undefined && r[h] !== null ? String(r[h]) : '')));
      return { headers, rows, delimiter: 'json', isJson: true };
    } catch {
      return null;
    }
  }
  const nl = raw.indexOf('\n');
  const first = nl === -1 ? raw : raw.slice(0, nl);
  let inQ = false, tabs = 0, semis = 0, commas = 0;
  for (const ch of first) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ) { if (ch === '\t') tabs++; else if (ch === ';') semis++; else if (ch === ',') commas++; }
  }
  const sep = tabs > 0 ? '\t' : (semis > commas ? ';' : ',');
  const records = [];
  let row = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i <= raw.length; i++) {
    const c = i === raw.length ? '\n' : raw[i];
    if (quoted) {
      if (c === '"') { if (raw[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; } } else cell += c;
      continue;
    }
    if (c === '"') { if (cell || closed) return null; quoted = true; continue; }
    if (c === sep || c === '\n' || c === '\r') {
      row.push(cell); cell = ''; closed = false;
      if (c !== sep) { if (row.some((v) => v.trim())) records.push(row); row = []; if (c === '\r' && raw[i + 1] === '\n') i++; }
      continue;
    }
    if (closed && !/\s/.test(c)) return null;
    cell += c;
  }
  if (quoted || records.length < 1) return null;
  const headers = records[0].map((v) => v.trim());
  if (!headers.length || headers.some((h) => !h)) return null;
  const body = records.slice(1).map((r) => headers.map((_, idx) => (r[idx] !== undefined ? String(r[idx]).trim() : '')));
  if (records.slice(1).some((r) => r.length !== headers.length)) return null;
  return { headers, rows: body, delimiter: sep, isJson: false };
}

function serializeCsv(headers, rows) {
  const escCell = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [headers.map(escCell).join(','), ...rows.map((r) => headers.map((_, i) => escCell(r[i] ?? '')).join(','))].join('\n');
}

function el(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

function mount(api) {
  const { core: C, getState, commit, select, selectedLayer, notify, apiUrl } = api;
  const D = root.StudioData;
  const host = document.getElementById('chartsPanel') || document.getElementById('elementsPanel');
  if (!host || !D) return;

  const resolveApiUrl = typeof apiUrl === 'function'
    ? apiUrl
    : (path) => (typeof window !== 'undefined' && window.location?.protocol?.startsWith('http') ? window.location.origin : 'http://127.0.0.1:8770') + '/api' + path;

  root.__studioMoveChartGroup = true;
  const box = el('details', { id: 'chartBuilder', className: 'design-tools' });
  box.open = true;
  box.append(el('summary', { textContent: 'Data charts' }));
  host.append(box);

  let mode = 'svg', editingId = null, editingMplId = null, geometry = null, mplGeometry = null;
  let changeVersion = 0, updateTimer;
  let mplExtra = {}, selectedLabelCol = '', selectedValueCols = [], syncingGrid = false;

  const btnSvgMode = el('button', { id: 'chart-mode-svg', type: 'button', className: 'chart-mode-btn active', textContent: 'Edit individual parts' });
  const btnMplMode = el('button', { id: 'chart-mode-mpl', type: 'button', className: 'chart-mode-btn', textContent: 'Move as one image' });
  const placement = el('details', { className: 'chart-section-card' }, el('summary', { textContent: 'How it sits on the canvas' }));
  box.append(placement);
  placement.append(el('div', { className: 'chart-mode-switch', role: 'group', 'aria-label': 'Chart engine' }, btnSvgMode, btnMplMode));
  const modeDesc = el('p', { id: 'chart-mode-desc', className: 'hint' });
  placement.append(modeDesc);

  const moveGroupCheck = el('input', { type: 'checkbox', id: 'chart-move-group' });
  moveGroupCheck.checked = true;
  moveGroupCheck.onchange = () => { root.__studioMoveChartGroup = !!moveGroupCheck.checked; };
  const moveGroupWrap = el('label', { className: 'toggle-line', id: 'chart-move-group-wrap' }, moveGroupCheck, 'Move chart parts together');
  placement.append(moveGroupWrap);

  const controls = {};
  function field(key, labelText, tag = 'input', options, parent = box) {
    const wrap = el('label', { className: 'select-label', textContent: labelText });
    const inp = document.createElement(tag);
    inp.id = 'chart-' + key;
    controls[key] = inp;
    if (options) for (const [value, name] of options) inp.append(el('option', { value, textContent: name }));
    wrap.append(inp);
    parent.append(wrap);
    return inp;
  }

  // Live Market Data Loader
  const liveCard = el('details', { id: 'chart-live-panel', className: 'chart-section-card' }, el('summary', { textContent: 'Use live market data' }));
  const livePresetEl = field('livePreset', 'Market feed', 'select', LIVE_PRESETS, liveCard);
  const customWrap = el('div', { id: 'chart-live-custom-wrap', className: 'chart-meta-grid', style: 'display:none' });
  const liveSymbolsEl = field('liveSymbols', 'Ticker(s)', 'input', null, customWrap);
  liveSymbolsEl.placeholder = '^NSEI or TCS.NS, INFY.NS';
  const liveRangeEl = field('liveRange', 'Period', 'select', [['1d', '1D Intraday'], ['5d', '5D Week'], ['1mo', '1 Month'], ['3mo', '3 Months'], ['1y', '1 Year']], customWrap);
  liveRangeEl.value = '5d';
  const liveModeEl = field('liveMode', 'Series mode', 'select', [['series', 'Price curve'], ['rebase100', 'Rebased (Base 100)'], ['pct_change', 'Cumulative %'], ['movers', '1D Movers (%)'], ['ohlc', 'OHLC Candles']], customWrap);
  liveCard.append(customWrap);
  livePresetEl.onchange = () => { customWrap.style.display = livePresetEl.value === 'custom' ? 'grid' : 'none'; };
  const fetchLiveBtn = el('button', { id: 'chart-fetch-live', type: 'button', className: 'wide accent-button', textContent: 'Fetch real market data' });
  liveCard.append(fetchLiveBtn);
  box.append(liveCard);

  const sampleRow = el('div', { id: 'chart-samples', className: 'chart-samples' });
  const examplesCard = el('div', { className: 'chart-section-card' }, el('div', { className: 'hint', textContent: 'Start with an example' }), sampleRow);
  box.append(examplesCard);

  const allKinds = new Map([...MPL_KINDS, ...SVG_KINDS]);
  field('type', 'Chart type', 'select', [...allKinds].map(([id, name]) => [id, name.split(' (editable parts)')[0].replace(' (300 DPI)', '')])).value = 'horizontal-bar';
  field('preset', 'Color theme', 'select', Object.keys(D.presets).map((k) => [k, k.replaceAll('-', ' ')])).value = 'mint-rose';
  field('title', 'Chart headline').placeholder = 'e.g. Top Stock Moves (%)';
  const subtitleEl = field('subtitle', 'Subtitle');
  subtitleEl.placeholder = 'Optional 1-line context';

  const gridHost = el('div', { id: 'chart-table-editor' });
  const gridNote = el('p', { className: 'hint', id: 'chart-grid-note' });
  const addRowBtn = el('button', { id: 'chart-add-row', type: 'button', textContent: '+ Add row' });
  const addColBtn = el('button', { id: 'chart-add-col', type: 'button', textContent: '+ Add column' });
  const tablePanel = el('details', { className: 'chart-table-wrap' }, el('summary', { textContent: 'Edit as a table' }),
    el('div', { className: 'chart-table-scroll' }, gridHost),
    gridNote,
    el('div', { className: 'chart-btn-row' }, addRowBtn, addColBtn)
  );

  const colMapPair = el('div', { className: 'chart-col-map' });
  const labelColSelect = field('labelCol', 'Labels / X col', 'select', [], colMapPair);
  const valueColSelect = field('valueCol', 'Value col', 'select', [], colMapPair);
  const valueChecksWrap = el('div', { id: 'chart-value-checks', className: 'chart-series-checks' });
  const colMapBox = el('div', { id: 'chart-col-map', className: 'chart-table-wrap' }, colMapPair, valueChecksWrap);
  const mappingPanel = el('details', { className: 'chart-section-card' }, el('summary', { textContent: 'Choose columns' }), colMapBox);

  const data = field('data', 'Paste your data from a spreadsheet', 'textarea');
  data.rows = 5; data.style.width = '100%'; data.placeholder = 'label,value\nCompany A,4.25\nCompany B,-1.40';

  const upload = el('input', { id: 'chart-upload', type: 'file', accept: '.csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json', 'aria-label': 'Import CSV, TSV or JSON' });
  box.append(el('div', { className: 'chart-file-row' }, 'Or open a CSV, TSV or JSON file', upload), tablePanel, mappingPanel);

  const sourceDetails = el('details', { className: 'chart-section-card' }, el('summary', { textContent: 'Titles, units and source' }));
  sourceDetails.id = 'chart-format-settings';
  field('source', 'Data source', 'input', null, sourceDetails).placeholder = 'Exchange, NSE, or publisher';
  field('sourceUrl', 'Source link (URL)', 'input', null, sourceDetails).type = 'url';
  field('asOf', 'Observation date / period', 'input', null, sourceDetails).placeholder = 'e.g. Close of 04 Dec 2026';

  const fmtGrid = el('div', { className: 'chart-meta-grid' });
  const prefixEl = field('prefix', 'Value prefix', 'input', null, fmtGrid); prefixEl.placeholder = '₹ or $';
  field('suffix', 'Value suffix', 'input', null, fmtGrid).placeholder = '% or Cr';
  const decEl = field('decimals', 'Decimal places', 'input', null, fmtGrid);
  decEl.type = 'number'; decEl.value = '2'; decEl.min = '0'; decEl.max = '6';
  const interpEl = field('interpolation', 'Curve style', 'select', [['linear', 'Straight segments'], ['monotone', 'Smooth curve']], fmtGrid);
  interpEl.value = 'linear';
  sourceDetails.append(fmtGrid);

  const refGrid = el('div', { className: 'chart-meta-grid' });
  const refValEl = field('refValue', 'Reference line Y', 'input', null, refGrid); refValEl.placeholder = 'e.g. 25648.5';
  const refLblEl = field('refLabel', 'Reference label', 'input', null, refGrid); refLblEl.placeholder = 'e.g. Prev close';
  sourceDetails.append(refGrid);

  const axisGrid = el('div', { className: 'chart-meta-grid' });
  field('xLabel', 'X axis label', 'input', null, axisGrid).placeholder = 'Optional';
  const yLabelEl = field('yLabel', 'Y axis label (Pro)', 'input', null, axisGrid); yLabelEl.placeholder = 'Optional';
  sourceDetails.append(axisGrid);

  const signedCheck = el('input', { type: 'checkbox', id: 'chart-signed' });
  const showValsCheck = el('input', { type: 'checkbox', id: 'chart-showValues' }); showValsCheck.checked = true;
  const gradientBarsCheck = el('input', { type: 'checkbox', id: 'chart-gradientBars' });
  const strokeGradCheck = el('input', { type: 'checkbox', id: 'chart-strokeGradient' });
  const lineGlowCheck = el('input', { type: 'checkbox', id: 'chart-lineGlow' });
  const flagsWrap = el('div', { id: 'chart-mpl-flags', className: 'chart-series-checks' },
    el('label', { className: 'chart-series-chip' }, signedCheck, 'Show + sign'),
    el('label', { className: 'chart-series-chip' }, showValsCheck, 'Direct value labels'),
    el('label', { className: 'chart-series-chip' }, gradientBarsCheck, 'Gradient bars (SVG)'),
    el('label', { className: 'chart-series-chip' }, strokeGradCheck, 'Gradient curve stroke'),
    el('label', { className: 'chart-series-chip' }, lineGlowCheck, 'Curve glow')
  );
  sourceDetails.append(flagsWrap);
  box.append(sourceDetails);

  const advanced = el('details', { className: 'chart-section-card' }, el('summary', { textContent: 'Colors and lines' }));
  box.append(advanced);
  sourceDetails.append(controls.preset.parentElement, subtitleEl.parentElement);
  const gridStyleEl = field('gridStyle', 'Grid lines', 'select', [['dashed', 'Dashed (Smallcase)'], ['solid', 'Solid'], ['none', 'None']], advanced);
  gridStyleEl.value = 'dashed';
  const strokeGradDirEl = field('strokeGradientDirection', 'Curve gradient flow', 'select', [['horizontal', 'Left to right'], ['vertical', 'Vertical']], advanced);
  strokeGradDirEl.value = 'horizontal';
  function advancedField(key, labelText, value, type) {
    const c = field(key, labelText, 'input', null, advanced); c.type = type; c.value = value; return c;
  }
  for (const [key, labelText, value] of [['accent', 'Positive / series', '#19745c'], ['lineEndColor', 'Curve tip gradient', '#0d9488'], ['negative', 'Negative', '#b84762'], ['ink', 'Text', '#163c36'], ['muted', 'Axis labels', '#536b65'], ['grid', 'Grid lines', '#d2e4dc'], ['fillColor', 'Area top (SVG)', '#19745c'], ['fillMidColor', 'Area mid (SVG)', '#19745c'], ['fillEndColor', 'Area bottom (SVG)', '#e7f4ec'], ['markerColor', 'Markers (SVG)', '#19745c']]) advancedField(key, labelText, value, 'color');
  for (const [key, labelText, value, min, max, step] of [['fillOpacity', 'Area opacity', 0.25, 0, 1, 0.05], ['fillStartOpacity', 'Top opacity', 1, 0, 1, 0.05], ['fillEndOpacity', 'Bottom opacity', 0, 0, 1, 0.05], ['lineWidth', 'Line width', 3, 1, 12, 1], ['markerRadius', 'Marker radius', 5, 0, 12, 1]]) {
    const c = advancedField(key, labelText, value, 'number'); c.min = min; c.max = max; c.step = step;
  }

  controls.preset.onchange = () => {
    const s = D.presets[controls.preset.value];
    if (!s) return;
    for (const k of ['accent', 'negative', 'ink', 'muted', 'grid']) if (controls[k]) controls[k].value = s[k];
    const tipMap = { editorial: '#0d9488', coastal: '#0891b2', festive: '#34d399', 'mint-rose': '#059669', 'ocean-amber': '#0ea5e9' };
    if (controls.lineEndColor) controls.lineEndColor.value = tipMap[controls.preset.value] || s.accent;
    if (controls.fillColor) controls.fillColor.value = s.accent;
    if (controls.fillMidColor) controls.fillMidColor.value = s.accent;
    if (controls.fillEndColor) controls.fillEndColor.value = s.row;
    if (controls.markerColor) controls.markerColor.value = tipMap[controls.preset.value] || s.accent;
  };

  const status = el('p', { id: 'chart-status', role: 'status', className: 'hint' });
  const preview = el('img', { id: 'chart-preview', alt: 'Chart preview' });
  preview.style.width = '100%'; preview.hidden = true;
  box.append(status, preview);

  const actionRow = el('div', { className: 'chart-builder-actions' });
  box.insertBefore(status, tablePanel);
  box.insertBefore(preview, tablePanel);
  box.insertBefore(actionRow, tablePanel);
  box.append(placement);
  function addActionBtn(id, labelText, cls, fn) {
    const b = el('button', { id, type: 'button', className: cls || 'wide', textContent: labelText });
    b.onclick = async () => { try { await fn(); } catch (e) { const msg = e?.message || 'Could not generate chart.'; status.textContent = msg; notify?.(msg); } };
    actionRow.append(b);
    return b;
  }
  const previewBtn = addActionBtn('chart-preview-button', 'Preview chart', 'wide', previewCurrent);
  const insertBtn = addActionBtn('chart-insert', 'Insert editable chart', 'primary', () => applyCurrent(false));
  addActionBtn('chart-load', 'Load selected chart', 'wide', loadSelectedChart);
  const updateBtn = addActionBtn('chart-update', 'Update loaded chart', 'wide', () => applyCurrent(true));

  previewBtn.className = 'chart-preview-action';
  const editActions = el('details', { className: 'chart-section-card', id: 'chart-edit-actions' }, el('summary', { textContent: 'Change a chart already on the canvas' }), document.getElementById('chart-load'), updateBtn);
  box.insertBefore(editActions, placement);

  function updateValueSelectorMode() {
    const multiCols = MULTI_SERIES_KINDS.has(controls.type.value);
    valueColSelect.parentElement.style.display = multiCols ? 'none' : '';
    valueChecksWrap.style.display = multiCols ? 'flex' : 'none';
  }
  controls.type.onchange = () => {
    const type = controls.type.value;
    const kinds = mode === 'svg' ? SVG_KINDS : MPL_KINDS;
    if (!kinds.some(([id]) => id === type)) setMode(mode === 'svg' ? 'mpl' : 'svg', type);
    else updateValueSelectorMode();
  };

  function updateColumnSelectors(parsed) {
    labelColSelect.replaceChildren(); valueColSelect.replaceChildren(); valueChecksWrap.replaceChildren();
    if (!parsed || !parsed.headers.length) { colMapBox.hidden = true; return; }
    colMapBox.hidden = false;
    const { headers, rows } = parsed;
    const numericHeaders = headers.filter((_, colIdx) => rows.length > 0 && rows.every((r) => {
      const v = String(r[colIdx] ?? '').trim().replace(/[,%₹$]/g, '');
      return v !== '' && Number.isFinite(Number(v));
    }));
    if (!selectedLabelCol || !headers.includes(selectedLabelCol)) {
      selectedLabelCol = headers.find((h) => !numericHeaders.includes(h)) || headers.find((h) => /^(label|category|name|date|day|x|session)$/i.test(h)) || headers[0];
    }
    const validVals = selectedValueCols.filter((c) => headers.includes(c) && c !== selectedLabelCol);
    if (!validVals.length) {
      selectedValueCols = numericHeaders.filter((h) => h !== selectedLabelCol);
      if (!selectedValueCols.length) selectedValueCols = headers.filter((h) => h !== selectedLabelCol);
    } else selectedValueCols = validVals;

    for (const h of headers) {
      labelColSelect.append(el('option', { value: h, textContent: h }));
      if (h !== selectedLabelCol || headers.length === 1) valueColSelect.append(el('option', { value: h, textContent: h }));
    }
    labelColSelect.value = selectedLabelCol;
    if (valueColSelect.options.length) {
      valueColSelect.value = selectedValueCols[0] && Array.from(valueColSelect.options).some((o) => o.value === selectedValueCols[0])
        ? selectedValueCols[0] : valueColSelect.options[0].value;
    }
    for (const h of headers) {
      if (h === selectedLabelCol && headers.length > 1) continue;
      const cb = el('input', { type: 'checkbox', value: h });
      cb.checked = selectedValueCols.includes(h);
      cb.onchange = () => {
        const picked = Array.from(valueChecksWrap.querySelectorAll('input:checked')).map((elItem) => elItem.value);
        selectedValueCols = picked.length ? picked : [h];
        if (!picked.length) cb.checked = true;
      };
      valueChecksWrap.append(el('label', { className: 'chart-series-chip' }, cb, h));
    }
    updateValueSelectorMode();
  }

  labelColSelect.onchange = () => {
    selectedLabelCol = labelColSelect.value;
    const parsed = parseDelimitedText(data.value);
    if (parsed) updateColumnSelectors(parsed);
  };
  valueColSelect.onchange = () => { if (valueColSelect.value) selectedValueCols = [valueColSelect.value]; };

  function renderGridFromTextarea() {
    if (syncingGrid) return;
    const parsed = parseDelimitedText(data.value);
    if (!parsed) {
      gridHost.replaceChildren(el('p', { className: 'hint', textContent: data.value.trim() ? 'Edit or fix CSV/JSON rows below to use grid view.' : 'Add rows below or click a sample above to build your table.' }));
      gridNote.textContent = '';
      colMapBox.hidden = true;
      return;
    }
    updateColumnSelectors(parsed);
    const { headers, rows } = parsed;
    gridNote.textContent = rows.length > 60 ? `Showing first 60 of ${rows.length} rows in visual grid (all rows are plotted).` : '';
    const table = el('table', { className: 'chart-grid-table' });
    const htr = el('tr');
    headers.forEach((h, cIdx) => {
      const inp = el('input'); inp.value = h; inp.setAttribute('aria-label', 'Column ' + (cIdx + 1));
      inp.onchange = () => {
        const nextName = inp.value.trim() || ('Col_' + (cIdx + 1));
        if (selectedLabelCol === h) selectedLabelCol = nextName;
        selectedValueCols = selectedValueCols.map((c) => (c === h ? nextName : c));
        headers[cIdx] = nextName;
        syncingGrid = true; data.value = serializeCsv(headers, rows); syncingGrid = false;
        renderGridFromTextarea();
      };
      htr.append(el('th', null, inp));
    });
    htr.append(el('th'));
    table.append(el('thead', null, htr));

    const tbody = el('tbody');
    rows.slice(0, 60).forEach((r, rIdx) => {
      const tr = el('tr');
      headers.forEach((_, cIdx) => {
        const inp = el('input'); inp.value = r[cIdx] ?? '';
        inp.oninput = () => {
          rows[rIdx][cIdx] = inp.value;
          syncingGrid = true; data.value = serializeCsv(headers, rows); syncingGrid = false;
        };
        tr.append(el('td', null, inp));
      });
      const delBtn = el('button', { type: 'button', className: 'chart-row-del', title: 'Remove row', textContent: '×' });
      delBtn.onclick = () => {
        if (rows.length <= 1) return notify?.('Keep at least 1 data row.');
        rows.splice(rIdx, 1);
        syncingGrid = true; data.value = serializeCsv(headers, rows); syncingGrid = false;
        renderGridFromTextarea();
      };
      tr.append(el('td', null, delBtn));
      tbody.append(tr);
    });
    table.append(tbody);
    gridHost.replaceChildren(table);
  }

  addRowBtn.onclick = () => {
    const parsed = parseDelimitedText(data.value) || { headers: ['label', 'value'], rows: [] };
    parsed.rows.push(parsed.headers.map((_, idx) => (idx === 0 ? 'Item ' + (parsed.rows.length + 1) : '0')));
    data.value = serializeCsv(parsed.headers, parsed.rows);
    renderGridFromTextarea();
  };
  addColBtn.onclick = () => {
    const parsed = parseDelimitedText(data.value) || { headers: ['label', 'value'], rows: [['Item 1', '10']] };
    if (parsed.headers.length >= 10) return notify?.('Up to 10 columns are supported.');
    parsed.headers.push('Series_' + parsed.headers.length);
    parsed.rows.forEach((r) => r.push('0'));
    data.value = serializeCsv(parsed.headers, parsed.rows);
    renderGridFromTextarea();
  };
  data.addEventListener('input', renderGridFromTextarea);

  upload.onchange = async () => {
    try {
      const file = upload.files?.[0];
      if (!file) return;
      if (file.size > 200000) throw Error('Choose a CSV, TSV or JSON file smaller than 200 KB.');
      selectedLabelCol = ''; selectedValueCols = [];
      data.value = await file.text();
      renderGridFromTextarea();
      status.textContent = `Loaded ${file.name}.`;
      scheduleCanvasUpdate();
    } catch (e) { notify?.(e.message); }
  };

  function setMode(nextMode, preserveType) {
    mode = nextMode === 'mpl' ? 'mpl' : 'svg';
    btnSvgMode.classList.toggle('active', mode === 'svg');
    btnMplMode.classList.toggle('active', mode === 'mpl');
    btnSvgMode.setAttribute('aria-pressed', String(mode === 'svg'));
    btnMplMode.setAttribute('aria-pressed', String(mode === 'mpl'));
    preview.hidden = true;

    const prevType = preserveType || controls.type.value;
    const list = mode === 'mpl' ? MPL_KINDS : SVG_KINDS;
    controls.type.value = list.some(([val]) => val === prevType) ? prevType : list[0][0];

    const isSvg = mode === 'svg';
    moveGroupWrap.style.display = isSvg ? 'flex' : 'none';
    yLabelEl.parentElement.style.display = isSvg ? 'none' : '';
    gradientBarsCheck.parentElement.style.display = isSvg ? 'inline-flex' : 'none';
    for (const k of ['fillColor', 'fillMidColor', 'fillEndColor', 'markerColor', 'fillOpacity', 'fillStartOpacity', 'fillEndOpacity', 'lineWidth', 'markerRadius']) {
      if (controls[k]?.parentElement) controls[k].parentElement.style.display = isSvg ? '' : 'none';
    }
    modeDesc.textContent = isSvg
      ? 'Drag labels and bars separately, or move the whole chart together.'
      : 'Resize or move the whole chart. Select it to edit its data later.';
    previewBtn.textContent = 'Preview';
    insertBtn.textContent = 'Add to canvas';
    updateBtn.textContent = 'Apply changes';
    renderGridFromTextarea();
  }

  btnSvgMode.onclick = () => setMode('svg');
  btnMplMode.onclick = () => setMode('mpl');

  function applyDatasetPayload(s, statusMsg) {
    cancelPendingUpdate();
    editingId = null; editingMplId = null; geometry = null; mplGeometry = null; mplExtra = {};
    setMode(s.mode || s.recommendedEngine || 'svg', s.type || s.recommendedType);
    if (s.preset && D.presets[s.preset]) {
      controls.preset.value = s.preset;
      controls.preset.onchange();
    }
    controls.title.value = s.title || ''; controls.subtitle.value = s.subtitle || '';
    controls.source.value = s.source || ''; controls.sourceUrl.value = s.sourceUrl || '';
    controls.asOf.value = s.asOf || ''; controls.prefix.value = s.prefix ?? ''; controls.suffix.value = s.suffix ?? '';
    controls.decimals.value = String(s.decimals ?? 1);
    if (s.interpolation && controls.interpolation) controls.interpolation.value = s.interpolation;
    if (s.gridStyle && gridStyleEl) gridStyleEl.value = s.gridStyle;
    if (strokeGradDirEl) strokeGradDirEl.value = s.strokeGradientDirection || 'horizontal';
    strokeGradCheck.checked = !!s.strokeGradient;
    lineGlowCheck.checked = !!s.lineGlow;
    if (s.lineEndColor && controls.lineEndColor) controls.lineEndColor.value = s.lineEndColor;
    for (const [k, v] of Object.entries(s.style || {})) if (controls[k]) controls[k].value = v;
    const ref = s.referenceLine;
    refValEl.value = ref ? String(ref.value) : (s.refValue ?? '');
    refLblEl.value = ref ? (ref.label || '') : (s.refLabel ?? '');
    signedCheck.checked = s.signed !== undefined ? !!s.signed : true;
    selectedLabelCol = ''; selectedValueCols = [];
    data.value = s.dataText || s.data || '';
    renderGridFromTextarea();
    status.textContent = statusMsg;
  }

  // Examples for whoever is signed in. Called again when the brand changes its details.
  function refreshExamples() {
    const own = root.StudioChartExamples?.forUser(api.user?.());
    sampleRow.replaceChildren(...(own?.samples || SAMPLES).map((s) => {
      const b = el('button', { type: 'button', className: 'chart-sample-btn', textContent: s.label.replace(' (Pro)', '') });
      b.onclick = () => applyDatasetPayload(s, `Loaded illustrative sample (${s.label}). Replace numbers or click Preview.`);
      return b;
    }));
    // Market prices come first only for people who work with them; for everyone else they sit at the end.
    if (own && !own.market) placement.after(liveCard);
    else examplesCard.before(liveCard);
    controls.title.placeholder = own ? own.hints.title : 'e.g. Top Stock Moves (%)';
    data.placeholder = own ? `label,value\n${own.hints.label},42\nAnother,31` : 'label,value\nCompany A,4.25\nCompany B,-1.40';
    controls.source.placeholder = own ? 'Where the numbers come from' : 'Exchange, NSE, or publisher';
    controls.asOf.placeholder = own ? 'e.g. December 2026' : 'e.g. Close of 04 Dec 2026';
    refValEl.placeholder = own ? 'e.g. 50' : 'e.g. 25648.5';
    refLblEl.placeholder = own ? 'e.g. Our goal' : 'e.g. Prev close';
  }
  refreshExamples();

  fetchLiveBtn.onclick = async () => {
    const original = fetchLiveBtn.textContent;
    fetchLiveBtn.disabled = true;
    fetchLiveBtn.textContent = 'Fetching live data...';
    try {
      const preset = livePresetEl.value;
      const payload = preset === 'custom'
        ? { symbols: liveSymbolsEl.value.trim() || '^NSEI', range: liveRangeEl.value, mode: liveModeEl.value }
        : { preset };
      const res = await fetch(resolveApiUrl('/market-data/fetch'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      let json;
      try { json = await res.json(); } catch { throw Error(`Live data server error (${res.status}). Ensure Studio is running.`); }
      if (!res.ok) throw Error(json.error || `Market data fetch failed (${res.status}).`);
      applyDatasetPayload(json, `Loaded live data (${json.asOf}). Click Preview or Add to canvas.`);
    } catch (e) {
      const msg = e?.message || 'Could not fetch live market data.';
      status.textContent = msg;
      notify?.(msg);
    } finally {
      fetchLiveBtn.disabled = false;
      fetchLiveBtn.textContent = original;
    }
  };

  function refLineFromInputs() {
    const raw = refValEl.value.trim();
    if (!raw) return undefined;
    const val = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(val)) throw Error('Reference line Y must be a finite number.');
    return { value: val, label: refLblEl.value.trim() || undefined };
  }

  function svgDataFromInputs() {
    const chartType = controls.type.value;
    const parsed = parseDelimitedText(data.value);
    if (!parsed) return D.parseData(data.value, chartType);
    const lCol = selectedLabelCol && parsed.headers.includes(selectedLabelCol) ? selectedLabelCol : parsed.headers[0];
    const lIdx = Math.max(0, parsed.headers.indexOf(lCol));

    if (MULTI_SVG.has(chartType)) {
      const vCols = selectedValueCols.filter((c) => parsed.headers.includes(c));
      if (!vCols.length) throw Error('Select at least 1 numeric column to plot.');
      const isLines = chartType === 'multi-line';
      const hasAnyLabel = parsed.rows.some((r) => String(r[lIdx] ?? '').trim() !== '');
      return {
        vCols,
        rows: parsed.rows.map((r, rowIdx) => {
          const lblRaw = String(r[lIdx] ?? '').trim();
          const rowObj = { label: isLines && hasAnyLabel ? lblRaw : (lblRaw || `#${rowIdx + 1}`) };
          if (isLines) {
            const xNum = lblRaw !== '' ? Number(lblRaw) : NaN;
            rowObj.x = Number.isFinite(xNum) ? xNum : rowIdx;
          }
          for (const c of vCols) {
            const cIdx = parsed.headers.indexOf(c);
            const valStr = String(r[cIdx] ?? '').trim().replace(/[,%₹$]/g, '');
            if (!valStr) throw Error(`Missing value in column '${c}', row ${rowIdx + 1}`);
            const numVal = Number(valStr);
            if (!Number.isFinite(numVal)) throw Error(`Use numeric values in '${c}' (found '${r[cIdx]}')`);
            rowObj[c] = numVal;
          }
          return rowObj;
        }),
      };
    }

    const category = CATEGORY_SVG.has(chartType);
    const defaultValCol = category ? 'value' : 'y';
    const vCol = (selectedValueCols[0] && parsed.headers.includes(selectedValueCols[0])) ? selectedValueCols[0] : (parsed.headers.includes(defaultValCol) ? defaultValCol : parsed.headers.find((h) => h !== lCol));
    if (!parsed.isJson && parsed.delimiter === ',' && parsed.headers.length === 2 && ((category && lCol === 'label' && vCol === 'value') || (!category && lCol === 'x' && vCol === 'y'))) {
      return D.parseData(data.value, chartType);
    }
    const vIdx = parsed.headers.indexOf(vCol);
    if (vIdx < 0) throw Error('Select a numeric column to plot.');
    const hasAnyLabel = parsed.rows.some((r) => String(r[lIdx] ?? '').trim() !== '');
    return parsed.rows.map((r, rowIdx) => {
      const valStr = String(r[vIdx] ?? '').trim().replace(/[,%₹$]/g, '');
      if (!valStr) throw Error(`Missing value in row ${rowIdx + 1}`);
      const numVal = Number(valStr);
      if (!Number.isFinite(numVal)) throw Error(`Use numeric values in '${vCol}' (found '${r[vIdx]}')`);
      const lblRaw = String(r[lIdx] ?? '').trim();
      if (category) return { label: lblRaw || `#${rowIdx + 1}`, value: numVal };
      const xNum = lblRaw !== '' ? Number(lblRaw) : NaN;
      return { x: Number.isFinite(xNum) ? xNum : rowIdx, y: numVal, label: hasAnyLabel ? lblRaw : `#${rowIdx + 1}` };
    });
  }

  function spec() {
    const canvas = C.canvasSize(getState());
    const parsedData = svgDataFromInputs();
    const isMulti = parsedData && !Array.isArray(parsedData) && Array.isArray(parsedData.rows);
    const result = {
      type: controls.type.value, preset: controls.preset.value || 'editorial', title: controls.title.value.trim(),
      subtitle: controls.subtitle.value.trim() || undefined,
      source: controls.source.value.trim(), sourceUrl: controls.sourceUrl.value.trim(), asOf: controls.asOf.value.trim(),
      data: isMulti ? parsedData.rows : parsedData,
      valueColumns: isMulti ? parsedData.vCols : undefined,
      prefix: controls.prefix.value || undefined,
      suffix: controls.suffix.value, decimals: Number(controls.decimals.value),
      signed: !!signedCheck.checked, showValues: !!showValsCheck.checked,
      referenceLine: refLineFromInputs(),
      xLabel: controls.xLabel.value.trim() || undefined,
      ...(geometry || { x: canvas.width * 0.06, y: canvas.height * 0.3, w: canvas.width * 0.88, h: Math.max(300, canvas.height * 0.48), fontSize: 24 }),
      style: {}, appearance: {},
    };
    for (const key of ['subtitle', 'source', 'sourceUrl', 'asOf', 'valueColumns', 'prefix', 'referenceLine']) if (!result[key]) delete result[key];
    for (const k of ['accent', 'negative', 'ink', 'muted', 'grid']) result.style[k] = controls[k].value;
    for (const k of ['fillColor', 'fillMidColor', 'fillEndColor', 'markerColor']) result.appearance[k] = controls[k].value;
    if (strokeGradCheck.checked) {
      result.appearance.strokeGradient = true;
      result.appearance.lineEndColor = controls.lineEndColor.value;
      result.appearance.strokeGradientDirection = strokeGradDirEl.value || 'horizontal';
    }
    if (lineGlowCheck.checked) result.appearance.lineGlow = true;
    for (const k of ['fillOpacity', 'fillStartOpacity', 'fillEndOpacity', 'lineWidth', 'markerRadius']) result.appearance[k] = Number(controls[k].value);
    result.appearance.gridStyle = gridStyleEl.value || 'dashed';
    result.appearance.gradientBars = !!gradientBarsCheck.checked;
    result.interpolation = ['line', 'area', 'multi-line'].includes(result.type) ? controls.interpolation.value : 'linear';
    return result;
  }

  function mplSpec() {
    const canvas = C.canvasSize(getState());
    const raw = data.value.trim();
    if (!raw) throw Error('Enter data rows in the table or paste CSV/TSV/JSON first.');
    const defW = Math.min(2400, Math.max(320, Math.round(canvas.width * 0.88)));
    const defH = Math.min(2400, Math.max(240, Math.round(canvas.height * 0.48)));
    const g = mplGeometry || { x: Math.max(0, Math.round((canvas.width - defW) / 2)), y: Math.max(0, Math.round((canvas.height - defH) / 2)), w: defW, h: defH };
    const style = {};
    for (const k of ['accent', 'negative', 'ink', 'muted', 'grid']) if (controls[k]?.value) style[k] = controls[k].value;
    const singleMpl = !MULTI_SERIES_KINDS.has(controls.type.value);
    const vCols = singleMpl && valueColSelect.value ? [valueColSelect.value] : (selectedValueCols.length ? selectedValueCols : undefined);
    return {
      engine: 'matplotlib', type: controls.type.value, preset: controls.preset.value || 'mint-rose',
      title: controls.title.value.trim(), subtitle: controls.subtitle.value.trim(),
      source: controls.source.value.trim(), sourceUrl: controls.sourceUrl.value.trim(), asOf: controls.asOf.value.trim(),
      prefix: controls.prefix.value, suffix: controls.suffix.value, decimals: Number(controls.decimals.value || 1),
      signed: !!signedCheck.checked, showValues: !!showValsCheck.checked,
      interpolation: controls.interpolation.value || 'linear',
      strokeGradient: !!strokeGradCheck.checked,
      strokeGradientDirection: strokeGradDirEl.value || 'horizontal',
      lineEndColor: strokeGradCheck.checked ? controls.lineEndColor.value : null,
      lineGlow: !!lineGlowCheck.checked,
      gridStyle: gridStyleEl.value || 'dashed',
      referenceLine: refLineFromInputs() || null,
      xLabel: controls.xLabel.value.trim(), yLabel: controls.yLabel.value.trim(),
      labelColumn: selectedLabelCol || undefined, valueColumns: vCols,
      x: g.x, y: g.y, w: Math.min(2400, Math.max(320, Math.round(g.w))), h: Math.min(2400, Math.max(240, Math.round(g.h))),
      dpi: 300, transparent: true, style, ...mplExtra, dataText: raw,
    };
  }

  async function requestMplPlot(payload) {
    status.textContent = 'Rendering 300 DPI Matplotlib chart...';
    const res = await fetch(resolveApiUrl('/plot'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    let json;
    try { json = await res.json(); } catch { throw Error(`Studio plot server error (${res.status}). Ensure Studio is running.`); }
    if (!res.ok) throw Error(json.error || `Plot failed (${res.status}).`);
    return json;
  }

  function buildSvg() {
    const result = D.chart(spec());
    if (result.warnings.length) throw Error(result.warnings.join('; '));
    return result;
  }

  async function previewCurrent() {
    if (mode === 'mpl') {
      const rendered = await requestMplPlot(mplSpec());
      preview.src = rendered.imageDataUrl; preview.hidden = false;
      const warnText = rendered.warnings?.length ? ` (${rendered.warnings.join('; ')})` : '';
      status.textContent = `Matplotlib ${rendered.pixelWidth}x${rendered.pixelHeight}px preview ready.${warnText}`;
      return;
    }
    const result = buildSvg();
    const p = C.blank();
    p.canvas = { width: Math.ceil(result.bounds.w + 40), height: Math.ceil(result.bounds.h + 40) };
    p.background.color = D.presets[controls.preset.value || 'editorial'].row;
    p.layers = result.layers.map((l) => ({ ...l, x: l.x - result.bounds.x + 20, y: l.y - result.bounds.y + 20 }));
    preview.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(C.svg(p));
    preview.hidden = false;
    status.textContent = 'Preview generated. Verify values against your source.';
  }

  function loadSelectedChart() {
    cancelPendingUpdate();
    const selected = selectedLayer(), layers = getState().layers;
    if (selected?.plotSpec?.engine === 'matplotlib') {
      const ps = selected.plotSpec;
      selectedLabelCol = ps.labelColumn || ''; selectedValueCols = Array.isArray(ps.valueColumns) ? [...ps.valueColumns] : [];
      setMode('mpl', ps.type || 'horizontal-bar');
      editingMplId = selected.id; editingId = null;
      mplGeometry = { x: selected.x, y: selected.y, w: selected.w, h: selected.h };
      mplExtra = ps.bins !== undefined ? { bins: ps.bins } : {};
      controls.type.value = ps.type || 'horizontal-bar';
      controls.preset.value = D.presets[ps.preset] ? ps.preset : 'mint-rose';
      controls.preset.onchange();
      for (const [k, v] of Object.entries(ps.style || {})) if (controls[k]) controls[k].value = v;
      for (const k of ['title', 'subtitle', 'source', 'sourceUrl', 'asOf', 'prefix', 'suffix', 'xLabel', 'yLabel']) if (controls[k]) controls[k].value = ps[k] || '';
      controls.decimals.value = String(ps.decimals ?? 1);
      if (ps.interpolation) controls.interpolation.value = ps.interpolation;
      if (ps.gridStyle) gridStyleEl.value = ps.gridStyle;
      strokeGradCheck.checked = !!ps.strokeGradient;
      lineGlowCheck.checked = !!ps.lineGlow;
      if (strokeGradDirEl) strokeGradDirEl.value = ps.strokeGradientDirection || 'horizontal';
      if (ps.lineEndColor && controls.lineEndColor) controls.lineEndColor.value = ps.lineEndColor;
      refValEl.value = ps.referenceLine ? String(ps.referenceLine.value) : '';
      refLblEl.value = ps.referenceLine?.label || '';
      signedCheck.checked = !!ps.signed; showValsCheck.checked = ps.showValues !== false;
      data.value = ps.dataText || (Array.isArray(ps.data) ? JSON.stringify(ps.data, null, 2) : '');
      renderGridFromTextarea();
      if (selected.src) { preview.src = selected.src; preview.hidden = false; }
      status.textContent = 'Chart loaded. Edits update the canvas automatically.';
      return;
    }
    const owner = layers.find((l) => l.componentId === selected?.componentId && l.dataComponent?.spec);
    if (!owner) throw Error('Select an SVG chart layer or a Matplotlib plot layer first.');
    const s = owner.dataComponent.spec;
    if (!D.chartTypes.includes(s.type)) throw Error('The selected component is not a chart.');
    selectedLabelCol = s.labelColumn || ''; selectedValueCols = Array.isArray(s.valueColumns) ? [...s.valueColumns] : [];
    setMode('svg', s.type);
    editingId = owner.componentId; editingMplId = null;
    geometry = {};
    for (const k of ['x', 'y', 'w', 'h', 'fontSize', 'labelWidth', 'xMin', 'xMax', 'yMin', 'yMax']) if (s[k] !== undefined) geometry[k] = s[k];
    if (s._originX !== undefined && s._originY !== undefined) { geometry.x += owner.x - s._originX; geometry.y += owner.y - s._originY; }
    controls.preset.value = D.presets[s.preset] ? s.preset : 'editorial';
    for (const k of ['type', 'title', 'subtitle', 'source', 'sourceUrl', 'asOf', 'prefix', 'suffix', 'decimals', 'interpolation', 'xLabel']) {
      if (controls[k]) controls[k].value = s[k] ?? (k === 'interpolation' ? 'linear' : k === 'decimals' ? 0 : '');
    }
    controls.preset.onchange();
    gradientBarsCheck.checked = false;
    strokeGradCheck.checked = false;
    lineGlowCheck.checked = false;
    if (strokeGradDirEl) strokeGradDirEl.value = 'horizontal';
    for (const [k, v] of Object.entries(s.style || {})) if (controls[k]) controls[k].value = v;
    for (const [k, v] of Object.entries(s.appearance || {})) {
      if (k === 'gradientBars') gradientBarsCheck.checked = !!v;
      else if (k === 'strokeGradient') strokeGradCheck.checked = !!v;
      else if (k === 'lineGlow') lineGlowCheck.checked = !!v;
      else if (k === 'strokeGradientDirection') strokeGradDirEl.value = v;
      else if (k === 'gridStyle') gridStyleEl.value = v;
      else if (controls[k]) controls[k].value = v;
    }
    signedCheck.checked = s.signed !== undefined ? !!s.signed : true;
    showValsCheck.checked = s.showValues !== false;
    refValEl.value = s.referenceLine ? String(s.referenceLine.value) : '';
    refLblEl.value = s.referenceLine?.label || '';
    data.value = JSON.stringify(s.data, null, 2);
    renderGridFromTextarea();
    status.textContent = 'Chart loaded. Edits update the canvas automatically.';
  }

  function cancelPendingUpdate() {
    clearTimeout(updateTimer);
    return ++changeVersion;
  }

  function selectedTarget() {
    const layer = selectedLayer();
    return Boolean(layer && ((editingId && layer.componentId === editingId) ||
      (editingMplId && layer.id === editingMplId)));
  }

  function scheduleCanvasUpdate() {
    const version = cancelPendingUpdate();
    if (!selectedTarget()) return;
    status.textContent = 'Updating canvas...';
    updateTimer = setTimeout(async () => {
      if (!selectedTarget()) return;
      try { await applyCurrent(true, version); }
      catch (e) { if (version === changeVersion) status.textContent = e.message; }
    }, 350);
  }

  for (const event of ['input', 'change']) box.addEventListener(event, (e) => {
    if (e.target !== upload && e.target !== moveGroupCheck && !e.target.closest('#chart-live-panel')) scheduleCanvasUpdate();
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('#chart-add-row,#chart-add-col,.chart-row-del,#chart-mode-svg,#chart-mode-mpl')) scheduleCanvasUpdate();
  });

  async function applyCurrent(update, version = cancelPendingUpdate()) {
    const current = getState();
    const old = update ? current.layers.filter(l => (editingId && l.componentId === editingId) ||
      (editingMplId && l.id === editingMplId)) : [];
    if (update && !old.length) throw Error('Select a chart and click Load selected chart.');
    if (old.some(l => l.locked)) throw Error('Unlock the chart before editing.');
    const owner = old.find(l => l.dataComponent?.spec);
    const original = owner?.dataComponent.spec;
    const previousImage = old.find(l => l.plotSpec);
    let position;
    if (previousImage) {
      const {x,y,w,h} = previousImage;
      position = {x,y,w,h};
    } else if (owner) {
      position = {x: (original.x ?? 60) + owner.x - (original._originX ?? owner.x),
        y: (original.y ?? 150) + owner.y - (original._originY ?? owner.y),
        w: original.w ?? 1080, h: original.h ?? 520};
    }

    let layers, nextComponent = null, nextImage = null;
    if (mode === 'mpl') {
      const payload = {...mplSpec(), ...position};
      const rendered = await requestMplPlot(payload);
      if (version !== changeVersion || getState() !== current ||
          (update && (!selectedTarget() || old.some(l => !current.layers.includes(l) || l.locked)))) return;
      const layer = previousImage ? {...previousImage, src: rendered.layer.src, plotSpec: rendered.layer.plotSpec} : rendered.layer;
      layers = [layer]; nextImage = layer.id;
      preview.src = rendered.imageDataUrl; preview.hidden = false;
    } else {
      const result = D.chart({...spec(), ...position});
      if (result.warnings.length) throw Error(result.warnings.join('; '));
      layers = result.layers; nextComponent = result.componentId;
      const saved = layers[0].dataComponent.spec;
      saved._originX = layers[0].x; saved._originY = layers[0].y;
      preview.hidden = true;
    }

    const index = old.length ? current.layers.indexOf(old[0]) : current.layers.length;
    const next = current.layers.filter(l => !old.includes(l));
    next.splice(index, 0, ...layers);
    C.validate({...current, layers:next});
    const {width,height} = C.canvasSize(current);
    if (!previousImage && layers.some(l => l.x < 0 || l.y < 0 || l.x+l.w > width || l.y+l.h > height))
      throw Error('Chart exceeds the canvas. Adjust the chart size or position.');
    commit(() => {current.layers = next;});
    editingId = nextComponent; editingMplId = nextImage;
    select(layers[0].id);
    status.textContent = 'Chart on canvas. Edits update it automatically.';
  }

  setMode('svg', 'horizontal-bar');
  const openChartPanel = () => {
    document.querySelector('[data-tab="charts"]')?.click();
    box.open = true;
    const selected = selectedLayer();
    if (selected?.plotSpec || (selected?.componentId && getState().layers.some(l => l.componentId === selected.componentId && D.chartTypes.includes(l.dataComponent?.spec?.type)))) loadSelectedChart();
    box.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    controls.type.focus?.({ preventScroll: true });
  };
  for (const id of ['toolbarPlotChart', 'addChartBtn']) {
    const trigger = document.getElementById(id);
    if (trigger) trigger.onclick = openChartPanel;
  }
  return { spec, mplSpec, setMode, refreshExamples, open: openChartPanel };
}

root.StudioChartBuilder = { mount };
if (typeof module !== 'undefined') module.exports = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
