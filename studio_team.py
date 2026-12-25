"""Teamwork: shared designs edited by several people at once, comments with @mentions, share links, approvals and a
posting calendar.

Everything is kept in the Studio database (PostgreSQL, or SQLite when there is none), so a restart loses nothing.
Who is looking at a design right now (presence) is kept in memory: run one Studio server process per deployment,
which the media and render folders need anyway.

Live editing: a design is a list of changes. A change replaces one layer, removes one, sets the layer order or sets one
other field of the project. The server numbers every batch; people send what they changed since the last number they
saw and get back everything after it. A layer someone is still changing on their own screen is never overwritten there.

Scheduling only plans posts. Nothing is sent to any social network from here: the calendar marks every entry as a
plan, and agents or people post it with the team's posting tool after a person says yes.
"""
from __future__ import annotations

import json
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from typing import Any

from studio_db import db

ROLES = ('view', 'comment', 'edit', 'owner')
MAX_PROJECT = 60 * 1024 * 1024
MAX_OPS = 400
_lock = threading.Lock()
_changed = threading.Condition(_lock)
_presence: dict[str, dict[str, dict[str, Any]]] = {}  # doc: email: {name, cursor, selected, page, at}
COLOURS = ['#e5398f', '#00a3c4', '#7c4dff', '#2e9d5b', '#f29d0a', '#3969ef', '#d6453d', '#16a3a3']


class TeamError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ------------------------------------------------------------------ storage
SCHEMA = [
    """CREATE TABLE IF NOT EXISTS studio_team_docs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
       project_json TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, approval_json TEXT, created_at TEXT, updated_at TEXT)""",
    """CREATE TABLE IF NOT EXISTS studio_team_members (doc_id TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL,
       added_at TEXT, PRIMARY KEY (doc_id, email))""",
    """CREATE TABLE IF NOT EXISTS studio_team_links (token TEXT PRIMARY KEY, doc_id TEXT NOT NULL, role TEXT NOT NULL,
       created_by TEXT, created_at TEXT, revoked INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS studio_team_ops (doc_id TEXT NOT NULL, seq INTEGER NOT NULL, author TEXT, batch TEXT,
       ops_json TEXT NOT NULL, created_at TEXT, PRIMARY KEY (doc_id, seq))""",
    """CREATE TABLE IF NOT EXISTS studio_team_comments (id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, parent TEXT, author TEXT,
       author_name TEXT, body TEXT NOT NULL, x REAL, y REAL, page INTEGER, layer TEXT, mentions TEXT, resolved INTEGER NOT NULL DEFAULT 0,
       created_at TEXT)""",
    """CREATE TABLE IF NOT EXISTS studio_team_schedule (id TEXT PRIMARY KEY, owner TEXT NOT NULL, doc_id TEXT, title TEXT,
       caption TEXT, channels TEXT, at TEXT NOT NULL, status TEXT NOT NULL, preview TEXT, created_at TEXT)""",
]
_ready = False


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def _q(sql: str, args: dict | None = None, many: bool = True) -> list[dict[str, Any]]:
    """One statement with :named arguments, on either database. Returns rows as dicts."""
    args = args or {}
    if db.engine == 'postgresql':
        conn = db._get_pg_conn()
        try:
            rows = conn.run(sql, **args)
            cols = [c['name'] for c in conn.columns] if conn.columns else []
            return [dict(zip(cols, r)) for r in rows or []]
        finally:
            conn.close()
    conn = db._get_sqlite_conn()
    try:
        cur = conn.execute(sql, args)
        rows = [dict(r) for r in cur.fetchall()] if cur.description else []
        conn.commit()
        return rows
    finally:
        conn.close()


def setup() -> None:
    global _ready
    if _ready:
        return
    for statement in SCHEMA:
        _q(statement.replace('REAL', 'DOUBLE PRECISION') if db.engine == 'postgresql' else statement)
    _q('CREATE INDEX IF NOT EXISTS studio_team_comments_doc ON studio_team_comments (doc_id)')
    _q('CREATE INDEX IF NOT EXISTS studio_team_members_email ON studio_team_members (email)')
    _ready = True


# ------------------------------------------------------------------ who may do what
def _email(user: dict) -> str:
    email = str(user.get('email') or '').lower()
    if not email:
        raise TeamError('Sign in to use teamwork.', 401)
    return email


