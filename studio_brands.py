"""Brand accounts for the Studio.

A person signs in as themselves (email, password) or as a brand (brand name, email, password). A brand has its own
workspace: projects, versions and brand assets are stored under `brand:<id>`, not under the person's email.
No brand is built in: the owner makes the brands they need.
"""

from __future__ import annotations

import base64
import json
import re
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlparse

LOGO_BYTES = 1_500_000
_MAGIC = {'png': b'\x89PNG\r\n\x1a\n', 'jpeg': b'\xff\xd8\xff', 'webp': b'RIFF'}
_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS studio_brands (
        id VARCHAR(60) PRIMARY KEY, name VARCHAR(80) NOT NULL, workspace VARCHAR(255) NOT NULL,
        profile_json TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS studio_brand_members (
        brand_id VARCHAR(60) NOT NULL, email VARCHAR(255) NOT NULL, PRIMARY KEY (brand_id, email))""",
    # Which brand a session was opened for. Sessions without a row are personal ones.
    """CREATE TABLE IF NOT EXISTS studio_session_brands (
        token VARCHAR(128) PRIMARY KEY, brand_id VARCHAR(60) NOT NULL)""",
)


class BrandError(ValueError):
    """`field` is the form field the message is about."""

    def __init__(self, message: str, field: str = ''):
        super().__init__(message)
        self.field = field


# ------------------------------------------------------------------ what a brand tells us
def brand_id(name: Any) -> str:
    """The same brand however it is typed: "Brew & Co", "brew co" and "BREW-CO" are one."""
    return ''.join(c for c in str(name or '').casefold() if c.isalnum())[:60]


def _text(value: Any, limit: int, field: str, label: str, least: int = 0) -> str:
    text = ' '.join(str(value or '').split())
    if len(text) < least:
        raise BrandError(f'{label} is too short.' if text else f'{label} is needed.', field)
    if len(text) > limit:
        raise BrandError(f'{label} can be at most {limit} characters.', field)
    return text


def _link(value: Any, field: str, label: str, hosts: tuple[str, ...] = ()) -> str:
    url = str(value or '').strip()
    if not url:
        return ''
    if '://' not in url:
        url = 'https://' + url
    try:
        parts = urlparse(url)
        host = (parts.hostname or '').lower()
    except ValueError:
        host = ''
    if (not host or parts.scheme not in {'http', 'https'} or parts.username or len(url) > 300
            or not re.fullmatch(r'([a-z0-9-]+\.)+[a-z][a-z0-9-]+', host) or re.search(r'[\s<>"]', url)):
        raise BrandError(f'{label} is not a web address. Example: brewco.com', field)
    if hosts and host not in hosts:
        raise BrandError(f'{label} should start with {hosts[0]}', field)
    return url


def clean_profile(raw: Any) -> dict[str, Any]:
    """Check a brand's answers. What passes here may be shown at the end of its videos."""
    raw = raw if isinstance(raw, dict) else {}
    has_app = raw.get('hasApp')
    offers = raw.get('offers') or []
    if not isinstance(offers, list):
        raise BrandError('List what you offer, one per line.', 'offers')
    offers = [o for o in (_text(o, 40, 'offers', 'Each product or service') for o in offers) if o]
    if not 1 <= len(offers) <= 4:
        raise BrandError('Add one to four products or services.', 'offers')
    about = _text(raw.get('about'), 90, 'about', 'What the brand does', least=8)
    if not isinstance(has_app, bool):
        raise BrandError('Choose whether you have an app.', 'hasApp')
    play = _link(raw.get('googlePlay'), 'googlePlay', 'The Google Play link', ('play.google.com',)) if has_app else ''
    store = _link(raw.get('appStore'), 'appStore', 'The App Store link', ('apps.apple.com', 'itunes.apple.com')) if has_app else ''
    site = _link(raw.get('website'), 'website', 'The website')
    contact = _text(raw.get('contact'), 60, 'contact', 'The contact')
    if has_app and not (play or store or site):
        raise BrandError('Add where people can get the app: Google Play, App Store or your website.', 'googlePlay')
    if not has_app and not (site or contact):
        raise BrandError('Add a website, phone number or address, so people can find you.', 'website')
    color = str(raw.get('color') or '#1f2a44').lower()
    if not re.fullmatch(r'#[0-9a-f]{6}', color):
        raise BrandError('Pick a brand colour.', 'color')
    return {'about': about, 'offers': offers, 'hasApp': has_app, 'googlePlay': play, 'appStore': store,
            'website': site, 'contact': contact, 'color': color, 'logo': _logo(raw.get('logo'))}


def _logo(value: Any) -> str:
    if not value:
        return ''
    found = re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})', str(value))
    try:
        data = base64.b64decode(found.group(2), validate=True) if found else b''
    except ValueError:
        data = b''
    if not found or not data.startswith(_MAGIC[found.group(1)]):
        raise BrandError('The logo must be a PNG, JPEG or WebP picture.', 'logo')
    if len(data) > LOGO_BYTES:
        raise BrandError('The logo must be smaller than 1.5 MB.', 'logo')
    return str(value)


