(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const E = () => global.DailyTransportEngine;
  const esc = (v) => global.UI.esc(v);
  const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function driverTypes() { return (S().peekSettings().driver_types || []).map(t => t.name); }

  function openRestrictModal(drv, onDone) {
    if (drv.is_restricted) {
      global.UI.confirmDialog({
        title: 'Remove restriction', message: `Allow ${drv.full_name} to be assigned again?`, confirmLabel: 'Remove restriction', confirmClass: 'btn-success',
        onConfirm: () => {
          S().update('driverProfiles', drv.id, { is_restricted: false, restriction_reason: '' });
          global.ActivityLogService.log('Drivers', 'Update', `Removed restriction for ${drv.full_name}`, 'driver', drv.id, [{ field: 'Restricted', previous: 'Yes', updated: 'No' }]);
          global.UI.toast(`${drv.full_name} can be assigned again. His staff runs go back to him.`);
          onDone && onDone();
        }
      });
      return;
    }
    global.UI.confirmDialog({
      title: `Restrict ${drv.full_name}`,
      message: `He will not be offered for any duty until the restriction is removed. His staff runs show "Needs driver" and appear in Needs attention.`,
      confirmLabel: 'Restrict driver', confirmClass: 'btn-danger', requireReason: true, reasonLabel: 'Reason*', reasonPlaceholder: 'e.g. Waiting for medical clearance',
      onConfirm: reason => {
        S().update('driverProfiles', drv.id, { is_restricted: true, restriction_reason: reason });
        global.ActivityLogService.log('Drivers', 'Update', `Restricted ${drv.full_name}: ${reason}`, 'driver', drv.id, [{ field: 'Restricted', previous: 'No', updated: 'Yes' }]);
        global.UI.toast(`${drv.full_name} restricted.`);
        onDone && onDone();
      }
    });
  }

  function openPatternModal(drv, onDone) {
    const sites = S().getSites();
    const vehicles = S().peek('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status));
    const { modalEl, modal } = global.UI.showModal({
      title: `Work pattern · ${drv.full_name}`, size: 'modal-lg',
      bodyHtml: `
        <div class="row g-3">
          <div class="col-md-6"><label class="form-label fw-semibold" for="wpType">Driver type</label><select id="wpType" class="form-select">${driverTypes().map(t => `<option ${drv.driver_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            <div class="form-text">Part-time (production) drivers work in production when they are not driving. They are suggested for trips only after permanent and on-call drivers.</div></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="wpStart">Duty from</label><input type="time" id="wpStart" class="form-control" value="${esc(drv.duty_start || '07:00')}"></div>
          <div class="col-md-3"><label class="form-label fw-semibold" for="wpEnd">Duty to</label><input type="time" id="wpEnd" class="form-control" value="${esc(drv.duty_end || '16:00')}"></div>
          <div class="col-md-6"><label class="form-label fw-semibold">Weekly off</label><div class="d-flex flex-wrap gap-3">${[1, 2, 3, 4, 5, 6, 7].map(d => `<label class="form-check"><input type="checkbox" class="form-check-input wp-off" value="${d}" ${(drv.weekly_off_days || []).includes(d) ? 'checked' : ''}> ${WD[d]}</label>`).join('')}</div></div>
          <div class="col-md-6"><label class="form-label fw-semibold" for="wpSite">Base site</label><select id="wpSite" class="form-select"><option value="">—</option>${sites.map(s => `<option value="${s.id}" ${drv.base_site_id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
          <div class="col-12"><label class="form-label fw-semibold">Usual vehicles</label><div class="d-flex flex-wrap gap-3">${vehicles.map(v => `<label class="form-check"><input type="checkbox" class="form-check-input wp-veh" value="${v.id}" ${(drv.assigned_vehicle_ids || []).includes(v.id) ? 'checked' : ''}> ${esc(v.make + ' ' + v.model)}</label>`).join('')}</div><div class="form-text">Suggested first for these vehicles. He can still drive any vehicle his licence allows.</div></div>
        </div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="wpSave" class="btn btn-primary">Save</button>`
    });
    modalEl.querySelector('#wpSave').addEventListener('click', () => {
      const patch = {
        driver_type: modalEl.querySelector('#wpType').value, duty_start: modalEl.querySelector('#wpStart').value, duty_end: modalEl.querySelector('#wpEnd').value,
        weekly_off_days: [...modalEl.querySelectorAll('.wp-off:checked')].map(c => Number(c.value)), base_site_id: modalEl.querySelector('#wpSite').value || null,
        assigned_vehicle_ids: [...modalEl.querySelectorAll('.wp-veh:checked')].map(c => c.value)
      };
      if (!patch.duty_start || !patch.duty_end) { global.UI.toast('Enter the duty hours.', 'danger'); return; }
      S().update('driverProfiles', drv.id, patch);
      global.ActivityLogService.log('Drivers', 'Update', `Work pattern for ${drv.full_name}: ${patch.driver_type}, ${patch.duty_start}–${patch.duty_end}, off ${patch.weekly_off_days.map(d => WD[d]).join(', ') || 'none'}`, 'driver', drv.id, []);
      modal.hide();
      global.UI.toast('Work pattern saved. Duties on the new off days now need cover.');
      onDone && onDone();
    });
  }

  // ---------------- List ----------------
  global.Router.register('/drivers', ({ container }) => {
    let typeF = 'All';
    function render() {
      const ref = S().getRefDate();
      const list = S().getAllDriversWithUsers().filter(d => typeF === 'All' || d.driver_type === typeF);
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Drivers', subtitle: 'Drivers are added as users with the Driver role. Duty hours, weekly off and usual vehicles are set here.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Drivers' }],
          actionsHtml: `<select id="drvType" class="form-select form-select-sm" style="width:auto"><option value="All">All types</option>${driverTypes().map(t => `<option ${typeF === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><a href="#/users/add?role=Driver" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add driver</a>`
        })}
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Driver</th><th>Type</th><th>Licence</th><th>Duty hours</th><th>Weekly off</th><th>Now</th><th>Documents</th><th></th></tr></thead>
          <tbody>${list.map(d => {
            const st = O().getDriverStatusAt(d.id);
            const docs = S().peek('vehicleDocuments').filter(x => x.owner_type === 'Driver' && x.owner_id === d.id && x.is_current);
            const bad = docs.filter(x => S().getDocumentExpiryInfo(x).status !== 'Valid');
            return `<tr>
              <td><a href="#/drivers/detail/${d.id}" class="fw-semibold text-decoration-none">${esc(d.full_name)}</a><div class="small text-muted">${esc(d.employee_id)}${d.phone ? ` · ${esc(d.phone)}` : ''}</div></td>
              <td>${esc(d.driver_type)}</td>
              <td>${esc((d.licence_categories || []).join(', '))}<div class="small text-muted">to ${V().formatDateDisplay(d.licence_expiry_date)}</div></td>
              <td class="tabular">${esc(d.duty_start)}–${esc(d.duty_end)}</td>
              <td>${(d.weekly_off_days || []).map(x => WD[x]).join(', ') || '—'}</td>
              <td>${global.UI.liveStatus(st)}${d.is_restricted ? ' ' + global.UI.statusBadge('Restricted') : ''}</td>
              <td>${bad.length ? global.UI.toneBadge(`${bad.length} expiring`, bad.some(x => S().getDocumentExpiryInfo(x).daysLeft < 0) ? 'danger' : 'warning') : global.UI.toneBadge('All valid', 'success')}</td>
              <td class="text-end"><div class="btn-group btn-group-sm"><a href="#/drivers/trip-sheet/${d.id}?date=${ref}" class="btn btn-outline-secondary">Trip sheet</a><a href="#/drivers/detail/${d.id}" class="btn btn-outline-primary">Open</a></div></td>
            </tr>`;
          }).join('')}</tbody></table></div></div>`;
      container.querySelector('#drvType').addEventListener('change', e => { typeF = e.target.value; render(); });
    }
    render();
  });

  // ---------------- Detail ----------------
  global.Router.register('/drivers/detail/:id', ({ container, params, query }) => {
    let tab = (query && query.get('tab')) || 'duties';
    function render() {
      const d = S().getDriverWithUser(params.id);
      if (!d) { global.UI.toast('Driver not found.', 'danger'); global.Router.navigate('/drivers'); return; }
      const ref = S().getRefDate();
      const st = O().getDriverStatusAt(d.id);
      const part = S().isPartTime(d);
      let body = '';
      if (tab === 'duties') {
        const days = V().eachDate(ref, V().addDaysToDate(ref, 6));
        body = days.map(day => {
          const leave = S().hasDriverLeaveOnDate(d.id, day);
          const wo = S().isDriverWeeklyOff(d.id, day);
          const duties = O().getDriverDuties(d.id, day).filter(x => x.status !== 'Cancelled' && x.date === day);
          const oc = S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.date === day && o.status === 'Active');
          return `<div class="border-bottom py-2"><div class="d-flex justify-content-between"><strong>${V().formatDayShort(day)}</strong><span>${leave ? global.UI.toneBadge(`${leave.leave_type} leave`, 'warning') : (wo ? global.UI.toneBadge('Weekly off', 'secondary') : `<span class="small text-muted">Duty ${esc(d.duty_start)}–${esc(d.duty_end)}</span>`)} <a href="#/drivers/trip-sheet/${d.id}?date=${day}" class="small ms-2">Trip sheet</a></span></div>
            ${duties.map(x => `<div class="small"><span class="tabular">${V().minutesToTime(x.start)}–${V().minutesToTime(x.end)}</span> <a href="${x.kind === 'run' ? '#/daily-transport/detail/' + x.id : '#/trip-sheets/detail/' + x.id}">${esc(x.title)}</a> · ${esc(S().getVehicleLabel(x.vehicle_id))} ${global.UI.statusBadge(x.status)}</div>`).join('')}
            ${oc.map(o => `<div class="small">${global.UI.toneBadge(o.shift + ' on-call', 'warning')} with ${esc(S().getVehicleLabel(o.vehicle_id))}</div>`).join('')}
            ${!duties.length && !oc.length && !leave && !wo ? '<div class="small text-muted">No duties</div>' : ''}</div>`;
        }).join('');
      } else if (tab === 'hours') {
        const from = V().addDaysToDate(ref, -13);
        const sum = O().getDriverRangeSummary(d.id, from, ref);
        body = `<div class="row g-2 mb-3">
            <div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">Driving, last 14 days</div><div class="fs-5 fw-bold">${V().formatHours(sum.driving)}</div></div></div>
            ${part ? `<div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">Production</div><div class="fs-5 fw-bold text-purple">${V().formatHours(sum.production)}</div></div></div>` : `<div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">On duty, not driving</div><div class="fs-5 fw-bold">${V().formatHours(sum.available)}</div></div></div>`}
            <div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">Overtime driving</div><div class="fs-5 fw-bold text-warning-emphasis">${V().formatHours(sum.overtime)}</div></div></div>
            <div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">Breaks</div><div class="fs-5 fw-bold">${V().formatHours(sum.breaks)}</div></div></div>
            <div class="col-md-3"><div class="border rounded p-2"><div class="small text-muted">Runs and trips</div><div class="fs-5 fw-bold">${sum.trips}</div></div></div>
          </div>
          <div class="small text-muted mb-2">Worked out from the Start and Job Done taps and the duty hours (${esc(d.duty_start)}–${esc(d.duty_end)}). ${part ? 'Production hours are the duty hours minus driving.' : ''} Driving outside duty hours counts as overtime. Breaks count as neither work nor production.</div>
          <div class="table-responsive"><table class="table table-sm"><thead><tr><th>Date</th><th>Driving</th>${part ? '<th>Production</th>' : '<th>On duty, not driving</th>'}<th>Overtime</th><th>Breaks</th><th>Runs / trips</th><th></th></tr></thead><tbody>
          ${sum.days.slice().reverse().map(x => `<tr><td>${V().formatDayShort(x.date)}</td><td>${x.leave || x.weeklyOff ? '—' : V().formatHours(x.driving)}</td><td>${x.leave ? 'Leave' : (x.weeklyOff ? 'Weekly off' : V().formatHours(part ? x.production : x.available))}</td><td>${x.overtime ? V().formatHours(x.overtime) : '—'}</td><td>${x.breaks ? V().formatHours(x.breaks) : '—'}</td><td>${x.trips}</td><td>${x.date === ref ? '<span class="small text-muted">so far</span>' : ''}</td></tr>`).join('')}
          </tbody></table></div>`;
      } else if (tab === 'documents') {
        const docs = S().peek('vehicleDocuments').filter(x => x.owner_type === 'Driver' && x.owner_id === d.id && x.is_current);
        body = `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>Document</th><th>Number</th><th>Expiry</th><th>Status</th><th></th></tr></thead><tbody>
          ${docs.map(x => { const i = S().getDocumentExpiryInfo(x); return `<tr><td>${esc(x.document_type)}</td><td>${esc(x.document_number)}</td><td>${V().formatDateDisplay(x.expiry_date)}</td><td>${global.UI.statusBadge(i.status)}</td><td class="text-end"><a href="#/documents/renew/${x.id}" class="btn btn-sm btn-outline-primary">Renew</a></td></tr>`; }).join('')}
          </tbody></table></div><a href="#/documents/add?owner=Driver&id=${d.id}" class="btn btn-sm btn-outline-primary">Add document</a>`;
      } else if (tab === 'assignments') {
        const das = S().peek('driverAssignments').filter(a => a.driver_id === d.id);
        body = `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>Timetable</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th></tr></thead><tbody>
          ${das.map(a => `<tr><td>${esc(S().getById('timetables', a.timetable_id)?.name || a.timetable_id)}</td><td>${global.UI.statusBadge(a.assignment_type || 'Regular')}${a.covers_driver_id ? `<div class="small text-muted">for ${esc(S().getDriverName(a.covers_driver_id))}</div>` : ''}</td><td class="tabular">${V().formatDateDisplay(a.from_date)} – ${V().formatDateDisplay(a.to_date)}</td><td>${a.assignment_days_mode === 'Selected days' ? (a.weekdays || []).map(x => WD[x]).join(', ') : 'All timetable days'}</td><td>${global.UI.statusBadge(a.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="text-muted">No assignments.</td></tr>'}
          </tbody></table></div>`;
      } else if (tab === 'oncall') {
        const oc = S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.date >= V().addDaysToDate(ref, -14)).sort((a, b) => a.date.localeCompare(b.date));
        const co = S().peek('onCallCallouts').filter(c => c.driver_id === d.id);
        body = `<div class="fw-semibold mb-1">Call-outs</div>${co.length ? `<ul class="small">${co.map(c => `<li>${V().formatDayShort(c.date)} ${esc(c.time)}: ${esc(c.reason)}${c.job_id ? ` (<a href="#/trip-sheets/detail/${c.job_id}">trip</a>)` : ''}</li>`).join('')}</ul>` : '<div class="small text-muted mb-2">No call-outs.</div>'}
          <div class="fw-semibold mb-1">On-call slots</div><div class="small">${oc.map(o => `${V().formatDayShort(o.date)} ${esc(o.shift)} (${esc(S().getVehicleLabel(o.vehicle_id))})`).join(' · ') || '—'}</div>`;
      } else if (tab === 'leave') {
        const lv = S().peek('driverLeaves').filter(l => l.driver_id === d.id);
        body = `<ul class="list-unstyled">${lv.map(l => `<li class="border-bottom py-1"><a href="#/leave/detail/${l.id}">${esc(l.leave_type)} leave</a> ${V().formatDayShort(l.from_date)} – ${V().formatDayShort(l.to_date)} ${global.UI.statusBadge(l.status)}</li>`).join('') || '<li class="text-muted">No leave recorded.</li>'}</ul><a href="#/leave/add?driver=${d.id}" class="btn btn-sm btn-outline-primary">Add leave</a>`;
      }
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: d.full_name, subtitle: `${d.driver_type} · ${d.employee_id}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Drivers', hash: '#/drivers' }, { label: d.full_name }],
          actionsHtml: `
            <a href="#/drivers/trip-sheet/${d.id}?date=${ref}" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-text me-1"></i>Today's trip sheet</a>
            <button type="button" id="patternBtn" class="btn btn-outline-primary btn-sm">Work pattern</button>
            <a href="#/users/edit/${d.user_id}" class="btn btn-outline-primary btn-sm">Edit details</a>
            <a href="#/leave/add?driver=${d.id}" class="btn btn-outline-danger btn-sm">Add leave</a>
            <button type="button" id="restrictBtn" class="btn btn-outline-${d.is_restricted ? 'success' : 'dark'} btn-sm">${d.is_restricted ? 'Remove restriction' : 'Restrict'}</button>`
        })}
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Now (${S().getNowTime()})</div>${global.UI.liveStatus(st)}<div class="small mt-1">${esc(st.detail || '')}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Duty hours · weekly off</div><div class="fw-bold tabular">${esc(d.duty_start)}–${esc(d.duty_end)}</div><div class="small">Off: ${(d.weekly_off_days || []).map(x => WD[x]).join(', ') || '—'}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Licence</div><div class="fw-bold">${esc((d.licence_categories || []).join(', '))}</div><div class="small">${esc(d.licence_number)} · to ${V().formatDateDisplay(d.licence_expiry_date)}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Base · usual vehicles</div><div class="fw-bold">${esc(S().getLocationName(d.base_site_id))}</div><div class="small">${(d.assigned_vehicle_ids || []).map(v => esc(S().getVehicleLabel(v))).join(', ') || '—'}</div></div></div>
        </div>
        ${d.is_restricted ? `<div class="alert alert-danger py-2">Restricted: ${esc(d.restriction_reason)}</div>` : ''}
        <div class="enterprise-card">
          <ul class="nav nav-tabs px-3 pt-2">${[['duties', 'Next 7 days'], ['hours', 'Hours'], ['documents', 'Documents'], ['assignments', 'Assignments'], ['oncall', 'On-call'], ['leave', 'Leave']].map(([k, l]) => `<li class="nav-item"><button type="button" class="nav-link ${tab === k ? 'active fw-semibold' : ''}" data-tab="${k}">${l}</button></li>`).join('')}</ul>
          <div class="p-3">${body}</div>
        </div>`;
      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.getAttribute('data-tab'); render(); }));
      container.querySelector('#patternBtn').addEventListener('click', () => openPatternModal(d, render));
      container.querySelector('#restrictBtn').addEventListener('click', () => openRestrictModal(d, render));
    }
    render();
  });

  // ---------------- Driver's daily trip sheet (printable) ----------------
  global.Router.register('/drivers/trip-sheet/:id', ({ container, params, query }) => {
    const d = S().getDriverWithUser(params.id);
    if (!d) { global.Router.navigate('/drivers'); return; }
    const date = (query && query.get('date')) || S().getRefDate();
    const duties = O().getDriverDuties(d.id, date).filter(x => x.status !== 'Cancelled' && x.date === date);
    const company = S().peekSettings().company || {};
    const odo = S().peek('vehicleOdometerLogs').filter(o => o.date === date && (o.driver_id === d.id || duties.some(x => x.vehicle_id === o.vehicle_id)));
    const oc = S().peek('emergencyOnCallRosters').filter(o => o.driver_id === d.id && o.date === date && o.status === 'Active');
    const leave = S().hasDriverLeaveOnDate(d.id, date);
    const summary = O().getDriverDaySummary(d.id, date);
    const breaks = global.RequestService.breaksOn(d.id, date);
    const stopsOf = (x) => {
      if (x.kind === 'run') {
        const st = x.is_projected ? E().ttStops(x.timetable_id) : S().peek('dailyTransportRunStops').filter(s => s.run_id === x.id).sort((a, b) => a.sequence - b.sequence);
        return st.map(s => `${s.planned_time} ${S().getLocationName(s.location_id)}`).join(' → ');
      }
      const j = x.job;
      const pts = [...S().peek('jobPickupPoints').filter(p => p.job_id === j.id), ...S().peek('jobTasks').filter(t => t.job_id === j.id)].sort((a, b) => a.sequence - b.sequence);
      return [S().getLocationName(j.start_location_id), ...pts.map(p => `${S().getLocationName(p.location_id)}${p.description ? ' (' + p.description + ')' : ''}`), S().getLocationName(j.end_location_id)].join(' → ');
    };
    container.innerHTML = `
      ${global.UI.pageHeader({
        title: `Trip sheet · ${d.full_name}`, subtitle: V().formatDayLong(date),
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Drivers', hash: '#/drivers' }, { label: d.full_name, hash: `#/drivers/detail/${d.id}` }, { label: 'Trip sheet' }],
        actionsHtml: `<input type="date" id="tsDate" class="form-control form-control-sm" value="${esc(date)}"><button type="button" id="tsShare" class="btn btn-outline-secondary btn-sm"><i class="bi bi-clipboard me-1"></i>Copy as text</button><button type="button" id="tsPrint" class="btn btn-primary btn-sm"><i class="bi bi-printer me-1"></i>Print / PDF</button>`
      })}
      <div class="chart-sheet">
        <div class="d-flex justify-content-between flex-wrap gap-2 mb-3">
          <div><div class="small text-muted text-uppercase fw-semibold">${esc(company.name || '')} · Driver's daily trip sheet</div><h5 class="mb-0">${esc(d.full_name)} <span class="small text-muted">${esc(d.employee_id)}</span></h5><div class="small">${esc(d.driver_type)} · Licence ${esc((d.licence_categories || []).join(', '))} · Duty ${esc(d.duty_start)}–${esc(d.duty_end)}</div></div>
          <div class="text-end"><div class="fw-bold">${V().formatDayLong(date)}</div>${leave ? global.UI.toneBadge(`${leave.leave_type} leave`, 'warning') : ''}</div>
        </div>
        <table class="table table-bordered table-sm">
          <thead><tr><th style="width:95px">Time</th><th>Run / trip</th><th>Vehicle</th><th>Route and tasks</th><th style="width:110px">Actual</th><th style="width:120px">Remarks</th></tr></thead>
          <tbody>
            ${duties.length ? duties.map(x => `<tr><td class="tabular">${V().minutesToTime(x.start)}–${V().minutesToTime(x.end)}</td><td><strong>${esc(x.title)}</strong><div class="small text-muted">${esc(x.ref)}</div></td><td>${esc(S().getVehicleFullLabel(x.vehicle_id))}</td><td class="small">${esc(stopsOf(x))}</td><td class="tabular small">${x.actual_start ? esc(x.actual_start) + '–' + esc(x.actual_end || '…') : ''}</td><td></td></tr>`).join('') : '<tr><td colspan="6" class="text-muted">No runs or trips.</td></tr>'}
            ${oc.map(o => `<tr><td class="tabular">${esc(o.start_time)}–${esc(o.end_time)}</td><td colspan="5"><strong>${esc(o.shift)} on-call</strong> with ${esc(S().getVehicleFullLabel(o.vehicle_id))}</td></tr>`).join('')}
          </tbody>
        </table>
        <div class="mb-3">
          <div class="fw-semibold small">Breaks</div>
          ${breaks.length ? `<ul class="small mb-0">${breaks.map(b => `<li>${esc(b.break_type)} ${esc(String(b.started_at || '').slice(11, 16))}–${b.ended_at ? esc(String(b.ended_at).slice(11, 16)) : '…'} · ${esc(S().getLocationName(b.location_id))}${b.vehicle_id ? ` · ${esc(S().getVehicleLabel(b.vehicle_id))}` : ''}</li>`).join('')}</ul>` : '<div class="small text-muted">No breaks.</div>'}
        </div>
        <div class="row g-3">
          <div class="col-md-6"><table class="table table-sm table-bordered"><thead><tr><th>Vehicle</th><th>Start km</th><th>End km</th><th>Km</th></tr></thead><tbody>
            ${odo.length ? odo.map(o => `<tr><td>${esc(S().getVehicleLabel(o.vehicle_id))}</td><td class="tabular">${Number(o.start_km).toLocaleString()}</td><td class="tabular">${o.end_km != null ? Number(o.end_km).toLocaleString() : ''}</td><td class="tabular">${o.end_km != null ? (o.end_km - o.start_km) : ''}</td></tr>`).join('') : '<tr><td colspan="4" class="text-muted">No readings yet.</td></tr>'}
          </tbody></table></div>
          <div class="col-md-6 small">Driving: <strong>${V().formatHours(summary.driving)}</strong>${S().isPartTime(d) ? ` · Production: <strong>${V().formatHours(summary.production)}</strong>` : ''} · Breaks: <strong>${V().formatHours(summary.breaks)}</strong>${summary.overtime ? ` · Overtime: <strong>${V().formatHours(summary.overtime)}</strong>` : ''}<div class="text-muted">Breaks count as neither work nor production.</div></div>
        </div>
        <div class="row mt-2"><div class="col-4"><div class="sig-line">Driver</div></div><div class="col-4"><div class="sig-line">Checked by</div></div></div>
      </div>
      `;
    container.querySelector('#tsDate').addEventListener('change', e => global.Router.navigate(`/drivers/trip-sheet/${d.id}?date=${e.target.value}`));
    container.querySelector('#tsPrint').addEventListener('click', () => window.print());
    container.querySelector('#tsShare').addEventListener('click', () => {
      const lines = [
        `Trip sheet ${V().formatDayLong(date)}`,
        d.full_name,
        ...duties.map(x => `${V().minutesToTime(x.start)}–${V().minutesToTime(x.end)} ${x.title} (${S().getVehicleLabel(x.vehicle_id)})`),
        ...breaks.map(b => `Break ${b.break_type} ${String(b.started_at || '').slice(11, 16)}–${b.ended_at ? String(b.ended_at).slice(11, 16) : '…'} ${S().getLocationName(b.location_id)}`),
        ...oc.map(o => `${o.shift} on-call with ${S().getVehicleLabel(o.vehicle_id)}`)
      ];
      global.ExportService.copyText(lines.join('\n'));
    });
  });
})(window);
