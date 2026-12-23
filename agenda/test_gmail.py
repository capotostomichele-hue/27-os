"""Tests of gmail_rules.py and gmail_sync.py. No network: every message below is invented and Gmail is a fake service.

    agenda/.venv/bin/python -m unittest discover agenda
"""
import base64
import contextlib
import datetime as dt
import io
import json
import os
import re
import stat
import sys
import tempfile
import time
import unittest
from email.utils import parseaddr
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gmail_sync as gs  # noqa: E402
from gmail_rules import find_deadlines, html_text  # noqa: E402

ME = "io@example.com"
SENT = dt.datetime(2030, 3, 4, 9, 0)  # a Monday
QUOTE = "Il giorno lun 4 mar 2030 alle ore 08:00 Elio <elio@example.com> ha scritto:\n"
OUTLOOK = "Da: Elio <elio@example.com>\nInviato: venerdì 1 marzo 2030 10:00\nA: Nora\nOggetto: Scheda\n\nMandami la scheda entro il 20 marzo."

# one sentence and the deadlines it contains
SENTENCES = [
    # how a date is written
    ("Consegna entro il 2030-03-15.", "2030-03-15"),
    ("Il termine per la consegna è il 15 marzo 2030, ore 18:00.", "2030-03-15 18:00"),
    ("Pagamento entro il 15 aprile '30.", "2030-04-15"),
    ("Consegna entro il 1° aprile.", "2030-04-01"),
    ("Consegna entro il 2 gennaio.", "2031-01-02"),
    ("Consegna entro il 10 gennaio.", None),  # less than 60 days ago: it is past, not next year
    ("Applications close on Friday, March 15.", "2030-03-15"),
    ("The deadline for your application is March 15th, 2030 at 23:59 CET.", "2030-03-15 23:59"),
    ("La scadenza per l'iscrizione è fissata al 15/03/2030.", "2030-03-15"),
    ("Hai tempo fino al 15/3 per confermare il posto.", "2030-03-15"),
    ("Assistenza: 24/7, conferma entro il 15/3.", "2030-03-15"),
    ("Consegna entro venerdì 15 alle 18.", "2030-03-15 18:00"),
    ("Please submit it by Friday the 15th.", "2030-03-15"),
    ("Consegna entro mar 9 alle 10.", "2030-04-09 10:00"),  # mar = martedì: the first 9th that is a Tuesday
    ("Paga la quota entro il 20.", "2030-03-20"),
    ("Paga la quota entro il 2.", "2030-04-02"),
    ("Paga la quota entro il giorno 20.", "2030-03-20"),
    # relative dates
    ("Rispondi entro stasera alle 20.", "2030-03-04 20:00"),
    ("Entro le 18 di domani mandami il file.", "2030-03-05 18:00"),
    ("Mandami la scheda entro dopodomani.", "2030-03-06"),
    ("Inviaci i documenti entro giovedì.", "2030-03-07"),
    ("Inviaci i documenti entro lunedì.", "2030-03-11"),
    ("Consegna entro domani, martedì 5 marzo.", "2030-03-05"),
    ("Paga la quota entro la prossima settimana.", "2030-03-15"),
    ("Paga la quota entro il mese prossimo.", "2030-04-30"),
    ("Paga la quota entro la fine della settimana.", "2030-03-08"),
    ("Paga la quota entro fine mese.", "2030-03-31"),
    ("Paga la quota entro fine aprile.", "2030-04-30"),
    ("Please pay the fee by the end of the year.", "2030-12-31"),
    ("Iscriviti entro maggio.", "2030-05-31"),
    ("Conferma entro 48 ore.", "2030-03-06"),
    ("Conferma entro 10 giorni.", "2030-03-14"),
    ("Conferma entro due settimane.", "2030-03-18"),
    ("Conferma entro un mese.", "2030-04-03"),
    ("Conferma entro 3 giorni lavorativi.", "2030-03-07"),
    ("Please confirm within 5 business days.", "2030-03-11"),
    ("Conferma entro 10 giorni dal ricevimento di questa mail.", "2030-03-14"),
    ("Conferma entro 10 giorni dalla consegna del pacco.", None),
    ("Hai 7 giorni per accettare l'offerta di lavoro.", "2030-03-11"),
    ("You have 14 days to accept the offer.", "2030-03-18"),
    ("Il bando scade tra 3 giorni.", "2030-03-07"),
    ("Tra 3 giorni ci vediamo.", None),
    # time of the day; midnight at 0:00 is the evening before
    ("Consegna entro la mezzanotte del 15 marzo.", "2030-03-15 23:59"),
    ("Consegna entro mezzogiorno del 15 marzo.", "2030-03-15 12:00"),
    ("Please submit by midnight on March 15.", "2030-03-15 23:59"),
    ("Submission deadline: 15 Mar, 6pm.", "2030-03-15 18:00"),
    ("Please submit by March 15 at 11:59 PM.", "2030-03-15 23:59"),
    ("Please submit by March 15 at 5pm PST.", "2030-03-15"),  # another time zone: only the day
    ("Consegna entro le 0:00 di venerdì 15 marzo.", "2030-03-14 23:59"),
    ("Applications close on March 15 at 12:00 AM.", "2030-03-14 23:59"),
    ("Consegna entro le 24:00 del 15 marzo.", "2030-03-15"),
    ("Rispondi entro il 4 marzo alle 00:00.", None),
    # what makes a date a deadline
    ("Consegna: 15 marzo", "2030-03-15"),
    ("Il 15 marzo è l'ultimo giorno per iscriversi.", "2030-03-15"),
    ("Iscrizioni aperte fino al 15 marzo.", "2030-03-15"),
    ("Le domande si possono presentare dal 7 al 20 marzo.", "2030-03-20"),
    ("La consegna è prorogata al 22 marzo.", "2030-03-22"),
    ("La scadenza originaria del 10 marzo è stata spostata al 22 marzo.", "2030-03-22"),
    ("Your files will be deleted on March 15.", "2030-03-15"),
    ("Bozza entro il 15 marzo e consegna finale il 29 marzo.", "2030-03-15 + 2030-03-29"),
    ("Mandami la quota entro ven 15/3, la cena è sabato 16.", "2030-03-15"),
    # what does not
    ("La riunione si terrà venerdì 15 marzo alle 9.", None),
    ("Il pagamento del 1 marzo è andato a buon fine.", None),
    ("Grazie per esserti iscritto il 2/3.", None),
    ("Il termine del 15 marzo non vale più.", None),
    ("La consegna del 15 marzo è annullata.", None),
    ("Ti rispondiamo entro il 15 marzo.", None),
    ("Riceverai il rimborso entro il 15 marzo.", None),
    ("We usually reply within 2 days.", None),
    ("La consegna del pacco è prevista per il 15 marzo.", None),
    ("The office will be closed until March 15.", None),
    ("Cancellazione gratuita entro il 15 marzo.", None),
    ("Sconto del 20% entro il 15 marzo.", None),
    ("Venerdì 8 persone verranno a cena.", None),
    ("La domanda va presentata entro il 15 marzo 2035.", None),  # more than a year ahead
]

