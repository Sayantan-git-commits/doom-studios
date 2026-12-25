"""Translating the words of a post.

Which service is used is set on the server, never by the page:
  LIBRETRANSLATE_URL (+ LIBRETRANSLATE_KEY)  your own LibreTranslate, best for a deployment: nothing leaves your servers
  DEEPL_API_KEY                              DeepL (paid; the free keys end in ":fx")
  ANTHROPIC_API_KEY                          Claude: best with short marketing lines and Hinglish (DOOM_TRANSLATE_MODEL to change the model)
  otherwise                                  MyMemory, free and without a key. Rough: its shared memory sometimes returns the wrong
                                             sentence for short lines, so the editor asks people to check every line.
DOOM_TRANSLATE=off switches translation off.
Fill-in fields such as {{name}} and line breaks are kept as they are.
"""
from __future__ import annotations

import json
import os
import re
import urllib.parse
import urllib.request
from typing import Any

LANGUAGES = {
    'en': 'English', 'hi': 'Hindi', 'bn': 'Bengali', 'ta': 'Tamil', 'te': 'Telugu', 'mr': 'Marathi', 'gu': 'Gujarati',
    'kn': 'Kannada', 'ml': 'Malayalam', 'pa': 'Punjabi', 'ur': 'Urdu', 'es': 'Spanish', 'fr': 'French', 'de': 'German',
    'it': 'Italian', 'pt': 'Portuguese', 'ar': 'Arabic', 'zh': 'Chinese', 'ja': 'Japanese', 'ko': 'Korean', 'ru': 'Russian',
    'tr': 'Turkish', 'id': 'Indonesian', 'nl': 'Dutch',
}
MAX_CHARS = 8000
FIELD = re.compile(r'\{\{\s*[\w .-]{1,40}\s*\}\}')


class TranslateError(Exception):
    pass


def provider() -> str:
    if os.environ.get('DOOM_TRANSLATE', '').lower() == 'off':
        return 'off'
    if os.environ.get('LIBRETRANSLATE_URL'):
        return 'libretranslate'
    if os.environ.get('DEEPL_API_KEY'):
        return 'deepl'
    if os.environ.get('ANTHROPIC_API_KEY'):
        return 'claude'
    return 'mymemory'


