(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);
  const tm = (t) => V().timeToMinutes(t);

  function defaults() {
    const ref = S().getRefDate();
    return { from: V().addDaysToDate(ref, -9), to: ref, vehicle: 'All', driver: 'All', site: 'All', tripType: 'All', group: 'vehicle', page: 1 };
  }

  function filterBar(state, extra = '') {
    return `
      <div class="enterprise-card mb-3 p-3 no-print">
        <div class="row g-2 align-items-end">
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rFrom">From</label><input type="date" id="rFrom" class="form-control form-control-sm" value="${esc(state.from)}"></div>
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rTo">To</label><input type="date" id="rTo" class="form-control form-control-sm" value="${esc(state.to)}"></div>
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rVeh">Vehicle</label><select id="rVeh" class="form-select form-select-sm"><option value="All">All</option>${S().peek('vehicles').map(v => `<option value="${v.id}" ${state.vehicle === v.id ? 'selected' : ''}>${esc(v.make + ' ' + v.model)}</option>`).join('')}</select></div>
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rDrv">Driver</label><select id="rDrv" class="form-select form-select-sm"><option value="All">All</option>${S().getAllDriversWithUsers().map(d => `<option value="${d.id}" ${state.driver === d.id ? 'selected' : ''}>${esc(d.full_name)}</option>`).join('')}</select></div>
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rSite">Site</label><select id="rSite" class="form-select form-select-sm"><option value="All">All</option>${S().getSites().map(l => `<option value="${l.id}" ${state.site === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
          <div class="col-md-2"><label class="form-label small fw-semibold" for="rCat">Category</label><select id="rCat" class="form-select form-select-sm"><option value="All">All</option>${S().peek('tripTypes').map(t => `<option value="${t.id}" ${state.tripType === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
          ${extra}
        </div>
      </div>`;
  }

  function wire(container, state, render) {
    const map = { rFrom: 'from', rTo: 'to', rVeh: 'vehicle', rDrv: 'driver', rSite: 'site', rCat: 'tripType', rGroup: 'group' };
    Object.entries(map).forEach(([id, k]) => container.querySelector('#' + id)?.addEventListener('change', e => { state[k] = e.target.value; state.page = 1; render(); }));
    container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));
  }

  function header(title, subtitle, label) {
    return global.UI.pageHeader({
      title, subtitle, breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Reports' }, { label }],
      actionsHtml: `<a href="#/settings/scheduled-reports" class="btn btn-outline-secondary btn-sm">Schedule</a><button type="button" id="repPdfBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-printer me-1"></i>PDF</button><button type="button" id="repXlsBtn" class="btn btn-primary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Excel</button>`
    });
  }

  // One record per run or trip, with planned and actual minutes.
  function records(state) {
    const empTypeId = (S().peek('tripTypes').find(t => /employee transport/i.test(t.name)) || {}).id;
    const out = [];
    const siteOf = (locIds, vehId) => {
      const sites = S().getSites().map(s => s.id);
      const hit = locIds.find(l => sites.includes(l));
      if (hit) return hit;
      const v = S().peek('vehicles').find(x => x.id === vehId);
      return v ? v.base_site_id : null;
    };
    S().peek('dailyTransportRuns').forEach(r => {
      if (r.date < state.from || r.date > state.to) return;
      const stops = S().peek('dailyTransportRunStops').filter(s => s.run_id === r.id).sort((a, b) => a.sequence - b.sequence);
      const locs = stops.map(s => s.location_id);
      out.push({ kind: 'run', id: r.id, ref: r.run_number, title: r.name, trip_type_id: empTypeId, category: 'Staff run', date: r.date, ps: r.planned_start, pe: r.planned_end, as: r.actual_start, ae: r.actual_end, from: locs[0], to: locs[locs.length - 1], locs, vehicle_id: r.vehicle_id, driver_id: r.driver_id, status: r.status, site: siteOf([], r.vehicle_id), pax: r.passenger_count });
    });
    S().peek('jobs').forEach(j => {
      if (j.date < state.from || j.date > state.to) return;
      out.push({ kind: 'trip', id: j.id, ref: j.trip_number, title: S().getTripTypeName(j.trip_type_id), trip_type_id: j.trip_type_id, category: S().getTripTypeName(j.trip_type_id), date: j.date, ps: (j.planned_start || '').slice(11, 16), pe: (j.expected_end || '').slice(11, 16), as: j.actual_start ? j.actual_start.slice(11, 16) : null, ae: j.actual_end ? j.actual_end.slice(11, 16) : null, from: j.start_location_id, to: j.end_location_id, locs: [j.start_location_id, j.end_location_id], vehicle_id: j.vehicle_id, driver_id: j.driver_id, status: j.status, site: siteOf([j.end_location_id, j.start_location_id], j.vehicle_id), pax: j.passenger_count, priority: j.priority });
    });
    return out.filter(r => {
      if (state.vehicle !== 'All' && r.vehicle_id !== state.vehicle) return false;
      if (state.driver !== 'All' && r.driver_id !== state.driver) return false;
      if (state.tripType !== 'All' && r.trip_type_id !== state.tripType) return false;
      if (state.site !== 'All' && r.site !== state.site && !r.locs.includes(state.site)) return false;
      return true;
    }).sort((a, b) => a.date.localeCompare(b.date) || String(a.ps).localeCompare(String(b.ps)));
  }

  function usedMinutes(r) {
    if (!['Completed', 'On Trip'].includes(r.status) || !r.as) return 0;
    const s = tm(r.as);
    let e = r.ae ? tm(r.ae) : (r.date === S().getRefDate() ? S().getNowMinutes() : tm(r.pe));
    if (e < s) e += 1440;
    return Math.max(0, e - s);
  }

  function printAndExcel(container, title, rows, cols) {
    container.querySelector('#repPdfBtn').addEventListener('click', () => window.print());
    container.querySelector('#repXlsBtn').addEventListener('click', () => global.ExportService.exportToExcel(`${title.toLowerCase().replace(/[^a-z]+/g, '_')}.xlsx`, title.slice(0, 28), rows, cols));
  }

  // ---------------- Vehicle utilisation ----------------
  global.Router.register('/reports/utilisation', ({ container }) => {
    const state = defaults();
    function render() {
      const recs = records(state).filter(r => ['Completed', 'On Trip'].includes(r.status));
      const win = S().peekSettings().working_window;
      const winH = (tm(win.end) - tm(win.start)) / 60;
      const days = V().eachDate(state.from, state.to).filter(d => S().isoWeekday(d) !== 7).length || 1;
      const vehicles = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).filter(v => state.vehicle === 'All' || v.id === state.vehicle);
      const totalMin = recs.reduce((a, r) => a + usedMinutes(r), 0) || 1;
      const keyOf = {
        vehicle: r => r.vehicle_id, vclass: r => (S().peek('vehicles').find(v => v.id === r.vehicle_id) || {}).vehicle_class || 'Passenger',
        site: r => r.site, category: r => r.category, driver: r => r.driver_id
      }[state.group];
      const labelOf = {
        vehicle: k => S().getVehicleFullLabel(k), vclass: k => k, site: k => S().getLocationName(k), category: k => k, driver: k => S().getDriverName(k)
      }[state.group];
      const keys = state.group === 'vehicle' ? vehicles.map(v => v.id) : [...new Set(recs.map(keyOf))];
      const rows = keys.map(k => {
        const rr = recs.filter(r => keyOf(r) === k);
        const mins = rr.reduce((a, r) => a + usedMinutes(r), 0);
        const nVeh = state.group === 'vehicle' ? 1 : (state.group === 'vclass' ? vehicles.filter(v => (v.vehicle_class || 'Passenger') === k).length : 0);
        const avail = nVeh ? nVeh * winH * days : null;
        const vehIds = state.group === 'vehicle' ? [k] : (state.group === 'vclass' ? vehicles.filter(v => (v.vehicle_class || 'Passenger') === k).map(v => v.id) : []);
        const odo = S().peek('vehicleOdometerLogs').filter(o => vehIds.includes(o.vehicle_id) && o.date >= state.from && o.date <= state.to);
        const km = odo.filter(o => o.end_km != null).reduce((a, o) => a + Math.max(0, o.end_km - o.start_km), 0);
        const missing = odo.filter(o => o.end_km == null && o.date < S().getRefDate()).length;
        return {
          label: labelOf(k) || '—', hours: mins / 60, perDay: mins / 60 / days, avail, idle: avail !== null ? Math.max(0, avail - mins / 60) : null,
          pct: avail ? Math.min(100, (mins / 60 / avail) * 100) : null, share: (mins / totalMin) * 100, count: rr.length, km: vehIds.length ? km : null, missing
        };
      }).sort((a, b) => b.hours - a.hours);
      const showUtil = ['vehicle', 'vclass'].includes(state.group);
      container.innerHTML = `
        ${header('Vehicle utilisation', `Hours on the road from the drivers' Start and Job Done taps, against the ${win.start}–${win.end} working day (${winH} h) on ${days} working day(s). Kilometres come from the daily odometer readings.`, 'Vehicle utilisation')}
        ${filterBar(state, `<div class="col-md-3"><label class="form-label small fw-semibold" for="rGroup">Show by</label><select id="rGroup" class="form-select form-select-sm">${[['vehicle', 'Vehicle'], ['vclass', 'Vehicle class'], ['site', 'Site'], ['category', 'Trip category'], ['driver', 'Driver']].map(([k, l]) => `<option value="${k}" ${state.group === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`)}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>${esc({ vehicle: 'Vehicle', vclass: 'Class', site: 'Site', category: 'Trip category', driver: 'Driver' }[state.group])}</th><th>Hours used</th><th>Per day</th>${showUtil ? '<th>Idle</th><th style="width:220px">Utilisation</th><th>Km</th>' : '<th style="width:220px">Share of all hours</th>'}<th>Runs / trips</th></tr></thead>
          <tbody>${rows.length ? rows.map(r => `<tr>
            <td class="fw-semibold">${esc(r.label)}</td><td class="tabular">${r.hours.toFixed(1)} h</td><td class="tabular">${r.perDay.toFixed(1)} h</td>
            ${showUtil ? `<td class="tabular">${r.idle !== null ? r.idle.toFixed(0) + ' h' : '—'}</td><td><div class="d-flex align-items-center gap-2"><div class="flex-grow-1 bg-light rounded" style="height:10px"><div class="rounded" style="height:10px;width:${r.pct}%;background:${r.pct < 15 ? '#f59e0b' : '#16a34a'}"></div></div><span class="tabular small fw-semibold">${r.pct.toFixed(0)}%</span></div></td><td class="tabular">${r.km !== null ? r.km.toLocaleString() + ' km' : '—'}${r.missing ? `<div class="small text-warning-emphasis">${r.missing} reading(s) missing</div>` : ''}</td>`
              : `<td><div class="d-flex align-items-center gap-2"><div class="flex-grow-1 bg-light rounded" style="height:10px"><div class="rounded" style="height:10px;width:${r.share}%;background:#2563eb"></div></div><span class="tabular small fw-semibold">${r.share.toFixed(0)}%</span></div></td>`}
            <td class="tabular">${r.count}</td></tr>`).join('') : `<tr><td colspan="7">${global.UI.emptyState('No completed runs or trips in this period.')}</td></tr>`}</tbody>
        </table></div></div>`;
      wire(container, state, render);
      printAndExcel(container, 'Vehicle utilisation', rows, [
        { label: 'Group', key: 'label' }, { label: 'Hours used', value: r => r.hours.toFixed(1) }, { label: 'Per day', value: r => r.perDay.toFixed(1) },
        { label: 'Idle hours', value: r => r.idle !== null ? r.idle.toFixed(1) : '' }, { label: 'Utilisation %', value: r => r.pct !== null ? r.pct.toFixed(1) : '' },
        { label: 'Share %', value: r => r.share.toFixed(1) }, { label: 'Km', value: r => r.km ?? '' }, { label: 'Runs / trips', key: 'count' }
      ]);
    }
    render();
  });

  // ---------------- Punctuality ----------------
  global.Router.register('/reports/punctuality', ({ container }) => {
    const state = defaults();
    function render() {
      const tol = S().peekSettings().punctuality_tolerance ?? 5;
      const rows = [];
      records(state).filter(r => r.kind === 'run' && ['Completed', 'On Trip'].includes(r.status)).forEach(r => {
        S().peek('dailyTransportRunStops').filter(s => s.run_id === r.id && s.actual_time).forEach(s => {
          if (state.site !== 'All' && s.location_id !== state.site && r.site !== state.site) return;
          const delay = Math.max(0, tm(s.actual_time) - tm(s.planned_time));
          rows.push({ date: r.date, run: r.title, driver: S().getDriverName(r.driver_id), stop: S().getLocationName(s.location_id), activity: s.activity, planned: s.planned_time, actual: s.actual_time, delay, ok: delay <= tol, byAdmin: !!s.updated_by_admin });
        });
      });
      const onTime = rows.filter(r => r.ok).length;
      const avg = rows.length ? rows.reduce((a, r) => a + r.delay, 0) / rows.length : 0;
      const byStop = {};
      rows.forEach(r => { (byStop[r.stop] = byStop[r.stop] || []).push(r.delay); });
      const worst = Object.entries(byStop).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1])[0];
      const paged = S().paginate(rows.filter(r => !r.ok).concat(rows.filter(r => r.ok)), state.page, 15);
      container.innerHTML = `
        ${header('Punctuality', `Staff runs: actual time at each stop (from the driver's Reached taps) against the timetable. On time means within ${tol} minutes (set in Company & rules).`, 'Punctuality')}
        ${filterBar(state)}
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Stops checked</div><div class="fs-4 fw-bold">${rows.length}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">On time</div><div class="fs-4 fw-bold ${rows.length && onTime / rows.length < 0.9 ? 'text-warning-emphasis' : 'text-success'}">${rows.length ? Math.round(onTime / rows.length * 100) : 0}%</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Average delay</div><div class="fs-4 fw-bold">${avg.toFixed(1)} min</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Most delayed stop</div><div class="fs-6 fw-bold">${worst ? esc(worst[0]) + ` (${worst[1].toFixed(1)} min)` : '—'}</div></div></div>
        </div>
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
          <thead><tr><th>Date</th><th>Run</th><th>Driver</th><th>Stop</th><th>Planned</th><th>Actual</th><th>Delay</th><th></th></tr></thead>
          <tbody>${paged.items.length ? paged.items.map(r => `<tr><td>${V().formatDayShort(r.date)}</td><td>${esc(r.run)}</td><td>${esc(r.driver)}</td><td>${esc(r.stop)} <span class="small text-muted">${esc(r.activity)}</span></td><td class="tabular">${esc(r.planned)}</td><td class="tabular">${esc(r.actual)}${r.byAdmin ? ' <span class="small text-muted">(admin)</span>' : ''}</td><td class="tabular">${r.delay} min</td><td>${global.UI.toneBadge(r.ok ? 'On time' : 'Late', r.ok ? 'success' : 'warning')}</td></tr>`).join('') : `<tr><td colspan="8">${global.UI.emptyState('No stops reached in this period.')}</td></tr>`}</tbody>
        </table></div>${global.UI.renderPagination(paged)}</div>`;
      wire(container, state, render);
      printAndExcel(container, 'Punctuality', rows, [{ label: 'Date', key: 'date' }, { label: 'Run', key: 'run' }, { label: 'Driver', key: 'driver' }, { label: 'Stop', key: 'stop' }, { label: 'Planned', key: 'planned' }, { label: 'Actual', key: 'actual' }, { label: 'Delay (min)', key: 'delay' }, { label: 'On time', value: r => r.ok ? 'Yes' : 'No' }]);
    }
    render();
  });

  // ---------------- Trips by category ----------------
  global.Router.register('/reports/trip-types', ({ container }) => {
    const state = defaults();
    function render() {
      const recs = records(state).filter(r => r.status !== 'Cancelled');
      const by = {};
      recs.forEach(r => {
        const k = r.category;
        by[k] = by[k] || { k, count: 0, done: 0, mins: 0, emergency: 0, pax: 0 };
        by[k].count++; if (r.status === 'Completed') by[k].done++; by[k].mins += usedMinutes(r); if (r.priority === 'Emergency') by[k].emergency++; by[k].pax += r.pax || 0;
      });
      const rows = Object.values(by).sort((a, b) => b.count - a.count);
      const max = Math.max(1, ...rows.map(r => r.count));
      container.innerHTML = `
        ${header('Trips by category', 'How many runs and trips of each kind, and the hours they took.', 'Trips by category')}
        ${filterBar(state)}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Category</th><th style="width:240px">Runs / trips</th><th>Completed</th><th>Hours</th><th>Passengers carried</th><th>Emergencies</th></tr></thead>
          <tbody>${rows.length ? rows.map(r => `<tr><td class="fw-semibold">${esc(r.k)}</td><td><div class="d-flex align-items-center gap-2"><div class="flex-grow-1 bg-light rounded" style="height:10px"><div class="rounded" style="height:10px;width:${r.count / max * 100}%;background:#2563eb"></div></div><span class="tabular fw-semibold">${r.count}</span></div></td><td class="tabular">${r.done}</td><td class="tabular">${(r.mins / 60).toFixed(1)} h</td><td class="tabular">${r.pax}</td><td class="tabular">${r.emergency || '—'}</td></tr>`).join('') : `<tr><td colspan="6">${global.UI.emptyState('Nothing in this period.')}</td></tr>`}</tbody>
        </table></div></div>`;
      wire(container, state, render);
      printAndExcel(container, 'Trips by category', rows, [{ label: 'Category', key: 'k' }, { label: 'Runs / trips', key: 'count' }, { label: 'Completed', key: 'done' }, { label: 'Hours', value: r => (r.mins / 60).toFixed(1) }, { label: 'Passengers', key: 'pax' }, { label: 'Emergencies', key: 'emergency' }]);
    }
    render();
  });

  // ---------------- Driver hours (incl. production hours) ----------------
  global.Router.register('/reports/driver-activity', ({ container }) => {
    const state = defaults();
    function render() {
      const to = state.to > S().getRefDate() ? S().getRefDate() : state.to;
      const rows = S().getAllDriversWithUsers().filter(d => state.driver === 'All' || d.id === state.driver).map(d => {
        const sum = O().getDriverRangeSummary(d.id, state.from, to);
        const callouts = S().peek('onCallCallouts').filter(c => c.driver_id === d.id && c.date >= state.from && c.date <= to).length;
        const slots = S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.status === 'Active' && o.date >= state.from && o.date <= to).length;
        return { name: d.full_name, type: d.driver_type, part: S().isPartTime(d), hours: `${d.duty_start}–${d.duty_end}`, ...sum, callouts, slots };
      });
      container.innerHTML = `
        ${header('Driver hours', 'Driving time from the Start and Job Done taps. For part-time drivers, production hours are their duty hours minus driving. Driving outside duty hours is overtime.', 'Driver hours')}
        ${filterBar(state)}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Driver</th><th>Duty hours</th><th>Driving</th><th>Production</th><th>On duty, not driving</th><th>Overtime</th><th>Runs / trips</th><th>On-call slots</th><th>Call-outs</th><th>Leave days</th><th>Weekly off</th></tr></thead>
          <tbody>${rows.map(r => `<tr><td class="fw-semibold">${esc(r.name)}<div class="small text-muted">${esc(r.type)}</div></td><td class="tabular">${esc(r.hours)}</td><td class="tabular">${V().formatHours(r.driving)}</td><td class="tabular ${r.part ? 'text-purple fw-semibold' : 'text-muted'}">${r.part ? V().formatHours(r.production) : '—'}</td><td class="tabular">${r.part ? '—' : V().formatHours(r.available)}</td><td class="tabular ${r.overtime ? 'text-warning-emphasis fw-semibold' : ''}">${r.overtime ? V().formatHours(r.overtime) : '—'}</td><td class="tabular">${r.trips}</td><td class="tabular">${r.slots}</td><td class="tabular">${r.callouts}</td><td class="tabular">${r.leaveDays}</td><td class="tabular">${r.weeklyOffDays}</td></tr>`).join('')}</tbody>
        </table></div></div>`;
      wire(container, state, render);
      printAndExcel(container, 'Driver hours', rows, [{ label: 'Driver', key: 'name' }, { label: 'Type', key: 'type' }, { label: 'Duty hours', key: 'hours' }, { label: 'Driving (h)', value: r => (r.driving / 60).toFixed(1) }, { label: 'Production (h)', value: r => r.part ? (r.production / 60).toFixed(1) : '' }, { label: 'On duty not driving (h)', value: r => r.part ? '' : (r.available / 60).toFixed(1) }, { label: 'Overtime (h)', value: r => (r.overtime / 60).toFixed(1) }, { label: 'Runs / trips', key: 'trips' }, { label: 'On-call slots', key: 'slots' }, { label: 'Call-outs', key: 'callouts' }, { label: 'Leave days', key: 'leaveDays' }, { label: 'Weekly off', key: 'weeklyOffDays' }]);
    }
    render();
  });

  // ---------------- Trip register ----------------
  global.Router.register('/reports/register', ({ container }) => {
    const state = defaults();
    function render() {
      const recs = records(state);
      const paged = S().paginate(recs, state.page, 20);
      container.innerHTML = `
        ${header('Trip register', 'Every staff run and trip sheet in the period, with times, vehicle, driver and status.', 'Trip register')}
        ${filterBar(state)}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Date</th><th>No.</th><th>Category</th><th>From → to</th><th>Vehicle</th><th>Driver</th><th>Planned</th><th>Actual</th><th>Status</th></tr></thead>
          <tbody>${paged.items.length ? paged.items.map(r => `<tr><td>${V().formatDayShort(r.date)}</td><td><a href="${r.kind === 'run' ? '#/daily-transport/detail/' : '#/trip-sheets/detail/'}${r.id}">${esc(r.ref)}</a></td><td>${esc(r.kind === 'run' ? r.title : r.category)}${r.priority === 'Emergency' ? ' ' + global.UI.statusBadge('Emergency') : ''}</td><td class="small">${esc(S().getLocationName(r.from))} → ${esc(S().getLocationName(r.to))}</td><td>${esc(S().getVehicleLabel(r.vehicle_id))}</td><td>${esc(S().getDriverName(r.driver_id))}</td><td class="tabular">${esc(r.ps)}–${esc(r.pe)}</td><td class="tabular">${r.as ? esc(r.as) + '–' + esc(r.ae || '…') : '—'}</td><td>${global.UI.statusBadge(r.status === 'Unassigned' ? 'Needs driver' : r.status)}</td></tr>`).join('') : `<tr><td colspan="9">${global.UI.emptyState('Nothing in this period.')}</td></tr>`}</tbody>
        </table></div>${global.UI.renderPagination(paged)}</div>`;
      wire(container, state, render);
      printAndExcel(container, 'Trip register', recs, [{ label: 'Date', key: 'date' }, { label: 'No.', key: 'ref' }, { label: 'Category', value: r => r.kind === 'run' ? r.title : r.category }, { label: 'From', value: r => S().getLocationName(r.from) }, { label: 'To', value: r => S().getLocationName(r.to) }, { label: 'Vehicle', value: r => S().getVehicleFullLabel(r.vehicle_id) }, { label: 'Driver', value: r => S().getDriverName(r.driver_id) }, { label: 'Planned', value: r => `${r.ps}-${r.pe}` }, { label: 'Actual', value: r => r.as ? `${r.as}-${r.ae || ''}` : '' }, { label: 'Status', key: 'status' }]);
    }
    render();
  });

  // ---------------- On-call call-outs ----------------
  global.Router.register('/reports/callouts', ({ container }) => {
    const state = { ...defaults(), from: V().addDaysToDate(S().getRefDate(), -29) };
    function render() {
      const cos = S().peek('onCallCallouts').filter(c => c.date >= state.from && c.date <= state.to && (state.driver === 'All' || c.driver_id === state.driver)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
      const drivers = S().getAllDriversWithUsers().filter(d => state.driver === 'All' || d.id === state.driver);
      const summary = drivers.map(d => ({ name: d.full_name, day: S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.shift === 'Day' && o.status === 'Active' && o.date >= state.from && o.date <= state.to).length, night: S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.shift === 'Night' && o.status === 'Active' && o.date >= state.from && o.date <= state.to).length, n: cos.filter(c => c.driver_id === d.id).length }));
      container.innerHTML = `
        ${header('On-call call-outs', 'How often each driver was on call and how many times he was called out.', 'On-call call-outs')}
        ${filterBar(state)}
        <div class="row g-3">
          <div class="col-lg-5"><div class="enterprise-card"><div class="p-3 border-bottom fw-bold">By driver</div><div class="table-responsive"><table class="table table-sm mb-0"><thead><tr><th>Driver</th><th>Day slots</th><th>Night slots</th><th>Call-outs</th></tr></thead><tbody>${summary.map(s => `<tr><td>${esc(s.name)}</td><td class="tabular">${s.day}</td><td class="tabular">${s.night}</td><td class="tabular fw-semibold">${s.n}</td></tr>`).join('')}</tbody></table></div></div></div>
          <div class="col-lg-7"><div class="enterprise-card"><div class="p-3 border-bottom fw-bold">Call-outs</div><div class="table-responsive"><table class="table table-sm mb-0"><thead><tr><th>When</th><th>Driver</th><th>Vehicle</th><th>What happened</th><th>Trip</th></tr></thead><tbody>${cos.length ? cos.map(c => `<tr><td class="tabular">${V().formatDayShort(c.date)} ${esc(c.time)}</td><td>${esc(S().getDriverName(c.driver_id))}</td><td>${esc(S().getVehicleLabel(c.vehicle_id))}</td><td>${esc(c.reason)}</td><td>${c.job_id ? `<a href="#/trip-sheets/detail/${c.job_id}">${esc((S().getById('jobs', c.job_id) || {}).trip_number || 'Trip')}</a>` : '—'}</td></tr>`).join('') : `<tr><td colspan="5">${global.UI.emptyState('No call-outs in this period.')}</td></tr>`}</tbody></table></div></div></div>
        </div>`;
      wire(container, state, render);
      printAndExcel(container, 'On-call call-outs', cos, [{ label: 'Date', key: 'date' }, { label: 'Time', key: 'time' }, { label: 'Driver', value: c => S().getDriverName(c.driver_id) }, { label: 'Vehicle', value: c => S().getVehicleLabel(c.vehicle_id) }, { label: 'What happened', key: 'reason' }]);
    }
    render();
  });
})(window);
