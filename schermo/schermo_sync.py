"""Screen time of the Mac and of the iPhone: reads the usage records that macOS keeps on this Mac and writes
schermo.json, the file the app shows. Standard library only, no network, the records are only read.

What it reads (Apple does not document these formats; checked on macOS 27):
- Mac: ~/Library/Application Support/Knowledge/knowledgeC.db, streams /app/usage (one row for each use of an app)
  and /app/webUsage (the sites opened in a browser)
- iPhone: ~/Library/Biome/streams/restricted/App.InFocus/remote/<device>/, SEGB v2 files that arrive through iCloud
  from the devices with the same Apple account; ~/Library/Biome/sync/sync.db says which of them are iPhones
Permission: macOS shows these files only to a program with Full Disk Access. installa.sh compiles a small program with
this script inside, so the permission goes to that program and not to Python or to the Terminal.

Environment variable (for tests): OS27_SCHERMO_OUT, the path of the output.

Output, ~/Library/Application Support/OS27/schermo.json:
{
  "updated": "2030-03-04T10:10:00", "ok": true, "error": null,
  "devices": {"mac": {"ok": true, "error": null, "last": "2030-03-04T10:09:00"}, "iphone": {…}},
  "days": {"2030-03-03": {"iphone": {"total": 7200,                       # seconds
                                     "complete": true,                    # there is data after midnight too
                                     "apps": {"com.apple.mobilesafari": 3600}},
                          "mac": {…},
                          "insieme": {"total": 9000, "complete": true}}}   # minutes used on both count once
}
Time spent in a browser of the Mac on one of SITES leaves the browser and becomes the app «sito:YouTube». Nothing is
saved about any other site, not even its name.
macOS deletes these records after about 4 weeks: the days already saved stay, and for each day the highest total wins (a
day half deleted by the system does not replace the whole one).
Exit code: 0 if at least one device works, 2 if they all fail.
"""
import datetime as dt
import json
import os
import sqlite3
import struct
import sys
import tempfile
import zoneinfo
from pathlib import Path

OUT = Path(os.environ.get("OS27_SCHERMO_OUT", "~/Library/Application Support/OS27/schermo.json")).expanduser()
KNOWLEDGE = Path("~/Library/Application Support/Knowledge/knowledgeC.db").expanduser()
BIOME = Path("~/Library/Biome").expanduser()
TZ = zoneinfo.ZoneInfo("Europe/Rome")
APPLE_EPOCH = 978307200  # 1 January 2001 in Unix seconds
PLATFORM_IPHONE = 2
# not usage: Home Screen, lock screen, screen saver and phone calls (the screen can be off meanwhile)
IGNORE = ("com.apple.SpringBoard", "com.apple.springboard", "com.apple.loginwindow", "com.apple.ScreenSaver",
          "com.apple.SleepLockScreen", "com.apple.InCallService")

# sites counted on their own, subdomains included: no other site name reaches the output
SITES = {"youtube.com": "YouTube", "reddit.com": "Reddit", "instagram.com": "Instagram", "tiktok.com": "TikTok",
         "facebook.com": "Facebook", "x.com": "X", "twitter.com": "X", "netflix.com": "Netflix", "twitch.tv": "Twitch",
         "primevideo.com": "Prime Video", "linkedin.com": "LinkedIn"}


def site_name(domain):
    parts = (domain or "").lower().split(".")
    return SITES.get(".".join(parts[-2:]))


def ignored(app):
    return not app or app.startswith(IGNORE)


def _varint(buf, i):
    value = shift = 0
    while True:
        b = buf[i]
        i += 1
        value |= (b & 0x7F) << shift
        if not b & 0x80:
            return value, i
        shift += 7


# protobuf without a schema: {field number: last value}
def parse_fields(buf):
    out, i = {}, 0
    while i < len(buf):
        tag, i = _varint(buf, i)
        num, wire = tag >> 3, tag & 7
        if wire == 0:
            out[num], i = _varint(buf, i)
        elif wire == 1:
            out[num] = struct.unpack_from("<d", buf, i)[0]
            i += 8
        elif wire == 2:
            size, i = _varint(buf, i)
            out[num] = buf[i:i + size]
            i += size
        elif wire == 5:
            i += 4
        else:
            raise ValueError(f"tipo protobuf {wire}")
    return out


