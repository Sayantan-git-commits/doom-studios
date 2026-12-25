# Running the Studio on a server

The Studio runs the same on Linux as on Windows. This page lists what a server image needs.

## Image

```dockerfile
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg espeak-ng fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY requirements-studio.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements-studio.txt \
    && python -m playwright install --with-deps chromium
COPY . .
RUN python fetch_models.py --captions --voices && python install_fonts.py
ENV DOOM_STUDIO_HOST=0.0.0.0 DOOM_STUDIO_PORT=8770 DOOM_STUDIO_DATA=/data U2NET_HOME=/app/models/u2net
RUN python -c "import rembg; rembg.new_session('u2net')"
EXPOSE 8770
CMD ["python", "studio_server.py"]
```

- Debian's ffmpeg has libvpx and libopus, which video cutouts need (VP9 with transparency).
- `fetch_models.py` checks each file's checksum. Without `--captions`, automatic captions are off;
  without `--voices`, a person installs voices from the Voice panel (into `/data/voices`).
- `install_fonts.py` fetches any open font missing from `fonts/` (OFL, from the Google Fonts
  repository) and builds the stand-ins for Windows fonts. Windows font files are never served.
- Node only has to be on `PATH`: the Studio runs `mcp-render.cjs`, `mcp-pro.cjs` and the browser
  renders with it. `npm ci` is not needed; the polygon library is in `vendor/`.

## Settings

All of them come from the environment (the secret store), never from a file in the image.

| Setting | What it is |
| --- | --- |
| `DOOM_STUDIO_HOST` | `0.0.0.0` in a container. Anything but 127.0.0.1 needs the admin password below, or the Studio will not start |
| `DOOM_STUDIO_ADDRESSES` | The public addresses, comma-separated, e.g. `https://studio.example.com`. Other addresses are refused |
| `DOOM_STUDIO_ADMIN_PASSWORD`, `DOOM_STUDIO_ADMIN_EMAIL` | The admin account |
| `DOOM_STUDIO_DATA` | One folder for accounts, media, exports, drafts and voices. Put it on a persistent volume |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | PostgreSQL; without them a SQLite file in the data folder is used |
| `GEMINI_API_KEY` or `HF_TOKEN` | Generative fill, smart expand, image generation |
| `DEEPL_API_KEY` or `ANTHROPIC_API_KEY` | Good translation (otherwise a rough free one) |
| `PEXELS_API_KEY` | More stock photos and videos (Openverse works without a key) |

The sign-in cookie is marked `Secure` when the proxy sends `X-Forwarded-Proto: https`.

## Agents (MCP)

Agents on another machine set `STUDIO_URL` (https) and `STUDIO_TOKEN` (the session of an account
there). `studio_health` → `pro_tools` lists what works and what does not.

## Before it is open to the internet

- One server process: who is looking at a shared design is kept in memory.
- Passwords are kept as scrypt hashes, and eight wrong tries lock that sign-in for 15 minutes.
- Sign-ups are closed after the owner's account. `DOOM_STUDIO_SIGNUPS=open` opens them.
- No limit on wrong passwords yet, and anyone can create an account.
- Nothing deletes old renders or uploads: watch the size of the data volume.
- Check: `python studio_mcp.py` tools against the deployed address with a test account.
