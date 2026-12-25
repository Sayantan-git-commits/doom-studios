"""How a line is said: feelings that mix, fine controls, and marks inside the text.

A feeling is a set of small changes to the same eleven controls. Mixing feelings adds their changes by amount, so
"happy .6 + calm .4" is one delivery of its own and not two effects on top of each other.

Marks people and agents can write in a text:
    [happy]  [sad .5]  [happy .6 + excited .4]   from here on, until the next mark
    [/]                                          back to how the whole text is said
    [pause .5]                                   half a second of silence
    *word*                                       stress on a word
"""
from __future__ import annotations

import re
from typing import Any

from studio_video import VideoError

# name: (neutral, lowest, highest, what people see)
CONTROLS: dict[str, tuple[float, float, float, str]] = {
    'speed': (1, .5, 2, 'Speed'),             # times
    'pitch': (0, -8, 8, 'Pitch'),             # half tones
    'melody': (1, 0, 2.5, 'Melody'),          # how far the voice goes up and down; 0 is flat
    'ending': (0, -6, 6, 'Ending'),           # half tones, at the end of each sentence
    'energy': (0, -1, 1, 'Energy'),           # soft to strong
    'volume': (0, -12, 6, 'Volume'),          # decibels
    'breath': (0, 0, 1, 'Breath'),            # 1 is a whisper
    'shake': (0, 0, 1, 'Shake'),              # trembling
    'pauses': (1, .3, 3, 'Pauses'),           # length of the silence at commas and full stops
    'stress': (1, 0, 2.5, 'Stress'),          # how strongly stressed syllables stand out
    'drawl': (0, 0, 1, 'Drawl'),              # long vowels are held
}
TIMES = {'speed', 'melody', 'pauses', 'stress'}  # mixed by multiplying

