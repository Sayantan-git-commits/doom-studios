"""Conservative recognition of isolated, flat-color shapes on a uniform backdrop."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from background_detection import detect_background


def _template(shape, width, height):
    image = Image.new('1', (width, height), 0)
    draw = ImageDraw.Draw(image)
    w, h = width-1, height-1
    if shape in ('rectangle', 'line'):
        draw.rectangle((0, 0, w, h), fill=1)
    elif shape == 'circle':
        draw.ellipse((0, 0, w, h), fill=1)
    elif shape == 'diamond':
        draw.polygon([(w/2, 0), (w, h/2), (w/2, h), (0, h/2)], fill=1)
    elif shape == 'triangle':
        draw.polygon([(w/2, 0), (w, h), (0, h)], fill=1)
    elif shape == 'star':
        points = []
        for i in range(10):
            angle = i*np.pi/5-np.pi/2
            radius = .43 if i % 2 else 1
            points.append((w/2+np.cos(angle)*w/2*radius, h/2+np.sin(angle)*h/2*radius))
        draw.polygon(points, fill=1)
    return np.asarray(image, dtype=bool)


def find_shapes(pixels, excluded, alpha=None, max_shapes=36):
    """Return confident library-shape matches; avoid guessing on patterned images."""
    height, width = pixels.shape[:2]
    usable = ~excluded
    if alpha is not None:
        usable &= alpha >= 250
    samples = pixels[usable]
    if len(samples) < 200:
        return []
    if len(samples) > 100000:
        samples = samples[np.random.default_rng(0).choice(len(samples), 100000, replace=False)]
    detected = detect_background(pixels, ~usable)
    if detected is not None:
        delta = detected[1]
    else:
        background = np.median(samples, axis=0)
        deviation = np.max(np.abs(samples.astype(np.int16)-background), axis=1)
        if np.mean(deviation <= 40) < .4:
            return []
        delta = np.max(np.abs(pixels.astype(np.int16)-background), axis=2)
    candidates = (delta >= 18) & usable
    labels, count = ndimage.label(candidates, structure=np.ones((3, 3), dtype=bool))
    sizes = np.bincount(labels.ravel(), minlength=count+1)
    bounds = ndimage.find_objects(labels)
    found = []
    for idx in sorted(range(1, count+1), key=lambda n: sizes[n], reverse=True):
        if len(found) >= max_shapes:
            break
        if sizes[idx] < max(25, width*height//50000) or bounds[idx-1] is None:
            continue
        ys, xs = bounds[idx-1]
        h, w = ys.stop-ys.start, xs.stop-xs.start
        
        # Check if horizontal line or vertical rule
        is_line = (w >= 30 and 1 <= h <= 24 and w / max(1, h) >= 3.0) or (h >= 30 and 1 <= w <= 24 and h / max(1, w) >= 3.0)
        is_card = False
        
        if not is_line:
            if min(w, h) < 6 or max(w, h) > min(width, height)*.96:
                continue
            if w >= 80 and h >= 36:
                overlap_ratio = np.mean(excluded[ys, xs])
                if overlap_ratio < 0.45 and sizes[idx] >= w * h * 0.60:
                    is_card = True
            if not is_card and np.mean(excluded[ys, xs]) > 0.40:
                continue
        region = labels[ys, xs] == idx
        color = np.median(pixels[ys, xs][region], axis=0)
        spread = np.max(np.abs(pixels[ys, xs][region].astype(np.int16)-color), axis=1)
        if np.mean(spread <= 30) < .75:
            continue
            
        if is_line:
            found.append({'shape': 'line', 'x': xs.start, 'y': ys.start, 'w': w, 'h': h,
                          'color': '#%02x%02x%02x' % tuple(int(value) for value in color),
                          'confidence': 0.95})
            continue

        if is_card:
            # Large circles also have >60% fill and empty bounding-box corners.
            # Compare their silhouette before the rectangular card shortcut.
            filled = ndimage.binary_fill_holes(region)
            ellipse = _template('circle', w, h)
            ellipse_score = np.count_nonzero(filled & ellipse) / max(1, np.count_nonzero(filled | ellipse))
            if ellipse_score >= .94:
                found.append({'shape': 'circle', 'x': xs.start, 'y': ys.start, 'w': w, 'h': h,
                              'color': '#%02x%02x%02x' % tuple(int(value) for value in color),
                              'confidence': round(float(ellipse_score), 3)})
                continue
            card_mask = region & ~excluded[ys, xs]
            if np.count_nonzero(card_mask) == 0:
                card_mask = region
            card_color = np.median(pixels[ys, xs][card_mask], axis=0)
            corner_sample = [region[0, 0], region[0, -1], region[-1, 0], region[-1, -1]]
            is_rounded = not all(corner_sample)
            found.append({'shape': 'rounded' if is_rounded else 'rectangle',
                          'x': xs.start, 'y': ys.start, 'w': w, 'h': h,
                          'color': '#%02x%02x%02x' % tuple(int(value) for value in card_color),
                          'confidence': 0.90})
            continue

        best, score, star_score = None, 0.0, 0.0
        for shape in ('rectangle', 'circle', 'diamond', 'triangle', 'star'):
            template = _template(shape, w, h)
            union = np.count_nonzero(region | template)
            overlap = np.count_nonzero(region & template) / union if union else 0
            if shape == 'star':
                star_score = overlap
            if overlap > score:
                best, score = shape, overlap
        if best == 'rectangle' and min(w, h) < 24:
            continue
        extra = {}
        if score < .78:
            flipped = np.fliplr(region)
            symmetry = np.count_nonzero(region & flipped) / np.count_nonzero(region | flipped)
            fill = np.mean(region)
            if not (.55 <= star_score < .82 and symmetry >= .8 and .28 <= fill <= .55 and .7 <= w/h <= 1.4):
                continue
            runs = []
            for row, values in enumerate(region):
                edges = np.diff(np.r_[False, values, False].astype(np.int8))
                runs.extend([[int(start), row, int(end-start)] for start, end in zip(np.flatnonzero(edges == 1), np.flatnonzero(edges == -1))])
            if not runs or len(runs) > 2048:
                continue
            best, score = 'custom-mask', star_score
            extra = {'maskWidth': w, 'maskHeight': h, 'runs': runs}
        found.append({'shape': best, 'x': xs.start, 'y': ys.start, 'w': w, 'h': h,
                      'color': '#%02x%02x%02x' % tuple(int(value) for value in color),
                      'confidence': round(float(score), 3), **extra})
    return found
