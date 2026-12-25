"""3D objects for agents: renders them in a closed-off browser page and keeps them for use in posts.

Agent code only ever runs inside that page. It is a throwaway browser with no network, no sign-ins
and no access to files: the page can load the Studio's own 3D library and nothing else. What comes
out is plain geometry and pictures, so opening the post later never runs the agent's code.
"""
import base64
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
ORIGIN = 'https://studio.local'  # never looked up: every request is answered below
SCRIPTS = ['styles-catalog.js', 'shapes.js', 'design-tools.js', 'studio-pro.js', 'core.js', 'vendor/polygon-clipping.umd.min.js', 'editor-ops.js',
           'studio-fonts.js', 'studio-solid.js', 'mockups.js']
STYLES = ['style.css', 'oled.css']
SERVED_FOLDERS = ('lib3d', 'fonts')
SERVED_TYPES = {'.js', '.css', '.ttf', '.otf', '.woff', '.woff2', '.webp', '.png', '.jpg'}
MODEL_TYPES = {'.glb', '.gltf', '.obj', '.stl', '.ply'}
PICTURE_TYPES = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'}
MAX_FILE = 60_000_000
REF = 'studio-3d:'
CSP = ("default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:")
PAGE = ('<!doctype html><meta charset="utf-8">'
        + ''.join(f'<link rel="stylesheet" href="/{name}">' for name in STYLES)
        + '<script type="importmap">' + json.dumps({'imports': {
            'three': '/lib3d/vendor/three/build/three.module.js',
            'three/addons/': '/lib3d/vendor/three/examples/jsm/',
            'studio': '/lib3d/agent-kit.js'}}) + '</script>'
        + ''.join(f'<script src="/{name}"></script>' for name in SCRIPTS)
        + '<script type="module" src="/lib3d/agent-page.js"></script>')


class Studio3DError(Exception):
    """Something an agent can read and fix."""


def _served(path: str):
    """The Studio file behind a request from the page, or None."""
    name = unquote(path).lstrip('/')
    file = (ROOT / name).resolve()
    if not file.is_relative_to(ROOT) or not file.is_file() or file.suffix.lower() not in SERVED_TYPES:
        return None
    relative = file.relative_to(ROOT)
    allowed = relative.as_posix() in SCRIPTS + STYLES or (len(relative.parts) > 1 and relative.parts[0] in SERVED_FOLDERS)
    return file if allowed else None


