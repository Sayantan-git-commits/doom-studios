"""Music for videos: written by the Studio itself, or found among openly licensed tracks.

Written music belongs to nobody else. A mood, a length and a seed always give the same piece. The beat starts in the first second, never stops,
and only grows until a last bar that closes the piece.
"""
from __future__ import annotations

import html
import json
import re
import subprocess
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import numpy as np

import studio_video as video
from studio_video import VideoError

RATE = 44100
MAJOR, MINOR = [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10]
# bpm, root note, scale, chords (degrees of the scale), lead sound, drum pattern, brightness, pad level
MOODS: dict[str, tuple] = {
    'calm': (76, 57, MAJOR, [0, 5, 3, 4], 'bell', 'soft', 0.35, 1.0),
    'hopeful': (98, 60, MAJOR, [0, 4, 5, 3], 'pluck', 'straight', 0.6, 0.8),
    'upbeat': (118, 62, MAJOR, [0, 3, 5, 4], 'pluck', 'four', 0.8, 0.5),
    'corporate': (108, 60, MAJOR, [0, 4, 5, 3], 'mute', 'straight', 0.55, 0.6),
    'lofi': (80, 58, MINOR, [0, 3, 6, 2], 'keys', 'swing', 0.3, 0.8),
    'cinematic': (84, 50, MINOR, [0, 5, 2, 6], 'strings', 'big', 0.5, 1.2),
    'tense': (100, 52, MINOR, [0, 0, 5, 4], 'mute', 'big', 0.45, 0.7),
    'night drive': (104, 57, MINOR, [0, 5, 2, 6], 'saw', 'four', 0.7, 0.8),
    'techno': (126, 55, MINOR, [0, 0, 5, 6], 'saw', 'four', 0.85, 0.35),
    'festive': (112, 62, [0, 2, 4, 7, 9], [0, 3, 1, 0], 'sitar', 'dhol', 0.8, 0.5),
    'playful': (124, 65, MAJOR, [0, 5, 1, 4], 'mallet', 'straight', 0.7, 0.35),
    'ambient': (64, 53, MAJOR, [0, 2, 5, 3], 'bell', 'none', 0.3, 1.4),
}
# step positions in sixteenths: kick, snare, hat
DRUMS = {'none': ([], [], []), 'soft': ([0, 10], [8], [4, 12]), 'straight': ([0, 8, 10], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14]),
         'four': ([0, 4, 8, 12], [4, 12], [2, 6, 10, 14]), 'swing': ([0, 7, 10], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15]),
         'big': ([0, 6, 8], [12], [0, 4, 8, 12]), 'dhol': ([0, 3, 6, 8, 11], [4, 10, 12, 14], [2, 6, 7, 10, 14, 15])}
# overtones (level of harmonic 1, 2, 3 …) and how quickly the note dies away
LEADS = {'bell': ([1, 0, .5, 0, .28, 0, .12], 2.2), 'pluck': ([1, .5, .33, .2, .12, .08], 5), 'mute': ([1, .3, .4, .1, .15], 11),
         'keys': ([1, .45, .1, .18, .04], 2.6), 'strings': ([1, .6, .45, .3, .2, .15, .1], .5), 'saw': ([1, .5, .33, .25, .2, .16, .14, .12], 6),
         'sitar': ([1, .7, .8, .6, .55, .4, .35, .25, .2], 4), 'mallet': ([1, 0, 0, .45, 0, 0, 0, 0, .1], 8)}


def _note(midi: float, length: float, overtones: list[float], decay: float, attack: float = 0.004, detune: float = 0.0) -> np.ndarray:
    t = np.arange(int(length * RATE)) / RATE
    pitch = 440 * 2 ** ((midi - 69) / 12)
    out = np.zeros(len(t))
    for n, level in enumerate(overtones, 1):
        if level and pitch * n < 15000:
            out += level * np.exp(-t * decay * (0.6 + 0.4 * n)) * np.sin(2 * np.pi * pitch * n * (1 + detune) * t)
    return out * np.minimum(1, t / attack) * np.minimum(1, (length - t) / 0.03)


