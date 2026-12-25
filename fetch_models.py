"""Fetches the model files Studio runs on the server, into models/. Run once when building the Docker image:

    python fetch_models.py                       # the eraser and face models (small, always needed)
    python fetch_models.py --captions --voices   # also the caption model (Whisper base, about 150 MB) and the
                                                 # English voices (Kokoro, about 200 MB); add --all-voices for every pack

Each file is checked against its SHA-256, so a changed or broken download is refused. Files already there are kept.
Both come from OpenCV's own model collection (opencv_zoo, Apache 2.0 / MIT licences).
"""
from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

ZOO = 'https://github.com/opencv/opencv_zoo/raw/main/models/'
MODELS = {
    # Photo AI "erase": fills what was painted out
    'inpainting_lama_2025jan.onnx': (ZOO + 'inpainting_lama/inpainting_lama_2025jan.onnx',
                                     '7df918ac3921d3daf0aae1d219776cf0dc4e4935f035af81841b40adcf74fdf2'),
    # Video "auto reframe": finds faces to keep in the frame
    'face_detection_yunet_2023mar.onnx': (ZOO + 'face_detection_yunet/face_detection_yunet_2023mar.onnx',
                                          '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4'),
}


def captions() -> int:
    """Whisper "base" for automatic captions, into the usual Hugging Face cache, where the caption worker finds it."""
    from faster_whisper.utils import download_model
    print('captions: downloading Whisper base')
    print('captions: saved in', download_model('base'))
    return 0


def voices(every: bool) -> int:
    """Voice packs through the Studio's own installer, which checks each file's size and checksum."""
    import time
    import studio_voice
    bad = 0
    for pack_id in [p for p in studio_voice.PACKS if every or p == 'kokoro']:
        studio_voice.install(pack_id)
        while (job := studio_voice._jobs.get(pack_id)) and job['status'] == 'running':
            time.sleep(1)
        done = studio_voice.installed(studio_voice.PACKS[pack_id])
        print(f'voices {pack_id}:', 'ready' if done else f'failed ({(job or {}).get("error", "unknown")})')
        bad += not done
    return 1 if bad else 0


def main() -> int:
    folder = Path(__file__).resolve().parent / 'models'
    folder.mkdir(exist_ok=True)
    bad = 0
    for name, (url, sha) in MODELS.items():
        path = folder / name
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == sha:
            print(f'{name}: already here')
            continue
        print(f'{name}: downloading')
        data = urllib.request.urlopen(url, timeout=300).read()
        if hashlib.sha256(data).hexdigest() != sha:
            print(f'{name}: the download does not match its checksum; not saved', file=sys.stderr)
            bad += 1
            continue
        path.write_bytes(data)
        print(f'{name}: saved ({len(data) // 1024} KB)')
    return 1 if bad else 0


if __name__ == '__main__':
    code = main()
    if '--captions' in sys.argv:
        code |= captions()
    if '--voices' in sys.argv or '--all-voices' in sys.argv:
        code |= voices('--all-voices' in sys.argv)
    sys.exit(code)
