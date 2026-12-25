# Agent tables and charts

The MCP tools `data_design_options`, `create_post_table`, and `create_post_chart`
return editable Studio layers. They do not save or publish automatically.
Append `result.layers` to a project, check `bounds` and `warnings`, and call
`create_post_draft`. Layer IDs are unique. The first layer stores the original
input in `dataComponent.spec`; regenerate a component from that spec to change
its data. Remove the old layers by `componentId` when replacing it.

The same functions are available locally from `data-components.cjs` as
`table(spec)` and `chart(spec)`, or through `mcp-render.cjs` actions `table`,
`chart` and `data-options`. Restart/reconnect the MCP server to discover new
tools in an already-running agent session. No credentials or install changes.

## Reference direction

Reviewed local Smallcase samples `smallcase_feed_post_02/05/08/12.jpg`: an
unboxed area chart, restrained grey axes, pale green fading fill, thin green
line, a larger endpoint marker, sparse date labels, and ample headline space.
Sample 10 uses a common zero baseline, contrasting positive/negative bars,
direct values, and a source note. These inform original presets, not copied
logos, artwork, or financial data. Sample figures are not a verified data feed.

Presets: `editorial` (green on white), `coastal` (blue/lavender for the GTA
post), `festive` (pink/purple for a dark background). The caller supplies the
canvas background. Override style keys `ink`, `muted`, `accent`, `negative`,
`grid`, `header`, `headerText`, `row`, `alternate`, `highlight` with hex colors.

## Table example

```json
{"preset":"coastal","x":60,"y":500,"w":1080,"fontSize":24,
 "columns":[{"key":"game","label":"Game","width":3},
            {"key":"days","label":"Days to $1B","align":"right"}],
 "rows":[{"game":"GTA V","days":3},{"game":"Modern Warfare II","days":10}],
 "highlightRows":[0],"rowHeight":72,"padding":18,"fillOpacity":0.85}
```

Widths are relative weights. Cell text wraps and row heights expand. Null or
missing values show an em dash; zero is preserved. Maximum 40 rows, 8 columns.

## Plot example (illustrative data)

```json
{"type":"area","preset":"editorial","x":60,"y":350,"w":1080,"h":550,
 "title":"Illustrative weekly trend","source":"Synthetic demonstration data",
 "data":[{"x":0,"y":100,"label":"MON"},{"x":1,"y":102,"label":"TUE"},
         {"x":2,"y":101,"label":"WED"},{"x":3,"y":105,"label":"THU"},
         {"x":4,"y":107,"label":"FRI"}]}
```

Types: `area`, `line`, `scatter` use numeric `{x,y,label?}` points; `bar` uses
`{label,value}`. Dates should use numeric timestamps plus readable labels.
Numeric spacing is preserved; line/area points must have strictly increasing
x. Missing and non-finite values are rejected, never interpolated or replaced
with zero. At most 200 points or 20 bars. `decimals` (0–6), `suffix`, `xLabel`,
`title`, `source`, `yMin` and `yMax` are supported. Bounds must contain all data.
Bars always include zero; line/area domains are padded and explicitly labeled.
Area shading extends to the displayed lower axis bound, not necessarily zero.
No inference, smoothing, financial data fetching or return claims are added.

Text, grids, bars and markers remain ordinary editable layers. Lines and areas
are validated native vector shapes (`data-line`, `data-polygon`) that can be
recolored and resized; update point values through the input spec. Labels may
need more width for dense data: inspect returned warnings and the actual PNG.
The editor now exposes these functions in **Elements → Data charts**.

Run `node data-components-checks.cjs` and the existing MCP unittest suite.

## Chart builder and agent styling (26 November 2026)

The shared browser/Node engine lives in `data-components.js`; the `.cjs`
entry point remains compatible with existing MCP callers. No financial feed
is implied: agents must research facts or import a supplied dataset first.

Eight types: `line`, `area`, `step`, `scatter`, `bar`, `horizontal-bar`,
`lollipop`, `proportion`. The last three use `{label,value,color?}` records.
Proportions accept 1–6 nonnegative categories with a positive total. They
display the original values and rounded percentages. Horizontal bars and
lollipops always include zero; `xMin/xMax` must contain every observation.
`labelWidth` controls category space; `signed:true` shows positive plus signs.

