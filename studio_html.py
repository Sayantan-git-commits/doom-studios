"""HTML to a Studio film: reads a page (text or a folder), brings in what it loads from the web, and makes the video project.

The reading itself is libs/composition/from-hyperframes.js, the same code the editor's "Open an HTML folder" runs. Runs on the
computer of whoever asks (the agent's MCP server), so a hosted Studio never has to fetch anything a page names.
"""
from __future__ import annotations

import base64
import hashlib
import html as entities
import ipaddress
import json
import mimetypes
import re
import shutil
import socket
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable
from urllib.parse import unquote, urljoin, urlparse

ROOT = Path(__file__).resolve().parent
TEXT = {'.html', '.htm', '.js', '.mjs', '.css'}
MAX_TEXT, MAX_FILES, MAX_WEB, MAX_WEB_FILES = 3_000_000, 2000, 12_000_000, 120
# Where pages usually get libraries and fonts. Nothing else is fetched, and never an address on this network.
# The one exception: a web page shown in an <iframe> is opened in a clean Chrome and a picture of it is kept (photo_of).
HOSTS = {'cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.tailwindcss.com', 'code.jquery.com', 'd3js.org'}
OWN = re.compile(r'(^|/)(gsap(\.min)?\.js|CustomEase(\.min)?\.js|MotionPathPlugin(\.min)?\.js|three(\.module)?(\.min)?\.js)$|/three@?[\d.]*/|/three\.js/', re.I)  # the Studio has these
MIME = {'.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.gif': 'image/gif',
        '.avif': 'image/avif', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.csv': 'text/csv', '.txt': 'text/plain'}
AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'


class HtmlError(ValueError):
    """A mistake in the page, in words the person or agent can act on."""


class _SameHosts(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, newurl) if _allowed(newurl) else None


def _allowed(url: str) -> bool:
    at = urlparse(url)
    return at.scheme == 'https' and at.hostname in HOSTS and at.port in (None, 443)


def _get(url: str) -> bytes:
    try:
        with urllib.request.build_opener(_SameHosts).open(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=30) as reply:
            data = reply.read(MAX_WEB + 1)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise HtmlError(f'{url} could not be fetched ({getattr(exc, "reason", exc)}). Put the file in the project folder instead.') from None
    if len(data) > MAX_WEB:
        raise HtmlError(f'{url} is too big. Put a smaller file in the project folder.')
    return data


def _public(host: str | None) -> bool:
    """Whether every address of this name is on the open internet, and not on this computer or its network."""
    try:
        return bool(host) and all(ipaddress.ip_address(a[4][0].split('%')[0]).is_global for a in socket.getaddrinfo(host, 443))
    except (OSError, ValueError):
        return False


def photo_of(url: str, width: int, height: int) -> bytes:
    """A picture of a page on the web, as a visitor without an account sees it."""
    at = urlparse(url)
    if at.scheme != 'https' or not _public(at.hostname):
        raise HtmlError(f'The page {url} in an <iframe> cannot be shown: it has to be an https page on the open web, or a file in the project folder.')
    got: dict[str, Any] = {}

    def run() -> None:
        from playwright.sync_api import sync_playwright
        known: dict[str, bool] = {}

        def check(route) -> None:
            ask = urlparse(route.request.url)
            if ask.scheme in ('http', 'https', 'ws', 'wss') and ask.hostname not in known:
                known[ask.hostname] = _public(ask.hostname)
            route.continue_() if ask.scheme in ('data', 'blob') or known.get(ask.hostname) else route.abort()
        try:
            with sync_playwright() as play:
                for channel in ('chrome', 'msedge', None):
                    try:
                        browser = play.chromium.launch(headless=True, **({'channel': channel} if channel else {}))
                        break
                    except Exception:
                        if channel is None:
                            raise
                try:
                    page = browser.new_page(viewport={'width': width, 'height': height}, device_scale_factor=2)
                    answers: list[Any] = []
                    page.route('**/*', check)
                    page.on('response', lambda answer: answers.append(answer))
                    page.goto(url, wait_until='load', timeout=25000)
                    page.wait_for_timeout(1000)
                    for a in answers:  # a redirect may have led somewhere else than the name said
                        where = a.server_addr()
                        if where and not ipaddress.ip_address(where['ipAddress'].strip('[]')).is_global:
                            raise HtmlError(f'The page {url} leads to an address on this network, so it was not used.')
                    got['jpg'] = page.screenshot(type='jpeg', quality=90)
                finally:
                    browser.close()
        except HtmlError as exc:
            got['error'] = str(exc)
        except Exception as exc:
            got['error'] = f'No picture could be taken of {url} ({str(exc).splitlines()[0][:120]}).'
    worker = threading.Thread(target=run, daemon=True)  # its own thread: the caller may be inside an event loop
    worker.start()
    worker.join(60)
    if 'jpg' not in got:
        raise HtmlError(got.get('error') or f'{url} took too long to open.')
    return got['jpg']


class Project:
    """The files of one page: text as text, everything else by where its bytes are."""

    def __init__(self, html: str = '', folder: str = '', page: str = 'index.html'):
        self.text: dict[str, str] = {}
        self.bytes: dict[str, Path | bytes] = {}
        self.notes: list[str] = []
        self.name = 'HTML film'
        if folder:
            base = Path(folder).expanduser().resolve()
            if not base.is_dir():
                raise HtmlError(f'There is no folder at {folder}')
            self.name = base.name
            for path in sorted(base.rglob('*')):
                at = path.relative_to(base).as_posix()
                if any(p.startswith('.') or p == 'node_modules' for p in at.split('/')) or path.is_symlink() or not path.is_file():
                    continue
                if len(self.text) + len(self.bytes) >= MAX_FILES:
                    raise HtmlError(f'That folder has more than {MAX_FILES} files. Give the folder of the page only.')
                if path.suffix.lower() in TEXT and path.stat().st_size < MAX_TEXT:
                    self.text[at] = path.read_text(encoding='utf-8-sig', errors='replace')
                else:
                    self.bytes[at] = path
            if not html:
                if page not in self.text:
                    raise HtmlError(f'There is no {page} in that folder.')
                html = self.text[page]
        if not html.strip():
            raise HtmlError('Give html (the page as text) or folder (a folder with index.html).')
        self.text['index.html'] = html
        self._web()

    # ---- what the page loads from the web
    def _web(self) -> None:
        words = set(''.join(t for n, t in self.text.items() if n.endswith(('.html', '.htm', '.js', '.mjs'))))
        taken: dict[str, str] = {}

        def take(url: str, kind: str) -> str | None:
            url = url.replace('&amp;', '&')
            url = 'https:' + url if url.startswith('//') else url
            if url in taken:
                return taken[url]
            if OWN.search(urlparse(url).path) and kind == 'js':
                return None
            if not _allowed(url):
                self.notes.append(f'{url} was left out: pages may load files from {", ".join(sorted(HOSTS))} only. Put others in the project folder.')
                return None
            if len(taken) >= MAX_WEB_FILES:
                raise HtmlError('The page loads too many files from the web.')
            data = _get(url)
            end = {'js': '.js', 'css': '.css'}.get(kind) or Path(unquote(urlparse(url).path)).suffix.lower() or '.bin'
            stem = re.sub(r'[^\w-]+', '-', unquote(Path(urlparse(url).path).name).split('.')[0])[:30] or 'file'
            at = f'web/{hashlib.sha256(url.encode()).hexdigest()[:10]}-{stem}{end}'
            taken[url] = at
            if kind == 'css':
                self.text[at] = css(data.decode('utf-8', 'replace'), url)
            elif kind == 'js':
                self.text[at] = data.decode('utf-8', 'replace')
            else:
                self.bytes[at] = data
            return at

        def needed(rule: str) -> bool:
            """Google cuts a font into many files by letters. Only those with letters of this page are fetched."""
            found = re.search(r'unicode-range:\s*([^;}]+)', rule, re.I)
            if not found:
                return True
            spans = [(int(a.replace('?', '0'), 16), int((b or a).replace('?', 'F'), 16)) for a, b in re.findall(r'U\+([0-9A-F?]+)(?:-([0-9A-F]+))?', found[1], re.I)]
            return any(lo <= ord(c) <= hi for c in words for lo, hi in spans)

        def css(text: str, base: str = '') -> str:
            text = re.sub(r'@font-face\s*{[^}]*}', lambda m: m[0] if needed(m[0]) else '', text)

            def link(m: re.Match) -> str:
                raw = m[2].strip()
                url = urljoin(base, raw) if base else raw
                if raw.startswith(('data:', '#')) or not re.match(r'(https?:)?//', url):
                    return m[0]
                at = take(url, 'css' if m[1].startswith('@import') else 'file')
                return f'{m[1]}"{at}"{m[3]}' if at else m[0]
            text = re.sub(r'(@import\s+(?:url\()?\s*["\']?)((?:https?:)?//[^"\')\s;]+)(["\']?\s*\)?)', lambda m: (lambda at: f'@import url("{at}")' if at else m[0])(take(m[2], 'css')), text)
            return re.sub(r'(url\()\s*["\']?([^"\')]+)["\']?\s*(\))', link, text)

        def inner(m: re.Match) -> str:
            """<iframe>: what is written in srcdoc becomes a file, a page on the web becomes a picture."""
            tag, name = m[0], f'in-page-{len(self.text)}.html'
            if not tag.lower().startswith('<iframe'):
                return tag
            doc = re.search(r'\ssrcdoc\s*=\s*("[^"]*"|\'[^\']*\')', tag, re.I)
            if doc:
                name = str(Path(page).with_name(name).as_posix())
                self.text[name] = entities.unescape(doc[1][1:-1])
                pages.append(name)
                return re.sub(r'\ssrc\s*=\s*("[^"]*"|\'[^\']*\')', '', tag.replace(doc[0], ''), flags=re.I)[:-1].rstrip('/') + f' src="{Path(name).name}">'
            src = re.search(r'\ssrc\s*=\s*["\']((?:https?:)?//[^"\']+)["\']', tag, re.I)
            if not src:
                return tag
            url = entities.unescape(src[1])
            url = 'https:' + url if url.startswith('//') else url
            size = [int(v[1]) if (v := re.search(rf'\s{k}\s*=\s*["\']?(\d+)["\']?(?=[\s>])', tag, re.I)) else d for k, d in (('width', 1280), ('height', 800))]
            stem = f'web/page-{hashlib.sha256(url.encode()).hexdigest()[:10]}'
            if stem + '.jpg' not in self.bytes:
                self.bytes[stem + '.jpg'] = photo_of(url, *(min(1920, max(200, v)) for v in size))
                self.text[stem + '.html'] = f'<body style="margin:0;background:#fff"><img src="{stem}.jpg" style="display:block;width:100%"></body>'
                self.notes.append(f'{url} is shown as a still picture.')
            return tag.replace(src[1], stem + '.html')

        pages = [n for n in self.text if not n.startswith('web/')]
        for name in pages:
            page = name
            if name.endswith(('.html', '.htm')) and '<iframe' in self.text[name].lower():
                self.text[name] = re.sub(r'<!--[\s\S]*?-->|<(?:script|style)\b[\s\S]*?</(?:script|style)>|<iframe\b(?:"[^"]*"|\'[^\']*\'|[^"\'>])*>', inner, self.text[name], flags=re.I)
            text = self.text[name]
            if name.endswith('.css'):
                self.text[name] = css(text)
            if not name.endswith(('.html', '.htm')):
                continue
            text = re.sub(r'(<script\b[^>]*?\ssrc\s*=\s*["\'])((?:https?:)?//[^"\']+)(["\'])', lambda m: f'{m[1]}{take(m[2], "js") or m[2]}{m[3]}', text, flags=re.I)

            def sheet(m: re.Match) -> str:
                tag, href = m[0], re.search(r'\shref\s*=\s*["\']((?:https?:)?//[^"\']+)["\']', m[0], re.I)
                if not href or not re.search(r'\brel\s*=\s*["\']?stylesheet', tag, re.I):
                    return tag
                at = take(href[1], 'css')
                return tag.replace(href[1], at) if at else ''
            text = re.sub(r'<link\b[^>]*>', sheet, text, flags=re.I)
            text = re.sub(r'(<style\b[^>]*>)([\s\S]*?)(</style>)', lambda m: m[1] + css(m[2]) + m[3], text, flags=re.I)
            text = re.sub(r'(<(?:img|source|video|audio|image)\b[^>]*?\s(?:src|href)\s*=\s*["\'])((?:https?:)?//[^"\']+)(["\'])', lambda m: f'{m[1]}{take(m[2], "file") or m[2]}{m[3]}', text, flags=re.I)
            self.text[name] = text

    # ---- the project
    def _ask(self, do: str, **more: Any) -> dict[str, Any]:
        node = shutil.which('node')
        if not node:
            raise HtmlError('Reading a page needs Node.js on this computer.')
        script = ("const H=require('./libs/composition/from-hyperframes.js');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const q=JSON.parse(s);"
                  "let r;try{r=H[q.do](q.files,q.with)}catch(e){r={error:e.message}}process.stdout.write(JSON.stringify(r))})")
        files = {**{n: None for n in self.bytes}, **self.text}
        done = subprocess.run([node, '-e', script], input=json.dumps({'do': do, 'files': files, 'with': more}), text=True, encoding='utf-8', capture_output=True, cwd=ROOT, timeout=60)
        got = json.loads(done.stdout) if done.returncode == 0 and done.stdout else {'error': 'The page could not be read.'}
        if 'error' in got:
            raise HtmlError(got['error'])
        return got

    def _read(self, at: str) -> bytes:
        held = self.bytes.get(at)
        return held if isinstance(held, bytes) else held.read_bytes() if held else self.text[at].encode()

    def convert(self, upload: Callable[[str, bytes], str], name: str = '', seconds: float = 0, width: int = 0, height: int = 0, fps: int = 30) -> tuple[dict[str, Any], list[str]]:
        """(project, notes). upload puts a picture, film or sound into the media library and gives its id."""
        size = {k: v for k, v in (('seconds', seconds), ('width', width), ('height', height)) if v}
        want = self._ask('needs', **size)
        mime = lambda p: MIME.get(Path(p).suffix.lower()) or mimetypes.guess_type(p)[0] or 'application/octet-stream'
        data = {p: f'data:{mime(p)};base64,{base64.b64encode(self._read(p)).decode()}' for p in want['data']}
        media = {p: upload(Path(p).name, self._read(p)) for p in want['media']}
        project = self._ask('convert', media=media, data=data, name=(name or self.name)[:80], fps=fps, **size)
        return project, list(dict.fromkeys(self.notes + project.pop('notes', [])))
