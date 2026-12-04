(function (global) {
  'use strict';

  function openApproveRequestModal(req, onDone) {
    if (req.status !== 'Pending' || req.linked_job_id) {
      global.UI.toast('This request has already been processed.', 'warning');
      return;
    }

    const emp = global.StorageService.getById('users', req.requester_id);
    const cat = global.StorageService.getById('tripTypes', req.trip_type_id);
    const vClass = cat ? (cat.classification || 'Passenger') : 'Passenger';
    const isAirport = cat && /airport/i.test(cat.name);

    const initStart = (req.requested_start || '').slice(0, 16);
    const initEnd = (req.requested_end || '').slice(0, 16);

    const { modalEl, modal } = global.UI.showModal({
      title: `Approve Vehicle Request — ${req.request_number}`,
      size: 'modal-lg',
      bodyHtml: `
        <div class="p-2 border rounded bg-light-subtle small mb-3">
          <div class="row g-2">
            <div class="col-md-4"><span class="text-muted">Employee:</span> <div class="fw-semibold">${emp ? global.UI.esc(emp.first_name + ' ' + emp.last_name + ' (' + emp.employee_id + ')') : '—'}</div></div>
            <div class="col-md-4"><span class="text-muted">Trip Category:</span> <div class="fw-semibold">${global.UI.esc(cat ? cat.name : '—')} (${vClass})</div></div>
            <div class="col-md-4"><span class="text-muted">Route:</span> <div class="fw-semibold">${global.UI.esc(global.StorageService.getLocationName(req.pickup_location_id))} &rarr; ${global.UI.esc(global.StorageService.getLocationName(req.drop_location_id))}</div></div>
          </div>
        </div>
        ${(req.goods_items || []).length ? `<div class="small mb-2"><strong>Goods:</strong> ${(req.goods_items || []).map(g => `${global.UI.esc(g.material)} ${global.UI.esc(g.quantity)} ${global.UI.esc(g.unit)}${g.weight_kg ? ' (' + g.weight_kg + ' kg)' : ''}`).join(', ')}</div>` : ''}
        <div id="aprErr" class="alert alert-danger py-2 small d-none"></div>
        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold">Confirmed Start*</label>
            <input type="datetime-local" id="aprStart" class="form-control" value="${global.UI.esc(initStart)}">
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Expected End*</label>
            <input type="datetime-local" id="aprEnd" class="form-control" value="${global.UI.esc(initEnd)}">
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Passenger Count*</label>
            <input type="number" min="1" id="aprPax" class="form-control" value="${req.passengers || 1}">
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Assign Vehicle (${vClass})*</label>
            <select id="aprVeh" class="form-select"></select>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Assign Driver*</label>
            <select id="aprDrv" class="form-select"></select>
          </div>
          ${isAirport ? `
            <div class="col-md-6">
              <label class="form-label fw-semibold">Flight Number</label>
              <input type="text" id="aprFlight" class="form-control" placeholder="e.g. EK-512">
            </div>
          ` : ''}
          <div class="col-12">
            <label class="form-label fw-semibold">Approval Remarks</label>
            <input type="text" id="aprRemarks" class="form-control" placeholder="Optional approval remarks">
          </div>
        </div>
      `,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="aprConfirmBtn" class="btn btn-success">Approve &amp; Create Trip</button>`
    });

    function refreshResources() {
      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      const pax = Number(modalEl.querySelector('#aprPax').value || 1);
      const dateStr = (sDt || '').slice(0, 10);

      const vehSel = modalEl.querySelector('#aprVeh');
      const prevVeh = vehSel.value;
      const weight = (req.goods_items || []).reduce((a, g) => a + (Number(g.weight_kg) || 0), 0);
      const vehEvals = global.StorageService.getAll('vehicles').map(v =>
        global.TripSheetHelpers.evaluateVehicleForTrip(v, sDt, eDt, vClass, vClass === 'Goods' ? 0 : pax, weight, null)
      );
      vehSel.innerHTML = `<option value="">Select eligible vehicle...</option>` + vehEvals.map(ev => `
        <option value="${ev.vehicle.id}" ${prevVeh === ev.vehicle.id ? 'selected' : ''} ${!ev.available ? 'disabled' : ''}>
          ${global.UI.esc(ev.vehicle.registration_number + ' · ' + ev.vehicle.make + ' ' + ev.vehicle.model)} (${ev.vehicle.passenger_capacity} seats)${!ev.available ? ' — ' + global.UI.esc(ev.reasons.join(', ')) : ''}
        </option>
      `).join('');

      const selVeh = global.StorageService.getById('vehicles', vehSel.value);
      const reqLic = selVeh ? selVeh.licence_category : null;
      const drvSel = modalEl.querySelector('#aprDrv');
      const prevDrv = drvSel.value;
      const sw = sDt && eDt ? { s: global.ValidationService.timeToMinutes(sDt.slice(11, 16)), e: global.ValidationService.timeToMinutes(eDt.slice(11, 16)) + global.StorageService.daysBetween(sDt.slice(0, 10), eDt.slice(0, 10)) * 1440 } : { s: null, e: null };
      const drvEvals = global.OpsService.suggestDrivers({ date: dateStr, start: sw.s, end: sw.e, licence: reqLic, vehicleId: vehSel.value })
        .map(sg => ({ driver: sg.driver, available: sg.ok, reasons: sg.reasons, tags: sg.tags, needsRelease: sg.needsRelease }));
      drvSel.innerHTML = `<option value="">Select eligible driver...</option>` + drvEvals.map(ed => `
        <option value="${ed.driver.id}" ${prevDrv === ed.driver.id ? 'selected' : ''} ${!ed.available ? 'disabled' : ''}>
          ${global.UI.esc(global.UI.suggestionOptionText(ed.driver.full_name, { ok: ed.available, reasons: ed.reasons, tags: ed.tags }))}
        </option>
      `).join('');
    }

    ['#aprStart', '#aprEnd', '#aprPax', '#aprVeh'].forEach(sel => {
      modalEl.querySelector(sel).addEventListener('change', refreshResources);
    });
    refreshResources();

    modalEl.querySelector('#aprConfirmBtn').addEventListener('click', () => {
      // Re-check latest status in StorageService to prevent duplicate approvals
      const latestReq = global.StorageService.getById('vehicleRequests', req.id);
      if (!latestReq || latestReq.status !== 'Pending' || latestReq.linked_job_id) {
        global.UI.toast('Request was already approved or processed.', 'danger');
        modal.hide();
        return;
      }

      const sDt = modalEl.querySelector('#aprStart').value;
      const eDt = modalEl.querySelector('#aprEnd').value;
      const pax = Number(modalEl.querySelector('#aprPax').value || 1);
      const vid = modalEl.querySelector('#aprVeh').value;
      const did = modalEl.querySelector('#aprDrv').value;
      const remarks = modalEl.querySelector('#aprRemarks').value.trim();
      const flightNo = modalEl.querySelector('#aprFlight')?.value.trim() || '';
      const errEl = modalEl.querySelector('#aprErr');

      if (!sDt || !eDt || !vid || !did || eDt <= sDt) {
        errEl.textContent = 'Confirmed start, valid expected end, vehicle, and driver are required.';
        errEl.classList.remove('d-none');
        return;
      }

      const conflicts = global.TripSheetHelpers.findTripConflicts(vid, did, sDt, eDt, null);
      if (conflicts.length) {
        errEl.textContent = `Conflict detected: ${conflicts.map(c => c.ref + ' (' + c.resource + ')').join(', ')}.`;
        errEl.classList.remove('d-none');
        return;
      }

      const admin = global.AuthService.getCurrentAdmin();
      const adminName = admin ? `${admin.first_name} ${admin.last_name}` : 'Admin';
      const nowTs = global.StorageService.nowTimestamp();
      let maxNo = 1000;
      global.StorageService.peek('jobs').forEach(j => { const m = String(j.trip_number || '').match(/^TRP-(\d+)$/); if (m) maxNo = Math.max(maxNo, Number(m[1])); });
      const tripNum = `TRP-${maxNo + 1}`;

      const createdTrip = global.StorageService.create('jobs', {
        job_number: tripNum,
        trip_number: tripNum,
        trip_type_id: req.trip_type_id,
        vehicle_class: vClass,
        priority: cat ? (cat.default_priority || 'Normal') : 'Normal',
        source_type: 'Vehicle Request',
        vehicle_request_id: req.id,
        date: sDt.slice(0, 10),
        planned_start: sDt,
        expected_end: eDt,
        revised_end: null,
        actual_start: null,
        actual_end: null,
        vehicle_id: vid,
        driver_id: did,
        passenger_count: vClass === 'Goods' ? 0 : pax,
        goods_items: req.goods_items || [],
        total_weight_kg: (req.goods_items || []).reduce((a, g) => a + (Number(g.weight_kg) || 0), 0),
        passenger_name: emp ? `${emp.first_name} ${emp.last_name}`.trim() : '',
        contact_number: emp ? (emp.phone || '') : '',
        flight_number: flightNo,
        start_location_id: req.pickup_location_id,
        end_location_id: req.drop_location_id,
        destination_action: 'Complete at Destination',
        return_location_id: null,
        instructions: req.instructions || req.purpose || '',
        attachment: '',
        status: 'Assigned',
        created_by: adminName,
        cancel_reason: ''
      }, 'JOB');

      global.StorageService.create('jobStatusLogs', {
        job_id: createdTrip.id,
        time: nowTs,
        event: `Trip created & assigned via Vehicle Request ${req.request_number} approval by ${adminName}`
      }, 'JSL');

      global.StorageService.update('vehicleRequests', req.id, {
        status: 'Approved',
        reviewed_by: adminName,
        reviewed_at: nowTs,
        approval_remarks: remarks || 'Approved by Admin',
        linked_job_id: createdTrip.id
      });

      const drvName = global.StorageService.getDriverWithUser(did)?.full_name || '';
      global.NotificationService.notify('Vehicle request approved', `${req.request_number} approved by ${adminName}. Linked trip ${tripNum} created.`, 'vehicleRequest', req.id);
      global.NotificationService.notify('Trip Assigned', `${tripNum} assigned to ${drvName}.`, 'job', createdTrip.id);
      const vehObj = global.StorageService.getById('vehicles', vid);
      const drvObj = global.StorageService.getDriverWithUser(did);
      global.OpsService.notifyEvent('request_approved', { user_id: req.requester_id }, `Request ${req.request_number} approved`, `Your request ${req.request_number} is approved. Driver ${drvName} (${drvObj ? drvObj.phone : ''}), vehicle ${vehObj ? vehObj.registration_number + ' ' + vehObj.make + ' ' + vehObj.model : ''}. You can share these details with your guest.`);
      global.OpsService.notifyEvent('trip_assigned', { driver_id: did }, `Trip ${tripNum}`, `${tripNum}: ${cat ? cat.name : 'Trip'} on ${global.ValidationService.formatDayShort(sDt.slice(0, 10))} at ${sDt.slice(11, 16)}.`);
      const sug = global.TripSheetHelpers.evaluateDriverForTrip(global.StorageService.getDriverWithUser(did), null, sDt.slice(0, 10), sDt, eDt, createdTrip.id);
      if (sug && sug.needsRelease) global.OpsService.createRelease(did, sDt.slice(0, 10), sDt.slice(11, 16), eDt.slice(11, 16), `Trip ${tripNum}`, createdTrip.id);
      global.ActivityLogService.log('Vehicle Requests', 'Approve', `Approved ${req.request_number} and created trip ${tripNum}`, 'vehicleRequest', req.id, [
        { field: 'Status', previous: 'Pending', updated: 'Approved' },
        { field: 'Linked Trip', previous: '—', updated: tripNum }
      ]);

      modal.hide();
      global.UI.toast(`Request ${req.request_number} approved. Trip ${tripNum} created.`);
      if (onDone) onDone();
    });
  }

  function openRejectRequestModal(req, onDone) {
    if (req.status !== 'Pending') {
      global.UI.toast('Only Pending requests can be rejected.', 'warning');
      return;
    }
    global.UI.confirmDialog({
      title: `Reject Vehicle Request — ${req.request_number}`,
      message: `Reject vehicle request ${req.request_number} from ${global.StorageService.getUserFullName(req.requester_id)}? No trip will be created.`,
      confirmLabel: 'Reject Request',
      confirmClass: 'btn-danger',
      requireReason: true,
      reasonLabel: 'Rejection Reason*',
      reasonPlaceholder: 'Enter mandatory rejection reason...',
      onConfirm: reason => {
        const admin = global.AuthService.getCurrentAdmin();
        const adminName = admin ? `${admin.first_name} ${admin.last_name}` : 'Admin';
        const nowTs = global.StorageService.nowTimestamp();
        global.StorageService.update('vehicleRequests', req.id, {
          status: 'Rejected',
          rejection_reason: reason,
          reviewed_by: adminName,
          reviewed_at: nowTs
        });
        global.NotificationService.notify('Vehicle request rejected', `${req.request_number} was rejected by ${adminName}: ${reason}`, 'vehicleRequest', req.id);
        global.ActivityLogService.log('Vehicle Requests', 'Reject', `Rejected ${req.request_number}: ${reason}`, 'vehicleRequest', req.id, [
          { field: 'Status', previous: 'Pending', updated: 'Rejected' }
        ]);
        global.UI.toast(`Request ${req.request_number} rejected.`);
        if (onDone) onDone();
      }
    });
  }

  // SCREEN 48: Vehicle Request List
  global.Router.register('/vehicle-requests', ({ container, query }) => {
    let state = {
      query: '',
      requester: 'All',
      date: '',
      status: (query && query.get('status')) || 'All',
      tripType: 'All',
      page: 1
    };

    function render() {
      const requests = global.StorageService.withNewestFirst(global.StorageService.getAll('vehicleRequests'));
      const users = global.StorageService.getAll('users');
      const tripTypes = global.StorageService.getAll('tripTypes');

      const filtered = requests.filter(r => {
        if (state.requester !== 'All' && r.requester_id !== state.requester) return false;
        if (state.status !== 'All' && r.status !== state.status) return false;
        if (state.tripType !== 'All' && r.trip_type_id !== state.tripType) return false;
        if (state.date && !r.requested_start.startsWith(state.date)) return false;
        if (state.query && !`${r.request_number} ${r.purpose}`.toLowerCase().includes(state.query.toLowerCase())) return false;
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 8);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Trip requests',
          subtitle: 'Requests come from the app (employees, production managers, management). Approving one creates the trip sheet and tells the requester who is coming.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle Requests' }],
          actionsHtml: `<button type="button" id="exportReqBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>`
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="reqSearch" class="form-control form-control-sm" placeholder="Request number or purpose" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Requester</label>
              <select id="reqUserF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${users.filter(u => global.StorageService.roleCan(u.role, 'request_vehicle') || global.StorageService.peek('vehicleRequests').some(r => r.requester_id === u.id)).map(u => `<option value="${u.id}" ${state.requester === u.id ? 'selected' : ''}>${global.UI.esc(u.first_name + ' ' + u.last_name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Date</label>
              <input type="date" id="reqDateF" class="form-control form-control-sm" value="${global.UI.esc(state.date)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Trip Category</label>
              <select id="reqTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${tripTypes.map(t => `<option value="${t.id}" ${state.tripType === t.id ? 'selected' : ''}>${global.UI.esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Status</label>
              <select id="reqStatusF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Pending" ${state.status === 'Pending' ? 'selected' : ''}>Pending</option>
                <option value="Approved" ${state.status === 'Approved' ? 'selected' : ''}>Approved</option>
                <option value="Rejected" ${state.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
                <option value="Cancelled" ${state.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </div>
            <div class="col-md-1">
              <button type="button" id="reqReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr><th>Request</th><th>Employee</th><th>Category / Purpose</th><th>Pickup &rarr; drop</th><th>Date / time</th><th>Pax</th><th>Status</th><th>Reviewed by</th><th>Trip</th><th>Actions</th></tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(r => {
                  const linkedTrip = r.linked_job_id ? global.StorageService.getById('jobs', r.linked_job_id) : null;
                  return `
                    <tr>
                      <td class="fw-semibold"><code>${global.UI.esc(r.request_number)}</code></td>
                      <td>${global.UI.esc(global.StorageService.getUserFullName(r.requester_id))}</td>
                      <td>${global.UI.esc(global.StorageService.getTripTypeName(r.trip_type_id))}<div class="small text-muted">${global.UI.esc(r.purpose)}</div></td>
                      <td>${global.UI.esc(global.StorageService.getLocationName(r.pickup_location_id))} &rarr; ${global.UI.esc(global.StorageService.getLocationName(r.drop_location_id))}</td>
                      <td class="small">${global.ValidationService.formatDateTimeDisplay(r.requested_start)}</td>
                      <td>${r.passengers}</td>
                      <td>${global.UI.statusBadge(r.status)}</td>
                      <td class="small">${global.UI.esc(r.reviewed_by || '—')}</td>
                      <td>${linkedTrip ? `<a href="#/trip-sheets/detail/${linkedTrip.id}" class="text-decoration-none fw-semibold">${global.UI.esc(linkedTrip.trip_number || linkedTrip.job_number)}</a>` : '—'}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <a href="#/vehicle-requests/detail/${r.id}" class="btn btn-outline-secondary">Open</a>
                          ${r.status === 'Pending' ? `
                            <button type="button" class="btn btn-success vr-approve-btn" data-id="${r.id}">Approve</button>
                            <button type="button" class="btn btn-outline-danger vr-reject-btn" data-id="${r.id}">Reject</button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="10">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#reqSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqUserF').addEventListener('change', e => { state.requester = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqDateF').addEventListener('change', e => { state.date = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqTypeF').addEventListener('change', e => { state.tripType = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqStatusF').addEventListener('change', e => { state.status = e.target.value; state.page = 1; render(); });
      container.querySelector('#reqReset').addEventListener('click', () => { state = { query: '', requester: 'All', date: '', status: 'All', tripType: 'All', page: 1 }; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));

      container.querySelectorAll('.vr-approve-btn').forEach(b => b.addEventListener('click', () => {
        const req = global.StorageService.getById('vehicleRequests', b.getAttribute('data-id'));
        if (req) openApproveRequestModal(req, render);
      }));
      container.querySelectorAll('.vr-reject-btn').forEach(b => b.addEventListener('click', () => {
        const req = global.StorageService.getById('vehicleRequests', b.getAttribute('data-id'));
        if (req) openRejectRequestModal(req, render);
      }));

      container.querySelector('#exportReqBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_vehicle_requests.xlsx', 'Requests', filtered, [
          { label: 'Request', key: 'request_number' },
          { label: 'Employee', value: r => global.StorageService.getUserFullName(r.requester_id) },
          { label: 'Trip Category', value: r => global.StorageService.getTripTypeName(r.trip_type_id) },
          { label: 'Purpose', key: 'purpose' },
          { label: 'Start', key: 'requested_start' },
          { label: 'Status', key: 'status' },
          { label: 'Linked Trip', key: 'linked_job_id' }
        ]);
      });
    }

    render();
  });

  // SCREEN 49: Vehicle Request Detail
  global.Router.register('/vehicle-requests/detail/:id', ({ container, params }) => {
    function renderDetail() {
      const r = global.StorageService.getById('vehicleRequests', params.id);
      if (!r) {
        global.UI.toast('Vehicle request not found.', 'danger');
        global.Router.navigate('/vehicle-requests');
        return;
      }

      const emp = global.StorageService.getById('users', r.requester_id);
      const linkedJob = r.linked_job_id ? global.StorageService.getById('jobs', r.linked_job_id) : null;
      const tripNo = linkedJob ? (linkedJob.trip_number || linkedJob.job_number) : '';

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `Trip request ${r.request_number}`,
          subtitle: 'Approve to create the trip sheet, or reject with a reason. The requester is told either way.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle Requests', hash: '#/vehicle-requests' }, { label: r.request_number }],
          actionsHtml: `
            <a href="#/vehicle-requests" class="btn btn-outline-secondary btn-sm">Back to list</a>
            ${r.status === 'Pending' ? `
              <button type="button" id="vrdApproveBtn" class="btn btn-success btn-sm">Approve</button>
              <button type="button" id="vrdRejectBtn" class="btn btn-danger btn-sm">Reject</button>
            ` : ''}
            ${linkedJob ? `<a href="#/trip-sheets/detail/${linkedJob.id}" class="btn btn-primary btn-sm">Open Trip (${global.UI.esc(tripNo)})</a>` : ''}
            ${['Pending', 'Approved'].includes(r.status) ? `<button type="button" id="vrdCancelBtn" class="btn btn-outline-danger btn-sm">Cancel request</button>` : ''}
          `
        })}

        <div class="enterprise-card p-4 mb-3">
          <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
            <h5 class="fw-bold mb-0">${global.UI.esc(r.request_number)} &middot; ${global.UI.esc(global.StorageService.getTripTypeName(r.trip_type_id))}</h5>
            ${global.UI.statusBadge(r.status)}
          </div>
          <div class="row g-3 small">
            <div class="col-md-4"><div class="text-muted">Requested by</div><div class="fw-semibold">${emp ? global.UI.esc(emp.first_name + ' ' + emp.last_name + ' (' + emp.employee_id + ')') : '—'}</div></div>
            <div class="col-md-4"><div class="text-muted">Requested start</div><div class="fw-semibold">${global.ValidationService.formatDateTimeDisplay(r.requested_start)}</div></div>
            <div class="col-md-4"><div class="text-muted">Requested end</div><div class="fw-semibold">${global.ValidationService.formatDateTimeDisplay(r.requested_end)}</div></div>
            <div class="col-md-4"><div class="text-muted">Pickup &rarr; Drop</div><div class="fw-semibold">${global.UI.esc(global.StorageService.getLocationName(r.pickup_location_id))} &rarr; ${global.UI.esc(global.StorageService.getLocationName(r.drop_location_id))}</div></div>
            <div class="col-md-4"><div class="text-muted">Passengers</div><div class="fw-semibold">${r.passengers}</div></div>
            <div class="col-md-4"><div class="text-muted">Guest</div><div class="fw-semibold">${global.UI.esc(r.guest_details || '—')}</div></div>
            <div class="col-md-6"><div class="text-muted">Purpose</div><div>${global.UI.esc(r.purpose)}</div></div>
            <div class="col-md-6"><div class="text-muted">Instructions</div><div>${global.UI.esc(r.instructions || '—')}</div></div>
            ${(r.goods_items || []).length ? `<div class="col-12"><div class="text-muted">Goods</div><div>${(r.goods_items || []).map(g => `${global.UI.esc(g.material)}: ${global.UI.esc(g.quantity)} ${global.UI.esc(g.unit)}${g.weight_kg ? ' (' + g.weight_kg + ' kg)' : ''}`).join('; ')}</div></div>` : ''}
            ${r.cancel_reason ? `<div class="col-12"><div class="text-muted">Cancelled</div><div>${global.UI.esc(r.cancel_reason)}</div></div>` : ''}
            <div class="col-md-4"><div class="text-muted">Reviewed by</div><div class="fw-semibold">${global.UI.esc(r.reviewed_by || '—')}</div></div>
            <div class="col-md-4"><div class="text-muted">Reviewed at</div><div>${global.ValidationService.formatDateTimeDisplay(r.reviewed_at)}</div></div>
            <div class="col-md-4"><div class="text-muted">${r.status === 'Rejected' ? 'Rejection Reason' : 'Approval Remarks'}</div><div>${global.UI.esc(r.rejection_reason || r.approval_remarks || '—')}</div></div>
          </div>
        </div>

        ${linkedJob ? `
          <div class="enterprise-card p-4">
            <h6 class="fw-bold mb-3">Linked Trip Sheet</h6>
            <div class="table-responsive">
              <table class="table table-enterprise table-sm mb-0">
                <thead><tr><th>Trip Number</th><th>Vehicle</th><th>Driver</th><th>Trip Status</th><th>Actions</th></tr></thead>
                <tbody>
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(tripNo)}</td>
                    <td>${global.UI.esc(global.StorageService.getVehicleFullLabel(linkedJob.vehicle_id))}</td>
                    <td>${global.UI.esc(linkedJob.driver_id ? global.StorageService.getDriverWithUser(linkedJob.driver_id)?.full_name : 'Unassigned')}</td>
                    <td>${global.UI.statusBadge(linkedJob.status)}</td>
                    <td><a href="#/trip-sheets/detail/${linkedJob.id}" class="btn btn-sm btn-outline-primary">View Trip Detail</a></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}
      `;

      container.querySelector('#vrdApproveBtn')?.addEventListener('click', () => openApproveRequestModal(r, renderDetail));
      container.querySelector('#vrdRejectBtn')?.addEventListener('click', () => openRejectRequestModal(r, renderDetail));
      container.querySelector('#vrdCancelBtn')?.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: `Cancel ${r.request_number}?`, message: `The requester asked to cancel${linkedJob && !['Completed', 'Cancelled', 'On Trip'].includes(linkedJob.status) ? '; the linked trip ' + tripNo + ' is cancelled too and the driver is told' : ''}.`,
          confirmLabel: 'Cancel request', confirmClass: 'btn-danger', requireReason: true,
          onConfirm: reason => {
            global.StorageService.update('vehicleRequests', r.id, { status: 'Cancelled', cancel_reason: reason });
            if (linkedJob && !['Completed', 'Cancelled', 'On Trip'].includes(linkedJob.status)) {
              global.StorageService.update('jobs', linkedJob.id, { status: 'Cancelled', cancel_reason: `Request cancelled: ${reason}` });
              global.StorageService.create('jobStatusLogs', { job_id: linkedJob.id, time: global.StorageService.nowTimestamp(), event: `Cancelled because request ${r.request_number} was cancelled: ${reason}` }, 'JSL');
              global.OpsService.notifyEvent('trip_cancelled', { driver_id: linkedJob.driver_id }, `${tripNo} cancelled`, `${tripNo} is cancelled: ${reason}`);
            }
            global.ActivityLogService.log('Vehicle Requests', 'Cancel', `Cancelled ${r.request_number}: ${reason}`, 'vehicleRequest', r.id, []);
            global.AppUI.refreshTopbarBadges();
            global.UI.toast('Request cancelled.');
            renderDetail();
          }
        });
      });
    }

    renderDetail();
  });
})(window);
