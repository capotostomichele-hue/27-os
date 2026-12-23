"""Tests of agenda_sync.py and agenda_setup.py. No network: the calendar below is invented, the download and the model
are replaced by fake functions.

    agenda/.venv/bin/python -m unittest discover agenda
"""
import contextlib
import datetime as dt
import http.client
import http.server
import io
import json
import shutil
import stat
import sys
import tempfile
import threading
import unittest
import unittest.mock as mock
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agenda_setup as SETUP  # noqa: E402
import agenda_sync as S  # noqa: E402
import calendar_write  # noqa: E402

NOW = dt.datetime(2030, 3, 4, 10, 0)  # a Monday; clocks change on 31 March
TODAY = NOW.date()
URL = "https://calendar.google.com/calendar/ical/finto%40example.com/private-segreto1/basic.ics"
URL2 = "https://calendar.google.com/calendar/ical/altro%40example.com/private-segreto2/basic.ics"
ICS = """\
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//27 OS//test//IT
BEGIN:VTIMEZONE
TZID:Europe/London
BEGIN:DAYLIGHT
TZOFFSETFROM:+0000
TZOFFSETTO:+0100
TZNAME:BST
DTSTART:19700329T010000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0100
TZOFFSETTO:+0000
TZNAME:GMT
DTSTART:19701025T020000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:cena@test
SUMMARY:Cena con Elio
DTSTART;TZID=Europe/Rome:20300301T200000
DTEND;TZID=Europe/Rome:20300301T230000
END:VEVENT
BEGIN:VEVENT
UID:call@test
SUMMARY:Call con Nora
DTSTART;TZID=Europe/London:20300306T150000
DTEND;TZID=Europe/London:20300306T160000
END:VEVENT
BEGIN:VEVENT
UID:palestra@test
SUMMARY:Training in palestra
DTSTART;TZID=Europe/Rome:20300307T180000
DURATION:PT1H30M
END:VEVENT
BEGIN:VEVENT
UID:andata@test
SUMMARY:Volo di andata
DTSTART:20300312T070000Z
DTEND:20300312T090000Z
END:VEVENT
BEGIN:VEVENT
UID:ritorno@test
SUMMARY:Volo di ritorno
DTSTART:20300412T070000Z
END:VEVENT
BEGIN:VEVENT
UID:f24@test
SUMMARY:Pagare F24
DTSTART;VALUE=DATE:20300318
DTEND;VALUE=DATE:20300319
END:VEVENT
BEGIN:VEVENT
UID:centro@test
SUMMARY:Giro in centro
DTSTART;VALUE=DATE:20300323
DTEND;VALUE=DATE:20300325
END:VEVENT
BEGIN:VEVENT
UID:mare@test
SUMMARY:Settimana al mare
DTSTART;VALUE=DATE:20300401
DTEND;VALUE=DATE:20300408
END:VEVENT
BEGIN:VEVENT
UID:esame@test
SUMMARY:Esame Analisi 1
LOCATION:Aula 1
DTSTART;TZID=Europe/Rome:20300410T090000
DTEND;TZID=Europe/Rome:20300410T110000
END:VEVENT
BEGIN:VEVENT
UID:ferie@test
SUMMARY:Ferie
DTSTART;VALUE=DATE:20300420
DTEND;VALUE=DATE:20300426
END:VEVENT
BEGIN:VEVENT
UID:nora@test
SUMMARY:Compleanno Nora
DTSTART;VALUE=DATE:20200601
DTEND;VALUE=DATE:20200602
RRULE:FREQ=YEARLY
END:VEVENT
BEGIN:VEVENT
UID:vecchio@test
SUMMARY:Evento vecchio
DTSTART;VALUE=DATE:20300201
DTEND;VALUE=DATE:20300202
END:VEVENT
BEGIN:VEVENT
UID:lontano@test
SUMMARY:Evento lontano
DTSTART;VALUE=DATE:20300801
DTEND;VALUE=DATE:20300802
END:VEVENT
END:VCALENDAR
""".replace("\n", "\r\n").encode()
COUNT = 11                                         # events of ICS inside the window
UNCLEAR = ("Giro in centro", "Settimana al mare")  # several days, and no rule knows them


