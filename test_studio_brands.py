"""Brand sign-in: who gets in, what a brand must answer, and that no account sees another's work."""
import io
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import studio_db
import studio_paths
import studio_server
import studio_video
from studio_brands import BrandError, brand_id, clean_profile
from studio_server import Handler, PORT, StudioHTTPServer

CAFE = {'about': 'Fresh coffee delivered in 20 minutes', 'offers': ['Coffee', 'Cakes'], 'hasApp': True,
        'googlePlay': 'play.google.com/store/apps/details?id=com.brew', 'website': 'brewco.com', 'color': '#7a3b12'}
SHOP = {'about': 'Hand made wooden toys', 'offers': ['Toys'], 'hasApp': False, 'contact': '12 Lake Road, Kolkata'}


class ProfileTests(unittest.TestCase):
    def refused(self, field, **change):
        with self.assertRaises(BrandError) as ctx:
            clean_profile({**CAFE, **change})
        self.assertEqual(ctx.exception.field, field)

    def test_answers_are_cleaned(self):
        p = clean_profile(CAFE)
        self.assertEqual(p['googlePlay'], 'https://play.google.com/store/apps/details?id=com.brew')
        self.assertEqual(p['website'], 'https://brewco.com')

    def test_a_brand_without_an_app_needs_another_place(self):
        self.assertEqual(clean_profile(SHOP)['contact'], '12 Lake Road, Kolkata')
        with self.assertRaises(BrandError) as ctx:
            clean_profile({**SHOP, 'contact': ''})
        self.assertEqual(ctx.exception.field, 'website')

    def test_store_links_are_dropped_when_there_is_no_app(self):
        self.assertEqual(clean_profile({**CAFE, 'hasApp': False})['googlePlay'], '')

    def test_bad_answers_name_the_field(self):
        self.refused('googlePlay', googlePlay='https://example.com/app')
        self.refused('googlePlay', googlePlay='https://play.google.com.evil.com/x')
        self.refused('googlePlay', googlePlay='', website='')
        self.refused('website', website='javascript:alert(1)')
        self.refused('website', website='not a site')
        self.refused('website', website='https://user:pw@brewco.com')
        self.refused('appStore', appStore='https://brewco.com')
        self.refused('hasApp', hasApp='yes')
        self.refused('about', about='')
        self.refused('offers', offers=[])
        self.refused('offers', offers=list('abcde'))
        self.refused('color', color='red')
        self.refused('logo', logo='data:image/svg+xml;base64,PHN2Zz4=')
        self.refused('logo', logo='data:image/png;base64,aGVsbG8=')

    def test_spelling_of_the_name_does_not_matter(self):
        self.assertEqual({brand_id(n) for n in ('Brew & Co', 'brew co', 'BREW-CO ')}, {'brewco'})
        self.assertEqual(brand_id('मिठाई घर'), brand_id(' मिठाई घर'))


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        root = Path(self.tmp.name)
        for target, name, value in ((studio_db, 'SQLITE_PATH', root / 'test.db'), (studio_db, 'PG_PORT', 1),
                                    (studio_video, 'MEDIA_DIR', root / 'media'), (studio_video, 'EXPORT_DIR', root / 'exports'),
                                    (studio_paths, 'AGENT_KEY', root / 'key'), (studio_db, 'OPEN_SIGNUPS', True), (studio_db, '_wrong', {})):
            p = patch.object(target, name, value); p.start(); self.addCleanup(p.stop)
        self.db = studio_db.DatabaseAdapter()
        self.assertEqual(self.db.engine, 'sqlite')
        self.db.register('owner@doom.test', 'owner-password')  # the first account owns the Studio; the tests are about the others
        p = patch.object(studio_server, 'db', self.db); p.start(); self.addCleanup(p.stop)
        self.srv = StudioHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown(); self.srv.server_close(); self.tmp.cleanup()

    def call(self, path, body=None, token=None, raw=None):
        headers = {'Host': f'127.0.0.1:{PORT}', 'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f'http://127.0.0.1:{self.srv.server_address[1]}{path}', data=data, headers=headers)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def get(self, path, token=None, method='GET', **headers):
        """Status, headers and bytes, with the sign-in as a header."""
        headers = {'Host': f'127.0.0.1:{PORT}', **({'Authorization': 'Bearer ' + token} if token else {}), **headers}
        try:
            with urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{self.srv.server_address[1]}{path}', headers=headers, method=method)) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()

    def test_nothing_answers_before_signing_in(self):
        for path in ('media', 'exports', 'info', 'options', 'voices', 'file/x', 'original/x', 'thumb/x', 'download/a.mp4', 'project/a.mp4', 'peaks?id=x',
                     'strip?id=x', 'music/search?q=a', 'render/status?id=x', 'export/status?id=x', 'voices/sample?id=x', 'voices/try?id=x', 'nothing'):
            self.assertEqual(self.get('/api/video/' + path)[0], 401, path)
        for path in ('/api/agent-drafts', '/api/repair/status', '/api/plot/options', '/api/market-data/options', '/api/user/data', '/hero.html', '/brand/doom-logo.png'):
            self.assertEqual(self.get(path)[0], 401, path)
        for path in ('upload?name=a.png', 'seq', 'seq/frame?id=x&n=0', 'export', 'delete', 'tool', 'music', 'music/take', 'voices/speak', 'voices/try',
                     'voices/install', 'still', 'edit', 'render'):
            self.assertEqual(self.call('/api/video/' + path, {})[0], 401, path)
        for path in ('/api/remove', '/api/analyze', '/api/repair', '/api/repair/config', '/api/plot', '/api/table', '/api/market-data/fetch', '/api/user/save'):
            self.assertEqual(self.call(path, {})[0], 401, path)
        self.assertEqual(self.call('/api/video/upload?name=a.png', raw=b'x' * 3_000_000)[0], 401)
        self.assertFalse(studio_video.MEDIA_DIR.exists())
        for token in ('wrong', 'agent-', ''):
            self.assertEqual(self.get('/api/video/media', token)[0], 401)
        for path in ('/', '/index.html', '/video.html', '/video-editor.js', '/style.css', '/doom-mark.webp', '/auth-poster.webp', '/fonts/StudioHeadline.ttf', '/api/health'):
            self.assertEqual(self.get(path)[0], 200, path)

    def test_files_stay_closed_however_they_are_spelled(self):
        token = self.signup()[1]['token']
        for path in ('/video-media/a.png', '/%76ideo-media/a.png', '/VIDEO-MEDIA/a.png', '/fonts/../video-exports/a.png', '/fonts/%2e%2e/mcp-output/a.svg',
                     '/.studio-agent-key', '/%2estudio-agent-key', '/studio_storage.db', '/studio_paths.py', '/fonts/'):
            self.assertEqual(self.get(path, token)[0], 403, path)
        ask = lambda path, token=None: self.get(path, token, method='HEAD')[0]
        self.assertEqual((ask('/brand/doom-logo.png', token), ask('/brand/doom-logo.png'), ask('/video-media/a.png', token), ask('/api/video/media', token)), (200, 401, 403, 405))

    def test_one_sign_in_opens_pictures_and_videos_too(self):
        self.signup()
        body = json.dumps({'email': 'a@brew.co', 'password': 'secret12', 'brand': 'Brew & Co'}).encode()
        req = urllib.request.Request(f'http://127.0.0.1:{self.srv.server_address[1]}/api/auth/login', data=body, headers={'Host': f'127.0.0.1:{PORT}', 'X-Forwarded-Proto': 'https'})
        with urllib.request.urlopen(req) as r:
            cookie = r.headers['Set-Cookie']
        for part in ('HttpOnly', 'SameSite=Lax', 'Secure', 'Path=/'):
            self.assertIn(part, cookie)
        kept = cookie.split(';')[0]
        picture = io.BytesIO(); Image.new('RGB', (4, 4)).save(picture, 'PNG')
        token = kept.split('=')[1]
        media = self.call('/api/video/upload?name=cup.png', raw=picture.getvalue(), token=token)[1]['id']
        self.assertEqual(self.get('/api/video/file/' + media, Cookie='other=1; ' + kept)[2], picture.getvalue())
        self.assertEqual(self.get('/api/video/media', Cookie=kept, Origin='https://evil.example')[0], 403)
        self.assertIn(kept, self.get('/api/auth/me', token)[1]['Set-Cookie'])  # a session from before the cookie gets one
        self.call('/api/auth/logout', {}, token=token)
        self.assertEqual(self.get('/api/video/file/' + media, Cookie=kept)[0], 401)

    def test_an_agent_on_this_computer_signs_in_with_the_key_file(self):
        self.assertEqual(studio_paths.agent_key(), '')
        key = studio_paths.agent_key(create=True)
        self.assertEqual((len(key), studio_paths.agent_key(create=True)), (70, key))
        status, _, me = self.get('/api/auth/me', key)
        self.assertEqual((status, json.loads(me)['user']['workspace']), (200, studio_db.ADMIN_EMAIL))
        self.assertEqual(self.get('/api/video/media', key)[0], 200)
        import studio_mcp_video
        seen = []
        def opened(req, timeout=0):
            seen.append(req.get_header('Authorization')); raise urllib.error.URLError('stop')
        for where, token, sent in (('http://127.0.0.1:8770', '', 'Bearer ' + key), ('https://studio.example.com', '', None), ('https://studio.example.com', 'mine', 'Bearer mine')):
            with patch.dict('os.environ', {'STUDIO_URL': where, 'STUDIO_TOKEN': token}), patch.object(studio_mcp_video, '_open', opened), self.assertRaises(Exception):
                studio_mcp_video.call('/media')
            self.assertEqual(seen.pop(), sent, where)

    def signup(self, brand='Brew & Co', email='a@brew.co', profile=CAFE, password='secret12'):
        return self.call('/api/auth/register', {'email': email, 'password': password, 'name': 'A', 'brand': brand, 'profile': profile})

    def test_sign_up_then_sign_in_as_brand_and_as_person(self):
        status, made = self.signup()
        self.assertEqual((status, made['user']['brand']['name'], made['user']['role']), (200, 'Brew & Co', 'user'))
        status, again = self.call('/api/auth/login', {'email': 'A@brew.co', 'password': 'secret12', 'brand': 'brew co'})
        self.assertEqual((status, again['user']['workspace']), (200, 'brand:brewco'))
        status, me = self.call('/api/auth/me', token=again['token'])
        self.assertEqual(me['user']['brand']['profile']['offers'], ['Coffee', 'Cakes'])
        status, person = self.call('/api/auth/login', {'email': 'a@brew.co', 'password': 'secret12'})
        self.assertEqual((status, person['user']['brand'], person['user']['workspace']), (200, None, 'a@brew.co'))

    def test_all_three_must_match(self):
        self.signup(); self.signup('Toy House', 'b@toy.in', SHOP)
        for body in ({'email': 'a@brew.co', 'password': 'wrong', 'brand': 'Brew & Co'},
                     {'email': 'a@brew.co', 'password': 'secret12', 'brand': 'Toy House'},
                     {'email': 'a@brew.co', 'password': 'secret12', 'brand': 'Nobody'},
                     {'email': 'a@brew.co', 'password': 'secret12', 'brand': ''},
                     {'email': 'a@brew.co', 'password': 'secret12', 'brand': 'DOOM'}):
            self.assertEqual(self.call('/api/auth/login', body)[0], 401, body)

    def test_a_refused_sign_up_leaves_no_account(self):
        status, out = self.signup(profile={**CAFE, 'about': ''})
        self.assertEqual((status, out['field']), (400, 'about'))
        self.assertFalse(self.db.has_account('a@brew.co'))

    def test_names_are_taken_once(self):
        self.signup()
        for name in ('BREW CO', 'brew-co', '!!'):
            status, out = self.signup(name, 'c@c.co')
            self.assertEqual((status, out['field']), (400, 'brand'), name)
            self.assertEqual(self.call('/api/brand/check', {'brand': name})[0], 400)
        self.assertFalse(self.db.has_account('c@c.co'))

    def test_an_existing_person_adds_a_brand_only_with_their_password(self):
        self.call('/api/auth/register', {'email': 'a@brew.co', 'password': 'mine1234', 'name': 'A'})
        status, out = self.signup(password='guess999')
        self.assertEqual((status, out['field']), (400, 'password'))
        self.assertEqual(self.signup(password='mine1234')[0], 200)

    def test_work_stays_inside_its_account(self):
        brew, toy = self.signup()[1]['token'], self.signup('Toy House', 'b@toy.in', SHOP)[1]['token']
        self.call('/api/user/save', {'project': {'name': 'Brew post', 'layers': []}, 'createVersion': True,
                                     'brandAssets': [{'name': 'Cup'}]}, token=brew)
        self.assertEqual(self.call('/api/auth/me', token=brew)[1]['project']['name'], 'Brew post')
        other = self.call('/api/auth/me', token=toy)[1]
        self.assertEqual((other['project'], other['brandAssets']), (None, []))
        self.assertEqual(self.call('/api/user/versions', {}, token=toy)[1]['versions'], [])
        person = self.call('/api/auth/login', {'email': 'a@brew.co', 'password': 'secret12'})[1]
        self.assertIsNone(person['project'])
        picture = io.BytesIO(); Image.new('RGB', (4, 4)).save(picture, 'PNG')
        status, media = self.call('/api/video/upload?name=cup.png', raw=picture.getvalue(), token=brew)
        self.assertEqual(status, 200)
        count = lambda token=None: len(self.call('/api/video/media', token=token)[1]['media'])
        self.assertEqual((count(brew), count(toy)), (1, 0))
        self.assertEqual(self.call('/api/video/delete', {'id': media['id']}, token=toy)[0], 400)
        for kind in ('file', 'original', 'thumb'):  # knowing the name of someone's file does not open it
            self.assertEqual((self.get(f"/api/video/{kind}/{media['id']}", brew)[0], self.get(f"/api/video/{kind}/{media['id']}", toy)[0]), (200, 404))
        for what in ('peaks', 'strip'):
            self.assertEqual(self.get(f"/api/video/{what}?id={media['id']}", toy)[0], 404)
        stolen = {'canvas': {'width': 1080, 'height': 1920}, 'clips': [{'kind': 'image', 'media': media['id'], 'start': 0, 'duration': 1}]}
        self.assertIn('no longer in the library', self.call('/api/video/export', stolen, token=toy)[1]['error'])
        exports = studio_video.EXPORT_DIR; exports.mkdir()
        (exports / 'brew-1.mp4').write_bytes(b'film'); (exports / 'brew-1.mp4.owner').write_text('brand:brewco')
        self.assertEqual((self.get('/api/video/download/brew-1.mp4', brew)[0], self.get('/api/video/download/brew-1.mp4', toy)[0]), (200, 404))
        self.assertEqual(self.get('/api/agent-drafts', toy)[0], 403)
        self.assertEqual(count(brew), 1)

    def test_only_the_brand_changes_its_details(self):
        token = self.signup()[1]['token']
        status, out = self.call('/api/brand/profile', {'profile': SHOP}, token=token)
        self.assertEqual((status, out['brand']['profile']['hasApp']), (200, False))
        person = self.call('/api/auth/login', {'email': 'a@brew.co', 'password': 'secret12'})[1]['token']
        self.assertEqual(self.call('/api/brand/profile', {'profile': CAFE}, token=person)[0], 401)
        self.assertEqual(self.call('/api/brand/profile', {'profile': CAFE})[0], 401)

    def test_signing_out_ends_the_brand_session(self):
        token = self.signup()[1]['token']
        self.call('/api/auth/logout', {'token': token})
        self.assertEqual(self.call('/api/auth/me', token=token)[0], 401)

    def test_only_the_first_account_can_be_made_and_it_owns_the_studio(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(studio_db, 'SQLITE_PATH', Path(folder) / 'new.db'), patch.object(studio_db, 'OPEN_SIGNUPS', False):
            db = studio_db.DatabaseAdapter()
            self.assertFalse(db._any_account())  # no built-in account and no built-in password
            made = db.register('me@doom.test', 'long-enough')
            self.assertEqual((made['user']['role'], made['user']['workspace']), ('admin', studio_db.ADMIN_EMAIL))
            with self.assertRaisesRegex(ValueError, 'closed'):
                db.register('stranger@doom.test', 'long-enough')
            with self.assertRaisesRegex(ValueError, 'closed'):
                db.register_brand('stranger@doom.test', 'long-enough', None, 'Stranger', SHOP)
            side = db.register_brand('me@doom.test', 'long-enough', None, 'Side Shop', SHOP)  # the owner may add brands
            self.assertEqual((side['user']['role'], side['user']['workspace']), ('admin', 'brand:sideshop'))

    def test_guessing_passwords_is_stopped_and_answers_tell_nothing(self):
        self.signup()
        ask = lambda email, password: self.call('/api/auth/login', {'email': email, 'password': password})
        self.assertEqual(ask('a@brew.co', 'wrong')[1]['error'], ask('nobody@brew.co', 'wrong')[1]['error'])
        for _ in range(studio_db.TRIES):
            ask('a@brew.co', 'wrong')
        self.assertIn('Too many', ask('a@brew.co', 'secret12')[1]['error'])
        self.assertNotIn('Too many', ask('b@brew.co', 'wrong')[1]['error'])


if __name__ == '__main__':
    unittest.main()
