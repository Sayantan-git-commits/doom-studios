"""Doom Studios video engine: media library, probing and ffmpeg timeline export.

The browser editor (video.html / video-editor.js) owns the timeline. This module
stores uploaded media, probes it with ffprobe, and turns a timeline spec into a
single ffmpeg filter graph that renders an H.264/AAC MP4.

Timeline spec (all times in seconds):
{
  "canvas": {"width": 1080, "height": 1920, "fps": 30, "background": "#000000"},
  "clips": [   # visual clips, drawn in list order (first = bottom)
    {"kind": "video"|"image", "media": "<id>", "start": 0, "duration": 4,
     "in": 0, "fit": "cover"|"contain"|"blur", "motion": "none"|"zoom-in"|"zoom-out",
     "volume": 1, "muted": false, "fadeIn": 0, "fadeOut": 0},
    {"kind": "overlay", "png": "data:image/png;base64,...", "start": 1, "duration": 3,
     "fadeIn": 0.3, "fadeOut": 0.3, "anim": "none"|"slide-up"},
    {"kind": "sequence", "seq": "<id>", "frames": 90, "x": 120, "y": 400, "start": 2,
     "duration": 3}   # browser-rendered PNG frames (animated 3D components), placed at x/y px
  ],
  "audio": [{"media": "<id>", "start": 0, "duration": 10, "in": 0, "volume": 0.8,
             "fadeIn": 0, "fadeOut": 1, "speed": 1}]
}
Overlay PNGs are full-canvas transparent frames rendered by the browser, so text
and graphics in the export match the preview exactly.
"""
from __future__ import annotations

import base64
import functools
import json
import math
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any, BinaryIO, Callable

from PIL import Image

import studio_paths
import studio_glb
import studio_sound

ROOT = Path(__file__).resolve().parent
MEDIA_DIR = studio_paths.MEDIA
EXPORT_DIR = studio_paths.EXPORTS

MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024
MAX_OVERLAY_BYTES = 12 * 1024 * 1024
MAX_CLIPS = 600
MAX_DURATION = 15 * 60

MODEL_EXT = {'.glb'}
VIDEO_EXT = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'}
AUDIO_EXT = {'.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus'}
IMAGE_EXT = {'.png', '.jpg', '.jpeg', '.webp'}
BROWSER_VIDEO_CODECS = {'h264', 'vp8', 'vp9', 'av1'}
MEDIA_ID_RE = re.compile(r'^[a-f0-9]{32}\.[a-z0-9]{2,4}$')
EXPORT_RE = re.compile(r'^[A-Za-z0-9_-]{1,80}\.(mp4|webm)$')
SEQ_RE = re.compile(r'^[a-f0-9]{32}$')
SEQ_DIR = MEDIA_DIR / '_seq'
MAX_SEQ_FRAMES = 60 * 60 * 5
MAX_FRAME_BYTES = 24 * 1024 * 1024
COLOR_RE = re.compile(r'^#[0-9a-fA-F]{6}$')

MIME = {
    '.glb': 'model/gltf-binary',
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
    '.opus': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
}


class VideoError(ValueError):
    """A request the video engine refuses, with a message safe to show the user."""


def ffmpeg_bin() -> str:
    path = shutil.which('ffmpeg')
    if not path:
        raise VideoError('ffmpeg is not installed or not on PATH.')
    return path


@functools.lru_cache(maxsize=4)
def _ffmpeg_major(path: str) -> int:
    found = re.match(r'ffmpeg version n?(\d+)', subprocess.run([path, '-version'], capture_output=True, text=True, timeout=20).stdout)
    return int(found[1]) if found else 99


def _graph_from(script: Path) -> list[str]:
    """Read the filters from a file. ffmpeg 7 renamed this, and the server's Debian has version 5."""
    return ['-filter_complex_script' if _ffmpeg_major(ffmpeg_bin()) < 7 else '-/filter_complex', str(script)]


def ffprobe_bin() -> str:
    path = shutil.which('ffprobe')
    if not path:
        raise VideoError('ffprobe is not installed or not on PATH.')
    return path


def capabilities() -> dict[str, Any]:
    return {
        'ffmpeg': bool(shutil.which('ffmpeg')),
        'ffprobe': bool(shutil.which('ffprobe')),
        'accept': sorted(VIDEO_EXT | AUDIO_EXT | IMAGE_EXT | MODEL_EXT),
        'maxUploadBytes': MAX_UPLOAD_BYTES,
        'presets': CANVAS_PRESETS,
    }


CANVAS_PRESETS = [
    {'id': 'reel', 'label': 'Reel / Short 9:16', 'width': 1080, 'height': 1920},
    {'id': 'portrait', 'label': 'Portrait 4:5', 'width': 1080, 'height': 1350},
    {'id': 'square', 'label': 'Square 1:1', 'width': 1080, 'height': 1080},
    {'id': 'landscape', 'label': 'Landscape 16:9', 'width': 1920, 'height': 1080},
]


# ---------------------------------------------------------------- media library

def _meta_path(media_id: str) -> Path:
    return MEDIA_DIR / (media_id + '.json')


def media_path(media_id: str) -> Path:
    if not isinstance(media_id, str) or not MEDIA_ID_RE.match(media_id):
        raise VideoError('Unknown media id.')
    path = MEDIA_DIR / media_id
    if not path.is_file():
        raise VideoError('That media file is no longer in the library.')
    return path


