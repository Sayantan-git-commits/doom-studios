"""Sound effects of a clip: a list of effects, checked and written as ffmpeg filters. Used by studio_video when it mixes an export.

An effect is {"type": "delay", "params": {"time": 250}, "auto": {"gain": [[second, value], ...]}}: the names and ranges of data-fx-chain in HTML films.
"""
from __future__ import annotations

import functools
import math
import subprocess
from typing import Any

FREQ, Q, GAIN, MIX = (20, 20000, 1000), (0.1, 20, 1), (-40, 40, 0), (0, 1, 1)
# setting: (lowest, highest, usual)
EFFECTS: dict[str, dict[str, tuple[float, float, float]]] = {
    'gain': {'gain': (-60, 12, 0)},
    'highpass': {'frequency': (20, 20000, 300), 'q': (0.1, 20, 0.707), 'poles': (1, 2, 2)},
    'lowpass': {'frequency': (100, 20000, 8000), 'q': (0.1, 20, 0.707), 'poles': (1, 2, 2)},
    'peaking': {'frequency': FREQ, 'q': Q, 'gain': GAIN},
    'lowshelf': {'frequency': (20, 2000, 200), 'gain': GAIN},
    'highshelf': {'frequency': (500, 20000, 4000), 'gain': GAIN},
    'compressor': {'threshold': (-60, 0, -24), 'ratio': (1, 20, 4), 'attack': (0.01, 2000, 20), 'release': (0.01, 9000, 250), 'knee': (1, 8, 2.83), 'makeup': (0, 36, 0), 'mix': MIX},
    'limiter': {'limit': (-24, 0, -1), 'attack': (0.1, 80, 5), 'release': (1, 8000, 50), 'level_out': (-24, 24, 0)},
    'truepeak': {'ceiling': (-24, 0, -1), 'lookahead': (0.5, 10, 3), 'release': (10, 2000, 80)},
    'gate': {'threshold': (-80, 0, -35), 'range': (-80, 0, -24), 'ratio': (1, 20, 10), 'attack': (0.01, 9000, 1), 'release': (0.01, 9000, 100), 'knee': (1, 8, 2.83)},
    'saturate': {'threshold': (-40, 0, -6), 'output': (-24, 24, 0), 'oversample': (1, 8, 4)},
    'bitcrush': {'bits': (1, 32, 8), 'samples': (1, 250, 1), 'mix': MIX},
    'pitchshift': {'semitones': (-12, 12, 0), 'mix': MIX},
    'delay': {'time': (1, 5000, 250), 'feedback': (0.01, 0.95, 0.35), 'mix': (0, 1, 0.4)},
    'chorus': {'delay': (1, 100, 7), 'depth': (0, 10, 2), 'speed': (0.01, 10, 1), 'mix': (0, 1, 0.5)},
    'phaser': {'in_gain': (0, 1, 0.4), 'out_gain': (0, 2, 0.74), 'delay': (0.1, 5, 3), 'decay': (0, 0.99, 0.4), 'speed': (0.1, 2, 0.5)},
    'reverb': {'size': (0.05, 1, 0.7), 'damping': (0, 1, 0.5), 'wet': (0, 1, 0.35), 'dry': (0, 1, 0.7)},
}
# What can follow a curve: the setting, and the filter option that takes it while the sound plays.
MOVES = {'gain': {'gain': ''}, **{t: {'frequency': 'f', 'q': 'w', 'gain': 'g'} for t in ('highpass', 'lowpass', 'peaking', 'lowshelf', 'highshelf')}}
CURVES = {'tanh', 'atan', 'cubic', 'exp', 'alg', 'quintic', 'sin', 'erf', 'hard'}
RATE = 48000


def _n(v: Any, lo: float, hi: float, usual: float) -> float:
    try:
        v = float(v)
    except (TypeError, ValueError):
        return usual
    return min(hi, max(lo, v)) if math.isfinite(v) else usual


