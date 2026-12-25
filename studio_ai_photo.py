"""Photo tools: magic eraser, generative fill, expand, enlarge and picture generation.

  erase     LaMa, on this server, offline (models/inpainting_lama_2025jan.onnx). Only painted pixels change.
  fill      the painted area becomes what the words describe; the rest of the picture is kept pixel for pixel
  expand    more picture around the edges: LaMa offline, or the image service when words describe what to add
  upscale   enlarge 2x to 4x with Lanczos and careful sharpening. It is not an AI upscaler: it adds no new detail.
  generate  a new picture from words
The image service for fill, smart expand and generate is Gemini when GEMINI_API_KEY (or a key set in the Studio) is
there, otherwise Qwen's public Hugging Face Space (HF_TOKEN raises its daily quota). Both are outside services:
the picture and the words are sent to them.
"""
from __future__ import annotations

import base64
import io
import json
import os
import threading
import urllib.error
import urllib.request
from typing import Any

import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy import ndimage

import background_inpaint
import image_repair
import qwen_repair

MAX_SIDE = 4096
MAX_OUT = 40_000_000
_busy = threading.BoundedSemaphore(2)


class PhotoError(Exception):
    pass


def _picture(value: Any, label: str = 'picture') -> Image.Image:
    if not isinstance(value, str) or not value.startswith(('data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,')):
        raise PhotoError(f'Send the {label} as a PNG, JPEG or WebP data URL.')
    if len(value) > 40 * 1024 * 1024:
        raise PhotoError(f'The {label} is too large.')
    try:
        im = Image.open(io.BytesIO(base64.b64decode(value.split(',', 1)[1], validate=True)))
        if im.width * im.height > 60_000_000:
            raise PhotoError(f'The {label} is too large.')
        im = ImageOps.exif_transpose(im)
        im.load()
        return im
    except (OSError, ValueError) as exc:
        raise PhotoError(f'The {label} could not be read.') from exc


def _url(im: Image.Image) -> str:
    out = io.BytesIO()
    if im.mode == 'RGBA' and im.getextrema()[3][0] < 255:
        im.save(out, 'PNG', optimize=True)
        return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()
    im.convert('RGB').save(out, 'JPEG', quality=93, subsampling=0)
    return 'data:image/jpeg;base64,' + base64.b64encode(out.getvalue()).decode()


def _mask(value: Any, size: tuple[int, int]) -> np.ndarray:
    """White (or opaque) where the person painted."""
    m = _picture(value, 'mask')
    if m.mode in ('RGBA', 'LA') and m.getchannel('A').getextrema()[0] < 200:  # painted on a see-through layer
        a = np.asarray(m.getchannel('A').resize(size, Image.NEAREST)) > 40
    else:
        a = np.asarray(m.convert('L').resize(size, Image.NEAREST)) > 127
    if not a.any():
        raise PhotoError('Paint over the part to change first.')
    if a.mean() > 0.92:
        raise PhotoError('Leave some of the picture unpainted, so there is something to work from.')
    return a


def _alpha_of(im: Image.Image) -> Image.Image | None:
    return im.getchannel('A') if im.mode in ('RGBA', 'LA', 'PA') else None


def _box(mask: np.ndarray, grow: float = 1.0, least: int = 192) -> tuple[int, int, int, int]:
    ys, xs = np.nonzero(mask)
    h, w = mask.shape
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    side = max(x1 - x0, y1 - y0)
    pad = max(int(side * grow), least // 2)
    return max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)


# ------------------------------------------------------------------ erase
def erase(image: Any, mask: Any) -> dict[str, Any]:
    im = _picture(image)
    alpha = _alpha_of(im)
    rgb = im.convert('RGB')
    m = ndimage.binary_dilation(_mask(mask, rgb.size), iterations=max(2, round(min(rgb.size) * 0.004)))
    # One model run (about half a minute on a small server CPU): everything painted, with room around it.
    with _busy:
        out = rgb.copy()
        x0, y0, x1, y1 = _box(m)
        filled = background_inpaint.inpaint(out.crop((x0, y0, x1, y1)), m[y0:y1, x0:x1], background_inpaint.get_session())
        out.paste(filled, (x0, y0))
    if alpha is not None:
        out = out.convert('RGBA')
        out.putalpha(alpha)
    return {'image': _url(out), 'width': out.width, 'height': out.height, 'tool': 'LaMa on this server'}


