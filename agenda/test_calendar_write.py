"""Tests of calendar_write.py and calendar_auth.py. No network, no browser: Google Calendar is a fake service.

    agenda/.venv/bin/python -m unittest discover agenda
"""
import contextlib
import io
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calendar_auth  # noqa: E402
import calendar_write as cw  # noqa: E402

MADE = {"id": "ev1", "htmlLink": "https://calendar.google.com/x"}


class FakeService:
    def __init__(self):
        self.calls = []

    def events(self):
        return self

    def insert(self, calendarId, body):
        self.calls.append((calendarId, body))
        return mock.Mock(execute=lambda: MADE)


def cli(*argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        rc = cw.main(list(argv))
    return rc, json.loads(out.getvalue())


class CalendarWrite(unittest.TestCase):
    def test_timed_lasts_one_hour(self):
        svc = FakeService()
        self.assertEqual(cw.create_event("Dentista", "2030-04-10T10:00", service=svc), MADE)
        cal, b = svc.calls[0]
        self.assertEqual((cal, b["summary"]), ("primary", "Dentista"))
        self.assertEqual(b["start"], {"dateTime": "2030-04-10T10:00:00", "timeZone": "Europe/Rome"})
        self.assertEqual(b["end"], {"dateTime": "2030-04-10T11:00:00", "timeZone": "Europe/Rome"})
        self.assertEqual(b["extendedProperties"], {"private": {"os27": "1"}})
        self.assertEqual(cw.build_body("X", "2030-04-10T10:00", "2030-04-10T10:30")["end"]["dateTime"], "2030-04-10T10:30:00")

    def test_all_day_end_is_included(self):
        b = cw.build_body("Vacanza", "2030-04-10", "2030-04-12", all_day=True)
        self.assertEqual((b["start"], b["end"]), ({"date": "2030-04-10"}, {"date": "2030-04-13"}))
        self.assertEqual(cw.build_body("X", "2030-04-30", all_day=True)["end"], {"date": "2030-05-01"})

    def test_limits(self):
        b = cw.build_body("T" * 250, "2030-04-10T10:00", description="D" * 2500)
        self.assertEqual((len(b["summary"]), len(b["description"])), (200, 2000))
        self.assertTrue(b["description"].endswith("D\n\n" + cw.MARK))
        b = cw.build_body("  ", "2030-04-10T10:00")
        self.assertEqual((b["summary"], b["description"]), ("Promemoria", cw.MARK))

    def test_end_before_start(self):
        for args in (("2030-04-10T10:00", "2030-04-10T09:00"), ("2030-04-10", "2030-04-09", True)):
            with self.assertRaises(ValueError):
                cw.build_body("X", *args)

    def test_no_token(self):
        with tempfile.TemporaryDirectory() as d:
            token = Path(d, "token.json")
            with mock.patch.dict(os.environ, {"OS27_GOOGLE_TOKEN": str(token)}):
                self.assertEqual(cli("--title", "Prova", "--start", "2030-04-10T10:00"), (1, {"ok": False, "error": cw.AUTH_ERR}))
                token.write_text("{rotto")
                with self.assertRaisesRegex(RuntimeError, "^auth:"):
                    cw.load_creds()

    def test_command_line(self):
        rc, out = cli("--title=Prova", "--start=2030-04-10", "--all-day", "--desc=nota", "--dry-run")
        self.assertEqual((rc, out["ok"]), (0, True))
        self.assertEqual(out["body"]["end"], {"date": "2030-04-11"})
        self.assertEqual(out["body"]["description"], "nota\n\n" + cw.MARK)
        rc, out = cli("--title", "Prova", "--start", "2030-04-10T10:00", "--end", "2030-04-10T09:00", "--dry-run")
        self.assertEqual((rc, out), (1, {"ok": False, "error": "fine prima dell'inizio"}))


class CalendarAuth(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.client, self.token = self.home / "conf" / "client.json", self.home / "conf" / "token.json"
        env = mock.patch.dict(os.environ, {"HOME": tmp.name, "OS27_GOOGLE_CLIENT": str(self.client), "OS27_GOOGLE_TOKEN": str(self.token)})
        env.start()
        self.addCleanup(env.stop)

    def link(self):
        flow, service, out = mock.Mock(), mock.Mock(), io.StringIO()
        flow.run_local_server.return_value.to_json.return_value = '{"token": "SEGRETO"}'
        with contextlib.redirect_stdout(out), mock.patch("googleapiclient.discovery.build", return_value=service), \
                mock.patch("google_auth_oauthlib.flow.InstalledAppFlow.from_client_secrets_file", return_value=flow) as secrets:
            try:
                code = calendar_auth.main()
            except SystemExit as e:
                code = e.code
        self.assertNotIn("SEGRETO", out.getvalue())
        return code, out.getvalue(), secrets

    def client_text(self, project, token_uri="https://oauth2.googleapis.com/token"):
        return json.dumps({"installed": {"project_id": project, "client_id": "x", "client_secret": "SEGRETO",
                                         "auth_uri": "https://accounts.google.com/o/oauth2/auth", "token_uri": token_uri}})

    def test_newest_client_from_downloads(self):
        (self.home / "Downloads").mkdir()
        for n in (1, 2):
            f = self.home / "Downloads" / f"client_secret_{n}.json"
            f.write_text(self.client_text(f"demo-{n}"))
            os.utime(f, (n, n))
        for _ in range(2):  # the second time the client is already in its place
            code, text, secrets = self.link()
            self.assertEqual((code, self.client.read_text(), self.token.read_text()), (0, self.client_text("demo-2"), '{"token": "SEGRETO"}'))
            self.assertIn("progetto Google Cloud «demo-2»", text)
            self.assertIn("OK: 27 OS può scrivere", text)
            secrets.assert_called_once_with(str(self.client), ["https://www.googleapis.com/auth/calendar.events"])
        self.assertEqual([p.name for p in (self.home / "Downloads").iterdir()], ["client_secret_1.json"])
        self.assertEqual([stat.S_IMODE(p.stat().st_mode) for p in (self.client, self.token, self.token.parent)], [0o600, 0o600, 0o700])

    def test_client_of_another_server(self):
        (self.home / "Downloads").mkdir()
        f = self.home / "Downloads" / "client_secret_1.json"
        for text in (self.client_text("demo", "https://example.com/token"), "{}", "rotto"):
            f.write_text(text)
            code, out, secrets = self.link()
            self.assertEqual((code, self.client.exists(), self.token.exists(), secrets.called, f.exists()), (1, False, False, False, True))
            self.assertIn("non è il file di un client OAuth di Google", out)

    def test_no_client(self):
        code, text, secrets = self.link()
        self.assertEqual((code, self.token.exists(), secrets.called), (1, False, False))
        self.assertIn("App desktop", text)


if __name__ == "__main__":
    unittest.main()
