"""Poster exports that need the server: print PDF, MP4, GIF, every page as PNG or JPG, and product mockups.

The drawing happens in the same closed-off browser page that draws posts for agents (studio_3d.py), so a poster looks
the same here as in the editor. Videos are put together with ffmpeg. Nothing here reaches the internet.
"""
from __future__ import annotations

import base64
import io
import json
import mimetypes
import re
import shutil
import subprocess
import tempfile
import threading
import zipfile
from pathlib import Path
from typing import Any

import studio_3d

ROOT = Path(__file__).resolve().parent
FORMATS = ('pdf', 'png', 'jpg', 'mp4', 'gif', 'zip-png', 'zip-jpg')
MOCKUPS = ('phone', 'laptop', 'tshirt', 'mug', 'frame', 'tote')
PICTURE = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'}
_busy = threading.BoundedSemaphore(2)  # two browsers at a time at most: exports are heavy


class ExportError(Exception):
    """Something the person or agent can read and fix."""


def _num(value: Any, low: float, high: float, default: float) -> float:
    if value is None:
        return default
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not low <= value <= high:
        raise ExportError(f'Use a number from {low:g} to {high:g}.')
    return float(value)


def _inline(layers: list) -> list:
    """Pictures that point at files of the Studio itself are put into the post, because the closed-off page cannot fetch them."""
    out = []
    for item in layers:
        if isinstance(item, dict) and isinstance(item.get('src'), str):
            src = item['src']
            if src and not src.startswith(('data:', 'http:', 'https:', 'studio-3d:', 'blob:')):
                file = (ROOT / src.split('?')[0]).resolve()
                if file.is_relative_to(ROOT) and file.suffix.lower() in PICTURE and file.is_file() and file.stat().st_size < 25_000_000:
                    kind = mimetypes.guess_type(file.name)[0] or 'image/png'
                    item = {**item, 'src': f'data:{kind};base64,' + base64.b64encode(file.read_bytes()).decode()}
        out.append(item)
    return out


def pages_of(project: dict) -> list[dict]:
    """Every page of a project as a project of its own, with the right pictures."""
    if not isinstance(project, dict) or not isinstance(project.get('layers'), list):
        raise ExportError('Send the whole project: an object with "layers".')
    pages = project.get('pages') if isinstance(project.get('pages'), list) and project['pages'] else None
    current = project.get('page', 0) if pages else 0
    raw = []
    for i, page in enumerate(pages or [project]):
        layers = project['layers'] if (not pages or i == current) else page.get('layers', [])
        background = project['background'] if (not pages or i == current) else page.get('background', project['background'])
        raw.append({'version': 1, 'name': project.get('name', 'Poster'), 'canvas': project.get('canvas'), 'background': background,
                    'layers': _inline(layers), **({'customFonts': project['customFonts']} if project.get('customFonts') else {})})
    out = []
    for page in raw:
        page = {k: v for k, v in page.items() if v is not None}
        try:
            page['layers'] = studio_3d.insert(studio_3d_output(), page['layers'])
        except studio_3d.Studio3DError as exc:
            raise ExportError(str(exc)) from exc
        out.append(page)
    return out


def studio_3d_output() -> Path:
    import studio_paths
    return studio_paths.DRAFTS


def _size(page: dict) -> tuple[int, int]:
    canvas = page.get('canvas') or {}
    return int(canvas.get('width') or 1200), int(canvas.get('height') or 1200)


def _job(job: dict, timeout: float) -> dict:
    if not _busy.acquire(timeout=120):
        raise ExportError('The Studio is busy with other exports. Try again in a minute.')
    try:
        return studio_3d.run(job, timeout=timeout)
    except studio_3d.Studio3DError as exc:
        raise ExportError(str(exc)) from exc
    finally:
        _busy.release()


def export(project: dict, fmt: str, *, scale: float | None = None, bleed: bool = False, seconds: float | None = None,
           height: int | None = None, fps: int | None = None, all_pages: bool = True) -> tuple[bytes, str, str]:
    """The finished file, its content type and a file ending."""
    if fmt not in FORMATS:
        raise ExportError('Format is one of ' + ', '.join(FORMATS) + '.')
    pages = pages_of(project)
    w, h = _size(pages[0])
    if fmt == 'pdf':
        dpi = 300 if max(w, h) >= 2000 else 96
        done = _job({'kind': 'poster-print', 'pages': pages, 'dpi': dpi, 'bleed': bool(bleed)}, timeout=60 + 15 * len(pages))
        return base64.b64decode(done['pdf']), 'application/pdf', 'pdf'
    if fmt in ('png', 'jpg', 'zip-png', 'zip-jpg'):
        k = _num(scale, 0.25, 4, 1)
        if w * h * k * k > 40_000_000:
            raise ExportError('That is more than 40 megapixels a page. Use a smaller scale.')
        kind = 'image/jpeg' if fmt.endswith('jpg') else 'image/png'
        chosen = pages if (fmt.startswith('zip') or all_pages) else pages[:1]
        done = _job({'kind': 'poster-pages', 'pages': chosen, 'scale': k, 'type': kind}, timeout=40 + 10 * len(chosen))
        files = [base64.b64decode(p.split(',', 1)[1]) for p in done['pictures']]
        ext = 'jpg' if kind == 'image/jpeg' else 'png'
        if len(files) == 1 and not fmt.startswith('zip'):
            return files[0], kind, ext
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_STORED) as box:
            for i, data in enumerate(files, 1):
                box.writestr(f'{i:02d}-{_slug(project)}.{ext}', data)
        return buffer.getvalue(), 'application/zip', 'zip'
    return _video(pages if all_pages else pages[:1], fmt, seconds, height, fps)