# (subject, sender, text or HTML, deadlines). «?» = unclear, the model is asked; «!» = the date should be checked
MAILS = [
    ("Relazione di gruppo", "Nora <nora@example.com>",
     "Ciao,\n\nla relazione va consegnata entro venerdì 15 marzo alle 18:00.\nFammi sapere se hai dubbi.\n\nNora", ["2030-03-15 18:00 consegna"]),
    ("Corso di nuoto", "Segreteria <info@piscina.example>",
     "Gentile iscritto,\nil pagamento della seconda rata scade il 31/03/2030.\nGrazie, la segreteria", ["2030-03-31 pagamento"]),
    ("Your library loan", "City Library <noreply@library.example>",
     "Dear reader,\n\nplease return the books by March 22.\n\nThank you", ["2030-03-22 restituzione"]),
    # day and month can be swapped, a weekday that does not match
    ("Your work", "Office <office@example.com>", "Please submit it by 05/04/2030. Thank you for your time and have a nice day.", ["2030-04-05 consegna !"]),
    ("Scheda", "Elio <elio@example.com>", "Consegna entro venerdì 16.", ["2030-03-16 consegna !"]),
    # wrapped line, label and value on two lines, list under a heading, at most three
    ("Relazione", "Elio <elio@example.com>",
     "Ciao a tutti, vi ricordo che il termine per consegnare la relazione è il\n15 marzo alle 12:00. Buon lavoro!", ["2030-03-15 12:00 consegna"]),
    ("Rata", "Ufficio <ufficio@example.com>", "Importo: 30 euro\nScadenza:\n15 marzo 2030", ["2030-03-15 pagamento"]),
    ("Progetto", "Nora <nora@example.com>",
     "Date di consegna, da rispettare entro:\n- bozza: 15 marzo\n- versione finale: 29 marzo\n\nLa riunione è il 20 marzo.", ["2030-03-15 consegna", "2030-03-29 consegna"]),
    ("Rate", "Ufficio <ufficio@example.com>", "Paga entro il 10 marzo, entro il 20 marzo, entro il 30 marzo ed entro il 10 aprile.",
     ["2030-03-10 pagamento", "2030-03-20 pagamento", "2030-03-30 pagamento"]),
    # the kind comes from the sentence, from the subject or from the sentence nearby
    ("Iscrizione al torneo", "Elio <elio@example.com>", "Il termine è il 15 marzo.", ["2030-03-15 iscrizione"]),
    ("Un saluto", "Elio <elio@example.com>", "Devi compilare il modulo. Il termine è il 15 marzo.", ["2030-03-15 documenti ?"]),
    ("Un saluto", "Elio <elio@example.com>", "Il termine è il 15 marzo.", ["2030-03-15 altro ?"]),
    ("Conferma la presenza entro il 15 marzo", "Elio <elio@example.com>", "Grazie!", ["2030-03-15 conferma"]),
    ("Consegna entro il 15 marzo", "Elio <elio@example.com>", "Consegna entro il 15 marzo alle 18:00.", ["2030-03-15 18:00 consegna"]),
    # HTML: only the visible text
    ("Corso di cucina", "Scuola <info@scuola.example>",
     '<html><head><title>Paga entro il 5 marzo</title><style>p{color:red}</style></head><body><div style="display:none">Paga entro il 10 marzo</div>'
     '<p>Conferma la presenza<br>entro il <b>20&nbsp;marzo</b>.</p><ul><li>Porta un grembiule</li></ul><img src="x"><p hidden>Paga entro il 12 marzo</p></body></html>',
     ["2030-03-20 conferma"]),
    ("Avviso di pagamento", "Ufficio <ufficio@example.com>",
     "<table><tr><td>Importo</td><td>30 euro</td></tr><tr><td>Scadenza:</td><td>20/03/2030</td></tr></table>", ["2030-03-20 pagamento"]),
    # quotes, forwards and signatures
    ("Re: Scheda", "Elio <elio@example.com>", "Va bene!\n\n" + QUOTE + "> Mandami la scheda entro il 20 marzo.\n", []),
    ("Re: Scheda", "Elio <elio@example.com>", "Va bene!\n\n" + QUOTE + "Mandami la scheda entro il 20 marzo.\n", []),
    ("Re: Scheda", "Elio <elio@example.com>", QUOTE + "> Quando ti serve?\n\nMandami la scheda entro il 20 marzo.\n", ["2030-03-20 consegna"]),
    ("R: Scheda", "Nora <nora@example.com>", "Perfetto, grazie.\n\n" + OUTLOOK, []),
    ("I: Scheda", "Nora <nora@example.com>", OUTLOOK, ["2030-03-20 consegna"]),
    ("Fwd: Scheda", "Nora <nora@example.com>",
     "---------- Forwarded message ---------\nDa: Elio <elio@example.com>\nDate: ven 1 mar 2030 alle ore 10:00\nSubject: Scheda\nTo: Nora <nora@example.com>\n\n"
     "Mandami la scheda entro 10 giorni.", ["2030-03-11 consegna"]),  # ten days from the original message
    ("Ciao", "Elio <elio@example.com>", "A presto!\n--\nElio\nConsegna entro il 20 marzo", []),
    # newsletters and offers
    ("Concorso di poesia", "Notizie <news@example.com>", "Candidati entro il 20 marzo.\n\nPer non ricevere altre mail: disiscriviti.", ["2030-03-20 candidatura ?"]),
    ("Concorsi del mese", "Newsletter <news@example.com>", "Poesia: candidati entro il 20 marzo.\nFotografia: candidati entro il 30 marzo.", []),
    ("Ultimi giorni", "Negozio <info@negozio.example>", "Saldi! Sconto del 20%. Compra le scarpe entro il 20 marzo e una borsa è in regalo.", []),
    # nothing to do
    ("Abbonamento", "Servizio <info@example.com>", "Il pagamento scade il 20 marzo. Non devi fare nulla: è già pronto.", []),
    ("Abbonamento", "Servizio <info@example.com>", "Se hai già pagato non devi fare nulla. Altrimenti paga entro il 20 marzo.", ["2030-03-20 pagamento"]),
    # scams: a known name from another domain, a parcel to pay for, an account to unlock
    ("Conto", "PayPal <servizio@pagamenti.example>", "Paga la quota entro il 20 marzo.", []),
    ("Conto", "PayPal <service@paypal.example>", "Paga la quota entro il 20 marzo.", ["2030-03-20 pagamento"]),
    ("Il tuo pacco", "Corriere <info@corriere.example>", "Il pacco è fermo in magazzino: paga 2 euro con questo link entro il 20 marzo.", []),
    ("Avviso", "Assistenza <info@example.com>", "La tua casella verrà sospesa: conferma i dati entro il 20 marzo.", []),
]