In Elements, paste/import CSV or JSON, enter source, source link and period,
choose a plot/palette, preview, then insert. CSV headers are `label,value`
for categories and `x,y,label` for series. Quoted fields are supported. A
blank numeric cell is an error, not zero. Dates use timestamps plus labels.
Load any selected chart layer to edit its data and update the entire chart.
Updating regenerates geometry at the saved chart position and replaces manual
layer styling; Undo restores the previous chart. Save project retains source,
original data, geometry and styling in `dataComponent.spec`.

Agent styling example (synthetic demonstration, not market data):

```json
{
  "type":"area", "preset":"mint-rose", "interpolation":"monotone",
  "title":"Illustrative series", "source":"Synthetic demonstration",
  "sourceUrl":"https://example.com/dataset", "asOf":"Illustrative only",
  "data":[{"x":0,"y":100,"label":"A"},{"x":2,"y":104,"label":"B"},{"x":5,"y":102,"label":"C"}],
  "style":{"accent":"#19745c","negative":"#b84762","ink":"#163c36","muted":"#536b65","grid":"#d2e4dc"},
  "appearance":{"lineWidth":4,"markerRadius":5,"markerColor":"#19745c","fillColor":"#19745c","fillEndColor":"#e7f4ec","fillOpacity":0.35,"fillStartOpacity":0.9,"fillEndOpacity":0.05,"showAllMarkers":false}
}
```

Presets include `mint-rose` and `ocean-amber` in addition to the three original
palettes. `style` controls semantic colors; `appearance` controls line weight,
markers, fill colors and gradient opacity. Shading and colors are ordinary
editable native SVG layers, preserved on export. `data_design_options`
returns supported types and styling ranges. A running MCP process uses the
new renderer immediately; reconnect to refresh its tool-description text.

Linear interpolation is the default. Opt-in `monotone` curves use cubic
Hermite interpolation with no overshoot between observations; label such
curves as interpolated when publishing. Do not turn disconnected snapshots
into invented intraday paths. The 150-layer project limit still applies.

Validation: `node chart-builder-checks.cjs` covers geometry, parsing, curves,
color/shade validation, provenance and browser loading. Run
`node chart-builder-browser-checks.cjs` and `node chart-builder-modes-checks.cjs`
against localhost:8770 for real Edge local-only UI tests covering both plotting modes
(authentication overlay hidden in the isolated test context).

## Pro Charts (Matplotlib Engine) & REST / MCP APIs

For non-technical Studio users and agents needing rich statistical/financial plots,
Studio exposes a thread-safe Matplotlib backend (`studio_plot.py`) alongside the
native SVG builder (`data-components.js`):

- **UI Modes (`Data charts` panel)**:
  - `Movable Parts (SVG)`: individual editable bars, ticks, and text labels; includes a **Move whole SVG chart together** toggle and a live **Visual data table** synced with CSV/TSV (Excel/Sheets paste) and JSON.
  - `Pro Charts (Matplotlib)`: renders 300 DPI transparent PNGs (`horizontal-bar`, `bar`, `grouped-bar`, `stacked-bar`, `line`, `multi-line`, `area`, `dual-axis`, `candlestick`, `donut`, `heatmap`, `histogram`, `scatter`) as movable `image` layers retaining `plotSpec` for reloading & editing.
- **HTTP REST APIs (`studio_server.py`, localhost only)**:
  - `GET /api/plot/options` (alias `/api/charts/options`) — capabilities, chart types, palettes, and illustrative samples for both Matplotlib and SVG.
  - `POST /api/plot/parse` — parses CSV/TSV/JSON text and suggests `labelColumn` + `valueColumns`.
  - `POST /api/plot` — renders Matplotlib PNG layer (`plotSpec` retained) or delegates `engine: "svg"` cleanly.
  - `POST /api/chart/svg` and `POST /api/table` — generate editable native SVG chart or table layers.
- **MCP Tools (`studio_mcp.py`)**:
  - `studio_health`, `data_design_options`, `matplotlib_plot_options`, `create_matplotlib_plot`, `create_post_chart`, `create_plot` (`engine="auto"|"svg"|"matplotlib"`), `create_post_table`, `create_post_draft`.