def _doc(doc_id: Any) -> dict[str, Any]:
    if not isinstance(doc_id, str) or not re.fullmatch(r'[\w-]{8,64}', doc_id):
        raise TeamError('Unknown shared design.', 404)
    rows = _q('SELECT * FROM studio_team_docs WHERE id = :id', {'id': doc_id})
    if not rows:
        raise TeamError('This shared design no longer exists.', 404)
    return rows[0]


def role_of(doc_id: str, user: dict) -> str:
    email = _email(user)
    doc = _doc(doc_id)
    if doc['owner'] == email:
        return 'owner'
    rows = _q('SELECT role FROM studio_team_members WHERE doc_id = :d AND email = :e', {'d': doc_id, 'e': email})
    if rows:
        return rows[0]['role']
    raise TeamError('You have not been given this design. Ask its owner for a link.', 403)


def _need(doc_id: str, user: dict, least: str) -> str:
    role = role_of(doc_id, user)
    if ROLES.index(role) < ROLES.index(least):
        raise TeamError({'comment': 'You can only look at this design.', 'edit': 'You can look and comment, but not edit.',
                         'owner': 'Only the owner can do this.'}[least], 403)
    return role


def _project(value: Any) -> str:
    if not isinstance(value, dict) or not isinstance(value.get('layers'), list):
        raise TeamError('Send the design: an object with "layers".')
    text = json.dumps(value, ensure_ascii=False)
    if len(text) > MAX_PROJECT:
        raise TeamError('This design is larger than 60 MB. Make its pictures smaller first.')
    return text


# ------------------------------------------------------------------ the shared form of a design
# Every page at once: each layer carries its page (editor-team.js does the same), so people can be on different pages.
LOCAL = ('layers', 'background', 'pages', 'page')


def fold(project: dict[str, Any]) -> dict[str, Any]:
    if 'pagesMeta' in project:
        return project
    shared = {k: v for k, v in project.items() if k not in LOCAL}
    pages = project.get('pages')
    if isinstance(pages, list) and pages:
        at = project.get('page') or 0
        pages = [{**p, 'background': project.get('background'), 'layers': project.get('layers', [])} if i == at else p for i, p in enumerate(pages)]
        shared['singlePage'] = False
    else:
        pages = [{'id': 'main', 'name': 'Page 1', 'background': project.get('background'), 'layers': project.get('layers', [])}]
        shared['singlePage'] = True
    shared['pagesMeta'] = [{k: v for k, v in p.items() if k != 'layers'} for p in pages]
    shared['layers'] = [{**l, 'id': f"{p['id']}:{l['id']}", '_pg': p['id'], '_id': l['id']} for p in pages for l in p.get('layers') or [] if isinstance(l, dict)]
    return shared


def unfold(shared: dict[str, Any], page: int = 0) -> dict[str, Any]:
    if 'pagesMeta' not in shared:
        return shared
    project = {k: v for k, v in shared.items() if k not in ('layers', 'pagesMeta', 'singlePage')}
    strip = lambda l: {**{k: v for k, v in l.items() if k not in ('_id', '_pg')}, 'id': l['_id']}
    pages = [{**m, 'layers': [strip(l) for l in shared.get('layers', []) if l.get('_pg') == m['id']]} for m in shared['pagesMeta']]
    if not pages:
        pages = [{'id': 'main', 'name': 'Page 1', 'background': {'mode': 'solid', 'color': '#ffffff'}, 'layers': []}]
    if shared.get('singlePage'):
        return {**project, 'background': pages[0].get('background'), 'layers': pages[0]['layers']}
    at = max(0, min(len(pages) - 1, page))
    return {**project, 'pages': pages, 'page': at, 'background': pages[at].get('background'), 'layers': pages[at]['layers']}


def diff(old: dict[str, Any], new: dict[str, Any]) -> list[dict[str, Any]]:
    ops: list[dict[str, Any]] = []
    om = {l['id']: l for l in old.get('layers', [])}
    nm = {l['id']: l for l in new.get('layers', [])}
    for i, l in nm.items():
        if om.get(i) != l:
            ops.append({'k': 'layer', 'id': i, 'v': l})
    ops += [{'k': 'layer', 'id': i, 'v': None} for i in om if i not in nm]
    expected = [i for i in om if i in nm] + [i for i in nm if i not in om]
    if expected != list(nm):
        ops.append({'k': 'order', 'v': list(nm)})
    for k in set(old) | set(new):
        if k != 'layers' and old.get(k) != new.get(k):
            ops.append({'k': 'key', 'name': k, 'v': new.get(k)})
    return ops


