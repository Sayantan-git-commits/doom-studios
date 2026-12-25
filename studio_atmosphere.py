"""Artistic backgrounds for agents: the Studio's own light and grain engine (lib3d/atmosphere.js), drawn in the same
closed-off browser page as the 3D objects. A saved background is its settings, so it can always be changed or drawn larger."""
import base64
import json
import re
import shutil
import subprocess
import uuid
from pathlib import Path

import studio_3d
import studio_video

REF = 'studio-background:'
Problem = studio_3d.Studio3DError
PICTURES = {'png': 'image/png', 'jpeg': 'image/jpeg', 'webp': 'image/webp'}
VIDEOS = ('mp4', 'webm')


def _folder(output: Path, background_id: str) -> Path:
    if not re.fullmatch(r'[0-9a-f]{32}', str(background_id)):
        raise Problem('Invalid background ID')
    return output / 'backgrounds' / background_id


def load(output: Path, background_id: str) -> dict:
    file = _folder(output, background_id) / 'background.json'
    if not file.is_file():
        raise Problem('Background not found: ' + background_id)
    return json.loads(file.read_text(encoding='utf-8'))


def presets(output: Path) -> list[dict]:
    file = output / 'background-presets.json'
    return json.loads(file.read_text(encoding='utf-8')) if file.is_file() else []


def catalogue(output: Path) -> dict:
    facts = studio_3d.run({'kind': 'atmosphere-facts'})
    return {'presets': facts['presets'], 'saved_presets': [{'preset': p['id'], 'name': p['name'], 'palette': p['params']['palette']} for p in presets(output)],
            'sizes': facts['sizes'], 'settings': facts['limits'],
            'how': {
                'palette': '2 to 8 hex colours: the first is the dark ground, the last the brightest light.',
                'lights': 'Up to 6. x and y are 0-1 across and down the picture and may lie outside it. Long, narrow lights that start outside an edge look the most photographic. '
                          'ramp: [{color, at}] from the edge of the light (0) to its centre (1); color is "p1".."p7" for a palette colour, or a hex value.',
                'grain': 'shadow, mid and highlight are grain strengths on a 0-1 scale; size is in pixels of a 1080-wide picture.',
                'motion': 'duration in seconds, the rest 0-1. keyframes: [{"at": 0-1, "set": {"exposure": 1.2, "lights.0.x": 0.3, "palette.1": "#7650dd"}}]. The loop always closes.',
                'blend': 'oklab mixes directly, oklch goes through the colour wheel.'}}


def merge(base, changes):
    """Changes on top of earlier settings. Lights can be changed one at a time: {"lights": {"0": {"x": 0.2}}}."""
    if isinstance(base, list) and isinstance(changes, dict):
        out = list(base)
        for key, value in changes.items():
            if not str(key).isdigit() or int(key) >= len(out):
                raise Problem(f'There is no light or colour number {key}. Numbers start at 0.')
            out[int(key)] = merge(out[int(key)], value)
        return out
    if isinstance(base, dict) and isinstance(changes, dict):
        return {**base, **{k: merge(base[k], v) if k in base else v for k, v in changes.items()}}
    return changes


def _draw(params: dict, width: int, height: int, moments=(0,), kind='jpeg', size=None) -> dict:
    if not (64 <= width <= 3840 and 64 <= height <= 3840):
        raise Problem('Width and height must be between 64 and 3840.')
    return studio_3d.run({'kind': 'atmosphere', 'params': params, 'width': width, 'height': height, 'moments': list(moments), 'type': PICTURES[kind], 'shrink': size}, timeout=60)


def bytes_of(url: str) -> bytes:
    return base64.b64decode(url.split(',', 1)[1])


def _start(output: Path, settings: dict) -> dict:
    """The settings a request starts from: a saved preset, a built-in one, or its own."""
    if not isinstance(settings, dict):
        raise Problem('settings must be an object')
    own = next((p for p in presets(output) if p['id'] == settings.get('preset')), None)
    return merge(own['params'], {k: v for k, v in settings.items() if k != 'preset'}) if own else settings


def save(output: Path, settings: dict, name: str = '', background_id: str = '', width=1080, height=1350, moments=(0,)) -> tuple[dict, list[bytes], list[str]]:
    """Check, draw and store a background. Returns its record, the pictures and what was ignored or limited."""
    params = _start(output, settings)
    if name:
        params = {**params, 'name': name}
    made = _draw(params, width, height, moments, size=760)
    record = {'id': background_id or uuid.uuid4().hex, 'name': made['params']['name'], 'width': width, 'height': height, 'params': made['params']}
    place = _folder(output, record['id'])
    place.mkdir(parents=True, exist_ok=True)
    pictures = [bytes_of(p) for p in made['pictures']]
    (place / 'preview.jpg').write_bytes(pictures[0])
    (place / 'background.json').write_text(json.dumps(record, ensure_ascii=False), encoding='utf-8')
    return record, pictures, made['notes']


