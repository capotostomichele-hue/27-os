// Every test starts from this configuration, whatever is in web/config.local.js. The people, exams and numbers are invented.
'use strict';
process.env.TZ = 'Europe/Rome';
globalThis.OS27_LOCAL = {
  startDate: '2027-01-04',
  city: 'Torino',
  targets: { kcal: 2400, protein: 120 },
  races: [{ date: '2027-02-21', title: 'Mezza maratona', replaces: 'Legs' }],
  project: { name: 'Podcast', match: ['podcast'], contact: 'Giada' },
  vault: { project: 'Podcast.md', trip: 'Viaggio a Lisbona.md' }
};
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const web = name => require(path.join(ROOT, 'web', name + '.js'));
const AB = web('logic');

const START = '2027-01-04';                       // a monday
const at = (day, time) => new Date(day + 'T' + (time || '12:00')).getTime();
const newState = () => AB.defaultState(START);
const set = (s, day, id, v) => { (s.entries[day] = s.entries[day] || {})[id] = v; return s; };
const event = (id, title, start, end, kind, more) => Object.assign({ id, cal: 'Test', title, start, end, allDay: start.length === 10, location: '', kind, how: 'regola', why: '' }, more);
const agenda = events => ({ updated: '2027-01-20T08:00:00', ok: true, error: null, calendars: [], events });

module.exports = { ROOT, AB, web, START, at, newState, set, event, agenda };