def clean(raw: Any) -> list[dict[str, Any]]:
    """Known effects with every number in its range; anything else is dropped. Nothing of the text given reaches ffmpeg."""
    out = []
    for e in (raw if isinstance(raw, list) else [])[:64]:
        if not isinstance(e, dict) or e.get('type') not in EFFECTS or e.get('enabled') is False:
            continue
        given = e.get('params') if isinstance(e.get('params'), dict) else {}
        p: dict[str, Any] = {k: _n(given.get(k), *r) for k, r in EFFECTS[e['type']].items()}
        if e['type'] == 'saturate':
            p['type'] = given.get('type') if given.get('type') in CURVES else 'tanh'
        auto = {}
        for k, points in (e.get('auto') if isinstance(e.get('auto'), dict) else {}).items():
            if k in MOVES.get(e['type'], {}) and k in p and isinstance(points, list):
                lo, hi, usual = EFFECTS[e['type']][k]
                line = sorted([_n(q[0], 0, 3600, 0), _n(q[1], lo, hi, usual)] for q in points[:512] if isinstance(q, (list, tuple)) and len(q) > 1)
                if line:
                    auto[k] = line
        out.append({'type': e['type'], 'params': p, **({'auto': auto} if auto else {})})
    return out


def line(points: list, f=lambda v: f'{v:.6g}', wrap: str = '{}') -> str:
    """A curve of straight pieces as an ffmpeg expression of t."""
    terms = [f'lt(t,{points[0][0]:.3f})*{wrap.format(f(points[0][1]))}', f'gte(t,{points[-1][0]:.3f})*{wrap.format(f(points[-1][1]))}']
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t1 - t0 > 0.001:
            terms.append(f'gte(t,{t0:.3f})*lt(t,{t1:.3f})*' + wrap.format(f'({f(v0)}+({f(v1 - v0)})*(t-{t0:.3f})/{t1 - t0:.3f})'))
    return '+'.join(terms)


def _at(points: list, t: float) -> float:
    if t <= points[0][0]:
        return points[0][1]
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t < t1:
            return v0 + (v1 - v0) * (t - t0) / max(1e-6, t1 - t0)
    return points[-1][1]


@functools.lru_cache(maxsize=4)
def _plain_room(ffmpeg: str) -> str:
    """How this ffmpeg is told to take a room's echo as it is: newer ones have another name for it."""
    said = subprocess.run([ffmpeg, '-hide_banner', '-h', 'filter=afir'], capture_output=True, text=True, timeout=20).stdout
    return 'irnorm=-1' if 'irnorm' in said else 'gtype=none'


def tail(fx: list[dict[str, Any]]) -> float:
    """Seconds that echo goes on after the sound itself has ended."""
    more = 0.0
    for e in fx:
        p = e['params']
        if e['type'] == 'delay' and p['mix'] > 0:
            more += p['time'] / 1000 * _taps(p)
        elif e['type'] == 'reverb' and p['wet'] > 0:
            more += _room(p)
    return min(30.0, more)


_room = lambda p: 0.6 + p['size'] * 2.6
_taps = lambda p: max(1, min(140, math.ceil(math.log(0.001) / math.log(p['feedback']))))


