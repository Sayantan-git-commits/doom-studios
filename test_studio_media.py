"""Clipping tools, music, voices and the agents' video tools. Needs ffmpeg; nothing is fetched from the internet."""
import io
import json
import os
import unittest
import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

import numpy as np
from mcp.server.mcpserver.exceptions import ToolError

import studio_clips as clips
import studio_mcp_video as tools
import studio_music as music
import studio_video as video
import studio_voice as voice

TRACK = {'id': '0' * 8 + '-0000-0000-0000-' + '0' * 12, 'title': 'Soft &amp; slow', 'creator': 'Someone', 'license': 'by', 'license_version': '4.0',
         'url': 'https://prod-1.storage.jamendo.com/x.mp3', 'duration': 9000, 'genres': ['ambient'], 'tags': [{'name': 'piano'}], 'category': 'music', 'foreign_landing_url': 'https://www.jamendo.com/track/1'}


def wav(sound, rate=22050):
    out = io.BytesIO()
    with wave.open(out, 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate)
        w.writeframes((np.clip(sound, -1, 1) * 32000).astype('<i2').tobytes())
    return out.getvalue()


def tone(seconds, rate=22050):
    return 0.5 * np.sin(2 * np.pi * 330 * np.arange(int(seconds * rate)) / rate)


