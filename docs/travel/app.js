(function () {
  'use strict';
  const KEY = 'travellog.v1';
  const C = window.Calc;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Stored data ---------- */
  let state = { trips: [], countTravel: false, applyOn: '', route: 5, unsaved: false, lastBackup: '' };
  let loadFailed = false;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = Object.assign(state, JSON.parse(raw));
  } catch (e) { loadFailed = true; }

  function store(next) {
    // Never replace data we couldn't read.
    if (loadFailed) { toast('Saved data could not be read. Restore a backup first.'); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {
      toast('Could not save. This phone may be out of storage or in private browsing.');
      return false;
    }
    state = next;
    render();
    return true;
  }

  /* ---------- Formatting ---------- */
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const opts = () => ({ today: today(), countTravel: state.countTravel });
  const fmt = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const plural = (n) => n + (n === 1 ? ' day' : ' days');

  const names = new Intl.DisplayNames(['en-GB'], { type: 'region' });
  const HOME_NAMES = { GG: 'Guernsey, Alderney or Sark', GB: 'United Kingdom', JE: 'Jersey', IM: 'Isle of Man' };
  const countryName = (c) => HOME_NAMES[c] || (c ? names.of(c) : '');
  const CODES = ('AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GD GE GF GH GI GL GM GN GP GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WS XK YE YT ZA ZM ZW').split(' ')
    .map((c) => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1]));
  const option = (c, n, sel) => `<option value="${c}"${c === sel ? ' selected' : ''}>${esc(n)}</option>`;
  const countryOptions = (sel) => '<option value="">Choose</option>' +
    '<optgroup label="Not counted as days out">' + C.HOME.map((c) => option(c, HOME_NAMES[c], sel)).join('') + '</optgroup>' +
    '<optgroup label="Counted as days out">' + CODES.map(([c, n]) => option(c, n, sel)).join('') + '</optgroup>';
  const stopName = (s) => s.place ? `${s.place} (${countryName(s.country)})` : countryName(s.country);

  /* ---------- Screens ---------- */
  function render() {
    const o = opts();
    const rows = C.yearTotals(state.trips, o);
    const year = +o.today.slice(0, 4);
    const now = rows.find((r) => r.year === year);
    const all = C.allDays(state.trips, o);
    const planned = [...all].filter((d) => d >= C.toDay(o.today)).length;

    $('notice').innerHTML = loadFailed
      ? '<button class="notice" data-go="data">Your saved trips could not be read. Tap to restore a backup.</button>'
      : state.unsaved ? '<button class="notice" data-go="data">You have changes that aren\'t backed up. Tap to save a backup file.</button>' : '';

    $('hero').innerHTML = `<div>Days out of Guernsey and the UK in ${year}</div><div class="big">${now.days}</div>
      <dl><div><dt>Earlier years</dt><dd>${now.before}</dd></div>
      <div class="sum"><dt>Total</dt><dd>${now.total}</dd></div></dl>` +
      (planned ? `<small>All recorded trips include ${plural(planned)} still to come.</small>` : '');

    // Newest first, grouped by the year each trip started
    let html = '', group = '';
    [...state.trips].sort((a, b) => b.stops[0].from.localeCompare(a.stops[0].from)).forEach((t) => {
      const start = t.stops[0].from;
      if (start.slice(0, 4) !== group) {
        html += (group ? '</div>' : '') + `<h2>${start.slice(0, 4)}</h2><div class="card">`;
        group = start.slice(0, 4);
      }
      const n = C.tripDays(t, o).size;
      html += `<button class="trip" data-id="${esc(t.id)}"><span><b>${esc(t.stops.map(stopName).join(' → '))}</b>
        <small>${fmt(start)} to ${t.end ? fmt(t.end) : 'no return date yet'}${t.note ? '<br>' + esc(t.note) : ''}</small></span>
        <span class="n">${n}<small>${n === 1 ? 'day out' : 'days out'}</small></span></button>`;
    });
    $('tripList').innerHTML = html ? html + '</div>' : '<p class="empty">No trips yet. Add your past trips too, so your totals are complete.</p>';

    $('yearRows').innerHTML = [...rows].reverse().map((r) => `<tr><td>${r.year}</td><td>${r.before}</td><td>${r.days}</td><td>${r.total}</td></tr>`).join('');
    $('countNote').textContent = state.countTravel
      ? 'Travel days are included. You can change this under Backup.'
      : 'Only whole days away are counted, not the days you leave or come back.';

    $('applyOn').value = state.applyOn;
    $('route').value = state.route;
    if (C.isDate(state.applyOn)) {
      const r = C.applicationCheck(state.trips, state.applyOn, +state.route, o.today);
      const line = (label, from, n, max) => `<div class="limit${n > max ? ' over' : ''}"><div><span>${label}</span><b>${n} of ${max}</b></div>
        <small>From ${fmt(from)}. ${n > max ? plural(n - max) + ' over the limit' : plural(max - n) + ' left'}.</small></div>`;
      $('check').innerHTML = '<div class="card">' + line(`Last ${state.route} years`, r.start, r.period, r.periodLimit) +
        line('Last 12 months', r.yearStart, r.lastYear, r.lastYearLimit) + '</div>' +
        (r.awayAtStart ? `<p class="notice">You were away on ${fmt(r.start)}. You normally need to be in Guernsey or the UK on that day, so consider another application date.</p>` : '');
    } else $('check').innerHTML = '';

    $('countTravel').checked = state.countTravel;
    $('backupStatus').textContent = state.lastBackup ? `Last backup: ${fmt(state.lastBackup)}.` : 'No backup saved yet.';
  }

  function go(view) {
    ['trips', 'totals', 'data'].forEach((v) => { $('view-' + v).hidden = v !== view; });
    document.querySelectorAll('nav button').forEach((b) => {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    scrollTo(0, 0);
  }

  let toastTimer;
  function toast(msg) {
    $('toast').textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 5000);
  }

  /* ---------- Trip editor ---------- */
  let draft = null;
  function openEditor(trip) {
    draft = trip ? JSON.parse(JSON.stringify(trip))
      : { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), end: '', note: '', stops: [{ country: '', place: '', from: '' }] };
    $('edTitle').textContent = trip ? 'Edit trip' : 'New trip';
    $('edDelete').hidden = !trip;
    $('edEnd').value = draft.end;
    $('edNote').value = draft.note;
    $('edError').textContent = '';
    drawStops();
    $('editor').showModal();
    $('editor').scrollTop = 0;
  }

  function drawStops() {
    $('stops').innerHTML = draft.stops.map((s, i) => `<div class="stop-h"><h3>Destination${draft.stops.length > 1 ? ' ' + (i + 1) : ''}</h3>
      ${draft.stops.length > 1 ? `<button type="button" class="link" data-remove="${i}" aria-label="Remove destination ${i + 1}">Remove</button>` : ''}</div>
      <div class="card form" data-stop="${i}">
        <label class="field"><span>${i ? 'Travelled here on' : 'Left Guernsey on'}</span><input type="date" data-f="from" value="${esc(s.from)}"></label>
        <label class="field"><span>Country</span><select data-f="country">${countryOptions(s.country)}</select></label>
        <label class="field"><span>City or place</span><input type="text" data-f="place" value="${esc(s.place)}" placeholder="Optional" autocomplete="off"></label>
      </div>`).join('');
    preview();
  }

  function preview() {
    const ok = !C.validate(draft, []);
    $('preview').textContent = ok ? `${plural(C.tripDays(draft, opts()).size)} out of Guernsey and the UK${draft.end ? '' : ' so far'}` : '';
  }

  $('stops').addEventListener('input', (e) => {
    const box = e.target.closest('[data-stop]');
    if (!box) return;
    draft.stops[+box.dataset.stop][e.target.dataset.f] = e.target.value;
    preview();
  });
  $('stops').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const i = +b.dataset.remove;
    // The first destination's date is the day you left Guernsey, so keep it.
    if (i === 0 && draft.stops[0].from) draft.stops[1].from = draft.stops[0].from;
    draft.stops.splice(i, 1);
    drawStops();
  });
  $('addStop').addEventListener('click', () => {
    draft.stops.push({ country: '', place: '', from: '' });
    drawStops();
    $('stops').lastElementChild.scrollIntoView({ block: 'center' });
  });
  $('edEnd').addEventListener('input', (e) => { draft.end = e.target.value; preview(); });
  $('edNote').addEventListener('input', (e) => { draft.note = e.target.value; });
  $('edCancel').addEventListener('click', () => $('editor').close());
  $('edForm').addEventListener('submit', (e) => {
    e.preventDefault();
    draft.stops.forEach((s) => { s.place = s.place.trim(); });
    draft.note = draft.note.trim();
    const problem = C.validate(draft, state.trips);
    $('edError').textContent = problem;
    if (problem) { $('edError').scrollIntoView({ block: 'center' }); return; }
    const trips = state.trips.filter((t) => t.id !== draft.id).concat(draft);
    if (store({ ...state, trips, unsaved: true })) $('editor').close();
    else $('edError').textContent = 'This trip was not saved.';
  });
  $('edDelete').addEventListener('click', () => {
    if (!confirm('Delete this trip? This cannot be undone.')) return;
    if (store({ ...state, trips: state.trips.filter((t) => t.id !== draft.id), unsaved: true })) $('editor').close();
  });

  /* ---------- Backup and export ---------- */
  // Uses the phone's share sheet where there is one, otherwise a normal download.
  async function saveFile(name, type, text) {
    const file = new File([text], name, { type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }

  $('backup').addEventListener('click', async () => {
    if (loadFailed) { toast('There is nothing readable to back up.'); return; }
    const saved = state.trips;
    const text = JSON.stringify({ app: 'guernsey-travel-log', version: 1, trips: saved }, null, 2);
    if (await saveFile(`travel-log-${today()}.json`, 'application/json', text)) {
      store({ ...state, unsaved: state.trips !== saved, lastBackup: today() });
    }
  });

  $('restoreFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let trips = null;
    try { trips = C.readBackup(JSON.parse(await file.text())); } catch (err) { /* handled below */ }
    if (!trips) { toast('That file is not a Travel Log backup. Nothing was changed.'); return; }
    if ((state.trips.length || loadFailed) && !confirm(`Replace the ${state.trips.length} trips on this phone with the ${trips.length} in the backup?`)) return;
    loadFailed = false;
    if (store({ ...state, trips, unsaved: false })) toast(`Restored ${trips.length} ${trips.length === 1 ? 'trip' : 'trips'}.`);
  });

  $('csv').addEventListener('click', () => {
    const o = opts();
    // A leading quote stops spreadsheets running text as a formula.
    const cell = (v) => '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
    const lines = [['Left Guernsey/UK', 'Returned to Guernsey/UK', 'Destinations', 'Reason', 'Days out']];
    state.trips.flatMap((t) => C.absences(t, o.today).map((a) => ({ t, a })))
      .sort((x, y) => x.a.from.localeCompare(y.a.from))
      .forEach(({ t, a }) => lines.push([a.from, a.open ? '' : a.to, a.stops.map(stopName).join('; '), t.note, C.daysOf(a, o.countTravel).length]));
    if (lines.length === 1) { toast('There are no absences to export yet.'); return; }
    saveFile(`absences-${today()}.csv`, 'text/csv', '\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n'));
  });

  /* ---------- Wiring ---------- */
  document.querySelector('nav').addEventListener('click', (e) => { if (e.target.dataset.view) go(e.target.dataset.view); });
  $('notice').addEventListener('click', (e) => { if (e.target.dataset.go) go(e.target.dataset.go); });
  $('addTrip').addEventListener('click', () => openEditor(null));
  $('tripList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) openEditor(state.trips.find((t) => t.id === b.dataset.id));
  });
  $('applyOn').addEventListener('change', (e) => store({ ...state, applyOn: e.target.value }));
  $('route').addEventListener('change', (e) => store({ ...state, route: +e.target.value }));
  $('countTravel').addEventListener('change', (e) => store({ ...state, countTravel: e.target.checked }));
  // Refresh "today" when the app is reopened from the background.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
