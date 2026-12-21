(function (global) {
  'use strict';

  const A = () => global.App;
  const F = () => global.FieldService;
  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const U = () => global.UI;
  const R = () => global.ManagementReportData;
  const esc = value => U().esc(value);
  const MGT = { roles: ['Management'] };

  function home() {
    const ref = S().getRefDate();
    const { vehicles, drivers, runs, doneRuns, trips, doneTrips, liveTrips, nextRun } = global.PMScreens.dispatchLive();
    const duties = O().getDutiesForDate(ref);
    const live = duties.filter(d => d.start < 1440 && d.end > 0 && d.status === 'On Trip');
    const counts = O().getAttentionCounts();
    const expiring = O().getAttentionItems().filter(i => i.category === 'Documents expiring').length;
    const issues = S().peek('vehicleIssues').filter(i => i.status === 'Open').length;
    const tol = S().peekSettings().punctuality_tolerance ?? 5;
    const stops = S().peek('dailyTransportRunStops');
    const runDelays = runs.filter(r => r.status === 'Completed').map(r => {
      const last = stops.filter(s => s.run_id === r.id && s.actual_time).sort((a, b) => a.sequence - b.sequence).at(-1);
      return last ? V().timeToMinutes(last.actual_time) - V().timeToMinutes(last.planned_time) : 0;
    });
    const late = runDelays.filter(delay => delay > tol).length;
    const count = (statuses, ...codes) => statuses.filter(st => codes.includes(st.code)).length;
    const tiles = [
      ['vehicles', 'Vehicles free now', `${count(vehicles, 'free')} / ${vehicles.length}`, 'truck-front',
        `${count(vehicles, 'on_trip', 'booked')} in use · ${count(vehicles, 'workshop', 'not_motorable', 'blocked')} off the road`],
      ['drivers', 'Drivers free now', `${count(drivers, 'free', 'on_call')} / ${drivers.length}`, 'person-badge',
        `${count(drivers, 'driving')} driving · ${count(drivers, 'production')} in production · ${count(drivers, 'leave', 'weekly_off', 'off_duty', 'unavailable')} off duty or on leave`],
      ['runs', 'Staff runs today', `${doneRuns} / ${runs.length} done`, 'bus-front',
        nextRun ? `Next: ${nextRun.name.split(' – ')[0]} at ${nextRun.planned_start}` : 'No more runs today'],
      ['trips', 'Trips today', trips.length, 'signpost-split', `${doneTrips} done · ${liveTrips} on the road · ${trips.length - doneTrips - liveTrips} to come`],
      ['attention', 'Needs attention', counts.total, 'exclamation-triangle', `${counts.critical} urgent`]
    ];
    const schedule = S().peekSettings().scheduled_reports?.find(r => r.active && r.report === 'Vehicle utilisation' && r.frequency === 'Weekly' && r.day);
    const stats = (items, extra = '') => `<div class="pm-grid mgmt-stats ${extra}">${items.map(([id, label, value, icon, sub]) =>
      `<div class="mgmt-stat" data-mgmt-stat="${id}">${U().statTile({ label, value, icon })}${sub ? `<div class="mgmt-stat-sub t-caption">${esc(sub)}</div>` : ''}</div>`).join('')}</div>`;
    const roadRows = live.map(d => {
      const runStops = d.kind === 'run' ? stops.filter(s => s.run_id === d.id).sort((a, b) => a.sequence - b.sequence) : [];
      const route = d.job ? global.PMScreens.placesOf(d.job) : [runStops[0], runStops.at(-1)].filter(Boolean).map(s => S().getLocationName(s.location_id)).join(' → ');
      return `<li data-mgmt-live>
        <strong data-live-duty>${esc(d.ref)} ${esc(d.title)}</strong>
        <div class="t-caption" data-live-resources>${esc(S().getDriverName(d.driver_id))} · ${esc(S().getVehicleLabel(d.vehicle_id))}</div>
        ${route ? `<div class="t-caption">${esc(route)}</div>` : ''}
        <div data-live-until>${U().chip(`Until ${V().minutesToTime(d.end)}`, { tone: 'info' })}</div>
      </li>`;
    });
    const links = [
      ['view_fleet_board', 'Fleet', 'grid', '#/fleet/vehicles'],
      ['view_daily_chart', 'Daily chart', 'table', '#/fleet/chart']
    ].filter(([perm]) => F().can(perm));
    return `<div class="screen-pad home-pad mgmt-screen">
      <div class="home-grid">
        <section>${U().sectionTitle('Today at a glance')}${stats(tiles)}</section>
        <section>${U().sectionTitle('On the road now')}
          ${roadRows.length ? U().card(`<ul class="mgmt-live">${roadRows.join('')}</ul>`) :
            U().card(U().emptyState({ icon: 'truck', text: 'No vehicle is on a run or trip at the moment.' }))}
          ${F().can('view_live_map') ? `<a class="btn btn-primary btn-block mgmt-map" href="#/fleet/map" data-mgmt-map>${U().icon('map')}<span>Live map</span></a>` : ''}
          ${U().sectionTitle('Run punctuality today')}
          ${U().card(`<div class="mgmt-run-counts">${[['done', 'Done', doneRuns], ['on-time', 'On time', doneRuns - late], ['late', 'Late', late]]
            .map(([id, label, value]) => `<div><strong data-mgmt-run="${id}">${value}</strong><span>${label}</span></div>`).join('')}</div>
            <p class="t-caption">Completed runs · last recorded stop · ${tol} min tolerance</p>`)}
          ${stats([['issues', 'Open issues', issues, 'wrench'], ['documents', 'Expiring or expired documents', expiring, 'file-earmark-text']])}
        </section>
      </div>
      ${links.length ? `<div class="mgmt-links">${links.map(([, label, icon, href]) =>
        `<a class="btn btn-secondary" href="${href}">${U().icon(icon)}<span>${label}</span></a>`).join('')}</div>` : ''}
      ${schedule ? `<div class="note-card mgmt-schedule">${U().icon('envelope')}<span>Weekly summary is emailed every ${esc(schedule.day)}${schedule.time ? ' at ' + esc(schedule.time) : ''}.</span></div>` : ''}
    </div>`;
  }

  A().route('/mgmt/home', {
    ...MGT, title: 'Home', screen: 'M01', tab: 'home', header: 'home',
    homeHeader: ctx => global.Screens.homeHeaderFor(ctx), render: home
  });

  function bar(value, percent, tone = 'info') {
    return `<div class="report-bar report-bar-${tone}">
      <div class="report-fill" style="width:${percent}%"></div><strong data-report-value>${esc(value)}</strong>
    </div>`;
  }

  function reportRow(label, content, sub = '') {
    return U().card(`<h2 data-report-label>${esc(label)}</h2>${sub ? `<div class="t-caption">${esc(sub)}</div>` : ''}${content}`,
      { attrs: { 'data-report-row': true } });
  }

  function empty(icon, message) {
    return U().card(U().emptyState({ icon, text: message }));
  }

  const depWord = dep => (dep ? ` · ${global.RequestService.departmentName(dep)}` : '');
  const punctual = (title, id, f, none) => reportRow(title, (f.checked ? bar(f.pct + '%', f.pct, f.pct >= 90 ? 'success' : 'warning') : bar('—', 0)) +
    `<dl class="report-counts" data-punctuality="${id}">${[['checked', 'Stops checked', f.checked], ['on-time', 'On time', f.onTime], ['late', 'Late', f.late]]
      .map(([key, label, value]) => `<div><dt>${label}</dt><dd data-punctuality-count="${key}">${f.checked ? value : '—'}</dd></div>`).join('')}</dl>${f.checked ? '' : `<p class="t-caption">${esc(none)}</p>`}`);

  const reports = [
    { slug: 'utilisation', title: 'Vehicle utilisation', icon: 'truck-front', screen: 'M04', sub: 'Hours on the road per vehicle',
      body(from, to, dep) {
        const { rows, win, days } = R().utilisation(from, to, dep);
        if (!rows.length) return empty('truck-front', dep ? 'No finished trips for this department in this period.' : 'No active vehicles.');
        return `<p class="t-caption report-context">${esc(win.start)}–${esc(win.end)} working window · ${days} working ${days === 1 ? 'day' : 'days'} (Sundays excluded). ${dep ? 'Only this department\'s trips.' : 'Outside vehicles are not counted.'}</p>
          <div class="report-grid">${rows.map(r => reportRow(r.label,
            bar(`${r.hours.toFixed(1)} h · ${r.pct === null ? '—' : r.pct.toFixed(0) + '%'}`, r.pct ?? 0, r.pct < 15 ? 'warning' : 'success'))).join('')}</div>`;
      } },
    { slug: 'punctuality', title: 'Punctuality', icon: 'clock-history', screen: 'M05', sub: 'On-time arrivals at run and trip stops',
      body(from, to, dep) {
        const { tol, runs, trips } = R().punctuality(from, to, dep);
        return `<p class="t-caption report-context">On time means within ${tol} minutes. The GPS arrival counts when there is one, else the driver's tap.</p>
          <div class="report-grid">${punctual('Trip stops', 'trips', trips, 'No trip stops reached in this period.')}
          ${dep ? '' : punctual('Staff run stops', 'runs', runs, 'No run stops reached in this period.')}</div>
          ${dep ? '<p class="t-caption report-context">Staff runs belong to no department.</p>' : ''}`;
      } },
    { slug: 'driver-activity', title: 'Driver hours', icon: 'person-badge', screen: 'M06', sub: 'Driving, production, overtime and breaks',
      body(from, to, dep) {
        const rows = R().driverHours(from, to, dep);
        const max = Math.max(1, ...rows.flatMap(r => [r.driving, r.production || 0, r.overtime || 0]));
        const metrics = dep ? [['Driving', 'driving', 'info']] : [['Driving', 'driving', 'info'], ['Production', 'production', 'success'], ['Overtime', 'overtime', 'warning']];
        return rows.length ? `<p class="t-caption report-context">${dep ? 'Hours driven on this department\'s trips. Production, overtime and breaks cannot be split by department.' : 'Breaks count as neither driving nor production.'}</p>
          <div class="report-grid">${rows.map(r => reportRow(r.label,
          metrics.map(([label, key, tone]) => `<div class="report-metric"><span>${label}</span>${bar(r[key] === null ? '—' : V().formatHours(r[key]), (r[key] || 0) / max * 100, tone)}</div>`).join('')
            + (r.breaks ? `<div data-report-breaks>${U().iconLine('cup-hot', `Breaks ${V().formatHours(r.breaks)}`, 'muted')}</div>` : ''), r.type)).join('')}</div>`
          : empty('person-badge', dep ? 'Nobody drove for this department in this period.' : 'No drivers are listed.');
      } },
    { slug: 'trip-types', title: 'Trips by category', icon: 'bar-chart', screen: 'M07', sub: 'Staff runs and other trips by category',
      body(from, to, dep) {
        const rows = R().categories(from, to, dep);
        const max = Math.max(1, ...rows.map(r => r.count));
        const total = rows.reduce((sum, r) => sum + r.count, 0);
        return rows.length ? `<p class="t-caption report-context">${total} ${dep ? '' : 'runs and '}trip${total === 1 ? '' : 's'} in this period. Cancelled ones are left out.</p>
          <div class="report-grid">${rows.map(r => reportRow(r.label, bar(r.count, r.count / max * 100))).join('')}</div>`
          : empty('bar-chart', dep ? 'No trips for this department in this period.' : 'No runs or trips in this period.');
      } }
  ];

  // The dates and the department stay the same from one report to the next, and when going back. A link may set them.
  let kept = null;
  function choice(ctx) {
    const ref = S().getRefDate();
    const q = ctx.query;
    if (!kept || kept.user !== ctx.user.id || kept.ref !== ref) kept = { user: ctx.user.id, ref, from: V().addDaysToDate(ref, -6), to: ref, dep: '' };
    if (q.get('from')) kept.from = q.get('from');
    if (q.get('to')) kept.to = q.get('to');
    if (q.has('dep')) kept.dep = q.get('dep');
    if (!global.RequestService.departments({ includeInactive: true }).some(d => d.id === kept.dep)) kept.dep = '';
    return kept;
  }
  function filters(c) {
    const deps = global.RequestService.departments({ includeInactive: true }).map(d => ({ value: d.id, label: d.name }));
    return `<form class="report-period" data-report-period>
        ${U().dateField({ label: 'From', name: 'from', value: c.from, required: true })}
        ${U().dateField({ label: 'To', name: 'to', value: c.to, required: true })}
        <div class="report-dep">${U().select({ label: 'Department', name: 'dep', options: [{ value: '', label: 'All departments' }, ...deps], value: c.dep })}</div>
        ${U().btnSecondary('Show', { type: 'submit' })}
        <p class="t-caption" data-report-dates>${esc(U().fullDate(c.from))} – ${esc(U().fullDate(c.to))}${esc(depWord(c.dep))}</p>
      </form>`;
  }
  function wireFilters(root, path) {
    const form = root.querySelector('[data-report-period]');
    const show = () => {
      const { from, to, dep } = form.elements;
      if (!from.value || !to.value) return;
      Object.assign(kept, { from: from.value, to: to.value, dep: dep.value });
      if (location.hash === path) A().rerender(); else A().go(path, { replace: true });
    };
    form.addEventListener('submit', e => { e.preventDefault(); show(); });
    form.elements.dep.addEventListener('change', show);
  }

  A().route('/reports', {
    ...MGT, perm: ['view_reports'], title: 'Reports', screen: 'M03', tab: 'reports', header: 'tab',
    render: ctx => {
      const c = choice(ctx);
      return `<div class="screen-pad">${filters(c)}<div class="report-grid">${reports.map(r =>
        U().card(U().listRow({ title: r.title, sub: r.sub, icon: r.icon, href: '#/reports/' + r.slug }), { flush: true })).join('')}</div></div>`;
    },
    mount: root => wireFilters(root, '#/reports')
  });

  reports.forEach(report => {
    const path = '#/reports/' + report.slug;
    A().route(path.slice(1), {
      ...MGT, perm: ['view_reports'], title: report.title, screen: report.screen, parent: '#/reports',
      render: ctx => {
        const c = choice(ctx);
        return `<div class="screen-pad">
          ${filters(c)}
          ${c.from > c.to ? empty('calendar-event', 'Choose an end date on or after the start date.') : report.body(c.from, c.to, c.dep)}
        </div>`;
      },
      mount: root => wireFilters(root, path)
    });
  });
})(window);
