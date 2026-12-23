"""Downloads your data from Garmin Connect with Garmin's personal API and writes garmin.json, the file the app shows.

Standard library only. The API key comes from connect.garmin.com and is saved by garmin_key.py in
~/.config/os27/garmin-api-key (0600; the first line that is not empty counts). It is exchanged for a token that lasts
at most 24 hours, kept in ~/.config/os27/garmin-token.json (0600) and used until one hour before it expires:
    {"fingerprint": sha256(BASE + "\\0" + key), "access_token": "…", "expires_at": <epoch seconds>}
Key, token and addresses never reach the output, the log or the screen.
Runs from a LaunchAgent, at login and every 30 minutes.

    garmin/.venv/bin/python garmin/garmin_sync.py                  # normal run
    garmin/.venv/bin/python garmin/garmin_sync.py --backfill 365   # older data, at most 365 days

Environment variables (for tests): OS27_GARMIN_OUT, OS27_GARMIN_KEY, OS27_GARMIN_TOKEN_CACHE, OS27_GARMIN_KEY_META
(paths) and OS27_GARMIN_DAYS (days asked at each run: 14, between 3 and 31).

Output, ~/Library/Application Support/OS27/garmin.json:
{
  "schema": 2, "source": "personal-api",
  "updated": "2030-03-04T10:00:00",   # last run in which sleep or days answered (local time)
  "checked": "2030-03-04T10:00:00",   # last attempt, whatever its result
  "ok": true,                          # sleep and days worked (offline or paused: the value of the run before)
  "error": null,                       # problems that block: "chiave: …", "rete: …", "limite: …", "sonno: HTTP 500",
                                       # "giorni: HTTP 503"
  "warn": null,                        # other parts that failed, at most 3: "hrv: HTTP 500; attività: timeout"
  "parts": {"sleep": "ok", "days": "ok", "hrv": "ok", "activities": "ok", "long": "skip"},
                                       # "ok", "skip" or a short error ("HTTP 500", "rete", "timeout", "json")
  "daily_at": "2030-03-04T07:00:00",  # last complete long run (VO2 max and fitness age), or null
  "backoff_until": null,              # after a 429: Garmin is not called until then
  "key_expires": "2031-03-01",        # from ~/.config/os27/garmin-key.json, or null
  "nights": {                          # key = the date of the EVENING: to bed from noon on = that day,
                                       # before noon = the day before
    "2030-03-03": {"bed": "23:00", "bed_date": "2030-03-03", "wake": "07:00", "wake_date": "2030-03-04",
                   "hours": 7.5, "score": 80,                        # score can be null
                   "deep_min": 90, "light_min": 240, "rem_min": 120, "awake_min": 30,   # minutes
                   "spo2_avg": 96.0, "sleep_hr": 55}                 # average SpO2 and heart rate during sleep
  },
  "days": {                            # key = the day (for HRV, the day you wake up)
    "2030-03-04": {"resting_hr": 60, "steps": 8000, "body_battery_max": 90, "body_battery_min": 20,
                   "stress_avg": 30,                 # negative values are dropped
                   "im_mod": 20, "im_vig": 10,       # intensity minutes of the day
                   "im_goal": 150,                   # WEEKLY goal set in Garmin
                   "bb_night": 60,                   # Body Battery gained during sleep
                   "hrv": 50, "hrv_week": 50, "hrv_low": 40, "hrv_high": 60,   # ms: night, 7-day average, range
                   "hrv_status": "balanced"}         # balanced|unbalanced|low|poor|none|invalid
  },
  "activities": [                      # newest first, one for each id, last 60 days
    {"id": "123", "date": "2030-03-04", "start": "2030-03-04 18:00", "type": "running", "min": 30.0, "km": 5.0,
     "pace_s": 360,                    # s/km, running only
     "avg_hr": 140, "max_hr": 160, "te_aer": 3.0, "te_ana": 0.5, "te_label": "TEMPO",
     "load": 80.0, "vo2max": 45.0, "im_mod": 20, "im_vig": 10,
     "zones_s": [60, 300, 900, 540, 0],                 # seconds in heart rate zones 1-5
     "sets": 20, "reps": 200, "volume_kg": 5000.0}      # strength_training only
  ],                                   # never the name, the GPS track, the owner or the laps
  "long": {
    "vo2max": [{"date": "2030-03-01", "value": 45.0}],  # running only, by date, last 730 days
    "fitness": {"date": "2030-03-04", "age": 30.0, "chrono": 35, "prev": 31.0,
                "comp": {"vig_min": {"value": 40.0, "target": 75}, "vig_days": {"value": 2.0, "target": 3},
                         "rhr": {"value": 60}}}           # no BMI; components marked "stale" are skipped
  }
}
Merge with the file of the run before: a value is replaced only by one that is not null, and a night without sleep
deletes nothing. Nights and days are kept for 400 days, activities for 60, VO2 max for 730.

Requests: sleep and days (the main parts), HRV and activities of the last days, today included; VO2 max (90 days) and
fitness age only if the last long run is more than 12 hours old. First run (no "schema" in the file):
31 days, 42 of activities, 365 of VO2 max, with 1 s between requests. --backfill N goes back N days in windows of 31
(92 for VO2 max) and stops at the first 429.
Errors: 401 on data = one new exchange and one more try; 5xx or timeout = one more try after 3 s; 429 = pause
(Retry-After, 1 h by default, 6 h at most). A part that fails keeps the data of the run before.
Exit code: 0 if it works (also in part, offline or paused), 1 if the key is missing or refused, 2 if sleep and days
both fail for a reason that is not the network.
"""
import argparse
import base64
import datetime as dt
import hashlib
import http.client
import json
import math
import os
import socket
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://personal.connectapi.garmin.com"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
SLEEP_PATH = "/sleep-service/sleep/dailySleepSummariesByDate"
DAYS_PATH = "/usersummary-service/v2/dailysummaries"
HRV_PATH = "/hrv-service/hrv/daily/{a}/{b}"
ACT_PATH = "/activitylist-service/activities/search/activities"
VO2_PATH = "/metrics-service/metrics/maxmet/daily/{a}/{b}"
FITNESS_PATH = "/fitnessage-service/fitnessage/v2/{t}"
UA = "27-OS"
TIMEOUT = 20

