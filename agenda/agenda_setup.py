"""Links a Google calendar to the agenda of 27 OS. Run it in the Terminal, from the project folder:

    agenda/.venv/bin/python agenda/agenda_setup.py                              # add a calendar
    agenda/.venv/bin/python agenda/agenda_setup.py --materie "analisi 1, fisica"  # your courses (optional)

It asks for a name and for the secret iCal link (Google Calendar on the web → Settings → the calendar → Integrate
calendar → "Secret address in iCal format"). The link is read with getpass, so it does not appear on screen, and it is
never printed. Run it again to add another calendar; the same name replaces the old link.
An event that names one of the courses is shown as a study block.
Saves ~/.config/os27/agenda.json (folder 0700, file 0600), which agenda_sync.py reads.
"""
import argparse
import json
import os
import sys
import tempfile
from getpass import getpass
from pathlib import Path

CONFIG = Path(os.environ.get("OS27_AGENDA_CONFIG", "~/.config/os27/agenda.json")).expanduser()


def load(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("calendars"), list):
            data["calendars"] = [c for c in data["calendars"] if isinstance(c, dict)]
            return data
    except Exception:  # noqa: BLE001 - missing or broken file: start from scratch
        pass
    return {"calendars": []}


def save(cfg, path):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".agenda.", suffix=".json")
    try:
        os.fchmod(fd, 0o600)  # private before the link is written
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=1, ensure_ascii=False)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    os.chmod(path, 0o600)


# same name (upper or lower case) = replaced
def add_calendar(cfg, name, url):
    for i, cal in enumerate(cfg["calendars"]):
        if str(cal.get("name", "")).lower() == name.lower():
            cfg["calendars"][i] = {"name": name, "url": url}
            return True
    cfg["calendars"].append({"name": name, "url": url})
    return False


def valid_url(url):
    # no spaces or control characters (a link pasted in pieces): they would end up in the error messages
    return (url.startswith("https://") or url.startswith("webcal://")) and not any(
        c.isspace() or ord(c) < 32 or ord(c) == 127 for c in url)


def try_save(cfg, path):
    try:
        save(cfg, path)
    except OSError as e:
        print(f"Non riesco a salvare la configurazione: {type(e).__name__}")
        return False
    return True


def main(input_fn=input, getpass_fn=getpass, path=None, argv=None) -> int:
    ap = argparse.ArgumentParser(prog="agenda_setup.py", description="Collega un calendario Google a 27 OS.")
    ap.add_argument("--materie", metavar="ELENCO", help="le tue materie, separate da virgole (vuoto = nessuna)")
    args = ap.parse_args(sys.argv[1:] if argv is None else argv)
    path = Path(path or CONFIG)

    if args.materie is not None:
        cfg = load(path)
        cfg["subjects"] = [s.strip() for s in args.materie.split(",") if s.strip()]
        if not try_save(cfg, path):
            return 1
        print("OK: materie salvate: " + (", ".join(cfg["subjects"]) or "nessuna"))
        return 0

    name = input_fn("Nome del calendario (es. Personale): ").strip() or "Personale"
    url = getpass_fn("Link iCal segreto (non viene mostrato): ").strip()
    if not valid_url(url):
        print("Link non valido: deve iniziare con https:// (copialo da Google Calendar).")
        return 1
    cfg = load(path)
    replaced = add_calendar(cfg, name, url)
    if not try_save(cfg, path):
        return 1
    print(f"OK: calendario «{name}» {'aggiornato' if replaced else 'aggiunto'}. Calendari: "
          + ", ".join(str(c.get("name", "")) for c in cfg["calendars"]))
    print("La sincronizzazione parte dall'app (Impostazioni → Agenda e memoria).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
