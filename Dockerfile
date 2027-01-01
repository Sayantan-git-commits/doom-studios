# Doom Studios for a server, Intel or ARM (Oracle's free server is ARM). Built on the server by deploy/setup.sh.
FROM node:22-slim AS node

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg espeak-ng fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji ca-certificates libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers U2NET_HOME=/app/models/u2net HF_HOME=/app/models/huggingface PYTHONUNBUFFERED=1
COPY requirements-studio.txt .
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements-studio.txt \
    && python -m playwright install --with-deps chromium
# The voice, caption and photo models change rarely: their own layer, so an update of the Studio does not fetch them again.
COPY fetch_models.py studio_*.py ./
RUN python fetch_models.py --captions --voices && python -c "import rembg; rembg.new_session('u2net')"
COPY . .
RUN python install_fonts.py \
    && useradd --create-home --uid 1000 doom && mkdir -p /data && chown doom /data
USER doom
ENV HOME=/data/home MPLCONFIGDIR=/tmp/matplotlib DOOM_STUDIO_HOST=0.0.0.0 DOOM_STUDIO_PORT=8770 DOOM_STUDIO_DATA=/data
EXPOSE 8770
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8770/api/health', timeout=4)"]
# Voices are kept with the data, so ones installed later stay too. The first start puts the ready ones there.
CMD ["sh", "-c", "mkdir -p /data/voices && cp -rn /app/models/voices/. /data/voices/ ; exec python -X utf8 studio_server.py"]
