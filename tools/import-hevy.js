#!/usr/bin/env node
// Brings the workouts of Hevy into the Palestra tab: sessions, sets, warm-ups, supersets and notes, and the push, pull, legs
// cards taken from the latest sessions.
//
//   1. In Hevy: Settings, Export Data. It gives a workouts.csv; names and dates are read in English.
//   2. node tools/import-hevy.js workouts.csv              only shows what it would do
//   3. Close 27 OS, then: node tools/import-hevy.js workouts.csv --scrivi
//      writes gym.json, after a copy of the old one next to it. A different gym.json can be given after the CSV.
//
// It can run again on a newer export: the id of a session comes from its start time, so nothing is doubled.
// An exercise that is not in the lists below is reported and its sets are left out: add it to MAP (it is in the catalogue of the
// app, web/gym-catalog.js) or to EXTRA (it is not).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const GYM = require('../web/gym.js');

// Hevy name -> id in the catalogue
const MAP = {
  // chest
  'Bench Press (Barbell)': 'c001', 'Feet Up Bench Press (Barbell)': 'c001', 'Bench Press - Wide Grip (Barbell)': 'c002',
  'Incline Bench Press (Barbell)': 'c003', 'Decline Bench Press (Barbell)': 'c004', 'Floor Press (Barbell)': 'c005',
  'Bench Press (Dumbbell)': 'c006', 'Incline Bench Press (Dumbbell)': 'c008', 'Decline Bench Press (Dumbbell)': 'c009',
  'Dumbbell Squeeze Press': 'c010', 'Chest Fly (Dumbbell)': 'c011', 'Incline Chest Fly (Dumbbell)': 'c012', 'Pullover (Dumbbell)': 'c013',
  'Bench Press (Smith Machine)': 'c014', 'Incline Bench Press (Smith Machine)': 'c015', 'Chest Press (Machine)': 'c016',
  'Incline Chest Press (Machine)': 'c017', 'Decline Bench Press (Machine)': 'c018', 'Iso-Lateral Chest Press (Machine)': 'c019',
  'Butterfly (Pec Deck)': 'c020', 'Chest Fly (Machine)': 'c021', 'Cable Fly Crossovers': 'c022', 'Low Cable Fly Crossovers': 'c024',
  'Single Arm Cable Crossover': 'c025', 'Bench Press (Cable)': 'c027', 'Push Up': 'c028', 'Incline Push Ups': 'c030',
  'Decline Push Up': 'c031', 'Chest Dip': 'c032', 'Chest Dip (Weighted)': 'c032',
  // shoulders
  'Overhead Press (Barbell)': 'c034', 'Standing Military Press (Barbell)': 'c034', 'Seated Overhead Press (Barbell)': 'c035',
  'Push Press': 'c037', 'Single Arm Landmine Press (Barbell)': 'c038', 'Front Raise (Barbell)': 'c039', 'Upright Row (Barbell)': 'c040',
  'Shoulder Press (Dumbbell)': 'c041', 'Seated Overhead Press (Dumbbell)': 'c041', 'Overhead Press (Dumbbell)': 'c042',
  'Arnold Press (Dumbbell)': 'c044', 'Lateral Raise (Dumbbell)': 'c045', 'Seated Lateral Raise (Dumbbell)': 'c046',
  'Front Raise (Dumbbell)': 'c048', 'Rear Delt Reverse Fly (Dumbbell)': 'c049', 'Chest Supported Reverse Fly (Dumbbell)': 'c050',
  'Upright Row (Dumbbell)': 'c051', 'Overhead Press (Smith Machine)': 'c053', 'Seated Shoulder Press (Machine)': 'c054',
  'Shoulder Press (Machine Plates)': 'c055', 'Lateral Raise (Machine)': 'c056', 'Rear Delt Reverse Fly (Machine)': 'c057',
  'Lateral Raise (Cable)': 'c058', 'Front Raise (Cable)': 'c060', 'Rear Delt Reverse Fly (Cable)': 'c061',
  'Reverse Fly Single Arm (Cable)': 'c062', 'Face Pull': 'c063', 'Upright Row (Cable)': 'c064', 'Pike Pushup': 'c069',
  'Handstand Push Up': 'c070', 'Plate Front Raise': 'c071', 'Kettlebell Shoulder Press': 'c072',
  // back
  'Pull Up': 'c073', 'Pull Up (Weighted)': 'c074', 'Wide Pull Up': 'c075', 'Chin Up': 'c077', 'Chin Up (Weighted)': 'c078', 'Muscle Up': 'c079',
  'Pull Up (Assisted)': 'c080', 'Pull Up (Band)': 'c081', 'Dead Hang': 'c082', 'Scapular Pull Ups': 'c083', 'Lat Pulldown (Cable)': 'c084',
  'Lat Pulldown - Close Grip (Cable)': 'c086', 'Reverse Grip Lat Pulldown (Cable)': 'c087', 'Single Arm Lat Pulldown': 'c089',
  'Lat Pulldown (Machine)': 'c091', 'Straight Arm Lat Pulldown (Cable)': 'c092', 'Rope Straight Arm Pulldown': 'c093', 'Pullover (Machine)': 'c095',
  'Bent Over Row (Barbell)': 'c097', 'Pendlay Row (Barbell)': 'c099', 'T Bar Row': 'c100', 'Dumbbell Row': 'c102', 'Bent Over Row (Dumbbell)': 'c103',
  'Chest Supported Incline Row (Dumbbell)': 'c104', 'Renegade Row (Dumbbell)': 'c105', 'Seated Cable Row - V Grip (Cable)': 'c106',
  'Seated Cable Row - Bar Wide Grip': 'c107', 'Single Arm Cable Row': 'c109', 'Seated Row (Machine)': 'c111', 'Iso-Lateral Row (Machine)': 'c112',
  'Iso-Lateral Low Row': 'c115', 'Iso-Lateral High Row (Machine)': 'c116', 'Inverted Row': 'c118', 'Low Row (Suspension)': 'c119',
  'Shrug (Barbell)': 'c121', 'Shrug (Dumbbell)': 'c122', 'Shrug (Smith Machine)': 'c123', 'Shrug (Machine)': 'c124', 'Shrug (Cable)': 'c125',
  'Deadlift (Barbell)': 'c128', 'Rack Pull': 'c130', 'Deadlift (Trap bar)': 'c131', 'Back Extension (Hyperextension)': 'c133',
  'Back Extension (Weighted Hyperextension)': 'c134', 'Back Extension (Machine)': 'c135', 'Reverse Hyperextension': 'c136', 'Good Morning (Barbell)': 'c138',
  // biceps
  'Bicep Curl (Barbell)': 'c139', '21s Bicep Curl': 'c139', 'EZ Bar Biceps Curl': 'c140', 'Preacher Curl (Barbell)': 'c141', 'Reverse Curl (Barbell)': 'c142',
  'Bicep Curl (Dumbbell)': 'c144', 'Seated Incline Curl (Dumbbell)': 'c147', 'Hammer Curl (Dumbbell)': 'c148', 'Cross Body Hammer Curl': 'c150',
  'Concentration Curl': 'c151', 'Preacher Curl (Dumbbell)': 'c152', 'Spider Curl (Dumbbell)': 'c153', 'Zottman Curl (Dumbbell)': 'c154',
  'Reverse Curl (Dumbbell)': 'c155', 'Bicep Curl (Cable)': 'c156', 'Single Arm Curl (Cable)': 'c157', 'Hammer Curl (Cable)': 'c158', 'Rope Cable Curl': 'c158',
  'Behind the Back Curl (Cable)': 'c159', 'Overhead Curl (Cable)': 'c160', 'Reverse Curl (Cable)': 'c162', 'Bicep Curl (Machine)': 'c163',
  'Preacher Curl (Machine)': 'c164',
  // triceps and forearms
  'Bench Press - Close Grip (Barbell)': 'c165', 'JM Press (Barbell)': 'c166', 'Skullcrusher (Barbell)': 'c167', 'Triceps Extension (Barbell)': 'c169',
  'Skullcrusher (Dumbbell)': 'c170', 'Triceps Extension (Dumbbell)': 'c171', 'Single Arm Tricep Extension (Dumbbell)': 'c172',
  'Triceps Kickback (Dumbbell)': 'c173', 'Triceps Pushdown': 'c175', 'Triceps Rope Pushdown': 'c176', 'Triceps Pressdown': 'c177',
  'Reverse Bar Grip Triceps Pushdown': 'c178', 'Single Arm Triceps Pushdown (Cable)': 'c179', 'Overhead Triceps Extension (Cable)': 'c180',
  'Triceps Extension (Cable)': 'c180', 'Triceps Kickback (Cable)': 'c183', 'Triceps Extension (Machine)': 'c185', 'Seated Dip Machine': 'c186',
  'Chest Dip (Assisted)': 'c187', 'Triceps Dip (Assisted)': 'c187', 'Triceps Dip': 'c189', 'Triceps Dip (Weighted)': 'c190', 'Bench Dip': 'c191',
  'Ring Dips': 'c192', 'Diamond Push Up': 'c193', 'Push Up - Close Grip': 'c193', 'Seated Palms Up Wrist Curl': 'c194',
  'Seated Wrist Extension (Barbell)': 'c195', 'Wrist Roller': 'c199', 'Farmers Walk': 'c202',
  // core
  'Crunch': 'c204', 'Crunch (Weighted)': 'c204', 'Decline Crunch': 'c205', 'Decline Crunch (Weighted)': 'c205', 'Reverse Crunch': 'c206',
  'Oblique Crunch': 'c207', 'Bicycle Crunch': 'c208', 'Bicycle Crunch Raised Legs': 'c208', 'Sit Up': 'c209', 'Sit Up (Weighted)': 'c209',
  'Crunch (Machine)': 'c210', 'Cable Crunch': 'c211', 'Hanging Leg Raise': 'c213', 'Hanging Knee Raise': 'c214', 'Leg Raise Parallel Bars': 'c215',
  'Knee Raise Parallel Bars': 'c215', 'Lying Leg Raise': 'c216', 'V Up': 'c217', 'Toe Touch': 'c217', 'Toes to Bar': 'c218', 'Flutter Kicks': 'c219',
  'L-Sit Hold': 'c221', 'Plank': 'c222', 'Side Plank': 'c223', 'Dead Bug': 'c224', 'Bird Dog': 'c225', 'Ab Wheel': 'c227',
  'Russian Twist (Weighted)': 'c228', 'Russian Twist (Bodyweight)': 'c228', 'Torso Rotation': 'c229', 'Cable Twist (Up to down)': 'c230',
  'Cable Twist (Down to up)': 'c231', 'Cable Core Palloff Press': 'c232', 'Side Bend (Dumbbell)': 'c233',
  // legs
  'Squat (Barbell)': 'c235', 'Front Squat': 'c237', 'Box Squat (Barbell)': 'c238', 'Overhead Squat': 'c239', 'Zercher Squat': 'c240',
  'Squat (Smith Machine)': 'c241', 'Squat (Dumbbell)': 'c243', 'Goblet Squat': 'c244', 'Kettlebell Goblet Squat': 'c245', 'Belt Squat (Machine)': 'c246',
  'Hack Squat (Machine)': 'c247', 'Pendulum Squat (Machine)': 'c249', 'Leg Press (Machine)': 'c250', 'Leg Press Horizontal (Machine)': 'c251',
  'Single Leg Press (Machine)': 'c252', 'Leg Extension (Machine)': 'c255', 'Single Leg Extensions': 'c256', 'Squat (Bodyweight)': 'c257',
  'Pistol Squat': 'c258', 'Jump Squat': 'c259', 'Box Jump': 'c260', 'Sissy Squat (Weighted)': 'c261', 'Wall Sit': 'c262', 'Lunge (Barbell)': 'c263',
  'Reverse Lunge (Barbell)': 'c264', 'Lunge (Dumbbell)': 'c266', 'Reverse Lunge (Dumbbell)': 'c267', 'Walking Lunge (Dumbbell)': 'c268',
  'Split Squat (Dumbbell)': 'c269', 'Bulgarian Split Squat (Dumbbell)': 'c270', 'Bulgarian Split Squat': 'c270', 'Lunge': 'c274', 'Dumbbell Step Up': 'c276',
  'Romanian Deadlift (Barbell)': 'c277', 'Romanian Deadlift (Dumbbell)': 'c278', 'Straight Leg Deadlift': 'c280',
  'Single Leg Romanian Deadlift (Dumbbell)': 'c281', 'Lying Leg Curl (Machine)': 'c282', 'Seated Leg Curl (Machine)': 'c283', 'Standing Leg Curls': 'c284',
  'Nordic Hamstrings Curls': 'c287', 'Glute Ham Raise': 'c288', 'Kettlebell Swing': 'c290', 'Sumo Deadlift': 'c291', 'Sumo Squat (Dumbbell)': 'c292',
  'Hip Thrust (Barbell)': 'c293', 'Hip Thrust (Smith Machine)': 'c294', 'Hip Thrust (Machine)': 'c295', 'Single Leg Hip Thrust': 'c296',
  'Glute Bridge': 'c298', 'Single Leg Glute Bridge': 'c299', 'Standing Cable Glute Kickbacks': 'c300', 'Glute Kickback (Machine)': 'c301',
  'Rear Kick (Machine)': 'c301', 'Glute Kickback on Floor': 'c302', 'Cable Pull Through': 'c303', 'Hip Abduction (Machine)': 'c304',
  'Hip Adduction (Machine)': 'c305', 'Lateral Leg Raises': 'c308',
  // calves
  'Standing Calf Raise (Machine)': 'c310', 'Seated Calf Raise': 'c311', 'Calf Extension (Machine)': 'c311', 'Calf Press (Machine)': 'c312',
  'Standing Calf Raise (Smith)': 'c314', 'Standing Calf Raise (Barbell)': 'c315', 'Standing Calf Raise (Dumbbell)': 'c316',
  'Single Leg Standing Calf Raise (Dumbbell)': 'c317', 'Standing Calf Raise': 'c318',
  // whole body
  'Power Clean': 'c320', 'Hang Clean': 'c321', 'Clean and Jerk': 'c322', 'Thruster (Barbell)': 'c323', 'Kettlebell Turkish Get Up': 'c324', 'Burpee': 'c325',
  'Battle Ropes': 'c326', 'Sled Push': 'c327'
};
// Hevy name -> [name in the app, equipment, first muscle, other muscles]. Added to the custom exercises only when the file has them.
const EXTRA = {
  'Floor Press (Dumbbell)': ['Floor press con manubri', 'manubri', 'petto', ['tricipiti', 'spalle']],
  'Decline Chest Fly (Dumbbell)': ['Croci con manubri su panca declinata', 'manubri', 'petto', ['spalle']],
  'Seated Chest Flys (Cable)': ['Croci ai cavi da seduto', 'cavi', 'petto', ['spalle']],
  'Plate Press': ['Spinte con disco', 'altro', 'petto', ['spalle', 'tricipiti']],
  'Single Arm Lateral Raise (Cable)': ['Alzate laterali a un cavo', 'cavi', 'spalle', []],
  'Seated Cable Row - Bar Grip': ['Pulley basso con barra', 'cavi', 'dorsali', ['alta_schiena', 'bicipiti']],
  'Landmine Row': ['Landmine row', 'bilanciere', 'dorsali', ['alta_schiena', 'bicipiti']],
  'Meadows Rows (Barbell)': ['Meadows row', 'bilanciere', 'dorsali', ['alta_schiena', 'bicipiti']],
  'Gorilla Row (Kettlebell)': ['Gorilla row con kettlebell', 'kettlebell', 'dorsali', ['alta_schiena', 'bicipiti']],
  'Kneeling Pulldown (band)': ['Pulldown in ginocchio con elastico', 'altro', 'dorsali', ['bicipiti']],
  'Band Pullaparts': ['Aperture con elastico', 'altro', 'alta_schiena', ['spalle']],
  'Lying Neck Curls (Weighted)': ['Neck curl da sdraiato', 'altro', 'alta_schiena', []],
  'Lying Neck Extension (Weighted)': ['Estensioni del collo da sdraiato', 'altro', 'alta_schiena', []],
  'Drag Curl': ['Drag curl', 'bilanciere', 'bicipiti', ['avambracci']],
  'Spider Curl (Barbell)': ['Spider curl con bilanciere', 'bilanciere', 'bicipiti', ['avambracci']],
  'Waiter Curl (Dumbbell)': ['Waiter curl', 'manubri', 'bicipiti', ['avambracci']],
  'Behind the Back Bicep Wrist Curl (Barbell)': ['Curl dei polsi dietro la schiena', 'bilanciere', 'avambracci', []],
  'Dragon Flag': ['Dragon flag', 'corpo', 'addome', []],
  'Deadlift (Smith Machine)': ['Stacco al multipower', 'multipower', 'femorali', ['glutei', 'lombari']],
  'Sumo Squat (Kettlebell)': ['Squat sumo con kettlebell', 'kettlebell', 'glutei', ['quadricipiti', 'adduttori']],
  'Curtsy Lunge (Dumbbell)': ['Affondi incrociati con manubri', 'manubri', 'glutei', ['quadricipiti', 'adduttori']],
  'Lateral Band Walks': ['Passi laterali con elastico', 'altro', 'glutei', ['adduttori']],
  'Single Leg Standing Calf Raise (Machine)': ['Calf in piedi a una gamba', 'macchina', 'polpacci', []]
};
// no sets and no weights: left out
const CARDIO = ['Aerobics', 'Air Bike', 'Boxing', 'Climbing', 'Cycling', 'Elliptical Trainer', 'HIIT', 'Hiking', 'Jump Rope', 'Pilates', 'Rowing Machine',
  'Running', 'Skating', 'Skiing', 'Snowboarding', 'Spinning', 'Stair Machine', 'Stair Machine (Floors)', 'Stair Machine (Steps)', 'Stretching', 'Swimming',
  'Treadmill', 'Walking', 'Warm Up', 'Yoga'];
