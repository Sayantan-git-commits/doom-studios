"""Local background reconstruction using the verified OpenCV Zoo LaMa model."""
import hashlib
import threading
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image
from scipy import ndimage

MODEL = Path(__file__).resolve().parent / 'models' / 'inpainting_lama_2025jan.onnx'
MODEL_SHA256 = '7df918ac3921d3daf0aae1d219776cf0dc4e4935f035af81841b40adcf74fdf2'
_session = None
_lock = threading.Lock()


def get_session():
    global _session
    with _lock:
        if _session is None:
            if not MODEL.is_file():
                raise RuntimeError('Background model is missing. Install the Studio inpainting model and retry.')
            with MODEL.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            if digest != MODEL_SHA256:
                raise RuntimeError('Background model failed its integrity check. Reinstall the Studio inpainting model.')
            options = ort.SessionOptions()
            options.log_severity_level = 3
            options.intra_op_num_threads = 4
            _session = ort.InferenceSession(str(MODEL), sess_options=options, providers=['CPUExecutionProvider'])
        return _session


def inpaint(image, mask, session=None):
    """Fill only masked pixels; keep all other source pixels byte-identical."""
    image = image.convert('RGB')
    mask = np.asarray(mask, dtype=bool)
    if mask.shape != (image.height, image.width):
        raise ValueError('Background mask dimensions do not match image.')
    if not mask.any():
        return image.copy()
    if mask.all():
        raise ValueError('Cannot reconstruct a background when no background pixels are visible.')
    source = np.asarray(image)
    uncovered = source[~mask]
    if len(uncovered) > 200000:
        indices = np.random.default_rng(0).choice(len(uncovered), 200000, replace=False)
        sample = uncovered[indices].astype(np.int16)
    else:
        sample = uncovered.astype(np.int16)
    dominant = np.median(sample, axis=0)
    delta = np.max(np.abs(sample-dominant), axis=1)
    # A nearly solid poster backdrop can be restored exactly from visible pixels.
    # Keep the threshold strict so photos and patterned backgrounds use LaMa.
    if np.mean(delta <= 3) >= .985:
        predicted = np.broadcast_to(dominant.astype(np.uint8), source.shape)
        return blend_mask(image, source, predicted, mask)
    size = 512
    scale = min(size / image.width, size / image.height)
    width, height = max(1, round(image.width * scale)), max(1, round(image.height * scale))
    left, top = (size-width)//2, (size-height)//2
    # Letterbox without stretching; only pixels from the original image are returned.
    padded = Image.new('RGB', (size, size), tuple(map(int, np.median(np.asarray(image).reshape(-1, 3), axis=0))))
    padded.paste(image.resize((width, height), Image.Resampling.LANCZOS), (left, top))
    mask_image = Image.fromarray(mask.astype('uint8') * 255).resize((width, height), Image.Resampling.NEAREST)
    padded_mask = Image.new('L', (size, size), 0)
    padded_mask.paste(mask_image, (left, top))
    bgr = np.asarray(padded, dtype=np.float32)[:, :, ::-1].transpose(2, 0, 1)[None] / 255.0
    mask_tensor = (np.asarray(padded_mask, dtype=np.float32)[None, None] > 0).astype(np.float32)
    output = (session or get_session()).run(None, {'image': bgr, 'mask': mask_tensor})[0]
    if output.shape != (1, 3, size, size) or not np.isfinite(output).all():
        raise RuntimeError('Background model returned an invalid image.')
    rgb = np.clip(output[0].transpose(1, 2, 0)[:, :, ::-1], 0, 255).astype('uint8')
    restored = Image.fromarray(rgb).crop((left, top, left+width, top+height)).resize(image.size, Image.Resampling.LANCZOS)
    predicted = np.array(restored)
    # For almost-uniform surroundings, use their actual color. This prevents
    # subtle model halos around removed text without flattening patterned areas.
    labels, _ = ndimage.label(mask)
    radius = max(4, min(16, round(min(image.size) * .01)))
    for label, bounds in enumerate(ndimage.find_objects(labels), start=1):
        if bounds is None:
            continue
        ys, xs = bounds
        y0, y1 = max(0, ys.start-radius), min(image.height, ys.stop+radius)
        x0, x1 = max(0, xs.start-radius), min(image.width, xs.stop+radius)
        local = labels[y0:y1, x0:x1] == label
        ring = ndimage.binary_dilation(local, iterations=radius) & ~mask[y0:y1, x0:x1]
        samples = source[y0:y1, x0:x1][ring]
        if len(samples) < 50:
            continue
        median = np.median(samples, axis=0)
        delta = np.max(np.abs(samples.astype(np.int16)-median), axis=1)
        local_pred = predicted[y0:y1, x0:x1][local]
        # Discard dark or greenish model shadows on light canvases; replace with clean background/white
        if median.mean() > 190 and (local_pred.mean() < 170 or local_pred.mean() < median.mean() - 25):
            predicted[y0:y1, x0:x1][local] = np.clip(median + 4, 0, 255).astype(np.uint8)
        elif np.mean(delta <= 3) >= .9:
            predicted[y0:y1, x0:x1][local] = median.astype(np.uint8)
    # Blend just inside the mask to avoid a visible seam; unmasked pixels are
    # never changed. The mask already includes a margin around components.
    return blend_mask(image, source, predicted, mask)


def blend_mask(image, source, predicted, mask):
    edge_distance = ndimage.distance_transform_edt(mask)
    feather = max(2, min(6, round(min(image.size) * .004)))
    strength = np.minimum(edge_distance / feather, 1.0)[mask, None]
    result = np.array(image)
    result[mask] = np.rint(predicted[mask] * strength + source[mask] * (1-strength)).astype(np.uint8)
    return Image.fromarray(result, 'RGB')