class Library(unittest.TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        for name in ('MEDIA_DIR', 'EXPORT_DIR'):
            patch = mock.patch.object(video, name, Path(self.folder.name) / name)
            patch.start()
            self.addCleanup(patch.stop)

    def add(self, data, name='a.wav', owner=''):
        return video.save_upload(io.BytesIO(data), len(data), name, owner)

    def test_silences_and_a_cut(self):
        m = self.add(wav(np.concatenate([tone(1), np.zeros(22050), tone(1)])))
        found = clips.run('silences', {'media': m['id']})['silences']
        self.assertEqual(len(found), 1)
        self.assertAlmostEqual(found[0]['start'], 1, delta=.06)
        self.assertAlmostEqual(found[0]['end'], 2, delta=.06)
        part = clips.run('cut', {'media': m['id'], 'in': .5, 'duration': 1.2})['media']
        self.assertAlmostEqual(part['duration'], 1.2, delta=.08)
        self.assertEqual(len(video.list_media()), 2)

    def test_files_of_another_brand_stay_closed(self):
        m = self.add(wav(tone(2)), owner='brand-a')
        for owner in ('', 'brand-b'):
            with self.assertRaises(video.VideoError):
                clips.run('silences', {'media': m['id']}, owner)
        self.assertEqual(clips.run('silences', {'media': m['id']}, 'brand-a'), {'silences': []})

    def test_written_music_has_the_length_and_a_steady_beat(self):
        m = music.make({'mood': 'festive', 'seconds': 16, 'seed': 2})
        self.assertAlmostEqual(m['duration'], 16, delta=.1)
        beats = np.diff(clips.run('beats', {'media': m['id']})['beats'])
        self.assertGreater(len(beats), 20)
        self.assertLessEqual(sum(abs(beats - np.median(beats)) > .05), 1, 'only the fading end may slip')
        short = clips.run('fit-music', {'media': m['id'], 'length': 9})['media']
        self.assertAlmostEqual(short['duration'], 9, delta=.1)
        self.assertEqual(len(list(video.MEDIA_DIR.glob(short['id']))), 1)
        with self.assertRaises(video.VideoError):
            music.make({'mood': 'nonsense', 'seconds': 10})

    def test_search_keeps_only_usable_licences_and_remembers_the_credit(self):
        closed = {**TRACK, 'id': '1' + TRACK['id'][1:], 'license': 'by-nc'}
        with mock.patch.object(music, '_get', return_value={'results': [TRACK, closed]}):
            found = music.search('calm piano')['tracks']
        self.assertEqual([t['id'] for t in found], [TRACK['id']])
        self.assertEqual(found[0]['credit'], '"Soft & slow" by Someone (CC BY 4.0)')

        class Shop:
            def open(self, request, timeout=0):
                return io.BytesIO(wav(tone(6)))
        with mock.patch.object(music.urllib.request, 'build_opener', return_value=Shop()):
            m = music.take(TRACK['id'])
            self.assertEqual(music.take(TRACK['id'])['id'], m['id'], 'fetched only once')
        self.assertTrue(m['needsCredit'])
        self.assertAlmostEqual(m['duration'], 6, delta=.15)
        louder = clips.run('even-volume', {'media': m['id']})['media']
        self.assertEqual(louder['credit'], m['credit'], 'a changed copy still names its author')

    def test_tracks_from_unknown_sites_are_refused(self):
        for url in ('http://jamendo.com/a.mp3', 'https://evil.example/a.mp3', 'https://jamendo.com.evil.example/a', 'https://127.0.0.1/a', 'file:///c:/x'):
            self.assertFalse(music._allowed(url), url)
        with mock.patch.object(music, '_near', {}), mock.patch.object(music, '_get', return_value={**TRACK, 'url': 'https://evil.example/a.mp3'}), self.assertRaises(video.VideoError):
            music.take(TRACK['id'])

    def test_deleting_takes_the_side_files_along(self):
        m = self.add(wav(tone(2)))
        video.peaks(m['id'])
        (video.MEDIA_DIR / (m['id'] + '.wordsen.json')).write_text('{"words": []}')
        self.assertEqual(len(video.list_media()), 1)
        video.delete_media(m['id'])
        self.assertEqual(list(video.MEDIA_DIR.iterdir()), [])

    def test_voices_wait_for_their_pack(self):
        with mock.patch.dict(os.environ, {'STUDIO_VOICE_DIR': self.folder.name}):
            got = voice.catalog()
            self.assertGreater(len(got['voices']), 1000)
            self.assertEqual(len({v['id'] for v in got['voices']}), len(got['voices']))
        with self.assertRaises(video.VideoError):
            voice.speak({'voice': 'us:../../x', 'text': 'hello'})


class Hindi(unittest.TestCase):
    def test_reads_like_a_person(self):
        import studio_hindi as h
        for text, want in {
            '₹1,25,000': 'एक लाख पच्चीस हज़ार रुपये', '1.25%': 'एक दशमलव दो पाँच प्रतिशत', '₹2.5 crore': 'दो दशमलव पाँच करोड़ रुपये',
            '25/12/1998': 'पच्चीस दिसंबर उन्नीस सौ अट्ठानवे', 'Aaj hum apna portfolio check karenge': 'आज हम अपना पोर्टफ़ोलियो चेक करेंगे',
            'SIP और ETF': 'एस आई पी और ई टी एफ़', 'बाजार में OTP 4821': 'बाज़ार में ओ टी पी चार आठ दो एक', 'This is the best': 'This is the बेस्ट',
        }.items():
            self.assertEqual(h.say(text), __import__('unicodedata').normalize('NFC', want))
        self.assertEqual(h.say('DOOM खोलो', {'doom': 'असरैक्स'}), 'असरैक्स खोलो')
        self.assertEqual(len(h.TO99), 100)

    def test_silent_a(self):
        import studio_hindi as h
        for word, want in {'कमल': 'kˈʌməl', 'पहले': 'pˈʌhlˌeː', 'राज्य': 'ɾˈaːɟjə', 'बाज़ार': 'baːzˈaːɾ', 'नमस्ते': 'nəmˈʌstˌeː'}.items():
            self.assertEqual(h.word_sounds(word), want)

    def test_feelings_mix(self):
        import studio_emotion as e
        happy, calm, both = e.mix({'happy': 1}), e.mix({'calm': 1}), e.mix({'happy': .5, 'calm': .5})
        for k in ('pitch', 'melody', 'speed', 'energy'):
            self.assertTrue(min(happy[k], calm[k]) < both[k] < max(happy[k], calm[k]), k)
        for k, (_, low, high, _) in e.CONTROLS.items():  # nothing leaves its limits, however much is piled on
            self.assertTrue(low <= e.mix({'angry': 1.5, 'excited': 1.5}, {'speed': 2, 'pitch': 8})[k] <= high, k)
        self.assertEqual(e.mix({}), e.NEUTRAL)

    def test_marks(self):
        import studio_emotion as e
        got = e.parts('[udaas .6] Paisa gaya. [pause .4] *Par* seekh mili. [/] Chalo.', {}, {})
        self.assertEqual([p.get('text', p.get('pause')) for p in got], ['Paisa gaya.', .4, 'Par', 'seekh mili.', 'Chalo.'])
        self.assertLess(got[0]['how']['pitch'], 0)
        self.assertEqual(got[-1]['how'], e.NEUTRAL)
        self.assertEqual(e.plain('[happy] Haan *ji* [pause 1]'), 'Haan ji')
        for bad in ('zzz', 'happy 9', {'happy': True}, {'happy': float('nan')}):
            with self.assertRaises(video.VideoError):
                e.feelings_of(bad)

    def test_own_words_are_checked(self):
        with self.assertRaises(video.VideoError):
            voice._own({'a': 3})


class Agents(unittest.TestCase):
    def test_a_token_only_travels_protected(self):
        with mock.patch.dict(os.environ, {'STUDIO_URL': 'http://studio.example', 'STUDIO_TOKEN': 'x'}), self.assertRaises(ToolError):
            tools.studio_url()
        with mock.patch.dict(os.environ, {'STUDIO_URL': 'https://studio.example/', 'STUDIO_TOKEN': 'x'}):
            self.assertEqual(tools.studio_url(), 'https://studio.example')
        with mock.patch.dict(os.environ, {'STUDIO_URL': 'file:///c:/x'}), self.assertRaises(ToolError):
            tools.studio_url()

    def test_every_tool_is_registered_with_a_description(self):
        import asyncio
        import studio_mcp
        names = {t.name: t.description for t in asyncio.run(studio_mcp.server.list_tools())}
        for name in ('video_guide', 'find_video_effects', 'list_video_media', 'add_video_media', 'search_music', 'use_music', 'make_music', 'list_voices', 'speak_text', 'voice_controls', 'find_text_designs',
                     'listen_to_media', 'change_media', 'edit_video', 'preview_video', 'render_video', 'video_render_status', 'open_rendered_video'):
            self.assertTrue(names.get(name), name)


if __name__ == '__main__':
    unittest.main()
