(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const tm = time => V().timeToMinutes(time);

  const RS = () => global.RequestService;

  // The all-sites, all-vehicles, all-drivers, all-categories slice of pages/reports/reports.js.
  // Use stored runs, as the admin reports do. The daily chart also includes projected runs.
  // A staff run belongs to no department, so a chosen department leaves only its trips.
  function records(from, to, dep) {
    const inPeriod = row => row.date >= from && row.date <= to;
    const runs = dep ? [] : S().peek('dailyTransportRuns').filter(inPeriod).map(r => ({
      kind: 'run', id: r.id, category: 'Staff run', date: r.date, ps: r.planned_start, pe: r.planned_end,
      as: r.actual_start, ae: r.actual_end, vehicle_id: r.vehicle_id, driver_id: r.driver_id, status: r.status
    }));
    const trips = S().peek('jobs').filter(j => inPeriod(j) && (!dep || j.department_id === dep)).map(j => ({
      kind: 'trip', id: j.id, category: S().getTripTypeName(j.trip_type_id), date: j.date,
      ps: (j.planned_start || '').slice(11, 16), pe: (j.expected_end || '').slice(11, 16),
      as: j.actual_start ? j.actual_start.slice(11, 16) : null, ae: j.actual_end ? j.actual_end.slice(11, 16) : null,
      vehicle_id: j.vehicle_id, driver_id: j.driver_id, status: j.status, outside: j.vehicle_mode === 'outside'
    }));
    return runs.concat(trips).sort((a, b) => a.date.localeCompare(b.date) || String(a.ps).localeCompare(String(b.ps)));
  }

  function usedMinutes(r) {
    if (!['Completed', 'On Trip'].includes(r.status) || !r.as) return 0;
    const s = tm(r.as);
    let e = r.ae ? tm(r.ae) : (r.date === S().getRefDate() ? S().getNowMinutes() : tm(r.pe));
    if (e < s) e += 1440;
    return Math.max(0, e - s);
  }

  // Outside vehicles are not the company's, so they never count here.
  function utilisation(from, to, dep) {
    const recs = records(from, to, dep).filter(r => ['Completed', 'On Trip'].includes(r.status) && !r.outside);
    const win = S().peekSettings().working_window;
    const days = V().eachDate(from, to).filter(d => S().isoWeekday(d) !== 7).length || 1;
    const available = (tm(win.end) - tm(win.start)) / 60 * days;
    const rows = S().peek('vehicles').filter(v => (dep ? recs.some(r => r.vehicle_id === v.id) : !['Retired', 'Inactive'].includes(v.status))).map(v => {
      const hours = recs.filter(r => r.vehicle_id === v.id).reduce((sum, r) => sum + usedMinutes(r), 0) / 60;
      return { label: S().getVehicleFullLabel(v.id) || '—', hours, pct: available ? Math.min(100, hours / available * 100) : null };
    }).sort((a, b) => b.hours - a.hours);
    return { rows, win, days };
  }

  function figures(delays, tol) {
    const onTime = delays.filter(delay => delay <= tol).length;
    return { checked: delays.length, onTime, late: delays.length - onTime, pct: delays.length ? Math.round(onTime / delays.length * 100) : null };
  }

  // Staff-run stops and trip stops apart. The time is the GPS arrival when there is one, else the driver's tap.
  function punctuality(from, to, dep) {
    const tol = S().peekSettings().punctuality_tolerance ?? 5;
    const stops = S().peek('dailyTransportRunStops');
    const runs = records(from, to, dep).filter(r => r.kind === 'run' && ['Completed', 'On Trip'].includes(r.status))
      .flatMap(r => stops.filter(s => s.run_id === r.id && (s.gps_arrived_at || s.actual_time)).map(s => Math.max(0, tm(s.gps_arrived_at || s.actual_time) - tm(s.planned_time))));
    const trips = S().peek('jobs').filter(j => j.date >= from && j.date <= to && ['Completed', 'On Trip'].includes(j.status)).flatMap(j => RS().tasksOfTrip(j.id).filter(t => {
      if (t.status === 'Cancelled' || !t.planned_time || !RS().arrivalTimeOf(t)) return false;
      const req = t.request_id ? S().getById('vehicleRequests', t.request_id) : null;
      return !dep || ((req && req.department_id) || j.department_id) === dep;
    }).map(t => Math.max(0, tm(clock(RS().arrivalTimeOf(t))) - tm(clock(t.planned_time)))));
    return { tol, runs: figures(runs, tol), trips: figures(trips, tol) };
  }
  const clock = v => (/^\d{2}:\d{2}/.test(String(v)) ? String(v).slice(0, 5) : String(v).split('T')[1].slice(0, 5));

  function categories(from, to, dep) {
    const counts = new Map();
    records(from, to, dep).filter(r => r.status !== 'Cancelled').forEach(r => {
      counts.set(r.category, (counts.get(r.category) || 0) + 1);
    });
    return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  }

  // With a department: only the hours driven on its trips. Production, overtime and breaks belong to no department.
  function driverHours(from, to, dep) {
    const ref = S().getRefDate();
    const end = to > ref ? ref : to;
    const drivers = S().getAllDriversWithUsers();
    if (dep) {
      const recs = records(from, end, dep).filter(r => !r.outside);
      return drivers.map(d => ({ label: d.full_name, type: d.driver_type, driving: recs.filter(r => r.driver_id === d.id).reduce((sum, r) => sum + usedMinutes(r), 0), production: null, overtime: null, breaks: null })).filter(r => r.driving > 0);
    }
    return drivers.map(d => {
      const sum = O().getDriverRangeSummary(d.id, from, end);
      return { label: d.full_name, type: d.driver_type, driving: sum.driving, production: S().isPartTime(d) ? sum.production : null, overtime: sum.overtime || null, breaks: sum.breaks || null };
    });
  }

  global.ManagementReportData = { utilisation, punctuality, categories, driverHours };
})(window);
