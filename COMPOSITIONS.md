# Composition runtime

Open the video editor from this worktree. The **3D** panel offers **Walking figure**, **Kinetic type** and **Empty canvas**. Select a clip to edit its registered parameters or apply source changes. Save the project JSON to keep the editable source, local time mapping, assets and overrides. Media ids reference the current Studio library. The walk demo requires no uploaded media.

## Compose a scene

The MCP tool `composition_example(name)` returns a complete `clip`. Give each clip a stable id. This Python example assumes the client has exposed the MCP function as a callable.

```python
walk = composition_example("walker")["clip"]
title = composition_example("kinetic-type")["clip"]
title.update(id="title", start=0, duration=4, params={"text": "One step|at a time.", "size": 116})
walk.update(id="walk", start=0, duration=4, children=[title])
project = {"version": 1, "name": "DOOM Walk Cycle", "endCard": False,
           "canvas": {"preset": "reel", "width": 1080, "height": 1920, "fps": 30},
           "clips": [walk]}
```

A child is a composition in the parent's coordinates. Its track is ignored. Children draw in array order above the parent's canvas. Each child uses a separate sandbox. The host combines the bitmaps before the parent clip's timeline effects. The editor shows timing, position, scale, opacity and registered parameters for active children. A child's source is editable in the project document or through a command.

Each level maps the local time through offset, speed or remap, loop, reverse and source in-point. The mapped time determines which children are active on the half-open interval from start to start plus duration. Splits keep the original source duration and advance the second clip's offset. Child centres are fractions of parent width and height. Scale is relative to parent width and preserves aspect ratio. There are at most four levels and 24 nodes including the root per tree.

## Use a web page as the picture

Set `capture` to `dom` and give `html` and `css`. The page is drawn as Chrome draws it, transparent where it has no background. Move it with GSAP, CSS or Web Animations. The example `page` is a start. For Hindi, load `Poppins-Bold.ttf`; Inter has no Devanagari. See HTML to MP4 below for what is drawn.

## Change a scene without its code

Click a thing in the preview and change it on the right, or open **Motion** for layers, keyframes and the speed graph. Agents use `scene_parts` and `edit_scene`. Everything is kept in `clip.edit`, apart from the code, so it can always be put back:

- `colors` `{"#old": "#new"}`, `tables` (chart data by key) and `words` are written into the code before it runs (`source` in `libs/composition/motion.js`).
- `texts` and `parts`: a thing is named `~12` (the 12th element of the written page) or `~12>0.2` (a child its script made). A part has a place, size, look, `keys`, `in`, `out` and `loop`; `stage.js` lays them over each frame in the sandbox and takes them off before the next one.
- `layers`: own text, shapes, paths, pictures and groups, with `start`, `end` and `parent`.

Times are seconds of the scene. Words and pictures a script draws on a 2D canvas have refs such as `^0.1.Hello` (canvas 0, the second time in one drawing that it writes "Hello") and take text, colour, font, size, place, turn and another picture; they hold no keyframes, because many scenes draw them only once. Objects of a three.js scene have refs such as `@0>2.1` and take place (pixels of the picture), size, turn, colour, opacity, another picture and every keyframe and movement. What one shader computes is one picture: only its settings and colours can be changed. `libs/composition/drawn.js` does this. If the code of a scene is rewritten, the numbers in `~12` may mean other elements.

`node scene-edit-checks.cjs [data|mouse|panel|render]` checks this with a real mouse and compares the preview with the renderer.

## HTML to MP4

In the editor: 3D panel, Code compositions, Open an HTML folder, then Export. For agents: `preview_html`, `check_html` and `render_html`, with `html` (the page as text), `folder` (with `index.html`) or both.

- **Any page** works with `seconds`, `width` and `height`. A page can also say these itself on its root, in the format HyperFrames uses: `data-composition-id`, `data-duration`, `data-width`, `data-height`, clips with `data-start` and `data-duration`, scene files with `data-composition-src`, variables, and one paused timeline in `window.__timelines[id]`.
- **Drawing:** `studio_render.py` opens the editor in a hidden Chrome, moves the page to each frame's time and takes a real screenshot of it (`photograph` in `host.js`, `pose` in `sandbox.js`). So `<video>`, `backdrop-filter`, masks and every other style are as in the browser. In 4K the page itself is drawn in 4K.
- **Speed:** films of 4 s and more are shared between up to 3 browsers, except pages that use `requestAnimationFrame`, whose frames may depend on the one before.
- **Sound:** `<audio>` and `<video data-has-audio="true">` go on the audio tracks with start, trim, speed, volume, fades and the `volume` lane of `data-automation`. `loop` repeats without a gap. `data-fx-chain` is carried over: every effect is written as ffmpeg filters by `studio_sound.py`, with curves for the frequency, gain and Q of gain and EQ; a `data-audio-group` adds its chain and volume to each member. Effects are heard in the MP4, not in the editor's preview. Left out with a note: `rate` lanes and the curves of other effects.
- **From the web:** `studio_html.py` fetches scripts, style sheets, fonts and pictures from a short list of public hosts and puts them in the project. Nothing else is fetched, except a web page in an `<iframe>`. The page itself has no network. The editor's folder button does not fetch: put the files in the folder.
- **Where:** on the computer that asks. For a hosted Studio (`STUDIO_URL`) the agent's MCP process opens the hosted editor in the local Chrome and sends the finished film. Export in the browser of a hosted Studio cannot take screenshots: it copies the page into an SVG, without shadow DOM. `backdrop-filter` is added there by drawing what lies behind each pane first (`picturePage`); a pane that is rotated, or made by `::before` or `::after`, is not.
- **Timers:** `setTimeout` and `setInterval` ring on the film's clock (`playForward` in `sandbox.js`). Such a page only runs forward: for an earlier moment it is loaded again, and a jump ahead plays every frame between.
- **`<iframe>`:** a file of the folder, or `srcdoc`, is a page of its own inside the page, on the same clock. A page on the web (https) is opened once in a clean Chrome and shown as a still picture; addresses on this computer or its network are refused. An `<iframe>` made by the page's own code is not drawn.