# ------------------------------------------------------------------ the image service
def _service() -> str:
    with image_repair._lock:
        gemini = image_repair._key or os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY')
    if os.environ.get('DOOM_IMAGE_AI', '').lower() == 'off':
        raise PhotoError('Picture AI is switched off on this Studio.')
    return 'gemini' if gemini else 'qwen'


def _png(im: Image.Image) -> bytes:
    out = io.BytesIO()
    im.save(out, 'PNG')
    return out.getvalue()


def _ask(picture: Image.Image | None, instruction: str) -> Image.Image:
    """One picture from the image service. `picture` None asks for a new picture."""
    kind = _service()
    if kind == 'gemini':
        with image_repair._lock:
            key = image_repair._key or os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY')
            model = image_repair._model
        parts: list[dict[str, Any]] = [{'text': instruction}]
        if picture is not None:
            parts.append({'inlineData': {'mimeType': 'image/png', 'data': base64.b64encode(_png(picture)).decode()}})
        request = urllib.request.Request('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
                                         data=json.dumps({'contents': [{'role': 'user', 'parts': parts}],
                                                          'generationConfig': {'responseModalities': ['TEXT', 'IMAGE']}}).encode(),
                                         headers={'Content-Type': 'application/json', 'x-goog-api-key': key}, method='POST')
        try:
            with urllib.request.urlopen(request, timeout=180) as answer:
                result = json.loads(answer.read(40 * 1024 * 1024))
        except urllib.error.HTTPError as exc:
            raise PhotoError(f'The image service answered {exc.code}. Check the Gemini key and its quota.') from exc
        except (OSError, ValueError) as exc:
            raise PhotoError('The image service could not be reached.') from exc
        for candidate in result.get('candidates', []):
            for part in candidate.get('content', {}).get('parts', []):
                inline = part.get('inlineData') or part.get('inline_data')
                if inline and not part.get('thought'):
                    return Image.open(io.BytesIO(base64.b64decode(inline['data']))).convert('RGB')
        raise PhotoError('The image service sent no picture back. Try other words.')
    with image_repair._lock:
        token = image_repair._hf_token or os.environ.get('HF_TOKEN', '')
    base = picture if picture is not None else Image.new('RGB', (1024, 1024), (250, 250, 250))
    try:
        raw = qwen_repair.edit(_png(base), instruction, token)
    except RuntimeError as exc:
        raise PhotoError(str(exc)) from exc
    return Image.open(io.BytesIO(raw)).convert('RGB')


