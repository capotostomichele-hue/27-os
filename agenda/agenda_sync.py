"""Reads Google calendars from their secret iCal links and writes agenda.json, the file the app shows.

Configuration in ~/.config/os27/agenda.json (0600), written by agenda_setup.py:
    {"calendars": [{"name": "Personale", "url": "https://calendar.google.com/calendar/ical/…/basic.ics"}],
     "subjects": ["analisi 1"]}    # optional: your courses; an event that names one is a study block
The links are never printed: logs and errors only use the name of the calendar.
Runs from a LaunchAgent, at login and every 30 minutes.

Environment variables (for tests): OS27_AGENDA_CONFIG and OS27_AGENDA_OUT, the paths of the two files.

Output, ~/Library/Application Support/OS27/agenda.json:
{
  "updated": "2030-03-04T10:00:00", "ok": true, "error": null,
  "calendars": [{"name": "Personale", "ok": true, "error": null, "count": 12}],
  "events": [{"id": "a1b2c3d4e5f6",          # sha1("uid|start")[:12]
              "cal": "Personale", "title": "Esame Analisi 1",
              "start": "2030-04-10T09:00",   # Europe/Rome time; "YYYY-MM-DD" for all-day events
              "end": "2030-04-10T11:00",     # all-day events: the last day, included
              "allDay": false, "location": "",
              "kind": "esame",               # one of KINDS
              "how": "regola",               # regola | modello | nessuno
              "why": "il titolo comincia con «esame»",
              "examRef": null,               # study blocks only: "YYYY-MM-DD" from «(esame 10/4)» in the title
              "folder": "~/Desktop/Corso",   # only if the description has a line «Apri: Scrivania › Corso»
              "todo": ["esercizi 1-5"],      # only with folder: at most 3 «• …» lines of the description
              "os27": 1}]                    # only for events created by the app (MARK in the description)
}
Window: from 7 days ago to 120 days ahead, recurring events expanded. Nothing else of a description is saved.
Unclear events (all-day, two days or more, no rule matches) go in one request to an optional local model with an
OpenAI-compatible API: ~/.config/os27/llm.json {"url": …, "model": …}, key in ~/.config/os27/llm-key. It only gets
titles and dates, and its answers are kept by id. Without those two files the events stay «evento».
A calendar that does not answer keeps the events of the previous run.
Exit code: 0 if at least one calendar works, 1 if the configuration is missing or broken, 2 if they all fail.
"""
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo
from pathlib import Path

import icalendar
import recurring_ical_events

CONFIG = Path(os.environ.get("OS27_AGENDA_CONFIG", "~/.config/os27/agenda.json")).expanduser()
OUT = Path(os.environ.get("OS27_AGENDA_OUT", "~/Library/Application Support/OS27/agenda.json")).expanduser()
LLM_CONFIG = Path("~/.config/os27/llm.json").expanduser()
LLM_KEY = Path("~/.config/os27/llm-key").expanduser()
TZ = zoneinfo.ZoneInfo("Europe/Rome")
PAST_DAYS = 7
FUTURE_DAYS = 120
MARK = "[creato da 27 OS]"  # same as calendar_write.MARK
KINDS = ("esame", "vacanza", "viaggio", "compleanno", "scadenza", "appuntamento",
         "allenamento", "studio", "pasto", "faccenda", "routine", "evento")
# what the model may answer: it only sees events of several days
LLM_KINDS = ("esame", "vacanza", "viaggio", "compleanno", "scadenza", "appuntamento", "evento")
# a few common school subjects; your own go in the configuration ("subjects")
SUBJECTS = ("matematica", "algebra", "geometria", "chimica", "biologia", "filosofia", "letteratura", "geografia")
# an exam only if the title starts with one of these (after an emoji, if any) or contains «ESAME» in capitals
EXAM_START = ("esame", "appello", "parziale", "orale", "scritto")


# lower case without accents; emoji stay
def norm(text):
    txt = unicodedata.normalize("NFKD", str(text).lower())
    return "".join(ch for ch in txt if not unicodedata.combining(ch))


