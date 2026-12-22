(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const O = () => global.OpsService;
  const V = () => global.ValidationService;
  const U = () => global.UI;
  const F = () => global.FieldService;
  const A = () => global.App;
  const P = () => global.PMScreens;
  const RS = () => global.RequestService;
  const esc = value => U().esc(value);
  const fleetRoles = ['Production Manager', 'Management', 'Department Head']; // v1.1: heads see the board read-only (spec 3)
  const selections = new Map();
  const chartPath = '#/fleet/chart';

  function fleetTabs(active) {
    const tabs = [
      { value: 'vehicles', label: 'Vehicles', perm: 'view_fleet_board' },
      { value: 'drivers', label: 'Drivers', perm: 'view_fleet_board' },
      { value: 'chart', label: 'Daily chart', perm: 'view_daily_chart' },
      { value: 'map', label: 'Map', perm: 'view_live_map' }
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

  function dutyLine(st, kind, readOnly) {
    if (!st.duty) return st.detail ? `<div class="t-caption">${esc(P().formatReason(st.detail))}</div>` : '';
    const duty = st.duty;
    const detail = kind === 'vehicle' ? S().getDriverName(duty.driver_id) : S().getVehicleLabel(duty.vehicle_id);
    const href = duty.kind === 'run' ? '../index.html#/daily-transport/detail/' + duty.id : '#/pm/trip/' + duty.id;
    const next = st.next;
    const route = duty.job ? P().placesOf(duty.job) : '';
    const summary = `<span><strong>${esc(duty.ref)}</strong> · ${esc(duty.title)} · ${esc(detail)}</span>`;
    return (readOnly ? `<div class="pm-duty-summary">${summary}</div>` :
      `<a class="pm-duty-link" href="${esc(href)}"${duty.kind === 'run' ? ' target="_blank" rel="noopener"' : ''}>${summary}${U().icon('chevron-right')}</a>`) +
      `${route ? `<div class="t-caption">${esc(route)}</div>` : ''}${next ? `<div class="t-caption">Next: ${esc(next.title)} at ${esc(V().minutesToTime(next.start))}</div>` : ''}`;
  }

  const readOnlyFor = ctx => ctx.role !== 'Production Manager';
  // A driver on call is free for work, so both count as Free, as on the home screen.
  const groupOf = st => (['free', 'on_call'].includes(st.code) ? 'Free' : st.label);

  // One chip per state that exists now, plus the vehicles somebody holds away from the office.
  function filterChips(path, items, show, held) {
    const labels = [...new Set(items.map(x => groupOf(x.st)))].sort((a, b) => (b === 'Free') - (a === 'Free'));
    const href = v => `#${path}${v ? '?show=' + encodeURIComponent(v) : ''}`;
    const chips = labels.map(label => ({ label, n: items.filter(x => groupOf(x.st) === label).length }));
    if (held) chips.push({ label: 'Held', n: held });
    return P().chipRow([{ label: 'All', n: items.length, on: !show, href: href('') }, ...chips.map(c => ({ ...c, on: c.label === show, href: href(c.label === show ? '' : c.label) }))]);
  }

  // Who holds the vehicle and where, and what the driver answered to "bring it back".
  function holdLines(hold, text) {
    return hold ? `${text ? `<div data-pm-hold>${U().iconLine('geo-alt', text)}</div>` : ''}${hold.ask_text ? `<div data-pm-bring>${U().iconLine('arrow-return-left', hold.ask_text, 'warn')}</div>` : ''}` : '';
  }
  const bringButton = (hold, vehicleId) => (hold && hold.can_ask && F().can('create_trips') ? U().btnPrimary('Ask to bring it back', { icon: 'arrow-return-left', attrs: { 'data-pm-bring-back': vehicleId } }) : '');

  function wireBringBack(root) {
    root.querySelectorAll('[data-pm-bring-back]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.pmBringBack;
      const v = S().getById('vehicles', id);
      const hold = RS().holdOf(id);
      if (!hold) return;
      const base = S().getLocationName(v.base_site_id);
      if (!(await U().confirmSheet({ title: `Ask ${hold.driver} to bring ${v.registration_number} back?`, icon: 'arrow-return-left', confirmLabel: 'Ask to bring it back', message: `The vehicle is at ${hold.place}. The driver is asked to bring it to ${base} now.` }))) return;
      const result = F().askBringBack(id);
      U().toast(result.ok ? `Asked ${hold.driver} to bring ${v.registration_number} back.` : result.error, { error: !result.ok });
      if (result.ok) A().rerender();
    }));
  }

  function fleetFrame(active, content) {
    return `<div class="screen-pad pm-screen">
      ${fleetTabs(active)}
      <p class="t-caption">${esc(U().fullDate(S().getRefDate()))} · ${esc(S().getNowTime())}</p>
      ${content}
    </div>`;
  }

  function fleetSplit(rows, content, label) {
    return `<div class="split-view fleet-split">
      <div class="split-list">${U().card(rows.join(''), { flush: true })}</div>
      <section class="fleet-details" aria-label="${esc(label)}">${content}</section>
    </div>`;
  }

  function wireFleetSelection(root, ctx) {
    const details = root.querySelector('.fleet-details');
    if (!details) return;
    const list = root.querySelector('.split-list');
    const buttons = [...list.querySelectorAll('[data-fleet-select]')];
    const cards = [...details.querySelectorAll('[data-fleet-item]')];
    const key = ctx.user.id + ctx.path;
    function select(id) {
      buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.fleetSelect === id)));
      cards.forEach(card => {
        const selected = card.dataset.fleetItem === id;
        card.toggleAttribute('data-selected', selected);
        if (selected && card.tagName === 'DETAILS' && getComputedStyle(list).display !== 'none') card.open = true;
      });
      selections.set(key, id);
    }
    buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.fleetSelect)));
    const prior = buttons.find(button => button.dataset.fleetSelect === selections.get(key));
    if (buttons.length) select((prior || buttons[0]).dataset.fleetSelect);
  }

  function selectRow(id, title, sub, time) {
    return U().listRow({ title, sub, time, attrs: { 'data-fleet-select': id, 'aria-pressed': 'false' } });
  }

  function outsideRow({ job, booking }, readOnly) {
    if (!readOnly && booking) return global.Outside.card({ booking }, { href: `#/outside/${booking.id}` });
    const type = S().getById('vehicleTypes', (booking || job).vehicle_type_id) || {};
    return U().infoCard({ id: job.trip_number || job.job_number, pills: U().chip((booking && booking.status) || job.status), title: `${type.name || 'Outside vehicle'}, ${U().time(job.planned_start)}`, lines: [['building', P().departmentText(job), 'muted']] });
  }

  function vehicles(ctx) {
    const readOnly = readOnlyFor(ctx);
    const items = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => ({ v, st: O().getVehicleStatusAt(v.id), hold: RS().holdOf(v.id) }));
    const show = ctx.query.get('show') || '';
    const list = items.filter(x => !show || (show === 'Held' ? x.hold : groupOf(x.st) === show));
    const outside = RS().outsideToday(S().getRefDate());
    const rows = [];
    const content = list.map(({ v, st, hold: held }) => {
      const hold = st.duty ? null : held;
      const model = v.make + ' ' + v.model;
      rows.push(selectRow(v.id, v.registration_number, model + ' · ' + P().formatReason(statusText(st))));
      const blocked = ['workshop', 'not_motorable', 'blocked'].includes(st.code);
      const issues = S().peek('vehicleIssues').filter(i => i.vehicle_id === v.id && i.status !== 'Closed');
      return U().card(`
        <div class="pm-fleet-head">${U().vehicleThumb(v)}<div>
          <h2>${esc(v.registration_number)}</h2><div class="t-caption">${esc(model)} · ${esc(P().capacity(v))} · ${esc(v.licence_category)}</div>
        </div></div>
        ${statusLine(st)}
        ${dutyLine(st, 'vehicle', readOnly)}
        ${holdLines(hold, hold && hold.phrase)}
        ${readOnly && issues.length ? `<div class="t-caption">Open issues (${issues.length})</div>` : ''}
        ${!readOnly && issues.length ? `<details class="pm-fleet-issues"><summary>Open issues (${issues.length})</summary>
          ${issues.map(i => `<a class="pm-duty-link" href="../index.html#/vehicle-issues/detail/${esc(i.id)}" target="_blank" rel="noopener">
            <span>${esc(i.issue_number)} · ${esc(i.title)}</span>${U().icon('box-arrow-up-right')}</a>`).join('')}
        </details>` : ''}
        ${readOnly ? '' : `<div class="fleet-acts">${bringButton(hold, v.id)}<div class="pm-fleet-actions">
          ${blocked ? `<a class="btn btn-secondary" href="../index.html#/vehicles/replace/${esc(v.id)}" target="_blank" rel="noopener">Plan replacement</a>` :
            (F().can('create_trips') ? `<a class="btn btn-secondary" href="#/pm/trips/new?vehicle=${esc(v.id)}">Create trip</a>` : '')}
          ${F().can('report_issues') ? `<a class="btn btn-text" href="#/issue/new?vehicle=${esc(v.id)}">Report an issue</a>` : ''}
        </div></div>`}`, { attrs: { 'data-pm-fleet-vehicle': v.id, 'data-fleet-item': v.id } });
    });
    return fleetFrame('vehicles', `${filterChips('/fleet/vehicles', items, show, items.filter(x => x.hold).length)}
      ${rows.length ? fleetSplit(rows, content.join(''), 'Vehicle details') : U().card(U().emptyState({ icon: 'truck', text: show ? 'No vehicle is in this state now.' : 'No active vehicles.' }))}
      ${show ? '' : `${U().sectionTitle('Outside vehicles today')}${outside.length ? `<div class="stack" data-pm-outside>${outside.map(x => outsideRow(x, readOnly)).join('')}</div>` : '<p class="t-caption" data-pm-outside>No outside vehicles today.</p>'}`}`);
  }

  function drivers(ctx) {
    const readOnly = readOnlyFor(ctx);
    const items = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').map(d => ({ d, st: O().getDriverStatusAt(d.id) }));
    const show = ctx.query.get('show') || '';
    const rows = [];
    const content = items.filter(x => !show || groupOf(x.st) === show).map(({ d, st }) => {
      const day = O().getDriverDaySummary(d.id, S().getRefDate());
      const partTime = S().isPartTime(d);
      const canStart = !readOnly && F().can('create_trips');
      const log = st.duty ? null : S().peek('vehicleCustodyLogs').find(c => !c.to && c.driver_id === d.id);
      const hold = log && RS().holdOf(log.vehicle_id);
      rows.push(selectRow(d.id, d.full_name, P().formatReason(statusText(st))));
      return U().card(`
        <div class="pm-fleet-head">${U().avatar(d.full_name)}<div class="cr-main">
          <h2>${esc(d.full_name)}</h2><div class="t-caption">${esc(d.driver_type)} · ${esc((d.licence_categories || []).join(', '))}<br>Duty ${esc(d.duty_start)}–${esc(d.duty_end)}</div>
        </div>${!readOnly && d.phone ? `<a class="icon-btn call" href="${esc(global.Screens.telHref(d.phone))}" aria-label="Call ${esc(d.full_name)}">${U().icon('telephone-fill')}</a>` : ''}</div>
        ${statusLine(st)}
        ${dutyLine(st, 'driver', readOnly)}
        ${holdLines(hold, st.code === 'break' ? '' : hold && `Has ${hold.vehicle} at ${hold.place} since ${U().time(hold.from)}`)}
        <div class="t-caption" data-pm-day-hours>Today so far: ${esc(V().formatHours(day.driving))} driving${partTime ? ' · ' + esc(V().formatHours(day.production)) + ' production' : ''}</div>
        ${readOnly ? '' : `<div class="fleet-acts">${bringButton(hold, log && log.vehicle_id)}
        ${st.code === 'production' && partTime && canStart && F().can('release_drivers') ? U().btnSecondary('Release for a trip', { icon: 'person-check', attrs: { 'data-pm-release': d.id } }) : ''}
        ${['free', 'on_call'].includes(st.code) && canStart ? `<a class="btn btn-secondary btn-block" href="#/pm/trips/new?driver=${esc(d.id)}">Create trip</a>` : ''}</div>`}
      `, { attrs: { 'data-pm-fleet-driver': d.id, 'data-fleet-item': d.id } });
    });
    return fleetFrame('drivers', `${filterChips('/fleet/drivers', items, show)}
      ${rows.length ? fleetSplit(rows, content.join(''), 'Driver details') : U().card(U().emptyState({ icon: 'person-badge', text: show ? 'No driver is in this state now.' : 'No active drivers.' }))}`);
  }

  A().route('/fleet/vehicles', { roles: fleetRoles, perm: ['view_fleet_board'], title: 'Fleet', screen: 'P07', tab: 'fleet', header: 'tab', render: vehicles, mount: (root, ctx) => { wireFleetSelection(root, ctx); wireBringBack(root); } });
  A().route('/fleet/drivers', {
    roles: fleetRoles, perm: ['view_fleet_board'], title: 'Fleet', screen: 'P08', tab: 'fleet', header: 'tab', render: drivers,
    mount: (root, ctx) => {
      wireFleetSelection(root, ctx);
      wireBringBack(root);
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

  // ---------------------------------------------------------------- P09: the day's runs with counts, never with names
  const PARTS = [['Morning', r => r.start < '11:00'], ['Midday', r => r.start >= '11:00' && r.start < '16:00'], ['Evening', r => r.start >= '16:00']];

  function chartRun(run, date) {
    const v = S().getById('vehicles', run.vehicle_id);
    const seats = v ? Number(v.passenger_capacity) || 0 : 0;
    // Staff get on and off on the way, so the seats are held against the most people on board at once.
    const real = S().getById('dailyTransportRuns', run.id) || global.DailyTransportEngine.getRunsBetween(date, date).find(r => r.id === run.id);
    const most = (real && O().maxPaxOnboard(real)) || run.count;
    return `<details class="card pm-chart-run" data-pm-chart-run="${esc(run.id)}" data-fleet-item="${esc(run.id)}">
      <summary>
        <span><b>${esc(run.start)}–${esc(run.end)}</b><strong>${esc(run.name)}</strong><span class="t-caption">${esc(run.driver === 'NO DRIVER' ? 'No driver' : run.driver)} · ${esc(run.vehicle)}</span></span>
        ${U().icon('chevron-down')}
      </summary>
      <div class="chart-load"><span>${esc(run.label)}</span>${seats ? `<span class="${most > seats ? 'pm-bad' : ''}">${most !== run.count ? `${most} at once in ` : ''}${seats} seats</span>` : ''}${U().chip(run.status === 'Unassigned' ? 'Needs driver' : run.status)}</div>
      ${seats ? `<div class="progress" aria-hidden="true"><span style="width:${Math.min(100, Math.round((most / seats) * 100))}%"></span></div>` : ''}
      <ol class="chart-stops">${run.stops.map(s => `<li data-pm-chart-stop><time>${esc(s.time)}</time><span class="ds-main"><b>${esc(s.place)}</b>${esc(s.activity)}${s.actual ? ` · Reached ${esc(s.actual)}` : ''}</span><span class="cs-count">${/expected/.test(s.text) ? `${run.count} expected` : ''}</span></li>`).join('')}</ol>
    </details>`;
  }

  function printHtml(chart) {
    const runTable = run => `<h3>${esc(run.start)}–${esc(run.end)} · ${esc(run.name)} (${esc(run.ref)})</h3><p>${esc(run.vehicle)} · ${esc(run.driver === 'NO DRIVER' ? 'No driver' : run.driver)} · ${esc(run.label)}</p>
      <table class="ps-table"><thead><tr><th>Time</th><th>Stop</th><th>Activity</th><th>People</th><th>Actual</th></tr></thead>
      <tbody>${run.stops.map(s => `<tr><td>${esc(s.time)}</td><td>${esc(s.place)}</td><td>${esc(s.activity)}</td><td>${esc(s.text)}</td><td>${esc(s.actual || '—')}</td></tr>`).join('')}</tbody></table>`;
    return `<article class="ps pm-chart-print"><h1>Daily transport chart</h1><p>${esc(chart.company)} · ${esc(U().fullDate(chart.date))}</p>
      ${chart.runs.map(runTable).join('') || '<p>No staff runs on this day.</p>'}
      <h2>Other trips</h2>${chart.trips.map(j => `<p>${esc(j.start)}–${esc(j.end)} · ${esc(j.ref)} · ${esc(j.name)} · ${esc(j.vehicle)} · ${esc(j.driver)} · ${esc(j.status)}</p>`).join('') || '<p>No other trips.</p>'}</article>`;
  }

  function renderChart(ctx) {
    const date = ctx.query.get('date') || S().getRefDate();
    const chart = O().dailyChart(date);
    const part = PARTS.find(([k]) => k === ctx.query.get('part'));
    const href = p => `${chartPath}?date=${date}${p ? '&part=' + p : ''}`;
    const runs = chart.runs.filter(r => !part || part[1](r));
    const trips = S().peek('jobs').filter(j => j.date === date && j.status !== 'Cancelled').sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)));
    const rows = runs.map(r => selectRow(r.id, r.name, r.vehicle, r.start));
    return `<div class="screen-pad pm-screen">
      ${ctx.role !== 'Driver' ? fleetTabs('chart') : ''}
      <div class="lean">${P().dayPicker(date, chartPath)}</div>
      ${P().chipRow([{ label: 'All', n: chart.runs.length, on: !part, href: href('') }, ...PARTS.map(([label, fn]) => ({ label, n: chart.runs.filter(fn).length, on: !!part && part[0] === label, href: href(label) })).filter(c => c.n || c.on)])}
      ${rows.length ? fleetSplit(rows, runs.map(r => chartRun(r, date)).join(''), 'Run stops') :
        U().card(U().emptyState({ icon: 'bus-front', text: part ? 'No staff runs in this part of the day.' : 'No staff runs on this day.' }))}
      ${U().sectionTitle('Other trips')}
      ${!trips.length ? '<p class="t-caption">No other trips.</p>' : ctx.role === 'Production Manager' ? `<div class="stack">${trips.map(P().tripRow).join('')}</div>` : U().card(trips.map(j => U().listRow({
        time: U().time(j.planned_start), title: `${j.trip_number} · ${S().getTripTypeName(j.trip_type_id)}`, sub: `${S().getLocationName(j.start_location_id)} → ${S().getLocationName(j.end_location_id)}`, chip: j.status
      })).join(''), { flush: true })}
      ${ctx.role !== 'Production Manager' ? '' : `${U().sectionTitle('Share this chart')}<div class="pm-grid pm-quick">
        ${U().btnSecondary('Print or PDF', { icon: 'printer', attrs: { 'data-pm-chart-print': true } })}
        ${U().btnSecondary('Copy for Teams', { icon: 'clipboard', attrs: { 'data-pm-chart-share': true } })}
      </div>`}
    </div>`;
  }

  A().route('/fleet/chart', {
    roles: [...fleetRoles, 'Driver'], perm: ['view_daily_chart'], title: 'Daily chart', screen: 'P09', parent: '#/fleet/vehicles',
    tab: ctx => ctx.role !== 'Driver' ? 'fleet' : null, header: ctx => ctx.role !== 'Driver' ? 'tab' : 'inner',
    render: renderChart,
    mount: (root, ctx) => {
      P().wireDate(root, chartPath);
      wireFleetSelection(root, ctx);
      const date = ctx.query.get('date') || S().getRefDate();
      root.querySelector('[data-pm-chart-print]')?.addEventListener('click', () => {
        let printRoot = document.getElementById('printRoot');
        if (!printRoot) {
          printRoot = document.createElement('div');
          printRoot.id = 'printRoot';
          document.body.appendChild(printRoot);
        }
        printRoot.innerHTML = printHtml(O().dailyChart(date));
        document.body.classList.add('printing');
        global.print();
        setTimeout(global.DriverDay.endPrint, 500);
      });
      root.querySelector('[data-pm-chart-share]')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(O().chartShareText(date)); U().toast('Copied. Paste it in Teams.'); } catch (e) { U().toast('This phone does not allow copying.', { error: true }); }
      });
    }
  });

  global.Fleet = { roles: fleetRoles, tabs: fleetTabs };
})(window);
