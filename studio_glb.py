"""Bounded, self-contained GLB 2.0 subset for Studio video. No external resources."""
import json
import math
import struct
from pathlib import Path

MAX_BYTES = 32 * 1024 * 1024


def describe(path: Path) -> dict:
    if path.stat().st_size > MAX_BYTES:
        raise ValueError('GLB files must be at most 32 MiB.')
    try:
        return _parse(path.read_bytes())
    except (IndexError, KeyError, TypeError, AttributeError, RecursionError, struct.error, UnicodeError,
            json.JSONDecodeError, OverflowError) as exc:
        raise ValueError('Invalid or truncated GLB file.') from exc


def _parse(data: bytes) -> dict:
    def require(ok, message='Malformed GLB scene or buffer.'):
        if not ok:
            raise ValueError(message)

    def index(items, i):
        require(type(i) is int and 0 <= i < len(items))
        return items[i]

    magic, version, size, n, kind = struct.unpack_from('<4sIII4s', data)
    require(magic == b'glTF' and version == 2 and size == len(data) and kind == b'JSON',
            'Use a binary glTF 2.0 file.')
    require(0 < n <= 4 * 1024 * 1024 and not n % 4)
    length, tag = struct.unpack_from('<I4s', data, 20 + n)
    require(tag == b'BIN\0' and length + n + 28 == size and not length % 4)
    doc = json.loads(data[20:20+n].decode('utf-8'))
    require(doc['asset']['version'] == '2.0')
    require(len(doc['buffers']) == 1 and 'uri' not in doc['buffers'][0] and
            all('uri' not in im and 'bufferView' in im for im in doc.get('images', [])),
            'Embed all buffers and textures inside one GLB.')
    require(not set(doc.get('extensionsUsed', [])) & {'KHR_draco_mesh_compression',
            'EXT_meshopt_compression', 'KHR_texture_basisu', 'EXT_mesh_gpu_instancing'},
            'Export uncompressed geometry and PNG or JPEG textures without instancing.')
    capacity = doc['buffers'][0]['byteLength']
    require(0 <= length - capacity <= 3)
    views = doc['bufferViews']
    for v in views:
        require(v['buffer'] == 0 and v['byteLength'] > 0 and
                0 <= v.get('byteOffset', 0) <= capacity - v['byteLength'])
    for image in doc.get('images', []):
        index(views, image['bufferView'])
        require(image['mimeType'] in ('image/png', 'image/jpeg', 'image/webp'))
    accessors = doc['accessors']
    for a in accessors:
        require('sparse' not in a, 'Expand sparse accessors before importing.')
        view = index(views, a['bufferView'])
        width = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[a['componentType']]
        stride = width * {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        step = view.get('byteStride', stride)
        require(type(a['count']) is int and 0 < a['count'] <= 1200000 and step >= stride)
        require(0 <= a.get('byteOffset', 0) <= view['byteLength'] - (a['count']-1)*step - stride)
    nodes = doc['nodes']
    require(0 < len(nodes) <= 3000)
    seen = set()
    triangles = 0

    def visit(i, depth=0):
        nonlocal triangles
        obj = index(nodes, i)
        require(i not in seen and depth <= 100, 'Invalid or excessively deep GLB hierarchy.')
        seen.add(i)
        if 'mesh' in obj:
            for p in index(doc['meshes'], obj['mesh'])['primitives']:
                vertices = index(accessors, p['attributes']['POSITION'])
                count = index(accessors, p['indices'])['count'] if 'indices' in p else vertices['count']
                require(p.get('mode', 4) == 4 and not count % 3, 'Use triangular GLB meshes.')
                triangles += count // 3
                require(triangles <= 400000, 'Use at most 400,000 triangles.')
        for child in obj.get('children', []):
            visit(child, depth + 1)

    require(len(doc['scenes']) == 1, 'Export one scene per GLB.')
    for i in index(doc['scenes'], doc.get('scene', 0))['nodes']:
        visit(i)
    require(triangles > 0, 'The GLB contains no visible mesh.')
    clips = []
    for i, animation in enumerate(doc.get('animations', [])):
        duration = 0
        for sampler in animation['samplers']:
            times = index(accessors, sampler['input'])
            index(accessors, sampler['output'])
            require(times['type'] == 'SCALAR' and times['componentType'] == 5126)
            last = times['max'][0]
            require(math.isfinite(last) and 0 <= last <= 900)
            duration = max(duration, last)
        for channel in animation['channels']:
            index(animation['samplers'], channel['sampler'])
            index(nodes, channel['target']['node'])
            require(channel['target']['path'] in ('weights', 'rotation', 'translation', 'scale'))
        clips.append({'name': str(animation.get('name') or f'Action {i+1}')[:80], 'duration': duration})
    return {'kind': 'model', 'triangles': triangles, 'animations': clips, 'hasAudio': False,
            'duration': max((c['duration'] for c in clips), default=0)}