OUT = "~/Library/Application Support/OS27/garmin.json"
KEY_FILE = "~/.config/os27/garmin-api-key"
TOKEN_CACHE = "~/.config/os27/garmin-token.json"
KEY_META = "~/.config/os27/garmin-key.json"

REFRESH_WINDOW = 3600          # s: the saved token is used only if more than this is left
LONG_EVERY = dt.timedelta(hours=12)
KEEP_DAYS, KEEP_ACTS, KEEP_VO2 = 400, 60, 730
PAGE, MAX_PAGES = 50, 2        # Garmin fails with more than 50 for each page
FIRST_DAYS, FIRST_ACTS, FIRST_VO2 = 31, 42, 365
WIN_DAYS, WIN_VO2 = 31, 92     # longest range of one request
BACKFILL_MAX = 365
BACKOFF_DEFAULT, BACKOFF_MIN, BACKOFF_MAX = 3600, 60, 6 * 3600
RETRY_PAUSE, CALL_PAUSE = 3, 1
STRENGTH = "strength_training"
HRV_STATUSES = ("balanced", "unbalanced", "low", "poor", "none", "invalid")

ERR_KEY_MISSING = "chiave: manca la chiave API personale. Lancia garmin_key.py nel Terminale."
ERR_TOKEN_BAD = "chiave: risposta del token non valida. Rilancia garmin_key.py --verifica."


def err_key_expired(code):
    return (f"chiave: scaduta o revocata (HTTP {code}). Creane una nuova su connect.garmin.com "
            "e lancia garmin_key.py.")


def err_key_rejected(code):
    return f"chiave: rifiutata (HTTP {code})"


class Fail(Exception):
    """A request that failed, already reduced to a word: "HTTP 500", "rete", "timeout" or "json"."""

    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class KeyProblem(Exception):
    """The key is missing, expired or refused: everything stops (exit code 1)."""

    def __init__(self, msg, code=None):
        super().__init__(msg)
        self.msg, self.code = msg, code


class Offline(Exception):
    """No network at the token exchange or at the first request."""

    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class RateLimited(Exception):
    """HTTP 429: everything stops and waits for `seconds`."""

    def __init__(self, seconds):
        super().__init__(seconds)
        self.seconds = seconds


# ---------------------------------------------------------------- pure helpers

def num(x):
    """A real number (no bool, no NaN), otherwise None."""
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return None
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return x


def rnd(x, nd=None):
    x = num(x)
    if x is None:
        return None
    return round(x) if nd is None else round(x, nd)


def ymd(s):
    """A valid "YYYY-MM-DD", otherwise None."""
    if not isinstance(s, str) or len(s) < 10:
        return None
    try:
        return dt.date.fromisoformat(s[:10]).isoformat()
    except ValueError:
        return None


def dig(obj, *keys):
    for k in keys:
        if not isinstance(obj, dict):
            return None
        obj = obj.get(k)
    return obj


def compact(d):
    return {k: v for k, v in d.items() if v is not None}


