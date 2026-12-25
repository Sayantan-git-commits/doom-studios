"""Clip tools that need the sound or the pictures of a file: silences, scene changes, beats, spoken words and remade clips.

Everything runs on this machine with ffmpeg, NumPy and the Whisper model that is already installed.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any

import numpy as np

import studio_video as video
from studio_video import VideoError

ROOT = Path(__file__).resolve().parent
RATE = 22050
HOP = 512
MAX_REMAKE = 180.0


def _media(media_id: Any, owner: str, sound: bool = False, pictures: bool = False) -> tuple[Path, dict[str, Any]]:
    meta = video.load_meta(media_id)
    if meta.get('owner', '') != owner:
        raise VideoError('That file belongs to another account.')
    if sound and not meta.get('hasAudio'):
        raise VideoError('This file has no sound.')
    if pictures and meta.get('kind') != 'video':
        raise VideoError('Choose a video for this.')
    return video.media_path(media_id), meta


def _part(body: dict[str, Any], meta: dict[str, Any]) -> tuple[float, float]:
    start = video._num(body.get('in'), 0, video.MAX_DURATION, 0, 'Start')
    left = float(meta['duration']) - start
    if left <= 0.05:
        raise VideoError('The start is after the end of the file.')
    return start, min(left, video._num(body.get('duration'), 0.05, video.MAX_DURATION, left, 'Duration'))


def _ffmpeg(args: list[str], timeout: int = 600) -> str:
    try:
        done = subprocess.run([video.ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', *args], capture_output=True,
                              text=True, encoding='utf-8', errors='replace', timeout=timeout)
    except subprocess.TimeoutExpired as exc:
        raise VideoError('This took too long. Try a shorter part.') from exc
    if done.returncode:
        raise VideoError('ffmpeg could not do this: ' + done.stderr.strip()[-200:])
    return done.stderr


def silences(path: Path, start: float, length: float, level: float = -35, least: float = 0.35) -> list[dict[str, float]]:
    """Quiet parts, in seconds of the file."""
    log = _ffmpeg(['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path), '-vn', '-af',
                   f'silencedetect=noise={level:g}dB:d={least:g}', '-f', 'null', '-'])
    found, opened = [], None
    for kind, value in re.findall(r'silence_(start|end): (-?[\d.]+)', log):
        if kind == 'start':
            opened = max(0.0, float(value))
        elif opened is not None:
            found.append({'start': round(start + opened, 3), 'end': round(start + min(length, float(value)), 3)})
            opened = None
    if opened is not None and length - opened >= least:
        found.append({'start': round(start + opened, 3), 'end': round(start + length, 3)})
    return found


def scenes(path: Path, start: float, length: float, sensitivity: float = 0.5) -> list[float]:
    """Moments where the picture changes to another shot. sensitivity 0..1, higher finds more."""
    limit = 0.55 - 0.45 * sensitivity
    log = _ffmpeg(['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path), '-an', '-vf',
                   f"scale=320:-2,select='gt(scene,{limit:.3f})',showinfo", '-f', 'null', '-'])
    out: list[float] = []
    for value in re.findall(r'pts_time:([\d.]+)', log):
        at = start + float(value)
        if at - (out[-1] if out else start) >= 0.2:
            out.append(round(at, 3))
    return out


def samples(path: Path, start: float, length: float) -> np.ndarray:
    raw = subprocess.run([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path),
                          '-vn', '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, timeout=300).stdout
    return np.frombuffer(raw, dtype=np.float32)


def beats(sound: np.ndarray) -> dict[str, Any]:
    """Tempo and beat times: how suddenly the spectrum grows, its strongest period, then the best chain of beats through it."""
    size = 2048
    if len(sound) < RATE * 2:
        raise VideoError('Beats need at least two seconds of sound.')
    frames = np.lib.stride_tricks.sliding_window_view(sound, size)[::HOP] * np.hanning(size).astype(np.float32)
    # bands that widen with pitch, so cymbals do not outweigh the drum
    edges = np.unique(np.geomspace(2, size // 2, 41).astype(int))
    bands = []
    for block in np.array_split(frames, max(1, len(frames) // 2000)):
        bands.append(np.add.reduceat(np.abs(np.fft.rfft(block, axis=1)), edges[:-1], axis=1))
    loud = np.log1p(np.concatenate(bands) * 10)
    flux = np.maximum(0, np.diff(loud, axis=0, prepend=loud[:1])).sum(axis=1)
    if flux.max() < 1e-3:
        raise VideoError('This is too quiet to find beats in.')
    slow = np.convolve(flux, np.ones(43) / 43, 'same')
    flux = np.maximum(0, flux - slow)
    flux /= flux.std() + 1e-9
    fps = RATE / HOP
    n = len(flux)
    power = np.fft.irfft(np.abs(np.fft.rfft(flux - flux.mean(), 2 * n)) ** 2)[:n]
    lags = np.arange(max(2, int(fps * 60 / 200)), min(n - 1, int(fps * 60 / 50)))
    weight = np.exp(-0.5 * (np.log2(fps * 60 / lags / 118) / 0.9) ** 2)  # people hear tempos near 118 most easily
    period = float(lags[np.argmax(power[lags] * weight)])
    score, back = flux.copy(), np.full(n, -1)
    steps = np.arange(int(period / 2), int(period * 2))
    cost = -100 * np.log(steps / period) ** 2
    for i in range(int(period / 2), n):
        usable = steps[steps <= i]
        options = score[i - usable] + cost[:len(usable)]
        best = int(np.argmax(options))
        if options[best] > 0:
            score[i] += options[best]
            back[i] = i - usable[best]
    at = int(np.argmax(score[-int(period * 2):])) + max(0, n - int(period * 2))
    chain = []
    while at >= 0:
        chain.append(at)
        at = back[at]
    chain = np.array(chain[::-1])
    if len(chain) > 8:
        # most music keeps one tempo: then a ruler laid through the beats also puts right the few that slipped in a quiet or fading part
        step = np.median(np.diff(chain[len(chain) // 4:]))
        middle = chain[len(chain) // 2]
        for _ in range(3):
            count = np.round((chain - middle) / step)
            held = np.abs(chain - middle - count * step) < step * 0.12
            if held.sum() < 8:
                break
            step, shift = np.polyfit(count[held], chain[held] - middle, 1)
            middle += shift
        if held.mean() > 0.75 and np.ptp(chain[held]) > 0.6 * np.ptp(chain):
            chain = np.round(middle + step * np.arange(np.ceil((chain[0] - step / 2 - middle) / step), np.floor((chain[-1] - middle) / step + 0.5) + 1)).astype(int)
            chain = chain[(chain >= 0) & (chain < n)]
    strength = np.array([flux[max(0, i - 2):i + 3].max() for i in chain])
    bar = max(range(4), key=lambda k: strength[k::4].mean() if len(strength[k::4]) else 0)
    # the window's middle is when the sound is heard
    times = (chain * HOP + size / 2) / RATE
    gap = float(np.polyfit(np.arange(len(times)), times, 1)[0]) if len(times) > 2 else period / fps
    return {'bpm': round(60 / gap, 1), 'beats': [round(float(t), 3) for t in times],
            'strong': [round(float(t), 3) for t in times[bar::4]]}


def spoken(media_id: str, path: Path, meta: dict[str, Any], start: float, length: float, language: str) -> dict[str, Any]:
    """The words of one part. A file is listened to once as a whole and remembered, so later cuts are instant."""
    whole = float(meta['duration'])
    if whole > 1200:
        return words(path, start, length, language)
    note = video.MEDIA_DIR / f'{media_id}.words{language}.json'
    if note.is_file():
        heard = json.loads(note.read_text(encoding='utf-8'))
    else:
        heard = words(path, 0, whole, language)
        video._finish(note, json.dumps(heard, ensure_ascii=False).encode('utf-8'))
    return {**heard, 'words': [w for w in heard['words'] if start - 0.05 <= w['t'] and w['t'] + w['d'] / 2 < start + length]}


def words(path: Path, start: float, length: float, language: str = '') -> dict[str, Any]:
    """Every spoken word with its time. The model runs in a process of its own and leaves memory again afterwards."""
    ask = json.dumps({'path': str(path), 'start': start, 'length': length, 'language': language})
    try:
        done = subprocess.run([sys.executable, str(Path(__file__).resolve()), 'words'], input=ask, capture_output=True,
                              text=True, encoding='utf-8', errors='replace', timeout=1200, cwd=ROOT)
    except subprocess.TimeoutExpired as exc:
        raise VideoError('Listening to this took too long. Try a shorter part.') from exc
    try:
        out = json.loads(done.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError) as exc:
        print('Word timing failed:', done.stderr[-500:], flush=True)
        raise VideoError('The words could not be read from this sound.') from exc
    if 'error' in out:
        raise VideoError(out['error'])
    return out


def _words_worker() -> None:
    ask = json.loads(sys.stdin.read())
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        from faster_whisper import WhisperModel
        model = None
        for name in ('small', 'base', 'tiny'):  # whichever is on this machine; nothing is fetched
            try:
                model = WhisperModel(name, device='cpu', compute_type='int8', local_files_only=True)
                break
            except Exception:
                continue
        if model is None:
            raise RuntimeError('no model')
    except Exception:
        print(json.dumps({'error': 'Captions need the faster-whisper package and its "small" model on the server.'}))
        return
    raw = subprocess.run([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-ss', str(ask['start']), '-t', str(ask['length']), '-i', ask['path'],
                          '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
    parts, info = model.transcribe(np.frombuffer(raw, dtype=np.float32), language=ask['language'] or None,
                                   word_timestamps=True, vad_filter=True, condition_on_previous_text=False)
    out = [{'w': w.word.strip(), 't': round(ask['start'] + w.start, 3), 'd': round(max(0.05, w.end - w.start), 3)}
           for part in parts for w in part.words or [] if w.word.strip()]
    print(json.dumps({'language': info.language, 'words': out}, ensure_ascii=False))


# op: (name for the new file, needs pictures, needs sound)
REMAKES = {
    'reverse': ('backwards', False, False), 'boomerang': ('there and back', True, False), 'stabilise': ('steady', True, False),
    'smooth-slow': ('smooth slow motion', True, False), 'clean-voice': ('clean voice', False, True), 'even-volume': ('even volume', False, True),
    'take-out-sound': ('sound', False, True), 'cut': ('part', False, False),
}
X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
AAC = ['-c:a', 'aac', '-b:a', '192k']


def remake(op: str, media_id: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """Make a new library file from part of another one. The original is never changed."""
    if op not in REMAKES:
        raise VideoError('Unknown clip tool.')
    name, pictures, sound = REMAKES[op]
    path, meta = _media(media_id, owner, sound, pictures)
    start, length = _part(body, meta)
    limit = 60.0 if op in ('reverse', 'boomerang', 'smooth-slow') and meta['kind'] == 'video' else MAX_REMAKE
    if length > limit:
        raise VideoError(f'Use at most {limit:g} seconds for this. Split the clip first.')
    is_video = meta['kind'] == 'video' and op != 'take-out-sound'
    ext = '.mp4' if is_video else '.m4a'
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    new_id = uuid.uuid4().hex + ext
    out = video.MEDIA_DIR / new_id
    cut = ['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(path)]
    has = bool(meta.get('hasAudio'))
    motion = None
    try:
        if op == 'cut':
            args = [*cut, *(X264 if is_video else ['-vn']), *(AAC if has else ['-an'])]
        elif op == 'reverse':
            args = [*cut, *(['-vf', 'reverse', *X264] if is_video else ['-vn']), *(['-af', 'areverse', *AAC] if has else ['-an'])]
        elif op == 'boomerang':
            args = [*cut, '-filter_complex', '[0:v]split[a][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1[v]', '-map', '[v]', *X264]
        elif op == 'smooth-slow':
            factor = video._num(body.get('factor'), 1.5, 8, 2, 'Slow-down')
            args = [*cut, '-an', '-vf', f'setpts={factor:g}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1', *X264]
        elif op == 'stabilise':
            motion = video.MEDIA_DIR / f'{uuid.uuid4().hex}.trf'
            _run_in(video.MEDIA_DIR, [*cut, '-an', '-vf', f'vidstabdetect=shakiness=7:accuracy=15:result={motion.name}', '-f', 'null', '-'])
            args = [*cut, '-vf', f'vidstabtransform=input={motion.name}:smoothing=24:zoom=2:interpol=bicubic,unsharp=5:5:0.4', *X264, *(AAC if has else ['-an'])]
        else:
            chain = {'clean-voice': 'highpass=f=80,afftdn=nr=18:nf=-38:tn=1,equalizer=f=3200:t=q:w=1.2:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=8:release=160,loudnorm=I=-16:TP=-1.5:LRA=9',
                     'even-volume': 'loudnorm=I=-16:TP=-1.5:LRA=7', 'take-out-sound': 'anull'}[op]
            args = [*cut, *(['-c:v', 'copy'] if is_video and start == 0 else X264 if is_video else ['-vn']), '-af', chain, '-ar', '48000', *AAC]
        _run_in(video.MEDIA_DIR, [*args, out.name])
        stem, _, _ = str(meta['name']).rpartition('.')
        return video.keep(out, new_id, f"{(stem or meta['name'])[:80]} ({name}){ext}", owner,
                          **{k: meta[k] for k in ('credit', 'needsCredit', 'page', 'voice') if meta.get(k)})
    except Exception:
        out.unlink(missing_ok=True)
        raise
    finally:
        if motion:
            motion.unlink(missing_ok=True)


def fit_music(media_id: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """A piece of music of exactly the length asked for: starts on a strong beat, repeats whole bars if it is too short, ends with a fade."""
    path, meta = _media(media_id, owner, sound=True)
    start = video._num(body.get('in'), 0, video.MAX_DURATION, 0, 'Start')
    want = video._num(body.get('length'), 1, 600, 30, 'Length')
    fade = video._num(body.get('fade'), 0, 10, min(1.5, want / 4), 'Fade')
    raw = subprocess.run([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-ss', f'{start:.3f}', '-t', '600', '-i', str(path), '-vn',
                          '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], capture_output=True, timeout=300).stdout
    sound = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)
    if len(sound) < 48000:
        raise VideoError('There is less than one second of sound after this start.')
    strong: list[float] = []
    if body.get('onBeat', True):
        try:
            strong = beats(samples(path, start, len(sound) / 48000))['strong']
        except VideoError:
            pass  # no beat to hold on to: cut where asked
    # a hair before the beat, so its attack is not cut off
    first = max(0, int((strong[0] - 0.02 if strong else 0) * 48000))
    last = int((strong[-1] - 0.02 if len(strong) > 2 else len(sound) / 48000) * 48000)
    need, blend = int(want * 48000), int(0.02 * 48000)
    out = sound[first:first + need].copy()
    if len(out) < need:
        loop = sound[first:last]
        if len(loop) < 24000:
            raise VideoError('This part is too short to repeat.')
        ramp = np.linspace(0, 1, blend)[:, None]
        lead_in = sound[max(0, first - blend):first]  # what really comes before the first beat hides the seam
        out = loop.copy()
        while len(out) < need:
            out[-blend:] = out[-blend:] * (1 - ramp) + (lead_in * ramp if len(lead_in) == blend else 0)
            out = np.concatenate([out, loop])
        out = out[:need].copy()
    if first:
        out[:240] *= np.linspace(0, 1, 240)[:, None]
    if fade:
        n = min(len(out), int(fade * 48000))
        out[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.4
    import studio_music
    stem = str(meta['name']).rpartition('.')[0] or str(meta['name'])
    return studio_music.encode(out, 48000, f'{stem[:70]} ({want:g}s).m4a', owner, **{k: meta[k] for k in ('credit', 'needsCredit', 'page') if meta.get(k)})


def _run_in(folder: Path, args: list[str]) -> None:
    """Runs in the media folder, because the stabiliser cannot read a path with a drive letter in it."""
    try:
        done = subprocess.run([video.ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', '-v', 'error', *args], capture_output=True,
                              text=True, encoding='utf-8', errors='replace', timeout=900, cwd=folder)
    except subprocess.TimeoutExpired as exc:
        raise VideoError('This took too long. Try a shorter part.') from exc
    if done.returncode:
        raise VideoError('ffmpeg could not do this: ' + done.stderr.strip()[-200:])


def run(what: Any, body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """One clip tool, as the API offers it."""
    if what in ('voice', 'cutout', 'reframe'):
        import studio_video_pro
        return studio_video_pro.run(what, body, owner)
    if what == 'fit-music':
        return {'media': fit_music(body.get('media'), body, owner)}
    if what in REMAKES:
        return {'media': remake(what, body.get('media'), body, owner)}
    if what == 'scenes':
        path, meta = _media(body.get('media'), owner, pictures=True)
        return {'cuts': scenes(path, *_part(body, meta), video._num(body.get('sensitivity'), 0, 1, 0.5, 'Sensitivity'))}
    if what not in ('silences', 'beats', 'words'):
        raise VideoError('Unknown clip tool.')
    path, meta = _media(body.get('media'), owner, sound=True)
    start, length = _part(body, meta)
    if what == 'silences':
        return {'silences': silences(path, start, length, video._num(body.get('level'), -70, -10, -35, 'Level'), video._num(body.get('least'), 0.1, 10, 0.35, 'Shortest silence'))}
    if what == 'beats':
        found = beats(samples(path, start, length))
        return {'bpm': found['bpm'], 'beats': [round(start + t, 3) for t in found['beats']], 'strong': [round(start + t, 3) for t in found['strong']]}
    language = body.get('language') or ''
    if not isinstance(language, str) or not re.fullmatch(r'[a-z]{0,3}', language):
        raise VideoError('Language must be a short code such as "hi" or "en".')
    return spoken(body['media'], path, meta, start, length, language)


TOOLS = ['silences', 'scenes', 'beats', 'words', 'fit-music', 'voice', 'cutout', 'reframe', *REMAKES]

if __name__ == '__main__' and sys.argv[1:] == ['words']:
    _words_worker()