# ------------------------------------------------------------------ designs, members, links
def create(user: dict, project: Any, title: Any = '') -> dict[str, Any]:
    setup()
    email = _email(user)
    if not isinstance(project, dict) or not isinstance(project.get('layers'), list):
        raise TeamError('Send the design: an object with "layers".')
    text = _project(fold(project))
    doc_id = secrets.token_urlsafe(12)
    name = (str(title or '') or str(project.get('name') or 'Shared design'))[:120]
    _q('INSERT INTO studio_team_docs (id, owner, title, project_json, seq, created_at, updated_at) VALUES (:id, :o, :t, :p, 0, :n, :n)',
       {'id': doc_id, 'o': email, 't': name, 'p': text, 'n': _now()})
    return {'doc': doc_id, 'title': name, 'role': 'owner', 'seq': 0}


def list_docs(user: dict) -> dict[str, Any]:
    setup()
    email = _email(user)
    own = _q('SELECT id, title, owner, seq, approval_json, updated_at FROM studio_team_docs WHERE owner = :e ORDER BY updated_at DESC', {'e': email})
    shared = _q('SELECT d.id, d.title, d.owner, d.seq, d.approval_json, d.updated_at, m.role FROM studio_team_docs d '
                'JOIN studio_team_members m ON m.doc_id = d.id WHERE m.email = :e ORDER BY d.updated_at DESC', {'e': email})
    tidy = lambda r, role: {'doc': r['id'], 'title': r['title'], 'owner': r['owner'], 'role': role, 'updated': r['updated_at'],
                            'approval': (json.loads(r['approval_json']) if r.get('approval_json') else None) and json.loads(r['approval_json']).get('status')}
    return {'mine': [tidy(r, 'owner') for r in own], 'shared': [tidy(r, r['role']) for r in shared]}


def open_doc(user: dict, doc_id: Any = None, token: Any = None) -> dict[str, Any]:
    setup()
    email = _email(user)
    if token:
        if not isinstance(token, str) or not re.fullmatch(r'[\w-]{16,64}', token):
            raise TeamError('This link is not right. Ask for a new one.', 404)
        rows = _q('SELECT * FROM studio_team_links WHERE token = :t AND revoked = 0', {'t': token})
        if not rows:
            raise TeamError('This link was switched off by the owner.', 404)
        doc_id = rows[0]['doc_id']
        doc = _doc(doc_id)
        if doc['owner'] != email:
            have = _q('SELECT role FROM studio_team_members WHERE doc_id = :d AND email = :e', {'d': doc_id, 'e': email})
            give = rows[0]['role']
            if not have:
                _q('INSERT INTO studio_team_members (doc_id, email, role, added_at) VALUES (:d, :e, :r, :n)', {'d': doc_id, 'e': email, 'r': give, 'n': _now()})
            elif ROLES.index(have[0]['role']) < ROLES.index(give):
                _q('UPDATE studio_team_members SET role = :r WHERE doc_id = :d AND email = :e', {'d': doc_id, 'e': email, 'r': give})
    role = role_of(doc_id, user)
    doc = _doc(doc_id)
    return {'doc': doc_id, 'title': doc['title'], 'owner': doc['owner'], 'role': role, 'seq': int(doc['seq']),
            'project': json.loads(doc['project_json']), 'members': members(user, doc_id)['members'],
            'approval': json.loads(doc['approval_json']) if doc.get('approval_json') else None,
            'links': links(user, doc_id)['links'] if role == 'owner' else []}


def members(user: dict, doc_id: str) -> dict[str, Any]:
    role_of(doc_id, user)
    doc = _doc(doc_id)
    rows = _q('SELECT email, role FROM studio_team_members WHERE doc_id = :d ORDER BY added_at', {'d': doc_id})
    return {'members': [{'email': doc['owner'], 'role': 'owner'}] + [{'email': r['email'], 'role': r['role']} for r in rows],
            'approval': json.loads(doc['approval_json']) if doc.get('approval_json') else None}


def invite(user: dict, doc_id: str, email: Any, role: Any = 'edit') -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    if not isinstance(email, str) or not re.fullmatch(r'[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}', email.strip().lower()):
        raise TeamError('Type an email address.')
    if role not in ROLES[:3]:
        raise TeamError('Role is view, comment or edit.')
    email = email.strip().lower()
    if email == _doc(doc_id)['owner']:
        raise TeamError('That is the owner.')
    _q('DELETE FROM studio_team_members WHERE doc_id = :d AND email = :e', {'d': doc_id, 'e': email})
    _q('INSERT INTO studio_team_members (doc_id, email, role, added_at) VALUES (:d, :e, :r, :n)', {'d': doc_id, 'e': email, 'r': role, 'n': _now()})
    return members(user, doc_id)