def hm_local(ms):
    """The "Local" timestamps of Garmin are the local time written as if it were UTC: read them as UTC and drop the
    zone. Returns ("YYYY-MM-DD", "HH:MM")."""
    t = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).replace(tzinfo=None)
    return t.strftime("%Y-%m-%d"), t.strftime("%H:%M")


def evening_key(bed, bed_date):
    """A night belongs to the evening it starts: after midnight (before noon) it is the day before."""
    if bed >= "12:00":
        return bed_date
    return (dt.date.fromisoformat(bed_date) - dt.timedelta(days=1)).isoformat()


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def map_night(row):
    """A row of dailySleepSummariesByDate -> (evening, night), or None (a night without sleep is skipped)."""
    if not isinstance(row, dict):
        return None
    start, end = row.get("sleepStartTimestampLocal"), row.get("sleepEndTimestampLocal")
    if not _is_int(start) or not _is_int(end):
        return None
    try:
        bed_date, bed = hm_local(start)
        wake_date, wake = hm_local(end)
    except (ValueError, OverflowError, OSError):
        return None  # impossible time: only this night is skipped
    secs = num(row.get("sleepTimeSeconds")) or (end - start) / 1000
    night = {"bed": bed, "bed_date": bed_date, "wake": wake, "wake_date": wake_date,
             "hours": round(secs / 3600, 1), "score": rnd(dig(row, "sleepScores", "overall", "value"))}
    for key, src in (("deep_min", "deepSleepSeconds"), ("light_min", "lightSleepSeconds"),
                     ("rem_min", "remSleepSeconds"), ("awake_min", "awakeSleepSeconds")):
        v = num(row.get(src))
        if v is not None:
            night[key] = round(v / 60)
    spo2 = rnd(row.get("averageSpO2Value"), 1)
    if spo2 is not None:
        night["spo2_avg"] = spo2
    hr = rnd(row.get("avgHeartRate"))
    if hr is not None:
        night["sleep_hr"] = hr
    return evening_key(bed, bed_date), night


def map_day(row):
    """A row of v2/dailysummaries -> (day, values that are not null) or None."""
    if not isinstance(row, dict):
        return None
    day = ymd(row.get("calendarDate"))
    if not day:
        return None
    stress = num(dig(row, "stress", "avgLevel"))
    bb_night = None
    events = dig(row, "bodyBattery", "activityEvents")
    if isinstance(events, list):
        for ev in events:
            if isinstance(ev, dict) and ev.get("eventType") == "SLEEP":
                bb_night = num(ev.get("bodyBatteryImpact"))
                break
    out = compact({
        "resting_hr": num(dig(row, "heartRate", "restingValue")),
        "steps": num(dig(row, "movement", "steps", "value")),
        "body_battery_max": num(dig(row, "bodyBattery", "maxValue")),
        "body_battery_min": num(dig(row, "bodyBattery", "minValue")),
        "stress_avg": stress if stress is not None and stress >= 0 else None,
        "im_mod": num(dig(row, "intensityMinutes", "moderate")),
        "im_vig": num(dig(row, "intensityMinutes", "vigorous")),
        "im_goal": num(dig(row, "intensityMinutes", "goal")),
        "bb_night": bb_night,
    })
    return day, out


def map_hrv(row):
    """An entry of hrvSummaries -> (day you wake up, values that are not null) or None."""
    if not isinstance(row, dict):
        return None
    day = ymd(row.get("calendarDate"))
    if not day:
        return None
    status = row.get("status")
    status = status.lower() if isinstance(status, str) and status.lower() in HRV_STATUSES else None
    return day, compact({
        "hrv": num(row.get("lastNightAvg")),
        "hrv_week": num(row.get("weeklyAvg")),
        "hrv_low": num(dig(row, "baseline", "balancedLow")),
        "hrv_high": num(dig(row, "baseline", "balancedUpper")),
        "hrv_status": status,
    })


