(function (global) {
  'use strict';

  const WEEKDAYS = [
    { id: 1, label: 'Mon' }, { id: 2, label: 'Tue' }, { id: 3, label: 'Wed' },
    { id: 4, label: 'Thu' }, { id: 5, label: 'Fri' }, { id: 6, label: 'Sat' }, { id: 7, label: 'Sun' }
  ];

  // SCREEN 26: Driver Assignment List
  global.Router.register('/driver-assignments', ({ container, query }) => {
    let state = { timetable: (query && query.get('timetableId')) || 'All', driverType: 'All', status: 'All', from: '', to: '', page: 1 };

    function renderList() {
      const assignments = global.StorageService.withNewestFirst(global.StorageService.getAll('driverAssignments'));
      const timetables = global.StorageService.getAll('timetables');

      const filtered = assignments.filter(a => {
        const drv = global.StorageService.getDriverWithUser(a.driver_id);
        if (state.timetable !== 'All' && a.timetable_id !== state.timetable) return false;
        if (state.status !== 'All' && a.status !== state.status) return false;
        if (state.driverType !== 'All' && (!drv || !drv.driver_type.includes(state.driverType))) return false;
        if (state.from && a.to_date < state.from) return false;
        if (state.to && a.from_date > state.to) return false;
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Driver Assignment',
          subtitle: 'The weekly rota: who drives each timetable. A cover assignment takes over for a few days (leave, rota changes) and the regular driver comes back by himself.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport' }, { label: 'Driver Assignment' }],
          actionsHtml: `<a href="#/driver-assignments/add${state.timetable !== 'All' ? '?timetableId=' + state.timetable : ''}" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add assignment</a>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Timetable</label>
              <select id="daTtF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${timetables.map(t => `<option value="${t.id}" ${state.timetable === t.id ? 'selected' : ''}>${global.UI.esc(t.code + ' ' + t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Driver type</label>
              <select id="daDrvTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Part-time" ${state.driverType === 'Part-time' ? 'selected' : ''}>Part-time (production)</option>
                <option value="Permanent" ${state.driverType === 'Permanent' ? 'selected' : ''}>Permanent</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">From</label>
              <input type="date" id="daFromF" class="form-control form-control-sm" value="${global.UI.esc(state.from)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">To</label>
              <input type="date" id="daToF" class="form-control form-control-sm" value="${global.UI.esc(state.to)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="daStatusF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Published" ${state.status === 'Published' ? 'selected' : ''}>Published</option>
                <option value="Draft" ${state.status === 'Draft' ? 'selected' : ''}>Draft</option>
                <option value="Cancelled" ${state.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="daReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Timetable</th>
                  <th>Vehicle</th>
                  <th>Driver</th>
                  <th>Regular / cover</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Days</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(a => {
                  const tt = timetables.find(t => t.id === a.timetable_id);
                  const drv = global.StorageService.getDriverWithUser(a.driver_id);
                  const daysLbl = a.assignment_days_mode === 'All timetable days' ? 'Timetable days' : (a.weekdays || []).map(w => WEEKDAYS.find(x => x.id === w)?.label).join(', ');
                  return `
                    <tr>
                      <td class="fw-semibold">${global.UI.esc(tt ? tt.code + ' ' + tt.name : a.timetable_id)}</td>
                      <td>${global.UI.esc(tt ? global.StorageService.getVehicleLabel(tt.vehicle_id) : '—')}</td>
                      <td>${global.UI.esc(drv ? drv.full_name : '—')}</td>
                      <td>${global.UI.statusBadge(a.assignment_type === 'Cover' ? 'Cover' : 'Regular')}${a.covers_driver_id ? `<div class="small text-muted">for ${global.UI.esc(global.StorageService.getDriverName(a.covers_driver_id))}</div>` : ''}</td>
                      <td>${global.ValidationService.formatDateDisplay(a.from_date)}</td>
                      <td>${global.ValidationService.formatDateDisplay(a.to_date)}</td>
                      <td class="small">${global.UI.esc(daysLbl)}</td>
                      <td>${global.UI.statusBadge(a.status)}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/driver-assignments/edit/${a.id}" class="btn btn-outline-primary">${a.status === 'Cancelled' ? 'View' : 'Edit'}</a>
                          ${a.status !== 'Cancelled' ? `<button type="button" class="btn btn-outline-danger cancel-da-btn" data-id="${a.id}">Cancel</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="9">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#daTtF').addEventListener('change', e => { state.timetable = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#daDrvTypeF').addEventListener('change', e => { state.driverType = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#daFromF').addEventListener('change', e => { state.from = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#daToF').addEventListener('change', e => { state.to = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#daStatusF').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#daReset').addEventListener('click', () => { state = { timetable: 'All', driverType: 'All', status: 'All', from: '', to: '', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelectorAll('.cancel-da-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const da = global.StorageService.getById('driverAssignments', btn.getAttribute('data-id'));
          if (!da) return;
          global.UI.confirmDialog({
            title: 'Cancel driver assignment',
            message: 'Cancel this assignment? Runs that have not started go back to the regular driver (for a cover) or show "Needs driver" (for a regular assignment). Finished runs are not changed.',
            confirmLabel: 'Cancel assignment',
            confirmClass: 'btn-danger',
            requireReason: true,
            onConfirm: reason => {
              global.StorageService.update('driverAssignments', da.id, { status: 'Cancelled', cancel_reason: reason });
              global.DailyTransportEngine.syncFutureRuns();

              global.ActivityLogService.log('Driver Assignment', 'Cancel', `Cancelled assignment ${da.id}: ${reason}`, 'driverAssignment', da.id, [{ field: 'Status', previous: da.status, updated: 'Cancelled' }]);
              global.AppUI.refreshTopbarBadges();
              global.UI.toast('Driver assignment cancelled.');
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // SCREEN 27: Add / Edit Driver Assignment
  function renderAssignmentForm({ container, params, query }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('driverAssignments', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Assignment not found.', 'danger');
      global.Router.navigate('/driver-assignments');
      return;
    }

    const activeTimetables = global.StorageService.getAll('timetables').filter(t => t.status === 'Active' || (existing && t.id === existing.timetable_id));
    const preTt = query && query.get('timetableId');
    let da = existing ? { ...existing } : {
      timetable_id: (preTt && activeTimetables.some(t => t.id === preTt)) ? preTt : (activeTimetables[0]?.id || ''),
      driver_id: '',
      from_date: global.StorageService.getRefDate(),
      to_date: '2026-12-31',
      assignment_days_mode: 'Selected days',
      weekdays: [1, 2, 3, 4, 5],
      status: 'Draft',
      assignment_type: (query && query.get('type')) === 'Cover' ? 'Cover' : 'Regular',
      remarks: ''
    };
    if (!da.assignment_type) da.assignment_type = 'Regular';
    let driverTypeFilter = 'All';

    function computeValidation() {
      const tt = global.StorageService.getById('timetables', da.timetable_id);
      const veh = tt ? global.StorageService.getById('vehicles', tt.vehicle_id) : null;
      const ttDays = tt ? (global.StorageService.getAll('timetableDays').find(d => d.timetable_id === tt.id)?.days || []) : [];
      const stops = tt ? global.StorageService.getAll('timetableStops').filter(s => s.timetable_id === tt.id).sort((a, b) => a.sequence - b.sequence) : [];

      const checks = [];
      let hardErrors = [];

      if (!tt) hardErrors.push('Select a timetable.');
      if (!da.driver_id) hardErrors.push('Select an eligible driver.');
      if (!da.from_date || !da.to_date || da.to_date < da.from_date) hardErrors.push('Valid From and To dates are required.');
      if (da.assignment_type === 'Cover' && !String(da.remarks || '').trim()) hardErrors.push('Enter a reason for the cover (for example: Joshy on leave).');

      const effDays = da.assignment_days_mode === 'All timetable days' ? ttDays : (da.weekdays || []);
      if (!effDays.length) hardErrors.push('Select at least one operating weekday.');

      // Operating dates in range & leave conflicts
      let totalOps = 0;
      let leaveConflicts = 0;
      if (da.from_date && da.to_date && da.to_date >= da.from_date && effDays.length) {
        const cur = new Date(da.from_date + 'T00:00:00');
        const end = new Date(da.to_date + 'T00:00:00');
        while (cur <= end) {
          const ds = global.ValidationService.toLocalDateStr(cur);
          const iso = global.DailyTransportEngine.getIsoWeekday(ds);
          if (effDays.includes(iso) && ttDays.includes(iso)) {
            totalOps++;
            if (da.driver_id && global.StorageService.hasDriverLeaveOnDate(da.driver_id, ds)) {
              leaveConflicts++;
            }
          }
          cur.setDate(cur.getDate() + 1);
        }
      }

      if (da.driver_id && veh) {
        const drv = global.StorageService.getDriverWithUser(da.driver_id);
        const elig = global.StorageService.getDriverEligibility(da.driver_id, veh.licence_category, null);
        if (!elig.eligible) {
          hardErrors.push(...elig.reasons);
        } else if (drv.licence_expiry_date && da.to_date && drv.licence_expiry_date < da.to_date) {
          hardErrors.push(`Driver licence expires (${drv.licence_expiry_date}) before assignment end date (${da.to_date}).`);
        } else {
          checks.push({ ok: true, text: `Driver holds ${veh.licence_category} category · licence valid beyond ${da.to_date} · not restricted` });
        }

        // 1. Duplicate timetable schedule check (only one active published driver assignment per timetable occurrence)
        let conflictingAssignmentId = null;
        const sameTtOthers = global.StorageService.getAll('driverAssignments').filter(o =>
          o.id !== (existing?.id || null) && o.status === 'Published' && o.timetable_id === da.timetable_id && (o.assignment_type || 'Regular') === (da.assignment_type || 'Regular')
        );
        for (const o of sameTtOthers) {
          if (da.to_date < o.from_date || da.from_date > o.to_date) continue;
          const oDays = o.assignment_days_mode === 'All timetable days' ? ttDays : (o.weekdays || []);
          const overlapDays = effDays.filter(d => ttDays.includes(d) && oDays.includes(d));
          if (overlapDays.length > 0) {
            conflictingAssignmentId = o.id;
            hardErrors.push(da.assignment_type === 'Cover'
              ? 'Another cover is already published for this timetable on some of these dates. Change that cover instead.'
              : 'This timetable already has a regular driver on some of these dates. To cover a few days, choose "Cover" as the type; to change the regular driver, end the existing assignment first.');
            break;
          }
        }

        // 2. Check overlapping published driver assignments for the SAME driver on other timetables
        const others = global.StorageService.getAll('driverAssignments').filter(o =>
          o.id !== (existing?.id || null) && o.status === 'Published' && o.driver_id === da.driver_id
        );
        const myTiming = stops.length >= 2 ? global.ValidationService.computeOrderedStopTimings(stops) : { valid: false, items: [] };
        const myStart = myTiming.valid ? myTiming.items[0]._abs_minutes : 0;
        const myEnd = myTiming.valid ? myTiming.items[myTiming.items.length - 1]._abs_minutes : 0;

        for (const o of others) {
          if (da.to_date < o.from_date || da.from_date > o.to_date) continue;
          const oTtDays = global.StorageService.getAll('timetableDays').find(d => d.timetable_id === o.timetable_id)?.days || [];
          const oDays = o.assignment_days_mode === 'All timetable days' ? oTtDays : (o.weekdays || []);
          if (!effDays.some(d => oDays.includes(d))) continue;
          const oStops = global.StorageService.getAll('timetableStops').filter(s => s.timetable_id === o.timetable_id).sort((a, b) => a.sequence - b.sequence);
          const oTiming = oStops.length >= 2 ? global.ValidationService.computeOrderedStopTimings(oStops) : { valid: false, items: [] };
          if (oTiming.valid) {
            const oStart = oTiming.items[0]._abs_minutes;
            const oEnd = oTiming.items[oTiming.items.length - 1]._abs_minutes;
            if (global.ValidationService.timesOverlap(myStart, myEnd, oStart, oEnd)) {
              hardErrors.push(`Driver already assigned to overlapping timetable ${o.timetable_id} (${o.id}).`);
            }
          }
        }

        // 3. Check overlapping operational trips (jobs) for this driver
        const driverJobs = global.StorageService.getAll('jobs').filter(j =>
          j.driver_id === da.driver_id && !['Cancelled', 'Completed'].includes(j.status) &&
          j.date >= da.from_date && j.date <= da.to_date
        );
        for (const jb of driverJobs) {
          const iso = global.DailyTransportEngine.getIsoWeekday(jb.date);
          if (!effDays.includes(iso) || !ttDays.includes(iso)) continue;
          const js = global.ValidationService.timeToMinutes((jb.planned_start || '').slice(11, 16));
          const je = global.ValidationService.timeToMinutes((jb.expected_end || '').slice(11, 16));
          if (js !== null && je !== null && global.ValidationService.timesOverlap(myStart, myEnd, js, je)) {
            hardErrors.push(`Driver has overlapping trip ${jb.trip_number || jb.job_number} on ${jb.date}.`);
          }
        }

        // 4. Emergency on-call roster check (warning)
        const onCallConflicts = global.StorageService.getAll('emergencyOnCallRosters').filter(o =>
          o.driver_id === da.driver_id && o.status === 'Active' && o.date >= da.from_date && o.date <= da.to_date
        );
        if (onCallConflicts.length > 0) {
          checks.push({ warn: true, text: `On-call notice: Driver is on Emergency On-call Roster on ${onCallConflicts.map(c => c.date).join(', ')}.` });
        }

        if (!hardErrors.length) {
          checks.push({ ok: true, text: 'No timetable duplicate or overlapping driver schedule conflicts' });
        }
        return { tt, veh, ttDays, stops, checks, hardErrors, totalOps, leaveConflicts, eligibleDays: Math.max(0, totalOps - leaveConflicts), conflictingAssignmentId };
      }

      if (leaveConflicts > 0) {
        checks.push({ warn: true, text: `Leave: ${leaveConflicts} operating day(s) overlap with active leave — duties on those dates will show Unassigned (not deleted).` });
      }

      return { tt, veh, ttDays, stops, checks, hardErrors, totalOps, leaveConflicts, eligibleDays: Math.max(0, totalOps - leaveConflicts), conflictingAssignmentId: null };
    }

    function renderForm() {
      const val = computeValidation();
      const vehLic = val.veh ? val.veh.licence_category : null;
      const eligibleDrivers = global.StorageService.getAllDriversWithUsers().filter(d => {
        if (driverTypeFilter !== 'All' && !d.driver_type.includes(driverTypeFilter)) return false;
        const elig = global.StorageService.getDriverEligibility(d.id, vehLic, null);
        return elig.eligible || (existing && existing.driver_id === d.id);
      });

      const timesSummary = val.stops.length >= 2 ? `${val.stops[0].planned_time}–${val.stops[val.stops.length - 1].planned_time}` : '—';
      const ttDaysLabel = val.ttDays.map(id => WEEKDAYS.find(w => w.id === id)?.label).join(', ');
      const readOnly = da.status === 'Cancelled';

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isEdit ? 'Edit driver assignment' : 'Add driver assignment',
          subtitle: 'Checks licence, expiry, restriction, leave, weekly off and clashes with other runs and trips before publishing.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Driver assignments', hash: '#/driver-assignments' }, { label: isEdit ? 'Edit' : 'Add' }]
        })}

        <div class="enterprise-card p-4">
          <div class="row g-3 mb-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold">Timetable*</label>
              <select id="daTtSel" class="form-select" ${readOnly ? 'disabled' : ''}>
                ${activeTimetables.map(t => `<option value="${t.id}" ${da.timetable_id === t.id ? 'selected' : ''}>${global.UI.esc(t.code + ' ' + t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Vehicle / run / times</label>
              <input type="text" class="form-control" value="${global.UI.esc((val.veh ? val.veh.make + ' ' + val.veh.model : '—') + ' · ' + (val.tt?.run_type || '—') + ' · ' + timesSummary)}" readonly>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold" for="daType">Type*</label>
              <select id="daType" class="form-select" ${readOnly ? 'disabled' : ''}>
                <option value="Regular" ${da.assignment_type !== 'Cover' ? 'selected' : ''}>Regular rota</option>
                <option value="Cover" ${da.assignment_type === 'Cover' ? 'selected' : ''}>Cover (a few days)</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Eligible driver*</label>
              <select id="daDrvSel" class="form-select" ${readOnly ? 'disabled' : ''}>
                <option value="">Select driver...</option>
                ${eligibleDrivers.map(d => `<option value="${d.id}" ${da.driver_id === d.id ? 'selected' : ''}>${global.UI.esc(d.full_name)} (${global.UI.esc(d.driver_type)}, ${global.UI.esc(d.duty_start)}–${global.UI.esc(d.duty_end)})</option>`).join('')}
              </select>
            </div>

            <div class="col-md-3">
              <label class="form-label fw-semibold">From date*</label>
              <input type="date" id="daFrom" class="form-control" value="${global.UI.esc(da.from_date)}" ${readOnly ? 'disabled' : ''}>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">To date*</label>
              <input type="date" id="daTo" class="form-control" value="${global.UI.esc(da.to_date)}" ${readOnly ? 'disabled' : ''}>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Assignment days*</label>
              <select id="daDaysMode" class="form-select" ${readOnly ? 'disabled' : ''}>
                <option value="Selected days" ${da.assignment_days_mode === 'Selected days' ? 'selected' : ''}>Selected days</option>
                <option value="All timetable days" ${da.assignment_days_mode === 'All timetable days' ? 'selected' : ''}>All timetable days</option>
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Timetable operating days</label>
              <input type="text" class="form-control" value="${global.UI.esc(ttDaysLabel || '—')}" readonly>
            </div>

            ${da.assignment_days_mode === 'Selected days' ? `
              <div class="col-12">
                <label class="form-label fw-semibold">Weekdays*</label>
                <div class="d-flex flex-wrap gap-3">
                  ${WEEKDAYS.map(w => `
                    <div class="form-check">
                      <input class="form-check-input da-wd-chk" type="checkbox" value="${w.id}" id="dawd_${w.id}" ${(da.weekdays || []).includes(w.id) ? 'checked' : ''} ${readOnly ? 'disabled' : ''}>
                      <label class="form-check-label" for="dawd_${w.id}">${w.label}</label>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <div class="col-12">
              <label class="form-label fw-semibold">${da.assignment_type === 'Cover' ? 'Reason for the cover*' : 'Remarks'}</label>
              <input type="text" id="daRemarks" class="form-control" value="${global.UI.esc(da.remarks || '')}" ${readOnly ? 'disabled' : ''}>
            </div>
          </div>

          <div class="p-3 border rounded bg-light-subtle small mb-3">
            <div class="fw-bold mb-2">Validation preview &mdash; ${val.totalOps} operating days &bull; ${val.leaveConflicts} leave conflict(s) &bull; ${val.eligibleDays} eligible date(s)</div>
            ${val.hardErrors.map(e => `<div class="text-danger"><i class="bi bi-x-circle me-1"></i>${global.UI.esc(e)}</div>`).join('')}
            ${val.conflictingAssignmentId ? `<div class="mt-2"><a href="#/driver-assignments/edit/${val.conflictingAssignmentId}" class="btn btn-sm btn-outline-warning">Modify / Reassign Existing Assignment (${val.conflictingAssignmentId})</a></div>` : ''}
            ${val.checks.map(c => `<div class="${c.warn ? 'text-warning-emphasis' : 'text-success'}"><i class="bi ${c.warn ? 'bi-exclamation-triangle' : 'bi-check-circle'} me-1"></i>${global.UI.esc(c.text)}</div>`).join('')}
          </div>

          <div class="d-flex justify-content-end gap-2 pt-3 border-top">
            <a href="#/driver-assignments" class="btn btn-outline-secondary">Cancel</a>
            ${!readOnly ? `
              <button type="button" id="daSaveDraftBtn" class="btn btn-outline-primary">Save draft</button>
              <button type="button" id="daPublishBtn" class="btn btn-success">Publish</button>
            ` : ''}
          </div>
        </div>
      `;

      const sync = () => {
        da.timetable_id = container.querySelector('#daTtSel').value;
        da.driver_id = container.querySelector('#daDrvSel').value;
        da.from_date = container.querySelector('#daFrom').value;
        da.to_date = container.querySelector('#daTo').value;
        da.assignment_days_mode = container.querySelector('#daDaysMode').value;
        da.remarks = container.querySelector('#daRemarks').value;
        da.assignment_type = container.querySelector('#daType')?.value || da.assignment_type;
        if (da.assignment_days_mode === 'Selected days') {
          da.weekdays = Array.from(container.querySelectorAll('.da-wd-chk:checked')).map(c => Number(c.value));
        }
      };

      ['#daTtSel', '#daDrvSel', '#daFrom', '#daTo', '#daDaysMode', '#daType'].forEach(sel => {
        container.querySelector(sel)?.addEventListener('change', () => { sync(); renderForm(); });
      });

      container.querySelectorAll('.da-wd-chk').forEach(c => c.addEventListener('change', () => { sync(); renderForm(); }));

      function saveAssignment(targetStatus) {
        sync();
        const v = computeValidation();
        if (targetStatus === 'Published' && v.hardErrors.length) {
          global.UI.toast(v.hardErrors[0], 'danger');
          return;
        }
        const payload = { ...da, status: targetStatus };
        let savedId;
        if (isEdit) {
          global.StorageService.update('driverAssignments', existing.id, payload);
          savedId = existing.id;
        } else {
          const created = global.StorageService.create('driverAssignments', payload, 'DA');
          savedId = created.id;
        }

        if (targetStatus === 'Published') {
          global.DailyTransportEngine.syncFutureRuns();
          const drvName = global.StorageService.getDriverWithUser(payload.driver_id)?.full_name || '';
          global.NotificationService.notify('Driver assignment published', `${drvName} assigned to ${v.tt?.name || ''} (${payload.from_date} to ${payload.to_date}).`, 'driverAssignment', savedId);
          global.OpsService.notifyEvent('cover_assigned', { driver_id: payload.driver_id }, `${payload.assignment_type === 'Cover' ? 'Cover' : 'Rota'}: ${v.tt?.name || ''}`, `You drive ${v.tt?.name || 'this run'} from ${payload.from_date} to ${payload.to_date}.`);
        }

        global.ActivityLogService.log('Driver Assignment', isEdit ? 'Update' : 'Create', `${targetStatus} assignment for ${v.tt?.code || ''}`, 'driverAssignment', savedId, []);
        global.AppUI.refreshTopbarBadges();
        global.UI.toast(`Driver assignment ${targetStatus.toLowerCase()}.`);
        global.Router.navigate('/driver-assignments');
      }

      container.querySelector('#daSaveDraftBtn')?.addEventListener('click', () => saveAssignment('Draft'));
      container.querySelector('#daPublishBtn')?.addEventListener('click', () => saveAssignment('Published'));
    }

    renderForm();
  }

  global.Router.register('/driver-assignments/add', renderAssignmentForm);
  global.Router.register('/driver-assignments/edit/:id', renderAssignmentForm);
})(window);
