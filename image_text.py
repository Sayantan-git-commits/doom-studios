"""Read the text in a flat picture by asking several times and letting the readings vote.

One reading of one picture is right most of the time, but which size reads best changes from picture to
picture. So the page is read at several sizes, every line found is read again on its own (enlarged, and as
plain dark-on-white), and the spelling most readings agree on wins. Everything runs on this computer.
"""
import json
import math
import re
import subprocess
import tempfile
import threading
import unicodedata
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
_reader = None
_reader_lock = threading.Lock()


def windows_read(pages, timeout=180):
    """Every page as [[(text, x, y, w, h), ...] per line]."""
    with tempfile.TemporaryDirectory() as folder:
        names = []
        for index, page in enumerate(pages):
            path = Path(folder).resolve() / f'{index}.png'
            Image.fromarray(page).save(path, compress_level=1)
            names.append(str(path))
        listing = Path(folder) / 'pages.txt'
        listing.write_text('\n'.join(names), encoding='utf-8')
        done = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
                               str(ROOT / 'recognize-pages.ps1'), '-List', str(listing)], capture_output=True, timeout=timeout, check=False)
    if done.returncode:
        raise RuntimeError('Windows text reader failed: ' + done.stderr.decode('utf-8', 'replace').strip()[:300])
    data = json.loads(done.stdout.decode('utf-8-sig'))
    return [[[tuple(word) for word in line] for line in page['lines']] for page in data['pages']]


def second_reader():
    """EasyOCR with the models already on this computer; None when they are missing."""
    global _reader
    with _reader_lock:
        if _reader is None:
            try:
                import easyocr
                _reader = easyocr.Reader(['bn', 'en'], gpu=False, verbose=False, download_enabled=False)
            except Exception as error:  # the Windows reader alone still works
                print(f'Second text reader is unavailable: {error}', flush=True)
                _reader = False
        return _reader or None


def box(words):
    x, y = min(w[1] for w in words), min(w[2] for w in words)
    return [x, y, max(w[1] + w[3] for w in words) - x, max(w[2] + w[4] for w in words) - y]


def overlap(a, b):
    """Shared area as a part of the smaller box."""
    w = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    h = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    return 0 if w <= 0 or h <= 0 else w * h / max(1, min(a[2] * a[3], b[2] * b[3]))


def same_row(a, b):
    h = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    return h > .55 * min(a[3], b[3]) and max(a[3], b[3]) < 2.2 * min(a[3], b[3])


def split_columns(words):
    """A reader joins words across table columns; a wide gap starts a new piece."""
    words = sorted(words, key=lambda w: w[1])
    height = float(np.median([w[4] for w in words]))
    gaps = [b[1] - a[1] - a[3] for a, b in zip(words, words[1:])]
    usual = float(np.median(gaps)) if len(gaps) >= 3 else 0
    limit = max(1.7 * height, 2.2 * usual)
    pieces = [[words[0]]]
    for gap, word in zip(gaps, words[1:]):
        if gap > limit:
            pieces.append([])
        pieces[-1].append(word)
    return pieces


def distance(a, b):
    previous = list(range(len(b) + 1))
    for i, c in enumerate(a, 1):
        row = [i]
        for j, d in enumerate(b, 1):
            row.append(min(previous[j] + 1, row[-1] + 1, previous[j - 1] + (c != d)))
        previous = row
    return previous[-1]


def tidy(text):
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r'\s+([,.;:!?%)\]])', r'\1', text)
    return re.sub(r'([(\[])\s+', r'\1', text)


def align(a, b):
    """For each letter of a, what b has in its place; extras[i] is what b adds before letter i."""
    rows = [list(range(len(b) + 1))]
    for i, c in enumerate(a, 1):
        row = [i]
        for j, d in enumerate(b, 1):
            row.append(min(rows[-1][j] + 1, row[-1] + 1, rows[-1][j - 1] + (c != d)))
        rows.append(row)
    letters, extras, i, j = [''] * len(a), [''] * (len(a) + 1), len(a), len(b)
    while i or j:
        if i and j and rows[i][j] == rows[i - 1][j - 1] + (a[i - 1] != b[j - 1]):
            letters[i - 1] = b[j - 1]
            i, j = i - 1, j - 1
        elif i and rows[i][j] == rows[i - 1][j] + 1:
            i -= 1
        else:
            extras[i] = b[j - 1] + extras[i]
            j -= 1
    return letters, extras


def sense(text):
    """The part of a reading that looks like words and numbers rather than noise."""
    good = total = 0
    for word in text.split():
        parts = re.split(r"[-–—/&+]|(?<=\w)['’](?=\w)", word.strip('.,:;!?()[]"\'•|~%*')) if re.search(r'\w', word) else ['']
        for core in parts:
            size = max(1, len(core))
            total += size
            if not core or re.fullmatch(r'[\d.,:%₹$€£]+[a-zA-Z%]{0,2}', core) or known(core) or (len(core) <= 3 and core.isalnum() and not (len(parts) > 1 and '/' in word)):
                good += size
            elif len(core) < 14 and re.fullmatch(r'[A-Z]?[a-z]+|[A-Z][A-Z\d]*', core):
                good += size * .45
    return good / max(1, total)


def words_at(text):
    return [(m.start(), m.group()) for m in re.finditer(r'\S+', text)]


