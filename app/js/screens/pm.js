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
  const adminLink = hash => '../index.html' + hash;
  const allowed = perm => F().can(perm);
  const day = () => S().getRefDate();
  const formatWeight = items => (items || []).map(i => `${i.material === 'Other' ? i.custom_material || i.material : i.material} · ${i.quantity} ${i.unit}${i.weight_kg ? ' · ' + U().kg(i.weight_kg) : ''}`).join(', ');
  const capacity = v => (v.vehicle_class || 'Passenger') === 'Goods'
    ? (v.load_capacity_kg ? U().kg(v.load_capacity_kg) : 'Capacity unavailable') : `${v.passenger_capacity} seats`;
  const formatReason = text => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, date => V().formatDayShort(date));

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

  function tripRow(j) {
    return U().listRow({ time: U().time(j.planned_start), title: `${ref(j)} · ${S().getTripTypeName(j.trip_type_id)}`,
      sub: `${loc(j.start_location_id)} → ${loc(j.end_location_id)}`, chip: j.status, href: `#/pm/trip/${j.id}`, attrs: { 'data-pm-trip': j.id } });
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

  function home() {
    const today = day();
    const tomorrow = V().addDaysToDate(today, 1);
    const { vehicles, drivers, runs, liveTrips, doneRuns } = dispatchLive();
    const quick = [
      ['create_trips', 'New trip', 'plus-lg', createPath],
      ['approve_requests', `Approvals (${F().pmPendingRequests(F().me().id).length})`, 'inbox', '#/pm/requests'],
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
      ['Vehicles free now', `${vehicles.filter(st => st.code === 'free').length} / ${vehicles.length}`, 'truck-front'],
      ['Drivers free now', `${drivers.filter(st => ['free', 'on_call'].includes(st.code)).length} / ${drivers.length}`, 'person-badge'],
      ['On the road', liveTrips, 'signpost-split'],
      ['Runs done', `${doneRuns} / ${runs.length}`, 'bus-front']
    ];
    return `<div class="screen-pad pm-screen home-grid">
      <section class="pm-home-overview"><div class="pm-grid">${stats.map(([label, value, icon]) => U().statTile({ label, value, icon })).join('')}</div>
      ${quick.length ? `<div class="pm-grid pm-quick">${quick.map(([perm, label, icon, href], index) => `<a class="btn ${index === 0 && perm === 'create_trips' ? 'btn-primary' : 'btn-secondary'}" href="${href}">${U().icon(icon)}<span>${esc(label)}</span></a>`).join('')}</div>` : ''}
      </section><section class="pm-home-attention">${U().sectionTitle('Needs attention')}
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

  const tripStatuses = ['All', 'Assigned', 'Pending Assignment', 'On Trip', 'Completed', 'Cancelled'];
  A().route('/pm/trips', {
    roles, title: 'Trips', screen: 'P02', tab: 'trips', header: 'tab',
    render: ctx => {
      const date = ctx.query.get('date') || day();
      const status = ctx.query.get('status') || 'All';
      const jobs = S().peek('jobs').filter(j => j.date === date && (status === 'All' || status === j.status))
        .sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)));
      return `<div class="screen-pad pm-screen">
        ${allowed('create_trips') ? `<a class="btn btn-primary btn-block" href="${createPath}?date=${esc(date)}">${U().icon('plus-lg')}<span>New trip</span></a>` : ''}
        ${dayPicker(date, '#/pm/trips', { status })}
        ${U().select({ label: 'Status', name: 'trip_status', options: tripStatuses, value: status })}
        ${U().splitView(jobs.length ? U().card(jobs.map(tripRow).join(''), { flush: true }) :
          U().card(U().emptyState({ icon: 'signpost-split', text: 'No trips match this day and status.' })),
          'Trip details', jobs.length ? 'Select a trip.' : 'Choose a day or status with trips.')}
      </div>`;
    },
    mount: (root, ctx) => {
      A().mountDetails(root, ctx, 'a[data-pm-trip]');
      wireDate(root, '#/pm/trips', { status: ctx.query.get('status') || 'All' });
      root.querySelector('[name="trip_status"]').addEventListener('change', e => A().go('#/pm/trips?' + new URLSearchParams({ date: ctx.query.get('date') || day(), status: e.target.value })));
    }
  });

  function tripDetail(ctx) {
    const view = F().tripView(ctx.params.id);
    if (!view) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This trip was not found.', action: 'Trips', href: '#/pm/trips' })}</div>`;
    const { job: j, cat, start, dest, points } = view;
    const keepOpen = !['Cancelled', 'Completed'].includes(j.status) && allowed('create_trips');
    const logs = S().peek('jobStatusLogs').filter(l => l.job_id === j.id).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const pods = j.pods?.length ? j.pods : (j.pod ? [j.pod] : []);
    const release = S().peek('driverReleases').find(r => r.job_id === j.id && r.driver_id === j.driver_id && r.status !== 'Cancelled');
    const timeline = [
      { title: start.name, sub: 'Start', planned: j.planned_start, actual: j.actual_start, state: j.actual_start ? 'done' : 'pending' },
      ...points.map(p => ({ title: p.name, sub: p.label, planned: p.planned_time, actual: p.completed_at || p.reached_at, state: p.done ? 'done' : 'pending' })),
      { title: dest.name, sub: view.returnTo ? 'Return to ' + view.returnTo : j.destination_action, planned: j.revised_end || j.expected_end, actual: j.actual_end, state: j.actual_end ? 'done' : 'pending' }
    ];
    const details = [
      ['Driver', j.driver_id ? S().getDriverName(j.driver_id) : 'No driver'], ['Vehicle', j.vehicle_id ? S().getVehicleFullLabel(j.vehicle_id) : 'No vehicle'],
      [view.isGoods ? 'Goods' : 'Passengers', view.isGoods ? formatWeight(j.goods_items) : [j.passenger_count, j.passenger_name].filter(Boolean).join(' · ')],
      ['Flight', j.flight_number], ['Instructions', j.instructions], ['Cancellation reason', j.cancel_reason],
      ['Production release', release && `${release.from_time}–${release.to_time}`]
    ].filter(([, value]) => value);
    return `<div class="screen-pad pm-screen">
      ${U().card(`<div class="pm-detail-head"><p class="t-caption">${esc(U().dayLabel(j.date))} · ${esc(U().time(j.planned_start))}–${esc(U().time(j.revised_end || j.expected_end))}</p>
      <h2>${esc(cat?.name || ref(j))}</h2><div class="pm-badges">${U().chip(j.status)}${j.priority === 'Emergency' ? U().chip('Emergency') : ''}</div></div>`)}
      ${view.flag ? `<div class="form-alert">${esc(view.flag.reason)}</div>` : ''}
      ${keepOpen ? U().btnPrimary(j.driver_id && j.vehicle_id ? 'Reassign' : 'Assign driver and vehicle', { icon: 'arrow-left-right', attrs: { 'data-pm-reassign': true } }) : ''}
      ${U().sectionTitle('Assignment')}${U().card(U().keyValue(details))}
      ${U().sectionTitle('Progress')}${U().card(U().timeline(timeline))}
      ${logs.length ? U().sectionTitle('Trip log') + U().card(`<ol class="pm-log">${logs.map(l => `<li><time>${esc(U().time(l.time))}</time><span>${esc(l.event)}</span></li>`).join('')}</ol>`) : ''}
      ${pods.length ? U().sectionTitle('Proof of delivery') + pods.map(p => U().card(`${p.photo ? `<img class="pm-pod" alt="Delivery note" src="${esc(p.photo)}">` : ''}${U().keyValue([['Received by', p.received_by], ['Time', U().time(p.time)], ['Note', p.note]].filter(([, value]) => value))}`)).join('') : ''}
      ${keepOpen && j.status !== 'On Trip' ? U().btnText('Cancel trip', { danger: true, block: true, attrs: { 'data-pm-cancel': true } }) : ''}
    </div>`;
  }

  function reassignSheet(job) {
    const options = F().pmReassignOptions(job);
    let vehicleId = job.vehicle_id || '';
    let driverId = job.driver_id || '';
    const s = U().sheet({
      title: `Reassign ${ref(job)}`,
      body: `${errorBox}<div data-pm-options></div>${U().textarea({ name: 'reason', label: 'Reason', rows: 2, required: true })}`,
      actions: U().btnPrimary('Confirm reassignment', { attrs: { 'data-pm-submit': true } })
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
      if (!reason) { showError(s.el, { field: 'reason', error: 'Enter a reassignment reason.' }); return; }
      if (!vehicleId || !driverId) { resultError(s.el, 'Choose a vehicle and driver.'); return; }
      if (job.status === 'On Trip' && driverId !== job.driver_id) {
        resultError(s.el, 'This trip is on the road. Record the change in the trip log instead of reassigning.'); return;
      }
      const button = e.currentTarget;
      button.disabled = true;
      try {
        const confirmed = await confirmRelease(options.drivers.find(d => d.driver.id === driverId), job.planned_start, job.expected_end);
        if (!confirmed) return;
        const result = F().reassignTrip(job.id, { vehicleId, driverId, reason, originalVehicle: job.vehicle_id, originalDriver: job.driver_id, confirmRelease: true });
        if (!result.ok) { showError(s.el, result); return; }
        s.close();
        U().toast('Trip reassigned.');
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
      root.querySelector('[data-pm-cancel]')?.addEventListener('click', () => reasonSheet({
        title: `Cancel ${ref(job)}?`, message: 'The driver will be told.', label: 'Cancel trip',
        submit: reason => {
          const result = F().cancelTrip(job.id, reason);
          if (result.ok) { U().toast('Trip cancelled.'); A().rerender(); }
          return result;
        }
      }));
    }
  });

  A().route('/pm/requests', {
    roles, perm: ['approve_requests', 'request_vehicle'], title: 'Requests', screen: 'P05', tab: 'requests', header: 'tab',
    render: ctx => {
      const approve = allowed('approve_requests');
      const mine = allowed('request_vehicle');
      const seg = mine && (!approve || ctx.query.get('seg') === 'mine') ? 'mine' : 'approve';
      const pending = F().pmPendingRequests(ctx.user.id);
      const segs = [{ value: 'approve', label: `To approve (${pending.length})` }, { value: 'mine', label: 'My requests' }];
      const rows = pending.map(r => U().listRow({ time: U().time(r.requested_start), timeSub: U().dayLabel(r.requested_start.slice(0, 10)), title: S().getTripTypeName(r.trip_type_id),
        sub: `${r.request_number} · ${S().getUserFullName(r.requester_id)}`, chip: r.status, attrs: { 'data-request-row': true }, href: `#/pm/request/${r.id}` }));
      return `<div class="screen-pad pm-screen">
        ${approve && mine ? U().segmented(segs, seg, { name: 'pm-requests', hrefFor: v => '#/pm/requests?seg=' + v }) : ''}
        ${U().splitView(seg === 'mine' ? global.Requests.myRequestsContent(ctx, '#/pm/requests?seg=mine&status=') :
          (rows.length ? U().card(rows.join(''), { flush: true }) : U().card(U().emptyState({ icon: 'inbox', text: 'No requests to approve.' }))),
          'Request details', 'Select a request.')}
      </div>`;
    },
    mount: (root, ctx) => A().mountDetails(root, ctx, 'a[href^="#/pm/request/"], a[href^="#/requests/"]')
  });

  function requestDetail(ctx) {
    const r = S().getById('vehicleRequests', ctx.params.id);
    if (!r) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found.', action: 'Requests', href: '#/pm/requests' })}</div>`;
    const pending = r.status === 'Pending' && !r.linked_job_id;
    const mine = r.requester_id === ctx.user.id;
    const job = r.linked_job_id && S().getById('jobs', r.linked_job_id);
    return `<div class="screen-pad pm-screen">
      ${U().card(`<div class="pm-detail-head"><p class="t-caption">${esc(U().dayLabel(r.requested_start.slice(0, 10)))} · ${esc(U().time(r.requested_start))}–${esc(U().time(r.requested_end))}</p>
      <h2>${esc(S().getTripTypeName(r.trip_type_id))}</h2>${U().chip(r.status)}</div>`)}
      ${pending && mine ? '<div class="note-card"><strong>Waiting for another approver</strong></div>' : ''}
      ${U().card(U().keyValue([
        ['Requested by', S().getUserFullName(r.requester_id)], ['From', loc(r.pickup_location_id)], ['To', loc(r.drop_location_id)],
        ['Goods', formatWeight(r.goods_items)], ['Passengers', r.passengers], ['Purpose', r.purpose], ['Instructions', r.instructions],
        ['Guest', r.guest_details], ['Reviewed by', r.reviewed_by], ['Approval remarks', r.approval_remarks], ['Rejection reason', r.rejection_reason]
      ].filter(([, value]) => value)))}
      ${job ? U().card(U().listRow({ title: ref(job), sub: 'Linked trip', href: `#/pm/trip/${job.id}` }), { flush: true }) : ''}
      ${pending && !mine ? `${U().btnPrimary('Approve', { attrs: { 'data-pm-approve': true } })}${U().btnText('Reject', { danger: true, block: true, attrs: { 'data-pm-reject': true } })}` : ''}
      ${mine && allowed('request_vehicle') ? `<a class="btn btn-secondary btn-block" href="#/requests/${esc(r.id)}">Open in My requests</a>` : ''}
    </div>`;
  }

  function approveSheet(r) {
    const category = S().getById('tripTypes', r.trip_type_id);
    const classification = category?.classification || 'Passenger';
    const airport = /airport/i.test(category?.name || '');
    const form = { start: (r.requested_start || '').slice(0, 16), end: (r.requested_end || '').slice(0, 16), passengers: r.passengers || 1, vehicleId: '', driverId: '' };
    const s = U().sheet({
      title: `Approve ${r.request_number}`,
      body: `<p class="sh-msg">${esc(S().getTripTypeName(r.trip_type_id))} · ${esc(loc(r.pickup_location_id))} → ${esc(loc(r.drop_location_id))}</p>
        ${formatWeight(r.goods_items) ? `<p class="t-caption">${esc(formatWeight(r.goods_items))}</p>` : ''}
        ${errorBox}
        ${U().field({ name: 'start', label: 'Confirmed start', type: 'datetime-local', value: form.start, required: true })}
        ${U().field({ name: 'end', label: 'Expected end', type: 'datetime-local', value: form.end, required: true })}
        ${classification !== 'Goods' ? U().field({ name: 'passengers', label: 'Passengers', type: 'number', value: form.passengers, required: true }) : ''}
        <div data-pm-options></div>
        ${airport ? U().field({ name: 'flightNumber', label: 'Flight number' }) : ''}
        ${U().textarea({ name: 'remarks', label: 'Approval remarks', rows: 2 })}`,
      actions: U().btnPrimary('Approve and create trip', { attrs: { 'data-pm-submit': true } })
    });
    const picks = s.el.querySelector('[data-pm-options]');
    let options;
    const render = () => {
      options = F().pmApprovalOptions(r, form);
      if (!options.vehicles.find(v => v.vehicle.id === form.vehicleId)?.selectable) form.vehicleId = '';
      options = F().pmApprovalOptions(r, form);
      if (!options.drivers.find(d => d.driver.id === form.driverId)?.selectable) form.driverId = '';
      const vehicles = options.vehicles.filter(({ vehicle }) => (vehicle.vehicle_class || 'Passenger') === classification);
      picks.innerHTML = resources({ ...options, vehicles }, form.vehicleId, form.driverId);
    };
    render();
    s.el.addEventListener('change', e => {
      if (!['start', 'end', 'passengers'].includes(e.target.name)) return;
      form[e.target.name] = e.target.value;
      resultError(s.el);
      render();
    });
    picks.addEventListener('click', e => {
      const v = e.target.closest('[data-pm-vehicle]');
      const d = e.target.closest('[data-pm-driver]');
      if (!v && !d) return;
      if (v) form.vehicleId = v.dataset.pmVehicle;
      if (d) form.driverId = d.dataset.pmDriver;
      resultError(s.el);
      render();
    });
    s.el.querySelector('[data-pm-submit]').addEventListener('click', async e => {
      if (!form.start || !form.end || !form.vehicleId || !form.driverId || form.end <= form.start) {
        resultError(s.el, 'Confirmed start, valid expected end, vehicle, and driver are required.');
        return;
      }
      const button = e.currentTarget;
      button.disabled = true;
      try {
        const pick = options.drivers.find(d => d.driver.id === form.driverId);
        if (!(await confirmRelease(pick, form.start, form.end))) return;
        const result = F().approveRequest(r.id, { ...form, confirmRelease: true, remarks: s.el.querySelector('[name="remarks"]').value,
          flightNumber: s.el.querySelector('[name="flightNumber"]')?.value });
        if (!result.ok) { showError(s.el, result); return; }
        s.close();
        U().toast(`Request approved. Trip ${ref(result.job)} created.`);
        A().rerender();
      } finally {
        button.disabled = false;
      }
    });
  }

  A().route('/pm/request/:id', {
    roles, perm: ['approve_requests'], screen: 'P06', title: ctx => ctx.params.id, parent: '#/pm/requests',
    render: requestDetail,
    mount: (root, ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      root.querySelector('[data-pm-approve]')?.addEventListener('click', () => approveSheet(r));
      root.querySelector('[data-pm-reject]')?.addEventListener('click', () => reasonSheet({
        title: `Reject ${r.request_number}?`, message: `${S().getUserFullName(r.requester_id)} will be told.`, label: 'Reject request',
        submit: why => {
          const result = F().rejectRequest(r.id, why);
          if (result.ok) { U().toast('Request rejected.'); A().rerender(); }
          return result;
        }
      }));
    }
  });

  global.PMScreens = { dispatchLive, resources, dayPicker, wireDate, tripRow, capacity, formatWeight, formatReason, errorBox, showError, resultError, reasonSheet, confirmRelease };
})(window);
