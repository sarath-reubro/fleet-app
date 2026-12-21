(function (global) {
  'use strict';

  const RUN_TYPES = ['Morning', 'Evening', 'Other'];
  const ACTIVITIES = ['Start', 'Arrival', 'Pickup', 'Drop-off', 'Pickup & Drop-off', 'End'];
  const WEEKDAYS = [
    { id: 1, label: 'Mon' }, { id: 2, label: 'Tue' }, { id: 3, label: 'Wed' },
    { id: 4, label: 'Thu' }, { id: 5, label: 'Fri' }, { id: 6, label: 'Sat' }, { id: 7, label: 'Sun' }
  ];

  let tempStopSeq = 1;
  function makeTempStopId() {
    return `TTS-TMP-${Date.now()}-${tempStopSeq++}`;
  }

  function passengerLabel(t) {
    const n = global.StorageService.getAll('timetablePassengers').filter(p => p.timetable_id === t.id).length;
    if (n) return `${n} named`;
    if (t.expected_passengers === 0 || t.expected_passengers) return `${t.expected_passengers} expected`;
    return '—';
  }

  function getTimetableDriverCoverage(tt, focusDate) {
    const refDate = focusDate || global.StorageService.getRefDate();
    const planningDays = (global.StorageService.getDb().meta && global.StorageService.getDb().meta.planning_days) || 7;
    const daysRec = global.StorageService.getAll('timetableDays').find(d => d.timetable_id === tt.id);
    const opDays = daysRec ? daysRec.days : [];
    const veh = global.StorageService.getById('vehicles', tt.vehicle_id);
    const reqLic = veh ? veh.licence_category : null;

    const checkDates = [];
    const span = focusDate ? 1 : planningDays;
    for (let i = 0; i < span; i++) {
      const d = global.ValidationService.addDaysToDate(refDate, i);
      if (tt.valid_from && d < tt.valid_from) continue;
      if (tt.valid_to && d > tt.valid_to) continue;
      const wd = global.DailyTransportEngine.getIsoWeekday(d);
      if (opDays.includes(wd)) checkDates.push(d);
    }

    if (!checkDates.length) {
      const hasPub = global.StorageService.getAll('driverAssignments').some(da => da.timetable_id === tt.id && da.status === 'Published');
      return hasPub ? 'Assigned' : 'Driver Not Assigned';
    }

    let covered = 0;
    for (const d of checkDates) {
      const drvId = global.DailyTransportEngine.findPublishedDriverForTimetableDate(tt.id, d, reqLic);
      if (drvId) covered++;
    }
    if (covered === 0) return 'Driver Not Assigned';
    if (covered < checkDates.length) return 'Partially Assigned';
    return 'Assigned';
  }

  // SCREEN 23: Timetable List
  global.Router.register('/timetables', ({ container }) => {
    let state = { query: '', vehicle: 'All', runType: 'All', ttType: 'All', validOn: '', status: 'All', page: 1 };

    function renderList() {
      const timetables = global.StorageService.withNewestFirst(global.StorageService.getAll('timetables'));
      const vehicles = global.StorageService.getAll('vehicles');

      const filtered = timetables.filter(t => {
        if (state.vehicle !== 'All' && t.vehicle_id !== state.vehicle) return false;
        if (state.runType !== 'All' && t.run_type !== state.runType) return false;
        if (state.ttType !== 'All' && t.timetable_type !== state.ttType) return false;
        if (state.status !== 'All' && t.status !== state.status) return false;
        if (state.validOn) {
          if (t.valid_from && state.validOn < t.valid_from) return false;
          if (t.valid_to && state.validOn > t.valid_to) return false;
        }
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${t.code} ${t.name}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Timetables',
          subtitle: 'The fixed staff runs: vehicle, stops, times and which employee groups get on and off where. Drivers are set in Driver Assignment. Changes reach every run that has not started.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport' }, { label: 'Timetables' }],
          actionsHtml: `<a href="#/timetables/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add timetable</a>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="ttSearch" class="form-control form-control-sm" placeholder="Code or name" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle</label>
              <select id="ttVehF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${vehicles.map(v => `<option value="${v.id}" ${state.vehicle === v.id ? 'selected' : ''}>${global.UI.esc(v.make + ' ' + v.model)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Run type</label>
              <select id="ttRunF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${RUN_TYPES.map(r => `<option value="${r}" ${state.runType === r ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Type</label>
              <select id="ttTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Regular" ${state.ttType === 'Regular' ? 'selected' : ''}>Regular</option>
                <option value="Alternate" ${state.ttType === 'Alternate' ? 'selected' : ''}>Alternate</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Coverage date</label>
              <input type="date" id="ttDateF" class="form-control form-control-sm" value="${global.UI.esc(state.validOn)}">
            </div>
            <div class="col-md-1">
              <button type="button" id="ttReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name / Route</th>
                  <th>Vehicle</th>
                  <th>Passengers</th>
                  <th>Run / Type</th>
                  <th>Valid from &ndash; to</th>
                  <th>Driver</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(t => {
                  const rt = t.route_id ? global.StorageService.getById('routes', t.route_id) : null;
                  const covStatus = getTimetableDriverCoverage(t, state.validOn || null);
                  const needsWarn = covStatus !== 'Assigned';
                  return `
                    <tr>
                      <td><code>${global.UI.esc(t.code)}</code></td>
                      <td>
                        <a href="#/timetables/detail/${t.id}" class="fw-semibold text-decoration-none" style="white-space:normal">${global.UI.esc(t.name)}</a>
                        ${rt ? `<div class="small text-muted">Route: ${global.UI.esc(rt.name)}</div>` : ''}
                      </td>
                      <td style="min-width:110px">${global.UI.esc(global.StorageService.getVehicleLabel(t.vehicle_id))}</td>
                      <td>${passengerLabel(t)}</td>
                      <td>${global.UI.esc(t.run_type)}<div class="small text-muted">${global.UI.esc(t.timetable_type)}</div></td>
                      <td class="small">${global.ValidationService.formatDateDisplay(t.valid_from)} &ndash; ${t.valid_to ? global.ValidationService.formatDateDisplay(t.valid_to) : 'open'}</td>
                      <td>
                        <div>${needsWarn ? '<i class="bi bi-exclamation-triangle-fill text-warning me-1"></i>' : ''}${global.UI.statusBadge(covStatus)}</div>
                        <div class="small mt-1">
                          <a href="#/driver-assignments?timetableId=${t.id}" class="text-decoration-none">${covStatus === 'Driver Not Assigned' ? 'Assign driver &rsaquo;' : 'View assignment &rsaquo;'}</a>
                        </div>
                      </td>
                      <td>${global.UI.statusBadge(t.status)}</td>
                      <td>
                        <div class="r7-row-actions">
                          <a href="#/timetables/detail/${t.id}" class="btn btn-sm btn-outline-secondary">View</a>
                          <a href="#/timetables/edit/${t.id}" class="btn btn-sm btn-outline-primary">Edit</a>
                          <button type="button" class="btn btn-sm btn-outline-secondary clone-tt-btn" data-id="${t.id}">Clone</button>
                          <button type="button" class="btn btn-sm btn-outline-${t.status === 'Active' ? 'danger' : 'success'} toggle-tt-btn" data-id="${t.id}">
                            ${t.status === 'Active' ? 'Deactivate' : 'Activate'}
                          </button>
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

      container.querySelector('#ttSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#ttVehF').addEventListener('change', e => { state.vehicle = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#ttRunF').addEventListener('change', e => { state.runType = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#ttTypeF').addEventListener('change', e => { state.ttType = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#ttDateF').addEventListener('change', e => { state.validOn = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#ttReset').addEventListener('click', () => { state = { query: '', vehicle: 'All', runType: 'All', ttType: 'All', validOn: '', status: 'All', page: 1 }; renderList(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelectorAll('.clone-tt-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const orig = global.StorageService.getById('timetables', btn.getAttribute('data-id'));
          if (!orig) return;
          const allTts = global.StorageService.getAll('timetables');
          const code = `TT${String(allTts.length + 1).padStart(3, '0')}`;
          const cloned = global.StorageService.create('timetables', {
            ...orig,
            id: undefined,
            code,
            name: `${orig.name} (Copy)`,
            status: 'Inactive'
          }, 'TT');
          const days = global.StorageService.getAll('timetableDays').find(d => d.timetable_id === orig.id);
          global.StorageService.create('timetableDays', { timetable_id: cloned.id, days: days ? [...days.days] : [1, 2, 3, 4, 5] }, 'TD');
          const origStops = global.StorageService.getAll('timetableStops').filter(s => s.timetable_id === orig.id).sort((a, b) => a.sequence - b.sequence);
          const stopIdMap = {};
          origStops.forEach(s => {
            const newS = global.StorageService.create('timetableStops', {
              timetable_id: cloned.id,
              sequence: s.sequence,
              location_id: s.location_id,
              planned_time: s.planned_time,
              activity: s.activity,
              remarks: s.remarks || ''
            }, 'TTS');
            stopIdMap[s.id] = newS.id;
          });
          global.StorageService.getAll('timetablePassengers').filter(p => p.timetable_id === orig.id).forEach(p => {
            global.StorageService.create('timetablePassengers', {
              ...p,
              id: undefined,
              timetable_id: cloned.id,
              pickup_stop_id: p.pickup_stop_id ? (stopIdMap[p.pickup_stop_id] || null) : null,
              dropoff_stop_id: p.dropoff_stop_id ? (stopIdMap[p.dropoff_stop_id] || null) : null
            }, 'TP');
          });
          global.ActivityLogService.log('Timetables', 'Create', `Cloned timetable ${orig.code} to ${code}`, 'timetable', cloned.id, []);
          global.UI.toast(`Cloned to ${code} (Inactive).`);
          renderList();
        });
      });

      container.querySelectorAll('.toggle-tt-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const tt = global.StorageService.getById('timetables', btn.getAttribute('data-id'));
          if (!tt) return;
          const next = tt.status === 'Active' ? 'Inactive' : 'Active';
          global.UI.confirmDialog({
            title: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} timetable`,
            message: `${next === 'Inactive' ? 'Deactivate' : 'Activate'} ${tt.code} (${tt.name})?`,
            confirmLabel: next === 'Inactive' ? 'Deactivate' : 'Activate',
            confirmClass: next === 'Inactive' ? 'btn-danger' : 'btn-success',
            onConfirm: () => {
              global.StorageService.update('timetables', tt.id, { status: next });
              global.ActivityLogService.log('Timetables', next === 'Active' ? 'Activate' : 'Deactivate', `${next} timetable ${tt.code}`, 'timetable', tt.id, [{ field: 'Status', previous: tt.status, updated: next }]);
              global.NotificationService.notify('Timetable changed', `${tt.code} (${tt.name}) is now ${next}.`, 'timetable', tt.id);
              global.UI.toast(`Timetable ${tt.code} set to ${next}.`);
              global.AppUI.refreshTopbarBadges();
              renderList();
            }
          });
        });
      });
    }

    renderList();
  });

  // Timetable Detail Page
  global.Router.register('/timetables/detail/:id', ({ container, params }) => {
    const tt = global.StorageService.getById('timetables', params.id);
    if (!tt) {
      global.UI.toast('Timetable not found.', 'danger');
      global.Router.navigate('/timetables');
      return;
    }

    const rt = tt.route_id ? global.StorageService.getById('routes', tt.route_id) : null;
    const veh = global.StorageService.getById('vehicles', tt.vehicle_id);
    const daysRec = global.StorageService.getAll('timetableDays').find(d => d.timetable_id === tt.id);
    const opDays = (daysRec ? daysRec.days : []).map(d => WEEKDAYS.find(w => w.id === d)?.label).filter(Boolean).join(', ');
    const stops = global.StorageService.getAll('timetableStops').filter(s => s.timetable_id === tt.id).sort((a, b) => a.sequence - b.sequence);
    const timingInfo = global.ValidationService.computeOrderedStopTimings(stops);
    const paxList = global.DailyTransportEngine.expandTimetablePassengers(tt.id);
    const covStatus = getTimetableDriverCoverage(tt, null);

    container.innerHTML = `
      ${global.UI.pageHeader({
        title: `${tt.code} — ${tt.name}`,
        subtitle: `${rt ? 'Route: ' + rt.name + ' · ' : ''}${tt.run_type} · ${tt.timetable_type}`,
        breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport' }, { label: 'Timetables', hash: '#/timetables' }, { label: tt.code }],
        actionsHtml: `
          <a href="#/driver-assignments?timetableId=${tt.id}" class="btn btn-outline-secondary btn-sm">Driver assignments</a>
          <a href="#/timetables/edit/${tt.id}" class="btn btn-primary btn-sm">Edit timetable</a>
        `
      })}

      <div class="row g-3 mb-3">
        <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Primary Route</div><div class="fw-bold">${global.UI.esc(rt ? rt.name : '—')}</div></div></div>
        <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Vehicle</div><div class="fw-bold">${global.UI.esc(veh ? `${veh.registration_number} · ${veh.make} ${veh.model}` : '—')}</div></div></div>
        <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Operating Days</div><div class="fw-bold">${global.UI.esc(opDays || '—')}</div></div></div>
        <div class="col-md-3"><div class="enterprise-card p-3"><div class="small text-muted">Driver Coverage</div><div>${global.UI.statusBadge(covStatus)}</div></div></div>
      </div>

      <div class="enterprise-card p-3 mb-3">
        <h6 class="fw-bold mb-2">Stop Order &amp; Activities ${timingInfo.crossesMidnight ? '<span class="badge bg-info-subtle text-info ms-2">Overnight Schedule</span>' : ''}</h6>
        <div class="table-responsive">
          <table class="table table-enterprise table-sm mb-0">
            <thead><tr><th>Order</th><th>Location</th><th>Planned Time</th><th>Activity</th><th>Remarks</th></tr></thead>
            <tbody>
              ${stops.map((s, idx) => `
                <tr>
                  <td class="fw-semibold">${idx + 1}</td>
                  <td>${global.UI.esc(global.StorageService.getLocationName(s.location_id))}</td>
                  <td class="fw-semibold">${global.UI.esc(s.planned_time)}</td>
                  <td>${global.UI.statusBadge(s.activity)}</td>
                  <td class="text-muted small">${global.UI.esc(s.remarks || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="enterprise-card p-3">
        <h6 class="fw-bold mb-2">${paxList.length ? `Assigned Passengers (${paxList.length})` : `${tt.expected_passengers ?? 0} expected`}</h6>
        <div class="table-responsive">
          <table class="table table-enterprise table-sm mb-0">
            <thead><tr><th>Employee</th><th>Route</th><th>Pickup Location &amp; Time</th><th>Drop-off Location &amp; Time</th></tr></thead>
            <tbody>
              ${paxList.length ? paxList.map(p => {
                const u = global.StorageService.getById('users', p.user_id);
                const r = p.route_id ? global.StorageService.getById('routes', p.route_id) : null;
                return `
                  <tr>
                    <td class="fw-semibold">${u ? global.UI.esc(`${u.employee_id} · ${u.first_name} ${u.last_name}`) : p.user_id}</td>
                    <td>${global.UI.esc(r ? r.name : '—')}</td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(p.pickup_location_id))} <span class="badge bg-light text-dark border ms-1">${global.UI.esc(p.pickup_time)}</span></td>
                    <td>${global.UI.esc(global.StorageService.getLocationName(p.dropoff_location_id))} <span class="badge bg-light text-dark border ms-1">${global.UI.esc(p.dropoff_time)}</span></td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="4">${global.UI.emptyState('No passengers assigned to this timetable.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  });

  // SCREENS 24, 25, 25b: Integrated Timetable Builder
  function renderTimetableBuilder({ container, params }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('timetables', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Timetable not found.', 'danger');
      global.Router.navigate('/timetables');
      return;
    }

    const allTts = global.StorageService.getAll('timetables');
    const autoCode = `TT${String(allTts.length + 1).padStart(3, '0')}`;
    const eligibleVehicles = global.StorageService.getAll('vehicles').filter(v => global.StorageService.getVehicleEligibility(v.id).eligible || (existing && v.id === existing.vehicle_id));
    const regularTimetables = allTts.filter(t => t.timetable_type === 'Regular' && t.id !== (existing?.id || null));
    const activeLocations = global.StorageService.getAll('locations').filter(l => l.status === 'Active');
    const activeRoutes = global.StorageService.getAll('routes').filter(r => r.status === 'Active');
    const activeGroups = global.StorageService.getAll('employeeGroups').filter(g => g.status === 'Active');
    const activeEmployees = global.StorageService.getAll('users').filter(u => u.status === 'Active' && global.StorageService.roleCan(u.role, 'own_transport') && u.transport_required);

    function buildStopsFromRoute(routeId) {
      const rt = global.StorageService.getById('routes', routeId);
      if (!rt) return [];
      const intermediates = global.StorageService.getAll('routeStops')
        .filter(rs => rs.route_id === routeId)
        .sort((a, b) => a.sequence - b.sequence)
        .map(rs => rs.location_id);
      const locIds = [rt.start_location_id, ...intermediates, rt.end_location_id].filter(Boolean);
      return locIds.map((locId, idx) => ({
        id: makeTempStopId(),
        location_id: locId,
        planned_time: '',
        activity: idx === 0 ? 'Start' : (idx === locIds.length - 1 ? 'Drop-off' : 'Pickup'),
        remarks: ''
      }));
    }

    let step = 1;
    let tt = existing ? { ...existing } : {
      code: autoCode, name: '', route_id: activeRoutes[0]?.id || '', vehicle_id: eligibleVehicles[0]?.id || '', run_type: 'Morning',
      timetable_type: 'Regular', replaces_timetable_id: '', alternate_reason: '',
      valid_from: global.StorageService.getRefDate(), valid_to: '', status: 'Inactive', remarks: '', expected_passengers: ''
    };
    let operatingDays = isEdit
      ? (global.StorageService.getAll('timetableDays').find(d => d.timetable_id === existing.id)?.days || [1, 2, 3, 4, 5])
      : [1, 2, 3, 4, 5];

    let stops = isEdit
      ? global.StorageService.getAll('timetableStops').filter(s => s.timetable_id === existing.id).sort((a, b) => a.sequence - b.sequence).map(s => ({ ...s, id: s.id || makeTempStopId() }))
      : (tt.route_id ? buildStopsFromRoute(tt.route_id) : [
          { id: makeTempStopId(), location_id: activeLocations[0]?.id || '', planned_time: '05:10', activity: 'Start', remarks: '' },
          { id: makeTempStopId(), location_id: activeLocations[2]?.id || '', planned_time: '05:50', activity: 'Pickup', remarks: '' },
          { id: makeTempStopId(), location_id: activeLocations[1]?.id || '', planned_time: '06:35', activity: 'Drop-off', remarks: '' }
        ]);

    let passengers = isEdit
      ? global.StorageService.getAll('timetablePassengers').filter(p => p.timetable_id === existing.id).map(p => {
          const pStop = stops.find(s => Number(s.sequence) === Number(p.pickup_stop_seq)) || stops.find(s => s.id === p.pickup_stop_id);
          const dStop = stops.find(s => Number(s.sequence) === Number(p.dropoff_stop_seq)) || stops.find(s => s.id === p.dropoff_stop_id);
          return {
            ...p,
            pickup_stop_id: p.pickup_stop_id || (pStop ? pStop.id : null),
            dropoff_stop_id: p.dropoff_stop_id || (dStop ? dStop.id : null)
          };
        })
      : [];

    let validationReport = null;

    function syncPassengerSeqsFromIds() {
      passengers.forEach(p => {
        if (p.pickup_stop_id) {
          const idx = stops.findIndex(s => s.id === p.pickup_stop_id);
          if (idx !== -1) p.pickup_stop_seq = idx + 1;
        }
        if (p.dropoff_stop_id) {
          const idx = stops.findIndex(s => s.id === p.dropoff_stop_id);
          if (idx !== -1) p.dropoff_stop_seq = idx + 1;
        }
      });
    }

    function hasEnteredStopOrPaxData() {
      return stops.some(s => !!s.planned_time || !!s.remarks) || passengers.length > 0;
    }

    function runValidation() {
      syncPassengerSeqsFromIds();
      const errors = [];
      const veh = global.StorageService.getById('vehicles', tt.vehicle_id);
      const cap = veh ? veh.passenger_capacity : 0;

      if (!tt.name.trim()) errors.push('Timetable Name is required.');
      if (!tt.vehicle_id) errors.push('Vehicle is required.');
      if (!tt.valid_from) errors.push('Valid from date is required.');
      if (tt.valid_to && tt.valid_to < tt.valid_from) errors.push('Valid to date cannot precede Valid from date.');
      if (tt.timetable_type === 'Alternate' && (!tt.replaces_timetable_id || !tt.alternate_reason.trim() || !tt.valid_to)) {
        errors.push('Alternate timetables require Replaces timetable, Alternate reason, and Valid to date.');
      }
      if (!operatingDays.length) errors.push('At least one operating day must be selected.');
      if (stops.length < 2) errors.push('At least 2 stop activities (start & end) are required.');

      stops.forEach((s, idx) => {
        if (!s.location_id || !s.planned_time) {
          errors.push(`Activity #${idx + 1} requires location and planned time.`);
        }
      });

      const timingCheck = global.ValidationService.computeOrderedStopTimings(stops);
      if (!timingCheck.valid && stops.every(s => s.planned_time)) {
        errors.push(timingCheck.message);
      }

      // Expand passengers and check duplicates + pickup < drop-off
      const groupMembers = global.StorageService.getAll('employeeGroupMembers');
      const allUsers = global.StorageService.getAll('users');
      const seenUserIds = new Set();
      const expandedPax = [];

      passengers.forEach((p, idx) => {
        if (!p.route_id) errors.push(`Passenger row #${idx + 1}: Route is required.`);
        if (!p.pickup_stop_seq || !p.dropoff_stop_seq) errors.push(`Passenger row #${idx + 1}: Pickup and Drop-off activities are required.`);
        if (Number(p.pickup_stop_seq) >= Number(p.dropoff_stop_seq)) {
          errors.push(`Passenger row #${idx + 1}: Pickup activity (#${p.pickup_stop_seq}) must precede Drop-off activity (#${p.dropoff_stop_seq}).`);
        }
        if (p.pickup_stop_seq > stops.length || p.dropoff_stop_seq > stops.length) {
          errors.push(`Passenger row #${idx + 1}: Selected activity no longer exists.`);
        }

        if (p.target_type === 'Group') {
          if (!p.group_id) errors.push(`Passenger row #${idx + 1}: Select an Employee Group.`);
          else {
            const mems = groupMembers.filter(m => m.group_id === p.group_id);
            mems.forEach(m => {
              const u = allUsers.find(usr => usr.id === m.user_id && usr.status === 'Active');
              if (!u) return;
              if (seenUserIds.has(u.id)) {
                errors.push(`Duplicate passenger assignment detected for ${u.first_name} ${u.last_name} (${u.employee_id}).`);
              } else {
                seenUserIds.add(u.id);
                expandedPax.push({ user_id: u.id, pickup: Number(p.pickup_stop_seq), dropoff: Number(p.dropoff_stop_seq) });
              }
            });
          }
        } else {
          if (!p.user_id) errors.push(`Passenger row #${idx + 1}: Select an Employee.`);
          else {
            const u = allUsers.find(usr => usr.id === p.user_id);
            if (seenUserIds.has(p.user_id)) {
              errors.push(`Duplicate passenger assignment detected for ${u ? u.first_name + ' ' + u.last_name : p.user_id}.`);
            } else {
              seenUserIds.add(p.user_id);
              expandedPax.push({ user_id: p.user_id, pickup: Number(p.pickup_stop_seq), dropoff: Number(p.dropoff_stop_seq) });
            }
          }
        }
      });

      // Segment-by-segment onboard capacity check
      const segments = [];
      let maxOnboard = 0;
      for (let i = 1; i < stops.length; i++) {
        const onboard = expandedPax.filter(px => px.pickup <= i && px.dropoff > i).length;
        if (onboard > maxOnboard) maxOnboard = onboard;
        const fromName = global.StorageService.getLocationName(stops[i - 1].location_id);
        const toName = global.StorageService.getLocationName(stops[i].location_id);
        segments.push({ label: `${fromName} (${stops[i - 1].activity}) → ${toName} (${stops[i].activity})`, onboard });
      }
      if (expandedPax.length === 0) {
        const raw = tt.expected_passengers;
        const blank = raw === '' || raw === null || raw === undefined;
        const n = Number(raw);
        if (blank || !Number.isInteger(n) || n < 0) errors.push('Enter the expected passengers (a whole number, 0 or more).');
        else if (n > cap) errors.push(`Expected passengers (${n}) is more than this vehicle's ${cap} seats.`);
      } else if (maxOnboard > cap) {
        errors.push(`Maximum onboard (${maxOnboard}) exceeds vehicle capacity (${cap} seats).`);
      }

      // Vehicle schedule overlap check against other active timetables
      if (stops.length >= 2 && tt.vehicle_id && timingCheck.valid) {
        const myStart = timingCheck.items[0]._abs_minutes;
        const myEnd = timingCheck.items[timingCheck.items.length - 1]._abs_minutes;
        const otherActive = global.StorageService.getAll('timetables').filter(other =>
          other.id !== (existing?.id || null) &&
          other.status === 'Active' &&
          other.vehicle_id === tt.vehicle_id &&
          tt.replaces_timetable_id !== other.id
        );
        const allTtDays = global.StorageService.getAll('timetableDays');
        const allTtStops = global.StorageService.getAll('timetableStops');

        for (const other of otherActive) {
          const dateOverlap = (!tt.valid_to || !other.valid_from || tt.valid_to >= other.valid_from) &&
                              (!other.valid_to || !tt.valid_from || other.valid_to >= tt.valid_from);
          if (!dateOverlap) continue;
          const oDays = allTtDays.find(d => d.timetable_id === other.id)?.days || [];
          if (!operatingDays.some(d => oDays.includes(d))) continue;
          const oStops = allTtStops.filter(s => s.timetable_id === other.id).sort((a, b) => a.sequence - b.sequence);
          if (oStops.length < 2) continue;
          const oTiming = global.ValidationService.computeOrderedStopTimings(oStops);
          if (!oTiming.valid) continue;
          const oStart = oTiming.items[0]._abs_minutes;
          const oEnd = oTiming.items[oTiming.items.length - 1]._abs_minutes;
          if (global.ValidationService.timesOverlap(myStart, myEnd, oStart, oEnd)) {
            errors.push(`Vehicle schedule overlaps with active timetable ${other.code} (${other.name}, ${oStops[0].planned_time}–${oStops[oStops.length - 1].planned_time}).`);
          }
        }
      }

      validationReport = {
        ok: errors.length === 0,
        errors,
        assignedCount: expandedPax.length,
        capacity: cap,
        maxOnboard,
        segments,
        crossesMidnight: timingCheck.valid && timingCheck.crossesMidnight
      };
      return validationReport;
    }

    function commitSave(activateAfter) {
      const report = runValidation();
      if (activateAfter && !report.ok) {
        renderBuilder();
        global.UI.toast('Resolve validation errors before activating.', 'danger');
        return;
      }

      const payload = {
        ...tt,
        status: activateAfter ? 'Active' : tt.status,
        replaces_timetable_id: tt.timetable_type === 'Alternate' ? tt.replaces_timetable_id : null,
        alternate_reason: tt.timetable_type === 'Alternate' ? tt.alternate_reason : '',
        valid_to: tt.valid_to || null,
        expected_passengers: tt.expected_passengers === '' || tt.expected_passengers === null || tt.expected_passengers === undefined || Number.isNaN(Number(tt.expected_passengers)) ? null : Number(tt.expected_passengers)
      };

      let targetId;
      if (isEdit) {
        global.StorageService.update('timetables', existing.id, payload);
        targetId = existing.id;
        global.StorageService.setCollection('timetableDays', global.StorageService.getAll('timetableDays').filter(d => d.timetable_id !== targetId));
        global.StorageService.setCollection('timetableStops', global.StorageService.getAll('timetableStops').filter(s => s.timetable_id !== targetId));
        global.StorageService.setCollection('timetablePassengers', global.StorageService.getAll('timetablePassengers').filter(p => p.timetable_id !== targetId));
      } else {
        const created = global.StorageService.create('timetables', payload, 'TT');
        targetId = created.id;
      }

      global.StorageService.create('timetableDays', { timetable_id: targetId, days: [...operatingDays] }, 'TD');
      const savedStopIdMap = {};
      stops.forEach((s, idx) => {
        const savedStop = global.StorageService.create('timetableStops', {
          timetable_id: targetId,
          sequence: idx + 1,
          location_id: s.location_id,
          planned_time: s.planned_time,
          activity: s.activity,
          remarks: s.remarks || ''
        }, 'TTS');
        savedStopIdMap[s.id] = savedStop.id;
      });
      passengers.forEach(p => {
        global.StorageService.create('timetablePassengers', {
          timetable_id: targetId,
          route_id: p.route_id,
          target_type: p.target_type,
          group_id: p.target_type === 'Group' ? p.group_id : null,
          user_id: p.target_type === 'Individual' ? p.user_id : null,
          pickup_stop_seq: Number(p.pickup_stop_seq),
          dropoff_stop_seq: Number(p.dropoff_stop_seq),
          pickup_stop_id: p.pickup_stop_id ? (savedStopIdMap[p.pickup_stop_id] || null) : null,
          dropoff_stop_id: p.dropoff_stop_id ? (savedStopIdMap[p.dropoff_stop_id] || null) : null
        }, 'TP');
      });

      global.ActivityLogService.log('Timetables', isEdit ? 'Update' : 'Create', `${isEdit ? 'Updated' : 'Created'} timetable ${tt.code} (${payload.status})`, 'timetable', targetId, []);
      if (activateAfter) {
        global.NotificationService.notify('Timetable activated', `${tt.code} (${tt.name}) validated and activated.`, 'timetable', targetId);
      }
      global.AppUI.refreshTopbarBadges();
      global.UI.toast(`Timetable ${tt.code} ${activateAfter ? 'validated & activated' : 'saved'}.`);
      global.Router.navigate('/timetables');
    }

    function renderBuilder() {
      syncPassengerSeqsFromIds();
      const veh = global.StorageService.getById('vehicles', tt.vehicle_id);
      const vehInfo = veh ? `${veh.make} ${veh.model} (${veh.passenger_capacity} seats)` : 'Select vehicle';

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isEdit ? `Timetable builder — ${tt.code}` : 'Add timetable — details & builder',
          subtitle: `${tt.code} · ${tt.run_type} · ${vehInfo} (the driver is set in Driver Assignment)`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Daily Transport' }, { label: 'Timetables', hash: '#/timetables' }, { label: 'Builder' }],
          actionsHtml: `
            <div class="btn-group btn-group-sm">
              <button type="button" class="btn ${step === 1 ? 'btn-primary' : 'btn-outline-primary'}" id="navStep1">1. Timetable details</button>
              <button type="button" class="btn ${step === 2 ? 'btn-primary' : 'btn-outline-primary'}" id="navStep2">2. Stops &amp; passengers</button>
            </div>
          `
        })}

        ${step === 1 ? `
          <div class="enterprise-card p-4">
            <div class="row g-3">
              <div class="col-md-2">
                <label class="form-label fw-semibold">Code</label>
                <input type="text" class="form-control" value="${global.UI.esc(tt.code)}" readonly>
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold">Timetable Name*</label>
                <input type="text" id="ttNameInp" class="form-control" value="${global.UI.esc(tt.name)}" placeholder="e.g. ARES Morning Transport">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Route*</label>
                <select id="ttRouteInp" class="form-select">
                  <option value="">Select active route...</option>
                  ${activeRoutes.map(r => `<option value="${r.id}" ${tt.route_id === r.id ? 'selected' : ''}>${global.UI.esc(r.name)}</option>`).join('')}
                </select>
                <div class="form-text small">Populates initial journey stops. Multiple passenger routes still supported.</div>
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Vehicle*</label>
                <select id="ttVehInp" class="form-select">
                  ${eligibleVehicles.map(v => `<option value="${v.id}" ${tt.vehicle_id === v.id ? 'selected' : ''}>${global.UI.esc(v.registration_number + ' · ' + v.make + ' ' + v.model)} (${v.passenger_capacity} seats)</option>`).join('')}
                </select>
              </div>

              <div class="col-md-3">
                <label class="form-label fw-semibold">Run type*</label>
                <select id="ttRunTypeInp" class="form-select">
                  ${RUN_TYPES.map(r => `<option value="${r}" ${tt.run_type === r ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Timetable type*</label>
                <select id="ttTypeInp" class="form-select">
                  <option value="Regular" ${tt.timetable_type === 'Regular' ? 'selected' : ''}>Regular</option>
                  <option value="Alternate" ${tt.timetable_type === 'Alternate' ? 'selected' : ''}>Alternate</option>
                </select>
              </div>
              <div class="col-md-3 ${tt.timetable_type === 'Alternate' ? '' : 'd-none'}" id="altReplaceWrap">
                <label class="form-label fw-semibold">Replaces timetable* (alternate)</label>
                <select id="ttReplaceInp" class="form-select">
                  <option value="">Select regular timetable...</option>
                  ${regularTimetables.map(r => `<option value="${r.id}" ${tt.replaces_timetable_id === r.id ? 'selected' : ''}>${global.UI.esc(r.code + ' ' + r.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-3 ${tt.timetable_type === 'Alternate' ? '' : 'd-none'}" id="altReasonWrap">
                <label class="form-label fw-semibold">Alternate reason*</label>
                <input type="text" id="ttAltReasonInp" class="form-control" value="${global.UI.esc(tt.alternate_reason)}" placeholder="e.g. Temporary stop sequence">
              </div>
              <div class="col-md-2">
                <label class="form-label fw-semibold">Status</label>
                <input type="text" class="form-control" value="${global.UI.esc(tt.status)}" readonly>
              </div>

              <div class="col-md-3">
                <label class="form-label fw-semibold">Valid from*</label>
                <input type="date" id="ttFromInp" class="form-control" value="${global.UI.esc(tt.valid_from)}">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Valid to${tt.timetable_type === 'Alternate' ? '*' : ' (optional)'}</label>
                <input type="date" id="ttToInp" class="form-control" value="${global.UI.esc(tt.valid_to || '')}">
              </div>
              <div class="col-md-6">
                <label class="form-label fw-semibold">Remarks</label>
                <input type="text" id="ttRemarksInp" class="form-control" value="${global.UI.esc(tt.remarks)}">
              </div>

              <div class="col-12">
                <label class="form-label fw-semibold">Operating days*</label>
                <div class="d-flex flex-wrap gap-3">
                  ${WEEKDAYS.map(w => `
                    <div class="form-check">
                      <input class="form-check-input tt-day-chk" type="checkbox" value="${w.id}" id="ttd_${w.id}" ${operatingDays.includes(w.id) ? 'checked' : ''}>
                      <label class="form-check-label" for="ttd_${w.id}">${w.label}</label>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
              <a href="#/timetables" class="btn btn-outline-secondary">Cancel</a>
              <button type="button" id="nextToStep2Btn" class="btn btn-primary">Next: stops &amp; passengers &rsaquo;</button>
            </div>
          </div>
        ` : `
          <div class="enterprise-card p-4 mb-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <div>
                <h6 class="fw-bold mb-0">Stop Order &amp; Activities</h6>
                <div class="small text-muted">Multiple activities at the same location (e.g. Arrival then Pickup) are supported. Overnight schedules crossing midnight are handled automatically.</div>
              </div>
              <button type="button" id="addTtStopBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add stop</button>
            </div>
            <div class="table-responsive border rounded mb-4">
              <table class="table table-enterprise table-sm mb-0">
                <thead><tr><th>Order</th><th>Location*</th><th>Time*</th><th>Activity*</th><th>Remarks</th><th>Actions</th></tr></thead>
                <tbody>
                  ${stops.map((s, idx) => `
                    <tr>
                      <td class="fw-semibold">${idx + 1}</td>
                      <td>
                        <select class="form-select form-select-sm st-loc" data-idx="${idx}">
                          <option value="">Select...</option>
                          ${activeLocations.map(l => `<option value="${l.id}" ${s.location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
                        </select>
                      </td>
                      <td><input type="time" class="form-control form-control-sm st-time" data-idx="${idx}" value="${global.UI.esc(s.planned_time)}"></td>
                      <td>
                        <select class="form-select form-select-sm st-act" data-idx="${idx}">
                          ${ACTIVITIES.map(a => `<option value="${a}" ${s.activity === a ? 'selected' : ''}>${a}</option>`).join('')}
                        </select>
                      </td>
                      <td><input type="text" class="form-control form-control-sm st-rem" data-idx="${idx}" value="${global.UI.esc(s.remarks || '')}"></td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn btn-outline-secondary st-up" data-idx="${idx}" title="Move Up" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                          <button type="button" class="btn btn-outline-secondary st-dn" data-idx="${idx}" title="Move Down" ${idx === stops.length - 1 ? 'disabled' : ''}>&darr;</button>
                          <button type="button" class="btn btn-outline-primary st-add-act" data-idx="${idx}" title="Add Another Activity at this location">+ Activity</button>
                          <button type="button" class="btn btn-outline-danger st-rm" data-idx="${idx}" title="Remove">Remove</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>

            <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-2">
              <div>
                <h6 class="fw-bold mb-0">Passengers (optional)</h6>
                <div class="small text-muted">Groups and single employees are both optional. With no names, the expected number is checked against the seats.</div>
              </div>
              <div style="min-width:220px">
                <label class="form-label small fw-semibold mb-1" for="ttExpected">Expected passengers</label>
                <input type="number" min="0" step="1" id="ttExpected" class="form-control form-control-sm" value="${global.UI.esc(tt.expected_passengers ?? '')}">
                <div id="ttExpectedErr" class="text-danger small ${validationReport && validationReport.errors.some(e => /expected passengers/i.test(e)) ? '' : 'd-none'}">${validationReport ? global.UI.esc(validationReport.errors.find(e => /expected passengers/i.test(e)) || '') : ''}</div>
              </div>
              <button type="button" id="addTtPaxBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add assignment</button>
            </div>
            <div class="table-responsive border rounded mb-4">
              <table class="table table-enterprise table-sm mb-0">
                <thead><tr><th>Route*</th><th>Target*</th><th>Group / employee*</th><th>Pickup activity*</th><th>Drop-off activity*</th><th>Action</th></tr></thead>
                <tbody>
                  ${passengers.length ? passengers.map((p, idx) => `
                    <tr>
                      <td>
                        <select class="form-select form-select-sm px-rt" data-idx="${idx}">
                          <option value="">Select route...</option>
                          ${activeRoutes.map(r => `<option value="${r.id}" ${p.route_id === r.id ? 'selected' : ''}>${global.UI.esc(r.name)}</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        <select class="form-select form-select-sm px-tgt" data-idx="${idx}">
                          <option value="Group" ${p.target_type === 'Group' ? 'selected' : ''}>Group</option>
                          <option value="Individual" ${p.target_type === 'Individual' ? 'selected' : ''}>Individual</option>
                        </select>
                      </td>
                      <td>
                        ${p.target_type === 'Group' ? `
                          <select class="form-select form-select-sm px-grp" data-idx="${idx}">
                            <option value="">Select group...</option>
                            ${activeGroups.map(g => `<option value="${g.id}" ${p.group_id === g.id ? 'selected' : ''}>${global.UI.esc(g.name)}</option>`).join('')}
                          </select>
                        ` : `
                          <select class="form-select form-select-sm px-usr" data-idx="${idx}">
                            <option value="">Select employee...</option>
                            ${activeEmployees.map(u => `<option value="${u.id}" ${p.user_id === u.id ? 'selected' : ''}>${global.UI.esc(u.employee_id + ' · ' + u.first_name + ' ' + u.last_name)}</option>`).join('')}
                          </select>
                        `}
                      </td>
                      <td>
                        <select class="form-select form-select-sm px-pick" data-idx="${idx}">
                          ${stops.map((s, si) => `<option value="${si + 1}" ${Number(p.pickup_stop_seq) === si + 1 ? 'selected' : ''}>${si + 1} · ${global.UI.esc(global.StorageService.getLocationName(s.location_id))} — ${global.UI.esc(s.activity)} (${s.planned_time || 'TBD'})</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        <select class="form-select form-select-sm px-drop" data-idx="${idx}">
                          ${stops.map((s, si) => `<option value="${si + 1}" ${Number(p.dropoff_stop_seq) === si + 1 ? 'selected' : ''}>${si + 1} · ${global.UI.esc(global.StorageService.getLocationName(s.location_id))} — ${global.UI.esc(s.activity)} (${s.planned_time || 'TBD'})</option>`).join('')}
                        </select>
                      </td>
                      <td><button type="button" class="btn btn-sm btn-outline-danger px-rm" data-idx="${idx}">Remove</button></td>
                    </tr>
                  `).join('') : `<tr><td colspan="6" class="text-center text-muted py-3">No passenger assignments added yet.</td></tr>`}
                </tbody>
              </table>
            </div>

            ${validationReport ? `
              <div class="p-3 rounded border ${validationReport.ok ? 'bg-success-subtle border-success' : 'bg-danger-subtle border-danger'} mb-3 small">
                <div class="fw-bold mb-1">
                  Validation preview: Assigned ${validationReport.assignedCount} / Capacity ${validationReport.capacity} / Maximum onboard ${validationReport.maxOnboard}
                  ${validationReport.crossesMidnight ? '<span class="badge bg-info text-dark ms-2">Overnight Schedule</span>' : ''}
                </div>
                <div class="mb-2">${validationReport.segments.map(sg => `${global.UI.esc(sg.label)}: <strong>${sg.onboard} onboard</strong>`).join(' &bull; ')}</div>
                ${validationReport.ok
                  ? '<div class="text-success fw-semibold"><i class="bi bi-check-circle me-1"></i>No duplicates &bull; All activities valid &bull; Pickup precedes drop-off &bull; Capacity OK &bull; No vehicle overlap</div>'
                  : `<ul class="mb-0 text-danger">${validationReport.errors.map(e => `<li>${global.UI.esc(e)}</li>`).join('')}</ul>`}
              </div>
            ` : ''}

            <div class="d-flex flex-wrap justify-content-between gap-2 pt-3 border-top">
              <button type="button" id="backToStep1Btn" class="btn btn-outline-secondary">&lsaquo; Back</button>
              <div class="d-flex gap-2">
                <a href="#/timetables" class="btn btn-outline-secondary">Cancel</a>
                <button type="button" id="validateTtBtn" class="btn btn-outline-primary">Validate</button>
                <button type="button" id="saveDraftTtBtn" class="btn btn-secondary">Save</button>
                <button type="button" id="activateTtBtn" class="btn btn-success">Validate &amp; Activate</button>
              </div>
            </div>
          </div>
        `}
      `;

      const syncStep1 = () => {
        if (step !== 1) return;
        tt.name = container.querySelector('#ttNameInp').value;
        tt.vehicle_id = container.querySelector('#ttVehInp').value;
        tt.run_type = container.querySelector('#ttRunTypeInp').value;
        tt.timetable_type = container.querySelector('#ttTypeInp').value;
        tt.replaces_timetable_id = container.querySelector('#ttReplaceInp').value;
        tt.alternate_reason = container.querySelector('#ttAltReasonInp').value;
        tt.valid_from = container.querySelector('#ttFromInp').value;
        tt.valid_to = container.querySelector('#ttToInp').value;
        tt.remarks = container.querySelector('#ttRemarksInp').value;
        operatingDays = Array.from(container.querySelectorAll('.tt-day-chk:checked')).map(c => Number(c.value));
      };

      const syncStep2 = () => {
        if (step !== 2) return;
        container.querySelectorAll('.st-loc').forEach(el => { stops[Number(el.dataset.idx)].location_id = el.value; });
        container.querySelectorAll('.st-time').forEach(el => { stops[Number(el.dataset.idx)].planned_time = el.value; });
        container.querySelectorAll('.st-act').forEach(el => { stops[Number(el.dataset.idx)].activity = el.value; });
        container.querySelectorAll('.st-rem').forEach(el => { stops[Number(el.dataset.idx)].remarks = el.value; });

        container.querySelectorAll('.px-rt').forEach(el => { passengers[Number(el.dataset.idx)].route_id = el.value; });
        container.querySelectorAll('.px-tgt').forEach(el => { passengers[Number(el.dataset.idx)].target_type = el.value; });
        container.querySelectorAll('.px-grp').forEach(el => { passengers[Number(el.dataset.idx)].group_id = el.value; });
        container.querySelectorAll('.px-usr').forEach(el => { passengers[Number(el.dataset.idx)].user_id = el.value; });
        container.querySelectorAll('.px-pick').forEach(el => {
          const seq = Number(el.value);
          passengers[Number(el.dataset.idx)].pickup_stop_seq = seq;
          passengers[Number(el.dataset.idx)].pickup_stop_id = stops[seq - 1] ? stops[seq - 1].id : null;
        });
        container.querySelectorAll('.px-drop').forEach(el => {
          const seq = Number(el.value);
          passengers[Number(el.dataset.idx)].dropoff_stop_seq = seq;
          passengers[Number(el.dataset.idx)].dropoff_stop_id = stops[seq - 1] ? stops[seq - 1].id : null;
        });
        const expEl = container.querySelector('#ttExpected');
        if (expEl) {
          const raw = expEl.value.trim();
          tt.expected_passengers = raw === '' ? '' : Number(raw);
        }
      };

      container.querySelector('#navStep1').addEventListener('click', () => { syncStep2(); step = 1; renderBuilder(); });
      container.querySelector('#navStep2').addEventListener('click', () => { syncStep1(); step = 2; renderBuilder(); });

      if (step === 1) {
        container.querySelector('#ttRouteInp').addEventListener('change', (e) => {
          const newRouteId = e.target.value;
          const prevRouteId = tt.route_id;
          syncStep1();
          if (!newRouteId) {
            tt.route_id = '';
            return;
          }
          if (hasEnteredStopOrPaxData() && prevRouteId !== newRouteId) {
            global.UI.confirmDialog({
              title: 'Replace stop configuration?',
              message: 'Changing the Route will replace the existing stop timings, activities, and clear current passenger stop references. Continue?',
              confirmLabel: 'Replace Stops',
              confirmClass: 'btn-warning',
              onConfirm: () => {
                tt.route_id = newRouteId;
                stops = buildStopsFromRoute(newRouteId);
                passengers = [];
                validationReport = null;
                global.UI.toast('Stop order populated from selected route.');
                renderBuilder();
              }
            });
            // Revert dropdown visually until confirmed
            e.target.value = prevRouteId || '';
          } else {
            tt.route_id = newRouteId;
            stops = buildStopsFromRoute(newRouteId);
            validationReport = null;
            global.UI.toast('Stop order populated from selected route.');
          }
        });

        container.querySelector('#ttTypeInp').addEventListener('change', () => { syncStep1(); renderBuilder(); });
        container.querySelector('#nextToStep2Btn').addEventListener('click', () => { syncStep1(); step = 2; renderBuilder(); });
      } else {
        container.querySelector('#backToStep1Btn').addEventListener('click', () => { syncStep2(); step = 1; renderBuilder(); });
        container.querySelector('#addTtStopBtn').addEventListener('click', () => {
          syncStep2();
          stops.push({ id: makeTempStopId(), location_id: activeLocations[0]?.id || '', planned_time: '', activity: 'Pickup', remarks: '' });
          renderBuilder();
        });
        container.querySelectorAll('.st-up').forEach(b => b.addEventListener('click', () => {
          syncStep2();
          const i = Number(b.dataset.idx);
          if (i > 0) {
            [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]];
            syncPassengerSeqsFromIds();
            renderBuilder();
          }
        }));
        container.querySelectorAll('.st-dn').forEach(b => b.addEventListener('click', () => {
          syncStep2();
          const i = Number(b.dataset.idx);
          if (i < stops.length - 1) {
            [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]];
            syncPassengerSeqsFromIds();
            renderBuilder();
          }
        }));
        container.querySelectorAll('.st-add-act').forEach(b => b.addEventListener('click', () => {
          syncStep2();
          const i = Number(b.dataset.idx);
          const cur = stops[i];
          const nextAct = cur.activity === 'Arrival' ? 'Pickup' : (cur.activity === 'Drop-off' ? 'End' : 'Pickup');
          stops.splice(i + 1, 0, {
            id: makeTempStopId(),
            location_id: cur.location_id,
            planned_time: cur.planned_time || '',
            activity: nextAct,
            remarks: ''
          });
          syncPassengerSeqsFromIds();
          renderBuilder();
        }));
        container.querySelectorAll('.st-rm').forEach(b => b.addEventListener('click', () => {
          syncStep2();
          const idx = Number(b.dataset.idx);
          const targetStop = stops[idx];
          const seq = idx + 1;
          const usedByPax = passengers.some(p =>
            (p.pickup_stop_id && p.pickup_stop_id === targetStop.id) ||
            (p.dropoff_stop_id && p.dropoff_stop_id === targetStop.id) ||
            Number(p.pickup_stop_seq) === seq ||
            Number(p.dropoff_stop_seq) === seq
          );
          if (usedByPax) {
            global.UI.toast('Cannot remove this activity because it is referenced by a passenger assignment. Update or remove the passenger mapping first.', 'danger');
            return;
          }
          stops.splice(idx, 1);
          syncPassengerSeqsFromIds();
          renderBuilder();
        }));

        container.querySelector('#addTtPaxBtn').addEventListener('click', () => {
          syncStep2();
          const pickIdx = stops.findIndex(s => s.activity === 'Pickup' || s.activity === 'Pickup & Drop-off');
          const dropIdx = stops.findIndex(s => s.activity === 'Drop-off' || s.activity === 'End');
          const pSeq = pickIdx !== -1 ? pickIdx + 1 : 1;
          const dSeq = dropIdx !== -1 && dropIdx + 1 > pSeq ? dropIdx + 1 : Math.max(2, stops.length);
          passengers.push({
            route_id: tt.route_id || activeRoutes[0]?.id || '',
            target_type: 'Group',
            group_id: activeGroups[0]?.id || '',
            user_id: '',
            pickup_stop_seq: pSeq,
            dropoff_stop_seq: dSeq,
            pickup_stop_id: stops[pSeq - 1]?.id || null,
            dropoff_stop_id: stops[dSeq - 1]?.id || null
          });
          renderBuilder();
        });
        container.querySelectorAll('.px-tgt').forEach(s => s.addEventListener('change', () => { syncStep2(); renderBuilder(); }));
        container.querySelectorAll('.px-rm').forEach(b => b.addEventListener('click', () => {
          syncStep2();
          passengers.splice(Number(b.dataset.idx), 1);
          renderBuilder();
        }));

        container.querySelector('#validateTtBtn').addEventListener('click', () => { syncStep2(); runValidation(); renderBuilder(); });
        container.querySelector('#saveDraftTtBtn').addEventListener('click', () => { syncStep2(); commitSave(false); });
        container.querySelector('#activateTtBtn').addEventListener('click', () => { syncStep2(); commitSave(true); });
      }
    }

    renderBuilder();
  }

  global.Router.register('/timetables/add', renderTimetableBuilder);
  global.Router.register('/timetables/edit/:id', renderTimetableBuilder);
})(window);
