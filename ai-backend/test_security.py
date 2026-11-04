"""
Security-layer tests for the AI backend.

The existing smoke tests cover the ML endpoints only, and every one of them runs
with authentication DISABLED — so nothing verified that authentication works when
a key IS configured, nor that the rate limiter rejects, nor that a spoofed
X-Forwarded-For is ignored. These tests cover that layer.
"""

import importlib
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import main  # noqa: E402
from fastapi import HTTPException  # noqa: E402


class _FakeClient:
    def __init__(self, host):
        self.host = host


class _FakeRequest:
    """Minimal stand-in for starlette's Request for the two attributes used."""

    def __init__(self, peer, headers=None):
        self.client = _FakeClient(peer)
        self.headers = headers or {}


def _reload_main(env):
    """Reload main with a specific environment so module-level guards re-run."""
    saved = {
        k: os.environ.get(k)
        for k in ("AI_INTERNAL_KEY", "AI_ALLOW_INSECURE", "ENV", "REDIS_URL")
    }
    for key in saved:
        os.environ.pop(key, None)
    os.environ.update(env)
    try:
        return importlib.reload(main)
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


class InternalKeyAuthTests(unittest.TestCase):
    def test_missing_header_is_rejected_when_a_key_is_configured(self):
        with mock.patch.object(main, "AI_INTERNAL_KEY", "s3cret"):
            with self.assertRaises(HTTPException) as ctx:
                main.verify_internal_key(None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_wrong_key_is_rejected(self):
        with mock.patch.object(main, "AI_INTERNAL_KEY", "s3cret"):
            with self.assertRaises(HTTPException) as ctx:
                main.verify_internal_key("wrong")
            self.assertEqual(ctx.exception.status_code, 403)

    def test_non_ascii_key_is_rejected_instead_of_crashing(self):
        # hmac.compare_digest raises TypeError for non-ASCII str input, which
        # surfaced as a 500 instead of an authentication failure.
        with mock.patch.object(main, "AI_INTERNAL_KEY", "s3cret"):
            for candidate in ("s3cré", "مفتاح", "s3cret\u00e9"):
                with self.assertRaises(HTTPException) as ctx:
                    main.verify_internal_key(candidate)
                self.assertEqual(ctx.exception.status_code, 403)

    @staticmethod
    def test_correct_key_is_accepted():
        with mock.patch.object(main, "AI_INTERNAL_KEY", "s3cret"):
            main.verify_internal_key("s3cret")


class StartupGuardTests(unittest.TestCase):
    def test_refuses_to_start_without_a_key(self):
        # Authentication used to switch itself off whenever the key was absent,
        # guarded only by a separate ENV variable. Forgetting ENV produced an
        # unauthenticated service with /docs exposed.
        with self.assertRaises(SystemExit) as ctx:
            _reload_main({})
        self.assertIn("AI_INTERNAL_KEY is required", str(ctx.exception))

    def test_starts_without_a_key_only_when_insecure_mode_is_explicit(self):
        module = _reload_main({"AI_ALLOW_INSECURE": "true"})
        self.assertIsNone(module.AI_INTERNAL_KEY)
        self.assertTrue(module.AI_ALLOW_INSECURE)
        # Docs are the deliberate trade-off of the explicit local mode.
        self.assertEqual(module.app.docs_url, "/docs")

    def test_docs_are_hidden_whenever_a_key_is_configured(self):
        module = _reload_main({"AI_INTERNAL_KEY": "s3cret"})
        self.assertIsNone(module.app.docs_url)
        self.assertIsNone(module.app.redoc_url)

    def test_docs_stay_hidden_even_if_insecure_mode_is_set_alongside_a_key(self):
        module = _reload_main({"AI_INTERNAL_KEY": "s3cret", "AI_ALLOW_INSECURE": "true"})
        self.assertIsNone(module.app.docs_url)

    @classmethod
    def tearDownClass(cls):
        # Leave the module in a usable state for any later test in the same run.
        _reload_main({"AI_ALLOW_INSECURE": "true"})


# These tests intentionally exercise the private parser at its trust boundary.
class ClientIpTests(unittest.TestCase):
    def test_forwarded_header_is_ignored_from_an_untrusted_peer(self):
        request = _FakeRequest("203.0.113.9", {"X-Forwarded-For": "1.2.3.4"})
        with mock.patch.object(main, "_TRUSTED_PROXIES", set()):
            self.assertEqual(main._get_client_ip(request), "203.0.113.9")  # skipcq: PYL-W0212

    def test_client_forged_leftmost_entries_are_ignored_behind_a_trusted_peer(self):
        # The proxy appended the address it saw (1.2.3.4); the left entry is client-chosen.
        request = _FakeRequest("10.0.0.1", {"X-Forwarded-For": "6.6.6.6, 1.2.3.4"})
        with mock.patch.object(main, "_TRUSTED_PROXIES", {"10.0.0.1"}):
            self.assertEqual(main._get_client_ip(request), "1.2.3.4")  # skipcq: PYL-W0212

    def test_own_proxies_are_skipped_from_the_right(self):
        request = _FakeRequest("10.0.0.1", {"X-Forwarded-For": "1.2.3.4, 10.0.0.2"})
        with mock.patch.object(main, "_TRUSTED_PROXIES", {"10.0.0.1", "10.0.0.2"}):
            self.assertEqual(main._get_client_ip(request), "1.2.3.4")  # skipcq: PYL-W0212

    def test_peer_is_used_when_every_forwarded_hop_is_a_trusted_proxy(self):
        request = _FakeRequest("10.0.0.1", {"X-Forwarded-For": "10.0.0.2"})
        with mock.patch.object(main, "_TRUSTED_PROXIES", {"10.0.0.1", "10.0.0.2"}):
            self.assertEqual(main._get_client_ip(request), "10.0.0.1")  # skipcq: PYL-W0212

    def test_peer_is_used_when_no_forwarded_header_is_present(self):
        request = _FakeRequest("10.0.0.1")
        with mock.patch.object(main, "_TRUSTED_PROXIES", {"10.0.0.1"}):
            self.assertEqual(main._get_client_ip(request), "10.0.0.1")  # skipcq: PYL-W0212


# The in-memory limiter state is reset directly to keep test cases isolated.
class RateLimitTests(unittest.TestCase):
    def setUp(self):
        main._rate_store.clear()  # skipcq: PYL-W0212
        main._last_rate_cleanup = 0.0  # skipcq: PYL-W0212

    @staticmethod
    def test_requests_within_the_limit_are_allowed():
        request = _FakeRequest("10.0.0.7")
        with mock.patch.object(main, "rate_store", None), \
                mock.patch.object(main, "MAX_REQUESTS_PER_WINDOW", 3):
            for _ in range(3):
                main.check_rate_limit(request)

    def test_exceeding_the_limit_raises_429_with_retry_after(self):
        request = _FakeRequest("10.0.0.8")
        with mock.patch.object(main, "rate_store", None), \
                mock.patch.object(main, "MAX_REQUESTS_PER_WINDOW", 2):
            main.check_rate_limit(request)
            main.check_rate_limit(request)
            with self.assertRaises(HTTPException) as ctx:
                main.check_rate_limit(request)
            self.assertEqual(ctx.exception.status_code, 429)
            self.assertIn("Retry-After", ctx.exception.headers)

    @staticmethod
    def test_separate_ips_have_separate_budgets():
        with mock.patch.object(main, "rate_store", None), \
                mock.patch.object(main, "MAX_REQUESTS_PER_WINDOW", 1):
            main.check_rate_limit(_FakeRequest("10.0.0.9"))
            # A different IP must not inherit the first one's exhausted budget.
            main.check_rate_limit(_FakeRequest("10.0.0.10"))

    @staticmethod
    def test_expired_buckets_are_pruned():
        request = _FakeRequest("10.0.0.11")
        with mock.patch.object(main, "rate_store", None), \
                mock.patch.object(main, "MAX_REQUESTS_PER_WINDOW", 1), \
                mock.patch.object(main, "RATE_LIMIT_WINDOW_SECS", 0):
            main.check_rate_limit(request)
            # Window length 0 means the bucket is immediately stale, so the next
            # call starts a fresh window instead of raising.
            main.check_rate_limit(request)


if __name__ == "__main__":
    unittest.main()
