"""Draws a video project without anyone at the screen: the Studio's own editor page, opened in a hidden browser.

So what an agent gets through the API is exactly what a person gets with Export. The page can reach this Studio
and nothing else. One render at a time; more wait in line.
"""
from __future__ import annotations

import base64
import json
import re
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import studio_video as video
from studio_video import VideoError

ROOT = Path(__file__).resolve().parent
MAX_WAITING = 8
LIMIT = {'render': 3 * 3600, 'edit': 1800, 'check': 900, 'scene': 120, 'still': 180, 'catalog': 60, 'template': 60}
SOURCES = ('libs/composition/manifest.js', 'video-pro.js', 'video-cuts.js', 'video-transitions.js', 'video-fx.js', 'video-project.js', 'video-text.js', 'video-text-designs.js', 'lib3d/studio3d.js')
_jobs: dict[str, dict[str, Any]] = {}
_lock = threading.Lock()
_turn = threading.Lock()
_catalog: tuple[float, dict[str, Any]] | None = None


def _check(project: Any) -> dict[str, Any]:
    if not isinstance(project, dict) or not isinstance(project.get('clips'), list) or not project['clips']:
        raise VideoError('Send a video project with at least one clip.')
    if len(project['clips']) > video.MAX_CLIPS:
        raise VideoError(f'Use at most {video.MAX_CLIPS} clips.')
    return project