def _feather(mask: np.ndarray, radius: int) -> np.ndarray:
    soft = Image.fromarray((mask * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(radius))
    return np.maximum(np.asarray(soft, dtype=np.float32) / 255.0, mask.astype(np.float32) * 0)


def fill(image: Any, mask: Any, prompt: Any) -> dict[str, Any]:
    if not isinstance(prompt, str) or not 2 <= len(prompt.strip()) <= 400:
        return erase(image, mask) | {'note': 'No words were given, so the painted part was erased.'}
    im = _picture(image)
    alpha = _alpha_of(im)
    rgb = im.convert('RGB')
    m = _mask(mask, rgb.size)
    x0, y0, x1, y1 = _box(m, 0.6, 256)
    crop = rgb.crop((x0, y0, x1, y1))
    local = m[y0:y1, x0:x1]
    # Show the service where to work: the painted part is greyed out in the copy it gets.
    shown = np.asarray(crop).copy()
    shown[local] = (shown[local] * 0.25 + 160 * 0.75).astype('uint8')
    instruction = ('In this picture, the grey area must become: ' + prompt.strip() + '. Draw it there, matching the light, '
                   'perspective, colours and style of the rest. Keep everything outside the grey area exactly as it is. '
                   'Do not add text, borders or watermarks.')
    with _busy:
        made = _ask(Image.fromarray(shown), instruction).resize(crop.size, Image.LANCZOS)
    soft = _feather(ndimage.binary_dilation(local, iterations=6), 6)[..., None]
    mixed = (np.asarray(made, np.float32) * soft + np.asarray(crop, np.float32) * (1 - soft)).astype('uint8')
    out = rgb.copy()
    out.paste(Image.fromarray(mixed), (x0, y0))
    if alpha is not None:
        out = out.convert('RGBA')
        out.putalpha(alpha)
    return {'image': _url(out), 'width': out.width, 'height': out.height, 'tool': 'Gemini' if _service() == 'gemini' else 'Qwen image edit'}


def _lama(image: Image.Image, mask: np.ndarray) -> Image.Image:
    """LaMa as it is, without the poster-text shortcuts of background_inpaint (they flatten big new areas into one colour)."""
    size = 512
    k = min(size / image.width, size / image.height)
    w, h = max(1, round(image.width * k)), max(1, round(image.height * k))
    left, top = (size - w) // 2, (size - h) // 2
    small = Image.new('RGB', (size, size), (127, 127, 127))
    small.paste(image.resize((w, h), Image.LANCZOS), (left, top))
    m = Image.new('L', (size, size), 255)
    m.paste(Image.fromarray(mask.astype('uint8') * 255).resize((w, h), Image.NEAREST), (left, top))
    x = np.asarray(small, np.float32)[:, :, ::-1].transpose(2, 0, 1)[None] / 255.0
    y = background_inpaint.get_session().run(None, {'image': x, 'mask': (np.asarray(m, np.float32)[None, None] > 0).astype(np.float32)})[0]
    rgb = np.clip(y[0].transpose(1, 2, 0)[:, :, ::-1], 0, 255).astype('uint8')
    made = Image.fromarray(rgb).crop((left, top, left + w, top + h)).resize(image.size, Image.LANCZOS)
    soft = _feather(mask, 3)[..., None]
    return Image.fromarray((np.asarray(made, np.float32) * soft + np.asarray(image, np.float32) * (1 - soft)).astype('uint8'))


# ------------------------------------------------------------------ expand
RATIOS = {'1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16, '16:9': 16 / 9, '3:2': 3 / 2, '2:3': 2 / 3, '4:3': 4 / 3}


def expand(image: Any, ratio: Any = None, amount: Any = None, prompt: Any = '', style: Any = 'auto') -> dict[str, Any]:
    """Grow the picture to a shape (ratio such as '9:16') or by `amount` (0.05 to 1: share added on each side).
    style: auto (LaMa for small additions, the image service for big ones), ai (always the service), blur (offline:
    a soft, blurred copy of the picture fills the new area, like a phone's blurred background)."""
    if style not in ('auto', 'ai', 'blur'):
        raise PhotoError('Style is auto, ai or blur.')
    im = _picture(image).convert('RGB')
    w, h = im.size
    if ratio is not None:
        if ratio not in RATIOS:
            raise PhotoError('Shape is one of ' + ', '.join(RATIOS) + '.')
        want = RATIOS[ratio]
        W, H = (round(h * want), h) if w / h < want else (w, round(w / want))
        if (W, H) == (w, h):
            W, H = round(w * 1.25), round(h * 1.25)
    else:
        k = float(amount if isinstance(amount, (int, float)) and 0.05 <= amount <= 1 else 0.25)
        W, H = round(w * (1 + 2 * k)), round(h * (1 + 2 * k))
    if W * H > MAX_OUT:
        raise PhotoError('The result would be more than 40 megapixels. Make the picture smaller first.')
    x, y = (W - w) // 2, (H - h) // 2
    canvas = Image.new('RGB', (W, H), tuple(int(v) for v in np.median(np.asarray(im).reshape(-1, 3), axis=0)))
    canvas.paste(im, (x, y))
    mask = np.ones((H, W), bool)
    mask[y + 2:y + h - 2, x + 2:x + w - 2] = False
    with _busy:
        wanted = isinstance(prompt, str) and prompt.strip()
        if style == 'blur':
            back = ImageOps.fit(im, (W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(max(W, H) / 30))
            back = Image.blend(back, Image.new('RGB', (W, H), (0, 0, 0)), 0.12)
            edge = np.zeros((H, W), np.float32)
            edge[y:y + h, x:x + w] = 1
            soft = np.asarray(Image.fromarray((edge * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255
            sharp = back.copy()
            sharp.paste(im, (x, y))
            out = Image.fromarray((np.asarray(sharp, np.float32) * soft + np.asarray(back, np.float32) * (1 - soft)).astype('uint8'))
            out.paste(im.crop((3, 3, w - 3, h - 3)), (x + 3, y + 3))
            return {'image': _url(out), 'width': W, 'height': H, 'offset': {'x': x, 'y': y}, 'tool': 'Blurred edges on this server'}
        if wanted or style == 'ai' or mask.mean() > 0.34:  # LaMa invents little: a big new area needs the image service
            prompt = wanted or 'the same scene, carried on naturally'
            shown = np.asarray(canvas).copy()
            shown[mask] = 160
            made = _ask(Image.fromarray(shown), 'Continue this picture into the grey border so it looks like one wider photo: '
                        + prompt.strip() + '. Keep the middle exactly as it is. No text, borders or watermarks.').resize((W, H), Image.LANCZOS)
            soft = _feather(mask, 4)[..., None]
            out = Image.fromarray((np.asarray(made, np.float32) * soft + np.asarray(canvas, np.float32) * (1 - soft)).astype('uint8'))
            tool = 'Gemini' if _service() == 'gemini' else 'Qwen image edit'
        else:
            # LaMa works at 512 pixels; seen whole, the new borders come out soft but carry the picture on.
            out = _lama(canvas, mask)
            out.paste(im, (x, y))
            tool = 'LaMa on this server'
    return {'image': _url(out), 'width': W, 'height': H, 'offset': {'x': x, 'y': y}, 'tool': tool}


# ------------------------------------------------------------------ upscale
def upscale(image: Any, factor: Any = 2) -> dict[str, Any]:
    if factor not in (1.5, 2, 3, 4):
        raise PhotoError('Enlarge 1.5, 2, 3 or 4 times.')
    im = _picture(image)
    W, H = round(im.width * factor), round(im.height * factor)
    if W * H > MAX_OUT or max(W, H) > 12000:
        raise PhotoError('The result would be more than 40 megapixels. Choose a smaller size.')
    alpha = _alpha_of(im)
    big = im.convert('RGB').resize((W, H), Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(radius=max(1.0, factor * 0.6), percent=70, threshold=2))
    if alpha is not None:
        big = big.convert('RGBA')
        big.putalpha(alpha.resize((W, H), Image.LANCZOS))
    return {'image': _url(big), 'width': W, 'height': H, 'tool': 'Lanczos enlarge and sharpen (no AI detail)'}


# ------------------------------------------------------------------ generate
def generate(prompt: Any, ratio: Any = '1:1') -> dict[str, Any]:
    if not isinstance(prompt, str) or not 3 <= len(prompt.strip()) <= 1000:
        raise PhotoError('Describe the picture in 3 to 1000 characters.')
    if ratio not in RATIOS:
        raise PhotoError('Shape is one of ' + ', '.join(RATIOS) + '.')
    k = RATIOS[ratio]
    W, H = (1024, round(1024 / k)) if k >= 1 else (round(1024 * k), 1024)
    with _busy:
        if _service() == 'gemini':
            made = _ask(None, f'Make one picture, {W} by {H} pixels in shape: {prompt.strip()}. No text or watermarks unless asked for.')
        else:
            blank = Image.new('RGB', (W, H), (250, 250, 250))
            made = _ask(blank, 'Replace this blank canvas completely with a new picture that fills the whole frame: '
                        + prompt.strip() + '. No borders, no text, no watermarks.')
    made = ImageOps.fit(made, (W, H), Image.LANCZOS)
    return {'image': _url(made), 'width': W, 'height': H, 'tool': 'Gemini' if _service() == 'gemini' else 'Qwen image edit'}


def status() -> dict[str, Any]:
    try:
        service = _service()
    except PhotoError:
        service = 'off'
    return {'erase': background_inpaint.MODEL.is_file(), 'expand': background_inpaint.MODEL.is_file(), 'upscale': True,
            'service': {'gemini': 'Gemini', 'qwen': "Qwen's public Hugging Face Space", 'off': 'switched off'}[service],
            'note': 'Fill, smart expand and generate send the picture and the words to that service.'}
