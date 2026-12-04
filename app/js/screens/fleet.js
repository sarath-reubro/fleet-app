(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const O = () => global.OpsService;
  const V = () => global.ValidationService;
  const U = () => global.UI;
  const F = () => global.FieldService;
  const A = () => global.App;
  const P = () => global.PMScreens;
  const esc = value => U().esc(value);
  const PM = ['Production Manager'];
  const chartPath = '#/fleet/chart';

  function fleetTabs(active) {
    const tabs = [
      { value: 'vehicles', label: 'Vehicles', perm: 'view_fleet_board' },
      { value: 'drivers', label: 'Drivers', perm: 'view_fleet_board' },
      { value: 'chart', label: 'Chart', perm: 'view_daily_chart' }
    ].filter(tab => F().can(tab.perm));
    return tabs.length > 1 ? U().segmented(tabs, active, { name: 'fleet-view', hrefFor: v => '#/fleet/' + v }) : '';
  }

  function statusText(st) {
    const until = st.until && !['leave', 'weekly_off', 'unavailable'].includes(st.code) ? ` until ${st.until}` : '';
    return st.label + until;
  }

  function statusLine(st) {
    const tone = { secondary: '', purple: 'warning' }[st.tone] ?? st.tone;
    return `<div data-pm-status>${U().chip(P().formatReason(statusText(st)), { tone })}</div>`;
  }

  function dutyLine(st, kind) {
    if (!st.duty) return st.detail ? `<div class="t-caption">${esc(P().formatReason(st.detail))}</div>` : '';
    const duty = st.duty;
    const detail = kind === 'vehicle' ? S().getDriverName(duty.driver_id) : S().getVehicleLabel(duty.vehicle_id);
    const href = duty.kind === 'run' ? '../index.html#/daily-transport/detail/' + duty.id : '#/pm/trip/' + duty.id;
    const next = st.next;
    const route = duty.job ? `${S().getLocationName(duty.job.start_location_id)} → ${S().getLocationName(duty.job.end_location_id)}` : '';
    return `<a class="pm-duty-link" href="${esc(href)}"${duty.kind === 'run' ? ' target="_blank" rel="noopener"' : ''}>
      <span><strong>${esc(duty.ref)}</strong> · ${esc(duty.title)} · ${esc(detail)}</span>${U().icon('chevron-right')}
    </a>${route ? `<div class="t-caption">${esc(route)}</div>` : ''}${next ? `<div class="t-caption">Next: ${esc(next.title)} at ${esc(V().minutesToTime(next.start))}</div>` : ''}`;
  }

  function fleetFrame(active, content) {
    return `<div class="screen-pad pm-screen">
      ${fleetTabs(active)}
      <p class="t-caption">${esc(U().fullDate(S().getRefDate()))} · ${esc(S().getNowTime())}</p>
      ${content}
    </div>`;
  }

  function vehicles(ctx) {
    // Management gets these screens with its own home and tabs in S06.
    if (ctx.role === 'Management') return global.Screens.placeholder({ code: 'M02', title: 'Fleet', session: 'S06', items: ['Vehicles and drivers: live status now', 'Daily chart of runs and trips', 'View only'] });
    const list = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status));
    const content = list.map(v => {
      const st = O().getVehicleStatusAt(v.id);
      const blocked = ['workshop', 'not_motorable', 'blocked'].includes(st.code);
      const issues = S().peek('vehicleIssues').filter(i => i.vehicle_id === v.id && i.status !== 'Closed');
      return U().card(`
        <div class="pm-fleet-head">${U().vehicleThumb(v)}<div>
          <h2>${esc(v.make + ' ' + v.model)}</h2><div class="t-caption">${esc(v.registration_number)} · ${esc(P().capacity(v))} · ${esc(v.licence_category)}</div>
        </div></div>
        ${statusLine(st)}
        ${dutyLine(st, 'vehicle')}
        ${issues.length ? `<details class="pm-fleet-issues"><summary>Open issues (${issues.length})</summary>
          ${issues.map(i => `<a class="pm-duty-link" href="../index.html#/vehicle-issues/detail/${esc(i.id)}" target="_blank" rel="noopener">
            <span>${esc(i.issue_number)} · ${esc(i.title)}</span>${U().icon('box-arrow-up-right')}</a>`).join('')}
        </details>` : ''}
        <div class="pm-fleet-actions">
          ${blocked ? `<a class="btn btn-secondary" href="../index.html#/vehicles/replace/${esc(v.id)}" target="_blank" rel="noopener">Plan replacement</a>` :
            (F().can('create_trips') ? `<a class="btn btn-secondary" href="#/pm/trips/new?vehicle=${esc(v.id)}">Create trip</a>` : '')}
          ${F().can('report_issues') ? `<a class="btn btn-text" href="#/issue/new?vehicle=${esc(v.id)}">Report an issue</a>` : ''}
        </div>`, { attrs: { 'data-pm-fleet-vehicle': v.id } });
    });
    return fleetFrame('vehicles', content.join('') || U().card(U().emptyState({ icon: 'truck', text: 'No active vehicles.' })));
  }

  function drivers() {
    const list = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active');
    const content = list.map(d => {
      const st = O().getDriverStatusAt(d.id);
      const day = O().getDriverDaySummary(d.id, S().getRefDate());
      const partTime = S().isPartTime(d);
      const canStart = F().can('create_trips');
      return U().card(`
        <div class="pm-fleet-head">${U().avatar(d.full_name)}<div>
          <h2>${esc(d.full_name)}</h2><div class="t-caption">${esc(d.driver_type)} · ${esc((d.licence_categories || []).join(', '))} · <span class="pm-nowrap">${esc(d.duty_start)}–${esc(d.duty_end)}</span></div>
        </div></div>
        ${statusLine(st)}
        ${dutyLine(st, 'driver')}
        <div class="t-caption" data-pm-day-hours>Today so far: ${esc(V().formatHours(day.driving))} driving${partTime ? ' · ' + esc(V().formatHours(day.production)) + ' production' : ''}</div>
        ${st.code === 'production' && partTime && canStart && F().can('release_drivers') ? U().btnSecondary('Release for a trip', { icon: 'person-check', attrs: { 'data-pm-release': d.id } }) : ''}
        ${['free', 'on_call'].includes(st.code) && canStart ? `<a class="btn btn-secondary btn-block" href="#/pm/trips/new?driver=${esc(d.id)}">Create trip</a>` : ''}
      `, { attrs: { 'data-pm-fleet-driver': d.id } });
    });
    return fleetFrame('drivers', content.join('') || U().card(U().emptyState({ icon: 'person-badge', text: 'No active drivers.' })));
  }

  A().route('/fleet/vehicles', { roles: [...PM, 'Management'], perm: ['view_fleet_board'], title: 'Fleet', screen: 'P07', tab: 'fleet', header: 'tab', render: vehicles });
  A().route('/fleet/drivers', {
    roles: PM, perm: ['view_fleet_board'], title: 'Fleet', screen: 'P08', tab: 'fleet', header: 'tab', render: drivers,
    mount: root => {
      root.querySelectorAll('[data-pm-release]').forEach(btn => btn.addEventListener('click', async () => {
        const id = btn.dataset.pmRelease;
        if (await U().confirmSheet({
          title: `Release ${S().getDriverName(id)} from production?`, icon: 'person-check',
          message: 'Create a trip for this driver to record the release and send the assignment.',
          confirmLabel: 'Create trip for this driver'
        })) A().go(`#/pm/trips/new?driver=${encodeURIComponent(id)}`);
      }));
    }
  });

  const fullName = p => S().getUserFullName(p.user_id);
  function passengerList(pax) {
    const groups = new Map();
    pax.forEach(p => {
      const group = p.group_id ? S().getGroupName(p.group_id) : 'Individual';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(fullName(p));
    });
    return [...groups].map(([group, names]) => `<div><strong>${esc(group)}</strong><div>${names.map(esc).join(', ')}</div></div>`).join('');
  }

  function chartRun({ run, status, driver, stops, absent }) {
    const driverName = driver?.full_name || 'No driver';
    return `<details class="card pm-chart-run" data-pm-chart-run="${esc(run.id)}">
      <summary>
        <span><b>${esc(run.planned_start)}–${esc(run.planned_end)}</b><strong>${esc(run.name)}</strong><span class="t-caption">${esc(driverName)} · ${esc(run.run_number)} · ${run.passenger_count} employees</span></span>
        ${U().icon('chevron-down')}
      </summary>
      <div class="pm-badges">${U().chip(run.status === 'Unassigned' ? 'Needs driver' : run.status)}
        ${['Driver unavailable', 'Cover driver', 'Changed for this day'].includes(status) ? U().chip(status) : ''}
      </div>
      <ol class="pm-chart-stops">${stops.map(s => `<li data-pm-chart-stop>
        <strong>${esc(s.planned_time)} · ${esc(S().getLocationName(s.location_id))}</strong>
        <div class="t-caption">${esc(s.activity)}${s.actual_time ? ' · Actual ' + esc(s.actual_time) : ''}</div>
        ${s.on.length ? `<div data-pm-chart-on class="pm-chart-pax"><span>Getting on</span>${passengerList(s.on)}</div>` : ''}
        ${s.off.length ? `<div data-pm-chart-off class="pm-chart-pax"><span>Getting off</span>${passengerList(s.off)}</div>` : ''}
      </li>`).join('')}</ol>
      ${absent.length ? `<div class="note-card" data-pm-chart-absent><strong>Not travelling</strong><div>${absent.map(a => `${esc(fullName(a))} (${esc(a.absence_reason)})`).join(', ')}</div></div>` : ''}
    </details>`;
  }

  function chartShare(chart) {
    const runs = chart.groups.flatMap(group => group.runs).map(row => row.run).sort((a, b) => a.planned_start.localeCompare(b.planned_start));
    return [`*${chart.company} transport – ${V().formatDayShort(chart.date)}*`,
      ...runs.map(r => `${r.planned_start} ${r.name} – ${r.driver_id ? S().getDriverName(r.driver_id) : 'NO DRIVER'} (${S().getVehicleLabel(r.vehicle_id)}, ${r.passenger_count} pax)`),
      ...chart.trips.map(j => `${U().time(j.planned_start)} ${j.trip_number} ${S().getTripTypeName(j.trip_type_id)} – ${S().getDriverName(j.driver_id)} (${S().getVehicleLabel(j.vehicle_id)})`)
    ].join('\n');
  }

  function printHtml(chart) {
    const runTable = ({ run, driver, stops, absent }) => `<h3>${esc(run.planned_start)}–${esc(run.planned_end)} · ${esc(run.name)} · ${esc(driver?.full_name || 'No driver')}</h3>
      <table class="ps-table"><thead><tr><th>Time</th><th>Stop</th><th>Activity</th><th>Getting on</th><th>Getting off</th><th>Actual</th></tr></thead>
      <tbody>${stops.map(s => `<tr><td>${esc(s.planned_time)}</td><td>${esc(S().getLocationName(s.location_id))}</td><td>${esc(s.activity)}</td>
        <td>${s.on.map(fullName).map(esc).join(', ')}</td><td>${s.off.map(fullName).map(esc).join(', ')}</td><td>${esc(s.actual_time || '—')}</td></tr>`).join('')}</tbody></table>
      ${absent.length ? `<p>Not travelling: ${absent.map(a => `${esc(fullName(a))} (${esc(a.absence_reason)})`).join(', ')}</p>` : ''}`;
    return `<article class="ps pm-chart-print"><h1>Daily transport chart</h1><p>${esc(chart.company)} · ${esc(U().fullDate(chart.date))}</p>
      ${chart.groups.map(({ vehicle, runs }) => `<h2>${esc(vehicle ? `${vehicle.registration_number} · ${vehicle.make} ${vehicle.model}` : 'No vehicle')}</h2>${runs.map(runTable).join('')}`).join('') || '<p>No staff runs on this day.</p>'}
      <h2>Other trips</h2>${chart.trips.map(j => `<p>${esc(U().time(j.planned_start))} · ${esc(j.trip_number)} · ${esc(S().getTripTypeName(j.trip_type_id))} ·
        ${esc(S().getLocationName(j.start_location_id))} → ${esc(S().getLocationName(j.end_location_id))} · ${esc(S().getVehicleLabel(j.vehicle_id))} · ${esc(S().getDriverName(j.driver_id))} · ${esc(j.status)}</p>`).join('') || '<p>No other trips.</p>'}</article>`;
  }

  function renderChart(ctx) {
    const date = ctx.query.get('date') || S().getRefDate();
    const chart = F().dailyChart(date);
    return `<div class="screen-pad pm-screen">
      ${ctx.role === 'Production Manager' ? fleetTabs('chart') : ''}
      ${P().dayPicker(date, chartPath)}
      <div class="pm-grid">
        ${U().btnPrimary('Print / PDF', { icon: 'printer', attrs: { 'data-pm-chart-print': true } })}
        <a class="btn btn-secondary" href="https://wa.me/?text=${encodeURIComponent(chartShare(chart))}" target="_blank" rel="noopener" data-pm-chart-share>${U().icon('whatsapp')}<span>Share</span></a>
      </div>
      ${chart.groups.length ? chart.groups.map(({ vehicle, runs }) => `
        <div class="section-title"><span class="st-text">${vehicle ? `${esc(vehicle.make)} ${esc(vehicle.model)} · <span class="pm-nowrap">${esc(vehicle.registration_number)}</span>` : 'No vehicle'}</span></div>
        ${runs.sort((a, b) => a.run.planned_start.localeCompare(b.run.planned_start)).map(chartRun).join('')}
      `).join('') : U().card(U().emptyState({ icon: 'bus-front', text: 'No staff runs on this day.' }))}
      ${U().sectionTitle('Other trips')}
      ${chart.trips.length ? U().card(chart.trips.map(j => ctx.role === 'Production Manager' ? P().tripRow(j) : U().listRow({
        time: U().time(j.planned_start), title: `${j.trip_number} · ${S().getTripTypeName(j.trip_type_id)}`, sub: `${S().getLocationName(j.start_location_id)} → ${S().getLocationName(j.end_location_id)}`, chip: j.status
      })).join(''), { flush: true }) : '<p class="t-caption">No other trips.</p>'}
    </div>`;
  }

  A().route('/fleet/chart', {
    roles: [...PM, 'Driver'], perm: ['view_daily_chart'], title: 'Daily chart', screen: 'P09', parent: '#/fleet/vehicles',
    tab: ctx => ctx.role === 'Production Manager' ? 'fleet' : null, header: ctx => ctx.role === 'Production Manager' ? 'tab' : 'inner',
    render: renderChart,
    mount: (root, ctx) => {
      P().wireDate(root, chartPath);
      const date = ctx.query.get('date') || S().getRefDate();
      root.querySelector('[data-pm-chart-print]').addEventListener('click', () => {
        let printRoot = document.getElementById('printRoot');
        if (!printRoot) {
          printRoot = document.createElement('div');
          printRoot.id = 'printRoot';
          document.body.appendChild(printRoot);
        }
        printRoot.innerHTML = printHtml(F().dailyChart(date));
        document.body.classList.add('printing');
        global.print();
        setTimeout(global.DriverDay.endPrint, 500);
      });
      root.querySelector('[data-pm-chart-share]').addEventListener('click', e => {
        if (!navigator.share) return;
        e.preventDefault();
        navigator.share({ title: `Daily transport chart · ${U().fullDate(date)}`, text: chartShare(F().dailyChart(date)) }).catch(() => {});
      });
    }
  });
})(window);
