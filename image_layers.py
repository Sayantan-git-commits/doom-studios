"""Take a flat picture apart into layers that add up to exactly the same picture again.

The picture is peeled from the front: the letters come off first (as letters, not as boxes), then everything
that stands on the canvas, then whatever stands on each card, and so on. What was hidden behind a piece is
filled in from what surrounds it. Every piece keeps its own original pixels, and its soft edge is worked out
against the filled-in surface behind it, so putting all layers back gives the original.
"""
import base64
import io
import math

import cv2
import numpy as np
from PIL import Image

from image_text import straighten

LIMIT = 290   # a Studio project holds 300 layers; a few stay free for the person editing


def png(array):
    out = io.BytesIO()
    Image.fromarray(array).save(out, 'PNG', compress_level=6)
    return base64.b64encode(out.getvalue()).decode('ascii')


def hexed(colour):
    return '#%02x%02x%02x' % tuple(int(np.clip(round(float(v)), 0, 255)) for v in colour)


def far(a, b):
    return np.abs(a.astype(np.int16) - b.astype(np.int16)).max(axis=2)


def disc(radius):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1, 2 * radius + 1))


def grow(mask, radius):
    return cv2.dilate(mask.astype(np.uint8), disc(radius)).astype(bool) if radius > 0 else mask


def filled(mask):
    """A shape with its holes closed."""
    padded = np.pad(mask.astype(np.uint8), 1)
    flood = padded.copy()
    cv2.floodFill(flood, None, (0, 0), 1)
    return (padded | (1 - flood))[1:-1, 1:-1].astype(bool)


def spread(seed, allowed):
    """Everything in allowed that touches the seed."""
    count, labels = cv2.connectedComponents((allowed | seed).astype(np.uint8), connectivity=8)
    keep = np.zeros(count, bool)
    keep[np.unique(labels[seed])] = True
    keep[0] = False
    return keep[labels]


def noise_of(pixels):
    """How restless a flat area of this picture is. Generated pictures are never perfectly flat."""
    soft = cv2.medianBlur(pixels, 5)
    step = far(pixels, soft)
    return float(np.percentile(step, 60))


def fit_surface(pixels, where, tolerance, border=None, share=.35):
    """One flat colour or one even gradient that explains most of an area; None when nothing does."""
    ys, xs = np.nonzero(where)
    if len(ys) < 60:
        return None
    if len(ys) > 60000:
        pick = np.random.default_rng(0).choice(len(ys), 60000, replace=False)
        ys, xs = ys[pick], xs[pick]
    values = pixels[ys, xs].astype(np.float32)
    h, w = where.shape
    x, y = xs / max(1, w - 1) - .5, ys / max(1, h - 1) - .5
    # start at the commonest colour, then let the surface tilt a little
    keys = (values.astype(np.int32) >> 3)
    flat = keys[:, 0] * 1024 + keys[:, 1] * 32 + keys[:, 2]
    start = np.median(values[flat == np.bincount(flat).argmax()], axis=0)
    level = np.median(values[np.abs(values - start).max(axis=1) <= 2 * tolerance], axis=0)
    level_share = (np.abs(values - level).max(axis=1) <= tolerance).mean()
    design = np.column_stack((np.ones_like(x), x, y)).astype(np.float32)
    coefficients = np.zeros((3, 3), np.float32)
    coefficients[0] = start
    for step in range(9):
        error = np.abs(values - design @ coefficients).max(axis=1)
        near = error <= max(tolerance, 3.2 * tolerance * (1 - step / 5))
        if near.sum() < 40:
            return None
        coefficients = np.linalg.lstsq(design[near], values[near], rcond=None)[0].astype(np.float32)
    error = np.abs(values - design @ coefficients).max(axis=1)
    good = error <= tolerance
    if level_share < share and good.mean() < share:
        return None
    tilt = np.abs(coefficients[1:]).max()
    # two areas of slightly different colour look like a gradient; believe in one only when it explains a lot more
    rough = good.any() and np.median(error[good]) > 1.2 + .9 * (tolerance - 5) / 2.2   # a real gradient fits closely
    if level_share >= share and (good.mean() < level_share + .22 or tilt < 2 or rough):
        coefficients = np.zeros((3, 3), np.float32)
        coefficients[0] = level
    gx = (np.arange(w, dtype=np.float32) / max(1, w - 1) - .5)[None, :, None]
    gy = (np.arange(h, dtype=np.float32) / max(1, h - 1) - .5)[:, None, None]
    surface = np.clip(coefficients[0] + gx * coefficients[1] + gy * coefficients[2], 0, 255)
    surface = np.rint(surface).astype(np.uint8)
    if border is not None and border.any() and (far(pixels, surface)[border] <= tolerance * 1.5).mean() < .5:
        return None
    return surface


