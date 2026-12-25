"""Stock photos, illustrations, icons and videos for the editor and for agents.

Sources, all with licences that allow commercial posts:
  photos, illustrations  Openverse (CC0, public domain, CC BY), and Pexels when PEXELS_API_KEY is set
  icons                  Iconify open sets (MIT, Apache, ISC, CC0, CC BY); each icon becomes an editable vector shape
  videos                 Wikimedia Commons (CC0, public domain, CC BY), and Pexels when PEXELS_API_KEY is set
CC BY needs the credit kept with the post: every result carries `credit` and `needsCredit`.
Music and sound effects are found by studio_music.search.

Pictures are fetched only over https from public addresses, after every redirect, and written anew,
so nothing but plain pixels reaches a post.
"""
from __future__ import annotations

import base64
import html
import io
import ipaddress
import json
import os
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from PIL import Image, ImageOps

OPENVERSE = 'https://api.openverse.org/v1/images/'
COMMONS = 'https://commons.wikimedia.org/w/api.php'
ICONIFY = os.environ.get('ICONIFY_API', 'https://api.iconify.design').rstrip('/')
PEXELS = 'https://api.pexels.com'
LICENCES = ('cc0', 'pdm', 'by')
ICON_LICENCES = {'MIT', 'Apache-2.0', 'ISC', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'BSD-3-Clause', 'BSD-2-Clause', 'OFL-1.1'}
MAX_PICTURE = 25 * 1024 * 1024
MAX_VIDEO = 300 * 1024 * 1024
LONGEST = 2400
_seen: dict[str, dict[str, Any]] = {}  # results shown recently, so taking one needs no second search


class LibraryError(Exception):
    pass


