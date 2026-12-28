// Run with: node --test tests/travel-calc.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../docs/travel/calc.js');

let n = 0;
const trip = (end, ...stops) => ({ id: 't' + (++n), end, note: '', stops: stops.map(([country, from]) => ({ country, from, place: '' })) });
const opts = { today: '2026-06-15', countTravel: false };
const days = (t, o) => C.tripDays(t, { ...opts, ...o }).size;

test('travel days are not counted', () => {
  assert.equal(days(trip('2026-03-10', ['FR', '2026-03-01'])), 8);
  assert.equal(days(trip('2026-03-10', ['FR', '2026-03-01']), { countTravel: true }), 10);
  assert.equal(days(trip('2026-09-23', ['FR', '2026-09-22'])), 0); // Home Office example
  assert.equal(days(trip('2026-03-01', ['FR', '2026-03-01'])), 0);
});
test('UK, Jersey and Isle of Man are not absences', () => {
  for (const c of ['GB', 'JE', 'IM', 'GG']) assert.equal(days(trip('2026-03-10', [c, '2026-03-01'])), 0);
  assert.equal(days(trip('2026-03-10', ['IE', '2026-03-01'])), 8);
});
test('UK stops either side of a foreign stay', () => {
  // London 1st, Paris 3rd, London 7th, home 10th: whole days in France are 4, 5, 6
  assert.equal(days(trip('2026-03-10', ['GB', '2026-03-01'], ['FR', '2026-03-03'], ['GB', '2026-03-07'])), 3);
});
test('foreign to foreign is one absence; a UK stop splits it', () => {
  assert.equal(days(trip('2026-03-10', ['FR', '2026-03-01'], ['ES', '2026-03-05'])), 8);
  const split = trip('2026-03-10', ['FR', '2026-03-01'], ['GB', '2026-03-05'], ['ES', '2026-03-05']);
  assert.equal(C.absences(split, opts.today).length, 2);
  assert.equal(days(split), 7);
});
test('open trips count up to yesterday, and not before they start', () => {
  assert.equal(days(trip('', ['FR', '2026-06-10'])), 4);
  assert.equal(days(trip('', ['FR', '2026-07-10'])), 0);
});
test('a trip over new year is split, and earlier years carry forward', () => {
  const rows = C.yearTotals([trip('2025-01-05', ['ZA', '2024-12-20']), trip('2026-02-10', ['FR', '2026-02-01'])], opts);
  assert.deepEqual(rows, [
    { year: 2024, before: 0, days: 11, total: 11 },
    { year: 2025, before: 11, days: 4, total: 15 },
    { year: 2026, before: 15, days: 8, total: 23 }
  ]);
});
test('leap day and clock changes', () => {
  assert.equal(days(trip('2024-03-02', ['FR', '2024-02-27'])), 3);
  assert.equal(days(trip('2026-03-31', ['FR', '2026-03-27'])), 3);
});
test('application limits use rolling windows', () => {
  const r = C.applicationCheck([trip('2021-07-05', ['FR', '2021-06-25']), trip('2026-02-10', ['FR', '2026-02-01'])], '2026-07-01', 5, opts.today);
  assert.equal(r.start, '2021-07-01');
  assert.equal(r.period, 4 + 8);
  assert.equal(r.lastYear, 8);
  assert.equal(r.awayAtStart, true);
});
test('validation', () => {
  const a = trip('2026-03-10', ['FR', '2026-03-01']);
  assert.equal(C.validate(a, [a]), '');
  assert.equal(C.validate(trip('2026-03-12', ['ES', '2026-03-10']), [a]), '');
  assert.match(C.validate(trip('2026-03-12', ['ES', '2026-03-09']), [a]), /overlap/);
  assert.match(C.validate(trip('2026-02-01', ['ES', '2026-02-09']), []), /return date/);
  assert.match(C.validate(trip('', ['ES', '2026-02-09'], ['FR', '2026-02-01']), []), /before the previous/);
  assert.match(C.validate(trip('', ['', '2026-02-09']), []), /country/);
});
test('backups round-trip and bad files are refused', () => {
  const trips = [trip('2026-03-10', ['FR', '2026-03-01'])];
  assert.deepEqual(C.readBackup(JSON.parse(JSON.stringify({ app: 'guernsey-travel-log', trips }))), trips);
  assert.equal(C.readBackup({ trips }), null);
  assert.equal(C.readBackup({ app: 'guernsey-travel-log', trips: [{ id: 'x', stops: [{}] }] }), null);
  assert.equal(C.readBackup({ app: 'guernsey-travel-log', trips: [{ id: 'x', stops: [null] }] }), null);
});