def _fetch(url: str, data: dict | None = None, headers: dict | None = None) -> Any:
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers = {'Content-Type': 'application/json', **(headers or {})}
    request = urllib.request.Request(url, data=body, headers={'User-Agent': 'DOOM-Studio/1.0', **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            return json.loads(answer.read(2_000_000))
    except urllib.error.HTTPError as exc:
        raise TranslateError(f'The translation service answered {exc.code}.') from exc
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise TranslateError('The translation service could not be reached.') from exc


def _one(text: str, source: str, target: str, kind: str) -> str:
    if kind == 'libretranslate':
        base = os.environ['LIBRETRANSLATE_URL'].rstrip('/')
        out = _fetch(base + '/translate', {'q': text, 'source': source or 'auto', 'target': target, 'format': 'text',
                                           **({'api_key': os.environ['LIBRETRANSLATE_KEY']} if os.environ.get('LIBRETRANSLATE_KEY') else {})})
        return str(out.get('translatedText', ''))
    if kind == 'deepl':
        key = os.environ['DEEPL_API_KEY']
        host = 'https://api-free.deepl.com' if key.endswith(':fx') else 'https://api.deepl.com'
        body = {'text': [text], 'target_lang': {'en': 'EN-GB', 'pt': 'PT-PT', 'zh': 'ZH'}.get(target, target.upper())}
        if source:
            body['source_lang'] = source.upper()
        out = _fetch(host + '/v2/translate', body, {'Authorization': 'DeepL-Auth-Key ' + key})
        return str(out['translations'][0]['text'])
    query = urllib.parse.urlencode({'q': text, 'langpair': f'{source or "en"}|{target}'})
    out = _fetch('https://api.mymemory.translated.net/get?' + query)
    if int(out.get('responseStatus') or 0) != 200:
        raise TranslateError('The free translation service is out of words for today. Set LIBRETRANSLATE_URL or DEEPL_API_KEY on the server.')
    # Its machine translation is steadier than entries copied from the web, which can be a different sentence altogether.
    machine = [m for m in out.get('matches') or [] if m.get('created-by') == 'MT!' and m.get('translation')]
    return str(machine[0]['translation'] if machine else out['responseData']['translatedText'])


def _claude(texts: list[str], source: str, target: str) -> list[str]:
    """All texts in one request. The fill-in fields and line breaks must come back exactly."""
    try:
        import anthropic
    except ImportError as exc:
        raise TranslateError('Translation with Claude needs the "anthropic" package on the server.') from exc
    client = anthropic.Anthropic()
    ask = ('Translate each string in this JSON list ' + (f'from {LANGUAGES[source]} ' if source else '') + f'into {LANGUAGES[target]}. '
           'They are the words of a social media poster: keep them short, natural and in the same tone. Keep every {{field}}, '
           'number, brand name and line break exactly as it is. Answer with only a JSON list of the same length.\n\n'
           + json.dumps(texts, ensure_ascii=False))
    try:
        answer = client.messages.create(
            model=os.environ.get('DOOM_TRANSLATE_MODEL', 'claude-opus-5-5'), max_tokens=8000,
            messages=[{'role': 'user', 'content': ask}], output_config={'effort': 'low'},
            extra_headers={'anthropic-beta': 'server-side-fallback-2026-07-01'}, extra_body={'fallbacks': 'default'})
    except anthropic.APIError as exc:
        raise TranslateError('Claude could not translate this: ' + str(getattr(exc, 'message', exc))[:160]) from exc
    if answer.stop_reason == 'refusal':
        raise TranslateError('Claude declined to translate this text.')
    text = ''.join(b.text for b in answer.content if getattr(b, 'type', '') == 'text').strip()
    text = text[text.find('['):text.rfind(']') + 1]
    try:
        out = json.loads(text)
    except ValueError as exc:
        raise TranslateError('Claude did not send the translation back in the expected form. Try again.') from exc
    if not isinstance(out, list) or len(out) != len(texts) or not all(isinstance(t, str) for t in out):
        raise TranslateError('Claude did not send back one translation for each text. Try again.')
    for before, after in zip(texts, out):
        if sorted(FIELD.findall(before)) != sorted(FIELD.findall(after)):
            raise TranslateError('A fill-in field such as {{name}} was changed in the translation. Try again.')
    return out


def _keep_fields(text: str, source: str, target: str, kind: str) -> str:
    """Translate around {{fields}} and line breaks, so they come back unchanged."""
    lines = []
    for line in text.split('\n'):
        parts, last = [], 0
        for match in FIELD.finditer(line):
            parts.append(line[last:match.start()])
            parts.append(match.group(0))
            last = match.end()
        parts.append(line[last:])
        lines.append(''.join(p if FIELD.fullmatch(p) or not p.strip() else _pad(p, _one(p.strip(), source, target, kind)) for p in parts))
    return '\n'.join(lines)


def _pad(original: str, translated: str) -> str:
    lead = original[:len(original) - len(original.lstrip())]
    tail = original[len(original.rstrip()):]
    return lead + translated.strip() + tail


def translate(texts: Any, target: Any, source: Any = '') -> dict:
    kind = provider()
    if kind == 'off':
        raise TranslateError('Translation is switched off on this Studio.')
    if target not in LANGUAGES:
        raise TranslateError('Choose a language: ' + ', '.join(sorted(LANGUAGES)) + '.')
    if source and source not in LANGUAGES:
        raise TranslateError('Unknown source language.')
    if not isinstance(texts, list) or not 1 <= len(texts) <= 200 or not all(isinstance(t, str) for t in texts):
        raise TranslateError('Send texts as a list of 1 to 200 strings.')
    if sum(len(t) for t in texts) > MAX_CHARS:
        raise TranslateError(f'That is more than {MAX_CHARS} characters. Translate fewer pages at a time.')
    if kind == 'mymemory' and any(len(t.encode()) > 480 for t in texts):
        raise TranslateError('The free translation service takes at most about 480 letters a text box.')
    if kind == 'claude':
        unique = [t for t in dict.fromkeys(texts) if t.strip() and source != target]
        done = dict(zip(unique, _claude(unique, source or '', target))) if unique else {}
        return {'texts': [done.get(t, t) for t in texts], 'provider': kind, 'language': LANGUAGES[target], 'rough': False}
    seen: dict[str, str] = {}
    out = []
    for text in texts:
        if text not in seen:
            seen[text] = text if not text.strip() or source == target else _keep_fields(text, source or '', target, kind)
        out.append(seen[text])
    return {'texts': out, 'provider': kind, 'language': LANGUAGES[target], 'rough': kind == 'mymemory'}
