"""One-time consent: 27 OS may create events in your Google Calendar.

Run it in the Terminal, from the project folder:
    agenda/.venv/bin/python agenda/calendar_auth.py

It needs the JSON file of an OAuth client of type "Desktop app" from the Google Cloud console, in a project where the
Google Calendar API is enabled. If ~/.config/os27/google-client.json does not exist, the newest
~/Downloads/client_secret_*.json is moved there. The browser opens: choose the account and allow the access.
The token goes to ~/.config/os27/google-token.json (0600). Only permission asked: calendar.events.
Before the browser opens, the file and the project it belongs to are printed, and a file that points to servers other than Google's is refused.
Token and secrets are never printed.
"""
import json
import os
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gtoken import SCOPES, client_path, save_private, token_path  # noqa: E402


def check_client(path):
    """A client file can name any server: only Google's may receive the consent."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))["installed"]
        good = data["auth_uri"] in ("https://accounts.google.com/o/oauth2/auth", "https://accounts.google.com/o/oauth2/v2/auth") and data["token_uri"] in (
            "https://oauth2.googleapis.com/token", "https://accounts.google.com/o/oauth2/token")
    except (OSError, ValueError, KeyError, TypeError):
        data, good = {}, False
    if not good:
        print(f"{path} non è il file di un client OAuth di Google di tipo «App desktop»: cancellalo e scaricane uno nuovo.")
        sys.exit(1)
    print(f"Client: {path.name}, progetto Google Cloud «{data.get('project_id', 'senza nome')}».")


def ensure_client():
    client = client_path()
    if client.is_file():
        check_client(client)
        return client
    found = sorted(Path("~/Downloads").expanduser().glob("client_secret_*.json"), key=os.path.getmtime, reverse=True)
    if not found:
        print("Manca il client OAuth: in Google Cloud → Credenziali crea un «ID client OAuth» di tipo "
              "«App desktop» e scarica il JSON, poi rilancia.")
        sys.exit(1)
    check_client(found[0])
    client.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    shutil.move(str(found[0]), str(client))
    os.chmod(client, 0o600)
    print("Spostato il client in ~/.config/os27/google-client.json")
    return client


def main():
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    client = ensure_client()
    flow = InstalledAppFlow.from_client_secrets_file(str(client), SCOPES)
    creds = flow.run_local_server(
        port=0,
        open_browser=True,
        prompt="consent",
        access_type="offline",
        authorization_prompt_message="Si apre il browser: scegli l'account e consenti l'accesso al calendario.",
        success_message="Fatto: puoi chiudere questa scheda e tornare al Terminale.",
    )
    save_private(creds.to_json(), token_path())
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    # one small read is enough to try the token
    service.events().list(calendarId="primary", maxResults=1).execute()
    print("OK: 27 OS può scrivere nel calendario principale.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
