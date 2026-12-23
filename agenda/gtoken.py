"""Paths of the Google credentials and safe saving of private files, shared by the calendar and Gmail scripts."""
import os
import tempfile
from pathlib import Path

SCOPES = ["https://www.googleapis.com/auth/calendar.events"]


def client_path():
    return Path(os.environ.get("OS27_GOOGLE_CLIENT", "~/.config/os27/google-client.json")).expanduser()


def token_path():
    return Path(os.environ.get("OS27_GOOGLE_TOKEN", "~/.config/os27/google-token.json")).expanduser()


def save_private(text, path):
    """Atomic write of a file only the user can read (folder 0700, file 0600)."""
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tok.", suffix=".json")
    try:
        os.fchmod(fd, 0o600)  # private before the token is written
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    os.chmod(path, 0o600)