def vote(readings):
    """Start from the reading closest to all the others, then settle every letter by majority.

    Returns the text and how far the readings agree with it (0 to 1)."""
    weights = {}
    lengths = sorted(len(tidy(r[0])) for r in readings) or [1]
    full = max(1, lengths[int(.8 * (len(lengths) - 1))])
    for text, weight, *_ in readings:
        text = tidy(text)
        if text:
            weight *= min(1, len(text) / full) ** 2  # half a line says little about the whole line
            weights[text] = weights.get(text, 0) + weight * (.05 + .95 * sense(text) ** 4)
    if not weights:
        return '', 0.0
    total = sum(weights.values())
    if len(weights) == 1:
        return next(iter(weights)), 1.0
    away = {}
    for a in weights:
        for b in weights:
            if a < b:
                away[a, b] = away[b, a] = min(1, distance(a, b) / max(len(a), len(b)))
    cost = {a: sum(w * away.get((a, b), 0) for b, w in weights.items()) for a in weights}
    text = min(cost, key=lambda a: (round(cost[a] - .35 * weights[a], 6), -weights[a]))
    # readings of something else (half the line, or noise) have no say in single letters
    jury = [(b, w) for b, w in weights.items() if away.get((text, b), 0) < .34]
    if len(jury) > 1:
        power = sum(w for _, w in jury)
        at, before = [{} for _ in text], [{} for _ in range(len(text) + 1)]
        for b, w in jury:
            letters, extras = align(text, b)
            for i, c in enumerate(letters):
                at[i][c] = at[i].get(c, 0) + w
            for i, c in enumerate(extras):
                before[i][c] = before[i].get(c, 0) + w
        marks = []
        for i in range(len(text) + 1):
            extra = max(before[i], key=before[i].get)
            extra = extra if before[i][extra] > power / 2 else ''
            if i < len(text):
                pick = max(at[i], key=lambda c: (at[i][c], c == text[i]))
                bare = unicodedata.normalize('NFKD', pick)[:1]
                marks.append(extra + (bare if pick and bare != pick and at[i].get(bare, 0) > .2 * power else pick))
            elif extra.strip() and marks:
                marks[-1] += extra
        kept = []
        for start, word in words_at(text):
            piece = ''.join(marks[start:start + len(word)]).strip()
            kept.append(piece if piece and len(re.sub(r'\W', '', piece)) >= .7 * len(re.sub(r'\W', '', word)) else word)
        text = tidy(' '.join(kept)) or text
    return text, 1 - sum(w * min(1, distance(text, b) / max(len(text), len(b))) for b, w in weights.items()) / total


def spell(text):
    """Letters every reader mixes up, put right where only one spelling makes sense."""
    text = re.sub(r'(?<![A-Za-z])Al(?![A-Za-z.])', 'AI', text)      # AI, not a capital A with a small l
    text = re.sub(r'(?<=\d)[oO](?=[\d.,%]|$)|(?<![A-Za-z0-9])[oO](?=[.,]\d)', '0', text)
    text = re.sub(r'(?<=\d)\.[oO](?=\w?\b)', '.0', text)
    text = re.sub(r'(?<=\d)S(?![A-Za-z])', 's', text) if re.fullmatch(r'[\d.]+S', text) else text
    text = re.sub(r'ß(?=\s*[=<>])', 'β', text)
    return text