# SEGB v2: 32-byte header, records aligned to 4 bytes, index at the end (16 bytes for each record, from the last one up)
def parse_segb(data):
    """[(Unix seconds, app, True if it comes to the front)] and the number of records that cannot be read"""
    if data[:4] != b"SEGB":
        raise ValueError("non è un file SEGB v2")
    count = struct.unpack_from("<i", data, 4)[0]
    if count < 0 or 32 + 16 * count > len(data):
        raise ValueError("indice SEGB rotto")
    events, bad, start = [], 0, 32
    for n in range(count):
        end, state = struct.unpack_from("<ii", data, len(data) - 16 * (n + 1))
        stop = 32 + end
        if state == 1:  # 1 = written; the others are deleted or empty
            try:
                f = parse_fields(data[start + 8:stop])  # 8 bytes: checksum and version
                events.append((f[4] + APPLE_EPOCH, f[6].decode(), bool(f.get(3, 0))))
            except (KeyError, IndexError, ValueError, struct.error, TypeError, AttributeError):
                bad += 1
        start = (stop + 3) & ~3
    return events, bad


# one app at a time: a use ends when the app leaves or when another one enters
def to_intervals(events):
    out, app, since = [], None, None
    # at the same time, first those that leave and then those that enter
    for t, name, enters in sorted(set(events), key=lambda e: (e[0], e[2])):
        if enters:
            if app == name:
                continue
            if app:
                out.append((since, t, app))
            app, since = name, t
        elif app == name:
            out.append((since, t, app))
            app = None
    return [(a, b, n) for a, b, n in out if b > a and not ignored(n)]


def by_day(intervals):
    """{day: {app: seconds}}, split at midnight (Europe/Rome)"""
    days = {}
    for start, end, app in intervals:
        while start < end:
            day = dt.datetime.fromtimestamp(start, TZ).date()
            midnight = dt.datetime.combine(day + dt.timedelta(days=1), dt.time(), TZ).timestamp()
            stop = min(end, midnight)
            apps = days.setdefault(day.isoformat(), {})
            apps[app] = apps.get(app, 0) + stop - start
            start = stop
    return days


# intervals that overlap (Mac and iPhone together) become one
def union(intervals):
    out = []
    for a, b, _ in sorted(intervals):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [(a, b, "insieme") for a, b in out]