def compose(mood: str, seconds: float, seed: int = 1, bpm: float = 0) -> np.ndarray:
    """Stereo samples, (n, 2)."""
    tempo, root, scale, chords, lead, drums, bright, pad_level = MOODS[mood]
    rng = np.random.default_rng(seed * 1000 + list(MOODS).index(mood))
    bars = max(2, round(seconds * (bpm or tempo) / 240))
    bar = seconds / bars  # whole bars always, so the piece ends on time and not in the middle of a phrase
    step = bar / 16
    total = int(seconds * RATE)
    dry, wet = np.zeros((total, 2)), np.zeros((total, 2))

    def add(sound, at, level, pan=0.0, room=0.0):
        i = int(at * RATE)
        sound = sound[:max(0, total - i)]
        if len(sound):
            both = np.outer(sound * level, [np.sqrt((1 - pan) / 2), np.sqrt((1 + pan) / 2)])
            dry[i:i + len(sound)] += both
            wet[i:i + len(sound)] += both * room

    def pitch(degree):
        return root + 12 * (degree // len(scale)) + scale[degree % len(scale)]

    t = np.arange(int(0.34 * RATE)) / RATE
    kick = np.sin(2 * np.pi * (46 * t + 6.5 * (1 - np.exp(-t * 34)))) * np.exp(-t * 11)
    noise = rng.standard_normal(int(0.25 * RATE))
    t = np.arange(len(noise)) / RATE
    snare = (np.diff(noise, prepend=0) * 0.5 + np.sin(2 * np.pi * 190 * t) * 0.6) * np.exp(-t * 20)
    hat = np.diff(noise, n=2, prepend=[0, 0])[:int(0.06 * RATE)] * np.exp(-np.arange(int(0.06 * RATE)) / RATE * 70)
    dhol = np.sin(2 * np.pi * (170 * t + 3 * (1 - np.exp(-t * 40)))) * np.exp(-t * 15) + snare * 0.15
    tones, decay = LEADS[lead]
    seven = len(scale) == 7
    pattern = rng.choice([0, 2, 4, 5, 7, 9] if seven else [0, 1, 2, 3, 5, 6], 8)
    pattern[0] = 0
    plays = rng.random(16) < (0.45 + bright * 0.4)
    plays[[0, 6, 12]] = True
    kicks, snares, hats = DRUMS[drums]
    for b in range(bars):
        grown = b / max(1, bars - 1)
        last = b == bars - 1
        chord = 0 if last else chords[b % len(chords)]
        at = b * bar
        gain = 0.62 + 0.38 * grown
        for degree in (chord, chord + 2, chord + (4 if seven else 3)):
            for side in (-1, 1):
                add(_note(pitch(degree), bar * 1.25, [1, .4, .22, .12 * bright, .08 * bright], 0.25, bar * 0.18, side * 0.0022),
                    at, 0.05 * pad_level * gain, side * 0.7, 0.8)
        for s in ([0] if last else [0, 8] if drums in ('none', 'soft', 'big') else [0, 6, 8, 14]):
            add(_note(pitch(chord) - 24, bar if last else step * (7 if s in (0, 8) else 2), [1, .5, .2, .08], 1.6), at + s * step, 0.22 * gain)
        for s in range(0, 16, 1 if bright > 0.75 and grown > 0.45 else 2):
            if last and s:
                break
            if plays[s]:
                swing = step * 0.3 if drums == 'swing' and s % 4 == 2 else 0
                degree = chord + int(pattern[(s // 2 + (b % 2) * 3) % 8])
                add(_note(pitch(degree) + (12 if lead in ('bell', 'mallet') else 0), bar if last else 1.2, tones, decay), at + s * step + swing,
                    0.11 * gain * (1 if s % 4 == 0 else 0.7), 0.45 * np.sin(s * 1.7), 0.5)
        if last:
            add(kick, at, 0.8 * gain)
            break
        for s in kicks:
            add(dhol if drums == 'dhol' and s % 8 else kick, at + s * step, 0.55 * gain + 0.15 * grown)
        for s in snares:
            if grown > 0.12 or bars < 6:
                add(snare, at + s * step, 0.16 * gain, 0.08, 0.35)
        for s in hats:
            if grown > 0.28 or bars < 6:
                add(hat, at + s * step, (0.05 + 0.05 * bright) * gain, 0.3 * (-1) ** s, 0.1)
    from scipy.signal import fftconvolve
    tail = np.arange(int(1.6 * RATE)) / RATE
    room = rng.standard_normal((len(tail), 2)) * np.exp(-tail * 4.2)[:, None]
    room /= np.sqrt((room ** 2).sum(axis=0))
    mix = dry + 0.5 * fftconvolve(wet, room, axes=0)[:total]
    end = int(min(1.2, bar * 0.6) * RATE)
    mix[-end:] *= np.linspace(1, 0, end)[:, None] ** 1.5
    return np.tanh(mix / (np.percentile(np.abs(mix), 99.7) + 1e-9) * 0.9)


def encode(sound: np.ndarray, rate: int, name: str, owner: str, **more: Any) -> dict[str, Any]:
    """Save samples as a new sound in the library."""
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    media_id = uuid.uuid4().hex + '.m4a'
    out = video.MEDIA_DIR / media_id
    done = subprocess.run([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-f', 'f32le', '-ar', str(rate), '-ac', '2', '-i', '-',
                           '-ar', '48000', '-c:a', 'aac', '-b:a', '224k', str(out)], input=sound.astype('<f4').tobytes(), capture_output=True, timeout=300)
    if done.returncode:
        out.unlink(missing_ok=True)
        raise VideoError('The sound could not be saved.')
    return video.keep(out, media_id, name, owner, **more)


def make(body: dict[str, Any], owner: str = '') -> dict[str, Any]:
    """{mood, seconds 4..180, seed, bpm} → a new track in the media library."""
    mood = body.get('mood') or 'hopeful'
    if not isinstance(mood, str) or mood not in MOODS:
        raise VideoError('Unknown mood. Choose one of: ' + ', '.join(MOODS) + '.')
    seconds = video._num(body.get('seconds'), 4, 180, 30, 'Length')
    seed = int(video._num(body.get('seed'), 1, 9999, 1, 'Version'))
    bpm = video._num(body['bpm'], 50, 180, 100, 'Tempo') if body.get('bpm') else 0
    return encode(compose(mood, seconds, seed, bpm), RATE, f'{mood.capitalize()} {seed} ({seconds:g}s).m4a', owner, made='music')


# ---------------------------------------------------------------- finding music
# Openverse lists openly licensed sound. Only licences that allow commercial videos without sharing the video
# under the same licence are asked for: CC0, public domain and CC BY (which needs the credit kept below).
SEARCH = 'https://api.openverse.org/v1/audio/'
LICENCES = ('cc0', 'pdm', 'by')
HOSTS = ('jamendo.com', 'freesound.org', 'wikimedia.org')
MAX_TRACK = 80 * 1024 * 1024
ALSO = {  # people ask for a feeling; the catalogue is filed by genre
    'festive': 'celebration festival world', 'diwali': 'indian india festival', 'indian': 'india sitar tabla', 'desi': 'indian india', 'happy': 'upbeat cheerful joyful',
    'calm': 'ambient relaxing peaceful', 'sad': 'melancholy emotional', 'epic': 'cinematic trailer orchestral', 'corporate': 'business motivational inspiring',
    'motivational': 'inspiring uplifting', 'tech': 'electronic technology', 'lofi': 'chillhop chillout', 'dance': 'edm house', 'suspense': 'tension dark', 'romantic': 'love piano'}
_near: dict[str, dict[str, Any]] = {}


def _get(url: str) -> dict[str, Any]:
    ask = urllib.request.Request(url, headers={'User-Agent': 'studio'})
    try:
        with urllib.request.urlopen(ask, timeout=20) as answer:
            return json.loads(answer.read(5_000_000))
    except urllib.error.HTTPError as exc:
        raise VideoError('That track was not found.' if exc.code == 404 else 'The music catalogue is busy. Try again in a minute.') from exc
    except (OSError, ValueError) as exc:
        raise VideoError('The music catalogue cannot be reached. Check the internet connection.') from exc


def _track(r: dict[str, Any]) -> dict[str, Any] | None:
    if r.get('license') not in LICENCES or not r.get('url') or not re.fullmatch(r'[0-9a-f-]{36}', str(r.get('id'))):
        return None
    tags = [t['name'] for t in r.get('tags') or [] if isinstance(t, dict) and t.get('name')]
    title = html.unescape(r.get('title') or 'Untitled')
    licence = {'cc0': 'CC0', 'pdm': 'Public domain'}.get(r['license'], f"CC BY {r.get('license_version') or ''}".strip())
    return {'id': r['id'], 'title': title, 'artist': r.get('creator') or 'Unknown', 'seconds': round((r.get('duration') or 0) / 1000, 1), 'licence': licence,
            'needsCredit': r['license'] == 'by', 'credit': f"\"{title}\" by {r.get('creator') or 'Unknown'} ({licence})", 'genres': (r.get('genres') or [])[:4], 'tags': tags[:8],
            'page': r.get('foreign_landing_url') or '', 'listen': r['url'], 'from': r.get('provider') or ''}


def search(query: Any, owner: str = '', sounds: bool = False) -> dict[str, Any]:
    """Music that fits some words: first what is in the library already, then openly licensed music. sounds: look for sound effects instead."""
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 100:
        raise VideoError('Describe the music in a few words.')
    words = re.findall(r'\w{2,}', query.lower())[:8]
    more = [w for k in words for w in ALSO.get(k, '').split()]
    mine = [m for m in video.list_media(owner) if m['kind'] == 'audio' and not m.get('voice') and any(w in m['name'].lower() for w in words)]

    def ask(q: str, music: bool) -> list[dict[str, Any]]:
        found = _get(SEARCH + '?' + urllib.parse.urlencode({'q': q, 'license': ','.join(LICENCES), 'page_size': 20, **({'category': 'music'} if music else {})}))
        return [t for r in found.get('results') or [] if r.get('category') != 'pronunciation' and (t := _track(r)) and (sounds or t['seconds'] >= 5)]
    found = {t['id']: t for t in ask(' '.join(words), not sounds)}
    if len(found) < 8:  # the catalogue wants every word to match, so ask for the words one by one too
        asks = [(w, not sounds) for w in dict.fromkeys(words + more)][:6] + ([] if sounds else [(w, False) for w in words[:2]])
        with ThreadPoolExecutor(4) as pool:
            for tracks in pool.map(lambda q: ask(*q), asks):
                for t in tracks:
                    found.setdefault(t['id'], t)

    def fits(t: dict[str, Any]) -> float:
        said = ' '.join([t['title'], *t['tags'], *t['genres']]).lower()
        return sum(w in said for w in words) + 0.4 * sum(w in said for w in more)
    tracks = sorted(found.values(), key=fits, reverse=True)[:24]
    if len(_near) > 500:
        _near.clear()
    _near.update({t['id']: t for t in tracks})
    return {'library': mine[:12], 'tracks': tracks, 'source': 'Openverse'}


def _allowed(url: str) -> bool:
    at = urllib.parse.urlparse(url)
    return at.scheme == 'https' and any((at.hostname or '') == h or (at.hostname or '').endswith('.' + h) for h in HOSTS)


class _SameShops(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _allowed(newurl):
            raise VideoError('This track is kept on a site the Studio does not know, so it was not fetched.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def take(track_id: Any, owner: str = '') -> dict[str, Any]:
    """Put a found track in the media library, with its credit. A track that is already there is not fetched twice."""
    if not re.fullmatch(r'[0-9a-f-]{36}', str(track_id)):
        raise VideoError('Choose a track from the search results.')
    for m in video.list_media(owner):
        if m.get('track') == track_id:
            return m
    track = _near.get(track_id) or _track(_get(SEARCH + track_id + '/'))
    if not track or not _allowed(track['listen']):
        raise VideoError('This track cannot be used: its licence or its site is not on the Studio list.')
    video.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    media_id = uuid.uuid4().hex + '.mp3'
    out, raw = video.MEDIA_DIR / media_id, video.MEDIA_DIR / f'{uuid.uuid4().hex}.part'
    try:
        size = 0
        try:
            with urllib.request.build_opener(_SameShops).open(urllib.request.Request(track['listen'], headers={'User-Agent': 'studio'}), timeout=60) as src, raw.open('wb') as f:
                while chunk := src.read(1 << 17):
                    size += len(chunk)
                    if size > MAX_TRACK:
                        raise VideoError('This track is too large.')
                    f.write(chunk)
        except OSError as exc:
            raise VideoError('The track could not be fetched. Try another one.') from exc
        # written anew: whatever came in, only plain sound goes into the library
        if not video._run_quiet([video.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-protocol_whitelist', 'file,pipe', '-i', str(raw), '-vn', '-map', '0:a:0',
                                 '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '256k', str(out)], 300):
            raise VideoError('This track is not a sound file the Studio can read.')
        return video.keep(out, media_id, f"{track['title'][:70]}.mp3", owner, track=track_id, credit=track['credit'], needsCredit=track['needsCredit'], page=track['page'])
    except Exception:
        out.unlink(missing_ok=True)
        raise
    finally:
        raw.unlink(missing_ok=True)
