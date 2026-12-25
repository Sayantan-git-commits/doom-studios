"""Local, agent-independent MCP access to Live Poster Studio. No publishing."""
import json
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from mcp.server import MCPServer
from mcp.server.mcpserver import Image
from mcp.server.mcpserver.exceptions import ToolError

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
import studio_3d  # noqa: E402
import studio_atmosphere  # noqa: E402
import studio_market_data  # noqa: E402
import studio_mcp_video  # noqa: E402
import studio_mcp_pro  # noqa: E402
import studio_paths  # noqa: E402
import studio_plot  # noqa: E402
import studio_plot_parser  # noqa: E402
OUTPUT = studio_paths.DRAFTS
server = MCPServer('live-poster-studio', instructions=(
    'Read studio_design_rules before designing. List templates, get a template, '
    'edit its layers and create_post_draft. For data visualizations, choose '
    'between Movable-Parts Native SVG charts (create_post_chart / create_post_table) '
    'and high-DPI Pro Charts via Matplotlib (create_matplotlib_plot / '
    'matplotlib_plot_options), or use create_plot for automatic engine selection. '
    'For anything 3D, read three_d_options, then use create_3d_object (ready-made '
    'shapes, text and logos), create_3d_model (your own three.js code) or '
    'import_3d_model (a GLB, OBJ, STL or PLY file from any 3D tool). Each returns a '
    'picture to check and a short layer to append to project.layers. '
    'For a premium photographic backdrop, read list_artistic_background_presets, then '
    'use create_artistic_background and put its layer first in project.layers. Look at the '
    'whole post with preview_post before saving it with create_post_draft. '
    + studio_mcp_video.INSTRUCTIONS + studio_mcp_pro.INSTRUCTIONS +
    'Outputs are drafts requiring visual and factual review, never published '
    'automatically. Use fresh compositions and backgrounds for new posts.'))

def bridge(action, **kwargs):
    node = shutil.which('node')
    if not node:
        raise ToolError('Node.js is required on PATH')
    result = subprocess.run([node, str(ROOT / 'mcp-render.cjs')],
        input=json.dumps(dict(action=action, **kwargs)), text=True,
        encoding='utf-8', capture_output=True, cwd=ROOT, timeout=45)
    if result.returncode:
        raise ToolError(result.stderr.strip()[:500] or 'Studio renderer failed')
    return json.loads(result.stdout)

@server.tool()
def studio_health() -> dict:
    """Verify the actual renderer and return local capabilities without secrets."""
    try:
        three_d = {'available': bool(studio_3d.run({'kind': 'check'}, timeout=15)['webgl'])}
    except studio_3d.Studio3DError as exc:
        three_d = {'available': False, 'problem': str(exc)}
    return {'status':'ok','templates':len(bridge('list')),'three_d':three_d,
            'plotting_engines':['svg','matplotlib'],
            'matplotlib_version':studio_plot.matplotlib.__version__,
            'formats':['editable Studio JSON','SVG','Matplotlib 300 DPI PNG','3D objects','PNG','caption text'],
            'transport':'stdio','publishing':False,'output_directory':str(OUTPUT),
            'pro_tools':studio_mcp_pro.readiness()}

@server.tool()
def studio_design_rules() -> str:
    """Read current brand/design rules and product truth before drafting copy."""
    return '\n\n'.join((ROOT.parent / name).read_text(encoding='utf-8')
                         for name in ('CONTENT_DESIGN_RULES.md','product_truth.md'))

@server.tool()
def list_post_templates(query: str = '') -> list[dict]:
    """Search the existing Studio template catalog by name or category."""
    return bridge('list', query=query)

@server.tool()
def get_post_template(template_id: str) -> dict:
    """Get editable layers with a fresh seed. Replace all sample copy before delivery.

    studio-asset: references resolve to the supplied brand assets during export.
    Change layer text, geometry, colors and decorations for an original composition.
    """
    return bridge('template', template_id=template_id)

@server.tool()
def component_design_options() -> dict:
    """Get supported editable component primitives, shapes and example layer specs.

    Layers use x/y/w/h canvas coordinates (1200x1200), rotation, color (#RRGGBB).
    Text uses text/size/font/weight; shapes use shape; ribbons/stickers use style.
    Images accept studio-asset:logo, studio-asset:qr, studio-asset:play or embedded
    PNG/JPEG/WebP data URLs. Compose primitives to create original illustrations,
    labels, badges, diagrams or other post-specific components.
    """
    return bridge('components')

