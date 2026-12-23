"""One-time consent: 27 OS may READ your Gmail.

Run it in the Terminal, from the project folder:
    agenda/.venv/bin/python agenda/gmail_auth.py [--no-browser]

Same OAuth client as the calendar (~/.config/os27/google-client.json), in a project where the Gmail API is enabled,
but a separate token, ~/.config/os27/gmail-token.json (0600): deleting that file switches the mail off without
touching the calendar, and the calendar script cannot read the mail. Removing the access from the page of the Google
account instead works on the whole project, so it also disconnects the calendar.
Only permission asked: gmail.readonly (no sending, changing or deleting).
The account must be the one of the calendar, otherwise the token is not saved. If that cannot be checked here,
gmail_sync.py checks it before it opens a message.
Exit code: 0 linked, 1 not linked, 2 consent saved but still to be checked. Token, secrets and address are never printed.
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gtoken import SCOPES as CAL_SCOPES, client_path, save_private, token_path  # noqa: E402

SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]


def gmail_token_path():
    return Path(os.environ.get("OS27_GMAIL_TOKEN", "~/.config/os27/gmail-token.json")).expanduser()


def calendar_account():
    """Address of the calendar account (the name of the main calendar), or None if it cannot be read."""
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
        creds = Credentials.from_authorized_user_file(str(token_path()), CAL_SCOPES)
        if not creds.valid:
            creds.refresh(Request())
        s = build("calendar", "v3", credentials=creds, cache_discovery=False)
        name = s.events().list(calendarId="primary", maxResults=1, fields="summary").execute().get("summary", "")
        return name.strip().lower() if "@" in name else None
    except Exception:
        return None


def almost(creds, why):
    """Good consent that could not be tried yet: it is kept (no need to ask twice) and gmail_sync.py checks it."""
    save_private(creds.to_json(), gmail_token_path())
    print(f"QUASI: consenso salvato, ma {why}. L'account si controlla alla prima lettura.")
    return 2


def main(argv=None):
    import httplib2
    from google.auth.exceptions import TransportError
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError

    argv = sys.argv[1:] if argv is None else argv
    if not client_path().is_file():
        print("Manca il client OAuth: prima serve agenda/calendar_auth.py.")
        return 1
    want = calendar_account()
    flow = InstalledAppFlow.from_client_secrets_file(str(client_path()), SCOPES)
    try:
        creds = flow.run_local_server(
            port=0,
            open_browser="--no-browser" not in argv,
            prompt="consent",
            access_type="offline",
            authorization_prompt_message="APRI {url}",
            success_message="Risposta ricevuta da 27 OS. Puoi chiudere questa scheda.",
            timeout_seconds=3600,
        )
    except Exception as e:  # cancelled or timed out: only the type of the error, never the address with the code
        print("NO: consenso non completato (" + type(e).__name__ + ").")
        return 1
    if not set(SCOPES) <= set(creds.granted_scopes or creds.scopes or []):
        print("NO: il permesso di lettura della posta non è stato dato.")
        return 1
    try:
        me = build("gmail", "v1", credentials=creds, cache_discovery=False).users().getProfile(userId="me").execute()
    except HttpError as e:
        body, status = e.content or b"", int(e.resp.status)
        if status == 403 and (b"accessNotConfigured" in body or b"SERVICE_DISABLED" in body):
            return almost(creds, "la Gmail API non è ancora abilitata nel progetto Google")
        if status == 429 or status >= 500:
            return almost(creds, f"Gmail ha risposto con l'errore {status}")
        print("NO: Gmail ha risposto con l'errore", status)
        return 1
    except (OSError, TransportError, httplib2.HttpLib2Error):
        return almost(creds, "manca la rete")
    if want and str(me.get("emailAddress", "")).lower() != want:
        print("NO: questo non è l'account del calendario. Togli il permesso a 27 OS da quell'account "
              "(myaccount.google.com/connections), poi rilancia e scegli quello giusto.")
        return 1
    save_private(creds.to_json(), gmail_token_path())
    print("OK: 27 OS può leggere la posta (sola lettura)." + ("" if want else " Account del calendario non verificato."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