def _slug(project: dict) -> str:
    return re.sub(r'[^\w-]+', '-', str(project.get('name') or 'poster')).strip('-')[:60] or 'poster'


def _length(page: dict) -> float:
    end = 0.0
    for t in page['layers']:
        a = t.get('anim') if isinstance(t, dict) else None
        if isinstance(a, dict) and a.get('type') not in (None, 'none'):
            end = max(end, float(a.get('delay') or 0) + float(a.get('duration') or 0.8))
    return end + 1.5 if end else 0


def _video(pages: list[dict], fmt: str, seconds: float | None, height: int | None, fps: int | None) -> tuple[bytes, str, str]:
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise ExportError('Video export needs ffmpeg on the server.')
    natural = sum(max(_length(p), 3) for p in pages)
    total = _num(seconds, 1, 60, min(60, natural or 5))
    w, h = _size(pages[0])
    if fmt == 'gif':
        rate = int(_num(fps, 5, 25, 15))
        k = min(1.0, 720 / max(w, h))
    else:
        rate = int(_num(fps, 12, 60, 30))
        tall = int(_num(height, 240, 2160, 1080)) if height else 1080
        k = min(3840 / max(w, h), tall / min(w, h)) if height else min(1.0, 1920 / max(w, h)) if max(w, h) > 1920 else 1.0
    vw, vh = max(2, int(w * k) // 2 * 2), max(2, int(h * k) // 2 * 2)
    if vw * vh * rate * total > 3840 * 2160 * 30 * 20:
        raise ExportError('That video is too large to make here. Use a shorter length or a smaller size.')
    with tempfile.TemporaryDirectory(prefix='doom-poster-video-') as tmp:
        folder = Path(tmp)
        _job({'kind': 'poster-frames', 'pages': pages, 'seconds': total, 'fps': rate, 'width': vw, 'height': vh, 'frames_dir': str(folder)},
             timeout=60 + total * rate * 0.6)
        frames = sorted(folder.glob('*.jpg'))
        if not frames:
            raise ExportError('No frames were drawn.')
        source = ['-framerate', str(rate), '-i', str(folder / '%05d.jpg')]
        out = folder / ('out.' + fmt)
        if fmt == 'mp4':
            args = [*source, '-c:v', 'libx264', '-preset', 'veryfast' if vw * vh > 2_100_000 else 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-movflags', '+faststart', str(out)]
        else:
            args = [*source, '-filter_complex', 'split[a][b];[a]palettegen=stats_mode=diff:max_colors=200[p];[b][p]paletteuse=dither=sierra2_4a', '-loop', '0', str(out)]
        done = subprocess.run([ffmpeg, '-hide_banner', '-nostdin', '-y', '-v', 'error', *args], capture_output=True, text=True, timeout=600)
        if done.returncode or not out.is_file():
            raise ExportError('ffmpeg could not make the video: ' + done.stderr.strip()[-200:])
        return out.read_bytes(), 'video/mp4' if fmt == 'mp4' else 'image/gif', fmt


def mockup(project: dict, kind: str, color: str | None = None, background: str | None = None) -> bytes:
    """A JPEG of the poster's first (or current) page on a product."""
    if kind not in MOCKUPS:
        raise ExportError('Mockup is one of ' + ', '.join(MOCKUPS) + '.')
    for value in (color, background):
        if value is not None and not re.fullmatch(r'#[0-9a-fA-F]{6}', str(value)):
            raise ExportError('Colours look like #f2f0ea.')
    pages = pages_of(project)
    current = project.get('page', 0) if isinstance(project.get('pages'), list) else 0
    page = pages[current] if 0 <= current < len(pages) else pages[0]
    done = _job({'kind': 'mockup', 'page': page, 'product': kind, 'color': color, 'background': background}, timeout=60)
    return base64.b64decode(done['picture'].split(',', 1)[1])


if __name__ == '__main__':
    import sys
    project = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    data, kind, ext = export(project, sys.argv[2])
    Path(sys.argv[3]).write_bytes(data)
    print(kind, len(data))
