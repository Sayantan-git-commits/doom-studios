"""Kokoro with its delivery in our hands.

The model works out three things before it makes any sound: how long each sound lasts, the melody (pitch) and the strength.
Here the model file is opened in two halves, in memory, and those three are changed between the halves. So a feeling is
spoken by the model itself; nothing is stretched or filtered afterwards.

Runs only in the speaking process (studio_voice.py speak).
"""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any, Iterator

import numpy as np

RATE = 24000
FRAME = 600  # samples of one step of length; melody and strength have two values per step
MARKS = ',.!?;:…—'
VOWELS = 'aeiouæɐɑɒɔəɚɛɜɪʊʌᵻAIOQWY'

# ---------------------------------------------------------------- the model file (protobuf, read by hand so that no extra package is needed)


def _varint(b, i: int) -> tuple[int, int]:
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 127) << s
        s += 7
        if c < 128:
            return r, i


def _fields(b) -> Iterator[tuple[int, int, Any, int, int]]:
    """(field, kind, value, where it starts, where it ends)"""
    i = 0
    while i < len(b):
        at = i
        key, i = _varint(b, i)
        kind = key & 7
        if kind == 2:
            n, i = _varint(b, i)
            v = b[i:i + n]
            i += n
        elif kind == 0:
            v, i = _varint(b, i)
        else:
            n = 4 if kind == 5 else 8
            v = b[i:i + n]
            i += n
        yield key >> 3, kind, v, at, i


def _int(n: int) -> bytes:
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    return bytes(out + bytes([n]))


def _put(field: int, value: bytes | int) -> bytes:
    return _int(field << 3) + _int(value) if isinstance(value, int) else _int(field << 3 | 2) + _int(len(value)) + bytes(value)


def _tensor(name: str, kind: int, dims: list[str | int]) -> bytes:
    shape = b''.join(_put(1, _put(2, d.encode()) if isinstance(d, str) else _put(1, d)) for d in dims)
    return _put(1, name.encode()) + _put(2, _put(1, _put(1, kind) + _put(2, shape)))


F0, STRENGTH = '/encoder/F0_proj/Conv_output_0', '/encoder/N_proj/Conv_output_0'
F0_Q, STRENGTH_Q = '/decoder/decoder/Unsqueeze_output_0_QuantizeInput_quantized', '/decoder/decoder/Unsqueeze_1_output_0_QuantizeInput_quantized'
F0_REAL, SOUNDS = '/decoder/decoder/Unsqueeze_output_0', '/encoder/MatMul_1_output_0_/decoder/decoder/asr_res/asr_res.0/Conv_QuantizeLinear'
LENGTHS = '/encoder/Cast_output_0'
FLOAT, BYTE, LONG = 1, 2, 7