def ics(*events):
    """A calendar with one event for each (title, start, end, description)."""
    body = "".join(f"BEGIN:VEVENT\r\nUID:{n}@test\r\nSUMMARY:{t}\r\nDTSTART:{a}\r\nDTEND:{b}\r\nDESCRIPTION:{d}\r\nEND:VEVENT\r\n"
                   for n, (t, a, b, d) in enumerate(events))
    return f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//27 OS//test//IT\r\n{body}END:VCALENDAR\r\n".encode()


def parsed():
    return S.parse_ics(ICS, "Personale", TODAY)


def by_title(evs, title):
    return next(e for e in evs if e["title"] == title)


def kind(title, rules=None):
    r = S.classify_rule(title, rules)
    return r[0] if r else None


class TestRules(unittest.TestCase):
    def test_kinds(self):
        cases = [
            ("Esame Analisi 1", "esame"), ("Appello di Fisica", "esame"),
            ("Volo EasyJet", "viaggio"), ("Check-in hotel", "viaggio"),
            ("Elio 🎂", "compleanno"),
            ("Pagare F24", "scadenza"), ("Scadenza pagamento: rata", "scadenza"), ("Scadenza: esame di guida", "scadenza"),
            ("Ferie", "vacanza"),
            ("Dentista", "appuntamento"), ("Riunione di gruppo", "appuntamento"),
            ("Push day", "allenamento"), ("CORSA di 5 km", "allenamento"), ("Mobilita con Elio", "allenamento"),
            ("🎓 Seminario", "studio"), ("Ripasso di storia", "studio"), ("Flashcard di inglese", "studio"), ("ALGEBRA, capitolo 1", "studio"),
            ("📚Capitolo 2", "studio"),  # emoji attached to the text
            ("Colazione al bar", "pasto"), ("Pranzo prima dell'orale", "pasto"),
            ("Lavatrice", "faccenda"), ("Spesa", "faccenda"),
            ("Sveglia presto", "routine"), ("A letto presto", "routine"),
        ]
        for title, want in cases:
            with self.subTest(title=title):
                self.assertEqual(kind(title), want)
        self.assertEqual({k for _, k in cases}, set(S.KINDS) - {"evento"})

    def test_reason(self):
        for title, why in (("Esame Analisi 1", "il titolo comincia con «esame»"), ("Volo EasyJet", "parola «volo» nel titolo"),
                           ("Ripasso per ESAME finale", "«ESAME» in maiuscolo nel titolo"),
                           ("Scadenza", "il titolo comincia con «Scadenza»")):
            with self.subTest(title=title):
                self.assertEqual(S.classify_rule(title)[1], why)

    def test_whole_words(self):
        # «train», «entro», «orale» and «volo» do not count inside other words
        for title in ("Training", "Giro in centro", "Morale alto", "Volontariato"):
            with self.subTest(title=title):
                self.assertIsNone(kind(title))

    def test_exam_is_strict(self):
        for title in ("Esame Analisi 1", "📝 Scritto di Fisica", "Orale di Chimica", "Parziale Algebra", "Ripasso per ESAME finale"):
            with self.subTest(title=title):
                self.assertEqual(kind(title), "esame")
        for title in ("Ripasso per l'esame", "Studio per lo scritto", "Morale alto", "Algebra (esame 10/4)"):
            with self.subTest(title=title):
                self.assertNotEqual(kind(title), "esame")

    def test_break(self):
        # a break that names a subject is not study; the other rules still count
        for title in ("☕ Pausa, poi algebra", "Stacco dopo lo studio"):
            with self.subTest(title=title):
                self.assertIsNone(kind(title))
        self.assertEqual(kind("Pausa pranzo"), "pasto")
        self.assertEqual(kind("Algebra: esercizi e pausa"), "studio")

    def test_order(self):
        for title, want in (("Volo per la lezione", "viaggio"), ("Call di studio", "appuntamento"),
                            ("Corsa prima di pranzo", "allenamento"), ("Pranzo e lavatrice", "pasto"),
                            ("Lavatrice poi letto", "faccenda"), ("Visita in palestra", "appuntamento")):
            with self.subTest(title=title):
                self.assertEqual(kind(title), want)

    def test_your_subjects(self):
        rules = S.compile_rules(["Analisi 1", "C++"])
        for title in ("ANALISI 1, capitolo 2", "Progetto C++"):
            with self.subTest(title=title):
                self.assertIsNone(kind(title))
                self.assertEqual(kind(title, rules), "studio")
        self.assertEqual(kind("Esame Analisi 1", rules), "esame")
        self.assertIsNone(kind("Analisi 10", rules))

    def test_exam_ref(self):
        for title, start, want in (
                ("📘 Algebra, capitolo 3 (esame 10/4)", "2030-03-04T10:00", "2030-04-10"),
                ("x (esame 10/1)", "2030-03-04", "2031-01-10"),  # already past: the year after
                ("x (esame 4/3)", "2030-03-04", "2030-03-04"),   # the same day counts
                ("x (esame 29/2)", "2030-03-04", "2032-02-29"),  # the next leap year
                ("x (Esame 5/6/2031)", "2030-03-04", "2031-06-05"),
                ("x (esame 31/2)", "2030-03-04", None), ("x (esame 10/13)", "2030-03-04", None),
                ("x (esame 31/2/2031)", "2030-03-04", None), ("Algebra", "2030-03-04", None), ("x (esame 10/4)", "zz", None)):
            with self.subTest(title=title, start=start):
                self.assertEqual(S.exam_ref(title, start), want)


