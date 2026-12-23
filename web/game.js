

(function (root, AB) {
  'use strict';

  var RULES = {

    habit: 10, half: 5, halfAt: 0.5, clean: 5, mood: 2, comeback: 5, full: 25,
    review: 20,

    miss: -10, double: -20, relapse: -50, lowDay: -15, capXp: -80,

    shieldEvery: 7, shieldsMax: 3,

    levelTable: [0, 85, 180, 285, 400, 525, 660, 805, 960, 1125, 1300, 1480, 1670, 1875, 2090, 2320, 2560, 2810, 3075, 3350,
      3640, 3935, 4240, 4555, 4880, 5215, 5560, 5910, 6270, 6640, 7020, 7405, 7805, 8215, 8640, 9075, 9525, 9985, 10460, 10945,
      11440, 11940, 12445, 12955, 13470, 13990, 14510, 15035, 15565, 16100, 16640, 17185, 17740, 18310, 18890, 19480, 20085, 20700, 21325, 21965,
      22620, 23280, 23950, 24630, 25320, 26015, 26720, 27435, 28160, 28895, 29640, 30390, 31150, 31925, 32710, 33510, 34320, 35145, 35980, 36835,
      37700, 38570, 39465, 40380, 41320, 42285, 43270, 44280, 45315, 46370],
    levelScale: 1.25,
    tuStep: 10,

    multSteps: [[0, 1], [3, 1.25], [7, 1.5], [30, 2]],

    roundXp: 5,

    areaK: 57.5,

    meal: 2, mealMax: 4, macro: 10, macroLo: 0.95, macroHi: 1.10,

    vacBonus: (AB && AB.VAC_BONUS_XP) || 10
  };
  var TIERS = ['bronzo', 'argento', 'oro', 'diamante'];

  var CHAPTERS = [
    { n: 1, id: 'sisifo', name: 'Sisifo', full: 'Sisifo' },
    { n: 2, id: 'achille', name: 'Achille', full: 'Achille' },
    { n: 3, id: 'ercole', name: 'Ercole', full: 'Ercole' },
    { n: 4, id: 'alessandro', name: 'Alessandro', full: 'Alessandro Magno' },
    { n: 5, id: 'napoleone', name: 'Napoleone', full: 'Napoleone' },
    { n: 6, id: 'nietzsche', name: 'Nietzsche', full: 'Nietzsche' },
    { n: 7, id: 'tu', name: 'Tu', full: 'Tu' }
  ];
  var MEDALS = [
    { id: 'first_full', name: 'Prima giornata piena', desc: 'Tutte le abitudini richieste fatte in un giorno', tier: 'bronzo', target: 1 },
    { id: 'streak7', name: '7 giorni di serie', desc: '7 giorni buoni di fila', tier: 'bronzo', target: 7 },
    { id: 'streak30', name: '30 giorni di serie', desc: '30 giorni buoni di fila', tier: 'argento', target: 30 },
    { id: 'streak100', name: '100 giorni di serie', desc: '100 giorni buoni di fila', tier: 'diamante', target: 100 },
    { id: 'weigh30', name: '30 pesate', desc: '30 giorni con il peso segnato', tier: 'argento', target: 30 },
    { id: 'legs10', name: '10 Legs di fila', desc: '10 sessioni Legs fatte senza mancarne una', tier: 'oro', target: 10 },
    { id: 'study100', name: '100 ore di studio', desc: '100 ore di studio in totale', tier: 'oro', target: 100 },
    { id: 'clean30', name: '30 giorni di fila', desc: '30 giorni di fila senza sgarri in un\'abitudine da evitare', tier: 'argento', target: 30 },
    { id: 'clean100', name: '100 giorni di fila', desc: '100 giorni di fila senza sgarri in un\'abitudine da evitare', tier: 'diamante', target: 100 },
    { id: 'week100', name: 'Settimana perfetta', desc: 'Una settimana con tutto fatto', tier: 'oro', target: 1 },
    { id: 'month80', name: 'Mese all\'80%', desc: 'Un mese con almeno l\'80% fatto', tier: 'argento', target: 1 },
    { id: 'comeback10', name: '10 riprese', desc: '10 volte non hai mancato due volte di fila', tier: 'argento', target: 10 },

    { id: 'protein7', name: 'Proteico · 7 giorni', desc: '7 giorni di fila con le proteine all\'obiettivo', tier: 'bronzo', target: 7 },
    { id: 'protein30', name: 'Proteico · 30 giorni', desc: '30 giorni di fila con le proteine all\'obiettivo', tier: 'argento', target: 30 },
    { id: 'protein90', name: 'Proteico · 90 giorni', desc: '90 giorni di fila con le proteine all\'obiettivo', tier: 'oro', target: 90 },
    { id: 'protein180', name: 'Proteico · 180 giorni', desc: '180 giorni di fila con le proteine all\'obiettivo', tier: 'diamante', target: 180 },
    { id: 'diary14', name: 'Diario fedele · 14 giorni', desc: '14 giorni con almeno 3 pasti segnati nel diario', tier: 'bronzo', target: 14 },
    { id: 'diary60', name: 'Diario fedele · 60 giorni', desc: '60 giorni con almeno 3 pasti segnati nel diario', tier: 'argento', target: 60 },
    { id: 'diary150', name: 'Diario fedele · 150 giorni', desc: '150 giorni con almeno 3 pasti segnati nel diario', tier: 'oro', target: 150 },
    { id: 'diary300', name: 'Diario fedele · 300 giorni', desc: '300 giorni con almeno 3 pasti segnati nel diario', tier: 'diamante', target: 300 },
    { id: 'micro5', name: 'Micro master · 5 giorni', desc: '5 giorni con tutti i 7 micro del focus all\'obiettivo', tier: 'bronzo', target: 5 },
    { id: 'micro20', name: 'Micro master · 20 giorni', desc: '20 giorni con tutti i 7 micro del focus all\'obiettivo', tier: 'argento', target: 20 },
    { id: 'micro60', name: 'Micro master · 60 giorni', desc: '60 giorni con tutti i 7 micro del focus all\'obiettivo', tier: 'oro', target: 60 },
    { id: 'micro120', name: 'Micro master · 120 giorni', desc: '120 giorni con tutti i 7 micro del focus all\'obiettivo', tier: 'diamante', target: 120 }
  ];
  var PROTEIN_MEDALS = ['protein7', 'protein30', 'protein90', 'protein180'];
  var DIARY_MEDALS = ['diary14', 'diary60', 'diary150', 'diary300'];
  var MICRO_MEDALS = ['micro5', 'micro20', 'micro60', 'micro120'];
  var MINUS = '−';

  function thresholdK(n, k) { return n <= 1 ? 0 : Math.round(k * n * (n - 1) / 2); }
  function round5(x) { return Math.round(x / 5) * 5; }

  function rawThreshold(n) {
    var T = RULES.levelTable, N = T.length;
    if (n <= 1) return 0;
    if (n <= N) return T[n - 1];
    var k = n - N;
    return T[N - 1] + k * 1080 + RULES.tuStep * k * (k - 1) / 2;
  }
  function levelThreshold(n) { return n <= 1 ? 0 : round5(rawThreshold(n) * RULES.levelScale); }
  function fromXp(xp, k) {
    xp = Math.max(0, Math.floor(xp || 0));
    var n = 1;
    while (thresholdK(n + 1, k) <= xp && n < 9999) n++;
    var start = thresholdK(n, k), next = thresholdK(n + 1, k), span = next - start;
    return { level: n, start: start, next: next, inLevel: xp - start, span: span, progress: span ? (xp - start) / span : 0 };
  }

  function levelFromXp(xp) {
    xp = Math.max(0, Math.floor(xp || 0));
    var n = 1;
    while (levelThreshold(n + 1) <= xp && n < 9999) n++;
    var start = levelThreshold(n), next = levelThreshold(n + 1), span = next - start;
    return { level: n, start: start, next: next, inLevel: xp - start, span: span, progress: span ? (xp - start) / span : 0,
      xpInLevel: xp - start, xpSpan: span };
  }
  function areaLevelFromXp(xp) { return fromXp(xp, RULES.areaK); }

  function chapterOf(n) { return Math.min(CHAPTERS.length, Math.ceil(Math.max(1, n) / 10)); }
  function inChapter(n) { return n - 10 * (chapterOf(n) - 1); }
  function chapterStart(c) { return levelThreshold(10 * (c - 1) + 1); }
  function levelName(n) { return CHAPTERS[chapterOf(n) - 1].name; }

  function levelLabel(n) {
    var c = chapterOf(n), k = inChapter(n);
    return CHAPTERS[c - 1].name + ' · ' + AB.roman(k) + (c === CHAPTERS.length && k > 10 ? '' : '/X');
  }

  function multFor(s) {
    s = typeof s === 'number' && isFinite(s) ? s : 0;
    var steps = RULES.multSteps, m = 1;
    for (var i = 0; i < steps.length; i++) if (steps[i][0] <= s) m = steps[i][1];
    return m;
  }

  function signed(n, unit) { return (n < 0 ? MINUS + (-n) : '+' + n) + ' ' + unit; }
  function fmtDate(d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function makeStatus(state, today, lo) {
    var isReq = AB.isRequired || function (h, d) { return AB.isRequiredOn({}, h, d); };
    var since = state && AB.isYmd(state.since) ? state.since : null, tracked = {};
    var yesterday = AB.addDays(today, -1);
    return function (h, d, vac) {
      if (!isReq(h, d)) return 'notRequired';
      if (lo && d < lo) return 'notRequired';

      if (since && d < since) {
        if (!Object.prototype.hasOwnProperty.call(tracked, d)) tracked[d] = AB.hasDayData(state, d);
        if (!tracked[d]) return 'notRequired';
      }
      if (!h.vacation && vac) return 'vacation';
      var v = AB.valueOf(state, h, d);
      if (h.type === 'avoid' && v && v.slip) return 'missed';
      if (AB.isDone(AB.habitOn(state, h, d), v)) return d > today ? 'pending' : 'done';
      if (state.skips && state.skips[d] && Object.prototype.hasOwnProperty.call(state.skips[d], h.id)) return 'skipped';
      if (d >= today) return 'pending';
      if (h.logNextMorning === true && d === yesterday && v === undefined) return 'pending';
      return 'missed';
    };
  }

  function nutritionOn(state) { return !!(state && AB.foodOf && typeof AB.nutritionDay === 'function' && AB.foodOf(state)); }
  function num(x) { return typeof x === 'number' && isFinite(x); }

  function isMacroPerfect(n) {
    if (!n) return false;
    if (num(n.kcal) && num(n.kcalHi)) return n.kcal >= n.kcalLo && n.kcal <= n.kcalHi && n.proteinOk === true;
    if (num(n.kcal) && num(n.kcalGoal) && n.kcalGoal > 0) {
      return n.kcal >= RULES.macroLo * n.kcalGoal && n.kcal <= RULES.macroHi * n.kcalGoal && n.proteinOk === true;
    }
    return n.macroPerfect === true;
  }
  function mealCount(n) { return n && num(n.meals) && n.meals > 0 ? Math.floor(n.meals) : 0; }
  function mealXpOf(meals) { return meals > 0 ? RULES.meal * Math.min(RULES.mealMax, meals) : 0; }

  function proteinHabit(habits) {
    for (var i = 0; i < habits.length; i++) if (habits[i] && habits[i].auto === 'diarioProt' && habits[i].type === 'number') return habits[i];
    return null;
  }

  function isHalf(h, v) {
    return h.type === 'number' && h.goal != null && h.half !== false && !AB.isDone(h, v) && AB.progress(h, v) >= RULES.halfAt;
  }

  function ev(key, type, date, title, body, sound, notify, data) {
    return { key: key, type: type, date: date, title: title, body: body, sound: sound, notify: notify, data: data || {} };
  }

  function emptyArea(a) {
    return { id: a.id, name: a.name, xp: 0, level: 1, levelStart: 0, levelNext: thresholdK(2, RULES.areaK), progress: 0 };
  }

  function replay(state, today) {
    var R = RULES, KA = R.areaK;
    var habits = (state && state.habits) || [];
    var lo = state ? AB.firstDay(state) : null;
    var status = makeStatus(state, today, lo);
    var scored = habits.filter(function (h) { return AB.isScored(h); });
    var ratings = habits.filter(function (h) { return h.type === 'rating'; });
    var areaIds = AB.AREAS.map(function (a) { return a.id; });

    var xp = 0, level = 1, shields = 0, streak = 0, best = 0, comebacks = 0;
    var areaXp = {}, areaLv = {};
    areaIds.forEach(function (a) { areaXp[a] = 0; areaLv[a] = 1; });
    var days = {}, events = [];

    var peak = 1, chapter = 0, prevMult = 1;

    var earned = {}, fullCount = 0, weighCount = 0, legsRun = 0, legsBest = 0, study = 0, cleanBest = 0;
    var cleanRun = {}, weekDone = 0, weekReq = 0, monthDone = 0, monthReq = 0;
    var peso = AB.findHabit(state, 'peso');
    var palestra = AB.findHabit(state, 'palestra');
    var studio = AB.findHabit(state, 'studio') ||
      habits.filter(function (h) { return h.timer && h.type === 'number'; })[0] || null;

    var foodOn = nutritionOn(state);
    var protHabit = foodOn ? proteinHabit(habits) : null;
    var protRun = 0, protBest = 0, diaryDays = 0, microDays = 0;
    var noNutriXp = !!(state && state._noNutriXp === true);
    var medalById = {}, medalQueue = [];
    MEDALS.forEach(function (m) { medalById[m.id] = m; });
    function earn(id, d) {
      if (earned[id]) return;
      earned[id] = d;
      var m = medalById[id];
      medalQueue.push(ev('medal:' + id, 'medal', d, 'Medaglia: ' + m.name, m.desc, 'medal', true, { medal: id, tier: m.tier }));
    }

    var prev = scored.map(function () { return 'notRequired'; });

    if (lo && lo <= today) {
      for (var d = lo, guard = 0; d <= today && guard < 40000; d = AB.addDays(d, 1), guard++) {

        var closed = d < today, final = closed;

        var streakStart = streak, mult = multFor(streakStart);
        var dayEvents = [];
        if (mult > prevMult) dayEvents.push(ev('mult:' + d, 'mult', d, 'Serie di ' + streakStart + ' giorni · da oggi ×' + AB.fmtNum(mult) + ' XP',
          '', null, false, { mult: mult, streak: streakStart }));
        prevMult = mult;
        var vacObj = AB.vacationOn(state, d);
        var vac = !!vacObj;
        var gains = [], pens = [], areaGain = {}, areaPen = {}, missPens = [];
        var st = new Array(scored.length);
        var done = 0, total = 0;

        for (var i = 0; i < scored.length; i++) {
          var h = scored[i], s = status(h, d, vac);
          st[i] = s;
          if (s === 'pending') final = false;
          if (s === 'done' || s === 'missed' || s === 'pending') { total++; if (s === 'done') done++; }
          var area = h.area, ag = 0, ap = 0;
          if (s === 'done') {
            if (h.type === 'avoid') { gains.push({ kind: 'clean', habitId: h.id, xp: R.clean }); ag += R.clean; }
            else { gains.push({ kind: 'habit', habitId: h.id, xp: R.habit }); ag += R.habit; }
            if (prev[i] === 'missed') {
              gains.push({ kind: 'comeback', habitId: h.id, xp: R.comeback }); ag += R.comeback;
              comebacks++;
              if (comebacks >= 10) earn('comeback10', d);
            }
          } else if (s === 'missed' && h.type === 'avoid') {
            pens.push({ kind: 'relapse', habitId: h.id, xp: R.relapse }); ap += R.relapse;
          } else if ((s === 'missed' || s === 'pending') && isHalf(AB.habitOn(state, h, d), AB.valueOf(state, h, d))) {
            gains.push({ kind: 'half', habitId: h.id, xp: R.half }); ag += R.half;
          } else if (s === 'missed' && closed) {

            var mp = [{ kind: 'miss', habitId: h.id, xp: R.miss }], mx = R.miss;
            if (prev[i] === 'missed') {
              mp.push({ kind: 'double', habitId: h.id, xp: R.double }); mx += R.double;
            }
            missPens.push({ area: area, pens: mp, xp: mx });
          }
          if (area && areaXp.hasOwnProperty(area)) {
            areaGain[area] = (areaGain[area] || 0) + ag;
            areaPen[area] = (areaPen[area] || 0) + ap;
            if (ap && h.type === 'avoid') areaPen[area + ':relapse'] = (areaPen[area + ':relapse'] || 0) + ap;
          }

          if (h.timer === true && h.type === 'number' && (s === 'done' || s === 'missed' || s === 'pending')) {
            var rv = AB.valueOf(state, h, d);
            if (typeof rv === 'number' && isFinite(rv)) {
              var nr = AB.focusRounds(h.goal, Math.round(rv * 3600000)).done;
              for (var k = 0; k < nr; k++) gains.push({ kind: 'round', habitId: h.id, xp: R.roundXp });
            }
          }

          if (h.type === 'avoid') {
            if (s === 'done') { cleanRun[h.id] = (cleanRun[h.id] || 0) + 1; if (cleanRun[h.id] > cleanBest) cleanBest = cleanRun[h.id]; }
            else if (s === 'missed') cleanRun[h.id] = 0;
          }
          if (s === 'done' || s === 'missed') {
            weekReq++; monthReq++;
            if (s === 'done') { weekDone++; monthDone++; }
          }
        }
        if (final) {
          missPens.forEach(function (m) {
            Array.prototype.push.apply(pens, m.pens);
            if (m.area && areaXp.hasOwnProperty(m.area)) areaPen[m.area] = (areaPen[m.area] || 0) + m.xp;
          });
        }
        for (var r = 0; r < ratings.length; r++) {
          if (status(ratings[r], d, vac) === 'done') gains.push({ kind: 'mood', habitId: ratings[r].id, xp: R.mood });
        }

        var nut = foodOn ? AB.nutritionDay(state, d) : null;
        var meals = mealCount(nut), mealXp = mealXpOf(meals), macroPerfect = isMacroPerfect(nut);

        if (noNutriXp) { mealXp = 0; macroPerfect = false; }
        if (mealXp > 0) gains.push({ kind: 'meal', habitId: null, xp: mealXp });

        if (vac) macroPerfect = false;
        if (macroPerfect) gains.push({ kind: 'macro', habitId: null, xp: R.macro });
        if (vac && R.vacBonus && typeof AB.vacationBonus === 'function') {
          habits.forEach(function (h) {
            if (!AB.vacationBonus(state, h, d, today)) return;
            gains.push({ kind: 'vacation', habitId: h.id, xp: R.vacBonus });
            if (h.area && areaXp.hasOwnProperty(h.area)) areaGain[h.area] = (areaGain[h.area] || 0) + R.vacBonus;
          });
        }

        var good = total > 0 && done * 5 >= total * 4;
        var full = total > 0 && done === total;
        if (full && !vac) {
          gains.push({ kind: 'full', habitId: null, xp: R.full });
          fullCount++;
          earn('first_full', d);
          dayEvents.push(ev('full:' + d, 'fullday', d, 'Giornata piena!', 'Tutte le abitudini fatte: ' + signed(R.full, 'XP') + '.', 'fullday', false, {}));
        }

        var shieldEarned = false, shieldUsed = false;
        if (vac || total === 0) {

        } else if (good) {
          streak++;
          if (streak > best) best = streak;
          if (streak % R.shieldEvery === 0 && shields < R.shieldsMax) {
            shields++; shieldEarned = true;
          }
        } else if (final) {
          if (shields > 0) { shields--; shieldUsed = true; } else streak = 0;
        }
        if (streak >= 7) earn('streak7', d);
        if (streak >= 30) earn('streak30', d);
        if (streak >= 100) earn('streak100', d);

        var wd = AB.weekday(d);
        if (wd === 0) {
          var wk = AB.isoWeek(d).key;
          if (AB.reviewOf(state, wk).trim() !== '') gains.push({ kind: 'review', habitId: null, xp: R.review });
        }

        var base = 0;
        gains.forEach(function (g) { if (g.kind !== 'vacation') base += g.xp; });
        if (mult > 1 && base > 0) gains.push({ kind: 'streakMult', habitId: null, xp: Math.round(base * (mult - 1)) });

        if (final && !vac && total > 0 && done * 2 < total) pens.push({ kind: 'lowday', habitId: null, xp: R.lowDay });

        var xpBefore = xp;
        var xpGain = 0;
        gains.forEach(function (g) { xpGain += g.xp; });
        xp += xpGain;
        var lvG = levelFromXp(xp).level;
        for (var n = peak + 1; n <= lvG; n++) {
          dayEvents.push(ev('lvl:' + n, 'levelup', d, levelLabel(n), 'Sei salito a ' + levelLabel(n) + '.', 'levelup', true,
            { level: n, chapter: chapterOf(n), inChapter: inChapter(n), hero: CHAPTERS[chapterOf(n) - 1].id }));
        }
        if (lvG > peak) peak = lvG;
        for (var c = chapter + 1; c <= chapterOf(lvG); c++) {
          dayEvents.push(ev('chapter:' + c, 'chapter', d, 'Capitolo ' + AB.roman(c) + ' · ' + CHAPTERS[c - 1].full,
            CHAPTERS[c - 1].full, 'levelup', true, { chapter: c, hero: CHAPTERS[c - 1].id }));
        }
        chapter = Math.max(chapter, chapterOf(lvG));

        var pXp = 0;
        pens.forEach(function (p) {
          if (shieldUsed && p.kind !== 'relapse') { p.waived = true; return; }
          pXp += p.xp;
        });
        pXp = Math.max(R.capXp, pXp);
        var floor = chapterStart(chapter);
        var xpAfterPen = Math.max(floor, xp + pXp);
        var xpLoss = xpAfterPen - xp;
        xp = xpAfterPen;

        level = levelFromXp(xp).level;

        areaIds.forEach(function (a) {
          var g = areaGain[a] || 0;
          var p = shieldUsed ? (areaPen[a + ':relapse'] || 0) : (areaPen[a] || 0);
          if (!g && !p) return;
          var before = areaLv[a];
          areaXp[a] += g;
          var al = fromXp(areaXp[a], KA);
          if (al.level > before) {
            areaLv[a] = al.level;
            for (var m = before + 1; m <= al.level; m++) {
              var nm = AB.AREAS[areaIds.indexOf(a)].name;
              dayEvents.push(ev('area:' + a + ':' + m, 'areaLevelup', d, nm + ' livello ' + m,
                'L\'area ' + nm + ' sale al livello ' + m + '.', 'xp', false, { area: a, level: m }));
            }
          }
          areaXp[a] = Math.max(thresholdK(areaLv[a], KA), areaXp[a] + p);
        });

        if (shieldEarned) dayEvents.push(ev('shield+:' + d, 'shieldEarned', d, 'Nuovo scudo',
          plural(streak, 'giorno', 'giorni') + ' di serie: scudi ' + shields + '/' + R.shieldsMax + '.', 'xp', false, { shields: shields }));
        if (shieldUsed) dayEvents.push(ev('shield-:' + d, 'shieldUsed', d, 'Scudo usato',
          'Uno scudo ha coperto il ' + fmtDate(d) + ': serie salva, niente penalità.', 'shield', false, { shields: shields }));
        if (xpLoss < 0) {

          dayEvents.push(ev((final ? 'penalty:' : 'relapse:') + d, 'penalty', d, signed(xpLoss, 'XP'), penaltyBody(state, pens), 'penalty', false,
            { xp: xpLoss }));
        }

        if (peso) {
          var pv = AB.valueOf(state, peso, d);
          if (typeof pv === 'number' && isFinite(pv)) { weighCount++; if (weighCount >= 30) earn('weigh30', d); }
        }
        if (palestra && AB.dayLabel(palestra, d) === 'Legs') {
          var ps = status(palestra, d, vac);
          if (ps === 'done') { legsRun++; if (legsRun > legsBest) legsBest = legsRun; if (legsRun >= 10) earn('legs10', d); }
          else if (ps === 'missed') legsRun = 0;
        }
        if (studio) {
          var sv = AB.valueOf(state, studio, d);
          if (typeof sv === 'number' && isFinite(sv) && sv > 0) { study += sv; if (study >= 100 - 1e-9) earn('study100', d); }
        }
        if (foodOn) {

          if (protHabit) {
            var prs = status(protHabit, d, vac);
            if (prs === 'done') protRun++;
            else if (prs === 'missed' && closed) protRun = 0;
          } else if (nut) {
            if (nut.proteinOk === true) protRun++;
            else if (closed && !vac) protRun = 0;
          }
          if (protRun > protBest) protBest = protRun;
          if (meals >= 3) diaryDays++;
          if (nut && nut.focusOk === true) microDays++;
          PROTEIN_MEDALS.forEach(function (id) { if (protBest >= medalById[id].target) earn(id, d); });
          DIARY_MEDALS.forEach(function (id) { if (diaryDays >= medalById[id].target) earn(id, d); });
          MICRO_MEDALS.forEach(function (id) { if (microDays >= medalById[id].target) earn(id, d); });
        }
        if (cleanBest >= 30) earn('clean30', d);
        if (cleanBest >= 100) earn('clean100', d);

        if (wd === 0) {
          if (final && AB.addDays(d, -6) >= lo && weekReq > 0 && weekDone === weekReq) earn('week100', d);
          weekDone = 0; weekReq = 0;
        }
        var nextDay = AB.addDays(d, 1);
        if (nextDay.slice(5, 7) !== d.slice(5, 7)) {
          if (final && d.slice(0, 8) + '01' >= lo && monthReq > 0 && monthDone * 5 >= monthReq * 4) earn('month80', d);
          monthDone = 0; monthReq = 0;
        }

        Array.prototype.push.apply(events, dayEvents);
        Array.prototype.push.apply(events, medalQueue);
        medalQueue.length = 0;
        days[d] = {
          date: d, closed: closed, final: final, vacation: vac, total: total, done: done, good: good, full: full,
          gains: gains, penalties: pens,
          xpGain: xpGain, xpLoss: xpLoss, xpNet: xp - xpBefore,
          shieldUsed: shieldUsed, shieldEarned: shieldEarned, shieldsAfter: shields,
          streakStart: streakStart, mult: mult, streakAfter: streak, xpAfter: xp, levelAfter: level, chapter: chapter,
          meals: meals, mealXp: mealXp, macroPerfect: macroPerfect
        };
        prev = st;
      }
    }

    var L = levelFromXp(xp);
    chapter = Math.max(1, chapter);

    var dT = days[today];
    var streakStartT = dT ? dT.streakStart : 0, multT = dT ? dT.mult : 1;
    var nextMult = dT && dT.vacation ? multT : multFor(streakStartT + 1);
    var areas = {};
    AB.AREAS.forEach(function (a) {
      var al = fromXp(areaXp[a.id], KA);
      areas[a.id] = { id: a.id, name: a.name, xp: areaXp[a.id], level: al.level, levelStart: al.start,
        levelNext: al.next, xpInLevel: al.inLevel, xpSpan: al.span, progress: al.progress };
    });
    var cur = {
      first_full: fullCount, streak7: best, streak30: best, streak100: best, weigh30: weighCount, legs10: legsBest,
      study100: Math.round(study * 10) / 10, clean30: cleanBest, clean100: cleanBest,
      week100: earned.week100 ? 1 : 0, month80: earned.month80 ? 1 : 0, comeback10: comebacks
    };
    PROTEIN_MEDALS.forEach(function (id) { cur[id] = protBest; });
    DIARY_MEDALS.forEach(function (id) { cur[id] = diaryDays; });
    MICRO_MEDALS.forEach(function (id) { cur[id] = microDays; });
    return {
      today: today,
      xp: xp, level: L.level, levelName: levelName(L.level), label: levelLabel(L.level),
      chapter: chapter, inChapter: inChapter(L.level), hero: CHAPTERS[chapter - 1].id, chapterStart: chapterStart(chapter),
      levelStart: L.start, levelNext: L.next, xpInLevel: L.inLevel, xpSpan: L.span, progress: L.progress,
      shields: shields, shieldsMax: R.shieldsMax,
      streak: streak, bestStreak: best, comebacks: comebacks,
      streakStart: streakStartT, mult: multT, nextMult: nextMult,
      areas: areas,
      medals: MEDALS.map(function (m) {
        return { id: m.id, name: m.name, desc: m.desc, tier: m.tier, earned: earned[m.id] || null,
          cur: earned[m.id] ? m.target : Math.min(m.target, cur[m.id]), target: m.target };
      }),
      days: days,
      events: events
    };
  }

  function penaltyBody(state, pens) {
    var miss = [], dbl = 0, relapse = false, low = false;
    pens.forEach(function (p) {
      if (p.waived) return;
      if (p.kind === 'miss') {
        var h = AB.findHabit(state, p.habitId);
        miss.push(h && !h.private ? h.name : 'abitudine privata');
      } else if (p.kind === 'double') dbl++;
      else if (p.kind === 'relapse') relapse = true;
      else if (p.kind === 'lowday') low = true;
    });
    var out = [];
    if (miss.length) out.push('Mancate: ' + miss.join(', '));
    if (dbl) out.push(plural(dbl, 'doppia mancata', 'doppie mancate'));
    if (relapse) out.push('sgarro');
    if (low) out.push('giornata sotto il 50%');
    return out.length ? out.join(' · ') + '.' : '';
  }

  function dayResult(game, date) { return (game && game.days && game.days[date]) || null; }
  function dayXp(game, date) { var r = dayResult(game, date); return r ? r.xpNet : null; }
  function weekXp(game, key) {
    var r = AB.weekRange(key), s = 0;
    if (!r) return 0;
    for (var d = r.from; d <= r.to; d = AB.addDays(d, 1)) { var x = dayXp(game, d); if (x != null) s += x; }
    return s;
  }

  function publicReplay(state, today) {
    if (!state || !Array.isArray(state.habits) || !state.habits.some(function (h) { return h.private; })) return replay(state, today);
    var view = {};
    Object.keys(state).forEach(function (k) { view[k] = state[k]; });
    view.habits = state.habits.filter(function (h) { return !h.private; });

    if (AB.attachAuto && AB.autoOf) AB.attachAuto(view, AB.autoOf(state));

    if (AB.attachFood && AB.foodOf) AB.attachFood(view, AB.foodOf(state));

    var diaryAuto = AB.DIARY_AUTO || { diarioKcal: 'kcal', diarioProt: 'prot' };
    if (state.habits.some(function (h) { return h && h.private && Object.prototype.hasOwnProperty.call(diaryAuto, h.auto); })) {
      Object.defineProperty(view, '_noNutriXp', { value: true, enumerable: false, configurable: true });
    }
    return replay(view, today);
  }

  var DATED = ['penalty:', 'relapse:', 'full:', 'shield+:', 'shield-:', 'mult:'];
  function isDatedKey(k) { return DATED.some(function (p) { return k.indexOf(p) === 0; }); }

  var GONE = ['ko:', 'lowhp:'];
  function isGoneKey(k) { return GONE.some(function (p) { return k.indexOf(p) === 0; }); }
  function unseenEvents(state, game, today) {
    var seen = (state && state.gameLog && state.gameLog.seen) || {}, old = AB.addDays(today, -7);
    return ((game && game.events) || []).filter(function (e) {
      if (Object.prototype.hasOwnProperty.call(seen, e.key)) return false;
      return e.notify || e.date >= old;
    });
  }
  function markSeen(state, events, today) {
    state.gameLog = state.gameLog || { seeded: false, seen: {} };
    var seen = state.gameLog.seen = state.gameLog.seen || {}, old = AB.addDays(today, -7);
    (events || []).forEach(function (e) { seen[e.key] = e.date; });
    Object.keys(seen).forEach(function (k) { if (isGoneKey(k) || (isDatedKey(k) && seen[k] < old)) delete seen[k]; });
  }

  function seedLog(state, game, today) {
    if (!state) return false;
    state.gameLog = state.gameLog || { seeded: false, seen: {} };
    var gl = state.gameLog, evs = (game && game.events) || [];
    if (gl.seeded === true) return false;
    markSeen(state, evs.filter(function (e) { return e.key !== 'chapter:1'; }), today);
    gl.seeded = true;
    return true;
  }

  function round2(x) { return Math.round(x * 100) / 100; }
  function exportSummary(state, game, today) {
    var rules = {};
    Object.keys(RULES).forEach(function (k) { rules[k] = RULES[k]; });
    var out = { app: '27 OS', kind: 'riepilogo', format: 2, generated: today,
      startDate: state ? AB.startDateOf(state) : null, rules: rules, totals: {}, habits: [], days: [] };
    if (!state || !Array.isArray(state.habits)) state = { habits: [], entries: {} };
    if (!game) game = replay(state, today);
    var dates = Object.keys(game.days || {}).sort();
    out.totals = { xp: game.xp, level: game.level, label: game.label,
      streak: game.streak, bestStreak: game.bestStreak, shields: game.shields, days: dates.length };
    var lo = AB.firstDay(state);
    var pub = state.habits.filter(function (h) { return AB.isScored(h) && !h.private; });
    var status = makeStatus(state, today, lo);
    var missedOn = {};
    var diaryAuto = AB.DIARY_AUTO || { diarioKcal: 'kcal', diarioProt: 'prot' };
    var nutPrivate = state.habits.some(function (h) { return h && h.private && Object.prototype.hasOwnProperty.call(diaryAuto, h.auto); });
    out.habits = pub.map(function (h) {
      var c = { id: h.id, name: h.name, area: h.area || null, done: 0, missed: 0, skipped: 0, vacation: 0,
        pending: 0, doubleMisses: 0, pct: null };
      if (lo && lo <= today) {
        for (var d = lo, i = 0; d <= today && i < 40000; d = AB.addDays(d, 1), i++) {
          var s = status(h, d, !!AB.vacationOn(state, d));
          if (s === 'done') c.done++;
          else if (s === 'missed') {
            (missedOn[d] = missedOn[d] || []).push(h.id);
            if (d !== today) c.missed++;
            if (AB.isDoubleMiss(state, h, d, today)) c.doubleMisses++;
          }
          else if (s === 'skipped') c.skipped++;
          else if (s === 'vacation') c.vacation++;
          else if (s === 'pending') c.pending++;
        }
      }
      var req = c.done + c.missed;
      c.pct = req ? round2(c.done / req) : null;
      return c;
    });
    out.days = dates.map(function (d) {
      var r = game.days[d];
      return { date: d, final: r.final !== undefined ? r.final : r.closed, vacation: r.vacation, done: r.done,
        total: r.total, good: r.good, full: r.full, xpGain: r.xpGain, xpLoss: r.xpLoss, xpNet: r.xpNet,
        levelAfter: r.levelAfter,
        streakAfter: r.streakAfter, shieldUsed: r.shieldUsed, missed: missedOn[d] || [],

        meals: r.meals || 0, mealXp: r.mealXp || 0, macroPerfect: nutPrivate ? null : r.macroPerfect === true };
    });

    var nutrition = null;
    if (typeof AB.nutritionSummary === 'function') {
      try { nutrition = AB.nutritionSummary(state, today); } catch (e) { nutrition = null; }
    }
    out.nutrition = nutPrivate ? null : (nutrition || null);

    var training = null;
    if (typeof AB.trainingSummary === 'function') {
      try { training = AB.trainingSummary(state, today); } catch (e) { training = null; }
    }
    out.training = training || null;
    return out;
  }

  var GAME = {
    exportSummary: exportSummary,
    RULES: RULES, TIERS: TIERS, MEDALS: MEDALS, CHAPTERS: CHAPTERS,
    levelThreshold: levelThreshold, levelFromXp: levelFromXp, areaLevelFromXp: areaLevelFromXp, levelName: levelName,
    chapterOf: chapterOf, inChapter: inChapter, chapterStart: chapterStart, levelLabel: levelLabel, multFor: multFor,
    replay: replay, publicReplay: publicReplay, dayResult: dayResult, dayXp: dayXp, weekXp: weekXp,
    unseenEvents: unseenEvents, markSeen: markSeen, seedLog: seedLog,
    _makeStatus: makeStatus
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GAME;
  if (root) root.GAME = GAME;
})(typeof window !== 'undefined' ? window : null,
   typeof window !== 'undefined' ? window.AB : require('./logic.js'));
