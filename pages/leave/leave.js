(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const esc = (v) => global.UI.esc(v);
  const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function leaveTypes() { return S().peekSettings().leave_types || ['Annual', 'Sick', 'Emergency', 'Other']; }

  // Cover status of a leave, worked out live.
  function coverStatus(l) {
    const today = S().getRefDate();
    if (l.status !== 'Active') return { label: '—', tone: 'secondary', open: 0, total: 0 };
    if (l.to_date < today) return { label: 'Past', tone: 'secondary', open: 0, total: 0 };
    const from = l.from_date < today ? today : l.from_date;
    const rows = O().getDriverAffectedDuties(l.driver_id, from, l.to_date);
    const open = rows.filter(r => !r.locked && !r.covered_by).length;
    if (!rows.length) return { label: 'No duties affected', tone: 'success', open: 0, total: 0 };
    if (!open) return { label: `All ${rows.length} covered`, tone: 'success', open, total: rows.length };
    return { label: `${open} of ${rows.length} need cover`, tone: 'danger', open, total: rows.length };
  }

  // ---------------- List ----------------
  global.Router.register('/leave', ({ container }) => {
    let state = { driver: 'All', status: 'Active', page: 1 };

    function render() {
      const drivers = S().getAllDriversWithUsers();
      const leaves = S().withNewestFirst(S().getAll('driverLeaves')).filter(l => {
        if (state.driver !== 'All' && l.driver_id !== state.driver) return false;
        if (state.status !== 'All' && l.status !== state.status) return false;
        return true;
      }).sort((a, b) => b.from_date.localeCompare(a.from_date));
      const paged = S().paginate(leaves, state.page, 10);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Leave & cover',
          subtitle: 'Record a driver\'s leave and cover every run, trip and on-call duty it affects on one screen.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Plan' }, { label: 'Leave & cover' }],
          actionsHtml: `
            <button type="button" id="exportLvBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/leave/add?type=Emergency&from=${S().getRefDate()}&to=${S().getRefDate()}" class="btn btn-outline-danger btn-sm"><i class="bi bi-person-x me-1"></i>Report absence today</a>
            <a href="#/leave/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add leave</a>`
        })}

        <div class="row g-3">
          <div class="col-lg-9">
            <div class="enterprise-card mb-3 p-3">
              <div class="row g-2 align-items-end">
                <div class="col-sm-5"><label class="form-label small fw-semibold" for="lvDrvF">Driver</label>
                  <select id="lvDrvF" class="form-select form-select-sm"><option value="All">All drivers</option>${drivers.map(d => `<option value="${d.id}" ${state.driver === d.id ? 'selected' : ''}>${esc(d.full_name)}</option>`).join('')}</select></div>
                <div class="col-sm-4"><label class="form-label small fw-semibold" for="lvStatF">Status</label>
                  <select id="lvStatF" class="form-select form-select-sm">${['Active', 'Cancelled', 'All'].map(s => `<option ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
              </div>
            </div>
            <div class="enterprise-card">
              <div class="table-responsive">
                <table class="table table-enterprise align-middle">
                  <thead><tr><th>Driver</th><th>Leave</th><th>Dates</th><th>Cover</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    ${paged.items.length ? paged.items.map(l => {
                      const cs = coverStatus(l);
                      return `
                        <tr>
                          <td class="fw-semibold">${esc(S().getDriverName(l.driver_id))}<div class="small text-muted">${esc((S().getDriverWithUser(l.driver_id) || {}).driver_type || '')}</div></td>
                          <td>${esc(l.leave_type)}<div class="small text-muted">${esc(l.reason || '')}</div></td>
                          <td class="tabular">${V().formatDayShort(l.from_date)}${l.to_date !== l.from_date ? ` – ${V().formatDayShort(l.to_date)}` : ''}<div class="small text-muted">${l.total_days} day(s)</div></td>
                          <td>${global.UI.toneBadge(cs.label, cs.tone)}</td>
                          <td>${global.UI.statusBadge(l.status)}</td>
                          <td class="text-end">
                            <div class="btn-group btn-group-sm">
                              ${cs.open ? `<a href="#/leave/cover/${l.id}" class="btn btn-warning">Plan cover</a>` : ''}
                              <a href="#/leave/detail/${l.id}" class="btn btn-outline-secondary">Open</a>
                            </div>
                          </td>
                        </tr>`;
                    }).join('') : `<tr><td colspan="6">${global.UI.emptyState('No leave matches these filters.')}</td></tr>`}
                  </tbody>
                </table>
              </div>
              ${global.UI.renderPagination(paged)}
            </div>
          </div>
          <div class="col-lg-3">
            <div class="enterprise-card p-3">
              <div class="fw-bold mb-2">Weekly off days</div>
              <p class="small text-muted">Set once on each driver's profile. The system keeps them off duty on that day every week.</p>
              <ul class="list-unstyled small mb-0">
                ${drivers.map(d => `<li class="d-flex justify-content-between border-top py-1"><a href="#/drivers/detail/${d.id}" class="text-decoration-none">${esc(d.full_name)}</a><span>${(d.weekly_off_days || []).map(x => WD[x]).join(', ') || '—'}</span></li>`).join('')}
              </ul>
            </div>
          </div>
        </div>`;

      container.querySelector('#lvDrvF').addEventListener('change', e => { state.driver = e.target.value; state.page = 1; render(); });
      container.querySelector('#lvStatF').addEventListener('change', e => { state.status = e.target.value; state.page = 1; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));
      container.querySelector('#exportLvBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('driver_leave.xlsx', 'Leave', leaves, [
          { label: 'Driver', value: r => S().getDriverName(r.driver_id) }, { label: 'Leave type', key: 'leave_type' },
          { label: 'From', key: 'from_date' }, { label: 'To', key: 'to_date' }, { label: 'Days', key: 'total_days' },
          { label: 'Cover', value: r => coverStatus(r).label }, { label: 'Status', key: 'status' }, { label: 'Reason', key: 'reason' }
        ]);
      });
    }
    render();
  });

  // Affected duties preview (used before and after saving a leave)
  function affectedPreviewHtml(driverId, from, to) {
    if (!driverId || !from || !to || to < from) return '';
    const today = S().getRefDate();
    const rows = O().getDriverAffectedDuties(driverId, from < today ? today : from, to);
    if (!rows.length) return `<div class="alert alert-success small mb-0"><i class="bi bi-check-circle me-1"></i>No runs, trips or on-call duties fall in these dates.</div>`;
    const lines = rows.map(r => {
      const sugg = r.locked ? [] : O().suggestDrivers({ date: r.date, start: r.start, end: r.kind === 'oncall' ? r.start : r.end, licence: licenceFor(r), vehicleId: r.vehicle_id, excludeIds: [r.id] }).filter(s => s.driver.id !== driverId);
      const best = sugg.find(s => s.ok);
      let cover;
      if (r.locked) cover = global.UI.toneBadge('In progress, stays with him', 'secondary');
      else if (r.covered_by) cover = global.UI.toneBadge(`Covered: ${S().getDriverName(r.covered_by)}`, 'success');
      else if (best) cover = `<span class="small">Best cover: <strong>${esc(best.driver.full_name)}</strong> ${global.UI.tagChips(best.tags)}</span>`;
      else cover = global.UI.toneBadge(r.kind === 'run' ? `No eligible cover (needs ${licenceFor(r) || 'a'} licence)` : 'No eligible cover', 'danger');
      return `<tr><td class="tabular">${V().formatDayShort(r.date)}</td><td class="tabular">${V().minutesToTime(r.start)}–${V().minutesToTime(r.end)}</td><td>${kindBadge(r.kind)} ${esc(r.title)}</td><td>${esc(S().getVehicleLabel(r.vehicle_id))}</td><td>${cover}</td></tr>`;
    }).join('');
    return `
      <div class="small fw-semibold mb-1">${rows.length} duty(ies) fall in these dates. You cover them on the next screen.</div>
      <div class="table-responsive border rounded"><table class="table table-sm mb-0"><thead><tr><th>Date</th><th>Time</th><th>Duty</th><th>Vehicle</th><th>Cover</th></tr></thead><tbody>${lines}</tbody></table></div>`;
  }

  function licenceFor(row) {
    const v = S().peek('vehicles').find(x => x.id === row.vehicle_id);
    return row.kind === 'oncall' ? null : (v ? v.licence_category : null);
  }

  function kindBadge(kind) {
    if (kind === 'run') return global.UI.toneBadge('Staff run', 'info');
    if (kind === 'trip') return global.UI.toneBadge('Trip', 'success');
    return global.UI.toneBadge('On-call', 'warning');
  }

  // ---------------- Add leave ----------------
  global.Router.register('/leave/add', ({ container, query }) => {
    const ref = S().getRefDate();
    const form = {
      driver_id: (query && query.get('driver')) || '',
      leave_type: (query && query.get('type')) || 'Annual',
      from_date: (query && query.get('from')) || ref,
      to_date: (query && query.get('to')) || ref,
      reason: '', attachment: null
    };

    function render() {
      const drivers = S().getAllDriversWithUsers().filter(d => d.account_status === 'Active');
      const days = form.from_date && form.to_date && form.to_date >= form.from_date ? S().daysBetween(form.from_date, form.to_date) + 1 : 0;
      const overlap = form.driver_id ? S().peek('driverLeaves').find(l => l.driver_id === form.driver_id && l.status === 'Active' && l.from_date <= form.to_date && l.to_date >= form.from_date) : null;
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: form.leave_type === 'Emergency' ? 'Report absence' : 'Add leave',
          subtitle: 'Save the leave, then choose a cover for each affected duty.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Leave & cover', hash: '#/leave' }, { label: 'Add leave' }]
        })}
        <div class="enterprise-card p-4">
          <div id="lvErr" class="alert alert-danger py-2 small d-none"></div>
          <div class="row g-3 mb-3">
            <div class="col-md-4"><label class="form-label fw-semibold" for="lvAddDrv">Driver*</label>
              <select id="lvAddDrv" class="form-select"><option value="">Select a driver…</option>${drivers.map(d => `<option value="${d.id}" ${form.driver_id === d.id ? 'selected' : ''}>${esc(d.full_name)} (${esc(d.driver_type)})</option>`).join('')}</select></div>
            <div class="col-md-3"><label class="form-label fw-semibold" for="lvAddType">Leave type*</label>
              <select id="lvAddType" class="form-select">${leaveTypes().map(t => `<option ${form.leave_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
            <div class="col-md-2"><label class="form-label fw-semibold" for="lvAddFrom">From*</label><input type="date" id="lvAddFrom" class="form-control" value="${esc(form.from_date)}"></div>
            <div class="col-md-2"><label class="form-label fw-semibold" for="lvAddTo">To*</label><input type="date" id="lvAddTo" class="form-control" value="${esc(form.to_date)}"></div>
            <div class="col-md-1"><label class="form-label fw-semibold">Days</label><div class="form-control-plaintext fw-bold">${days}</div></div>
            <div class="col-md-8"><label class="form-label fw-semibold" for="lvAddReason">Reason${form.leave_type === 'Other' ? '*' : ''}</label><input type="text" id="lvAddReason" class="form-control" value="${esc(form.reason)}" placeholder="e.g. Family emergency, fever"></div>
            <div class="col-md-4"><label class="form-label fw-semibold" for="lvAddFile">Attachment</label><input type="file" id="lvAddFile" class="form-control"></div>
          </div>
          ${overlap ? `<div class="alert alert-warning small">${esc(S().getDriverName(form.driver_id))} already has ${esc(overlap.leave_type.toLowerCase())} leave from ${V().formatDayShort(overlap.from_date)} to ${V().formatDayShort(overlap.to_date)}. <a href="#/leave/detail/${overlap.id}">Edit that leave</a> instead.</div>` : ''}
          <div class="mb-3">${form.driver_id ? affectedPreviewHtml(form.driver_id, form.from_date, form.to_date) : '<div class="text-muted small">Choose a driver to see the runs, trips and on-call duties that need cover.</div>'}</div>
          <div class="d-flex justify-content-end gap-2 pt-3 border-top">
            <a href="#/leave" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" id="lvSaveBtn" class="btn btn-primary" ${overlap ? 'disabled' : ''}>Save and plan cover</button>
          </div>
        </div>`;

      const sync = () => {
        form.driver_id = container.querySelector('#lvAddDrv').value;
        form.leave_type = container.querySelector('#lvAddType').value;
        form.from_date = container.querySelector('#lvAddFrom').value;
        form.to_date = container.querySelector('#lvAddTo').value;
        form.reason = container.querySelector('#lvAddReason').value;
      };
      ['#lvAddDrv', '#lvAddType', '#lvAddFrom', '#lvAddTo'].forEach(sel => container.querySelector(sel).addEventListener('change', () => { sync(); render(); }));
      container.querySelector('#lvAddFile').addEventListener('change', e => { if (e.target.files[0]) form.attachment = e.target.files[0].name; });
      container.querySelector('#lvSaveBtn').addEventListener('click', () => {
        sync();
        const err = container.querySelector('#lvErr');
        const fail = (m) => { err.textContent = m; err.classList.remove('d-none'); };
        if (!form.driver_id) return fail('Choose a driver.');
        if (!form.from_date || !form.to_date || form.to_date < form.from_date) return fail('Enter a valid From and To date.');
        if (form.leave_type === 'Other' && !form.reason.trim()) return fail('Enter a reason when the leave type is Other.');
        const name = S().getDriverName(form.driver_id);
        const created = S().create('driverLeaves', {
          driver_id: form.driver_id, leave_type: form.leave_type, from_date: form.from_date, to_date: form.to_date,
          total_days: S().daysBetween(form.from_date, form.to_date) + 1, reason: form.reason.trim(), attachment: form.attachment,
          status: 'Active', cancel_reason: '', recorded_by: adminLabel()
        }, 'LV');
        global.ActivityLogService.log('Leave & Cover', 'Create', `Recorded ${form.leave_type} leave for ${name} (${form.from_date} to ${form.to_date})`, 'leave', created.id, []);
        global.NotificationService.notify('Leave recorded', `${name}: ${form.leave_type} leave ${V().formatDayShort(form.from_date)}–${V().formatDayShort(form.to_date)}.`, 'leave', created.id);
        global.DailyTransportEngine.syncFutureRuns();
        global.UI.toast(`Leave saved for ${name}. Now choose a cover.`);
        global.Router.navigate(`/leave/cover/${created.id}`);
      });
    }
    render();
  });

  function adminLabel() {
    const a = global.AuthService.getCurrentAdmin();
    return a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin';
  }

  // ---------------- Leave detail: edit dates, cancel, give back ----------------
  global.Router.register('/leave/detail/:id', ({ container, params }) => {
    function render() {
      const l = S().getById('driverLeaves', params.id);
      if (!l) { global.UI.toast('Leave not found.', 'danger'); global.Router.navigate('/leave'); return; }
      const cs = coverStatus(l);
      const covers = S().peek('driverAssignments').filter(a => a.leave_id === l.id);
      const coveredTrips = S().peek('jobs').filter(j => j.cover_leave_id === l.id);
      const coveredOnCall = S().peek('emergencyOnCallRosters').filter(o => o.cover_leave_id === l.id);
      const isActive = l.status === 'Active';
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `${S().getDriverName(l.driver_id)}: ${l.leave_type.toLowerCase()} leave`,
          subtitle: `${V().formatDayLong(l.from_date)}${l.to_date !== l.from_date ? ' to ' + V().formatDayLong(l.to_date) : ''} · ${l.total_days} day(s)`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Leave & cover', hash: '#/leave' }, { label: S().getDriverName(l.driver_id) }],
          actionsHtml: isActive ? `
            <a href="#/leave/cover/${l.id}" class="btn btn-warning btn-sm"><i class="bi bi-people me-1"></i>Plan cover</a>
            <button type="button" id="editDatesBtn" class="btn btn-outline-primary btn-sm">Change dates</button>
            <button type="button" id="cancelLvBtn" class="btn btn-outline-danger btn-sm">Cancel leave</button>` : ''
        })}
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Status</div>${global.UI.statusBadge(l.status)}${l.cancel_reason ? `<div class="small mt-1">${esc(l.cancel_reason)}</div>` : ''}</div></div>
          <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Cover</div>${global.UI.toneBadge(cs.label, cs.tone)}</div></div>
          <div class="col-md-6"><div class="enterprise-card p-3"><div class="small text-muted">Reason</div><div>${esc(l.reason || '—')}</div>${l.attachment ? `<div class="small text-muted mt-1"><i class="bi bi-paperclip"></i> ${esc(l.attachment)}</div>` : ''}</div></div>
        </div>
        <div class="enterprise-card mb-3">
          <div class="p-3 border-bottom fw-bold">Cover in place</div>
          <div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th>Duty</th><th>Dates</th><th>Covered by</th><th>Status</th></tr></thead>
            <tbody>
              ${covers.map(a => { const tt = S().getById('timetables', a.timetable_id); return `<tr><td>${kindBadge('run')} ${esc(tt ? tt.name : a.timetable_id)}</td><td class="tabular">${V().formatDayShort(a.from_date)} – ${V().formatDayShort(a.to_date)}</td><td class="fw-semibold">${esc(S().getDriverName(a.driver_id))}</td><td>${global.UI.statusBadge(a.status)}</td></tr>`; }).join('')}
              ${coveredTrips.map(j => `<tr><td>${kindBadge('trip')} <a href="#/trip-sheets/detail/${j.id}">${esc(j.trip_number)}</a> ${esc(S().getTripTypeName(j.trip_type_id))}</td><td class="tabular">${V().formatDayShort(j.date)}</td><td class="fw-semibold">${j.driver_id && j.driver_id !== l.driver_id ? esc(S().getDriverName(j.driver_id)) : '<span class="text-danger">Not covered</span>'}</td><td>${global.UI.statusBadge(j.status)}</td></tr>`).join('')}
              ${coveredOnCall.map(o => `<tr><td>${kindBadge('oncall')} ${esc(o.shift)} on-call</td><td class="tabular">${V().formatDayShort(o.date)}</td><td class="fw-semibold">${o.driver_id ? esc(S().getDriverName(o.driver_id)) : '<span class="text-danger">Not covered</span>'}</td><td>${global.UI.statusBadge(o.status)}</td></tr>`).join('')}
              ${!covers.length && !coveredTrips.length && !coveredOnCall.length ? `<tr><td colspan="4">${global.UI.emptyState('No cover recorded yet.')}</td></tr>` : ''}
            </tbody></table></div>
        </div>`;

      container.querySelector('#editDatesBtn')?.addEventListener('click', () => {
        const { modalEl, modal } = global.UI.showModal({
          title: 'Change leave dates',
          bodyHtml: `
            <p class="small text-muted">Use this when the driver comes back early or stays longer.</p>
            <div class="row g-2 mb-3">
              <div class="col-6"><label class="form-label fw-semibold" for="edFrom">From</label><input type="date" id="edFrom" class="form-control" value="${esc(l.from_date)}"></div>
              <div class="col-6"><label class="form-label fw-semibold" for="edTo">To</label><input type="date" id="edTo" class="form-control" value="${esc(l.to_date)}"></div>
            </div>
            <div class="form-check"><input class="form-check-input" type="checkbox" id="edGiveBack" checked><label class="form-check-label small" for="edGiveBack">Give back to ${esc(S().getDriverName(l.driver_id))} the duties outside the new dates that have not started</label></div>`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="edSave" class="btn btn-primary">Save dates</button>`
        });
        modalEl.querySelector('#edSave').addEventListener('click', () => {
          const nf = modalEl.querySelector('#edFrom').value;
          const nt = modalEl.querySelector('#edTo').value;
          if (!nf || !nt || nt < nf) { global.UI.toast('Enter a valid From and To date.', 'danger'); return; }
          const restored = O().releaseLeaveCovers(l, { newFrom: nf, newTo: nt, cancelled: false, giveBack: modalEl.querySelector('#edGiveBack').checked });
          S().update('driverLeaves', l.id, { from_date: nf, to_date: nt, total_days: S().daysBetween(nf, nt) + 1 });
          global.ActivityLogService.log('Leave & Cover', 'Update', `Changed leave dates for ${S().getDriverName(l.driver_id)}`, 'leave', l.id, [{ field: 'Dates', previous: `${l.from_date} to ${l.to_date}`, updated: `${nf} to ${nt}` }]);
          global.DailyTransportEngine.syncFutureRuns();
          modal.hide();
          global.UI.toast(`Leave dates saved.${restored ? ` ${restored} duty(ies) given back.` : ''} Staff runs follow the regular rota again outside the leave.`);
          global.AppUI.refreshTopbarBadges();
          render();
        });
      });

      container.querySelector('#cancelLvBtn')?.addEventListener('click', () => {
        const { modalEl, modal } = global.UI.showModal({
          title: 'Cancel leave',
          bodyHtml: `
            <p>Cancel this leave for ${esc(S().getDriverName(l.driver_id))}? Cover assignments made for it end, and the staff runs go back to the driver.</p>
            <label class="form-label fw-semibold" for="cnReason">Reason*</label>
            <textarea id="cnReason" class="form-control mb-2" rows="2" placeholder="e.g. Came back early"></textarea>
            <div class="form-check"><input class="form-check-input" type="checkbox" id="cnGiveBack" checked><label class="form-check-label small" for="cnGiveBack">Give back the trips and on-call slots that have not started</label></div>`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Keep leave</button><button id="cnSave" class="btn btn-danger">Cancel leave</button>`
        });
        modalEl.querySelector('#cnSave').addEventListener('click', () => {
          const reason = modalEl.querySelector('#cnReason').value.trim();
          if (!reason) { global.UI.toast('Enter a reason.', 'danger'); return; }
          S().update('driverLeaves', l.id, { status: 'Cancelled', cancel_reason: reason });
          const restored = O().releaseLeaveCovers(l, { cancelled: true, giveBack: modalEl.querySelector('#cnGiveBack').checked });
          global.ActivityLogService.log('Leave & Cover', 'Cancel', `Cancelled leave of ${S().getDriverName(l.driver_id)}: ${reason}`, 'leave', l.id, [{ field: 'Status', previous: 'Active', updated: 'Cancelled' }]);
          global.DailyTransportEngine.syncFutureRuns();
          modal.hide();
          global.UI.toast(`Leave cancelled. ${restored} trip/on-call duty(ies) given back; staff runs follow the regular rota again.`);
          global.AppUI.refreshTopbarBadges();
          render();
        });
      });
    }
    render();
  });

  global.LeaveHelpers = { coverStatus, kindBadge, licenceFor, affectedPreviewHtml };
})(window);
