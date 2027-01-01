from __future__ import annotations

import io
import json
import base64
import shutil
import subprocess
import tempfile
import socket
import threading
import os
import re
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse, parse_qs
from http.cookies import CookieError, SimpleCookie
import secrets
from studio_db import db, ADMIN_EMAIL

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from rembg import new_session, remove
import background_inpaint
import image_import
import image_text
import image_repair
import studio_market_data
import studio_clips
import studio_paths
import studio_music
import studio_render
import install_fonts
import studio_video
import studio_voice
import studio_plot
import studio_plot_parser
import studio_pro_api

ROOT = Path(__file__).resolve().parent
HOST = os.environ.get('DOOM_STUDIO_HOST', '127.0.0.1')  # 0.0.0.0 in a container
PORT = int(os.environ.get('DOOM_STUDIO_PORT', '8770'))
MAX_BYTES = 25 * 1024 * 1024
MAX_PIXELS = 30_000_000
MODEL = "u2net"  # General-use model; avoid BRIA's non-commercial default.
_session = None
_session_lock = threading.Lock()


class StudioHTTPServer(ThreadingHTTPServer):
    request_queue_size = 128   # a page asks for dozens of files at once, and Windows refuses what does not fit the queue
    # On Windows SO_REUSEADDR can allow two listeners on the same port, routing
    # requests to an older Studio process unpredictably.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


_SVG_OPTIONS_CACHE = None
_SVG_OPTIONS_LOCK = threading.Lock()
DRAFTS = studio_paths.DRAFTS
# One sign-in for posters and videos. Pages send it as a header; the cookie is for pictures, videos and downloads, which
# cannot send one. Browsers share cookies between ports, so each Studio has a name of its own.
COOKIE = f'doom_studio_{PORT}'
SIGNED_IN_DAYS = 30
OPEN_API = {'/api/health', '/api/db/status', '/api/auth/login', '/api/auth/register', '/api/auth/logout', '/api/auth/me', '/api/brand/check'}
# What the sign-in page itself is made of. Every other file waits until someone has signed in.
OPEN_PAGES = {'index.html', 'video.html'}
# Pages for search engines: the address asked for, and the one that is named as the real one.
SEARCH_PAGES: dict[str, str] = {}
OPEN_TYPES = {'.js', '.css', '.ttf', '.woff', '.woff2', '.ico'}
# Files of the ready-made scenes. Their pages are read as text by the editor and never opened as pages of the Studio.
SCENE_TYPES = {'.json', '.html', '.mjs', '.jpg', '.jpeg', '.png', '.webp', '.svg', '.glb', '.hdr', '.bin', '.wav', '.mp3'}
PRIVATE_FOLDERS = {'__pycache__', 'node_modules', 'deploy', 'skills', 'data', 'mcp-output', 'qa', 'deliverables', 'video-media', 'video-exports', 'voices'}


def agent_drafts(limit=40):
    """Posts saved by AI agents through studio_mcp.py, newest first."""
    files = sorted(DRAFTS.glob('*/project.json'), key=lambda f: f.stat().st_mtime, reverse=True)
    items, seen = [], set()
    for file in files:
        if not re.fullmatch(r'[0-9a-f]{32}', file.parent.name):
            continue
        try:
            review = file.with_name('review.json')
            name = json.loads(review.read_text(encoding='utf-8')).get('name') if review.is_file() else None
            name = name or json.loads(file.read_text(encoding='utf-8')).get('name') or 'Untitled post'
        except (OSError, ValueError, AttributeError):
            continue
        if name in seen:  # an agent often saves a post several times: list its latest version
            continue
        seen.add(name)
        picture = next((p for p in ('post.png', 'post.svg') if file.with_name(p).is_file()), None)
        items.append({'id': file.parent.name, 'name': str(name)[:200], 'updated': round(file.stat().st_mtime * 1000), 'picture': picture})
        if len(items) == limit:
            break
    return items


