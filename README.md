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
- **Code scenes:** videos written in HTML, GSAP, canvas or three.js run in Doom's own engine ([COMPOSITIONS.md](COMPOSITIONS.md)).
- **Agents:** the same tools over MCP ([MCP.md](MCP.md)).

The character is `lib3d/doom.js`. `node brand/make-brand.cjs` draws the logo, icon and login film from it again.
Server set-up is in [DEPLOY.md](DEPLOY.md). Checks are the `*-checks.cjs` and `test_*.py` files.

Fonts are under their own open licences in `fonts/licences`. GSAP and three.js keep their own licences.