@server.tool()
def data_design_options() -> dict:
    """Get presets, chart types, and limits for both SVG and Matplotlib plotting."""
    svg_opts = bridge('data-options')
    mpl_opts = studio_plot.get_plot_options()
    return {
        **svg_opts,
        'svg': svg_opts,
        'matplotlib': mpl_opts,
        'engines': {
            'svg': 'create_post_chart — movable native SVG layers (edit individual bars, ticks, and text).',
            'matplotlib': 'create_matplotlib_plot — high-DPI transparent PNG supporting multi-line, grouped/stacked bars, dual-axis, candlestick, donut, heatmap, histogram, and retained plotSpec.',
        },
    }

@server.tool()
def create_post_table(spec: dict) -> dict:
    """Build editable table layers from columns and rows, without publishing.

    spec: columns [{key,label,width?,align?}], rows [{key:value}], x/y/w,
    preset editorial|coastal|festive, fontSize, rowHeight, padding,
    highlightRows (zero-based), fillOpacity, style color overrides.
    Column widths are relative weights. Null cells display an em dash.
    Rows grow to fit wrapped text. Append returned layers to project.layers,
    inspect bounds/warnings, then save with create_post_draft. First layer
    retains the input spec for regeneration. See DATA_COMPONENTS.md.
    """
    return bridge('table', spec=spec)

@server.tool()
def create_post_chart(spec: dict) -> dict:
    """Plot real supplied data as editable chart layers with agent-controlled colors.

    spec: type, data [{label,value}] for bars or [{x,y,label?}] for others;
    Types: line, area, step, scatter, bar, horizontal-bar, lollipop, proportion.
    Categorical plots use label/value; other plots use numeric x/y/label.
    x/y/w/h, preset editorial|coastal|festive|mint-rose|ocean-amber, title,
    source, sourceUrl, asOf, xLabel, decimals, suffix, fontSize; yMin/yMax
    for vertical plots, xMin/xMax and labelWidth for horizontal plots.
    style accepts hex ink, muted, accent, negative, grid and preset colors.
    appearance accepts lineWidth (1-12), markerRadius (0-12), markerColor,
    fillColor, fillEndColor, fillOpacity, fillStartOpacity, fillEndOpacity
    (0-1), and showAllMarkers. interpolation linear|monotone for line/area.
    Smooth curves interpolate observations without overshoot, not missing data.
    Line/area/step x values must increase; use numeric timestamps for dates.
    No interpolation of missing values. Bar axes always include zero.
    Return includes axes/domain and original spec. Append layers to a
    project and save with create_post_draft. Facts need independent review.
    """
    return bridge('chart', spec=spec)

@server.tool()
def matplotlib_plot_options() -> dict:
    """List supported Matplotlib Pro-Chart types, palettes, and illustrative samples.

    Use together with data_design_options():
    - create_post_chart creates Movable-Parts Native SVG layers (each bar/label editable).
    - create_matplotlib_plot creates a high-DPI transparent Pro-Chart PNG image layer
      supporting multi-line, grouped-bar, stacked-bar, dual-axis, candlestick, donut,
      heatmap, histogram, and scatter plots (canvas-movable with retained plotSpec).
    """
    return studio_plot.get_plot_options()

@server.tool()
def create_matplotlib_plot(spec: dict) -> dict:
    """Render a transparent high-DPI Matplotlib chart as a validated Studio image layer.

    spec: type (bar, horizontal-bar, grouped-bar, stacked-bar, line, multi-line,
    area, dual-axis, candlestick, donut, heatmap, histogram, scatter);
    data (list of row dicts) or dataText (CSV/TSV/JSON); optional labelColumn,
    valueColumns, preset (editorial|mint-rose|ocean-amber|coastal|festive),
    title, subtitle, source, sourceUrl, asOf, prefix, suffix, decimals, signed,
    showValues, transparent (default true), x, y, w, h, dpi.
    Returns {status, engine, layer, width, height, pixelWidth, pixelHeight,
    columns, labelColumn, valueColumns, warnings, spec}.
    Append result['layer'] to a project's layers array and save via create_post_draft.
    """
    try:
        res = studio_plot.create_plot_layer(spec)
        res.pop('imageDataUrl', None)
        return res
    except studio_plot.PlotSpecError as exc:
        raise ToolError(str(exc)) from exc
    except Exception as exc:
        raise ToolError(f'Matplotlib plot failed: {exc}') from exc

_MPL_ONLY_TYPES = {
    'dual-axis', 'candlestick', 'heatmap', 'histogram', 'stacked-area',
}

_SVG_ONLY_TYPES = {'lollipop', 'proportion', 'step'}