def halves(raw: bytes) -> tuple[bytes, bytes, dict[str, tuple[float, int]]]:
    """(text → lengths, melody, strength), (those → sound), and the scale of the two curves."""
    raw = memoryview(raw)
    head, graph = [], None
    for f, _, v, a, b in _fields(raw):
        if f == 7:
            graph = v
        else:
            head.append(bytes(raw[a:b]))
    nodes, weights, scales = [], {}, {}
    for f, _, v, a, b in _fields(graph):
        if f == 1:
            names: dict[int, list[str]] = {1: [], 2: []}
            for g, _, x, *_ in _fields(v):
                if g in names:
                    names[g].append(bytes(x).decode())
            nodes.append((names[1], names[2], graph[a:b]))
        elif f == 5:
            parts = {g: x for g, _, x, *_ in _fields(v)}
            name = bytes(parts[8]).decode()
            weights[name] = graph[a:b]
            if name in (F0 + '_scale', STRENGTH + '_scale'):
                scales[name] = float(np.frombuffer(parts.get(9) or parts[4], '<f4')[0])
            elif name in (F0 + '_zero_point', '/encoder/bert_encoder/MatMul_output_0_zero_point'):
                scales[name] = (bytes(parts.get(9) or parts[5]))[0]

    def half(inputs: list[bytes], given: set[str], outputs: list[bytes], wanted: list[str]) -> bytes:
        need, keep = set(wanted), []
        for ins, outs, data in reversed(nodes):
            made = [o for o in outs if o in need and o not in given]
            if made:
                keep.append(data)
                need.update(i for i in ins if i)
        body = b''.join(bytes(d) for d in reversed(keep)) + _put(2, b'half') + b''.join(bytes(d) for n, d in weights.items() if n in need)
        return b''.join(head) + _put(7, body + b''.join(_put(11, i) for i in inputs) + b''.join(_put(12, o) for o in outputs))

    style = _tensor('style', FLOAT, [1, 256])
    first = half([_tensor('tokens', LONG, [1, 'n']), style, _tensor('speed', FLOAT, ['n'])], {'tokens', 'style', 'speed'},
                 [_tensor(LENGTHS, LONG, [1, 'n']), _tensor(F0_Q, BYTE, [1, 1, 'f']), _tensor(STRENGTH_Q, BYTE, [1, 1, 'f']), _tensor(SOUNDS, BYTE, [1, 512, 't'])],
                 [LENGTHS, F0_Q, STRENGTH_Q, SOUNDS])
    second = half([style, _tensor(F0_REAL, FLOAT, [1, 1, 'f']), _tensor(F0_Q, BYTE, [1, 1, 'f']), _tensor(STRENGTH_Q, BYTE, [1, 1, 'f']), _tensor(SOUNDS, BYTE, [1, 512, 't'])],
                  {'style', F0_REAL, F0_Q, STRENGTH_Q, SOUNDS}, [_tensor('audio', FLOAT, ['s'])], ['audio'])
    return first, second, {'f0': (scales[F0 + '_scale'], scales[F0 + '_zero_point']),
                           'strength': (scales[STRENGTH + '_scale'], scales['/encoder/bert_encoder/MatMul_output_0_zero_point'])}


# ---------------------------------------------------------------- speaking
_speller = False


def spell(text: str, language: str) -> str:
    """Sounds of a text, from the speech library that kokoro-onnx brings along."""
    global _speller
    if not _speller:
        from kokoro_onnx.tokenizer import Tokenizer
        Tokenizer()  # tells phonemizer where that library is
        _speller = True
    import phonemizer
    return phonemizer.phonemize(text, language, preserve_punctuation=True, with_stress=True, language_switch='remove-flags').strip()


class Reader:
    """The voice packs with many readers (Piper models), run directly. Speed, pitch, melody, volume and pauses can be changed."""

    def __init__(self, folder: Path) -> None:
        import onnxruntime as ort
        model = next(folder.glob('*.onnx'))
        self.about = json.loads(model.with_name(model.name + '.json').read_text(encoding='utf-8'))
        self.run = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])
        self.rate = self.about['audio']['sample_rate']

    def say(self, text: str, reader: int, how: dict[str, float]) -> list[np.ndarray]:
        out, ids = [], self.about['phoneme_id_map']
        for line in re.findall(r'[^.!?।…]+[.!?।…]*', text):
            sounds = unicodedata.normalize('NFD', spell(line.replace('।', '.'), self.about['espeak']['voice']))
            row = [i for c in ['^', *sounds] if c in ids for i in (*ids[c], *ids['_'])] + ids['$']
            if len(row) < 8:
                continue
            base = self.about['inference']
            got = self.run.run(None, {'input': np.array([row], np.int64), 'input_lengths': np.array([len(row)], np.int64), 'sid': np.array([reader], np.int64),
                                      'scales': np.array([min(1, base['noise_scale'] * (.7 + .3 * how['melody'])), base['length_scale'] / how['speed'], min(1.2, base['noise_w'] * how['melody'])], np.float32)})[0].reshape(-1)
            out.append(got / max(float(np.abs(got).max()), 1e-6) * .9)
        return out


def _smooth(x: np.ndarray, n: int) -> np.ndarray:
    """Controls glide from one feeling into the next."""
    if n < 2 or len(x) < 2:
        return x
    w = np.hanning(n + 2)[1:-1]
    pad = np.pad(x, n, mode='edge')
    return np.convolve(pad, w / w.sum(), mode='same')[n:-n]