def remove_member(user: dict, doc_id: str, email: Any) -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    _q('DELETE FROM studio_team_members WHERE doc_id = :d AND email = :e', {'d': doc_id, 'e': str(email or '').lower()})
    return members(user, doc_id)


def make_link(user: dict, doc_id: str, role: Any = 'view') -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    if role not in ROLES[:3]:
        raise TeamError('A link lets people view, comment or edit.')
    token = secrets.token_urlsafe(24)
    _q('INSERT INTO studio_team_links (token, doc_id, role, created_by, created_at, revoked) VALUES (:t, :d, :r, :e, :n, 0)',
       {'t': token, 'd': doc_id, 'r': role, 'e': _email(user), 'n': _now()})
    return {'token': token, 'role': role}


def links(user: dict, doc_id: str) -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    rows = _q('SELECT token, role, created_at FROM studio_team_links WHERE doc_id = :d AND revoked = 0 ORDER BY created_at', {'d': doc_id})
    return {'links': [{'token': r['token'], 'role': r['role'], 'created': r['created_at']} for r in rows]}


def revoke_link(user: dict, doc_id: str, token: Any) -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    _q('UPDATE studio_team_links SET revoked = 1 WHERE doc_id = :d AND token = :t', {'d': doc_id, 't': str(token or '')})
    return links(user, doc_id)


def delete_doc(user: dict, doc_id: str) -> dict[str, Any]:
    _need(doc_id, user, 'owner')
    for table in ('studio_team_ops', 'studio_team_comments', 'studio_team_members', 'studio_team_links'):
        _q(f'DELETE FROM {table} WHERE doc_id = :d', {'d': doc_id})
    _q('DELETE FROM studio_team_docs WHERE id = :d', {'d': doc_id})
    return {'ok': True}


def design(user: dict, doc_id: str, page: Any = 0) -> dict[str, Any]:
    """The shared design as a normal Studio project (for agents and exports)."""
    role = role_of(doc_id, user)
    doc = _doc(doc_id)
    return {'doc': doc_id, 'title': doc['title'], 'role': role, 'seq': int(doc['seq']),
            'project': unfold(json.loads(doc['project_json']), int(page) if isinstance(page, int) else 0)}


def save_design(user: dict, doc_id: str, project: Any, since: Any = None) -> dict[str, Any]:
    """Replace the shared design with this project, sent as changes so people editing it keep their place.
    With since (the seq you read), a layer someone else changed after it is kept as theirs."""
    _need(doc_id, user, 'edit')
    if not isinstance(project, dict) or not isinstance(project.get('layers'), list):
        raise TeamError('Send the design: an object with "layers".')
    doc = _doc(doc_id)
    now = json.loads(doc['project_json'])
    ops = diff(now, fold(project))
    kept: list[str] = []
    if isinstance(since, int) and since < int(doc['seq']):
        theirs = set()
        for row in _q('SELECT ops_json FROM studio_team_ops WHERE doc_id = :d AND seq > :s', {'d': doc_id, 's': since}):
            theirs |= {o.get('id') if o['k'] == 'layer' else o.get('name') if o['k'] == 'key' else '#order' for o in json.loads(row['ops_json'])}
        kept = [o.get('id') or o.get('name') or 'layer order' for o in ops if (o.get('id') if o['k'] == 'layer' else o.get('name') if o['k'] == 'key' else '#order') in theirs]
        ops = [o for o in ops if (o.get('id') if o['k'] == 'layer' else o.get('name') if o['k'] == 'key' else '#order') not in theirs]
    result = push(user, doc_id, int(doc['seq']), ops, 'agent') if ops else {'seq': int(doc['seq'])}
    return {'doc': doc_id, 'seq': result['seq'], 'changes': len(ops), 'keptTheirs': kept}


