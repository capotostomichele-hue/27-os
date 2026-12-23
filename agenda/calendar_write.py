"""Creates an event in the main Google calendar (after calendar_auth.py). The app runs it for the proposals you accept
and, if you turn it on, for the deadlines of a note.

    calendar_write.py --title T --start 2030-04-10T10:00 [--end …] [--desc D] [--dry-run]
    calendar_write.py --title T --start 2030-04-10 --all-day [--end 2030-04-11]    (last day, included)

Without --end a timed event lasts one hour. --dry-run prints the event and does not send it.
Prints one JSON line, {"ok": true, "id", "htmlLink"} or {"ok": false, "error"}; never a token.
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gtoken import SCOPES, save_private, token_path  # noqa: E402

TZ = "Europe/Rome"
AUTH_ERR = "auth: lancia agenda/calendar_auth.py"
# the secret iCal link read by agenda_sync.py has no extendedProperties: the mark also goes at the end of the description
MARK = "[creato da 27 OS]"


def load_creds():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    path = token_path()
    if not path.is_file():
        raise RuntimeError(AUTH_ERR)
    try:
        creds = Credentials.from_authorized_user_file(str(path), SCOPES)
    except Exception:  # noqa: BLE001 - broken file
        raise RuntimeError(AUTH_ERR) from None
    if not creds.valid:
        if not (creds.expired and creds.refresh_token):
            raise RuntimeError(AUTH_ERR)
        try:
            creds.refresh(Request())
        except Exception:  # noqa: BLE001 - revoked, or no network
            raise RuntimeError(AUTH_ERR) from None
        save_private(creds.to_json(), path)
    return creds


def build_body(title, start, end=None, all_day=False, description=""):
    title = str(title).strip()[:200] or "Promemoria"
    body = {"summary": title, "extendedProperties": {"private": {"os27": "1"}}}
    desc = str(description or "").strip()[:2000 - len(MARK) - 2]
    body["description"] = (desc + "\n\n" if desc else "") + MARK
    if all_day:
        s = dt.date.fromisoformat(start)
        e = dt.date.fromisoformat(end) if end else s
        if e < s:
            raise ValueError("fine prima dell'inizio")
        body["start"] = {"date": s.isoformat()}
        body["end"] = {"date": (e + dt.timedelta(days=1)).isoformat()}  # Google wants the day after the last one
    else:
        s = dt.datetime.strptime(start, "%Y-%m-%dT%H:%M")
        e = dt.datetime.strptime(end, "%Y-%m-%dT%H:%M") if end else s + dt.timedelta(minutes=60)
        if e <= s:
            raise ValueError("fine prima dell'inizio")
        body["start"] = {"dateTime": s.isoformat(timespec="seconds"), "timeZone": TZ}
        body["end"] = {"dateTime": e.isoformat(timespec="seconds"), "timeZone": TZ}
    return body


def create_event(title, start, end=None, all_day=False, description="", calendar_id="primary", service=None):
    body = build_body(title, start, end, all_day, description)
    if service is None:
        from googleapiclient.discovery import build
        service = build("calendar", "v3", credentials=load_creds(), cache_discovery=False)
    made = service.events().insert(calendarId=calendar_id, body=body).execute()
    return {"id": made.get("id"), "htmlLink": made.get("htmlLink")}


def main(argv=None):
    p = argparse.ArgumentParser(description="Crea un evento nel Google Calendar")
    p.add_argument("--title", required=True)
    p.add_argument("--start", required=True)
    p.add_argument("--end")
    p.add_argument("--all-day", action="store_true")
    p.add_argument("--desc", default="")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args(argv)
    try:
        if a.dry_run:
            out = {"ok": True, "body": build_body(a.title, a.start, a.end, a.all_day, a.desc)}
        else:
            out = {"ok": True, **create_event(a.title, a.start, a.end, a.all_day, a.desc)}
    except Exception as e:  # noqa: BLE001
        msg = str(e) if isinstance(e, (RuntimeError, ValueError)) else type(e).__name__
        print(json.dumps({"ok": False, "error": msg}, ensure_ascii=False))
        return 1
    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
