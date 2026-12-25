"""More clip tools: voice effects, cutting the background out of a video, and finding where to aim the frame.

All of them run on the server with ffmpeg, OpenCV and the rembg model the poster editor already uses, so they work the
same in Docker on Linux. Each makes a new library file or returns numbers; the original file is never changed.
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any

import numpy as np

import studio_video as video
from studio_video import VideoError

# Every chain starts at 48 kHz, so the pitch effects that change the sample rate land on the same note everywhere.
VOICES: dict[str, tuple[str, str, str]] = {
    'robot': ('Robot', 'Flat, buzzing machine voice', "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75,volume=1.6"),
    'deep': ('Deep', 'Lower and heavier', 'asetrate=38400,aresample=48000,atempo=1.25'),
    'high': ('High', 'Higher and lighter, like a cartoon', 'asetrate=64800,aresample=48000,atempo=0.7407'),
    'monster': ('Monster', 'Very low with a growl of echo', 'asetrate=31200,aresample=48000,atempo=1.5385,aecho=0.8:0.6:40|70:0.4|0.3,volume=1.3'),
    'chipmunk': ('Chipmunk', 'Very high and quick', 'asetrate=84000,aresample=48000,atempo=0.5714'),
    'echo': ('Echo', 'Repeats that fade away', 'aecho=0.8:0.85:350|700:0.35|0.2'),
    'hall': ('Big hall', 'Room sound of a large hall', 'aecho=0.8:0.7:60|120|190|280:0.35|0.28|0.2|0.14'),
    'cave': ('Cave', 'Long, dark reflections', 'lowpass=f=5000,aecho=0.8:0.8:180|360|540:0.45|0.32|0.2'),
    'radio': ('Radio', 'Thin, squeezed radio sound', 'highpass=f=500,lowpass=f=3000,acompressor=threshold=-24dB:ratio=6:attack=5:release=100,volume=2'),
    'telephone': ('Telephone', 'Narrow phone line', 'highpass=f=300,lowpass=f=3400,acrusher=bits=10:mode=log:aa=1,volume=1.6'),
    'megaphone': ('Megaphone', 'Loud, bright and a little broken', 'highpass=f=700,lowpass=f=4200,asoftclip=type=tanh,volume=2.2'),
    'alien': ('Alien', 'Wobbling, swirling voice', 'vibrato=f=7:d=0.5,aphaser=type=t:speed=0.8:decay=0.6'),
    'whisper': ('Breathy', 'Airy and soft, like a whisper', 'highpass=f=900,afftdn=nr=10,treble=g=6,volume=1.4'),
    'underwater': ('Under water', 'Muffled and wobbly', 'lowpass=f=700,vibrato=f=4:d=0.25,volume=1.5'),
}
MAX_CUTOUT = 20.0
MAX_REFRAME = 600.0


def _media(media_id: Any, owner: str, sound: bool = False, pictures: bool = False) -> tuple[Path, dict[str, Any]]:
    import studio_clips
    return studio_clips._media(media_id, owner, sound, pictures)


def _part(body: dict[str, Any], meta: dict[str, Any]) -> tuple[float, float]:
    import studio_clips
    return studio_clips._part(body, meta)


def _name(meta: dict[str, Any], what: str, ext: str) -> str:
    stem = str(meta['name']).rpartition('.')[0] or str(meta['name'])
    return f'{stem[:80]} ({what}){ext}'


def _carry(meta: dict[str, Any]) -> dict[str, Any]:
    return {k: meta[k] for k in ('credit', 'needsCredit', 'page', 'voice') if meta.get(k)}


def voice(media_id: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """A copy of the sound with a voice effect. For a video the picture is kept as it is."""
    import studio_clips
    effect = body.get('effect')
    if effect not in VOICES:
        raise VideoError('Choose a voice effect: ' + ', '.join(VOICES) + '.')
    path, meta = _media(media_id, owner, sound=True)
    start, length = _part(body, meta)
    if length > studio_clips.MAX_REMAKE:
        raise VideoError(f'Use at most {studio_clips.MAX_REMAKE:g} seconds for this. Split the clip first.')
    is_video = meta['kind'] == 'video'
    ext = '.mp4' if is_video else '.m4a'
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    new_id = uuid.uuid4().hex + ext
    out = video.MEDIA_DIR / new_id
    picture = (['-c:v', 'copy'] if start == 0 else studio_clips.X264) if is_video else ['-vn']
    try:
        studio_clips._run_in(video.MEDIA_DIR, ['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path), *picture,
                                               '-af', f'aresample=48000,{VOICES[effect][2]},alimiter=limit=0.97', '-ar', '48000',
                                               *studio_clips.AAC, '-t', f'{length:.3f}', out.name])
        return video.keep(out, new_id, _name(meta, VOICES[effect][0].lower() + ' voice', ext), owner, **_carry(meta))
    except Exception:
        out.unlink(missing_ok=True)
        raise


def _rembg_session():
    """The model the poster editor has loaded already, so it is not held in memory twice."""
    main = sys.modules.get('__main__')
    if main is not None and hasattr(main, 'get_session'):
        return main.get_session()
    from rembg import new_session
    global _own_session
    try:
        return _own_session
    except NameError:
        _own_session = new_session('u2net')
        return _own_session


def cutout(media_id: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """The same video with its background taken away: a WebM with a see-through background, at most 20 seconds.

    Every frame goes through the person-and-object model, so it takes about a second per frame on a CPU; the picture is
    made at most 720 pixels tall and 30 frames a second to keep that reasonable.
    """
    from PIL import Image
    from rembg import remove
    path, meta = _media(media_id, owner, pictures=True)
    start, length = _part(body, meta)
    if length > MAX_CUTOUT:
        raise VideoError(f'Use at most {MAX_CUTOUT:g} seconds for this. Cut the part you need first.')
    fps = int(video._num(body.get('fps'), 6, 30, 24, 'Frame rate'))
    soft = bool(body.get('softEdge', True))
    work = Path(tempfile.mkdtemp(prefix='cutout-'))
    new_id = uuid.uuid4().hex + '.webm'
    out = video.MEDIA_DIR / new_id
    try:
        import studio_clips
        studio_clips._run_in(work, ['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path), '-vf',
                                    f"fps={fps},scale=-2:'min(720,ih)'", '-q:v', '2', 'f%05d.jpg'])
        frames = sorted(work.glob('f*.jpg'))
        if not frames:
            raise VideoError('No pictures could be read from this part.')
        session = _rembg_session()
        for frame in frames:
            with Image.open(frame) as im:
                cut = remove(im.convert('RGB'), session=session, post_process_mask=not soft)
            cut.save(work / (frame.stem + '.png'))
            frame.unlink()
        sound = ['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path)] if meta.get('hasAudio') else []
        studio_clips._run_in(work, ['-framerate', str(fps), '-i', 'f%05d.png', *sound, '-map', '0:v',
                                    *(['-map', '1:a', '-c:a', 'libopus', '-b:a', '128k'] if sound else ['-an']),
                                    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '32', '-auto-alt-ref', '0',
                                    '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-shortest', str(out)])
        return video.keep(out, new_id, _name(meta, 'cut out', '.webm'), owner, alpha=True, **_carry(meta))
    except Exception:
        out.unlink(missing_ok=True)
        raise
    finally:
        shutil.rmtree(work, ignore_errors=True)


FACE_MODEL = Path(__file__).resolve().parent / 'models' / 'face_detection_yunet_2023mar.onnx'


def _faces(width: int, height: int):
    """A face finder: returns a function from an RGB picture to face boxes (x, y, w, h).

    YuNet (OpenCV's own small model, models/face_detection_yunet_2023mar.onnx, fetched by fetch_models.py) when it is
    there; else OpenCV 4's older finder; else None, and the subject model does the work.
    """
    import cv2
    if FACE_MODEL.is_file() and hasattr(cv2, 'FaceDetectorYN_create'):
        net = cv2.FaceDetectorYN_create(str(FACE_MODEL), '', (width, height), 0.7, 0.3, 50)

        def yunet(rgb: np.ndarray) -> list[tuple[float, float, float, float]]:
            _, found = net.detect(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
            return [] if found is None else [tuple(map(float, f[:4])) for f in found]
        return cv2, yunet
    if hasattr(cv2, 'CascadeClassifier'):
        haar = cv2.CascadeClassifier(str(Path(cv2.data.haarcascades) / 'haarcascade_frontalface_default.xml'))
        if not haar.empty():
            return cv2, lambda rgb: [tuple(map(float, f)) for f in haar.detectMultiScale(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), 1.1, 5, minSize=(18, 18))]
    return cv2, None


def _subject(rgb: np.ndarray, session) -> tuple[float, float] | None:
    """Where the main person or object is, from the background-removal model: across its middle, a third down from its top,
    which for a person is about the eyes."""
    from PIL import Image
    from rembg import remove
    mask = np.asarray(remove(Image.fromarray(rgb), session=session, only_mask=True), dtype=np.float32) / 255
    if mask.sum() < mask.size * 0.01:
        return None
    rows, cols = np.where(mask > 0.5)
    if not len(rows):
        return None
    h, w = mask.shape
    weight = mask.sum(axis=0)
    x = float((np.arange(w) * weight).sum() / weight.sum()) / w
    top, bottom = rows.min(), rows.max()
    return x, float(top + (bottom - top) * 0.3) / h


def reframe(media_id: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """Where to aim a frame of another shape so the subject stays in it.

    Looks at four pictures a second: a face, else the main person or object, else where things move, else the middle.
    The aim is smoothed and only moves when the subject leaves the middle part of the frame, so the camera does not
    twitch. Returns panX and panY keyframes (clip seconds, as the editor uses them) for a clip of this file filling a
    canvas of the given size.
    """
    import subprocess
    path, meta = _media(media_id, owner, pictures=True)
    start, length = _part(body, meta)
    if length > MAX_REFRAME:
        raise VideoError(f'Use at most {MAX_REFRAME:g} seconds for this.')
    cw = video._num(body.get('width'), 64, 3840, 1080, 'Canvas width')
    ch = video._num(body.get('height'), 64, 3840, 1920, 'Canvas height')
    speed = video._num(body.get('speed'), 0.1, 8, 1, 'Speed')
    zoom = video._num(body.get('zoom'), 0.2, 5, 1, 'Zoom')
    sw, sh = float(meta.get('width') or 0), float(meta.get('height') or 0)
    if not sw or not sh:
        raise VideoError('The size of this video could not be read.')
    cover = max(cw / sw, ch / sh) * zoom
    dw, dh = sw * cover, sh * cover
    room_x, room_y = max(0.0, (dw - cw) / (2 * cw)), max(0.0, (dh - ch) / (2 * ch))
    if room_x < 0.002 and room_y < 0.002:
        return {'keys': {}, 'found': 'nothing', 'note': 'The video already fits this shape, so there is nothing to aim.'}
    rate = 4
    # the subject model takes about a third of a second a picture, so it looks less often in long clips
    every = 2 if length <= 30 else 4 if length <= 120 else 8
    small_w = 320
    small_h = int(round(sh * small_w / sw / 2) * 2)
    raw = subprocess.run([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path),
                          '-vf', f'fps={rate},scale={small_w}:{small_h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True, timeout=600).stdout
    size = small_w * small_h * 3
    n = len(raw) // size
    if not n:
        raise VideoError('No pictures could be read from this part.')
    frames = np.frombuffer(raw[:n * size], dtype=np.uint8).reshape(n, small_h, small_w, 3)
    cv2, faces = _faces(small_w, small_h)
    session = None
    points, kinds, last, prev = [], {'face': 0, 'subject': 0, 'motion': 0, 'middle': 0}, None, None
    for i, rgb in enumerate(frames):
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        spot, kind = None, 'middle'
        if faces is not None:
            found = faces(rgb)
            if found:
                x, y, w, h = max(found, key=lambda f: f[2] * f[3])
                spot, kind = ((x + w / 2) / small_w, (y + h * 0.55) / small_h), 'face'
        if spot is None and i % every == 0:
            session = session or _rembg_session()
            got = _subject(rgb, session)
            if got:
                spot, kind = got, 'subject'
        if spot is None and prev is not None and i % every:
            spot, kind = last, ('subject' if last is not None else 'middle')
        if spot is None and prev is not None:
            mass = cv2.GaussianBlur(cv2.absdiff(gray, prev), (9, 9), 0).astype(np.float32)
            mass[mass < 18] = 0
            total = mass.sum()
            if total > small_w * small_h * 0.6:
                ys, xs = np.indices(mass.shape)
                spot, kind = ((xs * mass).sum() / total / small_w, (ys * mass).sum() / total / small_h), 'motion'
        if spot is None:
            spot, kind = last or (0.5, 0.5), 'middle' if last is None else kind
        kinds[kind] += 1
        points.append(spot)
        last, prev = spot, gray
    # smooth: a dead zone in the middle of the frame, then an easy follow
    aim = np.array(points[0], dtype=np.float64)
    zone_x = 0.18 * cw / dw
    zone_y = 0.18 * ch / dh
    path_out = []
    for spot in points:
        spot = np.array(spot)
        off = spot - aim
        if abs(off[0]) > zone_x:
            aim[0] += (off[0] - np.sign(off[0]) * zone_x) * 0.6
        if abs(off[1]) > zone_y:
            aim[1] += (off[1] - np.sign(off[1]) * zone_y) * 0.6
        path_out.append(aim.copy())
    keys_x, keys_y = [], []
    for i, (fx, fy) in enumerate(path_out):
        t = round(i / rate / speed, 3)
        px = float(np.clip(-(fx - 0.5) * dw / cw, -room_x, room_x))
        py = float(np.clip(-(fy - 0.5) * dh / ch, -room_y, room_y))
        keys_x.append({'t': t, 'v': round(px, 4), 'e': 'smooth'})
        keys_y.append({'t': t, 'v': round(py, 4), 'e': 'smooth'})

    def thin(keys: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Keeps a key only where the aim changes, so the result stays light to edit."""
        if len(keys) < 3:
            return keys
        kept = [keys[0]]
        for a, b in zip(keys[1:-1], keys[2:]):
            if abs(a['v'] - kept[-1]['v']) > 0.004 or abs(b['v'] - a['v']) > 0.004:
                kept.append(a)
        kept.append(keys[-1])
        return kept[:400]
    keys: dict[str, Any] = {}
    if room_x >= 0.002:
        keys['panX'] = thin(keys_x)
    if room_y >= 0.002:
        keys['panY'] = thin(keys_y)
    found = max(kinds, key=kinds.get)
    return {'keys': keys, 'found': found, 'frames': n,
            'note': {'face': 'Followed the face.', 'subject': 'Followed the main person or object.', 'motion': 'Nothing stood out, so it followed the movement.',
                     'middle': 'Nothing clear to follow, so it stays in the middle.'}[found]}


MAX_LUT = 33


def parse_cube(text: Any, name: str = 'Colour table') -> dict[str, Any]:
    """A .cube colour table as the project keeps it: {name, size, data}, data being base64 RGB bytes, red changing fastest.

    The same as the editor's reader (video-pro.js parseCube): tables bigger than 33 a side are resampled to 33, and
    values are scaled from DOMAIN_MIN..DOMAIN_MAX to 0..255.
    """
    import base64
    if not isinstance(text, str) or not text.strip() or len(text) > 40_000_000:
        raise VideoError('Send the text of a .cube colour table.')
    size, lo, hi, title, vals = 0, [0.0] * 3, [1.0] * 3, '', []
    try:
        for raw in text.splitlines():
            line = raw.split('#', 1)[0].strip()
            if not line:
                continue
            w = line.split()
            if w[0] == 'TITLE':
                title = line[5:].strip().strip('"')
            elif w[0] == 'LUT_3D_SIZE':
                size = int(float(w[1]))
            elif w[0] == 'LUT_1D_SIZE':
                raise VideoError('This is a 1D table. Use a 3D .cube file.')
            elif w[0] == 'DOMAIN_MIN':
                lo = [float(x) for x in w[1:4]]
            elif w[0] == 'DOMAIN_MAX':
                hi = [float(x) for x in w[1:4]]
            elif len(w) >= 3 and (w[0][0].isdigit() or w[0][0] in '+-.'):
                vals.extend(float(x) for x in w[:3])
    except (ValueError, IndexError) as exc:
        raise VideoError('The table has numbers that cannot be read.') from exc
    if not 2 <= size <= 256:
        raise VideoError('The file does not say its size (LUT_3D_SIZE).')
    if len(vals) != size ** 3 * 3:
        raise VideoError(f'The table should have {size ** 3} colours and has {len(vals) // 3}.')
    grid = np.array(vals, dtype=np.float64).reshape(size, size, size, 3)  # [b][g][r][c]
    n = min(size, MAX_LUT)
    if n != size:
        pos = np.arange(n) * (size - 1) / (n - 1)
        i0 = np.floor(pos).astype(int)
        i1 = np.minimum(i0 + 1, size - 1)
        f = pos - i0
        for axis in range(3):
            a = np.take(grid, i0, axis=axis)
            b = np.take(grid, i1, axis=axis)
            shape = [1, 1, 1, 1]
            shape[axis] = n
            grid = a + (b - a) * f.reshape(shape)
    span = np.array(hi) - np.array(lo)
    span[span == 0] = 1
    out = np.clip((grid - np.array(lo)) / span, 0, 1)
    data = np.round(out * 255).astype(np.uint8).tobytes()
    return {'name': str(title or name)[:80], 'size': n, 'data': base64.b64encode(data).decode('ascii')}


TOOLS = {'voice': voice, 'cutout': cutout, 'reframe': reframe}


def run(what: str, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    if what == 'reframe':
        return reframe(body.get('media'), body, owner)
    return {'media': TOOLS[what](body.get('media'), body, owner)}


def catalog() -> dict[str, Any]:
    return {'voiceEffects': [{'id': k, 'name': v[0], 'about': v[1]} for k, v in VOICES.items()]}