def _browse(job: dict[str, Any], tell=lambda _: None) -> Any:
    """Run the worker and pass its progress on."""
    worker = subprocess.Popen([sys.executable, str(Path(__file__).resolve())], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
    stop = threading.Timer(LIMIT[job['kind']], worker.kill)
    stop.start()
    try:
        worker.stdin.write(json.dumps(job))
        worker.stdin.close()
        for line in worker.stdout:
            said = json.loads(line)
            if 'error' in said:
                raise VideoError(said['error'])
            if 'value' in said:
                return said['value']
            tell(said)
        raise VideoError('The renderer stopped before it was finished.')
    finally:
        stop.cancel()
        worker.stdout.close()
        try:
            worker.wait(10)
        except subprocess.TimeoutExpired:
            worker.kill()


def still(project: Any, at: Any, base: str, token: str = '') -> bytes:
    """One frame of a project as a JPEG."""
    at = video._num(at, 0, video.MAX_DURATION, 0, 'Time')
    with _turn:
        picture = _browse({'kind': 'still', 'project': _check(project), 'at': at, 'base': base, 'token': token})
    return base64.b64decode(picture.partition(',')[2])


def edit(project: Any, steps: Any, base: str, token: str = '') -> dict[str, Any]:
    """Run clipping tools on a project: {project, notes, seconds}."""
    if not isinstance(steps, list) or not 1 <= len(steps) <= 50 or not all(isinstance(s, dict) and isinstance(s.get('op'), str) for s in steps):
        raise VideoError('Send "steps": a list of 1 to 50 edits, each with an "op".')
    with _turn:
        return _browse({'kind': 'edit', 'project': _check(project), 'steps': steps, 'base': base, 'token': token})


def check(project: Any, base: str, token: str = '') -> dict[str, Any]:
    """The film check: {ok, seconds, findings}."""
    with _turn:
        return _browse({'kind': 'check', 'project': _check(project), 'base': base, 'token': token})


def scene(name: Any, base: str, token: str = '') -> dict[str, Any]:
    """One ready scene as clips for a project, with its pictures and sounds in the media library."""
    if not isinstance(name, str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,79}', name):
        raise VideoError('Name a scene from the list of scenes.')
    with _turn:
        return _browse({'kind': 'scene', 'name': name, 'base': base, 'token': token})


def template(template_id: Any, texts: Any, shape: Any, base: str, token: str = '') -> dict[str, Any]:
    """A ready-made project from one of the video templates, made by the same code as the editor's Templates tab."""
    if not isinstance(template_id, str) or not template_id or len(template_id) > 80:
        raise VideoError('Name a template id from the list of templates.')
    if texts is not None and (not isinstance(texts, list) or len(texts) > 20 or not all(isinstance(t, str) and len(t) <= 300 for t in texts)):
        raise VideoError('texts is a list of at most 20 lines, in the order the template shows them.')
    if (shape or 'reel') not in ('reel', 'portrait', 'square', 'landscape'):
        raise VideoError('Shape is reel, portrait, square or landscape.')
    with _turn:
        return _browse({'kind': 'template', 'id': template_id, 'opts': {'texts': texts or [], 'canvas': shape or 'reel'}, 'base': base, 'token': token})


RENDER_SIZES = ('as-made', 'draft', '4k')


def start(project: Any, base: str, token: str = '', owner: str = '', size: Any = 'as-made', speed: Any = 'normal') -> dict[str, Any]:
    _check(project)
    if (size or 'as-made') not in RENDER_SIZES:
        raise VideoError('Size is as-made, draft (half size, quick) or 4k.')
    if (speed or 'normal') not in video.EXPORT_SPEEDS:
        raise VideoError('Speed is fast, normal or best.')
    with _lock:
        if sum(j['status'] in ('waiting', 'running') for j in _jobs.values()) >= MAX_WAITING:
            raise VideoError('Too many videos are waiting already. Try again when one is finished.')
        job = {'id': uuid.uuid4().hex[:12], 'status': 'waiting', 'progress': 0.0, 'step': 'Waiting', 'file': None, 'error': None,
               'owner': owner, 'asked': time.time()}
        for old in [k for k, j in _jobs.items() if j['status'] in ('done', 'error') and time.time() - j['asked'] > 86400]:
            del _jobs[old]
        _jobs[job['id']] = job
    threading.Thread(target=_render, args=(job, project, base, token, {'size': size or 'as-made', 'speed': speed or ''}), daemon=True).start()
    return status(job['id'], owner)


def _render(job: dict[str, Any], project: dict[str, Any], base: str, token: str, opts: dict[str, Any] | None = None) -> None:
    try:
        with _turn:
            job.update(status='running', step='Opening the editor')
            done = _browse({'kind': 'render', 'project': project, 'opts': opts or {}, 'base': base, 'token': token},
                           lambda said: job.update(step=said['step'], progress=round(min(0.99, max(0.0, said['progress'])), 3)))
        video.keep_project(done['file'], done['project'])
        job.update(progress=1.0, step='Done', file=done['file'], size=done['size'], seconds=done['seconds'], credits=done['credits'], status='done')
    except Exception as exc:
        if not isinstance(exc, VideoError):
            print(f'Video render crashed: {exc!r}', flush=True)
        job.update(status='error', error=str(exc) if isinstance(exc, VideoError) else 'The video could not be made.')


def status(job_id: Any, owner: str = '') -> dict[str, Any]:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job['owner'] != owner:
            raise VideoError('Unknown video job.')
        out = {k: v for k, v in job.items() if k not in ('owner', 'asked')}
    if out['status'] == 'done':
        out['url'] = '/api/video/download/' + out['file']
    return out


def catalog(base: str, token: str = '') -> dict[str, Any]:
    """Every effect by id, read from the editor itself so this list is never out of date."""
    global _catalog
    stamp = max((ROOT / name).stat().st_mtime for name in SOURCES)
    if not _catalog or _catalog[0] != stamp:
        with _turn:
            _catalog = (stamp, _browse({'kind': 'catalog', 'base': base, 'token': token}))
    return _catalog[1]


START = """job => { window.out = null; window.step = { step: 'Getting ready', progress: 0 };
  const V = window.DoomVideo;
  const tell = (step, k) => { const was = window.step.progress; window.step = { step, progress: k == null ? was : step.startsWith('Encoding') ? .9 + .1 * k : .9 * k }; };
  (job.kind === 'still' ? V.still(job.project, job.at) : job.kind === 'catalog' ? V.catalog() : job.kind === 'edit' ? V.edit(job.project, job.steps) : job.kind === 'check' ? V.check(job.project, (s, p) => tell(s, p)) : job.kind === 'scene' ? V.scene(job.name) : job.kind === 'template' ? Promise.resolve().then(() => V.template(job.id, job.opts)) : V.renderProject(job.project, tell, job.opts || {}))
    .then(value => { window.out = { value }; }, e => { window.out = { error: String(e.message || e) }; }); }"""


def _work() -> None:
    job = json.loads(sys.stdin.buffer.read())

    def say(said: dict[str, Any]) -> None:
        print(json.dumps(said), flush=True)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return say({'error': 'Making videos through the API needs the "playwright" package: pip install -r requirements-mcp.txt'})
    with sync_playwright() as play:
        browser = None
        for channel in ('chrome', 'msedge', None):
            try:
                browser = play.chromium.launch(headless=True, **({'channel': channel} if channel else {}), args=[
                    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader',
                    '--force-color-profile=srgb'])
                break
            except Exception:  # not installed: try the next one
                continue
        if not browser:
            return say({'error': 'Google Chrome or Microsoft Edge is needed on the server to draw videos.'})
        page = browser.new_page(viewport={'width': 1400, 'height': 900})
        own = (job['base'] + '/', 'data:', 'blob:')
        static = (job['base'] + '/libs/', job['base'] + '/lib3d/', job['base'] + '/fonts/', 'data:', 'blob:')

        def route_request(route):
            request = route.request
            # Only the top-level editor performs signed API requests. A composition
            # receives its declared media as bytes, never via a frame navigation.
            if not request.url.startswith(own):
                return route.abort()
            if request.frame != page.main_frame:
                if request.is_navigation_request() or not request.url.startswith(static):
                    return route.abort()
            return route.continue_()

        page.route('**/*', route_request)
        if job['token']:  # the page signs in as whoever asked; pictures and videos too, which cannot carry a header of their own
            page.set_extra_http_headers({'Authorization': 'Bearer ' + job['token']})
            page.add_init_script(f"if (window === window.top) localStorage.setItem('doom_auth_token',{json.dumps(job['token'])})")
        page.goto(job['base'] + '/video.html', wait_until='load', timeout=60_000)
        page.wait_for_function('window.DoomVideo&&window.Doom3D', timeout=60_000)
        page.evaluate(START, job)
        said = None
        while not (out := page.evaluate('window.out')):
            now = page.evaluate('window.step')
            if now != said:
                said = now
                say(now)
            page.wait_for_timeout(300)
        say(out)
        browser.close()


if __name__ == '__main__':
    try:
        _work()
    except Exception as problem:
        print(json.dumps({'error': 'The hidden browser could not draw this: ' + str(problem).splitlines()[0][:200]}), flush=True)
