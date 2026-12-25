"""Turns a flat picture into Studio layers: reads the words, takes the picture apart, then finds the font, size
and place of every line and the shape of every card, so that what is imported can also be edited."""
import math
import threading
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from install_fonts import WINDOWS, here
from image_layers import far, filled, hexed, lay, png, take_apart
from image_text import read_text

LEAN = .25   # how far a browser slants a font that has no italic of its own
WEIGHTS = (400, 500, 600, 700, 800, 900)
# The faces style.css gives the Studio: family, weight, italic, file.
FACES = [
    ('Arial', 400, 0, 'arial.ttf'), ('Arial', 700, 0, 'arialbd.ttf'), ('Arial Black', 900, 0, 'ariblk.ttf'),
    ('Segoe UI', 400, 0, 'segoeui.ttf'), ('Segoe UI', 700, 0, 'segoeuib.ttf'), ('Segoe UI', 900, 0, 'seguibl.ttf'),
    ('Georgia', 400, 0, 'georgia.ttf'), ('Georgia', 700, 0, 'georgiab.ttf'),
    ('Palatino Linotype', 400, 0, 'pala.ttf'), ('Palatino Linotype', 700, 0, 'palab.ttf'),
    ('Palatino Linotype', 400, 1, 'palai.ttf'), ('Palatino Linotype', 700, 1, 'palabi.ttf'),
    ('Times New Roman', 400, 0, 'times.ttf'), ('Times New Roman', 700, 0, 'timesbd.ttf'),
    ('Trebuchet MS', 400, 0, 'trebuc.ttf'), ('Trebuchet MS', 700, 0, 'trebucbd.ttf'),
    ('Consolas', 400, 0, 'consola.ttf'), ('Consolas', 700, 0, 'consolab.ttf'), ('Impact', 900, 0, 'impact.ttf'),
    ('Poppins', 400, 0, 'Poppins-Regular.ttf'), ('Poppins', 500, 0, 'Poppins-Medium.ttf'),
    ('Poppins', 600, 0, 'Poppins-SemiBold.ttf'), ('Poppins', 700, 0, 'Poppins-Bold.ttf'),
    ('Dancing Script', 700, 0, 'DancingScript-Bold.ttf'), ('Caveat', 700, 0, 'Caveat-Bold.ttf'), ('Ink Free', 400, 0, 'Inkfree.ttf'),
    ('Segoe Script', 400, 0, 'segoesc.ttf'), ('Segoe Script', 700, 0, 'segoescb.ttf'), ('Segoe Print', 400, 0, 'segoepr.ttf'),
] + [(family, weight, italic, file) for family, italic, file, weights in (
    ('Montserrat', 0, 'Montserrat[wght].ttf', WEIGHTS), ('Montserrat', 1, 'Montserrat-Italic[wght].ttf', (400, 700)),
    ('Inter', 0, 'Inter[opsz,wght].ttf', WEIGHTS), ('Inter', 1, 'Inter-Italic[opsz,wght].ttf', (400, 700)),
    ('Playfair Display', 0, 'PlayfairDisplay[wght].ttf', (400, 700, 900)), ('Playfair Display', 1, 'PlayfairDisplay-Italic[wght].ttf', (400, 700)),
    ('Cinzel', 0, 'Cinzel[wght].ttf', (400, 700))) for weight in weights]
SCRIPTS = {'Dancing Script', 'Caveat', 'Ink Free', 'Segoe Script', 'Segoe Print'}
SLANTED = [(f, w, 2, file) for f, w, i, file in FACES if not i and not any(g == f and j for g, _, j, _ in FACES) and f not in SCRIPTS]
EM = 96      # fonts are measured at this size
_lock = threading.Lock()


