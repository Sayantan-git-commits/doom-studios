import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch
import studio_server
import studio_db
from studio_server import Handler, PORT, StudioHTTPServer


ADMIN = {'id': 1, 'email': studio_db.ADMIN_EMAIL, 'name': 'A', 'role': 'admin', 'workspace': studio_db.ADMIN_EMAIL, 'brand': None}


class StudioServerTests(unittest.TestCase):
    def setUp(self):  # signing in has its own tests in test_studio_brands.py
        p = patch.object(Handler, '_user', lambda _: ADMIN)
        p.start()
        self.addCleanup(p.stop)

    def test_port_cannot_be_shared_by_two_studio_servers(self):
        first = StudioHTTPServer(('127.0.0.1', 0), Handler)
        try:
            with self.assertRaises(OSError):
                second = StudioHTTPServer(first.server_address, Handler)
                second.server_close()
        finally:
            first.server_close()

    def test_login_video_streams_but_other_videos_stay_blocked(self):
        srv = StudioHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{srv.server_address[1]}'
        host = {'Host': f'127.0.0.1:{PORT}'}
        try:
            req = urllib.request.Request(base + '/auth-motion.webm', headers={**host, 'Range': 'bytes=0-99'})
            with urllib.request.urlopen(req) as res:
                self.assertEqual(res.status, 206)
                self.assertEqual(res.headers['Content-Type'], 'video/webm')
                self.assertEqual(len(res.read()), 100)
            for path in ('/other.webm', '/video-media/auth-motion.webm', '/studio_db.py'):
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(urllib.request.Request(base + path, headers=host))
                self.assertEqual(ctx.exception.code, 403)
        finally:
            srv.shutdown()
            srv.server_close()

    def test_agent_drafts_are_listed_and_opened(self):
        srv = StudioHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{srv.server_address[1]}/api/agent-drafts'
        host = {'Host': f'127.0.0.1:{PORT}'}
        get = lambda path: urllib.request.urlopen(urllib.request.Request(base + path, headers=host))
        try:
            with tempfile.TemporaryDirectory() as tmp, patch.object(studio_server, 'DRAFTS', Path(tmp)):
                for n, name in enumerate(('Launch', 'Hiring')):
                    folder = Path(tmp) / (str(n) * 32)
                    folder.mkdir()
                    (folder / 'project.json').write_text(json.dumps({'name': name}), encoding='utf-8')
                    (folder / 'post.svg').write_text('<svg/>', encoding='utf-8')
                    (folder / 'caption.txt').write_text('private', encoding='utf-8')
                with get('') as res:
                    drafts = json.load(res)['drafts']
                self.assertEqual({d['name'] for d in drafts}, {'Launch', 'Hiring'})
                with get(f'/{"0" * 32}/project.json') as res:
                    self.assertEqual(json.load(res)['name'], 'Launch')
                with get(f'/{"0" * 32}/post.svg') as res:
                    self.assertEqual(res.headers['Content-Type'], 'image/svg+xml')
                    self.assertIn('sandbox', res.headers['Content-Security-Policy'])
                for path in (f'/{"0" * 32}/caption.txt', '/../studio_db.py', f'/{"9" * 32}/project.json'):
                    with self.assertRaises(urllib.error.HTTPError) as ctx:
                        get(path)
                    self.assertIn(ctx.exception.code, (403, 404))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_plot_options_and_render_endpoints(self):
        srv = StudioHTTPServer(('127.0.0.1', 0), Handler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        local_headers = {'Host': f'127.0.0.1:{PORT}', 'Content-Type': 'application/json'}
        try:
            port = srv.server_address[1]
            opts_req = urllib.request.Request(f'http://127.0.0.1:{port}/api/plot/options', headers={'Host': f'127.0.0.1:{PORT}'})
            with urllib.request.urlopen(opts_req) as res:
                self.assertEqual(res.status, 200)
                opts = json.loads(res.read().decode('utf-8'))
                self.assertEqual(opts['engine'], 'matplotlib')
                self.assertTrue(any(c['id'] == 'multi-line' for c in opts['chartTypes']))

            req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/plot',
                data=json.dumps({
                    'type': 'grouped-bar',
                    'title': 'Server Plot Test',
                    'dataText': 'Quarter,A,B\nQ1,10,20\nQ2,15,25',
                }).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with urllib.request.urlopen(req) as res:
                self.assertEqual(res.status, 200)
                payload = json.loads(res.read().decode('utf-8'))
                self.assertEqual(payload['status'], 'ok')
                self.assertTrue(payload['imageDataUrl'].startswith('data:image/png;base64,'))
                self.assertEqual(payload['layer']['plotSpec']['type'], 'grouped-bar')

            parse_req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/plot/parse',
                data=json.dumps({'dataText': 'Ticker\tReturn\tVol\nTCS\t4.2\t120'}).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with urllib.request.urlopen(parse_req) as res:
                parsed = json.loads(res.read().decode('utf-8'))
                self.assertEqual(parsed['suggestedLabelColumn'], 'Ticker')
                self.assertEqual(parsed['suggestedValueColumns'], ['Return', 'Vol'])

            svg_req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/chart/svg',
                data=json.dumps({
                    'type': 'horizontal-bar',
                    'source': 'Test fixture',
                    'sourceUrl': 'https://example.com/test',
                    'asOf': 'Test only',
                    'dataText': 'Company,Change\nTCS,4.2\nINFY,-1.1',
                }).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with urllib.request.urlopen(svg_req) as res:
                svg_payload = json.loads(res.read().decode('utf-8'))
                self.assertEqual(svg_payload['engine'], 'svg')
                self.assertGreater(len(svg_payload['layers']), 3)

            tbl_req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/table',
                data=json.dumps({
                    'columns': [{'key': 'k', 'label': 'Metric'}, {'key': 'v', 'label': 'Value'}],
                    'rows': [{'k': 'Breadth', 'v': '52%'}],
                }).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with urllib.request.urlopen(tbl_req) as res:
                tbl_payload = json.loads(res.read().decode('utf-8'))
                self.assertEqual(tbl_payload['engine'], 'svg')
                self.assertGreater(len(tbl_payload['layers']), 2)

            bad_req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/plot',
                data=json.dumps({'type': 'horizontal-bar', 'dataText': 'label,value\nBad,abc'}).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(bad_req)
            self.assertEqual(ctx.exception.code, 400)

            # Static GET protection: DB and Python source must return 403, index.html returns 200
            for blocked in ('/studio_storage.db', '/studio_server.py'):
                req_blk = urllib.request.Request(f'http://127.0.0.1:{port}{blocked}', headers={'Host': f'127.0.0.1:{PORT}'})
                with self.assertRaises(urllib.error.HTTPError) as bctx:
                    urllib.request.urlopen(req_blk)
                self.assertEqual(bctx.exception.code, 403)
            with urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/index.html', headers={'Host': f'127.0.0.1:{PORT}'})) as ok_res:
                self.assertEqual(ok_res.status, 200)

            # Reject non-JSON Content-Type on plot POST
            ct_req = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/plot',
                data=b'{}',
                headers={'Host': f'127.0.0.1:{PORT}', 'Content-Type': 'text/plain'},
                method='POST',
            )
            with self.assertRaises(urllib.error.HTTPError) as ct_ctx:
                urllib.request.urlopen(ct_req)
            self.assertEqual(ct_ctx.exception.code, 415)

            # Verify >100 rows in /api/chart/svg dataText are NOT truncated at 100
            csv_120 = 'x,y,label\n' + '\n'.join(f'{i},{i * 0.5},P{i}' for i in range(120))
            big_svg = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/plot',
                data=json.dumps({
                    'engine': 'svg',
                    'type': 'line',
                    'source': 'Test fixture',
                    'sourceUrl': 'https://example.com/test',
                    'asOf': 'Test only',
                    'dataText': csv_120,
                }).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with urllib.request.urlopen(big_svg) as bres:
                bpayload = json.loads(bres.read().decode('utf-8'))
                self.assertEqual(bpayload['engine'], 'svg')
                self.assertEqual(len(bpayload['layers'][0]['dataComponent']['spec']['data']), 120)

            mkt_opts = urllib.request.Request(f'http://127.0.0.1:{port}/api/market-data/options', headers={'Host': f'127.0.0.1:{PORT}'})
            with urllib.request.urlopen(mkt_opts) as mres:
                mopts = json.loads(mres.read().decode('utf-8'))
                self.assertTrue(any(p['id'] == 'nifty_5d_curve' for p in mopts['presets']))

            bad_mkt = urllib.request.Request(
                f'http://127.0.0.1:{port}/api/market-data/fetch',
                data=json.dumps({'symbols': 'BAD!'}).encode('utf-8'),
                headers=local_headers,
                method='POST',
            )
            with self.assertRaises(urllib.error.HTTPError) as mctx:
                urllib.request.urlopen(bad_mkt)
            self.assertEqual(mctx.exception.code, 400)
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == '__main__':
    unittest.main()
