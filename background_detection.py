"""Conservative solid/gradient backdrop estimation for flattened poster artwork."""
import numpy as np
from scipy import ndimage


def detect_background(pixels, excluded):
    """Accept a smooth surface only with distributed, majority pixel support.

    Robust trimming keeps foreground colors and shadows out of the fit. Photos
    and patterns without enough matching background samples return None.
    """
    height, width = pixels.shape[:2]
    step = max(1, int(np.ceil(max(height, width) / 160)))
    yy, xx = np.mgrid[0:height:step, 0:width:step]
    # Jitter each grid sample so repeated stripes cannot alias to one color.
    rng = np.random.default_rng(0)
    yy = np.minimum(yy+rng.integers(step, size=yy.shape), height-1)
    xx = np.minimum(xx+rng.integers(step, size=xx.shape), width-1)
    x, y = xx.ravel() / max(1, width-1), yy.ravel() / max(1, height-1)
    values = pixels[yy, xx].reshape(-1, 3).astype(float)
    usable = ~excluded[yy, xx].ravel()
    if usable.sum() < 100:
        return None
    # A flat gray backdrop may occupy less than 65% of a festive poster. Its
    # dominant actual color must agree at the outer edge as well as throughout
    # the canvas; a large colored center circle alone cannot qualify.
    edge = usable & ((x < .07) | (x > .93) | (y < .07) | (y > .93))
    samples = values[edge if edge.sum() > 30 else usable].astype(np.uint8)
    bins_rgb = (samples.astype(np.int32)//8)
    keys = bins_rgb[:, 0]*1024 + bins_rgb[:, 1]*32 + bins_rgb[:, 2]
    dominant_key = np.bincount(keys, minlength=32768).argmax()
    color = np.median(samples[keys == dominant_key], axis=0)
    errors = np.max(np.abs(values-color), axis=1)
    good = usable & (errors <= 3)
    spatial = np.minimum((y*4).astype(int), 3)*4 + np.minimum((x*4).astype(int), 3)
    coverage = sum(np.count_nonzero(good & (spatial == i)) >= 3 for i in range(16))
    if good.sum() >= usable.sum()*.30 and edge.sum() > 30 and np.mean(good[edge]) >= .60 and coverage >= 10:
        predicted = np.broadcast_to(color.astype(np.uint8), pixels.shape).copy()
        residual = np.max(np.abs(pixels.astype(np.int16)-predicted.astype(np.int16)), axis=2)
        return predicted, residual, {'kind': 'solid', 'color': '#%02x%02x%02x' % tuple(map(int, color)),
                                    'confidence': round(float(good.sum()/usable.sum()), 3)}
    # A solid-color model is preferred over an unnecessarily flexible gradient.
    designs = [np.ones((len(x), 1)), np.column_stack((np.ones_like(x), x, y, x*y))]
    for design in designs:
        keep = usable.copy()
        for _ in range(10):
            if keep.sum() < 50:
                break
            coeff = np.linalg.lstsq(design[keep], values[keep], rcond=None)[0]
            errors = np.max(np.abs(values-design @ coeff), axis=1)
            cutoff = max(1.5, float(np.percentile(errors[usable], 65)))
            keep = usable & (errors <= cutoff)
        errors = np.max(np.abs(values-design @ coeff), axis=1)
        good = usable & (errors <= 3)
        if good.sum() < .65 * usable.sum():
            continue
        # Require agreement across the image, not only in one empty corner.
        bins = np.minimum((y*4).astype(int), 3)*4 + np.minimum((x*4).astype(int), 3)
        covered = sum(np.count_nonzero(good & (bins == i)) >= max(3, .25*np.count_nonzero(usable & (bins == i))) for i in range(16))
        if covered < 12:
            continue
        coeff = np.linalg.lstsq(design[good], values[good], rcond=None)[0]
        gx = np.linspace(0, 1, width)[None, :, None]
        gy = np.linspace(0, 1, height)[:, None, None]
        predicted = np.broadcast_to(coeff[0], pixels.shape).copy()
        if len(coeff) > 1:
            predicted += gx*coeff[1] + gy*coeff[2] + gx*gy*coeff[3]
        predicted = np.clip(np.rint(predicted), 0, 255).astype(np.uint8)
        residual = np.max(np.abs(pixels.astype(np.int16)-predicted.astype(np.int16)), axis=2)
        return predicted, residual, {'kind': 'solid' if len(coeff) == 1 else 'gradient',
                                    'color': '#%02x%02x%02x' % tuple(np.median(predicted.reshape(-1, 3), axis=0).astype(int)),
                                    'confidence': round(float(good.sum()/usable.sum()), 3)}
    return None


def transparent_pixels(pixels, background, selected):
    """Remove backdrop color from edges/shadows; retain compositing at source.

    Opaque interiors stay opaque. Only the two-pixel edge and neutral shadows
    use a minimal valid alpha; this avoids a colored rectangular crop on moves.
    """
    source, backdrop = pixels.astype(float), background.astype(float)
    delta = source-backdrop
    minimum = np.max(np.where(delta >= 0, delta/np.maximum(255-backdrop, 1), -delta/np.maximum(backdrop, 1)), axis=2)
    ratio = source / np.maximum(backdrop, 1)
    shadow = (np.max(delta, axis=2) <= 1) & (np.ptp(ratio, axis=2) < .035)
    edge = ndimage.distance_transform_edt(selected) <= 2
    opacity = np.where(edge | shadow, minimum, 1.0)
    opacity = np.where(selected, np.ceil(np.clip(opacity, 0, 1)*255)/255, 0)
    colors = (source - backdrop*(1-opacity[:, :, None])) / np.maximum(opacity[:, :, None], 1/255)
    result = np.zeros((*selected.shape, 4), dtype=np.uint8)
    result[:, :, :3] = np.clip(np.rint(colors), 0, 255).astype(np.uint8)
    result[:, :, 3] = np.rint(opacity*255).astype(np.uint8)
    return result
