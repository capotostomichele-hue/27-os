"""Saves and checks your Garmin API key for 27 OS.

Create the key on https://connect.garmin.com/app/settings/personalApiToken (sign in, "Create Key", accept the terms,
choose how long it lasts: 30, 90, 180 days or one year). Garmin shows it only once. Then, in the Terminal, from the
project folder:

    garmin/.venv/bin/python garmin/garmin_key.py                         # paste the key (it does not appear)
    garmin/.venv/bin/python garmin/garmin_key.py --scadenza AAAA-MM-GG   # only the expiry date, the key stays
    garmin/.venv/bin/python garmin/garmin_key.py --verifica              # check the saved key

The key goes to ~/.config/os27/garmin-api-key (file 0600, folder 0700). Its expiry goes to
~/.config/os27/garmin-key.json (0600), so that the app can warn you 7 days before:
    {"set": "2030-03-04", "expires": "2031-03-04"}
A new key saved without its duration removes the old expiry. Key and token are never printed.
Environment variables (for tests): OS27_GARMIN_KEY, OS27_GARMIN_KEY_META, OS27_GARMIN_TOKEN_CACHE.
Exit code: 0 if it works, 1 if the key is missing, not valid or refused by Garmin.
"""
import argparse
import datetime as dt
import json
import os
import sys
import time
from getpass import getpass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import garmin_sync as S  # noqa: E402

DURATIONS = (30, 90, 180, 365)
FINE = "Ora premi «Aggiorna ora» in Impostazioni → Garmin"


def valid_key(key):
    """16 to 4096 printable ASCII characters, no spaces."""
    return isinstance(key, str) and 16 <= len(key) <= 4096 and all(33 <= ord(c) <= 126 for c in key)


def check(key, token_cache, fetch, now):
    """Exchanges the key for a new token. Returns (result, text): True, False (refused) or None (network)."""
    client = S.Client(key, token_cache, now, fetch, time.sleep)
    try:
        client.exchange(force=True)
    except S.KeyProblem as e:
        return False, f"Chiave rifiutata (HTTP {e.code})" if e.code else "Chiave rifiutata (risposta non valida)"
    except S.RateLimited:
        return None, "Garmin dice «troppe richieste»: non ho potuto provarla, riprova fra un'ora"
    except S.Offline as e:
        return None, f"Garmin non raggiungibile ({e.kind}): non ho potuto provarla"
    return True, "Chiave valida"


def save(path, text, prefix):
    """File 0600 in a folder 0700, also when the folder was already there."""
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    S.write_private(path, text, prefix)


def write_meta(path, today, expires):
    save(path, json.dumps({"set": today.isoformat(), "expires": expires.isoformat()}), ".garmin-key.")


def parse_date(text):
    try:
        return dt.date.fromisoformat(text.strip())
    except (AttributeError, ValueError):
        return None


def main(argv=None, getpass_fn=getpass, input_fn=input, key_file=None, key_meta=None, token_cache=None,
         fetch=None, now=None):
    ap = argparse.ArgumentParser(prog="garmin_key.py", description="Chiave API personale di Garmin per 27 OS.")
    ap.add_argument("--scadenza", metavar="AAAA-MM-GG", help="scrive solo la scadenza della chiave già salvata")
    ap.add_argument("--verifica", action="store_true", help="prova la chiave salvata")
    args = ap.parse_args(sys.argv[1:] if argv is None else argv)

    now = now or dt.datetime.now().replace(microsecond=0)
    today = now.date()
    key_file = Path(key_file or S.env_path("OS27_GARMIN_KEY", S.KEY_FILE))
    key_meta = Path(key_meta or S.env_path("OS27_GARMIN_KEY_META", S.KEY_META))
    token_cache = Path(token_cache or S.env_path("OS27_GARMIN_TOKEN_CACHE", S.TOKEN_CACHE))
    fetch = fetch or S.default_fetch

    if args.scadenza is not None:
        expires = parse_date(args.scadenza)
        if not expires:
            print("Data non valida: scrivila come AAAA-MM-GG (es. 2031-03-04).")
            return 1
        write_meta(key_meta, today, expires)
        print(f"Scadenza salvata: {expires.day}/{expires.month}/{expires.year}. La chiave non è cambiata.")
        print(FINE)
        return 0

    if args.verifica:
        key = S.read_key(key_file)
        if not key:
            print("Manca la chiave: lancia garmin_key.py senza opzioni e incollala.")
            return 1
        ok, text = check(key, token_cache, fetch, now)
        print(text)
        if ok:
            print(FINE)
        return 0 if ok is not False else 1

    key = getpass_fn("Chiave API personale di Garmin (non viene mostrata): ").strip()
    if not valid_key(key):
        print("Chiave non valida: servono da 16 a 4096 caratteri, senza spazi. Copiala di nuovo da connect.garmin.com.")
        return 1
    ok, text = check(key, token_cache, fetch, now)
    print(text)
    if ok is False:
        print("Non l'ho salvata: la chiave di prima resta com'era.")
        return 1
    try:
        save(key_file, key + "\n", ".key.")
    except OSError as e:
        print(f"Non riesco a salvare la chiave: {type(e).__name__}")
        return 1
    print("Chiave salvata in ~/.config/os27/garmin-api-key.")

    answer = input_fn("Durata della chiave in giorni (30/90/180/365, invio = salta): ").strip()
    try:
        days = int(answer) if answer else 0
    except ValueError:
        days = 0
    if days in DURATIONS:
        expires = today + dt.timedelta(days=days)
        write_meta(key_meta, today, expires)
        print(f"Scade il {expires.day}/{expires.month}/{expires.year}: l'app avvisa 7 giorni prima.")
    else:
        # the expiry of the old key does not count for the new one
        try:
            key_meta.unlink()
        except FileNotFoundError:
            pass
        except OSError as e:
            print(f"Non riesco a togliere la scadenza di prima: {type(e).__name__}")
        if answer:
            print("Durata non valida: salto. Puoi indicarla dopo con --scadenza AAAA-MM-GG.")
    print(FINE)
    return 0


if __name__ == "__main__":
    sys.exit(main())