# in order, after the exam rule: the first word found in the title wins
RULES = [
    ("viaggio", ["volo", "flight", "treno", "train", "hotel", "check-in", "check in", "aeroporto", "airbnb",
                 "booking", "ryanair", "easyjet", "italo", "trenitalia"]),
    ("compleanno", ["compleanno", "birthday", "🎂", "anniversario"]),
    ("scadenza", ["scadenza", "deadline", "pagare", "pagamento", "f24", "iscrizione", "consegna", "entro"]),
    ("vacanza", ["vacanza", "ferie", "holiday", "vacation"]),
    ("appuntamento", ["medico", "dentista", "visita", "call", "meeting", "riunione", "colloquio", "appuntamento"]),
    ("allenamento", ["push", "pull", "legs", "corsa", "running", "palestra", "gym", "mobilità", "stretching",
                     "nuoto", "allenamento", "workout", "yoga"]),
    ("studio", ["📐", "📘", "📖", "📚", "🎓", "ripasso", "flashcard", "blocco", "esercizi", "studio", "lezione",
                *SUBJECTS]),
    ("pasto", ["colazione", "pranzo", "cena", "spuntino"]),
    ("faccenda", ["lavatrice", "aspirapolvere", "pulizie", "riordino", "spesa", "bucato"]),
    ("routine", ["sveglia", "doccia", "tragitto", "rientro", "letto"]),
]


# whole word; an emoji is not a letter, so it also counts when the text follows without a space
def _kw_pattern(kw):
    k = norm(kw)
    prefix = r"(?<!\w)" if re.match(r"\w", k[0]) else ""
    suffix = r"(?!\w)" if re.match(r"\w", k[-1]) else ""
    return re.compile(prefix + re.escape(k) + suffix)


def compile_rules(subjects=()):
    return [(kind, kw, _kw_pattern(kw)) for kind, kws in RULES
            for kw in kws + (list(subjects) if kind == "studio" else [])]


_RULES = compile_rules()
_EXAM_START_RE = re.compile(r"(" + "|".join(EXAM_START) + r")(?!\w)")
_BREAK_RE = re.compile(r"(?:pausa|stacco)(?!\w)")  # a break that names a subject is not a study block
_EXAM_UPPER_RE = re.compile(r"(?<!\w)ESAME(?!\w)")
_DEADLINE_RE = re.compile(r"scadenza(?: \w+)?(?::|$)")  # titles of the deadlines the app adds after a «Sì»
_EXAM_REF_RE = re.compile(r"\(\s*esame\s+(\d{1,2})/(\d{1,2})(?:/(\d{4}))?\s*\)")


def classify_rule(title, rules=None):
    t = norm(title)
    # only the start counts: «(esame 10/4)» in a study block or «orale» in a lunch are not exams
    head = re.sub(r"^[\W_]+", "", t)
    if _DEADLINE_RE.match(head):
        return "scadenza", "il titolo comincia con «Scadenza»"
    m = _EXAM_START_RE.match(head)
    if m:
        return "esame", f"il titolo comincia con «{m.group(1)}»"
    if _EXAM_UPPER_RE.search(str(title)):
        return "esame", "«ESAME» in maiuscolo nel titolo"
    for kind, kw, pat in rules or _RULES:
        if pat.search(t) and not (kind == "studio" and _BREAK_RE.match(head)):
            return kind, f"parola «{kw}» nel titolo"
    return None


# «(esame 10/4)» in the title of a study block -> "YYYY-MM-DD"; without a year, the first time from the day of the
# event on. None if missing or not a real date
def exam_ref(title, start):
    try:
        m = _EXAM_REF_RE.search(norm(title))
        if not m:
            return None
        day, month = int(m.group(1)), int(m.group(2))
        if m.group(3):
            return dt.date(int(m.group(3)), month, day).isoformat()
        when = dt.date.fromisoformat(str(start)[:10])
        for y in range(when.year, when.year + 5):
            try:
                d = dt.date(y, month, day)
            except ValueError:
                continue
            if d >= when:
                return d.isoformat()
        return None
    except Exception:  # noqa: BLE001 - not a valid date: no reference
        return None


def make_id(uid, start):
    return hashlib.sha1(f"{uid}|{start}".encode()).hexdigest()[:12]