@server.tool()
def market_data_options() -> dict:
    """List live market data presets, ranges, intervals, and fetch modes."""
    return studio_market_data.get_market_options()


@server.tool()
def fetch_market_data(spec: dict) -> dict:
    """Fetch verified real NSE/BSE market data formatted as CSV/rows with IST asOf timestamps.

    spec accepts preset (nifty_5d_curve, sensex_5d_curve, nifty_intraday,
    indices_compare, nse_sectors, nifty_movers, nifty_ohlc), or custom symbols,
    range (1d|5d|1mo|3mo|6mo|1y|ytd), interval (5m|15m|30m|1h|1d|1wk), and
    mode (series|rebase100|pct_change|movers|ohlc). Raises ToolError on failure;
    never fabricates prices.
    """
    try:
        return studio_market_data.fetch_market_data(spec)
    except studio_market_data.MarketDataError as exc:
        raise ToolError(str(exc)) from exc


@server.tool()
def create_plot(spec: dict, engine: str = 'auto') -> dict:
    """Unified plotting tool choosing between Movable-Parts SVG and Matplotlib Pro Charts.

    engine:
    - 'svg': calls create_post_chart for movable individual SVG bar/label layers (also converts dataText).
    - 'matplotlib': calls create_matplotlib_plot for high-DPI Matplotlib PNG layers.
    - 'auto' (default): honors spec.get('engine') if provided; otherwise selects 'svg'
      for SVG-only types (lollipop, proportion, step), 'matplotlib' for multi-series/
      financial types or raw CSV/TSV dataText inputs, and 'svg' for standard SVG specs.
    """
    if not isinstance(spec, dict):
        raise ToolError('A plot spec object is required.')
    requested = (spec.get('engine') or 'auto') if engine == 'auto' else engine
    chosen = str(requested or 'auto').strip().lower()
    if chosen not in {'auto', 'svg', 'matplotlib'}:
        raise ToolError("engine must be 'auto', 'svg', or 'matplotlib'.")
    if chosen == 'auto':
        chart_type = str(spec.get('type') or 'horizontal-bar').strip()
        if chart_type in _SVG_ONLY_TYPES:
            chosen = 'svg'
        elif (
            chart_type in _MPL_ONLY_TYPES
            or isinstance(spec.get('dataText'), str)
            or isinstance(spec.get('valueColumns'), list)
        ):
            chosen = 'matplotlib'
        else:
            chosen = 'svg'
    if chosen == 'matplotlib':
        return create_matplotlib_plot(spec)
    try:
        svg_spec = studio_plot_parser.convert_to_svg_spec(spec)
    except studio_plot_parser.PlotSpecError as exc:
        raise ToolError(str(exc)) from exc
    return {'status': 'ok', 'engine': 'svg', **bridge('chart', spec=svg_spec)}

@server.tool()
def create_post_component(name: str, layers: list[dict]) -> dict:
    """Create and save a reusable custom component from editable layer specs.

    Returns normalized layers ready to append to a post's project.layers.
    A preview is on a 1200x1200 canvas. Component artwork remains editable;
    this tool performs no AI bitmap generation or publication.
    """
    if not name.strip() or len(name)>120:
        raise ToolError('Component name must contain 1 to 120 characters')
    if len(json.dumps(layers))>16000000:
        raise ToolError('Component exceeds 16 MB')
    try:
        result=bridge('component',name=name,layers=studio_3d.insert(OUTPUT,studio_atmosphere.insert(OUTPUT,studio_mcp_pro.insert_pictures(layers))))
    except studio_3d.Studio3DError as exc:
        raise ToolError(str(exc)) from exc
    component_id=uuid.uuid4().hex
    folder=OUTPUT / 'components' / component_id
    folder.mkdir(parents=True)
    # Keep the reusable response compact by using known asset references.
    compact=json.loads(json.dumps(result['project']['layers']))
    for original, normalized in zip(layers,compact):
        if original.get('src','').startswith(('studio-asset:',studio_3d.REF,studio_atmosphere.REF)):
            normalized['src']=original['src']
            normalized.pop('atmosphere',None)
            normalized.pop('model3d',None)
    component={'id':component_id,'name':name,'layers':compact}
    (folder/'component.json').write_text(json.dumps(component,ensure_ascii=False),encoding='utf-8')
    (folder/'preview.svg').write_text(result['svg'],encoding='utf-8')
    return dict(component, file=str(folder/'component.json'),preview=str(folder/'preview.svg'),
                warnings=result['warnings'],visual_review='NOT_RUN')