class TestClassify(unittest.TestCase):
    @staticmethod
    def event(i, title, start, end=None, all_day=False):
        return {"id": f"e{i}", "cal": "Personale", "title": title, "start": start, "end": end or start,
                "allDay": all_day, "location": "", "kind": "evento", "how": "nessuno", "why": ""}

    def test_exam_ref_only_on_study(self):
        evs = [self.event(0, "📘 Algebra, capitolo 3 (esame 10/4)", "2030-03-04T09:00", "2030-03-04T11:00"),
               self.event(1, "ESAME Algebra (esame 10/4)", "2030-04-10T09:00"),
               self.event(2, "Colazione al bar", "2030-03-04T07:30"),
               self.event(3, "Esercizi di geometria", "2030-03-04T14:00")]
        S.classify(evs, [], lambda items: self.fail("timed events never go to the model"))
        self.assertEqual([(e["kind"], e["how"], e["examRef"]) for e in evs],
                         [("studio", "regola", "2030-04-10"), ("esame", "regola", None), ("pasto", "regola", None),
                          ("studio", "regola", None)])

    def test_only_unclear_events_are_asked(self):
        calls = []
        evs = [self.event(4, "Giro in bici", "2030-03-09", "2030-03-10", all_day=True),
               self.event(5, "🧹 Pulizie di casa", "2030-03-09", "2030-03-10", all_day=True)]
        S.classify(evs, [], lambda items: calls.append(items) or [])
        self.assertEqual([[it["title"] for it in items] for items in calls], [["Giro in bici"]])
        self.assertEqual([(e["kind"], e["how"]) for e in evs], [("evento", "nessuno"), ("faccenda", "regola")])

    def test_one_request_with_titles_and_dates(self):
        evs, calls = parsed(), []

        def ask(items):
            calls.append(items)
            return [{"i": 0, "kind": "viaggio", "why": "più giorni"}, {"i": 1, "kind": "vacanza", "why": "x"}]

        S.classify(evs, [], ask)
        self.assertEqual(calls, [[{"i": 0, "title": "Giro in centro", "from": "2030-03-23", "to": "2030-03-24"},
                                  {"i": 1, "title": "Settimana al mare", "from": "2030-04-01", "to": "2030-04-07"}]])
        want = {"Giro in centro": ("viaggio", "modello"), "Settimana al mare": ("vacanza", "modello"),
                "Esame Analisi 1": ("esame", "regola"), "Volo di andata": ("viaggio", "regola"),
                "Compleanno Nora": ("compleanno", "regola"), "Pagare F24": ("scadenza", "regola"),
                "Ferie": ("vacanza", "regola"), "Call con Nora": ("appuntamento", "regola"),
                "Training in palestra": ("allenamento", "regola"), "Cena con Elio": ("pasto", "regola")}
        for title, res in want.items():
            with self.subTest(title=title):
                self.assertEqual((by_title(evs, title)["kind"], by_title(evs, title)["how"]), res)

    def test_answers_are_kept(self):
        first = parsed()
        S.classify(first, [], lambda items: [{"i": 0, "kind": "vacanza", "why": "a"}, {"i": 1, "kind": "vacanza", "why": "b"}])
        again = parsed()
        S.classify(again, first, lambda items: self.fail("the same event is not asked twice"))
        self.assertEqual([(by_title(again, t)["kind"], by_title(again, t)["how"], by_title(again, t)["why"]) for t in UNCLEAR],
                         [("vacanza", "modello", "a"), ("vacanza", "modello", "b")])

    def test_bad_answers(self):
        def down(items):
            raise ConnectionError("spento")

        for ask in (lambda items: [{"i": 0, "kind": "pizza"}, {"i": 9, "kind": "esame"}, "x"], lambda items: None, down, None):
            evs = parsed()
            S.classify(evs, [], ask)
            for title in UNCLEAR:
                self.assertEqual((by_title(evs, title)["kind"], by_title(evs, title)["how"]), ("evento", "nessuno"))

    def test_no_unclear_event_no_request(self):
        S.classify([e for e in parsed() if not e["allDay"]], [], lambda items: self.fail("nothing to ask"))