# ------------------------------------------------------------------ live editing
def _check_ops(ops: Any) -> list[dict[str, Any]]:
    if not isinstance(ops, list) or len(ops) > MAX_OPS:
        raise TeamError(f'Send at most {MAX_OPS} changes at a time.')
    for op in ops:
        if not isinstance(op, dict) or op.get('k') not in ('layer', 'order', 'key'):
            raise TeamError('A change is a layer, the order or one field.')
        if op['k'] == 'layer' and (not isinstance(op.get('id'), str) or not (op.get('v') is None or isinstance(op.get('v'), dict))):
            raise TeamError('A layer change needs the layer id and the layer (or nothing, to remove it).')
        if op['k'] == 'layer' and isinstance(op.get('v'), dict) and op['v'].get('id') != op['id']:
            raise TeamError('A layer change must keep the layer id.')
        if op['k'] == 'order' and (not isinstance(op.get('v'), list) or not all(isinstance(i, str) for i in op['v'])):
            raise TeamError('The order is a list of layer ids.')
        if op['k'] == 'key' and (not isinstance(op.get('name'), str) or op['name'] in ('layers',) or not re.fullmatch(r'[A-Za-z]\w{0,40}', op['name'])):
            raise TeamError('Unknown field.')
    return ops


def apply_ops(project: dict[str, Any], ops: list[dict[str, Any]]) -> dict[str, Any]:
    layers = {l.get('id'): l for l in project.get('layers', []) if isinstance(l, dict)}
    order = [l.get('id') for l in project.get('layers', []) if isinstance(l, dict)]
    for op in ops:
        if op['k'] == 'layer':
            if op.get('v') is None:
                layers.pop(op['id'], None)
                order = [i for i in order if i != op['id']]
            else:
                if op['id'] not in layers:
                    order.append(op['id'])
                layers[op['id']] = op['v']
        elif op['k'] == 'order':
            known = [i for i in op['v'] if i in layers]
            order = known + [i for i in order if i not in known and i in layers]
        else:
            if op.get('v') is None:
                project.pop(op['name'], None)
            else:
                project[op['name']] = op['v']
    project['layers'] = [layers[i] for i in order if i in layers]
    return project


def push(user: dict, doc_id: str, since: Any, ops: Any, batch: Any = '') -> dict[str, Any]:
    """Store a batch of changes and answer with every batch after `since`, this one included."""
    _need(doc_id, user, 'edit')
    ops = _check_ops(ops)
    if ops:
        with _lock:
            doc = _doc(doc_id)
            project = apply_ops(json.loads(doc['project_json']), ops)
            text = _project(project)
            seq = int(doc['seq']) + 1
            _q('INSERT INTO studio_team_ops (doc_id, seq, author, batch, ops_json, created_at) VALUES (:d, :s, :a, :b, :o, :n)',
               {'d': doc_id, 's': seq, 'a': _email(user), 'b': str(batch or '')[:40], 'o': json.dumps(ops, ensure_ascii=False), 'n': _now()})
            _q('UPDATE studio_team_docs SET project_json = :p, seq = :s, updated_at = :n WHERE id = :d', {'p': text, 's': seq, 'n': _now(), 'd': doc_id})
            if seq % 200 == 0:  # the full design is stored every time: keep only the recent part of the log
                _q('DELETE FROM studio_team_ops WHERE doc_id = :d AND seq < :s', {'d': doc_id, 's': seq - 400})
            _changed.notify_all()
    return pull(user, doc_id, since, 0)


def pull(user: dict, doc_id: str, since: Any, wait: Any = 20) -> dict[str, Any]:
    """Every batch after `since`. With nothing new, waits up to `wait` seconds for someone to change something."""
    role = role_of(doc_id, user)
    since = int(since) if isinstance(since, (int, float)) and since >= 0 else 0
    end = time.monotonic() + max(0.0, min(float(wait or 0), 25.0))
    stamp = None  # comments and approvals also wake a waiting screen, not only design changes
    while True:
        doc = _doc(doc_id)
        seq = int(doc['seq'])
        now = (comment_count(doc_id), _q('SELECT COUNT(*) AS n FROM studio_team_comments WHERE doc_id = :d', {'d': doc_id})[0]['n'], doc.get('approval_json'))
        stamp = stamp or now
        if seq != since or now != stamp or time.monotonic() >= end:
            break
        with _changed:
            _changed.wait(timeout=min(1.0, max(0.05, end - time.monotonic())))  # also picks up other server processes, a second late
    if seq < since:  # the client knows a newer design than this one: it must reload
        return {'reset': True, 'seq': seq, 'project': json.loads(doc['project_json']), 'presence': presence(doc_id, user), 'role': role}
    rows = _q('SELECT seq, author, batch, ops_json FROM studio_team_ops WHERE doc_id = :d AND seq > :s ORDER BY seq', {'d': doc_id, 's': since}) if seq > since else []
    if seq > since and (not rows or int(rows[0]['seq']) != since + 1):  # the log was trimmed past this point
        return {'reset': True, 'seq': seq, 'project': json.loads(doc['project_json']), 'presence': presence(doc_id, user), 'role': role}
    return {'seq': seq, 'batches': [{'seq': int(r['seq']), 'author': r['author'], 'batch': r['batch'], 'ops': json.loads(r['ops_json'])} for r in rows],
            'presence': presence(doc_id, user), 'comments': comment_count(doc_id), 'commentTotal': int(now[1]), 'role': role,
            'approval': json.loads(doc['approval_json']) if doc.get('approval_json') else None}


