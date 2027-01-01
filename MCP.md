# Live Poster Studio MCP

The local `live-poster-studio` MCP server connects an AI agent to the existing
Studio renderer and its 100 editable templates. It runs on demand over stdio;
the web server does not need to be running. No social account credentials are
needed for creating drafts or components.

## Agent connection

`mcp-client.json` contains this machine's exact Python executable and absolute
server path. Import its `live-poster-studio` entry into any client that supports
local stdio MCP servers. Clients with a different config schema must translate
the same command and arguments. Hosted agents that only accept remote HTTP
servers cannot directly launch this local process.

`install-mcp.cjs` registers the entry in detected Cursor, Claude Code, Codex and
project configurations, preserving other entries and creating timestamped
backups. Restart/reload the agent's MCP connections after installation. This
conversation does not automatically acquire newly configured tools.

Existing Codex entries are parsed and checked against the launcher. A stale
command/argument list or malformed TOML stops installation before any changes;
correct or remove the conflicting Studio entry and rerun. Matching entries,
including quoted TOML table names, are preserved.

Dependencies: Python 3.11+ with `requirements-mcp.txt` installed, and Node.js on
PATH. This laptop uses the verified system Python 3.13 installation; its Studio
virtual-environment executable is blocked by Windows application control.

## Creating a post

1. Call `studio_health`, then `studio_design_rules` for current brand rules and
   product truth.
2. Search with `list_post_templates`, then call `get_post_template`.
3. Replace sample copy and adapt the composition. Keep supplied brand assets;
   create a fresh arrangement for each post. A new template gets a fresh seed;
   preserve it when revising that post.
4. Use `component_design_options` and `create_post_component` to make custom
   diagrams, labels, decorations or illustrations. Agents have complete freedom
   to generate components using any tech stack (native SVG primitives, custom masks,
   Python/Pillow/Matplotlib data visualizations, Canvas/Playwright, or 2D vector cutouts).
   Append the returned layers to the project's layers. Reuse saved components
   with `list_post_components` and `get_post_component`; use new layer IDs when
   inserting the same component more than once.
5. Call `create_post_draft` with the complete project and a 1–50 word caption.

Each export saves `project.json`, `post.svg`, `post.png`, `caption.txt` and
`review.json` under a new `mcp-output` folder. Open the draft from **Posts** in the
Studio for visual review, further editing and PNG export. Components are saved under
`mcp-output/components`, with editable JSON and a full-canvas SVG preview.

Example agent request: “Use Live Poster Studio to create a feature announcement.
Read the design rules, create an original editable comparison component, insert
it in a fresh composition, and save a draft with a short caption.”

## Artistic backgrounds

Chromatic Atmospheres are grainy, photographic light backgrounds drawn by the Studio
itself (`lib3d/atmosphere.js`, one full-screen shader). No image service is used. A
background is its settings, so it stays editable in the Studio: **Edit artistic
background** on the layer, or the **Brand** section.

| Tool | Use it for |
| --- | --- |
| `list_artistic_background_presets` | Presets, every setting with its default and limits, standard sizes. Read it first. |
| `create_artistic_background` | `{"preset": "solar-ember"}` plus only what should differ. Returns an ID, a layer and a picture. |
| `update_artistic_background` | Changing it. One light at a time works: `{"lights": {"0": {"x": 0.2}}}`. |
| `randomize_artistic_background` | A new arrangement of the same colours. The same seed gives the same one. |
| `animate_artistic_background` | Slow movement and keyframes. The loop has no seam. |
| `preview_artistic_background` | Another shape or another moment. |
| `save_background_preset` | Keeping the settings for later. |
| `export_artistic_background` | PNG, JPEG, WebP, MP4 or WebM, up to 3840 px. |

Put the returned layer first in `project.layers`. Its `src` is `studio-background:<id>`;
the picture is drawn when the post is previewed or saved, and again without loss for
`post.png`. Files are kept in `mcp-output/backgrounds`.

The Studio has no GSAP of its own. Pages that use GSAP can tween the playhead or any
setting: `const p = atmosphere.player(settings, draw); gsap.to(p, {progress: 1, duration: 12,
ease: 'none', repeat: -1, onUpdate: p.draw})`.

