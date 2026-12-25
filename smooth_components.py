"""Separate small poster details and shadows against a detected smooth backdrop."""
import numpy as np
from PIL import Image
from scipy import ndimage
from background_detection import transparent_pixels


def extract_smooth(pixels, detected, components, reserved, encode_png, limit):
    background, residual, info = detected
    height, width = residual.shape
    # Keep each known text/shape/logo together, then discover even small details
    # that the saliency model did not see. Do not dilate cores into one another.
    owners = np.zeros((height, width), dtype=np.int32)
    parts = []
    if len(components) > limit:
        raise ValueError('Too many detected components. Analyze a smaller crop.')
    for component in components:
        part = dict(component)
        x, y, w, h = (part[k] for k in ('x', 'y', 'w', 'h'))
        core = residual[y:y+h, x:x+w] > 3
        if not core.any():
            continue
        parts.append(part)
        view = owners[y:y+h, x:x+w]
        view[core & (view == 0)] = len(parts)
    strong = (residual >= 8) & ~reserved
    labels, count = ndimage.label(strong, structure=np.ones((3, 3), dtype=bool))
    sizes = np.bincount(labels.ravel(), minlength=count+1)
    detail_labels = [label for label, bounds in enumerate(ndimage.find_objects(labels), 1)
                     if bounds is not None and sizes[label] >= 4]
    # Reserve one bitmap layer for overflow instead of rejecting a valid image
    # or discarding small details. Its disjoint pixel mask preserves every region.
    overflow = len(parts) + len(detail_labels) > limit
    separate_count = max(0, limit-len(parts)-1) if overflow else len(detail_labels)
    for label in detail_labels[:separate_count]:
        parts.append({'kind': 'foreground', 'name': f'Detail {len(parts)+1}'})
        owners[labels == label] = len(parts)
    if overflow:
        remaining = detail_labels[separate_count:]
        grouped = {'kind': 'foreground', 'name': 'Additional details (grouped)',
                   'grouped': True, 'detailCount': len(remaining)}
        if len(parts) < limit:
            parts.append(grouped)
            group_index = len(parts)
        else:
            # All slots are already occupied by recognized regions. Preserve one
            # of those regions as pixels together with the excess details.
            group_index = next((i for i in range(len(parts), 0, -1)
                                if parts[i-1]['kind'] != 'text'), len(parts))
            parts[group_index-1] = grouped
        owners[np.isin(labels, remaining)] = group_index
    if not parts:
        return {'background': encode_png(Image.fromarray(pixels)), 'components': [], 'backgroundInfo': info}
    # Follow actual low-contrast shadow pixels instead of a fixed rectangular
    # margin. Attribute each weak connected fringe to its nearest core.
    weak = residual > 1
    support = ndimage.binary_propagation(owners > 0, mask=weak)
    _, nearest = ndimage.distance_transform_edt(owners == 0, return_indices=True)
    assigned = np.where(support, owners[nearest[0], nearest[1]], 0)
    rgba = transparent_pixels(pixels, background, support)
    output = []
    for index, part in enumerate(parts, 1):
        group = assigned == index
        if not group.any():
            continue
        ys, xs = np.nonzero(group)
        # Padding keeps editor text sizing sensible and shape coordinates stable.
        x, y = max(0, int(xs.min())-2), max(0, int(ys.min())-2)
        right, bottom = min(width, int(xs.max())+3), min(height, int(ys.max())+3)
        if 'x' in part:
            ox, oy, ow, oh = (part[k] for k in ('x', 'y', 'w', 'h'))
            x, y, right, bottom = min(x, ox), min(y, oy), max(right, ox+ow), max(bottom, oy+oh)
            if part['kind'] == 'shape':
                if part['shape'] == 'custom-mask':
                    part['runs'] = [[rx+ox-x, ry+oy-y, n] for rx, ry, n in part['runs']]
                    part.update(maskWidth=right-x, maskHeight=bottom-y)
                else:
                    part.update(insetLeft=(ox+ow*part['insetLeft']-x)/(right-x),
                                insetRight=(right-ox-ow*(1-part['insetRight']))/(right-x),
                                insetTop=(oy+oh*part['insetTop']-y)/(bottom-y),
                                insetBottom=(bottom-oy-oh*(1-part['insetBottom']))/(bottom-y))
        cutout = rgba[y:bottom, x:right].copy()
        cutout[:, :, 3][~group[y:bottom, x:right]] = 0
        # Only isolated elongated flat-color decorations qualify. Photographic
        # ribbons and multi-color artwork remain pictures rather than guesses.
        local = group[y:bottom, x:right] & (residual[y:bottom, x:right] >= 8)
        colors = pixels[y:bottom, x:right][local]
        if part['kind'] == 'foreground' and not part.get('role') and not part.get('grouped') and len(colors):
            color = np.median(colors, axis=0)
            uniform = np.mean(np.max(np.abs(colors.astype(float)-color), axis=1) <= 16)
            if (right-x) >= 3*(bottom-y) and (right-x) >= width*.2 and uniform >= .95:
                runs = []
                for row, values in enumerate(local):
                    edges = np.diff(np.r_[False, values, False].astype(np.int8))
                    runs.extend([[int(a), row, int(b-a)] for a, b in zip(np.flatnonzero(edges == 1), np.flatnonzero(edges == -1))])
                if 0 < len(runs) <= 2048:
                    part.update(kind='shape', role='ribbon', name='Ribbon decoration', shape='custom-mask',
                                color='#%02x%02x%02x' % tuple(map(int, color)), confidence=round(float(uniform), 3),
                                maskWidth=right-x, maskHeight=bottom-y, runs=runs)
        part.update(x=x, y=y, w=right-x, h=bottom-y, src=encode_png(Image.fromarray(cutout)))
        output.append(part)
    # A background layer contains only the fitted surface, never source image
    # fragments which saliency or the contrast threshold failed to detect.
    restored = background.copy()
    info = dict(info, corners=['#%02x%02x%02x' % tuple(int(c) for c in pixel)
                              for pixel in (background[0, 0], background[0, -1],
                                            background[-1, 0], background[-1, -1])])
    output.sort(key=lambda p: 2 if p['kind'] == 'text' else 0 if p.get('role') == 'ribbon' else 1)
    return {'background': encode_png(Image.fromarray(restored)), 'components': output, 'backgroundInfo': info}
