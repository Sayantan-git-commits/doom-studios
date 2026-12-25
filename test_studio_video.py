import base64
import io
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

from PIL import Image

import studio_video as sv

VIDEO = {'id': 'a' * 32 + '.mp4', 'kind': 'video', 'duration': 6.0, 'hasAudio': True}
IMAGE = {'id': 'b' * 32 + '.png', 'kind': 'image', 'duration': 0, 'hasAudio': False}
MUSIC = {'id': 'c' * 32 + '.mp3', 'kind': 'audio', 'duration': 20.0, 'hasAudio': True}
LIB = {m['id']: m for m in (VIDEO, IMAGE, MUSIC)}


def lookup(media_id):
    if media_id not in LIB:
        raise sv.VideoError('Unknown media id.')
    return LIB[media_id]


def png_data_url():
    buf = io.BytesIO()
    Image.new('RGBA', (8, 8), (255, 0, 0, 128)).save(buf, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()


def spec(**over):
    base = {'canvas': {'width': 1080, 'height': 1920, 'fps': 30, 'background': '#000000'},
            'clips': [{'kind': 'video', 'media': VIDEO['id'], 'start': 0, 'duration': 4, 'in': 1, 'fit': 'blur'},
                      {'kind': 'image', 'media': IMAGE['id'], 'start': 4, 'duration': 3, 'motion': 'zoom-in'},
                      {'kind': 'overlay', 'png': png_data_url(), 'start': 1, 'duration': 2, 'anim': 'slide-up', 'fadeIn': .3}],
            'audio': [{'media': MUSIC['id'], 'start': 0, 'duration': 7, 'volume': .5, 'fadeOut': 1}]}
    base.update(over)
    return base


class ValidateSpecTests(unittest.TestCase):
    def test_total_is_latest_clip_end(self):
        plan = sv.validate_spec(spec(), lookup)
        self.assertEqual(plan['total'], 7)
        self.assertTrue(plan['clips'][0]['audio'])

    def test_video_duration_clamped_to_source(self):
        s = spec()
        s['clips'][0].update({'in': 5, 'duration': 4})
        plan = sv.validate_spec(s, lookup)
        self.assertEqual(plan['clips'][0]['duration'], 1)

    def test_rejects_unknown_media_bad_colour_and_kind_mismatch(self):
        for bad in (spec(clips=[{'kind': 'video', 'media': 'nope', 'start': 0, 'duration': 1}]),
                    spec(canvas={'width': 1080, 'height': 1920, 'background': 'red'}),
                    spec(clips=[{'kind': 'image', 'media': VIDEO['id'], 'start': 0, 'duration': 1}]),
                    spec(clips=[], audio=[])):
            with self.assertRaises(sv.VideoError):
                sv.validate_spec(bad, lookup)

    def test_rejects_non_png_overlay(self):
        with self.assertRaises(sv.VideoError):
            sv.validate_spec(spec(clips=[{'kind': 'overlay', 'png': 'data:text/html;base64,PGI+', 'start': 0, 'duration': 1}]), lookup)

    def test_media_path_rejects_traversal(self):
        for bad in ('../studio_server.py', 'a' * 32 + '.mp4/../x', ''):
            with self.assertRaises(sv.VideoError):
                sv.media_path(bad)


class BuildCommandTests(unittest.TestCase):
    def test_graph_layers_overlays_and_mixes_audio(self):
        plan = sv.validate_spec(spec(), lookup)
        with TemporaryDirectory() as tmp, mock.patch.object(sv, 'ffmpeg_bin', return_value='ffmpeg'):
            script = Path(tmp) / 'graph.txt'
            args = sv.build_command(plan, lambda m: Path(tmp) / m, [Path(tmp) / 'o.png'], Path(tmp) / 'out.mp4', script)
            graph = script.read_text()
        self.assertIn('boxblur', graph)
        self.assertIn('zoompan', graph)
        self.assertIn("between(t,1,3)", graph)
        self.assertIn('amix=inputs=2', graph)
        self.assertEqual(args.count('-i'), 4)
        self.assertIn('[vout]', args)
        self.assertEqual(args[-1], str(Path(tmp) / 'out.mp4'))

    def test_silent_timeline_gets_null_audio(self):
        s = spec(audio=[])
        s['clips'][0]['muted'] = True
        plan = sv.validate_spec(s, lookup)
        with TemporaryDirectory() as tmp, mock.patch.object(sv, 'ffmpeg_bin', return_value='ffmpeg'):
            script = Path(tmp) / 'graph.txt'
            sv.build_command(plan, lambda m: Path(tmp) / m, [Path(tmp) / 'o.png'], Path(tmp) / 'out.mp4', script)
            self.assertIn('anullsrc', script.read_text())


class SequenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.patch = mock.patch.object(sv, 'SEQ_DIR', Path(self.tmp.name))
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def _png(self):
        buf = io.BytesIO()
        Image.new('RGBA', (4, 4)).save(buf, 'PNG')
        return buf.getvalue()

    def test_frames_validate_and_build(self):
        seq = sv.create_sequence()['id']
        for n in range(3):
            data = self._png()
            sv.save_frame(seq, n, io.BytesIO(data), len(data))
        clip = {'kind': 'sequence', 'seq': seq, 'frames': 3, 'start': 1, 'duration': .1, 'x': 10, 'y': 20}
        plan = sv.validate_spec(spec(clips=[clip], audio=[]), lookup)
        with mock.patch.object(sv, 'ffmpeg_bin', return_value='ffmpeg'):
            args = sv.build_command(plan, lambda m: Path(m), [], Path(self.tmp.name) / 'o.mp4', Path(self.tmp.name) / 'g.txt')
            graph = (Path(self.tmp.name) / 'g.txt').read_text()
        self.assertIn('%05d.png', ' '.join(args))
        self.assertIn('overlay=x=10:y=20', graph)

    def test_rejects_missing_frames_bad_ids_and_non_png(self):
        seq = sv.create_sequence()['id']
        with self.assertRaises(sv.VideoError):
            sv.validate_spec(spec(clips=[{'kind': 'sequence', 'seq': seq, 'frames': 2, 'start': 0, 'duration': 1}], audio=[]), lookup)
        with self.assertRaises(sv.VideoError):
            sv.save_frame('../../etc', 0, io.BytesIO(b'x'), 1)
        with self.assertRaises(sv.VideoError):
            sv.save_frame(seq, 0, io.BytesIO(b'GIF89a'), 6)


if __name__ == '__main__':
    unittest.main()