Checks: `node atmosphere-checks.cjs` measures grain, banding, edges, the loop and 4K;
`node atmosphere-ui-checks.cjs` drives the editor; `python -m unittest test_studio_atmosphere`.

## Making 3D objects

Agents can make their own 3D objects and put them on posts. Call `three_d_options`
first: it lists every setting and the rules for code.

| Tool | Use it for |
| --- | --- |
| `create_3d_object` | Text, shapes, the Doom logo, a picture turned into a solid, or a ready-made piece. No code. With `based_on` it adjusts an earlier object: send only what changes, such as one light. |
| `create_3d_model` | Any object written in three.js (r170). The code is an ES module that default-exports an object or a function returning one. |
| `import_3d_model` | A `.glb`, `.gltf`, `.obj`, `.stl` or `.ply` file from Blender, CAD, trimesh or any other tool. |
| `list_3d_objects`, `get_3d_object` | Reusing earlier objects. Returns the original code too. |
| `preview_post` | Seeing the whole post as a picture before saving it. |

Every 3D tool answers with a picture to check and a short layer whose `src` is
`studio-3d:<object_id>`. Append it to `project.layers` and move it with `x`, `y`,
`w` and `h`. `rotateX` and `rotateY` (-85 to 85) turn it in real 3D. The object
itself is put in when the post is previewed or saved, so agents never handle
megabytes of data.

In the Studio these stay live 3D objects: **Tilt in 3D** turns them and **Edit 3D
object** changes the camera, lights and finish. Objects and their code are kept
in `mcp-output/3d`. Models are still: animation is not kept, and the video editor
does not animate them.

Example agent request: "Use Live Poster Studio to build a 3D paper plane in
three.js, light it like a sunset, and put it on a launch announcement."

**How code is kept safe.** The code runs once, in a throwaway browser page with no
network, sign-ins or file access, and is stopped if it takes too long. What is
saved is compressed glTF: shapes, colours and pictures, nothing that can run. A
post made by an agent therefore never runs the agent's code when it is opened.

Needs Google Chrome or Microsoft Edge, and the `playwright` package from
`requirements-mcp.txt`. Without them the other tools still work, and drafts are
saved without `post.png`.

## Making videos

These tools need a running Studio, because each one calls its HTTP API (`/api/video/...`).
Every call needs a sign-in. On the computer that runs the Studio nothing has to be set: the server
writes a key to `.studio-agent-key` in its data folder, and these tools read it and work as DOOM.
For another address, set `STUDIO_URL` and the `STUDIO_TOKEN` of an account there, in the environment,
never in a file here. If the Studio uses `DOOM_STUDIO_DATA`, give the MCP server the same value.

| Tool | API | What it does |
| --- | --- | --- |
| `video_guide` | `GET options` | How a project is written, the cutting tools, the effect groups |
| `find_video_effects` | `GET options` | Search transitions, entrances, loops, camera moves, text animations, looks, shapes |
| `find_scenes`, `use_scene` | `POST scene` | Ready animated scenes: search them, get one as clips to change |
| `scene_parts`, `edit_scene` | `POST scene/things`, `POST scene/change` | What a scene holds (things, colours, tables, words), and changing it: words, colours, chart numbers, pictures, keyframes, own layers |
| `check_video` | `POST check` | The film check: what is wrong and how to mend it, before rendering |
| `list_video_media`, `add_video_media` | `GET media`, `POST upload` | The media library |
| `search_music`, `use_music` | `GET music/search`, `POST music/take` | Openly licensed music and sound effects, with credit |
| `make_music` | `POST music` | New music of an exact length in 12 moods |
| `find_text_designs` | `GET options` (`textDesigns`) | 1,436 text designs; put `design` on a text clip |
| `list_voices`, `voice_controls`, `speak_text` | `GET voices`, `POST voices/speak` | Voices of the installed packs, feelings that mix, fine controls, marks in the text, two voices in one |
| `listen_to_media` | `POST tool` | Words, silences, beats, scene changes |
| `change_media` | `POST tool` | Cut, fit music, clean voice, steady, reverse, slow motion |
| `edit_video` | `POST edit` | Any cutting tool of the editor, several in one go |
| `preview_video` | `POST still` | Moments of the film as pictures |
| `render_video`, `video_render_status` | `POST render`, `GET render/status` | The finished MP4 |
| `open_rendered_video` | `GET project/<file>` | The project behind a finished film |
| `video_templates`, `start_from_template` | `GET options`, `POST template` | 72 ready films (12 kinds × 6 colour ways) in reel, portrait, square or landscape, with your words |
| `import_color_table` | `POST lut` | A `.cube` colour table (LUT) to put on clips with `lut` |
| `render_html` | `POST upload`, `POST render` | HTML (text or a folder) straight to an MP4, every frame drawn by Chrome |
| `preview_html` | `POST stills` | Up to 6 moments of a page as it will be rendered |
| `check_html` | `POST check` | The film check for a page |
| `composition_example` | reads `compositions/` | Working code for a clip of kind `composition` |