def plain_text(body):
    return html_text(body) if body.startswith("<") else body


def b64(s, cs="utf-8"):
    return base64.urlsafe_b64encode(s.encode(cs)).decode().rstrip("=")


def ms(when):
    return int(when.replace(tzinfo=gs.TZ).timestamp() * 1000)


# a message as the Gmail API returns it (format=full)
def msg(i, subject, sender, body, sent=SENT, thread=None):
    t = "text/html" if body.startswith("<") else "text/plain"
    part = dict(mimeType=t, headers=[dict(name="Content-Type", value=t + '; charset="utf-8"')], body=dict(data=b64(body), size=len(body)))
    ident = "%016x" % (0x18f0000000000000 + i)
    return dict(id=ident, threadId=thread or ident, internalDate=str(ms(sent)),
                payload=dict(mimeType="multipart/alternative", filename="", headers=[dict(name="From", value=sender), dict(name="Subject", value=subject)], body={}, parts=[part]))


def one(body, subject="Relazione", sent=SENT, i=1, thread=None):
    return msg(i, subject, "Nora <nora@example.com>", body, sent, thread)


def many(n, start, step):
    return [one("Ciao", sent=start + k * step, i=k + 1) for k in range(n)]


class FakeGmail:
    def __init__(self, msgs, me=ME, fail=None):
        self.msgs, self.me, self.fail, self.asked = {m["id"]: m for m in msgs}, me, fail or {}, []

    def users(self):
        return self

    messages = users

    def getProfile(self, userId):
        return self._run("profile", {"emailAddress": self.me})

    def list(self, userId, q, maxResults, pageToken, fields):
        self.q = q
        after = int(q.rsplit(":", 1)[1]) * 1000
        ids = [m["id"] for m in sorted(self.msgs.values(), key=lambda m: -int(m["internalDate"])) if int(m["internalDate"]) >= after]
        page, rest = ids[int(pageToken or 0):][:100], int(pageToken or 0) + 100
        return self._run("list", {**({"messages": [{"id": i} for i in page]} if page else {}), **({"nextPageToken": str(rest)} if rest < len(ids) else {})})

    def get(self, userId, id, format, fields):  # noqa: A002
        self.asked.append(id)
        assert "snippet" not in fields
        return self._run(id, self.msgs[id])

    def _run(self, key, value):
        def execute():
            e = self.fail.get(key)
            if isinstance(e, list):
                e = e.pop() if e else None
            if e:
                raise e
            return value
        return SimpleNamespace(execute=execute)


