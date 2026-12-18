(function (global) {
  'use strict';

  const PRIORITIES = ['Fixed', 'Flexible', 'Emergency']; // v1.1 (spec 4): Normal is gone
  const DEST_ACTIONS = ['Complete at Destination', 'Wait at Destination', 'Return to Base'];
  const matOptions = () => global.StorageService.peekSettings().materials || ['Other'];
  const unitOptions = () => global.StorageService.peekSettings().units || ['Pieces'];
  const tmin = (t) => global.ValidationService.timeToMinutes(t);
  // Minutes window of a trip relative to its start date
  function tripWindow(startDt, endDt) {
    const date = (startDt || '').slice(0, 10);
    const s = tmin((startDt || '').slice(11, 16));
    let e = tmin((endDt || '').slice(11, 16));
    if (s === null || e === null) return { date, start: null, end: null };
    e += global.StorageService.daysBetween(date, (endDt || '').slice(0, 10) || date) * 1440;
    if (e <= s) e += 1440;
    return { date, start: s, end: e };
  }
  function nextTripNumber() {
    let max = 1000;
    global.StorageService.peek('jobs').forEach(j => { const m = String(j.trip_number || '').match(/^TRP-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `TRP-${max + 1}`;
  }
  const STOP_ACTIVITIES_PAX = ['Start', 'Arrival', 'Pickup', 'Drop-off', 'Pickup & Drop-off', 'End'];
  const STOP_ACTIVITIES_GOODS = ['Start', 'Arrival', 'Collection', 'Delivery', 'Task', 'End'];
  const WEEKDAYS = [
    { id: 1, label: 'Mon' }, { id: 2, label: 'Tue' }, { id: 3, label: 'Wed' },
    { id: 4, label: 'Thu' }, { id: 5, label: 'Fri' }, { id: 6, label: 'Sat' }, { id: 7, label: 'Sun' }
  ];

  function getVehiclePlaceholderSvg(vClass) {
    const color = vClass === 'Goods' ? '#0ea5e9' : '#1d4ed8';
    return `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='72' viewBox='0 0 120 72'><rect width='120' height='72' rx='8' fill='%23f1f5f9'/><rect x='18' y='24' width='84' height='26' rx='6' fill='${encodeURIComponent(color)}' opacity='0.18' stroke='${encodeURIComponent(color)}' stroke-width='2'/><circle cx='36' cy='52' r='7' fill='%23334155'/><circle cx='84' cy='52' r='7' fill='%23334155'/></svg>`;
  }

  function findTripConflicts(vehicleId, driverId, startDt, endDt, excludeJobId = null) {
    if (!startDt || !endDt) return [];
    const w = tripWindow(startDt, endDt);
    if (w.start === null) return [];
    return global.OpsService.findConflicts({ vehicleId, driverId, date: w.date, start: w.start, end: w.end, excludeIds: excludeJobId ? [excludeJobId] : [] })
      .map(c => ({ type: c.kind === 'run' ? 'run' : 'job', id: c.id, ref: c.kind === 'run' ? `${c.title} (${c.window})` : c.ref, resource: c.resource, is_projected: c.is_projected, date: c.date, title: c.title, driver_id: c.driver_id }));
  }

  function evaluateVehicleForTrip(v, startDt, endDt, vClassFilter, paxCount, totalWeightKg, excludeJobId) {
    const elig = global.StorageService.getVehicleEligibility(v.id);
    const reasons = [...elig.reasons];
    const vClass = v.vehicle_class || 'Passenger';
    if (vClassFilter && vClassFilter !== 'All' && vClass !== vClassFilter) {
      reasons.push(`Class mismatch (${vClass})`);
    }
    if (vClassFilter === 'Passenger' && paxCount > 0 && v.passenger_capacity < paxCount) {
      reasons.push(`Insufficient seating capacity (${v.passenger_capacity} < ${paxCount} pax)`);
    }
    if (vClassFilter === 'Goods' && totalWeightKg > 0 && v.load_capacity_kg && v.load_capacity_kg < totalWeightKg) {
      reasons.push(`Overloaded (${totalWeightKg} kg > ${v.load_capacity_kg} kg)`);
    }
    const conflicts = (startDt && endDt) ? findTripConflicts(v.id, null, startDt, endDt, excludeJobId) : [];
    conflicts.forEach(c => reasons.push(`Booked on ${c.ref}`));

    // Expected available time if booked
    let expectedAvail = 'Available now';
    if (conflicts.length) {
      expectedAvail = 'Conflict in selected window';
    } else if (!elig.eligible) {
      expectedAvail = elig.reasons[0] || 'Unavailable';
    }

    return {
      vehicle: v,
      available: reasons.length === 0,
      reasons,
      expectedAvail,
      hasConflicts: conflicts.length > 0,
      conflicts
    };
  }

  function evaluateDriverForTrip(d, reqLic, dateStr, startDt, endDt, excludeJobId) {
    const w = tripWindow(startDt, endDt);
    const sug = global.OpsService.suggestDrivers({ date: dateStr, start: w.start, end: w.end, licence: reqLic, excludeIds: excludeJobId ? [excludeJobId] : [] }).find(x => x.driver.id === d.id);
    if (!sug) return { driver: d, available: false, reasons: ['Not active'], tags: [], conflicts: [] };
    return { driver: d, available: sug.ok, reasons: sug.reasons, tags: sug.tags, needsRelease: sug.needsRelease, conflicts: [] };
  }

  function openReassignTripModal(job, onDone) {
    const startDt = job.planned_start;
    const endDt = job.expected_end;
    const dateStr = job.date || (startDt || '').slice(0, 10);
    const vClass = job.vehicle_class || 'Passenger';
    const vehs = global.StorageService.getAll('vehicles').map(v =>
      evaluateVehicleForTrip(v, startDt, endDt, vClass, job.passenger_count || 0, job.total_weight_kg || 0, job.id)
    );
    const selectedVeh = global.StorageService.getById('vehicles', job.vehicle_id);
    const reqLic = selectedVeh ? selectedVeh.licence_category : null;
    const rw = tripWindow(startDt, endDt);
    const drvs = global.OpsService.suggestDrivers({ date: dateStr, start: rw.start, end: rw.end, licence: reqLic, vehicleId: job.vehicle_id, excludeIds: [job.id] })
      .map(sg => ({ driver: sg.driver, available: sg.ok, reasons: sg.reasons, tags: sg.tags, needsRelease: sg.needsRelease }));

    const { modalEl, modal } = global.UI.showModal({
      title: `Reassign Trip — ${job.trip_number || job.job_number}`,
      bodyHtml: `
        <div class="mb-3">
          <label class="form-label fw-semibold">Vehicle (${vClass})*</label>
          <select id="rjVeh" class="form-select">
            ${vehs.map(ev => `
              <option value="${ev.vehicle.id}" ${job.vehicle_id === ev.vehicle.id ? 'selected' : ''} ${!ev.available && job.vehicle_id !== ev.vehicle.id ? 'disabled' : ''}>
                ${global.UI.esc(ev.vehicle.registration_number + ' · ' + ev.vehicle.make + ' ' + ev.vehicle.model)}${!ev.available ? ' — ' + global.UI.esc(ev.reasons.join(', ')) : ''}
              </option>
            `).join('')}
          </select>
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">Driver*</label>
          <select id="rjDrv" class="form-select">
            <option value="">Select driver...</option>
            ${drvs.map(ed => `
              <option value="${ed.driver.id}" ${job.driver_id === ed.driver.id ? 'selected' : ''} ${!ed.available && job.driver_id !== ed.driver.id ? 'disabled' : ''}>
                ${global.UI.esc(global.UI.suggestionOptionText(ed.driver.full_name, { ok: ed.available, reasons: ed.reasons, tags: ed.tags }))}
              </option>
            `).join('')}
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label fw-semibold">Reason*</label>
          <textarea id="rjReason" class="form-control" rows="2" placeholder="Enter reassignment reason..."></textarea>
        </div>
      `,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="rjSaveBtn" class="btn btn-primary">Confirm Reassignment</button>`
    });

    modalEl.querySelector('#rjSaveBtn').addEventListener('click', () => {
      const vid = modalEl.querySelector('#rjVeh').value;
      const did = modalEl.querySelector('#rjDrv').value;
      const reason = modalEl.querySelector('#rjReason').value.trim();
      if (!vid || !did || !reason) {
        global.UI.toast('Vehicle, driver, and reason are required.', 'danger');
        return;
      }
      const admin = global.AuthService.getCurrentAdmin();
      const adminName = admin ? `${admin.first_name} ${admin.last_name}` : 'Admin';
      const newDrvName = global.StorageService.getDriverWithUser(did)?.full_name || '';
      if (job.status === 'On Trip' && did !== job.driver_id) {
        global.UI.toast('This trip is on the road. Record the change in the trip log instead of reassigning.', 'warning');
        return;
      }
      const pick = drvs.find(x => x.driver.id === did);
      if (pick && pick.needsRelease) global.OpsService.createRelease(did, job.date, (job.planned_start || '').slice(11, 16), (job.expected_end || '').slice(11, 16), `Trip ${job.trip_number}`, job.id);
      global.StorageService.update('jobs', job.id, {
        vehicle_id: vid,
        driver_id: did,
        status: job.status === 'On Trip' ? 'On Trip' : 'Assigned'
      });
      global.OpsService.notifyEvent('trip_assigned', { driver_id: did }, `Trip ${job.trip_number}`, `${job.trip_number} (${global.StorageService.getTripTypeName(job.trip_type_id)}) on ${global.ValidationService.formatDayShort(job.date)} at ${(job.planned_start || '').slice(11, 16)} is assigned to you.`);
      global.StorageService.create('jobStatusLogs', {
        job_id: job.id,
        time: global.StorageService.nowTimestamp(),
        event: `Reassigned by ${adminName} to ${newDrvName} / ${global.StorageService.getVehicleFullLabel(vid)}: ${reason}`
      }, 'JSL');
      global.NotificationService.notify('Trip Assigned', `${job.trip_number || job.job_number} reassigned to ${newDrvName}.`, 'job', job.id);
      global.ActivityLogService.log('Trip Sheet', 'Reassign', `Reassigned ${job.trip_number || job.job_number}: ${reason}`, 'job', job.id, []);
      modal.hide();
      global.UI.toast('Trip reassigned.');
      if (onDone) onDone();
    });
  }

  // Trip Sheet List (Today, Upcoming, Past)
  function renderTripSheetList({ container, query }) {
    const refDate = global.StorageService.getRefDate();
    let state = {
      tab: (query && query.get('tab')) || 'today',
      query: '',
      category: 'All',
      vehicleClass: 'All',
      vehicle: 'All',
      driver: 'All',
      priority: 'All',
      status: (query && query.get('status')) || 'All',
      source: 'All',
      dateFrom: '',
      dateTo: '',
      page: 1
    };

    function renderList() {
      const allJobs = global.StorageService.withNewestFirst(global.StorageService.getAll('jobs'));
      const categories = global.StorageService.getAll('tripTypes');
      const vehicles = global.StorageService.getAll('vehicles');
      const drivers = global.StorageService.getAllDriversWithUsers();

      const todayCount = allJobs.filter(j => j.date === refDate).length;
      const upcomingCount = allJobs.filter(j => j.date > refDate).length;
      const pastCount = allJobs.filter(j => j.date < refDate).length;

      const tabJobs = allJobs.filter(j => {
        if (state.tab === 'today') return j.date === refDate;
        if (state.tab === 'upcoming') return j.date > refDate;
        if (state.tab === 'past') return j.date < refDate;
        return true;
      });

      const filtered = tabJobs.filter(j => {
        const cat = categories.find(c => c.id === j.trip_type_id);
        const vClass = j.vehicle_class || (cat ? cat.classification : 'Passenger');
        if (state.category !== 'All' && j.trip_type_id !== state.category) return false;
        if (state.vehicleClass !== 'All' && vClass !== state.vehicleClass) return false;
        if (state.vehicle !== 'All' && j.vehicle_id !== state.vehicle) return false;
        if (state.driver !== 'All' && j.driver_id !== state.driver) return false;
        if (state.priority !== 'All' && j.priority !== state.priority) return false;
        if (state.status !== 'All' && j.status !== state.status) return false;
        if (state.source !== 'All' && j.source_type !== state.source) return false;
        if (state.dateFrom && j.date < state.dateFrom) return false;
        if (state.dateTo && j.date > state.dateTo) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          const num = j.trip_number || j.job_number || '';
          const catName = cat ? cat.name : '';
          if (!`${num} ${catName} ${j.instructions || ''}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 10);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Trip sheets',
          subtitle: 'Every trip other than the timetabled staff runs: hospital, airport, steel, local purchase, office duties and emergencies.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip Sheet' }, { label: 'Trip Sheet List' }],
          actionsHtml: `
            <button type="button" id="exportTripsBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/trip-sheets/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Create Trip</a>
          `
        })}

        <ul class="nav nav-tabs mb-3">
          <li class="nav-item"><button type="button" class="nav-link ${state.tab === 'today' ? 'active fw-bold' : ''}" data-tstab="today">Today <span class="badge bg-secondary-subtle text-dark ms-1">${todayCount}</span></button></li>
          <li class="nav-item"><button type="button" class="nav-link ${state.tab === 'upcoming' ? 'active fw-bold' : ''}" data-tstab="upcoming">Upcoming <span class="badge bg-secondary-subtle text-dark ms-1">${upcomingCount}</span></button></li>
          <li class="nav-item"><button type="button" class="nav-link ${state.tab === 'past' ? 'active fw-bold' : ''}" data-tstab="past">Past <span class="badge bg-secondary-subtle text-dark ms-1">${pastCount}</span></button></li>
        </ul>

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="tsSearch" class="form-control form-control-sm" placeholder="Trip no. or remarks" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Trip Category</label>
              <select id="tsCatF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${categories.map(c => `<option value="${c.id}" ${state.category === c.id ? 'selected' : ''}>${global.UI.esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle Class</label>
              <select id="tsClassF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Passenger" ${state.vehicleClass === 'Passenger' ? 'selected' : ''}>Passenger</option>
                <option value="Goods" ${state.vehicleClass === 'Goods' ? 'selected' : ''}>Goods</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle</label>
              <select id="tsVehF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${vehicles.map(v => `<option value="${v.id}" ${state.vehicle === v.id ? 'selected' : ''}>${global.UI.esc(v.make + ' ' + v.model)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Driver</label>
              <select id="tsDrvF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${drivers.map(d => `<option value="${d.id}" ${state.driver === d.id ? 'selected' : ''}>${global.UI.esc(d.full_name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Priority</label>
              <select id="tsPriF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${PRIORITIES.map(p => `<option value="${p}" ${state.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="tsStatusF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${['Pending Assignment', 'Assigned', 'On Trip', 'Completed', 'Cancelled'].map(s => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Source</label>
              <select id="tsSrcF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Direct Job" ${state.source === 'Direct Job' ? 'selected' : ''}>Direct Trip</option>
                <option value="Vehicle Request" ${state.source === 'Vehicle Request' ? 'selected' : ''}>Vehicle Request</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">From date</label>
              <input type="date" id="tsFromF" class="form-control form-control-sm" value="${global.UI.esc(state.dateFrom)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">To date</label>
              <input type="date" id="tsToF" class="form-control form-control-sm" value="${global.UI.esc(state.dateTo)}">
            </div>
            <div class="col-md-1 ms-auto">
              <button type="button" id="tsResetBtn" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Trip Number</th>
                  <th>Trip Category</th>
                  <th>Scheduled Date</th>
                  <th>Start &ndash; End</th>
                  <th>Pickup / Start</th>
                  <th>Drop-off / Dest.</th>
                  <th>Vehicle</th>
                  <th>Driver</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(j => {
                  const drv = j.driver_id ? global.StorageService.getDriverWithUser(j.driver_id) : null;
                  const tripNo = j.trip_number || j.job_number;
                  const isLocked = ['Completed', 'Cancelled'].includes(j.status);
                  const mot = j.vehicle_id ? global.StorageService.getVehicleMotorability(j.vehicle_id) : { motorable: true };
                  return `
                    <tr>
                      <td>
                        <a href="#/trip-sheets/detail/${j.id}" class="fw-semibold text-decoration-none"><code>${global.UI.esc(tripNo)}</code></a>
                        ${j.repeat_series_id ? '<div class="small text-muted"><i class="bi bi-arrow-repeat"></i> Series</div>' : ''}
                      </td>
                      <td>
                        <div class="fw-semibold">${global.UI.esc(global.StorageService.getTripTypeName(j.trip_type_id))}</div>
                        <div class="small text-muted">${global.UI.esc(j.vehicle_class || 'Passenger')}</div>
                      </td>
                      <td class="small">${global.ValidationService.formatDateDisplay(j.date)}</td>
                      <td class="small">${global.UI.esc((j.planned_start || '').slice(11, 16))}&ndash;${global.UI.esc((j.expected_end || '').slice(11, 16))}</td>
                      <td class="small">${global.UI.esc(global.StorageService.getLocationName(j.start_location_id))}</td>
                      <td class="small">${global.UI.esc(global.StorageService.getLocationName(j.end_location_id))}</td>
                      <td class="small">
                        ${global.UI.esc(global.StorageService.getVehicleLabel(j.vehicle_id))}
                        ${!mot.motorable && !isLocked ? '<div class="text-danger fw-semibold">Not Motorable</div>' : ''}
                      </td>
                      <td class="small">${drv ? global.UI.esc(drv.full_name) : '<span class="text-warning-emphasis fw-semibold">Unassigned</span>'}</td>
                      <td>${global.UI.statusBadge(j.priority)}</td>
                      <td>${global.UI.statusBadge(j.status)}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/trip-sheets/detail/${j.id}" class="btn btn-outline-secondary">View</a>
                          ${!isLocked ? `
                            <a href="#/trip-sheets/edit/${j.id}" class="btn btn-outline-primary">Edit</a>
                            <button type="button" class="btn btn-outline-dark ts-reassign-btn" data-id="${j.id}">Reassign</button>
                            <button type="button" class="btn btn-outline-danger ts-cancel-btn" data-id="${j.id}">Cancel</button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="11">${global.UI.emptyState('No trips match the current tab and filters.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelectorAll('[data-tstab]').forEach(b => b.addEventListener('click', () => { state.tab = b.getAttribute('data-tstab'); state.page = 1; renderList(); }));
      container.querySelector('#tsSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsCatF').addEventListener('change', e => { state.category = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsClassF').addEventListener('change', e => { state.vehicleClass = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsVehF').addEventListener('change', e => { state.vehicle = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsDrvF').addEventListener('change', e => { state.driver = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsPriF').addEventListener('change', e => { state.priority = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsStatusF').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsSrcF').addEventListener('change', e => { state.source = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsFromF').addEventListener('change', e => { state.dateFrom = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsToF').addEventListener('change', e => { state.dateTo = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#tsResetBtn').addEventListener('click', () => {
        state = { tab: state.tab, query: '', category: 'All', vehicleClass: 'All', vehicle: 'All', driver: 'All', priority: 'All', status: 'All', source: 'All', dateFrom: '', dateTo: '', page: 1 };
        renderList();
      });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#exportTripsBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel(`fdms_trip_sheets_${state.tab}.xlsx`, 'TripSheets', filtered, [
          { label: 'Trip Number', value: j => j.trip_number || j.job_number },
          { label: 'Category', value: j => global.StorageService.getTripTypeName(j.trip_type_id) },
          { label: 'Class', key: 'vehicle_class' },
          { label: 'Date', key: 'date' },
          { label: 'Start', value: j => (j.planned_start || '').slice(11, 16) },
          { label: 'End', value: j => (j.expected_end || '').slice(11, 16) },
          { label: 'Pickup/Start', value: j => global.StorageService.getLocationName(j.start_location_id) },
          { label: 'Drop-off/Dest', value: j => global.StorageService.getLocationName(j.end_location_id) },
          { label: 'Vehicle', value: j => global.StorageService.getVehicleFullLabel(j.vehicle_id) },
          { label: 'Driver', value: j => j.driver_id ? (global.StorageService.getDriverWithUser(j.driver_id)?.full_name || '—') : 'Unassigned' },
          { label: 'Priority', key: 'priority' },
          { label: 'Status', key: 'status' }
        ]);
      });

      container.querySelectorAll('.ts-reassign-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const j = global.StorageService.getById('jobs', btn.getAttribute('data-id'));
          if (j) openReassignTripModal(j, renderList);
        });
      });

      container.querySelectorAll('.ts-cancel-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const j = global.StorageService.getById('jobs', btn.getAttribute('data-id'));
          if (!j) return;
          global.UI.confirmDialog({
            title: `Cancel Trip — ${j.trip_number || j.job_number}`,
            message: `Cancel trip ${j.trip_number || j.job_number}? Cancelled trips become read-only.`,
            confirmLabel: 'Cancel Trip',
            confirmClass: 'btn-danger',
            requireReason: true,
            onConfirm: reason => {
              global.StorageService.update('jobs', j.id, { status: 'Cancelled', cancel_reason: reason });
              global.StorageService.create('jobStatusLogs', { job_id: j.id, time: global.StorageService.nowTimestamp(), event: `Cancelled: ${reason}` }, 'JSL');
              global.NotificationService.notify('Trip cancelled', `${j.trip_number || j.job_number} cancelled: ${reason}`, 'job', j.id);
              global.ActivityLogService.log('Trip Sheet', 'Cancel', `Cancelled ${j.trip_number || j.job_number}: ${reason}`, 'job', j.id, [{ field: 'Status', previous: j.status, updated: 'Cancelled' }]);
              global.UI.toast('Trip cancelled.');
              renderList();
            }
          });
        });
      });
    }

    renderList();
  }

  // Create / Edit Trip (Category-based Dynamic Form, Vehicle Selection Dialog, Repeating Trips, Emergency On-Call)
  function renderTripForm({ container, params, query }) {
    const isEdit = !!params.id;
    const existing = isEdit ? global.StorageService.getById('jobs', params.id) : null;
    if (isEdit && !existing) {
      global.UI.toast('Trip not found.', 'danger');
      global.Router.navigate('/trip-sheets');
      return;
    }
    if (isEdit && ['Completed', 'Cancelled'].includes(existing.status)) {
      global.UI.toast('Completed or cancelled trips are read-only.', 'warning');
      global.Router.navigate(`/trip-sheets/detail/${existing.id}`);
      return;
    }

    const refDate = global.StorageService.getRefDate();
    const activeLocations = global.StorageService.getAll('locations').filter(l => l.status === 'Active');
    const activeRoutes = global.StorageService.getAll('routes').filter(r => r.status === 'Active');
    const activeEmployees = global.StorageService.getAll('users').filter(u => u.status === 'Active');
    const activeGroups = global.StorageService.getAll('employeeGroups').filter(g => g.status === 'Active');

    const initCats = global.StorageService.getAll('tripTypes').filter(t => t.status !== 'Inactive');
    const initCat = existing ? initCats.find(c => c.id === existing.trip_type_id) : initCats[0];

    let trip = existing ? {
      ...existing,
      trip_date: existing.date || (existing.planned_start || '').slice(0, 10) || refDate,
      start_time: (existing.planned_start || '').slice(11, 16) || '09:00',
      end_time: (existing.expected_end || '').slice(11, 16) || '11:00',
      goods_items: Array.isArray(existing.goods_items) && existing.goods_items.length
        ? existing.goods_items.map(g => ({ ...g }))
        : [{ material: 'Laser-cut steel', custom_material: '', quantity: 1, unit: 'Bundles', weight_kg: '' }]
    } : {
      trip_type_id: initCat ? initCat.id : 'TYP-001',
      priority: initCat ? (initCat.default_priority || 'Fixed') : 'Fixed',
      vehicle_class: initCat ? (initCat.classification || 'Passenger') : 'Passenger',
      trip_date: refDate,
      start_time: global.ValidationService.minutesToTime(Math.min(22 * 60, Math.ceil((global.StorageService.getNowMinutes() + 15) / 15) * 15)),
      end_time: global.ValidationService.minutesToTime(Math.min(23 * 60 + 45, Math.ceil((global.StorageService.getNowMinutes() + 15) / 15) * 15 + 120)),
      vehicle_id: '',
      driver_id: '',
      passenger_count: 1,
      passenger_name: '',
      contact_number: '',
      employee_id_ref: '',
      employee_group_id: '',
      route_id: '',
      flight_number: '',
      flight_datetime: '',
      hospital_mode: 'Drop',
      start_location_id: activeLocations[0]?.id || '',
      end_location_id: activeLocations[1]?.id || '',
      destination_action: 'Complete at Destination',
      return_location_id: '',
      instructions: '',
      attachment: '',
      goods_items: [{ material: 'Laser-cut steel', custom_material: '', quantity: 1, unit: 'Bundles', weight_kg: '' }],
      total_weight_kg: 0
    };

    if (!isEdit && query) {
      const q = (k) => query.get(k);
      if (q('date')) trip.trip_date = q('date');
      if (q('start')) { trip.start_time = q('start'); trip.end_time = global.ValidationService.minutesToTime(tmin(q('start')) + 120); }
      if (q('category')) {
        const qc = initCats.find(c => c.id === q('category'));
        if (qc) { trip.trip_type_id = qc.id; trip.priority = qc.default_priority || 'Fixed'; trip.vehicle_class = qc.classification; }
      }
      if (q('vehicle')) {
        const qv = global.StorageService.getById('vehicles', q('vehicle'));
        if (qv) {
          trip.vehicle_id = qv.id;
          if ((qv.vehicle_class || 'Passenger') !== trip.vehicle_class) {
            const alt = initCats.find(c => c.classification === qv.vehicle_class);
            if (alt) { trip.trip_type_id = alt.id; trip.vehicle_class = alt.classification; trip.priority = alt.default_priority || 'Fixed'; }
          }
        }
      }
      if (q('driver')) trip.driver_id = q('driver');
    }

    let stops = isEdit ? [
      ...global.StorageService.getAll('jobPickupPoints').filter(p => p.job_id === existing.id).map(p => ({
        location_id: p.location_id, activity: 'Pickup', planned_time: p.planned_time || '', description: p.instructions || ''
      })),
      ...global.StorageService.getAll('jobTasks').filter(t => t.job_id === existing.id).map(t => ({
        location_id: t.location_id, activity: 'Task', planned_time: t.planned_time || '', description: t.description || t.instructions || ''
      }))
    ] : [];

    let repeatCfg = {
      enabled: false,
      frequency: 'Weekly',
      from_date: refDate,
      to_date: global.ValidationService.addDaysToDate(refDate, 14),
      weekdays: [1, 4],
      preview: null
    };

    function getCurrentCategory() {
      const cats = global.StorageService.getAll('tripTypes');
      return cats.find(c => c.id === trip.trip_type_id) || cats[0];
    }

    function openAddCategoryModal() {
      const { modalEl, modal } = global.UI.showModal({
        title: 'Add Trip Category',
        bodyHtml: `
          <div class="mb-3">
            <label class="form-label fw-semibold">Category Name*</label>
            <input type="text" id="newCatName" class="form-control" placeholder="e.g. VIP Guest Transfer">
          </div>
          <div class="row g-2 mb-3">
            <div class="col-6">
              <label class="form-label fw-semibold">Classification*</label>
              <select id="newCatClass" class="form-select">
                <option value="Passenger">Passenger</option>
                <option value="Goods">Goods</option>
              </select>
            </div>
            <div class="col-6">
              <label class="form-label fw-semibold">Default Priority*</label>
              <select id="newCatPri" class="form-select">
                <option value="Fixed">Fixed</option>
                <option value="Flexible">Flexible</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Applicable Additional Fields</label>
            <div class="d-flex flex-wrap gap-3 small">
              <label class="form-check"><input type="checkbox" class="form-check-input new-cat-ef" value="passenger_details" checked> Passenger details</label>
              <label class="form-check"><input type="checkbox" class="form-check-input new-cat-ef" value="flight_details"> Flight details</label>
              <label class="form-check"><input type="checkbox" class="form-check-input new-cat-ef" value="material_details"> Material details</label>
              <label class="form-check"><input type="checkbox" class="form-check-input new-cat-ef" value="quantity_details"> Quantity details</label>
            </div>
          </div>
          <div>
            <label class="form-label fw-semibold">Status</label>
            <select id="newCatStatus" class="form-select">
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        `,
        footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="saveNewCatBtn" class="btn btn-primary">Save Category</button>`
      });
      modalEl.querySelector('#saveNewCatBtn').addEventListener('click', () => {
        const name = modalEl.querySelector('#newCatName').value.trim();
        if (!name) { global.UI.toast('Category Name is required.', 'danger'); return; }
        const classification = modalEl.querySelector('#newCatClass').value;
        const default_priority = modalEl.querySelector('#newCatPri').value;
        const status = modalEl.querySelector('#newCatStatus').value;
        const extra_fields = Array.from(modalEl.querySelectorAll('.new-cat-ef:checked')).map(c => c.value);
        const created = global.StorageService.create('tripTypes', {
          name,
          code: name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 14),
          classification,
          default_priority,
          extra_fields,
          status,
          is_protected: false
        }, 'TYP');
        if (status === 'Active') {
          trip.trip_type_id = created.id;
          trip.vehicle_class = classification;
          trip.priority = default_priority;
        }
        global.ActivityLogService.log('Trip Sheet', 'Create', `Added trip category "${name}" (${classification})`, 'tripType', created.id, []);
        modal.hide();
        global.UI.toast(`Trip category "${name}" added.`);
        renderForm();
      });
    }

    function openVehicleSelectionDialog(startDt, endDt) {
      const cat = getCurrentCategory();
      const cls = trip.vehicle_class || (cat ? cat.classification : 'Passenger');
      const totalWt = (trip.goods_items || []).reduce((s, it) => s + (Number(it.weight_kg) || 0), 0) || Number(trip.total_weight_kg || 0);
      let searchQ = '';
      let classFilter = cls;

      const { modalEl, modal } = global.UI.showModal({
        title: `Select Vehicle (${cls} Class)`,
        size: 'modal-lg',
        bodyHtml: `
          <div class="row g-2 mb-3">
            <div class="col-md-8">
              <input type="text" id="vehDlgSearch" class="form-control form-control-sm" placeholder="Search by registration, make, model, or type...">
            </div>
            <div class="col-md-4">
              <select id="vehDlgClass" class="form-select form-select-sm">
                <option value="Passenger" ${classFilter === 'Passenger' ? 'selected' : ''}>Passenger Class</option>
                <option value="Goods" ${classFilter === 'Goods' ? 'selected' : ''}>Goods Class</option>
                <option value="All">All Classes</option>
              </select>
            </div>
          </div>
          <div id="vehDlgCards" class="row g-2"></div>
        `,
        footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button>`
      });

      function renderCards() {
        const allVehs = global.StorageService.getAll('vehicles');
        const cardsEl = modalEl.querySelector('#vehDlgCards');
        const list = allVehs.filter(v => {
          const vc = v.vehicle_class || 'Passenger';
          if (classFilter !== 'All' && vc !== classFilter) return false;
          if (searchQ && !`${v.registration_number} ${v.make} ${v.model} ${v.vehicle_type}`.toLowerCase().includes(searchQ.toLowerCase())) return false;
          return true;
        }).map(v => evaluateVehicleForTrip(v, startDt, endDt, classFilter === 'All' ? (cat?.classification || 'Passenger') : classFilter, Number(trip.passenger_count || 0), totalWt, existing?.id || null));

        cardsEl.innerHTML = list.length ? list.map(ev => {
          const v = ev.vehicle;
          const imgSrc = (v.photo && String(v.photo).startsWith('data:')) ? v.photo : getVehiclePlaceholderSvg(v.vehicle_class || 'Passenger');
          const isSelected = trip.vehicle_id === v.id;
          return `
            <div class="col-md-6">
              <div class="border rounded p-2 h-100 d-flex gap-2 ${isSelected ? 'border-primary bg-primary-subtle' : (!ev.available ? 'bg-light opacity-75' : '')}">
                <img src="${imgSrc}" alt="${global.UI.esc(v.make)}" style="width:92px;height:62px;object-fit:cover;border-radius:6px;flex-shrink:0;">
                <div class="flex-grow-1 small">
                  <div class="d-flex justify-content-between align-items-start">
                    <span class="fw-bold">${global.UI.esc(v.registration_number)}</span>
                    ${global.UI.statusBadge(v.vehicle_class || 'Passenger')}
                  </div>
                  <div>${global.UI.esc(v.make + ' ' + v.model)} &middot; <span class="text-muted">${global.UI.esc(v.vehicle_type)}</span></div>
                  <div class="text-muted">
                    ${(v.vehicle_class || 'Passenger') === 'Goods'
                      ? `Load: ${v.load_capacity_kg ? v.load_capacity_kg.toLocaleString() + ' kg' : '—'}`
                      : `Seats: ${v.passenger_capacity} (excl. driver)`}
                  </div>
                  <div class="mt-1">
                    ${ev.available
                      ? `<span class="text-success fw-semibold"><i class="bi bi-check-circle me-1"></i>${global.UI.esc(ev.expectedAvail)}</span>`
                      : `<span class="text-danger fw-semibold"><i class="bi bi-x-circle me-1"></i>${global.UI.esc(ev.reasons.join(', '))}</span>`}
                  </div>
                  <div class="mt-2">
                    <button type="button" class="btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline-primary'} sel-veh-card-btn" data-id="${v.id}" ${!ev.available && trip.priority !== 'Emergency' ? 'disabled' : ''}>
                      ${isSelected ? 'Selected' : 'Select Vehicle'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('') : `<div class="col-12 text-center text-muted py-4">No vehicles match the selected class/filter.</div>`;

        cardsEl.querySelectorAll('.sel-veh-card-btn').forEach(b => {
          b.addEventListener('click', () => {
            trip.vehicle_id = b.getAttribute('data-id');
            modal.hide();
            renderForm();
          });
        });
      }

      modalEl.querySelector('#vehDlgSearch').addEventListener('input', e => { searchQ = e.target.value; renderCards(); });
      modalEl.querySelector('#vehDlgClass').addEventListener('change', e => { classFilter = e.target.value; renderCards(); });
      renderCards();
    }

    function generateRepeatOccurrences() {
      const occs = [];
      if (!repeatCfg.from_date || !repeatCfg.to_date || repeatCfg.to_date < repeatCfg.from_date) return occs;
      const cur = new Date(repeatCfg.from_date + 'T00:00:00');
      const end = new Date(repeatCfg.to_date + 'T00:00:00');
      let safety = 0;
      while (cur <= end && safety < 90) {
        safety++;
        const ds = cur.toISOString().slice(0, 10);
        const iso = global.DailyTransportEngine.getIsoWeekday(ds);
        if (repeatCfg.frequency === 'Daily' || (repeatCfg.weekdays || []).includes(iso)) {
          const sDt = `${ds}T${trip.start_time}`;
          const eDate = trip.end_time < trip.start_time ? global.ValidationService.addDaysToDate(ds, 1) : ds;
          const eDt = `${eDate}T${trip.end_time}`;
          const conflicts = findTripConflicts(trip.vehicle_id, trip.driver_id, sDt, eDt, null);
          const drvElig = trip.driver_id ? global.StorageService.getDriverEligibility(trip.driver_id, null, ds) : { eligible: false, reasons: ['No driver'] };
          const allConflicts = [
            ...conflicts.map(c => `${c.resource}: ${c.ref}`),
            ...(!drvElig.eligible ? drvElig.reasons : [])
          ];
          occs.push({ date: ds, startDt: sDt, endDt: eDt, conflicts: allConflicts, ok: allConflicts.length === 0 });
        }
        cur.setDate(cur.getDate() + 1);
      }
      return occs;
    }

    function renderForm() {
      const categories = global.StorageService.getAll('tripTypes').filter(t => t.status !== 'Inactive' || t.id === trip.trip_type_id);
      const cat = getCurrentCategory();
      const isGoods = (cat?.classification || trip.vehicle_class) === 'Goods';
      const isAirport = /airport/i.test(cat?.name || '') || (cat?.extra_fields || []).includes('flight_details');
      const isHospitalEmerg = /emergency hospital/i.test(cat?.name || '');
      const isEmployeeTrans = /employee transport/i.test(cat?.name || '');
      const isLocalPurchase = /local purchase/i.test(cat?.name || '');
      trip.vehicle_class = cat ? cat.classification : trip.vehicle_class;

      const startDt = `${trip.trip_date}T${trip.start_time}`;
      const endDate = trip.end_time < trip.start_time ? global.ValidationService.addDaysToDate(trip.trip_date, 1) : trip.trip_date;
      const endDt = `${endDate}T${trip.end_time}`;

      const selectedVeh = trip.vehicle_id ? global.StorageService.getById('vehicles', trip.vehicle_id) : null;
      const vehEval = selectedVeh ? evaluateVehicleForTrip(selectedVeh, startDt, endDt, trip.vehicle_class, Number(trip.passenger_count || 0), Number(trip.total_weight_kg || 0), existing?.id || null) : null;

      const reqLic = selectedVeh ? selectedVeh.licence_category : null;
      const tw = tripWindow(startDt, endDt);
      const driverList = global.OpsService.suggestDrivers({ date: trip.trip_date, start: tw.start, end: tw.end, licence: reqLic, vehicleId: trip.vehicle_id, excludeIds: existing ? [existing.id] : [], emergency: trip.priority === 'Emergency' })
        .map(sg => ({ driver: sg.driver, available: sg.ok, reasons: sg.reasons, tags: sg.tags, needsRelease: sg.needsRelease, onlyBusy: !sg.ok && sg.reasons.every(r => /^Busy/.test(r)) }));

      // Emergency On-call Roster for trip_date
      const onCallSug = (global.OpsService.getOnCallAt(trip.trip_date, tw.start || 0)[0]) || null;
      const onCallEval = onCallSug ? driverList.find(x => x.driver.id === onCallSug.driver_id) : null;
      const bestFree = driverList.find(x => x.available);
      const onCallDrv = onCallSug ? global.StorageService.getDriverWithUser(onCallSug.driver_id) : null;
      const onCallVeh = onCallSug ? global.StorageService.getById('vehicles', onCallSug.vehicle_id) : null;

      const stopActivities = isGoods ? STOP_ACTIVITIES_GOODS : STOP_ACTIVITIES_PAX;
      const totalGoodsWeight = (trip.goods_items || []).reduce((s, it) => s + (Number(it.weight_kg) || 0), 0);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isEdit ? `Edit trip ${trip.trip_number || trip.job_number}` : 'Create trip',
          subtitle: 'The form asks only for what this category needs. Drivers and vehicles are listed best first, with anything busy or unsuitable greyed out and the reason shown.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip Sheet', hash: '#/trip-sheets' }, { label: isEdit ? 'Edit Trip' : 'Create Trip' }]
        })}

        <div class="enterprise-card p-4">
          <div id="tripFormErr" class="alert alert-danger py-2 small d-none"></div>

          <div class="section-header-bar">01 &nbsp; Trip Category &amp; Schedule</div>
          <div class="row g-3 mb-4">
            <div class="col-md-5">
              <label class="form-label fw-semibold">Trip Category*</label>
              <div class="input-group">
                <select id="trCat" class="form-select">
                  ${categories.map(c => `<option value="${c.id}" ${trip.trip_type_id === c.id ? 'selected' : ''}>${global.UI.esc(c.name)} (${c.classification})</option>`).join('')}
                </select>
                <button type="button" id="addTripCatBtn" class="btn btn-outline-primary">Add Trip Category</button>
              </div>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Priority*</label>
              <select id="trPri" class="form-select">
                ${PRIORITIES.map(p => `<option value="${p}" ${trip.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label fw-semibold">Trip Date*</label>
              <input type="date" id="trDate" class="form-control" value="${global.UI.esc(trip.trip_date)}">
            </div>
            <div class="col-md-3">
              <div class="row g-2">
                <div class="col-6">
                  <label class="form-label fw-semibold">Start Time*</label>
                  <input type="time" id="trStartTime" class="form-control" value="${global.UI.esc(trip.start_time)}">
                </div>
                <div class="col-6">
                  <label class="form-label fw-semibold">End Time*</label>
                  <input type="time" id="trEndTime" class="form-control" value="${global.UI.esc(trip.end_time)}">
                </div>
              </div>
            </div>
          </div>

          ${trip.priority === 'Emergency' ? `
            <div class="alert alert-warning small mb-4">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <strong><i class="bi bi-exclamation-triangle-fill me-1"></i>On call at ${global.UI.esc(trip.start_time)}:</strong>
                  ${onCallSug
                    ? `${global.UI.esc(onCallDrv ? onCallDrv.full_name : 'no driver')} with ${global.UI.esc(onCallVeh ? onCallVeh.registration_number + ' ' + onCallVeh.make + ' ' + onCallVeh.model : 'no vehicle')} (${onCallSug.shift} on-call)${onCallEval && !onCallEval.available ? ` · <span class="text-danger">not free now: ${global.UI.esc(onCallEval.reasons.join('; '))}</span>${bestFree ? ` · Best free driver: <strong>${global.UI.esc(bestFree.driver.full_name)}</strong>${bestFree.tags.length ? ' (' + global.UI.esc(bestFree.tags.join(', ').toLowerCase()) + ')' : ''}` : ''}` : ''}`
                    : `Nobody is on call at this time.${bestFree ? ` Best free driver: <strong>${global.UI.esc(bestFree.driver.full_name)}</strong>.` : ''} <a href="#/rosters">Fix the on-call roster</a>`}
                  <div class="small mt-1">An emergency can take a vehicle or driver from a normal trip or a staff run; that trip or run goes back to "needs driver" and is listed in Needs attention.</div>
                </div>
                ${onCallSug ? `<button type="button" id="useOnCallBtn" class="btn btn-sm btn-warning">Use on-call driver and vehicle</button>` : ''}
              </div>
            </div>
          ` : ''}

          ${!isGoods ? `
            <div class="section-header-bar">02 &nbsp; Passenger Details (${global.UI.esc(cat?.name || 'Passenger')})</div>
            <div class="row g-3 mb-4">
              ${isEmployeeTrans ? `
                <div class="col-md-4">
                  <label class="form-label fw-semibold">Employee Group (optional)</label>
                  <select id="trEmpGrp" class="form-select">
                    <option value="">Select group...</option>
                    ${activeGroups.map(g => `<option value="${g.id}" ${trip.employee_group_id === g.id ? 'selected' : ''}>${global.UI.esc(g.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="col-md-4">
                  <label class="form-label fw-semibold">Route (optional)</label>
                  <select id="trRoute" class="form-select">
                    <option value="">None</option>
                    ${activeRoutes.map(r => `<option value="${r.id}" ${trip.route_id === r.id ? 'selected' : ''}>${global.UI.esc(r.name)}</option>`).join('')}
                  </select>
                </div>
              ` : ''}
              ${isHospitalEmerg ? `
                <div class="col-md-4">
                  <label class="form-label fw-semibold">Hospital Journey Type</label>
                  <select id="trHospMode" class="form-select">
                    <option value="Drop" ${trip.hospital_mode === 'Drop' ? 'selected' : ''}>Hospital Drop</option>
                    <option value="Pick-up" ${trip.hospital_mode === 'Pick-up' ? 'selected' : ''}>Hospital Pick-up</option>
                    <option value="Combined Drop & Return" ${trip.hospital_mode === 'Combined Drop & Return' ? 'selected' : ''}>Combined Drop &amp; Return</option>
                  </select>
                </div>
              ` : ''}
              <div class="col-md-2">
                <label class="form-label fw-semibold">No. of Passengers*</label>
                <input type="number" min="1" id="trPaxCount" class="form-control" value="${trip.passenger_count || 1}">
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold">Select Employee (auto-fill)</label>
                <select id="trEmpRef" class="form-select">
                  <option value="">Manual entry...</option>
                  ${activeEmployees.map(u => `<option value="${u.id}" ${trip.employee_id_ref === u.id ? 'selected' : ''}>${global.UI.esc(u.employee_id + ' · ' + u.first_name + ' ' + u.last_name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Passenger / Contact Name</label>
                <input type="text" id="trPaxName" class="form-control" value="${global.UI.esc(trip.passenger_name || '')}" placeholder="Name">
              </div>
              <div class="col-md-3">
                <label class="form-label fw-semibold">Contact Number</label>
                <input type="text" id="trPaxPhone" class="form-control" value="${global.UI.esc(trip.contact_number || '')}" placeholder="+971 50 ...">
              </div>
              ${isAirport ? `
                <div class="col-md-3">
                  <label class="form-label fw-semibold">Flight Number</label>
                  <input type="text" id="trFlightNo" class="form-control" value="${global.UI.esc(trip.flight_number || '')}" placeholder="e.g. EK-512">
                </div>
                <div class="col-md-3">
                  <label class="form-label fw-semibold">Flight Date &amp; Time</label>
                  <input type="datetime-local" id="trFlightDt" class="form-control" value="${global.UI.esc(trip.flight_datetime || '')}">
                </div>
              ` : ''}
            </div>
          ` : `
            <div class="section-header-bar">02 &nbsp; Goods &amp; Material Details (${global.UI.esc(cat?.name || 'Goods')})</div>
            <div class="mb-4">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="small text-muted">Total Weight: <strong>${totalGoodsWeight.toLocaleString()} kg</strong></span>
                <button type="button" id="addGoodsItemBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add Item</button>
              </div>
              <div class="table-responsive border rounded">
                <table class="table table-enterprise table-sm mb-0">
                  <thead><tr><th>${isLocalPurchase ? 'Item / Material*' : 'Material*'}</th><th>Custom Name (if Other)</th><th>Quantity*</th><th>Unit*</th><th>Weight (kg)</th><th>Action</th></tr></thead>
                  <tbody>
                    ${(trip.goods_items || []).map((gi, idx) => `
                      <tr>
                        <td>
                          ${isLocalPurchase
                            ? `<input type="text" class="form-control form-control-sm gi-mat" data-idx="${idx}" value="${global.UI.esc(gi.material)}" placeholder="Item / Material">`
                            : `<select class="form-select form-select-sm gi-mat" data-idx="${idx}">
                                ${matOptions().map(m => `<option value="${m}" ${gi.material === m ? 'selected' : ''}>${m}</option>`).join('')}
                              </select>`}
                        </td>
                        <td><input type="text" class="form-control form-control-sm gi-cust" data-idx="${idx}" value="${global.UI.esc(gi.custom_material || '')}" ${gi.material === 'Other' ? '' : 'disabled'} placeholder="Specify material"></td>
                        <td style="width:100px;"><input type="number" min="1" class="form-control form-control-sm gi-qty" data-idx="${idx}" value="${gi.quantity || 1}"></td>
                        <td style="width:130px;">
                          <select class="form-select form-select-sm gi-unit" data-idx="${idx}">
                            ${unitOptions().map(u => `<option value="${u}" ${gi.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
                          </select>
                        </td>
                        <td style="width:120px;"><input type="number" min="0" class="form-control form-control-sm gi-wt" data-idx="${idx}" value="${gi.weight_kg ?? ''}" placeholder="Optional"></td>
                        <td><button type="button" class="btn btn-sm btn-outline-danger gi-rm" data-idx="${idx}" ${trip.goods_items.length <= 1 ? 'disabled' : ''}>Remove</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `}

          <div class="section-header-bar">03 &nbsp; Locations, Vehicle (${trip.vehicle_class}) &amp; Driver</div>
          <div class="row g-3 mb-4">
            <div class="col-md-3">
              <label class="form-label fw-semibold">${isGoods ? 'Collection Location*' : 'Pickup / Start Location*'}</label>
              <select id="trStartLoc" class="form-select">
                ${activeLocations.map(l => `<option value="${l.id}" ${trip.start_location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">${isGoods ? 'Delivery / Drop-off Location*' : 'Drop-off / Destination*'}</label>
              <select id="trEndLoc" class="form-select">
                ${activeLocations.map(l => `<option value="${l.id}" ${trip.end_location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold">Destination Action</label>
              <select id="trDestAct" class="form-select">
                ${DEST_ACTIONS.map(a => `<option value="${a}" ${trip.destination_action === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3 ${trip.destination_action === 'Return to Base' ? '' : 'd-none'}" id="trRetWrap">
              <label class="form-label fw-semibold">Return Location*</label>
              <select id="trRetLoc" class="form-select">
                <option value="">Select return location...</option>
                ${activeLocations.map(l => `<option value="${l.id}" ${trip.return_location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
              </select>
            </div>

            <div class="col-md-6">
              <label class="form-label fw-semibold">Vehicle (${trip.vehicle_class} Class)*</label>
              <div class="d-flex align-items-center gap-2">
                <input type="text" class="form-control" value="${selectedVeh ? global.UI.esc(`${selectedVeh.registration_number} · ${selectedVeh.make} ${selectedVeh.model} (${isGoods ? (selectedVeh.load_capacity_kg ? selectedVeh.load_capacity_kg + ' kg' : 'N/A') : selectedVeh.passenger_capacity + ' seats'})`) : 'No vehicle selected'}" readonly>
                <button type="button" id="chooseVehBtn" class="btn btn-outline-primary text-nowrap"><i class="bi bi-truck me-1"></i>Choose Vehicle</button>
              </div>
              ${vehEval && !vehEval.available ? `<div class="text-danger small mt-1"><i class="bi bi-exclamation-circle me-1"></i>${global.UI.esc(vehEval.reasons.join(', '))}</div>` : ''}
            </div>

            <div class="col-md-6">
              <label class="form-label fw-semibold">Driver*</label>
              <select id="trDrvSel" class="form-select">
                <option value="">Choose a driver (best first)…</option>
                ${driverList.map(ed => `
                  <option value="${ed.driver.id}" ${trip.driver_id === ed.driver.id ? 'selected' : ''} ${!ed.available && !(trip.priority === 'Emergency' && ed.onlyBusy) ? 'disabled' : ''}>
                    ${global.UI.esc(global.UI.suggestionOptionText(`${ed.driver.full_name} (${(ed.driver.licence_categories || []).join('/')})`, { ok: ed.available, reasons: ed.reasons, tags: ed.tags }))}
                  </option>
                `).join('')}
              </select>
              ${(() => { const sel = driverList.find(x => x.driver.id === trip.driver_id); return sel && sel.needsRelease ? `<div class="small mt-1 text-purple"><i class="bi bi-info-circle me-1"></i>${global.UI.esc(sel.driver.full_name)} is working in production at this time. Saving releases him for this trip and tells the production manager.</div>` : (sel && sel.tags.includes('Overtime') ? '<div class="small mt-1 text-warning-emphasis"><i class="bi bi-clock me-1"></i>Outside his duty hours: counts as overtime.</div>' : ''); })()}
            </div>

            <div class="col-md-8">
              <label class="form-label fw-semibold">Instructions / Remarks</label>
              <input type="text" id="trInstr" class="form-control" value="${global.UI.esc(trip.instructions || '')}" placeholder="Special instructions...">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Attachment (optional)</label>
              <input type="file" id="trAttach" class="form-control">
              <div class="form-text small">${trip.attachment ? global.UI.esc(trip.attachment) : 'Optional'}</div>
            </div>
          </div>

          <div class="section-header-bar">04 &nbsp; Intermediate Stops &amp; Activities (Optional)</div>
          <div class="mb-4">
            <div class="d-flex justify-content-end mb-2">
              <button type="button" id="addTripStopBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add Stop</button>
            </div>
            <div class="table-responsive border rounded">
              <table class="table table-enterprise table-sm mb-0">
                <thead><tr><th>#</th><th>Location*</th><th>Activity*</th><th>Planned Time</th><th>Task / Instructions</th><th>Actions</th></tr></thead>
                <tbody>
                  ${stops.length ? stops.map((s, idx) => `
                    <tr>
                      <td class="fw-semibold">${idx + 1}</td>
                      <td>
                        <select class="form-select form-select-sm ts-loc" data-idx="${idx}">
                          ${activeLocations.map(l => `<option value="${l.id}" ${s.location_id === l.id ? 'selected' : ''}>${global.UI.esc(l.name)}</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        <select class="form-select form-select-sm ts-act" data-idx="${idx}">
                          ${stopActivities.map(a => `<option value="${a}" ${s.activity === a ? 'selected' : ''}>${a}</option>`).join('')}
                        </select>
                      </td>
                      <td><input type="time" class="form-control form-control-sm ts-time" data-idx="${idx}" value="${global.UI.esc(s.planned_time || '')}"></td>
                      <td><input type="text" class="form-control form-control-sm ts-desc" data-idx="${idx}" value="${global.UI.esc(s.description || '')}" placeholder="Instructions / task"></td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn btn-outline-secondary ts-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                          <button type="button" class="btn btn-outline-secondary ts-dn" data-idx="${idx}" ${idx === stops.length - 1 ? 'disabled' : ''}>&darr;</button>
                          <button type="button" class="btn btn-outline-primary ts-add-act" data-idx="${idx}">+ Activity</button>
                          <button type="button" class="btn btn-outline-danger ts-rm" data-idx="${idx}">Remove</button>
                        </div>
                      </td>
                    </tr>
                  `).join('') : `<tr><td colspan="6" class="text-center text-muted py-3">Direct point-to-point trip. Click "Add Stop" for multi-stop or multiple activities.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          ${!isEdit ? `
            <div class="section-header-bar">05 &nbsp; Repeat Trip (Optional)</div>
            <div class="mb-4">
              <div class="form-check form-switch mb-2">
                <input class="form-check-input" type="checkbox" id="trRepEnabled" ${repeatCfg.enabled ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="trRepEnabled">Repeat this operational trip across multiple dates</label>
              </div>
              ${repeatCfg.enabled ? `
                <div class="p-3 border rounded bg-light-subtle">
                  <div class="row g-2 align-items-end mb-3">
                    <div class="col-md-3">
                      <label class="form-label small fw-semibold">Repeat Frequency</label>
                      <select id="trRepFreq" class="form-select form-select-sm">
                        <option value="Daily" ${repeatCfg.frequency === 'Daily' ? 'selected' : ''}>Daily</option>
                        <option value="Weekly" ${repeatCfg.frequency === 'Weekly' ? 'selected' : ''}>Weekly</option>
                      </select>
                    </div>
                    <div class="col-md-3">
                      <label class="form-label small fw-semibold">Effective From*</label>
                      <input type="date" id="trRepFrom" class="form-control form-control-sm" value="${global.UI.esc(repeatCfg.from_date)}">
                    </div>
                    <div class="col-md-3">
                      <label class="form-label small fw-semibold">Effective To*</label>
                      <input type="date" id="trRepTo" class="form-control form-control-sm" value="${global.UI.esc(repeatCfg.to_date)}">
                    </div>
                    <div class="col-md-3">
                      <button type="button" id="genRepPreviewBtn" class="btn btn-outline-primary btn-sm w-100">Generate Occurrence Preview</button>
                    </div>
                    ${repeatCfg.frequency === 'Weekly' ? `
                      <div class="col-12 mt-2">
                        <label class="form-label small fw-semibold">Operating Weekdays</label>
                        <div class="d-flex flex-wrap gap-3">
                          ${WEEKDAYS.map(w => `
                            <label class="form-check small">
                              <input type="checkbox" class="form-check-input rep-wd-chk" value="${w.id}" ${(repeatCfg.weekdays || []).includes(w.id) ? 'checked' : ''}> ${w.label}
                            </label>
                          `).join('')}
                        </div>
                      </div>
                    ` : ''}
                  </div>
                  ${repeatCfg.preview ? `
                    <div class="table-responsive border rounded bg-white">
                      <table class="table table-sm mb-0 small">
                        <thead><tr><th>Date</th><th>Window</th><th>Availability</th></tr></thead>
                        <tbody>
                          ${repeatCfg.preview.length ? repeatCfg.preview.map(o => `
                            <tr class="${o.ok ? '' : 'table-danger'}">
                              <td class="fw-semibold">${global.ValidationService.formatDateDisplay(o.date)}</td>
                              <td>${global.UI.esc(trip.start_time)}&ndash;${global.UI.esc(trip.end_time)}</td>
                              <td>${o.ok ? '<span class="text-success fw-semibold">Available</span>' : `<span class="text-danger fw-semibold">${global.UI.esc(o.conflicts.join('; '))}</span>`}</td>
                            </tr>
                          `).join('') : `<tr><td colspan="3" class="text-center text-muted">No dates match the selected range/weekdays.</td></tr>`}
                        </tbody>
                      </table>
                    </div>
                  ` : ''}
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div class="d-flex justify-content-end gap-2 pt-3 border-top">
            <a href="#/trip-sheets" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" id="saveTripBtn" class="btn btn-primary">${isEdit ? 'Save Trip Changes' : (repeatCfg.enabled ? 'Create Repeating Trips' : 'Create & Assign Trip')}</button>
          </div>
        </div>
      `;

      const sync = () => {
        trip.trip_type_id = container.querySelector('#trCat').value;
        const c = getCurrentCategory();
        trip.vehicle_class = c ? c.classification : 'Passenger';
        trip.priority = container.querySelector('#trPri').value;
        trip.trip_date = container.querySelector('#trDate').value;
        trip.start_time = container.querySelector('#trStartTime').value;
        trip.end_time = container.querySelector('#trEndTime').value;
        trip.start_location_id = container.querySelector('#trStartLoc').value;
        trip.end_location_id = container.querySelector('#trEndLoc').value;
        trip.destination_action = container.querySelector('#trDestAct').value;
        trip.return_location_id = container.querySelector('#trRetLoc')?.value || '';
        trip.driver_id = container.querySelector('#trDrvSel').value;
        trip.instructions = container.querySelector('#trInstr').value;

        if (!isGoods) {
          trip.passenger_count = Number(container.querySelector('#trPaxCount')?.value || 1);
          trip.passenger_name = container.querySelector('#trPaxName')?.value || '';
          trip.contact_number = container.querySelector('#trPaxPhone')?.value || '';
          trip.employee_id_ref = container.querySelector('#trEmpRef')?.value || '';
          trip.employee_group_id = container.querySelector('#trEmpGrp')?.value || '';
          trip.route_id = container.querySelector('#trRoute')?.value || '';
          trip.flight_number = container.querySelector('#trFlightNo')?.value || '';
          trip.flight_datetime = container.querySelector('#trFlightDt')?.value || '';
          trip.hospital_mode = container.querySelector('#trHospMode')?.value || 'Drop';
        } else {
          container.querySelectorAll('.gi-mat').forEach(el => { trip.goods_items[Number(el.dataset.idx)].material = el.value; });
          container.querySelectorAll('.gi-cust').forEach(el => { trip.goods_items[Number(el.dataset.idx)].custom_material = el.value; });
          container.querySelectorAll('.gi-qty').forEach(el => { trip.goods_items[Number(el.dataset.idx)].quantity = Number(el.value || 1); });
          container.querySelectorAll('.gi-unit').forEach(el => { trip.goods_items[Number(el.dataset.idx)].unit = el.value; });
          container.querySelectorAll('.gi-wt').forEach(el => { trip.goods_items[Number(el.dataset.idx)].weight_kg = el.value ? Number(el.value) : ''; });
          trip.total_weight_kg = trip.goods_items.reduce((s, it) => s + (Number(it.weight_kg) || 0), 0);
        }

        container.querySelectorAll('.ts-loc').forEach(el => { stops[Number(el.dataset.idx)].location_id = el.value; });
        container.querySelectorAll('.ts-act').forEach(el => { stops[Number(el.dataset.idx)].activity = el.value; });
        container.querySelectorAll('.ts-time').forEach(el => { stops[Number(el.dataset.idx)].planned_time = el.value; });
        container.querySelectorAll('.ts-desc').forEach(el => { stops[Number(el.dataset.idx)].description = el.value; });

        if (!isEdit && repeatCfg.enabled) {
          repeatCfg.frequency = container.querySelector('#trRepFreq')?.value || 'Weekly';
          repeatCfg.from_date = container.querySelector('#trRepFrom')?.value || refDate;
          repeatCfg.to_date = container.querySelector('#trRepTo')?.value || refDate;
          if (repeatCfg.frequency === 'Weekly') {
            repeatCfg.weekdays = Array.from(container.querySelectorAll('.rep-wd-chk:checked')).map(x => Number(x.value));
          }
        }
      };

      container.querySelector('#trCat').addEventListener('change', () => {
        sync();
        const nc = getCurrentCategory();
        if (nc) {
          trip.priority = nc.default_priority || 'Fixed';
          trip.vehicle_class = nc.classification;
          if (selectedVeh && (selectedVeh.vehicle_class || 'Passenger') !== nc.classification) {
            trip.vehicle_id = '';
          }
        }
        renderForm();
      });
      container.querySelector('#addTripCatBtn').addEventListener('click', () => { sync(); openAddCategoryModal(); });
      container.querySelector('#trPri').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#trDate').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#trStartTime').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#trEndTime').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#trDestAct').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#trDrvSel').addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#chooseVehBtn').addEventListener('click', () => {
        sync();
        const sDt = `${trip.trip_date}T${trip.start_time}`;
        const eDate = trip.end_time < trip.start_time ? global.ValidationService.addDaysToDate(trip.trip_date, 1) : trip.trip_date;
        const eDt = `${eDate}T${trip.end_time}`;
        openVehicleSelectionDialog(sDt, eDt);
      });
      container.querySelector('#useOnCallBtn')?.addEventListener('click', () => {
        sync();
        if (onCallSug) {
          trip.driver_id = onCallSug.driver_id;
          if (onCallVeh && (onCallVeh.vehicle_class || 'Passenger') === trip.vehicle_class) {
            trip.vehicle_id = onCallSug.vehicle_id;
          }
          global.UI.toast('Selected Emergency On-Call resources.');
          renderForm();
        }
      });
      container.querySelector('#trEmpRef')?.addEventListener('change', e => {
        sync();
        const u = global.StorageService.getById('users', e.target.value);
        if (u) {
          trip.passenger_name = `${u.first_name} ${u.last_name}`.trim();
          trip.contact_number = u.phone || '';
        }
        renderForm();
      });
      container.querySelector('#trAttach')?.addEventListener('change', e => {
        if (e.target.files[0]) trip.attachment = e.target.files[0].name;
      });

      container.querySelector('#addGoodsItemBtn')?.addEventListener('click', () => {
        sync();
        trip.goods_items.push({ material: isLocalPurchase ? '' : 'Laser-cut steel', custom_material: '', quantity: 1, unit: 'Bundles', weight_kg: '' });
        renderForm();
      });
      container.querySelectorAll('.gi-mat').forEach(el => el.addEventListener('change', () => { sync(); renderForm(); }));
      container.querySelectorAll('.gi-rm').forEach(b => b.addEventListener('click', () => {
        sync();
        trip.goods_items.splice(Number(b.dataset.idx), 1);
        renderForm();
      }));

      container.querySelector('#addTripStopBtn').addEventListener('click', () => {
        sync();
        stops.push({ location_id: activeLocations[0]?.id || '', activity: isGoods ? 'Collection' : 'Pickup', planned_time: trip.start_time, description: '' });
        renderForm();
      });
      container.querySelectorAll('.ts-up').forEach(b => b.addEventListener('click', () => {
        sync();
        const i = Number(b.dataset.idx);
        if (i > 0) { [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; renderForm(); }
      }));
      container.querySelectorAll('.ts-dn').forEach(b => b.addEventListener('click', () => {
        sync();
        const i = Number(b.dataset.idx);
        if (i < stops.length - 1) { [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]]; renderForm(); }
      }));
      container.querySelectorAll('.ts-add-act').forEach(b => b.addEventListener('click', () => {
        sync();
        const i = Number(b.dataset.idx);
        stops.splice(i + 1, 0, { location_id: stops[i].location_id, activity: isGoods ? 'Delivery' : 'Drop-off', planned_time: stops[i].planned_time, description: '' });
        renderForm();
      }));
      container.querySelectorAll('.ts-rm').forEach(b => b.addEventListener('click', () => {
        sync();
        stops.splice(Number(b.dataset.idx), 1);
        renderForm();
      }));

      container.querySelector('#trRepEnabled')?.addEventListener('change', e => {
        sync();
        repeatCfg.enabled = e.target.checked;
        repeatCfg.preview = null;
        renderForm();
      });
      container.querySelector('#trRepFreq')?.addEventListener('change', () => { sync(); repeatCfg.preview = null; renderForm(); });
      container.querySelector('#genRepPreviewBtn')?.addEventListener('click', () => {
        sync();
        repeatCfg.preview = generateRepeatOccurrences();
        renderForm();
      });

      function commitSingleOrSeries(displacedJobIds = [], displacedRuns = [], emergencyReason = '') {
        const admin = global.AuthService.getCurrentAdmin();
        const adminLabel = admin ? `${admin.first_name} ${admin.last_name}` : 'Admin';
        const drvName = global.StorageService.getDriverWithUser(trip.driver_id)?.full_name || '';
        const catName = cat ? cat.name : 'Trip';

        displacedJobIds.forEach(jid => {
          global.StorageService.update('jobs', jid, { status: 'Pending Assignment', driver_id: null, vehicle_id: null });
          global.StorageService.create('jobStatusLogs', {
            job_id: jid,
            time: global.StorageService.nowTimestamp(),
            event: `Displaced by Emergency Trip (${adminLabel}) — returned to Pending Assignment`
          }, 'JSL');
        });

        displacedRuns.forEach(c => {
          const run = c.is_projected ? global.DailyTransportEngine.materializeProjectedRun(c.id) : global.StorageService.getById('dailyTransportRuns', c.id);
          if (!run) return;
          const hist = [...(run.assignment_history || []), { id: `DAH-${Date.now()}`, type: 'Emergency', from_driver_id: run.driver_id, to_driver_id: null, reason: `Driver taken for an emergency trip: ${emergencyReason}`, changed_by: adminLabel, changed_at: global.StorageService.nowTimestamp() }];
          global.StorageService.update('dailyTransportRuns', run.id, { driver_id: null, status: 'Unassigned', driver_reason: `${global.StorageService.getDriverName(run.driver_id)} was taken for an emergency trip`, assignment_history: hist, overrides: { ...(run.overrides || {}), driver: true } });
        });

        const datesToCreate = (!isEdit && repeatCfg.enabled)
          ? generateRepeatOccurrences().map(o => o.date)
          : [trip.trip_date];

        const seriesId = (!isEdit && repeatCfg.enabled) ? `SER-${Date.now()}` : (trip.repeat_series_id || null);
        let lastCreatedId = null;

        datesToCreate.forEach(dStr => {
          const sDt = `${dStr}T${trip.start_time}`;
          const eDate = trip.end_time < trip.start_time ? global.ValidationService.addDaysToDate(dStr, 1) : dStr;
          const eDt = `${eDate}T${trip.end_time}`;

          const payload = {
            trip_type_id: trip.trip_type_id,
            vehicle_class: trip.vehicle_class,
            priority: trip.priority,
            source_type: trip.source_type || 'Direct Job',
            vehicle_request_id: trip.vehicle_request_id || null,
            repeat_series_id: seriesId,
            date: dStr,
            planned_start: sDt,
            expected_end: eDt,
            vehicle_id: trip.vehicle_id,
            driver_id: trip.driver_id,
            passenger_count: isGoods ? 0 : Number(trip.passenger_count || 1),
            passenger_name: isGoods ? '' : trip.passenger_name,
            contact_number: isGoods ? '' : trip.contact_number,
            flight_number: (!isGoods && isAirport) ? trip.flight_number : '',
            flight_datetime: (!isGoods && isAirport) ? trip.flight_datetime : '',
            goods_items: isGoods ? trip.goods_items : [],
            total_weight_kg: isGoods ? totalGoodsWeight : 0,
            start_location_id: trip.start_location_id,
            end_location_id: trip.end_location_id,
            destination_action: trip.destination_action,
            return_location_id: trip.destination_action === 'Return to Base' ? trip.return_location_id : null,
            instructions: trip.instructions,
            attachment: trip.attachment,
            status: 'Assigned'
          };

          let targetId;
          if (isEdit) {
            global.StorageService.update('jobs', existing.id, payload);
            targetId = existing.id;
            global.StorageService.setCollection('jobPickupPoints', global.StorageService.getAll('jobPickupPoints').filter(p => p.job_id !== targetId));
            global.StorageService.setCollection('jobTasks', global.StorageService.getAll('jobTasks').filter(t => t.job_id !== targetId));
            global.StorageService.create('jobStatusLogs', { job_id: targetId, time: global.StorageService.nowTimestamp(), event: `Updated by ${adminLabel}` }, 'JSL');
          } else {
            const num = nextTripNumber();
            const created = global.StorageService.create('jobs', {
              ...payload,
              job_number: num,
              trip_number: num,
              revised_end: null,
              actual_start: null,
              actual_end: null,
              created_by: adminLabel,
              cancel_reason: ''
            }, 'JOB');
            targetId = created.id;
            global.StorageService.create('jobStatusLogs', { job_id: targetId, time: global.StorageService.nowTimestamp(), event: `Trip Assigned by ${adminLabel} (${drvName})` }, 'JSL');
          }

          stops.forEach((s, idx) => {
            if (['Pickup', 'Start', 'Arrival', 'Pickup & Drop-off'].includes(s.activity)) {
              global.StorageService.create('jobPickupPoints', {
                job_id: targetId, sequence: idx + 1, location_id: s.location_id,
                instructions: s.description || s.activity, planned_time: s.planned_time || trip.start_time, reached_at: null, status: 'Pending'
              }, 'JPP');
            } else {
              global.StorageService.create('jobTasks', {
                job_id: targetId, sequence: idx + 1, location_id: s.location_id,
                description: s.description || s.activity, instructions: s.activity, planned_time: s.planned_time || trip.end_time,
                reached_at: null, completed_at: null, status: 'Pending'
              }, 'JTK');
            }
          });
          lastCreatedId = targetId;
          const tno = global.StorageService.getById('jobs', targetId).trip_number;
          const pick = driverList.find(x => x.driver.id === trip.driver_id);
          if (pick && pick.needsRelease) global.OpsService.createRelease(trip.driver_id, dStr, trip.start_time, trip.end_time, `${catName} ${tno}`, targetId);
          if (trip.priority === 'Emergency') {
            const oc = global.OpsService.getDriverOnCallAt(trip.driver_id, dStr, tmin(trip.start_time));
            if (oc) global.OpsService.logCallout({ rosterId: oc.id, driverId: trip.driver_id, vehicleId: trip.vehicle_id, date: dStr, time: trip.start_time, jobId: targetId, reason: trip.instructions || catName });
            global.OpsService.notifyEvent('emergency_trip', { driver_id: trip.driver_id }, `EMERGENCY ${tno}`, `EMERGENCY ${tno}: ${global.StorageService.getLocationName(trip.start_location_id)} to ${global.StorageService.getLocationName(trip.end_location_id)} at ${trip.start_time}.`);
          } else {
            global.OpsService.notifyEvent(isEdit ? 'trip_changed' : 'trip_assigned', { driver_id: trip.driver_id }, `Trip ${tno}`, `${tno}: ${catName} on ${global.ValidationService.formatDayShort(dStr)} at ${trip.start_time}. Pick up at ${global.StorageService.getLocationName(trip.start_location_id)}.`);
          }
        });

        global.NotificationService.notify('Trip Assigned', `${datesToCreate.length} trip(s) (${catName}) assigned to ${drvName}.`, 'job', lastCreatedId);
        global.ActivityLogService.log('Trip Sheet', isEdit ? 'Update' : 'Create', `${isEdit ? 'Updated' : 'Created'} ${datesToCreate.length} ${catName} trip(s)`, 'job', lastCreatedId, []);
        global.UI.toast(datesToCreate.length > 1 ? `${datesToCreate.length} repeating trips created.` : 'Trip saved & assigned.');
        global.Router.navigate(datesToCreate.length > 1 ? '/trip-sheets' : `/trip-sheets/detail/${lastCreatedId}`);
      }

      container.querySelector('#saveTripBtn').addEventListener('click', () => {
        sync();
        const errEl = container.querySelector('#tripFormErr');
        errEl.classList.add('d-none');

        if (!trip.trip_type_id || !trip.trip_date || !trip.start_time || !trip.end_time || !trip.vehicle_id || !trip.driver_id || !trip.start_location_id || !trip.end_location_id) {
          errEl.textContent = 'Please complete all required fields (*), including Vehicle and Driver.';
          errEl.classList.remove('d-none');
          return;
        }
        if (trip.destination_action === 'Return to Base' && !trip.return_location_id) {
          errEl.textContent = 'Return Location is required when Destination Action is Return to Base.';
          errEl.classList.remove('d-none');
          return;
        }
        if (!isGoods && (!trip.passenger_count || trip.passenger_count < 1)) {
          errEl.textContent = 'Number of Passengers is required for Passenger trips.';
          errEl.classList.remove('d-none');
          return;
        }
        if (isGoods && trip.goods_items.some(g => !g.material || (g.material === 'Other' && !g.custom_material) || !g.quantity)) {
          errEl.textContent = 'Each material item requires Material name, Quantity, and Unit.';
          errEl.classList.remove('d-none');
          return;
        }

        // Capacity validation
        const sv = global.StorageService.getById('vehicles', trip.vehicle_id);
        if (sv && !isGoods && Number(trip.passenger_count) > sv.passenger_capacity) {
          errEl.textContent = `Passenger count (${trip.passenger_count}) exceeds vehicle seating capacity (${sv.passenger_capacity} seats excluding driver).`;
          errEl.classList.remove('d-none');
          return;
        }
        if (sv && isGoods && totalGoodsWeight > 0 && sv.load_capacity_kg && totalGoodsWeight > sv.load_capacity_kg) {
          errEl.textContent = `Total weight (${totalGoodsWeight} kg) exceeds vehicle load capacity (${sv.load_capacity_kg} kg).`;
          errEl.classList.remove('d-none');
          return;
        }

        // Repeating trip validation
        if (!isEdit && repeatCfg.enabled) {
          const occs = generateRepeatOccurrences();
          if (!occs.length) {
            errEl.textContent = 'No valid repeat occurrences found in the selected date range.';
            errEl.classList.remove('d-none');
            return;
          }
          const bad = occs.filter(o => !o.ok);
          if (bad.length) {
            repeatCfg.preview = occs;
            renderForm();
            global.UI.toast(`Resolve ${bad.length} conflicting repeat date(s) before saving.`, 'danger');
            return;
          }
        }

        // Single-trip interval conflict check
        const sDt = `${trip.trip_date}T${trip.start_time}`;
        const eDate = trip.end_time < trip.start_time ? global.ValidationService.addDaysToDate(trip.trip_date, 1) : trip.trip_date;
        const eDt = `${eDate}T${trip.end_time}`;
        const conflicts = findTripConflicts(trip.vehicle_id, trip.driver_id, sDt, eDt, existing?.id || null);

        if (conflicts.length) {
          if (trip.priority !== 'Emergency') {
            errEl.textContent = `Busy at this time: ${conflicts.map(c => c.ref + ' (' + c.resource.toLowerCase() + ')').join(', ')}. Choose another driver, vehicle or time, or set the priority to Emergency.`;
            errEl.classList.remove('d-none');
            return;
          }
          const runVehicle = conflicts.find(c => c.type === 'run' && c.resource === 'Vehicle');
          if (runVehicle) {
            errEl.textContent = `The vehicle is on the staff run ${runVehicle.ref}. Choose another vehicle; staff runs keep their vehicle.`;
            errEl.classList.remove('d-none');
            return;
          }
          const displacedJobIds = conflicts.filter(c => c.type === 'job').map(c => c.id);
          const displacedRuns = conflicts.filter(c => c.type === 'run' && c.resource === 'Driver');
          global.UI.confirmDialog({
            title: 'Emergency: take the vehicle or driver?',
            message: `Busy at this time: ${conflicts.map(c => c.ref + ' (' + c.resource.toLowerCase() + ')').join(', ')}. ${displacedJobIds.length ? 'Those trips go back to "waiting for assignment". ' : ''}${displacedRuns.length ? 'The staff run goes back to "needs driver". ' : ''}Everything affected is listed in Needs attention.`,
            confirmLabel: 'Confirm emergency',
            confirmClass: 'btn-danger',
            requireReason: true,
            reasonLabel: 'Emergency reason*',
            onConfirm: (reason) => commitSingleOrSeries(displacedJobIds, displacedRuns, reason)
          });
          return;
        }

        commitSingleOrSeries([]);
      });
    }

    renderForm();
  }

  // Trip Detail
  function renderTripDetail({ container, params }) {
    const S = global.StorageService;
    const V = global.ValidationService;
    const esc = global.UI.esc;
    function adminLabel() { const a = global.AuthService.getCurrentAdmin(); return a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin'; }
    function log(jobId, event) { S.create('jobStatusLogs', { job_id: jobId, time: S.nowTimestamp(), event }, 'JSL'); }

    function onBehalf(title, onSave) {
      const { modalEl, modal } = global.UI.showModal({
        title,
        bodyHtml: `
          <div class="row g-2">
            <div class="col-5"><label class="form-label fw-semibold" for="obTime">Time*</label><input type="time" id="obTime" class="form-control" value="${esc(S.getNowTime())}"></div>
            <div class="col-7"><label class="form-label fw-semibold" for="obWhy">Why are you updating?*</label>
              <select id="obWhy" class="form-select"><option>Driver called in (phone has no data)</option><option>Driver's phone is off</option><option>No signal on the route</option><option>Driver forgot to tap</option></select></div>
          </div>
          <div class="small text-muted mt-2">Saved as "updated by admin" so reports show it was not tapped by the driver.</div>`,
        footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="obSave" class="btn btn-primary">Save</button>`
      });
      modalEl.querySelector('#obSave').addEventListener('click', () => {
        const t = modalEl.querySelector('#obTime').value;
        if (!t) return;
        onSave(t, modalEl.querySelector('#obWhy').value);
        modal.hide();
      });
    }

    function renderDetail() {
      const job = S.getById('jobs', params.id);
      if (!job) { global.UI.toast('Trip not found.', 'danger'); global.Router.navigate('/trip-sheets'); return; }
      const tripNo = job.trip_number || job.job_number;
      const cat = S.getById('tripTypes', job.trip_type_id);
      const isGoods = (job.vehicle_class || cat?.classification) === 'Goods';
      const veh = S.getById('vehicles', job.vehicle_id);
      const drv = job.driver_id ? S.getDriverWithUser(job.driver_id) : null;
      const points = [
        ...S.getAll('jobPickupPoints').filter(p => p.job_id === job.id).map(p => ({ ...p, kind: 'pickup', label: p.instructions || 'Pick-up' })),
        ...S.getAll('jobTasks').filter(t => t.job_id === job.id).map(t => ({ ...t, kind: 'task', label: t.description || t.instructions || 'Task' }))
      ].sort((a, b) => a.sequence - b.sequence);
      const logs = S.getAll('jobStatusLogs').filter(l => l.job_id === job.id).sort((a, b) => String(a.time).localeCompare(String(b.time)));
      const delays = S.getAll('jobDelays').filter(d => d.job_id === job.id);
      const locked = ['Completed', 'Cancelled'].includes(job.status);
      const req = job.vehicle_request_id ? S.getById('vehicleRequests', job.vehicle_request_id) : null;
      const callout = S.peek('onCallCallouts').find(c => c.job_id === job.id);
      const release = S.peek('driverReleases').find(r => r.job_id === job.id);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `${tripNo} · ${cat ? cat.name : 'Trip'}`,
          subtitle: `${V.formatDayLong(job.date)} · ${(job.planned_start || '').slice(11, 16)}–${(job.revised_end || job.expected_end || '').slice(11, 16)} · ${job.source_type === 'Vehicle Request' ? 'From a trip request' : 'Created by ' + (job.created_by || 'admin')}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Trip sheets', hash: '#/trip-sheets' }, { label: tripNo }],
          actionsHtml: `
            <button type="button" id="printTripBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-printer me-1"></i>Print</button>
            ${!locked ? `
              ${job.status !== 'On Trip' ? `<a href="#/trip-sheets/edit/${job.id}" class="btn btn-outline-primary btn-sm">Edit</a>` : ''}
              <button type="button" id="tripReassignBtn" class="btn ${job.driver_id && job.vehicle_id ? 'btn-outline-dark' : 'btn-warning'} btn-sm">${job.driver_id && job.vehicle_id ? 'Change driver / vehicle' : 'Assign driver / vehicle'}</button>
              ${job.status !== 'On Trip' ? '<button type="button" id="tripCancelBtn" class="btn btn-outline-danger btn-sm">Cancel trip</button>' : ''}` : ''}`
        })}
        ${!job.driver_id || !job.vehicle_id ? `<div class="alert alert-warning py-2">This trip is waiting for ${!job.driver_id && !job.vehicle_id ? 'a driver and a vehicle' : (!job.driver_id ? 'a driver' : 'a vehicle')}.</div>` : ''}
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Status</div>${global.UI.statusBadge(job.status)} ${job.priority === 'Emergency' ? global.UI.statusBadge('Emergency') : ''}${job.cancel_reason ? `<div class="small mt-1">${esc(job.cancel_reason)}</div>` : ''}</div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100 d-flex gap-2">${veh && veh.photo ? `<img src="${veh.photo}" alt="" class="veh-thumb">` : ''}<div><div class="small text-muted">Vehicle</div><div class="fw-bold">${esc(veh ? veh.make + ' ' + veh.model : '—')}</div><div class="small text-muted">${esc(veh ? veh.registration_number : '')}</div></div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Driver</div><div class="fw-bold">${esc(drv ? drv.full_name : 'Not assigned')}</div><div class="small text-muted">${esc(drv ? drv.phone || '' : '')}${release ? ' · released from production' : ''}</div></div></div>
          <div class="col-md-3"><div class="enterprise-card p-3 h-100"><div class="small text-muted">Planned / actual</div><div class="fw-bold tabular">${esc((job.planned_start || '').slice(11, 16))}–${esc((job.revised_end || job.expected_end || '').slice(11, 16))}${job.revised_end ? ' <span class="small text-warning-emphasis">(revised)</span>' : ''}</div><div class="small text-muted">Actual: ${job.actual_start ? esc(job.actual_start.slice(11, 16)) + '–' + esc(job.actual_end ? job.actual_end.slice(11, 16) : '…') : '—'}</div></div></div>
        </div>
        <div class="row g-3">
          <div class="col-lg-7">
            <div class="enterprise-card mb-3">
              <div class="p-3 border-bottom fw-bold">Route and tasks</div>
              <div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
                <thead><tr><th>#</th><th>Where</th><th>What</th><th>Planned</th><th>Reached / done</th>${!locked && job.driver_id ? '<th></th>' : ''}</tr></thead>
                <tbody>
                  <tr><td>—</td><td>${esc(S.getLocationName(job.start_location_id))}</td><td>Start</td><td class="tabular">${esc((job.planned_start || '').slice(11, 16))}</td><td class="tabular">${job.actual_start ? esc(job.actual_start.slice(11, 16)) : '—'}</td>${!locked && job.driver_id ? `<td class="text-end">${job.status === 'Assigned' ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="obStart">Mark started</button>' : ''}</td>` : ''}</tr>
                  ${points.map(p => `<tr><td>${p.sequence}</td><td>${esc(S.getLocationName(p.location_id))}</td><td>${esc(p.label)}</td><td class="tabular">${esc(p.planned_time || '—')}</td><td class="tabular">${esc(p.completed_at || p.reached_at || '—')}${p.updated_by_admin ? ' <span class="small text-muted">(by admin)</span>' : ''}</td>${!locked && job.driver_id ? `<td class="text-end">${!(p.completed_at || (p.kind === 'pickup' && p.reached_at)) ? `<button type="button" class="btn btn-sm btn-outline-secondary ob-point" data-kind="${p.kind}" data-id="${p.id}">${p.kind === 'task' ? 'Mark done' : 'Mark reached'}</button>` : ''}</td>` : ''}</tr>`).join('')}
                  <tr><td>—</td><td>${esc(S.getLocationName(job.end_location_id))}</td><td>${esc(job.destination_action || 'Complete at destination')}${job.return_location_id ? ` → ${esc(S.getLocationName(job.return_location_id))}` : ''}</td><td class="tabular">${esc((job.expected_end || '').slice(11, 16))}</td><td class="tabular">${job.actual_end ? esc(job.actual_end.slice(11, 16)) : '—'}</td>${!locked && job.driver_id ? `<td class="text-end">${job.status === 'On Trip' ? '<button type="button" class="btn btn-sm btn-outline-success" id="obDone">Mark job done</button>' : ''}</td>` : ''}</tr>
                </tbody></table></div>
              ${points.some(p => p.kind === 'task') ? '<div class="small text-muted p-2">The driver can do the tasks in any order and taps Job Done after each one.</div>' : ''}
            </div>
            ${isGoods ? `
              <div class="enterprise-card mb-3">
                <div class="p-3 border-bottom fw-bold">Goods</div>
                <div class="table-responsive"><table class="table table-sm mb-0"><thead><tr><th>Material</th><th>Quantity</th><th>Weight</th></tr></thead><tbody>
                  ${(job.goods_items || []).map(g => `<tr><td>${esc(g.material === 'Other' ? g.custom_material : g.material)}</td><td>${esc(g.quantity)} ${esc(g.unit)}</td><td>${g.weight_kg ? esc(g.weight_kg) + ' kg' : '—'}</td></tr>`).join('')}
                </tbody></table></div>
                <div class="p-3 border-top">
                  <div class="fw-semibold mb-1">Proof of delivery</div>
                  ${job.pod ? `<div class="d-flex gap-3 align-items-start"><img src="${job.pod.photo}" alt="Delivery note photo" style="width:180px;border-radius:8px;border:1px solid #e2e8f0"><div class="small"><div><strong>${esc(job.pod.note || '')}</strong></div><div>Received by: ${esc(job.pod.received_by || '—')}</div><div class="text-muted">${V.formatDateTimeDisplay(job.pod.time)}</div></div></div>` : `<div class="small text-muted">The driver adds a photo of the signed delivery note when he taps Job Done.${!locked ? ' <button type="button" class="btn btn-link btn-sm p-0" id="podBtn">Add it for him</button>' : ''}</div>`}
                </div>
              </div>` : `
              <div class="enterprise-card p-3 mb-3 small">
                <div class="fw-bold mb-1">Passengers</div>
                <div>${esc(job.passenger_count || 0)} passenger(s)${job.passenger_name ? ' · ' + esc(job.passenger_name) : ''}${job.contact_number ? ' · ' + esc(job.contact_number) : ''}</div>
                ${job.flight_number ? `<div>Flight ${esc(job.flight_number)}${job.flight_datetime ? ' · ' + V.formatDateTimeDisplay(job.flight_datetime) : ''}</div>` : ''}
                ${req ? `<div class="mt-1">From request <a href="#/vehicle-requests/detail/${req.id}">${esc(req.request_number)}</a> by ${esc(S.getUserFullName(req.requester_id))}. The requester sees the driver and vehicle in the app and can share them with a guest.</div>` : ''}
              </div>`}
            ${job.instructions ? `<div class="enterprise-card p-3 mb-3 small"><div class="fw-bold mb-1">Instructions</div>${esc(job.instructions)}${job.attachment ? `<div class="text-muted mt-1"><i class="bi bi-paperclip"></i> ${esc(job.attachment)}</div>` : ''}</div>` : ''}
          </div>
          <div class="col-lg-5">
            ${callout ? `<div class="alert alert-warning small">On-call call-out logged for ${esc(S.getDriverName(callout.driver_id))} at ${esc(callout.time)}.</div>` : ''}
            ${delays.length ? `<div class="enterprise-card p-3 mb-3 small"><div class="fw-bold mb-1">Delays</div>${delays.map(d => `<div>${V.formatDateTimeDisplay(d.reported_at)} · ${esc(d.reason)} (+${d.estimated_minutes} min, new end ${esc(d.revised_end || '—')})</div>`).join('')}</div>` : ''}
            <div class="enterprise-card p-3 small">
              <div class="fw-bold mb-2">Trip log</div>
              <ul class="list-unstyled mb-0">${logs.map(l => `<li class="py-1 border-bottom"><span class="text-muted me-2">${V.formatDateTimeDisplay(l.time)}</span>${esc(l.event)}</li>`).join('') || '<li class="text-muted">No events yet.</li>'}</ul>
            </div>
          </div>
        </div>
        ${!locked && job.driver_id ? `
          <div class="mt-3 p-3 border rounded bg-light-subtle d-flex flex-wrap justify-content-between align-items-center gap-2 small">
            <div><span class="proto-pill me-2">DRIVER APP (DEMO)</span>Show what happens when the driver taps on his phone.</div>
            <div class="d-flex gap-2">
              ${job.status === 'Assigned' ? '<button type="button" id="simStart" class="btn btn-sm btn-outline-primary">Driver taps Start</button>' : ''}
              <button type="button" id="simDone" class="btn btn-sm btn-outline-success">Driver taps Job Done</button>
            </div>
          </div>` : ''}`;

      const refresh = () => { global.AppUI.refreshTopbarBadges(); renderDetail(); };
      container.querySelector('#printTripBtn').addEventListener('click', () => window.print());
      container.querySelector('#tripReassignBtn')?.addEventListener('click', () => openReassignTripModal(job, renderDetail));
      container.querySelector('#tripCancelBtn')?.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: `Cancel ${tripNo}?`, message: `Cancel this trip? The driver${job.passenger_count ? ' and passengers are' : ' is'} notified.`, confirmLabel: 'Cancel trip', confirmClass: 'btn-danger', requireReason: true,
          onConfirm: reason => {
            S.update('jobs', job.id, { status: 'Cancelled', cancel_reason: reason });
            log(job.id, `Cancelled by ${adminLabel()}: ${reason}`);
            global.OpsService.notifyEvent('trip_cancelled', { driver_id: job.driver_id }, `${tripNo} cancelled`, `${tripNo} on ${V.formatDayShort(job.date)} is cancelled: ${reason}`);
            global.ActivityLogService.log('Trip Sheet', 'Cancel', `Cancelled ${tripNo}: ${reason}`, 'job', job.id, []);
            global.UI.toast('Trip cancelled.');
            refresh();
          }
        });
      });
      container.querySelector('#obStart')?.addEventListener('click', () => onBehalf('Mark trip started', (t, why) => {
        S.update('jobs', job.id, { status: 'On Trip', actual_start: `${job.date}T${t}` });
        if (global.RequestService) global.RequestService.onTripStarted(job.id, { at: `${job.date}T${t}` });
        log(job.id, `Started at ${t}, updated by ${adminLabel()} (${why})`);
        refresh();
      }));
      container.querySelectorAll('.ob-point').forEach(b => b.addEventListener('click', () => onBehalf(b.dataset.kind === 'task' ? 'Mark task done' : 'Mark reached', (t, why) => {
        const coll = b.dataset.kind === 'task' ? 'jobTasks' : 'jobPickupPoints';
        const patch = b.dataset.kind === 'task' ? { reached_at: t, completed_at: t, status: 'Completed', updated_by_admin: true } : { reached_at: t, status: 'Reached', updated_by_admin: true };
        S.update(coll, b.dataset.id, patch);
        if (b.dataset.kind === 'task' && global.RequestService) global.RequestService.applyTaskOutcome(b.dataset.id, { outcome: 'done' }, { stamp: `${job.date}T${t}:00`, date: job.date, time: t }, adminLabel());
        if (job.status === 'Assigned') { S.update('jobs', job.id, { status: 'On Trip', actual_start: `${job.date}T${t}` }); if (global.RequestService) global.RequestService.onTripStarted(job.id, { at: `${job.date}T${t}` }); }
        log(job.id, `${b.dataset.kind === 'task' ? 'Task done' : 'Reached'} at ${t}, updated by ${adminLabel()} (${why})`);
        refresh();
      })));
      container.querySelector('#obDone')?.addEventListener('click', () => onBehalf('Mark job done', (t, why) => {
        S.update('jobs', job.id, { status: 'Completed', actual_end: `${job.date}T${t}` });
        if (global.RequestService) global.RequestService.onTripFinished(job.id, null, { at: `${job.date}T${t}` });
        log(job.id, `Job Done at ${t}, updated by ${adminLabel()} (${why})`);
        refresh();
      }));
      container.querySelector('#podBtn')?.addEventListener('click', () => {
        const { modalEl, modal } = global.UI.showModal({
          title: 'Add proof of delivery',
          bodyHtml: `<label class="form-label fw-semibold" for="podFile">Photo of the delivery note</label><input type="file" id="podFile" accept="image/*" class="form-control mb-2"><label class="form-label fw-semibold" for="podBy">Received by*</label><input type="text" id="podBy" class="form-control mb-2" placeholder="Name of the person who received it"><label class="form-label fw-semibold" for="podNote">Note</label><input type="text" id="podNote" class="form-control">`,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="podSave" class="btn btn-primary">Save</button>`
        });
        modalEl.querySelector('#podSave').addEventListener('click', () => {
          const by = modalEl.querySelector('#podBy').value.trim();
          if (!by) { global.UI.toast('Enter who received the goods.', 'danger'); return; }
          const save = (photo) => {
            S.update('jobs', job.id, { pod: { photo: photo || 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#f1f5f9"/><text x="160" y="105" text-anchor="middle" font-family="Arial" font-size="14" fill="#64748b">Delivery note</text></svg>'), received_by: by, note: modalEl.querySelector('#podNote').value.trim(), time: S.nowTimestamp(), added_by_admin: true } });
            log(job.id, `Proof of delivery added by ${adminLabel()}`);
            modal.hide();
            refresh();
          };
          const f = modalEl.querySelector('#podFile').files[0];
          if (f && f.size < 400000) { const rd = new FileReader(); rd.onload = e => save(e.target.result); rd.readAsDataURL(f); } else save(null);
        });
      });
      container.querySelector('#simStart')?.addEventListener('click', () => {
        S.update('jobs', job.id, { status: 'On Trip', actual_start: `${job.date}T${S.getNowTime()}` });
        if (global.RequestService) global.RequestService.onTripStarted(job.id);
        log(job.id, 'Driver tapped Start');
        refresh();
      });
      container.querySelector('#simDone')?.addEventListener('click', () => {
        S.batch(() => {
          points.forEach(p => S.update(p.kind === 'task' ? 'jobTasks' : 'jobPickupPoints', p.id, p.kind === 'task' ? { reached_at: p.planned_time, completed_at: p.planned_time, status: 'Completed' } : { reached_at: p.planned_time, status: 'Reached' }));
          S.update('jobs', job.id, { status: 'Completed', actual_start: job.actual_start || job.planned_start, actual_end: job.revised_end || job.expected_end });
          if (global.RequestService) global.RequestService.onTripFinished(job.id, null, { at: job.revised_end || job.expected_end });
        });
        log(job.id, 'Driver tapped Job Done; trip completed');
        refresh();
      });
    }
    renderDetail();
  }

  global.Router.register('/trip-sheets', renderTripSheetList);
  global.Router.register('/trip-sheets/add', renderTripForm);
  global.Router.register('/trip-sheets/edit/:id', renderTripForm);
  global.Router.register('/trip-sheets/detail/:id', renderTripDetail);

  // Legacy #/jobs aliases
  global.Router.register('/jobs', renderTripSheetList);
  global.Router.register('/jobs/add', renderTripForm);
  global.Router.register('/jobs/edit/:id', renderTripForm);
  global.Router.register('/jobs/detail/:id', renderTripDetail);

  global.TripSheetHelpers = { findTripConflicts, evaluateVehicleForTrip, evaluateDriverForTrip };
})(window);