# (text, all day?): times with a zone are converted to TZ, times without one are already local
def fmt_time(value):
    if isinstance(value, dt.date) and not isinstance(value, dt.datetime):
        return value.isoformat(), True
    if value.tzinfo is not None:
        value = value.astimezone(TZ)
    return value.strftime("%Y-%m-%dT%H:%M"), False


_OPEN_RE = re.compile(r"Apri:\s*Scrivania\s*›(.*)", re.S)
_CTRL_RE = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]")
FOLDER_MAX = 300
TODO_MAX = 3
TODO_LEN = 160


# (folder on the Desktop or None, first «•» lines) from the description of an event
def folder_todo(description):
    text = str(description or "")
    if re.search(r"<br\b|</\w", text, re.I):  # edited on the Google Calendar site: it is HTML
        text = re.sub(r"<br\b[^>]*>|</(?:p|div|li)>", "\n", text, flags=re.I)
        text = html.unescape(re.sub(r"</?[a-z][^>]*>", "", text, flags=re.I))
    lines = [ln.strip(" \t\xa0") for ln in re.split(r"\r\n|\r|\n", text)]
    found = next((m for m in map(_OPEN_RE.match, lines) if m), None)
    if not found:
        return None, []
    parts = [p.strip(" \t\xa0") for p in found.group(1).split("›")]
    if any(p in ("", ".", "..") or "/" in p or _CTRL_RE.search(p) for p in parts):
        return None, []
    folder = "~/Desktop/" + "/".join(parts)
    if len(folder) > FOLDER_MAX:
        return None, []
    todo = [" ".join(_CTRL_RE.sub(" ", ln[1:]).split())[:TODO_LEN].rstrip() for ln in lines if ln.startswith("•")]
    return folder, [t for t in todo if t][:TODO_MAX]


def parse_ics(data, cal_name, today):
    cal = icalendar.Calendar.from_ical(data)
    start = today - dt.timedelta(days=PAST_DAYS)
    end = today + dt.timedelta(days=FUTURE_DAYS + 1)
    by_id = {}
    for comp in recurring_ical_events.of(cal).between(start, end):
        if comp.name != "VEVENT":
            continue
        try:
            title = str(comp.get("SUMMARY") or "").strip()
            uid = str(comp.get("UID") or "") or title
            location = str(comp.get("LOCATION") or "").strip()
            made_here = MARK in str(comp.get("DESCRIPTION") or "")
            dstart = comp.get("DTSTART").dt
            dend = None
            if "DTEND" in comp:
                dend = comp["DTEND"].dt
            elif "DURATION" in comp:
                dend = dstart + comp["DURATION"].dt
            if isinstance(dstart, dt.date) and not isinstance(dstart, dt.datetime):
                # all day: in iCal the end is the day after, here it is the last day
                last = dstart
                if isinstance(dend, dt.date) and not isinstance(dend, dt.datetime):
                    last = max(dstart, dend - dt.timedelta(days=1))
                start_s, end_s, all_day = dstart.isoformat(), last.isoformat(), True
            else:
                start_s = fmt_time(dstart)[0]
                end_s = fmt_time(dend)[0] if isinstance(dend, dt.datetime) else start_s
                all_day = False
            ev_id = make_id(uid, start_s)
            if ev_id in by_id:
                continue
            by_id[ev_id] = {"id": ev_id, "cal": cal_name, "title": title, "start": start_s, "end": end_s,
                            "allDay": all_day, "location": location,
                            "kind": "evento", "how": "nessuno", "why": ""}
            if made_here:
                by_id[ev_id]["os27"] = 1  # the app does not propose it again
            folder, todo = folder_todo(comp.get("DESCRIPTION"))
            if folder:
                by_id[ev_id]["folder"] = folder
            if todo:
                by_id[ev_id]["todo"] = todo
        except Exception:  # noqa: BLE001 - a broken event does not stop the calendar
            continue
    return sorted(by_id.values(), key=lambda e: (e["start"], e["title"]))


# unclear = all day, two days or more
def is_doubtful(ev):
    if not ev.get("allDay"):
        return False
    try:
        return (dt.date.fromisoformat(ev["end"]) - dt.date.fromisoformat(ev["start"])).days + 1 >= 2
    except Exception:  # noqa: BLE001
        return False


