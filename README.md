# Doom Studios

Make posts, 3D objects and videos in the browser, on your own computer or your own server.
Its mascot is Doom, an original character: black mask, rewind and play eyes, a film clapper for a crown.

## Start

    pip install -r requirements-studio.txt
    npm ci
    python fetch_models.py --captions --voices
    python studio_server.py

Open http://127.0.0.1:8770/. On Windows, `Start Doom Studios.bat` does the last step.
FFmpeg and Node have to be on `PATH`. The first account made is the owner; after that, sign-ups are closed.

## What it does

- **Poster:** layers, templates, charts, 3D objects, background removal, image import, PNG, JPG, PDF and SVG.
- **Video:** timeline, transitions, effects, moving text, captions, voices, music, MP4 export.
- **Ready scenes:** 411 animated scenes (charts, captions, titles, 3D, maps, transitions) to add and change.
- **Change a scene by hand:** click words, pictures or shapes in the preview; set colours, chart numbers and movement beside it.
- **Motion design:** text, shapes, drawn lines and pictures as layers, with keyframes, a speed graph, ready movements and groups (the Motion button under the preview).
- **Film check:** Doom watches the film and lists what to fix before the export.
- **Code scenes:** videos written in HTML, GSAP, canvas or three.js run in Doom's own engine ([COMPOSITIONS.md](COMPOSITIONS.md)).
- **HTML to MP4:** a web page or your own HTML becomes a film, drawn frame by frame by Chrome, from the editor or by an agent.
- **Agents:** the same tools over MCP ([MCP.md](MCP.md)).

The character is `lib3d/doom.js`. `node brand/make-brand.cjs` draws the logo, icon and login film from it again.
Films are made on the laptop that has the Studio open, also when the Studio runs on a server.
Server set-up is in [DEPLOY.md](DEPLOY.md); for Oracle's free server see [deploy/ORACLE.md](deploy/ORACLE.md). Checks are the `*-checks.cjs` and `test_*.py` files.

Fonts are under their own open licences in `fonts/licences`. GSAP and three.js keep their own licences.
The ready scenes come from the HyperFrames registry (Apache-2.0); see `scenes/NOTICE`.

## Licence

The code of Doom Studios is under the [MIT licence](LICENSE). Scenes, fonts, three.js and GSAP keep the licences of their makers: see [THIRD-PARTY.md](THIRD-PARTY.md).

Website: https://doom-studios.vercel.app
