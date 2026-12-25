import base64
import io
import json
import unittest
import urllib.error
from unittest.mock import patch
from PIL import Image
import image_repair as repair


def picture():
    stream = io.BytesIO()
    Image.new('RGB', (12, 10), '#aabbcc').save(stream, format='PNG')
    return stream.getvalue()


class Response(io.BytesIO):
    pass


class RepairTests(unittest.TestCase):
    def setUp(self):
        self.key = patch.object(repair, '_key', 'test-key-not-real')
        self.key.start()
        self.env = patch.dict(repair.os.environ, {}, clear=True)
        self.env.start()
        self.addCleanup(self.key.stop)
        self.addCleanup(self.env.stop)
        self.body = {'prompt': 'Repair the laptop edges. Keep the boy unchanged.',
                     'image': 'data:image/png;base64,' + base64.b64encode(picture()).decode()}

    def test_edit_uses_reference_prompt_and_returns_only_image_metadata(self):
        captured = []
        def provider(request, timeout):
            captured.append(request)
            self.assertEqual(timeout, 180)
            result = {'candidates': [{'content': {'parts': [{'inlineData': {
                'mimeType': 'image/png', 'data': base64.b64encode(picture()).decode()}}]}}]}
            return Response(json.dumps(result).encode())
        result = repair.repair(self.body, opener=provider)
        self.assertTrue(result['image'].startswith('data:image/png;base64,'))
        self.assertNotIn('test-key-not-real', json.dumps(result))
        self.assertNotIn('test-key-not-real', captured[0].full_url)
        parts = json.loads(captured[0].data)['contents'][0]['parts']
        self.assertIn(self.body['prompt'], parts[0]['text'])
        self.assertEqual(base64.b64decode(parts[1]['inlineData']['data'])[:8], b'\x89PNG\r\n\x1a\n')

    def test_missing_key_and_invalid_input_never_call_provider(self):
        def forbidden(*args, **kwargs):
            self.fail('Invalid repair must not call provider')
        with patch.object(repair, '_key', ''):
            self.assertFalse(repair.status()['configured'])
            with self.assertRaisesRegex(RuntimeError, 'Connect'):
                repair.repair(self.body, opener=forbidden)
        for body in ({**self.body, 'prompt': ''}, {**self.body, 'image': 'https://example.com/picture.png'},
                     {**self.body, 'image': 'data:image/png;base64,INVALID!'}):
            with self.assertRaises(ValueError):
                repair.repair(body, opener=forbidden)

    def test_provider_refusal_and_errors_leave_no_fake_result_or_secret(self):
        with self.assertRaisesRegex(RuntimeError, 'no picture'):
            repair.repair(self.body, opener=lambda *a, **k: Response(b'{"candidates":[]}'))
        def denied(*args, **kwargs):
            raise urllib.error.HTTPError('https://example.com', 403, 'test-key-not-real', {}, None)
        with self.assertRaises(RuntimeError) as error:
            repair.repair(self.body, opener=denied)
        self.assertIn('403', str(error.exception))
        self.assertNotIn('test-key-not-real', str(error.exception))

    def test_config_and_status_never_return_key_and_reject_model_paths(self):
        state = repair.configure({'key': 'test-new-key', 'model': repair.DEFAULT_MODEL})
        self.assertTrue(state['configured'])
        self.assertNotIn('test-new-key', json.dumps(state))
        with self.assertRaises(ValueError):
            repair.configure({'key': 'x', 'model': '../other-provider'})

    def test_concurrent_generation_is_rejected_without_second_charge(self):
        repair._generation_lock.acquire()
        try:
            with self.assertRaisesRegex(RuntimeError, 'Another repair'):
                repair.repair(self.body, opener=lambda *a, **k: self.fail('Second generation'))
        finally:
            repair._generation_lock.release()


if __name__ == '__main__':
    unittest.main()