def here(user: dict, doc_id: str, cursor: Any = None, selected: Any = None, page: Any = 0) -> dict[str, Any]:
    role_of(doc_id, user)
    email = _email(user)
    people = _presence.setdefault(doc_id, {})
    known = people.get(email, {})
    colour = known.get('colour') or COLOURS[len(people) % len(COLOURS)]
    clean_cursor = None
    if isinstance(cursor, dict) and all(isinstance(cursor.get(k), (int, float)) for k in ('x', 'y')):
        clean_cursor = {'x': round(float(cursor['x']), 1), 'y': round(float(cursor['y']), 1)}
    people[email] = {'email': email, 'name': str(user.get('name') or email.split('@')[0])[:60], 'colour': colour, 'cursor': clean_cursor,
                     'selected': [s for s in selected if isinstance(s, str)][:50] if isinstance(selected, list) else [],
                     'page': int(page) if isinstance(page, int) else 0, 'at': time.time()}
    return {'presence': presence(doc_id, user)}


def presence(doc_id: str, user: dict) -> list[dict[str, Any]]:
    me = str(user.get('email') or '').lower()
    now = time.time()
    people = _presence.get(doc_id, {})
    for email in [e for e, p in people.items() if now - p['at'] > 30]:
        people.pop(email, None)
    return [p for e, p in people.items() if e != me]


# ------------------------------------------------------------------ comments
def comment_count(doc_id: str) -> int:
    return int(_q('SELECT COUNT(*) AS n FROM studio_team_comments WHERE doc_id = :d AND resolved = 0 AND parent IS NULL', {'d': doc_id})[0]['n'])


def _mentions(doc_id: str, body: str) -> list[str]:
    people = [m['email'] for m in members({'email': _doc(doc_id)['owner']}, doc_id)['members']]
    found = []
    for word in re.findall(r'@([\w.+-]+(?:@[\w-]+\.[\w.]+)?)', body):
        word = word.lower().rstrip('.')
        for email in people:
            if email == word or email.split('@')[0] == word:
                found.append(email)
    return sorted(set(found))


def comments(user: dict, doc_id: str) -> dict[str, Any]:
    role_of(doc_id, user)
    rows = _q('SELECT * FROM studio_team_comments WHERE doc_id = :d ORDER BY created_at', {'d': doc_id})
    return {'comments': [{'id': r['id'], 'parent': r['parent'], 'author': r['author'], 'name': r['author_name'], 'body': r['body'],
                          'x': r['x'], 'y': r['y'], 'page': r['page'], 'layer': r['layer'], 'mentions': json.loads(r['mentions'] or '[]'),
                          'resolved': bool(r['resolved']), 'created': r['created_at']} for r in rows]}


def add_comment(user: dict, doc_id: str, body: Any, x: Any = None, y: Any = None, page: Any = 0, layer: Any = None, parent: Any = None) -> dict[str, Any]:
    _need(doc_id, user, 'comment')
    if not isinstance(body, str) or not 1 <= len(body.strip()) <= 4000:
        raise TeamError('Write the comment first (at most 4,000 letters).')
    if parent is not None:
        rows = _q('SELECT id FROM studio_team_comments WHERE id = :p AND doc_id = :d AND parent IS NULL', {'p': str(parent), 'd': doc_id})
        if not rows:
            raise TeamError('That comment is gone.')
    num = lambda v: float(v) if isinstance(v, (int, float)) and -100000 < v < 100000 else None
    comment_id = secrets.token_urlsafe(9)
    mentioned = _mentions(doc_id, body)
    _q('INSERT INTO studio_team_comments (id, doc_id, parent, author, author_name, body, x, y, page, layer, mentions, resolved, created_at) '
       'VALUES (:id, :d, :p, :a, :an, :b, :x, :y, :pg, :l, :m, 0, :n)',
       {'id': comment_id, 'd': doc_id, 'p': parent, 'a': _email(user), 'an': str(user.get('name') or '')[:60], 'b': body.strip(),
        'x': num(x), 'y': num(y), 'pg': int(page) if isinstance(page, int) else 0, 'l': layer if isinstance(layer, str) else None,
        'm': json.dumps(mentioned), 'n': _now()})
    with _changed:
        _changed.notify_all()
    return {'id': comment_id, 'mentions': mentioned, **comments(user, doc_id)}


