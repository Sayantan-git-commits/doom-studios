"""Where the Studio keeps what people make, and how programs on this computer sign in.

DOOM_STUDIO_DATA   folder for accounts, media, finished videos, agent drafts and voice packs. On a server it must be a
                    permanent disk. Left out, everything stays beside the code, as it always was.
"""
from __future__ import annotations

import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ['DOOM_STUDIO_DATA']).expanduser().resolve() if os.environ.get('DOOM_STUDIO_DATA') else ROOT
DATA.mkdir(parents=True, exist_ok=True)

DATABASE = DATA / 'studio_storage.db'
MEDIA = DATA / 'video-media'
EXPORTS = DATA / 'video-exports'
DRAFTS = DATA / 'mcp-output'
VOICES = Path(os.environ.get('STUDIO_VOICE_DIR') or (ROOT / 'models' / 'voices' if DATA == ROOT else DATA / 'voices'))
AGENT_KEY = DATA / '.studio-agent-key'


def agent_key(create: bool = False) -> str:
    """The sign-in of agents that run on the same computer as the Studio: whoever can read this file already has the files
    it opens. The server makes it; the web never serves it. '' when there is none."""
    try:
        return AGENT_KEY.read_text(encoding='ascii').strip()
    except FileNotFoundError:
        if not create:
            return ''
    try:
        with os.fdopen(os.open(AGENT_KEY, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w', encoding='ascii') as file:
            file.write('agent-' + secrets.token_hex(32))
    except FileExistsError:  # another Studio on this folder was quicker
        pass
    return AGENT_KEY.read_text(encoding='ascii').strip()