# only the type of the error (and the HTTP code), never str(e): the messages of http.client quote the path of the
# secret link without scheme and host, which redact() cannot recognise
def fetch_error(e):
    if isinstance(e, urllib.error.HTTPError):
        return f"HTTPError {e.code}"
    reason = getattr(e, "reason", None) if isinstance(e, urllib.error.URLError) else None
    if isinstance(reason, BaseException):
        return f"{type(e).__name__} ({type(reason).__name__})"
    return type(e).__name__


# removes every URL from a message
def redact(msg, urls):
    txt = str(msg)
    for u in urls:
        if u:
            txt = txt.replace(u, "<link>")
    return re.sub(r"(?:https?|webcal)://\S+", "<link>", txt)


def parse_llm_answer(content):
    try:
        start, end = content.find("["), content.rfind("]")
        if start == -1 or end < start:
            return []
        out = []
        for item in json.loads(content[start:end + 1]):
            if not isinstance(item, dict):
                continue
            i, kind = item.get("i"), item.get("kind")
            if isinstance(i, int) and not isinstance(i, bool) and kind in LLM_KINDS:
                out.append({"i": i, "kind": kind, "why": str(item.get("why") or "")[:120]})
        return out
    except Exception:  # noqa: BLE001 - not a valid answer: ignored
        return []


SYSTEM_PROMPT = (
    "Classifica ogni evento di calendario (di tutto il giorno, su più giorni) in esattamente uno di questi tipi: "
    + ", ".join(LLM_KINDS) + ". "
    "Rispondi SOLO con un array JSON "
    '[{"i": n, "kind": "...", "why": "motivo breve in italiano"}], senza altro testo.'
)


# The request carries the key and the titles of events: only https, or http on this Mac, as in mac/main.swift.
def llm_address(url):
    u = urllib.parse.urlsplit(str(url))
    here = u.hostname in ("localhost", "127.0.0.1", "::1")
    if not u.hostname or u.username or u.password or not (u.scheme == "https" or (u.scheme == "http" and here)):
        raise RuntimeError("llm-url")
    return str(url)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # urllib then raises HTTPError: the key does not travel to another address


# raises if the model is not configured or does not answer: classify() then leaves the events as they are
def ask_llm(items, config=None, key_path=None, urlopen=None, timeout=60):
    cfg = json.loads(Path(config or LLM_CONFIG).read_text(encoding="utf-8"))
    lines = Path(key_path or LLM_KEY).read_text(encoding="utf-8").splitlines()
    key = next((ln.strip() for ln in lines if ln.strip()), None)
    if not key:
        raise RuntimeError("llm-key")
    body = {"model": cfg["model"], "temperature": 0,
            "messages": [{"role": "system", "content": SYSTEM_PROMPT},
                         {"role": "user", "content": json.dumps(items, ensure_ascii=False)}]}
    req = urllib.request.Request(llm_address(cfg["url"]), data=json.dumps(body, ensure_ascii=False).encode(),
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
                                 method="POST")
    opener = urlopen or urllib.request.build_opener(NoRedirect).open
    with opener(req, timeout=timeout) as r:
        resp = json.loads(r.read().decode())
    return parse_llm_answer(resp["choices"][0]["message"]["content"])


def classify(events, prev_events, ask, rules=None):
    # what the model already answered in the previous runs
    cache = {e["id"]: e for e in prev_events
             if isinstance(e, dict) and e.get("how") == "modello" and e.get("kind") in KINDS and "id" in e}
    pending = []
    for ev in events:
        rule = classify_rule(ev["title"], rules)
        if rule:
            ev["kind"], ev["why"] = rule
            ev["how"] = "regola"
        elif is_doubtful(ev) and ev["id"] in cache:
            ev["kind"], ev["how"], ev["why"] = cache[ev["id"]]["kind"], "modello", str(cache[ev["id"]].get("why") or "")
        else:
            ev["kind"], ev["how"], ev["why"] = "evento", "nessuno", ""
            if is_doubtful(ev):
                pending.append(ev)
    for ev in events:
        ev["examRef"] = exam_ref(ev["title"], ev["start"]) if ev["kind"] == "studio" else None
    if not pending or ask is None:
        return
    # one request, only titles and dates
    items = [{"i": n, "title": ev["title"], "from": ev["start"], "to": ev["end"]} for n, ev in enumerate(pending)]
    try:
        answers = ask(items)
    except Exception:  # noqa: BLE001 - no model: they stay «evento»
        answers = []
    for a in answers or []:
        i = a.get("i") if isinstance(a, dict) else None
        if isinstance(i, int) and 0 <= i < len(pending) and a.get("kind") in LLM_KINDS:
            pending[i]["kind"], pending[i]["how"], pending[i]["why"] = a["kind"], "modello", str(a.get("why") or "")


