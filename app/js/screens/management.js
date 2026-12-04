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
      const from = d.job?.start_location_id || runStops[0]?.location_id;
      const to = d.job?.end_location_id || runStops.at(-1)?.location_id;
      return `<li data-mgmt-live>
        <strong data-live-duty>${esc(d.ref)} ${esc(d.title)}</strong>
        <div class="t-caption" data-live-resources>${esc(S().getDriverName(d.driver_id))} · ${esc(S().getVehicleLabel(d.vehicle_id))}</div>
        ${from && to ? `<div class="t-caption">${esc(S().getLocationName(from))} → ${esc(S().getLocationName(to))}</div>` : ''}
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

  const reports = [
    { slug: 'utilisation', title: 'Vehicle utilisation', icon: 'truck-front', screen: 'M04', sub: 'Hours on the road per vehicle',
      body(from, to) {
        const { rows, win, days } = R().utilisation(from, to);
        if (!rows.length) return empty('truck-front', 'No active vehicles.');
        return `<p class="t-caption report-context">${esc(win.start)}–${esc(win.end)} working window · ${days} working ${days === 1 ? 'day' : 'days'} (Sundays excluded)</p>
          <div class="report-grid">${rows.map(r => reportRow(r.label,
            bar(`${r.hours.toFixed(1)} h · ${r.pct === null ? '—' : r.pct.toFixed(0) + '%'}`, r.pct ?? 0, r.pct < 15 ? 'warning' : 'success'))).join('')}</div>`;
      } },
    { slug: 'punctuality', title: 'Punctuality', icon: 'clock-history', screen: 'M05', sub: 'On-time arrivals at staff run stops',
      body(from, to) {
        const { tol, checked, onTime, late, pct } = R().punctuality(from, to);
        return `<p class="t-caption report-context">Staff run stops · ${tol} min tolerance</p>
          ${reportRow('On time', bar(pct + '%', pct, pct >= 90 ? 'success' : 'warning') +
            `<dl class="report-counts">${[['checked', 'Stops checked', checked], ['on-time', 'On time', onTime], ['late', 'Late', late]]
              .map(([id, label, value]) => `<div><dt>${label}</dt><dd data-punctuality-count="${id}">${value}</dd></div>`).join('')}</dl>`)}
          ${checked ? '' : empty('clock-history', 'No stops reached in this period.')}`;
      } },
    { slug: 'driver-activity', title: 'Driver hours', icon: 'person-badge', screen: 'M06', sub: 'Driving, production and overtime',
      body(from, to) {
        const rows = R().driverHours(from, to);
        const max = Math.max(1, ...rows.flatMap(r => [r.driving, r.production || 0, r.overtime || 0]));
        return rows.length ? `<div class="report-grid">${rows.map(r => reportRow(r.label,
          [['Driving', r.driving, 'info'], ['Production', r.production, 'success'], ['Overtime', r.overtime, 'warning']]
            .map(([label, mins, tone]) => `<div class="report-metric"><span>${label}</span>${bar(mins === null ? '—' : V().formatHours(mins), (mins || 0) / max * 100, tone)}</div>`).join(''), r.type)).join('')}</div>`
          : empty('person-badge', 'No drivers are listed.');
      } },
    { slug: 'trip-types', title: 'Trips by category', icon: 'bar-chart', screen: 'M07', sub: 'Staff runs and other trips by category',
      body(from, to) {
        const rows = R().categories(from, to);
        const max = Math.max(1, ...rows.map(r => r.count));
        return rows.length ? `<div class="report-grid">${rows.map(r => reportRow(r.label, bar(r.count, r.count / max * 100))).join('')}</div>`
          : empty('bar-chart', 'No runs or trips in this period.');
      } }
  ];

  A().route('/reports', {
    ...MGT, perm: ['view_reports'], title: 'Reports', screen: 'M03', tab: 'reports', header: 'tab',
    render: () => `<div class="screen-pad"><div class="report-grid">${reports.map(r =>
      U().card(U().listRow({ title: r.title, sub: r.sub, icon: r.icon, href: '#/reports/' + r.slug }), { flush: true })).join('')}</div></div>`
  });

  reports.forEach(report => {
    const path = '#/reports/' + report.slug;
    A().route(path.slice(1), {
      ...MGT, perm: ['view_reports'], title: report.title, screen: report.screen, parent: '#/reports',
      render: ctx => {
        const ref = S().getRefDate();
        const from = ctx.query.get('from') || V().addDaysToDate(ref, -6);
        const to = ctx.query.get('to') || ref;
        return `<div class="screen-pad">
          <form class="report-period" data-report-period>
            ${U().dateField({ label: 'From', name: 'from', value: from, required: true })}
            ${U().dateField({ label: 'To', name: 'to', value: to, required: true })}
            ${U().btnSecondary('Apply', { type: 'submit' })}
            <p class="t-caption" data-report-dates>${esc(U().fullDate(from))} – ${esc(U().fullDate(to))}</p>
          </form>
          ${from > to ? empty('calendar-event', 'Choose an end date on or after the start date.') : report.body(from, to)}
        </div>`;
      },
      mount: root => root.querySelector('[data-report-period]').addEventListener('submit', e => {
        e.preventDefault();
        const { from, to } = e.target.elements;
        if (from.value && to.value) A().go(path + '?' + new URLSearchParams({ from: from.value, to: to.value }));
      })
    });
  });
})(window);