@server.tool()
def list_post_components() -> list[dict]:
    """List saved custom components for reuse in later posts."""
    items=[]
    for file in sorted((OUTPUT/'components').glob('*/component.json')):
        component=json.loads(file.read_text(encoding='utf-8'))
        items.append({'id':component['id'],'name':component['name']})
    return items

@server.tool()
def get_post_component(component_id: str) -> dict:
    """Retrieve saved editable layers. Assign new layer IDs when inserting twice."""
    if not re.fullmatch(r'[0-9a-f]{32}',component_id):
        raise ToolError('Invalid component ID')
    file=OUTPUT/'components'/component_id/'component.json'
    if not file.is_file():
        raise ToolError('Component not found')
    return json.loads(file.read_text(encoding='utf-8'))

def _draw(project):
    """Validate a project and draw it. Returns the render result and the pictures, or None if no browser could draw them."""
    try:
        project = studio_mcp_pro.expand(project, OUTPUT) if isinstance(project, dict) and isinstance(project.get('layers'), list) else project
    except studio_3d.Studio3DError as exc:
        raise ToolError(str(exc)) from exc
    result = bridge('render', project=project)
    try:
        drawn = studio_3d.draw_post(result['project'])
    except studio_3d.Studio3DError as exc:
        result['warnings'].append('No PNG was made: ' + str(exc))
        return result, None
    result['svg'] = drawn['svg']
    if drawn['unfinished']:
        result['warnings'].append('Some tilted layers could not be drawn in 3D and are shown flat.')
    return result, drawn


def _object_reply(record, preview):
    """What every 3D tool answers: facts and a ready layer, then the picture."""
    facts = {'object_id': record['id'], 'layer': studio_3d.layer(record), 'settings': studio_3d.settings(record),
             'next': 'Look at the picture. To adjust it call create_3d_object with based_on=object_id and only the changed settings. '
                     'To use it, append layer to project.layers, then move it with x/y and resize it with w/h in the same proportion. '
                     'rotateX/rotateY (-85 to 85) on the layer turn it in real 3D.'}
    if record['info']:
        facts['model'] = record['info']
    if record['log']:
        facts['log'] = record['log']
    return [json.dumps(facts, ensure_ascii=False), Image(data=preview, format='jpeg')]


def _make_3d(**job):
    try:
        params = job['params']
        if isinstance(params.get('picture'), str) and params['picture']:
            asset = params['picture']
            job['params'] = {**params, 'picture': bridge('asset', name=asset[13:]) if asset.startswith('studio-asset:') else studio_3d.picture_data(asset)}
        return _object_reply(*studio_3d.create(OUTPUT, **job))
    except studio_3d.Studio3DError as exc:
        raise ToolError(str(exc)) from exc


@server.tool()
def three_d_options() -> dict:
    """Read before making anything 3D: shapes, fonts, finishes, camera, lights, ready-made pieces and the three.js contract."""
    return studio_3d_options()


CODE_EXAMPLE = '''import * as THREE from 'three';
import { text3d, roundedBox } from 'studio';
export default async () => {
  const group = new THREE.Group();
  const gold = new THREE.MeshPhysicalMaterial({ color: '#f5b83d', metalness: 1, roughness: 0.25 });
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.2, 64), gold);
  coin.rotation.x = Math.PI / 2;
  const mark = await text3d('A', { size: 0.9, depth: 0.08, material: '#fff3cf' });
  mark.position.z = 0.14;
  group.add(coin, mark);
  return group;
};'''


