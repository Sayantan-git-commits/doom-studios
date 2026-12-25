"""Qwen's public Gradio Space, using its REST API without paid inference fallback."""
import json
import time
import uuid
import urllib.error
import urllib.parse
import urllib.request

SPACE = 'Qwen/Qwen-Image-Edit-2511'
BASE = 'https://qwen-qwen-image-edit-2511.hf.space'
DEMO = 'https://huggingface.co/spaces/' + SPACE
MAX_BYTES = 30 * 1024 * 1024


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # A changed upstream location must not forward an account token elsewhere.
        return None


def transport(request, timeout):
    return urllib.request.build_opener(NoRedirect()).open(request, timeout=timeout)


def _request(path, token, body=None, content_type='application/json', opener=transport):
    headers = {'Accept': 'text/event-stream' if path.startswith('/gradio_api/call/infer/') else 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
        headers['X-HF-Authorization'] = 'Bearer ' + token
    if body is not None:
        headers['Content-Type'] = content_type
    request = urllib.request.Request(BASE + path, data=body, headers=headers)
    return opener(request, timeout=45)


def _read_json(response):
    with response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise RuntimeError('Qwen returned too much data.')
    return json.loads(data)


def _provider_error(message, token):
    # Expose actionable categories, never raw upstream errors which may contain
    # tokens, prompts, project identifiers or uploaded temporary file paths.
    lower = str(message).lower()
    if lower.strip() in ('', 'null', 'none') or 'gpu duration' in lower:
        return ('The free Qwen service refused this: it no longer gives anonymous users enough GPU time. Set HF_TOKEN '
                '(a Hugging Face account with GPU time) or a Gemini key on the server.')
    if any(word in lower for word in ('quota', 'gpu quota', 'too many', 'rate limit')):
        return 'Qwen shared GPU quota is exhausted. Wait for the quota reset or use the browser demo. No paid provider was used.'
    if any(word in lower for word in ('unauthorized', 'authentication', 'sign in', 'token', '401', '403')):
        return 'Hugging Face requires sign-in for this request. Set an optional Hugging Face token, or use the browser demo.'
    if any(word in lower for word in ('queue', 'busy', 'sleeping', 'building', 'unavailable', '503')):
        return 'The public Qwen demo is busy or unavailable. Try later, or use its browser page.'
    return 'The public Qwen API could not complete this edit. Try the browser demo and import the repaired image.'


def _size(raw):
    import io
    from PIL import Image
    with Image.open(io.BytesIO(raw)) as im:
        w, h = im.size
    k = min(1.0, 1024 / max(w, h))
    return max(256, round(w * k / 16) * 16), max(256, round(h * k / 16) * 16)


def edit(raw, prompt, token='', opener=transport):
    boundary = 'studio-' + uuid.uuid4().hex
    multipart = (f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="picture.png"\r\n'
                 'Content-Type: image/png\r\n\r\n').encode() + raw + f'\r\n--{boundary}--\r\n'.encode()
    try:
        # The upstream input is a Gallery: one image plus an optional caption.
        uploaded = _read_json(_request('/gradio_api/upload', token, multipart,
                                      'multipart/form-data; boundary=' + boundary, opener))
        if not isinstance(uploaded, list) or not uploaded or not isinstance(uploaded[0], str):
            raise RuntimeError('Qwen upload failed.')
        gallery = [{'image': {'path': uploaded[0], 'orig_name': 'picture.png',
                              'meta': {'_type': 'gradio.FileData'}}, 'caption': None}]
        # Rewrite is disabled: it calls another provider in the demo and is not
        # needed for an explicit repair prompt. This submits one edit, not retries.
        # The Space now needs the output size: the picture's own shape, in steps of 16, at most 1024 a side.
        width, height = _size(raw)
        data = [gallery, prompt, 42, False, 4.0, 30, height, width, False]
        submitted = _read_json(_request('/gradio_api/call/infer', token,
                                       json.dumps({'data': data}).encode(), opener=opener))
        event_id = submitted.get('event_id')
        if not isinstance(event_id, str) or not event_id.isalnum() or len(event_id) > 100:
            raise RuntimeError('Qwen queue returned an invalid event ID.')
        deadline = time.monotonic() + 420
        event, chunks, total, result = '', [], 0, None
        with _request('/gradio_api/call/infer/' + event_id, token, opener=opener) as response:
            while time.monotonic() < deadline:
                line = response.readline(MAX_BYTES + 1)
                if not line:
                    break
                total += len(line)
                if total > MAX_BYTES:
                    raise RuntimeError('Qwen returned too much event data.')
                text = line.decode('utf-8').strip()
                if text.startswith('event:'):
                    event = text[6:].strip()
                elif text.startswith('data:'):
                    chunks.append(text[5:].strip())
                elif not text:
                    if event == 'error':
                        raise RuntimeError(_provider_error('\n'.join(chunks), token))
                    if event == 'complete':
                        result = json.loads('\n'.join(chunks))
                        break
                    event, chunks = '', []
        if result is None:
            raise RuntimeError('Qwen generation timed out or disconnected. Use the demo and import the image; an upstream job may still finish there.')
        gallery = result[0] if isinstance(result, list) and result else None
        entry = gallery[0] if isinstance(gallery, list) and gallery else None
        image = entry.get('image') if isinstance(entry, dict) else None
        path = image.get('url') or image.get('path') if isinstance(image, dict) else image
        if not isinstance(path, str):
            raise RuntimeError('Qwen returned no image.')
        if path.startswith('https://'):
            parsed = urllib.parse.urlsplit(path)
            if parsed.scheme != 'https' or parsed.netloc != urllib.parse.urlsplit(BASE).netloc:
                raise RuntimeError('Qwen returned an unexpected image host.')
            remote_path = urllib.parse.urlunsplit(('', '', parsed.path, parsed.query, ''))
        elif path.startswith('/'):
            remote_path = '/gradio_api/file=' + urllib.parse.quote(path, safe='/')
        else:
            raise RuntimeError('Qwen returned an unsupported image location.')
        with _request(remote_path, token, opener=opener) as response:
            image_bytes = response.read(10 * 1024 * 1024 + 1)
        if len(image_bytes) > 10 * 1024 * 1024:
            raise RuntimeError('The Qwen image exceeds Studio’s 10 MB import limit.')
        return image_bytes
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            raise RuntimeError(_provider_error('quota', token)) from None
        raise RuntimeError(_provider_error(str(exc.code), token)) from None
    except (urllib.error.URLError, OSError, TimeoutError):
        raise RuntimeError('Cannot reach the public Qwen Space. Check the connection, or use its browser demo and import the result.') from None
    except (json.JSONDecodeError, UnicodeError, KeyError, IndexError, TypeError):
        raise RuntimeError('The public Qwen API response changed. Use its browser demo and import the result.') from None