class TestParse(unittest.TestCase):
    def test_table(self):
        want = [
            ("Cena con Elio", "2030-03-01T20:00", "2030-03-01T23:00", False),
            ("Call con Nora", "2030-03-06T16:00", "2030-03-06T17:00", False),         # 15:00 in London
            ("Training in palestra", "2030-03-07T18:00", "2030-03-07T19:30", False),  # DURATION
            ("Volo di andata", "2030-03-12T08:00", "2030-03-12T10:00", False),        # 07:00 UTC, winter time
            ("Pagare F24", "2030-03-18", "2030-03-18", True),
            ("Giro in centro", "2030-03-23", "2030-03-24", True),
            ("Settimana al mare", "2030-04-01", "2030-04-07", True),                  # DTEND is the day after
            ("Esame Analisi 1", "2030-04-10T09:00", "2030-04-10T11:00", False),
            ("Volo di ritorno", "2030-04-12T09:00", "2030-04-12T09:00", False),       # 07:00 UTC, summer time, no end
            ("Ferie", "2030-04-20", "2030-04-25", True),
            ("Compleanno Nora", "2030-06-01", "2030-06-01", True),                    # every year since 2020
        ]
        self.assertEqual([(e["title"], e["start"], e["end"], e["allDay"]) for e in parsed()], want)
        self.assertEqual(len(want), COUNT)

    def test_fields(self):
        exam = by_title(parsed(), "Esame Analisi 1")
        self.assertEqual((exam["location"], exam["cal"]), ("Aula 1", "Personale"))
        self.assertEqual(set(exam), {"id", "cal", "title", "start", "end", "allDay", "location", "kind", "how", "why"})

    def test_mark_of_the_app(self):
        evs = {e["title"]: e for e in S.parse_ics(ics(
            ("Pagare F24", "20300312T090000Z", "20300312T100000Z", "nota\\n\\n" + calendar_write.MARK),
            ("Altro", "20300312T110000Z", "20300312T120000Z", "invito")), "Personale", TODAY)}
        self.assertEqual(evs["Pagare F24"].get("os27"), 1)
        self.assertNotIn("os27", evs["Altro"])
        self.assertEqual(S.MARK, calendar_write.MARK)

    def test_stable_ids(self):
        evs = parsed()
        self.assertEqual([e["id"] for e in evs], [e["id"] for e in parsed()])
        self.assertEqual(by_title(evs, "Esame Analisi 1")["id"], S.make_id("esame@test", "2030-04-10T09:00"))
        self.assertEqual(by_title(evs, "Compleanno Nora")["id"], S.make_id("nora@test", "2030-06-01"))
        self.assertEqual(len({e["id"] for e in evs}), COUNT)
        for e in evs:
            self.assertRegex(e["id"], r"^[0-9a-f]{12}$")

    def test_unclear(self):
        long = {e["title"] for e in parsed() if S.is_doubtful(e)}
        self.assertEqual(long, {*UNCLEAR, "Ferie"})
        self.assertEqual({t for t in long if S.classify_rule(t) is None}, set(UNCLEAR))


