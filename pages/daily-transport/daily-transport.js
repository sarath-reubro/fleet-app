(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);

  function adminName() {
    const a = global.AuthService.getCurrentAdmin();
    return a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin';
  }

  // Stops and passengers of a run, generated or not.
  function runContent(run) {
    if (run.is_projected) {
      const tt = S().getById('timetables', run.timetable_id);
      const plan = E().buildPlan(tt, run.date);
      return {
        stops: plan.stops.map(s => ({ ...s, actual_time: null, status: 'Pending' })),
        passengers: plan.passengers.map(p => ({ user_id: p.user_id, group_id: p.group_id, pickup_stop_seq: p.pickup_stop_seq, dropoff_stop_seq: p.dropoff_stop_seq }))
      };
    }
    return {
      stops: S().peek('dailyTransportRunStops').filter(s => s.run_id === run.id).sort((a, b) => a.sequence - b.sequence),
      passengers: S().peek('dailyTransportRunPassengers').filter(p => p.run_id === run.id)
    };
  }

  function absentFor(run) {
    return E().expandTimetablePassengers(run.timetable_id, run.date, { includeAbsent: true }).filter(p => p.absent);
  }

  // Employees have a first name only, so lists add the employee ID.
  function personName(uid) {
    const u = S().peek('users').find(x => x.id === uid);
    return u && u.role === 'Employee' && u.employee_id ? `${u.first_name} ${u.employee_id}` : S().getUserFullName(uid);
  }

  function groupedNames(list) {
    const by = {};
    list.forEach(p => { const g = p.group_id ? S().getGroupName(p.group_id) : 'Individual'; (by[g] = by[g] || []).push(personName(p.user_id)); });
    return by;
  }

  function driverCell(r) {
    const st = E().getRunAssignmentStatus(r);
    if (!r.driver_id) return `<span class="text-danger fw-semibold">No driver</span><div class="small text-muted">${esc(r.driver_reason || '')}</div>`;
    let sub = '';
    if (st === 'Cover driver') sub = `Cover for ${esc(S().getDriverName(r.original_driver_id))}`;
    else if (st === 'Changed for this day') sub = `Changed for this day${r.original_driver_id && r.original_driver_id !== r.driver_id ? ` (rota: ${esc(S().getDriverName(r.original_driver_id))})` : ''}`;
    else if (st === 'Driver unavailable') sub = '<span class="text-danger">Cannot drive this day</span>';
    return `<span class="fw-semibold">${esc(S().getDriverName(r.driver_id))}</span>${sub ? `<div class="small text-muted">${sub}</div>` : ''}`;
  }

  // ---------------- Modals ----------------
  function openDriverModal(run, onDone) {
    const veh = S().getById('vehicles', run.vehicle_id);
    const w = E().getRunWindow(run);
    const sugg = O().suggestDrivers({ date: run.date, start: w.start, end: w.end, licence: veh ? veh.licence_category : null, vehicleId: run.vehicle_id, excludeIds: [run.id] })
      .filter(s => s.driver.id !== run.driver_id);
    const { modalEl, modal } = global.UI.showModal({
      title: run.driver_id ? `Change driver · ${run.name}` : `Assign driver · ${run.name}`,
      bodyHtml: `
        <div class="small text-muted mb-2">${V().formatDayLong(run.date)}, ${run.planned_start}–${run.planned_end} · ${esc(S().getVehicleFullLabel(run.vehicle_id))} (${esc(veh ? veh.licence_category : '')} licence)</div>
        <label class="form-label fw-semibold" for="rdDrv">Driver*</label>
        <select id="rdDrv" class="form-select mb-2">
          <option value="">Choose a driver…</option>
          ${sugg.map(s => `<option value="${s.driver.id}" ${s.ok ? '' : 'disabled'}>${esc(global.UI.suggestionOptionText(s.driver.full_name, s))}</option>`).join('')}
        </select>
        <label class="form-label fw-semibold" for="rdReason">Reason${run.driver_id ? '*' : ''}</label>
        <textarea id="rdReason" class="form-control" rows="2" placeholder="e.g. Driver unwell this morning"></textarea>
        <div class="small text-muted mt-2">This change is for this day only. For several days, use <a href="#/leave">Leave &amp; cover</a> or a cover in <a href="#/driver-assignments">Driver Assignment</a>, so the regular driver comes back by himself.</div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="rdSave" class="btn btn-primary">Save driver</button>`
    });
    modalEl.querySelector('#rdSave').addEventListener('click', () => {
      const id = modalEl.querySelector('#rdDrv').value;
      const reason = modalEl.querySelector('#rdReason').value.trim();
      if (!id) { global.UI.toast('Choose a driver.', 'danger'); return; }
      if (run.driver_id && !reason) { global.UI.toast('Enter a reason for the change.', 'danger'); return; }
      const hist = [...(run.assignment_history || []), { id: `DAH-${Date.now()}`, type: 'Change', from_driver_id: run.driver_id || null, to_driver_id: id, reason: reason || 'Driver assigned', changed_by: adminName(), changed_at: S().nowTimestamp() }];
      S().update('dailyTransportRuns', run.id, { driver_id: id, driver_source: null, assignment_history: hist, status: run.status === 'On Trip' ? 'On Trip' : 'Assigned', overrides: { ...(run.overrides || {}), driver: true } });
      global.ActivityLogService.log('Staff Runs', run.driver_id ? 'Reassign' : 'Assign', `${run.name} ${run.date}: driver ${S().getDriverName(id)}`, 'run', run.id, [{ field: 'Driver', previous: S().getDriverName(run.driver_id), updated: S().getDriverName(id) }, { field: 'Reason', previous: '—', updated: reason || '—' }]);
      O().notifyEvent('cover_assigned', { driver_id: id }, `Run ${run.name}`, `${run.name} on ${V().formatDayShort(run.date)} at ${run.planned_start} is assigned to you.`);
      modal.hide();
      global.AppUI.refreshTopbarBadges();
      global.UI.toast(`Driver set to ${S().getDriverName(id)} for this day.`);
      onDone && onDone();
    });
  }

  function openVehicleModal(run, onDone) {
    const w = E().getRunWindow(run);
    const pax = O().maxPaxOnboard(run);
    const sugg = O().suggestVehicles({ date: run.date, start: w.start, end: w.end, vClass: 'Passenger', pax, driverId: run.driver_id, excludeIds: [run.id] }).filter(s => s.vehicle.id !== run.vehicle_id);
    const { modalEl, modal } = global.UI.showModal({
      title: `Change vehicle · ${run.name}`,
      bodyHtml: `
        <div class="small text-muted mb-2">Needs ${pax} seat(s) at the busiest point of the route. ${run.driver_id ? `Driver ${esc(S().getDriverName(run.driver_id))} must hold the licence.` : ''}</div>
        <label class="form-label fw-semibold" for="rvVeh">Vehicle*</label>
        <select id="rvVeh" class="form-select mb-2"><option value="">Choose a vehicle…</option>
          ${sugg.map(s => `<option value="${s.vehicle.id}" ${s.ok ? '' : 'disabled'}>${esc(global.UI.suggestionOptionText(`${s.vehicle.registration_number} ${s.vehicle.make} ${s.vehicle.model} (${s.vehicle.passenger_capacity} seats)`, s))}</option>`).join('')}
        </select>
        <label class="form-label fw-semibold" for="rvReason">Reason*</label>
        <textarea id="rvReason" class="form-control" rows="2" placeholder="e.g. Bus not starting"></textarea>
        <div class="small text-muted mt-2">For several days, use <a href="#/vehicles/replace/${run.vehicle_id}?from=${run.date}">Plan replacement</a> instead.</div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="rvSave" class="btn btn-primary">Save vehicle</button>`
    });
    modalEl.querySelector('#rvSave').addEventListener('click', () => {
      const vid = modalEl.querySelector('#rvVeh').value;
      const reason = modalEl.querySelector('#rvReason').value.trim();
      if (!vid || !reason) { global.UI.toast('Choose a vehicle and enter a reason.', 'danger'); return; }
      S().update('dailyTransportRuns', run.id, { vehicle_id: vid, overrides: { ...(run.overrides || {}), vehicle: true } });
      global.ActivityLogService.log('Staff Runs', 'Update', `${run.name} ${run.date}: vehicle ${S().getVehicleFullLabel(vid)}`, 'run', run.id, [{ field: 'Vehicle', previous: S().getVehicleFullLabel(run.vehicle_id), updated: S().getVehicleFullLabel(vid) }, { field: 'Reason', previous: '—', updated: reason }]);
      if (run.driver_id) O().notifyEvent('run_changed', { driver_id: run.driver_id }, 'Vehicle changed', `${run.name} on ${V().formatDayShort(run.date)}: use ${S().getVehicleFullLabel(vid)}.`);
      modal.hide();
      global.AppUI.refreshTopbarBadges();
      global.UI.toast(`Vehicle changed for this day.`);
      onDone && onDone();
    });
  }

  function openTimesModal(run, onDone) {
    const { modalEl, modal } = global.UI.showModal({
      title: `Change times · ${run.name}`,
      bodyHtml: `
        <div class="row g-2 mb-2">
          <div class="col-6"><label class="form-label fw-semibold" for="rtStart">New start time*</label><input type="time" id="rtStart" class="form-control" value="${esc(run.planned_start)}"></div>
          <div class="col-6"><label class="form-label fw-semibold">New end time</label><div id="rtEnd" class="form-control-plaintext fw-bold">${esc(run.planned_end)}</div></div>
        </div>
        <div id="rtConflict" class="small text-danger mb-2"></div>
        <label class="form-label fw-semibold" for="rtReason">Reason*</label>
        <textarea id="rtReason" class="form-control" rows="2" placeholder="e.g. Shift starts 30 minutes later today"></textarea>
        <div class="small text-muted mt-2">Every stop moves by the same number of minutes. The driver and the employees on the run are notified.</div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="rtSave" class="btn btn-primary">Save times</button>`
    });
    const startEl = modalEl.querySelector('#rtStart');
    const calc = () => {
      const delta = V().timeToMinutes(startEl.value) - V().timeToMinutes(run.planned_start);
      const w = E().getRunWindow(run);
      modalEl.querySelector('#rtEnd').textContent = V().minutesToTime(w.end + delta);
      const conf = O().findConflicts({ vehicleId: run.vehicle_id, driverId: run.driver_id, date: run.date, start: w.start + delta, end: w.end + delta, excludeIds: [run.id] });
      modalEl.querySelector('#rtConflict').textContent = conf.length ? `Clashes with ${conf.map(c => `${c.ref} (${c.resource.toLowerCase()}, ${c.window})`).join(', ')}.` : '';
      return { delta, conf };
    };
    startEl.addEventListener('change', calc);
    modalEl.querySelector('#rtSave').addEventListener('click', () => {
      const reason = modalEl.querySelector('#rtReason').value.trim();
      const { delta, conf } = calc();
      if (!startEl.value || !reason) { global.UI.toast('Enter the new start time and a reason.', 'danger'); return; }
      if (conf.length) { global.UI.toast('The new time clashes with another duty. Change the driver or vehicle first.', 'danger'); return; }
      S().batch(() => {
        S().peek('dailyTransportRunStops').filter(s => s.run_id === run.id).map(s => ({ ...s })).forEach(s => {
          S().update('dailyTransportRunStops', s.id, { planned_time: V().minutesToTime(V().timeToMinutes(s.planned_time) + delta) });
        });
        S().update('dailyTransportRuns', run.id, { planned_start: V().minutesToTime(V().timeToMinutes(run.planned_start) + delta), planned_end: V().minutesToTime(V().timeToMinutes(run.planned_end) + delta), overrides: { ...(run.overrides || {}), times: true, passengers: true } });
      });
      global.ActivityLogService.log('Staff Runs', 'Update', `${run.name} ${run.date}: times moved by ${delta} min`, 'run', run.id, [{ field: 'Start', previous: run.planned_start, updated: startEl.value }, { field: 'Reason', previous: '—', updated: reason }]);
      O().notifyEvent('run_changed', { label: `Driver and ${run.passenger_count} employees` }, 'Run time changed', `${run.name} on ${V().formatDayShort(run.date)} now starts at ${startEl.value}. ${reason}`);
      modal.hide();
      global.UI.toast('Times changed for this day. Driver and employees notified.');
      onDone && onDone();
    });
  }

  function openHandoverModal(run, stops, onDone) {
    const pending = stops.filter(s => s.status !== 'Reached');
    const veh = S().getById('vehicles', run.vehicle_id);
    const now = S().getNowMinutes();
    const w = E().getRunWindow(run);
    const sugg = O().suggestDrivers({ date: run.date, start: Math.max(now, w.start), end: w.end, licence: veh ? veh.licence_category : null, vehicleId: run.vehicle_id, excludeIds: [run.id] }).filter(s => s.driver.id !== run.driver_id);
    const { modalEl, modal } = global.UI.showModal({
      title: `Record hand-over · ${run.name}`,
      bodyHtml: `
        <p class="small text-muted">Use this when ${esc(S().getDriverName(run.driver_id))} cannot finish a run that has started. The new driver takes over at the stop you choose; both are kept in the run's history.</p>
        <label class="form-label fw-semibold" for="hoStop">Takes over at*</label>
        <select id="hoStop" class="form-select mb-2">${pending.map(s => `<option value="${s.sequence}">${s.planned_time} · ${esc(S().getLocationName(s.location_id))} (${esc(s.activity)})</option>`).join('')}</select>
        <label class="form-label fw-semibold" for="hoDrv">New driver*</label>
        <select id="hoDrv" class="form-select mb-2"><option value="">Choose a driver…</option>${sugg.map(s => `<option value="${s.driver.id}" ${s.ok ? '' : 'disabled'}>${esc(global.UI.suggestionOptionText(s.driver.full_name, s))}</option>`).join('')}</select>
        <label class="form-label fw-semibold" for="hoNote">Note*</label>
        <textarea id="hoNote" class="form-control" rows="2" placeholder="e.g. Driver felt unwell at LV-2; Mansoor took over"></textarea>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="hoSave" class="btn btn-primary">Save hand-over</button>`
    });
    modalEl.querySelector('#hoSave').addEventListener('click', () => {
      const seq = modalEl.querySelector('#hoStop').value;
      const drv = modalEl.querySelector('#hoDrv').value;
      const note = modalEl.querySelector('#hoNote').value.trim();
      if (!seq || !drv || !note) { global.UI.toast('Choose the stop and the new driver, and add a note.', 'danger'); return; }
      const stop = stops.find(s => String(s.sequence) === String(seq));
      const hist = [...(run.assignment_history || []), { id: `DAH-${Date.now()}`, type: 'Hand-over', from_driver_id: run.driver_id, to_driver_id: drv, reason: `Hand-over at ${S().getLocationName(stop.location_id)} (${stop.planned_time}): ${note}`, changed_by: adminName(), changed_at: S().nowTimestamp() }];
      S().update('dailyTransportRuns', run.id, { driver_id: drv, driver_source: null, assignment_history: hist, overrides: { ...(run.overrides || {}), driver: true } });
      global.ActivityLogService.log('Staff Runs', 'Hand-over', `${run.name}: ${S().getDriverName(run.driver_id)} handed over to ${S().getDriverName(drv)} at ${S().getLocationName(stop.location_id)}`, 'run', run.id, []);
      O().notifyEvent('cover_assigned', { driver_id: drv }, 'Take over a run', `Take over ${run.name} at ${S().getLocationName(stop.location_id)} now.`);
      modal.hide();
      global.UI.toast('Hand-over recorded.');
      onDone && onDone();
    });
  }

  // Admin updates progress when the driver cannot tap (phone off, no signal).
  function openProgressModal(run, stop, stops, onDone) {
    const { modalEl, modal } = global.UI.showModal({
      title: `Mark reached · ${S().getLocationName(stop.location_id)}`,
      bodyHtml: `
        <div class="row g-2">
          <div class="col-5"><label class="form-label fw-semibold" for="pgTime">Time reached*</label><input type="time" id="pgTime" class="form-control" value="${esc(S().getNowTime())}"></div>
          <div class="col-7"><label class="form-label fw-semibold" for="pgWhy">Why are you updating?*</label>
            <select id="pgWhy" class="form-select"><option>Driver called in (phone has no data)</option><option>Driver's phone is off</option><option>No signal on the route</option><option>Driver forgot to tap</option></select></div>
        </div>
        <div class="small text-muted mt-2">The update is marked "by admin" in the run's record, so reports show it was not tapped by the driver.</div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="pgSave" class="btn btn-primary">Save</button>`
    });
    modalEl.querySelector('#pgSave').addEventListener('click', () => {
      const t = modalEl.querySelector('#pgTime').value;
      const why = modalEl.querySelector('#pgWhy').value;
      if (!t) return;
      S().batch(() => {
        S().update('dailyTransportRunStops', stop.id, { actual_time: t, status: 'Reached', updated_by_admin: true, admin_reason: why });
        const patch = {};
        if (run.status === 'Assigned') { patch.status = 'On Trip'; patch.actual_start = t; }
        const remaining = stops.filter(s => s.id !== stop.id && s.status !== 'Reached');
        if (!remaining.length) { patch.status = 'Completed'; patch.actual_end = t; if (!run.actual_start) patch.actual_start = stops[0].actual_time || t; }
        if (Object.keys(patch).length) S().update('dailyTransportRuns', run.id, patch);
      });
      global.ActivityLogService.log('Staff Runs', 'Progress', `${run.name}: ${S().getLocationName(stop.location_id)} reached at ${t}, updated by admin (${why})`, 'run', run.id, []);
      modal.hide();
      global.UI.toast('Progress updated.');
      global.AppUI.refreshTopbarBadges();
      onDone && onDone();
    });
  }

  // ---------------- Daily Transport Chart (one page per day) ----------------
  global.Router.register('/daily-transport/chart', ({ container, query }) => {
    let date = (query && query.get('date')) || S().getRefDate();
    let showNames = true;

    function render() {
      const runs = E().getRunsBetween(date, date).filter(r => r.status !== 'Cancelled');
      const trips = S().peek('jobs').filter(j => j.date === date && j.status !== 'Cancelled').sort((a, b) => a.planned_start.localeCompare(b.planned_start));
      const company = S().peekSettings().company || {};
      const byVehicle = {};
      runs.forEach(r => { (byVehicle[r.vehicle_id] = byVehicle[r.vehicle_id] || []).push(r); });
      const chart = O().dailyChart(date);
      const totalPax = runs.reduce((a, r) => a + (r.passenger_count || 0), 0);
      const totalExpected = chart.runs.filter(r => !r.named).reduce((a, r) => a + r.count, 0);

      const runBlock = (r) => {
        const { stops, passengers } = runContent(r);
        const absent = absentFor(r);
        const st = E().getRunAssignmentStatus(r);
        const drv = r.driver_id ? S().getDriverWithUser(r.driver_id) : null;
        const named = (r.passenger_count || 0) > 0;
        const expectN = O().runPassengerCount(r);
        const headCount = named ? `${r.passenger_count} employees` : `${expectN} expected`;
        const marks = (chart.runs.find(x => x.id === r.id) || {}).stops || [];
        return `
          <div class="chart-run">
            <div class="chart-run-head">
              <div><span class="fw-bold tabular">${esc(r.planned_start)}–${esc(r.planned_end)}</span> · <span class="fw-semibold">${esc(r.name)}</span> <span class="small text-muted">${esc(r.run_number)}</span></div>
              <div class="small">Driver: <strong class="${drv ? '' : 'text-danger'}">${drv ? esc(drv.full_name) : 'NO DRIVER'}</strong> ${['Needs driver', 'Driver unavailable', 'Cover driver', 'Changed for this day'].includes(st) ? global.UI.statusBadge(st) : ''} · ${global.UI.statusBadge(r.status === 'Unassigned' ? 'Needs driver' : r.status)} · ${esc(headCount)}</div>
            </div>
            <table class="table table-sm">
              <thead><tr><th style="width:70px">Time</th><th style="width:170px">Stop</th><th style="width:90px">Activity</th><th>Getting on</th><th>Getting off</th>${r.status !== 'Assigned' && r.status !== 'Unassigned' ? '<th style="width:70px">Actual</th>' : ''}</tr></thead>
              <tbody>
                ${stops.map((s, i) => {
                  const on = passengers.filter(p => Number(p.pickup_stop_seq) === Number(s.sequence));
                  const off = passengers.filter(p => Number(p.dropoff_stop_seq) === Number(s.sequence));
                  const cell = (list, names) => {
                    if (!list.length) return '<span class="text-muted">—</span>';
                    const g = groupedNames(list);
                    return Object.entries(g).map(([gn, nm]) => `<div><strong>${nm.length}</strong> · ${esc(gn)}${names && showNames ? `<div class="chart-names">${nm.map(esc).join(', ')}</div>` : ''}</div>`).join('');
                  };
                  const mark = marks[i] || { on: '—', off: '—' };
                  const plain = (value) => value && value !== '—' ? `<span class="r7-expected">${esc(value)}</span>` : '<span class="text-muted">—</span>';
                  const onCell = named ? cell(on, true) : plain(mark.on);
                  const offCell = named ? cell(off, false) : plain(mark.off);
                  return `<tr><td class="tabular fw-semibold">${esc(s.planned_time)}</td><td>${esc(S().getLocationName(s.location_id))}</td><td>${esc(s.activity)}</td><td>${onCell}</td><td>${offCell}</td>${r.status !== 'Assigned' && r.status !== 'Unassigned' ? `<td class="tabular">${esc(s.actual_time || '—')}</td>` : ''}</tr>`;
                }).join('')}
              </tbody>
            </table>
            ${absent.length ? `<div class="px-3 py-2 small border-top">Not travelling today: ${absent.map(a => `${esc(personName(a.user_id))} (${esc(a.absence_reason)})`).join(', ')}</div>` : ''}
          </div>`;
      };

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Daily Transport Chart',
          subtitle: 'Every staff run with its vehicle, driver, stops, times and the employees getting on and off. Print it, save it as PDF or share it.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport Chart' }],
          actionsHtml: `
            <div class="input-group input-group-sm" style="width:auto">
              <button class="btn btn-outline-secondary" id="chPrev" aria-label="Previous day"><i class="bi bi-chevron-left"></i></button>
              <input type="date" id="chDate" class="form-control" value="${esc(date)}">
              <button class="btn btn-outline-secondary" id="chNext" aria-label="Next day"><i class="bi bi-chevron-right"></i></button>
            </div>
            <div class="form-check form-switch ms-1"><input class="form-check-input" type="checkbox" id="chNames" ${showNames ? 'checked' : ''}><label class="form-check-label small" for="chNames">Show names</label></div>
            <button type="button" id="chExcel" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Excel</button>
            <button type="button" id="chShare" class="btn btn-outline-secondary btn-sm"><i class="bi bi-clipboard me-1"></i>Copy as text</button>
            <button type="button" id="chPrint" class="btn btn-primary btn-sm"><i class="bi bi-printer me-1"></i>Print / PDF</button>`
        })}
        <div class="chart-sheet">
          <div class="d-flex flex-wrap justify-content-between align-items-end mb-3 gap-2">
            <div>
              <div class="small text-muted text-uppercase fw-semibold">${esc(company.name || '')} · Daily transport chart</div>
              <h5 class="mb-0">${V().formatDayLong(date)}</h5>
            </div>
            <div class="small text-muted text-end">${runs.length} staff run(s) · ${totalPax} employee journeys${totalExpected ? ` · ${totalExpected} expected` : ''} · ${trips.length} other trip(s)<br>Printed ${V().formatDayShort(S().getRefDate())} ${S().getNowTime()}</div>
          </div>
          ${Object.keys(byVehicle).length ? Object.entries(byVehicle).map(([vid, list]) => {
            const v = S().getById('vehicles', vid);
            return `
              <div class="mb-3">
                <div class="d-flex align-items-center gap-2 mb-2">
                  ${v && v.photo ? `<img src="${v.photo}" alt="" class="veh-thumb no-print">` : ''}
                  <div><div class="fw-bold">${esc(v ? `${v.make} ${v.model}` : '—')}</div><div class="small text-muted">${esc(v ? v.registration_number : '')} · ${v ? v.passenger_capacity : ''} seats</div></div>
                </div>
                ${list.sort((a, b) => a.planned_start.localeCompare(b.planned_start)).map(runBlock).join('')}
              </div>`;
          }).join('') : global.UI.emptyState('No staff runs on this day.')}
          <div class="mt-3">
            <div class="fw-bold mb-2">Other trips</div>
            ${trips.length ? `<div class="table-responsive"><table class="table table-sm table-bordered"><thead><tr><th>Time</th><th>Trip</th><th>Category</th><th>From → To</th><th>Vehicle</th><th>Driver</th><th>Status</th></tr></thead><tbody>
              ${trips.map(j => `<tr><td class="tabular">${esc(j.planned_start.slice(11, 16))}–${esc(j.expected_end.slice(11, 16))}</td><td><a href="#/trip-sheets/detail/${j.id}">${esc(j.trip_number)}</a></td><td>${esc(S().getTripTypeName(j.trip_type_id))}${j.priority === 'Emergency' ? ' ' + global.UI.statusBadge('Emergency') : ''}</td><td>${esc(S().getLocationName(j.start_location_id))} → ${esc(S().getLocationName(j.end_location_id))}</td><td>${esc(S().getVehicleLabel(j.vehicle_id))}</td><td>${j.driver_id ? esc(S().getDriverName(j.driver_id)) : '<span class="text-danger">No driver</span>'}</td><td>${global.UI.statusBadge(j.status)}</td></tr>`).join('')}
            </tbody></table></div>` : '<div class="small text-muted">No other trips.</div>'}
          </div>
          <div class="row mt-4 print-only"><div class="col-4"><div class="sig-line">Prepared by</div></div><div class="col-4"><div class="sig-line">Checked by</div></div></div>
        </div>`;

      const go = (d) => { date = d; global.Router.navigate(`/daily-transport/chart?date=${d}`); };
      container.querySelector('#chPrev').addEventListener('click', () => go(V().addDaysToDate(date, -1)));
      container.querySelector('#chNext').addEventListener('click', () => go(V().addDaysToDate(date, 1)));
      container.querySelector('#chDate').addEventListener('change', e => { if (e.target.value) go(e.target.value); });
      container.querySelector('#chNames').addEventListener('change', e => { showNames = e.target.checked; render(); });
      container.querySelector('#chPrint').addEventListener('click', () => window.print());
      container.querySelector('#chShare').addEventListener('click', () => {
        global.ExportService.copyText(O().chartShareText(date));
      });
      container.querySelector('#chExcel').addEventListener('click', () => {
        const rows = [];
        runs.forEach(r => {
          const { stops, passengers } = runContent(r);
          const marks = (chart.runs.find(x => x.id === r.id) || {}).stops || [];
          stops.forEach((s, i) => {
            const on = passengers.filter(p => Number(p.pickup_stop_seq) === Number(s.sequence)).map(p => personName(p.user_id));
            const off = passengers.filter(p => Number(p.dropoff_stop_seq) === Number(s.sequence)).map(p => personName(p.user_id));
            const namedRow = (r.passenger_count || 0) > 0;
            const mark = marks[i] || { on: '—', off: '—' };
            rows.push({ run: r.name, vehicle: S().getVehicleFullLabel(r.vehicle_id), driver: S().getDriverName(r.driver_id), time: s.planned_time, stop: S().getLocationName(s.location_id), activity: s.activity, on: namedRow ? on.join(', ') : mark.on, off: namedRow ? off.join(', ') : mark.off });
          });
        });
        global.ExportService.exportToExcel(`transport_chart_${date}.xlsx`, 'Chart', rows, [
          { label: 'Run', key: 'run' }, { label: 'Vehicle', key: 'vehicle' }, { label: 'Driver', key: 'driver' }, { label: 'Time', key: 'time' },
          { label: 'Stop', key: 'stop' }, { label: 'Activity', key: 'activity' }, { label: 'Getting on', key: 'on' }, { label: 'Getting off', key: 'off' }
        ]);
      });
    }
    render();
  });

  // ---------------- Staff runs list ----------------
  global.Router.register('/daily-transport', ({ container, query }) => {
    const ref = S().getRefDate();
    let state = { tab: (query && query.get('tab')) || 'today', timetable: 'All', driver: 'All', vehicle: 'All', attention: (query && query.get('attention')) === '1', page: 1 };

    function render() {
      const span = S().peekSettings().planning_days || 7;
      let from = ref, to = ref;
      if (state.tab === 'upcoming') { from = V().addDaysToDate(ref, 1); to = V().addDaysToDate(ref, 14); }
      if (state.tab === 'past') { from = V().addDaysToDate(ref, -30); to = V().addDaysToDate(ref, -1); }
      const all = E().getRunsBetween(from, to);
      const filtered = all.filter(r => {
        if (state.timetable !== 'All' && r.timetable_id !== state.timetable) return false;
        if (state.driver !== 'All' && r.driver_id !== state.driver) return false;
        if (state.vehicle !== 'All' && r.vehicle_id !== state.vehicle) return false;
        if (state.attention && !E().runNeedsAttention(r)) return false;
        return true;
      });
      if (state.tab === 'past') filtered.reverse();
      const paged = S().paginate(filtered, state.page, 12);
      const needs = E().getRunsBetween(ref, V().addDaysToDate(ref, span)).filter(E().runNeedsAttention).length;

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Staff runs',
          subtitle: 'Runs are created from the timetables and follow driver assignments, leave and vehicle replacements by themselves. Changes made for one day are marked.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Staff runs' }],
          actionsHtml: `<a href="#/daily-transport/chart" class="btn btn-primary btn-sm"><i class="bi bi-table me-1"></i>Today's chart</a>`
        })}
        ${needs ? `<div class="alert alert-warning py-2 small d-flex justify-content-between align-items-center"><span><i class="bi bi-exclamation-triangle-fill me-1"></i><strong>${needs}</strong> run(s) in the next ${span} days need a driver or a vehicle.</span><button type="button" id="showNeeds" class="btn btn-sm btn-warning">Show them</button></div>` : ''}
        <ul class="nav nav-tabs mb-3">
          ${[['today', 'Today'], ['upcoming', 'Next 14 days'], ['past', 'Last 30 days']].map(([k, l]) => `<li class="nav-item"><button type="button" class="nav-link ${state.tab === k ? 'active fw-semibold' : ''}" data-tab="${k}">${l}</button></li>`).join('')}
        </ul>
        <div class="enterprise-card p-3 mb-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3"><label class="form-label small fw-semibold" for="dtTt">Timetable</label><select id="dtTt" class="form-select form-select-sm"><option value="All">All</option>${S().peek('timetables').map(t => `<option value="${t.id}" ${state.timetable === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
            <div class="col-md-3"><label class="form-label small fw-semibold" for="dtDrv">Driver</label><select id="dtDrv" class="form-select form-select-sm"><option value="All">All</option>${S().getAllDriversWithUsers().map(d => `<option value="${d.id}" ${state.driver === d.id ? 'selected' : ''}>${esc(d.full_name)}</option>`).join('')}</select></div>
            <div class="col-md-3"><label class="form-label small fw-semibold" for="dtVeh">Vehicle</label><select id="dtVeh" class="form-select form-select-sm"><option value="All">All</option>${S().peek('vehicles').map(v => `<option value="${v.id}" ${state.vehicle === v.id ? 'selected' : ''}>${esc(v.make + ' ' + v.model)}</option>`).join('')}</select></div>
            <div class="col-md-3"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="dtAttn" ${state.attention ? 'checked' : ''}><label class="form-check-label small" for="dtAttn">Only runs that need a driver or vehicle</label></div></div>
          </div>
        </div>
        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise align-middle">
              <thead><tr><th>Date &amp; time</th><th>Run</th><th>Vehicle</th><th>Driver</th><th>Status</th><th></th></tr></thead>
              <tbody>
                ${paged.items.length ? paged.items.map(r => {
                  const vc = E().getRunVehicleCheck(r);
                  const st = E().getRunAssignmentStatus(r);
                  return `<tr>
                    <td class="tabular">${V().formatDayShort(r.date)}<div class="fw-semibold">${esc(r.planned_start)}–${esc(r.planned_end)}</div></td>
                    <td><div class="fw-semibold">${esc(r.name)}</div><div class="small text-muted">${esc(r.run_number)} · ${(r.passenger_count || 0) > 0 ? `${r.passenger_count} employees` : `${O().runPassengerCount(r)} expected`}${r.absent_count ? ` · ${r.absent_count} not travelling` : ''}${r.is_projected ? ' · not generated yet' : ''}</div></td>
                    <td>${esc(S().getVehicleLabel(r.vehicle_id))}${r.replacement_id ? '<div class="small text-muted">Replacement vehicle</div>' : ''}${!vc.ok && !['Completed', 'Cancelled'].includes(r.status) ? `<div class="small text-danger fw-semibold">${esc(vc.reasons[0])}</div>` : ''}</td>
                    <td>${driverCell(r)}</td>
                    <td>${['Needs driver', 'Driver unavailable'].includes(st) && !['Completed', 'Cancelled'].includes(r.status) ? global.UI.statusBadge(st) : global.UI.statusBadge(r.status)}</td>
                    <td class="text-end"><a href="#/daily-transport/detail/${r.id}" class="btn btn-sm ${E().runNeedsAttention(r) ? 'btn-warning' : 'btn-outline-secondary'}">${E().runNeedsAttention(r) ? 'Fix' : 'Open'}</a></td>
                  </tr>`;
                }).join('') : `<tr><td colspan="6">${global.UI.emptyState('No runs match these filters.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>`;

      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { state.tab = b.getAttribute('data-tab'); state.page = 1; render(); }));
      container.querySelector('#showNeeds')?.addEventListener('click', () => { state.attention = true; state.tab = 'upcoming'; render(); });
      container.querySelector('#dtTt').addEventListener('change', e => { state.timetable = e.target.value; state.page = 1; render(); });
      container.querySelector('#dtDrv').addEventListener('change', e => { state.driver = e.target.value; state.page = 1; render(); });
      container.querySelector('#dtVeh').addEventListener('change', e => { state.vehicle = e.target.value; state.page = 1; render(); });
      container.querySelector('#dtAttn').addEventListener('change', e => { state.attention = e.target.checked; state.page = 1; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));
    }
    render();
  });

  // ---------------- Run detail ----------------
  global.Router.register('/daily-transport/detail/:id', ({ container, params }) => {
    if (String(params.id).startsWith('PROJ__')) {
      const mat = E().materializeProjectedRun(params.id);
      if (mat) { global.Router.navigate(`/daily-transport/detail/${mat.id}`); return; }
    }
    let tab = 'stops';
    function render() {
      const run = S().getById('dailyTransportRuns', params.id);
      if (!run) { global.UI.toast('Run not found.', 'danger'); global.Router.navigate('/daily-transport'); return; }
      const veh = S().getById('vehicles', run.vehicle_id);
      const { stops, passengers } = runContent(run);
      const absent = absentFor(run);
      const delays = S().peek('dailyTransportRunDelays').filter(d => d.run_id === run.id);
      const hist = run.assignment_history || [];
      const st = E().getRunAssignmentStatus(run);
      const vc = E().getRunVehicleCheck(run);
      const locked = ['Completed', 'Cancelled'].includes(run.status);
      const started = run.status === 'On Trip';
      const ov = run.overrides || {};
      const anyOverride = ov.driver || ov.vehicle || ov.times || ov.passengers;
      const leave = run.original_driver_id ? S().hasDriverLeaveOnDate(run.original_driver_id, run.date) : null;
      const isPast = run.date < S().getRefDate();
      const namedRun = (run.passenger_count || 0) > 0;
      const expectN = O().runPassengerCount(run);
      const peopleLabel = namedRun ? `${passengers.length} employees` : `${expectN} expected`;
      const chartStops = namedRun ? [] : (((O().dailyChart(run.date).runs.find(x => x.id === run.id) || {}).stops) || []);
      const markOf = (i) => chartStops[i] || { on: '—', off: '—', text: '—' };

      let body = '';
      const nextPending = stops.find(x => x.status !== 'Reached');
      if (tab === 'stops') {
        const onOffHead = namedRun ? '<th>On / off</th>' : '<th>Getting on</th><th>Getting off</th>';
        body = `<div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>#</th><th>Time</th><th>Stop</th><th>Activity</th>${onOffHead}<th>Reached</th>${!locked && !isPast ? '<th></th>' : ''}</tr></thead>
          <tbody>${stops.map((s, i) => `<tr>
            <td>${s.sequence}</td><td class="tabular fw-semibold">${esc(s.planned_time)}</td><td>${esc(S().getLocationName(s.location_id))}<div class="small text-muted">${esc(s.remarks || '')}</div></td><td>${esc(s.activity)}</td>
            ${namedRun ? `<td class="tabular">${s.pickup_count ? `+${s.pickup_count}` : ''}${s.pickup_count && s.dropoff_count ? ' / ' : ''}${s.dropoff_count ? `−${s.dropoff_count}` : ''}${!s.pickup_count && !s.dropoff_count ? '—' : ''}</td>` : `<td>${esc(markOf(i).on)}</td><td>${esc(markOf(i).off)}</td>`}
            <td class="tabular">${s.actual_time ? `${esc(s.actual_time)}${s.updated_by_admin ? ' <span class="small text-muted">(by admin)</span>' : ''}` : '—'}</td>
            ${!locked && !isPast ? `<td class="text-end">${nextPending && s.id === nextPending.id && run.driver_id && run.date === S().getRefDate() ? `<button type="button" class="btn btn-sm btn-outline-secondary mark-stop" data-id="${s.id}" title="Use when the driver cannot tap">Mark reached for driver</button>` : ''}</td>` : ''}
          </tr>`).join('')}</tbody></table></div>`;
      } else if (tab === 'people') {
        const g = {};
        passengers.forEach(p => { const k = p.group_id ? S().getGroupName(p.group_id) : 'Individual'; (g[k] = g[k] || []).push(p); });
        body = `${Object.entries(g).map(([gn, list]) => {
          const ps = stops.find(s => Number(s.sequence) === Number(list[0].pickup_stop_seq));
          const ds = stops.find(s => Number(s.sequence) === Number(list[0].dropoff_stop_seq));
          return `<div class="mb-3"><div class="fw-semibold">${esc(gn)} <span class="text-muted small">(${list.length}) · on at ${esc(ps ? S().getLocationName(ps.location_id) + ' ' + ps.planned_time : '—')}, off at ${esc(ds ? S().getLocationName(ds.location_id) + ' ' + ds.planned_time : '—')}</span></div><div class="small">${list.map(p => esc(personName(p.user_id))).join(', ')}</div></div>`;
        }).join('') || (namedRun ? global.UI.emptyState('No employees on this run.') : `<div class="fw-semibold mb-2">${expectN} expected</div><ul class="mb-0">${stops.map((s, i) => `<li>${esc(s.planned_time)} ${esc(S().getLocationName(s.location_id))}, ${esc(markOf(i).text)}</li>`).join('')}</ul>`)}
        ${absent.length ? `<div class="alert alert-light border small mb-0"><strong>Not travelling today (${absent.length}):</strong> ${absent.map(a => `${esc(personName(a.user_id))} – ${esc(a.absence_reason)}`).join('; ')}</div>` : ''}`;
      } else if (tab === 'history') {
        body = hist.length ? `<div class="table-responsive"><table class="table table-enterprise mb-0"><thead><tr><th>When</th><th>Change</th><th>From</th><th>To</th><th>Reason</th><th>By</th></tr></thead><tbody>
          ${hist.map(h => `<tr><td class="small">${V().formatDateTimeDisplay(h.changed_at)}</td><td>${esc(h.type || 'Change')}</td><td>${esc(S().getDriverName(h.from_driver_id))}</td><td class="fw-semibold">${esc(S().getDriverName(h.to_driver_id))}</td><td>${esc(h.reason || '—')}</td><td>${esc(h.changed_by || '—')}</td></tr>`).join('')}
        </tbody></table></div>` : `<div class="text-muted small p-2">No driver changes for this run. ${run.driver_source === 'Cover' ? 'The driver comes from a cover assignment.' : ''}</div>`;
      } else {
        body = delays.length ? `<div class="table-responsive"><table class="table table-enterprise mb-0"><thead><tr><th>Reported</th><th>Reason</th><th>Delay</th><th>New arrival</th><th>By</th></tr></thead><tbody>
          ${delays.map(d => `<tr><td class="small">${V().formatDateTimeDisplay(d.reported_at)}</td><td>${esc(d.description || d.reason)}</td><td>${d.estimated_minutes} min</td><td>${esc(d.revised_arrival || '—')}</td><td>${esc(d.reported_by)}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="text-muted small p-2">No delays reported.</div>';
      }

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: run.name,
          subtitle: `${V().formatDayLong(run.date)} · ${run.run_number}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Staff runs', hash: '#/daily-transport' }, { label: run.run_number }],
          actionsHtml: `
            <a href="#/daily-transport/chart?date=${run.date}" class="btn btn-outline-secondary btn-sm"><i class="bi bi-table me-1"></i>Day chart</a>
            ${!locked && !isPast ? `
              ${started ? `<button type="button" class="btn btn-outline-primary btn-sm" data-act="handover">Record hand-over</button>` : `<button type="button" class="btn ${run.driver_id && st !== 'Driver unavailable' ? 'btn-outline-primary' : 'btn-warning'} btn-sm" data-act="driver">${run.driver_id ? 'Change driver' : 'Assign driver'}</button>`}
              ${!started ? `<button type="button" class="btn btn-outline-dark btn-sm" data-act="vehicle">Change vehicle</button><button type="button" class="btn btn-outline-dark btn-sm" data-act="times">Change times</button>` : ''}
              ${anyOverride && !started ? `<button type="button" class="btn btn-outline-secondary btn-sm" data-act="reset" title="Undo the changes made for this day">Back to plan</button>` : ''}
              ${!started ? `<button type="button" class="btn btn-outline-danger btn-sm" data-act="cancel">Cancel run</button>` : ''}` : ''}`
        })}
        ${!vc.ok && !locked ? `<div class="alert alert-danger d-flex justify-content-between align-items-center py-2"><span><i class="bi bi-exclamation-octagon-fill me-1"></i>${esc(S().getVehicleFullLabel(run.vehicle_id))} cannot be used: ${esc(vc.reasons.join(', '))}.</span><a class="btn btn-sm btn-danger" href="#/vehicles/replace/${run.vehicle_id}?from=${run.date}">Plan replacement</a></div>` : ''}
        ${(st === 'Needs driver' || st === 'Driver unavailable') && !locked ? `<div class="alert alert-warning d-flex justify-content-between align-items-center py-2"><span><i class="bi bi-person-exclamation me-1"></i>${esc(run.driver_reason || 'This run needs a driver.')}</span>${leave ? `<a class="btn btn-sm btn-warning" href="#/leave/cover/${leave.id}">Plan cover for the whole leave</a>` : ''}</div>` : ''}
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="enterprise-card p-3 h-100 d-flex gap-2">${veh && veh.photo ? `<img src="${veh.photo}" alt="" class="veh-thumb">` : ''}<div><div class="small text-muted">Vehicle</div><div class="fw-bold">${esc(veh ? veh.make + ' ' + veh.model : '—')}</div><div class="small text-muted">${esc(veh ? veh.registration_number : '')}${ov.vehicle ? ' · changed for this day' : (run.replacement_id ? ' · replacement' : '')}</div></div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Driver</div>${driverCell(run)}</div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Planned / actual</div><div class="fw-bold tabular">${esc(run.planned_start)}–${esc(run.planned_end)}${ov.times ? ' <span class="small text-muted">(changed)</span>' : ''}</div><div class="small text-muted">Actual: ${run.actual_start ? esc(run.actual_start + '–' + (run.actual_end || '…')) : '—'}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Status</div>${global.UI.statusBadge(run.status === 'Unassigned' ? 'Needs driver' : run.status)}<div class="small text-muted mt-1">${esc(peopleLabel)}${absent.length ? ` · ${absent.length} not travelling` : ''}</div></div></div>
        </div>
        <div class="enterprise-card">
          <ul class="nav nav-tabs px-3 pt-2">
            ${[['stops', 'Stops & progress'], ['people', namedRun ? `Employees (${passengers.length})` : `${expectN} expected`], ['history', `Driver changes (${hist.length})`], ['delays', `Delays (${delays.length})`]].map(([k, l]) => `<li class="nav-item"><button type="button" class="nav-link ${tab === k ? 'active fw-semibold' : ''}" data-tab="${k}">${l}</button></li>`).join('')}
          </ul>
          <div class="p-3">${body}</div>
        </div>
        ${!locked && !isPast && run.driver_id ? `
          <div class="mt-3 p-3 border rounded bg-light-subtle d-flex flex-wrap justify-content-between align-items-center gap-2 small">
            <div><span class="proto-pill me-2">DRIVER APP (DEMO)</span>Show what happens when the driver taps on the phone.</div>
            <div class="d-flex gap-2">
              ${run.status === 'Assigned' ? '<button type="button" id="simStart" class="btn btn-sm btn-outline-primary">Driver taps Start</button>' : ''}
              <button type="button" id="simDone" class="btn btn-sm btn-outline-success">Driver reaches every stop</button>
            </div>
          </div>` : ''}`;

      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.getAttribute('data-tab'); render(); }));
      container.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
        const act = b.getAttribute('data-act');
        if (act === 'driver') openDriverModal(run, render);
        if (act === 'vehicle') openVehicleModal(run, render);
        if (act === 'times') openTimesModal(run, render);
        if (act === 'handover') openHandoverModal(run, stops, render);
        if (act === 'reset') {
          E().resetRunToPlan(run.id);
          global.ActivityLogService.log('Staff Runs', 'Update', `${run.name} ${run.date}: changes for this day undone`, 'run', run.id, []);
          global.AppUI.refreshTopbarBadges();
          global.UI.toast('Back to the plan: timetable, rota and replacements apply again.');
          render();
        }
        if (act === 'cancel') {
          global.UI.confirmDialog({
            title: `Cancel ${run.name}?`, message: `Cancel this run on ${V().formatDayShort(run.date)}? The driver and ${run.passenger_count} employees are notified.`,
            confirmLabel: 'Cancel run', confirmClass: 'btn-danger', requireReason: true,
            onConfirm: reason => {
              S().update('dailyTransportRuns', run.id, { status: 'Cancelled', cancel_reason: reason, overrides: { ...(run.overrides || {}), driver: true } });
              global.ActivityLogService.log('Staff Runs', 'Cancel', `Cancelled ${run.name} ${run.date}: ${reason}`, 'run', run.id, []);
              O().notifyEvent('trip_cancelled', { label: `Driver and ${run.passenger_count} employees` }, 'Run cancelled', `${run.name} on ${V().formatDayShort(run.date)} is cancelled: ${reason}`);
              global.AppUI.refreshTopbarBadges();
              global.UI.toast('Run cancelled. Driver and employees notified.');
              render();
            }
          });
        }
      }));
      container.querySelectorAll('.mark-stop').forEach(b => b.addEventListener('click', () => {
        const s = stops.find(x => x.id === b.getAttribute('data-id'));
        openProgressModal(run, s, stops, render);
      }));
      container.querySelector('#simStart')?.addEventListener('click', () => {
        const first = stops[0];
        S().update('dailyTransportRunStops', first.id, { actual_time: S().getNowTime(), status: 'Reached' });
        S().update('dailyTransportRuns', run.id, { status: 'On Trip', actual_start: S().getNowTime() });
        global.UI.toast('Driver tapped Start.');
        render();
      });
      container.querySelector('#simDone')?.addEventListener('click', () => {
        S().batch(() => {
          stops.forEach(s => { if (s.status !== 'Reached') S().update('dailyTransportRunStops', s.id, { status: 'Reached', actual_time: s.planned_time }); });
          S().update('dailyTransportRuns', run.id, { status: 'Completed', actual_start: run.actual_start || run.planned_start, actual_end: run.planned_end });
        });
        global.AppUI.refreshTopbarBadges();
        global.UI.toast('Driver reached every stop; run completed.');
        render();
      });
    }
    render();
  });

  global.DailyTransportUI = { runContent, absentFor, groupedNames };
})(window);
