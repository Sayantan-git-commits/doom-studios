"""Prompt-guided image editing through Gemini; keys stay in server memory."""
import base64
import binascii
import io
import json
import os
import re
import threading
import urllib.error
import urllib.request

from PIL import Image, ImageOps
import qwen_repair

DEFAULT_MODEL = 'gemini-3.1-flash-image'
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 30_000_000
_key = ''
_model = DEFAULT_MODEL
_hf_token = ''
_lock = threading.Lock()
_generation_lock = threading.BoundedSemaphore(1)


def status():
    with _lock:
        return {'configured': bool(_key or os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY')),
                'provider': 'Gemini', 'model': _model, 'keyStorage': 'server-session',
                'providers': {'gemini': {'configured': bool(_key or os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY'))},
                              'qwen-space': {'available': True, 'tokenConfigured': bool(_hf_token or os.environ.get('HF_TOKEN')),
                                             'model': qwen_repair.SPACE, 'demo': qwen_repair.DEMO,
                                             'liveVerified': False}}}


def configure(body):
    if body.get('provider') == 'qwen-space':
        token = body.get('hfToken', '')
        if not isinstance(token, str) or len(token) > 1024 or '\n' in token or '\r' in token or (token.strip() and not token.strip().startswith('hf_')):
            raise ValueError('Enter a Hugging Face token starting with hf_, or leave it blank for anonymous access.')
        global _hf_token
        with _lock:
            _hf_token = token.strip()
        return status()
    if body.get('provider', 'gemini') != 'gemini':
        raise ValueError('Choose Gemini or Qwen public Space.')
    key = body.get('key', '')
    model = body.get('model', DEFAULT_MODEL)
    if not isinstance(key, str) or len(key) > 512 or any(c in key for c in '\r\n'):
        raise ValueError('Invalid API key.')
    if not isinstance(model, str) or not re.fullmatch(r'gemini-[a-z0-9.-]{1,100}', model):
        raise ValueError('Enter a valid Gemini image model ID.')
    global _key, _model
    with _lock:
        _key, _model = key.strip(), model
    return status()


def decode_image(value):
    if not isinstance(value, str) or not value.startswith(('data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,')):
        raise ValueError('Use an embedded PNG, JPEG or WebP picture.')
    if len(value) > MAX_IMAGE_BYTES * 4 // 3 + 200:
        raise ValueError('The repair picture must be smaller than 10 MB.')
    try:
        raw = base64.b64decode(value.split(',', 1)[1], validate=True)
        return normalize_image(raw)
    except (binascii.Error, OSError) as exc:
        raise ValueError('The repair picture is invalid.') from exc


def normalize_image(raw):
    if len(raw) > MAX_IMAGE_BYTES:
        raise ValueError('The repair picture must be smaller than 10 MB.')
    with Image.open(io.BytesIO(raw)) as image:
        if image.format not in {'PNG', 'JPEG', 'WEBP'} or image.width * image.height > MAX_PIXELS:
            raise ValueError('Unsupported image type or dimensions.')
        image = ImageOps.exif_transpose(image).convert('RGBA')
        image.thumbnail((2048, 2048))
        out = io.BytesIO()
        image.save(out, format='PNG')
        return out.getvalue()


def repair(body, opener=urllib.request.urlopen):
    prompt = body.get('prompt')
    if not isinstance(prompt, str) or not 3 <= len(prompt.strip()) <= 4000:
        raise ValueError('Describe the repair in 3 to 4000 characters.')
    raw = decode_image(body.get('image'))
    provider = body.get('provider', 'gemini')
    if provider == 'qwen-space':
        with _lock:
            token = _hf_token or os.environ.get('HF_TOKEN', '')
        if not _generation_lock.acquire(blocking=False):
            raise RuntimeError('Another repair is generating. Wait for it to finish.')
        try:
            instruction = ('Repair only the requested damaged parts. Preserve the person, face, hands, pose, '
                           'clothes, lighting, framing and style. Keep the complete subject in frame. '
                           'Do not add text or watermarks. Request: ' + prompt.strip())
            result = qwen_repair.edit(raw, instruction, token)
            return {'image': 'data:image/png;base64,' + base64.b64encode(normalize_image(result)).decode('ascii'),
                    'provider': 'Qwen public Space', 'model': qwen_repair.SPACE}
        finally:
            _generation_lock.release()
    if provider != 'gemini':
        raise ValueError('Unknown image repair provider.')
    with _lock:
        key = _key or os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY')
        model = _model
    if not key:
        raise RuntimeError('Connect a Gemini API key before generating a repair.')
    instruction = ('Edit the supplied picture, not the surrounding poster. Repair only the requested defects. '
                   'Preserve the person, pose, clothing, composition, illustration style, lighting, colors, '
                   'camera angle and aspect ratio unless the request requires changing them. '
                   'Restore missing object parts coherently; keep hands and objects physically plausible. '
                   'Keep the complete subject inside the frame, with a little clear space around it. '
                   'Return one repaired image suitable for background removal. Do not add captions or watermarks. '
                   'Repair request: ' + prompt.strip())
    payload = {'contents': [{'role': 'user', 'parts': [
        {'text': instruction}, {'inlineData': {'mimeType': 'image/png', 'data': base64.b64encode(raw).decode('ascii')}}]}],
        'generationConfig': {'responseModalities': ['TEXT', 'IMAGE']}}
    request = urllib.request.Request(
        'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json', 'x-goog-api-key': key}, method='POST')
    if not _generation_lock.acquire(blocking=False):
        raise RuntimeError('Another repair is generating. Wait for it to finish.')
    try:
        try:
            with opener(request, timeout=180) as response:
                data = response.read(30 * 1024 * 1024 + 1)
            if len(data) > 30 * 1024 * 1024:
                raise RuntimeError('The image service returned too much data.')
            result = json.loads(data)
        except urllib.error.HTTPError as exc:
            reasons = {400: 'Check the image model ID and repair prompt.', 401: 'Check the API key.',
                       403: 'Check the API key and image model access.', 404: 'The selected image model is unavailable.',
                       429: 'The image service quota or rate limit was reached.'}
            raise RuntimeError('Gemini repair failed (' + str(exc.code) + '). ' + reasons.get(exc.code, 'Try again later.')) from None
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            raise RuntimeError('Could not reach the image service or read its response. Check the connection and retry.') from None
        for candidate in result.get('candidates', []):
            for part in candidate.get('content', {}).get('parts', []):
                inline = part.get('inlineData') or part.get('inline_data')
                if not inline or part.get('thought'):
                    continue
                mime = inline.get('mimeType') or inline.get('mime_type')
                if mime not in {'image/png', 'image/jpeg', 'image/webp'}:
                    continue
                try:
                    png = normalize_image(base64.b64decode(inline['data'], validate=True))
                except (KeyError, binascii.Error, ValueError, OSError):
                    raise RuntimeError('The image service returned an invalid picture.') from None
                return {'image': 'data:image/png;base64,' + base64.b64encode(png).decode('ascii'),
                        'provider': 'Gemini', 'model': model}
        raise RuntimeError('The image service returned no picture. Try a more specific repair prompt.')
    finally:
        _generation_lock.release()