def write(graph: list[str], parts: list[str], fx: list[dict[str, Any]], seconds: float, label: str, ffmpeg: str) -> list[str]:
    """Put the effects after the filters in parts. Effects that need two ways close that line in graph and begin a new one; the open line is given back."""
    dB = lambda v: f'{10 ** (v / 20):.6f}'
    more = tail(fx)
    if more:
        parts.append(f'apad=pad_dur={more:.3f}')
    for n, e in enumerate(fx):
        kind, p, auto, me = e['type'], e['params'], e.get('auto') or {}, f'{label}e{n}'
        if kind == 'gain':
            parts.append(f"volume='{line(auto['gain'], wrap='pow(10,{}/20)')}':eval=frame" if 'gain' in auto else f"volume={dB(p['gain'])}")
        elif kind in ('highpass', 'lowpass', 'peaking', 'lowshelf', 'highshelf'):
            now = {**p, **{k: l[0][1] for k, l in auto.items()}}
            name = 'equalizer' if kind == 'peaking' else kind
            says = [f"f={now['frequency']:.2f}"] + ([f"t=q:w={now['q']:.4f}"] if 'q' in p else []) + ([f"g={now['gain']:.3f}"] if 'gain' in p else []) + ([f"p={int(p['poles'])}"] if 'poles' in p else [])
            if auto:  # the filter is told a new value twenty times a second
                last = min(seconds, max(l[-1][0] for l in auto.values()))
                steps, was = [], None
                for i in range(int(last * 20) + 2):
                    t = min(i / 20, last)
                    now = {k: round(_at(l, t), 3) for k, l in auto.items()}
                    if now != was:
                        steps.append(f'{t:.3f} ' + ', '.join(f'{name}@{me} {MOVES[kind][k]} {v}' for k, v in now.items()))
                    was = now
                parts.append(f"asendcmd=c='{'; '.join(steps)}'")
            parts.append(f'{name}@{me}=' + ':'.join(says))
        elif kind == 'compressor':
            parts.append(f"acompressor=threshold={dB(p['threshold'])}:ratio={p['ratio']:.3f}:attack={p['attack']:.3f}:release={p['release']:.3f}:knee={p['knee']:.3f}:makeup={dB(p['makeup'])}:mix={p['mix']:.3f}")
        elif kind == 'limiter':
            parts.append(f"alimiter=limit={dB(p['limit'])}:attack={p['attack']:.3f}:release={p['release']:.3f}:level_out={dB(p['level_out'])}:level=0")
        elif kind == 'truepeak':
            parts.append(f"aresample={RATE * 4},alimiter=limit={dB(p['ceiling'])}:attack={p['lookahead']:.3f}:release={p['release']:.3f}:level=0,aresample={RATE}")
        elif kind == 'gate':
            parts.append(f"agate=threshold={dB(p['threshold'])}:range={dB(p['range'])}:ratio={p['ratio']:.3f}:attack={p['attack']:.3f}:release={p['release']:.3f}:knee={p['knee']:.3f}")
        elif kind == 'saturate':
            parts.append(f"asoftclip=type={p['type']}:threshold={dB(p['threshold'])}:output={dB(p['output'])}:oversample={int(p['oversample'])}")
        elif kind == 'bitcrush':
            parts.append(f"acrusher=bits={p['bits']:.2f}:samples={p['samples']:.0f}:mix={p['mix']:.3f}:aa=0")
        elif kind == 'delay' and p['mix'] > 0:
            taps = range(_taps(p))
            parts.append(f"aecho=in_gain={1 - p['mix']:.4f}:out_gain=1:delays={'|'.join(format(p['time'] * (i + 1), '.3f') for i in taps)}:decays={'|'.join(format(max(1e-6, p['mix'] * p['feedback'] ** i), '.6f') for i in taps)}")
        elif kind == 'chorus' and p['mix'] > 0:
            parts.append(f"chorus=in_gain={1 - p['mix']:.4f}:out_gain=1:delays={p['delay']:.2f}:decays={p['mix']:.4f}:speeds={p['speed']:.3f}:depths={p['depth']:.2f}")
        elif kind == 'phaser':
            parts.append(f"aphaser=in_gain={p['in_gain']:.3f}:out_gain={p['out_gain']:.3f}:delay={p['delay']:.2f}:decay={p['decay']:.3f}:speed={p['speed']:.3f}")
        elif kind == 'pitchshift' and p['semitones'] and p['mix'] > 0:
            r = 2 ** (p['semitones'] / 12)
            graph.append(','.join(parts) + f',asplit[{me}d][{me}w]')
            graph.append(f'[{me}w]asetrate={RATE * r:.0f},aresample={RATE},atempo={1 / r:.6f}[{me}s]')
            parts = [f"[{me}d][{me}s]amix=inputs=2:normalize=0:weights='{1 - p['mix']:.4f} {p['mix']:.4f}'"]
        elif kind == 'reverb' and p['wet'] > 0:
            # A room: noise that dies away, with the top rolled off, brought to the loudness of the sound itself.
            long, soft = _room(p), max(0.001, 1 - p['damping'])
            level = math.sqrt(18 / (long * RATE) * (2 - soft) / soft)
            roll = '' if soft > 0.999 else f',lowpass=f={max(10.0, -RATE / (2 * math.pi) * math.log(1 - soft)):.1f}:p=1'
            graph.append(','.join(parts) + f',asplit[{me}d][{me}w]')
            graph.append(f"aevalsrc='{level:.6f}*(random(0)*2-1)*pow(1-t/{long:.3f},2.5)':s={RATE}:d={long:.3f}:c=mono{roll}[{me}r]")
            graph.append(f'[{me}w][{me}r]afir={_plain_room(ffmpeg)}[{me}s]')
            parts = [f"[{me}d][{me}s]amix=inputs=2:normalize=0:weights='{p['dry']:.4f} {p['wet']:.4f}'"]
    return parts