def load_meta(media_id: str) -> dict[str, Any]:
    media_path(media_id)
    try:
        return json.loads(_meta_path(media_id).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        raise VideoError('Media metadata is missing; upload the file again.') from exc


def owned_meta(media_id: str, owner: str = '') -> dict[str, Any]:
    """The facts of a file, for the account it belongs to. Anyone else hears what they would hear of a file that never was."""
    meta = load_meta(media_id)
    if meta.get('owner', '') != owner:
        raise VideoError('That media file is no longer in the library.')
    return meta


def list_media(owner: str = '') -> list[dict[str, Any]]:
    """`owner` is a Studio workspace; files without one are DOOM's."""
    if not MEDIA_DIR.is_dir():
        return []
    items = []
    for meta_file in MEDIA_DIR.glob('*.json'):
        if '.words' in meta_file.name:  # remembered speech, not a file of its own
            continue
        try:
            meta = json.loads(meta_file.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if meta.get('owner', '') == owner and (MEDIA_DIR / meta.get('id', '')).is_file():
            items.append(meta)
    items.sort(key=lambda m: m.get('created', 0), reverse=True)
    return items


def delete_media(media_id: str, owner: str = '') -> None:
    owned_meta(media_id, owner)
    path = media_path(media_id)
    for extra in (path, _meta_path(media_id), *MEDIA_DIR.glob(media_id + '.*')):
        try:
            extra.unlink()
        except FileNotFoundError:
            pass


def _clean_name(name: str) -> str:
    name = Path(str(name or 'media')).name
    name = re.sub(r'[^\w .()-]+', '', name).strip() or 'media'
    return name[:120]


def probe(path: Path) -> dict[str, Any]:
    out = subprocess.run(
        [ffprobe_bin(), '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if out.returncode != 0:
        raise VideoError('This file could not be read as audio or video.')
    data = json.loads(out.stdout or '{}')
    streams = data.get('streams') or []
    v = next((s for s in streams if s.get('codec_type') == 'video' and not (s.get('disposition') or {}).get('attached_pic')), None)
    a = next((s for s in streams if s.get('codec_type') == 'audio'), None)
    duration = 0.0
    for candidate in ((data.get('format') or {}).get('duration'), (v or {}).get('duration'), (a or {}).get('duration')):
        try:
            duration = float(candidate)
            if duration > 0:
                break
        except (TypeError, ValueError):
            continue
    info: dict[str, Any] = {'duration': round(duration, 3), 'hasAudio': a is not None, 'hasVideo': v is not None}
    if v is not None:
        w, h = int(v.get('width') or 0), int(v.get('height') or 0)
        rotation = 0
        for side in v.get('side_data_list') or []:
            if 'rotation' in side:
                rotation = int(float(side['rotation']))
        rotation = rotation or int(float((v.get('tags') or {}).get('rotate', 0) or 0))
        if abs(rotation) % 180 == 90:
            w, h = h, w
        info.update({'width': w, 'height': h, 'codec': v.get('codec_name', ''), 'pixFmt': v.get('pix_fmt', '')})
    return info


def _run_quiet(args: list[str], timeout: int) -> bool:
    try:
        return subprocess.run(args, capture_output=True, timeout=timeout).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def save_upload(stream: BinaryIO, length: int, filename: str, owner: str = '') -> dict[str, Any]:
    """Stream an upload to the library, probe it and build its thumbnail/proxy."""
    if length <= 0:
        raise VideoError('The upload is empty.')
    if length > MAX_UPLOAD_BYTES:
        raise VideoError('Files over 2 GB are not supported.')
    name = _clean_name(filename)
    ext = Path(name).suffix.lower()
    if ext in MODEL_EXT and length > studio_glb.MAX_BYTES:
        raise VideoError('GLB files must be at most 32 MiB.')
    if ext == '.jpeg':
        ext = '.jpg'
    if ext not in VIDEO_EXT | AUDIO_EXT | IMAGE_EXT | MODEL_EXT:
        raise VideoError(f'Unsupported file type "{ext or "?"}". Use MP4, MOV, WebM, MP3, WAV, M4A, PNG, JPG, WebP or GLB.')
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    media_id = uuid.uuid4().hex + ext
    path = MEDIA_DIR / media_id
    remaining = length
    try:
        with path.open('wb') as fh:
            while remaining > 0:
                chunk = stream.read(min(1024 * 1024, remaining))
                if not chunk:
                    raise VideoError('The upload was interrupted.')
                fh.write(chunk)
                remaining -= len(chunk)
        meta = _describe(path, media_id, name, ext)
        if owner:
            meta['owner'] = owner
    except Exception:
        for leftover in (path, *MEDIA_DIR.glob(media_id + '.*')):
            leftover.unlink(missing_ok=True)
        raise
    _meta_path(media_id).write_text(json.dumps(meta), encoding='utf-8')
    return meta


def keep(path: Path, media_id: str, name: str, owner: str = '', **more: Any) -> dict[str, Any]:
    """Put a file that the Studio itself made in the media folder into the library."""
    meta = {**_describe(path, media_id, _clean_name(name), path.suffix.lower()), **more}
    if owner:
        meta['owner'] = owner
    _meta_path(media_id).write_text(json.dumps(meta), encoding='utf-8')
    return meta


def _describe(path: Path, media_id: str, name: str, ext: str) -> dict[str, Any]:
    meta: dict[str, Any] = {'id': media_id, 'name': name, 'size': path.stat().st_size, 'created': time.time()}
    if ext in MODEL_EXT:
        try:
            return {**meta, **studio_glb.describe(path)}
        except ValueError as exc:
            raise VideoError(str(exc)) from exc
    if ext in IMAGE_EXT:
        try:
            with Image.open(path) as im:
                im.verify()
            with Image.open(path) as im:
                w, h = im.size
        except Exception as exc:
            raise VideoError('This image could not be opened.') from exc
        if w * h > 60_000_000:
            raise VideoError('Images over 60 megapixels are not supported.')
        meta.update({'kind': 'image', 'width': w, 'height': h, 'duration': 0, 'hasAudio': False})
        return meta
    info = probe(path)
    if info['hasVideo'] and ext in VIDEO_EXT:
        kind = 'video'
    elif info['hasAudio']:
        kind = 'audio'
    else:
        raise VideoError('No playable audio or video stream was found in this file.')
    if info['duration'] <= 0:
        raise VideoError('Could not read the duration of this file.')
    meta.update(info)
    meta['kind'] = kind
    if kind == 'video':
        thumb = MEDIA_DIR / (media_id + '.thumb.jpg')
        at = min(1.0, info['duration'] / 3)
        if _run_quiet([ffmpeg_bin(), '-v', 'error', '-y', '-ss', f'{at:.3f}', '-i', str(path), '-frames:v', '1',
                       '-vf', 'scale=320:-2', '-q:v', '4', str(thumb)], 60):
            meta['thumb'] = True
        needs_proxy = info.get('codec') not in BROWSER_VIDEO_CODECS or ext in {'.mkv', '.avi'} \
            or str(info.get('pixFmt', '')).startswith(('yuv422', 'yuv444')) or '10' in str(info.get('pixFmt', ''))
        if needs_proxy:
            proxy = MEDIA_DIR / (media_id + '.proxy.mp4')
            ok = _run_quiet([ffmpeg_bin(), '-v', 'error', '-y', '-i', str(path), '-vf', 'scale=-2:min(720\\,ih)',
                             '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26', '-pix_fmt', 'yuv420p',
                             '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(proxy)], 1800)
            meta['proxy'] = ok
    return meta


def preview_file(media_id: str) -> Path:
    """The file the browser should play: a proxy when the original can't play in Chrome."""
    path = media_path(media_id)
    proxy = MEDIA_DIR / (media_id + '.proxy.mp4')
    return proxy if proxy.is_file() else path


def thumb_file(media_id: str) -> Path:
    path = media_path(media_id)
    thumb = MEDIA_DIR / (media_id + '.thumb.jpg')
    if thumb.is_file():
        return thumb
    if path.suffix.lower() in IMAGE_EXT:
        return path
    raise VideoError('No thumbnail for this media.')


def peaks(media_id: str) -> Path:
    """How loud a file is, 50 values a second, one byte each. Made once, for the waveform on the timeline."""
    path, meta = media_path(media_id), load_meta(media_id)
    out = MEDIA_DIR / f'{media_id}.peaks'
    if out.is_file():
        return out
    if not meta.get('hasAudio'):
        raise VideoError('This file has no sound.')
    raw = subprocess.run([ffmpeg_bin(), '-v', 'error', '-nostdin', '-i', str(path), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
                         capture_output=True, timeout=300).stdout
    import array
    sound = array.array('h', raw[:len(raw) // 2 * 2])
    data = bytes(min(255, max(max(part), -min(part)) // 128) for part in (sound[i:i + 160] for i in range(0, len(sound), 160)))
    _finish(out, data)
    return out


def strip(media_id: str) -> Path:
    """Twenty small pictures spread over a video, side by side."""
    path, meta = media_path(media_id), load_meta(media_id)
    out = MEDIA_DIR / f'{media_id}.strip.jpg'
    if out.is_file():
        return out
    if meta.get('kind') != 'video':
        raise VideoError('Only videos have a film strip.')
    part = out.with_suffix('.part.jpg')
    if not _run_quiet([ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-i', str(path), '-an', '-vf',
                       f"fps={20 / max(0.5, float(meta['duration'])):.5f}:round=up,scale=-2:68,tile=20x1", '-frames:v', '1', '-q:v', '5', str(part)], 300):
        raise VideoError('The film strip could not be made.')
    part.replace(out)
    return out


def _finish(out: Path, data: bytes) -> None:
    part = out.with_name(f'{out.name}.{uuid.uuid4().hex}.part')
    part.write_bytes(data)
    part.replace(out)


def mime_for(path: Path) -> str:
    if path.name.endswith('.thumb.jpg'):
        return 'image/jpeg'
    return MIME.get(path.suffix.lower(), 'application/octet-stream')


# ---------------------------------------------------------------- frame sequences

def create_sequence() -> dict[str, Any]:
    _prune_sequences()
    seq_id = uuid.uuid4().hex
    (SEQ_DIR / seq_id).mkdir(parents=True, exist_ok=True)
    return {'id': seq_id}


def _seq_dir(seq_id: Any) -> Path:
    if not isinstance(seq_id, str) or not SEQ_RE.match(seq_id):
        raise VideoError('Unknown frame sequence.')
    path = SEQ_DIR / seq_id
    if not path.is_dir():
        raise VideoError('That frame sequence no longer exists; export again.')
    return path


def save_frame(seq_id: str, index: Any, stream: BinaryIO, length: int) -> None:
    folder = _seq_dir(seq_id)
    try:
        n = int(index)
    except (TypeError, ValueError) as exc:
        raise VideoError('Frame number must be an integer.') from exc
    if not 0 <= n < MAX_SEQ_FRAMES:
        raise VideoError('Frame number is out of range.')
    if not 0 < length <= MAX_FRAME_BYTES:
        raise VideoError('Frame is empty or too large.')
    data = stream.read(length)
    kind = 'png' if data.startswith(b'\x89PNG\r\n\x1a\n') else 'jpg' if data.startswith(b'\xff\xd8\xff') else ''
    if len(data) != length or not kind:
        raise VideoError('Frames must be PNG or JPEG images.')
    (folder / f'{n:05d}.{kind}').write_bytes(data)


def save_stream(seq_id: str, stream: BinaryIO, length: int) -> None:
    """The finished picture as raw H.264, encoded in the person's own browser. The server only adds the sound."""
    folder = _seq_dir(seq_id)
    if not 0 < length <= MAX_UPLOAD_BYTES:
        raise VideoError('The video is empty or too large.')
    part, left = folder / 'stream.part', length
    try:
        with part.open('wb') as file:
            while left:
                data = stream.read(min(1024 * 1024, left))
                if not data:
                    raise VideoError('The upload stopped early; export again.')
                if left == length and not data.startswith((b'\0\0\0\1', b'\0\0\1')):
                    raise VideoError('That is not an H.264 video stream.')
                file.write(data)
                left -= len(data)
        part.replace(folder / 'stream.h264')
    finally:
        part.unlink(missing_ok=True)


def _stream_info(path: Path) -> tuple[int, int, int]:
    out = subprocess.run([ffprobe_bin(), '-v', 'error', '-f', 'h264', '-count_packets', '-select_streams', 'v:0', '-show_entries',
                          'stream=width,height,nb_read_packets', '-of', 'json', str(path)], capture_output=True, text=True, timeout=120)
    try:
        s = json.loads(out.stdout)['streams'][0]
        return int(s['width']), int(s['height']), int(s['nb_read_packets'])
    except (ValueError, KeyError, IndexError) as exc:
        raise VideoError('The video from this browser could not be read; export again.') from exc


def _seq_type(folder: Path) -> str:
    return 'jpg' if (folder / '00000.jpg').is_file() else 'png'


def _prune_sequences(max_age: float = 6 * 3600) -> None:
    if not SEQ_DIR.is_dir():
        return
    now = time.time()
    for folder in SEQ_DIR.iterdir():
        try:
            if folder.is_dir() and now - folder.stat().st_mtime > max_age:
                shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            pass


# ---------------------------------------------------------------- spec validation

def _num(value: Any, lo: float, hi: float, default: float | None = None, label: str = 'value') -> float:
    if value is None and default is not None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise VideoError(f'{label} must be a number.')
    value = float(value)
    if not (lo <= value <= hi):
        raise VideoError(f'{label} must be between {lo:g} and {hi:g}.')
    return value


# How hard ffmpeg works: fast for a draft to check, best for the file that gets posted. The bit-rate cap grows with the picture,
# so 4K is not squeezed into what a 1080p reel needs.
EXPORT_SPEEDS = {'fast': ('veryfast', '23'), 'normal': ('medium', '19'), 'best': ('slow', '17')}


def _rate_cap(w: int, h: int) -> int:
    return int(min(80, max(8, 20 * w * h / (1080 * 1920))))


def validate_spec(spec: Any, lookup: Callable[[str], dict[str, Any]] = load_meta) -> dict[str, Any]:
    if not isinstance(spec, dict):
        raise VideoError('The timeline is missing.')
    canvas = spec.get('canvas') or {}
    width = int(_num(canvas.get('width'), 240, 3840, label='Canvas width'))
    height = int(_num(canvas.get('height'), 240, 3840, label='Canvas height'))
    width -= width % 2
    height -= height % 2
    fps = int(_num(canvas.get('fps'), 12, 60, 30, 'Frame rate'))
    bg = canvas.get('background') or '#000000'
    if not isinstance(bg, str) or not COLOR_RE.match(bg):
        raise VideoError('Background must be a #rrggbb colour.')
    clips_in, audio_in = spec.get('clips') or [], spec.get('audio') or []
    if not isinstance(clips_in, list) or not isinstance(audio_in, list):
        raise VideoError('Clips must be lists.')
    if len(clips_in) + len(audio_in) > MAX_CLIPS:
        raise VideoError(f'At most {MAX_CLIPS} clips per export.')

    clips: list[dict[str, Any]] = []
    for i, c in enumerate(clips_in, 1):
        if not isinstance(c, dict):
            raise VideoError(f'Clip {i} is invalid.')
        kind = c.get('kind')
        start = _num(c.get('start'), 0, MAX_DURATION, label=f'Clip {i} start')
        dur = _num(c.get('duration'), 0.05, MAX_DURATION, label=f'Clip {i} duration')
        fade_in = _num(c.get('fadeIn'), 0, 10, 0, f'Clip {i} fade in')
        fade_out = _num(c.get('fadeOut'), 0, 10, 0, f'Clip {i} fade out')
        item: dict[str, Any] = {'kind': kind, 'start': start, 'duration': dur,
                                'fadeIn': min(fade_in, dur), 'fadeOut': min(fade_out, dur)}
        if kind in ('video', 'image'):
            meta = lookup(c.get('media'))
            if meta.get('kind') != kind:
                raise VideoError(f'Clip {i} does not match its media type.')
            item['media'] = meta['id']
            item['fit'] = c.get('fit') if c.get('fit') in ('cover', 'contain', 'blur') else 'cover'
            item['motion'] = c.get('motion') if c.get('motion') in ('none', 'zoom-in', 'zoom-out') else 'none'
            if kind == 'video':
                src_in = _num(c.get('in'), 0, MAX_DURATION, 0, f'Clip {i} in-point')
                total = float(meta.get('duration') or 0)
                if src_in >= total:
                    raise VideoError(f'Clip {i} starts after the end of its video.')
                item['in'] = src_in
                item['duration'] = min(dur, total - src_in)
                item['volume'] = _num(c.get('volume'), 0, 2, 1, f'Clip {i} volume')
                item['audio'] = bool(meta.get('hasAudio')) and not c.get('muted') and item['volume'] > 0
        elif kind == 'overlay':
            png = c.get('png')
            if not isinstance(png, str) or not png.startswith('data:image/png;base64,'):
                raise VideoError(f'Overlay {i} has no rendered image.')
            raw = png.split(',', 1)[1]
            if len(raw) * 3 // 4 > MAX_OVERLAY_BYTES:
                raise VideoError(f'Overlay {i} is too large.')
            try:
                item['pngBytes'] = base64.b64decode(raw, validate=True)
            except ValueError as exc:
                raise VideoError(f'Overlay {i} image is corrupt.') from exc
            item['anim'] = c.get('anim') if c.get('anim') in ('none', 'slide-up', 'slide-left') else 'none'
        elif kind == 'stream':
            folder = _seq_dir(c.get('seq'))
            frames = int(_num(c.get('frames'), 1, MAX_SEQ_FRAMES, label='Frame count'))
            if len(clips_in) != 1 or start != 0 or not (folder / 'stream.h264').is_file():
                raise VideoError('An encoded video must be the only picture of an export.')
            if _stream_info(folder / 'stream.h264') != (width, height, frames):
                raise VideoError('The video from this browser is not complete; export again.')
            item.update({'seq': c['seq'], 'frames': frames})
        elif kind == 'sequence':
            folder = _seq_dir(c.get('seq'))
            frames = int(_num(c.get('frames'), 1, MAX_SEQ_FRAMES, label=f'Clip {i} frame count'))
            for n in range(frames):
                if not (folder / f'{n:05d}.{_seq_type(folder)}').is_file():
                    raise VideoError(f'Clip {i} is missing rendered frame {n}; export again.')
            item.update({'seq': c['seq'], 'frames': frames, 'type': _seq_type(folder),
                         'x': int(_num(c.get('x'), -8000, 8000, 0, f'Clip {i} x')),
                         'y': int(_num(c.get('y'), -8000, 8000, 0, f'Clip {i} y'))})
        else:
            raise VideoError(f'Clip {i} has an unknown kind.')
        clips.append(item)

    audio: list[dict[str, Any]] = []
    for i, a in enumerate(audio_in, 1):
        if not isinstance(a, dict):
            raise VideoError(f'Audio clip {i} is invalid.')
        meta = lookup(a.get('media'))
        if not meta.get('hasAudio'):
            raise VideoError(f'Audio clip {i} has no sound.')
        start = _num(a.get('start'), 0, MAX_DURATION, label=f'Audio {i} start')
        dur = _num(a.get('duration'), 0.05, MAX_DURATION, label=f'Audio {i} duration')
        src_in = _num(a.get('in'), 0, MAX_DURATION, 0, f'Audio {i} in-point')
        total = float(meta.get('duration') or 0)
        if src_in >= total:
            raise VideoError(f'Audio clip {i} starts after the end of its file.')
        speed = _num(a.get('speed'), 0.1, 8, 1, f'Audio {i} speed')
        loop = a.get('loop') is True
        if not loop:
            dur = min(dur, (total - src_in) / speed)
        duck = [[_num(v, 0, MAX_DURATION, 0, 'Quiet part') for v in part[:2]] for part in (a.get('duck') or [])[:200]]
        gain = [[_num(p[0], 0, MAX_DURATION, 0, 'Volume point'), _num(p[1], 0, 4, 1, 'Volume level')] for p in (a.get('gain') or [])[:200]]
        audio.append({'loop': total if loop else 0, 'fx': studio_sound.clean(a.get('fx')), 'gain': sorted(gain, key=lambda p: p[0]), 'media': meta['id'], 'start': start, 'duration': dur, 'in': src_in, 'speed': speed,
                      'duck': duck, 'duckTo': _num(a.get('duckTo'), 0, 1, 0.3, 'Quiet level'),
                      'volume': _num(a.get('volume'), 0, 2, 1, f'Audio {i} volume'),
                      'fadeIn': min(_num(a.get('fadeIn'), 0, 10, 0, f'Audio {i} fade in'), dur),
                      'fadeOut': min(_num(a.get('fadeOut'), 0, 10, 0, f'Audio {i} fade out'), dur)})

    ends = [c['start'] + c['duration'] for c in clips] + [a['start'] + a['duration'] for a in audio]
    if not ends:
        raise VideoError('Add at least one clip before exporting.')
    total = max(ends)
    if spec.get('duration') is not None:
        total = _num(spec.get('duration'), 0.1, MAX_DURATION, label='Duration')
    if total > MAX_DURATION:
        raise VideoError('Videos longer than 15 minutes are not supported.')
    speed = spec.get('speed') or 'normal'
    if speed not in EXPORT_SPEEDS:
        raise VideoError('Export speed is fast, normal or best.')
    return {'width': width, 'height': height, 'fps': fps, 'background': bg, 'clips': clips,
            'audio': audio, 'total': round(total, 3), 'speed': speed}


# ---------------------------------------------------------------- ffmpeg graph

def _f(v: float) -> str:
    return f'{v:.3f}'.rstrip('0').rstrip('.') or '0'


# Pictures are RGB. Without this, ffmpeg converts them with the old TV matrix while players assume BT.709, and every colour shifts.
TO_709 = 'scale=flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=yuva420p'


def build_command(plan: dict[str, Any], resolve: Callable[[str], Path], overlay_paths: list[Path],
                  out_path: Path, script_path: Path) -> list[str]:
    """Return ffmpeg args for a validated plan; writes the filter graph to script_path."""
    W, H, fps, total = plan['width'], plan['height'], plan['fps'], plan['total']
    bg = '0x' + plan['background'][1:]
    inputs: list[str] = []
    graph: list[str] = [f'color=c={bg}:s={W}x{H}:r={fps}:d={_f(total)},format=rgba,{TO_709}[base0]']
    audio_labels: list[str] = []
    n_in = 0
    base = 'base0'
    overlay_iter = iter(overlay_paths)

    def add_input(args: list[str]) -> int:
        nonlocal n_in
        inputs.extend(args)
        n_in += 1
        return n_in - 1

    ready = plan['clips'][0] if plan['clips'] and plan['clips'][0]['kind'] == 'stream' else None
    if ready:  # already encoded: copied as it is, only the sound is made here
        graph.clear()
        add_input(['-f', 'h264', '-framerate', str(fps), '-i', str(SEQ_DIR / ready['seq'] / 'stream.h264')])
    for i, c in enumerate([] if ready else plan['clips']):
        dur, start = c['duration'], c['start']
        fades = []
        if c['fadeIn'] > 0:
            fades.append(f"fade=t=in:st=0:d={_f(c['fadeIn'])}:alpha=1")
        if c['fadeOut'] > 0:
            fades.append(f"fade=t=out:st={_f(max(0, dur - c['fadeOut']))}:d={_f(c['fadeOut'])}:alpha=1")
        shift = f'setpts=PTS-STARTPTS+{_f(start)}/TB'
        enable = f"enable='between(t,{_f(start)},{_f(start + dur)})'"
        if c['kind'] == 'sequence':
            folder, ext = SEQ_DIR / c['seq'], c.get('type', 'png')
            if c['frames'] == 1:
                idx = add_input(['-loop', '1', '-framerate', str(fps), '-t', _f(dur), '-i', str(folder / f'00000.{ext}')])
            else:
                idx = add_input(['-framerate', str(fps), '-start_number', '0', '-i', str(folder / f'%05d.{ext}')])
            graph.append(','.join([f'[{idx}:v]format=rgba', *fades, shift, TO_709]) + f'[c{i}]')
            graph.append(f"[{base}][c{i}]overlay=x={c['x']}:y={c['y']}:eof_action=pass:{enable}[base{i + 1}]")
            base = f'base{i + 1}'
            continue
        if c['kind'] == 'overlay':
            idx = add_input(['-loop', '1', '-framerate', str(fps), '-t', _f(dur), '-i', str(next(overlay_iter))])
            chain = [f'[{idx}:v]format=rgba', *fades, shift, TO_709]
            graph.append(','.join(chain) + f'[c{i}]')
            x, y = '0', '0'
            rel = f'(t-{_f(start)})'
            if c['anim'] == 'slide-up':
                y = f"'if(lt({rel},0.5),{H // 14}*pow(1-{rel}/0.5,3),0)'"
            elif c['anim'] == 'slide-left':
                x = f"'if(lt({rel},0.5),{W // 10}*pow(1-{rel}/0.5,3),0)'"
            graph.append(f'[{base}][c{i}]overlay=x={x}:y={y}:eval=frame:eof_action=pass:{enable}[base{i + 1}]')
            base = f'base{i + 1}'
            continue

        src = str(resolve(c['media']))
        if c['kind'] == 'video':
            idx = add_input(['-ss', _f(c['in']), '-t', _f(dur), '-i', src])
            head = f'[{idx}:v]fps={fps},setpts=PTS-STARTPTS'
        else:
            idx = add_input(['-loop', '1', '-framerate', str(fps), '-t', _f(dur), '-i', src])
            head = f'[{idx}:v]setpts=PTS-STARTPTS,format=rgba,{TO_709}'
        cover = f'scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1'
        contain = f'scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,' \
                  f'pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black@0,setsar=1'
        if c['fit'] == 'blur':
            graph.append(f'{head},split=2[bgs{i}][fgs{i}]')
            graph.append(f'[bgs{i}]scale={W // 4}:{H // 4}:force_original_aspect_ratio=increase,crop={W // 4}:{H // 4},'
                         f'boxblur=12:2,scale={W}:{H},eq=brightness=-0.08,setsar=1[bgb{i}]')
            graph.append(f'[fgs{i}]{contain}[fgc{i}]')
            graph.append(f'[bgb{i}][fgc{i}]overlay=0:0,format=yuva420p[fit{i}]')
        else:
            graph.append(f"{head},{cover if c['fit'] == 'cover' else contain},format=yuva420p[fit{i}]")
        tail = [*fades, shift]
        if c['motion'] != 'none':
            frames = max(1, round(dur * fps))
            amount = 0.12
            z = f"1+{amount}*on/{frames}" if c['motion'] == 'zoom-in' else f"1+{amount}-{amount}*on/{frames}"
            graph.append(f"[fit{i}]scale={W * 2}:{H * 2},zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
                         f":d=1:s={W}x{H}:fps={fps},format=yuva420p,{','.join(tail)}[c{i}]")
        else:
            graph.append(f"[fit{i}]{','.join(tail)}[c{i}]")
        graph.append(f'[{base}][c{i}]overlay=eof_action=pass:{enable}[base{i + 1}]')
        base = f'base{i + 1}'
        if c['kind'] == 'video' and c.get('audio'):
            audio_labels.append(_audio_chain(graph, idx, c, f'va{i}'))

    for j, a in enumerate(plan['audio']):
        idx = add_input([*([] if a.get('loop') else ['-ss', _f(a['in']), '-t', _f(a['duration'] * a.get('speed', 1))]), '-i', str(resolve(a['media']))])
        audio_labels.append(_audio_chain(graph, idx, a, f'ma{j}'))

    if not ready:
        graph.append(f'[{base}]format=yuv420p[vout]')
    if audio_labels:
        mix = ''.join(f'[{l}]' for l in audio_labels)
        graph.append(f'{mix}amix=inputs={len(audio_labels)}:normalize=0:dropout_transition=0,'
                     f'apad=pad_dur={_f(total)},atrim=0:{_f(total)},alimiter=limit=0.97[aout]')
    else:
        graph.append(f'anullsrc=r=48000:cl=stereo,atrim=0:{_f(total)}[aout]')
    script_path.write_text(';\n'.join(graph), encoding='utf-8')
    if ready:
        return [ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', '-nostats',
                *inputs, *_graph_from(script_path), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy',
                '-bsf:v', 'h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1,'
                f'setts=ts=N/({fps}*TB):duration=1/({fps}*TB)', '-color_range', 'tv',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', str(out_path)]
    return [ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', '-nostats',
            *inputs, *_graph_from(script_path), '-map', '[vout]', '-map', '[aout]',
            '-c:v', 'libx264', '-preset', EXPORT_SPEEDS[plan.get('speed', 'normal')][0], '-crf', EXPORT_SPEEDS[plan.get('speed', 'normal')][1],
            '-maxrate', f'{_rate_cap(W, H)}M', '-bufsize', f'{2 * _rate_cap(W, H)}M',  # grain would otherwise make files too large to post
            '-pix_fmt', 'yuv420p', '-r', str(fps),
            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
            '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', _f(total), str(out_path)]


# ---------------------------------------------------------------- background loops

LOOP_FORMATS = ('mp4', 'webm')


def validate_loop(raw: Any) -> dict[str, Any]:
    """An artistic background drawn frame by frame: no timeline, no sound, exact colours."""
    if not isinstance(raw, dict) or raw.get('format') not in LOOP_FORMATS:
        raise VideoError('Choose MP4 or WebM for the loop.')
    folder = _seq_dir(raw.get('seq'))
    frames = int(_num(raw.get('frames'), 2, MAX_SEQ_FRAMES, label='Frame count'))
    ext = _seq_type(folder)
    if any(not (folder / f'{n:05d}.{ext}').is_file() for n in range(frames)):
        raise VideoError('Some frames of the loop are missing; export again.')
    fps = int(_num(raw.get('fps'), 12, 60, 30, 'Frame rate'))
    return {'seq': raw['seq'], 'frames': frames, 'type': ext, 'fps': fps, 'format': raw['format'],
            'width': int(_num(raw.get('width'), 240, 3840, label='Width')) // 2 * 2,
            'height': int(_num(raw.get('height'), 240, 3840, label='Height')) // 2 * 2,
            'total': round(frames / fps, 3), 'clips': [{'kind': 'sequence', 'seq': raw['seq']}]}


def build_loop_command(plan: dict[str, Any], out_path: Path) -> list[str]:
    # The frames are sRGB. Saying so, and converting to BT.709, keeps the video's colours the same as the still's.
    source = 'in_color_matrix=bt601:in_range=full:' if plan['type'] == 'jpg' else ''
    video = f"scale={plan['width']}:{plan['height']}:flags=lanczos+accurate_rnd+full_chroma_int:{source}out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1," \
            'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv'
    codec = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart'] if plan['format'] == 'mp4' \
        else ['-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1']
    return [ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', '-nostats',
            '-framerate', str(plan['fps']), '-start_number', '0', '-i', str(SEQ_DIR / plan['seq'] / f"%05d.{plan['type']}"),
            '-frames:v', str(plan['frames']), '-vf', video, *codec, '-colorspace', 'bt709', '-color_primaries', 'bt709',
            '-color_trc', 'bt709', '-an', str(out_path)]


def _tempo(speed: float) -> list[str]:
    """Faster or slower without changing the pitch. One step handles 0.5 to 2 cleanly, so larger changes take several."""
    steps = []
    while speed > 2:
        steps.append('atempo=2')
        speed /= 2
    while speed < 0.5:
        steps.append('atempo=0.5')
        speed /= 0.5
    return steps + ([f'atempo={speed:.5f}'] if abs(speed - 1) > 1e-4 else [])


def _audio_chain(graph: list[str], idx: int, c: dict[str, Any], label: str) -> str:
    parts = [f'[{idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS']
    if c.get('loop'):  # the whole file again and again, without a gap; then the part that is heard
        parts.append(f"aloop=loop=-1:size={math.ceil(c['loop'] * 48000) + 4800},asetpts=N/SR/TB,"
                     f"atrim=start={_f(c['in'])}:duration={_f(c['duration'] * c.get('speed', 1))},asetpts=PTS-STARTPTS")
    parts += _tempo(c.get('speed', 1))
    if c.get('fx'):
        parts = studio_sound.write(graph, parts, c['fx'], c['duration'], label, ffmpeg_bin())
    parts.append(f"volume={_f(c['volume'])}")
    if c.get('gain'):  # the clip's own volume curve: straight lines between its points
        parts.append(f"volume='{studio_sound.line(c['gain'])}':eval=frame")
    if c.get('duck'):  # music steps back while someone speaks: 0.3 s down, 0.3 s up, in the clip's own time
        dips = '+'.join(f"max(0,min(1,min((t-{_f(a)})/0.3+1,({_f(b)}-t)/0.3+1)))" for a, b in c['duck'])
        parts.append(f"volume='1-{_f(1 - c['duckTo'])}*min(1,{dips})':eval=frame")
    if c['fadeIn'] > 0:
        parts.append(f"afade=t=in:st=0:d={_f(c['fadeIn'])}")
    if c['fadeOut'] > 0:
        parts.append(f"afade=t=out:st={_f(max(0, c['duration'] - c['fadeOut']))}:d={_f(c['fadeOut'])}")
    delay = int(round(c['start'] * 1000))
    if delay > 0:
        parts.append(f'adelay={delay}:all=1')
    graph.append(','.join(parts) + f'[{label}]')
    return label


# ---------------------------------------------------------------- export jobs

_jobs: dict[str, dict[str, Any]] = {}
_job_owner: dict[str, str] = {}
_jobs_lock = threading.Lock()


def _safe_stem(name: Any) -> str:
    stem = re.sub(r'[^A-Za-z0-9_-]+', '-', str(name or 'doom-video')).strip('-')[:60]
    return stem or 'doom-video'


def start_export(spec: dict[str, Any], owner: str = '') -> dict[str, Any]:
    loop = isinstance(spec, dict) and spec.get('loop') is not None
    plan = validate_loop(spec['loop']) if loop else validate_spec(spec, lambda media_id: owned_meta(media_id, owner))
    with _jobs_lock:
        if any(j['status'] == 'running' for j in _jobs.values()):
            raise VideoError('An export is already running. Wait for it to finish.')
        job_id = uuid.uuid4().hex[:12]
        EXPORT_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"{_safe_stem(spec.get('name'))}-{time.strftime('%Y%m%d-%H%M%S')}.{plan.get('format', 'mp4')}"
        job = {'id': job_id, 'status': 'running', 'progress': 0.0, 'file': filename, 'error': None,
               'started': time.time(), 'total': plan['total']}
        _jobs[job_id] = job
        _job_owner[job_id] = owner
        if owner:
            (EXPORT_DIR / (filename + '.owner')).write_text(owner, encoding='utf-8')
    threading.Thread(target=_run_export, args=(job, plan), daemon=True).start()
    return dict(job)


def _run_export(job: dict[str, Any], plan: dict[str, Any]) -> None:
    tmp = Path(tempfile.mkdtemp(prefix='doom-video-'))
    out_path = EXPORT_DIR / job['file']
    try:
        overlays = []
        for k, c in enumerate(plan['clips']):
            if c['kind'] == 'overlay':
                p = tmp / f'overlay-{k}.png'
                p.write_bytes(c.pop('pngBytes'))
                overlays.append(p)
        args = build_loop_command(plan, out_path) if 'seq' in plan else \
            build_command(plan, media_path, overlays, out_path, tmp / 'graph.txt')
        proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                encoding='utf-8', errors='replace')
        err_lines: list[str] = []
        threading.Thread(target=lambda: err_lines.extend(proc.stderr), daemon=True).start()
        for line in proc.stdout:
            if line.startswith('out_time_us=') or line.startswith('out_time_ms='):
                try:
                    secs = int(line.split('=', 1)[1]) / 1_000_000
                    job['progress'] = max(0.0, min(0.99, secs / plan['total']))
                except ValueError:
                    pass
        code = proc.wait()
        if code != 0 or not out_path.is_file():
            tail = ''.join(err_lines[-6:]).strip()
            print(f'Video export failed ({code}): {tail}', flush=True)
            raise VideoError('ffmpeg could not render this timeline. ' + (tail[-300:] if tail else ''))
        job.update({'status': 'done', 'progress': 1.0, 'size': out_path.stat().st_size,
                    'elapsed': round(time.time() - job['started'], 1)})
    except Exception as exc:  # report every failure to the polling client
        out_path.unlink(missing_ok=True)
        job.update({'status': 'error', 'error': str(exc) if isinstance(exc, VideoError) else 'Export failed unexpectedly.'})
        if not isinstance(exc, VideoError):
            print(f'Video export crashed: {exc!r}', flush=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        for c in plan['clips']:
            if c['kind'] in ('sequence', 'stream'):
                shutil.rmtree(SEQ_DIR / c['seq'], ignore_errors=True)


def job_status(job_id: str, owner: str = '') -> dict[str, Any]:
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job or _job_owner.get(job_id, '') != owner:
            raise VideoError('Unknown export job.')
        return dict(job)


def export_file(name: str) -> Path:
    if not isinstance(name, str) or not EXPORT_RE.match(name):
        raise VideoError('Unknown export.')
    path = EXPORT_DIR / name
    if not path.is_file():
        raise VideoError('That export no longer exists.')
    return path


def owned_export(name: str, owner: str = '') -> Path:
    path = export_file(name)
    if _export_owner(path) != owner:
        raise VideoError('That export no longer exists.')
    return path


def keep_project(name: str, project: Any) -> None:
    """Keep the timeline beside its video, so a video made through the API can be opened and changed in the editor."""
    path = export_file(name)
    path.with_name(path.name + '.json').write_text(json.dumps(project, ensure_ascii=False), encoding='utf-8')


def export_project(name: str, owner: str = '') -> Path:
    path = export_file(name)
    note = path.with_name(path.name + '.json')
    if _export_owner(path) != owner or not note.is_file():
        raise VideoError('That project no longer exists.')
    return note


def _export_owner(path: Path) -> str:
    note = path.with_name(path.name + '.owner')
    return note.read_text(encoding='utf-8') if note.is_file() else ''


def list_exports(owner: str = '') -> list[dict[str, Any]]:
    if not EXPORT_DIR.is_dir():
        return []
    items = [{'file': p.name, 'project': p.with_name(p.name + '.json').is_file(), 'size': p.stat().st_size, 'created': p.stat().st_mtime} for p in EXPORT_DIR.iterdir()
             if EXPORT_RE.match(p.name) and _export_owner(p) == owner]
    return sorted(items, key=lambda x: x['created'], reverse=True)[:30]