def studio_3d_options():
    return {
        'ways': {
            'create_3d_object': 'Ready-made shapes, 3D text, the Doom logo, or a picture turned into a solid. No code.',
            'create_3d_model': 'Your own three.js code, for any object you can build.',
            'import_3d_model': 'A .glb, .gltf, .obj, .stl or .ply file made in Blender, CAD, trimesh or any other tool.',
        },
        'settings': {
            'shape': 'text | picture | logo | cube | ball | cylinder | cone | pyramid | ring | pill | gem | star | heart | arrow | bolt | check',
            'text': 'for shape text, up to 40 characters', 'font': 'space | poppins | black | impact | georgia | caveat | dancing',
            'picture': 'for shape picture: studio-asset:logo (or another Studio asset), the full path of a PNG/JPEG/WebP, or a data URL. Transparent backgrounds are cut out.',
            'depth': '0.02-1 thickness', 'round': '0-1 rounded edges',
            'color': '#RRGGBB', 'color2': 'optional #RRGGBB to blend into', 'side': 'optional #RRGGBB for the sides of text and flat shapes',
            'finish': 'matte | satin | glossy | metal | glass | glow. Your own models also have "original" (the default), which keeps their materials.',
            'camera': {'yaw': '-180..180 turn around the object', 'pitch': '-85..85 height', 'roll': '-180..180 lean',
                       'fov': '8..85 lens: 12 flat, 30 natural, 62 dramatic', 'zoom': '0.4..3'},
            'lights': {'main|fill|back': {'x': '-1..1 left to right', 'y': '-1..1 bottom to top', 'power': '0..6', 'color': '#RRGGBB'}},
            'reflections': '0-2', 'shadow': '0-1 shadow on the ground',
        },
        'views': {'front': {'yaw': 0, 'pitch': 0, 'fov': 30}, 'left': {'yaw': -35, 'pitch': 14, 'fov': 30}, 'right': {'yaw': 35, 'pitch': 14, 'fov': 30},
                  'above': {'yaw': -25, 'pitch': 50, 'fov': 30}, 'hero': {'yaw': -28, 'pitch': -18, 'fov': 62}, 'isometric': {'yaw': -45, 'pitch': 35, 'fov': 12}},
        'light_ideas': {
            'studio': {'main': {'x': -.5, 'y': .6, 'power': 2.1}, 'fill': {'x': .75, 'y': .1, 'power': .5}, 'back': {'x': .6, 'y': .55, 'power': 1.8, 'color': '#b9a6ff'}},
            'dramatic': {'main': {'x': -.85, 'y': .35, 'power': 4}, 'fill': {'x': .7, 'y': -.1, 'power': .05}, 'back': {'x': .8, 'y': .3, 'power': 3}},
            'neon': {'main': {'x': -.8, 'y': .2, 'power': 3.4, 'color': '#ff6a2b'}, 'fill': {'x': .85, 'y': -.1, 'power': 2.6, 'color': '#5b5bff'}, 'back': {'x': .1, 'y': .85, 'power': 3, 'color': '#ff4fd8'}}},
        'ready_made': {
            'how': "create_3d_object(settings={'preset': id, ...}). These bring their own camera and lights, so the other settings do not apply to them.",
            'hero-number': {'text': '70%', 'color': '#RRGGBB', 'sideColor': '#RRGGBB'}, 'arrow-up': {'direction': 'degrees', 'gradient': 'auroraViolet | candyChrome and others'},
            'arrow-down': {'direction': 'degrees', 'color': '#RRGGBB'}, 'transaction-stack': {'count': '1-10'}, 'loss-blocks': {'color': '#RRGGBB'},
            'diverging-bars': {'data': '[500, -2000]'}, 'ribbon': {'gradient': 'name', 'twist': '0-4'}, 'ring': {'color': '#RRGGBB'}, 'pill': {'color': '#RRGGBB'}, 'journal': {}, 'doom-bust': {'turn': '-0.8 to 0.8, looks left or right', 'nod': '-0.3 to 0.3', 'clap': '0-1, opens the clapper crown'}, 'doom-logo': {}},
        'three_js_code': {
            'contract': 'An ES module whose default export is a three.js Object3D, a list of them, or a (possibly async) function returning one. three.js r170.',
            'imports': ["import * as THREE from 'three'",
                        "import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'  (also ParametricGeometry, RoundedBoxGeometry, TextGeometry, math/MeshSurfaceSampler, math/ImprovedNoise, math/SimplexNoise, curves/CurveExtras, modifiers/TessellateModifier, modifiers/SimplifyModifier, utils/BufferGeometryUtils, loaders/SVGLoader)",
                        "import { text3d, roundedBox, svgShape, canvasTexture, gradientTexture } from 'studio'"],
            'studio_helpers': {'await text3d(text, {font, size, depth, bevel, material})': 'centred solid lettering', 'roundedBox(w, h, d, radius, material)': 'soft-edged box',
                               'svgShape(pathData, {height, depth, bevel, material})': 'solid from an SVG path', 'canvasTexture(width, height, ctx => {...})': 'a drawn label or screen',
                               "gradientTexture(['#from', '#to'])": 'texture for material.map'},
            'rules': ['Use MeshPhysicalMaterial, MeshStandardMaterial or MeshBasicMaterial. Custom shaders cannot be saved.',
                      'Leave out cameras, lights, renderers and floors: set camera, lights and shadow in settings instead. The model is centred, scaled and framed for you, and faces +z.',
                      'There is no network and no file access. Draw textures with canvasTexture.',
                      'Up to 400,000 triangles and 3,000 separate parts. Use 24 to 48 segments for round shapes.',
                      'It is a still object: animation is not kept.'],
            'example': CODE_EXAMPLE,
        },
        'post_layer': "Every tool returns a layer whose src is 'studio-3d:<object_id>'. It is short on purpose: the object is put in when the post is previewed or saved.",
    }


