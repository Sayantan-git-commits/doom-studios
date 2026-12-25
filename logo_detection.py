"""Conservative logo lockup grouping; preserves authentic brand logos and symbols."""
import numpy as np
import re
from scipy import ndimage

KNOWN_BRANDS = [
    'doom', 'infosys', 'tcs', 'wipro', 'hcl', 'tech mahindra',
    'reliance', 'hdfc', 'icici', 'sbi', 'tata', 'google', 'apple',
    'microsoft', 'amazon', 'nvidia', 'meta', 'advisorkhoj', 'upstox',
    'zerodha', 'groww', 'angelone'
]


def brand_name(text):
    return next((brand for brand in KNOWN_BRANDS if re.search(r'(?<!\w)'+re.escape(brand)+r'(?!\w)', text.lower())), '')


def find_logo_regions(pixels, lines):
    height, width = pixels.shape[:2]
    rgb = pixels.astype(np.int16)
    regions, consumed = [], set()

    # 1. Brand symbols/marks that are colorful marks in corner/header zones
    colorful = (np.ptp(rgb, axis=2) > 55) & (rgb.max(axis=2) > 70)
    labels, _ = ndimage.label(colorful)
    for label, bounds in enumerate(ndimage.find_objects(labels), 1):
        if bounds is None:
            continue
        ys, xs = bounds
        w, h = xs.stop - xs.start, ys.stop - ys.start
        if min(w, h) < 8 or max(w, h) > min(width, height) * .25 or not .35 <= w / h <= 2.8:
            continue
        if not (ys.stop <= height * .35 or ys.start >= height * .68):
            continue
        if not (xs.start < width * .35 or xs.stop > width * .65):
            continue
        if np.count_nonzero(labels[ys, xs] == label) < w * h * .20:
            continue
        matches = []
        for i, line in enumerate(lines):
            if i in consumed or not line.get('text') or len(line['text']) > 40 or len(line['text'].split()) > 4:
                continue
            lx, ly, lw, lh = (line[k] for k in ('x', 'y', 'w', 'h'))
            inside = lx >= xs.start - 4 and lx + lw <= xs.stop + 4 and ly >= ys.start - 4 and ly + lh <= ys.stop + 4
            adjacent = (lh <= h * .85 and lw <= width * .40 and ly >= ys.start - h * .30 and ly + lh <= ys.stop + h * .30
                        and ((0 <= lx - xs.stop <= h * 1.2) or (0 <= xs.start - lx - lw <= h * 1.2)))
            merged = (xs.start - 4 <= lx <= xs.stop and lx + lw > xs.stop and lw <= width * .40
                      and ly >= ys.start - 4 and ly + lh <= ys.stop + 4)
            if inside or adjacent or merged:
                matches.append(i)
        if not matches:
            continue
        left = min([xs.start] + [int(lines[i]['x']) for i in matches])
        top = min([ys.start] + [int(lines[i]['y']) for i in matches])
        right = max([xs.stop] + [int(np.ceil(lines[i]['x'] + lines[i]['w'])) for i in matches])
        bottom = max([ys.stop] + [int(np.ceil(lines[i]['y'] + lines[i]['h'])) for i in matches])
        matched_text = ' '.join(lines[i].get('text', '') for i in matches).lower()
        brand = brand_name(matched_text)
        # A colored rocket/diya beside a greeting is not a company mark.
        if not brand:
            continue
        if brand == 'doom' and not (left < width*.35 and top < height*.22):
            continue
        name = 'Doom Studios logo' if brand == 'doom' else ('Infosys logo' if brand == 'infosys' else f'Logo {len(regions)+1}')
        regions.append((max(0, left - 3), max(0, top - 3), min(width, right + 3), min(height, bottom + 3), 'logo', name, brand))
        consumed.update(matches)

    # 2. Check remaining unconsumed lines for known brand names (e.g. Infosys, DOOM, TCS)
    for i, line in enumerate(lines):
        if i in consumed or not line.get('text'):
            continue
        words = line['text'].strip().split()
        if len(words) > 4 or len(line['text']) > 40:
            continue
        text_lower = line['text'].strip().lower()
        matched_brand = None
        matched_brand = brand_name(text_lower)
        if not matched_brand:
            continue

        ly = int(line['y'])
        if not (ly <= height * .35 or ly >= height * .68):
            continue

        cluster_lines = [i]
        lx, lw, lh = int(line['x']), int(line['w']), int(line['h'])
        if matched_brand == 'doom' and not (lx < width*.35 and ly < height*.22):
            continue
        for j, other in enumerate(lines):
            if j == i or j in consumed or not other.get('text'):
                continue
            ox, oy, ow, oh = int(other['x']), int(other['y']), int(other['w']), int(other['h'])
            if abs(ox - lx) <= lw * 1.5 and abs(oy - ly) <= lh * 2.5:
                if matched_brand == 'doom' and any(k in other['text'].lower() for k in ('tech', 'platform', 'capital', 'studio')):
                    cluster_lines.append(j)

        left = min(int(lines[k]['x']) for k in cluster_lines)
        top = min(int(lines[k]['y']) for k in cluster_lines)
        right = max(int(np.ceil(lines[k]['x'] + lines[k]['w'])) for k in cluster_lines)
        bottom = max(int(np.ceil(lines[k]['y'] + lines[k]['h'])) for k in cluster_lines)

        icon_w = int(max(lh * 1.2, 36))
        icon_left = max(0, left - int(icon_w * 1.4))
        if icon_left < left:
            crop_icon = pixels[max(0, top - 6):min(height, bottom + 6), icon_left:left]
            if crop_icon.size > 0 and np.max(np.ptp(crop_icon.astype(np.int16), axis=2)) > 35:
                left = icon_left

        brand_display = 'Doom Studios' if matched_brand == 'doom' else matched_brand.title()
        name = f'{brand_display} logo'
        regions.append((max(0, left - 4), max(0, top - 4), min(width, right + 4), min(height, bottom + 4), 'logo', name, matched_brand))
        consumed.update(cluster_lines)

    return regions, [line for i, line in enumerate(lines) if i not in consumed]