def straighten(pixels, region, pad=.22):
    """Cut one line out level, whatever angle it was set at."""
    x, y, w, h, angle = region
    p = max(3, h * pad)
    cx, cy, w, h = x + w / 2, y + h / 2, w + 2 * p, h + 2 * p
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    corners = np.float32([[cx - c * w / 2 + s * h / 2, cy - s * w / 2 - c * h / 2], [cx + c * w / 2 + s * h / 2, cy + s * w / 2 - c * h / 2],
                          [cx - c * w / 2 - s * h / 2, cy - s * w / 2 + c * h / 2]])
    size = max(8, round(w)), max(8, round(h))
    matrix = cv2.getAffineTransform(corners, np.float32([[0, 0], [size[0], 0], [0, size[1]]]))
    return cv2.warpAffine(pixels, matrix, size, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def plain(crop):
    """Dark letters on white, whatever the colours were."""
    values = crop.astype(np.float32)
    edge = np.concatenate([values[:2].reshape(-1, 3), values[-2:].reshape(-1, 3), values[:, :2].reshape(-1, 3), values[:, -2:].reshape(-1, 3)])
    far = np.linalg.norm(values - np.median(edge, axis=0), axis=2)
    top = max(30.0, float(np.percentile(far, 97)))
    return np.repeat((255 - np.clip(far / top, 0, 1) * 255).astype(np.uint8)[:, :, None], 3, axis=2)


def scaled(crop, height):
    factor = height / crop.shape[0]
    return cv2.resize(crop, (max(8, round(crop.shape[1] * factor)), height), interpolation=cv2.INTER_CUBIC if factor > 1 else cv2.INTER_AREA)


def sheets(crops, width=3600, limit=5200, gap=44):
    """Put many single lines on a few pages so the reader starts once. Returns pages and each crop's place."""
    pages, places, row_y, page_crops = [], [], gap, []

    def finish():
        if page_crops:
            w = min(9000, max(width, max(x + c.shape[1] for c, x, _ in page_crops) + gap))
            page = np.full((row_y + gap, w, 3), 255, np.uint8)
            for c, x, y in page_crops:
                page[y:y + c.shape[0], x:x + c.shape[1]] = c
            pages.append(page)
    for crop in crops:
        if crop.shape[1] > 8800:
            crop = scaled(crop, max(8, round(crop.shape[0] * 8800 / crop.shape[1])))
        if page_crops and row_y + crop.shape[0] + gap > limit:
            finish()
            page_crops, row_y = [], gap
        page_crops.append((crop, gap, row_y))
        places.append((len(pages), row_y, row_y + crop.shape[0]))
        row_y += crop.shape[0] + gap
    finish()
    return pages, places


def craft_regions(pixels):
    """Lines of lettering, each with its own slant, including decorative lettering the first reader skips."""
    reader = second_reader()
    if reader is None:
        return []
    from easyocr.detection import get_textbox
    words = []
    for polys in get_textbox(reader.detector, pixels, 2240, 1.5, .6, .4, .35, False, reader.device):
        for quad in polys:
            q = np.float32(quad).reshape(4, 2)
            across, down = q[1] - q[0] + q[2] - q[3], q[3] - q[0] + q[2] - q[1]
            w, h = np.linalg.norm(across) / 2, np.linalg.norm(down) / 2
            if w < 4 or h < 5:
                continue
            angle = math.degrees(math.atan2(across[1], across[0]))
            if w < 1.6 * h:
                angle = 0.0 if abs(angle) < 20 else angle  # the slant of a short word is a guess
            if abs(angle) <= 45:
                words.append([*q.mean(axis=0), w, h, angle])
    words.sort(key=lambda r: r[0])
    lines = []
    for word in words:
        best = None
        for line in lines:
            last = line[-1]
            long = [r for r in line if r[2] > 1.6 * r[3]] or line
            slant = float(np.average([r[4] for r in long], weights=[r[2] for r in long]))
            if word[2] > 1.6 * word[3] and abs(word[4] - slant) > 6:
                continue
            c, n = math.cos(math.radians(slant)), math.sin(math.radians(slant))
            dx, dy = word[0] - last[0], word[1] - last[1]
            along, off = dx * c + dy * n, abs(-dx * n + dy * c)
            gap = along - (word[2] + last[2]) / 2
            size = max(word[3], last[3])
            if off < .35 * size and size < 1.9 * min(word[3], last[3]) and -.6 * size < gap < .9 * size and (best is None or gap < best[0]):
                best = (gap, line)
        if best:
            best[1].append(word)
        else:
            lines.append([word])
    found = []
    for line in lines:
        long = [r for r in line if r[2] > 1.6 * r[3]] or line
        slant = float(np.average([r[4] for r in long], weights=[r[2] for r in long]))
        if len(line) > 1:  # the middles of the first and last word say more than either box
            slant = .5 * slant + .5 * math.degrees(math.atan2(line[-1][1] - line[0][1], line[-1][0] - line[0][0])) if line[-1][0] - line[0][0] > 2 * line[0][3] else slant
        if abs(slant) < 1.6:
            slant = 0.0
        c, n = math.cos(math.radians(slant)), math.sin(math.radians(slant))
        along = [(r[0] * c + r[1] * n, r) for r in line]
        off = [(-r[0] * n + r[1] * c, r) for r in line]
        x0, x1 = min(v - r[2] / 2 for v, r in along), max(v + r[2] / 2 for v, r in along)
        y0, y1 = min(v - r[3] / 2 for v, r in off), max(v + r[3] / 2 for v, r in off)
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        found.append([mx * c - my * n - (x1 - x0) / 2, mx * n + my * c - (y1 - y0) / 2, x1 - x0, y1 - y0, slant])
    return [[float(v) for v in r] for r in found]


_checked = {}


def check_words(texts):
    """Ask Windows' spelling checker about every word in these readings at once."""
    words = {w.lower() for text in texts for w in re.findall(r'[A-Za-z]{3,24}', text)} - set(_checked)
    if not words:
        return
    if len(_checked) > 20000:
        _checked.clear()
    with tempfile.TemporaryDirectory() as folder:
        listing = Path(folder) / 'words.txt'
        listing.write_text('\n'.join(sorted(words)), encoding='utf-8')
        try:
            done = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File',
                                   str(ROOT / 'check-words.ps1'), '-List', str(listing)], capture_output=True, timeout=60, check=False)
        except subprocess.TimeoutExpired:
            return
    if done.returncode:
        return  # spelling only breaks ties; carry on without it
    unknown = {w.strip().lower() for w in done.stdout.decode('utf-8', 'replace').splitlines()}
    _checked.update({w: w not in unknown for w in words})


def known(word):
    return _checked.get(re.sub(r'[^a-z]', '', word.lower()), False)


def settle_words(text, readings):
    """Swap an unknown word for the known one another reading had in the same place."""
    out = text.split(' ')
    for index, word in enumerate(out):
        core = re.sub(r'[^A-Za-z]', '', word)
        if len(core) < 4 or known(core):
            continue
        choices = {}
        for other, weight, *_ in readings:
            for candidate in tidy(other).split(' '):
                c = re.sub(r'[^A-Za-z]', '', candidate)
                if c != core and abs(len(c) - len(core)) <= 3 and known(c) and distance(c.lower(), core.lower()) <= max(1, round(len(core) * .43)):
                    choices[c] = choices.get(c, 0) + weight
        if choices:
            out[index] = word.replace(core, max(choices, key=choices.get)) if core in word else max(choices, key=choices.get)
    return ' '.join(out)


def ink_color(pixels, b):
    x, y, w, h = (max(0, round(v)) for v in b[:4])
    crop = pixels[y:y + h, x:x + w].reshape(-1, 3).astype(np.float32)
    if len(crop) < 8:
        return np.zeros(3), np.zeros(3)
    paper = np.median(np.concatenate([pixels[y:y + 2, x:x + w].reshape(-1, 3), pixels[max(0, y + h - 2):y + h, x:x + w].reshape(-1, 3)]), axis=0)
    far = np.linalg.norm(crop - paper, axis=1)
    return np.median(crop[far >= np.percentile(far, 90)], axis=0), paper