def map_activity(a):
    """An activity of activities/search -> a short dict or None. Name, GPS and owner are not kept."""
    if not isinstance(a, dict):
        return None
    aid = a.get("activityId")
    if not _is_int(aid) and not (isinstance(aid, str) and aid.strip()):
        return None
    when = a.get("startTimeLocal")
    date = ymd(when)
    if not date:
        return None
    # "YYYY-MM-DD HH:MM", as web/logic.js (cleanGarminAct) reads it
    start = when[:16].replace("T", " ") if len(when) >= 16 and when[13:14] == ":" else None
    kind = dig(a, "activityType", "typeKey")
    kind = kind if isinstance(kind, str) and kind else "other"
    run = "running" in kind
    dur, dist, speed = num(a.get("duration")), num(a.get("distance")), num(a.get("averageSpeed"))
    zones = [num(a.get(f"hrTimeInZone_{i}")) for i in range(1, 6)]
    label = a.get("trainingEffectLabel")
    out = {
        "id": str(aid), "date": date, "start": start, "type": kind,
        "min": round(dur / 60, 1) if dur is not None else None,
        "km": round(dist / 1000, 2) if dist is not None and dist > 0 else None,
        "pace_s": round(1000 / speed) if run and speed is not None and speed > 0 else None,
        "avg_hr": rnd(a.get("averageHR")), "max_hr": rnd(a.get("maxHR")),
        "te_aer": rnd(a.get("aerobicTrainingEffect"), 1), "te_ana": rnd(a.get("anaerobicTrainingEffect"), 1),
        "te_label": label if isinstance(label, str) and label else None,
        "load": rnd(a.get("activityTrainingLoad"), 1),
        "vo2max": num(a.get("vO2MaxValue")),
        "im_mod": num(a.get("moderateIntensityMinutes")), "im_vig": num(a.get("vigorousIntensityMinutes")),
        "zones_s": None if all(z is None for z in zones) else [int(round(z or 0)) for z in zones],
    }
    if kind == STRENGTH:
        out["sets"] = num(a.get("totalSets"))
        out["reps"] = num(a.get("totalReps"))
        sets = a.get("summarizedExerciseSets")
        if isinstance(sets, list):
            grams = sum(num(s.get("volume")) or 0 for s in sets if isinstance(s, dict))
            if grams > 0:
                out["volume_kg"] = round(grams / 1000, 1)  # Garmin gives grams × reps
    return compact(out)


def map_vo2(rows):
    """maxmet/daily -> [{date, value}], running only, by date."""
    out = {}
    for r in rows if isinstance(rows, list) else []:
        g = dig(r, "generic")
        if not isinstance(g, dict) or g.get("sport") != "RUNNING":
            continue
        day = ymd(g.get("calendarDate"))
        value = num(g.get("vo2MaxPreciseValue"))
        if value is None:
            value = num(g.get("vo2MaxValue"))
        if day and value is not None:
            out[day] = value
    return [{"date": d, "value": out[d]} for d in sorted(out)]


def map_fitness(obj):
    """fitnessage/v2 (one object) -> {date, age, chrono, prev, comp} or None. No BMI."""
    if not isinstance(obj, dict) or num(obj.get("fitnessAge")) is None:
        return None
    comps = obj.get("components") if isinstance(obj.get("components"), dict) else {}
    comp = {}
    for key, src, with_target in (("vig_min", "vigorousMinutesAvg", True), ("vig_days", "vigorousDaysAvg", True),
                                  ("rhr", "rhr", False)):
        c = comps.get(src)
        if not isinstance(c, dict) or c.get("stale") is True or num(c.get("value")) is None:
            continue
        comp[key] = {"value": num(c["value"])}
        if with_target:
            comp[key]["target"] = num(c.get("targetValue"))
    return {"date": ymd(obj.get("lastUpdated")), "age": rnd(obj.get("fitnessAge"), 1),
            "chrono": num(obj.get("chronologicalAge")), "prev": rnd(obj.get("previousFitnessAge"), 1),
            "comp": comp}


def jwt_claims(token):
    """The claims of the JWT (the signature is not checked), or {}."""
    try:
        payload = token.split(".")[1]
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data if isinstance(data, dict) else {}
    except Exception:  # noqa: BLE001 - not a JWT: no claims
        return {}


def merge(store, rows):
    """Merges {day: {name: value}} into store: a value is replaced only by one that is not null."""
    for key, new in rows.items():
        old = store.get(key)
        if not isinstance(old, dict):
            old = store[key] = {}
        for k, v in new.items():
            if v is not None or k not in old:
                old[k] = v
    return store


def merge_window(old, new, a, b):
    """Lists by date: the new items count inside the window [a, b], the old ones stay outside it."""
    kept = [x for x in old if isinstance(x, dict) and not (a <= str(x.get("date") or "") <= b)]
    return list(new) + kept


def merge_activities(old, new, a, b):
    """Activities: the window is replaced, one for each id, newest first."""
    out, seen = [], set()
    for x in merge_window(old, new, a, b):
        if x.get("id") not in seen:
            seen.add(x.get("id"))
            out.append(x)
    out.sort(key=lambda x: (str(x.get("date") or ""), str(x.get("start") or "")), reverse=True)
    return out