def resolve(user: dict, doc_id: str, comment_id: Any, resolved: Any = True) -> dict[str, Any]:
    _need(doc_id, user, 'comment')
    _q('UPDATE studio_team_comments SET resolved = :r WHERE id = :id AND doc_id = :d', {'r': 1 if resolved else 0, 'id': str(comment_id), 'd': doc_id})
    with _changed:
        _changed.notify_all()
    return comments(user, doc_id)


def delete_comment(user: dict, doc_id: str, comment_id: Any) -> dict[str, Any]:
    role = role_of(doc_id, user)
    rows = _q('SELECT author FROM studio_team_comments WHERE id = :id AND doc_id = :d', {'id': str(comment_id), 'd': doc_id})
    if rows and (rows[0]['author'] == _email(user) or role == 'owner'):
        _q('DELETE FROM studio_team_comments WHERE (id = :id OR parent = :id) AND doc_id = :d', {'id': str(comment_id), 'd': doc_id})
        with _changed:
            _changed.notify_all()
    elif rows:
        raise TeamError('Only the writer or the owner can delete a comment.', 403)
    return comments(user, doc_id)


# ------------------------------------------------------------------ approvals
def approval(user: dict, doc_id: str, action: Any, approvers: Any = None, note: Any = '') -> dict[str, Any]:
    """request (owner or editor names approvers), approve or changes (an approver answers), cancel (owner)."""
    role = role_of(doc_id, user)
    email = _email(user)
    doc = _doc(doc_id)
    state = json.loads(doc['approval_json']) if doc.get('approval_json') else None
    note = str(note or '')[:2000]
    if action == 'request':
        _need(doc_id, user, 'edit')
        people = [str(a).strip().lower() for a in approvers or [] if isinstance(a, str)]
        if not people:
            raise TeamError('Choose who should approve it.')
        known = {m['email'] for m in members(user, doc_id)['members']}
        missing = [p for p in people if p not in known]
        if missing:
            raise TeamError('Add them to the design first: ' + ', '.join(missing))
        state = {'status': 'pending', 'requestedBy': email, 'approvers': people, 'note': note, 'seq': int(doc['seq']), 'answers': {},
                 'history': (state or {}).get('history', [])[-20:] + [{'at': _now(), 'by': email, 'did': 'asked for approval', 'note': note}]}
    elif action in ('approve', 'changes'):
        if not state or state['status'] not in ('pending', 'changes'):
            raise TeamError('Nobody has asked for approval.')
        if email not in state['approvers']:
            raise TeamError('You were not asked to approve this design.', 403)
        if action == 'approve' and int(doc['seq']) != state['seq']:
            note = (note + ' ' if note else '') + f'(approved after {int(doc["seq"]) - state["seq"]} more changes)'
        state['answers'][email] = {'answer': action, 'note': note, 'at': _now(), 'seq': int(doc['seq'])}
        answers = [state['answers'].get(a, {}).get('answer') for a in state['approvers']]
        state['status'] = 'changes' if 'changes' in answers else 'approved' if all(a == 'approve' for a in answers) else 'pending'
        state['history'].append({'at': _now(), 'by': email, 'did': 'approved' if action == 'approve' else 'asked for changes', 'note': note})
    elif action == 'cancel':
        if role not in ('owner', 'edit'):
            raise TeamError('Only people who can edit can cancel the request.', 403)
        if state:
            state['status'] = 'cancelled'
            state['history'].append({'at': _now(), 'by': email, 'did': 'cancelled the request', 'note': note})
    else:
        raise TeamError('Action is request, approve, changes or cancel.')
    _q('UPDATE studio_team_docs SET approval_json = :a, updated_at = :n WHERE id = :d', {'a': json.dumps(state), 'n': _now(), 'd': doc_id})
    with _changed:
        _changed.notify_all()
    return {'approval': state}