WINDOWS_FONTS = {name.lower() for name in install_fonts.WINDOWS}
SAFE_STATIC_EXTENSIONS = {'.html', '.js', '.css', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ttf', '.woff', '.woff2', '.ico'}


def _svg_data_options() -> dict:
    global _SVG_OPTIONS_CACHE
    with _SVG_OPTIONS_LOCK:
        if _SVG_OPTIONS_CACHE is None:
            _SVG_OPTIONS_CACHE = _node_bridge('data-options')
        return _SVG_OPTIONS_CACHE


def _node_bridge(action: str, **kwargs) -> dict:
    """Invoke the Studio Node renderer bridge for native SVG tables/charts."""
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node.js is required on PATH for SVG chart rendering.')
    proc = subprocess.run(
        [node, str(ROOT / 'mcp-render.cjs')],
        input=json.dumps({'action': action, **kwargs}),
        text=True,
        encoding='utf-8',
        capture_output=True,
        cwd=ROOT,
        timeout=30,
    )
    if proc.returncode:
        raise ValueError((proc.stderr or '').strip()[:500] or 'Studio SVG chart engine rejected the input.')
    return json.loads(proc.stdout)


def get_session():
    global _session
    if _session is None:
        with _session_lock:
            if _session is None:
                print(f"Loading rembg model {MODEL}; first use downloads model weights.", flush=True)
                _session = new_session(MODEL)
                print("rembg model ready.", flush=True)
    return _session


_easyocr_reader = None
_easyocr_lock = threading.Lock()


def get_easyocr_reader():
    global _easyocr_reader
    if _easyocr_reader is None:
        with _easyocr_lock:
            if _easyocr_reader is None:
                try:
                    import easyocr
                    print("Loading EasyOCR multilingual model (bn, en)...", flush=True)
                    _easyocr_reader = easyocr.Reader(['bn', 'en'], gpu=False)
                    print("EasyOCR reader ready.", flush=True)
                except Exception as e:
                    print(f"EasyOCR initialization failed: {e}", flush=True)
                    _easyocr_reader = False
    return _easyocr_reader if _easyocr_reader is not False else None


_analyze_lock = threading.Lock()


def find_subject(pixels):
    """Where the main subject of a photo is."""
    cut = remove(Image.fromarray(pixels), session=get_session())
    return np.asarray(cut)[..., 3] > 100


def read_picture(image):
    """The words of a picture. When Windows reads nothing, or is not there, the slower many-language reader tries."""
    try:
        lines = image_text.read_text(image)
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        print(f'[StudioServer] Text reader: {error}', flush=True)
        lines = []
    if lines:
        return lines
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / 'image.png'
        image.save(path)
        return [{**line, 'angle': 0.0, 'rotation': 0, 'confidence': .5, 'readings': []} for line in run_multilingual_ocr(path)]


def run_multilingual_ocr(image_path: Path):
    reader = get_easyocr_reader()
    if not reader:
        return []
    try:
        import torch
        with Image.open(image_path) as img:
            orig_w, orig_h = img.size
            max_dim = 1200
            if max(orig_w, orig_h) > max_dim:
                scale = max_dim / max(orig_w, orig_h)
                ocr_w, ocr_h = int(orig_w * scale), int(orig_h * scale)
                thumb = img.resize((ocr_w, ocr_h), Image.Resampling.BILINEAR)
                buf = io.BytesIO()
                thumb.save(buf, format='PNG')
                ocr_input = buf.getvalue()
                scale_x, scale_y = orig_w / ocr_w, orig_h / ocr_h
            else:
                ocr_input = str(image_path)
                scale_x = scale_y = 1.0

        with torch.inference_mode():
            raw_results = reader.readtext(ocr_input)

        boxes = []
        for bbox, text, prob in raw_results:
            clean_text = str(text).strip()
            if not clean_text or prob < 0.15:
                continue
            xs = [pt[0] * scale_x for pt in bbox]
            ys = [pt[1] * scale_y for pt in bbox]
            boxes.append({
                'text': clean_text,
                'x': int(min(xs)),
                'y': int(min(ys)),
                'w': max(1, int(max(xs) - min(xs))),
                'h': max(1, int(max(ys) - min(ys)))
            })

        # Smart horizontal line merging: merges adjacent words on same line
        boxes.sort(key=lambda b: (b['y'], b['x']))
        merged = []
        for b in boxes:
            if not merged:
                merged.append(b)
                continue
            prev = merged[-1]
            same_line = abs(b['y'] - prev['y']) <= max(b['h'], prev['h']) * 0.45
            close_h = abs(b['h'] - prev['h']) <= max(b['h'], prev['h']) * 0.55
            horiz_gap = b['x'] - (prev['x'] + prev['w'])
            if same_line and close_h and (0 <= horiz_gap <= max(b['h'], prev['h']) * 1.8):
                prev['text'] += ' ' + b['text']
                prev['w'] = (b['x'] + b['w']) - prev['x']
                prev['h'] = max(prev['h'], b['h'])
                prev['y'] = min(prev['y'], b['y'])
            else:
                merged.append(b)
        return merged
    except Exception as e:
        print(f"Multilingual OCR processing error: {e}", flush=True)
        return []


# Public addresses this Studio is reached at behind a proxy, such as https://studio.example.com (comma-separated).
PUBLIC = [u.strip().rstrip('/') for u in os.environ.get('DOOM_STUDIO_ADDRESSES', '').split(',') if u.strip()]
for _u in PUBLIC:
    if not re.fullmatch(r'https?://[A-Za-z0-9.-]+(:\d+)?', _u):
        raise SystemExit(f'DOOM_STUDIO_ADDRESSES: "{_u}" is not an address such as https://studio.example.com')


class Handler(SimpleHTTPRequestHandler):
    ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"} | {u.split('://', 1)[1] for u in PUBLIC}
    ALLOWED_ORIGINS = {
        f"http://127.0.0.1:{PORT}",
        f"http://localhost:{PORT}",
        "null",
    } | set(PUBLIC)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _local_request(self) -> bool:
        host = self.headers.get("Host", "")
        if host not in self.ALLOWED_HOSTS:
            self.send_error(403, "Use the local Doom Studios address.")
            return False
        origin = self.headers.get("Origin")
        if origin and origin not in self.ALLOWED_ORIGINS:
            self.send_error(403, "Cross-origin requests are not allowed.")
            return False
        return True

    def _cors(self):
        origin = self.headers.get("Origin") if hasattr(self, "headers") and self.headers else None
        if origin in self.ALLOWED_ORIGINS:
            sent = [h.split(b":")[0].lower() for h in getattr(self, "_headers_buffer", [])]
            if b"access-control-allow-origin" not in sent:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Private-Network", "true")

    def end_headers(self):
        if hasattr(self, 'command') and self.command == 'GET':
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
            self.send_header('Pragma', 'no-cache')
            self.send_header('Expires', '0')
        self._cors()
        if getattr(self, '_cookie', None):
            self.send_header('Set-Cookie', self._cookie)
            self._cookie = None
        super().end_headers()

    def _extract_token(self) -> Optional[str]:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        try:
            kept = SimpleCookie(self.headers.get('Cookie', '')).get(COOKIE)
        except CookieError:
            return None
        return kept.value if kept else None

    def _user(self) -> Optional[dict]:
        """Who is asking, or None. An agent on this computer works as the Doom admin."""
        token = self._extract_token()
        if not token:
            return None
        key = studio_paths.agent_key()
        if key and secrets.compare_digest(token.encode(), key.encode()):
            return {'id': 0, 'email': ADMIN_EMAIL, 'name': 'Agent', 'role': 'admin', 'workspace': ADMIN_EMAIL, 'brand': None, 'agent': True}
        return db.verify_token(token)

    def _client(self) -> str:
        """Where a request comes from. Behind the proxy (public addresses are set) that is the last name the proxy wrote."""
        sent = self.headers.get('X-Forwarded-For', '') if PUBLIC else ''
        return sent.split(',')[-1].strip() or self.client_address[0]

    def _allowed(self, path: str) -> bool:
        """Everything behind /api/ needs a sign-in, except what signing in is made of."""
        if not path.startswith('/api/') or path in OPEN_API:
            return True
        if not self._local_request():
            return False
        self.user = self._user()
        if self.user:
            return True
        if self.command == 'POST':  # take in a little of what was sent, or the browser sees a broken line, not the answer
            try:
                left = min(int(self.headers.get('Content-Length', '0')), 8 * 1024 * 1024)
            except ValueError:
                left = 0
            while left > 0 and (part := self.rfile.read(min(left, 65536))):
                left -= len(part)
        self._error(401, 'Sign in to Doom Studios first.')
        return False

    def _remember(self, token: str):
        """The cookie half of the sign-in: out of reach for scripts and never sent along by other sites' forms."""
        secure = '; Secure' if self.headers.get('X-Forwarded-Proto', '').split(',')[0].strip() == 'https' else ''
        self._cookie = f'{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SIGNED_IN_DAYS * 86400 if token else 0}{secure}'

    def do_OPTIONS(self):
        if not self._local_request():
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self):
        """Pages ask this way whether a picture exists: the same rules as for getting it."""
        if urlparse(self.path).path.startswith('/api/'):
            self.send_error(405)
        elif self._local_request() and self._may_send_file():
            super().do_HEAD()

    def _search_file(self, path: str) -> bool:
        """What search engines read. The public address comes from DOOM_STUDIO_PUBLIC_URL; without it no address is invented."""
        site = os.environ.get('DOOM_STUDIO_PUBLIC_URL', '').strip().rstrip('/')
        if not re.fullmatch(r'https?://[A-Za-z0-9.-]+(:\d+)?', site):
            site = ''
        if path == '/robots.txt':
            kind, text = 'text/plain', 'User-agent: *\nDisallow: /api/\n' + (f'Sitemap: {site}/sitemap.xml\n' if site else '')
        elif path == '/sitemap.xml' and site:
            urls = ''.join(f'<url><loc>{site}{page}</loc></url>' for page in SEARCH_PAGES.values())
            kind, text = 'application/xml', f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>'
        elif path in SEARCH_PAGES or path.removesuffix('.html') in SEARCH_PAGES.values():
            page = SEARCH_PAGES.get(path) or path.removesuffix('.html')
            name = 'landing.html' if page == '/landing' else page[1:] + '.html'
            if not site:
                return False
            html = (ROOT / name).read_text(encoding='utf-8')
            html = html.replace('content="landing-og.jpg"', f'content="{site}/landing-og.jpg"')
            html = html.replace('</head>', f'<link rel="canonical" href="{site}{page}">\n<meta property="og:url" content="{site}{page}">\n</head>', 1)
            kind, text = 'text/html', html
        else:
            return False
        data = text.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', f'{kind}; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        return True

    def do_GET(self):
        parsed = urlparse(self.path)
        if not self._allowed(parsed.path):
            return
        if self._local_request() and self._search_file(parsed.path):
            return
        if parsed.path == '/api/db/status':
            if self._local_request():
                self._json({"status": "ok", "engine": db.engine, "database": "postgresql" if db.engine == "postgresql" else "sqlite"})
            return
        if parsed.path == '/api/auth/me':
            if not self._local_request():
                return
            user = self._user()
            if user:
                if not user.get('agent'):
                    self._remember(self._extract_token())
                self._json({
                    "status": "ok",
                    "user": user,
                    "brandAssets": db.get_brand_assets(user["workspace"]),
                    "project": db.get_project(user["workspace"]),
                    "dbEngine": db.engine
                })
            else:
                self._error(401, "Not authenticated")
            return
        if parsed.path == '/api/user/data':
            if not self._local_request():
                return
            user = self.user
            if user:
                self._json({
                    "status": "ok",
                    "brandAssets": db.get_brand_assets(user["workspace"]),
                    "project": db.get_project(user["workspace"]),
                    "dbEngine": db.engine
                })
            else:
                self._error(401, "Not authenticated")
            return
        if self.path == '/api/repair/status':
            if self._local_request():
                self._json(image_repair.status())
            return
        if parsed.path in {'/api/plot/options', '/api/charts/options'}:
            if self._local_request():
                options = studio_plot.get_plot_options()
                options['marketData'] = studio_market_data.get_market_options()
                try:
                    options['svg'] = _svg_data_options()
                except Exception as exc:
                    options['svgError'] = str(exc)
                self._json(options)
            return
        if parsed.path.startswith('/api/video/'):
            if self._local_request():
                self._video_get(parsed)
            return
        if parsed.path == '/api/market-data/options':
            if self._local_request():
                self._json(studio_market_data.get_market_options())
            return
        if parsed.path == "/api/health":
            if not self._local_request():
                return
            data = json.dumps({
                "status": "ok",
                "model": MODEL,
                "ready": _session is not None,
                "features": ['ai-repair', 'qwen-space', 'clean-analysis-v2', 'auth-pg', 'matplotlib-plot', 'svg-chart', 'data-table', 'market-data-live', 'smallcase-curves', 'video-editor', 'video-effects', 'video-render', 'voices', 'music'],
                "serverBuild": '20261204-plot-live-data',
            }).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return
        if not self._local_request():
            return
        if parsed.path.startswith('/api/agent-drafts') and self.user['role'] != 'admin':
            self._error(403, 'These drafts belong to the owner of this Studio.')
            return
        if parsed.path == '/api/agent-drafts':
            self._json({'status': 'ok', 'drafts': agent_drafts()})
            return
        draft = re.fullmatch(r'/api/agent-drafts/([0-9a-f]{32})/(project\.json|post\.png|post\.svg)', parsed.path)
        if draft:
            file = DRAFTS / draft[1] / draft[2]
            if file.is_file():
                self._send_file(file)
            else:
                self.send_error(404, 'Draft not found')
            return
        if parsed.path == '/auth-motion.webm' and (ROOT / 'auth-motion.webm').is_file():
            self._send_file(ROOT / 'auth-motion.webm')
            return
        if self._may_send_file():
            super().do_GET()

    def guess_type(self, path):
        folder = ROOT / 'scenes'
        return 'text/plain; charset=utf-8' if Path(path).suffix.lower() == '.html' and Path(path).resolve().is_relative_to(folder) else super().guess_type(path)

    def _may_send_file(self) -> bool:
        if urlparse(self.path).path == '/':
            self.path = '/index.html'
        # Judge the file that would really be sent: an address can spell one name in many ways.
        file = Path(self.translate_path(self.path)).resolve()
        parts = [part.lower() for part in file.relative_to(ROOT).parts] if file.is_relative_to(ROOT) else ['.outside']
        name, ext = (parts or ['.'])[-1], file.suffix.lower()
        private = any(part.startswith('.') or part in PRIVATE_FOLDERS for part in parts) or (studio_paths.DATA != ROOT and file.is_relative_to(studio_paths.DATA))
        # Fonts that belong to Windows may be used on the computer they came with, not handed out by a server.
        scene = parts[0] == 'scenes' and ext in SCENE_TYPES
        if private or not (ext in SAFE_STATIC_EXTENSIONS or scene) or name in WINDOWS_FONTS:
            self.send_error(403, 'Access to this file type is forbidden.')
            return False
        if not (ext in OPEN_TYPES or len(parts) == 1 and (name in OPEN_PAGES or name.startswith(('doom-mark', 'auth-', 'landing-')))) and not self._user():
            self._error(401, 'Sign in to Doom Studios first.')
            return False
        return True

    def do_POST(self):
        if not self._allowed(urlparse(self.path).path):
            return
        if self.path == '/api/auth/login':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length))
                email = body.get('email', '')
                password = body.get('password', '')
                res = db.login(email, password, brand=body.get('brand'), client=self._client())
                self._remember(res['token'])
                self._json({"status": "ok", **res})
            except ValueError as e:
                self._json({"error": str(e), "field": getattr(e, 'field', '')}, 401)
            except Exception as e:
                self._error(500, f"Login failed: {e}")
            return

        if self.path == '/api/auth/register':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length))
                email = body.get('email', '')
                password = body.get('password', '')
                name = body.get('name')
                if body.get('brand') is not None:
                    res = db.register_brand(email, password, name, body['brand'], body.get('profile'))
                else:
                    res = db.register(email, password, name)
                self._remember(res['token'])
                self._json({"status": "ok", **res})
            except ValueError as e:
                self._json({"error": str(e), "field": getattr(e, 'field', '')}, 400)
            except Exception as e:
                self._error(500, f"Registration failed: {e}")
            return

        if self.path == '/api/auth/logout':
            if not self._local_request():
                return
            token = self._extract_token()
            if not token:
                try:
                    length = int(self.headers.get('Content-Length', '0'))
                    if length > 0:
                        body = json.loads(self.rfile.read(length))
                        token = body.get('token')
                except Exception:
                    pass
            if token:
                db.logout(token)
            self._remember('')
            self._json({"status": "ok", "message": "Logged out"})
            return

        if self.path in {'/api/brand/check', '/api/brand/profile'}:
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 3 * 1024 * 1024:
                    self._error(413, 'Request is empty or too large.')
                    return
                body = json.loads(self.rfile.read(length))
                if self.path == '/api/brand/check':  # before the second step of the form
                    db.brands.check_name(body.get('brand'))
                    self._json({'status': 'ok'})
                    return
                user = self.user
                if not user['brand']:
                    self._error(401, 'Sign in as a brand to change its details.')
                    return
                brand = db.brands.save_profile(user['brand']['id'], body.get('profile'))
                self._json({'status': 'ok', 'brand': {k: brand[k] for k in ('id', 'name', 'profile')}})
            except ValueError as e:
                self._json({'error': str(e), 'field': getattr(e, 'field', '')}, 400)
            except Exception as e:
                print(f'Brand request failed: {e!r}', flush=True)
                self._error(500, 'The brand details could not be saved.')
            return

        if self.path == '/api/user/save':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length))
                token = body.get('token') or self._extract_token()
                user = db.verify_token(token) if token else None
                if not user:
                    self._error(401, "Authentication required to save progress.")
                    return
                email = user["workspace"]
                if "project" in body:
                    db.save_project(email, body["project"])
                    if body.get("createVersion"):
                        db.create_project_version(email, body["project"], body.get("versionLabel"))
                if "brandAssets" in body and isinstance(body["brandAssets"], list):
                    db.save_brand_assets(email, body["brandAssets"])
                saved_at = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
                self._json({"status": "ok", "dbEngine": db.engine, "email": user["email"], "savedAt": saved_at})
            except Exception as e:
                self._error(500, f"Save failed: {e}")
            return

        if self.path == '/api/user/versions':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length)) if length > 0 else {}
                token = body.get('token') or self._extract_token()
                user = db.verify_token(token) if token else None
                if not user:
                    self._error(401, "Authentication required.")
                    return
                versions = db.list_project_versions(user["workspace"])
                self._json({"versions": versions, "dbEngine": db.engine})
            except Exception as e:
                self._error(500, f"Failed to list versions: {e}")
            return

        if self.path == '/api/user/create-version':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length))
                token = body.get('token') or self._extract_token()
                user = db.verify_token(token) if token else None
                if not user:
                    self._error(401, "Authentication required.")
                    return
                project = body.get("project")
                label = body.get("label")
                v = db.create_project_version(user["workspace"], project, label)
                self._json({"status": "ok", "version": v, "dbEngine": db.engine})
            except Exception as e:
                self._error(500, f"Failed to create version: {e}")
            return

        if self.path == '/api/user/restore-version':
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                body = json.loads(self.rfile.read(length))
                token = body.get('token') or self._extract_token()
                user = db.verify_token(token) if token else None
                if not user:
                    self._error(401, "Authentication required.")
                    return
                version_id = int(body.get("versionId", 0))
                proj = db.get_project_version(user["workspace"], version_id)
                if proj is None:
                    self._error(404, "Version not found or does not belong to your account.")
                    return
                self._json({"status": "ok", "project": proj})
            except Exception as e:
                self._error(500, f"Failed to restore version: {e}")
            return
        if self.path in {'/api/repair', '/api/repair/config'}:
            if not self._local_request():
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                maximum = MAX_BYTES if self.path == '/api/repair' else 4096
                if length <= 0 or length > maximum:
                    self._error(413, 'Repair request is too large or empty.')
                    return
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise ValueError('Incomplete repair request.')
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError('Invalid repair request.')
                result = image_repair.configure(body) if self.path.endswith('/config') else image_repair.repair(body)
                self._json(result)
            except (ValueError, TypeError, UnicodeError) as exc:
                self._error(400, str(exc))
            except RuntimeError as exc:
                self._error(503, str(exc))
            except Exception:
                self._error(500, 'Studio could not complete the picture repair.')
            return
        post_path = urlparse(self.path).path
        if studio_pro_api.handles(post_path):
            if self._local_request():
                self._pro_post(post_path)
            return
        if post_path.startswith('/api/video/'):
            if self._local_request():
                self._video_post(urlparse(self.path))
            return
        if post_path == '/api/market-data/fetch':
            if not self._local_request():
                return
            ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if ctype and ctype != 'application/json':
                self._error(415, 'Content-Type must be application/json.')
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if length <= 0 or length > 64 * 1024:
                    self._error(413, 'Market data request is too large or empty.')
                    return
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise ValueError('Incomplete market data request.')
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError('Invalid market data request.')
                self._json(studio_market_data.fetch_market_data(body))
            except (studio_market_data.MarketDataError, ValueError, TypeError, UnicodeError) as exc:
                self._error(400, str(exc))
            except Exception:
                self._error(502, 'Could not fetch live market data.')
            return
        if post_path in {'/api/plot', '/api/plot/parse', '/api/chart/svg', '/api/table'}:
            if not self._local_request():
                return
            ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if ctype and ctype != 'application/json':
                self._error(415, 'Content-Type must be application/json.')
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if length <= 0 or length > 512 * 1024:
                    self._error(413, 'Plot request is too large or empty.')
                    return
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise ValueError('Incomplete plot request.')
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError('Invalid plot request.')
                if post_path == '/api/plot/parse':
                    result = studio_plot.inspect_data(body)
                elif post_path == '/api/table':
                    result = {'status': 'ok', 'engine': 'svg', **_node_bridge('table', spec=body)}
                elif post_path == '/api/chart/svg' or (post_path == '/api/plot' and body.get('engine') == 'svg'):
                    spec = studio_plot_parser.convert_to_svg_spec(body)
                    result = {'status': 'ok', 'engine': 'svg', **_node_bridge('chart', spec=spec)}
                else:
                    result = studio_plot.create_plot_layer(body)
                self._json(result)
            except (studio_plot.PlotSpecError, ValueError, TypeError, UnicodeError) as exc:
                self._error(400, str(exc))
            except RuntimeError as exc:
                self._error(503, str(exc))
            except Exception:
                self._error(500, 'Studio could not render this chart.')
            return
        if self.path not in {"/api/remove", "/api/analyze"}:
            self.send_error(404)
            return
        if not self._local_request():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_error(400, "Invalid content length.")
            return
        if length <= 0 or length > MAX_BYTES:
            self.send_error(413, "Upload an image smaller than 25 MB.")
            return
        raw = self.rfile.read(length)
        if len(raw) != length:
            self.send_error(400, "Incomplete image upload.")
            return
        try:
            with Image.open(io.BytesIO(raw)) as image:
                if image.format not in {"PNG", "JPEG", "WEBP"}:
                    self.send_error(415, "Use PNG, JPEG or WebP.")
                    return
                if image.width * image.height > MAX_PIXELS:
                    self.send_error(413, "Image dimensions are too large.")
                    return
                image.verify()
            if self.path == "/api/analyze":
                with Image.open(io.BytesIO(raw)) as source:
                    original = ImageOps.exif_transpose(source).convert('RGBA')
                    original.thumbnail((3000, 3000))
                    image = Image.new('RGB', original.size, '#ffffff')
                    image.paste(original, mask=original.getchannel('A'))
                    with _analyze_lock:  # one picture at a time: it uses the whole processor
                        result = image_import.import_picture(image, background_inpaint.inpaint, find_subject, read_picture)
                    data = json.dumps(result, ensure_ascii=True).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Length', str(len(data)))
                self.send_header('Cache-Control', 'no-store')
                self._cors()
                self.end_headers()
                self.wfile.write(data)
                return
            result = remove(raw, session=get_session())
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(result)))
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            self.wfile.write(result)
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            self._error(400, f"Could not process this image: {exc}")
        except RuntimeError as exc:
            self._error(503, str(exc))
        except Exception as exc:
            print(f"Studio image-processing error: {exc!r}", flush=True)
            self._error(500, "Studio could not process this image.")

    # ------------------------------------------------------------ video editor
    def _video_owner(self) -> str:
        """Whose video library this is. '' is the Doom one, where everything made before brands existed lives."""
        return '' if self.user['workspace'] == ADMIN_EMAIL else self.user['workspace']

    def _media_id(self, parsed, qs=None) -> str:
        """The file an address names, once it is sure that it belongs to whoever asks."""
        media_id = (qs.get('id') or [''])[0] if qs is not None else parsed.path.rsplit('/', 1)[1]
        return studio_video.owned_meta(media_id, self._video_owner())['id']

    def _own_address(self) -> str:
        return f'http://127.0.0.1:{PORT}'

    def _video_get(self, parsed):
        path, qs = parsed.path, parse_qs(parsed.query)
        try:
            if path == '/api/video/info':
                self._json(studio_video.capabilities())
            elif path == '/api/video/media':
                self._json({'media': studio_video.list_media(self._video_owner())})
            elif path.startswith('/api/video/file/'):
                self._send_file(studio_video.preview_file(self._media_id(parsed)))
            elif path.startswith('/api/video/original/'):
                self._send_file(studio_video.media_path(self._media_id(parsed)))
            elif path.startswith('/api/video/thumb/'):
                self._send_file(studio_video.thumb_file(self._media_id(parsed)))
            elif path == '/api/video/export/status':
                self._json(studio_video.job_status((qs.get('id') or [''])[0], self._video_owner()))
            elif path == '/api/video/exports':
                self._json({'exports': studio_video.list_exports(self._video_owner())})
            elif path.startswith('/api/video/project/'):
                self._send_file(studio_video.export_project(path.rsplit('/', 1)[1], self._video_owner()))
            elif path == '/api/video/peaks':
                self._send_file(studio_video.peaks(self._media_id(parsed, qs)))
            elif path == '/api/video/strip':
                self._send_file(studio_video.strip(self._media_id(parsed, qs)))
            elif path == '/api/video/options':
                self._json({**studio_render.catalog(self._own_address(), self._extract_token() or ''), 'clipTools': studio_clips.TOOLS, 'musicMoods': list(studio_music.MOODS), **__import__('studio_video_pro').catalog()})
            elif path == '/api/video/voices':
                self._json(studio_voice.catalog())
            elif path == '/api/video/voices/sample':
                self._send_file(studio_voice.sample((qs.get('id') or [''])[0]))
            elif path == '/api/video/voices/try':
                self._send_file(studio_voice.tried((qs.get('id') or [''])[0]))
            elif path == '/api/video/music/search':
                self._json(studio_music.search((qs.get('q') or [''])[0], self._video_owner(), 'sounds' in qs))
            elif path == '/api/video/render/status':
                self._json(studio_render.status((qs.get('id') or [''])[0], self._video_owner()))
            elif path.startswith('/api/video/download/'):
                self._send_file(studio_video.owned_export(path.rsplit('/', 1)[1], self._video_owner()),
                                attachment='dl' in qs)
            else:
                self._error(404, 'Unknown video endpoint.')
        except studio_video.VideoError as exc:
            self._error(404 if 'no longer' in str(exc) or 'Unknown' in str(exc) else 400, str(exc))

    def _pro_post(self, path):
        """Exports, mockups, translation, libraries, photo AI and teamwork: studio_pro_api.py."""
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self._error(411, 'Content-Length is required.')
            return
        if length < 0 or length > studio_pro_api.limit(path):
            self._error(413, 'Request is too large.')
            return
        try:
            body = json.loads(self.rfile.read(length) or b'{}') if length else {}
            if not isinstance(body, dict):
                raise ValueError('Send a JSON object.')
            out = studio_pro_api.call(path, body, getattr(self, 'user', None) or {})
        except studio_pro_api.ApiError as exc:
            self._error(exc.status, str(exc))
            return
        except (ValueError, TypeError, UnicodeError) as exc:
            self._error(400, str(exc)[:300])
            return
        except Exception as exc:
            print('Studio route failed:', path, repr(exc)[:400], flush=True)
            self._error(500, 'The Studio could not finish this.')
            return
        if isinstance(out, studio_pro_api.File):
            self.send_response(200)
            self.send_header('Content-Type', out.kind)
            self.send_header('Content-Length', str(len(out.data)))
            self.send_header('Content-Disposition', 'attachment; filename="%s"' % re.sub(r'[^\w.-]+', '-', out.name)[:120])
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(out.data)
        else:
            self._json(out)

    def _video_post(self, parsed):
        path, qs = parsed.path, parse_qs(parsed.query)
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self._error(411, 'Content-Length is required.')
            return
        try:
            if path == '/api/video/upload':
                name = (qs.get('name') or ['media'])[0]
                self._json(studio_video.save_upload(self.rfile, length, name, self._video_owner()))
                return
            if path == '/api/video/seq':
                self._json(studio_video.create_sequence())
                return
            if path == '/api/video/seq/stream':
                studio_video.save_stream((qs.get('id') or [''])[0], self.rfile, length)
                self._json({'ok': True})
                return
            if path == '/api/video/seq/frame':
                studio_video.save_frame((qs.get('id') or [''])[0], (qs.get('n') or [''])[0], self.rfile, length)
                self._json({'ok': True})
                return
            if length <= 0 or length > 200 * 1024 * 1024:
                self._error(413, 'Request is empty or too large.')
                return
            body = json.loads(self.rfile.read(length))
            if path == '/api/video/export':
                self._json(studio_video.start_export(body, self._video_owner()))
            elif path == '/api/video/delete':
                studio_video.delete_media(body.get('id'), self._video_owner())
                self._json({'ok': True})
            elif path == '/api/video/tool':
                self._json(studio_clips.run(body.get('tool'), body, self._video_owner()))
            elif path == '/api/video/music':
                self._json({'media': studio_music.make(body, self._video_owner())})
            elif path == '/api/video/music/take':
                self._json({'media': studio_music.take(body.get('id'), self._video_owner())})
            elif path == '/api/video/voices/speak':
                self._json({'media': studio_voice.speak(body, self._video_owner())})
            elif path == '/api/video/voices/try':
                self._json(studio_voice.attempt(body))
            elif path == '/api/video/voices/install':
                if self._video_owner():  # the packs are shared by everyone on this Studio
                    self._error(403, 'Ask the owner of this Studio to install voice packs.')
                else:
                    self._json(studio_voice.install(body.get('pack')))
            elif path == '/api/video/still':
                picture = studio_render.still(body.get('project'), body.get('at'), self._own_address(), self._extract_token() or '')
                self.send_response(200)
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Content-Length', str(len(picture)))
                self.end_headers()
                self.wfile.write(picture)
            elif path == '/api/video/scene/things':
                self._json(studio_render.things(body.get('project'), body.get('clip'), body.get('at'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/scene/change':
                self._json(studio_render.change(body.get('project'), body.get('clip'), body.get('steps'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/stills':
                self._json({'pictures': [__import__('base64').b64encode(p).decode() for p in studio_render.stills(body.get('project'), body.get('at') or [], self._own_address(), self._extract_token() or '')]})
            elif path == '/api/video/project':  # a film drawn on an agent's computer: its project, so it can be opened and changed here
                studio_video.owned_export(str(body.get('file')), self._video_owner())
                studio_video.keep_project(str(body.get('file')), body.get('project'))
                self._json({'ok': True})
            elif path == '/api/video/check':
                self._json(studio_render.check(body.get('project'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/scene':
                self._json(studio_render.scene(body.get('name'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/edit':
                self._json(studio_render.edit(body.get('project'), body.get('steps'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/render':
                self._json(studio_render.start(body.get('project'), self._own_address(), self._extract_token() or '', self._video_owner(),
                                               body.get('size') or 'as-made', body.get('speed') or 'normal'))
            elif path == '/api/video/template':
                self._json(studio_render.template(body.get('template'), body.get('texts'), body.get('shape'), self._own_address(), self._extract_token() or ''))
            elif path == '/api/video/lut':
                import studio_video_pro
                self._json(studio_video_pro.parse_cube(body.get('text'), body.get('name') or 'Colour table'))
            else:
                self._error(404, 'Unknown video endpoint.')
        except studio_video.VideoError as exc:
            self._error(400, str(exc))
        except (ValueError, TypeError, AttributeError) as exc:
            self._error(400, f'Invalid video request: {exc}')
        except Exception as exc:
            print(f'Video endpoint error: {exc!r}', flush=True)
            self._error(500, 'The video engine hit an unexpected error.')

    def _send_file(self, file_path: Path, attachment: bool = False):
        """Serve a file with HTTP Range support so <video> can seek."""
        size = file_path.stat().st_size
        start, end = 0, size - 1
        status = 200
        rng = self.headers.get('Range', '')
        if rng.startswith('bytes='):
            first, _, last = rng[6:].split(',')[0].partition('-')
            try:
                if first:
                    start = int(first)
                    end = min(int(last), size - 1) if last else size - 1
                else:
                    start = max(0, size - int(last))
                if start > end or start >= size:
                    raise ValueError
                status = 206
            except ValueError:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
        self.send_response(status)
        self.send_header('Content-Type', studio_video.mime_for(file_path))
        self.send_header('Accept-Ranges', 'bytes')
        if file_path.suffix.lower() == '.svg':  # a picture only: nothing inside may run
            self.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox")
        self.send_header('Content-Length', str(end - start + 1))
        if status == 206:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        if attachment:
            self.send_header('Content-Disposition', f'attachment; filename="{file_path.name}"')
        self.end_headers()
        with file_path.open('rb') as fh:
            fh.seek(start)
            remaining = end - start + 1
            try:
                while remaining > 0:
                    chunk = fh.read(min(512 * 1024, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
                pass

    def _error(self, status: int, message: str):
        data = json.dumps({"error": message}).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def _json(self, value, status: int = 200):
        data = json.dumps(value, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    # Pre-warm neural models in background threads to eliminate cold-start latency for the user
    threading.Thread(target=get_session, daemon=True).start()
    threading.Thread(target=get_easyocr_reader, daemon=True).start()
    threading.Thread(target=lambda: background_inpaint.get_session() if background_inpaint.MODEL.is_file() else None, daemon=True).start()  # the eraser's model

    studio_paths.agent_key(create=True)
    if HOST not in ('127.0.0.1', 'localhost', '::1') and not os.environ.get('DOOM_STUDIO_ADMIN_PASSWORD'):
        raise SystemExit('This Studio would be open to other computers with the built-in admin password. '
                         'Set DOOM_STUDIO_ADMIN_PASSWORD (from your secret store) and start it again.')
    server = StudioHTTPServer((HOST, PORT), Handler)
    print(f"Doom Studios + rembg listening at http://{HOST}:{PORT}/", flush=True)
    print("Accepts requests for: " + ", ".join(sorted(Handler.ALLOWED_HOSTS)), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