The server needs ffmpeg and Chrome or Edge. One film is drawn at a time; up to 8 wait. Voice
packs (`requirements-voice.txt`) are installed by a person in the Voice panel. An agent that
installs nothing can still use music, effects and captions.

### Code compositions

`add_video_media` also takes a self-contained `.glb`; the result lists its `animations` and `triangles`. `composition_example("animated-glb", model_id=...)` returns a clip that plays it. `speak_text` with a `kokoro:` voice returns `phonemes`; set the composition's `speaker` to the id of the audio clip on the timeline to move the mouth.


A clip of kind `composition` carries its own JavaScript module (and optional HTML and CSS) that draws one
frame for any time t: three.js scenes and characters, GSAP motion, Canvas 2D graphics. `video_guide` returns
the contract under `composition`. Use the `clip` field of `composition_example(name)` directly (a walking figure with a bone
rig and `AnimationMixer`, kinetic type with GSAP, an empty canvas). The code runs in an opaque sandbox with restricted resource loads, on the Studio clock, so `preview_video` and `render_video` show the same
frames. Only what is drawn on `ctx.canvas` is captured; the page's own HTML is not drawn yet. Architecture and
limits are in the [composition runtime guide](architecture/composition-runtime.md).

In `change_media`, `voice` changes how speech sounds (14 effects such as radio, robot, deep, echo),
`cutout` takes the background out of a video (about 5 seconds of work per second of film) and the
`reframe` and `speed-curve` cuts of `edit_video` aim a wide video at its subject for a tall frame and
ramp the speed (hero, bullet, montage …). `render_video` takes `size` (as-made, draft, 4k) and `speed`
(fast, normal, best).

## Editing posts, exports, stock, photo AI and teamwork

Editing runs on this computer through `mcp-pro.cjs`, the same actions the editor's buttons use
(`editor-ops.js`), so it needs Node.js. The other tools call the Studio like the video tools and use
the same sign-in (`STUDIO_URL`, `STUDIO_TOKEN`). `studio_health` → `pro_tools` says what works here.

| Tool | API | What it does |
| --- | --- | --- |
| `editing_options` | (local) | Every edit with its settings: align, distribute, group, order, flip, crop, frames, grids, adjust, copy and paste style, text styles, pages, animation, auto layout, components, pen paths, combine shapes, guides; and 11 named sizes |
| `edit_post` | (local) | Runs a list of those edits on a post and returns it, with each step's result |
| `resize_post` | (local) | The design at another size, laid out again |
| `bulk_create_posts` | (local) | Many posts from one design: `{{field}}` in texts, filled from rows or CSV (up to 500) |
| `translate_post` | `POST /api/translate` | Every text on every page in another language, fitted to its box |
| `export_post` | `POST /api/poster/export` | PNG, JPG, PDF (with bleed), MP4, GIF, all pages as ZIP, or HTML code |
| `make_mockup` | `POST /api/poster/mockup` | The post on a phone, laptop, T-shirt, mug, frame or tote |
| `find_stock`, `use_stock` | `/api/library/*` | Free photos, illustrations, icons (as recolourable shapes) and videos, each with its licence and credit |
| `photo_ai_status`, `edit_photo`, `generate_image` | `/api/ai/*` | Erase, generative fill, expand, upscale, new pictures |
| `share_design`, `team_designs` | `/api/team/create`, `invite`, `link`, `list`, `inbox` | Live shared designs, invites by role, share links, mentions and approvals waiting |
| `open_shared_design`, `save_shared_design` | `/api/team/design`, `save` | Edit a shared design; others' changes to other layers are kept |
| `team_comments`, `comment_on_design` | `/api/team/comments`, `comment`, `resolve` | Pinned comments, replies, @mentions, resolve |
| `design_approval` | `/api/team/approval` | Ask for sign-off, approve, ask for changes |
| `plan_post`, `post_calendar` | `/api/team/schedule`, `schedules`, `mark`, `unschedule` | The post calendar. **Plan only: nothing is ever posted or sent.** |

