"""Tests of garmin_sync.py. No network: Garmin is a fake function and its replies are invented.

    garmin/.venv/bin/python -m unittest discover garmin
"""
import base64
import contextlib
import copy
import datetime as dt
import hashlib
import io
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
import unittest.mock as mock
import urllib.error
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import garmin_sync as S  # noqa: E402

NOW = dt.datetime(2030, 3, 4, 10, 0)
TODAY = NOW.date()
STAMP = "2030-03-04T10:00:00"
BEFORE = "2030-03-04T09:30:00"
KEY = "chiave-di-prova-0123456789"


def make_jwt(hours, iat=int(NOW.timestamp())):
    def b64(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip("=")
    return ".".join((b64({"alg": "none"}), b64({"iat": iat, "exp": iat + hours * 3600, "sub": "prova"}), "firma"))


JWT = make_jwt(24)


def local_ms(when):
    """A local time as Garmin writes it: as if it were UTC, in milliseconds."""
    return int(dt.datetime.fromisoformat(when).replace(tzinfo=dt.timezone.utc).timestamp() * 1000)


SLEEP = [
    {"calendarDate": "2030-03-03", "sleepStartTimestampLocal": local_ms("2030-03-02 23:00"),
     "sleepEndTimestampLocal": local_ms("2030-03-03 07:00"), "sleepTimeSeconds": 27000, "deepSleepSeconds": 5400,
     "lightSleepSeconds": 14400, "remSleepSeconds": 7200, "awakeSleepSeconds": 1800, "averageSpO2Value": 96.0,
     "avgHeartRate": 55.0, "sleepScores": {"overall": {"value": 80}}},
    {"calendarDate": "2030-03-04", "sleepStartTimestampLocal": local_ms("2030-03-04 00:30"),
     "sleepEndTimestampLocal": local_ms("2030-03-04 07:00"), "sleepTimeSeconds": 21600,
     "sleepScores": {"overall": {"value": 70}}},
]
NO_SLEEP = {"calendarDate": "2030-03-04", "sleepStartTimestampLocal": None, "sleepEndTimestampLocal": None}
DAYS = {"data": [
    {"calendarDate": "2030-03-03", "heartRate": {"restingValue": 60}, "movement": {"steps": {"value": 8000}},
     "bodyBattery": {"maxValue": 90, "minValue": 20, "activityEvents": [
         {"eventType": "ACTIVITY", "bodyBatteryImpact": -10}, {"eventType": "SLEEP", "bodyBatteryImpact": 60},
         {"eventType": "SLEEP", "bodyBatteryImpact": 5}]},
     "stress": {"avgLevel": 30}, "intensityMinutes": {"moderate": 20, "vigorous": 10, "goal": 150}},
    {"calendarDate": "2030-03-04", "heartRate": {"restingValue": 61}, "movement": {"steps": {"value": None}},
     "bodyBattery": {"activityEvents": []}, "stress": {"avgLevel": -1}, "intensityMinutes": {"moderate": 0}},
]}
HRV = {"hrvSummaries": [
    {"calendarDate": "2030-03-03", "lastNightAvg": 50, "weeklyAvg": 50, "status": "BALANCED",
     "baseline": {"balancedLow": 40, "balancedUpper": 60}},
    {"calendarDate": "2030-03-04", "lastNightAvg": 35, "weeklyAvg": 45, "status": "UNBALANCED",
     "baseline": {"balancedLow": 40, "balancedUpper": 60}},
]}
RUN = {"activityId": 2, "activityName": "Corsa segreta", "startTimeLocal": "2030-03-04 07:30:00",
       "activityType": {"typeKey": "running"}, "duration": 1800.0, "distance": 5000.0, "averageSpeed": 2.7778,
       "averageHR": 140.0, "maxHR": 160.0, "aerobicTrainingEffect": 3.0, "anaerobicTrainingEffect": 0.5,
       "trainingEffectLabel": "TEMPO", "activityTrainingLoad": 80.0, "vO2MaxValue": 45.0,
       "moderateIntensityMinutes": 20, "vigorousIntensityMinutes": 10, "hrTimeInZone_1": 60, "hrTimeInZone_2": 300,
       "hrTimeInZone_3": 900, "hrTimeInZone_4": 540, "hrTimeInZone_5": 0, "startLatitude": 10.0, "endLongitude": 20.0,
       "ownerId": 7, "ownerFullName": "Nora"}
GYM = {"activityId": 1, "activityName": "Palestra segreta", "startTimeLocal": "2030-03-02 18:00:00",
       "activityType": {"typeKey": "strength_training"}, "duration": 3600.0, "distance": 0.0, "totalSets": 20,
       "totalReps": 200, "summarizedExerciseSets": [{"volume": 3000000.0}, {"volume": 2000000.0}, {"volume": None}, 1]}
VO2 = [
    {"generic": {"calendarDate": "2030-03-04", "sport": "RUNNING", "vo2MaxPreciseValue": 45.0, "vo2MaxValue": 45.0}},
    {"generic": {"calendarDate": "2030-02-20", "sport": "RUNNING", "vo2MaxPreciseValue": None, "vo2MaxValue": 44.0}},
    {"generic": {"calendarDate": "2030-02-25", "sport": "CYCLING", "vo2MaxPreciseValue": 50.0}},
    {"generic": None, "cycling": {"vo2MaxPreciseValue": 50.0}},
]
FITNESS = {"lastUpdated": "2030-03-04T06:00:00.0", "fitnessAge": 30.04, "chronologicalAge": 35, "previousFitnessAge": 31.0,
           "components": {"vigorousMinutesAvg": {"value": 40.0, "targetValue": 75, "stale": False},
                          "vigorousDaysAvg": {"value": 2.0, "targetValue": 3}, "rhr": {"value": 60}, "bmi": {"value": 22.0}}}
REPLIES = {"sleep": SLEEP, "days": DAYS, "hrv": HRV, "acts": [GYM, RUN], "vo2": VO2, "fitness": FITNESS}
ROUTES = {"token": "/personal-api-key/token", "sleep": "dailySleepSummariesByDate", "days": "dailysummaries",
          "hrv": "/hrv/daily/", "acts": "/activities/search/", "vo2": "/maxmet/daily/", "fitness": "/fitnessage/"}


def ok(obj):
    return 200, {"Content-Type": "application/json"}, json.dumps(obj).encode()


def status(code, headers=None):
    return code, headers or {}, b'{"message": "errore finto"}'


class FakeGarmin:
    """Answers with REPLIES. A keyword replaces the reply of one request with a reply, an exception or a list of them
    (one at a time, the last one stays)."""

    def __init__(self, **over):
        self.calls, self.over = [], over

    def __call__(self, method, url, headers, body):
        u = urllib.parse.urlsplit(url)
        name = next(n for n, part in ROUTES.items() if part in u.path)
        query = dict(urllib.parse.parse_qsl(u.query))
        self.calls.append({"method": method, "name": name, "path": u.path, "query": query, "headers": headers, "body": body})
        r = self.over.get(name)
        if isinstance(r, list):
            r = r.pop(0) if len(r) > 1 else r[0]
        if isinstance(r, BaseException):
            raise r
        if r:
            return r
        if name == "token":
            return 200, {}, JWT.encode()
        return ok(REPLIES[name])

    def of(self, name):
        return [c for c in self.calls if c["name"] == name]

    def count(self, name):
        return len(self.of(name))


def saved(**kw):
    """The file of a run half an hour ago; the long run is not due."""
    return {"schema": 2, "source": "personal-api", "updated": BEFORE, "checked": BEFORE, "ok": True, "error": None,
            "warn": None, "daily_at": "2030-03-04T07:00:00", "backoff_until": None, "nights": {}, "days": {},
            "activities": [], "long": {"vo2max": [], "fitness": None}, **kw}


class Tmp(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.out = self.dir / "out" / "garmin.json"
        self.key, self.cache, self.meta = (self.dir / "conf" / n for n in ("key", "token.json", "meta.json"))
        self.key.parent.mkdir(parents=True)
        self.key.write_text("\n  " + KEY + "  \n")
        self.pauses = []
        env = mock.patch.dict(os.environ, {"OS27_GARMIN_DAYS": "14"})
        env.start()
        self.addCleanup(env.stop)

    def put(self, data):
        self.out.parent.mkdir(parents=True, exist_ok=True)
        self.out.write_text(json.dumps(data))

    def put_cache(self, seconds, key=KEY):
        self.cache.write_text(json.dumps({"fingerprint": S.fingerprint(key), "access_token": JWT,
                                          "expires_at": NOW.timestamp() + seconds}))

    def run_sync(self, fake=None, now=NOW, argv=()):
        self.fake = fake or FakeGarmin()
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = S.main(now=now, out=self.out, key_file=self.key, token_cache=self.cache, key_meta=self.meta,
                          fetch=self.fake, sleep=self.pauses.append, argv=list(argv))
        self.stdout = buf.getvalue().strip()
        self.data = json.loads(self.out.read_text())
        return code


class TestTimes(unittest.TestCase):
    def test_local_time_written_as_utc(self):
        with mock.patch.dict(os.environ, {"TZ": "America/New_York"}):
            self.assertEqual(S.hm_local(local_ms("2030-03-04 00:30")), ("2030-03-04", "00:30"))

    def test_evening(self):
        for bed, date, want in (("23:00", "2030-03-03", "2030-03-03"), ("00:30", "2030-03-04", "2030-03-03"),
                                ("12:00", "2030-03-04", "2030-03-04"), ("00:15", "2030-03-01", "2030-02-28")):
            with self.subTest(bed=bed):
                self.assertEqual(S.evening_key(bed, date), want)

    def test_clock_change(self):
        # the night of 31 March loses an hour: the hours come from the seconds of sleep
        row = {"sleepStartTimestampLocal": local_ms("2030-03-30 23:00"), "sleepEndTimestampLocal": local_ms("2030-03-31 07:00"),
               "sleepTimeSeconds": 25200}
        key, night = S.map_night(row)
        self.assertEqual((key, night["bed"], night["wake"], night["hours"]), ("2030-03-30", "23:00", "07:00", 7.0))

    def test_saved_times_with_a_zone(self):
        self.assertIsNone(S.parse_stamp("2030-03-04T08:00:00+99:00"))
        self.assertIsNone(S.parse_stamp(None))
        self.assertIsNone(S.parse_stamp("2030-03-04T08:00:00+00:00").tzinfo)


class TestNights(Tmp):
    def test_fields(self):
        self.assertEqual(S.map_night(SLEEP[0]), ("2030-03-02", {
            "bed": "23:00", "bed_date": "2030-03-02", "wake": "07:00", "wake_date": "2030-03-03", "hours": 7.5, "score": 80,
            "deep_min": 90, "light_min": 240, "rem_min": 120, "awake_min": 30, "spo2_avg": 96.0, "sleep_hr": 55}))
        # without the seconds of sleep: from bed to wake up
        key, night = S.map_night(dict(SLEEP[1], sleepTimeSeconds=None, sleepScores=None))
        self.assertEqual((key, night["hours"], night["score"]), ("2030-03-03", 6.5, None))

    def test_without_sleep(self):
        for row in (NO_SLEEP, None, dict(SLEEP[0], sleepStartTimestampLocal=str(local_ms("2030-03-02 23:00"))),
                    dict(SLEEP[0], sleepStartTimestampLocal=True), dict(SLEEP[0], sleepStartTimestampLocal=10 ** 18)):
            self.assertIsNone(S.map_night(row))
        old = {"bed": "22:00", "bed_date": "2030-03-03", "wake": "06:00", "wake_date": "2030-03-04", "hours": 8.0, "score": 90}
        self.put(saved(nights={"2030-03-03": old}))
        self.assertEqual(self.run_sync(FakeGarmin(sleep=ok([NO_SLEEP]))), 0)
        self.assertEqual((self.data["nights"], self.data["parts"]["sleep"]), ({"2030-03-03": old}, "ok"))

    def test_merge(self):
        self.put(saved(nights={"2030-03-03": {"bed": "22:00", "score": 90, "spo2_avg": 95.0}}))
        self.run_sync()
        night = self.data["nights"]["2030-03-03"]
        self.assertEqual((night["bed"], night["score"], night["spo2_avg"]), ("00:30", 70, 95.0))
        self.assertEqual(self.data["nights"]["2030-03-02"]["bed"], "23:00")


class TestDays(Tmp):
    def test_fields(self):
        self.assertEqual(S.map_day(DAYS["data"][0]), ("2030-03-03", {
            "resting_hr": 60, "steps": 8000, "body_battery_max": 90, "body_battery_min": 20, "stress_avg": 30, "im_mod": 20,
            "im_vig": 10, "im_goal": 150, "bb_night": 60}))
        # today is still partial: no null, no negative stress
        self.assertEqual(S.map_day(DAYS["data"][1]), ("2030-03-04", {"resting_hr": 61, "im_mod": 0}))
        self.assertIsNone(S.map_day({"calendarDate": "rotta"}))

    def test_null_does_not_replace(self):
        store = {"2030-03-04": {"steps": 5000, "resting_hr": 59}}
        S.merge(store, {"2030-03-04": {"steps": None, "resting_hr": 61}, "2030-03-05": {"steps": 10}})
        self.assertEqual(store, {"2030-03-04": {"steps": 5000, "resting_hr": 61}, "2030-03-05": {"steps": 10}})
        self.put(saved(days={"2030-03-04": {"steps": 5000}}))
        self.run_sync()
        self.assertEqual((self.data["days"]["2030-03-04"]["steps"], self.data["days"]["2030-03-04"]["resting_hr"]), (5000, 61))

    def test_hrv(self):
        self.run_sync()
        day = self.data["days"]["2030-03-04"]  # the day you wake up, together with the other values of the day
        self.assertEqual({k: day[k] for k in ("resting_hr", "hrv", "hrv_week", "hrv_low", "hrv_high", "hrv_status")},
                         {"resting_hr": 61, "hrv": 35, "hrv_week": 45, "hrv_low": 40, "hrv_high": 60, "hrv_status": "unbalanced"})
        self.assertEqual(S.map_hrv({"calendarDate": "2030-03-04", "status": "ALTRO", "lastNightAvg": 50})[1], {"hrv": 50})

    def test_no_hrv_is_not_an_error(self):
        for reply in ((204, {}, b""), (200, {}, b""), (200, {}, b"  ")):
            with self.subTest(reply=reply):
                self.put(saved(days={"2030-03-01": {"hrv": 50}}))
                self.assertEqual(self.run_sync(FakeGarmin(hrv=reply)), 0)
                self.assertEqual((self.data["parts"]["hrv"], self.data["warn"], self.data["days"]["2030-03-01"]), ("ok", None, {"hrv": 50}))


class TestActivities(Tmp):
    def test_run(self):
        self.assertEqual(S.map_activity(RUN), {
            "id": "2", "date": "2030-03-04", "start": "2030-03-04 07:30", "type": "running", "min": 30.0, "km": 5.0, "pace_s": 360,
            "avg_hr": 140, "max_hr": 160, "te_aer": 3.0, "te_ana": 0.5, "te_label": "TEMPO", "load": 80.0, "vo2max": 45.0,
            "im_mod": 20, "im_vig": 10, "zones_s": [60, 300, 900, 540, 0]})

    def test_strength(self):
        self.assertEqual(S.map_activity(GYM), {
            "id": "1", "date": "2030-03-02", "start": "2030-03-02 18:00", "type": "strength_training", "min": 60.0,
            "sets": 20, "reps": 200, "volume_kg": 5000.0})

    def test_partial(self):
        a = {"activityId": "3", "startTimeLocal": "2030-03-04", "hrTimeInZone_2": 99.6}
        self.assertEqual(S.map_activity(a), {"id": "3", "date": "2030-03-04", "type": "other", "zones_s": [0, 100, 0, 0, 0]})
        for bad in (None, {}, dict(RUN, activityId=None), dict(RUN, activityId=" "), dict(RUN, startTimeLocal="ieri")):
            self.assertIsNone(S.map_activity(bad))

    def test_no_name_place_or_owner(self):
        self.run_sync()
        text = self.out.read_text()
        self.assertEqual([a["id"] for a in self.data["activities"]], ["2", "1"])  # newest first
        for bad in ("segreta", "Nora", "atitude", "ongitude", "owner"):
            self.assertNotIn(bad, text)

    def test_window(self):
        old = [{"id": "1", "date": "2030-02-25", "start": "07:00"}, {"id": "2", "date": "2030-02-01", "start": "07:00"}]
        new = [{"id": "3", "date": "2030-03-03", "start": "07:00"}] * 2
        out = S.merge_activities(old, new, "2030-02-19", "2030-03-04")
        self.assertEqual([x["id"] for x in out], ["3", "2"])  # inside the window only the new ones stay

    def test_pages(self):
        page = [dict(RUN, activityId=1000 + i) for i in range(50)]
        self.put(saved())
        self.run_sync(FakeGarmin(acts=ok(page)))
        self.assertEqual([c["query"] for c in self.fake.of("acts")], [
            {"start": s, "limit": "50", "startDate": "2030-02-19", "endDate": "2030-03-04"} for s in ("0", "50")])
        self.assertEqual(len(self.data["activities"]), 50)


class TestLong(Tmp):
    def test_vo2(self):
        self.assertEqual(S.map_vo2(VO2), [{"date": "2030-02-20", "value": 44.0}, {"date": "2030-03-04", "value": 45.0}])

    def test_fitness_age(self):
        want = {"date": "2030-03-04", "age": 30.0, "chrono": 35, "prev": 31.0, "comp": {
            "vig_min": {"value": 40.0, "target": 75}, "vig_days": {"value": 2.0, "target": 3}, "rhr": {"value": 60}}}
        self.assertEqual(S.map_fitness(FITNESS), want)
        old = copy.deepcopy(FITNESS)
        old["components"]["vigorousDaysAvg"]["stale"] = True
        self.assertNotIn("vig_days", S.map_fitness(old)["comp"])
        self.assertIsNone(S.map_fitness([FITNESS]))
        self.assertIsNone(S.map_fitness({"fitnessAge": None}))

    def test_only_every_12_hours(self):
        self.put(saved())
        self.run_sync()
        self.assertEqual((self.fake.count("vo2"), self.fake.count("fitness"), self.data["parts"]["long"]), (0, 0, "skip"))
        self.put(saved(daily_at="2030-03-03T21:00:00"))
        self.run_sync()
        self.assertEqual([(c["path"], c["query"]) for c in self.fake.of("vo2")],
                         [("/metrics-service/metrics/maxmet/daily/2029-12-05/2030-03-04", {"sport": "RUNNING"})])
        self.assertEqual((self.data["daily_at"], self.data["long"]["fitness"]["age"]), (STAMP, 30.0))
        self.assertEqual(self.data["long"]["vo2max"], S.map_vo2(VO2))

    def test_failed(self):
        self.put(saved(daily_at=None, long={"vo2max": [], "fitness": {"age": 32}}))
        self.assertEqual(self.run_sync(FakeGarmin(fitness=status(500))), 0)
        self.assertEqual((self.data["daily_at"], self.data["long"]["fitness"]), (None, {"age": 32}))
        self.assertEqual((self.data["warn"], self.data["ok"]), ("lunghi: HTTP 500", True))


class TestToken(Tmp):
    def test_exchange(self):
        self.run_sync()
        post, get = self.fake.calls[:2]
        self.assertEqual((post["method"], post["name"], post["body"]), ("POST", "token", b""))
        self.assertEqual(post["headers"], {"Authorization": "ApiKey " + KEY, "Accept": "*/*", "User-Agent": "27-OS"})
        self.assertEqual((get["method"], get["body"]), ("GET", None))
        self.assertEqual(get["headers"], {"Authorization": "Bearer " + JWT, "Accept": "application/json", "User-Agent": "27-OS"})
        self.assertEqual(json.loads(self.cache.read_text()), {
            "fingerprint": hashlib.sha256((S.BASE + "\0" + KEY).encode()).hexdigest(), "access_token": JWT,
            "expires_at": NOW.timestamp() + 24 * 3600})

    def test_private_files(self):
        os.chmod(self.cache.parent, 0o755)
        self.run_sync()
        self.assertEqual(stat.S_IMODE(self.cache.parent.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(self.cache.stat().st_mode), 0o600)

    def test_reused_until_one_hour_before(self):
        for seconds, key, want in ((3700, KEY, 0), (1800, KEY, 1), (80000, "un'altra chiave", 1), (None, KEY, 1)):
            with self.subTest(seconds=seconds, key=key):
                if seconds is None:
                    self.cache.write_text("{rotta")
                else:
                    self.put_cache(seconds, key)
                self.assertEqual(self.run_sync(), 0)
                self.assertEqual(self.fake.count("token"), want)

    def test_no_key(self):
        nights = {"2030-03-01": {"bed": "23:00"}}
        for write in (lambda: self.key.write_text("\n   \n"), self.key.unlink):
            write()
            self.put(saved(nights=nights))
            self.assertEqual(self.run_sync(), 1)
            self.assertEqual(self.data["error"], "chiave: manca la chiave API personale. Lancia garmin_key.py nel Terminale.")
            self.assertEqual((self.data["ok"], self.data["nights"], self.fake.calls), (False, nights, []))

    def test_refused(self):
        renew = "chiave: scaduta o revocata (HTTP %d). Creane una nuova su connect.garmin.com e lancia garmin_key.py."
        for reply, text in ((status(401), renew % 401), (status(403), renew % 403), (status(400), "chiave: rifiutata (HTTP 400)"),
                            ((200, {}, b"non-un-jwt"), "chiave: risposta del token non valida. Rilancia garmin_key.py --verifica.")):
            with self.subTest(text=text):
                self.put(saved())
                self.assertEqual(self.run_sync(FakeGarmin(token=reply)), 1)
                self.assertEqual((self.data["error"], self.data["ok"], self.data["updated"]), (text, False, BEFORE))

    def test_401_on_data(self):
        for replies, code, count, error in (([status(401), ok(SLEEP)], 0, 2, None), (status(401), 1, 2, "chiave: scaduta")):
            self.put_cache(80000)
            self.put(saved())
            self.assertEqual(self.run_sync(FakeGarmin(sleep=replies)), code)
            self.assertEqual((self.fake.count("token"), self.fake.count("sleep")), (1, count))
            self.assertTrue(self.data["error"] is None if error is None else self.data["error"].startswith(error))

    def test_expiry_of_the_key(self):
        self.run_sync()
        self.assertIsNone(self.data["key_expires"])  # a token of 24 hours says nothing about the key
        self.cache.unlink()
        self.run_sync(FakeGarmin(token=(200, {}, make_jwt(10).encode())))
        self.assertEqual(self.data["key_expires"], (NOW + dt.timedelta(hours=10)).date().isoformat())
        self.meta.write_text(json.dumps({"set": "2030-03-01", "expires": "2031-03-01"}))
        self.run_sync()
        self.assertEqual(self.data["key_expires"], "2031-03-01")

    def test_old_expiry(self):
        # a new key without its duration: the date of the old one goes away
        self.put(saved(key_expires="2030-03-01"))
        self.run_sync()
        self.assertIsNone(self.data["key_expires"])
        # offline before the exchange: it stays
        self.put(saved(key_expires="2030-04-01"))
        self.cache.unlink()
        self.run_sync(FakeGarmin(token=urllib.error.URLError("x")))
        self.assertEqual(self.data["key_expires"], "2030-04-01")

    def test_jwt_claims(self):
        self.assertEqual(S.jwt_claims(JWT)["exp"], int(NOW.timestamp()) + 24 * 3600)
        for bad in ("rotto", "a.!!!.b", ""):
            self.assertEqual(S.jwt_claims(bad), {})


class TestErrors(Tmp):
    def test_offline(self):
        nights = {"2030-03-01": {"bed": "23:00"}}
        for over in ({"token": urllib.error.URLError(OSError("x"))}, {"sleep": urllib.error.URLError(OSError("x"))}):
            with self.subTest(over=over):
                self.put(saved(nights=nights))
                self.cache.unlink(missing_ok=True)
                self.assertEqual(self.run_sync(FakeGarmin(**over)), 0)
                self.assertEqual((self.data["error"], self.data["ok"], self.data["updated"], self.data["checked"]),
                                 ("rete: nessuna connessione", True, BEFORE, STAMP))
                self.assertEqual((self.data["nights"], self.fake.count("days")), (nights, 0))

    def test_timeout(self):
        self.put(saved())
        self.assertEqual(self.run_sync(FakeGarmin(sleep=TimeoutError())), 0)
        self.assertEqual((self.data["error"], self.fake.count("sleep"), self.pauses), ("rete: timeout", 2, [3]))

    def test_garmin_down(self):
        self.put(saved())
        self.assertEqual(self.run_sync(FakeGarmin(token=status(503))), 0)
        self.assertEqual((self.data["error"], self.fake.count("token")), ("rete: Garmin non risponde (HTTP 503)", 2))

    def test_429(self):
        self.put(saved())
        self.assertEqual(self.run_sync(FakeGarmin(hrv=status(429))), 0)
        self.assertEqual((self.data["backoff_until"], self.data["error"]),
                         ("2030-03-04T11:00:00", "limite: troppe richieste, riprovo dopo le 11:00"))
        self.assertEqual((self.data["ok"], self.data["updated"], self.fake.count("acts")), (True, BEFORE, 0))
        self.assertIn("2030-03-03", self.data["nights"])  # what was already downloaded stays
        # still paused: no request
        self.assertEqual(self.run_sync(now=NOW + dt.timedelta(minutes=30)), 0)
        self.assertEqual((self.fake.calls, self.stdout), ([], "garmin: pausa fino alle 11:00"))
        self.assertEqual(self.data["checked"], "2030-03-04T10:30:00")
        # after the pause
        self.run_sync(now=NOW + dt.timedelta(hours=2))
        self.assertGreater(len(self.fake.calls), 0)
        self.assertEqual((self.data["backoff_until"], self.data["error"]), (None, None))

    def test_pause_with_a_zone(self):
        self.put(saved(backoff_until="2030-03-03T08:00:00+00:00", daily_at="2030-03-02T07:00:00+00:00"))
        self.assertEqual(self.run_sync(), 0)
        self.assertGreater(len(self.fake.calls), 0)
        self.put(saved(backoff_until="2999-01-01T00:00:00+00:00"))
        self.assertEqual(self.run_sync(), 0)
        self.assertEqual(self.fake.calls, [])

    def test_retry_after(self):
        for value, want in (("120", 120), ("5", 60), ("99999", 6 * 3600), ("Mon, 04 Mar 2030 12:00:00 GMT", 3600), (None, 3600)):
            with self.subTest(value=value):
                self.assertEqual(S.retry_after({"retry-after": value} if value else {}), want)
        self.put(saved())
        self.run_sync(FakeGarmin(sleep=status(429, {"Retry-After": "600"})))
        self.assertEqual(self.data["backoff_until"], "2030-03-04T10:10:00")

    def test_secondary_part(self):
        self.put(saved(days={"2030-03-04": {"hrv": 50, "resting_hr": 59}}))
        self.assertEqual(self.run_sync(FakeGarmin(hrv=status(500))), 0)
        self.assertEqual((self.data["ok"], self.data["error"], self.data["warn"], self.data["updated"]),
                         (True, None, "hrv: HTTP 500", STAMP))
        self.assertEqual((self.data["days"]["2030-03-04"]["hrv"], self.data["days"]["2030-03-04"]["resting_hr"]), (50, 61))
        self.assertEqual(self.fake.count("hrv"), 2)  # one more try after a 5xx
        self.put(saved())
        self.run_sync(FakeGarmin(acts=[status(503), ok([RUN])]))
        self.assertEqual((self.data["warn"], len(self.data["activities"])), (None, 1))
        self.put(saved(daily_at=None))
        self.run_sync(FakeGarmin(hrv=status(500), acts=TimeoutError(), vo2=(200, {}, b"{rotto")))
        self.assertEqual(self.data["warn"], "hrv: HTTP 500; attività: timeout; lunghi: json")

    def test_main_parts(self):
        for over, code, error, updated in (({"sleep": status(500)}, 0, "sonno: HTTP 500", STAMP), ({"days": status(503)}, 0, "giorni: HTTP 503", STAMP),
                                           ({"sleep": ok({"inatteso": 1})}, 0, "sonno: json", STAMP),
                                           ({"sleep": status(500), "days": status(404)}, 2, "sonno: HTTP 500; giorni: HTTP 404", BEFORE)):
            with self.subTest(error=error):
                self.put(saved())
                self.assertEqual(self.run_sync(FakeGarmin(**over)), code)
                self.assertEqual((self.data["ok"], self.data["error"], self.data["updated"]), (False, error, updated))
                self.assertTrue(self.stdout.endswith(" · " + error))

    def test_unexpected_replies(self):
        for over, part, want in (({"days": ok({"data": 5})}, "days", "json"), ({"hrv": ok({"hrvSummaries": 5})}, "hrv", "json"),
                                 ({"acts": ok([1, "x", None])}, "activities", "ok")):
            with self.subTest(part=part):
                self.put(saved())
                self.assertEqual(self.run_sync(FakeGarmin(**over)), 0)
                self.assertEqual(self.data["parts"][part], want)
                self.assertIn("2030-03-03", self.data["nights"])
        self.put(saved())
        with mock.patch.object(S, "map_hrv", side_effect=TypeError("x")):
            self.assertEqual(self.run_sync(), 0)
        self.assertEqual((self.data["parts"]["hrv"], self.data["parts"]["activities"]), ("json", "ok"))

    def test_error_names(self):
        http = urllib.error.HTTPError("https://x/y?k=s", 502, "m", {}, io.BytesIO(b""))
        self.addCleanup(http.close)
        for e, want in ((http, "HTTP 502"), (urllib.error.URLError(TimeoutError()), "timeout"), (TimeoutError(), "timeout"),
                        (urllib.error.URLError("https://segreto"), "rete"), (ConnectionResetError(), "rete"), (ValueError("https://segreto"), "json")):
            with self.subTest(want=want):
                self.assertEqual(S.fetch_error(e), want)

    def test_no_secrets(self):
        fakes = [FakeGarmin(), FakeGarmin(token=status(401)), FakeGarmin(sleep=status(500), days=status(500)), FakeGarmin(hrv=status(429)),
                 FakeGarmin(hrv=urllib.error.URLError(S.BASE + "/x?" + KEY)), FakeGarmin(sleep=urllib.error.URLError("https://x " + JWT))]
        for n, fake in enumerate(fakes):
            with self.subTest(n=n):
                self.out.unlink(missing_ok=True)
                self.run_sync(fake)
                for bad in (KEY, JWT, JWT.split(".")[1], "https://", "connectapi"):
                    self.assertNotIn(bad, self.out.read_text() + self.stdout)


class TestRuns(Tmp):
    def test_normal(self):
        self.put(saved())
        self.assertEqual(self.run_sync(), 0)
        self.assertEqual(self.stdout, "garmin: 2 notti, 2 giorni, 2 attività, hrv ok, lunghi saltati, 5 chiamate")
        self.assertEqual(self.data["parts"], {"sleep": "ok", "days": "ok", "hrv": "ok", "activities": "ok", "long": "skip"})
        self.assertEqual((self.data["ok"], self.data["error"], self.data["warn"], self.data["updated"], self.data["checked"]),
                         (True, None, None, STAMP, STAMP))

    def test_first(self):
        self.assertEqual(self.run_sync(), 0)
        self.assertEqual((self.data["schema"], self.data["source"], self.data["ok"], self.data["daily_at"]), (2, "personal-api", True, STAMP))
        self.assertEqual(self.fake.of("sleep")[0]["query"], {"startDate": "2030-02-02", "endDate": "2030-03-04"})      # 31 days
        self.assertEqual(self.fake.of("hrv")[0]["path"], "/hrv-service/hrv/daily/2030-02-02/2030-03-04")
        self.assertEqual(self.fake.of("acts")[0]["query"]["startDate"], "2030-01-22")                                # 42 days
        vo2 = [c["path"].rsplit("/", 2)[1:] for c in self.fake.of("vo2")]
        self.assertEqual((len(vo2), vo2[0], vo2[-1][0]), (4, ["2029-12-03", "2030-03-04"], "2029-03-05"))              # 365 days
        self.assertEqual(self.pauses, [1] * (len(self.fake.calls) - 1))
        # the next one is short: 14 days, no long run, no pauses
        self.pauses.clear()
        self.run_sync(now=NOW + dt.timedelta(minutes=30))
        self.assertEqual(self.fake.of("sleep")[0]["query"]["startDate"], "2030-02-19")
        self.assertEqual((self.fake.count("vo2"), self.pauses), (0, []))

    def test_first_run_starts_again(self):
        # interrupted by a 429 or offline: no "schema", so the next run is again the first one
        for over in ({"vo2": status(429, {"Retry-After": "60"})}, {"token": urllib.error.URLError("x")}):
            with self.subTest(over=over):
                self.out.unlink(missing_ok=True)
                self.cache.unlink(missing_ok=True)
                self.assertEqual(self.run_sync(FakeGarmin(**over)), 0)
                self.assertNotIn("schema", self.data)
                self.run_sync(now=NOW + dt.timedelta(hours=1))
                self.assertEqual((self.fake.of("sleep")[0]["query"]["startDate"], self.fake.count("vo2")), ("2030-02-02", 4))
                self.assertEqual(self.data["schema"], 2)
        self.put(saved())
        self.run_sync(FakeGarmin(hrv=status(429)))
        self.assertEqual(self.data["schema"], 2)

    def test_days_from_the_environment(self):
        for value, start in (("100", "2030-02-02"), ("1", "2030-03-02"), ("x", "2030-02-19")):  # at most 31, at least 3
            with self.subTest(value=value), mock.patch.dict(os.environ, {"OS27_GARMIN_DAYS": value}):
                self.put(saved())
                self.run_sync()
                self.assertEqual(self.fake.of("sleep")[0]["query"]["startDate"], start)

    def test_old_data(self):
        def items(*dates):
            return [{"id": d, "date": d, "value": 45.0} for d in dates]
        data = {"nights": {"2029-01-27": {}, "2029-01-28": {}}, "days": {"2029-01-27": {}, "2029-01-28": {}},  # 400 days
                "activities": items("2030-01-02", "2030-01-03"),                                             # 60
                "long": {"vo2max": items("2028-03-03", "2028-03-04")}}                                       # 730
        S.prune(data, TODAY)
        self.assertEqual((list(data["nights"]), list(data["days"])), (["2029-01-28"], ["2029-01-28"]))
        self.assertEqual((data["activities"], data["long"]["vo2max"]), (items("2030-01-03"), items("2028-03-04")))

    def test_backfill(self):
        self.put(saved())
        self.assertEqual(self.run_sync(argv=["--backfill", "100"]), 0)
        self.assertEqual([(c["query"]["startDate"], c["query"]["endDate"]) for c in self.fake.of("sleep")],
                         [("2030-02-02", "2030-03-04"), ("2030-01-02", "2030-02-01"), ("2029-12-02", "2030-01-01"), ("2029-11-25", "2029-12-01")])
        self.assertEqual(self.fake.count("acts"), 2)     # only the 60 days that are kept
        self.assertEqual(self.fake.count("vo2"), 2)      # 92 + 8 days
        self.assertEqual(self.fake.count("fitness"), 1)
        self.put(saved())
        self.run_sync(argv=["--backfill", "999"])
        self.assertEqual(self.fake.count("sleep"), 12)   # 365 days

    def test_backfill_stops_at_429(self):
        self.put(saved())
        self.assertEqual(self.run_sync(FakeGarmin(sleep=[ok(SLEEP), status(429)]), argv=["--backfill", "365"]), 0)
        self.assertEqual((self.fake.count("sleep"), self.fake.count("days")), (2, 0))
        self.assertIn("2030-03-03", self.data["nights"])
        self.assertTrue(self.data["error"].startswith("limite:"))


class TestWrite(Tmp):
    def test_atomic_and_private(self):
        self.put(saved())
        os.chmod(self.out, 0o644)
        self.run_sync()
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)
        self.assertEqual([p.name for p in self.out.parent.iterdir()], ["garmin.json"])

    def test_no_temporary_file_left(self):
        with mock.patch.object(S.os, "replace", side_effect=OSError("disco")):
            with self.assertRaises(OSError):
                S.write({"a": 1}, self.out)
        self.assertEqual(list(self.out.parent.iterdir()), [])

    def test_broken_file(self):
        self.put(saved())
        self.out.write_text("{rotto")
        self.assertEqual(self.run_sync(), 0)
        self.assertEqual(self.data["schema"], 2)


if __name__ == "__main__":
    unittest.main()
