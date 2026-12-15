import unittest

from main import app, parse_allowed_origins


class PredictOrdersBodyLimitTests(unittest.IsolatedAsyncioTestCase):
    @staticmethod
    async def _request(declared_length, chunks=None):
        received = 0
        sent = []

        bodies = list(chunks) if chunks is not None else [b"not JSON"]

        async def receive():
            nonlocal received
            received += 1
            if bodies:
                body = bodies.pop(0)
                return {"type": "http.request", "body": body, "more_body": bool(bodies)}
            return {"type": "http.disconnect"}

        async def send(message):
            sent.append(message)

        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
            "method": "POST", "scheme": "http", "path": "/predict-orders",
            "raw_path": b"/predict-orders", "query_string": b"",
            "headers": ([(b"content-length", declared_length.encode())] if declared_length is not None else [])
                       + [(b"content-type", b"application/json")],
            "server": ("testserver", 80), "client": ("127.0.0.1", 1234),
            "root_path": "", "state": {},
        }
        await app(scope, receive, send)
        return next(message["status"] for message in sent if message["type"] == "http.response.start"), received

    async def test_oversize_body_is_rejected_before_reading(self):
        status, reads = await self._request("100001")
        self.assertEqual(status, 413)
        self.assertEqual(reads, 0)

    async def test_chunked_body_without_length_is_bounded(self):
        status, reads = await self._request(None, [b"x" * 60_000, b"y" * 40_001])
        self.assertEqual(status, 413)
        self.assertEqual(reads, 2)

    async def test_understated_content_length_does_not_bypass_limit(self):
        status, reads = await self._request("1", [b"x" * 100_001])
        self.assertEqual(status, 413)
        self.assertEqual(reads, 1)

    async def test_invalid_content_length_is_rejected_before_reading(self):
        status, reads = await self._request("not-a-number")
        self.assertEqual(status, 400)
        self.assertEqual(reads, 0)


class CorsOriginsTests(unittest.TestCase):
    def test_allowed_origins_trim_and_drop_empty_entries(self):
        self.assertEqual(parse_allowed_origins(' https://one.example, ,https://two.example ,, '),
                         ['https://one.example', 'https://two.example'])


if __name__ == "__main__":
    unittest.main()