Pictures from `use_stock`, `edit_photo` and `generate_image` are kept in `mcp-output/pictures` and come
back as a layer with `src: "studio-picture:<id>"`, like 3D objects. Every tool fills these in when it
draws, exports or shares the post.

What needs more than this repository: generative fill, smart expand and `generate_image` need
`GEMINI_API_KEY` or an `HF_TOKEN` with GPU time; without them those three say so and the rest work.
Translation is rough unless `DEEPL_API_KEY` or `ANTHROPIC_API_KEY` is set. Upscale is a sharp
resize, not AI. Erase runs LaMa on the server's CPU (a few seconds to about 25 s for a large picture).

## Where drafts appear

Open **Posts** in the Studio. Drafts from agents are listed as "Made by an AI
agent", newest first, showing the latest version of each name. Opening one puts an
editable copy on the canvas; the original stays in `mcp-output`.

## Scope and checks

The tools automate local design and SVG export. They do not generate AI bitmap
images, schedule recurring work, dispatch messages or publish to social media.
An agent supplies the design choices and verified copy; MCP provides the tools.
Only embedded raster images and named Studio assets are accepted as image sources.

Schema validation and text-height warnings are automated. Visual, factual,
font-width, overlap, QR and final brand compliance still require review; saved
reports explicitly mark visual/factual review as NOT_RUN. Template examples
are not approved post content.

`test_studio_mcp.py` checks catalog discovery, validation failures, custom
component persistence, draft round trips, and a real stdio client connection
from another working directory. Test files are written to temporary folders.

Component options include defaults for each type. Text defaults to Segoe UI,
32px, weight 600 and left alignment; ribbons use folded style, fold 20 and
curve 0; stickers use scalloped style and 16 points; shapes default to circles.
Images require an explicit source. Provided overrides are validated rather than
silently replaced. Expected tool failures include actionable validation details.
Regression tests cover all examples/types, overrides, MCP error messages,
installer preservation/idempotency and stale or malformed Codex configuration.
# Data-driven components & Dual Plotting Modes

Studio and `live-poster-studio` MCP provide **two complementary plotting engines**:

1. **Movable Parts (Native SVG)** via `create_post_chart`, `create_post_table`, and `POST /api/chart/svg`:
   - Generates editable Studio layers (bars, lines, points, ticks, labels) that can be dragged/nudge-moved together (`componentId`) or ungrouped to adjust individual elements.
2. **Pro Charts (Matplotlib 300 DPI PNG)** via `matplotlib_plot_options`, `create_matplotlib_plot`, `create_plot`, and `POST /api/plot`:
   - Supports multi-line comparisons, grouped & stacked bars, dual Y-axis charts, OHLC candlesticks, donut allocations, matrix heatmaps, histograms, horizontal/column bars, area fills, and scatter plots.
   - Accepts CSV, Excel/Google Sheets TSV, or JSON arrays with automatic column detection and returns a movable/resizable transparent `image` layer carrying `plotSpec` so Studio UI users can click **Load selected chart** and re-edit data/styling later.

See [DATA_COMPONENTS.md](DATA_COMPONENTS.md) for schemas, Smallcase reference
notes, input validation and examples. Reconnect an existing MCP session to
refresh its tool catalog after this update.
