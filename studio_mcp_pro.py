"""MCP tools for the poster editor's pro features: every editing action, resize, bulk create, translate, export, mockups,
the stock library, photo AI and teamwork (sharing, comments, approvals and the post calendar).

Editing runs locally through mcp-pro.cjs, the editor's own actions. Everything else calls the Studio's HTTP API with the
same sign-in as the video tools (STUDIO_URL, STUDIO_TOKEN). Nothing is ever published or posted: the calendar only plans.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from mcp.server.mcpserver import Image
from mcp.server.mcpserver.exceptions import ToolError

import studio_paths
from studio_mcp_video import call as _call

ROOT = Path(__file__).resolve().parent
OUTPUT = studio_paths.DRAFTS
PICTURES = OUTPUT / 'pictures'
REF = 'studio-picture:'
PICTURE_TYPES = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'}
EXPORT_TYPES = ('png', 'jpg', 'pdf', 'mp4', 'gif', 'zip-png', 'zip-jpg', 'html')
INSTRUCTIONS = (
    'To change a post, read editing_options and send steps to edit_post (align, group, flip, crop, combine shapes, auto layout, '
    'pages, components, animation and more). resize_post changes its size, bulk_create_posts fills it from a table, translate_post '
    'changes its language, export_post makes PNG, JPG, PDF (print), MP4, GIF or web code, make_mockup shows it on a product. '
    'find_stock and use_stock bring photos, illustrations, icons and videos; edit_photo and generate_image use photo AI. '
    'share_design, team_comments, comment_on_design, design_approval and plan_post work with the team; plan_post never posts. ')


def api(path: str, body: dict | None = None, timeout: int = 600):
    return _call(path, body if body is not None else {}, timeout=timeout, prefix='/api')


def bridge(action: str, **kw) -> dict:
    node = shutil.which('node')
    if not node:
        raise ToolError('Node.js is needed for editing posts.')
    done = subprocess.run([node, str(ROOT / 'mcp-pro.cjs')], input=json.dumps({'action': action, **kw}), text=True, encoding='utf-8',
                          capture_output=True, cwd=ROOT, timeout=120)
    try:
        said = json.loads(done.stdout)
    except ValueError:
        raise ToolError((done.stderr or 'The editing engine stopped.').strip()[-400:]) from None
    if 'error' in said:
        raise ToolError(said['error'])
    return said['ok']


# ------------------------------------------------------------------ pictures kept by id, so layers stay short

def keep_picture(data_url: str, credit: str = '') -> dict:
    """Saves a picture the tools made or fetched; the layer then says src 'studio-picture:<id>'."""
    head, _, raw = data_url.partition(',')
    kind = re.match(r'data:image/(png|jpeg|webp);base64', head)
    if not kind:
        raise ToolError('The Studio sent back something that is not a picture.')
    data = base64.b64decode(raw)
    pid = hashlib.sha256(data).hexdigest()[:32]
    PICTURES.mkdir(parents=True, exist_ok=True)
    ext = {'jpeg': '.jpg', 'png': '.png', 'webp': '.webp'}[kind.group(1)]
    path = PICTURES / (pid + ext)
    if not path.is_file():
        path.write_bytes(data)
    if credit:
        (PICTURES / (pid + '.credit.txt')).write_text(credit, encoding='utf-8')
    return {'id': pid, 'file': str(path), 'src': REF + pid}


def _picture_file(pid: str) -> Path:
    if not re.fullmatch(r'[0-9a-f]{32}', pid):
        raise ToolError(f'"{REF}{pid}" is not a picture of these tools.')
    for ext in ('.png', '.jpg', '.webp'):
        if (PICTURES / (pid + ext)).is_file():
            return PICTURES / (pid + ext)
    raise ToolError(f'Picture {pid} was not found; make or fetch it again.')


def insert_pictures(layers: list) -> list:
    out = []
    for item in layers:
        if isinstance(item, dict) and isinstance(item.get('src'), str) and item['src'].startswith(REF):
            file = _picture_file(item['src'][len(REF):])
            item = {**item, 'src': f'data:{PICTURE_TYPES[file.suffix]};base64,' + base64.b64encode(file.read_bytes()).decode()}
        out.append(item)
    return out


def expand(project: Any, output: Path | None = None) -> Any:
    """The project with every short picture reference (studio-picture:, studio-3d:, studio-background:) filled in, on every page."""
    if not isinstance(project, dict):
        raise ToolError('Send a Studio project.')
    import studio_3d
    import studio_atmosphere

    out_dir = output or OUTPUT

    def fill(layers):
        return studio_3d.insert(out_dir, studio_atmosphere.insert(out_dir, insert_pictures(layers))) if isinstance(layers, list) else layers
    out = {**project, 'layers': fill(project.get('layers'))}
    if isinstance(project.get('pages'), list):
        out['pages'] = [{**p, 'layers': fill(p.get('layers'))} if isinstance(p, dict) else p for p in project['pages']]
    return out


def _image_input(image: str) -> str:
    """A picture for the photo tools: a file path, a studio-picture: reference, or a data URL."""
    if image.startswith('data:image/'):
        return image
    if image.startswith(REF):
        file = _picture_file(image[len(REF):])
    else:
        file = Path(image).expanduser()
        if file.suffix.lower() not in PICTURE_TYPES or not file.is_file():
            raise ToolError('Give a PNG, JPG or WebP file, or a studio-picture: reference.')
    if file.stat().st_size > 40_000_000:
        raise ToolError('That picture is too big.')
    return f'data:{PICTURE_TYPES[file.suffix.lower()]};base64,' + base64.b64encode(file.read_bytes()).decode()


def _mask(image_url: str, areas: list[dict] | None, mask: str) -> str:
    """The painted part as a black-and-white PNG: from a mask file, or from boxes and circles in 0..1 of the picture."""
    if mask:
        return _image_input(mask)
    if not areas:
        raise ToolError('Say which part to change: areas such as [{"x": .4, "y": .3, "w": .2, "h": .2}] (0 to 1 of the picture), or a mask file.')
    from PIL import Image as PILImage, ImageDraw
    with PILImage.open(io.BytesIO(base64.b64decode(image_url.split(',', 1)[1]))) as im:
        w, h = im.size
    m = PILImage.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    for a in areas[:40]:
        try:
            x, y, aw, ah = (float(a[k]) for k in ('x', 'y', 'w', 'h'))
        except (KeyError, TypeError, ValueError):
            raise ToolError('Each area needs x, y, w and h from 0 to 1.') from None
        box = [x * w, y * h, (x + aw) * w, (y + ah) * h]
        (d.ellipse if a.get('shape') == 'circle' else d.rectangle)(box, fill=255)
    out = io.BytesIO()
    m.save(out, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()


def _layer(src: str, w: float, h: float, name: str) -> dict:
    """A whole picture layer, scaled to fit inside 1000 px and centred on a 1080 canvas: move and resize it with x, y, w and h."""
    k = min(1, 1000 / max(w, h))
    w, h = round(w * k), round(h * k)
    return {'id': 'pic-' + hashlib.sha1(f'{src}{w}{h}'.encode()).hexdigest()[:10], 'type': 'image', 'name': str(name)[:60], 'src': src,
            'x': round((1080 - w) / 2), 'y': round((1080 - h) / 2), 'w': w, 'h': h, 'rotation': 0, 'opacity': 1}


def _picture_reply(result: dict, note: str = '') -> list:
    kept = keep_picture(result['image'] if 'image' in result else result['src'], result.get('credit', ''))
    facts = {'picture': kept['src'], 'file': kept['file'], 'width': result.get('width'), 'height': result.get('height'),
             'layer': _layer(kept['src'], result.get('width') or 800, result.get('height') or 800, result.get('title') or 'Picture'),
             **{k: result[k] for k in ('tool', 'note', 'credit', 'needsCredit', 'page') if result.get(k)}}
    if note:
        facts['next'] = note
    from PIL import Image as PILImage
    with PILImage.open(kept['file']) as im:
        im = im.convert('RGB')
        im.thumbnail((900, 900))
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=82)
    return [json.dumps(facts, ensure_ascii=False), Image(data=buf.getvalue(), format='jpeg')]


def _save(data: bytes, name: str) -> Path:
    folder = OUTPUT / 'exports'
    folder.mkdir(parents=True, exist_ok=True)
    stem = re.sub(r'[^A-Za-z0-9._-]+', '-', name).strip('-')[:80] or 'design'
    path = folder / stem
    n = 2
    while path.exists():
        path = folder / f'{Path(stem).stem}-{n}{Path(stem).suffix}'
        n += 1
    path.write_bytes(data)
    return path


def _preview(project: dict, width: int = 320) -> str:
    """A small JPEG of the first page, for the calendar."""
    from PIL import Image as PILImage
    data = api('/poster/export', {'project': expand(project), 'format': 'jpg', 'allPages': False, 'scale': 0.5})
    with PILImage.open(io.BytesIO(data)) as im:
        im = im.convert('RGB')
        im.thumbnail((width, width * 2))
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=80)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()


def _calendar(got: dict) -> dict:
    """Calendar answers without the preview pictures, which are only for people."""
    if isinstance(got, dict) and isinstance(got.get('schedule'), list):
        got = {**got, 'schedule': [{**x, 'preview': bool(x.get('preview'))} for x in got['schedule']]}
    return got


def readiness() -> dict:
    """What this machine can run for the pro tools, without secrets: True or False per part, and why when False."""
    import os
    models = ROOT / 'models'
    out = {'node': bool(shutil.which('node')), 'ffmpeg': bool(shutil.which('ffmpeg')),
           'eraser_model': (models / 'inpainting_lama_2025jan.onnx').is_file(),
           'face_model': (models / 'face_detection_yunet_2023mar.onnx').is_file(),
           'image_key': bool(os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY') or os.environ.get('HF_TOKEN')),
           'translation': 'deepl' if os.environ.get('DEEPL_API_KEY') else 'claude' if os.environ.get('ANTHROPIC_API_KEY') else 'free (rough)',
           'studio_url': os.environ.get('STUDIO_URL', 'http://127.0.0.1:8770')}
    try:
        from faster_whisper.utils import download_model
        download_model('base', local_files_only=True)
        out['caption_model'] = True
    except Exception:  # noqa: BLE001 - any failure means it is not there
        out['caption_model'] = False
    try:
        api('/ai/status', timeout=10)
        out['studio_answers'] = True
    except ToolError as exc:
        out['studio_answers'] = False
        out['studio_problem'] = str(exc)
    missing = {'node': 'editing posts', 'ffmpeg': 'video', 'eraser_model': 'photo erase (run fetch_models.py)',
               'face_model': 'auto reframe by faces (run fetch_models.py)', 'image_key': 'generative fill and image generation',
               'caption_model': 'automatic captions (fetch_models.py --captions)', 'studio_answers': 'every tool that calls the Studio'}
    out['not_working'] = [why for k, why in missing.items() if not out.get(k)]
    return out


def register(server) -> None:
    # -------------------------------------------------------------- editing
    @server.tool()
    def editing_options() -> dict:
        """Every editing action edit_post can run, with its settings, and the sizes resize_post knows. Read this before edit_post."""
        got = bridge('ops')
        return {'edits': got['ops'], 'sizes': got['formats'],
                'how': 'edit_post(project, steps=[{"op": "align", "ids": ["a", "b"], "edge": "left"}, …]). Steps run in order on one copy; '
                       'ids are layer ids. A group, frame or component is a layer too.',
                'pictures': 'Layers may use src "studio-picture:<id>" from use_stock, edit_photo or generate_image; the tools fill them in.'}

    @server.tool()
    def edit_post(project: dict, steps: list[dict]) -> dict:
        """Run editing actions on a post (see editing_options) and get the changed project back, with what each step returned
        (for example the id of a new group or combined shape). Check the result with preview_post."""
        return bridge('apply', project=project, steps=steps)

    @server.tool()
    def resize_post(project: dict, size: str = '', width: int = 0, height: int = 0) -> dict:
        """The same design at another size: layers move and scale to fit, backgrounds stretch. size: a name from editing_options
        (square, portrait, story, landscape, a4, youtube, …) or give width and height in pixels."""
        return bridge('resize', project=project, format=size or None, width=width or None, height=height or None)

    @server.tool()
    def bulk_create_posts(project: dict, rows: list[dict] | None = None, csv: str = '', name_column: str = '', save: bool = False) -> dict:
        """Many posts from one design and a table. Write {{field}} in texts (or set bulkField on a layer); each row fills them.
        rows: [{"name": "Asha", "city": "Pune"}, …] or csv text with a header row. At most 500. save=true also saves each as a draft."""
        if not rows and not csv:
            fields = bridge('fields', project=project)['fields']
            raise ToolError(f'Give rows or csv. This design asks for: {", ".join(fields) or "nothing yet: write {{name}} in a text first"}.')
        made = bridge('bulk', project=project, rows=rows, csv=csv, nameColumn=name_column or None)['projects']
        out = {'count': len(made), 'projects': made if len(made) <= 20 else made[:20], 'note': '' if len(made) <= 20 else 'Only the first 20 are shown here.'}
        if save:
            folder = OUTPUT / 'bulk'
            folder.mkdir(parents=True, exist_ok=True)
            files = []
            for i, p in enumerate(made, 1):
                f = folder / f"{i:03d}-{re.sub(r'[^A-Za-z0-9-]+', '-', str(p.get('name') or 'design')).strip('-')[:60]}.json"
                f.write_text(json.dumps(p, ensure_ascii=False), encoding='utf-8')
                files.append(str(f))
            out['saved'] = files
        return out

    @server.tool()
    def translate_post(project: dict, to: str, source: str = '') -> dict:
        """The post in another language: every text on every page is translated and fitted to its box.
        to: a language code such as hi, bn, ta, es, fr. The free translation is rough; read it before using it."""
        texts = bridge('texts', project=project)['texts']
        if not texts:
            raise ToolError('This post has no text to translate.')
        done = api('/translate', {'texts': [t['text'] for t in texts], 'to': to, 'from': source})
        new = [{'id': t['id'], 'text': x} for t, x in zip(texts, done['texts'])]
        changed = bridge('apply', project=project, steps=[{'op': 'applyTexts', 'texts': new}])['project']
        return {'project': changed, 'texts': [{'was': t['text'], 'now': n['text']} for t, n in zip(texts, new)],
                'language': done.get('language'), 'provider': done.get('provider'),
                **({'note': 'This is a rough free translation; have someone who reads the language check it.'} if done.get('rough') else {})}

    @server.tool(structured_output=False)
    def export_post(project: dict, format: str = 'png', scale: float = 1, bleed: bool = False, all_pages: bool = True,
                    seconds: float = 0, name: str = '') -> list:
        """Make a file of the post and save it in the drafts folder. format: png, jpg, pdf (print-ready; bleed adds 3 mm),
        mp4 or gif (plays the animation; seconds sets the length), zip-png or zip-jpg (every page), or html (web code that fits any screen).
        scale: 1 to 4 for sharper pictures. Nothing is published."""
        if format not in EXPORT_TYPES:
            raise ToolError('format is one of: ' + ', '.join(EXPORT_TYPES))
        full = expand(project)
        stem = name or str(project.get('name') or 'design')
        if format == 'html':
            data = bridge('html', project=full, title=stem)['html'].encode('utf-8')
            path = _save(data, stem + '.html')
            return [json.dumps({'file': str(path), 'size': len(data), 'note': 'One HTML file; fonts load by name, so open fonts look right and others fall back.'})]
        data = api('/poster/export', {'project': full, 'format': format, 'scale': scale, 'bleed': bleed, 'allPages': all_pages,
                                      **({'seconds': seconds} if seconds else {})})
        ext = {'zip-png': 'zip', 'zip-jpg': 'zip'}.get(format, format)
        path = _save(data, f'{stem}.{ext}')
        facts = json.dumps({'file': str(path), 'size': len(data), 'format': format})
        if format in ('png', 'jpg'):
            from PIL import Image as PILImage
            with PILImage.open(io.BytesIO(data)) as im:
                im = im.convert('RGB')
                im.thumbnail((900, 900))
                buf = io.BytesIO()
                im.save(buf, 'JPEG', quality=82)
            return [facts, Image(data=buf.getvalue(), format='jpeg')]
        return [facts]

    @server.tool(structured_output=False)
    def make_mockup(project: dict, product: str = 'phone', color: str = '', background: str = '') -> list:
        """The post shown on a product, as a picture to look at and share for review: phone, laptop, tshirt, mug, frame or tote.
        color: the product's colour (#rrggbb); background: the backdrop colour."""
        data = api('/poster/mockup', {'project': expand(project), 'product': product, **({'color': color} if color else {}),
                                      **({'background': background} if background else {})})
        path = _save(data, f"{project.get('name') or 'design'}-{product}.jpg")
        return [json.dumps({'file': str(path)}), Image(data=data, format='jpeg')]

    # -------------------------------------------------------------- stock library
    @server.tool()
    def find_stock(kind: str, words: str, page: int = 1, style: str = '') -> dict:
        """Search free stock: kind photos, illustrations, icons or videos. Every result says its licence and the credit to give.
        Use a result with use_stock."""
        if kind in ('photos', 'illustrations'):
            return api('/library/pictures', {'query': words, 'kind': 'photo' if kind == 'photos' else 'illustration', 'page': page})
        if kind == 'icons':
            return api('/library/icons', {'query': words, 'style': style})
        if kind == 'videos':
            return api('/library/videos', {'query': words, 'page': page})
        raise ToolError('kind is photos, illustrations, icons or videos.')

    @server.tool(structured_output=False)
    def use_stock(kind: str, id: str, color: str = '#161618', size: float = 240) -> list:
        """Bring a find_stock result into the Studio. A photo or illustration comes back as a picture layer to append to
        project.layers; an icon as a vector shape layer (colour and size can be changed); a video goes into the video library."""
        if kind in ('photos', 'illustrations'):
            return _picture_reply(api('/library/picture', {'id': id}),
                                  'Append layer to project.layers and set x, y, w and h. Put the credit in the caption when needsCredit is true.')
        if kind == 'icons':
            got = api('/library/icon', {'id': id, 'color': color, 'size': size})
            return [json.dumps({**got, 'next': 'Append layer to project.layers. It is a vector shape: change color, w and h freely.'})]
        if kind == 'videos':
            return [json.dumps(api('/library/video', {'id': id}))]
        raise ToolError('kind is photos, illustrations, icons or videos.')

    # -------------------------------------------------------------- photo AI
    @server.tool()
    def photo_ai_status() -> dict:
        """Which photo AI tools work on this Studio and which need a key (generative fill, expand with new content, image generation)."""
        return api('/ai/status')

    @server.tool(structured_output=False)
    def edit_photo(image: str, action: str, areas: list[dict] | None = None, mask: str = '', prompt: str = '',
                   ratio: str = '', amount: float = 0, factor: int = 2, style: str = 'auto') -> list:
        """Change a picture with photo AI. image: a file path or a studio-picture: reference. action:
        erase (remove what is in areas; works offline), fill (paint new content described by prompt into areas; needs a key),
        expand (grow to ratio such as "9:16", or by amount 0.05 to 1 per side; style blur, mirror or new), upscale (factor 2 to 4).
        areas: boxes or circles, [{"x": .4, "y": .3, "w": .2, "h": .2, "shape": "box" | "circle"}], 0 to 1 of the picture; or a mask file."""
        src = _image_input(image)
        if action == 'erase':
            got = api('/ai/erase', {'image': src, 'mask': _mask(src, areas, mask)})
        elif action == 'fill':
            got = api('/ai/fill', {'image': src, 'mask': _mask(src, areas, mask), 'prompt': prompt})
        elif action == 'expand':
            got = api('/ai/expand', {'image': src, **({'ratio': ratio} if ratio else {}), **({'amount': amount} if amount else {}), 'prompt': prompt, 'style': style})
        elif action == 'upscale':
            got = api('/ai/upscale', {'image': src, 'factor': factor})
        else:
            raise ToolError('action is erase, fill, expand or upscale.')
        return _picture_reply(got, 'Look at the picture. Use layer in a post, or pass picture to edit_photo again.')

    @server.tool(structured_output=False)
    def generate_image(prompt: str, ratio: str = '1:1') -> list:
        """A new picture from words (needs an image key on the Studio; photo_ai_status says). ratio: 1:1, 4:5, 9:16, 16:9 or 3:2."""
        return _picture_reply(api('/ai/generate', {'prompt': prompt, 'ratio': ratio}), 'Check it closely before use: generated pictures can be wrong.')

    # -------------------------------------------------------------- teamwork
    @server.tool()
    def share_design(project: dict, title: str = '', invite: list[str] | None = None, role: str = 'edit', link: str = '') -> dict:
        """Put a post where the team can open, edit and comment on it together, live. invite: emails, given role view, comment or edit.
        link: view, comment or edit makes a share link for people without an invite (treat it like a password)."""
        doc = api('/team/create', {'project': expand(project), 'title': title or project.get('name') or 'Design'})
        out = {'doc': doc['id'] if 'id' in doc else doc.get('doc'), 'design': doc}
        did = out['doc']
        if invite:
            for e in invite[:50]:
                got = api('/team/invite', {'doc': did, 'email': e, 'role': role})
            out['members'] = got
        if link:
            got = api('/team/link', {'doc': did, 'role': link})
            out['link'] = got
            out['link_note'] = 'Anyone with this link can open the design with that role. Share it only with the people meant to have it.'
        return out

    @server.tool()
    def team_designs() -> dict:
        """Shared designs you can open, and your inbox: mentions of you and approvals waiting for you."""
        return {'designs': api('/team/list'), 'inbox': api('/team/inbox')}

    @server.tool()
    def open_shared_design(doc: str, page: int = 0) -> dict:
        """The current state of a shared design as a normal project, with `since`: pass both to save_shared_design after editing."""
        got = api('/team/design', {'doc': doc, 'page': page})
        return {**got, 'since': got.get('seq')}

    @server.tool()
    def save_shared_design(doc: str, project: dict, since: int) -> dict:
        """Save your changes to a shared design. Changes others made at the same time to other layers are kept;
        people with the design open see yours at once."""
        return api('/team/save', {'doc': doc, 'project': expand(project), 'since': since})

    @server.tool()
    def team_comments(doc: str) -> dict:
        """The comments on a shared design, with replies, who wrote them and whether they are resolved."""
        return api('/team/comments', {'doc': doc})

    @server.tool()
    def comment_on_design(doc: str, text: str, x: float = 0.5, y: float = 0.5, page: int = 0, layer: str = '', reply_to: str = '',
                          resolve: str = '') -> dict:
        """Add a comment pinned at x, y (0 to 1 of the page), or reply_to a comment id. @name or @email mentions a member.
        resolve: a comment id to mark resolved instead."""
        if resolve:
            return api('/team/resolve', {'doc': doc, 'id': resolve, 'resolved': True})
        return api('/team/comment', {'doc': doc, 'body': text, 'x': x, 'y': y, 'page': page, **({'layer': layer} if layer else {}),
                                     **({'parent': reply_to} if reply_to else {})})

    @server.tool()
    def design_approval(doc: str, action: str, approvers: list[str] | None = None, note: str = '') -> dict:
        """Ask for sign-off or answer it. action: request (with approvers' emails), approve, changes (ask for changes, say why in note)
        or cancel. Never approve on someone's behalf: approve only when the user is the approver and has said so."""
        if action not in ('request', 'approve', 'changes', 'cancel'):
            raise ToolError('action is request, approve, changes or cancel.')
        return api('/team/approval', {'doc': doc, 'action': action, 'approvers': approvers or [], 'note': note})

    @server.tool()
    def plan_post(at: str, title: str, channels: list[str], caption: str = '', doc: str = '', project: dict | None = None) -> dict:
        """Put a post on the team's post calendar. It is a plan only: nothing is posted or sent anywhere.
        at: date and time with its time zone, such as 2026-12-24T18:30:00+05:30. channels: instagram, facebook, linkedin, x,
        youtube, threads, pinterest or tiktok. doc links a shared design; project adds a small preview picture."""
        preview = _preview(project) if project else None
        return _calendar(api('/team/schedule', {'at': at, 'title': title, 'caption': caption, 'channels': channels,
                                      **({'doc': doc} if doc else {}), **({'preview': preview} if preview else {})}))

    @server.tool()
    def post_calendar(start: str = '', end: str = '', mark: str = '', status: str = '', remove: str = '') -> dict:
        """The planned posts between two dates (YYYY-MM-DD). mark: a plan id to set status planned, posted or skipped
        (only to record what a person did); remove: a plan id to take off the calendar."""
        if remove:
            return _calendar(api('/team/unschedule', {'id': remove}))
        if mark:
            return _calendar(api('/team/mark', {'id': mark, 'status': status}))
        return _calendar(api('/team/schedules', {**({'from': start} if start else {}), **({'to': end} if end else {})}))