FEELINGS: dict[str, tuple[str, dict[str, float]]] = {
    'happy': ('Happy', dict(speed=1.06, pitch=1.4, melody=1.35, ending=.8, energy=.3, stress=1.2)),
    'excited': ('Excited', dict(speed=1.15, pitch=2.4, melody=1.6, ending=1.2, energy=.65, volume=2, pauses=.7, stress=1.5)),
    'playful': ('Playful', dict(speed=1.04, pitch=1.8, melody=1.75, ending=1.8, energy=.15, stress=1.4, drawl=.3)),
    'warm': ('Warm', dict(speed=.95, pitch=-.4, melody=1.12, energy=-.1, breath=.08, pauses=1.15, drawl=.15)),
    'loving': ('Loving', dict(speed=.88, pitch=-.6, melody=1.1, ending=-.6, energy=-.35, volume=-1.5, breath=.18, pauses=1.35, drawl=.35)),
    'calm': ('Calm', dict(speed=.9, pitch=-.8, melody=.82, ending=-.6, energy=-.25, pauses=1.4, stress=.85)),
    'hopeful': ('Hopeful', dict(speed=.97, pitch=.8, melody=1.25, ending=1.5, energy=.1, pauses=1.1)),
    'proud': ('Proud', dict(speed=.94, pitch=.2, melody=1.25, ending=-1, energy=.4, volume=1, pauses=1.2, stress=1.35)),
    'confident': ('Confident', dict(speed=.98, pitch=-.6, melody=1.12, ending=-1.8, energy=.35, volume=1, stress=1.3)),
    'serious': ('Serious', dict(speed=.93, pitch=-1.5, melody=.78, ending=-1.5, energy=.1, pauses=1.3, stress=1.1)),
    'urgent': ('Urgent', dict(speed=1.22, pitch=1.2, melody=1.1, ending=-.4, energy=.6, volume=2, pauses=.5, stress=1.3)),
    'angry': ('Angry', dict(speed=1.08, pitch=.8, melody=1.3, ending=-2.5, energy=.95, volume=3, pauses=.75, stress=1.9)),
    'surprised': ('Surprised', dict(speed=1.04, pitch=3, melody=1.8, ending=3, energy=.45, stress=1.5, drawl=.2)),
    'curious': ('Curious', dict(speed=.98, pitch=.9, melody=1.35, ending=3, energy=0, pauses=1.1)),
    'sad': ('Sad', dict(speed=.82, pitch=-1.8, melody=.65, ending=-2, energy=-.5, volume=-2, breath=.12, shake=.12, pauses=1.6, stress=.8, drawl=.35)),
    'crying': ('Crying', dict(speed=.78, pitch=.8, melody=.95, ending=-2.4, energy=-.3, volume=-1, breath=.22, shake=.8, pauses=1.8, drawl=.5)),
    'afraid': ('Afraid', dict(speed=1.1, pitch=2, melody=.9, ending=1, energy=-.2, breath=.22, shake=.5, pauses=1.2)),
    'tired': ('Tired', dict(speed=.8, pitch=-2, melody=.55, ending=-1.6, energy=-.6, volume=-2, breath=.15, pauses=1.7, stress=.7, drawl=.4)),
    'bored': ('Bored', dict(speed=.88, pitch=-1.4, melody=.35, ending=-1, energy=-.35, pauses=1.2, stress=.6, drawl=.25)),
    'sarcastic': ('Sarcastic', dict(speed=.9, pitch=-.4, melody=1.5, ending=-2.4, energy=.05, pauses=1.2, stress=1.7, drawl=.55)),
    'secret': ('Secretive', dict(speed=.92, pitch=-1, melody=.8, energy=-.6, volume=-3, breath=.6, pauses=1.3)),
    'whisper': ('Whisper', dict(speed=.94, energy=-.5, volume=-3, breath=1, pauses=1.2)),
}
ALSO = {  # words people write for the same feeling
    'khush': 'happy', 'खुश': 'happy', 'joyful': 'happy', 'josh': 'excited', 'जोश': 'excited', 'energetic': 'excited', 'udaas': 'sad', 'उदास': 'sad', 'dukhi': 'sad', 'दुखी': 'sad', 'gussa': 'angry', 'गुस्सा': 'angry',
    'shaant': 'calm', 'शांत': 'calm', 'soft': 'calm', 'pyaar': 'loving', 'प्यार': 'loving', 'romantic': 'loving', 'tender': 'loving', 'dar': 'afraid', 'डर': 'afraid', 'scared': 'afraid', 'fear': 'afraid', 'nervous': 'afraid',
    'hairaan': 'surprised', 'हैरान': 'surprised', 'shocked': 'surprised', 'gambhir': 'serious', 'गंभीर': 'serious', 'whispering': 'whisper', 'fusfus': 'whisper', 'friendly': 'warm', 'funny': 'playful', 'mazaak': 'playful',
    'ro': 'crying', 'rona': 'crying', 'रोना': 'crying', 'bold': 'confident', 'thaka': 'tired', 'थका': 'tired', 'mysterious': 'secret', 'secretive': 'secret', 'question': 'curious', 'umeed': 'hopeful', 'उम्मीद': 'hopeful', 'garv': 'proud', 'गर्व': 'proud',
}
NEUTRAL = {k: v[0] for k, v in CONTROLS.items()}
STRESSED = dict(speed=.84, pitch=1.6, energy=.35, volume=1.5, stress=1.4)
MARK = re.compile(r'\[([^\[\]\n]{0,80})\]|(?<![\w*])\*([^*\n]{1,80})\*(?![\w*])')


def named(name: str) -> str:
    k = name.strip().lower()
    return k if k in FEELINGS else ALSO.get(k, '')


def mix(feelings: dict[str, float], fine: dict[str, float] | None = None) -> dict[str, float]:
    """One set of controls. Amounts above 1 in all are shared out, so a mix is never wilder than its strongest part; fine changes come on top."""
    total = sum(feelings.values())
    share = max(feelings.values(), default=0) / total if total > 1 else 1
    share = max(share, 1 / total) if total > 1 else 1
    out = dict(NEUTRAL)
    for name, amount in feelings.items():
        for k, v in FEELINGS[name][1].items():
            out[k] = out[k] * v ** (amount * share) if k in TIMES else out[k] + v * amount * share
    for k, v in (fine or {}).items():
        out[k] = out[k] * v if k in TIMES else out[k] + v
    return {k: min(max(v, CONTROLS[k][1]), CONTROLS[k][2]) for k, v in out.items()}


