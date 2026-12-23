"""Looks for deadlines in Gmail (read only) and writes mail.json, the file the app shows.

Runs from a LaunchAgent (local.os27.posta), at login and every 30 minutes, after gmail_auth.py.
The text of the messages stays in memory. The file only gets, for each deadline found: subject, sender, date, id of the
conversation (for the link) and the deadline. The log only has counts and names of errors, never a text.

The first run reads the last 14 days, then each run starts from where the previous one stopped, at most 200 new messages
at a time. Sure deadlines come from the rules in gmail_rules.py; for the unclear ones build/gmail_judge asks the model on
this Mac (Apple Intelligence, macOS 26 or later). Without it they are kept with "check": true.

Environment variables (for tests): OS27_MAIL_OUT (output file) and OS27_MAIL_JUDGE (path of gmail_judge).

Output, ~/Library/Application Support/OS27/mail.json (0600):
{
  "ok": true, "error": null,          # auth | api | account | rete | limite | "HTTP 400" | name of an exception
  "updated": "2030-03-04T10:00:00",   # last run without errors, Europe/Rome time
  "me": "io@example.com",             # account of the links, checked against the one of the calendar
  "since": 1898841600000,             # where the next run starts (ms)
  "model": "ok",                      # ok | assente | errore | null: last answer of gmail_judge
  "items": [{"id": "a1b2c3d4e5f6", "thread": "18f0000000000001", "at": "2030-03-04T09:00", "from": "Nora",
             "addr": "nora@example.com", "subject": "Relazione", "due": "2030-03-15", "time": "18:00",   # time or null
             "kind": "consegna",      # one of gmail_rules.KINDS, or "altro"
             "check": false}]         # true = the date or the deadline should be checked by hand
}
Exit code: 0 done, 1 error (network, limit, account…), 2 the consent must be given again with gmail_auth.py.
"""
import base64
import datetime as dt
import hashlib
import json
import logging
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import warnings
from email.header import decode_header, make_header
from email.utils import parseaddr
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gmail_auth import SCOPES, calendar_account, gmail_token_path  # noqa: E402
from gmail_rules import clean, find_deadlines, html_text  # noqa: E402
from gtoken import save_private  # noqa: E402

TZ = ZoneInfo("Europe/Rome")
OUT = Path(os.environ.get("OS27_MAIL_OUT", "~/Library/Application Support/OS27/mail.json")).expanduser()
JUDGE = Path(os.environ.get("OS27_MAIL_JUDGE", str(Path(__file__).resolve().parent / "build" / "gmail_judge")))
QUERY = "-in:spam -in:trash -in:chats -in:drafts -from:me -category:promotions -category:social after:%d"
FIELDS = "id,threadId,internalDate,payload(mimeType,filename,headers,body(data,size),parts)"  # no snippet
FIRST_DAYS = 14        # first run
OVERLAP = 3600         # seconds read again at each run, so that a message that arrives late is not lost
PER_RUN, SECONDS = 200, 240
PACE, PAUSE = 90, 61   # a full message costs 60 units and Gmail allows 6000 a minute: 90 messages, then a pause
HTTP_TIMEOUT, RETRY_AFTER = 30, 20
KEEP = 100
MAX_RAW = 400000
MAIL_SECONDS = 10      # a message built to block the reader is skipped
KEYS = {"id", "thread", "at", "from", "addr", "subject", "due", "time", "kind", "check"}
WD = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
MON = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"]


class Stop(Exception):
    """An error that already has its short name: auth, api, account, rete, limite."""


def _slow(*_):
    raise TimeoutError


# short name of an error for mail.json and the log: never the message, which may contain the address requested
def why(e):
    import httplib2
    from google.auth.exceptions import RefreshError, TransportError
    from googleapiclient.errors import HttpError
    if isinstance(e, Stop):
        return str(e)
    if isinstance(e, RefreshError):
        return "rete" if getattr(e, "retryable", False) else "auth"
    if isinstance(e, HttpError):
        code, body = int(e.resp.status), (e.content or b"").lower()
        if code == 429 or (code == 403 and (b"ratelimit" in body or b"quota" in body)):
            return "limite"
        if code == 403 and (b"accessnotconfigured" in body or b"service_disabled" in body):
            return "api"
        if code in (401, 403):
            return "auth"
        return "rete" if code >= 500 else "HTTP %d" % code
    if isinstance(e, (TransportError, httplib2.HttpLib2Error, OSError)):
        return "rete"
    return type(e).__name__


def connect():
    import google_auth_httplib2
    import httplib2
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    path = gmail_token_path()
    if not path.is_file():
        raise Stop("auth")
    try:
        creds = Credentials.from_authorized_user_file(str(path), SCOPES)
    except ValueError:
        raise Stop("auth") from None
    if not creds.valid:
        if not creds.refresh_token:
            raise Stop("auth")
        creds.refresh(Request())
        save_private(creds.to_json(), path)
    return build("gmail", "v1", http=google_auth_httplib2.AuthorizedHttp(creds, http=httplib2.Http(timeout=HTTP_TIMEOUT)), cache_discovery=False)