@server.tool(structured_output=False)
def create_3d_object(settings: dict, name: str = '3D object', based_on: str = '', size: float = 740, preview_background: str = '#f3f0eb') -> list:
    """Make a 3D object from ready-made shapes, text, the logo or a picture. Returns its layer and a picture of it.

    settings: see three_d_options, e.g. {"shape":"text","text":"70%","finish":"metal",
    "color":"#f5b83d","camera":{"yaw":-30,"pitch":12},"lights":{"main":{"x":-0.6,"y":0.5,"power":3}}}.
    For a ready-made piece: {"preset":"arrow-up","direction":20}.
    based_on: the object_id of an earlier object, including your own models. Pass only the settings
    that change; a new object is made and the earlier one is kept.
    size: how large the square view is on the poster, in canvas units (1200 wide by default).
    """
    if not isinstance(settings, dict):
        raise ToolError('settings must be an object')
    params, preset = dict(settings), settings.get('preset') or ''
    params.pop('preset', None)
    if based_on:
        try:
            old = studio_3d.load(OUTPUT, based_on)
        except studio_3d.Studio3DError as exc:
            raise ToolError(str(exc)) from exc
        if preset and preset != old['preset']:
            raise ToolError('based_on keeps the kind of object. Leave out preset, or leave out based_on.')
        preset = old['preset']
        params = studio_3d.merge({k: v for k, v in old['params'].items() if k != 'crop'}, params)
        if name == '3D object':
            name = old['name']
        if size == 740:
            size = old['size']
    preset = preset or 'made'
    if preset == 'device':
        raise ToolError('The device mockup is only available in the Studio.')
    if preset == 'made':
        _check_settings(params)
    return _make_3d(name=name, params=params, preset=preset, size=size, background=preview_background, made_from=f'object {based_on}' if based_on else 'settings')


_CHOICES = {'shape': 'text picture logo cube ball cylinder cone pyramid ring pill gem star heart arrow bolt check model'.split(),
            'font': 'space poppins black impact georgia caveat dancing'.split(), 'finish': 'matte satin glossy metal glass glow original'.split()}
_PARTS = {'camera': {'yaw', 'pitch', 'roll', 'fov', 'zoom'}, 'lights': {'main', 'fill', 'back'}}
_KNOWN = {'shape', 'text', 'font', 'depth', 'round', 'color', 'color2', 'side', 'finish', 'camera', 'lights', 'reflections', 'shadow', 'picture', 'model'}


def _check_settings(params):
    """Say what is wrong rather than quietly using a default, which an agent would not notice."""
    for key in params:
        if key not in _KNOWN:
            raise ToolError(f'Unknown setting "{key}". Use: {", ".join(sorted(_KNOWN - {"model"}))}')
    for key, allowed in _CHOICES.items():
        if key in params and params[key] not in allowed:
            raise ToolError(f'{key} must be one of: {", ".join(a for a in allowed if a != "model")}')
    for key, allowed in _PARTS.items():
        if key in params and (not isinstance(params[key], dict) or set(params[key]) - allowed):
            raise ToolError(f'{key} must be an object with: {", ".join(sorted(allowed))}')
    for side, light in params.get('lights', {}).items():
        if not isinstance(light, dict) or set(light) - {'x', 'y', 'power', 'color'}:
            raise ToolError(f'lights.{side} must be an object with: x, y, power, color')
    colours = {k: params.get(k) for k in ('color', 'color2', 'side')} | {f'lights.{k}.color': v.get('color') for k, v in params.get('lights', {}).items()}
    for key, value in colours.items():
        if value and not re.fullmatch(r'#[0-9a-fA-F]{6}', str(value)):
            raise ToolError(f'{key} must look like #ff914d')
    if params.get('shape') == 'model' and not params.get('model'):
        raise ToolError('Make your own model with create_3d_model or import_3d_model. To adjust one, pass its object_id as based_on.')


def _model_settings(settings):
    params = dict(settings or {})
    for key in ('shape', 'preset', 'model', 'picture'):
        params.pop(key, None)
    _check_settings(params)
    return params


