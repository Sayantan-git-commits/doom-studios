"""Voices for the video editor: text in, a sound file in the media library out.

Voices come in packs. Nothing is downloaded until someone presses Install on a pack, and every file is checked
against a fixed size and, where the source publishes one, a checksum. Speaking happens on this machine, in a process of its own.

Only packs that may be used in commercial videos are offered. Piper's Hindi voices are missing for that reason:
their licence forbids commercial use. Hindi comes from Kokoro instead.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import studio_emotion as emotion
import studio_video as video
from studio_video import VideoError
import studio_hindi
import studio_paths

ROOT = Path(__file__).resolve().parent
VOICE_DIR = studio_paths.VOICES
MAX_TEXT = 3000
PIPER = 'https://huggingface.co/rhasspy/piper-voices/resolve/8906ee338f2b6ae9049217f711d93875525f4eb6/'
KOKORO = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'


def _piper(path: str, size: int, md5: str, config_size: int, config_md5: str) -> list[dict[str, Any]]:
    name = path.rsplit('/', 1)[1]
    return [{'url': PIPER + path, 'name': name, 'size': size, 'md5': md5},
            {'url': PIPER + path + '.json', 'name': name + '.json', 'size': config_size, 'md5': config_md5}]


def _pack(pack: str, label: str, engine: str, language: str, code: str, count: int, licence: str, credit: str, files) -> dict[str, Any]:
    return {'id': pack, 'label': label, 'engine': engine, 'language': language, 'code': code, 'count': count,
            'licence': licence, 'credit': credit, 'files': files, 'size': sum(f['size'] for f in files)}


KOKORO_VOICES = {  # first letter: language, second: female or male
    'af': 'alloy aoede bella heart jessica kore nicole nova river sarah sky', 'am': 'adam echo eric fenrir liam michael onyx puck santa',
    'bf': 'alice emma isabella lily', 'bm': 'daniel fable george lewis', 'ef': 'dora', 'em': 'alex santa', 'ff': 'siwis',
    'hf': 'alpha beta', 'hm': 'omega psi', 'if': 'sara', 'im': 'nicola', 'pf': 'dora', 'pm': 'alex santa'}
KOKORO_LANGUAGES = {'a': ('English (US)', 'en-us'), 'b': ('English (UK)', 'en-gb'), 'e': ('Spanish', 'es'), 'f': ('French', 'fr-fr'),
                    'h': ('Hindi', 'hi'), 'i': ('Italian', 'it'), 'p': ('Portuguese (Brazil)', 'pt-br')}
KOKORO_LIST = [(f'{group}_{name}', group, name) for group, names in KOKORO_VOICES.items() for name in names.split()]
BY, SA = 'CC BY 4.0', 'CC BY-SA 4.0'
PACKS = {p['id']: p for p in [
    _pack('kokoro', 'Studio voices', 'kokoro', 'Hindi, English and more', '', len(KOKORO_LIST), 'Apache 2.0', 'Kokoro-82M by hexgrad', [
        {'url': KOKORO + 'kokoro-v1.0.fp16.onnx', 'name': 'kokoro.onnx', 'size': 177464787},
        {'url': KOKORO + 'voices-v1.0.bin', 'name': 'voices.bin', 'size': 28214398}]),
    _pack('us', 'American readers', 'piper', 'English (US)', 'en', 904, BY, 'LibriTTS-R, openslr.org/141', _piper(
        'en/en_US/libritts_r/medium/en_US-libritts_r-medium.onnx', 78580914, 'bb2c2776cffbfd736c7c497f620c0ca6', 20123, 'c740db18a0dab11b13ce0292ea1196c6')),
    _pack('uk', 'British readers', 'piper', 'English (UK)', 'en', 109, BY, 'VCTK, University of Edinburgh', _piper(
        'en/en_GB/vctk/medium/en_GB-vctk-medium.onnx', 76972979, 'f447bdf9d7a1fb1775ea41cbeedf6b3e', 8061, 'afef1d00a4fd0d32f7133c02a5a5b403')),
    _pack('ta', 'Tamil readers', 'piper', 'Tamil', 'ta', 40, SA, 'Google, openslr.org/65', _piper(
        'ta/ta_IN/google/medium/ta_IN-google-medium.onnx', 76831667, '5ab8087fc7a9f5a34b3c4ecb8b0e8838', 7036, '0300f18042b8b07e240bda4fb0dd7f87')),
    _pack('te', 'Telugu readers', 'piper', 'Telugu', 'te', 39, SA, 'Google, openslr.org/66', _piper(
        'te/te_IN/google/medium/te_IN-google-medium.onnx', 76829619, '6401151bf0302399ba1271f3f041700f', 6981, 'a8acfc5345989ea84188a55703341ea1')),
    _pack('kn', 'Kannada readers', 'piper', 'Kannada', 'kn', 45, SA, 'Google, openslr.org/79', _piper(
        'kn/kn_IN/google/medium/kn_IN-google-medium.onnx', 76841907, 'bbb50f892c179765a614760c4816704a', 7148, '6474e018f9f6df6f6022ec226edbd16b')),
    _pack('gu', 'Gujarati readers', 'piper', 'Gujarati', 'gu', 35, SA, 'Google, openslr.org/78', _piper(
        'gu/gu_IN/google/medium/gu_IN-google-medium.onnx', 76821427, '6a0a88ed0737c81ed67f9840521d0dbc', 7060, 'c44a42700f8f3504651a01e930d6fbda')),
    _pack('bn', 'Bengali readers', 'piper', 'Bengali', 'bn', 16, SA, 'Google, openslr.org/37, and CMU Indic', _piper(
        'bn/bn_BD/google/medium/bn_BD-google-medium.onnx', 76782515, '796bd28ef88a2b437c215e16ef378b43', 6556, '36050bbcb1a4214b38cd720d41442cb8')),
    _pack('mr', 'Marathi readers', 'piper', 'Marathi', 'mr', 9, SA, 'Google, openslr.org/64', _piper(
        'mr/mr_IN/google/medium/mr_IN-google-medium.onnx', 76768179, '5435235f4dc62d02dd488602ae55997a', 6467, '5381d9ff9bc2f746240348766c91a6aa')),
]}
SAMPLES = {'en': 'Good things take a little time. Let me show you how it works.', 'hi': 'नमस्ते, आज हम मिलकर कुछ नया देखेंगे।',
           'ta': 'வணக்கம், இன்று உங்களுக்கு ஒரு புதிய விஷயம் காட்டுகிறேன்.', 'te': 'నమస్కారం, ఈ రోజు మీకు ఒక కొత్త విషయం చూపిస్తాను.', 'kn': 'ನಮಸ್ಕಾರ, ಇಂದು ನಿಮಗೆ ಒಂದು ಹೊಸ ವಿಷಯ ತೋರಿಸುತ್ತೇನೆ.',
           'gu': 'નમસ્તે, આજે હું તમને કંઈક નવું બતાવીશ.', 'bn': 'নমস্কার, আজ আপনাদের নতুন কিছু দেখাব।', 'mr': 'नमस्कार, आज मी तुम्हाला काहीतरी नवीन दाखवणार आहे.',
           'es': 'Hola, hoy quiero mostrarte algo nuevo.', 'fr': 'Bonjour, voici quelque chose de nouveau.', 'it': 'Ciao, oggi ti mostro qualcosa di nuovo.', 'pt': 'Olá, hoje quero mostrar algo novo.'}


def _folder(pack: dict[str, Any]) -> Path:
    return VOICE_DIR / pack['id']


def installed(pack: dict[str, Any]) -> bool:
    return all((_folder(pack) / f['name']).is_file() and (_folder(pack) / f['name']).stat().st_size == f['size'] for f in pack['files'])


def _heard(pack: dict[str, Any]) -> dict[str, str]:
    """How deep each voice is, measured once with measure_voices()."""
    try:
        return json.loads((ROOT / 'studio_voice_tones.json').read_text(encoding='utf-8')).get(pack['id'], {})
    except (OSError, ValueError):
        return {}


def voices() -> list[dict[str, Any]]:
    out = []
    for pack in PACKS.values():
        here = {'pack': pack['id'], 'ready': installed(pack)}
        if pack['engine'] == 'kokoro':
            for voice, group, name in KOKORO_LIST:
                language, code = KOKORO_LANGUAGES[group[0]]
                out.append({'id': f'kokoro:{voice}', 'name': name.capitalize(), 'language': language, 'code': code[:2],
                            'tone': 'female' if group[1] == 'f' else 'male', **here})
        else:
            tones = _heard(pack)
            for n in range(pack['count']):
                out.append({'id': f"{pack['id']}:{n}", 'name': f"{pack['label'].rsplit(' ', 1)[0]} {n + 1}", 'language': pack['language'],
                            'code': pack['code'], 'tone': tones.get(str(n), ''), **here})
    return out


def catalog() -> dict[str, Any]:
    with _jobs_lock:
        busy = {k: dict(v) for k, v in _jobs.items()}
    packs = [{**{k: p[k] for k in ('id', 'label', 'language', 'count', 'licence', 'credit', 'size')}, 'ready': installed(p), 'job': busy.get(p['id'])}
             for p in PACKS.values()]
    return {'packs': packs, 'voices': voices(), 'maxText': MAX_TEXT, **emotion.options()}


# ---------------------------------------------------------------- installing
_jobs: dict[str, dict[str, Any]] = {}
_jobs_lock = threading.Lock()


def install(pack_id: Any) -> dict[str, Any]:
    pack = PACKS.get(pack_id) if isinstance(pack_id, str) else None
    if not pack:
        raise VideoError('Unknown voice pack.')
    with _jobs_lock:
        job = _jobs.get(pack['id'])
        if job and job['status'] == 'running':
            return dict(job)
        if installed(pack):
            return {'status': 'done', 'progress': 1}
        job = _jobs[pack['id']] = {'status': 'running', 'progress': 0.0}
    threading.Thread(target=_install, args=(pack, job), daemon=True).start()
    return dict(job)


def _install(pack: dict[str, Any], job: dict[str, Any]) -> None:
    folder = _folder(pack)
    got = 0
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(folder).free < pack['size'] * 2:
            raise VideoError('There is not enough free space for this voice pack.')
        for f in pack['files']:
            target, part = folder / f['name'], folder / (f['name'] + '.part')
            check = hashlib.md5(usedforsecurity=False)
            size = 0
            with urllib.request.urlopen(urllib.request.Request(f['url'], headers={'User-Agent': 'studio'}), timeout=60) as src, part.open('wb') as out:
                while chunk := src.read(1 << 18):
                    size += len(chunk)
                    if size > f['size']:
                        break
                    out.write(chunk)
                    check.update(chunk)
                    job['progress'] = round((got + size) / pack['size'], 4)
            if size != f['size'] or (f.get('md5') and check.hexdigest() != f['md5']):
                part.unlink(missing_ok=True)
                raise VideoError('The downloaded file is not the expected one, so it was thrown away. Try again later.')
            part.replace(target)
            got += f['size']
        job.update(status='done', progress=1)
    except Exception as exc:
        print(f"Voice pack {pack['id']} failed: {exc!r}", flush=True)
        job.update(status='error', error=str(exc) if isinstance(exc, VideoError) else 'The download did not work. Check the internet connection and try again.')


# ---------------------------------------------------------------- speaking
_worker: subprocess.Popen | None = None
_worker_lock = threading.Lock()


def _ask(job: dict[str, Any], timeout: float = 240) -> dict[str, Any]:
    """The worker keeps the last model loaded, so trying many voices of one pack is quick."""
    global _worker
    with _worker_lock:
        if _worker is None or _worker.poll() is not None:
            _worker = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), 'speak'], cwd=ROOT, stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
        worker = _worker
        stop = threading.Timer(timeout, worker.kill)
        stop.start()
        try:
            worker.stdin.write(json.dumps(job) + '\n')
            worker.stdin.flush()
            line = worker.stdout.readline()
        except OSError:
            line = ''
        finally:
            stop.cancel()
        if not line:
            worker.kill()
            _worker = None
            raise VideoError('The voice stopped. Try a shorter text, or try again.')
    result = json.loads(line)
    if 'error' in result:
        raise VideoError(result['error'])
    return result


def close() -> None:
    global _worker
    with _worker_lock:
        if _worker:
            _worker.kill()
            _worker = None


def find(voice_id: Any) -> tuple[dict[str, Any], Any, str]:
    """(pack, the engine's own name for the voice, language code)"""
    pack_id, _, name = str(voice_id).partition(':')
    pack = PACKS.get(pack_id)
    if pack and pack['engine'] == 'kokoro':
        known = next((v for v in KOKORO_LIST if v[0] == name), None)
        if known:
            return pack, name, KOKORO_LANGUAGES[known[1][0]][1]
    elif pack and re.fullmatch(r'\d{1,4}', name) and int(name) < pack['count']:
        return pack, int(name), pack['code']
    raise VideoError('Unknown voice.')


def _own(words: Any) -> dict[str, str]:
    if words in (None, '', {}):
        return {}
    if not isinstance(words, dict) or len(words) > 200 or not all(isinstance(k, str) and isinstance(v, str) and k.strip() and 0 < len(v.strip()) <= 120 and len(k) <= 60 for k, v in words.items()):
        raise VideoError('Give each word and how to say it, at most 200 words.')
    return {k.strip(): v.strip() for k, v in words.items()}


def _read(text: str, code: str, own: dict[str, str], around: bool = False) -> str:
    """The words as they are read aloud. Hindi goes through studio_hindi."""
    if code == 'hi':
        return studio_hindi.say(text, own, around)
    if own:
        low = {k.lower(): v for k, v in own.items()}
        text = re.sub(r'(?<!\w)(' + '|'.join(re.escape(k) for k in sorted(low, key=len, reverse=True)) + r')(?!\w)', lambda m: low[m[0].lower()], text, flags=re.I)
    return text


def _mixed(value: Any, what: str) -> dict[str, float]:
    """{'kokoro:hf_alpha': .7, 'kokoro:af_heart': .3} as {the engine's name: amount}."""
    if value in (None, '', {}):
        return {}
    if isinstance(value, str):
        value = {value: 1}
    if not isinstance(value, dict) or len(value) > 4:
        raise VideoError(f'{what}: choose at most 4 voices.')
    out = {}
    for k, v in value.items():
        pack, name, _ = find(k)
        if pack['engine'] != 'kokoro':
            raise VideoError('Only Studio voices can be mixed.')
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 1:
            raise VideoError(f'{what}: an amount goes from 0 to 1.')
        if v:
            out[name] = float(v)
    return out


def _job(body: dict[str, Any]) -> dict[str, Any]:
    """Everything the speaking process needs, checked."""
    pack, voice, code = find(body.get('voice'))
    text = body.get('text')
    if not isinstance(text, str) or not text.strip():
        raise VideoError('Write what the voice should say.')
    if len(text) > MAX_TEXT:
        raise VideoError(f'Use at most {MAX_TEXT} characters at a time.')
    own = _own(body.get('pronounce'))
    fine = emotion.fine_of(body.get('controls'))
    for k in ('speed', 'pitch'):
        if body.get(k) is not None and k not in fine:
            fine.update(emotion.fine_of({k: body[k]}))
    feelings = emotion.feelings_of(body.get('feelings'))
    if not emotion.plain(text):
        raise VideoError('Write what the voice should say.')
    parts = emotion.parts(text.strip(), feelings, fine)
    around = code == 'hi' and studio_hindi.is_hindi(emotion.plain(text))
    said = []
    for p in parts:
        if 'text' in p:
            p['read'] = _read(p.pop('text'), code, own, around)
            said.append(p['read'])
    parts = [p for p in parts if 'pause' in p or re.search(r'\w', p['read'])]
    if not any('read' in p for p in parts):
        raise VideoError('There is nothing to say in that text.')
    blend, manner = _mixed(body.get('blend'), 'Mix'), _mixed(body.get('manner'), 'Way of speaking')
    if (blend or manner) and pack['engine'] != 'kokoro':
        raise VideoError('Only Studio voices can be mixed. Choose one of those first.')
    if not installed(pack):
        raise VideoError(f"Install the \"{pack['label']}\" voice pack first ({pack['size'] / 1e6:.0f} MB).")
    voices = {voice: 1.0}
    if blend:  # the chosen voice keeps what the others leave
        others = sum(v for k, v in blend.items() if k != voice)
        voices = {**{k: v for k, v in blend.items() if k != voice}, voice: max(0.0, 1 - others)}
    return {'pack': pack, 'code': code, 'read': re.sub(r'\s+([।,.!?])', r'\1', ' '.join(said)), 'plain': emotion.plain(text),
            'ask': {'engine': pack['engine'], 'folder': str(_folder(pack)), 'voice': voice, 'voices': voices, 'manner': manner, 'code': code,
                    'ffmpeg': video.ffmpeg_bin(), 'parts': parts}}


def _record(job: dict[str, Any], out: Path) -> list[dict[str, Any]]:
    """Speak, then bring the whole line to a steady level without touching the difference between loud and soft words."""
    raw = out.with_suffix('.raw.wav')
    try:
        result = _ask({**job['ask'], 'out': str(raw)})
        heard = subprocess.run([video.ffmpeg_bin(), '-hide_banner', '-nostats', '-nostdin', '-i', str(raw), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                               capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120).stderr
        level = re.findall(r'I:\s+(-?[\d.]+) LUFS', heard)
        now = float(level[-1]) if level else -20.0
        hows = [p['how'] for p in job['ask']['parts'] if 'how' in p]
        soft = min(0.0, sum(h['volume'] for h in hows) / len(hows))  # a line that is soft from start to end stays a little softer
        gain = min(max(-16 + soft - now, -30), 30) if now > -60 else 0
        if not video._run_quiet([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-i', str(raw), '-af',
                                 f'volume={gain:.2f}dB,alimiter=limit=0.84:level=disabled:attack=3:release=60:latency=1', '-ar', '48000', '-ac', '1', str(out)], 300):
            raise VideoError('The voice could not be saved.')
        return result.get('phonemes', [])
    finally:
        raw.unlink(missing_ok=True)


def speak(body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """A new sound in the media library, with credit to the pack.

    voice, text (may hold marks, see studio_emotion), feelings {name: 0..1.5}, controls {name: value},
    blend {voice: amount} for a voice between voices, manner {voice: amount} for somebody else's way of speaking, pronounce {word: how to say it}."""
    job = _job(body)
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    media_id = uuid.uuid4().hex + '.wav'
    out = video.MEDIA_DIR / media_id
    try:
        cues = _record(job, out)
        name = re.sub(r'\s+', ' ', re.sub(r'[^\w\s\u0900-\u0dff]', '', job['plain'])).strip()[:40] or 'Voice'
        settings = {k: body[k] for k in ('voice', 'text', 'feelings', 'controls', 'speed', 'pitch', 'blend', 'manner', 'pronounce') if body.get(k) not in (None, {}, '')}
        return video.keep(out, media_id, f'{name}.wav', owner, voice=str(body['voice']), spoken=job['plain'], readAs=job['read'], spokenWith=settings,
                          **({'phonemes': cues} if cues else {}),
                          credit=f"{job['pack']['credit']} ({job['pack']['licence']})")
    except Exception:
        out.unlink(missing_ok=True)
        raise


def _tries() -> Path:
    return VOICE_DIR / 'tries'


def attempt(body: dict[str, Any]) -> dict[str, Any]:
    """The same line to listen to, without putting it in the library. Only the newest few are kept."""
    job = _job(body)
    folder = _tries()
    folder.mkdir(parents=True, exist_ok=True)
    name = uuid.uuid4().hex
    _record(job, folder / f'{name}.wav')
    for old in sorted(folder.glob('*.wav'), key=lambda p: p.stat().st_mtime, reverse=True)[30:]:
        old.unlink(missing_ok=True)
    return {'id': name, 'readAs': job['read']}


def tried(name: Any) -> Path:
    file = _tries() / f'{name}.wav'
    if not re.fullmatch(r'[0-9a-f]{32}', str(name)) or not file.is_file():
        raise VideoError('That try is gone. Press Listen again.')
    return file


def sample(voice_id: Any) -> Path:
    """A short hello of one voice, made once and kept."""
    pack, voice, code = find(voice_id)
    if not installed(pack):
        raise VideoError('Install this voice pack first.')
    file = _folder(pack) / 'samples' / f'{voice}.wav'
    if not file.is_file():
        file.parent.mkdir(exist_ok=True)
        part = file.with_name(f'{voice}.part.wav')
        _record(_job({'voice': voice_id, 'text': SAMPLES[code[:2]]}), part)
        part.replace(file)
    return file


def _reader_parts(model: Any, job: dict[str, Any]) -> tuple[Any, int]:
    """Reader voices have no melody of their own to change: speed, pitch, volume, pauses and liveliness are what they can do."""
    import numpy as np
    rate, out = model.rate, []
    for part in job['parts']:
        if 'pause' in part:
            out.append(np.zeros(int(part['pause'] * rate), np.float32))
            continue
        how = part['how']
        gap = np.zeros(int(.2 * how['pauses'] * rate), np.float32)
        for sound in model.say(part['read'], job['voice'], how):
            if abs(how['pitch']) > .05:
                sound = np.frombuffer(subprocess.run([job['ffmpeg'], '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', '-af',
                                                      f"rubberband=pitch={2 ** (how['pitch'] / 12):.5f}:formant=preserved", '-f', 'f32le', '-'],
                                                     input=sound.astype(np.float32).tobytes(), capture_output=True, timeout=120, check=True).stdout, np.float32)
            out += [sound * 10 ** (how['volume'] / 20), gap]
    if not any(len(x) and abs(x).max() > 0 for x in out):
        raise ValueError('no sound')
    return np.concatenate(out), rate


def _speak_worker() -> None:
    import wave

    import numpy as np
    loaded: tuple[str, Any] | None = None
    reply = os.fdopen(os.dup(1), 'w', encoding='utf-8')
    os.dup2(2, 1)  # the speech libraries print; only answers may reach the Studio
    for line in sys.stdin:
        job = json.loads(line)
        try:
            folder = Path(job['folder'])
            if not loaded or loaded[0] != job['folder']:
                from studio_voice_model import Reader, Voice
                loaded = (job['folder'], Voice(folder) if job['engine'] == 'kokoro' else Reader(folder))
            cues = []
            if job['engine'] == 'kokoro':
                for part in job['parts']:
                    if 'read' in part:
                        part['sounds'] = studio_hindi.sounds(part['read']) if job['code'] == 'hi' else loaded[1].sounds(part['read'], job['code'])
                sound, _ = loaded[1].speak(job['parts'], job['voices'], job['manner'], cues=cues)
                rate = 24000
            else:
                sound, rate = _reader_parts(loaded[1], job)
            top = float(np.abs(sound).max())
            data = (sound / max(top, 1) * 32767).astype('<i2').tobytes()
            with wave.open(job['out'], 'wb') as w:
                w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate), w.writeframes(data)
            out = {'ok': True, 'phonemes': cues}
        except ImportError as exc:
            print(repr(exc), file=sys.stderr, flush=True)
            out = {'error': 'The voice package is missing on the server: pip install -r requirements-voice.txt'}
        except Exception as exc:
            print(repr(exc), file=sys.stderr, flush=True)
            out = {'error': 'This voice could not say that text. Check that the text is in the language of the voice.'}
        reply.write(json.dumps(out) + '\n')
        reply.flush()


if __name__ == '__main__' and sys.argv[1:] == ['speak']:
    _speak_worker()