# only the account of the calendar is read: checked once, after that it must not change
def check_account(service, data, calendar=calendar_account):
    me = str(service.users().getProfile(userId="me").execute().get("emailAddress", "")).strip().lower()
    if me and me == data.get("me"):
        return me
    if not me or calendar() != me:
        raise Stop("account")
    return me


def _decode(part):
    data = str((part.get("body") or {}).get("data") or "")
    raw = base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
    m = re.search(r"charset=\"?([\w.:-]+)", " ".join(h.get("value", "") for h in part.get("headers") or [] if str(h.get("name", "")).lower() == "content-type"), re.I)
    for cs in ("utf-8", m.group(1) if m else "cp1252"):
        try:
            return raw.decode(cs)
        except (LookupError, UnicodeDecodeError):
            continue
    return raw.decode("latin-1")


# text of a message: text/plain if there is enough of it, otherwise the HTML without tags. Attachments are not read
def body_text(payload):
    plain, rich = [], []

    def walk(p, depth):
        if depth > 10 or not isinstance(p, dict) or p.get("filename"):
            return
        t = str(p.get("mimeType") or "").lower()
        if t in ("text/plain", "text/html"):
            (plain if t == "text/plain" else rich).append(_decode(p))
        for q in p.get("parts") or []:
            walk(q, depth + 1)
    walk(payload, 0)
    a = "\n".join(plain).strip()[:MAX_RAW]
    h = html_text("\n".join(rich)).strip() if rich else ""
    return a if len(a) >= max(80, len(h) // 4) or not h else h


def _header(payload, name):
    v = next((str(h.get("value") or "") for h in payload.get("headers") or [] if str(h.get("name", "")).lower() == name), "")
    if "=?" in v:
        try:
            v = str(make_header(decode_header(v)))
        except Exception:  # noqa: BLE001 - broken header: kept as it is
            pass
    return " ".join(clean(v).split())


def _long(d):
    return "%s %d %s %d" % (WD[d.weekday()], d.day, MON[d.month - 1], d.year)


# Gmail message -> (mail, possible deadlines). mail only has what may be saved
def analyse(msg, now):
    p = msg.get("payload") or {}
    sent = dt.datetime.fromtimestamp(int(msg["internalDate"]) / 1000, TZ).replace(tzinfo=None)
    name, addr = parseaddr(_header(p, "from"))
    subject = _header(p, "subject")
    mail = {"thread": str(msg.get("threadId") or ""), "at": sent.strftime("%Y-%m-%dT%H:%M"), "from": name[:80], "addr": addr[:120], "subject": subject[:200]}
    found = [c for c in find_deadlines(subject, body_text(p), sent, (name, addr)) if c["date"] >= now.date().isoformat()]
    return mail, found


# second opinion on this Mac: the text only goes through the pipe. -> ({index: vote}, "ok" | "assente" | "errore" | None)
def judge(asks, path=None, run=subprocess.run):
    if not asks:
        return {}, None
    path = Path(path or JUDGE)
    if not os.access(path, os.X_OK):
        return {}, "assente"
    try:
        r = run([str(path)], input=json.dumps({"items": asks}, ensure_ascii=False).encode(), capture_output=True, timeout=120)
    except Exception:  # noqa: BLE001 - slow model or broken program: the rules are enough
        return {}, "errore"
    votes = {}
    for line in r.stdout.decode("utf-8", "replace").splitlines():
        try:
            o = json.loads(line)
            if isinstance(o.get("v"), str):
                votes[str(o["id"])] = o["v"]
        except Exception:  # noqa: BLE001
            continue
    return votes, "ok" if votes else "assente" if r.returncode == 3 else "errore"


def item_id(thread, kind, due):
    return hashlib.sha1(("%s|%s|%s" % (thread, kind, due)).encode()).hexdigest()[:12]


# adds the deadlines of a message to the items. Same conversation and same date = the same deadline. One deadline in the
# conversation and one in the new message, with another date = it moved (the id stays, so a «No» still counts).
# Otherwise it is one more item
def merge(items, mail, found):
    for f in found:
        same = [x for x in items if x["thread"] == mail["thread"]]
        hit = next((x for x in same if x["due"] == f["date"]), None)
        if hit:
            if f["time"] and not hit["time"]:
                hit["time"] = f["time"]
            hit["check"] = hit["check"] and f["check"]
            hit["at"] = max(hit["at"], mail["at"])
            continue
        if len(same) == 1 and len(found) == 1 and (same[0]["kind"] == f["kind"] or "altro" in (same[0]["kind"], f["kind"])):
            if mail["at"] > same[0]["at"]:
                same[0].update(due=f["date"], time=f["time"], check=f["check"], at=mail["at"])
            continue
        items.append(dict(id=item_id(mail["thread"], f["kind"], f["date"]), **mail, due=f["date"], time=f["time"], kind=f["kind"], check=f["check"]))
    return items


def list_ids(service, after):
    ids, token = [], None
    while len(ids) < 3000:
        r = service.users().messages().list(userId="me", q=QUERY % after, maxResults=500, pageToken=token, fields="messages(id),nextPageToken").execute()
        ids += [m["id"] for m in r.get("messages") or []]
        token = r.get("nextPageToken")
        if not token:
            break
    return ids[::-1]    # oldest first


# one full message. Too many requests: a pause and a second attempt
def fetch(service, i, sleep):
    for turn in (0, 1):
        try:
            return service.users().messages().get(userId="me", id=i, format="full", fields=FIELDS).execute()
        except Exception as e:  # noqa: BLE001
            if turn or why(e) != "limite":
                raise
            sleep(PAUSE)


def sync(data, service, now, calendar=calendar_account, judge_path=None, clock=time.monotonic, sleep=time.sleep):
    data["me"] = check_account(service, data, calendar)
    start = data.get("since") if isinstance(data.get("since"), int) else int((now - dt.timedelta(days=FIRST_DAYS)).timestamp() * 1000)
    t0, read, fresh, bad, mails, error, first = clock(), 0, 0, 0, [], None, start
    signal.signal(signal.SIGALRM, _slow)
    for n, i in enumerate(list_ids(service, start // 1000 - OVERLAP)):
        if fresh >= PER_RUN or clock() - t0 > SECONDS:
            break
        if n and n % PACE == 0:
            sleep(PAUSE)
        try:
            msg = fetch(service, i, sleep)
        except Exception as e:  # noqa: BLE001
            if getattr(getattr(e, "resp", None), "status", None) in (404, "404"):
                continue        # deleted in the meantime
            error = why(e)      # the network went down halfway: what was read is kept
            break
        read += 1
        fresh += int(msg["internalDate"]) > first       # messages read again do not count
        signal.alarm(MAIL_SECONDS)
        try:
            mail, found = analyse(msg, now)
            if found:
                mails.append((mail, found))
        except Exception:  # noqa: BLE001 - a broken message does not stop the others
            bad += 1
        finally:
            signal.alarm(0)
        start = max(start, int(msg["internalDate"]))
    asks, back = [], {}
    for mail, found in mails:
        for f in found:
            if not f["sure"]:
                k = str(len(asks))
                back[k] = f
                asks.append({"id": k, "subject": mail["subject"], "from": "%s <%s>" % (mail["from"], mail["addr"]), "sent": _long(dt.date.fromisoformat(mail["at"][:10])),
                             "due": _long(dt.date.fromisoformat(f["date"])), "words": f["words"], "sentence": f["seg"], "near": f["near"]})
    votes, model = judge(asks[:200], judge_path)
    for k, f in back.items():
        f["vote"] = votes.get(k)
    items = [x for x in data.get("items") or [] if isinstance(x, dict) and KEYS <= set(x) and x["due"] >= now.date().isoformat()]
    new = 0
    for mail, found in mails:
        keep = [dict(date=f["date"], time=f["time"], kind=f["kind"], check=bool(f["doubt"] or (not f["sure"] and not f.get("vote")))) for f in found if f["sure"] or f.get("vote") in (None, "si")]
        n = len(items)
        merge(items, mail, keep)
        new += len(items) - n
    items.sort(key=lambda x: (x["due"], x["time"] or "", x["id"]))
    data.update(items=items[:KEEP], since=start, model=model or data.get("model"))
    return {"read": read, "bad": bad, "new": new, "asked": len(asks), "error": error}


def previous(out):
    try:
        d = json.loads(Path(out).read_text(encoding="utf-8"))
        if isinstance(d, dict) and isinstance(d.get("items"), list):
            return d
    except Exception:  # noqa: BLE001
        pass
    return {"items": []}


def write(data, out):
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=out.parent, prefix=".mail.", suffix=".json")     # 0600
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


def main(now=None, out=None, link=connect, calendar=calendar_account, judge_path=None, sleep=time.sleep):
    logging.disable(logging.CRITICAL)      # the log only gets the line printed below
    warnings.simplefilter("ignore")
    now = now or dt.datetime.now(TZ)
    out = out or OUT
    data, r, code = previous(out), None, None
    for turn in (0, 1):
        try:
            r = sync(data, link(), now, calendar, judge_path, sleep=sleep)
            code = r["error"]
        except Exception as e:  # noqa: BLE001
            code = why(e)
        if code not in ("rete", "limite") or r or turn:
            break
        sleep(PAUSE if code == "limite" else RETRY_AFTER)      # just after waking up the Mac has no network yet
    if code is None:
        data["updated"] = now.strftime("%Y-%m-%dT%H:%M:%S")
    keys = ("ok", "error", "updated", "me", "since", "model", "items")
    data.update(ok=code is None, error=code)
    write({k: data.get(k) for k in keys}, out)
    if r:
        print("posta: %d mail lette, %d non capite, %d chieste al modello (%s), %d scadenze nuove, %d in tutto%s" % (
            r["read"], r["bad"], r["asked"], data.get("model") or "-", r["new"], len(data["items"]), ", errore " + code if code else ""))
    else:
        print("posta: errore " + str(code))
    return 0 if code is None else 2 if code == "auth" else 1


if __name__ == "__main__":
    sys.exit(main())