@server.tool(structured_output=False)
def create_3d_model(code: str, name: str, settings: dict | None = None, size: float = 740, preview_background: str = '#f3f0eb') -> list:
    """Build any 3D object with your own three.js code. Returns its layer and a picture of it.

    code: an ES module that default-exports a three.js object or an async function returning one,
    e.g. "import * as THREE from 'three'; export default () => new THREE.Mesh(new
    THREE.TorusKnotGeometry(1, .3, 160, 24), new THREE.MeshPhysicalMaterial({color:'#8c5cff',
    roughness:.2}))". Read three_js_code in three_d_options for imports, helpers and rules.
    settings: camera, lights, reflections, shadow, and finish to replace your materials.
    The code runs once in a closed-off page without network or files. The finished shape is saved,
    so it stays editable and can be turned in the Studio. Errors name the line in your code.
    """
    return _make_3d(name=name, params=_model_settings(settings), size=size, background=preview_background, code=code, made_from='three.js code')


@server.tool(structured_output=False)
def import_3d_model(file: str, name: str, settings: dict | None = None, size: float = 740, preview_background: str = '#f3f0eb') -> list:
    """Use a 3D file made with any other tool. Returns its layer and a picture of it.

    file: full path of a .glb (best: keeps colours and textures), .gltf with everything inside,
    .obj, .stl or .ply file, up to 60 MB, without Draco, Meshopt or KTX2 compression.
    settings: camera, lights, reflections, shadow, and finish to replace its materials.
    Only use models you are allowed to use.
    """
    return _make_3d(name=name, params=_model_settings(settings), size=size, background=preview_background, file=file, made_from='file ' + Path(file).name)


@server.tool()
def list_3d_objects() -> list[dict]:
    """List saved 3D objects, newest first, for reuse in other posts."""
    return studio_3d.listing(OUTPUT)


@server.tool(structured_output=False)
def get_3d_object(object_id: str) -> list:
    """Get a saved 3D object: its layer, settings, picture and, if it was made with code, the code."""
    try:
        record = studio_3d.load(OUTPUT, object_id)
    except studio_3d.Studio3DError as exc:
        raise ToolError(str(exc)) from exc
    folder = studio_3d.folder(OUTPUT, object_id)
    reply = _object_reply(record, (folder / 'preview.jpg').read_bytes())
    source = folder / 'source.js'
    return reply[:1] + ([source.read_text(encoding='utf-8')] if source.is_file() else []) + reply[1:]


def _background_reply(record, pictures, notes, **more):
    """What every background tool answers: the settings and a ready layer, then the picture or pictures."""
    facts = {'background_id': record['id'], 'name': record['name'], 'layer': studio_atmosphere.layer(record), 'settings': record['params'], **({'notes': notes} if notes else {}), **more,
             'next': 'Look at the picture. Change it with update_artistic_background, sending only what changes. To use it, put layer first in project.layers.'}
    return [json.dumps(facts, ensure_ascii=False), *(Image(data=p, format='jpeg') for p in pictures)]


def _background(work):
    try:
        return work()
    except studio_3d.Studio3DError as exc:
        raise ToolError(str(exc)) from exc


@server.tool()
def list_artistic_background_presets() -> dict:
    """Read before making an artistic background: presets, every setting with its default and limits, and standard sizes.

    Artistic backgrounds (Chromatic Atmospheres) are grainy, photographic light: soft, saturated
    and dark, drawn by the Studio itself. No image service is used.
    """
    return _background(lambda: studio_atmosphere.catalogue(OUTPUT))


@server.tool(structured_output=False)
def create_artistic_background(settings: dict, name: str = '', width: int = 1080, height: int = 1350) -> list:
    """Make an editable artistic background. Returns its ID, settings, a ready layer and a picture.

    settings: {"preset": "solar-ember"} is enough. Add only what should differ, for example
    {"preset": "cobalt-midnight", "exposure": 1.1, "grain": {"shadow": 0.045}} or your own
    "palette" and "lights". See list_artistic_background_presets.
    width, height: the canvas it is for. Keep headlines over its dark, calm areas.
    """
    return _background(lambda: _background_reply(*studio_atmosphere.save(OUTPUT, settings, name, width=width, height=height)))


@server.tool(structured_output=False)
def update_artistic_background(background_id: str, changes: dict, name: str = '') -> list:
    """Change a background, keeping its ID. Send only what changes.

    One light or colour can be changed by its number: {"lights": {"0": {"x": 0.2}}, "palette": {"1": "#7650DD"}}.
    """
    def work():
        old = studio_atmosphere.load(OUTPUT, background_id)
        return _background_reply(*studio_atmosphere.save(OUTPUT, studio_atmosphere.merge(old['params'], changes), name, background_id, old['width'], old['height']))
    return _background(work)


@server.tool(structured_output=False)
def randomize_artistic_background(background_id: str, seed: int | None = None) -> list:
    """Make a new arrangement with the same colours, as a new background. The same seed always gives the same arrangement."""
    return _background(lambda: _background_reply(*studio_atmosphere.randomize(OUTPUT, background_id, uuid.uuid4().int % 1_000_000 if seed is None else seed)))