def settle(surface, area, trusted, reach):
    """Bend a surface a little towards the real colours around it, so that a filled place shows no seam."""
    weight = trusted.astype(np.float32)
    rest = (area.astype(np.float32) - surface) * weight[..., None]
    total = np.zeros_like(rest)
    share = np.zeros_like(weight)
    for k, strength in ((1, 1.0), (4, .02), (16, .0004)):
        sigma = min(reach * k, 400)
        small = max(1, int(sigma // 4))
        size = (max(1, weight.shape[1] // small), max(1, weight.shape[0] // small))
        shape = (weight.shape[1], weight.shape[0])
        total += strength * cv2.resize(cv2.GaussianBlur(cv2.resize(rest, size, interpolation=cv2.INTER_AREA), (0, 0), sigma / small), shape)
        share += strength * cv2.resize(cv2.GaussianBlur(cv2.resize(weight, size, interpolation=cv2.INTER_AREA), (0, 0), sigma / small), shape)
    return np.clip(np.rint(surface + total / np.maximum(share, 1e-5)[..., None]), 0, 255).astype(np.uint8)


def membrane(area, hole):
    """Stretch the colours around a hole smoothly across it, with no seam at the edge."""
    known = (~hole).astype(np.float32)
    levels = [(area.astype(np.float32) * known[..., None], known)]
    while min(levels[-1][1].shape) > 2:
        colour, weight = levels[-1]
        size = (max(1, (weight.shape[1] + 1) // 2), max(1, (weight.shape[0] + 1) // 2))
        levels.append((cv2.resize(colour, size, interpolation=cv2.INTER_AREA), cv2.resize(weight, size, interpolation=cv2.INTER_AREA)))
    colour, weight = levels[-1]
    full = colour / np.maximum(weight, 1e-6)[..., None]
    for colour, weight in reversed(levels[:-1]):
        full = cv2.resize(full, (weight.shape[1], weight.shape[0]), interpolation=cv2.INTER_LINEAR)
        part = np.clip(weight, 0, 1)[..., None]
        own = colour / np.maximum(weight, 1e-6)[..., None]
        keep = weight >= .999
        full = np.where(part > 0, own * part + full * (1 - part), full)
        for _ in range(12):
            full = np.where(keep[..., None], own, cv2.blur(full, (3, 3), borderType=cv2.BORDER_REPLICATE))
    return np.clip(np.rint(full), 0, 255).astype(np.uint8)


def smooth_around(area, ring, limit=9):
    """Whether the picture next to a hole has no detail that a smooth filling would miss."""
    if ring.sum() < 20:
        return False
    soft = cv2.GaussianBlur(area, (0, 0), 3)
    return np.percentile(far(area, soft)[ring], 80) < limit


def patch(pixels, hole, inpainter=None):
    """Fill holes in a photo or a pattern, each at its own full size."""
    result = pixels.copy()
    if not hole.any():
        return result
    reach = grow(hole, max(6, round(min(hole.shape) * .012)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(reach.astype(np.uint8), connectivity=8)
    order = sorted(range(1, count), key=lambda i: -stats[i][4])
    for rank, index in enumerate(order):
        x, y, w, h = stats[index][:4]
        around = max(24, round(.45 * max(w, h)))
        x0, y0, x1, y1 = max(0, x - around), max(0, y - around), min(hole.shape[1], x + w + around), min(hole.shape[0], y + h + around)
        here = hole[y0:y1, x0:x1] & (labels[y0:y1, x0:x1] == index)
        area = result[y0:y1, x0:x1]
        rest = hole[y0:y1, x0:x1]
        near = grow(here, 5) & ~rest
        if near.sum() > 20:
            paper = fit_surface(area, grow(here, 9) & ~rest, 9, share=.9)
            if paper is not None:
                area[here] = settle(paper, area, near & (far(area, paper) <= 12), 6)[here]
                continue
        if smooth_around(area, grow(here, 12) & ~grow(rest, 3)):
            area[here] = membrane(area, rest)[here]
            continue
        if rank < 10 and inpainter is not None and here.sum() > 60:
            fill = np.asarray(inpainter(Image.fromarray(area), rest))
        else:
            fill = cv2.inpaint(area, rest.astype(np.uint8), 4, cv2.INPAINT_TELEA)
        area[here] = fill[here]
    return result


def see_through(pixels, behind, mask, ink=None):
    """A piece with soft edges that gives back its exact pixels when laid over what is behind it."""
    source, back = pixels.astype(np.float32), behind.astype(np.float32)
    change = source - back
    least = np.max(np.where(change >= 0, change / np.maximum(255 - back, 1), -change / np.maximum(back, 1)), axis=2)
    if ink is None:
        inside = cv2.distanceTransform(np.pad(mask.astype(np.uint8), 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
        ratio = source / np.maximum(back, 1)
        shadow = (change.max(axis=2) <= 1) & (np.ptp(ratio, axis=2) < .04) & (least < .6)
        opacity = np.where((inside <= 1.8) | shadow, least, 1.0)
    else:  # letters: how far each pixel went from the paper to the ink
        toward = np.asarray(ink, np.float32) - back
        part = (change * toward).sum(axis=2) / np.maximum((toward * toward).sum(axis=2), 1)
        opacity = np.where(part > .9, 1.0, np.maximum(np.clip(part, 0, 1), least))
    opacity = np.where(mask, np.ceil(np.clip(opacity, 0, 1) * 255) / 255, 0)
    colours = (source - back * (1 - opacity[..., None])) / np.maximum(opacity[..., None], 1 / 255)
    out = np.zeros((*mask.shape, 4), np.uint8)
    out[..., :3] = np.clip(np.rint(colours), 0, 255)
    out[..., 3] = np.rint(opacity * 255)
    out[out[..., 3] == 0] = 0
    return out


def lay(base, piece, x, y):
    """Put a piece on the picture the way a browser does."""
    h, w = piece.shape[:2]
    area = base[y:y + h, x:x + w]
    a = piece[..., 3:].astype(np.float32) / 255
    area[:] = np.rint(piece[..., :3] * a + area * (1 - a)).astype(np.uint8)


# ------------------------------------------------------------------ letters

def outline_of(line, shape, pad):
    """The slanted box of a line as a filled mask, and the level box around it."""
    x, y, w, h, t = line['x'], line['y'], line['w'], line['h'], math.radians(line.get('angle') or 0)
    cx, cy, hw, hh = x + w / 2, y + h / 2, w / 2 + pad, h / 2 + pad
    c, s = math.cos(t), math.sin(t)
    points = np.float32([[cx + c * u * hw - s * v * hh, cy + s * u * hw + c * v * hh] for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    x0, y0 = np.maximum(np.floor(points.min(axis=0)).astype(int) - 2, 0)
    x1, y1 = np.ceil(points.max(axis=0)).astype(int) + 3
    x1, y1 = min(shape[1], int(x1)), min(shape[0], int(y1))
    mask = np.zeros((max(1, y1 - y0), max(1, x1 - x0)), np.uint8)
    cv2.fillPoly(mask, [np.rint(points - (x0, y0)).astype(np.int32)], 1)
    return mask.astype(bool), int(x0), int(y0)


def widen(pixels, line, tolerance):
    """Stretch a line over a first or last letter its box missed: same colour, same row, a letter's space away."""
    if line.get('rotation') or abs(line.get('angle') or 0) > 3 or line['w'] < .5 * line['h']:
        return line
    size, out = line['h'], dict(line)
    x0, x1 = max(0, round(line['x'] - 2.4 * size)), min(pixels.shape[1], round(line['x'] + line['w'] + 2.4 * size))
    y0, y1 = max(0, round(line['y'] - .12 * size)), min(pixels.shape[0], round(line['y'] + 1.12 * size))
    strip = pixels[y0:y1, x0:x1]
    a, b = round(line['x'] - x0), round(line['x'] + line['w'] - x0)
    own = strip[:, max(0, a):b].reshape(-1, 3).astype(np.float32)
    paper = np.median(np.concatenate([strip[0, max(0, a):b], strip[-1, max(0, a):b]]), axis=0)
    away = np.linalg.norm(own - paper, axis=1)
    top = np.percentile(away, 96)
    if top < 5 * tolerance:
        return line
    ink = np.median(own[away > .8 * top], axis=0)
    toward = ink - paper
    part = ((strip - paper) @ toward) / float(toward @ toward)
    off = np.linalg.norm(strip - paper - np.clip(part, 0, 1.1)[..., None] * toward, axis=2)
    mark = (part > .4) & (off < .3 * np.linalg.norm(toward))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mark.astype(np.uint8), connectivity=8)
    parts = [stats[i] for i in range(1, count) if stats[i][4] > .012 * size * size]
    good = [p for p in parts if p[3] > .38 * size and p[1] > 0 and p[1] + p[3] < strip.shape[0] and p[2] < 1.3 * size]
    changed = True
    while changed:
        changed = False
        for p in good:
            if p[0] < a - 1 and a - (p[0] + p[2]) < .2 * size and (p[2] < .9 * size or p[0] + p[2] > a):
                a, changed = int(p[0]), True
            if p[0] + p[2] > b + 1 and p[0] - b < .2 * size and (p[2] < .9 * size or p[0] < b):
                b, changed = int(p[0] + p[2]), True
    if a + x0 < line['x'] or b + x0 > line['x'] + line['w']:
        left, right = min(line['x'], a + x0 - 1), max(line['x'] + line['w'], b + x0 + 1)
        out.update(x=left, w=right - left)
    return out


def letters_of(pixels, line, tolerance, others=None):
    """Which pixels are the letters of a line, their colour, and the paper when the paper is plain."""
    size = min(line['w'], line['h']) if line.get('rotation') else line['h']
    pad = max(2, round(.16 * size))
    zone, x0, y0 = outline_of(line, pixels.shape, pad)
    core, cx, cy = outline_of(line, pixels.shape, max(1, round(.05 * size)))
    tight = np.zeros_like(zone)
    tight[cy - y0:cy - y0 + core.shape[0], cx - x0:cx - x0 + core.shape[1]] = core[:zone.shape[0] - (cy - y0), :zone.shape[1] - (cx - x0)]
    area = pixels[y0:y0 + zone.shape[0], x0:x0 + zone.shape[1]]
    rim = zone & ~cv2.erode(np.pad(zone.astype(np.uint8), 1), disc(2))[1:-1, 1:-1].astype(bool)
    paper = fit_surface(area, zone, tolerance, rim, share=.3)
    if paper is not None:
        away = far(area, paper)
        strong = max(3.0 * tolerance, .3 * float(np.percentile(away[tight], 96))) if tight.any() else 3 * tolerance
        ink = (away > strong) & zone
        if not ink.any():
            return None
        ink = spread(ink, (away > tolerance) & zone & grow(ink, max(2, round(.1 * size))))
    else:
        # lettering on a photo or brush stroke: the ink is the colour found in the middle but not around the rim
        free = rim if others is None else rim & ~others[y0:y0 + zone.shape[0], x0:x0 + zone.shape[1]]
        if free.sum() < .15 * rim.sum():
            free = rim
        values = area[zone].astype(np.float32)
        _, tags, centres = cv2.kmeans(values, 3, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 1), 2, cv2.KMEANS_PP_CENTERS)
        where = np.full(zone.shape, -1)
        where[zone] = tags[:, 0]
        score = [((where == i) & tight).sum() / max(1, tight.sum()) - 1.4 * ((where == i) & free).sum() / max(1, free.sum()) for i in range(3)]
        centre = centres[int(np.argmax(score))]
        away = np.linalg.norm(area.astype(np.float32) - centre, axis=2)
        rest = [np.linalg.norm(area.astype(np.float32) - c, axis=2) for i, c in enumerate(centres) if i != int(np.argmax(score))]
        ink = zone & (away < np.minimum.reduce(rest))
    # a rule, a frame or a picture that only passes through is not part of the line
    count, labels, stats, _ = cv2.connectedComponentsWithStats(ink.astype(np.uint8), connectivity=8)
    foreign = np.zeros_like(ink)
    for i in range(1, count):
        part = labels == i
        outside = (part & ~tight).sum() / stats[i][4]
        edge = (part & rim).sum()
        long = max(stats[i][2], stats[i][3]) > .9 * max(zone.shape) and min(stats[i][2], stats[i][3]) < .16 * size
        if outside > .55 or long or stats[i][4] < 2 or (paper is None and (stats[i][4] < .004 * size * size or edge > .35 * stats[i][4])):
            ink[part] = False
            foreign |= part
    if ink.sum() < 6:
        return None
    thick = cv2.erode(ink.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    body = thick if thick.sum() > 12 else ink
    if paper is not None and body is ink:
        body = ink & (away >= np.percentile(away[ink], 70))
    colour = np.median(area[body], axis=0)
    if paper is not None:  # thin strokes never reach their full colour in most pixels: go by the fullest ones
        strong = ink & (away >= np.percentile(away[ink], 86))
        colour = np.median(area[strong], axis=0)
    if paper is not None:
        dust = (away > .7 * tolerance) & zone & ~grow(foreign, 2) & grow(ink, max(3, round(.3 * size)))
        soft = (grow(ink, 1) & zone) | dust
    else:  # an outline, a bevel or a shadow belongs to painted lettering
        reach = max(2, round((.1 if size > 60 else .055) * size))
        soft = grow(ink, reach)
        ring = grow(ink, max(2, round(.07 * size))) & ~grow(ink, 1)
        if size > 24 and ring.any():   # a drawn outline: one colour all the way round the letters, and not the colour further out
            edge = np.median(area[ring], axis=0)
            alike = np.abs(area.astype(np.float32) - edge).max(axis=2) < 34
            if alike[ring].mean() > .6 and alike[rim].mean() < .5:
                soft |= grow(spread(alike & ring, alike & grow(ink, round(.3 * size))), 2) & grow(ink, round(.3 * size))
    plain = False
    if paper is not None:
        calm = zone & ~soft & ~grow(foreign, 2)
        plain = calm.sum() > 30 and float(np.percentile(away[calm], 70)) <= .5 * tolerance
        paper = settle(paper, area, zone & ~soft & (away <= tolerance), max(3, .25 * size))
    return {'x': x0, 'y': y0, 'ink': soft, 'solid': ink, 'paper': paper, 'plain': plain, 'colour': colour}


def lift_text(pixels, lines, tolerance, inpainter):
    """Take every line off. Returns the picture without text and the lines that came off, each with its letters."""
    clean, pieces, hole = pixels.copy(), [], np.zeros(pixels.shape[:2], bool)
    lines = [widen(pixels, line, tolerance) for line in lines]
    boxes = [outline_of(line, pixels.shape, max(1, round(.1 * line['h']))) for line in lines]
    uneven = np.zeros_like(hole)
    for index, line in enumerate(lines):
        others = np.zeros_like(hole)
        for k, (mask, x, y) in enumerate(boxes):
            if k != index:
                others[y:y + mask.shape[0], x:x + mask.shape[1]] |= mask
        found = letters_of(pixels, line, tolerance, others)
        if found is None:
            continue
        x, y, mask = found['x'], found['y'], found['ink']
        h, w = mask.shape
        if found['paper'] is not None:
            clean[y:y + h, x:x + w][mask] = found['paper'][mask]
            if not found['plain']:
                uneven[y:y + h, x:x + w] |= mask
        else:
            hole[y:y + h, x:x + w] |= grow(mask, 3)
        pieces.append((line, found))
    if uneven.any():   # paper with a shade of its own: carry the real colours across instead of one flat guess
        count, labels, stats, _ = cv2.connectedComponentsWithStats(grow(uneven, 6).astype(np.uint8), connectivity=8)
        for i in range(1, count):
            x, y, w, h = stats[i][:4]
            m = 40
            x0, y0, x1, y1 = max(0, x - m), max(0, y - m), x + w + m, y + h + m
            area, bad = clean[y0:y1, x0:x1], (uneven | hole)[y0:y1, x0:x1]
            own = uneven[y0:y1, x0:x1] & (labels[y0:y1, x0:x1] == i)
            if smooth_around(area, grow(own, 8) & ~grow(bad, 2)):
                area[own] = membrane(area, bad)[own]
    if hole.any():
        clean = patch(clean, hole, inpainter)
    return clean, pieces, hole


# ------------------------------------------------------------------ everything that is not text

class Peeler:
    def __init__(self, pixels, tolerance, inpainter, cutout, mended=None, words=()):
        self.words = [(w['x'] + w['w'] / 2, w['y'] + w['h'] / 2) for w in words]
        self.pixels, self.tolerance, self.inpainter, self.cutout = pixels, tolerance, inpainter, cutout
        self.parts = []
        self.size = min(pixels.shape[:2])
        self.busy = False
        self.mended = np.zeros(pixels.shape[:2], bool) if mended is None else mended

    def add(self, kind, name, piece, x, y, **more):
        seen = piece[..., 3] > 0
        if not seen.any():
            return
        ys, xs = np.nonzero(seen)
        top, left, bottom, right = ys.min(), xs.min(), ys.max() + 1, xs.max() + 1
        self.parts.append({'kind': kind, 'name': name, 'x': int(x + left), 'y': int(y + top), 'w': int(right - left), 'h': int(bottom - top),
                           'piece': piece[top:bottom, left:right].copy(), **more})

    def pieces_on(self, area, surface, where, tolerance):
        """What stands on a surface: solid marks together with their soft edges and shadows."""
        away = far(area, surface)
        marks = (away > 1.7 * tolerance) & where
        if not marks.any():
            return np.zeros(where.shape, np.int32), []
        marks = spread(marks, (away > .75 * tolerance) & where & grow(marks, max(3, round(self.size * .02))))
        small = cv2.morphologyEx(marks.astype(np.uint8), cv2.MORPH_CLOSE, disc(1))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(small, connectivity=8)
        labels = np.where(where, labels, 0)
        return labels, [(i, *map(int, stats[i])) for i in range(1, count)]

    def gather(self, labels, stats, taken, faint=()):
        """Small marks close together are one thing: the parts of an icon, the dots of a dotted line."""
        reach = max(3, round(self.size * .008))
        small = [s for s in stats if s[0] not in taken and max(s[3], s[4]) < .16 * self.size]
        group = {s[0]: s[0] for s in stats}

        def root(i):
            while group[i] != i:
                group[i] = group[group[i]]
                i = group[i]
            return i
        small.sort(key=lambda s: s[1])
        for a in range(len(small)):
            _, ax, ay, aw, ah, _ = small[a]
            for b in range(a + 1, len(small)):
                _, bx, by, bw, bh, _ = small[b]
                if bx > ax + aw + reach:
                    break
                if by <= ay + ah + reach and ay <= by + bh + reach:
                    group[root(small[a][0])] = root(small[b][0])
        # strokes lying inside the frame of a thin drawing (a chart with its axes and grid) belong to that drawing
        loose, frames = [s for s in stats if s[0] not in taken], set()
        for s in loose:
            if s[3] < .1 * self.size or s[4] < .1 * self.size or s[5] > .3 * s[3] * s[4]:
                continue
            frames.add(s[0])
            for o in loose:
                w = min(s[1] + s[3], o[1] + o[3]) - max(s[1], o[1])
                h = min(s[2] + s[4], o[2] + o[4]) - max(s[2], o[2])
                if o is not s and o[3] * o[4] <= s[3] * s[4] and w > 0 and h > 0 and w * h > .7 * o[3] * o[4] and o[5] < .5 * max(s[5], 400):
                    group[root(o[0])] = root(s[0])
        sets = {}
        for s in stats:
            if s[0] not in taken:
                sets.setdefault(root(s[0]), []).append(s)
        for o in faint:
            for s in loose:
                if s[0] in frames and s[1] - 3 <= o[1] and s[2] - 3 <= o[2] and o[1] + o[3] <= s[1] + s[3] + 3 and o[2] + o[4] <= s[2] + s[4] + 3:
                    sets[root(s[0])].append(o)
                    break
        return list(sets.values())

    def put_card(self, area, surface, bare, inside, x0, y0, x, y, whole, face, depth):
        """Lift a card with everything on it: first what stands on it, then the empty card itself."""
        ph, pw = whole.shape
        here = area[y:y + ph, x:x + pw]
        inside[y:y + ph, x:x + pw] |= whole
        place = len(self.parts)
        rim = whole & ~cv2.erode(np.pad(whole.astype(np.uint8), 1), disc(self.rim_of(here, whole, face)))[1:-1, 1:-1].astype(bool)
        empty = self.peel(x0 + x, y0 + y, whole & ~rim, face, depth + 1) if depth < 5 else here.copy()
        behind = surface[y:y + ph, x:x + pw]
        before = len(self.parts)
        self.add('card', 'Card', see_through(empty, behind, whole), x0 + x, y0 + y, face=np.median(face[whole], axis=0), depth=depth, flat=True)
        if len(self.parts) > before:
            self.parts.insert(place, self.parts.pop())   # a card goes behind what stands on it
        bare[y:y + ph, x:x + pw][whole] = behind[whole]

    def holds_text(self, x, y, w, h):
        return any(x < cx < x + w and y < cy < y + h for cx, cy in self.words)

    def big_enough(self, x, y, w, h):
        """A small flat shape without words on it is an icon or a bar, not a card."""
        share = w * h / (self.pixels.shape[0] * self.pixels.shape[1])
        return share > .02 or share > .0011 and self.holds_text(x, y, w, h)

    def real(self, own, x, y):
        """A card needs an edge that was in the picture, not one that the filling-in made."""
        rim = own & ~cv2.erode(np.pad(own.astype(np.uint8), 1), disc(2))[1:-1, 1:-1].astype(bool)
        return not rim.any() or self.mended[y:y + own.shape[0], x:x + own.shape[1]][rim].mean() < .3

    def faces(self, area, where, surface, x0, y0):
        """Flat panels of another colour than the surface, found by their calm insides instead of their outline."""
        h, w = where.shape
        all_pixels = self.pixels.shape[0] * self.pixels.shape[1]
        if h * w < .012 * all_pixels:
            return []
        away = far(area, surface)
        calm = cv2.GaussianBlur(area, (0, 0), 1)
        step = np.maximum(far(calm, np.roll(calm, 1, axis=0)), far(calm, np.roll(calm, 1, axis=1)))
        quiet = (step < 4) & (away > .9 * self.tolerance) & where
        quiet = cv2.morphologyEx(quiet.astype(np.uint8), cv2.MORPH_OPEN, disc(5))  # wide enough to cut thin bridges between panels
        count, labels, stats, _ = cv2.connectedComponentsWithStats(quiet, connectivity=4)
        found, used = [], np.zeros(where.shape, bool)
        for index in sorted(range(1, count), key=lambda i: -stats[i][2] * stats[i][3]):
            x, y, pw, ph, size = map(int, stats[index])
            if size < .0008 * all_pixels or pw < 30 or ph < 14 or size > .93 * where.sum() or not self.big_enough(x0 + x, y0 + y, pw, ph):
                continue
            m = 12
            left, top, right, bottom = max(0, x - m), max(0, y - m), min(w, x + pw + m), min(h, y + ph + m)
            own = filled(labels[top:bottom, left:right] == index)
            if own.sum() < .8 * pw * ph and not self.roundish(own[y - top:y - top + ph, x - left:x - left + pw]):
                continue
            if used[top:bottom, left:right][own].mean() > .1:
                continue
            # out to the edge, over a border line when there is one
            near = away[top:bottom, left:right] > .75 * self.tolerance
            for _ in range(7):
                ring = grow(own, 1) & ~own & where[top:bottom, left:right]
                if not ring.any() or near[ring].mean() < .55:
                    break
                own |= ring & near
            own = filled(cv2.morphologyEx(own.astype(np.uint8), cv2.MORPH_OPEN, disc(3)).astype(bool)) & where[top:bottom, left:right]
            if own.sum() < size * .9:
                continue
            ys, xs = np.nonzero(own)  # rounded corners of the border line lie inside the card's own frame
            frame = np.zeros_like(own)
            frame[ys.min():ys.max() + 1, xs.min():xs.max() + 1] = True
            own = filled(own | (near & frame & grow(own, 14) & where[top:bottom, left:right]))
            if not self.real(own, x0 + left, y0 + top):
                continue
            around = grow(own, 3) & ~grow(own, 1) & where[top:bottom, left:right]
            if around.any() and (away[top:bottom, left:right][around] <= 1.5 * self.tolerance).mean() < .75:
                continue  # it stands on something else, which comes off as a whole
            used[top:bottom, left:right] |= own
            found.append((left, top, own))
        return found

    def peel(self, x0, y0, where, surface, depth):
        """Lift what stands on a surface. Returns the area with those places showing the bare surface."""
        h, w = where.shape
        area = self.pixels[y0:y0 + h, x0:x0 + w]
        bare = area.copy()
        tolerance = self.tolerance
        inside = np.zeros(where.shape, bool)
        surface = settle(surface, area, where & ~grow(far(area, surface) > .9 * tolerance, 2), max(4, .006 * self.size))
        speck = max(14, .00002 * self.pixels.shape[0] * self.pixels.shape[1])
        patched = self.mended[y0:y0 + h, x0:x0 + w]

        def marks():
            """The separate marks on the surface outside the cards that are already off, clear ones and faint ones."""
            labels, stats = self.pieces_on(area, surface, where & ~inside, tolerance)
            away = far(area, surface)
            peak = np.zeros(int(labels.max()) + 1)
            np.maximum.at(peak, labels.ravel(), away.ravel())
            if patched.any():
                stats = [s for s in stats if (patched[s[2]:s[2] + s[4], s[1]:s[1] + s[3]][labels[s[2]:s[2] + s[4], s[1]:s[1] + s[3]] == s[0]]).mean() < .6]
            every = [s for s in stats if s[5] >= 3]
            stats = [s for s in every if s[5] >= 5 and (peak[s[0]] > 3.4 * tolerance or s[5] > 12 * speck) and (s[5] >= speck or peak[s[0]] > 6 * tolerance)]
            clear = {s[0] for s in stats}
            if self.busy and depth:  # grain and texture are not things
                stats = [s for s in stats if s[5] > .0006 * self.pixels.shape[0] * self.pixels.shape[1]]
            return labels, stats, [s for s in every if s[0] not in clear]

        def cards(labels, stats, cover):
            for index, x, y, pw, ph, _ in sorted(stats, key=lambda s: -s[3] * s[4]):  # the largest first
                if pw < 30 or ph < 16 or not self.big_enough(x0 + x, y0 + y, pw, ph):
                    continue
                own = labels[y:y + ph, x:x + pw] == index
                if inside[y:y + ph, x:x + pw][own].mean() > .02:
                    continue
                whole = filled(own)
                if whole.sum() < cover * pw * ph and not self.roundish(whole):
                    continue
                card = self.card(area[y:y + ph, x:x + pw], whole)
                if card is None or not self.real(whole, x0 + x, y0 + y):
                    continue
                self.put_card(area, surface, bare, inside, x0, y0, x, y, whole, card[1], depth)

        # cards standing free, then those joined by arrows or neighbours, then the ragged ones
        cards(*marks()[:2], .94)
        for x, y, own in self.faces(area, where & ~inside, surface, x0, y0):
            ph, pw = own.shape
            card = self.card(area[y:y + ph, x:x + pw], own)
            if card is not None:
                self.put_card(area, surface, bare, inside, x0, y0, x, y, own, card[1], depth)
        cards(*marks()[:2], .72)
        labels, stats, faint = marks()
        taken = set()
        for members in self.gather(labels, stats, taken, faint):
            x, y = min(s[1] for s in members), min(s[2] for s in members)
            right, bottom = max(s[1] + s[3] for s in members), max(s[2] + s[4] for s in members)
            x, y, right, bottom = max(0, x - 1), max(0, y - 1), min(w, right + 1), min(h, bottom + 1)
            mask = grow(np.isin(labels[y:bottom, x:right], [s[0] for s in members]), 1) & where[y:bottom, x:right] & ~inside[y:bottom, x:right]
            if not mask.any():
                continue
            # enclosed bits of the surface stay with the surface
            behind = surface[y:bottom, x:right]
            self.lift(area[y:bottom, x:right], behind, mask, x0 + x, y0 + y, depth)
            bare[y:bottom, x:right][mask] = behind[mask]
        return bare

    def lift(self, area, behind, mask, x, y, depth):
        """One picture, or several when separate things only hang together by a dim backdrop."""
        all_pixels = self.pixels.shape[0] * self.pixels.shape[1]
        if mask.sum() > .03 * all_pixels:
            away = cv2.GaussianBlur(far(area, behind).astype(np.float32), (0, 0), 1)
            for level in (4, 6.5, 9):
                strong = cv2.morphologyEx(((away > level * self.tolerance) & mask).astype(np.uint8), cv2.MORPH_OPEN, disc(2))
                count, labels, stats, _ = cv2.connectedComponentsWithStats(strong, connectivity=8)
                things = [i for i in range(1, count) if stats[i][4] > .0016 * all_pixels]
                if len(things) < 2 or max(stats[i][4] for i in things) > .8 * mask.sum():
                    continue
                hole, pieces = np.zeros_like(mask), []
                for i in things:
                    own = filled(grow(labels == i, 3)) & mask & ~hole
                    hole |= own
                    pieces.append(own)
                left = mask & ~hole
                ground = patch(area, grow(hole, 2) & mask, self.inpainter)
                ground[left] = area[left]
                ground[~mask] = area[~mask]
                self.add('art', 'Backdrop', see_through(ground, behind, mask), x, y, depth=depth)
                for own in pieces:
                    self.add('art', 'Picture', see_through(area, ground, own), x, y, depth=depth)
                return
        self.add('art', 'Picture', see_through(area, behind, mask), x, y, depth=depth)

    @staticmethod
    def roundish(whole):
        h, w = whole.shape
        yy, xx = np.ogrid[:h, :w]
        ellipse = ((xx - (w - 1) / 2) / (w / 2)) ** 2 + ((yy - (h - 1) / 2) / (h / 2)) ** 2 <= 1
        return (whole & ellipse).sum() / max(1, (whole | ellipse).sum()) > .93

    def rim_of(self, area, whole, face):
        """How thick the border line of a card is."""
        off = far(area, face) > 1.3 * self.tolerance
        for step in range(1, max(3, min(14, min(whole.shape) // 6))):
            ring = whole & ~cv2.erode(np.pad(whole.astype(np.uint8), 1), disc(step))[1:-1, 1:-1].astype(bool)
            if step > 1:
                ring &= ~last
            if not ring.any() or off[ring].mean() < .35:
                return step
            last = whole & ~cv2.erode(np.pad(whole.astype(np.uint8), 1), disc(step))[1:-1, 1:-1].astype(bool)
        return 2

    def card(self, area, whole):
        """The face of a card: one flat or evenly shaded surface under everything on it."""
        core = cv2.erode(np.pad(whole.astype(np.uint8), 1), disc(max(2, min(6, min(whole.shape) // 10))))[1:-1, 1:-1].astype(bool)
        if core.sum() < 120:
            return None
        face = fit_surface(area, core, self.tolerance, share=.27)
        if face is None:
            return None
        ring = core & ~cv2.erode(np.pad(core.astype(np.uint8), 1), disc(2))[1:-1, 1:-1].astype(bool)
        if (far(area, face)[ring] <= 1.5 * self.tolerance).mean() < .55:
            return None
        return 'flat', face

    def run(self):
        everything = np.ones(self.pixels.shape[:2], bool)
        edge = np.zeros_like(everything)
        b = max(3, round(self.size * .012))
        edge[:b], edge[-b:], edge[:, :b], edge[:, -b:] = True, True, True, True
        surface = fit_surface(self.pixels, everything, self.tolerance, edge)
        if surface is not None and self.tolerance < 12:
            return self.peel(0, 0, everything, surface, 0), surface, 'plain'
        return self.photo(), None, 'photo'

    def photo(self):
        """A picture all the way to its edges: lift cards and the main subject, and paint in what they hid."""
        pixels, clean = self.pixels, self.pixels.copy()
        self.busy = True
        h, w = pixels.shape[:2]
        hole = np.zeros((h, w), bool)
        calm = cv2.GaussianBlur(pixels, (0, 0), 1.2)
        step = np.maximum(far(calm, np.roll(calm, 2, axis=0)), far(calm, np.roll(calm, 2, axis=1)))

        def clear_edge(own, x, y):
            """Whether there is something to see where the cut would go."""
            ph, pw = own.shape
            rim = own & ~cv2.erode(np.pad(own.astype(np.uint8), 1), disc(1))[1:-1, 1:-1].astype(bool)
            ys, xs = np.nonzero(rim)
            if not len(ys):
                return False
            cut_off = ((ys + y <= 1) | (ys + y >= h - 2) | (xs + x <= 1) | (xs + x >= w - 2)).mean()
            return cut_off <= .15 and grow(step[y:y + ph, x:x + pw] > 14, 2)[rim].mean() >= .62

        cards = []
        if self.cutout is not None:
            subject = cv2.morphologyEx(self.cutout(clean).astype(np.uint8), cv2.MORPH_OPEN, disc(2))
            count, labels, stats, _ = cv2.connectedComponentsWithStats(subject, connectivity=8)
            for index in sorted(range(1, count), key=lambda i: -stats[i][4])[:24]:
                x, y, pw, ph, size = map(int, stats[index])
                if size < .002 * h * w or size > .7 * h * w:
                    continue
                own = filled(labels[y:y + ph, x:x + pw] == index) & ~hole[y:y + ph, x:x + pw]
                if own.any() and clear_edge(own, x, y):
                    cards.append((len(self.parts), None, own, x, y, None))
                    self.parts.append(None)
                    hole[y:y + ph, x:x + pw] |= own
        quiet = cv2.erode((step < 5).astype(np.uint8), disc(1))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(quiet, connectivity=4)
        for index in sorted(range(1, count), key=lambda i: -stats[i][4]):
            x, y, pw, ph, size = map(int, stats[index])
            if size < .0025 * h * w or size > .6 * h * w or pw < 40 or ph < 20:
                continue
            m = 4
            x, y, right, bottom = max(0, x - m), max(0, y - m), min(w, x + pw + m), min(h, y + ph + m)
            own = filled(grow(labels[y:bottom, x:right] == index, 2))
            box = own.any(axis=1).sum() * own.any(axis=0).sum()
            if hole[y:bottom, x:right][own].any() or own.sum() < .93 * box and not self.roundish(own) or not clear_edge(own, x, y):
                continue
            card = self.card(pixels[y:bottom, x:right], own)
            if card is None:
                continue
            place = len(self.parts)
            inner = cv2.erode(np.pad(own.astype(np.uint8), 1), disc(2))[1:-1, 1:-1].astype(bool)
            empty = self.peel(x, y, inner, card[1], 1)
            cards.append((place, empty, own, x, y, np.median(card[1][own], axis=0)))
            hole[y:bottom, x:right] |= own
        cards.sort(key=lambda c: c[0])
        wide = grow(hole, max(6, round(.012 * self.size)))
        clean = patch(pixels, wide, self.inpainter) if hole.any() else pixels.copy()
        clean[~hole] = pixels[~hole]
        shift = 0
        for place, empty, own, x, y, face in cards:
            ph, pw = own.shape
            source = pixels[y:y + ph, x:x + pw] if empty is None else empty
            piece = see_through(source, clean[y:y + ph, x:x + pw], own)
            before = len(self.parts)
            self.add('art' if face is None else 'card', 'Picture' if face is None else 'Card', piece, x, y, depth=0, face=face, flat=face is not None)
            if len(self.parts) > before:
                part = self.parts.pop()
                if face is None:
                    self.parts[place + shift] = part
                else:
                    self.parts.insert(place + shift, part)
                    shift += 1
        self.parts = [p for p in self.parts if p is not None]
        return self.small_things(clean, clear_edge, hole)

    def small_things(self, clean, clear_edge, gone):
        """Logos, icons, badges and rules drawn on a photo: small, sharply cut, with calm picture all around."""
        h, w = clean.shape[:2]
        shrink = max(1, self.size // 300)
        little = cv2.resize(clean, (w // shrink, h // shrink), interpolation=cv2.INTER_AREA)
        ground = cv2.resize(cv2.medianBlur(little, 2 * round(min(little.shape[:2]) * .075) + 1), (w, h), interpolation=cv2.INTER_LINEAR)
        away = far(clean, ground)
        marks = cv2.morphologyEx((away > 38).astype(np.uint8), cv2.MORPH_CLOSE, disc(1))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(marks, connectivity=8)
        found = [(i, *map(int, stats[i])) for i in range(1, count) if stats[i][4] > 12]
        if len(found) > 1500:
            found = sorted(found, key=lambda s: -s[5])[:1500]
        things = []
        for members in self.gather(labels, found, set()):
            x, y = min(m[1] for m in members), min(m[2] for m in members)
            right, bottom = max(m[1] + m[3] for m in members), max(m[2] + m[4] for m in members)
            if x < 3 or y < 3 or right > w - 3 or bottom > h - 3 or sum(m[5] for m in members) < .00012 * h * w or max(right - x, bottom - y) > .3 * self.size:
                continue
            m = 16
            left, top, right, bottom = max(0, x - m), max(0, y - m), min(w, right + m), min(h, bottom + m)
            own = np.isin(labels[top:bottom, left:right], [q[0] for q in members])
            own = filled(grow(own, 2))
            if self.mended[top:bottom, left:right][own].mean() > .05 or gone[top:bottom, left:right][own].mean() > .02:
                continue
            area = clean[top:bottom, left:right]
            seen = own.any(axis=1).sum() * own.any(axis=0).sum()
            solid = own.sum() > .0012 * h * w and own.sum() > .6 * seen   # a tile or a badge, also when it is tilted or glows
            rim = grow(own, 1) & ~cv2.erode(np.pad(own.astype(np.uint8), 1), disc(4))[1:-1, 1:-1].astype(bool)
            sharp = cv2.morphologyEx(area, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).max(axis=2)
            if np.percentile(sharp[rim], 75) < 34:   # out of focus: part of the photo
                continue
            if smooth_around(area, grow(own, 10) & ~grow(own, 4), 20 if solid else 9) and clear_edge(own, left, top):
                things.append((left, top, own))
        if not things:
            return clean
        hole = np.zeros((h, w), bool)
        for x, y, own in things:
            hole[y:y + own.shape[0], x:x + own.shape[1]] |= own
        bare = patch(clean, hole, None)
        pieces = []
        for x, y, own in things:
            before = len(self.parts)
            ph, pw = own.shape
            self.add('art', 'Picture', see_through(clean[y:y + ph, x:x + pw], bare[y:y + ph, x:x + pw], own), x, y, depth=0)
            pieces += self.parts[before:]
            del self.parts[before:]
        self.parts = pieces + self.parts   # they stood on the photo, behind what was lifted before
        return bare


def over(p, q):
    """Two pieces as one, q on top of p."""
    x, y = min(p['x'], q['x']), min(p['y'], q['y'])
    w, h = max(p['x'] + p['w'], q['x'] + q['w']) - x, max(p['y'] + p['h'], q['y'] + q['h']) - y
    sheet = np.zeros((h, w, 4), np.float32)
    for part in (p, q):
        view = sheet[part['y'] - y:part['y'] - y + part['h'], part['x'] - x:part['x'] - x + part['w']]
        a, b = part['piece'][..., 3:].astype(np.float32) / 255, view[..., 3:] / 255
        total = a + b * (1 - a)
        view[..., :3] = (part['piece'][..., :3] * a + view[..., :3] * b * (1 - a)) / np.maximum(total, 1e-6)
        view[..., 3:] = total * 255
    sheet = np.clip(np.rint(sheet), 0, 255).astype(np.uint8)
    return {'x': x, 'y': y, 'w': w, 'h': h, 'piece': sheet}


def one_card(parts):
    """A border and the face inside it are one card."""
    i = 0
    while i < len(parts) - 1:
        p, q = parts[i], parts[i + 1]
        if p['kind'] == q['kind'] == 'card' and q['x'] >= p['x'] and q['y'] >= p['y'] and q['x'] + q['w'] <= p['x'] + p['w'] and q['y'] + q['h'] <= p['y'] + p['h'] \
                and q['w'] > p['w'] - .06 * p['h'] - 8 and q['h'] > .94 * p['h'] - 4:
            parts[i:i + 2] = [{**p, **over(p, q), 'face': q['face']}]
        else:
            i += 1
    return parts


def few_enough(parts, room):
    """Keep the project inside the layer limit: the closest small neighbours travel together."""
    while len(parts) > max(1, room):
        art = sorted((i for i, p in enumerate(parts) if p['kind'] == 'art'), key=lambda i: parts[i]['w'] * parts[i]['h'])[:60]
        best = None
        for m, a in enumerate(art):
            for b in art[m + 1:]:
                p, q = parts[a], parts[b]
                if p['depth'] != q['depth']:
                    continue
                w = max(p['x'] + p['w'], q['x'] + q['w']) - min(p['x'], q['x'])
                h = max(p['y'] + p['h'], q['y'] + q['h']) - min(p['y'], q['y'])
                if best is None or w * h < best[0]:
                    best = (w * h, min(a, b), max(a, b))
        if best is None:
            break
        _, first, second = best
        parts[second] = {**parts[second], **over(parts[first], parts[second]), 'name': 'Small details'}
        del parts[first]
    return parts


def take_apart(image, lines, inpainter=None, cutout=None):
    """Layers from back to front. Each has kind, name, place and piece (its pixels); text also has its line."""
    pixels = np.ascontiguousarray(np.asarray(image.convert('RGB')))
    tolerance = float(np.clip(2.2 * noise_of(pixels) + 5, 6, 14))
    clean, lettering, mended = lift_text(pixels, lines, tolerance, inpainter)
    peeler = Peeler(clean, tolerance, inpainter, cutout, mended, [line for line, _ in lettering])
    background, surface, kind = peeler.run()
    parts = few_enough(one_card(peeler.parts), LIMIT - len(lettering))
    texts = []
    for line, found in lettering:
        x, y, mask = found['x'], found['y'], found['ink']
        h, w = mask.shape
        piece = see_through(pixels[y:y + h, x:x + w], clean[y:y + h, x:x + w], mask, found['colour'])
        ys, xs = np.nonzero(piece[..., 3] > 0)
        if not len(ys):
            continue
        top, left, bottom, right = ys.min(), xs.min(), ys.max() + 1, xs.max() + 1
        toward = np.asarray(found['colour'], np.float32) - clean[y:y + h, x:x + w]   # how much ink is on each pixel
        cover = ((pixels[y:y + h, x:x + w].astype(np.float32) - clean[y:y + h, x:x + w]) * toward).sum(axis=2) / np.maximum((toward * toward).sum(axis=2), 1)
        cover = np.where(mask, np.clip(cover, 0, 1), 0)
        if found['paper'] is None:   # splashes of the same paint beside the letters do not count
            count, tags, stats, _ = cv2.connectedComponentsWithStats((cover > .5).astype(np.uint8), connectivity=8)
            if count > 2:
                small = [i for i in range(1, count) if stats[i][4] < .07 * stats[1:, 4].max()]
                cover[np.isin(tags, small)] = 0
        cover = cover[top:bottom, left:right]
        texts.append({'cover': cover, 'kind': 'text', 'name': line['text'], 'line': line, 'colour': found['colour'], 'solid': found['solid'][top:bottom, left:right],
                      'x': int(x + left), 'y': int(y + top), 'w': int(right - left), 'h': int(bottom - top), 'piece': piece[top:bottom, left:right].copy()})
    # Where pieces touch, rounding or overlap can leave a wrong pixel: the piece on top there takes the original one.
    for _ in range(2):
        result = background.copy()
        for part in parts + texts:
            lay(result, part['piece'], part['x'], part['y'])
        wrong = far(result, pixels) > 3
        if not wrong.any():
            break
        for part in reversed(parts + texts):
            x, y, h, w = part['x'], part['y'], part['h'], part['w']
            here = wrong[y:y + h, x:x + w] & (part['piece'][..., 3] > 0)
            if here.any():
                part['piece'][here, :3] = pixels[y:y + h, x:x + w][here]
                part['piece'][here, 3] = 255
                wrong[y:y + h, x:x + w] &= ~here
        background[wrong] = pixels[wrong]
    result = background.copy()
    for part in parts + texts:
        lay(result, part['piece'], part['x'], part['y'])
    wrong = far(result, pixels) > 3
    return {'pixels': pixels, 'background': background, 'surface': surface, 'kind': kind, 'parts': parts, 'texts': texts,
            'sum': result, 'wrong': float(wrong.mean()), 'tolerance': tolerance, 'clean': clean}