def merge_vo2(old, new, a, b):
    """VO2 max: the window is replaced, one value for each day, by date."""
    out = {}
    for x in reversed(merge_window(old, new, a, b)):
        if ymd(x.get("date")) and num(x.get("value")) is not None:
            out[x["date"]] = x["value"]
    return [{"date": d, "value": out[d]} for d in sorted(out)]


def prune(data, today):
    """Removes nights and days older than 400 days, activities older than 60, VO2 max older than 730."""
    def cut(days):
        return (today - dt.timedelta(days=days)).isoformat()
    for name in ("nights", "days"):
        if isinstance(data.get(name), dict):
            data[name] = {k: v for k, v in data[name].items() if str(k) >= cut(KEEP_DAYS)}
    if isinstance(data.get("activities"), list):
        data["activities"] = [x for x in data["activities"]
                              if isinstance(x, dict) and str(x.get("date") or "") >= cut(KEEP_ACTS)]
    long = data.get("long")
    if isinstance(long, dict) and isinstance(long.get("vo2max"), list):
        long["vo2max"] = [x for x in long["vo2max"] if isinstance(x, dict) and str(x.get("date") or "") >= cut(KEEP_VO2)]
    return data


def fetch_error(e):
    """Only "HTTP <n>", "rete", "timeout" or "json": never str(e), which can quote addresses or headers."""
    if isinstance(e, Fail):
        return e.kind
    if isinstance(e, urllib.error.HTTPError) and isinstance(e.code, int):
        return f"HTTP {e.code}"
    if isinstance(e, (TimeoutError, socket.timeout)):
        return "timeout"
    if isinstance(e, urllib.error.URLError):
        return "timeout" if isinstance(e.reason, (TimeoutError, socket.timeout)) else "rete"
    if isinstance(e, (OSError, http.client.HTTPException)):
        return "rete"
    return "json"


def windows(today, n, size):
    """Ranges (from, to), both included, that cover the last n days: newest first, at most size days each."""
    out, end, left = [], today, n
    while left > 0:
        span = min(size, left)
        out.append(((end - dt.timedelta(days=span - 1)).isoformat(), end.isoformat()))
        end -= dt.timedelta(days=span)
        left -= span
    return out


def retry_after(headers):
    v = (headers or {}).get("retry-after")
    try:
        secs = int(str(v).strip())
    except (TypeError, ValueError):
        secs = BACKOFF_DEFAULT
    return max(BACKOFF_MIN, min(secs, BACKOFF_MAX))


def parse_stamp(s):
    """Date and time from the file. With a time zone they become local time without it, so that comparing them with
    `now` never raises."""
    try:
        t = dt.datetime.fromisoformat(str(s))
        return t.astimezone().replace(tzinfo=None) if t.tzinfo else t
    except (TypeError, ValueError, OverflowError, OSError):
        return None


# ---------------------------------------------------------------- files

def previous(out):
    try:
        data = json.loads(Path(out).read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except Exception:  # noqa: BLE001 - missing or broken file: start from scratch
        pass
    return {}


def write_private(path, text, prefix):
    """Atomic write: a temporary file in the same folder, then os.replace. The file is 0600."""
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=prefix, suffix=".json")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


def write(data, out):
    write_private(out, json.dumps(data, ensure_ascii=False, indent=1), ".garmin.")


def read_key(path):
    try:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if line.strip():
                return line.strip()
    except (OSError, UnicodeDecodeError):
        pass
    return None


def fingerprint(key):
    return hashlib.sha256(f"{BASE}\0{key}".encode()).hexdigest()


def read_cache(path, fp):
    try:
        cache = json.loads(Path(path).read_text(encoding="utf-8"))
        if cache["fingerprint"] != fp or not isinstance(cache["access_token"], str):
            return None
        return {"access_token": cache["access_token"], "expires_at": float(cache["expires_at"])}
    except Exception:  # noqa: BLE001 - no usable token: a new exchange
        return None


def write_cache(path, fp, token, expires_at):
    """Saves the token: file 0600 in a folder 0700, also when the folder was already there."""
    try:
        path = Path(path)
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        os.chmod(path.parent, 0o700)
        write_private(path, json.dumps({"fingerprint": fp, "access_token": token, "expires_at": expires_at}),
                      ".token.")
    except OSError:
        pass  # the next run asks for a new token


def key_expires(meta_path, token):
    """Expiry of the key, from the file of garmin_key.py. Without it, a token that lasts less than 23 h ends with the
    key: the day of exp is the expiry."""
    try:
        meta = json.loads(Path(meta_path).read_text(encoding="utf-8"))
        if isinstance(meta, dict) and ymd(meta.get("expires")):
            return ymd(meta["expires"])
    except Exception:  # noqa: BLE001
        pass
    claims = jwt_claims(token) if token else {}
    exp, iat = num(claims.get("exp")), num(claims.get("iat"))
    if exp is not None and iat is not None and exp - iat < 23 * 3600:
        return dt.datetime.fromtimestamp(exp).date().isoformat()
    return None


