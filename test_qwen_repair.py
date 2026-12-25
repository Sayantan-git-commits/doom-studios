import base64
import io
import json
import unittest
import urllib.error
from unittest.mock import patch
from PIL import Image
import image_repair
import qwen_repair


def png():
    stream = io.BytesIO()
    Image.new('RGB', (20, 16), '#a0b0c0').save(stream, format='PNG')
    return stream.getvalue()


class QwenRepairTests(unittest.TestCase):
    def test_upload_queue_gallery_result_and_single_generation(self):
        requests = []
        result = [[{'image': {'url': qwen_repair.BASE + '/gradio_api/file=/tmp/result.png'}}], 42]
        responses = [json.dumps(['/tmp/upload.png']).encode(), b'{"event_id":"abc123"}',
                     ('event: heartbeat\ndata: null\n\nevent: complete\ndata: '+json.dumps(result)+'\n\n').encode(), png()]
        def transport(request, timeout):
            requests.append(request)
            return io.BytesIO(responses.pop(0))
        output = qwen_repair.edit(png(), 'Repair the laptop', 'hf_test', opener=transport)
        self.assertEqual(output, png())
        self.assertEqual(len(requests), 4)
        self.assertTrue(all(r.full_url.startswith(qwen_repair.BASE) for r in requests))
        payload = json.loads(requests[1].data)['data']
        self.assertEqual(payload[0][0]['image']['path'], '/tmp/upload.png')
        self.assertEqual(payload[1], 'Repair the laptop')
        self.assertFalse(payload[-1], 'Remote prompt rewrite must stay disabled')
        self.assertNotIn('hf_test', requests[1].data.decode())

    def test_quota_is_actionable_and_has_no_retries_or_paid_fallback(self):
        calls = []
        def limited(request, timeout):
            calls.append(request)
            raise urllib.error.HTTPError(request.full_url, 429, 'hf_secret', {}, None)
        with self.assertRaisesRegex(RuntimeError, 'quota') as caught:
            qwen_repair.edit(png(), 'Repair', 'hf_secret', opener=limited)
        self.assertEqual(len(calls), 1)
        self.assertNotIn('hf_secret', str(caught.exception))

    def test_untrusted_output_host_is_not_fetched(self):
        result = [[{'image': {'url': 'http://127.0.0.1/private'}}], 42]
        responses = [b'["/tmp/upload.png"]', b'{"event_id":"abc123"}',
                     ('event: complete\ndata: '+json.dumps(result)+'\n\n').encode()]
        def transport(request, timeout):
            return io.BytesIO(responses.pop(0))
        with self.assertRaisesRegex(RuntimeError, 'unsupported image location'):
            qwen_repair.edit(png(), 'Repair', opener=transport)
        self.assertEqual(len(responses), 0)

    def test_sse_quota_error_does_not_expose_upstream_detail(self):
        responses = [b'["/tmp/upload.png"]', b'{"event_id":"abc123"}',
                     b'event: error\ndata: "GPU quota exhausted hf_secret"\n\n']
        with self.assertRaisesRegex(RuntimeError, 'quota') as caught:
            qwen_repair.edit(png(), 'Repair', 'hf_secret', opener=lambda *a, **k: io.BytesIO(responses.pop(0)))
        self.assertNotIn('hf_secret', str(caught.exception))

    def test_dispatch_qwen_does_not_need_or_overwrite_gemini_key(self):
        body = {'provider': 'qwen-space', 'prompt': 'Repair the laptop',
                'image': 'data:image/png;base64,'+base64.b64encode(png()).decode()}
        with patch.object(image_repair, '_key', 'gemini-saved'), patch.object(image_repair, '_hf_token', ''), patch.object(qwen_repair, 'edit', return_value=png()) as edit:
            info = image_repair.configure({'provider': 'qwen-space', 'hfToken': 'hf_test'})
            self.assertTrue(info['providers']['qwen-space']['tokenConfigured'])
            self.assertEqual(image_repair._key, 'gemini-saved')
            result = image_repair.repair(body)
            self.assertEqual(result['model'], 'Qwen/Qwen-Image-Edit-2511')
            self.assertTrue(result['image'].startswith('data:image/png;base64,'))
            self.assertEqual(edit.call_args.args[2], 'hf_test')


if __name__ == '__main__':
    unittest.main()