def along(region, slant):
    """A line's place measured along and across a given slant."""
    c, n = math.cos(math.radians(slant)), math.sin(math.radians(slant))
    x, y = region[0] + region[2] / 2, region[1] + region[3] / 2
    middle, off = x * c + y * n, -x * n + y * c
    return middle - region[2] / 2, middle + region[2] / 2, off - region[3] / 2, off + region[3] / 2


def from_along(x0, x1, y0, y1, slant):
    c, n = math.cos(math.radians(slant)), math.sin(math.radians(slant))
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    return [mx * c - my * n - (x1 - x0) / 2, mx * n + my * c - (y1 - y0) / 2, x1 - x0, y1 - y0, slant]


def inked_between(pixels, whole, left, right, size):
    """Whether a missed word or a bullet, in the same colour, fills the space between two pieces of one line."""
    strip = straighten(pixels, whole, 0).astype(np.float32)
    left, right = max(0, round(left)), min(strip.shape[1], round(right))
    if right - left < 2 or left < 4 or strip.shape[1] - right < 4:
        return False
    colours = []
    for part in (strip[:, :left], strip[:, right:]):
        flat = part.reshape(-1, 3)
        paper = np.median(np.concatenate([part[0], part[-1]]), axis=0)
        far = np.linalg.norm(flat - paper, axis=1)
        colours.append((np.median(flat[far >= np.percentile(far, 92)], axis=0), paper))
    (ink, paper), (other, back) = colours
    if np.abs(ink - other).max() > 60 or np.abs(paper - back).max() > 30:
        return False
    toward = ink - paper
    columns = (((strip[:, left:right] - paper) @ toward) / max(1.0, float(toward @ toward)) > .45).sum(axis=0)
    if (columns > .97 * strip.shape[0]).any():  # a rule or the edge of a table, not lettering
        return False
    empty = run = 0
    for c in columns:
        run = 0 if c else run + 1
        empty = max(empty, run)
    return bool(columns.any()) and empty < size


def join_rows(pixels, regions):
    """Put back together a line that was broken up: same row, size and slant, with an ordinary space or missed letters between."""
    changed = True
    while changed:
        changed = False
        for a in regions:
            for b in regions:
                if a is b or abs(a[4] - b[4]) > 3 or (bool(a[4]) != bool(b[4]) and max(abs(a[4]), abs(b[4])) > 2.2):
                    continue
                slant = (a[4] * a[2] + b[4] * b[2]) / (a[2] + b[2])
                ax0, ax1, ay0, ay1 = along(a, slant)
                bx0, bx1, by0, by1 = along(b, slant)
                small, size, gap = min(a[3], b[3]), max(a[3], b[3]), bx0 - ax1
                if bx0 < ax0 or min(ay1, by1) - max(ay0, by0) < .6 * small or size > 1.75 * small or not -.4 * size < gap < 9 * size:
                    continue
                if min(a[2] / a[3], b[2] / b[3]) < 1.3 and gap > .45 * size:
                    continue
                whole = from_along(ax0, max(ax1, bx1), min(ay0, by0), max(ay1, by1), slant)
                if gap >= .75 * size:
                    if size > 1.35 * small or not inked_between(pixels, whole, ax1 - ax0, bx0 - ax0, .95 * size):
                        continue
                elif np.abs(ink_color(pixels, a)[1] - ink_color(pixels, b)[1]).max() > 26 and not slant:
                    continue
                regions = [r for r in regions if r is not b and r is not a] + [whole]
                changed = True
                break
            if changed:
                break
    return regions


def word_places(text, votes):
    """Where each word of the settled text sits along its line: the middle opinion of the readings that had the same words."""
    words = text.split(' ')
    seen = []
    for other, _, spans in votes:
        if spans and len(tidy(other).split(' ')) == len(words) == len(spans) and distance(tidy(other), text) <= max(1, .25 * len(text)):
            seen.append([(x0, x1) for _, x0, x1 in spans])
    return [tuple(float(v) for v in np.median(column, axis=0)) for column in zip(*seen)] if seen else None


def fill_gaps(text, places, votes, height, width):
    """Put back a word the settled text lacks when other readings saw one in the empty space."""
    if not places:
        return text, places
    words, places = text.split(' '), list(places)
    found = {}
    for other, weight, spans in votes:
        for word, x0, x1 in spans or []:
            middle = (x0 + x1) / 2
            for slot in range(len(words) + 1):
                left = places[slot - 1][1] if slot else -.3 * height
                right = places[slot][0] if slot < len(words) else width + .3 * height
                if right - left > .9 * height and x0 > left - .25 * height and x1 < right + .25 * height and left < middle < right:
                    found.setdefault(slot, []).append((word, weight, x0, x1))
    for slot in sorted(found, reverse=True):
        seen = found[slot]
        middles = sorted((x0 + x1) / 2 for _, _, x0, x1 in seen)
        inside = []  # one gap can hold several words
        for m in middles:
            if not inside or m - inside[-1][-1] > .8 * height:
                inside.append([m])
            else:
                inside[-1].append(m)
        fresh = []
        for group in inside:
            here = [r for r in seen if group[0] <= (r[2] + r[3]) / 2 <= group[-1]]
            shout = text.upper() == text and len(text) > 2
            here = [(r[0].upper(), *r[1:]) for r in here] if shout else here
            word, sure = vote([(r[0], r[1]) for r in here])
            beside = words[max(0, slot - 1):slot + 1]
            end = slot in (0, len(words))
            if word and len(here) >= (3 if end else 2) and (sure > .5 or known(word)) and (not end or sense(word) > .9 and len(word) > 2) \
                    and all(distance(word, n) > .4 * len(word) for n in beside):
                word = settle_words(word, here)
                fresh.append((word, float(np.median([r[2] for r in here])), float(np.median([r[3] for r in here]))))
        if fresh:
            words[slot:slot] = [f[0] for f in fresh]
            places[slot:slot] = [(f[1], f[2]) for f in fresh]
    joined = ' '.join(words)
    return joined, places