def previous(out=None):
    try:
        data = json.loads(Path(out or OUT).read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except Exception:  # noqa: BLE001
        pass
    return {"calendars": [], "events": []}


def write(data, out=None):
    out = Path(out or OUT)
    out.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=out.parent, prefix=".agenda.", suffix=".json")  # 0600
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, out)
    except BaseException:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


# (calendars, subjects); a missing file raises FileNotFoundError, a broken one any other error
def load_config(path):
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(cfg, dict) or not isinstance(cfg.get("calendars"), list):
        raise ValueError("config")
    cals = []
    for c in cfg["calendars"]:
        if isinstance(c, dict) and isinstance(c.get("name"), str) and isinstance(c.get("url"), str):
            if c["name"].strip() and c["url"].strip():
                cals.append({"name": c["name"].strip(), "url": c["url"].strip()})
    if not cals:
        raise ValueError("config")
    raw = cfg.get("subjects")
    subjects = [s.strip() for s in raw if isinstance(s, str) and norm(s).strip()] if isinstance(raw, list) else []
    return cals, subjects


def default_fetch(url, timeout=30):
    if url.startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    req = urllib.request.Request(url, headers={"User-Agent": "27-OS"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def main(now=None, config=None, out=None, fetch=None, ask=None):
    now = now or dt.datetime.now()
    config = config or CONFIG
    out = out or OUT
    fetch = fetch or default_fetch
    ask = ask or ask_llm
    stamp = now.isoformat(timespec="seconds")

    data = previous(out)
    prev_events = data.get("events")
    if not isinstance(prev_events, list):
        prev_events = []

    try:
        cals, subjects = load_config(config)
    except FileNotFoundError:
        err = "config: manca ~/.config/os27/agenda.json, lancia agenda_setup.py"
    except Exception:  # noqa: BLE001
        err = "config: ~/.config/os27/agenda.json non valido, rilancia agenda_setup.py"
    else:
        err = None
    if err:
        data.update(updated=stamp, ok=False, error=err)
        data.setdefault("calendars", [])
        data.setdefault("events", [])
        write(data, out)
        print("agenda: " + err)
        return 1

    urls = [c["url"] for c in cals]
    fresh, kept, statuses, failed = [], [], [], []
    for c in cals:
        try:
            evs = parse_ics(fetch(c["url"]), c["name"], now.date())
            fresh.extend(evs)
            statuses.append({"name": c["name"], "ok": True, "error": None, "count": len(evs)})
        except Exception as e:  # noqa: BLE001 - a calendar that fails keeps its previous events
            msg = redact(fetch_error(e), urls)
            old = [ev for ev in prev_events if isinstance(ev, dict) and ev.get("cal") == c["name"]]
            kept.extend(old)
            statuses.append({"name": c["name"], "ok": False, "error": msg, "count": len(old)})
            failed.append(f"{c['name']}: {msg}")

    classify(fresh, prev_events, ask, compile_rules(subjects))

    seen, events = set(), []
    for ev in fresh + kept:
        k = (ev.get("cal"), ev.get("id"))
        if k not in seen:
            seen.add(k)
            events.append(ev)
    events.sort(key=lambda e: (str(e.get("start") or ""), str(e.get("title") or "")))

    ok = any(s["ok"] for s in statuses)
    write({"updated": stamp, "ok": ok, "error": "; ".join(failed[:3]) or None,
           "calendars": statuses, "events": events}, out)
    print(f"agenda: {len(statuses)} calendari, {len(events)} eventi, {len(failed)} errori")
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
