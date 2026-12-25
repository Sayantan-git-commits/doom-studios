"""The editor's newer server routes in one place: exports, mockups, translation, libraries, photo AI and teamwork.

studio_server.py sends every POST under these paths here after the sign-in check. A route gets the JSON body and the
signed-in user and returns either a dict (sent as JSON) or a File (sent as a download).
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Any, Callable

import studio_ai_photo as photo
import studio_library as library
import studio_poster_export as poster
import studio_translate


@dataclass
class File:
    data: bytes
    kind: str
    name: str


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


ROUTES: dict[str, tuple[Callable[[dict, dict], Any], int]] = {}  # path: (function, largest body in bytes)
_heavy = threading.BoundedSemaphore(3)


def route(path: str, limit: int = 2 * 1024 * 1024):
    def keep(fn):
        ROUTES[path] = (fn, limit)
        return fn
    return keep


def handles(path: str) -> bool:
    return path in ROUTES


def limit(path: str) -> int:
    return ROUTES[path][1]


def call(path: str, body: dict, user: dict) -> Any:
    fn = ROUTES[path][0]
    try:
        return fn(body, user or {})
    except (poster.ExportError, studio_translate.TranslateError, library.LibraryError, photo.PhotoError) as exc:
        raise ApiError(str(exc)) from exc


def _slug(name: Any) -> str:
    return poster._slug({'name': name})


@route('/api/poster/export', 120 * 1024 * 1024)
def export(body: dict, user: dict) -> File:
    project = body.get('project')
    fmt = body.get('format')
    if not _heavy.acquire(timeout=5):
        raise ApiError('Three exports are already running. Try again in a moment.', 429)
    try:
        data, kind, ext = poster.export(project, fmt, scale=body.get('scale'), bleed=bool(body.get('bleed')),
                                        seconds=body.get('seconds'), height=body.get('height'), fps=body.get('fps'),
                                        all_pages=body.get('allPages', True) is not False)
    finally:
        _heavy.release()
    return File(data, kind, f"{_slug((project or {}).get('name'))}.{ext}")


@route('/api/poster/mockup', 60 * 1024 * 1024)
def mockup(body: dict, user: dict) -> File:
    project = body.get('project')
    data = poster.mockup(project, body.get('product'), body.get('color'), body.get('background'))
    return File(data, 'image/jpeg', f"{_slug((project or {}).get('name'))}-{body.get('product')}.jpg")


@route('/api/poster/mockups')
def mockup_list(body: dict, user: dict) -> dict:
    return {'products': list(poster.MOCKUPS)}


@route('/api/translate', 256 * 1024)
def translate(body: dict, user: dict) -> dict:
    return studio_translate.translate(body.get('texts'), body.get('to'), body.get('from') or '')


@route('/api/translate/languages')
def languages(body: dict, user: dict) -> dict:
    return {'languages': studio_translate.LANGUAGES, 'provider': studio_translate.provider()}


def _owner(user: dict) -> str:
    """The video library is shared by the owner of the Studio and kept apart for everyone else, as in studio_server."""
    from studio_db import ADMIN_EMAIL
    workspace = user.get('workspace') or ''
    return '' if workspace == ADMIN_EMAIL else str(workspace)


# ------------------------------------------------------------------ libraries
@route('/api/library/pictures')
def pictures(body: dict, user: dict) -> dict:
    return library.search_pictures(body.get('query'), body.get('kind') or 'photo', body.get('page') or 1)


@route('/api/library/picture')
def picture(body: dict, user: dict) -> dict:
    return library.take_picture(body.get('id'))


@route('/api/library/icons')
def icons(body: dict, user: dict) -> dict:
    return library.search_icons(body.get('query'), body.get('style') or '')


@route('/api/library/icon')
def icon(body: dict, user: dict) -> dict:
    return library.icon_shape(body.get('id'), body.get('color') or '#161618', float(body.get('size') or 240))


@route('/api/library/videos')
def videos(body: dict, user: dict) -> dict:
    return library.search_videos(body.get('query'), body.get('page') or 1)


@route('/api/library/video')
def video(body: dict, user: dict) -> dict:
    return {'media': library.take_video(body.get('id'), _owner(user))}


# ------------------------------------------------------------------ photo AI
@route('/api/ai/status')
def ai_status(body: dict, user: dict) -> dict:
    return photo.status()


@route('/api/ai/erase', 60 * 1024 * 1024)
def ai_erase(body: dict, user: dict) -> dict:
    return photo.erase(body.get('image'), body.get('mask'))


@route('/api/ai/fill', 60 * 1024 * 1024)
def ai_fill(body: dict, user: dict) -> dict:
    return photo.fill(body.get('image'), body.get('mask'), body.get('prompt'))


@route('/api/ai/expand', 60 * 1024 * 1024)
def ai_expand(body: dict, user: dict) -> dict:
    return photo.expand(body.get('image'), body.get('ratio'), body.get('amount'), body.get('prompt') or '', body.get('style') or 'auto')


@route('/api/ai/upscale', 60 * 1024 * 1024)
def ai_upscale(body: dict, user: dict) -> dict:
    return photo.upscale(body.get('image'), body.get('factor') or 2)


@route('/api/ai/generate')
def ai_generate(body: dict, user: dict) -> dict:
    return photo.generate(body.get('prompt'), body.get('ratio') or '1:1')


# ------------------------------------------------------------------ teamwork
def _team(fn):
    def run(body: dict, user: dict):
        import studio_team
        try:
            return fn(studio_team, body, user)
        except studio_team.TeamError as exc:
            raise ApiError(str(exc), exc.status) from exc
    return run


for _path, _fn, _limit in [
    ('/api/team/create', lambda T, b, u: T.create(u, b.get('project'), b.get('title')), 60 * 1024 * 1024),
    ('/api/team/list', lambda T, b, u: T.list_docs(u), 0),
    ('/api/team/open', lambda T, b, u: T.open_doc(u, b.get('doc'), b.get('token')), 0),
    ('/api/team/delete', lambda T, b, u: T.delete_doc(u, b.get('doc')), 0),
    ('/api/team/members', lambda T, b, u: T.members(u, b.get('doc')), 0),
    ('/api/team/invite', lambda T, b, u: T.invite(u, b.get('doc'), b.get('email'), b.get('role') or 'edit'), 0),
    ('/api/team/remove', lambda T, b, u: T.remove_member(u, b.get('doc'), b.get('email')), 0),
    ('/api/team/link', lambda T, b, u: T.make_link(u, b.get('doc'), b.get('role') or 'view'), 0),
    ('/api/team/links', lambda T, b, u: T.links(u, b.get('doc')), 0),
    ('/api/team/unlink', lambda T, b, u: T.revoke_link(u, b.get('doc'), b.get('token')), 0),
    ('/api/team/push', lambda T, b, u: T.push(u, b.get('doc'), b.get('since'), b.get('ops'), b.get('batch')), 60 * 1024 * 1024),
    ('/api/team/pull', lambda T, b, u: T.pull(u, b.get('doc'), b.get('since'), b.get('wait', 20)), 0),
    ('/api/team/here', lambda T, b, u: T.here(u, b.get('doc'), b.get('cursor'), b.get('selected'), b.get('page', 0)), 0),
    ('/api/team/comments', lambda T, b, u: T.comments(u, b.get('doc')), 0),
    ('/api/team/comment', lambda T, b, u: T.add_comment(u, b.get('doc'), b.get('body'), b.get('x'), b.get('y'), b.get('page', 0), b.get('layer'), b.get('parent')), 0),
    ('/api/team/resolve', lambda T, b, u: T.resolve(u, b.get('doc'), b.get('id'), b.get('resolved', True)), 0),
    ('/api/team/uncomment', lambda T, b, u: T.delete_comment(u, b.get('doc'), b.get('id')), 0),
    ('/api/team/approval', lambda T, b, u: T.approval(u, b.get('doc'), b.get('action'), b.get('approvers'), b.get('note')), 0),
    ('/api/team/inbox', lambda T, b, u: T.inbox(u), 0),
    ('/api/team/schedule', lambda T, b, u: T.schedule(u, b.get('at'), b.get('title'), b.get('caption'), b.get('channels'), b.get('doc'), b.get('preview')), 4 * 1024 * 1024),
    ('/api/team/schedules', lambda T, b, u: T.schedules(u, b.get('from'), b.get('to')), 0),
    ('/api/team/unschedule', lambda T, b, u: T.unschedule(u, b.get('id')), 0),
    ('/api/team/mark', lambda T, b, u: T.mark(u, b.get('id'), b.get('status')), 0),
]:
    ROUTES[_path] = (_team(_fn), _limit or 256 * 1024)
ROUTES['/api/team/design'] = (_team(lambda T, b, u: T.design(u, b.get('doc'), b.get('page', 0))), 256 * 1024)
ROUTES['/api/team/save'] = (_team(lambda T, b, u: T.save_design(u, b.get('doc'), b.get('project'), b.get('since'))), 60 * 1024 * 1024)