def label_sites(usage, sites):
    """usage: [(from, to, app)]; sites: [(from, to, browser, name)]. The time of a browser on a site takes the name of
    the site; the total does not change"""
    hours = {}  # (browser, hour) -> sites: each use looks only at its own hours, not at the whole month
    for x in sites:
        for h in range(int(x[0] // 3600), int(x[1] // 3600) + 1):
            hours.setdefault((x[2], h), set()).add(x)
    out = []
    for start, end, app in usage:
        at = start
        near = set().union(*(hours.get((app, h), ()) for h in range(int(start // 3600), int(end // 3600) + 1)))
        for a, b, _, name in sorted(near):
            a, b = max(a, at), min(b, end)
            if b <= a:
                continue
            if a > at:
                out.append((at, a, app))
            out.append((a, b, f"sito:{name}"))
            at = b
        if at < end:
            out.append((at, end, app))
    return out


def _ro(path):
    return sqlite3.connect(f"{Path(path).as_uri()}?mode=ro", uri=True, timeout=10)


def read_mac(path=KNOWLEDGE):
    """(intervals, last moment seen)"""
    con = _ro(path)
    try:
        rows = con.execute("SELECT DISTINCT ZSTARTDATE, ZENDDATE, ZVALUESTRING FROM ZOBJECT "
                           "WHERE ZSTREAMNAME = '/app/usage' AND ZENDDATE > ZSTARTDATE").fetchall()
        web = con.execute("SELECT DISTINCT o.ZSTARTDATE, o.ZENDDATE, o.ZVALUESTRING, "
                          "m.Z_DKDIGITALHEALTHMETADATAKEY__WEBDOMAIN FROM ZOBJECT o JOIN ZSTRUCTUREDMETADATA m "
                          "ON o.ZSTRUCTUREDMETADATA = m.Z_PK WHERE o.ZSTREAMNAME = '/app/webUsage' "
                          "AND o.ZENDDATE > o.ZSTARTDATE").fetchall()
    finally:
        con.close()
    if not rows:
        raise ValueError("nessun uso nel registro del Mac")
    out = [(a + APPLE_EPOCH, b + APPLE_EPOCH, n) for a, b, n in rows if not ignored(n)]
    sites = [(a + APPLE_EPOCH, b + APPLE_EPOCH, n, site_name(d)) for a, b, n, d in web if site_name(d)]
    return label_sites(out, sites), max(b for _, b, _ in rows) + APPLE_EPOCH


def iphone_ids(biome=BIOME):
    con = _ro(Path(biome) / "sync" / "sync.db")
    try:
        rows = con.execute("SELECT device_identifier FROM DevicePeer WHERE platform = ? AND me = 0", (PLATFORM_IPHONE,))
        return [r[0] for r in rows]
    finally:
        con.close()


def read_iphone(biome=BIOME):
    """(intervals, last moment seen)"""
    events, bad = [], 0
    for device in iphone_ids(biome):
        folder = Path(biome) / "streams" / "restricted" / "App.InFocus" / "remote" / device
        if not folder.is_dir():
            continue
        for f in sorted(folder.iterdir()):
            if f.is_file() and f.name.isdigit():
                found, broken = parse_segb(f.read_bytes())
                events += found
                bad += broken
    if not events:
        raise ValueError("nessun dato dall'iPhone")
    if bad > len(events) / 20:  # over 5%: better an error than wrong numbers
        raise ValueError(f"{bad} record illeggibili: formato cambiato?")
    return to_intervals(events), max(e[0] for e in events)


def merge(days, device, fresh, last):
    last_day = dt.datetime.fromtimestamp(last, TZ).date().isoformat()
    for day, apps in fresh.items():
        total = round(sum(apps.values()))
        old = days.setdefault(day, {}).get(device)
        if old and old["total"] > total:
            old["complete"] = day < last_day
            continue
        ranked = sorted(apps.items(), key=lambda x: -x[1])
        days[day][device] = {"total": total, "complete": day < last_day,
                             "apps": {a: round(s) for a, s in ranked if round(s)}}


# no file: start from scratch. Broken file: an error, so that the days already saved are not lost
def previous_days(out):
    try:
        return json.loads(Path(out).read_text())["days"]
    except FileNotFoundError:
        return {}


def write(data, out):
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=out.parent, prefix=".schermo-")  # created 0600
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, out)
    except BaseException:
        os.unlink(tmp)
        raise


def main(now=None, out=None, readers=None):
    now = now or dt.datetime.now(TZ)
    out = out or OUT
    readers = readers or {"mac": read_mac, "iphone": read_iphone}
    days, devices, seen = previous_days(out), {}, []
    for name, read in readers.items():
        try:
            intervals, last = read()
            merge(days, name, by_day(intervals), last)
            seen.append((intervals, last))
            devices[name] = {"ok": True, "error": None,
                             "last": dt.datetime.fromtimestamp(last, TZ).strftime("%Y-%m-%dT%H:%M:%S")}
        except (OSError, sqlite3.Error, ValueError, struct.error) as e:
            devices[name] = {"ok": False, "error": f"{type(e).__name__}: {e}", "last": None}
    if len(seen) == len(readers):  # without one of them the total would be partial: the old one stays
        merge(days, "insieme", by_day(union([x for i, _ in seen for x in i])), min(last for _, last in seen))
        for day in days.values():
            day.get("insieme", {}).pop("apps", None)
    ok = any(d["ok"] for d in devices.values())
    error = "; ".join(f"{n}: {d['error']}" for n, d in devices.items() if d["error"]) or None
    write({"updated": now.strftime("%Y-%m-%dT%H:%M:%S"), "ok": ok, "error": error, "devices": devices,
           "days": dict(sorted(days.items()))}, out)
    print(f"{now:%Y-%m-%d %H:%M} schermo: {len(days)} giorni" + (f"; {error}" if error else ""))
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