def _open_browser(playwright):
    options = dict(headless=True, chromium_sandbox=True, args=[
        '--host-resolver-rules=MAP * ~NOTFOUND',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--enable-unsafe-swiftshader'])
    problem = None
    for channel in ('chrome', 'msedge', None):
        try:
            return playwright.chromium.launch(channel=channel, **options) if channel else playwright.chromium.launch(**options)
        except Exception as exc:  # not installed: try the next one
            problem = exc
    raise Studio3DError('Google Chrome or Microsoft Edge is needed to draw 3D objects. ' + str(problem).splitlines()[0])


def _too_slow(timeout: float) -> str:
    return f'The 3D work did not finish within {timeout:.0f} seconds. Look for an endless loop, or use fewer or simpler shapes.'


def _run(job: dict, code: str | None, timeout: float) -> dict:
    try:
        from playwright.sync_api import Error, TimeoutError, sync_playwright
    except ImportError as exc:
        raise Studio3DError('3D tools need the "playwright" package: pip install -r requirements-mcp.txt') from exc

    missing = []

    def answer(route):
        url = urlparse(route.request.url)
        if f'{url.scheme}://{url.netloc}' != ORIGIN:
            return route.abort()
        if url.path == '/':
            return route.fulfill(body=PAGE, content_type='text/html; charset=utf-8', headers={'Content-Security-Policy': CSP})
        if url.path == '/agent-code.js' and code is not None:
            return route.fulfill(body=code, content_type='text/javascript; charset=utf-8')
        if url.path == '/frame' and job.get('frames_dir') and code is None:  # our own frames of a background loop
            number = int(re.fullmatch(r'n=(\d{1,5})', url.query).group(1))
            (Path(job['frames_dir']) / f'{number:05d}.jpg').write_bytes(route.request.post_data_buffer)
            return route.fulfill(status=204)
        file = _served(url.path)
        if not file:
            missing.append(url.path)
            return route.fulfill(status=404, body='Not available')
        kind = 'text/javascript' if file.suffix == '.js' else mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        route.fulfill(body=file.read_bytes(), content_type=kind)

    playwright = sync_playwright().start()  # not a context manager: closing would wait for a page stuck in a loop
    browser = _open_browser(playwright)
    context = browser.new_context(viewport={'width': 800, 'height': 800}, accept_downloads=False, service_workers='block')
    context.add_init_script('delete window.RTCPeerConnection;delete window.webkitRTCPeerConnection;')
    context.route('**/*', answer)
    page = context.new_page()
    log = []
    page.on('console', lambda m: log.append(m.text[:300]) if m.type in ('error', 'warning', 'log') and len(log) < 20 else None)
    page.on('pageerror', lambda e: log.append(str(e)[:300]))
    try:
        page.goto(ORIGIN + '/', wait_until='domcontentloaded', timeout=20_000)
        page.wait_for_function('window.jobReady', timeout=20_000)
        page.evaluate('job => window.startJob(job)', {k: v for k, v in job.items() if k != 'frames_dir'})
        page.wait_for_function('window.jobResult', timeout=timeout * 1000, polling=50)
        result = page.evaluate('window.jobResult')
        if job.get('kind') == 'poster-print' and 'value' in result:  # the page now holds every poster page as vector art
            size = result['value']
            pdf = page.pdf(width=f"{size['width']}px", height=f"{size['height']}px", print_background=True, prefer_css_page_size=True)
            result['value']['pdf'] = base64.b64encode(pdf).decode()
    except TimeoutError as exc:
        raise Studio3DError(_too_slow(timeout) + (' Log: ' + ' | '.join(log[-4:]) if log else '')) from exc
    except Error as exc:
        raise Studio3DError('The 3D page stopped: ' + str(exc).splitlines()[0]) from exc
    browser.close()
    playwright.stop()
    if 'error' in result:
        if 'Failed to fetch dynamically imported module' in result['error'] and missing:
            raise Studio3DError('An import is not available: ' + ', '.join(m.replace('/lib3d/vendor/three/examples/jsm/', 'three/addons/') for m in missing[:3]))
        where = f" ({result['where']})" if result.get('where') else ''
        raise Studio3DError(result['error'] + where)
    return dict(result['value'], log=log if code is not None else [])


def _check_syntax(code: str):
    """Name the line of a typing mistake, which the browser does not."""
    node = shutil.which('node')
    if not node:
        return
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / 'code.mjs'
        file.write_text(code, encoding='utf-8')
        try:
            done = subprocess.run([node, '--check', str(file)], capture_output=True, text=True, encoding='utf-8', timeout=15)
        except subprocess.TimeoutExpired:
            return
    if done.returncode:
        line = re.search(r'code\.mjs:(\d+)', done.stderr)
        problem = re.search(r'^SyntaxError: .*$', done.stderr, re.M)
        raise Studio3DError((problem.group(0) if problem else 'SyntaxError') + (f' (your code, line {line.group(1)})' if line else ''))


def run(job: dict, code: str | None = None, timeout: float = 30) -> dict:
    """Do one job in a fresh browser, in a process of its own so that runaway code can always be stopped."""
    if code is not None:
        _check_syntax(code)
    worker = subprocess.Popen([sys.executable, str(Path(__file__).resolve())], cwd=ROOT, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        out, _ = worker.communicate(json.dumps({'job': job, 'code': code, 'timeout': timeout}).encode(), timeout=timeout + 10)
    except subprocess.TimeoutExpired as exc:
        worker.kill()
        worker.communicate()
        raise Studio3DError(_too_slow(timeout)) from exc
    try:
        result = json.loads(out)
    except ValueError as exc:
        raise Studio3DError('3D rendering failed to start.') from exc
    if 'error' in result:
        raise Studio3DError(result['error'])
    return result['value']


def _work():
    asked = json.loads(sys.stdin.buffer.read())
    try:
        result = {'value': _run(asked['job'], asked['code'], asked['timeout'])}
    except Studio3DError as exc:
        result = {'error': str(exc)}
    except Exception as exc:
        result = {'error': '3D rendering failed: ' + str(exc).splitlines()[0][:300]}
    sys.stdout.buffer.write(json.dumps(result).encode())
    sys.stdout.flush()
    os._exit(0)  # a page stuck in a loop must not keep this process waiting; the browser closes with it


def merge(base: dict, changes: dict) -> dict:
    """Changes on top of earlier settings, so an agent can adjust just one light."""
    out = dict(base)
    for key, value in changes.items():
        out[key] = merge(out[key], value) if isinstance(value, dict) and isinstance(out.get(key), dict) else value
    return out


def _local_file(path: str, types) -> Path:
    file = Path(path).expanduser()
    if not file.is_absolute():
        raise Studio3DError('Give the full path of the file.')
    if file.suffix.lower() not in types:
        raise Studio3DError('Use one of these file types: ' + ', '.join(sorted(types)))
    if not file.is_file():
        raise Studio3DError(f'File not found: {file}')
    if file.stat().st_size > MAX_FILE:
        raise Studio3DError(f'The file is larger than {MAX_FILE // 1_000_000} MB.')
    return file


def picture_data(value: str) -> str:
    """A data URL for a picture given as a data URL or a local file."""
    if re.fullmatch(r'data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+', value):
        return value
    if value.startswith('data:'):
        raise Studio3DError('Pictures must be PNG, JPEG or WebP.')
    file = _local_file(value, PICTURE_TYPES)
    return f'data:{PICTURE_TYPES[file.suffix.lower()]};base64,' + base64.b64encode(file.read_bytes()).decode()


# ---------------------------------------------------------------- saved objects
def folder(output: Path, object_id: str) -> Path:
    if not re.fullmatch(r'[0-9a-f]{32}', str(object_id)):
        raise Studio3DError('Invalid 3D object ID')
    return output / '3d' / object_id


def load(output: Path, object_id: str) -> dict:
    file = folder(output, object_id) / 'object.json'
    if not file.is_file():
        raise Studio3DError('3D object not found: ' + object_id)
    return json.loads(file.read_text(encoding='utf-8'))


def listing(output: Path) -> list[dict]:
    files = sorted((output / '3d').glob('*/object.json'), key=lambda f: f.stat().st_mtime, reverse=True)
    items = [json.loads(f.read_text(encoding='utf-8')) for f in files[:200]]
    return [{'object_id': i['id'], 'name': i['name'], 'made_from': i['made_from'], 'w': i['w'], 'h': i['h']} for i in items]


def create(output: Path, name: str, params: dict, preset: str = 'made', size: float = 740, background: str = '#f3f0eb',
           file: str | None = None, code: str | None = None, made_from: str = '') -> tuple[dict, bytes]:
    """Make, draw and save an object. Returns its record and a preview picture (JPEG)."""
    if not name.strip() or len(name) > 120:
        raise Studio3DError('The name must contain 1 to 120 characters')
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', background):
        raise Studio3DError('preview_background must look like #f3f0eb')
    if not 60 <= size <= 2400:
        raise Studio3DError('size must be between 60 and 2400')
    if code is not None and not 1 <= len(code) <= 200_000:
        raise Studio3DError('The code must contain 1 to 200,000 characters')
    job = {'kind': 'make', 'params': params, 'preset': preset, 'frame': size, 'back': background, 'code': code is not None}
    if file:
        source = _local_file(file, MODEL_TYPES)
        job['file'] = {'type': source.suffix.lower(), 'data': base64.b64encode(source.read_bytes()).decode()}
    made = run(job, code=code)
    record = {'id': uuid.uuid4().hex, 'name': name.strip(), 'preset': preset, 'made_from': made_from, 'size': size,
              'params': made['params'], 'w': made['w'], 'h': made['h'], 'src': made['src'], 'info': made['info'], 'log': made['log']}
    place = folder(output, record['id'])
    place.mkdir(parents=True)
    preview = base64.b64decode(made['preview'].split(',', 1)[1])
    (place / 'preview.jpg').write_bytes(preview)
    if code is not None:
        (place / 'source.js').write_text(code, encoding='utf-8')
    (place / 'object.json').write_text(json.dumps(record, ensure_ascii=False), encoding='utf-8')
    return record, preview


def settings(record: dict) -> dict:
    """The adjustable settings, without the long model and picture data."""
    return {k: v for k, v in record['params'].items() if k not in ('model', 'picture', 'crop')}


def layer(record: dict, canvas: int = 1200) -> dict:
    """A short layer for a project. The object itself is put in when the post is saved."""
    return {'id': 'obj3d-' + uuid.uuid4().hex[:10], 'type': 'image', 'name': '3D · ' + record['name'], 'src': REF + record['id'],
            'x': round((canvas - record['w']) / 2), 'y': round((canvas - record['h']) / 2), 'w': record['w'], 'h': record['h'],
            'rotation': 0, 'opacity': 1, 'color': '#0e2146'}


def quick_hash(value: str) -> str:
    """The same short hash as quickHash() in core.js. It ties a 3D object to its picture."""
    def base36(n):
        out = ''
        while True:
            n, r = divmod(n, 36)
            out = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + out
            if not n:
                return out
    h = 2166136261
    for i in range(0, len(value), max(1, len(value) // 1500)):
        h = ((h ^ ord(value[i])) * 16777619) & 0xFFFFFFFF
    return base36(len(value)) + base36(h)


def insert(output: Path, layers: list) -> list:
    """Copies of the layers with every studio-3d: reference replaced by the object itself."""
    out = []
    for item in layers:
        if isinstance(item, dict) and isinstance(item.get('src'), str) and item['src'].startswith(REF):
            record = load(output, item['src'][len(REF):])
            item = {**item, 'src': record['src'], 'model3d': {'preset': record['preset'], 'params': record['params'], 'of': quick_hash(record['src'])}}
            item.pop('tilt3d', None)
        out.append(item)
    return out


def draw_post(project: dict, width: int = 900) -> dict:
    """Draw a validated project as the Studio would. Adds the tilted 3D pictures to it and returns svg, png and preview bytes."""
    done = run({'kind': 'poster', 'project': project, 'width': width}, timeout=50)
    for item in project['layers']:
        if item['id'] in done['tilts']:
            item.update({k: v for k, v in done['tilts'][item['id']].items() if v is not None})
    decode = lambda url: base64.b64decode(url.split(',', 1)[1])  # noqa: E731
    return {'svg': done['svg'], 'png': decode(done['png']), 'preview': decode(done['preview']), 'unfinished': done['unfinished']}


if __name__ == '__main__':
    _work()
