"""Tests of garmin_key.py. No network: the prompts and Garmin are fake.

    garmin/.venv/bin/python -m unittest discover garmin
"""
import contextlib
import datetime as dt
import io
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import garmin_key as K  # noqa: E402
from test_garmin_sync import JWT, KEY, NOW, S  # noqa: E402


class FakeExchange:
    def __init__(self, reply=(200, {}, JWT.encode())):
        self.reply, self.calls = reply, []

    def __call__(self, method, url, headers, body):
        self.calls.append((method, headers["Authorization"], body))
        if isinstance(self.reply, BaseException):
            raise self.reply
        return self.reply


class TestKey(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.key, self.meta, self.cache = (self.dir / "conf" / n for n in ("garmin-api-key", "garmin-key.json", "garmin-token.json"))

    def run_key(self, *argv, secret=KEY, answer="", reply=None):
        self.fetch = FakeExchange(reply) if reply else FakeExchange()
        self.prompts = []
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = K.main(argv=list(argv), getpass_fn=lambda prompt: secret, input_fn=lambda prompt: self.prompts.append(prompt) or answer,
                          key_file=self.key, key_meta=self.meta, token_cache=self.cache, fetch=self.fetch, now=NOW)
        self.out = buf.getvalue()
        for bad in (KEY, JWT, JWT.split(".")[1]):
            self.assertNotIn(bad, self.out)
        return code

    def saved_meta(self):
        self.assertEqual(stat.S_IMODE(self.meta.stat().st_mode), 0o600)
        return json.loads(self.meta.read_text())

    def test_save(self):
        self.key.parent.mkdir()
        os.chmod(self.key.parent, 0o755)
        self.assertEqual(self.run_key(answer="365"), 0)
        self.assertEqual(self.key.read_text(), KEY + "\n")
        self.assertEqual(stat.S_IMODE(self.key.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(self.key.parent.stat().st_mode), 0o700)
        self.assertEqual(self.saved_meta(), {"set": "2030-03-04", "expires": "2031-03-04"})
        self.assertIn("Chiave valida", self.out)
        self.assertIn("Ora premi «Aggiorna ora» in Impostazioni → Garmin", self.out)
        self.assertEqual(self.prompts, ["Durata della chiave in giorni (30/90/180/365, invio = salta): "])

    def test_always_a_new_token(self):
        self.cache.parent.mkdir()
        self.cache.write_text(json.dumps({"fingerprint": S.fingerprint(KEY), "access_token": JWT, "expires_at": NOW.timestamp() + 80000}))
        self.run_key()
        self.assertEqual(self.fetch.calls, [("POST", "ApiKey " + KEY, b"")])
        self.assertEqual(stat.S_IMODE(self.cache.stat().st_mode), 0o600)

    def test_duration(self):
        for answer, expires in (("90", "2030-06-02"), ("", None), ("45", None), ("un anno", None)):
            with self.subTest(answer=answer):
                self.meta.parent.mkdir(exist_ok=True)
                self.meta.write_text('{"set": "2029-03-01", "expires": "2030-03-01"}')
                self.meta.chmod(0o600)
                self.assertEqual(self.run_key(answer=answer), 0)
                if expires:
                    self.assertEqual(self.saved_meta(), {"set": "2030-03-04", "expires": expires})
                else:  # the expiry of the old key does not stay
                    self.assertFalse(self.meta.exists())
                    self.assertEqual("--scadenza" in self.out, bool(answer))

    def test_not_valid(self):
        for bad in ("corta", "con spazi dentro 1234567890", "x" * 4097, "àèìòù-1234567890abc", "a" * 15 + "\t"):
            with self.subTest(bad=bad[:10]):
                self.assertEqual(self.run_key(secret=bad), 1)
                self.assertNotIn(bad, self.out)
                self.assertEqual((self.key.exists(), self.fetch.calls), (False, []))
        self.assertTrue(K.valid_key("A-b_c.~!" * 2))
        self.assertFalse(K.valid_key(None))

    def test_refused_is_not_saved(self):
        self.key.parent.mkdir()
        self.key.write_text("chiave-di-prima-0123456789\n")
        self.assertEqual(self.run_key(reply=(401, {}, b"")), 1)
        self.assertIn("Chiave rifiutata (HTTP 401)", self.out)
        self.assertEqual(self.key.read_text(), "chiave-di-prima-0123456789\n")

    def test_saved_when_it_cannot_be_checked(self):
        for reply in (urllib.error.URLError("x"), (429, {}, b"")):
            with self.subTest(reply=reply):
                self.key.unlink(missing_ok=True)
                self.assertEqual(self.run_key(reply=reply), 0)
                self.assertEqual(self.key.read_text(), KEY + "\n")
                self.assertIn("non ho potuto provarla", self.out)

    def test_only_the_expiry(self):
        self.assertEqual(self.run_key("--scadenza", "2031-01-31", secret=None), 0)
        self.assertEqual((self.key.exists(), self.fetch.calls), (False, []))
        self.assertEqual(self.saved_meta(), {"set": "2030-03-04", "expires": "2031-01-31"})
        self.assertEqual(self.run_key("--scadenza", "31/01/2031"), 1)

    def test_check(self):
        self.assertEqual(self.run_key("--verifica"), 1)  # no key yet
        self.assertEqual(self.fetch.calls, [])
        self.key.parent.mkdir(exist_ok=True)
        self.key.write_text(KEY + "\n")
        self.assertEqual(self.run_key("--verifica", secret=None), 0)
        self.assertIn("Chiave valida", self.out)
        self.assertEqual(self.prompts, [])
        self.assertEqual(self.run_key("--verifica", reply=(403, {}, b"")), 1)
        self.assertIn("Chiave rifiutata (HTTP 403)", self.out)


if __name__ == "__main__":
    unittest.main()
