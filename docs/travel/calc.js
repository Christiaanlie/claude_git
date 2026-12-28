/* Day-counting rules. No screen code here, so it can be tested with Node. */
(function (root) {
  'use strict';
  // For British nationality law these count as "in the UK", so days there are not absences.
  const HOME = ['GG', 'GB', 'JE', 'IM'];
  const DAY = 86400000;

  const toDay = (iso) => Date.parse(iso + 'T00:00:00Z') / DAY;
  const toISO = (day) => new Date(day * DAY).toISOString().slice(0, 10);
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
    !isNaN(Date.parse(s + 'T00:00:00Z')) && toISO(toDay(s)) === s;
  const isAway = (stop) => !HOME.includes(stop.country);

  /* Unbroken periods outside Guernsey/UK. Going straight from one foreign country to another
   * is one absence; a UK stop in between ends it. An open trip runs to today. */
  function absences(trip, today) {
    const last = trip.end || today;
    const out = [];
    let cur = null;
    trip.stops.forEach((s, i) => {
      const next = trip.stops[i + 1];
      const to = next ? next.from : last;
      if (!isAway(s)) { cur = null; return; }
      if (to < s.from) return; // open trip that has not started yet
      if (cur) { cur.to = to; cur.stops.push(s); }
      else { cur = { from: s.from, to, stops: [s], open: false }; out.push(cur); }
      if (!next && !trip.end) cur.open = true;
    });
    return out;
  }

  /* Day numbers counted for one absence. Whole days only, unless travel days are included. */
  function daysOf(a, countTravel) {
    const days = [];
    const edge = countTravel ? 0 : 1;
    for (let d = toDay(a.from) + edge; d <= toDay(a.to) - edge; d++) days.push(d);
    return days;
  }

  function tripDays(trip, opts) {
    const set = new Set();
    absences(trip, opts.today).forEach((a) => daysOf(a, opts.countTravel).forEach((d) => set.add(d)));
    return set;
  }

  // A set, so a day shared by two trips is only counted once.
  function allDays(trips, opts) {
    const set = new Set();
    trips.forEach((t) => tripDays(t, opts).forEach((d) => set.add(d)));
    return set;
  }

  function byYear(days) {
    const out = {};
    days.forEach((d) => { const y = +toISO(d).slice(0, 4); out[y] = (out[y] || 0) + 1; });
    return out;
  }

  /* One row per calendar year with the previous years' total carried forward. */
  function yearTotals(trips, opts) {
    const per = byYear(allDays(trips, opts));
    const years = [+opts.today.slice(0, 4)];
    trips.forEach((t) => {
      years.push(+t.stops[0].from.slice(0, 4));
      if (t.end) years.push(+t.end.slice(0, 4));
    });
    const rows = [];
    let carried = 0;
    for (let y = Math.min(...years); y <= Math.max(...years); y++) {
      const days = per[y] || 0;
      rows.push({ year: y, before: carried, days, total: carried + days });
      carried += days;
    }
    return rows;
  }

  function minusYears(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCFullYear(d.getUTCFullYear() - n);
    return d.toISOString().slice(0, 10);
  }

  /* Rolling limits looking back from the application date.
   * Always uses whole days, because that is how the limits are defined. */
  function applicationCheck(trips, applyOn, years, today) {
    const days = allDays(trips, { today, countTravel: false });
    const count = (from) => [...days].filter((d) => d >= toDay(from) && d < toDay(applyOn)).length;
    const start = minusYears(applyOn, years);
    const yearStart = minusYears(applyOn, 1);
    return {
      start, yearStart,
      period: count(start), periodLimit: years === 3 ? 270 : 450,
      lastYear: count(yearStart), lastYearLimit: 90,
      awayAtStart: days.has(toDay(start))
    };
  }

  /* Returns a message for the first problem, or ''. */
  function validate(trip, others) {
    if (!trip.stops.length) return 'Add at least one destination.';
    for (let i = 0; i < trip.stops.length; i++) {
      const s = trip.stops[i];
      const n = trip.stops.length > 1 ? ' ' + (i + 1) : '';
      if (!s.country) return `Choose a country for destination${n}.`;
      if (!isDate(s.from)) return i ? `Choose the date you travelled to destination${n}.` : 'Choose the travel start date.';
      if (i && s.from < trip.stops[i - 1].from) return `The date for destination${n} is before the previous one.`;
    }
    const start = trip.stops[0].from;
    if (trip.end && !isDate(trip.end)) return 'The return date is not valid.';
    if (trip.end && trip.end < trip.stops[trip.stops.length - 1].from) return 'The return date is before your last destination.';
    // Trips may share a day (back in the morning, off again in the evening) but not overlap.
    const end = trip.end || '9999-12-31';
    const clash = (others || []).find((o) => o.id !== trip.id &&
      start < (o.end || '9999-12-31') && o.stops[0].from < end);
    if (clash) return clash.end
      ? 'These dates overlap another trip you have saved.'
      : 'Another trip has no return date yet. Add its return date first.';
    return '';
  }

  /* Checks a backup file. Returns clean trips, or null if it isn't usable. */
  function readBackup(data) {
    if (!data || data.app !== 'guernsey-travel-log' || !Array.isArray(data.trips)) return null;
    const trips = [];
    for (const t of data.trips) {
      if (!t || !Array.isArray(t.stops) || t.stops.some((s) => !s)) return null;
      const trip = {
        id: String(t.id || ''), end: t.end || '', note: String(t.note || ''),
        stops: t.stops.map((s) => ({ country: String(s.country || ''), place: String(s.place || ''), from: s.from }))
      };
      if (!trip.id || trips.some((x) => x.id === trip.id) || validate(trip, trips) ||
          trip.stops.some((s) => !/^[A-Z]{2}$/.test(s.country))) return null;
      trips.push(trip);
    }
    return trips;
  }

  const api = { HOME, toDay, toISO, isDate, isAway, absences, daysOf, tripDays, allDays, byYear, yearTotals, applicationCheck, validate, readBackup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