@lru_cache(maxsize=None)
def opened(file, weight, small):
    path = here(file)
    font = ImageFont.truetype(str(path), EM)
    if path.name != file and file in WINDOWS:
        weight = WINDOWS[file][1]
    if '[' in path.name:
        axes = font.get_variation_axes()
        values = []
        for axis in axes:
            name = axis['name'].decode() if isinstance(axis['name'], bytes) else str(axis['name'])
            values.append(weight if 'eight' in name else (axis['minimum'] if small else axis['maximum']))
        font.set_variation_by_axes(values)
    return font


@lru_cache(maxsize=6000)
def drawn(face, text, small):
    """A line in a font: its ink as a grey picture, where that ink starts, how far above the line it reaches, its full width."""
    _, weight, italic, file = face
    with _lock:
        font = opened(file, weight, small)
        left, top, right, bottom = font.getbbox(text, anchor='ls')
        width = font.getlength(text)
        if right - left < 1 or bottom - top < 1:
            return None
        pad = EM if italic == 2 else 2
        sheet = Image.new('L', (right - left + 2 * pad, bottom - top + 4))
        ImageDraw.Draw(sheet).text((pad - left, 2 - top), text, font=font, fill=255, anchor='ls')
    grey = np.asarray(sheet)
    if italic == 2:   # slant around the line the letters stand on
        base = 2 - top
        grey = cv2.warpAffine(grey, np.float32([[1, -LEAN, LEAN * base], [0, 1, 0]]), (grey.shape[1], grey.shape[0]), flags=cv2.INTER_LINEAR)
    ys, xs = np.nonzero(grey > 100)
    if not len(ys):
        return None
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return grey[y0:y1, x0:x1], x0 - pad + left, y0 - 2 + top, width


def upright(part):
    """The letters of a line standing level: how much ink each pixel has, and where this picture's middle is."""
    ink, line = part['cover'].astype(np.float32) * 255, part['line']
    turn = line.get('rotation') or line.get('angle') or 0
    h, w = ink.shape
    if turn in (90, -90):
        return np.ascontiguousarray(np.rot90(ink, 1 if turn == 90 else -1)), turn
    if abs(turn) < 1.2:
        return ink, 0
    side_w, side_h = math.ceil(math.hypot(w, h)) + 4, math.ceil(math.hypot(w, h)) + 4
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), turn, 1)
    matrix[:, 2] += (side_w / 2 - w / 2, side_h / 2 - h / 2)
    return cv2.warpAffine(ink, matrix, (side_w, side_h), flags=cv2.INTER_CUBIC).clip(0, 255), turn


def trimmed(ink):
    """Where the letters really begin and end, to a fraction of a pixel."""
    full = max(1.0, float(np.percentile(ink[ink > 0], 92))) if (ink > 0).any() else 1.0
    ink = np.clip(ink / full, 0, 1)

    def ends(profile):
        on = np.nonzero(profile > .5)[0]
        if not len(on):
            return 0.0, float(len(profile))
        a, b = on[0], on[-1]
        return float(a) + .5 - float(min(1, profile[a]) - .5), float(b) + .5 + float(min(1, profile[b]) - .5)
    x0, x1 = ends(ink.max(axis=0))
    y0, y1 = ends(ink.max(axis=1))
    return ink, x0, y0, x1, y1