def by_colour(pixels, region, text, places):
    """One piece per colour, each trimmed to its own words. Without word places the line stays whole."""
    if not places or region[2] < 1.25 * region[3]:
        return [(text, region)]
    words = text.split(' ')
    strip = straighten(pixels, region, 0).astype(np.float32)
    inks = []
    for x0, x1 in places:
        part = strip[:, max(0, round(x0)):max(1, round(x1))]
        if part.shape[1] < 3:
            inks.append(None)
            continue
        flat = part.reshape(-1, 3)
        paper = np.median(np.concatenate([part[0], part[-1]]), axis=0)
        far = np.linalg.norm(flat - paper, axis=1)
        strong = flat[far >= max(40, .75 * np.percentile(far, 95))]
        inks.append(np.median(strong, axis=0) if len(strong) > 8 else None)
    groups, colour = [[0]], inks[0]
    for index in range(1, len(words)):
        ink = inks[index]
        plain_word = len(re.sub(r'\W', '', words[index])) > 1
        if ink is not None and colour is not None and plain_word and np.linalg.norm(ink - colour) > 105:
            groups.append([])
            colour = ink
        elif colour is None:
            colour = ink
        groups[-1].append(index)
    # the line goes on in the same colour past the last word that was placed: it belongs to that word
    places = list(places)
    for end, colour in ((0, inks[0]), (-1, inks[-1])):
        x0, x1 = (0, places[0][0]) if end == 0 else (places[-1][1], region[2])
        if x1 - x0 < .25 * region[3] or colour is None:
            continue
        rest = strip[:, max(0, round(x0)):round(x1)]
        paper = np.median(np.concatenate([strip[0], strip[-1]]), axis=0)
        reach = np.linalg.norm(colour - paper)
        same = np.linalg.norm(rest - colour, axis=2) < .4 * reach
        blank = np.linalg.norm(rest - paper, axis=2) < .4 * reach
        if same.mean() > .12 and (same | blank).mean() > .7:
            places[end] = (0, places[0][1]) if end == 0 else (places[-1][0], region[2])
    slant, (a0, _, y0, y1) = region[4], along(region, region[4])
    edge = .12 * region[3]
    pieces = []
    for group in groups:
        x0, x1 = places[group[0]][0], places[group[-1]][1]
        before = places[group[0] - 1][1] if group[0] else None
        after = places[group[-1] + 1][0] if group[-1] + 1 < len(words) else None
        x0 = max(x0 - edge, (before + x0) / 2) if before is not None else x0 - edge
        x1 = min(x1 + edge, (after + x1) / 2) if after is not None else x1 + edge
        pieces.append((' '.join(words[i] for i in group), from_along(a0 + x0, a0 + x1, y0, y1, slant)))
    return pieces


def lone_digits(pixels, regions, readings):
    numbers = []
    for index, region in enumerate(regions):
        text = vote(readings.get(index, []))[0]
        if re.fullmatch(r'[\d.,]{1,5}', text) and not region[4] and region[2] < 4 * region[3]:
            numbers.append(region)
    found = []
    for region in numbers:
        (ink, paper), h = ink_color(pixels, region), region[3]
        if np.linalg.norm(ink - paper) < 60:
            continue
        x, y, w = region[:3]
        friends = [o for o in numbers if o is not region and .75 < o[3] / h < 1.33]
        column = sum(abs(o[0] + o[2] - x - w) < .6 * h or abs(o[0] + o[2] / 2 - x - w / 2) < .6 * h for o in friends)
        row = sum(abs(o[1] - y) < .35 * h for o in friends)
        strips = []
        if column >= 2:
            strips.append((x + w - 1.7 * h, y - 9 * h, x + w + .7 * h, y + 10 * h))
        if row >= 2:
            strips.append((x - 14 * h, y - .3 * h, x + w + 14 * h, y + 1.3 * h))
        for x0, y0, x1, y1 in strips:
            x0, y0, x1, y1 = max(0, round(x0)), max(0, round(y0)), min(pixels.shape[1], round(x1)), min(pixels.shape[0], round(y1))
            part = pixels[y0:y1, x0:x1].astype(np.float32)
            toward = ink - paper
            mark = ((part - paper) @ toward) / float(toward @ toward) > .4
            count, _, stats, _ = cv2.connectedComponentsWithStats(mark.astype(np.uint8), connectivity=8)
            for sx, sy, sw, sh, size in stats[1:]:
                if not .68 * h < sh < 1.2 * h or not .28 * h < sw < .95 * h or size < .18 * sw * sh:
                    continue
                b = [float(x0 + sx - 1), float(y0 + sy - 1), float(sw + 2), float(sh + 2), 0.0]
                if all(overlap(b, o) < .2 for o in regions + found):
                    found.append(b)
    return found[:24]


