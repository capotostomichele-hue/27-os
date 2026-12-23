

(function (root) {
  'use strict';
  var MIN = 60e3;

  // Where the sun rises and sets: the place written in config.js, or a longitude worked out from the time zone of the device.
  var OWN = (root && root.OS27 && root.OS27.sky) || {};
  function zoneLon() {
    var y = new Date().getFullYear();
    return -Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset()) / 4;
  }
  var LAT = typeof OWN.lat === 'number' ? OWN.lat : 42, LON = typeof OWN.lon === 'number' ? OWN.lon : zoneLon();
  var PHASES = ['notte', 'alba', 'giorno', 'tramonto'];

  var STOPS = {
    notte: ['#0b1426', '#13213a', '#1d2f4d'],
    alba: ['#26335a', '#6b5a7e', '#c98e6e'],
    giorno: ['#2f5f93', '#5b87b5', '#8fb0cf'],
    tramonto: ['#24325a', '#8a4f6e', '#d08658']
  };

  function parse(hex) {
    var n = parseInt(String(hex).replace('#', ''), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function hex(rgb) {
    return '#' + rgb.map(function (c) {
      var s = Math.max(0, Math.min(255, Math.round(c))).toString(16);
      return s.length < 2 ? '0' + s : s;
    }).join('');
  }

  function mix(a, b, f) {
    var x = parse(a), y = parse(b);
    return hex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * f; }));
  }

  function darken(h) {
    return hex(parse(h).map(function (c) { return Math.round(c * 55 / 100); }));
  }
  var FLAT = {};
  PHASES.forEach(function (p) { FLAT[p] = darken(STOPS[p][1]); });

  function sunTimes(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) return { sr: NaN, ss: NaN };
    var y = +m[1], mo = +m[2] - 1, d = +m[3];
    var day0 = Date.UTC(y, mo, d);
    var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    var n = Math.round((day0 - Date.UTC(y, 0, 1)) / 864e5) + 1;
    var g = 2 * Math.PI / (leap ? 366 : 365) * (n - 1);
    var eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    var lat = LAT * Math.PI / 180;
    var c = Math.cos(90.833 * Math.PI / 180) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
    var ha = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;

    var sr = 720 - 4 * (LON + ha) - eq, ss = 720 - 4 * (LON - ha) - eq;
    return { sr: Math.round(day0 + sr * MIN), ss: Math.round(day0 + ss * MIN) };
  }

  function localYmd(ms) {
    var d = new Date(ms);
    var p = function (x) { return x < 10 ? '0' + x : String(x); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function points(ymd) {
    var t = sunTimes(ymd);
    return [
      { t: t.sr - 75 * MIN, phase: 'notte' },
      { t: t.sr, phase: 'alba' },
      { t: t.sr + 90 * MIN, phase: 'giorno' },
      { t: t.ss - 90 * MIN, phase: 'giorno' },
      { t: t.ss, phase: 'tramonto' },
      { t: t.ss + 75 * MIN, phase: 'notte' }
    ];
  }

  function span(nowMs) {
    if (typeof nowMs !== 'number' || !isFinite(nowMs)) return { a: 'notte', b: 'notte', f: 0 };
    var P = points(localYmd(nowMs));
    if (!isFinite(P[0].t) || nowMs <= P[0].t) return { a: 'notte', b: 'notte', f: 0 };
    for (var i = 0; i < P.length - 1; i++) {
      if (nowMs < P[i + 1].t) return { a: P[i].phase, b: P[i + 1].phase, f: (nowMs - P[i].t) / (P[i + 1].t - P[i].t) };
    }
    return { a: 'notte', b: 'notte', f: 0 };
  }

  function at(nowMs, stops) {
    var S = stops || STOPS, s = span(nowMs);
    return {
      phase: s.f < 0.5 ? s.a : s.b,
      top: mix(S[s.a][0], S[s.b][0], s.f),
      mid: mix(S[s.a][1], S[s.b][1], s.f),
      bot: mix(S[s.a][2], S[s.b][2], s.f)
    };
  }

  function flat(nowMs) {
    var s = span(nowMs);
    return mix(FLAT[s.a], FLAT[s.b], s.f);
  }

  var SKY = { STOPS: STOPS, FLAT: FLAT, PHASES: PHASES, LAT: LAT, LON: LON,
    sunTimes: sunTimes, points: points, at: at, flat: flat };
  if (typeof module !== 'undefined' && module.exports) module.exports = SKY;
  if (root) root.SKY = SKY;
})(typeof window !== 'undefined' ? window : null);