def randomize(output: Path, background_id: str, seed: int) -> tuple[dict, list[bytes], list[str]]:
    old = load(output, background_id)
    params = studio_3d.run({'kind': 'atmosphere-random', 'params': old['params'], 'seed': seed})['params']
    return save(output, params, width=old['width'], height=old['height'])


def save_preset(output: Path, background_id: str, name: str) -> dict:
    record, kept = load(output, background_id), presets(output)
    entry = {'id': 'saved-' + uuid.uuid4().hex[:10], 'name': name.strip()[:80] or record['name'], 'params': {**record['params'], 'name': name.strip()[:80] or record['name']}}
    output.mkdir(parents=True, exist_ok=True)
    (output / 'background-presets.json').write_text(json.dumps([entry, *kept][:200], ensure_ascii=False), encoding='utf-8')
    return {'preset': entry['id'], 'name': entry['name']}


def layer(record: dict) -> dict:
    """A short layer for a project. The picture itself is drawn when the post is previewed or saved."""
    return {'id': 'background-' + uuid.uuid4().hex[:8], 'type': 'image', 'name': 'Background · ' + record['name'], 'role': 'background', 'locked': True,
            'src': REF + record['id'], 'x': 0, 'y': 0, 'w': record['width'], 'h': record['height'], 'rotation': 0, 'opacity': 1, 'color': '#0e2146'}


def insert(output: Path, layers: list) -> list:
    """Copies of the layers with every studio-background: reference replaced by the picture and its settings."""
    out = []
    for item in layers:
        if isinstance(item, dict) and isinstance(item.get('src'), str) and item['src'].startswith(REF):
            record = load(output, item['src'][len(REF):])
            w, h = round(item.get('w') or record['width']), round(item.get('h') or record['height'])
            src = _draw(record['params'], w, h)['pictures'][0]
            item = {**item, 'w': w, 'h': h, 'src': src, 'atmosphere': {'params': record['params'], 'phase': 0, 'w': w, 'h': h, 'of': studio_3d.quick_hash(src)}}
        out.append(item)
    return out


def export(output: Path, background_id: str, file_type: str, width: int, height: int, moment: float = 0, fps: int = 30) -> dict:
    """Write a finished picture or a seamless loop."""
    record = load(output, background_id)
    file_type = {'jpg': 'jpeg'}.get(file_type.lower(), file_type.lower())
    if file_type not in (*PICTURES, *VIDEOS):
        raise Problem('file_type must be one of: ' + ', '.join((*PICTURES, *VIDEOS)))
    place = _folder(output, background_id) / 'exports'
    place.mkdir(exist_ok=True)
    stem = re.sub(r'[^a-z0-9]+', '-', record['name'].lower()).strip('-') or 'background'
    target = place / f"{stem}-{width}x{height}.{'jpg' if file_type == 'jpeg' else file_type}"
    facts = {'file': str(target), 'width': width, 'height': height, 'file_type': file_type}
    if file_type in PICTURES:
        target.write_bytes(bytes_of(_draw(record['params'], width, height, (moment,), file_type)['pictures'][0]))
        return {**facts, 'bytes': target.stat().st_size}
    if not 12 <= fps <= 60 or width % 2 or height % 2 or not (240 <= width <= 3840 and 240 <= height <= 3840):
        raise Problem('For video use 12 to 60 frames per second and an even width and height between 240 and 3840.')
    frames = max(2, round(record['params']['motion']['duration'] * fps))
    sequence = studio_video.create_sequence()['id']
    place_frames = studio_video.SEQ_DIR / sequence
    try:
        studio_3d.run({'kind': 'atmosphere-frames', 'params': record['params'], 'width': width, 'height': height, 'frames': frames, 'frames_dir': str(place_frames)}, timeout=120 + frames * 4)
        plan = studio_video.validate_loop({'seq': sequence, 'frames': frames, 'fps': fps, 'width': width, 'height': height, 'format': file_type})
        done = subprocess.run(studio_video.build_loop_command(plan, target), capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=3600)
        if done.returncode:
            raise Problem('The video could not be encoded. ' + done.stderr[-300:])
    except studio_video.VideoError as exc:
        raise Problem(str(exc)) from exc
    finally:
        shutil.rmtree(place_frames, ignore_errors=True)
    return {**facts, 'bytes': target.stat().st_size, 'seconds': plan['total'], 'fps': fps, 'frames': frames, 'seamless_loop': True, 'sound': False}