`python html-render-checks.py [marked|plain|rules|shared|web|timers|framed|sound|glass]` renders over MCP and measures every frame of the MP4.

## Animated GLB characters and lip sync

Upload a self-contained `.glb` (one buffer, embedded PNG, JPEG or WebP textures, no Draco, Meshopt, KTX2, sparse accessors or instancing, at most 32 MiB and 400,000 triangles). `studio_glb.py` checks it without running anything and stores it as media of kind `model` with its animation names and lengths. Adding it to the timeline makes a composition from the `animated-glb` example with `assets.model` set to that media id. The poster import path (`packModel`) is unchanged and still freezes the pose.

`readAnimatedGLB` in `lib3d/model-file.js` keeps the hierarchy, skins, morph targets and clips. The example plays the chosen clip through `ctx.mixer`, so any frame is set from t alone.

A Kokoro line from `speak_text` now carries `phonemes`: `[{phone, start, end, part}]` in seconds of the saved WAV, taken from the model's own duration output after trimming and pauses. Choose that audio clip under **Lip sync** (field `speaker` on the composition). For each frame the editor reads the audio clip's start, in-point, speed, mute and track state and passes `ctx.speech`: `null` at rest, otherwise `{shape, other, mix}` with shapes A, E, O, U, MBP, FV, L, S, K. The example drives morph targets named `viseme_<shape>` (or the Oculus names `viseme_aa`, `viseme_PP`…) and falls back to `jawOpen`.

The check `character-browser-checks.cjs` builds an original rig in the page (`character-fixture.cjs`: skinned body, head, blinking eyes, brows, earrings, waving hand and nine mouth targets), uploads it, speaks a Hindi line with `kokoro:hf_alpha`, links it and renders a captioned MP4. Kokoro timing is the model's prediction for its own audio. It has not been compared with a forced aligner, and Piper voices return no timing.

## Apply an edit in the current editor

```js
const editor = window.DoomVideo;
const baseRevision = editor.revision;
const revision = editor.apply([
  { op: 'set', id: 'walk', values: { params: { shirt: '#ef6461' } } },
  { op: 'set', id: 'walk/title', values: { params: { text: 'Keep moving.', size: 108 } } }
], { baseRevision });
```

- `set` replaces the specified fields. Send the complete value of a dictionary such as `params`. Use null to clear an optional field.
- `append` accepts a parent id and a complete `child` composition. `remove` accepts a root or nested id.
- A batch of up to 100 edits runs on a draft and makes one undo entry when the project changes. Invalid layers, missing media and locked tracks reject the batch. Re-read the current project after a `REVISION_CONFLICT`. An editor revision is local to that page.
- Validation checks the document and source contract. A runtime error can still occur during setup or drawing. Use Undo to restore the last working version.
- Remote agents currently exchange entire project documents via MCP. There is no shared live editor session or persistent server revision.

## Authoring and limits

Draw on `ctx.canvas`. Return promises for setup and register asynchronous resources with `ctx.ready`. Each seek must set the complete pose at the given time. Use `ctx.random(key)` for independent per-frame decisions. Register mixers, GSAP timelines and uniforms with the SDK. Call `ctx.removeTimeline(tl)` when replacing a timeline during live edits. The master clock cannot make asynchronous external events, accumulated state, or arbitrary code deterministic.

The sandbox uses an opaque iframe and a restrictive CSP. The host receives a private port from the expected frame and fetches declared media. A headless render adds request filtering and a job timeout. These limits do not provide per-clip CPU or memory isolation. Review untrusted projects before opening them locally. A non-yielding script can still stall an editor tab. Only canvas pixels, including WebGL, are exported.

## Verification

Use an isolated Studio data directory. Set `DOOM_STUDIO_PORT`, `STUDIO_URL` and `DOOM_STUDIO_DATA` consistently for the server and checks. Start `python studio_server.py`. Use the existing Node Playwright installation, Chrome and FFmpeg with ffprobe available on PATH. Pass an existing writable output directory to retain the demo and perform the file round trip.

```text
node composition-checks.cjs
node video-cuts-checks.cjs
node composition-browser-checks.cjs <output-directory>
node video-editor-checks.cjs
python -m pytest -q -p no:cacheprovider server/tests/features/video server/tests/mcp server/tests/features/skills
```

The browser check writes `walk.doom.json`, `walk.mp4`, `demo.jpg` and diagnostic stills. It compares a server still and a decoded MP4 frame with the editor at 2.5 seconds. Differences are mean absolute RGB channel values after resizing to 270 by 480. A fresh browser context exercises a separate page on the same machine. This does not establish cross-GPU pixel equality.