class TestModel(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.cfg, self.key = self.dir / "llm.json", self.dir / "llm-key"

    def test_kinds(self):
        # the model only chooses among the kinds of long events
        self.assertEqual(S.parse_llm_answer('[{"i":0,"kind":"studio"},{"i":1,"kind":"vacanza"}]'),
                         [{"i": 1, "kind": "vacanza", "why": ""}])
        self.assertEqual(set(S.KINDS) - set(S.LLM_KINDS), {"allenamento", "studio", "pasto", "faccenda", "routine"})

    def test_answer(self):
        self.assertEqual(S.parse_llm_answer('```json\n[{"i":0,"kind":"esame","why":"a"}]\n```'),
                         [{"i": 0, "kind": "esame", "why": "a"}])
        for bad in ("non so", '[{"i":"0","kind":"esame"}]', "[rotto]", "[1]", None):
            with self.subTest(bad=bad):
                self.assertEqual(S.parse_llm_answer(bad), [])

    def test_request(self):
        self.cfg.write_text('{"url": "http://localhost:8080/v1/chat/completions", "model": "modello-di-prova"}')
        self.key.write_text("\n  chiave-finta \n")
        reqs = []

        def fake_urlopen(req, timeout=None):
            reqs.append((req, timeout))
            content = '[{"i":0,"kind":"esame","why":"ok"}]'
            return contextlib.closing(io.BytesIO(json.dumps({"choices": [{"message": {"content": content}}]}).encode()))

        items = [{"i": 0, "title": "Sessione", "from": "2030-06-10", "to": "2030-06-20"}]
        self.assertEqual(S.ask_llm(items, self.cfg, self.key, fake_urlopen), [{"i": 0, "kind": "esame", "why": "ok"}])
        req, timeout = reqs[0]
        self.assertEqual((req.full_url, req.get_method(), timeout), ("http://localhost:8080/v1/chat/completions", "POST", 60))
        self.assertEqual(req.get_header("Authorization"), "Bearer chiave-finta")
        body = json.loads(req.data)
        self.assertEqual((body["model"], body["temperature"]), ("modello-di-prova", 0))
        self.assertEqual(json.loads(body["messages"][-1]["content"]), items)
        self.assertNotIn("chiave-finta", json.dumps(body))  # the key only goes in the header

    def test_not_configured(self):
        sent = []
        ask = lambda items: S.ask_llm(items, self.cfg, self.key, lambda *a, **k: sent.append(a))  # noqa: E731
        for text, key in ((None, None), ('{"url": "http://localhost:8080"}', "x"),
                          ('{"url": "http://localhost:8080", "model": "m"}', None), ('{"url": "http://localhost:8080", "model": "m"}', " \n")):
            for path, value in ((self.cfg, text), (self.key, key)):
                path.unlink(missing_ok=True)
                if value is not None:
                    path.write_text(value)
            with self.subTest(config=text, key=key):
                with self.assertRaises(Exception):
                    ask([])
                evs = parsed()
                S.classify(evs, [], ask)
                self.assertEqual(by_title(evs, UNCLEAR[0])["how"], "nessuno")
                self.assertEqual(sent, [])  # no request without both files

    def test_address(self):
        self.key.write_text("chiave-finta")
        sent = []
        for url in ("http://192.168.1.20:8080/v1/chat/completions", "http://localhost.example.com/v1", "https://io:segreto@example.com/v1",
                    "file:///etc/hosts", "localhost:8080/v1", ""):
            with self.subTest(url=url):
                self.cfg.write_text(json.dumps({"url": url, "model": "m"}))
                with self.assertRaises(RuntimeError):
                    S.ask_llm([], self.cfg, self.key, lambda *a, **k: sent.append(a))
        self.assertEqual(sent, [])
        for url in ("https://example.com/v1/chat/completions", "http://127.0.0.1:8080/v1", "http://[::1]:8080/v1"):
            self.assertEqual(S.llm_address(url), url)

    def test_redirects_are_refused(self):
        asked = []

        class Server(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                asked.append(self.path)
                self.send_response(302 if self.path == "/v1" else 200)
                self.send_header("Location", "/altrove")
                self.end_headers()

            do_GET = do_POST

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.cfg.write_text(json.dumps({"url": f"http://127.0.0.1:{server.server_port}/v1", "model": "m"}))
        self.key.write_text("chiave-finta")
        with self.assertRaises(urllib.error.HTTPError) as caught:
            S.ask_llm([], self.cfg, self.key)
        caught.exception.close()
        self.assertEqual(asked, ["/v1"])


class Tmp(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.out = self.tmp / "out" / "agenda.json"

    def config(self, *cals, **more):
        p = self.tmp / "config.json"
        p.write_text(json.dumps({"calendars": [{"name": n, "url": u} for n, u in cals], **more}))
        return p

    def run_main(self, config, fetch, ask=lambda items: []):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = S.main(now=NOW, config=config, out=self.out, fetch=fetch, ask=ask)
        self.log = buf.getvalue()
        self.text = self.out.read_text(encoding="utf-8")
        for secret in ("segreto", "/calendar/ical", "private-", "https://"):
            self.assertNotIn(secret, self.log + self.text)
        return code, json.loads(self.text)

    def no_temp(self, folder):
        self.assertEqual([p.name for p in Path(folder).iterdir() if p.name.startswith(".agenda.")], [])


class TestMain(Tmp):
    def test_normal_run(self):
        code, data = self.run_main(self.config(("Personale", URL)), lambda u: ICS,
                                   lambda items: [{"i": it["i"], "kind": "vacanza", "why": "x"} for it in items])
        self.assertEqual(code, 0)
        self.assertEqual((data["ok"], data["error"], data["updated"]), (True, None, "2030-03-04T10:00:00"))
        self.assertEqual(data["calendars"], [{"name": "Personale", "ok": True, "error": None, "count": COUNT}])
        self.assertEqual(len(data["events"]), COUNT)
        self.assertEqual(by_title(data["events"], "Settimana al mare")["how"], "modello")
        self.assertEqual(self.log, f"agenda: 1 calendari, {COUNT} eventi, 0 errori\n")
        self.no_temp(self.out.parent)

    def test_subjects(self):
        cal = ics(("Analisi 1 (esame 10/4)", "20300305T080000Z", "20300305T100000Z", ""))
        want = {"studio": "2030-04-10", "evento": None}
        for subjects, k in ((["Analisi 1", " ", 3], "studio"), ([], "evento"), ("Analisi 1", "evento")):
            _, data = self.run_main(self.config(("Personale", URL), subjects=subjects), lambda u: cal)
            self.assertEqual([(e["kind"], e["examRef"]) for e in data["events"]], [(k, want[k])])

    def test_failing_calendar(self):
        cfg = self.config(("Personale", URL), ("Lavoro", URL2))
        code, data = self.run_main(cfg, lambda u: ICS)
        self.assertEqual((code, len(data["events"])), (0, 2 * COUNT))

        def half(u):
            if u == URL2:
                raise urllib.error.URLError(f"irraggiungibile {URL2}")
            return ICS

        # the calendar that fails keeps its events
        code, data = self.run_main(cfg, half)
        self.assertEqual((code, data["ok"], data["error"]), (0, True, "Lavoro: URLError"))
        self.assertEqual(data["calendars"], [{"name": "Personale", "ok": True, "error": None, "count": COUNT},
                                             {"name": "Lavoro", "ok": False, "error": "URLError", "count": COUNT}])
        self.assertEqual(len([e for e in data["events"] if e["cal"] == "Lavoro"]), COUNT)

        def down(u):
            raise OSError(f"giù {u}")

        code, data = self.run_main(cfg, down)
        self.assertEqual((code, data["ok"], len(data["events"])), (2, False, 2 * COUNT))

    def test_errors_never_show_the_link(self):
        # http.client only quotes the path of the link, without scheme and host
        path = "/calendar/ical/finto%40example.com/private-segreto1 a/basic.ics"
        for err, want in ((http.client.InvalidURL(f"URL can't contain control characters. {path!r}"), "InvalidURL"),
                          (http.client.InvalidURL("nonnumeric port: 'segreto'"), "InvalidURL"),
                          (urllib.error.HTTPError(URL, 404, "Not Found " + URL, {}, io.BytesIO(b"")), "HTTPError 404"),
                          (urllib.error.URLError(OSError("giù " + path)), "URLError (OSError)")):
            def fetch(u, err=err):
                raise err

            with self.subTest(want=want):
                code, data = self.run_main(self.config(("Personale", URL)), fetch)
                self.assertEqual((code, data["error"]), (2, "Personale: " + want))

    def test_redact(self):
        self.assertEqual(S.redact(f"a {URL} b webcal://x/y c", [URL]), "a <link> b <link> c")

    def test_missing_config(self):
        self.out.parent.mkdir(parents=True)
        self.out.write_text(json.dumps({"events": [{"id": "x", "cal": "P"}]}))
        code, data = self.run_main(self.tmp / "manca.json", lambda u: self.fail("nothing to download"))
        self.assertEqual((code, data["ok"], data["error"]),
                         (1, False, "config: manca ~/.config/os27/agenda.json, lancia agenda_setup.py"))
        self.assertEqual(data["events"], [{"id": "x", "cal": "P"}])

    def test_bad_config(self):
        bad = self.tmp / "rotto.json"
        for text in ("{rotto", "[]", '{"calendars": []}', '{"calendars": [{"name": "A"}, 3]}'):
            bad.write_text(text)
            with self.subTest(text=text):
                code, data = self.run_main(bad, lambda u: self.fail("nothing to download"))
                self.assertEqual((code, data["ok"], data["events"]), (1, False, []))
                self.assertTrue(data["error"].startswith("config:"))


class TestWrite(Tmp):
    def test_atomic(self):
        S.write({"a": 1}, self.out)
        self.assertEqual(json.loads(self.out.read_text()), {"a": 1})
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)
        with mock.patch.object(S.json, "dump", side_effect=RuntimeError("rotto")):
            with self.assertRaises(RuntimeError):
                S.write({"b": 2}, self.out)
        self.assertEqual(json.loads(self.out.read_text()), {"a": 1})
        self.no_temp(self.out.parent)


class TestSetup(Tmp):
    def setup_main(self, name, url, path, argv=()):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = SETUP.main(input_fn=lambda p: name, getpass_fn=lambda p: url, path=path, argv=list(argv))
        self.assertNotIn("segreto", buf.getvalue())  # the link is never printed
        return rc

    def test_calendars(self):
        path = self.tmp / "conf" / "agenda.json"
        self.assertEqual(self.setup_main("Personale", URL, path), 0)
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(path.parent.stat().st_mode), 0o700)
        self.assertEqual(SETUP.load(path)["calendars"], [{"name": "Personale", "url": URL}])
        # same name, whatever the case: replaced
        self.assertEqual(self.setup_main("personale", URL2, path), 0)
        self.assertEqual(SETUP.load(path)["calendars"], [{"name": "personale", "url": URL2}])
        self.assertEqual(self.setup_main("Lavoro", URL, path), 0)
        self.assertEqual(len(SETUP.load(path)["calendars"]), 2)
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        self.no_temp(path.parent)

    def test_bad_link(self):
        path = self.tmp / "conf" / "agenda.json"
        self.assertEqual(self.setup_main("Qualcosa", "ftp://segreto", path), 1)
        self.assertFalse(path.exists())
        for bad in ("\x01", "\x7f", " ", "\n"):
            self.assertFalse(SETUP.valid_url(URL[:40] + bad + URL[40:]))
        self.assertTrue(SETUP.valid_url(URL))
        self.assertTrue(SETUP.valid_url("webcal://example.com/a.ics"))

    def test_empty_name(self):
        path = self.tmp / "conf" / "agenda.json"
        self.assertEqual(self.setup_main("", URL, path), 0)
        self.assertEqual(SETUP.load(path)["calendars"], [{"name": "Personale", "url": URL}])

    def test_sync_reads_the_setup(self):
        path = self.tmp / "conf" / "agenda.json"
        self.assertEqual(self.setup_main("", "", path, ["--materie", " Analisi 1, Fisica ,"]), 0)
        with self.assertRaises(ValueError):  # subjects but no calendar yet
            S.load_config(path)
        self.assertEqual(self.setup_main("Personale", URL, path), 0)
        self.assertEqual(S.load_config(path), ([{"name": "Personale", "url": URL}], ["Analisi 1", "Fisica"]))
        self.assertEqual(self.setup_main("", "", path, ["--materie", ""]), 0)
        self.assertEqual(S.load_config(path), ([{"name": "Personale", "url": URL}], []))
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)

    def test_cannot_save(self):
        with mock.patch.object(SETUP, "save", side_effect=PermissionError("segreto")):
            self.assertEqual(self.setup_main("Personale", URL, self.tmp / "agenda.json"), 1)
            self.assertEqual(self.setup_main("", "", self.tmp / "agenda.json", ["--materie", "Fisica"]), 1)


