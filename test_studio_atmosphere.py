import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import studio_atmosphere as a
import studio_mcp as s
import studio_video


class ArtisticBackgroundTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = Path(tempfile.mkdtemp())
        cls.patch = patch.object(s, 'OUTPUT', cls.folder)
        cls.patch.start()
        cls.reply = s.create_artistic_background({'preset': 'solar-ember', 'exposre': 2}, 'Evening')
        cls.facts = json.loads(cls.reply[0])

    @classmethod
    def tearDownClass(cls):
        cls.patch.stop()
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_catalogue_lists_the_presets_and_limits(self):
        found = s.list_artistic_background_presets()
        self.assertEqual(len(found['presets']), 6)
        self.assertEqual(found['settings']['grain']['shadow'][0], .035)

    def test_create_reports_mistakes_and_returns_a_picture(self):
        self.assertIn('exposre', self.facts['notes'][0])
        self.assertEqual(self.facts['settings']['name'], 'Evening')
        self.assertEqual(len(self.reply), 2)

    def test_update_keeps_the_id_and_changes_one_light(self):
        made = json.loads(s.create_artistic_background({'preset': 'cobalt-midnight'})[0])
        changed = json.loads(s.update_artistic_background(made['background_id'], {'lights': {'0': {'x': .31}}})[0])
        self.assertEqual(changed['background_id'], made['background_id'])
        self.assertEqual(changed['settings']['lights'][0], {**made['settings']['lights'][0], 'x': .31})
        with self.assertRaises(s.ToolError):
            s.update_artistic_background(made['background_id'], {'lights': {'9': {'x': 0}}})
        with self.assertRaises(s.ToolError):
            s.update_artistic_background('../../secret', {})

    def test_random_arrangements_repeat_and_keep_the_original(self):
        one, two = (json.loads(s.randomize_artistic_background(self.facts['background_id'], 7)[0]) for _ in range(2))
        self.assertEqual(one['settings'], two['settings'])
        self.assertNotEqual(one['background_id'], self.facts['background_id'])
        self.assertEqual(one['settings']['palette'], self.facts['settings']['palette'])

    def test_saved_preset_can_be_used_again(self):
        kept = s.save_background_preset(self.facts['background_id'], 'House light')
        again = json.loads(s.create_artistic_background({'preset': kept['preset'], 'exposure': 1.2})[0])
        self.assertEqual((again['settings']['lights'], again['settings']['exposure']), (self.facts['settings']['lights'], 1.2))

    def test_post_keeps_the_background_editable(self):
        project = {'version': 1, 'name': 'Light', 'canvas': {'width': 1080, 'height': 1350}, 'layers': [self.facts['layer']],
                   'background': s.get_post_template(s.list_post_templates()[0]['id'])['background']}
        saved = s.create_post_draft(project, 'Caption')
        layer = json.loads(Path(saved['files']['project.json']).read_text(encoding='utf-8'))['layers'][0]
        self.assertEqual(layer['atmosphere']['params']['name'], 'Evening')
        self.assertEqual(layer['atmosphere']['of'], a.studio_3d.quick_hash(layer['src']))
        self.assertTrue(Path(saved['files']['post.png']).stat().st_size > 1_000_000)  # drawn again without loss, grain included

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'ffmpeg is needed')
    def test_animated_loop_exports(self):
        made = s.animate_artistic_background(self.facts['background_id'], {'duration': 2}, [{'at': .5, 'set': {'exposure': 1.3}}])
        self.assertEqual(len(made), 5)
        for kind, codec in (('mp4', 'h264'), ('webm', 'vp9')):
            done = s.export_artistic_background(self.facts['background_id'], kind, 360, 640, fps=12)
            facts = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', done['file']], capture_output=True, text=True).stdout)['streams'][0]
            self.assertEqual((facts['codec_name'], facts['width'], facts['height'], facts['nb_read_frames'], facts['color_space']), (codec, 360, 640, '24', 'bt709'))
        with self.assertRaises(s.ToolError):
            s.export_artistic_background(self.facts['background_id'], 'gif')

    def test_loop_needs_its_frames(self):
        with self.assertRaises(studio_video.VideoError):
            studio_video.validate_loop({'seq': '../x', 'frames': 2, 'fps': 30, 'width': 1080, 'height': 1080, 'format': 'mp4'})
        with self.assertRaises(studio_video.VideoError):
            studio_video.validate_loop({'format': 'exe'})


if __name__ == '__main__':
    unittest.main()