# ---------------------------------------------------------------- network

def default_fetch(method, url, headers, body):
    """(status, headers, body). HTTP errors are returned as a status; network errors and timeouts raise."""
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, dict(r.headers.items()), r.read()
    except urllib.error.HTTPError as e:
        try:
            data = e.read()
        except Exception:  # noqa: BLE001
            data = b""
        return e.code, dict((e.headers or {}).items()), data


class Client:
    def __init__(self, key, cache, now, fetch, sleep, pause=False):
        self.key, self.cache, self.now = key, cache, now
        self.fetch, self.sleep, self.pause = fetch, sleep, pause
        self.token = None
        self.calls = 0
        self.answered = False   # true once a request for data gets an answer: after that it is not "offline"
        self.reexchanged = False

    def _send(self, method, url, headers, body):
        if self.pause and self.calls:
            self.sleep(CALL_PAUSE)
        self.calls += 1
        status, hdrs, data = self.fetch(method, url, dict(headers, **{"User-Agent": UA}), body)
        return status, {str(k).lower(): v for k, v in (hdrs or {}).items()}, data or b""

    def exchange(self, force=False):
        fp = fingerprint(self.key)
        if not force:
            cached = read_cache(self.cache, fp)
            if cached and cached["expires_at"] - self.now.timestamp() > REFRESH_WINDOW:
                self.token = cached["access_token"]
                return
        headers = {"Authorization": "ApiKey " + self.key, "Accept": "*/*"}
        for attempt in (0, 1):
            try:
                status, hdrs, data = self._send("POST", BASE + TOKEN_PATH, headers, b"")
            except Exception as e:  # noqa: BLE001
                raise Offline(fetch_error(e)) from None
            if status >= 500 and attempt == 0:
                self.sleep(RETRY_PAUSE)
                continue
            break
        if status == 200:
            token = data.decode("utf-8", "replace").strip()
            exp = num(jwt_claims(token).get("exp"))
            if not token or exp is None:
                raise KeyProblem(ERR_TOKEN_BAD)
            self.token = token
            write_cache(self.cache, fp, token, float(exp))
            return
        if status == 429:
            raise RateLimited(retry_after(hdrs))
        if status in (401, 403):
            raise KeyProblem(err_key_expired(status), status)
        if status >= 500:
            raise Offline(f"HTTP {status}")
        raise KeyProblem(err_key_rejected(status), status)

    def get(self, path, query=None):
        url = BASE + path + ("?" + urllib.parse.urlencode(query) if query else "")
        retried = False
        while True:
            headers = {"Authorization": "Bearer " + (self.token or ""), "Accept": "application/json"}
            try:
                status, hdrs, data = self._send("GET", url, headers, None)
            except Exception as e:  # noqa: BLE001
                kind = fetch_error(e)
                if kind == "timeout" and not retried:
                    retried = True
                    self.sleep(RETRY_PAUSE)
                    continue
                raise Fail(kind) from None
            self.answered = True
            if status == 401:
                if self.reexchanged:
                    raise KeyProblem(err_key_expired(401), 401)
                self.reexchanged = True
                self.exchange(force=True)
                continue
            if status == 429:
                raise RateLimited(retry_after(hdrs))
            if status == 204 or (200 <= status < 300 and not data.strip()):
                return None
            if 200 <= status < 300:
                try:
                    return json.loads(data.decode("utf-8"))
                except ValueError:
                    raise Fail("json") from None
            if status >= 500 and not retried:
                retried = True
                self.sleep(RETRY_PAUSE)
                continue
            raise Fail(f"HTTP {status}")


# ---------------------------------------------------------------- run

def plan(prev, today, now, days, backfill):
    """What to ask in this run: windows for sleep/days/HRV, activities and VO2 max; long run or not."""
    if backfill:
        return {"core": windows(today, backfill, WIN_DAYS),
                # activities older than KEEP_ACTS would be removed at once
                "acts": windows(today, min(backfill, KEEP_ACTS), WIN_DAYS),
                "vo2": windows(today, max(backfill, 90), WIN_VO2), "long": True, "pause": True}
    if "schema" not in prev:
        return {"core": windows(today, FIRST_DAYS, WIN_DAYS), "acts": windows(today, FIRST_ACTS, FIRST_ACTS),
                "vo2": windows(today, FIRST_VO2, WIN_VO2), "long": True, "pause": True}
    last = parse_stamp(prev.get("daily_at"))
    return {"core": windows(today, days, days), "acts": windows(today, 14, 14), "vo2": windows(today, 90, 90),
            "long": last is None or now - last > LONG_EVERY, "pause": False}


