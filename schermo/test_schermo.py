"""Tests of schermo_sync.py. The records of the Mac and the SEGB files are built here: the real ones are never read.

    python3 -m unittest discover schermo
"""
import contextlib
import datetime as dt
import io
import json
import sqlite3
import stat
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import schermo_sync as S  # noqa: E402


def ts(text):
    return dt.datetime.fromisoformat(text).replace(tzinfo=S.TZ).timestamp()


def segb(records):
    """records: [(Unix seconds, app, enters, state)]; an app of None gives a record that cannot be read"""
    body, index = b"", b""
    for t, app, enters, state in records:
        body += bytes(-len(body) % 4) + bytes(8)
        body += b"\x18" + bytes([enters]) + b"\x21" + struct.pack("<d", t - S.APPLE_EPOCH)
        if app:
            body += b"\x32" + bytes([len(app)]) + app.encode()
        index = struct.pack("<iid", len(body), state, 0) + index
    return struct.pack("<4sid16x", b"SEGB", len(records), 0) + body + bytes(64) + index


class Schermo(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.out = self.dir / "schermo.json"

    def run_main(self, **readers):
        with contextlib.redirect_stdout(io.StringIO()):
            code = S.main(out=self.out, readers=readers)
        return code, json.loads(self.out.read_text())

    def test_segb(self):
        data = segb([(1000000000.5, "a.uno", 1, 1), (1000000060, "a.cancellata", 1, 3), (1000000090, "a.uno", 0, 1)])
        self.assertEqual(S.parse_segb(data), ([(1000000000.5, "a.uno", True), (1000000090, "a.uno", False)], 0))
        self.assertEqual(S.parse_segb(segb([(1000, None, 1, 1), (1010, "a", 1, 1)])), ([(1010, "a", True)], 1))
        for bad in (b"altro" * 20, struct.pack("<4si24x", b"SEGB", 9)):
            with self.assertRaises(ValueError):
                S.parse_segb(bad)

    def test_intervals(self):
        ev = [(0, "a", True), (10, "a", False), (10, "b", True), (30, "c", True), (31, "b", False), (40, "c", False),
              (50, "com.apple.SpringBoard.home", True), (60, "com.apple.SpringBoard.home", False),
              (61, "com.apple.InCallService", True), (69, "com.apple.InCallService", False), (70, "a", True)]
        # b does not leave before c enters; the last a is still open and does not count
        self.assertEqual(S.to_intervals(ev + ev), [(0, 10, "a"), (10, 30, "b"), (30, 40, "c")])

    def test_midnight(self):
        got = S.by_day([(ts("2030-03-03T23:50"), ts("2030-03-04T00:20"), "a")])
        self.assertEqual(got, {"2030-03-03": {"a": 600}, "2030-03-04": {"a": 1200}})

    def test_mac(self):
        db = self.dir / "k.db"
        con = sqlite3.connect(db)
        con.execute("CREATE TABLE ZOBJECT (ZSTREAMNAME, ZSTARTDATE, ZENDDATE, ZVALUESTRING, ZSTRUCTUREDMETADATA)")
        con.execute("CREATE TABLE ZSTRUCTUREDMETADATA (Z_PK, Z_DKDIGITALHEALTHMETADATAKEY__WEBDOMAIN)")
        con.executemany("INSERT INTO ZSTRUCTUREDMETADATA VALUES (?,?)", [(1, "www.youtube.com"), (2, "privato.example")])
        con.executemany("INSERT INTO ZOBJECT VALUES (?,?,?,?,?)", [
            ("/app/usage", 100, 160, "a", None), ("/app/usage", 100, 160, "a", None),
            ("/app/webUsage", 110, 130, "a", 1), ("/app/webUsage", 120, 140, "a", 1), ("/app/webUsage", 140, 170, "a", 2),
            ("/app/webUsage", 100, 160, "altro", 1), ("/app/usage", 160, 200, "com.apple.loginwindow", None)])
        con.commit()
        got, last = S.read_mac(db)
        # the other site stays inside «a»: its name never comes out
        self.assertEqual((S.by_day(got), last), ({"2001-01-01": {"a": 30, "sito:YouTube": 30}}, 200 + S.APPLE_EPOCH))
        self.assertIsNone(S.site_name("notyoutube.com"))
        con.execute("DELETE FROM ZOBJECT")
        con.commit()
        con.close()
        with self.assertRaises(ValueError):
            S.read_mac(db)

    def test_iphone(self):
        (self.dir / "sync").mkdir()
        con = sqlite3.connect(self.dir / "sync" / "sync.db")
        con.execute("CREATE TABLE DevicePeer (device_identifier, me, platform)")
        con.executemany("INSERT INTO DevicePeer VALUES (?,?,?)", [("MAC", 1, 3), ("TEL", 0, 2), ("TEL2", 0, 2), ("ALTRO", 0, 4)])
        con.commit()
        con.close()
        for device, t in (("TEL", 1000), ("ALTRO", 2000)):  # the second one is not an iPhone
            folder = self.dir / "streams/restricted/App.InFocus/remote" / device
            folder.mkdir(parents=True)
            (folder / "123").write_bytes(segb([(t, "a", 1, 1), (t + 30, "a", 0, 1)]))
            (folder / "tombstone").write_bytes(b"x")
        self.assertEqual(S.read_iphone(self.dir), ([(1000, 1030, "a")], 1030))
        # more than 5% of the records cannot be read: an error, not wrong numbers
        (self.dir / "streams/restricted/App.InFocus/remote/TEL/124").write_bytes(segb([(1040, None, 1, 1)]))
        with self.assertRaisesRegex(ValueError, "formato"):
            S.read_iphone(self.dir)

    def test_history_and_errors(self):
        a, b = ts("2030-03-03T10:00"), ts("2030-03-04T10:00")
        full = lambda: ([(a, a + 600, "a"), (b, b + 60, "a")], b + 60)  # noqa: E731
        code, d = self.run_main(mac=full)
        self.assertEqual((code, d["days"]["2030-03-03"]["mac"]), (0, {"total": 600, "complete": True, "apps": {"a": 600}}))
        self.assertFalse(d["days"]["2030-03-04"]["mac"]["complete"])
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)
        # the system deleted part of the first day: the old total stays; the second day grows
        code, d = self.run_main(mac=lambda: ([(a, a + 60, "a"), (b, b + 90, "a")], b + 90))
        self.assertEqual([d["days"][x]["mac"]["total"] for x in ("2030-03-03", "2030-03-04")], [600, 90])

        def broken():
            raise PermissionError("bloccato")
        code, d = self.run_main(mac=full, iphone=broken)
        self.assertEqual((code, d["ok"], d["devices"]["iphone"]["ok"], d["error"]), (0, True, False, "iphone: PermissionError: bloccato"))
        code, d = self.run_main(mac=broken)
        self.assertEqual((code, d["ok"], len(d["days"])), (2, False, 2))

    def test_both_devices(self):
        a = ts("2030-03-03T10:00")
        mac, tel = (lambda: ([(a, a + 600, "x")], a + 90000)), (lambda: ([(a + 300, a + 900, "y")], a + 900))
        _, d = self.run_main(mac=mac, iphone=tel)
        # 10 + 10 minutes with 5 in common; not complete until the rest of the iPhone arrives
        self.assertEqual(d["days"]["2030-03-03"]["insieme"], {"total": 900, "complete": False})

    def test_broken_file_is_not_replaced(self):
        self.out.write_text("{rotto")
        with self.assertRaises(ValueError):
            S.main(out=self.out, readers={"mac": lambda: ([], 0)})
        self.assertEqual(self.out.read_text(), "{rotto")


if __name__ == "__main__":
    unittest.main()