class Voice:
    def __init__(self, folder: Path) -> None:
        import onnxruntime as ort
        from kokoro_onnx.tokenizer import Tokenizer
        first, second, self.scale = halves((folder / 'kokoro.onnx').read_bytes())
        self.first, self.second = (ort.InferenceSession(m, providers=['CPUExecutionProvider']) for m in (first, second))
        self.styles = np.load(folder / 'voices.bin')
        self.tokenizer = Tokenizer()

    def style(self, voices: dict[str, float]) -> np.ndarray:
        total = sum(voices.values())
        return sum(self.styles[name] * (w / total) for name, w in voices.items())

    def sounds(self, text: str, code: str) -> str:
        return self.tokenizer.phonemize(text, code)  # keeps only sounds the model knows

    def speak(self, parts: list[dict[str, Any]], voices: dict[str, float], manner: dict[str, float] | None = None,
              *, cues: list[dict[str, Any]] | None = None) -> tuple[np.ndarray, list[list[Any]]]:
        """parts: [{sounds, how}, {pause}]. voices: whose voice it is; manner: whose way of speaking, when that is somebody else.
        Gives the sound and [[start, end, part number]]."""
        vocab = self.tokenizer.vocab
        look, way = self.style(voices), self.style(manner or voices)
        runs: list[list[tuple[int, dict, int]]] = [[]]  # sounds that are made in one go
        waits: list[float] = []
        for n, part in enumerate(parts):
            if 'pause' in part:
                waits.append(part['pause'])
                runs.append([])
                continue
            run = runs[-1]
            if run:
                run.append((vocab[' '], part['how'], n))
            for c in part['sounds']:
                if c not in vocab:
                    continue
                runs[-1].append((vocab[c], part['how'], n))
                size = len(runs[-1])
                if size > 280 and c in '.!?' or size > 380 and c in MARKS or size > 440 and c == ' ' or size > 500:
                    waits.append(0)
                    runs.append([])
        waits.append(0)
        out, marks, at = [], [], 0
        for run, wait in zip(runs, waits):
            if any(True for t, _, _ in run if t != vocab[' ']):
                sound, when = self._run(run, look, way, cues=cues, offset=at)
                marks += [[round((at + a) / RATE, 3), round((at + b) / RATE, 3), n] for a, b, n in when]
                out.append(sound)
                at += len(sound)
            if wait:
                out.append(np.zeros(int(wait * RATE), np.float32))
                at += len(out[-1])
        if not marks:
            raise ValueError('no sound')
        return np.concatenate(out), marks

    def _run(self, run: list[tuple[int, dict, int]], look: np.ndarray, way: np.ndarray,
             *, cues: list[dict[str, Any]] | None = None, offset: int = 0) -> tuple[np.ndarray, list[tuple[int, int, int]]]:
        names = {v: k for k, v in self.tokenizer.vocab.items()}
        letters = [''] + [names[t] for t, _, _ in run] + ['']
        hows = [run[0][1]] + [h for _, h, _ in run] + [run[-1][1]]
        tokens = np.array([[0, *(t for t, _, _ in run), 0]], np.int64)
        curve = {k: np.array([h[k] for h in hows], np.float32) for k in hows[0]}
        # --- lengths
        stressed = np.zeros(len(letters), np.float32)
        on = False
        for i, c in enumerate(letters):
            if c == 'ˈ':
                on = True
            elif c in (' ', '') or c in MARKS:
                on = False
            elif on and c in VOWELS:
                stressed[i] = 1
                if letters[i + 1] == 'ː':
                    stressed[i + 1] = 1
                on = False
        long = np.array([c == 'ː' or bool(c) and c in VOWELS and letters[min(i + 1, len(letters) - 1)] == 'ː' for i, c in enumerate(letters)], np.float32)
        quiet = np.array([c in MARKS and c != '' for c in letters], np.float32)
        speed = curve['speed'].copy()
        speed /= 1 + stressed * .22 * (curve['stress'] - 1)
        speed /= 1 + long * .45 * curve['drawl']
        speed = np.where(quiet > 0, speed / curve['pauses'], speed).clip(.2, 4)
        pick = min(len(run), 509)
        lengths, f0, strength, sounds = self.first.run([LENGTHS, F0_Q, STRENGTH_Q, SOUNDS], {'tokens': tokens, 'style': way[pick].reshape(1, 256).astype(np.float32), 'speed': speed.astype(np.float32)})
        lengths = lengths.reshape(-1)
        # --- melody and strength, two values for each step
        each = np.repeat(np.arange(len(letters)), lengths * 2)[:f0.shape[2]]
        (fs, fz), (ns, nz) = self.scale['f0'], self.scale['strength']
        hz = (f0.reshape(-1).astype(np.float32) - fz) * fs
        force = (strength.reshape(-1).astype(np.float32) - nz) * ns
        c = {k: _smooth(v[each], 17) for k, v in curve.items()}
        voiced = hz > 45
        if voiced.any():
            tone = np.log2(np.where(voiced, hz, 1)) * 12
            middle = float(np.median(tone[voiced]))
            # the last part of every sentence goes up or down
            end = np.zeros(len(each), np.float32)
            stops = [i for i, x in enumerate(letters) if x and x in '.!?…'] or [len(letters) - 1]
            for s in stops:
                last = int(np.searchsorted(each, s))
                first = max(0, last - 48)
                if last > first:
                    end[first:last] = np.maximum(end[first:last], np.linspace(0, 1, last - first) ** 1.6)
            t = np.arange(len(each)) / 80
            swing = np.sin(2 * np.pi * 5.6 * t + 1.3 * np.sin(2 * np.pi * .9 * t)) * c['shake'] * 1.3
            up = _smooth(stressed[each], 9) * 1.5 * (c['stress'] - 1)
            away = tone - middle
            tone = middle + away * c['melody'] + c['pitch'] + end * c['ending'] + swing + up
            hz = np.where(voiced, 2 ** (np.clip(tone, middle - 16, middle + 18) / 12), hz).clip(None, 500)
        force = force + c['energy'] * 1.1 + _smooth(stressed[each], 9) * .5 * (c['stress'] - 1)
        as_bytes = lambda x, s, z: np.clip(np.round(x / s) + z, 0, 255).astype(np.uint8).reshape(1, 1, -1)  # noqa: E731
        shape = {'style': look[pick].reshape(1, 256).astype(np.float32), STRENGTH_Q: as_bytes(force, ns, nz), SOUNDS: sounds}

        def make(melody: np.ndarray) -> np.ndarray:
            return self.second.run(['audio'], {**shape, F0_REAL: melody.reshape(1, 1, -1).astype(np.float32), F0_Q: as_bytes(melody, fs, fz)})[0].reshape(-1)

        breath = np.repeat(c['breath'], FRAME // 2)
        sound = make(hz) if breath.min() < .98 else None
        if breath.max() > .02:  # the same words without any tone are a whisper; breathiness is some of it mixed in
            air = make(np.zeros_like(hz))
            n = min(len(air), len(breath))
            b = breath[:n]
            if sound is None:
                sound = air
            else:
                loud = np.sqrt(np.mean(sound ** 2) / max(np.mean(air ** 2), 1e-9))
                sound = sound[:n] * np.cos(b * np.pi / 2) + air[:n] * np.sin(b * np.pi / 2) * min(loud, 3) * .7
        gain = np.repeat(10 ** ((c['volume'] + c['shake'] * 1.5 * np.sin(2 * np.pi * 5.1 * np.arange(len(each)) / 80)) / 20), FRAME // 2)
        n = min(len(gain), len(sound))
        sound = (sound[:n] * gain[:n]).astype(np.float32)
        # --- quiet edges off, a soft start and end
        edge = np.concatenate([[0], np.cumsum(lengths)]) * FRAME
        a, b = max(0, int(edge[1]) - 1200), min(n, int(edge[-2]) + 2400)
        sound = sound[a:b]
        ramp = min(240, len(sound) // 2)
        if ramp:
            sound[:ramp] *= np.linspace(0, 1, ramp)
            sound[-ramp:] *= np.linspace(1, 0, ramp)
        when: list[tuple[int, int, int]] = []
        for i, (_, _, part) in enumerate(run, 1):
            s, e = int(edge[i]) - a, int(edge[i + 1]) - a
            # Derive times from the exact trimmed sample indices, including earlier runs and pauses.
            if cues is not None and min(e, len(sound)) > max(s, 0):
                cues.append({'phone': letters[i], 'start': round((offset + max(0, s)) / RATE, 5),
                             'end': round((offset + min(len(sound), e)) / RATE, 5), 'part': part})
            if when and when[-1][2] == part:
                when[-1] = (when[-1][0], e, part)
            else:
                when.append((s, e, part))
        return sound, when


if __name__ == '__main__':
    import sys
    v = Voice(Path(sys.argv[1]))
    print(json.dumps(v.scale))