@server.tool(structured_output=False)
def animate_artistic_background(background_id: str, motion: dict, keyframes: list[dict] | None = None) -> list:
    """Set the slow movement of a background and see four moments of its loop. The loop has no seam.

    motion: {"duration": 12, "drift": 0.4, "breathe": 0.3, "rotate": 0.2, "flow": 0.4, "diffusion": 0.25,
    "intensity": 0.25, "morph": 0, "grain": 0.35}; send only what changes.
    keyframes: optional [{"at": 0.5, "set": {"exposure": 1.2, "lights.0.x": 0.3}}], at from 0 to 1.
    """
    def work():
        old = studio_atmosphere.load(OUTPUT, background_id)
        changes = {'motion': motion, **({'keyframes': keyframes} if keyframes is not None else {})}
        return _background_reply(*studio_atmosphere.save(OUTPUT, studio_atmosphere.merge(old['params'], changes), '', background_id, old['width'], old['height'], (0, .25, .5, .75)),
                                 moments=[0, .25, .5, .75])
    return _background(work)


@server.tool(structured_output=False)
def preview_artistic_background(background_id: str, width: int = 1080, height: int = 1350, moment: float = 0) -> list:
    """See a background at any shape and any moment of its loop (0 to 1), with its settings. Nothing is changed."""
    def work():
        record = {**studio_atmosphere.load(OUTPUT, background_id), 'width': width, 'height': height}
        made = studio_atmosphere._draw(record['params'], width, height, (moment,), size=900)
        return _background_reply(record, [studio_atmosphere.bytes_of(p) for p in made['pictures']], made['notes'])
    return _background(work)


@server.tool()
def save_background_preset(background_id: str, name: str) -> dict:
    """Keep a background's settings as a preset for later ones. Use the returned preset ID in create_artistic_background."""
    return _background(lambda: studio_atmosphere.save_preset(OUTPUT, background_id, name))


@server.tool()
def export_artistic_background(background_id: str, file_type: str = 'png', width: int = 1080, height: int = 1350, moment: float = 0, fps: int = 30) -> dict:
    """Write a finished file on this computer: png, jpeg or webp, or a seamless mp4 or webm loop without sound.

    Any size up to 3840, with the same composition and grain. Standard sizes: 1080x1080, 1080x1350,
    1080x1920, 1920x1080, 2160x3840, 3840x2160. A 4K loop can take many minutes.
    """
    return _background(lambda: studio_atmosphere.export(OUTPUT, background_id, file_type, width, height, moment, fps))


@server.tool(structured_output=False)
def preview_post(project: dict) -> list:
    """See the whole post as a picture before saving it. Nothing is saved or published.

    Check overlaps, spacing, cut-off text and how the 3D objects sit in the composition, then
    change the layers and look again.
    """
    result, drawn = _draw(project)
    if not drawn:
        raise ToolError(result['warnings'][-1])
    return [json.dumps({'warnings': result['warnings']}), Image(data=drawn['preview'], format='jpeg')]


@server.tool()
def create_post_draft(project: dict, caption: str) -> dict:
    """Validate and save an editable project, SVG and caption in a new local folder.

    Does not publish, message anyone, or claim visual/compliance approval.
    The draft appears in the Studio under Posts, in "Made by AI agents", where every
    layer stays editable, 3D objects included. Also writes a finished post.png.
    """
    if not caption.strip():
        raise ToolError('Caption must not be empty')
    if len(json.dumps(project)) > 16000000:
        raise ToolError('Project exceeds 16 MB')
    result, drawn = _draw(project)
    folder = OUTPUT / uuid.uuid4().hex
    folder.mkdir(parents=True)
    if drawn:
        (folder / 'post.png').write_bytes(drawn['png'])
    (folder / 'project.json').write_text(json.dumps(result['project'],ensure_ascii=False),encoding='utf-8')
    (folder / 'post.svg').write_text(result['svg'],encoding='utf-8')
    (folder / 'caption.txt').write_text(caption,encoding='utf-8')
    report={'status':'draft','name':result['project'].get('name') or 'Untitled post','visual_review':'NOT_RUN','factual_review':'NOT_RUN',
            'warnings':result['warnings'],'published':False,
            'files':{name:str(folder/name) for name in ('project.json','post.svg','caption.txt','post.png') if (folder/name).is_file()}}
    (folder / 'review.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    return report

studio_mcp_video.register(server)
studio_mcp_pro.register(server)

if __name__ == '__main__':
    server.run(transport='stdio')