# ------------------------------------------------------------------ storage
class BrandStore:
    """Brand tables beside the Studio's own ones. `db` is studio_db.DatabaseAdapter."""

    def __init__(self, db: Any):
        self.db = db
        with self._open() as run:
            for statement in _SCHEMA:
                run(statement)

    @contextmanager
    def _open(self):
        """One transaction on either engine. Both take :name parameters."""
        if self.db.engine == 'postgresql':
            conn = self.db._get_pg_conn()
            run = lambda sql, **p: conn.run(sql, **p) or []
            run('BEGIN')
        else:
            conn = self.db._get_sqlite_conn()
            run = lambda sql, **p: [tuple(r) for r in conn.execute(sql, p).fetchall()]
        try:
            yield run
            run('COMMIT') if self.db.engine == 'postgresql' else conn.commit()
        except BaseException:
            run('ROLLBACK') if self.db.engine == 'postgresql' else conn.rollback()
            raise
        finally:
            conn.close()

    @staticmethod
    def _insert(run, bid, name, workspace, profile, email):
        run('INSERT INTO studio_brands (id, name, workspace, profile_json) VALUES (:id, :name, :ws, :profile)',
            id=bid, name=name, ws=workspace, profile=json.dumps(profile, ensure_ascii=False))
        run('INSERT INTO studio_brand_members (brand_id, email) VALUES (:id, :email)', id=bid, email=email)

    def check_name(self, name: Any) -> tuple[str, str]:
        """The cleaned name and its id, or BrandError when it cannot be taken."""
        name = _text(name, 40, 'brand', 'The brand name', least=2)
        bid = brand_id(name)
        if len(bid) < 2:
            raise BrandError('The brand name needs at least two letters or digits.', 'brand')
        with self._open() as run:
            if run('SELECT id FROM studio_brands WHERE id = :id', id=bid):
                raise BrandError('This brand already has an account. Sign in instead.', 'brand')
        return name, bid

    def create(self, name: Any, profile: Any, email: str) -> str:
        name, bid = self.check_name(name)
        profile = clean_profile(profile)
        with self._open() as run:
            self._insert(run, bid, name, f'brand:{bid}', profile, email)
        return bid

    def for_member(self, name: Any, email: str) -> dict[str, Any] | None:
        """The brand, only if this email belongs to it."""
        with self._open() as run:
            rows = run('SELECT b.id FROM studio_brands b JOIN studio_brand_members m ON m.brand_id = b.id '
                       'WHERE b.id = :id AND m.email = :email', id=brand_id(name), email=email)
        return self.get(rows[0][0]) if rows else None

    def get(self, bid: str) -> dict[str, Any] | None:
        with self._open() as run:
            rows = run('SELECT id, name, workspace, profile_json FROM studio_brands WHERE id = :id', id=bid)
        if not rows:
            return None
        return {'id': rows[0][0], 'name': rows[0][1], 'workspace': rows[0][2], 'profile': json.loads(rows[0][3])}

    def save_profile(self, bid: str, profile: Any) -> dict[str, Any]:
        profile = clean_profile(profile)
        with self._open() as run:
            run('UPDATE studio_brands SET profile_json = :profile WHERE id = :id',
                id=bid, profile=json.dumps(profile, ensure_ascii=False))
        return self.get(bid)

    def open_session(self, token: str, bid: str) -> None:
        with self._open() as run:
            run('INSERT INTO studio_session_brands (token, brand_id) VALUES (:token, :id)', token=token, id=bid)

    def close_session(self, token: str) -> None:
        with self._open() as run:
            run('DELETE FROM studio_session_brands WHERE token = :token', token=token)

    def of_session(self, token: str, email: str) -> tuple[bool, dict[str, Any] | None]:
        """(is a brand session, its brand). The brand is None when this email no longer belongs to it."""
        with self._open() as run:
            rows = run('SELECT s.brand_id, m.email FROM studio_session_brands s LEFT JOIN studio_brand_members m '
                       'ON m.brand_id = s.brand_id AND m.email = :email WHERE s.token = :token', token=token, email=email)
        if not rows:
            return False, None
        return True, self.get(rows[0][0]) if rows[0][1] else None
