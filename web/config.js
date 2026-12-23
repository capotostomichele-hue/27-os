/*
 * 27 OS: the values a new installation starts from.
 *
 * To make the app yours, leave this file alone and put only what you want to change in web/config.local.js. Git ignores
 * that file, and ./setup.sh can write it for you:
 *
 *   window.OS27_LOCAL = {
 *     startDate: '2027-01-01',
 *     city: 'Torino',
 *     targets: { kcal: 2200, protein: 100 },
 *     vault: { root: '/Users/you/Documents/Notes' }
 *   };
 *
 * What you change inside the app (habits, targets, timetable, exams, goals, people) is saved with your data and always wins
 * over these values.
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    // First day that counts: earlier days are never "missed". Empty: the day you open the app for the first time.
    startDate: '',

    // Where you live. An event in another city is read as a trip.
    city: 'Roma',

    // Where the sun rises and sets behind the cards, for example { lat: 45.07, lon: 7.69 }. Empty: from the time zone of the Mac.
    sky: {},

    targets: {
      kcal: 2000,        // daily goal: EU reference intake for an average adult
      band: 150,         // the day is good between kcal - band and kcal + band
      maintenance: 0,    // proposed when a phase ends; 0 means kcal + 300 (kcal - 300 after a phase of growth)
      protein: 50        // grams: EU reference intake
    },

    // Your paces, shown next to the running plan: { easy: '7:00/km', steady: '6:15/km', floor: '6:00/km', floorSec: 360 }. A run faster
    // than floorSec (seconds per km) gets a warning. Empty: no paces and no warning.
    run: { easy: '', steady: '', floor: '', floorSec: 0 },

    // One notice when the waist grows this many cm over the first measure of the phase. 0: no notice.
    waistAlert: 0,

    // Races and other training events: [{ date: '2027-05-30', title: 'Mezza maratona', replaces: 'Legs' }].
    // replaces is optional: the gym session that the race takes the place of.
    races: [],

    // The project tab: one thing you follow besides university (a job, a club, a thesis, a side project).
    project: {
      name: 'Progetto',
      match: ['progetto'],   // words that link a deadline or an event to the project
      contact: ''            // the person you usually meet about it
    },

    // Notes read from an Obsidian vault, relative to its root. examples/vault shows their format.
    vault: {
      root: '',
      daily: 'Diario/Giornaliere/',
      weekly: 'Diario/Settimanali/',
      deadlines: 'Scadenze.md',
      university: 'Università.md',
      project: 'Progetto.md',
      trip: 'Viaggio.md',
      briefing: 'Briefing/'
    }
  };

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function usable(v, model) {
    if (v == null || typeof v !== typeof model || Array.isArray(v) !== Array.isArray(model)) return false;
    return typeof v !== 'number' || (isFinite(v) && v >= 0);
  }
  function merge(base, own) {
    var out = {};
    Object.keys(base).forEach(function (k) {
      var v = isObj(own) ? own[k] : undefined;
      out[k] = isObj(base[k]) ? merge(base[k], v) : usable(v, base[k]) ? v : base[k];
    });
    return out;
  }

  var own = (root && root.OS27_LOCAL) || (typeof globalThis !== 'undefined' && globalThis.OS27_LOCAL) || null;
  var CONFIG = merge(DEFAULTS, own);
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(CONFIG.startDate)) CONFIG.startDate = '';
  if (!CONFIG.city.trim()) CONFIG.city = DEFAULTS.city;
  var sky = own && own.sky;
  if (isObj(sky) && typeof sky.lat === 'number' && typeof sky.lon === 'number' && Math.abs(sky.lat) <= 90 && Math.abs(sky.lon) <= 180) {
    CONFIG.sky = { lat: sky.lat, lon: sky.lon };
  }
  if (!(CONFIG.targets.kcal >= 1000)) CONFIG.targets.kcal = DEFAULTS.targets.kcal;

  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
  if (root) root.OS27 = CONFIG;
})(typeof window !== 'undefined' ? window : null);