def feelings_of(value: Any) -> dict[str, float]:
    """{'happy': .6} from an agent, or 'happy .6 + calm .4' from a text."""
    if value in (None, '', {}):
        return {}
    if isinstance(value, str):
        got: dict[str, Any] = {}
        for part in re.split(r'[+,]', value):
            m = re.fullmatch(r'\s*([^\d\s.%][^\d.%]*?)\s*[: ]?\s*(\d*\.?\d+)?\s*(%)?\s*', part)
            if not m:
                raise VideoError(f'Could not read the feeling "{part.strip()[:40]}".')
            got[m[1]] = float(m[2]) / (100 if m[3] else 1) if m[2] else 1.0
        value = got
    if not isinstance(value, dict) or len(value) > 6:
        raise VideoError('Mix at most 6 feelings.')
    out: dict[str, float] = {}
    for k, v in value.items():
        name = named(str(k))
        if not name:
            raise VideoError(f'There is no feeling "{str(k)[:40]}". Choose from: {", ".join(FEELINGS)}.')
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 1.5:
            raise VideoError('A feeling needs an amount from 0 to 1.5.')
        if v:
            out[name] = out.get(name, 0) + float(v)
    return out


def fine_of(value: Any) -> dict[str, float]:
    if value in (None, {}):
        return {}
    if not isinstance(value, dict):
        raise VideoError('The voice controls could not be read.')
    out = {}
    for k, v in value.items():
        if k not in CONTROLS:
            raise VideoError(f'There is no voice control "{str(k)[:40]}". Choose from: {", ".join(CONTROLS)}.')
        _, low, high, label = CONTROLS[k]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not low <= v <= high:
            raise VideoError(f'{label} goes from {low:g} to {high:g}.')
        out[k] = float(v)
    return out


def plain(text: str) -> str:
    """The text without its marks."""
    return re.sub(r'\s+', ' ', MARK.sub(lambda m: m[2] or ' ', text)).strip()


def parts(text: str, feelings: dict[str, float], fine: dict[str, float]) -> list[dict[str, Any]]:
    """[{text, how}] and [{pause}] in order."""
    out: list[dict[str, Any]] = []
    now, at = feelings, 0

    def add(piece: str, **more: float) -> None:
        if piece.strip():
            how = mix(now, fine)
            if more:
                how = {k: min(max(v * more[k] if k in TIMES else v + more[k], CONTROLS[k][1]), CONTROLS[k][2]) if k in more else v for k, v in how.items()}
            out.append({'text': piece.strip(), 'how': how})

    for m in MARK.finditer(text):
        add(text[at:m.start()])
        at = m.end()
        if m[2]:
            add(m[2], **STRESSED)
            continue
        inside = m[1].strip()
        wait = re.fullmatch(r'(?:pause|ruko|रुको)\s*(\d*\.?\d+)?\s*s?', inside, re.I)
        if inside in ('', '/', 'normal', 'neutral'):
            now = feelings
        elif wait:
            out.append({'pause': min(float(wait[1] or .5), 5)})
        else:
            now = feelings_of(inside)
    add(text[at:])
    # a full stop left alone after a stressed word belongs to that word
    tidy: list[dict[str, Any]] = []
    for p in out:
        lead = re.match(r'[।,.!?;:…]+', p.get('text', ''))
        if lead and tidy and 'text' in tidy[-1]:
            tidy[-1]['text'] += lead[0]
            p = {**p, 'text': p['text'][lead.end():].strip()}
            if not p['text']:
                continue
        tidy.append(p)
    return tidy


def options() -> dict[str, Any]:
    return {'feelings': [{'id': k, 'label': v[0], 'how': mix({k: 1})} for k, v in FEELINGS.items()],
            'controls': [{'id': k, 'label': v[3], 'neutral': v[0], 'min': v[1], 'max': v[2]} for k, v in CONTROLS.items()]}
