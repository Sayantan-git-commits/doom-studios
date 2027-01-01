"""MCP tools for the Studio's video editor. Every tool calls the Studio's own HTTP API, so an agent can do what a person does in the editor.

STUDIO_URL   address of a running Studio (default http://127.0.0.1:8770)
STUDIO_TOKEN sign-in token, only when that Studio asks for one; it is read when needed and never stored or shown
"""
import base64
import hashlib
import io
import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote, urlparse

from mcp.server.mcpserver import Image
from mcp.server.mcpserver.exceptions import ToolError

import studio_html
import studio_paths

_sent: dict[tuple[str, str], str] = {}  # (Studio, checksum) -> media id
KINDS = {'transitions': 'trans', 'entrances': 'enter or exit', 'loops': 'move', 'camera': 'camera', 'text': 'tin or tout', 'looks': 'look', 'masks': 'mask'}
FILES = {'.glb', '.mp4', '.mov', '.webm', '.mkv', '.m4v', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.png', '.jpg', '.jpeg', '.webp', '.gif'}
INSTRUCTIONS = (
    'For a video or reel, read video_guide first. To start fast, pick one of video_templates and get its project with start_from_template. Bring files in with add_video_media, find or make sound with search_music, '
    'use_music, make_music and speak_text, choose effects with find_video_effects, and write one project of clips. Cut it with edit_video, '
    'look at several moments with preview_video, then render_video and video_render_status. '
    'For your own moving 3D scenes, characters or motion graphics, put a clip of kind "composition" with your own three.js, GSAP or canvas '
    'code in the project: video_guide explains the contract and composition_example shows working code. '
    'To turn a web page or your own HTML straight into an MP4, use preview_html, check_html and render_html. ')


class _Stay(urllib.request.HTTPRedirectHandler):
    """A token must not follow a redirect to another address."""
    def redirect_request(self, *_):
        return None


_open = urllib.request.build_opener(_Stay).open


def studio_url() -> str:
    url = os.environ.get('STUDIO_URL', 'http://127.0.0.1:8770').rstrip('/')
    at = urlparse(url)
    if at.scheme not in ('http', 'https') or not at.hostname:
        raise ToolError('STUDIO_URL must be an address such as https://studio.example.com')
    if at.scheme == 'http' and os.environ.get('STUDIO_TOKEN') and at.hostname not in ('127.0.0.1', 'localhost', '::1'):
        raise ToolError('Use an https address: a sign-in token must not travel unprotected.')
    return url


def _draw(path: str, body: dict):
    """Everything that draws a film happens on this computer. For a Studio here its server does it; for a hosted one this process
    opens the hosted editor in the Chrome of this computer, so the server is never asked to draw."""
    import studio_render as draw
    base, token, p = studio_url(), os.environ.get('STUDIO_TOKEN', ''), body.get('project')
    try:
        if path == '/render':
            return draw.start(p, base, token, '', body.get('size') or 'as-made', body.get('speed') or 'normal')
        if path == '/still':
            return draw.still(p, body['at'], base, token)
        if path == '/stills':
            return {'pictures': [base64.b64encode(x).decode() for x in draw.stills(p, body['at'], base, token)]}
        if path == '/check':
            return draw.check(p, base, token)
        if path == '/scene':
            return draw.scene(body['name'], base, token)
        if path == '/edit':
            return draw.edit(p, body['steps'], base, token)
        return draw.template(body['template'], body.get('texts'), body.get('shape'), base, token)
    except draw.VideoError as exc:
        raise ToolError(str(exc)) from None


DRAWN = {'/render', '/still', '/stills', '/check', '/scene', '/edit', '/template'}


def call(path: str, body=None, data=None, timeout: int = 600, prefix: str = '/api/video'):
    """One request to the Studio's API (the video part unless prefix says otherwise): JSON comes back as data, a file as bytes."""
    base = studio_url()
    headers = {'Content-Type': 'application/json'} if data is None else {'Content-Type': 'application/octet-stream', 'Content-Length': str(data[1])}
    here = urlparse(base).hostname in ('127.0.0.1', 'localhost', '::1')
    if not here and prefix == '/api/video' and path in DRAWN:
        return _draw(path, body)
    token = os.environ.get('STUDIO_TOKEN') or (studio_paths.agent_key() if here else '')
    if token:
        headers['Authorization'] = 'Bearer ' + token
    sent = data[0] if data else None if body is None else json.dumps(body).encode()
    try:
        with _open(urllib.request.Request(base + prefix + path, data=sent, headers=headers), timeout=timeout) as reply:
            got = reply.read()
            return json.loads(got) if 'json' in reply.headers.get('Content-Type', '') else got
    except urllib.error.HTTPError as exc:
        try:
            why = json.loads(exc.read()).get('error')
        except (ValueError, AttributeError):
            why = None
        raise ToolError(why or f'The Studio answered with error {exc.code}.') from None
    except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
        raise ToolError(f'No Studio answers at {base}. Start it, or set STUDIO_URL. ({getattr(exc, "reason", exc)})') from None


def _short(media: dict) -> dict:
    return {k: media[k] for k in ('id', 'name', 'kind', 'duration', 'width', 'height', 'hasAudio', 'credit', 'animations', 'triangles') if media.get(k) not in (None, '')}


def register(server) -> None:
    @server.tool()
    def video_guide() -> dict:
        """How a video project is written, every cutting tool with its settings, and how many effects there are. Read this first."""
        o = call('/options')
        return {'project': '{name, canvas, clips: [...]} as described here', **o['guide'],
                'cutting_tools_for_edit_video': [{**{k: e[k] for k in ('id', 'needs', 'about')},
                                                  **({'settings': {p['k']: ' | '.join(x['id'] for x in p['options']) if p.get('options') else f"{p['min']} to {p['max']}" for p in e['params']}} if e['params'] else {})} for e in o['edits']],
                'effects': {k: {'count': len(o[k]), 'goes_in': KINDS[k], 'groups': sorted({x['group'] for x in o[k]})} for k in KINDS},
                'text_designs': {'count': len(o['textDesigns']), 'goes_in': 'design, on a text clip', 'groups': list(dict.fromkeys(x['group'] for x in o['textDesigns'])), 'find_with': 'find_text_designs'},
                'blend_modes': o['blends'], 'objects_3d': {'preset': [x['id'] for x in o['objects']], 'made': 'preset "made" with the settings of three_d_options in params'},
                'backgrounds': o['backgrounds'], 'music_moods': o['musicMoods'],
                'speed_curves': {'goes_in': 'ramp on a video or audio clip, {"id": "..."} or {"points": [[0, 0.5], [1, 2]]}', 'ids': [c['id'] for c in o.get('speedCurves', [])],
                                 'note': 'The clip keeps its length and footage; its own sound is muted while a curve is on.'},
                'colour_tables': 'import_color_table gives a table for project.luts; then put "lut": {"id": "...", "amount": 0 to 1} on a clip.',
                'voice_effects': {'use': 'change_media with change "voice" and effect', 'ids': [v['id'] for v in o.get('voiceEffects', [])]},
                'templates': {'count': len(o.get('templates', [])), 'find_with': 'video_templates', 'use': 'start_from_template'},
                'render_choices': 'render_video size: as-made, draft (half size, quick look) or 4k; speed: fast, normal or best.',
                'craft': 'Use two or three kinds of transition in one film, not ten. Keep text inside x .08 to .92 and y .1 to .8, at least 44 px, and on screen long enough to read twice.'}

    @server.tool()
    def composition_example(name: str = '', model_id: str = '') -> dict:
        """Working code for a clip of kind "composition" (your own three.js, GSAP or canvas code, drawn on the Studio clock).
        For animated-glb supply model_id from add_video_media. Without a name: the available examples. With one: its clip settings and full source, to copy and change."""
        folder = studio_paths.ROOT / 'compositions'
        catalog = (folder / 'examples.js').read_text(encoding='utf-8')
        rows = json.loads(catalog.partition('window.DoomCompositionExamples =')[2].strip().removesuffix(';'))
        examples = {row['id']: {k: v for k, v in row.items() if k != 'id'} for row in rows}
        if not name:
            return {'examples': examples, 'then': 'composition_example(name) returns a ready-to-use clip.'}
        if name not in examples:
            raise ToolError(f'There is no example called "{name}". There are: {", ".join(examples)}.')
        source = (folder / f'{name}.js').read_text(encoding='utf-8')
        clip = {'kind': 'composition', **examples[name], 'source': source}
        if name == 'animated-glb':
            if not re.fullmatch(r'[a-f0-9]{32}\.glb', model_id):
                raise ToolError('Give model_id from add_video_media for a GLB file.')
            clip['assets'] = {'model': model_id}
        return {**examples[name], 'clip': clip, 'source': source}

    @server.tool()
    def find_video_effects(kind: str, words: str = '', group: str = '', limit: int = 60) -> dict:
        """Find effects by words, such as "cube left" or "blur soft". kind: transitions, entrances, loops, camera, text, looks or masks.

        An exit uses the same names as an entrance. Give the id in the project, for example "trans": {"id": "...", "d": 0.7}.
        """
        if kind not in KINDS:
            raise ToolError('kind is one of: ' + ', '.join(KINDS))
        wanted = words.lower().split()
        found = [x for x in call('/options')[kind] if (not group or x['group'].lower() == group.lower())
                 and all(w in f"{x['name']} {x['group']}".lower() for w in wanted)]
        return {'found': len(found), 'goes_in': KINDS[kind], 'effects': [{'id': x['id'], 'name': x['name'], 'group': x['group']} for x in found[:max(1, min(limit, 300))]]}

    @server.tool()
    def find_text_designs(words: str = '', group: str = '', limit: int = 40) -> dict:
        """Ready-made looks for text: titles, captions, name bars, quotes, numbers, buttons, labels, lists, neon, 3D, metal, curved, Hindi and more.

        words: name or colour, such as "ticket ember" or "speech bubble". Put the id on a text clip: {"kind": "text", "design": "...", "text": "Your words"}.
        "lines" says how many lines the design is made for; write them with a line break between. Anything else you set on the clip wins over the design.
        """
        designs = call('/options')['textDesigns']
        groups = list(dict.fromkeys(x['group'] for x in designs))
        if group and group.lower() not in [g.lower() for g in groups]:
            raise ToolError('group is one of: ' + ', '.join(groups))
        wanted = words.lower().split()
        found = [x for x in designs if (not group or x['group'].lower() == group.lower()) and all(w in f"{x['name']} {x['group']}".lower() for w in wanted)]
        return {'found': len(found), 'groups': groups, 'designs': found[:max(1, min(limit, 300))]}

    @server.tool()
    def list_video_media(kind: str = '') -> list[dict]:
        """Files in the media library, newest first. kind: video, image, audio, or empty for all."""
        return [_short(m) for m in call('/media')['media'] if not kind or m.get('kind') == kind]

    @server.tool()
    def add_video_media(file: str) -> dict:
        """Put a self-contained GLB, video, picture or sound file from this computer into the media library and get its id. Only add files the user asked you to use."""
        path = Path(file).expanduser()
        if path.suffix.lower() not in FILES:
            raise ToolError('Only video, picture and sound files can be added.')
        if not path.is_file():
            raise ToolError(f'There is no file at {file}')
        with path.open('rb') as fh:
            return _short(call('/upload?name=' + quote(path.name), data=(fh, path.stat().st_size)))

    def html_film(html: str, folder: str, seconds: float, width: int, height: int, fps: int, name: str) -> tuple[dict, list[str]]:
        if fps not in (24, 25, 30, 50, 60):
            raise ToolError('fps is 24, 25, 30, 50 or 60.')
        known: set[str] | None = None

        def upload(file: str, data: bytes) -> str:
            nonlocal known
            key = (studio_url(), hashlib.sha256(data).hexdigest())
            if key in _sent and known is None:
                known = {m['id'] for m in call('/media')['media']}
            if key not in _sent or _sent[key] not in known:  # the same picture is not sent again for every preview
                _sent[key] = call('/upload?name=' + quote(file), data=(io.BytesIO(data), len(data)))['id']
                if known is not None:
                    known.add(_sent[key])
            return _sent[key]
        try:
            return studio_html.Project(html, folder).convert(upload, name, seconds, width, height, fps)
        except studio_html.HtmlError as exc:
            raise ToolError(str(exc)) from None

    @server.tool()
    def render_html(html: str = '', folder: str = '', seconds: float = 0, width: int = 0, height: int = 0, fps: int = 30,
                    size: str = 'as-made', speed: str = 'normal', name: str = '') -> dict:
        """HTML straight to an MP4. Chrome draws every frame of the page, so CSS, GSAP, three.js, canvas, SVG, Lottie, <video> and glass blur look as in the browser.
        Ask video_render_status with the id for the finished file. preview_html shows moments first; check_html finds mistakes.

        Give html (the whole page as text), or folder (a folder with index.html and its files), or both: html as the page, folder for its files.
        Any page works: then give seconds, and width and height (1920 x 1080 without them).
        A page may say these itself, on its root: data-composition-id="main" data-duration="12" data-width="1080" data-height="1920", with one paused timeline in
        window.__timelines["main"]. Elements with data-start and data-duration show only then. data-composition-src="scenes/a.html" mounts another file as a scene.
        <audio data-start data-duration data-volume data-fade-in data-fade-out loop> is mixed in, with its data-fx-chain (EQ, compressor, limiter, gate, delay, reverb, chorus and more); so is a <video data-has-audio="true">.
        Everything runs on the film's clock: GSAP, CSS animations and transitions, Web Animations, requestAnimationFrame(t), setTimeout, setInterval, and the event "hf-seek" (detail.time).
        Prefer a timeline to timers: a page with setTimeout, setInterval or requestAnimationFrame is drawn by one browser, so it takes longer.
        <iframe> shows a file of the folder or its srcdoc, moving; a page on the web (https) comes in as a still picture.
        gsap and three are here; other libraries and fonts load from jsdelivr, unpkg, cdnjs and Google Fonts, or from the folder.
        size: as-made, draft (half size, quick) or 4k. speed: fast, normal or best. Only use folders the user asked you to use."""
        project, notes = html_film(html, folder, seconds, width, height, fps, name)
        return {**call('/render', {'project': project, 'size': size, 'speed': speed}), 'notes': notes, 'canvas': project['canvas'], 'seconds': project['clips'][0]['duration']}

    @server.tool(structured_output=False)
    def preview_html(moments: list[float], html: str = '', folder: str = '', seconds: float = 0, width: int = 0, height: int = 0) -> list:
        """See up to 6 moments (seconds) of a page exactly as render_html will draw them. The same html, folder, seconds, width and height as there."""
        if not 1 <= len(moments) <= 6:
            raise ToolError('Give 1 to 6 moments.')
        project, notes = html_film(html, folder, seconds, width, height, 30, '')
        pictures = call('/stills', {'project': project, 'at': moments})['pictures']
        return ([' '.join(notes)] if notes else []) + [part for at, p in zip(moments, pictures) for part in (f'At {at:g} s:', Image(data=base64.b64decode(p), format='jpeg'))]

    @server.tool()
    def check_html(html: str = '', folder: str = '', seconds: float = 0, width: int = 0, height: int = 0) -> dict:
        """Watch a whole page before rendering it: words off the picture, too small or too short to read, empty or frozen pictures, code that fails."""
        project, notes = html_film(html, folder, seconds, width, height, 30, '')
        return {**call('/check', {'project': project}), 'notes': notes}

    @server.tool()
    def search_music(words: str, sound_effects: bool = False) -> dict:
        """Find music, or sound effects, that fits: "calm piano", "festive indian", "whoosh".

        Looks in the library first, then among openly licensed tracks that may be used in advertising. Use few, plain words.
        Add one with use_music. needsCredit means its credit line must be posted with the video.
        """
        got = call(f"/music/search?q={quote(words)}{'&sounds' if sound_effects else ''}")
        return {'library': [_short(m) for m in got['library']],
                'tracks': [{k: t[k] for k in ('id', 'title', 'artist', 'seconds', 'licence', 'needsCredit', 'genres', 'tags', 'page')} for t in got['tracks']]}

    @server.tool()
    def use_music(track_id: str) -> dict:
        """Put a track from search_music into the media library. Its credit is remembered and comes back with the finished video."""
        return _short(call('/music/take', {'id': track_id})['media'])

    @server.tool()
    def make_music(mood: str, seconds: float, version: int = 1, bpm: float = 0) -> dict:
        """Write new instrumental music of an exact length, free to use anywhere. video_guide lists the moods; another version number gives another piece."""
        return _short(call('/music', {'mood': mood, 'seconds': seconds, 'seed': version, **({'bpm': bpm} if bpm else {})})['media'])

    @server.tool()
    def list_voices(language: str = '', words: str = '', tone: str = '', limit: int = 40) -> dict:
        """Voices that can speak now. language such as "Hindi", tone female or male. Voice packs are installed by a person in the editor's Voice panel."""
        got = call('/voices')
        found = [v for v in got['voices'] if v['ready'] and language.lower() in v['language'].lower() and words.lower() in v['name'].lower() and (not tone or v.get('tone') == tone)]
        return {'found': len(found), 'voices': [{k: v[k] for k in ('id', 'name', 'language', 'tone') if v.get(k)} for v in found[:max(1, min(limit, 200))]],
                'packs': [{k: p[k] for k in ('label', 'language', 'count', 'licence', 'ready')} for p in got['packs']]}

    @server.tool()
    def speak_text(voice: str, text: str, feelings: dict[str, float] | None = None, controls: dict[str, float] | None = None, blend: dict[str, float] | None = None,
                   manner: dict[str, float] | None = None, pronounce: dict[str, str] | None = None, speed: float = 1, pitch: float = 0) -> dict:
        """Say text with a voice from list_voices. Gives a sound for track a2; its duration tells you how long the pictures must be.

        Hindi voices take Devanagari, Hinglish ("aaj hum portfolio dekhenge"), numbers, rupees and dates; read_as shows the words as they were read.
        feelings mix into one delivery, amounts 0 to 1.5: {"happy": 0.6, "confident": 0.4}. voice_controls lists the feelings and the fine controls.
        Marks in the text change it on the way: "[sad .6] Paisa gaya. [pause .4] [hopeful] Par *seekh* mil gayi. [/] Chalo shuru karein."
        controls come on top: {"speed": 0.95, "melody": 1.2, "breath": 0.1}. blend makes a voice between voices: {"kokoro:af_heart": 0.3};
        manner borrows only another voice's way of speaking. Both need a kokoro: voice.
        If a name is read wrongly, give pronounce, for example {"DOOM": "ऐसरैक्स"}.
        Feelings are strongest with kokoro: voices; the others follow only speed, pitch, melody, pauses and volume. For adverts, .4 to .7 sounds natural.
        """
        fine = {**({'speed': speed} if speed != 1 else {}), **({'pitch': pitch} if pitch else {}), **(controls or {})}
        got = call('/voices/speak', {'voice': voice, 'text': text, 'feelings': feelings or {}, 'controls': fine, 'blend': blend or {}, 'manner': manner or {}, 'pronounce': pronounce or {}})['media']
        return {**_short(got), 'read_as': got.get('readAs', ''), 'phonemes': got.get('phonemes', [])}

    @server.tool()
    def voice_controls() -> dict:
        """The feelings a voice can have, what each one changes, and the fine controls with their limits. Use the names in speak_text."""
        got = call('/voices')
        return {'feelings': {f['id']: {k: round(v, 2) for k, v in f['how'].items() if abs(v - n[k]) > .001} for n in [{c['id']: c['neutral'] for c in got['controls']}] for f in got['feelings']},
                'controls': {c['id']: {k: c[k] for k in ('neutral', 'min', 'max')} for c in got['controls']},
                'marks': '[happy .6 + calm .4] from here on, [/] back to the start, [pause .5] silence, *word* stress'}

    @server.tool()
    def listen_to_media(media: str, find: str, start: float = 0, duration: float = 0, language: str = '') -> dict:
        """Measure a file so cuts can be placed well. find: words (what is said, with times), silences, beats (music) or scenes (cuts in a video). Times count from the start of the file part."""
        if find not in ('words', 'silences', 'beats', 'scenes'):
            raise ToolError('find is words, silences, beats or scenes.')
        return call('/tool', {'tool': find, 'media': media, 'in': start, **({'duration': duration} if duration else {}), **({'language': language} if language else {})})

    @server.tool()
    def change_media(media: str, change: str, start: float = 0, duration: float = 0, length: float = 0, effect: str = '') -> dict:
        """Make a new file from part of another; the original stays. change: cut, fit-music (music ended on the beat after `length` seconds),
        clean-voice, even-volume, take-out-sound, stabilise, reverse, boomerang, smooth-slow,
        voice (a voice effect; effect: robot, deep, high, monster, chipmunk, echo, hall, cave, radio, telephone, megaphone, alien, whisper or underwater),
        or cutout (the background of a video taken away: a see-through WebM, at most 20 seconds, about 5 seconds of work per second).

        To keep a face or subject in frame when the video is another shape than the canvas, use edit_video with {"op": "reframe", "clip": "..."}."""
        if change == 'voice' and not effect:
            raise ToolError('Say which voice effect, for example effect="radio".')
        return _short(call('/tool', {'tool': change, 'media': media, 'in': start, **({'duration': duration} if duration else {}), **({'length': length} if length else {}),
                                     **({'effect': effect} if effect else {})})['media'])

    @server.tool()
    def edit_video(project: dict, steps: list[dict]) -> dict:
        """Run cutting tools on a project and get the changed project back. Nothing is rendered.

        Each step: {"op": "<id from video_guide>", "clip": "<clip id>", "at": <second on the timeline>, ...settings}. Give clips an "id" so
        steps can name them. Examples: {"op": "remove-silences", "clip": "talk"}, {"op": "captions", "clip": "talk"}, {"op": "split", "clip": "a", "at": 3.2}.
        """
        return call('/edit', {'project': project, 'steps': steps})

    @server.tool(structured_output=False)
    def preview_video(project: dict, moments: list[float]) -> list:
        """See up to 6 moments (seconds) of the film exactly as they will be rendered. Look at the middle of each transition and at every text."""
        if not 1 <= len(moments) <= 6:
            raise ToolError('Give 1 to 6 moments.')
        return [part for at in moments for part in (f'At {at:g} s:', Image(data=call('/still', {'project': project, 'at': at}), format='jpeg'))]

    @server.tool()
    def check_video(project: dict) -> dict:
        """Watch the whole film before rendering it and list what is wrong: words off the picture, too small, too short to read or hard to see, clips on
        top of each other, empty or frozen pictures, sound that outlasts the film, missing files, code that fails. Mend every error and warning, then check again."""
        return call('/check', {'project': project})

    @server.tool()
    def find_scenes(words: str = '', limit: int = 40) -> dict:
        """Ready-made animated scenes: transitions, captions, moving titles, charts, maps, 3D, shader backgrounds, name bars, phone and app demos, logos.
        Give words such as "bar chart", "caption" or "3d logo". Then use_scene(name) gives the clip."""
        rows = json.loads((studio_paths.ROOT / 'scenes' / 'index.json').read_text(encoding='utf-8'))['scenes']
        want = words.lower().split()
        hits = [r for r in rows if all(w in f"{r['name']} {r['title']} {r['about']} {' '.join(r['tags'])}".lower() for w in want)]
        return {'found': len(hits), 'scenes': [{k: r[k] for k in ('name', 'title', 'about', 'width', 'height', 'duration', 'clear')} for r in hits[:max(1, min(limit, 200))]],
                'note': 'clear: true means it lies over other pictures; the others fill the frame.'}

    @server.tool()
    def use_scene(name: str) -> dict:
        """A ready scene as clips to put in project.clips. Change its words, numbers and colours in the clip's params ("settings" lists them); everything else in it, chart data and pictures included, with scene_parts and edit_scene. Set start and duration.
        Never leave its sample words or sample numbers in a finished film."""
        return call('/scene', {'name': name})

    @server.tool()
    def scene_parts(project: dict, clip: str = '', at: float | None = None) -> dict:
        """What is in one scene (a clip of kind "composition") and can be changed without touching its code: the things it shows at a moment (texts, pictures,
        shapes, words drawn on a canvas and the objects of a 3D scene, each with a ref, place and look; "on" says canvas or 3d), every colour it uses, the tables of numbers and words behind its charts, and words written in its code.
        clip: the clip's id (the first scene when left out). at: seconds into that clip (its middle when left out)."""
        return call('/scene/things', {'project': project, 'clip': clip, 'at': at})

    @server.tool()
    def edit_scene(project: dict, steps: list[dict], clip: str = '') -> dict:
        """Change a scene, or add motion design to it, and get the changed project back. Look at scene_parts first and at preview_video after.

        Steps, in order. Name a thing by "ref" from scene_parts, or by "find": words it shows. "at" (seconds into the clip) says when it can be seen.
        {"op": "text", "find": "Monthly Revenue", "to": "Sales 2027"}          new words, in the scene's own font and movement
        {"op": "color", "from": "#326fa8", "to": "#ff914d"}                    a colour everywhere in the scene
        {"op": "table", "key": "revenueData", "value": [4, 9, 16, 12, 20, 31]}  a chart's own numbers: the whole list, in the same form
        {"op": "word", "from": "Ship it today", "to": "Out now"}               words drawn by the code
        {"op": "picture", "find": "logo", "media": "<id of a picture>"}        another photo or logo
        {"op": "set", "find": "Revenue", "values": {"x": 40, "scale": 1.2, "color": "#ffffff", "keys": {"opacity": [{"t": 0, "v": 0}, {"t": 1, "v": 1, "e": "out"}]}}}
        {"op": "layer", "layer": {"type": "text", "text": "Hello", "x": 540, "y": 300, "size": 120, "each": "letters", "in": {"id": "pop", "gap": 0.05}}}
        {"op": "remove", "ref": "a ref"}                                       take a layer away, or put a thing back as the scene made it

        A thing with "on": "canvas" takes words, look and place but no keys or movements. A 3D object takes x, y, scale, rot, rx, ry, fill, opacity, image, keys, in, out and loop.

        Layer types: text, rect, ellipse, line, star, polygon, path (d: [[x, y] or [x, y, inX, inY, outX, outY]]), image (image: media id), group.
        Values for both: x, y (pixels of the scene; for a thing of the scene they are a shift), scale, sx, sy, rot, rx, ry, opacity, blur, color, fill, fill2, angle, strokeColor,
        stroke, trimA, trimB (0 to 1: how much of a line is drawn), size, font, weight, spacing, line, align, radius, w, h, shadow, cropL/R/T/B (percent), ax, ay, hide.
        Layers also have name, start, end and parent (the id of a layer they follow). keys: {value: [{t, v, e}]}, t in seconds of the scene, e an ease or [x1, y1, x2, y2].
        in and out: {id, d, at, gap, ease}; loop: {id, much}. video_guide ("composition", then "edit") lists their names. For an empty scene to design on, video_guide has the clip."""
        return call('/scene/change', {'project': project, 'clip': clip, 'steps': steps})

    @server.tool()
    def render_video(project: dict, size: str = 'as-made', speed: str = 'normal') -> dict:
        """Start making the MP4. Takes a few seconds for each second of film; ask video_render_status with the id until it is done. Nothing is published.

        size: as-made (the canvas size), draft (half size and fast, to check a cut quickly) or 4k (the long side 3840 px; takes longer).
        speed: fast, normal or best (slower, a little cleaner)."""
        return call('/render', {'project': project, 'size': size, 'speed': speed})

    @server.tool()
    def video_templates(words: str = '', kind: str = '') -> dict:
        """Ready-made reels to start from: a moving background, titles with animations and transitions, about 7 to 12 seconds.
        Each has the lines of text it shows, in order; start_from_template changes them. kind: Launch, Sale, Quote, Tips, Event, Team, Proof, Greeting or Story."""
        wanted = words.lower().split()
        found = [t for t in call('/options').get('templates', []) if (not kind or t['group'].lower() == kind.lower())
                 and all(w in f"{t['name']} {t['group']} {t['about']} {t['id']}".lower() for w in wanted)]
        return {'found': len(found), 'templates': found[:80]}

    @server.tool()
    def start_from_template(template: str, texts: list[str] | None = None, shape: str = 'reel') -> dict:
        """A full video project from a template, ready for edit_video, preview_video and render_video.

        texts: new words for the template's lines, in the order video_templates lists them (an empty string keeps a line; a line may
        hold a line break where the template has one). shape: reel (9:16), portrait (4:5), square or landscape (16:9)."""
        return call('/template', {'template': template, 'texts': texts or [], 'shape': shape})

    @server.tool()
    def import_color_table(file: str, name: str = '') -> dict:
        """Read a .cube colour table (LUT) file from this computer for a project.

        Put the result in project.luts under the id it gives, then add "lut": {"id": that id, "amount": 1} to each clip that should use it.
        Only use files the user asked you to use."""
        path = Path(file).expanduser()
        if path.suffix.lower() != '.cube' or not path.is_file():
            raise ToolError('Give the path of a .cube file.')
        if path.stat().st_size > 40_000_000:
            raise ToolError('That file is too big for a colour table.')
        table = call('/lut', {'text': path.read_text(encoding='utf-8', errors='replace'), 'name': name or path.stem})
        key = 'lut-' + re.sub(r'[^a-z0-9]+', '-', (name or path.stem).lower()).strip('-')[:30]
        return {'id': key, 'table': table, 'how': f'project["luts"]["{key}"] = table; clip["lut"] = {{"id": "{key}", "amount": 1}}'}

    @server.tool()
    def video_render_status(render_id: str, save_as: str = '') -> dict:
        """How far a render is. When it is done, save_as (a new .mp4 path) also copies the film there. `credits` must be posted with the video."""
        if urlparse(studio_url()).hostname in ('127.0.0.1', 'localhost', '::1'):
            got = call('/render/status?id=' + quote(render_id))
        else:
            import studio_render
            try:
                got = studio_render.status(render_id)
            except studio_render.VideoError as exc:
                raise ToolError(str(exc)) from None
        if got.get('status') == 'done':
            if save_as:
                to = Path(save_as).expanduser()
                if to.suffix.lower() != '.mp4' or to.exists() or not to.parent.is_dir():
                    raise ToolError('save_as must be a new .mp4 file in a folder that exists.')
                to.write_bytes(call('/download/' + quote(got['file'])))
                got['saved'] = str(to)
            got['open_in_editor'] = studio_url() + '/video.html, then Exports, then "Open in the editor"'
            got['url'] = studio_url() + got['url']
        return got

    @server.tool()
    def open_rendered_video(file: str) -> dict:
        """The project behind a finished film, so it can be changed and rendered again."""
        if not re.fullmatch(r'[\w .()-]{1,160}\.mp4', file):
            raise ToolError('Give the file name that video_render_status returned.')
        return call('/project/' + quote(file))