def unticked(pixels, line):
    """A tick box or a legend's colour square in front of a line is not its first letter."""
    if line['rotation'] or abs(line['angle']) > 2 or line['w'] < 2 * line['h'] or ' ' not in line['text'].strip() and len(line['text']) < 3:
        return line
    h = line['h']
    x0, y0 = max(0, round(line['x'] - .25 * h)), max(0, round(line['y'] - .2 * h))
    area = pixels[y0:round(line['y'] + 1.2 * h), x0:round(line['x'] + line['w'])].astype(np.int16)
    paper = np.median(np.concatenate([area[0], area[-1]]), axis=0)
    mark = np.abs(area - paper).max(axis=2) > 45
    count, _, stats, _ = cv2.connectedComponentsWithStats(mark.astype(np.uint8), connectivity=8)
    parts = sorted((s for s in stats[1:] if s[4] > 4), key=lambda s: s[0])
    for x, y, w, tall, size in parts[:2]:
        if not (.5 * h < w < 1.5 * h and .5 * h < tall < 1.5 * h and .8 < w / tall < 1.25 and x < .9 * h):
            continue
        piece = mark[y:y + tall, x:x + w]
        frame = all(side.mean() > .85 for side in (piece[:2].any(axis=0), piece[-2:].any(axis=0), piece[:, :2].any(axis=1), piece[:, -2:].any(axis=1)))
        after = [s[0] for s in parts if s[0] >= x + w]
        if not frame or not after or after[0] - x - w < .18 * h:
            continue
        words = line['text'].split()
        if len(words) > 1 and len(re.sub(r'[\W_]', '', words[0])) < 2:
            words = words[1:]
        left = x0 + (x + w + after[0]) / 2
        return {**line, 'text': ' '.join(words), 'x': left, 'w': line['x'] + line['w'] - left}
    return line


def unadorned(pixels, line):
    """Flourishes and icons at the ends of a line are read as odd signs; they are drawing, not words."""
    words = line['text'].split()
    if len(words) < 2 or line['rotation'] or abs(line['angle']) > 2:
        return line
    odd = lambda w: bool(re.search(r'[@©®—_+|~<>=*°]', w)) and len(re.sub(r'[\W_]', '', w)) <= 1 and not re.fullmatch(r'[—–+=|~<>*]|[~+<>]?\d[%+]?', w)
    front = odd(words[0]) or words[0] in '@©®'
    back = odd(words[-1])
    if not front and not back:
        return line
    h = line['h']
    x0, y0 = max(0, round(line['x'])), max(0, round(line['y']))
    area = pixels[y0:round(line['y'] + h), x0:round(line['x'] + line['w'])].astype(np.int16)
    if not area.size:
        return line
    paper = np.median(np.concatenate([area[0], area[-1]]), axis=0)
    used = (np.abs(area - paper).max(axis=2) > 45).any(axis=0)
    edges = np.flatnonzero(np.diff(np.r_[0, (~used).astype(np.int8), 0]))
    gaps = [(b - a, a, b) for a, b in zip(edges[::2], edges[1::2]) if a > 0 and b < len(used)]
    left, right = 0, len(used)
    if front:
        near = [g for g in gaps if g[1] < (len(words[0]) + 1.5) * h and g[2] < .45 * len(used)]
        if near and max(near)[0] > .22 * h:
            left, words = (max(near)[1] + max(near)[2]) / 2, words[1:]
    if back and len(words) > 1:
        near = [g for g in gaps if g[2] > len(used) - (len(words[-1]) + 1.5) * h and g[1] > .55 * len(used)]
        if near and max(near)[0] > .22 * h:
            right, words = (max(near)[1] + max(near)[2]) / 2, words[:-1]
    return {**line, 'text': ' '.join(words), 'x': x0 + left, 'w': right - left}