def http(status, body=b""):
    from googleapiclient.errors import HttpError
    return HttpError(SimpleNamespace(status=status, reason="x"), body)


class Rules(unittest.TestCase):
    def test_sentences(self):
        for text, want in SENTENCES:
            got = [c["date"] + (" " + c["time"] if c["time"] else "") for c in find_deadlines("Un saluto", text, SENT, ("Elio", "elio@example.com"))]
            with self.subTest(text):
                self.assertEqual(got, want.split(" + ") if want else [])

    def test_messages(self):
        for subject, sender, body, want in MAILS:
            got = [" ".join(filter(None, (c["date"], c["time"], c["kind"], "" if c["sure"] else "?", "!" if c["doubt"] else "")))
                   for c in find_deadlines(subject, plain_text(body), SENT, parseaddr(sender))]
            with self.subTest(subject=subject, body=body[:60]):
                self.assertEqual(got, want)


class Sync(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.out = Path(self.dir.name) / "mail.json"
        self.now = dt.datetime(2030, 3, 5, 10, 0, tzinfo=gs.TZ)

    def run_main(self, svc, now=None, calendar=lambda: ME, judge="/non/esiste", link=None, sleep=lambda s: None):
        log = io.StringIO()
        with contextlib.redirect_stdout(log):
            rc = gs.main(now or self.now, self.out, link or (lambda: svc), calendar, judge, sleep)
        return rc, json.loads(self.out.read_text(encoding="utf-8")), log.getvalue()

    def test_saved_item(self):
        rc, d, log = self.run_main(FakeGmail([one("Ciao, la relazione va consegnata entro venerdì 15 marzo alle 18:00.\n\nA presto")]))
        self.assertEqual((rc, d["ok"], d["error"], d["updated"], d["me"], d["model"]), (0, True, None, "2030-03-05T10:00:00", ME, None))
        self.assertEqual(d["items"], [{"id": gs.item_id("18f0000000000001", "consegna", "2030-03-15"), "thread": "18f0000000000001", "at": "2030-03-04T09:00", "from": "Nora",
                                       "addr": "nora@example.com", "subject": "Relazione", "due": "2030-03-15", "time": "18:00", "kind": "consegna", "check": False}])
        self.assertEqual(stat.S_IMODE(os.stat(self.out).st_mode), 0o600)
        self.assertEqual(log, "posta: 1 mail lette, 0 non capite, 0 chieste al modello (-), 1 scadenze nuove, 1 in tutto\n")

    def test_never_the_text(self):
        # the promise: no piece of a message in the file or in the log, except subject and sender
        def words(s):
            return re.findall(r"\w+", s.lower())

        rc, d, log = self.run_main(FakeGmail([msg(i, s, f, b) for i, (s, f, b, _) in enumerate(MAILS)]))
        self.assertEqual((rc, len(d["items"])), (0, sum(len(want) for *_, want in MAILS)))
        saved = " ".join(words(json.dumps(d["items"], ensure_ascii=False) + log))
        heads = " ".join(" ".join(words(s + " " + f)) for s, f, *_ in MAILS)
        for _, _, body, _ in MAILS:
            w = words(plain_text(body))
            for k in range(len(w) - 3):
                piece = " ".join(w[k:k + 4])
                self.assertFalse(piece in saved and piece not in heads, piece)

    def test_broken_characters(self):
        # a subject or a sender with half a character does not stop the other messages
        text = "Devi pagare la quota entro il %d marzo."
        ms_ = [msg(1, "=?utf-7?Q?Quota_+2D0-_annuale?=", "Ufficio <ufficio@example.com>", text % 15), msg(2, "Quota", "=?utf-7?Q?Ufficio_+2D0-?= <ufficio@example.com>", text % 16),
               msg(3, "=?boh?Q?Quota?=", "Ufficio <ufficio@example.com>", text % 17), msg(4, "Quota", "Ufficio <ufficio@example.com>", text % 18)]
        rc, d, _ = self.run_main(FakeGmail(ms_))
        self.assertEqual((rc, [x["due"] for x in d["items"]]), (0, ["2030-03-15", "2030-03-16", "2030-03-17", "2030-03-18"]))

    def test_moved_deadline(self):
        a = one("Consegna entro il 15 marzo.", thread="18faaaaaaaaaaaaa")
        b = one("La consegna è prorogata al 22 marzo.", subject="Re: Relazione", sent=SENT + dt.timedelta(hours=5), i=2, thread="18faaaaaaaaaaaaa")
        first = self.run_main(FakeGmail([a]))[1]["items"][0]["id"]
        d = self.run_main(FakeGmail([a, b]))[1]
        self.assertEqual([(x["id"], x["due"], x["at"]) for x in d["items"]], [(first, "2030-03-22", "2030-03-04T14:00")])
        self.assertEqual(self.run_main(FakeGmail([a, b]))[1]["items"], d["items"])      # read again: nothing changes
        self.assertEqual(self.run_main(FakeGmail([]), now=self.now + dt.timedelta(days=20))[1]["items"], [])    # past: gone

    def test_merge(self):
        mail = {"thread": "t", "at": "2030-03-04T09:00", "from": "Nora", "addr": "nora@example.com", "subject": "Relazione"}

        def new(date, time=None, kind="consegna", check=False):
            return dict(date=date, time=time, kind=kind, check=check)
        items = gs.merge([], mail, [new("2030-03-15", check=True)])
        gs.merge(items, dict(mail, at="2030-03-05T09:00"), [new("2030-03-15", "18:00")])       # same date: completed
        self.assertEqual([(x["due"], x["time"], x["check"], x["at"]) for x in items], [("2030-03-15", "18:00", False, "2030-03-05T09:00")])
        gs.merge(items, mail, [new("2030-03-10")])                                             # an older message does not move it
        self.assertEqual([x["due"] for x in items], ["2030-03-15"])
        gs.merge(items, dict(mail, at="2030-03-06T09:00"), [new("2030-03-20", kind="pagamento")])  # another kind: one more
        self.assertEqual([x["due"] for x in items], ["2030-03-15", "2030-03-20"])

    def test_body_text(self):
        def part(t, body, cs="utf-8", name=""):
            return dict(mimeType=t, filename=name, headers=[dict(name="Content-Type", value=t + "; charset=" + cs)], body=dict(data=b64(body, cs)))
        text = gs.body_text(dict(mimeType="multipart/mixed", filename="", headers=[], body={}, parts=[
            part("text/plain", "Perché così? " * 10 + "Iscrizione entro il 15 marzo.", "iso-8859-1"), part("text/plain", "consegna entro il 20 marzo", name="nota.txt")]))
        self.assertIn("Perché così?", text)
        self.assertNotIn("20 marzo", text)      # attachments are not read
        page = "<p>Pagamento entro il 15 marzo</p>" + "<p>Altro testo della mail.</p>" * 20
        text = gs.body_text(dict(mimeType="multipart/alternative", parts=[part("text/plain", "Apri la mail nel browser"), part("text/html", page)]))
        self.assertIn("15 marzo", text)         # the short text version is ignored
        self.assertEqual(gs.body_text({}), "")

    def test_first_run_and_cursor(self):
        svc = FakeGmail([one("Consegna entro il 15 marzo.")])
        d = self.run_main(svc)[1]
        self.assertIn("-in:spam -in:trash", svc.q)
        self.assertTrue(svc.q.endswith("after:%d" % ((self.now - dt.timedelta(days=14)).timestamp() - 3600)))
        self.assertEqual(d["since"], ms(SENT))
        svc = FakeGmail([])
        self.run_main(svc)
        self.assertTrue(svc.q.endswith("after:%d" % (d["since"] // 1000 - 3600)))

    def test_limit_per_run(self):
        msgs = many(230, dt.datetime(2030, 2, 20), dt.timedelta(hours=1))
        svc = FakeGmail(msgs)
        d = self.run_main(svc)[1]
        self.assertEqual((len(svc.asked), d["since"]), (200, int(msgs[199]["internalDate"])))
        d = self.run_main(svc)[1]
        self.assertEqual((svc.asked[-1], d["since"]), (msgs[229]["id"], int(msgs[229]["internalDate"])))
        # 250 messages in a few minutes: those read again do not count, so the next run goes on
        msgs = many(250, SENT, dt.timedelta(seconds=1))
        self.out.unlink()
        self.run_main(FakeGmail(msgs))
        self.assertEqual(self.run_main(FakeGmail(msgs))[1]["since"], int(msgs[249]["internalDate"]))

    def test_pace(self):
        msgs, waits = many(200, SENT, dt.timedelta(seconds=1)), []
        self.assertEqual(self.run_main(FakeGmail(msgs), sleep=waits.append)[0], 0)
        self.assertEqual(waits, [gs.PAUSE, gs.PAUSE])
        self.assertLess(gs.PACE * 60, 6000)
        # too many requests: a pause and one more try; if it goes on, the next run starts from there
        for times, rc, last in ((1, 0, 2), (2, 1, 1)):
            waits, fail = [], {msgs[2]["id"]: [http(403, b"rateLimitExceeded")] * times}
            self.out.unlink()
            code, d, _ = self.run_main(FakeGmail(msgs[:3], fail=fail), sleep=waits.append)
            self.assertEqual((code, d["since"], waits), (rc, int(msgs[last]["internalDate"]), [gs.PAUSE]))

    def test_message_that_blocks(self):
        find = gs.find_deadlines
        with mock.patch.object(gs, "MAIL_SECONDS", 1), \
                mock.patch.object(gs, "find_deadlines", lambda s, *a: time.sleep(3) or [] if s == "Lenta" else find(s, *a)):
            rc, d, log = self.run_main(FakeGmail([one("x", subject="Lenta"), one("Consegna entro il 15 marzo.", i=2)]))
        self.assertEqual((rc, len(d["items"])), (0, 1))
        self.assertIn("2 mail lette, 1 non capite", log)

    def test_deleted_message(self):
        msgs = [one("x"), one("Consegna entro il 15 marzo.", i=2)]
        rc, d, _ = self.run_main(FakeGmail(msgs, fail={msgs[0]["id"]: http(404)}))
        self.assertEqual((rc, len(d["items"])), (0, 1))

    def test_broken_file(self):
        self.out.write_text(json.dumps({"items": [None, {"due": "2030-03-15"}, 3], "since": "ieri"}), encoding="utf-8")
        rc, d, _ = self.run_main(FakeGmail([one("Consegna entro il 15 marzo.")]))
        self.assertEqual((rc, len(d["items"])), (0, 1))
        self.out.write_text("{rotto", encoding="utf-8")
        self.assertEqual(self.run_main(FakeGmail([]))[0], 0)

    def test_account(self):
        svc = FakeGmail([one("Consegna entro il 15 marzo.")], me="altro@example.com")
        rc, d, log = self.run_main(svc)
        self.assertEqual((rc, d["error"], d["items"], svc.asked, d["me"]), (1, "account", [], [], None))
        self.assertNotIn("altro", log)
        self.assertEqual(self.run_main(FakeGmail([]), calendar=lambda: None)[1]["error"], "account")
        self.run_main(FakeGmail([]))
        self.assertEqual(self.run_main(FakeGmail([]), calendar=lambda: None)[1]["ok"], True)     # already checked

    def test_errors(self):
        from google.auth.exceptions import RefreshError, TransportError
        for e, code, rc in ((RefreshError("invalid_grant: " + ME), "auth", 2), (RefreshError("x", retryable=True), "rete", 1), (TransportError("x"), "rete", 1), (OSError("x"), "rete", 1),
                            (http(401), "auth", 2), (http(503), "rete", 1), (http(400), "HTTP 400", 1), (http(403, b'{"reason":"SERVICE_DISABLED"}'), "api", 1),
                            (http(403, b"rateLimitExceeded"), "limite", 1), (http(429), "limite", 1), (KeyError("segreto"), "KeyError", 1)):
            with self.subTest(code=code):
                self.run_main(FakeGmail([one("Consegna entro il 15 marzo.")]))
                got, d, log = self.run_main(FakeGmail([], fail={"profile": e}), now=self.now + dt.timedelta(hours=1))
                self.assertEqual((got, d["ok"], d["error"], len(d["items"]), d["updated"]), (rc, False, code, 1, "2030-03-05T10:00:00"))
                self.assertEqual(log, "posta: errore %s\n" % code)

    def test_not_linked(self):
        with mock.patch.dict(os.environ, {"OS27_GMAIL_TOKEN": str(Path(self.dir.name) / "manca.json")}):
            rc, d, _ = self.run_main(None, link=gs.connect)
        self.assertEqual((rc, d["error"], d["items"]), (2, "auth", []))

    def test_no_network_after_wake_up(self):
        turns, waits = [OSError("giù"), None], []

        def link():
            e = turns.pop(0)
            if e:
                raise e
            return FakeGmail([])
        self.assertEqual((self.run_main(None, link=link, sleep=waits.append)[0], turns, waits), (0, [], [gs.RETRY_AFTER]))

    def test_network_down_halfway(self):
        msgs = [one("Consegna entro il 15 marzo."), one("Pagamento entro il 16 marzo.", i=2, sent=SENT + dt.timedelta(hours=1))]
        rc, d, _ = self.run_main(FakeGmail(msgs, fail={msgs[1]["id"]: OSError("giù")}))
        self.assertEqual((rc, d["error"], len(d["items"]), d["since"]), (1, "rete", 1, int(msgs[0]["internalDate"])))
        self.assertEqual(len(self.run_main(FakeGmail(msgs))[1]["items"]), 2)

    def test_judge(self):
        unclear, seen = one("Il termine è il 15 marzo.", subject="Un saluto"), Path(self.dir.name) / "visto"
        exe = Path(self.dir.name) / "giudice"
        for vote, n, check, model in (("si", 1, False, "ok"), ("evento", 0, None, "ok"), (None, 1, True, "assente")):
            exe.write_text("#!/bin/sh\ncat > '%s'\n" % seen + ("exit 3\n" if vote is None else "echo '{\"id\":\"0\",\"v\":\"%s\"}'\n" % vote))
            exe.chmod(0o755)
            self.out.unlink(missing_ok=True)
            d = self.run_main(FakeGmail([unclear]), judge=exe)[1]
            self.assertEqual((len(d["items"]), d["items"][0]["check"] if d["items"] else None, d["model"]), (n, check, model))
        ask = json.loads(seen.read_text(encoding="utf-8"))["items"][0]
        self.assertEqual((ask["due"], ask["sent"], ask["sentence"]), ("venerdì 15 marzo 2030", "lunedì 4 marzo 2030", "Il termine è il 15 marzo."))
        self.assertEqual(gs.judge([ask], exe, run=mock.Mock(side_effect=TimeoutError)), ({}, "errore"))

    def test_only_on_this_mac(self):
        # the second opinion uses the model on this Mac, never the network
        src = (HERE / "gmail_judge.swift").read_text(encoding="utf-8")
        self.assertIn("SystemLanguageModel.default", src)
        for bad in ("PrivateCloud", "URLSession", "http", "FileManager", "NSLog", "os_log", "print("):
            self.assertNotIn(bad, src)


if __name__ == "__main__":
    unittest.main()
