

(function (root) {
  'use strict';

  var CFG = (root && root.OS27) || require('./config.js');
  var VERSION = 1;
  var DAY = 86400000;
  var MAX_GRAMS = 5000;

  // Default daily targets for an average adult: Regulation (EU) 1169/2011, annex XIII (sodium: 6 g of salt). Where the regulation
  // has no value: EFSA for fibre, EPA+DHA, ALA (0.5% of the energy) and choline; trans fats: below 1% of the energy (WHO).
  var NUTRIENTS = [
    { key: 'kcal', label: 'Calorie', unit: 'kcal', target: CFG.targets.kcal, kind: 'info', group: 'macro' },
    { key: 'prot', label: 'Proteine', unit: 'g', target: CFG.targets.protein, kind: 'min', group: 'macro' },
    { key: 'carb', label: 'Carboidrati', unit: 'g', target: 260, kind: 'info', group: 'macro' },
    { key: 'fat', label: 'Grassi', unit: 'g', target: 70, kind: 'info', group: 'macro' },
    { key: 'fiber', label: 'Fibre', unit: 'g', target: 25, kind: 'min', group: 'macro' },
    { key: 'sugar', label: 'Zuccheri', unit: 'g', target: 90, kind: 'max', group: 'macro' },
    { key: 'sat', label: 'Grassi saturi', unit: 'g', target: 20, kind: 'max', group: 'macro' },
    { key: 'zn', label: 'Zinco', unit: 'mg', target: 10, kind: 'min', group: 'focus' },
    { key: 'vitd', label: 'Vitamina D', unit: 'µg', target: 5, kind: 'min', group: 'focus' },
    { key: 'mg', label: 'Magnesio', unit: 'mg', target: 375, kind: 'min', group: 'focus' },
    { key: 'se', label: 'Selenio', unit: 'µg', target: 55, kind: 'min', group: 'focus' },
    { key: 'omega3', label: 'Omega-3 EPA+DHA', unit: 'g', target: 0.25, kind: 'min', group: 'focus' },
    { key: 'k', label: 'Potassio', unit: 'mg', target: 2000, kind: 'min', group: 'focus' },
    { key: 'na', label: 'Sodio', unit: 'mg', target: 2400, kind: 'max', group: 'focus' },
    { key: 'b12', label: 'Vitamina B12', unit: 'µg', target: 2.5, kind: 'min', group: 'micro' },
    { key: 'folate', label: 'Folati', unit: 'µg', target: 200, kind: 'min', group: 'micro' },
    { key: 'fe', label: 'Ferro', unit: 'mg', target: 14, kind: 'min', group: 'micro' },
    { key: 'ca', label: 'Calcio', unit: 'mg', target: 800, kind: 'min', group: 'micro' },
    { key: 'vita', label: 'Vitamina A', unit: 'µg', target: 800, kind: 'min', group: 'micro' },
    { key: 'vitc', label: 'Vitamina C', unit: 'mg', target: 80, kind: 'min', group: 'micro' },
    { key: 'vite', label: 'Vitamina E', unit: 'mg', target: 12, kind: 'min', group: 'micro' },
    { key: 'vitk', label: 'Vitamina K', unit: 'µg', target: 75, kind: 'min', group: 'micro' },
    { key: 'b6', label: 'Vitamina B6', unit: 'mg', target: 1.4, kind: 'min', group: 'micro' },
    { key: 'choline', label: 'Colina', unit: 'mg', target: 400, kind: 'min', group: 'micro' },
    { key: 'p', label: 'Fosforo', unit: 'mg', target: 700, kind: 'min', group: 'micro' },
    { key: 'cu', label: 'Rame', unit: 'mg', target: 1, kind: 'min', group: 'micro' },
    { key: 'ala', label: 'Omega-3 ALA', unit: 'g', target: 1.1, kind: 'min', group: 'micro' },
    { key: 'chol', label: 'Colesterolo', unit: 'mg', target: null, kind: 'info', group: 'micro' },
    { key: 'trans', label: 'Grassi trans', unit: 'g', target: 2, kind: 'max', group: 'micro' }
  ];
  var NUT = {};
  NUTRIENTS.forEach(function (n) { NUT[n.key] = n; });
  var KEYS = NUTRIENTS.map(function (n) { return n.key; });
  var MACRO_KEYS = ['kcal', 'prot', 'carb', 'fat', 'fiber', 'sugar', 'sat'];
  // The micronutrients shown first: they are the ones that a diary with ordinary foods misses most often.
  var FOCUS_KEYS = ['zn', 'vitd', 'mg', 'se', 'omega3', 'k', 'na'];
  var REQUIRED = ['kcal', 'prot', 'carb', 'fat'];
  var AVG_KEYS = ['kcal', 'prot', 'carb', 'fat', 'fiber'];
  var MEALS = [
    { id: 'colazione', label: 'Colazione' }, { id: 'pranzo', label: 'Pranzo' },
    { id: 'cena', label: 'Cena' }, { id: 'spuntini', label: 'Spuntini' }
  ];
  var MEAL_IDS = MEALS.map(function (m) { return m.id; });
  var OFF_FIELDS = 'code,product_name,product_name_it,brands,nutriments,serving_quantity,serving_size';

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function isStr(s) { return typeof s === 'string' && s.trim() !== ''; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function str(s) { return typeof s === 'string' ? s : ''; }
  function nowOf(ms) { return isNum(ms) ? ms : Date.now(); }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toUTC(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fromUTC(t) {
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUTC(toUTC(s)) === s; }
  function addDays(s, n) { return fromUTC(toUTC(s) + n * DAY); }
  function isTime(s) {
    var m = typeof s === 'string' && /^(\d{2}):(\d{2})$/.exec(s);
    return !!m && +m[1] < 24 && +m[2] < 60;
  }

  function localTime(ms) {
    if (!isNum(ms) || ms <= 0) return null;
    var d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function defaultTargets() {
    var t = {};
    NUTRIENTS.forEach(function (n) { t[n.key] = n.target; });
    return t;
  }

  function normTargets(t) {
    var d = defaultTargets();
    if (!isObj(t)) return d;
    KEYS.forEach(function (k) {
      var v = t[k];
      if (isNum(v) && v > 0) d[k] = v;
      else if (v === null && NUT[k].target === null) d[k] = null;
    });
    return d;
  }

  function numMap(n) {
    var out = {};
    if (!isObj(n)) return out;
    Object.keys(n).forEach(function (k) { if (isNum(n[k])) out[k] = n[k]; });
    return out;
  }
  function normPor(por) {
    if (!Array.isArray(por)) return [];
    var out = [];
    por.forEach(function (p) {
      if (Array.isArray(p) && isStr(p[0]) && isNum(p[1]) && p[1] > 0) out.push([p[0].trim(), p[1]]);
    });
    return out;
  }
  function validGrams(g) { return isNum(g) && g > 0 && g <= MAX_GRAMS; }

  function normEntry(e, keyDate) {
    if (!isObj(e)) return null;
    var date = isDate(e.date) ? e.date : isDate(keyDate) ? keyDate : null;
    if (!date || !isStr(e.id) || !isStr(e.name) || !isStr(e.foodId)) return null;
    if (MEAL_IDS.indexOf(e.meal) < 0 || !validGrams(e.grams)) return null;
    return {
      id: e.id, date: date, meal: e.meal, foodId: e.foodId, name: e.name, brand: str(e.brand),
      grams: e.grams, n100: numMap(e.n100), time: isTime(e.time) ? e.time : null,
      createdAt: isNum(e.createdAt) ? e.createdAt : 0,
      updatedAt: isNum(e.updatedAt) ? e.updatedAt : null,
      src: isStr(e.src) ? e.src : null
    };
  }

  function normFood(f) {
    if (!isObj(f) || !isStr(f.id) || !isStr(f.name)) return null;
    var source = f.source === 'off' ? 'off' : 'custom';
    var out = {
      id: f.id, name: f.name.trim(), brand: str(f.brand).trim(),
      cat: isStr(f.cat) ? f.cat : (source === 'off' ? 'prodotto' : 'personale'),
      source: source,
      barcode: isStr(f.barcode) ? f.barcode : (isNum(f.barcode) ? String(f.barcode) : null),
      n: numMap(f.n), por: normPor(f.por), edited: f.edited === true,
      updatedAt: isNum(f.updatedAt) ? f.updatedAt : 0
    };
    if (Array.isArray(f.alias)) out.alias = f.alias.filter(isStr);
    return out;
  }

  function normUsage(u, name) {
    if (!isObj(u) || !isNum(u.count) || u.count < 1) return null;
    return {
      count: u.count, lastUsed: isNum(u.lastUsed) ? u.lastUsed : 0,
      lastGrams: validGrams(u.lastGrams) ? u.lastGrams : null,
      name: isStr(u.name) ? u.name : str(name)
    };
  }

  function byCreated(a, b) { return a.createdAt - b.createdAt; }

  function emptyStore() { return { version: VERSION, app: '27 OS', kind: 'food', entries: {}, foods: {}, usage: {} }; }

  function normStore(raw) {
    var s = emptyStore();
    if (!isObj(raw)) return s;
    var seen = {};
    if (isObj(raw.entries)) {
      Object.keys(raw.entries).sort().forEach(function (key) {
        var list = raw.entries[key];
        if (!Array.isArray(list)) return;
        list.forEach(function (e) {
          var n = normEntry(e, key);
          if (!n || seen[n.id]) return;
          seen[n.id] = true;
          (s.entries[n.date] = s.entries[n.date] || []).push(n);
        });
      });
      Object.keys(s.entries).forEach(function (d) { s.entries[d].sort(byCreated); });
    }
    if (isObj(raw.foods)) {
      Object.keys(raw.foods).forEach(function (k) {
        var f = normFood(raw.foods[k]);
        if (f) s.foods[f.id] = f;
      });
    }
    if (isObj(raw.usage)) {
      Object.keys(raw.usage).forEach(function (k) {
        var u = normUsage(raw.usage[k]);
        if (u && k) s.usage[k] = u;
      });
    }
    if (Array.isArray(raw.pending)) {
      var pend = raw.pending.filter(function (p) { return isObj(p) && isStr(p.id); }).slice(-20);
      if (pend.length) s.pending = pend;
    }
    if (isObj(raw.mealDone)) {
      var ids = Object.keys(raw.mealDone).filter(function (k) { return /^[\w-]{1,60}$/.test(k) && isNum(raw.mealDone[k]); });
      ids.sort(function (a, b) { return raw.mealDone[b] - raw.mealDone[a]; });
      if (ids.length) s.mealDone = {};
      ids.slice(0, 200).forEach(function (k) { s.mealDone[k] = raw.mealDone[k]; });
    }
    return s;
  }

  function ensure(store) {
    if (!isObj(store)) return false;
    if (!isObj(store.entries)) store.entries = {};
    if (!isObj(store.foods)) store.foods = {};
    if (!isObj(store.usage)) store.usage = {};
    return true;
  }

  function scale(n100, grams) {
    var f = (Number(grams) || 0) / 100;
    var out = {};
    if (!isObj(n100)) return out;
    KEYS.forEach(function (k) {
      if (k === 'omega3') return;
      if (isNum(n100[k])) out[k] = n100[k] * f;
    });
    if (isNum(n100.epa) || isNum(n100.dha)) out.omega3 = ((isNum(n100.epa) ? n100.epa : 0) + (isNum(n100.dha) ? n100.dha : 0)) * f;
    else if (isNum(n100.omega3)) out.omega3 = n100.omega3 * f;
    return out;
  }

  function sumNutrients(list) {
    var sum = {}, unknown = {};
    KEYS.forEach(function (k) { sum[k] = 0; });
    (Array.isArray(list) ? list : []).forEach(function (o) {
      o = isObj(o) ? o : {};
      KEYS.forEach(function (k) {
        if (isNum(o[k])) sum[k] += o[k];
        else unknown[k] = (unknown[k] || 0) + 1;
      });
    });
    sum._unknown = unknown;
    return sum;
  }
  function entryNutrients(e) { return isObj(e) ? scale(e.n100, e.grams) : {}; }

  function nf(v, d) {
    var r = Math.round(Math.abs(v) * Math.pow(10, d)) / Math.pow(10, d);
    var parts = r.toFixed(d).split('.');
    var s = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d > 0 ? ',' + parts[1] : '');
    return (v < 0 && r !== 0 ? '-' : '') + s;
  }
  function fmtInt(n) { return nf(isNum(n) ? n : 0, 0); }

  function fmt(v, key) {
    if (!isNum(v)) return '–';
    var n = NUT[key];
    if (!n) return nf(v, 1);
    var d = key === 'omega3' ? 2 : (n.unit === 'kcal' || n.unit === 'mg') ? 0 : 1;
    return nf(v, d) + ' ' + n.unit;
  }

  function guessMeal(hour) {
    var h = isNum(hour) ? hour : new Date().getHours();
    return h < 11 ? 'colazione' : h < 16 ? 'pranzo' : h < 19 ? 'spuntini' : 'cena';
  }

  function rand4() {
    var s = '';
    for (var i = 0; i < 4; i++) s += Math.floor(Math.random() * 36).toString(36);
    return s;
  }
  function findEntry(store, id) {
    if (!isObj(store) || !isObj(store.entries) || !isStr(id)) return null;
    var dates = Object.keys(store.entries);
    for (var i = 0; i < dates.length; i++) {
      var list = store.entries[dates[i]];
      if (!Array.isArray(list)) continue;
      for (var j = 0; j < list.length; j++) {
        if (list[j] && list[j].id === id) return { entry: list[j], date: dates[i] };
      }
    }
    return null;
  }
  function newEntryId(store, nowMs) {
    var id;
    do { id = 'e-' + Math.floor(nowMs).toString(36) + '-' + rand4(); } while (findEntry(store, id));
    return id;
  }
  function insertEntry(store, e) {
    var list = store.entries[e.date] = store.entries[e.date] || [];
    list.push(e);
    list.sort(byCreated);
  }
  function removeEntry(store, date, id) {
    var list = store.entries[date];
    if (!Array.isArray(list)) return false;
    var i = list.findIndex(function (e) { return e && e.id === id; });
    if (i < 0) return false;
    list.splice(i, 1);
    if (!list.length) delete store.entries[date];
    return true;
  }
  function touchUsage(store, foodId, grams, name, nowMs) {
    var u = isObj(store.usage[foodId]) ? store.usage[foodId] : null;
    store.usage[foodId] = {
      count: (u && isNum(u.count) ? u.count : 0) + 1, lastUsed: nowMs, lastGrams: grams, name: name
    };
  }

  function addEntry(store, o, nowMs, id) {
    if (!ensure(store) || !isObj(o)) return null;
    var food = o.food;
    if (!isDate(o.date) || MEAL_IDS.indexOf(o.meal) < 0 || !validGrams(o.grams)) return null;
    if (!isObj(food) || !isStr(food.id) || !isStr(food.name)) return null;
    var now = nowOf(nowMs);
    if (id !== undefined && id !== null) {
      if (!isStr(id) || findEntry(store, id)) return null;
    } else id = newEntryId(store, now);
    var e = {
      id: id, date: o.date, meal: o.meal, foodId: food.id, name: food.name.trim(), brand: str(food.brand).trim(),
      grams: o.grams, n100: numMap(food.n), time: isTime(o.time) ? o.time : null,
      createdAt: now, updatedAt: null, src: null
    };
    insertEntry(store, e);
    touchUsage(store, e.foodId, e.grams, e.name, now);

    if (food.source === 'off' && !store.foods[food.id]) {
      var f = normFood(food);
      if (f) store.foods[f.id] = f;
    }
    return e;
  }

  function updateEntry(store, id, patch, nowMs) {
    var hit = findEntry(store, id);
    if (!hit || !isObj(patch)) return null;
    if (has(patch, 'grams') && !validGrams(patch.grams)) return null;
    if (has(patch, 'meal') && MEAL_IDS.indexOf(patch.meal) < 0) return null;
    if (has(patch, 'date') && !isDate(patch.date)) return null;
    var e = hit.entry;
    if (has(patch, 'grams')) e.grams = patch.grams;
    if (has(patch, 'meal')) e.meal = patch.meal;
    if (has(patch, 'date') && patch.date !== hit.date) {
      removeEntry(store, hit.date, id);
      e.date = patch.date;
      insertEntry(store, e);
    }
    e.updatedAt = nowOf(nowMs);
    return e;
  }

  function deleteEntry(store, id) {
    var hit = findEntry(store, id);
    return hit ? removeEntry(store, hit.date, id) : false;
  }

  function entriesOn(store, date) {
    if (!isObj(store) || !isObj(store.entries) || !Array.isArray(store.entries[date])) return [];
    return store.entries[date].filter(isObj).slice().sort(byCreated);
  }
  function mealEntries(store, date, meal) {
    return entriesOn(store, date).filter(function (e) { return e.meal === meal; });
  }

  function repeatMeal(store, fromDate, toDate, meal, nowMs, idFn) {
    if (!ensure(store) || !isDate(fromDate) || !isDate(toDate) || MEAL_IDS.indexOf(meal) < 0) return [];
    var src = mealEntries(store, fromDate, meal);
    var now = nowOf(nowMs);
    var out = [];
    src.forEach(function (s, i) {
      var id = typeof idFn === 'function' ? idFn(i, s) : null;
      if (!isStr(id) || findEntry(store, id)) id = newEntryId(store, now);
      var e = {
        id: id, date: toDate, meal: meal, foodId: s.foodId, name: s.name, brand: str(s.brand),
        grams: s.grams, n100: numMap(s.n100), time: isTime(s.time) ? s.time : null,
        createdAt: now + i, updatedAt: null, src: null
      };
      insertEntry(store, e);
      touchUsage(store, e.foodId, e.grams, e.name, now);
      out.push(e);
    });
    return out;
  }

  function newCustomFood(o, nowMs, id) {
    if (!isObj(o) || !isStr(o.name) || !isObj(o.n)) return null;
    var n = numMap(o.n);
    if (!REQUIRED.every(function (k) { return isNum(n[k]); })) return null;
    var code = cleanBarcode(o.barcode);
    var fid = code ? 'off:' + code
      : 'custom:' + (isStr(id) ? id : Math.floor(nowOf(nowMs)).toString(36) + '-' + rand4());
    return {
      id: fid, name: o.name.trim(), brand: str(o.brand).trim(), cat: 'personale', source: 'custom',
      barcode: code || null, n: n, por: normPor(o.por), edited: false, updatedAt: nowOf(nowMs)
    };
  }

  function saveFood(store, food, nowMs) {
    if (!ensure(store) || !isObj(food)) return null;
    var copy = {};
    Object.keys(food).forEach(function (k) { copy[k] = food[k]; });
    if (!isStr(copy.id)) copy.id = 'custom:' + Math.floor(nowOf(nowMs)).toString(36) + '-' + rand4();
    var f = normFood(copy);
    if (!f) return null;
    if (f.source === 'off') f.edited = true;
    f.updatedAt = nowOf(nowMs);
    store.foods[f.id] = f;
    return f;
  }

  function deleteFood(store, id) {
    if (!isObj(store) || !isObj(store.foods) || !isStr(id) || !has(store.foods, id)) return false;
    delete store.foods[id];
    return true;
  }
  function byName(a, b) {
    var x = normalize(a.name), y = normalize(b.name);
    return x < y ? -1 : x > y ? 1 : 0;
  }

  function customFoods(store) {
    if (!isObj(store) || !isObj(store.foods)) return [];
    return Object.keys(store.foods).map(function (k) { return store.foods[k]; })
      .filter(function (f) { return isObj(f) && isStr(f.name) && (f.source === 'custom' || (f.source === 'off' && f.edited === true)); })
      .sort(byName);
  }

  function normalize(s) {
    return String(s === null || s === undefined ? '' : s)
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/['’`]/g, ' ')
      .replace(/[^a-z0-9%\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function prepareBase(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (f) {
      if (!isObj(f) || !isStr(f.id) || !isStr(f.name)) return;
      var c = {};
      Object.keys(f).forEach(function (k) { c[k] = f[k]; });
      c.n = numMap(f.n);
      c.por = normPor(f.por);
      c.alias = Array.isArray(f.alias) ? f.alias.filter(isStr) : [];
      c.brand = str(f.brand);
      c.source = 'base';
      out.push(c);
    });
    return out;
  }
  function storeFoods(store) {
    return isObj(store) && isObj(store.foods)
      ? Object.keys(store.foods).map(function (k) { return store.foods[k]; }).filter(function (f) { return isObj(f) && isStr(f.id) && isStr(f.name); })
      : [];
  }

  function findFood(base, store, id) {
    if (!isStr(id)) return null;
    if (isObj(store) && isObj(store.foods) && isObj(store.foods[id])) return store.foods[id];
    var list = Array.isArray(base) ? base : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function usageCount(store, id) {
    var u = isObj(store) && isObj(store.usage) ? store.usage[id] : null;
    return isObj(u) && isNum(u.count) ? u.count : 0;
  }

  function search(base, store, query, limit) {
    var q = normalize(query);
    var words = q.split(' ').filter(Boolean);
    if (!words.length) return [];
    var lim = isNum(limit) && limit > 0 ? limit : 30;
    var mine = storeFoods(store), mineIds = {};
    mine.forEach(function (f) { mineIds[f.id] = true; });
    var all = (Array.isArray(base) ? base : []).filter(function (f) { return isObj(f) && isStr(f.name) && !mineIds[f.id]; }).concat(mine);
    var results = [];
    all.forEach(function (food) {
      var name = normalize(food.name);
      var nameTok = name.split(' ');
      var allTok = normalize([food.name].concat(Array.isArray(food.alias) ? food.alias : [], [str(food.brand)]).join(' ')).split(' ');
      var hit = function (toks) { return function (w) { return toks.some(function (t) { return t.indexOf(w) === 0; }); }; };
      if (!words.every(hit(allTok))) return;
      var score = name.indexOf(q) === 0 ? 3 : words.every(hit(nameTok)) ? 2 : 1;
      results.push({ food: food, score: score, usage: usageCount(store, food.id) });
    });
    results.sort(function (a, b) { return b.score - a.score || b.usage - a.usage || a.food.name.length - b.food.name.length; });
    return results.slice(0, lim).map(function (r) { return r.food; });
  }

  function usageList(store, base, limit, cmp) {
    if (!isObj(store) || !isObj(store.usage)) return [];
    var lim = isNum(limit) && limit > 0 ? limit : 15;
    var out = [];
    Object.keys(store.usage).forEach(function (id) {
      var u = store.usage[id];
      if (!isObj(u) || !isNum(u.count) || u.count < 1) return;
      var food = findFood(base, store, id);
      if (!food) return;
      out.push({ food: food, lastGrams: validGrams(u.lastGrams) ? u.lastGrams : null, count: u.count, lastUsed: isNum(u.lastUsed) ? u.lastUsed : 0 });
    });
    out.sort(cmp);
    return out.slice(0, lim);
  }

  function recent(store, base, limit) {
    return usageList(store, base, limit, function (a, b) { return b.lastUsed - a.lastUsed || b.count - a.count; });
  }
  function frequent(store, base, limit) {
    return usageList(store, base, limit, function (a, b) { return b.count - a.count || b.lastUsed - a.lastUsed; });
  }

  function mapOFF(p, nowMs) {
    if (!isObj(p) || p.code === undefined || p.code === null || String(p.code).trim() === '') return null;
    var code = String(p.code).trim();
    var nutr = isObj(p.nutriments) ? p.nutriments : {};
    var get = function (k, factor) {
      var v = nutr[k + '_100g'];
      if (v === undefined || v === null || v === '') return undefined;
      var num = Number(v);
      return isFinite(num) ? num * (factor || 1) : undefined;
    };
    var n = {};
    var set = function (key, v) { if (v !== undefined) n[key] = Math.round(v * 1000) / 1000; };
    var first = function (a, b) { return a !== undefined ? a : b; };

    var kcal = get('energy-kcal');
    if (kcal === undefined) {
      var kj = first(get('energy-kj'), get('energy'));
      if (kj !== undefined) kcal = kj / 4.184;
    }
    set('kcal', kcal);

    var grams = { prot: 'proteins', carb: 'carbohydrates', sugar: 'sugars', fat: 'fat', sat: 'saturated-fat', fiber: 'fiber',
      trans: 'trans-fat', dha: 'docosahexaenoic-acid', epa: 'eicosapentaenoic-acid', ala: 'alpha-linolenic-acid' };
    Object.keys(grams).forEach(function (k) { set(k, get(grams[k])); });

    var na = get('sodium', 1000);
    if (na !== undefined) set('na', na);
    else { var salt = get('salt'); if (salt !== undefined) set('na', salt * 400); }

    var toMg = { k: 'potassium', ca: 'calcium', fe: 'iron', mg: 'magnesium', zn: 'zinc', p: 'phosphorus', cu: 'copper',
      chol: 'cholesterol', vitc: 'vitamin-c', vite: 'vitamin-e', b6: 'vitamin-b6' };
    Object.keys(toMg).forEach(function (k) { set(k, get(toMg[k], 1000)); });
    var toUg = { vitd: 'vitamin-d', b12: 'vitamin-b12', se: 'selenium', vita: 'vitamin-a', vitk: 'vitamin-k' };
    Object.keys(toUg).forEach(function (k) { set(k, get(toUg[k], 1e6)); });
    set('folate', first(get('folates', 1e6), get('vitamin-b9', 1e6)));

    var qty = Number(p.serving_quantity);
    var size = isStr(p.serving_size) ? p.serving_size.trim() : '';
    var por = qty > 0 && isFinite(qty) ? [['1 porzione' + (size ? ' (' + size + ')' : ''), qty]] : [];
    var brands = Array.isArray(p.brands) ? p.brands.join(',') : str(p.brands);
    var name = (str(p.product_name_it) || str(p.product_name)).trim() || 'Prodotto ' + code;
    return {
      id: 'off:' + code, name: name, brand: brands.split(',')[0].trim(), cat: 'prodotto', source: 'off',
      barcode: code, n: n, por: por, edited: false, updatedAt: nowOf(nowMs)
    };
  }
  function missingRequired(food) {
    var n = isObj(food) && isObj(food.n) ? food.n : {};
    return REQUIRED.filter(function (k) { return !isNum(n[k]); });
  }
  function isIncomplete(food) { return missingRequired(food).length > 0; }
  function parseJSON(text) {
    if (isObj(text)) return text;
    if (typeof text !== 'string') return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  function parseOffSearch(text, nowMs) {
    var d = parseJSON(text);
    if (!isObj(d)) return [];
    var list = Array.isArray(d.hits) ? d.hits : Array.isArray(d.products) ? d.products : [];
    var out = [];
    list.forEach(function (p) {
      if (!isObj(p) || p.code === undefined || p.code === null || p.code === '') return;
      var f = mapOFF(p, nowMs);
      if (f && isNum(f.n.kcal)) out.push(f);
    });
    return out;
  }

  function parseOffProduct(text, code, nowMs) {
    var d = parseJSON(text);
    if (!isObj(d) || (d.status !== 1 && d.status !== 'success') || !isObj(d.product)) return null;
    var p = {};
    Object.keys(d.product).forEach(function (k) { p[k] = d.product[k]; });
    if (p.code === undefined || p.code === null || p.code === '') p.code = code;
    return mapOFF(p, nowMs);
  }
  function cleanBarcode(s) {
    if (typeof s !== 'string' && !isNum(s)) return '';
    var c = String(s).replace(/\D/g, '');
    return c.length >= 6 && c.length <= 14 ? c : '';
  }

  function focusStatus(totals, unknown, targets) {
    var t = normTargets(targets), tot = isObj(totals) ? totals : {}, unk = isObj(unknown) ? unknown : {};
    var out = {};
    FOCUS_KEYS.forEach(function (k) {
      var value = isNum(tot[k]) ? tot[k] : 0;
      var target = t[k];
      var kind = NUT[k].kind;
      var ok = target === null ? true : kind === 'max' ? value <= target : value >= target;
      out[k] = { value: value, target: target, kind: kind, pct: target ? value / target : null, ok: ok, unknown: isNum(unk[k]) ? unk[k] : 0 };
    });
    return out;
  }
  function daySum(list, date, t) {
    if (!list.length) return null;
    var scaled = list.map(entryNutrients);
    var sum = sumNutrients(scaled);
    var unknown = sum._unknown;
    var totals = {};
    KEYS.forEach(function (k) { totals[k] = sum[k]; });
    var meals = {}, logged = 0;
    MEALS.forEach(function (m) {
      meals[m.id] = { id: m.id, label: m.label, count: 0, kcal: 0, prot: 0, items: [] };
    });
    list.forEach(function (e, i) {
      var s = scaled[i], m = meals[e.meal];
      var kcal = isNum(s.kcal) ? s.kcal : 0, prot = isNum(s.prot) ? s.prot : 0;
      m.count++; m.kcal += kcal; m.prot += prot;
      m.items.push({ id: e.id, name: e.name, brand: str(e.brand), grams: e.grams, kcal: kcal, prot: prot });
    });
    MEAL_IDS.forEach(function (id) { if (meals[id].count) logged++; });
    var focus = focusStatus(totals, unknown, t);
    return {
      date: date, count: list.length, mealsLogged: logged, meals: meals, totals: totals, unknown: unknown,
      focus: focus, focusOk: FOCUS_KEYS.every(function (k) { return focus[k].ok; })
    };
  }

  function validOn(store, date) {
    return entriesOn(store, date).filter(function (e) {
      return MEAL_IDS.indexOf(e.meal) >= 0 && validGrams(e.grams) && isStr(e.id);
    });
  }
  function dayTotals(store, date, targets) {
    if (!isDate(date)) return null;
    return daySum(validOn(store, date), date, normTargets(targets));
  }
  function buildIndex(store, targets) {
    var t = normTargets(targets);
    var idx = { version: VERSION, targets: t, days: {} };
    if (!isObj(store) || !isObj(store.entries)) return idx;
    Object.keys(store.entries).sort().forEach(function (d) {
      if (!isDate(d)) return;
      var s = daySum(validOn(store, d), d, t);
      if (s) idx.days[d] = s;
    });
    return idx;
  }

  function changedDates(prevIndex, nextIndex) {
    var a = isObj(prevIndex) && isObj(prevIndex.days) ? prevIndex.days : {};
    var b = isObj(nextIndex) && isObj(nextIndex.days) ? nextIndex.days : {};
    var all = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (d) { all[d] = true; });
    return Object.keys(all).filter(function (d) {
      return JSON.stringify(a[d] === undefined ? null : a[d]) !== JSON.stringify(b[d] === undefined ? null : b[d]);
    }).sort();
  }

  function rangeAverages(index, from, to) {
    if (!isObj(index) || !isObj(index.days)) return null;
    var lo = isDate(from) ? from : '0000-00-00', hi = isDate(to) ? to : '9999-12-31';
    var acc = { kcal: 0, prot: 0, carb: 0, fat: 0, fiber: 0 }, n = 0;
    Object.keys(index.days).forEach(function (d) {
      var s = index.days[d];
      if (d < lo || d > hi || !isObj(s) || !isObj(s.totals)) return;
      n++;
      AVG_KEYS.forEach(function (k) { acc[k] += isNum(s.totals[k]) ? s.totals[k] : 0; });
    });
    if (!n) return null;
    var out = { days: n };
    AVG_KEYS.forEach(function (k) { out[k] = acc[k] / n; });
    return out;
  }

  function cleanWeights(weights) {
    var byDate = {};
    (Array.isArray(weights) ? weights : []).forEach(function (w) {
      if (isObj(w) && isDate(w.date) && isNum(w.kg) && w.kg > 0) byDate[w.date] = w.kg;
    });
    return Object.keys(byDate).sort().map(function (d) { return { date: d, kg: byDate[d] }; });
  }

  function movingAverage(weights, days) {
    var n = isNum(days) && days >= 1 ? Math.floor(days) : 7;
    var s = cleanWeights(weights);
    return s.map(function (cur) {
      var start = addDays(cur.date, -(n - 1));
      var win = s.filter(function (w) { return w.date >= start && w.date <= cur.date; });
      return { date: cur.date, kg: cur.kg, avg: win.reduce(function (t, w) { return t + w.kg; }, 0) / win.length };
    });
  }

  function weeklyRate(weights) {
    var ma = movingAverage(weights, 7);
    if (ma.length < 2) return null;
    var latest = ma[ma.length - 1];
    var limit = addDays(latest.date, -7);
    var past = ma.filter(function (r) { return r.date <= limit; });
    if (!past.length) return null;
    var prev = past[past.length - 1];
    var daysBetween = (toUTC(latest.date) - toUTC(prev.date)) / DAY;
    var diff = (latest.avg - prev.avg) * 7 / daysBetween;
    return { kgPerWeek: diff, pctPerWeek: diff / prev.avg * 100 };
  }

  var FOOD = {
    VERSION: VERSION, NUTRIENTS: NUTRIENTS, NUT: NUT, KEYS: KEYS, MACRO_KEYS: MACRO_KEYS, FOCUS_KEYS: FOCUS_KEYS,
    REQUIRED: REQUIRED, MEALS: MEALS, MEAL_IDS: MEAL_IDS, OFF_FIELDS: OFF_FIELDS, MAX_GRAMS: MAX_GRAMS,
    isNum: isNum, isDate: isDate, addDays: addDays, defaultTargets: defaultTargets, normTargets: normTargets,
    emptyStore: emptyStore, normStore: normStore, scale: scale, sumNutrients: sumNutrients, entryNutrients: entryNutrients,
    fmtInt: fmtInt, fmt: fmt, guessMeal: guessMeal,
    addEntry: addEntry, updateEntry: updateEntry, deleteEntry: deleteEntry, findEntry: findEntry,
    entriesOn: entriesOn, mealEntries: mealEntries, repeatMeal: repeatMeal,
    newCustomFood: newCustomFood, saveFood: saveFood, deleteFood: deleteFood, customFoods: customFoods,
    normalize: normalize, prepareBase: prepareBase, findFood: findFood, search: search, recent: recent, frequent: frequent,
    mapOFF: mapOFF, missingRequired: missingRequired, isIncomplete: isIncomplete,
    parseOffSearch: parseOffSearch, parseOffProduct: parseOffProduct, cleanBarcode: cleanBarcode,
    focusStatus: focusStatus, dayTotals: dayTotals, buildIndex: buildIndex, changedDates: changedDates,
    rangeAverages: rangeAverages, movingAverage: movingAverage, weeklyRate: weeklyRate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FOOD;
  if (root) root.FOOD = FOOD;
})(typeof window !== 'undefined' ? window : null);
