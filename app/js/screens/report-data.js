(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const tm = time => V().timeToMinutes(time);

  // The all-sites, all-vehicles, all-drivers, all-categories slice of pages/reports/reports.js.
  // Use stored runs, as the admin reports do. The daily chart also includes projected runs.
  function records(from, to) {
    const inPeriod = row => row.date >= from && row.date <= to;
    const runs = S().peek('dailyTransportRuns').filter(inPeriod).map(r => ({
      kind: 'run', id: r.id, category: 'Staff run', date: r.date, ps: r.planned_start, pe: r.planned_end,
      as: r.actual_start, ae: r.actual_end, vehicle_id: r.vehicle_id, status: r.status
    }));
    const trips = S().peek('jobs').filter(inPeriod).map(j => ({
      kind: 'trip', id: j.id, category: S().getTripTypeName(j.trip_type_id), date: j.date,
      ps: (j.planned_start || '').slice(11, 16), pe: (j.expected_end || '').slice(11, 16),
      as: j.actual_start ? j.actual_start.slice(11, 16) : null, ae: j.actual_end ? j.actual_end.slice(11, 16) : null,
      vehicle_id: j.vehicle_id, status: j.status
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

  function utilisation(from, to) {
    const recs = records(from, to).filter(r => ['Completed', 'On Trip'].includes(r.status));
    const win = S().peekSettings().working_window;
    const days = V().eachDate(from, to).filter(d => S().isoWeekday(d) !== 7).length || 1;
    const available = (tm(win.end) - tm(win.start)) / 60 * days;
    const rows = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => {
      const hours = recs.filter(r => r.vehicle_id === v.id).reduce((sum, r) => sum + usedMinutes(r), 0) / 60;
      return { label: S().getVehicleFullLabel(v.id) || '—', hours, pct: available ? Math.min(100, hours / available * 100) : null };
    }).sort((a, b) => b.hours - a.hours);
    return { rows, win, days };
  }

  function punctuality(from, to) {
    const tol = S().peekSettings().punctuality_tolerance ?? 5;
    const stops = S().peek('dailyTransportRunStops');
    const delays = records(from, to).filter(r => r.kind === 'run' && ['Completed', 'On Trip'].includes(r.status))
      .flatMap(r => stops.filter(s => s.run_id === r.id && s.actual_time).map(s => Math.max(0, tm(s.actual_time) - tm(s.planned_time))));
    const onTime = delays.filter(delay => delay <= tol).length;
    return { tol, checked: delays.length, onTime, late: delays.length - onTime, pct: delays.length ? Math.round(onTime / delays.length * 100) : 0 };
  }

  function categories(from, to) {
    const counts = new Map();
    records(from, to).filter(r => r.status !== 'Cancelled').forEach(r => {
      counts.set(r.category, (counts.get(r.category) || 0) + 1);
    });
    return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  }

  function driverHours(from, to) {
    const ref = S().getRefDate();
    const end = to > ref ? ref : to;
    return S().getAllDriversWithUsers().map(d => {
      const sum = O().getDriverRangeSummary(d.id, from, end);
      return { label: d.full_name, type: d.driver_type, driving: sum.driving, production: S().isPartTime(d) ? sum.production : null, overtime: sum.overtime || null };
    });
  }

  global.ManagementReportData = { utilisation, punctuality, categories, driverHours };
})(window);
