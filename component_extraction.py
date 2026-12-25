"""Create movable bitmap regions and an approximate background from a flattened image."""
import base64
import io

import numpy as np
from PIL import Image
from scipy import ndimage
from background_inpaint import inpaint
from shape_recognition import find_shapes
from background_detection import detect_background
from smooth_components import extract_smooth
from logo_detection import find_logo_regions


def encode_png(image):
    out = io.BytesIO()
    image.save(out, format='PNG', optimize=True)
    return base64.b64encode(out.getvalue()).decode('ascii')


def text_color(pixels, x, y, right, bottom):
    """Estimate a text color from pixels contrasting with the region border."""
    crop = pixels[y:bottom, x:right].astype(np.float32)
    border = np.concatenate((crop[0, :, :], crop[-1, :, :], crop[:, 0, :], crop[:, -1, :]))
    background = np.median(border, axis=0)
    distances = np.linalg.norm(crop - background, axis=2)
    threshold = max(20, float(np.percentile(distances, 85)))
    ink = crop[distances >= threshold]
    color = np.median(ink, axis=0) if len(ink) else np.array([17, 17, 17])
    return '#%02x%02x%02x' % tuple(int(v) for v in color)


def find_store_qr_regions(pixels, lines):
    height, width = pixels.shape[:2]
    regions = []
    for line in lines:
        text = line.get('text', '').upper()
        role = None
        if 'GOOGLE PLAY' in text or 'PLAY STORE' in text:
            role = 'qr-google-play'
        elif 'APP STORE' in text or 'APPLE' in text:
            role = 'qr-app-store'
        if not role:
            continue
        lw, lh = line['w'], line['h']
        qw = int(max(lw * 1.5, 60))
        qw = min(qw, int(width * 0.25))
        qh = qw
        qx = int(line['x'])
        # Scan above and below the store label for high-contrast QR square
        for qy in [max(0, int(line['y']) - qh - 10), min(height - qh, int(line['y'] + lh + 10))]:
            crop = pixels[qy:qy+qh, qx:qx+qw]
            if crop.size > 0:
                crop_gray = np.mean(crop, axis=2)
                # QR codes have high standard deviation and both dark and bright pixels
                if np.std(crop_gray) > 40 and (crop_gray < 50).sum() > qw * qh * 0.15 and (crop_gray > 200).sum() > qw * qh * 0.20:
                    regions.append((qx, qy, qx+qw, qy+qh, role, 'Google Play QR code' if role == 'qr-google-play' else 'App Store QR code'))
                    break
    return regions


