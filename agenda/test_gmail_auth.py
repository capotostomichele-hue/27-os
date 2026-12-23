"""Tests of gmail_auth.py: no network, no browser, the token goes to a temporary folder.

    agenda/.venv/bin/python -m unittest discover agenda
"""
import contextlib
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gmail_auth  # noqa: E402
from googleapiclient.errors import HttpError  # noqa: E402

ME = "io@example.com"


def http_error(status, body=b""):
    return HttpError(mock.Mock(status=status, reason="no"), body)


class GmailAuth(unittest.TestCase):
    def run_main(self, profile, calendar=ME, scopes=None, flow_error=None):
        """Runs main() with a fake consent and a fake Gmail; returns (exit code, printed text, saved token)."""
        creds = mock.Mock(granted_scopes=scopes or gmail_auth.SCOPES, scopes=gmail_auth.SCOPES)
        creds.to_json.return_value = '{"token": "SEGRETO"}'
        flow = mock.Mock()
        flow.run_local_server.side_effect = flow_error or [creds]
        call = mock.Mock(side_effect=[profile] if isinstance(profile, dict) else profile)
        service = mock.Mock()
        service.users.return_value.getProfile.return_value.execute = call
        with tempfile.TemporaryDirectory() as d:
            client, token = Path(d, "client.json"), Path(d, "sub", "token.json")
            client.write_text("{}")
            env = {"OS27_GOOGLE_CLIENT": str(client), "OS27_GMAIL_TOKEN": str(token)}
            out = io.StringIO()
            with mock.patch.dict(os.environ, env), contextlib.redirect_stdout(out), \
                    mock.patch.object(gmail_auth, "calendar_account", return_value=calendar), \
                    mock.patch("google_auth_oauthlib.flow.InstalledAppFlow.from_client_secrets_file", return_value=flow), \
                    mock.patch("googleapiclient.discovery.build", return_value=service):
                code = gmail_auth.main(["--no-browser"])
            saved = token.read_text() if token.exists() else None
            if saved:
                self.assertEqual(token.stat().st_mode & 0o777, 0o600)
        self.assertNotIn("SEGRETO", out.getvalue())
        self.assertNotIn("@", out.getvalue())
        return code, out.getvalue(), saved

    def test_same_account(self):
        code, text, saved = self.run_main({"emailAddress": "IO@example.com"})
        self.assertEqual((code, bool(saved)), (0, True))
        self.assertTrue(text.startswith("OK"))

    def test_calendar_not_readable(self):
        code, text, saved = self.run_main({"emailAddress": ME}, calendar=None)
        self.assertEqual((code, bool(saved)), (0, True))
        self.assertIn("non verificato", text)

    def test_other_account_is_not_saved(self):
        code, text, saved = self.run_main({"emailAddress": "altro@example.com"})
        self.assertEqual((code, saved), (1, None))
        self.assertIn("myaccount.google.com/connections", text)

    def test_consent_is_kept_when_it_cannot_be_checked(self):
        cases = [http_error(403, b'{"reason": "accessNotConfigured"}'), http_error(403, b'{"reason": "SERVICE_DISABLED"}'),
                 http_error(503), http_error(429), OSError("rete"), TimeoutError()]
        for error in cases:
            with self.subTest(error=repr(error)):
                code, text, saved = self.run_main(error)
                self.assertEqual((code, bool(saved)), (2, True))
                self.assertTrue(text.startswith("QUASI"))

    def test_refused(self):
        self.assertEqual(self.run_main(http_error(403, b"insufficientPermissions"))[0::2], (1, None))
        self.assertEqual(self.run_main({}, scopes=["openid"])[0::2], (1, None))
        code, text, saved = self.run_main({}, flow_error=RuntimeError("http://localhost/?code=SEGRETO"))
        self.assertEqual((code, saved), (1, None))
        self.assertIn("RuntimeError", text)

    def test_no_client(self):
        out = io.StringIO()
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(out), \
                mock.patch.dict(os.environ, {"OS27_GOOGLE_CLIENT": str(Path(d, "manca.json"))}):
            self.assertEqual(gmail_auth.main([]), 1)
        self.assertIn("calendar_auth.py", out.getvalue())

    def test_read_only(self):
        self.assertEqual(gmail_auth.SCOPES, ["https://www.googleapis.com/auth/gmail.readonly"])


if __name__ == "__main__":
    unittest.main()