# ------------------------------------------------------------------ fetching safely
def _public(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except OSError:
        return False
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved or address.is_multicast or address.is_unspecified:
            return False
    return bool(infos)


def _safe_url(url: str) -> bool:
    at = urllib.parse.urlparse(url)
    return at.scheme == 'https' and bool(at.hostname) and _public(at.hostname)


class _Checked(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _safe_url(newurl):
            raise LibraryError('The file moved to an address the Studio does not fetch from.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _open(url: str, headers: dict | None = None, timeout: float = 30):
    if not _safe_url(url):
        raise LibraryError('The Studio only fetches from public https addresses.')
    ask = urllib.request.Request(url, headers={'User-Agent': 'DOOM-Studio/1.0 (design tool)', **(headers or {})})
    try:
        return urllib.request.build_opener(_Checked).open(ask, timeout=timeout)
    except urllib.error.HTTPError as exc:
        raise LibraryError('Nothing was found there.' if exc.code == 404 else f'The library answered {exc.code}. Try again in a minute.') from exc
    except OSError as exc:
        raise LibraryError('The library cannot be reached. Check the internet connection.') from exc


def _json(url: str, headers: dict | None = None) -> Any:
    with _open(url, headers) as answer:
        try:
            return json.loads(answer.read(8_000_000))
        except ValueError as exc:
            raise LibraryError('The library sent something unreadable.') from exc


def _bytes(url: str, limit: int, headers: dict | None = None) -> bytes:
    with _open(url, headers, timeout=90) as answer:
        data = answer.read(limit + 1)
    if len(data) > limit:
        raise LibraryError('That file is too large.')
    return data


def picture_data_url(raw: bytes, longest: int = LONGEST) -> tuple[str, int, int]:
    """Any picture, written anew as JPEG (or PNG when it has see-through parts), at most `longest` pixels a side."""
    try:
        with Image.open(io.BytesIO(raw)) as im:
            if im.width * im.height > 80_000_000:
                raise LibraryError('That picture is too large.')
            im = ImageOps.exif_transpose(im)
            im.thumbnail((longest, longest), Image.LANCZOS)
            clear = im.mode in ('RGBA', 'LA', 'P') and im.convert('RGBA').getextrema()[3][0] < 250
            out = io.BytesIO()
            if clear:
                im.convert('RGBA').save(out, 'PNG', optimize=True)
                kind = 'png'
            else:
                im.convert('RGB').save(out, 'JPEG', quality=90, optimize=True, progressive=True)
                kind = 'jpeg'
            return f'data:image/{kind};base64,' + base64.b64encode(out.getvalue()).decode(), im.width, im.height
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise LibraryError('That file is not a picture the Studio can read.') from exc


# ------------------------------------------------------------------ photos and illustrations
def _licence(code: str, version: str = '') -> str:
    return {'cc0': 'CC0', 'pdm': 'Public domain'}.get(code, f'CC BY {version}'.strip())


def _openverse(query: str, kind: str, page: int) -> list[dict[str, Any]]:
    category = {'photo': 'photograph', 'illustration': 'illustration,digitized_artwork'}[kind]
    found = _json(OPENVERSE + '?' + urllib.parse.urlencode({'q': query, 'license': ','.join(LICENCES), 'category': category,
                                                             'page_size': 20, 'page': page, 'mature': 'false'}))
    out = []
    for r in found.get('results') or []:
        if r.get('license') not in LICENCES or not re.fullmatch(r'[0-9a-f-]{36}', str(r.get('id'))) or not r.get('url'):
            continue
        title = html.unescape(r.get('title') or 'Untitled')[:120]
        licence = _licence(r['license'], r.get('license_version') or '')
        out.append({'id': 'ov-' + r['id'], 'title': title, 'by': r.get('creator') or 'Unknown', 'licence': licence,
                    'needsCredit': r['license'] == 'by', 'credit': f'"{title}" by {r.get("creator") or "Unknown"} ({licence}, via {r.get("source") or "Openverse"})',
                    'thumb': r.get('thumbnail') or '', 'url': r['url'], 'page': r.get('foreign_landing_url') or '',
                    'width': r.get('width') or 0, 'height': r.get('height') or 0, 'from': 'Openverse'})
    return out


def _pexels_photos(query: str, page: int) -> list[dict[str, Any]]:
    key = os.environ.get('PEXELS_API_KEY')
    if not key:
        return []
    found = _json(PEXELS + '/v1/search?' + urllib.parse.urlencode({'query': query, 'per_page': 24, 'page': page}), {'Authorization': key})
    return [{'id': f'px-{p["id"]}', 'title': p.get('alt') or 'Photo', 'by': p.get('photographer') or 'Unknown', 'licence': 'Pexels licence',
             'needsCredit': False, 'credit': f'Photo by {p.get("photographer")} on Pexels', 'thumb': p['src'].get('medium', ''),
             'url': p['src'].get('large2x') or p['src'].get('original'), 'page': p.get('url', ''), 'width': p.get('width', 0),
             'height': p.get('height', 0), 'from': 'Pexels'} for p in found.get('photos') or []]


def search_pictures(query: Any, kind: str = 'photo', page: int = 1) -> dict[str, Any]:
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 100:
        raise LibraryError('Describe the picture in a few words.')
    if kind not in ('photo', 'illustration'):
        raise LibraryError('Kind is photo or illustration.')
    page = max(1, min(int(page or 1), 20))
    jobs = [lambda: _openverse(query.strip(), kind, page)] + ([lambda: _pexels_photos(query.strip(), page)] if kind == 'photo' else [])
    results: list[dict[str, Any]] = []
    errors = []
    with ThreadPoolExecutor(2) as pool:
        for future in [pool.submit(j) for j in jobs]:
            try:
                results.extend(future.result())
            except LibraryError as exc:
                errors.append(str(exc))
    if not results and errors:
        raise LibraryError(errors[0])
    _remember(results)
    return {'results': results, 'sources': ['Openverse'] + (['Pexels'] if os.environ.get('PEXELS_API_KEY') and kind == 'photo' else [])}


def _remember(results: list[dict[str, Any]]) -> None:
    if len(_seen) > 2000:
        _seen.clear()
    _seen.update({r['id']: r for r in results})


def take_picture(result_id: Any) -> dict[str, Any]:
    """A found photo or illustration as a picture to put in a post, with its credit."""
    found = _seen.get(str(result_id))
    if not found:
        if isinstance(result_id, str) and re.fullmatch(r'ov-[0-9a-f-]{36}', result_id):
            r = _json(OPENVERSE + result_id[3:] + '/')
            found = next((x for x in _openverse_one(r)), None)
        if not found:
            raise LibraryError('Search again and choose a picture from the results.')
    src, w, h = picture_data_url(_bytes(found['url'], MAX_PICTURE))
    return {'src': src, 'width': w, 'height': h, 'credit': found['credit'], 'needsCredit': found['needsCredit'], 'page': found['page'], 'title': found['title']}


def _openverse_one(r: dict) -> list[dict[str, Any]]:
    if r.get('license') not in LICENCES:
        return []
    licence = _licence(r['license'], r.get('license_version') or '')
    title = html.unescape(r.get('title') or 'Untitled')[:120]
    return [{'id': 'ov-' + r['id'], 'title': title, 'by': r.get('creator') or 'Unknown', 'licence': licence, 'needsCredit': r['license'] == 'by',
             'credit': f'"{title}" by {r.get("creator") or "Unknown"} ({licence})', 'url': r['url'], 'page': r.get('foreign_landing_url') or ''}]


# ------------------------------------------------------------------ icons
_sets: dict[str, dict[str, Any]] = {}


def search_icons(query: Any, style: str = '') -> dict[str, Any]:
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 60:
        raise LibraryError('Name the icon in a word or two.')
    found = _json(ICONIFY + '/search?' + urllib.parse.urlencode({'query': query.strip(), 'limit': 96}))
    sets = found.get('collections') or {}
    _sets.update(sets)
    out = []
    for name in found.get('icons') or []:
        prefix, _, icon = name.partition(':')
        info = sets.get(prefix) or {}
        spdx = (info.get('license') or {}).get('spdx', '')
        if spdx not in ICON_LICENCES:
            continue
        lines = prefix in OUTLINE_SETS or icon.endswith(('-outline', '-line', '-linear'))
        if style == 'filled' and lines or style == 'outline' and not lines:
            continue
        out.append({'id': name, 'name': icon.replace('-', ' '), 'set': info.get('name') or prefix, 'licence': spdx,
                    'needsCredit': spdx.startswith('CC-BY'), 'preview': f'{ICONIFY}/{prefix}/{icon}.svg'})
    return {'icons': out[:72], 'source': 'Iconify'}


OUTLINE_SETS = {'tabler', 'lucide', 'feather', 'iconoir', 'akar-icons', 'humbleicons', 'majesticons', 'basil', 'mynaui', 'hugeicons'}


def _num(v: Any, default: float = 0) -> float:
    try:
        return float(re.match(r'-?[\d.]+(?:e-?\d+)?', str(v)).group(0))
    except (AttributeError, ValueError):
        return default


def _shape_d(el: ET.Element) -> str:
    tag = el.tag.split('}')[-1]
    a = el.attrib
    if tag == 'path':
        return a.get('d', '')
    if tag in ('circle', 'ellipse'):
        cx, cy = _num(a.get('cx')), _num(a.get('cy'))
        rx = _num(a.get('r') or a.get('rx'))
        ry = _num(a.get('r') or a.get('ry'))
        return f'M{cx - rx} {cy}a{rx} {ry} 0 1 0 {2 * rx} 0a{rx} {ry} 0 1 0 {-2 * rx} 0Z' if rx and ry else ''
    if tag == 'rect':
        x, y, w, h = (_num(a.get(k)) for k in ('x', 'y', 'width', 'height'))
        r = min(_num(a.get('rx') or a.get('ry')), w / 2, h / 2)
        if not r:
            return f'M{x} {y}h{w}v{h}h{-w}Z'
        return (f'M{x + r} {y}h{w - 2 * r}a{r} {r} 0 0 1 {r} {r}v{h - 2 * r}a{r} {r} 0 0 1 {-r} {r}'
                f'h{-(w - 2 * r)}a{r} {r} 0 0 1 {-r} {-r}v{-(h - 2 * r)}a{r} {r} 0 0 1 {r} {-r}Z')
    if tag == 'line':
        return f'M{_num(a.get("x1"))} {_num(a.get("y1"))}L{_num(a.get("x2"))} {_num(a.get("y2"))}'
    if tag in ('polyline', 'polygon'):
        pts = re.findall(r'-?[\d.]+(?:e-?\d+)?', a.get('points', ''))
        if len(pts) < 4:
            return ''
        d = 'M' + ' L'.join(f'{pts[i]} {pts[i + 1]}' for i in range(0, len(pts) - 1, 2))
        return d + ('Z' if tag == 'polygon' else '')
    return ''


def icon_shape(icon_id: Any, color: str = '#161618', size: float = 240) -> dict[str, Any]:
    """An icon as a vector shape layer (shape 'path') that can be recoloured, resized and given an outline."""
    if not isinstance(icon_id, str) or not re.fullmatch(r'[a-z0-9-]{1,40}:[a-z0-9-]{1,80}', icon_id):
        raise LibraryError('Choose an icon from the search results, such as "mdi:home".')
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', str(color)):
        raise LibraryError('Colours look like #161618.')
    prefix, name = icon_id.split(':')
    data = _json(f'{ICONIFY}/{prefix}.json?icons={name}')
    icon = (data.get('icons') or {}).get(name)
    if not icon:
        alias = (data.get('aliases') or {}).get(name, {}).get('parent')
        icon = (data.get('icons') or {}).get(alias) if alias else None
    if not icon:
        raise LibraryError('That icon was not found.')
    info = data.get('info') or _sets.get(prefix) or {}
    spdx = (info.get('license') or {}).get('spdx', '')
    if spdx and spdx not in ICON_LICENCES:
        raise LibraryError('That icon set has a licence the Studio does not use.')
    vw, vh = float(icon.get('width') or data.get('width') or 16), float(icon.get('height') or data.get('height') or 16)
    left, top = float(icon.get('left') or data.get('left') or 0), float(icon.get('top') or data.get('top') or 0)
    try:
        root = ET.fromstring(f'<svg xmlns="http://www.w3.org/2000/svg">{icon["body"]}</svg>')
    except ET.ParseError as exc:
        raise LibraryError('That icon could not be read.') from exc
    fills, strokes, width = [], [], 0.0

    def walk(el: ET.Element, fill: str, stroke: str, sw: float) -> None:
        nonlocal width
        a = el.attrib
        if 'transform' in a or el.tag.split('}')[-1] in ('mask', 'clipPath', 'defs', 'use', 'image', 'text'):
            raise LibraryError('This icon uses parts that cannot become one shape. Choose another one.')
        fill = a.get('fill', fill)
        stroke = a.get('stroke', stroke)
        sw = _num(a.get('stroke-width'), sw) if 'stroke-width' in a else sw
        if a.get('opacity') in ('0', '.0') or a.get('fill-opacity') in ('0',):
            return
        d = _shape_d(el)
        if d:
            if stroke not in ('none', '') and fill in ('none',):
                strokes.append(d)
                width = max(width, sw or 1)
            elif fill != 'none':
                fills.append(d)
        for child in el:
            walk(child, fill, stroke, sw)
    for child in root:
        walk(child, 'currentColor', 'none', 1)
    if fills and strokes:
        raise LibraryError('This icon mixes outlines and filled parts. Choose another one, or one from a filled set.')
    if not fills and not strokes:
        raise LibraryError('That icon is empty.')
    d = ' '.join(fills or strokes)
    if left or top:
        raise LibraryError('This icon cannot be used as a shape. Choose another one.')
    k = size / max(vw, vh)
    layer = {'type': 'shape', 'shape': 'path', 'd': d, 'pathW': vw, 'pathH': vh, 'w': round(vw * k), 'h': round(vh * k),
             'color': color, 'name': name.replace('-', ' ')[:60], 'fillRule': 'nonzero' if fills else 'evenodd'}
    if strokes:
        layer.update({'noFill': True, 'stroke': color, 'strokeWidth': round(width * k, 2)})
    if spdx.startswith('CC-BY'):
        layer['credit'] = f'Icon "{name}" from {info.get("name") or prefix} by {(info.get("author") or {}).get("name", "its author")} ({spdx})'
    return {'layer': layer, 'licence': spdx or 'open', 'needsCredit': spdx.startswith('CC-BY')}


# ------------------------------------------------------------------ videos
def search_videos(query: Any, page: int = 1) -> dict[str, Any]:
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 100:
        raise LibraryError('Describe the video in a few words.')
    page = max(1, min(int(page or 1), 10))
    results: list[dict[str, Any]] = []
    if os.environ.get('PEXELS_API_KEY'):
        try:
            found = _json(PEXELS + '/videos/search?' + urllib.parse.urlencode({'query': query.strip(), 'per_page': 20, 'page': page}),
                          {'Authorization': os.environ['PEXELS_API_KEY']})
            for v in found.get('videos') or []:
                files = sorted([f for f in v.get('video_files') or [] if f.get('file_type') == 'video/mp4' and (f.get('height') or 0) <= 2160],
                               key=lambda f: f.get('height') or 0)
                if files:
                    best = next((f for f in files if (f.get('height') or 0) >= 1080), files[-1])
                    results.append({'id': f'pxv-{v["id"]}', 'title': (v.get('url') or '').rstrip('/').split('/')[-1].replace('-', ' ')[:80] or 'Video',
                                    'by': (v.get('user') or {}).get('name', 'Unknown'), 'licence': 'Pexels licence', 'needsCredit': False,
                                    'credit': f'Video by {(v.get("user") or {}).get("name", "Unknown")} on Pexels', 'thumb': v.get('image', ''),
                                    'url': best['link'], 'page': v.get('url', ''), 'seconds': v.get('duration', 0), 'width': best.get('width'),
                                    'height': best.get('height'), 'from': 'Pexels'})
        except LibraryError:
            pass
    ask = COMMONS + '?' + urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': 30, 'gsroffset': (page - 1) * 30,
        'gsrsearch': f'filetype:video {query.strip()}', 'prop': 'imageinfo', 'iiprop': 'url|size|mime|extmetadata', 'iiurlwidth': 480})
    found = _json(ask)
    for wait in (1.5, 3):  # Commons search says "too busy" now and then
        if 'error' not in found:
            break
        time.sleep(wait)
        found = _json(ask)
    if 'error' in found and not results:
        raise LibraryError('Wikimedia Commons search is busy. Try again in a minute.')
    for p in sorted((found.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 0)):
        info = (p.get('imageinfo') or [{}])[0]
        meta = info.get('extmetadata') or {}
        short = (meta.get('LicenseShortName') or {}).get('value', '')
        code = 'cc0' if re.search(r'CC0', short) else 'pdm' if re.search(r'public domain|PD', short, re.I) else 'by' if re.fullmatch(r'CC BY [\d.]+', short) else ''
        if not code or not str(info.get('mime', '')).startswith('video/') or (info.get('size') or 0) > MAX_VIDEO:
            continue
        artist = re.sub(r'<[^>]+>', '', html.unescape((meta.get('Artist') or {}).get('value', 'Unknown')))[:80].strip() or 'Unknown'
        title = re.sub(r'^File:|\.\w+$', '', p.get('title', 'Video'))[:100]
        licence = {'cc0': 'CC0', 'pdm': 'Public domain'}.get(code, short)
        results.append({'id': f'wm-{p["pageid"]}', 'title': title, 'by': artist, 'licence': licence, 'needsCredit': code == 'by',
                         'credit': f'"{title}" by {artist} ({licence}, Wikimedia Commons)', 'thumb': info.get('thumburl', ''),
                         'url': info.get('url', ''), 'page': info.get('descriptionurl', ''), 'seconds': round(float((meta.get('Duration') or {}).get('value', 0) or 0), 1),
                         'width': info.get('width'), 'height': info.get('height'), 'from': 'Wikimedia Commons'})
    _remember(results)
    return {'results': results, 'sources': (['Pexels'] if os.environ.get('PEXELS_API_KEY') else []) + ['Wikimedia Commons']}


def take_video(result_id: Any, owner: str = '') -> dict[str, Any]:
    """A found video, put in the video library (made into a plain MP4 first), with its credit."""
    import studio_video as video
    found = _seen.get(str(result_id))
    if not found or not str(result_id).startswith(('wm-', 'pxv-')):
        raise LibraryError('Search again and choose a video from the results.')
    for m in video.list_media(owner):
        if m.get('stock') == result_id:
            return m
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    raw = video.MEDIA_DIR / f'{uuid.uuid4().hex}.part'
    media_id = uuid.uuid4().hex + '.mp4'
    out = video.MEDIA_DIR / media_id
    try:
        size = 0
        with _open(found['url'], timeout=120) as src, raw.open('wb') as f:
            while chunk := src.read(1 << 18):
                size += len(chunk)
                if size > MAX_VIDEO:
                    raise LibraryError('That video is too large.')
                f.write(chunk)
        ok = video._run_quiet([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-protocol_whitelist', 'file,pipe', '-i', str(raw),
                               '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-t', '600', '-vf', "scale='min(3840,iw)':-2",
                               '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                               '-movflags', '+faststart', str(out)], 900)
        if not ok:
            raise LibraryError('This video could not be read.')
        name = re.sub(r'[^\w .()-]+', '', found['title'])[:70] or 'Stock video'
        return video.keep(out, media_id, f'{name}.mp4', owner, stock=result_id, credit=found['credit'], needsCredit=found['needsCredit'], page=found['page'])
    except Exception:
        out.unlink(missing_ok=True)
        raise
    finally:
        raw.unlink(missing_ok=True)