def find_text_boxes(pixels, lines, text_mask, existing_shape_mask):
    """Detect cards, containers, pills and badges on which text floats."""
    height, width = pixels.shape[:2]
    boxes = []
    claimed_mask = existing_shape_mask.copy()
    corners = np.concatenate([pixels[:15, :15], pixels[:15, -15:], pixels[-15:, :15], pixels[-15:, -15:]]).reshape(-1, 3)
    canvas_bg = np.median(corners, axis=0)

    for line in lines:
        tx, ty, tw, th = int(line['x']), int(line['y']), int(line['w']), int(line['h'])
        if tw <= 0 or th <= 0:
            continue
        if np.any(claimed_mask[ty:min(height, ty+th), tx:min(width, tx+tw)]):
            continue

        margin = max(4, min(16, round(th * 0.35)))
        y0, y1 = max(0, ty - margin), min(height, ty + th + margin)
        x0, x1 = max(0, tx - margin), min(width, tx + tw + margin)
        region = pixels[y0:y1, x0:x1]
        mask_local = text_mask[y0:y1, x0:x1]
        surround_pixels = region[~mask_local]
        if len(surround_pixels) < 20:
            continue

        box_color = np.median(surround_pixels, axis=0)
        spread = np.max(np.abs(surround_pixels.astype(np.int16) - box_color), axis=1)
        if np.mean(spread <= 24) < 0.70:
            continue

        # If box color is essentially the global canvas background, it's not a card
        if np.max(np.abs(box_color - canvas_bg)) < 16:
            continue

        color_diff = np.max(np.abs(pixels.astype(np.int16) - box_color.astype(np.int16)), axis=2)
        matching = color_diff <= 26
        labeled, _ = ndimage.label(matching)
        probe_y = max(0, ty - 2) if ty >= 2 else min(height - 1, ty + th + 2)
        probe_x = min(width - 1, max(0, tx + tw // 2))
        lbl = labeled[probe_y, probe_x]
        if lbl == 0:
            continue

        box_pixels = (labeled == lbl)
        ys, xs = np.where(box_pixels)
        if len(ys) == 0:
            continue

        bx, by = int(xs.min()), int(ys.min())
        bw = int(xs.max() - bx + 1)
        bh = int(ys.max() - by + 1)

        # Must encompass the text with margin, but not span the entire poster
        if bw < tw + 6 or bh < th + 6:
            continue
        if bw >= width * 0.95 and bh >= height * 0.95:
            continue
        if bw * bh < 400:
            continue
        if np.mean(box_pixels[by:by+bh, bx:bx+bw]) < 0.60:
            continue

        aspect = bw / max(1, bh)
        is_pill = aspect >= 2.0 and bw <= width * 0.7
        c_tl = box_pixels[by, bx]
        c_tr = box_pixels[by, bx + bw - 1]
        c_bl = box_pixels[by + bh - 1, bx]
        c_br = box_pixels[by + bh - 1, bx + bw - 1]
        is_rounded = not (c_tl and c_tr and c_bl and c_br)
        is_circle = abs(bw - bh) <= 0.15 * max(bw, bh) and is_rounded

        shape_type = 'circle' if is_circle else ('rounded' if (is_rounded or is_pill) else 'rectangle')
        hex_color = '#%02x%02x%02x' % tuple(int(v) for v in box_color)

        claimed_mask[box_pixels] = True
        boxes.append({
            'shape': shape_type,
            'name': 'Container card' if (bw >= 120 and bh >= 60) else ('Button pill' if is_pill else 'Text box'),
            'color': hex_color,
            'x': bx, 'y': by, 'w': bw, 'h': bh,
            'confidence': 0.92,
            'mask': box_pixels
        })
    return boxes


def extract_components(image, foreground, lines, limit=148, inpainter=inpaint):
    original = image.convert('RGBA')
    alpha = np.asarray(original.getchannel('A'))
    transparent_canvas = np.mean(alpha <= 8) > .5
    image = original.convert('RGB')
    foreground = foreground.convert('RGBA').resize(image.size)
    width, height = image.size
    pixels = np.asarray(image)
    fg = np.array(foreground)
    text_mask = np.zeros((height, width), dtype=bool)
    components = []
    logo_mask = np.zeros((height, width), dtype=bool)
    logos, lines = find_logo_regions(pixels, lines)
    for index, entry in enumerate(logos, 1):
        brand = ''
        if len(entry) >= 7:
            x, y, right, bottom, role, name, brand = entry[:7]
        elif len(entry) >= 6:
            x, y, right, bottom, role, name = entry[:6]
        else:
            x, y, right, bottom = entry[:4]
            role, name = 'logo', f'Logo {index}'
        logo_mask[y:bottom, x:right] = True
        comp = {'kind': 'foreground', 'role': role, 'name': name,
                'x': x, 'y': y, 'w': right-x, 'h': bottom-y,
                'src': encode_png(original.crop((x, y, right, bottom)))}
        if brand:
            comp['brand'] = brand
        components.append(comp)
    qr_regions = find_store_qr_regions(pixels, lines)
    for (x, y, right, bottom, role, name) in qr_regions:
        logo_mask[y:bottom, x:right] = True
        components.append({'kind': 'foreground', 'role': role, 'name': name,
                           'x': x, 'y': y, 'w': right-x, 'h': bottom-y,
                           'src': encode_png(original.crop((x, y, right, bottom)))})
    for line in lines:
        padding = max(4, min(15, round(line['h'] * .25)))
        x = max(0, int(line['x']) - padding)
        y = max(0, int(line['y']) - padding)
        right = min(width, int(np.ceil(line['x'] + line['w'])) + padding)
        bottom = min(height, int(np.ceil(line['y'] + line['h'])) + padding)
        if right <= x or bottom <= y or not line.get('text'):
            continue
        text_mask[y:bottom, x:right] = True
        components.append({'kind': 'text', 'name': line['text'][:80], 'text': line['text'],
                           'color': text_color(pixels, x, y, right, bottom), 'x': x, 'y': y,
                           'w': right-x, 'h': bottom-y, 'src': encode_png(original.crop((x, y, right, bottom)))})

    fg[text_mask | logo_mask, 3] = 0
    mask = (fg[:, :, 3] > 16) & (alpha > 0)
    if transparent_canvas:
        mask = (alpha > 0) & ~(text_mask | logo_mask)
    shape_mask = logo_mask.copy()
    text_boxes = find_text_boxes(pixels, lines, text_mask, logo_mask)
    for box in text_boxes:
        bx, by, bw, bh = box['x'], box['y'], box['w'], box['h']
        if np.any(shape_mask[by:by+bh, bx:bx+bw]):
            continue
        shape_mask[box['mask']] = True
        components.append({
            'kind': 'shape',
            'name': box['name'],
            'shape': box['shape'],
            'color': box['color'],
            'confidence': box['confidence'],
            'x': bx, 'y': by, 'w': bw, 'h': bh,
            'insetLeft': 0, 'insetRight': 0, 'insetTop': 0, 'insetBottom': 0,
            'src': encode_png(original.crop((bx, by, bx+bw, by+bh)))
        })
    shapes = find_shapes(pixels, text_mask | shape_mask, alpha)
    for shape in shapes:
        padding = 3
        x, y = max(0, shape['x']-padding), max(0, shape['y']-padding)
        right = min(width, shape['x']+shape['w']+padding)
        bottom = min(height, shape['y']+shape['h']+padding)
        if np.any(shape_mask[y:bottom, x:right]):
            continue
        shape_mask[y:bottom, x:right] = True
        component = {'kind': 'shape', 'name': shape['shape'], 'shape': shape['shape'],
                     'color': shape['color'], 'confidence': shape['confidence'],
                     'x': x, 'y': y, 'w': right-x, 'h': bottom-y,
                     'src': encode_png(original.crop((x, y, right, bottom)))}
        if shape['w'] >= max(width*.2, shape['h']*3):
            component.update(role='ribbon', name='Ribbon decoration')
        if shape['shape'] == 'custom-mask':
            component.update({'maskWidth': right-x, 'maskHeight': bottom-y,
                              'runs': [[run[0]+shape['x']-x, run[1]+shape['y']-y, run[2]] for run in shape['runs']]})
        else:
            component.update({'insetLeft': (shape['x']-x)/(right-x), 'insetTop': (shape['y']-y)/(bottom-y),
                              'insetRight': (right-shape['x']-shape['w'])/(right-x),
                              'insetBottom': (bottom-shape['y']-shape['h'])/(bottom-y)})
        components.append(component)
    fg[shape_mask, 3] = 0
    mask = mask & ~shape_mask
    if np.all(alpha == 255):
        detected = detect_background(pixels, text_mask | logo_mask)
        if detected is not None:
            return extract_smooth(pixels, detected, components, text_mask | shape_mask, encode_png, limit)
    # Preserve the source's composited pixel colors instead of blending rembg's
    # partially transparent colors over an estimated background a second time.
    fg[:, :, :3] = pixels
    fg[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)
    labels, count = ndimage.label(mask, structure=np.ones((3, 3), dtype=bool))
    sizes = np.bincount(labels[mask], minlength=count+1)
    ordered = sorted(range(1, count+1), key=lambda i: sizes[i], reverse=True)
    selected = [i for i in ordered if sizes[i] >= 16 and sizes[i] <= width * height * 0.35][:max(0, limit-len(components))]
    groups = [mask & (labels == label) for label in selected]
    if groups:
        remainder = mask & ~np.logical_or.reduce(groups)
    else:
        remainder = mask.copy()
    if remainder.any() and remainder.sum() <= width * height * 0.15:
        groups.append(remainder)
    # Carry a margin of original pixels with each object, including its soft
    # shadow; use that same expanded mask when reconstructing the background.
    expanded_groups = []
    if mask.any():
        radius = max(6, min(48, round(min(width, height) * .03)))
        distance, nearest = ndimage.distance_transform_edt(~mask, return_indices=True)
        owners = np.zeros(mask.shape, dtype=np.int32)
        for index, group in enumerate(groups, start=1):
            owners[group] = index
        nearest_owner = owners[nearest[0], nearest[1]]
        # Fill enclosed holes in the object mask too: rembg can miss small
        # interior fragments, leaving a visible ghost on the background.
        expanded = ndimage.binary_fill_holes(distance <= radius) & ~(text_mask | shape_mask)
        expanded_groups = [expanded & (nearest_owner == index) for index in range(1, len(groups)+1)]
    for index, group in enumerate(expanded_groups):
        if not group.any():
            continue
        ys, xs = np.nonzero(group)
        x, y, right, bottom = int(xs.min()), int(ys.min()), int(xs.max()+1), int(ys.max()+1)
        if (right - x) >= width * 0.80 and (bottom - y) >= height * 0.80:
            continue
        cutout = np.empty((bottom-y, right-x, 4), dtype=np.uint8)
        cutout[:, :, :3] = pixels[y:bottom, x:right]
        cutout[:, :, 3] = np.where(group[y:bottom, x:right], alpha[y:bottom, x:right], 0)
        components.append({'kind': 'foreground', 'name': f'Foreground {index+1}', 'x': x, 'y': y,
                           'w': right-x, 'h': bottom-y, 'src': encode_png(Image.fromarray(cutout, 'RGBA'))})

    clean_image = np.array(image).copy()
    for component in components:
        if component.get('kind') != 'text':
            continue
        cx, cy, cw, ch = component['x'], component['y'], component['w'], component['h']
        pad = max(4, min(16, round(ch * 0.2)))
        rx, ry = max(0, cx - pad), max(0, cy - pad)
        rr, rb = min(width, cx + cw + pad), min(height, cy + ch + pad)
        top = pixels[max(0, ry-8):ry, rx:rr].reshape(-1, 3)
        bot = pixels[rb:min(height, rb+8), rx:rr].reshape(-1, 3)
        left = pixels[ry:rb, max(0, rx-8):rx].reshape(-1, 3)
        right = pixels[ry:rb, rr:min(width, rr+8)].reshape(-1, 3)
        border = np.concatenate([p for p in [top, bot, left, right] if len(p) > 0], axis=0)
        bg = np.median(border, axis=0) if len(border) else np.array([255, 255, 255])
        if bg.mean() > 190:
            bg = np.clip(bg + 4, 0, 255)
        clean_image[ry:rb, rx:rr] = bg.astype(np.uint8)
        component['backgroundColor'] = '#%02x%02x%02x' % tuple(int(v) for v in bg)

    for component in components:
        if component.get('kind') not in ('shape', 'foreground'):
            continue
        cx, cy, cw, ch = component['x'], component['y'], component['w'], component['h']
        if cw >= width * 0.80 and ch >= height * 0.80:
            continue
        rx, ry = max(0, cx), max(0, cy)
        rr, rb = min(width, cx + cw), min(height, cy + ch)
        pad = 6
        top = pixels[max(0, ry-pad):ry, rx:rr].reshape(-1, 3)
        bot = pixels[rb:min(height, rb+pad), rx:rr].reshape(-1, 3)
        left = pixels[ry:rb, max(0, rx-pad):rx].reshape(-1, 3)
        right = pixels[ry:rb, rr:min(width, rr+pad)].reshape(-1, 3)
        border = np.concatenate([p for p in [top, bot, left, right] if len(p) > 0], axis=0)
        if len(border) > 20:
            bg = np.median(border, axis=0)
            clean_image[ry:rb, rx:rr] = bg.astype(np.uint8)

    removed = shape_mask.copy()
    for group in expanded_groups:
        removed |= group
    # Include dilated text regions so background inpainting completely eliminates duplicate/ghost text
    dilated_text = ndimage.binary_dilation(text_mask, iterations=max(4, min(14, round(min(width, height) * 0.006))))
    removed |= dilated_text
    if transparent_canvas:
        background = original.copy()
    elif not np.any(removed) or (removed.mean() > 0.70):
        background = Image.fromarray(clean_image, 'RGB')
    else:
        background = inpainter(Image.fromarray(clean_image, 'RGB'), removed)
    if np.any(alpha < 255):
        background_alpha = alpha.copy()
        # A cutout on a transparent canvas has no backdrop to reconstruct.
        # A poster with a mostly opaque canvas needs an actual filled backdrop.
        background_alpha[removed] = 0 if transparent_canvas else 255
        background = background.convert('RGBA')
        background.putalpha(Image.fromarray(background_alpha, 'L'))
    # The bitmap text crops must render above foreground pieces.
    components.sort(key=lambda item: item['kind'] == 'text')
    if len(components) > limit:
        raise ValueError('Too many detected components. Analyze a smaller crop.')
    return {'background': encode_png(background), 'components': components,
            'backgroundInfo': {'kind': 'transparent' if transparent_canvas else 'inpainted', 'confidence': None}}