const LEGS = ['quadricipiti', 'femorali', 'glutei', 'polpacci', 'adduttori'], PUSH = ['petto', 'spalle', 'tricipiti'], PULL = ['dorsali', 'alta_schiena', 'bicipiti', 'avambracci'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function csv(txt) {
  const rows = []; let row = [], f = '', q = false;
  txt = txt.replace(/^\uFEFF/, '');
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c !== '"') f += c; else if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

// '5 Jan 2030, 18:30', local time -> milliseconds
function when(s) {
  const m = /^(\d{1,2}) (\w{3}) (\d{4}), (\d{1,2}):(\d{2})$/.exec(s), k = m ? MONTHS.indexOf(m[2]) : -1;
  return k < 0 ? NaN : new Date(+m[3], k, +m[1], +m[4], +m[5]).getTime();
}
const num = (s) => (s === '' || s == null || !isFinite(+s) ? null : +s);

function convert(txt, store, now) {
  const rows = csv(txt), rep = { found: 0, sets: 0, cardio: 0, odd: [], unknown: {}, empty: 0 };
  if (!rows.length || !('exercise_title' in rows[0])) throw new Error('non è il CSV degli allenamenti di Hevy');
  let cat = GYM.normCat(store.cfg.cat); const catRev = cat.rev, added = {};
  const used = Object.keys(GYM.usage(store.sessions));
  const idOf = (t) => {
    if (Object.hasOwn(MAP, t)) return MAP[t];
    if (Object.hasOwn(added, t)) return added[t];
    if (!Object.hasOwn(EXTRA, t)) return null;
    const m = EXTRA[t], old = cat.custom.find((c) => GYM.norm(c.name) === GYM.norm(m[0]));
    if (old) return (added[t] = old.id);
    let n = 1; while (cat.custom.some((c) => c.id === 'u' + n) || used.includes('u' + n)) n++;
    if (cat.custom.length >= GYM.LIMITS.custom) return null;
    cat = GYM.normCat({ rev: GYM.nextRev(catRev, now), hidden: cat.hidden, custom: cat.custom.concat({ id: 'u' + n, name: m[0], eq: m[1], m: [m[2]], m2: m[3] }) });
    return (added[t] = 'u' + n);
  };
  const by = new Map();
  rows.forEach((r) => { const k = r.start_time + '|' + r.title; if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
  rep.found = by.size;
  const out = [];
  by.forEach((l) => {
    const start = when(l[0].start_time), end = when(l[0].end_time), ex = [], g = {};
    if (!isFinite(start)) { rep.odd.push('data ' + l[0].start_time); return; }
    let prev = null;
    l.forEach((r) => {
      if (CARDIO.includes(r.exercise_title)) { rep.cardio++; prev = null; return; }
      const e = idOf(r.exercise_title);
      if (!e) { rep.unknown[r.exercise_title] = (rep.unknown[r.exercise_title] || 0) + 1; return; }
      const time = GYM.find(e, cat).time === true, n = time ? num(r.duration_seconds) || num(r.reps) : num(r.reps);
      let kg = num(r.weight_kg);
      if (kg && r.exercise_title.endsWith('(Assisted)')) kg = -Math.abs(kg); // in the app the help of the machine is a negative weight
      if (n == null || n < 1 || n > (time ? GYM.LIMITS.secs : GYM.LIMITS.reps) || (kg != null && kg > GYM.LIMITS.kgMax)) {
        rep.odd.push([r.start_time, r.exercise_title, (kg == null ? '–' : kg) + ' × ' + (n == null ? '–' : n)].join(' · ')); return;
      }
      const key = r.exercise_title + '|' + r.superset_id;
      if (key !== prev || +r.set_index === 0) {
        const x = { e, s: [] };
        if (r.superset_id !== '') x.g = g[r.superset_id] = g[r.superset_id] || Object.keys(g).length + 1;
        if (r.exercise_notes) x.n = r.exercise_notes;
        ex.push(x); prev = key;
      }
      ex[ex.length - 1].s.push([kg, n, r.set_type === 'warmup' ? 1 : 0]); rep.sets++;
    });
    if (!ex.length) { rep.empty++; return; }
    out.push({ id: GYM.newId(start), rev: 1, start, end: isFinite(end) ? end : start, plan: 'libera', note: l[0].description || '', ex });
  });
  out.sort((a, b) => a.start - b.start);

  // push, pull or legs when more than half of the sets are of those muscles, otherwise a free session
  out.forEach((s) => {
    const n = { push: 0, pull: 0, legs: 0 }; let tot = 0;
    s.ex.forEach((x) => {
      const m = GYM.find(x.e, cat).m[0], k = PUSH.includes(m) ? 'push' : PULL.includes(m) ? 'pull' : LEGS.includes(m) ? 'legs' : null;
      tot += x.s.length; if (k) n[k] += x.s.length;
    });
    const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    if (n[top] > tot / 2) s.plan = top;
  });

  // cards: the latest session of each kind and, if there is one, the latest with mostly other exercises (A and B)
  const ids = (s) => [...new Set(s.ex.map((x) => x.e))];
  const like = (a, b) => { const i = a.filter((e) => b.includes(e)).length; return i / (a.length + b.length - i); };
  const cards = {}, day = (s) => (new Date(s.start).getDay() + 6) % 7;
  ['push', 'pull', 'legs'].forEach((p) => {
    const l = out.filter((s) => s.plan === p && s.ex.length >= 4).reverse(), a = l[0], b = a && l.find((s) => like(ids(s), ids(a)) < 0.4);
    if (!a) return;
    const two = b ? [a, b].sort((x, y) => day(x) - day(y) || x.start - y.start) : [a];
    cards[p] = two[0]; if (two[1]) cards[p + '2'] = two[1];
    if (two[1]) l.concat(out.filter((s) => s.plan === p && s.ex.length < 4)).forEach((s) => {
      if (like(ids(s), ids(two[1])) > like(ids(s), ids(two[0]))) s.plan = p + '2';
    });
  });

  let plans = GYM.normPlans(store.cfg.plans);
  const rev = GYM.nextRev(plans.rev, now);
  Object.keys(cards).forEach((p) => { plans = GYM.planFrom(Object.assign({}, cards[p], { plan: p, ex: GYM.normGroups(cards[p].ex) }), plans, rev); });
  let st = Object.assign({}, store, { cfg: { plans, cat: cat.rev > catRev ? cat : store.cfg.cat } });
  const c = { changed: 0, duplicate: 0, stale: 0, invalid: 0 }, ready = [];
  const have = new Map(store.sessions.map((s) => [s.id, s]));
  out.forEach((s) => {
    const n = GYM.normSession(s, st.cfg.cat);
    if (!n) c.invalid++; else if (have.has(n.id)) c.duplicate++; else { c.changed++; ready.push(n); }
  });
  st.sessions = GYM.mergeSessions(store.sessions, ready);
  return { store: st, rep, count: c, cards, cat };
}

function main() {
  const a = process.argv.slice(2), write = a.includes('--scrivi'), f = a.filter((x) => x !== '--scrivi');
  if (!f[0]) { console.error('uso: node tools/import-hevy.js workouts.csv [gym.json] [--scrivi]'); process.exit(2); }
  const file = f[1] || path.join(os.homedir(), 'Library/Application Support/OS27/gym.json');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', store = old ? GYM.normStore(JSON.parse(old)) : GYM.emptyStore();
  const r = convert(fs.readFileSync(f[0], 'utf8'), store, Date.now()), nm = (e) => GYM.find(e, r.cat).name;
  console.log(`${r.rep.found} sedute nel file: ${r.count.changed} nuove, ${r.count.duplicate} già presenti, ${r.rep.empty} solo cardio, ${r.count.invalid} non valide. ${r.rep.sets} serie; ${r.rep.cardio} righe di cardio lasciate fuori.`);
  Object.keys(r.cards).forEach((p) => {
    const s = r.store.cfg.plans;
    console.log(`\n${GYM.planLabel(p, s)} (dal ${GYM.localDay(r.cards[p].start)}): ${s[p].map(nm).join(', ')}` + ((s.ss[p] || []).length ? '\n  superserie: ' + s.ss[p].map((g) => g.map(nm).join(' + ')).join('; ') : ''));
  });
  if (Object.keys(r.rep.unknown).length) console.log('\nSenza corrispondenza:', r.rep.unknown);
  if (r.rep.odd.length) console.log(`\nSerie saltate (${r.rep.odd.length}):\n  ` + r.rep.odd.slice(0, 20).join('\n  '));
  if (!write) { console.log('\nProva: non ho scritto niente. Aggiungi --scrivi.'); return; }
  const txt = JSON.stringify(r.store);
  if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== old) throw new Error('gym.json è cambiato nel frattempo: rilancia');
  if (old) fs.writeFileSync(file.replace(/\.json$/, '') + '.before-hevy-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json', old);
  fs.writeFileSync(file + '.tmp', txt); fs.renameSync(file + '.tmp', file);
  console.log(`\nScritto ${file} (${Math.round(txt.length / 1024)} KB).`);
}
module.exports = { convert, csv, when, MAP, EXTRA, CARDIO };
if (require.main === module) {
  try { main(); } catch (e) { console.error('Errore: ' + e.message); process.exit(1); }
}
