(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const O = () => global.OpsService;
  const V = () => global.ValidationService;
  const U = () => global.UI;
  const F = () => global.FieldService;
  const A = () => global.App;
  const esc = value => U().esc(value);
  const roles = ['Production Manager'];
  const loc = id => S().getLocationName(id);
  const ref = j => j.trip_number || j.job_number;
  const createPath = '#/pm/trips/new';
  const RS = () => global.RequestService;
  const FREE_STATES = ['Assigned', 'Unassigned', 'Planned', 'Pending Assignment'];
  const adminLink = hash => '../index.html' + hash;
  const allowed = perm => F().can(perm);
  const day = () => S().getRefDate();
  const formatWeight = items => (items || []).map(i => `${i.material === 'Other' ? i.custom_material || i.material : i.material} · ${i.quantity} ${i.unit}${i.weight_kg ? ' · ' + U().kg(i.weight_kg) : ''}`).join(', ');
  const capacity = v => (v.vehicle_class || 'Passenger') === 'Goods'
    ? (v.load_capacity_kg ? U().kg(v.load_capacity_kg) : 'Capacity unavailable') : `${v.passenger_capacity} seats`;
  const formatReason = text => text.replace(/\b(?:RUN-\d{8}-\d+|TT\d+-\d{4})\b/g, 'staff run').replace(/\b\d{4}-\d{2}-\d{2}\b/g, date => V().formatDayShort(date));

  function vehicleCards(options, selected) {
    if (!options.length) return U().emptyState({ icon: 'truck', text: 'No vehicles in this class.' });
    return `<div class="pm-picks">${options.map(({ vehicle: v, reasons, selectable }) => `
      <button type="button" class="pm-pick pm-vehicle-pick" data-pm-vehicle="${esc(v.id)}" aria-pressed="${v.id === selected}" ${selectable ? '' : 'disabled'}>
        ${U().vehicleThumb(v)}
        <span class="pm-pick-body"><strong>${esc(v.registration_number)}</strong>
          <span>${esc(v.make + ' ' + v.model)} · ${esc(capacity(v))}</span>
          <span data-pm-vehicle-reason class="${reasons.length ? 'pm-bad' : 'pm-good'}">${esc(formatReason(reasons.length ? reasons.join(', ') : 'Available now'))}</span>
        </span>
        ${v.id === selected ? U().icon('check-circle-fill', 'pm-selected') : ''}
      </button>`).join('')}</div>`;
  }

  function driverCards(options, selected, showLicences = false) {
    if (!options.length) return U().emptyState({ icon: 'person-badge', text: 'No drivers are listed.' });
    return `<div class="pm-picks">${options.map(({ driver: d, ok, selectable, reasons, tags }) => `
      <button type="button" class="pm-pick" data-pm-driver="${esc(d.id)}" aria-pressed="${d.id === selected}" ${selectable ? '' : 'disabled'}>
        <span class="pm-pick-body"><strong>${esc(d.full_name)}${showLicences ? ` (${esc((d.licence_categories || []).join('/'))})` : ''}</strong>
          <span data-pm-driver-reason class="${ok ? '' : 'pm-bad'}">${esc(formatReason(ok ? (tags.join(', ') || 'Free') : 'Not available: ' + reasons.join('; ')))}</span>
        </span>
        ${d.id === selected ? U().icon('check-circle-fill', 'pm-selected') : ''}
      </button>`).join('')}</div>`;
  }

  function resources(options, vehicleId, driverId, { licences = false } = {}) {
    return `<div data-pm-resources>
      ${U().sectionTitle('Vehicle')}
      ${options.vehicles.length && !options.vehicles.some(v => v.selectable) ? '<p class="t-caption">No vehicle can be assigned for these details. Check the reasons below.</p>' : ''}
      ${vehicleCards(options.vehicles, vehicleId)}
      ${U().sectionTitle('Driver · best first')}
      ${driverCards(options.drivers, driverId, licences)}
    </div>`;
  }

  // The driver's day in one strip: staff runs, trips and breaks. A trip that has not started can take the stops of this plan.
  function driverDay(driverId, date, { except = '' } = {}) {
    const strip = RS().driverDay(driverId, date);
    if (!strip) return '';
    return `<div class="day-strip" data-driver-day><div class="field-label">${esc(strip.name)}, ${esc(V().formatDayShort(date))}</div>
      ${strip.items.length ? `<ul>${strip.items.map(i => `<li><time>${esc(i.start)}${i.end ? `–${esc(i.end)}` : ''}</time><span class="ds-main"><b>${esc(i.kind === 'break' ? i.title : i.kind === 'run' ? i.title : i.ref)}</b>${esc(i.kind === 'run' ? 'Staff run' : i.place)}</span>
        ${i.can_add && except !== 'all' && except !== i.id ? `<button type="button" class="btn btn-text ds-add" data-day-add="${esc(i.id)}">Add to this trip</button>` : ''}</li>`).join('')}</ul>` : '<p class="t-caption">Nothing planned on this day.</p>'}</div>`;
  }

  function resultError(el, message = '') {
    const box = el.querySelector('[data-pm-error]');
    if (!box) return;
    box.hidden = !message;
    box.textContent = formatReason(message);
    if (message) box.scrollIntoView({ block: 'nearest' });
  }

  const errorBox = '<div data-pm-error class="form-alert pm-error" role="alert" hidden></div>';

  function showError(el, result) {
    const input = el.querySelector(`[data-field="${CSS.escape(result.field || '')}"] input, [data-field="${CSS.escape(result.field || '')}"] select, [data-field="${CSS.escape(result.field || '')}"] textarea`);
    if (input) {
      U().setFieldError(el, result.field, result.error);
      input.focus();
    } else resultError(el, result.error);
  }

  function confirmRelease(pick, from, to) {
    if (!pick?.needsRelease) return Promise.resolve(true);
    if (!allowed('release_drivers')) {
      U().toast('You do not have permission to release this driver from production.', { error: true });
      return Promise.resolve(false);
    }
    return U().confirmSheet({
      title: 'Release from production?', icon: 'person-check', confirmLabel: 'Confirm release',
      message: `${pick.driver.full_name} is working in production. Release the driver from ${U().time(from)} to ${U().time(to)} for this trip?`
    });
  }

  function reasonSheet({ title, message, label, danger = true, submit }) {
    const modal = U().sheet({
      title, body: `<p class="sh-msg">${esc(message)}</p>${errorBox}${U().textarea({ label: 'Reason', name: 'reason', rows: 2, required: true })}`,
      actions: (danger ? U().btnDanger : U().btnPrimary)(label, { attrs: { 'data-pm-submit': true } })
    });
    modal.el.querySelector('[data-pm-submit]').addEventListener('click', async event => {
      const why = modal.el.querySelector('[name="reason"]').value.trim();
      if (!why) { showError(modal.el, { field: 'reason', error: 'Enter a reason.' }); return; }
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await submit(why);
        if (result?.ok) modal.close(true);
        else if (result) showError(modal.el, result);
      } finally {
        button.disabled = false;
      }
    });
    return modal;
  }

  function dayPicker(date, path, params = {}) {
    const link = value => path + '?' + new URLSearchParams({ ...params, date: value });
    return `<div class="pm-date-row">
      <a class="icon-btn" aria-label="Previous day" href="${esc(link(V().addDaysToDate(date, -1)))}">${U().icon('chevron-left')}</a>
      ${U().dateField({ label: 'Date', name: 'pm_date', value: date })}
      <a class="icon-btn" aria-label="Next day" href="${esc(link(V().addDaysToDate(date, 1)))}">${U().icon('chevron-right')}</a>
    </div>`;
  }

  function wireDate(root, path, params = {}) {
    root.querySelector('[name="pm_date"]')?.addEventListener('change', e => {
      if (e.target.value) A().go(path + '?' + new URLSearchParams({ ...params, date: e.target.value }));
    });
  }

  // ---------------------------------------------------------------- A trip in one card
  const requestsOf = j => RS().requestIdsOfTrip(j).map(id => S().getById('vehicleRequests', id)).filter(r => r && !['Rejected'].includes(r.status));
  // The departments a trip works for: those of its requests, else its own.
  function departmentIds(j) {
    const ids = [...new Set(requestsOf(j).filter(r => r.status !== 'Cancelled').map(r => r.department_id).filter(Boolean))];
    return ids.length ? ids : [j.department_id].filter(Boolean);
  }
  function departmentText(j) {
    const names = departmentIds(j).map(id => RS().departmentName(id));
    return names.length > 1 ? `${names[0]} + ${names.length - 1}` : names[0] || '';
  }
  const leftOf = j => RS().tasksOfTrip(j.id).filter(t => ['partly_done', 'not_done'].includes(t.outcome));
  const isOutside = j => j.vehicle_mode === 'outside';
  const changesOf = j => S().peek('tripChangeRequests').filter(c => c.job_id === j.id);
  function placesOf(j) {
    const stops = RS().tasksOfTrip(j.id).filter(t => t.status !== 'Cancelled').map(t => t.location_id);
    const ids = [j.start_location_id, ...(stops.length ? stops : [j.end_location_id])];
    return ids.filter((id, i) => id && id !== ids[i - 1]).map(loc).join(' → ');
  }

  function tripRow(j) {
    const booking = isOutside(j) ? RS().outsideBookingForJob(j.id) : null;
    const v = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
    const left = leftOf(j);
    const status = left.length && j.status === 'Completed' ? 'Partly done' : j.status;
    const type = booking || isOutside(j) ? (S().getById('vehicleTypes', (booking || j).vehicle_type_id) || {}).name || 'vehicle' : '';
    return U().infoCard({
      id: ref(j), href: `#/pm/trip/${j.id}`, attrs: { 'data-pm-trip': j.id },
      pills: `${j.priority ? U().priorityPill(j.priority) : ''}${isOutside(j) ? '<span class="tag blue">Outside</span>' : ''}${U().chip(status)}`,
      title: `${U().time(j.planned_start)}–${U().time(j.revised_end || j.expected_end)} ${S().getTripTypeName(j.trip_type_id)}`,
      lines: [
        ['signpost-split', placesOf(j)],
        isOutside(j) ? ['truck', [`Outside ${type.toLowerCase()}`, booking && booking.supplier].filter(Boolean).join(' · ')]
          : (j.driver_id || v ? ['person', [j.driver_id ? S().getDriverName(j.driver_id) : 'No driver', v ? `${v.registration_number} ${v.model}` : 'No vehicle'].join(' · ')] : ['person', 'Needs a driver and a vehicle', 'warn']),
        ['building', departmentText(j), 'muted'],
        left.length && ['info-circle', left.map(t => `${RS().OUTCOMES[t.outcome]}${t.outcome_remark ? ': ' + t.outcome_remark : ''}`).join('; '), 'warn']
      ],
      alert: !['Completed', 'Cancelled'].includes(j.status) && changesOf(j).some(c => c.status === 'Waiting') ? 'The driver asks to change a stop' : ''
    });
  }

  function dispatchLive() {
    const today = day();
    const vehicles = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status)).map(v => O().getVehicleStatusAt(v.id));
    const drivers = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').map(d => O().getDriverStatusAt(d.id));
    const runs = global.DailyTransportEngine.getRunsBetween(today, today).filter(r => r.status !== 'Cancelled');
    const trips = S().peek('jobs').filter(j => j.date === today && j.status !== 'Cancelled');
    return { vehicles, drivers, runs, trips,
      doneRuns: runs.filter(r => r.status === 'Completed').length,
      nextRun: runs.filter(r => ['Assigned', 'Unassigned'].includes(r.status)).sort((a, b) => a.planned_start.localeCompare(b.planned_start))[0],
      doneTrips: trips.filter(j => j.status === 'Completed').length, liveTrips: trips.filter(j => j.status === 'On Trip').length };
  }

  // ---------------------------------------------------------------- P01
  const waitingChanges = () => S().peek('tripChangeRequests').filter(c => c.status === 'Waiting').sort((a, b) => String(a.escalate_at).localeCompare(String(b.escalate_at)));

  function home() {
    const today = day();
    const tomorrow = V().addDaysToDate(today, 1);
    const { vehicles, drivers, runs, liveTrips, doneRuns } = dispatchLive();
    const open = F().pmOpenRequests();
    const changes = waitingChanges();
    const toArrange = S().peek('outsideBookings').filter(b => b.status === 'To arrange');
    const held = S().peek('vehicleCustodyLogs').filter(c => !c.to);
    const quick = [
      ['create_trips', 'New trip', 'plus-lg', createPath],
      ['approve_requests', 'Requests', 'inbox', '#/pm/requests'],
      ['view_daily_chart', 'Daily chart', 'table', '#/fleet/chart'],
      ['view_fleet_board', 'Fleet', 'grid', '#/fleet/vehicles']
    ].filter(([perm]) => allowed(perm));
    const attention = O().getAttentionItems().filter(i => i.date === today || i.date === tomorrow);
    const action = item => {
      const hash = item.action.hash;
      const app = hash.replace('#/trip-sheets/detail/', '#/pm/trip/').replace('#/vehicle-requests/detail/', '#/pm/request/');
      if (app !== hash && A().canOpen(app)) return `href="${esc(app)}"`;
      return `href="${esc(adminLink(hash))}" target="_blank" rel="noopener"`;
    };
    const stats = [
      ['Vehicles free now', `${vehicles.filter(st => st.code === 'free').length} / ${vehicles.length}`, 'truck-front', '#/fleet/vehicles?show=Free', 'view_fleet_board'],
      ['Drivers free now', `${drivers.filter(st => ['free', 'on_call'].includes(st.code)).length} / ${drivers.length}`, 'person-badge', '#/fleet/drivers?show=Free', 'view_fleet_board'],
      ['On the road', liveTrips, 'signpost-split', '#/pm/trips?show=On Trip'],
      ['Runs done', `${doneRuns} / ${runs.length}`, 'bus-front', '#/fleet/chart', 'view_daily_chart']
    ];
    const work = [
      ...(allowed('approve_requests') ? ['Emergency', 'Fixed', 'Flexible'].map(p => [p, open.filter(r => (['Emergency', 'Flexible'].includes(r.priority) ? r.priority : 'Fixed') === p).length, `#/pm/requests?pri=${p}`, p === 'Emergency' ? 'red' : '']) : []),
      ['Driver changes', changes.length, changes.length === 1 ? `#/changes/${changes[0].id}` : '#/pm/trips?show=Change waiting', 'amber'],
      ['To arrange', toArrange.length, toArrange.length === 1 ? `#/outside/${toArrange[0].id}` : '#/outside', 'amber'],
      ['Vehicles held', held.length, '#/fleet/vehicles?show=Held', '', 'view_fleet_board']
    ].filter(([, , , , perm]) => !perm || allowed(perm));
    const tile = ([label, value, icon, href, perm]) => (perm && !allowed(perm) ? U().statTile({ label, value, icon }) : `<a class="stat-link" href="${esc(href)}">${U().statTile({ label, value, icon })}</a>`);
    return `<div class="screen-pad pm-screen home-grid">
      <section class="pm-home-overview"><div class="pm-grid">${stats.map(tile).join('')}</div>
      <div class="card work-card"><div class="card-head"><h2 class="card-title">Open work</h2>${allowed('approve_requests') ? `<span class="t-caption">${open.length} request${open.length === 1 ? '' : 's'} open</span>` : ''}</div>
        <div class="work-grid">${work.map(([label, n, href, tone]) => `<a class="work-tile${n && tone ? ' ' + tone : ''}" href="${esc(href)}" data-pm-count="${esc(label)}"><b>${n}</b><span>${esc(label)}</span></a>`).join('')}</div></div>
      ${quick.length ? `<div class="pm-grid pm-quick">${quick.map(([perm, label, icon, href], index) => `<a class="btn ${index === 0 && perm === 'create_trips' ? 'btn-primary' : 'btn-secondary'}" href="${href}">${U().icon(icon)}<span>${esc(label)}</span></a>`).join('')}</div>` : ''}
      </section><section class="pm-home-attention">
      ${changes.length ? U().sectionTitle(changes.length === 1 ? 'A driver asks for a change' : 'Drivers ask for changes') + `<div class="stack">${changes.map(global.Department.changeCard).join('')}</div>` : ''}
      ${toArrange.length ? U().sectionTitle('Outside vehicles to arrange') + `<div class="stack">${toArrange.map(b => global.Outside.card({ booking: b }, { href: `#/outside/${b.id}` })).join('')}</div>` : ''}
      ${U().sectionTitle('Needs attention')}
      <div class="t-caption">Today and tomorrow</div>
      ${attention.length ? `<div class="card flush pm-attention">${attention.map(i => {
        const attr = action(i);
        return `<a class="pm-attention-item" ${attr}>
          <span class="pm-attention-icon ${i.severity === 'critical' ? 'pm-bad' : ''}">${U().icon(i.severity === 'critical' ? 'exclamation-circle-fill' : 'info-circle')}</span>
          <span><strong>${esc(i.title)}</strong><span class="t-caption">${esc(i.detail)}</span><span class="pm-action-label">${esc(attr.includes('target=') ? 'Open in admin panel' : i.action.label)}</span></span>
          ${U().icon('chevron-right')}
        </a>`;
      }).join('')}</div>` : U().card(U().emptyState({ icon: 'check2-circle', text: 'Nothing needs attention today or tomorrow.' }))}</section>
    </div>`;
  }

  A().route('/pm/home', { roles, title: 'Home', screen: 'P01', tab: 'home', header: 'home', homeHeader: ctx => global.Screens.homeHeaderFor(ctx), render: home });

  // ---------------------------------------------------------------- P02
  const TRIP_FILTERS = [
    ['On Trip', j => j.status === 'On Trip'], ['Assigned', j => j.status === 'Assigned'], ['Needs a driver', j => ['Pending Assignment', 'Unassigned'].includes(j.status)],
    ['Change waiting', j => !['Completed', 'Cancelled'].includes(j.status) && changesOf(j).some(c => c.status === 'Waiting')],
    ['Emergency', j => j.priority === 'Emergency'], ['Fixed', j => j.priority === 'Fixed'], ['Flexible', j => j.priority === 'Flexible'],
    ['Outside', isOutside], ['To arrange', j => j.status === 'To arrange'], ['Booked', j => j.status === 'Booked'],
    ['Partly done', j => leftOf(j).length > 0], ['Completed', j => j.status === 'Completed'], ['Cancelled', j => j.status === 'Cancelled']
  ];
  const chipRow = (items) => (items.length > 1 ? `<div class="filter-row">${items.map(({ label, on, href, n }) =>
    `<a class="filter-chip${on ? ' on' : ''}" href="${esc(href)}"${on ? ' aria-current="true"' : ''} data-chip="${esc(label)}"><span>${esc(label)}${n === undefined ? '' : ` ${n}`}</span></a>`).join('')}</div>` : '');
  const departmentFilter = (ids, value) => {
    const list = RS().departments({ includeInactive: true }).filter(d => ids.includes(d.id) || d.id === value);
    return list.length > 1 || value ? `<div class="lean">${U().select({ label: 'Department', name: 'dep', options: [{ value: '', label: 'All departments' }, ...list.map(d => ({ value: d.id, label: d.name }))], value })}</div>` : '';
  };

  function tripRange(q) {
    const today = day();
    const view = ['week', 'past'].includes(q.get('view')) ? q.get('view') : 'day';
    const date = q.get('date') || today;
    if (view === 'week') return { view, date, from: date, to: V().addDaysToDate(date, 6), step: 7 };
    if (view === 'past') { const to = q.get('date') || V().addDaysToDate(today, -1); return { view, date: to, from: V().addDaysToDate(to, -6), to, step: 7 }; }
    return { view, date, from: date, to: date, step: 1 };
  }

  function tripsQuery(ctx, patch) {
    const q = new URLSearchParams(ctx.query);
    Object.entries(patch).forEach(([k, v]) => { if (v) q.set(k, v); else q.delete(k); });
    const text = q.toString();
    return `#${ctx.path}${text ? '?' + text : ''}`;
  }

  A().route('/pm/trips', {
    roles, title: 'Trips', screen: 'P02', tab: 'trips', header: 'tab',
    render: ctx => {
      const today = day();
      const range = tripRange(ctx.query);
      const show = TRIP_FILTERS.some(([k]) => k === ctx.query.get('show')) ? ctx.query.get('show') : '';
      const dep = ctx.query.get('dep') || '';
      // A driver's change is looked for on every open trip, not only on the chosen day.
      const pool = S().peek('jobs').filter(j => show === 'Change waiting' || (j.date >= range.from && j.date <= range.to));
      const inDep = pool.filter(j => !dep || departmentIds(j).includes(dep) || j.department_id === dep);
      const test = (TRIP_FILTERS.find(([k]) => k === show) || [])[1];
      const jobs = inDep.filter(j => !test || test(j)).sort((a, b) => (range.view === 'past' ? String(b.date).localeCompare(String(a.date)) : 0) || String(a.planned_start).localeCompare(String(b.planned_start)));
      const chips = TRIP_FILTERS.map(([label, fn]) => ({ label, n: inDep.filter(fn).length })).filter(c => c.n || c.label === show);
      const seg = range.view !== 'day' ? range.view : range.date === today ? 'today' : range.date === V().addDaysToDate(today, 1) ? 'tomorrow' : '';
      const segHref = v => tripsQuery(ctx, { show: show === 'Change waiting' ? '' : show, view: ['week', 'past'].includes(v) ? v : '', date: v === 'tomorrow' ? V().addDaysToDate(today, 1) : '' });
      const move = n => tripsQuery(ctx, { date: V().addDaysToDate(range.date, n * range.step) });
      const days = [...new Set(jobs.map(j => j.date))];
      const list = days.map(d => `${range.view !== 'day' || show === 'Change waiting' ? `<div class="section-title"><span class="st-text">${esc(V().formatDayShort(d))}</span><span class="t-caption">${jobs.filter(j => j.date === d).length} trip${jobs.filter(j => j.date === d).length === 1 ? '' : 's'}</span></div>` : ''}
        <div class="stack">${jobs.filter(j => j.date === d).map(tripRow).join('')}</div>`).join('');
      return `<div class="screen-pad pm-screen">
        ${allowed('create_trips') ? `<a class="btn btn-primary btn-block" href="${createPath}?date=${esc(range.view === 'past' || range.date < today ? today : range.date)}">${U().icon('plus-lg')}<span>New trip</span></a>` : ''}
        ${U().segmented([['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'Week'], ['past', 'Past']].map(([value, label]) => ({ value, label })), seg, { name: 'pm-trips', hrefFor: segHref })}
        <div class="pm-date-row lean">
          <a class="icon-btn" aria-label="Earlier" href="${esc(move(-1))}">${U().icon('chevron-left')}</a>
          ${U().dateField({ label: range.view === 'week' ? 'Seven days from' : range.view === 'past' ? 'Seven days up to' : 'Date', name: 'pm_date', value: range.date })}
          <a class="icon-btn" aria-label="Later" href="${esc(move(1))}">${U().icon('chevron-right')}</a>
        </div>
        ${range.view === 'day' ? '' : `<p class="t-caption">${esc(V().formatDayShort(range.from))} to ${esc(V().formatDayShort(range.to))}</p>`}
        ${departmentFilter([...new Set(pool.flatMap(j => [...departmentIds(j), j.department_id]))], dep)}
        ${chipRow([{ label: 'All', n: inDep.length, on: !show, href: tripsQuery(ctx, { show: '' }) }, ...chips.map(c => ({ ...c, on: c.label === show, href: tripsQuery(ctx, { show: c.label === show ? '' : c.label }) }))])}
        ${U().splitView(jobs.length ? list : U().card(U().emptyState({ icon: 'signpost-split', text: show || dep ? 'No trips match these filters.' : 'No trips match this day.' })),
          'Trip details', jobs.length ? 'Select a trip.' : 'Choose a day or a filter with trips.')}
      </div>`;
    },
    mount: (root, ctx) => {
      A().mountDetails(root, ctx, 'a[data-pm-trip]');
      root.querySelector('[name="pm_date"]').addEventListener('change', e => { if (e.target.value) A().go(tripsQuery(ctx, { date: e.target.value })); });
      root.querySelector('[name="dep"]')?.addEventListener('change', e => A().go(tripsQuery(ctx, { dep: e.target.value })));
    }
  });

  // ---------------------------------------------------------------- P03
  const clock = v => (v ? U().time(v) : '');
  function changeLine(c) {
    if (c.status === 'Waiting') return global.Department.changeCard(c);
    const place = c.location_id ? loc(c.location_id) : (c.new_place && c.new_place.name) || '';
    return U().infoCard({ id: c.request_id || '', href: `#/changes/${c.id}`, attrs: { 'data-change-card': c.id }, pills: U().chip(c.status),
      title: `${c.kind === 'add_stop' ? 'New stop' : 'The stop moves'}${place ? ': ' + place : ''}`,
      lines: [c.decided_by && ['person-check', `${c.status} by ${c.decided_by} at ${clock(c.decided_at)}`, 'muted'], c.reject_reason && ['chat-left-text', c.reject_reason]] });
  }

  function stopCard(t, number, one) {
    const times = [t.planned_time && `Planned ${clock(t.planned_time)}`, t.gps_arrived_at ? `GPS arrival ${clock(t.gps_arrived_at)}` : t.reached_at && `Reached ${clock(t.reached_at)}`, t.completed_at && `Done ${clock(t.completed_at)}`].filter(Boolean).join(' · ');
    const asked = t.request_id ? `${one ? '' : t.department + ' · '}${t.request_id}` : (one ? '' : t.department);
    return U().taskCard({ ...t, latitude: null }, { number, telHref: global.Screens.telHref,
      extra: `${U().iconLine('clock', times)}${U().iconLine('building', asked, 'muted')}${t.moved_from_location_id && !t.moved_from ? U().iconLine('arrow-return-right', `Moved from ${loc(t.moved_from_location_id)}`, 'muted') : ''}${t.outcome_photo ? `<img class="pm-pod" alt="Photo of this stop" src="${esc(t.outcome_photo)}">` : ''}` });
  }

  const notStarted = j => FREE_STATES.includes(j.status) && !j.actual_start && !isOutside(j);
  const openStops = j => RS().tasksOfTrip(j.id).filter(t => !t.outcome && t.status !== 'Cancelled' && !t.trip_point);

  function tripDetail(ctx) {
    const j = S().getById('jobs', ctx.params.id);
    if (!j) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This trip was not found.', action: 'Trips', href: '#/pm/trips' })}</div>`;
    const view = F().tripView(j.id);
    const outside = isOutside(j);
    const booking = outside ? RS().outsideBookingForJob(j.id) : null;
    const can = !outside && !['Cancelled', 'Completed'].includes(j.status) && allowed('create_trips');
    const actor = RS().actorUser(ctx.user.id);
    const tasks = RS().tasksOfTrip(j.id).map(t => RS().taskView(t, actor));
    const points = S().peek('jobPickupPoints').filter(p => p.job_id === j.id);
    const requests = requestsOf(j);
    const deps = departmentIds(j);
    const logs = S().peek('jobStatusLogs').filter(l => l.job_id === j.id).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const pods = j.pods?.length ? j.pods : (j.pod ? [j.pod] : []);
    const release = S().peek('driverReleases').find(r => r.job_id === j.id && r.driver_id === j.driver_id && r.status !== 'Cancelled');
    const driver = j.driver_id ? S().getDriverWithUser(j.driver_id) : null;
    const vehicle = view.vehicle;
    const changes = view.changes;
    const near = notStarted(j) && allowed('approve_requests') ? RS().requestsForTrip(j.id).filter(n => (S().getById('vehicleRequests', n.request_id) || {}).requester_id !== ctx.user.id) : [];
    const left = leftOf(j).length && j.status === 'Completed';
    const facts = [
      ['box-seam', view.isGoods && formatWeight(j.goods_items)],
      ['people', !view.isGoods && j.passenger_count ? [`${j.passenger_count} passenger${j.passenger_count === 1 ? '' : 's'}`, j.passenger_name].filter(Boolean).join(' · ') : ''],
      ['airplane', [j.flight_number, j.flight_datetime && U().time(j.flight_datetime)].filter(Boolean).join(' at ')], ['chat-left-text', j.instructions], ['paperclip', j.attachment],
      ['arrow-return-left', view.returnTo ? `Returns to ${view.returnTo}` : j.destination_action === 'Wait at Destination' ? `Waits at ${view.dest.name}` : ''],
      ['person-check', release && `Released from production ${release.from_time}–${release.to_time}`], ['x-circle', j.cancel_reason, 'warn']
    ];
    let n = 0;
    const stops = [...points.map(p => ({ at: p.sequence, html: `<article class="card task-card"><div class="task-head"><span class="task-no">•</span><div class="task-main"><div class="task-place">${esc(loc(p.location_id))}</div><div class="t-caption">${esc(p.instructions || 'Pick-up')}</div></div>${p.reached_at ? U().chip('Reached') : ''}</div>
        ${U().iconLine('clock', [p.planned_time && `Planned ${clock(p.planned_time)}`, p.reached_at && `Reached ${clock(p.reached_at)}`].filter(Boolean).join(' · '))}</article>` })),
      ...tasks.map(t => ({ at: t.sequence || 0, task: t }))].sort((a, b) => (a.at || 0) - (b.at || 0));
    return `<div class="screen-pad pm-screen">
      ${U().card(`<div class="card-head"><span class="ic-pills">${U().priorityPill(j.priority)}${U().chip(left ? 'Partly done' : j.status)}</span></div>
        <div class="cr-label num">${esc(V().formatDayShort(j.date))} · ${esc(U().time(j.planned_start))}–${esc(U().time(j.revised_end || j.expected_end))}</div>
        <div class="big-when">${esc(view.cat ? view.cat.name : 'Trip')}</div>
        ${U().iconLine('geo-alt', `Starts at ${view.start.name}`)}${U().iconLine('building', deps.map(id => RS().departmentName(id)).join(', '))}
        ${facts.map(l => U().iconLine(...l)).join('')}`)}
      ${view.flag ? `<div class="form-alert">${esc(view.flag.reason)}</div>` : ''}
      ${changes.some(c => c.status === 'Waiting') ? changes.filter(c => c.status === 'Waiting').map(changeLine).join('') : ''}
      ${outside ? U().sectionTitle('Outside vehicle') + (booking ? global.Outside.card({ booking }, { href: `#/outside/${booking.id}`, action: booking.status === 'To arrange' ? 'Arrange it' : 'Open the booking' }) : '') :
        `${U().sectionTitle('Driver and vehicle')}${U().card(`${driver ? U().contactRow({ name: driver.full_name, sub: O().getDriverStatusAt(driver.id).label, phone: driver.phone, telHref: global.Screens.telHref }) : U().iconLine('person', 'No driver yet', 'warn')}
          ${vehicle ? `<div class="contact-row line-top">${U().vehicleThumb(vehicle)}<div class="cr-main"><div class="cr-val">${esc(vehicle.registration_number)} ${esc(vehicle.make)} ${esc(vehicle.model)}</div><div class="cr-label">${esc(capacity(vehicle))}</div></div></div>` : `<div class="line-top">${U().iconLine('truck', 'No vehicle yet', 'warn')}</div>`}
          ${can ? `<div class="card-btn">${U().btnSecondary(j.driver_id && j.vehicle_id ? 'Change driver or vehicle' : 'Assign a driver and a vehicle', { icon: 'arrow-left-right', attrs: { 'data-pm-reassign': true } })}</div>` : ''}`)}`}
      ${U().sectionTitle(stops.length > 1 ? 'Stops' : 'Stop')}
      <div class="stack" data-pm-stops>${stops.map(x => (x.task ? stopCard(x.task, ++n, deps.length < 2) : x.html)).join('') || U().card(U().iconLine('geo-alt', view.dest.name))}</div>
      ${can && notStarted(j) && openStops(j).length > 2 ? U().btnSecondary('Suggest an order', { icon: 'magic', attrs: { 'data-pm-order': true } }) : ''}
      ${requests.length ? U().sectionTitle(requests.length > 1 ? 'Requests on this trip' : 'Request on this trip') + `<div class="card flush">${requests.map(r => U().listRow({ title: `${r.request_number} · ${RS().departmentName(r.department_id)}`, sub: S().getUserFullName(r.requester_id), chip: r.status, href: `#/pm/request/${r.id}` })).join('')}</div>` : ''}
      ${near.length ? U().sectionTitle('Can go with') + `<div class="stack">${near.map(x => {
        const r = S().getById('vehicleRequests', x.request_id);
        return `<div class="card" data-near="${esc(x.request_id)}"><div class="ic-top"><span class="ic-id num">${esc(x.request_id)} · ${esc(x.department)}</span>${U().priorityPill(r.priority)}</div>
          <div class="ic-title">${esc(global.Requests.whenWords(r))}</div>${U().iconLine('geo-alt', `${x.place}, ${x.km ? x.km + ' km away' : 'the same place'}`)}
          <div class="card-btn">${U().btnSecondary('Add to this trip', { icon: 'plus-lg', attrs: { 'data-pm-take': x.request_id } })}</div></div>`;
      }).join('')}</div>` : ''}
      ${changes.some(c => c.status !== 'Waiting') ? U().sectionTitle('Driver changes') + `<div class="stack">${changes.filter(c => c.status !== 'Waiting').map(changeLine).join('')}</div>` : ''}
      ${pods.length ? U().sectionTitle('Proof of delivery') + pods.map(p => U().card(`${p.photo ? `<img class="pm-pod" alt="Delivery note" src="${esc(p.photo)}">` : ''}${U().keyValue([['Received by', p.received_by], ['Time', U().time(p.time)], ['Note', p.note]].filter(([, value]) => value))}`)).join('') : ''}
      ${logs.length ? U().sectionTitle('Trip log') + U().card(`<ol class="pm-log">${logs.map(l => `<li><time>${esc(U().time(l.time))}</time><span>${esc(l.event)}</span></li>`).join('')}</ol>`) : ''}
      ${can && j.status !== 'On Trip' ? U().btnText('Cancel trip', { danger: true, block: true, attrs: { 'data-pm-cancel': true } }) : ''}
    </div>`;
  }

  // Suggest order: the shortest order with each stop's new time. The arrows move a stop by hand.
  function orderSheet(job) {
    const suggestion = RS().suggestOrder(job.id);
    if (!suggestion.ok) { U().toast(suggestion.error, { error: true }); return; }
    const suggested = suggestion.order.map(o => o.task_id);
    let order = [...suggested];
    const s = U().sheet({ title: `Stop order of ${ref(job)}`, body: `${errorBox}<div data-order-box></div>`, actions: `${U().btnPrimary('Use this order', { attrs: { 'data-pm-submit': true } })}${U().btnText('Keep the order as it is', { block: true, attrs: { 'data-order-keep': true } })}` });
    const box = s.el.querySelector('[data-order-box]');
    const draw = () => {
      const rows = RS().orderTimes(job.id, order);
      const same = order.every((id, i) => id === suggested[i]);
      const now = openStops(job).map(t => t.id);
      box.innerHTML = `<div class="band"><span>${U().icon(same ? 'magic' : 'hand-index')}</span><span data-order-text>${esc(same ? (suggestion.changed ? suggestion.text : 'The stops are already in the shortest order.') : 'Your own order.')}</span></div>
        <ol class="order-list">${rows.map((r, i) => `<li data-order-stop="${esc(r.task_id)}"><span class="task-no">${i + 1}</span>
          <span class="ol-main"><b>${esc(r.place)}</b><span class="${r.late ? 'pm-bad' : ''}">${esc(r.time)}${r.fixed ? ' · Fixed time' : ''}${r.late ? ` · ${r.late} min late` : ''}</span></span>
          <button type="button" class="icon-btn" data-order-up="${i}" aria-label="Move ${esc(r.place)} up"${i ? '' : ' disabled'}>${U().icon('arrow-up')}</button>
          <button type="button" class="icon-btn" data-order-down="${i}" aria-label="Move ${esc(r.place)} down"${i < rows.length - 1 ? '' : ' disabled'}>${U().icon('arrow-down')}</button></li>`).join('')}</ol>
        ${same ? '' : U().btnText('Back to the suggested order', { attrs: { 'data-order-reset': true } })}`;
      s.el.querySelector('[data-pm-submit]').disabled = order.every((id, i) => id === now[i]);
    };
    draw();
    box.addEventListener('click', e => {
      const up = e.target.closest('[data-order-up]'); const down = e.target.closest('[data-order-down]');
      if (e.target.closest('[data-order-reset]')) order = [...suggested];
      else if (up || down) { const i = Number((up || down).dataset[up ? 'orderUp' : 'orderDown']); const k = up ? i - 1 : i + 1; [order[i], order[k]] = [order[k], order[i]]; } else return;
      resultError(s.el);
      draw();
    });
    s.el.querySelector('[data-order-keep]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-pm-submit]').addEventListener('click', () => {
      const result = F().applyStopOrder(job.id, order);
      if (!result.ok) { resultError(s.el, result.error); return; }
      s.close(); U().toast('New stop order saved. The driver is told.'); A().rerender();
    });
  }

  // Add one more request to this trip, after saying what it costs.
  async function takeAlong(job, requestId) {
    const look = F().addRequestToTrip(requestId, job.id, { preview: true });
    if (!look.ok) { U().toast(look.error, { error: true }); return; }
    if (look.conflicts.length) { U().toast(`${ref(job)} would then clash with ${look.conflicts.map(c => c.ref).join(', ')}.`, { error: true }); return; }
    const ok = await U().confirmSheet({ title: `Add ${requestId} to ${ref(job)}?`, icon: 'plus-circle', confirmLabel: 'Add to this trip',
      message: `It adds ${look.extra_km ? `about ${look.extra_km} km and ` : ''}${look.extra_minutes} minutes. The trip then ends at ${clock(look.new_end)}.${look.warnings.length ? ' ' + look.warnings.join(' ') : ''}` });
    if (!ok) return;
    const result = F().addRequestToTrip(requestId, job.id);
    U().toast(result.ok ? `${requestId} is on ${ref(job)}. The driver is told.` : result.error, { error: !result.ok });
    if (result.ok) A().rerender();
  }

  function reassignSheet(job) {
    const options = F().pmReassignOptions(job);
    let vehicleId = job.vehicle_id || '';
    let driverId = job.driver_id || '';
    const s = U().sheet({
      title: `Change ${ref(job)}`,
      body: `${errorBox}<div data-pm-options></div>${U().textarea({ name: 'reason', label: 'Reason', rows: 2, required: true })}`,
      actions: U().btnPrimary('Save the change', { attrs: { 'data-pm-submit': true } })
    });
    const picks = s.el.querySelector('[data-pm-options]');
    const render = () => { picks.innerHTML = resources(options, vehicleId, driverId); };
    render();
    picks.addEventListener('click', e => {
      const v = e.target.closest('[data-pm-vehicle]');
      const d = e.target.closest('[data-pm-driver]');
      if (!v && !d) return;
      if (v) vehicleId = v.dataset.pmVehicle;
      if (d) driverId = d.dataset.pmDriver;
      resultError(s.el);
      render();
    });
    s.el.querySelector('[data-pm-submit]').addEventListener('click', async e => {
      const reason = s.el.querySelector('[name="reason"]').value.trim();
      if (!reason) { showError(s.el, { field: 'reason', error: 'Enter a reason.' }); return; }
      if (!vehicleId || !driverId) { resultError(s.el, 'Choose a vehicle and driver.'); return; }
      if (job.status === 'On Trip' && driverId !== job.driver_id) {
        resultError(s.el, 'This trip is on the road. The driver cannot change now.'); return;
      }
      const button = e.currentTarget;
      button.disabled = true;
      try {
        const confirmed = await confirmRelease(options.drivers.find(d => d.driver.id === driverId), job.planned_start, job.expected_end);
        if (!confirmed) return;
        const result = F().reassignTrip(job.id, { vehicleId, driverId, reason, originalVehicle: job.vehicle_id, originalDriver: job.driver_id, confirmRelease: true });
        if (!result.ok) { showError(s.el, result); return; }
        s.close();
        U().toast('Trip changed. The driver is told.');
        A().rerender();
      } finally {
        button.disabled = false;
      }
    });
  }

  A().route('/pm/trip/:id', {
    roles, screen: 'P03', title: ctx => ref(S().getById('jobs', ctx.params.id) || {}) || 'Trip', parent: '#/pm/trips',
    render: tripDetail,
    mount: (root, ctx) => {
      const job = S().getById('jobs', ctx.params.id);
      root.querySelector('[data-pm-reassign]')?.addEventListener('click', () => reassignSheet(job));
      root.querySelector('[data-pm-order]')?.addEventListener('click', () => orderSheet(job));
      root.querySelectorAll('[data-pm-take]').forEach(b => b.addEventListener('click', () => takeAlong(job, b.dataset.pmTake)));
      root.querySelector('[data-pm-cancel]')?.addEventListener('click', () => {
        const back = requestsOf(job).filter(r => !['Cancelled', 'Completed', 'Partly done'].includes(r.status));
        reasonSheet({
          title: `Cancel ${ref(job)}?`, label: 'Cancel trip',
          message: `${job.driver_id ? 'The driver is told. ' : ''}${back.length ? `${back.map(r => `${r.request_number} (${RS().departmentName(r.department_id)})`).join(' and ')} ${back.length > 1 ? 'go' : 'goes'} back to your requests to plan again, and the department head${back.length > 1 ? 's are' : ' is'} told.` : ''}`.trim() || 'The trip is taken off the plan.',
          submit: reason => {
            const result = F().cancelTrip(job.id, reason);
            if (result.ok) { U().toast('Trip cancelled.'); A().rerender(); }
            return result;
          }
        });
      });
    }
  });

  global.PMScreens = { dispatchLive, resources, driverDay, dayPicker, wireDate, tripRow, departmentText, placesOf, chipRow, departmentFilter, capacity, formatWeight, formatReason, errorBox, showError, resultError, reasonSheet, confirmRelease };
})(window);