def likeness(target, face, text, small):
    """How badly a font fits (0 is perfect): both lines get the same box and the same softness, then their ink is compared."""
    model = drawn(face, text, small)
    if model is None:
        return 9.0
    ink, x0, y0, x1, y1 = target
    grey, tall, wide = model[0], y1 - y0, x1 - x0
    squeeze = (wide / max(1, tall)) / (grey.shape[1] / grey.shape[0])
    scale = min(1.0, 30 / max(1, tall))
    height, width = max(6, math.ceil(tall * scale)) + 4, min(1600, max(6, math.ceil(wide * scale))) + 4
    a = cv2.warpAffine(ink.astype(np.float32), np.float32([[scale, 0, 2 - x0 * scale], [0, scale, 2 - y0 * scale]]), (width, height), flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR) \
        if scale == 1 else cv2.resize(ink[max(0, int(y0)):math.ceil(y1), max(0, int(x0)):math.ceil(x1)].astype(np.float32), (width - 4, height - 4), interpolation=cv2.INTER_AREA)
    if scale < 1:
        a = np.pad(a, 2)
    # the font is shrunk to the size of the picture's letters first, so that it gets just as soft
    b = cv2.resize(grey, (max(1, round(wide * scale)), max(1, round(tall * scale))), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    b = np.pad(b, ((2, max(0, height - b.shape[0] - 2)), (2, max(0, width - b.shape[1] - 2))))[:height, :width]
    soft = max(.6, .035 * height)
    a, b = cv2.GaussianBlur(a, (0, 0), soft), cv2.GaussianBlur(b, (0, 0), soft * 1.12)
    best = 0.0
    for dy in (-1, 0, 1):
        moved = np.roll(b, dy, axis=0) if height < 34 else b
        best = max(best, float((a * moved).sum() / math.sqrt(max(1e-9, float((a * a).sum() * (b * b).sum())))))
    gain = float(a.sum() / max(1e-6, b.sum()))
    return (1 - best) + .5 * min(.6, abs(math.log(max(squeeze, 1e-3)))) + .12 * min(1, abs(math.log(max(gain, 1e-3)))) + (.02 if face[0] in SCRIPTS else 0)


def alike(p, q):
    """Two lines set in the same type, as far as size and colour tell."""
    a, b = p['line']['h'] if not p['line'].get('rotation') else p['line']['w'], q['line']['h'] if not q['line'].get('rotation') else q['line']['w']
    return abs(math.log(a / b)) < .16 and np.abs(np.asarray(p['colour'], float) - q['colour']).max() < 40


def dress(texts):
    """Font, weight and size for every line. Lines that look alike share one font, so a paragraph stays a paragraph."""
    for part in texts:
        ink, part['turn'] = upright(part)
        part['level'] = trimmed(ink)
        part['shape'] = ink.shape
        part['clear'] = len([c for c in part['name'] if c.isalnum()])
    groups = []
    for part in sorted(texts, key=lambda p: -p['clear']):
        for group in groups:
            if alike(group[0], part):
                group.append(part)
                break
        else:
            groups.append([part])
    every = FACES + SLANTED
    for group in groups:
        small = group[0]['line']['h'] < 22
        weigh = lambda p: min(24, max(3, p['clear']))
        sample = group[:4]
        scores = [{f: likeness(p['level'], f, p['name'], small) + (.03 if f[2] == 2 else 0) for f in every} for p in sample]
        # the group agrees on a typeface, upright or slanted; every line may still be lighter or bolder
        kinds = {}
        for f in every:
            kinds.setdefault((f[0], bool(f[2])), []).append(f)
        total = {k: sum(min(table[f] for f in faces) * weigh(p) for p, table in zip(sample, scores)) for k, faces in kinds.items()}
        kind = min(total, key=total.get)
        steady = min(kinds[kind], key=lambda f: sum(table[f] * weigh(p) for p, table in zip(sample, scores)))
        for part in group:
            own = {f: likeness(part['level'], f, part['name'], small) for f in kinds[kind]}
            best = min(own, key=own.get)
            if own[steady] - own[best] < (.012 if part['clear'] > 9 else .03):
                best = steady
            part['face'], part['fit'] = best, own[best]
    # one size for lines that share a font and nearly share a size
    for part in texts:
        _, x0, y0, x1, y1 = part['level']
        model = drawn(part['face'], part['name'], part['line']['h'] < 22)
        part['size'] = EM * (y1 - y0) / model[0].shape[0] if model else y1 - y0
        part['model'] = model
    for part in texts:
        near = [q for q in texts if q['face'] == part['face'] and abs(math.log(q['size'] / part['size'])) < .07 and alike(q, part)]
        part['even'] = float(np.median(np.repeat([q['size'] for q in near], [max(1, q['clear']) for q in near])))
    return texts


def text_layer(part):
    """Place a line so that the typed words cover the pictured ones."""
    ink, x0, y0, x1, y1 = part['level']
    size, model = part['even'], part['model']
    w, h = part['w'], part['h']
    mid = (part['x'] + w / 2, part['y'] + h / 2)
    rows, columns = part['shape']
    if model is None:
        left, top, wide = x0, y0, x1 - x0
    else:
        grey, start, above, width = model
        stretch = (x1 - x0) / (grey.shape[1] * size / EM)
        stretch = float(np.clip(stretch, .5, 2))
        wide = width * size / EM * stretch
        left = x0 - start * size / EM * stretch
        base = ((y0 - above * size / EM) + (y1 - (above + grey.shape[0]) * size / EM)) / 2
        top = base - .89 * size
    tall = 1.22 * size
    turn = part['turn']
    # middle of the text box, measured from the middle of the level picture, then turned back onto the poster
    dx, dy = left + wide / 2 - columns / 2, top + tall / 2 - rows / 2
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    cx, cy = mid[0] + c * dx - s * dy, mid[1] + s * dx + c * dy
    x, y = cx - wide / 2, cy - tall / 2
    family, weight, italic, _ = part['face']
    r = lambda v: round(float(v), 4)
    return {'kind': 'text', 'name': part['name'], 'text': part['name'], 'src': png(part['piece']), 'color': hexed(part['colour']),
            'x': r(x), 'y': r(y), 'w': r(wide), 'h': r(tall), 'size': r(size), 'rotation': r(turn),
            'font': family, 'weight': weight, 'italic': bool(italic), 'confidence': round(float(part['line'].get('confidence') or 0), 3),
            'fontMatch': round(max(0.0, 1 - part['fit']), 3),
            'ink': {'x': part['x'], 'y': part['y'], 'w': w, 'h': h}}


# ------------------------------------------------------------------ cards and the canvas

def rounded(w, h, radius, line, fill, stroke):
    """A card as the Studio draws it, on a see-through sheet."""
    k = 4
    sheet = Image.new('RGBA', (w * k, h * k))
    draw = ImageDraw.Draw(sheet)
    draw.rounded_rectangle((0, 0, w * k - 1, h * k - 1), radius * k, fill=(*stroke, 255) if line else (*fill, 255))
    if line:
        draw.rounded_rectangle((line * k, line * k, (w - line) * k - 1, (h - line) * k - 1), max(0, radius - line) * k, fill=(*fill, 255))
    a = np.asarray(sheet).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255
    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    a[..., :3] /= np.maximum(a[..., 3:] / 255, 1e-3)
    return np.clip(np.rint(a), 0, 255).astype(np.uint8)


def card_layer(part, behind):
    """A card as a shape that can be recoloured. Its own pixels come along only when the shape alone would show a difference."""
    piece, w, h = part['piece'], part['w'], part['h']
    out = {'kind': 'image', 'name': 'Card', 'src': png(piece), 'x': part['x'], 'y': part['y'], 'w': w, 'h': h}
    under = behind[part['y']:part['y'] + h, part['x']:part['x'] + w]
    wanted = under.copy()
    lay(wanted, piece, 0, 0)
    solid = filled(piece[..., 3] > 90) if (piece[..., 3] > 90).any() else piece[..., 3] > 0
    if min(w, h) < 8:
        return out
    inner = wanted[h // 4:max(h // 4 + 1, 3 * h // 4), w // 4:max(w // 4 + 1, 3 * w // 4)].reshape(-1, 3)
    fill = tuple(int(v) for v in np.median(inner, axis=0))
    best = None
    lines = [(0, fill)]
    for line in (1, 1.5, 2, 3, 4, 6, 8):
        at = max(0, math.ceil(line / 2) - 1)
        if 2 * line + 4 > min(w, h):
            break
        edge = np.concatenate([wanted[at, w // 5:4 * w // 5], wanted[h - 1 - at, w // 5:4 * w // 5], wanted[h // 5:4 * h // 5, at], wanted[h // 5:4 * h // 5, w - 1 - at]])
        colour = np.median(edge, axis=0)
        if np.abs(colour - fill).max() > 9 and np.median(np.abs(edge - colour).max(axis=1)) < 24:
            lines.append((line, tuple(int(v) for v in colour)))
    # how far in from each corner the card begins, along the diagonal, tells the radius
    half = min(w, h) // 2
    starts = []
    for corner in (solid, solid[:, ::-1], solid[::-1], solid[::-1, ::-1]):
        steps = np.nonzero(np.diagonal(corner)[:half])[0]
        starts.append(steps[0] if len(steps) else half)
    guess = float(np.median(starts)) / (1 - math.sqrt(.5))
    radii = sorted({0 if guess < 2.5 else round(min(half, max(0, guess + d)), 1) for d in (-3, -1.5, 0, 1.5, 3)})
    if len(lines) > 1 and any(line <= 3 for line, _ in lines[1:]):
        lines = lines[1:]    # its edge has another colour all along: it has a border
    for line, stroke in lines:
        for radius in radii:
            model = rounded(w, h, radius, line, fill, stroke)
            seen = under.copy()
            lay(seen, model, 0, 0)
            same = float((far(seen, wanted) <= 10).mean())
            shape = float(((model[..., 3] > 127) == solid).mean())
            if best is None or same + .2 * shape > best[0] + 1e-4:
                best = (same + .2 * shape, same, shape, line, stroke, radius)
    _, same, shape, line, stroke, radius = best
    if shape < .93:
        return out
    out.update(kind='shape', shape='rounded' if radius else 'rectangle', color=hexed(fill), name='Card', match=round(same, 4),
               x=part['x'] + line / 2, y=part['y'] + line / 2, w=w - line, h=h - line)
    if radius:
        out['radius'] = max(0, radius - line / 2)
    if line:
        out.update(stroke=hexed(stroke), strokeWidth=line)
    out['ink'] = {'x': part['x'], 'y': part['y'], 'w': w, 'h': h}
    out['exact'] = same >= .996
    return out


def ground(background):
    """The canvas itself: one colour when that is what it is, otherwise its picture."""
    colour = np.median(background.reshape(-1, 3)[::7], axis=0).round().astype(np.uint8)
    away = far(background, np.broadcast_to(colour, background.shape))
    if (away <= 5).mean() > .985 and (away <= 10).mean() > .998:
        return {'kind': 'solid', 'color': hexed(colour), 'corners': [hexed(colour)] * 4}
    return {'kind': 'picture', 'color': hexed(colour)}


def name_of(part, width, height):
    share = part['w'] * part['h'] / (width * height)
    if part['name'] in ('Backdrop', 'Small details'):
        return part['name']
    if part['h'] < 7 or part['w'] < 7:
        return 'Line'
    return 'Picture' if share > .03 else 'Icon' if .4 < part['w'] / part['h'] < 2.5 else 'Detail'


def import_picture(image, inpainter=None, cutout=None, reader=read_text, log=print):
    image = image.convert('RGB')
    lines = reader(image)
    made = take_apart(image, lines, inpainter, cutout)
    dress(made['texts'])
    behind, components = made['background'].copy(), []
    for part in made['parts']:
        if part['kind'] == 'card':
            components.append(card_layer(part, behind))
        else:
            components.append({'kind': 'image', 'name': name_of(part, image.width, image.height), 'src': png(part['piece']),
                               'x': part['x'], 'y': part['y'], 'w': part['w'], 'h': part['h']})
        lay(behind, part['piece'], part['x'], part['y'])
    components += [text_layer(part) for part in made['texts']]
    return {'version': 2, 'width': image.width, 'height': image.height,
            'lines': [{k: round(float(l[k]), 2) if k != 'text' else l[k] for k in ('text', 'x', 'y', 'w', 'h')} for l in lines],
            'background': png(made['background']), 'backgroundInfo': ground(made['background']), 'components': components,
            'difference': round(made['wrong'], 5)}