def env_path(name, default):
    return Path(os.environ.get(name) or default).expanduser()


def env_days():
    try:
        n = int(os.environ.get("OS27_GARMIN_DAYS", "14"))
    except ValueError:
        n = 14
    return max(3, min(31, n))


def hhmm(stamp):
    return stamp.strftime("%H:%M")


def main(now=None, out=None, key_file=None, token_cache=None, key_meta=None, fetch=None, sleep=None, argv=None):
    ap = argparse.ArgumentParser(prog="garmin_sync.py", description="Sincronizza Garmin per 27 OS.")
    ap.add_argument("--backfill", type=int, metavar="N", help="recupera N giorni (al massimo 365)")
    args = ap.parse_args(sys.argv[1:] if argv is None else argv)
    backfill = max(1, min(BACKFILL_MAX, args.backfill)) if args.backfill else 0

    now = now or dt.datetime.now().replace(microsecond=0)
    out = Path(out or env_path("OS27_GARMIN_OUT", OUT))
    key_file = Path(key_file or env_path("OS27_GARMIN_KEY", KEY_FILE))
    token_cache = Path(token_cache or env_path("OS27_GARMIN_TOKEN_CACHE", TOKEN_CACHE))
    key_meta = Path(key_meta or env_path("OS27_GARMIN_KEY_META", KEY_META))
    fetch = fetch or default_fetch
    sleep = sleep or time.sleep
    stamp = now.isoformat(timespec="seconds")
    today = now.date()

    prev = previous(out)
    data = dict(prev)
    data["checked"] = stamp
    for k, v in (("updated", None), ("ok", False), ("error", None), ("warn", None), ("daily_at", None),
                 ("backoff_until", None), ("key_expires", None)):
        data.setdefault(k, v)
    if not isinstance(data.get("nights"), dict):
        data["nights"] = {}
    if not isinstance(data.get("days"), dict):
        data["days"] = {}
    if not isinstance(data.get("activities"), list):
        data["activities"] = []
    if not isinstance(data.get("long"), dict):
        data["long"] = {}
    data["long"].setdefault("vo2max", [])
    data["long"].setdefault("fitness", None)
    if not isinstance(data["long"]["vo2max"], list):
        data["long"]["vo2max"] = []

    # pause after a 429: Garmin is not called
    until = parse_stamp(prev.get("backoff_until"))
    if until and now < until:
        write(data, out)
        print(f"garmin: pausa fino alle {hhmm(until)}")
        return 0

    key = read_key(key_file)
    if not key:
        data.update(ok=False, error=ERR_KEY_MISSING)
        write(prune(data, today), out)
        print("garmin: " + ERR_KEY_MISSING)
        return 1

    p = plan(prev, today, now, env_days(), backfill)
    client = Client(key, token_cache, now, fetch, sleep, pause=p["pause"])
    parts = {"sleep": "skip", "days": "skip", "hrv": "skip", "activities": "skip", "long": "skip"}
    counts = {"nights": 0, "days": 0, "acts": 0}
    outcome, message, wait = "done", None, None

    def each(windows_, get, first=False):
        """Asks each window; stops at the first one that fails and returns the error (or None)."""
        for a, b in windows_:
            try:
                get(a, b)
            except Fail as f:
                if first and not client.answered and f.kind in ("rete", "timeout"):
                    raise Offline(f.kind) from None
                return f.kind
            except (TypeError, ValueError, OverflowError, OSError, AttributeError, KeyError):
                return "json"   # unexpected reply: this part is skipped, the others go on
        return None

    def get_sleep(a, b):
        js = client.get(SLEEP_PATH, {"startDate": a, "endDate": b})
        if js is not None and not isinstance(js, list):
            raise Fail("json")
        rows = dict(r for r in map(map_night, js or []) if r)
        merge(data["nights"], rows)
        counts["nights"] += len(rows)

    def get_days(a, b):
        js = client.get(DAYS_PATH, {"startDate": a, "endDate": b})
        if js is not None and not isinstance(js, dict):
            raise Fail("json")
        rows_in = (js or {}).get("data") or []
        if not isinstance(rows_in, list):
            raise Fail("json")
        rows = dict(r for r in map(map_day, rows_in) if r)
        merge(data["days"], rows)
        counts["days"] += len(rows)

    def get_hrv(a, b):
        js = client.get(HRV_PATH.format(a=a, b=b))  # 204 or an empty body = no data, not an error
        if js is not None and not isinstance(js, dict):
            raise Fail("json")
        rows_in = (js or {}).get("hrvSummaries") or []
        if not isinstance(rows_in, list):
            raise Fail("json")
        rows = dict(r for r in map(map_hrv, rows_in) if r)
        merge(data["days"], rows)

    def get_acts(a, b):
        got, start = [], 0
        for _ in range(MAX_PAGES):
            js = client.get(ACT_PATH, {"start": start, "limit": PAGE, "startDate": a, "endDate": b})
            if js is not None and not isinstance(js, list):
                raise Fail("json")
            page = js or []
            got.extend(page)
            if len(page) < PAGE:
                break
            start += PAGE
        acts = [x for x in map(map_activity, got) if x]
        data["activities"] = merge_activities(data["activities"], acts, a, b)
        counts["acts"] += len(acts)

    def get_vo2(a, b):
        js = client.get(VO2_PATH.format(a=a, b=b), {"sport": "RUNNING"})
        if js is not None and not isinstance(js, list):
            raise Fail("json")
        data["long"]["vo2max"] = merge_vo2(data["long"]["vo2max"], map_vo2(js or []), a, b)

    def get_fitness(a, b):
        fit = map_fitness(client.get(FITNESS_PATH.format(t=b)))
        if fit is not None:
            data["long"]["fitness"] = fit

    try:
        client.exchange()
        for name, wins, get in (("sleep", p["core"], get_sleep), ("days", p["core"], get_days),
                                ("hrv", p["core"], get_hrv), ("activities", p["acts"], get_acts)):
            err = each(wins, get, first=(name == "sleep"))
            parts[name] = err or "ok"
        if p["long"]:
            e1 = each(p["vo2"], get_vo2)
            e2 = each([(today.isoformat(), today.isoformat())], get_fitness)
            parts["long"] = e1 or e2 or "ok"
            if not e1 and not e2:
                data["daily_at"] = stamp
    except Offline as e:
        outcome = "offline"
        message = "rete: timeout" if e.kind == "timeout" else (
            "rete: nessuna connessione" if e.kind == "rete" else f"rete: Garmin non risponde ({e.kind})")
    except KeyProblem as e:
        outcome, message = "key", e.msg
    except RateLimited as e:
        outcome = "limit"
        wait = now + dt.timedelta(seconds=e.seconds)
        message = f"limite: troppe richieste, riprovo dopo le {hhmm(wait)}"

    labels = {"hrv": "hrv", "activities": "attività", "long": "lunghi"}
    warns = [f"{labels[k]}: {parts[k]}" for k in ("hrv", "activities", "long") if parts[k] not in ("ok", "skip")]
    core_names = {"sleep": "sonno", "days": "giorni"}
    core_errs = [f"{core_names[k]}: {parts[k]}" for k in ("sleep", "days") if parts[k] not in ("ok", "skip")]

    data["warn"] = "; ".join(warns[:3]) or None
    data["parts"] = parts
    # with a token, the expiry only comes from the file of garmin_key.py or from the token, so the date of an old key
    # does not stay; without one (offline before the exchange) the date of the run before is kept
    expires = key_expires(key_meta, client.token)
    data["key_expires"] = expires if expires or client.token else data.get("key_expires")
    code = 0
    if outcome == "offline":
        data["error"] = message          # ok, updated and the data stay as they were
    elif outcome == "key":
        data.update(ok=False, error=message)
        code = 1
    elif outcome == "limit":
        data.update(error=message, backoff_until=wait.isoformat(timespec="seconds"))
        if "schema" in prev:   # without it the first run starts again after the pause
            data.update(schema=2, source="personal-api")
    else:
        data.update(schema=2, source="personal-api", ok=not core_errs, error="; ".join(core_errs) or None,
                    backoff_until=None)
        if parts["sleep"] == "ok" or parts["days"] == "ok":
            data["updated"] = stamp
        if len(core_errs) == 2 and not all(parts[k] in ("rete", "timeout") for k in ("sleep", "days")):
            code = 2
    write(prune(data, today), out)

    if outcome in ("offline", "key", "limit"):
        print(f"garmin: {message} ({client.calls} chiamate)")
        return code
    hrv = parts["hrv"] if parts["hrv"] != "ok" else "ok"
    long = {"ok": "ok", "skip": "saltati"}.get(parts["long"], parts["long"])
    line = (f"garmin: {counts['nights']} notti, {counts['days']} giorni, {counts['acts']} attività, "
            f"hrv {hrv}, lunghi {long}, {client.calls} chiamate")
    if data["error"]:
        line += " · " + data["error"]
    print(line)
    return code


if __name__ == "__main__":
    sys.exit(main())