def read_text(image, log=None):
    """Lines as {text, x, y, w, h, angle, confidence, rotation}; rotation is 0, 90 or -90 for text set sideways."""
    pixels = np.asarray(image.convert('RGB'))
    height, width = pixels.shape[:2]
    scales = [s for s in (1, 1.5, 2, 3, 4) if max(width, height) * s <= 9600 and width * height * s * s <= 45e6] or [min(1, 9600 / max(width, height))]
    pages = [cv2.resize(pixels, (round(width * s), round(height * s)), interpolation=cv2.INTER_CUBIC) if s != 1 else pixels for s in scales]
    turned = max([s for s in scales if s <= 2], default=scales[0])
    big = cv2.resize(pixels, (round(width * turned), round(height * turned)), interpolation=cv2.INTER_CUBIC)
    pages += [np.ascontiguousarray(np.rot90(big, -1)), np.ascontiguousarray(np.rot90(big, 1))]
    raw = windows_read(pages)
    passes = []
    for s, page in zip(scales, raw):
        rows = []
        for line in page:
            if line:
                for piece in split_columns([(t, x / s, y / s, w / s, h / s) for t, x, y, w, h in line]):
                    rows.append(piece)
        passes.append(rows)

    # 1. Where the lines are. The middle sizes place text best, the others add what those missed.
    order = sorted(range(len(scales)), key=lambda i: abs(scales[i] - 2))
    regions = []
    for i in order:
        for piece in passes[i]:
            b = box(piece)
            hits = [r for r in regions if overlap(r, b) > .35]
            if not hits:
                regions.append(b + [0.0])
            elif len(hits) == 1 and same_row(hits[0], b) and hits[0][4] == 0:
                r = hits[0]  # the same line, seen a little longer or taller by another size
                x0, x1 = min(r[0], b[0]), max(r[0] + r[2], b[0] + b[2])
                if not any(o is not r and overlap(o, [x0, r[1], x1 - x0, r[3]]) > .2 for o in regions):
                    r[0], r[2] = x0, x1 - x0
    lettering = craft_regions(pixels)
    # a box around several lines is not a line, and a tall thin stroke is a divider
    regions = [r for r in regions if not (r[3] > 1.5 * r[2] and sum(o is not r and o[3] < .5 * r[3] and overlap(o, r) > .1 for o in regions + lettering) >= 2)
               and not r[3] > 6 * r[2]]
    level = [r for r in lettering if not r[4]]
    for b in sorted((r for r in lettering if r[4]), key=lambda r: -r[2] * r[3]):
        ys = [b[1] + b[3] / 2 + math.sin(math.radians(b[4])) * b[2] * k for k in (-.5, .5)]
        if b[2] < 1.6 * b[3] or abs(ys[1] - ys[0]) < .3 * b[3] or abs(b[4]) < 2.5 and b[2] < 8 * b[3]:
            level.append(b[:4] + [0.0])  # too slight to matter: the level box reads fine
            continue
        cover = [b[0], min(ys) - b[3] / 2, b[2], abs(ys[1] - ys[0]) + b[3]]
        hits = [r for r in regions if not r[4] and overlap(r, cover) >= .45]
        if any(r[2] > 1.5 * b[2] and r[3] < 1.25 * b[3] for r in hits):
            continue  # a word of a longer, level line
        regions = [r for r in regions if all(r is not h for h in hits)] + [b]
    for b in sorted(level, key=lambda r: -r[2] * r[3]):
        hits = [r for r in regions if overlap(r, b) > .3 and not r[4]]
        if not hits and all(overlap(r, b) <= .3 for r in regions):
            regions.append(b)
        elif hits:
            left, right = min(r[0] for r in hits), max(r[0] + r[2] for r in hits)
            for x0, x1 in ((b[0], left - .2 * b[3]), (right + .2 * b[3], b[0] + b[2])):
                rest = [x0, b[1], x1 - x0, b[3], 0.0]
                if x1 - x0 > .8 * b[3]:  # a scrap found inside it gives way to the whole word
                    regions = [r for r in regions if overlap(r, rest) <= .3 or r[2] * r[3] > .6 * rest[2] * rest[3]]
                    if all(overlap(r, rest) <= .3 for r in regions):
                        regions.append(rest)
    regions = join_rows(pixels, regions)
    if log is not None:
        log.append(('regions', [[round(v) for v in r] for r in regions], 0, 0))

    # 2. Text set sideways, such as the label of a chart's axis.
    sideways = []
    for turn, page in zip((90, -90), raw[-2:]):
        for line in page:
            for piece in split_columns(line) if line else []:
                x, y, w, h = (v / turned for v in box(piece))
                text = ' '.join(p[0] for p in piece)
                if len(re.sub(r'\W', '', text)) < 3 or w < 2 * h:
                    continue
                # back from the turned page to the upright one
                b = [y, height - x - w, h, w] if turn == 90 else [width - y - h, x, h, w]
                sideways.append((b, text, turn))

    # 3. Read every line again on its own.
    readings = {}

    def ask(jobs):
        """jobs: (line, crop, pixels of the crop per pixel of the line, where the line starts in the crop, repeated)"""
        if not jobs:
            return
        sheet, places = sheets([job[1] for job in jobs])
        result = windows_read(sheet)
        for (page, top, bottom), (who, crop, per, start, repeated) in zip(places, jobs):
            words = sorted((w for line in result[page] for w in line if top - 6 <= w[2] + w[4] / 2 <= bottom + 6), key=lambda w: w[1])
            if not words:
                continue
            text = ' '.join(w[0] for w in words)
            if repeated:
                text = text.replace(' ', '')
                part = len(text) // 4
                if part and not len(text) % 4 and text == text[:part] * 4:
                    readings.setdefault(who, []).append((text[:part], 1.0, None))
                continue
            shrink = (bottom - top) / crop.shape[0]
            spans = [(w[0], (w[1] - 44) / shrink / per - start, (w[1] + w[3] - 44) / shrink / per - start) for w in words]
            readings.setdefault(who, []).append((text, 1.0, spans))

    jobs = []
    for index, region in enumerate(regions):
        crop, single = straighten(pixels, region), region[2] < 1.25 * region[3]
        pad, clean = max(3, region[3] * .22), plain(crop)
        if single:
            crop = clean = np.concatenate([clean] * 4, axis=1)
        for target in (40, 52, 66, 84, 110):
            per = target / crop.shape[0]
            jobs += [(index, scaled(crop, target), per, pad, single), (index, scaled(clean, target), per, pad, single)]
    for index, (b, _, turn) in enumerate(sideways):
        x, y, w, h = (round(v) for v in b)
        p = max(3, round(w * .25))
        crop = pixels[max(0, y - p):y + h + p, max(0, x - p):x + w + p]
        crop = np.ascontiguousarray(np.rot90(crop, -1 if turn == 90 else 1))
        for target in (44, 72):
            jobs += [(-1 - index, scaled(c, target), target / crop.shape[0], p, False) for c in (crop, plain(crop))]
    ask(jobs)
    for index, region in enumerate(regions):
        if region[4]:
            continue
        for rows in passes:
            words = sorted((w for piece in rows for w in piece if overlap(w[1:], region[:4]) > .6 and w[4] < region[3] * 1.8), key=lambda w: w[1])
            if words:
                readings.setdefault(index, []).append((' '.join(w[0] for w in words), 1.0, [(w[0], w[1] - region[0], w[1] + w[3] - region[0]) for w in words]))
    # 3b. The reader overlooks lone digits, such as the 0 of an axis. Look for them in line with the numbers it did read.
    start = len(regions)
    regions += lone_digits(pixels, regions, readings)
    jobs = []
    for index in range(start, len(regions)):
        clean = plain(straighten(pixels, regions[index]))
        row = np.concatenate([clean] * 4, axis=1)
        jobs += [(index, scaled(row, t), t / row.shape[0], 0, True) for t in (40, 52, 66, 84, 110)]
    ask(jobs)
    check_words([r[0] for votes in readings.values() for r in votes])

    # 4. Lines still in doubt get a second look: italics stood upright, letters thickened, and the other reader.
    doubtful = []
    for index, region in enumerate(regions):
        text, sure = vote(readings.get(index, []))
        if region[2] >= 1.25 * region[3] and (sure < .93 or sense(text) < .97):
            doubtful.append(index)
    jobs = []
    for index in doubtful:
        region = regions[index]
        pad, clean = max(3, region[3] * .22), plain(straighten(pixels, region))
        rows, columns = clean.shape[:2]
        for lean in (.16, .3):
            matrix = np.float32([[1, lean, 0], [0, 1, 0]])
            upright = cv2.warpAffine(clean, matrix, (columns + round(lean * rows), rows), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
            jobs += [(index, scaled(upright, t), t / rows, pad + lean * rows / 2, False) for t in (48, 76, 110)]
        for target in (60, 96):
            thick = cv2.erode(scaled(clean, target), np.ones((2, 2), np.uint8))
            jobs.append((index, thick, target / rows, pad, False))
        strong = scaled(clean, 80)
        jobs.append((index, np.where(strong < 140, 0, 255).astype(np.uint8), 80 / rows, pad, False))
    ask(jobs)
    reader = second_reader()
    if reader is not None:
        for index in doubtful:
            if regions[index][2] > 16 * regions[index][3]:
                continue  # long plain lines gain nothing from it, and it is slow
            crop = scaled(plain(straighten(pixels, regions[index], .12)), 64)
            try:
                for _, text, sure in reader.recognize(cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY), detail=1):
                    if sure > .3 and not re.search(r'[\u0980-\u09ff]', text):
                        readings.setdefault(index, []).append((text, 1.5 * sure, None))
            except Exception:
                break

    check_words([r[0] for votes in readings.values() for r in votes])
    lines = []
    for index, region in enumerate(regions):
        votes = readings.get(index, [])
        if region[2] < 1.25 * region[3]:
            votes = [('0' if r[0].strip() in ('o', 'O', '()', 'Q') else r[0], r[1], None) for r in votes]
        text, sure = vote(votes)
        text = settle_words(text, votes)
        letters = re.sub(r'[\W_]', '', text)
        ordinary = any(known(w) and len(w) > 2 for w in text.split()) or bool(re.search(r'\d', letters))
        if not letters or len(votes) < (3 if len(letters) < 3 else 2) or sure < (.6 if len(letters) < 4 else .42 if ordinary else .8):
            if log is not None:
                log.append((region, text, round(sure, 2), len(votes)))
            continue
        text, places = fill_gaps(text, word_places(text, votes), votes, region[3], region[2])
        for part, place in by_colour(pixels, region, text, places):
            lines.append({'text': spell(part), 'x': place[0], 'y': place[1], 'w': place[2], 'h': place[3], 'angle': place[4],
                          'rotation': 0, 'confidence': round(sure * (.6 + .4 * sense(text)), 3), 'readings': votes})
    for index, (b, first, turn) in enumerate(sideways):
        votes = [(first, 1.0, None)] + readings.get(-1 - index, [])
        text, sure = vote(votes)
        if sure < .7 or len(votes) < 3 or sense(text) < .7 or any(overlap(b, [l['x'], l['y'], l['w'], l['h']]) > .3 and l['confidence'] > .75 and len(l['text']) > 3 for l in lines):
            continue
        lines = [l for l in lines if overlap(b, [l['x'], l['y'], l['w'], l['h']]) <= .3]
        lines.append({'text': spell(text), 'x': b[0], 'y': b[1], 'w': b[2], 'h': b[3], 'angle': 0.0, 'rotation': -turn,
                      'confidence': round(sure, 3), 'readings': votes})
    lines = [unadorned(pixels, unticked(pixels, l)) for l in lines]
    lines = [l for l in lines if not re.fullmatch(r'([oO0Il|])\1+', re.sub(r'\W', '', l['text']))]   # rows of rings and bars
    # Bullets, icons and lone letters look right as pictures and would only be in the way as text.
    lines = [l for l in lines if re.sub(r'[\W_]', '', l['text']) and not re.fullmatch(r'\W*[A-Za-z]\W*', l['text'])]
    # Lettering means something; a pattern that merely resembles characters is part of the picture.
    def plainly(text):
        return re.sub(r'[\W_]', '', text)
    numbers = [l for l in lines if re.fullmatch(r'[-+~±]?\s?[₹$€£]?\d[\d.,:/%]*[A-Za-z%$]{0,3},?', l['text'].strip())]
    worded = sum(any(known(w) and len(set(re.sub('[^a-z]', '', w.lower()))) >= 3 for w in l['text'].split()) for l in lines) >= max(1, .25 * len(lines))
    if not worded and len({l['text'] for l in numbers}) < 3:
        return [l for l in lines if l['confidence'] > .9 and len(set(plainly(l['text']).lower())) > 2]
    return [l for l in lines if l in numbers or len(plainly(l['text'])) < 4 and (len(plainly(l['text'])) > 1 or len(lines) > 8)
            or len(plainly(l['text'])) >= 4 and len(set(plainly(l['text']).lower())) > 2]