def inbox(user: dict) -> dict[str, Any]:
    """Comments that mention me and approvals waiting for me, newest first."""
    setup()
    email = _email(user)
    mine = [r['doc_id'] for r in _q('SELECT doc_id FROM studio_team_members WHERE email = :e', {'e': email})] + \
           [r['id'] for r in _q('SELECT id FROM studio_team_docs WHERE owner = :e', {'e': email})]
    items: list[dict[str, Any]] = []
    for doc_id in mine[:200]:
        doc = _doc(doc_id)
        for c in _q('SELECT id, author, author_name, body, created_at, mentions, resolved FROM studio_team_comments WHERE doc_id = :d ORDER BY created_at DESC', {'d': doc_id})[:100]:
            if email in json.loads(c['mentions'] or '[]') and not c['resolved']:
                items.append({'kind': 'mention', 'doc': doc_id, 'title': doc['title'], 'from': c['author'], 'text': c['body'][:280], 'at': c['created_at'], 'comment': c['id']})
        state = json.loads(doc['approval_json']) if doc.get('approval_json') else None
        if state and state.get('status') == 'pending' and email in state.get('approvers', []) and email not in state.get('answers', {}):
            items.append({'kind': 'approval', 'doc': doc_id, 'title': doc['title'], 'from': state['requestedBy'], 'text': state.get('note', ''), 'at': state['history'][-1]['at']})
    items.sort(key=lambda i: i['at'], reverse=True)
    return {'items': items[:100]}


# ------------------------------------------------------------------ the posting calendar (plans only)
CHANNELS = ('instagram', 'facebook', 'linkedin', 'x', 'youtube', 'threads', 'pinterest', 'tiktok')


def schedule(user: dict, at: Any, title: Any = '', caption: Any = '', channels: Any = None, doc_id: Any = None, preview: Any = None) -> dict[str, Any]:
    setup()
    email = _email(user)
    try:
        when = datetime.fromisoformat(str(at).replace('Z', '+00:00'))
    except ValueError as exc:
        raise TeamError('Give the time like 2026-12-24T18:30:00+05:30.') from exc
    if when.tzinfo is None:
        raise TeamError('Give the time with its time zone, like 2026-12-24T18:30:00+05:30.')
    chosen = [c for c in channels or [] if c in CHANNELS]
    if not chosen:
        raise TeamError('Choose at least one channel: ' + ', '.join(CHANNELS) + '.')
    if doc_id:
        role_of(str(doc_id), user)
    if preview is not None and (not isinstance(preview, str) or not preview.startswith('data:image/') or len(preview) > 3_000_000):
        raise TeamError('The preview is a small picture (a data URL under 3 MB).')
    entry_id = secrets.token_urlsafe(9)
    _q('INSERT INTO studio_team_schedule (id, owner, doc_id, title, caption, channels, at, status, preview, created_at) VALUES (:id, :o, :d, :t, :c, :ch, :at, :s, :p, :n)',
       {'id': entry_id, 'o': email, 'd': doc_id, 't': str(title or 'Post')[:120], 'c': str(caption or '')[:5000], 'ch': json.dumps(chosen),
        'at': when.isoformat(), 's': 'planned', 'p': preview, 'n': _now()})
    return {'id': entry_id, 'status': 'planned', 'sent': False,
            'note': 'Planned only. Nothing is sent from the Studio: post it with your posting tool when the time comes.', **schedules(user)}


def schedules(user: dict, start: Any = None, end: Any = None) -> dict[str, Any]:
    setup()
    rows = _q('SELECT id, doc_id, title, caption, channels, at, status, preview FROM studio_team_schedule WHERE owner = :o ORDER BY at', {'o': _email(user)})
    out = [{'id': r['id'], 'doc': r['doc_id'], 'title': r['title'], 'caption': r['caption'], 'channels': json.loads(r['channels'] or '[]'),
            'at': r['at'], 'status': r['status'], 'preview': r['preview']} for r in rows
           if (not start or r['at'] >= str(start)) and (not end or r['at'] <= str(end))]
    return {'schedule': out, 'sending': 'off'}


def unschedule(user: dict, entry_id: Any) -> dict[str, Any]:
    _q('DELETE FROM studio_team_schedule WHERE id = :id AND owner = :o', {'id': str(entry_id), 'o': _email(user)})
    return schedules(user)


def mark(user: dict, entry_id: Any, status: Any) -> dict[str, Any]:
    """A person (or an agent after a person said yes) records that a planned post went out, or was dropped."""
    if status not in ('planned', 'posted', 'skipped'):
        raise TeamError('Status is planned, posted or skipped.')
    _q('UPDATE studio_team_schedule SET status = :s WHERE id = :id AND owner = :o', {'s': status, 'id': str(entry_id), 'o': _email(user)})
    return schedules(user)