class TestFolder(unittest.TestCase):
    """folder and todo come from the description, the rest of it is not saved."""

    def test_folder_and_todo(self):
        f, t = S.folder_todo("Nota privata\nApri: Scrivania › Lezioni ›  Fisica \r\n• pagine 1-20\n•  schede\n•\n"
                             "• a voce\n• quarta\nhttps://example.com/x")
        self.assertEqual(f, "~/Desktop/Lezioni/Fisica")
        self.assertEqual(t, ["pagine 1-20", "schede", "a voce"])
        self.assertEqual(S.folder_todo("• " + "x" * 400 + "\nApri: Scrivania › A")[1], ["x" * 160])
        self.assertEqual(S.folder_todo("Apri: Scrivania › A..B"), ("~/Desktop/A..B", []))

    def test_rejected(self):
        for d in (None, "", "• solo cose", "Poi Apri: Scrivania › A", "Apri: Documenti › A", "Apri: Scrivania", "Apri: Scrivania ›",
                  "Apri: Scrivania › A › › B", "Apri: Scrivania › ..", "Apri: Scrivania › . › A", "Apri: Scrivania › A/B",
                  "Apri: Scrivania › A\x07B", "Apri: Scrivania › A\u2028B", "Apri: Scrivania › " + "x" * 300):
            with self.subTest(d=d):
                self.assertEqual(S.folder_todo(d), (None, []))
        self.assertEqual(len(S.folder_todo("Apri: Scrivania › " + "x" * 290)[0]), 300)

    def test_html(self):
        # what Google Calendar saves when the description is edited on its site
        self.assertEqual(S.folder_todo("<b>Apri: Scrivania › A&amp;B</b><br>• uno<br/>• due"), ("~/Desktop/A&B", ["uno", "due"]))
        self.assertEqual(S.folder_todo("Apri: Scrivania › A&#47;B<br>x"), (None, []))

    def test_in_the_events(self):
        evs = S.parse_ics(ics(
            ("🎓 Lezione", "20300305T080000", "20300305T100000", "Privato\\nApri: Scrivania › Corso\\, uno\\n• capitolo 3"),
            ("Cena", "20300305T190000", "20300305T200000", "• Privato")), "Personale", TODAY)
        self.assertEqual((evs[0]["folder"], evs[0]["todo"]), ("~/Desktop/Corso, uno", ["capitolo 3"]))
        self.assertNotIn("folder", evs[1])
        self.assertNotIn("todo", evs[1])
        self.assertNotIn("Privato", json.dumps(evs))


if __name__ == "__main__":
    unittest.main()
